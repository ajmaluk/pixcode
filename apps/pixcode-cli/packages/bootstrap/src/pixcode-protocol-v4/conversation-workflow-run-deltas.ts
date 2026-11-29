// ============================================================
// Two pure rules for publisher key-level increments of `workflowRun.*`: old consumer encoding, and fast path growth bound
// ============================================================
// The reason for living outside publisher is as important as the fact that they are pure functions: both rules need to be pinned separately, and publisher is
// A runtime shell with a subscription registry and retained logs. To try these two things on it, you need to build half of the transport layer first.
//
// ── 1. Old consumer code ──
// What is stored in the retention log is always the original OP (one fact, one log), and the encoding is a matter of **each subscriber**: brought during handshake
// The connection of `workflowRunDeltas` directly receives the delta, and the client without it does not even recognize the discriminant of op——
// `conversationDeltaSchema` is discriminatedUnion, unknown `op` causes the entire union to fail to parse, and the entire
// The logical frame was discarded by the assembler, and the op was not included in the resent snapshot, so the subscription was silent from now on.
// So this is not "optimization", it is the dividing line between whether the client of that generation can continue to see run.
//
// There is only one rewrite rule: all `workflowRun.*` in the entire batch will be discarded, and one will be added to the position where the **last one** was discarded.
// `state.updated{workflowRuns: Current projection}`. Why is it the position of the last item instead of the first one: Integer substitution implication
// The full effect of this batch of increments is placed at the position of the last item, and its relative order with the rest of the ops in the batch is consistent with item-by-item delivery.
// (The row op and the status key are independent of each other and can be exchanged). Why does it bring the **current** projection instead of the historical intermediate state:
// The increment in the log when resuming playback is no longer the latest fact, and what the client wants is the final state - the intermediate state is skipped and
// coalesce is doing the same thing every day.
//
// Clamping to the old bound (256) is handled by `clampWorkflowRunsForLegacy`, see its header for the reason.

import type { ConversationDelta, WorkflowRunsState } from "@pixcode/shared/pixcode-protocol-v4";
import { clampWorkflowRunsForLegacy, utf8JsonByteLength } from "@pixcode/shared/pixcode-protocol-v4";

function isWorkflowRunDelta(delta: ConversationDelta): boolean {
  return delta.op === "workflowRun.updated" || delta.op === "workflowRun.removed";
}

/**
 * A batch of old consumer encodings of delta. If there is no `workflowRun.*` in the batch, the same array will be returned as is.
 * (This path will be run on each subscriber for each ingest, and new arrays should not be created for irrelevant batches).
 *
 * `workflowRuns` is missing but not replaced: the key does not exist in the projection, so there is nothing that can be replaced by the whole key.
 * The output side will not go there (if there is an increment, there must be a state), here we just don't let it become a `{workflowRuns: undefined}`.
 */
export function encodeConversationDeltasForLegacy(
  deltas: readonly ConversationDelta[],
  workflowRuns: WorkflowRunsState | undefined,
): readonly ConversationDelta[] {
  let lastIndex = -1;
  for (let index = deltas.length - 1; index >= 0; index -= 1) {
    if (isWorkflowRunDelta(deltas[index]!)) {
      lastIndex = index;
      break;
    }
  }
  if (lastIndex < 0) return deltas;

  const replacement: ConversationDelta | null =
    workflowRuns === undefined
      ? null
      : { op: "state.updated", patch: { workflowRuns: clampWorkflowRunsForLegacy(workflowRuns) } };
  const encoded: ConversationDelta[] = [];
  for (let index = 0; index < deltas.length; index += 1) {
    const delta = deltas[index]!;
    if (!isWorkflowRunDelta(delta)) {
      encoded.push(delta);
      continue;
    }
    if (index === lastIndex && replacement !== null) encoded.push(replacement);
  }
  return encoded;
}

// ── 2. The growth upper bound of ingest fast path ──
//
// Today, every DWF engine event takes the exact path: clone the projection + copy the entire wire snapshot `JSON.stringify`
// to the 16MiB gate. There are thousands of events in one run. This item itself is a MB-level repeated overhead, which is the same account as whole key retransmission.
// Two halves. Key-level increments give a cheap and **reliable** upper bound on "how long is this step", so that most events don't need to be measured in full.

/** Headroom left by JSON shells (`{"kind":"deltas","deltas":[…]}` and frame envelopes), the same value as the streaming append fast path. */
const WORKFLOW_RUN_DELTA_ENVELOPE_SLACK_BYTES = 64;

/**
 * When a batch of delta ** only contains ** key-level increments, the byte upper bound for snapshot growth; when it contains any other ops, returns null (must be measured accurately).
 *
 * The reason why the upper bound is established: `workflowRun.updated` All content written into the snapshot is in the payload of this op (the entire header key
 * replace, the entire upsert of the entry), so the snapshot is at most as long as itself; `workflowRun.removed` will only make the snapshot smaller.
 *
 * **Empty batch** also satisfies this criterion (no one is not a key-level increment), and its growth argument is stronger: one does not produce delta
 * All the event changes to the snapshot is the `seq` number - more than enough margin. This one is not a special case, it is the criterion for reading to the end
 * As a result, and it is precisely this that makes the replay event of "reduction idempotent and producing no delta" no longer pay for the entire serialization.
 *
 * The half covered by null is also part of the contract: diff will degenerate into the integer key `state.updated` when it does not recognize the structural change.
 * The number of bytes of that op is not an upper bound on growth (it replaces the entire key, the bytes of the old value are not included) and must fall back to the exact
 * path. The criterion is therefore "each item is a key-level increment" rather than "there is a key-level increment".
 *
 * The margin is one per batch rather than one per item: this covers both the JSON shell and the `seq` decimal digit increment.
 */
export function workflowRunDeltaGrowthUpperBound(
  deltas: readonly ConversationDelta[],
): number | null {
  for (const delta of deltas) {
    if (delta.op !== "workflowRun.updated" && delta.op !== "workflowRun.removed") return null;
  }
  return utf8JsonByteLength(deltas) + WORKFLOW_RUN_DELTA_ENVELOPE_SLACK_BYTES;
}
