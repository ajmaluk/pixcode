import { ModelErrorCode, ModelFailureReason, ModelRetryReason } from "@pixcode/contracts";
import type { Logger, ModelRequestAdmission, ModelStatusSink } from "@pixcode/contracts";
import type { ClassifiedModelFailure } from "./failure-classifier.js";
import type { AttemptAdmission } from "./request-admission.js";
import {
  calculateRetryDelay,
  logRetryDelayDecision,
  retryDelayWithAdmissionCooldown,
  sleep,
} from "./runner-retry.js";
import { publishModelStatus, type ModelStatusContext } from "./runner-status.js";
import type { ResolvedAiSdkModelRetryOptions } from "./retry-policy.js";

export const EMPTY_COMPLETION_MAX_RETRIES = 1;
export const EMPTY_COMPLETION_MESSAGE =
  "Model returned no text, no tool calls, and no usage before completing the turn.";

export function createEmptyCompletionFailure(): ClassifiedModelFailure {
  return {
    code: ModelErrorCode.InvalidModelResponse,
    message: EMPTY_COMPLETION_MESSAGE,
    reason: ModelFailureReason.Unknown,
    retryReason: ModelRetryReason.ServerError,
    retryable: true,
  };
}

export function canRetryEmptyCompletion(input: {
  abortSignal?: AbortSignal;
  attempt: number;
  maxAttempts: number;
  retryCount: number;
}): boolean {
  return (
    !input.abortSignal?.aborted &&
    input.retryCount < EMPTY_COMPLETION_MAX_RETRIES &&
    input.attempt < input.maxAttempts
  );
}

export async function scheduleEmptyCompletionRetry(input: {
  abortSignal?: AbortSignal;
  /** The admission ticket for this attempt: returned before retreating (idempotent, the outer layer finally still has the bottom line). */
  admission?: AttemptAdmission;
  attempt: number;
  completedAt: number;
  errorPhase: "response" | "stream";
  logger?: Logger;
  /** Requested admission port: read retry cooling (only the observer of the main agent is implemented, the other ports read 0). */
  modelRequestAdmission?: ModelRequestAdmission;
  requestHeaders: Record<string, string>;
  requestStatusSink?: ModelStatusSink;
  responseHeaders: Record<string, string>;
  retry: ResolvedAiSdkModelRetryOptions;
  retryBudgetAttempt: number;
  startedAt: number;
  statusContext: ModelStatusContext;
  statusSink?: ModelStatusSink;
  streamOutputCommitted?: boolean;
}): Promise<void> {
  const failure = createEmptyCompletionFailure();
  await publishModelStatus(
    {
      ...input.statusContext,
      attempt: input.attempt,
      durationMs: input.completedAt - input.startedAt,
      errorCode: failure.code,
      errorPhase: input.errorPhase,
      message: failure.message,
      reason: failure.reason,
      requestHeaderCount: Object.keys(input.requestHeaders).length,
      requestHeaders: input.requestHeaders,
      responseHeaderCount: Object.keys(input.responseHeaders).length,
      responseHeaders: input.responseHeaders,
      retryable: true,
      ...(input.streamOutputCommitted !== undefined
        ? { streamOutputCommitted: input.streamOutputCommitted }
        : {}),
      timestamp: new Date(input.completedAt).toISOString(),
      type: "model_request_failed",
    },
    {
      logger: input.logger,
      requestStatusSink: input.requestStatusSink,
      statusSink: input.statusSink,
    },
  );

  // The same rule as other ordinary retries: wait for max (local backoff, remaining cooling of the admission port), and add positive jitter when cooling is extended.
  // Only the observer of the main agent reports cooling; the port of the sub-agent/workflow reads 0, and the wait is still a local backoff.
  const { admissionCooldownMs, backoffMs, delayMs } = retryDelayWithAdmissionCooldown({
    admission: input.modelRequestAdmission,
    backoffMs: calculateRetryDelay(input.retry, input.retryBudgetAttempt),
    jitter: input.retry.jitter,
    statusContext: input.statusContext,
  });
  logRetryDelayDecision({
    admissionCooldownMs,
    attempt: input.attempt,
    backoffMs,
    canRetry: true,
    delayMs,
    failure,
    logger: input.logger,
    responseHeaders: input.responseHeaders,
    statusContext: input.statusContext,
  });
  await publishModelStatus(
    {
      ...input.statusContext,
      attempt: input.attempt,
      delayMs,
      errorCode: failure.code,
      message: failure.message,
      nextAttempt: input.attempt + 1,
      reason: failure.retryReason,
      requestHeaderCount: Object.keys(input.requestHeaders).length,
      requestHeaders: input.requestHeaders,
      responseHeaderCount: Object.keys(input.responseHeaders).length,
      responseHeaders: input.responseHeaders,
      retryAfterMs: failure.retryAfterMs,
      timestamp: new Date().toISOString(),
      type: "model_retry_scheduled",
    },
    {
      logger: input.logger,
      requestStatusSink: input.requestStatusSink,
      statusSink: input.statusSink,
    },
  );
  // No tickets are held during the withdrawal period (consistent with other retries), the slot is given to others, and retry is required before admission.
  //
  // The two status events **do not** vote: the manager keeps the signal for this attempt as it is, which is still release, that is, `ended` (an empty response is not concurrent
  // Signal). If transferred, `retry_scheduled{server_error}` will become `failedTransient`, clearing the successful streak.
  // Change the growth of workflow cap; here only move the return before sleep.
  input.admission?.release();
  await sleep(delayMs, input.abortSignal);
}
