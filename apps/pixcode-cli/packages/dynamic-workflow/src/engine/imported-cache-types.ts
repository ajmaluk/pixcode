// ============================================================
// Import cache for amend-resume
// ============================================================
// Detached from engine/types.ts (the file has reached the oxlint max-lines limit): pure data structure, run service reads the precursor
// The journal is built, and the engine only looks up the table.

import type { AskStats, NodeKind, PersonaSpec } from "./types.js";

/**
 * An importable completed ask: the result of the `actorSeq`th question of a named actor in the predecessor run.
 * The array subscript is actorSeq (see {@link ImportedActorCandidate.entries}), so seq does not exist here.
 */
export interface ImportedAskEntry {
  /** The inputHash of the predecessor record (for the command body). Compare the hash of this ask with the hash of this ask one by one during the runtime. Only if they are consistent will the hit be achieved. */
  inputHash: string;
  result: unknown;
  stats?: AskStats;
  /**
   * The ask resolves the source session's message count ({@link NodeRecord.messageBoundary}). **Required**:
   * The "no marker precursor overall rejection" gate of the run service ensures that each derivable entry has a boundary, so the engine side
   * There is no need to have absent branches - seed truncation is impossible without boundaries.
   */
  messageBoundary: number;
}

/**
 * The ask that was still flying when the precursor stopped (`actorSeq === entries.length`, the running line immediately after the prefix).
 *
 * It has no results to import. What is imported is the **transcription it has already run**: revision if the same command is reissued at the same location.
 * (`inputHash` matches), the new conversation will continue from here, instead of throwing away the half of the conversation and starting over.
 * (See `docs/execution-engine.md` "How the engine consumes the cache").
 */
export interface ImportedInFlightAsk {
  /** The inputHash of the predecessor record (for the command body). Only if it matches the hash of this ask can we continue running. */
  inputHash: string;
  /**
   * The number of messages in the predecessor** entire settled session** (not the accounting boundary of a specific ask - there is no boundary for unfinished asks).
   * It contains both the complete exchanges of the prefixes and the unfinished questions and answers in this half, which is exactly where the continuation of the game should take place.
   */
  messageBoundary: number;
}

/**
 * An importable prefix for a named actor in the predecessor run. Built from the predecessor journal by run service (purely deterministic, rebuildable).
 */
export interface ImportedActorCandidate {
  /** Normalized persona of predecessor records - used for runtime comparison of createActor (if inconsistent, the candidate will be discarded). */
  persona: PersonaSpec;
  /**
   * Longest fully completed ask prefix, indexed by actorSeq 0..n-1. **Can be empty**: Candidates with {@link inFlight}
   * Often none of them are finished (the first round of fanning out is revised while flying, which is exactly the shape).
   */
  entries: ImportedAskEntry[];
  /**
   * The ask that was still flying when the front wheel stopped (if any). Only import when the transcription source is the predecessor's own line - that half of the conversation is only
   * Existing in the predecessor's session, sources resolved from earlier ancestors have only the full prefix.
   */
  inFlight?: ImportedInFlightAsk;
  /**
   * The transcript source session id parsed via the `resumed_from` chain. service is guaranteed to be present - it does not have any ancestors on the chain
   * The candidate holding the actor session is discarded on the service side (downgraded to a brand new actor), so this is not optional.
   */
  transcriptSourceSessionId: string;
  /**
   * The model pin parsed by the precursor is brought to the driver along with the seed. **Only takes effect if the transcription is actually imported**: None of them hit
   * Actor uses new parsing without pin (see ensureSession of scheduler).
   */
  resolvedModel?: string;
}

/** An importable world node (world-read / world-run), matched by content + appearance order. */
export interface ImportedWorldEntry {
  inputHash: string;
  kind: NodeKind;
  result: unknown;
}

/**
 * Inject the engine's import cache (acceleration structure for amend-resume). **Pure Data**: The engine maintains zero I/O, this table is represented by
 * Run service reads the precursor journal build.
 * It is not a source of truth - each hit drops a row of true dwf_node, which can be reconstructed from `resumed_from` if lost.
 */
export interface ImportedRunCache {
  /** key = valid actor name (those that are unique and non-empty within the predecessor). */
  actors: ReadonlyMap<string, ImportedActorCandidate>;
  /**
   * Key = `inputHash({op, args})`; value = queue sorted by predecessor listNodes insertion order - the same
   * The nth occurrence of `{op,args}` is for the nth record, and the head of the queue is the next hit.
   */
  world: ReadonlyMap<string, ImportedWorldEntry[]>;
}

/**
 * Session seed: The different actor is handed to {@link WorkflowDriver.createActorSession} when live is dispatched for the first time.
 * Have the new session start with the full-fidelity transcription prefix of the source session (spec line "Transcription truncation").
 */
export interface ActorSessionSeed {
  /** Transcription source session (precursor or earlier ancestor session of this actor). */
  sourceSessionId: string;
  /**
   * How many messages before copying the source session = the last {@link NodeRecord.messageBoundary} consumed and imported into ask.
   * The count offset is replicated across prefixes, so this value is directly available at any session-holding ancestor in the chain.
   */
  messageCount: number;
  /** Inherited model pin (silently changing models under transcription continuation is exactly the identity mutation that pin should prevent). */
  resolvedModel?: string;
}
