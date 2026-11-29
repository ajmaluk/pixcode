import {
  createBorrowedSubagentMcpAccess,
  isBorrowedMcpPort,
} from "../subagent/borrowed-mcp-port.js";
import { createMcpSession, type McpSession } from "../mcp/runtime/session.js";
import { configureOffPeakRuntime, controlOffPeakRuntime } from "./off-peak/runtime.js";
import {
  createTurnAgentDefinitions,
  createAgentDefinitionsReader,
  type GetAgentDefinitions,
} from "../subagent/definitions.js";
import { DEFAULT_PIXCODE_MODEL_CONTEXT_BUDGET_STRATEGY, resolveExecutionState } from "@pixcode/shared";
import type { BackgroundBashOutputResult } from "@pixcode/shared";
import type { ModelRequestSessionFeature } from "@pixcode/contracts";
import {
  createDenyPermissionBroker,
  createRootTraceContext,
  createToolRegistry,
  defaultPermissionConfig,
  EventReducer,
  MessageHistoryImpl,
  PermissionService,
  ToolScheduler,
  traceContextToLogContext,
} from "./deps.js";
import type {
  CollaborationMode,
  Logger,
  BackgroundTaskCancelResult,
  SessionEvent,
  MessageId,
  Model,
  ModelSelection,
  ModelSelectionOrigin,
  ModelToolContract,
  PermissionBrokerPort,
  PermissionBrokerRequest,
  ProjectId,
  SessionEventSink,
  SessionEventStorePort,
  SessionId,
  SessionProjection,
  SessionStorePort,
  SessionGoal,
  SavedWorkflowScope,
  TargetChangedPayload,
  DynamicWorkflowRunProgressPayload,
  UserInputAutoResolutionUpdatedPayload,
  ContextSourcePort,
  ExecutionPort,
  FileSystemPort,
  ImageProcessorPort,
  PdfDocumentPort,
  SkillLoadOutcome,
  SkillPort,
  McpPort,
  DynamicWorkflowRunPort,
  ModelCatalogPort,
  SubagentPort,
  ToolArtifactStorePort,
  ToolCallId,
  TraceContext,
  TurnSteerInput,
  TurnInputIntentMetadata,
  TurnSteerResult,
  ToolCall,
  TurnState,
  MessageHistory,
  ReadFileStateMap,
  ToolSchedule,
  ToolExecutor,
  ToolRegistry,
  ContextBuilder,
  ContextBuildResult,
  ContextSourceSnapshot,
  ExecutionShellSelection,
  HookRunner,
  PendingInputEditLock,
  TurnId,
} from "./deps.js";
import { installAgentRuntimeMethods } from "./methods/index.js";
import type { StartSavedWorkflowRunResult } from "./methods/dynamic-workflow-run-start.js";
import type {
  AmendWorkflowRunSettingsInput,
  AmendWorkflowRunSettingsResult,
} from "./methods/dynamic-workflow-run-settings.js";
import { createRuntimeCommandQueue } from "./command-queue.js";
import type { RuntimeCommandQueue } from "./command-queue.js";
import type {
  ModelConnectivityTestInput,
  WorkspaceGenerateTextInput,
  WorkspaceGenerateTextResult,
} from "./methods/workspace-generate-text.js";
import type {
  RuntimeBackgroundStopOptions,
  RuntimeBackgroundStopResult,
} from "./methods/background.js";
import { initializeRuntimeTooling } from "./helpers/runtime-tools.js";
import {
  createTotalTokensBudgetState,
  type TotalTokensBudgetState,
} from "./helpers/total-tokens-budget.js";
import {
  resolveInitialDynamicWorkflowToolsActivated,
  type DynamicWorkflowActivationSource,
} from "./methods/dynamic-workflow-activation.js";
import type {
  ActiveTurnInfo,
  ActiveForegroundExecutionState,
  AcquireForegroundPromotionLeaseResult,
  ActiveTurnStartReservation,
  ActiveTurnSteeringState,
  AgentRuntimeConfig,
  AgentRuntimeDeps,
  ContinueActiveTargetLoopOptions,
  ConversationBeforeInputForkOptions,
  ConversationRewindResult,
  ExecuteToolsOptions,
  ExecuteToolsResult,
  ExecuteTurnOptions,
  PromptAdmissionOptions,
  PromptAdmissionReceipt,
  ForegroundPromotionLeaseMode,
  ForegroundPromotionLeaseState,
  PendingModelChangeTimeline,
  PermissionDecisionResult,
  MainTurnCacheHitAggregate,
  RuntimeTurnFileChangeMap,
  ResumeSessionOptions,
  ResumeSessionResult,
  SelectionSideChatCreateOptions,
  StableConversationForkOptions,
  StopActiveForegroundExecutionOptions,
  StopActiveForegroundExecutionResult,
  TurnResult,
  WorkspaceCheckpointSummary,
  WorkspaceFileRewindApplyResult,
  WorkspaceFileRewindPreview,
  WorkspaceForkResult,
  EditPendingInputOptions,
  EditPendingInputResult,
  LockPendingInputEditResult,
  McpStartupPolicy,
} from "./types.js";
import type { AgentRuntimeInternal } from "./internal.js";
import { InMemoryRuntimeTaskRegistry, type RuntimeTaskRegistry } from "../runtime-task/registry.js";
import type { WorkflowBlockedReminderClock } from "../runtime-task/workflow-blocked-reminder.js";
import type { BackgroundSubagentStallClock } from "../subagent/background-stall.js";
import { createWorkflowBlockedReminder } from "./methods/dynamic-workflow-blocked-reminder.js";
import { createSubagentStallReminder } from "./methods/subagent-stall-reminder.js";
import { createMemoryRecallState } from "../memory/recall/index.js";
import type { MemoryRecallState } from "../memory/recall/index.js";
import type { ChildClientPortsContext, ClientFacingPorts } from "./helpers/child-client-ports.js";
import type { ProjectMemoryRecallPrefetch } from "./helpers/project-memory-recall.js";
import type { ProjectMemoryExtractionScheduler } from "./helpers/project-memory-extraction.js";
import type { ProjectMemoryUpdate } from "./helpers/project-memory-dream.js";
import { projectPersistentAgentMemoryTools } from "../subagent/persistent-memory.js";
import { RuntimeTelemetryFacade } from "../telemetry/runtime-telemetry.js";
import type { WorkspaceHookRuntimeAdmissionPort } from "../hooks/workspace-hook-runtime-admission.js";
import { disposeNodeReplSession } from "../tool/handlers/node-repl.js";
import { cloneModelSelection } from "./model-selection.js";

