// ============================================================
// Run-level seat gate: press this run's own concurrency upper bound to the **next model request**
// ============================================================
// docs/dynamic-workflow/concurrency.md "Retuning a live run". The scheduler is the first execution point, but it is only
// Look at the upper bound when dispatching, and an ask is a whole round of sub-agents, which can take several minutes at any time - for a run that already has eight questions flying.
// "Two at most", the scheduler alone has to wait for six ask to run before it can be seen. This gate is the second execution point: the subagent beyond the upper bound
// After running the request at hand, stop before the next turn step, and the session, transcription, and its position in the run will not be lost.
//
// Three disciplines:
//   1. **Pure**: No clock reading, no I/O, no subscription to anything. Both facts (who has the flying ask and who has the tool running) are determined by
//      The existing observation surface of the driver is fed in (startAsk/emit of workflow-driver.ts,
//      workflow-driver-tool-activity.ts (counting on the fly), the gate itself will no longer keep a second account.
//   2. **Zero shared state** with the scheduler, and the two never call each other. What makes them consistent is arithmetic: `activeAsks = working +
//      parked`——The parked subagent ask is still alive and is still counted in the upper bound of the scheduler. So as long as someone stops,
//      If `activeAsks ≥ limit`, the scheduler will not be able to dispatch new ask, and it will never be inserted in front of a parker.
//   3. **Upper bound ≥ 1 ⇒ Never deadlock**: The premise of stopping is that "the number of people working has exceeded the upper bound", so there is always someone working;
//      The last seat cannot be empty when the FIFO is not empty.
//
// Requests on the tool side never park (same as the document "Why a tool's own requests never park"): the subagent is already there
// For work, you are occupying your seat. If you let WebSearch rank it behind you, you will be queuing for yourself. There is only `{model}` on the admission call,
// It can't tell what the request is, so the gate reads the fact that the driver has remembered for this subagent - whether it has any tools running at the moment.

import type { ModelRequestAdmission } from "@pixcode/contracts";
import { refToString, type InstanceRef } from "@pixcode/dynamic-workflow";

/** The only sub-agent fact that the gate requires from the driver (implemented in workflow-driver-tool-activity.ts). */
export interface SeatGateSubagent {
  /** There are several tool calls running at this moment; > 0 means that this request is from the tool side and is allowed directly. */
  toolsInFlight(): number;
}

/** The two counts of the gate at the moment (observation surface: the assertion of `activeAsks = working + parked` reads it). */
export interface SeatGateStats {
  limit: number;
  working: number;
  parked: number;
}

export interface WorkflowRunSeatGate {
  /**
   * Change to the upper bounds. Immediately after raising it, press FIFO to release it until the new upper limit; lower it without recalling anyone - those who exceed it will finish running this time.
   * Request to park yourself on the next turn step.
   */
  setLimit(limit: number): void;
  /** An ask is dispatched to this subagent (at the same moment as driver.startAsk). */
  askStarted(key: string, instance: InstanceRef): void;
  /** The engine notes `node-settled` (the **only** end point of ask, see emit of workflow-driver.ts) for this instance. */
  askSettled(instance: InstanceRef): void;
  /**
   * Wrap the access port of a subagent into the one that "passes the seat first, then the manager". `inner` is the absence of this runtime
   * It is not restricted by the gate (there is no device for the manager port), and the gate is not created out of thin air - the two gates are either together,
   * Or not together.
   */
  wrap(
    key: string,
    subagent: SeatGateSubagent,
    inner: ModelRequestAdmission | undefined,
  ): ModelRequestAdmission | undefined;
  stats(): SeatGateStats;
}

/** A bit in the FIFO: its key, the two ports that unlock it, and the hand that removes the abort listener. */
interface ParkedSeat {
  key: string;
  grant: () => void;
  refuse: (reason: unknown) => void;
}

