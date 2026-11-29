import {
  ModelErrorCode,
  ModelFailureReason,
  type Logger,
  type ModelRequestAdmission,
} from "@pixcode/contracts";
import { isProviderBusinessError } from "./model-execution.js";
import { findProviderBusinessError, type ClassifiedModelFailure } from "./failure-classifier.js";
import { readMappedAiSdkProviderBusinessError } from "./failure-ai-sdk-provider-error.js";
import { unwrapRetryError } from "./failure-inspection.js";
import { readAdmissionRetryCooldownMs } from "./request-admission.js";
import {
  AiSdkModelAdapterError,
  ModelErrorSource,
  type ModelErrorSource as ModelErrorSourceType,
} from "./errors.js";
import { retryWaitJitterSpreadMs, type ResolvedAiSdkModelRetryOptions } from "./retry-policy.js";
import { modelStatusContextToLogContext, type ModelStatusContext } from "./runner-status.js";
import { modelFailureAttributionFields } from "./runner-telemetry.js";

const MAX_REASONABLE_RETRY_AFTER_MS = 5 * 60_000;
const RELIABLE_ATTRIBUTION_CONTEXT_KEYS = [
  "errorPhase",
  "exceptionKind",
  "providerCode",
  "providerRequestId",
  "reason",
  "responseBodySummary",
  "responseStatus",
  "retryable",
  "source",
  "statusCode",
] as const;

export class TerminalStreamChunkError extends Error {
  constructor(readonly adapterError: AiSdkModelAdapterError) {
    super(adapterError.message);
    this.name = "TerminalStreamChunkError";
    // The flow termination wrapper only copies the message and loses the underlying network reason; it exposes the cause but does not change the copy and retry strategy.
    this.cause = adapterError.cause ?? adapterError;
  }
}

export function calculateRetryDelay(
  retry: ResolvedAiSdkModelRetryOptions,
  attempt: number,
  retryAfterMs?: number,
): number {
  const uncapped = retry.baseDelayMs * retry.backoffFactor ** Math.max(0, attempt - 1);
  const capped = Math.min(uncapped, retry.maxDelayMs);
  // The provider will return a retry-after of tens of seconds to minutes;
  // The old 60s upper limit will degrade the legal current limit wait to a local short backoff.
  if (isReasonableRetryAfterMs(retryAfterMs, uncapped)) {
    // A batch of requests that are current-limited at the same time get the same retry-after: without jitter, they will wake up together in the same millisecond and bump into each other again.
    // Current limiting (2026-10 online 1302 storm). Dither is only added later, never earlier than the time required by the provider.
    // Jitter level (up to 20%, no more than 5 seconds) see retryWaitJitterSpreadMs.
    if (!retry.jitter) return retryAfterMs;
    return retryAfterMs + Math.round(Math.random() * retryWaitJitterSpreadMs(retryAfterMs));
  }

  if (!retry.jitter || capped === 0) {
    return capped;
  }

  return Math.round(capped * (0.5 + Math.random() * 0.5));
}

/**
 * Retry waiting to get `max(local backoff, Remaining cooldown reported by admission port)`;Cooling part capped {@link MAX_REASONABLE_RETRY_AFTER_MS},
 * Local backoff itself is not affected (the cooldown only makes the wait longer, not shorter).
 *
 * The main agent is an observer: the first request is not queued or cooled down (the user's own conversation is not queued behind the workflow), but if the retry is within the cooldown period
 * Press 2s, 4s... to issue as usual, it will almost certainly still be 1302, which wastes the number of retries (2026-11 online: "10 retries completed" in 3.17.x
 * 94% of the segments come from the main loop). Cool down other requests from the same provider/model bucket (other sessions, subagent, workflow, tool-side requests)
 * Retry-After received, or their own calculated backoff in the absence of a Retry-After (docs/dynamic-workflow/concurrency.md
 * "Cooldown and idle reset").
 */
export function applyAdmissionRetryCooldown(backoffMs: number, cooldownMs: number): number {
  if (!(cooldownMs > 0)) return backoffMs;
  return Math.max(backoffMs, Math.min(cooldownMs, MAX_REASONABLE_RETRY_AFTER_MS));
}

/**
 * Final wait for normal retries (non-off-peak queuing): local backoff plus remaining cooldown of the admission port. Three re-pilots (generate, stream
 * The outer layer and the SSE error chunk in the stream are shared; cooling is read based on the model identity of this request (the same key as the admission).
 *
 * When the cooling is extended and the wait is turned on (`retry.jitter` is turned on), a period of forward jitter is added later, and the gear is the same as Retry-After
 * ({@link retryWaitJitterSpreadMs}): Follow the same cooldown request (multiple master sessions, sidecar of master proxy)
 * Otherwise, they will wake up in the same millisecond and hit the throttling limit together. Dithering is only added later, never before cooling; the total wait still does not exceed 5 minutes.
 * When the cooldown does not extend the wait, the wait is the local backoff itself (which already has its own jitter) and is no longer superimposed.
 */
