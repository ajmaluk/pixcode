// ============================================================
// Summary of workflow runs for sessions-index
// ============================================================
// In the sidebar, you need to draw a line "Workflow icon + mini track light + current phase name" under the session title, but you cannot subscribe to the entire
// workflowRuns (that is the conversation authoritative projection, which changes frequently according to the run progress). Here the same snapshot
// `workflowRuns` + `backgroundWorks` derive a bounded summary containing only the fields actually read in the sidebar:
// Pure function, no clock - "When the ended line is folded" is determined by the confirmed collection on the rendering side, and the time is not recorded here.

import { z } from "zod";
import { timestampSchema } from "./core.js";
import type { BackgroundWorkSummary } from "./snapshot.js";
import {
  WORKFLOW_RUNS_LIMITS,
  workflowRunSchema,
  type WorkflowRunNode,
  type WorkflowRunState,
  type WorkflowRunsState,
} from "./workflow-runs.js";

/** The maximum number of runs issued per session: the running ones are listed first, followed by the most recently completed ones. */
export const SESSION_WORKFLOW_ACTIVITY_MAX_RUNS = 4;

/**
 * The four states of the site light are the same as the card timeline (`STATUS_DOT`). Control flow gives the skeleton: the current phase at runtime
 * running, has entered done, and the rest are pending; completed has entered done; errored is currently failed; stopped is currently pending.
 *
 * Add one more member node: run When running,
 * **Born at this station** and really running at the moment, light it up. Parallel stages can therefore be burned simultaneously - the control flow only remembers the last token,
 * And A's subagent is still working after B's mark. The node will only say "still running" and will never say done / failed / pending
 * Change to something else: the failure word is left to control flow.
 */
export const sessionWorkflowPhaseStatusSchema = z.enum(["pending", "running", "done", "failed"]);
export type SessionWorkflowPhaseStatus = z.infer<typeof sessionWorkflowPhaseStatusSchema>;

export const sessionWorkflowPhaseSummarySchema = z.object({
  name: z.string().min(1).max(WORKFLOW_RUNS_LIMITS.maxPhaseNameLength),
  status: sessionWorkflowPhaseStatusSchema,
  /**
   * The **subscript** of other stations that are still running when entering this station (the subscript falls on this `phases` array), from
   * `run.phaseAlongside`. The sidebar draws a double line segment between two parallel stations accordingly. Only the statement path has this fact——
   * The degenerate path (the phase that has entered) is spelled out in the order of entry, and there is no parallelism at all, so the entire key is absent at that time.
   */
  alongside: z.array(z.number().int().nonnegative()).max(WORKFLOW_RUNS_LIMITS.maxPhases).optional(),
  /**
   * This stop is a blank space that is still open (docs/dynamic-workflow/presentation.md "Holes on the timeline"):
   * `open` = not yet reached, `waiting` = run, stop here and wait for the main agent to complete. The side column draws the light as a dotted line accordingly (warning color when waiting).
   * After completion it is just an ordinary station, with the keys absent. Only the declaration table path has this fact (`run.phaseHoles`).
   */
  hole: z.enum(["open", "waiting"]).optional(),
});
export type SessionWorkflowPhaseSummary = z.infer<typeof sessionWorkflowPhaseSummarySchema>;

export const sessionWorkflowRunSummarySchema = z.object({
  runId: z.string().min(1),
  /** The tool call id of the initiating line: click the run line to open the run pane key; there is also a run that can be started directly (`launch-` prefix). */
  toolCallId: z.string().min(1).optional(),
  /** The title of the workflow background job (= display name of run); absent when there is no corresponding background job in the projection. */
  name: z.string().min(1).optional(),
  status: workflowRunSchema.shape.status,
  stopReason: workflowRunSchema.shape.stopReason,
  /** The start time of background work, tooltip's elapsed is used; it is absent when there is no background work. */
  startedAt: timestampSchema.optional(),
  /**
   * Site table, declaration order: `run.phaseNames` (declaration table brought by run-launched) Use it when present, otherwise it will degenerate into entered
   * phase + current phase (entry sequence). If there is neither, it will be an empty array, and the UI will draw an implicit site "Workflow".
   */
  phases: z.array(sessionWorkflowPhaseSummarySchema).max(WORKFLOW_RUNS_LIMITS.maxPhases),
  currentPhase: z.string().min(1).max(WORKFLOW_RUNS_LIMITS.maxPhaseNameLength).optional(),
  /** The number of sub-agents with status === "running" (tooltip's "{n} agents working"). */
  agentsWorking: z.number().int().nonnegative(),
  /**
   * The blank name that is waiting for completion by the main agent (the first `name` of waiting in `run.holes`): write in the sidebar running line
   * "{name} · Waiting for completion" ("The sidebar" of "Holes on the timeline" in docs/dynamic-workflow/presentation.md).
   * Absent when there is no parking space.
   */
  waitingHole: z.string().min(1).max(WORKFLOW_RUNS_LIMITS.maxPhaseNameLength).optional(),
});
export type SessionWorkflowRunSummary = z.infer<typeof sessionWorkflowRunSummarySchema>;

