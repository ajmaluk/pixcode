// ============================================================
// Protocol glossary for workspace transcript
// ============================================================
// A run `files.*` / `git.*` / `world.run` call, played back as a tool card on the side panel.
// The authority is in the journal's `dwf_node` line (`kind ∈ {world-read, world-run}`): `input_json`
// (Migration 0030) gives op with arguments, and `result_json` gives the body.
//
// Two v4 queries, according to the ①/③ disassembly method of user interface products:
//   Workspace light line list (op / args / status / summary / time), **without body**;
//              Live projection's `lastEventSequence` rechecked on raise
//   NodeResult The text of a node, conformally bounded by maxBytes; fetched when expanded, cached by tab
//
// Layering: The text is never entered into the list; the "how big/exit code/how many items" on the list are determined by the storage layer using SQLite's JSON function
// Calculated in the library. Same family as workflowRunEvents: read-only, stateless, timeout retransmission safe, deliberately not v4 command,
// Without atSeq / atLogEpoch (the journal is read, there is no staleness to prevent). New method naturally biases safety.

import { z } from "zod";
import { v4ColdResumeWorkspaceSchema } from "./core.js";

/** The display upper bound of the workspace transcript. Numbers are contracts. */
export const WORKFLOW_WORKSPACE_LIMITS = {
  /** The maximum number of rows in the list at one time; excess truncated by the gateway and `truncated`. */
  maxNodes: 2000,
  /** The length of the `op` name (`git-changed-files` is the longest one). */
  maxOpLength: 32,
  /** The number of actual parameters (after truncation on the engine side is ≤ 8; the original value without truncation is signed by facade ≤ 3). */
  maxArgs: 16,
  /** The display length of the failure message; if it is too long, it will be trimmed by the host. */
  maxErrorMessageLength: 2000,
  /** The maximum number of bytes that the text can be read back at one time (truncate rather than reject - this is the audit side, not the script's access side). */
  resultMaxBytes: 32 * 1024,
} as const;

export const workflowRunWorkspaceNodeKindSchema = z.enum(["world-read", "world-run"]);
export type WorkflowRunWorkspaceNodeKind = z.infer<typeof workflowRunWorkspaceNodeKindSchema>;

/** Status of journal rows (online mirror of `NodeRecordStatus`). */
export const workflowRunWorkspaceNodeStatusSchema = z.enum(["running", "completed", "failed"]);
export type WorkflowRunWorkspaceNodeStatus = z.infer<typeof workflowRunWorkspaceNodeStatusSchema>;

/** Structural failure: code + message of journal `error_json` (the remaining fields do not exceed the protocol). */
export const workflowRunWorkspaceNodeErrorSchema = z
  .object({
    code: z.string().min(1).max(64),
    message: z.string().max(WORKFLOW_WORKSPACE_LIMITS.maxErrorMessageLength),
  })
  .strict();
export type WorkflowRunWorkspaceNodeError = z.infer<typeof workflowRunWorkspaceNodeErrorSchema>;

/**
 * Summary of one line on the list: a few numbers that can be reported without understanding the text. Which one is present depends on op - array body (glob / grep /
 * changedFiles) has `resultCount`, `world.run` has `exitCode` and the number of bytes of the two outputs, the string body
 * Only `resultBytes`.
 */
export const workflowRunWorkspaceNodeSummarySchema = z
  .object({
    resultBytes: z.number().int().nonnegative(),
    resultCount: z.number().int().nonnegative().optional(),
    exitCode: z.number().int().optional(),
    stdoutBytes: z.number().int().nonnegative().optional(),
    stderrBytes: z.number().int().nonnegative().optional(),
  })
  .strict();
export type WorkflowRunWorkspaceNodeSummary = z.infer<typeof workflowRunWorkspaceNodeSummarySchema>;

/**
 * A line of workspace transcript. `op` / `args` from `input_json`, pre-upgrade history lines are absent from both
 * (UI falls back to step labels on static images); `inputTruncated` indicates that args are itemized string previews rather than original values.
 */
