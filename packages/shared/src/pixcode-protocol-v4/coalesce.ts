// Coalesce pure function: the merging rules used by CLI flush buffer.
// Semantic requirements: coalesce(deltas) is equivalent to item-by-item delivery - after two delivery profiles process the same sequence of events, the final state must be consistent byte by byte. Any merge must not change the final state after apply.
//
// Rules (closed set):
//   1. Splicing of adjacent row.delta → append with the same (rowId, path);
//   2. Shallow merge of adjacent state.updated → patch keys (whole replacement within the key, safe);
//   3. row.delta followed by row.upserted of rowId → the former is discarded (whole row replacement includes all appends);
//   4. row.removed is a barrier that no rule can cross;
//   5. Frame over-limit segmentation is not included in this function (it belongs to channel layer framing, §3.2);
//   6. Merge workflowRun.updated with the same runId to the oldest one (see mergeWorkflowRunUpdate below for details).
import type { ConversationDelta, WorkflowRunUpdatedDelta } from "./delta.js";
import {
  mergeWorkflowRunUpdates,
  workflowRunUpdateWithinWireBounds,
  type WorkflowRunWireBounds,
} from "./workflow-runs-delta.js";

function isBarrier(delta: ConversationDelta): boolean {
  return delta.op === "row.removed";
}

/**
 * Rule 6 Barriers:`workflowRuns` Where replaced by an integer key (`state.updated` with this key), and**same run**
 * of `workflowRun.removed`. The increments of the remaining op and this run act on mutually disjoint states and are interchangeable——
 * Row operations do not touch the state key, increments of other runs do not touch this run, and state.updated without workflowRuns does not touch this key.
 */
function isWorkflowRunBarrier(delta: ConversationDelta, runId: string): boolean {
  if (delta.op === "state.updated") return delta.patch.workflowRuns !== undefined;
  return delta.op === "workflowRun.removed" && delta.runId === runId;
}

/**
 * Rule 6: Put a `workflowRun.updated` merge into window**at last**The same increment as runId.
 *
 * Why look back instead of just adjacent: a wide fan-Out's run generates an increment for each engine event, and they are displayed in the window.
 * Other runs are separated from row operations, and only merging adjacent ones means that none of them can be merged.
 *
 * why the goal is**at last**One instead of earlier: When the merge is successful all the way, there will be at most one increment left for the same run after the barrier.
 * (Every new one is merged in). At this time, the "earliest" and "last" are the same op, and the merged result is still sitting in the earliest position.
 * `runs[]` The birth order is still preserved. When the merge is rejected, two items will be left in the window. If you still go to**earlier**That combination,
 * It is equivalent to letting the subsequent upsert jump to the deletion of the middle one.**Before**——A key that is deleted first and then added will disappear.
 *
 * The merged op sits in the front position but carries the later revision, so the container revision of apply takes max (see
 * applyWorkflowRunUpdated). merge**Can't spell it out**A complete header, so the two nos for unknown runs will not be-op
 * Becomes born out of thin air (see comments on isCompleteWorkflowRunHeader).
 *
 * Combined payload**beyond line limit**Not merged (the two ops are left as they are, and the final state of the one-by-one delivery remains unchanged): vacate the
 * "Deleted distinct keys in a window ≤ table bounds" is no longer true, and out-of-bounds frames will be dropped entirely. See the reason
 * workflowRunUpdateWithinWireBounds.
 *
 * Return true to indicate that it has been merged (the caller is no longer pushing).
 */
function mergeWorkflowRunUpdate(
  result: ConversationDelta[],
  delta: WorkflowRunUpdatedDelta,
  bounds: WorkflowRunWireBounds | undefined,
): boolean {
  let target = -1;
  for (let i = result.length - 1; i >= 0; i--) {
    const prev = result[i];
    if (prev === undefined || isWorkflowRunBarrier(prev, delta.runId)) break;
    if (prev.op === "workflowRun.updated" && prev.runId === delta.runId) {
      target = i;
      break;
    }
  }
  if (target < 0) return false;
  const merged = mergeWorkflowRunUpdates(result[target] as WorkflowRunUpdatedDelta, delta);
  // When rejected, don't try the earlier line again: that's exactly the way to delete the line in the middle as mentioned above.
  if (!workflowRunUpdateWithinWireBounds(merged, bounds)) return false;
  result[target] = merged;
  return true;
}

