import type { AgentRuntime } from "./agent-runtime.js";
import type { McpSession } from "../mcp/runtime/session.js";
import { PermissionService, ToolScheduler } from "./deps.js";
import type { ModelRequestSessionFeature, ToolSearchMcpState } from "@pixcode/contracts";
import type { PromptSnapshot } from "./helpers/prompt-snapshot.js";
import type { TotalTokensBudgetState } from "./helpers/total-tokens-budget.js";
import type { InstructionRefreshReason } from "../context/types.js";
import type { McpServerClass } from "../mcp/runtime/session.js";
import type {
  Logger,
  ModelSelection,
  EventReducer,
  MessageId,
  TurnId,
  ModelToolContract,
  PermissionBrokerPort,
  SessionEventSink,
  SessionEventStorePort,
  SessionId,
  SessionMailboxPort,
  SessionStorePort,
  ContextSourcePort,
  ContextSourceSnapshot,
  ExecutionPort,
  FileSystemPort,
  HookRunner,
  ImageProcessorPort,
  PdfDocumentPort,
  SkillLoadOutcome,
  SkillPort,
  McpPort,
  DynamicWorkflowRunPort,
  ModelCatalogPort,
  SubagentPort,
  ToolArtifactStorePort,
  TraceContext,
  MessageHistory,
  ReadFileStateMap,
  ToolExecutor,
  ToolRegistry,
  ContextBuilder,
  ContextBuildResult,
  PendingInputEditLock,
} from "./deps.js";
import type {
  ActiveTurnSteeringState,
  ActiveTurnStartReservation,
  ActiveForegroundExecutionState,
  ForegroundPromotionLeaseState,
  AgentRuntimeConfig,
  AgentRuntimeDeps,
  BackgroundTaskNotificationSealReason,
  PendingModelChangeTimeline,
  ProviderRuntimeHeadersPort,
  MainTurnCacheHitAggregate,
  McpStartupPolicy,
  RuntimeTurnFileChangeMap,
} from "./types.js";
import type { RuntimeCommandQueue } from "./command-queue.js";
import type { RuntimeTaskRegistry } from "../runtime-task/registry.js";
import type { WorkflowBlockedReminderClock } from "../runtime-task/workflow-blocked-reminder.js";
import type { BackgroundSubagentStallClock } from "../subagent/background-stall.js";
import type { DynamicWorkflowActivationSource } from "./methods/dynamic-workflow-activation.js";
import type { AgentRuntimeCoreMethods } from "./internal-methods.js";
import type { AgentRuntimeTurnMethods } from "./internal-turn-methods.js";
import type { AgentRuntimeHookMethods } from "./internal-hook-methods.js";
import type { MemoryRecallState } from "../memory/recall/index.js";
import type { ProjectMemoryRecallPrefetch } from "./helpers/project-memory-recall.js";
import type { ProjectMemoryExtractionScheduler } from "./helpers/project-memory-extraction.js";
import type { ProjectMemoryUpdate } from "./helpers/project-memory-dream.js";
import type { RuntimeTelemetryFacade } from "../telemetry/runtime-telemetry.js";
import type { WorkspaceHookRuntimeAdmissionPort } from "../hooks/workspace-hook-runtime-admission.js";

/**
 * Status facts: pending / needsAuth / failed write announcement metadata; sources and deniedTools are only in memory
 * Used to calculate the reason for revocation and not persisted.
 */
export type McpServerStatusFacts = ToolSearchMcpState & {
  needsAuth: string[];
  sources: Record<string, McpServerClass>;
  deniedTools?: string[];
};

