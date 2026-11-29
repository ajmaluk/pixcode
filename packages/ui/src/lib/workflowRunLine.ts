// A pure model of the sidebar workflow run line.
// The input is the confirmed collection of workflowActivity and rendering side issued by sessions-index, and the output is "which rows to draw and how many lights in each row".
// No clock, no DOM: When the ended row is folded, only the confirmation collection is looked at, not the time.
import type {
  SessionWorkflowActivity,
  SessionWorkflowPhaseSummary,
  SessionWorkflowRunSummary,
} from "@pixcode/shared/pixcode-protocol-v4";
import { isSessionWorkflowRunLive } from "@pixcode/shared/pixcode-protocol-v4";
import { bandOf, foldPhaseBands, trackOf } from "../components/workflow-timeline/timeline-bands.js";

/** The maximum number of running lines drawn in a session; the rest are folded into "+n". */
export const WORKFLOW_RUN_LINE_MAX_LINES = 2;
/** The maximum number of stations that a mini-track can draw; if it exceeds the limit, the number of operating stations is ±2 and ends with "+n". */
const WORKFLOW_RUN_RAIL_MAX_STATIONS = 6;
/** Number of stations remaining on both sides of the running station when collapsed. */
const RAIL_FOLD_RADIUS = 2;

export interface WorkflowRunRailStation {
  name: string;
  status: SessionWorkflowPhaseSummary["status"];
  /** Whether the section of track entering this site has been controlled by flow (strong color section). */
  reached: boolean;
  /**
   * The section entering this station is a **double line segment**: this station and the previous station belong to the same belt, but are on different tracks. The control flow does not flow from that station.
   * Walking to this stop - the two are parallel.
   * The sign hangs on the **station** rather than the segment, so it survives the window fold below.
   */
  twin?: true;
  /** This station is still open: dotted line 6px light, warning color when waiting (docs/dynamic-workflow/presentation.md "Holes on the timeline"). */
  hole?: "open" | "waiting";
}

export interface WorkflowRunRail {
  stations: WorkflowRunRailStation[];
  /** The number of sites that are folded and not drawn ("+n" tail); when 0, the tail is not drawn. */
  hidden: number;
  /** The script has no stage vocabulary: draw an implicit site "Workflow". */
  implicit: boolean;
}

/** Whether the control flow has been to this station: running/done/failed all count. */
function isWorkflowRunStationReached(status: SessionWorkflowPhaseSummary["status"]): boolean {
  return status !== "pending";
}

/**
 * Folding of the mini-track: ≤ 6 stations are fully drawn; if there are more, the operating station is the center (if there is no operating station, the last station visited is taken, and if there is no operating station, the first station is taken)
 * Keep ±2 for a total of 5 stations, and the rest are combined into the "+n" tail. This is a fixed window instead of scrolling: there are no horizontal gestures for the sidebar.
 */
export function foldWorkflowRunRail(
  phases: readonly SessionWorkflowPhaseSummary[],
): WorkflowRunRail {
  if (phases.length === 0) {
    return { stations: [], hidden: 0, implicit: true };
  }
  // Band folding must be done on **the entire table**: only one section of the window is taken, and the band is a connected component in the declaration order, and is refolded according to the subscript in the window.
  // Bands across window boundaries will be broken. After folding, it will be windowed, and the double line segment mark will follow the station.
  const bands = foldPhaseBands(
    phases.length,
    phases.map((phase) => phase.alongside ?? []),
  );
  const all: WorkflowRunRailStation[] = phases.map((phase, index) => {
    const band = index === 0 ? undefined : bandOf(bands, index);
    const twin =
      band !== undefined &&
      band === bandOf(bands, index - 1) &&
      trackOf(bands, index) !== trackOf(bands, index - 1);
    return {
      name: phase.name,
      status: phase.status,
      // The white space waiting for completion is where control flows: the segment entering it has been passed.
      reached: isWorkflowRunStationReached(phase.status) || phase.hole === "waiting",
      ...(twin ? { twin: true as const } : {}),
      ...(phase.hole === undefined ? {} : { hole: phase.hole }),
    };
  });
  if (all.length <= WORKFLOW_RUN_RAIL_MAX_STATIONS) {
    return { stations: all, hidden: 0, implicit: false };
  }
  // The window is anchored by the running station; when run stops on the blank space, that station is the anchor (the light is a warning-colored dotted line, not running).
  let anchor = all.findIndex(
    (station) => station.status === "running" || station.hole === "waiting",
  );
  if (anchor < 0) {
    for (let index = all.length - 1; index >= 0; index -= 1) {
      if (all[index]!.reached) {
        anchor = index;
        break;
      }
    }
  }
  if (anchor < 0) anchor = 0;
  const windowSize = RAIL_FOLD_RADIUS * 2 + 1;
  let start = Math.max(0, anchor - RAIL_FOLD_RADIUS);
  const end = Math.min(all.length, start + windowSize);
  start = Math.max(0, end - windowSize);
  const stations = all.slice(start, end);
  return { stations, hidden: all.length - stations.length, implicit: false };
}

/** Connectors between parallel stages: run side by side at several stops at the same time, instead of lining up. */
export const WORKFLOW_RUN_PARALLEL_SEPARATOR = " ∥ ";

/**
 * The names of the stations running at the same time are connected into a section in the tooltip. In parallel, the "current stage" is no longer a station - no one is more current than anyone else.
 * So that section was replaced with the names of all running stations.
 *
 * Only one (or zero) station returns `undefined` when running: the caller returns `currentPhase` and the copy remains unchanged.
 */
export function workflowRunParallelPhaseLabel(
  phases: readonly SessionWorkflowPhaseSummary[],
): string | undefined {
  const running = phases.filter((phase) => phase.status === "running");
  return running.length > 1
    ? running.map((phase) => phase.name).join(WORKFLOW_RUN_PARALLEL_SEPARATOR)
    : undefined;
}

interface WorkflowRunLineSelection {
  lines: SessionWorkflowRunSummary[];
  /** Number of lines not drawn ("+n" words). */
  overflow: number;
}

/**
 * Select the row to draw: always draw if it is running; draw if it has ended but not confirmed (confirmation = session has been opened).
 * The input order has been arranged by projection (those running in the starting order, followed by the most recent ones), and only filtering and truncation are done here.
 */
export function selectWorkflowRunLines(
  activity: SessionWorkflowActivity | undefined,
  isAcknowledged: (runId: string) => boolean,
): WorkflowRunLineSelection {
  if (activity === undefined) return { lines: [], overflow: 0 };
  const visible = activity.runs.filter(
    (run) => isSessionWorkflowRunLive(run.status) || !isAcknowledged(run.runId),
  );
  return {
    lines: visible.slice(0, WORKFLOW_RUN_LINE_MAX_LINES),
    overflow: Math.max(0, visible.length - WORKFLOW_RUN_LINE_MAX_LINES),
  };
}

/** Ended (can be confirmed) run id: batch confirmation when opening the session. */
export function settledWorkflowRunIds(activity: SessionWorkflowActivity | undefined): string[] {
  if (activity === undefined) return [];
  return activity.runs
    .filter((run) => !isSessionWorkflowRunLive(run.status))
    .map((run) => run.runId);
}

/** The number of runs running (the pulse light and number next to the collapsed project group head). */
export function countLiveWorkflowRuns(activity: SessionWorkflowActivity | undefined): number {
  if (activity === undefined) return 0;
  return activity.runs.filter((run) => isSessionWorkflowRunLive(run.status)).length;
}
