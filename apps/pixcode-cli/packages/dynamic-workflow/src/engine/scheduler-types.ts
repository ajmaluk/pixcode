/**
 * scheduler.ts reaches the upper limit of oxlint max-lines (400 lines), and changes the scheduler’s internal type (Deferred/
 * AskNode / Actor) and the engine-injected dependency surface SchedulerHost are split into this file; the public surface is still exported from scheduler.ts
 * (SchedulerHost is exported there again, and the import path of engine.ts remains unchanged).
 *
 * The reason for separate files is not just the number of lines: the free functions in scheduler-submit.ts also need to get AskNode / SchedulerHost,
 * Import from here, neither side has to reverse import the scheduler itself.
 */

import type { ImportedActorState } from "./imported-cache.js";
import type {
  ActorId,
  ActorRef,
  AskSpec,
  AskStats,
  Caps,
  InstanceRef,
  PersonaSpec,
  RunEvent,
  SessionRef,
  ValidateFn,
  WorkflowDriver,
  WorkflowError,
} from "./types.js";

/** A promise that can be settled externally. */
export interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
}

export function defer<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Dependencies injected by the engine into the scheduler. */
export interface SchedulerHost {
  readonly runId: string;
  /**
   * The concurrency upper bound of this run. **Read now before each distribution**, not a copy copied during construction: `setMaxConcurrency` will be the whole copy
   * Replace the caps held by the engine (docs/dynamic-workflow/concurrency.md "Two bounds on a run"),
   * The scheduler's dispatch criteria must see the new value. The engine side therefore implements this property as a getter.
   */
  readonly caps: Caps;
  readonly driver: WorkflowDriver;
  readonly validate: ValidateFn;
  /** Assign the next execution sequence number of a site (shares a set of counters with world-read/actor). */
  nextOrdinal(siteId: string): number;
  /**
   * Releasing a hit subject to the replay settlement order (docs/execution-engine.md "Replaying the settle order").
   * `release` is executed immediately when it is not resume, or there is no such instance in the sequence table.
   */
  holdForReplay(instance: InstanceRef, release: () => void): void;
  /** Events both fall into the journal and fan out (Boundary C). */
  record(event: RunEvent): void;
  isRunSettled(): boolean;
  /** Run Error used to reject when settled. */
  runError(): WorkflowError;
  /** run level failed. */
  failRun(error: WorkflowError): void;
  /**
   * Whether import caching is turned off (amend-resume). The engine closes the door by itself
   * (The driver reports askMutating, or live's world-run), the scheduler only reads this bit - an ask turns live itself
   * **Not** closed: it hasn't changed anything.
   */
  importCacheClosed(): boolean;
  /** Whether the record line was run live before the crash (the engine resumes from the event during resume; non-resume is always false). */
  wasLiveBeforeResume(instance: InstanceRef): boolean;
  /**
   * Whether the admission of this record line occurs before the import cache is closed (restored in the order of events, see engine-world.ts
   * recoverImportClosure). The judgment of the continuation precursor in flying ask requires it to be accurately restored during resume; non-resume is always false.
   */
  wasQueuedBeforeImportClose(instance: InstanceRef): boolean;
}

/** A live ask node (which needs to be actually dispatched and executed). */
export interface AskNode {
  instance: InstanceRef;
  actor: Actor;
  actorSeq: number;
  instructions: string;
  hash: string;
  spec: AskSpec;
  deferred: Deferred<unknown>;
  repairsRemaining: number;
  nudgesRemaining: number;
  settled: boolean;
  dispatched: boolean;
  lastStats?: AskStats;
  /**
   * The beginning of the instruction calculated on admission (the first N characters of {@link AskNode.instructions}). Exists on one node instead of two places
   * Each is counted once: `node-queued` and `node-dispatched` must carry the same string (dispatching duplicate birth facts,
   * See `node-dispatched` in types.ts). The storage is guaranteed by the construction and does not rely on two calls to maintain synchronization.
   */
  instructionsHead?: string;
}

/** Actor running state maintained by the scheduler. */
export interface Actor {
  ref: ActorRef;
  id: ActorId;
  persona: PersonaSpec;
  name?: string;
  /** The number of ask nodes that the actor has recorded in the journal - during replay, the live nodes must wait for all of them to be admitted before being released. */
  recordedCount: number;
  /** The next actorSeq to be admitted. */
  nextAdmitSeq: number;
  /** The release action of the recording node that has arrived but is not admitted is suspended according to actorSeq (hold rule). */
  pendingRecorded: Map<number, () => void>;
  /** Release actions for live nodes that have arrived but are waiting for the recording node to be emptied, in order of arrival. */
  pendingLive: Array<() => void>;
  /** The live nodes to be dispatched have been admitted (FIFO = admission order). */
  liveQueue: AskNode[];
  /** The live node being executed (actor serial, at most one). */
  current?: AskNode;
  /** Sessions are created lazily, caching their promises (once per actor). */
  sessionPromise?: Promise<SessionRef>;
  session?: SessionRef;
  /**
   * The imported consumption state of amend-resume (the engine hangs after matching by name + persona in createActor, see
   * `matchImportedActor` of imported-cache.ts). If absent, the actor will be rerun.
   */
  imported?: ImportedActorState;
}
