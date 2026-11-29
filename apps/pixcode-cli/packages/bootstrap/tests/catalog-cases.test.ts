// The complete set of Catalog derived cases - L1 golden test (M2 ending, 13-golden-test-mapping §Catalog group mapping).
// Product semantic source: docs/conversation-session-case-catalog.md; the test name carries catalog case id,
// For coverage matrix audit script reconciliation. Form: Event sequence → ProductProjection → Projection assertion.
//
// This document only accepts L1 provable surfaces (phase / queue / availability / inputRouting / marker / rows structures).
// Explicitly not in this file (register the destination to prevent silent missed testing):
//   A10/K03/K10 (latestQueryEditPreemptsActiveTurn / latestQueryEditOnly / latestAssistantRetryOnly), K06/K07 (fork/edit target row pruning), B08-B10 (queue command operation)
//     ——The wiring between row-level RowActions and command belongs to M3, and is completed with command→projection assertion when wiring;
//   D/E group - edit rewind and fork child projection require command inbox + cross-session construction, M3;
//   I/N group - config CAS consumption on the command side, M3;
//   Group J isolation - fault isolation has been covered by the conversation-topic-publisher test and the dual instances do not affect each other;
//   O/P/Q/R group - Tool UI complexity/collapse interaction/pop-ups/composer draft is the home of L3.
import { describe, expect, it } from "vitest";
import type {
  EventId,
  SessionEvent,
  SessionEventType as SessionEventTypeUnion,
  SessionId,
  TraceId,
  TurnId,
} from "@pixcode/contracts";
import { SessionEventType } from "@pixcode/contracts";
import { ProductProjection, computeInputRouting } from "../src/pixcode-protocol-v4/index.js";

// ──Event sequence constructor (a simplified version isomorphic to product-projection.test.ts)──

class EventLog {
  private seq = 0;
  readonly events: SessionEvent[] = [];

  constructor(private readonly sessionId = "session-1") {}

  push(
    type: SessionEventTypeUnion,
    payload: unknown,
    opts: { turnId?: string } = {},
  ): SessionEvent {
    this.seq += 1;
    const event: SessionEvent = {
      id: `event-${this.seq}` as EventId,
      sessionId: this.sessionId as SessionId,
      turnId: opts.turnId as TurnId | undefined,
      type,
      timestamp: new Date(1_700_000_000_000 + this.seq * 1000),
      traceId: "trace-1" as TraceId,
      sequenceNumber: this.seq,
      payload,
    };
    this.events.push(event);
    return event;
  }

  created(contextWindow = 200_000): void {
    this.push(SessionEventType.SessionCreated, { mode: "default", contextWindow });
  }

  turnStarted(turnId: string, input = "hi"): void {
    this.push(SessionEventType.TurnStarted, { turnNumber: 1, input }, { turnId });
  }

  turnComplete(turnId: string, resultType: "success" | "cancelled" = "success"): void {
    this.push(
      SessionEventType.TurnComplete,
      { response: "", tokenCount: 0, toolCallCount: 0, duration: 100, resultType },
      { turnId },
    );
  }

  steerQueued(
    turnId: string,
    pendingInputId: string,
    input: string,
    commandKind?: "sendGoalCommand" | "compact",
  ): void {
    this.push(
      SessionEventType.TurnSteerQueued,
      {
        pendingInputId,
        input,
        inputPreview: input,
        inputSize: input.length,
        ...(commandKind ? { commandKind } : {}),
        targetTurnId: turnId,
        queueLength: 0,
      },
      { turnId },
    );
  }

