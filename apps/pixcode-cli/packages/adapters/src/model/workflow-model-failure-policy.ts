/**
 * Model-side error policy table within workflow.
 *
 * The classifier (failure-classifier.ts) answers "Does the main conversation need to be automatically retried?"; this table answers
 * "Should the workflow stop and find people?" The two tables have opposite answers on 3008/3009/3010 (concurrency limit), which is exactly
 * The reason for the existence of this module: workflow sub-agent and tool-side requests hold an unlimited retry budget (`modelRetryBudget`),
 * On them, only the most deterministic errors that require people to solve are worth stopping the run; everything else (TLS, 5xx, current limiting,
 * Network error) will always be retried inside, and the stall notification will be used as an escape hatch. Business codes that are not recognized by the classifier are exceptions: they are used in the same request
 * **Continuous** appears {@link WORKFLOW_UNRECOGNIZED_CODE_MAX_CONSECUTIVE} times and then stops.
 *
 * runner (retry gate for the attempt loop) and bootstrap driver (classify reject as stopRun / askFailed)
 * Sharing the same **function: the failure of the runner to judge retry will never be reported to the driver as stop; the failure of the runner to judge stop
 * When reaching the driver, the policy table must judge stop (the same function, the same input - the continuous count depends on the adapter error)
 * `unrecognizedCodeStreak` is passed).
 */

import { ModelErrorCode, ModelFailureReason } from "@pixcode/contracts";
import type { ClassifiedModelFailure } from "./failure-classifier.js";
import { isRetryableFailure } from "./failure-classifier.js";
import type { ModelRetryBudget } from "@pixcode/contracts";
import { isUnboundedRetryBudget } from "./retry-budget.js";

/** The judgment key of `ProviderStop`: informs the copy table to select sentences by it (not by reason). */
export type WorkflowProviderStopKind =
  | "auth"
  | "not_configured"
  | "model_unavailable"
  | "invalid_request"
  | "quota"
  | "other";

/**
 * Quota business code (one row in the Stop set). with failure-provider-business-codes.ts
 * TERMINAL_RATE_LIMIT_MAPPING is intentionally **maintained separately**: which table determines whether the main conversation will automatically retry, this table determines
 * The workflow stops and waits for the quota to be reset/recharged. 1005 is invalid_request in the classifier. It must be judged by code first.
 * Let’s look at reason for quotas.
 */
export const WORKFLOW_QUOTA_PROVIDER_CODES: ReadonlySet<string> = new Set([
  "1005",
  "1308",
  "1310",
  "1313",
  "1316",
  "1317",
  "1318",
  "1319",
  "1320",
  "1321",
  "2056",
  "20097",
  "insufficient_quota",
  "credit_balance_exhausted",
  "organization_spend_limit_exceeded",
  "project_spend_limit_exceeded",
  "organization_usage_limit_exceeded",
  "exceeded_current_quota_error",
]);

/**
 * The upper limit of **consecutive** occurrences of business codes (reason = unknown and with business codes) that are not recognized by the classifier in the same request, including the first time.
 *
 * Root cause (2026-10-16 accident): The server deterministically returns 1113 for a batch of accounts, the classifier does not recognize it, and the workflow has no upper limit
 * The budget then kept retrying, and the run always hung, leaving only the stall notification. Unknown codes may be transient, so they do not stop for the first time;
 * If the same request contains unrecognized codes 10 times in a row (about 6 minutes after backing off if they are all the same), treat it as deterministic and use kind
 * `other` Stop (Can Resume). What counts is **continuous** occurrences, not the number of attempts: there is another failure (network error, network error, etc.) in the middle.
 * 5xx, current limit), count from zero - "9 network errors and then an unknown code" only counts once and should not be stopped (MR! 3072 review).
 * Same magnitude as main dialog's `DEFAULT_MAX_RETRIES = 10`.
 */
export const WORKFLOW_UNRECOGNIZED_CODE_MAX_CONSECUTIVE = 10;

