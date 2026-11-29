/** Chromium will throw UnknownVizError when executing CopyFromSurface before Viz surface is created; surface
 * Once established, the same request succeeds immediately. Failures beyond this (guest destruction, cross-window, etc.) are fatal. */
export function isTransientScreenshotCaptureError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("UnknownVizError");
}

export interface ScreenshotTransientRetryContext {
  target: "owner" | "guest";
  windowId: number;
  webContentsId: number;
}

const TRANSIENT_CAPTURE_RETRY_DELAY_MS = 100;
// The budget must be less than the 3s timeout for surface prepare (BROWSER_SCREENSHOT_SURFACE_PREPARE_TIMEOUT_MS),
// Leave margin for renderer handshake.
const TRANSIENT_CAPTURE_RETRY_BUDGET_MS = 2_000;

/**
 * Transient retry budget detected during the prepare phase: UnknownVizError is classified as transient and retried by the caller's serial backoff.
 * If the cumulative number of consecutive failures exceeds the budget, it will be given up (returning to the invalidate semantics of fast failure); after any success, it will be reset and recalculated.
 */
export class DesktopBrowserScreenshotTransientRetry {
  private startedAt: number | undefined;
  private attempts = 0;

  constructor(
    private readonly options: {
      delayMs?: number;
      budgetMs?: number;
      log?(message: string): void;
    } = {},
  ) {}

  retryDelayMs(): number {
    return this.options.delayMs ?? TRANSIENT_CAPTURE_RETRY_DELAY_MS;
  }

  /** Record a transient failure; return false to indicate that the budget is exhausted and no more attempts will be made. */
  schedule(context: ScreenshotTransientRetryContext): boolean {
    this.startedAt ??= Date.now();
    this.attempts += 1;
    if (
      Date.now() - this.startedAt >=
      (this.options.budgetMs ?? TRANSIENT_CAPTURE_RETRY_BUDGET_MS)
    ) {
      this.options.log?.(
        `[browser-screenshot-activity] transient capture retry budget exhausted target=${context.target} windowId=${context.windowId} webContentsId=${context.webContentsId} attempts=${this.attempts}`,
      );
      return false;
    }
    this.options.log?.(
      `[browser-screenshot-activity] transient capture retry scheduled target=${context.target} windowId=${context.windowId} webContentsId=${context.webContentsId} attempt=${this.attempts} delayMs=${this.retryDelayMs()}`,
    );
    return true;
  }

  reset(): void {
    this.startedAt = undefined;
    this.attempts = 0;
  }
}
