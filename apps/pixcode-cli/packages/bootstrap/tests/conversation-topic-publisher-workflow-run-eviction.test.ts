// ConversationTopicPublisher × obsolete (DESIGN-2 §2/§3).
// The reduction no longer just "rejects new entries" when the table is full, but removes the final entries to make room for live newcomers, so the key level increment is brought in for the first time.
// `removedActors` / `removedNodes`. This set nails three things that have never happened before and therefore have never been tested:
//   1. The byte upper limit of the ingest fast path is "an op is both deleted and added, and unlistedByPhase / truncated is added for the first time"
//      After that, it is still an upper bound - if it is loosened, it is equivalent to loosening the 16MiB gate;
//   2. The old consumer receives the whole key patch (it does not even recognize the discriminant of `workflowRun.*`). After a batch is eliminated, it must still be consistent with the
//      The authoritative attitude converges to the same old-world cut;
//   3. When the run heavy arm overflows, **one op clears two tables** (1024 entries each are deleted) - this is the largest op in the entire protocol.
//      It breaks the wire schema's .max and the subscriber's 500 op / 1 MiB, and that subscription goes silent.
// Limits are not injected from the CLI side (limits are not passed during projection adjustment and reduction), so what is running here is **True World 1024**.
import { describe, expect, it } from "vitest";
import type { EventId, SessionEvent, SessionId, TraceId } from "@pixcode/contracts";
import { SessionEventType } from "@pixcode/contracts";
import type {
  ConversationDelta,
  ConversationSnapshot,
  ConversationTopicFrame,
  WorkflowRunUpdatedDelta,
  WorkflowRunsState,
} from "@pixcode/shared/pixcode-protocol-v4";
import {
  PROTOCOL_V4_LIMITS,
  WORKFLOW_RUNS_LEGACY_LIMITS,
  WORKFLOW_RUNS_LIMITS,
  applyConversationDeltas,
  clampWorkflowRunsForLegacy,
  conversationTopicFrameSchema,
  utf8JsonByteLength,
  workflowRunUpdateWithinWireBounds,
} from "@pixcode/shared/pixcode-protocol-v4";
import { ConversationTopicPublisher } from "../src/pixcode-protocol-v4/index.js";

const RUN_ID = "dwfrun-1";
/** After filling up, there will be so many living new people: each one must be reduced and removed from a completed group before it can sit. */
const EVICTION_ROUNDS = 16;
const MODERN = "sub-epoch-1-1";
const LEGACY = "sub-epoch-1-2";

/** The conservative upper bound is a private field; asserts that its **direction** has no other observation surfaces (the same opening as the existing set). */
function upperBoundOf(publisher: ConversationTopicPublisher): number {
  return (publisher as unknown as { wireSnapshotBytesUpperBound: number })
    .wireSnapshotBytesUpperBound;
}

/**
 * Before sampling, press the upper bound back to the true value. If you don’t press back, this test will not bite: the fast path only increases but does not decrease, and the upper limit is already reached when you reach the clearance window.
 * drifted to four times the exact value, then `upper bound ≥ exact value` Not even a horribly wrong accounting can stop it. After pressing back to the true value,
 * `upper bound ≥ exact value` This is exactly the sentence that needs to be proven in this step.——This one op The reported growth covers how much the snapshot really grew.
 */
function pinUpperBoundToTruth(publisher: ConversationTopicPublisher): void {
  (publisher as unknown as { wireSnapshotBytesUpperBound: number }).wireSnapshotBytesUpperBound =
    publisher.getWireSnapshotLogicalBytes();
}

function snapshotOf(frame: ConversationTopicFrame | null): ConversationSnapshot {
  expect(frame?.payload.kind).toBe("snapshot");
  return (frame!.payload as { kind: "snapshot"; snapshot: ConversationSnapshot }).snapshot;
}

function deltasOf(frame: ConversationTopicFrame | null): ConversationDelta[] {
  // The deltas frame itself is an observable surface with "no overflow": any time the bottom of the door rings, what comes here will be a snapshot.
  expect(frame?.payload.kind).toBe("deltas");
  return (frame!.payload as { kind: "deltas"; deltas: ConversationDelta[] }).deltas;
}

