/**
 * Run-level seat gate (docs/dynamic-workflow/concurrency.md "Retuning a live run"):
 *   - After pushing down, the working subagent stops at the next turn step (tryAcquire misses → runner sends
 *     queued → driver reports waiting(slot)), acquire waits for the seat first, and then passes the manager;
 *   - Ask settlement or upper bound raising is released according to FIFO; abort is dequeued and rejected with signal.reason;
 *   - Object-side requests never stop (distinguished by the number of flying objects in the subagent at the moment);
 *   - `activeAsks = working + parked`; upper bound 1 does not cause deadlock;
 *   - A run that has never been suppressed is pure pass-through: tryAcquire hits one at a time, and the manager port is called the same number of times as without the gate.
 * Pure unit: no driver is built, no engine is run, and only two facts are fed to the gate.
 */

import { describe, expect, it } from "vitest";
import type {
  ModelRequestAdmission,
  ModelRequestAdmissionTicket,
  ModelRequestTarget,
} from "@pixcode/contracts";
import type { InstanceRef } from "@pixcode/dynamic-workflow";
import {
  createWorkflowRunSeatGate,
  type SeatGateSubagent,
  type WorkflowRunSeatGate,
} from "../src/app/workflow-seat-gate.js";

const MODEL = { providerId: "prov", modelId: "alpha" } as ModelRequestTarget;

/** Stand-in for the manager port: just count the number of calls and always issue a ticket. */
function fakeGovernor(): {
  admission: ModelRequestAdmission;
  tryAcquireCalls: number;
  acquireCalls: number;
} {
  const ticket = { release: () => {} } as unknown as ModelRequestAdmissionTicket;
  const state = {
    tryAcquireCalls: 0,
    acquireCalls: 0,
    admission: {
      tryAcquire: () => {
        state.tryAcquireCalls++;
        return ticket;
      },
      acquire: async () => {
        state.acquireCalls++;
        return ticket;
      },
    } satisfies ModelRequestAdmission,
  };
  return state;
}

/** A stand-in for a subagent: the on-the-fly tool number can be manually toggled (0 = its next request is a turn step). */
function fakeSubagent(toolsInFlight = 0): SeatGateSubagent & { tools: number } {
  const subagent = {
    tools: toolsInFlight,
    toolsInFlight: () => subagent.tools,
  };
  return subagent;
}

const instanceOf = (ordinal: number): InstanceRef => ({ siteId: "ask#1", ordinal });

/** Release is to release a promise: let its then chain run out (acquire itself is also async, more than one hop). */
const flush = async (): Promise<void> => {
  await new Promise<void>((resolve) => setImmediate(resolve));
};

/** Register n sub-agents as "working" and include an access port for each. */
function seatWorkers(gate: WorkflowRunSeatGate, count: number) {
  return Array.from({ length: count }, (_unused, index) => {
    const key = `actor#1@${index + 1}`;
    const instance = instanceOf(index + 1);
    const governor = fakeGovernor();
    const subagent = fakeSubagent();
    gate.askStarted(key, instance);
    return {
      key,
      instance,
      governor,
      subagent,
      admission: gate.wrap(key, subagent, governor.admission)!,
    };
  });
}

