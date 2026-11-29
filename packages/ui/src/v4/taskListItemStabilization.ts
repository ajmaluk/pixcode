// Reference stabilization of task list rows (shared across lanes).
//
// sessions-index / Controller tasks-index PixCodeTaskMeta[] will be fully reconstructed for each content frame.
// Even if the content has not changed at all (for example, only the activity timestamp of the list but not consumption has been changed). Downstream treats "new array reference" as new data:
// Grouped view whole tree refresh, virtual machine weight measurement, workspace row cache is invalidate - manifested as
// "When the tool results are output on the right, the entire list on the left is reloaded." Here we do reference stabilization one by one: old objects are reused with equivalent content;
// The entire table is equivalent to reusing the old array, short-circuiting all memo and effects that depend on the identity of the array/element.
import type { PixCodeTaskMeta } from "@pixcode/shared";

export function buildTaskListItemIdentityKey(meta: PixCodeTaskMeta): string {
  return `${meta.workspaceIdentity?.trim() || meta.workspacePath}::${meta.taskId}`;
}

/**
 * Structural equivalence: ignore key insertion order, treat `undefined` values ​​as default (consistent with JSON serialization caliber).
 *
 * `JSON.stringify` is deliberately not used here. Comparison: upstream Controller / tasks-index join uses extensive use of conditional expansion.
 * (`...(x ? { k: v } : {})`) constructs an object. The same content and different key order are always not equal in the string, and the stabilization will be
 * Silence degenerates into "a new reference for each frame" - "the entire list flashes once" and returns silently, with no errors, no logs, and no indicators.
 * Field-by-field comparisons make the implicit assumption that equivalence judgments do not depend on construction order, incidentally short-circuiting at the first difference.
 */
export function areStabilizedValuesEquivalent(left: unknown, right: unknown): boolean {
  if (left === right) {
    return true;
  }
  if (typeof left !== "object" || left === null || typeof right !== "object" || right === null) {
    return false;
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
      return false;
    }
    return left.every((value, index) => areStabilizedValuesEquivalent(value, right[index]));
  }
  const leftRecord = left as Record<string, unknown>;
  const rightRecord = right as Record<string, unknown>;
  const leftKeys = Object.keys(leftRecord).filter((key) => leftRecord[key] !== undefined);
  const rightKeys = Object.keys(rightRecord).filter((key) => rightRecord[key] !== undefined);
  if (leftKeys.length !== rightKeys.length) {
    return false;
  }
  return leftKeys.every((key) => areStabilizedValuesEquivalent(leftRecord[key], rightRecord[key]));
}

/** Field-by-field equivalence (nested field structure comparison; task meta is a small object and the cost is negligible). */
export function areTaskListItemsEquivalent(left: PixCodeTaskMeta, right: PixCodeTaskMeta): boolean {
  return areStabilizedValuesEquivalent(left, right);
}

/** Reference stabilization: Reuse old objects with equivalent entries; reuse the entire old array when the order and content are identical. */
export function stabilizeTaskListItems<T extends PixCodeTaskMeta>(previous: T[], next: T[]): T[] {
  if (previous.length === 0) {
    // Empty snapshots are still equivalent; each return of a new empty array invalidates the entire directory of taskless projects.
    return next.length === 0 ? previous : next;
  }
  const previousByKey = new Map(
    previous.map((meta) => [buildTaskListItemIdentityKey(meta), meta] as const),
  );
  let identical = previous.length === next.length;
  const stabilized = next.map((meta, index) => {
    const previousMeta = previousByKey.get(buildTaskListItemIdentityKey(meta));
    if (previousMeta && areTaskListItemsEquivalent(previousMeta, meta)) {
      if (identical && previous[index] !== previousMeta) {
        identical = false;
      }
      return previousMeta;
    }
    identical = false;
    return meta;
  });
  return identical ? previous : stabilized;
}
