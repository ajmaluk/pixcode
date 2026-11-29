// ============================================================
// AgentRuntime-backed WorkflowDriver: Shared Type
// ============================================================
// workflow-driver.ts reaches the upper limit of oxlint max-lines (400 lines), and adds the driver’s dependency package
// (AgentRuntimeWorkflowDriverDeps), runtime factory signature (ActorRuntimeFactory) and each actor session
// The running state (SessionState) is split into this file for workflow-driver.ts / workflow-driver-escalation.ts /
// workflow-driver-helpers.ts is shared among three places; the public side (ActorRuntimeFactory) is still exported from workflow-driver.ts.
// There are only types, zero runtime code.

import type {
  ExecutionPort,
  FileSystemPort,
  Logger,
  ModelRequestAdmission,
  SessionId,
  SubmitVerdict as ContractsSubmitVerdict,
  ToolArtifactStorePort,
  WorkflowEscalatePort,
  WorkflowWebSearchBudgetPort,
  WorkflowSubmitPort,
} from "@pixcode/contracts";
import type { AgentRuntime } from "@pixcode/core";
import type {
  ActorSubmitProfile,
  ActorRef,
  ActorSessionSeed,
  InstanceRef,
  JournalStorePort,
  PersonaSpec,
  RunEvent,
  SessionRef,
} from "@pixcode/dynamic-workflow";
import type { ActorTranscriptStore } from "./workflow-actor-transcript.js";
import type { WorkflowConcurrencyPort } from "./workflow-concurrency-governor.js";
import type { ActorModelActivity, WorkflowClock } from "./workflow-driver-concurrency.js";
import type { ActorSessionQuiescence } from "./workflow-driver-quiescence.js";
import type { WorkflowEscalationRegistry } from "./workflow-escalation-registry.js";
import type { WorkflowRunSeatGate } from "./workflow-seat-gate.js";

/** A promise that can be settled externally. */
export interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
}

/**
 * actor runtime factory: given session id / actor / persona / session-level submit port, output an assembled
 * childAgentRuntime. Injecting submitPort is to register the submit_result tool for the session (the core registration gate is subject to the existence of the port).
 *
 * Extract "how to construct runtime" into an injection point: production side packaging createScriptWorkflowAgentRuntime (with real model adapter
 * with a full set of deps); the test side uses a minimal deps bag + scripted model adapter. The driver ontology only cares about life cycle and bridging.
 *
 * Allowing return of Promise: The production side must drop the actor session and create a task link before returning, and
 * `session_task_link.child_session_id` has an FK for `session(id)`, so "build session line" must precede "build link".
 * The engine's ensureSession will await createActorSession, so await is naturally safe here - first ask
 * Before dispatch, the session has completed persistence.
 */
export type ActorRuntimeFactory = (input: {
  sessionId: SessionId;
  actor: ActorRef;
  persona: PersonaSpec;
  submitPort: WorkflowSubmitPort;
  /**
   * The actor's submit profile. The factory decides which submit_result to register based on this: `untyped` → **not injected** submitPort (core's
   * The registration gate is that the port is present, so there is no tool); `mono` → injection port + `workflowSubmitSchema` (typed statement);
   * `generic` → Inject only ports (generic statement today). The driver is checked by actor site from deps.actorSubmitProfiles,
   * Absence is generic.
   */
  submitProfile: ActorSubmitProfile;
  /**
   * Session level upgrade port. The injection method is completely isomorphic to submitPort:
   * The presence of the port means that the `escalate` tool is registered for the session (the core registration gate is subject to the existence of the port), ** constant injection, no
   * opt-in** - The actor most likely to hit an unforeseen wall is the one the author left unmarked.
   */
  escalatePort: WorkflowEscalatePort;
  /**
   * WebSearch budget port for each ask: The count is in the driver's session state (startAsk is reset to zero), and the upper limit is
   * `budget.webSearch` of persona, default value is used if absent. Constant injection, downloaded to runtime deps along the same path as the upgrade port.
   */
  webSearchBudgetPort: WorkflowWebSearchBudgetPort;
  /**
   * The session seed of amend-resume is present only when this actor consumes ≥1 imported ask entries.
   *
   * The factory only needs one thing from it: `resolvedModel` is the model pin parsed by the precursor, which should be like the pin in the journal
   * Override the gear and re-analyze (silently changing models under transcription continuation, which is exactly the identity mutation that pins need to prevent). Transcription copying itself is not owned by the factory - that's what the driver does after the factory returns (the session line needs to exist first,
   * `message.session_id` has an FK for `session(id)`).
   */
  seed?: ActorSessionSeed;
  /**
   * The model request admission port for this actor runtime:
   * Only present when the driver gets the manager port; the factory puts it into the `modelRequestAdmission` of the runtime deps,
   * Each model request attempt goes through the runner gate first. Its absence means that the runtime is not gated.
   */
  modelRequestAdmission?: ModelRequestAdmission;
}) => AgentRuntime | Promise<AgentRuntime>;

