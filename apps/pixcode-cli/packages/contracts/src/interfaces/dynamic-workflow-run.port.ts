// ============================================================
// Dynamic Workflow Run Port - Submit/observe/cancel boundaries of dwf engine run
// ============================================================

import type {
  DynamicWorkflowRunHealth,
  DynamicWorkflowRunPhaseView,
  DynamicWorkflowRunSubagentView,
} from "./dynamic-workflow-run-roster.port.js";
import type {
  DynamicWorkflowRunRetuneRequest,
  DynamicWorkflowRunRetuneResult,
} from "./dynamic-workflow-run-retune.port.js";
import type {
  DynamicWorkflowRunFillHoleRequest,
  DynamicWorkflowRunHole,
  FillWorkflowHoleResult,
} from "./dynamic-workflow-run-hole.port.js";
import type {
  DynamicWorkflowRunWorkspaceNode,
  DynamicWorkflowRunWorkspaceNodeResult,
  DynamicWorkflowRunWorkspaceNodeResultQuery,
} from "./dynamic-workflow-run-workspace.port.js";
import type { DynamicWorkflowRunProgressPayload } from "../events/session.events.js";
import type { ModelSelection } from "../model/model.js";
import type { SessionId, ToolCallId } from "./shared.js";
import type { TraceContext } from "../tracing/tracer.js";
import type { WorkflowTaskSnapshot } from "./workflow.port.js";

/**
 * A submission request for a workflow run. The script text is the authoritative input (compilation, site table, schema synthesis, lowering
 * are derived from it), so only the script and execution context are passed here, and no compilation products are passed - "compile once" occurs in
 * On the port implementation side (run service), the caller should not have the concept of compiled products.
 */
export interface DynamicWorkflowRunSubmitRequest {
  /** workflow script source code. Drop the library byte by byte (dwf_run.script_text), resume based on its hash. */
  scriptText: string;
  /** The working directory of run (the root of the sandbox process cwd, world-read). */
  cwd: string;
  /**
   * The display name of run (optional `input.name` of `CreateWorkflow`). Drop `dwf_run.name` to be used as a label for enumeration.
   * Pure display metadata: does not participate in execution or resume verification; no name is given when absent (click on the first line of the script to read).
   */
  name?: string;
  /**
   * The actual parameters of this run (declarative parameters of saved workflow, the tool side has been verified according to the declaration and backfilled with default values).
   *
   * Unlike `name`, this is not display metadata: it falls into `dwf_run.args_json` and is injected into the sandbox to make it readable by scripts
   * The `args` global is part of the run identity - resume replays the saved copy and never accepts new ones. inline script
   * There are no actual parameters, and the field is absent, which is `{}`.
   */
  args?: Record<string, unknown>;
  /** Initiate the session for this run; engine events are projected back to this session. */
  parentSessionId?: SessionId | string;
  /** Initiate the CreateWorkflow tool call for this run (association key of tool card → details page). */
  toolCallId?: ToolCallId | string;
  /**
   * The inputId of the round that initiated the run: of the subagent
   * `agent_step` falls under this message. Only if the hub starts directly fill it (`startSavedWorkflowRun` cast
   * UUID v7, shared with the controlOnly launch wheel); the chat path is absent and is resolved by the run service from the parent runtime's active wheel.
   */
  launchInputId?: string;
  /**
   * Stage table of script declarations (named stages of cause-and-effect diagram, declaration order, ≤ 32 × 128; `createWorkflowPhaseNames`). engine takes it
   * Passed into `run-launched` along with the anchor point, the sessions-index projection is used to draw the site in front of the sidebar mini-track. Pure display metadata: does not participate in execution,
   * Does not participate in resume verification; absent when script does not have `phase()` mark.
   */
  phaseNames?: string[];
  /**
   * This run's own concurrency upper bound (docs/dynamic-workflow/concurrency.md "Two bounds on a run"): flying at the same time
   * For the ask number, use `dwf_run.caps_max_concurrency` and resume. **Absence is default concurrency** (machine-derived value,
   * `resolveWorkflowDefaultConcurrency`); if given, round down to at least 1, **no upper limit** - it can be higher or lower than the default.
   * The tool layer has already rounded once in `resolveInput` (the confirmation window should display the actual effective value), and rounding again here is the port's own contract.
   */
  maxConcurrency?: number;
  /**
   * On which model the subagent of this run is running. Journal event
   * The source and resume of the canonical form of `run-launched` are used as usual; **In its absence, it inherits the model that initiated the session**.
   *
   * What is received is a structured {@link ModelSelection} instead of a string: the tool layer has already passed the user's name through the model directory.
   * After parsing it once (it returned before the confirmation window if it could not be solved), the port should not do name matching again - that would make "Where is the resolution?"
   * "happen" has two answers. The master agent itself is not affected: it remains on the session model.
   */
  subagentModel?: ModelSelection;
  /**
   * Models named in the script (docs/dynamic-workflow/launch.md "Models the script names"): The key is the script verbatim
   * The written name (which is what is included in the persona at runtime) and the value are the options that the tool layer has parsed against the model directory. and
   * {@link subagentModel} The same path and the same reason are included in the structural selection: remember once with `run-launched` (standard string),
   * The engine never reads it, and the host looks up it by persona's name when creating a subagent session. Absent when the script does not name any model.
   */
  modelBindings?: Record<string, ModelSelection>;
  /**
   * The absolute path of the file from which this run script comes. Follow the same path as {@link subagentModel}: remember once with `run-launched`, never read by the engine,
   * Zero SQL (no such column on `dwf_run`), two reads back from the event.
   *
   * ⚠ It has nothing to do with the `sourcePath` of the product in this file: that is where the product is placed, and this is the home of the **script**.
   *
   * Absence means that this run does not have an editable script file (a project that cannot be written in draft, a run initiated before upgrading), and the model surface
   * So fall back on the old saying of "fix the script and submit it inline". Pure model polygon data: the desktop and TUI do not display it at all.
   */
  scriptPath?: string;
  /**
   * "While running" table **aligned by position** with {@link DynamicWorkflowRunSubmitRequest.phaseNames}
   * (`createWorkflowPhaseAlongside`): `phaseAlongside[i]` is entered into `phaseNames[i]` when the strand is still
   * **Subscripts** of other phases of the run (the subscripts fall in the same `phaseNames`). The sidebar mini track draws two parallel stations accordingly.
   * Double line segment.
   *
   * The same attitude as `phaseNames`: pure display metadata, dropped with the anchor point `run-launched`, the engine does not read; when there is no phase parallelism
   * The entire field is absent (absence is "this track is a straight line").
   */
  phaseAlongside?: number[][];
  trace: TraceContext;
}

export interface DynamicWorkflowRunSubmitOptions {
  signal?: AbortSignal;
}

/**
 * The result of submit. Success is only runId: it is both backgroundTaskId and cancelBackgroundWork
 * workId (runId ≡ taskId ≡ workId), so the three paths do not need their own identity mapping tables. There is nothing objectionable about a new run:
 * Wiring failures (compile products are damaged, journals are unavailable) are still thrown up.
 */
export type DynamicWorkflowRunSubmitResult = { ok: true; runId: string };

/**
 * {@link DynamicWorkflowRunPort.amend} request.
 *
 * The revision is **supersede**: cast **new run** with new script, import "completed ask for each named actor" from predecessor journal
 * prefix" with the world node for caching. The precursor can still be flying - that's the reason for this method: service stops it first,
 * Wait for it to settle, then import and start again. Once the call is completed, the model no longer needs the three steps of TaskStop + polling + resubmission.
 * Completely orthogonal to `scriptText`: revision run redeclares the script; arguments (only in saved sources) are not passed with revisions.
 */
