/**
 * Pure state machine use case of ConcurrencyController (docs/dynamic-workflow/concurrency.md "The controller"
 * two-line controller use case). No clock: `now` is passed in by the use case. The metric is the model request (decision 34), the damping is by epoch (decision 35),
 * Decrease factor 0.75, K = 4, lastGood is set only by completed streaks (Decision 40).
 */

import { describe, expect, it } from "vitest";
import {
  CONCURRENCY_FLOOR,
  CONCURRENCY_IDLE_RESET_MS,
  ConcurrencyController,
} from "../../src/engine/index.js";

const KEY = "anthropic/claude";
// The success threshold is written independently according to the specification to prevent the test and implementation from drifting together.
const K = 4;
const T0 = 1_000_000;

/** Admit n requests and return their epochs. */
function admit(c: ConcurrencyController, n: number, now = T0): number[] {
  const epochs: number[] = [];
  for (let i = 0; i < n; i++) epochs.push(c.admitted(now));
  return epochs;
}

/** Admit n requests and make them all succeed in the current epoch; return all changes that occurred during the period. */
function roundTrip(c: ConcurrencyController, n: number, now = T0) {
  const changes = [];
  for (let i = 0; i < n; i++) {
    const epoch = c.admitted(now);
    changes.push(...c.succeeded(now, epoch));
  }
  return changes;
}

/** 429 of the current epoch (admission first and then limiting the flow). */
function throttleNow(
  c: ConcurrencyController,
  reason: "rate_limited" | "provider_overloaded" | "offpeak_queued" = "rate_limited",
  retryAfterMs?: number,
  now = T0,
) {
  const epoch = c.admitted(now);
  return c.throttled(now, epoch, reason, retryAfterMs);
}

