// ============================================================
// Key-level increments of workflowRuns: diff (production side), apply (consumer side) and canonical key order
// ============================================================
// Why it exists: `workflowRuns` is a **high-frequency** state key, and the semantics of `state.updated` is key-level overall replacement.
// An engine event only changes one node, but the entire table needs to be retransmitted - O(N) bytes per event, and O(N²) for a run.
// The node/sub-agent is pressed at 256, and instances are silently lost as soon as the wide fan-out hits the boundary. The roots are all here. This module combines "this step"
// Calculate what has been changed, so that the number of bytes on the line is proportional to the amount of changes, not the size of the state.
//
// There are three structural facts that you need to know before reading the following code, otherwise you will be confused in several places:
//   1. The reducer only eliminates final entries when the table is full and never rearranges them (workflow-runs-eviction.ts). So diff's
//      The fast path is still to press the key to align and compare, and only fall back to the keyed path to calculate "which ones have gone" when they are not aligned; if there is a real rearrangement
//      It cannot recognize it and can only resend it with the whole key (see RESYNC).
//   2. The reducer only creates new objects for the **changed run**, and the references to the other runs and unchanged entries remain unchanged. so
//      The first gate of diff is reference comparison. Deep comparison only occurs on the run that has actually been moved.
//   3. Correctness never relies on references: reference equality is only a fast path, and unequal references always return to structure comparison.
//
// Contract (nailed by property tests): for any pair of reducers (prior, next),
// `JSON.stringify(applyAll(bring prior snapshot of, diff(prior, next)).workflowRuns) === JSON.stringify(next)`
// -- **byte-by-byte**, not just deep equality. Key sequences are therefore first-class citizens of this module, see {@link canonicalWorkflowRun}.

import type {
  ConversationDelta,
  WorkflowRunEntryRef,
  WorkflowRunHeaderKey,
  WorkflowRunRemovedDelta,
  WorkflowRunUpdatedDelta,
} from "./delta.js";
import {
  WORKFLOW_RUNS_LIMITS,
  workflowRunSchema,
  type WorkflowRunActor,
  type WorkflowRunNode,
  type WorkflowRunState,
  type WorkflowRunsState,
} from "./workflow-runs.js";

/**
 * The **canonical key order** of the run object = the declaration order of `workflowRunSchema`.
 *
 * The only aspect of byte-by-byte consistency that is not guaranteed by "value equality" is the key order:reducer use `{...run, new key: v}` advance status,
 * Newly appearing optional keys (reports/phases/concurrency…) are therefore appended to the end of the object in order of arrival, while apply
 * The run is rebuilt without that history. Rearrange each side according to this table once, and the order will be aligned - this is why the reducer
 * The exit also needs to go through this function (that's one place, not two).
 *
 * Derive from schema instead of copying by hand: Copying a run field table by hand has led to accidents (see header comments in delta.ts).
 */
const WORKFLOW_RUN_KEYS = Object.keys(workflowRunSchema.shape) as (keyof WorkflowRunState)[];
const WORKFLOW_RUN_KEY_SET: ReadonlySet<string> = new Set<string>(WORKFLOW_RUN_KEYS);

/** header = run minus two tables synchronized by (siteId, ordinal) increments. The order is still schema declaration order. */
export const WORKFLOW_RUN_HEADER_KEYS: readonly WorkflowRunHeaderKey[] = WORKFLOW_RUN_KEYS.filter(
  (key): key is WorkflowRunHeaderKey => key !== "actors" && key !== "nodes",
);

/**
 * The **required** keys in the header are also derived from the schema (`safeParse(undefined)` can be omitted by =).
 * It is only used in one place: to determine whether the header of `workflowRun.updated` is enough to allow an unknown run to be born.
 */
const runShape = workflowRunSchema.shape as unknown as Record<
  string,
  { safeParse: (value: unknown) => { success: boolean } }
>;
const WORKFLOW_RUN_REQUIRED_HEADER_KEYS: readonly WorkflowRunHeaderKey[] =
  WORKFLOW_RUN_HEADER_KEYS.filter((key) => !runShape[key]!.safeParse(undefined).success);

/** Deduplication keys of two instance tables. The reason for the `\0` separation is literally the same as the reducer's derived actor states: ("a",12) and ("a1",2) cannot collide. */
export function workflowRunEntryKey(entry: { siteId: string; ordinal: number }): string {
  return `${entry.siteId}\0${entry.ordinal}`;
}

