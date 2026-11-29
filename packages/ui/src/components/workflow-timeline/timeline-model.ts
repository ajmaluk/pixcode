import type { WorkflowRunState } from "@pixcode/shared/pixcode-protocol-v4";
import { laneRefsById, type LaneRef } from "@/components/workflow-graph/lane-name.js";
import {
  collapseStatuses,
  liveParticipantView,
  participantStatus,
  participantsOfPhase,
  withImplicitPhase,
} from "@/components/workflow-graph/participant-model.js";
import { phaseBinder } from "@/components/workflow-graph/instance-phases.js";
import type { PhaseNaming } from "@/components/workflow-graph/phase-name.js";
import { phaseMembers } from "@/components/workflow-graph/phase-model.js";
import { workflowRunOverlay } from "@/components/workflow-graph/run-status.js";
import {
  laneClassOf,
  type LaneClass,
  type StepRunStatus,
  type WorkflowCausalityGraphData,
} from "@/components/workflow-graph/types.js";
import { sharedTimelineModel } from "./timeline-cache.js";
import {
  isCurrentPhase,
  phaseStreamIndexes,
  stageStatuses,
  stationStatus,
  streamInk,
} from "./stage-lamps.js";
import {
  holeTable,
  railTouchesHole,
  stationFillOf,
  tailStubOf,
  timelineHoleGraph,
  type HoleLabels,
  type TimelineFill,
  type TimelineHole,
} from "./timeline-holes.js";
import {
  observePhase,
  phaseEntryFor,
  siteIdsOf,
  stationUnlisted,
  type StationUnlisted,
} from "./station-observation.js";
import {
  assignAirLanes,
  bandOf,
  foldPhaseBands,
  foldPhaseEdges,
  trackOf,
  type RailSpec,
  type TimelineRailKind,
} from "./timeline-bands.js";

/**
 * Timeline model.
 *
 * A pure function collapses the bounded display and `workflowRuns` projections into three things: stations (stages), track segments (adjacent and
 * There are edges between two stations), arcs (non-adjacent edges). Chat cards, confirmation windows and sidebar lists all start from here - invariant 1
 * "One model, three consumption places." No React, no DOM, no time.
 *
 * The order is **declaration order** (load `phases[]` = the order of the first `phase()` tag), no longer ranked: the two only share the predecessor
 * The sibling stages are lined up in the declared order, and the edges between them become arcs. When returning to the edge, judge according to the **direction** (the target station is on the left), and the load is not read.
 * `back` - The parser marks the reentry (the second `phase("plan")` token) as the forward edge, which is still to the left on the screen.
 */

export type TimelineInk = "faint" | "strong" | "march";
export type { TimelineRailKind } from "./timeline-bands.js";
// The lane splitting of arcs is pure subscripted combinatorics, co-existing with the folding of bands in timeline-bands.ts; when turned out here, the entry to the render layer remains unchanged.
export { arcLaneCount, assignArcLanes } from "./timeline-bands.js";

export interface TimelinePill {
  /** Split participant id (instance card `${participant}@${ordinal}`); React key and handle to open the instance. */
  key: string;
  lane: LaneRef;
  laneClass: LaneClass;
  /** The runtime name emitted by the engine (persona may override the name in the script); when absent the lane display name is rendered. */
  runtimeName?: string;
  /** The avatar number assigned according to the agent's identity in the workflow can be reused across stages. */
  avatarIndex?: number;
  /** undefined without run (static pill, same as pending pixel by pixel). */
  status: StepRunStatus | undefined;
  /** The corresponding instance of this pill in the projection; the synthetic lane (workspace/unknown) does not have one. */
  instance?: { siteId: string; ordinal: number; sessionId?: string };
  /**
   * The identity of the slot where the pill is handed over: if there is an instance, it is the serial number of the instance; if there is no instance, it is its **future**
   * The serial number - member card `member.index + 1`, single card and `many` card 1 (the engine issues numbers in site order). Only live run
   * It only exists in the agent lane; with it, a sub-agent that has not yet been started can also open a placeholder transcript tab.
   */
  slot?: { siteId: string; ordinal: number };
  /**
   * Script pill handover gripper:
   * It has no instances and no sessions. What can be opened is the transcript of the entire run script, which is the first card in this station.
   * Mutually exclusive with `slot`: only the workspace lane in the live run exists; without a run, there is nothing to open.
   */
  workspace?: { phaseId: string };
  /** The step id of this participant in this stage (activities and counting material in the sidebar row). */
  stepIds: string[];
  /** This instance has pending promotion questions (`run.pendingQuestions`); the roster's pinning rules read it. */
  asking?: true;
}

