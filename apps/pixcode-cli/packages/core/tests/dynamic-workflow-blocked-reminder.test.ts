// ============================================================
// Reminder that "run still needs to be decided, and the main agent is idle": copywriting, load and runtime wiring
// (docs/dynamic-workflow/transcript-and-notifications.md "Reminding an idle main agent")
// ============================================================
// The clock rules are in workflow-blocked-reminder-clock.test.ts; three more things are nailed here:
//   1. The `<workflow-blocked>` text read by the model (verbatim next step, twice closing sentence, truncated honesty);
//   2. Runtime host: Get the running run from the task registry, get the open set from the port snapshot, cast the `workflowBlocked` payload and use the existing background notification entry;
//   3. Four wiring points: queue drain = idle edge, command start = busy, user prompt/steer = new pair, open set event = new pair for this run.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createSessionId,
  type BackgroundResultOriginMeta,
  type DynamicWorkflowRunPort,
  type DynamicWorkflowRunSnapshot,
} from "@pixcode/contracts";
import { AgentRuntime } from "../src/index.js";
import { createRuntimeCommandQueue } from "../src/runtime/command-queue.js";
import type { RuntimeCommand, RuntimeCommandId } from "../src/runtime/command-queue.js";
import type { AgentRuntimeInternal } from "../src/runtime/internal.js";
import { drainRuntimeCommandQueue } from "../src/runtime/methods/runtime-command-queue.js";
import { steerTurn } from "../src/runtime/methods/steering.js";
import { InMemoryRuntimeTaskRegistry } from "../src/runtime-task/registry.js";
import {
  WORKFLOW_BLOCKED_REMINDER_DELAYS_MS,
  WorkflowBlockedReminderClock,
} from "../src/runtime-task/workflow-blocked-reminder.js";
import { formatWorkflowBlockedNotification } from "../src/runtime-task/workflow-notification-copy.js";
import { createTestSessionEventStore } from "./test-event-store.js";

const MIN = 60_000;
const [FIRST, SECOND] = WORKFLOW_BLOCKED_REMINDER_DELAYS_MS;

