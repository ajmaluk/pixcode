// ============================================================
// **Derivation** of actor three-state (a rule for workflowRuns reduction)
// ============================================================
// Live outside the reduce main file, with workflow-runs-concurrency.ts / -phases.ts / -started.ts / -caps.ts
// Same reason (max-lines gate in main file), same discipline: pure functions, no clocks, no I/O.
//
// Why it must be derived: The engine's Boundary C does not emit any actor life cycle events except `actor-created`,
// Therefore, "Is this subagent moving, waiting, and finished?" There is no event to move. It can only be determined by the phase of the node under its name and the run
// The final state is derived. This function must be re-run after each event that changes nodes or run.status.

import type { WorkflowRunActor, WorkflowRunState } from "./workflow-runs.js";

/**
 * Keys are connected with `\0` instead of any printable characters: siteId is a string given by the engine, using `-` or the like will make
 * ("a-1", 2) collides with ("a", "1-2"). (Written in the source code as escaped `\0` instead of bare NUL bytes - same runtime
 * string, but the file is no longer binary in grep's eyes. )
 */
function actorKey(siteId: string, ordinal: number): string {
  return `${siteId}\0${ordinal}`;
}

/**
 * Three-state derivation (docs/dynamic-workflow/concurrency.md "Protocol state"):
 *   Running There are nodes in executing / repairing / nudged (the model request has been issued and is running)
 *   waiting There is a live node (queued / dispatched / waiting), or there is no node yet and the run is not finalized
 *   completed The rest: all nodes have been settled, or the run has finalized (the final state trumps everything else: there is no one in a final run)
 *             Still running or waiting, even if the settled event of a certain node has not had time to fall)
 * `dispatched` belongs to waiting rather than running: it is the short phase of "the session is ready and the first request has not yet been admitted".
 * What is actually running is said by node-executing.
 *
 * The actor whose status has not changed keeps the **reference unchanged** - the key-level increment is first judged according to the reference "has this changed", and a new object is created every time.
 * Each node event will bring the entire actors table online.
 */
export function withDerivedWorkflowActorStatuses(run: WorkflowRunState): WorkflowRunState {
  const executing = new Set<string>();
  const live = new Set<string>();
  const owned = new Set<string>();
  for (const node of run.nodes) {
    if (node.actorSiteId === undefined || node.actorOrdinal === undefined) continue;
    const key = actorKey(node.actorSiteId, node.actorOrdinal);
    owned.add(key);
    switch (node.phase) {
      case "executing":
      case "repairing":
      case "nudged":
        executing.add(key);
        break;
      case "queued":
      case "dispatched":
      case "waiting":
        live.add(key);
        break;
      default:
        break;
    }
  }
  const runLive = run.status === "pending" || run.status === "running";
  return {
    ...run,
    actors: run.actors.map((actor) => {
      const key = actorKey(actor.siteId, actor.ordinal);
      const status: WorkflowRunActor["status"] = !runLive
        ? "completed"
        : executing.has(key)
          ? "running"
          : live.has(key) || !owned.has(key)
            ? "waiting"
            : "completed";
      return actor.status === status ? actor : { ...actor, status };
    }),
  };
}
