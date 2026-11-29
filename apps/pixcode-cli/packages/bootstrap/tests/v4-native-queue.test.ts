// L2: v4 native queue command group (deleteQueueItem / editQueueItem / reorderQueueItem /
// setAutoDrain / setFollowupMode / sendQueuedNow) - Verification commands directly drive the core app layer API,
// The "reserve → stop barrier → start/promote → remove" arrangement of sendQueuedNow maintains semantic fidelity.
// The fake style refers to tests/v4-native-commands.test.ts (fake host/app, without passing the old protocol code).
import { afterEach, describe, expect, it, vi } from "vitest";
import { SessionEventType, type SessionEvent } from "@pixcode/contracts";
import type { CommandEnvelope, QueueItem } from "@pixcode/shared/pixcode-protocol-v4";
import { V4CommandExecutor } from "../src/pixcode-protocol-v4/commands/executor.js";
import {
  V4QueueEditLockLostError,
  V4QueueItemEditLockedError,
  V4QueueItemTextUnavailableError,
  V4QueueItemReservedError,
  V4QueueItemNotEditableError,
  V4SessionIdleTimeoutError,
} from "../src/pixcode-protocol-v4/commands/handlers/queue.js";
import { V4CommandNoopError } from "../src/pixcode-protocol-v4/index.js";
import { shouldAutoDrainV4QueueHead } from "../src/pixcode-protocol-v4/queue-auto-drain.js";
import { computeInputRouting } from "../src/pixcode-protocol-v4/projection-state.js";
import type {
  V4CommandCoreHost,
  V4SessionRecordView,
} from "../src/pixcode-protocol-v4/commands/types.js";

function makeApp(overrides: Record<string, unknown> = {}) {
  const runtimeOverrides = (overrides.runtime ?? {}) as Record<string, unknown>;
  const appOverrides = { ...overrides };
  delete appOverrides.runtime;
  let foregroundPromotionLeaseId: string | undefined;
  return {
    sessionId: "s1",
    sendInput: vi.fn().mockImplementation(async (_input, options) => {
      options?.onTurnStartedObserved?.({
        id: "event-queue-turn-started",
        type: SessionEventType.TurnStarted,
        payload: { messageId: "msg-event-queue-turn-started" },
      });
      return {
        completion: Promise.resolve({}),
        kind: "started_turn",
        turnId: "turn-1",
      };
    }),
    submitPrompt: vi.fn().mockResolvedValue({}),
    steerTurn: vi.fn().mockResolvedValue({}),
    readTarget: vi.fn().mockResolvedValue(null),
    getMode: vi.fn().mockReturnValue("plan"),
    setTarget: vi.fn().mockImplementation(async (input: { objective: string }) => ({
      targetID: "g1",
      objective: input.objective,
      status: "active",
    })),
    continueActiveTarget: vi.fn().mockResolvedValue(null),
    updateTargetStatus: vi.fn().mockResolvedValue(null),
    reserveQueueItem: vi.fn().mockResolvedValue(true),
    markQueueItemPromoting: vi.fn().mockResolvedValue(true),
    releaseQueueItemReservation: vi.fn().mockResolvedValue(true),
    removeQueueItem: vi.fn().mockResolvedValue(true),
    editQueueItem: vi.fn().mockResolvedValue("edited"),
    lockQueueItemEdit: vi.fn().mockResolvedValue("locked"),
    releaseQueueItemEdit: vi.fn().mockResolvedValue(true),
    reorderQueueItem: vi.fn().mockResolvedValue(true),
    setQueueAutoDrain: vi.fn().mockResolvedValue(undefined),
    setFollowupMode: vi.fn().mockResolvedValue(undefined),
    runtime: {
      acquireForegroundPromotionLease: vi.fn().mockImplementation(({ leaseId }) => {
        if (foregroundPromotionLeaseId && foregroundPromotionLeaseId !== leaseId) {
          return { kind: "conflict", leaseId: foregroundPromotionLeaseId };
        }
        foregroundPromotionLeaseId = leaseId;
        return { kind: "acquired", leaseId };
      }),
      getActiveForegroundExecutionId: vi.fn(() => undefined),
      releaseForegroundPromotionLease: vi.fn().mockImplementation((leaseId) => {
        if (foregroundPromotionLeaseId !== leaseId) return false;
        foregroundPromotionLeaseId = undefined;
        return true;
      }),
      stopActiveForegroundExecution: vi.fn().mockReturnValue({ kind: "idle" }),
      ...runtimeOverrides,
    },
    ...appOverrides,
  };
}

/**
 * The protocol prototype of the acceleration wheel: Selection points to the hidden accelerator card built-in Provider (endpoint/capability comes from Provider Config),
 * Only the card JWT and card ID are issued with modelExecution as the dynamic authentication for this execution.
 */
const ORDINARY_MODEL_SELECTION = {
  providerId: "builtin:account-provider-coding-plan",
  modelId: "GLM-5.3",
};

const HIGHSPEED_MODEL_SELECTION = {
  providerId: "account:pixcode-highspeed-card",
  modelId: "GLM-5.3",
};

const HIGHSPEED_MODEL_EXECUTION = {
  selectionScope: "execution" as const,
  requestAuth: {
    apiKey: "card-1-jwt",
    headers: { Authorization: "Bearer card-1-jwt", "X-Highspeed-Card-ID": "card-1" },
  },
  selectionFallback: {
    providerId: "account:pixcode-highspeed-card",
    target: ORDINARY_MODEL_SELECTION,
    rules: [
      { reason: "highspeed_card_expired" as const, providerErrorCode: "3402" },
      { reason: "highspeed_request_failed" as const },
    ],
  },
};

const HIGHSPEED_QUEUED_EXECUTION = {
  modelSelection: HIGHSPEED_MODEL_SELECTION,
  modelExecution: HIGHSPEED_MODEL_EXECUTION,
};

function queueItem(overrides: Partial<QueueItem> = {}): QueueItem {
  return {
    sourceCommandId: "source-command-q1",
    queueItemId: "q-1",
    clientId: "mobile-client",
    kind: "sendText",
    text: "queued original",
    modelSelection: {
      providerId: "provider-at-submit",
      modelId: "model-at-submit",
      options: { reasoningLevel: "high" },
    },
    mode: "plan",
    attachments: [{ ref: "/tmp/note.txt", fileName: "note.txt", mime: "text/plain", bytes: 9 }],
    delivery: { requested: "queue", admitted: "queue" },
    order: { admissionSeq: 7, queuePosition: 0 },
    steer: { state: "notRequested" },
    dispatch: { state: "queued" },
    admittedAt: 1234,
    ...overrides,
  };
}

function makeRecord(
  overrides: Partial<V4SessionRecordView> & { app?: ReturnType<typeof makeApp> } = {},
): V4SessionRecordView {
  return {
    app: (overrides.app ?? makeApp()) as unknown as V4SessionRecordView["app"],
    workspace: { workspacePath: "/w" },
    persistence: "immediate",
    ...overrides,
  } as V4SessionRecordView;
}

