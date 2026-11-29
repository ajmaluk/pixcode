/**
 * The boundary types of the execution engine.
 *
 * This module is a vocabulary of pure types + structural errors + constants, and all three boundaries are contracted by it:
 * - Boundary A (host API): The facade shim of the sandbox script calls {@link WorkflowHostApi}.
 * - Boundary B (driver port): The engine core (deterministic state machine) drives down {@link WorkflowDriver},
 *   The driver reports progress upward through {@link WorkflowReportSink}.
 * - Journal: {@link JournalStorePort} exposes run/actor/node/event records in a warehousing method,
 *   The in-memory implementation will naturally fall into place with future SQLite implementations (the synchronization method fits node:sqlite's DatabaseSync and keeps the core deterministic).
 */

import type {
  ArtifactContentOp,
  ArtifactOp,
  ArtifactPresetOp,
  WorldReadOp,
} from "../facade/registry.js";
import type { AskProgress, AskStats } from "./ask-observation-types.js";
import type { ActorSessionSeed } from "./imported-cache-types.js";
import type {
  GetNodeOptions,
  ListActorsOptions,
  ListEventsOptions,
  ListNodesOptions,
} from "./journal-read-types.js";

// ————————————————————————————————————————————————————————————————
// identity
// ————————————————————————————————————————————————————————————————

/**
 * The identity of an ask instance: site id × execution sequence number (ordinal) of each site.
 * The nth call to `ask("ask#3", …)` is the instance `ask#3@n` (ordinal starts from 1).
 */
export interface InstanceRef {
  siteId: string;
  ordinal: number;
}

/** Actor identity: creation site × sequence number (isomorphic to InstanceRef, but the semantics is actor instead of ask). */
export interface ActorRef {
  siteId: string;
  ordinal: number;
}

/**
 * Opaque actor handle passed to the script. The `Agent` on the script side just holds a thin wrapper around it.
 * The engine internally maps ActorId back to {@link ActorRef}; the format is invisible to scripts, but needs to be stable and parsable.
 */
export type ActorId = string;

/** Render InstanceRef / ActorRef to stable string `site@ordinal` for logs and handles. */
export function refToString(ref: InstanceRef | ActorRef): string {
  return `${ref.siteId}@${ref.ordinal}`;
}

// ————————————————————————————————————————————————————————————————
// persona/ask message
// ————————————————————————————————————————————————————————————————

/**
 * Frozen actor persona, handed to {@link WorkflowDriver.createActorSession}.
 *
 * persona only has identity (name + system prompt). Model level (`model?: "main" | "lite"`)
 * and tool-level (`tools?: "default" | "readonly" | "none"`) have been deprecated: the host has no lite model source, and
 * The only thing you can buy in the tool stall is "the referee cannot change the file" - ordinary sub-agents do not rely on the stall to guarantee this, just make it clear in the ask text.
 * Subagents always run on the current model of the parent session, with the complete working toolset minus interactive tools that may hang/override their authority.
 * Whether to register submit_result is determined by the driver combined with the site map (fully untyped actors are not registered).
 * Don't express it here - keep persona only describing identity.
 *
 * 2026-09-26 Postscript: Persona can name a **specific** model (`model`, docs/dynamic-workflow/authoring.md
 * "Choosing a model per subagent"). That's not the exit gear coming back: the gear wants the host to give a mapping it doesn't have,
 * And here is the model name written verbatim by the script. When launched, it has been parsed into the binding table against the host's model directory (run-launched's
 * `modelBindings`). The engine only remembers the name and never interprets it - table lookup and session creation are the host's business (bootstrap's
 * workflow-actor-model.ts). It is not part of the cache identity (matchImportedActor of imported-cache.ts).
 */
export interface PersonaSpec {
  name?: string;
  system?: string;
  /** The name of the model written verbatim by the script (`ModelRef` has been lowered to its name in lowering); absent = the subagent model on which run was run. */
  model?: string;
  /**
   * The tool budget for each ask (docs/dynamic-workflow/authoring.md "A subagent's search budget").
   * The engine only records but does not interpret; the driver sets an upper limit for WebSearch accordingly. Like `model`, the identity is not cached.
   */
  budget?: PersonaBudget;
}

/** tool budget for persona. `webSearch`: The number of WebSearchs for each ask, an integer from 0 to {@link MAX_WEB_SEARCH_BUDGET_PER_ASK}. */
export interface PersonaBudget {
  webSearch?: number;
}

/** The default upper limit of WebSearch for each ask: takes effect when persona does not write `budget.webSearch`. */
export const DEFAULT_WEB_SEARCH_BUDGET_PER_ASK = 128;

/** Maximum writable WebSearch limit for persona (shared with engine normalization at compile time 9013). There is no "no limit": degraded models will continue to be searched. */
export const MAX_WEB_SEARCH_BUDGET_PER_ASK = 1024;

/**
 * The message issued by a single ask: the instruction body + whether it is typed + the schema when typed (the structure is opaque to the core,
 * Only transparently passed to {@link ValidateFn} and driver's schema endnotes). schema is produced by the schema synthesis side,
 * The core never interprets its shape.
 */
export interface AskMessage {
  instructions: string;
  typed: boolean;
  schema?: unknown;
}

// ————————————————————————————————————————————————————————————————
// verification
// ————————————————————————————————————————————————————————————————

/**
 * A single verification violation is designed to be readable by the model in tool_result of repair: JSON path + expectation + actual result.
 * Share the same type with the schema submodule (declared separately during parallel development and unified to schema/types after implementation).
 */
export type { Violation } from "../schema/types.js";
import type { Violation } from "../schema/types.js";

/**
 * Injected verification function:`(schema, value) => Violation list`(An empty list passes). The real validator is another
 * Each agent is implemented in parallel (src/schema/). The core only relies on this minimum contract and never imports its implementation.
 */
export type ValidateFn = (schema: unknown, value: unknown) => Violation[];

/** Static specs for each ask site: whether typed and its schema. untyped site has no schema. */
export interface AskSpec {
  typed: boolean;
  schema?: unknown;
}

// ————————————————————————————————————————————————————————————————
// Statistics/Budget
// ————————————————————————————————————————————————————————————————

/** There are two reasons why the import cache is closed: subagent rewriting tool and live `world.run`. */
export type ImportCloseCause = "mutating-tool" | "world-run";

/**
 * The upper capacity limit of the run level is set and stored in dwf_run when submitting. Only the concurrency upper bound is left: the token budget and node upper limit have been integrated
 * Removal (docs/dynamic-workflow/authoring.md) - they are never set in production or are just goalposts, cancellation is the control surface.
 *
 * The value **can change more than once** during the lifetime of the run: only a revision of `max_concurrency` will be applied to the living run.
 * ({@link WorkflowEngine.setMaxConcurrency}, docs/dynamic-workflow/concurrency.md
 * "Two bounds on a run"). The engine therefore replaces the caps it holds instead of changing the fields in place - credited
 * Copies of `run-started` / `run-caps-changed` events must remain as they were recorded.
 */
export interface Caps {
  maxConcurrency: number;
}

