import type { McpConfigSourceRegistry } from "@pixcode/adapters/mcp";
import type { SkillCatalogSourceRegistry } from "@pixcode/adapters/skills/catalog";
import type { OfficialPluginPreparation } from "./bundled-plugins.js";
import type { OfficialCommandSessionObserver } from "../official-command-endpoint/index.js";
import type { AiSdkModelAdapter } from "@pixcode/adapters/model";
import type { SessionControlBinding } from "@pixcode/core/session-control";
import type {
  AgentTelemetryRuntimeOwner,
  AutomationPort,
  PluginDiscoveryPort,
  BackgroundTaskCancelResult,
  BrowserControlPort,
  CollaborationMode,
  ContextSourcePort,
  DynamicWorkflowRunArtifact,
  DynamicWorkflowRunArtifactBytes,
  DynamicWorkflowRunArtifactItemsResult,
  DynamicWorkflowRunEventsResult,
  DynamicWorkflowRunProgressPayload,
  DynamicWorkflowRunResumeResult,
  DynamicWorkflowRunSessionSummary,
  DynamicWorkflowRunWorkspaceNode,
  DynamicWorkflowRunWorkspaceNodeResult,
  ExecutionPort,
  ExecutionShellSelection,
  FileSystemPort,
  GoalStatus,
  HttpClientPort,
  ImageProcessorPort,
  InputDelivery,
  InputHistoryEntry,
  InputHistoryKind,
  InputHistoryStorePort,
  LoggerFactory,
  McpListResourceTemplatesResult,
  McpListResourcesResult,
  McpPort,
  McpReadResourceResult,
  McpServerStatus,
  McpToolCallResult,
  McpToolCatalogPort,
  MessageWithParts,
  ModelSelection,
  ModelToolCall,
  ModelUsage,
  OffPeakPort,
  TopicResourcePort,
  PdfDocumentPort,
  PermissionBrokerPort,
  PluginPort,
  PluginLoadOutcome,
  PluginMetadata,
  PluginReferenceCatalog,
  ProviderEndpointRoutingPort,
  QueryId,
  SessionEvent,
  SessionEventSink,
  SessionEventStorePort,
  SessionGoal,
  SessionId,
  SessionMailboxPort,
  SessionStorePort,
  SkillLoadOutcome,
  SkillPort,
  SupportedLocale,
  TodoItem,
  ToolArtifactReadResult,
  ToolArtifactStorePort,
  TraceContext,
  TurnId,
  TurnInputIntentMetadata,
  TurnSteerResult,
  UiLocale,
  UiThemePreference,
  WorkflowEvent,
  WorkflowRunListItem,
  WorkspaceHookPolicy,
  PendingInputEditLock,
} from "@pixcode/contracts";
import type {
  AgentRuntime,
  AgentRuntimeConfig,
  AmendWorkflowRunSettingsInput,
  AmendWorkflowRunSettingsResult,
  EditPendingInputOptions,
  EditPendingInputResult,
  ExecuteTurnOptions,
  ExpertWorkflowCommandResult,
  LockPendingInputEditResult,
  McpAppProvidedToolDefinition,
  McpAppProvidedToolExecutor,
  McpStartupPolicy,
  ModelExecutionContext,
  PresentationSurface,
  AgentRuntimeDeps,
  ProviderRuntimeHeadersPort,
  ResumeSessionResult,
  StartSavedWorkflowRunResult,
  TurnAttachment,
  TurnResult,
  WorkflowAgentRunner,
  WorkspaceCheckpointSummary,
  WorkspaceForkResult,
  WorkspaceGenerateTextInput,
  WorkspaceHookPolicyProvider,
  WorkspaceHookReviewTarget,
} from "@pixcode/core";
import type {
  BackgroundBashOutputResult,
  SubagentRuntimeConfig,
  PixCodeModelOption,
  PixCodeToolExecResource,
} from "@pixcode/shared";
import type { McpAppsToolVisibility } from "@pixcode/shared/mcp-apps";
import type { EffectiveModelSelectionResult } from "@pixcode/shared/model-selection";
import type {
  WorkspaceHookReviewDecision,
  WorkspaceHookTrustRevokeTarget,
} from "@pixcode/shared/pixcode-protocol-v4";
import type { ModelProviderSourceTitle } from "../model-config.js";
import type { PixCodeInstalledPluginData } from "../plugins.js";
import type { SessionTranscriptMessage } from "../session-transcript.js";
import type { NodeReplBrowserBroker } from "./node-repl-browser-broker.js";
import type { ProviderRegistryModelSource } from "./provider-registry-model-runtime.js";
import type { WorkspaceHookReviewCommandResult } from "./workspace-hook-review-controller.js";
export type { PixCodeModelOption } from "@pixcode/shared";

export interface WorkspaceHookReviewHostContext {
  taskId: string;
  runId: string;
  workspaceLabel: string;
  remoteSessionId?: string;
}

export type RespondWorkspaceHookReviewInput = WorkspaceHookReviewTarget & {
  decision: WorkspaceHookReviewDecision;
};

export type ToggleWorkspaceHookReviewItemInput = WorkspaceHookReviewTarget & {
  reviewItemId: string;
  enabled: boolean;
};

export type RevokeWorkspaceHookTrustInput =
  | (WorkspaceHookReviewTarget & { reviewItemIds: string[] })
  | WorkspaceHookTrustRevokeTarget;

/** New Sessions can use the Environment default selection; restored Sessions are allowed to remain unbound and do not add the default model. */
export type PixCodeAppRuntimeConfigInput = AgentRuntimeConfig;

