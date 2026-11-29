/**
 * Process-level concurrency manager (docs/dynamic-workflow/concurrency.md "The governor"): press provider key
 * Bucketing, **each model request** admission (tryAdmit fast path/admit queuing), rotation between runs, status event mapping and deduplication on tickets,
 * Epoch damping, cap change fan-out, Retry-After cooling wake-up, idle reset, main agent observer. The controller uses real (pure AIMD
 * state machine), clock and timer injection.
 */

import { describe, expect, it } from "vitest";
import type {
  ModelNetworkStatusEvent,
  ModelRef,
  ModelRequestAdmissionTicket,
} from "@pixcode/contracts";
import type { ConcurrencyChange } from "@pixcode/dynamic-workflow";
import {
  createWorkflowConcurrencyGovernor,
  workflowConcurrencyKey,
} from "../src/app/workflow-concurrency-governor.js";
import {
  resolveWorkflowDefaultConcurrency,
  WORKFLOW_DEFAULT_CONCURRENCY_MAX,
} from "../src/app/workflow-default-concurrency.js";

const MODEL_A = { providerId: "prov", modelId: "alpha" } as unknown as ModelRef;
const MODEL_B = { providerId: "prov", modelId: "beta" } as unknown as ModelRef;
const KEY_A = workflowConcurrencyKey(MODEL_A);
const KEY_B = workflowConcurrencyKey(MODEL_B);
const CEILING = 8;

/** Fake clock + fake timer: the only I/O side of the manager. */
function fakeClock() {
  let current = 1_000_000;
  const timers: Array<{ at: number; fire: () => void; cancelled: boolean }> = [];
  return {
    now: () => current,
    schedule: (callback: () => void, delayMs: number) => {
      const entry = { at: current + delayMs, fire: callback, cancelled: false };
      timers.push(entry);
      return () => {
        entry.cancelled = true;
      };
    },
    /** Advance the clock and trigger the expiration timer. */
    advance(ms: number) {
      current += ms;
      for (const entry of [...timers]) {
        if (entry.cancelled || entry.at > current) continue;
        timers.splice(timers.indexOf(entry), 1);
        entry.fire();
      }
    },
    pendingTimers: () => timers.filter((t) => !t.cancelled).length,
  };
}

function statusEvent(
  partial: Partial<ModelNetworkStatusEvent> & { type: ModelNetworkStatusEvent["type"] },
  model: ModelRef = MODEL_A,
): ModelNetworkStatusEvent {
  return {
    timestamp: new Date(0).toISOString(),
    traceId: "trace",
    requestId: "req",
    model,
    transport: "http",
    attempt: 1,
    maxAttempts: 0,
    ...partial,
  } as unknown as ModelNetworkStatusEvent;
}

/** Four endings for one attempt, fed to the ticket according to the sequence of events actually issued by the runner. */
const outcome = {
  started: (ticket: ModelRequestAdmissionTicket, model = MODEL_A) =>
    ticket.publish(statusEvent({ type: "model_request_started" }, model)),
  completed: (ticket: ModelRequestAdmissionTicket, model = MODEL_A) => {
    outcome.started(ticket, model);
    void ticket.publish(
      statusEvent({ type: "model_request_completed", durationMs: 1 } as never, model),
    );
  },
  /** A complete 429: runner first sends failed(retryable:true) and then retry_scheduled (decision 27 deduplication object). */
  throttled429: (ticket: ModelRequestAdmissionTicket, retryAfterMs?: number, model = MODEL_A) => {
    outcome.started(ticket, model);
    void ticket.publish(
      statusEvent(
        {
          type: "model_request_failed",
          reason: "rate_limited",
          retryable: true,
          message: "429",
        } as never,
        model,
      ),
    );
    void ticket.publish(
      statusEvent(
        {
          type: "model_retry_scheduled",
          reason: "rate_limited",
          delayMs: 2000,
          nextAttempt: 2,
          message: "429",
          ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
        } as never,
        model,
      ),
    );
  },
  retryScheduled: (
    ticket: ModelRequestAdmissionTicket,
    reason: string,
    extra: Record<string, unknown> = {},
  ) => {
    outcome.started(ticket);
    void ticket.publish(
      statusEvent({
        type: "model_retry_scheduled",
        reason,
        delayMs: 1000,
        nextAttempt: 2,
        message: reason,
        ...extra,
      } as never),
    );
  },
  permanent: (ticket: ModelRequestAdmissionTicket) => {
    outcome.started(ticket);
    void ticket.publish(
      statusEvent({
        type: "model_request_failed",
        reason: "auth_failed",
        retryable: false,
        message: "401",
      } as never),
    );
  },
};

function makeGovernor(defaultConcurrency = CEILING) {
  const clock = fakeClock();
  const governor = createWorkflowConcurrencyGovernor({
    defaultConcurrency,
    now: clock.now,
    schedule: clock.schedule,
  });
  /** The fast path must hit (test premise: the gate is open and no one is queuing), otherwise the test itself is written incorrectly. */
  const admitNow = (runId = "runA", key = KEY_A): ModelRequestAdmissionTicket => {
    const ticket = governor.tryAdmit(runId, key);
    if (ticket === undefined) throw new Error("tryAdmit unexpectedly missed");
    return ticket;
  };
  /** Main agent path: observer is released immediately. */
  const observe = async (model = MODEL_A) => governor.observer().acquire({ model });
  return { clock, governor, admitNow, observe };
}

/** admit the observation surface whether to settle immediately or not (do not await pending promises). */
function track(promise: Promise<ModelRequestAdmissionTicket>) {
  const state: { ticket?: ModelRequestAdmissionTicket; error?: unknown; settled: boolean } = {
    settled: false,
  };
  promise.then(
    (ticket) => {
      state.ticket = ticket;
      state.settled = true;
    },
    (error) => {
      state.error = error;
      state.settled = true;
    },
  );
  return state;
}

