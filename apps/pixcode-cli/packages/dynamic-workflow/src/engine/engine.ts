/**
 * Deterministic state machine for the execution engine (implementation of Boundary A + downward drive to Boundary B + upward reward sink).
 *
 * The core does not do any I/O, does not read the clock, and does not use random numbers: decisions that change over time/scheduling are either recorded in the journal or
 * The set of deterministic rules of "per-site sequence number + actorSeq per actor FIFO" is fixed so that the first execution is verbatim with the replay.
 *
 * Key invariants:
 * - Instance identity = site id × execution sequence number of each site (nth ask#3 = ask#3@n). Actor identity = creation site × serial number.
 * - Journal decision: Check (siteId, ordinal) first for each host call; a hit is a short circuit (no driver call), and defensive
 *   Verify inputHash - if it is inconsistent, the entire run will fail loudly (structural error, never silent offset).
 * - Per-actor FIFO + actorSeq admission order + replay hold rules: see scheduler.ts (this file delegates the ask lifecycle to it).
 *
 * This document focuses on the run life cycle: host API entry, usage accounting, run settlement and event recording. User interface products, reports,
 * The method bodies of the world node, import cache, and run final state are each in the sibling module (engine-artifacts.ts / engine-report.ts /
 * engine-world.ts / engine-settlement.ts), read and write here through the {@link EngineState} seam of engine-state.ts
 * Private state; only thin delegates are left on this class (reason for splitting: oxlint max-lines limit of 400 lines). Two birth stage coordinates
 * Stamping functions (events and ProviderStop) are pure functions that live in engine-phase-stamp.ts and are read-only owned by this class.
 * `instancePhases` table.
 */

import { ImportedWorldQueue, matchImportedActor } from "./imported-cache.js";
import type { ArtifactContentOp, ArtifactPresetOp } from "../facade/registry.js";
import { AskScheduler, type SchedulerHost } from "./scheduler.js";
import type { ArtifactIdState, EngineState, ReportTally, RunSettlement } from "./engine-state.js";
import { declarePresetArtifact, publishContentArtifact } from "./engine-artifacts.js";
import { publishReport } from "./engine-report.js";
import { closeImportCache, readWorld, recoverImportClosure } from "./engine-world.js";
import { ReplaySettleOrder } from "./replay-order.js";
import { restoreFromJournal } from "./engine-resume.js";
import { settleCompleted, settleFailed, settleStopped } from "./engine-settlement.js";
import type { EngineConfig } from "./engine-config.js";
import {
  HoleRegistry,
  fillHole as fillHoleBody,
  reachHole,
  type FilledHole,
  type FillHoleResult,
  type HoleFill,
  type OpenHole,
} from "./engine-holes.js";
import type {
  ActorId,
  ArtifactRef,
  AskProgress,
  AskSpec,
  AskStats,
  AskWaitInfo,
  Caps,
  ConcurrencyChange,
  ImportedRunCache,
  InstanceRef,
  JournalStorePort,
  PersonaSpec,
  RunEvent,
  RunStallInfo,
  RunStatus,
  RunStopReason,
  ValidateFn,
  WorkflowDriver,
  WorkflowHostApi,
  WorkflowReportSink,
  WorldReadOp,
} from "./types.js";
import { refToString, WorkflowError } from "./types.js";
import { runLaunchedEvent } from "./engine-launch.js";
import { normalizePersona } from "./persona.js";
import { enrichProviderStopPhase, stampBirthPhase } from "./engine-phase-stamp.js";

/** Engine structure configuration (the definition is moved to engine-config.ts and exported in place here). */
export type { EngineConfig } from "./engine-config.js";

/** The final settlement of run (the definition is moved to engine-state.ts along with the settlement module, and then exported here). */
export type { RunSettlement } from "./engine-state.js";

interface SettledDeferred {
  promise: Promise<RunSettlement>;
  resolve: (value: RunSettlement) => void;
}

export class WorkflowEngine implements WorkflowHostApi, WorkflowReportSink {
  private readonly runId: string;
  private readonly driver: WorkflowDriver;
  private readonly journal: JournalStorePort;
  /**
   * The concurrency upper bound of this run. **Variable** (see {@link setMaxConcurrency}): only change `max_concurrency` at a time
   * The modifications are applied in-place on the living run. Replace the entire copy instead of changing the fields in place - those copies that have been recorded in the event and journal
   * caps must remain as they were written down (the object passed in by the caller is also not written back).
   */
  private caps: Caps;
  /**
   * Static specs per ask site. **Variable** (see {@link fillHole}): Complete it once and replace it with a list of valid scripts
   * (Superset of the original table). Replacing the whole instead of changing it in place is the same discipline as caps.
   */
  private askSpecs: ReadonlyMap<string, AskSpec>;
  private readonly validate: ValidateFn;
  private readonly scheduler: AskScheduler;