export interface DynamicWorkflowRunAmendRequest {
  scriptText: string;
  cwd: string;
  /** Revised precursor run. Any state. */
  predecessorRunId: string;
  /** The display name of the new run; in its absence, the service uses the predecessor's name. */
  name?: string;
  parentSessionId?: SessionId | string;
  /** Initiate the AmendWorkflow tool call for this revision (new run's tool card → details page associated key). */
  toolCallId?: ToolCallId | string;
  /** **Declaration phase table for new script**; semantics are the same as {@link DynamicWorkflowRunSubmitRequest.phaseNames}. */
  phaseNames?: string[];
  /**
   * The concurrency upper bound of the new run; the semantics are the same as {@link DynamicWorkflowRunSubmitRequest.maxConcurrency} (absence is the ceiling).
   * "Omitting means inheriting the predecessor, `null` means releasing" is the three states of **tool surface**, in `AmendWorkflow`'s `resolveInput`
   * It is normalized to a number here or absent - the confirmation window should display the inherited value, so that rule can only live before the handler.
   */
  maxConcurrency?: number;
  /**
   * Subagent model for new run; same semantics as {@link DynamicWorkflowRunSubmitRequest.subagentModel} (absent i.e.
   * Inherit the session model). "Omit it to use the predecessor, `null` means clear it" are the three states of **tool surface**, in `AmendWorkflow`
   * `resolveInput` together with a reparse is normalized to a selection or absence here.
   */
  subagentModel?: ModelSelection;
  /**
   * **New Script** Named model; semantics are the same as {@link DynamicWorkflowRunSubmitRequest.modelBindings}. "The same name will be used
   * "Precursor binding" is the rule of **tool surface**, which is summarized here together with re-parsing in `resolveInput` of `AmendWorkflow`
   * A table of; ports do not inherit any bindings from their predecessors.
   */
  modelBindings?: Record<string, ModelSelection>;
  /**
   * The absolute path of the file from which **new script** comes; semantics are the same as {@link DynamicWorkflowRunSubmitRequest.scriptPath}.
   *
   * Unlike the concurrency upper bound and the subagent model, it has no three states: the revision is always recorded as the file from which the revised script comes.
   * (`path` submission is the file, inline submission is the draft just written), never use the predecessor - the path of the predecessor points to
   * is an **old script**, and recording it to the new run will allow the model to edit a file that is no longer running next time.
   */
  scriptPath?: string;
  /**
   * **New Script**'s "While Running" table; semantics are the same as {@link DynamicWorkflowRunSubmitRequest.phaseAlongside}
   * (The subscript falls on the `phaseNames` of this request, not the predecessor table).
   */
  phaseAlongside?: number[][];
  /**
   * The new run inherits the actual parameters of the predecessor library (`dwf_run.args_json`). Absent means revision takes no arguments (the toolpath's contract remains unchanged).
   * Only the "Configuration" of the GUI passes it: it reruns the precursor's own script, and the script reads exactly the actual parameters when the precursor starts up; if not used, one with actual parameters
   * Saved workflows launched from the hub will be rerun with empty `args`.
   */
  inheritArgs?: true;
  trace: TraceContext;
}

/**
 * amend The structured reason for rejection. The two pairs of models are **two different next steps** (change a run id / give up the revision and go once
 * fresh run), so must be distinguishable. The operable copy is at the tool layer, and the port only carries the discrimination key.
 *
 * There is no "front wheel still flying" clause: the flying front wheel is stopped rather than rejected (the old version of `not_amendable` and the accompanying
 * "After stopping, poll to stopped and then resubmit" the race condition disappears).
 *
 * **Rejection means zero side effects**: Preflight runs before stopping the precursor**, and when rejected there is no dwf_run line, no registry entry,
 * The front wheel is still running.
 */
export type DynamicWorkflowRunAmendRefusalReason =
  /** There is no such precursor run in the journal. */
  | "run_not_found"
  /** The predecessor has a completed ask but lacks message boundary accounting, so the imported transcription truncation cannot be discussed (whole rejection, no downgrade rollback). */
  | "missing_boundaries";

export type DynamicWorkflowRunAmendResult =
  | {
      ok: true;
      runId: string;
      /** The predecessor is present when it is flying and stopped by this revision (= predecessorRunId); it is absent when the predecessor has already been settled. */
      supersededRunId?: string;
    }
  | { ok: false; reason: DynamicWorkflowRunAmendRefusalReason };

/**
 * The originator of the cancellation. `user` / `model` are the initiators of two stop entries; `{ superseded }` is the amend path
 * Passed when the flying precursor is stopped: the id of the new run is dropped into the settlement bag of the precursor (`supersededBy`) along with the reason.
 */
export type DynamicWorkflowRunCancelInitiator = "user" | "model" | { superseded: string };

/**
 * The upper limit of the report item of the final state snapshot band (the upper limit of the length of `reports`). Take 256 - the upper limit of report number is raised from 256
 * Value before 65,536: The number of reports does not exceed its run, snapshots and notifications remain unchanged byte by byte; larger runs are determined by `reportCount`
 * State the true total. The character budget (8000) to complete the notification section would not have allowed for more.
 */
export const DYNAMIC_WORKFLOW_SNAPSHOT_MAX_REPORTS = 256;

/**
 * The upper byte limit of the report item in the final state snapshot (measured in bytes of `result_json` in the journal). Take 8 MiB——
 * The worst case scenario is 256 records when the single limit is 32 KiB, so the memory of the snapshot will not increase after the single limit is raised to 1 MiB. Snapshot only feed
 * Complete with notifications, which are limited to 2,000 characters per display and 8,000 characters for a full section, 8 MiB is way more than it can ever use.
 * The first one is always carried, so a 1 MiB report won't leave a snapshot without one.
 */
export const DYNAMIC_WORKFLOW_SNAPSHOT_MAX_REPORT_BYTES = 8 * 1024 * 1024;

/**
 * run snapshot: follows the shape of {@link WorkflowTaskSnapshot} (the background task tracker and notification pipeline read it),
 * Only relax `output` - the product of workflow run is the top-level return value of the script, the shape is determined by the script, not legacy
 * The output type of the `Workflow` tool. The legacy port itself is not widened (the two workflow mechanisms do not share the port).
 *
 * `reports` is the incremental product **original value** handed over by the script `report(item)`, in reporting order, from journal
 * `kind = "report"` node row - that is the persistent home for these entries (`workflowRuns.reports` is just bounded
 * memory-only display). Accordingly, the completion notification will be returned in completed / failed / canceled state:
 * A run that dies on the 12th ask still completes the work of the 11th ask, and retrieving it is the raison d'être of `report`.
 * It only takes the **first** {@link DYNAMIC_WORKFLOW_SNAPSHOT_MAX_REPORTS} items and at most
 * {@link DYNAMIC_WORKFLOW_SNAPSHOT_MAX_REPORT_BYTES} bytes; the true total is in `reportCount`
 * (docs/execution-engine.md "Reading the journal").
 */
