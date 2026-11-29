// ============================================================
// Grid assembly of fault matrix (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Verification" "Per Grid Assertion")
// ============================================================
// One grid = one fake provider server + one script shape + one complete dwf run:
//   true compile → sandbox process → engine → true driver (true governor + scaling clock) → true AgentRuntime ×
//   per-subagent → true AiSdkModelAdapter (minimal backoff) → true fetch → false server.
// Two-level assembly:
//   - `runFaultCell`: driver level (`runDriverScript`), the event is received directly, and the retry line and Stop set line use it;
//   - `createFaultServiceHarness`: run service level, take the real submit / resume / cancel path,
//     Use it for life cycle lines (resume after flipping, stall, cancel during backoff).
// The observation surface is unified in `FaultCellObservation`: settlement/RunEvent/ModelNetworkStatusEvent/
// actor session event/governor snapshot/journal/settlement time. `assertCommonInvariants` is broken in every cell
// Six invariants; bounded counts by rows are written by each matrix file itself.

import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "vitest";
import { createInMemorySessionEventStore } from "@pixcode/adapters/storage";
import {
  createRootTraceContext,
  createSessionId,
  createToolCallId,
  createTurnId,
  type DynamicWorkflowRunProgressPayload,
  type DynamicWorkflowRunSnapshot,
  type ModelNetworkStatusEvent,
  type ModelStatusSink,
  type SessionEvent,
} from "@pixcode/contracts";
import type { AgentRuntime } from "@pixcode/core";
import {
  InMemoryJournalStore,
  type JournalStorePort,
  type NodeRecord,
  type RunEvent,
  type RunSettlement,
  type RunStopReason,
} from "@pixcode/dynamic-workflow";
import {
  createDynamicWorkflowRunService,
  type DynamicWorkflowRunService,
} from "../../src/app/dynamic-workflow-run-service.js";
import { workflowActorToolPolicy } from "../../src/app/workflow-actor-tools.js";
import {
  createWorkflowConcurrencyGovernor,
  type WorkflowConcurrencyGovernor,
} from "../../src/app/workflow-concurrency-governor.js";
import { WORKFLOW_CONCURRENCY_AUTO_GROWTH_FACTOR } from "../../src/app/workflow-default-concurrency.js";
import type { AgentRuntimeWorkflowDriverDeps } from "../../src/app/workflow-driver-types.js";
import {
  fakeFileSystemPort,
  runDriverScript,
  unsupportedExecutionPort,
} from "../workflow-driver.helpers.js";
import type { FakeProviderServer, WireFormat } from "./fake-provider-server.js";
import { FAULT_MATRIX_SHAPES, type ScriptShape, type ShapeSpec } from "./fault-matrix-scripts.js";
import {
  FAULT_CONCURRENCY_KEY,
  FAULT_MODEL_SELECTION,
  createFaultModelFactory,
} from "./fault-provider-model.js";
import { createTestAgentRuntime } from "./test-agent-runtime.js";

/**
 * Default governor default concurrency D: W16 Half of the subagents will initially be queued at the gate (spec "parallelism axis"). The barrel can be relied upon from now on
 * Probes grow to 2D (docs/dynamic-workflow/concurrency.md "The governor").
 */
export const FAULT_CELL_DEFAULT_CONCURRENCY = 8;
/** The default number of idle rounds per subagent K (consistent with the default of the fake server canned model; only used to count the number of logical requests). */
export const FAULT_CELL_TURNS = 3;
/** Default clock scaling: driver's 2s→60s redrive curve becomes 20ms→600ms. */
const FAULT_CELL_CLOCK_SCALE = 0.01;
/** Default stall window (**real** milliseconds); internally scaled to virtual milliseconds from the driver clock. */
export const FAULT_CELL_STALL_AFTER_MS = 400;
/** The default wall clock upper limit for the entire run (timeoutMs of runWorkflowScript). */
const FAULT_CELL_TIMEOUT_MS = 20_000;
/** The arrival grace that still counts as "the tail before stopping" after settlement: the magnitude of requests in transit on the loopback network card is much smaller than the minimum retry wait. */
const STOP_WIRE_GRACE_MS = 10;

