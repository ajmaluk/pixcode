/**
 * Adaptive concurrency on the driver side (docs/dynamic-workflow/concurrency.md "What the driver observes",
 * v3 Decision 43/44/46):
 *   - per-actor `ModelRequestAdmission`: tryAcquire = tryAdmit; if the miss is missed, the queued event will be sent by the runner, and the queue will be admitted here;
 *   - Actor runtime's ModelNetworkStatus session events are aggregated by request chain → askExecuting / askWaiting(slot | backoff);
 *   - Model side error containment (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md): Deterministic error → stopRun(ProviderStop);
 *     context_exceeded → ContextLimit; Transient → Backoff subsequent runs; Non-model error → DriverError;
 *   - run-level stall clock (decision 4): no success in 20 minutes → runStalled exactly once;
 *   - If the port is absent, the runtimeFactory will not accept admission.
 * Use minimal stub runtime (controllable executeTurn + injectable session events) without running the real model.
 */

import { describe, expect, it, vi } from "vitest";
import {
  SessionEventType,
  type ModelRequestAdmission,
  type ModelRequestAdmissionTicket,
  type SessionEvent,
  type SessionEventSink,
} from "@pixcode/contracts";
import {
  InMemoryJournalStore,
  type ActorRef,
  type AskWaitInfo,
  type ConcurrencyChange,
  type InstanceRef,
  type RunStallInfo,
  type WorkflowError,
  type WorkflowReportSink,
} from "@pixcode/dynamic-workflow";
import { createWorkflowEscalationRegistry } from "../src/app/workflow-escalation-registry.js";
import { createAgentRuntimeWorkflowDriver } from "../src/app/workflow-driver.js";
import {
  createRunStallClock,
  WORKFLOW_STALL_NOTIFY_AFTER_MS,
} from "../src/app/workflow-driver-concurrency.js";
import type { WorkflowConcurrencyPort } from "../src/app/workflow-concurrency-governor.js";
import { fakeFileSystemPort, unsupportedExecutionPort } from "./workflow-driver.helpers.js";

const RUN = "run-cc";
const ACTOR: ActorRef = { siteId: "actor#1", ordinal: 1 };
const INSTANCE: InstanceRef = { siteId: "ask#1", ordinal: 1 };
const INSTANCE_2: InstanceRef = { siteId: "ask#1", ordinal: 2 };
const MODEL = { providerId: "prov", modelId: "alpha" } as never;

function stubRuntime(executeTurn: () => Promise<unknown>) {
  const sinks = new Set<SessionEventSink>();
  let sessionIdOfRuntime = "";
  const runtime = {
    subscribeCalls: 0,
    unsubscribeCalls: 0,
    executeTurn,
    subscribeEvents(sink: SessionEventSink) {
      runtime.subscribeCalls++;
      sinks.add(sink);
      return () => {
        runtime.unsubscribeCalls++;
        sinks.delete(sink);
      };
    },
    getModelRef: () => MODEL,
    close: async () => {},
    closeBrowserSession: async () => {},
    /** ToolCallStarted sent by the executor before the handler (with parsed side effects capability). */
    emitToolStarted(flags: Record<string, unknown>, sessionId = sessionIdOfRuntime) {
      const event = {
        id: "evt-tool",
        sessionId,
        type: SessionEventType.ToolCallStarted,
        timestamp: new Date(),
        traceId: "trace",
        sequenceNumber: 1,
        payload: { toolCallId: "tc", toolName: "Probe", startedAt: new Date(), ...flags },
      } as unknown as SessionEvent;
      for (const sink of sinks) void sink.onSessionEvent(event);
    },
    emitStatus(payload: Record<string, unknown>, sessionId = sessionIdOfRuntime) {
      const event = {
        id: "evt",
        sessionId,
        type: SessionEventType.ModelNetworkStatus,
        timestamp: new Date(),
        traceId: "trace",
        sequenceNumber: 1,
        payload: { model: MODEL, attempt: 1, maxAttempts: 0, ...payload },
      } as unknown as SessionEvent;
      for (const sink of sinks) void sink.onSessionEvent(event);
    },
    bind(sessionId: string) {
      sessionIdOfRuntime = sessionId;
    },
  };
  return runtime;
}

function recordingSink() {
  const calls = {
    waiting: [] as Array<{ instance: InstanceRef; info: AskWaitInfo }>,
    executing: [] as InstanceRef[],
    mutating: [] as InstanceRef[],
    failed: [] as Array<{ instance: InstanceRef; error: WorkflowError }>,
    concurrency: [] as ConcurrencyChange[],
    stopped: [] as WorkflowError[],
    stalled: [] as RunStallInfo[],
  };
  const sink: WorkflowReportSink = {
    askSubmitAttempted: () => {},
    askTurnEnded: () => {},
    askProgress: () => {},
    askStats: () => {},
    askFailed: (instance, error) => calls.failed.push({ instance, error }),
    askWaiting: (instance, info) => calls.waiting.push({ instance, info }),
    askExecuting: (instance) => calls.executing.push(instance),
    askMutating: (instance) => calls.mutating.push(instance),
    concurrencyChanged: (change) => calls.concurrency.push(change),
    stopRun: (error) => calls.stopped.push(error),
    runStalled: (info) => calls.stalled.push(info),
  };
  return { sink, calls };
}