export type DynamicWorkflowRunSnapshot = Omit<WorkflowTaskSnapshot, "output"> & {
  output?: unknown;
  /**
   * The true final form of run. The `status` of the base class is a background task
   * Common vocabulary for trackers (`stopped` is folded into `cancelled`, `errored` is folded into `failed`), notification and tool copy
   * Both fields must be read to tell the truth; `stopReason` is only present when `runStatus === "stopped"`.
   */
  runStatus?: DynamicWorkflowRunLifecycleStatus;
  stopReason?: DynamicWorkflowRunStopReason;
  /** Initiate the session for this run (journal's parent_session_id; get the registry entry if it exists). */
  parentSessionId?: string;
  /**
   * Whether the engine is in the hands of this process, it is only present for the unfinalized run. When false, journal says it is running, but the engine is in another process.
   * (or dead process): Its blank space cannot be filled here, nor can it be modified. FillWorkflowHole and AmendWorkflow will reject it before opening the window accordingly.
   */
  liveInThisProcess?: boolean;
  /** Which run this run was revised from; if it is not a revision, it is absent. */
  resumedFrom?: string;
  /** Which revision this run was stopped and replaced by; if not replaced, it will be absent. */
  supersededBy?: string;
  /**
   * This run's own concurrency upper bound (`dwf_run.caps_max_concurrency`), **only present when below the current ceiling**:
   * There is nothing to say about run on the ceiling ("nothing means absence", the same as `reports`). `AmendWorkflow`
   * `resolveInput` is used to determine what to use when `max_concurrency` is omitted.
   */
  maxConcurrency?: number;
  /**
   * The subagent model of this run (the one on the journal event `run-launched`), canonical form
   * `providerId/modelId[$reasoningLevel]`, **Only present when setting**: There is nothing to say about the run that inherits the session model
   * ("Absent", same as `maxConcurrency`).
   * This is a string instead of {@link ModelSelection}: the read surface is only used for display and backfill as is, no one takes the value by field.
   */
  subagentModel?: string;
  /**
   * The model named by the script of this run (the table on the journal event `run-launched`): the name written verbatim by the script →
   * Canonical string. **Only present if the model is named in the script**. `AmendWorkflow`'s `resolveInput` and GUI "configuration" depend on it
   * Bindings with the same name are carried over (docs/dynamic-workflow/launch.md "Models the script names").
   */
  modelBindings?: Record<string, string>;
  /**
   * The script file for this run (absolute path, the one on the journal event `run-launched`). **Only present while this run notes the file**.
   *
   * According to the final notification, it replaces "modify the script and then submit it inline" with "edit the file in place and then revise `path`", so it must
   * Can be read from the snapshot; the user interface is not displayed at all (unlike `subagentModel`, which will enter the run panel of the desktop).
   */
  scriptPath?: string;
  /** Structured failure (same origin as {@link DynamicWorkflowRunDetail.error}); the base class's `error` is its message. */
  failure?: DynamicWorkflowRunError;
  /**
   * The **activity** duration of this run and its lineage (milliseconds): each life of this run plus each life of each predecessor, life to world
   * The gap between them is not counted (see docs/dynamic-workflow/transcript-and-notifications.md for caliber and reasons)
   * "How long it took"). It is the one that completes the "time" grid of the card.
   *
   * Same as `reports` / `artifacts` **Only present in the final state** (`getTask` is polled repeatedly, and the consumer only has the final state
   * notification), and the entire field is absent when the journal is speechless - not 0. The absent read side returns `completedAt − startedAt`:
   * That is the life that the process that settled it sees for itself, a more conservative but never false answer.
   */
  activeDurationMs?: number;
  /** The first {@link DYNAMIC_WORKFLOW_SNAPSHOT_MAX_REPORTS} report items, in reporting order; absent if zero. */
  reports?: readonly unknown[];
  /**
   * The actual total number of reports in this run (`count(*)`) is the same as `reports`. Notifications and manifests
   * `count` Read it: `count ≠ shown` is a signal of "more" when `reports` is cut off at the upper limit.
   */
  reportCount?: number;
  /**
   * Upgrade questions currently parked on this run, waiting for answers from the master agent.
   *
   * **Projection from memory registry, not journal replay**: There are `escalation-raised` and
   * `escalation-resolved` Two types of events, but "Who do I still owe an answer to now" is a living fact in the process - replayed
   * Unpaired raised will only lie after the process dies (the parked deferred has already disappeared with the process, resume will let the actor
   * Ask again and get new qid).
   *
   * This is the query after the notification is dropped (stale branch generation/shutdown drop): The master agent has no
   * Questions to be answered can always be rediscovered through existing observations. When there are zero entries, the integer field is absent (empty array is not sent).
   */
  pendingQuestions?: readonly DynamicWorkflowRunPendingQuestion[];
  /**
   * The blank space of this run ({@link DynamicWorkflowRunHole}): every place you have reached, what you are waiting for and what you have made up for. and
   * `pendingQuestions` is the same - zero integer fields are absent, `waiting` is projected from the engine's parking table instead of relying on event replay alone;
   * Both the blank notification's emitter and `FillWorkflowHole`'s resolveInput read it.
   */
  holes?: readonly DynamicWorkflowRunHole[];
  /**
   * The **user interface products** released by this run are, in order of first appearance, from
   * The `kind = "artifact"` line of the journal - that is the persistent home of the version history (`workflowRuns.artifacts` only takes
   * latest metadata). Same as `reports`: **Only read in final state** (`getTask` is polled repeatedly, and the product line
   * The consumer is a final notification with GetWorkflowRun); the part time field is absent.
   *
   * ⚠ Terminology: The artifact here is the output of the script published to the user through `artifact.*`, which is the same as the `output` of this type.
   * (The top-level return value of the script is called `RunSettlement.artifact` internally in the engine) It has nothing to do with it.
   */
  artifacts?: readonly DynamicWorkflowRunArtifact[];
};

/**
 * A version of a user-side artifact (journal `dwf_node.result_json` on `ArtifactVersionRecord`
 * JSON image). **Deliberately restating here** instead of importing from @pixcode/dynamic-workflow: port only hosts
 * JSON shape (same argument as {@link DynamicWorkflowRunLifecycleStatus}).
 *
 * Content product (`file` / `markdown`) fill in `contentType` / `bytes` / `uri` / `sourcePath`; preset dashboard
 * (`chart` / `table` / `metrics` / `board`) Fill in `spec`. Bytes are never here - `uri` points to
 * tool-artifact store.
 */
export interface DynamicWorkflowRunArtifactVersion {
  version: number;
  title?: string;
  description?: string;
  contentType?: string;
  bytes?: number;
  uri?: string;
  sourcePath?: string;
  spec?: unknown;
  /** Release time (epoch milliseconds). The driver is always written. */
  publishedAt: number;
  /** This version is a deliverable of run. */
  primary?: true;
}

/** Member types of user interface artifacts (six members of facade `artifact.*`). */
export type DynamicWorkflowRunArtifactKind =
  | "file"
  | "markdown"
  | "chart"
  | "table"
  | "metrics"
  | "board";

/**
 * A user interface product: all versions under id (in ascending order of version number) + the label report count fed to it.
 * `title` / `description` / `contentType` / `sourcePath` / `spec` takes the value of **latest version**, which is convenient
 * Readers who only care about "what is now" do not need to translate versions themselves.
 */
export interface DynamicWorkflowRunArtifact {
  id: string;
  kind: DynamicWorkflowRunArtifactKind;
  title?: string;
  description?: string;
  contentType?: string;
  sourcePath?: string;
  spec?: unknown;
  /** The latest version number (= version of the last item of versions). */
  version: number;
  versions: readonly DynamicWorkflowRunArtifactVersion[];
  /** The number of `report` entries tagged with this id (the data volume of the preset dashboard; the content product is always 0). */
  itemCount: number;
  /** run's deliverable (at most one). The `artifacts` list starts with it, and the rest are in order of first release. */
  primary?: true;
}

/** Feed a `report` entry to a certain preset product, located according to the journal sequence (the access side of the kanban board). */
export interface DynamicWorkflowRunArtifactItem {
  sequence: number;
  siteId: string;
  ordinal: number;
  /** The entire item; absent when the request names `fields`. */
  item?: unknown;
  /** When requesting named `fields`: path → value, unreachable paths are not in the table. */
  fields?: Record<string, unknown>;
}

/**
 * Pagination bag for {@link DynamicWorkflowRunPort.listArtifactItems} (cursor = journal sequence, strictly greater than).
 * The semantics of the two realms are the same as {@link DynamicWorkflowRunEventPage}: the number of entries reaches `limit`, or it exceeds by adding one more
 * When `maxBytes` is used, the first one is always included. Both are given by the caller (gateway), and the implementer honors them exactly and does not clamp them any more.
 */
export interface DynamicWorkflowRunArtifactItemPage {
  afterSequence?: number;
  limit: number;
  maxBytes: number;
  /**
   * Only these field paths are taken (the rules of `readWorkflowArtifactField`, taken out by SQLite), and each result has `fields`
   * Without `item`, `maxBytes` is calculated based on the retrieved field value. Default = entire item.
   */
  fields?: readonly string[];
}

/** A page of Kanban entries. `hasMore` is determined by the storage layer: whether there are entries after the page. */
export interface DynamicWorkflowRunArtifactItemsResult {
  items: readonly DynamicWorkflowRunArtifactItem[];
  hasMore: boolean;
}

