/**
 * Adaptive concurrency controller: a pure AIMD state machine on a provider key.
 *
 * Pure package discipline: no clock reading, no I/O - `now` (ms since epoch) is always passed in by the caller; this class only answers
 * "What is the cap now? Can it be admitted? Has the cap changed due to this signal?" Who feeds the signal and queues it (bootstrap’s process level
 * Manager) are outside the package.
 *
 * The unit of measurement is **model requests** (per attempt): `inFlight` = number of requests admitted but not yet released.
 * There is no ask-level count - only one request is in flight for a subagent at a time, and "≤ N requests" is equivalent to "≤ N subagents running".
 *
 * Batch damping relies on **epoch**: the current epoch is recorded for each admission, and each current limiting decision is epoch += 1. A 429 only in
 * Its request is issued under the **current** cap (the epoch is the same) and only evaluates the current cap; 429 of the old epoch evaluates a cap that has been
 * The cut off cap only clears streak and refreshes cooldown. The same goes for success: only the success of the current epoch is counted in the streak.
 *
 * The signal methods all return a list of cap changes caused by this signal (usually 0 or 1; when an idle reset is followed by a current limit, it will be 2),
 * The caller fans out unchanged into the `concurrency-changed` event.
 */

import type { ConcurrencyChange, ConcurrencyChangeReason } from "./types.js";

/**
 * The current limit is `cap = max(FLOOR, floor(cap × 0.75))` (the coefficient is changed from 0.5 to 0.75):
 * Halving is an overreaction to "just one or two more" transgressions - the gate is request-level, once 429 means the cap is high, rarely means twice as high.
 */
export const CONCURRENCY_DECREASE_FACTOR = 0.75;
/** Additive increasing step size. */
export const CONCURRENCY_INCREASE_STEP = 1;
/**
 * K number of consecutive successful model requests required per +1. Only one gear. The value drops from 40 to 4:
 * The cost of failed detection is just to hit 429 once per request and then return `lastGood` (the proven available water level), which is not worth using 40 times.
 * Successfully go to another trial.
 */
export const CONCURRENCY_INCREASE_AFTER_SUCCESSES = 4;
/** There is always at least one probe running. */
export const CONCURRENCY_FLOOR = 1;
/** After a key has been idle for so long (and not flying), the learned cap is forgotten and returns to the starting point `initial` (decision 20). */
export const CONCURRENCY_IDLE_RESET_MS = 300_000;

/** Current limiting reasons that will reduce cap. */
export type ConcurrencyThrottleReason = Extract<
  ConcurrencyChangeReason,
  "rate_limited" | "provider_overloaded" | "offpeak_queued"
>;

/** A read-only snapshot of the controller (for testing assertions with the `concurrency` of the manager's projected run header). */
export interface ConcurrencyControllerSnapshot {
  readonly key: string;
  /** Starting point and idle reset point: Default concurrency D. */
  readonly initial: number;
  /** The upper bound of automatic growth (fixed by the manager and can be moved at any time; constant ≥ initial). */
  readonly growthLimit: number;
  readonly cap: number;
  /** Current limit ruling count; sent to the request when admission, and brought back for comparison when the request is completed. */
  readonly epoch: number;
  readonly inFlight: number;
  readonly waiters: number;
  readonly successStreak: number;
  readonly cooldownUntil?: number;
  readonly lastRequestAt?: number;
  readonly lastGood?: number;
  readonly lastBad?: number;
  /** The most recent rejection time (regardless of epoch); it will not trigger within five minutes ({@link ConcurrencyController.seed}). */
  readonly lastThrottledAt?: number;
}

export class ConcurrencyController {
  private cap: number;
  private growthLimit_: number;
  private epoch = 0;
  private inFlight = 0;
  private waiters_ = 0;
  private successStreak = 0;
  private cooldownUntil?: number;
  private lastRequestAt?: number;
  private lastGood?: number;
  private lastBad?: number;
  private lastThrottledAt?: number;

