import {
  WORKFLOW_HOLE_SITE_ID_PATTERN,
  type WorkflowRunState,
} from "@pixcode/shared/pixcode-protocol-v4";
import type { WorkflowCausalityGraphData } from "@/components/workflow-graph/types.js";
import type { TimelineRail, TimelineStation, WorkflowTimelineModel } from "./timeline-model.js";

/**
 * The derivation of blank spaces on the timeline model (docs/dynamic-workflow/presentation.md "Holes on the timeline").
 * Detached from timeline-model.ts (max-lines gate): There is only one question when building the website: "Is this station blank?" and at the end
 * Ask "Where is the head and should the tail be 40px longer?" The rules are all here. No React, no DOM, no time.
 *
 * A blank space is a stage (id = site id, name = literal, rule 9012 ensures that the name is unique):
 *   - **On**: display's `holes[]` lists it (tail or not); `run.holes` says it's waiting when run stops on it.
 *   - **Filled**: display's `holes[]` no longer lists it; the phase and site it writes carry `fill: <its id>`. For a fill that has a phase,
 *     The body stands in a blank position, leaving only a **head** (pen·name) hanging above them; there is no stage of completion, the blank itself
 *     In the formal ask stage, the name is reserved and a pen mark is inserted next to the name.
 * The completed name has no place on the display (it is no longer a site), so it is taken from `run.holes`; there is no static image of run
 * (confirmation window, completion line) `holeLabels` passed by the caller; when neither is available, the site id is returned - better than leaving it empty.
 * The blank type (T in `hole<T>`) is available online but not on the interface: it is a compilation contract, not for users to read.
 *
 * **Nesting**: a fill can leave another hole. Hole ids are name keys (`hole#<8 hex digits>`) that do not grow with depth, so nested
 * The relationship is not there id inside: a blank**own**stage / standing belt `fill: <The white space that surrounds it>`(There is no blank space on the top layer), it follows that
 * Parent table {@link HoleTable.parents}. The outer header covers all stations "`fill` is it or any layer inside it that is blank", and the inner area
 * Fall inside the outer layer; press `from` in ascending order, with the same starting point as the outer layer first (the area is drawn with the outer layer first, and the inner layer is stacked on top).
 * Reason for repair: Before 2026-09-29, the id was spliced ​​layer by layer (`hole#1/hole#1`), and the 64-character upper limit of the protocol was reached in eight or nine steps.
 *
 * The `fill` of the site answers "Which completion area does this site belong to?": usually it is the `fill` of the stage; **leave the completed site blank to which your own site** belongs
 * Its own area (it illuminates itself when hovered, it lands together when it is first completed), so it takes its own id, see {@link stationFillOf}.
 */
export type TimelineHoleState = "open" | "waiting" | "filled";

export interface TimelineHole {
  siteId: string;
  state: TimelineHoleState;
  /** The prompt received by the master agent (waiting, from `run.holes`); the wait body of the side panel draws it. */
  prompt?: string;
  /** Tail of the script: the track runs 40px more after it. */
  tail?: true;
  /** Arrival time (waiting); completion time (after completion). */
  since?: number;
  filledAt?: number;
  filledBy?: string;
}

/** Header left by a staged completion: cover the stations `from..to` (the subscripts point to `stations`). */
export interface TimelineFill {
  holeId: string;
  name: string;
  from: number;
  to: number;
  filledAt?: number;
}

export type HoleLabels = ReadonlyMap<string, { name: string }>;

export function isHoleSiteId(id: string): boolean {
  return WORKFLOW_HOLE_SITE_ID_PATTERN.test(id);
}

/** Blank id → the blank id that wraps it (the top blank is not in the table). */
export type HoleParents = Readonly<Record<string, string>>;

/** Starting from `id` and going all the way out from the parent table, each layer is left blank (self at the front); anti-loop: the same id will not be used a second time. */
function holeAncestors(id: string, parents: HoleParents): string[] {
  const out: string[] = [];
  for (
    let cur: string | undefined = id;
    cur !== undefined && !out.includes(cur);
    cur = parents[cur]
  ) {
    if (isHoleSiteId(cur)) out.push(cur);
  }
  return out;
}

