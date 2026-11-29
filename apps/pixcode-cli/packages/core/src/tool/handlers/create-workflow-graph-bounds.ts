// ============================================================
// CreateWorkflow display graph bounding - Bounded projection of tool output boundaries
// ============================================================
// Unpacked from create-workflow.ts: stage glossary lets
// The handler file exceeds the max-lines upper limit, and the clipping itself is a piece of self-consistent pure logic - the analyzer enters the entire graph, and the contract
// Out of shape, no I/O, no memo, no ports. with pixcode-protocol-v4/create-workflow-display.ts from
// rows.ts breaks out the same precedent.
//
// What is installed here is a **display diagram** rather than a mirror image of the cause and effect diagram. The second layer is subagent-oriented: only the site table is left in the step layer.
// (Running state and viewer keys, no longer drawn, no longer with edges), the participant layer (subagent card + handover edge at each stage) is composed of
// The handover graph projection of the analyzer is provided. Here we only do upper limit and forwarding. The stage layer is still the stage quotient of the control flow graph and is still reduced by this layer.
// (Folding and point reduction are in create-workflow-graph-fold.ts). The edge has only one shape: `{from, to, back?}`;
// Region / certainty / edge types stay in the analyzer, the GUI never reads them. Function name and payload field name inheritance history.

import {
  CREATE_WORKFLOW_GRAPH_MAX_HANDOFF_TYPES,
  CREATE_WORKFLOW_GRAPH_MAX_HANDOFFS,
  CREATE_WORKFLOW_GRAPH_MAX_HOLES,
  CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS,
  CREATE_WORKFLOW_GRAPH_MAX_LANES,
  CREATE_WORKFLOW_GRAPH_MAX_NAME_CHARS,
  CREATE_WORKFLOW_GRAPH_MAX_PARTICIPANTS,
  CREATE_WORKFLOW_GRAPH_MAX_PHASE_EDGES,
  CREATE_WORKFLOW_GRAPH_MAX_PHASES,
  CREATE_WORKFLOW_GRAPH_MAX_STEPS,
  type CreateWorkflowCausalityGraph,
  type CreateWorkflowEdge,
  type CreateWorkflowHandoff,
  type CreateWorkflowHole,
  type CreateWorkflowLane,
  type CreateWorkflowNamePattern,
  type CreateWorkflowParticipant,
  type CreateWorkflowPhase,
  type CreateWorkflowStep,
  type CreateWorkflowStream,
} from "@pixcode/contracts";
import {
  FLOW_ABORT,
  FLOW_ENTRY,
  FLOW_SINK,
  type CausalityGraph,
  type ControlFlowGraph,
  type FlowHole,
  type HandoffGraph,
  UNPHASED,
  // The browser-side playback view directly reuses this function: go to /projections
  // subpath instead of the root bucket, which will drag the typescript compiler into the browser package. The semantics are exactly the same as root bucket export.
} from "@pixcode/dynamic-workflow/projections";
// The folding and reduction of stage edges (including the indentation rules on ring inputs) are separated into modules, see the header of this file.
import { foldPhaseEdges, type RawEdge } from "./create-workflow-graph-fold.js";

