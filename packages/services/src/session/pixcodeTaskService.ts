import type {
  V4SessionDeletionPreview,
  V4SessionDeletionPreviewBatchResult,
  V4SessionDeletionResult,
} from "@pixcode/shared/pixcode-protocol-v4";
/* eslint-disable max-lines -- The PixCode task wrapper service interface centrally hosts the app/runtime API, and dismantling it will make the replacement phase more difficult to track. */
import type { Event } from "@pixcode/rpc";
import { ServiceChannels } from "@pixcode/shared";
import type { CommandAck, CommandPayloadMap } from "@pixcode/shared/pixcode-protocol-v4";
import { createServiceDescriptor } from "#src/descriptors.js";
import type {
  PixCodeImportSessionsResult,
  PixCodeImportableSessionCandidate,
  PixCodeSessionCompactResult,
  PixCodeSessionGoalAction,
  PixCodeSessionGoalResult,
  PixCodeCodexConnectivityCheckResult,
  PixCodeSwitchAgentResult,
  PixCodeSyncTaskSessionBindingResult,
  PixCodeTaskCreateResult,
  PixCodeTaskMeta,
  PixCodeStreamEvent,
  PixCodeTaskMode,
  PixCodeConfigOption,
  PixCodeError,
  PixCodeAssistantMessageFeedback,
  PixCodePromptAttachment,
  PixCodeProvider,
  PixCodeWorkspaceEvent,
  TraceId,
  PixCodeSessionFile,
  PixCodeAgentMcpServer,
  PixCodeTaskSnapshot,
  PixCodeTaskSnapshotBody,
  PixCodeTaskSnapshotToolCallsSlice,
  PixCodeTaskSnapshotRefContent,
  PixCodeEnqueueTaskCommandResult,
  PixCodeCancelTaskCommandResult,
  PixCodeTaskClientMode,
  PixCodeTaskTokenUsageResult,
  PixCodePermissionResponse,
  ModelSelection,
  PixCodeBackgroundTurnAttribution,
  PixCodeAutomationBotDeliveryTarget,
} from "@pixcode/shared";
import type {
  SessionMessageDeliveryResult,
  SessionMessageSendRequested,
} from "#src/session/sessionMailbox.js";
import type {
  PixCodeTaskListQuery,
  PixCodeTaskListResult,
  PixCodeTaskListSortBy,
  PixCodeTaskListWorkspaceScope,
  PixCodeWorkspaceEventSubscriptionParams,
} from "#src/session/pixcodeTaskListTypes.js";

export interface PixCodeTaskSnapshotWithEtagResult {
  snapshot: PixCodeTaskSnapshot | null;
  etag?: string;
  notModified?: boolean;
}

/** A fixed set of archive deletions in the same workspace; each target after deduplication belongs to exactly one result. */
export interface PixCodeArchivedTaskDeletionResult {
  deletedTaskIds: string[];
  skippedTaskIds: string[];
  failedTaskIds: string[];
}

/** Message content fragment (text / tool call / tool result / other primitive structure) that appears in a model request. */
export type PixCodeModelTrajectoryContentPart =
  | { kind: "text"; text: string }
  | { kind: "reasoning"; text: string }
  | { kind: "tool-call"; toolCallId?: string; toolName: string; input?: unknown }
  | { kind: "tool-result"; toolCallId?: string; toolName?: string; output?: unknown }
  | { kind: "image"; mediaType?: string }
  | { kind: "unknown"; raw: unknown };

/** Single conversation message (system/user/assistant/tool). */
export interface PixCodeModelTrajectoryMessage {
  role: string;
  parts: PixCodeModelTrajectoryContentPart[];
}

/** The normalized token usage in model_io records. */
export interface PixCodeModelTrajectoryUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  cacheReadTokens?: number;
  reasoningTokens?: number;
}

export type PixCodeModelTrajectoryCallSourceKind =
  | "main"
  | "sidecar"
  | "subagent"
  | "compact"
  | "unknown";

export interface PixCodeModelTrajectoryCallSource {
  kind: PixCodeModelTrajectoryCallSourceKind;
  querySource?: string;
}

/**
 * One model call (one model_io record). A trace consists of multiple calls in chronological order.
 * request.messages is the complete context sent to the model for this request (increasing with the round),
 * response is the new content produced by this call to the model.
 */