/** Return of {@link DynamicWorkflowRunPort.readArtifact}: all bytes of a certain version. */
export interface DynamicWorkflowRunArtifactBytes {
  bytes: Uint8Array;
  contentType: string;
}

/** A stuck upgrade issue. Fields have the same origin as the `escalation-raised` event, plus the question time. */
export interface DynamicWorkflowRunPendingQuestion {
  /** The only global problem id(formed like `dwfq-<runId fragment>-<seq>`);`resolveQuestion` Just recognize it. */
  qid: string;
  /** Questioning actor, `refToString` form (e.g. `actor#1@1`). Always present and uniquely positioned within the run. */
  actor: string;
  /**
   * The human-readable name of this actor (the `"poet"` of `agent("poet")` in the script).
   *
   * **Anonymous actor is absent from this field, and no bottom label is synthesized here**: The bottom line is the rendering decision, and the notification surface and sidebar have separate
   * The appropriate way to write each (one should be read as a sentence, and the other should be inserted into a column). Here, synthesize an "actor#1@1" as the name,
   * It will only make it impossible for both consumers to get back the fact that "this actor actually has no name."
   */
  actorName?: string;
  question: string;
  /** Actor supplementary context (optional `context` for `escalate`). */
  context?: string;
  /** Question time (epoch ms). The host uses it to determine "how long this problem has been waiting." */
  askedAt: number;
}

/**
 * Structured rejection reason for {@link DynamicWorkflowRunPort.resolveQuestion}. The three pairs of models are **three different
 * Next step**, so it must be distinguishable: go to the snapshot and get the correct id / do nothing / this run no longer needs an answer.
 */
export type DynamicWorkflowResolveQuestionRefusalReason =
  /** The qid does not exist in the registry: it is misspelled, or it is a stale id from a deceased process (docks are not persisted). */
  | "unknown_question"
  /** This question has already been answered, and the actor has already moved on with that answer. */
  | "already_resolved"
  /** The run / ask to which qid belongs is no longer in flight (cancelled, failed, or ended), and no one is waiting for this answer. */
  | "run_not_in_flight";

/**
 * Structured results of `resolveQuestion`. If failure occurs, use reason instead of throw, which is the same as
 * {@link DynamicWorkflowRunSubmitResult} The same argument: the three reasons are all business branches that the caller can expect.
 *
 * `message` is written by the implementation profile (stating the current situation and next steps) rather than left to the tool layer: the identification key and copy are maintained separately.
 * Sooner or later the two places will say different things, and here the reader is the model - what it reads is its next step.
 */
export type DynamicWorkflowResolveQuestionResult =
  | { ok: true; qid: string }
  | { ok: false; reason: DynamicWorkflowResolveQuestionRefusalReason; message: string };

export interface DynamicWorkflowRunWaitOptions {
  signal?: AbortSignal;
}

/**
 * Paging parameters for the event log; cursor = journal sequence (appendEvent monotonic allocation).
 *
 * Two boundaries take effect at the same time (docs/execution-engine.md "Reading the journal"): the number of pages reaches `limit`, or
 * Adding another one will end when the serialized bytes in the storage exceed `maxBytes`; the first one is always included, so one exceeds
 * The events for `maxBytes` are on a page of their own. The implementation defaults to a bounded default value for both - the event log page is always bounded.
 */
export interface DynamicWorkflowRunEventPage {
  /** Only events whose sequence is strictly greater than this value are taken; by default, they are taken from the beginning. */
  afterSequence?: number;
  limit?: number;
  maxBytes?: number;
}

/** A page of event log. `hasMore` is determined by the storage layer: whether there are events after the page. */
export interface DynamicWorkflowRunEventsResult {
  events: DynamicWorkflowRunEvent[];
  hasMore: boolean;
}

/**
 * The **protocol form** of a run event: sequence + event type + JSON payload.
 *
 * Deliberately not reusing the engine's `RunEvent`: that is the vocabulary of the domain package (@pixcode/dynamic-workflow), put it
 * Importing contracts will make every layer holding a port compile-time dependent on engine internal types. The port only carries
 * JSON shape, `type` is an opaque string, `payload` is interpreted by the reader on demand.
 */
export interface DynamicWorkflowRunEvent {
  sequence: number;
  type: string;
  payload: Record<string, unknown>;
  /** Payload is clipped by {@link boundDynamicWorkflowRunEventPayload} (the original fact remains in the journal). */
  truncated?: boolean;
}

/**
 * The bounds of the run event payload. **All payloads are bounded on protocol boundaries**, while engine events
 * There are two naturally unbounded fields: `actor-created`'s `persona.system` (the entire system prompt) and
 * `finalText` for node-level errors (a full round of model output). They shouldn't be released as "probably not long."
 *
 * The bounds are **structural** (string length / number of array items / number of keys / depth) rather than the total number of bytes: structural bounds can
 * It is applied field by field in situ. There is no need to serialize it first and then roll back, and the remaining fields will not be thrown away because of a huge field.
 */
export const DYNAMIC_WORKFLOW_RUN_EVENT_PAYLOAD_LIMITS = {
  maxStringLength: 2_048,
  maxArrayItems: 32,
  maxKeys: 32,
  maxDepth: 6,
} as const;

/**
 * Cut the payload of a run event to within {@link DYNAMIC_WORKFLOW_RUN_EVENT_PAYLOAD_LIMITS},
 * And incidentally normalized into a **JSON serializable** shape.
 *
 * Two consumers share this serialization:
 *   1. The event page returned by `listEvents` (event log of the details page);
 *   2. Append to the `dynamic_workflow_run_progress` session event of the parent session (→ `workflowRuns` projection).
 *
 * Normalization is not an optional nice-to-have, but required: any non-finite number (`Infinity` / `NaN`) is modified by `JSON.stringify`
 * will become `null` - that means "the same load, before and after it is dropped into the warehouse". Rather than having each reader face this inconsistency individually,
 * Here, it is folded into `null` at once, so that the return value satisfies the structural equivalence of `JSON.parse(JSON.stringify(x)) === x`.
 */
export function boundDynamicWorkflowRunEventPayload(payload: Record<string, unknown>): {
  payload: Record<string, unknown>;
  truncated: boolean;
} {
  let truncated = false;
  const markTruncated = (): void => {
    truncated = true;
  };
  const bounded = boundJsonValue(payload, 0, markTruncated);
  return {
    payload: isJsonRecord(bounded) ? bounded : {},
    truncated,
  };
}

function isJsonRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Recursive cropping. Returning `undefined` indicates that the value cannot be carried (the caller omitted it from the object/array). */
function boundJsonValue(value: unknown, depth: number, markTruncated: () => void): unknown {
  const limits = DYNAMIC_WORKFLOW_RUN_EVENT_PAYLOAD_LIMITS;

  if (value === null) return null;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") {
    // Infinity / NaN are not legal JSON numbers; collapse to null instead of letting JSON.stringify do the work secretly.
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string") {
    if (value.length <= limits.maxStringLength) return value;
    markTruncated();
    return truncateSurrogateSafe(value, limits.maxStringLength);
  }
  if (typeof value !== "object") {
    // undefined / function / symbol / bigint: Omitted (bigint is not JSON serializable).
    return undefined;
  }

  if (depth >= limits.maxDepth) {
    markTruncated();
    return undefined;
  }

  if (Array.isArray(value)) {
    const items =
      value.length > limits.maxArrayItems ? value.slice(0, limits.maxArrayItems) : value;
    if (items.length < value.length) markTruncated();
    const out: unknown[] = [];
    for (const item of items) {
      const boundedItem = boundJsonValue(item, depth + 1, markTruncated);
      // Holes in the array change the subscript semantics, so unbearable elements are null rather than skipped.
      out.push(boundedItem === undefined ? null : boundedItem);
    }
    return out;
  }

  const entries = Object.entries(value as Record<string, unknown>);
  const kept = entries.length > limits.maxKeys ? entries.slice(0, limits.maxKeys) : entries;
  if (kept.length < entries.length) markTruncated();
  const out: Record<string, unknown> = {};
  for (const [key, item] of kept) {
    const boundedItem = boundJsonValue(item, depth + 1, markTruncated);
    if (boundedItem !== undefined) out[key] = boundedItem;
  }
  return out;
}