/** This caller waits for the upper limit of OAuth authorization when the session is started; the authorization transaction itself continues to survive. */
const MCP_SESSION_OAUTH_WAIT_MS = 15_000;
/** The upper limit of the servers that are still connected within the waiting range when the child is created. */
const MCP_CHILD_SERVER_WAIT_MS = 30_000;

// oxlint-disable typescript-eslint/no-unsafe-declaration-merging
export class AgentRuntime {
  controlOffPeakExecution(
    input: import("@pixcode/shared").OffPeakControlParams,
  ): Promise<import("@pixcode/shared").OffPeakControlResult> {
    return controlOffPeakRuntime(
      this as unknown as import("./internal.js").AgentRuntimeInternal,
      input,
    );
  }
  private sessionId: SessionId;
  private turnNumber: number;
  private config: AgentRuntimeConfig;
  private appVersion: string;
  private permissionService: PermissionService;
  private permissionBroker: PermissionBrokerPort;
  private toolScheduler: ToolScheduler;
  private eventReducer: EventReducer;
  private eventStore: SessionEventStorePort;
  private rootTraceContext: TraceContext;
  private logger?: Logger;
  private eventSinks = new Set<SessionEventSink>();
  private now: () => Date;
  private isRemoteWorkspace: () => boolean;
  private registry: ToolRegistry;
  private executor: ToolExecutor;
  private hookRunner?: HookRunner;
  private workspaceHookAdmission?: WorkspaceHookRuntimeAdmissionPort;
  private modelFactory: AgentRuntimeDeps["modelFactory"];
  private modelIoDir?: string;
  private providerRuntimeHeadersPort?: AgentRuntimeDeps["providerRuntimeHeadersPort"];
  private readReplyLanguage?: AgentRuntimeDeps["readReplyLanguage"];
  private browserControlPort?: AgentRuntimeDeps["browserControlPort"];
  /** Model request access port; enters the calling context with each model request. */
  private modelRequestAdmission?: AgentRuntimeDeps["modelRequestAdmission"];
  private sessionModelSelection: ModelSelection | undefined;
  private messageHistory: MessageHistory;
  private readFileState: ReadFileStateMap;
  private cachedTools: ModelToolContract[] | null = null;
  private sessionControlKind: "cli" | "app" | undefined;
  /** launch.md "On demand: activation": onDemand session is born as false, `activateDynamicWorkflowTools` is turned into true. */
  private dynamicWorkflowToolsActivated: boolean;
  private dynamicWorkflowActivationSource?: DynamicWorkflowActivationSource;
  /** docs/design/v2/model/session-features-header.md: Capability tags used in this session, initially empty. */
  private sessionFeatures = new Set<ModelRequestSessionFeature>();
  private sessionFeaturesWrite: Promise<void> = Promise.resolve();
  private contextBuilder: ContextBuilder | null = null;
  private contextInitialized = false;
  private contextSourceSnapshot?: ContextSourceSnapshot;
  private latestContextBuildResult?: ContextBuildResult;
  private memoryRoot?: string;
  private memoryIndexContent?: string;
  private memoryRecallState: MemoryRecallState;
  private memoryRecallPrefetch?: ProjectMemoryRecallPrefetch;
  private memoryExtractionScheduler?: ProjectMemoryExtractionScheduler;
  private memoryDreamLastScanAtMs = 0;
  private pendingMemoryUpdate?: ProjectMemoryUpdate;
  private contextSourcePort?: ContextSourcePort;
  private skillPort?: SkillPort;
  private mcpPort?: McpPort;
  private mcpSession?: McpSession;
  private mcpStartupPolicy: McpStartupPolicy;
  private mcpTrustAdmissionRead = false;
  private residencyBlockingWorkCount = 0;
  private readonly residencyBlockingWork = new Set<Promise<unknown>>();
  private ownedWorkClose?: Promise<void>;
  private readonly shutdownController = new AbortController();
  private resourceClose?: Promise<void>;
  private retirement?: Promise<void>;
  private readonly workChanged = new Set<() => void>();
  private registeredMcpToolNames?: string[];
  private readonly offeredMcpTools = new Map<string, string>();
  private mcpServerWaitDeclared = false;
  private readonly mcpPendingToolWaitByResponse = new Map<string, number>();
  private readonly mcpPendingToolWaitExhausted = new Map<string, string>();
  private mcpToolsSignature?: string;
  private subagentPort?: SubagentPort;
  private readonly getAgentDefinitions: GetAgentDefinitions;
  private readonly prepareAgentDefinitions: ReturnType<
    typeof createTurnAgentDefinitions
  >["prepare"];
  private dynamicWorkflowRunPort?: DynamicWorkflowRunPort;
  private modelCatalogPort?: ModelCatalogPort;
  private runtimeTaskRegistry: RuntimeTaskRegistry;
  // Reminder clock for "run still owes a decision and the master agent is idle"; driven by the busy/busy edge of the command queue, beginShutdown stops.
  private workflowBlockedReminder: WorkflowBlockedReminderClock;
  private subagentStallReminder?: BackgroundSubagentStallClock;
  private branchGeneration = 0;
  private artifactStore?: ToolArtifactStorePort;
  private executionPort?: ExecutionPort;
  private fileSystemPort?: FileSystemPort;
  private imageProcessorPort?: ImageProcessorPort;
  private pdfDocumentPort?: PdfDocumentPort;
  private skillLoadOutcome?: SkillLoadOutcome;
  private workingDirectory: string;
  private workspaceRoot: string;
  private sessionStore?: SessionStorePort;
  private sessionPersisted = false;
  private needsPlanModeExitReminder = false;
  private pendingPreviousRuntimeAgentNotice?: string;
  private transcriptAgentOutputFiles = new Map<string, string>();
  private latestConversationMessageId?: MessageId;
  private latestAssistantMessageId?: MessageId;
  private latestAssistantTurnId?: TurnId;
  private mainTurnCacheHitAggregate: MainTurnCacheHitAggregate = {
    requestCount: 0,
    totalInputTokens: 0,
    totalCacheReadTokens: 0,
    totalCacheWriteTokens: 0,
  };
  private totalTokensBudget: TotalTokensBudgetState = createTotalTokensBudgetState();
  private currentTurnFileChanges: RuntimeTurnFileChangeMap = new Map();
  private lastAssistantCompletedAtMs?: number;
  private autoCompactConsecutiveFailures = 0;
  private runtimeCommandQueue: RuntimeCommandQueue;
  private runtimeCommandDrainActive = false;
  private activeForegroundExecution?: ActiveForegroundExecutionState;
  /** Core scheduling right of sendQueuedNow; only lives in the current process, matches the runtime command and is consumed when dequeued. */
  private foregroundPromotionLease?: ForegroundPromotionLeaseState;
  private activeTurn?: ActiveTurnSteeringState;
  private activeTurnStartReservation?: ActiveTurnStartReservation;
  private pendingInputSequence = 0;
  /** sendQueuedNow reservation; only lives in the current CLI process to prevent drain/multi-terminal repeated promotion. */
  private pendingInputReservations = new Map<string, string>();
  /** Composer editing state freeze lock; only lives in the current CLI process, and is mutually exclusive with reservation. */
  private pendingInputEditLocks = new Map<string, PendingInputEditLock>();
  // v4 setAutoDrain: false, queued input is not automatically consumed
  // (turn-stop does not continue, roundtrip does not drain), reserved as held for explicit consumption.
  private queueAutoDrain = true;
  // The paused queue is promoted item by item by the projected FIFO when resumed. Disable core in this window and only view the current
  // activeTurn.pendingInputs does an inline drain, otherwise newly enqueued messages would pass over old pause items that still remain in the projection.
  private queueExternalDrainActive = false;
  private shuttingDown = false;
  private backgroundTaskNotificationsSealed = false;
  private backgroundTaskNotificationSealReason?: "subagent_terminal" | "subagent_cancelled";
  private pendingModelChangeTimeline?: PendingModelChangeTimeline;
  private pendingWorktreeCreation?: import("@pixcode/contracts").WorktreeCreationFact;
  private sessionStartHookRan = false;
  private sessionTitleGenerationAttempted = false;
  private agentTelemetry: RuntimeTelemetryFacade;