interface FaultCellOptions {
  server: FakeProviderServer;
  shape: ScriptShape;
  apiFormat: WireFormat;
  /** The default concurrency of governor is {@link FAULT_CELL_DEFAULT_CONCURRENCY}. */
  defaultConcurrency?: number;
  /** stall window, **real** milliseconds, default {@link FAULT_CELL_STALL_AFTER_MS}. */
  stallAfterMs?: number;
  /** driver clock scaling, default {@link FAULT_CELL_CLOCK_SCALE}. */
  clockScale?: number;
  timeoutMs?: number;
  /** K number of idle rounds per subagent (informational: only affects `logicalRequests`), default {@link FAULT_CELL_TURNS}. */
  turns?: number;
}

export interface FaultCellObservation {
  runId: string;
  settlement: RunSettlement;
  events: RunEvent[];
  statusEvents: ModelNetworkStatusEvent[];
  /** Session events for all actor runtimes (stream resume markers, etc. can be found here). */
  sessionEvents: SessionEvent[];
  governor: WorkflowConcurrencyGovernor;
  key: string;
  journal: InMemoryJournalStore;
  /** The moment settlement was observed (Date.now()). */
  settledAt: number;
  shape: ShapeSpec;
  /** Number of logical requests = asks × (K + 1); retries are not counted. */
  logicalRequests: number;
}

/**
 * Scaled clock: Virtual time passes at a rate of 1/scale, and `schedule` replaces the virtual delay with a real delay by scale.
 * `now` and `schedule` must have the same set of scales** - the stall clock uses `now()` to check whether "it has passed since the last success"
 * afterMs", only shrinking schedule without shrinking now will cause it to be infinitely rearranged according to the remaining amount. `stallAfterMs` is therefore virtual milliseconds.
 */
function makeScaledClock(input: {
  scale: number;
  /** Virtual milliseconds. */
  stallAfterMs: number;
}): NonNullable<AgentRuntimeWorkflowDriverDeps["clock"]> {
  const { scale } = input;
  return {
    now: () => Date.now() / scale,
    schedule: (callback, delayMs) => {
      const timer = setTimeout(callback, Math.max(1, Math.round(delayMs * scale)));
      return () => clearTimeout(timer);
    },
    // Redrive jitter to randomize (random entry of transientBackoffMs).
    random: () => 0.5,
    stallAfterMs: input.stallAfterMs,
  };
}

/** Count ModelNetworkStatusEvent of a certain type. */
export function statusCount(events: readonly ModelNetworkStatusEvent[], type: string): number {
  return events.filter((event) => event.type === type).length;
}

/** Filter RunEvents by type (with type narrowing). */
export function eventsOfType<T extends RunEvent["type"]>(
  events: readonly RunEvent[],
  type: T,
): Extract<RunEvent, { type: T }>[] {
  return events.filter((event): event is Extract<RunEvent, { type: T }> => event.type === type);
}

interface CellWiring {
  statusEvents: ModelNetworkStatusEvent[];
  sessionEvents: SessionEvent[];
  governor: WorkflowConcurrencyGovernor;
  clock: NonNullable<AgentRuntimeWorkflowDriverDeps["clock"]>;
  model: ReturnType<typeof createFaultModelFactory>;
  fileSystemPort: ReturnType<typeof fakeFileSystemPort>;
  scale: number;
}

function wireCell(options: Omit<FaultCellOptions, "shape">): CellWiring {
  const statusEvents: ModelNetworkStatusEvent[] = [];
  const sessionEvents: SessionEvent[] = [];
  const statusSink: ModelStatusSink = {
    publish: (event) => {
      statusEvents.push(event);
    },
  };
  const scale = options.clockScale ?? FAULT_CELL_CLOCK_SCALE;
  return {
    statusEvents,
    sessionEvents,
    governor: createWorkflowConcurrencyGovernor({
      defaultConcurrency: options.defaultConcurrency ?? FAULT_CELL_DEFAULT_CONCURRENCY,
    }),
    clock: makeScaledClock({
      scale,
      stallAfterMs: (options.stallAfterMs ?? FAULT_CELL_STALL_AFTER_MS) / scale,
    }),
    model: createFaultModelFactory({
      apiFormat: options.apiFormat,
      baseURL: options.server.baseURL,
      statusSink,
    }),
    fileSystemPort: fakeFileSystemPort({}),
    scale,
  };
}