export interface AgentRuntimeInternal
  extends AgentRuntimeCoreMethods, AgentRuntimeTurnMethods, AgentRuntimeHookMethods {
  sessionId: SessionId;
  turnNumber: number;
  config: AgentRuntimeConfig;
  permissionService: PermissionService;
  permissionBroker: PermissionBrokerPort;
  toolScheduler: ToolScheduler;
  eventReducer: EventReducer;
  eventStore: SessionEventStorePort;
  rootTraceContext: TraceContext;
  appVersion: string;
  logger?: Logger;
  eventSinks: Set<SessionEventSink>;
  now: () => Date;
  isRemoteWorkspace: () => boolean;
  createChildMcpAccess: AgentRuntime["createChildMcpAccess"];
  registry: ToolRegistry;
  executor: ToolExecutor;
  hookRunner?: HookRunner;
  workspaceHookAdmission?: WorkspaceHookRuntimeAdmissionPort;
  modelFactory: AgentRuntimeDeps["modelFactory"];
  modelIoDir?: string;
  providerRuntimeHeadersPort?: ProviderRuntimeHeadersPort;
  readReplyLanguage?: AgentRuntimeDeps["readReplyLanguage"];
  browserControlPort?: AgentRuntimeDeps["browserControlPort"];
  modelRequestAdmission?: AgentRuntimeDeps["modelRequestAdmission"];
  sessionModelSelection: ModelSelection | undefined;
  messageHistory: MessageHistory;
  readFileState: ReadFileStateMap;
  cachedTools: ModelToolContract[] | null;
  /** First assemble the selected session tool run position; branch refresh reuses it and cannot fall back to another implementation. */
  sessionControlKind?: "cli" | "app";
  /** Whether the workflow tool surface has been registered (launch.md "On demand: activation"); true when a non-onDemand session is born. */
  dynamicWorkflowToolsActivated: boolean;
  dynamicWorkflowActivationSource?: DynamicWorkflowActivationSource;
  /** Capability tags used in this session (session-features module is the only writer); only increases, not decreases. */
  sessionFeatures: Set<ModelRequestSessionFeature>;
  /** session-features entry is written to the end of the queue; written serially to prevent the old collection from overwriting the new collection. */
  sessionFeaturesWrite: Promise<void>;
  contextBuilder: ContextBuilder | null;
  contextInitialized: boolean;
  contextSourceSnapshot?: ContextSourceSnapshot;
  // The Git just read when a new session is initialized has not been used for declaration; it is cleared after the first judgment and is not set for the restored session.
  sessionStartGitPrefetch?: boolean;
  // This runtime has confirmed that it is not the directory of the Git warehouse; the same directory will no longer be checked (the directory will be discovered by the new runtime after git init).
  nonGitDirectories?: Set<string>;
  // The runtime restored from storage has not read the warehouse itself; it is cleared after the first environment bulletin is read.
  repositoryRecheckPending?: boolean;
  latestContextBuildResult?: ContextBuildResult;
  // Reason for instruction increment: session_start if not set; compaction is changed to compaction after submission and reread, and will not be changed back again.
  instructionRefreshReason?: InstructionRefreshReason;
  // The instruction file and Memory index path that could not be read during the latest read (written when rereading is used during startup and compaction); do not count as deletions.
  unreadableInstructionPaths?: ReadonlySet<string>;
  // Prompt snapshot of the main session (helpers/prompt-snapshot.ts is the only writer); undefined None, null has been cleared.
  promptSnapshot?: PromptSnapshot | null;
  memoryRoot?: string;
  memoryIndexContent?: string;
  memoryRecallState: MemoryRecallState;
  memoryRecallPrefetch?: ProjectMemoryRecallPrefetch;
  memoryExtractionScheduler?: ProjectMemoryExtractionScheduler;
  memoryDreamLastScanAtMs: number;
  pendingMemoryUpdate?: ProjectMemoryUpdate;
  contextSourcePort?: ContextSourcePort;
  skillPort?: SkillPort;
  mcpPort?: McpPort;
  mcpSession?: McpSession;
  mcpStartupPolicy: McpStartupPolicy;
  /** MCP initialization has read the workspace admission once; then a real new input triggers a reread. */
  mcpTrustAdmissionRead: boolean;
  residencyBlockingWorkCount: number;
  residencyBlockingWork: Set<Promise<unknown>>;
  /** MCP tool name and collection signature registered during initialization/last refresh. */
  registeredMcpToolNames?: string[];
  /** MCP tool name → server name that has been provided to the model in this session; used to explain the reason after the tool leaves the directory. */
  offeredMcpTools: Map<string, string>;
  /** Main agent request has been sent WaitForMcpServers: always provided thereafter (latched, only in memory). */
  mcpServerWaitDeclared: boolean;
  /** assistant reply id → The number of milliseconds used to wait for unregistered tools; calls within the same reply share the budget. */
  mcpPendingToolWaitByResponse: Map<string, number>;
  /** server name → The connection that has been waiting for the full budget (updatedAt of the connection status); the same connection is no longer waiting. */
  mcpPendingToolWaitExhausted: Map<string, string>;
  mcpToolsSignature?: string;
  /** Server status classification when the snapshot was last applied; ToolSearch announcement and request tool projections read it. */
  mcpServerStatusFacts?: McpServerStatusFacts;
  subagentPort?: SubagentPort;
  getAgentDefinitions: NonNullable<AgentRuntimeDeps["getAgentDefinitions"]>;
  prepareAgentDefinitions: (input: {
    signal: AbortSignal;
    traceContext: TraceContext;
  }) => Promise<void>;

  dynamicWorkflowRunPort?: DynamicWorkflowRunPort;
  modelCatalogPort?: ModelCatalogPort;
  runtimeTaskRegistry: RuntimeTaskRegistry;
  /**
   * "Run still owes a decision and the main agent is idle" reminder clock (methods/dynamic-workflow-blocked-reminder.ts). on real runtime
   * Always present; optional only so that handwritten local runtime stubs don't have to take it.
   */
  workflowBlockedReminder?: WorkflowBlockedReminderClock;
  /** Background Agent no progress reminder (subagent/background-stall.ts). */
  subagentStallReminder?: BackgroundSubagentStallClock;
  branchGeneration: number;
  artifactStore?: ToolArtifactStorePort;
  executionPort?: ExecutionPort;
  fileSystemPort?: FileSystemPort;
  imageProcessorPort?: ImageProcessorPort;
  pdfDocumentPort?: PdfDocumentPort;
  skillLoadOutcome?: SkillLoadOutcome;
  workingDirectory: string;
  workspaceRoot: string;
  sessionStore?: SessionStorePort;
  sessionMailboxPort?: SessionMailboxPort;
  sessionPersisted: boolean;
  needsPlanModeExitReminder: boolean;
  /** The "Backend Agent that was interrupted when the previous generation runtime exited" reminder will appear during the reconciliation and will be cleared before the next round of requests. */
  pendingPreviousRuntimeAgentNotice?: string;
  /** The agentId created from the parent transcript during resume → sub-agent output file; after cold recovery, press SendMessage to find metadata.json. */
  transcriptAgentOutputFiles: Map<string, string>;
  latestConversationMessageId?: MessageId;
  latestAssistantMessageId?: MessageId;
  latestAssistantTurnId?: TurnId;
  mainTurnCacheHitAggregate: MainTurnCacheHitAggregate;
  /** Counter for token budget countdown; only in memory, restarts when resume. */
  totalTokensBudget: TotalTokensBudgetState;
  currentTurnFileChanges: RuntimeTurnFileChangeMap;
  lastAssistantCompletedAtMs?: number;
  autoCompactConsecutiveFailures: number;
  runtimeCommandQueue: RuntimeCommandQueue;
  runtimeCommandDrainActive: boolean;
  activeForegroundExecution?: ActiveForegroundExecutionState;
  foregroundPromotionLease?: ForegroundPromotionLeaseState;
  activeTurn?: ActiveTurnSteeringState;
  activeTurnStartReservation?: ActiveTurnStartReservation;
  pendingInputSequence: number;
  pendingInputReservations: Map<string, string>;
  pendingInputEditLocks: Map<string, PendingInputEditLock>;
  permissionFullAccessPending?: boolean;
  pendingInputDrains?: number;
  lastPermissionGrantId?: string;
  queueAutoDrain: boolean;
  queueExternalDrainActive: boolean;
  shuttingDown: boolean;
  readonly shutdownSignal: AbortSignal;
  workChanged: Set<() => void>;
  backgroundTaskNotificationsSealed: boolean;
  backgroundTaskNotificationSealReason?: BackgroundTaskNotificationSealReason;
  pendingModelChangeTimeline?: PendingModelChangeTimeline;
  pendingWorktreeCreation?: import("@pixcode/contracts").WorktreeCreationFact;
  sessionStartHookRan: boolean;
  sessionTitleGenerationAttempted: boolean;
  agentTelemetry: RuntimeTelemetryFacade;
}
