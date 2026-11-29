// Canonical implementation of Delta application semantics (pure functions).
// This is part of the protocol semantics: coalesce’s “semantic preservation” uses this function as the referee——
// applyAll(s, coalesce(ds)) must be byte-for-byte consistent with applyAll(s, ds) (golden test).
// The apply logic of the client store is a hosted rewrite of this function, and no additional branches may be introduced.
import type { StreamablePath } from "./core.js";
import type { ConversationDelta } from "./delta.js";
import type { ConversationRow } from "./rows.js";
import type { ConversationSnapshot } from "./snapshot.js";
import { applyWorkflowRunRemoved, applyWorkflowRunUpdated } from "./workflow-runs-delta.js";

/**
 * It is only used by the server for batch reduction in unreleased candidate snapshots.
 *
 * When cold recovery calls immutable apply one by one, each append/upsert will copy the data that grows with history.
 * rows.window, and again linearly looking up the rowId, thus degenerating to O(N²) for long sessions. The candidate snapshot is not yet visible to the outside world,
 * The same array and incremental index can be reused within this clear isolation boundary; ordinary clients still use the above
 * Immutable semantics prevent published snapshots from being tampered with by subsequent events.
 */
export interface MutableConversationSnapshotAccumulator {
  snapshot: ConversationSnapshot;
  rowIndexById: Map<number, number>;
}

export function createMutableConversationSnapshotAccumulator(
  snapshot: ConversationSnapshot,
): MutableConversationSnapshotAccumulator {
  const window = [...snapshot.rows.window];
  return {
    snapshot: {
      ...snapshot,
      rows: { ...snapshot.rows, window },
    },
    rowIndexById: new Map(window.map((row, index) => [row.rowId, index])),
  };
}

// row.delta is only allowed to operate on streaming rows (§4.4.4 Invariants, guaranteed by the server).
// This function is implemented according to the protocol semantics as: no-op when the path does not exist/the line does not exist (§4.3: patch hits unloaded line = no-op).
function appendToRow(row: ConversationRow, path: StreamablePath, append: string): ConversationRow {
  switch (path) {
    case "text":
      if (row.kind === "assistantText" || row.kind === "reasoning") {
        return { ...row, text: row.text + append };
      }
      return row;
    case "inputText":
      if (row.kind === "toolCall") {
        return { ...row, inputText: row.inputText + append };
      }
      return row;
    case "output.text":
      if (row.kind === "toolCall" && row.output) {
        return {
          ...row,
          output: { ...row.output, text: row.output.text + append },
        };
      }
      return row;
    case "summaryText":
      if (row.kind === "subagent") {
        return { ...row, summaryText: row.summaryText + append };
      }
      return row;
  }
}

/** Apply a single delta and return a new snapshot (the input parameters are not modified). */
export function applyConversationDelta(
  snapshot: ConversationSnapshot,
  delta: ConversationDelta,
): ConversationSnapshot {
  switch (delta.op) {
    case "row.appended":
      return {
        ...snapshot,
        rows: {
          ...snapshot.rows,
          window: [...snapshot.rows.window, delta.row],
          totalCount: snapshot.rows.totalCount + 1,
          firstRowId: snapshot.rows.firstRowId ?? delta.row.rowId,
        },
      };
    case "row.upserted": {
      // The rowId in the window is unique (rows.ts: monotonic within the session and never reused). Searching from the end has the same result as searching from the beginning.
      // The target of an upsert/delta is almost always the tail streaming line; findIndex from the beginning causes each delta to scan the entire history.
      const index = snapshot.rows.window.findLastIndex((row) => row.rowId === delta.row.rowId);
      // §4.3: rowId = no-op not loaded (evicted rows can only be retrieved via rows/range).
      if (index === -1) return snapshot;
      const window = [...snapshot.rows.window];
      window[index] = delta.row;
      return { ...snapshot, rows: { ...snapshot.rows, window } };
    }
    case "row.removed": {
      const window = snapshot.rows.window.filter((row) => row.rowId < delta.fromRowId);
      const removed = snapshot.rows.window.length - window.length;
      const removesEntireActiveBranch =
        snapshot.rows.firstRowId !== null && delta.fromRowId <= snapshot.rows.firstRowId;
      return {
        ...snapshot,
        rows: {
          ...snapshot.rows,
          window,
          // rowId continues to increase monotonically after the first round of rewind; if the old firstRowId is retained, the UI will
          // The rowId hole left by the old branch is misjudged as "loaded earlier". Both the full volume and the tail window must be in the first row
          // Clear the active-branch paging anchor point and count when starting to crop, and create a new first row next time append is performed.
          totalCount: removesEntireActiveBranch
            ? 0
            : Math.max(0, snapshot.rows.totalCount - removed),
          firstRowId: removesEntireActiveBranch ? null : snapshot.rows.firstRowId,
        },
      };
    }
    case "row.delta": {
      const index = snapshot.rows.window.findLastIndex((row) => row.rowId === delta.rowId);
      const target = snapshot.rows.window[index];
      if (index === -1 || target === undefined) return snapshot;
      const window = [...snapshot.rows.window];
      window[index] = appendToRow(target, delta.path, delta.append);
      return { ...snapshot, rows: { ...snapshot.rows, window } };
    }
    case "state.updated":
      // Key-level overall replacement: Keys present in the patch are overwritten and never merged deeply.
      return { ...snapshot, ...delta.patch };
    case "pluginUi.resourceUpdated":
    case "pluginUi.resourceListChanged":
    case "pluginUi.instanceClosed":
    case "pluginUi.appToolCall":
      // live-only notification/mailbox delivery: the snapshot is not changed and is distributed separately by the renderer.
      return snapshot;
    // workflowRuns is the only status key with an increment port (the comments in delta.ts explain why). Rules live in full
    // workflow-runs-delta.ts: Both twins only delta it, so there is no room for the semantics of the two sides to diverge.
    case "workflowRun.updated":
      return {
        ...snapshot,
        workflowRuns: applyWorkflowRunUpdated(snapshot.workflowRuns, delta),
      };
    case "workflowRun.removed":
      return {
        ...snapshot,
        workflowRuns: applyWorkflowRunRemoved(snapshot.workflowRuns, delta),
      };
  }
}

