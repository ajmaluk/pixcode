// Restored tracking heavy arm for dwf run (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md).
//
// The tracking of the submit path is automatically completed by the tool executor when CreateWorkflow returns backgrounded; resume
// It is a v4 command and there is no tool call on the fly, so the runtime needs a public method to synthesize the tool descriptor and follow the same path.
// trackBackgroundTask. There are two measurable consequences of missing it: the restored run is not in the runtime-task registry
// (hasRunningBackgroundTasks is false → the session is recycled as idle and the completion notification is lost), and backgroundWorks
// There are no entries on the panel (cancellable unreachable → cannot be canceled after recovery).
import { describe, expect, it, vi } from "vitest";
import {
  CREATE_WORKFLOW_TOOL_NAME,
  RESUME_WORKFLOW_RUN_TOOL_NAME,
  SessionEventType,
  createRootTraceContext,
  createSessionId,
  type DynamicWorkflowRunSnapshot,
  type SessionEvent,
} from "@pixcode/contracts";
import { workflowNotificationMetaSchema } from "@pixcode/shared/pixcode-protocol-v4";
import { AgentRuntime } from "../src/index.js";
import { InMemoryRuntimeTaskRegistry } from "../src/runtime-task/registry.js";
import { BackgroundTaskTracker } from "../src/tool/executor/background-tasks.js";
import type { ToolExecutorDeps } from "../src/tool/executor/types.js";
import type { ExecutableToolCall } from "../src/tool/types.js";
import { createTestSessionEventStore } from "./test-event-store.js";

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function defer<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

/**
 * Queued waitForTask stub that can be settled twice: a new deferred is hung every time it is called, and settle is called
 * The oldest one is consumed in order. A single deferred can only feed the first round in the "cancel final state → resume without restarting" scenario
 * waiter, the promise hanging on the heavy arm of the second round is forever suspended - that's exactly the shape the full regression path of the final residual defect needs to be.
 */
interface TerminalQueue {
  resolve(value: DynamicWorkflowRunSnapshot): void;
}

function makeTerminalQueue(): TerminalQueue & {
  waitForTask(): Promise<DynamicWorkflowRunSnapshot>;
} {
  const pending: Deferred<DynamicWorkflowRunSnapshot>[] = [];
  return {
    waitForTask() {
      const deferred = defer<DynamicWorkflowRunSnapshot>();
      pending.push(deferred);
      return deferred.promise;
    },
    resolve(value) {
      pending.shift()?.resolve(value);
    },
  };
}

function makeRuntime(name: string): {
  runtime: AgentRuntime;
  events: SessionEvent[];
  terminal: TerminalQueue;
} {
  const terminal = makeTerminalQueue();
  const runtime = new AgentRuntime(
    createSessionId(name),
    { agentName: "dwf-track-test", workingDirectory: "/tmp/pixcode-dwf-track" },
    {
      eventStore: createTestSessionEventStore(),
      modelAdapter: {} as never,
      dynamicWorkflowRunPort: {
        async submit() {
          throw new Error("resume re-arm must not trigger submit");
        },
        async getTask() {
          return {
            runId: "dwfrun-1",
            taskId: "dwfrun-1",
            startedAt: new Date(),
            status: "running",
          };
        },
        waitForTask: () => terminal.waitForTask(),
        async cancel() {
          return true;
        },
        async listEvents() {
          return [];
        },
      } as never,
    },
  );
  const events: SessionEvent[] = [];
  runtime.subscribeEvents({ onSessionEvent: (event) => events.push(event) });
  return { runtime, events, terminal };
}

describe("trackResumedDynamicWorkflowRun", () => {
  it("Register the registry (recycling guardrail) and issue a cancelable workflow started event", async () => {
    const { runtime, events } = makeRuntime("dwf-track-started");

    await runtime.trackResumedDynamicWorkflowRun({
      runId: "dwfrun-1",
      toolCallId: "call-origin",
      name: "Nightly audit",
    });

    // Recycling Guardrails: A session must never appear idle during a resumed run.
    expect(runtime.hasRunningBackgroundTasks()).toBe(true);

    const started = events.find((event) => event.type === SessionEventType.BackgroundTaskStarted);
    expect(started?.payload).toMatchObject({
      cancellable: true,
      description: "Nightly audit",
      status: "running",
      taskId: "dwfrun-1",
      taskKind: "workflow",
      // The id of the synthetic descriptor is the original toolCallId: the associated key of the tool card → details page is maintained across resume.
      toolCallId: "call-origin",
      toolName: "CreateWorkflow",
    });
    // The command is initiated and does not belong to any model turn.
    expect(started?.turnId).toBeUndefined();
  });

  it("After the final state is closed by waiter:resolve, the completed event is issued and the registry is exited.", async () => {
    const { runtime, events, terminal } = makeRuntime("dwf-track-settle");
    await runtime.trackResumedDynamicWorkflowRun({ runId: "dwfrun-1" });

    terminal.resolve({
      runId: "dwfrun-1",
      taskId: "dwfrun-1",
      startedAt: new Date(),
      status: "completed",
      output: "revived artifact",
    });
    await vi.waitFor(() => {
      expect(events.some((event) => event.type === SessionEventType.BackgroundTaskCompleted)).toBe(
        true,
      );
    });
    expect(runtime.hasRunningBackgroundTasks()).toBe(false);
  });

  it("Repeating heavy arms with runId is idempotent (poller removes duplicates and does not send the second started)", async () => {
    const { runtime, events } = makeRuntime("dwf-track-dedupe");
    await runtime.trackResumedDynamicWorkflowRun({ runId: "dwfrun-1", toolCallId: "call-1" });
    await runtime.trackResumedDynamicWorkflowRun({ runId: "dwfrun-1", toolCallId: "call-1" });

    const started = events.filter((event) => event.type === SessionEventType.BackgroundTaskStarted);
    expect(started).toHaveLength(1);
  });

  it("When the old run lacks toolCallId, it synthesizes an observable resume prefix id and does not pretend to be a real tool line.", async () => {
    const { runtime, events } = makeRuntime("dwf-track-no-anchor");
    await runtime.trackResumedDynamicWorkflowRun({ runId: "dwfrun-old" });

    const started = events.find((event) => event.type === SessionEventType.BackgroundTaskStarted);
    expect((started?.payload as { toolCallId?: string }).toolCallId).toBe("resume-dwfrun-old");
    // The display name is absent → the backend link goes to taskId (same semantics as the submit path, handled by fallbackName on the UI side).
    expect((started?.payload as { description?: string }).description).toBe("dwfrun-old");
  });
});