function onlyUpdate(deltas: readonly ConversationDelta[]): WorkflowRunUpdatedDelta {
  expect(deltas.map((delta) => delta.op)).toEqual(["workflowRun.updated"]);
  return deltas[0] as WorkflowRunUpdatedDelta;
}

/**
 * The same batch of ops, but two delete tables were erased - counter-evidence of the sentence "Deletion is **load-bearing**".
 *
 * Why does each convergence assertion have one: a consumer that disassembled and reinstalled the op, but missed these two new keys (projection, old consumer
 * Encoding, hydration accounting, anywhere), the output status is normal elsewhere, except that there are a few more entries on the table that should be gone.
 * Don't show this negative side,`After application, it is consistent with the authoritative status.` Still able to survive deletion and discarding——It proves nothing.
 */
function withoutRemovals(deltas: readonly ConversationDelta[]): ConversationDelta[] {
  return deltas.map((delta) => {
    if (delta.op !== "workflowRun.updated") return delta;
    const { removedActors: _actors, removedNodes: _nodes, ...rest } = delta;
    return rest;
  });
}

interface EvictionScenario {
  events: readonly SessionEvent[];
  /** Events in the vacancy window are sampled one by one (conservative upper bound, exact number of bytes), and the upper bound has been returned to the true value before sampling. */
  boundSamples: readonly { upper: number; exact: number }[];
  /** The same set of readings for the heavy arm event, plus the exact number of bytes before it (the snapshot is **smaller** in this step). */
  resumeSample: { upper: number; exact: number; before: number };
  modernBase: ConversationSnapshot;
  legacyBase: ConversationSnapshot;
  evictionModern: ConversationDelta[];
  evictionLegacy: ConversationDelta[];
  evictedRuns: WorkflowRunsState;
  resumeModern: ConversationDelta[];
  resumeLegacy: ConversationDelta[];
  resumedRuns: WorkflowRunsState;
}

let cached: EvictionScenario | undefined;

/**
 * Fill → clear → an entire section of the heavy arm. It takes half a second to run through more than 3,000 events, so press the module to memorize it once, and read each of the three tests.
 * On their own side; they read the facts recorded during this run, and none of them would go back and change it.
 */
