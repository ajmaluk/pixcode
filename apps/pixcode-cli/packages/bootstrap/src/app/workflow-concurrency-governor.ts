// ============================================================
// Workflow concurrency manager (process level, bucketed by provider key, **per model request** admission)
// ============================================================
// All runs plus the main agent in a CLI process
// Share a provider quota, so the manager is **process level**: one bucket for each `${providerId}/${modelId}`,
// There is a pure AIMD state machine in the bucket (`ConcurrencyController`, @pixcode/dynamic-workflow) + one that rotates according to run
// Admission queue.
//
// The gate granularity is **each attempt of the model request**: runner `acquire` before each attempt, `release` after the attempt,
// Slots are not held during backoff sleep. The ticket is the status event sink of the attempt: the runner puts the
// The `ModelNetworkStatus` event is also delivered to the ticket, and the manager reads the results from the ticket. This plan
// **Do not** use adapter-level `addStatusSink` - the same event cannot be fed through both the ticket and the adapter sink.
//
// This is the **only** place in the manager where clocks and timers are touched: the controller only accepts `now`; when the cooldown expires, the waiter must be awakened.
// So a setTimeout (injectable, unref) is needed.

import { resolveWorkflowModelFailurePolicy, retryWaitJitterSpreadMs } from "@pixcode/adapters/model";
import {
  ModelErrorCode,
  type ModelNetworkStatusEvent,
  type ModelRequestAdmission,
  type ModelRequestAdmissionTicket,
  type ModelRequestFailedStatusEvent,
  type ModelRequestTarget,
} from "@pixcode/contracts";
import {
  ConcurrencyController,
  type ConcurrencyChange,
  type ConcurrencyControllerSnapshot,
  type ConcurrencyThrottleReason,
} from "@pixcode/dynamic-workflow";
import {
  resolveWorkflowDefaultConcurrency,
  WORKFLOW_CONCURRENCY_AUTO_GROWTH_FACTOR,
} from "./workflow-default-concurrency.js";

/** provider key: The most specific quota key. */
export function workflowConcurrencyKey(model: ModelRequestTarget): string {
  return `${String(model.providerId)}/${String(model.modelId)}`;
}

/**
 * The narrow port seen by the driver (not the entire manager).
 *
 * - `tryAdmit`: synchronization fast path - the gate is open** and no one is queuing** to give the ticket; otherwise undefined, the caller will go again
 *   `admit` and report "waiting for slot". It is fair not to take the fast path when there are waiters: otherwise a request-intensive run would
 *   The fast path crosses the queue of other runs.
 * - `admit`: queue (rotate between runs) until `inFlight < cap` and not cool down in Retry-After; `signal` is abort that is
 *   Dequeue and reject (reject reason is `signal.reason`).
 * - `subscribe`: Cap changes on any key touched by this run. Fanout only occurs if there are in-flight or queued requests on the key at the moment.
 *   run (decision 8).
 * - `setRunBound` / `clearRunBound`: This run’s own concurrency upper bound (registered at launch, overwritten by each retune, launch
 *   Cleared during settlement). This is what it lifts run **used** key The upper limit of growth:`max(2D, These run The maximum upper bound of)`
 *   (docs/dynamic-workflow/concurrency.md "The governor") - The user adjusts a run to 40, and the bucket cap is
 *   Climb to 40, otherwise more than half of the 40 sub-agents will be parked in "waiting slots".
 */
export interface WorkflowConcurrencyPort {
  tryAdmit(runId: string, key: string): ModelRequestAdmissionTicket | undefined;
  admit(runId: string, key: string, signal: AbortSignal): Promise<ModelRequestAdmissionTicket>;
  subscribe(runId: string, listener: (change: ConcurrencyChange) => void): () => void;
  setRunBound(runId: string, bound: number): void;
  clearRunBound(runId: string): void;
}

