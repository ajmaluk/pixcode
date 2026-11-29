import { describe, expect, it } from "vitest";
import {
  HookEventName,
  SessionEventType,
  createWorkspaceHookBundleSnapshot,
  type ExecutionPort,
  type HookExecutionDescriptor,
  type HookInput,
  type HookRunLifecyclePayload,
  type SessionEvent,
  type WorkspaceHookBundleSnapshot,
} from "@pixcode/contracts";
import type { WorkspaceHookScriptState } from "@pixcode/shared/workspace-hook-discovery";
import {
  WorkspaceHookTrustCoordinator,
  createConfiguredHookRunner,
  createInMemoryHookRunner,
  createWorkspaceHookRuntimeAdmission,
  createWorkspaceHookTrustRecords,
} from "../src/hooks/index.js";

/**
 * D24 (ZP-20261110-06): Review the entry script before dispatching Hook for projects with scriptEntry.
 * Replace or delete the trusted script in the session before repair, and subsequent dispatch will still start the process according to the old Trust.
 */

const WORKSPACE = "/workspace";
const BUNDLE = "c".repeat(64);
const DIGEST = "a".repeat(64);
const TRUSTED_SHA = "1".repeat(64);

function snapshot(state: WorkspaceHookScriptState): WorkspaceHookBundleSnapshot {
  return createWorkspaceHookBundleSnapshot({
    schemaVersion: 1,
    workspaceIdentity: WORKSPACE,
    discoveredAt: "2026-11-13T00:00:00.000Z",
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
        event: HookEventName.SessionStart,
        matcherIndex: 0,
        hookIndex: 0,
        sourceFileIndex: 0,
        sourceRelativePath: ".pixcode/config.json",
        matcher: null,
        type: "command",
        command: "bash .pixcode/hook.sh",
        resolvedTimeoutMs: 60_000,
        resolvedMaxOutputBytes: 32_768,
        scriptEntry: { path: ".pixcode/hook.sh", state },
        sourceRootEnabled: true,
        declarationEnabled: true,
        runtimeHooksEnabled: true,
        configuredEnabled: true,
        editable: true,
        declarationDigestAlgorithm: "sha256",
        hookDeclarationDigest: DIGEST,
      },
    ],
    digestAlgorithm: "sha256",
    bundleDigest: BUNDLE,
  });
}

function trustedCoordinator(hookSnapshot: WorkspaceHookBundleSnapshot) {
  const coordinator = new WorkspaceHookTrustCoordinator({ coordinatorEpoch: "epoch-script" });
  coordinator.replacePersistentTrustRecords(
    createWorkspaceHookTrustRecords({
      snapshot: hookSnapshot,
      reviewItemIds: ["item-0"],
      grantedAt: "2026-11-13T00:00:00.000Z",
    }),
    { status: "ok" },
  );
  return coordinator;
}

function executionPort(commands: string[]): ExecutionPort {
  return {
    async run(request) {
      commands.push(request.command.mode === "shell" ? request.command.command : request.command.file);
      const now = new Date("2026-11-13T00:00:00.000Z");
      return {
        status: "completed",
        exitCode: 0,
        stdout: { text: "", bytes: 0, truncated: false },
        stderr: { text: "", bytes: 0, truncated: false },
        durationMs: 1,
        timedOut: false,
        cancelled: false,
        startedAt: now,
        completedAt: now,
      };
    },
  };
}

function sessionStartInput(cwd = WORKSPACE): HookInput {
  return {
    cwd,
    hookEventName: HookEventName.SessionStart,
    mode: "build",
    sessionId: "session-1" as never,
    source: "startup",
    timestamp: "2026-11-13T00:00:00.000Z",
    traceId: "trace-1" as never,
  };
}