describe("formatWorkflowBlockedNotification", () => {
  const base = {
    runLabel: "nightly audit",
    runId: "dwfrun-1",
    now: 20 * MIN,
    questions: [
      {
        qid: "dwfq-aaaa-1",
        actor: "actor#1@2",
        actorName: "reviewer",
        question: "Is the pass line 96 or 95?",
        context: "Six rounds have already been tried.",
        askedAt: 3 * MIN,
      },
    ],
    holes: [
      {
        siteId: "hole#21b40fca",
        ordinal: 1,
        name: "Repair plan",
        type: "Plan",
        state: "waiting" as const,
        since: 5 * MIN,
        line: 42,
      },
    ],
    draftPath: "/Users/dev/proj/.pixcode/workflow-drafts/audit.dwf.ts",
  };

  it("Time 1: The block is the run, the number of times and each open decision; the prose gives the next step verbatim and says there is one more time", () => {
    const text = formatWorkflowBlockedNotification({ ...base, ordinal: 1, total: 2 });
    expect(text).toContain("[SYSTEM NOTIFICATION - NOT USER INPUT]");
    expect(text).toContain("<workflow-blocked>");
    expect(text).toContain("<run-id>dwfrun-1</run-id>");
    expect(text).toContain("<run>nightly audit</run>");
    expect(text).toContain("<reminder>1 of 2</reminder>");
    expect(text).toContain('<open-questions count="1" shown="1">');
    expect(text).toContain('<question id="dwfq-aaaa-1" subagent="reviewer" waited-ms="1020000">');
    expect(text).toContain("<text>Is the pass line 96 or 95?</text>");
    expect(text).toContain("<context>Six rounds have already been tried.</context>");
    expect(text).toContain('<open-holes count="1" shown="1">');
    expect(text).toContain(
      '<hole id="hole#21b40fca" name="Repair plan" type="Plan" line="42" waited-ms="900000"/>',
    );
    expect(text).toContain("<draft>/Users/dev/proj/.pixcode/workflow-drafts/audit.dwf.ts</draft>");
    // The longest decision took 17 minutes.
    expect(text).toContain(
      "Workflow run nightly audit (dwfrun-1) is still waiting on you: 1 question and 1 hole are open, the oldest for 17 minutes, and you have not acted on them since your last turn ended.",
    );
    expect(text).toContain(
      "call ResolveWorkflowQuestion with its id as question_id and your answer",
    );
    expect(text).toContain('call FillWorkflowHole with run_id="dwfrun-1" and its id as hole_id');
    expect(text).toContain("read the draft at /Users/dev/proj/.pixcode/workflow-drafts/audit.dwf.ts");
    expect(text).toContain(
      "If a decision needs the user, tell the user exactly what you need from them and end your turn; do not guess an answer to make the reminders stop.",
    );
    expect(text).toContain("One more reminder follows if nothing changes.");
    expect(text).toContain("nothing times out on their behalf");
  });

  it("Time 2: Saying this is the last time and what will start again", () => {
    const text = formatWorkflowBlockedNotification({ ...base, ordinal: 2, total: 2 });
    expect(text).toContain("<reminder>2 of 2</reminder>");
    expect(text).toContain(
      "This is the last reminder: nothing further is sent until the user writes or this run's open decisions change.",
    );
    expect(text).not.toContain("One more reminder follows");
  });

  it("Only questions/only blank spaces: another section is absent for the whole quarter, and the next step will only talk about the one who is present.", () => {
    const onlyQuestions = formatWorkflowBlockedNotification({
      ...base,
      holes: [],
      ordinal: 1,
      total: 2,
    });
    expect(onlyQuestions).not.toContain("<open-holes");
    expect(onlyQuestions).not.toContain("FillWorkflowHole");
    expect(onlyQuestions).toContain("1 question is open, for 17 minutes");

    const onlyHoles = formatWorkflowBlockedNotification({
      ...base,
      questions: [],
      ordinal: 1,
      total: 2,
    });
    expect(onlyHoles).not.toContain("<open-questions");
    expect(onlyHoles).not.toContain("ResolveWorkflowQuestion");
    expect(onlyHoles).toContain("1 hole is open, for 15 minutes");
  });

  it("No draft path: let the model use GetWorkflowRun to get the blank context", () => {
    const text = formatWorkflowBlockedNotification({
      ...base,
      draftPath: undefined,
      ordinal: 1,
      total: 2,
    });
    expect(text).not.toContain("<draft>");
    expect(text).toContain('read the run\'s script with GetWorkflowRun (run_id="dwfrun-1")');
  });

  it("Anonymous subagents are quoted with structure; marker characters are escaped", () => {
    const text = formatWorkflowBlockedNotification({
      ...base,
      runLabel: "a <b> & c",
      questions: [{ qid: "q-1", actor: "actor#3@1", question: 'x < y && "z"', askedAt: 0 }],
      holes: [],
      ordinal: 1,
      total: 2,
    });
    expect(text).toContain("<run>a &lt;b&gt; &amp; c</run>");
    expect(text).toContain('subagent="actor#3@1"');
    expect(text).toContain("<text>x &lt; y &amp;&amp; &quot;z&quot;</text>");
  });

  it("Truncate honesty: list up to 8 questions with 8 blank spaces, and count the true number; long text is truncated to 2000 characters", () => {
    const questions = Array.from({ length: 11 }, (_, index) => ({
      qid: `q-${index}`,
      actor: "actor#1@1",
      question: index === 0 ? "L".repeat(5_000) : `question ${index}`,
      askedAt: 0,
    }));
    const holes = Array.from({ length: 9 }, (_, index) => ({
      siteId: `hole#${index}`,
      ordinal: 1,
      name: `blank ${index}`,
      type: "T",
      state: "waiting" as const,
      since: 0,
    }));
    const text = formatWorkflowBlockedNotification({
      ...base,
      questions,
      holes,
      ordinal: 1,
      total: 2,
    });
    expect(text).toContain('<open-questions count="11" shown="8">');
    expect(text).toContain('<open-holes count="9" shown="8">');
    expect(text).not.toContain('id="q-8"');
    expect(text).not.toContain('id="hole#8"');
    expect(text).toContain(`<text>${"L".repeat(1_999)}…</text>`);
    expect(text).toContain("11 questions and 9 holes are open");
    expect(text).toContain("GetWorkflowRun lists the ones not shown here");
  });
});

// ————————————————————————————————————————————————
// runtime host
// ————————————————————————————————————————————————

interface Captured {
  text: string;
  taskId?: string;
  originMeta?: BackgroundResultOriginMeta;
}

