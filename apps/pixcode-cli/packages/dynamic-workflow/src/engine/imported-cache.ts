/**
 * amend-resume imports the cached consumption state.
 *
 * The injected {@link ImportedRunCache} is read-only data constructed by the caller - run service reads the predecessor journal to get it,
 * After a crash resume rebuilds the same table using the same pure function. Therefore, "Where is the consumption?" cannot be written back to the table on the spot, it must be the engine.
 * Own state: This module is this state, and all the judgments surrounding it (hit/divergence/seed).
 *
 * Separate scheduler.ts and engine.ts for the same reason as when scheduler was separated from engine: three files respectively
 * Focused, readable, and meets the maximum number of lines in a single file.
 */

import { canonicalJson } from "./hash.js";
import { personaIdentity } from "./persona.js";
import type {
  ActorRef,
  ActorSessionSeed,
  ImportedActorCandidate,
  ImportedAskEntry,
  ImportedRunCache,
  ImportedWorldEntry,
  InstanceRef,
  NodeRecord,
  PersonaSpec,
} from "./types.js";

/**
 * The imported consumption state of an attached candidate actor: consumption cursor + divergence flag.
 *
 * **Diverged Monotone**: Once `diverged` is true, the cache will never be looked back, and the imported suffix will be discarded and cannot be revived.
 */
export class ImportedActorState {
  /** Number of imported entries consumed = next hitable actorSeq (also the subscript of the transcription truncation boundary + 1). */
  private consumed = 0;
  private diverged = false;
  /**
   * The seq of "the precursor of the continuation is flying ask" (absent if there is no continuation). At most one: continuation itself is a disagreement,
   * Disagreement is monotonous, so there won't be a second time.
   */
  private carriedSeq?: number;

  constructor(private readonly candidate: ImportedActorCandidate) {}

  /**
   * fresh ask Asks the cache on seq: a hit returns the entry (and advances the cursor), otherwise sets the divergence and returns undefined.
   *
   * Two misses are treated equally: hash mismatch (instructions changed) and `seq >= entries.length` (new script on this actor
   * Expanded with new ask). Different **cascades** are free and dynamic - upstream ask to live to get new results, and downstream uses it to interpolate
   * The instruction hash must be changed, so downstream divergence occurs automatically without any explicit propagation.
   *
   * This method is only called when the import cache is open ({@link takeIfPure} after closing the door), so you can continue running if there is a miss.
   */
  take(seq: number, hash: string): ImportedAskEntry | undefined {
    if (this.diverged) return undefined;
    const entry = this.candidate.entries[seq];
    if (entry === undefined || entry.inputHash !== hash) {
      this.diverge(seq, hash, true);
      return undefined;
    }
    this.consumed = seq + 1;
    return entry;
  }

  /**
   * Question after the cache is turned off: Only **pure** entries (the predecessor noted `worldToolCalls === 0`) can still hit. Pure ask relies only on directives and
   * The transcription prefix - both are in the hash chain - is independent of the workspace, so closing the door does not affect its answer. Entries that have touched the outside world are the same as the hash
   * Nor does it give: the workspace it read may have been overwritten; the ask turns live, and the actor diverges from it (the transcription is no longer consistent with the predecessor,
   * Suffix entries cannot be revived). Old entries that do not have stats, or do not have this key in stats are treated as "touched" (conservative).
   *
   * Even after the door is closed, it will not continue to run. Ask: The half-time transcript is full of the pioneer’s observations of the **old workspace**, which is the same as the entry with tools.
   */
  takeIfPure(seq: number, hash: string): ImportedAskEntry | undefined {
    if (this.diverged) return undefined;
    const entry = this.candidate.entries[seq];
    if (entry === undefined || entry.inputHash !== hash || entry.stats?.worldToolCalls !== 0) {
      this.diverge(seq, hash, false);
      return undefined;
    }
    this.consumed = seq + 1;
    return entry;
  }

  /**
   * Whether the answer to this seq 's ask is **read from the predecessor's transcription**: if so the session holding it is returned, otherwise undefined.
   *
   * Established if and only if there is no divergence at this moment, and the cursor has crossed the seq - the divergence is monotonic, and the admission is in ascending order of seq, so this happens to be
   * "This article has been imported for consumption." Each of the two paths asks immediately after the decision: fresh ask after {@link take} hits,
   * Revised resume of run after {@link reconcileRecorded} (resolution sequence gate may postpone events to the same
   * When the last updated line of actor has already set the divergence, then if you ask again, an imported line will be said to have been run by run itself).
   */
  sourceSessionAt(seq: number): string | undefined {
    return !this.diverged && seq < this.consumed
      ? this.candidate.transcriptSourceSessionId
      : undefined;
  }

