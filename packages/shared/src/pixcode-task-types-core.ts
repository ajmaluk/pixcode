/* oxlint-disable eslint(max-lines) -- re-home product: task projection load-bearing types are migrated centrally, maintaining the single-file contract surface. */
// re-home the migration product (to pave the way for deletion of the old protocol tree).
// This file carries the star load-bearing type that is still consumed by the surviving stack in the old task projection: PixCodeTaskMeta / PixCodeProvider /
// PixCodeStreamEvent / TraceId/InputId/QueryId / PixCodePersistedMessage(Part) / PixCodeTaskSnapshot /
// PixCodePlanStep / PixCodePermissionRequest and its dependent closures (including realtime transport base types).
// pixcode-task-types.ts / task-realtime.ts still retains the old protocol compatibility and shares the core types in this file.

import type { PixCodeBackgroundTaskControlItem } from "./background-task-controls.js";
import type { ToolCallDisplay } from "./pixcode-protocol-v4/toolDisplay.js";
import type {
  PixCodeContextUsageBreakdownItem,
  PixCodeInteractionRequestOrigin,
  PixCodePermissionResponse,
  PixCodeSessionActiveTurnKind,
} from "./pixcode-protocol-legacy-types.js";
import type { ErrorAttribution } from "./pixcode-protocol-v4/snapshot.js";

/**
 * PixCode task/session projection shared type definition
 *
 * Type used across renderer, host process, and PixCode agent service.
 */

// ---- Observability ----

/** Full link tracking ID, used for logging and observing links. */
export type TraceId = string;
/** The ownership ID entered by the user each time is used for stop/queue/final state closing. */
export type InputId = string;
/** Semantic attribution ID of each real user query, used in model request headers and user question-level observations. */
export type QueryId = string;
// ---- PixCode Provider ----

/** Supported PixCode agent providers; currently only glm remains. */
export type PixCodeProvider = "glm";
export type PixCodeGlmAgentModelStateUpdateReason =
  | "session_initialized"
  | "model_changed"
  | "thought_level_changed";
export interface PixCodeGlmAgentModelStateOption {
  value: string;
  name: string;
}
export interface PixCodeGlmAgentModelStateUpdatePayload {
  version: 1;
  sessionId: string;
  reason: PixCodeGlmAgentModelStateUpdateReason;
  model: {
    currentValue: string;
  };
  thoughtLevel: {
    enabled: boolean;
    currentValue?: string;
    options: PixCodeGlmAgentModelStateOption[];
  };
  contextWindow: {
    tokens: number;
  };
}
/** External historical migration sources. Currently, only Claude Code is included, and other sources will continue to be expanded here in the future. */
export type PixCodeTaskMigrationSource = "claudeCode";
export type PixCodeTaskGoalStatus = "active" | "paused" | "budget_limited" | "complete";
export type PixCodeTaskTargetChangedAction =
  | "set"
  | "status_updated"
  | "cleared"
  | "usage_accounted"
  | "run_started"
  | "run_finished"
  | "summary_updated";
export type PixCodeTaskTargetChangedSource = "command" | "tool" | "runtime";
export interface PixCodeTaskGoal {
  sessionID: string;
  targetID: string;
  objective: string;
  summaryTitle: string | null;
  status: PixCodeTaskGoalStatus;
  tokenBudget: number | null;
  tokensUsed: number;
  timeUsedSeconds: number;
  activeInputId?: string | null;
  activeRunStartedAtMs?: number | null;
  activeRunLastSeenAtMs?: number | null;
  time: {
    created: number;
    updated: number;
  };
}
export interface PixCodeTaskGoalStats {
  /** Goal running cumulative seconds; from agent's session_target or historical turn projection. */
  timeUsedSeconds: number;
  /** Goal accumulates tokens; priority is given to using goal for accounting, and if necessary, the agent will turn the account according to history. */
  tokensUsed: number;
  /** The goal token budget explicitly set by the user; when empty, the UI can display the context window. */
  tokenBudget: number | null;
  /** The token is already used in the current session context window. */
  contextUsed: number;
  /** Current session context window capacity. */
  contextWindow: number;
  /** Number of goal related historical tool calls. */
  toolCallCount: number;
  /** The triggered goal verifier life cycle turns are not equivalent to ordinary runtime turns or the number of user continuations. */
  iterationCount: number;
}
export interface PixCodeGoalVerification {
  nextAction?: string | null;
  passed: boolean;
  reason: string;
}
export type PixCodeGoalVerificationTimelineStatus =
  | "started"
  | "completed"
  | "failed_closed"
  | "cancelled";
export interface PixCodeGoalVerificationTimelineMeta {
  version: 1;
  kind: "synthetic";
  type: "goal_verification";
  display: "separator";
  targetId: string;
  verificationId: string;
  status: PixCodeGoalVerificationTimelineStatus;
  verification?: PixCodeGoalVerification;
  goalIteration?: number;
  /** The verifier divider should be anchored to the assistant message that completes this round of output, rather than drifting in time. */
  anchorAssistantMessageId?: string;
  /** Helps restore boundary semantics for the same turn; old history may be missing. */
  anchorTurnId?: string;
  startedAt?: number;
  updatedAt: number;
}
export interface PixCodeTodoGroup {
  id: string;
  source: "goal_iteration" | "session";
  goalIteration?: number;
  targetId?: string;
  startedAt?: number;
  updatedAt?: number;
  todos: PixCodePlanStep[];
}
export interface PixCodeTaskGoalChangedPatch {
  action: PixCodeTaskTargetChangedAction;
  source: PixCodeTaskTargetChangedSource;
  target: PixCodeTaskGoal | null;
  previousTarget?: PixCodeTaskGoal | null;
}
// ----PixCode task mode ----

export type PixCodeTaskMode =
  | "default"
  | "yolo"
  | "guarded"
  | "plan"
  | "edit"
  | "acceptEdits"
  | "auto"
  | "dontAsk"
  | "bypassPermissions"
  | "autoEdit"
  | "build";

export type PixCodeOffPeakRunType = "init" | "resume";

