export const PLAYWRIGHT_DEFAULT_TIMEOUT_MS = 3_000;

/**
 * The built-in browser uses a short failure budget for regular Playwright operations: 3s by default, and capped by the call site.
 * The old IAB directly uses 30s, which leads to long-term invalid polling after guessing the wrong locator; the normalizer is unified to prevent each adapter from drifting again.
 */
export function normalizePlaywrightTimeout(
  timeoutMs: number | undefined,
  max = PLAYWRIGHT_DEFAULT_TIMEOUT_MS,
): number {
  const requested = typeof timeoutMs === "number" ? timeoutMs : PLAYWRIGHT_DEFAULT_TIMEOUT_MS;
  return Math.min(Math.max(0, requested), max || PLAYWRIGHT_DEFAULT_TIMEOUT_MS);
}