function makeRuntime(
  name: string,
  snapshots: Map<string, Partial<DynamicWorkflowRunSnapshot> | Error>,
): {
  runtime: AgentRuntime;
  internal: AgentRuntimeInternal;
  registry: InMemoryRuntimeTaskRegistry;
  captured: Captured[];
  getTask: ReturnType<typeof vi.fn>;
} {
  const registry = new InMemoryRuntimeTaskRegistry();
  const getTask = vi.fn(async (runId: string) => {
    const snapshot = snapshots.get(runId);
    if (snapshot instanceof Error) throw snapshot;
    return snapshot as DynamicWorkflowRunSnapshot | undefined;
  });
  const runtime = new AgentRuntime(
    createSessionId(name),
    { agentName: "dwf-blocked-test", workingDirectory: "/tmp/pixcode-dwf-blocked" },
    {
      dynamicWorkflowRunPort: { getTask } as unknown as DynamicWorkflowRunPort,
      eventStore: createTestSessionEventStore(),
      modelAdapter: {} as never,
      runtimeTaskRegistry: registry,
    },
  );
  const captured: Captured[] = [];
  (
    runtime as unknown as { enqueueBackgroundTaskNotification: (n: Captured) => void }
  ).enqueueBackgroundTaskNotification = (notification) => {
    captured.push(notification);
  };
  return {
    captured,
    getTask,
    internal: runtime as unknown as AgentRuntimeInternal,
    registry,
    runtime,
  };
}

function registerRun(
  registry: InMemoryRuntimeTaskRegistry,
  runId: string,
  overrides: Record<string, unknown> = {},
): void {
  registry.register({
    agentId: runId,
    agentType: "local_dynamic_workflow",
    description: `run ${runId}`,
    isBackgrounded: true,
    startedAt: new Date(0),
    status: "running",
    taskId: runId,
    taskType: "local_dynamic_workflow",
    type: "local_dynamic_workflow",
    ...overrides,
  } as never);
}

const openSnapshot: Partial<DynamicWorkflowRunSnapshot> = {
  pendingQuestions: [
    { qid: "dwfq-1", actor: "actor#1@1", actorName: "poet", question: "Continue?", askedAt: 0 },
    { qid: "dwfq-2", actor: "actor#2@1", question: "Which branch should we use?", askedAt: 4 * MIN },
  ],
  holes: [
    {
      siteId: "hole#aa",
      ordinal: 1,
      name: "Next step",
      type: "Plan",
      state: "waiting",
      since: 2 * MIN,
    },
    { siteId: "hole#bb", ordinal: 1, name: "Filled", type: "Plan", state: "filled", filledAt: MIN },
  ],
  scriptPath: "/Users/dev/proj/.pixcode/workflow-drafts/x.dwf.ts",
};

