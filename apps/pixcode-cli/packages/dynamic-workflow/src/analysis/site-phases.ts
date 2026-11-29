import type { AnalysisCore } from "./core.js";
import { UNPHASED_ID } from "./constants.js";
import type { ControlFlowGraph } from "./flow-graph.js";

/**
 * Site → Compilation phase table of the birth stage **name** (docs/analysis.md "Phases"; for the engine, see execution-engine.md
 * "Identity: sites, ordinals, phases").
 *
 * The birth stage stamp given by the engine to the instance originally only looked at the "marks recently passed by the script" - that's true under the single-line narrative, but there are two futures
 * After each starts with its own tag and runs concurrently, the second ask issued by a producer after the first await will be poked as
 * The last mark passed is the consumer section. So the stamp was changed to **lexical priority**: the analyzer's timing walk has long been pressed
 * Inline semantics (the helper is inlined to the call point, the callback is placed in the registry, and the future body is placed in the call point). The current status of each issue is recorded.
 * Stage; when all issues of a site (all spawns for actor sites) fall into the same famous stage, that is it
 * The birth stage is consistent with the picture drawn to the user in the confirmation window. falls in both phases (helper called from two places) or only falls in unphased
 * If the site is not included in the table, the engine will return it to the current dynamic stage.
 *
 * Use the trace instead of the projection image as the source: the projection will make a phase copy of the steps across stages, and what is important here is "whether it is unique".
 * Names (not phase ids) are entered into the table because the engine's stamps and `phase-entered` events use the author's original words.
 */
/**
 * run's declaration phase table (`phaseNames` / `holes` of execution-engine.md "run-launched"): control flow projection
 * The **famous** stages in the stage table are named in order - leave blank spaces to stand in their positions by name - plus the subscript table `holes` aligned with them,
 * Indicate which of these are **open spaces** and the sidebar mini-track will draw those stations as dotted lines accordingly. When there is no stage vocabulary list, both lists are
 * Empty array (whereby the submitter leaves the field entirely absent).
 *
 * Same source as `createWorkflowPhaseNames` (contracts) (control flow projected phase table, including marked-only phases),
 * Therefore, the table recalculated after completion is aligned according to the same rule as the table at launch.
 */
export function collectPhaseNames(flow: Pick<ControlFlowGraph, "phases" | "holes"> | undefined): {
  phaseNames: string[];
  holes: number[];
} {
  const phaseNames: string[] = [];
  const holes: number[] = [];
  const open = new Set((flow?.holes ?? []).map((hole) => hole.siteId));
  for (const phase of flow?.phases ?? []) {
    if (phase.name === undefined) continue;
    if (open.has(phase.id)) holes.push(phaseNames.length);
    phaseNames.push(phase.name);
  }
  return { holes, phaseNames };
}

export function collectSitePhases(core: AnalysisCore): ReadonlyMap<string, string> {
  const nameOf = new Map<string, string>();
  for (const phase of core.trace.phases) nameOf.set(phase.id, phase.name);

  const claims = new Map<string, Set<string>>();
  const claim = (site: string, phase: string): void => {
    const set = claims.get(site);
    if (set === undefined) claims.set(site, new Set([phase]));
    else set.add(phase);
  };
  for (const event of core.trace.events) {
    if (event.at === "issue") claim(event.step, event.phase);
    else if (event.at === "actor") claim(event.actor, event.phase);
  }

  const table = new Map<string, string>();
  for (const [site, phases] of claims) {
    if (phases.size !== 1) continue;
    const [phase] = phases;
    if (phase === undefined || phase === UNPHASED_ID) continue;
    const name = nameOf.get(phase);
    if (name !== undefined) table.set(site, name);
  }
  return table;
}