describe("workflow seat gate", () => {
  it("A run that has never been suppressed is pure passthrough: tryAcquire hits one after another, and the manager receives each call as usual", async () => {
    const gate = createWorkflowRunSeatGate({ limit: 4 });
    const workers = seatWorkers(gate, 4);
    for (const worker of workers) {
      expect(worker.admission.tryAcquire?.({ model: MODEL })).toBeDefined();
      await worker.admission.acquire({ model: MODEL });
    }
    expect(gate.stats()).toEqual({ limit: 4, working: 4, parked: 0 });
    for (const worker of workers) {
      expect(worker.governor.tryAcquireCalls).toBe(1);
      expect(worker.governor.acquireCalls).toBe(1);
    }
  });

  it("When there is no manager port, the gate will not be created out of thin air (the two gates are either present at the same time or not at the same time)", () => {
    const gate = createWorkflowRunSeatGate({ limit: 2 });
    expect(gate.wrap("actor#1@1", fakeSubagent(), undefined)).toBeUndefined();
  });

  it("Push down 4→1: three are parked on the next turn step, one is always running, activeAsks = working + parked", async () => {
    const gate = createWorkflowRunSeatGate({ limit: 4 });
    const workers = seatWorkers(gate, 4);
    gate.setLimit(1);

    for (const worker of workers) {
      // The fast path miss is the condition for the runner to issue `model_request_queued` → the driver reports waiting(slot).
      if (gate.stats().working > 1) {
        expect(worker.admission.tryAcquire?.({ model: MODEL })).toBeUndefined();
        void worker.admission.acquire({ model: MODEL });
      } else {
        expect(worker.admission.tryAcquire?.({ model: MODEL })).toBeDefined();
      }
    }

    expect(gate.stats()).toEqual({ limit: 1, working: 1, parked: 3 });
    // Each resident has not yet touched the manager: the seat is in front, the manager is behind.
    expect(workers.slice(0, 3).every((worker) => worker.governor.acquireCalls === 0)).toBe(true);
  });

  it("Upper bound 1, 5 are working: exactly 4 are parked, and one is always running (no deadlock in any upper bound)", () => {
    const gate = createWorkflowRunSeatGate({ limit: 5 });
    const workers = seatWorkers(gate, 5);
    gate.setLimit(1);
    const missed: string[] = [];
    for (const worker of workers) {
      if (worker.admission.tryAcquire?.({ model: MODEL }) === undefined) {
        missed.push(worker.key);
        void worker.admission.acquire({ model: MODEL });
      }
    }
    expect(missed).toEqual(workers.slice(0, 4).map((worker) => worker.key));
    expect(gate.stats()).toEqual({ limit: 1, working: 1, parked: 4 });
  });

  it("ask Settlement releases the head of the team according to FIFO, and only one person is released", async () => {
    const gate = createWorkflowRunSeatGate({ limit: 3 });
    const workers = seatWorkers(gate, 3);
    gate.setLimit(1);
    const granted: string[] = [];
    for (const worker of workers.slice(0, 2)) {
      void worker.admission.acquire({ model: MODEL }).then(() => granted.push(worker.key));
    }
    expect(gate.stats()).toEqual({ limit: 1, working: 1, parked: 2 });

    gate.askSettled(workers[2]!.instance);
    await flush();
    expect(granted).toEqual([workers[0]!.key]);
    expect(gate.stats()).toEqual({ limit: 1, working: 1, parked: 1 });

    gate.askSettled(workers[0]!.instance);
    await flush();
    expect(granted).toEqual([workers[0]!.key, workers[1]!.key]);
    expect(gate.stats()).toEqual({ limit: 1, working: 1, parked: 0 });
  });

  it("Raise the upper limit and press FIFO to release until the new upper limit; raise one batch each time", async () => {
    const gate = createWorkflowRunSeatGate({ limit: 4 });
    const workers = seatWorkers(gate, 4);
    gate.setLimit(1);
    const granted: string[] = [];
    for (const worker of workers.slice(0, 3)) {
      void worker.admission.acquire({ model: MODEL }).then(() => granted.push(worker.key));
    }
    expect(gate.stats()).toEqual({ limit: 1, working: 1, parked: 3 });

    gate.setLimit(2);
    await flush();
    expect(granted).toEqual([workers[0]!.key]);

    gate.setLimit(4);
    await flush();
    expect(granted).toEqual([workers[0]!.key, workers[1]!.key, workers[2]!.key]);
    expect(gate.stats()).toEqual({ limit: 4, working: 4, parked: 0 });
  });

  it("During parking, abort: dequeue, reject with signal.reason, and return to working (not parked, that is, working)", async () => {
    const gate = createWorkflowRunSeatGate({ limit: 3 });
    const workers = seatWorkers(gate, 3);
    gate.setLimit(1);
    const controller = new AbortController();
    const reason = new Error("workflow ask cancelled");
    const aborted = workers[0]!.admission.acquire({ model: MODEL, signal: controller.signal });
    void workers[1]!.admission.acquire({ model: MODEL });
    expect(gate.stats()).toEqual({ limit: 1, working: 1, parked: 2 });

    controller.abort(reason);
    await expect(aborted).rejects.toBe(reason);
    // Return to working: exceeding the upper limit is a legal transient, and the next person who makes a turn request will stop as usual.
    expect(gate.stats()).toEqual({ limit: 1, working: 2, parked: 1 });
  });

  // Abort is **this request**, not necessarily this ask (this will be the case for the driver's transient redrive and stream recovery). ask is still alive,
  // Every subsequent turn step it must pass through the seat as usual - otherwise this position will no longer be counted, and the upper bound will quietly float upward.
  it("Only the request is abort and ask is still alive: the next turn step is still subject to the gate and is counted.", async () => {
    const gate = createWorkflowRunSeatGate({ limit: 3 });
    const workers = seatWorkers(gate, 3);
    gate.setLimit(1);
    const controller = new AbortController();
    const aborted = workers[0]!.admission.acquire({ model: MODEL, signal: controller.signal });
    void workers[1]!.admission.acquire({ model: MODEL });
    controller.abort(new Error("request aborted"));
    await expect(aborted).rejects.toThrow();
    expect(gate.stats()).toEqual({ limit: 1, working: 2, parked: 1 });

    // Next turn request for the same subagent: fast path miss, subsequent stall, count converges back to upper bound.
    expect(workers[0]!.admission.tryAcquire?.({ model: MODEL })).toBeUndefined();
    void workers[0]!.admission.acquire({ model: MODEL });
    await flush();
    expect(gate.stats()).toEqual({ limit: 1, working: 1, parked: 2 });
    expect(workers[0]!.governor.acquireCalls).toBe(0);
  });

  it("Ask really settles after abort: it vacates its own share and never releases a seat it has never occupied.", async () => {
    const gate = createWorkflowRunSeatGate({ limit: 3 });
    const workers = seatWorkers(gate, 3);
    gate.setLimit(1);
    const granted: string[] = [];
    const controller = new AbortController();
    const aborted = workers[0]!.admission.acquire({ model: MODEL, signal: controller.signal });
    void workers[1]!.admission.acquire({ model: MODEL }).then(() => granted.push(workers[1]!.key));
    controller.abort(new Error("workflow ask cancelled"));
    await expect(aborted).rejects.toThrow();
    expect(gate.stats()).toEqual({ limit: 1, working: 2, parked: 1 });

    gate.askSettled(workers[0]!.instance);
    await flush();
    // working 2 → 1 = upper bound: unpark's `working.size < limit` guard blocks that release.
    expect(granted).toEqual([]);
    expect(gate.stats()).toEqual({ limit: 1, working: 1, parked: 1 });

    // The one who is actually running has the turn to settle at the head of the team.
    gate.askSettled(workers[2]!.instance);
    await flush();
    expect(granted).toEqual([workers[1]!.key]);
  });

  it("Aborted signal: rejected on the spot, does not enter the FIFO, and never leaves the working", async () => {
    const gate = createWorkflowRunSeatGate({ limit: 2 });
    const workers = seatWorkers(gate, 2);
    gate.setLimit(1);
    const reason = new Error("already gone");
    await expect(
      workers[0]!.admission.acquire({ model: MODEL, signal: AbortSignal.abort(reason) }),
    ).rejects.toBe(reason);
    expect(gate.stats()).toEqual({ limit: 1, working: 2, parked: 0 });
  });

  it("The parker's ask is settled in reverse order (node-settled first and then abort): leaving the queue, refusing to wait, and not vacating a seat.", async () => {
    const gate = createWorkflowRunSeatGate({ limit: 2 });
    const workers = seatWorkers(gate, 2);
    gate.setLimit(1);
    const waiting = workers[0]!.admission.acquire({ model: MODEL });
    expect(gate.stats()).toEqual({ limit: 1, working: 1, parked: 1 });

    gate.askSettled(workers[0]!.instance);
    await expect(waiting).rejects.toThrow(/concurrency seat/);
    expect(gate.stats()).toEqual({ limit: 1, working: 1, parked: 0 });
  });

  it("The object-side request never stops: if something is running, it will go directly to the manager, and the turn step after the object has finished running will pass the seat.", async () => {
    const gate = createWorkflowRunSeatGate({ limit: 3 });
    const workers = seatWorkers(gate, 3);
    gate.setLimit(1);
    const busy = workers[0]!;
    busy.subagent.tools = 2; // Two parallel WebSearchs in one round

    expect(busy.admission.tryAcquire?.({ model: MODEL })).toBeDefined();
    await busy.admission.acquire({ model: MODEL });
    expect(busy.governor.acquireCalls).toBe(1);
    expect(gate.stats()).toEqual({ limit: 1, working: 3, parked: 0 });

    busy.subagent.tools = 0; // The tools are back, and the next request is the next turn step of this ask
    expect(busy.admission.tryAcquire?.({ model: MODEL })).toBeUndefined();
    void busy.admission.acquire({ model: MODEL });
    expect(gate.stats()).toEqual({ limit: 1, working: 2, parked: 1 });
  });

  it("Subagents that are not flying ask (session initialization, compression) never park", async () => {
    const gate = createWorkflowRunSeatGate({ limit: 2 });
    seatWorkers(gate, 2);
    gate.setLimit(1);
    const governor = fakeGovernor();
    const outsider = gate.wrap("actor#9@1", fakeSubagent(), governor.admission)!;

    expect(outsider.tryAcquire?.({ model: MODEL })).toBeDefined();
    await outsider.acquire({ model: MODEL });
    expect(governor.acquireCalls).toBe(1);
    expect(gate.stats()).toEqual({ limit: 1, working: 2, parked: 0 });
  });

  it("The gate has never seen the initial settlement. It is **strict** and no operation: no seats are vacated, no release is allowed.", async () => {
    const gate = createWorkflowRunSeatGate({ limit: 2 });
    const workers = seatWorkers(gate, 2);
    gate.setLimit(1);
    const granted: string[] = [];
    void workers[0]!.admission.acquire({ model: MODEL }).then(() => granted.push(workers[0]!.key));
    await flush();
    expect(gate.stats()).toEqual({ limit: 1, working: 1, parked: 1 });

    // Three types of `node-settled` that never go through startAsk: hit cached ask (`cached: true`, no queued/dispatched),
    // world-read / world.run nodes (another set of sites), and the one where session creation failed and was never dispatched.
    gate.askSettled({ siteId: "ask#1", ordinal: 99 });
    gate.askSettled({ siteId: "world#3", ordinal: 1 });
    gate.askSettled({ siteId: "run#2", ordinal: 1 });
    await flush();
    expect(granted).toEqual([]);
    expect(gate.stats()).toEqual({ limit: 1, working: 1, parked: 1 });
  });

  // The scheduler uses activeAsks++ in pumpActor, and the gate has to wait for driver.startAsk before counting people into working - sandwiched in
  // The middle one is `ensureSession` (create actor session, drop library, create task link). When the depression falls exactly within this window,
  // A subsequent startAsk by that subagent will cause working to cross the upper bound again, and its first turn step must therefore be parked.
  it("Depressed in the ensureSession window: later arriving subagents are still parked, no one is parked twice, and the count converges to the upper bound", async () => {
    const gate = createWorkflowRunSeatGate({ limit: 3 });
    const workers = seatWorkers(gate, 3);
    gate.setLimit(1);
    const granted: string[] = [];
    for (const worker of workers.slice(0, 2)) {
      void worker.admission.acquire({ model: MODEL }).then(() => granted.push(worker.key));
    }
    await flush();
    expect(gate.stats()).toEqual({ limit: 1, working: 1, parked: 2 });

    // The fourth subagent has just come out of ensureSession at this moment (its activeAsks were recorded before it was pushed down).
    const late = "actor#1@4";
    const lateGovernor = fakeGovernor();
    const lateSubagent = fakeSubagent();
    const lateAdmission = gate.wrap(late, lateSubagent, lateGovernor.admission)!;
    gate.askStarted(late, instanceOf(4));
    expect(gate.stats()).toEqual({ limit: 1, working: 2, parked: 2 });

    expect(lateAdmission.tryAcquire?.({ model: MODEL })).toBeUndefined();
    void lateAdmission.acquire({ model: MODEL }).then(() => granted.push(late));
    await flush();
    // Three people lined up and one person was running: Working converged back to the upper bounds, and no one was counted twice.
    expect(gate.stats()).toEqual({ limit: 1, working: 1, parked: 3 });
    expect(lateGovernor.acquireCalls).toBe(0);

    // The running one is settled: the head of the team is released, the queue is reduced by one, and working is still the upper bound.
    gate.askSettled(workers[2]!.instance);
    await flush();
    expect(granted).toEqual([workers[0]!.key]);
    expect(gate.stats()).toEqual({ limit: 1, working: 1, parked: 2 });
  });

  it("The same actor has two consecutive ask: joining is idempotent and will not turn one person into two.", () => {
    const gate = createWorkflowRunSeatGate({ limit: 2 });
    gate.askStarted("actor#1@1", instanceOf(1));
    gate.askSettled(instanceOf(1));
    gate.askStarted("actor#1@1", instanceOf(2));
    gate.askStarted("actor#1@1", instanceOf(3));
    expect(gate.stats()).toEqual({ limit: 2, working: 1, parked: 0 });
  });
});
