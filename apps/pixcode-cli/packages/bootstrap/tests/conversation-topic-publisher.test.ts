// ConversationTopicPublisher gold test (M2 transport shell, 10 §3 / 04 recovery / 05 flush pipeline).
// Core assertion surface:
//   1. subscribe(base) decision matrix: epoch does not match / seq goes out of the retention window / seq goes ahead → snapshot; within the window → resume
//   2. Frame interval accounting (fromSeq, toSeq] seamless connection (including the "whole frame is profile filtered" time interval is still covered)
//   3. The final state of snapshot frame + subsequent follow-up frame apply ≡ full direct delivery (golden path to recovery protocol)
//   4. Resubscription replacement semantics (R-01): the old subId is invalidated and the old buffer is cleared.
//   5. resync overflow and degradation: snapshot realignment and subsequent streams continue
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
import type {
  ConversationDelta,
  ConversationSnapshot,
  ConversationTopicFrame,
} from "@pixcode/shared/pixcode-protocol-v4";
import {
  PROTOCOL_V4_LIMITS,
  applyConversationDeltas,
  conversationTopicFrameSchema,
  utf8JsonByteLength,
} from "@pixcode/shared/pixcode-protocol-v4";
import {
  appendConversationSubscriberBuffer,
  ConversationTopicPublisher,
  conversationSubscriberBufferByteLimit,
  PROJECTION_TERMINAL_RESERVE_BYTES,
  ProductProjection,
} from "../src/pixcode-protocol-v4/index.js";

// ──Event structure──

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
}

function turnEvents(log: EventLog, turnNumber: number): SessionEvent[] {
  const turnId = `turn-${turnNumber}`;
  const start = log.events.length;
  log.push(SessionEventType.TurnStarted, { turnNumber, input: `task ${turnNumber}` }, { turnId });
  log.push(
    SessionEventType.ModelStreaming,
    { kind: "text_start", delta: "", done: false },
    { turnId },
  );
  log.push(
    SessionEventType.ModelStreaming,
    { kind: "text_delta", delta: `answer ${turnNumber} first half`, done: false },
    { turnId },
  );
  log.push(
    SessionEventType.ModelStreaming,
    { kind: "text_delta", delta: ` second half`, done: false },
    { turnId },
  );
  log.push(
    SessionEventType.TurnComplete,
    {
      response: `answer ${turnNumber}`,
      tokenCount: 10,
      toolCallCount: 0,
      duration: 100,
      resultType: "success",
    },
    { turnId },
  );
  return log.events.slice(start);
}

function makeLog(turns: number): EventLog {
  const log = new EventLog();
  log.push(SessionEventType.SessionCreated, {
    mode: "default",
    contextWindow: 200_000,
  });
  for (let i = 1; i <= turns; i++) turnEvents(log, i);
  return log;
}

/** Authoritative final state: run the reducer directly to replay the full amount. */
function authoritativeSnapshot(events: readonly SessionEvent[]): ConversationSnapshot {
  const projection = new ProductProjection("session-1", "epoch-1");
  for (const event of events) projection.applyEvent(event);
  return projection.getSnapshot();
}

/** Client apply rules (10 §3.2): snapshot overall replacement; deltas frame requirement fromSeq === store.seq. */
function clientApply(
  store: { seq: number; snapshot: ConversationSnapshot | null },
  frame: ConversationTopicFrame,
): void {
  expect(() => conversationTopicFrameSchema.parse(frame)).not.toThrow();
  if (frame.payload.kind === "snapshot") {
    store.snapshot = frame.payload.snapshot;
    store.seq = frame.toSeq;
    return;
  }
  if (frame.toSeq <= store.seq) return; // late/duplicate frames
  expect(frame.fromSeq).toBe(store.seq); // A break means the test fails (this kit should not have a break)
  expect(store.snapshot).not.toBeNull();
  // seq semantics = "the frame toSeq" (10 §4.2 R-03), without delta propagation, the client will align itself after applying.
  store.snapshot = {
    ...applyConversationDeltas(store.snapshot as ConversationSnapshot, frame.payload.deltas),
    seq: frame.toSeq,
  };
  store.seq = frame.toSeq;
}

describe("Share imported source seeds", () => {
  it("Preserve source hints in publisher snapshots without generating conversation delta", () => {
    const publisher = new ConversationTopicPublisher("session-1", "epoch-1");
    const before = publisher.getSnapshot();

    publisher.seedSharedContextImport({ title: "imported share" });

    const snapshot = publisher.getSnapshot();
    expect(snapshot.sharedContextImport).toEqual({ title: "imported share" });
    expect(snapshot.revision).toBe(before.revision);
    expect(snapshot.seq).toBe(before.seq);
    expect(snapshot.rows.window).toEqual([]);
  });
});

describe("subscribe(base) ruling matrix", () => {
  function publisherWith(events: readonly SessionEvent[], retention?: number) {
    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", {
      now: () => 1_700_000_999_000,
      retention,
    });
    for (const event of events) publisher.ingest(event);
    return publisher;
  }

  it("None base → snapshot(fromSeq=0, snapshot.seq=toSeq)", () => {
    const publisher = publisherWith(makeLog(1).events);
    const { ack, frame } = publisher.subscribe({ connectionId: "conn-1" });
    expect(ack.mode).toBe("snapshot");
    expect(ack.logEpoch).toBe("epoch-1");
    expect(frame).not.toBeNull();
    expect(frame!.fromSeq).toBe(0);
    expect(frame!.payload.kind).toBe("snapshot");
    if (frame!.payload.kind === "snapshot") {
      expect(frame!.payload.snapshot.seq).toBe(frame!.toSeq);
    }
  });

  it("epoch mismatch → snapshot (base will inevitably fail after CLI restart)", () => {
    const publisher = publisherWith(makeLog(1).events);
    const { ack } = publisher.subscribe({
      connectionId: "conn-1",
      base: { logEpoch: "epoch-0", seq: 3 },
    });
    expect(ack.mode).toBe("snapshot");
  });

  it("base.seq leads the current water level → snapshot (water level invariant defense)", () => {
    const publisher = publisherWith(makeLog(1).events);
    const { ack } = publisher.subscribe({
      connectionId: "conn-1",
      base: { logEpoch: "epoch-1", seq: 999 },
    });
    expect(ack.mode).toBe("snapshot");
  });

  it("base.seq falls out of the retention window → snapshot; within the window → resume", () => {
    // 3 turns (1 + 3×5 = 16 events), keeping window pressure to 5: floor = seq 11.
    const publisher = publisherWith(makeLog(3).events, 5);
    expect(
      publisher.subscribe({
        connectionId: "conn-out",
        base: { logEpoch: "epoch-1", seq: 10 },
      }).ack.mode,
    ).toBe("snapshot");
    expect(
      publisher.subscribe({
        connectionId: "conn-in",
        base: { logEpoch: "epoch-1", seq: 11 },
      }).ack.mode,
    ).toBe("resume");
  });

  it("base.seq === current water level → resume and no initial frame", () => {
    const log = makeLog(1);
    const publisher = publisherWith(log.events);
    const { ack, frame } = publisher.subscribe({
      connectionId: "conn-1",
      base: { logEpoch: "epoch-1", seq: log.events.length },
    });
    expect(ack.mode).toBe("resume");
    expect(frame).toBeNull();
  });
});