describe("ConcurrencyController — minus (decision 4/6/11/35/40)", () => {
  it("The current limit of the current epoch → cap × 0.75 is rounded down and rolled over the epoch; the current limit is repeatedly reduced to the floor 1", () => {
    const c = new ConcurrencyController(KEY, 16);
    expect(c.snapshot().epoch).toBe(0);
    // When subtracting cap, there is no lastGood (not proven), only lastBad = cap when hitting the wall.
    expect(throttleNow(c)).toEqual([
      { key: KEY, previous: 16, next: 12, reason: "rate_limited", lastBad: 16 },
    ]);
    expect(c.snapshot()).toMatchObject({ epoch: 1, lastBad: 16 });
    expect(c.snapshot().lastGood).toBeUndefined();
    for (const expected of [9, 6, 4, 3, 2, 1]) {
      const [change] = throttleNow(c, "provider_overloaded");
      expect(change?.next).toBe(expected);
    }
    expect(c.snapshot()).toMatchObject({
      cap: CONCURRENCY_FLOOR,
      epoch: 7,
      inFlight: 0,
      lastBad: 2,
    });
    // Re-restriction on the floor: cap unchanged, no Retry-After ⇒ no event is sent, but the page is still turned (the same batch of requests is only adjudicated once).
    expect(throttleNow(c)).toEqual([]);
    expect(c.snapshot().epoch).toBe(8);
  });

  it("The 13 429s in the same batch and the same epoch are only reduced once and only one event is sent; the rest are only streak cleared and inFlight is reduced.", () => {
    const c = new ConcurrencyController(KEY, 13);
    const epochs = admit(c, 13);
    expect(new Set(epochs)).toEqual(new Set([0]));
    expect(c.snapshot().inFlight).toBe(13);
    const changes = [];
    for (const epoch of epochs) changes.push(...c.throttled(T0, epoch, "rate_limited"));
    expect(changes).toEqual([
      { key: KEY, previous: 13, next: 9, reason: "rate_limited", lastBad: 13 },
    ]);
    expect(c.snapshot()).toMatchObject({ cap: 9, epoch: 1, inFlight: 0, successStreak: 0 });
  });

  it("429 of the old epoch does not move cap or send events, but clears streak, reduces inFlight, and refreshes cooldown.", () => {
    const c = new ConcurrencyController(KEY, 8);
    const stale = admit(c, 3); // epoch 0
    throttleNow(c); // 8→6, epoch 1
    c.waiters(T0, 1);
    roundTrip(c, K - 1); // Success in the current epoch: streak K−1 (one less time to cash out)
    expect(c.snapshot()).toMatchObject({ cap: 6, successStreak: K - 1, inFlight: 3 });
    expect(c.throttled(T0, stale[0]!, "rate_limited", 9_000)).toEqual([]);
    expect(c.snapshot()).toMatchObject({
      cap: 6,
      epoch: 1,
      successStreak: 0,
      inFlight: 2,
      cooldownUntil: T0 + 9_000,
    });
    // An earlier Retry-After will not pull the cooldown forward.
    expect(c.throttled(T0, stale[1]!, "rate_limited", 1_000)).toEqual([]);
    expect(c.snapshot().cooldownUntil).toBe(T0 + 9_000);
  });

  it("The next ruling must come from a request issued under the new cap: after all the old epochs hit the wall, the new epoch's 429 will be reduced again.", () => {
    const c = new ConcurrencyController(KEY, 13);
    const stale = admit(c, 13);
    for (const epoch of stale) c.throttled(T0, epoch, "rate_limited"); // 13→9 once
    expect(c.snapshot().cap).toBe(9);
    expect(throttleNow(c)).toEqual([
      { key: KEY, previous: 9, next: 6, reason: "rate_limited", lastBad: 9 },
    ]);
  });

  it("Retry-After freezes new admissions until deadline; current limiting with Retry-After on the floor still generates events", () => {
    const c = new ConcurrencyController(KEY, 4);
    const [change] = throttleNow(c, "rate_limited", 20_000);
    expect(change).toMatchObject({ previous: 4, next: 3, cooldownMs: 20_000 });
    expect(c.canAdmit(T0 + 19_999)).toBe(false);
    expect(c.canAdmit(T0 + 20_000)).toBe(true);
    throttleNow(c, "rate_limited", undefined, T0 + 20_000); // 3→2
    throttleNow(c, "rate_limited", undefined, T0 + 20_000); // 2→1
    expect(c.snapshot().cap).toBe(1);
    expect(throttleNow(c, "offpeak_queued", 5_000, T0 + 20_001)).toEqual([
      { key: KEY, previous: 1, next: 1, reason: "offpeak_queued", lastBad: 1, cooldownMs: 5_000 },
    ]);
  });

  it("canAdmit is false when inFlight ≥ cap and true after release", () => {
    const c = new ConcurrencyController(KEY, 2);
    const [a, b] = admit(c, 2);
    expect(c.canAdmit(T0)).toBe(false);
    c.succeeded(T0, a!);
    expect(c.canAdmit(T0)).toBe(true);
    c.ended(T0);
    expect(c.snapshot().inFlight).toBe(0);
    void b;
  });

  it("Transient non-current limiting failure only clears streak and reduces inFlight, cap does not move", () => {
    const c = new ConcurrencyController(KEY, 8);
    c.waiters(T0, 1);
    roundTrip(c, K - 1);
    admit(c, 1);
    expect(c.snapshot()).toMatchObject({ successStreak: K - 1, inFlight: 1 });
    expect(c.failedTransient(T0)).toEqual([]);
    expect(c.snapshot()).toMatchObject({ cap: 8, successStreak: 0, inFlight: 0, epoch: 0 });
  });

  it("ended only minus inFlight", () => {
    const c = new ConcurrencyController(KEY, 8);
    c.waiters(T0, 1);
    roundTrip(c, K - 1);
    admit(c, 2);
    expect(c.ended(T0)).toEqual([]);
    expect(c.snapshot()).toMatchObject({ successStreak: K - 1, inFlight: 1, cap: 8 });
  });
});

