import type { DraftPluginUiOpenRequest } from "@/plugin-ui/contract.js";
/* oxlint-disable eslint(max-lines) -- PixCode Agent store types and default states are exported centrally to avoid repeated definition of shared structures between slices. */
/**
 * PixCode Session Store type definitions, interfaces, constants and default value factories
 *
 * Split from pixcodeSessionStore.ts and shared by sub-modules such as store body and selectors/navigation.
 */
import {
  buildNativeSupplierKey,
  PIXCODE_AGENT_PROVIDER,
  type PixCodeApiRetryStatus,
  type ModelSelectionGhostReason,
  type ModelSelectionResolution,
  type PixCodeWorkspaceInitStatus,
  type PixCodeTaskRuntimeStatus,
  type PixCodeProvider,
  type PixCodeTaskMeta,
  type PixCodeContextCacheUsage,
  type PixCodeConfigOption,
  type PixCodeSlashCommand,
  type PixCodePermissionRequest,
  type PixCodeElicitationRequest,
  type PixCodeBackgroundTaskControlItem,
  type PixCodeSessionActiveTurnKind,
  type PixCodeContextUsageBreakdownItem,
  type InputId,
  type SessionCreateSource,
  type ManagedWorktreeCreation,
} from "@pixcode/shared";
import type { SessionConfigState, SubmissionMode } from "@pixcode/shared/pixcode-protocol-v4";
import type { PixCodeUiError } from "@/lib/pixcodeUiError.js";
import type {
  AutomationsNavigationTab,
  TaskNavigationHistory,
  WorkspaceNavEntry,
} from "@/lib/taskNavigationHistory.js";
import type { MentionCategory, MentionItemData } from "@/mentions/mentionTypes.js";

// ────────────────────────────────────────────
// Interfaces
// ────────────────────────────────────────────

export interface WorkspaceInitState {
  status: PixCodeWorkspaceInitStatus;
  error: string | null;
  attempts: number;
}

export interface TaskRuntimeState {
  status: PixCodeTaskRuntimeStatus;
  error: string | null;
  /** The PixCode Agent process provider bound to the current running state of this task is used to rebuild the busy lock in the workspace level process. */
  provider?: PixCodeProvider;
  /** Current model context window capacity; model status events only update here and do not overwrite the real usage.used. */
  contextWindow: number | null;
  usage: TaskUsageState | null;
  apiRetry: PixCodeApiRetryStatus | null;
  /** Background task control items clearly reported by Agent; host running status, which is not persisted to disk. */
  backgroundTaskControls: PixCodeBackgroundTaskControlItem[];
  /** The type of current session active turn; used to distinguish between normal generation and compact maintenance states. */
  activeTurnKind?: PixCodeSessionActiveTurnKind;
  activeInputId?: InputId;
  activeInputOwnerClientId?: string;
}

export interface DraftRuntimeState {
  status: PixCodeTaskRuntimeStatus;
  error: string | null;
}

export interface TaskUsageState {
  /** The number of tokens used by the current context window */
  used: number;
  /** Total token capacity of the current context window */
  size: number;
  /** Accumulated expenses reported by Agent */
  cost?: { amount: number; currency: string } | null;
  /** The current main wheel cache hit information returned by the Agent/app protocol. */
  cache?: PixCodeContextCacheUsage;
  /** Agent's estimated amount of contextual characters by source, only used for context usage pop-up proportion display. */
  breakdown?: PixCodeContextUsageBreakdownItem[];
}

export interface ElicitationAnswerDraft {
  selectedValues: string[];
  customAnswer: string;
}

export interface ElicitationFormDraft {
  questionIndex: number;
  drafts: Record<string, ElicitationAnswerDraft>;
}

/**
 * Store ending: TaskUiState converges to "the manual intervention surface where remote broadcast still needs to be played back"——
 * Permissions/Q&A popup pending queue, renderer-local Q&A draft + error banner. plan/goal/token debug and other old ChatView
 * The writing side of the display state has been deleted along with the old protocol link, and the reading side is taken over by v4 conversation projection.
 */
export interface TaskUiState {
  permissionRequest: PixCodePermissionRequest | null;
  pendingPermissionRequests: PixCodePermissionRequest[];
  elicitationRequest: PixCodeElicitationRequest | null;
  pendingElicitationRequests: PixCodeElicitationRequest[];
  elicitationFormDraftsByRequestId: Record<string, ElicitationFormDraft>;
  error: PixCodeUiError | null;
}

export type ModelSwitchStage =
  | "idle"
  | "settingModel"
  | "fallbackConfigOption"
  | "applyingCustomProvider"
  | "restartingRuntime"
  | "syncingSession"
  | "persistingWorkspace";