function scenario(): EvictionScenario {
  if (cached) return cached;
  const events: SessionEvent[] = [];
  const publisher = new ConversationTopicPublisher("session-1", "epoch-1", { now: () => 0 });
  const ingest = (type: SessionEventType, payload: unknown): void => {
    const event: SessionEvent = {
      id: `event-${events.length + 1}` as EventId,
      sessionId: "session-1" as SessionId,
      type,
      timestamp: new Date(1_700_000_000_000 + events.length * 1000),
      traceId: "trace-1" as TraceId,
      sequenceNumber: events.length + 1,
      payload,
    };
    events.push(event);
    publisher.ingest(event);
  };
  const progress = (eventType: string, payload: Record<string, unknown>): void => {
    ingest(SessionEventType.DynamicWorkflowRunProgress, {
      runId: RUN_ID,
      toolCallId: "tc-1",
      sequence: events.length,
      eventType,
      payload,
    });
  };
  /** A subagent completes a job: These three events create exactly one completed group (vacated victim). */
  const finishedGroup = (ordinal: number, phaseName: string): void => {
    const actor = { siteId: "agent#1", ordinal };
    const instance = { siteId: "ask#1", ordinal };
    progress("actor-created", { actor, name: `agent-${ordinal}`, phaseName });
    progress("node-queued", { instance, actor, kind: "ask", phaseName });
    progress("node-settled", { instance, outcome: "ok" });
  };

  ingest(SessionEventType.SessionCreated, { mode: "default", contextWindow: 200_000 });
  progress("run-started", { runId: RUN_ID });
  for (let ordinal = 1; ordinal <= WORKFLOW_RUNS_LIMITS.maxNodes; ordinal += 1) {
    finishedGroup(ordinal, `phase-${ordinal % 4}`);
  }

  // After the subscription is filled and before it is vacated: the baseline in the hands of the two subscribers is the table with "no one has been removed yet".
  const modernBase = snapshotOf(
    publisher.subscribe({ connectionId: "modern", workflowRunDeltas: true }).frame,
  );
  const legacyBase = snapshotOf(publisher.subscribe({ connectionId: "legacy" }).frame);

  const boundSamples: { upper: number; exact: number }[] = [];
  /** One event is sampled at a time, and the upper bound is returned to the true value before sampling (see {@link pinUpperBoundToTruth}). */
  const sampled = (eventType: string, payload: Record<string, unknown>): void => {
    pinUpperBoundToTruth(publisher);
    progress(eventType, payload);
    boundSamples.push({
      upper: upperBoundOf(publisher),
      exact: publisher.getWireSnapshotLogicalBytes(),
    });
  };
  for (let round = 1; round <= EVICTION_ROUNDS; round += 1) {
    const ordinal = WORKFLOW_RUNS_LIMITS.maxNodes + round;
    const actor = { siteId: "agent#1", ordinal };
    // The actor table is full → remove a completed group (the actor and its node leave the field at the same time), and new people come in;
    // Then this node-queued falls on the newly vacated node position.
    sampled("actor-created", { actor, name: `agent-${ordinal}`, phaseName: "late" });
    sampled("node-queued", {
      instance: { siteId: "ask#1", ordinal },
      actor,
      kind: "ask",
      phaseName: "late",
    });
  }
  const evictionModern = deltasOf(publisher.flush(MODERN));
  const evictionLegacy = deltasOf(publisher.flush(LEGACY));
  const evictedRuns = publisher.getSnapshot().workflowRuns!;

  // Heavy arm: Overflowed runs are restarted from empty tables in a new life (workflowRunTablesForNewLife).
  pinUpperBoundToTruth(publisher);
  const resumeExactBefore = publisher.getWireSnapshotLogicalBytes();
  progress("run-started", { runId: RUN_ID });
  const resumeSample = {
    upper: upperBoundOf(publisher),
    exact: publisher.getWireSnapshotLogicalBytes(),
    before: resumeExactBefore,
  };
  const resumeModern = deltasOf(publisher.flush(MODERN));
  const resumeLegacy = deltasOf(publisher.flush(LEGACY));
  const resumedRuns = publisher.getSnapshot().workflowRuns!;

  cached = {
    events,
    boundSamples,
    resumeSample,
    modernBase,
    legacyBase,
    evictionModern,
    evictionLegacy,
    evictedRuns,
    resumeModern,
    resumeLegacy,
    resumedRuns,
  };
  return cached;
}

describe("ingest fast path × vacate", () => {
  /**
   * The fast path regards "the number of bytes of this batch of ops" as the upper bound of snapshot growth. Vacation adds two new shapes to this argument: an op simultaneously
   * With deletion and upsert, as well as `unlistedByPhase` / `truncated` the two header keys appear for the first time in a certain step.
   * Here we gradually compare the upper bound and the precise value on the true world 1024 - once the upper bound is lower than the precise value, the 16MiB gate is considered loose, and that gate
   * The consequence of not being able to turn it off is that the entire frame cannot be sent out.
   *
   * (For the byte-by-byte form of the same argument in small bounds, see the property test of conversation-workflow-run-deltas.test.ts.)
   */
  it("Every vacancy on True World 1024: the conservative upper bound is no less than the exact number of bytes", () => {
    const { boundSamples } = scenario();
    expect(boundSamples).toHaveLength(EVICTION_ROUNDS * 2);
    for (const sample of boundSamples) {
      expect(sample.upper).toBeGreaterThanOrEqual(sample.exact);
    }
    // The upper bound before sampling is returned to the true value, so the surplus is "the growth reported by this op" minus "how much the snapshot really grows" - one vacancy
    // The op only takes one actor, one node and two deletions, and the surplus is on the order of several hundred bytes. Pin it so this test sticks:
    // If the bookkeeper miscalculates the magnitude, the above series of assertions will be overturned immediately; if someone changes the upper bound to a whole snapshot, this one will be overturned.
    const slack = boundSamples.map((sample) => sample.upper - sample.exact);
    expect(Math.max(...slack)).toBeLessThan(2048);
  });

  /**
   * Deletions only make the snapshot smaller, so the heavy-arm op upper bound with 1024 + 1024 deletions is **extremely** loose (it puts 2,000 deletions
   * Bytes added to a snapshot that just shrank by more than 200,000 bytes). The loose direction is the safe side - this one is the direction:
   * It only measures one more time and will never judge a run that is actually very small as over-limit (the ingest falls back to accurate measurement when the fast path fails).
   */
  it("The op of the heavy arm: the snapshot is reduced, and the upper bound will only be conservative.", () => {
    const { resumeSample } = scenario();
    expect(resumeSample.exact).toBeLessThan(resumeSample.before);
    expect(resumeSample.upper).toBeGreaterThanOrEqual(resumeSample.exact);
  });

  it("The observable side of the vacancy: the two tables stop on the boundary, and the removed entries are still countable", () => {
    const run = scenario().evictedRuns.runs[0]!;
    expect(run.actors).toHaveLength(WORKFLOW_RUNS_LIMITS.maxActors);
    expect(run.nodes).toHaveLength(WORKFLOW_RUNS_LIMITS.maxNodes);
    expect(run.truncated).toBe(true);
    // Each round removes a completed group = one actor + its settled node.
    expect(run.usage.nodesUnlisted).toBe(EVICTION_ROUNDS);
    expect(run.usage.nodesUnlistedSettled).toBe(EVICTION_ROUNDS);
    const byPhase = run.unlistedByPhase ?? [];
    expect(byPhase.reduce((sum, bucket) => sum + bucket.actors, 0)).toBe(EVICTION_ROUNDS);
    // The newcomer's own square is not included: what is taken off is the completed old group, not the ones that have just been sat down.
    expect(byPhase.some((bucket) => bucket.phaseName === "late")).toBe(false);
  });
});