  /**
   * @param key provider key (`${providerId}/${modelId}`), only used to fill in the change event - the controller itself
   *   Not interested in it. Put it in the construction parameters instead of passing in each signal: a controller only serves one key, which is the identity, not the parameter.
   * @param initial default concurrency D (docs/dynamic-workflow/concurrency.md "Two bounds on a run"): cap
   *   The starting point is also the landing point for idle reset. It is **not** an upper bound.
   * @param growthLimit The upper bound of automatic growth; the default is `initial` (the old behavior of only falling back and not crossing the starting point). Manager button
   *   `max(2D, Used this key is flying run The maximum upper bound of)` given and available at any time {@link setGrowthLimit} move.
   */
  constructor(
    readonly key: string,
    readonly initial: number,
    growthLimit: number = initial,
  ) {
    this.cap = initial;
    this.growthLimit_ = Math.max(initial, growthLimit);
  }

  snapshot(): ConcurrencyControllerSnapshot {
    return {
      key: this.key,
      initial: this.initial,
      growthLimit: this.growthLimit_,
      cap: this.cap,
      epoch: this.epoch,
      inFlight: this.inFlight,
      waiters: this.waiters_,
      successStreak: this.successStreak,
      ...(this.cooldownUntil === undefined ? {} : { cooldownUntil: this.cooldownUntil }),
      ...(this.lastRequestAt === undefined ? {} : { lastRequestAt: this.lastRequestAt }),
      ...(this.lastGood === undefined ? {} : { lastGood: this.lastGood }),
      ...(this.lastBad === undefined ? {} : { lastBad: this.lastBad }),
      ...(this.lastThrottledAt === undefined ? {} : { lastThrottledAt: this.lastThrottledAt }),
    };
  }

  /**
   * Gate (admission condition): The number of in-flight requests is below cap and not in Retry-After cooldown. Pure query, no idle reset——
   * The caller (manager) first adjusts {@link observe} on the admission path (admission is also a "signal", the first one after one hour of idle time
   * run should start immediately from the starting point `initial`, decision 20).
   */
  canAdmit(now: number): boolean {
    return (
      this.inFlight < this.cap && (this.cooldownUntil === undefined || now >= this.cooldownUntil)
    );
  }

  /** Only perform idle reset check "empty signal" (used before admission, before observer release). */
  observe(now: number): ConcurrencyChange[] {
    return this.idleReset(now);
  }

  /**
   * A request is admitted: `inFlight++`, refreshes `lastRequestAt`, and returns the epoch it belongs to (brought back when the request ends).
   * No idle reset - the caller has already done it in {@link observe}; if it is done again here, the one that has just been observed is determined to be "not idle"
   * The access cannot become idle.
   */
  admitted(now: number): number {
    this.lastRequestAt = now;
    this.inFlight += 1;
    return this.epoch;
  }

  /**
   * A request ended successfully: `inFlight--`; only the success of **current epoch** uses
   * `successStreak++` - The success of the old epoch proves the load after the backoff is reduced under the old cap, not that the new cap can be higher.
   * `successStreak ≥ K` means **prove** that the current cap is available: `lastGood = max(lastGood, cap)` (Decision 40: only
   * The completed streak can be set to lastGood, but the reduced cap cannot). Then satisfy the waiters **and** `cap < growthLimit` → +1.
   * When there are no waiters, the streak is accumulated but not cashed out (decision 15).
   */
  succeeded(now: number, epoch: number): ConcurrencyChange[] {
    const changes = this.idleReset(now);
    this.inFlight = Math.max(0, this.inFlight - 1);
    if (epoch !== this.epoch) return changes;
    this.successStreak += 1;
    if (this.successStreak < CONCURRENCY_INCREASE_AFTER_SUCCESSES) return changes;
    // This level is proven usable by an entire streak - regardless of whether anyone is waiting to climb it at the moment.
    if (this.lastGood === undefined || this.cap > this.lastGood) this.lastGood = this.cap;
    if (this.waiters_ <= 0 || this.cap >= this.growthLimit_) return changes;
    const previous = this.cap;
    this.cap = Math.min(this.growthLimit_, previous + CONCURRENCY_INCREASE_STEP);
    this.successStreak = 0;
    changes.push(this.change(previous, "recovered"));
    return changes;
  }

