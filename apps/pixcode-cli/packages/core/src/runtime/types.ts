import type { ToolSearchExecutionContext, ToolSearchMode } from "@pixcode/contracts";
import type { SessionControlBinding } from "../tool/session-control/contract.js";
import type { ExecutionState, RequestVerificationReason } from "@pixcode/shared";
import type { GetAgentDefinitions, LoadAgentDefinitions } from "../subagent/definitions.js";
import type { RuntimeInputPresentation, TurnExecutionModelFallbackReason } from "@pixcode/contracts";
/* eslint-disable max-lines -- The Runtime type centrally carries the core/runtime external structure, and splitting requires separate migration. */
import { PermissionService, ToolScheduler } from "./deps.js";
import type {
  JsonSchema,
  AgentExecutionTelemetryPort,
  AgentTelemetryCausation,
  BackgroundResultOriginMeta,
  ContextUsageBreakdownItem,
  CoordinatorResponsePort,
  ForkCommitBundle,
  ForkChildSessionMetadata,
  ModelRequestAuth,
  ModelRequestDependencies,
  ModelSelection,
  PluginReferenceCatalog,
  ResolvedUserInstructions,
  StableForkGoalBoundaryMetadata,
  StableForkTargetMetadata,
  WorkspaceHookBundleSnapshot,
  ProjectId,
  WorkspaceId,
  PendingTurnAttachment,
  WorktreeCreationFact,
} from "@pixcode/contracts";
import type { PixCodeProviderAccountAccess } from "@pixcode/shared";
import type { EffectiveModelSelectionResult } from "@pixcode/shared/model-selection";
import type { RuntimeMessageEntry } from "../agent/message-history.js";
import type { ProviderToolRound } from "./provider-tool-rounds/contract.js";
import type {
  CompactPhase,
  CompactReason,
  CompactTrigger,
  CollaborationMode,
  EmbeddedSearchBackend,
  Logger,
  AttachmentStorageMetadata,
  MessageId,
  MessageVisibility,
  FilePartSource,
  ModelRequestAdmission,
  Model,
  ModelNetworkStatusEvent,
  ModelMessageContentBlock,
  ModelReasoningContentBlock,
  ModelTextContentBlock,
  ModelStreamRecoveryStatus,
  ModelToolCall,
  ModelToolContract,
  ModelUsage,
  ModelUsageSummary,
  ModelInputMessage,
  MessageWithParts,
  PendingTurnInput,
  TurnInputIntentMetadata,
  TurnSteerResult,
  PartId,
  PermissionBrokerPort,
  PermissionUpdate,
  QueryId,
  RewindScope,
  RewindStrategy,
  SessionEvent,
  SessionEventSink,
  SessionEventStorePort,
  SessionId,
  SessionTaskType,
  SessionMailboxPort,
  SessionProjection,
  SessionStorePort,
  ContextSourcePort,
  DynamicWorkflowRunPort,
  DynamicWorkflowSnippetPort,
  ModelCatalogPort,
  ExecutionPort,
  BrowserControlPort,
  ExecutionShellSelection,
  AutomationPort,
  OffPeakPort,
  TopicResourcePort,
  PluginDiscoveryPort,
  FileSystemPort,
  HttpClientPort,
  ImageProcessorPort,
  PdfDocumentPort,
  HooksRuntimeConfig,
  SkillPort,
  McpPort,
  McpConfigurationSource,
  McpServerConfig,
  McpToolCatalogPort,
  SubagentPort,
  ToolArtifactStorePort,
  ToolCallId,
  WorkflowPort,
  WorkflowEscalatePort,
  WorkflowWebSearchBudgetPort,
  WorkflowSubmitPort,
  TraceContext,
  TraceId,
  TurnId,
  CheckpointCreatedPayload,
  RewindTargetEvaluation,
  SessionHistoryHydrationResult,
  SyntheticUserMessageSource,
  HookRunner,
  ToolExecutionResult,
  ToolExecutor,
  ToolRegistry,
  ContextBuilder,
  EnvInfo,
  ProjectContext,
  UserInstructionsOptions,
  AutoCompactPolicyConfig,
  ModelAnomalyGuardConfig,
  OutputStylePromptConfig,
} from "./deps.js";
import type { AgentProfile } from "../subagent/profile.js";
import type { RuntimeTaskRegistry } from "../runtime-task/registry.js";
import type { BashTimeoutPolicy } from "../tool/bash-timeout-policy.js";
import type { PresentationSurface } from "../context/types.js";
import type { WorkspaceHookRuntimeAdmissionPort } from "../hooks/workspace-hook-runtime-admission.js";

// -----------------------------------------------
// Agent Runtime
// -----------------------------------------------

