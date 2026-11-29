/**
 * ask scheduler: separate "per-actor FIFO + hold rules + concurrent upper limit dispatch + ask settlement" from the engine body.
 * Make both files focused and readable (and meet the maximum number of lines per file). The engine injects it via {@link SchedulerHost}
 * Dependencies (driver, caps, sequence number allocation, run-level failure), the scheduler is only responsible for the ask life cycle, regardless of the run life cycle.
 *
 * See the description at the top of engine.ts for key rules: hit short circuit, actorSeq admission order, replay hold rules, serial actors.
 *
 * The internal types and SchedulerHost are in scheduler-types.ts; the upward return processing of submit / turn is in scheduler-submit.ts
 * (Reason for splitting: oxlint max-lines limit is 400 lines). SchedulerHost is exported here again, and the import path remains unchanged.
 * Replay hits the hash mismatch error {@link hashMismatch} in hash-mismatch.ts (same reason).
 */

import { cachedAskFacts, headOfInstructions, type CachedAskFacts } from "./cached-ask-facts.js";
import { inputHash } from "./hash.js";
import { hashMismatch } from "./hash-mismatch.js";
import { importedAskRecord, type ImportedActorState } from "./imported-cache.js";
import { defer, type Actor, type AskNode, type Deferred, type SchedulerHost } from "./scheduler-types.js";
import { handleSubmitAttempted, handleTurnEnded, type SubmitSeam } from "./scheduler-submit.js";
import type {
  ActorId,
  ActorRef,
  AskMessage,
  AskSpec,
  AskStats,
  InstanceRef,
  JournalStorePort,
  NodeRecord,
  PersonaSpec,
  SessionRef,
} from "./types.js";
import {
  NUDGE_ATTEMPTS,
  refToString,
  REPAIR_ATTEMPTS,
  WorkflowError,
} from "./types.js";

export type { SchedulerHost } from "./scheduler-types.js";

export class AskScheduler {
  private readonly actors = new Map<ActorId, Actor>();
  private readonly actorOrder: Actor[] = [];
  private readonly liveNodes = new Map<string, AskNode>();
  /**
   * "Transcription earlier than this dispatch" ask instance (`siteId@ordinal`): the resume precursor is flying ask, and when resume
   * Redistributed according to the running line. They fall into the journal's stats to erase `worldToolCalls`, see {@link journaledStats}.
   * Not cleaning up after settlement - still checking it for late stats backfill.
   */
  private readonly priorTranscriptAsks = new Set<string>();
  /**
   * The number of ask lines that each actor has recorded in the journal (`siteId@ordinal` → number of lines), which is used by the resume branch of the engine
   * The read ask lines are built in one go ({@link seedRecordedAsks}). Reason for repair: registerActor was originally created every time
   * The actor reads the entire node table and then filters it - under wide fan-out, it is O(actor × row) decoding, and the answer to each ask is solved
   * with each report item. It is right to create the table once: an actor is always registered before its first ask, so the moment it is registered, the journal
   * The ask rows belonging to it can only come from previous lives; the table for a new run is empty.
   */
  private readonly recordedAsks = new Map<string, number>();
  private activeAsks = 0;

  /** The free function of scheduler-submit.ts checks the live node and settles according to the result (see {@link SubmitSeam}). */
  private readonly submitSeam: SubmitSeam;

  constructor(private readonly host: SchedulerHost) {
    this.submitSeam = {
      host,
      liveNode: (instance) => this.liveNodes.get(refToString(instance)),
      settleOk: (node, artifact) => this.settleOk(node, artifact),
      settleFailed: (node, error) => this.settleFailed(node, error),
    };
  }

  private get journal(): JournalStorePort {
    return this.host.driver.journal;
  }

  /** When resume, feed the ask line that has been dropped in this run (optional without result), and build {@link recordedAsks}. */
  seedRecordedAsks(askRows: readonly NodeRecord[]): void {
    for (const row of askRows) {
      if (row.kind !== "ask" || row.actorSiteId === undefined || row.actorOrdinal === undefined) {
        continue;
      }
      const actorKey = refToString({ siteId: row.actorSiteId, ordinal: row.actorOrdinal });
      this.recordedAsks.set(actorKey, (this.recordedAsks.get(actorKey) ?? 0) + 1);
    }
  }

  hasActor(id: ActorId): boolean {
    return this.actors.has(id);
  }