// Structural details related to final states (ProviderStop details, run-level stall observations) live in run-terminal.ts, from here
// Re-export as-is: This file has been exported to 400 lines, and their consumers are still fetched from types by convention.
import type { ProviderStopDetails, RunStallInfo } from "./run-terminal.js";

export type { ProviderStopDetails, RunStallInfo };

// ————————————————————————————————————————————————————————————————
// Structured errors (errors are first-class)
// ————————————————————————————————————————————————————————————————

// The error code, serializable form and WorkflowError itself live in errors.ts and can be exported from here as is (same as above)
// run-terminal.ts for the same reason: this file has reached 400 lines, and consumers are fetched from types by convention).
import type { WorkflowError, WorkflowErrorJson } from "./errors.js";

export { WorkflowError } from "./errors.js";
export type { WorkflowErrorCode, WorkflowErrorJson, WorkflowErrorMismatch } from "./errors.js";

// ————————————————————————————————————————————————————————————————
// Boundary A: host API (sandbox script call)
// ————————————————————————————————————————————————————————————————

/**
 * World read operations (read-only, journalable). The vocabulary is derived from the world-read registry - adding a primitive gives
 * Add a line to `facade/registry.ts`, there is no need to change it here (see container key description at the top of this module).
 */
export type { WorldReadOp };

/**
 * The op of the user plane product (vocabulary is derived from the product registry, see `facade/registry.ts`).
 * `ArtifactContentOp` goes {@link WorkflowHostApi.publishArtifact} (effect, via driver),
 * `ArtifactPresetOp` takes {@link WorkflowHostApi.declareArtifact} (declared without driver).
 */
export type { ArtifactContentOp, ArtifactOp, ArtifactPresetOp };

/**
 * The artifact reference (facade's `ArtifactRef`) given to the script: id + the version number produced by this release.
 * The content member's promise is fulfilled with it.
 */
export interface ArtifactRef {
  id: string;
  version: number;
}

/**
 * The drop-in state of a product version (the form of `dwf_node.result_json`; there is a zod image on the shared side).
 *
 * Content members and preset members share the same shape, and each only fills in its own half: the content is `bytes`/`uri`/`sourcePath`,
 * Presets have `spec`. Bytes never go into the journal - `uri` points to the tool-artifact store, which is the home of bytes.
 */
export interface ArtifactVersionRecord {
  id: string;
  kind: ArtifactOp;
  /** Starting from 1. Preset declarations are always 1 (a declaration has no version, it only exists once). */
  version: number;
  title?: string;
  description?: string;
  /** The MIME type of the content member (extension table or `opts.contentType`). */
  contentType?: string;
  /** The number of bytes in the content member. */
  bytes?: number;
  /** `pixcode-artifact://…` (content member) returned by store. */
  uri?: string;
  /** The original path relative to the workspace (only available for `file`, the origin is "display in the workspace"). */
  sourcePath?: string;
  /** Spec of preset members (normalized shape; engine compares and declares repeatedly according to canonicalJson). */
  spec?: unknown;
  /** Release time (epoch milliseconds). driver/host writes - the engine has no clock. */
  publishedAt?: number;
  /**
   * This id is the deliverable of this run. **Engine** stamped,
   * Not driver: stick by id - once a version is added, all subsequent versions will be added, regardless of whether `primary` is written again when publishing.
   */
  primary?: true;
}

/**
 * The driver executes a request for content product release (Boundary B).
 *
 * `version` is calculated by the **engine** before dispatch (the number of completed rows with this id in the journal + 1) and passed down.
 * Instead of letting the driver count by itself: the driver should not know the shape of the journal, but it should be carried in the `toolCallId` of the store.
 * (One byte per version). Choose one of `path` / `content` and press `op` to determine; the actual parameter verification belongs to the driver.
 */
export interface ArtifactPublishRequest {
  runId: string;
  siteId: string;
  ordinal: number;
  op: ArtifactContentOp;
  id: string;
  version: number;
  /** `file`: relative path to the workspace. */
  path?: string;
  /** `markdown`: text. */
  content?: string;
  /** `opts` given by the script (transparent transmission as it is, shape verification belongs to driver). */
  opts?: unknown;
}

/**
 * host API: Facade shim for lowered scripts called across sandbox boundaries. All serializable and asynchronous.
 * `createActor` returns an opaque handle synchronously; session creation is done lazily on the first live dispatch.
 *
 * `worldRead` brings a **positional actual parameter group**, not a payload object customized by op: `files.grep(pattern, glob?)`
 * `git.diff(base?, path?)` has multiple parameters, `git.status()` has no parameters, and a single string signature cannot be supported; and the payload object
 * The "op branch" will be moved into lowering - that is exactly the part of the new primitive that should be changed without any changes. lowering only does transparent transmission as it is.
 * The arity and checksum of each op belongs to the driver (which is the one that knows what a base ref looks like).
 */
export interface WorkflowHostApi {
  createActor(siteId: string, name?: string, persona?: string | PersonaSpec): ActorId;
  ask(siteId: string, actor: ActorId, instructions: string): Promise<unknown>;
  worldRead(siteId: string, op: WorldReadOp, args: unknown[]): Promise<unknown>;
  /**
   * Publish an intermediate result. **Send it and forget it (synchronous signature, no return value) but there is a site and it needs to be logged in the journal**——This combination
   * The whole design of report is that both halves are forced: the script publishes a finding, and there is nothing to await;
   * The run panel and completion notification cannot display the same finding twice after resume, so they must be journaled.
   *
   * No driver round trip: The engine ends after landing the node in the core, sending an event (or silently skipping when replay hits).
   */
  report(siteId: string, item: unknown, artifactId?: string): void;
  /**
   * Control flow passes through a `phase("…")` marker. Synchronous, no return value, no driver round trip, **no journal line**:
   * The engine only sends a `phase-entered` event and ends. `name` is taken from the literal by lowering and stripped of both ends.
   */
  enterPhase(name: string): void;
  /**
   * The script reaches an uncompleted hole (docs/execution-engine.md "Holes"). Call of Boundary A, with ask
   * The same attitude, but one less driver: the engine serial number, the birth stage, remember `hole-reached`, and park the promise under the site.
   * Until the main agent sends the blank in the valid script via {@link import("./engine.js").WorkflowEngine.fillHole}
   * body(`{code}`, lowering `holeBodies[siteId]`). **Do not leave the journal line**: leaving blank will not be settled by itself.
   * Node, the completion output is already on the run line as a valid script.
   *
   * Sites that have been completed (the cell's fill table hits, or the engine has remembered the code in this life) should not reach this point anymore; the engine still uses the remembered
   * The code responds immediately, does not pause, does not remember events, as a defense. `prompt` is intercepted before recording
   * {@link import("./engine-holes.js").HOLE_PROMPT_MAX_CHARS}.
   */
  hole(siteId: string, name: string, prompt?: string): Promise<{ code: string }>;
  /**
   * Publish a **content artifact** (`artifact.file` / `artifact.markdown`). Effect: Copy bytes in via driver
   * Store, drop a line of journal, successfully cash {@link ArtifactRef}, failure can be rejected with catch.
   *
   * Same as `worldRead`: `args` is the positional argument of the script call point (`[id, path, opts]`), lowering is as is
   * Packaging, this layer only takes the id that the engine needs to use (the upper limit and version number are required), and the rest is transparently transmitted to the driver.
   */
  publishArtifact(siteId: string, op: ArtifactContentOp, args: unknown[]): Promise<ArtifactRef>;
  /**
   * Declare a **preset artifact** (`artifact.chart` / `table` / `metrics` / `board`). Synchronous, no return value,
   * **Without driver**: A statement that there is nothing to wait for, the engine verifies the spec, drops the node, and sends the event in the core and ends.
   *
   * Failure (spec is illegal/same id but different spec/exceeds the upper limit) will always failRun——void returns no rejected channel, which is the same as
   * `report` same argument.
   */
  declareArtifact(siteId: string, op: ArtifactPresetOp, args: unknown[]): void;
  log(message: string): void;
}