describe("Golden path to recovery protocol: snapshot/resume + resume ≡ full replay", () => {
  it("Mid-stream subscription (snapshot) + consistent frame final state", () => {
    const log = makeLog(2);
    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", {
      now: () => 0,
    });
    const store = { seq: 0, snapshot: null as ConversationSnapshot | null };

    // Subscribe only after the 1st turn has ended.
    const firstHalf = log.events.slice(0, 6);
    const secondHalf = log.events.slice(6);
    for (const event of firstHalf) publisher.ingest(event);
    const { frame } = publisher.subscribe({
      connectionId: "conn-1",
      deliveryProfile: "continuous",
    });
    clientApply(store, frame!);
    const subId = publisher.subscribe({
      connectionId: "conn-1",
      base: { logEpoch: "epoch-1", seq: store.seq },
      deliveryProfile: "continuous",
    }); // Resubscribe through resume (water level alignment → no initial frame) and get the active subId
    expect(subId.ack.mode).toBe("resume");

    // Continuous flow: flush after each event (fine-grained frame).
    for (const event of secondHalf) {
      publisher.ingest(event);
      const next = publisher.flush(subId.ack.subscriptionId);
      if (next) clientApply(store, next);
    }
    expect(store.snapshot).toEqual(authoritativeSnapshot(log.events));
  });

  it("Disconnection and reconnection (resume): Resume frames in the base window + the final state of subsequent stream frames is consistent", () => {
    const log = makeLog(3);
    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", {
      now: () => 0,
    });
    const store = { seq: 0, snapshot: null as ConversationSnapshot | null };

    // Follow the 8th event online first.
    const online = log.events.slice(0, 8);
    const offline = log.events.slice(8, 12);
    const afterReconnect = log.events.slice(12);

    for (const event of online.slice(0, 1)) publisher.ingest(event);
    const first = publisher.subscribe({ connectionId: "conn-1" });
    clientApply(store, first.frame!);
    for (const event of online.slice(1)) {
      publisher.ingest(event);
      const frame = publisher.flush(first.ack.subscriptionId);
      if (frame) clientApply(store, frame);
    }

    // Events continue to occur during the disconnection period (the subscription is still pending, but the client cannot receive it → directly invalidate the old subscription to simulate a disconnection).
    publisher.unsubscribe(first.ack.subscriptionId);
    for (const event of offline) publisher.ingest(event);

    // Reconnect with base: should resume and fill the gap in one frame.
    const second = publisher.subscribe({
      connectionId: "conn-1",
      base: { logEpoch: "epoch-1", seq: store.seq },
    });
    expect(second.ack.mode).toBe("resume");
    clientApply(store, second.frame!);
    expect(store.seq).toBe(12);

    for (const event of afterReconnect) {
      publisher.ingest(event);
      const frame = publisher.flush(second.ack.subscriptionId);
      if (frame) clientApply(store, frame);
    }
    expect(store.snapshot).toEqual(authoritativeSnapshot(log.events));
  });

  it("replayable subscribers: resume replay has been filtered by profile, and the final state is still consistent with the full replay.", () => {
    // tool input streaming occurs within the offline window: inputText row.delta is filtered by replayable,
    // Rely on ToolCallScheduled's row.upserted closure (profiles.ts closure invariant).
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    const turnId = "turn-1";
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "run" }, { turnId });
    const preDropCount = log.events.length;
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "tool_input_start", delta: "", done: false, toolCallId: "tc-1", toolName: "bash" },
      { turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "tool_input_delta", delta: '{"command":"ls"}', done: false, toolCallId: "tc-1" },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId: "tc-1",
        toolName: "bash",
        input: { command: "ls" },
        schedule: { parallelGroups: [["tc-1"]], executionOrder: ["tc-1"] },
      },
      { turnId },
    );
    log.push(
      SessionEventType.TurnComplete,
      { response: "", tokenCount: 0, toolCallCount: 1, duration: 10, resultType: "success" },
      { turnId },
    );

    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", {
      now: () => 0,
    });
    const store = { seq: 0, snapshot: null as ConversationSnapshot | null };
    for (const event of log.events.slice(0, preDropCount)) publisher.ingest(event);
    const first = publisher.subscribe({ connectionId: "conn-1" });
    clientApply(store, first.frame!);
    publisher.unsubscribe(first.ack.subscriptionId);

    for (const event of log.events.slice(preDropCount)) publisher.ingest(event);
    const second = publisher.subscribe({
      connectionId: "conn-1",
      base: { logEpoch: "epoch-1", seq: store.seq },
    });
    expect(second.ack.mode).toBe("resume");
    clientApply(store, second.frame!);
    expect(store.snapshot).toEqual(authoritativeSnapshot(log.events));
  });
});