describe("ConcurrencyController — increase (decision 4/15/33/35/40)", () => {
  function lowered(): ConcurrencyController {
    const c = new ConcurrencyController(KEY, 16);
    throttleNow(c); // cap 12, lastBad 16, lastGood absent, epoch 1
    return c;
  }

  it("K consecutive successes in the current epoch prove the current cap (lastGood = cap), and those who are waiting will get +1", () => {
    const c = lowered();
    c.waiters(T0, 1);
    expect(roundTrip(c, K - 1)).toEqual([]);
    expect(c.snapshot().lastGood).toBeUndefined();
    expect(roundTrip(c, 1)).toEqual([
      { key: KEY, previous: 12, next: 13, reason: "recovered", lastGood: 12, lastBad: 16 },
    ]);
    expect(c.snapshot().successStreak).toBe(0);
  });

  it("When there is no waiter, streak will be accumulated and lastGood will be proved, but cap will not be cashed out; after the waiter appears, it will be cashed out the next time it succeeds.", () => {
    const c = lowered();
    c.waiters(T0, 0);
    expect(roundTrip(c, K)).toEqual([]);
    expect(c.snapshot()).toMatchObject({ cap: 12, successStreak: K, lastGood: 12 });
    c.waiters(T0, 1);
    expect(roundTrip(c, 1)[0]?.next).toBe(13);
  });

  it("The success of the old epoch is not counted in the streak (the completion of the batch of requests that are still flying after the cap is reduced is not counted as evidence)", () => {
    const c = new ConcurrencyController(KEY, 32);
    c.waiters(T0, 3);
    const stale = admit(c, 32);
    c.throttled(T0, stale[0]!, "rate_limited"); // cap 24, epoch 1
    for (const epoch of stale.slice(1)) expect(c.succeeded(T0, epoch)).toEqual([]);
    expect(c.snapshot()).toMatchObject({ cap: 24, successStreak: 0, inFlight: 0 });
    expect(c.snapshot().lastGood).toBeUndefined();
    // It is fulfilled after K successes of the new epoch.
    expect(roundTrip(c, K)[0]?.next).toBe(25);
  });

  it("Never goes over the ceiling; a full streak on the ceiling still proves it as lastGood", () => {
    const c = new ConcurrencyController(KEY, 2);
    throttleNow(c); // cap 1
    c.waiters(T0, 1);
    const changes = roundTrip(c, K * 3);
    expect(changes.map((x) => x.next)).toEqual([2]);
    expect(c.snapshot()).toMatchObject({ cap: 2, lastGood: 2 });
  });
});