describe("Old consumer × vacate", () => {
  /**
   * The old consumer does not even recognize the discriminant of `workflowRun.*` (discriminatedUnion parsing fails → the entire frame is lost), so
   * What it receives is a whole key patch. Deletion is therefore free - it takes the entire crop of the current projection. This one
   * The key is that "free" is not taken for granted: after a batch is eliminated, its final state must be equal to clampWorkflowRunsForLegacy (authoritative state) byte by byte.
   */
  it("After a batch is eliminated, the final state of old subscribers = clampWorkflowRunsForLegacy (authoritative state)", () => {
    const { legacyBase, evictionLegacy, evictedRuns } = scenario();
    expect(evictionLegacy.map((delta) => delta.op)).toEqual(["state.updated"]);
    const settled = applyConversationDeltas(legacyBase, evictionLegacy);
    expect(JSON.stringify(settled.workflowRuns)).toBe(
      JSON.stringify(clampWorkflowRunsForLegacy(evictedRuns)),
    );
    const run = settled.workflowRuns!.runs[0]!;
    expect(run.actors).toHaveLength(WORKFLOW_RUNS_LEGACY_LIMITS.maxActors);
    expect(run.nodes).toHaveLength(WORKFLOW_RUNS_LEGACY_LIMITS.maxNodes);
    // Cut and leave what is still moving first: these are the people sitting in the vacated seats, and they cannot be blocked out by the "first 256".
    expect(run.nodes.filter((node) => node.phase !== "settled").length).toBe(EVICTION_ROUNDS);
  });

  it("After the incremental subscriber applies the same batch of ops, it is consistent with the authoritative state byte by byte.", () => {
    const { modernBase, evictionModern, evictedRuns } = scenario();
    const op = onlyUpdate(evictionModern);
    // Merge (Rule 6) Merge the 16 vacancies in this window into one: delete and take the union, upsert and overwrite the later ones.
    expect(op.removedActors).toHaveLength(EVICTION_ROUNDS);
    expect(op.removedNodes).toHaveLength(EVICTION_ROUNDS);
    expect(workflowRunUpdateWithinWireBounds(op)).toBe(true);
    const settled = applyConversationDeltas(modernBase, evictionModern);
    expect(JSON.stringify(settled.workflowRuns)).toBe(JSON.stringify(evictedRuns));

    // Deletion is load-bearing: throw away these two keys, and you have 16 extra entries in the table that should have gone away (see withoutRemovals).
    const dropped = applyConversationDeltas(modernBase, withoutRemovals(evictionModern));
    expect(dropped.workflowRuns!.runs[0]!.actors).toHaveLength(
      WORKFLOW_RUNS_LIMITS.maxActors + EVICTION_ROUNDS,
    );
    expect(JSON.stringify(dropped.workflowRuns)).not.toBe(JSON.stringify(evictedRuns));
  });
});

