// How lineage fields are read: two narrow readers used when the reducer carries
// `resumedFrom` / `supersededBy` and stopReason from the progress payload.
// Extracted to a separate file because the main reducer is at oxlint's 400-line limit.

import { WORKFLOW_RUN_STOP_REASONS } from "./workflow-observation-display.js";
import type { WorkflowRunState } from "./workflow-runs.js";

/** The run id field on the payload: only a non-empty string counts as present. */
export function readRunIdField(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/** Stop reason on the payload: values outside the allowlist (new terms unknown to older CLIs, or corrupted payloads) are read as absent rather than dropping the entire frame. */
export function readWorkflowRunStopReason(value: unknown): WorkflowRunState["stopReason"] {
  return typeof value === "string" &&
    (WORKFLOW_RUN_STOP_REASONS as readonly string[]).includes(value)
    ? (value as WorkflowRunState["stopReason"])
    : undefined;
}