  constructor(sessionId: SessionId, config: AgentRuntimeConfig, deps: AgentRuntimeDeps) {
    const runtime = this as unknown as AgentRuntimeInternal;
    this.sessionId = sessionId;
    this.turnNumber = 0;
    // 3.12.2: Compatible with old Host/internal calls passed into legacy, but this version of Runtime, logs and sub-Agents only use preflight.
    this.config = {
      ...config,
      modelContextBudgetStrategy: DEFAULT_PIXCODE_MODEL_CONTEXT_BUDGET_STRATEGY,
    };
    Object.assign(this.config, resolveExecutionState(config));
    const definitions = createTurnAgentDefinitions(
      deps.getAgentDefinitions ??
        createAgentDefinitionsReader(this.config.subagents?.profiles ?? [], {
          builtInModelSelectionOverrides: this.config.subagents?.builtInModelSelectionOverrides,
        }),
      deps.loadAgentDefinitions,
    );
    // The snapshot loaded by Host in each round will replace the startup configuration; complete the Memory tool at the unified read exit.
    // Avoid child Agents that have persistent memory hints but no Write/Edit, and do not write back the original configuration.
    this.getAgentDefinitions = () =>
      projectPersistentAgentMemoryTools(definitions.get(), this.config.memory);
    this.prepareAgentDefinitions = definitions.prepare;
    this.agentTelemetry = new RuntimeTelemetryFacade({
      agentName: config.agentName,
      causation: deps.agentTelemetryCausation,
      causationMode: deps.agentTelemetryCausationMode,
      parentSessionId: config.parentSessionId,
      port: deps.agentTelemetry,
      sessionId,
      taskType: config.taskType,
    });
    this.permissionService =
      deps.permissionService ?? new PermissionService(defaultPermissionConfig);
    this.permissionBroker = deps.permissionBroker ?? createDenyPermissionBroker();
    this.toolScheduler =
      deps.toolScheduler ??
      new ToolScheduler({
        maxConcurrency: this.config.toolConcurrency?.maxConcurrency,
      });
    this.eventReducer = new EventReducer();
    this.eventStore = deps.eventStore;
    this.sessionStore = deps.sessionStore;
    this.rootTraceContext = deps.traceContext ?? createRootTraceContext({ sessionId });
    this.appVersion = deps.appVersion ?? "0.0.0";
    this.logger = deps.logger?.child({
      ...traceContextToLogContext(this.rootTraceContext),
      module: "core.runtime",
    });
    if (deps.eventSink) {
      this.eventSinks.add(deps.eventSink);
    }
    this.now = deps.now ?? (() => new Date());
    this.isRemoteWorkspace = deps.isRemoteWorkspace ?? (() => false);
    this.modelFactory = deps.modelFactory;
    this.modelIoDir = deps.modelIoDir;
    this.providerRuntimeHeadersPort = deps.providerRuntimeHeadersPort;
    this.readReplyLanguage = deps.readReplyLanguage;
    this.browserControlPort = deps.browserControlPort;
    this.modelRequestAdmission = deps.modelRequestAdmission;
    configureOffPeakRuntime(
      this as unknown as import("./internal.js").AgentRuntimeInternal,
      deps.onOffPeakLifecycleEvent,
    );
    // Lack of selection for old sessions does not prevent history recovery; no default model is made here.
    this.sessionModelSelection =
      config.modelSelection && cloneModelSelection(config.modelSelection);
    // The entry time is read from the same clock as the determination of silent reminder (meta-user-context.md "Silent-turn reminder").
    this.messageHistory = new MessageHistoryImpl(() => this.now().getTime());
    this.readFileState = new Map();
    this.memoryRecallState = createMemoryRecallState();
    this.runtimeCommandQueue = createRuntimeCommandQueue();
    this.workingDirectory = config.workingDirectory ?? ".";
    this.contextSourcePort = deps.contextSourcePort;
    this.skillPort = deps.skillPort;
    this.mcpPort = deps.mcpPort;
    this.mcpStartupPolicy = deps.mcpStartupPolicy ?? "blocking";
    this.runtimeTaskRegistry = deps.runtimeTaskRegistry ?? new InMemoryRuntimeTaskRegistry();
    this.runtimeTaskRegistry.setActiveBranchGeneration?.(this.branchGeneration);
    this.workflowBlockedReminder = createWorkflowBlockedReminder(runtime);
    this.subagentStallReminder = createSubagentStallReminder(runtime);
    this.artifactStore = deps.artifactStore;
    this.executionPort = deps.executionPort;
    this.fileSystemPort = deps.fileSystemPort;
    this.imageProcessorPort = deps.imageProcessorPort;
    this.pdfDocumentPort = deps.pdfDocumentPort;
    this.subagentPort = deps.subagentPort ?? runtime.createDefaultSubagentPort(deps);
    this.dynamicWorkflowRunPort = deps.dynamicWorkflowRunPort;
    // The directory used by the GUI "Configuration" to parse the subagent model (the same port used by the tool context).
    this.modelCatalogPort = deps.modelCatalogPort;
    this.registry = deps.toolRegistry ?? createToolRegistry();
    this.workspaceRoot = this.workingDirectory;
    // Must be assembled before the tool: the grayscale gate of registerRuntimeBuiltInTools reads this state.
    this.dynamicWorkflowToolsActivated = resolveInitialDynamicWorkflowToolsActivated(this.config);
    const tooling = initializeRuntimeTooling(runtime, deps, sessionId);
    this.hookRunner = tooling.hookRunner;
    this.workspaceHookAdmission = deps.workspaceHookAdmission;
    this.executor = tooling.executor;

    this.contextBuilder = deps.contextBuilder ?? null;
    if (this.contextBuilder) {
      runtime.initializeMessageHistoryFromContext(this.contextBuilder, this.rootTraceContext);
      this.contextInitialized = true;
    }
    if (deps.mcpPort)
      this.mcpSession = createMcpSession({
        port: deps.mcpPort,
        borrowed: isBorrowedMcpPort(deps.mcpPort),
        configuration: config.mcp,
        source: deps.mcpConfigurationSource,
        catalog: runtime.isRemoteWorkspace() ? undefined : deps.mcpToolCatalogPort,
        connectOptions: {
          // Session closing only cancels the MCP waiting and calling of this session, and the shared connection is still held by the pool and other leases.
          signal: this.shutdownSignal,
          oauthAuthorizationTimeoutMs: MCP_SESSION_OAUTH_WAIT_MS,
          trace: this.rootTraceContext,
          workingDirectory: this.workingDirectory,
          workspaceIdentity: config.workspaceIdentity?.toString(),
          ...(config.workspaceKey ? { workspaceKey: config.workspaceKey } : {}),
        },
        logger: this.logger,
        trackStartup: (promise) => runtime.trackResidencyBlockingWork(promise),
      });
    runtime.startMcpStartup(this.rootTraceContext);
  }

