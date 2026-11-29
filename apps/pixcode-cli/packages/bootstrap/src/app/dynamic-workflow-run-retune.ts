// ============================================================
// Dynamic Workflow Run Service: Change the concurrency upper bound of an on-the-fly run in place
// ============================================================
// docs/dynamic-workflow/concurrency.md "Retuning a live run". This is `DynamicWorkflowRunPort.
// The implementation of retuneConcurrency` is deliberately separated from the three startup entries (dynamic-workflow-run-submit.ts): those three
// Each one casts a run, but this one doesn't cast a run - it only issues a command to the one that's already flying.
//
// The two kinds of rejection are judged in **different places**, which is what makes them separate:
//   - `unchanged` is the module's own answer. It reads the upper bound held by the service at the moment and is completed before the handle is transferred;
//   - So the engine's setter has only one reason to say false - run was resolved between these two steps - and the port reports it as `not_live`.
//
// The order is also payload-based: handle first (engine changes caps + write line + record event + gate changes to upper bound, a synchronization piece), and then it is moved.
// Serve its own in-memory copy. This, in turn, will leave an upper memory bound inconsistent with the `dwf_run` line at the moment run happens to settle.
// The snapshot and details are exactly what you read.

import type {
  DynamicWorkflowRunRetuneRequest,
  DynamicWorkflowRunRetuneResult,
} from "@pixcode/contracts";
import type { JournalStorePort } from "@pixcode/dynamic-workflow";
import type { RunRegistryEntry } from "./dynamic-workflow-run-observation.js";
import { normalizeRunConcurrency } from "./workflow-default-concurrency.js";

/** The internal state of the service borrowed by this module; all are references, this file does not hold any state of its own. */
export interface DynamicWorkflowRunRetuneContext {
  runs: Map<string, RunRegistryEntry>;
  journal: JournalStorePort;
  /** The same function as caps default and two reading criteria (see `defaultConcurrency` of run service). */
  defaultConcurrency: () => number;
}

export function retuneRunConcurrency(
  ctx: DynamicWorkflowRunRetuneContext,
  request: DynamicWorkflowRunRetuneRequest,
): DynamicWorkflowRunRetuneResult {
  const defaultConcurrency = ctx.defaultConcurrency();
  // `null` = default concurrency = unblock this run's own bounds. The same rules as when submitted (round down, at least 1, no upper limit;
  // The tool layer has already rounded once to let the reply state the value that will take effect. The port does it again because it is the port's own contract, and the two times must have the same value).
  const next = normalizeRunConcurrency(request.maxConcurrency ?? undefined, defaultConcurrency);

  const entry = ctx.runs.get(request.runId);
  if (entry === undefined || entry.terminal !== undefined || entry.control === undefined) {
    // This service does not have this live entry: it has never been a run of this process, a run that has already been settled, or a run left before the upgrade.
    // No control plane entry. All three represent the same next step for the caller - a real revision.
    return { ok: false, reason: "not_live" };
  }

  // The upper bound that takes effect at this time: **If there is an entry, read the entry** (the three paths to create an entry all fall into the value), and then the cold run will fall back to the journal.
  // Neither of them exists. It may only be a wiring abnormality in the microtasks between submit → createRun. Click "Run on default concurrency" to read.
  const current =
    entry.maxConcurrency ??
    ctx.journal.getRun(request.runId)?.caps.maxConcurrency ??
    defaultConcurrency;
  if (current === next) return { ok: false, reason: "unchanged", current };

  if (!entry.control.setMaxConcurrency(next)) {
    // The entry is still there, but the engine says it has not changed: the run was resolved between the survival decision and this line (race condition), or the engine has not been connected yet.
    // (The few microtasks before launch). Both are "cannot be changed at this moment".
    return { ok: false, reason: "not_live", current };
  }
  // The memory copy is moved together: the snapshot reads `entry.maxConcurrency ?? OK`, entries take precedence——If you don't move, it will be there retune
  // Then continue to report the number when submitted, and the resolveInput of `AmendWorkflow` reads this snapshot to determine "what to use."
  entry.maxConcurrency = next;
  return { ok: true, maxConcurrency: next, previous: current, defaultConcurrency };
}