export const sessionWorkflowActivitySchema = z.object({
  runs: z.array(sessionWorkflowRunSummarySchema).max(SESSION_WORKFLOW_ACTIVITY_MAX_RUNS),
});
export type SessionWorkflowActivity = z.infer<typeof sessionWorkflowActivitySchema>;

export function isSessionWorkflowRunLive(status: SessionWorkflowRunSummary["status"]): boolean {
  return status === "pending" || status === "running";
}

/**
 * "This node is really running at the moment": It is the same as the running arm of `statusOfRunNode` in packages/ui, and it is also the same as
 * The reducer uses the same group to push the actor's three states (workflow-runs-reducer.ts), so the site lights are the same as
 * "{n} agents working" always means "running" for the same thing.
 *
 * `dispatched` / `waiting` do not count: the former is a short phase of "the session is ready, the first request has not yet been admitted", the latter is waiting for a slot
 * or in backoff - what is actually emitted is said by `node-executing`.
 */
function isRunNodeRunning(node: WorkflowRunNode): boolean {
  return node.phase === "executing" || node.phase === "repairing" || node.phase === "nudged";
}

/**
 * Association rules for site name ↔ instance birth stamp. `phaseNameMatches` with packages/ui (workflow-graph/phase-name.ts)
 * The same one by one: exact match, the station name ** happens to hit the upper bound ** and then the prefix is ​​used - the prefix is ​​only opened when the truncation actually occurs.
 * Otherwise "Plan" will mistakenly identify "Plan Repair". That helper is in the UI layer, and shared cannot be reversely dependent, so the same rule is inlined here.
 */
function phaseNameMatches(stationName: string, stamp: string): boolean {
  return (
    stationName === stamp ||
    (stationName.length >= WORKFLOW_RUNS_LIMITS.maxPhaseNameLength && stamp.startsWith(stationName))
  );
}

/**
 * Unique derivation of site table. Both the sidebar run line (via `summarizeRun`) and the task island's run line read it, so the lights in both
 * Always say the same thing about the same thing; don’t write a second set for the mission island.
 */
export function deriveSessionWorkflowPhases(run: WorkflowRunState): SessionWorkflowPhaseSummary[] {
  const entered = new Set((run.phases ?? []).map((phase) => phase.name));
  const current = run.currentPhase;
  let names: string[];
  // The subscript of "running at the same time" refers to the position in the declaration table, so it only makes sense when taking the declaration table path; the degenerate path
  // (Entered phase + current phase) is another subscript space, and the entire table does not have it at that time.
  let alongside: readonly (readonly number[])[] | undefined;
  // The ones that are still open are blank (the subscript of the declaration table); the ones that are waiting are recognized from `run.holes` by name - the names of the blanks are unique according to rule 9012.
  let holeIndexes: ReadonlySet<number> = new Set();
  const waitingNames = new Set(
    (run.holes ?? []).filter((hole) => hole.state === "waiting").map((hole) => hole.name),
  );
  if (run.phaseNames !== undefined && run.phaseNames.length > 0) {
    names = run.phaseNames;
    alongside = run.phaseAlongside;
    holeIndexes = new Set(run.phaseHoles ?? []);
  } else {
    names = (run.phases ?? []).map((phase) => phase.name);
    if (current !== undefined && !entered.has(current)) names = [...names, current];
  }
  const live = isSessionWorkflowRunLive(run.status);
  // The birth stamp of the running node. The entire table is empty when run is not running: no one is still working in the final state run, even if a certain item is settled
  // The incident didn't have time to come to an end (the same attitude as "the final state overwhelms everything" in the actor's three states).
  const burning = live
    ? run.nodes.filter(isRunNodeRunning).flatMap((node) => node.phaseName ?? [])
    : [];
  const emitted = Math.min(names.length, WORKFLOW_RUNS_LIMITS.maxPhases);
  return names.slice(0, WORKFLOW_RUNS_LIMITS.maxPhases).map((name, index) => {
    const isCurrent = name === current;
    const wasEntered = entered.has(name) || isCurrent;
    // The node born at this station is still running → this station is still burning, even if the control flow has already reached the next mark.
    const burningHere = burning.some((stamp) => phaseNameMatches(name, stamp));
    let status: SessionWorkflowPhaseStatus;
    if (live) {
      status = isCurrent || burningHere ? "running" : wasEntered ? "done" : "pending";
    } else if (run.status === "completed") {
      status = wasEntered ? "done" : "pending";
    } else if (run.status === "errored") {
      status = isCurrent ? "failed" : wasEntered ? "done" : "pending";
    } else {
      // stopped: The control flow is stopped at the current phase, it has not completed or failed - leave an empty light.
      status = isCurrent ? "pending" : wasEntered ? "done" : "pending";
    }
    // After the table is cut, the subscript space becomes narrower: references pointing to the cut sites are discarded, and no keys are created for the remaining empty ones.
    const beside = (alongside?.[index] ?? []).filter(
      (other) => Number.isInteger(other) && other >= 0 && other < emitted && other !== index,
    );
    // Blank stations: Press `run.holes` to identify the waiting ones (the names are unique), and the remaining subscripts refer to the blank stations that have not yet been reached.
    const hole = waitingNames.has(name) ? "waiting" : holeIndexes.has(index) ? "open" : undefined;
    return {
      name,
      status,
      ...(beside.length === 0 ? {} : { alongside: beside }),
      ...(hole === undefined ? {} : { hole }),
    };
  });
}