async function runOnce(input: {
  recorded: WorkspaceHookScriptState;
  current: WorkspaceHookScriptState | (() => Promise<WorkspaceHookScriptState>);
  inject?: boolean;
  trusted?: boolean;
  beforeResolve?: (coordinator: WorkspaceHookTrustCoordinator) => void;
}) {
  const hookSnapshot = snapshot(input.recorded);
  const coordinator =
    input.trusted === false
      ? new WorkspaceHookTrustCoordinator({ coordinatorEpoch: "epoch-script" })
      : trustedCoordinator(hookSnapshot);
  if (input.trusted === false) coordinator.replacePersistentTrustRecords([], { status: "missing" });
  const reads: Array<{ cwd: string; path: string }> = [];
  const admission = createWorkspaceHookRuntimeAdmission({
    coordinator,
    ready: Promise.resolve(),
    snapshot: hookSnapshot,
    ...(input.inject === false
      ? {}
      : {
          readScriptState: async (cwd: string, path: string) => {
            reads.push({ cwd, path });
            input.beforeResolve?.(coordinator);
            return typeof input.current === "function" ? input.current() : input.current;
          },
        }),
  });
  const events: SessionEvent[] = [];
  const commands: string[] = [];
  const runner = createConfiguredHookRunner({
    config: { enabled: true, events: {}, maxOutputBytes: 32_768, timeoutMs: 60_000 },
    emitEvent: async (event) => {
      events.push(event);
    },
    executionPort: executionPort(commands),
    getWorkingDirectory: () => WORKSPACE,
    workspaceHookAdmission: admission,
    workspaceHookSnapshot: hookSnapshot,
  });
  if (!runner) throw new Error("expected configured runner");
  await admission.activate("startup");
  await runner.run(sessionStartInput("/workspace/sub"), { matchValue: "startup" });
  const payload = events[0]?.payload as HookRunLifecyclePayload | undefined;
  return { admission, commands, events, payload, reads };
}

describe("Review Workspace Hook entry script before dispatch (D24)", () => {
  it("The content is the same as the record: execute after checking according to the actual cwd, the command remains unchanged", async () => {
    const result = await runOnce({
      recorded: { kind: "file", sha256: TRUSTED_SHA },
      current: { kind: "file", sha256: TRUSTED_SHA },
    });
    expect(result.reads).toEqual([{ cwd: "/workspace/sub", path: ".pixcode/hook.sh" }]);
    expect(result.commands).toEqual(["bash .pixcode/hook.sh"]);
    expect(result.events[0]?.type).toBe(SessionEventType.HookRunStarted);
  });

  it("Script content changes in session: HookRunBlocked(declaration_changed), no process is created", async () => {
    const result = await runOnce({
      recorded: { kind: "file", sha256: TRUSTED_SHA },
      current: { kind: "file", sha256: "2".repeat(64) },
    });
    expect(result.commands).toEqual([]);
    expect(result.events.map((event) => event.type)).toEqual([SessionEventType.HookRunBlocked]);
    expect(result.payload?.errorCode).toBe("workspace_hook_declaration_changed");
  });

  it.each([{ kind: "missing" }, { kind: "unverifiable" }] as const)(
    "script becomes %j in the session: HookRunBlocked(script_unavailable)",
    async (current) => {
      const result = await runOnce({
        recorded: { kind: "file", sha256: TRUSTED_SHA },
        current,
      });
      expect(result.commands).toEqual([]);
      expect(result.payload?.errorCode).toBe("workspace_hook_script_unavailable");
    },
  );

  it("Revoke during review: Recheck admission and block after review returns", async () => {
    const result = await runOnce({
      recorded: { kind: "file", sha256: TRUSTED_SHA },
      current: { kind: "file", sha256: TRUSTED_SHA },
      beforeResolve: (coordinator) =>
        coordinator.revoke({ workspaceIdentity: WORKSPACE, hookDeclarationDigests: [DIGEST] }),
    });
    expect(result.commands).toEqual([]);
    expect(result.payload?.errorCode).toBe("workspace_hooks_revoked");
  });

  it("fail closed when no read port is injected", async () => {
    const result = await runOnce({
      recorded: { kind: "file", sha256: TRUSTED_SHA },
      current: { kind: "file", sha256: TRUSTED_SHA },
      inject: false,
    });
    expect(result.commands).toEqual([]);
    expect(result.payload?.errorCode).toBe("workspace_hook_script_unavailable");
  });

  it.each([{ kind: "missing" }, { kind: "unverifiable" }] as const)(
    "snapshot records %j: blocked even when a matching record exists, not counted as pending, and no file read",
    async (recorded) => {
      const states: number[] = [];
      const hookSnapshot = snapshot(recorded);
      const admission = createWorkspaceHookRuntimeAdmission({
        coordinator: trustedCoordinator(hookSnapshot),
        ready: Promise.resolve(),
        snapshot: hookSnapshot,
        onAdmissionStateChanged: (state) => states.push(state.pendingCount),
        readScriptState: async () => {
          throw new Error("must not read");
        },
      });
      await admission.activate("startup");
      expect(
        admission.evaluateDispatch({ hookDeclarationDigest: DIGEST, reviewItemId: "item-0" }),
      ).toEqual({ allowed: false, reasonCode: "workspace_hook_script_unavailable" });
      expect(states).toEqual([0]);
    },
  );
});

