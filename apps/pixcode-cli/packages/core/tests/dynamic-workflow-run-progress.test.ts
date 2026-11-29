// **out-of-turn append** of dwf run progress: the parent session may be running a
// Round, or completely idle, both must land. See docs/dynamic-workflow/presentation.md "The run state the pane draws".
//
// Why do we need a public method on the runtime: BackgroundTask* is internal to the core
// (deps.emitEvent of tool executor → runtime.appendEvent), while the event source of dwf is in bootstrap
// In run service, AgentRuntimeInternal cannot be obtained at that layer. The existing isomorphic precedent is recordTargetChanged
// (Bootstrap's session-facade adds TargetChanged in a round like this).
import { describe, expect, it, vi } from "vitest";
import {
  SessionEventType,
  createSessionId,
  createToolCallId,
  type SessionEvent,
} from "@pixcode/contracts";
import { AgentRuntime } from "../src/index.js";
import { createTestSessionEventStore } from "./test-event-store.js";

function makeRuntime(name: string): { runtime: AgentRuntime; events: SessionEvent[] } {
  const runtime = new AgentRuntime(
    createSessionId(name),
    { agentName: "dwf-progress-test", workingDirectory: "/tmp/pixcode-dwf-progress" },
    { eventStore: createTestSessionEventStore(), modelAdapter: {} as never },
  );
  const events: SessionEvent[] = [];
  runtime.subscribeEvents({ onSessionEvent: (event) => events.push(event) });
  return { runtime, events };
}

const progress = {
  runId: "dwfrun-1",
  sequence: 3,
  eventType: "node-dispatched",
  payload: { instance: { siteId: "ask#1", ordinal: 1 } },
};

describe("recordDynamicWorkflowRunProgress", () => {
  it("It can also be added when the session is idle (the run event does not wait for rounds)", async () => {
    const { runtime, events } = makeRuntime("dwf-progress-idle");
    expect(runtime.getActiveTurnInfo()).toBeUndefined();

    await runtime.recordDynamicWorkflowRunProgress(progress);

    const appended = events.filter(
      (event) => event.type === SessionEventType.DynamicWorkflowRunProgress,
    );
    expect(appended).toHaveLength(1);
    expect(appended[0]?.payload).toEqual(progress);
    // Events added during the idle period do not pretend to be any round: turnId must be empty, otherwise cold recovery will tuck it into the tail of the previous round.
    expect(appended[0]?.turnId).toBeUndefined();
  });

  it("The event is released after the event store adds the number (live and replay share the same set of sequence facts)", async () => {
    const { runtime, events } = makeRuntime("dwf-progress-seq");
    await runtime.recordDynamicWorkflowRunProgress(progress);
    await runtime.recordDynamicWorkflowRunProgress({ ...progress, sequence: 4 });

    const appended = events.filter(
      (event) => event.type === SessionEventType.DynamicWorkflowRunProgress,
    );
    expect(appended.map((event) => event.sequenceNumber)).toEqual([1, 2]);
    // The sequence in the payload is a **journal** sequence, which is two different rulers from the sequenceNumber of the session event.
    expect(appended.map((event) => (event.payload as typeof progress).sequence)).toEqual([3, 4]);
  });

  it("toolCallId transparent transmission (tool card → associated key of details page)", async () => {
    const { runtime, events } = makeRuntime("dwf-progress-toolcall");
    const toolCallId = createToolCallId("create-workflow-call");
    await runtime.recordDynamicWorkflowRunProgress({ ...progress, toolCallId });

    const appended = events.find(
      (event) => event.type === SessionEventType.DynamicWorkflowRunProgress,
    );
    expect((appended?.payload as { toolCallId?: string }).toolCallId).toBe(toolCallId);
  });
});

