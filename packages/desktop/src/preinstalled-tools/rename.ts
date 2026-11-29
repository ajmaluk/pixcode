import { rename } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

const RETRYABLE_CODES = new Set(["EPERM", "EBUSY", "EACCES"]);
const FIRST_DELAY_MS = 50;
const MAX_DELAY_MS = 2_000;
const MAX_WAIT_MS = 15_000;

/**
 * Reason for repair: As long as a file in the directory is opened by another program and is not allowed to be deleted on Windows, the entire directory cannot be renamed.
 * Security software will open new files for scanning later after they are written, which takes tens of milliseconds to about 1.6 seconds (actual measurement of ZCT-2118196504844603392).
 * It turns out that I gave up after changing the name once, and Poppler, which was slower to decompress, crashed every time. Here we only retry this kind of temporary occupation of Windows.
 * Wait up to 15 seconds; other errors, other platforms, and failures that exceed the wait limit are still thrown as is.
 */
export async function renamePreinstalledPath(
  from: string,
  to: string,
  options: {
    /** No transmission means no response to cancellation during the waiting period, and is used for releases that have been admitted and must be settled. */
    signal?: AbortSignal;
    onRetry: (detail: { code: string; attempt: number; waitedMs: number }) => void;
  },
): Promise<void> {
  const startedAt = Date.now();
  for (let attempt = 1; ; attempt += 1) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code ?? "";
      const waitedMs = Date.now() - startedAt;
      const remainingMs = MAX_WAIT_MS - waitedMs;
      if (process.platform !== "win32" || !RETRYABLE_CODES.has(code) || remainingMs <= 0)
        throw error;
      options.onRetry({ code, attempt, waitedMs });
      // The last wait is capped, guaranteeing another attempt around the 15th second.
      const delayMs = Math.min(FIRST_DELAY_MS * 2 ** (attempt - 1), MAX_DELAY_MS, remainingMs);
      await sleep(delayMs, undefined, { signal: options.signal });
    }
  }
}