/** Source attribution of a single automatic input wheel; two backend business identities are prohibited from coexisting. */
export type PixCodeBackgroundTurnAttribution =
  | { automationId: string; offPeakTaskId?: never; offPeakRunType?: never }
  | {
      offPeakTaskId: string;
      offPeakRunType?: PixCodeOffPeakRunType;
      automationId?: never;
    }
  | { automationId?: undefined; offPeakTaskId?: undefined; offPeakRunType?: never };
/** The runtime status of tasks under the current workspace */
export type PixCodeTaskRuntimeStatus =
  | "idle"
  | "creating"
  | "notReady"
  | "restoring"
  | "ready"
  | "streaming"
  | "completed"
  | "failed";
/** Persistent task status, recording the result of the last prompt */
export type PixCodeTaskPersistStatus = "running" | "completed" | "error";
export interface PixCodeTaskLastError {
  attribution?: ErrorAttribution;
  code?: string;
  message: string;
  traceId?: TraceId;
  taskId?: string;
}
/**
 * Attachment types supported by the current prompt.
 * Small image files go through the agent image block; local files/large images go through localPath first, allowing the agent to read according to its own threshold.
 */
export interface PixCodePromptImageAttachment {
  kind: "image";
  filename: string;
  mimeType: string;
  sizeBytes?: number;
  /** agent ImageContent already carries mimeType separately, so only pure base64 text is retained here. */
  dataBase64?: string;
  /** The real local path on the desktop; large pictures are no longer stuffed into the protocol text, and are processed by the agent side-by-side. */
  localPath?: string;
}
export interface PixCodePromptFileAttachment {
  kind: "file";
  filename: string;
  mimeType: string;
  sizeBytes: number;
  /** Attachment source; clipboard-text means that it is generated by pasting long text into disk, and the agent should only process it as a temporary file reference. */
  sourceKind?: "clipboard-text" | "topic-history";
  messageCount?: number;
  /** Compatibility fallback for legacy/pathless environments; new desktop GUI no longer sends base64 for normal files. */
  dataBase64?: string;
  /** Small text fallback when there is no local path; when there is localPath, the agent will read it by itself. */
  textContent?: string;
  localPath?: string;
}
export interface PixCodePromptAudioAttachment {
  kind: "audio";
  filename: string;
  mimeType: string;
  /** agent AudioContent already carries mimeType separately, so only pure base64 text is retained here. */
  dataBase64?: string;
  localPath?: string;
}
/** Video attachments: Web short videos use dataBase64, desktop side prefers localPath zero copy. */
export interface PixCodePromptVideoAttachment {
  kind: "video";
  filename: string;
  mimeType: string;
  sizeBytes?: number;
  /** Pure base64 text; mimeType is carried separately by field. */
  dataBase64?: string;
  /** The real local path on the desktop; the agent reads the path and performs size verification. */
  localPath?: string;
}
export interface PixCodePromptPdfAttachment {
  kind: "pdf";
  filename: string;
  mimeType: string;
  sizeBytes?: number;
  dataBase64?: string;
  localPath?: string;
}
export type PixCodePromptAttachment =
  | PixCodePromptImageAttachment
  | PixCodePromptAudioAttachment
  | PixCodePromptVideoAttachment
  | PixCodePromptPdfAttachment
  | PixCodePromptFileAttachment;
// ---- Task metadata ----

export type PixCodeTaskInteractionAutoResolution =
  | {
      state: "hiddenGrace" | "visibleCountdown";
      startedAt: number;
      visibleAt: number;
      deadlineAt: number;
    }
  | {
      state: "snoozed";
      startedAt: number;
      snoozedAt: number;
    };

export interface PixCodeTaskPendingInteraction {
  interactionId: string;
  kind: "permission" | "userInput";
  /** The lightweight tool identity issued by sessions-index; remains compatible when the old digest is missing. */
  toolName?: string;
  autoResolution?: PixCodeTaskInteractionAutoResolution;
}