// ————————————————————————————————————————————————
// Final state residual reset (fix file, apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Cancel and resume").
//
// Root cause: the same process cancel final state → when resume without restarting, the existing entries in the registry carry a round of claims
// notified:true; rebuilding with {...existing} in registerRuntimeBackgroundTask does not reset it,
// claimRuntimeBackgroundTaskNotification is therefore rejected - the final state model notification of the restored run is swallowed.
// The flaw has nothing to do with the tool name (it is reached today via the v4 command path with the name CreateWorkflow), so it is also used here
// CreateWorkflow descriptor; fix commit point where lifecycleProvider does not yet recognize ResumeWorkflowRun.
// ————————————————————————————————————————————————
/** Unit-level fixtures that directly construct executor deps: registry + notification spy + event array + dwf port stub. */
function makeUnitFixture(runId = "dwfrun-relive"): {
  deps: ToolExecutorDeps;
  events: SessionEvent[];
  notifications: { text: string; taskId?: string; originMeta?: unknown }[];
  registry: InMemoryRuntimeTaskRegistry;
  settleTerminal(value: DynamicWorkflowRunSnapshot): void;
} {
  const registry = new InMemoryRuntimeTaskRegistry();
  const events: SessionEvent[] = [];
  const notifications: { text: string; taskId?: string; originMeta?: unknown }[] = [];
  const terminal = makeTerminalQueue();
  const deps = {
    emitEvent: async (event: SessionEvent) => {
      events.push(event);
    },
    enqueueBackgroundTaskNotification: (notification: {
      text: string;
      taskId?: string;
      originMeta?: unknown;
    }) => {
      notifications.push(notification);
    },
    runtimeTaskRegistry: registry,
    dynamicWorkflowRunPort: {
      async getTask() {
        return { runId, taskId: runId, startedAt: new Date(), status: "running" };
      },
      waitForTask: () => terminal.waitForTask(),
      async cancel() {
        return true;
      },
    },
    sessionId: createSessionId("dwf-relive-unit"),
  } as unknown as ToolExecutorDeps;
  return {
    deps,
    events,
    notifications,
    registry,
    settleTerminal: (value) => terminal.resolve(value),
  };
}

describe("trackBackgroundTask final state residual reset (unit level)", () => {
  it("The final state entry of the heavy arm is overwritten by new life branchGeneration (cancel → rewind → resume is not blocked by stale-branch fencing)", async () => {
    const { deps, registry } = makeUnitFixture();
    // The previous life cycle was registered in branch generation 3 and canceled; then the user rewinded and the active branch generation was advanced to 7.
    registry.setActiveBranchGeneration(3);
    registry.register({
      taskId: "dwfrun-relive",
      agentId: "dwfrun-relive",
      agentType: "local_dynamic_workflow",
      description: "nightly audit",
      startedAt: new Date(0),
      status: "killed",
      type: "local_dynamic_workflow",
      isBackgrounded: true,
      notified: true,
    });
    expect(registry.get("dwfrun-relive")?.branchGeneration).toBe(3);
    registry.setActiveBranchGeneration(7);

    const tracker = new BackgroundTaskTracker(deps);
    await tracker.trackBackgroundTask(
      { id: "call-resume-new", name: CREATE_WORKFLOW_TOOL_NAME, input: {} },
      { status: "backgrounded", backgroundTaskId: "dwfrun-relive" },
      createRootTraceContext({ sessionId: createSessionId("dwf-relive-unit") }),
      undefined,
    );
    // Before repair: update's {...existing} will bring 3 into new life, and runtime-command-generation will bring new life's
    // Task events are discarded when old branches remain. The new life must cover the current active branch generation.
    expect(registry.get("dwfrun-relive")?.branchGeneration).toBe(7);
    expect(registry.get("dwfrun-relive")?.status).toBe("running");
  });

  it("Existing entries that are still running retain their own branchGeneration (not a new life)", async () => {
    const { deps, registry } = makeUnitFixture();
    registry.setActiveBranchGeneration(3);
    registry.register({
      taskId: "dwfrun-relive",
      agentId: "dwfrun-relive",
      agentType: "local_dynamic_workflow",
      description: "nightly audit",
      startedAt: new Date(0),
      status: "running",
      type: "local_dynamic_workflow",
      isBackgrounded: true,
    });
    registry.setActiveBranchGeneration(7);
    const tracker = new BackgroundTaskTracker(deps);
    await tracker.trackBackgroundTask(
      { id: "call-resume-new", name: CREATE_WORKFLOW_TOOL_NAME, input: {} },
      { status: "backgrounded", backgroundTaskId: "dwfrun-relive" },
      createRootTraceContext({ sessionId: createSessionId("dwf-relive-unit") }),
      undefined,
    );
    expect(registry.get("dwfrun-relive")?.branchGeneration).toBe(3);
  });

  it("The existing final state entries of the heavy arm: the settlement surface is reset, the identity surface is retained, and the secondary settlement notification is not swallowed up by the old claim.", async () => {
    const { deps, notifications, registry, settleTerminal } = makeUnitFixture();
    const startedAt = new Date(Date.UTC(2026, 7, 1, 8, 0, 0));
    // Preset the final state residue of the previous round:cancelled settled,claim Consumed (notified:true), still hanging on to the old failure
    // with old products. The identity side (parentToolCallId/startedAt) is "Tool card → details page link maintained across resume"
    // The anchor, if the repair is mistakenly written as the overall reconstruction of the lost identity, the following identity face assertion must be red.
    registry.register({
      taskId: "dwfrun-relive",
      agentId: "dwfrun-relive",
      agentType: "local_dynamic_workflow",
      description: "nightly audit",
      startedAt,
      status: "killed",
      type: "local_dynamic_workflow",
      isBackgrounded: true,
      notified: true,
      error: "cancelled by user",
      completedAt: new Date(Date.UTC(2026, 7, 1, 9, 0, 0)),
      resultText: "old artifact",
      parentToolCallId: "call-create-origin",
    });

    const tracker = new BackgroundTaskTracker(deps);
    const toolCall: ExecutableToolCall = {
      id: "call-resume-new",
      name: CREATE_WORKFLOW_TOOL_NAME,
      input: {},
    };
    await tracker.trackBackgroundTask(
      toolCall,
      { status: "backgrounded", backgroundTaskId: "dwfrun-relive" },
      createRootTraceContext({ sessionId: createSessionId("dwf-relive-unit") }),
      undefined,
    );

    // Settlement surface reset: entries in the running period can no longer hang the notified/error/completedAt/resultText of the previous round.
    // (The error/completedAt/resultText residue will cause the running period entries to fail to pass the updated ?? chain).
    const rearmed = registry.get("dwfrun-relive");
    expect(rearmed?.status).toBe("running");
    expect(rearmed?.notified).toBe(false);
    expect(rearmed?.error).toBeUndefined();
    expect(rearmed?.completedAt).toBeUndefined();
    expect(rearmed?.resultText).toBeUndefined();
    // Identity plane retention: parentToolCallId/startedAt maintains existing and does not replace the descriptor of this heavy arm.
    expect(rearmed?.parentToolCallId).toBe("call-create-origin");
    expect(rearmed?.startedAt).toBe(startedAt);

    // The final notification of the secondary settlement must be delivered: before repair, the remaining notified:true will cause the claim to be rejected and the notification to be swallowed.
    settleTerminal({
      runId: "dwfrun-relive",
      taskId: "dwfrun-relive",
      startedAt: new Date(),
      status: "completed",
      output: "revived artifact",
    });
    await vi.waitFor(() => {
      expect(notifications).toHaveLength(1);
    });
    expect(notifications[0]!.text).toContain("revived artifact");
  });
});

// ————————————————————————————————————————————————
// The manifest payload of the final notification (docs/dynamic-workflow/transcript-and-notifications.md "Where the payload is minted" launch point).
// The payload launch side is cast, bounded, and fully pipelined with originMeta; the GUI renders manifest entries based on it. Snapshot is missing (lost)
// Or non-final states will not be carried - if the payload is absent, the bare header line will be returned.
// ————————————————————————————————————————————————
interface TerminalNotificationMeta {
  kind: "terminal";
  status: "completed" | "failed" | "cancelled";
  summary: string;
  result?: string;
  resultForm?: "prose" | "json";
  resultTruncated?: true;
  error?: string;
  reports?: { count: number; shown: number; preview: string[] };
  artifacts?: { id: string; kind: string; title?: string; version: number; contentType?: string }[];
  artifactsTruncated?: true;
  durationMs?: number;
}