describe("Cancellation and timeout of hook runner review before dispatch (D24)", () => {
  const descriptor: HookExecutionDescriptor = {
    clientVisible: true,
    commandDisplay: "hook",
    executionMode: "foreground",
    executionType: "command",
    sourceKind: "project",
    timeoutMs: 20,
  };

  it("Review exceeds timeoutMs: HookRunBlocked(script_unavailable), callback is not executed", async () => {
    const events: SessionEvent[] = [];
    let ran = false;
    let observedAbort = false;
    const runner = createInMemoryHookRunner({
      emitEvent: async (event) => {
        events.push(event);
      },
      hooks: [
        {
          callback: () => {
            ran = true;
            return undefined;
          },
          descriptor,
          event: HookEventName.SessionStart,
          timeoutMs: 20,
          verifyBeforeDispatch: (_input, signal) =>
            new Promise((resolve) => {
              signal.addEventListener("abort", () => {
                observedAbort = true;
                // Late results must be ignored.
                setTimeout(() => resolve({ allowed: true }), 5);
              });
            }),
        },
      ],
    });
    await runner.run(sessionStartInput());
    expect(ran).toBe(false);
    expect(observedAbort).toBe(true);
    expect(events.map((event) => event.type)).toEqual([SessionEventType.HookRunBlocked]);
    expect((events[0]?.payload as HookRunLifecyclePayload).errorCode).toBe(
      "workspace_hook_script_unavailable",
    );
  });

  it("The parent signal has been cancelled: success will not be reviewed and will not be executed.", async () => {
    const events: SessionEvent[] = [];
    let ran = false;
    const controller = new AbortController();
    controller.abort();
    const runner = createInMemoryHookRunner({
      emitEvent: async (event) => {
        events.push(event);
      },
      hooks: [
        {
          callback: () => {
            ran = true;
            return undefined;
          },
          descriptor,
          event: HookEventName.SessionStart,
          verifyBeforeDispatch: async () => ({ allowed: true }),
        },
      ],
    });
    await runner.run(sessionStartInput(), { signal: controller.signal });
    expect(ran).toBe(false);
    expect((events[0]?.payload as HookRunLifecyclePayload).errorCode).toBe(
      "workspace_hook_script_unavailable",
    );
  });
});

/**
 * Confirmation items required for the second round of CR: The trusted PreToolUse guard (onError: deny) will exit with non-zero value after the script is deleted and before repair.
 * Trigger deny; after reviewing and moving forward, it turned into HookRunBlocked and the tool call was released. Review failures are now handled as Hook errors.
 */