/**
 * Rebuild a run object in canonical key order (shallow reconstruction: nested values ​​carry references as they are, they originally come from the same fact).
 *
 * Keys for `undefined` values ​​are treated as absent, aligning with the semantics of `JSON.stringify` - only "key present" and "key present" on the protocol line
 * There are two states of "key absent" and no third state. Keys outside the schema are appended to the end in the original sequence: this module is not qualified to lose data on behalf of the caller.
 */
export function canonicalWorkflowRun(run: WorkflowRunState): WorkflowRunState {
  const source = run as unknown as Record<string, unknown>;
  const canonical: Record<string, unknown> = {};
  for (const key of WORKFLOW_RUN_KEYS) {
    const value = source[key];
    if (value !== undefined) canonical[key] = value;
  }
  for (const key of Object.keys(source)) {
    if (WORKFLOW_RUN_KEY_SET.has(key)) continue;
    const value = source[key];
    if (value !== undefined) canonical[key] = value;
  }
  return canonical as unknown as WorkflowRunState;
}

/**
 * The structure of JSON values ​​is equal. The idempotent criterion of the reducer (originally the `JSON.stringify` comparison of the entire run, each event
 * O(N) bytes) and diff's "Has this key/entry changed?" share this one, and the two criteria will no longer have separate opinions.
 *
 * There are only two differences from `JSON.stringify`, both of which are **more** accurate: the key sequence does not participate in the determination; the key of the `undefined` value
 * Equivalent to absent (stringify also throws them away).
 */
export function jsonValueEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, index) => jsonValueEqual(item, b[index]));
  }
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  let present = 0;
  for (const key of Object.keys(left)) {
    const value = left[key];
    if (value === undefined) continue;
    present += 1;
    if (!jsonValueEqual(value, right[key])) return false;
  }
  let expected = 0;
  for (const key of Object.keys(right)) if (right[key] !== undefined) expected += 1;
  return present === expected;
}

/** The idempotence criterion of reducer: there is no change in the content after the same event is replayed, that is, no delta or revision is generated. */
export function workflowRunUnchanged(previous: WorkflowRunState, next: WorkflowRunState): boolean {
  return jsonValueEqual(previous, next);
}

/**
 * Whether a header is enough for **unknown run to be born**: all required keys are missing.
 *
 * Only the "birth" branch of diff will create a complete header - the `runId` in the increment of the existing run will never change, so it will never exist
 * patch, so several incremental merges (coalesce rule 6) cannot produce a complete header. This invariant is
 * The pivot point on which the merge rule holds up: Merging doesn't turn two no-ops on unknown runs into one out of thin air.
 */
export function isCompleteWorkflowRunHeader(header: unknown): boolean {
  if (typeof header !== "object" || header === null) return false;
  const record = header as Record<string, unknown>;
  return WORKFLOW_RUN_REQUIRED_HEADER_KEYS.every((key) => record[key] !== undefined);
}

/**
 * Key-level increment between two workflowRuns states.
 *
 * There is only one way out: unrecognized structural changes (entries are deleted or rearranged, see file header item 1) or "no op but
 * "revision has moved", the whole key will be resent with `state.updated`. It's completely legal on the protocol (key level wholesale replacement),
 * In coalesce, it is a barrier, and the price is only to return the number of bytes before the transformation.
 */
export function diffWorkflowRunsState(
  prior: WorkflowRunsState | undefined,
  next: WorkflowRunsState,
): ConversationDelta[] {
  const priorRuns = prior?.runs ?? [];
  const nextIds = new Set(next.runs.map((run) => run.runId));
  const ops: ConversationDelta[] = [];
  // Eliminate the first run, in prior order: the client first removes the run that left, and the remaining increments are applied to the living table.
  for (const run of priorRuns) {
    if (nextIds.has(run.runId)) continue;
    ops.push({ op: "workflowRun.removed", runId: run.runId, revision: next.revision });
  }
  const priorById = new Map(priorRuns.map((run) => [run.runId, run]));
  for (const run of next.runs) {
    const before = priorById.get(run.runId);
    if (before === run) continue;
    const op = diffWorkflowRun(before, run, next.revision);
    if (op === null) return [{ op: "state.updated", patch: { workflowRuns: next } }];
    if (op !== undefined) ops.push(op);
  }
  // There is no op but the revision has changed: the container version does not have its own carrier and can only be reissued with the whole key.
  // The reducer doesn't produce this kind of input (it returns null if there are no changes), so this won't make it to production.
  if (ops.length === 0 && (prior?.revision ?? -1) !== next.revision) {
    return [{ op: "state.updated", patch: { workflowRuns: next } }];
  }
  return ops;
}