describe("Reminder clock on runtime", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("Idle for 15 minutes: a blocked notification, payload is count and longest wait, taskId lets it inherit run's branch code", async () => {
    const { runtime, internal, registry, captured } = makeRuntime(
      "dwf-blocked-first",
      new Map([["dwfrun-a", openSnapshot]]),
    );
    registerRun(registry, "dwfrun-a");
    await internal.drainRuntimeCommandQueue();

    await vi.advanceTimersByTimeAsync(FIRST - 1);
    expect(captured).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);

    expect(captured).toHaveLength(1);
    expect(captured[0]?.taskId).toBe("dwfrun-a");
    expect(captured[0]?.originMeta).toEqual({
      backgroundSource: "workflow",
      title: "run dwfrun-a",
      workId: "dwfrun-a",
      // Filled blank spaces are not considered open; the longest question is the question with askedAt = 0. The load is on its own key and does not enter
      // Closed set of `workflowNotification`: If the closed set has one more kind, old clients will reject the entire frame.
      workflowBlocked: { questions: 2, holes: 1, sinceMs: FIRST },
    });
    const text = captured[0]?.text ?? "";
    expect(text).toContain("<reminder>1 of 2</reminder>");
    expect(text).toContain('<question id="dwfq-1" subagent="poet"');
    expect(text).toContain('<question id="dwfq-2" subagent="actor#2@1"');
    expect(text).toContain('<hole id="hole#aa"');
    expect(text).not.toContain("hole#bb");
    expect(text).toContain("<draft>/Users/dev/proj/.pixcode/workflow-drafts/x.dwf.ts</draft>");
    runtime.beginShutdown();
  });

  it("No open decision: Snapshot read, but not posted", async () => {
    const { runtime, internal, registry, captured, getTask } = makeRuntime(
      "dwf-blocked-none",
      new Map([
        [
          "dwfrun-a",
          { holes: [{ siteId: "h", ordinal: 1, name: "n", type: "T", state: "filled" }] },
        ],
      ]),
    );
    registerRun(registry, "dwfrun-a");
    await internal.drainRuntimeCommandQueue();
    await vi.advanceTimersByTimeAsync(FIRST);
    expect(getTask).toHaveBeenCalledWith("dwfrun-a");
    expect(captured).toEqual([]);
    runtime.beginShutdown();
  });

  it("Only look at the workflow run on the fly: settled tasks, other task types, and branches that have been rewinded are not counted.", async () => {
    const { runtime, internal, registry, captured, getTask } = makeRuntime(
      "dwf-blocked-live",
      new Map([
        ["dwfrun-done", openSnapshot],
        ["bash-1", openSnapshot],
        ["dwfrun-stale", openSnapshot],
      ]),
    );
    registerRun(registry, "dwfrun-done", { status: "completed" });
    registerRun(registry, "bash-1", { type: "local_bash", taskType: "local_bash" });
    registerRun(registry, "dwfrun-stale", { branchGeneration: 7 });
    await internal.drainRuntimeCommandQueue();
    await vi.advanceTimersByTimeAsync(SECOND + FIRST);
    expect(getTask).not.toHaveBeenCalled();
    expect(captured).toEqual([]);
    runtime.beginShutdown();
  });

  it("If the snapshot read fails, only that run will be skipped, and it will not be thrown or affect other runs.", async () => {
    const { runtime, internal, registry, captured } = makeRuntime(
      "dwf-blocked-read-error",
      new Map<string, Partial<DynamicWorkflowRunSnapshot> | Error>([
        ["dwfrun-bad", new Error("journal closed")],
        ["dwfrun-ok", openSnapshot],
      ]),
    );
    registerRun(registry, "dwfrun-bad");
    registerRun(registry, "dwfrun-ok");
    await internal.drainRuntimeCommandQueue();
    await vi.advanceTimersByTimeAsync(FIRST);
    expect(captured.map((entry) => entry.taskId)).toEqual(["dwfrun-ok"]);
    runtime.beginShutdown();
  });

  it("Open set events (raised / resolved / reached / filled) give the run a new pair; the remaining run events do not change the number of times", async () => {
    const { runtime, internal, registry, captured } = makeRuntime(
      "dwf-blocked-events",
      new Map([["dwfrun-a", openSnapshot]]),
    );
    registerRun(registry, "dwfrun-a");
    const spend = (): void => {
      // The round each reminder evokes: Busy → Busy.
      internal.workflowBlockedReminder?.sessionBusy();
      internal.workflowBlockedReminder?.sessionIdle();
    };
    await internal.drainRuntimeCommandQueue();
    await vi.advanceTimersByTimeAsync(FIRST);
    spend();
    await vi.advanceTimersByTimeAsync(SECOND);
    spend();
    const blocked = (): number =>
      captured.filter((entry) => entry.originMeta?.workflowBlocked !== undefined).length;
    expect(blocked()).toBe(2);

    // Events not related to the opening episode: No new pairs are given.
    await runtime.recordDynamicWorkflowRunProgress({
      runId: "dwfrun-a",
      sequence: 20,
      eventType: "node-dispatched",
      payload: { instance: { siteId: "ask#1", ordinal: 1 } },
    });
    await vi.advanceTimersByTimeAsync(SECOND + FIRST);
    expect(blocked()).toBe(2);

    for (const [sequence, eventType] of [
      [21, "escalation-resolved"],
      [22, "hole-filled"],
      [23, "escalation-raised"],
      [24, "hole-reached"],
    ] as const) {
      // The notification of the event itself (raised/reached, where the payload is incomplete will be skipped) is not counted; it only depends on whether it gives a new pair.
      await runtime.recordDynamicWorkflowRunProgress({
        runId: "dwfrun-a",
        sequence,
        eventType,
        payload: {},
      });
      const before = blocked();
      await vi.advanceTimersByTimeAsync(FIRST);
      expect(blocked(), eventType).toBe(before + 1);
      spend();
      await vi.advanceTimersByTimeAsync(SECOND);
      spend();
      expect(blocked(), eventType).toBe(before + 2);
    }
    runtime.beginShutdown();
  });

  it("beginShutdown stop clock: no more rounds will be evoked after closing the session", async () => {
    const { runtime, internal, registry, captured } = makeRuntime(
      "dwf-blocked-shutdown",
      new Map([["dwfrun-a", openSnapshot]]),
    );
    registerRun(registry, "dwfrun-a");
    await internal.drainRuntimeCommandQueue();
    runtime.beginShutdown();
    await vi.advanceTimersByTimeAsync(SECOND + FIRST);
    expect(captured).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });
});

// ————————————————————————————————————————————————
// Connection points on queues and steers (busy/busy/user talking)
// ————————————————————————————————————————————————

function fakeClock(): {
  clock: WorkflowBlockedReminderClock;
  calls: string[];
} {
  const calls: string[] = [];
  const clock = {
    openSetChanged: (runId: string) => calls.push(`changed:${runId}`),
    sessionBusy: () => calls.push("busy"),
    sessionIdle: () => calls.push("idle"),
    stop: () => calls.push("stop"),
    userSpoke: () => calls.push("user"),
  } as unknown as WorkflowBlockedReminderClock;
  return { calls, clock };
}

