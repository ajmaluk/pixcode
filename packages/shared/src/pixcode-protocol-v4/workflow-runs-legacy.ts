// ============================================================
// workflowRuns trimming for consumers **without** `workflowRunDeltas` support
// ============================================================
// This is not a display budget; it is wire compatibility: the actors / nodes validation
// bounds in old consumer binaries are 256 ({@link WORKFLOW_RUNS_LEGACY_LIMITS}), and a parse
// error on a known key does **not** just drop one key -- it fails the entire
// `state.updated` patch, the whole frame is lost, and that subscription goes silent from
// then on. So after raising the bound to 1024, every frame sent to old consumers (the
// whole-key patches folded from deltas, plus snapshots) must pass through here first.
//
// Which 256 entries are kept follows the same reasoning as eviction on the reducer side
// (workflow-runs-eviction.ts): **keep what is still live first**. An old phone draws the
// same picture as a new client -- who is running right now -- and a blanket "first 256"
// would leave a wide run on that generation of clients permanently stuck on the earliest
// batch that has already finished. When quota remains, fill in the earliest entries in
// table order; output still follows the original table order.

import { canonicalWorkflowRun } from "./workflow-runs-delta.js";
import {
  WORKFLOW_RUNS_LEGACY_LIMITS,
  type WorkflowRunActor,
  type WorkflowRunNode,
  type WorkflowRunsState,
} from "./workflow-runs.js";

/**
 * Clamp to the legacy bounds; a clamped run gets `truncated: true` (the read side uses it to
 * show "showing details for N/M steps only").
 *
 * **Nothing else is clamped**: new optional keys old consumers don't recognize are harmless
 * (the container is non-strict, so extra keys are simply stripped), and stripping them for
 * "cleanliness" would mean maintaining a second field table -- exactly the shape of the
 * 2026-09-04 incident.
 *
 * Returns **the same object** when no clamping is needed: this function runs on every flush,
 * and needlessly allocating a new state would invalidate every downstream memoization by
 * reference.
 */
export function clampWorkflowRunsForLegacy(state: WorkflowRunsState): WorkflowRunsState {
  let clamped = false;
  const runs = state.runs.map((run) => {
    const actors = clampKeepingLive(
      run.actors,
      WORKFLOW_RUNS_LEGACY_LIMITS.maxActors,
      (actor: WorkflowRunActor) => actor.status !== "completed",
    );
    const nodes = clampKeepingLive(
      run.nodes,
      WORKFLOW_RUNS_LEGACY_LIMITS.maxNodes,
      (node: WorkflowRunNode) => node.phase !== "settled",
    );
    if (actors === run.actors && nodes === run.nodes) return run;
    clamped = true;
    // Use canonical key order: `truncated` may be a new key on this run, and a plain spread
    // would append it at the tail of the object, while the same state elsewhere (reducer
    // exit, delta apply) follows schema order.
    return canonicalWorkflowRun({ ...run, actors, nodes, truncated: true });
  });
  return clamped ? { revision: state.revision, runs } : state;
}

/**
 * Clamp to `limit` entries: first take the **live** ones in table order, then fill the
 * remaining quota with the earliest entries in table order, and finally emit in the
 * **original table order** (two index passes and one filter, so the order is table order,
 * not "live first").
 *
 * If the live entries alone exceed the quota, take the first `limit` in table order; this
 * still has to stay bounded, and old consumers' validation bounds accept no explanation.
 * Returns the same array when within bounds.
 */
function clampKeepingLive<T>(
  list: readonly T[],
  limit: number,
  isLive: (entry: T) => boolean,
): T[] {
  if (list.length <= limit) return list as T[];
  const kept = new Set<number>();
  for (let index = 0; index < list.length && kept.size < limit; index += 1) {
    if (isLive(list[index]!)) kept.add(index);
  }
  for (let index = 0; index < list.length && kept.size < limit; index += 1) {
    kept.add(index);
  }
  return list.filter((_, index) => kept.has(index));
}