interface WorkflowConcurrencyGovernor extends WorkflowConcurrencyPort {
  /**
   * Admission used by the main agent: acquire immediately - no queuing, no cooling - but **counted into inFlight**
   * And feed the signal (its request provider is also visible). The master agent's turn is never blocked by workflow traffic.
   * Only it implements `retryCooldownMs`: the first request is sent immediately as usual, and the runner waits until max (local backoff, remaining cooldown) when retrying.
   */
  observer(): ModelRequestAdmission;
  /**
   * The main agent subagent (`Agent` tool, taskType `subagent_child`) uses admission: the same as workflow run
   * Queue, watch cooldown, feed signals. All subagents of a parent session share **one** queue (run identity
   * `\0subagents:<parentSessionId>`), only occupies one share in the rotation; `runs` that do not register the upper bound, do not subscribe, and do not enter the bucket,
   * No state is left after the session ends (docs/dynamic-workflow/concurrency.md "Where the port is bound").
   */
  sessionSubagents(parentSessionId: string): ModelRequestAdmission;
  /** The controller reads only the snapshot; it is undefined when there is no bucket with this key. */
  snapshot(key: string): ConcurrencyControllerSnapshot | undefined;
}

interface WorkflowConcurrencyGovernorOptions {
  /**Default concurrency D: the initial value when the bucket is created and the point of idle reset; automatically increases to `2 × D`. Counted once when the process starts. */
  defaultConcurrency: number;
  /** Clock (injectable). */
  now?: () => number;
  /** Timer (can be injected): Wake up the waiter when the cooling expires. Returns the cancellation function. */
  schedule?: (callback: () => void, delayMs: number) => () => void;
}

/** Current limiting class retry reason → controller's throttled signal. */
const THROTTLE_REASONS: ReadonlySet<string> = new Set<ConcurrencyThrottleReason>([
  "rate_limited",
  "provider_overloaded",
  "offpeak_queued",
]);
/** Not the provider's failed retry Reason: neither cap reduction nor streak - only the attempt terminates. */
const NON_FAILURE_RETRY_REASONS: ReadonlySet<string> = new Set([
  "reasoning_signature_repair",
  "auth_refresh",
]);

interface Waiter {
  runId: string;
  resolve: (ticket: ModelRequestAdmissionTicket) => void;
  reject: (reason: unknown) => void;
  signal: AbortSignal;
  onAbort: () => void;
}

interface Bucket {
  readonly key: string;
  readonly controller: ConcurrencyController;
  /** The number of requests for each run that are in flight (admitted but not settled) (basis for fanout: only runs with in-flight or queued requests will receive cap changes). */
  readonly inFlightByRun: Map<string, number>;
  /** Waiters are divided into queues according to runs (rotation between runs, large fan-out cannot starve to death of subsequent small runs). */
  readonly queues: Map<string, Waiter[]>;
  /** Rotation cursor: The last released run, start searching after it next time. */
  lastGrantedRun?: string;
  /**
   * Runs that have requested admission on this key (except observer and subagent pools). The upper limit of growth only depends on the upper bound of their registration: one runs before the other
   * Big runs on the model should not raise this key. run is removed when the upper bound is cleared.
   */
  readonly runs: Set<string>;
  cancelCooldownWake?: () => void;
  /**
   * Estimated cooling: `rate_limited` When retrying **without** Retry-After, estimate the backoff (`delayMs`) calculated by the request provider
   * How long does it take to refuse, whichever is later will be chosen. **Only for the retry waiting reference of the main agent (observer)** (`retryCooldownMs`), without entering the controller:
   * It is not read by the gate, the cooling wake-up of queuers, or the increase or decrease of cap. The admission behavior of subagent and workflow remains unchanged.
   *
   * Why you need it: The Retry-After of 1302 online is sometimes absent (2026-11 is inferred based on the retry interval seen by the server: most of glm-5.3's
   * Most glm-5.3-flash does not have it). When it does not have it, the `cooldownUntil` of the controller is never set, and the main agent's retry can only see its own local backoff.
   */
  estimatedCooldownUntil?: number;
}