  get shutdownSignal(): AbortSignal {
    return this.shutdownController.signal;
  }

  /** Observe the completion event of the original background owner; whether it is idle is still determined only by hasResidencyBlockingWork. */
  onResidencyWorkChanged(notify: () => void): () => void {
    this.workChanged.add(notify);
    const removeTaskListener = this.runtimeTaskRegistry.subscribe?.(notify);
    const removeEventListener = this.subscribeEvents({ onSessionEvent: notify });
    return () => {
      this.workChanged.delete(notify);
      removeTaskListener?.();
      removeEventListener();
    };
  }

  /** The child will no longer receive execution, but the existing background work can end naturally; the owner can remove the reference only after the release is completed. */
  retire(): Promise<void> {
    this.beginShutdown();
    this.retirement ??= (async () => {
      await this.drainMemoryExtractions(null);
      while (this.residencyBlockingWork.size > 0 || this.hasRunningBackgroundTasks()) {
        // Subscribe first and then check/wait to avoid losing the only notification when the ledger or task happens to be zero.
        const changed = Promise.withResolvers<void>();
        const notify = () => changed.resolve();
        const unsubscribe = this.runtimeTaskRegistry.subscribe?.(notify);
        this.workChanged.add(notify);
        try {
          if (this.residencyBlockingWork.size > 0 || this.hasRunningBackgroundTasks())
            await changed.promise;
        } finally {
          unsubscribe?.();
          this.workChanged.delete(notify);
        }
      }
      await this.sessionFeaturesWrite;
      await this.releaseRuntimeResources();
    })();
    return this.retirement;
  }

  /** Forcibly stop the related work; close the flight for resources shared with natural release. If it fails, only the resources that have not yet been released will be retried. */
  async close(): Promise<void> {
    const work = await Promise.allSettled([this.closeOwnedWork()]);
    const resources = await Promise.allSettled([this.releaseRuntimeResources()]);
    const errors = [...work, ...resources].flatMap((result) =>
      result.status === "rejected" ? [result.reason] : [],
    );
    if (errors.length) throw new AggregateError(errors, "Runtime cleanup failed");
  }

  private releaseRuntimeResources(): Promise<void> {
    this.resourceClose ??= this.closeBrowserSession().catch((error) => {
      this.resourceClose = undefined;
      throw error;
    });
    return this.resourceClose;
  }