// ————————————————————————————————————————————————————————————————
// Boundary B：driver port
// ————————————————————————————————————————————————————————————————

/** An opaque reference to an actor session (pixcode session id on the production side). */
export interface SessionRef {
  readonly id: string;
}

/** The core's decision on a submit attempt is sent to the driver via respondToSubmit. */
export type SubmitVerdict =
  | { kind: "accept" }
  | { kind: "reject"; violations: Violation[] }
  | { kind: "nudge" };

/**
 * Downport: The core requests side effects performed by the driver. The core is a purely deterministic state machine, and the side effects and progress returns are all in the driver.
 * Journal and emit are hung on the driver: the core is done through `driver.journal`
 * journal decision, Boundary C fanout via `driver.emit`.
 */
export interface WorkflowDriver {
  /**
   * Cast an actor session. `seed` **Only present if this actor has consumed ≥1 imported ask entries**
   * (Truncation of amend-resume, see {@link ActorSessionSeed}): The driver must truncate the source session before returning
   * The first `messageCount` messages are copied into the newly minted session, and this step must be **idempotent** - skipped if the target session already has content.
   * That's what happens when resume resumes with the same session id after a crash (the session id is purely deterministically cast by the driver by (runId, actorRef)).
   *
   * Parameters are optional: existing driver implementations with one less formal parameter are legal in TS, and drivers without seed semantics (fake,
   * Pure replay testing) can simply ignore it.
   */
  createActorSession(
    actor: ActorRef,
    persona: PersonaSpec,
    seed?: ActorSessionSeed,
  ): Promise<SessionRef>;
  startAsk(session: SessionRef, instance: InstanceRef, message: AskMessage): void;
  respondToSubmit(instance: InstanceRef, verdict: SubmitVerdict): void;
  cancelAsk(instance: InstanceRef): void;
  /**
   * Perform a world read. `args` is the **positional argument** of the script call point, lowering is packaged as it is without any checking;
   * The arity and actual parameter verification of each op belong to the driver (see {@link WorkflowHostApi.worldRead}).
   */
  executeWorldRead(op: WorldReadOp, args: unknown[]): Promise<unknown>;
  /**
   * Publish bytes of a content product: verify argument shape,
   * Parse the relative path of the workspace (reject when out of bounds), read bytes (detect by cap+1, reject without truncation when exceeding the limit), define by extension
   * contentType, write tool-artifact store, and return the drop-in record.
   *
   * **OPTIONAL**: Pure replay/fake assembly with no store and no filesystem. In its absence, the engine
   * `ArtifactStoreUnavailable` rejects the node - a loud naming failure, not a silent downgrade (preset members are not
   * Affected, they are nothing more than drivers).
   */
  executeArtifactPublish?(request: ArtifactPublishRequest): Promise<ArtifactVersionRecord>;
  journal: JournalStorePort;
  emit(event: RunEvent): void;
  /**
   * Resource release after run settlement: The engine records `run-settled` in three final state paths (complete/cancel/fail)
   * Adjust it exactly once after that. The production driver runs the same shutdown chain of app shutdown sessions here for each actor runtime.
   * (runtime's `closeBrowserSession`: beginShutdown + node_repl session release + browser session close)
   * And clear the session table; the on-the-fly ask has been aborted by cancelAsk at this time. Optional: fake / pure replay assembly has no releasable
   * something.
   */
  dispose?(): void;
}

/**
 * A model request on the fly ask is **waiting**:
 * - `cause: "slot"`: The next request is queued in front of the process-level admission gate (driver's `tryAdmit` misses); no other fields.
 * - `cause: "backoff"`: runner has scheduled retries (`model_retry_scheduled`) with reason / attempt / delayMs / retryAfterMs.
 *   `reason` is the value of contracts `ModelRetryReason` (`rate_limited` / `provider_overloaded` / `server_error` /
 *   `network_error` / `timeout` / `stream_idle_timeout` / `stale_connection` / `offpeak_queued` ...),
 *   Pure packages do not import contracts, so they are open strings. `delayMs` is a relative quantity: the engine has no clock.
 */
export interface AskWaitInfo {
  cause: "slot" | "backoff";
  reason?: string;
  attempt?: number;
  delayMs?: number;
  retryAfterMs?: number;
}

/**
 * Reasons for process-level concurrency cap changes (Decision 8/22). `limit_lowered`: The manager has lowered the growth limit of this key
 * (a run with a higher upper bound is settled or adjusted lower), and the cap is pulled to the new upper limit (docs/dynamic-workflow/concurrency.md
 * "The governor"). `seeded`: The user raises the upper bound of a run, and cap jumps directly to it (same as the document "Seeding").
 * The line is an open string, and old readers display it as normal changes.
 */
export type ConcurrencyChangeReason =
  | "rate_limited"
  | "provider_overloaded"
  | "offpeak_queued"
  | "recovered"
  | "idle_reset"
  | "limit_lowered"
  | "seeded";

/**
 * The manager adjusts the cap of a provider key and fans it out to every run that has the key running or waiting for ask.
 * (It is acceptable redundancy to have multiple copies of process-level facts per run - the journal can explain "why this run is slow").
 */
export interface ConcurrencyChange {
  /** provider key (`${providerId}/${modelId}`). */
  key: string;
  previous: number;
  next: number;
  reason: ConcurrencyChangeReason;
  lastGood?: number;
  lastBad?: number;
  /** Current limiting with Retry-After: the length of time (relative amount) that new distribution is frozen. */
  cooldownMs?: number;
}

/**
 * Upward: The driver reports session progress back to the core. The core implements this interface (the production side driver holds its reference;
 * In phase one testing, the test directly acts as the "model" and calls these methods).
 */