function summarizeRun(
  run: WorkflowRunState,
  work: BackgroundWorkSummary | undefined,
): SessionWorkflowRunSummary {
  const name = work?.title.trim();
  // Only in the running run can there be "waiting for completion": the waiting record of the final state run has been stripped off by the reducer, and another one is kept here.
  const waitingHole = isSessionWorkflowRunLive(run.status)
    ? (run.holes ?? []).find((hole) => hole.state === "waiting")?.name
    : undefined;
  return {
    runId: run.runId,
    ...(run.toolCallId === undefined ? {} : { toolCallId: run.toolCallId }),
    ...(name === undefined || name.length === 0 ? {} : { name }),
    status: run.status,
    ...(run.stopReason === undefined ? {} : { stopReason: run.stopReason }),
    ...(work === undefined ? {} : { startedAt: work.startedAt }),
    phases: deriveSessionWorkflowPhases(run),
    ...(run.currentPhase === undefined ? {} : { currentPhase: run.currentPhase }),
    agentsWorking: run.actors.filter((actor) => actor.status === "running").length,
    ...(waitingHole === undefined ? {} : { waitingHole }),
  };
}

/**
 * Derive the workflow run summary of the session from `workflowRuns` + `backgroundWorks` of the same snapshot.
 * The running run (pending / running) is in the `runs[]` order (= startup sequence); followed by the completed one, in the background work order
 * `endedAt` is in reverse order. If there is no endedAt, press `runs[]` in reverse order (the later it is built, the newer it is). The total is reduced to 4.
 * The session doesn't have a single run → `undefined` (the key is entirely absent, so the old CLI leaves nothing unchanged).
 */
export function deriveSessionWorkflowActivity(input: {
  workflowRuns: WorkflowRunsState | undefined;
  backgroundWorks: readonly BackgroundWorkSummary[];
}): SessionWorkflowActivity | undefined {
  const runs = input.workflowRuns?.runs;
  if (runs === undefined || runs.length === 0) return undefined;
  const workByRunId = new Map<string, BackgroundWorkSummary>();
  for (const work of input.backgroundWorks) {
    if (work.kind === "workflow") workByRunId.set(work.workId, work);
  }
  const live: SessionWorkflowRunSummary[] = [];
  const settled: { summary: SessionWorkflowRunSummary; endedAt: number; index: number }[] = [];
  runs.forEach((run, index) => {
    const work = workByRunId.get(run.runId);
    const summary = summarizeRun(run, work);
    if (isSessionWorkflowRunLive(run.status)) live.push(summary);
    else settled.push({ summary, endedAt: work?.endedAt ?? 0, index });
  });
  settled.sort((a, b) => b.endedAt - a.endedAt || b.index - a.index);
  return {
    runs: [...live, ...settled.map((entry) => entry.summary)].slice(
      0,
      SESSION_WORKFLOW_ACTIVITY_MAX_RUNS,
    ),
  };
}