// display does not go through the tool result budget: the graph must be displayed before entering the tool output (and thus entering the real-time event and persistence
// metadata) is independently limited in length. Collections refer to each other, so the pruning order is fixed - step first (source order, truncation retained
// script), then converge to the lanes they reference, and finally filter the edges and sinks according to the surviving steps. Referential integrity takes precedence
// Regarding the number of reservations: It is better to draw less than to let the UI get the id pointing to a non-existent node.
export function boundCausalityGraph(
  graph: CausalityGraph,
  flow?: ControlFlowGraph,
  handoff?: HandoffGraph,
): CreateWorkflowCausalityGraph {
  let truncated = graph.steps.length > CREATE_WORKFLOW_GRAPH_MAX_STEPS;
  const headSteps = graph.steps.slice(0, CREATE_WORKFLOW_GRAPH_MAX_STEPS);

  // 1. Lanes: only the ones the surviving steps stand in, in the graph's lane order
  //    (workspace first, actors in creation order).
  const wantedLanes = new Set<string>();
  for (const step of headSteps) {
    wantedLanes.add(step.lane);
    for (const lane of step.lanes ?? []) wantedLanes.add(lane);
  }
  const laneList = graph.lanes.filter((lane) => wantedLanes.has(lane.id));
  truncated = truncated || laneList.length > CREATE_WORKFLOW_GRAPH_MAX_LANES;
  const keptLanes = laneList.slice(0, CREATE_WORKFLOW_GRAPH_MAX_LANES);
  const laneIds = new Set(keptLanes.map((lane) => lane.id));

  // 2. A step whose own lane got dropped has nowhere to sit; a may-set narrows instead.
  const steps = headSteps.filter((step) => laneIds.has(step.lane));
  truncated = truncated || steps.length < headSteps.length;
  const stepIds = new Set(steps.map((step) => step.id));

  // 3. Participants and hand-offs (the analyzer's projection, already reduced and in
  //    stack order). A card's steps narrow to the surviving ones and a card left with none
  //    goes; the list then truncates in order (the opener survives, the tail does not),
  //    and hand-offs touching a dropped card go with it. A dropped card's steps stay in
  //    `steps` — run status still joins on them, they just have no card.
  const laneOk = (lane: string): boolean => laneIds.has(lane);
  const participantList: CreateWorkflowParticipant[] = [];
  for (const participant of handoff?.participants ?? []) {
    if (!laneOk(participant.lane)) continue;
    const memberSteps = participant.steps.filter((id) => stepIds.has(id));
    if (memberSteps.length === 0) continue;
    participantList.push({
      id: boundGraphText(participant.id, CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS),
      phase: boundGraphText(participant.phase, CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS),
      lane: boundGraphText(participant.lane, CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS),
      steps: memberSteps
        .slice(0, CREATE_WORKFLOW_GRAPH_MAX_STEPS)
        .map((id) => boundGraphText(id, CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS)),
      ...(participant.member === undefined ? {} : { member: { ...participant.member } }),
      ...(participant.many === true ? { many: true as const } : {}),
    });
  }
  truncated = truncated || participantList.length < (handoff?.participants.length ?? 0);
  truncated = truncated || participantList.length > CREATE_WORKFLOW_GRAPH_MAX_PARTICIPANTS;
  const participants = participantList.slice(0, CREATE_WORKFLOW_GRAPH_MAX_PARTICIPANTS);
  const participantIds = new Set(participants.map((participant) => participant.id));
  const handoffList: CreateWorkflowHandoff[] = (handoff?.handoffs ?? [])
    .filter((edge) => participantIds.has(edge.from) && participantIds.has(edge.to))
    .map((edge) => {
      const types = (edge.types ?? [])
        .slice(0, CREATE_WORKFLOW_GRAPH_MAX_HANDOFF_TYPES)
        .map((type) => boundGraphText(type, CREATE_WORKFLOW_GRAPH_MAX_NAME_CHARS))
        .filter((type) => type.length > 0);
      return {
        from: boundGraphText(edge.from, CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS),
        to: boundGraphText(edge.to, CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS),
        ...(edge.back === true ? { back: true as const } : {}),
        ...(types.length > 0 ? { types } : {}),
      };
    });
  truncated = truncated || handoffList.length < (handoff?.handoffs.length ?? 0);
  truncated = truncated || handoffList.length > CREATE_WORKFLOW_GRAPH_MAX_HANDOFFS;
  const handoffs = handoffList.slice(0, CREATE_WORKFLOW_GRAPH_MAX_HANDOFFS);

  const sink = (graph.sink?.fedBy ?? [])
    .filter((id) => stepIds.has(id))
    .slice(0, CREATE_WORKFLOW_GRAPH_MAX_STEPS)
    .map((id) => boundGraphText(id, CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS));

  // 4. Phases: the vocabulary is all-or-nothing and comes from the
  //    CONTROL-FLOW projection — every phase some occurrence carries, member steps or not
  //    (a marker-only phase is a position control passes through, so it must show). Edges
  //    touching `entry` / `abort` have no node to land on; edges into `sink` become
  //    `exits`; self-loops say nothing at quotient granularity. Over either bound and the
  //    whole vocabulary goes, `phase` stripped from every step with it: a step naming an
  //    unlisted phase is a dangling reference, and referential integrity beats retention.
  const declaredPhases = flow?.phases;
  const phaseIds = new Set((declaredPhases ?? []).map((phase) => phase.id));
  const rawPhaseEdges: RawEdge[] = [];
  const exitSet = new Set<string>();
  for (const edge of flow?.phaseEdges ?? []) {
    if (edge.from === FLOW_ENTRY || edge.from === FLOW_ABORT || edge.to === FLOW_ABORT) continue;
    if (!phaseIds.has(edge.from)) continue;
    if (edge.to === FLOW_SINK) {
      exitSet.add(edge.from);
      continue;
    }
    if (!phaseIds.has(edge.to)) continue;
    rawPhaseEdges.push({ back: edge.kind === "loop", from: edge.from, to: edge.to });
  }
  const phaseEdges: CreateWorkflowEdge[] = foldPhaseEdges(rawPhaseEdges).map((edge) => ({
    from: boundGraphText(edge.from, CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS),
    to: boundGraphText(edge.to, CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS),
    ...(edge.back ? { back: true as const } : {}),
  }));
  const phaseStreams = boundPhaseStreams(graph, declaredPhases, phaseIds);
  // The upper bound of the edge controls what is sent out, so it is evaluated after the reduction**.
  const phaseVocabularyDropped =
    declaredPhases !== undefined &&
    (declaredPhases.length > CREATE_WORKFLOW_GRAPH_MAX_PHASES ||
      phaseEdges.length > CREATE_WORKFLOW_GRAPH_MAX_PHASE_EDGES ||
      phaseStreams.length > CREATE_WORKFLOW_GRAPH_MAX_PHASE_EDGES);
  truncated = truncated || phaseVocabularyDropped;
  const emitPhases = declaredPhases !== undefined && !phaseVocabularyDropped;

  const boundPhases: CreateWorkflowPhase[] = (declaredPhases ?? []).map((phase) => {
    // Synthesis phase `unphased` has no name (UI localization); empty names are also treated as "unnamed" instead of letting the entire output
    // Parsing failed, same attitude as lane name.
    const name = phase.name ? boundGraphText(phase.name, CREATE_WORKFLOW_GRAPH_MAX_NAME_CHARS) : undefined;
    // `alongside`: other stages that are still running when entering this stage (strand is not joined). Same referential integrity as edge
    // Rules - references pointing to unlisted stages are discarded, self-references are discarded (it is not parallel to itself), deduplication is preserved, and the upper bound is the same
    // Stage table. It doesn't go through foldEdges/reduceOrdering: it's the fact that it's nodes not edges, control doesn't go from there
    // Transferred over, Reduce will treat it as a runs after to cut off the real edge. Moving forward and backward with the vocabulary is automatic
    // ——boundPhases The entire table is loaded only when emitPhases is true.
    const alongside: string[] = [];
    const alongsideSeen = new Set<string>();
    for (const id of phase.alongside ?? []) {
      if (id === phase.id || !phaseIds.has(id) || alongsideSeen.has(id)) continue;
      if (alongside.length >= CREATE_WORKFLOW_GRAPH_MAX_PHASES) break;
      alongsideSeen.add(id);
      alongside.push(boundGraphText(id, CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS));
    }
    return {
      id: boundGraphText(phase.id, CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS),
      ...(name === undefined ? {} : { name }),
      ...(phase.loc === undefined ? {} : { line: phase.loc.line, column: phase.loc.column }),
      ...(alongside.length === 0 ? {} : { alongside }),
      // The stage written in is completed with its blank id; when the stage table of the control flow diagram is not marked, the mark of the stage with the same id is returned to the cause and effect diagram.
      ...fillMark(
        phase,
        graph.phases?.find((candidate) => candidate.id === phase.id),
      ),
    };
  });
  const exits = (declaredPhases ?? [])
    .filter((phase) => exitSet.has(phase.id))
    .map((phase) => boundGraphText(phase.id, CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS));

  const boundLanes: CreateWorkflowLane[] = keptLanes.map((lane) => {
    // An empty name (such as agent("")) violates min(1) of the contract and is treated as "unnamed" instead of failing to parse the entire output.
    const name = lane.name ? boundGraphText(lane.name, CREATE_WORKFLOW_GRAPH_MAX_NAME_CHARS) : undefined;
    const namePattern = boundNamePattern(lane.namePattern);
    return {
      id: boundGraphText(lane.id, CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS),
      ...(name === undefined ? {} : { name }),
      ...(namePattern === undefined ? {} : { namePattern }),
      ...(lane.loc === undefined ? {} : { line: lane.loc.line, column: lane.loc.column }),
    };
  });

  const boundSteps: CreateWorkflowStep[] = steps.map((step) => {
    const lanes = (step.lanes ?? []).filter((lane) => laneIds.has(lane));
    // The label of ask comes from the script literal and may be empty; the contract requires min(1) and returns the step id.
    const label = step.label ? boundGraphText(step.label, CREATE_WORKFLOW_GRAPH_MAX_NAME_CHARS) : step.id;
    const labelPattern = boundNamePattern(step.labelPattern);
    return {
      id: boundGraphText(step.id, CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS),
      kind: step.kind,
      label,
      ...(labelPattern === undefined ? {} : { labelPattern }),
      line: step.loc.line,
      column: step.loc.column,
      lane: boundGraphText(step.lane, CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS),
      ...(lanes.length > 1 ? { lanes } : {}),
      // may-set copy's associated key: the site pointed to here has been replaced by the copy, so it does not participate in the referential integrity above
      // Convergence (that rule governs the edges and nodes pointed to by the sink). The field is optional. If it is omitted, it will not be caught by the schema.
      // Let the real-time overlay silently fail to associate with the instance.
      ...(step.source === undefined
        ? {}
        : { source: boundGraphText(step.source, CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS) }),
      // `phase` must disappear when the entire vocabulary is downgraded. `phase` pointing to an unlisted phase also disappears: with a
      // Cards with phase ids that are not in `phases` are dangling references, and the UI will check for a non-existent phase. Analyzer guarantees
      // "The stage of each issue is the stage of a certain node", so this tightening has zero behavior change under normal input; clipping layer
      // The attitude is still one of self-defense rather than trust in producers.
      ...(emitPhases && step.phase !== undefined && phaseIds.has(step.phase)
        ? { phase: boundGraphText(step.phase, CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS) }
        : {}),
      ...(step.repeat === undefined ? {} : { repeat: step.repeat }),
      // Complete the site written in with the blank id that completes it (docs/dynamic-workflow/presentation.md "Holes on the timeline").
      // It only moves, but does not verify, the blank it points to: that blank has been filled in, is not in `holes`, and is not any node.
      ...fillMark(step),
    };
  });

  // The phase of a card has the same rules as the `phase` of step: the vocabulary is downgraded, or points to an unlisted phase → falls under `unphased`
  // (Contract: `participant.phase` ∈ `phases[].id`, or all `unphased` in `phases` absence). card id
  // Do not change - it is an opaque key, and the transition edge and running state are all associated with it; the implicit module of the UI only looks at the `phase` field.
  const boundParticipants: CreateWorkflowParticipant[] = participants.map((participant) =>
    emitPhases && phaseIds.has(participant.phase)
      ? participant
      : { ...participant, phase: UNPHASED },
  );

  // 5. Open holes (docs/dynamic-workflow/presentation.md「The display contract」): source order,
  //    capped like the phase table. A hole's `phase` follows the step rule — dropped when the
  //    vocabulary went or the phase is unlisted — so the payload never references a phase it
  //    does not carry.
  const openHoles: readonly FlowHole[] = flow?.holes ?? [];
  truncated = truncated || openHoles.length > CREATE_WORKFLOW_GRAPH_MAX_HOLES;
  const holes: CreateWorkflowHole[] = openHoles
    .slice(0, CREATE_WORKFLOW_GRAPH_MAX_HOLES)
    .map((hole) => ({
      siteId: boundGraphText(hole.siteId, CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS),
      name: hole.name
        ? boundGraphText(hole.name, CREATE_WORKFLOW_GRAPH_MAX_NAME_CHARS)
        : hole.siteId,
      type: hole.type ? boundGraphText(hole.type, CREATE_WORKFLOW_GRAPH_MAX_NAME_CHARS) : "unknown",
      ...(emitPhases && hole.phase !== undefined && phaseIds.has(hole.phase)
        ? { phase: boundGraphText(hole.phase, CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS) }
        : {}),
      ...(hole.tail === true ? { tail: true as const } : {}),
    }));

  return {
    steps: boundSteps,
    lanes: boundLanes,
    participants: boundParticipants,
    handoffs,
    ...(emitPhases ? { phases: boundPhases, phaseEdges, exits } : {}),
    ...(emitPhases && phaseStreams.length > 0 ? { phaseStreams } : {}),
    ...(sink.length > 0 ? { sink } : {}),
    ...(holes.length > 0 ? { holes } : {}),
    ...(truncated ? { truncated: true } : {}),
  };
}