  /**
   * Register an actor (creation site × serial number). `imported` is an import candidate for amend-resume: the engine is already in
   * CreateActor has been matched by effective name + normalized persona, and the scheduler is only responsible for consuming it.
   */
  registerActor(
    ref: ActorRef,
    id: ActorId,
    name: string | undefined,
    persona: PersonaSpec,
    imported?: ImportedActorState,
  ): Actor {
    const recordedCount = this.recordedAsks.get(refToString(ref)) ?? 0;
    const actor: Actor = {
      ref,
      id,
      persona,
      name,
      recordedCount,
      nextAdmitSeq: 0,
      pendingRecorded: new Map(),
      pendingLive: [],
      liveQueue: [],
      ...(imported === undefined ? {} : { imported }),
    };
    // The sessionId recorded in the journal cannot be pre-parsed into actor.session/sessionPromise:
    // Let ensureSession after resume skip driver.createActorSession. But the session table of the production driver
    // **Only** populated in createActorSession, startAsk looks up the session by table - so resume redistributes each
    // ask all failed with "unknown session". Both pure replay (zero dispatch) and fake driver (startAsk does not look up the table) are exposed
    // No more it. The session identity is owned by the driver (the production casting function is purely determined by (runId, actorRef), and when re-hanging
    // (cast the same id); the journal's dwf_actor.session_id is a record, not an authority, so it will never be used here.
    // Journal short-circuit session - the first dispatch will always go through driver.createActorSession (see ensureSession).
    this.actors.set(id, actor);
    this.actorOrder.push(actor);
    return actor;
  }

  /** Accept once ask: Short-circuit if the completion hit (follow the hold rule), live will be distributed if the running hits or misses. */
  admitAsk(siteId: string, actorId: ActorId, instructions: string, spec: AskSpec): Promise<unknown> {
    const actor = this.actors.get(actorId)!;
    const ordinal = this.host.nextOrdinal(siteId);
    const instance: InstanceRef = { siteId, ordinal };
    const hash = inputHash(instructions);
    const deferred = defer<unknown>();

    const recorded = this.journal.getNode(this.host.runId, siteId, ordinal);
    if (recorded !== undefined) {
      // A hit is a defensive check inputHash - inconsistency indicates that the purity contract is broken and the run fails loudly.
      if (recorded.inputHash !== hash) {
        const err = hashMismatch(instance, recorded.inputHash, hash);
        this.host.failRun(err);
        return Promise.reject(err);
      }
      const seq = recorded.actorSeq ?? 0;
      const reconcile = (): void =>
        actor.imported?.reconcileRecorded(
          seq,
          recorded.inputHash,
          this.host.wasLiveBeforeResume(instance),
          this.host.wasQueuedBeforeImportClose(instance),
        );
      if (recorded.status === "running") {
        // Crash in execution: re-live dispatch according to the recorded actorSeq position (the hold rule guarantees its admission order).
        // The transcription of this article already contains the messages that were sent in the previous round, so click "Transcription earlier than this distribution" to record the stats.
        actor.pendingRecorded.set(seq, () => {
          reconcile();
          this.admitLive(instance, actor, seq, instructions, hash, spec, deferred, true);
        });
      } else {
        // completed/failed: short circuit settlement, no driver call. Birth facts are obtained **on the spot** after reconciliation
        // (Whether the answer is read from the predecessor's transcription depends on the import consumption state at the moment; the event may be delayed by the settlement sequence gate).
        actor.pendingRecorded.set(seq, () => {
          reconcile();
          this.releaseCachedAsk(instance, recorded, deferred, cachedAskFacts(actor.ref, seq, instructions, actor.imported));
        });
      }
      this.drainAdmission(actor);
      return deferred.promise;
    }

    // Miss (fresh): Register to pendingLive, admit and allocate new actorSeq in order of arrival after the record node is drained.
    // After assigning to seq, first ask the import cache (amend-resume): a hit means cached settle, not live.
    actor.pendingLive.push(() => {
      const seq = actor.nextAdmitSeq++;
      if (this.tryImportedSettle(instance, actor, seq, hash, instructions, deferred)) return;
      // Only after the miss does you know whether it is a "flying ask of the continuation pioneer" - the decision is made along with the difference in the take.
      const carried = actor.imported?.carriedAt(seq) === true;
      this.admitLive(instance, actor, seq, instructions, hash, spec, deferred, carried);
    });
    this.drainAdmission(actor);
    this.pumpAll();
    return deferred.promise;
  }