/** `id` is the completion of `holeId` itself, or the blank space inside it (any depth). */
export function fillContains(holeId: string, id: string, parents: HoleParents): boolean {
  return holeAncestors(id, parents).includes(holeId);
}

/**
 * Parent table: The `fill` on each blank's own stage and site is the blank surrounding it (the convention of the analyzer, docs/analysis.md "Sites").
 * The stage is given priority (only the stage is left in the completed blank space), and the station is at the bottom (the open blank space is a kind hole station on the display).
 */
export function holeParentsOf(
  graph: Pick<WorkflowCausalityGraphData, "steps">,
  phases: readonly { id: string; fill?: string }[],
): HoleParents {
  const parents: Record<string, string> = {};
  for (const step of graph.steps) {
    if (step.kind === "hole" && step.fill !== undefined && step.fill !== step.id)
      parents[step.id] = step.fill;
  }
  for (const phase of phases) {
    if (isHoleSiteId(phase.id) && phase.fill !== undefined && phase.fill !== phase.id)
      parents[phase.id] = phase.fill;
  }
  return parents;
}

/**
 * Remove the blank stage of "the head already represents it" from the timeline: the blank stage that has been completed, has no members, and has another station in its body.
 * The analyzer keeps such phases in the table (sidebar with `phaseNames` to pronounce the names of each step in Solitaire, docs/analysis.md
 * "Sites"), but on the timeline it will only be an empty light in front of the body - the head has already said its name. When taking it off, connect the edge that goes in to the edge that comes out of it.
 * On the edge (`a → h → b` becomes `a → b`), the track is therefore continuous; the completion without body station is not taken (its station with pen mark is the only trace).
 */