/**
 * Truncate to UTF-16 code units, but never leave a lone surrogate - that's not legal text,
 * It will also cause downstream JSON encoding and decoding to report errors at certain runtimes. Prefer one less symbol when falling in the middle of a surrogate pair.
 */
function truncateSurrogateSafe(value: string, maxLength: number): string {
  const cut = value.slice(0, maxLength);
  const lastCode = cut.charCodeAt(cut.length - 1);
  const isHighSurrogate = lastCode >= 0xd800 && lastCode <= 0xdbff;
  return isHighSurrogate ? cut.slice(0, -1) : cut;
}

/**
 * **Any script value** in workflow run (top-level returned product, `report(item)` entry) → for the model or reader to see
 * text. The implementation has been moved into `@pixcode/shared/pixcode-protocol-v4` with the shared workflowRuns reducer
 * (workflow-artifact.ts, see the comments there for rules and ins and outs): The reduction of `reports[].preview` sinks to
 * shared becomes the fourth consumer, and the dependency direction is contracts → shared, so the function can only be moved accordingly. Reserved here
 * re-export, the three existing consumers (completion notification,TaskOutput of resultText,v4 projection) without changing a single line.
 */
export { serializeWorkflowArtifact } from "@pixcode/shared/pixcode-protocol-v4";

/**
 * Narrow port of workflow run. Parallel to legacy {@link import("./workflow.port.js").WorkflowPort} instead of
 * Merge: The latter serves the `Workflow` tool and the `workflow_*` old table. Sharing a port is equivalent to
 * "Independent of the existing workflow mechanism" this boundary is recoupled.
 *
 * Cancel does not have a dedicated RPC: the detail page button and the stop of the background panel share the existing v4 `cancelBackgroundWork`
 * command, it falls here {@link cancel}(runId ≡ workId).
 */
