// ============================================================
// **Task and progress readings** for a single ask: node-queued's instructionsHead plus the
// three node-progress counters
// ============================================================
// Lives outside the main reducer file, for the same reason as workflow-runs-phases.ts: the
// main file's max-lines gate.
//
// These keys answer questions the phase cannot: an ask can sit on `executing` for ten
// minutes, and the phase alone cannot tell "working on a long task" from "already dead".
// `turn` / `toolCalls` / `lastTool` are that dividing line, while `instructionsHead`
// answers "what was this subagent dispatched to do".
//
// Two structural facts that are easy to trip over:
//   1. Reduction **rebuilds the whole node object** on every `node-*` event (only kind /
//      actor ref / phaseName are carried forward from previousNode). So these four keys must
//      be carried explicitly -- otherwise the next lifecycle event after `node-progress`
//      wipes the reading that was just written.
//   2. An ask has **two birth events**: `node-queued`, and `node-settled { cached: true }`
//      emitted directly on a replay hit (that node was never queued, so the settle is its
//      birth event -- word for word the same precedent as phaseName in the main file). When
//      the same site instance is queued again during a resume it is a brand new ask, and the
//      turn count restarts from 1; a cache-hit settle never ran at all. So **birth events
//      clear** the three counters from the previous life instead of inheriting them --
//      inheriting would show a node that has not taken a single step in this life as "turn 9,
//      40 tool calls", exactly the illusion these readings exist to rule out.

import {
  WORKFLOW_RUNS_LIMITS,
  type WorkflowRunNode,
  type WorkflowRunNodeLastTool,
  type WorkflowRunState,
} from "./workflow-runs.js";

/** Task and progress reading for an ask, i.e. the four keys this module owns. */
type NodeProgressFields = Pick<
  WorkflowRunNode,
  "instructionsHead" | "turn" | "toolCalls" | "lastTool"
>;

/**
 * Value of these four keys on lifecycle events (`node-queued` ... `node-settled`).
 *
 * The three counters are only carried forward (written by {@link reduceNodeProgress}) and
 * **cleared on both birth events** -- see point 2 in the file header. `instructionsHead`
 * only arrives on the `node-queued` payload (the instructions at that moment are the
 * author's original text; the engine's footer is appended later by the driver), and is
 * carried forward on all other events.
 *
 * The task summary and the three counters **deliberately do not move in lockstep** on a
 * cache-hit settle: a completed cache hits by input hash, so that ask's instructions are
 * byte-for-byte identical to the previous life and inheriting the summary says the same
 * thing; the counters, however, describe an execution that **never happened in this life**.
 * On a requeue even the summary only trusts the new payload: those are new instructions that
 * may have been revised.
 */
export function carryNodeProgress(
  eventType: string,
  payload: Record<string, unknown>,
  previousNode: WorkflowRunNode | undefined,
): Partial<NodeProgressFields> {
  const requeued = eventType === "node-queued";
  const born = requeued || (eventType === "node-settled" && payload.cached === true);
  const carried = born ? undefined : previousNode;
  const head = boundedText(
    payload.instructionsHead,
    WORKFLOW_RUNS_LIMITS.maxInstructionsHeadLength,
  );
  const instructionsHead = requeued ? head : (head ?? previousNode?.instructionsHead);
  return {
    ...(instructionsHead === undefined ? {} : { instructionsHead }),
    ...(carried?.turn === undefined ? {} : { turn: carried.turn }),
    ...(carried?.toolCalls === undefined ? {} : { toolCalls: carried.toolCalls }),
    ...(carried?.lastTool === undefined ? {} : { lastTool: carried.lastTool }),
  };
}

/**
 * Reduction of `node-progress`: a parsed turn's reading lands on the node **already in the
 * table**.
 *
 * **Only these three keys are touched** -- no phase change, no step counting, no actor
 * state: a parsed turn is not a lifecycle transition, and the phase is still decided by the
 * `node-executing` / `node-waiting` events. An instance that is not in the table (rejected
 * at the bound, or progress arriving before its `node-queued`) is ignored entirely and no
 * entry is created, matching how other node events treat unknown instances.
 *
 * A single unreadable field **keeps its known value** rather than being wiped: an event that
 * only reports toolCalls should not make the turn count disappear. Writes are
 * **last-writer-wins** rather than max (unlike `phases[].rounds`); the reason is point 2 in
 * the file header.
 */
export function reduceNodeProgress(
  run: WorkflowRunState,
  ref: { siteId: string; ordinal: number },
  payload: Record<string, unknown>,
): WorkflowRunState {
  const index = run.nodes.findIndex(
    (node) => node.siteId === ref.siteId && node.ordinal === ref.ordinal,
  );
  if (index < 0) return run;
  const node = run.nodes[index]!;
  const turn = readPositiveInt(payload.turn) ?? node.turn;
  const toolCalls = readNonNegativeInt(payload.toolCalls) ?? node.toolCalls;
  const lastTool = readLastTool(payload.lastTool) ?? node.lastTool;
  const nodes = [...run.nodes];
  nodes[index] = {
    ...node,
    ...(turn === undefined ? {} : { turn }),
    ...(toolCalls === undefined ? {} : { toolCalls }),
    ...(lastTool === undefined ? {} : { lastTool }),
  };
  return { ...run, nodes };
}

/** Turns are positive integers starting at 1: there is no "turn 0", so 0 / fractions / NaN are treated as unreadable. */
function readPositiveInt(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : undefined;
}

/** The tool call count can be 0 -- "called no tool at all" is a fact, not an absence. */
function readNonNegativeInt(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : undefined;
}

/** The tool name is the whole reason this record exists; if it is unreadable the record is dropped (a lastTool with only a target says nothing). */
function readLastTool(value: unknown): WorkflowRunNodeLastTool | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const name = boundedText(record.name, WORKFLOW_RUNS_LIMITS.maxLastToolNameLength);
  if (name === undefined) return undefined;
  const target = boundedText(record.target, WORKFLOW_RUNS_LIMITS.maxLastToolTargetLength);
  return { name, ...(target === undefined ? {} : { target }) };
}

/**
 * Trim to the wire bound, treating an empty string as absent.
 *
 * The producer already trims once (the engine's `INSTRUCTIONS_HEAD_MAX_CHARS` /
 * `LAST_TOOL_TARGET_MAX_CHARS`); this is the second gate, same family and same reasoning as
 * `boundedActorName` / `boundedPhaseName`: an over-bound string makes the renderer reject
 * every subsequent frame of the parent session. **Truncate directly, no ellipsis** -- a
 * summary is a header by nature, and continuation markers are the renderer's business; the
 * protocol only guarantees validity here.
 */
function boundedText(value: unknown, limit: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.slice(0, limit);
  return text.length > 0 ? text : undefined;
}