// ————————————————————————————————————————————————
// Upgrade notification in run (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "How progress and completion reach the app and the main agent").
//
// This is the **only** signal that the main agent will actively receive "someone is waiting for you": the actor is parked on its own escalate call.
// No timeout will cover it. So three things are nailed: exactly one notification, carrying the qid with the verbatim next step,
// escalation-resolved will not send the second one (the answering party is the main agent itself, and the receipt is already the result of that tool call).
// ————————————————————————————————————————————————

interface CapturedEscalationMeta {
  kind: "escalation";
  qid: string;
  actor: string;
  question: string;
  context?: string;
  askedAt?: number;
}

interface CapturedNotification {
  text: string;
  taskId?: string;
  originMeta?: {
    backgroundSource?: string;
    title?: string;
    workId?: string;
    workflowNotification?: CapturedEscalationMeta;
  };
}

/** The notification is generated on the runtime (enqueueBackgroundTaskNotification is a prototype method) and can be intercepted by the instance stub. */
function captureNotifications(runtime: AgentRuntime): CapturedNotification[] {
  const captured: CapturedNotification[] = [];
  (runtime as unknown as { enqueueBackgroundTaskNotification: (n: CapturedNotification) => void })
    .enqueueBackgroundTaskNotification = (notification) => {
    captured.push(notification);
  };
  return captured;
}

const raised = {
  runId: "dwfrun-esc",
  sequence: 7,
  eventType: "escalation-raised",
  payload: {
    qid: "dwfq-esc12345-1",
    actor: { siteId: "actor#1", ordinal: 2 },
    actorName: "implementer",
    question: "The score cap is 95 and the pass line is 96, so this gate can never pass.",
    context: "Six rounds have been tried, with a maximum of 95.",
  },
};