/** Get the workflowNotification (terminal branch) of notifications[0], otherwise undefined. */
function terminalMetaOf(
  notification: { originMeta?: unknown } | undefined,
): TerminalNotificationMeta | undefined {
  const originMeta = notification?.originMeta as
    | { workflowNotification?: TerminalNotificationMeta }
    | undefined;
  const meta = originMeta?.workflowNotification;
  return meta?.kind === "terminal" ? meta : undefined;
}

describe("Manifest payload of final notification", () => {
  it("completed: status/summary/result(prose)/reports/durationMs all ready", async () => {
    const { deps, notifications, settleTerminal } = makeUnitFixture("dwfrun-manifest");
    const tracker = new BackgroundTaskTracker(deps);
    await tracker.trackBackgroundTask(
      { id: "call-m1", name: CREATE_WORKFLOW_TOOL_NAME, input: { name: "nightly audit" } },
      { status: "backgrounded", backgroundTaskId: "dwfrun-manifest" },
      createRootTraceContext({ sessionId: createSessionId("dwf-manifest") }),
      undefined,
    );
    const startedAt = new Date(Date.UTC(2026, 8, 1, 8, 0, 0));
    const completedAt = new Date(Date.UTC(2026, 8, 1, 8, 0, 5));
    settleTerminal({
      runId: "dwfrun-manifest",
      taskId: "dwfrun-manifest",
      startedAt,
      completedAt,
      status: "completed",
      output: "final prose artifact",
      reports: [{ title: "first step" }, "second step"],
    });
    await vi.waitFor(() => {
      expect(notifications).toHaveLength(1);
    });
    const meta = terminalMetaOf(notifications[0]);
    // summary has the same origin as the title of the background result header (workflowTaskSubject → input.name).
    expect(notifications[0]!.originMeta).toMatchObject({ title: "nightly audit" });
    expect(meta).toMatchObject({
      kind: "terminal",
      status: "completed",
      summary: "nightly audit",
      result: "final prose artifact",
      resultForm: "prose",
      durationMs: 5_000,
    });
    // string product → prose, never truncate flag.
    expect(meta?.resultTruncated).toBeUndefined();
    // reports: count is the actual total number of items, and preview is serialized item by item (the second item is a pure string, as is).
    expect(meta?.reports).toEqual({
      count: 2,
      shown: 2,
      preview: [JSON.stringify({ title: "first step" }, null, 2), "second step"],
    });
  });

  it("reports.count reads the reportCount of the snapshot (the snapshot only contains the first 256 items)", async () => {
    const meta = await terminalMetaAfterSettle("dwfrun-manifest-count", {
      startedAt: new Date(Date.UTC(2026, 8, 1, 8, 0, 0)),
      completedAt: new Date(Date.UTC(2026, 8, 1, 8, 0, 5)),
      status: "completed",
      output: "done",
      reports: Array.from({ length: 256 }, (_, index) => `f${index + 1}`),
      reportCount: 65_536,
    });
    expect(meta?.reports?.count).toBe(65_536);
    expect(meta?.reports?.shown).toBe(8);
    expect(meta?.reports?.preview[0]).toBe("f1");
  });

  // ————————————————————————————————————————————————
  // Caliber of duration (docs/dynamic-workflow/transcript-and-notifications.md "How long it took").
  // Defects of regression: only "the life of the process that resolved it" is reported, so the life that is revised/restored (mostly cached
  // Replay, seconds) becomes the length of the entire lineage—12 seconds for a four-hour live report, and the tokens on the same card are the total number of lineages.
  // ————————————————————————————————————————————————

  /** Track a run and hand over its final payload. */
  async function terminalMetaAfterSettle(
    runId: string,
    snapshot: Omit<DynamicWorkflowRunSnapshot, "runId" | "taskId">,
  ): Promise<TerminalNotificationMeta | undefined> {
    const { deps, notifications, settleTerminal } = makeUnitFixture(runId);
    const tracker = new BackgroundTaskTracker(deps);
    await tracker.trackBackgroundTask(
      { id: `call-${runId}`, name: CREATE_WORKFLOW_TOOL_NAME, input: {} },
      { status: "backgrounded", backgroundTaskId: runId },
      createRootTraceContext({ sessionId: createSessionId(runId) }),
      undefined,
    );
    settleTerminal({ runId, taskId: runId, ...snapshot } as DynamicWorkflowRunSnapshot);
    await vi.waitFor(() => {
      expect(notifications).toHaveLength(1);
    });
    return terminalMetaOf(notifications[0]);
  }

  /** 12 seconds in this life (revised/restored life), lineage four hours. */
  const AMENDED_LIFE = {
    startedAt: new Date(Date.UTC(2026, 8, 1, 12, 0, 0)),
    completedAt: new Date(Date.UTC(2026, 8, 1, 12, 0, 12)),
    status: "completed" as const,
  };

  it("The active duration of the lineage is reported when present, not the current life of the process.", async () => {
    const meta = await terminalMetaAfterSettle("dwfrun-lineage", {
      ...AMENDED_LIFE,
      activeDurationMs: 4 * 3_600_000,
    });

    expect(meta?.durationMs).toBe(4 * 3_600_000);
    // The cross-border gate: the payload rejected by the shared schema will prevent the entire row from entering the library (the notification will therefore disappear permanently),
    // And the numbers under this caliber are several orders of magnitude larger than before - there must really be no upper bound.
    expect(workflowNotificationMetaSchema.safeParse(meta).success).toBe(true);
  });

  it("The port does not have activeDurationMs (old port/memory journal): Return to this life, the behavior remains unchanged.", async () => {
    const meta = await terminalMetaAfterSettle("dwfrun-own-life", AMENDED_LIFE);

    expect(meta?.durationMs).toBe(12_000);
  });

  it("Take the larger value: the lineage value is smaller than the period seen by this process in this life (the events of the old run are incomplete).", async () => {
    const meta = await terminalMetaAfterSettle("dwfrun-floor", {
      ...AMENDED_LIFE,
      activeDurationMs: 3_000,
    });

    expect(meta?.durationMs).toBe(12_000);
  });

  it("It can also be reported when there is only lineage value and no completedAt.", async () => {
    const meta = await terminalMetaAfterSettle("dwfrun-no-completed", {
      startedAt: new Date(Date.UTC(2026, 8, 1, 12, 0, 0)),
      status: "completed",
      activeDurationMs: 90_000,
    });

    expect(meta?.durationMs).toBe(90_000);
  });

  it("Dirty lineage values ​​(negative / non-finite) read as unspeakable and do not pollute the duration", async () => {
    const negative = await terminalMetaAfterSettle("dwfrun-negative", {
      ...AMENDED_LIFE,
      activeDurationMs: -1,
    });
    expect(negative?.durationMs).toBe(12_000);

    const notFinite = await terminalMetaAfterSettle("dwfrun-nan", {
      ...AMENDED_LIFE,
      activeDurationMs: Number.NaN,
    });
    expect(notFinite?.durationMs).toBe(12_000);

    // Neither source can be told → the whole field is absent (`—` on the card), no 0 is written.
    const neither = await terminalMetaAfterSettle("dwfrun-neither", {
      startedAt: new Date(Date.UTC(2026, 8, 1, 12, 0, 0)),
      status: "completed",
      activeDurationMs: Number.POSITIVE_INFINITY,
    });
    expect(neither?.durationMs).toBeUndefined();
  });

  it("Non-string product → resultForm=json; >4000 product is truncated and set to resultTruncated", async () => {
    const { deps, notifications, settleTerminal } = makeUnitFixture("dwfrun-json");
    const tracker = new BackgroundTaskTracker(deps);
    await tracker.trackBackgroundTask(
      { id: "call-m2", name: CREATE_WORKFLOW_TOOL_NAME, input: {} },
      { status: "backgrounded", backgroundTaskId: "dwfrun-json" },
      createRootTraceContext({ sessionId: createSessionId("dwf-json") }),
      undefined,
    );
    // A serialized object product of >4000 characters.
    const big = "x".repeat(5_000);
    settleTerminal({
      runId: "dwfrun-json",
      taskId: "dwfrun-json",
      startedAt: new Date(),
      status: "completed",
      output: { blob: big },
    });
    await vi.waitFor(() => {
      expect(notifications).toHaveLength(1);
    });
    const meta = terminalMetaOf(notifications[0]);
    expect(meta?.resultForm).toBe("json");
    expect(meta?.resultTruncated).toBe(true);
    expect(meta?.result?.length).toBe(4_000);
  });

  it("failed: error drop load; if there is no product, there will be no result/resultForm", async () => {
    const { deps, notifications, settleTerminal } = makeUnitFixture("dwfrun-failed");
    const tracker = new BackgroundTaskTracker(deps);
    await tracker.trackBackgroundTask(
      { id: "call-m3", name: CREATE_WORKFLOW_TOOL_NAME, input: {} },
      { status: "backgrounded", backgroundTaskId: "dwfrun-failed" },
      createRootTraceContext({ sessionId: createSessionId("dwf-failed") }),
      undefined,
    );
    settleTerminal({
      runId: "dwfrun-failed",
      taskId: "dwfrun-failed",
      startedAt: new Date(),
      status: "failed",
      runStatus: "errored",
      error: "ask #12 exhausted budget",
    });
    await vi.waitFor(() => {
      expect(notifications).toHaveLength(1);
    });
    const meta = terminalMetaOf(notifications[0]);
    // The tracker's `failed` is the tri-final word `errored` in the manifest (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md).
    expect(meta).toMatchObject({
      kind: "terminal",
      status: "errored",
      error: "ask #12 exhausted budget",
    });
    expect(meta?.result).toBeUndefined();
    expect(meta?.resultForm).toBeUndefined();
  });

  it("lost (snapshot missing) → no manifest payload, only the three base fields are retained", async () => {
    // The dwf port will not be lost when it is present; when the port is completely absent, there is no snapshot source and no waiter, and the tracking will be lost directly.
    const notifications: { text: string; originMeta?: unknown }[] = [];
    const deps = {
      emitEvent: async () => {},
      enqueueBackgroundTaskNotification: (n: { text: string; originMeta?: unknown }) => {
        notifications.push(n);
      },
      runtimeTaskRegistry: new InMemoryRuntimeTaskRegistry(),
      sessionId: createSessionId("dwf-lost-unit"),
    } as unknown as ToolExecutorDeps;
    const tracker = new BackgroundTaskTracker(deps);
    await tracker.trackBackgroundTask(
      { id: "call-m4", name: CREATE_WORKFLOW_TOOL_NAME, input: { name: "orphan" } },
      { status: "backgrounded", backgroundTaskId: "dwfrun-lost" },
      createRootTraceContext({ sessionId: createSessionId("dwf-lost") }),
      undefined,
    );
    expect(notifications).toHaveLength(1);
    expect(notifications[0]!.originMeta).toEqual({
      backgroundSource: "workflow",
      title: "orphan",
      workId: "dwfrun-lost",
    });
  });

  // Chips payload for user-side products (docs/dynamic-workflow/authoring.md "How the user sees them"). This is the notification line chips
  // The only data source; cold recovery relies on reading back the shared zod as it is, so the shape must be literally aligned with that schema.
  //
  // ⚠ Terminology: artifacts here are the output of the script published to the user via `artifact.*`, and `result` on the same payload
  // (The top-level return value of the script, also called artifact inside the engine) are two different things.
  it("artifacts: only fields that can be drawn by chip are juxtaposed with result and do not affect each other.", async () => {
    const { deps, notifications, settleTerminal } = makeUnitFixture("dwfrun-artifacts");
    const tracker = new BackgroundTaskTracker(deps);
    await tracker.trackBackgroundTask(
      { id: "call-a1", name: CREATE_WORKFLOW_TOOL_NAME, input: { name: "audit" } },
      { status: "backgrounded", backgroundTaskId: "dwfrun-artifacts" },
      createRootTraceContext({ sessionId: createSessionId("dwf-artifacts") }),
      undefined,
    );
    settleTerminal({
      runId: "dwfrun-artifacts",
      taskId: "dwfrun-artifacts",
      startedAt: new Date(),
      status: "completed",
      output: "the script's return value",
      artifacts: [
        {
          id: "report",
          kind: "file",
          title: "audit report",
          contentType: "application/pdf",
          sourcePath: "out/report.pdf",
          version: 2,
          itemCount: 0,
          versions: [
            { version: 1, publishedAt: 1, bytes: 10 },
            { version: 2, publishedAt: 2, bytes: 4096 },
          ],
        },
        {
          id: "perf",
          kind: "chart",
          version: 1,
          itemCount: 7,
          versions: [{ version: 1, publishedAt: 3 }],
        },
      ],
    });
    await vi.waitFor(() => {
      expect(notifications).toHaveLength(1);
    });
    const meta = terminalMetaOf(notifications[0]);
    // Bytes/items/sources/spec are deliberately not included in the payload - they cannot fit on the chip, just click on the side panel.
    expect(meta?.artifacts).toEqual([
      { id: "report", kind: "file", title: "audit report", version: 2, contentType: "application/pdf" },
      { id: "perf", kind: "chart", version: 1 },
    ]);
    expect(meta?.artifactsTruncated).toBeUndefined();
    // The top-level return value remains independent: the two artifacts do not interfere with each other.
    expect(meta?.result).toBe("the script's return value");
  });

  // Deliverables (docs/dynamic-workflow/transcript-and-notifications.md "Artifact tiles"):
  // Move it to the top of the list - the upper limit of 8 will never cut it; it only has a description (the line that completes the card to read).
  it("artifacts: primary takes the lead in the list (the 9th release will not be cut off by the upper bound of 8), and the description is only on it", async () => {
    const { deps, notifications, settleTerminal } = makeUnitFixture("dwfrun-artifacts-primary");
    const tracker = new BackgroundTaskTracker(deps);
    await tracker.trackBackgroundTask(
      { id: "call-a5", name: CREATE_WORKFLOW_TOOL_NAME, input: {} },
      { status: "backgrounded", backgroundTaskId: "dwfrun-artifacts-primary" },
      createRootTraceContext({ sessionId: createSessionId("dwf-artifacts-primary") }),
      undefined,
    );
    settleTerminal({
      runId: "dwfrun-artifacts-primary",
      taskId: "dwfrun-artifacts-primary",
      startedAt: new Date(),
      status: "completed",
      artifacts: [
        ...Array.from({ length: 8 }, (_, index) => ({
          id: `a${index + 1}`,
          kind: "markdown",
          version: 1,
          itemCount: 0,
          description: "intermediate note",
          versions: [{ version: 1, publishedAt: 1, bytes: 8 }],
        })),
        {
          id: "report",
          kind: "markdown",
          title: "audit report",
          description: "conclusions and remediation suggestions",
          version: 2,
          itemCount: 0,
          primary: true,
          versions: [
            { version: 1, publishedAt: 9, bytes: 8, primary: true },
            { version: 2, publishedAt: 10, bytes: 9, primary: true },
          ],
        },
      ],
    });
    await vi.waitFor(() => {
      expect(notifications).toHaveLength(1);
    });
    const meta = terminalMetaOf(notifications[0]);
    expect(meta?.artifacts).toHaveLength(8);
    expect(meta?.artifacts?.[0]).toEqual({
      id: "report",
      kind: "markdown",
      title: "audit report",
      version: 2,
      primary: true,
      description: "conclusions and remediation suggestions",
    });
    expect(meta?.artifacts?.slice(1).map((artifact) => artifact.id)).toEqual([
      "a1",
      "a2",
      "a3",
      "a4",
      "a5",
      "a6",
      "a7",
    ]);
    // The description of non-deliverables is not included in the load (it cannot be placed on the chip and is not needed).
    expect(meta?.artifacts?.slice(1).some((artifact) => "description" in artifact)).toBe(false);
    expect(meta?.artifactsTruncated).toBe(true);
    // The list on the model side also starts with the deliverables and is marked with primary after the type.
    const text = notifications[0]!.text;
    const primaryLine = text.indexOf("- report (markdown, primary, v2");
    expect(primaryLine).toBeGreaterThan(-1);
    expect(primaryLine).toBeLessThan(text.indexOf("- a1 (markdown, v1"));
    expect(text).toContain("The one marked primary is the deliverable");
  });

  it("artifacts: more than 8 pieces truncated and collocated artifactsTruncated; parts when both keys are missing together", async () => {
    const { deps, notifications, settleTerminal } = makeUnitFixture("dwfrun-artifacts-many");
    const tracker = new BackgroundTaskTracker(deps);
    await tracker.trackBackgroundTask(
      { id: "call-a2", name: CREATE_WORKFLOW_TOOL_NAME, input: {} },
      { status: "backgrounded", backgroundTaskId: "dwfrun-artifacts-many" },
      createRootTraceContext({ sessionId: createSessionId("dwf-artifacts-many") }),
      undefined,
    );
    settleTerminal({
      runId: "dwfrun-artifacts-many",
      taskId: "dwfrun-artifacts-many",
      startedAt: new Date(),
      status: "completed",
      artifacts: Array.from({ length: 10 }, (_, index) => ({
        id: `a${index + 1}`,
        kind: "markdown",
        version: 1,
        itemCount: 0,
        versions: [{ version: 1, publishedAt: 1, bytes: 8 }],
      })),
    });
    await vi.waitFor(() => {
      expect(notifications).toHaveLength(1);
    });
    const meta = terminalMetaOf(notifications[0]);
    expect(meta?.artifacts).toHaveLength(8);
    expect(meta?.artifacts?.[7]?.id).toBe("a8");
    expect(meta?.artifactsTruncated).toBe(true);

    // Parts (this key is not present on the snapshot): both fields are absent together, instead of an empty array.
    const empty = makeUnitFixture("dwfrun-artifacts-none");
    const emptyTracker = new BackgroundTaskTracker(empty.deps);
    await emptyTracker.trackBackgroundTask(
      { id: "call-a3", name: CREATE_WORKFLOW_TOOL_NAME, input: {} },
      { status: "backgrounded", backgroundTaskId: "dwfrun-artifacts-none" },
      createRootTraceContext({ sessionId: createSessionId("dwf-artifacts-none") }),
      undefined,
    );
    empty.settleTerminal({
      runId: "dwfrun-artifacts-none",
      taskId: "dwfrun-artifacts-none",
      startedAt: new Date(),
      status: "completed",
    });
    await vi.waitFor(() => {
      expect(empty.notifications).toHaveLength(1);
    });
    const emptyMeta = terminalMetaOf(empty.notifications[0]);
    expect(emptyMeta?.artifacts).toBeUndefined();
    expect(emptyMeta?.artifactsTruncated).toBeUndefined();
  });

  it("artifacts: Entries with unknown kind are discarded entirely, and other chips are not involved.", async () => {
    const { deps, notifications, settleTerminal } = makeUnitFixture("dwfrun-artifacts-kind");
    const tracker = new BackgroundTaskTracker(deps);
    await tracker.trackBackgroundTask(
      { id: "call-a4", name: CREATE_WORKFLOW_TOOL_NAME, input: {} },
      { status: "backgrounded", backgroundTaskId: "dwfrun-artifacts-kind" },
      createRootTraceContext({ sessionId: createSessionId("dwf-artifacts-kind") }),
      undefined,
    );
    settleTerminal({
      runId: "dwfrun-artifacts-kind",
      taskId: "dwfrun-artifacts-kind",
      startedAt: new Date(),
      status: "completed",
      artifacts: [
        // New in future versions: Release will cause the entire payload to be rejected by zod, disappearing with the rest of the chips.
        {
          id: "future",
          kind: "hologram",
          version: 1,
          itemCount: 0,
          versions: [{ version: 1, publishedAt: 1 }],
        },
        {
          id: "notes",
          kind: "markdown",
          version: 1,
          itemCount: 0,
          versions: [{ version: 1, publishedAt: 2 }],
        },
      ],
    });
    await vi.waitFor(() => {
      expect(notifications).toHaveLength(1);
    });
    const meta = terminalMetaOf(notifications[0]);
    expect(meta?.artifacts).toEqual([{ id: "notes", kind: "markdown", version: 1 }]);
    // One item is missing ⇒ The list is partial.
    expect(meta?.artifactsTruncated).toBe(true);
  });

  // The load follows the turnHeader row protocol. If it exceeds the boundary, the entire row will be rejected by zod when it is dropped into the library - so each boundary must be in
  // **Before Construction** Cashed out. This feeds the product on the transmitting side directly to the schema, which is the only hard evidence that both sides do not drift.
  it("artifacts: out-of-bounds id / version / contentType entire entries or keys are discarded, and artifacts can always be accepted by shared zod", async () => {
    const { deps, notifications, settleTerminal } = makeUnitFixture("dwfrun-artifacts-bounds");
    const tracker = new BackgroundTaskTracker(deps);
    await tracker.trackBackgroundTask(
      { id: "call-a5", name: CREATE_WORKFLOW_TOOL_NAME, input: {} },
      { status: "backgrounded", backgroundTaskId: "dwfrun-artifacts-bounds" },
      createRootTraceContext({ sessionId: createSessionId("dwf-artifacts-bounds") }),
      undefined,
    );
    settleTerminal({
      runId: "dwfrun-artifacts-bounds",
      taskId: "dwfrun-artifacts-bounds",
      startedAt: new Date(),
      status: "completed",
      artifacts: [
        // id super 64: Truncation is to make up a non-existent product ⇒ throw away the whole thing.
        { id: "x".repeat(65), kind: "file", version: 1, itemCount: 0, versions: [] },
        // Non-positive integer version number ⇒ The entire version is lost.
        { id: "half", kind: "file", version: 1.5, itemCount: 0, versions: [] },
        // contentType exceeds 255 ⇒ Only this decorative key is lost, but the entry is still there.
        {
          id: "ok",
          kind: "file",
          version: 1,
          contentType: "a/".repeat(200),
          itemCount: 0,
          versions: [],
        },
        // title exceeds 120 ⇒ truncation (title is display text, truncation is still meaningful).
        {
          id: "long",
          kind: "markdown",
          version: 1,
          title: "t".repeat(200),
          itemCount: 0,
          versions: [],
        },
      ],
    });
    await vi.waitFor(() => {
      expect(notifications).toHaveLength(1);
    });
    const meta = terminalMetaOf(notifications[0]);
    expect(meta?.artifacts?.map((artifact) => artifact.id)).toEqual(["ok", "long"]);
    expect(meta?.artifacts?.[0]).not.toHaveProperty("contentType");
    expect(meta?.artifacts?.[1]?.title).toHaveLength(120);
    expect(meta?.artifactsTruncated).toBe(true);
    // Emitting side product → shared zod: The bounds on both sides do not drift.
    expect(workflowNotificationMetaSchema.safeParse(meta).success).toBe(true);
  });

  it("Bash background notification does not have a manifest payload (v1 only changes the workflow source)", async () => {
    const notifications: { text: string; originMeta?: unknown }[] = [];
    let resolveTerminal!: (snapshot: { status: string; result?: { exitCode?: number } }) => void;
    const terminalPromise = new Promise<{ status: string; result?: { exitCode?: number } }>(
      (resolve) => {
        resolveTerminal = resolve;
      },
    );
    const deps = {
      emitEvent: async () => {},
      enqueueBackgroundTaskNotification: (n: { text: string; originMeta?: unknown }) => {
        notifications.push(n);
      },
      runtimeTaskRegistry: new InMemoryRuntimeTaskRegistry(),
      executionPort: {
        waitForBackgroundTask: () => terminalPromise,
      },
      sessionId: createSessionId("dwf-bash-unit"),
    } as unknown as ToolExecutorDeps;
    const tracker = new BackgroundTaskTracker(deps);
    await tracker.trackBackgroundTask(
      { id: "call-bash", name: "Bash", input: { command: "sleep 1", description: "wait" } },
      { status: "backgrounded", backgroundTaskId: "bash-bg" },
      createRootTraceContext({ sessionId: createSessionId("dwf-bash") }),
      undefined,
    );
    resolveTerminal({ status: "completed", result: { exitCode: 0 } });
    await vi.waitFor(() => {
      expect(notifications).toHaveLength(1);
    });
    expect(notifications[0]!.originMeta).toEqual({
      backgroundSource: "bash",
      title: "wait",
      workId: "bash-bg",
    });
  });
});

