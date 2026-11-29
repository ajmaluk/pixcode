// Two pure rules for publisher key-level increments of workflowRun (src/pixcode-protocol-v4/conversation-workflow-run-deltas.ts).
// One determines whether old consumers can still see the run, and the other determines whether the 16MiB gate is loose or not - neither of them can rely on "looking right".
import { describe, expect, it } from "vitest";
import type {
  ConversationDelta,
  WorkflowRunEntryLimits,
  WorkflowRunsState,
} from "@pixcode/shared/pixcode-protocol-v4";
import {
  WORKFLOW_RUNS_LEGACY_LIMITS,
  diffWorkflowRunsState,
  reduceWorkflowRunsState,
  utf8JsonByteLength,
} from "@pixcode/shared/pixcode-protocol-v4";
import {
  encodeConversationDeltasForLegacy,
  workflowRunDeltaGrowthUpperBound,
} from "../src/pixcode-protocol-v4/index.js";

function runState(nodeCount: number, actorCount = 0): WorkflowRunsState {
  return {
    revision: 7,
    runs: [
      {
        runId: "dwfrun-1",
        status: "running",
        usage: { spentTokens: 0, nodesUsed: nodeCount },
        actors: Array.from({ length: actorCount }, (_unused, index) => ({
          siteId: "actor#1",
          ordinal: index + 1,
          status: "idle" as const,
        })),
        nodes: Array.from({ length: nodeCount }, (_unused, index) => ({
          siteId: "ask#1",
          ordinal: index + 1,
          phase: "dispatched" as const,
        })),
        lastEventSequence: nodeCount,
      },
    ],
  };
}

function updated(runId: string, revision: number): ConversationDelta {
  return { op: "workflowRun.updated", runId, revision, run: { lastEventSequence: revision } };
}

const ROW: ConversationDelta = {
  op: "row.appended",
  row: {
    rowId: 1,
    kind: "assistantText",
    turnId: "turn-1",
    text: "hi",
    streaming: false,
    createdAt: 0,
  },
};

describe("old consumer code", () => {
  it("Batches without key-level increments return the same array as is", () => {
    const deltas = [
      ROW,
      { op: "state.updated", patch: { revision: 3 } } satisfies ConversationDelta,
    ];
    expect(encodeConversationDeltasForLegacy(deltas, runState(2))).toBe(deltas);
  });

  it("The entire batch of key-level increments is folded into a whole key patch, which falls at the position where the **last one** was discarded.", () => {
    const tail: ConversationDelta = { op: "state.updated", patch: { revision: 9 } };
    const deltas: ConversationDelta[] = [
      updated("dwfrun-1", 5),
      ROW,
      updated("dwfrun-1", 6),
      { op: "workflowRun.removed", runId: "dwfrun-2", revision: 7 },
      tail,
    ];
    const encoded = encodeConversationDeltasForLegacy(deltas, runState(2));

    expect(encoded.map((delta) => delta.op)).toEqual([
      "row.appended",
      "state.updated",
      "state.updated",
    ]);
    // Position at the last lost op: integer replacement contains the full effect of this batch of increments, relative to the order of the remaining ops
    // So consistent with item-by-item delivery (row op and status key are independent of each other).
    expect(encoded[0]).toBe(ROW);
    expect(encoded[2]).toBe(tail);
    const patch = (encoded[1] as { patch: { workflowRuns?: WorkflowRunsState } }).patch;
    expect(patch.workflowRuns?.revision).toBe(7);
    expect(patch.workflowRuns?.runs[0]?.nodes).toHaveLength(2);
  });

  it("Tables exceeding the old bounds are truncated to 256 (old binary .max(256) will fail parsing of the entire frame)", () => {
    const state = runState(WORKFLOW_RUNS_LEGACY_LIMITS.maxNodes + 40, 300);
    const encoded = encodeConversationDeltasForLegacy([updated("dwfrun-1", 8)], state);
    const run = (encoded[0] as { patch: { workflowRuns: WorkflowRunsState } }).patch.workflowRuns
      .runs[0]!;

    expect(run.nodes).toHaveLength(WORKFLOW_RUNS_LEGACY_LIMITS.maxNodes);
    expect(run.actors).toHaveLength(WORKFLOW_RUNS_LEGACY_LIMITS.maxActors);
    expect(run.truncated).toBe(true);
    // The "first 256 items" are not taken casually: when the old reduction reaches the boundary, it rejects the new, and what it produces happens to be the earliest 256 items.
    expect(run.nodes[0]?.ordinal).toBe(1);
    expect(run.nodes.at(-1)?.ordinal).toBe(WORKFLOW_RUNS_LEGACY_LIMITS.maxNodes);
  });

  it("If there is no workflowRuns key in the projection, it will only be lost but not replaced (there is nothing that can replace the whole key with it)", () => {
    expect(encodeConversationDeltasForLegacy([ROW, updated("dwfrun-1", 1)], undefined)).toEqual([
      ROW,
    ]);
  });
});