/** Increment for a single run: `undefined` = no change, `null` = unrecognized structural change (integer reissue). */
function diffWorkflowRun(
  before: WorkflowRunState | undefined,
  run: WorkflowRunState,
  revision: number,
): WorkflowRunUpdatedDelta | undefined | null {
  const source = run as unknown as Record<string, unknown>;
  // key is a combination of header keys. When writing back key by key, TS will narrow the value to never; here it is assembled according to the record and reshaped at the exit.
  const patch: Record<string, unknown> = {};
  const cleared: WorkflowRunHeaderKey[] = [];
  if (before === undefined) {
    // Birth: The entire header (including runId, which the client uses to determine whether the op is qualified to build a table) + all entries.
    for (const key of WORKFLOW_RUN_HEADER_KEYS) {
      const value = source[key];
      if (value !== undefined) patch[key] = value;
    }
    return {
      op: "workflowRun.updated",
      runId: run.runId,
      revision,
      run: patch as WorkflowRunUpdatedDelta["run"],
      ...(run.actors.length > 0 ? { actors: [...run.actors] } : {}),
      ...(run.nodes.length > 0 ? { nodes: [...run.nodes] } : {}),
    };
  }
  const previous = before as unknown as Record<string, unknown>;
  for (const key of WORKFLOW_RUN_HEADER_KEYS) {
    const left = previous[key];
    const right = source[key];
    if (left === right) continue;
    if (right === undefined) {
      cleared.push(key);
      continue;
    }
    if (left !== undefined && jsonValueEqual(left, right)) continue;
    patch[key] = right;
  }
  const actors = diffWorkflowRunEntries(before.actors, run.actors);
  const nodes = diffWorkflowRunEntries(before.nodes, run.nodes);
  if (actors === null || nodes === null) return null;
  const changedHeader = Object.keys(patch).length > 0 || cleared.length > 0;
  if (!changedHeader && actors === undefined && nodes === undefined) return undefined;
  // Key order = application order (header → delete → upsert): When the same key is deleted and then added, it falls at the end of the table, which is the same as the order of application.
  // The two ops are consistent.
  return {
    op: "workflowRun.updated",
    runId: run.runId,
    revision,
    ...(Object.keys(patch).length > 0 ? { run: patch as WorkflowRunUpdatedDelta["run"] } : {}),
    ...(cleared.length > 0 ? { cleared } : {}),
    ...(actors?.removed.length ? { removedActors: actors.removed } : {}),
    ...(nodes?.removed.length ? { removedNodes: nodes.removed } : {}),
    ...(actors?.changed.length ? { actors: actors.changed } : {}),
    ...(nodes?.changed.length ? { nodes: nodes.changed } : {}),
  };
}

/** Changes in this step of an instance table: removed entries (with only identities) + changed entries (the entire entry, in the order of next). */
interface EntryDiff<T> {
  removed: WorkflowRunEntryRef[];
  changed: T[];
}

/**
 * Changes between two instance tables. `undefined` = no change, `null` = unrecognized structural change (integer reissue).
 *
 * The fast path is aligned by **subscript** Comparison: The normal state of the reducer is append and in-place update. Unmodified entries on this path are only done once.
 * Pointer comparison. The first misalignment (the identity of the subscript is different, or prior is longer than next) indicates that an entry has left - that is to vacate the position.
 * (workflow-runs-eviction.ts), so we retreated to the keyed path to figure out "which ones have gone".
 *
 * The keying path still requires **survivors to be aligned by subscript**: order changes other than deletion cannot be expressed in this model (not in the protocol)
 * Entry move syntax), only the whole key can be resent.
 */