  /** Per-site execution sequence number counter (shared by ask/world-read/actor, site ids are different from each other). */
  private readonly ordinals = new Map<string, number>();
  /**
   * Number of stage entries, by name. **Not with**
   * `ordinals` table: the stage name is an arbitrary string by the author, a stage that happens to be called `report#1` cannot move that
   * The node number of the site (site-id stability) and vice versa.
   */
  private readonly phaseOrdinals = new Map<string, number>();
  /**
   * The name of the phase that control flow is currently in (maintained by `enterPhase`; the first token was previously undefined). Only used at casting points
   * Read - see {@link nextOrdinal}.
   */
  private currentPhase: string | undefined;
  /** Site → Lexical birth phases (see {@link EngineConfig.sitePhases}). Mutable, same routing table as `askSpecs`. */
  private sitePhases: ReadonlyMap<string, string>;
  /** Blank parking list and completion memory of this life (engine-holes.ts). */
  private readonly holes: HoleRegistry;
  /**
   * Instance(`siteId@ordinal`) → The stage name at which it was born. Stamping funnel written at casting point, read at {@link record}: Static cause and effect diagram copied by stages
   * Site, runtime instances must carry the same coordinates, otherwise the instances in a lane will be copied by every stage of that site
   * Claim simultaneously (shape of this bug: 20 subagents in each of the five stages, 100 shown in each of the five cards).
   */
  private readonly instancePhases = new Map<string, string>();

  /**
   * The **non-null valid actor name** that has been claimed in this run → the actor who claimed it (used to refer to the previous place in the failure message).
   * See the security instructions for plagiarism and replay of {@link createActor}.
   */
  private readonly actorNames = new Map<string, string>();

  /** Import cache of amend-resume (pure data, absent means this is not a revised continuation). */
  private readonly importedCache?: ImportedRunCache;
  /** World imports the consumption cursor of the queue (nth occurrence to nth item). */
  private readonly importedWorld: ImportedWorldQueue;
  /**
   * Whether the import cache is **closed**: set true before the first write and never reopen
   * ——A live subagent is about to execute the rewriting tool (the driver reports askMutating), or a world.run live execution.
   * After closing, the world node and the ask tool will no longer ask about the import table (the hash only compares text, and cannot compare that the workspace has been rewritten);
   * Pure ask(toolCalls 0) hits as usual. Recover from the `import-cache-closed` event when resume, see {@link recoverImportClosure}.
   */
  private importClosed = false;
  /**
   * replay's settlement order gate (docs/execution-engine.md "Replaying the settle order"): Hit the cache
   * Settlement is released according to the **first-born settlement order** recorded in the journal, rather than in the admission order - each site serial number after the join
   * It all depends on that order. Non-resume gates are always empty (everyone is allowed to pass).
   */
  private replaySettleOrder = ReplaySettleOrder.empty();
  /** The "ask instance that was live before the crash" (`siteId@ordinal`) recovered from the event during resume; non-resume is empty. */
  private liveAskInstances: ReadonlySet<string> = new Set();
  /** When resume resumes from the event sequence, "admit the ask instance earlier than closing the door"; the judgment of resume running on the fly is restored accordingly. */
  private queuedBeforeImportClose: ReadonlySet<string> = new Set();

  /**
   * The number of reports and item bytes published by this run (REPORT_CAPS counter for the two run-level upper limits). resume from
   * Journal's kind: "report" line recovery - the upper limit is run level, and must be counted continuously across resumes, otherwise a repeat
   * resume's run can report infinitely.
   */
  private reportTally: ReportTally = { count: 0, bytes: 0 };
  /**
   * The status of each **user interface product** id of this run. with `reportTally`
   * The same recovery method: rebuild from the `kind: "artifact"` line of the journal during resume, and then maintain it in memory——
   * The upper limit (32 ids / 16 versions per id) and the fact that the version numbers are all run-level must be continuous across resumes, otherwise a
   * Repeated resume runs can be released indefinitely.
   *
   * ⚠ Terminology: artifact = user surface artifact, not `RunSettlement.artifact` (top-level return value).
   */
  private readonly artifacts = new Map<string, ArtifactIdState>();
  /** Cumulative token usage (observation side: only accounting, only broadcasting, never let the run fail). */
  private spentTokens = 0;
  private runSettled = false;
  private runFailure?: WorkflowError;