/** Is this failure "a business code not recognized by the classifier": reason = unknown with provider business code. */
export function isUnrecognizedProviderCodeFailure(
  failure: Pick<ClassifiedModelFailure, "reason">,
  providerCode: string | undefined,
): boolean {
  return failure.reason === ModelFailureReason.Unknown && providerCode !== undefined;
}

/**
 * The runner updates the continuous count after each failure: if the business code is still unknown this time, it will be +1, otherwise it will be cleared. The count only lives on one request
 * In the attempt loop (the loop ends if successful), the runner passes it to the policy table and brings it to the driver along with the adapter error.
 */
export function nextUnrecognizedCodeStreak(
  previous: number,
  failure: Pick<ClassifiedModelFailure, "reason">,
  providerCode: string | undefined,
): number {
  return isUnrecognizedProviderCodeFailure(failure, providerCode) ? previous + 1 : 0;
}

/** ModelErrorCode of the "provider is not configured / invalid selection" family (reason is not necessarily provider_not_configured). */
const NOT_CONFIGURED_ERROR_CODES: ReadonlySet<string> = new Set([
  ModelErrorCode.ProviderNotFound,
  ModelErrorCode.ProviderNotConfigured,
  ModelErrorCode.ModelConfigMissing,
  ModelErrorCode.InvalidModelSelection,
  ModelErrorCode.ModelRequestAuthMissing,
]);

export type WorkflowModelFailurePolicy =
  | { decision: "retry" }
  | { decision: "stop"; kind: WorkflowProviderStopKind }
  /** This is where core compression fails: the node fails with `ContextLimit`, the script can be caught, and if it is not caught, it will be errored. */
  | { decision: "context_exceeded" }
  | { decision: "cancelled" };

/**
 * Strategy table ontology. The input is the result of the classifier (read-only code / reason / retryable), provider business code, and
 * The unrecognized business code appears several times in succession in the same request, including this one (default 1; only the unrecognized business code reads it, see
 * {@link nextUnrecognizedCodeStreak}).
 * The order is meaningful: cancel first (it is not an error); quotas are judged by **code**, before reason (the reason of 1005 is
 * invalid_request); the rest is based on reason/code; everything outside the table = retry.
 */
export function resolveWorkflowModelFailurePolicy(
  failure: Pick<ClassifiedModelFailure, "code" | "reason" | "retryable">,
  providerCode: string | undefined,
  unrecognizedCodeStreak = 1,
): WorkflowModelFailurePolicy {
  if (failure.reason === ModelFailureReason.Cancelled) return { decision: "cancelled" };
  if (providerCode !== undefined && WORKFLOW_QUOTA_PROVIDER_CODES.has(providerCode)) {
    return { decision: "stop", kind: "quota" };
  }
  if (failure.reason === ModelFailureReason.AuthFailed) return { decision: "stop", kind: "auth" };
  if (
    failure.reason === ModelFailureReason.ProviderNotConfigured ||
    NOT_CONFIGURED_ERROR_CODES.has(failure.code)
  ) {
    return { decision: "stop", kind: "not_configured" };
  }
  if (failure.code === ModelErrorCode.ModelNotFound) {
    return { decision: "stop", kind: "model_unavailable" };
  }
  if (failure.reason === ModelFailureReason.ContextExceeded)
    return { decision: "context_exceeded" };
  // "Invalid request" only recognizes the provider's rejection of the request (3001, HTTP 400/422). `invalid_model_response`
  // It was also marked as invalid_request by the classifier, but that was a **response** parsing failure - it's probably better to ask again and return it to retry.
  if (
    failure.reason === ModelFailureReason.InvalidRequest &&
    failure.code !== ModelErrorCode.InvalidModelResponse
  ) {
    return { decision: "stop", kind: "invalid_request" };
  }
  if (
    isUnrecognizedProviderCodeFailure(failure, providerCode) &&
    unrecognizedCodeStreak >= WORKFLOW_UNRECOGNIZED_CODE_MAX_CONSECUTIVE
  ) {
    return { decision: "stop", kind: "other" };
  }
  return { decision: "retry" };
}