/**
 * Semantically preserve merging of delta sequences within a flush window.
 * Input and output are in authoritative log order; pure function, input parameters are not modified.
 *
 * `bounds` Injection port reserved only for testing (the default is the true world): Rule 6 The one that refuses to merge will have thousands of lines in the 1024 world
 * event can be achieved, and it happens to be**Merge equals sequential application**This is the easiest place to break this law.
 */
export function coalesceConversationDeltas(
  deltas: readonly ConversationDelta[],
  bounds?: WorkflowRunWireBounds,
): ConversationDelta[] {
  const result: ConversationDelta[] = [];

  for (const delta of deltas) {
    // Rule 3: row.upserted swallows earlier row.delta with the same rowId.
    // Only backtrack to the nearest barrier (Rule 4), and do not cross the previous upserted/appended with the same rowId——
    // If you cross it, the addition of the "previous generation line" will be swallowed up and the final state will be changed.
    if (delta.op === "row.upserted") {
      for (let i = result.length - 1; i >= 0; i--) {
        const prev = result[i];
        if (prev === undefined || isBarrier(prev)) break;
        if (prev.op === "row.delta" && prev.rowId === delta.row.rowId) {
          result.splice(i, 1);
          continue;
        }
        if (
          (prev.op === "row.upserted" || prev.op === "row.appended") &&
          prev.row.rowId === delta.row.rowId
        ) {
          break;
        }
      }
    }

    // Rule 6: Elimination swallows all previous increments of the run (birth + elimination in the same window = the client has never seen this run,
    // Equivalent to the final state of item-by-item delivery). Backtracking also only goes to the nearest barrier.
    if (delta.op === "workflowRun.removed") {
      for (let i = result.length - 1; i >= 0; i--) {
        const prev = result[i];
        if (prev === undefined || isWorkflowRunBarrier(prev, delta.runId)) break;
        if (prev.op === "workflowRun.updated" && prev.runId === delta.runId) result.splice(i, 1);
      }
    }

    if (delta.op === "workflowRun.updated" && mergeWorkflowRunUpdate(result, delta, bounds))
      continue;

    const last = result[result.length - 1];

    // Rule 1: Splicing of adjacent row.delta with the same (rowId, path).
    if (
      delta.op === "row.delta" &&
      last?.op === "row.delta" &&
      last.rowId === delta.rowId &&
      last.path === delta.path
    ) {
      result[result.length - 1] = {
        op: "row.delta",
        rowId: delta.rowId,
        path: delta.path,
        append: last.append + delta.append,
      };
      continue;
    }

    // Rule 2: Shallow merge of adjacent state.updated (keys of the latter overwrite the former; whole replacement within the key so safe).
    if (delta.op === "state.updated" && last?.op === "state.updated") {
      result[result.length - 1] = {
        op: "state.updated",
        patch: { ...last.patch, ...delta.patch },
      };
      continue;
    }

    // Adjacent row.upserted with the same rowId: leave the last one (transitive of whole row replacement).
    if (
      delta.op === "row.upserted" &&
      last?.op === "row.upserted" &&
      last.row.rowId === delta.row.rowId
    ) {
      result[result.length - 1] = delta;
      continue;
    }

    result.push(delta);
  }

  return result;
}

/**
 * conflation auxiliary (sessions-Index and other latest topics are common): Only the last update of each object is retained by key.
 * Order preserving: reserved items are output in relative order of their "last occurrence".
 */
export function conflateByKey<T>(items: readonly T[], keyOf: (item: T) => string): T[] {
  const lastIndexByKey = new Map<string, number>();
  items.forEach((item, index) => {
    lastIndexByKey.set(keyOf(item), index);
  });
  return items.filter((item, index) => lastIndexByKey.get(keyOf(item)) === index);
}