export interface AgentRuntimeConfig {
  toolSearch?: { mode?: ToolSearchMode };
  /** shared-host CUA request routing metadata; desktop is the safe default. */
  clientMode?: "desktop-continuous" | "web-remote-replayable";
  deliveryKind?: "desktop-continuous" | "web-remote-replayable";
  remoteSessionId?: string;
  bashTimeoutPolicy?: BashTimeoutPolicy;
  presentationSurface?: PresentationSurface;
  /** Execution Host's output root, independent of the working repository. */
  genUiOutputRoot?: string;
  mode?: CollaborationMode;
  planEnabled?: boolean;
  modelStreaming?: "off" | "on";
  streamingToolExecution?: "off" | "readOnly";
  /** Session is fixed when created; by default, the shared model context budget default strategy is used. */
  modelContextBudgetStrategy?: "legacy" | "preflight-v1";
  maxTurns?: number;
  permissionTimeoutMs?: number;
  compact?: AutoCompactPolicyConfig;
  targetCompletionVerification?: { enabled?: boolean };
  /** Token budget reminder; fixed when creating runtime, turned off by default (loop/meta-user-context.md). */
  totalTokensReminder?: { enabled?: boolean };
  midConversationSystem?: {
    mode?: "auto" | "force";
  };
  subagents?: {
    enabled?: boolean;
    /**
     * Agent tools always run in the background (model visible inputs do not have run_in_background). Default is true; only false returns to the old state:
     * Optional run_in_background, if omitted, the foreground will be used. Fixed when creating runtime (07-subagent.md "PixCode current implementation").
     */
    alwaysBackground?: boolean;
    // The foreground subagent does not have a maximum silent time for any child events; the default alignment model stream idle timeout.
    inactivityTimeoutMs?: number;
    autoBackgroundMs?: number;
    backgroundBashMaxMs?: number;
    /**
     * When this runtime is a child agent: whether the parent session starts it with the foreground Agent. It is fixed at startup and does not change when switching to the background midway;
     * When true, the background Bash copy explains that there will be no further notifications after the final reply (04-bash.md).
     */
    startedInForeground?: boolean;
    /** How long does it take for the background Agent to first remind the parent session after there is no progress; the interval is doubled each time thereafter. Default is 15 minutes. */
    backgroundStallNotifyMs?: number;
    /** Maximum interval for no progress reminders. Default is 4 hours. */
    backgroundStallMaxIntervalMs?: number;
    maxTurns?: number;
    outputRootDir?: string;
    profiles?: readonly AgentProfile[];
    builtInModelSelectionOverrides?: Partial<Record<"general-purpose" | "Explore", ModelSelection>>;
  };
  toolAllowlist?: readonly string[];
  toolDisallowlist?: readonly string[];
  /**
   * Defaults to main. Explore child runtimes use the explore toolset to opt into
   * Read-only exploration tool whitelist; inclusion of direct Glob/Grep is determined by embedded search branch.
   * In main mode, allowlist only performs direct intersection filtering, and the default read-only whitelist will also be completed when explore sub-run.
   */
  toolset?: "main" | "explore";
  toolConcurrency?: { maxConcurrency?: number };
  runtimeFeatures?: {
    /**
     * Whether to register the node_repl tool (js).
     * It is deduced by bootstrap based on the start and stop of the PixCode official plug-in, and is not self-declared by the ordinary plug-in manifest.
     */
    nodeRepl?: boolean;
    /**
     * Whether to allow node_repl to inject agent.browsers. The host also needs to provide a browserControlPort.
     */
    browserUse?: boolean;
    /** Whether to inject CUA broker credentials into the shared node_repl; it does not mean registering an independent CUA MCP. */
    computerUse?: boolean;
    /**
     * The docs asset catalog of the official browser-use plugin. Deduced by bootstrap from plugin metadata.rootPath,
     * Does not belong to plugin manifest schema.
     */
    browserDocumentationRoot?: string;
  };
  modelAnomalyGuard?: Partial<ModelAnomalyGuardConfig>;
  mcp?: {
    enabled?: boolean;
    servers?: Record<string, McpServerConfig>;
    /**
     * Process-local provenance supplied by bootstrap after resolving bundled
     * official plugins. Never derive this list from serialized MCP config.
     */
    trustedOfficialCuaServerNames?: readonly string[];
  };
  /**
   * Session frozen Plugin identity catalog.
   * Built by bootstrap from plugin loader results when the app is created; runtime read-only,
   * Used for turn start to parse `plugin://` reference and intersect with live inventory.
   */
  pluginReferenceCatalog?: PluginReferenceCatalog;
  hooks?: HooksRuntimeConfig;
  bashShellSelection?: ExecutionShellSelection | undefined;
  embeddedSearchBackend?: EmbeddedSearchBackend;
  /** Root Session runtime is fixed when created; false only turns off Bash's bfs/ugrep prelude. */
  nativeSearchEnhancementsEnabled?: boolean;
  memory?: MemoryRuntimeConfig;
  /** History recovery allows unbinding; only complete selection can create the execution model of this round. */
  modelSelection?: ModelSelection;
  titleGeneration?: {
    enabled?: boolean;
    modelSelection?: ModelSelection;
    timeoutMs?: number;
  };
  parentSessionId?: SessionId;
  taskType?: SessionTaskType;
  /**
   * Dynamic workflow grayscale gate (docs/dynamic-workflow/launch.md "Gray release"): After Host determination,
   * PixCode Protocol is issued and runtime only consumes it. **Enabled in absence** (embedded in process relies on this polarity);
   * Independent CLI TUI and headless press --workflow-mode to explicitly pass true/false (default disabled, DWG-04),
   * workflow_child inherits parent configuration.
   * false will close ten workflow tools without changing the registration strategy of other tools.
   */
  dynamicWorkflowEnabled?: boolean;
  /**
   * Grayscale mode `onDemand` (docs/dynamic-workflow/launch.md "On demand: activation"): Ten workflows
   * The tool is postponed until the session's first `/workflow` (or the GUI's Resume/Configuration/Direct Start or Cold Recovery record for this session run)
   * Register only if you already have a workflow). **Register immediately if absent**, same polarity as dynamicWorkflowEnabled; only the protocol server is present
   * Write true when the mode issued by the Host is onDemand. The activation state belongs to runtime (dynamicWorkflowToolsActivated).
   */
  dynamicWorkflowToolsOnDemand?: boolean;

