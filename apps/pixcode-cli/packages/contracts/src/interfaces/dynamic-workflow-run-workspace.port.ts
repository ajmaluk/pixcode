// ============================================================
// Dynamic Workflow Run Port: Reading type of transcript in workspace
// ============================================================
// docs/dynamic-workflow/transcript-and-notifications.md. cross section with situation
// (dynamic-workflow-run-roster.port.ts), retune (dynamic-workflow-run-retune.port.ts) are the same
// Reason for splitting: dynamic-workflow-run.port.ts reaches the upper limit of oxlint max-lines (400 lines), and these six types
// Self-contained (listing lines and body of a `files.*` / `git.*` / `world.run` call). The public side remains unchanged - over there
// Export it as it is, and the import path of `@pixcode/contracts` will remain unchanged.

// The failed structuring shape remains on the main file (two fields of this group refer to it), so here we reverse import a type:
// Pure type, no runtime edge, each of the two files only describes its own set.
import type { DynamicWorkflowRunError } from "./dynamic-workflow-run.port.js";

/** Kind of workspace node: two world values ​​of journal `dwf_node.kind`. */
export type DynamicWorkflowRunWorkspaceNodeKind = "world-read" | "world-run";

/** The status of the node row, = journal's `NodeRecordStatus` (deliberately reiterated here for the same reason as lifecycle status). */
export type DynamicWorkflowRunWorkspaceNodeStatus = "running" | "completed" | "failed";

/**
 * **Summary** of a line on the list: the numbers that can be reported without solving the text. Used by the storage layer using SQLite’s JSON functions in
 * Calculate (`resultBytes` / `resultCount` / `exitCode` / `stdoutBytes` / `stderrBytes`) in the query,
 * The port is transparently transmitted as it is. Which field is present depends on the op: the array body (glob/grep/changeFiles) has `resultCount`,
 * `world.run` has exitCode and the number of bytes of the two outputs, and the string body only has `resultBytes`.
 */
export interface DynamicWorkflowRunWorkspaceNodeSummary {
  /** The number of UTF-8 bytes after serialization of the body. */
  resultBytes: number;
  resultCount?: number;
  exitCode?: number;
  stdoutBytes?: number;
  stderrBytes?: number;
}

/**
 * A line of workspace transcript: a `files.*` / `git.*` / `world.run` call, **without body**.
 *
 * `op` / `args` comes from `input_json` added in migration 0030 (written when admission, ≤ 4 KB); historical lines before upgrade
 * In the absence of both, the UI falls back to the step labels on the static diagram. `inputTruncated` means that args are itemized string previews rather than original values.
 */
export interface DynamicWorkflowRunWorkspaceNode {
  siteId: string;
  ordinal: number;
  kind: DynamicWorkflowRunWorkspaceNodeKind;
  op?: string;
  args?: readonly unknown[];
  inputTruncated?: true;
  status: DynamicWorkflowRunWorkspaceNodeStatus;
  /** Structuring of the failed row failed (code + message of journal `error_json`; the remaining fields do not exit the port). */
  error?: DynamicWorkflowRunError;
  /**Only available for successful settlement. */
  summary?: DynamicWorkflowRunWorkspaceNodeSummary;
  /** The creation/last update time of the journal row (epoch milliseconds); the difference between the two is the time taken for this step. */
  createdAt: number;
  updatedAt: number;
}

/** Paging bag for {@link import("./dynamic-workflow-run.port.js").DynamicWorkflowRunPort.readWorkspaceNodeResult}: byte limit for body. */
export interface DynamicWorkflowRunWorkspaceNodeResultQuery {
  /** Required; the port is **bounded** by its body (truncated rather than rejected - this is the audit side, not the fetch side of the script). */
  maxBytes: number;
}

/**
 * The body of a workspace node: the shape-bounded `result`.
 *
 * Truncation is **shape-preserving**: string truncation, array truncation, stdout / stderr of `world.run` are truncated respectively.
 * `truncated` indicates that truncation has occurred, and `totalBytes` is the number of bytes before truncation. The running line has no text; the failed line
 * There is only `error`.
 */
export interface DynamicWorkflowRunWorkspaceNodeResult {
  status: DynamicWorkflowRunWorkspaceNodeStatus;
  result?: unknown;
  error?: DynamicWorkflowRunError;
  truncated: boolean;
  totalBytes: number;
}