export interface TimelineStation {
  id: string;
  naming: PhaseNaming;
  pills: TimelinePill[];
  /** Folding of member step state; undefined when there is no run. */
  status: StepRunStatus | undefined;
  /** There is any node in the projection that falls on the site of this station. */
  visited: boolean;
  /** The maximum ordinal of nodes on this site; 0 = not yet arrived. */
  rounds: number;
  /** is the source or target of any back edge (arc to the left) - only such stations display `⟳ n`. */
  onLoop: boolean;
  /** The track where it is located (`timeline-bands.ts`); the out-of-band value is always 0, which is the main line. */
  track: number;
  /** `settled / observed`;Absent when no node is observed. Off-balance sheet settled instances are also in these two numbers. */
  fraction?: { settled: number; observed: number };
  /** List of entries (`station-observation.ts`) spent at this station; none of them are missing for a long time. */
  unlisted?: StationUnlisted;
  /** The last stop in the streaming draft that has not yet been closed. */
  typing?: true;
  /** This station is a blank space (`timeline-holes.ts`): dotted line light, type logo; it is the current station when waiting. */
  hole?: TimelineHole;
  /** This stop was written in by a certain completion (`fill` on the display stage): the completion area where it is located lights up when hovering. */
  fill?: string;
  /** Completion of adjacent stations in line during draft stage: context only, 40% ink. */
  ghost?: true;
}

/** A section of track between two consecutive stations on a track; the subscript points to `stations`. */
export interface TimelineRail {
  from: number;
  to: number;
  ink: TimelineInk;
  /**
   * Absent = an ordinary segment on a track; the two ends of the strip are `fork` / `merge`, the two adjacent stations across the track in the strip are `twin`, the same track
   * The stage flow between two adjacent stations on the track is `stream` (ink: both ends are running `march`, something is passing `strong`).
   */
  kind?: TimelineRailKind;
  /** Touch open/waiting white space: draw a dotted line (it's not code there yet). */
  dashed?: true;
}

/**
 * Non-adjacent edges: `to < from` are back edges. `lane` starts at 0, close to the orbit; only arcs that **intersect** on x are separated.
 * (see {@link assignArcLanes}), unrelated arcs have the same height.
 */
export interface TimelineArc {
  from: number;
  to: number;
  lane: number;
  ink: TimelineInk;
  /** Which track is drawn in the air; each lane is counted according to the empty space, so `arcLaneCount` must be filtered by `air` first. */
  air: number;
  /** Non-adjacent stage flows: Mo follows the rules of the flow, does not move forward, and does not allow standing on the ring. */
  stream?: true;
}

/** A track within a band; `stations` is its member, declared in order. */
export interface TimelineTrack {
  stations: number[];
  /** The ink that branches into this track; when there is no precursor, press the first stop to see if it has been there. */
  entry: TimelineInk;
  /** This track merges into the ink; if there is no merging station, press the last station to check whether it has been visited. */
  exit: TimelineInk;
}

/** A band: declare a sequentially continuous segment of stations, split into several tracks; arc treats it as a node (`timeline-bands.ts`). */
export interface TimelineBand {
  from: number;
  to: number;
  /** The precursor station where the bifurcation is located; in its absence, only a small tail is shown on the screen. */
  pred?: number;
  /** The successor station where the rendezvous is located; in its absence there is only a small fragment on the screen. */
  join?: number;
  tracks: TimelineTrack[];
}

export interface WorkflowTimelineModel {
  stations: TimelineStation[];
  rails: TimelineRail[];
  arcs: TimelineArc[];
  /** Bands folded into parallel stages, in ascending order of `from`; timelines without `alongside` are empty. */
  bands: TimelineBand[];
  /** The running station (if there are multiple, take the rightmost one); if there is none, it is undefined. */
  runningIndex: number | undefined;
  /** Whether there is run projection involved (determines whether the lamp/ink has something to say). */
  live: boolean;
  /** Streaming draft: Stations are written word for word by pen, and the sub-agent only counts but does not draw (`draft-scan.ts`). The analyzer's model does not have it. */
  draft?: { agents: number };
  /** Headers left by staged completion (`timeline-holes.ts`), in ascending order of `from`; empty if no completion. */
  fills?: TimelineFill[];
  /** Space id → The space id that wraps it (holeParentsOf in `timeline-holes.ts`); the outer area lights up accordingly when hovering. */
  holeParents?: Readonly<Record<string, string>>;
  /** The last stop is to leave the tail blank: `open` draws a 40px fade-out dotted line fragment, and `filled` only leaves 40px. */
  tailStub?: "open" | "filled";
}