export interface PixCodeAppOptions {
  /** Standalone CLI's configuration menu edit input defaults; other assemblies retain explicit Session configuration semantics. */
  modelSelectionMode?: "cli-default";
  /** Enabled only for standalone TUI/headless entries; must not be specified by model or project configuration. */
  standaloneSessionControl?: boolean;
  /** Host is passed in when the running instance is created and is not refreshed during operation. */
  additionalDirectories?: readonly string[];
  /**
   * The external key of the workspace to which the session belongs (Hook Trust admission, audit request, etc.). Managed worktree session
   * Belongs to the project workspace, the key is different from the working directory (docs/git/worktree.md §7.3); the default is the remote identity
   * Priority, otherwise working directory.
   */
  workspaceKey?: string;
  sessionId?: SessionId;
  resume?: boolean;
  version?: string;
  traceContext?: TraceContext;
  runtimeConfig?: PixCodeAppRuntimeConfigInput;
  /**
   * The agent process of stdio protocol mode is started by Electron host, and the model service needs to see the electron source.
   * Ordinary CLI does not pass, continue to use the cli default value.
   */
  sourceTitle?: ModelProviderSourceTitle;
  /** Read the local Host source document; keep the startup configuration if this capability is not available. */
  readSubagentRuntimeConfig?: (input: {
    signal: AbortSignal;
    traceContext: TraceContext;
  }) => Promise<SubagentRuntimeConfig>;
  eventStore?: SessionEventStorePort;
  sessionStore?: SessionStorePort;
  sessionMailboxPort?: SessionMailboxPort;
  inputHistoryStore?: InputHistoryStorePort;
  modelAdapter?: AiSdkModelAdapter;
  /** Registry owned by the Worker process; App only borrows it and is not responsible for releasing it. */
  providerRegistry: ProviderRegistryModelSource;
  resolveEffectiveModelSelection?: (selection: ModelSelection) => EffectiveModelSelectionResult;
  /** The default selection of Environment used by new Sessions; only participates in initialization when there is no explicit runtime modelSelection. */
  configuredDefaultModelSelection?: ModelSelection;
  modelIoFullRetentionEnabled?: boolean;
  /** The same process embedded host can inject the complete borrowed process-level Owner; the Endpoint configuration must not override it. */
  telemetryOwner?: AgentTelemetryRuntimeOwner;
  providerEndpointRoutingPort?: ProviderEndpointRoutingPort;
  /**
   * Provider runtime headers port: The main runtime reports its own session every time it is called; the child runtime always reports to the parent
   * runtime takes the derived instance.
   */
  providerRuntimeHeadersPort?: ProviderRuntimeHeadersPort;
  /** Reply language source: Read reply language settings from Host. Only given to the main runtime; defaults when there is no Host (TUI/headless). */
  readReplyLanguage?: AgentRuntimeDeps["readReplyLanguage"];
  loggerFactory?: LoggerFactory;
  officialPluginRoots?: string[];
  pluginStorageRoot?: string;
  /** Borrow process-level plug-in readiness status; App is not responsible for closing. */
  pluginPreparation?: OfficialPluginPreparation;
  pluginDiscovery?: PluginPort;
  executionPort?: ExecutionPort;
  /**
   * Official command endpoint (technical solution 5.8): Returns the endpoint address and token to be brought by the Bash/tool ​​sub-process of this session.
   * The workspace is the workspace of this session. When the endpoint gets the identity header, the host is routed accordingly; the observer receives the facts observed by the endpoint for this session.
   * Injected by the protocol host; by default, the CLI of the official plug-in cannot obtain the identity.
   */
  officialCommandEnv?: (
    sessionId: string,
    workspace: { workspacePath: string; workspaceIdentity?: string },
    observer?: OfficialCommandSessionObserver,
  ) => Promise<Record<string, string>>;
  /** Resource telemetry bypass; injected by the protocol host, shared by the execution adapter of the main task and workflow. */
  onToolExecResource?: (sample: PixCodeToolExecResource) => void;
  /** browser-use control port; node_repl's agent.browsers.* is available after injection. Not available by default. */
  browserControlPort?: BrowserControlPort;
  /** Process-level node_repl Browser broker that can be injected by the protocol host; by default, the app builds and owns it. */
  nodeReplBrowserBroker?: NodeReplBrowserBroker;
  fileSystemPort?: FileSystemPort;
  httpClientPort?: HttpClientPort;
  imageProcessorPort?: ImageProcessorPort;
  pdfDocumentPort?: PdfDocumentPort;
  artifactStore?: ToolArtifactStorePort;
  contextSourcePort?: ContextSourcePort;
  /** Only protocol host injection; the normal CLI does not load the built-in visualize skill. */
  includeVisualize?: boolean;
  skillPort?: SkillPort;
  mcpPort?: McpPort;
  /** Process-level catalog injected by protocol host; does not hold live MCP client. */
  mcpToolCatalogPort?: McpToolCatalogPort;
  /** Process-level MCP configuration source registry injected by protocol host; by default, each app creates a private configuration source. */
  mcpConfigSourceRegistry?: McpConfigSourceRegistry;
  /** The process-level Skill real-time directory registry injected by the protocol host; by default, each app creates a private directory. */
  skillCatalogSourceRegistry?: SkillCatalogSourceRegistry;
  /** MCP startup policy, the entrance is explicitly passed in; default blocking. The interactive portal passes background. */
  mcpStartupPolicy?: McpStartupPolicy;
  /** Provided by the host per-app lease; the output port is owned by the app. */
  mcpPortFactory?: (input: { workingDirectory?: string }) => McpPort;
  permissionBroker?: PermissionBrokerPort;
  eventSink?: SessionEventSink;
  onOffPeakLifecycleEvent?: (event: import("@pixcode/shared").OffPeakLifecycleNotification) => void;
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform | string;
  projectConfigPath?: string;
  skipUserConfig?: boolean;
  userConfigPath?: string;
  uiDetectedLocale?: string | null;
  uiLocale?: UiLocale;
  onWorkflowEvent?: (event: WorkflowEvent) => void | Promise<void>;
  /** Trusted launch assembly, cannot be populated from project configuration or model input. */
  sessionControl?: SessionControlBinding;
  automationPort?: AutomationPort;
  offPeakPort?: OffPeakPort;
  topicResourcePort?: TopicResourcePort;
  pluginDiscoveryPort?: PluginDiscoveryPort;
  /** Parsed once when the first real user executes or cold-resume fallback, and then cached by the app life cycle. */
  resolveInitialBashShellSelection?: () => Promise<ExecutionShellSelection | undefined>;
  /** Trusted embedder policy; workspace/project files cannot populate this field. */
  workspaceHookPolicy?: WorkspaceHookPolicy;
  /** Protocol Host-owned provider shared by session Runtime and no-session Settings pretrust. */
  workspaceHookPolicyProvider?: WorkspaceHookPolicyProvider;
  /** Rollout gate; false keeps project Hooks hard-blocked and does not read Trust records. */
  workspaceHookTrustEnabled?: boolean;
  /** Presence means this owner Host supports the dedicated Workspace Hook review route. */
  workspaceHookReviewHost?: WorkspaceHookReviewHostContext;
}

