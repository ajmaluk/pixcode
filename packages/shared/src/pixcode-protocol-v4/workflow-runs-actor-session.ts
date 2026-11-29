// ============================================================
// actor's `sessionId`: holds the session transcribed by this subagent (a rule of workflowRuns reduction)
// ============================================================
// Live outside the reduction main file, for the same reason as workflow-runs-actor-status.ts (the max-lines gate of the main file),
// Same discipline: pure functions, no clocks, no I/O.
//
// Why sessionId moves (docs/dynamic-workflow/presentation.md "Subagent transcripts"):
// `actor-created` gives the run service the session cast for this run, and the answer in the revised run all comes from the import hit
// The subagent never created this session - the hit does not create a session, and those exchanges only live in the predecessor's session. transcript panel photo
// `sessionId` subscription, pointing to a non-existent session, only error + retry is left; so this field must be followed by "transcription at this moment"
// "Where" to go, instead of stopping at the cast id.

import type { WorkflowRunActor } from "./workflow-runs.js";
import { boundedSessionId } from "./workflow-runs-entries.js";

interface ActorRef {
  siteId: string;
  ordinal: number;
}

/**
 * After a node event, the actor table of the subagent named by it (the original reference is unchanged).
 *
 * There are only two ask events that say "in which session this subagent's transcription is in":
 *   - **Settlement of cache hits**: The payload has `sourceSessionId`, i.e. the session where the answer was read from the predecessor (import hit, or revision
 *     Replay of an import line when run resume); without the answer being generated in this run, the `actorSessionId` on the envelope
 *     (the session of this run) That’s it;
 *   - **Dispatch**: The subagent starts live running, and the session of this run has been established at this moment - the imported prefix has been sown.
 *
 * The last one has the final say. Asks for the same subagent are resolved in order, while import divergence is monotonic: import hits first, pointing to the predecessor
 * Session; initiated from the first live session, the session of this run holds all the prefixes copied in. Other events, none
 * Events for actor ref (world-read), old payloads with neither id readable, and subagents not on the table: nothing happens.
 */
export function actorsWithTranscriptSession(
  actors: WorkflowRunActor[],
  eventType: string,
  payload: Record<string, unknown>,
  actorRef: ActorRef | null,
  envelopeSessionId: string | undefined,
): WorkflowRunActor[] {
  if (actorRef === null) return actors;
  const sessionId =
    eventType === "node-settled" && payload.cached === true
      ? (boundedSessionId(payload.sourceSessionId) ?? boundedSessionId(envelopeSessionId))
      : eventType === "node-dispatched"
        ? boundedSessionId(envelopeSessionId)
        : undefined;
  if (sessionId === undefined) return actors;
  const index = actors.findIndex(
    (actor) => actor.siteId === actorRef.siteId && actor.ordinal === actorRef.ordinal,
  );
  // Keep the reference if it has not changed: the key-level increment is based on the reference and first determines "has this changed?" (workflow-runs-delta.ts).
  if (index < 0 || actors[index]!.sessionId === sessionId) return actors;
  const next = actors.slice();
  next[index] = { ...actors[index]!, sessionId };
  return next;
}
