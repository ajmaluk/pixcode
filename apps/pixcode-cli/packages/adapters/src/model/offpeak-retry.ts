/* The off-peak queuing protocol only takes effect for requests that explicitly declare off-peak-queue.
   429/3105 waiting does not consume the ordinary retry budget; 3102 expired number and 3106 running timeout all carry expiration marks.
   The Host will end this task and the number will not be replenished automatically. Other providers do not adopt these business code semantics. */
import { isOffPeakTicketExpiredCode } from "@pixcode/shared";
import type { ClassifiedModelFailure } from "./failure-classifier.js";
import { isProviderBusinessError } from "./model-execution.js";

/**
 * ⚠ The constant with the same name in @pixcode/shared/src/off-peak-types.ts on the desktop side has the same value across packages (wire contract):
 * The providerId is injected with the per-turn runtimeModel, and the error mark is returned with the task final error text. Changes must be synchronized on both sides.
 */
export const OFF_PEAK_TICKET_EXPIRED_MARKER = "off-peak-ticket-expired";

/** Single queue waiting clamp (D24 rule 2): min (Retry-After, 5min); when there is no Retry-After, the detection is conservative for 60s. */
export const OFF_PEAK_QUEUE_WAIT_CAP_MS = 5 * 60_000;
export const OFF_PEAK_QUEUE_WAIT_DEFAULT_MS = 60_000;

export type OffPeakFailureDecision =
  | { kind: "queued"; delayMs: number }
  | { kind: "ticketExpired" };

/**
 * Determine off-peak's unique failure semantics; non-idle plan providers will always return null (zero impact).
 * error needs to pass the original error after unwrapRetryError (ProviderBusinessError can read the business code).
 */
export function resolveOffPeakFailureDecision(params: {
  offPeak: boolean;
  failure: ClassifiedModelFailure;
  error: unknown;
}): OffPeakFailureDecision | null {
  if (!params.offPeak) return null;
  const businessCode = isProviderBusinessError(params.error)
    ? params.error.providerCode
    : undefined;
  // 3102/3106 are distinguished by new contracts; 3001 only the old gateway remains compatible and new 3104 invalid bills are not classified as expired.
  if (isOffPeakTicketExpiredCode(businessCode) || businessCode === "3001") {
    return { kind: "ticketExpired" };
  }
  // Queued real signal = HTTP 429 (3105 with Retry-After); naked 429 without business code is also processed as queued.
  if (businessCode === "3105" || params.failure.statusCode === 429) {
    return {
      kind: "queued",
      delayMs: Math.min(
        params.failure.retryAfterMs ?? OFF_PEAK_QUEUE_WAIT_DEFAULT_MS,
        OFF_PEAK_QUEUE_WAIT_CAP_MS,
      ),
    };
  }
  return null;
}

export function offPeakTicketExpiredMessage(original: string): string {
  return `${OFF_PEAK_TICKET_EXPIRED_MARKER}: ${original}`;
}
