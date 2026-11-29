export function webRemoteControlV2PairState(status: "waiting" | "matched") {
  return status === "matched" ? "paired" : "waiting_terminal";
}

/**
 * Spread window for the first reconnect after connection establishment, shared by desktop and mobile.
 * Window plus connect duration must be less than desktop's 3s mobile disconnect grace (MOBILE_DISCONNECT_STATUS_GRACE_MS),
 * otherwise brief drops are treated as confirmed disconnects, closing the mobile terminal and invalidating the bridge.
 */
export const WEB_REMOTE_CONTROL_V2_RECONNECT_SPREAD_MS = 1_500;

/** Owned exclusively by each transport instance; auth_ack clears backoff only, not the KICKED window. */
export class WebRemoteControlV2RetryPolicy {
  private failures = 0;
  private spreadNext = false;
  private lastKickAt?: number;
  constructor(
    private readonly random: () => number = Math.random,
    private readonly backoff = {
      initialMs: 1000,
      maxMs: 30_000,
      jitter: 0.2,
      spreadMs: WEB_REMOTE_CONTROL_V2_RECONNECT_SPREAD_MS,
    },
  ) {}
  /** User-triggered connect (start, foreground): clear backoff and reconnect ASAP on the original curve without spread. */
  reset(): void {
    this.failures = 0;
    this.spreadNext = false;
  }
  /** Connection established: clear backoff; the next reconnect may coincide with other devices on the same relay. */
  acknowledged(): void {
    this.failures = 0;
    this.spreadNext = true;
  }
  nextDelay(): number {
    // Bugfix: each reconnect requests a one-time token. When relay restarts, all devices drop simultaneously;
    // randomize only the first reconnect after establishment across the spread window, then return to the original curve.
    // Both desktop and mobile share WEB_REMOTE_CONTROL_V2_RECONNECT_SPREAD_MS (< 3s grace) so brief drops do not kill the mobile PTY.
    if (this.spreadNext) {
      this.spreadNext = false;
      return Math.floor(this.random() * this.backoff.spreadMs);
    }
    const base = Math.min(
      this.backoff.maxMs,
      this.backoff.initialMs * 2 ** Math.min(this.failures++, 16),
    );
    return Math.min(
      this.backoff.maxMs,
      Math.round(base * (1 - this.backoff.jitter + this.random() * this.backoff.jitter * 2)),
    );
  }
  kickedDelay(now = Date.now()): number | null {
    if (this.lastKickAt !== undefined && now - this.lastKickAt < 60_000) return null;
    this.lastKickAt = now;
    return 2000 + Math.floor(this.random() * 3001);
  }
}
