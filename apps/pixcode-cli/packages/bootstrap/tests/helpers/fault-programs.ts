/**
 * Prefabricated fault program (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Verification").
 *
 * They are all pure functions: only the arrival serial number, flight count, and conversation progress are visible, and no randomness is introduced. The matrix row names (B1–B17) are the same as here
 * Programs correspond one to one; flipping behavior (B15/B16) is not here - test directly `server.setProgram(healthy())`.
 */

import type { FaultProgram, Verdict } from "./fake-provider-server.js";

/** Decision with status code; prefabricated constants are marked with it, so that overrides such as `{ ...BUSY_3008, code }` can keep the type narrow. */
export type StatusVerdict = Extract<Verdict, { kind: "status" }>;

/** Retry-After on 429 is set to 20ms by default: the runner will give priority to "reasonable" retry-after-ms, turning the current-limiting wait into a known decimal. */
const DEFAULT_RETRY_AFTER_MS = 20;

export const SERVE: Verdict = { kind: "serve" };

/** Start Plan user-level concurrency upper limit: within the workflow, it is a retry, not a termination. */
export const BUSY_3008: StatusVerdict = {
  kind: "status",
  status: 429,
  code: "3008",
  message: "user concurrency limit exceeded",
  headers: { "retry-after-ms": String(DEFAULT_RETRY_AFTER_MS) },
};

/** Stop set: Authentication invalid. */
export const AUTH_401: StatusVerdict = {
  kind: "status",
  status: 401,
  code: "1006",
  message: "token expired",
};

/** Stop set: Five-hour usage limit, with 120s Retry-After (the resetAt in the notification is calculated by it). */
export const QUOTA_1308: StatusVerdict = {
  kind: "status",
  status: 429,
  code: "1308",
  message: "usage cap reached for the current 5-hour window",
  headers: { "retry-after": "120" },
};

/** Stop set: The model is not included in the package. */
export const MODEL_NOT_FOUND_3006: StatusVerdict = {
  kind: "status",
  status: 404,
  code: "3006",
  message: "model not available in current plan",
};

/** Stop set: The request itself is illegal. */
export const INVALID_REQUEST_3001: StatusVerdict = {
  kind: "status",
  status: 400,
  code: "3001",
  message: "invalid request parameters",
};

/** The unknown business code that the classifier determines cannot be retried: policy table decision 10 - retry if it is not in the Stop set. */
export const UNKNOWN_1314: StatusVerdict = {
  kind: "status",
  status: 429,
  code: "1314",
  message: "unknown business condition",
  headers: { "retry-after-ms": String(DEFAULT_RETRY_AFTER_MS) },
};

/** B1: All allowed. */
export function healthy(): FaultProgram {
  return () => SERVE;
}

/** The length of time that requests released by concurrent gates stay in the server: the canned response itself is instantaneous, and if it does not stay, there will never be an overlap. */
const DEFAULT_GATE_HOLD_MS = 30;

/**
 * B2: Reject when Feisu (excluding itself) reaches the limit - the semantics of the real concurrency upper limit. The release request first stays holdMs
 * Then respond (counting from arrival in flying data), otherwise the instantaneous response will make the concurrent sub-agents almost non-overlapping, and the gate will be useless.
 */
export function gate(
  limit: number,
  options: { code?: string; holdMs?: number } = {},
): FaultProgram {
  const verdict: StatusVerdict = { ...BUSY_3008, code: options.code ?? "3008" };
  const served: Verdict = { kind: "delay", ms: options.holdMs ?? DEFAULT_GATE_HOLD_MS, next: SERVE };
  return (request) => (request.inFlight >= limit ? verdict : served);
}

/** B3/B4/B14: The first n arriving requests return this status code, and then are released. */
export function failFirst(
  n: number,
  status: number,
  options: { code?: string; message?: string; retryAfterMs?: number } = {},
): FaultProgram {
  const retryAfterMs = options.retryAfterMs ?? (status === 429 ? DEFAULT_RETRY_AFTER_MS : undefined);
  const verdict: Verdict = {
    kind: "status",
    status,
    ...(options.code === undefined ? {} : { code: options.code }),
    ...(options.message === undefined ? {} : { message: options.message }),
    ...(retryAfterMs === undefined ? {} : { headers: { "retry-after-ms": String(retryAfterMs) } }),
  };
  return (request) => (request.ordinal <= n ? verdict : SERVE);
}

/** B5–B9: Requests with serial numbers divisible by k will receive this verdict. */
export function everyKth(k: number, verdict: Verdict): FaultProgram {
  return (request) => (request.ordinal % k === 0 ? verdict : SERVE);
}

/** B8b: The first n streaming requests are cut off after visible output, and then released. */
export function cutVisibleUntil(n: number): FaultProgram {
  const verdict: Verdict = { kind: "cut", after: "visible" };
  return (request) => (request.ordinal <= n && request.stream ? verdict : SERVE);
}

/** B10–B13/B16/B17: Each request gets the same verdict. */
export function always(verdict: Verdict): FaultProgram {
  return () => verdict;
}