describe("ConcurrencyController — Remember available water levels (Decision 22/40)", () => {
  /** Reduce cap 16 to 12, then climb all the way to target (K successes per level). */
  function climbTo(target: number): ConcurrencyController {
    const c = new ConcurrencyController(KEY, 16);
    throttleNow(c);
    c.waiters(T0, 1);
    while (c.snapshot().cap < target) roundTrip(c, K);
    return c;
  }

  it("The flow above lastGood is limited → return lastGood and remember lastBad, do not reduce according to the coefficient, and still turn over epoch", () => {
    const c = climbTo(14);
    expect(c.snapshot()).toMatchObject({ cap: 14, lastGood: 13, epoch: 1 });
    expect(throttleNow(c)).toEqual([
      { key: KEY, previous: 14, next: 13, reason: "rate_limited", lastGood: 13, lastBad: 14 },
    ]);
    expect(c.snapshot().epoch).toBe(2);
  });

  it("lastGood and below are restricted → move down the wall: reduce by coefficient, clear lastGood (falsified), remember lastBad", () => {
    const c = climbTo(14);
    throttleNow(c); // Back to 13
    expect(throttleNow(c)).toEqual([
      { key: KEY, previous: 13, next: 9, reason: "rate_limited", lastBad: 13 },
    ]);
    expect(c.snapshot().lastGood).toBeUndefined();
  });

  it("Each level requires K successes (K−1 times are not enough); new caps must be re-proven by their own streaks", () => {
    const c = climbTo(14);
    throttleNow(c); // 14 > lastGood 13 ⇒ back to 13
    expect(throttleNow(c)[0]).toMatchObject({ previous: 13, next: 9 });
    expect(roundTrip(c, K - 1)).toEqual([]);
    expect(c.snapshot().lastGood).toBeUndefined();
    expect(roundTrip(c, 1)[0]).toMatchObject({ next: 10, lastGood: 9 });
    const small = new ConcurrencyController(KEY, 6);
    throttleNow(small); // cap 4, lastBad 6
    small.waiters(T0, 1);
    roundTrip(small, K); // cap 5, lastGood 4
    roundTrip(small, K); // cap 6, lastGood 5
    throttleNow(small); // 6 > lastGood 5 ⇒ back to 5, lastBad 6
    expect(small.snapshot()).toMatchObject({ cap: 5, lastGood: 5, lastBad: 6 });
  });

  it("True upper limit 5. Ceiling 13: 13 →429→ 9 →429→ 6 →429→ 4 → 5 → 6 →429→ 5, stable at 5", () => {
    const c = new ConcurrencyController(KEY, 13);
    c.waiters(T0, 1);
    expect(throttleNow(c)[0]?.next).toBe(9);
    expect(throttleNow(c)[0]?.next).toBe(6);
    expect(throttleNow(c)[0]?.next).toBe(4);
    expect(roundTrip(c, K)[0]).toMatchObject({ next: 5, lastGood: 4 });
    expect(roundTrip(c, K)[0]).toMatchObject({ next: 6, lastGood: 5 });
    expect(throttleNow(c)[0]).toMatchObject({ previous: 6, next: 5, lastGood: 5, lastBad: 6 });
    // After that, 6 is successfully explored every K times, and only one 429 is spent each time, and 5 is returned.
    for (let round = 0; round < 3; round++) {
      expect(roundTrip(c, K)[0]?.next).toBe(6);
      expect(throttleNow(c)[0]).toMatchObject({ previous: 6, next: 5, lastBad: 6 });
    }
    expect(c.snapshot()).toMatchObject({ cap: 5, lastGood: 5, lastBad: 6 });
  });
});

describe("ConcurrencyController — Idle reset (Decision 20)", () => {
  it("When idle for 5 minutes and no one is flying, any signal will be reset to the ceiling first and cleared lastGood/lastBad/cooldown, then turn to epoch", () => {
    const c = new ConcurrencyController(KEY, 16);
    throttleNow(c, "rate_limited", 60_000); // cap 12, epoch 1, inFlight 0
    const later = T0 + CONCURRENCY_IDLE_RESET_MS;
    expect(c.observe(later - 1)).toEqual([]);
    expect(c.observe(later)).toEqual([{ key: KEY, previous: 12, next: 16, reason: "idle_reset" }]);
    expect(c.snapshot()).toMatchObject({ cap: 16, successStreak: 0, epoch: 2 });
    expect(c.snapshot().lastGood).toBeUndefined();
    expect(c.snapshot().lastBad).toBeUndefined();
    expect(c.snapshot().cooldownUntil).toBeUndefined();
    // Reset is idempotent: no more events will be sent or pages will be turned after another idle signal.
    expect(c.observe(later + 1)).toEqual([]);
    expect(c.snapshot().epoch).toBe(2);
  });

  it("There is no reset when flying", () => {
    const c = new ConcurrencyController(KEY, 16);
    admit(c, 1);
    throttleNow(c); // inFlight 1
    expect(c.observe(T0 + CONCURRENCY_IDLE_RESET_MS * 2)).toEqual([]);
    expect(c.snapshot().cap).toBe(12);
  });

  it("The first 429 starting from the ceiling after reset is reduced by the coefficient (lastGood has been cleared); reset and current limiting are two changes in the same signal.", () => {
    const c = new ConcurrencyController(KEY, 16);
    throttleNow(c);
    const later = T0 + CONCURRENCY_IDLE_RESET_MS;
    // The admission path of the manager: observe (reset) → admitted → ...; here simulates a 429 that skips observe and brings the old epoch directly:
    // idleReset turns pages first, so it is processed according to the old epoch - no reduction, only idle_reset.
    const epoch = c.admitted(T0);
    c.ended(T0);
    expect(c.throttled(later, epoch, "rate_limited")).toEqual([
      { key: KEY, previous: 12, next: 16, reason: "idle_reset" },
    ]);
    // Take the formal path: observing and then restricting access is the only way to evaluate the ceiling.
    expect(c.observe(later)).toEqual([]);
    expect(throttleNow(c, "rate_limited", undefined, later)).toEqual([
      { key: KEY, previous: 16, next: 12, reason: "rate_limited", lastBad: 16 },
    ]);
  });
});

