import type { ConversationRow, ToolCallRow } from "@pixcode/shared/pixcode-protocol-v4";
import type { WorkflowDraftPosition } from "@/ToolCallBlocks/shared.js";
import {
  isPlainRecord,
  readWorkflowAmendTarget,
} from "@/ToolCallBlocks/renderers/createWorkflowInput.js";
import { isAmendWorkflowToolCall, isCreateWorkflowToolCall } from "@/lib/workflowToolNames.js";

/**
 * Workflow tool row → connection table of draft position (draft number and whether it has been replaced), the row window is built in one go
 *
 * A script that cannot be written is not a failure: nothing is run, the model is returned after diagnosis, and the model is modified before being submitted. The card says "Which draft is it" and "Is there any more to follow?"
 * "Updated Draft", these two facts are not on a single line and can only be read from the line sequence; the reading method is only implemented in this place, and the card only reads the result.
 *
 * rule:
 * - Lineage: tool name, revision plus predecessor `run_id`. Creations are numbered between creations, and revisions for each run are numbered starting from 1;
 * - Manuscript number: 1 + The number of lines in the same pedigree and the same round that cannot be edited (`ok === false`) since the last time (`display.ok === true`) was edited;
 *   Rows without display (streaming, pending confirmation, rejected, canceled) are neither counted nor cleared; the new round starts from 1;
 * - Replaced: There are rows after the same pedigree in the window (the same round or subsequent rounds count).
 *
 * The row window is bounded: the draft numbers of the previous drafts will be smaller when they slide out of the window. The manuscript number is for display only and has no other readers.
 */
export function buildWorkflowDraftByToolCallId(
  rows: readonly ConversationRow[] | undefined,
): ReadonlyMap<string, WorkflowDraftPosition> {
  const byToolCallId = new Map<string, WorkflowDraftPosition>();
  // Lineage → toolCallId of the most recent line in this lineage (used to mark it as being replaced when the following line appears).
  const latestByLineage = new Map<string, string>();
  // "Pedigree + Round" → The number of consecutive failures since the last compilation.
  const failuresByLineageTurn = new Map<string, number>();

  for (const row of rows ?? []) {
    if (row.kind !== "toolCall") continue;
    const lineage = workflowDraftLineage(row);
    if (lineage === undefined) continue;

    const previous = latestByLineage.get(lineage);
    if (previous !== undefined) {
      const position = byToolCallId.get(previous);
      if (position !== undefined) byToolCallId.set(previous, { ...position, superseded: true });
    }
    latestByLineage.set(lineage, row.toolCallId);

    const turnKey = `${lineage}\u0000${row.turnId}`;
    const failures = failuresByLineageTurn.get(turnKey) ?? 0;
    byToolCallId.set(row.toolCallId, { ordinal: failures + 1, superseded: false });

    const compiled = readCompiled(row);
    if (compiled === false) failuresByLineageTurn.set(turnKey, failures + 1);
    if (compiled === true) failuresByLineageTurn.set(turnKey, 0);
  }
  return byToolCallId;
}

function workflowDraftLineage(row: ToolCallRow): string | undefined {
  if (isAmendWorkflowToolCall(row)) {
    return `amend\u0000${readWorkflowAmendTarget(row.input) ?? ""}`;
  }
  return isCreateWorkflowToolCall(row) ? "create" : undefined;
}

/**
 * Has this line been edited: `true` / `false` is read as display, and without display it is `undefined`.
 * The canonical location of display is `output.display`, and the top-level `display` is the compatible channel for old snapshots
 * (Same priority as `toolCallRowToLegacyNode`. Once the two reading methods diverge, the card and manuscript number will have their own words).
 */
function readCompiled(row: ToolCallRow): boolean | undefined {
  const display: unknown = row.output?.display ?? row.display;
  if (!isPlainRecord(display) || display.kind !== "create_workflow") return undefined;
  return typeof display.ok === "boolean" ? display.ok : undefined;
}