export interface WorkflowReportSink {
  /** One submit attempt; the decision will be returned by respondToSubmit after core verification. */
  askSubmitAttempted(instance: InstanceRef, payload: unknown): void;
  /** A turn ends and is not submitted: the core decides nudge, or settles untyped ask according to finalText. */
  askTurnEnded(instance: InstanceRef, finalText: string): void;
  /**
   * Progress observation during a turn parsing: the engine only
   * `record()` becomes `node-progress` and no decisions are made based on it. **Must be called before askStats on the same turn**
   * ——The sequence of the two events is a contract of reading. Calls arriving after run has settled are ignored.
   */
  askProgress(instance: InstanceRef, progress: AskProgress): void;
  /** Usage statistics: Accumulate run usage and broadcast usage/instance updates. */
  askStats(instance: InstanceRef, stats: AskStats): void;
  /** Unrecoverable error on the driver side, settling the ask as a failure. */
  askFailed(instance: InstanceRef, error: WorkflowError): void;
  /**
   * Deterministic model-side error: **not** settled
   * node, but let the entire run stop with `stopped(provider)` (on the fly, ask is always abort, the same as cancel).
   * `error.code` must be `ProviderStop`. Calls arriving after run has settled are ignored.
   */
  stopRun(error: WorkflowError): void;
  /** run-level stall observation: engine only `record()`. */
  runStalled(info: RunStallInfo): void;
  /**
   * Three pure observations: the engine only `record()`, does not make any decisions.
   * run Calls arriving after the node has settled / have been settled are ignored.
   */
  /** The next model request for this ask is waiting for: process-level admission gate (slot) or runner backoff (backoff). */
  askWaiting(instance: InstanceRef, info: AskWaitInfo): void;
  /** A model request for this ask is actually issued (`model_request_started`, and is not executing before entering). */
  askExecuting(instance: InstanceRef): void;
  /**
   * The ask subagent is about to execute a tool that will overwrite the workspace:
   * The engine accordingly turns off import caching. This is the only driver observation that the engine relies on to make decisions - the cached answer is the answer to the precursor world
   * That said, that world ceased to exist after the first writing. Report before the tool is started (after PreToolUse, before handler),
   * Therefore, the door is closed before the first byte is placed. run Calls arriving after the node has settled / have been settled are ignored.
   */
  askMutating(instance: InstanceRef): void;
  /** The process-level manager adjusts the cap of the provider key where this run is located. */
  concurrencyChanged(change: ConcurrencyChange): void;
}

// ————————————————————————————————————————————————————————————————
// Boundary C: run event
// ————————————————————————————————————————————————————————————————

/**
 * Node type: ask, world-read, world-run or report (the latter three have no actors and no actorSeq).
 * `world-run` is the journalized command execution of world.run - the mechanism is completely isomorphic to world-read, and is a separate one.
 * It is for the sake of honesty on the audit side (the effect should not be disguised as reading).
 * `report` has a journal line but is not a node in either graph - it sends progress rather than order.
 * `artifact` is a release or declaration of a **user interface product**, and
 * `report` is of the same kind and has no nodes: the deliverable is not a step that others can wait for. ⚠ with `RunSettlement.artifact`
 * (top-level return value) is irrelevant.
 */
export type NodeKind = "ask" | "world-read" | "world-run" | "report" | "artifact";

/**
 * A **bounded** input (`dwf_node.input_json`) for a world-read / world-run node. `args` as-is by position
 * Reserved, but when serialization exceeds {@link WORLD_READ_INPUT_MAX_BYTES}, it will be cut into strings item by item for preview and concatenation.
 * `truncated` - The audit team would rather honestly say "truncated" than stuff a 200 KB `node -e` code string into it
 * A high-frequency reading table.
 */
export interface WorldReadInput {
  op: string;
  args: unknown[];
  truncated?: true;
}

/** `WorldReadInput` upper limit of serialized bytes (4 KB). */
export const WORLD_READ_INPUT_MAX_BYTES = 4096;

/** Semantic results for node settlement. Replay hits are distinguished by the `cached` flag on the event and are not incorporated here. */
export type NodeOutcome = "ok" | "failed" | "cancelled";

/**
 * run life cycle state. Three final states:
 * - `completed`: script return;
 * - `errored`: script error (script error, engine contract violation) - cannot be resumed, can only be revised by `resume_from`;
 * - `stopped`: run is stopped (`RunStopReason`), **can always be resume**.
 *
 * The physical column `dwf_run.status` still has the old five values ​​(`failed` / `cancelled`) and is not migrated: here is the **logical** vocabulary,
 * The mapping between old and new only exists in the codecs of the SQLite repository (adapters `dwf-journal-codecs.ts`).
 */
export type RunStatus = "pending" | "running" | "completed" | "errored" | "stopped";

/**
 * Why run stopped: `user` (user cancelled) / `model` (main agent TaskStop) / `provider` (deterministic model side
 * Error, see `ProviderStop`) / `interrupted` (holding process death, sandbox crash / timeout / protocol corruption - host side,
 * A rerun will probably do the trick) / `superseded` (stopped and replaced by an AmendWorkflow, successor id in `supersededBy`;
 * **Not resume** - the living are the successors).
 */
export type RunStopReason = "user" | "model" | "provider" | "interrupted" | "superseded";

/**
 * run event glossary (Boundary C). Each observable state transition emits an event.
 * `compaction` Reserved for long context compaction - v1 is never emitted, only holds space for future non-destructive additions.
 */