export interface PixCodeTaskMeta {
  /** UI taskId is consistent with PixCode agent sessionId and is used for list selection, log correlation and session recovery. */
  taskId: string;
  /** session/task level observation traceId, not used to distinguish single user input */
  traceId: TraceId;
  /**Task title (user input or intercepted from the first message) */
  title: string;
  /**
   * Whether the user has manually overridden the task title.
   *
   * The running agent will still continue to push automatically generated titles; the UI needs to know that the current title is manually named.
   * This will prevent the manual title from being temporarily flushed when status/target/updatedAt is updated.
   */
  titleOverridden?: boolean;
  /** Associated workspace absolute path */
  workspacePath: string;
  /**
   * The stable identity of the remote workspace (authority + canonicalPath).
   *
   * When persisting only by workspacePath, "same path but different remote hosts" will be written to the same directory.
   * This causes task lists, snapshots, and logs to read from each other. WorkspaceIdentity is added here to participate in isolation.
   */
  workspaceIdentity?: string;
  /**
   * The managed worktree root directory where tasks run (tasks-index `worktree_root`, docs/git/worktree.md §6.6.1).
   * Appears only on worktree tasks; in this case `cwd` is located within the worktree, not the workspacePath (§2.1).
   */
  worktreeRoot?: string;
  /**
   * Task cwd(tasks-index `root_path`). Appears only if different from workspacePath (worktree task);
   * Interfaces that work with cwd (Git, diff, file tree, terminal, editor) must use it (§3.7).
   */
  cwd?: string;
  /** Used by Controller/renderer task list projection; does not participate in workspace identity or persistence key. */
  sourceServerId?: string;
  /** The user-readable name of the Source directory; the UI falls back to sourceServerId when missing. */
  serverDisplayName?: string;
  /** app-owned workspace classification; the default is project and does not participate in workspaceKey. */
  workspacePurpose?: import("./workspacePurpose.js").WorkspacePurpose;
  createdAt: number;
  updatedAt: number;
  mode: PixCodeTaskMode;
  model?: string;
  /**
   * Task-level reasoning strength.
   *
   * When switching effort within the active task, if you only write workspace settings.json,
   * Other tasks in the same workspace will be modified; if only the session is modified, the next round of prompts may be modified again.
   * workspace default pushback override. Here, task-local thoughtLevel is persisted separately and replayed to the session before sending.
   */
  thoughtLevel?: string;
  /**
   * The task's most recent confirmed epoch was aligned with the workspace's runtime baseline.
   *
   * In the past, we only relied on workspacePreferredModel to determine whether to overwrite the current task model.
   * "Model switching within tasks of the same supplier" will be mistaken for global convergence, causing other tasks to be modified in series.
   * The runtimeEpoch is recorded here to distinguish between "the task's own model is maintained" and "the runtime baseline needs to converge after it is indeed changed".
   */
  runtimeEpoch?: number;
  /** The agent provider used when creating this task, the default is "glm" (old data compatibility) */
  provider?: PixCodeProvider;
  /** Migration source; the normal new task is empty, used to identify Claude Code native historical import. */
  migrationSource?: PixCodeTaskMigrationSource;
  /**
   * cron identity tag: which automation this session belongs to.
   *
   * The cron identity must be defined on the shared PixCodeTaskMeta for the persistence layer, V4 UI and service contract
   * Use together to avoid fields that are persisted but cannot be accessed through type contracts.
   */
  cronAutomationId?: string;
  /**
   * Off-peak task identity tag: which off-peak task this session/phantom row belongs to.
   * It is a sibling tag with cronAutomationId (the cron tag is not reused when idle); row id = when created
   * The pre-assigned sessionId, the tag is constant from creation to running, is used for the moon icon and system grouping attribution.
   */
  offPeakTaskId?: string;
  /** The fork product retains the source taskId for the UI to do localization troubleshooting and subsequent tracing. */
  forkedFromTaskId?: string;
  /** Unread tasks record the last time they were marked/generated as unread, which is used to retain the blue dot status across restarts. */
  unreadAt?: number;
  /** Persistent task status, recording the result of the last prompt */
  status?: PixCodeTaskPersistStatus;
  /** The queue head blocking interaction summary provided by sessions-index is used for unopened background tasks to render sidebar status. */
  pendingInteraction?: PixCodeTaskPendingInteraction;
  /**
   * Demonstrable reason for the last failure.
   *
   * When the mobile phone remote control is disconnected, the real-time task_error may not be delivered; when restored, only meta.status=error can be seen.
   * But if the error text cannot be obtained, the user will think that the sending is not triggered. Here, the failure reason is persisted along with the task meta.
   */
  lastError?: PixCodeTaskLastError;
  /** Task-level historical repair status is used to avoid repeated execution of one-time migration logic when reading snapshots. */
  repairState?: PixCodeTaskRepairState;
  /** Task-level file change summary is only used for list/title display. The actual rollback is still based on fileChanges. */
  changeSummary?: PixCodeTaskChangeSummary;
  /** pixcode-cli /goal Session goal; null means explicitly cleared. */
  target?: PixCodeTaskGoal | null;
}
export interface PixCodeTaskRepairState {
  /** Claude's native log complements the repaired version of the history snapshot assistant text. */
  claudeNativeSnapshotAssistantContentVersion?: number;
  /** Fixed version of Codex native log completion history snapshot sub-agent tool block. */
  codexNativeSnapshotSubagentToolsVersion?: number;
}
export interface PixCodeTaskChangeSummary {
  /** Number of unique files involved in the entire task */
  fileCount: number;
  /** Number of new lines after aggregation by final file results */
  added: number;
  /** Number of deleted lines after aggregation by final file results */
  removed: number;
  /** Summary of documents involved in the task */
  files: PixCodeTaskChangedFileSummary[];
}
export interface PixCodeTaskChangedFileSummary {
  path: string;
  added: number;
  removed: number;
  /** The total number of times the file has been written within the same task */
  writeCount: number;
  /** In which round did the last write occur? The subsequent rollback button can be directly reused. */
  lastTurnIndex: number;
}
// ---- PixCode configuration and command types ----

/** UI projection of PixCode configOptions (extracted from session/new response) */
export interface PixCodeConfigOption {
  id: string;
  name: string;
  description?: string;
  /** mode | model | thought_level | custom */
  category?: string;
  type: "select" | "boolean";
  currentValue: string | boolean;
  /** option list when type === "select" */
  options?: PixCodeConfigSelectValue[];
}
export interface PixCodeConfigSelectValue {
  value: string;
  name: string;
  description?: string;
  /** Value source: native model list or session-side injection item (for UI deduplication and display control) */
  origin?: "native" | "injected";
  /** The supplier/group id to which the model option belongs, used for provider -> model group selection */
  modelProviderId?: string;
  /** The supplier/group display name to which the model option belongs */
  modelProviderName?: string;
  /** Missing indicates that the ability is unknown, and an empty array indicates that there is no optional reasoning gear. */
  modelThoughtLevels?: string[];
  /** The default reasoning gear declared in the model directory does not represent an explicit choice by the user. */
  modelDefaultThoughtLevel?: string;
}
export interface PixCodeSlashCommand {
  name: string;
  description: string;
  inputHint?: string;
  /** Command source; old protocols may be empty and clients should handle them for builtin compatibility. */
  source?: "builtin" | "custom";
}
export interface PixCodeTaskModeInfo {
  id: string;
  name: string;
  description?: string;
}
// ---- PixCode streaming event (Host → Renderer) ----