const flush = async (rounds = 6) => {
  for (let i = 0; i < rounds; i++) await Promise.resolve();
};

describe("resolveWorkflowDefaultConcurrency", () => {
  it("The floor is 4 (both dual-core and quad-core are 4), 8-core is 6, 18-core and above are at 16", () => {
    expect(resolveWorkflowDefaultConcurrency(() => 1)).toBe(4);
    expect(resolveWorkflowDefaultConcurrency(() => 2)).toBe(4);
    expect(resolveWorkflowDefaultConcurrency(() => 4)).toBe(4);
    expect(resolveWorkflowDefaultConcurrency(() => 6)).toBe(4);
    expect(resolveWorkflowDefaultConcurrency(() => 8)).toBe(6);
    expect(resolveWorkflowDefaultConcurrency(() => 10)).toBe(8);
    expect(resolveWorkflowDefaultConcurrency(() => 18)).toBe(WORKFLOW_DEFAULT_CONCURRENCY_MAX);
    expect(resolveWorkflowDefaultConcurrency(() => 64)).toBe(16);
  });
});

describe("workflow concurrency governor — buckets and gates (Decision 34)", () => {
  it("The first run starts from the ceiling: ceiling tryAdmit hits, ceiling+1 misses and waits in admit", async () => {
    const { governor, admitNow } = makeGovernor();
    const tickets = Array.from({ length: CEILING }, () => admitNow());
    expect(governor.tryAdmit("runA", KEY_A)).toBeUndefined();
    const waiting = track(governor.admit("runA", KEY_A, new AbortController().signal));
    await flush();
    expect(waiting.settled).toBe(false);
    expect(governor.snapshot(KEY_A)).toMatchObject({ cap: CEILING, inFlight: CEILING, waiters: 1 });

    // An attempt ends (successfully) to release the quota and wake up the waiters.
    outcome.completed(tickets[0]!);
    await flush();
    expect(waiting.ticket).toBeDefined();
    expect(governor.snapshot(KEY_A)).toMatchObject({ inFlight: CEILING, waiters: 0 });
  });

  it("Fairness of tryAdmit: Don’t take the fast path even if the gate is open when someone is queued (Decision 9)", async () => {
    const { governor, admitNow } = makeGovernor(1);
    const first = admitNow("A");
    const waiting = track(governor.admit("B", KEY_A, new AbortController().signal));
    await flush();
    // Release first to let the gate open for a moment: queued B gets it first; A triesAdmit again and cannot pass B.
    outcome.completed(first);
    await flush();
    expect(waiting.ticket).toBeDefined();
    expect(governor.tryAdmit("A", KEY_A)).toBeUndefined();
    const another = track(governor.admit("A", KEY_A, new AbortController().signal));
    await flush();
    expect(another.settled).toBe(false);
    // If the gate is open while A is queuing, the fast path is closed to any run.
    outcome.completed(waiting.ticket!);
    await flush();
    expect(another.ticket).toBeDefined();
  });

  it("After the main agent (observer) 429 pushes the bucket to 4, the new run starts directly from 4 (Decision 10/19/37)", async () => {
    const { governor, observe } = makeGovernor();
    const main = await observe();
    outcome.throttled429(main);
    expect(governor.snapshot(KEY_A)?.cap).toBe(6); // 8 × 0.75

    const hits = Array.from({ length: 7 }, () => governor.tryAdmit("runB", KEY_A));
    expect(hits.filter((t) => t !== undefined)).toHaveLength(6);
    expect(hits[6]).toBeUndefined();
  });

  it("observer's tryAcquire always hits and is counted in inFlight (v3 decision 44/47): the main agent's tool and sidecar requests are never queued or queued", async () => {
    const clock = fakeClock();
    const governor = createWorkflowConcurrencyGovernor({
      defaultConcurrency: 2,
      now: clock.now,
      schedule: clock.schedule,
    });
    const first = governor.observer().tryAcquire!({ model: MODEL_A });
    const second = governor.observer().tryAcquire!({ model: MODEL_A });
    const third = governor.observer().tryAcquire!({ model: MODEL_A });
    expect(first).toBeDefined();
    expect(second).toBeDefined();
    // The gate is full (2/2): the observer still hits the fast path.
    expect(third).toBeDefined();
    expect(governor.snapshot(KEY_A)?.inFlight).toBe(3);
    // The workflow request cannot get the fast path at this time.
    expect(governor.tryAdmit("run-x", KEY_A)).toBeUndefined();
    first!.release();
    second!.release();
    third!.release();
    expect(governor.snapshot(KEY_A)?.inFlight).toBe(0);
  });

  it("observer does not queue or watch cooldown, but counts inFlight (Decision 37)", async () => {
    const { governor, observe, admitNow, clock } = makeGovernor(1);
    const busy = admitNow("A");
    // The gate is full: the observer still releases immediately.
    const main = await observe();
    expect(governor.snapshot(KEY_A)?.inFlight).toBe(2);
    outcome.throttled429(main, 30_000);
    expect(governor.snapshot(KEY_A)?.cooldownUntil).toBe(clock.now() + 30_000);
    // Cooling down: The observer is still allowed; workflow requests are not allowed.
    const again = await observe();
    expect(again).toBeDefined();
    expect(governor.tryAdmit("A", KEY_A)).toBeUndefined();
    outcome.completed(busy);
    outcome.completed(again);
    expect(governor.snapshot(KEY_A)?.inFlight).toBe(0);
  });

  it("Bucketing by key: alpha is limited and does not affect beta", async () => {
    const { governor, observe } = makeGovernor();
    outcome.throttled429(await observe());
    expect(governor.snapshot(KEY_A)?.cap).toBe(6);
    expect(governor.snapshot(KEY_B)).toBeUndefined();
    const hits = Array.from({ length: CEILING }, () => governor.tryAdmit("runB", KEY_B));
    expect(hits.every((t) => t !== undefined)).toBe(true);
    expect(governor.snapshot(KEY_B)?.cap).toBe(CEILING);
  });

  it("Rotation between runs: 10 in row A, 1 in row B, the first of B is no later than the second of A (Decision 9)", async () => {
    const { governor } = makeGovernor(1);
    const order: string[] = [];
    const tickets: ModelRequestAdmissionTicket[] = [];
    const enqueue = (runId: string, n: number) => {
      for (let i = 0; i < n; i++) {
        void governor.admit(runId, KEY_A, new AbortController().signal).then((ticket) => {
          order.push(runId);
          tickets.push(ticket);
        });
      }
    };
    enqueue("A", 10);
    enqueue("B", 1);
    await flush();
    // cap=1: The first one to be released is A (come first); after the end, it is B's turn, not A's second one.
    expect(order).toEqual(["A"]);
    outcome.completed(tickets.shift()!);
    await flush();
    expect(order).toEqual(["A", "B"]);
    outcome.completed(tickets.shift()!);
    await flush();
    expect(order).toEqual(["A", "B", "A"]);
  });

  it("signal abort removes the waiter from the queue and rejects with signal.reason", async () => {
    const { governor, admitNow } = makeGovernor(1);
    const first = admitNow("A");
    const controller = new AbortController();
    const waiting = track(governor.admit("A", KEY_A, controller.signal));
    await flush();
    expect(waiting.settled).toBe(false);
    expect(governor.snapshot(KEY_A)?.waiters).toBe(1);

    controller.abort(new Error("run cancelled"));
    await flush();
    expect(waiting.error).toBeInstanceOf(Error);
    expect((waiting.error as Error).message).toBe("run cancelled");
    expect(governor.snapshot(KEY_A)?.waiters).toBe(0);
    // The first one ends: no one is released anymore (those waiting have exited), and the slot is empty.
    outcome.completed(first);
    await flush();
    expect(governor.snapshot(KEY_A)?.inFlight).toBe(0);
  });

  it("The aborted signal is immediately rejected", async () => {
    const { governor } = makeGovernor();
    const controller = new AbortController();
    controller.abort();
    await expect(governor.admit("A", KEY_A, controller.signal)).rejects.toBeInstanceOf(Error);
  });

  it("Retry-After cools down and freezes new admissions until the deadline, and wakes up the waiters when the timer expires (Decision 11)", async () => {
    const { governor, clock, observe } = makeGovernor();
    outcome.throttled429(await observe(), 20_000);
    const snapshot = governor.snapshot(KEY_A)!;
    expect(snapshot.cap).toBe(6);
    expect(snapshot.cooldownUntil).toBe(clock.now() + 20_000);

    expect(governor.tryAdmit("A", KEY_A)).toBeUndefined();
    const waiting = track(governor.admit("A", KEY_A, new AbortController().signal));
    await flush();
    expect(waiting.settled).toBe(false);
    expect(clock.pendingTimers()).toBe(1);

    clock.advance(19_999);
    await flush();
    expect(waiting.settled).toBe(false);
    clock.advance(1);
    await flush();
    expect(waiting.ticket).toBeDefined();
  });
});

