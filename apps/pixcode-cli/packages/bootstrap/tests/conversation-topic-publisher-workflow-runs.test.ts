// ConversationTopicPublisher × workflowRuns key level increment (DESIGN §5/§6).
// What this set nails is the dividing line of **per subscriber encoding**: the same retention log, recognizing incremental connection collection `workflowRun.*`,
// The unrecognizable generation of collation key patch + old world cropping. The consequences of going on the wrong side are not "slower" - old clients encounter unknown ops
// The entire frame will fail to parse, and when 257 nodes are encountered, the entire frame will fail to parse. In both cases, the subscription will be silent from now on.
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type {
  EventId,
  SessionEvent,
  SessionEventType as SessionEventTypeUnion,
  SessionId,
  TraceId,
} from "@pixcode/contracts";
import { SessionEventType } from "@pixcode/contracts";
import type {
  ConversationDelta,
  ConversationSnapshot,
  ConversationTopicFrame,
  WorkflowRunsState,
} from "@pixcode/shared/pixcode-protocol-v4";
import {
  PROTOCOL_V4_LIMITS,
  WORKFLOW_RUNS_LEGACY_LIMITS,
  WORKFLOW_RUNS_LIMITS,
  applyConversationDeltas,
  conversationTopicFrameSchema,
  workflowRunActorSchema,
  workflowRunNodeSchema,
  workflowRunSchema,
  workflowRunsStateSchema,
} from "@pixcode/shared/pixcode-protocol-v4";
import {
  ConversationTopicPublisher,
  PROJECTION_TERMINAL_RESERVE_BYTES,
  ProductProjection,
} from "../src/pixcode-protocol-v4/index.js";

const RUN_ID = "dwfrun-1";

/**
 * The schema in the old consumer binary: actors/nodes bounds 256.
 *
 * Come out of the current schema `.extend` instead of copying it by hand - copying the run field table by hand is exactly the shape of the 2026-09-04 accident.
 * It has only one responsibility here: to prove that clipping is not "looking shorter", but that the old parser can really tolerate it.
 */
const legacyWorkflowRunsStateSchema = workflowRunsStateSchema.extend({
  runs: z
    .array(
      workflowRunSchema.extend({
        actors: z.array(workflowRunActorSchema).max(WORKFLOW_RUNS_LEGACY_LIMITS.maxActors),
        nodes: z.array(workflowRunNodeSchema).max(WORKFLOW_RUNS_LEGACY_LIMITS.maxNodes),
      }),
    )
    .max(WORKFLOW_RUNS_LIMITS.maxRuns),
});

class EventLog {
  private seq = 0;
  private progressSequence = -1;
  readonly events: SessionEvent[] = [];

  push(type: SessionEventTypeUnion, payload: unknown): SessionEvent {
    this.seq += 1;
    const event: SessionEvent = {
      id: `event-${this.seq}` as EventId,
      sessionId: "session-1" as SessionId,
      type,
      timestamp: new Date(1_700_000_000_000 + this.seq * 1000),
      traceId: "trace-1" as TraceId,
      sequenceNumber: this.seq,
      payload,
    };
    this.events.push(event);
    return event;
  }

  progress(eventType: string, payload: Record<string, unknown>): SessionEvent {
    this.progressSequence += 1;
    return this.push(SessionEventType.DynamicWorkflowRunProgress, {
      runId: RUN_ID,
      toolCallId: "tc-1",
      sequence: this.progressSequence,
      eventType,
      payload,
    });
  }