export type TaskStreamMirrorableEvent = (
  | PixCodeAgentMessageChunk
  | PixCodeAgentThoughtChunk
  | PixCodeToolCall
  | PixCodeToolCallUpdate
  | PixCodePlan
  | PixCodePermissionRequest
  | PixCodeTaskPermissionResponse
  | PixCodeElicitationRequest
  | PixCodeElicitationResponse
  | PixCodeTaskComplete
  | PixCodeTaskRunStarted
  | PixCodeTaskWarning
  | PixCodeTaskError
  | PixCodeConfigOptionUpdate
  | PixCodeAvailableCommandsUpdate
  | PixCodeModeUpdate
  | PixCodeSessionInfoUpdate
  | PixCodeGoalVerificationUpdate
  | PixCodeTaskTokenUsageDelta
  | PixCodeTaskNetworkDebugStatus
  | PixCodeUsageUpdate
  | PixCodeBackgroundTaskControlItemsUpdate
) & { inputId?: InputId };
export type PixCodeStreamEvent = (
  | TaskStreamMirrorableEvent
  | PixCodeGlmAgentModelStateUpdate
  | PixCodeGoalIterationStarted
  | PixCodeTurnSteerQueued
  | PixCodeTurnSteerStatus
  | TaskStreamMirrorBatch
  | PixCodeTaskSnapshotUpdated
) & { inputId?: InputId };
export type PixCodeTurnSteerSource = "plan_approval_feedback" | "workflow_refine_feedback";
export type PixCodeTurnSteerCommandKind = "sendText" | "sendGoalCommand" | "compact";
export interface PixCodeTurnSteerQueued {
  type: "turn_steer_queued";
  taskId: string;
  traceId: TraceId;
  inputId?: InputId;
  queryId?: QueryId;
  pendingInputId: string;
  messageId?: string;
  commandKind?: PixCodeTurnSteerCommandKind;
  source?: PixCodeTurnSteerSource;
  targetTurnId?: string;
  content: string;
  raw?: unknown;
}
export interface PixCodeTurnSteerStatus {
  type: "turn_steer_status";
  taskId: string;
  traceId: TraceId;
  inputId?: InputId;
  queryIds?: QueryId[];
  status: "drained" | "discarded" | "rejected";
  pendingInputIds?: string[];
  injectedMessageIds?: string[];
  targetTurnId?: string;
  reason?: string;
  raw?: unknown;
}
export interface PixCodeAgentMessageChunk {
  type: "agent_message_chunk";
  taskId: string;
  traceId: TraceId;
  inputId?: InputId;
  /** Superior toolCallId; null represents the main agent text. */
  parentToolUseId?: string | null;
  /** agent messageId; PixCode synthetic timeline message uses it for upsert. */
  messageId?: string;
  content: string;
  pixcodeTimeline?: PixCodeTimelineMeta;
}
export interface PixCodeAgentThoughtChunk {
  type: "agent_thought_chunk";
  taskId: string;
  traceId: TraceId;
  inputId?: InputId;
  /** Superior toolCallId; null means the main agent is thinking. */
  parentToolUseId?: string | null;
  content: string;
}
export type PixCodeTimelineStatus =
  | "started"
  | "retrying"
  | "skipped"
  | "completed"
  | "failed"
  | "interrupted";
export type PixCodeTimelineTrigger = "manual" | "auto" | "reactive" | "partial" | "session_memory";
export type PixCodeContextCompactionTimelinePhase =
  | "standalone_turn"
  | "pre_request"
  | "mid_turn"
  | "reactive";
export type PixCodeTimelineMeta =
  | PixCodeContextCompactionTimelineMeta
  | PixCodeGoalVerificationTimelineMeta
  | PixCodeSessionForkTimelineMeta;