/**
 * 6. Stage stream (docs/dynamic-workflow/presentation.md "Streams"): The two future stages strung together by the channel are in
 *    The control flow view is just two strands `alongside` each other, without arrows; the stage quotient of the cause-and-effect diagram has producer →
 *    The `data` side of the consumer (send is written by the container, and for await reads it back). stream = both ends alongside each other
 *    Those `data` edges: Data can only be transferred between two strands that are both alive through a shared container, which is a channel. enter a
 *    The `data` edge of the **not** alongside stage (the writer after the join) is a matter of controlling the arrow, not the flow.
 *    The causal quotient has been reduced by the analyzer. Only referential integrity (unlisted stages, self-loops), alongside filtering and deduplication are done here.
 *    It no longer reduces; it also doesn't advance phaseEdges - the arrow still just says runs after. The upper bound is determined by the caller together with the edge.
 */
function boundPhaseStreams(
  graph: CausalityGraph,
  declaredPhases: ControlFlowGraph["phases"] | undefined,
  phaseIds: ReadonlySet<string>,
): CreateWorkflowStream[] {
  const alongside = new Set<string>();
  for (const phase of declaredPhases ?? []) {
    for (const id of phase.alongside ?? []) {
      alongside.add(`${phase.id}>${id}`);
      alongside.add(`${id}>${phase.id}`);
    }
  }
  const streams: CreateWorkflowStream[] = [];
  const seen = new Set<string>();
  for (const edge of graph.phaseEdges ?? []) {
    if (edge.kind !== "data" || edge.from === edge.to) continue;
    if (!phaseIds.has(edge.from) || !phaseIds.has(edge.to)) continue;
    const key = `${edge.from}>${edge.to}`;
    if (!alongside.has(key) || seen.has(key)) continue;
    seen.add(key);
    streams.push({
      from: boundGraphText(edge.from, CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS),
      to: boundGraphText(edge.to, CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS),
    });
  }
  return streams;
}