/** Fake clock: `now` can be dialled, `schedule` only records callbacks, and the test determines when to trigger. */
function fakeClock() {
  const state = {
    now: 0,
    timers: [] as Array<{ callback: () => void; at: number; cancelled: boolean }>,
  };
  const clock = {
    now: () => state.now,
    schedule: (callback: () => void, delayMs: number) => {
      const timer = { callback, at: state.now + delayMs, cancelled: false };
      state.timers.push(timer);
      return () => {
        timer.cancelled = true;
      };
    },
  };
  /** Set the time to `to` to trigger expired and undismissed alarms (in order of expiration). */
  const advanceTo = (to: number): void => {
    state.now = to;
    for (const timer of [...state.timers].sort((a, b) => a.at - b.at)) {
      if (timer.cancelled || timer.at > to) continue;
      timer.cancelled = true;
      timer.callback();
    }
  };
  const pending = () => state.timers.filter((timer) => !timer.cancelled);
  return { clock, state, advanceTo, pending };
}

function fakeTicket(): ModelRequestAdmissionTicket {
  return { publish: () => {}, release: () => {} };
}

/** Controllable port: `fast` determines whether tryAdmit hits or not; admit is honored by the test. */
function fakePort() {
  const state = {
    fast: true,
    tryAdmits: [] as Array<{ runId: string; key: string }>,
    admits: [] as Array<{
      runId: string;
      key: string;
      signal: AbortSignal;
      resolve: (t: ModelRequestAdmissionTicket) => void;
    }>,
    subscribes: [] as Array<{ runId: string; listener: (change: ConcurrencyChange) => void }>,
    unsubscribe: vi.fn(),
  };
  const port: WorkflowConcurrencyPort = {
    tryAdmit: (runId, key) => {
      state.tryAdmits.push({ runId, key });
      return state.fast ? fakeTicket() : undefined;
    },
    admit: (runId, key, signal) =>
      new Promise((resolve, reject) => {
        state.admits.push({ runId, key, signal, resolve });
        if (signal.aborted) reject(signal.reason ?? new Error("aborted"));
        else
          signal.addEventListener("abort", () => reject(signal.reason ?? new Error("aborted")), {
            once: true,
          });
      }),
    subscribe: (runId, listener) => {
      state.subscribes.push({ runId, listener });
      return state.unsubscribe;
    },
    // Upper bound registration is a matter of launch and is never called by the driver.
    setRunBound: () => {},
    clearRunBound: () => {},
  };
  return { port, state };
}

function makeDriver(input: {
  runtime: ReturnType<typeof stubRuntime>;
  concurrency?: WorkflowConcurrencyPort;
  clock?: ReturnType<typeof fakeClock>["clock"] & { stallAfterMs?: number; random?: () => number };
}) {
  const { sink, calls } = recordingSink();
  const journal = new InMemoryJournalStore();
  journal.createRun({
    runId: RUN,
    caps: { maxConcurrency: 16 },
    spentTokens: 0,
    status: "running",
  });
  const factoryInputs: Array<{ modelRequestAdmission?: ModelRequestAdmission }> = [];
  const driver = createAgentRuntimeWorkflowDriver({
    journal,
    emit: () => {},
    escalationRegistry: createWorkflowEscalationRegistry(),
    executionPort: unsupportedExecutionPort(),
    fileSystemPort: fakeFileSystemPort({}),
    cwd: process.cwd(),
    runId: RUN,
    ...(input.concurrency === undefined ? {} : { concurrency: input.concurrency }),
    ...(input.clock === undefined ? {} : { clock: input.clock }),
    runtimeFactory: ({ sessionId, modelRequestAdmission }) => {
      factoryInputs.push(modelRequestAdmission === undefined ? {} : { modelRequestAdmission });
      input.runtime.bind(sessionId);
      return input.runtime as never;
    },
  })(sink);
  return { driver, calls, factoryInputs };
}

const flush = async (rounds = 8) => {
  for (let i = 0; i < rounds; i++) await Promise.resolve();
};

