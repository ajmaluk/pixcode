import type { WorkflowRunState } from "@pixcode/shared/pixcode-protocol-v4";
import { phaseNameMatches } from "./phase-name.js";
import type { WorkflowCausalityGraphData } from "./types.js";

/**
 * The ownership phase of a runtime instance.
 *
 * Static may-set copies are indexed by phase (`ask#1~phase#3`), and runtime instances carry the same coordinates - the engine is casting
 * ordinal The current phase name (`phaseName`) recorded at that moment. Here, "which display stages does a stamp fall on"
 * A rule is obtained, which is shared by card binding (participant-model.ts) and station observation (timeline-model.ts):
 * A **divide**, not a broadcast.
 */

/** Did this run say anything about stages: Any actor/node is stamped. Neither the old CLI, nor the old run, nor the untagged scripts. */
export function runHasPhaseVocabulary(run: WorkflowRunState | undefined): boolean {
  if (run === undefined) return false;
  return (
    run.actors.some((actor) => actor.phaseName !== undefined) ||
    run.nodes.some((node) => node.phaseName !== undefined)
  );
}

/**
 * The set of vesting stages for a stamp:
 *   - display phase with stamp → name matching (`phaseNameMatches`, truncate the bottom there);
 *   - no stamps and run has vocabulary → display phase of **unnamed** (`unphased` / implicit `workflow`): first token
 *     The previous step analyzer was placed in the nameless `unphased`. "Unmarked ↔ Unnamed" are two sides of the same fact;
 *   - No poke and no vocabulary for run → all stages (today’s behavior).
 * The result of any branch is empty → all stages: It is better to display it repeatedly than to hide a running subagent.
 */
export function phasesOf(
  phaseName: string | undefined,
  graph: WorkflowCausalityGraphData,
  runHasVocabulary: boolean,
): Set<string> {
  const phases = graph.phases ?? [];
  const all = () => new Set(phases.map((phase) => phase.id));
  if (phaseName === undefined && !runHasVocabulary) return all();
  const matched = phases.filter((phase) =>
    phaseName === undefined ? phase.name === undefined : phaseNameMatches(phase.name, phaseName),
  );
  return matched.length === 0 ? all() : new Set(matched.map((phase) => phase.id));
}

/** One-view-once parser: Vocabulary determination and the result of each poke are only counted once (each node must be asked once). */
export interface PhaseBinder {
  phasesOf(phaseName: string | undefined): ReadonlySet<string>;
  /** Does this stamp belong to this station/this card? */
  has(phaseId: string, phaseName: string | undefined): boolean;
}

export function phaseBinder(
  graph: WorkflowCausalityGraphData,
  run: WorkflowRunState | undefined,
): PhaseBinder {
  const vocabulary = runHasPhaseVocabulary(run);
  // The graph itself does not yet have a phase vocabulary (the original graph without markup script, before the implicit phase of UI composition): there are no coordinates to divide,
  // All are counted as belonging - otherwise "the belonging set is always empty" will erase all instances of each card.
  const ungrouped = (graph.phases ?? []).length === 0;
  const cache = new Map<string | undefined, ReadonlySet<string>>();
  const resolve = (phaseName: string | undefined): ReadonlySet<string> => {
    const hit = cache.get(phaseName);
    if (hit !== undefined) return hit;
    const phases = phasesOf(phaseName, graph, vocabulary);
    cache.set(phaseName, phases);
    return phases;
  };
  return {
    has: (phaseId, phaseName) => ungrouped || resolve(phaseName).has(phaseId),
    phasesOf: resolve,
  };
}
