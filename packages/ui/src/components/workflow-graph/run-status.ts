import type {
  WorkflowRunActor,
  WorkflowRunNode,
  WorkflowRunState,
} from "@pixcode/shared/pixcode-protocol-v4";
import { phaseBinder } from "./instance-phases.js";
import {
  isSyntheticLaneId,
  type StepRunStatus,
  type StepStatusTable,
  type WorkflowCausalityGraphData,
} from "./types.js";

/**
 * Pure selector for live overlay view (live view v1).
 *
 * This view is deliberately not expanded into an instance diagram: it is the static cause-and-effect diagram when submitted, with a layer of state decoration added. The strongest property obtained from this is
 * **The set of nodes and edges of the graph never changes during runtime** - rank is monotonic and non-rearranged by construction, since superposition never places cards.
 * There is only one cost, and only this one: one static step corresponds to N runtime instances (loop/fan-out),
 * Therefore, the state must collapse. "The third round failed, and the fourth round is running." This is a sentence that cannot be said by a single card.
 */
export interface WorkflowRunOverlay {
  /**
   * The state indexed by step id on the graph. Partial table: step with no observed instances **no entries**. "Every step has value"
   * It was a promise to the React Flow board (every card would be decorated); after the board was retired no consumers wanted it, and it made
   * "Never ran" and "Queue" share the same `pending`.
   */
  statuses: StepStatusTable;
  /** Whether the sorting edge starting from the running step is animated. */
  animatedEdges: boolean;
}

/**
 * Engine Phase → Four-valued `StepRunStatus`.
 *
 * The vocabulary is written according to the events actually issued by the engine: queued / dispatched / executing / waiting / repairing / nudged /
 * settled. `executing` / `waiting` are driver observations:
 * The model request is actually issued/waiting for a process-level slot or backoff.
 *
 * The classification of queued / dispatched / waiting into pending is intentional: these three paragraphs are "no request has been run on the provider yet"——
 * FIFO and per-run capped waits, sessions ready but first request not yet admitted, gate queuing or backoff. What's really happening is said by executing.
 */
export function statusOfRunNode(node: WorkflowRunNode): StepRunStatus {
  switch (node.phase) {
    case "executing":
    case "repairing":
    case "nudged":
      return "running";
    case "settled":
      // Failure and cancellation are both drawn as failed (the two have different semantics in the journal, but the overlay view only uses a four-value vocabulary).
      // Outcome is not reachable in the engine by default (settled must contain outcome); when it does appear, it will be treated as "Ended".
      // Because lying about pending (not started) is worse than missing one color, and lying about failed will cause false alarms.
      return node.outcome === "failed" || node.outcome === "cancelled" ? "failed" : "done";
    default:
      return "pending";
  }
}

/**
 * Unique folding: multiset of instance states → one state.
 *
 *   - Empty set → `undefined`. Absence is not a state, and folding does not create one out of thin air; the consumer resolves the absence according to the control flow.
 *   - either running → running. **Deliberately prioritizing failed**: What readers need to know most is "Is it still moving?"
 *   - Both settled and queued → running: started, not finished. The old rules read it as pending ("not started yet"),
 *     It's the same confusion with a different outfit.
 *   - All queued → pending.
 *   - All settlement: any failed → failed, otherwise done.
 *
 * All four items are judged by any, so folding by site first and then by participant has the same result as folding directly by instance - the two-level folding will not drift.
 * The input can be either instance status (`statusOfRunNode`) or site status (the output of this function), with the same vocabulary.
 */
export function aggregateRunStatuses(
  statuses: readonly StepRunStatus[],
): StepRunStatus | undefined {
  if (statuses.length === 0) return undefined;
  if (statuses.includes("running")) return "running";
  const queued = statuses.includes("pending");
  const settled = statuses.some((status) => status === "done" || status === "failed");
  if (queued) return settled ? "running" : "pending";
  return statuses.includes("failed") ? "failed" : "done";
}

/**
 * The closing status of a card. `lane` is only available on copies of the may-set expansion - it is the **all** claim of this card
 * ("This time ask may run in this lane"), so instances in other lanes have nothing to do with it. `phase` is copied in stages
 * The same claim ("This time the ask was issued in this stage"): instances born in other stages have nothing to do with it.
 */
