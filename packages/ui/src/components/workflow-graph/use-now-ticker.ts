import { useEffect, useState } from "react";

/** Natural granularity of the countdown: No matter how fast the second-level copy is, it will not change by one frame of text. */
export const NOW_TICKER_INTERVAL_MS = 1_000;

/**
 * A "now" that only goes when `active`.
 *
 * Why not rely on projection updates to recalculate smoothly: an ask that is waiting for the provider in the backoff **just does not send events**, relying on event-driven
 * The reading will stop at the number of seconds it was received. The timer only exists when there is a countdown to display; `active` will be retrieved once when it becomes true.
 * "Now", start without the deviation from the previous paragraph. Same orientation as the waiting time of WorkflowRunPendingQuestionsSection,
 * It's just that the granularity went from 30 seconds to 1 second - seconds are shown here.
 */
export function useNowTicker(active: boolean, intervalMs: number = NOW_TICKER_INTERVAL_MS): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [active, intervalMs]);
  return now;
}