describe("Frame interval accounting and replacement semantics", () => {
  it.each(["continuous", "replayable"] as const)(
    "history initialization and retry keep the paged window (%s)",
    (deliveryProfile) => {
      const log = makeLog(50);
      const publisher = new ConversationTopicPublisher("session-1", "epoch-1");
      publisher.rehydrate(log.events);
      publisher.setRuntimeInitialization({ status: "initializing", attemptId: "first" });
      const initial = publisher.subscribe({ connectionId: "reader", deliveryProfile });
      const store = { seq: 0, snapshot: null as ConversationSnapshot | null };
      clientApply(store, initial.frame!);
      const page = publisher.getRowsRange({
        beforeRowId: store.snapshot!.rows.window[0]!.rowId,
        limit: 20,
      });
      store.snapshot = {
        ...store.snapshot!,
        rows: { ...store.snapshot!.rows, window: [...page.rows, ...store.snapshot!.rows.window] },
      };
      const rowIds = store.snapshot.rows.window.map((row) => row.rowId);
      publisher.setRuntimeInitialization({
        status: "failed",
        attemptId: "first",
        reasonCode: "fault.subscribe.resumeFailed",
        message: "hook failed",
      });
      clientApply(store, publisher.flush(initial.ack.subscriptionId, "reader")!);
      publisher.rehydrate(log.events);
      publisher.setRuntimeInitialization({ status: "initializing", attemptId: "retry" });
      const retry = publisher.subscribe({
        connectionId: "reader",
        deliveryProfile,
        base: { logEpoch: "epoch-1", seq: store.seq },
      });
      expect(retry.ack.mode).toBe("resume");
      clientApply(store, retry.frame!);
      publisher.rehydrate(log.events);
      publisher.setRuntimeInitialization({ status: "ready", attemptId: "retry" });
      const frame = publisher.flush(retry.ack.subscriptionId, "reader")!;
      expect(frame.payload.kind).toBe("deltas");
      clientApply(store, frame);
      expect(store.snapshot!.rows.window.map((row) => row.rowId)).toEqual(rowIds);
      expect(store.snapshot!.runtimeInitialization?.status).toBe("ready");
      expect(store.seq).toBeGreaterThan(initial.frame!.toSeq);
    },
  );

  it("The final state of batch cold rehydrate is consistent with the event-by-event reducer, and the intermediate base is restored through the snapshot boundary", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, {
      mode: "default",
      contextWindow: 200_000,
    });
    for (let turnNumber = 1; turnNumber <= 40; turnNumber += 1) {
      const turnId = `turn-${turnNumber}`;
      log.push(
        SessionEventType.TurnStarted,
        {
          turnNumber,
          input: `task ${turnNumber}`,
          messageId: `message-user-${turnNumber}`,
        },
        { turnId },
      );
      log.push(
        SessionEventType.ModelStreaming,
        {
          kind: "text_start",
          delta: "",
          done: false,
          assistantMessageId: `message-assistant-${turnNumber}`,
        },
        { turnId },
      );
      log.push(
        SessionEventType.ModelStreaming,
        { kind: "text_delta", delta: `answer ${turnNumber}`, done: false },
        { turnId },
      );
      const toolCallId = `tool-${turnNumber}`;
      log.push(
        SessionEventType.ModelStreaming,
        {
          kind: "tool_input_start",
          delta: "",
          done: false,
          toolCallId,
          toolName: "bash",
        },
        { turnId },
      );
      log.push(
        SessionEventType.ModelStreaming,
        {
          kind: "tool_input_delta",
          delta: `{"command":"printf ${turnNumber}"}`,
          done: false,
          toolCallId,
        },
        { turnId },
      );
      log.push(
        SessionEventType.ToolCallScheduled,
        {
          toolCallId,
          toolName: "bash",
          input: { command: `printf ${turnNumber}` },
          schedule: { parallelGroups: [[toolCallId]], executionOrder: [toolCallId] },
        },
        { turnId },
      );
      log.push(
        SessionEventType.ToolCallResult,
        {
          toolCallId,
          result: { success: true, content: `tool output ${turnNumber}` },
          duration: 10,
        },
        { turnId },
      );
      log.push(
        SessionEventType.TurnComplete,
        {
          response: `answer ${turnNumber}`,
          tokenCount: 10,
          toolCallCount: 1,
          duration: 100,
          resultType: "success",
        },
        { turnId },
      );
    }

    const strict = new ConversationTopicPublisher("session-1", "epoch-1", { now: () => 0 });
    for (const event of log.events) strict.ingest(event);
    const cold = new ConversationTopicPublisher("session-1", "epoch-1", { now: () => 0 });
    cold.rehydrate(log.events);
    expect(cold.getSnapshot()).toEqual(strict.getSnapshot());

    const baseEventCount = 73;
    const base = new ConversationTopicPublisher("session-1", "epoch-1", { now: () => 0 });
    for (const event of log.events.slice(0, baseEventCount)) base.ingest(event);
    const store = { seq: 0, snapshot: null as ConversationSnapshot | null };
    clientApply(store, base.subscribe({ connectionId: "base" }).frame!);

    const resumed = cold.subscribe({
      connectionId: "mobile-replay",
      deliveryProfile: "replayable",
      base: { logEpoch: "epoch-1", seq: store.seq },
    });
    expect(resumed.ack.mode).toBe("snapshot");
    clientApply(store, resumed.frame!);
    const expectedFrame = cold.subscribe({ connectionId: "fresh-snapshot" }).frame!;
    expect(expectedFrame.payload.kind).toBe("snapshot");
    expect(store.snapshot).toEqual(
      expectedFrame.payload.kind === "snapshot" ? expectedFrame.payload.snapshot : null,
    );
  });

  it("rehydrate replay retains the old projection/log/subscription reservation when there is a non-size exception", () => {
    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", { now: () => 0 });
    const live = new EventLog();
    publisher.ingest(
      live.push(SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 200_000,
      }),
    );
    const subscribed = publisher.subscribe({ connectionId: "desktop" });
    publisher.ingest(
      live.push(SessionEventType.SessionTitleUpdated, {
        previousTitle: "old",
        title: "live title",
        source: "custom",
      }),
    );
    const reservation = publisher.reserveFlush(subscribed.ack.subscriptionId);
    const before = publisher.getSnapshot();
    const persisted = new EventLog();
    persisted.push(SessionEventType.SessionCreated, {
      mode: "default",
      contextWindow: 200_000,
    });
    persisted.push(SessionEventType.TurnError, { turnPhase: "model" });

    expect(() => publisher.rehydrate(persisted.events)).toThrow(TypeError);

    expect(publisher.getSnapshot()).toEqual(before);
    expect(publisher.hasSubscription(subscribed.ack.subscriptionId, "desktop")).toBe(true);
    expect(publisher.reserveFlush(subscribed.ack.subscriptionId)).toBe(reservation);
    expect(reservation?.commit()).toBe(true);
  });

  it("continuous subscriber: tool_input_delta transparently transmits inputText for desktop real-time preview", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    const turnId = "turn-1";
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "write" }, { turnId });
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "tool_input_start", delta: "", done: false, toolCallId: "tc-1", toolName: "Write" },
      { turnId },
    );

    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", {
      now: () => 0,
    });
    for (const event of log.events) publisher.ingest(event);
    const { ack } = publisher.subscribe({
      connectionId: "conn-1",
      deliveryProfile: "continuous",
    });

    const streamDelta = log.push(
      SessionEventType.ModelStreaming,
      {
        kind: "tool_input_delta",
        delta: '{"file_path":"src/app.ts","content":"line 1\\n',
        done: false,
        toolCallId: "tc-1",
      },
      { turnId },
    );
    publisher.ingest(streamDelta);
    const frame = publisher.flush(ack.subscriptionId);

    expect(frame?.payload.kind).toBe("deltas");
    const deltas = frame?.payload.kind === "deltas" ? frame.payload.deltas : [];
    expect(deltas).toContainEqual({
      op: "row.delta",
      rowId: expect.any(Number),
      path: "inputText",
      append: '{"file_path":"src/app.ts","content":"line 1\\n',
    });
  });

  it("flush frame (fromSeq, toSeq] seamless connection; no new content returns null", () => {
    const log = makeLog(1);
    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", {
      now: () => 0,
    });
    publisher.ingest(log.events[0]!);
    const { ack } = publisher.subscribe({
      connectionId: "conn-1",
      deliveryProfile: "continuous",
    });

    let watermark = 1;
    for (const event of log.events.slice(1)) {
      publisher.ingest(event);
      const frame = publisher.flush(ack.subscriptionId);
      expect(frame).not.toBeNull();
      expect(frame!.fromSeq).toBe(watermark);
      expect(frame!.toSeq).toBe(event.sequenceNumber);
      watermark = frame!.toSeq;
    }
    expect(publisher.flush(ack.subscriptionId)).toBeNull();
  });

  it("The time interval of the entire frame filtered by profile is still advanced (continuity judgment is not affected by filtering)", () => {
    // tool_input_delta under replayable only produces row.delta(inputText) → is filtered to empty,
    // However, the frame interval must cover the seq, otherwise the client will misjudge the file.
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    const turnId = "turn-1";
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "run" }, { turnId });
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "tool_input_start", delta: "", done: false, toolCallId: "tc-1", toolName: "bash" },
      { turnId },
    );

    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", {
      now: () => 0,
    });
    for (const event of log.events) publisher.ingest(event);
    const { ack } = publisher.subscribe({ connectionId: "conn-1" }); // replayable

    // Pure inputText stream events: deltas are all filtered.
    const pureStream = log.push(
      SessionEventType.ModelStreaming,
      { kind: "tool_input_delta", delta: '{"a":1}', done: false, toolCallId: "tc-1" },
      { turnId },
    );
    publisher.ingest(pureStream);
    const frame = publisher.flush(ack.subscriptionId);
    expect(frame).not.toBeNull();
    expect(frame!.payload).toEqual({ kind: "deltas", deltas: [] });
    expect(frame!.toSeq).toBe(pureStream.sequenceNumber);

    // Subsequent structural events continue from the new water level.
    const scheduled = log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId: "tc-1",
        toolName: "bash",
        input: { a: 1 },
        schedule: { parallelGroups: [["tc-1"]], executionOrder: ["tc-1"] },
      },
      { turnId },
    );
    publisher.ingest(scheduled);
    const next = publisher.flush(ack.subscriptionId);
    expect(next!.fromSeq).toBe(pureStream.sequenceNumber);
    expect(next!.toSeq).toBe(scheduled.sequenceNumber);
  });

  it("replayable subscriber: scheduled The final version must carry the complete inputText in upsert", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    const turnId = "turn-1";
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "write" }, { turnId });
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "tool_input_start", delta: "", done: false, toolCallId: "tc-1", toolName: "Write" },
      { turnId },
    );

    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", {
      now: () => 0,
    });
    for (const event of log.events) publisher.ingest(event);
    const { ack } = publisher.subscribe({ connectionId: "conn-1" }); // replayable
    const input = { file_path: "src/app.ts", content: "line 1\nline 2" };
    const scheduled = log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId: "tc-1",
        toolName: "Write",
        input,
        schedule: { parallelGroups: [["tc-1"]], executionOrder: ["tc-1"] },
      },
      { turnId },
    );
    publisher.ingest(scheduled);
    const frame = publisher.flush(ack.subscriptionId);

    expect(frame?.payload.kind).toBe("deltas");
    const deltas = frame?.payload.kind === "deltas" ? frame.payload.deltas : [];
    const upsert = deltas.find(
      (delta) => delta.op === "row.upserted" && delta.row.kind === "toolCall",
    );
    expect(upsert).toBeDefined();
    if (upsert?.op === "row.upserted" && upsert.row.kind === "toolCall") {
      expect(upsert.row.input).toEqual(input);
      expect(upsert.row.inputText).toBe(JSON.stringify(input));
    }
  });

  it("continuous Subscriber: model.streaming tool_call Close existing tool line with complete input", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1000 });
    const turnId = "turn-1";
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "write" }, { turnId });
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "tool_input_start", delta: "", done: false, toolCallId: "tc-1", toolName: "Write" },
      { turnId },
    );
    log.push(
      SessionEventType.ModelStreaming,
      {
        kind: "tool_input_delta",
        delta: '{"file_path":"src/app.ts"',
        done: false,
        toolCallId: "tc-1",
      },
      { turnId },
    );

    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", {
      now: () => 0,
    });
    for (const event of log.events) publisher.ingest(event);
    const { ack } = publisher.subscribe({
      connectionId: "conn-1",
      deliveryProfile: "continuous",
    });

    const input = { file_path: "src/app.ts", content: "done" };
    const finalToolCall = log.push(
      SessionEventType.ModelStreaming,
      {
        kind: "tool_call",
        delta: "",
        done: true,
        toolCallId: "tc-1",
        toolName: "Write",
        input,
      },
      { turnId },
    );
    publisher.ingest(finalToolCall);
    const frame = publisher.flush(ack.subscriptionId);

    expect(frame?.payload.kind).toBe("deltas");
    const deltas = frame?.payload.kind === "deltas" ? frame.payload.deltas : [];
    const upsert = deltas.find(
      (delta) => delta.op === "row.upserted" && delta.row.kind === "toolCall",
    );
    expect(upsert).toBeDefined();
    if (upsert?.op === "row.upserted" && upsert.row.kind === "toolCall") {
      expect(upsert.row.input).toEqual(input);
      expect(upsert.row.inputText).toBe(JSON.stringify(input));
    }
  });

  it("Resubscription replacement (R-01): The old subId is invalid and no more frames are generated.", () => {
    const log = makeLog(1);
    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", {
      now: () => 0,
    });
    publisher.ingest(log.events[0]!);
    const first = publisher.subscribe({ connectionId: "conn-1" });
    const second = publisher.subscribe({ connectionId: "conn-1" });
    expect(second.ack.subscriptionId).not.toBe(first.ack.subscriptionId);
    expect(publisher.hasSubscription(first.ack.subscriptionId)).toBe(false);

    publisher.ingest(log.events[1]!);
    expect(publisher.flush(first.ack.subscriptionId)).toBeNull();
    expect(publisher.flush(second.ack.subscriptionId)).not.toBeNull();
  });

  it("resync overflow degradation: snapshot realignment and subsequent streams continue", () => {
    const log = makeLog(2);
    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", {
      now: () => 0,
    });
    const store = { seq: 0, snapshot: null as ConversationSnapshot | null };
    publisher.ingest(log.events[0]!);
    const { ack, frame } = publisher.subscribe({
      connectionId: "conn-1",
      deliveryProfile: "continuous",
    });
    clientApply(store, frame!);

    // Events are advanced without flushing (simulating buffer accumulation), and then resync is triggered.
    for (const event of log.events.slice(1, 8)) publisher.ingest(event);
    const resyncFrame = publisher.resync(ack.subscriptionId);
    clientApply(store, resyncFrame!);
    expect(store.seq).toBe(8);
    // The buffer is cleared after resync: flush is null when there are no new events.
    expect(publisher.flush(ack.subscriptionId)).toBeNull();

    for (const event of log.events.slice(8)) {
      publisher.ingest(event);
      const next = publisher.flush(ack.subscriptionId);
      if (next) clientApply(store, next);
    }
    expect(store.snapshot).toEqual(authoritativeSnapshot(log.events));
  });

  it("same-sub resync rebuilds the resume from the client base and invalidates the old reservation", () => {
    const log = makeLog(2);
    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", { now: () => 0 });
    for (const event of log.events.slice(0, 4)) publisher.ingest(event);
    const initial = publisher.subscribe({
      connectionId: "mobile",
      deliveryProfile: "replayable",
    });
    for (const event of log.events.slice(4, 8)) publisher.ingest(event);
    const oldReservation = publisher.reserveFlush(initial.ack.subscriptionId);
    expect(oldReservation?.frame.fromSeq).toBe(4);

    const recovered = publisher.resyncReserved(initial.ack.subscriptionId, {
      base: { logEpoch: "epoch-1", seq: 6 },
    });
    expect(recovered?.ack).toEqual({
      subscriptionId: initial.ack.subscriptionId,
      mode: "resume",
      logEpoch: "epoch-1",
    });
    expect(recovered?.reservation?.frame).toMatchObject({
      subscriptionId: initial.ack.subscriptionId,
      fromSeq: 6,
      toSeq: 8,
      payload: { kind: "deltas" },
    });
    expect(oldReservation?.commit()).toBe(false);

    publisher.ingest(log.events[8]!);
    expect(recovered?.reservation?.commit()).toBe(true);
    expect(publisher.flush(initial.ack.subscriptionId)).toMatchObject({
      fromSeq: 8,
      toSeq: 9,
    });
  });

  it("If same-sub recovery admission fails, the original reservation and unsent buffer can be rolled back.", () => {
    const log = makeLog(1);
    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", { now: () => 0 });
    publisher.ingest(log.events[0]!);
    const initial = publisher.subscribe({ connectionId: "mobile" });
    publisher.ingest(log.events[1]!);
    const oldReservation = publisher.reserveFlush(initial.ack.subscriptionId)!;

    const recovered = publisher.resyncReserved(initial.ack.subscriptionId, {
      base: null,
      forceSnapshot: true,
    })!;
    expect(oldReservation.commit()).toBe(false);
    // New events in the encode/admission window enter the buffer after recovery; rollback cannot overwrite and lose them.
    publisher.ingest(log.events[2]!);
    expect(recovered.rollback()).toBe(true);
    expect(recovered.reservation?.commit()).toBe(false);
    expect(publisher.reserveFlush(initial.ack.subscriptionId)).toBe(oldReservation);
    expect(oldReservation.commit()).toBe(true);
    const afterRollback = publisher.flush(initial.ack.subscriptionId);
    expect(afterRollback).toMatchObject({
      fromSeq: 2,
      toSeq: 3,
    });
    expect(afterRollback?.payload.kind).toBe("deltas");
    if (afterRollback?.payload.kind === "deltas") {
      expect(afterRollback.payload.deltas.length).toBeGreaterThan(0);
    }
  });

  it.each([
    ["null base", { base: null }],
    ["old epoch", { base: { logEpoch: "old", seq: 6 } }],
    ["force snapshot", { base: { logEpoch: "epoch-1", seq: 6 }, forceSnapshot: true }],
  ])("same-sub resync %s returns to the latest snapshot", (_case, request) => {
    const log = makeLog(1);
    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", { now: () => 0 });
    for (const event of log.events) publisher.ingest(event);
    const initial = publisher.subscribe({ connectionId: "mobile" });
    const recovered = publisher.resyncReserved(initial.ack.subscriptionId, request);
    expect(recovered?.ack.mode).toBe("snapshot");
    expect(recovered?.ack.subscriptionId).toBe(initial.ack.subscriptionId);
    expect(recovered?.reservation?.frame).toMatchObject({
      subscriptionId: initial.ack.subscriptionId,
      fromSeq: 0,
      toSeq: log.events.length,
      payload: { kind: "snapshot" },
    });
  });

  it("same-sub aligned resume still sends an empty recovery logical frame to close the flight", () => {
    const log = makeLog(1);
    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", { now: () => 0 });
    for (const event of log.events) publisher.ingest(event);
    const initial = publisher.subscribe({ connectionId: "mobile" });
    const recovered = publisher.resyncReserved(initial.ack.subscriptionId, {
      base: { logEpoch: "epoch-1", seq: log.events.length },
    });
    expect(recovered?.ack.mode).toBe("resume");
    expect(recovered?.reservation?.frame).toMatchObject({
      subscriptionId: initial.ack.subscriptionId,
      fromSeq: log.events.length,
      toSeq: log.events.length,
      payload: { kind: "deltas", deltas: [] },
    });
  });

  it("mobile same-sub resync does not void desktop sibling reservation", () => {
    const log = makeLog(1);
    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", { now: () => 0 });
    publisher.ingest(log.events[0]!);
    const desktop = publisher.subscribe({ connectionId: "desktop", deliveryProfile: "continuous" });
    const mobile = publisher.subscribe({ connectionId: "mobile", deliveryProfile: "replayable" });
    publisher.ingest(log.events[1]!);
    const desktopReservation = publisher.reserveFlush(desktop.ack.subscriptionId);
    const mobileReservation = publisher.reserveFlush(mobile.ack.subscriptionId);

    const recovered = publisher.resyncReserved(mobile.ack.subscriptionId, {
      base: { logEpoch: "epoch-1", seq: 1 },
    });
    expect(mobileReservation?.commit()).toBe(false);
    expect(desktopReservation?.commit()).toBe(true);
    expect(recovered?.reservation?.commit()).toBe(true);
  });

  it("SAT24: Desktop continuous and mobile replayable consume the same complete subagent projection", () => {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, {
      mode: "default",
      contextWindow: 200_000,
    });
    log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 1, input: "parallel derivation" },
      { turnId: "turn-1" },
    );
    for (let index = 1; index <= 7; index += 1) {
      log.push(
        SessionEventType.SubagentSpawned,
        {
          agentId: `agent-${index}`,
          agentType: "Explore",
          childSessionId: `sess-child-${index}`,
          description: `child ${index}`,
          parentToolCallId: `call-${index}`,
          status: "running",
        },
        { turnId: "turn-1" },
      );
    }
    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", {
      now: () => 0,
    });
    for (const event of log.events) publisher.ingest(event);

    const desktop = publisher.subscribe({
      connectionId: "desktop",
      deliveryProfile: "continuous",
    });
    const mobile = publisher.subscribe({
      connectionId: "mobile",
      deliveryProfile: "replayable",
    });
    for (const subscription of [desktop, mobile]) {
      expect(subscription.frame?.payload.kind).toBe("snapshot");
      if (subscription.frame?.payload.kind === "snapshot") {
        expect(subscription.frame.payload.snapshot.subagents?.running).toHaveLength(7);
      }
      expect(subscription.reservation?.commit()).toBe(true);
    }

    const eighth = log.push(
      SessionEventType.SubagentSpawned,
      {
        agentId: "agent-8",
        agentType: "Explore",
        childSessionId: "sess-child-8",
        description: "child 8",
        parentToolCallId: "call-8",
        status: "running",
      },
      { turnId: "turn-1" },
    );
    publisher.ingest(eighth);
    for (const subscription of [desktop, mobile]) {
      const frame = publisher.reserveFlush(subscription.ack.subscriptionId)?.frame;
      expect(frame?.payload.kind).toBe("deltas");
      if (frame?.payload.kind === "deltas") {
        const patch = frame.payload.deltas.find(
          (delta) => delta.op === "state.updated" && delta.patch.subagents,
        );
        expect(patch).toMatchObject({
          op: "state.updated",
          patch: { subagents: { endedTotal: 0 } },
        });
        if (patch?.op === "state.updated") {
          expect(patch.patch.subagents?.running).toHaveLength(8);
        }
      }
    }
  });
});