describe("ConcurrencyController — Growth upper limit (docs/dynamic-workflow/concurrency.md \"Increase\" \"The governor\")", () => {
  it("The starting point is initial; the automatic growth exceeds initial and stops at growthLimit; the complete streak still proves growthLimit as lastGood", () => {
    const c = new ConcurrencyController(KEY, 4, 8);
    expect(c.snapshot()).toMatchObject({ initial: 4, growthLimit: 8, cap: 4 });
    c.waiters(T0, 1);
    const changes = roundTrip(c, K * 10);
    expect(changes.map((x) => x.next)).toEqual([5, 6, 7, 8]);
    expect(changes.every((x) => x.reason === "recovered")).toBe(true);
    expect(c.snapshot()).toMatchObject({ cap: 8, lastGood: 8 });
  });

  it("Default growthLimit = initial: Same as the previous \"ceiling is the upper bound\" verbatim", () => {
    const c = new ConcurrencyController(KEY, 6);
    expect(c.snapshot()).toMatchObject({ initial: 6, growthLimit: 6 });
    c.waiters(T0, 1);
    expect(roundTrip(c, K * 3)).toEqual([]);
  });

  it("Raising the growth limit does not trigger the cap immediately or trigger an event; the cap will then be climbed up level by level.", () => {
    const c = new ConcurrencyController(KEY, 4, 8);
    expect(c.setGrowthLimit(T0, 20)).toEqual([]);
    expect(c.snapshot()).toMatchObject({ growthLimit: 20, cap: 4 });
    c.waiters(T0, 1);
    expect(roundTrip(c, K * 20).map((x) => x.next)).toEqual(
      Array.from({ length: 16 }, (_, i) => 5 + i),
    );
    expect(c.snapshot().cap).toBe(20);
  });

  it("Lower it below the cap: pull the cap to the new upper limit on the spot, issue limit_lowered, clamp lastGood to the upper limit, clear streak, and turn over epoch", () => {
    const c = new ConcurrencyController(KEY, 4, 20);
    c.waiters(T0, 1);
    roundTrip(c, K * 12); // cap 16, lastGood 15
    expect(c.snapshot().cap).toBe(16);
    roundTrip(c, 2); // streak 2
    const stale = c.admitted(T0); // Requests made under old cap
    const epochBefore = c.snapshot().epoch;
    expect(c.setGrowthLimit(T0, 8)).toEqual([
      { key: KEY, previous: 16, next: 8, reason: "limit_lowered", lastGood: 8 },
    ]);
    expect(c.snapshot()).toMatchObject({
      growthLimit: 8,
      cap: 8,
      lastGood: 8,
      successStreak: 0,
      epoch: epochBefore + 1,
    });
    // Requests issued under that old cap hit 429: not a ruling under the new cap, no more reduction.
    expect(c.throttled(T0, stale, "rate_limited")).toEqual([]);
    expect(c.snapshot().cap).toBe(8);
  });

  it("Lower the cap but the cap is not higher than the new upper limit: no cap, no event, no epoch flipping", () => {
    const c = new ConcurrencyController(KEY, 4, 20);
    const epoch = c.snapshot().epoch;
    expect(c.setGrowthLimit(T0, 8)).toEqual([]);
    expect(c.snapshot()).toMatchObject({ growthLimit: 8, cap: 4, epoch });
  });

  it("The growth limit is never lower than initial", () => {
    const c = new ConcurrencyController(KEY, 6, 12);
    expect(c.setGrowthLimit(T0, 2)).toEqual([]);
    expect(c.snapshot()).toMatchObject({ growthLimit: 6, cap: 6 });
  });

  it("Idle reset back to initial, not back to the growth limit", () => {
    const c = new ConcurrencyController(KEY, 4, 8);
    c.waiters(T0, 1);
    roundTrip(c, K * 10); // cap 8
    c.waiters(T0, 0);
    const later = T0 + CONCURRENCY_IDLE_RESET_MS;
    expect(c.observe(later)).toEqual([{ key: KEY, previous: 8, next: 4, reason: "idle_reset" }]);
    expect(c.snapshot()).toMatchObject({ cap: 4, growthLimit: 8 });
    expect(c.snapshot().lastGood).toBeUndefined();
  });
});