  /**
   * Admit an ask as a live node: create the node, drop the running record after admission, join the queue and record the event.
   *
   * If `priorTranscript` is true, it means that this article does not start from empty transcription (the precursor is flying ask, or resume is running according to
   * row redistribution) - it only affects how stats are logged, see {@link journaledStats}.
   */
  private admitLive(
    instance: InstanceRef,
    actor: Actor,
    seq: number,
    instructions: string,
    hash: string,
    spec: AskSpec,
    deferred: Deferred<unknown>,
    priorTranscript = false,
  ): void {
    if (priorTranscript) this.priorTranscriptAsks.add(refToString(instance));
    // The beginning of the instruction is derailed with the birth event (docs/execution-engine.md "Events"): the instructions here are still
    // The author's original text - driver quality / schema endnotes are only added in startAsk, so the engine words will not be mixed into the summary.
    // Count once and exist on the node: the distribution must repeat the birth fact, and the two events must be the same string.
    const instructionsHead = headOfInstructions(instructions);
    const node: AskNode = {
      instance,
      actor,
      actorSeq: seq,
      instructions,
      hash,
      spec,
      deferred,
      repairsRemaining: REPAIR_ATTEMPTS,
      nudgesRemaining: NUDGE_ATTEMPTS,
      settled: false,
      dispatched: false,
      ...(instructionsHead === undefined ? {} : { instructionsHead }),
    };
    this.liveNodes.set(refToString(instance), node);
    // Fall after admission to running (with actorSeq + inputHash): The resume node that crashes during execution can be redistributed accordingly.
    this.journal.putNode({
      runId: this.host.runId,
      siteId: instance.siteId,
      ordinal: instance.ordinal,
      kind: "ask",
      actorSiteId: actor.ref.siteId,
      actorOrdinal: actor.ref.ordinal,
      actorSeq: seq,
      inputHash: hash,
      status: "running",
    });
    actor.liveQueue.push(node);
    this.host.record({
      type: "node-queued",
      instance,
      kind: "ask",
      actor: actor.ref,
      actorSeq: seq,
      ...(instructionsHead === undefined ? {} : { instructionsHead }),
    });
    // Switching to live does not turn off the import cache. Once closed here: any ask live
    // This means that the workspace may be overwritten. That's using the clock instead of the dependency - the one after the first miss in the same Promise.all
    // Brothers ask are all invalidated, and there is no dependence between them (actually measured 50-way fan-out lost 6 hits, 5-way fan-out
    // Throw away the only 1). What is closed now is the **first write**: reported by the driver when the subagent is about to execute the rewrite tool
    // askMutating, or a world.run live execution; the world before this is the same as the world left by the predecessor, and cache hits are true.
  }

  /**
   * fresh ask asks once to import the cache (amend-resume) during admission. Hits **cached settle** and returns true
   * (The caller is no longer live); judgment and disagreement accounting are all in {@link ImportedActorState}.
   *
   * Write a line of **true** dwf_node when hit, and only send `node-settled cached:true` - hit with replay
   * {@link releaseCachedAsk} Same attitude: no node-queued / node-dispatched,
   * Does not enter the liveQueue, does not create a session, and does not occupy `actor.current`. That settlement is therefore a birth event, a reissue of the birth fact,
   * And name the session that holds this exchange in the predecessor ({@link cachedAskFacts}).
   */
  private tryImportedSettle(
    instance: InstanceRef,
    actor: Actor,
    seq: number,
    hash: string,
    instructions: string,
    deferred: Deferred<unknown>,
  ): boolean {
    // Caching is turned off ⇒ only put **pure** ask (precursor notes toolCalls === 0): it only relies on the command and transcription prefix, and the workspace
    // has nothing to do, so the answer to the old world is also true to the new world; the entry with the tool also transfers the same hash to the live-it read
    // The workspace may have been overwritten. The ask that transferred live makes the actor different (the transcription will be different from now on), and the consumed prefix is ​​still the seed
    // The basis for the boundary.
    const entry = this.host.importCacheClosed()
      ? actor.imported?.takeIfPure(seq, hash)
      : actor.imported?.take(seq, hash);
    if (entry === undefined) return false;
    this.journal.putNode(importedAskRecord(this.host.runId, instance, actor.ref, seq, hash, entry));
    const facts = cachedAskFacts(actor.ref, seq, instructions, actor.imported);
    this.host.record({ type: "node-settled", instance, outcome: "ok", cached: true, ...facts });
    deferred.resolve(entry.result);
    return true;
  }