  compact(
    status: "started" | "retrying" | "completed" | "failed" | "interrupted",
    opts: {
      operationId?: string;
      trigger?: "manual" | "auto";
      preCompactTokenCount?: number;
      postCompactTokenCount?: number;
    } = {},
  ): void {
    const type =
      status === "started" || status === "retrying"
        ? SessionEventType.CompactStarted
        : status === "completed"
          ? SessionEventType.CompactCompleted
          : SessionEventType.CompactFailed;
    this.push(type, {
      operationId: opts.operationId ?? "op-1",
      messageId: "msg-1",
      status,
      trigger: opts.trigger ?? "manual",
      display: "separator",
      ...(opts.preCompactTokenCount !== undefined
        ? { preCompactTokenCount: opts.preCompactTokenCount }
        : {}),
      ...(opts.postCompactTokenCount !== undefined
        ? { postCompactTokenCount: opts.postCompactTokenCount }
        : {}),
    });
  }

  goalSet(objective: string, previousObjective?: string): void {
    this.push(SessionEventType.TargetChanged, {
      action: "set",
      source: "command",
      target: goalTarget(objective, "active"),
      previousTarget: previousObjective ? goalTarget(previousObjective, "active") : null,
    });
  }
}

function goalTarget(objective: string, status: string) {
  return {
    sessionID: "session-1",
    targetID: `target-${objective}`,
    objective,
    summaryTitle: null,
    status,
    tokenBudget: null,
    tokensUsed: 0,
    timeUsedSeconds: 0,
    time: { created: 0, updated: 0 },
  };
}

function project(log: EventLog): ProductProjection {
  const projection = new ProductProjection("session-1", "epoch-1");
  for (const event of log.events) projection.applyEvent(event);
  return projection;
}

function compactMarkers(projection: ProductProjection) {
  return projection
    .getSnapshot()
    .rows.window.flatMap((row) =>
      row.kind === "timelineMarker" && row.marker.type === "compact" ? [row.marker] : [],
    );
}

// ── Group A: Starting and running entries ──

describe("catalog A group: initial release and running input", () => {
  it("A01: draft enter startNow; enter running after first release", () => {
    const log = new EventLog();
    log.created();
    const draftOnly = project(log);
    expect(draftOnly.getSnapshot().control.phase).toBe("draft");
    expect(draftOnly.getSnapshot().inputRouting.mode).toBe("startNow");

    log.turnStarted("turn-1", "What is this project?");
    const running = project(log);
    expect(running.getSnapshot().control.phase).toBe("running");
    const userInput = running.getSnapshot().rows.window.find((row) => row.kind === "userInput");
    expect(userInput).toMatchObject({ text: "What is this project?" });
  });

  it("A02: Prewarming period input enqueue (derived rule; prewarming event wiring belongs to M3)", () => {
    expect(
      computeInputRouting(
        {
          phase: "prewarming",
          goalStatus: null,
          compacting: false,
          goalVerifying: false,
          queueLength: 0,
          autoDrain: true,
        },
        "queue",
      ),
    ).toEqual({ mode: "enqueue" });
  });

  it("A03/A04/A05/A06: Continuous input during running period - queue 0→1→2→3+ maintain FIFO", () => {
    const log = new EventLog();
    log.created();
    log.turnStarted("turn-1");
    const projection = project(log);
    expect(projection.getSnapshot().inputRouting.mode).toBe("enqueue");

    const texts = ["first", "second", "third", "fourth"];
    for (const [index, text] of texts.entries()) {
      const extra = new EventLog();
      extra.steerQueued("turn-1", `pi-${index + 1}`, text);
      // Feed events consecutively by the same projection (seq is ignored by the assertion side).
      projection.applyEvent({
        ...extra.events[0],
        sequenceNumber: 100 + index,
      });
      expect(projection.getSnapshot().queue.items).toHaveLength(index + 1);
    }
    expect(projection.getSnapshot().queue.items.map((item) => item.text)).toEqual(texts);
    // running + queue>0 is still an enqueue (held is derived only under completed).
    expect(projection.getSnapshot().inputRouting.mode).toBe("enqueue");
  });

  it("A08/K04/M04: Running period /compact is enqueued as a typed intent and is not executed immediately", () => {
    const log = new EventLog();
    log.created();
    log.turnStarted("turn-1");
    log.steerQueued("turn-1", "pi-compact", "/compact", "compact");
    const snapshot = project(log).getSnapshot();
    expect(snapshot.availability.compact).toEqual({ allowed: true });
    expect(snapshot.queue.items).toEqual([
      expect.objectContaining({
        queueItemId: "pi-compact",
        kind: "compact",
        text: "/compact",
      }),
    ]);
    expect(
      snapshot.rows.window.some((row) => row.kind === "userInput" && row.text === "/compact"),
    ).toBe(false);
  });

  it("A09: The running period fork is stable assistant - the parent queue/activeWork is retained, the parent timeline does not display forkCreated (S7)", () => {
    const log = new EventLog();
    log.created();
    log.turnStarted("turn-1");
    log.steerQueued("turn-1", "pi-1", "intent kept in the parent session");
    log.push(SessionEventType.SessionForked, {
      originalSessionId: "session-1",
      forkedSessionId: "session-2",
      forkPointMessageId: "msg-1",
    });
    const snapshot = project(log).getSnapshot();
    expect(snapshot.control.phase).toBe("running");
    expect(snapshot.control.activeWorks).toEqual([
      expect.objectContaining({ kind: "primaryTurn" }),
    ]);
    expect(snapshot.queue.items).toHaveLength(1);
    // S7 (16-plan, 2026-07-08 ruling): The fork relationship is only reflected in the sessions tree, and the parent timeline has zero intrusion
    //(The old forkCreated was the invisible line that "rendered null"). The child header forkNotice remains unchanged.
    expect(
      snapshot.rows.window.find(
        (row) => row.kind === "timelineMarker" && row.marker.type === "forkCreated",
      ),
    ).toBeUndefined();
  });
});