/**
 * completion mark (`fill: <Leave blank id>`, the analyzer is marked in the cause and effect diagram Step / Phase with control flow graph FlowPhase (above): first
 * The candidates are moved as they come, and the second candidate (the same ID stage of the cause-and-effect diagram) is moved when the first one is not marked. id is the ASCII generated by analysis, with a limited length
 * Constantly passed.
 */
function fillMark(...nodes: ({ fill?: string } | undefined)[]): { fill?: string } {
  for (const node of nodes) {
    const fill = node?.fill;
    if (fill !== undefined && fill.length > 0) {
      return { fill: boundGraphText(fill, CREATE_WORKFLOW_GRAPH_MAX_ID_CHARS) };
    }
  }
  return {};
}

// Bug prevention: actor name/ask label comes from script string literal (external input), direct slice may be truncated
// UTF-16 surrogate pair; treated the same as result-display's MCP text length limit - the boundary falls at a high position
// After surrogate, half characters are discarded to ensure that the payload can be safely serialized. id is ASCII generated by analysis, and slice is passed identically.
function boundGraphText(value: string, maxChars: number): string {
  const bounded = value.slice(0, maxChars);
  const lastCodeUnit = bounded.charCodeAt(bounded.length - 1);
  return lastCodeUnit >= 0xd800 && lastCodeUnit <= 0xdbff ? bounded.slice(0, -1) : bounded;
}

/**
 * The length limit of the name pattern: the two affixes are both from script literals and are truncated by the same surrogate-safe method.
 *
 * After truncation, there may be no affix left (theoretically the analyzer is guaranteed to be non-empty, but the min(1) of the contract should not depend on the upstream one)
 * Guaranteed) - then the entire field is absent, instead of sending a `{}` to let `.strict()` pass and rendering a lone
 * Ellipsis.
 */
function boundNamePattern(
  pattern: { head?: string; tail?: string } | undefined,
): CreateWorkflowNamePattern | undefined {
  if (pattern === undefined) return undefined;
  const head = pattern.head ? boundGraphText(pattern.head, CREATE_WORKFLOW_GRAPH_MAX_NAME_CHARS) : "";
  const tail = pattern.tail ? boundGraphText(pattern.tail, CREATE_WORKFLOW_GRAPH_MAX_NAME_CHARS) : "";
  if (head === "" && tail === "") return undefined;
  return {
    ...(head === "" ? {} : { head }),
    ...(tail === "" ? {} : { tail }),
  };
}