  /** Whether the ask of this seq continues the running ask of the predecessor (the scheduler determines whether stats will remember worldToolCalls based on this). */
  carriedAt(seq: number): boolean {
    return this.carriedSeq === seq;
  }

  /**
   * Re-push the divergence status based on a **recorded** line of ask (revised for use when resume after run crashes).
   *
   * The different states will not be saved in the library, and the resume of the revised run will rebuild the entire import cache table. If the divergence point is not re-recommended based on the journal row,
   * For an actor that has diverged from seq k in the original execution, its fresh ask for seq k+n may happen to hit the import entry.
   * The hash is **incorrectly imported** - that is equivalent to stuffing back a piece of history that has nothing to do with the actual transcription of this run. Get record rows by seq
   * The inputHash is compared with the imported entries, and the judgment at the time of the original execution is reconstructed (admission is in ascending order of seq, and the hold rule ensures
   * this), so this re-estimation is exact, not a conservative approximation. `wasLive` complements the kind of live that the hash cannot see.
   * (Ask with tools after caching is turned off, see scheduler's tryImportedSettle).
   *
   * `queuedBeforeClose` is the half of the fact that the continuation is determined: the continuation is in the same node as the `node-queued` of the ask.
   * It happens in the synchronous slice, so "the door was open at the time" is equivalent to "this node-queued is earlier than the first import-cache-closed"
   * (See recoverImportClosure in engine-world.ts). Must be accurate - misjudging a continuation will cause seedActorTranscript to
   * Copy an additional piece of precursor message to a session that has diverged (the driver's idempotent criterion only depends on whether the target is long enough).
   */
  reconcileRecorded(
    seq: number,
    recordedHash: string,
    wasLive: boolean,
    queuedBeforeClose: boolean,
  ): void {
    if (this.diverged) return;
    // After caching is turned off, an ask with a tool actor works even with the import
    // Entries and hashes are also run live - counting the hash as "consumed" will cause the seed boundary to be taken from the predecessor entry, and the current session's
    // The real transcription is not those messages at that location. Live or not is a fact in the event (node-queued), not a hash
    // It can be pushed out.
    if (wasLive) {
      this.diverge(seq, recordedHash, queuedBeforeClose);
      return;
    }
    const entry = this.candidate.entries[seq];
    if (entry === undefined || entry.inputHash !== recordedHash) {
      // A line that has not been live cannot be a continuation (the continuation ask must have been dispatched and must be node-queued).
      this.diverged = true;
      return;
    }
    this.consumed = Math.max(this.consumed, seq + 1);
  }

  /**
   * Session seed for different actors: source session + number of messages copied + inherited model pin.
   *
   * The boundary takes the accounting value of the last imported entry that was consumed: divergence in seq k means that 0..k-1 questions and answers have been cached
   * To settle, the new session will pick up exactly where it is after the k complete exchanges (including their repair / nudge rounds).
   * If you don’t consume one, there will be no seed - a new session, a new model analysis, without a pin: the pin is for "no silence under transcription continuation"
   * "Model Changing" exists, but without continuity there would be no use for it.
   *
   * **Continuation is an exception**: The boundary is changed to `inFlight.messageBoundary` (precursor to the entire session), so there is no consumption at all
   * Seed - that is exactly the shape of "the first round of fanning out is revised while flying".
   */
  seed(): ActorSessionSeed | undefined {
    const inFlight = this.candidate.inFlight;
    if (this.carriedSeq !== undefined && inFlight !== undefined) {
      return this.seedAt(inFlight.messageBoundary);
    }
    if (this.consumed === 0) return undefined;
    const last = this.candidate.entries[this.consumed - 1];
    if (last === undefined) return undefined;
    return this.seedAt(last.messageBoundary);
  }

