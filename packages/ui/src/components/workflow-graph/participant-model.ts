import type { WorkflowRunState } from "@pixcode/shared/pixcode-protocol-v4";
import { phaseBinder } from "./instance-phases.js";
import { aggregateRunStatuses, statusOfRunNode } from "./run-status.js";
import {
  IMPLICIT_PHASE_ID,
  MAIN_LANE_ID,
  type StepRunStatus,
  type StepStatusTable,
  type WorkflowCausalityGraphData,
  type WorkflowHandoffData,
  type WorkflowParticipantData,
  type WorkflowPhaseData,
} from "./types.js";

/**
 * Pure selector for actor layer.
 *
 * The `participants` of the payload are already in the **handoff sequence** arranged by the analyzer (the first one is the starter), and the `handoffs` are already
 * Reduced; here we only do bucketing, state folding, counting, and two UI own things:
 *   - Unmarked script synthesis with an implicit phase (`withImplicitPhase`) allows the board to have only one drawing method;
 *   - During operation, split the `many` card according to the real instance, narrow the member card according to ordinal, bind a single card to its only instance or in
 *     The same is true for multiple instances (`liveParticipantView`).
 *
 * No React, no DOM: both the projection layer and components consume it, and the test can be adjusted directly.
 */

export { IMPLICIT_PHASE_ID };

/** The only judgment for view switching used to be it; now it only answers "Does this picture need to be synthesized in the implicit stage?" */
export function hasPhaseVocabulary(graph: WorkflowCausalityGraphData): boolean {
  return graph.phases !== undefined && graph.phases.length > 0;
}

/**
 * Script without `phase()` tag → an implicit module: the phase table has only `workflow` (no name, UI localized to
 * "Workflow"), there is no stage edge, the control flow reaches normal completion if and only if the script has a return object; each step and each card
 * fall under it (the `unphased` given to them by the analyzer is just a placeholder for "no phase", and the card id remains unchanged).
 * Graphs with vocabularies are returned unchanged (reference equality, memo friendly).
 */
export function withImplicitPhase(graph: WorkflowCausalityGraphData): WorkflowCausalityGraphData {
  if (hasPhaseVocabulary(graph)) return graph;
  return {
    ...graph,
    exits: graph.sink !== undefined && graph.sink.length > 0 ? [IMPLICIT_PHASE_ID] : [],
    participants: graph.participants.map((participant) => ({
      ...participant,
      phase: IMPLICIT_PHASE_ID,
    })),
    phaseEdges: [],
    phases: [{ id: IMPLICIT_PHASE_ID }],
    steps: graph.steps.map((step) => ({ ...step, phase: IMPLICIT_PHASE_ID })),
  };
}

/**
 * Participants in a phase, maintaining load order (= handover order). The main agent's lane (`main`) does not count: its only step is an open space,
 * The blank space itself is a stop (presentation.md "Pills").
 *
 * Reason for repair (2026-09-29 testfield actual test): The analyzer puts the open space in the stage containing the `hole()` call and sends a
 * Participants in the `main` lane; hand it over here as it is, and the timeline will draw it as an unnamed sub-agent, with an extra "unnamed sub-agent" at that station.
 */
export function participantsOfPhase(
  graph: WorkflowCausalityGraphData,
  phaseId: string,
): WorkflowParticipantData[] {
  return graph.participants.filter(
    (participant) => participant.phase === phaseId && participant.lane !== MAIN_LANE_ID,
  );
}

export function participantById(
  graph: WorkflowCausalityGraphData,
  id: string,
): WorkflowParticipantData | undefined {
  return graph.participants.find((participant) => participant.id === id);
}

/** Intersecting edges with both ends in the given set (edges inside the stage). */
export function handoffsWithin(
  graph: WorkflowCausalityGraphData,
  ids: ReadonlySet<string>,
): WorkflowHandoffData[] {
  return graph.handoffs.filter((edge) => ids.has(edge.from) && ids.has(edge.to));
}

export function handoffsAround(
  graph: WorkflowCausalityGraphData,
  id: string,
): { incoming: WorkflowHandoffData[]; outgoing: WorkflowHandoffData[] } {
  return {
    incoming: graph.handoffs.filter((edge) => edge.to === id),
    outgoing: graph.handoffs.filter((edge) => edge.from === id),
  };
}