export type RunEvent =
  | { type: "run-started"; runId: string; caps: Caps }
  /**
   * The round in which run is initiated: `inputId` is initiated in the parent session.
   * inputId of run's turn (hub directly launches as cast UUID v7). **Only build run once in that life**, follow the first one
   * `run-started`; resume will not send it again when sending `run-started` - the sub-agent step with the same run will always hang on the same
   * message next. Zero SQL: The anchor lives in the journal event, not on the dwf_run column (no migration intentionally).
   * `phaseNames` is the phase table (declaration order) of the script declaration, which is filled in by the submitter from the cause and effect diagram; the sidebar mini-track draws the front accordingly.
   * site. Also only remember once,
   * Free rebuild for cold replay; absent when script has no `phase()` flag.
   * `subagentModel` is the model on which the subagent of this run runs, and the standard form is `providerId/modelId[$reasoningLevel]`. The same host metadata as the anchor point and stage table: the engine never reads it,
   * This event is only recorded once in the life of the build run; the host reads back the same string from the event header on the resume and two reading surfaces.
   * (The sub-agent session is selected according to "This field > resume pin > Parent session model", bootstrap's
   * workflow-actor-model.ts). Also zero SQL - not on the `dwf_run` column. Absent means that the subagent runs on the session model.
   * `phaseAlongside` and `phaseNames` **aligned by position**: `phaseAlongside[i]` is when entering `phaseNames[i]`
   * strand The index of other phases that are still running (the index falls in the same `phaseNames`). Accordingly, the sidebar draws the two parallel stations as
   * Double line segment; absent when there are no parallel stages, the absence means "this track is a straight line".
   * `scriptPath` is the file from which the script of this run comes (absolute path). Same rules as `subagentModel`: the engine never reads, only builds the run.
   * Remember once, zero SQL, the host reads back the same string from the event header on two reading surfaces. Absence means that this run has no editable script
   * Files (projects that cannot be written in draft, runs initiated before this feature), the model surface therefore falls back to the old saying of inline resubmission.
   * `subagentPermissionMode` is the permission mode of this run subagent (docs/dynamic-workflow/launch.md
   * "Permissions inside a run"): The name of the permission mode that initiates the session (plan is not included). with `subagentModel`
   * The same rules are followed one by one: the engine never reads, only writes once during the build run, and zero SQL. The host reads back the event header and merges it during resume.
   * Verification, based on which the subagent is run in this mode. Absent or unrecognized values ​​by the host are subagents running on YOLO.
   */
  | {
      type: "run-launched";
      inputId: string;
      toolCallId?: string;
      parentSessionId?: string;
      phaseNames?: string[];
      subagentModel?: string;
      subagentPermissionMode?: string;
      /**
       * Each model name named in the script (verbatim) → canonical string `providerId/modelId[$level]`
       * (docs/dynamic-workflow/launch.md "Models the script names"). Same path as `subagentModel`:
       * The committer gives, builds and runs that memory once, and the engine never reads it. Absent when the script does not name any model.
       */
      modelBindings?: Record<string, string>;
      scriptPath?: string;
      phaseAlongside?: number[][];
      /**
       * Which subscripts in `phaseNames` are **uncompleted blanks** (docs/execution-engine.md "Holes"): blank by name
       * Occupy its position in the stage table, and the side column draws that station as a dotted line accordingly. Aligned with the same rules as `phaseAlongside`, same car and same rules
       * (Given by the submitter, not read by the engine); absent when the script is not left blank.
       */
      holes?: number[];
    }
  /**
   * `phaseName` records the phase name specified by the last `enterPhase` when the instance was born.
   * Only appears on **birth events** - actor's `actor-created`,
   * `node-queued` of the node, and instead of queued when hitting the cache (replay / amend-resume)
   * `node-settled { cached: true }`; the other `node-*` events do not have it, and the reducer uses `actorSiteId`
   * The precedent is carried forward. Marks the entire key absent from the previously born instance.
   *
   * It is not the current phase when this event is emitted: node-queued may be deferred to the next token by a hold rule
   * It is issued later, and the moment of birth is in the previous stage.
   */
  | {
      type: "actor-created";
      actor: ActorRef;
      name?: string;
      persona?: PersonaSpec;
      phaseName?: string;
    }
  | {
      type: "node-queued";
      instance: InstanceRef;
      kind: NodeKind;
      actor?: ActorRef;
      actorSeq?: number;
      phaseName?: string;
      /**
       * The **beginning** of the author's instruction is {@link INSTRUCTIONS_HEAD_MAX_CHARS} characters (remove whitespace at both ends, without adding ellipses),
       * Only present on the ask node. The only answer to "what is this subagent doing" on the event track: the complete command only lives in
       * In `dwf_node.input_json`, the reading surface (run details, GetWorkflowRun) does not read that table for a one-line summary.
       *
       * The instruction obtained is the **access time**, which is the one before the engine appends the endnote - if the endnote is the engine's, not the author's.
       */
      instructionsHead?: string;
    }
  /**
   * Dispatch: The driver is told to run. This line of ask **repeats its own birth fact** - `kind` / `actor` /
   * `phaseName` / `instructionsHead` is literally the same as `node-queued` of this instance, `actorName` /
   * `actorPhaseName` is the `name` / `phaseName` carried by `actor-created` of its sub-agent.
   *
   * Why repeat the fact that has already been distributed: the reading table is **bounded**, and the "important" happens at the moment of distribution, not at the moment of distribution.
   * The moment of queuing (docs/dynamic-workflow/presentation.md). A run of 2000 agents will process the
   * All `actor-created` / `node-queued` have been sent, and the table is occupied by the first 1024 queuers, and none of them have been settled yet.
   * After that, every instance of ** that is actually running ** cannot be entered into the table. With the fact of birth, this event is a self-sufficient birth:
   * The reader can add the instance to the table along with its subagents without having to go back and find the queue that has been rejected.
   *
   * Both stage names are **birth stamp**, not the current stage when this event is sent: the queued ask will be stuck behind the concurrency upper bound.
   * The script has already entered the later stage (for details, see engine-phase-stamp.ts, read the table written at the casting point).
   * world-read's dispatch does not take these keys: it is dispatched immediately after its own `node-queued`, and there are no subagents.
   */
  | {
      type: "node-dispatched";
      instance: InstanceRef;
      kind?: NodeKind;
      actor?: ActorRef;
      actorName?: string;
      actorPhaseName?: string;
      /**
       * The `model` (the name written in the script, verbatim) of its sub-agent persona: repeats the birth fact in the same way as `actorName`,
       * Let the subagent that retrieves the table at the moment of dispatch also bring its model (the host derives the specification string from the binding table).
       */
      actorPersonaModel?: string;
      phaseName?: string;
      instructionsHead?: string;
    }
  | { type: "node-repairing"; instance: InstanceRef; attempt: number; violations: Violation[] }
  | { type: "node-nudged"; instance: InstanceRef }
  /**
   * Three observation events for adaptive concurrency. Same family as escalation:
   * The engine core does not make any decisions based on them, they are just facts observed by the driver/manager and dropped by the engine `record()`
   * journal + fanout. `node-waiting` ⇄ `node-executing` is the self-loop after dispatched and before settled
   * (`executing` thus becomes an **observable** phase), does not change the node's journal record
   * (Do not write dwf_node).
   */
  | ({ type: "node-waiting"; instance: InstanceRef } & AskWaitInfo)
  | { type: "node-executing"; instance: InstanceRef }
  | ({ type: "concurrency-changed" } & ConcurrencyChange)
  /**
   * The concurrency upper bound of this run **own** has been changed in place (docs/dynamic-workflow/concurrency.md
   * "Two bounds on a run"): Only modifications with `max_concurrency` are applied to the living run at a time, and the same
   * runId, no successor, no one is lost in flying ask.
   *
   * It belongs to **two boundaries** with the immediately adjacent `concurrency-changed`. Don’t confuse it: that one is the manager observation of the process-level shared cap.
   * (The unit is model request, the engine only records), this is the upper bound of ask in this run, and is the result of a **command**
   * ——Change caps, write `dwf_run.caps_max_concurrency`, and send this event to occur in the same synchronization step. The three will always be consistent.
   * `previous` is the one before the change: what the reader wants to say is "8 → 2", which cannot be inferred from a single caps value.
   */
  | { type: "run-caps-changed"; runId: string; caps: Caps; previous: Caps }
  | {
      type: "node-settled";
      instance: InstanceRef;
      outcome: NodeOutcome;
      cached?: boolean;
      error?: WorkflowErrorJson;
      /** Only present when `cached: true`: the hit node is not queued, and this is its birth event. */
      phaseName?: string;
      /**
       * The following four are only present on **ask's cache hit** (the replay hit is the same pose as the amend import hit): This settlement
       * It is the birth event, so it **reissues the birth fact** - `node-queued` will bring `kind` / `actor` /
       * `actorSeq` / `instructionsHead`, and `node-dispatched` reissue them for the same reason: a person who has never seen this
       * The reading side of instance enqueuing (revised run starts from an empty list) also requires knowing whose answer this is. Without them, an ask hits all
       * The sub-agent is "to be started" on the reading surface. The world node's cache clearing does not take: it has no subagents.
       */
      kind?: NodeKind;
      actor?: ActorRef;
      actorSeq?: number;
      instructionsHead?: string;
      /**
       * The answer is read from the predecessor's transcription when present (an import hit, or a replay of an import line during a revision run resume), and the value is
       * Hold the session for that exchange (import candidate's `transcriptSourceSessionId`). This run did not create a session for this hit,
       * To read the transcript, go to this conversation (docs/dynamic-workflow/presentation.md "Subagent
       * transcripts"). Absence means that the answer was generated in this run's own session.
       */
      sourceSessionId?: string;
    }
  /**
   * The progress of an ask in parsing a turn.
   * Same family as escalation/concurrency observations: **The engine core does not interpret it**, only `record()` - it does not change any scheduling
   * Decision, do not enter inputHash, replay does not compare it. The two event sequences of the same turn are load-bearing:
   * This article precedes `usage-updated`, so anyone who reads the new usage must have read the progress that earned it.
   */
  | ({ type: "node-progress"; instance: InstanceRef } & AskProgress)
  /** Run-level token usage update: directly carry the total amount spent (journal's spent_tokens is written synchronously, the two are always equal). */
  | { type: "usage-updated"; spentTokens: number }
  | { type: "log"; message: string }
  /**
   * amend-resume's import cache is turned off: a live subagent is about to
   * Overwrite the workspace (`cause: "mutating-tool"`, `actorName` is its valid name), or a `world.run` live execution
   * (`cause: "world-run"`). Each run can have at most one; after the revised run crashes, resume will resume "the door is closed" according to it - this is
   * The **only** source of fact for the closure is no longer inferred from “there was an ask live”. Non-revised run has no table to close and will not be sent.
   */
  | { type: "import-cache-closed"; instance: InstanceRef; cause: ImportCloseCause; actorName?: string }
  /**
   * Control flow passes through a `phase("…")` marker. **No sites, no journal lines, no driver roundtrips** - tagging is not a one-step job;
   * A measure of "where have you run?" `name` is the author's original word (with whitespace removed and the same key as the parser casting phase id);
   * `ordinal` is counted by name, **issued every time it is evaluated**: the re-entry with the same name is +1, and the analyzer reads the second tag with the same name as
   * Back to the edge. When resume is executed, the prefix will be sent again when the script is re-run (there are no journal lines to remove duplicates), and the consumer is immune to monotonic reduction.
   */
  | { type: "phase-entered"; name: string; ordinal: number }
  /**
   * The script reaches an uncompleted hole (docs/execution-engine.md "Holes"). `instance` is
   * `<Leave blank id>@ordinal`——The serial number is cast in the same family as the node, but**No journal OK**;`phaseName` It’s the birth stage,
   * Stamp the same table as `node-queued`. `prompt` has been truncated to 4000 characters. A blank space that is still waiting after resume will be
   * The script arrives again and records another entry (no lines, no serial numbers to hit).
   */
  | {
      type: "hole-reached";
      instance: InstanceRef;
      name: string;
      prompt?: string;
      phaseName?: string;
    }
  /**
   * `fillHole`: The valid script has been written back to the run line and the parked branch has been released. `phaseNames` is the phase table of a valid script
   * (Blanks are occupied by names), `holes` is the blank subscript that has not yet been completed (aligned with `run-launched.holes`),
   * The sidebar redraws the site accordingly without waiting for the display to load; `filledBy` is the session that completes it.
   */
  | {
      type: "hole-filled";
      siteId: string;
      filledAt: number;
      filledBy?: string;
      phaseNames: string[];
      holes?: number[];
      /**
       * This time the completion is a draft cast by a run that originally had no draft (docs/dynamic-workflow/launch.md "The draft
       * after a fill"). `run-launched.scriptPath` is only written once in the life of building run. If you only look at it in cold reading, after restarting
       * The copy that completes the casting cannot be found - so the path of the post-casting is dropped into the journal along with this event, and the last one present is cold-read.
       * The completion of the original draft (rewritten in place, the path remains unchanged) does not include it.
       */
      scriptPath?: string;
    }
  /**
   * A published intermediate result, each **not skipped** report is called exactly once (replay hits are silently skipped,
   * No resending). takes the exact same route as other run events (progress sink → bounded session event → projected reducer),
   * The end point is the Results area of ​​the run panel.
   *
   * The presence of `artifactId` means that this item is also fed to the preset product (`report(item, "perf")`) - the projection is based on it
   * Add one to the `itemCount` of the product, and the kanban hook takes the signal as an increment of the count change.
   */
  | { type: "report"; instance: InstanceRef; item: unknown; artifactId?: string }
  /**
   * A new version of the **user interface product** is in place: one post every time a content member is successfully posted, and one post every time a preset member is actually dropped
   * Statement (idempotent no-op is not issued). Same as report - replay hits will not be retransmitted, and cold recovery will be read from the journal.
   *
   * The successful path **only sends this one** and does not send any node life cycle events (node-queued / dispatched / settled).
   * The same argument as `report`: the product is a deliverable, not a step that others can wait for. It is not a node in the two pictures.
   */
  | { type: "artifact-published"; instance: InstanceRef; artifact: ArtifactVersionRecord }
  /**
   * A content product release failed (the node dropped into the journal as `failed`, and the script side got a catchable rejection).
   *
   * **Deliberately not reusing `node-settled{failed}`**: readers of that event will reduce it into `nodes[]` and ask the site to
   * There are corresponding nodes in the graph, but the product site does not enter any graph - a node-settled falls on such a site, and when run
   * There is an "unknown node" in the panel that cannot be explained, and the layer will also report an unknown site id. Published failed therefore
   * Needs its own event: it takes enough to render a failed card (id / kind / structured error) without pretending to be a step
   * Work. replay **does not resend** when hitting a failed record (same as report/artifact-published).
   */
  | {
      type: "artifact-failed";
      instance: InstanceRef;
      id: string;
      op: ArtifactContentOp;
      error: WorkflowErrorJson;
    }
  | { type: "compaction"; actor: ActorRef }
  /**
   * An actor escalates the blocking problem to the main agent and stays in his ask waiting for the answer.
   *
   * **These two events are never emitted by the engine core** - they are emitted by the driver within the boundaries of executing ask (the same as repair /
   * nudge round), the zero I/O state machine is not aware of upgrades. The reason why they still live in this vocabulary: they follow the same path as
   * The other run events have exactly the same two tracks (journal's dwf_event + driver.emit's real-time fanout), and those two
   * The shape of the rail is defined by `RunEvent`. Upgrading does not write the dwf_node line (waiting is not work).
   */
  | {
      type: "escalation-raised";
      qid: string;
      actor: ActorRef;
      /**
       * The **effective name** of the actor (= `spec.name` after `normalizePersona`, which is `actor-created`
       * The one on the event, and the one amend-resume uses as the cache identity key). Anonymous actor is absent,
       * And there is no catch-all label - consumers decide how to render "nameless" individually.
       */
      actorName?: string;
      question: string;
      context?: string;
      /**
       * Question time (epoch milliseconds). **Required**: The first question readers have to answer is always "How long have you been waiting for this question?"
       * There is no other clock available on the event track - `dwf_event.time_created` is only available on the durable track, the real-time track
       * (driver.emit → progress sink → sidebar) If you can't get it, let the UI use "the local time when the event was received" to find out.
       * Replay the entire history during a cold start and display each question as if it had just been asked.
       *
       * **Same moment** as the snapshot `pendingQuestions[].askedAt` (the driver only takes `Date.now()` once,
       * Events and parking records are shared), so the waiting time on the two reading surfaces is always the same.
       */
      askedAt: number;
    }
  | { type: "escalation-resolved"; qid: string; answer: string }
  /** run-level stall observation (see {@link RunStallInfo}); calls arriving after run has settled are ignored. */
  | ({ type: "run-stalled" } & RunStallInfo)
  /**
   * `stopReason` is only present when `status === "stopped"`; `error` is always present when `errored` is present.
   * `stopped` is present only for `provider` (`ProviderStop`) and `interrupted` (`Interrupted`).
   */
  | {
      type: "run-settled";
      status: RunStatus;
      stopReason?: RunStopReason;
      /** When `stopReason === "superseded"` is present: Stop the new run cast by the revision of this run. */
      supersededBy?: string;
      error?: WorkflowErrorJson;
    };

