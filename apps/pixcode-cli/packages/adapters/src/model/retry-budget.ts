import { ModelRetryBudget } from "@pixcode/contracts";
import type { ResolvedAiSdkModelRetryOptions } from "./retry-policy.js";

/**
 * Retry the determination of the budget level.
 *
 * "Unlimited" only relaxes the abandonment conditions for transient failures: the runner's attempt loop and the "can you try again" gate after failure;
 * Backoff curve (2s→60s, jitter, Retry-After priority), classification of `isRetryableFailure`,
 * No retry after `emittedRetryBoundaryEvent`, empty completion retry and compact path will not work.
 *
 * "Single attempt" only converges the `maxAttempts` of this request to 1: the runner reads both gates and empty completion retries.
 * The same `retry.maxAttempts`, so the first transient failure is thrown; additional attempts at authentication refresh/signature repair do not occupy the budget, and the semantics remain unchanged.
 */

/** `maxAttempts` in status events represents "unlimited" sentinels (Infinity is not serializable, 0 does not occupy the legal count). */
export const UNBOUNDED_RETRY_MAX_ATTEMPTS = 0;
/** `single-attempt` The total number of attempts allowed for this request under the budget (including the first time). */
export const SINGLE_ATTEMPT_MAX_ATTEMPTS = 1;

export function isUnboundedRetryBudget(budget: ModelRetryBudget | undefined): boolean {
  return budget === ModelRetryBudget.Unbounded;
}

export function isSingleAttemptRetryBudget(budget: ModelRetryBudget | undefined): boolean {
  return budget === ModelRetryBudget.SingleAttempt;
}

/**
 * Analyze the actual retry options of this request according to the budget bracket. The entrance to the runner goes here uniformly to avoid looping in the attempt loop,
 * The failure gate, empty completion and status events are all individually judged.
 */
export function resolveRetryOptionsForBudget(
  retry: ResolvedAiSdkModelRetryOptions,
  budget: ModelRetryBudget | undefined,
): ResolvedAiSdkModelRetryOptions {
  return isSingleAttemptRetryBudget(budget)
    ? { ...retry, maxAttempts: SINGLE_ATTEMPT_MAX_ATTEMPTS }
    : retry;
}

/** Is it allowed to try again after failure (equivalent to the existing `retryBudgetAttempt < maxAttempts`, unbounded is always true). */
export function retryBudgetAllows(
  budget: ModelRetryBudget | undefined,
  retryBudgetAttempt: number,
  maxAttempts: number,
): boolean {
  return isUnboundedRetryBudget(budget) || retryBudgetAttempt < maxAttempts;
}

/** attempt loop continuation condition (equivalent to the existing `attempt <= loopMaxAttempts`, unbounded is always true). */
export function retryAttemptLoopContinues(
  budget: ModelRetryBudget | undefined,
  attempt: number,
  loopMaxAttempts: number,
): boolean {
  return isUnboundedRetryBudget(budget) || attempt <= loopMaxAttempts;
}

/** Written to status events/log under maxAttempts: unbounded is sentinel 0. */
export function retryBudgetMaxAttempts(
  budget: ModelRetryBudget | undefined,
  maxAttempts: number,
): number {
  return isUnboundedRetryBudget(budget) ? UNBOUNDED_RETRY_MAX_ATTEMPTS : maxAttempts;
}