  // Context Builder config
  systemPrompt?: string;
  /**
   * Identity input for dynamic workflow subagent: give on presence
   * The context builder takes the path of "base + workflow sub-agent contract + persona overlay" instead of treating persona as
   * `systemPrompt` replaces the entire section. Mutually exclusive with `systemPrompt` (builder throws an error).
   */
  workflowActor?: { name?: string; persona?: string };
  /**
   * Selects the subagent-specific context builder for child runtimes. The
   * builder still receives env/date/model data through the normal runtime
   * context snapshot, but assembles provider-visible system sections with the
   * subagent prompt shape instead of the main ContextBuilder stack.
   */
  subagentContext?: {
    agentPrompt: string;
    userInstructions?: ResolvedUserInstructions;
  };
  outputStyle?: OutputStylePromptConfig;
  agentName?: string; // Default: "pixcode-agent"
  workingDirectory?: string; // Required for context builder
  /** The additional directory for this run is only used for environment prompt display and does not participate in configuration discovery or persistence. */
  additionalDirectories?: readonly string[];
  /**
   * The actual workspace path passed in by the caller is used for session persistence and local identity recovery.
   * File and command execution still only use the normalized workingDirectory.
   */
  workspacePath?: string;
  /** Only used for persistence isolation; files and command execution still use workingDirectory. */
  workspaceIdentity?: WorkspaceId;
  /**
   * The key of the workspace to which the session belongs: `workspace_key` called by the MCP tool, the official MCP authorization header sent to the Host
   * Requests are made with it as the identity. managed worktree session = project, not equal to working directory (docs/git/worktree.md §9.3);
   * The default is workspaceIdentity || working directory.
   */
  workspaceKey?: string;
  /**
   * The directory used to derive the project identity (permission project_id, project memory directory). Managed worktree sessions mapped back to
   * The corresponding path in the source repository inherits the same rules as Hook Trust (docs/git/worktree.md §6.6.3); default = workspace root.
   */
  projectDirectory?: string;
  envInfo?: EnvInfo; // Optional, will be auto-detected if not provided
  /**
   * YYYY-MM-DD, parsed by adapter by default. Only used for usage statistics of ContextBuilder date range;
   * The date announcements seen by the model are always based on the runtime clock (please inject `now` for a fixed date).
   */
  currentDate?: string;
  userInstructions?: UserInstructionsOptions; // P1: AGENTS.md
  projectContext?: ProjectContext; // P2: auto-detected if not provided
  skillMetadataBudget?: number;
}

export interface ResumeSessionOptions {
  /** Abort cold-resume admission wait; will not forge Workspace Hook review decisions. */
  abortSignal?: AbortSignal;
  traceContext?: TraceContext;
  /** Cold recovery of the call-level materialized results provided by the caller; does not enter the life cycle cache, and is re-read according to the return value after patching. */
  persistedMessages?: MessageWithParts[];
  /**
   * The mode parsed by this invocation. Explicit --mode and headless default yolo are both call-level overrides.
   * Must be higher than the historical session mode; when interactive resume is not specified, it remains undefined to allow the historical mode to take effect.
   */
  modeOverride?: CollaborationMode;
  /**
   * The complete execution status (mode and plan) calculated by the caller covers the historical mode and placement execution status. Pass in when subsession resumes:
   * The child session mode must be recalculated based on the current state of the parent session and cannot be inherited from the mode when the child session was placed.
   */
  executionStateOverride?: ExecutionState;
}

export interface MainTurnCacheHitAggregate {
  requestCount: number;
  totalInputTokens: number;
  totalCacheReadTokens: number;
  totalCacheWriteTokens: number;
}

export type BackgroundTaskNotificationSealReason = "subagent_terminal" | "subagent_cancelled";

export interface SealBackgroundTaskNotificationsInput {
  reason: BackgroundTaskNotificationSealReason;
  traceContext?: TraceContext;
}

export interface PendingModelChangeTimeline {
  createdAt: number;
  fromModel?: ModelSelection;
  fromModelLabel?: string;
  requestId: string;
  toModel: ModelSelection;
  toModelLabel: string;
}

export interface EnqueueSubagentMessageInput {
  responseId: string;
  agentId: string;
  agentType: string;
  childSessionId: SessionId;
  childToolCallId: string;
  parentToolCallId?: string;
  summary: string;
  message: string;
  traceContext: TraceContext;
}

export interface MemoryRuntimeConfig {
  cliStorageRoot?: string;
  enabled?: boolean;
  /** Whether to schedule automatic Extraction after the Main turn is successful; the default is true. */
  extractionEnabled?: boolean;
  storageRoot?: string;
  use?: boolean;
  workspaceIdentity?: string;
}

export type McpStartupPolicy = "blocking" | "background";

