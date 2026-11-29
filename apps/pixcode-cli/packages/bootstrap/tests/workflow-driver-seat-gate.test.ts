/**
 * driver × seat gate × truth manager (docs/dynamic-workflow/concurrency.md "Retuning a live run"):
 * After the upper bound is pressed from 4 to 1, the working subagent stops at the next turn step, and the one with the tool in hand is running
 * The tool-side request of the subagent can be sent as usual; raise and press FIFO to release; canceling the ask during the parking period will be rejected together with the seat waiting.
 * And no seats are vacated.
 *
 * The start and end of ask are the two production lines: the starting point is `driver.startAsk`, and the end point is the one recorded by the engine through `driver.emit`
 * `node-settled` - The test directly calls emit to act as the engine's record().
 */

import { describe, expect, it } from "vitest";
import {
  SessionEventType,
  type ModelRequestAdmission,
  type SessionEvent,
  type SessionEventSink,
} from "@pixcode/contracts";
import {
  InMemoryJournalStore,
  type ActorRef,
  type InstanceRef,
  type RunEvent,
  type WorkflowReportSink,
} from "@pixcode/dynamic-workflow";
import { createWorkflowEscalationRegistry } from "../src/app/workflow-escalation-registry.js";
import { createJournalSequenceCapture } from "../src/app/dynamic-workflow-run-sequence-capture.js";
import { createAgentRuntimeWorkflowDriver } from "../src/app/workflow-driver.js";
import { createWorkflowConcurrencyGovernor } from "../src/app/workflow-concurrency-governor.js";
import { createWorkflowRunControl } from "../src/app/workflow-run-control.js";
import { createWorkflowRunSeatGate } from "../src/app/workflow-seat-gate.js";
import { fakeFileSystemPort, unsupportedExecutionPort } from "./workflow-driver.helpers.js";

const RUN = "run-seat";
const MODEL = { providerId: "prov", modelId: "alpha" } as never;
const actorOf = (ordinal: number): ActorRef => ({ siteId: "actor#1", ordinal });
const instanceOf = (ordinal: number): InstanceRef => ({ siteId: "ask#1", ordinal });

const flush = async (): Promise<void> => {
  await new Promise<void>((resolve) => setImmediate(resolve));
};

/** Minimum actor runtime: Capture turn's abortSignal (cancelAsk needs to wait through it to reach the seat), and can send tool events. */
function stubRuntime() {
  const sinks = new Set<SessionEventSink>();
  let sessionId = "";
  let abortSignal: AbortSignal | undefined;
  const emit = (type: string, toolCallId: string): void => {
    const event = {
      id: `evt-${toolCallId}`,
      sessionId,
      type,
      timestamp: new Date(),
      traceId: "trace",
      sequenceNumber: 1,
      payload: { toolCallId, toolName: "WebSearch", startedAt: new Date() },
    } as unknown as SessionEvent;
    for (const sink of sinks) void sink.onSessionEvent(event);
  };
  return {
    executeTurn: (_input: string, _history: unknown, options?: { abortSignal?: AbortSignal }) => {
      abortSignal = options?.abortSignal;
      return new Promise<never>(() => {});
    },
    subscribeEvents(sink: SessionEventSink) {
      sinks.add(sink);
      return () => sinks.delete(sink);
    },
    getModelRef: () => MODEL,
    close: async () => {},
    closeBrowserSession: async () => {},
    signal: (): AbortSignal | undefined => abortSignal,
    toolStarted: (toolCallId: string) => emit(SessionEventType.ToolCallStarted, toolCallId),
    toolFinished: (toolCallId: string) => emit(SessionEventType.ToolCallResult, toolCallId),
    bind: (id: string) => {
      sessionId = id;
    },
  };
}

const silentSink: WorkflowReportSink = {
  askSubmitAttempted: () => {},
  askTurnEnded: () => {},
  askProgress: () => {},
  askStats: () => {},
  askFailed: () => {},
  askWaiting: () => {},
  askExecuting: () => {},
  askMutating: () => {},
  concurrencyChanged: () => {},
  stopRun: () => {},
  runStalled: () => {},
};

