import { collapseStatuses, hasPhaseVocabulary } from "./participant-model.js";
import type {
  StepRunStatus,
  StepStatusTable,
  WorkflowCausalityGraphData,
  WorkflowPhaseData,
  WorkflowStepData,
} from "./types.js";

/**
 * Pure selector for stage layer. The stage is a layer of quotient above the diagram:
 * The picture itself is not changed at all here, only steps are divided into buckets according to `Step.phase`. The selectors for the second level (participants and handoffs) are in
 * participant-model.ts; old drill-down filtering (`filterGraphToPhase`) with rosters (`phaseActors`)
 * Step level rendering is retired.
 *
 * No React, no DOM.
 */

export { hasPhaseVocabulary };

/**
 * Phase id → member step, build buckets in the order of `phases` (the order of the stages table is the sequence semantics on the screen).
 * Cross-stage copies are counted as members of the stage in which they are located.
 */
export function phaseMembers(graph: WorkflowCausalityGraphData): Map<string, WorkflowStepData[]> {
  const members = new Map<string, WorkflowStepData[]>(
    (graph.phases ?? []).map((phase) => [phase.id, []]),
  );
  for (const step of graph.steps) {
    if (step.phase === undefined) continue;
    members.get(step.phase)?.push(step);
  }
  return members;
}

/**
 * Refolding of member step status (see `aggregateRunStatuses` for grid): members without entries do not participate, and one entry
 * None = static rendering or the entire site is not observed, returns undefined.
 */
export function collapsePhaseStatus(
  members: readonly WorkflowStepData[],
  statuses: StepStatusTable | undefined,
): StepRunStatus | undefined {
  return collapseStatuses(
    members.map((step) => step.id),
    statuses,
  );
}

/** Get the stage by id; this is used by the viewer and host to get the displayed assets. */
export function findPhase(
  graph: WorkflowCausalityGraphData,
  phaseId: string,
): WorkflowPhaseData | undefined {
  return (graph.phases ?? []).find((phase) => phase.id === phaseId);
}