export interface AgentRuntimeDeps {
  /** Read-only directory entry; memory must be read synchronously and no I/O is performed during the request collection phase. */
  getAgentDefinitions?: GetAgentDefinitions;
  /** New parent context is read once; child executions must not inherit this loader. */
  loadAgentDefinitions?: LoadAgentDefinitions;
  agentTelemetry?: AgentExecutionTelemetryPort;
  agentTelemetryCausation?: AgentTelemetryCausation;
  agentTelemetryCausationMode?: "child" | "linked_root";
  appVersion?: string;
  eventStore: SessionEventStorePort;
  sessionStore?: SessionStorePort;
  sessionMailboxPort?: SessionMailboxPort;
  modelFactory: RuntimeModelFactory;
  /** Optional hosting capability: parses explicit intent for future execution; not used to modify frozen Models. */
  resolveEffectiveModelSelection?: (selection: ModelSelection) => EffectiveModelSelectionResult;
  modelIoDir?: string;
  providerRuntimeHeadersPort?: ProviderRuntimeHeadersPort;
  /** Reply language source: Host's reply language setting is only injected into the main thread; if it is not set, it is null (the runtime will send a clear announcement), and when the read fails, it will reject (the runtime will skip this announcement). See docs/i18n/agent-reply-language.md. */
  readReplyLanguage?: (input: {
    sessionId: SessionId;
    signal?: AbortSignal;
    traceContext: TraceContext;
  }) => Promise<string | null>;
  permissionService?: PermissionService;
  permissionBroker?: PermissionBrokerPort;
  toolScheduler?: ToolScheduler;
  toolRegistry?: ToolRegistry;
  toolExecutor?: ToolExecutor;
  hookRunner?: HookRunner;
  workspaceHookAdmission?: WorkspaceHookRuntimeAdmissionPort;
  workspaceHookSnapshot?: WorkspaceHookBundleSnapshot;
  executionPort?: ExecutionPort;
  /** browser-use control port; transparently transmitted to ToolExecutionContext.browserControlPort for use by node_repl. */
  browserControlPort?: BrowserControlPort;
  fileSystemPort?: FileSystemPort;
  httpClientPort?: HttpClientPort;
  imageProcessorPort?: ImageProcessorPort;
  pdfDocumentPort?: PdfDocumentPort;
  skillPort?: SkillPort;
  /** The borrowed port returned by the child factory is self-tagged; the historical parentSessionId does not determine connection ownership. */
  mcpPort?: McpPort;
  mcpConfigurationSource?: McpConfigurationSource;
  mcpToolCatalogPort?: McpToolCatalogPort;
  /**
   * MCP startup strategy, explicitly passed in from the entrance, default blocking: the first request waits until all servers are started.
   * The background only uses tools that cache hits the ready server, and the other servers will take effect on the next normal request after they are ready.
   */
  mcpStartupPolicy?: McpStartupPolicy;
  subagentPort?: SubagentPort;
  coordinatorResponsePort?: CoordinatorResponsePort;
  /** The port for workflow actors to submit final results; it exists as a registration gate for the submit_result tool. */
  workflowSubmitPort?: WorkflowSubmitPort;
  /**
   * mono subagent typed `submit_result`: The tool declaration registered while present is `{ result: <this schema> }` rather than
   * Any JSON. Only change
   * Provider visible declarations and strict qualifications; handler, permissions, and termination semantics are the same as when workflowSubmitPort is present alone.
   * Ignore if there is no port (the port is the registration gate).
   */
  workflowSubmitSchema?: JsonSchema;
  /**
   * Workflow actor escalates the port that blocks the problem; there is a registration gate that acts as an escalate tool. The same injection method and the same gate as workflowSubmitPort.
   */
  workflowEscalatePort?: WorkflowEscalatePort;
  /**
   * Workflow actor's WebSearch budget per ask (count and reset attributed to driver). Absence means no limit,
   * Therefore, the main session and Agent subagents are not affected.
   */
  webSearchBudget?: WorkflowWebSearchBudgetPort;
  /**
   * Process-level admission port for model requests: when present
   * Each model request attempts to get a ticket through it; along with the calling context to the adapter. dwf actor runtime takes driver's per-actor
   * Packaging (subject to gate constraints), the main runtime takes the manager's observer (only feeds signals); in its absence, there is no gate.
   */
  modelRequestAdmission?: ModelRequestAdmission;
  /**
   * The access port factory of the main agent subagent (`Agent` tool): called with the **current** parent sessionId when deriving the subagent,
   * The result is the `modelRequestAdmission` of the child runtime (subject to gate constraints, subagents of the same parent session share a queue).
   * In its absence, the child runtime inherits the parent's `modelRequestAdmission`.
   */
  subagentModelRequestAdmission?: (parentSessionId: string) => ModelRequestAdmission;
  onOffPeakLifecycleEvent?: (
    event: import("./off-peak/lifecycle.js").OffPeakLifecycleEvent,
  ) => void;
  workflowPort?: WorkflowPort;
  /** The submission/observation/cancellation port of workflow run; if it exists, CreateWorkflow will be started, if it is absent, it will return to the placeholder diagnosis. */
  dynamicWorkflowRunPort?: DynamicWorkflowRunPort;
  dynamicWorkflowSnippetPort?: DynamicWorkflowSnippetPort;
  /** Model directory port; if it is absent, ListModels will report that the capability is absent, and the subagent_model of CreateWorkflow will be rejected. */
  modelCatalogPort?: ModelCatalogPort;
  runtimeTaskRegistry?: RuntimeTaskRegistry;
  artifactStore?: ToolArtifactStorePort;
  sessionControl?: SessionControlBinding;
  automationPort?: AutomationPort;
  offPeakPort?: OffPeakPort;
  topicResourcePort?: TopicResourcePort;
  pluginDiscoveryPort?: PluginDiscoveryPort;
  contextSourcePort?: ContextSourcePort;
  eventSink?: SessionEventSink;
  logger?: Logger;
  traceContext?: TraceContext;
  contextBuilder?: ContextBuilder; // Optional, will be created from config
  now?: () => Date;
  isRemoteWorkspace?: () => boolean;
  memoryRoot?: string;
}

export interface RuntimeModelFactoryInput {
  selection: ModelSelection;
  /** Only bound to the Model created this time, and does not enter the public ModelRequest or Session persistence. */
  requestDependencies?: ModelRequestDependencies;
}

export type RuntimeModelFactory = (input: RuntimeModelFactoryInput) => Model;

/**
 * Provider runtime headers port for protocol clients.
 *
 * The sessionId entered as a parameter must be routed to the session held by the client. The ledger identity of the child runtime cannot
 * Used directly for client requests, otherwise the client cannot find the session and return a response, and the first model request will wait forever.
 * The child runtime derives ports through deriveChildClientPorts and routes requests to the client session bound to the parent port.
 */