/** Assemble a driver with gates and truth managers, and start `count` subagents each flying an ask. */
async function startRun(count: number, limit: number) {
  const journal = new InMemoryJournalStore();
  journal.createRun({
    runId: RUN,
    caps: { maxConcurrency: limit },
    spentTokens: 0,
    status: "running",
  });
  const seatGate = createWorkflowRunSeatGate({ limit });
  const control = createWorkflowRunControl();
  control.bindSeatGate(seatGate);
  // The stand-in of the engine: only answers "It's really changed this time" - the caps/journal/event half of the real engine
  // dynamic-workflow side engine-retune-concurrency Test pinning.
  const engineCalls: number[] = [];
  control.bind({
    setMaxConcurrency: (next) => {
      engineCalls.push(next);
      return true;
    },
  });

  const runtimes = Array.from({ length: count }, () => stubRuntime());
  const admissions: ModelRequestAdmission[] = [];
  const emitted: RunEvent[] = [];
  const emittedSequences: (number | undefined)[] = [];
  // Isomorphic to the production launch: the driver gets the **intercepted** journal, and the emit hook presses the reference of the event object
  // Check the newly assigned sequence (dynamic-workflow-run-launch.ts). If the packaging of the seat gate is changed,
  // This is immediately apparent here.
  const sequenceCapture = createJournalSequenceCapture(journal);
  let index = 0;
  const driver = createAgentRuntimeWorkflowDriver({
    journal: sequenceCapture.journal,
    emit: (event) => {
      emitted.push(event);
      emittedSequences.push(sequenceCapture.sequenceOf(event));
    },
    escalationRegistry: createWorkflowEscalationRegistry(),
    executionPort: unsupportedExecutionPort(),
    fileSystemPort: fakeFileSystemPort({}),
    cwd: process.cwd(),
    runId: RUN,
    concurrency: createWorkflowConcurrencyGovernor({ defaultConcurrency: 16 }),
    seatGate,
    runtimeFactory: ({ sessionId, modelRequestAdmission }) => {
      const runtime = runtimes[index++]!;
      runtime.bind(sessionId);
      admissions.push(modelRequestAdmission!);
      return runtime as never;
    },
  })(silentSink);

  for (let ordinal = 1; ordinal <= count; ordinal++) {
    const session = await driver.createActorSession(actorOf(ordinal), {});
    driver.startAsk(session, instanceOf(ordinal), { instructions: "go", typed: false });
  }
  await flush();
  return {
    admissions,
    control,
    driver,
    emitted,
    emittedSequences,
    engineCalls,
    journal,
    runtimes,
    seatGate,
  };
}