describe("Heavy arm: one op clears two tables", () => {
  /**
   * The `run-started` of the overflowed run is the largest op in the entire protocol: two full tables are completely removed, and 1024 + 1024 items are deleted.
   * Squeezed into a `workflowRun.updated`. It has to go through four gates - wire schema's `.max(1024)` (parsing on known keys
   * The error doesn't just strip off a key, it makes the entire frame dropped), 500 ops with 1 MiB for the subscriber, and a byte upper bound for the fast path.
   */
  it("1024 + 1024 deletions are still within the control of wire and subscribers", () => {
    const { resumeModern } = scenario();
    const op = onlyUpdate(resumeModern);
    expect(op.removedActors).toHaveLength(WORKFLOW_RUNS_LIMITS.maxActors);
    expect(op.removedNodes).toHaveLength(WORKFLOW_RUNS_LIMITS.maxNodes);
    // `unlistedByPhase` is the "Where is the World Flower" in the previous life, and it left the field with the two tables - it can be said that it became absent by the increment.
    expect(op.cleared).toContain("unlistedByPhase");
    expect(workflowRunUpdateWithinWireBounds(op)).toBe(true);
    expect(() =>
      conversationTopicFrameSchema.parse({
        topic: "conversation/session-1",
        subscriptionId: MODERN,
        fromSeq: 0,
        toSeq: 1,
        sentAt: 0,
        payload: { kind: "deltas", deltas: resumeModern },
      }),
    ).not.toThrow();
    expect(resumeModern.length).toBeLessThan(PROTOCOL_V4_LIMITS.subscriberBufferMaxOps);
    expect(utf8JsonByteLength({ kind: "deltas", deltas: resumeModern })).toBeLessThan(
      PROTOCOL_V4_LIMITS.subscriberBufferMaxBytes,
    );
  });

  it("Both subscribers fall on the empty table after applying", () => {
    const {
      modernBase,
      evictionModern,
      resumeModern,
      legacyBase,
      evictionLegacy,
      resumeLegacy,
      resumedRuns,
    } = scenario();
    const modern = applyConversationDeltas(
      applyConversationDeltas(modernBase, evictionModern),
      resumeModern,
    );
    expect(JSON.stringify(modern.workflowRuns)).toBe(JSON.stringify(resumedRuns));
    expect(modern.workflowRuns!.runs[0]!.actors).toHaveLength(0);
    expect(modern.workflowRuns!.runs[0]!.nodes).toHaveLength(0);
    // Throw away the delete table, and the new life will start with two full tables from the previous life - each instance is both listed and counted.
    const dropped = applyConversationDeltas(
      applyConversationDeltas(modernBase, evictionModern),
      withoutRemovals(resumeModern),
    );
    expect(dropped.workflowRuns!.runs[0]!.nodes).toHaveLength(WORKFLOW_RUNS_LIMITS.maxNodes);

    const legacy = applyConversationDeltas(
      applyConversationDeltas(legacyBase, evictionLegacy),
      resumeLegacy,
    );
    expect(JSON.stringify(legacy.workflowRuns)).toBe(
      JSON.stringify(clampWorkflowRunsForLegacy(resumedRuns)),
    );
  });

  /**
   * Cold heavy materialization uses another accounting method (tryBatchHydration accumulates wire bytes by op type, instead of once for each event)
   * the entire snapshot). An op with two thousand deletions is the only shape on that path that **reduces** the snapshot but **increases** the estimate -
   * The valuation will only be conservative (at most, it will be measured once), but the final state must be accurate to one byte.
   */
  it("Cold rematerialization of the same log: the final state is consistent with the event-by-event live byte-by-byte", () => {
    const { events, resumedRuns } = scenario();
    const rehydrated = new ConversationTopicPublisher("session-1", "epoch-1", { now: () => 0 });
    rehydrated.rehydrate(events);
    expect(JSON.stringify(rehydrated.getSnapshot().workflowRuns)).toBe(JSON.stringify(resumedRuns));
    expect(upperBoundOf(rehydrated)).toBeGreaterThanOrEqual(
      rehydrated.getWireSnapshotLogicalBytes(),
    );
  });
});