export interface ProviderRuntimeHeadersPort {
  shouldRefreshBeforeModelRequest?(input: { providerId: string; modelId: string }): boolean;
  refreshBeforeModelRequest(input: {
    accountAccess?: PixCodeProviderAccountAccess;
    expectedAccountScope?: string;
    rejectedProjectTokenFingerprint?: string;
    abortSignal?: AbortSignal;
    modelId: string;
    providerId: string;
    reason: RequestVerificationReason;
    sessionId: SessionId;
    traceContext: TraceContext;
    turnId?: TurnId;
  }): Promise<{
    headersApplied: boolean;
    requestAuth?: ModelRequestAuth;
  }>;
}

export interface TurnResult {
  response: string;
  turnId: TurnId;
  traceId: TraceId;
  usage?: ModelUsageSummary;
  events: SessionEvent[];
  projection: SessionProjection;
}

/**
 * Execution constraints for standard Submission Selection. It does not carry Provider/Model static facts,
 * Nor will it become a second source of Session Selection.
 */
export interface ModelExecutionContext {
  offPeak?: { executionId: string; ticketId: string; providerErrorCode: string };
  /** Only current Turn skips automatic Project Memory Extraction; Session Memory configuration is not modified. */
  memoryExtraction?: "skip";
  selectionScope: "execution";
  /** Accept Session candidates fixed before accelerated input; only passed in memory with this command. */
  highspeedFallbackSelection?: ModelSelection;
  requestDependencies?: ModelRequestDependencies;
  subagents?: {
    foregroundModel: "submission";
    background: "deny" | "allow";
  };
  /**
   * When the Selection executed this time fails, the original model will be returned to the same Turn to continue running (the history of submissions will be retained, and only the subsequent requests will be replaced.
   * model) rather than having the entire round fail outright. The triggering condition must be declared by the initiator: `providerId` is limited to match only this round of execution
   * The provider pointed to by Selection, `rules` are matched in the order of declaration, the first hit determines the return reason, `providerErrorCode` is the default
   * Indicates any failure of this provider. core is not hard-coded by provider id, model name, or error text.
   * The return target first takes `target` (the initiator's submission selection when drawing cards, that is, the original session model), and then takes the session resident Session Selection copied before this round of admission;
   * When both cannot be parsed, there is no way to retreat and it fails with a true error.
   */
  selectionFallback?: {
    providerId: string;
    rules: Array<{
      reason: TurnExecutionModelFallbackReason;
      providerErrorCode?: string;
    }>;
    target?: ModelSelection;
  };
}

export interface ExecuteTurnOptionsBase {
  /** Memory background command ownership; does not enter canonical intent or persistence model default. */
  offPeakExecutionId?: string;
  executionSelection?: ModelSelection;
  abortSignal?: AbortSignal;
  browserAmbientContext?: {
    tabCount: number;
    currentUrl?: string;
  };
  continueActiveTargetAfterTurn?: boolean;
  displayInput?: string;
  /**
   * `input` From this index onwards is the engine text appended by the caller (dwf ask endnote/nudge). Only enter TurnStarted with users
   * Message metadata is provided for GUI collapse; model history, persistent text part is still full text (amend-resume's transcription copy is full text).
   */
  epilogueStart?: number;
  inputId?: string;
  intent?: TurnInputIntentMetadata;
  sharedContextRefs?: TurnInputIntentMetadata["sharedContextRefs"];
  queryId?: QueryId;
  inputSource?: SyntheticUserMessageSource;
  inputPresentation?: RuntimeInputPresentation;
  inputVisibility?: MessageVisibility;
  originMeta?: BackgroundResultOriginMeta;
  /** Only used to freeze the entire batch of causal sources of background notification batch, not for display. */
  backgroundSource?: BackgroundResultOriginMeta["backgroundSource"];
  /** Calculated by runtime command drain, indicating that the subagent background results have been consumed in this round. */
  backgroundSubagentResultConsumed?: boolean;
  /** Calculated by runtime command drain, indicating that dynamic-workflow run notifications (completion/question) have been consumed in this round. */
  workflowResultConsumed?: boolean;
  recordedInputMessageId?: MessageId;
  skipInputRecord?: boolean;
  skipUserPromptSubmitHooks?: boolean;
  targetId?: string;
  /** Tools hidden from the provider for the current turn only; does not modify the persistent tool surface of the session runtime. */
  toolDisallowlist?: readonly string[];
  traceContext?: TraceContext;
  /** The current Submission Selection is only used for this execution, and can be bound to request-by-request dependencies. */
  modelExecution?: ModelExecutionContext;
}

export type ExecuteTurnOptions = ExecuteTurnOptionsBase &
  import("@pixcode/contracts").TurnBackgroundAttribution;

/**
 * Call parameters for Core prompt admission. Bootstrap only provides input facts and expected delivery semantics,
 * The selection of start/queue is completed by the AgentRuntime atom holding the session state.
 */
export type PromptAdmissionOptions = ExecuteTurnOptions & {
  commandKind?: "sendText" | "sendGoalCommand" | "compact";
  delivery?: "auto" | "start_turn" | "steer_active_turn";
  expectedTurnId?: TurnId;
  /** Product queue semantics when busy; fallback queue by Core when attachment or unsteerable. */
  queueDelivery?: "guide" | "queue";
  /** Forced into FIFO; used to carry temporary running models that can only be installed in future independent turns. */
  requireQueue?: boolean;
  /** Internal calls such as queue promotion require admission to be idle, otherwise it will be rejected directly. */
  requireIdle?: boolean;
};

