// ============================================================
// The traces left behind by the world: counters for rejected instances, entry budgets for integer keys, and unique step readouts for readers.
// ============================================================
// Live outside the reduce main file, same reason as workflow-runs-concurrency.ts / -phases.ts / -started.ts
// (max-lines gate of the main file), the same discipline: pure functions, no clocks, no I/O.
//
// These three things are three sides of the same thing. The semantics of hitting the boundary are **reject new** (existing entries are updated as usual), so a run that is so wide that it hits the boundary
// There are always some instances that are never on the list:
//   - Counters make them **countable** - `truncated` can only say "something didn't come in", but not much;
//   - The entry budget makes the entire state key **bounded** - the bound of a single run multiplied by maxRuns is too close to the snapshot upper limit;
//   - workflowRunStepCounts is the only allowed step count reading method - inside the table + outside the table, reading in three places (run card, timeline summary,
//     TUI mirror) used to have separate numbers, so the same run displayed three steps in three places.

import {
  WORKFLOW_RUNS_LIMITS,
  type WorkflowRunState,
  type WorkflowRunUsage,
} from "./workflow-runs.js";

/** The impact of a rejected instance event on two counters. */
export interface UnlistedInstanceEvent {
  /** This instance failed to enter the table (upsert rejected it because it touched the boundary), rather than "existing in the table and updated in place". */
  rejected: boolean;
  /** This event has raised the water level of the run. false = retransmission/late, the counter does not move at all. */
  advancesWaterMark: boolean;
  eventType: string;
  /** `cached` flag of `node-settled`: The settlement of a cache hit is not queued and is itself a birth event. */
  cached: boolean;
}

/**
 * Record the event of a **rejected** instance into the two usage counters.
 *
 * There are two birth events (the same as the determination of phaseName / node-progress in the reduction main file): `node-queued`,
 * And `node-settled { cached: true }` is sent directly when replay hits. None of the intermediate phases count - they describe
 * The same instance is moving, not another instance.
 *
 * Why `nodesUnlistedSettled` does not need to be clamped below `nodesUnlisted`: the engine is working on the same instance within **one lifetime**
 * Send at most one `node-queued` (repair / nudge does not re-enqueue, and does not back off and retry), send at most one
 * `node-settled` (scheduler's settled latch), and cache hit settlement comes with birth. So "Settlement number ≤ birth number"
 * It's structural. If it doesn't work one day, there's something wrong with the engine or `run-started` clearing - clamping it will just hide it.
 */
export function countUnlistedInstance(
  usage: WorkflowRunUsage,
  event: UnlistedInstanceEvent,
): WorkflowRunUsage {
  if (!event.rejected || !event.advancesWaterMark) return usage;
  const settled = event.eventType === "node-settled";
  const born = event.eventType === "node-queued" || (settled && event.cached);
  if (!born && !settled) return usage;
  const nodesUnlisted = (usage.nodesUnlisted ?? 0) + (born ? 1 : 0);
  const nodesUnlistedSettled = (usage.nodesUnlistedSettled ?? 0) + (settled ? 1 : 0);
  return {
    ...usage,
    // At zero time, the entire key is absent (same as reports / pendingQuestions): there are not many new keys in the run that have not hit the boundary.
    ...(nodesUnlisted > 0 ? { nodesUnlisted } : {}),
    ...(nodesUnlistedSettled > 0 ? { nodesUnlistedSettled } : {}),
  };
}

/**
 * An **out-of-table** instance returned to the node table (activation of workflow-runs-eviction.ts: it was dispatched, so
 * Re-seated with people and alive): `nodesUnlisted` minus one.
 *
 * Clip zero instead of letting it become negative: this counter is **added** and has no identity to remove, and the instance returned to the table should theoretically be
 * Be counted once first (rejected birth, or the moment of elimination). If you clip it, it will only count one less line. If you don't clip it, it will be sent on the protocol line.
 * A negative number, and the reader adds it directly to the sum of the advances. Zeroing out means that the entire key is absent (with {@link countUnlistedInstance}
 * Same as the standard), so you need to explicitly extract the key here instead of writing a 0.
 */
export function discountUnlistedInstance(usage: WorkflowRunUsage): WorkflowRunUsage {
  const current = usage.nodesUnlisted ?? 0;
  if (current === 0) return usage;
  const { nodesUnlisted: _returned, nodesUnlistedSettled: settled, ...head } = usage;
  return {
    ...head,
    ...(current > 1 ? { nodesUnlisted: current - 1 } : {}),
    ...(settled === undefined ? {} : { nodesUnlistedSettled: settled }),
  };
}

/**
 * The entry budget of the whole key ({@link WORKFLOW_RUNS_LIMITS.maxTotalEntries}): if it exceeds, the **oldest final state run** will be eliminated.
 * Until you're back within budget or there's nothing left to eliminate.
 *
 * Three things that don't move: running (`pending` / `running`) - it is generating facts, and removing its table is equivalent to putting the panel on the spot
 * Blindness; the run to which the event belongs - the fact that it just arrived must be retained; and the **partial** entries of any run - the agreement
 * There is no entry deletion syntax, and cutting it in half will cause the downstream increments to fail to match (diff can only resend the whole key).
 *
 * Pure and deterministic: only look at the order of `runs` (oldest first) and their respective status, so the cold playback will eliminate the same set one by one.
 * When the budget is within the budget, the **same array** is returned, leaving both the unchanged run reference and the incremental fast path.
 */
export function evictForEntryBudget(
  runs: WorkflowRunState[],
  eventRunId: string,
): WorkflowRunState[] {
  let total = 0;
  for (const run of runs) total += run.nodes.length + run.actors.length;
  if (total <= WORKFLOW_RUNS_LIMITS.maxTotalEntries) return runs;
  let remaining = runs;
  while (total > WORKFLOW_RUNS_LIMITS.maxTotalEntries) {
    const index = remaining.findIndex(
      (run) => run.runId !== eventRunId && run.status !== "pending" && run.status !== "running",
    );
    // No one can be eliminated (all are running, or only the event itself is left): even if it exceeds the budget, keep it. A little more honestly,
    // Better than erasing a live run from the board just to hold on to a number.
    if (index < 0) break;
    total -= remaining[index]!.nodes.length + remaining[index]!.actors.length;
    remaining = [...remaining.slice(0, index), ...remaining.slice(index + 1)];
  }
  return remaining;
}

/**
 * How many steps a run has taken and how many steps have been settled - **in-table + out-of-table**.
 *
 * Reading interfaces (run card, timeline summary, TUI image) must all use this function: they have previously counted `nodes`, so the same
 * Runs that hit the boundary display three numbers in three places, and all three are smaller than the real number of steps.
 */
export function workflowRunStepCounts(run: WorkflowRunState): { total: number; settled: number } {
  let settledInList = 0;
  for (const node of run.nodes) if (node.phase === "settled") settledInList += 1;
  return {
    total: run.nodes.length + (run.usage.nodesUnlisted ?? 0),
    settled: settledInList + (run.usage.nodesUnlistedSettled ?? 0),
  };
}