describe("escalation-raised → notify in run", () => {
  it("Exactly one notification containing the qid, question, context and verbatim next step", async () => {
    const { runtime } = makeRuntime("dwf-progress-escalation");
    const captured = captureNotifications(runtime);

    await runtime.recordDynamicWorkflowRunProgress(raised);

    expect(captured).toHaveLength(1);
    const text = captured[0]?.text ?? "";
    expect(text).toContain("dwfq-esc12345-1");
    expect(text).toContain("The score cap is 95 and the pass line is 96, so this gate can never pass.");
    expect(text).toContain("Six rounds have been tried, with a maximum of 95.");
    // Verbatim next step: After reading this notification, the model should know which tool to adjust and what to transfer.
    expect(text).toContain('ResolveWorkflowQuestion with question_id="dwfq-esc12345-1"');
    // run without stopping: Without this sentence, the model will think that the entire workflow is waiting for it, and thus put down everything at hand.
    expect(text).toContain("The run is still running");
    // Notify the query details after discarding (pendingQuestions of GetWorkflowRun).
    expect(text).toContain("GetWorkflowRun");
    // Synthetic user messages must not be misinterpreted as user utterances.
    expect(text).toContain("[SYSTEM NOTIFICATION - NOT USER INPUT]");
  });

  it("actorName uses the person's name when present; anonymous actors fall into the structured ref site@ordinal", async () => {
    const { runtime } = makeRuntime("dwf-progress-escalation-actor");
    const captured = captureNotifications(runtime);

    await runtime.recordDynamicWorkflowRunProgress(raised);
    await runtime.recordDynamicWorkflowRunProgress({
      ...raised,
      sequence: 8,
      payload: { ...raised.payload, actorName: undefined, qid: "dwfq-esc12345-2" },
    });

    expect(captured[0]?.text).toContain("implementer");
    // The engine deliberately does not synthesize the bottom tag (anonymous actor is absent actorName), and renders the bottom tag on the read side.
    expect(captured[1]?.text).toContain("actor#1@2");
  });

  it("The display name goes to the description of the registry, and falls back to runId when absent.", async () => {
    const { runtime } = makeRuntime("dwf-progress-escalation-label");
    const captured = captureNotifications(runtime);

    // There is no such run in the registry (not registered yet/has exited) → the display name falls back to runId, never leave it blank.
    await runtime.recordDynamicWorkflowRunProgress(raised);
    expect(captured[0]?.text).toContain("dwfrun-esc");
    expect(captured[0]?.originMeta).toEqual({
      backgroundSource: "workflow",
      title: "dwfrun-esc",
      // workId ≡ runId: the same display anchor as the final notification of the run.
      workId: "dwfrun-esc",
      // The manifest payload (escalation decision branch) goes through the entire pipeline with originMeta.
      workflowNotification: {
        kind: "escalation",
        qid: "dwfq-esc12345-1",
        actor: "implementer",
        question: "The score cap is 95 and the pass line is 96, so this gate can never pass.",
        context: "Six rounds have been tried, with a maximum of 95.",
      },
    });
    expect(captured[0]?.taskId).toBe("dwfrun-esc");
  });

  it("Manifest payload: qid/actor/question/context/askedAt has the same origin. If askedAt is missing, the field is absent.", async () => {
    const { runtime } = makeRuntime("dwf-progress-escalation-manifest");
    const captured = captureNotifications(runtime);

    // askedAt is present: read directly into the payload as a number (stringField cannot read numbers).
    await runtime.recordDynamicWorkflowRunProgress({
      ...raised,
      payload: { ...raised.payload, askedAt: 1_725_000_000_000 },
    });
    // askedAt Absence: Integer field is absent, not set to 0.
    await runtime.recordDynamicWorkflowRunProgress({
      ...raised,
      sequence: 8,
      payload: { ...raised.payload, qid: "dwfq-esc12345-9" },
    });

    expect(captured[0]?.originMeta?.workflowNotification).toEqual({
      kind: "escalation",
      qid: "dwfq-esc12345-1",
      actor: "implementer",
      question: "The score cap is 95 and the pass line is 96, so this gate can never pass.",
      context: "Six rounds have been tried, with a maximum of 95.",
      askedAt: 1_725_000_000_000,
    });
    expect(captured[1]?.originMeta?.workflowNotification?.askedAt).toBeUndefined();
    expect(captured[1]?.originMeta?.workflowNotification?.qid).toBe("dwfq-esc12345-9");
  });

  it("The payload actor of the anonymous actor falls into the structured ref site@ordinal (the same hidden chain as the notification text)", async () => {
    const { runtime } = makeRuntime("dwf-progress-escalation-manifest-anon");
    const captured = captureNotifications(runtime);

    await runtime.recordDynamicWorkflowRunProgress({
      ...raised,
      payload: { ...raised.payload, actorName: undefined },
    });
    expect(captured[0]?.originMeta?.workflowNotification?.actor).toBe("actor#1@2");
  });

  it("Out-of-bounds question/context is truncated to ≤4000 on the transmitting side (shared schema is in the same bounds)", async () => {
    const { runtime } = makeRuntime("dwf-progress-escalation-manifest-cap");
    const captured = captureNotifications(runtime);

    const longQuestion = "q".repeat(5_000);
    const longContext = "c".repeat(5_000);
    await runtime.recordDynamicWorkflowRunProgress({
      ...raised,
      payload: { ...raised.payload, question: longQuestion, context: longContext },
    });
    const meta = captured[0]?.originMeta?.workflowNotification;
    expect(meta?.question.length).toBe(4_000);
    expect(meta?.context?.length).toBe(4_000);
  });

  it("escalation-resolved does not generate notification (the main agent is the respondent, and the receipt is already in the tool result)", async () => {
    const { runtime, events } = makeRuntime("dwf-progress-escalation-resolved");
    const captured = captureNotifications(runtime);

    await runtime.recordDynamicWorkflowRunProgress({
      runId: "dwfrun-esc",
      sequence: 9,
      eventType: "escalation-resolved",
      payload: { qid: "dwfq-esc12345-1", answer: "pass at 95." },
    });

    expect(captured).toHaveLength(0);
    // The event itself is logged as usual (the GUI's event log renders it) - not sending notifications and not recording events are two different things.
    expect(
      events.filter((event) => event.type === SessionEventType.DynamicWorkflowRunProgress),
    ).toHaveLength(1);
  });

  it("Other run events do not generate notifications", async () => {
    const { runtime } = makeRuntime("dwf-progress-escalation-other");
    const captured = captureNotifications(runtime);
    await runtime.recordDynamicWorkflowRunProgress(progress);
    expect(captured).toHaveLength(0);
  });

  it("The notification is skipped when the payload lacks qid or question, but the event is dropped as usual.", async () => {
    const { runtime, events } = makeRuntime("dwf-progress-escalation-malformed");
    const captured = captureNotifications(runtime);
    const logged = vi.fn();
    (runtime as unknown as { logger?: unknown }).logger = {
      debug: vi.fn(),
      info: vi.fn(),
      error: vi.fn(),
      warn: logged,
    };

    await runtime.recordDynamicWorkflowRunProgress({
      ...raised,
      payload: { actor: { siteId: "actor#1", ordinal: 1 } },
    });

    // The progress surface is an observation surface: if the load shape is wrong, notifications will be skipped and traces will be left, and a running run will never be interrupted.
    expect(captured).toHaveLength(0);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(
      events.filter((event) => event.type === SessionEventType.DynamicWorkflowRunProgress),
    ).toHaveLength(1);
  });
});