describe("workflow concurrency governor — master agent subagent pool (docs/dynamic-workflow/concurrency.md \"Where the port is bound\")", () => {
  // Reason for repair: subagent once inherited the parent's observer, and parallel Agent calls were neither queued nor looked at Retry-After.
  // It is the largest source of online 1302 storms.

  it("Constrained by the gate: the fast path misses when the cap is full, and acquire is queued until there is a quota.", async () => {
    const { governor, admitNow } = makeGovernor(1);
    const pool = governor.sessionSubagents("session-1");
    const busy = admitNow("A");
    expect(pool.tryAcquire!({ model: MODEL_A })).toBeUndefined();
    const waiting = track(pool.acquire({ model: MODEL_A }));
    await flush();
    expect(waiting.settled).toBe(false);
    outcome.completed(busy);
    await flush();
    expect(waiting.ticket).toBeDefined();
    expect(governor.snapshot(KEY_A)?.inFlight).toBe(1);
  });

  it("Look at the cooling: the Retry-After that the main agent crashes freezes the subagent and wakes up when it expires; the main agent (observer) is released as usual", async () => {
    const { governor, clock, observe } = makeGovernor();
    outcome.throttled429(await observe(), 20_000);
    const pool = governor.sessionSubagents("session-1");
    expect(pool.tryAcquire!({ model: MODEL_A })).toBeUndefined();
    const waiting = track(pool.acquire({ model: MODEL_A }));
    await flush();
    expect(waiting.settled).toBe(false);
    expect(await observe()).toBeDefined();
    clock.advance(20_000);
    await flush();
    expect(waiting.ticket).toBeDefined();
  });

  it("Feed signal: Subagent's 429 also lowers the cap and sets cooling", async () => {
    const { governor, clock } = makeGovernor();
    const ticket = governor.sessionSubagents("session-1").tryAcquire!({ model: MODEL_A })!;
    outcome.throttled429(ticket, 10_000);
    expect(governor.snapshot(KEY_A)?.cap).toBe(6);
    expect(governor.snapshot(KEY_A)?.cooldownUntil).toBe(clock.now() + 10_000);
  });

  it("Subagents of the same parent session share a queue and only occupy one share in the rotation: workflow run will not starve to death.", async () => {
    const { governor, admitNow } = makeGovernor(1);
    const busy = admitNow("runA");
    const order: string[] = [];
    const tickets: ModelRequestAdmissionTicket[] = [];
    const record = (label: string) => (ticket: ModelRequestAdmissionTicket) => {
      order.push(label);
      tickets.push(ticket);
    };
    // Two subagents in the same session each require 2 requests, with a total of 4 waiters; workflow run only queues 1.
    for (const pool of [governor.sessionSubagents("s1"), governor.sessionSubagents("s1")]) {
      void pool.acquire({ model: MODEL_A }).then(record("sub"));
      void pool.acquire({ model: MODEL_A }).then(record("sub"));
    }
    void governor.admit("runA", KEY_A, new AbortController().signal).then(record("wf"));
    await flush();
    outcome.completed(busy);
    await flush();
    outcome.completed(tickets.shift()!);
    await flush();
    // Rotation is based on run identity: four subagent requests are only counted as one run, and the second quota is the workflow's turn.
    expect(order).toEqual(["sub", "wf"]);
  });

  it("Different parent sessions have one copy each: s1 ranks 2, s2 ranks 1, the first of s2 is no later than the second of s1", async () => {
    const { governor, admitNow } = makeGovernor(1);
    const busy = admitNow("A");
    const order: string[] = [];
    const tickets: ModelRequestAdmissionTicket[] = [];
    const enqueue = (sessionId: string) =>
      void governor
        .sessionSubagents(sessionId)
        .acquire({ model: MODEL_A })
        .then((ticket) => {
          order.push(sessionId);
          tickets.push(ticket);
        });
    enqueue("s1");
    enqueue("s1");
    enqueue("s2");
    await flush();
    outcome.completed(busy);
    await flush();
    outcome.completed(tickets.shift()!);
    await flush();
    expect(order).toEqual(["s1", "s2"]);
  });

  it("signal abort removes the waiting subagent request from the queue", async () => {
    const { governor, admitNow } = makeGovernor(1);
    admitNow("A");
    const controller = new AbortController();
    const waiting = track(
      governor.sessionSubagents("s1").acquire({ model: MODEL_A, signal: controller.signal }),
    );
    await flush();
    expect(governor.snapshot(KEY_A)?.waiters).toBe(1);
    controller.abort(new Error("user cancelled"));
    await flush();
    expect((waiting.error as Error).message).toBe("user cancelled");
    expect(governor.snapshot(KEY_A)?.waiters).toBe(0);
  });

  it("Does not raise the upper limit of growth: the subagent pool does not enter the bucket for runs, and the run that registers the upper limit only raises its own used keys.", () => {
    const { governor } = makeGovernor();
    governor.setRunBound("big", 40);
    void governor.sessionSubagents("s1").tryAcquire!({ model: MODEL_A });
    expect(governor.snapshot(KEY_A)?.growthLimit).toBe(2 * CEILING);
  });
});