/** Counting materials for card sub-rows: ask number and workspace read number (a card will only have one of them non-zero). */
export interface ParticipantCounts {
  asks: number;
  reads: number;
}

export function participantCounts(
  graph: WorkflowCausalityGraphData,
  participant: WorkflowParticipantData,
): ParticipantCounts {
  const kinds = new Map(graph.steps.map((step) => [step.id, step.kind]));
  let asks = 0;
  let reads = 0;
  for (const id of participant.steps) {
    const kind = kinds.get(id);
    // Leaving your site blank (a kind of `hole`) is not ask: there is no code there yet.
    if (kind === "hole") continue;
    if (kind === "world-read") reads += 1;
    else asks += 1;
  }
  return { asks, reads };
}

/** Any step with `repeat` ⇒ The card shows repeated primitives (the self-loop disappears at the participant granularity, which is the clue it leaves behind). */
export function participantRepeats(
  graph: WorkflowCausalityGraphData,
  participant: WorkflowParticipantData,
): boolean {
  const repeating = new Set(
    graph.steps.filter((step) => step.repeat !== undefined).map((step) => step.id),
  );
  return participant.steps.some((id) => repeating.has(id));
}

/**
 * Folding of multiple step states: Collect the status of steps with **entries** under their names and hand them over to `aggregateRunStatuses`
 * (The only fold, see the grid there). Steps without entries do not participate - they are sites where control flow has not yet passed, not queued ones.
 * Node; not having an entry (or rendering statically) returns undefined. Card, station, and viewer title lights are shared among three places.
 */
export function collapseStatuses(
  stepIds: readonly string[],
  statuses: StepStatusTable | undefined,
): StepRunStatus | undefined {
  if (statuses === undefined) return undefined;
  const values: StepRunStatus[] = [];
  for (const id of stepIds) {
    const status = statuses[id];
    if (status !== undefined) values.push(status);
  }
  return aggregateRunStatuses(values);
}

/**
 * Status of a card: The coverage value narrowed by instance given in the real-time view takes precedence (member card/split instance card),
 * Otherwise it is collapsed by its step.
 */
export function participantStatus(
  participant: WorkflowParticipantData,
  statuses: StepStatusTable | undefined,
  participantStatuses?: Record<string, StepRunStatus>,
): StepRunStatus | undefined {
  return participantStatuses?.[participant.id] ?? collapseStatuses(participant.steps, statuses);
}

/** In which other phases does the same lane appear (the "also in" line in the inspector). */
export function participantAlsoIn(
  graph: WorkflowCausalityGraphData,
  participant: WorkflowParticipantData,
): WorkflowPhaseData[] {
  const phases = new Set(
    graph.participants
      .filter((other) => other.lane === participant.lane && other.phase !== participant.phase)
      .map((other) => other.phase),
  );
  return (graph.phases ?? []).filter((phase) => phases.has(phase.id));
}

/** Split instance card id: `${participant.id}@${ordinal}`. */
export function instanceCardId(participantId: string, ordinal: number): string {
  return `${participantId}@${ordinal}`;
}

/**
 * Example under one card name:
 * The respective one of the split instance cards (`many` card, multi-instance single card), or the one bound to the original card
 * (There is exactly one instance of a single card, the i-th member card). The name is the valid name issued by the engine, and it is pronounced first on the card.
 */
export interface ParticipantInstance {
  /** Participant ID before splitting (this card's own ID when binding). */
  participant: string;
  ordinal: number;
  name?: string;
  /**
   * The original card is bound instead of split: the card id remains unchanged, and the labeling rules remain unchanged (the member card is still `#i`, and the single card has no label)——
   * The runtime name is not visually marked. Absent = split instance card, labeled `#ordinal`.
   */
  bound?: true;
}

export interface LiveParticipantView {
  /** Graph where actors and handoffs have been split by instance; without run, it is the input graph (reference equality). */
  graph: WorkflowCausalityGraphData;
  /** The card status after narrowing by instance (member card, instance card); the remaining cards are folded by step. */
  participantStatuses: Record<string, StepRunStatus>;
  /** instance card id → identity. */
  instances: Record<string, ParticipantInstance>;
}