  // ———————————————————————————————— Return upward ——————————————————————————————

  /** submit_result arrives: The method body is handleSubmitAttempted in scheduler-submit.ts. */
  submitAttempted(instance: InstanceRef, payload: unknown): void {
    handleSubmitAttempted(this.submitSeam, instance, payload);
  }

  /** Turn ends (without submit): The method body is in handleTurnEnded of scheduler-submit.ts. */
  turnEnded(instance: InstanceRef, finalText: string): void {
    handleTurnEnded(this.submitSeam, instance, finalText);
  }

  noteStats(instance: InstanceRef, stats: AskStats): void {
    const node = this.liveNodes.get(refToString(instance));
    if (node !== undefined) {
      node.lastStats = stats;
      return;
    }
    // The node has left liveNodes - typed-accept dominant path: submit stops turning and is dropped when settling, while the real
    // The actor usage is not known until the turn is parsed (after submit), so stats arrive after settlement. Backfill settled
    // Journal records: only add/overwrite stats, retain status/result/actorSeq/inputHash/error/kind/actor status.
    // Best effort and idempotent; budget deductions are still in engine.askStats (only journal integrity is supplemented here).
    const recorded = this.journal.getNode(this.host.runId, instance.siteId, instance.ordinal);
    if (recorded === undefined) return;
    this.journal.putNode({ ...recorded, stats: this.journaledStats(instance, stats) });
  }

  /**
   * Dropped journal's stats: **Transcribed earlier than this dispatch** ask erased `worldToolCalls`.
   *
   * Root cause: The driver's tool counter is in memory and is cleared every time ask starts, so the ask that follows an existing transcription only counts
   * After getting these rounds of my own, there are not even a single original tool call in the transcription. The consequences of underreporting are not inaccurate accounts (that’s tokens)
   * thing), but the purity criterion is polluted: an ask reporting 0 will be treated as a pure entry by subsequent revisions, and will still be removed from the cache after closing
   * Settlement - and it actually touched the workspace. The absence of this key means "touched" (conservative reading), so erasing it is an honest record.
   * tokens / toolCalls / turns Note: these are usage quantities, not purity claims.
   */
  private journaledStats(instance: InstanceRef, stats: AskStats): AskStats {
    if (!this.priorTranscriptAsks.has(refToString(instance))) return stats;
    const { worldToolCalls: _unreliable, ...rest } = stats;
    return rest;
  }

  failed(instance: InstanceRef, error: WorkflowError): void {
    const node = this.liveNodes.get(refToString(instance));
    if (node === undefined || node.settled) return;
    this.settleFailed(node, error);
  }

  /** Live ask whether the instance is still flying (admitted, unsettled) - current limiting observation events are only meaningful for such nodes. */
  isLive(instance: InstanceRef): boolean {
    const node = this.liveNodes.get(refToString(instance));
    return node !== undefined && !node.settled;
  }

  /** The valid name of the subagent to which ask belongs when in Fei (used for naming in the closing event); when not in Fei, it is undefined. */
  liveActorName(instance: InstanceRef): string | undefined {
    const node = this.liveNodes.get(refToString(instance));
    return node === undefined || node.settled ? undefined : node.actor.persona.name;
  }

  /** Abort all in-flight ask:run when canceling/failing. Reissue node-settled(cancelled) when emitCancelled is true. */
  abortInFlight(error: WorkflowError, emitCancelled: boolean): void {
    for (const node of this.liveNodes.values()) {
      if (node.settled) continue;
      node.settled = true;
      if (node.dispatched) this.host.driver.cancelAsk(node.instance);
      if (emitCancelled) {
        this.host.record({ type: "node-settled", instance: node.instance, outcome: "cancelled" });
      }
      node.deferred.reject(error);
    }
    this.liveNodes.clear();
    this.activeAsks = 0;
  }

  // ———————————————————————————————— Internal: Admission/Distribution ————————————————————————————