  started(): SessionEvent {
    this.push(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
    return this.progress("run-started", { runId: RUN_ID, caps: { maxConcurrency: 4 } });
  }

  /** `count` different instances are queued once each - the smallest form of wide fan-out. */
  fanOut(count: number): void {
    for (let ordinal = 1; ordinal <= count; ordinal += 1) {
      this.progress("node-queued", { instance: { siteId: "ask#1", ordinal }, kind: "ask" });
    }
  }
}

function publisherWith(events: readonly SessionEvent[]): ConversationTopicPublisher {
  const publisher = new ConversationTopicPublisher("session-1", "epoch-1", { now: () => 0 });
  for (const event of events) publisher.ingest(event);
  return publisher;
}

function snapshotOf(frame: ConversationTopicFrame | null): ConversationSnapshot {
  expect(frame?.payload.kind).toBe("snapshot");
  return (frame!.payload as { kind: "snapshot"; snapshot: ConversationSnapshot }).snapshot;
}

function deltasOf(frame: ConversationTopicFrame | null): ConversationDelta[] {
  expect(frame?.payload.kind).toBe("deltas");
  return (frame!.payload as { kind: "deltas"; deltas: ConversationDelta[] }).deltas;
}

describe("Encoding per subscriber: incremental vs old consumer", () => {
  it("The same batch of events: the recognized incremental connection receives workflowRun.*, and the old connection receives an integer patch", () => {
    const log = new EventLog();
    log.started();
    const publisher = publisherWith(log.events);
    publisher.subscribe({ connectionId: "modern", workflowRunDeltas: true });
    publisher.subscribe({ connectionId: "legacy" });

    publisher.ingest(log.progress("node-queued", { instance: { siteId: "ask#1", ordinal: 1 } }));
    publisher.ingest(
      log.progress("node-dispatched", { instance: { siteId: "ask#1", ordinal: 1 } }),
    );

    const modern = deltasOf(publisher.flush("sub-epoch-1-1"));
    const legacy = deltasOf(publisher.flush("sub-epoch-1-2"));

    expect(modern.map((delta) => delta.op)).toEqual(["workflowRun.updated"]);
    expect((modern[0] as { runId: string }).runId).toBe(RUN_ID);
    expect(legacy.map((delta) => delta.op)).toEqual(["state.updated"]);
    expect(
      (legacy[0] as { patch: { workflowRuns?: WorkflowRunsState } }).patch.workflowRuns?.runs[0]
        ?.nodes,
    ).toHaveLength(1);
  });

  it("The **snapshot** frame of the old subscriber is cropped to the old boundary and truncated; the incremental subscriber gets the full amount", () => {
    const log = new EventLog();
    log.started();
    log.fanOut(WORKFLOW_RUNS_LEGACY_LIMITS.maxNodes + 44);
    const publisher = publisherWith(log.events);

    const modern = snapshotOf(
      publisher.subscribe({ connectionId: "modern", workflowRunDeltas: true }).frame,
    );
    const legacy = snapshotOf(publisher.subscribe({ connectionId: "legacy" }).frame);

    expect(modern.workflowRuns?.runs[0]?.nodes).toHaveLength(
      WORKFLOW_RUNS_LEGACY_LIMITS.maxNodes + 44,
    );
    expect(modern.workflowRuns?.runs[0]?.truncated).toBeUndefined();
    expect(legacy.workflowRuns?.runs[0]?.nodes).toHaveLength(WORKFLOW_RUNS_LEGACY_LIMITS.maxNodes);
    expect(legacy.workflowRuns?.runs[0]?.truncated).toBe(true);

    // Cutting is not "shorter": if you don't cut it, the old parser will reject it in its entirety, and that subscription will be silent from now on.
    expect(legacyWorkflowRunsStateSchema.safeParse(legacy.workflowRuns).success).toBe(true);
    expect(legacyWorkflowRunsStateSchema.safeParse(modern.workflowRuns).success).toBe(false);
  });

  it("Resume playback of old subscribers: the historical increments in the log are folded into a **current** whole key patch", () => {
    const log = new EventLog();
    log.started();
    const publisher = publisherWith(log.events);
    const base = { logEpoch: "epoch-1", seq: publisher.getSnapshot().seq };
    log.fanOut(12);
    for (const event of log.events.slice(-12)) publisher.ingest(event);

    const legacy = deltasOf(publisher.subscribe({ connectionId: "legacy", base }).frame);
    expect(legacy.map((delta) => delta.op)).toEqual(["state.updated"]);
    const patched = (legacy[0] as { patch: { workflowRuns?: WorkflowRunsState } }).patch
      .workflowRuns;
    // Intermediate states are skipped and the final state is the same - the same thing coalesce does every day.
    expect(patched?.runs[0]?.nodes).toHaveLength(12);
    expect(patched?.revision).toBe(publisher.getSnapshot().workflowRuns?.revision);

    const modern = deltasOf(
      publisher.subscribe({ connectionId: "modern", base, workflowRunDeltas: true }).frame,
    );
    // The 12 events of the incremental subscriber are merged into one by rule 6 (the same as the runId and merged to the earliest one).
    expect(modern.map((delta) => delta.op)).toEqual(["workflowRun.updated"]);
    expect((modern[0] as { nodes?: unknown[] }).nodes).toHaveLength(12);
  });

  it("Snapshots issued by overflow and downgrade are also cropped by subscriber (the recovery path of the old subscriber cannot be wider)", () => {
    const log = new EventLog();
    log.started();
    log.fanOut(WORKFLOW_RUNS_LEGACY_LIMITS.maxNodes + 8);
    const publisher = publisherWith(log.events);
    publisher.subscribe({ connectionId: "legacy" });
    const recovered = snapshotOf(publisher.resync("sub-epoch-1-1"));
    expect(recovered.workflowRuns?.runs[0]?.nodes).toHaveLength(
      WORKFLOW_RUNS_LEGACY_LIMITS.maxNodes,
    );
    expect(legacyWorkflowRunsStateSchema.safeParse(recovered.workflowRuns).success).toBe(true);
  });
});

describe("Fan-out width and subscriber op upper bound", () => {
  /**
   * Before the transformation, there were 600 whole-key patches (adjacent ones will be merged, but each one contains the entire table); after the transformation, there were 600 key-level increments.
   * Merged into single digits via coalesce rule 6. Hard upper bound on ops of 600 > 500, so naive encoding of "one op per instance"
   * It will be translated here as overflow → full snapshot, which is worse than before the transformation. This one is to guard against that one.
   */
  it("600 fan-outs within a flush window: the number of incremental subscriber ops is far below the 500 hard upper bound", () => {
    const log = new EventLog();
    log.started();
    const publisher = publisherWith(log.events);
    publisher.subscribe({ connectionId: "modern", workflowRunDeltas: true });
    publisher.flush("sub-epoch-1-1");

    log.fanOut(600);
    for (const event of log.events.slice(-600)) publisher.ingest(event);

    const frame = publisher.flush("sub-epoch-1-1");
    const deltas = deltasOf(frame);
    expect(deltas.length).toBeLessThan(10);
    expect(deltas.length).toBeLessThan(PROTOCOL_V4_LIMITS.subscriberBufferMaxOps);
    expect(() => conversationTopicFrameSchema.parse(frame)).not.toThrow();
    // 600 instances are entered into the table one after another (the limit is 1024).
    expect(publisher.getSnapshot().workflowRuns?.runs[0]?.nodes).toHaveLength(600);
  });
});

describe("ingest fast path", () => {
  /** The conservative upper bound is a private field; what this group asserts is its **direction** and **self-correction**, and no other observation surface. */
  function upperBoundOf(publisher: ConversationTopicPublisher): number {
    return (publisher as unknown as { wireSnapshotBytesUpperBound: number })
      .wireSnapshotBytesUpperBound;
  }

  function setUpperBound(publisher: ConversationTopicPublisher, value: number): void {
    (publisher as unknown as { wireSnapshotBytesUpperBound: number }).wireSnapshotBytesUpperBound =
      value;
  }

  /** Private measurement entry: This assertion is that "the entire snapshot has not been serialized again", and there is no other observation surface. */
  function spyOnExactMeasurement(publisher: ConversationTopicPublisher) {
    return vi.spyOn(
      publisher as unknown as {
        measureWireSnapshotBytes: (snapshot: ConversationSnapshot) => number;
      },
      "measureWireSnapshotBytes",
    );
  }

  it("Events that only generate key-level increments no longer measure the entire snapshot", () => {
    const log = new EventLog();
    log.started();
    const publisher = publisherWith(log.events);
    const measure = spyOnExactMeasurement(publisher);

    publisher.ingest(log.progress("node-queued", { instance: { siteId: "ask#1", ordinal: 1 } }));
    publisher.ingest(
      log.progress("node-dispatched", { instance: { siteId: "ask#1", ordinal: 1 } }),
    );

    expect(measure).not.toHaveBeenCalled();
    measure.mockRestore();
  });

  /**
   * An event that does not produce a delta (reduction determines the replay of the same event) all changes to the snapshot is the `seq` number.
   * Letting it fall back to the exact path is equivalent to paying a full serialization for "nothing happened".
   */
  it("Idempotent replay does not produce delta at all, nor does it measure the entire snapshot.", () => {
    const log = new EventLog();
    log.started();
    const queued = log.progress("node-queued", { instance: { siteId: "ask#1", ordinal: 1 } });
    const publisher = publisherWith([...log.events]);
    const measure = spyOnExactMeasurement(publisher);

    publisher.ingest(queued);

    expect(measure).not.toHaveBeenCalled();
    measure.mockRestore();
    expect(publisher.getSnapshot().workflowRuns?.runs[0]?.nodes).toHaveLength(1);
  });

  /**
   * The criterion is "each item is a key-level increment", and the empty batch **empties** this criterion - so this fast path is outside of dwf according to type
   * Also applicable: any event that reduces to zero delta only changes `seq`. Deliberately not narrowed down to DynamicWorkflowRunProgress:
   * That would be a restriction imposed to look conservative, but the argument has nothing to do with dwf (the argument relies on "zero deltas", not event types).
   *
   * Security does not rely on this criterion alone: ​​accept it quickly and pass it `upper bound + increase <= gate`, so it really sticks 16MiB it remains the same
   * Fall back to the exact path and throw ProjectionPayloadTooLargeError as usual.
   */
  it("Zero delta events for non-dwf also do not measure the entire snapshot", () => {
    const publisher = new ConversationTopicPublisher("session-1", "epoch-1", { now: () => 0 });
    const log = new EventLog();
    const measure = spyOnExactMeasurement(publisher);

    // draft semantics: SessionCreated intentionally does not produce visible delta.
    const created = log.push(SessionEventType.SessionCreated, {
      mode: "default",
      contextWindow: 200_000,
    });
    publisher.ingest(created);

    expect(measure).not.toHaveBeenCalled();
    measure.mockRestore();
    expect(upperBoundOf(publisher)).toBeGreaterThanOrEqual(publisher.getWireSnapshotLogicalBytes());
  });

  it("Non-dwf events still take the exact path and reset the conservative upper bound back to the exact value", () => {
    const log = new EventLog();
    log.started();
    const publisher = publisherWith(log.events);
    publisher.ingest(log.progress("node-queued", { instance: { siteId: "ask#1", ordinal: 1 } }));
    const measure = spyOnExactMeasurement(publisher);

    publisher.ingest(
      log.push(SessionEventType.SessionTitleUpdated, { title: "reset the upper bound", source: "user" }),
    );

    expect(measure).toHaveBeenCalled();
    measure.mockRestore();
    expect(upperBoundOf(publisher)).toBe(publisher.getWireSnapshotLogicalBytes());
  });

  /**
   * The fast path only adds, not subtracts, so it **must** drift upward: the number of bytes of an op is much larger than the few words it makes the snapshot longer.
   * This nail is that the direction of drift is always safe (upper bound ≥ precise value, the 16MiB gate will not be considered loose).
   */
  it("After a series of fast path events, the conservative upper bound is still no less than the exact number of bytes", () => {
    const log = new EventLog();
    log.started();
    const publisher = publisherWith(log.events);
    log.fanOut(120);
    for (const event of log.events.slice(-120)) publisher.ingest(event);
    for (let ordinal = 1; ordinal <= 120; ordinal += 1) {
      publisher.ingest(
        log.progress("node-settled", { instance: { siteId: "ask#1", ordinal }, outcome: "ok" }),
      );
    }

    const exact = publisher.getWireSnapshotLogicalBytes();
    expect(exact).toBeGreaterThan(0);
    expect(upperBoundOf(publisher)).toBeGreaterThanOrEqual(exact);
  });

  /**
   * The other half of the drift: it must be **taken back**. Push the upper bound to the edge of the gate (the real snapshot is still small), the next event
   * The fast path criterion no longer holds, so an accurate measurement is made and the upper bound is reset to the true value - rather than a very small run
   * Judged as exceeding the limit. Without this self-correction, the upper bound will only rise and never fall. Sooner or later, long-running conversations will be choked to death by your own conservative estimates.
   */
  it("When the upper limit drifts to the edge of the gate, the next event is accurately remeasured and recovered, without misjudgment of exceeding the limit.", () => {
    const log = new EventLog();
    log.started();
    const publisher = publisherWith(log.events);
    log.fanOut(20);
    for (const event of log.events.slice(-20)) publisher.ingest(event);
    const exact = publisher.getWireSnapshotLogicalBytes();

    setUpperBound(
      publisher,
      PROTOCOL_V4_LIMITS.logicalFrameAssemblyMaxBytes - PROJECTION_TERMINAL_RESERVE_BYTES - 8,
    );
    const measure = spyOnExactMeasurement(publisher);
    expect(() =>
      publisher.ingest(
        log.progress("node-dispatched", { instance: { siteId: "ask#1", ordinal: 1 } }),
      ),
    ).not.toThrow();

    expect(measure).toHaveBeenCalledTimes(1);
    measure.mockRestore();
    const corrected = upperBoundOf(publisher);
    expect(corrected).toBe(publisher.getWireSnapshotLogicalBytes());
    // What is recovered is the **true value**, not the number posted on the gate just now.
    expect(corrected).toBeLessThan(exact + 4096);
  });
});

describe("cold heavy materialization", () => {
  /**
   * `tryBatchHydration` accounts for wire bytes by op class by class; the key level increment is the second one besides `state.updated` and does not belong to
   * For the op category of line 60 wire tail, if a branch is missed, row op will be used to check the rowId (there is no rowId at all). This one is nailed
   * The batch path **works** and the final state is consistent with event-by-event live byte-by-byte.
   */
  it("Batch replay a series of dwf events: take the batch path, the final state is consistent with event-by-event live", () => {
    const log = new EventLog();
    log.started();
    log.fanOut(40);
    for (let ordinal = 1; ordinal <= 40; ordinal += 1) {
      log.progress("node-settled", { instance: { siteId: "ask#1", ordinal }, outcome: "ok" });
    }

    const live = publisherWith(log.events);
    const rehydrated = new ConversationTopicPublisher("session-1", "epoch-1", { now: () => 0 });
    rehydrated.rehydrate(log.events);

    expect(JSON.stringify(rehydrated.getSnapshot().workflowRuns)).toBe(
      JSON.stringify(live.getSnapshot().workflowRuns),
    );
    // The batch path establishes a snapshot recovery boundary in the current seq (the retained log is cleared), so the base in the window
    // You can only get snapshot - this is the observable surface of "taking the batch path".
    const ack = rehydrated.subscribe({
      connectionId: "after-batch",
      base: { logEpoch: "epoch-1", seq: 2 },
      workflowRunDeltas: true,
    }).ack;
    expect(ack.mode).toBe("snapshot");
  });
});

describe("snapshot(W) + continuous flow ≡ full replay (with key-level increment)", () => {
  function authoritative(events: readonly SessionEvent[]): ConversationSnapshot {
    const projection = new ProductProjection("session-1", "epoch-1");
    for (const event of events) projection.applyEvent(event);
    return projection.getSnapshot();
  }

  it("The intermediate frames of the two subscribers are different, and the final workflowRuns are consistent byte by byte.", () => {
    const log = new EventLog();
    log.started();
    log.fanOut(30);
    const prefix = log.events.length;
    const publisher = publisherWith(log.events);

    const modernStore = {
      snapshot: snapshotOf(
        publisher.subscribe({ connectionId: "modern", workflowRunDeltas: true }).frame,
      ),
    };
    const legacyStore = {
      snapshot: snapshotOf(publisher.subscribe({ connectionId: "legacy" }).frame),
    };

    for (let ordinal = 1; ordinal <= 30; ordinal += 1) {
      log.progress("node-settled", { instance: { siteId: "ask#1", ordinal }, outcome: "ok" });
    }
    for (const event of log.events.slice(prefix)) publisher.ingest(event);

    modernStore.snapshot = applyConversationDeltas(
      modernStore.snapshot,
      deltasOf(publisher.flush("sub-epoch-1-1")),
    );
    legacyStore.snapshot = applyConversationDeltas(
      legacyStore.snapshot,
      deltasOf(publisher.flush("sub-epoch-1-2")),
    );

    const replayed = authoritative(log.events).workflowRuns;
    expect(JSON.stringify(modernStore.snapshot.workflowRuns)).toBe(JSON.stringify(replayed));
    // The final state of the old subscriber only differs in the "old bound clipping" (30 < 256, so this should also be consistent byte by byte).
    expect(JSON.stringify(legacyStore.snapshot.workflowRuns)).toBe(JSON.stringify(replayed));
  });
});