describe("subscriber bounded buffering and automatic resync", () => {
  function uniqueDeltas(count: number): ConversationDelta[] {
    return Array.from({ length: count }, (_, index) => ({
      op: "row.delta" as const,
      rowId: index + 1,
      path: "text" as const,
      append: "x",
    }));
  }

  function singleDeltaPayloadAtBytes(targetBytes: number): ConversationDelta {
    const empty: ConversationDelta = {
      op: "row.delta",
      rowId: 1,
      path: "text",
      append: "",
    };
    const overhead = utf8JsonByteLength({
      kind: "deltas",
      deltas: [empty],
    });
    expect(overhead).toBeLessThan(targetBytes);
    const delta: ConversationDelta = {
      ...empty,
      append: "x".repeat(targetBytes - overhead),
    };
    expect(utf8JsonByteLength({ kind: "deltas", deltas: [delta] })).toBe(targetBytes);
    return delta;
  }

  it("After coalesce, 500 ops can be buffered, and 501 ops trigger overflow.", () => {
    expect(appendConversationSubscriberBuffer([], uniqueDeltas(500))).toMatchObject({
      kind: "buffered",
      deltas: { length: 500 },
    });
    expect(appendConversationSubscriberBuffer([], uniqueDeltas(501))).toEqual({ kind: "overflow" });
    expect(appendConversationSubscriberBuffer([], uniqueDeltas(501), { maxOps: 501 })).toEqual({
      kind: "overflow",
    });
    expect(() => appendConversationSubscriberBuffer([], uniqueDeltas(1), { maxOps: NaN })).toThrow(
      /non-negative finite/u,
    );
  });

  it("encoded logical payload is exactly 1MiB bufferable, more than one byte overflow", () => {
    const max = PROTOCOL_V4_LIMITS.subscriberBufferMaxBytes;
    expect(appendConversationSubscriberBuffer([], [singleDeltaPayloadAtBytes(max)])).toMatchObject({
      kind: "buffered",
      encodedBytes: max,
    });
    expect(appendConversationSubscriberBuffer([], [singleDeltaPayloadAtBytes(max + 1)])).toEqual({
      kind: "overflow",
    });
    expect(
      appendConversationSubscriberBuffer([], [singleDeltaPayloadAtBytes(max + 1)], {
        maxBytes: max + 1,
      }),
    ).toEqual({ kind: "overflow" });
  });

  /**
   * The backlog exceeds the tail window: 40 turns (about 120 lines) of upserts are all in the buffer, while the wire snapshot only contains
   * The last 60 lines - the buffer is really larger than the snapshot upper bound, and only by downgrading to snapshot can there be any benefit (05 §3).
   */
  function pushBacklogBeyondTailWindow(log: EventLog, publisher: ConversationTopicPublisher): void {
    const firstTurn = log.events.filter(
      (event) => event.type === SessionEventType.TurnStarted,
    ).length;
    for (let index = 1; index <= 40; index += 1) {
      const turnNumber = firstTurn + index;
      const turnId = `backlog-${turnNumber}`;
      publisher.ingest(
        log.push(SessionEventType.TurnStarted, { turnNumber, input: `q${turnNumber}` }, { turnId }),
      );
      publisher.ingest(
        log.push(
          SessionEventType.ModelStreaming,
          { kind: "text_start", delta: "", done: false },
          { turnId },
        ),
      );
      publisher.ingest(
        log.push(
          SessionEventType.ModelStreaming,
          { kind: "text_delta", delta: "y".repeat(200), done: false },
          { turnId },
        ),
      );
      publisher.ingest(
        log.push(
          SessionEventType.TurnComplete,
          { response: "r", tokenCount: 1, toolCallCount: 0, duration: 1, resultType: "success" },
          { turnId },
        ),
      );
    }
  }

  it("The first flush after overflow will automatically send the latest snapshot, and then continue the flow from the new water level.", () => {
    const log = new EventLog();
    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", {
      now: () => 0,
      subscriberBufferMaxBytes: 500,
    });
    publisher.ingest(
      log.push(SessionEventType.SessionCreated, {
        mode: "default",
        contextWindow: 1000,
      }),
    );
    const { ack } = publisher.subscribe({
      connectionId: "conn-1",
      deliveryProfile: "continuous",
    });
    publisher.flush(ack.subscriptionId);

    pushBacklogBeyondTailWindow(log, publisher);
    const started = log.push(
      SessionEventType.TurnStarted,
      { turnNumber: 99, input: "run" },
      { turnId: "turn-1" },
    );
    publisher.ingest(started);
    publisher.ingest(
      log.push(
        SessionEventType.ModelStreaming,
        { kind: "text_start", delta: "", done: false },
        { turnId: "turn-1" },
      ),
    );
    const afterOverflow = log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_delta", delta: "after-overflow", done: false },
      { turnId: "turn-1" },
    );
    publisher.ingest(afterOverflow);

    const recovery = publisher.flush(ack.subscriptionId);
    expect(recovery?.payload.kind).toBe("snapshot");
    expect(recovery?.toSeq).toBe(afterOverflow.sequenceNumber);
    if (recovery?.payload.kind === "snapshot") {
      const rows = recovery.payload.snapshot.rows.window;
      expect(rows.length).toBe(PROTOCOL_V4_LIMITS.snapshotTailWindowRows);
      expect(rows.at(-1)).toMatchObject({ kind: "assistantText", text: "after-overflow" });
    }

    const tail = log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_delta", delta: "tail", done: false },
      { turnId: "turn-1" },
    );
    publisher.ingest(tail);
    const resumed = publisher.flush(ack.subscriptionId);
    expect(resumed?.payload.kind).toBe("deltas");
    expect(resumed?.fromSeq).toBe(afterOverflow.sequenceNumber);
    expect(resumed?.toSeq).toBe(tail.sequenceNumber);
  });

  it("Slow subscriber overflow only gives itself a snapshot, fast subscriber keeps delta", () => {
    const log = new EventLog();
    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", {
      now: () => 0,
      subscriberBufferMaxBytes: 500,
    });
    log.push(SessionEventType.SessionCreated, {
      mode: "default",
      contextWindow: 1000,
    });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "run" }, { turnId: "turn-1" });
    log.push(
      SessionEventType.ModelStreaming,
      { kind: "text_start", delta: "", done: false },
      { turnId: "turn-1" },
    );
    for (const event of log.events) publisher.ingest(event);
    const fast = publisher.subscribe({
      connectionId: "fast",
      deliveryProfile: "continuous",
    });
    const slow = publisher.subscribe({
      connectionId: "slow",
      deliveryProfile: "continuous",
    });

    publisher.flush(fast.ack.subscriptionId);
    publisher.flush(slow.ack.subscriptionId);
    publisher.ingest(
      log.push(
        SessionEventType.TurnComplete,
        { response: "r", tokenCount: 1, toolCallCount: 0, duration: 1, resultType: "success" },
        { turnId: "turn-1" },
      ),
    );
    const fastKinds: string[] = [];
    const ingest = publisher.ingest.bind(publisher);
    // Fast flushes every event; slow never flushes, and the backlog exceeds the tail window.
    publisher.ingest = (event) => {
      ingest(event);
      const frame = publisher.flush(fast.ack.subscriptionId);
      if (frame) fastKinds.push(frame.payload.kind);
    };
    pushBacklogBeyondTailWindow(log, publisher);

    expect(fastKinds.length).toBeGreaterThan(0);
    expect(fastKinds.every((kind) => kind === "deltas")).toBe(true);
    expect(publisher.flush(slow.ack.subscriptionId)?.payload.kind).toBe("snapshot");
  });

  it("Byte upper limit = min(max(lower limit, snapshot upper limit), 16MiB - 64KiB)", () => {
    const floor = PROTOCOL_V4_LIMITS.subscriberBufferMaxBytes;
    const cap = PROTOCOL_V4_LIMITS.logicalFrameAssemblyMaxBytes - PROJECTION_TERMINAL_RESERVE_BYTES;
    expect(conversationSubscriberBufferByteLimit(floor, 0)).toBe(floor);
    expect(conversationSubscriberBufferByteLimit(floor, floor - 1)).toBe(floor);
    expect(conversationSubscriberBufferByteLimit(floor, 3 * floor)).toBe(3 * floor);
    expect(conversationSubscriberBufferByteLimit(floor, cap + 1)).toBe(cap);
    expect(conversationSubscriberBufferByteLimit(500, 2_000)).toBe(2_000);

    const big = singleDeltaPayloadAtBytes(3 * floor);
    expect(appendConversationSubscriberBuffer([], [big])).toEqual({ kind: "overflow" });
    expect(
      appendConversationSubscriberBuffer([], [big], { snapshotBytesUpperBound: 3 * floor }),
    ).toMatchObject({ kind: "buffered", encodedBytes: 3 * floor });
    expect(
      appendConversationSubscriberBuffer([], [big], { snapshotBytesUpperBound: 3 * floor - 1 }),
    ).toEqual({ kind: "overflow" });
  });

  /**
   * Long session regression (actual measurement on 2026-09-30): 3MiB bash output of this type of single large delta exceeds the 1MiB lower limit.
   * The old rules are downgraded to snapshot → the client replaces the entire history and loses history → turn navigator and re-paging in full every round.
   * The snapshot will only be larger (the same line is still in the tail window), so deltas must continue to be sent.
   */
  it("A single large delta exceeds 1MiB but does not exceed the snapshot upper bound: continue to send deltas, final state ≡ full replay", () => {
    const log = makeLog(2);
    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", { now: () => 0 });
    const store = { seq: 0, snapshot: null as ConversationSnapshot | null };
    for (const event of log.events) publisher.ingest(event);
    const { ack, frame } = publisher.subscribe({
      connectionId: "conn-1",
      deliveryProfile: "continuous",
    });
    clientApply(store, frame!);

    const turnId = "turn-big";
    for (const event of [
      log.push(SessionEventType.TurnStarted, { turnNumber: 3, input: "big" }, { turnId }),
      log.push(
        SessionEventType.ModelStreaming,
        { kind: "text_start", delta: "", done: false },
        { turnId },
      ),
      log.push(
        SessionEventType.ModelStreaming,
        {
          kind: "text_delta",
          delta: "x".repeat(PROTOCOL_V4_LIMITS.subscriberBufferMaxBytes + 512 * 1024),
          done: false,
        },
        { turnId },
      ),
    ]) {
      publisher.ingest(event);
    }
    const bigFrame = publisher.flush(ack.subscriptionId)!;
    expect(bigFrame.payload.kind).toBe("deltas");
    expect(utf8JsonByteLength(bigFrame.payload)).toBeGreaterThan(
      PROTOCOL_V4_LIMITS.subscriberBufferMaxBytes,
    );
    clientApply(store, bigFrame);

    const complete = log.push(
      SessionEventType.TurnComplete,
      { response: "r", tokenCount: 1, toolCallCount: 0, duration: 1, resultType: "success" },
      { turnId },
    );
    publisher.ingest(complete);
    const next = publisher.flush(ack.subscriptionId)!;
    expect(next.payload.kind).toBe("deltas");
    clientApply(store, next);
    expect(store.seq).toBe(complete.sequenceNumber);
    expect(store.snapshot).toEqual(authoritativeSnapshot(log.events));
  });

  it("profile filter is executed before counting. The filtered delta does not occupy op but seq continues to advance.", () => {
    const log = new EventLog();
    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", {
      now: () => 0,
      subscriberBufferMaxOps: 0,
    });
    log.push(SessionEventType.SessionCreated, {
      mode: "default",
      contextWindow: 1000,
    });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "write" }, { turnId: "turn-1" });
    log.push(
      SessionEventType.ModelStreaming,
      {
        kind: "tool_input_start",
        delta: "",
        done: false,
        toolCallId: "tc-1",
        toolName: "Write",
      },
      { turnId: "turn-1" },
    );
    for (const event of log.events) publisher.ingest(event);
    const { ack } = publisher.subscribe({ connectionId: "replayable" });

    const filtered = log.push(
      SessionEventType.ModelStreaming,
      {
        kind: "tool_input_delta",
        delta: '{"file_path":"a.ts"}',
        done: false,
        toolCallId: "tc-1",
      },
      { turnId: "turn-1" },
    );
    publisher.ingest(filtered);
    const frame = publisher.flush(ack.subscriptionId);
    expect(frame?.payload).toEqual({ kind: "deltas", deltas: [] });
    expect(frame?.toSeq).toBe(filtered.sequenceNumber);
  });
});