// ── Group B: Stop and Queue Reserve──

describe("catalog B group: stop and queue retention", () => {
  function stopWithQueue(queueSize: number): ProductProjection {
    const log = new EventLog();
    log.created();
    log.turnStarted("turn-1");
    for (let index = 0; index < queueSize; index += 1) {
      log.steerQueued("turn-1", `pi-${index + 1}`, `queued ${index + 1}`);
    }
    log.turnComplete("turn-1", "cancelled");
    return project(log);
  }

  it("B01: stop (queue=0) → completed (interrupted), queue is still 0, enter startNow", () => {
    const snapshot = stopWithQueue(0).getSnapshot();
    expect(snapshot.control.phase).toBe("completedInterrupted");
    expect(snapshot.queue.items).toHaveLength(0);
    expect(snapshot.inputRouting.mode).toBe("startNow");
  });

  it("B02/B03/B04: stop (queue=1/2/3+) → keep queue as is, autoDrain=false, no automatic consumption", () => {
    for (const size of [1, 2, 3]) {
      const snapshot = stopWithQueue(size).getSnapshot();
      expect(snapshot.control.phase).toBe("completedInterrupted");
      expect(snapshot.queue.items).toHaveLength(size);
      expect(snapshot.queue.autoDrain).toBe(false);
      // FIFO as is: text order is consistent with enqueuing order.
      expect(snapshot.queue.items.map((item) => item.text)).toEqual(
        Array.from({ length: size }, (_, index) => `queued ${index + 1}`),
      );
    }
  });

  it("B06/B07: held (completed(interrupted) + queue>0 + autoDrain=false) → enter choice, do not join the queue silently", () => {
    // 2026-07-05 Re-adjusted heldQueueInputRequiresChoice: sendText and /goal use the same choice.
    const snapshot = stopWithQueue(2).getSnapshot();
    expect(snapshot.inputRouting).toEqual({
      mode: "choice",
      reasonCode: "heldQueueInputRequiresChoice",
    });
  });

  it("B11 (event surface): After the held queue deletes an item, the queue changes are immediately recalculated - cleared back to startNow", () => {
    const projection = stopWithQueue(1);
    projection.applyEvent({
      id: "event-late" as EventId,
      sessionId: "session-1" as SessionId,
      turnId: "turn-1" as TurnId,
      type: SessionEventType.TurnSteerDiscarded,
      timestamp: new Date(),
      traceId: "trace-1" as TraceId,
      sequenceNumber: 999,
      payload: { pendingInputIds: ["pi-1"], reason: "user_deleted" },
    } as SessionEvent);
    const snapshot = projection.getSnapshot();
    expect(snapshot.queue.items).toHaveLength(0);
    expect(snapshot.inputRouting.mode).toBe("startNow");
  });
});