/** Dependencies required to construct AgentRuntime-backed driver (journal and emit are provided and held by the caller/harness). */
export interface AgentRuntimeWorkflowDriverDeps {
  journal: JournalStorePort;
  emit: (event: RunEvent) => void;
  /** The file system port that world-read (files.glob/files.read/files.grep) falls on. */
  fileSystemPort: FileSystemPort;
  /**
   * The child process execution port where git.* world-read falls (cwd = workspace root).
   *
   * **Required rather than optional**: Optional will give a silent downgrade running path - `git.*` can be used in production, but forgotten somewhere
   * The wired assembly silently changes to "Not a git repository", and the two failures look exactly the same in the script. Rather let the wiring go wrong
   * Appears at compile time (this is also the existing approach of this package to fileSystemPort).
   */
  executionPort: ExecutionPort;
  /**
   * Upgraded Q&A docking registry. The driver registers parked issues here,
   * The `resolveQuestion` run service returns the answer via the same table.
   *
   * **Required rather than optional**, the reason is the same as the executionPort above: optional will give a silent downgrade running path - no table
   * When `escalate` either hangs permanently (worst case), or silently degenerates into "this ability doesn't exist", which has nothing to do with "the author didn't give
   * actor upgrade rights" look exactly the same in the eyes of the model. Rather let wiring errors occur at compile time.
   */
  escalationRegistry: WorkflowEscalationRegistry;
  /** The path resolution base directory (workspace root) shared by world-read and product releases. */
  cwd: string;
  /**
   * User interface product (`artifact.file` / `artifact.markdown`)
   * Byte drop point. ⚠ The artifact here is the output delivered to the user, not the artifact inside the engine
   * (The top-level return value of `RunSettlement.artifact` is for the model).
   *
   * **Optional**, same argument as `actorTranscriptStore`: assembly without store (pure replay, fake driver,
   * Minimal stub) There is no place to put bytes in the first place. Absence ** is not a silent downgrade ** - content members named after
   * `ArtifactStoreUnavailable` rejects the node (the script can catch, and the node falls into the journal as failed) instead of
   * Returning to the writing workspace does not mean releasing an empty product. Preset members (chart/table/…) are not affected: they are declarations,
   * No driver at all.
   */
  artifactStore?: ToolArtifactStorePort;
  /**
   * The parent session id of this run, **only used for product release**: writes to the store are accounted for according to the session scope
   * (`pixcode-artifact://<session>/<id>`), this scope is the parent session.
   *
   * Paired with `artifactStore` (production assembly is given simultaneously by run service, both from the same app
   * session); publishing also fails loudly with `ArtifactStoreUnavailable`, see
   * {@link ArtifactPublishDeps}. The actor session id does not contain this field - it is mintActorSessionId.
   */
  parentSessionId?: SessionId;
  /**
   * The submit profile of each actor site is calculated by `deriveActorSubmitProfiles` during compilation (the run submission path
   * compileOnce). Optional: absent = each actor is generic (historical behavior), not counting profile's assembly
   * (snippet, fake driver, existing tests) therefore remain unchanged.
   */
  actorSubmitProfiles?: ReadonlyMap<string, ActorSubmitProfile>;
  runtimeFactory: ActorRuntimeFactory;
  /**
   * A narrow port of the process-level concurrency manager. when present
   * The driver gives each actor runtime a `ModelRequestAdmission` (passed down to the runtime via the runtimeFactory parameter)
   * deps): runner's **each model request attempt** passes through the gate first; and subscribes to the cap change fanout of this run.
   * `concurrency-changed`. Absence means the actor is not gated (fake/pure replay assembly with zero changes). The engine side is indifferent to this
   * (`acquireSlot` was removed from v1).
   */
  concurrency?: WorkflowConcurrencyPort;
  /**
   * The seat gate of this run (docs/dynamic-workflow/concurrency.md "Retuning a live run"): This run
   * When the upper concurrency limit of **own** is lowered midway, the exceeding subagent will stop before the next turn step. When present the driver does two things
   * thing - gate each actor's access port, and feed it the start and end of the ask (startAsk is the same as the engine's
   * `node-settled`, see workflow-driver.ts).
   *
   * Optional: Absence means that the upper bound of this run never changes midway (snippet, fake driver, existing test assembly), and the access port is the same as
   * Once Upon a Time is verbatim the same. **Presence does not change the behavior of run that has never been lowered**: requests above the upper bound pass in place and the gate is not issued
   * Any event, no tickets held.
   */
  seatGate?: WorkflowRunSeatGate;
  /**
   * The transcribed access side of the actor session (the production is the session store itself). Two uses share it, and must be the same:
   * ask Boundary accounting for counting, copying with seed truncation (see module description in workflow-actor-transcript.ts).
   *
   * Optional, because assembly without session storage (pure replay tests, minimal stub runtime) inherently has no transcription to count:
   * In the absence of the boundary accounting, the entire boundary accounting is absent. The price is that the run can no longer be used as a revision precursor ("no marker" on the service side).
   * The front door will block it) instead of a false boundary. Session creation with a seed then fails loudly in absence -
   * The engine has determined that it needs to receive transcription based on the import fact. If there is no access interface at this time, it is a wiring error.
   */
  actorTranscriptStore?: ActorTranscriptStore;
  logger?: Logger;
  /**
   * The id of this run. The actor session id is scoped to it - the solution without runId will allow two simultaneous runs to
   * site×ordinal actor crashes into the same session id (`createSessionId("wf-actor-" + refToString(actor))`
   * This is the bug). The default "run" is just to not break existing test rigs.
   */
  runId?: string;
  /**
   * Clocks and timers (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md): run-level stall clock, backoff for transient failures
   * It is used for bounded waits for redrives and session silence. Can inject fake time just for testing; `stallAfterMs` defaults to 20 minutes;
   * `quiesceMs` default {@link AMEND_TRANSCRIPT_QUIESCE_MS}; `random` for backoff jitter.
   */
  clock?: WorkflowClock & {
    stallAfterMs?: number;
    quiesceMs?: number;
    random?: () => number;
  };
  /**
   * Hand over the **session quiescence probe** (workflow-driver-quiescence.ts) of this driver. Adjusted exactly once during construction,
   * The caller attaches the probe to the registry entry of its own run - amend continues to ask it before flying ask.
   *
   * Go through the callback instead of having `createAgentRuntimeWorkflowDriver` return a tuple: driver instance provided by the **engine**
   * It is created only during `makeDriver(sink)`, and the assembly method cannot get the return value. Absence means the caller does not care about silence
   * (Test the assembly, use the harness path directly).
   */
  onQuiescenceProbe?: (probe: ActorSessionQuiescence) => void;
}

