// ============================================================
// Import construction of amend-resume: read predecessor journal → ImportedRunCache
// ============================================================
//
// This module is the only **reading precursor** of amend-resume, and it is shared by three call points:
//   1. **preflight** of `port.amend` ({@link preflightAmendImport}): stop before flying the front wheel
//      `run_not_found` / `missing_boundaries` - when rejected, the precursor is still running and no line is built;
//   2. `port.amend` builds the cache after precursor settlement ({@link buildImportedCache});
//   3. `port.resume` See `record.resumedFrom` present: Rebuild the same table after a crash.
//
// Both places share the same set of build rules: the journal of the revised run only contains consumed execution prefixes, and unconsumed imports need to be rebuilt.
// Completed entries are determined only by the journal, and the traversal order is taken from the insertion order of the journal; the boundaries of unfinished asks also depend on the source transcription.
//
// One exception, to be clear, is the first number in this table that is not a pure function of journal: the continuation of ask
// The boundary of (`inFlight`) is taken from the number of messages in the predecessor session at this moment, not a column in the journal.
//
// It is generally stable between builds, relying on the "session that the predecessor has settled and no one is writing it anymore":
//   - Guaranteed by {@link AmendImportOptions.quietSessions} when submitting (the replaced predecessor has just abort, the driver waits for it
//     The turn is landed; the unawaited session will not be continued);
//   - When rebuilding, the predecessor has already terminated, and there is no driver for it in this process. Naturally, no one is writing it, so this collection is not included (absent =
//     All silent).
//
// But "roughly" is not "certainly", and it doesn't have to be: two ways can allow reconstruction to calculate a larger M - the precursor is resumed
// After a few more rounds of writing (the superseded predecessor cannot be resumed, so the only option is to "revise a run that has already been stopped, and then
// resume it" constructor), or a late background notification message fell into that session. Both will only make M **bigger**,
// And correctness does not depend on M being stable:
//   - The door is closed on the side where you copied it in - `seedActorTranscript` only goes to "empty, or contains only this session seed"
//     Write it in the target of the message (property 2 of workflow-actor-transcript.ts). Once news of his successor leaks out, the bigger problem will be
//     Even if M is sent back, not a single byte will be written, so there is no such thing as "predecessor messages are appended to the end of this session history"
//     Silent confusion;
//   - Before the successor has released its own message, the larger M copies **a later snapshot** of the same ask, and the order is still determined by the subscript.
//     (The seed id presses (session, subscript) for pure confirmation, and re-copying is upsert), so it just adds a little more context and will not become wrong.
// This is also a guide for every non-journal fact in the future: there is no need to prove one by one that they will not grow larger, and the replication point will be blocked at once.
//
// One exception, to be clear, is the first number in this table that is not a pure function of journal: the continuation of ask
// The boundary of (`inFlight`) is taken from the number of messages in the predecessor session at this moment, not a column in the journal.
//
// It is generally stable between builds, relying on the "session that the predecessor has settled and no one is writing it anymore":
//   - Guaranteed by {@link AmendImportOptions.quietSessions} when submitting (the replaced predecessor has just abort, the driver waits for it
//     The turn is landed; the unawaited session will not be continued);
//   - When rebuilding, the predecessor has already terminated, and there is no driver for it in this process. Naturally, no one is writing it, so this collection is not included (absent =
//     All silent).
//
// But "roughly" is not "certainly", and it doesn't have to be: two ways can allow reconstruction to calculate a larger M - the precursor is resumed
// After a few more rounds of writing (the superseded predecessor cannot be resumed, so the only option is to "revise a run that has already been stopped, and then
// resume it" constructor), or a late background notification message fell into that session. Both will only make M **bigger**,
// And correctness does not depend on M being stable:
//   - The door is closed on the side where you copied it in - `seedActorTranscript` only goes to "empty, or contains only this session seed"
//     Write it in the target of the message (property 2 of workflow-actor-transcript.ts). Once news of his successor leaks out, the bigger problem will be
//     Even if M is sent back, not a single byte will be written, so there is no such thing as "predecessor messages are appended to the end of this session history"
//     Silent confusion;
//   - Before the successor has released its own message, the larger M copies **a later snapshot** of the same ask, and the order is still determined by the subscript.
//     (The seed id presses (session, subscript) for pure confirmation, and re-copying is upsert), so it just adds a little more context and will not become wrong.
// This is also a guide for every non-journal fact in the future: there is no need to prove one by one that they will not grow larger, and the replication point will be blocked at once.
//
// The only I/O is journal reading and transcript reading (both are injected through narrow ports). This module does not touch the session storage implementation itself.