// The complete return of the v4 path: cancel final state → resume without restarting → secondary settlement. The main assertion is spy
// runtime.enqueueBackgroundTaskNotification (reachable via runtime-tools.ts default wiring);
// The BackgroundTaskCompleted event is sent regardless of claim or not, and cannot fix the behavior of "swallowing notifications".
describe("trackResumedDynamicWorkflowRun final state residual reset (v4 path regression)", () => {
  it("cancel After settlement, re-arm with the same runId: one notification will be sent to each of the two final states and the content can be distinguished.", async () => {
    const { runtime, events, terminal } = makeRuntime("dwf-track-relive");
    const recorded: string[] = [];
    vi.spyOn(runtime, "enqueueBackgroundTaskNotification").mockImplementation(
      (notification: { text: string }) => {
        // Only records and does not actually join the team: joining the team will start the model round through the runtime command queue (task-notification →
        // executeTurnCommand), the test has no model; this use case focuses on "whether the notification is swallowed by the claim".
        recorded.push(notification.text);
      },
    );

    await runtime.trackResumedDynamicWorkflowRun({ runId: "dwfrun-1", toolCallId: "call-origin" });
    terminal.resolve({
      runId: "dwfrun-1",
      taskId: "dwfrun-1",
      startedAt: new Date(),
      status: "cancelled",
    });
    await vi.waitFor(() => {
      expect(recorded).toHaveLength(1);
    });
    expect(recorded[0]).toMatch(/stopped/i);

    // Cancel final state in the same process → resume without restarting: the heavy arm has the same runId and is settled twice.
    await runtime.trackResumedDynamicWorkflowRun({ runId: "dwfrun-1", toolCallId: "call-origin" });
    terminal.resolve({
      runId: "dwfrun-1",
      taskId: "dwfrun-1",
      startedAt: new Date(),
      status: "completed",
      output: "second life",
    });
    await vi.waitFor(() => {
      expect(recorded).toHaveLength(2);
    });
    // Two rounds of content can be distinguished: canceled vs completed (with new products).
    expect(recorded[1]).toMatch(/completed/i);
    expect(recorded[1]).toContain("second life");

    // Auxiliary assertion: BackgroundTaskCompleted is sent once in each of the two rounds (it is sent regardless of claim or not, and cannot be swallowed).
    // It only proves that both rounds of settlement have been completed).
    const completions = events.filter(
      (event) => event.type === SessionEventType.BackgroundTaskCompleted,
    );
    expect(completions).toHaveLength(2);
  });
});