// ── M5④ R-06: snapshot tail window + rows/range cursor paging ──
// Golden invariant: truncate the window of the snapshot, fill in rows/range pages, and replay in full
// The rows.window is consistent byte-for-byte (same projection of data source, guaranteed by construction; independent replay cross-validation here).
describe("rows/range cursor paging (R-06)", () => {
  // 3 lines per turn (turnHeader+userInput+assistantText); 30 turns = 90 lines > 60.
  const TURNS = 30;

  function longPublisher(): {
    publisher: ConversationTopicPublisher;
    log: EventLog;
  } {
    const log = makeLog(TURNS);
    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", {
      now: () => 0,
    });
    for (const event of log.events) publisher.ingest(event);
    return { publisher, log };
  }

  it("The super-window session snapshot only takes the last 60 rows; totalCount/firstRowId retains the full order caliber", () => {
    const { publisher, log } = longPublisher();
    const full = authoritativeSnapshot(log.events);
    expect(full.rows.window.length).toBeGreaterThan(60);

    const { frame } = publisher.subscribe({ connectionId: "conn-1" });
    expect(frame!.payload.kind).toBe("snapshot");
    const wire = frame!.payload.kind === "snapshot" ? frame!.payload.snapshot : null;
    expect(wire!.rows.window.length).toBe(60);
    expect(wire!.rows.totalCount).toBe(full.rows.totalCount);
    expect(wire!.rows.firstRowId).toBe(full.rows.firstRowId);
    // Tail window = last 60 lines of full replay (byte-for-byte consistency).
    expect(wire!.rows.window).toEqual(full.rows.window.slice(-60));
    // Area A is not affected by truncation.
    expect({ ...wire!, rows: full.rows }).toEqual(full);
  });

  it("loadOlder golden path: rows/range each page + tail window ≡ full replay (byte by byte)", () => {
    const { publisher, log } = longPublisher();
    const full = authoritativeSnapshot(log.events);
    const { frame } = publisher.subscribe({ connectionId: "conn-1" });
    const wire = frame!.payload.kind === "snapshot" ? frame!.payload.snapshot : null;

    // Simulate client loadOlder: Use the window's first line as the cursor to move up page by page until hasMore=false.
    let window = [...wire!.rows.window];
    let guard = 0;
    for (;;) {
      expect(guard++).toBeLessThan(20);
      const first = window[0]!;
      if (first.rowId === wire!.rows.firstRowId) break;
      const page = publisher.getRowsRange({
        beforeRowId: first.rowId,
        limit: 10,
      });
      expect(page.atLogEpoch).toBe("epoch-1");
      expect(page.atSeq).toBe(full.seq);
      expect(page.atRevision).toBe(full.revision);
      // In page rowId ascending order and all < cursor.
      for (let i = 0; i < page.rows.length; i++) {
        expect(page.rows[i]!.rowId).toBeLessThan(first.rowId);
        if (i > 0) {
          expect(page.rows[i]!.rowId).toBeGreaterThan(page.rows[i - 1]!.rowId);
        }
      }
      window = [...page.rows, ...window];
      if (!page.hasMore) {
        expect(window[0]!.rowId).toBe(wire!.rows.firstRowId);
      }
    }
    // Golden assertion: The padded window is consistent with the full eviction bytes.
    expect(JSON.stringify(window)).toBe(JSON.stringify(full.rows.window));
  });

  it("beforeRowId default = from tail to forward", () => {
    const { publisher, log } = longPublisher();
    const full = authoritativeSnapshot(log.events);

    const tail = publisher.getRowsRange({ limit: 5 });
    expect(tail.rows).toEqual(full.rows.window.slice(-5));
    expect(tail.hasMore).toBe(true);
  });

  it("Reached top: beforeRowId = first row in total order → empty page hasMore=false", () => {
    const { publisher } = longPublisher();
    const snapshot = publisher.getSnapshot();
    const page = publisher.getRowsRange({
      beforeRowId: snapshot.rows.firstRowId!,
      limit: 10,
    });
    expect(page.rows).toEqual([]);
    expect(page.hasMore).toBe(false);
  });

  it("Short session (≤60 lines) snapshot is not truncated and behaves the same as before", () => {
    const log = makeLog(2);
    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", {
      now: () => 0,
    });
    for (const event of log.events) publisher.ingest(event);
    const { frame } = publisher.subscribe({ connectionId: "conn-1" });
    const wire = frame!.payload.kind === "snapshot" ? frame!.payload.snapshot : null;
    expect(wire).toEqual(authoritativeSnapshot(log.events));
  });
});