/**
 * The running state of each actor session. per-actor FIFO (engine guarantee) → at most one in-flight ask per session, so
 * currentInstance / pendingSubmit / accepted / canceled are all "current instance" semantics and do not need to be broken down by instance.
 */
export interface SessionState {
  readonly ref: SessionRef;
  /** The same value as `ref.id`, except that the brand type is retained (the transcription access side is retrieved according to SessionId). */
  readonly sessionId: SessionId;
  readonly runtime: AgentRuntime;
  /**
   * The submit_result form actually registered for this session. Created from a static profile; the **only** path that changes is the runtime guard
   * (ensureSubmitProfileFits of workflow-driver.ts): When the mono declaration does not match the actual ask schema, it is downgraded to
   * generic, it will not be upgraded again thereafter.
   */
  submitProfile: ActorSubmitProfile;
  /** Currently flying ask instance; startAsk setting. */
  currentInstance?: InstanceRef;
  /** Whether the current ask is typed (untyped does not use submit bridging). */
  currentTyped: boolean;
  /** Submit_result handler blocks the judgment deferred on it; at most one (single front instance). */
  pendingSubmit?: Deferred<ContractsSubmitVerdict>;
  /**
   * Parked upgrade Q&A, key = qid. Different from pendingSubmit **must be multiple**: models can be issued in parallel in one round
   * Several escalate tool calls, each a separate question and answer (the upper limit is managed by escalationsUsed).
   */
  readonly pendingEscalations: Map<string, Deferred<string>>;
  /**
   * The number of upgrades that have been used in this ask (excluding the ones that were short-circuited by the upper limit - see makeEscalatePort).
   * per-ask count, startAsk is reset to zero; nudge round is not reset to zero (nudge is still in the same ask).
   */
  escalationsUsed: number;
  /**
   * The number of times WebSearch has been initiated for this ask (those rejected by the budget will not be counted). Same family as escalationsUsed: per-ask,
   * startAsk is reset to zero, nudge/repair rounds are not reset to zero.
   */
  webSearchesUsed: number;
  /** The upper limit of WebSearch for each ask of this subagent: persona's `budget.webSearch` or the default value, which is set when creating a session. */
  readonly webSearchLimit: number;
  /** The current ask's turn cancels the controller; startAsk rebuilds every ask. */
  abortController?: AbortController;
  /** The current ask has been accepted by the engine: askTurnEnded (has been resolved by the engine) will no longer be reported when its turn resolves. */
  accepted: boolean;
  /** The current ask is actively canceled by the engine: turn reject does not report askFailed (the engine has settled failed/cancelled). */
  cancelled: boolean;
  /**
   * Turns initiated on this session. There is only one purpose: to determine whether the engine has started again after `askTurnEnded`
   * (nudge is taking this path), so as to determine whether the exchange of ask is really over - the boundary accounting requires the entire paragraph.
   * The end of an exchange, not the end of any turn.
   */
  turnGeneration: number;
  /**
   * The ending chain of the currently flying turn (executeTurn together with onTurnResolved / onTurnRejected). Only one reader:
   * Dispose needs to wait until it is settled before closing the runtime - the askStats of the accept path arrive after settle (turn after submit
   * It will not be resolved until later), and the synchronization level will compete with this tail.
   */
  turn?: Promise<void>;
  /**
   * The actor's model active side: admission port + session event observation (source of waiting / executing logo).
   */
  modelActivity: ActorModelActivity;
  /** The actor identity for this session (the ProviderStop detail names the subagent that triggered the stop). */
  readonly actor: ActorRef;
  readonly actorName: string | undefined;
  /**
   * The number of transient redrives on the driver side in the current ask: the transient failed by the runner (flow recovery exhaustion, etc.) does not settle the node, and starts another round according to the backoff curve.
   * startAsk is reset to zero.
   */
  transientAttempts: number;
  /** Back off the waiting redrive alarm clock; cancelAsk / dispose to cancel. */
  cancelRedrive?: () => void;
}
