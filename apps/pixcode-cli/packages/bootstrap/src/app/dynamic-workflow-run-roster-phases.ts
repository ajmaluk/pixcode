// ============================================================
// **Stage table** of situation cross-section: declared site + visited site
// ============================================================
// The name and phase read the same reduction in the run panel.
// Status (`run.phaseNames` / `run.phases` / `run.currentPhase` / `run.nodes`), what is read at all times is
// Event index - the division of labor on both sides is the same as what is written in the -roster-events.ts file header.
//
// Why does the node count take **reduced state** instead of journal's node row: phase coordinate (`phaseName`) only lives in reduced state
// (The engine only stamps the birth event, there is no such column in the row), taking the row to join will only combine the nodes that cannot be accommodated in the reduction state
// Throw it away; and the reduction state still contains queued nodes that have not yet been executed, which is what counts in "how many are running at the current stage".

import type { DynamicWorkflowRunPhaseView } from "@pixcode/contracts";
import type { NodeRecord } from "@pixcode/dynamic-workflow";
import type { WorkflowRunNode, WorkflowRunState } from "@pixcode/shared/pixcode-protocol-v4";
import { instanceKey, type RosterEventIndex } from "./dynamic-workflow-run-roster-events.js";
import { NODE_ROW_RUNNING } from "./dynamic-workflow-run-roster-subagents.js";

/** Nodes other than world-read / world-run are marked as ask: `kind` is only carried on birth events, and is unknown if it is absent. */
const WORLD_NODE_KIND = "world-read";

/**
 * Stage table: The declared stages in declaration order, followed by those "entered but not declared" (in the order of first entry).
 *
 * **If the script is not declared and no one is entered, the entire script will return undefined**: In that case, there is no such thing as a stage in run.
 * Posting an empty array reads like "the stage table is empty", which is another sentence.
 */
export function buildPhaseViews(input: {
  run: WorkflowRunState | undefined;
  index: RosterEventIndex;
  terminal: boolean;
  /** Node row. The stop event settles all the nodes in the reduction state, and in the final state only the "not finished" lines are still remembered. */
  rows: readonly NodeRecord[];
}): DynamicWorkflowRunPhaseView[] | undefined {
  const { run, index, terminal, rows } = input;
  const declared = run?.phaseNames ?? [];
  const entered = run?.phases ?? [];
  if (declared.length === 0 && entered.length === 0) return undefined;

  const names = [...declared];
  const seen = new Set(declared);
  for (const phase of entered) {
    if (seen.has(phase.name)) continue;
    seen.add(phase.name);
    names.push(phase.name);
  }

  const nodes = run?.nodes ?? [];
  // Only the reduction status was seen here: the roster said the subagent was unfinished, `nodes_running=1`, but the stage it was in said done.
  const leftoverRows = new Set(
    terminal
      ? rows
          .filter((row) => row.status === NODE_ROW_RUNNING)
          .map((row) => instanceKey(row.siteId, row.ordinal))
      : [],
  );
  const isOpen = (node: WorkflowRunNode) =>
    node.phase !== "settled" || leftoverRows.has(instanceKey(node.siteId, node.ordinal));
  return names.map((name) => {
    const rounds = entered.find((phase) => phase.name === name)?.rounds ?? 0;
    const owned = nodes.filter((node) => node.phaseName === name);
    const running = owned.filter(isOpen).length;
    const settled = owned.length - running;
    const trace = index.phases.get(name);
    return {
      name,
      state: phaseStateOf({
        rounds,
        terminal,
        open: owned.filter(isOpen),
        isCurrent: run?.currentPhase === name,
      }),
      rounds,
      nodesSettled: settled,
      nodesRunning: running,
      ...(trace?.enteredAt === undefined ? {} : { enteredAt: trace.enteredAt }),
      ...(trace?.exitedAt === undefined ? {} : { exitedAt: trace.exitedAt }),
    };
  });
}

/**
 * The situation of a phase (see the four words of `DynamicWorkflowRunPhaseState`).
 *
 * `unfinished` **Only true for the final state run**: When run is still alive, a flying ask in a non-current stage is a parallel branch
 * It's normal, not unfinished - there are a few of it flying, `nodesRunning` has said it truthfully.
 */
function phaseStateOf(input: {
  rounds: number;
  terminal: boolean;
  /** Nodes that have not yet been settled at this stage. */
  open: readonly WorkflowRunNode[];
  isCurrent: boolean;
}): DynamicWorkflowRunPhaseView["state"] {
  const { rounds, terminal, open, isCurrent } = input;
  if (rounds === 0) return "ahead";
  if (terminal) {
    return open.some((node) => node.kind !== WORLD_NODE_KIND) ? "unfinished" : "done";
  }
  return isCurrent ? "current" : "done";
}