/** The run identity of the observer (master agent): no queuing, no subscription, only appears in fan-out filtering as "not any run". */
const OBSERVER_RUN_ID = "\0observer";
/** The run identity prefix of the main agent subagent pool; starting with `\0`, it will not collide with any workflow run id. */
const SESSION_SUBAGENTS_RUN_PREFIX = "\0subagents:";
/**
 * The upper limit of the estimated cooling: the same value as the upper limit of the runner's acceptance of Retry-After (`MAX_REASONABLE_RETRY_AFTER_MS`), when the runner superimposes the cooling
 * Also capped again.
 */
const MAX_ESTIMATED_COOLDOWN_MS = 5 * 60_000;
/**
 * The time margin given when identifying a "follower": the runner reads and cools down to retry_scheduled and delivers to the ticket through the log and status sink.
 * It is actually only a few milliseconds; leaving 1 second is enough, but it is far smaller than any real backoff increment.
 */
const ESTIMATE_FOLLOWER_SLACK_MS = 1_000;
/** Placeholder when the runner is not given a signal: never abort (the user cancels the request for his own signal). */
const NEVER_ABORTED: AbortSignal = new AbortController().signal;

const defaultSchedule = (callback: () => void, delayMs: number): (() => void) => {
  const timer = setTimeout(callback, delayMs);
  // Don't let a cooldown timer lock the process: it shouldn't have voting rights when the run ends and the process wants to exit.
  if (typeof timer === "object" && timer !== null && "unref" in timer) timer.unref();
  return () => clearTimeout(timer);
};