export function withoutHeadedHolePhases(
  graph: WorkflowCausalityGraphData,
): WorkflowCausalityGraphData {
  const phases = graph.phases ?? [];
  const open = new Set((graph.holes ?? []).map((hole) => hole.siteId));
  const withMembers = new Set(
    graph.steps.flatMap((step) => (step.phase === undefined ? [] : [step.phase])),
  );
  const parents = holeParentsOf(graph, phases);
  const hidden = new Set(
    phases
      .filter(
        (phase) => isHoleSiteId(phase.id) && !open.has(phase.id) && !withMembers.has(phase.id),
      )
      .filter((hole) =>
        phases.some(
          (phase) =>
            phase.id !== hole.id &&
            phase.fill !== undefined &&
            fillContains(hole.id, phase.fill, parents),
        ),
      )
      .map((phase) => phase.id),
  );
  if (hidden.size === 0) return graph;
  // Shrink one by one: every time one is removed, the path passing through it is connected, so that several consecutive removed stages are also connected.
  let edges = [...(graph.phaseEdges ?? [])];
  for (const id of hidden) {
    const into = edges.filter((edge) => edge.to === id && edge.from !== id);
    const out = edges.filter((edge) => edge.from === id && edge.to !== id);
    edges = edges.filter((edge) => edge.from !== id && edge.to !== id);
    for (const a of into)
      for (const b of out)
        edges.push({ from: a.from, to: b.to, ...(b.back === true ? { back: true } : {}) });
  }
  const seen = new Set<string>();
  const phaseEdges = edges.filter((edge) => {
    const key = `${edge.from}>${edge.to}>${edge.back === true ? 1 : 0}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return {
    ...graph,
    phaseEdges,
    phases: phases
      .filter((phase) => !hidden.has(phase.id))
      .map((phase) =>
        phase.alongside === undefined
          ? phase
          : { ...phase, alongside: phase.alongside.filter((id) => !hidden.has(id)) },
      ),
  };
}

/**
 * Which picture does the timeline come from to build the website: the blank stages represented by the header have been removed ({@link withoutHeadedHolePhases}), but the parent table has been removed from **
 * The previous diagram - the white space that has been removed is still the parent of the white space in its body, and the nesting continues.
 */
export function timelineHoleGraph(full: WorkflowCausalityGraphData): {
  graph: WorkflowCausalityGraphData;
  phases: NonNullable<WorkflowCausalityGraphData["phases"]>;
  parents: HoleParents;
} {
  const graph = withoutHeadedHolePhases(full);
  return { graph, parents: holeParentsOf(full, full.phases ?? []), phases: graph.phases ?? [] };
}

/**Which completion area does a station belong to (the field entered into the station): the completed blank station belongs to itself, and the remaining stations belong to the `fill` of the stage. */
export function stationFillOf(
  phase: { id: string; fill?: string },
  hole: TimelineHole | undefined,
): { fill?: string } {
  const fill = hole?.state === "filled" ? phase.id : phase.fill;
  return fill === undefined ? {} : { fill };
}

export interface HoleTable {
  /** Stage id → This station is left blank (those whose own stages are still in the table). */
  byPhase: ReadonlyMap<string, TimelineHole>;
  /** Headers for staged completion, in ascending order by `from`. */
  fills: TimelineFill[];
  /** Inclusion relationship between spaces (see {@link holeParentsOf}). */
  parents: HoleParents;
}

/**
 * Read the blank table from display and run. `phases` is the phase table used to build the model website (the implicit phases have been synthesized), and the subscript is consistent with the website.
 */
export function holeTable(
  graph: WorkflowCausalityGraphData,
  phases: readonly NonNullable<WorkflowCausalityGraphData["phases"]>[number][],
  run: WorkflowRunState | undefined,
  labels: HoleLabels | undefined,
  /** The parent table calculated from the graph before shrinkage (the blank stage that was removed is still the parent of the blank in its body); calculated in place when absent. */
  parents: HoleParents = holeParentsOf(graph, phases),
): HoleTable {
  const runHoles = new Map((run?.holes ?? []).map((hole) => [hole.siteId, hole]));
  const index = new Map(phases.map((phase, i) => [phase.id, i]));
  const byPhase = new Map<string, TimelineHole>();
  const open = new Set<string>();
  for (const hole of graph.holes ?? []) {
    open.add(hole.siteId);
    const live = runHoles.get(hole.siteId);
    const waiting = live?.state === "waiting";
    byPhase.set(hole.siteId, {
      siteId: hole.siteId,
      state: waiting ? "waiting" : "open",
      ...(hole.tail === true ? { tail: true as const } : {}),
      ...(waiting && live.since !== undefined ? { since: live.since } : {}),
      ...(waiting && live.prompt !== undefined ? { prompt: live.prompt } : {}),
    });
  }
  // Filled blanks: run has been filled, named by `fill` of a certain stage/site, and the stage id itself is a blank id.
  const filled = new Set<string>();
  for (const hole of runHoles.values()) if (hole.state === "filled") filled.add(hole.siteId);
  // The named blank space along with each of its outer layers: after the inner layer is completed, the outer layer may no longer be directly named by any stage.
  for (const phase of phases) {
    if (phase.fill !== undefined)
      for (const id of holeAncestors(phase.fill, parents)) filled.add(id);
    if (isHoleSiteId(phase.id)) filled.add(phase.id);
  }
  for (const step of graph.steps) {
    if (step.fill !== undefined) for (const id of holeAncestors(step.fill, parents)) filled.add(id);
  }
  for (const id of open) filled.delete(id);

  const fills: TimelineFill[] = [];
  const last = phases.length - 1;
  for (const holeId of filled) {
    const live = runHoles.get(holeId);
    const label = labels?.get(holeId);
    const own = index.get(holeId);
    // Body: `fill` is it, or any of the blank spaces within it - the outer span covers the inner one. Its own station is not in the body
    // (its `fill` is the outer layer), when immediately before the body, the lower part is grouped under the head.
    const body = phases.flatMap((phase, i) =>
      phase.fill !== undefined && fillContains(holeId, phase.fill, parents) ? [i] : [],
    );
    if (own !== undefined) {
      byPhase.set(holeId, {
        siteId: holeId,
        state: "filled",
        // The blank space at the end of the table is the tail of the script: 40px is left after completion, so that the head can fit.
        ...(own === last && body.length === 0 ? { tail: true as const } : {}),
        ...(live?.filledAt === undefined ? {} : { filledAt: live.filledAt }),
        ...(live?.filledBy === undefined ? {} : { filledBy: live.filledBy }),
      });
    }
    if (body.length === 0) continue;
    // Stages that leave oneself blank are also placed under the head when they are immediately before the body (where the body falls before the first mark).
    const from = own !== undefined && own === Math.min(...body) - 1 ? own : Math.min(...body);
    fills.push({
      holeId,
      name: live?.name ?? label?.name ?? holeId,
      from,
      to: Math.max(...body),
      ...(live?.filledAt === undefined ? {} : { filledAt: live.filledAt }),
    });
  }
  // The outer layer with the same starting point is first: the one with the longest span is first, and the span is the same according to the nesting depth (the outer layer is shallow). Reason for repair: ID is no longer layer by layer
  // After splicing, the order of collection along the parent table is from the inside to the outside. The insertion order will put the head of the inner layer in front of the outer layer.
  const depth = (id: string): number => holeAncestors(id, parents).length;
  fills.sort(
    (left, right) =>
      left.from - right.from || right.to - left.to || depth(left.holeId) - depth(right.holeId),
  );
  return { byPhase, fills, parents };
}

/** Leave the tail blank: open/waiting → the dotted line fragment fades out at 40px; after no stage completion → only 40px of room is left (the head will fall). */
export function tailStubOf(stations: readonly TimelineStation[]): "open" | "filled" | undefined {
  const hole = stations[stations.length - 1]?.hole;
  if (hole === undefined || hole.tail !== true) return undefined;
  return hole.state === "filled" ? "filled" : "open";
}

/** Track segments touching open/waiting spaces are dashed lines: there is no code there yet. */
export function railTouchesHole(
  stations: readonly TimelineStation[],
  rail: Pick<TimelineRail, "from" | "to">,
): boolean {
  const at = (i: number): boolean => {
    const state = stations[i]?.hole?.state;
    return state === "open" || state === "waiting";
  };
  return at(rail.from) || at(rail.to);
}

/**
 * The draft stage line of the completion row (docs/dynamic-workflow/presentation.md "The fill row"): the section of the parent track where the completion is located
 * ——The completed station is fully inked, with one neighboring station ghosted on each side (40%) ——The remaining stations are not drawn. Arcs, belts, and running states are all without: This is a saying
 * A static image of "Which two stations does the new station fall between?" If left blank, undefined if unknown.
 */
export function narrowTimelineToFill(
  model: WorkflowTimelineModel,
  holeId: string,
): WorkflowTimelineModel | undefined {
  const fill = model.fills?.find((candidate) => candidate.holeId === holeId);
  let from: number;
  let to: number;
  if (fill !== undefined) {
    from = fill.from;
    to = fill.to;
  } else {
    const own = model.stations.findIndex(
      (station) => station.hole?.siteId === holeId && station.hole.state === "filled",
    );
    if (own < 0) return undefined;
    from = own;
    to = own;
  }
  const start = Math.max(0, from - 1);
  const end = Math.min(model.stations.length - 1, to + 1);
  const stations = model.stations.slice(start, end + 1).map((station, i) => {
    const at = start + i;
    const ghost = at < from || at > to;
    const { typing: _typing, ...rest } = station;
    void _typing;
    return ghost ? { ...rest, ghost: true as const } : rest;
  });
  const rails = model.rails.flatMap((rail) =>
    rail.kind === undefined && rail.from >= start && rail.to <= end && rail.to === rail.from + 1
      ? [{ ...rail, from: rail.from - start, to: rail.to - start }]
      : [],
  );
  const includesLast = end === model.stations.length - 1;
  return {
    arcs: [],
    bands: [],
    fills: fill === undefined ? [] : [{ ...fill, from: from - start, to: to - start }],
    live: false,
    rails,
    runningIndex: undefined,
    stations,
    ...(includesLast && model.tailStub !== undefined ? { tailStub: model.tailStub } : {}),
  };
}