  private readonly settledDeferred: SettledDeferred;
  /** The seam between sibling module free functions for reading and writing private states (configured with arrow closures in the constructor, see engine-state.ts). */
  private readonly state: EngineState;

  constructor(config: EngineConfig) {
    this.runId = config.runId;
    this.driver = config.driver;
    this.journal = config.driver.journal;
    // Keep a copy for yourself: the object in the hands of the caller (harness/run service) should not be overwritten because of a retune.
    this.caps = { maxConcurrency: config.caps.maxConcurrency };
    this.askSpecs = config.askSpecs;
    this.validate = config.validate;
    this.sitePhases = config.sitePhases ?? new Map();
    this.holes = new HoleRegistry(config.now ?? Date.now);
    this.importedCache = config.importedCache;
    this.importedWorld = new ImportedWorldQueue(config.importedCache?.world ?? new Map());

    let resolve!: (value: RunSettlement) => void;
    const promise = new Promise<RunSettlement>((res) => {
      resolve = res;
    });
    this.settledDeferred = { promise, resolve };

    this.state = {
      runId: this.runId,
      driver: this.driver,
      journal: this.journal,
      artifacts: this.artifacts,
      importedCache: this.importedCache,
      importedWorld: this.importedWorld,
      isRunSettled: () => this.runSettled,
      runError: () => this.runError(),
      failRun: (error) => this.failRun(error),
      record: (event) => this.record(event),
      nextOrdinal: (siteId) => this.nextOrdinal(siteId),
      holdForReplay: (instance, release) => {
        this.replaySettleOrder.hold(instance, release);
      },
      reportTally: () => this.reportTally,
      countReport: (bytes) => {
        this.reportTally = {
          count: this.reportTally.count + 1,
          bytes: this.reportTally.bytes + bytes,
        };
      },
      importClosed: () => this.importClosed,
      closeImport: () => {
        this.importClosed = true;
      },
      markSettled: (failure) => {
        this.runSettled = true;
        if (failure !== undefined) this.runFailure = failure;
        // The gate is permanently opened with settlement: all release actions still hanging on the sequence table will be released, otherwise the promises on the script side will be released.
        // Never fulfilled (the sandbox will be turned off, but the device running the script in the same process will hang).
        this.replaySettleOrder.open();
      },
      abortInFlight: (error, emitCancelled) => {
        this.scheduler.abortInFlight(error, emitCancelled);
        // A branch that rests on an empty space is the same rejection as a flying ask: nothing can complete it after settlement.
        this.holes.rejectAll(error);
      },
      resolveSettled: (settlement) => this.settledDeferred.resolve(settlement),
    };

    // caps is **readable** for the scheduler: setMaxConcurrency replaces this.caps entirely, and the dispatch criterion must see the new value
    // (See SchedulerHost.caps). The arrow closure instead of `this` in the object literal - the latter refers to the literal itself.
    const readCaps = (): Caps => this.caps;
    const host: SchedulerHost = {
      runId: this.runId,
      get caps(): Caps {
        return readCaps();
      },
      driver: this.driver,
      validate: this.validate,
      nextOrdinal: (siteId) => this.nextOrdinal(siteId),
      holdForReplay: (instance, release) => {
        this.replaySettleOrder.hold(instance, release);
      },
      record: (event) => this.record(event),
      isRunSettled: () => this.runSettled,
      runError: () => this.runError(),
      failRun: (error) => this.failRun(error),
      importCacheClosed: () => this.importClosed,
      wasLiveBeforeResume: (instance) => this.liveAskInstances.has(refToString(instance)),
      wasQueuedBeforeImportClose: (instance) =>
        this.queuedBeforeImportClose.has(refToString(instance)),
    };
    this.scheduler = new AskScheduler(host);

    const existing = this.journal.getRun(this.runId);
    if (existing === undefined) {
      // Revise run to start accounting from the cumulative value of the predecessor;
      // Brand new run is 0 if absent. The normalization (non-finite values ​​and negative numbers are rounded to the nearest decimal place) is here: this number must fall
      // The `spent_tokens` column, the protocol schema requires non-negative integers, and this is pure data beyond the harness boundary - a NaN
      // It will poison the column value and the projected patch at the same time, so the dirty value must die before writing to the library, rather than dying in the projected patch verification.
      const inherited = config.inheritedTokens ?? 0;
      this.spentTokens = Number.isFinite(inherited) ? Math.max(0, Math.floor(inherited)) : 0;
      this.journal.createRun({
        runId: this.runId,
        caps: this.caps,
        spentTokens: this.spentTokens,
        status: "running",
        // Metadata is only saved when creating a run; incoming scripts and session fields are saved for recovery and script_hash verification.
        // name is the display metadata later added to the same path. Default fields remain absent (undefined keys are not implemented).
        ...(config.scriptText === undefined ? {} : { scriptText: config.scriptText }),
        // It actually participates in the same metadata path as scriptText, and is only written once when creating a run: resume is read back from here.
        // Replay never accepts new arguments given by the caller.
        ...(config.args === undefined ? {} : { args: config.args }),
        ...(config.name === undefined ? {} : { name: config.name }),
        ...(config.scriptHash === undefined ? {} : { scriptHash: config.scriptHash }),
        ...(config.parentSessionId === undefined
          ? {}
          : { parentSessionId: config.parentSessionId }),
        ...(config.cwd === undefined ? {} : { cwd: config.cwd }),
        ...(config.toolCallId === undefined ? {} : { toolCallId: config.toolCallId }),
        // Lineage is also only written once when building a run: the revision is supersede (new run), and the predecessor line is zero-touched.
        ...(config.resumedFrom === undefined ? {} : { resumedFrom: config.resumedFrom }),
      });
    } else {
      // Preconditions for resume: The script must be the same byte by byte as when run was created. Hash
      // The inconsistency indicates that the caller reused the same runId with another script - the site id is the key of the journal, continue
      // The new script's site will be matched with the results of the old script. Reject **this resume** (thrown synchronously) instead of accepting it first
      // Then failRun: The latter will cover failed on a record that can still be resumed with the correct script.
      if (
        existing.scriptHash !== undefined &&
        config.scriptHash !== undefined &&
        existing.scriptHash !== config.scriptHash
      ) {
        throw new WorkflowError(
          "ScriptHashMismatch",
          `Cannot resume run ${this.runId}: its script changed (recorded hash ${existing.scriptHash}, ` +
            `got ${config.scriptHash}). Resume needs the byte-identical script; to run a revised ` +
            `script, start a new run with resume_from instead.`,
          { mismatch: { expected: existing.scriptHash, got: config.scriptHash } },
        );
      }
      // resume: The sequence gate, the actor's recorded ask count, report count and product status are restored from the journal (engine-resume.ts).
      ({ replaySettleOrder: this.replaySettleOrder, reportTally: this.reportTally } =
        restoreFromJournal(this.state, this.scheduler));
      // Usage is recovered from records (continuous across lifetimes).
      this.spentTokens = existing.spentTokens;
      // Revise the crash recovery of run: the import table is completely rebuilt, and "whether the door is closed" is not dropped into the database - accurate recovery from the event.
      if (this.importedCache !== undefined) {
        const recovered = recoverImportClosure(this.journal, this.runId);
        this.liveAskInstances = recovered.live;
        this.queuedBeforeImportClose = recovered.queuedBeforeClose;
        this.importClosed = recovered.closed;
      }
      this.journal.updateRunStatus(this.runId, "running");
    }
    this.record({ type: "run-started", runId: this.runId, caps: this.caps });
    // The anchor point is remembered only when run is created, and placed after run-started: the projection treats run-started as an entry creation event.
    // Anchor events just raise the water level for it (the default branch of the reducer).
    if (existing === undefined && config.launch !== undefined) {
      this.record(runLaunchedEvent(config.launch, config));
    }
    // Usage inherited (amend) or resumed (resume) is reposted here: projection treats `run-started` as
    // "Usage reset" (workflow-runs-started.ts peels off the settlement residual image of the previous life), so if it is not reissued, the card will be
    // The first live turn shows 0 before landing - and "this run has not been spent yet" is false. I don't have any live ask when
    // Even worse: the projection will stay stuck at 0 until the cold replay matches the uplink value.
    // Zero is not sent: reset itself has already said zero, and sending another one is a noise event that must be paid for every new run.
    if (this.spentTokens > 0) this.record({ type: "usage-updated", spentTokens: this.spentTokens });
  }