export function retryDelayWithAdmissionCooldown(input: {
  admission?: ModelRequestAdmission;
  backoffMs: number;
  jitter: boolean;
  statusContext: Pick<ModelStatusContext, "modelId" | "providerId">;
}): { admissionCooldownMs: number; backoffMs: number; delayMs: number } {
  const admissionCooldownMs = readAdmissionRetryCooldownMs(input.admission, {
    providerId: String(input.statusContext.providerId),
    modelId: String(input.statusContext.modelId),
  });
  const waitMs = applyAdmissionRetryCooldown(input.backoffMs, admissionCooldownMs);
  const delayMs =
    input.jitter && waitMs > input.backoffMs
      ? Math.min(
          waitMs + Math.round(Math.random() * retryWaitJitterSpreadMs(waitMs)),
          MAX_REASONABLE_RETRY_AFTER_MS,
        )
      : waitMs;
  return { admissionCooldownMs, backoffMs: input.backoffMs, delayMs };
}

export async function sleep(delayMs: number, abortSignal?: AbortSignal): Promise<void> {
  if (delayMs <= 0) {
    if (abortSignal?.aborted) {
      throw createAbortError(abortSignal);
    }
    return;
  }

  await new Promise<void>((resolve, reject) => {
    if (abortSignal?.aborted) {
      reject(createAbortError(abortSignal));
      return;
    }

    const timeout = setTimeout(resolve, delayMs);
    const onAbort = () => {
      clearTimeout(timeout);
      reject(createAbortError(abortSignal));
    };
    abortSignal?.addEventListener("abort", onAbort, { once: true });
  });
}

export function logRetryDelayDecision(input: {
  /** Remaining cooldown reported by the admission port (only observer will report); ignored when 0 or absent. */
  admissionCooldownMs?: number;
  attempt: number;
  /** Local retreat before cooling is not superimposed; only the cooling time is superimposed to facilitate the distinction between "retreat" and "waiting for cooling". */
  backoffMs?: number;
  canRetry: boolean;
  delayMs?: number;
  failure: ClassifiedModelFailure;
  logger?: Logger;
  responseHeaders: Record<string, string>;
  statusContext: ModelStatusContext;
}): void {
  // retry-after may break the link at any level during header retention, error normalization or delay calculation;
  // The security header summary and final waiting time are recorded here to facilitate direct location after recurrence.
  const cooldownApplied = input.admissionCooldownMs !== undefined && input.admissionCooldownMs > 0;
  input.logger?.warn("Model retry delay decision inspected", {
    ...modelStatusContextToLogContext(input.statusContext, input.attempt),
    ...(cooldownApplied
      ? { admissionCooldownMs: input.admissionCooldownMs, backoffMs: input.backoffMs }
      : {}),
    canRetry: input.canRetry,
    delayMs: input.delayMs,
    event: "model.retry.delay.resolved",
    nextAttempt: input.canRetry ? input.attempt + 1 : undefined,
    reason: input.failure.reason,
    retryAfterHeader: readHeader(input.responseHeaders, "retry-after"),
    retryAfterMs: input.failure.retryAfterMs,
    retryAfterMsHeader: readHeader(input.responseHeaders, "retry-after-ms"),
    retryAfterSource: retryAfterSource(input.failure.retryAfterMs, input.responseHeaders),
    retryReason: input.failure.retryReason,
    status: input.canRetry ? "waiting" : "failed",
    statusCode: input.failure.statusCode,
    xShouldRetryHeader: readHeader(input.responseHeaders, "x-should-retry"),
  });
}

export function toAdapterError(
  error: unknown,
  failure: ClassifiedModelFailure,
  statusContext: ModelStatusContext,
  attempt: number,
  additionalContext?: Record<string, unknown>,
): AiSdkModelAdapterError {
  const unwrapped = unwrapRetryError(error);
  const providerBusinessError =
    findProviderBusinessError(unwrapped) ?? readMappedAiSdkProviderBusinessError(unwrapped);
  const normalizedContext = {
    attempt,
    maxAttempts: statusContext.maxAttempts,
    modelId: statusContext.modelId,
    ...modelFailureAttributionFields(unwrapped, failure, additionalContext?.errorPhase),
    ...providerBusinessErrorContext(providerBusinessError),
    providerId: statusContext.providerId,
    // After the error leaves the adapter, the actual protocol and transmission method cannot be deduced; security facts are preserved at the normalized boundary.
    providerKind: statusContext.providerKind,
    reason: failure.reason,
    requestId: statusContext.requestId,
    retryable: failure.retryable,
    // Retry-After only lives in the classification results and is lost after leaving the adapter; workflow quota stops notification
    // It depends on resetAt, so it is brought out with the normalization context.
    ...(failure.retryAfterMs === undefined ? {} : { retryAfterMs: failure.retryAfterMs }),
    source: modelFailureSource(providerBusinessError ?? error, failure, additionalContext),
    statusCode: failure.statusCode,
    traceId: statusContext.traceId,
    transport: statusContext.transport,
  };

  if (error instanceof AiSdkModelAdapterError) {
    // Causal attribution of existing adapter errors may come from reliable evidence closer to the failure site;
    // Repackaging and overriding it with the runner's coarse-grained classification changes the attribution and error identity. Only missing attributions and current request facts are filled in here.
    return error.enrichContext({
      ...error.context,
      ...normalizedContext,
      ...additionalContext,
      ...existingReliableAttributionContext(error.context),
    });
  }

  return new AiSdkModelAdapterError(failure.code, failure.message, {
    cause: error,
    context: {
      ...normalizedContext,
      ...additionalContext,
    },
  });
}

