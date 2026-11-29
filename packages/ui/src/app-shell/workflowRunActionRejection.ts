// ============================================================
// Detail page Cancel / Resume Structured explanation when rejected
// ============================================================
// When the old run is left running by mistake, click Cancel and the CLI will check that there is no such task.
// Resume ran into an old script that was no longer compiled - both commands only recorded a line of warn on the console, and the user saw "no response after clicking".
// Now the reasonCode on ACK is converted into one sentence according to two word lists and hung under the status header; all copywriting with code outside the word list is universal.

import {
  BACKGROUND_WORK_CANCEL_REJECTED_FAULT_PREFIX,
  WORKFLOW_RUN_RESUME_REJECTED_FAULT_PREFIX,
  type CommandAck,
} from "@pixcode/shared/pixcode-protocol-v4";

export type WorkflowRunAction = "cancel" | "resume";

/** Same capability absence fault as useSavedWorkflowLauncher (gateway's reasonCode for V4CapabilityUnsupportedError). */
const CAPABILITY_UNSUPPORTED_FAULT = "fault.command.capabilityUnsupported";

/** The reason of core stopBackgroundTask is closed with the `background_task_` prefix removed (bootstrap handler casting). */
const CANCEL_REASONS: ReadonlySet<string> = new Set([
  "not_found",
  "not_running",
  "cancel_not_supported",
]);
/** Closed set of port DynamicWorkflowRunResumeErrorReason. */
const RESUME_REASONS: ReadonlySet<string> = new Set([
  "not_found",
  "not_resumable",
  "superseded",
  "already_running",
  "script_missing",
  "script_mismatch",
  "compile_failed",
]);

export interface WorkflowRunActionRejection {
  action: WorkflowRunAction;
  /** reason in the vocabulary, or `unsupported` (absent ability) / `generic` (outside the vocabulary, copywriting with code). */
  reason: string;
  /** The original reasonCode (ack.status when absent) is displayed in the general copy and is also shown in the log. */
  code: string;
  /** Human-readable details carried by ACK (bounded diagnostic of compile_failed). */
  message?: string;
}

/** accepted / noop is not rejection → undefined; the rest are normalized according to the vocabulary. */
export function describeWorkflowRunActionRejection(
  action: WorkflowRunAction,
  ack: Pick<CommandAck, "status" | "reasonCode" | "message">,
): WorkflowRunActionRejection | undefined {
  if (ack.status === "accepted" || ack.status === "noop") return undefined;
  const code = ack.reasonCode ?? ack.status;
  const prefix =
    action === "cancel"
      ? BACKGROUND_WORK_CANCEL_REJECTED_FAULT_PREFIX
      : WORKFLOW_RUN_RESUME_REJECTED_FAULT_PREFIX;
  const known = action === "cancel" ? CANCEL_REASONS : RESUME_REASONS;
  let reason = "generic";
  if (ack.reasonCode === CAPABILITY_UNSUPPORTED_FAULT) reason = "unsupported";
  else if (ack.reasonCode?.startsWith(prefix)) {
    const suffix = ack.reasonCode.slice(prefix.length);
    if (known.has(suffix)) reason = suffix;
  }
  return { action, reason, code, ...(ack.message ? { message: ack.message } : {}) };
}

/** Copywriting key: `chat.toolCall.workflow.run.rejection.<action>.<reason>`, two word lists + unsupported + generic are all in the locale. */
export function workflowRunActionRejectionMessageId(rejection: WorkflowRunActionRejection): string {
  return `chat.toolCall.workflow.run.rejection.${rejection.action}.${rejection.reason}`;
}