/** Apply a sequence of deltas in sequence. */
export function applyConversationDeltas(
  snapshot: ConversationSnapshot,
  deltas: readonly ConversationDelta[],
): ConversationSnapshot {
  let current = snapshot;
  for (const delta of deltas) {
    current = applyConversationDelta(current, delta);
  }
  return current;
}

/**
 * Apply a single delta in place on the unreleased candidate snapshot; the semantics must be consistent with applyConversationDelta.
 * The caller must not expose accumulator.snapshot to subscribers and then continue to call this function.
 */
export function applyConversationDeltaMutable(
  accumulator: MutableConversationSnapshotAccumulator,
  delta: ConversationDelta,
): void {
  const snapshot = accumulator.snapshot;
  switch (delta.op) {
    case "row.appended":
      accumulator.rowIndexById.set(delta.row.rowId, snapshot.rows.window.length);
      snapshot.rows.window.push(delta.row);
      snapshot.rows.totalCount += 1;
      snapshot.rows.firstRowId ??= delta.row.rowId;
      return;
    case "row.upserted": {
      const index = accumulator.rowIndexById.get(delta.row.rowId);
      if (index === undefined) return;
      snapshot.rows.window[index] = delta.row;
      return;
    }
    case "row.removed": {
      const removesEntireActiveBranch =
        snapshot.rows.firstRowId !== null && delta.fromRowId <= snapshot.rows.firstRowId;
      let writeIndex = 0;
      for (const row of snapshot.rows.window) {
        if (row.rowId >= delta.fromRowId) continue;
        snapshot.rows.window[writeIndex] = row;
        writeIndex += 1;
      }
      const removed = snapshot.rows.window.length - writeIndex;
      snapshot.rows.window.length = writeIndex;
      snapshot.rows.totalCount = removesEntireActiveBranch
        ? 0
        : Math.max(0, snapshot.rows.totalCount - removed);
      snapshot.rows.firstRowId = removesEntireActiveBranch ? null : snapshot.rows.firstRowId;
      accumulator.rowIndexById.clear();
      snapshot.rows.window.forEach((row, index) => accumulator.rowIndexById.set(row.rowId, index));
      return;
    }
    case "row.delta": {
      const index = accumulator.rowIndexById.get(delta.rowId);
      if (index === undefined) return;
      const target = snapshot.rows.window[index];
      if (target === undefined) return;
      snapshot.rows.window[index] = appendToRow(target, delta.path, delta.append);
      return;
    }
    case "state.updated":
      // Same as immutable implementation: patch replaces the presence key as a whole and cannot be deep merged.
      Object.assign(snapshot, delta.patch);
      return;
    case "pluginUi.resourceUpdated":
    case "pluginUi.resourceListChanged":
      return;
    // Call the same pure function as the immutable implementation: workflowRuns is a status key, not a rows window, and there is no "append in place" to optimize.
    // and accumulator.snapshot It is originally the candidate snapshot's own object. Assigning a new container will not touch the published snapshot.
    case "workflowRun.updated":
      snapshot.workflowRuns = applyWorkflowRunUpdated(snapshot.workflowRuns, delta);
      return;
    case "workflowRun.removed":
      snapshot.workflowRuns = applyWorkflowRunRemoved(snapshot.workflowRuns, delta);
  }
}

/** Apply a sequence of deltas in-place, in order, only for unpublished candidate snapshots. */
export function applyConversationDeltasMutable(
  accumulator: MutableConversationSnapshotAccumulator,
  deltas: readonly ConversationDelta[],
): void {
  for (const delta of deltas) applyConversationDeltaMutable(accumulator, delta);
}