export type ConfigOptionsStatus = "idle" | "loading" | "ready" | "error";

export interface ComposerMentionPrefill {
  id: string;
  category: MentionCategory;
  label: string;
  value: string;
  markdown: string;
  description?: string;
  data?: MentionItemData;
}

export interface ComposerTextInsertRequest {
  requestId: number;
  text: string;
  mention?: ComposerMentionPrefill;
  mode?: "replace" | "prepend-if-missing";
}

export interface TimelineBottomRequest {
  requestId: number;
  taskId: string;
}

export type ComposerInitialConfig = Pick<
  Partial<SessionConfigState>,
  "planEnabled" | "modelSelection"
> & { mode?: SubmissionMode };
export interface ComposerInitialization {
  taskId: string;
  config: ComposerInitialConfig;
}

export interface WorkspacePixCodeUIState {
  /** Sharing imported navigation parameters for the first time; ends after receiving, changing tasks or creating new ones, and is not persistent. */
  composerInitialization?: ComposerInitialization;
  /** Task currently active in workspace */
  activeTaskId: string | null;
  /**
   * PixCode Agent's workspace initialization state.
   *
   * After a single PixCode Agent is migrated, continuing to bucket by provider will retain multiple copies of the old state that will no longer be updated during real runtime.
   * The UI can easily read the ready/failed status of the historical provider when switching task/draft/remote identity. Here the state converges to
   * workspace single source of truth, provider parameter only as input for compatibility with old calls.
   */
  workspaceInit: WorkspaceInitState;
  /** The short-term running state before taskId is created in draft state; the state of existing tasks is derived from taskRuntimeByTaskId. */
  draftRuntime: DraftRuntimeState;
  /** Project selection for uncommitted drafts; committed attribution only on Host. */
  draftProjectId?: string | null;
  /** The grouping intention of the task is not submitted; it is only retained in the current Renderer memory when there is no text. */
  draftTaskGroupId?: string | null;
  /**
   * Draft has "run in new worktree" enabled (docs/git/worktree.md §3.2); ref is null to indicate the current HEAD.
   * Each time startDraft is reset to off, the last selection is not remembered.
   */
  draftWorktree?: { ref: string | null } | null;
  /** The worktree creation record displayed in the main area of ​​the current workspace; the record itself is only in the Host (§6.2). */
  draftWorktreeCreationId?: string | null;
  /**
   * Handover after the worktree is successfully created and before the first snapshot of the session arrives (§3.3): The Host has deleted the creation record, and the last one is retained here.
   * Used to continue displaying the creation view above the session. Cleared by SessionPane when content appears in the session timeline or when subscription errors occur.
   */
  worktreeHandoff?: { sessionId: string; creation: ManagedWorktreeCreation } | null;
  /**
   * The capability invalidation version when the draft is running; it is incremented when capabilities such as plug-ins and skills change.
   * V4 pane exclusive preheating session, the configuration interface only publishes the expired version.
   */
  draftRuntimeInvalidationVersion: number;
  pluginUiOpenVersion: number;
  pluginUiOpenRequest:
    | (DraftPluginUiOpenRequest & { requestId: number; invalidationVersion: number })
    | null;
  composerTextInsertVersion: number;
  composerTextInsertRequest: ComposerTextInsertRequest | null;
  timelineBottomRequestVersion: number;
  timelineBottomRequest: TimelineBottomRequest | null;
  /** Draft state errors need to be retained across pages to avoid being prompted to be uninstalled by the local state after switching away and coming back. */
  draftError: PixCodeUiError | null;
  /** Concurrency protection requestId in model switching; only the latest request is allowed to be dropped into the library */
  modelSwitchRequestId: string | null;
  /** Whether model switching is in progress (for ban and toolbar loading) */
  modelSwitchPending: boolean;
  /** Model switching stage (for subdividing loading copywriting) */
  modelSwitchStage: ModelSwitchStage;
  /** Each task has its own runtime status for the task list and status bar to read the real task status */
  taskRuntimeByTaskId: Record<string, TaskRuntimeState>;
  /** Each task has its own temporary UI state to avoid losing the schedule panel and permission pop-up window after switching tasks */
  taskUiByTaskId: Record<string, TaskUiState>;
  taskConfigOptionsByTaskId: Record<string, PixCodeConfigOption[]>;
  taskConfigOptionsStatusByTaskId: Record<string, ConfigOptionsStatus>;
  /** Compatible cache of task unread status; the actual unread status is subject to task meta.unreadAt */
  taskUnreadByTaskId: Record<string, boolean>;
  /** Optimistic metadata for task lists, which solves the problem of the list on the left showing half a beat slower before a new task is placed on the market */
  optimisticTaskListByTaskId: Record<string, PixCodeTaskMeta>;
  draftCreateSource: SessionCreateSource;
  /** PixCode Agent provider selected in the current workspace */
  selectedProvider: PixCodeProvider;
  /** Current model supplier selection key (native/custom/ghost) */
  selectedSupplierKey: string;
  /** Whether the current supplier is in ghost state */
  isGhostSupplier: boolean;
  /** Current ghost state source */
  supplierMismatchReason: ModelSelectionGhostReason | null;
  /** PixCode Agent configOptions (model, mode, thinking level, etc.) */
  configOptions: PixCodeConfigOption[] | null;
  /** configOptions loading status */
  configOptionsStatus: ConfigOptionsStatus;
  /** Available slash commands */
  slashCommands: PixCodeSlashCommand[];
  /** Task list version number, incremented each time a task is created/deleted, driving TaskList refresh */
  taskListVersion: number;
  /** Cache the pulled task list to avoid flickering when components are remounted */
  taskListCache: PixCodeTaskMeta[] | null;
  /** Increments when creating a new draft, and drives the input box to focus automatically after switching to draft state */
  draftFocusVersion: number;
}