/** Composer edit mode writes back queued items (docs/ui/composer-edit-mode.md); optional field default = retain original value. */
export interface EditPendingInputOptions {
  pendingInputId: string;
  /**
   * Default = keep the original input and only change the configuration (applyQueueItemsConfig). Cannot be backfilled with projected text by the caller:
   * The projected text is normalized by genUi, and writing back will lose the context in the input.
   */
  newText?: string;
  /** The editor's lock must be held when carrying; the same call releases the lock after success. */
  editorId?: string;
  attachmentRefs?: NonNullable<TurnInputIntentMetadata["attachmentRefs"]>;
  attachments?: PendingTurnAttachment[];
  conversationQuotes?: TurnInputIntentMetadata["conversationQuotes"];
  modelSelection?: ModelSelection;
  mode?: TurnInputIntentMetadata["mode"];
  planEnabled?: boolean;
  /** User changed model: Highspeed cards frozen when joining a team can no longer overwrite the user's new selection. */
  dropHighspeed?: boolean;
}

/** editLocked = The item is locked by others and the caller does not hold the lock; lockLost = The lock declared by the caller no longer exists. */
export type EditPendingInputResult = "edited" | "missing" | "editLocked" | "lockLost";

export type LockPendingInputEditResult = "locked" | "missing" | "reserved" | "lockedByOther";

export type PromptAdmissionReceipt =
  | {
      kind: "started";
      completion: Promise<TurnResult>;
      turnId: TurnId;
    }
  | TurnSteerResult;

export type ActiveTargetLoopTrigger = "manual" | "user-prompt" | "task-notification";

export interface ContinueActiveTargetLoopOptions {
  abortSignal?: AbortSignal;
  inputId?: string;
  intent?: TurnInputIntentMetadata;
  traceContext?: TraceContext;
  trigger: ActiveTargetLoopTrigger;
  verifyBeforeFirstContinue?: boolean;
}

export interface ActiveForegroundExecutionState {
  controller: AbortController;
  disposeParentAbort: () => void;
  foregroundExecutionId: string;
  preserveQueueAutoDrainOnCancel: boolean;
}

export interface StopActiveForegroundExecutionOptions {
  expectedForegroundExecutionId?: string;
  preserveQueueAutoDrainOnCancel?: boolean;
  reason?: string;
}

export type StopActiveForegroundExecutionResult =
  | { kind: "stopped"; foregroundExecutionId: string }
  | { kind: "idle" }
  | { kind: "mismatch"; activeForegroundExecutionId: string };

export type ForegroundPromotionLeaseMode = "after-current" | "idle-only";

export interface ForegroundPromotionLeaseState {
  leaseId: string;
  promotedInputId: string;
}

export type AcquireForegroundPromotionLeaseResult =
  | { kind: "acquired"; leaseId: string }
  | { kind: "busy" }
  | { kind: "conflict"; leaseId: string };

export interface ActiveTurnInfo {
  kind: ActiveTurnKind;
  /** The inputId of this round (the same value of TurnStarted.inputId); the launch anchor point of workflow run is taken from here. */
  inputId?: string;
  queueLength: number;
  steerable: boolean;
  turnId: TurnId;
}

export interface WorkspaceRewindRestoredFile {
  action: "delete" | "restore";
  bytesWritten?: number;
  path: string;
}

export interface WorkspaceRewindResult {
  checkpoint?: CheckpointCreatedPayload;
  evaluation?: RewindTargetEvaluation;
  restoredFiles: WorkspaceRewindRestoredFile[];
  response: string;
  rewindId: string;
  strategy: RewindStrategy;
}

export type WorkspaceFileRewindAction = "restore" | "delete";

export type WorkspaceFileRewindUnsafeReason =
  | "checkpoint_missing"
  | "checkpoint_unreadable"
  | "external_modified"
  | "file_read_failed"
  | "unsupported_checkpoint";

export interface WorkspaceFileRewindSafeFile {
  action: WorkspaceFileRewindAction;
  operationCount: number;
  path: string;
  toolNames: string[];
}

export interface WorkspaceFileRewindUnsafeFile {
  currentHash?: string;
  expectedHash?: string;
  message?: string;
  operationCount: number;
  path: string;
  reason: WorkspaceFileRewindUnsafeReason;
  toolNames: string[];
}

export interface WorkspaceFileRewindIgnoredFile {
  operationCount: number;
  path: string;
  reason: "bash_ignored";
  toolNames: string[];
}

export interface WorkspaceFileRewindPreview {
  canApply: boolean;
  ignoredFiles: WorkspaceFileRewindIgnoredFile[];
  safeFiles: WorkspaceFileRewindSafeFile[];
  unsafeFiles: WorkspaceFileRewindUnsafeFile[];
}

export interface WorkspaceFileRewindApplyResult {
  applied: boolean;
  preview: WorkspaceFileRewindPreview;
  response: string;
}

export interface ConversationRewindResult {
  branchGeneration?: number;
  evaluation?: RewindTargetEvaluation;
  keptMessageCount: number;
  response: string;
  rewindId: string;
  strategy: RewindStrategy;
  targetMessageId: MessageId;
}

export interface WorkspaceForkResult {
  checkpoint?: CheckpointCreatedPayload;
  copiedMessageCount: number;
  forkedSessionId: SessionId;
  parentSessionId: SessionId;
  targetMessageId: MessageId;
  targetCheckpointId?: string;
  restoredFiles: WorkspaceRewindRestoredFile[];
  response: string;
}

/** V4 resolver fixed target product turn raw transcript segment. */
export type StableConversationForkTarget = StableForkTargetMetadata;

/** Explicit none or complete fork point goal/verifier snapshot; undefined does not belong to new data. */
export type StableConversationForkGoalBoundary = StableForkGoalBoundaryMetadata;

export type StableConversationForkChildMetadata = ForkChildSessionMetadata;