  /** run settlement promise: fulfilled on completion/failure/cancellation. */
  get settled(): Promise<RunSettlement> {
    return this.settledDeferred.promise;
  }

  /** Current run status. */
  status(): RunStatus {
    return this.journal.getRun(this.runId)?.status ?? "running";
  }

  // ——————————————————————————————— Boundary A ———————————————————————————————

  /**
   * Build an actor. **Valid name** is `normalizePersona` followed by `spec.name` (persona.name trumps name
   * Actual parameter), if it is not empty, it must be unique within this run - duplicate names will cause the entire run to fail loudly (DuplicateActorName).
   *
   * Why run-level failure instead of rename/warning: named actor is amend-resume cached imported identity key, while any
   * run are potential precursors for future revisions. Duplicate names in the precursors will cause import matching ambiguity.
   * The rule therefore takes effect for all runs, not just revision runs. Anonymous (absent or empty string) never checked, any number of legal -
   * Price adjudicated: Not eligible for caching.
   *
   * **replay security**: The duplication check table is purely memory-based and is generated with the engine instance. byte-for-byte resume of the same script in a **new**
   * In the engine instance, the same series of createActor calls are rerun from the beginning, so each name is registered exactly once, and the previous round will not be changed.
   * Your own registration is treated as a duplicate name. This is also the reason why it cannot be dropped into the journal - the dropped table will collide with itself during resume.
   *
   * **The attachment of the imported cache is also here** (amend-resume): Search `importedCache.actors` by effective name,
   * After the persona is normalized and consistent, the candidate is linked to the actor state of the scheduler. The reason why the comparison is done during **runtime** instead of
   * Static comparison of two scripts when submitting: name and persona are both run-time values ​​(the actual parameters of `agent()` can be dynamic expressions),
   * Static comparison is the second truth, which is what this package needs to guard against (see the `matchImportedActor` of imported-cache.ts for judgment).
   */
  createActor(siteId: string, name?: string, persona?: string | PersonaSpec): ActorId {
    this.assertRunning("createActor");
    const ordinal = this.nextOrdinal(siteId);
    const ref = { siteId, ordinal };
    const id = refToString(ref);
    const spec = normalizePersona(name, persona);
    const effectiveName = spec.name;
    if (effectiveName !== undefined && effectiveName !== "") {
      const claimed = this.actorNames.get(effectiveName);
      if (claimed !== undefined) {
        // assertRunning synchronization surface with the same attitude: createActor has no promise to reject, it can only throw.
        const err = new WorkflowError(
          "DuplicateActorName",
          `Subagent name "${effectiveName}" is used twice in this run (${claimed} and ${id}). ` +
            `A named subagent is the identity an amended re-run matches its cache by, so names must ` +
            `be unique; give this one its own name or drop the name to make it anonymous.`,
        );
        this.failRun(err);
        throw err;
      }
      this.actorNames.set(effectiveName, id);
    }
    this.scheduler.registerActor(ref, id, name, spec, matchImportedActor(this.importedCache, spec));
    // putActor is the replacement of the entire record, and sessionId / resolvedModel is the field owned by **driver**
    // (The former is written by ensureSession and the latter is written by the runtime factory on the host side). Here you must bring the existing value as it is.
    // Otherwise, when replay hits the same (siteId, ordinal), both will be erased.
    const existing = this.journal.getActor(this.runId, siteId, ordinal);
    this.journal.putActor({
      runId: this.runId,
      siteId,
      ordinal,
      name,
      persona: spec,
      sessionId: existing?.sessionId,
      resolvedModel: existing?.resolvedModel,
    });
    this.record({ type: "actor-created", actor: ref, name, persona: spec });
    return id;
  }