export function createWorkflowConcurrencyGovernor(
  options: WorkflowConcurrencyGovernorOptions,
): WorkflowConcurrencyGovernor {
  const now = options.now ?? Date.now;
  const schedule = options.schedule ?? defaultSchedule;
  const buckets = new Map<string, Bucket>();
  /** Run-level subscription (not by key): Filter by the engaged set of the bucket during fanout. */
  const listeners = new Map<string, Set<(change: ConcurrencyChange) => void>>();
  const baseGrowthLimit = WORKFLOW_CONCURRENCY_AUTO_GROWTH_FACTOR * options.defaultConcurrency;
  /** Own upper bound registered in fly run (setRunBound / clearRunBound). */
  const runBounds = new Map<string, number>();

  const bucketFor = (key: string): Bucket => {
    let bucket = buckets.get(key);
    if (bucket === undefined) {
      // Lazy bucket creation, initial value = default concurrency; thereafter the run will come and go without resetting it (only idle for 5 minutes, decision 19/20).
      bucket = {
        key,
        controller: new ConcurrencyController(key, options.defaultConcurrency, baseGrowthLimit),
        inFlightByRun: new Map(),
        queues: new Map(),
        runs: new Set(),
      };
      buckets.set(key, bucket);
    }
    return bucket;
  };

  const waiterCount = (bucket: Bucket): number => {
    let total = 0;
    for (const queue of bucket.queues.values()) total += queue.length;
    return total;
  };

  /**
   * Fan-out: only give runs that have in-flight or queued requests on the key at the moment (decision 8); `alsoTo` adds an additional batch of recipients (caused by the upper bound)
   * Changes are made to the run registered on this key, see refreshGrowthLimit).
   */
  const fanOut = (
    bucket: Bucket,
    changes: ConcurrencyChange[],
    alsoTo?: ReadonlySet<string>,
  ): void => {
    if (changes.length === 0) return;
    for (const [runId, set] of listeners) {
      const engaged =
        (bucket.inFlightByRun.get(runId) ?? 0) > 0 ||
        (bucket.queues.get(runId)?.length ?? 0) > 0 ||
        alsoTo?.has(runId) === true;
      if (!engaged) continue;
      for (const change of changes) {
        for (const listener of set) listener(change);
      }
    }
  };

  /**
   * Recalculate the growth limit of a bucket:`max(2D, used it run The largest upper bound registered in)`, and at the same moment try**Take off**to that
   * Maximum upper bound (docs/dynamic-workflow/concurrency.md "Seeding"): The user adjusts run to 32, and the cap is
   * 32, instead of successfully climbing a level every four times. When the pressure is below the cap, the controller lowers the cap on the spot (`limit_lowered`); the jump starts at five minutes
   * If the content is rejected, it will be rejected by the controller (`seeded` will not be sent), and the cap will crawl as usual.
   *
   * The cause of these two changes is the upper bound of a certain run, not a certain request. Therefore, in addition to the engaged run at this moment, the fan-out has to reach
   * At the moment when each run registered on this key is retune, the run that is turned up is likely not to have a single request flying.
   */
  const refreshGrowthLimit = (bucket: Bucket): void => {
    let largestBound: number | undefined;
    for (const runId of bucket.runs) {
      const bound = runBounds.get(runId);
      if (bound !== undefined && (largestBound === undefined || bound > largestBound)) {
        largestBound = bound;
      }
    }
    const limit = Math.max(baseGrowthLimit, largestBound ?? 0);
    const changes =
      limit === bucket.controller.snapshot().growthLimit
        ? []
        : bucket.controller.setGrowthLimit(now(), limit);
    if (largestBound !== undefined) changes.push(...bucket.controller.seed(now(), largestBound));
    fanOut(bucket, changes, bucket.runs);
  };

  /** The first time a run requests admission on this key: record it, and the upper bound it has registered will be counted in this bucket from now on. */
  const noteRunUsed = (bucket: Bucket, runId: string): void => {
    if (bucket.runs.has(runId)) return;
    bucket.runs.add(runId);
    if (runBounds.has(runId)) refreshGrowthLimit(bucket);
  };

  const bumpInFlight = (bucket: Bucket, runId: string, delta: number): void => {
    const next = (bucket.inFlightByRun.get(runId) ?? 0) + delta;
    if (next <= 0) bucket.inFlightByRun.delete(runId);
    else bucket.inFlightByRun.set(runId, next);
  };

  /**
   * Remember the estimated cooldown of a throttling without Retry-After (see `Bucket.estimatedCooldownUntil`); capped at 5 minutes.
   *
   * Ignore the "followers": there is already a cooldown on the barrel, and this wait falls within the "already cooldown + jitter level". That's when the main agent presses the cooling button and then adds it later.
   * Jittery retry (runner-retry.ts `retryDelayWithAdmissionCooldown`), its `delayMs` is not new throttling evidence.
   * Note that the cooldown will be pushed back by a jitter every time it is followed. Several main sessions following each other can push the cooldown further and further. The price is: a real retreat
   * It happens to be less than "jitter + 1 second" later than the existing cooldown, so it won't be recorded, so wait for this little bit at most.
   */
  const noteEstimatedCooldown = (bucket: Bucket, delayMs: number): void => {
    if (!Number.isFinite(delayMs) || delayMs <= 0) return;
    const at = now();
    const until = at + Math.min(delayMs, MAX_ESTIMATED_COOLDOWN_MS);
    const existing = Math.max(
      bucket.controller.snapshot().cooldownUntil ?? 0,
      bucket.estimatedCooldownUntil ?? 0,
    );
    if (
      existing > at &&
      until <= existing + retryWaitJitterSpreadMs(delayMs) + ESTIMATE_FOLLOWER_SLACK_MS
    ) {
      return;
    }
    bucket.estimatedCooldownUntil = Math.max(bucket.estimatedCooldownUntil ?? 0, until);
  };

  /**
   * How long the master agent will wait before retrying: The controller's Retry-After cooling and estimated cooling, whichever is later, minus now, ≤ 0, which is 0. Read-only: no bucket creation,
   * No idle reset, no fan-out.
   */
  const retryCooldownMs = (key: string): number => {
    const bucket = buckets.get(key);
    if (bucket === undefined) return 0;
    const until = Math.max(
      bucket.controller.snapshot().cooldownUntil ?? 0,
      bucket.estimatedCooldownUntil ?? 0,
    );
    return Math.max(0, until - now());
  };

  /**
   * The ticket:event mapping remains consistent for an admission attempt. Settled after any final mapping (idempotent); `release()`
   * If the final event is not seen, it will be processed as `ended`. Post-settlement publish/release is always inert - runner is on very few paths
   * (Backup event after the attempt has ended) may still be delivered.
   */
  const mintTicket = (bucket: Bucket, runId: string, epoch: number): ModelRequestAdmissionTicket => {
    let settled = false;
    const settle = (signal: (at: number) => ConcurrencyChange[]): void => {
      if (settled) return;
      settled = true;
      const changes = signal(now());
      // First fan out and then reduce on the fly: the request that produced this change is for this run, and it is still considered engaged at this moment - otherwise the only one for a run
      // If it is flying and requests to be knocked out in half, it will be missed to itself because it is "no longer flying".
      fanOut(bucket, changes);
      bumpInFlight(bucket, runId, -1);
      // Settlement releases a slot (or changes the cap), and those in line may be released.
      drain(bucket);
    };
    return {
      publish(event: ModelNetworkStatusEvent) {
        if (settled) return;
        switch (event.type) {
          case "model_request_started":
            // InFlight is already accounted for at admission, no new information here.
            return;
          case "model_request_completed":
            settle((at) => bucket.controller.succeeded(at, epoch));
            return;
          case "model_retry_scheduled": {
            const reason: string = event.reason;
            if (NON_FAILURE_RETRY_REASONS.has(reason)) {
              settle((at) => bucket.controller.ended(at));
              return;
            }
            if (THROTTLE_REASONS.has(reason)) {
              if (reason === "rate_limited" && event.retryAfterMs === undefined) {
                noteEstimatedCooldown(bucket, event.delayMs);
              }
              settle((at) =>
                bucket.controller.throttled(
                  at,
                  epoch,
                  reason as ConcurrencyThrottleReason,
                  event.retryAfterMs,
                ),
              );
              return;
            }
            settle((at) => bucket.controller.failedTransient(at));
            return;
          }
          case "model_request_failed":
            // The failed retryable:true is followed by a retry_scheduled - that one is the signal.
            if (event.retryable) return;
            // The Stop set (quota, authentication...) is not a concurrent signal, it only terminates the attempt. Once the quota is 429, take the following current-limiting branch:
            // The Retry-After in 1308 refers to the end of the quota window (which can last for several hours). The cooling freezes the entire bucket, and the run can survive longer than the stopped run.
            // It still takes a long time; after the user resets the card to restore the quota, the sub-agents are all stuck on the gate and no request is sent. The main agent (observer
            // Do not watch the cooling) but continue to work as usual, change the model (change the barrel) before continuing. When to try again is decided by the user, and the driver reads the same policy table.
            if (isWorkflowStopFailure(event)) {
              settle((at) => bucket.controller.ended(at));
              return;
            }
            // Non-retryable current limit:
            // The main dialogue/tool ​​side collision with 3008, such as 429, which is terminated by the classifier, is still a concurrent signal in the literal sense——
            // Only when the "chain ends" will the cap never be lowered due to it.
            if (event.reason === "rate_limited") {
              settle((at) =>
                bucket.controller.throttled(at, epoch, "rate_limited", event.retryAfterMs),
              );
              return;
            }
            settle((at) => bucket.controller.ended(at));
            return;
          default:
            return;
        }
      },
      release() {
        settle((at) => bucket.controller.ended(at));
      },
    };
  };

  /** Release a request: `observe` comes first (admission is also a "signal"), and then `admitted` takes the epoch. */
  const grant = (bucket: Bucket, runId: string): ModelRequestAdmissionTicket => {
    fanOut(bucket, bucket.controller.observe(now()));
    const epoch = bucket.controller.admitted(now());
    bumpInFlight(bucket, runId, 1);
    bucket.lastGrantedRun = runId;
    return mintTicket(bucket, runId, epoch);
  };

  /** Pick the next run with a waiting person according to the rotation. */
  const nextRunWithWaiters = (bucket: Bucket): string | undefined => {
    const runs = [...bucket.queues.keys()].filter((runId) => (bucket.queues.get(runId)?.length ?? 0) > 0);
    if (runs.length === 0) return undefined;
    const last = bucket.lastGrantedRun;
    const lastIndex = last === undefined ? -1 : runs.indexOf(last);
    return runs[(lastIndex + 1) % runs.length];
  };

  const armCooldownWake = (bucket: Bucket): void => {
    bucket.cancelCooldownWake?.();
    bucket.cancelCooldownWake = undefined;
    if (waiterCount(bucket) === 0) return;
    const until = bucket.controller.snapshot().cooldownUntil;
    if (until === undefined) return;
    const delay = Math.max(0, until - now());
    bucket.cancelCooldownWake = schedule(() => {
      bucket.cancelCooldownWake = undefined;
      drain(bucket);
    }, delay);
  };

  /** Release as many waiters as possible (gate: inFlight < cap and not on cooling), feed waiters, and set cooling alarms if necessary. */
  const drain = (bucket: Bucket): void => {
    fanOut(bucket, bucket.controller.observe(now()));
    for (;;) {
      fanOut(bucket, bucket.controller.waiters(now(), waiterCount(bucket)));
      if (!bucket.controller.canAdmit(now())) break;
      const runId = nextRunWithWaiters(bucket);
      if (runId === undefined) break;
      const queue = bucket.queues.get(runId)!;
      const waiter = queue.shift()!;
      if (queue.length === 0) bucket.queues.delete(runId);
      waiter.signal.removeEventListener("abort", waiter.onAbort);
      waiter.resolve(grant(bucket, runId));
    }
    fanOut(bucket, bucket.controller.waiters(now(), waiterCount(bucket)));
    armCooldownWake(bucket);
  };

  /** The ontology of the fast path; when `trackRun` is false (subagent pool), `runs` does not record runs into the bucket. */
  const tryAdmitIn = (
    bucket: Bucket,
    runId: string,
    trackRun: boolean,
  ): ModelRequestAdmissionTicket | undefined => {
    if (trackRun) noteRunUsed(bucket, runId);
    fanOut(bucket, bucket.controller.observe(now()));
    if (waiterCount(bucket) > 0 || !bucket.controller.canAdmit(now())) return undefined;
    return grant(bucket, runId);
  };

  /** Queued entity; `trackRun` same as above. */
  const admitIn = (
    bucket: Bucket,
    runId: string,
    signal: AbortSignal,
    trackRun: boolean,
  ): Promise<ModelRequestAdmissionTicket> => {
    if (signal.aborted) return Promise.reject(abortedError(signal));
    if (trackRun) noteRunUsed(bucket, runId);
    return new Promise<ModelRequestAdmissionTicket>((resolve, reject) => {
      const waiter: Waiter = { runId, resolve, reject, signal, onAbort: () => {} };
      waiter.onAbort = () => {
        const queue = bucket.queues.get(runId);
        if (queue !== undefined) {
          const index = queue.indexOf(waiter);
          if (index >= 0) queue.splice(index, 1);
          if (queue.length === 0) bucket.queues.delete(runId);
        }
        reject(abortedError(signal));
        fanOut(bucket, bucket.controller.waiters(now(), waiterCount(bucket)));
        armCooldownWake(bucket);
      };
      signal.addEventListener("abort", waiter.onAbort, { once: true });
      const queue = bucket.queues.get(runId) ?? [];
      queue.push(waiter);
      bucket.queues.set(runId, queue);
      drain(bucket);
    });
  };

  const tryAdmit: WorkflowConcurrencyPort["tryAdmit"] = (runId, key) =>
    tryAdmitIn(bucketFor(key), runId, true);

  const admit: WorkflowConcurrencyPort["admit"] = (runId, key, signal) =>
    admitIn(bucketFor(key), runId, signal, true);

  const subscribe: WorkflowConcurrencyPort["subscribe"] = (runId, listener) => {
    const set = listeners.get(runId) ?? new Set();
    set.add(listener);
    listeners.set(runId, set);
    return () => {
      set.delete(listener);
      if (set.size === 0) listeners.delete(runId);
    };
  };

  const setRunBound: WorkflowConcurrencyPort["setRunBound"] = (runId, bound) => {
    runBounds.set(runId, bound);
    for (const bucket of buckets.values()) {
      if (bucket.runs.has(runId)) refreshGrowthLimit(bucket);
    }
  };

  const clearRunBound: WorkflowConcurrencyPort["clearRunBound"] = (runId) => {
    runBounds.delete(runId);
    for (const bucket of buckets.values()) {
      if (bucket.runs.delete(runId)) refreshGrowthLimit(bucket);
    }
  };

  // The first request is not queued or cooled down (decision 37/47): the user's own conversations are never queued behind the workflow; observe is in the grant.
  // The fast path always hits, so the runner will never queue/admit requests from the master agent (Decision 44).
  // Reference cooling when retrying: runner reads `retryCooldownMs` in the backoff, and waits to get max (local backoff, remaining cooldown) - retry during the cooling period
  // It will almost certainly still be 1302, which will only waste the number of retries (docs/dynamic-workflow/concurrency.md "Where the port is bound").
  const observerAdmission: ModelRequestAdmission = {
    tryAcquire: ({ model }) => grant(bucketFor(workflowConcurrencyKey(model)), OBSERVER_RUN_ID),
    acquire: ({ model }) =>
      Promise.resolve(grant(bucketFor(workflowConcurrencyKey(model)), OBSERVER_RUN_ID)),
    retryCooldownMs: ({ model }) => retryCooldownMs(workflowConcurrencyKey(model)),
  };

  // Reason for repair: Subagent has inherited the parent's observer. When ten Agent calls are made in parallel in one round, the ten channels are neither queued nor viewed.
  // Retry-After requests, each retreats and retries - the largest source of online 1302 (2026-10-20 sampling accounted for 46%), and also
  // The workflow is rejected together with the user's own turn. Subagent is delegated work, similar to workflow subagent.
  // So it goes through the same gate; the user's own turn is still an observer.
  const sessionSubagents = (parentSessionId: string): ModelRequestAdmission => {
    const runId = `${SESSION_SUBAGENTS_RUN_PREFIX}${parentSessionId}`;
    return {
      tryAcquire: ({ model }) => tryAdmitIn(bucketFor(workflowConcurrencyKey(model)), runId, false),
      acquire: ({ model, signal }) =>
        admitIn(bucketFor(workflowConcurrencyKey(model)), runId, signal ?? NEVER_ABORTED, false),
    };
  };

  return {
    tryAdmit,
    admit,
    subscribe,
    setRunBound,
    clearRunBound,
    observer: () => observerAdmission,
    sessionSubagents,
    snapshot(key) {
      return buckets.get(key)?.controller.snapshot();
    },
  };
}

