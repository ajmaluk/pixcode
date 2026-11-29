/**
 * The token budget reminder is turned off by default: system does not have a budget line, and no countdown reminder is added when input collection.
 * Read `AgentRuntimeConfig.totalTokensReminder.enabled` (CLI parameter or App setting) once each runtime is created,
 * It remains unchanged during operation; reminders already in the archive will be played back as usual.
 */

/** Token budget visible to the model; fixed value, only switch configurable. */
export const TOTAL_TOKENS_BUDGET = 15_000_000;

export function formatTotalTokensReminder(remaining: number): string {
  return `<total_tokens>${remaining} tokens left</total_tokens>`;
}

/** Fixed line at the end of system; the reciprocal value of each request is expressed by the total_tokens_reminder attachment. */
export const TOTAL_TOKENS_SYSTEM_LINE = formatTotalTokensReminder(TOTAL_TOKENS_BUDGET);