function diffWorkflowRunEntries<T extends { siteId: string; ordinal: number }>(
  before: readonly T[],
  after: readonly T[],
): EntryDiff<T> | undefined | null {
  if (before === after) return undefined;
  if (before.length <= after.length) {
    const changed: T[] = [];
    let aligned = true;
    for (let index = 0; index < after.length && aligned; index += 1) {
      const entry = after[index]!;
      const previous = before[index];
      if (previous === undefined) {
        changed.push(entry);
        continue;
      }
      if (previous === entry) continue;
      if (previous.siteId !== entry.siteId || previous.ordinal !== entry.ordinal) aligned = false;
      else if (!jsonValueEqual(previous, entry)) changed.push(entry);
    }
    if (aligned) return changed.length > 0 ? { removed: [], changed } : undefined;
  }
  return diffWorkflowRunEntriesByKey(before, after);
}

function diffWorkflowRunEntriesByKey<T extends { siteId: string; ordinal: number }>(
  before: readonly T[],
  after: readonly T[],
): EntryDiff<T> | undefined | null {
  const survives = new Set(after.map(workflowRunEntryKey));
  const removed: WorkflowRunEntryRef[] = [];
  const survivors: T[] = [];
  for (const entry of before) {
    if (survives.has(workflowRunEntryKey(entry))) survivors.push(entry);
    else removed.push({ siteId: entry.siteId, ordinal: entry.ordinal });
  }
  if (survivors.length > after.length) return null;
  const changed: T[] = [];
  for (let index = 0; index < after.length; index += 1) {
    const entry = after[index]!;
    const previous = survivors[index];
    if (previous === undefined) {
      changed.push(entry);
      continue;
    }
    // The survivors must still sit on the next prefix in the original order, otherwise it will be a reordering-returning to the whole key and resending.
    if (previous.siteId !== entry.siteId || previous.ordinal !== entry.ordinal) return null;
    if (previous === entry || jsonValueEqual(previous, entry)) continue;
    changed.push(entry);
  }
  if (removed.length === 0 && changed.length === 0) return undefined;
  return { removed, changed };
}

/**
 * Application of `workflowRun.updated`.
 *
 * Container revision takes **max**: coalesce allows merging later ops into earlier positions (Rule 6), so the output sequence
 * The last entry does not necessarily carry the highest revision. revision is monotonic according to the contract, and max makes "the final state before and after the merge consistent byte by byte"
 * The law does not depend on the position of op.
 *
 * Identity: The unchanged run and the unchanged entry remain referenced, and the changed run and container are new objects - the GUI is exactly the same
 * These two levels of references serve as memo.
 */
export function applyWorkflowRunUpdated(
  state: WorkflowRunsState | undefined,
  delta: WorkflowRunUpdatedDelta,
): WorkflowRunsState {
  const runs = state?.runs ?? [];
  const revision = Math.max(state?.revision ?? 0, delta.revision);
  const index = runs.findIndex((run) => run.runId === delta.runId);
  if (index < 0) {
    // Unknown run + complete header = birth; unknown run + incomplete header = This op is not talking about the facts in the hands of the client.
    // Treat as no-op (the same ruling as row.upserted hitting unloaded rows), and just let the container revision catch up.
    if (!isCompleteWorkflowRunHeader(delta.run)) {
      return state !== undefined && state.revision === revision ? state : { revision, runs };
    }
    const born = canonicalWorkflowRun({
      ...(delta.run as Partial<WorkflowRunState>),
      actors: delta.actors === undefined ? [] : [...delta.actors],
      nodes: delta.nodes === undefined ? [] : [...delta.nodes],
    } as WorkflowRunState);
    return { revision, runs: [...runs, born] };
  }
  const existing = runs[index]!;
  const merged: Record<string, unknown> = { ...existing, ...delta.run };
  // "Zero ⇒ key absent" is a protocol for several keys, so the increment must say "this key is gone".
  for (const key of delta.cleared ?? []) delete merged[key];
  // Application order: header → delete → upsert. When the same key is deleted and added in an op, it falls at the end of the table, and the order is applied
  // The results of the two ops are consistent; conversely (adding first and then deleting) will remove an entry that has just returned.
  const actors = removeWorkflowRunEntries(existing.actors, delta.removedActors);
  const nodes = removeWorkflowRunEntries(existing.nodes, delta.removedNodes);
  if (actors !== existing.actors) merged.actors = actors;
  if (nodes !== existing.nodes) merged.nodes = nodes;
  if (delta.actors !== undefined && delta.actors.length > 0) {
    merged.actors = upsertWorkflowRunEntries(actors, delta.actors);
  }
  if (delta.nodes !== undefined && delta.nodes.length > 0) {
    merged.nodes = upsertWorkflowRunEntries(nodes, delta.nodes);
  }
  const next = [...runs];
  next[index] = canonicalWorkflowRun(merged as unknown as WorkflowRunState);
  return { revision, runs: next };
}