/**
 * Live view
 *
 *  - `many` card: Each actor instance that has appeared on the lane has a card, and the original card is copied to each instance card at the handover edge;
 *    When the instance has not yet appeared, the original one is retained (the state is collapsed by step).
 *  - Single card: There is exactly one instance in the lane → the original card is bound to it (the id remains unchanged, the state is still folded by step, but the name is changed);
 *    Two or more → Same splitting path as `many` - runtime cardinality trumps static cardinality.
 *  - member card (literal radix expansion): the i-th member corresponds to the i-th instance in this lane sorted by ordinal, bind it,
 *    The status only looks at the node of that instance; the instance does not appear → pending, not bound. Instances with extra `of` will not be stuck.
 *  - There are no instances on the synthetic lanes such as the workspace, so it cannot be stuck.
 *
 * The node is pressed by `(siteId ∈ card's site, actorSiteId === lane, actorOrdinal === ordinal, card's stage ∈
 * phasesOf(node))` narrow; site taken `step.source ?? step.id`(may-set The copy reported is the site id,and
 * The associated keys of run-status.ts have the same origin). The instance is present but there is no node on its site → pending: the instance is observed
 * The fact is that it just hasn't moved at this station yet (folding itself only says undefined for the empty set, and the solution to the absence is the thing here).
 *
 * "Instance binding": The instance claimed by a card is no longer the instance on the entire lane - the same site is k
 * When re-entering a stage, k cards share a lane, and claiming by lane is a broadcast (all 100 cards are listed at each station). See
 * {@link instancesOfCard}.
 */
export function liveParticipantView(
  graph: WorkflowCausalityGraphData,
  run: WorkflowRunState | undefined,
): LiveParticipantView {
  if (run === undefined) return { graph, instances: {}, participantStatuses: {} };
  const siteOf = new Map(graph.steps.map((step) => [step.id, step.source ?? step.id]));
  const binder = phaseBinder(graph, run);
  const sitesOf = (participant: WorkflowParticipantData) =>
    new Set(participant.steps.map((id) => siteOf.get(id) ?? id));
  const index = runIndex(run);
  /**
   * Examples under the name of this card: There is a node left on the lane at **this card's station**, and the stamp of the node falls on the stage of this card
   * actor; for actors that do not have a node on these sites (they have been built but have not been asked, or have not reached this site), click on it
   * **Own birth stamp** returns to its place. `phasesOf` in unstamped run always refers to all phases, and the two together are exactly today's
   * "By lane" - the old run remains unchanged byte by byte.
   *
   * Run the lane index instead of rescanning `run.nodes` for each card: see {@link runIndex}. The entire lane is sorted only once.
   * The same order as the original "filter first and then sort" - the sorting is stable and the filtering preserves the order.
   */
  const instancesOfCard = (participant: WorkflowParticipantData, sites: ReadonlySet<string>) => {
    const claimed: WorkflowRunState["actors"][number][] = [];
    for (const actor of index.actorsBySite.get(participant.lane) ?? []) {
      let seen = false;
      let here = false;
      for (const node of index.nodesByActor.get(actorKey(participant.lane, actor.ordinal)) ?? []) {
        if (!sites.has(node.siteId)) continue;
        seen = true;
        if (binder.has(participant.phase, node.phaseName)) {
          here = true;
          break;
        }
      }
      if (here || (!seen && binder.has(participant.phase, actor.phaseName))) claimed.push(actor);
    }
    return claimed;
  };
  const statusFor = (
    participant: WorkflowParticipantData,
    ordinal: number,
    sites: ReadonlySet<string>,
  ): StepRunStatus => {
    const values: StepRunStatus[] = [];
    for (const node of index.nodesByActor.get(actorKey(participant.lane, ordinal)) ?? []) {
      if (!sites.has(node.siteId) || !binder.has(participant.phase, node.phaseName)) continue;
      values.push(statusOfRunNode(node));
    }
    return aggregateRunStatuses(values) ?? "pending";
  };

  const participants: WorkflowParticipantData[] = [];
  const replacements = new Map<string, string[]>();
  const participantStatuses: Record<string, StepRunStatus> = {};
  const instances: Record<string, ParticipantInstance> = {};
  let changed = false;
  for (const participant of graph.participants) {
    const sites = sitesOf(participant);
    const actors = instancesOfCard(participant, sites);
    if (participant.member !== undefined) {
      const actor = actors[participant.member.index];
      participantStatuses[participant.id] =
        actor === undefined ? "pending" : statusFor(participant, actor.ordinal, sites);
      if (actor !== undefined) instances[participant.id] = boundInstance(participant.id, actor);
      participants.push(participant);
      continue;
    }
    if (participant.many !== true && actors.length === 1) {
      instances[participant.id] = boundInstance(participant.id, actors[0]!);
      participants.push(participant);
      continue;
    }
    if (participant.many === true || actors.length > 1) {
      if (actors.length === 0) {
        participants.push(participant);
        continue;
      }
      changed = true;
      const ids: string[] = [];
      for (const actor of actors) {
        const id = instanceCardId(participant.id, actor.ordinal);
        const { many: _many, ...rest } = participant;
        participants.push({ ...rest, id });
        participantStatuses[id] = statusFor(participant, actor.ordinal, sites);
        instances[id] = {
          ordinal: actor.ordinal,
          participant: participant.id,
          ...(actor.name === undefined ? {} : { name: actor.name }),
        };
        ids.push(id);
      }
      replacements.set(participant.id, ids);
      continue;
    }
    participants.push(participant);
  }
  if (!changed) return { graph, instances, participantStatuses };

  const handoffs: WorkflowHandoffData[] = [];
  for (const edge of graph.handoffs) {
    const froms = replacements.get(edge.from) ?? [edge.from];
    const tos = replacements.get(edge.to) ?? [edge.to];
    for (const from of froms) for (const to of tos) handoffs.push({ ...edge, from, to });
  }
  return { graph: { ...graph, handoffs, participants }, instances, participantStatuses };
}