import type { Logger, SessionId } from "@pixcode/contracts";
import type {
  ActorRecord,
  ImportedActorCandidate,
  ImportedAskEntry,
  ImportedInFlightAsk,
  ImportedRunCache,
  ImportedWorldEntry,
  ListActorsOptions,
  ListNodesOptions,
  NodeKind,
  NodeRecord,
  RunRecord,
} from "@pixcode/dynamic-workflow";
import { TERMINAL_RUN_STATUSES } from "./dynamic-workflow-run-observation.js";
import type { ActorTranscriptStore } from "./workflow-actor-transcript.js";

/**
 * The journal reading surface required to build the import cache: three reading methods, all according to runId.
 *
 * Structurally, it is a true subset of the engine `JournalStorePort` (production passes the journal in directly), and the reason for narrowing is the same.
 * {@link ActorTranscriptStore} Same: the builder only reads these three, declaring it as the entire port will cause "import build dependencies
 * "Journal's full capabilities (including writing)" become a true statement - and it doesn't write a single byte. **Precursor Read Only** is an invariant, let the type speak it out.
 */
interface ImportedCacheJournalReader {
  getRun(runId: string): RunRecord | undefined;
  listActors(runId: string, opts: ListActorsOptions): ActorRecord[];
  listNodes(runId: string, opts: ListNodesOptions): NodeRecord[];
}

/**
 * Import cache read node kind: ask (continuation prefix) and world line (world read queue). report and artifact lines never
 * Enter the cache and read none - a predecessor can report 65,536 entries (docs/execution-engine.md "Reading the journal").
 */
const IMPORTED_NODE_KINDS: readonly NodeKind[] = ["ask", "world-read", "world-run"];

/**
 * Three reasons why import builds are rejected. **Distinguishing key instead of copywriting**: The model chooses the next action based on it (change run / wait for it to settle /
 * Abandon the revision and run a new run), so the three must be distinguishable. Operational copy belongs to the tool layer.
 *
 * Literally the same as the `DynamicWorkflowRunSubmitRefusalReason` (contracts) of the port: service put here
 * Reason is handed over as it is, so once the two places drift, it is a compilation error, rather than a judgment key that quietly becomes `undefined`.
 * Deliberately not importing from contracts: This module is a domain-side builder, and the port vocabulary in turn relies on it which is the right direction.
 */
type ImportedCacheRefusalReason =
  /** There is no such precursor run in the journal. */
  | "run_not_found"
  /** The precursor is still flying (not the final state). Revised **Any final state** run is legal, including completed. */
  | "not_amendable"
  /** If the predecessor has a completed ask but lacks a message boundary: no marker, the predecessor will reject it as a whole (no fallback and downgrade). */
  | "missing_boundaries";

/** Construction result: Successfully brings table and lineage pointer, failure brings only discriminant key. */
type BuildImportedCacheResult =
  | { ok: true; cache: ImportedRunCache; resumedFrom: string }
  | { ok: false; reason: ImportedCacheRefusalReason };

/**
 * Two rejection reasons for amend preflight: Literally identical to the port's `DynamicWorkflowRunAmendRefusalReason`.
 * No `not_amendable` - the flying precursor is stopped by amend, not rejected.
 */
type AmendPreflightRefusalReason = Exclude<ImportedCacheRefusalReason, "not_amendable">;

type AmendPreflightResult =
  | { ok: true; run: RunRecord }
  | { ok: false; reason: AmendPreflightRefusalReason };

/**
 * **Preflight** for amend: Predecessor exists ∧ Each completed ask has a message boundary. **Do not look at the status** - these two are precursors
 * The nature of journal, stopping will not change them, so it can be determined before stopping; if you stop after pre-checking, the rejected amend
 * There won't be a run stopped in vain. The completed ask of the run on the fly has already been dropped into the library together with the boundary, so for the predecessor of the fly
 * The preflight is as conclusive as the one for the settled precursor.
 */