describe("ConcurrencyController — jump directly when the upper bound is raised (seed, docs/dynamic-workflow/concurrency.md \"Seeding\")", () => {
  it("seed pulls the cap to the target on the spot (not exceeding the growth limit), sends seeded, clears lastGood, clears streak, and turns over epoch", () => {
    const c = new ConcurrencyController(KEY, 8, 32);
    c.waiters(T0, 1);
    roundTrip(c, K + 2); // cap 9, lastGood 8, streak 2
    const epoch = c.snapshot().epoch;
    expect(c.seed(T0, 32)).toEqual([{ key: KEY, previous: 9, next: 32, reason: "seeded" }]);
    expect(c.snapshot()).toMatchObject({ cap: 32, successStreak: 0, epoch: epoch + 1 });
    expect(c.snapshot().lastGood).toBeUndefined();
    expect(c.snapshot().lastBad).toBeUndefined();
  });

  it("When the target exceeds the growth upper limit, it will only jump to the growth upper limit.", () => {
    const c = new ConcurrencyController(KEY, 8, 20);
    expect(c.seed(T0, 50)).toEqual([{ key: KEY, previous: 8, next: 20, reason: "seeded" }]);
  });

  it("Target no higher than cap: do nothing", () => {
    const c = new ConcurrencyController(KEY, 8, 32);
    const epoch = c.snapshot().epoch;
    expect(c.seed(T0, 8)).toEqual([]);
    expect(c.seed(T0, 3)).toEqual([]);
    expect(c.snapshot()).toMatchObject({ cap: 8, epoch });
  });

  it("The first time after the jump 429 is reduced by the coefficient (32 → 24) instead of returning the old lastGood", () => {
    const c = new ConcurrencyController(KEY, 8, 32);
    c.waiters(T0, 1);
    roundTrip(c, K); // lastGood 8
    c.seed(T0, 32);
    expect(throttleNow(c)).toEqual([
      { key: KEY, previous: 32, next: 24, reason: "rate_limited", lastBad: 32 },
    ]);
  });

  it("If there has been any 429 within five minutes (even from an old epoch), it will not jump; it will not jump after five minutes.", () => {
    const c = new ConcurrencyController(KEY, 8, 32);
    const stale = c.admitted(T0);
    throttleNow(c); // Current epoch: 8 → 6
    c.throttled(T0 + 1_000, stale, "rate_limited"); // The old epoch is also considered "just rejected"
    expect(c.snapshot().lastThrottledAt).toBe(T0 + 1_000);
    expect(c.seed(T0 + 2_000, 32)).toEqual([]);
    expect(c.snapshot().cap).toBe(6);
    // There are always requests flying, so there will be no idle reset; the evidence will expire after five minutes, and the flight will be released.
    c.admitted(T0 + 1_000);
    const later = T0 + 1_000 + CONCURRENCY_IDLE_RESET_MS;
    expect(c.seed(later, 32)).toEqual([{ key: KEY, previous: 6, next: 32, reason: "seeded" }]);
  });

  it("Idle reset clears lastThrottledAt", () => {
    const c = new ConcurrencyController(KEY, 8, 32);
    throttleNow(c);
    const later = T0 + CONCURRENCY_IDLE_RESET_MS;
    expect(c.observe(later)).toHaveLength(1);
    expect(c.snapshot().lastThrottledAt).toBeUndefined();
  });
});