// ————————————————————————————————————————————————————————————————
// Journal storage port + record
// ————————————————————————————————————————————————————————————————

/** dwf_run record (the core only relies heavily on caps/status/failure; the rest are reserved for phase two shaping). */
export interface RunRecord {
  runId: string;
  parentSessionId?: string;
  cwd?: string;
  /**
   * The human-given run name (optional `input.name` of `CreateWorkflow`). Pure display metadata: the engine doesn't read it,
   * It is only dropped together with scriptText / cwd during createRun, so that it can be used as a label by the host's enumeration side - otherwise it will cross sessions.
   * What is listed can only be a string of bare runIds. If you are absent, you will not be named (when reading, press the first line of the script to read it, and do not write back).
   */
  name?: string;
  /**
   * The CreateWorkflow tool call id that initiated this run. Pure host metadata: the engine does not read it, only in createRun
   * It is always dropped together with scriptText / cwd. It is the only association anchor point remaining after restart - `workflowRuns` projects across processes
   * If it is not alive, the notification anchors of tool card join and resume can only be restored from here.
   */
  toolCallId?: string;
  scriptText?: string;
  scriptHash?: string;
  /**
   * Actual parameters of this run (declarative parameters of saved workflow, verified and backfilled with default values).
   *
   * Part of the run **identity** at the same level as `scriptText`, not display metadata: resume replays what is saved here
   * Actual parameters, never accept new ones - changing actual parameters is another run, and it is time to go through a new confirmation window. Absent (NULL for old row)
   * Interpreted as `{}`, no backfilling (invariant 6/7).
   */
  args?: Record<string, unknown>;
  /**
   * The lineage pointer of amend-resume: the predecessor run from which this run was revised. Host metadata, the engine does not read it, it is only passed along with the rest during createRun
   * Metadata is stored in the database. The revision is **supersede** - new runId, new script, zero touch on the predecessor row - so the only connection between the two sides
   * It's this pointer: resume rebuilds the imported cache (`port.resume` rebuilds the ImportedCache when it is present) and
   * The UI "continuation from run X" is restored from here. Its absence means that this run is not a revision (the vast majority of runs).
   */
  resumedFrom?: string;
  caps: Caps;
  /** Cumulative token usage (observation surface, not control surface). */
  spentTokens: number;
  status: RunStatus;
  /** Present when `status === "stopped"` (absent when decoding the old row ⇒ `user`, see repository codecs). */
  stopReason?: RunStopReason;
  /** When `stopReason === "superseded"` is present: replaces the successor run of this run (which is both ends of the same edge as its `resumedFrom`). */
  supersededBy?: string;
  failure?: WorkflowErrorJson;
  /** The top-level return value of the script. Present only for completed runs (`undefined` product i.e. integer field is absent). */
  result?: unknown;
}