/**
 * The key is connected with `\0`, which is the same as the shared `workflow-runs-actor-status.ts` for the same reason: the siteId is given by the engine
 * Arbitrary strings with printable delimiters such as `-` will cause ("a-1", 2) to collide with ("a", "1-2").
 */
function actorKey(siteId: string, ordinal: number): string {
  return `${siteId}\0${ordinal}`;
}

interface RunIndex {
  /** `actorKey` → the node under the instance name, keeping the order of `run.nodes`. */
  nodesByActor: ReadonlyMap<string, WorkflowRunState["nodes"][number][]>;
  /** lane → actors in this lane, ordered by ascending ordinal (claim order). */
  actorsBySite: ReadonlyMap<string, WorkflowRunState["actors"][number][]>;
}

/**
 * Two indexes are built once per view (docs/dynamic-workflow/presentation.md "The timeline model"
 * Cost segment). Without them, each instance card must rescan `run.nodes` to collect its own state - the table limit is 1024
 * Instances × 1024 nodes, that is, one million comparisons per frame (actually measured 14ms/time, and the card and details page are built once each).
 * Modeling after indexing is linear in actors + nodes.
 *
 * Nodes without actors (world-read) and old loads without ordinal are not indexed: original filter conditions
 * `node.actorSiteId === lane && node.actorOrdinal === ordinal` Make them false, discarding the equivalent.
 */
function runIndex(run: WorkflowRunState): RunIndex {
  const nodesByActor = new Map<string, WorkflowRunState["nodes"][number][]>();
  for (const node of run.nodes) {
    if (node.actorSiteId === undefined || node.actorOrdinal === undefined) continue;
    const key = actorKey(node.actorSiteId, node.actorOrdinal);
    const bucket = nodesByActor.get(key);
    if (bucket === undefined) nodesByActor.set(key, [node]);
    else bucket.push(node);
  }
  const actorsBySite = new Map<string, WorkflowRunState["actors"][number][]>();
  for (const actor of run.actors) {
    const bucket = actorsBySite.get(actor.siteId);
    if (bucket === undefined) actorsBySite.set(actor.siteId, [actor]);
    else bucket.push(actor);
  }
  for (const actors of actorsBySite.values()) actors.sort((a, b) => a.ordinal - b.ordinal);
  return { actorsBySite, nodesByActor };
}

function boundInstance(
  participantId: string,
  actor: WorkflowRunState["actors"][number],
): ParticipantInstance {
  return {
    bound: true,
    ordinal: actor.ordinal,
    participant: participantId,
    ...(actor.name === undefined ? {} : { name: actor.name }),
  };
}
