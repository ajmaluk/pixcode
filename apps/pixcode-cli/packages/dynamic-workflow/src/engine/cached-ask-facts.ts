/**
 * The **birth facts** of ask: the ones brought by `node-queued`, and the same copy reissued by `node-settled` that hit the cache
 * (`node-settled` of types.ts; docs/execution-engine.md "Events").
 *
 * Detached from scheduler.ts (oxlint max-lines is limited to 400 lines). The rules of the mission summary have also been moved here: two birth events
 * The string must be the same string verbatim, and the calculation of the same function will not drift.
 */

import type { ImportedActorState } from "./imported-cache.js";
import { INSTRUCTIONS_HEAD_MAX_CHARS, type ActorRef } from "./types.js";

/** Cache hit ask resolves keys with multiple fields outside `{type, instance, outcome, cached, error?}`. */
export interface CachedAskFacts {
  kind: "ask";
  actor: ActorRef;
  actorSeq: number;
  instructionsHead?: string;
  sourceSessionId?: string;
}

/**
 * Birth fact on one cache hit. **Get it at the moment of hit determination**: `sourceSessionId` reads the imported consumption state at that moment
 * ({@link ImportedActorState.sourceSessionAt}), and the event itself may be delayed by the settlement sequence gate.
 */
export function cachedAskFacts(
  actor: ActorRef,
  seq: number,
  instructions: string,
  imported: ImportedActorState | undefined,
): CachedAskFacts {
  const instructionsHead = headOfInstructions(instructions);
  const sourceSessionId = imported?.sourceSessionAt(seq);
  return {
    kind: "ask",
    actor,
    actorSeq: seq,
    ...(instructionsHead === undefined ? {} : { instructionsHead }),
    ...(sourceSessionId === undefined ? {} : { sourceSessionId }),
  };
}

/**
 * The beginning of the author directive ({@link INSTRUCTIONS_HEAD_MAX_CHARS} characters, stripped of whitespace, **without ellipses**).
 * An empty command returns undefined: an absent key is more honest than an empty string - the reader returns "not sure what it was told" accordingly.
 */
export function headOfInstructions(instructions: string): string | undefined {
  const trimmed = instructions.trim();
  if (trimmed.length === 0) return undefined;
  return trimmed.length <= INSTRUCTIONS_HEAD_MAX_CHARS
    ? trimmed
    : trimmed.slice(0, INSTRUCTIONS_HEAD_MAX_CHARS);
}