export interface SubmitPromptOptionsBase {
  traceContext?: TraceContext;
  abortSignal?: AbortSignal;
  inputId?: string;
  queryId?: QueryId;
  intent?: TurnInputIntentMetadata;
  sharedContextRefs?: TurnInputIntentMetadata["sharedContextRefs"];
  onEvent?: (event: SessionEvent) => void | Promise<void>;
  /** Internal admission observation point: It only means that the runtime sink sees TurnStarted, but it does not mean that the projection has been applied. */
  onTurnStartedObserved?: (event: SessionEvent) => void;
  /** Only the current turn is removed from the provider tool list; the session runtime is not permanently changed. */
  toolDisallowlist?: readonly string[];
  /** The App only reads the provided provider-only IAB environment status and does not enter the UI transcript. */
  browserAmbientContext?: ExecuteTurnOptions["browserAmbientContext"];
  /** Single execution constraint for standard Selection; does not enter Session Selection or persistence. */
  modelExecution?: ModelExecutionContext;
}

export type SubmitPromptOptions = SubmitPromptOptionsBase &
  import("@pixcode/contracts").TurnBackgroundAttribution;

export type PrepareUserExecutionBoundary = (
  options?: Pick<SubmitPromptOptions, "abortSignal" | "traceContext">,
) => Promise<void>;

export interface SteerTurnOptions {
  inputId?: string;
  queryId?: QueryId;
  expectedTurnId?: TurnId;
  commandKind?: "sendText" | "sendGoalCommand" | "compact";
  /** Delivery semantics: queue=cut a new round when consuming; guide=inline the current round. Default queue. */
  delivery?: "guide" | "queue";
  intent?: TurnInputIntentMetadata;
  attachments?: TurnAttachment[];
  /** The current queued/guide input tool name is not exposed to the provider when consuming. */
  toolDisallowlist?: readonly string[];
  onEvent?: (event: SessionEvent) => void | Promise<void>;
  traceContext?: TraceContext;
}

export type SendInputOptions = SubmitPromptOptions & {
  inputId?: string;
  delivery?: InputDelivery;
  /** Product guide/queue intent of sendText; whether busy is still determined by Core admission. */
  queueDelivery?: "guide" | "queue";
  /** Highspeed and other inputs that must be deferred to independent turns remain queued even if they become idle at admission. */
  requireQueue?: boolean;
  requireIdle?: boolean;
  expectedTurnId?: TurnId;
  commandKind?: "sendText" | "sendGoalCommand" | "compact";
  /**
   * Opt-in for surfaces that render native quiz/flashcard directives: route quiz-like input
   * through the Visualize skill before the model answers. Off for terminal and other surfaces
   * that cannot display cards.
   */
  nativeInteractiveRouting?: boolean;
};

export interface UserPromptInput {
  text: string;
  attachments?: TurnAttachment[];
}

export type PromptInput = string | UserPromptInput;

export type SendInputResult =
  | {
      /** Core has completed admission; completion is only for life cycle cleanup, not ACK waiting boundary. */
      completion: Promise<TurnResult>;
      kind: "started_turn";
      turnId: TurnId;
    }
  | TurnSteerResult;

export interface ResumeOptions {
  abortSignal?: AbortSignal;
  traceContext?: TraceContext;
  onEvent?: (event: SessionEvent) => void | Promise<void>;
  /** The call-level materialized results of the same cold recovery are not entered into the app life cycle cache. After compact is patched, it must be refreshed according to the return value. */
  persistedMessages?: MessageWithParts[];
}

export interface PixCodePluginSetResult {
  enabled: boolean;
  path: string;
  plugin: PluginMetadata;
}

