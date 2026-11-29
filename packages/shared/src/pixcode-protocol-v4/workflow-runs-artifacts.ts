// ============================================================
// The user interface product part in workflowRuns reduction
// ============================================================
// Detached from workflow-runs-reducer.ts (max-lines gate), the same precedent as workflow-runs-concurrency.ts:
// The main reduction leaves only the assignment of switch, and the three rules of production live here. Same discipline: pure functions, no clocks, no I/O.
//
// ⚠ Terminology: The artifact of this module is the script
// `artifact.*` output published for **users** to see. Called by `resultPreview` in main reduction
// The artifact in `serializeWorkflowArtifact` (workflow-artifact.ts, singular) is **another meaning**
// ——The engine's internal name for "script top-level return value" is for the model to see. The two have nothing to do with each other.
//
// Each of the three rules has its own key. This is the most important sentence of this module:
//   artifact-published ⇒ press **product id** upsert. Re-release with the same ID is a new version and must cover the same card;
//                        The two versions of the same id come from two different **site instances**, so this cannot
//                        Use nodes/actors/reports with the (siteId, ordinal) key.
//   artifact-failed ⇒ inactive state (in the main reduction, there is only one return line). Failed line not claiming id /kind /
//                        version, there is nothing to upsert.
//   report(artifactId) ⇒ Increase the itemCount of this id by one. The deduplication key returns to (siteId, ordinal) - it is a
//                        report, the identity is still the identity of report.

import {
  WORKFLOW_ARTIFACT_LIMITS,
  type WorkflowRunArtifactKind,
  type WorkflowRunArtifactSummary,
} from "./workflow-artifacts.js";

/** Six member categories of products. The reduction does not verify the schema, so it comes with a closed set table interpretation. */
const ARTIFACT_KINDS: ReadonlySet<string> = new Set<WorkflowRunArtifactKind>([
  "file",
  "markdown",
  "chart",
  "table",
  "metrics",
  "board",
]);

/**
 * `ArtifactVersionRecord` in `artifact-published` payload → **latest version metadata** in snapshot.
 *
 * Crop out `versions` / `spec` / `description` / `uri` / `sourcePath` / `publishedAt`: the snapshot is
 * For high-frequency status keys, its readers only need to "what products are there, which version is it now, and whether it has changed." Full metadata transfer
 * `workflowRunArtifacts` query, byte walking `workflowRunArtifactRead` - the authority is always in the journal.
 *
 * `id` / `kind` / `version` If any one is missing, it cannot be displayed (returns undefined, only raises the water level): a card whose type cannot be recognized
 * Neither icons can be selected nor renderers dispatched. If the remaining fields are present, they will be present; if they are not present, the whole key will be absent.
 */
export function workflowArtifactSummary(value: unknown): WorkflowRunArtifactSummary | undefined {
  if (!isPlainRecord(value)) return undefined;
  const id = nonEmptyString(value.id);
  const kind = nonEmptyString(value.kind);
  const version = value.version;
  if (id === undefined || kind === undefined || !ARTIFACT_KINDS.has(kind)) return undefined;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) return undefined;
  const title = nonEmptyString(value.title);
  const contentType = nonEmptyString(value.contentType);
  const bytes = value.bytes;
  return {
    id: id.slice(0, WORKFLOW_ARTIFACT_LIMITS.maxIdLength),
    kind: kind as WorkflowRunArtifactKind,
    ...(title === undefined
      ? {}
      : { title: title.slice(0, WORKFLOW_ARTIFACT_LIMITS.maxTitleLength) }),
    version: Math.min(version, WORKFLOW_ARTIFACT_LIMITS.maxVersions),
    ...(contentType === undefined ? {} : { contentType: contentType.slice(0, 128) }),
    ...(typeof bytes === "number" && Number.isInteger(bytes) && bytes >= 0 ? { bytes } : {}),
    ...(value.primary === true ? { primary: true as const } : {}),
  };
}

/**
 * Upsert into the bounded product table by **product id** and **retain the `itemCount`** of existing entries.
 *
 * Preserving the count is the only real difference between this function and `upsertBoundedByInstance`, and the reason for its existence: new version
 * There is no `itemCount` in the record (that is counted by the tag report, not the fact at the time of release), and the entire replacement will
 * The count of a kanban board that is being fed data is cleared - the refresh signal is reset to zero, and the kanban board no longer takes incremental counts.
 *
 * The boundary-breaking semantics are of the same family as the other three tables: new entries are rejected, and existing entries are updated as usual.
 */
export function upsertBoundedByArtifactId(
  list: readonly WorkflowRunArtifactSummary[],
  entry: WorkflowRunArtifactSummary,
  limit: number,
): { list: WorkflowRunArtifactSummary[]; truncated: boolean } {
  const index = list.findIndex((item) => item.id === entry.id);
  if (index >= 0) {
    const previous = list[index]!;
    const next = [...list];
    next[index] = {
      ...entry,
      ...(previous.itemCount === undefined ? {} : { itemCount: previous.itemCount }),
    };
    return { list: next, truncated: false };
  }
  if (list.length >= limit) return { list: [...list], truncated: true };
  return { list: [...list, entry], truncated: false };
}

/**
 * A tagged `report` falls on a product: increase the `itemCount` of that id by one.
 *
 * If there is no such id in the table, the count is ignored (return to the original table, and the entries will still be entered into `reports` as usual). This is not possible during runtime
 * ——The tag of `report(item, tag)` must be declared as a preset product first, otherwise the engine failRun——so this is purely
 * Defense: When events are out of order or the payload is incomplete, it is better to lose one count than to create a card out of thin air that has no spec and cannot be rendered.
 *
 * **Counting misalignment is intentional. ** The deduplication key (siteId, ordinal) comes from the `reports` table, and that table has 64 entries
 * New entries will be rejected later - a replayed tag report after exceeding the limit will not recognize that it is a replay and will be multiplied once. select this
 * The direction is because the responsibility of `itemCount` is just to refresh the signal: most of the time, let the Kanban board send one more time with `afterSequence`
 * Incremental query, getting back zero rows, harmless; a few times (for example, changing to "no more counting if it exceeds the limit") will cause the polyline to be at the 64th point
 * Frozen forever, and that's the raison d'être of this trait. `truncated` is set when the boundary is hit, so the reader knows `reports`
 * Both are approximate with `itemCount`; the **authoritative** count of the item is in the journal, obtained by paging through `workflowRunArtifactData`.
 */
export function countTaggedReport(
  list: readonly WorkflowRunArtifactSummary[] | undefined,
  artifactId: string,
): WorkflowRunArtifactSummary[] | undefined {
  if (list === undefined) return undefined;
  const index = list.findIndex((item) => item.id === artifactId);
  // Return undefined = **This key does not need to be touched**: The caller does not write artifacts at all, so idempotent replay results
  // byte-for-byte identical run objects, the top-level JSON comparison then returns null.
  if (index < 0) return undefined;
  const previous = list[index]!;
  const next = [...list];
  next[index] = { ...previous, itemCount: (previous.itemCount ?? 0) + 1 };
  return next;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}