export interface PixCodeSessionStoreState {
  /** Maintain chat-related UI status by workspace */
  workspaces: Record<string, WorkspacePixCodeUIState>;
  getWorkspaceState: (workspacePath: string, workspaceIdentity?: string) => WorkspacePixCodeUIState;

  setActiveTaskId: (
    workspacePath: string,
    id: string | null,
    workspaceIdentity?: string,
    composerConfig?: ComposerInitialConfig,
  ) => void;
  consumeComposerInitialization: (
    workspacePath: string,
    initialization: ComposerInitialization,
    workspaceIdentity?: string,
  ) => void;
  invalidateDraftRuntime: (workspacePath: string, workspaceIdentity?: string) => void;
  requestPluginUiOpen: (request: DraftPluginUiOpenRequest) => void;
  clearPluginUiOpenRequest: (
    workspacePath: string,
    requestId: number,
    workspaceIdentity?: string,
  ) => void;
  requestComposerTextInsert: (
    workspacePath: string,
    text: string,
    workspaceIdentity?: string,
    mention?: ComposerMentionPrefill,
    mode?: "replace" | "prepend-if-missing",
  ) => number;
  clearComposerTextInsertRequest: (
    workspacePath: string,
    requestId: number,
    workspaceIdentity?: string,
  ) => void;
  requestTimelineBottom: (
    workspacePath: string,
    taskId: string,
    workspaceIdentity?: string,
  ) => number;
  clearTimelineBottomRequest: (
    workspacePath: string,
    requestId: number,
    workspaceIdentity?: string,
  ) => void;
  clearDraftTaskGroup: (workspacePath: string, workspaceIdentity?: string) => void;
  setDraftWorktree: (
    workspacePath: string,
    worktree: { ref: string | null } | null,
    workspaceIdentity?: string,
  ) => void;
  /** Record the handover after the worktree is successfully created (§3.3). */
  beginWorktreeHandoff: (
    workspacePath: string,
    handoff: { sessionId: string; creation: ManagedWorktreeCreation },
    workspaceIdentity?: string,
  ) => void;
  /** End the handover when content has appeared in the session timeline (or a subscription error occurs); only the handovers belonging to the session are cleared. */
  finishWorktreeHandoff: (
    workspacePath: string,
    sessionId: string,
    workspaceIdentity?: string,
  ) => void;
  /** Switch to a certain worktree creation record in the main area (set it after entering the draft state, and the draft switch is turned off at the same time). */
  viewWorktreeCreation: (
    workspacePath: string,
    creationId: string | null,
    workspaceIdentity?: string,
  ) => void;
  startDraft: (
    workspacePath: string,
    provider?: PixCodeProvider,
    workspaceIdentity?: string,
    options?: {
      projectId?: string | null;
      taskGroupId?: string | null;
      createSource?: SessionCreateSource;
    },
  ) => void;
  bindRuntimeProvider: (
    workspacePath: string,
    provider: PixCodeProvider,
    workspaceIdentity?: string,
  ) => void;
  setModelSelectionResolution: (
    workspacePath: string,
    resolution: Pick<
      ModelSelectionResolution,
      "selectedSupplierKey" | "isGhostSupplier" | "supplierMismatchReason"
    >,
    workspaceIdentity?: string,
  ) => void;
  setWorkspaceInitState: (
    workspacePath: string,
    status: PixCodeWorkspaceInitStatus,
    error?: string | null,
    workspaceIdentity?: string,
  ) => void;
  setWorkspaceInitAttempts: (
    workspacePath: string,
    attempts: number,
    workspaceIdentity?: string,
  ) => void;
  setTaskState: (
    workspacePath: string,
    status: PixCodeTaskRuntimeStatus,
    error?: string | null,
    workspaceIdentity?: string,
  ) => void;
  setTaskRuntimeState: (
    workspacePath: string,
    taskId: string,
    status: PixCodeTaskRuntimeStatus,
    error?: string | null,
    workspaceIdentity?: string,
    provider?: PixCodeProvider,
  ) => void;
  setTaskUsage: (
    workspacePath: string,
    taskId: string,
    usage: TaskUsageState | null,
    workspaceIdentity?: string,
  ) => void;
  setTaskContextWindow: (
    workspacePath: string,
    taskId: string,
    contextWindow: number | null,
    workspaceIdentity?: string,
  ) => void;
  setTaskApiRetryStatus: (
    workspacePath: string,
    taskId: string,
    apiRetry: PixCodeApiRetryStatus | null,
    workspaceIdentity?: string,
  ) => void;
  setTaskPermissionRequest: (
    workspacePath: string,
    taskId: string,
    request: PixCodePermissionRequest | null,
    workspaceIdentity?: string,
  ) => void;
  removeTaskPermissionRequest: (
    workspacePath: string,
    taskId: string,
    requestId: string,
    workspaceIdentity?: string,
  ) => void;
  setTaskElicitationRequest: (
    workspacePath: string,
    taskId: string,
    request: PixCodeElicitationRequest | null,
    workspaceIdentity?: string,
  ) => void;
  removeTaskElicitationRequest: (
    workspacePath: string,
    taskId: string,
    requestId: string,
    workspaceIdentity?: string,
  ) => void;
  setTaskElicitationFormDraft: (
    workspacePath: string,
    taskId: string,
    requestId: string,
    draft: ElicitationFormDraft,
    workspaceIdentity?: string,
  ) => void;
  removeTaskElicitationFormDraft: (
    workspacePath: string,
    taskId: string,
    requestId: string,
    workspaceIdentity?: string,
  ) => void;
  setTaskError: (
    workspacePath: string,
    taskId: string,
    error: PixCodeUiError | null,
    workspaceIdentity?: string,
  ) => void;
  setDraftError: (
    workspacePath: string,
    error: PixCodeUiError | null,
    workspaceIdentity?: string,
  ) => void;
  startModelSwitch: (
    workspacePath: string,
    requestId: string,
    stage?: ModelSwitchStage,
    workspaceIdentity?: string,
    options?: { pending?: boolean },
  ) => void;
  updateModelSwitchStage: (
    workspacePath: string,
    requestId: string,
    stage: ModelSwitchStage,
    workspaceIdentity?: string,
  ) => void;
  finishModelSwitch: (workspacePath: string, requestId: string, workspaceIdentity?: string) => void;
  setTaskConfigOptions: (
    workspacePath: string,
    taskId: string,
    options: PixCodeConfigOption[],
    workspaceIdentity?: string,
    status?: ConfigOptionsStatus,
  ) => void;
  initializeBackgroundTaskRuntime: (
    workspacePath: string,
    params: {
      task: PixCodeTaskMeta;
      provider: PixCodeProvider;
      activeInputId: InputId;
      workspaceIdentity?: string;
    },
  ) => void;
  upsertOptimisticTaskListItem: (
    workspacePath: string,
    task: PixCodeTaskMeta,
    workspaceIdentity?: string,
  ) => void;
  removeOptimisticTaskListItem: (
    workspacePath: string,
    taskId: string,
    workspaceIdentity?: string,
  ) => void;
  /** After deleting a task, the selected state and optimistic state are synchronously recycled to prevent deleted tasks from continuing to be displayed on the right side */
  removeTaskState: (workspacePath: string, taskId: string, workspaceIdentity?: string) => void;