/** Create an actor runtime: true model factory + request-level admission port + session event collection. */
function makeActorRuntime(
  wiring: CellWiring,
  input: {
    sessionId: Parameters<typeof createTestAgentRuntime>[0];
    persona: { system?: string; tools?: "default" | "readonly" | "none" };
    submitPort: unknown;
    escalatePort: unknown;
    modelRequestAdmission?: unknown;
  },
): AgentRuntime {
  return createTestAgentRuntime(
    input.sessionId,
    {
      systemPrompt: input.persona.system ?? "You are a workflow actor.",
      mode: "yolo",
      taskType: "workflow_child",
      subagents: { enabled: false },
      modelSelection: FAULT_MODEL_SELECTION,
      // The default streaming mode of the production runtime (`?? "on"` in pixcode-protocol/workspace-model-runtime.ts); if not turned on, turn away
      // generateText, B7/B8's "in-stream cutoff" degenerates into a connection reset on the server side, and the edge of decision 25 cannot be detected.
      modelStreaming: "on",
      ...workflowActorToolPolicy(input.persona as never),
    },
    {
      eventStore: createInMemorySessionEventStore(),
      eventSink: {
        onSessionEvent: (event) => {
          wiring.sessionEvents.push(event);
        },
      },
      modelFactory: wiring.model.modelFactory,
      workflowSubmitPort: input.submitPort as never,
      workflowEscalatePort: input.escalatePort as never,
      ...(input.modelRequestAdmission === undefined
        ? {}
        : { modelRequestAdmission: input.modelRequestAdmission as never }),
      fileSystemPort: wiring.fileSystemPort,
    },
  );
}

/** Driver level: run one grid and return to all observation surfaces. */
export async function runFaultCell(options: FaultCellOptions): Promise<FaultCellObservation> {
  const shape = FAULT_MATRIX_SHAPES[options.shape];
  const wiring = wireCell(options);
  const runId = `fault-${options.shape.toLowerCase()}-${randomUUID().slice(0, 8)}`;
  try {
    const result = await runDriverScript(shape.script, {
      actorScripts: {},
      caps: { maxConcurrency: 16 },
      clock: wiring.clock,
      concurrency: wiring.governor,
      runId,
      runtimeFactory: ({ sessionId, persona, submitPort, escalatePort, modelRequestAdmission }) =>
        makeActorRuntime(wiring, {
          sessionId,
          persona,
          submitPort,
          escalatePort,
          modelRequestAdmission,
        }),
      timeoutMs: options.timeoutMs ?? FAULT_CELL_TIMEOUT_MS,
    });
    const settledAt = Date.now();
    return {
      runId,
      settlement: result.settlement,
      events: result.events,
      statusEvents: wiring.statusEvents,
      sessionEvents: wiring.sessionEvents,
      governor: wiring.governor,
      key: FAULT_CONCURRENCY_KEY,
      journal: result.journal,
      settledAt,
      shape,
      logicalRequests: shape.asks * ((options.turns ?? FAULT_CELL_TURNS) + 1),
    };
  } finally {
    wiring.model.dispose();
  }
}

// ————————————————————————————————————————————————————————————————
// run service level assembly
// ————————————————————————————————————————————————————————————————

export interface FaultServiceHarness {
  service: DynamicWorkflowRunService;
  /** Specific type (not narrow port): B18 should be handed over to the second harness for reuse as it is. */
  journal: InMemoryJournalStore;
  runEvents: DynamicWorkflowRunProgressPayload[];
  statusEvents: ModelNetworkStatusEvent[];
  sessionEvents: SessionEvent[];
  governor: WorkflowConcurrencyGovernor;
  key: string;
  cwd: string;
  parentSessionId: string;
  /** Submit a shape and return runId (throw it if the submission is rejected). */
  submit(shape: ScriptShape): Promise<string>;
  /** Wait for the run to settle and return to the snapshot. */
  settle(runId: string): Promise<DynamicWorkflowRunSnapshot | undefined>;
  /** The moment when the run `run-settled` progress event is observed; if it has not been settled, it is undefined. */
  settledAt(runId: string): number | undefined;
  /** The RunEvent view for this run (restored from the progress payload `{ type, ...payload }`). */
  eventsOf(runId: string): RunEvent[];
  dispose(): Promise<void>;
}

/** Additional input parameters for run service level assembly. */
interface FaultServiceHarnessOptions extends Omit<FaultCellOptions, "shape"> {
  /**
   * Reuse an existing journal (B18: After the first harness is stopped by close, the second harness is in the same journal**
   * Up resume - this is the form of "next activation"). By default, each harness has a memory journal.
   */
  journal?: InMemoryJournalStore;
}

