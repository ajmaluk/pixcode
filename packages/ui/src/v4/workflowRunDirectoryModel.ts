import type {
  V4ConversationWorkflowRunSummary,
  WorkflowRunState,
} from "@pixcode/shared/pixcode-protocol-v4";

/**
 * Pure model of the run directory, the single source of information is the journal.
 *
 * The "Ended · N" on the footer line of the task list and the lines on the directory page must come from the same filtering and bucketing set.
 * If implemented in two parts, the footer may display 5 lines, but the directory will only display 4 lines.
 * So only two entries are exported here, and the count is constructed by ≡ the length of the ended list (see `countEndedWorkflowRuns` at the end of the file).
 */

/**
 * The number of items to be fetched from the directory at one time.
 *
 * **Both callers must use the same value**: The directory page and task list counts each hold a hook instance, and the depth is different.
 * The caliber is different (the default on the CLI side is 16 and the upper limit is 64, see `dynamic-workflow-run-service.ts`
 * `DEFAULT_LIST_RUNS_LIMIT`). Set the upper limit instead of the default: This page is all the history that the user can see.
 * And the 64-line journal summary is a bounded cheap read.
 */
export const WORKFLOW_RUN_DIRECTORY_LIMIT = 64;

/**
 * A line in the directory. It is to find the summary of the query, and only tighten the `toolCallId` to be required - **The elimination occurs when creating the table**,
 * Therefore, the downstream (page, count) cannot get a row that cannot open the details page, so there is no need to judge again.
 */
export type WorkflowRunDirectoryRow = V4ConversationWorkflowRunSummary & { toolCallId: string };

interface WorkflowRunDirectory {
  /** `pending` / `running`: Still moving. */
  running: WorkflowRunDirectoryRow[];
  /** `completed` / `errored` / `stopped`: a bucket, the status word on the line is responsible for clarifying the ending. */
  ended: WorkflowRunDirectoryRow[];
  /**
   * Is this page full (there may be more later). The judgment is based on the number of items returned by the query, not the number of rows after filtering:
   * When the page is full of old run without `toolCallId`, there are zero lines on the screen, but "that's it" is a lie.
   */
  truncated: boolean;
}

/**
 * The run without `toolCallId` cannot open the details page (the `workflow-run` tab requires it to find the static image line in the parent session projection).
 * The user chooses to remove them entirely instead of graying them out. Cost: `tool_call_id` before dropping into the library
 * The old run is therefore not reachable in the GUI.
 */
function hasDetailAnchor(
  summary: V4ConversationWorkflowRunSummary,
): summary is WorkflowRunDirectoryRow {
  return summary.toolCallId !== undefined;
}

function isEnded(summary: V4ConversationWorkflowRunSummary): boolean {
  return summary.status !== "pending" && summary.status !== "running";
}

/**
 * Summary absence (not found yet / ability absence) is an empty directory like zero entries: the caller relies on hook's `null` and `[]`
 * To distinguish between those two things, the model doesn't mix - it just buckets.
 *
 * **No sorting**: Order = Query order = Most recently updated first (sorted at CLI storage layer). Rearrange equals and storage layer here
 * Grab the same decision, and once the two are inconsistent, the list will jump every time it is retrieved.
 */
export function buildWorkflowRunDirectory(
  summaries: readonly V4ConversationWorkflowRunSummary[] | null | undefined,
): WorkflowRunDirectory {
  const rows = (summaries ?? []).filter(hasDetailAnchor);
  return {
    running: rows.filter((row) => !isEnded(row)),
    ended: rows.filter(isEnded),
    truncated: (summaries?.length ?? 0) >= WORKFLOW_RUN_DIRECTORY_LIMIT,
  };
}

/**
 * Count on task list footer row. Use the same table creation function, so it is always equal to the number of rows in the end section of the directory page——
 * This invariant is the raison d’être of this module, don’t cut corners by using `summaries.filter(...)` at the call site.
 */
export function countEndedWorkflowRuns(
  summaries: readonly V4ConversationWorkflowRunSummary[] | null | undefined,
): number {
  return buildWorkflowRunDirectory(summaries).ended.length;
}

/**
 * The trigger key of "Should this journal abstract be retrieved again?" is derived from **live projection**.
 *
 * The shape is "number of runs + number of settled items" because the directory only expresses two things: whether a line is present and which section it is in. then
 * - Start a new run → activate the former (it should appear in "running");
 * - After running a run → the latter moves (it needs to move to "Ended");
 * - Node level progress → neither moves.
 *
 * The last item is the focus of this key. The projected `revision` is raised once every time an engine event comes. Using it as a trigger is equivalent to letting
 * A paged read becomes a stream that follows events; the reader cannot see any difference on the contents page.
 *
 * **Both interfaces share this derivation** (task list count and directory page), the reason is the same as `countEndedWorkflowRuns`:
 * It is not enough to have the same caliber, the freshness must also be consistent - the actual measured failure is "the island is updated, but the page it opens is not updated".
 */
export function workflowRunDirectoryRefreshKey(
  runs: readonly WorkflowRunState[] | null | undefined,
): string {
  const all = runs ?? [];
  const settled = all.filter((run) => run.status !== "pending" && run.status !== "running").length;
  return `${all.length}:${settled}`;
}