  closeOwnedWork(): Promise<void> {
    this.beginShutdown();
    this.stopActiveForegroundExecution({ reason: "session_closed" });
    this.ownedWorkClose ??= (async () => {
      const results = await Promise.allSettled([
        this.subagentPort?.close?.(),
        this.cancelRunningRuntimeBackgroundTasks({ reason: "session_closed" }),
        this.drainMemoryExtractions(null),
      ]);
      // The existing ledger also includes title, MCP startup, tool part and turn ending; closing cannot only observe the count.
      while (this.residencyBlockingWork.size > 0) {
        await Promise.allSettled(this.residencyBlockingWork);
      }
      await this.sessionFeaturesWrite;
      const errors = results.flatMap((result) =>
        result.status === "rejected" ? [result.reason] : [],
      );
      if (errors.length) throw new AggregateError(errors, "Session owned work cleanup failed");
    })().catch((error) => {
      // The child owner retains the failure handle; retries must reenter it rather than returning the old rejection permanently.
      this.ownedWorkClose = undefined;
      throw error;
    });
    return this.ownedWorkClose;
  }

  async closeBrowserSession(): Promise<void> {
    this.beginShutdown();
    disposeNodeReplSession(this.sessionId);
    try {
      await this.browserControlPort?.closeSession?.({
        sessionId: this.sessionId,
        traceContext: this.rootTraceContext,
      });
    } catch (error) {
      // The upper layer closes each resource in parallel; failure must be propagated here to prevent the life cycle from treating unreleased browsers as safe.
      this.logger?.warn("Browser session cleanup failed", {
        error: error instanceof Error ? error.message : String(error),
        event: "browser.session_cleanup.failed",
      });
      throw error;
    }
  }

  /**
   * The child only borrows the scope when it was created; inherited configuration cannot be resubmitted to the parent connection owner.
   * Only wait for servers within the scope that are still connected: before the repair, each child waits for all MCPs of the parent session to be started.
   * An unrelated slow server will hold up all subagent / workflow children.
   * `waitFor` can be larger than the borrowing scope (the server referenced by the sub-agent's tools must also wait), and the borrowing scope is still scoped.
   */
  async createChildMcpAccess(
    scopedServerNames?: readonly string[],
    deniedServerNames?: ReadonlySet<string>,
    options: { waitFor?: readonly string[] } = {},
  ) {
    const port = this.mcpPort;
    const waitFor = options.waitFor ?? scopedServerNames;
    if (port && waitFor?.length) {
      const snapshot = port.getToolSnapshot();
      await Promise.all(
        waitFor
          .filter((name) => snapshot[name]?.status.status === "connecting")
          .map((name) => port.waitForServer?.(name, { timeoutMs: MCP_CHILD_SERVER_WAIT_MS })),
      );
    }
    const view = this.mcpSession?.read();
    if (!this.mcpPort || !view || view.configuration.enabled === false)
      return {
        config: { enabled: false },
        deps: { mcpPort: undefined },
        snapshot: undefined,
        parentSnapshot: undefined,
      };
    const parentSnapshot = {
      statuses: Object.fromEntries(
        Object.entries(view.servers).map(([name, row]) => [name, row.status]),
      ),
      tools: view.tools.filter((tool) => !tool.catalogOnly),
    };
    const borrowed = createBorrowedSubagentMcpAccess(
      this.mcpPort,
      parentSnapshot,
      scopedServerNames,
      deniedServerNames,
    );
    return {
      config: {
        ...view.configuration,
        // If no configuration is provided, it means borrowing an external port; converting it to an empty map will mistakenly revoke its existing directory.
        servers:
          view.configuration.servers === undefined
            ? undefined
            : Object.fromEntries(
                Object.entries(view.configuration.servers).filter(
                  ([name]) => borrowed.snapshot.statuses[name]?.status === "connected",
                ),
              ),
      },
      // Borrowing the port's own tag, the child runtime skips the configuration subscription and connection life cycle accordingly.
      deps: { mcpPort: borrowed.port },
      snapshot: borrowed.snapshot,
      parentSnapshot,
    };
  }

  beginShutdown(): void {
    // ExecutionPort.close() will close the background Bash as canceled; if allowed
    // The teardown terminal event wakes up the model again and competes with the subsequent closing of the session store.
    this.shuttingDown = true;
    this.shutdownController.abort(new Error("Session runtime closed"));
    this.mcpSession?.close();
    // The same reason: the session is closed, and the reminder clock cannot be awakened for another round.
    this.workflowBlockedReminder.stop();
    this.subagentStallReminder?.dispose();
    // The process still survives after closing a single session,
    // Therefore, the Extraction of the runtime must be terminated first, and you cannot just give up waiting after the timeout.
    this.memoryExtractionScheduler?.shutdown();
    this.memoryRecallPrefetch?.abortController.abort();
  }
}