/** True run service: submit/resume/cancel all follow the product path; actor runtime and driver level are isomorphic. */
export function createFaultServiceHarness(
  options: FaultServiceHarnessOptions,
): FaultServiceHarness {
  const wiring = wireCell(options);
  const journal = options.journal ?? new InMemoryJournalStore();
  const runEvents: DynamicWorkflowRunProgressPayload[] = [];
  const settledAtByRun = new Map<string, number>();
  const parentSessionId = `fault-parent-${randomUUID().slice(0, 8)}`;
  const cwd = mkdtempSync(join(tmpdir(), "dwf-fault-matrix-"));
  let submitted = 0;

  const service = createDynamicWorkflowRunService({
    concurrency: wiring.governor,
    createActorRuntime: (input) => {
      const runtime = makeActorRuntime(wiring, {
        sessionId: input.sessionId,
        persona: input.persona,
        submitPort: input.submitPort,
        escalatePort: input.escalatePort,
        modelRequestAdmission: input.modelRequestAdmission,
      });
      // There is no session store in the assembly, and the real resumeFromStore will throw a configuration error. resume path
      // Completed ask replayed from journal, unfinished ask reasked in **new** subagent session (terminal-states
      // Decision 13), Transcription hydration has no semantic meaning here, only the "re-hook successfully" is nailed.
      runtime.resumeFromStore = async () => ({ resumed: true }) as never;
      return runtime;
    },
    driverClock: wiring.clock,
    executionPort: unsupportedExecutionPort(),
    fileSystemPort: wiring.fileSystemPort,
    journal,
    onRunEvent: (progress) => {
      runEvents.push(progress);
      if (progress.eventType === "run-settled" && !settledAtByRun.has(progress.runId)) {
        settledAtByRun.set(progress.runId, Date.now());
      }
    },
    parentSessionId,
  });

  return {
    service,
    journal,
    runEvents,
    statusEvents: wiring.statusEvents,
    sessionEvents: wiring.sessionEvents,
    governor: wiring.governor,
    key: FAULT_CONCURRENCY_KEY,
    cwd,
    parentSessionId,
    async submit(shape) {
      submitted += 1;
      const name = `fault-${shape.toLowerCase()}-${submitted}`;
      const sessionId = createSessionId(parentSessionId);
      const result = await service.submit({
        cwd,
        parentSessionId,
        scriptText: FAULT_MATRIX_SHAPES[shape].script,
        toolCallId: createToolCallId(`${name}-call`),
        trace: createRootTraceContext({ sessionId, turnId: createTurnId(name) }),
      });
      if (!result.ok) throw new Error(`fault matrix submit refused: ${result.reason}`);
      return result.runId;
    },
    settle(runId) {
      return service.waitForTask(runId);
    },
    settledAt(runId) {
      return settledAtByRun.get(runId);
    },
    eventsOf(runId) {
      return runEvents
        .filter((progress) => progress.runId === runId)
        .map((progress) => ({ type: progress.eventType, ...progress.payload }) as RunEvent);
    },
    async dispose() {
      wiring.model.dispose();
    },
  };
}

// ————————————————————————————————————————————————————————————————
// public invariant
// ————————————————————————————————————————————————————————————————

interface CommonInvariantExpectation {
  status: "completed" | "stopped" | "errored";
  stopReason?: RunStopReason;
  server: FakeProviderServer;
  /** The default concurrency of governor is {@link FAULT_CELL_DEFAULT_CONCURRENCY}. */
  defaultConcurrency?: number;
  /** Submitted load of canned model (completed grid node-by-node comparison); default `{ note: "done" }`. */
  submitPayload?: unknown;
}

/** The ask node line for this run. */
export function askNodes(journal: JournalStorePort, runId: string): NodeRecord[] {
  return journal
    .listNodes(runId, { kinds: "all", withResult: true })
    .filter((node) => node.siteId.startsWith("ask#"));
}

/**
 * Six items that are broken in every box (spec "Assertion in each box" 1-6):
 *   1 Final state as described; 2 No subagents are lost; 3 Script never sees model errors; 4 Event syntax; 5 Zero requests after stopping; 6 Flying above bounds.
 */