describe("workflow concurrency governor — event mapping on tickets (Decision 27/36)", () => {
  it("Once 429 = failed(retryable:true) + retry_scheduled, only counted once throttled (not reduced twice)", async () => {
    const { governor, observe } = makeGovernor();
    outcome.throttled429(await observe());
    expect(governor.snapshot(KEY_A)).toMatchObject({ cap: 6, inFlight: 0 });
  });

  it("rate_limited failed with retryable:false (Main Dialog/Tools Sidestep 3008) → once throttled (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md)", () => {
    const { governor, admitNow, clock } = makeGovernor();
    const ticket = admitNow();
    outcome.started(ticket);
    void ticket.publish(
      statusEvent({
        type: "model_request_failed",
        reason: "rate_limited",
        retryable: false,
        message: "[3008] user concurrency limit exceeded",
        errorCode: "model_rate_limited",
        providerErrorCode: "3008",
        retryAfterMs: 5_000,
      } as never),
    );
    expect(governor.snapshot(KEY_A)).toMatchObject({
      inFlight: 0,
      cap: 6,
      cooldownUntil: clock.now() + 5_000,
    });
  });

  // Quota 429 (1308 + Retry-After) is the Stop set: run stops and the user decides when to try again. If it is recorded according to the current limit,
  // Retry-After (often refers to the end of the quota window) will freeze the entire bucket. After the user uses the reset card to restore the quota, resume is still stuck on the gate.
  it.each([
    ["run ticket", "run"],
    ["main-agent observer ticket", "observer"],
  ] as const)(
    "a Stop-set failure (quota 1308 with Retry-After from %s) changes neither cap nor cooldown: resume is admitted immediately (docs/dynamic-workflow/concurrency.md 'Reading a ticket')",
    async (_label, source) => {
      const { governor, admitNow, observe } = makeGovernor();
      const ticket = source === "run" ? admitNow() : await observe();
      outcome.started(ticket);
      void ticket.publish(
        statusEvent({
          type: "model_request_failed",
          reason: "rate_limited",
          retryable: false,
          message: "[1308] Reached the 5-hour usage limit",
          errorCode: "model_rate_limited",
          providerErrorCode: "1308",
          retryAfterMs: 3 * 60 * 60 * 1000,
        } as never),
      );
      const snapshot = governor.snapshot(KEY_A)!;
      expect(snapshot).toMatchObject({ inFlight: 0, cap: CEILING });
      expect(snapshot.cooldownUntil).toBeUndefined();
      expect(governor.tryAdmit("resumed-run", KEY_A)).toBeDefined();
    },
  );

  it("retryable:false's failed only reduces inFlight, but does not change cap and streak.", () => {
    const { governor, admitNow } = makeGovernor();
    for (let i = 0; i < 3; i++) outcome.completed(admitNow());
    const before = governor.snapshot(KEY_A)!.successStreak;
    const ticket = admitNow();
    expect(governor.snapshot(KEY_A)?.inFlight).toBe(1);
    outcome.permanent(ticket);
    expect(governor.snapshot(KEY_A)).toMatchObject({
      inFlight: 0,
      cap: CEILING,
      successStreak: before,
    });
  });

  it("reasoning_signature_repair / auth_refresh is not a provider. Failure: neither cap nor streak is moved, only the attempt is terminated.", () => {
    const { governor, admitNow } = makeGovernor();
    for (let i = 0; i < 3; i++) outcome.completed(admitNow());
    const before = governor.snapshot(KEY_A)!.successStreak;
    outcome.retryScheduled(admitNow(), "reasoning_signature_repair", { delayMs: 0 });
    outcome.retryScheduled(admitNow(), "auth_refresh", { delayMs: 0 });
    expect(governor.snapshot(KEY_A)).toMatchObject({
      cap: CEILING,
      successStreak: before,
      inFlight: 0,
    });
  });

  it("offpeak_queued returns to throttled: reduce cap and press Retry-After to cool down", () => {
    const { governor, admitNow, clock } = makeGovernor();
    outcome.retryScheduled(admitNow(), "offpeak_queued", { retryAfterMs: 60_000, delayMs: 60_000 });
    expect(governor.snapshot(KEY_A)).toMatchObject({ cap: 6, cooldownUntil: clock.now() + 60_000 });
  });

  it("The retry_scheduled of timeout / 5xx only clears the streak and does not reduce the cap (decision 6)", () => {
    const { governor, admitNow } = makeGovernor();
    outcome.completed(admitNow());
    outcome.retryScheduled(admitNow(), "server_error");
    expect(governor.snapshot(KEY_A)).toMatchObject({ cap: CEILING, successStreak: 0, inFlight: 0 });
  });

  it("release() ends without seeing the final event; repeated release is idempotent; publish is lazy after settlement", () => {
    const { governor, admitNow } = makeGovernor();
    outcome.completed(admitNow());
    const streak = governor.snapshot(KEY_A)!.successStreak;
    const ticket = admitNow();
    outcome.started(ticket);
    ticket.release();
    ticket.release();
    expect(governor.snapshot(KEY_A)).toMatchObject({
      inFlight: 0,
      successStreak: streak,
      cap: CEILING,
    });
    // Settled: Feeding 429 will not reduce it.
    void ticket.publish(
      statusEvent({
        type: "model_retry_scheduled",
        reason: "rate_limited",
        delayMs: 2000,
        nextAttempt: 2,
        message: "429",
      } as never),
    );
    expect(governor.snapshot(KEY_A)).toMatchObject({ inFlight: 0, cap: CEILING });
    // Release will not be reduced after the final event.
    const second = admitNow();
    outcome.completed(second);
    second.release();
    expect(governor.snapshot(KEY_A)?.inFlight).toBe(0);
  });
});