// ————————————————————————————————————————————————
// Run-level stalling (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Terminal states"): `run-stalled` → a notification in run.
// ————————————————————————————————————————————————

const stalled = {
  runId: "dwfrun-stall",
  sequence: 11,
  eventType: "run-stalled",
  payload: { sinceMs: 1_200_000, reason: "rate_limited", cap: 2 },
};

describe("run-stalled → run notification", () => {
  it("Exactly one notification: the run is still running, the model does not need to do anything, do not cancel or rebuild", async () => {
    const { runtime } = makeRuntime("dwf-progress-stall");
    const captured = captureNotifications(runtime);

    await runtime.recordDynamicWorkflowRunProgress(stalled);

    expect(captured).toHaveLength(1);
    const text = captured[0]?.text ?? "";
    expect(text).toContain("[SYSTEM NOTIFICATION - NOT USER INPUT]");
    expect(text).toContain("<workflow-stall>");
    expect(text).toContain("<since-ms>1200000</since-ms>");
    expect(text).toContain("<dominant-reason>rate_limited</dominant-reason>");
    expect(text).toContain("<cap>2</cap>");
    expect(text).toContain("has not completed a model request in 20 minutes");
    expect(text).toContain("rate_limited");
    expect(text).toContain("It is still running and needs nothing from you.");
    expect(text).toContain("Do not cancel or rebuild it on your own.");
    expect(captured[0]?.taskId).toBe("dwfrun-stall");
    expect(captured[0]?.originMeta).toEqual({
      backgroundSource: "workflow",
      title: "dwfrun-stall",
      workId: "dwfrun-stall",
      workflowNotification: { kind: "stall", sinceMs: 1_200_000, reason: "rate_limited", cap: 2 },
    });
  });

  it("If reason/cap is absent, the field is absent; if sinceMs has an incorrect shape, the entire field will be skipped.", async () => {
    const { runtime } = makeRuntime("dwf-progress-stall-shape");
    const captured = captureNotifications(runtime);

    await runtime.recordDynamicWorkflowRunProgress({
      ...stalled,
      payload: { sinceMs: 1_500_000 },
    });
    expect(captured).toHaveLength(1);
    expect(captured[0]?.originMeta?.workflowNotification).toEqual({
      kind: "stall",
      sinceMs: 1_500_000,
    });
    expect(captured[0]?.text).toContain("the provider keeps failing requests");
    expect(captured[0]?.text).not.toContain("<cap>");

    await runtime.recordDynamicWorkflowRunProgress({
      ...stalled,
      sequence: 12,
      payload: { sinceMs: "soon" },
    });
    expect(captured).toHaveLength(1);
  });
});