function makeHost(
  record: V4SessionRecordView,
  hostOverrides: Partial<V4CommandCoreHost> = {},
): V4CommandCoreHost & { legacyMutations: string[] } {
  const legacyMutations: string[] = [];
  return {
    getRecord: (id) => (id === "s1" ? record : undefined),
    afterLegacyStateMutation: async (_r, reason) => {
      legacyMutations.push(reason);
    },
    waitForProjectionEventCommit: async () => {},
    // By default, the complete authoritative intent (sendQueuedNow positive path) is found; each use case is covered as needed.
    getQueueItem: vi.fn().mockReturnValue(queueItem()),
    ...hostOverrides,
    legacyMutations,
  };
}

function envelope(type: string, payload: unknown): CommandEnvelope {
  return {
    type,
    payload,
    sessionId: "s1",
    commandId: "cmd-q1",
    baseRevision: 0,
  } as unknown as CommandEnvelope;
}

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, reject, resolve };
}

async function flushDetachedWork() {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function workspaceHookReviewRequestedEvent(input: {
  id: string;
  interactionId: string;
}): SessionEvent {
  return {
    id: input.id,
    type: SessionEventType.WorkspaceHookReviewRequested,
    payload: {
      request: {
        kind: "workspaceHookReview",
        reviewFlowId: "review-flow-queue",
        generation: 1,
        interactionId: input.interactionId,
        sessionId: "s1",
        taskId: "task-queue",
        runId: "run-queue",
        workspaceIdentity: "/w",
        workspaceLabel: "w",
        bundleDigest: "a".repeat(64),
        createdAt: Date.now(),
        deadlineAt: Date.now() + 10 * 60_000,
        sourceFiles: [
          {
            path: "/w/.pixcode/config.json",
            displayPath: ".pixcode/config.json",
            editable: true,
          },
        ],
        summary: { eventCount: 1, hookCount: 1, pendingCount: 1 },
        items: [
          {
            reviewItemId: "review-item-queue",
            event: "PreToolUse",
            matcher: "*",
            type: "process",
            displayName: "echo hello",
            displayCommand: "echo hello",
            sourcePath: "/w/.pixcode/config.json",
            resolvedTimeoutMs: 1_000,
            resolvedMaxOutputBytes: 1_024,
            executionMode: "foreground",
            configuredEnabled: true,
            editable: true,
            trustState: "pending_trust",
          },
        ],
        warningCode: "workspace_hooks_execute_code",
      },
    },
  } as unknown as SessionEvent;
}

afterEach(() => {
  vi.useRealTimers();
});

describe("v4 native queue single command", () => {
  it("deleteQueueItem: direct drive app.removeQueueItem (queueItemId ≡ pendingInputId)", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    await new V4CommandExecutor(makeHost(record)).execute(
      envelope("deleteQueueItem", { queueItemId: "q-1" }),
    );
    expect(app.removeQueueItem).toHaveBeenCalledWith("q-1");
  });

  it("editQueueItem: Directly drive app.editQueueItem (update in place while maintaining position)", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    await new V4CommandExecutor(makeHost(record)).execute(
      envelope("editQueueItem", { queueItemId: "q-1", newText: "edited text" }),
    );
    expect(app.editQueueItem).toHaveBeenCalledWith("q-1", "edited text", {});
  });

  it("editQueueItem: The composer edit state writes back the attachment and configuration, and carries the editorId to release the lock through the same call.", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const deleteQueuedTurnExecution = vi.fn();
    const host = makeHost(record, {
      getQueueItem: vi.fn().mockReturnValue(queueItem()),
      deleteQueuedTurnExecution,
    });
    const attachments = [
      { ref: "artifact://new", fileName: "new.png", mime: "image/png", bytes: 3 },
    ];
    const modelSelection = { providerId: "provider-edit", modelId: "model-edit" };
    await new V4CommandExecutor(host).execute(
      envelope("editQueueItem", {
        queueItemId: "q-1",
        newText: "edited text",
        editorId: "editor-a",
        attachments,
        modelSelection,
        mode: "yolo",
        planEnabled: true,
      }),
    );
    expect(app.editQueueItem).toHaveBeenCalledWith(
      "q-1",
      "edited text",
      expect.objectContaining({
        editorId: "editor-a",
        attachmentRefs: attachments,
        modelSelection,
        mode: "yolo",
        planEnabled: true,
        // User has changed the model: Highspeed cards and temporary credentials frozen when joining the queue can no longer overwrite the new selection.
        dropHighspeed: true,
      }),
    );
    expect(deleteQueuedTurnExecution).toHaveBeenCalledWith("s1", "source-command-q1");
  });

  it("editQueueItem: Rejected when the lock no longer belongs to this editor or the item is frozen by others, and noop is returned if it is not hit.", async () => {
    for (const [result, expected] of [
      ["lockLost", V4QueueEditLockLostError],
      ["editLocked", V4QueueItemEditLockedError],
      ["missing", V4CommandNoopError],
    ] as const) {
      const app = makeApp({ editQueueItem: vi.fn().mockResolvedValue(result) });
      const record = makeRecord({ app });
      await expect(
        new V4CommandExecutor(makeHost(record)).execute(
          envelope("editQueueItem", { queueItemId: "q-1", newText: "x", editorId: "editor-a" }),
        ),
      ).rejects.toBeInstanceOf(expected);
    }
  });

  it("applyQueueItemsConfig: Only change the model/mode of queue items that can still be rewritten, the text remains unchanged, and the rest is skipped", async () => {
    const editQueueItem = vi
      .fn()
      .mockImplementation(async (id: string) => (id === "q-locked" ? "editLocked" : "edited"));
    const app = makeApp({ editQueueItem });
    const record = makeRecord({ app });
    const items: Record<string, QueueItem> = {
      "q-1": queueItem(),
      "q-reserved": queueItem({
        queueItemId: "q-reserved",
        dispatch: { state: "reserved" } as QueueItem["dispatch"],
      }),
      "q-compact": queueItem({ queueItemId: "q-compact", kind: "compact", text: "/compact" }),
      "q-locked": queueItem({ queueItemId: "q-locked", sourceCommandId: "source-locked" }),
    };
    const deleteQueuedTurnExecution = vi.fn();
    const host = makeHost(record, {
      getQueueItem: vi.fn().mockImplementation((_s: string, id: string) => items[id] ?? null),
      deleteQueuedTurnExecution,
    });
    const modelSelection = { providerId: "provider-edit", modelId: "model-edit" };
    await new V4CommandExecutor(host).execute(
      envelope("applyQueueItemsConfig", {
        queueItemIds: ["q-1", "q-missing", "q-reserved", "q-compact", "q-locked"],
        modelSelection,
        mode: "yolo",
      }),
    );
    // Text default = core. Keep the original input: the projected text is normalized by genUi, and the context will be lost when written back.
    expect(editQueueItem).toHaveBeenCalledWith("q-1", undefined, {
      modelSelection,
      mode: "yolo",
      dropHighspeed: true,
    });
    expect(editQueueItem).toHaveBeenCalledTimes(2);
    expect(editQueueItem).toHaveBeenCalledWith("q-locked", undefined, expect.anything());
    expect(deleteQueuedTurnExecution).toHaveBeenCalledTimes(1);
    expect(deleteQueuedTurnExecution).toHaveBeenCalledWith("s1", "source-command-q1");
  });

  it("applyQueueItemsConfig: When only mode is changed, the model and Highspeed will not be changed; no change will be made to return noop.", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const deleteQueuedTurnExecution = vi.fn();
    const host = makeHost(record, {
      getQueueItem: vi.fn().mockReturnValue(queueItem()),
      deleteQueuedTurnExecution,
    });
    await new V4CommandExecutor(host).execute(
      envelope("applyQueueItemsConfig", { queueItemIds: ["q-1"], mode: "yolo" }),
    );
    expect(app.editQueueItem).toHaveBeenCalledWith("q-1", undefined, { mode: "yolo" });
    expect(deleteQueuedTurnExecution).not.toHaveBeenCalled();

    const missingHost = makeHost(makeRecord({ app: makeApp() }), {
      getQueueItem: vi.fn().mockReturnValue(null),
    });
    await expect(
      new V4CommandExecutor(missingHost).execute(
        envelope("applyQueueItemsConfig", { queueItemIds: ["q-1"], mode: "yolo" }),
      ),
    ).rejects.toBeInstanceOf(V4CommandNoopError);
  });

  it("lockQueueItemEdit: The lock ownership is editorId + envelope clientId, and the result is mapped to a distinguishable guard", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    await new V4CommandExecutor(makeHost(record)).execute({
      ...envelope("lockQueueItemEdit", { queueItemId: "q-1", editorId: "editor-a" }),
      clientId: "client-a",
      inputOrigin: "mobile",
    });
    expect(app.lockQueueItemEdit).toHaveBeenCalledWith("q-1", {
      editorId: "editor-a",
      clientId: "client-a",
      inputOrigin: "mobile",
    });
    for (const [result, expected] of [
      ["reserved", V4QueueItemReservedError],
      ["lockedByOther", V4QueueItemEditLockedError],
      ["missing", V4CommandNoopError],
    ] as const) {
      const failing = makeApp({ lockQueueItemEdit: vi.fn().mockResolvedValue(result) });
      await expect(
        new V4CommandExecutor(makeHost(makeRecord({ app: failing }))).execute(
          envelope("lockQueueItemEdit", { queueItemId: "q-1", editorId: "editor-a" }),
        ),
      ).rejects.toBeInstanceOf(expected);
    }
  });

  it("releaseQueueItemEdit: Reevaluation will automatically continue after unlocking; return to noop without lock", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const afterLegacyStateMutation = vi.fn().mockResolvedValue(undefined);
    await new V4CommandExecutor(makeHost(record, { afterLegacyStateMutation })).execute(
      envelope("releaseQueueItemEdit", { queueItemId: "q-1" }),
    );
    expect(app.releaseQueueItemEdit).toHaveBeenCalledWith("q-1");
    expect(afterLegacyStateMutation).toHaveBeenCalledWith(record, "queue_edit_lock_released");
    const unlocked = makeApp({ releaseQueueItemEdit: vi.fn().mockResolvedValue(false) });
    await expect(
      new V4CommandExecutor(makeHost(makeRecord({ app: unlocked }))).execute(
        envelope("releaseQueueItemEdit", { queueItemId: "q-1" }),
      ),
    ).rejects.toBeInstanceOf(V4CommandNoopError);
  });

  it("Frozen items: deletion, rearrangement and immediate sending all return guard.queueItemEditLocked and do not touch core", async () => {
    const lock = { editorId: "editor-a", clientId: "desktop" };
    const app = makeApp({ runtime: { getPendingInputEditLock: vi.fn(() => lock) } });
    const record = makeRecord({ app });
    const host = makeHost(record, { getQueueItem: vi.fn().mockReturnValue(queueItem()) });
    const executor = new V4CommandExecutor(host);
    await expect(
      executor.execute(envelope("deleteQueueItem", { queueItemId: "q-1" })),
    ).rejects.toBeInstanceOf(V4QueueItemEditLockedError);
    await expect(
      executor.execute(
        envelope("reorderQueueItem", { queueItemId: "q-1", beforeQueueItemId: null }),
      ),
    ).rejects.toBeInstanceOf(V4QueueItemEditLockedError);
    await expect(
      executor.execute(envelope("sendQueuedNow", { queueItemId: "q-1" })),
    ).rejects.toBeInstanceOf(V4QueueItemEditLockedError);
    expect(app.removeQueueItem).not.toHaveBeenCalled();
    expect(app.reorderQueueItem).not.toHaveBeenCalled();
    expect(app.reserveQueueItem).not.toHaveBeenCalled();
  });

  it("editQueueItem: typed compact is not editable to avoid kind and visible text splitting", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const host = makeHost(record, {
      getQueueItem: vi
        .fn()
        .mockReturnValue(queueItem({ kind: "compact", text: "/compact", attachments: [] })),
    });
    await expect(
      new V4CommandExecutor(host).execute(
        envelope("editQueueItem", { queueItemId: "q-1", newText: "disguised text" }),
      ),
    ).rejects.toBeInstanceOf(V4QueueItemNotEditableError);
    expect(app.editQueueItem).not.toHaveBeenCalled();
  });

  it("reorderQueueItem: beforeQueueItemId direct transmission (null=queue tail)", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const executor = new V4CommandExecutor(makeHost(record));
    await executor.execute(
      envelope("reorderQueueItem", { queueItemId: "q-2", beforeQueueItemId: "q-1" }),
    );
    expect(app.reorderQueueItem).toHaveBeenCalledWith("q-2", "q-1");
    await executor.execute(
      envelope("reorderQueueItem", { queueItemId: "q-2", beforeQueueItemId: null }),
    );
    expect(app.reorderQueueItem).toHaveBeenLastCalledWith("q-2", null);
  });

  it("setAutoDrain: direct drive app.setQueueAutoDrain", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const host = makeHost(record);
    await new V4CommandExecutor(host).execute(envelope("setAutoDrain", { autoDrain: true }));
    expect(app.setQueueAutoDrain).toHaveBeenCalledWith(true);
    expect(host.legacyMutations).toEqual(["queue_auto_drain_resumed"]);
  });

  it("setFollowupMode: direct drive app.setFollowupMode", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    await new V4CommandExecutor(makeHost(record)).execute(
      envelope("setFollowupMode", { mode: "guide" }),
    );
    expect(app.setFollowupMode).toHaveBeenCalledWith("guide");
  });

  it("Delete miss throws can identify noops and avoid restoring old consumed projections to composer", async () => {
    const app = makeApp({ removeQueueItem: vi.fn().mockResolvedValue(false) });
    const record = makeRecord({ app });
    const warn = vi.fn();
    await expect(
      new V4CommandExecutor(makeHost(record, { logger: { warn } })).execute(
        envelope("deleteQueueItem", { queueItemId: "q-gone" }),
      ),
    ).rejects.toMatchObject({
      reasonCode: "queue.itemMissing",
    } satisfies Partial<V4CommandNoopError>);
    expect(warn).toHaveBeenCalled();
  });
});

