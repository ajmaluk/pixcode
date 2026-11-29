/**
 * Settlement result of a workflow run (docs/monitoring/business-monitoring.md "Workflow Run Result").
 * Derived from the `workflow.lifecycle(run-settled)` fact and reported on every settlement: ResumeWorkflowRun /
 * side-panel recovery reuses the same `runId`, and the resumed run settles again; downstream analytics take the
 * latest record per `runId` as the final result. Emits only enums, counts, and IDs, without raw `errorMessage`.
 */
import { redactTelemetryText } from "../telemetryRedaction.js";

export const WORKFLOW_RUN_RESULT_EVENT = "workflow_run_result";

/** Terminal run statuses, matching `workflowLifecycleFactSchema.status` and the three terminal states of dwf engine `RunStatus`. */
export const WORKFLOW_RUN_RESULT_STATUSES = ["completed", "stopped", "errored"] as const;
/** Stop reasons, matching `workflowLifecycleFactSchema.stopReason` and dwf engine `RunStopReason` (verified by unit test against source). */
export const WORKFLOW_RUN_STOP_REASONS = [
  "user",
  "model",
  "provider",
  "interrupted",
  "superseded",
] as const;

const STATUS_SET: ReadonlySet<string> = new Set(WORKFLOW_RUN_RESULT_STATUSES);
const STOP_REASON_SET: ReadonlySet<string> = new Set(WORKFLOW_RUN_STOP_REASONS);
const MAX_RUN_ID_LENGTH = 128;
const RUN_ID_PATTERN = /^[A-Za-z0-9_.:@-]+$/u;

function safeRunId(value: string): string {
  return value.length <= MAX_RUN_ID_LENGTH &&
    RUN_ID_PATTERN.test(value) &&
    redactTelemetryText(value) === value
    ? value
    : "";
}

export function buildWorkflowRunResultTelemetryEvent(input: {
  /** Parent session that initiated the run. */
  sessionId: string;
  /** Fact `sourceCommandId`, i.e., `inputId` of the turn that initiated the run (same as `message_id` on that turn's `send_btn` / `agent_step`). */
  sourceCommandId?: string;
  runId: string;
  status?: string;
  stopReason?: string;
  /** Deduplicated subagent count observed by this window for this run. */
  actorCount: number;
}): {
  elementName: typeof WORKFLOW_RUN_RESULT_EVENT;
  eventRegion: "app";
  eventType: "result";
  eventExtraDetail: Record<string, string>;
  talkId: string;
  messageId?: string;
} {
  const status = STATUS_SET.has(input.status ?? "") ? input.status! : "other";
  // Only set stop_reason when stopped; record "other" if stopped without a reason (CLI drops unknown engine reasons) or outside the allowlist.
  const stopReason =
    status === "stopped"
      ? STOP_REASON_SET.has(input.stopReason ?? "")
        ? input.stopReason!
        : "other"
      : "";
  const actorCount =
    Number.isFinite(input.actorCount) && input.actorCount > 0 ? Math.floor(input.actorCount) : 0;
  return {
    elementName: WORKFLOW_RUN_RESULT_EVENT,
    eventRegion: "app",
    eventType: "result",
    talkId: input.sessionId,
    ...(input.sourceCommandId ? { messageId: input.sourceCommandId } : {}),
    eventExtraDetail: {
      workflow_run_id: safeRunId(input.runId),
      status,
      stop_reason: stopReason,
      actor_count: String(actorCount),
    },
  };
}
