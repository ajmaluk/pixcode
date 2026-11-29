import {
  dropTrailingHighSurrogate,
  type ModelUsage,
  type SubagentResultMeta,
  type SubagentStopOptions,
} from "@pixcode/contracts";
import { formatTaskNotification } from "../runtime-task/notification.js";

export type LocalAgentTaskNotificationStatus = "completed" | "failed" | "killed";

const UNKNOWN_ERROR = "Unknown error";
/** The upper limit of structured errors, which is the same as the error of the workflow line. */
const SUBAGENT_RESULT_ERROR_MAX_CHARS = 2_000;

export interface LocalAgentTaskNotificationInput {
  agentId: string;
  description: string;
  error?: string;
  outputFile: string;
  parentToolCallId: string;
  result?: string;
  status: LocalAgentTaskNotificationStatus;
  /** The stopper when killed; absent means the system is stopped. */
  stoppedBy?: SubagentStopOptions["initiator"];
  totalDurationMs?: number;
  totalTokens?: number;
  totalToolUseCount?: number;
  usage?: ModelUsage;
}

export function formatLocalAgentTaskNotification(
  input: LocalAgentTaskNotificationInput,
): string {
  return formatTaskNotification({
    agentId: input.agentId,
    description: input.description,
    outputFile: input.outputFile,
    result: input.result,
    status: input.status,
    summary: `Agent "${input.description}" ${formatLocalAgentOutcome(input)}`,
    taskId: input.agentId,
    taskType: "local_agent",
    toolUseId: input.parentToolCallId,
    // Only completed notifications include <usage>; failed/killed notifications do not.
    usage:
      input.status === "completed"
        ? {
            durationMs: input.totalDurationMs,
            modelUsage: input.usage,
            toolUseCount: input.totalToolUseCount,
            totalTokens: input.totalTokens,
          }
        : undefined,
  });
}

/**
 * The structured final state generated from the same input as the notification text is delivered with originMeta.
 * App's "Execution Failed" hover reads the error here and does not parse the summary text.
 */
export function localAgentSubagentResult(
  input: Pick<LocalAgentTaskNotificationInput, "error" | "status">,
): SubagentResultMeta {
  return input.status === "failed"
    ? { status: "failed", error: boundStructuredError(failureReason(input.error)) }
    : { status: input.status };
}

// Reason for repair: Structured error enters the wheel header and each frame snapshot with originMeta, copying the original text of the over-long provider as it is
// This will bloat snapshot and persistent metadata. Only cut here; the summary seen by the model is still the full text.
function boundStructuredError(error: string): string {
  if (error.length <= SUBAGENT_RESULT_ERROR_MAX_CHARS) return error;
  return `${dropTrailingHighSurrogate(error.slice(0, SUBAGENT_RESULT_ERROR_MAX_CHARS - 1))}…`;
}

// Reason for repair: When using `||` to tell the truth, only blank errors will not become Unknown errors.
// The summary will end with "failed: " plus a blank, and the hover will also be blank.
function failureReason(error: string | undefined): string {
  return error?.trim() ? error : UNKNOWN_ERROR;
}

// summary wording. The failure reason directly follows "failed: ", which is the same as the error of localAgentSubagentResult.
function formatLocalAgentOutcome(
  input: Pick<LocalAgentTaskNotificationInput, "error" | "status" | "stoppedBy">,
): string {
  if (input.status === "completed") return "finished";
  if (input.status === "failed") return `failed: ${failureReason(input.error)}`;
  // TaskStop is stopped by the model itself.
  if (input.stoppedBy === "model") return "was stopped by PixCode";
  if (input.stoppedBy === "user") return "was stopped by user";
  return "was stopped";
}
