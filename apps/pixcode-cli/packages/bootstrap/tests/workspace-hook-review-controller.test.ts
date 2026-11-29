import { describe, expect, it, vi } from "vitest";
import {
  SessionEventType,
  createWorkspaceHookBundleSnapshot,
  type WorkspaceHookBundleSnapshot,
  type Logger,
} from "@pixcode/contracts";
import {
  InMemoryWorkspaceHookPolicyProvider,
  WorkspaceHookTrustCoordinator,
  createWorkspaceHookRuntimeAdmission,
} from "@pixcode/core";
import {
  WorkspaceHookReviewController,
  type WorkspaceHookReviewLifecycleEvent,
} from "../src/app/workspace-hook-review-controller.js";
import { toWorkspaceHookReviewTarget } from "../src/app/workspace-hook-review-request.js";

const WORKSPACE = "local:/workspace";
const DIGEST = "a".repeat(64);

function snapshot(
  input: {
    bundle?: string;
    enabled?: boolean;
    includeDisabledSecond?: boolean;
  } = {},
): WorkspaceHookBundleSnapshot {
  const enabled = input.enabled ?? true;
  return createWorkspaceHookBundleSnapshot({
    schemaVersion: 1,
    workspaceIdentity: WORKSPACE,
    discoveredAt: "2026-08-06T00:00:00.000Z",
    sourceFiles: [
      {
        canonicalPath: "/workspace/.pixcode/config.json",
        baseDir: "/workspace",
        discoveryOrder: 0,
        configFileKind: ".pixcode/config.json",
        explicitProjectConfig: false,
        editable: true,
        hooksRoot: { enabled: true },
      },
    ],
    hooks: [
      {
        reviewItemId: "item-0",
        event: "SessionStart",
        matcherIndex: 0,
        hookIndex: 0,
        sourceFileIndex: 0,
        sourceRelativePath: ".pixcode/config.json",
        matcher: "startup",
        type: "command",
        command: "echo project",
        resolvedTimeoutMs: 60_000,
        resolvedMaxOutputBytes: 32_768,
        sourceRootEnabled: enabled,
        declarationEnabled: enabled,
        runtimeHooksEnabled: true,
        configuredEnabled: enabled,
        editable: true,
        declarationDigestAlgorithm: "sha256",
        hookDeclarationDigest: DIGEST,
      },
      ...(input.includeDisabledSecond
        ? [
            {
              reviewItemId: "item-1",
              event: "UserPromptSubmit" as const,
              matcherIndex: 0,
              hookIndex: 1,
              sourceFileIndex: 0,
              sourceRelativePath: ".pixcode/config.json",
              matcher: null,
              type: "command" as const,
              command: "echo disabled-project",
              resolvedTimeoutMs: 60_000,
              resolvedMaxOutputBytes: 32_768,
              sourceRootEnabled: true,
              declarationEnabled: false,
              runtimeHooksEnabled: true,
              configuredEnabled: false,
              editable: true,
              declarationDigestAlgorithm: "sha256" as const,
              hookDeclarationDigest: "d".repeat(64),
            },
          ]
        : []),
    ],
    digestAlgorithm: "sha256",
    bundleDigest: input.bundle ?? "b".repeat(64),
  });
}

function fixture(
  input: {
    nextSnapshot?: WorkspaceHookBundleSnapshot;
    initialSnapshot?: WorkspaceHookBundleSnapshot;
    rebuildError?: Error;
    policyProvider?: InMemoryWorkspaceHookPolicyProvider;
    resolveTargetTrustIdentity?: (workspaceIdentity: string) => Promise<string>;
    workspaceKey?: string;
  } = {},
) {
  const coordinator = new WorkspaceHookTrustCoordinator({
    coordinatorEpoch: "epoch-1",
    ...(input.policyProvider ? { policyProvider: input.policyProvider } : {}),
  });
  coordinator.replacePersistentTrustRecords([], { status: "missing" });
  const initial = input.initialSnapshot ?? snapshot();
  let controller!: WorkspaceHookReviewController;
  const admission = createWorkspaceHookRuntimeAdmission({
    coordinator,
    enabled: true,
    ready: Promise.resolve(),
    snapshot: initial,
  });
  const events: WorkspaceHookReviewLifecycleEvent[] = [];
  const telemetry: Array<{
    message: string;
    context?: Record<string, unknown>;
  }> = [];
  const logger: Logger = {
    debug: () => undefined,
    info: (message, context) => telemetry.push({ message, context }),
    warn: () => undefined,
    error: () => undefined,
    child: () => logger,
  };
  let records: any[] = [];
  const store = {
    grant: vi.fn(async (next: any[]) => {
      records = [
        ...records.filter((record) => record.workspaceIdentity !== WORKSPACE),
        ...next,
      ];
      return { schemaVersion: 1 as const, records };
    }),
    revoke: vi.fn(async () => {
      records = [];
      return { schemaVersion: 1 as const, records };
    }),
  };
  const mutation = {
    toggle: vi.fn(async (_input, onWriteCommitted) => {
      await onWriteCommitted();
      if (input.rebuildError) throw input.rebuildError;
      return (
        input.nextSnapshot ??
        snapshot({ bundle: "c".repeat(64), enabled: false })
      );
    }),
  };
  controller = new WorkspaceHookReviewController({
    admission,
    appVersion: "1.0.0",
    coordinator,
    logger,
    host: {
      taskId: "session-1",
      runId: "run-1",
      workspaceLabel: "workspace",
      emit: async (event) => events.push(event),
    },
    mutation,
    sessionId: "session-1",
    store: Promise.resolve(store),
    ...(input.resolveTargetTrustIdentity
      ? { resolveTargetTrustIdentity: input.resolveTargetTrustIdentity }
      : {}),
    ...(input.workspaceKey ? { workspaceKey: input.workspaceKey } : {}),
  });
  return {
    admission,
    controller,
    coordinator,
    events,
    mutation,
    store,
    telemetry,
  };
}

