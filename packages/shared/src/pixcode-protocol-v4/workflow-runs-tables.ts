// ============================================================
// Upsert semantics for the **bounded tables** in workflowRuns
// ============================================================
// Split out of workflow-runs-reducer.ts (max-lines gate), following the same precedent as
// -started.ts / -phases.ts / -eviction.ts, and the same discipline: pure functions, no clock,
// no I/O.
//
// These two functions state the two halves of one sentence: how a table recognizes "this is
// the same record", and what to do when it does not fit. The bound semantics are **reject new,
// still update existing** -- freezing a running instance's phase at "queued" is more
// misleading to the reader than listing one instance fewer (that cell in the diagram would
// forever show as not started). Who may make room for newcomers is another matter, covered in
// workflow-runs-eviction.ts.

import type { WorkflowRunPendingQuestion } from "./workflow-runs.js";

/** Result of one bounded upsert. `truncated` = this record **could not enter the table** (as opposed to "already in the table, updated in place"). */
export interface BoundedUpsert<T> {
  list: T[];
  truncated: boolean;
}

/**
 * Upsert into a bounded list by (siteId, ordinal) (this is the dedupe key for the actors /
 * nodes / reports tables alike).
 *
 * `admitNew: false` extends "do not accept new entries" from the bound to other reasons
 * (replayed events, an intermediate phase for an instance outside the table; see `born` in
 * the reducer's node branch), producing output **byte-for-byte identical** to a bound
 * rejection -- because it says the same thing: this instance is not in the table. Callers
 * count accordingly.
 */
export function upsertBoundedByInstance<T extends { siteId: string; ordinal: number }>(
  list: readonly T[],
  entry: T,
  limit: number,
  options: { admitNew?: boolean } = {},
): BoundedUpsert<T> {
  const index = list.findIndex(
    (item) => item.siteId === entry.siteId && item.ordinal === entry.ordinal,
  );
  if (index >= 0) {
    const next = [...list];
    next[index] = entry;
    return { list: next, truncated: false };
  }
  if (options.admitNew === false || list.length >= limit) {
    return { list: [...list], truncated: true };
  }
  return { list: [...list, entry], truncated: false };
}

/**
 * Upsert into the bounded parked-question table by `qid`.
 *
 * Same bound semantics as {@link upsertBoundedByInstance} (reject new, still update existing),
 * just a different key: upgrades have no site instance identity, so qid is their key. It is not
 * merged into one generic function because the **choice** of key is exactly the only thing
 * worth stating here -- after merging, call sites would have to pass a key extractor and
 * readers could no longer tell what this table dedupes by.
 */
export function upsertBoundedByQid(
  list: readonly WorkflowRunPendingQuestion[],
  entry: WorkflowRunPendingQuestion,
  limit: number,
): BoundedUpsert<WorkflowRunPendingQuestion> {
  const index = list.findIndex((item) => item.qid === entry.qid);
  if (index >= 0) {
    const next = [...list];
    next[index] = entry;
    return { list: next, truncated: false };
  }
  if (list.length >= limit) return { list: [...list], truncated: true };
  return { list: [...list, entry], truncated: false };
}