  ask(siteId: string, actorId: ActorId, instructions: string): Promise<unknown> {
    if (this.runSettled) return Promise.reject(this.runError());
    if (!this.scheduler.hasActor(actorId)) {
      // Unknown actor: The script/lowering contract was broken and the entire run failed loudly.
      const err = new WorkflowError("UnknownActor", `Unknown subagent handle: ${actorId}.`);
      this.failRun(err);
      return Promise.reject(err);
    }
    const spec = this.askSpecs.get(siteId);
    if (spec === undefined) {
      // The site table and schema synthesis come from the same compilation, so the miss can only be a wiring error (the two compilation products are
      // put together). `?? { typed: false }` will silently downgrade typed ask to untyped:
      // Do not register submit_result, use the last round of text as the result, and the schema verification disappears - a downgrade to
      // A type system that "results are always valid" is worse than no type system at all, so it's better to have the entire run fail loudly.
      const err = new WorkflowError(
        "MissingAskSpec",
        `Ask site ${siteId} has no spec: askSpecs is incomplete (compile output mismatch).`,
      );
      this.failRun(err);
      return Promise.reject(err);
    }
    return this.scheduler.admitAsk(siteId, actorId, instructions, spec);
  }

  /** world node (world-read / world-run): The method body is in readWorld of engine-world.ts. */
  worldRead(siteId: string, op: WorldReadOp, args: unknown[]): Promise<unknown> {
    return readWorld(this.state, siteId, op, args);
  }