function existingReliableAttributionContext(
  context: Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (!context) return {};

  return Object.fromEntries(
    RELIABLE_ATTRIBUTION_CONTEXT_KEYS.flatMap((key) =>
      context[key] === undefined ? [] : [[key, context[key]]],
    ),
  );
}

function modelFailureSource(
  error: unknown,
  failure: ClassifiedModelFailure,
  additionalContext?: Record<string, unknown>,
): ModelErrorSourceType {
  const reason = failure.reason;
  if (reason === ModelFailureReason.Cancelled) return ModelErrorSource.Runtime;
  if (
    reason === ModelFailureReason.NetworkError ||
    reason === ModelFailureReason.ProxyError ||
    reason === ModelFailureReason.StaleConnection ||
    reason === ModelFailureReason.StreamIdleTimeout ||
    reason === ModelFailureReason.Timeout ||
    reason === ModelFailureReason.TlsError
  ) {
    return ModelErrorSource.Network;
  }

  if (failure.statusCode !== undefined || isProviderBusinessError(error)) {
    return ModelErrorSource.Provider;
  }

  if (failure.code === ModelErrorCode.InvalidModelResponse) {
    return ModelErrorSource.Provider;
  }

  // After SSE has been created and entered the response body, even if the provider does not return status/code,
  // There are also clear upstream boundary facts; judging only by status/provider error will mistakenly classify such unknown failures as runtime.
  if (
    additionalContext?.streamFailurePhase === "response_body" ||
    additionalContext?.errorPhase === "response" ||
    additionalContext?.errorPhase === "stream" ||
    additionalContext?.errorPhase === "parse"
  ) {
    return ModelErrorSource.Provider;
  }

  // invalid_request/unknown also overwrites the local configuration checksum before the request and the provider fails to respond;
  // Attributing only by reason will also record errors that have not yet made a network request to the provider. Fallback to runtime in the absence of upstream evidence.
  if (
    reason === ModelFailureReason.InvalidRequest ||
    reason === ModelFailureReason.ProviderNotConfigured ||
    reason === ModelFailureReason.Unknown
  ) {
    return ModelErrorSource.Runtime;
  }

  return ModelErrorSource.Provider;
}

function isReasonableRetryAfterMs(
  value: number | undefined,
  exponentialDelayMs: number,
): value is number {
  return (
    value !== undefined &&
    Number.isFinite(value) &&
    value >= 0 &&
    (value <= MAX_REASONABLE_RETRY_AFTER_MS || value < exponentialDelayMs)
  );
}

function retryAfterSource(
  retryAfterMs: number | undefined,
  headers: Record<string, string>,
): string {
  const xShouldRetry = readHeader(headers, "x-should-retry")?.trim().toLowerCase();
  if (xShouldRetry === "false" || xShouldRetry === "0") {
    return "blocked_by_x_should_retry";
  }
  if (retryAfterMs !== undefined) {
    return "provider_header";
  }
  if (readHeader(headers, "retry-after-ms") !== undefined || readHeader(headers, "retry-after")) {
    return "header_unparsed_or_ignored";
  }
  return "missing";
}

function readHeader(headers: Record<string, string>, name: string): string | undefined {
  const normalizedName = name.toLowerCase();
  return Object.entries(headers).find(([key]) => key.toLowerCase() === normalizedName)?.[1];
}

function createAbortError(abortSignal?: AbortSignal): Error {
  const reason = abortSignal?.reason;
  if (reason instanceof Error) {
    return reason;
  }
  const error = new Error("The model request was cancelled.");
  error.name = "AbortError";
  return error;
}

function providerBusinessErrorContext(error: unknown): Record<string, unknown> | undefined {
  if (!isProviderBusinessError(error)) {
    return undefined;
  }

  return {
    providerCode: error.providerCode,
    providerRequestId: error.providerRequestId,
    responseBodySummary: error.responseBodySummary,
    responseStatus: error.responseStatus,
  };
}