export interface PixCodePluginUninstallResult {
  // null means that the plugin id is currently not installed (idempotent no-op), and the caller will prompt "not installed" accordingly.
  removed: PixCodeInstalledPluginData | null;
}

export interface SetLocaleResult {
  configPath: string;
  locale: SupportedLocale;
  previousLocale: SupportedLocale;
  requestedLocale: UiLocale;
  traceId: TraceContext["traceId"];
}

export interface PixCodeApp {
  readonly sessionId: SessionId;
  readonly traceId: string;
  readonly runtime: AgentRuntime;
  respondWorkspaceHookReview(
    input: RespondWorkspaceHookReviewInput,
  ): Promise<WorkspaceHookReviewCommandResult>;
  toggleWorkspaceHookReviewItem(
    input: ToggleWorkspaceHookReviewItemInput,
  ): Promise<WorkspaceHookReviewCommandResult & { request?: unknown }>;
  revokeWorkspaceHookTrust(
    input: RevokeWorkspaceHookTrustInput,
  ): Promise<WorkspaceHookReviewCommandResult>;
  /** Soft access control: Open the audit flow on demand, and it is safe no-op when there are no pending items. */
  requestWorkspaceHookReview(input: {
    workspaceIdentity: string;
    bundleDigest: string;
  }): Promise<WorkspaceHookReviewCommandResult>;
  /**
   * Trust store coordinator of this session after placement
   * The memory image is not automatically updated (per-session, only loaded once when created). Settings without task
   * After pretrust authorization is successful, the server will call this method one by one according to the workspace and reload the file into
   * coordinator and resend the admission status, otherwise the trusted Hook will continue to be rejected and the banner will not be refreshed.
   */
  reloadWorkspaceHookTrust(): Promise<void>;
  /** Set the prompt to update the session in the same workspace after authorization is placed; no automatic connection will be made. */
  reloadWorkspaceMcpTrust?(): Promise<void>;
  close?(): Promise<void>;
  getMode(): CollaborationMode;
  getModel(): string;
  /** The current-only protocol snapshot reads the current Registry model exactly, avoiding enumeration of the entire directory. */
  getCurrentModelOption?(): PixCodeModelOption | undefined;
  /** Read-only Registry metadata; options are not required to be complete, and execution models are not bound. */
  getModelOption?(selection: ModelSelection): PixCodeModelOption | undefined;
  getLocale(): SupportedLocale;
  getTheme(): UiThemePreference;
  getDefaultThoughtLevel(): string | undefined;
  getThoughtLevel(): string | undefined;
  loadSessionTranscript(): Promise<SessionTranscriptMessage[]>;
  readSubagents(input?: {
    endedCursor?: string;
    endedLimit?: number;
  }): Promise<import("@pixcode/shared").PixCodeSessionSubagentsResult>;
  readSubagentTranscript(
    childSessionId: string,
  ): Promise<import("./subagent-observation.js").SubagentTranscriptSnapshot>;
  readTodos(): Promise<TodoItem[]>;
  readTarget(): Promise<SessionGoal | null>;
  setCustomSessionTitle(input: { title: string; traceContext?: TraceContext }): Promise<void>;
  readToolResultArtifact(uri: string): Promise<ToolArtifactReadResult>;
  /** After chunk transaction commit, the complete binary atomic is stored in the session artifact store. */
  writePromptAttachment(input: {
    fileName: string;
    mime: string;
    bytes: Uint8Array;
  }): Promise<{ ref: string }>;
  /** Sent image/video preview: Read the artifact or actual path within the owning session's runtime. */
  readPromptAttachment(input: {
    ref: string;
    mime: string;
    maxBytes: number;
    messageId?: string;
    attachmentIndex?: number;
  }): Promise<{ bytes: Uint8Array; mediaType: string }>;
  /** Share only read userInput attachment metadata during the selection phase; the full content is not read. */
  statPromptAttachment?(input: {
    ref: string;
    mime: string;
    messageId?: string;
    attachmentIndex?: number;
  }): Promise<{ totalBytes: number; mediaType: string; mtimeMs?: number }>;
  /** Desktop local sent video: parse artifact-first local playback source; otherwise keep reading in slices. */
  resolvePromptAttachmentPreviewSource(input: {
    ref: string;
    mime: string;
    messageId?: string;
    attachmentIndex?: number;
  }): Promise<{ kind: "local_path"; path: string; mediaType: string } | { kind: "chunked" }>;
  setTarget(input: {
    objective: string;
    /** The original goal command submitted by the user; target still only contains objective, and the chat line is displayed according to this text. */
    displayText?: string;
    status?: GoalStatus;
    tokenBudget?: number | null;
    intent?: TurnInputIntentMetadata;
  }): Promise<SessionGoal>;
  updateTargetStatus(status: GoalStatus): Promise<SessionGoal | null>;
  clearTarget(): Promise<boolean>;
  continueActiveTarget(options?: SubmitPromptOptions): Promise<TurnResult | null>;
  recordInputHistory(
    input: PromptInput,
    kind?: InputHistoryKind,
  ): Promise<InputHistoryEntry | null>;
  recallPreviousInputHistory(skip?: number): Promise<InputHistoryEntry | null>;
  listModels(): PixCodeModelOption[];
  listThoughtLevels(): string[];
  listPlugins(): Promise<PluginLoadOutcome>;
  setPluginEnabled(plugin: string, enabled: boolean): Promise<PixCodePluginSetResult>;
  uninstallPlugin(plugin: string): Promise<PixCodePluginUninstallResult>;
  /**
   * Session frozen Plugin identity catalog.
   * It is built once by the resolveStartupPlugins result when the App is created, and is read-only after that;
   * When `plugins/referenceCatalog` contains sessionId, this is used as the session authority.
   */
  getPluginReferenceCatalog(): PluginReferenceCatalog;
  /** The AgentRuntime Skill of the current Session discovers a snapshot; it is rediscovered after cold recovery and rebuilding the runtime. */
  getSkillCatalog(): Promise<SkillLoadOutcome>;
  listMcpServers(): Promise<Record<string, McpServerStatus>>;
  connectMcpServer(name: string): Promise<McpServerStatus>;
  /**
   * Plug-in UI: resource reading and tool calling initiated by the UI,
   * Use the session's own mcpPort; ownership verification is completed in the mcp-ui processor and will not be repeated here.
   */
  readMcpResource(
    serverName: string,
    uri: string,
    options?: { signal?: AbortSignal },
  ): Promise<McpReadResourceResult>;
  onMcpAppConnectionInvalidated(serverName: string, listener: () => void): () => void;
  getMcpAppConnectionSnapshot(serverName: string): { identity: string; generation: number } | null;
  waitForMcpAppConnection(
    serverName: string,
  ): Promise<{ identity: string; generation: number } | null>;
  /** When the connection is unavailable (such as the stdio process crashes) before opening the MCP App, reconnect once and wait within the budget; the result is read by the caller from the snapshot. */
  reconnectMcpAppConnection(serverName: string): Promise<void>;
  callMcpToolForUi(
    serverName: string,
    toolName: string,
    args: Record<string, unknown> | undefined,
    options?: { signal?: AbortSignal },
  ): Promise<McpToolCallResult>;
  /**
   * Gives tool visibility by descriptor of tools/list; returns null if tool does not exist.
   * Use this by mcp-ui to reject UI calls from model-only tools.
   */
  getMcpToolVisibility(
    serverName: string,
    toolName: string,
  ): Promise<readonly McpAppsToolVisibility[] | null>;
  /**
   * App-Provided Tools: Replaces the entire session's App tools with the given collection, and caches invalid tools to make them visible to the next model request.
   * Definitions with the same name as non-App tools are skipped. Returns the actual registered model side name.
   */
  replaceMcpAppProvidedTools(
    definitions: readonly McpAppProvidedToolDefinition[],
    execute: McpAppProvidedToolExecutor,
  ): string[];
  /** Initiated by the page resources/list,resources/templates/list with a subscription (the subscriber identity is given by the caller). */
  listMcpResourcesForUi(
    serverName: string,
    cursor?: string,
    options?: { signal?: AbortSignal },
  ): Promise<McpListResourcesResult>;
  listMcpResourceTemplatesForUi(
    serverName: string,
    cursor?: string,
    options?: { signal?: AbortSignal },
  ): Promise<McpListResourceTemplatesResult>;
  subscribeMcpResourceForUi(
    serverName: string,
    uri: string,
    subscriberKey: string,
    options?: { signal?: AbortSignal },
  ): Promise<void>;
  unsubscribeMcpResourceForUi(
    serverName: string,
    uri: string,
    subscriberKey: string,
    options?: { signal?: AbortSignal },
  ): Promise<void>;
  /** Session close: Clear all subscriptions for this session (subscriberKey prefix). */
  unsubscribeMcpResourcesForUi(subscriberKeyPrefix: string): Promise<number>;
  /** Initiated by the plug-in page resources/read;and readMcpResource The same port and independent entrance facilitate auditing and current limiting. */
  readMcpResourceForUi(
    serverName: string,
    uri: string,
    options?: { signal?: AbortSignal },
  ): Promise<McpReadResourceResult>;
  readBackgroundBashOutput(workId: string, sessionId?: string): Promise<BackgroundBashOutputResult>;
  cancelBackgroundTask?(
    taskId: string,
    options?: { traceContext?: TraceContext },
  ): Promise<BackgroundTaskCancelResult>;
  /**
   * The event log pagination of workflow run (details page audit page). Optional capability: run service when dwf journal is unavailable
   * Entirely unconstructed, this method is absent, and the gateway's ability to return structures accordingly does not support errors other than empty pages -
   * "There is no event" and "This session does not have this capability" are two different things.
   *
   * cursor = journal sequence (`appendEvent` monotonic allocation), with workflowRuns[].lastEventSequence
   * The same ruler; out of bounds cursor returns an empty page without reporting an error.
   */
  listDynamicWorkflowRunEvents?(input: {
    runId: string;
    afterSequence?: number;
    limit?: number;
    maxBytes?: number;
  }): Promise<DynamicWorkflowRunEventsResult>;
  /**
   * Resume a dwf run. Optional ability, absence conditions are the same as
   * {@link listDynamicWorkflowRunEvents}. The success path is responsible for **tracking the heavy arm** in addition to port.resume
   * (runtime.trackResumedDynamicWorkflowRun): If you miss it, the restored run cannot be canceled and the completion notification is lost.
   * The session is treated as idle by the recycling guardrail. Failure is returned with a structured reason (not throw) - all five reasons are caller
   * Predictable business branches.
   */
  resumeWorkflowRun?(input: {
    workId: string;
    name?: string;
  }): Promise<DynamicWorkflowRunResumeResult>;
  /**
   * The hub directly launches a saved workflow. GUI build one in the target project
   * Send it `startSavedWorkflow` after an empty session: the agent parses the saved source + verifies the actual parameters + compiles, and if it is clean, use a
   * controlOnly "start wheel" drops the user's real actions into the session and `port.submit` starts the run (without going through the model round, without bombing
   * `CreateWorkflow` confirmation window - the user agrees by clicking in the hub). Optional ability, absence conditions are the same as
   * {@link resumeWorkflowRun} (If there is no dwf port, it will not be registered; the gateway return capability is not supported error). Failure with structured `reason`
   * Return (not throw) - the six reasons are all business branches that the caller can expect, `message` carries human-readable diagnosis for in-line display in the actual parameter window;
   * ①② The stage fails before any persistence (no run, no message, no event, no task), the GUI accordingly `deleteSession`
   * The empty session is recovered, and only the actually started run appears in the transcription.
   */
  startSavedWorkflow?(input: {
    name: string;
    scope?: "project" | "global";
    args?: Record<string, unknown>;
  }): Promise<StartSavedWorkflowRunResult>;
  /**
   * GUI "Configuration" changes the subagent model and concurrency upper bound of a run: use the same script to revise a new run without going through the model wheel or opening a confirmation window. Optional capabilities: ports
   * It is not registered when it is absent or the port does not have `amend` / `getScript` (the gateway return capability is not supported). Failure with structured `reason`
   * Return - each occurs before stopping or creating anything new.
   */
  amendWorkflowRunSettings?(
    input: Omit<AmendWorkflowRunSettingsInput, "traceContext">,
  ): Promise<AmendWorkflowRunSettingsResult>;
  /**
   * Enumeration side of workflow run (discovery query after restart). Optional ability, absence conditions are the same as
   * {@link listDynamicWorkflowRunEvents}; journal returns an empty list when there is no enumeration narrow query (honest answer——
   * The run of the memory journal will not survive the process). `resumable` is evaluated by the same predicate of the resume gate.
   */
  getWorkflowActivityHistory?(): Promise<import("@pixcode/contracts").DynamicWorkflowActivityHistory>;
  listDynamicWorkflowRuns?(input: { limit?: number }): Promise<DynamicWorkflowRunSessionSummary[]>;
  /**
   * Cold replay of workflow run: under this session name, `excludeRunIds`
   * Other runs are played back from the journal into progress event payloads, and cold materialization feeds them to the same reducer as memory events -
   * The `workflowRuns` projection is therefore consistent across restarts. Optional capability, the absence conditions are the same as {@link listDynamicWorkflowRuns}.
   */
  replayDynamicWorkflowRuns?(input: {
    excludeRunIds: ReadonlySet<string>;
  }): Promise<DynamicWorkflowRunProgressPayload[]>;
  /**
   * Read the user interface product of workflow run. Three abilities
   * Registered together, absent together: they are three slices of the same journal reading surface, partial presence will only allow the UI to get one
   * There is a card but the side panel cannot be opened. The absence conditions are the same as {@link listDynamicWorkflowRunEvents}, plus the three ports
   * Optional members must all be present.
   *
   * ⚠ Terminology: The artifact here is the output of the script released to **users** through `artifact.*`, not the internal processing of the engine.
   * The same name as "script top-level return value".
   *
   * Unknown runId returns `undefined` (the gateway is normalized to not found); the part's run returns an empty array.
   */
  listDynamicWorkflowRunArtifacts?(input: {
    runId: string;
  }): Promise<readonly DynamicWorkflowRunArtifact[] | undefined>;
  /**
   * Paging the `report` entries fed to a preset Kanban board (cursor = journal sequence, strictly greater than).
   * `limit` and `maxBytes` are set by the gateway and then passed down, and are **accurately** fulfilled here; `hasMore` is determined by the storage layer.
   * The absence conditions are the same as {@link listDynamicWorkflowRunArtifacts}.
   */
  listDynamicWorkflowRunArtifactItems?(input: {
    runId: string;
    artifactId: string;
    afterSequence?: number;
    limit: number;
    maxBytes: number;
    fields?: readonly string[];
  }): Promise<DynamicWorkflowRunArtifactItemsResult>;
  /**
   * Read **all** bytes of a product version; returned to the gateway in chunks (≤ 512 KiB chunks). The authorization chain is on the port implementation side:
   * The run must belong to this session ∧ There is a completed line of `(artifactId, version)` in the journal, and then it can be retrieved
   * The uri on line ** goes to the store to read - any id passed by the caller never directly becomes the path.
   * There is no such version / preset kanban (no bytes) / store will return `undefined` if it is absent.
   * The absence conditions are the same as {@link listDynamicWorkflowRunArtifacts}.
   */
  readDynamicWorkflowRunArtifact?(input: {
    runId: string;
    artifactId: string;
    version: number;
  }): Promise<DynamicWorkflowRunArtifactBytes | undefined>;
  /**
   * Workspace of workflow run transcript:`files.*` /
   * The journal lines of `git.*` / `world.run`, both registered and absent together (list + bounded body of a node).
   * Authorization is on the port implementation side (run must belong to this session); not your run / unknown run will return `undefined`.
   * The absence conditions are the same as {@link listDynamicWorkflowRunArtifacts}.
   */
  listDynamicWorkflowRunWorkspaceNodes?(input: {
    runId: string;
  }): Promise<readonly DynamicWorkflowRunWorkspaceNode[] | undefined>;
  readDynamicWorkflowRunNodeResult?(input: {
    runId: string;
    siteId: string;
    ordinal: number;
    maxBytes: number;
  }): Promise<DynamicWorkflowRunWorkspaceNodeResult | undefined>;
  disconnectMcpServer(name: string): Promise<McpServerStatus | undefined>;
  listCheckpoints(options?: { limit?: number }): Promise<WorkspaceCheckpointSummary[]>;
  forkFromCheckpoint(options?: {
    targetCheckpointId?: string;
    targetMessageId?: string;
    traceContext?: TraceContext;
  }): Promise<WorkspaceForkResult>;
  sampleModel(
    input: Parameters<AgentRuntime["sampleModel"]>[0],
    options: Parameters<AgentRuntime["sampleModel"]>[1],
  ): ReturnType<AgentRuntime["sampleModel"]>;
  generateWorkspaceText(
    input: WorkspaceGenerateTextInput,
    options?: { abortSignal?: AbortSignal; traceContext?: TraceContext },
  ): Promise<{
    text: string;
    selection: WorkspaceGenerateTextInput["selection"];
    finishReason: string;
    usage?: ModelUsage;
    toolCalls?: ModelToolCall[];
  }>;
  testModelConnectivity(
    input: { selection: ModelSelection },
    options?: { abortSignal?: AbortSignal; traceContext?: TraceContext },
  ): Promise<void>;
  expertWorkflowStatus(options?: {
    abortSignal?: AbortSignal;
    definitionId?: string;
    runId?: string;
    workflowKind?: string;
  }): Promise<ExpertWorkflowCommandResult>;
  workflowStatus?(options?: {
    abortSignal?: AbortSignal;
    definitionId?: string;
    runId?: string;
    workflowKind?: string;
  }): Promise<ExpertWorkflowCommandResult>;
  validateWorkflowScript?(input: { scriptPath: string }): Promise<ExpertWorkflowCommandResult>;
  runWorkflowScript?(
    input: { args?: unknown; resumeFromRunId?: string; scriptPath: string },
    options?: SubmitPromptOptions,
  ): Promise<ExpertWorkflowCommandResult>;
  resumeWorkflowScript?(
    input: { runId: string },
    options?: SubmitPromptOptions,
  ): Promise<ExpertWorkflowCommandResult>;
  scriptWorkflowStatus?(options?: { runId?: string }): Promise<ExpertWorkflowCommandResult>;
  listScriptWorkflows?(options?: { limit?: number }): Promise<ExpertWorkflowCommandResult>;
  retryWorkflow?(options?: {
    abortSignal?: AbortSignal;
    activityId?: string;
    definitionId?: string;
    nodeId?: string;
    onEvent?: SubmitPromptOptions["onEvent"];
    phase?: string;
    runId?: string;
    traceContext?: TraceContext;
    workflowKind?: string;
  }): Promise<ExpertWorkflowCommandResult>;
  listExpertWorkflows?(options?: {
    abortSignal?: AbortSignal;
    definitionId?: string;
    limit?: number;
    workflowKind?: string;
  }): Promise<WorkflowRunListItem[]>;
  listWorkflows?(options?: {
    abortSignal?: AbortSignal;
    definitionId?: string;
    limit?: number;
    workflowKind?: string;
  }): Promise<WorkflowRunListItem[]>;
  readExpertWorkflowEvents?(options: {
    abortSignal?: AbortSignal;
    limit?: number;
    runId: string;
  }): Promise<WorkflowEvent[]>;
  readWorkflowEvents?(options: {
    abortSignal?: AbortSignal;
    limit?: number;
    runId: string;
  }): Promise<WorkflowEvent[]>;
  resume(options?: ResumeOptions): Promise<ResumeSessionResult>;
  resumeExpertWorkflow(options?: {
    abortSignal?: AbortSignal;
    definitionId?: string;
    onEvent?: SubmitPromptOptions["onEvent"];
    runId?: string;
    traceContext?: TraceContext;
    workflowKind?: string;
  }): Promise<ExpertWorkflowCommandResult>;
  resumeWorkflow?(options?: {
    abortSignal?: AbortSignal;
    definitionId?: string;
    onEvent?: SubmitPromptOptions["onEvent"];
    runId?: string;
    traceContext?: TraceContext;
    workflowKind?: string;
  }): Promise<ExpertWorkflowCommandResult>;
  sendInput(input: PromptInput, options?: SendInputOptions): Promise<SendInputResult>;
  setMode(mode: CollaborationMode): Promise<{
    mode: CollaborationMode;
    previousMode: CollaborationMode;
    traceId: TraceContext["traceId"];
  }>;
  setModelIoFullRetentionEnabled?(enabled: boolean): void;
  setModel(
    modelId: string | ModelSelection,
    options?: {
      /**
       * per-turn (off-peak idle plan): true = only switch running state - do not write disk model selection,
       * ModelChange chat notification is not generated. Used for turn-level temporary switching (apply/restore paired).
       */
      transient?: boolean;
    },
  ): Promise<{
    model: string;
    previousModel: string;
    thoughtLevel?: string;
    traceId: TraceContext["traceId"];
  }>;
  setThoughtLevel(level: string): Promise<{
    previousThoughtLevel?: string;
    thoughtLevel: string;
    traceId: TraceContext["traceId"];
  }>;
  setLocale(locale: UiLocale): Promise<SetLocaleResult>;
  stopExpertWorkflow(options?: {
    abortSignal?: AbortSignal;
    definitionId?: string;
    runId?: string;
    workflowKind?: string;
  }): Promise<ExpertWorkflowCommandResult>;
  stopWorkflow?(options?: {
    abortSignal?: AbortSignal;
    definitionId?: string;
    runId?: string;
    workflowKind?: string;
  }): Promise<ExpertWorkflowCommandResult>;
  runExpertWorkflowBackground?(
    input: { definitionId?: string; task: string; workflowKind?: string },
    options?: SubmitPromptOptions,
  ): Promise<ExpertWorkflowCommandResult>;
  runWorkflowBackground?(
    input: { definitionId?: string; task: string; workflowKind?: string },
    options?: SubmitPromptOptions,
  ): Promise<ExpertWorkflowCommandResult>;
  /**
   * v4 deferred queue: busy but no steerable active turn (compact/goal verifier/
   * goal continuation boundary), the normal input must first fall into TurnSteerQueued and cannot be
   * runtime.steerTurn(no_active_turn/turn_not_steerable) disappears from composer.
   */
  enqueueDeferredInput?(input: string, options?: SteerTurnOptions): Promise<TurnSteerResult>;
  steerTurn(input: string, options?: SteerTurnOptions): Promise<TurnSteerResult>;
  /** v4 queue single item deletion: remove a queued input according to pendingInputId. Returns whether it is a hit. */
  removeQueueItem(
    pendingInputId: string,
    options?: {
      reason?: "user_removed" | "promoted";
      reservationId?: string;
      traceContext?: TraceContext;
    },
  ): Promise<boolean>;
  /** sendQueuedNow atomic promotion: ordinary drain/delete cannot consume this item after reserve. */
  reserveQueueItem(
    pendingInputId: string,
    reservationId: string,
    options?: { traceContext?: TraceContext },
  ): Promise<boolean>;
  markQueueItemPromoting(
    pendingInputId: string,
    reservationId: string,
    options?: { traceContext?: TraceContext },
  ): Promise<boolean>;
  releaseQueueItemReservation(
    pendingInputId: string,
    reservationId: string,
    options?: { traceContext?: TraceContext },
  ): Promise<boolean>;
  /**
   * v4 queue single item editing: replace queued input in place according to pendingInputId (save position). Must be held when carrying editorId
   * Composer edits the lock, and the same call releases the lock after success (docs/ui/composer-edit-mode.md).
   */
  editQueueItem(
    pendingInputId: string,
    /** undefined = keep the original input and only change the configuration. */
    newText: string | undefined,
    options?: Omit<EditPendingInputOptions, "pendingInputId" | "newText"> & {
      traceContext?: TraceContext;
    },
  ): Promise<EditPendingInputResult>;
  /** Composer freezes queued items in editing mode; the lock is mutually exclusive with sendQueuedNow reservation. */
  lockQueueItemEdit(
    pendingInputId: string,
    editLock: PendingInputEditLock,
    options?: { traceContext?: TraceContext },
  ): Promise<LockPendingInputEditResult>;
  /** Release the edit lock; return false if no lock is available. */
  releaseQueueItemEdit(
    pendingInputId: string,
    options?: { traceContext?: TraceContext },
  ): Promise<boolean>;
  /** v4 queue rearrangement: move pendingInputId to beforePendingInputId (null=queue tail). */
  reorderQueueItem(
    pendingInputId: string,
    beforePendingInputId: string | null,
    options?: { traceContext?: TraceContext },
  ): Promise<boolean>;
  /** v4 heldQueueDisposition=clearQueueAndSend: Clear all queued inputs and return the number of discarded items. */
  clearQueueItems(options?: { traceContext?: TraceContext }): Promise<number>;
  /** v4 setAutoDrain: Toggle queue autoDrain authorization bit (session level configuration). */
  setQueueAutoDrain(autoDrain: boolean, options?: { traceContext?: TraceContext }): Promise<void>;
  /** The pause queue has been consumed by the CLI outer layer until it is empty: resume core's inline drain on subsequent running queues. */
  completeExternalQueueDrain(): void;
  /** v4 setFollowupMode: Flip followup routing mode (queue/guide, session-level configuration). */
  setFollowupMode(
    mode: "queue" | "guide",
    options?: { traceContext?: TraceContext },
  ): Promise<void>;
  runExpertWorkflow(
    input: { definitionId?: string; task: string; workflowKind?: string },
    options?: SubmitPromptOptions,
  ): Promise<ExpertWorkflowCommandResult>;
  runWorkflow?(
    input: { definitionId?: string; task: string; workflowKind?: string },
    options?: SubmitPromptOptions,
  ): Promise<ExpertWorkflowCommandResult>;
  submitPrompt(prompt: PromptInput, options?: SubmitPromptOptions): Promise<TurnResult>;
}

export interface ResolveLatestSessionOptions {
  directory: string;
  env?: NodeJS.ProcessEnv;
  sessionStore?: SessionStorePort;
}

export interface RunPixCodeProtocolAgentOptions {
  /** The entrance has an exit time limit; bootstrap only arranges cancellation and resource cleanup, and does not exit the process directly. */
  lifecycle?: {
    readonly signal: AbortSignal;
    readonly deadlineAt: number | undefined;
    requestShutdown(error?: Error): void;
  };
  /** Desktop internal command: Only run the original storage preparation and exit. */
  prepareStorageOnly?: boolean;
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  input?: NodeJS.ReadableStream;
  output?: NodeJS.WritableStream;
  presentationSurface?: PresentationSurface;
  providerEndpointRoutingPort?: ProviderEndpointRoutingPort;
  version?: string;
}

export interface ListPixCodeSessionsOptions {
  directory?: string;
  env?: NodeJS.ProcessEnv;
  limit?: number;
  sessionStore?: SessionStorePort;
}

export type { WorkflowAgentRunner };