/** dwf_actor record, unique(runId, siteId, ordinal). */
export interface ActorRecord {
  runId: string;
  siteId: string;
  ordinal: number;
  name?: string;
  persona?: PersonaSpec;
  sessionId?: string;
  /**
   * The model on which the actor actually runs (`providerId/modelId`) is written by the driver side.
   *
   * Why not plug in `persona`: persona is a frozen identity written synchronously by the engine when creatingActor, and the model is the host
   * The fact (the parent session's selection at the time) is invisible to the engine. Divided into two fields, the identity and host facts each have an author.
   * Whoever wrote it is responsible.
   *
   * Why drop the library: The cost of the run is therefore auditable, and resume can reattach to the same model - the parent session is used twice
   * If the main model is changed between runs, the model will not be changed quietly in the second half of the same run (pin, see bootstrap
   * workflow-actor-model.ts).
   *
   * It belongs to the same "driver-owned field" as `sessionId`: the engine's putActor is only responsible for bringing the existing value as it is.
   * (See createActor in engine.ts and ensureSession in scheduler.ts), never generate it yourself.
   */
  resolvedModel?: string;
}

/**
 * The dropout status of the node. The node is logged into the library as `running` (carrying actorSeq and inputHash) upon admission.
 * Updated to completed/failed during settlement. Therefore, a node that crashes during execution leaves a `running` record in the journal.
 * When resuming, re-dispatch live according to the recorded actorSeq position (instead of short-circuiting the completed result).
 *
 * **The report node is the only exception to this "write twice" rule**: it is only written once and is `completed` after being dropped into the library - access and
 * There are no driver calls between settlements, so nothing can fail in the middle.
 */
export type NodeRecordStatus = "running" | "completed" | "failed";

/**
 * dwf_node records. unique(runId, siteId, ordinal); additionally for ask
 * unique(runId, actorSiteId, actorOrdinal, actorSeq). world-read and report of actor* and
 * actorSeq is all empty; the report line also satisfies: one write, status is always `completed`, `result` is the reported item,
 * `inputHash` overwrites the item (defensive comparison on replay hit).
 */
export interface NodeRecord {
  runId: string;
  siteId: string;
  ordinal: number;
  kind: NodeKind;
  actorSiteId?: string;
  actorOrdinal?: number;
  actorSeq?: number;
  inputHash: string;
  status: NodeRecordStatus;
  result?: unknown;
  error?: WorkflowErrorJson;
  stats?: AskStats;
  /**
   * The id of the **user plane artifact** (`dwf_node.artifact_id` column). Two lines will take it: the line with `kind: "artifact"`
   * (the artifact it was published/declared from), and the line labeled `kind: "report"` (which prefab this item was fed to).
   * The latter is exactly where the invariant "Kanban = projection of journal" falls - each point of a Kanban board is a line
   * `kind = report ∧ artifact_id = ?`. The remaining rows are empty.
   */
  artifactId?: string;
  /**
   * **world-read / world-run node only**: this stop
   * The actual executed op and arguments, **bounded** ({@link WorldReadInput}). `inputHash` only answers "Is it the same input?",
   * Can't answer "what is the input" - Workspace transcript Say *what ran*, not just *something ran*.
   * Write after admission (same putNode as `inputHash`), the settled upsert is brought over as it is; the line before 0030 is the same as
   * The ask / report / artifact lines are always absent.
   */
  input?: WorldReadInput;
  /**
   * **ask node only**: After the complete exchange of the ask (including the repair / nudge round and the closing message after submit),
   * The length of this actor's session message log - a count offset, not a message id range.
   *
   * The supplementary field owned by the driver (same family as `stats` backfill, also read, modified and dropped by getNode + putNode), engine
   * Does not produce it. The reason why count is stored instead of id range is because the key property of count is that it does not change when the prefix is ​​copied: the source session
   * The first N messages are copied into a new session. The message IDs are all changed but the count remains unchanged. Therefore, the boundary value of the copied ask is in the new session.
   * Valid as is. This is the basis of amend-resume's full-fidelity transcription truncation (and therefore chained revision).
   */
  messageBoundary?: number;
}