  log(message: string): void {
    if (this.runSettled) return;
    this.record({ type: "log", message });
  }

  /**
   * Control flow passes through a `phase("…")` marker (Boundary A's `enterPhase`). Same posture as `log`: synchronized, no return value,
   * After settlement no-op, **do not drop journal line** - mark is not a site, there is no `dwf_node` to write.
   *
   * ordinal counts by name, using its own table ({@link phaseOrdinals}): the phase name and site id do not consume each other's
   * Serial number (site-id stability).
   * **Emitted every time it is evaluated**: The second round of `for { phase("B"); ask }` is the second entry of B; if "is the same as the current phase
   * If it has the same name, it will not be issued", and the round of the single-stage loop body will be lost. Resume will send the prefix again - we deliberately do not repeat it here.
   * (Deduplication requires the engine to read the event table), and the reducer performs monotonic reduction with `rounds = max(rounds, ordinal)`.
   */
  enterPhase(name: string): void {
    if (this.runSettled) return;
    const trimmed = name.trim();
    if (trimmed.length === 0) return;
    const ordinal = (this.phaseOrdinals.get(trimmed) ?? 0) + 1;
    this.phaseOrdinals.set(trimmed, ordinal);
    // Subsequent examples of casting were all born at this stage.
    this.currentPhase = trimmed;
    this.record({ type: "phase-entered", name: trimmed, ordinal });
  }

  /** The script reaches an uncompleted blank (the `hole` of Boundary A): the method body is in the reachHole of engine-holes.ts. */
  hole(siteId: string, name: string, prompt?: string): Promise<{ code: string }> {
    return reachHole(this.state, this.holes, siteId, name, prompt);
  }

  /**
   * The main agent completes a blank space (docs/execution-engine.md "The engine's part"): replace the specification table in one synchronization step
   * With stage tables, writing back valid scripts, remembering `hole-filled`, remembering code, releasing every branch where it stops. The method body is
   * fillHole of engine-holes.ts; the two no-ops (`not_waiting` / `settled`) will not be sent if they are not written.
   */
  fillHole(fill: HoleFill): FillHoleResult {
    return fillHoleBody(this.state, this.holes, fill, (askSpecs, sitePhases) => {
      this.askSpecs = askSpecs;
      this.sitePhases = sitePhases;
    });
  }

  /** Still waiting is left blank (snapshot projection: in addition to the event, the engine must be asked, there is no promise waiting after the process dies). */
  openHoles(): OpenHole[] {
    return this.holes.open();
  }

  /** Blank spaces that have been completed in this life. */
  filledHoles(): FilledHole[] {
    return this.holes.filledList();
  }

  /** Publish an intermediate result (`report` of Boundary A): The method body is in publishReport of engine-report.ts. */
  report(siteId: string, item: unknown, artifactId?: string): void {
    publishReport(this.state, siteId, item, artifactId);
  }

  /**
   * Publish a **content artifact** (`artifact.file` / `artifact.markdown`): The method body is in engine-artifacts.ts
   * publishContentArtifact.
   */
  publishArtifact(siteId: string, op: ArtifactContentOp, args: unknown[]): Promise<ArtifactRef> {
    return publishContentArtifact(this.state, siteId, op, args);
  }

  /**
   * Declare a **preset product** (`artifact.chart` / `table` / `metrics` / `board`): The method body is in
   * declarePresetArtifact of engine-artifacts.ts.
   */
  declareArtifact(siteId: string, op: ArtifactPresetOp, args: unknown[]): void {
    declarePresetArtifact(this.state, siteId, op, args);
  }

  // —————————————————————— Externally driven run life cycle ——————————————————————

  /** The sandbox script successfully returns the top-level artifact, and the settlement is completed: the method body is settledCompleted in engine-settlement.ts. */
  complete(artifact: unknown): void {
    settleCompleted(this.state, artifact);
  }