export interface PixCodeContextCompactionTimelineMeta {
  version: 1;
  kind: "synthetic";
  type: "context_compaction";
  operationId: string;
  status: PixCodeTimelineStatus;
  trigger: PixCodeTimelineTrigger;
  display: "separator";
  /**
   * `/compact` will render optimistic bars locally first, and agent lifecycle events will arrive later.
   * Use inputId to merge the two to prevent the same compression from displaying "Compressing" and then appending an additional "Compressed".
   */
  inputId?: InputId;
  /** Retry after failure needs to retain the user's original input `/compact ...` instruction. */
  command?: string;
  replace?: boolean;
  reason?: string;
  boundaryId?: string;
  summaryMessageId?: string;
  preCompactTokenCount?: number;
  postCompactTokenCount?: number;
  truePostCompactTokenCount?: number;
  attempt?: number;
  maxAttempts?: number;
  /** The compact stage is used to distinguish the real compression boundaries such as mid_turn / pre_request, etc., to prevent the UI and e2e from having to guess based on the copy. */
  phase?: PixCodeContextCompactionTimelinePhase;
  startedAt?: number;
  endedAt?: number;
}
export interface PixCodeSessionForkTimelineMeta {
  version: 1;
  kind: "synthetic";
  type: "session_fork";
  display: "separator";
  parentSessionId: string;
  targetMessageId: string;
  /** Pure conversation fork does not have workspace checkpoint; UI jumps back to the parent message only depends on targetMessageId. */
  targetCheckpointId?: string;
  restoredFileCount?: number;
}
export interface PixCodeToolCall {
  type: "tool_call";
  taskId: string;
  traceId: TraceId;
  inputId?: InputId;
  toolId: string;
  /** Superior toolCallId; null indicates a tool call initiated directly by the main agent. */
  parentToolUseId?: string | null;
  input: unknown;
  /** PixCode fixed tool name; new field is used to separate tool identity and historical kind classification. */
  toolName?: string;
  /** Compatible with historical classification; current PixCode stream is usually equal to toolName. */
  kind: string;
  /** agent ToolCall.title, a human-readable title describing the current tool action */
  title: string;
  /** The original payload of agent ToolCall, which shall be used when debugging the protocol fields. */
  raw: unknown;
  pluginMetadata?: { pluginId: string; component: "mcp" };
  /** Skill resolved metadata; only used for telemetry attribution. */
  skillMetadata?: {
    name?: string;
    qualifiedName?: string;
    pluginId?: string;
    source?: "agents" | "pixcode" | "bundled" | "plugin" | "remote";
  };
}
export interface PixCodeToolCallUpdate {
  type: "tool_call_update";
  taskId: string;
  traceId: TraceId;
  inputId?: InputId;
  toolId: string;
  /** Superior toolCallId; null indicates a tool call initiated directly by the main agent. */
  parentToolUseId?: string | null;
  status: "pending" | "in_progress" | "completed" | "failed" | "denied" | "stopped";
  /**
   * agent ToolCallUpdate.title, optional; if the Agent does not update the title, this may be empty.
   */
  title?: string;
  /** PixCode fixed tool name; ToolCallResult may only have toolId, and the service layer will complete it from the pre-order call cache. */
  toolName?: string;
  /** Compatible with historical classification; current PixCode stream is usually equal to toolName. */
  kind?: string;
  input?: unknown;
  content?: unknown;
  error?: string;
  /** The error code of the tool final state (CLI ErrorPayload.code ?? type); only used for telemetry normalization and not displayed. */
  errorCode?: string;
  /** agent ToolCallUpdate original payload, this shall prevail when debugging protocol fields */
  raw: unknown;
  pluginMetadata?: { pluginId: string; component: "mcp" };
  /** Skill resolved metadata; only used for telemetry attribution. */
  skillMetadata?: {
    name?: string;
    qualifiedName?: string;
    pluginId?: string;
    source?: "agents" | "pixcode" | "bundled" | "plugin" | "remote";
  };
}
export interface PixCodePlan {
  type: "plan";
  taskId: string;
  traceId: TraceId;
  inputId?: InputId;
  steps: PixCodePlanStep[];
}
export interface PixCodePlanStep {
  id: string;
  title: string;
  status: "pending" | "in_progress" | "completed";
}
export interface PixCodePermissionRequest {
  type: "permission_request";
  taskId: string;
  traceId: TraceId;
  inputId?: InputId;
  requestId: string;
  description: string;
  kind: string;
  title?: string;
  options: PixCodePermissionOption[];
  /** V4 permission whether to allow user feedback when Deny. */
  freeText?: boolean;
  origin?: PixCodeInteractionRequestOrigin;
  /**
   * The confirmation preview reported by the tool reuses the display projection of the tool call row (the same bounded shape).
   * Default = plain text ask (legacy v3 links will strip this field explicitly).
   */
  display?: ToolCallDisplay;
  /** agent RequestPermissionRequest.toolCall original payload */
  raw: unknown;
}
export interface PixCodeTaskPermissionResponse {
  type: "permission_response";
  taskId: string;
  traceId: TraceId;
  inputId?: InputId;
  requestId: string;
  optionId: string;
  response: PixCodePermissionResponse;
}
export interface PixCodePermissionOption {
  optionId: string;
  kind: string;
  name: string;
  description?: string;
  response: PixCodePermissionResponse;
}
/** PixCode Elicitation request event, used for tools that require user interaction such as AskUserQuestion */
export interface PixCodeElicitationRequest {
  type: "elicitation_request";
  taskId: string;
  traceId: TraceId;
  inputId?: InputId;
  requestId: string;
  message: string;
  header?: string;
  options: PixCodeElicitationOption[];
  multiSelect?: boolean;
  /** The multi-question structure of AskUserQuestion; when present, the UI collects all answers at once in the form of tabs. */
  questions?: PixCodeElicitationQuestion[];
  /** remote controls the current question number of link synchronization, used to maintain AskUserQuestion progress across terminals. */
  currentQuestionIndex?: number;
  /** The draft answer for remote control link synchronization, the key is answer_0 / answer_1. */
  answerDrafts?: Record<string, string[]>;
  origin?: PixCodeInteractionRequestOrigin;
  /** ElicitationSchema original payload */
  schema?: unknown;
}
/** PixCode Elicitation single question */
export interface PixCodeElicitationQuestion {
  question: string;
  header: string;
  options: PixCodeElicitationOption[];
  multiSelect?: boolean;
}
/** PixCode Elicitation option */
export interface PixCodeElicitationOption {
  value: string;
  label: string;
  description?: string;
}
/** PixCode Elicitation response event */
export interface PixCodeElicitationResponse {
  type: "elicitation_response";
  taskId: string;
  traceId: TraceId;
  inputId?: InputId;
  requestId: string;
  action: "accept" | "decline" | "cancel";
  content?: Record<string, unknown>;
}
export interface PixCodeTaskComplete {
  type: "task_complete";
  taskId: string;
  traceId: TraceId;
  inputId?: InputId;
  stopReason: string;
  usage?: PixCodeUsage;
}
export interface PixCodeTaskRunStarted {
  inputOrigin?: "desktop" | "mobile";
  type: "task_run_started";
  taskId: string;
  traceId: TraceId;
  inputId?: InputId;
  turnId?: string;
  startedAt: number;
}
export interface PixCodeGoalIterationStarted {
  type: "goal_iteration_started";
  taskId: string;
  traceId: TraceId;
  inputId?: InputId;
  turnId?: string;
  targetId?: string;
  startedAt: number;
}
export interface PixCodeTaskError {
  type: "task_error";
  taskId: string;
  traceId: TraceId;
  inputId?: InputId;
  error: string;
  code?: string;
  detail?: string;
  attribution?: ErrorAttribution;
}
export interface PixCodeTaskWarning {
  type: "task_warning";
  taskId: string;
  traceId: TraceId;
  inputId?: InputId;
  warning: string;
  code?: string;
  detail?: string;
}
export interface PixCodeUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  /** The number of tokens consumed by reasoning/thinking; align agent `thoughtTokens`. */
  reasoningTokens?: number;
  /** The number of input tokens that hit the cache */
  cachedInputTokens?: number;
  /** The number of input tokens written to the cache */
  cachedWriteInputTokens?: number;
}
export interface PixCodeContextCacheUsage {
  /** The most recent main round input token number reported by Provider. */
  inputTokens: number;
  /** The latest number of main-round cache hit tokens reported by Provider. */
  cacheReadTokens: number;
  /** The number of tokens written to the main wheel cache last time reported by the Provider. */
  cacheWriteTokens: number;
  /** The cache hit rate of the most recent primary provider usage; null if unknown. */
  latestHitRate?: number | null;
  /** Participate in the cumulative average number of main round requests. */
  hitRateRequestCount?: number;
  /** The total amount of main round input tokens participating in the cumulative average. */
  totalInputTokens?: number;
  /** The total amount of main round cache read tokens participating in the cumulative average. */
  totalCacheReadTokens?: number;
  /** The total amount of main round cache write tokens participating in the cumulative average. */
  totalCacheWriteTokens?: number;
  /** The cumulative average cache hit rate of the main round returned to the app after Agent normalization; null when unknown. */
  hitRate: number | null;
}
/** The cumulative token increment of tasks pushed by Agent after each model request is completed. */
export interface PixCodeTaskTokenUsageDelta {
  type: "task_token_usage_delta";
  taskId: string;
  traceId: TraceId;
  inputId?: InputId;
  queryId?: QueryId;
  /** Stable deduplication key, usually from PixCode Protocol eventId. */
  eventKey: string;
  eventId?: string;
  querySource?: string;
  usage: PixCodeUsage;
}
export type PixCodeTaskNetworkDebugStatusType =
  | "model_request_started"
  | "model_request_completed"
  | "model_request_failed"
  | "model_retry_scheduled"
  | "model_stream_stalled";