  setConfigOptions: (
    workspacePath: string,
    options: PixCodeConfigOption[],
    workspaceIdentity?: string,
  ) => void;
  setConfigOptionsStatus: (
    workspacePath: string,
    status: "idle" | "loading" | "ready" | "error",
    workspaceIdentity?: string,
  ) => void;
  setSlashCommands: (
    workspacePath: string,
    commands: PixCodeSlashCommand[],
    workspaceIdentity?: string,
  ) => void;
  setCurrentModeId: (
    workspacePath: string,
    modeId: string | null,
    workspaceIdentity?: string,
  ) => void;
  /** Called when the task list changes (create/delete tasks), drive pixcodeTaskMetaMerge to re-pull the list */
  bumpTaskListVersion: (workspacePath: string, workspaceIdentity?: string) => void;
  /** Update the pulled task list cache */
  setTaskListCache: (
    workspacePath: string,
    tasks: PixCodeTaskMeta[],
    workspaceIdentity?: string,
  ) => void;
  /** Update the unread prompt of task and control the blue dot display on the left */
  setTaskUnreadIndicator: (
    workspacePath: string,
    taskId: string,
    hasUnread: boolean,
    workspaceIdentity?: string,
  ) => void;

  /** workspace navigation history (global, cross-workspace, including tasks and Automations) */
  taskNavHistory: TaskNavigationHistory;
  /** Record Automations main view or detail navigation. */
  taskNavPushAutomations: (
    workspacePath: string,
    workspaceIdentity?: string,
    automationId?: string,
    automationTab?: AutomationsNavigationTab,
  ) => void;
  /** Record the main view navigation of the plug-in market. */
  taskNavPushPluginStore: (workspacePath: string, workspaceIdentity?: string) => void;
  /** Go back and return to the target entry; return null when the end is reached */
  taskNavGoBack: () => WorkspaceNavEntry | null;
  /** Go forward and return to the target entry; return null at the end */
  taskNavGoForward: () => WorkspaceNavEntry | null;
  /** When a task is deleted, clean up the corresponding task entries in the navigation history */
  removeTaskFromNavHistory: (taskId: string) => void;
}