  /**
   * External stop: abort on the fly ask (deferred to Cancelled reject, reissue node-settled(cancelled)), run
   * Settlement `stopped(reason)`; completed journal entries are retained (can be resumed). Four reasons to take the same path:
   * `user` / `model` (initiator passed in from the cancel entry), `interrupted` (sandbox failure of harness),
   * `provider` (deterministic model-side error reported by driver via `stopRun`). `error` is only present for the latter two.
   * first-wins: Ignored after settlement. The method body is settledStopped in engine-settlement.ts.
   */
  stop(reason: RunStopReason, error?: WorkflowError, supersededBy?: string): void {
    settleStopped(this.state, reason, error, supersededBy);
  }

  /**
   * External failure: The failure dual of complete. Harness uses it to subprocess `{complete, ok:false, error}` (script throws),
   * Child process crashes, wall clock timeouts, NDJSON parsing failures, etc. are all classified as run failures.
   * Rather than pretending to be cancel - otherwise the failure of the journal will diverge from the results seen by the caller.
   * Take the internal failRun path: first-wins (for complete/cancel/internal failure), driver side cancel on the fly ask,
   * The journal run status failed + failure_json, the run-failure event was sent, and the settled settlement was failed.
   */
  fail(error: WorkflowError): void {
    this.failRun(error);
  }

  /**
   * Modify the run's own concurrency upper bound in place (docs/dynamic-workflow/concurrency.md "Two bounds on a run").
   * A revision with `max_concurrency` only applies to a living run: same runId, no successor, no supersede,
   * No one is missing from Ask on the fly - this is the whole difference between it and AmendWorkflow, and the only reason for its existence.
   *
   * Return **Whether it is really changed this time**. Both no-ops return false and do not write the library or send events: run has been settled (the host's
   * A race condition between the liveness check and this call - the caller falls back to a real amend), and the new value is the same as the current value.
   *
   * When changing to this, three things happen in the same synchronization step, so the three are always consistent: replacing the entire caps (currently read by the scheduler), writing
   * `dwf_run.caps_max_concurrency` (resume follows the caps in the line, and returns to the old upper bound if it is not dropped into the library), record one
   * `run-caps-changed`. **Raise** one more `pumpAll()` - the upper bound is read before dispatch, but no other events will
   * Trigger rescan, queued ask otherwise wait until next settlement. Turn it down and don’t recall the flying ask: They run as usual, the upper bound only cares
   * "Can I put another one in?"
   *
   * Clamping to `[1, ceiling]` belongs to the caller - the ceiling is a host fact (machine cores) that the engine cannot and should not see.
   * Here we only do the library normalization, which is the same as the `inheritedTokens` in the constructor: this number must be normalized
   * `caps_max_concurrency` (integer not null), a NaN will poison both the column value and the dispatch criterion.
   */
  setMaxConcurrency(maxConcurrency: number): boolean {
    if (this.runSettled) return false;
    if (!Number.isFinite(maxConcurrency)) return false;
    const previous = this.caps;
    const next = Math.max(1, Math.floor(maxConcurrency));
    if (next === previous.maxConcurrency) return false;
    const caps: Caps = { maxConcurrency: next };
    this.caps = caps;
    this.journal.updateRunCaps(this.runId, caps);
    this.record({ type: "run-caps-changed", runId: this.runId, caps, previous });
    if (next > previous.maxConcurrency) this.scheduler.pumpAll();
    return true;
  }

  // ———————————————————————————— Boundary B (Upward return) ——————————————————————————

  askSubmitAttempted(instance: InstanceRef, payload: unknown): void {
    this.scheduler.submitAttempted(instance, payload);
  }

  askTurnEnded(instance: InstanceRef, finalText: string): void {
    this.scheduler.turnEnded(instance, finalText);
  }

  /**
   * Progress observation within ask: **Pure passthrough**,
   * Same attitude as askStats → usage-updated - no scheduling changes, no inputHash input, replay no comparison.
   * In the same way as usage, late observations that arrive after settlement only lose events (there are no accounts to be entered here) and do not give a long tail to the completed run.
   */
  askProgress(instance: InstanceRef, progress: AskProgress): void {
    if (this.runSettled) return;
    this.record({ type: "node-progress", instance, ...progress });
  }

  askStats(instance: InstanceRef, stats: AskStats): void {
    this.scheduler.noteStats(instance, stats);
    this.spentTokens += stats.tokens;
    // Usage cannot be dropped into the database only once in createRun(0): accumulation without writing back will cause resume to restore zero usage.
    // It is persisted immediately after accumulation and earlier than the event - the event payload and the column value are generated in the same synchronization step, and they are always equal.
    this.journal.updateRunUsage(this.runId, this.spentTokens);
    // straggler stats arrived after settlement (the actual actor usage is not known until turn parsing, the last
    // ask's stats (always arrive later than complete/cancel) cannot send events as usual - events are appended after run-settled,
    // Downstream projection is not expected (run-settled must be the last event stream). Only accounting after settlement (usage line + noteStats
    // The node backfills are journal row updates, not events), and no more events will be sent. The account still needs to be credited: the run usage that can be resumed
    // Continuous across life cycles.
    if (this.runSettled) return;
    this.record({ type: "usage-updated", spentTokens: this.spentTokens });
  }