// ————————————————————————————————————————————————
// Leave blank (the `hole` payload and "What the model reads" in docs/dynamic-workflow/transcript-and-notifications.md):
// `hole-reached` → Notification in exactly one run, payload from snapshot's `holes[]` completion type / line number / before and after stages, draft path
// `scriptPath` from snapshot; `hole-filled` does not send notification (the completion party is the master agent itself, and the receipt is already in the tool result).
// ————————————————————————————————————————————————

interface CapturedHoleMeta {
  kind: "hole";
  siteId: string;
  ordinal: number;
  name: string;
  type: string;
  prompt?: string;
  draftPath?: string;
  line?: number;
  before?: string;
  after?: string;
  reachedAt?: number;
}

const reached = {
  runId: "dwfrun-hole",
  sequence: 21,
  eventType: "hole-reached",
  payload: {
    instance: { siteId: "hole#1", ordinal: 1 },
    name: "Decide groups",
    prompt: "split the 7 candidates into two groups by risk.",
    phaseName: "Collect",
  },
};

function attachHoleSnapshot(
  runtime: AgentRuntime,
  holes: unknown[] | undefined,
  scriptPath?: string,
): string[] {
  const calls: string[] = [];
  (runtime as unknown as { dynamicWorkflowRunPort: unknown }).dynamicWorkflowRunPort = {
    async getTask(runId: string) {
      calls.push(runId);
      return {
        runId,
        taskId: runId,
        status: "running",
        startedAt: new Date(0),
        ...(scriptPath === undefined ? {} : { scriptPath }),
        ...(holes === undefined ? {} : { holes }),
      };
    },
  };
  return calls;
}