/**
 * Explicit forkAssistant puts the child session into another cwd (managed worktree,
 * docs/git/worktree.md §8.2). bootstrap is responsible for parsing and verification; core only writes to subsessions.
 */
export interface StableConversationForkTargetCwd {
  /** Child session cwd, also written to session.directory/path. workspaceID is inherited from the parent session (locally empty). */
  directory: string;
  /** Project ID used by permissions and memory: derived from cwd mapping back to the source warehouse path (§6.6.3), press cwd when mapping fails. */
  projectID: ProjectId;
  /** Append "worktree created" timeline fact after replication history. */
  worktreeCreation: WorktreeCreationFact;
}

export interface StableConversationForkOptions {
  forkedSessionId?: SessionId;
  /** Default = parent session cwd (old behavior). */
  targetCwd?: StableConversationForkTargetCwd;
  modelSelection?: ModelSelection;
  goalBoundary: StableConversationForkGoalBoundary;
  sourceCommandId: string;
  revisionAtDecision?: number;
  target: StableConversationForkTarget;
  traceContext?: TraceContext;
}

/** Create a hidden secondary screen child from the stable drop boundary of the parent session; do not copy the goal/queue/blocking running state. */
export interface SelectionSideChatCreateOptions {
  modelSelection?: ModelSelection;
  sourceCommandId: string;
  revisionAtDecision?: number;
  traceContext?: TraceContext;
}

export interface ConversationBeforeInputForkOptions {
  modelSelection?: ModelSelection;
  forkedSessionId?: SessionId;
  goalBoundary: StableConversationForkGoalBoundary;
  sourceCommandId: string;
  targetMessageId: MessageId;
  targetProductTurnId: string;
  targetTranscriptTurnId: string;
  initialInput: ForkCommitBundle["initialInput"];
  commandFact: ForkCommitBundle["commandFact"];
  traceContext?: TraceContext;
}

export interface WorkspaceCheckpointSummary {
  checkpointId: string;
  compactBoundaryId?: string;
  coveredByCompact?: boolean;
  createdAt: Date;
  diffRef?: string;
  fileCount?: number;
  messageId: MessageId;
  targetMessageId?: MessageId;
  toolMessageId?: MessageId;
  preview?: string;
  scope: RewindScope;
  snapshotRef: string;
}

export interface RuntimeTurnFileChangeEntry {
  afterContent?: string;
  beforeContent: string | null;
  fallbackAdditions: number;
  fallbackDeletions: number;
  path: string;
  toolNames: Set<string>;
  writeCount: number;
}

export type RuntimeTurnFileChangeMap = Map<string, RuntimeTurnFileChangeEntry>;

export interface CompactTimelineContext {
  operationId: string;
  messageId: MessageId;
  partId: PartId;
  trigger: CompactTrigger;
  phase: CompactPhase;
  compactReason: CompactReason;
  sourceCommandId?: string;
  startedAt: number;
  preCompactTokenCount?: number;
}

export interface ResumeSessionResult extends SessionHistoryHydrationResult {
  directory: string;
  /** Current recovery candidates: Only valid model identities are allowed for interface selection, which does not mean that the runtime has been bound. */
  modelSelection?: ModelSelection;
  /** Whether resume writes back the compact patching facts that cannot be fully reflected by the current materialization. */
  persistedMessagesReloadRequired: boolean;
  readFileStateRestoredCount: number;
  readFileStateSkippedUnreadableEditCount: number;
  traceId: TraceId;
}

export interface PermissionDecisionResult {
  allowed: boolean;
  reason?: string;
  modifiedInput?: unknown;
  permissionUpdates?: PermissionUpdate[];
}

export interface ExecuteToolsOptions {
  toolSearch?: ToolSearchExecutionContext;
  pluginDiscoveryUi?: boolean;
  /** Generate assistant replies for this batch of calls; the wait budget for unregistered MCP tools is shared by it. */
  responseId?: string;
  automationTurn?: boolean;
  automationId?: string;
  offPeakTurn?: boolean;
  signal?: AbortSignal;
  traceContext?: TraceContext;
  /** Only transparently transmitted to the Agent child currently waiting for turn synchronization. */
  subagentModelOverride?: import("@pixcode/contracts").SubagentRunOptions["modelOverride"];
  model?: Model;
  onBatchStart?: (toolCallIds: string[]) => Promise<void>;
}

export interface ExecuteToolsResult {
  results: ToolExecutionResult[];
  events: SessionEvent[];
}

export type ActiveTurnKind = "regular" | "compact" | "rewind";

export const INLINE_TEXT_ATTACHMENT_MAX_BYTES = 64 * 1024;

export const INLINE_MEDIA_ATTACHMENT_MAX_BYTES = 20 * 1024 * 1024;

export const MAX_IMAGE_ATTACHMENT_DIMENSION = 2000;

export interface ResolvedTurnAttachment {
  contentBlock: ModelMessageContentBlock;
  filename?: string;
  metadata: AttachmentStorageMetadata;
  mime: string;
  source?: FilePartSource;
  url: string;
}

export interface PreparedImageData {
  dataUrl: string;
  mediaType: string;
  metadata?: AttachmentStorageMetadata["image"];
}

export interface ActiveTurnSteeringState {
  kind: ActiveTurnKind;
  // When active turn is Stopped, goal reminder cannot be inserted into tool results that have not yet been closed.
  // deferral is only opened within the regular model/tool ​​loop, and is closed before materializing the pending when exiting the loop.
  goalStateChangeReminderDeferralOpen: boolean;
  pendingGoalStateChangeReminder?: {
    text: string;
  };
  pendingInputs: PendingTurnInput[];
  steerable: boolean;
  traceContext: TraceContext;
  turnId: TurnId;
  /** The inputId of this round (same origin as TurnStarted.inputId); the regular turn is recorded when beginActiveTurn. */
  inputId?: string;
}