export function preflightAmendImport(
  journal: Pick<ImportedCacheJournalReader, "getRun" | "listNodes">,
  predecessorRunId: string,
): AmendPreflightResult {
  const run = journal.getRun(predecessorRunId);
  if (run === undefined) return { ok: false, reason: "run_not_found" };
  // Boundary checking only looks at the status and message_boundary of the ask line, and does not read their answers.
  const asks = journal.listNodes(predecessorRunId, { kinds: ["ask"], withResult: false });
  if (!completedAsksHaveBoundaries(asks)) {
    return { ok: false, reason: "missing_boundaries" };
  }
  return { ok: true, run };
}

/**
 * The predicate of gate 3 is shared between preflight and build: no marker. There are only two causes - the journal written before the marker column is introduced, and the driver
 * Side accounting failed - both mean "the boundary accounting of this run is not trustworthy", so strict to the whole table instead of just looking at it will be imported
 * of those. It's **normal** for unfinished asks to have no boundaries (they never import prefixes), so only the completed lines are looked at.
 */
function completedAsksHaveBoundaries(nodes: readonly NodeRecord[]): boolean {
  for (const node of nodes) {
    if (node.kind !== "ask" || node.status !== "completed") continue;
    if (node.messageBoundary === undefined) return false;
  }
  return true;
}

/**
 * There are three dependencies required to build the import cache. Field names are aligned verbatim with `DynamicWorkflowRunServiceDeps` (this interface is its
 * Structure subset), so the two call points of run service directly pass in `deps` as it is - one more layer of rename mapping, just one more place
 * The wiring will drift, and the symptom of drift is silent degradation such as "the transcription interface is clearly connected but no integrity check is performed."
 */
interface AmendImportDeps {
  journal: ImportedCacheJournalReader;
  /**
   * Conversation transcription reading. Do an extra **source honesty check** when present (see {@link honorsBoundary}); when absent
   * Candidate harvesting - seed cashing on the driver side will still fail loudly, which is the bottom line of corruption level.
   */
  actorTranscriptStore?: ActorTranscriptStore;
  logger?: Logger;
}

/**
 * The **run-time circumstantial evidence** that can be seen during the build period is opposite to the journal facts. Today there is only one: which precursor sessions have been written.
 *
 * Deliberately not enter {@link AmendImportDeps}: deps is an assembly (journal, transcription surface, logger), from beginning to end in a process
 * It is the same copy; this object is an observation that is established only after this construction, and the two constructions can be different. Mixing in deps will make "the same deps
 * The sentence must be given the same table" has changed its meaning.
 */
export interface AmendImportOptions {
  /**
   * Predecessor session id that has been **quiesced** (no more turns being written). Only affects continuations on the fly: the boundary of the completion prefix is
   * journal Facts have nothing to do with whether the conversation is long or not at the moment.
   *
   * **absent = all silent**, not "no silence". Take half of each of the two call points: amend just abort dropped on the flying precursor,
   * The aborted turn may still be missing the last few messages, so it comes in with the set calculated by the driver; reconstruction on the resume side
   * ({@link rebuildImportedCacheForResume}) is facing a predecessor that has already been settled and does not have a driver in this process.
   * Nothing writes its session—absence is it. If the direction is reversed, the reconstructed table will have one less table than the one submitted.
   * `inFlight`, and both sides must be the same table (see the header of this file).
   */
  quietSessions?: ReadonlySet<string>;
}