describe("workflow concurrency governor — epoch damping (decision 35)", () => {
  it("The 8 429s admitted in the same batch are only reduced once and only one event is sent; further reduction can only come from the request of the new epoch.", async () => {
    const { governor, admitNow } = makeGovernor();
    const seen: ConcurrencyChange[] = [];
    governor.subscribe("runA", (change) => seen.push(change));
    const batch = Array.from({ length: CEILING }, () => admitNow());
    for (const ticket of batch) outcome.throttled429(ticket);
    expect(governor.snapshot(KEY_A)).toMatchObject({ cap: 6, inFlight: 0, epoch: 1 });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ previous: CEILING, next: 6, reason: "rate_limited" });

    // The evaluation of cap=6 is that requests issued under the new epoch hit the wall.
    outcome.throttled429(admitNow());
    expect(governor.snapshot(KEY_A)).toMatchObject({ cap: 4, epoch: 2 });
    expect(seen).toHaveLength(2);
  });

  it("The success of the old epoch does not count as streak; the current epoch has K = 4 consecutive successes and those who are waiting will get +1", async () => {
    const { governor, admitNow } = makeGovernor(2);
    const stale = [admitNow(), admitNow()];
    // When both are flying one of them is 429:cap 2→1 and the other becomes an old epoch.
    outcome.throttled429(stale[0]!);
    expect(governor.snapshot(KEY_A)).toMatchObject({ cap: 1, inFlight: 1 });
    // Put a waiter in line (Decision 15: Add cap only when needed).
    const waiting = track(governor.admit("runA", KEY_A, new AbortController().signal));
    await flush();
    outcome.completed(stale[1]!);
    expect(governor.snapshot(KEY_A)?.successStreak).toBe(0);
    await flush();
    // The waiter gets the quota (inFlight 1 == cap 1). After that, one waiter will be added every time it ends, and the current epoch will be successful 4 times.
    expect(waiting.ticket).toBeDefined();
    let current = waiting.ticket!;
    for (let i = 0; i < 3; i++) {
      const next = track(governor.admit("runA", KEY_A, new AbortController().signal));
      outcome.completed(current);
      await flush();
      expect(next.ticket).toBeDefined();
      current = next.ticket!;
    }
    expect(governor.snapshot(KEY_A)).toMatchObject({ cap: 1, successStreak: 3 });
    const last = track(governor.admit("runA", KEY_A, new AbortController().signal));
    outcome.completed(current);
    await flush();
    expect(governor.snapshot(KEY_A)).toMatchObject({ cap: 2, successStreak: 0 });
    expect(last.ticket).toBeDefined();
  });
});