/**
 * Replacement point for runner retry gate: bounded budget or read classifier's `retryable` (the main dialogue remains unchanged); no upper limit
 * Budget (workflow traffic) changes the reading policy table - `retry` can retry, `stop` / `context_exceeded` does not retry.
 * Cancellation is individually short-circuited by the caller before this happens (this is already the case for both runners).
 */
export function retryAllowedByFailurePolicy(
  failure: ClassifiedModelFailure,
  retryBudget: ModelRetryBudget | undefined,
  providerCode: string | undefined,
  unrecognizedCodeStreak?: number,
): boolean {
  if (!isUnboundedRetryBudget(retryBudget)) return isRetryableFailure(failure);
  return (
    resolveWorkflowModelFailurePolicy(failure, providerCode, unrecognizedCodeStreak).decision ===
    "retry"
  );
}

/** Fact read from adapter error on driver side: policy ruling + spelling `ProviderStopDetails` to the required field. */
export interface WorkflowModelFailureInspection {
  policy: WorkflowModelFailurePolicy;
  /** The value of contracts `ModelFailureReason`. */
  reason: string;
  providerCode?: string;
  providerId?: string;
  modelId?: string;
  /** Adapter error message (under the mapped business code is the original provider text). */
  rawMessage?: string;
  /**
   * Reset time for quota class (epoch ms): Retry-After takes priority, otherwise read the original text of the provider ({@link parseQuotaResetAt}).
   * Both sources must fall within the window of {@link isPlausibleQuotaResetAt}.
   */
  resetAt?: number;
}

/** The reasonable window for the quota reset time: from the past day (clock deviation) to the next 35 days (weekly and monthly quota). Values ​​outside the window are not trusted. */
const QUOTA_RESET_PAST_TOLERANCE_MS = 24 * 60 * 60 * 1000;
const QUOTA_RESET_MAX_AHEAD_MS = 35 * 24 * 60 * 60 * 1000;

/**
 * Whether the reset time falls within a reasonable window. Retry-After shares this criterion with the original text: abnormal or malicious
 * The header (e.g. seconds in years) cannot make it easier to write a ridiculous moment into a stop log than the original text (MR !3072 reviewer SG-01).
 */