describe("Fast path growth upper bound", () => {
  it("The entire batch is a key-level increment: an upper bound is given, and it is not less than the number of bytes of the op in this batch.", () => {
    const deltas = [updated("dwfrun-1", 5), updated("dwfrun-2", 6)];
    const bound = workflowRunDeltaGrowthUpperBound(deltas);
    expect(bound).not.toBeNull();
    expect(bound!).toBeGreaterThan(JSON.stringify(deltas).length);
  });

  it("Mixing with any other op must be measured accurately", () => {
    expect(workflowRunDeltaGrowthUpperBound([updated("dwfrun-1", 5), ROW])).toBeNull();
  });

  /**
   * An event that does not produce delta (reduction determines idempotent replay) all changes to the snapshot is the `seq` number. let it fall back
   * The exact path equals a full serialization for "nothing happened" - and replays in a wide fan-out run are not uncommon.
   */
  it("Empty batches take the fast path, and the margin can still cover the increase in seq digits.", () => {
    const bound = workflowRunDeltaGrowthUpperBound([]);
    expect(bound).not.toBeNull();
    expect(bound!).toBeGreaterThan(String(Number.MAX_SAFE_INTEGER).length);
  });

  /**
   * This one is the safe side of the fast path: when diff does not recognize the structural change, it will degenerate into the integer `state.updated{workflowRuns}`.
   * The number of bytes in that op is not an upper bound on growth (it replaces the entire key, not the old value being replaced).
   */
  it("Integer workflowRuns patch does not take the fast path", () => {
    const wholeKey: ConversationDelta = {
      op: "state.updated",
      patch: { workflowRuns: runState(300) },
    };
    expect(workflowRunDeltaGrowthUpperBound([wholeKey])).toBeNull();
    expect(workflowRunDeltaGrowthUpperBound([updated("dwfrun-1", 5), wholeKey])).toBeNull();
  });

  /**
   * The argument for the upper bound is "Every byte written by a `workflowRun.updated` into the snapshot is in its own payload." Make room
   * (workflow-runs-eviction.ts) adds three new shapes to this argument that didn’t exist before, each of which is a potential break:
   * An op with both deletion and upsert, a header key (`unlistedByPhase` / `truncated`) **first** appearance,
   * and upsert replaces the original entry in the table with a **longer** entry (increase is new − old, not new - it really is).
   *
   * So this one does not rely on argument, but relies on true reduction: at each step, put "how much longer the snapshot is" and "how many bytes are in this batch of ops"
   * Together. The boundary is injected by 4 (the test port left by the reduction) - the rules have nothing to do with the size of the boundary, and 1024 requires more than 3,000 events to hit.
   */
  it("Vacation event stream: the snapshot growth at each step does not exceed the number of bytes of this batch of ops themselves", () => {
    let prior: WorkflowRunsState | undefined;
    let removals = 0;
    let headerBorn = 0;
    let longerUpserts = 0;
    let fallbacks = 0;

    for (const envelope of evictionEnvelopes()) {
      const next = reduceWorkflowRunsState(prior, envelope, TINY_LIMITS);
      if (next === null) continue;
      const ops = diffWorkflowRunsState(prior, next);
      // "How long has the snapshot grown?" Press the status key for the entire amount: when the priority is absent, the entire key is new, which already takes into account its shell.
      const growth =
        utf8JsonByteLength(next) - (prior === undefined ? 0 : utf8JsonByteLength(prior));
      const bound = workflowRunDeltaGrowthUpperBound(ops);
      if (bound === null) fallbacks += 1;
      else {
        expect(bound).toBeGreaterThanOrEqual(growth);
        // A tighter point: the margin of 64 is reserved for the JSON shell and `seq` bits, and should not be eaten by workflowRuns itself.
        expect(utf8JsonByteLength(ops)).toBeGreaterThanOrEqual(growth);
      }
      longerUpserts += countLongerUpserts(prior, next);
      for (const op of ops) {
        if (op.op !== "workflowRun.updated") continue;
        if (op.removedActors !== undefined || op.removedNodes !== undefined) removals += 1;
        if (op.run?.unlistedByPhase !== undefined || op.run?.truncated !== undefined) {
          headerBorn += 1;
        }
      }
      prior = next;
    }

    // All three shapes have really been discovered, otherwise the above series of assertions are just proving something that never happened.
    expect(removals).toBeGreaterThan(0);
    expect(headerBorn).toBeGreaterThan(0);
    expect(longerUpserts).toBeGreaterThan(0);
    // The structural changes recognized by the reduction did not degenerate into whole key retransmissions - this entire section was on the fast path.
    expect(fallbacks).toBe(0);
    expect(prior?.runs[0]?.truncated).toBe(true);
    expect(prior?.runs[0]?.unlistedByPhase?.length).toBeGreaterThan(0);
  });
});