export function createWorkflowRunSeatGate(input: { limit: number }): WorkflowRunSeatGate {
  let limit = Math.max(1, Math.floor(input.limit));
  /** There are flying ask and **no** parked subagents. Move it out from here at the moment it stops, and add it back when it is released. */
  const working = new Set<string>();
  /** Sub-agents waiting for seats are on a first-come, first-served basis. */
  const parked: ParkedSeat[] = [];
  /** `refToString(instance)` → Subagent key: The end point of ask only carries the instance. If you cannot return to the subagent, there is no way to vacate the seat. */
  const instances = new Map<string, string>();

  const parkedIndexOf = (key: string): number => parked.findIndex((seat) => seat.key === key);

  /** If there are still vacancies, press FIFO to release. Release means "entering the working class" rather than "issuing a ticket" - the seat is the working quota. */
  const unpark = (): void => {
    while (working.size < limit && parked.length > 0) {
      const seat = parked.shift()!;
      working.add(seat.key);
      seat.grant();
    }
  };

  /** Whether this request should pass the seat: only the sub-agent who is "flying ask and has no tools in hand to run" is a turn step. */
  const needsSeat = (key: string, subagent: SeatGateSubagent): boolean =>
    working.has(key) && subagent.toolsInFlight() === 0;

  const acquireSeat = async (key: string, signal: AbortSignal | undefined): Promise<void> => {
    // Within the upper boundary: Passing in place without moving in any state. Runs that have not been suppressed by retune will always take this route - the fast path has not changed at all.
    if (working.size <= limit) return;
    if (signal?.aborted === true) throw signal.reason;
    working.delete(key);
    return await new Promise<void>((resolve, reject) => {
      const onAbort = (): void => {
        const index = parkedIndexOf(key);
        if (index >= 0) {
          parked.splice(index, 1);
          // **Return to working after leaving the queue**: "Not parked" in this gate has only one meaning, which is working. abort
          // It’s **this request**, not necessarily this ask—transient redrive, stream recovery, or any per-request signal on the driver side
          // They would all get here while ask is still alive. Leave it outside the two collections, and every turn request thereafter will be due to
          // `needsSeat` is false and no gate passes, and will never be counted as working: the upper bound will quietly float upward.
          //
          // Adding it back may cause working to temporarily exceed the upper bound, which is a legal transient (the same as the moment when the upper bound is lowered): Next
          // The person who requested the turn stops as usual and the count converges. When it is actually settled after abort, askSettled will
          // `working.delete` succeeds and calls unpark, but the `working.size < limit` guard of unpark blocks it.
          // "Vacate a seat it has never occupied" - when parking occurs, working ≥ limit, and adding it back is ≥ limit+1,
          // After deleting it, it is still ≥ limit, so none of them are released.
          working.add(key);
        }
        reject(signal?.reason);
      };
      const seat: ParkedSeat = {
        key,
        grant: () => {
          signal?.removeEventListener("abort", onAbort);
          resolve();
        },
        refuse: (reason) => {
          signal?.removeEventListener("abort", onAbort);
          reject(reason);
        },
      };
      parked.push(seat);
      signal?.addEventListener("abort", onAbort, { once: true });
    });
  };

  return {
    setLimit: (next) => {
      limit = Math.max(1, Math.floor(next));
      unpark();
    },

    askStarted: (key, instance) => {
      instances.set(refToString(instance), key);
      // A parked subagent cannot receive a new ask (its turn is stuck in acquire, and actor.current is still occupied by the engine).
      // But two sets accepting the same key at the same time will count it as two people - it's better to block here once.
      if (parkedIndexOf(key) >= 0) return;
      working.add(key);
    },

    askSettled: (instance) => {
      const ref = refToString(instance);
      const key = instances.get(ref);
      if (key === undefined) return;
      instances.delete(ref);
      const parkedIndex = parkedIndexOf(key);
      if (parkedIndex >= 0) {
        // Stopped ask ends: **No seat** (it doesn't have one), otherwise the seat will be counted twice.
        // It can only be that the engine cancels it voluntarily (the parked turn is stuck in acquire, and no turn ending can be reported), and that path
        // First call driver.cancelAsk (abort will reject the above wait) and then remember node-settled, so go here in the normal order.
        // It can no longer be found. When arriving in reverse order, reject the waiting list altogether to prevent an unasked ask from being released later.
        const [seat] = parked.splice(parkedIndex, 1);
        seat?.refuse(new Error("workflow ask settled while waiting for a concurrency seat"));
        return;
      }
      if (!working.delete(key)) return;
      unpark();
    },

    wrap: (key, subagent, inner) => {
      if (inner === undefined) return undefined;
      return {
        // Fast path: This request requires a seat, but the seat is full ⇒ Missed. The runner therefore issues `model_request_queued`,
        // The driver reports `askWaiting(slot)` - the one that is literally the same as the wait caused by the shared cap, no new vocabulary is needed.
        tryAcquire: (request) => {
          if (needsSeat(key, subagent) && working.size > limit) return undefined;
          return inner.tryAcquire?.(request);
        },
        // The order is load-based: first wait for the seat, and then pass the manager. In turn, a subagent that should be parked will be occupied first.
        // A ticket from the manager, and then sleeping on this side of the gate - that ticket is of no use to anyone.
        acquire: async (request) => {
          if (needsSeat(key, subagent)) await acquireSeat(key, request.signal);
          return await inner.acquire(request);
        },
      };
    },

    stats: () => ({ limit, working: working.size, parked: parked.length }),
  };
}