export interface PixCodeModelTrajectoryRecord {
  requestId: string;
  attempt: number;
  startedAt: string;
  completedAt?: string;
  durationMs?: number;
  turnId?: string;
  traceId?: string;
  callSource?: PixCodeModelTrajectoryCallSource;
  model: {
    modelId?: string;
    providerId?: string;
    role?: string;
    source?: string;
  };
  request: {
    messages: PixCodeModelTrajectoryMessage[];
    toolNames: string[];
  };
  response?: {
    finishReason?: string;
    text?: string;
    reasoningText?: string;
    toolCalls: PixCodeModelTrajectoryContentPart[];
    usage?: PixCodeModelTrajectoryUsage;
    responseId?: string;
    modelId?: string;
  };
  error?: {
    name: string;
    message: string;
    stack?: string;
  };
}

/** The complete model call trace of a task/session. */
export interface PixCodeModelTrajectory {
  taskId: string;
  /** Whether the runtime supports reading model-io tracks (only PixCode Agent writes model-io). */
  available: boolean;
  records: PixCodeModelTrajectoryRecord[];
  /** Absolute path of the hit source file for easy troubleshooting. */
  sourceFiles: string[];
  /** Whether to truncate because the upper limit is exceeded (only the most recent N items are retained). */
  truncated: boolean;
}

export type {
  PixCodeTaskListKind,
  PixCodeTaskListQuery,
  PixCodeTaskListResult,
  PixCodeTaskListSortBy,
  PixCodeTaskListWorkspaceScope,
  PixCodeWorkspaceEventSubscriptionParams,
} from "#src/session/pixcodeTaskListTypes.js";

/** A task inputs the final result of the round for background dispatch (scheduled task) to write back the running result. */
export interface PixCodeTaskTerminalOutcome {
  taskId: string;
  /** The corresponding input round id (= traceId/inputId of sendPrompt) is used to accurately match a certain dispatch. */
  inputId?: string;
  outcome: "succeeded" | "failed" | "stopped";
  /** Error message on failure. */
  error?: string;
}

/** An input round has truly closed, and the session can safely accept the next input. */
export interface PixCodeTaskReadyOutcome {
  taskId: string;
  reason: "prompt_completed" | "prompt_failed";
}

/**
 * IPixCodeTaskService — PixCode task wrapper API service interface
 *
 * The UI and remote controller access the task wrapper state through this layer; the core session state is represented by
 * PixCode Agent server is maintained, new functions should be given priority through IPixCodeSessionService.
 */
export interface IPixCodeTaskService {
  // ---- life cycle ----

  /** Check if agent runtime is available */
  initialize(params: { workspacePath: string }): Promise<{ available: boolean; version?: string }>;