  /**
   * Being throttled/overloaded. Always use `inFlight--`, clear streak, and use Retry-After to cooldown
   * Push to later date.
   *
   * Only a 429 from `epoch === current epoch` moves the cap: it was sent under the current cap and judges that cap;
   * 429 of old epochs are ignored (no events are emitted). The current epoch is divided into two levels: above `lastGood` **detection is current limited → returned
   * `lastGood` (remember `lastBad`, not reduced by coefficient); otherwise (`lastGood` is absent or `cap ≤ lastGood`: the wall has moved down) →
   * `cap = max(FLOOR, floor(cap × 0.75))`,remember `lastBad = old cap`,and**clear** `lastGood`——it has just been
   * Falsified, and the new cap has not been proven by any streak (minus cap without lastGood). After two gears `epoch += 1`——
   * Even if the cap is on the floor and the value has not changed, turn the page: the same batch of requests can only trigger one ruling.
   */
  throttled(
    now: number,
    epoch: number,
    reason: ConcurrencyThrottleReason,
    retryAfterMs?: number,
  ): ConcurrencyChange[] {
    const changes = this.idleReset(now);
    this.inFlight = Math.max(0, this.inFlight - 1);
    this.successStreak = 0;
    // The same goes for rejection of old epochs: it doesn't evaluate the current cap, but it's enough to show that the provider is on the wall at the moment (jump to see it).
    this.lastThrottledAt = now;
    const cooldownMs = retryAfterMs !== undefined && retryAfterMs > 0 ? retryAfterMs : undefined;
    if (cooldownMs !== undefined) {
      this.cooldownUntil = Math.max(this.cooldownUntil ?? 0, now + cooldownMs);
    }
    if (epoch !== this.epoch) return changes;

    const previous = this.cap;
    if (this.lastGood !== undefined && this.cap > this.lastGood) {
      this.lastBad = this.cap;
      this.cap = this.lastGood;
    } else {
      this.cap = Math.max(CONCURRENCY_FLOOR, Math.floor(this.cap * CONCURRENCY_DECREASE_FACTOR));
      this.lastBad = previous;
      this.lastGood = undefined;
    }
    this.epoch += 1;
    // When the cap is already on the floor and there is no Retry-After, nothing changes and no event occurs; even if the current limiter with Retry-After is in place, the cap does not move.
    // Also let the run head know "cooling to...", so all with cooldownMs are sent.
    if (previous === this.cap && cooldownMs === undefined) return changes;
    changes.push(this.change(previous, reason, cooldownMs));
    return changes;
  }

  /** Transient but non-current limiting failure (timeout / 5xx / network): `inFlight--`, clear streak, cap does not move. */
  failedTransient(now: number): ConcurrencyChange[] {
    const changes = this.idleReset(now);
    this.inFlight = Math.max(0, this.inFlight - 1);
    this.successStreak = 0;
    return changes;
  }

  /** A request ends with permanent failure/cancellation, or the ticket only sees release but not the final event: just do `inFlight--`. */
  ended(now: number): ConcurrencyChange[] {
    const changes = this.idleReset(now);
    this.inFlight = Math.max(0, this.inFlight - 1);
    return changes;
  }

  /** The number of waiters fed by the manager when the queue changes (cap is added only if needed). */
  waiters(now: number, count: number): ConcurrencyChange[] {
    const changes = this.idleReset(now);
    this.waiters_ = Math.max(0, count);
    return changes;
  }

  /**
   * Move the upper bound of automatic growth (docs/dynamic-workflow/concurrency.md "Increase"). This is the only one in the controller
   * Numbers that are not under its own control: The manager calculates it based on "2D and the maximum upper bound of the in-flight run that has used this key", and the run comes and goes.
   * retune will make it change. Constant clamp to ≥ initial.
   *
   * Improve anything without changing it immediately: cap is still climbing level by level. If it is lowered below the cap, pull the cap to the new upper limit on the spot and send a message.
   * `limit_lowered` - Otherwise a higher cap learned for a large run will be shared with subsequent default runs until idle reset.
   * At the same time, clip `lastGood`, clear streak, and turn over epoch: the request issued under the old cap hits 429, which is not a ruling on the new cap.
   */
  setGrowthLimit(now: number, limit: number): ConcurrencyChange[] {
    const changes = this.idleReset(now);
    this.growthLimit_ = Math.max(this.initial, Math.floor(limit));
    if (this.cap <= this.growthLimit_) return changes;
    const previous = this.cap;
    this.cap = this.growthLimit_;
    if (this.lastGood !== undefined && this.lastGood > this.cap) this.lastGood = this.cap;
    this.successStreak = 0;
    this.epoch += 1;
    changes.push(this.change(previous, "limit_lowered"));
    return changes;
  }