function queueRuntime(clock: WorkflowBlockedReminderClock): AgentRuntimeInternal {
  return {
    activeForegroundExecution: undefined,
    activeTurn: undefined,
    activeTurnStartReservation: undefined,
    executeTurnCommand: vi.fn().mockResolvedValue({}),
    foregroundPromotionLease: undefined,
    runtimeCommandDrainActive: false,
    runtimeCommandQueue: createRuntimeCommandQueue(),
    workflowBlockedReminder: clock,
  } as unknown as AgentRuntimeInternal;
}

function prompt(id: string, options?: Record<string, unknown>): RuntimeCommand {
  return {
    createdAt: new Date(0),
    id: id as RuntimeCommandId,
    input: id,
    mode: "prompt",
    ...(options ? { options } : {}),
    priority: "next",
    reject: () => {},
    resolve: () => {},
    traceContext: { sessionId: "sess_blocked_queue", spanId: `span_${id}`, traceId: "trace" },
  } as RuntimeCommand;
}

describe("Wiring on the command queue", () => {
  it("User prompt: busy + user speaks, idle after emptying", async () => {
    const { clock, calls } = fakeClock();
    const runtime = queueRuntime(clock);
    runtime.runtimeCommandQueue.enqueue(prompt("hello"));
    await drainRuntimeCommandQueue.call(runtime);
    expect(calls).toEqual(["busy", "user", "idle"]);
  });

  it("Prompts with synthesized sources are not user utterances", async () => {
    const { clock, calls } = fakeClock();
    const runtime = queueRuntime(clock);
    runtime.runtimeCommandQueue.enqueue(prompt("synthetic", { inputSource: "todo_reminder" }));
    await drainRuntimeCommandQueue.call(runtime);
    expect(calls).toEqual(["busy", "idle"]);
  });

  it("Even if the queue is empty once, it will be reported as idle (the clock will remove duplicates by itself), but it will not be reported when the promotion lease is held.", async () => {
    const { clock, calls } = fakeClock();
    const runtime = queueRuntime(clock);
    await drainRuntimeCommandQueue.call(runtime);
    expect(calls).toEqual(["idle"]);

    calls.length = 0;
    runtime.foregroundPromotionLease = { leaseId: "l", promotedInputId: "p" };
    runtime.runtimeCommandQueue.enqueue(prompt("waiting-behind-lease"));
    await drainRuntimeCommandQueue.call(runtime);
    expect(calls).toEqual([]);
  });

  it("Two commands in a row: each will report busy at the beginning, and only report idle once after all the commands are drained.", async () => {
    const { clock, calls } = fakeClock();
    const runtime = queueRuntime(clock);
    runtime.runtimeCommandQueue.enqueue(prompt("one"));
    runtime.runtimeCommandQueue.enqueue(prompt("two", { inputSource: "goal-continuation" }));
    await drainRuntimeCommandQueue.call(runtime);
    expect(calls).toEqual(["busy", "user", "busy", "idle"]);
  });
});

describe("Wiring on the steer", () => {
  function steerRuntime(clock: WorkflowBlockedReminderClock): AgentRuntimeInternal {
    return {
      activeTurn: {
        kind: "regular",
        pendingInputs: [],
        steerable: true,
        traceContext: { sessionId: "sess_blocked_steer", spanId: "span", traceId: "trace" },
        turnId: "turn_1",
      },
      appendEvent: vi.fn().mockResolvedValue(undefined),
      createPendingInputId: () => "pending_1",
      sessionId: createSessionId("sess_blocked_steer"),
      workflowBlockedReminder: clock,
    } as unknown as AgentRuntimeInternal;
  }

  it("The user steers into the running round: counting the user's words", async () => {
    const { clock, calls } = fakeClock();
    const result = await steerTurn.call(steerRuntime(clock), {
      input: "answer that question first",
      inputPresentation: "user_steer",
    });
    expect(result.kind).toBe("queued");
    expect(calls).toEqual(["user"]);
  });

  it("Coordinator / mailbox / tool follow-up steer is not a user statement", async () => {
    const { clock, calls } = fakeClock();
    const runtime = steerRuntime(clock);
    await steerTurn.call(runtime, {
      input: "from coordinator",
      inputPresentation: "coordinator_steer",
    });
    await steerTurn.call(runtime, { delivery: "guide", input: "mailbox" });
    expect(calls).toEqual([]);
  });
});
