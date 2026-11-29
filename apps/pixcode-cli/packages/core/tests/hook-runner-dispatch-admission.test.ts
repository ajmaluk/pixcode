import { describe, expect, it } from "vitest";
import {
  HookEventName,
  SessionEventType,
  createSessionId,
  createTraceId,
  createTurnId,
  type HookExecutionDescriptor,
  type HookRunLifecyclePayload,
  type SessionEvent,
} from "@pixcode/contracts";
import { createInMemoryHookRunner } from "../src/hooks/index.js";
import type { HookInput } from "../src/hooks/types.js";

/**
 * Recheck admission before dispatch (CR-01 regression).
 *
 * Bug background: runner.run() used to precompute all matchingHooks before executing the loop
 * resolveHookRunAdmission and cache the results. When an event matches multiple Hooks that are executed sequentially,
 * Revoke/Trust store reload/policy tightening that occurs during pre-Hook operation
 * It will not take effect on subsequent Hooks that have not yet been started - the revoked local command will still be started according to the old allowed:true.
 * Violates spec's promise of "revoke immediately blocks unstarted Hook execution".
 *
 * Prescan retention (skipLifecycle elimination and hookCount calculation, see H1 comment),
 * But the authorization decision must be made before each Hook is actually dispatched (HookRunStarted/background task creation)
 * Re-parse. The following simulates running revoke with policy tightening using a reversible admission.
 */

const visibleDescriptor: HookExecutionDescriptor = {
  clientVisible: true,
  commandDisplay: "hook-command",
  executionMode: "foreground",
  executionType: "process",
  sourceKind: "user",
  sourcePath: "/Users/example/.pixcode/cli/config.json",
  timeoutMs: 60_000,
};

function promptInput(): HookInput {
  return {
    cwd: "/workspace",
    hookEventName: HookEventName.UserPromptSubmit,
    mode: "build",
    prompt: "hello",
    sessionId: createSessionId("hook-dispatch-admission"),
    timestamp: new Date().toISOString(),
    traceId: createTraceId(),
    turnId: createTurnId("turn-1"),
  } as HookInput;
}

function deferred<T = void>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe("Hook runner dispatch-time admission（CR-01）", () => {
  it("The pre-order Hook is running revoke the subsequent Hook: the subsequent Hook must be Blocked and the callback will not be executed.", async () => {
    const events: SessionEvent[] = [];
    const hook1Started = deferred<void>();
    const releaseHook1 = deferred<void>();
    let secondHookAllowed = true;
    let secondHookCallbackRan = false;

    const runner = createInMemoryHookRunner({
      emitEvent: async (event) => {
        events.push(event);
      },
      hooks: [
        {
          callback: async () => {
            hook1Started.resolve();
            await releaseHook1.promise;
            return undefined;
          },
          descriptor: visibleDescriptor,
          event: HookEventName.UserPromptSubmit,
        },
        {
          admission: () => ({
            allowed: secondHookAllowed,
            reasonCode: secondHookAllowed ? undefined : "workspace_hooks_trust_revoked",
          }),
          callback: () => {
            secondHookCallbackRan = true;
            return undefined;
          },
          descriptor: visibleDescriptor,
          event: HookEventName.UserPromptSubmit,
        },
      ],
    });

    const runPromise = runner.run(promptInput());
    await hook1Started.promise;
    // The pre-order Hook is still running: revoke the Trust of the second Hook at this time.
    secondHookAllowed = false;
    releaseHook1.resolve();
    await runPromise;

    expect(secondHookCallbackRan).toBe(false);

    const secondHookEvents = events.filter(
      (event) => (event.payload as HookRunLifecyclePayload).hookIndex === 1,
    );
    expect(secondHookEvents.map((event) => event.type)).toEqual([SessionEventType.HookRunBlocked]);
    expect((secondHookEvents[0]!.payload as HookRunLifecyclePayload).errorCode).toBe(
      "workspace_hooks_trust_revoked",
    );
    expect((secondHookEvents[0]!.payload as HookRunLifecyclePayload).blockReason).toBe(
      "workspace_hooks_trust_revoked",
    );
  });

  it("The pre-order Hook running policy is tightened to deny: unstarted asynchronous Hooks are not allowed to create tasks.", async () => {
    const events: SessionEvent[] = [];
    const hook1Started = deferred<void>();
    const releaseHook1 = deferred<void>();
    let policyDeny = false;
    let asyncHookCallbackRan = false;

    const runner = createInMemoryHookRunner({
      emitEvent: async (event) => {
        events.push(event);
      },
      hooks: [
        {
          callback: async () => {
            hook1Started.resolve();
            await releaseHook1.promise;
            return undefined;
          },
          descriptor: visibleDescriptor,
          event: HookEventName.UserPromptSubmit,
        },
        {
          admission: () => ({
            allowed: !policyDeny,
            reasonCode: policyDeny ? "workspace_hooks_blocked_by_policy" : undefined,
          }),
          async: true,
          callback: () => {
            asyncHookCallbackRan = true;
            return undefined;
          },
          descriptor: { ...visibleDescriptor, executionMode: "background" },
          event: HookEventName.UserPromptSubmit,
        },
      ],
    });

    const runPromise = runner.run(promptInput());
    await hook1Started.promise;
    policyDeny = true;
    releaseHook1.resolve();
    await runPromise;
    // The async life cycle is not within the await scope of run(), giving potential (should not exist) background tasks
    // A microtask window and assert that it was never created.
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(asyncHookCallbackRan).toBe(false);
    const asyncHookEvents = events.filter(
      (event) => (event.payload as HookRunLifecyclePayload).hookIndex === 1,
    );
    expect(asyncHookEvents.map((event) => event.type)).toEqual([SessionEventType.HookRunBlocked]);
    expect((asyncHookEvents[0]!.payload as HookRunLifecyclePayload).errorCode).toBe(
      "workspace_hooks_blocked_by_policy",
    );
    expect((asyncHookEvents[0]!.payload as HookRunLifecyclePayload).blockReason).toBe(
      "workspace_hooks_blocked_by_policy",
    );
  });

  it("Prescan is still responsible for skipLifecycle elimination and hookCount (H1 behavior is not regressed)", async () => {
    const events: SessionEvent[] = [];
    const runner = createInMemoryHookRunner({
      emitEvent: async (event) => {
        events.push(event);
      },
      hooks: [
        {
          // Configure disabled workspace hook: skipLifecycle, which does not participate in counting and does not send events.
          admission: () => ({ allowed: false, skipLifecycle: true }),
          callback: () => undefined,
          descriptor: visibleDescriptor,
          event: HookEventName.UserPromptSubmit,
        },
        {
          callback: () => undefined,
          descriptor: visibleDescriptor,
          event: HookEventName.UserPromptSubmit,
        },
      ],
    });

    await runner.run(promptInput());

    const lifecycleEvents = events.filter(
      (event) => event.type === SessionEventType.HookRunStarted,
    );
    expect(lifecycleEvents).toHaveLength(1);
    expect((lifecycleEvents[0]!.payload as HookRunLifecyclePayload).hookCount).toBe(1);
  });
});