export const workflowRunWorkspaceNodeSchema = z
  .object({
    siteId: z.string().min(1).max(64),
    ordinal: z.number().int().nonnegative(),
    kind: workflowRunWorkspaceNodeKindSchema,
    op: z.string().min(1).max(WORKFLOW_WORKSPACE_LIMITS.maxOpLength).optional(),
    args: z.array(z.unknown()).max(WORKFLOW_WORKSPACE_LIMITS.maxArgs).optional(),
    inputTruncated: z.literal(true).optional(),
    status: workflowRunWorkspaceNodeStatusSchema,
    error: workflowRunWorkspaceNodeErrorSchema.optional(),
    summary: workflowRunWorkspaceNodeSummarySchema.optional(),
    /** The creation/last update time of the journal row (epoch milliseconds); the difference between the two is the time taken for this step. */
    createdAt: z.number().int().nonnegative(),
    updatedAt: z.number().int().nonnegative(),
  })
  .strict();
export type WorkflowRunWorkspaceNode = z.infer<typeof workflowRunWorkspaceNodeSchema>;

// ── v4 query ①: workflowRunWorkspace (light line list)──
export const v4ConversationWorkflowRunWorkspaceParamsSchema = z
  .object({
    workspace: v4ColdResumeWorkspaceSchema,
    sessionId: z.string().min(1),
    runId: z.string().min(1),
  })
  .strict();
export type V4ConversationWorkflowRunWorkspaceParams = z.infer<
  typeof v4ConversationWorkflowRunWorkspaceParamsSchema
>;

export const v4ConversationWorkflowRunWorkspaceResultSchema = z
  .object({
    /** According to the order of drop-in (journal row id ascending order = engine admission order). */
    nodes: z.array(workflowRunWorkspaceNodeSchema).max(WORKFLOW_WORKSPACE_LIMITS.maxNodes),
    /** Lists exceeding maxNodes are truncated. */
    truncated: z.boolean().optional(),
  })
  .strict();
export type V4ConversationWorkflowRunWorkspaceResult = z.infer<
  typeof v4ConversationWorkflowRunWorkspaceResultSchema
>;

// ── v4 query ②: workflowRunNodeResult (the text of a node)──
// Authorization is on the CLI side (port implementation): sessionId must be the parentSessionId of the run, otherwise it will be the same as "no such node"
// Same answer. The text is bounded according to maxBytes **Conformal**: string trimming, array tailing, and stdout/stderr of run
// Cut off the ends of each one - what a card wants is "what ran and what were the first few hundred lines", not all or nothing like a script.
export const v4ConversationWorkflowRunNodeResultParamsSchema = z
  .object({
    workspace: v4ColdResumeWorkspaceSchema,
    sessionId: z.string().min(1),
    runId: z.string().min(1),
    siteId: z.string().min(1).max(64),
    ordinal: z.number().int().nonnegative(),
    /** The default and upper limit are both resultMaxBytes; gateway clamping. */
    maxBytes: z.number().int().positive().max(WORKFLOW_WORKSPACE_LIMITS.resultMaxBytes).optional(),
  })
  .strict();
export type V4ConversationWorkflowRunNodeResultParams = z.infer<
  typeof v4ConversationWorkflowRunNodeResultParamsSchema
>;

export const v4ConversationWorkflowRunNodeResultResultSchema = z
  .object({
    status: workflowRunWorkspaceNodeStatusSchema,
    /** Bounded text; running and failed lines are absent. */
    result: z.unknown().optional(),
    error: workflowRunWorkspaceNodeErrorSchema.optional(),
    truncated: z.boolean(),
    /** Number of serialized bytes before truncation. */
    totalBytes: z.number().int().nonnegative(),
  })
  .strict();
export type V4ConversationWorkflowRunNodeResultResult = z.infer<
  typeof v4ConversationWorkflowRunNodeResultResultSchema
>;