// ————————————————————————————————————————————————
// feat file (2026-08-29): The name ResumeWorkflowRun itself is to be claimed by the trace pipeline——
// After isDynamicWorkflowRunDispatchToolName is expanded, the recovery entry and the new startup entry pair tracker are isomorphic.
//(TaskType, panel taskKind, cancelable, notification format, and registry heavy arm semantics are all consistent).
// ————————————————————————————————————————————————
describe("Trace dispatch of ResumeWorkflowRun", () => {
  /** The real output shape of the ResumeWorkflowRun tool (executor triggers tracking based on the backgrounded one). */
  function resumeOutput(runId: string): Record<string, unknown> {
    return {
      ok: true,
      runId,
      response: "resumed in the background",
      status: "backgrounded",
      backgroundTaskId: runId,
    };
  }

  it("Follow the dwf life cycle: registry registration, workflow panel entries can be canceled, final notifications with products and reports", async () => {
    const { deps, events, notifications, registry, settleTerminal } =
      makeUnitFixture("dwfrun-feat");
    const tracker = new BackgroundTaskTracker(deps);
    await tracker.trackBackgroundTask(
      {
        id: "call-resume-1",
        name: RESUME_WORKFLOW_RUN_TOOL_NAME,
        input: { run_id: "dwfrun-feat" },
      },
      resumeOutput("dwfrun-feat"),
      createRootTraceContext({ sessionId: createSessionId("dwf-feat") }),
      undefined,
    );

    // The recycling guardrail is registered + taskType is returned to dwf (if absent, registerRuntimeBackgroundTask returns directly.
    // Session recycling guardrail and TaskOutput visibility are lost).
    expect(registry.get("dwfrun-feat")).toMatchObject({
      taskType: "local_dynamic_workflow",
      type: "local_dynamic_workflow",
      status: "running",
      parentToolCallId: "call-resume-1",
    });
    // Panel entry: taskKind "workflow" + cancelable (port present → cancel reachable).
    const started = events.find((event) => event.type === SessionEventType.BackgroundTaskStarted);
    expect(started?.payload).toMatchObject({
      cancellable: true,
      status: "running",
      taskId: "dwfrun-feat",
      taskKind: "workflow",
      toolCallId: "call-resume-1",
      toolName: RESUME_WORKFLOW_RUN_TOOL_NAME,
    });
    // Port present → has snapshot provider → never lost.
    expect(
      events.some(
        (event) =>
          event.type === SessionEventType.BackgroundTaskCompleted &&
          (event.payload as { status?: string }).status === "lost",
      ),
    ).toBe(false);

    settleTerminal({
      runId: "dwfrun-feat",
      taskId: "dwfrun-feat",
      startedAt: new Date(),
      status: "completed",
      output: "resumed artifact",
      reports: [{ title: "intermediate artifact" }],
    });
    await vi.waitFor(() => {
      expect(notifications).toHaveLength(1);
    });
    // formatWorkflowTaskNotification: serializeWorkflowArtifact product + reports section +
    // workflow originMeta (background result header, workId ≡ runId).
    expect(notifications[0]!.text).toContain("resumed artifact");
    expect(notifications[0]!.text).toContain("intermediate artifact");
    expect(notifications[0]!.originMeta).toMatchObject({
      backgroundSource: "workflow",
      workId: "dwfrun-feat",
    });
  });

  it("parentToolCallId is registered as the resume tool row ID for the first time, and the secondary heavy arm is maintained according to the existing merge semantics", async () => {
    const { deps, notifications, registry, settleTerminal } = makeUnitFixture("dwfrun-again");
    const tracker = new BackgroundTaskTracker(deps);
    await tracker.trackBackgroundTask(
      {
        id: "call-resume-a",
        name: RESUME_WORKFLOW_RUN_TOOL_NAME,
        input: { run_id: "dwfrun-again" },
      },
      resumeOutput("dwfrun-again"),
      createRootTraceContext({ sessionId: createSessionId("dwf-again") }),
      undefined,
    );
    expect(registry.get("dwfrun-again")?.parentToolCallId).toBe("call-resume-a");

    // The second heavy arm in the cancel→resume loop: must occur after the first round of final state settlement** (the settlement of the poller
    // Only when the heavy arm is removed will the entry be truly reconstructed - the second call will be blocked by deduplication while the poller is still there, which has idempotent semantics).
    settleTerminal({
      runId: "dwfrun-again",
      taskId: "dwfrun-again",
      startedAt: new Date(),
      status: "cancelled",
    });
    await vi.waitFor(() => {
      expect(notifications).toHaveLength(1);
    });

    // The existing merge semantics retains the **first** resume tool row id and does not replace it with a new descriptor - the join key is stable.
    // Do not make a "change to new line" assertion.
    await tracker.trackBackgroundTask(
      {
        id: "call-resume-b",
        name: RESUME_WORKFLOW_RUN_TOOL_NAME,
        input: { run_id: "dwfrun-again" },
      },
      resumeOutput("dwfrun-again"),
      createRootTraceContext({ sessionId: createSessionId("dwf-again") }),
      undefined,
    );
    expect(registry.get("dwfrun-again")?.parentToolCallId).toBe("call-resume-a");
    expect(registry.get("dwfrun-again")?.status).toBe("running");
  });

  // Production first chain: CreateWorkflow startup → final state → ResumeWorkflowRun recovery. registry entry
  // The existing merge semantics follows the parentToolCallId of the original CreateWorkflow tool line - details page join
  // Continuous chaining across resumes (the effect of synthesizing the original toolCallId with the v4 path is the same).
  it("Mixed scenario: The first chain entry of CreateWorkflow is continuously linked by the join key after the heavy arm of ResumeWorkflowRun.", async () => {
    const { deps, registry } = makeUnitFixture("dwfrun-mixed");
    registry.register({
      taskId: "dwfrun-mixed",
      agentId: "dwfrun-mixed",
      agentType: "local_dynamic_workflow",
      description: "first life",
      startedAt: new Date(),
      status: "killed",
      type: "local_dynamic_workflow",
      isBackgrounded: true,
      notified: true,
      parentToolCallId: "call-create-origin",
    });

    const tracker = new BackgroundTaskTracker(deps);
    await tracker.trackBackgroundTask(
      {
        id: "call-resume-mixed",
        name: RESUME_WORKFLOW_RUN_TOOL_NAME,
        input: { run_id: "dwfrun-mixed" },
      },
      resumeOutput("dwfrun-mixed"),
      createRootTraceContext({ sessionId: createSessionId("dwf-mixed") }),
      undefined,
    );

    expect(registry.get("dwfrun-mixed")?.parentToolCallId).toBe("call-create-origin");
  });

  // The name of the fix file behavior is re-examined: ResumeWorkflowRun describes the second settlement notification after the residual entry of the final state of the sub-heavy arm.
  // Not swallowed up by old claims.
  it("After the final state is settled, the ResumeWorkflowRun heavy arm is the same as runId: the notification is not swallowed (the name of the fix file behavior)", async () => {
    const { deps, notifications, registry, settleTerminal } = makeUnitFixture("dwfrun-cycle");
    const tracker = new BackgroundTaskTracker(deps);
    const toolCall = {
      id: "call-resume-cycle",
      name: RESUME_WORKFLOW_RUN_TOOL_NAME,
      input: { run_id: "dwfrun-cycle" },
    };
    const traceContext = createRootTraceContext({ sessionId: createSessionId("dwf-cycle") });

    await tracker.trackBackgroundTask(
      toolCall,
      resumeOutput("dwfrun-cycle"),
      traceContext,
      undefined,
    );
    settleTerminal({
      runId: "dwfrun-cycle",
      taskId: "dwfrun-cycle",
      startedAt: new Date(),
      status: "cancelled",
    });
    await vi.waitFor(() => {
      expect(notifications).toHaveLength(1);
    });

    await tracker.trackBackgroundTask(
      toolCall,
      resumeOutput("dwfrun-cycle"),
      traceContext,
      undefined,
    );
    settleTerminal({
      runId: "dwfrun-cycle",
      taskId: "dwfrun-cycle",
      startedAt: new Date(),
      status: "completed",
      output: "third life",
    });
    await vi.waitFor(() => {
      expect(notifications).toHaveLength(2);
    });
    expect(notifications[1]!.text).toContain("third life");
    expect(registry.get("dwfrun-cycle")?.status).toBe("completed");
  });
});