describe("workflow driver — waiting / executing observation (§6, decision 38)", () => {
  it("The first started → askExecuting; started again within the same ask will not be resent; completed will not change the phase", async () => {
    const runtime = stubRuntime(() => new Promise(() => {}));
    const { driver, calls } = makeDriver({ runtime });
    const session = await driver.createActorSession(ACTOR, {});
    // Two observation surfaces are subscribed once each: model activity (waiting / executing) + tool activity (askMutating).
    expect(runtime.subscribeCalls).toBe(2);
    driver.startAsk(session, INSTANCE, { instructions: "go", typed: false });

    runtime.emitStatus({ type: "model_request_started", attempt: 1 });
    expect(calls.executing).toEqual([INSTANCE]);
    runtime.emitStatus({ type: "model_request_completed", attempt: 1, durationMs: 10 });
    // Next request during tool execution: phase is still executing and not reissued.
    runtime.emitStatus({ type: "model_request_started", attempt: 1 });
    expect(calls.executing).toEqual([INSTANCE]);
    expect(calls.waiting).toEqual([]);
  });

  it("model_retry_scheduled → askWaiting(backoff); followed by started → askExecuting (the retry after backoff is actually issued)", async () => {
    const runtime = stubRuntime(() => new Promise(() => {}));
    const { driver, calls } = makeDriver({ runtime });
    const session = await driver.createActorSession(ACTOR, {});
    driver.startAsk(session, INSTANCE, { instructions: "go", typed: false });
    runtime.emitStatus({ type: "model_request_started", attempt: 1 });

    runtime.emitStatus({
      type: "model_retry_scheduled",
      reason: "rate_limited",
      delayMs: 20_000,
      nextAttempt: 2,
      retryAfterMs: 20_000,
      message: "429",
    });
    expect(calls.waiting).toEqual([
      {
        instance: INSTANCE,
        info: {
          cause: "backoff",
          reason: "rate_limited",
          attempt: 2,
          delayMs: 20_000,
          retryAfterMs: 20_000,
        },
      },
    ]);
    runtime.emitStatus({ type: "model_request_started", attempt: 2 });
    expect(calls.executing).toEqual([INSTANCE, INSTANCE]);
    // Another current limit + retry: each period of waiting has exactly one pair of waiting / executing.
    runtime.emitStatus({
      type: "model_retry_scheduled",
      reason: "server_error",
      delayMs: 3000,
      nextAttempt: 3,
      message: "500",
    });
    expect(calls.waiting).toHaveLength(2);
    expect(calls.waiting[1]!.info).toEqual({
      cause: "backoff",
      reason: "server_error",
      attempt: 3,
      delayMs: 3000,
    });
    runtime.emitStatus({ type: "model_request_started", attempt: 3 });
    expect(calls.executing).toHaveLength(3);
  });

  it("signature repair / auth_refresh is not reported; events of other sessions are ignored", async () => {
    const runtime = stubRuntime(() => new Promise(() => {}));
    const { driver, calls } = makeDriver({ runtime });
    const session = await driver.createActorSession(ACTOR, {});
    driver.startAsk(session, INSTANCE, { instructions: "go", typed: false });

    runtime.emitStatus({
      type: "model_retry_scheduled",
      reason: "reasoning_signature_repair",
      delayMs: 0,
      nextAttempt: 2,
      message: "repair",
    });
    runtime.emitStatus({
      type: "model_retry_scheduled",
      reason: "auth_refresh",
      delayMs: 0,
      nextAttempt: 2,
      message: "refresh",
    });
    runtime.emitStatus(
      {
        type: "model_retry_scheduled",
        reason: "server_error",
        delayMs: 4000,
        nextAttempt: 3,
        message: "500",
      },
      "some-other-session",
    );
    runtime.emitStatus({ type: "model_request_started" }, "some-other-session");
    expect(calls.waiting).toEqual([]);
    expect(calls.executing).toEqual([]);
  });

  it("Each ask is reset: the executing of the previous ask is not carried over to the first request of the next ask.", async () => {
    const runtime = stubRuntime(() => new Promise(() => {}));
    const { driver, calls } = makeDriver({ runtime });
    const session = await driver.createActorSession(ACTOR, {});
    driver.startAsk(session, INSTANCE, { instructions: "go", typed: false });
    runtime.emitStatus({ type: "model_request_started" });
    driver.cancelAsk(INSTANCE);
    driver.startAsk(session, INSTANCE_2, { instructions: "again", typed: false });
    runtime.emitStatus({ type: "model_request_started" });
    expect(calls.executing).toEqual([INSTANCE, INSTANCE_2]);
  });

  it("Do not report when flying ask; dispose to unsubscribe", async () => {
    const runtime = stubRuntime(() => new Promise(() => {}));
    const { driver, calls } = makeDriver({ runtime });
    await driver.createActorSession(ACTOR, {});
    runtime.emitStatus({ type: "model_request_started" });
    runtime.emitStatus({
      type: "model_retry_scheduled",
      reason: "rate_limited",
      delayMs: 2000,
      nextAttempt: 2,
      message: "429",
    });
    expect(calls.executing).toEqual([]);
    expect(calls.waiting).toEqual([]);
    driver.dispose?.();
    expect(runtime.unsubscribeCalls).toBe(2);
  });
});