/** A dropped event, the sequence is monotonically allocated by appendEvent. */
export interface StoredEvent {
  sequence: number;
  event: RunEvent;
  /**
   * The time (epoch milliseconds) when the storage layer appends this event. The only clock for "how long ago" everything in the event log:
   * The age of the log line, the last time the subagent acted, and how long the run has been stalled can only be calculated from it.
   * Retrieving `Date.now()` from the reader is wrong - that would mark the entire history of a week ago in a cold replay as "just".
   *
   * Type optional to allow test doubles that implement the port to continue compiling; two **real** implementations (SQLite's `time_created`
   * Column and memory implementation append timestamp) must be filled in, and the contract test pins this one.
   */
  timeCreated?: number;
}

// Read options (kinds/types/withResult/reportItems…) live in journal-read-types.ts (max-lines split).
export type {
  GetNodeOptions,
  ListActorsOptions,
  ListEventsOptions,
  ListNodesOptions,
  RunEventType,
} from "./journal-read-types.js";

/**
 * run settles the drop-in content that comes with it. The reason for existence is **written in one stroke**: the final state and product are UPDATE twice,
 * An intermediate crash creates a `completed` but unrecoverable run. The default key means "don't touch the column"
 * (The engine's `running` writing and historical rows before the column is introduced rely on this semantics).
 */
export interface RunSettlementRecord {
  /** Written at the same time as `status === "stopped"`; other statuses are not included. */
  stopReason?: RunStopReason;
  /** Written in the same stroke as `stopReason === "superseded"` (stopped will rewrite the entire envelope and will be lost if divided into two strokes). */
  supersededBy?: string;
  failure?: WorkflowErrorJson;
  result?: unknown;
}

/**
 * Journal storage port: warehousing, synchronous method, no SQL leaks. For memory implementation, see journal-memory.ts;
 * The SQLite implementation shares this port with the in-memory implementation. The old test entry has been cleaned up with Vitest to avoid production compilation relying on undeclared test frameworks.
 */
export interface JournalStorePort {
  createRun(record: RunRecord): void;
  getRun(runId: string): RunRecord | undefined;
  updateRunStatus(runId: string, status: RunStatus, settlement?: RunSettlementRecord): void;
  /**
   * Separately persist the accumulated token usage (high-frequency small writes outside of run settlement). Unknown runId must throw an error;
   * Never touch status / failure - usage updates and run settlement are two independent write paths.
   */
  updateRunUsage(runId: string, spentTokens: number): void;
  /**
   * Separately persist the concurrency upper bound of this run (`dwf_run.caps_max_concurrency`). Unknown runId must throw an error;
   * **Only touch this column** - status, usage and settlement bag are not within the scope of this write, and are of the same family as {@link updateRunUsage}.
   *
   * It is the second writer of that column (the first is {@link createRun}): it only changes `max_concurrency` at a time
   * The revision acts on the living run in place, while resume uses the caps in the line - if it is not dropped into the library, the old upper bound will still be restored.
   * (docs/dynamic-workflow/concurrency.md "Two bounds on a run").
   */
  updateRunCaps(runId: string, caps: Caps): void;
  /**
   * Write **valid script** back to the run line (`dwf_run.script_text` / `script_hash`, docs/execution-engine.md
   * "Holes"). It is the second writer of these two columns after {@link createRun}: a completion to add the blank body
   * After the script resumes, it compares the hash in the row with the text in the row, so the two columns must be written with the same stroke. Unknown runId must throw an error;
   * Everything else on the line (status, usage, upper bound, settlement bag, metadata) is not within the scope of this write, and is not the same as
   * {@link updateRunUsage} sibling.
   */
  updateRunScript(runId: string, scriptText: string, scriptHash: string): void;

  putActor(record: ActorRecord): void;
  getActor(runId: string, siteId: string, ordinal: number): ActorRecord | undefined;
  listActors(runId: string, opts: ListActorsOptions): ActorRecord[];

  putNode(record: NodeRecord): void;
  getNode(
    runId: string,
    siteId: string,
    ordinal: number,
    opts?: GetNodeOptions,
  ): NodeRecord | undefined;
  /** You must state clearly what you want when reading (docs/execution-engine.md "Reading the journal"); read and write the entire table `"all"`. */
  listNodes(runId: string, opts: ListNodesOptions): NodeRecord[];
  /** `count(*)`: Readers who only need the number of lines do not have to read out the lines. */
  countNodes(runId: string, kind: NodeKind): number;
  /**
   * The sum of the UTF-8 serialized bytes of each row of `result` in this kind (the bytes of `JSON.stringify(result)`; rows with no results
   * Count 0). As long as the byte count reader (resume restores the run-level byte count reported) does not have to read the result out: the SQLite side is
   * `sum(octet_length(result_json))`, the length is read from the beginning of the line, without touching the result itself.
   */
  sumResultBytes(runId: string, kind: NodeKind): number;

  appendEvent(runId: string, event: RunEvent): StoredEvent;
  /**
   * List events in ascending order of sequence. Type filtering, cursor, limit and report item stripping must all be done at the storage layer
   * Do not take the full amount and then slice it - the reason for the existence of paging and filtering is not to read the entire journal into memory.
   * Unknown runId and out-of-bounds cursor will always return an empty array (no error will be thrown): In the race window between projection and journal,
   * It is normal timing for the client to come back with a cursor that does not yet exist.
   */
  listEvents(runId: string, opts: ListEventsOptions): StoredEvent[];
}

// The driver's observation vocabulary (usage + progress) for ask lives in ask-observation-types.ts (ditto), exported here to maintain reference paths.
export {
  INSTRUCTIONS_HEAD_MAX_CHARS,
  LAST_TOOL_NAME_MAX_CHARS,
  LAST_TOOL_TARGET_MAX_CHARS,
} from "./ask-observation-types.js";
export type { AskLastTool, AskProgress, AskStats } from "./ask-observation-types.js";

// ————————————————————————————————————————————————————————————————
// Import cache (amend-resume)
// ————————————————————————————————————————————————————————————————

// The data structure of the imported cache lives in imported-cache-types.ts (this file is removed after reaching the max-lines limit), and the export is exported here to maintain the reference path.
export type {
  ActorSessionSeed,
  ImportedActorCandidate,
  ImportedAskEntry,
  ImportedInFlightAsk,
  ImportedRunCache,
  ImportedWorldEntry,
} from "./imported-cache-types.js";

// ————————————————————————————————————————————————————————————————
// Strategy constants (part of this contract)
// ————————————————————————————————————————————————————————————————

/** The maximum number of repair (rejection retries) within the node: 3 times. */
export const REPAIR_ATTEMPTS = 3;

/** The maximum number of nudge times when the turn ends without submission: 1 time. */
export const NUDGE_ATTEMPTS = 1;