// ── Group C: Completed success status ──

describe("catalog C group: completed success status", () => {
  it("C01/C03: assistant complete → completed(success); queue=0 enter startNow", () => {
    const log = new EventLog();
    log.created();
    log.turnStarted("turn-1");
    log.turnComplete("turn-1", "success");
    const snapshot = project(log).getSnapshot();
    expect(snapshot.control.phase).toBe("completedSuccess");
    expect(snapshot.inputRouting.mode).toBe("startNow");
  });

  it("C02: queue>0 + autoDrain=true - automatically consume the head of the queue after completion (drain event surface)", () => {
    const log = new EventLog();
    log.created();
    log.turnStarted("turn-1");
    log.steerQueued("turn-1", "pi-1", "continue the work");
    log.turnComplete("turn-1", "success");
    // Successful completion of autoDrain (only stop is set to false) → runtime automatically drains the head of the queue.
    const beforeDrain = project(log).getSnapshot();
    expect(beforeDrain.queue.autoDrain).toBe(true);
    // Automatic consumption appears as drained + new turn on the event surface.
    log.push(
      SessionEventType.TurnSteerDrained,
      { pendingInputIds: ["pi-1"] },
      { turnId: "turn-1" },
    );
    log.turnStarted("turn-2", "continue the work");
    const snapshot = project(log).getSnapshot();
    expect(snapshot.queue.items).toHaveLength(0);
    expect(snapshot.control.phase).toBe("running");
  });

  it("C02 enhancement (queuedPromptMessagePreserved): drained queued input must be visible userInput row", () => {
    // Bugfix return (2026-07-06 case catalog battle): previously onTurnSteerDrained only deleted the queue
    // row, drain into the current turn's user text and disappear out of thin air in the live view (only the assistant's reply is visible).
    const log = new EventLog();
    log.created();
    log.turnStarted("turn-1", "first question");
    log.steerQueued("turn-1", "pi-1", "queued second question");
    // The runtime drains before the next roundtrip of the same turn (no new TurnStarted).
    log.push(
      SessionEventType.TurnSteerDrained,
      { pendingInputIds: ["pi-1"] },
      { turnId: "turn-1" },
    );
    const snapshot = project(log).getSnapshot();
    expect(snapshot.queue.items).toHaveLength(0);
    const userRows = snapshot.rows.window.filter((row) => row.kind === "userInput");
    expect(userRows.map((row) => row.kind === "userInput" && row.text)).toEqual([
      "first question",
      "queued second question",
    ]);
  });

  it("C04: After completed /goal → set goal; goalSet is stateOnly and does not produce rows (S10)", () => {
    const log = new EventLog();
    log.created();
    log.turnStarted("turn-1");
    log.turnComplete("turn-1", "success");
    log.goalSet("finish the login flow");
    const snapshot = project(log).getSnapshot();
    expect(snapshot.goal).toMatchObject({
      objective: "finish the login flow",
      status: "active",
    });
    // S10 (16-plan, 2026-07-08 ruling): The goal is carried by the goal panel, and the timeline is not displayed
    //(The old goalSet marker was an invisible row that "rendered null", polluting the turn grouping).
    expect(
      snapshot.rows.window.find(
        (row) => row.kind === "timelineMarker" && row.marker.type === "goalSet",
      ),
    ).toBeUndefined();
  });

  it("C08: completed(success) + held queue → enter choice (same as B06)", () => {
    const log = new EventLog();
    log.created();
    // The first round of stop formation is held (autoDrain=false).
    log.turnStarted("turn-1");
    log.steerQueued("turn-1", "pi-1", "held intent");
    log.turnComplete("turn-1", "cancelled");
    // The second round completed successfully (user keepQueueAndSend semantics): queue is still there, autoDrain is still false.
    log.turnStarted("turn-2", "keep the one sent immediately from the queue");
    log.turnComplete("turn-2", "success");
    const snapshot = project(log).getSnapshot();
    expect(snapshot.control.phase).toBe("completedSuccess");
    expect(snapshot.queue.items).toHaveLength(1);
    expect(snapshot.queue.autoDrain).toBe(false);
    expect(snapshot.inputRouting).toEqual({
      mode: "choice",
      reasonCode: "heldQueueInputRequiresChoice",
    });
  });

  it("C09: compact → queue is retained under held queue; it will not be consumed automatically after compact ends.", () => {
    const log = new EventLog();
    log.created();
    log.turnStarted("turn-1");
    log.steerQueued("turn-1", "pi-1", "held intent");
    log.turnComplete("turn-1", "cancelled");
    log.compact("started");
    log.compact("completed", { preCompactTokenCount: 800, postCompactTokenCount: 300 });
    const snapshot = project(log).getSnapshot();
    expect(snapshot.queue.items).toHaveLength(1);
    expect(snapshot.queue.autoDrain).toBe(false);
    expect(snapshot.inputRouting.mode).toBe("choice");
  });
});

