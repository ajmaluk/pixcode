/**
 * engine.ts reaches the upper limit of oxlint max-lines (400 lines) and splits the explicit seams of the engine's private state into this file;
 * The public side is still exported from engine.ts.
 *
 * Several groups of methods of WorkflowEngine (user surface products, report, world node and import cache, run settlement) are split into brothers
 * Free functions in modules (engine-artifacts.ts / engine-report.ts / engine-world.ts / engine-settlement.ts).
 * They do not hold state individually, but read and write the engine's private fields through this seam: the seam is closed by the engine in the constructor with an arrow.
 * In assembly, the fields themselves are still private, so there is zero change to the public side of the engine; only a thin layer of delegate methods remains on the class.
 *
 * Variable scalars (report counts, import gates) are exposed with "read method + one-way write method" instead of getter/setter - the writing method is only
 * One (count only increments, door only closes), this is made clear on the seam surface.
 */

import type { ImportedWorldQueue } from "./imported-cache.js";
import type { ArtifactOp } from "../facade/registry.js";
import type {
  ImportedRunCache,
  InstanceRef,
  JournalStorePort,
  RunEvent,
  RunStopReason,
  WorkflowDriver,
  WorkflowError,
} from "./types.js";

/**
 * Final settlement of run: `completed`(script return)/
 * `errored` (script error, cannot be resumed) / `stopped` (stopped, can be resumed; `error` only
 * `provider` / `interrupted` present).
 */
export type RunSettlement =
  | { status: "completed"; artifact: unknown }
  | { status: "errored"; error: WorkflowError }
  | { status: "stopped"; reason: RunStopReason; supersededBy?: string; error?: WorkflowError };

/**
 * The status of a user interface product id in this run: which member type it belongs to, how many versions it has been successful in, (only preset) its
 * Normalized spec. All three are derived from journal rows, so resume reconstruction and live accounting result in the same table.
 */
export interface ArtifactIdState {
  kind: ArtifactOp;
  /** The number of successful versions (+1 for each success of the content member; the default statement is always 1). */
  versions: number;
  /** CanonicalJson of preset spec (the idempotent judgment of repeated declarations is compared against it). Content member absent. */
  spec?: string;
  /** This id is the deliverable of run (primary). Full run with at most one id; rebuild from completed line. */
  primary?: true;
}

/** Seam of engine private state: Free functions in sibling modules read and write WorkflowEngine's private fields through it. */
/**
 * Run-level report count: the sum of the number of items and the number of UTF-8 serialized bytes of item (`JSON.stringify(item)`, and
 * The bytes dropped into `result_json` are the same, so `sumResultBytes` can restore them as they are when resume).
 */
export interface ReportTally {
  count: number;
  bytes: number;
}

export interface EngineState {
  readonly runId: string;
  readonly driver: WorkflowDriver;
  readonly journal: JournalStorePort;
  /**
   * The status of each **user interface product** id of this run. resume from journal
   * The `kind: "artifact"` line is rebuilt and thereafter maintained in memory - the upper limit and version number are both run-level facts, continuous across resumes.
   *
   * ⚠ Terminology: artifact = user surface artifact, not `RunSettlement.artifact` (top-level return value).
   */
  readonly artifacts: Map<string, ArtifactIdState>;
  /** Import cache of amend-resume (pure data, absent means this is not a revised continuation). */
  readonly importedCache: ImportedRunCache | undefined;
  /** World imports the consumption cursor of the queue (nth occurrence to nth item). */
  readonly importedWorld: ImportedWorldQueue;

  isRunSettled(): boolean;
  /** Error used to reject / throw when run has settled. */
  runError(): WorkflowError;
  /** run-level failures (first-wins; see settleFailed in engine-settlement.ts). */
  failRun(error: WorkflowError): void;
  /** Events both fall into the journal and fan out (Boundary C); the birth stage is made up in the funnel of the engine. */
  record(event: RunEvent): void;
  /** Unique casting point for site serial number. */
  nextOrdinal(siteId: string): number;
  /**
   * Releasing a hit subject to the replay settlement order (docs/execution-engine.md "Replaying the settle order").
   * `release` is executed immediately when it is not resume, or there is no such instance in the sequence table.
   */
  holdForReplay(instance: InstanceRef, release: () => void): void;

  /** The number of reports and item bytes published by this run (REPORT_CAPS is a counter for the two run-level upper limits, continuous across resumes). */
  reportTally(): ReportTally;
  /** A report that has passed the upper limit check and is about to be dropped into the database: the number of items + 1, the number of bytes plus the number of serialized bytes of this item. */
  countReport(bytes: number): void;

  /** Whether the import cache is turned off. */
  importClosed(): boolean;
  /** Close the door (never reopen it). */
  closeImport(): void;

  /** Set run as settled; when failure is included, the reason for run-level failure is also recorded (for reuse by runError). */
  markSettled(failure?: WorkflowError): void;
  /** Abort all on-the-fly ask (delegated schedulers). */
  abortInFlight(error: WorkflowError, emitCancelled: boolean): void;
  /** Cash out `engine.settled`. */
  resolveSettled(settlement: RunSettlement): void;
}