export interface AgentRuntime {
  lastPermissionGrantId?: string;
  retire(): Promise<void>;
  close(): Promise<void>;
  beginShutdown(): void;
  closeBrowserSession(): Promise<void>;
  closeOwnedWork(): Promise<void>;
  updateConfig(patch: Pick<AgentRuntimeConfig, "mode" | "planEnabled" | "outputStyle">): void;
  initializeSessionShellEnvironmentIfNeeded(
    selection: ExecutionShellSelection | (() => ExecutionShellSelection),
  ): boolean;
  getSessionShellSelection(): ExecutionShellSelection | undefined;
  getMode(): CollaborationMode;
  getPlanEnabled(): boolean;
  grantPermissionMode(
    interactionId: string,
    mode: "guarded" | "yolo",
    signal?: AbortSignal,
  ): Promise<string>;
  setExecutionState(
    input: { mode?: string; planEnabled?: boolean },
    traceContext?: TraceContext,
  ): Promise<void>;
  getSessionModelSelection(): ModelSelection | undefined;
  setSessionModelSelection(selection: ModelSelection | undefined): void;
  getProjectId(): ProjectId;
  ensureSessionPersistedForExternalActivity(
    input: string,
    options?: { traceContext?: TraceContext },
  ): Promise<void>;
  maybeStartSessionTitleGenerationFromExternalInput(
    input: string,
    options?: { goalSummaryTargetID?: string; traceContext?: TraceContext },
  ): void;
  /** renameSession: User explicitly renames (titleSource=custom, sends SessionTitleUpdated). */
  setCustomSessionTitle(input: { title: string; traceContext: TraceContext }): Promise<void>;
  maybeStartGoalSummaryTitleGeneration(
    input: string,
    targetID: string,
    options?: { traceContext?: TraceContext },
  ): boolean;
  recordExternalUserPrompt(
    input: string,
    options?: {
      goalSummaryTargetID?: string;
      traceContext?: TraceContext;
      intent?: TurnInputIntentMetadata;
    },
  ): Promise<MessageId>;
  recordPendingModelChange(input: {
    fromModel?: ModelSelection;
    fromModelLabel?: string;
    toModel: ModelSelection;
    toModelLabel: string;
  }): void;
  /**
   * Managed worktree new session: records "worktree created", after the first round of persistence sessions, before TurnStarted
   * Write as timeline part and emit WorktreeCreated (docs/git/worktree.md §6.6.4). Only recorded once.
   */
  recordPendingWorktreeCreation(fact: import("@pixcode/contracts").WorktreeCreationFact): void;
  getActiveTurnInfo(): ActiveTurnInfo | undefined;
  admitPrompt(
    input: string,
    attachments?: TurnState["attachments"],
    options?: PromptAdmissionOptions,
  ): Promise<PromptAdmissionReceipt>;
  /** Runtime busy authoritative fact used by Session resident pool, including queue/drain/reservation. */
  hasActiveOrQueuedTurnWork(): boolean;
  /** The authoritative fact for background Bash/Agent/Workflow running used by Session resident pool. */
  hasRunningBackgroundTasks(): boolean;
  /**
   * The runtime owned-work aggregate fact consumed by the Session resident pool is the only one consumed.
   * Includes frontend/queue, registry background task, detached sidecar and memory work.
   */
  hasResidencyBlockingWork(): boolean;
  /**
   * Register a piece of runtime-owned work that will cross the current synchronization call stack. The count is incremented in **this synchronization slice** and in the promise.
   * finally released (see runtime/methods/residency.ts for implementation).
   *
   * It is exposed on this side because sidecars outside the runtime also need to be registered through the same port: the dwf engine runs in the session App,
   * The runtime task registry is not entered, so "the session was shut down by idle while the engine was in flight" appears.
   * All new sidecars are registered here, instead of adding another guess on the bootstrap side.
   */
  trackResidencyBlockingWork<T>(work: Promise<T>): Promise<T>;
  /**
   * Whether the session has been dropped into the persistence store. The draft (deferred) determination of the protocol layer record uses this as the source of fact: any runtime
   * The first persistence path (first input, external activity, launch wheel initiated directly by the hub) will take the session out of the draft.
   */
  isSessionPersisted(): boolean;
  getActiveForegroundExecutionId(): string | undefined;
  acquireForegroundPromotionLease(options: {
    leaseId: string;
    mode: ForegroundPromotionLeaseMode;
    promotedInputId: string;
  }): AcquireForegroundPromotionLeaseResult;
  releaseForegroundPromotionLease(leaseId: string): boolean;
  enqueueDeferredInput(input: string | TurnSteerInput): Promise<TurnSteerResult>;
  steerTurn(input: string | TurnSteerInput): Promise<TurnSteerResult>;
  /** v4 queue single item deletion: Remove a queued input of the current active turn according to pendingInputId. */
  removePendingInputById(options: {
    pendingInputId: string;
    reason: "user_removed" | "promoted";
    reservationId?: string;
    traceContext?: TraceContext;
  }): Promise<boolean>;
  reservePendingInputById(options: {
    pendingInputId: string;
    reservationId: string;
    traceContext?: TraceContext;
  }): Promise<boolean>;
  markPendingInputPromoting(options: {
    pendingInputId: string;
    reservationId: string;
    traceContext?: TraceContext;
  }): Promise<boolean>;
  releasePendingInputReservation(options: {
    pendingInputId: string;
    reservationId: string;
    traceContext?: TraceContext;
  }): Promise<boolean>;
  /** v4 queue single-item editing: replace the queued input in place according to pendingInputId (keep it in place), and release the edit lock. */
  editPendingInputById(options: EditPendingInputOptions & { traceContext?: TraceContext }): Promise<
    EditPendingInputResult
  >;
  /** Composer editing state freeze: only takes effect on queued items that are not reserved and not locked by others. */
  lockPendingInputEdit(options: {
    pendingInputId: string;
    editLock: PendingInputEditLock;
    traceContext?: TraceContext;
  }): Promise<LockPendingInputEditResult>;
  /** Release the edit lock (cancel by the initiating end, refresh self-healing, or manually release by either end); return false if there is no lock. */
  releasePendingInputEdit(options: {
    pendingInputId: string;
    traceContext?: TraceContext;
  }): Promise<boolean>;
  getPendingInputEditLock(pendingInputId: string): PendingInputEditLock | undefined;
  /** v4 queue rearrangement: move pendingInputId to beforePendingInputId (null=queue tail). */
  reorderPendingInput(options: {
    pendingInputId: string;
    beforePendingInputId: string | null;
    traceContext?: TraceContext;
  }): Promise<boolean>;
  /**
   * v4 heldQueueDisposition=clearQueueAndSend executor:
   * Clear all queued inputs (active turn memory items + held projection residues), and return the number of discarded items.
   */
  clearAllPendingInputs(traceContext: TraceContext): Promise<number>;
  /** v4 setAutoDrain: Toggle queue autoDrain authorization bit (session level). */
  setQueueAutoDrain(options: { autoDrain: boolean; traceContext?: TraceContext }): Promise<void>;
  /** The outer FIFO of the pause queue has been consumed until it is empty, and the inline drain of the subsequent running queue is resumed. */
  completeExternalQueueDrain(): void;
  /** v4 setFollowupMode: Flip followup routing mode (queue/guide, session level). */
  setFollowupMode(options: { mode: "queue" | "guide"; traceContext?: TraceContext }): Promise<void>;
  /** v4 switchModelConfig: Reissue ModelSelected (config/marker projection) after model selection changes. */
  emitModelSelected(options: {
    modelSelection: ModelSelection;
    model?: Model;
    effectiveReasoningLevel?: string;
    previousModelSelection?: ModelSelection | null;
    origin?: ModelSelectionOrigin;
    supportedThoughtLevels?: readonly string[];
    traceContext?: TraceContext;
  }): Promise<void>;
  /** v4 switchCollaborationMode: Reissue SessionModeChanged (config.mode projection) after collaboration mode switch. */
  emitModeChanged(options: {
    mode: CollaborationMode;
    previousMode: CollaborationMode;
    traceContext: TraceContext;
  }): Promise<void>;
  getToolRegistry(): ToolRegistry;
  /**
   * Let getTools recalculate after the registry is overwritten externally. The only consumer that exposes it is the dwf driver's submit profile runtime
   * Guard: When the static profile does not match the actual ask,
   * typed's submit_result is replaced with a universal statement - the same registry is changed, and the old statement will continue to be sent to the model if the cache is not invalidated.
   */
  invalidateToolCache(): void;
  getToolExecutor(): ToolExecutor;
  subscribeEvents(sink: SessionEventSink): () => void;
  /**
   * context composition (docs/design/v2/model/context-composition.md): Returns a valid request composition and the model is the same,
   * Otherwise, the next request is previewed according to the checked model. The preview will not be left in the library or written in history; it will be null when there is no available model.
   */
  getContextComposition(
    input?: import("./context-composition/query.js").ContextCompositionQuery,
  ): Promise<import("./context-composition/state.js").ContextCompositionMeasurement | null>;
  /** Called synchronously when the composition changes; the merge and revision numbers are the responsibility of the subscriber (bootstrap tracker). */
  subscribeContextCompositionChanged(
    listener: import("./context-composition/state.js").ContextCompositionChangeListener,
  ): () => void;
  /** Changes outside the session will affect the composition status (model change): the latest composition request will be invalidated and notified. */
  markContextCompositionChanged(): void;
  /** Bootstrap-owned lifecycle producers append only validated session events through this durable path. */
  appendEvent(event: SessionEvent, traceContext: TraceContext): Promise<void>;
  /**
   * The seam of external sub-runtime (1): Hand over the session event store of this runtime for the sub-class constructed outside the class
   * runtime sharing (according to `eventStore: this.eventStore` of `subagent.ts`). See the reason
   * Implementation comments for `methods/config.ts`.
   */
  getSessionEventStore(): SessionEventStorePort;
  /**
   * Seam of external sub-runtime (2): fan out the original events of the sub-session to the external sink set of this runtime
   * (Keep the sub-sessionId, only notify and not append). **Must be installed during the construction of the sub-runtime
   * `deps.eventSink`** - see the implementation comments in `methods/config.ts` for the reason.
   */
  notifyExternalChildSessionEvent(input: {
    childSessionId: SessionId;
    event: SessionEvent;
    traceContext?: TraceContext;
    /**
     * Interactive ownership of the child runtime (same as `createChildClientPorts`). Presence interaction events
     * (PermissionRequested / Resolved / Denied) Another copy of the image is copied to this session, so that the confirmation window can appear in the parent interface.
     */
    interactionOrigin?: ChildClientPortsContext;
  }): Promise<void>;
  /**
   * The seam of the external sub-runtime (3): the external interaction port of the casting sub-runtime (permission broker +
   * provider runtime headers), the client routing identity of this runtime has been bound. Child runtime constructed outside class
   * These two ports must be fetched here and cannot be fetched from appOptions on their own - see the implementation comments of `methods/config.ts` for the reason.
   */
  createChildClientPorts(context: ChildClientPortsContext): ClientFacingPorts;
  getContextBuilder(): ContextBuilder;
  /** Snapshot of the Session Skill used by Composer; same runtime frozen, rediscovered after runtime rebuild. */
  getSkillCatalog(traceContext: TraceContext): Promise<SkillLoadOutcome>;
  resumeFromStore(options?: ResumeSessionOptions): Promise<ResumeSessionResult>;
  recordTargetChanged(input: TargetChangedPayload & { traceContext: TraceContext }): Promise<void>;
  recordUserInputAutoResolutionUpdate(
    input: UserInputAutoResolutionUpdatedPayload & { traceContext?: TraceContext },
  ): Promise<void>;
  /** The output round of workflow run progress is added (the event source is in bootstrap's run service). */
  recordDynamicWorkflowRunProgress(
    input: DynamicWorkflowRunProgressPayload & { traceContext?: TraceContext },
  ): Promise<void>;
  /** Recovered dwf run tracking heavy arm (registry registration + started event + waiter + settlement notification). */
  /**
   * The onDemand session registers ten workflow tools (docs/dynamic-workflow/launch.md "On demand: activation").
   * no-op returns false when activated. Trigger points: Expansion of `/workflow`, Resume/Configuration/Direct Start of GUI, Cold Recovery.
   */
  activateDynamicWorkflowTools(input: {
    source: DynamicWorkflowActivationSource;
    traceContext?: TraceContext;
  }): Promise<boolean>;
  /**
   * Record that this session used a capability (docs/design/v2/model/session-features-header.md). Only increase, not decrease,
   * Already no-op returns false; subsequent model requests bring it in `x-pixcode-session-features`.
   */
  recordSessionFeature(input: {
    feature: ModelRequestSessionFeature;
    traceContext?: TraceContext;
  }): boolean;
  trackResumedDynamicWorkflowRun(input: {
    runId: string;
    toolCallId?: string;
    name?: string;
    traceContext?: TraceContext;
  }): Promise<void>;
  /**
   * The hub directly starts a saved workflow: parse + verification + compilation,
   * If it is clean, submit to start run, drop controlOnly to start the wheel, and register for background tracking. `app.startSavedWorkflow` capability
   * Implemented on the ground (port registered when present).
   */
  startSavedWorkflowRun(input: {
    name: string;
    scope?: SavedWorkflowScope;
    args?: Record<string, unknown>;
    traceContext?: TraceContext;
  }): Promise<StartSavedWorkflowRunResult>;
  /**
   * The GUI "Configuration" changes the subagent model and concurrency upper bound of a run: revising a new run, registering background tracking, and queuing the settings wheel with the same script.
   * Implementation of `app.amendWorkflowRunSettings` capability.
   */
  amendWorkflowRunSettings(
    input: AmendWorkflowRunSettingsInput,
  ): Promise<AmendWorkflowRunSettingsResult>;
  recordGoalStateChangeReminder(input: {
    text: string;
    traceContext?: TraceContext;
  }): Promise<void>;
  continueActiveTargetIfIdle(options?: {
    abortSignal?: AbortSignal;
    inputId?: string;
    intent?: TurnInputIntentMetadata;
    traceContext?: TraceContext;
    verifyBeforeContinue?: boolean;
  }): Promise<TurnResult | null>;
  continueActiveTargetLoop(options: ContinueActiveTargetLoopOptions): Promise<TurnResult | null>;
  stopActiveForegroundExecution(
    options?: StopActiveForegroundExecutionOptions,
  ): StopActiveForegroundExecutionResult;
  activatePausedTargetAfterResume(traceContext: TraceContext): Promise<SessionGoal | null>;
  executeTurn(
    input: string,
    attachments?: TurnState["attachments"],
    options?: ExecuteTurnOptions,
  ): Promise<TurnResult>;
  scheduleTools(toolCalls: ToolCall[]): Promise<ToolSchedule>;
  executeTools(
    toolCalls: ToolCall[],
    schedule: ToolSchedule,
    options?: ExecuteToolsOptions,
  ): Promise<ExecuteToolsResult>;
  emitPermissionRequest(toolCallId: ToolCallId, toolName: string, riskLevel: string): Promise<void>;
  resolvePermission(toolCallId: ToolCallId, decision: PermissionDecisionResult): Promise<void>;
  getPendingPermissionRequests(): PermissionBrokerRequest[];
  getProjection(): Promise<SessionProjection>;
  readBackgroundBashOutput(workId: string, sessionId?: string): Promise<BackgroundBashOutputResult>;
  cancelBackgroundTask(
    taskId: string,
    options?: { traceContext?: TraceContext },
  ): Promise<BackgroundTaskCancelResult>;
  stopBackgroundTask(
    taskId: string,
    options: RuntimeBackgroundStopOptions,
  ): Promise<RuntimeBackgroundStopResult>;
  cancelRunningRuntimeBackgroundTasks(input: {
    reason: "subagent_cancelled" | "session_closed";
    traceContext?: TraceContext;
  }): Promise<void>;
  sealBackgroundTaskNotifications(input: {
    reason: "subagent_terminal" | "subagent_cancelled";
    traceContext?: TraceContext;
  }): void;
  getSessionId(): SessionId;
  listWorkspaceCheckpoints(options?: { limit?: number }): Promise<WorkspaceCheckpointSummary[]>;
  forkWorkspaceFromCheckpoint(options?: {
    abortSignal?: AbortSignal;
    forkedSessionId?: SessionId;
    targetCheckpointId?: string;
    targetMessageId?: MessageId;
    traceContext?: TraceContext;
  }): Promise<WorkspaceForkResult>;
  forkStableConversationAtMessage(
    options: StableConversationForkOptions,
  ): Promise<WorkspaceForkResult>;
  createSelectionSideConversation(
    options: SelectionSideChatCreateOptions,
  ): Promise<WorkspaceForkResult>;
  forkConversationBeforeMessage(
    options: ConversationBeforeInputForkOptions,
  ): Promise<WorkspaceForkResult>;
  /**
   * conversation edit/retry of same-session branch cut primitive.
   *
   * This entry intentionally does not go through the executeTurn command queue: the combined file rewind will be executed at the end of the file transaction.
   * It is called within the commit gate; if `/rewind` is queued again, the current edit command will wait for itself to release the queue.
   */
  rewindConversationToMessage(options: {
    abortSignal?: AbortSignal;
    events: SessionEvent[];
    targetMessageId: MessageId;
    traceContext: TraceContext;
  }): Promise<ConversationRewindResult>;
  previewWorkspaceFileRewind(options?: {
    abortSignal?: AbortSignal;
    targetCheckpointId?: string;
    targetMessageId?: MessageId;
    targetMessageIds?: MessageId[];
    targetTurnId?: TurnId;
    traceContext?: TraceContext;
  }): Promise<WorkspaceFileRewindPreview>;
  applyWorkspaceFileRewind(options?: {
    abortSignal?: AbortSignal;
    targetCheckpointId?: string;
    targetMessageId?: MessageId;
    targetMessageIds?: MessageId[];
    targetTurnId?: TurnId;
    traceContext?: TraceContext;
    commitAfterApply?: () => Promise<void>;
  }): Promise<WorkspaceFileRewindApplyResult>;
  sampleModel(
    input: import("./methods/sample-model.js").SampleModelInput,
    options: { abortSignal: AbortSignal; traceContext?: TraceContext },
  ): Promise<import("@pixcode/shared/mcp-apps").McpAppsSamplingResult>;
  generateWorkspaceText(
    input: WorkspaceGenerateTextInput,
    options?: { abortSignal?: AbortSignal; traceContext?: TraceContext },
  ): Promise<WorkspaceGenerateTextResult>;
  testModelConnectivity(
    input: ModelConnectivityTestInput,
    options?: { abortSignal?: AbortSignal; traceContext?: TraceContext },
  ): Promise<void>;
  isProjectMemoryEnabled(): boolean;
  /** The default wait is up to 60 seconds; null waits for all scheduled extractions to end without setting a drain deadline. */
  drainMemoryExtractions(timeoutMs?: number | null): Promise<void>;
}

installAgentRuntimeMethods(AgentRuntime);