export interface DynamicWorkflowRunPort {
  /** Compile once and start the engine; return runId (i.e. backgroundTaskId). */
  submit(
    request: DynamicWorkflowRunSubmitRequest,
    options?: DynamicWorkflowRunSubmitOptions,
  ): Promise<DynamicWorkflowRunSubmitResult>;
  /**
   * Revise a run: pre-check the predecessor → cast a new id → cancel the predecessor with `{ superseded: newRunId }` and wait for it to settle when it is in flight
   * → Import cache from predecessor → Start new run (see {@link DynamicWorkflowRunAmendRequest}). Pre-inspection is rejected
   * Structuring fails and **nothing** is moved. Old hosts may not have this method (optional member): the tool layer is normalized according to ability detection.
   * "This session does not support revisions."
   */
  amend?(
    request: DynamicWorkflowRunAmendRequest,
    options?: DynamicWorkflowRunSubmitOptions,
  ): Promise<DynamicWorkflowRunAmendResult>;
  /**
   * Default concurrency D (docs/dynamic-workflow/concurrency.md "Two bounds on a run":
   * `max(4, min(16, availableParallelism() − 2))`, one value per process). Synchronous, no side effects. It is the **starting point**
   * It is not an upper limit: runs that do not set `max_concurrency` will run above it, and any higher or lower value will be fine.
   *
   * Readers of the tool layer: confirmation window and reply ("(Default)" "Default N"), `AmendWorkflow`'s same value judgment (`null` required
   * It can only be compared when converted into a number), and `GetWorkflowRun` determines whether the upper bound of a run is worth mentioning based on it (≠ only mentioned by default).
   * **Optional member** (consumer `typeof` detection): The port stub does not need to be run for it, in its absence the tool layer just doesn't know what the default is.
   */
  defaultConcurrency?(): number;
  /**
   * Change a **on fly** run's own concurrency upper bound in place (docs/dynamic-workflow/concurrency.md "Retuning a live
   * run"): the same runId, no successors, no supersedes, no cache imports, and no missing requests on the fly.
   *
   * Parallel with {@link amend} instead of merging: the revision is replaced by **script**, at the cost of stopping the predecessor, casting a new run, and replaying from the cache;
   * And "just slow down this run" shouldn't pay that bill. Two callers (`AmendWorkflow`'s handler and GUI's
   * `amendWorkflowRunSettings`) reads the same answer, so "what counts as a retune" has only one definition.
   *
   * Three things can happen in a sync slice or none of them can happen: changing engine caps (scheduler read), writing
   * `dwf_run.caps_max_concurrency` (resume therefore continues on the new upper bound), record a `run-caps-changed`.
   * The service also moves the upper bound of its share of memory, so the snapshot, details and `GetWorkflowRun` immediately report the new values.
   *
   * **Optional member** (consumer `typeof` detection), the same reason as {@link resume}: the port stub does not need to be a full member of a control plane
   * To accompany the run, "port absence" and "method absence" are the same business fact for the caller - falling back to a real revision.
   */
  retuneConcurrency?(
    request: DynamicWorkflowRunRetuneRequest,
  ): Promise<DynamicWorkflowRunRetuneResult>;
  getTask(taskId: string): Promise<DynamicWorkflowRunSnapshot | undefined>;
  waitForTask(
    taskId: string,
    options?: DynamicWorkflowRunWaitOptions,
  ): Promise<DynamicWorkflowRunSnapshot | undefined>;
  /**
   * Stop a run: Stop the flying ask and kill the child process, and the run resolves `stopped(initiator)`. `initiator`
   * The default is `user`; the main agent is passed `model` when it is stopped via TaskStop (the reason is that it has been dropped from the library and no longer only lives in the background task registry); the amend path is passed `{ superseded: newRunId }`.
   * Unknown runId returns false.
   */
  cancel(runId: string, initiator?: DynamicWorkflowRunCancelInitiator): Promise<boolean>;
  /** Press the cursor to read the event log; out-of-bounds cursor returns an empty page instead of reporting an error. */
  listEvents(
    runId: string,
    options: DynamicWorkflowRunEventPage,
  ): Promise<DynamicWorkflowRunEventsResult>;
  /**
   * Enumerate runs by project (cwd), most recently updated first. Services `ListWorkflowRuns` tool.
   *
   * **Optional member**, following the previous precedent of {@link cancel} (consumer `typeof` detection): the implementation only has access to the journal
   * It is only provided with introspection queries, and the existing port stub does not need to be fully supported for a read-only enumeration. Consumer pair
   * "Port Absence" and "Method Absence" give the same business failure - it's the same thing for the model (this session does not have this capability).
   */
  listRuns?(query: DynamicWorkflowRunListQuery): Promise<DynamicWorkflowRunListResult>;
  /**
   * Single run details (progress summary + artifacts/failures). Service `GetWorkflowRun` tool. Unknown runId returned
   * `undefined` (consumer normalized to `run_not_found`), **does not do wait/block semantics** - waiting is
   * {@link waitForTask} works, here is an instant snapshot. Optional members are available for the same reason as {@link listRuns}.
   */
  getRunDetail?(runId: string): Promise<DynamicWorkflowRunDetail | undefined>;
  /**
   * The original script text archived by run (`dwf_run.script_text`, the same byte replayed by resume), byte by byte, without any processing.
   * `AmendWorkflow` reads it in two places: when the script is omitted, the predecessor script is backfilled in
   * Input parameters, and `path` revised `script_unchanged` preflight -
   * It must be compared with bytes, not hash. What the tool reads is the file content, not the compiled product. GUI "configuration" follows the same reading path.
   *
   * A single read surface instead of a field of {@link DynamicWorkflowRunSnapshot}: the snapshot is polled repeatedly by the background tracker, and
   * The script is the largest string on the port ({@link DynamicWorkflowRunSummary.label} for the same reason). unknown run
   * and "No script in the record" (the old run before being dropped) both return `undefined` - the same fact for the caller: there is no one to inherit.
   * script. Read only, does not check whether the service is closed. **Optional member** (consumer `typeof` detection), the same reason as {@link listRuns}:
   * Revisions that omit the script fail outright and the `script_unchanged` preflight is skipped (it's a net, not a gate).
   */
  getScript?(runId: string): Promise<string | undefined>;
  /**
   * Resume a run that has been canceled/interrupted by process death: rerun with the same runId (the engine takes the resume branch, journal
   * Hit short circuit, unfinished nodes are redistributed). The gate is on the implementation side: only `cancelled` or `failed` and the failure code is
   * The run of `Interrupted` is resumable.
   *
   * **Optional members**, follow the previous cancel precedent of {@link listEvents} (consumer `typeof` detection):
   * The port stub does not need to be fully supported by the resume team; for the consumer, "port absence" and "method absence" are the same business failure.
   */
  resume?(runId: string): Promise<DynamicWorkflowRunResumeResult>;
  /**
   * Enumerate the run summaries under the name of the parent session of this service (most recently updated first, journal-backed). After restarting the UI, the following is found:
   * `workflowRuns` projection does not survive across processes, and the availability of the tool card join and Resume buttons can only be restored from here.
   * Deliberately not accepting the parentSessionId parameter - the service instance is constructed according to the parent session (per-app), allowing the caller to pass any
   * A session is equivalent to opening a cross-session read hole. The reasons for optional membership are the same as {@link resume}.
   */
  listRunsForSession?(limit?: number): Promise<DynamicWorkflowRunSessionSummary[]>;
  getActivityHistory?(): Promise<DynamicWorkflowActivityHistory>;
  /**
   * Cold playback: put **this service's parent session** under the name of this process
   * Runs that have not been run are played back from the journal into progress event payloads - the same type as those delivered by `onRunEvent` during live
   * Payloads, the same casting chain, cold materialization feed them as memory events to the same reducer, `workflowRuns` projection therefore
   * Consistent byte-for-byte before and after restart.
   *
   *   - The upper bound is the same as the elimination of projections (8 most recently updated), with the oldest run first;
   *   - `excludeRunIds`: Runs that already have events in the caller's memory (this process has run/is running) will not be played back;
   *   - If the line is in the final state and the event stream does not have `run-settled` (the line that was overwritten by orphan convergence after the process died) append a
   *     **Memory state** synthesizes the settle payload (portable status / failure / resumable) and never writes it to the journal.
   *
   * The reason for optional members is the same as {@link listRunsForSession}: the memory journal has no enumeration surface, and there is nothing to restore during playback.
   */
  replayProgressForSession?(input: {
    excludeRunIds: ReadonlySet<string>;
  }): Promise<DynamicWorkflowRunProgressPayload[]>;
  /**
   * Answer the blocking question of an actor upgrade. Serve
   * `ResolveWorkflowQuestion` tool.
   *
   * Only accept an opaque token instead of `(runId, qid)` Right: qid is globally unique (across runs), when multiple runs are concurrent
   * Letting models pair themselves is a breeding ground for mismatches. The answer becomes the utility result of the actor's `escalate` call as it is.
   * The actor's turn continues immediately; the run state remains unchanged throughout (the upgrade is a slow tool call inside ask,
   * not a run lifecycle event).
   *
   * **Optional member**, following the example of {@link resume} (consumer `typeof` detection): the port stub does not have to be a
   * The response side is supported by all staff; for the consumer side, "port absence" and "method absence" are the same business failure.
   */
  resolveQuestion?(qid: string, answer: string): Promise<DynamicWorkflowResolveQuestionResult>;
  /**
   * Fill in the function body for a waiting blank (docs/dynamic-workflow/launch.md "The `FillWorkflowHole` tool";
   * Engine documentation "The fill service's checks"). Service `FillWorkflowHole` tool.
   *
   * One-stop implementation: read the run archived script → find the blank call by site id, and spell the function body into its last actual parameter →
   * Overall compilation (diagnosis → `compile_failed`, coordinates are divided into function bodies/scripts according to `inFill`) → site stability check
   * (→ `fill_ids_unstable`)→ Engine `fillHole` (→ `hole_not_waiting`)→ Rewrite the draft of run in place as
   * Valid script. **Rejection means zero side effects**: Leave blank and still wait.
   *
   * **Optional member** (consumer `typeof` detection), the reason is the same as {@link resolveQuestion}: the port stub does not need to be run for it;
   * For the consumer, "port absence" and "method absence" are the same business failure (this session cannot complete the blank).
   */
  fillHole?(request: DynamicWorkflowRunFillHoleRequest): Promise<FillWorkflowHoleResult>;
  /**
   * List of user interface products for this run (journal `kind = "artifact"` rows are grouped by id, in ascending order of version). Durable readout of UI cold recovery and hub details.
   * Unknown runId returns `undefined`. **Optional member**, the reason is the same as {@link listRuns} (journal with products
   * Provided when reading; consumer side `typeof` detection).
   */
  listArtifacts?(runId: string): Promise<readonly DynamicWorkflowRunArtifact[] | undefined>;
  /**
   * Feed the `report` entries of a certain preset product and page them in ascending order according to the journal sequence (the access side of the Kanban board).
   * Out-of-bounds cursor returns an empty page instead of reporting an error. Optional member for the same reason as {@link listArtifacts}.
   */
  listArtifactItems?(
    runId: string,
    artifactId: string,
    page: DynamicWorkflowRunArtifactItemPage,
  ): Promise<DynamicWorkflowRunArtifactItemsResult>;
  /**
   * Read the bytes of a certain product version: **First** confirm that `(runId, artifactId, version)` has a line in the journal
   * `completed` record, then press the `uri` on the line to get it through the tool-artifact store - any id passed by the caller will
   * Not directly a path. No such version / non-content product /
   * store absent → `undefined`. Chunked return gateway (v4 `workflowRunArtifactRead`, ≤ 512 KiB block).
   * Optional member for the same reason as {@link listArtifacts}.
   */
  readArtifact?(
    runId: string,
    artifactId: string,
    version: number,
  ): Promise<DynamicWorkflowRunArtifactBytes | undefined>;
  /**
   * The workspace of this run transcript: journal
   * The lines of `kind ∈ {world-read, world-run}` are listed first and first without text.
   *
   * Authorization is in the same chain as {@link readArtifact}: run must belong to the parent session of this service, otherwise `undefined`
   * (Same answer as "no such run" - don't tell the overriding caller which half it guessed correctly). The text may contain workspace files
   * content, so the list does not release other conversations. Optional member for the same reason as {@link listArtifacts}.
   */
  listWorkspaceNodes?(
    runId: string,
  ): Promise<readonly DynamicWorkflowRunWorkspaceNode[] | undefined>;
  /**
   * The body of a workspace node, conformally bounded by `maxBytes`. The authorization chain is the same as {@link listWorkspaceNodes};
   * No such node / not a world line / not your run → `undefined`. Optional member for the same reason as {@link listArtifacts}.
   */
  readWorkspaceNodeResult?(
    runId: string,
    siteId: string,
    ordinal: number,
    query: DynamicWorkflowRunWorkspaceNodeResultQuery,
  ): Promise<DynamicWorkflowRunWorkspaceNodeResult | undefined>;
}

// ————————————————————————————————————————————————————————————————
// run introspection (the access side of ListWorkflowRuns/GetWorkflowRun)
// ————————————————————————————————————————————————————————————————

/**
 * The life cycle state of run. Literally the same as journal's `dwf_run.status`, but **deliberately restated here**
 * Instead of importing from @pixcode/dynamic-workflow: the port only carries JSON shapes, once the engine's vocabulary is entered
 * contracts, each layer holding a port will rely on the engine internal type at compile time (with {@link DynamicWorkflowRunEvent}
 * `type` of the same argument).
 *
 * Deliberately different from status of {@link DynamicWorkflowRunSnapshot}: the latter is the vocabulary of the background task tracker,
 * Fold `pending` into `running`. The introspection surface must be retained `pending` - "has been submitted, the engine has not been built yet" is a
 * Differences that are understandable and meaningful to the model.
 */
export type DynamicWorkflowRunLifecycleStatus =
  | "completed"
  | "errored"
  | "pending"
  | "running"
  | "stopped";

