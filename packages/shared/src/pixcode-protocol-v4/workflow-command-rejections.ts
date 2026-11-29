// Rejection vocabulary list and fault prefix for dynamic workflow commands: removed from command.ts (this file is at the max-lines limit),
// Exported from command.ts again, the existing import path remains unchanged.
import { z } from "zod";

// startSavedWorkflow rejects the vocabulary (docs/dynamic-workflow/launch.md "On the agent"):
// The bootstrap handler casts the fault code, the ui launcher reversely checks the i18n copy, and both sides share this enumeration to avoid drift.
// invalid_name / not_found: parsing stage; invalid_args: actual parameter verification; compile_failed: analyzeScript diagnosis;
// session_busy: The session has active turn; start_failed: Other starts before port.submit failed.
export const savedWorkflowStartRejectionReasonSchema = z.enum([
  "invalid_name",
  "not_found",
  "invalid_args",
  "compile_failed",
  "session_busy",
  "start_failed",
]);
export type SavedWorkflowStartRejectionReason = z.infer<
  typeof savedWorkflowStartRejectionReasonSchema
>;

// Full fault code = prefix + reason (e.g. fault.command.savedWorkflowStartRejected.not_found).
// Same family as workflowRunResumeRejected namespace; export constants for bootstrap splicing and ui prefix matching.
export const SAVED_WORKFLOW_START_REJECTED_FAULT_PREFIX =
  "fault.command.savedWorkflowStartRejected." as const;

// Rejection of resumeWorkflowRun: prefix + port reason (not_found/not_resumable/superseded/
// already_running / script_missing / script_mismatch / compile_failed); `ack.message` carries
// Bounded diagnostics for compile_failed (docs/dynamic-workflow/presentation.md "The run pane").
export const WORKFLOW_RUN_RESUME_REJECTED_FAULT_PREFIX =
  "fault.command.workflowRunResumeRejected." as const;