/**
 * One model, consumed in three places (invariant 1): the card, details page and sidebar list all get the same model object in the same frame.
 * Object identity memory by (graph, run) - see `timeline-cache.ts` for why identity is the correct key. Models are read-only,
 * No consumers change it, so sharing incidentally is also a source of citation stability.
 */
export function buildWorkflowTimeline(
  input: WorkflowCausalityGraphData,
  run: WorkflowRunState | undefined,
  /**
   * Completed blank name and type (docs/dynamic-workflow/presentation.md "Holes on the timeline"): without run
   * Static images (confirmation windows, completion lines) are passed in from the tool input parameters. If you give it, the shared cache will not be used - that table is keyed by (graph, run).
   */
  holeLabels?: HoleLabels,
): WorkflowTimelineModel {
  if (holeLabels !== undefined) return computeWorkflowTimeline(input, run, holeLabels);
  return sharedTimelineModel(input, run, () => computeWorkflowTimeline(input, run, undefined));
}

function computeWorkflowTimeline(
  input: WorkflowCausalityGraphData,
  run: WorkflowRunState | undefined,
  holeLabels: HoleLabels | undefined,
): WorkflowTimelineModel {
  // The blank stage represented by the header cannot stand; the parent table is calculated from the graph before shrinking, and the nesting is continued (timeline-holes.ts).
  const { graph, parents, phases } = timelineHoleGraph(withImplicitPhase(input));
  const index = new Map(phases.map((phase, i) => [phase.id, i]));
  const members = phaseMembers(graph);
  const holes = holeTable(graph, phases, run, holeLabels, parents);
  const overlay = workflowRunOverlay(run, graph);
  const live = liveParticipantView(graph, run);
  const binder = phaseBinder(graph, run);
  const laneRefs = laneRefsById(graph.lanes);
  const sessionByInstance = new Map(
    (run?.actors ?? []).map((actor) => [`${actor.siteId}@${actor.ordinal}`, actor.sessionId]),
  );
  const askingInstances = new Set(
    (run?.pendingQuestions ?? [])
      .filter(
        (question) => question.actorSiteId !== undefined && question.actorOrdinal !== undefined,
      )
      .map((question) => `${question.actorSiteId}@${question.actorOrdinal}`),
  );

  // Edge: First press the subscript to remove duplicates (edges from loops and points to unlisted stages have nothing to say at this granularity), and then hand it over to the folding of the belt——
  // Adjacent ones form orbital segments, the rest form arcs, and the bands that branch and merge are eaten (`timeline-bands.ts`).
  const edges: { from: number; to: number }[] = [];
  const seen = new Set<string>();
  for (const edge of graph.phaseEdges ?? []) {
    const from = index.get(edge.from);
    const to = index.get(edge.to);
    if (from === undefined || to === undefined || from === to) continue;
    const key = `${from}>${to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    edges.push({ from, to });
  }
  // Stage streams (spec "Streams"): also deduplicated by subscripts; they take the stages on a line out of the tape.
  const streams = phaseStreamIndexes(graph.phaseStreams, index);
  const alongsideIndexes = phases.map((phase) =>
    (phase.alongside ?? []).flatMap((id) => {
      const at = index.get(id);
      return at === undefined ? [] : [at];
    }),
  );
  const folded = foldPhaseBands(phases.length, alongsideIndexes, streams);
  const fold = foldPhaseEdges(phases.length, folded, edges, streams);
  const arcPairs = [...fold.arcs].sort(
    (left, right) => Math.abs(left.from - left.to) - Math.abs(right.from - right.to),
  );
  // The two ends of the return edge are looped; when the endpoint is in the band, the entire band is looped - the band is a node, and the reentry is the entire band.
  const onLoop = new Set<number>();
  for (const arc of arcPairs) {
    if (arc.to >= arc.from || arc.stream) continue;
    for (const end of [arc.from, arc.to]) {
      const band = bandOf(folded, end);
      if (band === undefined) onLoop.add(end);
      else for (let i = band.from; i <= band.to; i += 1) onLoop.add(i);
    }
  }

  // Name hashes collide; consecutive numbers are assigned to instance identities, and the same agent maintains the same avatar across stages.
  const avatarIndexes = new Map<string, number>();
  const nodeStatuses: (StepRunStatus | undefined)[] = [];
  const entered: boolean[] = [];
  const hasMembers: boolean[] = [];
  const stations: TimelineStation[] = phases.map((phase, i) => {
    const memberSteps = members.get(phase.id) ?? [];
    const unlisted = stationUnlisted(run, binder, phase.id);
    const observed = observePhase(
      run,
      siteIdsOf(memberSteps),
      phaseEntryFor(run, phase.name),
      (node) => binder.has(phase.id, node.phaseName),
      unlisted,
    );
    const pills: TimelinePill[] = participantsOfPhase(live.graph, phase.id).map((participant) => {
      const instance = live.instances[participant.id];
      const lane = laneRefs.get(participant.lane) ?? {
        id: participant.lane,
        laneClass: laneClassOf(participant.lane),
      };
      // Collapse to NULL = This subagent did nothing at this stop, this run: Empty is honest. undefined is left only
      // Static pill without run.
      const status =
        run === undefined
          ? undefined
          : (participantStatus(participant, overlay.statuses, live.participantStatuses) ??
            "pending");
      const sessionId =
        instance === undefined
          ? undefined
          : sessionByInstance.get(`${participant.lane}@${instance.ordinal}`);
      const slot =
        run !== undefined && lane.laneClass === "agent"
          ? {
              ordinal: instance?.ordinal ?? (participant.member?.index ?? 0) + 1,
              siteId: participant.lane,
            }
          : undefined;
      const avatarKey = `${participant.lane}@${instance?.ordinal ?? (participant.member?.index ?? 0) + 1}`;
      if (lane.laneClass === "agent" && !avatarIndexes.has(avatarKey)) {
        avatarIndexes.set(avatarKey, avatarIndexes.size);
      }
      return {
        ...(lane.laneClass === "agent" ? { avatarIndex: avatarIndexes.get(avatarKey)! } : {}),
        key: participant.id,
        lane,
        laneClass: lane.laneClass,
        ...(instance?.name === undefined ? {} : { runtimeName: instance.name }),
        status,
        ...(instance === undefined
          ? {}
          : {
              instance: {
                ordinal: instance.ordinal,
                siteId: participant.lane,
                ...(sessionId === undefined ? {} : { sessionId }),
              },
            }),
        ...(slot === undefined ? {} : { slot }),
        ...(run !== undefined && lane.laneClass === "workspace"
          ? { workspace: { phaseId: phase.id } }
          : {}),
        stepIds: [...participant.steps],
        ...(instance !== undefined && askingInstances.has(`${participant.lane}@${instance.ordinal}`)
          ? { asking: true as const }
          : {}),
      };
    });
    const nodeStatus = collapseStatuses(
      memberSteps.map((step) => step.id),
      overlay.statuses,
    );
    nodeStatuses.push(nodeStatus);
    entered.push(observed.entered);
    hasMembers.push(memberSteps.length > 0);
    // The run that stops on the blank space: that station is the current station (enter its section of travel, the camera is aimed at it), and the drawing method of the light is said by `hole`.
    const hole = holes.byPhase.get(phase.id);
    const waiting = hole?.state === "waiting";
    return {
      id: phase.id,
      naming: { id: phase.id, ...(phase.name === undefined ? {} : { name: phase.name }) },
      pills,
      status: waiting
        ? "running"
        : stationStatus(run, nodeStatus, isCurrentPhase(run, phase.name), observed.entered),
      visited: observed.visited || waiting,
      rounds: observed.rounds,
      ...(hole === undefined ? {} : { hole }),
      ...stationFillOf(phase, hole),
      onLoop: onLoop.has(i),
      track: trackOf(folded, i),
      ...(observed.observed === 0
        ? {}
        : { fraction: { observed: observed.observed, settled: observed.settled } }),
      ...(unlisted === undefined ? {} : { unlisted }),
    };
  });

  // The light of the stage (spec "Station status"): A station that is parallel or has a stream and has a member step only looks at its own node and the station that feeds it.
  const staged = stageStatuses({
    alongside: alongsideIndexes,
    entered,
    hasMembers,
    nodeStatuses,
    run,
    sequential: stations.map((station) => station.status),
    streams,
  });
  // The blank space waiting for completion is still running (run stops on it): it is also a parallel station when it is in the future, and does not allow stage rules
  // Press "No node → pending" to change it (two rules aligned when dwf-recursive and dwf-pipeline-display are merged).
  stations.forEach((station, i) => {
    if (station.hole?.state !== "waiting") station.status = staged[i];
  });

  const visited = (i: number): boolean => stations[i]?.visited === true;
  let runningIndex: number | undefined;
  for (let i = stations.length - 1; i >= 0; i -= 1) {
    if (stations[i]?.status === "running") {
      runningIndex = i;
      break;
    }
  }

  const rails: TimelineRail[] = fold.rails.map((rail: RailSpec) => ({
    from: rail.from,
    ink:
      rail.kind === "stream"
        ? streamInk(stations[rail.from]!, stations[rail.to]!)
        : visited(rail.from) && visited(rail.to)
          ? ("strong" as TimelineInk)
          : "faint",
    ...(rail.kind === undefined ? {} : { kind: rail.kind }),
    to: rail.to,
    ...(railTouchesHole(stations, rail) ? { dashed: true as const } : {}),
  }));
  const lanes = assignAirLanes(arcPairs);
  const arcs: TimelineArc[] = arcPairs.map((arc, at) => {
    const back = arc.to < arc.from;
    const strong = back
      ? visited(arc.from) && (stations[arc.to]?.rounds ?? 0) >= 2
      : visited(arc.from) && visited(arc.to);
    return {
      air: arc.air,
      from: arc.from,
      ink: arc.stream
        ? streamInk(stations[arc.from]!, stations[arc.to]!)
        : strong
          ? "strong"
          : "faint",
      lane: lanes[at] ?? 0,
      ...(arc.stream ? { stream: true as const } : {}),
      to: arc.to,
    };
  });

  // Traveling edge: The edge from the previous resolved phase into the running phase. Projections do not have timestamps, so follow the rule of three
  // Take the most honest one: the return edge of reentry > the track segment entering the station > any arc falling on the station.
  // Walk through each station that is running - two tracks in the strip can be running at the same time, and their respective branches should be lit.
  for (let r = 0; r < stations.length; r += 1) {
    if (stations[r]?.status !== "running") continue;
    const entry = bandOf(folded, r)?.from ?? r;
    // Flow rails and flow arcs are not involved (end of spec "March"): their ink has already said whether there is anything there.
    const reentry = arcs.find(
      (arc) =>
        !arc.stream &&
        arc.to === entry &&
        arc.from > arc.to &&
        visited(arc.from) &&
        stations[r]!.rounds >= 2,
    );
    if (reentry !== undefined) {
      reentry.ink = "march";
      continue;
    }
    // The double line segment is not a road that controls the flow. It only says "these two stations are parallel" and never moves forward.
    const inbound = rails.filter(
      (rail) =>
        rail.to === r && rail.kind !== "twin" && rail.kind !== "stream" && visited(rail.from),
    );
    if (inbound.length > 0) {
      for (const rail of inbound) rail.ink = "march";
      continue;
    }
    const landing = arcs.find((arc) => !arc.stream && arc.to === r && visited(arc.from));
    if (landing !== undefined) landing.ink = "march";
  }

  const railInk = (from: number, to: number): TimelineInk =>
    rails.find((rail) => rail.from === from && rail.to === to && rail.kind !== "twin")?.ink ??
    "faint";
  const bands: TimelineBand[] = fold.bands.map((band) => ({
    from: band.from,
    ...(band.join === undefined ? {} : { join: band.join }),
    ...(band.pred === undefined ? {} : { pred: band.pred }),
    to: band.to,
    tracks: band.tracks.map((members) => {
      const head = members[0]!;
      const tail = members[members.length - 1]!;
      return {
        entry:
          band.pred === undefined
            ? ((visited(head) ? "strong" : "faint") as TimelineInk)
            : railInk(band.pred, head),
        exit:
          band.join === undefined
            ? ((visited(tail) ? "strong" : "faint") as TimelineInk)
            : railInk(tail, band.join),
        stations: [...members],
      };
    }),
  }));

  const tailStub = tailStubOf(stations);
  return {
    arcs,
    bands,
    fills: holes.fills,
    ...(Object.keys(holes.parents).length === 0 ? {} : { holeParents: holes.parents }),
    live: run !== undefined,
    rails,
    runningIndex,
    stations,
    ...(tailStub === undefined ? {} : { tailStub }),
  };
}