describe("workflow driver — per-actor admission (§4, Decision 34/36)", () => {
  it("The port is present: runtimeFactory receives admission; tryAdmit hit does not send waiting; subscribes to run-level cap changes and fans out", async () => {
    const runtime = stubRuntime(() => new Promise(() => {}));
    const { port, state } = fakePort();
    const { driver, calls, factoryInputs } = makeDriver({ runtime, concurrency: port });
    expect(state.subscribes).toEqual([expect.objectContaining({ runId: RUN })]);
    const session = await driver.createActorSession(ACTOR, {});
    const admission = factoryInputs[0]!.modelRequestAdmission;
    expect(admission).toBeDefined();
    driver.startAsk(session, INSTANCE, { instructions: "go", typed: false });

    const ticket = await admission!.acquire({ model: MODEL });
    expect(ticket).toBeDefined();
    expect(state.tryAdmits).toEqual([{ runId: RUN, key: "prov/alpha" }]);
    expect(state.admits).toEqual([]);
    expect(calls.waiting).toEqual([]);

    const change: ConcurrencyChange = {
      key: "prov/alpha",
      previous: 8,
      next: 4,
      reason: "rate_limited",
      cooldownMs: 5000,
    };
    state.subscribes[0]!.listener(change);
    expect(calls.concurrency).toEqual([change]);

    driver.dispose?.();
    expect(state.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("tryAcquire = tryAdmit; acquire is queued when it misses; waiting(slot) is reported by the queued event of the runner, not by the package (Decision 44)", async () => {
    const runtime = stubRuntime(() => new Promise(() => {}));
    const { port, state } = fakePort();
    state.fast = false;
    const { driver, calls, factoryInputs } = makeDriver({ runtime, concurrency: port });
    const session = await driver.createActorSession(ACTOR, {});
    driver.startAsk(session, INSTANCE, { instructions: "go", typed: false });
    const admission = factoryInputs[0]!.modelRequestAdmission!;

    expect(admission.tryAcquire!({ model: MODEL })).toBeUndefined();
    expect(state.tryAdmits).toEqual([{ runId: RUN, key: "prov/alpha" }]);
    // The package itself no longer reports waiting: that's because the runner sends the queued event after seeing that tryAcquire misses.
    expect(calls.waiting).toEqual([]);
    runtime.emitStatus({ type: "model_request_queued", toolCallId: "tc-1" });
    expect(calls.waiting).toEqual([{ instance: INSTANCE, info: { cause: "slot" } }]);

    const signal = new AbortController().signal;
    const pending = admission.acquire({ model: MODEL, signal });
    await flush();
    expect(state.admits).toHaveLength(1);
    expect(state.admits[0]).toMatchObject({ runId: RUN, key: "prov/alpha", signal });
    state.admits[0]!.resolve(fakeTicket());
    await pending;
    // Get the ticket: admitted means executing (holding the slot), and subsequent started will not be reissued.
    runtime.emitStatus({ type: "model_request_admitted", queuedMs: 5, toolCallId: "tc-1" });
    runtime.emitStatus({ type: "model_request_started", toolCallId: "tc-1" });
    expect(calls.executing).toEqual([INSTANCE]);

    state.fast = true;
    expect(admission.tryAcquire!({ model: MODEL })).toBeDefined();
  });

  it("Waiting for slot signal abort → acquire reject", async () => {
    const runtime = stubRuntime(() => new Promise(() => {}));
    const { port, state } = fakePort();
    state.fast = false;
    const { driver, factoryInputs } = makeDriver({ runtime, concurrency: port });
    await driver.createActorSession(ACTOR, {});
    const controller = new AbortController();
    const pending = factoryInputs[0]!.modelRequestAdmission!.acquire({
      model: MODEL,
      signal: controller.signal,
    });
    await flush();
    controller.abort(new Error("cancelled"));
    await expect(pending).rejects.toThrow("cancelled");
  });

  it("Port is absent: runtimeFactory does not accept admission", async () => {
    const runtime = stubRuntime(() => new Promise(() => {}));
    const { driver, factoryInputs } = makeDriver({ runtime });
    await driver.createActorSession(ACTOR, {});
    expect(factoryInputs).toEqual([{}]);
  });
});

describe("workflow driver — subagent phase aggregated by request chain (v3 decision 46)", () => {
  const turn = (extra: Record<string, unknown> = {}) => ({
    queryId: "q-1",
    querySource: "workflow_child",
    ...extra,
  });
  const tool = (id: string, extra: Record<string, unknown> = {}) => ({
    queryId: "q-1",
    querySource: "web_search_tool",
    toolCallId: id,
    ...extra,
  });

  it("When one chain is executing, the other chain queues up and does not report waiting; when the execution chain ends, only the waiters are left → report the latest waiting.", async () => {
    const runtime = stubRuntime(() => new Promise(() => {}));
    const { driver, calls } = makeDriver({ runtime });
    const session = await driver.createActorSession(ACTOR, {});
    driver.startAsk(session, INSTANCE, { instructions: "go", typed: false });

    runtime.emitStatus({ type: "model_request_started", ...turn() });
    expect(calls.executing).toEqual([INSTANCE]);
    runtime.emitStatus({ type: "model_request_queued", ...tool("tc-a") });
    expect(calls.waiting).toEqual([]);
    // The turn request is completed: only the queued toolchains are left in the collection, and the subagent is actually waiting at this moment.
    runtime.emitStatus({ type: "model_request_completed", ...turn({ durationMs: 10 }) });
    expect(calls.waiting).toEqual([{ instance: INSTANCE, info: { cause: "slot" } }]);
    // The tool chain gets a ticket: executing again.
    runtime.emitStatus({ type: "model_request_admitted", queuedMs: 40, ...tool("tc-a") });
    expect(calls.executing).toEqual([INSTANCE, INSTANCE]);
  });

  it("Retry and change requestId, still the same chain: backoff → next try started, leaving no ghost waiting", async () => {
    const runtime = stubRuntime(() => new Promise(() => {}));
    const { driver, calls } = makeDriver({ runtime });
    const session = await driver.createActorSession(ACTOR, {});
    driver.startAsk(session, INSTANCE, { instructions: "go", typed: false });

    runtime.emitStatus({ type: "model_request_started", requestId: "r-1", ...turn() });
    runtime.emitStatus({
      type: "model_request_failed",
      requestId: "r-1",
      reason: "rate_limited",
      retryable: true,
      message: "429",
      ...turn(),
    });
    runtime.emitStatus({
      type: "model_retry_scheduled",
      requestId: "r-1",
      reason: "rate_limited",
      delayMs: 2000,
      nextAttempt: 2,
      message: "429",
      ...turn(),
    });
    expect(calls.waiting).toHaveLength(1);
    runtime.emitStatus({ type: "model_request_started", requestId: "r-2", attempt: 2, ...turn() });
    expect(calls.executing).toEqual([INSTANCE, INSTANCE]);
    runtime.emitStatus({
      type: "model_request_completed",
      requestId: "r-2",
      attempt: 2,
      durationMs: 5,
      ...turn(),
    });
    // The set is empty: keep the previous phase and do not send any events. Then a toolchain is queued → really waiting.
    expect(calls.waiting).toHaveLength(1);
    runtime.emitStatus({ type: "model_request_queued", ...tool("tc-b") });
    expect(calls.waiting).toHaveLength(2);
    expect(calls.waiting[1]!.info).toEqual({ cause: "slot" });
  });

  it("Two tool chains are running in parallel: one is executing and the other is not reporting backoff; both are reporting after waiting, and then starting is executing.", async () => {
    const runtime = stubRuntime(() => new Promise(() => {}));
    const { driver, calls } = makeDriver({ runtime });
    const session = await driver.createActorSession(ACTOR, {});
    driver.startAsk(session, INSTANCE, { instructions: "go", typed: false });

    runtime.emitStatus({ type: "model_request_started", ...tool("tc-1") });
    runtime.emitStatus({ type: "model_request_started", ...tool("tc-2") });
    expect(calls.executing).toEqual([INSTANCE]);
    runtime.emitStatus({
      type: "model_retry_scheduled",
      reason: "rate_limited",
      delayMs: 1500,
      nextAttempt: 2,
      message: "429",
      ...tool("tc-2"),
    });
    expect(calls.waiting).toEqual([]);
    runtime.emitStatus({
      type: "model_retry_scheduled",
      reason: "rate_limited",
      delayMs: 3000,
      nextAttempt: 2,
      message: "429",
      ...tool("tc-1"),
    });
    expect(calls.waiting).toEqual([
      {
        instance: INSTANCE,
        info: { cause: "backoff", reason: "rate_limited", attempt: 2, delayMs: 3000 },
      },
    ]);
    runtime.emitStatus({ type: "model_request_started", attempt: 2, ...tool("tc-2") });
    expect(calls.executing).toEqual([INSTANCE, INSTANCE]);
    // A non-retryable failure ends one chain; the other is still executing and will not be reported.
    runtime.emitStatus({
      type: "model_request_failed",
      reason: "auth_failed",
      retryable: false,
      message: "401",
      ...tool("tc-1"),
    });
    expect(calls.waiting).toHaveLength(1);
  });

  it("Waits with the same content in the same wait are only reported once (decision 49): four parallel tool chains are queued at the same time → one waiting(slot)", async () => {
    const runtime = stubRuntime(() => new Promise(() => {}));
    const { driver, calls } = makeDriver({ runtime });
    const session = await driver.createActorSession(ACTOR, {});
    driver.startAsk(session, INSTANCE, { instructions: "go", typed: false });

    for (const id of ["tc-1", "tc-2", "tc-3", "tc-4"]) {
      runtime.emitStatus({ type: "model_request_queued", ...tool(id) });
    }
    expect(calls.waiting).toEqual([{ instance: INSTANCE, info: { cause: "slot" } }]);
    // Waiting (backing off) with different content still works: the phase information has changed.
    runtime.emitStatus({
      type: "model_retry_scheduled",
      reason: "rate_limited",
      delayMs: 1500,
      nextAttempt: 2,
      message: "429",
      ...tool("tc-1"),
    });
    expect(calls.waiting).toHaveLength(2);
    // One chain gets the ticket → executing; after it is completed, only the waiters are left → waiting for the same slot to report again (a new period of waiting).
    runtime.emitStatus({ type: "model_request_admitted", queuedMs: 30, ...tool("tc-2") });
    expect(calls.executing).toEqual([INSTANCE]);
    runtime.emitStatus({ type: "model_request_completed", durationMs: 5, ...tool("tc-2") });
    expect(calls.waiting).toHaveLength(3);
    expect(calls.waiting[2]!.info).toMatchObject({ cause: "backoff" });
    // The latest waiting information changes from backoff back to slot: reported once; the same queued information that follows will not be repeated.
    runtime.emitStatus({ type: "model_request_queued", ...tool("tc-5") });
    runtime.emitStatus({ type: "model_request_queued", ...tool("tc-6") });
    expect(calls.waiting).toHaveLength(4);
    expect(calls.waiting[3]!.info).toEqual({ cause: "slot" });
  });
});

describe("workflow driver — model-side error containment (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md)", () => {
  const adapterError = (context: Record<string, unknown>, message = "Model request failed") =>
    Object.assign(new Error(message), {
      name: "AiSdkModelAdapterError",
      code: "model_request_failed",
      context,
    });

  it("Deterministic error (auth_failed) → stopRun(ProviderStop) with structured details, no settlement node", async () => {
    const runtime = stubRuntime(() =>
      Promise.reject(
        adapterError(
          {
            reason: "auth_failed",
            providerId: "prov",
            modelId: "alpha",
            providerCode: "1006",
            retryable: false,
          },
          "[1006] token expired",
        ),
      ),
    );
    const { driver, calls } = makeDriver({ runtime });
    const session = await driver.createActorSession(ACTOR, { name: "verifier" });
    driver.startAsk(session, INSTANCE, { instructions: "go", typed: false });
    await flush();
    expect(calls.failed).toEqual([]);
    expect(calls.stopped).toHaveLength(1);
    const error = calls.stopped[0]!;
    expect(error.code).toBe("ProviderStop");
    expect(error.providerStop).toEqual({
      kind: "auth",
      reason: "auth_failed",
      subagent: "actor#1@1",
      subagentName: "verifier",
      providerId: "prov",
      modelId: "alpha",
      providerCode: "1006",
      rawMessage: "[1006] token expired",
    });
    expect(error.message).toContain("verifier");
    expect(error.message).toContain("[1006]");
    expect(error.toJSON().providerStop?.kind).toBe("auth");
  });

  it("Quota code (1308) → stop/quota; it can still be read when a layer of cause is included.", async () => {
    const inner = adapterError(
      { reason: "rate_limited", providerCode: "1308", retryable: false },
      "[1308] usage cap reached",
    );
    const runtime = stubRuntime(() => Promise.reject(new Error("turn failed", { cause: inner })));
    const { driver, calls } = makeDriver({ runtime });
    const session = await driver.createActorSession(ACTOR, {});
    driver.startAsk(session, INSTANCE, { instructions: "go", typed: false });
    await flush();
    expect(calls.stopped[0]?.providerStop).toMatchObject({ kind: "quota", providerCode: "1308" });
    // Anonymous actor: without subagentName, the subagent is still a structured ref.
    expect(calls.stopped[0]?.providerStop?.subagent).toBe("actor#1@1");
    expect("subagentName" in calls.stopped[0]!.providerStop!).toBe(false);
  });

  it("context_exceeded → askFailed(ContextLimit) (script can catch, if not caught, errored)", async () => {
    const runtime = stubRuntime(() =>
      Promise.reject(adapterError({ reason: "context_exceeded", retryable: false })),
    );
    const { driver, calls } = makeDriver({ runtime });
    const session = await driver.createActorSession(ACTOR, {});
    driver.startAsk(session, INSTANCE, { instructions: "go", typed: false });
    await flush();
    expect(calls.stopped).toEqual([]);
    expect(calls.failed).toHaveLength(1);
    expect(calls.failed[0]!.error.code).toBe("ContextLimit");
    expect(calls.failed[0]!.error.message).toContain("context window");
  });

  it("non-model error → DriverError (without any model attribution fields)", async () => {
    const runtime = stubRuntime(() => Promise.reject(new Error("script bug")));
    const { driver, calls } = makeDriver({ runtime });
    const session = await driver.createActorSession(ACTOR, {});
    driver.startAsk(session, INSTANCE, { instructions: "go", typed: false });
    await flush();
    expect(calls.stopped).toEqual([]);
    expect(calls.failed).toHaveLength(1);
    expect(calls.failed[0]!.error.code).toBe("DriverError");
    expect(calls.failed[0]!.error.message).toBe("Subagent turn failed: script bug");
    expect("providerStop" in calls.failed[0]!.error.toJSON()).toBe(false);
  });

  it("Transient error (the remaining path passed by the runner) → askWaiting(backoff) for subsequent runs, the node will not be settled", async () => {
    const { clock, pending, advanceTo } = fakeClock();
    let turns = 0;
    const inputs: string[] = [];
    const runtime = stubRuntime(() => {
      turns += 1;
      return turns === 1
        ? Promise.reject(adapterError({ reason: "network_error", retryable: true }, "ECONNRESET"))
        : Promise.resolve({ response: "done", events: [], usage: undefined });
    });
    const originalExecute = runtime.executeTurn;
    runtime.executeTurn = ((input: string, ...rest: unknown[]) => {
      inputs.push(input);
      return (originalExecute as (...args: unknown[]) => Promise<unknown>)(input, ...rest);
    }) as never;
    const { driver, calls } = makeDriver({ runtime, clock: { ...clock, random: () => 1 } });
    const session = await driver.createActorSession(ACTOR, {});
    driver.startAsk(session, INSTANCE, { instructions: "go", typed: false });
    await flush();
    // No settlement, no stop: report a backoff and wait (attempt 1, the starting point of the 2s curve, which is exactly 2000 when there is no jitter).
    expect(calls.failed).toEqual([]);
    expect(calls.stopped).toEqual([]);
    expect(calls.waiting).toEqual([
      {
        instance: INSTANCE,
        info: { cause: "backoff", reason: "network_error", attempt: 1, delayMs: 2000 },
      },
    ]);
    expect(pending()).toHaveLength(1);
    expect(turns).toBe(1);
    // Alarm clock sounds: a continuation turn on the same persistent runtime.
    advanceTo(2000);
    await flush();
    expect(turns).toBe(2);
    expect(inputs[1]).toContain("continue from where you left off");
  });

  it("Wait for it when a transient error occurs with Retry-After; if ask is canceled during the waiting period, it will not continue running.", async () => {
    const { clock, pending, advanceTo } = fakeClock();
    let turns = 0;
    const runtime = stubRuntime(() => {
      turns += 1;
      return Promise.reject(
        adapterError({ reason: "rate_limited", retryable: true, retryAfterMs: 30_000 }, "429"),
      );
    });
    const { driver, calls } = makeDriver({ runtime, clock });
    const session = await driver.createActorSession(ACTOR, {});
    driver.startAsk(session, INSTANCE, { instructions: "go", typed: false });
    await flush();
    expect(calls.waiting[0]!.info).toEqual({
      cause: "backoff",
      reason: "rate_limited",
      attempt: 1,
      delayMs: 30_000,
      retryAfterMs: 30_000,
    });
    driver.cancelAsk(INSTANCE);
    expect(pending()).toHaveLength(0);
    advanceTo(60_000);
    await flush();
    expect(turns).toBe(1);
  });
});

describe("run-level stall clock (decision 4)", () => {
  it("No success in 20 minutes, and retry is scheduled → onStalled exactly once, with majority reason and cap", () => {
    const { clock, advanceTo } = fakeClock();
    const stalled: RunStallInfo[] = [];
    const stall = createRunStallClock({ ...clock, onStalled: (info) => stalled.push(info) });
    stall.noteCap(4);
    advanceTo(60_000);
    stall.noteRetryScheduled("rate_limited");
    stall.noteRetryScheduled("network_error");
    stall.noteRetryScheduled("rate_limited");
    advanceTo(WORKFLOW_STALL_NOTIFY_AFTER_MS - 1);
    expect(stalled).toEqual([]);
    advanceTo(WORKFLOW_STALL_NOTIFY_AFTER_MS);
    expect(stalled).toEqual([
      { sinceMs: WORKFLOW_STALL_NOTIFY_AFTER_MS, reason: "rate_limited", cap: 4 },
    ]);
    // No matter how many retries are made in the same section, no notification will be given.
    stall.noteRetryScheduled("rate_limited");
    advanceTo(WORKFLOW_STALL_NOTIFY_AFTER_MS * 3);
    expect(stalled).toHaveLength(1);
  });

  it("A successful reset and reloading: the clock measures \"since the last success\", not \"since the first retry\"", () => {
    const { clock, advanceTo } = fakeClock();
    const stalled: RunStallInfo[] = [];
    const stall = createRunStallClock({ ...clock, onStalled: (info) => stalled.push(info) });
    stall.noteRetryScheduled("server_error");
    advanceTo(10 * 60_000);
    stall.noteSuccess();
    advanceTo(25 * 60_000);
    // No new retry after success: not stall (even if it has not been successful for 15 minutes).
    expect(stalled).toEqual([]);
    // Schedule retry at 25 minutes: 15 minutes have passed since the last success (10 minutes), and 5 minutes will pass until 20 minutes.
    stall.noteRetryScheduled("server_error");
    advanceTo(30 * 60_000 - 1);
    expect(stalled).toEqual([]);
    advanceTo(30 * 60_000);
    expect(stalled).toEqual([{ sinceMs: WORKFLOW_STALL_NOTIFY_AFTER_MS, reason: "server_error" }]);
  });

  it("There is no stall without retries; dispose cancels the alarm clock", () => {
    const { clock, advanceTo, pending } = fakeClock();
    const stalled: RunStallInfo[] = [];
    const stall = createRunStallClock({ ...clock, onStalled: (info) => stalled.push(info) });
    advanceTo(WORKFLOW_STALL_NOTIFY_AFTER_MS * 2);
    expect(stalled).toEqual([]);
    stall.noteRetryScheduled("timeout");
    expect(pending()).toHaveLength(1);
    stall.dispose();
    expect(pending()).toHaveLength(0);
    advanceTo(WORKFLOW_STALL_NOTIFY_AFTER_MS * 4);
    expect(stalled).toEqual([]);
  });

  it("Driver wiring: the actor's retry_scheduled is loaded, completed is reset to zero, and the point is reported via sink.runStalled", async () => {
    const { clock, advanceTo } = fakeClock();
    const runtime = stubRuntime(() => new Promise(() => {}));
    const { driver, calls } = makeDriver({ runtime, clock: { ...clock, stallAfterMs: 1_000 } });
    const session = await driver.createActorSession(ACTOR, {});
    driver.startAsk(session, INSTANCE, { instructions: "go", typed: false });
    runtime.emitStatus({ type: "model_request_started", attempt: 1 });
    runtime.emitStatus({
      type: "model_retry_scheduled",
      reason: "rate_limited",
      delayMs: 500,
      nextAttempt: 2,
      message: "429",
    });
    advanceTo(999);
    expect(calls.stalled).toEqual([]);
    advanceTo(1_000);
    expect(calls.stalled).toEqual([{ sinceMs: 1_000, reason: "rate_limited" }]);
    // Reset to zero successfully once; if you try again later, you have to wait for full time again.
    runtime.emitStatus({ type: "model_request_completed", attempt: 2, durationMs: 10 });
    runtime.emitStatus({
      type: "model_retry_scheduled",
      reason: "rate_limited",
      delayMs: 500,
      nextAttempt: 3,
      message: "429",
    });
    advanceTo(1_999);
    expect(calls.stalled).toHaveLength(1);
    advanceTo(2_000);
    expect(calls.stalled).toHaveLength(2);
    driver.dispose();
  });
});

// ── Tool activity observation (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Amend-resume")──
describe("workflow driver — askMutating observation (subagent's first workspace write)", () => {
  it("When the subagent of flying ask issues ToolCallStarted → askMutating that will rewrite the workspace once; read-only tools do not count; change ask and report again", async () => {
    const runtime = stubRuntime(() => new Promise(() => {}));
    const { driver, calls } = makeDriver({ runtime });
    const session = await driver.createActorSession(ACTOR, { name: "fixer" });
    driver.startAsk(session, INSTANCE, { instructions: "fix", typed: false });
    await flush();

    runtime.emitToolStarted({ toolName: "Read", readOnly: true, sideEffectScope: "none" });
    runtime.emitToolStarted({ toolName: "Bash", readOnly: true, sideEffectScope: "none" });
    expect(calls.mutating).toEqual([]);
    runtime.emitToolStarted({ toolName: "Write", readOnly: false, sideEffectScope: "workspace" });
    runtime.emitToolStarted({ toolName: "Edit", readOnly: false, sideEffectScope: "workspace" });
    expect(calls.mutating).toEqual([INSTANCE]);

    // The second ask: the observation surface is reset to zero, the first write is reported again, and the click is a new instance.
    driver.cancelAsk(INSTANCE);
    driver.startAsk(session, INSTANCE_2, { instructions: "fix again", typed: false });
    await flush();
    runtime.emitToolStarted({ toolName: "Bash", readOnly: false, sideEffectScope: "system" });
    expect(calls.mutating).toEqual([INSTANCE, INSTANCE_2]);
  });

  it("Writes not reported while flying ask (cancelled/not yet started) - late observations have no meaning for settled ask", async () => {
    const runtime = stubRuntime(() => new Promise(() => {}));
    const { driver, calls } = makeDriver({ runtime });
    const session = await driver.createActorSession(ACTOR, { name: "fixer" });
    runtime.emitToolStarted({ toolName: "Write", readOnly: false, sideEffectScope: "workspace" });
    expect(calls.mutating).toEqual([]);
    driver.startAsk(session, INSTANCE, { instructions: "fix", typed: false });
    await flush();
    driver.cancelAsk(INSTANCE);
    runtime.emitToolStarted({ toolName: "Write", readOnly: false, sideEffectScope: "workspace" });
    expect(calls.mutating).toEqual([]);
  });
});