/** Application of `workflowRun.removed`: Remove this run. Unknown runId Just let revision keep up. */
export function applyWorkflowRunRemoved(
  state: WorkflowRunsState | undefined,
  delta: WorkflowRunRemovedDelta,
): WorkflowRunsState {
  const runs = state?.runs ?? [];
  const revision = Math.max(state?.revision ?? 0, delta.revision);
  const remaining = runs.filter((run) => run.runId !== delta.runId);
  if (remaining.length === runs.length) {
    return state !== undefined && state.revision === revision ? state : { revision, runs };
  }
  return { revision, runs: remaining };
}

/**
 * Press (siteId, ordinal) to remove entries; if none is hit, return **the same array** (references to tables not mentioned must be kept).
 * Missed keys are well-defined no-ops: merge takes the union of the deletions of two ops, some of which are in the hands of this client
 * Never been there at all.
 */
function removeWorkflowRunEntries<T extends { siteId: string; ordinal: number }>(
  current: readonly T[],
  removed: readonly { siteId: string; ordinal: number }[] | undefined,
): T[] {
  if (removed === undefined || removed.length === 0) return current as T[];
  const dropped = new Set(removed.map(workflowRunEntryKey));
  const next = current.filter((entry) => !dropped.has(workflowRunEntryKey(entry)));
  return next.length === current.length ? (current as T[]) : next;
}

/**
 * Press (siteId, ordinal) upsert: existing keys are replaced in place and new keys are appended to the end.
 *
 * Clients **Never** impose any upper bounds (maxNodes/maxActors/maxRuns): only producers are eligible for elimination, and
 * Elimination must be spoken (`workflowRun.removed` / `removedActors` / `removedNodes`). Client cuts by itself
 * It will only cause the two sides to quietly bifurcate.
 */
function upsertWorkflowRunEntries<T extends { siteId: string; ordinal: number }>(
  current: readonly T[],
  incoming: readonly T[],
): T[] {
  const next = [...current];
  const indexByKey = new Map<string, number>();
  next.forEach((entry, index) => indexByKey.set(workflowRunEntryKey(entry), index));
  for (const entry of incoming) {
    const key = workflowRunEntryKey(entry);
    const index = indexByKey.get(key);
    if (index === undefined) {
      indexByKey.set(key, next.length);
      next.push(entry);
      continue;
    }
    next[index] = entry;
  }
  return next;
}

/**
 * Are the four entry tables of a `workflowRun.updated` within the upper bound of the line?
 *
 * What really goes out of bounds is **two delete tables**. The merged upsert table itself has boundaries: according to the merge rules, the key of the upsert comes first
 * Everything deleted by the latter has been removed, so every remaining key is still in the table after this op is applied, and the table itself ≤ bounds.
 * The delete table does not have this guardrail - the merge cannot distinguish between "keys that were just born and eliminated in the window" and "keys that the client has already held".
 * Each elimination makes way for a space, so more than 1024 different keys can be deleted in a wide enough flush window.
 * This was impossible before elimination: the table only increases but never decreases, and the number of different keys that have been touched in one lifetime is at most the number of table bounds.
 *
 * Out-of-bounds payloads will not strip a key, causing the entire patch to fail to parse, the entire frame to be dropped, and the subscription to be silent from now on.
 * (workflow-runs.ts records the shape of the accident), and the publisher’s double guarantee (500 op / 1 MiB) is in this
 * It won't make any noise at all. Check all four tables because this gate is cheap and you should not rely on the argument above to always be true.
 *
 * Merging is an optimization, so it is always safe to refuse to merge: both ops are each in bounds, and the final state delivered one by one is not different by one byte.
 */
export function workflowRunUpdateWithinWireBounds(
  delta: WorkflowRunUpdatedDelta,
  limits: WorkflowRunWireBounds = WORKFLOW_RUNS_LIMITS,
): boolean {
  return (
    (delta.actors?.length ?? 0) <= limits.maxActors &&
    (delta.removedActors?.length ?? 0) <= limits.maxActors &&
    (delta.nodes?.length ?? 0) <= limits.maxNodes &&
    (delta.removedNodes?.length ?? 0) <= limits.maxNodes
  );
}