// ── Group F: Manual Compact ──

describe("catalog F group: manual compact", () => {
  function completedThenCompact(queueSize = 0): EventLog {
    const log = new EventLog();
    log.created();
    log.turnStarted("turn-1");
    for (let index = 0; index < queueSize; index += 1) {
      log.steerQueued("turn-1", `pi-${index + 1}`, `queued ${index + 1}`);
    }
    log.turnComplete("turn-1", queueSize > 0 ? "cancelled" : "success");
    log.compact("started");
    return log;
  }

  it("F01/F02: Manual compact → compacting(origin=manual), timeline started", () => {
    const projection = project(completedThenCompact());
    const snapshot = projection.getSnapshot();
    expect(snapshot.control.activeWorks).toEqual([expect.objectContaining({ kind: "compact" })]);
    expect(compactMarkers(projection)[0]).toMatchObject({
      origin: "manual",
      status: "running",
    });
  });

  it("F03: Manual compact under held queue → queue retained, autoDrain=false", () => {
    const snapshot = project(completedThenCompact(2)).getSnapshot();
    expect(snapshot.queue.items).toHaveLength(2);
    expect(snapshot.queue.autoDrain).toBe(false);
  });

  it("F04/F05/H05: compacting period input (normal text / /goal) → enqueue, without interrupting compact", () => {
    // 2026-07-05 Re-ruling compactingAcceptsFutureInput (replacing the original reject).
    const snapshot = project(completedThenCompact()).getSnapshot();
    expect(snapshot.inputRouting).toEqual({
      mode: "enqueue",
      reasonCode: "compactingAcceptsFutureInput",
    });
  });

  it("F06/K05/G07: Compact was rejected again during the compacting period - compactOperationLock", () => {
    const snapshot = project(completedThenCompact()).getSnapshot();
    expect(snapshot.availability.compact).toEqual({
      allowed: false,
      reasonCode: "compactOperationLock",
    });
  });

  it("F07: compact is stopped → marker canceled, compacting is canceled", () => {
    const log = completedThenCompact();
    log.compact("interrupted");
    const projection = project(log);
    expect(compactMarkers(projection)[0]).toMatchObject({ status: "cancelled" });
    expect(projection.getSnapshot().control.activeWorks).toEqual([]);
  });

  it("F08: compact success → marker success, usage.contextWindow falls back", () => {
    const log = completedThenCompact();
    log.compact("completed", { preCompactTokenCount: 900, postCompactTokenCount: 250 });
    const projection = project(log);
    expect(compactMarkers(projection)[0]).toMatchObject({
      status: "success",
      tokensBefore: 900,
      tokensAfter: 250,
    });
    expect(projection.getSnapshot().usage.contextWindow?.usedTokens).toBe(250);
    // To cancel compacting, enter startNow to resume.
    expect(projection.getSnapshot().inputRouting.mode).toBe("startNow");
  });

  it("F09: compact failed → marker failed; session remains completed; queue remains unchanged and autoDrain remains unchanged", () => {
    const log = completedThenCompact(1);
    log.compact("failed");
    const projection = project(log);
    const snapshot = projection.getSnapshot();
    expect(compactMarkers(projection)[0]).toMatchObject({ status: "failed" });
    // Return to the original state before compaction: no errors or interruptions.
    expect(snapshot.control.phase).toBe("completedInterrupted");
    expect(snapshot.queue.items).toHaveLength(1);
    expect(snapshot.queue.autoDrain).toBe(false);
    // All operations are restored: compact can be clicked again (retry entry semantics).
    expect(snapshot.availability.compact).toEqual({ allowed: true });
  });
});