describe("hole-reached → run notification", () => {
  const waiting = {
    siteId: "hole#1",
    ordinal: 1,
    name: "Decide groups",
    type: "Verdict",
    state: "waiting",
    since: 1_725_000_000_000,
    line: 12,
    before: "Collect",
    after: "Summarize",
  };

  it("Exactly a notification, payload filled from snapshot, text with verbatim next steps", async () => {
    const { runtime } = makeRuntime("dwf-progress-hole");
    const captured = captureNotifications(runtime);
    const calls = attachHoleSnapshot(
      runtime,
      [waiting],
      "/repo/.pixcode/workflow-drafts/triage.dwf.ts",
    );

    await runtime.recordDynamicWorkflowRunProgress(reached);

    expect(calls).toEqual(["dwfrun-hole"]);
    expect(captured).toHaveLength(1);
    const meta = captured[0]?.originMeta?.workflowNotification as unknown as CapturedHoleMeta;
    expect(meta).toEqual({
      kind: "hole",
      siteId: "hole#1",
      ordinal: 1,
      name: "Decide groups",
      type: "Verdict",
      prompt: "split the 7 candidates into two groups by risk.",
      draftPath: "/repo/.pixcode/workflow-drafts/triage.dwf.ts",
      line: 12,
      before: "Collect",
      after: "Summarize",
      reachedAt: 1_725_000_000_000,
    });
    expect(captured[0]?.taskId).toBe("dwfrun-hole");
    expect(captured[0]?.originMeta?.workId).toBe("dwfrun-hole");
    const text = captured[0]?.text ?? "";
    expect(text).toContain("[SYSTEM NOTIFICATION - NOT USER INPUT]");
    expect(text).toContain("<workflow-hole>");
    expect(text).toContain("<run-id>dwfrun-hole</run-id>");
    expect(text).toContain("<hole-id>hole#1</hole-id>");
    expect(text).toContain("<name>Decide groups</name>");
    expect(text).toContain("<type>Verdict</type>");
    expect(text).toContain("<prompt>split the 7 candidates into two groups by risk.</prompt>");
    expect(text).toContain("<draft>/repo/.pixcode/workflow-drafts/triage.dwf.ts</draft>");
    expect(text).toContain("<line>12</line>");
    expect(text).toContain("<before>Collect</before>");
    expect(text).toContain("<after>Summarize</after>");
    // Verbatim next steps: read the draft, write the function body, and call the FillWorkflowHole with hole_id.
    expect(text).toContain('FillWorkflowHole with run_id="dwfrun-hole" and hole_id="hole#1"');
    expect(text).toContain("Only this branch of the script is parked");
    expect(text).toContain("nothing times out");
    expect(text).toContain("compiled where the hole stands");
    expect(text).toContain("must return a value of type `Verdict`");
    expect(text).toContain("GetWorkflowRun");
  });

  it("Notifications will still be sent when the snapshot is absent, with only the fields specified by the payload; if the prompt exceeds the limit, it will be cut off to 4000 and end with...", async () => {
    const { runtime } = makeRuntime("dwf-progress-hole-noport");
    const captured = captureNotifications(runtime);

    await runtime.recordDynamicWorkflowRunProgress({
      ...reached,
      payload: { ...reached.payload, prompt: "q".repeat(5_000) },
    });

    expect(captured).toHaveLength(1);
    const meta = captured[0]?.originMeta?.workflowNotification as unknown as CapturedHoleMeta;
    expect(meta.type).toBe("unknown");
    expect("draftPath" in meta).toBe(false);
    expect("line" in meta).toBe(false);
    expect(meta.prompt?.length).toBe(4_000);
    expect(meta.prompt?.endsWith("…")).toBe(true);
    expect(captured[0]?.text).not.toContain("<draft>");
  });

  it("hole-filled does not generate a notification; when the payload is missing name, it will be skipped and traces will be left, and the event will be dropped into the database as usual.", async () => {
    const { runtime, events } = makeRuntime("dwf-progress-hole-filled");
    const captured = captureNotifications(runtime);
    const logged = vi.fn();
    (runtime as unknown as { logger?: unknown }).logger = {
      debug: vi.fn(),
      info: vi.fn(),
      error: vi.fn(),
      warn: logged,
    };

    await runtime.recordDynamicWorkflowRunProgress({
      runId: "dwfrun-hole",
      sequence: 22,
      eventType: "hole-filled",
      payload: { siteId: "hole#1", filledAt: 5, phaseNames: ["Collect", "Decide groups", "Summarize"] },
    });
    await runtime.recordDynamicWorkflowRunProgress({
      ...reached,
      sequence: 23,
      payload: { instance: { siteId: "hole#1", ordinal: 2 } },
    });

    expect(captured).toHaveLength(0);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(
      events.filter((event) => event.type === SessionEventType.DynamicWorkflowRunProgress),
    ).toHaveLength(2);
  });
});

// Recursive blank: The nested site id (`hole#1/hole#1`) appears verbatim in the payload and text, so that the model can copy it back to FillWorkflowHole as it is.
describe("hole-reached → nested id passed through literally", () => {
  it("Payload siteId and <hole-id> / hole_id are both nested ids. Original text", async () => {
    const { runtime } = makeRuntime("dwf-progress-hole-nested");
    const captured = captureNotifications(runtime);
    attachHoleSnapshot(runtime, [
      {
        siteId: "hole#1/hole#1",
        ordinal: 1,
        name: "Inner verdict",
        type: "Inner",
        state: "waiting",
        since: 7,
      },
    ]);
    await runtime.recordDynamicWorkflowRunProgress({
      ...reached,
      payload: { instance: { siteId: "hole#1/hole#1", ordinal: 1 }, name: "Inner verdict" },
    });
    expect(captured).toHaveLength(1);
    const meta = captured[0]?.originMeta?.workflowNotification as unknown as CapturedHoleMeta;
    expect(meta).toMatchObject({
      kind: "hole",
      siteId: "hole#1/hole#1",
      type: "Inner",
      reachedAt: 7,
    });
    const text = captured[0]?.text ?? "";
    expect(text).toContain("<hole-id>hole#1/hole#1</hole-id>");
    expect(text).toContain('hole_id="hole#1/hole#1"');
  });
});