/**
 * Read the predecessor journal and build {@link ImportedRunCache}. **Purely certain**: The same journal status always gives the same table.
 *
 * The three gates in order (gate first, build later: no need to read a line if the gate is not outdated):
 *   1. Precursor does not exist → `run_not_found`;
 *   2. Precursor non-final state → `not_amendable`;
 *   3. The predecessor has completed but no `messageBoundary` ask → `missing_boundaries`.
 *
 * The reason why gate 3 is **strict to the entire table** (instead of only checking those that will actually be imported): There are only two reasons for no marker——
 * The marker column is introduced into the journal written before, and the driver side accounting fails - both mean "the boundary accounting of this run is not trustworthy",
 * Rather than "this item happened to be missing." Releasing items one by one is equivalent to asking a semi-bad accounting pioneer to produce a seemingly complete table.
 * When diverging, it is truncated to a wrong position (the boundary between the text seen by the model and the journal is quietly misaligned).
 * Journals lacking completed ask boundaries are rejected overall, and potentially erroneous transcription boundaries are not synthesized.
 * It's **normal** for unfinished asks to have no boundaries (they never import prefixes), so the gate only looks at completed lines.
 */
export async function buildImportedCache(
  deps: AmendImportDeps,
  predecessorRunId: string,
  options?: AmendImportOptions,
): Promise<BuildImportedCacheResult> {
  const { actorTranscriptStore: transcripts, journal, logger } = deps;

  const run = journal.getRun(predecessorRunId);
  if (run === undefined) return { ok: false, reason: "run_not_found" };
  // Revisable set = any final state, **intentionally not reusable** plain resume's isResumableRecord: that predicate is
  // byte-identical resume gate (stopped), and the revision excludes exactly the two categories
  // The most useful - script true failure (bug fix, cache save) and completed (warm startup extended analysis). Each of the two collections has its own story.
  if (!TERMINAL_RUN_STATUSES.has(run.status)) return { ok: false, reason: "not_amendable" };

  const nodes = journal.listNodes(predecessorRunId, {
    kinds: IMPORTED_NODE_KINDS,
    withResult: true,
  });
  if (!completedAsksHaveBoundaries(nodes)) return { ok: false, reason: "missing_boundaries" };

  // The ask rows are grouped by actor **once**: previously each candidate actor scanned the entire node table (O(actor × rows)).
  const asksByActor = groupAsksByActor(nodes);
  const actors = new Map<string, ImportedActorCandidate>();
  const records = journal.listActors(predecessorRunId, { withPersona: true });
  for (const record of namedUniqueActors(records, logger)) {
    const name = record.name!;
    const candidate = await buildActorCandidate({
      actor: record,
      journal,
      ...(logger === undefined ? {} : { logger }),
      asks: asksByActor.get(actorKey(record.siteId, record.ordinal)) ?? [],
      predecessorRunId,
      ...(options?.quietSessions === undefined ? {} : { quietSessions: options.quietSessions }),
      ...(transcripts === undefined ? {} : { transcripts }),
    });
    if (candidate !== undefined) actors.set(name, candidate);
  }

  return {
    ok: true,
    cache: { actors, world: buildWorldQueues(nodes) },
    resumedFrom: predecessorRunId,
  };
}

/**
 * The actor row in the precursor that can be used as a candidate: the name is not empty ∧ The name is unique within this run.
 *
 * Anonymous will not be accepted (the name is the cached identity key, without a name there will be no comparable coordinates); duplicate names **Both will not be accepted**——
 * The engine's `DuplicateActorName` is a run-time invariant added later, which may actually exist in the journal before it is written.
 * Duplicate names work, and "choosing candidates by name" is a roll of the dice on that kind of precursor. It’s better to choose neither: the price is that both actors are brand new
 * Rerun, and the cost of picking the wrong one is to treat another actor's session prefix as the previous actor's context.
 */
function namedUniqueActors(records: ActorRecord[], logger?: Logger): ActorRecord[] {
  const byName = new Map<string, ActorRecord[]>();
  for (const record of records) {
    const name = record.name;
    if (name === undefined || name === "") continue;
    const bucket = byName.get(name);
    if (bucket === undefined) byName.set(name, [record]);
    else bucket.push(record);
  }
  const unique: ActorRecord[] = [];
  for (const [name, bucket] of byName) {
    if (bucket.length === 1) {
      unique.push(bucket[0]!);
      continue;
    }
    logger?.warn?.("Dynamic workflow amend: duplicate actor name in predecessor, skipped", {
      actorName: name,
      count: bucket.length,
      event: "dynamic_workflow.amend.duplicate_actor_name",
      module: "bootstrap.app",
    });
  }
  return unique;
}