export interface ActiveTurnStartReservation {
  kind: ActiveTurnKind;
  traceContext: TraceContext;
  turnId: TurnId;
}

export interface DrainedPendingInputDiagnostics {
  pluginDiscoveryUi?: boolean;
  injectedMessageIds: MessageId[];
  /** The atomic Submission configuration carried by the inline Guide itself; consumed by the next model-step boundary. */
  intent?: TurnInputIntentMetadata;
  latestMessageId: MessageId | undefined;
  pendingInputIds: string[];
  queryIds?: QueryId[];
  /** This drain has submitted the immutable entries of canonical history for synchronous advancement of turn-local query. */
  runtimeEntries: readonly RuntimeMessageEntry[];
  /** The tool hidden list attached to the input injected by this drain must continue to take effect on the next provider request. */
  toolDisallowlist?: readonly string[];
  /** At least one of the inputs taken out this time was steered by the user (`user_steer`); mailboxes, tool follow-up, and coordinators are not counted. */
  userSteered: boolean;
}

export interface ProviderContextUsageSnapshot {
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  contextUsageTokens?: number;
  inputTokens: number;
  messageCount: number;
  model: { providerId: Model["providerId"]; modelId: Model["modelId"] };
  outputTokens?: number;
  recordedAt: number;
  traceId: TraceId;
  turnId?: TurnId;
}

export interface RunModelTextRequestOptions {
  toolSearchEnabled?: boolean;
  abortSignal?: AbortSignal;
  assistantMessageId: MessageId;
  events: SessionEvent[];
  maxOutputTokens?: number;
  latestRealUserMessageIndex?: number;
  messages: ModelInputMessage[];
  /** The canonical source corresponding to messages by index, used only for local usage statistics. */
  sourceEntries?: readonly (RuntimeMessageEntry | undefined)[];
  /** All source entries (including attachments) corresponding to messages by index, only used for context composition statistics. */
  originEntries?: readonly (readonly RuntimeMessageEntry[])[];
  model: Model;
  onStreamSnapshot?: (snapshot: RuntimeModelStreamSnapshot) => void;
  onStreamReasoningDelta?: (text: string) => void;
  onStreamTextDelta?: (text: string) => void;
  onStreamToolCall?: (toolCall: ModelToolCall) => void;
  onModelNetworkStatus?: (event: ModelNetworkStatusEvent) => void;
  streamRecovery?: ModelStreamRecoveryStatus;
  tools: ModelToolContract[];
  traceContext: TraceContext;
}

export interface RuntimeModelStreamSnapshot {
  /** Contents of the current round (after the last server-side built-in tool); previous rounds are in providerToolRounds. */
  reasoning: ModelReasoningContentBlock[];
  text: string;
  /** Text chunks in arrival order in the current round; `text` is their direct concatenation. */
  textBlocks?: ModelTextContentBlock[];
  providerToolRounds?: readonly ProviderToolRound[];
}

export interface StreamedToolExecutionResult {
  input: Record<string, unknown>;
  ledgerRecorded?: boolean;
  partID: PartId;
  result: ToolExecutionResult;
  toolCallId: ToolCallId;
}

export interface RuntimeModelTextResult {
  contextUsageBreakdown?: ContextUsageBreakdownItem[];
  finishReason: string;
  providerMetadata?: Record<string, unknown>;
  reasoning?: ModelReasoningContentBlock[];
  text: string;
  /** Last round of text chunks in arrival order; `text` is a direct concatenation of them. Write and play back as old data when missing. */
  textBlocks?: ModelTextContentBlock[];
  toolCalls?: ModelToolCall[];
  /** The previous rounds cut out by the server's built-in tool; text/reasoning only retains the last round. */
  providerToolRounds?: ProviderToolRound[];
  usage: ModelUsage;
  /** The result comes from the retry after the signature is repaired. SignedReasoningReset must be recorded when submitting the assistant. */
  signedReasoningReset?: boolean;
}

export type ParsedRewindCommand =
  | {
      action: "apply";
      targetCheckpointId?: string;
    }
  | {
      action: "fork";
      targetCheckpointId?: string;
    }
  | {
      action: "cascade-message";
      scope: RewindScope;
      targetMessageId: MessageId;
    }
  | {
      action: "message";
      scope: RewindScope;
      targetMessageId: MessageId;
    }
  | {
      action: "status";
    };

export type ContextUsageTokenMethod = "estimated" | "provider_count" | "proportional_estimate";

export type ContextUsageConfidence = "high" | "medium" | "low";

export interface ContextUsageMetric {
  chars: number;
  confidence: ContextUsageConfidence;
  tokenMethod: ContextUsageTokenMethod;
  tokenizer: string;
  tokens: number;
}

export interface ContextUsageCategory extends ContextUsageMetric {
  name: string;
  percentTokens: number;
  source:
    | "system_prompt"
    | "meta_user_context"
    | "skills"
    | "tool_prompt"
    | "system_tool_schemas"
    | "mcp_tool_schemas"
    | "messages";
}

export interface ContextUsageToolDetail extends ContextUsageMetric {
  name: string;
  readOnly?: boolean;
  serverName?: string;
  sideEffectScope?: string;
  source: "system_tool" | "mcp_tool";
}

export interface ContextUsageSkillDetail extends ContextUsageMetric {
  name: string;
  path: string;
  scope: string;
  source: string;
}

export interface ContextUsageMessageRoleBreakdown extends ContextUsageMetric {
  count: number;
  role: string;
}