// ————————————————————————————————————————————————
// feat file (2026-09-03, docs/dynamic-workflow/launch.md): The hub directly launches the synthesized CreateWorkflow
// The descriptor (input = { name, saved: {...} }, id = launch-<uuid>) passes through the same trackBackgroundTask,
// The output final state notification subject / originMeta is the same as the model tool path (input = { name }) field by field - invariant 1:
// The two paths of run pair notifications are indistinguishable (only on the toolCallId prefix).
// ————————————————————————————————————————————————
describe("Directly start the notification isomorphism of the synthesized toolCall", () => {
  it("launch- descriptor (including saved bag) and tool path output the same subject / originMeta", async () => {
    // Toolpath: input.name determines subject.
    const tool = makeUnitFixture("dwfrun-parity");
    const toolTracker = new BackgroundTaskTracker(tool.deps);
    await toolTracker.trackBackgroundTask(
      { id: "tool_abc", name: CREATE_WORKFLOW_TOOL_NAME, input: { name: "reporter" } },
      { status: "backgrounded", backgroundTaskId: "dwfrun-parity" },
      createRootTraceContext({ sessionId: createSessionId("dwf-parity-tool") }),
      undefined,
    );
    tool.settleTerminal({
      runId: "dwfrun-parity",
      taskId: "dwfrun-parity",
      startedAt: new Date(),
      status: "completed",
      output: "same artifact",
    });
    await vi.waitFor(() => {
      expect(tool.notifications).toHaveLength(1);
    });

    // Direct launch path: synthesize CreateWorkflow descriptor, input with saved bag, id with launch- prefix.
    const launch = makeUnitFixture("dwfrun-parity-2");
    const launchTracker = new BackgroundTaskTracker(launch.deps);
    const launchCall: ExecutableToolCall = {
      id: "launch-uuid-1",
      name: CREATE_WORKFLOW_TOOL_NAME,
      input: {
        name: "reporter",
        saved: { name: "reporter", scope: "project", args: { pr: "42" } },
      },
    };
    await launchTracker.trackBackgroundTask(
      launchCall,
      { status: "backgrounded", backgroundTaskId: "dwfrun-parity-2" },
      createRootTraceContext({ sessionId: createSessionId("dwf-parity-launch") }),
      undefined,
    );
    launch.settleTerminal({
      runId: "dwfrun-parity-2",
      taskId: "dwfrun-parity-2",
      startedAt: new Date(),
      status: "completed",
      output: "same artifact",
    });
    await vi.waitFor(() => {
      expect(launch.notifications).toHaveLength(1);
    });

    // Subject (title) has the same origin: both paths are taken from input.name and have nothing to do with the saved bag.
    const toolMeta = tool.notifications[0]!.originMeta as {
      title?: string;
      backgroundSource?: string;
    };
    const launchMeta = launch.notifications[0]!.originMeta as {
      title?: string;
      backgroundSource?: string;
    };
    expect(launchMeta.title).toBe("reporter");
    expect(launchMeta.title).toBe(toolMeta.title);
    expect(launchMeta.backgroundSource).toBe("workflow");
    expect(launchMeta.backgroundSource).toBe(toolMeta.backgroundSource);
    // The final state manifest payloads are of the same shape: summary has the same origin and both are completed.
    expect(terminalMetaOf(launch.notifications[0])).toMatchObject({
      kind: "terminal",
      status: "completed",
      summary: "reporter",
    });
    expect(terminalMetaOf(tool.notifications[0])?.summary).toBe(
      terminalMetaOf(launch.notifications[0])?.summary,
    );
  });
});