/**
 * Reason for `stopped`: `user` user canceled / `model` master agent
 * TaskStop / `provider` Deterministic model side error / `interrupted` The holding process died or the sandbox failed / `superseded`
 * Stopped and replaced by an AmendWorkflow. The first four can be resumed, but `superseded` cannot (the living one is its successor);
 * `errored` (script error) is not possible. The literal is the same as the engine `RunStopReason`, and is deliberately restated here.
 */
export type DynamicWorkflowRunStopReason =
  | "user"
  | "model"
  | "provider"
  | "interrupted"
  | "superseded";

/** Query bag for {@link DynamicWorkflowRunPort.listRuns}. */
export interface DynamicWorkflowRunListQuery {
  /**
   * Project key, **required**. Literal equivalent matches `dwf_run.cwd` (drop as it is on the writing side, check as it is on the reading side).
   * The port does not guess a default cwd for the caller: the tool surface always checks `context.workingDirectory`, and the model does not have the right to scan libraries across projects.
   */
  cwd: string;
  /** Return the upper limit of the number of entries, **required**. Clamping strategies belong to the tool surface ([1, 50]); ports do not do unbounded enumeration. */
  limit: number;
  /** Optional subset of states. The default is no filtering; an empty array means "does not match any status" (returns to an empty list). */
  statuses?: readonly DynamicWorkflowRunLifecycleStatus[];
}

/**
 * Lists and Details **Common Sections**. Tags, attribution annotations and timestamps must have the same origin field by field on both reading surfaces——
 * The same run displays different names or attributions in the list and details, which is the most difficult to catch by testing and the most direct damage to trust.
 * That kind of inconsistency. So here is a shared base interface, rather than two independently evolved field tables.
 */
export interface DynamicWorkflowRunSummary {
  runId: string;
  /**
   * Show labels. **Cooked**: The implementation side (run service) is derived in the order of name → first line of script → runId.
   * Displayed directly by the consumer. The reason why we don’t hand over the raw materials (name/scriptText) and let the tool layer do it by itself: that hidden chain
   * It is a heuristic when reading. If the two tools are combined once each, they will drift, and scriptText is the largest string on the port.
   * (The list surface should never have to move 50 scripts across the border just to get the first row).
   */
  label: string;
  /** Tag source: `"name"` = name given by the user; `"script"` = derived from the script when reading (including runId). */
  labelSource: "name" | "script";
  status: DynamicWorkflowRunLifecycleStatus;
  /** `status === "stopped"` is only present. */
  stopReason?: DynamicWorkflowRunStopReason;
  /** Which run this run was revised from (`dwf_run.resumed_from`); if it is not a revision, it will be absent. */
  resumedFrom?: string;
  /** Which revision this run was stopped and replaced (the settlement bag of `stopped(superseded)`); if it is not replaced, it is absent. */
  supersededBy?: string;
  /** Whether this session is the initiator of this run (the parent_session_id of the journal is hit, or in the session registry). */
  ownedByThisSession: boolean;
  /**
   * "This session cannot confirm that it is alive": journal is not final ∧ Not in this session ∧ Not in this session's registry. It may be a dead process
   * It may be a relic of the same process sibling session that is flying - so this is an annotation rather than a status rewrite, and it must not be read.
   * Collect corpses for others (the execution rights of orphan collection only belong to the organization time of owning session). Be present when it is true.
   */
  possiblyInterrupted?: boolean;
  /** journal's `time_created` / `time_updated` (epoch ms). */
  createdAt: number;
  updatedAt: number;
}

/** One item in the list: common cross-section + dosage. Deliberately light - no actors, no node counting, no product previews. */
export interface DynamicWorkflowRunListItem extends DynamicWorkflowRunSummary {
  /** Direct reading of `dwf_run.spent_tokens` (the only authority on run-level token usage). */
  spentTokens: number;
}

/**
 * Return of `listRuns`. Intentionally an object rather than a naked array: page-level fields (like {@link truncated}) are pure appends
 * Change, while the naked array can only change the shape as a whole.
 */
export interface DynamicWorkflowRunListResult {
  runs: DynamicWorkflowRunListItem[];
  /**
   * There are more runs for this project that are not included on this page. **Be present only when it is true**.
   *
   * The criterion is "take one more" (to realize the query and then fall back after pressing `limit + 1`), not `length === limit`: the latter is
   * A false positive occurs when the number of entries is exactly equal to the limit, and a false positive will cause the model to chase a page of non-existent history. The same convention for v4 gateways
   * (`hasMore`) has been used once on the event page.
   */
  truncated?: boolean;
}

/**
 * The progress and usage of run (observable surface, without any upper limit). `nodesObserved`
 * It is **the number of rows of dropped nodes** (the sum of three states), and never pretends to be the "total number of steps": there is no static total in dynamic workflows, but
 * `queued` only exists in the event phase and does not fall into the queue.
 */
export interface DynamicWorkflowRunUsage {
  spentTokens: number;
  nodesObserved: number;
  nodesRunning: number;
  nodesCompleted: number;
  nodesFailed: number;
}

/** An actor site instance. `persona` is not intentional: the entire system prompt is a naturally unbounded field on the port. */
export interface DynamicWorkflowRunActor {
  siteId: string;
  ordinal: number;
  name?: string;
}

/** A `log()` narrative. */
export interface DynamicWorkflowRunLogEntry {
  sequence: number;
  /** Bounded by port's string upper limit ({@link DYNAMIC_WORKFLOW_RUN_EVENT_PAYLOAD_LIMITS}). */
  message: string;
  /**
   * The time when this event was dropped into the journal (`dwf_event.time_created`). Serial number positioning, always answer "how long ago"——
   * The three sets of fields in the situation section all calculate age according to this ruler, and there is no reason to use another ruler for the narrative tail. **There is no old one in this column
   * There is no ** in the journal, so the reading side does not give the age, and there is no need to use `Date.now()` when reading.
   */
  at?: number;
}

/** Structural failure. `code` is a stable discriminant key - the model must be able to distinguish between "the process is dead" and "the script really failed". */
export interface DynamicWorkflowRunError {
  code: string;
  message: string;
  /** Only present when `code === "ProviderStop"` (JSON image of engine `ProviderStopDetails`). */
  providerStop?: DynamicWorkflowRunProviderStop;
}

/** Structured details for `ProviderStop` (mirror of engine `ProviderStopDetails`, port only hosts JSON shapes). */
export interface DynamicWorkflowRunProviderStop {
  kind: "auth" | "not_configured" | "model_unavailable" | "invalid_request" | "quota" | "other";
  reason: string;
  providerId?: string;
  providerLabel?: string;
  modelId?: string;
  providerCode?: string;
  subagent?: string;
  subagentName?: string;
  phase?: string;
  rawMessage?: string;
  resetAt?: number;
}

// The types of situation sections (stage/subagent/health) live in dynamic-workflow-run-roster.port.ts (ditto),
// Export here as it is to keep the import path of `@pixcode/contracts` unchanged.
export type * from "./dynamic-workflow-run-roster.port.js";

// The three types of retune (in-place changes to the concurrency upper bound of run) live in dynamic-workflow-run-retune.port.ts,
// Export the same as above.
export type * from "./dynamic-workflow-run-retune.port.js";
// The types of blanks (snapshot entries, fillHole requests/results) live in dynamic-workflow-run-hole.port.ts, the same split precedent.
export type * from "./dynamic-workflow-run-hole.port.js";

// The six types of workspace transcript live in dynamic-workflow-run-workspace.port.ts, and then export them as above.
export type * from "./dynamic-workflow-run-workspace.port.js";

