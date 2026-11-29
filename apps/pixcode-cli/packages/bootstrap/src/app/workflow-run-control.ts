// ============================================================
// run's living control surface: one command falls to both the engine and the seat gate
// ============================================================
// docs/dynamic-workflow/concurrency.md "The control path". The two execution points of a run on the fly live in different
// In the layer - the scheduler is in the engine (`@pixcode/dynamic-workflow`), the seat gate is under the driver (this package) - and the command is issued
// That side (the run service's `retuneConcurrency`) is out of reach of both: the engine is harnessed after the child process is assembled
// It only exists, and the gate is made by launch.
//
// So run service first creates an **empty** handle and puts it into the registry entry, and both parties connect themselves at the moment they are born:
// The harness gets `bind(engine)` (passed through the same gap as `signal`), and the launch gets `bindSeatGate(gate)`.
// The handle itself does not judge anything: survival judgment, no-op semantics and dropout are all in the engine's `setMaxConcurrency`, and the gate is only in
// The engine said "it's really changed this time" before changing the upper bound - so it is impossible for the two execution points to insist on each other's opinions.
//
// The order is payload-based: **engine first**. The Boolean value of the engine is the verdict of this command (settled / value unchanged ⇒ false, nothing
// did not happen), if the gate changes the upper bound beforehand, a settled run will leave a memory upper bound that is inconsistent with the journal row.

import type { FillHoleResult, HoleFill, OpenHole } from "@pixcode/dynamic-workflow";
import type { RunControlBinding } from "@pixcode/dynamic-workflow-runtime";
import type { WorkflowConcurrencyPort } from "./workflow-concurrency-governor.js";
import type { WorkflowRunSeatGate } from "./workflow-seat-gate.js";

export interface WorkflowRunControl extends RunControlBinding {
  /**
   * Modify run's own concurrency upper bound in place. Return **Whether it is really changed this time**: `false` means nothing happened - the engine has not yet
   * It has been connected (those microtasks before launch), the run has been resolved, or the new value is the same as the current value. The caller falls back accordingly.
   */
  setMaxConcurrency(maxConcurrency: number): boolean;
  /**
   * Launch is connected after building the seat gate; if it is absent, it means that this run has only one execution point of the scheduler. What launch passes in is not a gate
   * itself, but the method of "changing the upper bound of the gate + re-registering the upper bound of this run on the manager" (docs/dynamic-workflow/
   * concurrency.md "The control path"), so a retune simultaneously moves the gate and the growth limit.
   */
  bindSeatGate(gate: Pick<WorkflowRunSeatGate, "setLimit">): void;
  /**
   * Send a waiting blank its function body in a valid script (docs/execution-engine.md "The engine's part").
   * Returns `undefined` when the engine is not connected yet - synonymous with false of `setMaxConcurrency`: there is no engine to command at this moment.
   * The caller (the completion service) reports `hole_not_waiting` accordingly. If left blank, there is only one execution point for the engine, and the gate is not involved.
   */
  fillHole(fill: HoleFill): FillHoleResult | undefined;
  /**
   * The blank space where the engine is currently parked (the only source of snapshot projection `waiting`, docs/execution-engine.md "The run
   * snapshot"). When the engine is not connected yet, it returns `undefined`, which is the same thing as "no engine is waiting".
   */
  openHoles(): readonly OpenHole[] | undefined;
}

/** A view of the engine held by the control surface: two commands (upper bounds, completion) and a query (parked blank). */
type BoundEngine = Parameters<RunControlBinding["bind"]>[0];

export function createWorkflowRunControl(): WorkflowRunControl {
  let engine: BoundEngine | undefined;
  let seatGate: Pick<WorkflowRunSeatGate, "setLimit"> | undefined;
  return {
    bind: (bound) => {
      engine = bound;
    },
    fillHole: (fill) => engine?.fillHole(fill),
    openHoles: () => engine?.openHoles(),
    bindSeatGate: (gate) => {
      seatGate = gate;
    },
    setMaxConcurrency: (maxConcurrency) => {
      if (engine === undefined) return false;
      if (!engine.setMaxConcurrency(maxConcurrency)) return false;
      seatGate?.setLimit(maxConcurrency);
      return true;
    },
  };
}

/**
 * The hand that launch is handed over to {@link WorkflowRunControl.bindSeatGate}: a retune while changing the upper bound of the seat gate,
 * And re-register the upper bound of this run on the process-level manager (it raises the upper limit of the growth of keys used by this run,
 * docs/dynamic-workflow/concurrency.md "The governor"). Without the manager, there are only gates.
 */
export function runBoundTarget(
  seatGate: Pick<WorkflowRunSeatGate, "setLimit">,
  concurrency: Pick<WorkflowConcurrencyPort, "setRunBound"> | undefined,
  runId: string,
): Pick<WorkflowRunSeatGate, "setLimit"> {
  return {
    setLimit: (limit) => {
      seatGate.setLimit(limit);
      concurrency?.setRunBound(runId, limit);
    },
  };
}