  private drainAdmission(actor: Actor): void {
    let progressed = true;
    while (progressed) {
      progressed = false;
      const release = actor.pendingRecorded.get(actor.nextAdmitSeq);
      if (release !== undefined) {
        actor.pendingRecorded.delete(actor.nextAdmitSeq);
        actor.nextAdmitSeq++;
        release();
        progressed = true;
        continue;
      }
      if (actor.nextAdmitSeq >= actor.recordedCount && actor.pendingLive.length > 0) {
        const admit = actor.pendingLive.shift()!;
        admit();
        progressed = true;
      }
    }
    this.pumpActor(actor);
  }

  /**
   * Ask that hits the record: Release according to the **settlement order** recorded by the journal (docs/execution-engine.md
   * "Replaying the settlement order"). The hold rule determines the admission order within the same actor and across actors.
   * The order of completion requires this gate to be returned - each journal call after the await of the fanout branch is numbered according to it.
   */
  private releaseCachedAsk(instance: InstanceRef, recorded: NodeRecord, deferred: Deferred<unknown>, facts: CachedAskFacts): void {
    this.host.holdForReplay(instance, () => this.settleCachedAsk(instance, recorded, deferred, facts));
  }

  private settleCachedAsk(instance: InstanceRef, recorded: NodeRecord, deferred: Deferred<unknown>, facts: CachedAskFacts): void {
    if (recorded.status === "completed") {
      this.host.record({ type: "node-settled", instance, outcome: "ok", cached: true, ...facts });
      deferred.resolve(recorded.result);
    } else {
      // Logged failures are also subject to short-circuit replay: the script may have try/catched it and branched accordingly, and the replay must replay the same rejection.
      this.host.record({ type: "node-settled", instance, outcome: "failed", cached: true, error: recorded.error, ...facts });
      deferred.reject(WorkflowError.fromJSON(recorded.error!));
    }
  }

  /**
   * Re-scan the dispatch queue of each actor. The public interface is only for one caller: after the engine raises the concurrency upper bound of this run,
   * Adjust it (docs/dynamic-workflow/concurrency.md "Two bounds on a run"). The upper bound itself is
   * {@link pumpActor} is read before each dispatch, but no other events will trigger a rescan - queued ask
   * Otherwise, you have to wait until the next settlement before taking action, and "run a few more immediately after raising it" is exactly what this command buys.
   */
  pumpAll(): void {
    for (const actor of this.actorOrder) this.pumpActor(actor);
  }

  private pumpActor(actor: Actor): void {
    if (this.host.isRunSettled()) return;
    if (actor.current !== undefined) return;
    if (actor.liveQueue.length === 0) return;
    if (this.activeAsks >= this.host.caps.maxConcurrency) return;
    const node = actor.liveQueue.shift()!;
    actor.current = node;
    this.activeAsks++;
    void this.dispatch(node);
  }

  private async dispatch(node: AskNode): Promise<void> {
    let session: SessionRef;
    try {
      session = await this.ensureSession(node.actor);
    } catch (cause) {
      if (this.host.isRunSettled() || node.settled) return;
      // Bring the text of cause into message: WorkflowError.toJSON only falls in code/message, and cause does not enter journal.
      // No one keeps logs, so "Failed to create actor session" becomes an undiagnosable black box in the GUI/journal
      // (The bottom layer on the real machine is actually the FOREIGN KEY constraint failed of session_task_link).
      this.settleFailed(
        node,
        new WorkflowError(
          "DriverError",
          `Failed to create the subagent session: ${describeCause(cause)}`,
          { cause },
        ),
      );
      return;
    }
    if (this.host.isRunSettled() || node.settled) return;
    // node-dispatched after the session is ready (docs/dynamic-workflow/concurrency.md "Two bounds on a run"). Process level concurrency gate
    // Not here: it requests admission by model and lives in runtime deps under the driver (decision 34/38); the scheduler only observes
    // Ask-level upper bound per-run (Decision 17).
    // This one repeats the birth fact of the instance (`node-dispatched` in types.ts): the ones the scheduler has on hand
    // Similar to its `node-queued` counterpart, the two birth stage names are filled in by the engine according to the same casting table in the record.
    this.host.record({
      type: "node-dispatched",
      instance: node.instance,
      kind: "ask",
      actor: node.actor.ref,
      ...(node.actor.name === undefined ? {} : { actorName: node.actor.name }),
      ...(node.actor.persona.model === undefined
        ? {}
        : { actorPersonaModel: node.actor.persona.model }),
      ...(node.instructionsHead === undefined ? {} : { instructionsHead: node.instructionsHead }),
    });
    node.dispatched = true;
    const message: AskMessage = {
      instructions: node.instructions,
      typed: node.spec.typed,
      schema: node.spec.schema,
    };
    this.host.driver.startAsk(session, node.instance, message);
  }