  /**
   * The position is different, and by the way, it is determined whether the miss is a **continuation of the front-runner's flying ask**.
   *
   * Four conditions for continuation are indispensable: there has been no disagreement before (otherwise, the transcription of this actor will no longer be the predecessor), `seq` is exactly at
   * After the prefix (at the location of the on-the-fly ask), the entire prefix has been consumed, and the instruction hash matches the on-the-fly ask. `cacheOpen`
   * It's the fifth one: the half-time transcript after closing is just an observation of the old workspace, no more trustworthy than a cached world read.
   */
  private diverge(seq: number, hash: string, cacheOpen: boolean): void {
    const inFlight = this.candidate.inFlight;
    if (
      cacheOpen &&
      inFlight !== undefined &&
      seq === this.candidate.entries.length &&
      this.consumed === seq &&
      inFlight.inputHash === hash
    ) {
      this.carriedSeq = seq;
    }
    this.diverged = true;
  }

  private seedAt(messageCount: number): ActorSessionSeed {
    const seed: ActorSessionSeed = {
      sourceSessionId: this.candidate.transcriptSourceSessionId,
      messageCount,
    };
    if (this.candidate.resolvedModel !== undefined) seed.resolvedModel = this.candidate.resolvedModel;
    return seed;
  }
}

/**
 * The import queue consumption state of the world node: one cursor per content hash (nth occurrence for nth record).
 * In the same way as {@link ImportedActorState}, the cursor is the state of the engine and the injected queue remains read-only.
 */
export class ImportedWorldQueue {
  private readonly cursors = new Map<string, number>();

  constructor(private readonly world: ReadonlyMap<string, ImportedWorldEntry[]>) {}

  /** Get the next record of the content hash, which is undefined if it is exhausted or has never been recorded (the caller switches to live). */
  take(hash: string): ImportedWorldEntry | undefined {
    const queue = this.world.get(hash);
    if (queue === undefined) return undefined;
    const cursor = this.cursors.get(hash) ?? 0;
    const entry = queue[cursor];
    if (entry === undefined) return undefined;
    this.cursors.set(hash, cursor + 1);
    return entry;
  }
}

/**
 * Find import candidates for a newly created actor: look up the table by **effective name**, and accept only if the normalized persona is consistent.
 *
 * Persona comparison uses `canonicalJson` - it skips undefined members and object key sorting, which is exactly the normalization you want.
 * (`{name:"a"}` has the same value as `{name:"a", system: undefined}`). Inconsistency means discarding the entire candidate and the actor
 * Brand new rerun: Under full fidelity transcription, this is doubly correct - the transcription produced by the old system prompt and the new persona is a confusion of identity.
 * And the intention of "I fixed the persona" is to run again.
 *
 * Anonymous actors never attach: the name is the cached identity key, and without a name there are no coordinates to compare against (at a adjudicated cost).
 * The reason why the two scripts are compared statically at runtime instead of submission: name and persona are both runtime values.
 * (The actual parameter of `agent()` can be a dynamic expression). Static comparison is the second truth, which is what this package needs to prevent everywhere.
 */
export function matchImportedActor(
  cache: ImportedRunCache | undefined,
  spec: PersonaSpec,
): ImportedActorState | undefined {
  if (cache === undefined) return undefined;
  const name = spec.name;
  if (name === undefined || name === "") return undefined;
  const candidate = cache.actors.get(name);
  if (candidate === undefined) return undefined;
  if (canonicalJson(personaIdentity(spec)) !== canonicalJson(personaIdentity(candidate.persona))) {
    return undefined;
  }
  return new ImportedActorState(candidate);
}

/**
 * A ask cache hit will hit the **true** dwf_node row (new siteId, copied result/stats/bounds).
 *
 * The boundary values ​​must be copied together, otherwise **this** run itself cannot be revised - the chain revision relies on count offset
 * Copy across prefixes unchanged.
 */
export function importedAskRecord(
  runId: string,
  instance: InstanceRef,
  actor: ActorRef,
  seq: number,
  hash: string,
  entry: ImportedAskEntry,
): NodeRecord {
  const record: NodeRecord = {
    runId,
    siteId: instance.siteId,
    ordinal: instance.ordinal,
    kind: "ask",
    actorSiteId: actor.siteId,
    actorOrdinal: actor.ordinal,
    actorSeq: seq,
    inputHash: hash,
    status: "completed",
    result: entry.result,
    messageBoundary: entry.messageBoundary,
  };
  if (entry.stats !== undefined) record.stats = entry.stats;
  return record;
}