describe("driver side seat gate", () => {
  it("Lower 4→1: Subsequent turn steps will stop one by one, and the subagent where the tool is running will send requests as usual.", async () => {
    const run = await startRun(4, 4);
    expect(run.seatGate.stats()).toEqual({ limit: 4, working: 4, parked: 0 });

    // A subagent has two parallel tool calls on its hands; it is in the tool at the moment the upper bound is lowered.
    run.runtimes[0]!.toolStarted("tc-a");
    run.runtimes[0]!.toolStarted("tc-b");
    expect(run.control.setMaxConcurrency(1)).toBe(true);
    expect(run.engineCalls).toEqual([1]);
    expect(run.seatGate.stats().limit).toBe(1);

    // Requirements on the tool side: The fast path hits and does not stop - its owner is already working and occupying the seat.
    expect(run.admissions[0]!.tryAcquire?.({ model: MODEL })).toBeDefined();
    await run.admissions[0]!.acquire({ model: MODEL });
    expect(run.seatGate.stats()).toEqual({ limit: 1, working: 4, parked: 0 });

    // The next turn step for the remaining three: the fast path misses (the runner is therefore queued → waiting(slot)), and then stops.
    run.admissions.slice(1).map((admission, offset) => {
      expect(admission.tryAcquire?.({ model: MODEL })).toBeUndefined();
      return admission.acquire({
        model: MODEL,
        signal: run.runtimes[offset + 1]!.signal()!,
      });
    });
    await flush();
    expect(run.seatGate.stats()).toEqual({ limit: 1, working: 1, parked: 3 });

    // After the tool has finished running, the next request for the same subagent is the turn step - but it is the only one working at the moment.
    // It is within the upper bound, so it passes as usual (upper bound 1 always leaves one person running).
    run.runtimes[0]!.toolFinished("tc-a");
    run.runtimes[0]!.toolFinished("tc-b");
    expect(run.admissions[0]!.tryAcquire?.({ model: MODEL })).toBeDefined();
    expect(run.seatGate.stats()).toEqual({ limit: 1, working: 1, parked: 3 });
  });

  it("The node-settled recorded by the engine vacates the seat and releases one according to FIFO; the event is transferred to the emit hook as it is", async () => {
    const run = await startRun(3, 3);
    run.control.setMaxConcurrency(1);
    const granted: number[] = [];
    run.admissions.slice(0, 2).forEach((admission, offset) => {
      void admission.acquire({ model: MODEL }).then(() => granted.push(offset + 1));
    });
    await flush();
    expect(run.seatGate.stats()).toEqual({ limit: 1, working: 1, parked: 2 });

    // Record() that plays the role of the engine: appendEvent first, then emit **the same object** (the order of engine.ts).
    const settled: RunEvent = { type: "node-settled", instance: instanceOf(3), outcome: "ok" };
    const stored = run.journal.appendEvent(RUN, settled);
    run.driver.emit(settled);
    await flush();
    // The packaging of the gate must be passed down as it is: sequence interception is checked according to **reference equality**. If the object is changed, it will not be found.
    expect(run.emitted.at(-1)).toBe(settled);
    expect(run.emittedSequences.at(-1)).toBe(stored.sequence);
    expect(granted).toEqual([1]);
    expect(run.seatGate.stats()).toEqual({ limit: 1, working: 1, parked: 1 });
  });

  it("The gate has not seen the starting node-settled (hit cache, world node) and is strictly a no-op", async () => {
    const run = await startRun(2, 2);
    run.control.setMaxConcurrency(1);
    const granted: number[] = [];
    void run.admissions[0]!.acquire({ model: MODEL }).then(() => granted.push(1));
    await flush();
    expect(run.seatGate.stats()).toEqual({ limit: 1, working: 1, parked: 1 });

    // If the ask that hits the import cache only sends a `node-settled { cached: true }`, never through startAsk;
    // The world-read / world.run nodes live on a different set of sites, again never going through startAsk.
    run.driver.emit({
      type: "node-settled",
      instance: { siteId: "ask#1", ordinal: 42 },
      outcome: "ok",
      cached: true,
    });
    run.driver.emit({
      type: "node-settled",
      instance: { siteId: "world#1", ordinal: 1 },
      outcome: "ok",
    });
    await flush();
    expect(granted).toEqual([]);
    expect(run.seatGate.stats()).toEqual({ limit: 1, working: 1, parked: 1 });
  });

  it("Raise the upper limit and press FIFO to release", async () => {
    const run = await startRun(4, 4);
    run.control.setMaxConcurrency(1);
    const granted: number[] = [];
    run.admissions.slice(1).forEach((admission, offset) => {
      void admission.acquire({ model: MODEL }).then(() => granted.push(offset + 2));
    });
    await flush();
    expect(run.seatGate.stats()).toEqual({ limit: 1, working: 1, parked: 3 });

    expect(run.control.setMaxConcurrency(3)).toBe(true);
    await flush();
    expect(granted).toEqual([2, 3]);
    expect(run.seatGate.stats()).toEqual({ limit: 3, working: 3, parked: 1 });
  });

  it("Cancel this ask during parking: the seat waiting is rejected together with the abort of the turn, and the seat is not vacated", async () => {
    const run = await startRun(2, 2);
    run.control.setMaxConcurrency(1);
    const waiting = run.admissions[1]!.acquire({
      model: MODEL,
      signal: run.runtimes[1]!.signal()!,
    });
    await flush();
    expect(run.seatGate.stats()).toEqual({ limit: 1, working: 1, parked: 1 });

    // When the engine cancels ask: abortInFlight, first adjust cancelAsk (abort), and then note node-settled. The same order is used here.
    run.driver.cancelAsk(instanceOf(2));
    await expect(waiting).rejects.toThrow(/cancelled/);
    run.driver.emit({ type: "node-settled", instance: instanceOf(2), outcome: "cancelled" });
    await flush();
    // The canceled seat already occupied the seat when it stopped, and it must not be vacated again.
    expect(run.seatGate.stats()).toEqual({ limit: 1, working: 1, parked: 0 });
  });

  it("A run that has never been suppressed: the gate does not intervene in the whole process, and the fast path hits one after another", async () => {
    const run = await startRun(3, 3);
    for (const admission of run.admissions) {
      expect(admission.tryAcquire?.({ model: MODEL })).toBeDefined();
      await admission.acquire({ model: MODEL });
    }
    expect(run.seatGate.stats()).toEqual({ limit: 3, working: 3, parked: 0 });
  });
});