/**
 * An importable prefix + transcription source for a candidate actor. If there is a lack of material in any link, it will return `undefined` (the actor will be re-run).
 *
 * **Downgrade without failure** is the general tone here (as opposed to the "whole rejection" of the door): missing prefix, missing persona, no session on the chain,
 * The source session is cleared and it's all just "this actor is not cached" - there is no cache line in the journal, no lie.
 * The only thing that would be rejected outright is that boundary accounting is not trustworthy, because that would truncate accepted candidates to the wrong position.
 */
async function buildActorCandidate(input: {
  actor: ActorRecord;
  journal: ImportedCacheJournalReader;
  logger?: Logger;
  /** The ask line for this actor (grouped by actor, see {@link groupAsksByActor}). */
  asks: readonly NodeRecord[];
  predecessorRunId: string;
  quietSessions?: ReadonlySet<string>;
  transcripts?: ActorTranscriptStore;
}): Promise<ImportedActorCandidate | undefined> {
  const { actor, asks, journal, logger, predecessorRunId, quietSessions, transcripts } = input;
  const name = actor.name!;

  // persona is a frozen identity that the engine sets simultaneously when creatingActor, so it must be present normally; absence can only be caused by external force
  // Rewritten lines. Without a comparison object, there is no way to talk about persona consistency during runtime comparison - discard the candidate instead of taking `{}` as the top one.
  if (actor.persona === undefined) return undefined;

  const { entries, next } = completedAskPrefix(asks);
  // There is neither a completion prefix nor a flying ask after the prefix: this actor really has nothing to import at all.
  // Leaving early saves the following chain walking and one-time transcription reading.
  if (entries.length === 0 && next?.status !== "running") return undefined;

  const source = resolveTranscriptSource({
    actorName: name,
    journal,
    startRunId: predecessorRunId,
  });
  if (source === undefined) {
    // There is no ancestor in the chain that holds a session for this actor (either it was never created, or the session has been cleaned up). Full fidelity transcription is a feature of this
    // Verdict, without transcription there is no continuation - downgraded to a completely new actor.
    logger?.info?.("Dynamic workflow amend: no transcript source for actor, import dropped", {
      actorName: name,
      event: "dynamic_workflow.amend.transcript_source_missing",
      module: "bootstrap.app",
      runId: predecessorRunId,
    });
    return undefined;
  }

  // The boundary for empty prefixes is 0 (there is no completion exchange, and the continuation position can only be counted from 0 onward).
  const boundary = entries.length === 0 ? 0 : entries[entries.length - 1]!.messageBoundary;
  // Number of transcripts **Read only once**: The source integrity check is the same number used in the continuation position of fly ask. Reading it twice equals giving
  // The same fact opens two observation windows, and they do not need to be equal.
  const messageCount =
    transcripts === undefined ? undefined : await countSource(transcripts, source.sessionId);
  if (transcripts !== undefined && (messageCount === undefined || messageCount < boundary)) {
    logger?.warn?.(
      "Dynamic workflow amend: transcript source shorter than boundary, import dropped",
      {
        actorName: name,
        event: "dynamic_workflow.amend.transcript_source_short",
        messageBoundary: boundary,
        module: "bootstrap.app",
        sessionId: source.sessionId,
      },
    );
    return undefined;
  }

  const inFlight = resolveInFlightAsk({
    actor,
    boundary,
    ...(logger === undefined ? {} : { logger }),
    ...(messageCount === undefined ? {} : { messageCount }),
    ...(next === undefined ? {} : { next }),
    predecessorRunId,
    ...(quietSessions === undefined ? {} : { quietSessions }),
    sourceSessionId: source.sessionId,
  });
  // The prefix is ​​empty and the connection is not negotiated: this candidate cannot take away a single byte, and accepting it will only cause the engine to create a session for an empty table.
  if (entries.length === 0 && inFlight === undefined) return undefined;

  return {
    persona: actor.persona,
    entries,
    ...(inFlight === undefined ? {} : { inFlight }),
    transcriptSourceSessionId: source.sessionId,
    ...(source.resolvedModel === undefined ? {} : { resolvedModel: source.resolvedModel }),
  };
}