  private ensureSession(actor: Actor): Promise<SessionRef> {
    if (actor.sessionPromise !== undefined) return actor.sessionPromise;
    // The seed is only known at the divergence point (discovered during runtime), so it must be handed over to the driver from the engine side here - the engine holds it.
    // In the import state, the driver holds the session store, and this signature is the minimum convergence point of the two.
    const seed = actor.imported?.seed();
    const promise = this.host.driver.createActorSession(actor.ref, actor.persona, seed).then((session) => {
      actor.session = session;
      // resolvedModel is written **inside** createActorSession by the runtime factory on the host side (it only knows
      // which model "lite" falls into). putActor is the replacement of the entire record, so this write must read back the value just written
      // Bring it over, otherwise it will be erased here - the audit and resume basis for gear resolution will be lost.
      const resolvedModel = this.journal.getActor(
        this.host.runId,
        actor.ref.siteId,
        actor.ref.ordinal,
      )?.resolvedModel;
      this.journal.putActor({
        runId: this.host.runId,
        siteId: actor.ref.siteId,
        ordinal: actor.ref.ordinal,
        name: actor.name,
        persona: actor.persona,
        sessionId: session.id,
        resolvedModel,
      });
      return session;
    });
    actor.sessionPromise = promise;
    return promise;
  }

  // ———————————————————————————————— Internal: Settlement ——————————————————————————————

  private settleOk(node: AskNode, artifact: unknown): void {
    if (node.settled) return;
    node.settled = true;
    this.journal.putNode(this.nodeRecordFor(node, { status: "completed", result: artifact }));
    this.host.record({ type: "node-settled", instance: node.instance, outcome: "ok" });
    this.finishLiveNode(node);
    node.deferred.resolve(artifact);
  }

  private settleFailed(node: AskNode, error: WorkflowError): void {
    if (node.settled) return;
    node.settled = true;
    // Settlement failures must fall into the journal (overriding the running time of admission): failure is "complete", and the script may have observed the rejection
    // And branching accordingly, replay must reproduce it - failure to journalize is a requirement for replay correctness, not an option.
    this.journal.putNode(this.nodeRecordFor(node, { status: "failed", error: error.toJSON() }));
    this.host.record({ type: "node-settled", instance: node.instance, outcome: "failed", error: error.toJSON() });
    this.finishLiveNode(node);
    // If the node fails, only the ask will be rejected, and the entire run will not fail (the script can be try/catch).
    node.deferred.reject(error);
  }

  private finishLiveNode(node: AskNode): void {
    this.liveNodes.delete(refToString(node.instance));
    if (node.actor.current === node) {
      node.actor.current = undefined;
      this.activeAsks--;
    }
    this.pumpAll();
  }

  private nodeRecordFor(
    node: AskNode,
    outcome: { status: "completed"; result: unknown } | { status: "failed"; error: NodeRecord["error"] },
  ): NodeRecord {
    const record: NodeRecord = {
      runId: this.host.runId,
      siteId: node.instance.siteId,
      ordinal: node.instance.ordinal,
      kind: "ask",
      actorSiteId: node.actor.ref.siteId,
      actorOrdinal: node.actor.ref.ordinal,
      actorSeq: node.actorSeq,
      inputHash: node.hash,
      status: outcome.status,
    };
    if (outcome.status === "completed") record.result = outcome.result;
    else record.error = outcome.error;
    if (node.lastStats !== undefined)
      record.stats = this.journaledStats(node.instance, node.lastStats);
    return record;
  }
}

/** cause → A line of bounded text (Error takes message, and the rest is String(); if empty, give placeholder). */
function describeCause(cause: unknown): string {
  const text = cause instanceof Error ? cause.message : String(cause);
  const trimmed = text.trim();
  if (trimmed.length === 0) return "unknown error";
  return trimmed.length > 300 ? `${trimmed.slice(0, 300)}…` : trimmed;
}