  /**
   * Seeding (docs/dynamic-workflow/concurrency.md "Seeding"): When the user raises the upper bound of a run, the manager asks
   * cap jumps directly to `min(target, growthLimit)` instead of climbing one level every K successes - climbing from 8 to 32 takes about 96 times
   * Successfully, the user sees "The setting did not take effect".
   *
   * Clear `lastGood`: the starting point is the new starting point, not the detection above the proven water level; otherwise the first time 429 will return all the way to the old one
   * It has been proven that the water level is not reduced by a factor (32 → 24 → 18…). Clear `lastBad`, clear streak, and turn over epoch at the same time.
   *
   * There will be no jump in two situations: the target is not higher than the cap; there is any rejection within five minutes (the same window of idle reset) - then the jump will be
   * Knowingly and deliberately, he rushed towards the wall he had just hit, and then climbed up level by level as usual.
   */
  seed(now: number, target: number): ConcurrencyChange[] {
    const changes = this.idleReset(now);
    const next = Math.min(this.growthLimit_, Math.floor(target));
    if (next <= this.cap) return changes;
    if (
      this.lastThrottledAt !== undefined &&
      now - this.lastThrottledAt < CONCURRENCY_IDLE_RESET_MS
    ) {
      return changes;
    }
    const previous = this.cap;
    this.cap = next;
    this.lastGood = undefined;
    this.lastBad = undefined;
    this.successStreak = 0;
    this.epoch += 1;
    changes.push(this.change(previous, "seeded"));
    return changes;
  }

  // ———————————————————————————————— Internal ——————————————————————————————

  /**
   * Idle reset (decision 20): `now − lastRequestAt ≥ IDLE_RESET_MS` and nothing in flight → cap back to starting point `initial`,
   * Clear streak/cooldown/lastGood/lastBad, epoch += 1. Laziness occurs when any signal arrives (no timer).
   */
  private idleReset(now: number): ConcurrencyChange[] {
    if (
      this.lastRequestAt === undefined ||
      this.inFlight !== 0 ||
      now - this.lastRequestAt < CONCURRENCY_IDLE_RESET_MS
    ) {
      return [];
    }
    const previous = this.cap;
    // Idempotent: do nothing when already at the starting point and the state is clean (otherwise turn the page epoch for every idle signal).
    if (
      previous === this.initial &&
      this.successStreak === 0 &&
      this.cooldownUntil === undefined &&
      this.lastGood === undefined &&
      this.lastBad === undefined &&
      this.lastThrottledAt === undefined
    ) {
      return [];
    }
    this.cap = this.initial;
    this.successStreak = 0;
    this.cooldownUntil = undefined;
    this.lastGood = undefined;
    this.lastBad = undefined;
    this.lastThrottledAt = undefined;
    this.epoch += 1;
    // lastRequestAt Reserved: The signal that is still idle next time should not be "reset" again; the state is already at the starting point anyway.
    return previous === this.cap ? [] : [this.change(previous, "idle_reset")];
  }

  private change(
    previous: number,
    reason: ConcurrencyChangeReason,
    cooldownMs?: number,
  ): ConcurrencyChange {
    return {
      key: this.key,
      previous,
      next: this.cap,
      reason,
      ...(this.lastGood === undefined ? {} : { lastGood: this.lastGood }),
      ...(this.lastBad === undefined ? {} : { lastBad: this.lastBad }),
      ...(cooldownMs === undefined ? {} : { cooldownMs }),
    };
  }
}