/** Agent model network status debugging event; only carries meta information and desensitization header, and does not carry response body/data. */
export interface PixCodeTaskNetworkDebugStatus {
  type: "task_network_debug_status";
  taskId: string;
  traceId: TraceId;
  inputId?: InputId;
  queryId?: QueryId;
  eventKey: string;
  eventId?: string;
  statusType: PixCodeTaskNetworkDebugStatusType;
  requestId?: string;
  providerId?: string;
  modelId?: string;
  providerKind?: string;
  transport?: string;
  baseURL?: string;
  querySource?: string;
  attempt?: number;
  maxAttempts?: number;
  nextAttempt?: number;
  retryable?: boolean;
  statusCode?: number;
  durationMs?: number;
  delayMs?: number;
  idleMs?: number;
  timeoutMs?: number;
  reason?: string;
  message?: string;
  timestamp?: string;
  requestHeaders: Record<string, string>;
  responseHeaders: Record<string, string>;
  requestHeaderCount: number;
  responseHeaderCount: number;
}
// ---- Added new streaming event type ----

/** Agent proactively pushes configuration changes (such as rate limit downgrade model, mode linkage changes) */
export interface PixCodeConfigOptionUpdate {
  type: "config_option_update";
  taskId: string;
  traceId: TraceId;
  inputId?: InputId;
  configOptions: PixCodeConfigOption[];
}
/** Exclusive to pixcode-cli/GLM agent: Synchronize thinking level options and context windows after model changes. */
export interface PixCodeGlmAgentModelStateUpdate extends PixCodeGlmAgentModelStateUpdatePayload {
  type: "glm_agent_model_state_update";
  taskId: string;
  traceId: TraceId;
  inputId?: InputId;
}
/** Agent pushes the list of available slash commands */
export interface PixCodeAvailableCommandsUpdate {
  type: "available_commands_update";
  taskId: string;
  traceId: TraceId;
  inputId?: InputId;
  commands: PixCodeSlashCommand[];
}
/** Agent push mode changes (such as automatically switching from architect to code) */
export interface PixCodeModeUpdate {
  type: "mode_update";
  taskId: string;
  traceId: TraceId;
  inputId?: InputId;
  currentModeId: string;
  availableModes: PixCodeTaskModeInfo[];
}
/** Temporary state when Agent API encounters a retryable error; only used for memory UI, not written to task persistence.
 * attempt represents the "number of retries" currently underway, starting from 1, not the total number of attempts.
 */
export interface PixCodeApiRetryStatus {
  kind: "api_retry";
  attempt: number;
  maxRetries: number;
  retryDelayMs: number;
  errorStatus: number | null;
  error: string;
}
/** Agent pushes meta-information updates such as session titles */
export interface PixCodeSessionInfoUpdate {
  type: "session_info_update";
  taskId: string;
  traceId: TraceId;
  inputId?: InputId;
  title?: string | null;
  /**
   * Optional API retry status patch.
   *
   * `undefined` means that this session_info_update did not touch this field;
   * `null` means explicitly clearing the retry status;
   * The object indicates that the entry/update is being retried.
   */
  apiRetry?: PixCodeApiRetryStatus | null;
  /**
   * pixcode-cli projects /goal status patches via compatibility with session_info_update._meta.pixcode.target.
   * `undefined` means there is no target change this time; `target: null` means cleared.
   */
  target?: PixCodeTaskGoalChangedPatch;
}
export interface PixCodeGoalVerificationUpdate {
  type: "goal_verification_update";
  taskId: string;
  traceId: TraceId;
  inputId?: InputId;
  verification: PixCodeGoalVerification;
}
/** Agent pushes real-time context window usage */
export interface PixCodeUsageUpdate {
  type: "usage_update";
  taskId: string;
  traceId: TraceId;
  inputId?: InputId;
  /** Total context window size (number of tokens) */
  size: number;
  /** The number of tokens currently used */
  used: number;
  /** Accumulated expenses */
  cost?: { amount: number; currency: string } | null;
  /** Cache hit information exposed by current main provider usage. */
  cache?: PixCodeContextCacheUsage;
  /** The amount of contextual characters estimated by Agent by source is used for UI display ratio and is not used as a token ledger. */
  breakdown?: PixCodeContextUsageBreakdownItem[];
}
/** Background task control items reported by Agent runtime; only represent the current host memory state, and do not write to the session file. */
export interface PixCodeBackgroundTaskControlItemsUpdate {
  type: "background_bash_jobs_update";
  taskId: string;
  traceId: TraceId;
  inputId?: InputId;
  jobs: PixCodeBackgroundTaskControlItem[];
}
/** After the residual data is flushed, the UI is notified to re-draw the snapshot to ensure that late streaming data can be rendered. */
export interface PixCodeTaskSnapshotUpdated {
  type: "task_snapshot_updated";
  workspacePath: string;
  workspaceIdentity?: string;
  workspaceKey: string;
  taskId: string;
  traceId: TraceId;
  reason?: TaskRealtimeReason;
  eventId?: string;
  runId?: string;
  streamWatermark?: TaskStreamWatermark;
}
export type PixCodeTaskClientMode = "desktop-continuous" | "web-remote-replayable";
export type PixCodeTaskRuntimeCommandStatus = "accepted" | "running" | "failed";
export interface PixCodeTaskRuntimeCommandBase {
  commandId: string;
  taskId: string;
  traceId: TraceId;
  queryId?: QueryId;
  workspacePath: string;
  workspaceIdentity?: string;
  workspaceKey: string;
  status: PixCodeTaskRuntimeCommandStatus;
  createdAt: number;
  updatedAt: number;
  clientId?: string;
  clientLabel?: string;
  error?: string;
}
export interface PixCodeTaskSendPromptCommand extends PixCodeTaskRuntimeCommandBase {
  type: "send_prompt";
  content: string;
  attachments?: PixCodePromptAttachment[];
  /** The host command dispatched by the scheduled task must retain the automation context to avoid re-exposing CronCreate after the queue is drained. */
  automationId?: string;
}
export type PixCodeTaskRuntimeCommand = PixCodeTaskSendPromptCommand;
export interface TaskStreamMirrorBatch {
  type: "task_stream_mirror_batch";
  workspacePath: string;
  workspaceIdentity?: string;
  workspaceKey: string;
  taskId: string;
  traceId: TraceId;
  runId: string;
  ownerClientId?: string;
  ownerDeviceLabel?: string;
  batchSeq: number;
  fromSeq: number;
  toSeq: number;
  ops: TaskStreamMirrorOp[];
  terminal: boolean;
}
// ---- Persistence format ----