  /** Release idle workspace sessions that are only used for warm-up to avoid continuing to idle after switching tabs */
  releaseWorkspacePreparation(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    provider?: PixCodeProvider;
  }): Promise<void>;

  /** Network check before Codex draft state is warmed up to warn in advance that chatgpt.com is unreachable */
  checkCodexConnectivity(): Promise<PixCodeCodexConnectivityCheckResult>;

  // ---- Task/Session Management ----

  /** Create PixCode session and synchronize task index. */
  createTask(params: {
    projectId?: string | null;
    additionalDirectories?: string[];
    workspacePath: string;
    workspaceIdentity?: string;
    provider?: PixCodeProvider;
    mode?: PixCodeTaskMode;
    /** Formal model selection; after the product submission boundary is fixed, it will no longer be split into model/thoughtLevel. */
    modelSelection?: ModelSelection;
    /** @deprecated Read only for old call boundaries that have not yet been migrated. */
    model?: string;
    /** @deprecated Read only for old call boundaries that have not yet been migrated. */
    thoughtLevel?: string;
    forkedFromTaskId?: string;
    mcpServers?: PixCodeAgentMcpServer[];
    /** When dispatching a scheduled task, mark the automation it belongs to, drop the cron_automation_id of tasks-index and put it into the cron group. */
    automationId?: string;
    /** When dispatching idle tasks, mark the off-peak task to which it belongs, and drop the off_peak_task_id of tasks-index. */
    offPeakTaskId?: string;
    /**
     * Interfaceless dispatch will first create an empty session and then immediately send the first V4 input. Use deferred at this time,
     * Let the input admission uniformly persist the session master record before writing the session_input foreign key ledger.
     */
    deferPersistenceUntilFirstPrompt?: boolean;
    /** Bot/host uses v4 native createSession to create a draft, then configure and send it. */
    v4Create?: boolean;
    permissionScope?: "session";
  }): Promise<PixCodeTaskCreateResult>;

  readBotTopicSummaries?(params: {
    taskId: string;
    workspacePath: string;
    workspaceIdentity?: string;
    remoteSessionId?: string;
  }): Promise<Array<{ checkpoint: string; text: string }>>;

  invalidateBotTopicInputs?(params: {
    taskId: string;
    workspacePath: string;
    workspaceIdentity?: string;
    remoteSessionId?: string;
  }): Promise<void>;
  readBotTopicExecution?(params: {
    taskId: string;
    workspacePath: string;
    workspaceIdentity?: string;
    remoteSessionId?: string;
  }): Promise<{ executionId: string; sourceCommandId?: string } | undefined>;
  stopBotTopicExecution?(params: {
    taskId: string;
    workspacePath: string;
    workspaceIdentity?: string;
    remoteSessionId?: string;
    executionId: string;
  }): Promise<void>;

  /** Read the blocking reason for group task switching from the CLI authoritative snapshot; returns null when idle. */
  getBotGroupTaskBlockReason?(params: {
    taskId: string;
    remoteSessionId?: string;
    workspacePath: string;
    workspaceIdentity?: string;
  }): Promise<"running" | "queued" | "interaction" | null>;
  cancelBotGroupInput?(params: {
    workspacePath?: string;
    workspaceIdentity?: string;
    taskId: string;
    remoteSessionId?: string;
    commandId: string;
    sourceCommandId: string;
    actorId: string;
    ownerId: string;
    botId: string;
    chatId: string;
  }): Promise<import("@pixcode/shared/pixcode-protocol-v4").CommandAck>;
  submitBotGroupInput?(params: {
    workspacePath?: string;
    workspaceIdentity?: string;
    taskId: string;
    remoteSessionId?: string;
    commandId: string;
    content: string;
    conversationQuotes?: import("@pixcode/shared").ConversationSelectionText[];
    attachments?: PixCodePromptAttachment[];
    source: import("@pixcode/shared").BotGroupInputSource;
  }): Promise<import("@pixcode/shared/pixcode-protocol-v4").CommandAck>;

  /**
   * Send prompt to specified task.
   * The v4 text path returns sendText ACK (including duplicate); the old attachment path and the old remote version do not return ACK.
   */
  sendPrompt(
    params: {
      taskId: string;
      remoteSessionId?: string;
      traceId: TraceId;
      queryId?: string;
      messageId?: string;
      content: string;
      attachments?: PixCodePromptAttachment[];
      clientId?: string;
      clientLabel?: string;
      clientMode?: PixCodeTaskClientMode;
      /** The current turn additional hidden tools; merged with the tool isolation rules that come with session/automation. */
      toolDenylist?: string[];
      /** Stable pushback address of Bot source turn; injected by BotsService, the model is uncontrollable. */
      botDeliveryTarget?: PixCodeAutomationBotDeliveryTarget;
      /** Standard model selection; idle tasks also create models through Registry / ModelFactory. */
      modelSelection?: CommandPayloadMap["sendText"]["modelSelection"];
      modelSelectionBasis?: CommandPayloadMap["sendText"]["modelSelectionBasis"];
      /** Single execution constraint and dynamic authentication; only idle start-now accepts, and does not enter the ordinary queue. */
      modelExecution?: CommandPayloadMap["sendText"]["modelExecution"];
    } & PixCodeBackgroundTurnAttribution,
  ): Promise<CommandAck | void>;

  deliverSessionMessage(
    request: SessionMessageSendRequested,
  ): Promise<SessionMessageDeliveryResult>;

  sendSessionMessageDeliveryResult(result: SessionMessageDeliveryResult): Promise<void>;

  /** Submit the task runtime command to the host; when returned, it means that the owner host has received it. */
  enqueueTaskCommand(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    taskId: string;
    commandId: string;
    traceId: TraceId;
    queryId?: string;
    type: "send_prompt";
    content: string;
    attachments?: PixCodePromptAttachment[];
    clientId?: string;
    clientLabel?: string;
    /** The automation context must also be retained when the scheduled task is dispatched through the host command queue for delayed execution. */
    automationId?: string;
    ownerRunId?: TraceId;
  }): Promise<PixCodeEnqueueTaskCommandResult>;

  promoteTaskCommand(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    taskId: string;
    commandId: string;
    ownerRunId: TraceId;
    clientMode: PixCodeTaskClientMode;
  }): Promise<PixCodeEnqueueTaskCommandResult>;

  cancelTaskCommand(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    taskId: string;
    commandId: string;
    ownerRunId?: TraceId;
    clientMode: PixCodeTaskClientMode;
  }): Promise<PixCodeCancelTaskCommandResult>;

  /** Stop the current build */
  stopGeneration(params: {
    taskId: string;
    workspacePath?: string;
    workspaceIdentity?: string;
    runId?: TraceId;
    /** Execution identities observed in CLI activeWorks to prevent late stop accidental killing of new rounds. */
    expectedForegroundExecutionId?: string;
  }): Promise<void>;

  /** Execute the agent's built-in /compact command; mobile replayables are still routed through the shared host. */
  compactSession(params: {
    taskId: string;
    workspacePath?: string;
    workspaceIdentity?: string;
    inputId?: string;
    instructions?: string;
    expectedRevision?: number;
  }): Promise<PixCodeSessionCompactResult>;

  /** Execute the agent's built-in /goal command; do not send /goal as a normal text prompt. */
  goalSession(params: {
    taskId: string;
    workspacePath?: string;
    workspaceIdentity?: string;
    inputId?: string;
    action: PixCodeSessionGoalAction;
    objective?: string;
    expectedRevision?: number;
  }): Promise<PixCodeSessionGoalResult>;

  /** Respond to permission requests */
  respondPermission(params: {
    taskId: string;
    workspacePath?: string;
    workspaceIdentity?: string;
    runId?: TraceId;
    requestId: string;
    optionId: string;
    response: PixCodePermissionResponse;
  }): Promise<boolean>;

  /** Respond to user Q&A requests (Elicitation) */
  respondElicitation(params: {
    taskId: string;
    workspacePath?: string;
    workspaceIdentity?: string;
    runId?: TraceId;
    requestId: string;
    action: "accept" | "decline" | "cancel";
    content?: Record<string, unknown>;
    clientMode?: PixCodeTaskClientMode;
  }): Promise<boolean>;

  /** Restore existing tasks (reuse the workspace-level agent process, create it if there is none, and then execute session/load) */
  resumeTask(params: {
    taskId: string;
    workspacePath: string;
    workspaceIdentity?: string;
    additionalDirectories?: string[];
    mode?: PixCodeTaskMode;
    model?: string;
    thoughtLevel?: string;
    /** Restore the existing targetTaskId when dispatching scheduled tasks, and continue to use the automation tool surface isolation. */
    automationId?: string;
    /** Supplement the off-peak mark when resuming the pre-session during idle time (the new session has been stamped in createTask). */
    offPeakTaskId?: string;
    mcpServers?: PixCodeAgentMcpServer[];
  }): Promise<PixCodeTaskMeta>;

  /** List all persisted tasks under the workspace */
  listTasks(params: {
    workspacePath: string;
    workspaceIdentity?: string;
  }): Promise<PixCodeTaskMeta[]>;

  /** Read the global pinned task id list, the source of truth is tasks-index.sqlite */
  listPinnedTaskIds(): Promise<string[]>;

  /** List all pinned tasks in the current workspace according to the pinned status in tasks-index.sqlite */
  listPinnedTasks(params: {
    workspacePath: string;
    workspaceIdentity?: string;
  }): Promise<PixCodeTaskMeta[]>;

  /** Read the deleted task id under the workspace; use it to bind the session and Bots tombstone to determine whether the session has been deleted. */
  listDeletedTaskIds(params: {
    workspacePath: string;
    workspaceIdentity?: string;
  }): Promise<string[]>;

  /** Minimum credentials for permanent deletion; used by new attachments to clean up client content left behind during an offline period. */
  listPermanentlyDeletedTaskIds?(params: {
    workspacePath: string;
    workspaceIdentity?: string;
  }): Promise<string[]>;

  /**
   * Read the task id that is still running in the workspace (sessions-index phase is not final).
   * tasks-index only mirrors the CLI's last_outcome, the status on the line will never be running,
   * On-the-fly judgments must come from the syncer's real-time active collection.
   */
  listActiveTaskIds(params: {
    workspacePath: string;
    workspaceIdentity?: string;
  }): Promise<string[]>;

  /**
   * Query tasks-index by explicit workspace scopes for global search and Controller queries.
   * The row collection of the project sidebar comes from ProjectService; the old remote list cache and Group/bootstrap have been retired.
   */
  listTaskList(params: PixCodeTaskListQuery): Promise<PixCodeTaskListResult>;

  /** List all archived tasks under the workspace */
  listArchivedTasks(params: {
    workspacePath: string;
    workspaceIdentity?: string;
  }): Promise<PixCodeTaskMeta[]>;

  /** Read the local persistent snapshot of a single task for first-screen display of historical tasks */
  getTaskSnapshot(params: {
    taskId: string;
    workspacePath: string;
    workspaceIdentity?: string;
    messageLimit?: number;
    byteBudget?: number;
    toolLimit?: number;
    clientMode?: PixCodeTaskClientMode;
    resumeModelPolicy?: "task-index" | "ui-resolved-only";
    model?: string;
    thoughtLevel?: string;
  }): Promise<PixCodeTaskSnapshot | null>;

  /** Read task snapshot and carry ETag, support if-none-match semantics to reduce repeated large packet transmission. */
  getTaskSnapshotWithEtag(params: {
    taskId: string;
    workspacePath: string;
    workspaceIdentity?: string;
    messageLimit?: number;
    ifNoneMatch?: string;
    byteBudget?: number;
    toolLimit?: number;
    clientMode?: PixCodeTaskClientMode;
    resumeModelPolicy?: "task-index" | "ui-resolved-only";
    model?: string;
    thoughtLevel?: string;
  }): Promise<PixCodeTaskSnapshotWithEtagResult>;

  /** Press bodyRef to read the full text of the large message that is cropped by the first screen budget. */
  getTaskSnapshotBody(params: {
    taskId: string;
    workspacePath: string;
    workspaceIdentity?: string;
    refId: string;
  }): Promise<PixCodeTaskSnapshotBody | null>;

  /** Press ref to read the complete fields of tool or file changes that are clipped by the above-the-fold budget. */
  getTaskSnapshotRef(params: {
    taskId: string;
    workspacePath: string;
    workspaceIdentity?: string;
    refId: string;
  }): Promise<PixCodeTaskSnapshotRefContent | null>;

  /** Press message + subscript range to supplement the tools slice, which is used for incremental loading after the remote control home screen is cropped according to the number of items. */
  getTaskSnapshotToolCallsSlice(params: {
    taskId: string;
    workspacePath: string;
    workspaceIdentity?: string;
    messageIndex: number;
    startToolIndex: number;
    limit: number;
  }): Promise<PixCodeTaskSnapshotToolCallsSlice | null>;

  /** Read the lightweight meta of a single task (excluding messages/fileChanges), used for display of titles/providers etc. */
  getTaskMeta(params: {
    taskId: string;
    workspacePath: string;
    workspaceIdentity?: string;
  }): Promise<PixCodeTaskMeta | null>;

  /** Read the configuration options of the current active task memory state, without doing workspace warm-up. */
  getTaskConfigOptions(params: { taskId: string }): Promise<PixCodeConfigOption[]>;

  /** Read the original model selection of the bound Session; do not infer from the candidate menu, and do not perform effective parsing or writing. */
  getTaskModelSelection(params: { taskId: string }): Promise<ModelSelection | null>;

  /** Persist the user's local feedback on assistant responses; no provider context is injected. */
  setAssistantMessageFeedback(params: {
    taskId: string;
    workspacePath: string;
    workspaceIdentity?: string;
    turnIndex: number;
    feedback: PixCodeAssistantMessageFeedback | null;
  }): Promise<PixCodeSessionFile>;

  /**
   * Complete the task's existing provider session so that it covers the complete conversation boundaries of the current canonical task.
   * This is only responsible for completing the native logs, not switching the current active provider.
   */
  syncTaskSessionBinding(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    taskId: string;
    provider: PixCodeProvider;
    validate?: boolean;
  }): Promise<PixCodeSyncTaskSessionBindingResult>;

  /**
   * Switch the currently active provider within the same task.
   * Currently supports `claude` / `codex` / `gemini` as switching targets.
   */
  switchAgent(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    taskId: string;
    provider: PixCodeProvider;
  }): Promise<PixCodeSwitchAgentResult>;

  /** Scan Claude native sessions that can be imported; optionally filter by workspace. */
  scanImportableClaudeSessions(params: {
    workspacePath?: string;
    workspaceIdentity?: string;
    modifiedSince?: number;
    limit?: number;
  }): Promise<PixCodeImportableSessionCandidate[]>;

  /** Import the selected Claude native session and reversely generate the minimum task snapshot; when the workspacePath is not passed, import it according to the original workspace. */
  importClaudeSessions(params: {
    workspacePath?: string;
    workspaceIdentity?: string;
    sessionIds: string[];
  }): Promise<PixCodeImportSessionsResult>;

  /** Switch task mode */
  setMode(params: { taskId: string; mode: PixCodeTaskMode }): Promise<void>;

  /** Toggle configOptions (model, thinking level, etc.), returning the updated complete configOptions list */
  setConfigOption(params: {
    taskId: string;
    traceId: TraceId;
    configId: string;
    value: string;
  }): Promise<PixCodeConfigOption[]>;

  /** Switch model and return to server authoritative configOptions */
  setModel(params: {
    taskId: string;
    traceId: TraceId;
    modelSelection: ModelSelection;
  }): Promise<PixCodeConfigOption[]>;

  /** Dedicated to scheduled task dispatch: convergence model, Think and permission modes, and let V4 conversation projections be updated synchronously. */
  setAutomationSessionConfig(params: {
    taskId: string;
    traceId: TraceId;
    modelSelection: ModelSelection;
    thoughtLevel?: string;
    mode?: PixCodeTaskMode;
  }): Promise<PixCodeConfigOption[]>;

  /** Get the main configuration file path corresponding to workspace + provider */
  getWorkspaceProviderConfigFile(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    provider?: PixCodeProvider;
  }): Promise<{
    provider: PixCodeProvider;
    path: string;
    exists: boolean;
  }>;

  /** Get the native session log file path corresponding to the task (such as Claude's session jsonl) */
  getTaskNativeSessionLogFile(params: {
    taskId: string;
    workspacePath: string;
    workspaceIdentity?: string;
  }): Promise<{
    provider: PixCodeProvider | null;
    path: string | null;
    exists: boolean;
  }>;

  /**
   * Read the model call trace corresponding to the task (model-io JSONL from ~/.pixcode/cli/{debug,rollout}).
   * taskId is the sessionId of PixCode Agent, and matches model-io records by sessionId.
   */
  getModelTrajectory(params: {
    taskId: string;
    /** The maximum number of calls returned (retaining the most recent N in reverse chronological order), default 200. */
    limit?: number;
  }): Promise<PixCodeModelTrajectory>;

  /** Read the cumulative model token usage of a task/session from the agent usage database. */
  getTaskTokenUsage(params: {
    taskId: string;
    workspacePath: string;
    workspaceIdentity?: string;
  }): Promise<PixCodeTaskTokenUsageResult>;

  /** Get the task persistence snapshot file path (uniformly {taskId}.json, soft deletion exception is .deleted.json) */
  getTaskSessionFilePath(params: {
    taskId: string;
    workspacePath: string;
    workspaceIdentity?: string;
  }): Promise<{
    path: string;
    exists: boolean;
  }>;

  /**
   * Restart the PixCode Agent shared process of the specified workspace.
   * Used when configuration changes require re-reading the process environment.
   * Optional resumeTaskId is passed in to resume the current chat session immediately after restart.
   */
  restartWorkspaceProcess(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    provider?: PixCodeProvider;
    resumeTaskId?: string;
    bumpRuntimeEpoch?: boolean;
  }): Promise<void>;

  previewArchivedTaskDeletion(params: {
    taskId: string;
    workspacePath: string;
    workspaceIdentity?: string;
  }): Promise<V4SessionDeletionPreview>;
  /** Batch preflight, the results are in the order of tasks; the unarchived judgment is consistent with the single-item previewArchivedTaskDeletion. */
  previewArchivedTaskDeletions(params: {
    tasks: Array<{ taskId: string; workspacePath: string; workspaceIdentity?: string }>;
  }): Promise<V4SessionDeletionPreviewBatchResult>;
  permanentlyDeleteArchivedTask(params: {
    taskId: string;
    workspacePath: string;
    workspaceIdentity?: string;
    revision: string;
    operationId: string;
  }): Promise<V4SessionDeletionResult>;

  /** Mark the persisted task as invisible in the list; CLI session content continues to be retained */
  deleteTask(params: {
    taskId: string;
    workspacePath: string;
    workspaceIdentity?: string;
  }): Promise<void>;

  /** Only deletes tasks that are still archived when written; returns false if restored, deleted, or does not exist, does not clean up the CLI session. */
  deleteArchivedTask(params: {
    taskId: string;
    workspacePath: string;
    workspaceIdentity?: string;
  }): Promise<boolean>;

  /** Execute archive condition deletion item by item, and unify the notification list after the batch ends; do not clean up the CLI session. */
  deleteArchivedTasks(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    taskIds: string[];
  }): Promise<PixCodeArchivedTaskDeletionResult>;

  /** Rename the persisted task */
  renameTask(params: {
    taskId: string;
    workspacePath: string;
    workspaceIdentity?: string;
    title: string;
  }): Promise<PixCodeTaskMeta>;

  /** Update task top status */
  setTaskPinned(params: {
    taskId: string;
    workspacePath: string;
    workspaceIdentity?: string;
    pinned: boolean;
  }): Promise<PixCodeTaskMeta>;

  /** Update task unread status */
  setTaskUnread(params: {
    taskId: string;
    workspacePath: string;
    workspaceIdentity?: string;
    unread: boolean;
    /** Used only for read compare-and-clear; the default is to keep existing unconditional write semantics. */
    expectedUnreadAt?: number;
  }): Promise<PixCodeTaskMeta>;

  /** Archive tasks to hide them from the default task list */
  archiveTask(params: {
    taskId: string;
    workspacePath: string;
    workspaceIdentity?: string;
  }): Promise<PixCodeTaskMeta>;

  /** Cancel the archive task and return it to the default task list */
  unarchiveTask(params: {
    taskId: string;
    workspacePath: string;
    workspaceIdentity?: string;
  }): Promise<PixCodeTaskMeta>;

  /** Create a new blank branch based on the session configuration of the source task to re-edit a user input. */
  branchTaskFromPrompt(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    sourceTaskId: string;
  }): Promise<PixCodeTaskCreateResult>;

  // ---- Streaming events ----

  /** Subscribe to streaming updates of the specified task (ProxyChannel dynamic events) */
  onDynamicStreamEvent(taskId: string): Event<PixCodeStreamEvent>;

  /**
   * Subscribe to the final result of the specified task (succeeded / failed / stopped).
   * Always-on session subscription based on task index, does not depend on whether the renderer is watching the task.
   * Therefore, background dispatch (such as scheduled tasks) can also reliably obtain the final state. Used to write back automation_runs.outcome.
   */
  onDynamicTaskTerminalOutcome(taskId: string): Event<PixCodeTaskTerminalOutcome>;

  /**
   * Subscribe to the input readiness boundary of the specified task. sendPrompt only returns the remote ACK and cannot be used to determine that the Agent is idle;
   * Host runtime recycling must wait for this event to avoid interrupting the still running Agent when closing the workspace.
   */
  onDynamicTaskReady(taskId: string): Event<PixCodeTaskReadyOutcome>;

  /** Subscribe to the streaming updates of the specified workspace + task to avoid streaming the same taskId across workspaces. */
  onDynamicTaskEvent(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    taskId: string;
    clientId?: string;
    deliveryKind?: "continuous" | "bot-channel-continuous" | "replayable" | "mixed";
  }): Event<PixCodeStreamEvent>;

  /**
   * Subscribe to asynchronous notifications at the workspace level (such as slash commands and configOptions pushed by the Agent during the warm-up phase).
   * Covering the gap period before task creation, the UI can update the draft toolbar and command list in real time after receiving it.
   * Naming follows ProxyChannel's onDynamic prefix convention so that the RPC proxy automatically recognizes it as a dynamic event.
   */
  onDynamicWorkspaceEvent(
    workspace: string | PixCodeWorkspaceEventSubscriptionParams,
  ): Event<PixCodeWorkspaceEvent>;

  /** Global error event */
  onError: Event<PixCodeError>;
}

export const IPixCodeTaskService = createServiceDescriptor<IPixCodeTaskService>(
  ServiceChannels.PixCodeTask,
);