/**
 * Whether the non-retryable failure falls in the Stop set of the workflow policy table (docs/dynamic-workflow/concurrency.md
 * "Retry budget and the model-error policy"). The runner and the driver read the same function, and the three layers of the Stop set
 * The judgment will not be forked; when `errorCode` is missing, the general request fails to read, and the quota judgment only looks at the business code.
 */
function isWorkflowStopFailure(event: ModelRequestFailedStatusEvent): boolean {
  return (
    resolveWorkflowModelFailurePolicy(
      {
        code: event.errorCode ?? ModelErrorCode.ModelRequestFailed,
        reason: event.reason,
        retryable: event.retryable,
      },
      event.providerErrorCode,
    ).decision === "stop"
  );
}

function abortedError(signal: AbortSignal): Error {
  const reason = signal.reason;
  if (reason instanceof Error) return reason;
  return new Error("workflow request admission aborted");
}

let processGovernor: WorkflowConcurrencyGovernor | undefined;

/**
 * Process-level singleton (Decision 5): Default concurrency is counted once when first accessed; thereafter the main runtime of each app (session) hangs it
 * observer, run service gives the same port to the driver.
 */
export function getWorkflowConcurrencyGovernor(): WorkflowConcurrencyGovernor {
  processGovernor ??= createWorkflowConcurrencyGovernor({
    defaultConcurrency: resolveWorkflowDefaultConcurrency(),
  });
  return processGovernor;
}