/** Single run details: Unified cross-section + progress + state cross-section + product/failure forked by final state. */
export interface DynamicWorkflowRunDetail extends DynamicWorkflowRunSummary {
  usage: DynamicWorkflowRunUsage;
  /**
   * This run's own concurrency upper bound has the same semantics as {@link DynamicWorkflowRunSnapshot.maxConcurrency}: only if it is lower than the current
   * The ceiling is always present. Deliberately not {@link DynamicWorkflowRunSummary} - list rows should not be widened for a field that is rarely set.
   */
  maxConcurrency?: number;
  /**
   * The subagent model of this run has the same semantics as {@link DynamicWorkflowRunSnapshot.subagentModel}: only when setting
   * Be present. Same as `maxConcurrency` {@link DynamicWorkflowRunSummary} - list rows should not be one
   * Rarely set fields are widened.
   */
  subagentModel?: string;
  /** The model named by this run script has the same semantics as {@link DynamicWorkflowRunSnapshot.modelBindings}. */
  modelBindings?: Record<string, string>;
  /**
   * The script file of this run has the same semantics as {@link DynamicWorkflowRunSnapshot.scriptPath}: only when the file is written down
   * Be present. According to `GetWorkflowRun` it says the next step in `<amendable>` is "Edit this file in place".
   */
  scriptPath?: string;
  actors: DynamicWorkflowRunActor[];
  /** `log()` The tail of events, in chronological order (sequence ascending order). If there are no log events, the array will be empty. */
  logTail: DynamicWorkflowRunLogEntry[];
  /**
   * Phase table: the declared phases in the declaration sequence, followed by those that have been "entered but not declared"
   *
   * **The script does not declare a stage, and no one has been entered, so the entire field is absent** - there is no such thing as a stage in a run like that.
   * Posting an empty array reads like "the stage table is empty", which is another sentence.
   */
  phases?: DynamicWorkflowRunPhaseView[];
  /**
   * Subagent roster, in actor row order (=casting order). **Constant presence**, a run without an actor is empty
   * Array: Unlike `phases`, "how many subagents does this run have?" is always a question with an answer, and 0 is that answer.
   *
   * Deliberately not merged with parallel `actors`: `actors` is a constant list of identities (siteId / ordinal / name),
   * The consumer has pressed it to join; each item here is a snapshot when reading, and the same run will be different every second.
   */
  subagents: DynamicWorkflowRunSubagentView[];
  /** Run is still running as a whole (see {@link DynamicWorkflowRunHealth}). Always present. */
  health: DynamicWorkflowRunHealth;
  /**
   * The top-level return value of the script, **original** (not serialized). Only completed runs are present; `undefined` products
   * That is, the entire field is absent.
   *
   * Why not serialize here: model-oriented text projection already has the only implementation (core's
   * `serializeWorkflowArtifact`, which is shared by completion notifications and TaskOutput). Port do it again and it will appear
   * "The products of the same run look different in the notification and in this tool" - exactly the type of loss that sharing is meant to eliminate.
   * So the serialization stays in the core, and the port is only responsible for sending the original value to the boundary.
   */
  result?: unknown;
  /** errored is always present; stopped is only present for provider / interrupted. The code is exposed as it is, not folded. */
  error?: DynamicWorkflowRunError;
  /**
   * Upgrade questions currently parked on this run, waiting for answers from the master agent.
   *
   * Same source and same projection as {@link DynamicWorkflowRunSnapshot.pendingQuestions} (both read in-process upgrades
   * Parking table, all zero-hour fields are absent), but one reading surface is changed: snapshot service background task tracker, this field service
   * `GetWorkflowRun` - and the latter is the only discovery surface on the model side**. This link is not an optional icing on the cake: Upgrade Notice
   * There are two known discard paths (stale branch generation/shutdown), and query is the backbone of these two paths. The `unknown_question` copy of `resolveQuestion` also explicitly asks the model to come here to find the qid.
   * Without it, both promises point to a tool that returns nothing.
   */
  pendingQuestions?: readonly DynamicWorkflowRunPendingQuestion[];
  /**
   * The blank space of this run has the same origin and projection as {@link DynamicWorkflowRunSnapshot.holes} (zero whole fields are absent),
   * Just changed a reading surface: this field service `GetWorkflowRun` - the only discovery surface on the model side after the blank notification is lost.
   */
  holes?: readonly DynamicWorkflowRunHole[];
  /**
   * The user interface artifacts of this run (any status is attached; journal-backed, and {@link DynamicWorkflowRunSnapshot.artifacts}
   * homologous). `GetWorkflowRun` accordingly tells the model "These have been presented to the user as cards, just reference them by title."
   * Part time integral field is absent.
   */
  artifacts?: readonly DynamicWorkflowRunArtifact[];
}

/** Structured failure reason for {@link DynamicWorkflowRunPort.resume}. */
export type DynamicWorkflowRunResumeErrorReason =
  /** There is no such run in the journal. */
  | "not_found"
  /** run is not in the recoverable set (completed or errored; only stopped can be recovered). */
  | "not_resumable"
  /** run is stopped and replaced by an AmendWorkflow: the live one is the successor, and replaying it is equivalent to doing the same thing twice. */
  | "superseded"
  /** The run with the same runId is flying within this process. */
  | "already_running"
  /** The record is missing scriptText (the old run before dropping this field), and there is no rerunable script. */
  | "script_missing"
  /** The recorded scriptHash is inconsistent with the one recalculated according to scriptText (the record itself has been rewritten by an external force). */
  | "script_mismatch"
  /**
   * The recorded scriptText no longer passes type checking under the current facade (old run after facade refactoring). verbatim replay
   * It will only fail; the way out is to rewrite the script according to the current facade and then use AmendWorkflow. `message` carries bounded diagnostics.
   */
  | "compile_failed";

/**
 * The structured result of resume. If failure occurs, use reason instead of throw: the five reasons are all business branches that the caller can expect.
 * (Error codes instead of error texts are used for process judgment, house rule), and throw is only reserved for real wiring faults.
 */
export type DynamicWorkflowRunResumeResult =
  | { ok: true; runId: string; toolCallId?: string }
  | { ok: false; reason: DynamicWorkflowRunResumeErrorReason; message?: string };

/**
 * Run summary for {@link DynamicWorkflowRunPort.listRunsForSession}. Literal and journal
 * Same set as `dwf_run.status`, but **intentional restatement here**: the port only carries JSON shapes, the engine vocabulary once
 * In contracts, each layer holding a port will rely on engine internal types at compile time.
 */
export interface DynamicWorkflowRunSessionSummary {
  runId: string;
  /** The CreateWorkflow tool call id that initiated the run (the associated key of Tool Card → Details Page/Resume); the old run is absent. */
  toolCallId?: string;
  /**
   * Display label, derived when the server reads (`name` → first line of script → runId, see bootstrap
   * `resolveDynamicWorkflowRunLabel`). Optional for **skew security**: the old server does not send this key,
   * Just fall back to runId on the reading side - one less tag in the list is a degeneration, not an error.
   *
   * The same reason as `resumable` is concentrated on the server side: each of the two places tries to find out, and the same run is
   * Different names will be displayed in `/dwf list` and on the tool card.
   */
  label?: string;
  /**
   * Last updated time (epoch milliseconds, `dwf_run.time_updated` from journal). Optional:
   * The old server is absent and the time column is not displayed on the reading side. List sorting is still the responsibility of the storage layer (most recently updated first),
   * This field is for display only - do not use it for rearrangement on the reading side, otherwise it will drift with the tie-break on the server side.
   */
  updatedAt?: number;
  status: "completed" | "errored" | "pending" | "running" | "stopped";
  /** `status === "stopped"` is only present. */
  stopReason?: DynamicWorkflowRunStopReason;
  /** Which run this run was revised from; if it is not a revision, it is absent. */
  resumedFrom?: string;
  /** Which revision this run was stopped and replaced by; if not replaced, it will be absent. */
  supersededBy?: string;
  /** Structured failure encoding for errored / stopped(provider|interrupted) (`ProviderStop` / `Interrupted` ...). */
  failureCode?: string;
  failureMessage?: string;
  /**
   * Is it recoverable. **The server presses the same predicate of the resume gate to calculate the result**: If the UI presses status+failureCode on its own
   * Re-derivating, the two predicates will one day be inconsistent - the button is on but the command is rejected.
   */
  resumable: boolean;
}

/** Cold recovery complete Activity index; only contains identity, status and event water level, and does not carry scripts or results. */
export interface DynamicWorkflowActivityHistory {
  runs: Array<{ runId: string; status: string; sequence: number }>;
  childSessionIds: string[];
}