// ──Group G: Automatic Compact──

describe("catalog G group: automatic compact", () => {
  it("G05/G06: compacting(origin=auto) period input → enqueue", () => {
    const log = new EventLog();
    log.created();
    log.turnStarted("turn-1");
    log.turnComplete("turn-1", "success");
    log.compact("started", { trigger: "auto" });
    const projection = project(log);
    expect(compactMarkers(projection)[0]).toMatchObject({ origin: "auto" });
    expect(projection.getSnapshot().inputRouting).toEqual({
      mode: "enqueue",
      reasonCode: "compactingAcceptsFutureInput",
    });
  });

  it("G08/G09/G10: Same operationId retry - single marker row state machine running→…→success", () => {
    const log = new EventLog();
    log.created();
    log.turnStarted("turn-1");
    log.turnComplete("turn-1", "success");
    log.compact("started", { trigger: "auto", operationId: "op-auto" });
    log.compact("retrying", { trigger: "auto", operationId: "op-auto" });
    log.compact("retrying", { trigger: "auto", operationId: "op-auto" });
    log.compact("completed", {
      trigger: "auto",
      operationId: "op-auto",
      preCompactTokenCount: 900,
      postCompactTokenCount: 300,
    });
    const projection = project(log);
    const markers = compactMarkers(projection);
    // The entire life cycle occupies the same marker row: no multiple markers are generated due to retry.
    expect(markers).toHaveLength(1);
    expect(markers[0]).toMatchObject({ origin: "auto", status: "success" });
    expect(projection.getSnapshot().control.activeWorks).toEqual([]);
  });

  it("G12: auto compact is stopped - marker canceled; queue is retained and autoDrain=false", () => {
    const log = new EventLog();
    log.created();
    log.turnStarted("turn-1");
    log.steerQueued("turn-1", "pi-1", "appended during compact");
    log.compact("started", { trigger: "auto" });
    log.compact("interrupted", { trigger: "auto" });
    log.turnComplete("turn-1", "cancelled");
    const projection = project(log);
    const snapshot = projection.getSnapshot();
    expect(compactMarkers(projection)[0]).toMatchObject({ status: "cancelled" });
    expect(snapshot.control.phase).toBe("completedInterrupted");
    expect(snapshot.queue.items).toHaveLength(1);
    expect(snapshot.queue.autoDrain).toBe(false);
  });
});

// ── Group H: Goal ──