async function pendingRequest(value: ReturnType<typeof fixture>) {
  // The real production entrance of soft access control is to call requestReview after the user clicks Banner; the test must not be repeated.
  // The wired review() bypass construction flow has been removed, otherwise request idempotence and supervisor singleton will lose coverage.
  const activation = value.admission.activate("startup");
  const current = value.admission.getCurrentSnapshot();
  await value.controller.requestReview({
    workspaceIdentity: current.workspaceIdentity,
    bundleDigest: current.bundleDigest,
  });
  await vi.waitFor(() => {
    expect(
      value.events.some(
        (event) => event.type === SessionEventType.WorkspaceHookReviewRequested,
      ),
    ).toBe(true);
  });
  const event = value.events.find(
    (candidate) =>
      candidate.type === SessionEventType.WorkspaceHookReviewRequested,
  );
  if (!event || !("request" in event.payload))
    throw new Error("expected review request");
  return { activation, request: event.payload.request };
}

describe("WorkspaceHookReviewController", () => {
  it("Settings can create audit flows on demand for configured-disabled untrusted Hooks only", async () => {
    const value = fixture({ initialSnapshot: snapshot({ enabled: false }) });
    const current = value.admission.getCurrentSnapshot();

    await expect(
      value.controller.requestReview({
        workspaceIdentity: current.workspaceIdentity,
        bundleDigest: current.bundleDigest,
      }),
    ).resolves.toMatchObject({ accepted: true });

    const requested = value.events.filter(
      (event) => event.type === SessionEventType.WorkspaceHookReviewRequested,
    );
    expect(requested).toHaveLength(1);
    expect(requested[0]).toEqual(
      expect.objectContaining({
        payload: {
          request: expect.objectContaining({
            items: [
              expect.objectContaining({
                configuredEnabled: false,
                reviewItemId: "item-0",
                trustState: "pending_trust",
              }),
            ],
            summary: expect.objectContaining({ pendingCount: 1 }),
          }),
        },
      }),
    );
  });

  it("When an on-demand request encounters a policy that prohibits persistent trust, it will immediately return a precise rejection without waiting for non-existent flows.", async () => {
    const policyProvider = new InMemoryWorkspaceHookPolicyProvider();
    policyProvider.setWorkspacePolicy(WORKSPACE, {
      mode: "deny",
      reason: "managed",
      policyRevision: "rev-1",
    });
    const value = fixture({ policyProvider });
    const current = value.admission.getCurrentSnapshot();

    await expect(
      value.controller.requestReview({
        workspaceIdentity: current.workspaceIdentity,
        bundleDigest: current.bundleDigest,
      }),
    ).resolves.toEqual({
      accepted: false,
      reasonCode: "workspace_hooks_blocked_by_policy",
    });
    expect(
      value.events.filter(
        (event) => event.type === SessionEventType.WorkspaceHookReviewRequested,
      ),
    ).toHaveLength(0);
  });

  it("requestReview reuses the same flow twice and does not repeat emit Requested", async () => {
    const value = fixture();
    const current = value.admission.getCurrentSnapshot();
    const target = {
      workspaceIdentity: current.workspaceIdentity,
      bundleDigest: current.bundleDigest,
    };

    await expect(value.controller.requestReview(target)).resolves.toMatchObject({ accepted: true });
    await expect(value.controller.requestReview(target)).resolves.toMatchObject({ accepted: true });

    expect(
      value.events.filter((event) => event.type === SessionEventType.WorkspaceHookReviewRequested),
    ).toHaveLength(1);
  });

  it("Repeated supervision of the same flow will only be sent once ReviewSettled", async () => {
    vi.useFakeTimers();
    try {
      const value = fixture();
      const current = value.admission.getCurrentSnapshot();
      const target = {
        workspaceIdentity: current.workspaceIdentity,
        bundleDigest: current.bundleDigest,
      };

      await value.controller.requestReview(target);
      await value.controller.requestReview(target);
      await vi.advanceTimersByTimeAsync(11 * 60 * 1000);

      expect(
        value.events.filter(
          (event) =>
            event.type === SessionEventType.WorkspaceHookReviewSettled &&
            event.payload.state === "timed_out",
        ),
      ).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("After the Trust is placed, even if the deadline resolves first, press accepted and only send resolved Settled once.", async () => {
    vi.useFakeTimers();
    try {
      const value = fixture();
      const { request } = await pendingRequest(value);
      let releaseGrant!: () => void;
      const grantGate = new Promise<void>((resolve) => {
        releaseGrant = resolve;
      });
      let markGrantStarted!: () => void;
      const grantStarted = new Promise<void>((resolve) => {
        markGrantStarted = resolve;
      });
      value.store.grant.mockImplementationOnce(async (records) => {
        markGrantStarted();
        await grantGate;
        return { schemaVersion: 1 as const, records };
      });
      const target = {
        sessionId: request.sessionId,
        taskId: request.taskId,
        runId: request.runId,
        workspaceIdentity: request.workspaceIdentity,
        bundleDigest: request.bundleDigest,
        reviewFlowId: request.reviewFlowId,
        generation: request.generation,
        interactionId: request.interactionId,
      };

      const response = value.controller.respond(target, {
        action: "trust_selected",
        reviewItemIds: ["item-0"],
      });
      await grantStarted;
      await vi.advanceTimersByTimeAsync(11 * 60 * 1000);
      releaseGrant();

      await expect(response).resolves.toEqual({ accepted: true, reviewItemIds: ["item-0"] });
      expect(
        value.events.filter(
          (event) =>
            event.type === SessionEventType.WorkspaceHookReviewSettled &&
            event.payload.state === "resolved",
        ),
      ).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("Two concurrent responds are serialized through the mutation queue, and the second one is superseded and the Trust is only issued once.", async () => {
    const value = fixture();
    const { request } = await pendingRequest(value);
    let releaseGrant!: () => void;
    const grantGate = new Promise<void>((resolve) => {
      releaseGrant = resolve;
    });
    let markGrantStarted!: () => void;
    const grantStarted = new Promise<void>((resolve) => {
      markGrantStarted = resolve;
    });
    value.store.grant.mockImplementationOnce(async (records) => {
      markGrantStarted();
      await grantGate;
      return { schemaVersion: 1 as const, records };
    });
    const target = {
      sessionId: request.sessionId,
      taskId: request.taskId,
      runId: request.runId,
      workspaceIdentity: request.workspaceIdentity,
      bundleDigest: request.bundleDigest,
      reviewFlowId: request.reviewFlowId,
      generation: request.generation,
      interactionId: request.interactionId,
    };

    const first = value.controller.respond(target, {
      action: "trust_selected",
      reviewItemIds: ["item-0"],
    });
    const second = value.controller.respond(target, {
      action: "trust_selected",
      reviewItemIds: ["item-0"],
    });
    await grantStarted;
    releaseGrant();

    await expect(first).resolves.toEqual({ accepted: true, reviewItemIds: ["item-0"] });
    await expect(second).resolves.toEqual({
      accepted: false,
      reasonCode: "workspace_hooks_review_superseded",
    });
    expect(value.store.grant).toHaveBeenCalledTimes(1);
  });

  it("Logging review requests with secure telemetry for precise and durable trust, without including the original text of the command", async () => {
    const value = fixture();
    const { activation, request } = await pendingRequest(value);

    await expect(
      value.controller.respond(
        {
          sessionId: request.sessionId,
          taskId: request.taskId,
          runId: request.runId,
          workspaceIdentity: request.workspaceIdentity,
          bundleDigest: request.bundleDigest,
          reviewFlowId: request.reviewFlowId,
          generation: request.generation,
          interactionId: request.interactionId,
        },
        { action: "trust_selected", reviewItemIds: ["item-0"] },
      ),
    ).resolves.toMatchObject({ accepted: true });
    await activation;

    expect(value.telemetry.map((entry) => entry.context?.event)).toEqual(
      expect.arrayContaining([
        "workspace_hook.review_request_created",
        "workspace_hook.trust_selected",
      ]),
    );
    expect(JSON.stringify(value.telemetry)).not.toContain("echo project");
    expect(JSON.stringify(value.telemetry)).not.toContain("command");
  });

  it("Trust selected atomically writes the store before promoting the coordinator and resolve activation", async () => {
    const value = fixture();
    const { activation, request } = await pendingRequest(value);

    await expect(
      value.controller.respond(
        {
          sessionId: request.sessionId,
          taskId: request.taskId,
          runId: request.runId,
          ...(request.remoteSessionId
            ? { remoteSessionId: request.remoteSessionId }
            : {}),
          workspaceIdentity: request.workspaceIdentity,
          bundleDigest: request.bundleDigest,
          reviewFlowId: request.reviewFlowId,
          generation: request.generation,
          interactionId: request.interactionId,
        },
        { action: "trust_selected", reviewItemIds: ["item-0"] },
      ),
    ).resolves.toEqual({ accepted: true, reviewItemIds: ["item-0"] });
    await activation;

    expect(value.store.grant).toHaveBeenCalledTimes(1);
    expect(
      value.coordinator.evaluateSnapshot({
        snapshot: snapshot(),
      }).items[0]?.trustState,
    ).toBe("trusted_persistent");
    expect(value.events.at(-1)?.type).toBe(
      SessionEventType.WorkspaceHookAdmissionUpdated,
    );
    // Soft access control (D2): append AdmissionUpdated(pendingCount=0) after settlement, but it must be after ReviewSettled
    expect(value.events.map((event) => event.type)).toEqual(
      expect.arrayContaining([SessionEventType.WorkspaceHookReviewSettled]),
    );
  });

  it("Release next-generation audit bindings for remaining untrusted rows after trusting only one row, including closed state Hooks", async () => {
    const value = fixture({
      initialSnapshot: snapshot({ includeDisabledSecond: true }),
    });
    const { activation, request } = await pendingRequest(value);

    await expect(
      value.controller.respond(
        {
          sessionId: request.sessionId,
          taskId: request.taskId,
          runId: request.runId,
          workspaceIdentity: request.workspaceIdentity,
          bundleDigest: request.bundleDigest,
          reviewFlowId: request.reviewFlowId,
          generation: request.generation,
          interactionId: request.interactionId,
        },
        { action: "trust_selected", reviewItemIds: ["item-0"] },
      ),
    ).resolves.toEqual({ accepted: true, reviewItemIds: ["item-0"] });
    await activation;

    const requests = value.events.filter(
      (event) => event.type === SessionEventType.WorkspaceHookReviewRequested,
    );
    expect(requests).toHaveLength(2);
    expect(requests.at(-1)).toEqual(
      expect.objectContaining({
        payload: {
          request: expect.objectContaining({
            generation: request.generation + 1,
            summary: expect.objectContaining({ pendingCount: 1 }),
            items: [
              expect.objectContaining({
                reviewItemId: "item-0",
                trustState: "trusted_persistent",
              }),
              expect.objectContaining({
                configuredEnabled: false,
                reviewItemId: "item-1",
                trustState: "pending_trust",
              }),
            ],
          }),
        },
      }),
    );
  });

  it("stale generation response does not trigger any Trust mutation", async () => {
    const value = fixture();
    const { request } = await pendingRequest(value);

    await expect(
      value.controller.respond(
        {
          sessionId: request.sessionId,
          taskId: request.taskId,
          runId: request.runId,
          ...(request.remoteSessionId
            ? { remoteSessionId: request.remoteSessionId }
            : {}),
          workspaceIdentity: request.workspaceIdentity,
          bundleDigest: request.bundleDigest,
          reviewFlowId: request.reviewFlowId,
          generation: request.generation + 1,
          interactionId: "stale",
        },
        { action: "trust_selected", reviewItemIds: ["item-0"] },
      ),
    ).resolves.toEqual({
      accepted: false,
      reasonCode: "workspace_hooks_review_superseded",
    });
    expect(value.store.grant).not.toHaveBeenCalled();
  });

  it("respond is inconsistent with the bundle digest of snapshot and request fail closed", async () => {
    // Review line of defense (spec D5 watcher front): request is bound to the immutable snapshot bundle at that time.
    // If admission snapshot is replaced (currently only toggle is legally called via refreshPendingFlow,
    // In the future, hot watchers cannot be bypassed) and authorization must not fall on the declaration of new bundles.
    const value = fixture();
    const { request } = await pendingRequest(value);
    value.admission.replaceSnapshot(snapshot({ bundle: "d".repeat(64) }));

    await expect(
      value.controller.respond(
        {
          sessionId: request.sessionId,
          taskId: request.taskId,
          runId: request.runId,
          ...(request.remoteSessionId
            ? { remoteSessionId: request.remoteSessionId }
            : {}),
          workspaceIdentity: request.workspaceIdentity,
          bundleDigest: request.bundleDigest,
          reviewFlowId: request.reviewFlowId,
          generation: request.generation,
          interactionId: request.interactionId,
        },
        { action: "trust_selected", reviewItemIds: ["item-0"] },
      ),
    ).resolves.toEqual({
      accepted: false,
      reasonCode: "workspace_hooks_snapshot_mismatch",
    });
    expect(value.store.grant).not.toHaveBeenCalled();
  });

  it("The mutation mismatch of toggle is no longer falsely reported as a config write failure (error attribution)", async () => {
    // Bug reason: controller.toggle's naked catch throws the mutation port
    // WorkspaceHookMutationError("workspace_hooks_snapshot_mismatch") (such as after review
    // bundle has changed, discovery failed) will always be regarded as workspace_hooks_config_write_failed.
    // The user sees "Configuration write failed" but the write path has not been reached at all; the real reason (mismatch) is covered up,
    // It also breaks fail-fast semantics (mismatch should prompt a refresh instead of retrying the write).
    const mismatchError = new Error(
      "Workspace Hook bundle changed after review",
    ) as Error & {
      name: string;
      code: string;
    };
    mismatchError.name = "WorkspaceHookMutationError";
    mismatchError.code = "workspace_hooks_snapshot_mismatch";
    const value = fixture();
    const { request } = await pendingRequest(value);
    value.mutation.toggle.mockReset();
    value.mutation.toggle.mockRejectedValueOnce(mismatchError);

    await expect(
      value.controller.toggle(
        {
          sessionId: request.sessionId,
          taskId: request.taskId,
          runId: request.runId,
          ...(request.remoteSessionId
            ? { remoteSessionId: request.remoteSessionId }
            : {}),
          workspaceIdentity: request.workspaceIdentity,
          bundleDigest: request.bundleDigest,
          reviewFlowId: request.reviewFlowId,
          generation: request.generation,
          interactionId: request.interactionId,
        },
        "item-0",
        false,
      ),
    ).resolves.toEqual({
      accepted: false,
      reasonCode: "workspace_hooks_snapshot_mismatch",
    });
  });

  it("When policy is tightened after pending, grant is rejected by explicit policy instead of falsely reporting storage corruption.", async () => {
    // Bug reason: respond's catch-all used assertPersistentTrustMutationAllowed's strategy
    // Rejections are always reported as workspace_hooks_trust_store_corrupt ("trust store corruption"), and the error is attributed to an error.
    // The revision method is aligned with the revoke path: explicitly check the policy before grant and return the exact reasonCode.
    const policyProvider = new InMemoryWorkspaceHookPolicyProvider();
    const value = fixture({ policyProvider });
    const { request } = await pendingRequest(value);
    policyProvider.setWorkspacePolicy(WORKSPACE, {
      mode: "deny",
      reason: "managed",
      policyRevision: "rev-1",
    });

    await expect(
      value.controller.respond(
        {
          sessionId: request.sessionId,
          taskId: request.taskId,
          runId: request.runId,
          ...(request.remoteSessionId
            ? { remoteSessionId: request.remoteSessionId }
            : {}),
          workspaceIdentity: request.workspaceIdentity,
          bundleDigest: request.bundleDigest,
          reviewFlowId: request.reviewFlowId,
          generation: request.generation,
          interactionId: request.interactionId,
        },
        { action: "trust_selected", reviewItemIds: ["item-0"] },
      ),
    ).resolves.toEqual({
      accepted: false,
      reasonCode: "workspace_hooks_blocked_by_policy",
    });
    expect(value.store.grant).not.toHaveBeenCalled();
  });

  it("D23: The worktree target (workspaceKey) is matched with the Trust identity snapshot after normalization by the resolver, and mismatch is no longer misjudged.", async () => {
    const WORKTREE_KEY = "/data/.pixcode/worktrees/3f2a/workspace";
    const resolveTargetTrustIdentity = vi.fn(async (identity: string) =>
      identity === WORKTREE_KEY ? WORKSPACE : identity,
    );
    const value = fixture({ resolveTargetTrustIdentity });
    void value.admission.activate("startup");

    await expect(
      value.controller.requestReview({
        workspaceIdentity: WORKTREE_KEY,
        bundleDigest: "b".repeat(64),
      }),
    ).resolves.toMatchObject({ accepted: true });
    await expect(
      value.controller.revokeCurrent({
        sessionId: "session-1",
        workspaceIdentity: WORKTREE_KEY,
        bundleDigest: "b".repeat(64),
        hookDeclarationDigests: [DIGEST],
      }),
    ).resolves.toMatchObject({ accepted: true });
    // Revoke still writes the Trust identity (source repository), not the workspaceKey of the worktree.
    expect(value.store.revoke).toHaveBeenCalledWith({
      workspaceIdentity: WORKSPACE,
      hookDeclarationDigests: [DIGEST],
    });
    expect(resolveTargetTrustIdentity).toHaveBeenCalledWith(WORKTREE_KEY);

    // Other paths not recognized by the resolver are still rejected as mismatch.
    await expect(
      value.controller.requestReview({
        workspaceIdentity: "/other/workspace",
        bundleDigest: "b".repeat(64),
      }),
    ).resolves.toEqual({ accepted: false, reasonCode: "workspace_hooks_snapshot_mismatch" });
  });

  it("D23: External request and AdmissionUpdated only send session workspaceKey, Trust identity only remains internally", async () => {
    const WORKTREE_KEY = "/data/.pixcode/worktrees/3f2a/workspace";
    const value = fixture({
      workspaceKey: WORKTREE_KEY,
      resolveTargetTrustIdentity: async (identity) =>
        identity === WORKTREE_KEY ? WORKSPACE : identity,
    });
    const activation = value.admission.activate("startup");
    // UI Banner uses its own workspaceKey (worktree path) to initiate requestReview.
    await expect(
      value.controller.requestReview({
        workspaceIdentity: WORKTREE_KEY,
        bundleDigest: "b".repeat(64),
      }),
    ).resolves.toMatchObject({ accepted: true });
    await vi.waitFor(() => {
      expect(
        value.events.some((event) => event.type === SessionEventType.WorkspaceHookReviewRequested),
      ).toBe(true);
    });
    const requested = value.events.find(
      (event) => event.type === SessionEventType.WorkspaceHookReviewRequested,
    );
    if (!requested || !("request" in requested.payload)) throw new Error("expected review request");
    const request = requested.payload.request;
    // The UI's matchesWorkspaceBinding uses request.workspaceIdentity to compare with workspaceKey.
    expect(request.workspaceIdentity).toBe(WORKTREE_KEY);

    // UI echo request construct respond target: flow verification passed, Trust is still written to the source warehouse Trust identity.
    await expect(
      value.controller.respond(toWorkspaceHookReviewTarget(request), {
        action: "trust_selected",
        reviewItemIds: ["item-0"],
      }),
    ).resolves.toMatchObject({ accepted: true });
    await activation;
    expect(value.store.grant).toHaveBeenCalledWith([
      expect.objectContaining({ workspaceIdentity: WORKSPACE, hookDeclarationDigest: DIGEST }),
    ]);
    const admissionUpdates = value.events.filter(
      (event) => event.type === SessionEventType.WorkspaceHookAdmissionUpdated,
    );
    expect(admissionUpdates.length).toBeGreaterThan(0);
    for (const event of admissionUpdates) {
      expect(event.payload).toMatchObject({ workspaceIdentity: WORKTREE_KEY });
    }
  });

  it("Settings can revoke persistent Trust exactly according to the current snapshot when there is no pending generation.", async () => {
    const value = fixture();

    await expect(
      value.controller.revokeCurrent({
        sessionId: "session-1",
        workspaceIdentity: WORKSPACE,
        bundleDigest: "b".repeat(64),
        hookDeclarationDigests: [DIGEST],
      }),
    ).resolves.toEqual({ accepted: true, reviewItemIds: ["item-0"] });
    expect(value.store.revoke).toHaveBeenCalledWith({
      workspaceIdentity: WORKSPACE,
      hookDeclarationDigests: [DIGEST],
    });
  });

  it("Revoke reopens the audit after the audit has been resolved (the current session can be authorized again)", async () => {
    // Regression (2026-08-10 UAT): After authorization, the panel is resolved and closed, and the trust is revoked at this time.
    // refreshPendingFlow returns directly due to "no pending flow", and there is no re-authorization entry for the current session.
    // Users can only create new conversations. The semantics of revoked are revoked → admission=pending (spec §10.2),
    // It should be consulted again; and authorization can still only be completed through the review panel, and no bypass will be added directly.
    const value = fixture();
    const { request } = await pendingRequest(value);

    // First authorize normally and let the flow enter resolved (panel is closed).
    await expect(
      value.controller.respond(
        {
          sessionId: request.sessionId,
          taskId: request.taskId,
          runId: request.runId,
          ...(request.remoteSessionId
            ? { remoteSessionId: request.remoteSessionId }
            : {}),
          workspaceIdentity: request.workspaceIdentity,
          bundleDigest: request.bundleDigest,
          reviewFlowId: request.reviewFlowId,
          generation: request.generation,
          interactionId: request.interactionId,
        },
        { action: "trust_selected", reviewItemIds: ["item-0"] },
      ),
    ).resolves.toMatchObject({ accepted: true });

    const requestedAfterTrust = value.events.filter(
      (event) => event.type === SessionEventType.WorkspaceHookReviewRequested,
    ).length;

    await expect(
      value.controller.revokeCurrent({
        sessionId: request.sessionId,
        taskId: request.taskId,
        runId: request.runId,
        ...(request.remoteSessionId
          ? { remoteSessionId: request.remoteSessionId }
          : {}),
        workspaceIdentity: request.workspaceIdentity,
        bundleDigest: request.bundleDigest,
        hookDeclarationDigests: [DIGEST],
      }),
    ).resolves.toMatchObject({ accepted: true });

    // ReviewRequested must be issued again after cancellation: This is the observable criterion of "immediately popping up the panel".
    const requested = value.events.filter(
      (event) => event.type === SessionEventType.WorkspaceHookReviewRequested,
    );
    expect(requested.length).toBe(requestedAfterTrust + 1);
    expect(requested.at(-1)).toEqual(
      expect.objectContaining({
        payload: {
          request: expect.objectContaining({
            items: [expect.objectContaining({ trustState: "revoked" })],
          }),
        },
      }),
    );
  });

  it("revoke The newly opened flow is supervised: the timeout must be issued ReviewSettled(timed_out)", async () => {
    // Regression (2026-08-11 UAT): The new flow triggered by revoke was not previously supervised by review().
    // No one awaits flow.result - it goes silent in the registry after the 10-minute deadline expires
    // settle becomes timed_out, the front end cannot receive ReviewSettled, and the panel continues to be rendered as pending.
    // Every subsequent click will be judged as review_superseded by validate, and the panel will be permanently invalid.
    vi.useFakeTimers();
    try {
      const value = fixture();
      const { request } = await pendingRequest(value);

      // Authorize first, let the first flow resolve (panel close), and reproduce the user's true pre-order status.
      await value.controller.respond(
        {
          sessionId: request.sessionId,
          taskId: request.taskId,
          runId: request.runId,
          ...(request.remoteSessionId
            ? { remoteSessionId: request.remoteSessionId }
            : {}),
          workspaceIdentity: request.workspaceIdentity,
          bundleDigest: request.bundleDigest,
          reviewFlowId: request.reviewFlowId,
          generation: request.generation,
          interactionId: request.interactionId,
        },
        { action: "trust_selected", reviewItemIds: ["item-0"] },
      );

      await value.controller.revokeCurrent({
        sessionId: request.sessionId,
        taskId: request.taskId,
        runId: request.runId,
        ...(request.remoteSessionId
          ? { remoteSessionId: request.remoteSessionId }
          : {}),
        workspaceIdentity: request.workspaceIdentity,
        bundleDigest: request.bundleDigest,
        hookDeclarationDigests: [DIGEST],
      });

      const reopened = value.events
        .filter(
          (event) =>
            event.type === SessionEventType.WorkspaceHookReviewRequested,
        )
        .at(-1);
      expect(reopened).toBeDefined();

      // After advancing to the deadline: the supervisor must notify timed_out so that the panel can heal itself.
      await vi.advanceTimersByTimeAsync(11 * 60 * 1000);

      const settled = value.events.filter(
        (event) => event.type === SessionEventType.WorkspaceHookReviewSettled,
      );
      expect(settled.at(-1)).toEqual(
        expect.objectContaining({
          payload: expect.objectContaining({
            state: "timed_out",
            reasonCode: "workspace_hooks_interaction_timeout",
          }),
        }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("revoke during a pending review supersedes the projected generation", async () => {
    const value = fixture();
    const { request } = await pendingRequest(value);

    await expect(
      value.controller.revokeCurrent({
        sessionId: request.sessionId,
        taskId: request.taskId,
        runId: request.runId,
        ...(request.remoteSessionId
          ? { remoteSessionId: request.remoteSessionId }
          : {}),
        workspaceIdentity: request.workspaceIdentity,
        bundleDigest: request.bundleDigest,
        hookDeclarationDigests: [DIGEST],
      }),
    ).resolves.toEqual({ accepted: true, reviewItemIds: ["item-0"] });

    const requested = value.events.filter(
      (event) => event.type === SessionEventType.WorkspaceHookReviewRequested,
    );
    expect(requested).toHaveLength(2);
    expect(requested.at(-1)).toEqual(
      expect.objectContaining({
        payload: {
          request: expect.objectContaining({
            generation: request.generation + 1,
            items: [expect.objectContaining({ trustState: "revoked" })],
          }),
        },
      }),
    );
    await expect(
      value.controller.respond(
        {
          sessionId: request.sessionId,
          taskId: request.taskId,
          runId: request.runId,
          ...(request.remoteSessionId
            ? { remoteSessionId: request.remoteSessionId }
            : {}),
          workspaceIdentity: request.workspaceIdentity,
          bundleDigest: request.bundleDigest,
          reviewFlowId: request.reviewFlowId,
          generation: request.generation,
          interactionId: request.interactionId,
        },
        { action: "trust_selected", reviewItemIds: ["item-0"] },
      ),
    ).resolves.toEqual({
      accepted: false,
      reasonCode: "workspace_hooks_review_superseded",
    });
  });

  it("Settings revoke for stale bundle or snapshot digest fail closed", async () => {
    const value = fixture();

    await expect(
      value.controller.revokeCurrent({
        sessionId: "session-1",
        workspaceIdentity: WORKSPACE,
        bundleDigest: "c".repeat(64),
        hookDeclarationDigests: [DIGEST],
      }),
    ).resolves.toEqual({
      accepted: false,
      reasonCode: "workspace_hooks_snapshot_mismatch",
    });
    await expect(
      value.controller.revokeCurrent({
        sessionId: "session-1",
        workspaceIdentity: WORKSPACE,
        bundleDigest: "b".repeat(64),
        hookDeclarationDigests: ["d".repeat(64)],
      }),
    ).resolves.toEqual({
      accepted: false,
      reasonCode: "workspace_hooks_snapshot_mismatch",
    });
    expect(value.store.revoke).not.toHaveBeenCalled();
  });

  it("toggle supersede old generation after atomic write and install new immutable snapshot", async () => {
    const next = snapshot({ bundle: "c".repeat(64), enabled: false });
    const value = fixture({ nextSnapshot: next });
    const { request } = await pendingRequest(value);
    const target = {
      sessionId: request.sessionId,
      taskId: request.taskId,
      runId: request.runId,
      ...(request.remoteSessionId
        ? { remoteSessionId: request.remoteSessionId }
        : {}),
      workspaceIdentity: request.workspaceIdentity,
      bundleDigest: request.bundleDigest,
      reviewFlowId: request.reviewFlowId,
      generation: request.generation,
      interactionId: request.interactionId,
    };

    const result = await value.controller.toggle(target, "item-0", false);

    expect(result.accepted).toBe(true);
    expect(value.mutation.toggle).toHaveBeenCalledWith(
      {
        snapshot: expect.objectContaining({
          bundleDigest: request.bundleDigest,
        }),
        reviewItemId: "item-0",
        enabled: false,
      },
      expect.any(Function),
    );
    expect(value.admission.getCurrentSnapshot().bundleDigest).toBe(
      next.bundleDigest,
    );
    expect(value.events.map((event) => event.type)).toContain(
      SessionEventType.WorkspaceHookReviewSuperseded,
    );
    await expect(
      value.controller.respond(target, {
        action: "trust_selected",
        reviewItemIds: ["item-0"],
      }),
    ).resolves.toEqual({
      accepted: false,
      reasonCode: "workspace_hooks_review_superseded",
    });
  });

  it("atomic write succeeds but rebuild fails, invalidates admission and fails closed", async () => {
    const value = fixture({ rebuildError: new Error("parse failed") });
    const { request } = await pendingRequest(value);
    const target = {
      sessionId: request.sessionId,
      taskId: request.taskId,
      runId: request.runId,
      ...(request.remoteSessionId
        ? { remoteSessionId: request.remoteSessionId }
        : {}),
      workspaceIdentity: request.workspaceIdentity,
      bundleDigest: request.bundleDigest,
      reviewFlowId: request.reviewFlowId,
      generation: request.generation,
      interactionId: request.interactionId,
    };

    await expect(
      value.controller.toggle(target, "item-0", false),
    ).resolves.toEqual({
      accepted: false,
      reasonCode: "workspace_hooks_config_rebuild_failed",
    });
    expect(
      value.admission.evaluateDispatch({
        reviewItemId: "item-0",
        hookDeclarationDigest: DIGEST,
      }),
    ).toEqual({
      allowed: false,
      reasonCode: "workspace_hooks_config_rebuild_failed",
    });
    expect(value.events.at(-1)).toEqual(
      expect.objectContaining({
        type: SessionEventType.WorkspaceHookReviewSettled,
        payload: expect.objectContaining({ state: "configuration_error" }),
      }),
    );
  });

  it("When applyDecision fails, telemetry records errorMessage and no longer silently discards cause (error attribution)", async () => {
    // Bug reason: respond's bare catch reports all failures of applyDecision as success
    // trust_store_corrupt, and trustStoreFailure does not receive errorMessage, original cause
    // Being completely discarded. There is only reasonCode left in the log, and it is impossible to distinguish whether the store is damaged or the coordinator is wrong.
    // Or resolveWorkspaceHookReviewDigests throws an error for unknown reviewItemId.
    // Fix: catch (error) and transparently pass error.message into telemetry.
    const value = fixture();
    const { request } = await pendingRequest(value);
    value.store.grant.mockReset();
    value.store.grant.mockRejectedValueOnce(
      new Error("trust store disk write failed"),
    );

    const result = await value.controller.respond(
      {
        sessionId: request.sessionId,
        taskId: request.taskId,
        runId: request.runId,
        ...(request.remoteSessionId
          ? { remoteSessionId: request.remoteSessionId }
          : {}),
        workspaceIdentity: request.workspaceIdentity,
        bundleDigest: request.bundleDigest,
        reviewFlowId: request.reviewFlowId,
        generation: request.generation,
        interactionId: request.interactionId,
      },
      { action: "trust_selected", reviewItemIds: ["item-0"] },
    );

    expect(result).toEqual({
      accepted: false,
      reasonCode: "workspace_hooks_trust_store_corrupt",
    });
    // telemetry must carry errorMessage, otherwise non-storage failures cannot be distinguished during troubleshooting.
    const failure = value.telemetry.find(
      (entry) => entry.context?.event === "workspace_hook.trust_store_failure",
    );
    expect(failure).toBeDefined();
    expect(failure?.context?.errorMessage).toBe(
      "trust store disk write failed",
    );
  });
});

/**
 * D24 (ZP-20261110-06): Entries with unavailable entry scripts have no auditable content.
 * Even if it is in the same flow as other pending entries, the decision that selected it is rejected as a whole and does not write to the store.
 */
describe("WorkspaceHookReviewController entry script is not available (D24)", () => {
  it("When selecting an entry with an unavailable entry, reject it as a whole without writing Trust store.", async () => {
    const base = snapshot();
    const withUnavailable = createWorkspaceHookBundleSnapshot({
      ...base,
      hooks: [
        ...base.hooks,
        {
          ...base.hooks[0]!,
          reviewItemId: "item-1",
          hookIndex: 1,
          command: "./missing.sh",
          scriptEntry: { path: "missing.sh", state: { kind: "missing" } },
          hookDeclarationDigest: "e".repeat(64),
        },
      ],
    });
    const value = fixture({ initialSnapshot: withUnavailable });
    const { request } = await pendingRequest(value);
    expect(request.summary.pendingCount).toBe(1);
    expect(request.items.find((item) => item.reviewItemId === "item-1")?.trustState).toBe(
      "blocked_untrusted",
    );

    await expect(
      value.controller.respond(toWorkspaceHookReviewTarget(request), {
        action: "trust_selected",
        reviewItemIds: ["item-0", "item-1"],
      }),
    ).resolves.toEqual({ accepted: false, reasonCode: "workspace_hook_script_unavailable" });
    expect(value.store.grant).not.toHaveBeenCalled();
  });
});