describe("workflow concurrency governor — fan-out and forgetting", () => {
  it("Cap changes are only fanned out to runs with in-flight or queued requests on that key (Decision 8)", async () => {
    const { governor, admitNow, observe } = makeGovernor();
    const seenA: ConcurrencyChange[] = [];
    const seenB: ConcurrencyChange[] = [];
    const seenC: ConcurrencyChange[] = [];
    governor.subscribe("A", (change) => seenA.push(change));
    governor.subscribe("B", (change) => seenB.push(change));
    governor.subscribe("C", (change) => seenC.push(change));
    // A is flying on alpha; B is only subscribed; C is flying on beta.
    const a = admitNow("A", KEY_A);
    admitNow("C", KEY_B);

    outcome.throttled429(await observe(), 5_000);
    expect(seenA).toHaveLength(1);
    expect(seenA[0]).toMatchObject({
      key: KEY_A,
      previous: CEILING,
      next: 6,
      reason: "rate_limited",
      cooldownMs: 5_000,
    });
    expect(seenB).toEqual([]);
    expect(seenC).toEqual([]);
    outcome.completed(a);
  });

  it("Runs in the queue will also receive fanout; you will no longer receive it after unsubscribing.", async () => {
    const { governor, admitNow, observe } = makeGovernor(1);
    const seen: ConcurrencyChange[] = [];
    const unsubscribe = governor.subscribe("A", (change) => seen.push(change));
    const busy = admitNow("B");
    track(governor.admit("A", KEY_A, new AbortController().signal));
    await flush();
    outcome.throttled429(await observe(), 1_000);
    expect(seen).toHaveLength(1);
    unsubscribe();
    outcome.throttled429(await observe(), 1_000);
    expect(seen).toHaveLength(1);
    outcome.completed(busy);
  });

  it("After 5 minutes of idle time and no flying, the next run starts from the ceiling (Decision 20)", async () => {
    const { governor, clock, observe, admitNow } = makeGovernor();
    outcome.completed(await observe());
    outcome.throttled429(await observe());
    expect(governor.snapshot(KEY_A)).toMatchObject({ cap: 6, inFlight: 0 });

    clock.advance(300_000);
    const hits = Array.from({ length: CEILING }, () => governor.tryAdmit("runNext", KEY_A));
    expect(hits.every((t) => t !== undefined)).toBe(true);
    expect(governor.snapshot(KEY_A)?.cap).toBe(CEILING);
    for (const t of hits) outcome.completed(t!);
    void admitNow;
  });

  it("There is no reset when requesting on the fly: the cap is still the learned value after 5 minutes", async () => {
    const { governor, clock, observe, admitNow } = makeGovernor();
    const busy = admitNow();
    outcome.throttled429(await observe());
    clock.advance(300_000);
    expect(governor.tryAdmit("runA", KEY_A)).toBeDefined();
    expect(governor.snapshot(KEY_A)?.cap).toBe(6);
    outcome.completed(busy);
  });
});

describe("workflow concurrency governor — growth limit (docs/dynamic-workflow/concurrency.md \"The governor\")", () => {
  /** Let run continue to have a waiter on the key and complete n successes of the current epoch; return the last ticket that is still flying. */
  async function climb(
    governor: ReturnType<typeof makeGovernor>["governor"],
    runId: string,
    tickets: ModelRequestAdmissionTicket[],
    successes: number,
  ): Promise<ModelRequestAdmissionTicket[]> {
    let live = [...tickets];
    for (let i = 0; i < successes; i++) {
      const next = track(governor.admit(runId, KEY_A, new AbortController().signal));
      const done = live.shift()!;
      outcome.completed(done);
      await flush();
      // Those waiting may be released (cap is enough), or they may still be in line; released tickets are added to the flight.
      if (next.ticket !== undefined) live.push(next.ticket);
      // In each round, fill up everything that can be released, and keep "someone is waiting".
      for (;;) {
        const extra = governor.tryAdmit(runId, KEY_A);
        if (extra === undefined) break;
        live.push(extra);
      }
    }
    return live;
  }

  it("The bucket starts from D and the automatic growth stops at 2D", async () => {
    const { governor, admitNow } = makeGovernor(4);
    const tickets = Array.from({ length: 4 }, () => admitNow("A"));
    expect(governor.snapshot(KEY_A)).toMatchObject({ initial: 4, growthLimit: 8, cap: 4 });
    const live = await climb(governor, "A", tickets, 80);
    expect(governor.snapshot(KEY_A)?.cap).toBe(8);
    for (const t of live) outcome.completed(t);
  });

  it("The run that has used this key has registered an upper bound higher than 2D → the growth upper limit is raised to it; the run that has not used this key has not raised it.", async () => {
    const { governor, admitNow } = makeGovernor(4);
    governor.setRunBound("big", 20);
    governor.setRunBound("elsewhere", 50);
    admitNow("elsewhere", KEY_B);
    const tickets = Array.from({ length: 4 }, () => admitNow("big"));
    expect(governor.snapshot(KEY_A)?.growthLimit).toBe(20);
    expect(governor.snapshot(KEY_B)?.growthLimit).toBe(50);
    // Take-off: When you enter for the first time, raise the cap to the upper bound of the registration, without having to climb level by level.
    expect(governor.snapshot(KEY_A)?.cap).toBe(20);
    expect(governor.snapshot(KEY_B)?.cap).toBe(50);
    for (const t of tickets) outcome.completed(t);
  });

  it("The run whose upper bound is no higher than 2D will not raise the growth upper limit; the observer will never raise the upper limit.", async () => {
    const { governor, admitNow, observe } = makeGovernor(4);
    governor.setRunBound("small", 3);
    admitNow("small");
    outcome.completed(await observe());
    expect(governor.snapshot(KEY_A)?.growthLimit).toBe(8);
  });

  it("run clears the upper bound: the growth upper limit falls back, the cap higher than the new upper limit is pulled down, and limit_lowered is fanned to the run that is still engaged", async () => {
    const { governor, admitNow } = makeGovernor(4);
    const seenOther: ConcurrencyChange[] = [];
    governor.subscribe("other", (change) => seenOther.push(change));
    governor.setRunBound("big", 20);
    // The other default run always has a request on the fly (engaged, so it receives fanout) on this key.
    const other = admitNow("other");
    const live = Array.from({ length: 3 }, () => admitNow("big"));
    const capBefore = governor.snapshot(KEY_A)!.cap;
    expect(capBefore).toBeGreaterThan(8);
    governor.clearRunBound("big");
    expect(governor.snapshot(KEY_A)).toMatchObject({ growthLimit: 8, cap: 8 });
    expect(seenOther.at(-1)).toMatchObject({
      key: KEY_A,
      previous: capBefore,
      next: 8,
      reason: "limit_lowered",
    });
    for (const t of live) outcome.completed(t);
    outcome.completed(other);
  });

  it("retune lowers the upper bound and it will fall back again; adjust it back to a high position and then raise it (setRunBound overwrites the old value)", async () => {
    const { governor, admitNow } = makeGovernor(4);
    governor.setRunBound("r", 30);
    const ticket = admitNow("r");
    expect(governor.snapshot(KEY_A)?.growthLimit).toBe(30);
    governor.setRunBound("r", 5);
    expect(governor.snapshot(KEY_A)?.growthLimit).toBe(8);
    governor.setRunBound("r", 12);
    expect(governor.snapshot(KEY_A)?.growthLimit).toBe(12);
    outcome.completed(ticket);
  });

  it("run first uses the key and then registers the upper bound: registration means lifting the key it used", () => {
    const { governor, admitNow } = makeGovernor(4);
    const ticket = admitNow("late");
    expect(governor.snapshot(KEY_A)?.growthLimit).toBe(8);
    governor.setRunBound("late", 16);
    expect(governor.snapshot(KEY_A)?.growthLimit).toBe(16);
    outcome.completed(ticket);
  });
});