/**
 * Ask (`docs/execution-engine.md` "What is imported") that the front-wheel drive was still flying when it stopped. Five conditions are indispensable:
 *
 *   1. There is a line at the position immediately following the prefix, and it is `running` - the canceled ask retains the running line, so it is stopped
 *      Run also exists; neither `failed` nor the sequence number hole is "still flying", they are just two other reasons for the prefix to stop;
 *   2. The source of transcription is the conversation of the line of the predecessor **himself**: the unfinished half of the dialogue only exists here, parsed from earlier ancestors
 *      The source only carries the complete prefix (each hop on the chain only guarantees prefix equivalence);
 *   3. Count the number of conversations (there is a transcription surface and can be read) - without counting, there will be no connection position, and the driver cannot truncate;
 *   4. The session has been **quiet**, see {@link AmendImportOptions.quietSessions};
 *   5. The number of entries is strictly greater than the prefix boundary. Queued but never dispatched ask has no extra transcriptions to bring, and one equals the boundary
 *      (or 0) messageCount will cause the driver to sow a seed that is "actually a prefix" or even nothing.
 *      But the actor is marked as continued - the inconsistent judgment and the transcript content are inconsistent.
 *
 * If any one of them is not established, it will just be **not continued** (the completion prefix is ​​still imported), which is consistent with the general tone of this module of "downgrade without failure".
 */
function resolveInFlightAsk(input: {
  actor: ActorRecord;
  boundary: number;
  logger?: Logger;
  messageCount?: number;
  next?: NodeRecord;
  predecessorRunId: string;
  quietSessions?: ReadonlySet<string>;
  sourceSessionId: string;
}): ImportedInFlightAsk | undefined {
  const { actor, boundary, logger, messageCount, next, quietSessions, sourceSessionId } = input;
  if (next === undefined || next.status !== "running") return undefined;

  const drop = (reason: string): undefined => {
    logger?.info?.("Dynamic workflow amend: in-flight ask not carried", {
      actorName: actor.name,
      event: "dynamic_workflow.amend.in_flight_dropped",
      module: "bootstrap.app",
      reason,
      runId: input.predecessorRunId,
      sessionId: sourceSessionId,
    });
    return undefined;
  };

  if (actor.sessionId === undefined || actor.sessionId !== sourceSessionId) {
    return drop("transcript_source_is_ancestor");
  }
  if (messageCount === undefined) return drop("no_transcript_count");
  // Absent = all silent (see {@link AmendImportOptions.quietSessions}).
  if (quietSessions !== undefined && !quietSessions.has(sourceSessionId)) {
    return drop("session_not_quiescent");
  }
  if (messageCount <= boundary) return drop("no_transcript_beyond_prefix");

  return { inputHash: next.inputHash, messageBoundary: messageCount };
}

/**
 * The longest fully completed ask prefix for this actor (contiguous by actorSeq 0..k), plus the line immediately following it.
 *
 * The prefix stops at the first non-completed position, and the three stopping methods are handled in the same way: failure, crash (running), and empty sequence number.
 * A failed ask is **non-binding** to the new run (the model is random, and revisions are often just to overcome a failure), so it itself
 * Not imported; but skipping it to import subsequent items smuggles context - the Q&A round for the skipped round is still in the source conversation transcript,
 * The cache claims it didn't happen. Stopping at the first non-completed word is the only self-consistent reading (spec's "What is imported").
 *
 * `next` is the line where the prefix stops (absent when empty). It comes and goes together with the prefix, because "the flying one ask"
 * By definition, it is exactly this line: start a new traversal to find the line with `actorSeq === entries.length`, which is equivalent to putting "immediately following the prefix"
 * This coordinate is counted once in two places.
 */