// ────────────────────────────────────────────
// Constants
// ────────────────────────────────────────────

export const DEFAULT_WORKSPACE_INIT_STATE: WorkspaceInitState = {
  status: "idle",
  error: null,
  attempts: 0,
};

export const FALLBACK_PROVIDER: PixCodeProvider = PIXCODE_AGENT_PROVIDER;

export const DEFAULT_TASK_UI_STATE: TaskUiState = {
  permissionRequest: null,
  pendingPermissionRequests: [],
  elicitationRequest: null,
  pendingElicitationRequests: [],
  elicitationFormDraftsByRequestId: {},
  error: null,
};

export const DEFAULT_TASK_RUNTIME_STATE: TaskRuntimeState = {
  status: "notReady",
  error: null,
  provider: undefined,
  contextWindow: null,
  usage: null,
  apiRetry: null,
  backgroundTaskControls: [],
  activeTurnKind: undefined,
  activeInputId: undefined,
  activeInputOwnerClientId: undefined,
};

// ────────────────────────────────────────────
// Factory functions
// ────────────────────────────────────────────

export function createDefaultWorkspaceState(
  selectedProvider: PixCodeProvider,
): WorkspacePixCodeUIState {
  return {
    activeTaskId: null,
    workspaceInit: { ...DEFAULT_WORKSPACE_INIT_STATE },
    draftRuntime: { status: "idle", error: null },
    draftRuntimeInvalidationVersion: 0,
    pluginUiOpenVersion: 0,
    pluginUiOpenRequest: null,
    composerTextInsertVersion: 0,
    composerTextInsertRequest: null,
    timelineBottomRequestVersion: 0,
    timelineBottomRequest: null,
    draftError: null,
    modelSwitchRequestId: null,
    modelSwitchPending: false,
    modelSwitchStage: "idle",
    taskRuntimeByTaskId: {},
    taskUiByTaskId: {},
    taskConfigOptionsByTaskId: {},
    taskConfigOptionsStatusByTaskId: {},
    taskUnreadByTaskId: {},
    optimisticTaskListByTaskId: {},
    draftCreateSource: "session",
    selectedProvider,
    selectedSupplierKey: buildNativeSupplierKey(selectedProvider),
    isGhostSupplier: false,
    supplierMismatchReason: null,
    configOptions: null,
    configOptionsStatus: "idle",
    slashCommands: [],
    taskListVersion: 0,
    taskListCache: null,
    draftFocusVersion: 0,
  };
}

const DEFAULT_WORKSPACE_STATE = createDefaultWorkspaceState(FALLBACK_PROVIDER);

export function getDefaultWorkspaceState(): WorkspacePixCodeUIState {
  // After single PixCode Agent migration, the default provider must converge to glm.
  // Stable references are returned here to avoid continuous selector reads that are not written to the workspace bucket to produce different snapshots.
  return DEFAULT_WORKSPACE_STATE;
}