/**
 * The line bounds of the entry table. Injection port reserved only for testing (default is {@link WORKFLOW_RUNS_LIMITS}): true limit is 1024,
 * The path of "merge rejection" can only be reached in a small boundary, and the property test requires that it is actually reached.
 */
export interface WorkflowRunWireBounds {
  readonly maxActors: number;
  readonly maxNodes: number;
}

/** Merge two `workflowRun.updated` with the same run (the payload part of coalesce rule 6, the rule itself is in coalesce.ts). */
export function mergeWorkflowRunUpdates(
  earlier: WorkflowRunUpdatedDelta,
  later: WorkflowRunUpdatedDelta,
): WorkflowRunUpdatedDelta {
  const run: Record<string, unknown> = { ...earlier.run, ...later.run };
  // The header key and `cleared` are the opposite of each other, and must cancel each other when merging: the post-set value key is no longer "cleared",
  // Keys cleared later no longer have a value. Leaving half will cause apply to write before deleting (or delete before writing), and the result depends on the key order.
  const laterCleared = new Set<string>(later.cleared ?? []);
  for (const key of laterCleared) delete run[key];
  const cleared: WorkflowRunHeaderKey[] = [];
  for (const key of earlier.cleared ?? []) {
    if (run[key] === undefined && !cleared.includes(key)) cleared.push(key);
  }
  for (const key of later.cleared ?? []) {
    if (!cleared.includes(key)) cleared.push(key);
  }
  const removedActors = mergeRemovedRefs(earlier.removedActors, later.removedActors);
  const removedNodes = mergeRemovedRefs(earlier.removedNodes, later.removedNodes);
  const actors = mergeEntryLists<WorkflowRunActor>(
    earlier.actors,
    later.actors,
    later.removedActors,
  );
  const nodes = mergeEntryLists<WorkflowRunNode>(earlier.nodes, later.nodes, later.removedNodes);
  return {
    op: "workflowRun.updated",
    runId: later.runId,
    // Take the highest water level: the merged op sits in the front position, and the container version is still at the highest revision relying on the max of apply.
    revision: Math.max(earlier.revision, later.revision),
    ...(Object.keys(run).length > 0 ? { run: run as WorkflowRunUpdatedDelta["run"] } : {}),
    ...(cleared.length > 0 ? { cleared } : {}),
    ...(removedActors === undefined ? {} : { removedActors }),
    ...(removedNodes === undefined ? {} : { removedNodes }),
    ...(actors === undefined ? {} : { actors }),
    ...(nodes === undefined ? {} : { nodes }),
  };
}

/** The deletions on both sides are combined and deduplicated according to the first occurrence (deletion is filtered by key, the order does not affect the result, only the bytes). */
function mergeRemovedRefs(
  earlier: readonly WorkflowRunEntryRef[] | undefined,
  later: readonly WorkflowRunEntryRef[] | undefined,
): WorkflowRunEntryRef[] | undefined {
  if (earlier === undefined && later === undefined) return undefined;
  const merged: WorkflowRunEntryRef[] = [];
  const seen = new Set<string>();
  for (const ref of [...(earlier ?? []), ...(later ?? [])]) {
    const key = workflowRunEntryKey(ref);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(ref);
  }
  return merged.length > 0 ? merged : undefined;
}

/**
 * The entry table will be overwritten by the later key, and the order will be preserved by first occurrence; if there are no entries on both sides, undefined will be returned (the key will not be created).
 *
 * **Any keys of the first upsert that are deleted by the latter will be removed**: When the sequence is applied, it will be listed first and then removed by the latter, so after merging
 * It shouldn't be in the op at all. If the latter adds the same key back, it only appears once in the latter's list and falls at the end of the list.
 * ——Sequential application results in exactly this position.
 */
function mergeEntryLists<T extends { siteId: string; ordinal: number }>(
  earlier: readonly T[] | undefined,
  later: readonly T[] | undefined,
  laterRemoved: readonly WorkflowRunEntryRef[] | undefined,
): T[] | undefined {
  if (earlier === undefined && later === undefined) return undefined;
  const dropped = new Set((laterRemoved ?? []).map(workflowRunEntryKey));
  const kept =
    dropped.size === 0
      ? (earlier ?? [])
      : (earlier ?? []).filter((entry) => !dropped.has(workflowRunEntryKey(entry)));
  const merged = upsertWorkflowRunEntries(kept, later ?? []);
  return merged.length > 0 ? merged : undefined;
}