  askFailed(instance: InstanceRef, error: WorkflowError): void {
    this.scheduler.failed(instance, error);
  }

  /**
   * Deterministic model side error: node not settled,
   * The entire run is stopped with `stopped(provider)`. Calls arriving after run has settled are ignored by `stop`'s first-wins.
   */
  stopRun(error: WorkflowError): void {
    this.stop("provider", enrichProviderStopPhase(error, this.instancePhases));
  }

  /** Run-level stall observation: record only; calls arriving after run has resolved are ignored. */
  runStalled(info: RunStallInfo): void {
    if (this.runSettled) return;
    this.record({ type: "run-stalled", ...info });
  }

  // Three pure observations about adaptive concurrency: the engine only records,
  // Do not make any decisions based on them. run calls that arrive after the node has settled or the node has settled are ignored - that's a late observation,
  // Dropping the journal will only cause the tail of a completed run to grow.
  askWaiting(instance: InstanceRef, info: AskWaitInfo): void {
    if (this.runSettled || !this.scheduler.isLive(instance)) return;
    this.record({ type: "node-waiting", instance, ...info });
  }

  askExecuting(instance: InstanceRef): void {
    if (this.runSettled || !this.scheduler.isLive(instance)) return;
    this.record({ type: "node-executing", instance });
  }

  /**
   * The only driver observation that the engine relies on to make decisions: on the fly ask's subagent
   * About to rewrite workspace ⇒ Turn off import caching. Late observations (run or node resolved) are ignored, same pose as the two above.
   */
  askMutating(instance: InstanceRef): void {
    if (this.runSettled || !this.scheduler.isLive(instance)) return;
    closeImportCache(this.state, instance, "mutating-tool", this.scheduler.liveActorName(instance));
  }

  concurrencyChanged(change: ConcurrencyChange): void {
    if (this.runSettled) return;
    this.record({ type: "concurrency-changed", ...change });
  }

  // ———————————————————————————————— Internal ——————————————————————————————

  /** Run-level failure (first-wins): The method body is settledFailed in engine-settlement.ts. */
  private failRun(error: WorkflowError): void {
    settleFailed(this.state, error);
  }

  /**
   * The **unique** casting point for the site serial number (createActor/admitAsk first line/worldRead/report/artifact full
   * synchronized through it), and therefore the only recording point of the instance birth phase: this line is always executed in the same tick of the script call,
   * The event may not be - the `node-queued` of ask will be postponed by the hold rule until after the next mark.
   */
  private nextOrdinal(siteId: string): number {
    const next = (this.ordinals.get(siteId) ?? 0) + 1;
    this.ordinals.set(siteId, next);
    // Lexical priority, dynamic back-up: When two concurrent futures each have their own tags, the "most recently passed tag" depends entirely on who owns it.
    // Timing; the stage in the compile time table is the one the user sees in the confirmation diagram (docs/execution-engine.md).
    const phase = this.sitePhases.get(siteId) ?? this.currentPhase;
    if (phase !== undefined) this.instancePhases.set(refToString({ siteId, ordinal: next }), phase);
    return next;
  }

  private assertRunning(op: string): void {
    if (this.runSettled)
      throw (
        this.runFailure ??
        new WorkflowError("Cancelled", `Run already settled; ${op} is no longer accepted.`)
      );
  }

  private runError(): WorkflowError {
    return this.runFailure ?? new WorkflowError("Cancelled", "Run already settled.");
  }

  /**
   * Each event is both dropped into the journal (dwf_event, persistent) and fanned out via driver.emit (Boundary C, real-time).
   *
   * The only funnel for all events, the birth phase is also filled in here ({@link stampBirthPhase}). Got it via two routes
   * Must be **the same object**: bootstrap's `createJournalSequenceCapture` checks the sequence number according to reference equality.
   */
  private record(event: RunEvent): void {
    const stamped = stampBirthPhase(event, this.instancePhases);
    this.journal.appendEvent(this.runId, stamped);
    this.driver.emit(stamped);
  }
}