interface OverlayTarget {
  instances: StepRunStatus[];
  lane?: string;
  phase?: string;
}

export function workflowRunOverlay(
  run: WorkflowRunState | undefined,
  graph: WorkflowCausalityGraphData,
): WorkflowRunOverlay {
  // Without run, it is static rendering: returning an empty table instead of a full pending table, allowing the component to maintain the appearance of "zero runtime data".
  if (!run) return { statuses: {}, animatedEdges: false };

  // The associated key is **site id**, not card id: may-set. After the lane is expanded, one site corresponds to one card for each candidate lane.
  // The site after the phase copy corresponds to one card in each claiming stage (`ask#1~phase#3`); `source` notes the site expanded from,
  // Both copies are narrowed according to it, and then each is narrowed according to its own opinion - the lane copy is according to the actor lane, and the stage copy is according to the birth stage of the instance.
  // (`phaseName`, the same `phaseBinder` as the card binding and station observation). Missing the last one, a shared helper
  // When a batch of sub-agents are dispatched from each of the five stages, the lights of the first batch of five stations will all light up.
  const byStepId = new Map<string, StepRunStatus[]>();
  const targetsBySiteId = new Map<string, OverlayTarget[]>();
  for (const step of graph.steps) {
    const instances: StepRunStatus[] = [];
    byStepId.set(step.id, instances);
    // Step without source **does not do** lane narrowing: >4 candidate (or including unknown) single card for rollback is drawn in lanes[0],
    // Instances may fall in any of the candidate lanes, and the narrowing will permanently extinguish such cards.
    const target: OverlayTarget = {
      instances,
      ...(step.source === undefined ? {} : { lane: step.lane }),
      ...(step.phase === undefined ? {} : { phase: step.phase }),
    };
    const siteId = step.source ?? step.id;
    const targets = targetsBySiteId.get(siteId);
    if (targets === undefined) targetsBySiteId.set(siteId, [target]);
    else targets.push(target);
  }

  const binder = phaseBinder(graph, run);
  for (const node of run.nodes) {
    // Site ids that do not exist in the graph are ignored: superposition will never add or delete nodes.
    const targets = targetsBySiteId.get(node.siteId);
    if (targets === undefined) continue;
    const status = statusOfRunNode(node);
    for (const target of targets) {
      // ActorSiteId Absence of instances into **all** copies of the site: degenerated into an over-lighting of the old card, rather than a dead map -
      // Liveness clues would rather light up one more square than not light up at all.
      const belongsToOtherLane =
        target.lane !== undefined &&
        node.actorSiteId !== undefined &&
        node.actorSiteId !== target.lane;
      if (belongsToOtherLane) continue;
      // The same is true for the birth stage: instances without stamps (old runs, born before marking) are returned by binder according to existing rules - runs without vocabulary
      // Falling all stages, degenerating into today's over-lighting, rather than lights-out.
      const belongsToOtherPhase =
        target.phase !== undefined && !binder.has(target.phase, node.phaseName);
      if (belongsToOtherPhase) continue;
      target.instances.push(status);
    }
  }

  const statuses: StepStatusTable = {};
  let anyRunning = false;
  for (const [stepId, instanceStatuses] of byStepId) {
    const status = aggregateRunStatuses(instanceStatuses);
    if (status === undefined) continue;
    statuses[stepId] = status;
    if (status === "running") anyRunning = true;
  }

  return { statuses, animatedEdges: anyRunning };
}

/**
 * Lane → Actor instance in this lane (transcript drill-down of phase 5: single instance is opened directly, multi-instance pop-up selector).
 *
 * The lane site id is the identity, and the display name is just the display (following the naming contract of causality-graph).
 * `workspace` and `unknown` are synthetic lanes. There is no session on them, so they always return empty——world-read step
 * Therefore, there is only a selected state and no drill-down.
 */
export function workflowRunActorsForLane(
  run: WorkflowRunState | undefined,
  laneId: string,
): WorkflowRunActor[] {
  if (!run || isSyntheticLaneId(laneId)) return [];
  return run.actors
    .filter((actor) => actor.siteId === laneId)
    .sort((left, right) => left.ordinal - right.ordinal);
}