describe("HK08 Hook lifecycle product delivery boundary", () => {
  const descriptor = {
    clientVisible: true as const,
    sourceKind: "user" as const,
    sourcePath: "/Users/example/.pixcode/cli/config.json",
    executionType: "command" as const,
    executionMode: "foreground" as const,
    commandDisplay: "./hooks/check.sh",
    timeoutMs: 5_000,
  };

  function hookLifecycleLog(): EventLog {
    const log = new EventLog();
    log.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 1_000 });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "run" }, { turnId: "turn-1" });
    log.push(
      SessionEventType.HookRunStarted,
      {
        descriptor,
        hookEventName: "UserPromptSubmit",
        hookIndex: 0,
        hookCount: 1,
        hookInvocationId: "hook-invocation-1",
        hookRunId: "hook-run-1",
        startedAt: 1_700_000_003_000,
      },
      { turnId: "turn-1" },
    );
    log.push(
      SessionEventType.HookRunCompleted,
      {
        descriptor,
        durationMs: 25,
        hookEventName: "UserPromptSubmit",
        hookIndex: 0,
        hookCount: 1,
        hookInvocationId: "hook-invocation-1",
        hookRunId: "hook-run-1",
        outcome: "success",
        startedAt: 1_700_000_003_000,
      },
      { turnId: "turn-1" },
    );
    return log;
  }

  it.each(["continuous", "replayable"] as const)(
    "%s snapshot(W) + resume(W,current] matches the full safe Hook projection",
    (deliveryProfile) => {
      const log = hookLifecycleLog();
      const publisher = new ConversationTopicPublisher("session-1", "epoch-1", {
        now: () => 1_700_000_999_000,
      });
      const store = { seq: 0, snapshot: null as ConversationSnapshot | null };

      for (const event of log.events.slice(0, 3)) publisher.ingest(event);
      const initial = publisher.subscribe({
        connectionId: `${deliveryProfile}-initial`,
        deliveryProfile,
      });
      expect(initial.ack.mode).toBe("snapshot");
      clientApply(store, initial.frame!);
      publisher.unsubscribe(initial.ack.subscriptionId);

      publisher.ingest(log.events[3]!);
      const resumed = publisher.subscribe({
        connectionId: `${deliveryProfile}-resume`,
        deliveryProfile,
        base: { logEpoch: "epoch-1", seq: store.seq },
      });
      expect(resumed.ack.mode).toBe("resume");
      clientApply(store, resumed.frame!);

      const fullFrame = publisher.subscribe({
        connectionId: `${deliveryProfile}-full`,
        deliveryProfile,
      }).frame!;
      expect(fullFrame.payload.kind).toBe("snapshot");
      if (fullFrame.payload.kind !== "snapshot") throw new Error("expected snapshot");
      expect(store.snapshot).toEqual(fullFrame.payload.snapshot);
      expect(store.snapshot?.rows.window.some((row) => row.kind === "hookInvocation")).toBe(true);
      expect(JSON.stringify(store.snapshot)).not.toMatch(/commandDisplay|sourcePath/u);
    },
  );

  it("delivers the same safe summary through live, resume, snapshot, and rows/range", () => {
    const log = hookLifecycleLog();
    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", {
      now: () => 1_700_000_999_000,
    });
    for (const event of log.events.slice(0, 2)) publisher.ingest(event);
    const desktop = publisher.subscribe({
      connectionId: "desktop",
      deliveryProfile: "continuous",
    });
    const replayable = publisher.subscribe({
      connectionId: "web",
      deliveryProfile: "replayable",
    });

    publisher.ingest(log.events[2]!);
    const desktopLive = publisher.flush(desktop.ack.subscriptionId);
    const replayableLive = publisher.flush(replayable.ack.subscriptionId);
    expect(desktopLive?.payload.kind).toBe("deltas");
    expect(
      desktopLive?.payload.kind === "deltas"
        ? desktopLive.payload.deltas.some(
            (delta) => delta.op === "row.appended" && delta.row.kind === "hookInvocation",
          )
        : false,
    ).toBe(true);
    expect(
      replayableLive?.payload.kind === "deltas"
        ? replayableLive.payload.deltas.some(
            (delta) =>
              (delta.op === "row.appended" || delta.op === "row.upserted") &&
              delta.row.kind === "hookInvocation",
          )
        : true,
    ).toBe(true);
    expect(replayableLive?.toSeq).toBe(log.events[2]!.sequenceNumber);

    publisher.ingest(log.events[3]!);
    publisher.unsubscribe(desktop.ack.subscriptionId);
    publisher.unsubscribe(replayable.ack.subscriptionId);
    const desktopResume = publisher.subscribe({
      connectionId: "desktop-resume",
      deliveryProfile: "continuous",
      base: { logEpoch: "epoch-1", seq: 2 },
    });
    const replayableResume = publisher.subscribe({
      connectionId: "web-resume",
      deliveryProfile: "replayable",
      base: { logEpoch: "epoch-1", seq: 2 },
    });
    expect(desktopResume.frame?.payload.kind).toBe("deltas");
    expect(
      desktopResume.frame?.payload.kind === "deltas"
        ? desktopResume.frame.payload.deltas.some(
            (delta) =>
              (delta.op === "row.appended" || delta.op === "row.upserted") &&
              delta.row.kind === "hookInvocation",
          )
        : false,
    ).toBe(true);
    expect(
      replayableResume.frame?.payload.kind === "deltas"
        ? replayableResume.frame.payload.deltas.some(
            (delta) =>
              (delta.op === "row.appended" || delta.op === "row.upserted") &&
              delta.row.kind === "hookInvocation",
          )
        : true,
    ).toBe(true);
    expect(replayableResume.frame?.toSeq).toBe(log.events[3]!.sequenceNumber);

    const desktopSnapshot = publisher.subscribe({
      connectionId: "desktop-snapshot",
      deliveryProfile: "continuous",
    }).frame;
    const webSnapshot = publisher.subscribe({
      connectionId: "web-snapshot",
      deliveryProfile: "replayable",
    }).frame;
    expect(
      desktopSnapshot?.payload.kind === "snapshot"
        ? desktopSnapshot.payload.snapshot.rows.window.some((row) => row.kind === "hookInvocation")
        : false,
    ).toBe(true);
    expect(
      webSnapshot?.payload.kind === "snapshot"
        ? webSnapshot.payload.snapshot.rows.window.some((row) => row.kind === "hookInvocation")
        : true,
    ).toBe(true);
    if (desktopSnapshot?.payload.kind === "snapshot" && webSnapshot?.payload.kind === "snapshot") {
      expect(desktopSnapshot.payload.snapshot.rows.totalCount).toBe(
        webSnapshot.payload.snapshot.rows.totalCount,
      );
    }

    expect(
      publisher
        .getRowsRange({ limit: 100 }, "continuous")
        .rows.some((row) => row.kind === "hookInvocation"),
    ).toBe(true);
    expect(
      publisher
        .getRowsRange({ limit: 100 }, "replayable")
        .rows.some((row) => row.kind === "hookInvocation"),
    ).toBe(true);
    expect(
      publisher.getRowsRange({ limit: 100 }).rows.some((row) => row.kind === "hookInvocation"),
    ).toBe(true);
  });
});