/** Boundary Press 4 Injection: The rules for vacating the position have nothing to do with the size of the bounds. Small bounds allow the entire path to be completed in hundreds of events. */
const TINY_LIMITS: WorkflowRunEntryLimits = { maxActors: 4, maxNodes: 4, maxPhases: 3 };

/** The number of nodes replaced in place by **longer** entries in this step (the point where the upper bound argument is most easily taken for granted). */
function countLongerUpserts(prior: WorkflowRunsState | undefined, next: WorkflowRunsState): number {
  const before = prior?.runs[0];
  const after = next.runs[0];
  if (before === undefined || after === undefined) return 0;
  let count = 0;
  for (const node of after.nodes) {
    const old = before.nodes.find(
      (entry) => entry.siteId === node.siteId && entry.ordinal === node.ordinal,
    );
    if (old !== undefined && utf8JsonByteLength(node) > utf8JsonByteLength(old)) count += 1;
  }
  return count;
}

/**
 * An engine event stream that repeatedly hits boundaries: the ask group in the named phase (the vacated victim), the ownerless world-read (the free node),
 * Longer `lastTool.target` is written (longer upsert), final heavy arm + settlement of a batch of cache hits (orphan rule).
 */
function evictionEnvelopes(): {
  runId: string;
  toolCallId: string;
  sequence: number;
  eventType: string;
  payload: Record<string, unknown>;
}[] {
  const envelopes: ReturnType<typeof evictionEnvelopes> = [];
  const push = (eventType: string, payload: Record<string, unknown>): void => {
    envelopes.push({
      runId: "dwfrun-1",
      toolCallId: "tc-1",
      sequence: envelopes.length,
      eventType,
      payload,
    });
  };
  push("run-started", { runId: "dwfrun-1" });
  for (let ordinal = 1; ordinal <= 40; ordinal += 1) {
    const actor = { siteId: "agent#1", ordinal };
    const instance = { siteId: "ask#1", ordinal };
    const phaseName = `phase-${ordinal % 5}`;
    push("actor-created", { actor, name: `agent-${ordinal}`, phaseName });
    push("node-queued", { instance, actor, kind: "ask", phaseName });
    push("node-dispatched", { instance });
    push("node-executing", { instance });
    push("node-progress", {
      instance,
      turn: ordinal,
      toolCalls: ordinal * 3,
      lastTool: { name: "Bash", target: "t".repeat((ordinal * 5) % 64) },
    });
    if (ordinal % 4 === 0) {
      // Unowned world-read: Free nodes are the first victim of node tables.
      push("node-queued", { instance: { siteId: "world#1", ordinal }, kind: "world-read" });
      push("node-settled", { instance: { siteId: "world#1", ordinal }, outcome: "ok" });
    }
    push("node-settled", { instance, outcome: ordinal % 9 === 0 ? "failed" : "ok" });
  }
  push("run-started", { runId: "dwfrun-1" });
  for (let ordinal = 1; ordinal <= 10; ordinal += 1) {
    // It is settled at birth: it does not vacate its position, and the orphan rules apply when it is rejected (it will be accounted together with the actor who cannot be brought into the node).
    push("node-settled", {
      instance: { siteId: "ask#1", ordinal },
      actor: { siteId: "agent#1", ordinal },
      cached: true,
      outcome: "ok",
      phaseName: `phase-${ordinal % 5}`,
    });
  }
  return envelopes;
}