describe("workflow concurrency governor — raise the upper limit and jump (docs/dynamic-workflow/concurrency.md \"Seeding\")", () => {
  it("retune is increased: cap jumps to the new upper bound on the spot, seeded is fanned to this run - even if it is not flying at the moment.", () => {
    const { governor, admitNow } = makeGovernor(8);
    const seen: ConcurrencyChange[] = [];
    governor.subscribe("r", (change) => seen.push(change));
    governor.setRunBound("r", 8);
    outcome.completed(admitNow("r")); // Used this key, now free
    expect(governor.snapshot(KEY_A)?.cap).toBe(8);
    governor.setRunBound("r", 32);
    expect(governor.snapshot(KEY_A)).toMatchObject({ cap: 32, growthLimit: 32 });
    expect(seen.at(-1)).toMatchObject({ key: KEY_A, previous: 8, next: 32, reason: "seeded" });
  });

  it("If there is a 429 within five minutes, it will not jump: cap. Climb by detection as usual.", async () => {
    const { governor, admitNow, observe } = makeGovernor(8);
    governor.setRunBound("r", 8);
    const ticket = admitNow("r");
    outcome.throttled429(await observe()); // 8 → 6
    governor.setRunBound("r", 32);
    expect(governor.snapshot(KEY_A)).toMatchObject({ cap: 6, growthLimit: 32 });
    outcome.completed(ticket);
  });

  it("Neither the default upper bound nor the lowered upper bound will jump.", () => {
    const { governor, admitNow } = makeGovernor(8);
    governor.setRunBound("a", 8);
    governor.setRunBound("b", 3);
    const tickets = [admitNow("a"), admitNow("b")];
    expect(governor.snapshot(KEY_A)?.cap).toBe(8);
    for (const t of tickets) outcome.completed(t);
  });

  it("Hitting the wall after taking off: the first 429 is reduced by the coefficient (32 → 24), the remaining 429 in the same wave will not be reduced.", async () => {
    const { governor, admitNow } = makeGovernor(8);
    governor.setRunBound("r", 32);
    const tickets = Array.from({ length: 32 }, () => admitNow("r"));
    expect(governor.snapshot(KEY_A)?.cap).toBe(32);
    for (const t of tickets.slice(0, 20)) outcome.throttled429(t);
    expect(governor.snapshot(KEY_A)?.cap).toBe(24);
    for (const t of tickets.slice(20)) outcome.completed(t);
  });
});