describe("Session Plan Catalog (S13-S15)", () => {
  it("Only return the ExitPlanMode that the current branch has ended and contains the main text, the latest first", () => {
    const log = new EventLog();
    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", {
      now: () => 0,
    });
    const turnId = "turn-plan-directory";
    const ingest = (event: SessionEvent) => publisher.ingest(event);
    ingest(log.push(SessionEventType.SessionCreated, { mode: "default" }));
    ingest(log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "write the plan" }, { turnId }));

    const schedulePlan = (toolCallId: string, plan: string) => {
      ingest(
        log.push(
          SessionEventType.ModelStreaming,
          {
            kind: "tool_input_start",
            delta: "",
            done: false,
            toolCallId,
            toolName: "ExitPlanMode",
          },
          { turnId },
        ),
      );
      ingest(
        log.push(
          SessionEventType.ToolCallScheduled,
          {
            toolCallId,
            toolName: "ExitPlanMode",
            input: { plan },
            schedule: { parallelGroups: [[toolCallId]], executionOrder: [toolCallId] },
          },
          { turnId },
        ),
      );
    };

    schedulePlan("plan-success", "# successful plan");
    ingest(
      log.push(
        SessionEventType.ToolCallResult,
        {
          toolCallId: "plan-success",
          result: { success: true, content: "done" },
          duration: 10,
        },
        { turnId },
      ),
    );
    schedulePlan("plan-error", "# failed plan");
    ingest(
      log.push(
        SessionEventType.ToolCallError,
        {
          toolCallId: "plan-error",
          error: { type: "fault.test", message: "failed" },
        },
        { turnId },
      ),
    );
    schedulePlan("plan-cancelled", "# cancelled plan");

    expect(publisher.getPlans().plans.map((row) => row.toolCallId)).toEqual([
      "plan-error",
      "plan-success",
    ]);

    ingest(
      log.push(
        SessionEventType.TurnComplete,
        {
          response: "",
          tokenCount: 0,
          toolCallCount: 3,
          duration: 20,
          resultType: "cancelled",
        },
        { turnId },
      ),
    );
    const result = publisher.getPlans();
    expect(result.plans.map((row) => [row.toolCallId, row.status])).toEqual([
      ["plan-cancelled", "cancelled"],
      ["plan-error", "error"],
      ["plan-success", "success"],
    ]);
    expect(result.atSeq).toBe(log.events.at(-1)?.sequenceNumber);
    expect(result.atLogEpoch).toBe("epoch-1");
  });

  it("Schedule earlier than wire snapshot tail but still return from full projection", () => {
    const log = new EventLog();
    const turnId = "turn-early-plan";
    log.push(SessionEventType.SessionCreated, { mode: "default" });
    log.push(SessionEventType.TurnStarted, { turnNumber: 1, input: "early plan" }, { turnId });
    log.push(
      SessionEventType.ModelStreaming,
      {
        kind: "tool_input_start",
        delta: "",
        done: false,
        toolCallId: "early-plan",
        toolName: "ExitPlanMode",
      },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallScheduled,
      {
        toolCallId: "early-plan",
        toolName: "ExitPlanMode",
        input: { plan: "# plan before the tail window" },
        schedule: { parallelGroups: [["early-plan"]], executionOrder: ["early-plan"] },
      },
      { turnId },
    );
    log.push(
      SessionEventType.ToolCallResult,
      {
        toolCallId: "early-plan",
        result: { success: true, content: "done" },
        duration: 10,
      },
      { turnId },
    );
    log.push(
      SessionEventType.TurnComplete,
      {
        response: "",
        tokenCount: 0,
        toolCallCount: 1,
        duration: 20,
        resultType: "success",
      },
      { turnId },
    );
    for (let turn = 2; turn <= 32; turn += 1) turnEvents(log, turn);

    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", {
      now: () => 0,
    });
    for (const event of log.events) publisher.ingest(event);
    const initial = publisher.subscribe({ connectionId: "wire-tail" }).frame;
    const wireRows =
      initial?.payload.kind === "snapshot" ? initial.payload.snapshot.rows.window : [];

    expect(wireRows).toHaveLength(PROTOCOL_V4_LIMITS.snapshotTailWindowRows);
    expect(wireRows.some((row) => row.kind === "toolCall" && row.toolCallId === "early-plan")).toBe(
      false,
    );
    expect(publisher.getPlans().plans.map((row) => row.toolCallId)).toEqual(["early-plan"]);
  });
});
