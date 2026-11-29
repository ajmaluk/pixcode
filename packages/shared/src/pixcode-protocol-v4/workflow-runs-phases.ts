import {
  WORKFLOW_RUNS_LIMITS,
  type WorkflowRunPhase,
  type WorkflowRunState,
} from "./workflow-runs.js";
import { readPhaseHoles } from "./workflow-runs-holes.js";

/**
 * Reduction of `phase-entered`: control flow passed a
 * `phase("...")` marker. Lives outside the main reducer file for the same reason as
 * concurrency observation -- the main file's max-lines gate.
 *
 * Does not touch nodes / actors -- a marker is not a step of work. `rounds` takes **max**
 * rather than +1: on a resume re-run the engine re-sends the prefix (markers have no journal
 * row to dedupe by), and monotonic reduction makes a replay change nothing entry by entry;
 * a missing ordinal (old CLI / truncated payload) counts as 1. Bound semantics match actors /
 * nodes: reject new entries, keep updating existing ones, and the over-bound fact stays in
 * the journal; `currentPhase` is not subject to the limit -- "where control flow is" is a
 * fact, and it must be stated even if it cannot enter the table.
 */
/**
 * Reduction of `run-launched`: the anchor (inputId)
 * is a matter of event attribution and is not stored in state; this only ferries the
 * script-declared phase table `phaseNames`, in declaration order, trimmed to the same pair
 * of bounds as `phases`. Absent or empty table -> return as-is (only raise the watermark),
 * and do not create the key: the UI draws an implicit site when it is absent.
 * Recorded once per life, so a resume's `run-started` does not clear it and a replay changes
 * nothing entry by entry.
 *
 * The "running alongside" table `phaseAlongside` rides on it (its indexes point into exactly
 * the accepted `phaseNames`), so it is only read after the name table is established, and it
 * is trimmed to that table's length -- see {@link readPhaseAlongside}.
 */
export function reduceRunLaunched(
  run: WorkflowRunState,
  payload: Record<string, unknown>,
): WorkflowRunState {
  if (!Array.isArray(payload.phaseNames)) return run;
  const phaseNames: string[] = [];
  for (const raw of payload.phaseNames) {
    if (typeof raw !== "string") continue;
    const name = raw.slice(0, WORKFLOW_RUNS_LIMITS.maxPhaseNameLength);
    if (name.length === 0) continue;
    phaseNames.push(name);
    if (phaseNames.length >= WORKFLOW_RUNS_LIMITS.maxPhases) break;
  }
  if (phaseNames.length === 0) return run;
  const phaseAlongside = readPhaseAlongside(payload.phaseAlongside, phaseNames.length);
  // The hole index table (docs/dynamic-workflow/presentation.md "Holes on the timeline") takes
  // the same posture as the "running alongside" table: it rides on the declared table and its
  // indexes are trimmed to the accepted table.
  const phaseHoles = readPhaseHoles(payload.holes, phaseNames.length);
  return {
    ...run,
    phaseNames,
    ...(phaseAlongside === undefined ? {} : { phaseAlongside }),
    ...(phaseHoles === undefined ? {} : { phaseHoles }),
  };
}

/**
 * Ferrying of the "running alongside" table, called only after `phaseNames` is accepted.
 *
 * The indexes point into the **accepted** name table, so the whole table is trimmed to its
 * length (padding with empty arrays when the payload is shorter), and each item is validated
 * again: integer, within `[0, count)`, not itself (a phase does not run alongside itself),
 * deduplicated while preserving order, and count within the same bound. An out-of-range
 * index would make the sidebar connect a double-line segment to a site that does not exist,
 * so it is better to draw less.
 *
 * Returns `undefined` when nothing is left: no key is created and the UI draws a straight
 * line when it is absent -- the same posture as an empty `phaseNames` table.
 */
function readPhaseAlongside(raw: unknown, count: number): number[][] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: number[][] = [];
  let any = false;
  for (let index = 0; index < count; index += 1) {
    const entry: unknown = raw[index];
    const indexes: number[] = [];
    if (Array.isArray(entry)) {
      for (const value of entry) {
        if (typeof value !== "number" || !Number.isInteger(value)) continue;
        if (value < 0 || value >= count || value === index) continue;
        if (indexes.includes(value)) continue;
        indexes.push(value);
        if (indexes.length >= WORKFLOW_RUNS_LIMITS.maxPhases) break;
      }
    }
    if (indexes.length > 0) any = true;
    out.push(indexes);
  }
  return any ? out : undefined;
}

export function reducePhaseEntered(
  run: WorkflowRunState,
  payload: Record<string, unknown>,
): WorkflowRunState {
  const raw = typeof payload.name === "string" ? payload.name : undefined;
  const name = raw?.slice(0, WORKFLOW_RUNS_LIMITS.maxPhaseNameLength);
  if (name === undefined || name.length === 0) return run;
  const ordinal =
    typeof payload.ordinal === "number" && Number.isInteger(payload.ordinal) && payload.ordinal > 0
      ? payload.ordinal
      : 1;
  const existing = run.phases ?? [];
  const index = existing.findIndex((phase) => phase.name === name);
  let phases: WorkflowRunPhase[];
  let truncated = run.truncated === true;
  if (index >= 0) {
    const current = existing[index]!;
    phases =
      current.rounds >= ordinal
        ? existing
        : existing.map((phase, i) => (i === index ? { ...phase, rounds: ordinal } : phase));
  } else if (existing.length >= WORKFLOW_RUNS_LIMITS.maxPhases) {
    phases = existing;
    truncated = true;
  } else {
    phases = [...existing, { name, rounds: ordinal }];
  }
  return {
    ...run,
    phases,
    currentPhase: name,
    ...(truncated ? { truncated: true } : {}),
  };
}