// The main agent must not resume itself after the user cancels (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Cancel and resume" 2026-09-09):
// When a branch is stopped, "who stopped it" is written into the registry. The final notification is worded accordingly and gives the guidance "Do not restore".
describe("A run canceled by the user: a final notification stating who stopped it", () => {
  function recordNotifications(runtime: AgentRuntime): string[] {
    const recorded: string[] = [];
    vi.spyOn(runtime, "enqueueBackgroundTaskNotification").mockImplementation(
      (notification: { text: string }) => {
        recorded.push(notification.text);
      },
    );
    return recorded;
  }

  it("GUI Cancel (cancelBackgroundTask) → summary \"stopped by the user\" + <stop-reason>user</stop-reason> + instructions not to resume", async () => {
    const { runtime, terminal } = makeRuntime("dwf-track-user-cancel");
    const recorded = recordNotifications(runtime);
    await runtime.trackResumedDynamicWorkflowRun({ runId: "dwfrun-1", toolCallId: "call-origin" });

    // The only entrance to the GUI/background panel: runtime.cancelBackgroundTask (v4 cancelBackgroundWork).
    await runtime.cancelBackgroundTask("dwfrun-1");
    terminal.resolve({
      runId: "dwfrun-1",
      taskId: "dwfrun-1",
      startedAt: new Date(),
      status: "cancelled",
      runStatus: "stopped",
      stopReason: "user",
    });
    await vi.waitFor(() => {
      expect(recorded).toHaveLength(1);
    });
    const text = recorded[0]!;
    expect(text).toContain("was stopped by the user.");
    expect(text).toContain("<status>stopped</status>");
    expect(text).toContain("<stop-reason>user</stop-reason>");
    expect(text).toContain("The user stopped this workflow on purpose.");
    expect(text).toMatch(/Do not resume it with ResumeWorkflowRun/);
    // The old guideline "resumable as-is" must no longer appear in user cancellation notifications.
    expect(text).not.toContain("resumable as-is");
  });

  it("Model TaskStop (initiator model) → \"stopped by you\"; stop without initiator remains neutrally worded", async () => {
    const stoppedByModel = makeRuntime("dwf-track-model-stop");
    const recordedModel = recordNotifications(stoppedByModel.runtime);
    await stoppedByModel.runtime.trackResumedDynamicWorkflowRun({ runId: "dwfrun-1" });
    await stoppedByModel.runtime.stopBackgroundTask("dwfrun-1", { initiator: "model" });
    // The snapshot does not have stopReason (old port): the registry's stopInitiator is still a secret.
    stoppedByModel.terminal.resolve({
      runId: "dwfrun-1",
      taskId: "dwfrun-1",
      startedAt: new Date(),
      status: "cancelled",
    });
    await vi.waitFor(() => {
      expect(recordedModel).toHaveLength(1);
    });
    expect(recordedModel[0]).toContain("was stopped by you (TaskStop).");
    expect(recordedModel[0]).toContain("<stop-reason>model</stop-reason>");
    // The run that is stopped to modify the script must be revised on the spot (amend-resume postscript 2026-09-14). This must be said in the first sentence of the guide.
    expect(recordedModel[0]).toContain("If you stopped it to fix the script");
    expect(recordedModel[0]).not.toContain("resumable as-is");

    const neutral = makeRuntime("dwf-track-neutral-stop");
    const recordedNeutral = recordNotifications(neutral.runtime);
    await neutral.runtime.trackResumedDynamicWorkflowRun({ runId: "dwfrun-1" });
    neutral.terminal.resolve({
      runId: "dwfrun-1",
      taskId: "dwfrun-1",
      startedAt: new Date(),
      status: "cancelled",
    });
    await vi.waitFor(() => {
      expect(recordedNeutral).toHaveLength(1);
    });
    expect(recordedNeutral[0]).toContain("was stopped.");
    expect(recordedNeutral[0]).not.toContain("<stop-reason>");
  });

  it("Heavy arm (resume new life) reset stopInitiator: Who stopped in the last round has nothing to do with new life", async () => {
    const { runtime, terminal } = makeRuntime("dwf-track-rearm-initiator");
    recordNotifications(runtime);
    const registry = (runtime as unknown as { runtimeTaskRegistry: InMemoryRuntimeTaskRegistry })
      .runtimeTaskRegistry;
    await runtime.trackResumedDynamicWorkflowRun({ runId: "dwfrun-1", toolCallId: "call-origin" });
    await runtime.cancelBackgroundTask("dwfrun-1");
    expect(registry.get("dwfrun-1")?.stopInitiator).toBe("user");
    terminal.resolve({
      runId: "dwfrun-1",
      taskId: "dwfrun-1",
      startedAt: new Date(),
      status: "cancelled",
    });
    await vi.waitFor(() => {
      expect(registry.get("dwfrun-1")?.status).toBe("killed");
    });

    await runtime.trackResumedDynamicWorkflowRun({ runId: "dwfrun-1", toolCallId: "call-origin" });
    expect(registry.get("dwfrun-1")?.status).toBe("running");
    expect(registry.get("dwfrun-1")?.stopInitiator).toBeUndefined();
  });
});