function completedAskPrefix(asks: readonly NodeRecord[]): {
  entries: ImportedAskEntry[];
  next?: NodeRecord;
} {
  const bySeq = new Map<number, NodeRecord>();
  for (const node of asks) {
    if (node.actorSeq === undefined) continue;
    bySeq.set(node.actorSeq, node);
  }

  const entries: ImportedAskEntry[] = [];
  for (let seq = 0; ; seq++) {
    const node = bySeq.get(seq);
    if (node === undefined || node.status !== "completed") {
      return { entries, ...(node === undefined ? {} : { next: node }) };
    }
    // The boundary must be present: Gate 3 has checked the entire precursor, so this is not an optimistic reading but a fulfillment of the invariant.
    const entry: ImportedAskEntry = {
      inputHash: node.inputHash,
      result: node.result,
      messageBoundary: node.messageBoundary!,
    };
    if (node.stats !== undefined) entry.stats = node.stats;
    entries.push(entry);
  }
}

/**
 * Trace back along the `resumed_from` chain to the most recent ancestor run that held the named actor session.
 *
 * Why chain walking is needed: An actor in run B hits the cache ⇒ B has never created a session for it (lazy creation), so
 * When a revision of B→C is to succeed the actor, the transcription only exists in A. count boundaries are copied across prefixes unchanged, so any
 * At the session ancestor, the boundary values ​​copied from B are directly available - this is the basis for chain revision.
 *
 * `resolvedModel` is taken from the same line as the session: pin means "don't change the model when continuing this transcription" and is taken from another line
 * It's committing to a transcription that doesn't belong to it.
 *
 * Ring defense (seen) is pure defense: supersede can only point to an earlier run that has ended, and cannot construct a ring. But if this while is true
 * Encountering damaged data is an endless loop, and the cost of defense is a Set.
 */
function resolveTranscriptSource(input: {
  actorName: string;
  journal: ImportedCacheJournalReader;
  startRunId: string;
}): { sessionId: string; resolvedModel?: string } | undefined {
  const { actorName, journal, startRunId } = input;
  const seen = new Set<string>();
  let runId: string | undefined = startRunId;

  while (runId !== undefined && !seen.has(runId)) {
    seen.add(runId);
    // Fetching rows by name and pushing down SQL, without reading persona: Previously, each candidate actor in each generation of the chain put the entire actor table (together with
    // Read each paragraph (system prompt) and then filter by name.
    const matches = journal.listActors(runId, { name: actorName, withPersona: false });
    // 0 = This actor does not exist in this generation (the chain is broken for this name); >1 = Duplicate name, session by name is a roll of the dice.
    // Both stop here instead of going back further: the session from the previous generation is not the source of this transcription.
    if (matches.length !== 1) return undefined;
    const actor = matches[0]!;
    if (actor.sessionId !== undefined) {
      return {
        sessionId: actor.sessionId,
        ...(actor.resolvedModel === undefined ? {} : { resolvedModel: actor.resolvedModel }),
      };
    }
    runId = journal.getRun(runId)?.resumedFrom;
  }
  return undefined;
}

/**
 * The number of messages in the source session at this moment; if reading fails, `undefined` will be returned.
 *
 * Two readers share this read (see {@link buildActorCandidate}):
 *
 *   - **Source Honesty Check** (number of entries ≥ prefix boundary). It combines the driver's **fail loud** semantics with the spec's **downgrade**
 *     Semantics tied together: driver's `seedActorTranscript` throws `DriverError` (corruption level,
 *     See property 3) over there, and the spec says missing transcription should silently downgrade to a fresh rerun. Both are correct, but the scope is different——
 *     **Foreseeable** shortages (session cleared/truncated) should discard candidates at build time, failure on the driver side
 *     Therefore, it degenerates into a cover-up when it really shouldn't happen.
 *   - **In flight ask continuation position** (see {@link resolveInFlightAsk}).
 *
 * Read failures are treated as "unfulfilled": the builder is not responsible for misclassification of the session store, and any source that cannot be read is not a usable source.
 * The number of entries must be consistent with the driver's accounting and core's rehydration - three readers have the same access interface, see
 * File header of workflow-actor-transcript.ts.
 */
async function countSource(
  transcripts: ActorTranscriptStore,
  sessionId: string,
): Promise<number | undefined> {
  try {
    return (await transcripts.messages({ sessionID: sessionId as SessionId })).length;
  } catch {
    return undefined;
  }
}