describe("workflow concurrency governor — master agent retry reference cooling (docs/dynamic-workflow/concurrency.md \"Where the port is bound\")", () => {
  const retryCooldown = (governor: ReturnType<typeof makeGovernor>["governor"], model = MODEL_A) =>
    governor.observer().retryCooldownMs!({ model });

  it("It is 0 when there is no bucket or no cooling; no bucket is created when reading cooling.", () => {
    const { governor } = makeGovernor();
    expect(retryCooldown(governor)).toBe(0);
    expect(governor.snapshot(KEY_A)).toBeUndefined();
  });

  it("Retry-After cooling: the remaining time decreases with the clock and becomes 0 after expiration; the observer's first request during the cooling period is still released immediately", async () => {
    const { governor, observe, clock } = makeGovernor();
    outcome.throttled429(await observe(), 30_000);
    expect(retryCooldown(governor)).toBe(30_000);
    // The first request does not read the cooldown: tryAcquire still hits (the runner will not read the cooldown before the first request).
    const first = governor.observer().tryAcquire!({ model: MODEL_A });
    expect(first).toBeDefined();
    outcome.completed(first!);
    clock.advance(10_000);
    expect(retryCooldown(governor)).toBe(20_000);
    clock.advance(25_000);
    expect(retryCooldown(governor)).toBe(0);
    // Bucketing by key: beta is not affected by alpha's cooldown.
    expect(retryCooldown(governor, MODEL_B)).toBe(0);
  });

  it("1302 without Retry-After: Estimated cooling based on the own backoff record for that request, only for observer reference", async () => {
    const { governor, admitNow, clock } = makeGovernor();
    const subagents = governor.sessionSubagents("parent");
    // A workflow request hits 1302 without Retry-After, and its self-calculated backoff is 8 seconds.
    outcome.retryScheduled(admitNow("run-w"), "rate_limited", { delayMs: 8_000 });
    expect(retryCooldown(governor)).toBe(8_000);
    // It is estimated that cooling does not enter the controller: there is no cooldownUntil, the cap is reduced by the current limit as usual, and the gates of workflow and subagent are still open as usual.
    const snapshot = governor.snapshot(KEY_A)!;
    expect(snapshot.cooldownUntil).toBeUndefined();
    expect(snapshot.cap).toBe(6);
    const workflowTicket = governor.tryAdmit("run-w", KEY_A);
    expect(workflowTicket).toBeDefined();
    const subagentTicket = subagents.tryAcquire!({ model: MODEL_A });
    expect(subagentTicket).toBeDefined();
    // Ports that queue admission do not implement retryCooldownMs: their retries wait for cooling in acquire, and do not wait again in backoff.
    expect(subagents.retryCooldownMs).toBeUndefined();
    outcome.completed(workflowTicket!);
    outcome.completed(subagentTicket!);
    clock.advance(3_000);
    expect(retryCooldown(governor)).toBe(5_000);
    clock.advance(5_000);
    expect(retryCooldown(governor)).toBe(0);
  });

  it("The estimated cooldown is used, whichever is later; when combined with Retry-After, the later of the two is used.", async () => {
    const { governor, observe, clock } = makeGovernor();
    const subagents = governor.sessionSubagents("parent");
    outcome.retryScheduled((await subagents.acquire({ model: MODEL_A }))!, "rate_limited", {
      delayMs: 40_000,
    });
    outcome.retryScheduled(await observe(), "rate_limited", { delayMs: 2_000 });
    expect(retryCooldown(governor)).toBe(40_000);
    // Other requests bring a 10-second Retry-After: expiring earlier than the estimated cooldown, without shortening it.
    outcome.throttled429(await observe(), 10_000);
    expect(retryCooldown(governor)).toBe(40_000);
    clock.advance(39_000);
    expect(retryCooldown(governor)).toBe(1_000);
  });

  it("Retry with Retry-After, non-rate_limited rate limit or non-rate limit will not count the estimated cooling; the estimated cooling is capped at 5 minutes", async () => {
    const { governor, observe } = makeGovernor();
    // With Retry-After: Use Retry-After (cooling of the controller), do not record delayMs separately.
    outcome.retryScheduled(await observe(), "rate_limited", {
      delayMs: 50_000,
      retryAfterMs: 5_000,
    });
    expect(retryCooldown(governor)).toBe(5_000);
    const { governor: other, observe: observeOther } = makeGovernor();
    outcome.retryScheduled(await observeOther(), "provider_overloaded", { delayMs: 30_000 });
    outcome.retryScheduled(await observeOther(), "timeout", { delayMs: 30_000 });
    outcome.retryScheduled(await observeOther(), "server_error", { delayMs: 30_000 });
    expect(retryCooldown(other)).toBe(0);
    outcome.retryScheduled(await observeOther(), "rate_limited", { delayMs: 60 * 60_000 });
    expect(retryCooldown(other)).toBe(5 * 60_000);
  });

  it("Followers such as cooling and adding jitter will not be pushed further to estimate the cooling: several main sessions follow each other, and the cooling will not be pushed further and further.", async () => {
    const { governor, admitNow, observe, clock } = makeGovernor();
    // A workflow request hits 1302 and does not include Retry-After. The backoff is 10 seconds.
    outcome.retryScheduled(admitNow("run-w"), "rate_limited", { delayMs: 10_000 });
    expect(retryCooldown(governor)).toBe(10_000);
    // The main sessions follow one after another: each waits for "remaining cooldown + full jitter" (20%, ≤5 seconds).
    for (let i = 0; i < 5; i++) {
      clock.advance(1_000);
      const remaining = retryCooldown(governor);
      const jittered = remaining + Math.min(remaining * 0.2, 5_000);
      outcome.retryScheduled(await observe(), "rate_limited", { delayMs: jittered });
    }
    // The expiration time remains unchanged: it is still 10 seconds after the first 1302 (5 seconds have passed).
    expect(retryCooldown(governor)).toBe(5_000);
    // Really later retreats (beyond "cooldown + jitter + 1 second") are recorded as usual.
    outcome.retryScheduled(admitNow("run-w"), "rate_limited", { delayMs: 40_000 });
    expect(retryCooldown(governor)).toBe(40_000);
  });

  it("Retry following the Retry-After cooldown does not additionally record the estimated cooldown.", async () => {
    const { governor, observe } = makeGovernor();
    outcome.throttled429(await observe(), 30_000);
    expect(retryCooldown(governor)).toBe(30_000);
    // The main agent himself did not take the lead this time 1302. He was waiting for the 30 seconds of cooling plus 5 seconds of jitter: this is not new evidence.
    outcome.retryScheduled(await observe(), "rate_limited", { delayMs: 35_000 });
    expect(retryCooldown(governor)).toBe(30_000);
  });

  it("It is estimated that cooling does not change the increase or decrease in cap: it is the same trajectory as the cap without it.", async () => {
    const trace = async (withDelay: boolean) => {
      const { governor, admitNow } = makeGovernor();
      const caps: number[] = [];
      for (let i = 0; i < 3; i++) {
        outcome.retryScheduled(
          admitNow(`run-${i}`),
          "rate_limited",
          withDelay ? { delayMs: 9_000 } : { delayMs: 0 },
        );
        caps.push(governor.snapshot(KEY_A)!.cap);
      }
      return caps;
    };
    expect(await trace(true)).toEqual(await trace(false));
  });
});