describe("catalog H group: goal", () => {
  it("H01/H02: /goal settings and updates - goal status update, goalSet no longer produces timeline row (S10)", () => {
    const log = new EventLog();
    log.created();
    log.turnStarted("turn-1");
    log.turnComplete("turn-1", "success");
    log.goalSet("finish the login flow");
    log.goalSet("fix the registration flow too", "finish the login flow");
    const snapshot = project(log).getSnapshot();
    expect(snapshot.goal).toMatchObject({ objective: "fix the registration flow too" });
    // S10: No goalSet row is produced even after two consecutive sets (the old assertion of two invisible rows has been abandoned).
    expect(
      snapshot.rows.window.filter(
        (row) => row.kind === "timelineMarker" && row.marker.type === "goalSet",
      ),
    ).toEqual([]);
  });

  it("H07: The verifier iteration of the new target restarts from 1, and the old target rounds are not serialized.", () => {
    const log = new EventLog();
    log.created();
    log.turnStarted("turn-1");
    log.turnComplete("turn-1", "success");
    log.goalSet("goal one");
    // The old target passed two rounds of verification: failed the first round and passed the second round.
    log.push(SessionEventType.TargetCompletionVerification, {
      targetId: "target-goal-one",
      status: "started",
      verificationId: "v-1",
      goalIteration: 1,
    });
    log.push(SessionEventType.TargetCompletionVerification, {
      targetId: "target-goal-one",
      status: "completed",
      verificationId: "v-1",
      goalIteration: 1,
      verification: { passed: false, reason: "unit tests are still missing" },
    });
    log.push(SessionEventType.TargetCompletionVerification, {
      targetId: "target-goal-one",
      status: "started",
      verificationId: "v-2",
      goalIteration: 2,
    });
    log.push(SessionEventType.TargetCompletionVerification, {
      targetId: "target-goal-one",
      status: "completed",
      verificationId: "v-2",
      goalIteration: 2,
      verification: { passed: true, reason: "ok" },
    });
    // New target: iteration/verifications zeroed.
    log.goalSet("goal two", "goal one");
    const afterNewTarget = project(log).getSnapshot();
    expect(afterNewTarget.goal).toMatchObject({
      objective: "goal two",
      iteration: 0,
      verifications: [],
    });

    log.push(SessionEventType.TargetCompletionVerification, {
      targetId: "target-goal-two",
      status: "started",
      verificationId: "v-3",
      goalIteration: 1,
    });
    const snapshot = project(log).getSnapshot();
    expect(snapshot.goal).toMatchObject({ objective: "goal two", iteration: 1 });
    // One goalVerify marker per iteration (the same one is updated in the same iteration).
    const verifyMarkers = snapshot.rows.window.flatMap((row) =>
      row.kind === "timelineMarker" && row.marker.type === "goalVerify" ? [row.marker] : [],
    );
    expect(verifyMarkers.map((marker) => marker.iteration)).toEqual([1, 2, 1]);
  });
});

// ── Group M: Turn Steer ──

describe("catalog M group: turn steer", () => {
  it("M01/M02: running (in streaming/tool) continue input → only append queue, do not interrupt the current turn", () => {
    const log = new EventLog();
    log.created();
    log.turnStarted("turn-1");
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_start", delta: "", done: false },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_delta", delta: "streaming", done: false },
      { turnId: "turn-1" },
    );
    log.steerQueued("turn-1", "pi-1", "add a test while here");
    const snapshot = project(log).getSnapshot();
    expect(snapshot.queue.items).toHaveLength(1);
    // The current turn is not interrupted: the running and streaming lines are still maintained.
    expect(snapshot.control.phase).toBe("running");
    const assistant = snapshot.rows.window.find((row) => row.kind === "assistantText");
    expect(assistant).toMatchObject({ text: "streaming", state: "streaming" });
  });

  it("M05: Cross input - text, /goal and /compact enter the same FIFO in admission order", () => {
    const log = new EventLog();
    log.created();
    log.turnStarted("turn-1");
    log.steerQueued("turn-1", "pi-1", "plain text one");
    log.steerQueued("turn-1", "pi-2", "/goal finish the login flow", "sendGoalCommand");
    log.steerQueued("turn-1", "pi-3", "/compact", "compact");
    log.steerQueued("turn-1", "pi-4", "plain text two");
    const snapshot = project(log).getSnapshot();
    expect(snapshot.queue.items.map((item) => item.text)).toEqual([
      "plain text one",
      "/goal finish the login flow",
      "/compact",
      "plain text two",
    ]);
    expect(snapshot.queue.items.map((item) => item.kind)).toEqual([
      "sendText",
      "sendGoalCommand",
      "compact",
      "sendText",
    ]);
    expect(snapshot.availability.compact).toMatchObject({ allowed: true });
  });
});