/**
 * Content table of world node: `inputHash` → Record queue arranged in journal insertion order (nth occurrence versus nth item).
 *
 * The key directly uses the inputHash** recorded by the predecessor without recalculation: the engine hash caliber of `{op,args}` (engine.ts
 * worldRead) is the value written into this column. Recalculating it is equivalent to copying a hash contract here, and once it drifts,
 * On the surface it is "an inexplicable cache miss".
 *
 * Only completed: failed world reads are re-executed (failure has no binding effect on new runs), not to mention running ones.
 * world-run and world-read have the same table - importing world-run is a **safety feature** rather than an optimization: revised continuation will never be silent
 * Replay the journaled effect once (the deployment script is run twice).
 */
/** Actor coordinate key (same shape as the engine's `refToString`). */
function actorKey(siteId: string, ordinal: number): string {
  return `${siteId}@${ordinal}`;
}

/** The predecessor ask lines are grouped by actor, and journal order is maintained within the group. */
function groupAsksByActor(nodes: readonly NodeRecord[]): Map<string, NodeRecord[]> {
  const groups = new Map<string, NodeRecord[]>();
  for (const node of nodes) {
    if (node.kind !== "ask" || node.actorSiteId === undefined || node.actorOrdinal === undefined) {
      continue;
    }
    const key = actorKey(node.actorSiteId, node.actorOrdinal);
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [node]);
    else group.push(node);
  }
  return groups;
}

function buildWorldQueues(nodes: readonly NodeRecord[]): ReadonlyMap<string, ImportedWorldEntry[]> {
  const world = new Map<string, ImportedWorldEntry[]>();
  for (const node of nodes) {
    if (node.kind !== "world-read" && node.kind !== "world-run") continue;
    if (node.status !== "completed") continue;
    const queue = world.get(node.inputHash);
    const entry: ImportedWorldEntry = {
      inputHash: node.inputHash,
      kind: node.kind,
      result: node.result,
    };
    if (queue === undefined) world.set(node.inputHash, [entry]);
    else queue.push(entry);
  }
  return world;
}

/**
 * Entry on the resume side: Rebuild the import cache of the revision run. **Any failure will only downgrade, and resume will not be refused**.
 *
 * Sharing the same {@link buildImportedCache} with the submission side - this is not a convenience for reuse, but a prerequisite for correctness: revise the run
 * The journal only contains the "arrived execution prefix". Unconsumed imports are compensated by this reconstruction. Different tables are calculated on both sides, which means
 * "Rebuild" became "build another one."
 *
 * Three reasons make "rebuild failure" different from "build failure on commit":
 *   - Revision run already exists. Rejecting resume is equivalent to turning a resumable run into a permanently stuck run;
 *   - Consumed hits are **true rows** in the journal of this run. Replay does not need this table - the self-contained nature of the run does not depend on it;
 *   - Unconsumed imports degenerate into live re-executions, the results are correct, and only the tokens that could have been saved are spent.
 *
 * So there is no distinction between the three reasons here: for resume, `run_not_found` (the predecessor is cleared) and
 * `missing_boundaries` is the same thing - "no cache available this time". The predecessor journal is therefore the continuation of the revision run
 * Dependence, but only acceleration structure**: it becomes more expensive if lost, but does not cause errors. Make a note of info so you can explain the bill later.
 *
 * **Without {@link AmendImportOptions.quietSessions}**: The predecessor that has reached this point has already terminated, and it does not exist in this process.
 * driver, nothing is writing to its session. Bringing in an empty set will cause the reconstructed table to have one less table than the one submitted.
 * `inFlight`, and both sides must be the same table (see the header of this file).
 */
export async function rebuildImportedCacheForResume(
  deps: AmendImportDeps,
  /** The resumed revision run with its `resumed_from` (the caller has confirmed that the latter is present). */
  run: { runId: string; predecessorRunId: string },
): Promise<ImportedRunCache | undefined> {
  const { predecessorRunId, runId } = run;
  const built = await buildImportedCache(deps, predecessorRunId);
  if (built.ok) return built.cache;
  deps.logger?.info?.("Dynamic workflow amend cache rebuild skipped; resuming without it", {
    event: "dynamic_workflow.amend.rebuild_skipped",
    module: "bootstrap.app",
    reason: built.reason,
    resumedFrom: predecessorRunId,
    runId,
  });
  return undefined;
}