describe("Failure to review before dispatch and onError: deny (D24)", () => {
  const descriptor: HookExecutionDescriptor = {
    clientVisible: true,
    commandDisplay: "guard",
    executionMode: "foreground",
    executionType: "command",
    sourceKind: "project",
    timeoutMs: 1_000,
  };

  function preToolUseInput(): HookInput {
    return {
      cwd: WORKSPACE,
      hookEventName: HookEventName.PreToolUse,
      mode: "build",
      sessionId: "session-1" as never,
      timestamp: "2026-11-13T00:00:00.000Z",
      toolInput: {},
      toolName: "Write",
      traceId: "trace-1" as never,
    } as HookInput;
  }

  function guardRunner(input: {
    onError?: "deny";
    verify: () => Promise<{ allowed: boolean; reasonCode?: string }>;
    admission?: () => { allowed: boolean; reasonCode?: string };
  }) {
    const events: SessionEvent[] = [];
    let ran = false;
    const runner = createInMemoryHookRunner({
      emitEvent: async (event) => {
        events.push(event);
      },
      hooks: [
        {
          ...(input.admission ? { admission: input.admission } : {}),
          callback: () => {
            ran = true;
            return undefined;
          },
          descriptor,
          event: HookEventName.PreToolUse,
          ...(input.onError ? { onError: input.onError } : {}),
          timeoutMs: 1_000,
          verifyBeforeDispatch: input.verify,
        },
      ],
    });
    return { events, runner, ran: () => ran };
  }

  it("onError: When the guard review of deny fails, the interception tool is called and the callback is not executed.", async () => {
    const value = guardRunner({
      onError: "deny",
      verify: async () => ({ allowed: false, reasonCode: "workspace_hook_script_unavailable" }),
    });
    const result = await value.runner.run(preToolUseInput());
    expect(value.ran()).toBe(false);
    expect(result.permissionBehavior).toBe("deny");
    const payload = value.events[0]?.payload as HookRunLifecyclePayload;
    expect(value.events[0]?.type).toBe(SessionEventType.HookRunBlocked);
    expect(payload.errorCode).toBe("workspace_hook_script_unavailable");
    expect(payload.blockReason).toContain('onError is "deny"');
  });

  it("When onError: deny is not configured, only the Hook will be skipped if the review fails.", async () => {
    const value = guardRunner({
      verify: async () => ({ allowed: false, reasonCode: "workspace_hook_declaration_changed" }),
    });
    const result = await value.runner.run(preToolUseInput());
    expect(result.permissionBehavior).toBeUndefined();
  });

  it("Untrusted (admission rejection) will not be handled as an error, and onError: deny will not be intercepted.", async () => {
    const value = guardRunner({
      onError: "deny",
      admission: () => ({ allowed: false, reasonCode: "workspace_hooks_pending_trust" }),
      verify: async () => ({ allowed: true }),
    });
    const result = await value.runner.run(preToolUseInput());
    expect(result.permissionBehavior).toBeUndefined();
  });
});

/**
 * It is found that the entrance to the phase is no longer available: always skip as untrusted, and do not handle Hook error (onError: deny is not triggered).
 * The seventh round of CR: It was judged as an error by pressing "The same location was once trusted", but only the displayed commands were compared; the warehouse only changed onError/timeout/shell and deleted it.
 * Script, you can turn a once-trusted ordinary Hook into a guard that denies all tools (DoS). There is no auditable content in the discovery phase, so it is impossible to
 * It proves that the current statement is the one that was trusted, so it is not intercepted. Scripts deleted during a session will still be reviewed before dispatch and handled as errors.
 */