export interface PixCodeSessionFile {
  meta: PixCodeTaskMeta;
  messages: PixCodePersistedMessage[];
  /** File change records, stored by round */
  fileChanges?: PixCodePersistedFileChange[];
  /** Git checkpoint meta-information, stored in rounds, only used for undoing orchestration */
  turnCheckpoints?: PixCodePersistedTurnCheckpoint[];
}
export interface PixCodeSessionRuntimeSnapshot {
  pendingPermissions?: PixCodePermissionRequest[];
  pendingElicitations?: PixCodeElicitationRequest[];
  /** The active turn type of the current session; used in the UI to distinguish between normal streaming and compact maintenance states. */
  activeTurnKind?: PixCodeSessionActiveTurnKind;
  /** Agent API network retry is a running prompt, which is only restored with the snapshot and does not write session JSON. */
  apiRetry?: PixCodeApiRetryStatus | null;
  /** Context window usage in PixCode Protocol projection, used to restore the lower right corner context meter of the old task UI. */
  contextUsage?: {
    used: number;
    size: number;
    cost?: { amount: number; currency: string } | null;
    cache?: PixCodeContextCacheUsage;
    breakdown?: PixCodeContextUsageBreakdownItem[];
  };
  streamWatermark?: TaskStreamWatermark;
  pendingCommands?: PixCodeTaskRuntimeCommand[];
  /**
   * Recovery state mapped from the agent session store's persistent todo.
   * The UI only consumes it to restore the todo panel and does not write the field back to the old session JSON.
   */
  plan?: PixCodePlanStep[] | null;
  /**
   * Runtime projection of target summary; temporarily calculated from agent DB / message tool parts, not written to task-index.
   */
  goalStats?: PixCodeTaskGoalStats | null;
  goalVerifications?: PixCodeGoalVerification[] | null;
  goalVerificationTimeline?: PixCodeGoalVerificationTimelineMeta[] | null;
  /**
   * Grouped todos projected by session history TodoWrite; used for recovery display, not as authoritative storage of todos.
   */
  todoGroups?: PixCodeTodoGroup[] | null;
  /** Compatible field: carries host/runtime running background task control, which can be restored with snapshot, but is not persisted to session JSON. */
  backgroundBashJobs?: PixCodeBackgroundTaskControlItem[];
}
export interface PixCodeTaskSnapshotHistory {
  /** Whether the response history window has clipped earlier messages; only returned by getTaskSnapshot, not written to session JSON. */
  truncatedBefore: boolean;
  /** The total number of visible messages before cropping, used by the UI to determine whether earlier history can be replenished. */
  totalMessages: number;
}
export type PixCodeTaskSnapshot = PixCodeSessionFile & {
  /** Non-persistent running state, only assembled and returned by getTaskSnapshot, writing session JSON is prohibited. */
  runtime?: PixCodeSessionRuntimeSnapshot;
  /** Non-persistent historical window metadata, which only describes whether this snapshot response is a tail window. */
  history?: PixCodeTaskSnapshotHistory;
  /** List of visible commands returned by Agent/app communication; used to restore the `/` panel, does not write session JSON. */
  slashCommands?: PixCodeSlashCommand[];
  /** UI configuration projected from session settings; only returned with snapshot, not written to session JSON. */
  configOptions?: PixCodeConfigOption[];
};
export type PixCodeTurnFileState = "applied" | "reverted";
/** Persistent round file changes */
export interface PixCodePersistedFileChange {
  turnIndex: number;
  snapshots: PixCodePersistedFileSnapshot[];
  /** Whether the current round of file changes is still applied to the workspace */
  fileState?: PixCodeTurnFileState;
}
/** Persistent round file checkpoint meta information */
export interface PixCodePersistedTurnCheckpoint {
  turnIndex: number;
  /** File status checkpoint before the start of this round */
  baseFileCheckpointId: string;
  /** The file status checkpoint after the end of the round; it is allowed to be empty when it is not completed. */
  resultFileCheckpointId?: string;
}
/** Persistent file snapshots */
export interface PixCodePersistedFileSnapshot {
  path: string;
  beforeContent: string | null;
  afterContent: string;
  writeCount: number;
  /** Only used for responsive snapshots: indicates that the file snapshot text has been cropped by the first screen budget, and you can press ref to pull the complete content. */
  contentRefs?: PixCodeTaskSnapshotFileContentRef[];
}
/** The parts element of the persistent message records the interleaved order of content / thought / tool-call.
 *  Use it to restore the parts array on the UI side when restoring history to prevent all text from being piled on top and tool calls being queued at the bottom. */
export type PixCodePersistedMessagePart =
  | { type: "content"; content: string }
  | { type: "thought"; content: string }
  | { type: "tool-call"; toolIndex: number };
