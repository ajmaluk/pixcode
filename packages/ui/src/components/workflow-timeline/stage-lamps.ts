import type { WorkflowRunState } from "@pixcode/shared/pixcode-protocol-v4";
import { phaseNameMatches } from "@/components/workflow-graph/phase-name.js";
import type { StepRunStatus } from "@/components/workflow-graph/types.js";
import type { StreamSpec } from "./timeline-bands.js";

// The two pieces of sequence rules (`isCurrentPhase` / `stationStatus`) were originally in timeline-model.ts; dwf-recursive and
// After merging dwf-pipeline-display, the file reached 430 lines (the upper limit of oxlint max-lines is 400), so all the lighting rules were moved here.

/** `currentPhase` is associated with a station and has the same name rule as `phaseEntryFor`. */
export function isCurrentPhase(
  run: WorkflowRunState | undefined,
  name: string | undefined,
): boolean {
  return phaseNameMatches(name, run?.currentPhase);
}

/**
 * Standing light. Member nodes speak first - running / failed are hard facts;
 * Then it is the turn to control the flow: this station is the current stage and run is still running, that is, running (before the first ask is dispatched, and the last
 * Control flow is at this station after an ask resolves and until the next token arrives); a station where no node is observed (zero members,
 * Or the entire station is skipped) can only be lit by entering the record. `nodeStatus` is the result of folding, absence (undefined) means "no
 * "Node" - Folding will not create a pending for the site where the control flow has not gone.
 */
export function stationStatus(
  run: WorkflowRunState | undefined,
  nodeStatus: StepRunStatus | undefined,
  current: boolean,
  entered: boolean,
): StepRunStatus | undefined {
  if (run === undefined) return undefined;
  if (nodeStatus === "running" || nodeStatus === "failed") return nodeStatus;
  const live = run.status === "running" || run.status === "pending";
  if (current && live) return "running";
  // The current phase ends with the final state of run: the failure occurred at this station (regardless of whether it has nodes or not); how to draw canceled and nodes
  // Consistent, also failed.
  if (current) return run.status === "completed" ? "done" : "failed";
  if (nodeStatus !== undefined) return nodeStatus;
  return entered ? "done" : "pending";
}

/**
 * Stage lights and flowing ink (docs/dynamic-workflow/presentation.md "Station status" "Ink").
 *
 * A **stage** = a station with an `alongside` partner or stream and at least one member step. The future of the stage starts running first
 * Execute its own `phase()` tag, so "entered" and "is currentPhase" say nothing about it: in the run that triggered it
 * All five marks were completed within 108ms. The station still waiting for the channel clicked "Entered, no node" and was drawn as done. The last station (the only one)
 * currentPhase) a node carries a stop red light for run when it is not running. The stage's light therefore only looks at its own node, and feeds its station:
 *
 * 1. There is no node: if the run is still alive, it is pending; if it is over, `completed` and has been entered is done, otherwise it is pending;
 * 2. Otherwise it is a folded value - but while run is still alive and a station feeding it is still open, done is still running (there will still be life coming in).
 *    A station is open = run is alive, and it is running/pending according to its own node (no node is considered pending), or the station feeding it is open;
 *    If you press the fixed point, the feedback loop will also stop.
 *
 * Stations that are not stages, and stages that have no member step (only markers) still follow the sequential rules (`sequential`).
 */
export function stageStatuses(input: {
  run: WorkflowRunState | undefined;
  /** Collapse of each station member step; absent = no node. */
  nodeStatuses: readonly (StepRunStatus | undefined)[];
  entered: readonly boolean[];
  /** Whether each station has member step (only the marked stage does not). */
  hasMembers: readonly boolean[];
  /** `alongside` (subscript, only latecomers can report it, read it symmetrically here) of each station. */
  alongside: readonly (readonly number[])[];
  streams: readonly StreamSpec[];
  /** Lights given by ordering rules (non-stage stations use it as is). */
  sequential: readonly (StepRunStatus | undefined)[];
}): (StepRunStatus | undefined)[] {
  const { alongside, entered, hasMembers, nodeStatuses, run, sequential, streams } = input;
  if (run === undefined) return [...sequential];
  const parallel = new Set([
    ...streams.flatMap((stream) => [stream.from, stream.to]),
    ...alongside.flatMap((near, i) => (near.length > 0 ? [i, ...near] : [])),
  ]);
  const stage = nodeStatuses.map((_, i) => hasMembers[i] === true && parallel.has(i));
  const live = run.status === "running" || run.status === "pending";
  const feeders = nodeStatuses.map(() => [] as number[]);
  for (const stream of streams) feeders[stream.to]?.push(stream.from);

  const own = (i: number): StepRunStatus | undefined =>
    stage[i] ? (nodeStatuses[i] ?? "pending") : sequential[i];
  const open = nodeStatuses.map((_, i) => live && (own(i) === "running" || own(i) === "pending"));
  for (let changed = true; changed; ) {
    changed = false;
    for (let i = 0; i < open.length; i += 1) {
      if (open[i] || !live || !feeders[i]!.some((f) => open[f])) continue;
      open[i] = true;
      changed = true;
    }
  }

  return nodeStatuses.map((status, i) => {
    if (!stage[i]) return sequential[i];
    if (status === undefined) {
      if (live) return "pending";
      return run.status === "completed" && entered[i] ? "done" : "pending";
    }
    if (status === "done" && live && feeders[i]!.some((f) => open[f])) return "running";
    return status;
  });
}

/** Payload's `phaseStreams` → subscript pairs: both ends must be listed, not self-looping, only one for each ordered pair. */
export function phaseStreamIndexes(
  streams: readonly { from: string; to: string }[] | undefined,
  index: ReadonlyMap<string, number>,
): StreamSpec[] {
  const out: StreamSpec[] = [];
  const seen = new Set<string>();
  for (const stream of streams ?? []) {
    const from = index.get(stream.from);
    const to = index.get(stream.to);
    if (from === undefined || to === undefined || from === to || seen.has(`${from}>${to}`))
      continue;
    seen.add(`${from}>${to}`);
    out.push({ from, to });
  }
  return out;
}

/**
 * The ink of a flow: both ends are running, it is `march` (things are passing), otherwise the node observed by the target station is `strong` (passed in the past),
 * Otherwise `faint`. "Observed node" instead of `visited`: the stage entry record is available at the beginning of the run.
 */
export function streamInk(
  from: { status: StepRunStatus | undefined },
  to: { status: StepRunStatus | undefined; fraction?: unknown },
): "faint" | "strong" | "march" {
  if (from.status === "running" && to.status === "running") return "march";
  return to.fraction === undefined ? "faint" : "strong";
}
