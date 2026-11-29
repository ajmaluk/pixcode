// ============================================================
// amendWorkflowRunSettings: Change two settings of a run from the GUI
// ============================================================
// Removed from command.ts (max-lines gate): payload, accepted result and rejected vocabulary list belong to the same command.
// Bootstrap casts fault code and UI anti-check copy, and both sides share this vocabulary to avoid drift.

import { z } from "zod";
import { WORKFLOW_RUNS_LIMITS } from "./workflow-runs.js";

/**
 * Command payload. Both settings follow the same three-state rule of the tool: omitted = inherited, `null` = return to default (session model / default concurrency),
 * value = setting. The GUI only sends the items modified by the user. Deliberately not carrying baseRevision: with cancelBackgroundWork/
 * Similar to resumeWorkflowRun (workflowRuns is exempt from revision).
 */
export const amendWorkflowRunSettingsPayloadSchema = z.object({
  /** ≡ runId, the same identity equation as cancellation and restoration. */
  workId: z.string(),
  /** Specification string `providerId/modelId[$level]`; `null` = subagent returns to session model. */
  subagentModel: z
    .string()
    .min(1)
    .max(WORKFLOW_RUNS_LIMITS.maxSubagentModelLength)
    .nullable()
    .optional(),
  /** The upper limit of subagents running at the same time; `null` = remove this run's own bounds (return to default concurrency). There is no upper limit: any higher than the default is fine. */
  maxConcurrency: z.number().int().min(1).nullable().optional(),
});
export type AmendWorkflowRunSettingsPayload = z.infer<typeof amendWorkflowRunSettingsPayloadSchema>;

/**
 * The result of accepted ACK. `runId` / `toolCallId` refers to **new** run(toolCallId = `settings-<uuid>`,
 * Connect the run card of the settings wheel to the details page); `supersededRunId` is only present when the old run is still flying and is stopped by this adjustment.
 */
export const amendWorkflowRunSettingsResultSchema = z.object({
  type: z.literal("amendWorkflowRunSettings"),
  runId: z.string().min(1),
  toolCallId: z.string().min(1),
  supersededRunId: z.string().min(1).optional(),
});

/**
 * Reject vocabulary. All rejections occur before stopping or creating anything new:
 * not_found / not_configurable / unchanged / script_missing / model_unavailable / compile_failed
 * It is the command's own check, missing_boundaries is the port pre-check, start_failed is the port is missing or an error is thrown.
 */
export const workflowRunSettingsRejectionReasonSchema = z.enum([
  "not_found",
  "not_configurable",
  "unchanged",
  "script_missing",
  "model_unavailable",
  "compile_failed",
  "missing_boundaries",
  "start_failed",
]);
export type WorkflowRunSettingsRejectionReason = z.infer<
  typeof workflowRunSettingsRejectionReasonSchema
>;

/** Complete fault code = prefix + reason; same family as workflowRunResumeRejected. */
export const WORKFLOW_RUN_SETTINGS_REJECTED_FAULT_PREFIX =
  "fault.command.workflowRunSettingsRejected." as const;