export type PixCodeAssistantMessageFeedback = "like" | "dislike";
export type PixCodeAssistantCheckpointState = "partial";
export type PixCodeAssistantCheckpointReason = "tool_completed" | "part_boundary" | "periodic";
export interface PixCodePersistedMessage {
  /** The original messageId on the protocol side; used to keep the real-time message and the timeline divider after snapshot recovery with the same identity. */
  id?: string;
  /** Project the original messageId set retained after merging the assistant, so that the timeline anchor can still hit the merged sub-message. */
  mergedMessageIds?: string[];
  role: "user" | "assistant";
  content: string;
  timestamp: number;
  /** The legacy goal belonging to the assistant displays iteration; it is only used for the status line of the UI history area and does not participate in the verifier round determination. */
  goalIteration?: number;
  /** The model to which the message belongs when sending the message; when the old historical data is missing, the reading side falls back to task.meta.model. */
  model?: string;
  /** A snapshot of the number of plain text characters; when estimating the token, it is uniformly converted by a constant divisor, and can be recalculated when the caliber is changed later. */
  characterCount?: number;
  /** The final time consumption of the assistant history area; it will only be placed after the end of the current round to avoid time distortion caused by timestamp inversion when the history is restored. */
  durationMs?: number;
  /** Whether the assistant ends with the user's active stop or abnormal interruption; used to suppress the promotion of the latest reply area. */
  interrupted?: boolean;
  /** Local feedback from the user to the assistant's reply; only used for PixCode display/statistics, without injecting the Agent context. */
  feedback?: PixCodeAssistantMessageFeedback;
  attachments?: PixCodePromptAttachment[];
  tools?: PixCodePersistedToolCall[];
  thought?: string;
  /** The interleaved order of each part of the message is used to maintain the original arrangement of content and tool-call during history recovery */
  parts?: PixCodePersistedMessagePart[];
  /** Assistant running snapshot; used to restore to the latest parts boundary after crash/restart, does not mean the natural completion of this round. */
  checkpointState?: PixCodeAssistantCheckpointState;
  checkpointReason?: PixCodeAssistantCheckpointReason;
  checkpointUpdatedAt?: number;
  /** The conversation turn to which this message belongs, used to associate per-turn file change summaries and rollbacks */
  turnIndex?: number;
  /** Only used for responsive snapshots: indicates that the large field has been cropped by the first screen budget, and you can press ref to pull the complete text. */
  bodyRefs?: PixCodeTaskSnapshotBodyRef[];
  /** Only used for responsive snapshots: the slicing information when tools are cut according to the number of items, which can be used to add more tool calls. */
  toolSlice?: PixCodeTaskSnapshotToolSlice;
  /** Synthetic divider metadata (context_compaction / session_fork), restored with snapshot for UI rendering divider bar. */
  syntheticTimeline?: PixCodeTimelineMeta;
}
export type PixCodeTaskSnapshotBodyField = "content" | "thought";
export interface PixCodeTaskSnapshotBodyRef {
  field: PixCodeTaskSnapshotBodyField;
  refId: string;
  hash: string;
  fullBytes: number;
  previewBytes: number;
}
export type PixCodeTaskSnapshotToolField = "input" | "output" | "raw";
export type PixCodeTaskSnapshotFileContentField = "beforeContent" | "afterContent";
export interface PixCodeTaskSnapshotToolFieldRef {
  field: PixCodeTaskSnapshotToolField;
  refId: string;
  hash: string;
  fullBytes: number;
  previewBytes: number;
}
export interface PixCodeTaskSnapshotFileContentRef {
  field: PixCodeTaskSnapshotFileContentField;
  refId: string;
  hash: string;
  fullBytes: number;
  previewBytes: number;
}
export interface PixCodeTaskSnapshotToolSlice {
  persistedMessageIndex: number;
  totalTools: number;
  startToolIndex: number;
  endToolIndexExclusive: number;
}
export interface PixCodePersistedToolCall {
  /** PixCode fixed tool name; the title may have fallen here in old snapshots, and the reading side needs to be compatible. */
  toolName?: string;
  title?: string;
  kind?: string;
  status?: "completed" | "failed" | "denied" | "stopped";
  input: unknown;
  output?: unknown;
  error?: string;
  raw?: unknown;
  /** Only used for responsive snapshots: indicates that the tool's large field has been cropped by the first screen budget, and you can press ref to pull the complete content. */
  snapshotRefs?: PixCodeTaskSnapshotToolFieldRef[];
}
export type TaskRealtimeReason =
  | "task_created"
  | "user_message_saved"
  | "assistant_message_saved"
  | "task_status_changed"
  | "task_meta_changed"
  // In the past, pure configuration changes such as model changes were mixed in task_meta_changed and broadcast, and the UI could not distinguish them.
  // "Attribution-related meta changes (rename/unread)" and "Configuration changes not related to list ownership",
  // This causes global membership re-pull + entire table refresh to be triggered every time the model is switched. A single reason allows the policy layer to downgrade accurately.
  | "task_model_changed"
  // Title update (the first message is written as title / the title is automatically generated after closing) is also independent of attribution and is high-frequency.
  // Mixed in task_meta_changed will trigger a global membership re-pull for each send/receive.
  | "task_title_changed"
  | "task_pinned"
  | "task_unpinned"
  | "task_archived"
  | "task_unarchived"
  | "task_deleted"
  | "stream_mirror_gap"
  | "stream_mirror_owner_lost";
export interface TaskStreamMirrorUserMessageOp {
  kind: "user_message";
  messageId: string;
  content: string;
  attachments?: PixCodePromptAttachment[];
  timestamp: number;
}
export interface TaskStreamMirrorStreamEventOp {
  kind: "stream_event";
  event: TaskStreamMirrorableEvent;
}
export type TaskStreamMirrorOp =
  | (TaskStreamMirrorUserMessageOp & { seq: number })
  | (TaskStreamMirrorStreamEventOp & { seq: number });
export interface TaskStreamWatermark {
  runId: string;
  opSeq: number;
}