describe("Discovery phase entrance is unavailable (D24)", () => {
  const FILE_DIGEST = "e".repeat(64);
  const UNAVAILABLE_DIGEST = "f".repeat(64);

  function guardSnapshot(
    state: WorkspaceHookScriptState,
    digest: string,
    command = "bash .pixcode/hook.sh",
    onError?: "deny",
  ): WorkspaceHookBundleSnapshot {
    const base = snapshot(state);
    return createWorkspaceHookBundleSnapshot({
      ...base,
      hooks: [
        {
          ...base.hooks[0]!,
          event: HookEventName.PreToolUse,
          matcher: null,
          ...(onError ? { onError } : {}),
          command,
          hookDeclarationDigest: digest,
        },
      ],
    });
  }

  function preToolUseInput(): HookInput {
    return {
      cwd: WORKSPACE,
      hookEventName: HookEventName.PreToolUse,
      mode: "build",
      sessionId: "session-1" as never,
      timestamp: "2026-11-16T00:00:00.000Z",
      toolInput: {},
      toolName: "Write",
      traceId: "trace-1" as never,
    } as HookInput;
  }

  async function run(input: {
    state: WorkspaceHookScriptState;
    previouslyTrusted: boolean;
    trustedCommand?: string;
    trustedOnError?: "deny" | "allow";
    corrupt?: boolean;
    abort?: boolean;
  }) {
    const current = guardSnapshot(input.state, UNAVAILABLE_DIGEST, undefined, "deny");
    const coordinator = new WorkspaceHookTrustCoordinator({ coordinatorEpoch: "epoch-guard" });
    coordinator.replacePersistentTrustRecords(
      input.previouslyTrusted
        ? createWorkspaceHookTrustRecords({
            // The user trusts the same declared location where the script exists.
            snapshot: guardSnapshot(
              { kind: "file", sha256: TRUSTED_SHA },
              FILE_DIGEST,
              input.trustedCommand,
              input.trustedOnError === "allow" ? undefined : "deny",
            ),
            reviewItemIds: ["item-0"],
            grantedAt: "2026-11-16T00:00:00.000Z",
          })
        : [],
      { status: input.corrupt ? "corrupt" : "ok" },
    );
    const admission = createWorkspaceHookRuntimeAdmission({
      coordinator,
      ready: Promise.resolve(),
      snapshot: current,
      readScriptState: async () => {
        throw new Error("must not read");
      },
    });
    const events: SessionEvent[] = [];
    const commands: string[] = [];
    const runner = createConfiguredHookRunner({
      config: { enabled: true, events: {}, maxOutputBytes: 32_768, timeoutMs: 60_000 },
      emitEvent: async (event) => {
        events.push(event);
      },
      executionPort: executionPort(commands),
      getWorkingDirectory: () => WORKSPACE,
      workspaceHookAdmission: admission,
      workspaceHookSnapshot: current,
    });
    if (!runner) throw new Error("expected configured runner");
    await admission.activate("startup");
    const controller = new AbortController();
    if (input.abort) controller.abort();
    const result = await runner.run(preToolUseInput(), { signal: controller.signal });
    return { commands, events, result };
  }

  it.each([{ kind: "missing" }, { kind: "unverifiable" }] as const)(
    "when the same guard previously trusted is discovered with entry %j: HookRunBlocked, no process starts, and no tool is intercepted",
    async (state) => {
      const value = await run({ state, previouslyTrusted: true });
      expect(value.commands).toEqual([]);
      expect(value.result.permissionBehavior).toBeUndefined();
      expect(value.events[0]?.type).toBe(SessionEventType.HookRunBlocked);
      expect((value.events[0]?.payload as HookRunLifecyclePayload).errorCode).toBe(
        "workspace_hook_script_unavailable",
      );
    },
  );

  // The DoS scenario of the seventh round of CR: I once trusted the ordinary Hook with onError: allow, but changed the warehouse to deny and deleted the script.
  it("The once trusted ordinary Hook was changed to onError: deny and the script was deleted: no interception tools", async () => {
    const value = await run({
      state: { kind: "missing" },
      previouslyTrusted: true,
      trustedOnError: "allow",
    });
    expect(value.commands).toEqual([]);
    expect(value.result.permissionBehavior).toBeUndefined();
  });

  it("Untrusted guard entrances are not available: do not block", async () => {
    const value = await run({ state: { kind: "missing" }, previouslyTrusted: false });
    expect(value.result.permissionBehavior).toBeUndefined();
  });

  it("When the Trust store is damaged, it will be blocked according to the store reason, and will not be handled according to the guard error.", async () => {
    const value = await run({
      state: { kind: "missing" },
      previouslyTrusted: true,
      corrupt: true,
    });
    expect(value.result.permissionBehavior).toBeUndefined();
    expect((value.events[0]?.payload as HookRunLifecyclePayload).errorCode).toBe(
      "workspace_hooks_blocked_untrusted",
    );
  });

  it("User has canceled: do not block", async () => {
    const value = await run({ state: { kind: "missing" }, previouslyTrusted: true, abort: true });
    expect(value.result.permissionBehavior).toBeUndefined();
  });
});