export function isPlausibleQuotaResetAt(at: number, now: number): boolean {
  return (
    Number.isFinite(at) &&
    at >= now - QUOTA_RESET_PAST_TOLERANCE_MS &&
    at <= now + QUOTA_RESET_MAX_AHEAD_MS
  );
}
/** The reset time in the original text, such as "Your limit will be reset at 2026-10-15 18:50:42" (1308 / 1310 / 1316, etc.). */
const QUOTA_RESET_TIME_PATTERN = /(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/u;
/** Only read the time when the original text actually says "reset" to avoid taking other timestamps as the reset time. */
const QUOTA_RESET_WORD_PATTERN = /重置|reset/iu;
/**
 * The copywriting comes from the account-provider server. The time does not include a time zone and is interpreted in Beijing time. Basis (2026-10-15 online sample):
 * `[1308][…Your limit will be 2026-10-15 18:50:42 Reset.][20261015175300…]`——Requested in the same original text id of
 * The time prefix is ​​17:53:00, which is consistent with the user's Beijing time, and the reset time falls within one hour thereafter.
 */
const QUOTA_RESET_TIME_UTC_OFFSET = "+08:00";

/**
 * Read the reset time (epoch ms) from the source text of the provider with the wrong quota. Returns when it cannot be read or falls outside the reasonable window.
 * undefined - I would rather not fill it in than let the workflow automatically continue running at a ridiculous moment.
 */
export function parseQuotaResetAt(message: string, now: number): number | undefined {
  if (!QUOTA_RESET_WORD_PATTERN.test(message)) return undefined;
  const match = QUOTA_RESET_TIME_PATTERN.exec(message);
  if (match === null) return undefined;
  const at = Date.parse(`${match[1]}T${match[2]}${QUOTA_RESET_TIME_UTC_OFFSET}`);
  return isPlausibleQuotaResetAt(at, now) ? at : undefined;
}

/**
 * Read adapter error by **shape** (`AiSdkModelAdapterError`: `name` + `context.reason` ...), directly or
 * Within one layer of `cause`; there may be two class definitions (dist boundaries) between bootstrap and adapters, and the shape will not drift.
 * If it is not a model layer error, undefined is returned (the driver is still classified as DriverError).
 */
export function inspectWorkflowModelFailure(
  error: unknown,
): WorkflowModelFailureInspection | undefined {
  const direct = readAdapterError(error);
  const found =
    direct ?? readAdapterError((error as { cause?: unknown } | undefined)?.cause ?? undefined);
  if (found === undefined) return undefined;
  const { context, code, message } = found;
  const reason = stringValue(context.reason);
  if (reason === undefined) return undefined;
  const providerCode = codeValue(context.providerCode);
  // The business code that the runner did not recognize when giving up has appeared several times in a row (the runner is written into the context with toAdapterError): with the runner
  // The gate reads the same number.
  const unrecognizedCodeStreak =
    typeof context.unrecognizedCodeStreak === "number" ? context.unrecognizedCodeStreak : undefined;
  const policy = resolveWorkflowModelFailurePolicy(
    {
      code: code as ClassifiedModelFailure["code"],
      reason: reason as ClassifiedModelFailure["reason"],
      retryable: context.retryable === true,
    },
    providerCode,
    unrecognizedCodeStreak,
  );
  const retryAfterMs = context.retryAfterMs;
  const inspection: WorkflowModelFailureInspection = { policy, reason };
  if (providerCode !== undefined) inspection.providerCode = providerCode;
  const providerId = stringValue(context.providerId);
  if (providerId !== undefined) inspection.providerId = providerId;
  const modelId = stringValue(context.modelId);
  if (modelId !== undefined) inspection.modelId = modelId;
  if (message.length > 0) inspection.rawMessage = message;
  if (policy.decision === "stop" && policy.kind === "quota") {
    // Retry-After is the relative time given by the provider, which is the most accurate; if there is no time, or the calculated time falls outside the reasonable window, it will return to the original text.
    // Absolute moment. The reset time is the only basis for automatic resumption (bootstrap’s dynamic-workflow-quota-resume.ts). Both
    // If there are none, we will not continue running and will only notify you.
    const now = Date.now();
    const fromHeader =
      typeof retryAfterMs === "number" &&
      retryAfterMs > 0 &&
      isPlausibleQuotaResetAt(now + retryAfterMs, now)
        ? now + retryAfterMs
        : undefined;
    const resetAt = fromHeader ?? parseQuotaResetAt(message, now);
    if (resetAt !== undefined) inspection.resetAt = resetAt;
  }
  return inspection;
}

function readAdapterError(
  error: unknown,
): { context: Record<string, unknown>; code: string; message: string } | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const candidate = error as {
    name?: unknown;
    code?: unknown;
    context?: unknown;
    message?: unknown;
  };
  if (candidate.name !== "AiSdkModelAdapterError") return undefined;
  const context =
    typeof candidate.context === "object" && candidate.context !== null
      ? (candidate.context as Record<string, unknown>)
      : {};
  return {
    context,
    code: typeof candidate.code === "string" ? candidate.code : "",
    message: typeof candidate.message === "string" ? candidate.message : "",
  };
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/** The provider business code may be a number (the response body is as it is) or a string; unified into a string key. */
function codeValue(value: unknown): string | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return String(Math.trunc(value));
  return stringValue(value);
}
