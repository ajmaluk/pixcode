import type { WorkflowRunState } from "@pixcode/shared/pixcode-protocol-v4";
import type { PhaseBinder } from "@/components/workflow-graph/instance-phases.js";
import { phaseNameMatches } from "@/components/workflow-graph/phase-name.js";
import type { WorkflowCausalityGraphData } from "@/components/workflow-graph/types.js";

/**
 * Things observed in one stop (docs/dynamic-workflow/presentation.md "The timeline model" "Past six
 * "participants"): The instances that fall on this site, plus the **off-table** entries that are bound to be spent on this site.
 *
 * Live outside the timeline model for the same reason as timeline-bands.ts (the max-lines gate of the main file), and the same discipline:
 * Pure functions, no React, no DOM, no time.
 */

export interface ObservedPhase {
  visited: boolean;
  rounds: number;
  settled: number;
  observed: number;
  /** The control flow has entered this station (its entry record is in `run.phases`). */
  entered: boolean;
}

/**
 * Those that cannot be listed by reduction (`run.unlistedByPhase`, presentation.md "Reduction"). `actors` is the stop
 * Sub-agents who are born and are not present at the moment - those who were rejected at birth, those who were eliminated while queuing, and those who were eliminated after running are counted. They have no pills,
 * No face, no transcription; `settled` is known to have run out, `failed ⊆ settled`; `nodesSettled` is recorded in this cell
 * The number of settled **nodes** outside the table. Absent = Nothing missing at this stop.
 */
export interface StationUnlisted {
  actors: number;
  settled: number;
  failed: number;
  nodesSettled: number;
}

/**
 * The box outside the table is returned according to the birth stage stamp: the same `phaseBinder` as the pill binding and station observation - one division, not
 * One broadcast. The cell without `phaseName` therefore falls on the unnamed station (same rule as the unstamped instance), rather than out of thin air
 * Pick a stop. The two re-entry stations with the same name each get one copy, which is consistent with the node's algorithm.
 */
export function stationUnlisted(
  run: WorkflowRunState | undefined,
  binder: PhaseBinder,
  phaseId: string,
): StationUnlisted | undefined {
  const buckets = run?.unlistedByPhase;
  if (buckets === undefined) return undefined;
  const total: StationUnlisted = { actors: 0, failed: 0, nodesSettled: 0, settled: 0 };
  for (const bucket of buckets) {
    if (!binder.has(phaseId, bucket.phaseName)) continue;
    total.actors += bucket.actors;
    // The zeroed subkeys are absent online: absent refers to "zero", not "don't know" - those that have not yet been completed are therefore left in pending.
    total.settled += bucket.actorsSettled ?? 0;
    total.failed += bucket.actorsFailed ?? 0;
    total.nodesSettled += bucket.settled;
  }
  return total.actors === 0 && total.settled === 0 && total.nodesSettled === 0 ? undefined : total;
}

type WorkflowRunPhaseEntry = NonNullable<WorkflowRunState["phases"]>[number];

/**
 * One-stop entry record: associated by name (`phaseNameMatches`, docs/dynamic-workflow/presentation.md
 * Postscript 2026-09-05; rule 2026-09-09 draws phase-name.ts, which is shared with instance binding). The same 128 words
 * There may be two records under the prefix, the more accurate one takes precedence.
 */
export function phaseEntryFor(
  run: WorkflowRunState | undefined,
  name: string | undefined,
): WorkflowRunPhaseEntry | undefined {
  const entries = run?.phases;
  if (entries === undefined || name === undefined) return undefined;
  return (
    entries.find((entry) => entry.name === name) ??
    entries.find((entry) => phaseNameMatches(name, entry.name))
  );
}

/**
 * Site collection: `source ?? id` of member step - the may-set copy reports the site id, which is the same as that of run-status.ts
 * The associated key has the same origin; missing `source` will make the copy station never arrive.
 */
export function siteIdsOf(
  steps: readonly WorkflowCausalityGraphData["steps"][number][],
): Set<string> {
  return new Set(steps.map((step) => step.source ?? step.id));
}

/**
 * Observed nodes at one station: The same station is not enough - when the same station is re-entered by k stages, k cards share the station ID, and the node must also
 * According to the birth stamp of the instance, it falls to this station (`belongs`, postscript 2026-09-09 "Observation of the station"), otherwise visited / rounds /
 * fraction is falsely increased by k times.
 */
export function observePhase(
  run: WorkflowRunState | undefined,
  siteIds: ReadonlySet<string>,
  entry: WorkflowRunPhaseEntry | undefined,
  belongs: (node: WorkflowRunState["nodes"][number]) => boolean,
  unlisted: StationUnlisted | undefined,
): ObservedPhase {
  const result: ObservedPhase = {
    entered: false,
    observed: 0,
    rounds: 0,
    settled: 0,
    visited: false,
  };
  if (run === undefined) return result;
  for (const node of run.nodes) {
    if (!siteIds.has(node.siteId) || !belongs(node)) continue;
    result.visited = true;
    result.observed += 1;
    if (node.ordinal > result.rounds) result.rounds = node.ordinal;
    if (node.phase === "settled") result.settled += 1;
  }
  // Settled **node** outside the table: the numerator and denominator are raised together. They did run, but the details stopped at the boundary - undercounting the denominator would make
  // "300/300" becomes "1/1", which is a lie; visited / rounds does not move, those two are talking about control flow.
  result.observed += unlisted?.nodesSettled ?? 0;
  result.settled += unlisted?.nodesSettled ?? 0;
  // Entry record: visited = there is a node at this station ∨ The control flow has entered; the round is the larger of the two (the second round of the single-stage loop
  // Counted by nodes, the second round of zero member stations is only known by entry records).
  if (entry !== undefined) {
    result.entered = true;
    result.visited = true;
    if (entry.rounds > result.rounds) result.rounds = entry.rounds;
  }
  return result;
}