describe("v4 normal queue automatic consumption goal gate", () => {
  it.each(["active", "paused", "budget_limited"] as const)(
    "with target=%s, do not auto-consume even when the session is ready",
    (targetStatus) => {
      expect(
        shouldAutoDrainV4QueueHead({
          autoDrain: true,
          dispatchState: "queued",
          sessionBusy: false,
          targetStatus,
        }),
      ).toBe(false);
    },
  );

  it.each([null, "complete"] as const)(
    "with target=%s, keep the existing ready auto-consume semantics",
    (targetStatus) => {
      expect(
        shouldAutoDrainV4QueueHead({
          autoDrain: true,
          dispatchState: "queued",
          sessionBusy: false,
          targetStatus,
        }),
      ).toBe(true);
    },
  );
});

describe("v4 queue freeze editing (composer editing state)", () => {
  it("When the head of the team is frozen, the automatic continuation stops, and the following items remain waiting.", () => {
    expect(
      shouldAutoDrainV4QueueHead({
        autoDrain: true,
        dispatchState: "queued",
        editLocked: true,
        sessionBusy: false,
        targetStatus: null,
      }),
    ).toBe(false);
  });

  it("When the head of the queue is frozen and automatic continuation is enabled, new inputs in the idle state are queued to the end of the queue, and startNow does not skip the frozen items.", () => {
    const context = {
      phase: "completedSuccess" as const,
      goalStatus: null,
      compacting: false,
      goalVerifying: false,
      queueLength: 2,
      autoDrain: true,
      queueHeadEditLocked: true,
    };
    expect(computeInputRouting(context, "queue")).toEqual({
      mode: "enqueue",
      reasonCode: "queueHeadEditLocked",
    });
    // autoDrain=false is still the selection semantic of the pause queue and will not be overridden by freeze.
    expect(computeInputRouting({ ...context, autoDrain: false }, "queue").mode).toBe("choice");
  });

  it("sendText: Forced into FIFO when queue leader freezes, even if Core is idle", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const host = makeHost(record, {
      getInputRoutingMode: () => "enqueue",
      isQueueHeadEditLocked: () => true,
    });
    await new V4CommandExecutor(host).execute(
      envelope("sendText", {
        text: "new input",
        modelSelection: { providerId: "provider-a", modelId: "model-a" },
        mode: "build",
        planEnabled: false,
      }),
    );
    expect(app.sendInput).toHaveBeenCalledWith(
      expect.objectContaining({ text: "new input" }),
      expect.objectContaining({ requireQueue: true }),
    );
  });
});

