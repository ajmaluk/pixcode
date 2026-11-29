// Accessibility verification after restarting Helper: absorb tccd propagation lag + decide whether to upgrade to "restart PixCode".
//
// Background: After macOS Accessibility authorization, the AXIsProcessTrusted of the running Helper is cached at the process level, and the Helper must be restarted.
// You can only eat it if you create a new process. When restartHelper returns, the broker socket of the new Helper is healthy, but the AX status may still read stale
// (tccd propagation has a few seconds lag). If you only refresh once, it is likely to read stale again, making the user think that the restart is invalid.
//
// This helper polls accessibility after restarting: leaving stale(granted/denied/unknown) is considered "resolved" and returns false;
// It will not return true until the timeout is still stale (or it is unavailable/throws an error), triggering the UI upgrade to "restart PixCode".
import { isCuaPermissionStatusAvailable, type CuaPermissionStatusResult } from "@pixcode/services";

export interface WaitForAccessibilityNotStaleOptions {
  /** Total timeout (default 6s): Overrides tccd propagation lag, the first round is usually granted immediately. */
  timeoutMs?: number;
  /** Polling interval (default 500ms). */
  intervalMs?: number;
}

export type GetCuaPermissionStatusFn = () => Promise<CuaPermissionStatusResult>;

const DEFAULT_TIMEOUT_MS = 6000;
const DEFAULT_INTERVAL_MS = 500;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * After restarting Helper, poll accessibility to determine whether it is out of stale.
 *
 * @returns `false` - accessibility destale(granted/denied/unknown) within timeout, no need to upgrade.
 *          `true` - remains stale until timeout (or continues to be unavailable/throws an error), upgrade to "restart PixCode" for safety reasons.
 *
 * Semantic description:
 *  - `granted` → Restart and get authorization, solved.
 *  - `denied`/`unknown` → It is a real permission gap (the user is not authorized), not a "restart failure", and no upgrade (leaved to authorized boot).
 *  - `stale` persists → tccd cache is not refreshed/restart mechanism is stuck → upgrade.
 *  - unavailable / throw error → restart transient state and continue polling; timeout has not recovered → upgrade.
 */
export async function waitForAccessibilityNotStale(
  getStatus: GetCuaPermissionStatusFn,
  options: WaitForAccessibilityNotStaleOptions = {},
): Promise<boolean> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const result = await getStatus();
      if (isCuaPermissionStatusAvailable(result) && result.accessibility !== "stale") {
        return false;
      }
    } catch {
      // getStatus may fail momentarily during restart (socket switching/Helper startup). Consider it unresolved and continue polling.
    }
    if (Date.now() >= deadline) return true;
    await sleep(intervalMs);
  }
}