export function assertCommonInvariants(
  observation: Pick<
    FaultCellObservation,
    "runId" | "settlement" | "events" | "statusEvents" | "settledAt"
  > & { journal: JournalStorePort },
  expectation: CommonInvariantExpectation,
): void {
  const { runId, settlement, events, statusEvents, journal, settledAt } = observation;
  const { server } = expectation;

  // 1 final state
  expect(settlement.status).toBe(expectation.status);
  if (expectation.stopReason !== undefined) {
    expect(settlement.status === "stopped" ? settlement.reason : undefined).toBe(
      expectation.stopReason,
    );
  }
  expect(journal.getRun(runId)?.status).toBe(expectation.status);

  // 2 Don’t lose sub-agents
  const nodes = askNodes(journal, runId);
  expect(nodes.length).toBeGreaterThan(0);
  if (expectation.status === "completed") {
    for (const node of nodes) {
      expect(node.status, `ask node ${node.siteId}@${node.ordinal}`).toBe("completed");
      expect(node.result).toEqual(expectation.submitPayload ?? { note: "done" });
    }
  } else {
    // The journal is not dropped on the flying node when stopped (scheduler.abortInFlight only sends node-settled(cancelled)),
    // So the row status can only be completed (completed) or running (aborted); there must be no failed.
    for (const node of nodes) {
      expect(["completed", "running"], `ask node ${node.siteId}@${node.ordinal}`).toContain(
        node.status,
      );
    }
  }

  // 3 The script never sees a model error: no failed nodes are resolved, and no DriverError is dropped into the journal.
  const failedSettlements = eventsOfType(events, "node-settled").filter(
    (event) => event.outcome === "failed",
  );
  expect(failedSettlements).toEqual([]);
  const run = journal.getRun(runId);
  expect(run?.failure?.code).not.toBe("DriverError");

  // 4 Event syntax: Each retryable failure has retry_scheduled on the same requestId; non-retryable failures are only allowed
  // Appears in stopped(provider) grid.
  const failed = statusEvents.filter(
    (event): event is Extract<ModelNetworkStatusEvent, { type: "model_request_failed" }> =>
      event.type === "model_request_failed",
  );
  const scheduledByRequest = new Map<string, number>();
  for (const event of statusEvents) {
    if (event.type !== "model_retry_scheduled") continue;
    scheduledByRequest.set(event.requestId, (scheduledByRequest.get(event.requestId) ?? 0) + 1);
  }
  const retryableFailed = failed.filter((event) => event.retryable);
  for (const event of retryableFailed) {
    expect(
      scheduledByRequest.get(event.requestId) ?? 0,
      `retryable failure ${event.requestId} (${event.reason}) has a retry_scheduled`,
    ).toBeGreaterThan(0);
  }
  // It can be seen that the flow failure after output is the "no replay" of the runner layer (adaptive-concurrency decision 25): it starts with
  // `retryable:false` + `streamOutputCommitted:true` reports, the relay is the core's stream recovery instead of
  // The runner's retry, so it is not considered a termination failure - the two lines B8 specifically interrupt it.
  // When the brother is aborted, the runner reports `reason:"cancelled"` failed - that is the echo of cancellation, not the provider
  // The termination type fails, and any stopped grid will have it.
  const terminalFailed = failed.filter(
    (event) =>
      !event.retryable && event.streamOutputCommitted !== true && event.reason !== "cancelled",
  );
  if (!(expectation.status === "stopped" && expectation.stopReason === "provider")) {
    expect(terminalFailed).toEqual([]);
  }

  // 5 Zero requests after stopping. Engine stop() first aborts on the flying node and then settles, but the fake server and client share an event loop:
  // A request that has been written to the loopback network card before abort has to wait for the settlement of a series of synchronization tasks (journal, notification, brother
  // After abort), it is the server's handler's turn to stamp it with "arrival" - it can be delayed by more than ten milliseconds when the load is heavy. That's not after stopping
  // The new job is to stop the previous tail, and the runner will report it as `reason:"cancelled"`. Therefore: outside the grace limit
  // Each late request must be matched with a canceled echo; a request issued by a backoff timer that has not been canceled will not
  // Even if it is reported as canceled by the runner, it can still be caught.
  const late = server.requests.filter((entry) => entry.at > settledAt + STOP_WIRE_GRACE_MS);
  const cancelledEchoes = failed.filter((event) => event.reason === "cancelled").length;
  expect(
    late.length,
    `requests arriving after run-settled (${late.length}) must all be cancel echoes (${cancelledEchoes})`,
  ).toBeLessThanOrEqual(cancelledEchoes);

  // 6 In the upper bound: the upper limit of the growth of the manager. The run in the grid runs on the default upper bound without raising it, so it is 2D.
  expect(server.inFlightPeak).toBeLessThanOrEqual(
    WORKFLOW_CONCURRENCY_AUTO_GROWTH_FACTOR *
      (expectation.defaultConcurrency ?? FAULT_CELL_DEFAULT_CONCURRENCY),
  );
}

/** Wait for a short period of real time (to review "zero requests" after settlement). */
export function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