describe("v4 native sendQueuedNow", () => {
  it("Highspeed queue applies single-round execution material at the boost boundary while the card is still valid", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const deleteQueuedTurnExecution = vi.fn();
    const host = makeHost(record, {
      getQueueItem: vi.fn().mockReturnValue(
        queueItem({
          // Queue-persistent normal submission model; temporary Highspeed Selection and credentials are only cached in CLI memory.
          modelSelection: ORDINARY_MODEL_SELECTION,
          highspeed: {
            schemaVersion: 1,
            cardId: "card-1",
            taskId: "s1",
            provider: "account-provider",
            model: "GLM-5.3",
            issuedAt: 1,
            expiresAt: Date.now() + 60_000,
          },
        }),
      ),
      readQueuedTurnExecution: vi.fn().mockReturnValue(HIGHSPEED_QUEUED_EXECUTION),
      deleteQueuedTurnExecution,
    });

    await new V4CommandExecutor(host).execute(envelope("sendQueuedNow", { queueItemId: "q-1" }));

    expect(host.readQueuedTurnExecution).toHaveBeenCalledWith("s1", "source-command-q1");
    expect(app.sendInput).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({
        intent: expect.objectContaining({
          highspeed: expect.objectContaining({ cardId: "card-1" }),
          modelSelection: HIGHSPEED_MODEL_SELECTION,
        }),
      }),
    );
    const sendOptions = app.sendInput.mock.calls[0]?.[1];
    // selectionScope=execution means "only applies to this round": no need to write back/restore the session model after promotion.
    expect(sendOptions.modelExecution.selectionScope).toBe("execution");
    await expect(
      sendOptions.modelExecution.requestDependencies.requestAuth.source.resolve(),
    ).resolves.toEqual(HIGHSPEED_MODEL_EXECUTION.requestAuth);
    expect(sendOptions.modelExecution.selectionFallback?.target).toEqual(ORDINARY_MODEL_SELECTION);
    // The credential has been frozen into this round, and the temporary copy is destroyed immediately to prevent the same card from being reused by subsequent queue items.
    expect(deleteQueuedTurnExecution).toHaveBeenCalledWith("s1", "source-command-q1");
  });

  it("Manual upgrade will use the same card execution materials supplemented by the command to avoid accidental downgrade after the CLI temporary state is missing.", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const highspeedMeta = {
      schemaVersion: 1 as const,
      cardId: "card-1",
      taskId: "s1",
      provider: "account-provider",
      model: "GLM-5.3",
      issuedAt: 1,
      expiresAt: Date.now() + 60_000,
    };
    const refreshedExecution = {
      ...HIGHSPEED_MODEL_EXECUTION,
      requestAuth: {
        apiKey: "card-1-refreshed-jwt",
        headers: { Authorization: "Bearer card-1-refreshed-jwt", "X-Highspeed-Card-ID": "card-1" },
      },
    };
    const host = makeHost(record, {
      getQueueItem: vi
        .fn()
        .mockReturnValue(
          queueItem({ highspeed: highspeedMeta, modelSelection: ORDINARY_MODEL_SELECTION }),
        ),
      readQueuedTurnExecution: vi.fn().mockReturnValue(undefined),
    });

    await new V4CommandExecutor(host).execute(
      envelope("sendQueuedNow", {
        queueItemId: "q-1",
        highspeedMeta,
        modelSelection: HIGHSPEED_MODEL_SELECTION,
        modelExecution: refreshedExecution,
      }),
    );

    expect(app.sendInput).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({
        intent: expect.objectContaining({
          highspeed: highspeedMeta,
          modelSelection: HIGHSPEED_MODEL_SELECTION,
        }),
      }),
    );
    // Supplementary materials take priority over memory temporary storage: here the CLI temporary storage is empty, and the new JWT brought by the command must be used to avoid downgrade.
    const sendOptions = app.sendInput.mock.calls[0]?.[1];
    await expect(
      sendOptions.modelExecution.requestDependencies.requestAuth.source.resolve(),
    ).resolves.toEqual(refreshedExecution.requestAuth);
  });

  it("When the Highspeed queue is promoted, if the card has expired, the acceleration mark will be removed and the normal model of the queue item will be used.", async () => {
    const sessionSelection = {
      providerId: "builtin:account-provider-team-coding-plan",
      modelId: "GLM-5.3",
    };
    const app = makeApp({
      runtime: { getSessionModelSelection: vi.fn().mockReturnValue(sessionSelection) },
    });
    const record = makeRecord({ app });
    const deleteQueuedTurnExecution = vi.fn();
    const host = makeHost(record, {
      getQueueItem: vi.fn().mockReturnValue(
        queueItem({
          modelSelection: ORDINARY_MODEL_SELECTION,
          highspeed: {
            schemaVersion: 1,
            cardId: "expired-card",
            taskId: "s1",
            provider: "account-provider",
            model: "GLM-5.3",
            issuedAt: 1,
            expiresAt: Date.now() - 1,
          },
        }),
      ),
      readQueuedTurnExecution: vi.fn().mockReturnValue(HIGHSPEED_QUEUED_EXECUTION),
      deleteQueuedTurnExecution,
    });

    await new V4CommandExecutor(host).execute(envelope("sendQueuedNow", { queueItemId: "q-1" }));

    const sendOptions = app.sendInput.mock.calls[0]?.[1];
    expect(sendOptions?.modelExecution).toBeUndefined();
    expect(sendOptions?.intent?.highspeed).toBeUndefined();
    // Queue items are snapshots as they are sent; downgrades must not look back at Session models that may have changed later.
    expect(sendOptions?.intent?.modelSelection).toEqual(ORDINARY_MODEL_SELECTION);
    expect(sendOptions?.intent?.modelSelection).not.toEqual(sessionSelection);
    expect(deleteQueuedTurnExecution).toHaveBeenCalledWith("s1", "source-command-q1");
  });

  it("The old queue persists the Highspeed Provider and migrates it back to the session normal model when execution is missing.", async () => {
    const sessionSelection = {
      providerId: "builtin:account-provider-team-coding-plan",
      modelId: "GLM-5.3",
    };
    const app = makeApp({
      runtime: { getSessionModelSelection: vi.fn().mockReturnValue(sessionSelection) },
    });
    const record = makeRecord({ app });
    const host = makeHost(record, {
      getQueueItem: vi.fn().mockReturnValue(
        queueItem({
          modelSelection: HIGHSPEED_MODEL_SELECTION,
          highspeed: {
            schemaVersion: 1,
            cardId: "legacy-card",
            taskId: "s1",
            provider: "account-provider",
            model: "GLM-5.3",
            issuedAt: 1,
            expiresAt: Date.now() + 60_000,
          },
        }),
      ),
      readQueuedTurnExecution: vi.fn().mockReturnValue(undefined),
    });

    await new V4CommandExecutor(host).execute(envelope("sendQueuedNow", { queueItemId: "q-1" }));

    const sendOptions = app.sendInput.mock.calls[0]?.[1];
    expect(sendOptions?.modelExecution).toBeUndefined();
    expect(sendOptions?.intent?.highspeed).toBeUndefined();
    expect(sendOptions?.intent?.modelSelection).toEqual(sessionSelection);
    expect(sendOptions?.intent?.modelSelection).not.toEqual(HIGHSPEED_MODEL_SELECTION);
  });

  it("promotes quote-only input with its original sender metadata", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const host = makeHost(record);
    const conversationQuotes = [{ text: "original", senderName: "Ryan Bot", senderId: "app-bot" }];
    vi.mocked(host.getQueueItem!).mockReturnValue(
      queueItem({ text: "", attachments: [], conversationQuotes }),
    );
    await new V4CommandExecutor(host).execute(envelope("sendQueuedNow", { queueItemId: "q-1" }));
    expect(app.sendInput).toHaveBeenCalledWith(
      expect.objectContaining({ text: "" }),
      expect.objectContaining({ intent: expect.objectContaining({ conversationQuotes }) }),
    );
  });
  it.each(["plan", "guarded", "yolo"] as const)(
    "%s queue preserves mode/intent/attachments: reserve → start → remove",
    async (mode) => {
      const app = makeApp();
      const record = makeRecord({ app });
      const host = makeHost(record, { getQueueItem: vi.fn().mockReturnValue(queueItem({ mode })) });
      await new V4CommandExecutor(host).execute(envelope("sendQueuedNow", { queueItemId: "q-1" }));
      expect(host.getQueueItem).toHaveBeenCalledWith("s1", "q-1");
      expect(app.reserveQueueItem).toHaveBeenCalledWith("q-1", "cmd-q1", expect.any(Object));
      expect(app.markQueueItemPromoting).toHaveBeenCalledWith("q-1", "cmd-q1", expect.any(Object));
      expect(app.sendInput).toHaveBeenCalledWith(
        {
          text: "queued original",
          attachments: [expect.objectContaining({ path: "/tmp/note.txt", filename: "note.txt" })],
        },
        expect.objectContaining({
          delivery: "start_turn",
          inputId: "source-command-q1",
          queryId: "source-command-q1",
          intent: expect.objectContaining({
            sourceCommandId: "source-command-q1",
            queueItemId: "q-1",
            clientId: "mobile-client",
            modelSelection: {
              providerId: "provider-at-submit",
              modelId: "model-at-submit",
              options: { reasoningLevel: "high" },
            },
            mode,
            attachmentRefs: [
              { ref: "/tmp/note.txt", fileName: "note.txt", mime: "text/plain", bytes: 9 },
            ],
          }),
        }),
      );
      expect(app.removeQueueItem).toHaveBeenCalledWith(
        "q-1",
        expect.objectContaining({ reason: "promoted", reservationId: "cmd-q1" }),
      );
      expect(app.sendInput.mock.invocationCallOrder[0]).toBeLessThan(
        app.removeQueueItem.mock.invocationCallOrder[0],
      );
    },
  );

  it("Promote/remove directly after Core admission without waiting for turn completion", async () => {
    const turnGate = deferred<void>();
    const app = makeApp({
      sendInput: vi.fn().mockResolvedValue({
        completion: turnGate.promise,
        kind: "started_turn",
        turnId: "turn-q1",
      }),
    });
    const record = makeRecord({ app });
    const host = makeHost(record);

    await new V4CommandExecutor(host).execute(envelope("sendQueuedNow", { queueItemId: "q-1" }));

    // After Core admission is completed, the queue item is removed without waiting for the background turn to complete.
    expect(app.removeQueueItem).toHaveBeenCalledWith(
      "q-1",
      expect.objectContaining({ reason: "promoted", reservationId: "cmd-q1" }),
    );
    expect(app.releaseQueueItemReservation).not.toHaveBeenCalled();
    turnGate.resolve(undefined);
    await flushDetachedWork();
  });

  it("TurnStarted still completes promotion when messageId is missing, and only omits repo attribution", async () => {
    const app = makeApp({
      sendInput: vi.fn().mockResolvedValue({
        completion: Promise.resolve({}),
        kind: "started_turn",
        turnId: "turn-q1",
      }),
    });

    await expect(
      new V4CommandExecutor(makeHost(makeRecord({ app }))).execute(
        envelope("sendQueuedNow", { queueItemId: "q-1" }),
      ),
    ).resolves.toBeUndefined();

    expect(app.removeQueueItem).toHaveBeenCalledWith(
      "q-1",
      expect.objectContaining({ reason: "promoted", reservationId: "cmd-q1" }),
    );
    expect(app.releaseQueueItemReservation).not.toHaveBeenCalled();
  });

  it("Soft access control: pre-start failure, remember promoted, release reservation, return to queued", async () => {
    const app = makeApp({
      sendInput: vi.fn().mockRejectedValue(new Error("runtime failed before queue TurnStarted")),
    });
    const record = makeRecord({ app });

    const executing = new V4CommandExecutor(makeHost(record)).execute(
      envelope("sendQueuedNow", { queueItemId: "q-1" }),
    );
    void executing.catch(() => undefined);
    await flushDetachedWork();
    await expect(executing).rejects.toMatchObject({
      message: expect.stringContaining("runtime failed"),
    });

    expect(app.removeQueueItem).not.toHaveBeenCalled();
    expect(app.releaseQueueItemReservation).toHaveBeenCalledWith(
      "q-1",
      "cmd-q1",
      expect.any(Object),
    );
  });

  it("goal queue item: sendQueuedNow takes the goal command path and is not resent as a normal prompt.", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const host = makeHost(record, {
      getQueueItem: vi.fn().mockReturnValue({
        ...queueItem(),
        queueItemId: "q-goal",
        sourceCommandId: "source-goal",
        kind: "sendGoalCommand" as const,
        text: "/goal queued goal",
      }),
    } as never);
    await new V4CommandExecutor(host).execute(envelope("sendQueuedNow", { queueItemId: "q-goal" }));
    expect(app.removeQueueItem).toHaveBeenCalledWith(
      "q-goal",
      expect.objectContaining({ reason: "promoted", reservationId: "cmd-q1" }),
    );
    expect(app.sendInput).not.toHaveBeenCalled();
    expect(app.setTarget).toHaveBeenCalledWith(
      expect.objectContaining({
        displayText: "/goal queued goal",
        objective: "queued goal",
        status: "active",
        intent: expect.objectContaining({
          sourceCommandId: "source-goal",
          text: "queued goal",
        }),
      }),
    );
  });

  it.each([false, true])(
    "compact queue item: promotion preserves the original selection, autoDrain=%s",
    async (autoDrainPromotion) => {
      let finishCompact!: () => void;
      const compactGate = new Promise<Record<string, never>>((resolve) => {
        finishCompact = () => resolve({});
      });
      const app = makeApp({ submitPrompt: vi.fn().mockReturnValue(compactGate) });
      const record = makeRecord({ app });
      const host = makeHost(record, {
        getQueueItem: vi.fn().mockReturnValue(
          queueItem({
            queueItemId: "q-compact",
            sourceCommandId: "source-compact",
            kind: "compact",
            text: "/compact",
            attachments: [],
          }),
        ),
        recordPersistentCommandFact: vi.fn().mockResolvedValue(undefined),
      });
      await new V4CommandExecutor(host).execute(
        Object.assign(envelope("sendQueuedNow", { queueItemId: "q-compact" }), {
          __v4ExecutionContext: autoDrainPromotion ? { autoDrainPromotion: true } : undefined,
        }),
      );
      expect(app.submitPrompt).toHaveBeenCalledWith(
        "/compact",
        expect.objectContaining({
          inputId: "source-compact",
          intent: expect.objectContaining({
            sourceCommandId: "source-compact",
            queueItemId: "q-compact",
            admissionSeq: 7,
            modelSelection: queueItem().modelSelection,
          }),
        }),
      );
      expect(app.sendInput).not.toHaveBeenCalled();
      expect(app.removeQueueItem).toHaveBeenCalledWith(
        "q-compact",
        expect.objectContaining({ reason: "promoted", reservationId: "cmd-q1" }),
      );
      expect(host.legacyMutations).toContain("queue_compact_promoted");
      finishCompact();
      await new Promise((resolve) => setTimeout(resolve, 0));
    },
  );

  it("Running session: stop (only abort, not await) → polling, etc. finally release the lock → resend", async () => {
    const calls: string[] = [];
    const app = makeApp({
      sendInput: vi.fn().mockImplementation(async (_input, options) => {
        calls.push("resend");
        options?.onTurnStartedObserved?.({
          id: "event-queue-resend-turn-started",
          type: SessionEventType.TurnStarted,
          payload: { messageId: "msg-event-queue-resend-turn-started" },
        });
        return {};
      }),
    });
    const controller = new AbortController();
    // Finally, simulate background turn: delay 60ms (>1 polling interval) after receiving abort before releasing the lock.
    controller.signal.addEventListener("abort", () => {
      calls.push("abort");
      setTimeout(() => {
        calls.push("release");
        record.activeAbortController = undefined;
      }, 60);
    });
    const record = makeRecord({ app, activeAbortController: controller });
    await new V4CommandExecutor(makeHost(record)).execute(
      envelope("sendQueuedNow", { queueItemId: "q-1" }),
    );
    // Key sequence: abort → lock release → resend (otherwise it will hit "A prompt is already running").
    expect(calls).toEqual(["abort", "release", "resend"]);
    expect(app.sendInput).toHaveBeenCalledWith(
      expect.objectContaining({ text: "queued original" }),
      expect.objectContaining({ inputId: "source-command-q1" }),
    );
  });

  it("Play back trusted identities when the automation queue is promoted, and clean up after the turn ends", async () => {
    const completion = deferred<unknown>();
    const app = makeApp({
      sendInput: vi.fn().mockImplementation(async (_input, options) => {
        options?.onTurnStartedObserved?.({
          id: "event-automation-queue-turn-started",
          type: SessionEventType.TurnStarted,
          payload: { messageId: "msg-automation-queue-turn-started" },
        });
        return {
          completion: completion.promise,
          kind: "started_turn",
          turnId: "turn-automation-queued",
        };
      }),
    });
    const record = makeRecord({ app });
    const item = queueItem({ attachments: [], automationId: "automation-queued" });

    await new V4CommandExecutor(makeHost(record, { getQueueItem: () => item })).execute(
      envelope("sendQueuedNow", { queueItemId: item.queueItemId }),
    );

    expect(app.sendInput).toHaveBeenCalledWith(
      expect.objectContaining({ text: item.text }),
      expect.objectContaining({
        automationId: "automation-queued",
        inputId: item.sourceCommandId,
        requireIdle: true,
      }),
    );
    expect(record.activeAutomationId).toBe("automation-queued");

    completion.resolve({});
    await flushDetachedWork();
    expect(record.activeAutomationId).toBeUndefined();
  });

  // When manual promotion actually preempts the old execution, the clicked text is also a normal user message, which is the same as automatic drain.
  it.each([
    { stopKind: "stopped", withAttachment: false, autoDrain: false },
    { stopKind: "idle", withAttachment: false, autoDrain: false },
    { stopKind: "stopped", withAttachment: false, autoDrain: true },
  ])(
    "immediate queue send is still ordinary user input: $stopKind / attachment=$withAttachment / auto=$autoDrain",
    async ({ stopKind, withAttachment, autoDrain }) => {
      const stopActiveForegroundExecution = vi
        .fn()
        .mockReturnValue(
          stopKind === "stopped"
            ? { kind: "stopped", foregroundExecutionId: "foreground-1" }
            : { kind: "idle" },
        );
      const app = makeApp({ runtime: { stopActiveForegroundExecution } });
      const item = queueItem(withAttachment ? {} : { attachments: [] });
      await new V4CommandExecutor(
        makeHost(makeRecord({ app }), { getQueueItem: () => item }),
      ).execute(
        envelope("sendQueuedNow", { queueItemId: "q-1" }),
        undefined,
        autoDrain ? { autoDrainPromotion: true } : undefined,
      );
      expect(app.sendInput).toHaveBeenCalledTimes(1);
      const [input, options] = app.sendInput.mock.calls[0]!;
      expect(input.text).toBe(item.text);
      expect(options).not.toHaveProperty("inputPresentation");
      expect(options).toMatchObject({
        inputId: item.sourceCommandId,
        requireIdle: true,
        intent: {
          sourceCommandId: item.sourceCommandId,
          clientId: item.clientId,
          requestedDelivery: "queue",
        },
      });
      expect(stopActiveForegroundExecution).toHaveBeenCalledTimes(autoDrain ? 0 : 1);
      expect(app.removeQueueItem).toHaveBeenCalledWith(
        "q-1",
        expect.objectContaining({ reason: "promoted", reservationId: "cmd-q1" }),
      );
    },
  );

  it("M07a: Send immediately while running and mark internal preemption as reserved queue auto-drain", async () => {
    const calls: string[] = [];
    let record!: V4SessionRecordView;
    const stopActiveForegroundExecution = vi.fn().mockImplementation(() => {
      calls.push("runtime-stop");
      setTimeout(() => {
        calls.push("release");
        record.activeAbortController = undefined;
      }, 20);
      return { kind: "stopped", foregroundExecutionId: "foreground-1" };
    });
    const app = makeApp({
      runtime: { stopActiveForegroundExecution },
      sendInput: vi.fn().mockImplementation(async (_input, options) => {
        calls.push("resend");
        options?.onTurnStartedObserved?.({
          id: "event-queue-preserve-turn-started",
          type: SessionEventType.TurnStarted,
          payload: { messageId: "msg-event-queue-preserve-turn-started" },
        });
        return {};
      }),
    });
    const controller = new AbortController();
    record = makeRecord({ app, activeAbortController: controller });

    await new V4CommandExecutor(makeHost(record)).execute(
      envelope("sendQueuedNow", { queueItemId: "q-1" }),
    );

    expect(stopActiveForegroundExecution).toHaveBeenCalledWith({
      preserveQueueAutoDrainOnCancel: true,
      reason: "v4 sendQueuedNow preempts active turn",
    });
    expect(controller.signal.aborted).toBe(false);
    expect(calls).toEqual(["runtime-stop", "release", "resend"]);
  });

  it("M06k: Send directly and immediately and mark internal preemption as reserved queue auto-drain", async () => {
    // Whether the foreground sub-agent switches to the background is determined by this mark (core generates an input preemption reason accordingly), and the two immediate sending entries must be consistent.
    let record!: V4SessionRecordView;
    const stopActiveForegroundExecution = vi.fn().mockImplementation(() => {
      setTimeout(() => {
        record.activeAbortController = undefined;
      }, 20);
      return { kind: "stopped", foregroundExecutionId: "foreground-1" };
    });
    const app = makeApp({
      runtime: {
        getSessionModelSelection: () => ({ providerId: "provider-test", modelId: "model-test" }),
        stopActiveForegroundExecution,
      },
      sendInput: vi.fn().mockImplementation(async (_input, options) => {
        options?.onTurnStartedObserved?.({
          id: "event-start-now-preserve-turn-started",
          type: SessionEventType.TurnStarted,
          payload: { messageId: "msg-event-start-now-preserve-turn-started" },
        });
        return {};
      }),
    });
    record = makeRecord({ app, activeAbortController: new AbortController() });

    await new V4CommandExecutor(makeHost(record)).execute(
      envelope("sendText", { text: "send this now", requestedDelivery: "startNow" }),
    );

    expect(stopActiveForegroundExecution).toHaveBeenCalledWith({
      preserveQueueAutoDrainOnCancel: true,
      reason: "v4 sendText startNow preempts active turn",
    });
  });

  it("BG42: When the notification only occupies the Core foreground, it still stops first and then increases the queue item.", async () => {
    const calls: string[] = [];
    let activeForegroundExecutionId: string | undefined = "notification-foreground-1";
    const stopActiveForegroundExecution = vi.fn().mockImplementation(() => {
      calls.push("runtime-stop");
      setTimeout(() => {
        calls.push("runtime-release");
        activeForegroundExecutionId = undefined;
      }, 60);
      return { kind: "stopped", foregroundExecutionId: "notification-foreground-1" };
    });
    const app = makeApp({
      runtime: {
        getActiveForegroundExecutionId: vi.fn(() => activeForegroundExecutionId),
        stopActiveForegroundExecution,
      },
      sendInput: vi.fn().mockImplementation(async (_input, options) => {
        // Bug reason: model-only notification turn is only registered in Core foreground authority.
        // Bootstrap does not have activeAbortController. real input facade when old foreground is not stopped
        // The same queue item will be received as a steer, so the TurnStarted authority will not be submitted.
        if (activeForegroundExecutionId !== undefined) {
          calls.push("steer-old-notification");
          return {};
        }
        calls.push("resend");
        options?.onTurnStartedObserved?.({
          id: "event-notification-send-now-turn-started",
          type: SessionEventType.TurnStarted,
          payload: { messageId: "msg-event-notification-send-now-turn-started" },
        });
        return {};
      }),
    });
    const record = makeRecord({ app });

    await new V4CommandExecutor(makeHost(record)).execute(
      envelope("sendQueuedNow", { queueItemId: "q-1" }),
    );

    expect(record.activeAbortController).toBeUndefined();
    expect(stopActiveForegroundExecution).toHaveBeenCalledWith({
      preserveQueueAutoDrainOnCancel: true,
      reason: "v4 sendQueuedNow preempts active turn",
    });
    expect(calls).toEqual(["runtime-stop", "runtime-release", "resend"]);
    expect(app.removeQueueItem).toHaveBeenCalledWith(
      "q-1",
      expect.objectContaining({ reason: "promoted", reservationId: "cmd-q1" }),
    );
  });

  it("BG42: Timeout occurs when Core foreground stop is not released, and the original queue item remains available for retry.", async () => {
    vi.useFakeTimers();
    const stopActiveForegroundExecution = vi.fn().mockReturnValue({
      kind: "stopped",
      foregroundExecutionId: "notification-foreground-stuck",
    });
    const app = makeApp({
      runtime: {
        getActiveForegroundExecutionId: vi.fn(() => "notification-foreground-stuck"),
        stopActiveForegroundExecution,
      },
    });
    const record = makeRecord({ app });
    const pending = new V4CommandExecutor(makeHost(record)).execute(
      envelope("sendQueuedNow", { queueItemId: "q-1" }),
    );
    const assertion = expect(pending).rejects.toBeInstanceOf(V4SessionIdleTimeoutError);

    await vi.advanceTimersByTimeAsync(5_100);
    await assertion;

    expect(app.sendInput).not.toHaveBeenCalled();
    expect(app.removeQueueItem).not.toHaveBeenCalled();
    expect(app.releaseQueueItemReservation).toHaveBeenCalledWith(
      "q-1",
      "cmd-q1",
      expect.any(Object),
    );
  });

  it("BG44: The promotion window after notification A is released must not be occupied by notification B.", async () => {
    const calls: string[] = [];
    let activeForegroundExecutionId: string | undefined = "notification-a";
    let foregroundPromotionLeaseId: string | undefined;
    let foregroundPromotionInputId: string | undefined;
    const acquireForegroundPromotionLease = vi
      .fn()
      .mockImplementation(({ leaseId, promotedInputId }) => {
        if (foregroundPromotionLeaseId && foregroundPromotionLeaseId !== leaseId) {
          return { kind: "conflict", leaseId: foregroundPromotionLeaseId };
        }
        foregroundPromotionLeaseId = leaseId;
        foregroundPromotionInputId = promotedInputId;
        calls.push("acquire-promotion-lease");
        return { kind: "acquired", leaseId };
      });
    const releaseForegroundPromotionLease = vi.fn().mockImplementation((leaseId) => {
      if (foregroundPromotionLeaseId === leaseId) foregroundPromotionLeaseId = undefined;
      foregroundPromotionInputId = undefined;
    });
    const stopActiveForegroundExecution = vi.fn().mockImplementation(() => {
      calls.push("stop-notification-a");
      activeForegroundExecutionId = undefined;
      return { kind: "stopped", foregroundExecutionId: "notification-a" };
    });
    const sendInput = vi.fn().mockImplementation(async (_input, options) => {
      if (options?.inputId === foregroundPromotionInputId) {
        foregroundPromotionLeaseId = undefined;
        foregroundPromotionInputId = undefined;
      }
      if (activeForegroundExecutionId !== undefined) {
        calls.push("promoted-prompt-rejected");
        throw new Error("A runtime foreground command is already active");
      }
      calls.push("promoted-prompt-started");
      options?.onTurnStartedObserved?.({
        id: "event-bg44-promoted-turn-started",
        type: SessionEventType.TurnStarted,
        payload: { messageId: "msg-event-bg44-promoted-turn-started" },
      });
      return {};
    });
    const app = makeApp({
      runtime: {
        acquireForegroundPromotionLease,
        getActiveForegroundExecutionId: vi.fn(() => activeForegroundExecutionId),
        releaseForegroundPromotionLease,
        stopActiveForegroundExecution,
      },
      markQueueItemPromoting: vi.fn().mockImplementation(async () => {
        calls.push("queue-item-promoting");
        // Recurring runtime command drain obtains scheduling rights between stop/wait and startPromptTurn.
        queueMicrotask(() => {
          if (
            activeForegroundExecutionId === undefined &&
            foregroundPromotionLeaseId === undefined
          ) {
            activeForegroundExecutionId = "notification-b";
            calls.push("notification-b-started");
          }
        });
        return true;
      }),
      sendInput,
    });

    await new V4CommandExecutor(makeHost(makeRecord({ app }))).execute(
      envelope("sendQueuedNow", { queueItemId: "q-1" }),
    );

    expect(calls).toEqual([
      "acquire-promotion-lease",
      "stop-notification-a",
      "queue-item-promoting",
      "promoted-prompt-started",
    ]);
    expect(acquireForegroundPromotionLease).toHaveBeenCalledWith({
      leaseId: "queue-promotion:cmd-q1",
      mode: "after-current",
      promotedInputId: "source-command-q1",
    });
    expect(app.removeQueueItem).toHaveBeenCalledOnce();
  });

  it("Running + active goal: first pause goal and then abort (barrier order) + legacy broadcast", async () => {
    const calls: string[] = [];
    const app = makeApp({
      readTarget: vi.fn().mockResolvedValue({ targetID: "g1", status: "active" }),
      updateTargetStatus: vi.fn().mockImplementation(async () => {
        calls.push("pause");
        return { targetID: "g1", status: "paused" };
      }),
    });
    const controller = new AbortController();
    controller.signal.addEventListener("abort", () => {
      calls.push("abort");
      record.activeAbortController = undefined;
    });
    const record = makeRecord({ app, activeAbortController: controller });
    const host = makeHost(record);
    await new V4CommandExecutor(host).execute(envelope("sendQueuedNow", { queueItemId: "q-1" }));
    expect(calls).toEqual(["pause", "abort"]);
    expect(host.legacyMutations).toContain("send_queued_now_goal_paused");
  });

  it("5s timeout: the lock is never released → V4SessionIdleTimeoutError and is not retransmitted.", async () => {
    vi.useFakeTimers();
    const stopActiveForegroundExecution = vi.fn().mockReturnValue({
      kind: "stopped",
      foregroundExecutionId: "foreground-timeout",
    });
    const app = makeApp({
      runtime: { stopActiveForegroundExecution },
    });
    const controller = new AbortController();
    // Do not hang abort monitoring: simulate a stuck turn, and finally never release the lock.
    const record = makeRecord({ app, activeAbortController: controller });
    const pending = new V4CommandExecutor(makeHost(record)).execute(
      envelope("sendQueuedNow", { queueItemId: "q-1" }),
    );
    const assertion = expect(pending).rejects.toBeInstanceOf(V4SessionIdleTimeoutError);
    await vi.advanceTimersByTimeAsync(5_100);
    await assertion;
    expect(app.sendInput).not.toHaveBeenCalled();
    expect(app.removeQueueItem).not.toHaveBeenCalled();
    expect(app.releaseQueueItemReservation).toHaveBeenCalledWith(
      "q-1",
      "cmd-q1",
      expect.any(Object),
    );
    expect(stopActiveForegroundExecution).toHaveBeenCalledWith({
      preserveQueueAutoDrainOnCancel: true,
      reason: "v4 sendQueuedNow preempts active turn",
    });
  });

  it("The original text cannot be found (drained/deleted or the id is invalid): Reject and never delete blindly", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const host = makeHost(record, {
      getQueueItem: vi.fn().mockReturnValue(null),
    });
    await expect(
      new V4CommandExecutor(host).execute(envelope("sendQueuedNow", { queueItemId: "q-missing" })),
    ).rejects.toBeInstanceOf(V4QueueItemTextUnavailableError);
    expect(app.removeQueueItem).not.toHaveBeenCalled();
    expect(app.sendInput).not.toHaveBeenCalled();
  });

  it("Host missed getQueueItem capability: also rejected (cannot degenerate into text-only resend)", async () => {
    const app = makeApp();
    const record = makeRecord({ app });
    const host = makeHost(record, { getQueueItem: undefined });
    await expect(
      new V4CommandExecutor(host).execute(envelope("sendQueuedNow", { queueItemId: "q-1" })),
    ).rejects.toBeInstanceOf(V4QueueItemTextUnavailableError);
  });

  it("The same queue item has been reserved by the other end: explicitly rejected and no stop/start/remove", async () => {
    const app = makeApp({ reserveQueueItem: vi.fn().mockResolvedValue(false) });
    const controller = new AbortController();
    const record = makeRecord({ app, activeAbortController: controller });
    await expect(
      new V4CommandExecutor(makeHost(record)).execute(
        envelope("sendQueuedNow", { queueItemId: "q-1" }),
      ),
    ).rejects.toBeInstanceOf(V4QueueItemReservedError);
    expect(controller.signal.aborted).toBe(false);
    expect(app.sendInput).not.toHaveBeenCalled();
    expect(app.removeQueueItem).not.toHaveBeenCalled();
  });

  it("start barrier failed: the model is no longer in the Registry during promotion, the reservation is released, and the original queue item is not removed.", async () => {
    // Provider is removed from the shelves during the queuing period (package expiration/account switching): Promote access to the same model as sendText, and reject it before Core modeling.
    const app = makeApp({ listModels: () => [] });
    const record = makeRecord({ app });
    const host = makeHost(record);
    await expect(
      new V4CommandExecutor(host).execute(envelope("sendQueuedNow", { queueItemId: "q-1" })),
    ).rejects.toMatchObject({ reasonCode: "modelUnavailable" });
    expect(app.sendInput).not.toHaveBeenCalled();
    expect(app.releaseQueueItemReservation).toHaveBeenCalledWith(
      "q-1",
      "cmd-q1",
      expect.any(Object),
    );
    expect(app.removeQueueItem).not.toHaveBeenCalled();
  });
});
