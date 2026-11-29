import type {
  V4SessionDeletionParams,
  V4SessionDeletionExecuteParams,
  V4SessionDeletionPreview,
  V4SessionDeletionPreviewBatchParams,
  V4SessionDeletionPreviewBatchResult,
  V4SessionDeletionResult,
} from "@pixcode/shared/pixcode-protocol-v4";
import type { PluginUiToolResultNotification } from "@pixcode/shared/mcp-apps";
import type {
  ContextComposition,
  ContextCompositionChangedEvent,
  ModelRequestMetricsFact,
} from "@pixcode/shared/pixcode-protocol-v4";
import type { PixCodeAgentContextCompositionParams } from "#src/pixcode-agent/contextCompositionClient.js";
import type {
  PixCodeAgentPluginMentionItemsParams,
  PixCodeAgentPluginMentionItemsResult,
} from "#src/pixcode-agent/pluginHostQueriesClient.js";
import type {
  BackgroundBashOutputResult,
  SessionDebugSnapshot,
  PixCodeSessionContentProfile,
} from "@pixcode/shared";
/* eslint-disable max-lines -- PixCode agent service interface centrally declares protocol/session/workspace methods. Splitting will increase service descriptor migration costs. */
import type { RemoteConversationTelemetryEvent } from "@pixcode/shared/conversation-telemetry";
import type { Event, IDisposable } from "@pixcode/rpc";
import { ServiceChannels } from "@pixcode/shared";
import type { AppUsageRange, AppUsageSnapshot, PixCodeTaskTokenUsageResult } from "@pixcode/shared";
import type { DynamicWorkflowMode } from "@pixcode/shared";
import type { PixCodeAutomation, PixCodeAutomationRun } from "@pixcode/shared";
import type {
  PixCodeStorageStartupState,
  PixCodeDeliveryKind,
  PixCodeAgentMcpServer,
  PixCodeBackgroundTurnAttribution,
  TraceId,
  PixCodeSessionCompactResult,
  PixCodeSessionGoalAction,
  PixCodeSessionGoalResult,
  PixCodeMessageWithParts,
  ModelSelection,
  PixCodeSessionImportHistory,
  PixCodePermissionRequestParams,
  AgentLaneResourceSample,
  PixCodeMcpTelemetryEvent,
  PixCodeMcpResourceSample,
  PixCodeToolExecResource,
  PixCodeProcessChildProcess,
  PixCodeMcpDisconnectResult,
  PixCodeMcpListResult,
  WorkspaceMcpTrustDecision,
  PixCodeWorkspaceMcpTrustResult,
  PixCodePluginsListResult,
  PixCodePluginsOverviewResult,
  PixCodePluginsMarketplaceMutationResult,
  PixCodePluginsInstallResult,
  PixCodePluginsReferenceCatalogResult,
  PixCodeSkillsReferenceCatalogResult,
  PixCodeMcpReadResourceResult,
  PixCodeMcpUiCallToolResult,
  PixCodeMcpUiCancelCallResult,
  PixCodeMcpUiReadResourceResult,
  PixCodeMcpUiListResourcesResult,
  PixCodeMcpUiAppToolAcceptedResult,
  PixCodeMcpUiRegisterAppToolsResult,
  PixCodeMcpUiUnregisterAppToolsResult,
  PixCodeMcpUiListResourceTemplatesResult,
  PixCodePluginsListUiSurfacesResult,
  PixCodeWorkflowsDeleteResult,
  PixCodeWorkflowsForRunResult,
  PixCodeWorkflowsGetResult,
  PixCodeWorkflowsListResult,
  PixCodeWorkflowsMoveResult,
  PixCodeWorkflowsRunsResult,
  PixCodeWorkflowsSaveResult,
  PixCodeWorkflowsUpdateMetaResult,
  PixCodePluginsUninstallResult,
  PixCodePluginsRestoreBuiltinResult,
  PixCodePluginsConfigureResult,
  PixCodePluginsDescribeResult,
  PixCodePluginsValidateResult,
  PixCodePluginsSetEnabledResult,
  PixCodePluginsWorkspaceTrustResult,
  PixCodePluginsCancelOperationResult,
  PixCodePluginOperationProgressNotification,
  PixCodeProviderRuntimeHeadersRequestParams,
  RequestVerificationConfig,
  PixCodeProviderRuntimeHeadersCancelled,
  PixCodeProviderTestModelConnectivityParams,
  PixCodeProviderTestModelConnectivityResult,
  PixCodeUserInputRequestParams,
  PixCodeUserInputResponse,
  PixCodeSessionEvent,
  PixCodeSessionInfo,
  PixCodeSessionMode,
  PixCodeSessionPersistence,
  PixCodeSessionSendResult,
  PixCodeSessionRequestRuntimePreferencesParams,
  PixCodeSessionRuntimePreferencesResult,
  PixCodeSessionStateSnapshot,
  PixCodeSessionSubagentsResult,
  PixCodeStateUpdatedNotification,
  PixCodeTaskClientMode,
  PixCodeBrowserAmbientContext,
  PixCodeWorkspacePresentation,
  PixCodeWorkspaceGenerateTextResult,
  PixCodeWorkspaceGenerateTextParams,
  PixCodeWorkspaceHookTrustGrantResult,
  PixCodeAutomationBotDeliveryTarget,
} from "@pixcode/shared";
import type {
  ClientHello,
  CommandAck,
  CommandEnvelope,
  CommandKey,
  CommandsQueryResult,
  ConversationTopicWireCandidate,
  ConversationTelemetryInput,
  CuaPermissionObservation,
  ConversationRowTarget,
  HelloMessage,
  SessionsIndexTopicWireCandidate,
  SessionsIndexReconcileResult,
  V4AttachmentBeginResult,
  V4AttachmentChunkResult,
  V4AttachmentCommitResult,
  V4AttachmentPreviewSourceResult,
  V4AttachmentReadResult,
  V4ConversationAttachmentReadResult,
  V4ConversationAttachmentStatResult,
  V4ConnectionFlowState,
  V4ConversationFileChangesResult,
  V4ConversationFileRewindPreviewResult,
  V4ConversationInputPredictionResult,
  V4ConversationPlansResult,
  V4ConversationWorkflowRunEventsResult,
  V4ConversationWorkflowRunArtifactDataResult,
  V4ConversationWorkflowRunArtifactReadResult,
  V4ConversationWorkflowRunArtifactsResult,
  V4ConversationWorkflowRunNodeResultResult,
  V4ConversationWorkflowRunWorkspaceResult,
  V4ConversationWorkflowRunsResult,
  V4ConversationRowsRangeResult,
  V4ConversationResyncResult,
  V4ConversationSubscribeResult,
  V4SessionsIndexSubscribeResult,
  V4WorkspaceConfigSubscribeResult,
  WorkspaceConfigTopicWireCandidate,
} from "@pixcode/shared/pixcode-protocol-v4";
import type {
  V4SessionDataMeasureResult,
  V4SessionDataParams,
  V4SessionDataPurgeResult,
} from "@pixcode/shared/pixcode-protocol-v4";
import { createServiceDescriptor } from "../descriptors.js";

export * from "./pixcodeAgentPluginParams.js";
export * from "./pixcodeAgentWorkflowParams.js";
export type { PixCodeAgentContextCompositionParams } from "#src/pixcode-agent/contextCompositionClient.js";
export type {
  PixCodeAgentPluginMentionItemsParams,
  PixCodeAgentPluginMentionItemsResult,
} from "#src/pixcode-agent/pluginHostQueriesClient.js";
import type {
  PixCodeAgentAddPluginMarketplaceParams,
  PixCodeAgentAutomationIdParams,
  PixCodeAgentCancelPluginOperationParams,
  PixCodeAgentConfigurePluginParams,
  PixCodeAgentResetPluginConfigParams,
  PixCodeAgentCreateAutomationParams,
  PixCodeAgentDeleteAutomationRunParams,
  PixCodeAgentDescribePluginParams,
  PixCodeAgentInstallPluginParams,
  PixCodeAgentListMcpServerStatusesParams,
  PixCodeAgentPluginViewParams,
  PixCodeAgentPluginReferenceCatalogParams,
  PixCodeAgentSkillReferenceCatalogParams,
  PixCodeAgentReadMcpResourceParams,
  PixCodeAgentReadMcpResourceForUiParams,
  PixCodeAgentListMcpResourcesForUiParams,
  PixCodeAgentAppToolCallForUiParams,
  PixCodeAgentAppToolInstanceForUiParams,
  PixCodeAgentRegisterAppToolsForUiParams,
  PixCodeAgentResolveAppToolCallForUiParams,
  PixCodeAgentMcpResourceSubscriptionForUiParams,
  PixCodeAgentCallMcpToolForUiParams,
  PixCodeAgentCancelMcpToolCallForUiParams,
  PixCodeAgentResolveSuggestedPluginReferenceParams,
  PixCodeAgentRemovePluginMarketplaceParams,
  PixCodeAgentRestoreBuiltinPluginParams,
  PixCodeAgentSetPluginEnabledParams,
  PixCodeAgentSetWorkspacePluginTrustParams,
  PixCodeAgentSetAutomationEnabledParams,
  PixCodeAgentUninstallPluginParams,
  PixCodeAgentUpdatePluginMarketplaceParams,
  PixCodeAgentUpdatePluginParams,
  PixCodeAgentUpdateAutomationParams,
  PixCodeAgentValidatePluginParams,
  PixCodeAgentWorkspaceTarget,
} from "./pixcodeAgentPluginParams.js";
import type {
  PixCodeAgentDeleteSavedWorkflowParams,
  PixCodeAgentFindSavedWorkflowForRunParams,
  PixCodeAgentGetSavedWorkflowParams,
  PixCodeAgentListSavedWorkflowRunsParams,
  PixCodeAgentListSavedWorkflowsParams,
  PixCodeAgentMoveSavedWorkflowParams,
  PixCodeAgentSaveSavedWorkflowFromRunParams,
  PixCodeAgentUpdateSavedWorkflowMetaParams,
} from "./pixcodeAgentWorkflowParams.js";

export interface PixCodeAgentSessionTarget extends PixCodeAgentWorkspaceTarget {
  sessionId: string;
}

export interface PixCodeAgentResumeSessionParams extends PixCodeAgentSessionTarget {
  additionalDirectories?: string[];
  model?: ModelSelection;
  thoughtLevel?: string;
  mcpServers?: PixCodeAgentMcpServer[];
  // Cold recovery will rebuild the runtime, and the tool plane isolation must maintain the same security boundary as create (CUA only releases the pixcode-cua tool,
  // Ban Bash, etc.). Otherwise, the visible tool surface/execution permissions of the model after resume will be wider than when created.
  toolAllowlist?: string[];
  toolDenylist?: string[];
}

export interface PixCodeAgentInitializeResult {
  available: boolean;
  workspaceKey: string;
  protocolName?: string;
  protocolVersion?: number;
  transportKind?: "stdio" | "websocket";
  reason?: string;
  reasonCode?: "provider_not_ready";
}

export interface PixCodeAgentRunAutomationNowResult {
  status: "queued" | "duplicate";
}

export interface PixCodeAgentWorkspaceRuntimeIdentity {
  generation: number;
  identity: string;
  processId?: number;
  workspaceKey: string;
}

export const PIXCODE_AGENT_RUNTIME_UNAVAILABLE_CODE = "PIXCODE_AGENT_RUNTIME_UNAVAILABLE";

export type PixCodeAgentRuntimePolicy = "start-if-needed" | "existing-only";

export interface PixCodeAgentRuntimeLifecycleEvent extends PixCodeAgentWorkspaceTarget {
  workspaceKey: string;
  runtimeIdentity: PixCodeAgentWorkspaceRuntimeIdentity;
  state: "available" | "unavailable";
}

/**
 * The runtime process exited unexpectedly (later than unavailable for the same process, with known exit code). Only used to explain reasons to users;
 * The closing of rounds and subagents is given by CLI projection after reconnection, and the interface does not rewrite the session state accordingly.
 */
export interface PixCodeAgentRuntimeExitedEvent extends PixCodeAgentWorkspaceTarget {
  workspaceKey: string;
  runtimeIdentity: PixCodeAgentWorkspaceRuntimeIdentity;
  exitCode: number | null;
  signal: string | null;
  /** `native_out_of_memory`: Windows 0xE0000008, system commitable memory exhausted. */
  cause?: "native_out_of_memory";
  exitedAt: number;
}

export type PixCodeAgentCuaPermissionObservation = CuaPermissionObservation &
  PixCodeAgentWorkspaceTarget;

export interface PixCodeAgentCreateSessionParams extends PixCodeAgentWorkspaceTarget {
  projectId?: string | null;
  additionalDirectories?: string[];
  sessionId?: string;
  sessionTraceId?: TraceId;
  parentSessionId?: string;
  mode?: PixCodeSessionMode;
  model?: ModelSelection;
  persistence?: PixCodeSessionPersistence;
  thoughtLevel?: string;
  /** Automation executes session closing model renaming, keeping the first user query as a stable title. */
  titleGenerationEnabled?: boolean;
  mcpServers?: PixCodeAgentMcpServer[];
  toolAllowlist?: string[];
  toolDenylist?: string[];
  importedHistory?: PixCodeSessionImportHistory;
}

export interface PixCodeAgentListSessionsParams extends PixCodeAgentWorkspaceTarget {
  sessionIds?: string[];
  runtimePolicy?: PixCodeAgentRuntimePolicy;
  limit?: number;
}

export interface PixCodeAgentListSessionSubagentsParams extends PixCodeAgentSessionTarget {
  endedCursor?: string;
  endedLimit?: number;
  /** The host connection identity of the remote workspace; only used to select the existing Host and does not enter the CLI wire query. */
  remoteSessionId?: string;
}

export interface PixCodeAgentAppUsageParams {
  range: AppUsageRange;
  timeZone?: string;
}

export interface PixCodeAgentTaskTokenUsageParams extends PixCodeAgentSessionTarget {}

export interface PixCodeAgentReadSessionParams extends PixCodeAgentSessionTarget {
  deliveryKind?: PixCodeDeliveryKind;
  messageLimit?: number;
  afterSeq?: number;
  /** Passive indexes/observers can only read the existing runtime, and are prohibited from starting a session to read snapshots. */
  runtimePolicy?: PixCodeAgentRuntimePolicy;
  /** "index" is only for task index: returns a snapshot of the same structure with large payloads stripped off, and writing back the UI state is prohibited. */
  contentProfile?: PixCodeSessionContentProfile;
}

export interface PixCodeAgentReadSessionMessagesParams extends PixCodeAgentSessionTarget {
  afterMessageId?: string;
  limit?: number;
  direction?: "forward" | "backward";
}

export interface PixCodeAgentReadSessionEventsParams extends PixCodeAgentSessionTarget {
  afterSeq?: number;
  limit?: number;
  /** App background status reading only observes the existing CLI and does not restart due to the disappearance of the runtime. */
  runtimePolicy?: PixCodeAgentRuntimePolicy;
}

export type PixCodeAgentReadWorkspacePresentationParams = PixCodeAgentWorkspaceTarget;

export interface PixCodeAgentGrantWorkspaceHookTrustParams extends PixCodeAgentWorkspaceTarget {
  bundleDigest: string;
  hookDeclarationDigest: string;
}

export interface PixCodeAgentDisconnectMcpServerParams extends PixCodeAgentWorkspaceTarget {
  serverName: string;
  clearOAuthCredentials?: boolean;
}

export interface PixCodeAgentSendPromptParamsBase extends PixCodeAgentSessionTarget {
  modelSelection?: ModelSelection;
  modelSelectionBasis?: ModelSelection;
  modelExecution?: import("@pixcode/shared/pixcode-protocol-v4").CommandPayloadMap["sendText"]["modelExecution"];
  inputId?: string;
  queryId?: string;
  messageId?: string;
  sessionTraceId?: TraceId;
  content: string;
  attachments?: Record<string, unknown>[];
  /** Current IAB status of provider-only; UI/session persistence still uses the original content. */
  browserAmbientContext?: PixCodeBrowserAmbientContext;
  clientMode?: PixCodeTaskClientMode;
  expectedRevision?: number;
  expectedProviderRevision?: string;
  runtimeProviderHeaders?: Record<string, string>;
  toolDenylist?: string[];
  /** The stable pushback address of the Bot source turn; it can only be read by CronCreate in the current turn. */
  botDeliveryTarget?: PixCodeAutomationBotDeliveryTarget;
}

export type PixCodeAgentSendPromptParams = PixCodeAgentSendPromptParamsBase &
  PixCodeBackgroundTurnAttribution;

export interface PixCodeAgentCompactParams extends PixCodeAgentSessionTarget {
  inputId?: string;
  instructions?: string;
  expectedRevision?: number;
}

export interface PixCodeAgentGoalParams extends PixCodeAgentSessionTarget {
  inputId?: string;
  action: PixCodeSessionGoalAction;
  objective?: string;
  expectedRevision?: number;
}

export interface PixCodeAgentSetModelParams extends PixCodeAgentSessionTarget {
  model: ModelSelection;
  expectedRevision?: number;
  persistAsWorkspaceLastUsed?: boolean;
}

export interface PixCodeAgentSetThoughtLevelParams extends PixCodeAgentSessionTarget {
  thoughtLevel?: string;
  expectedRevision?: number;
  persistAsWorkspaceLastUsed?: boolean;
}

export interface PixCodeAgentSetModeParams extends PixCodeAgentSessionTarget {
  mode: PixCodeSessionMode;
  expectedRevision?: number;
}

export interface PixCodeAgentGenerateWorkspaceTextParams extends PixCodeAgentWorkspaceTarget {
  selection: PixCodeWorkspaceGenerateTextParams["selection"];
  prompt?: string;
  messages?: PixCodeWorkspaceGenerateTextParams["messages"];
  tools?: PixCodeWorkspaceGenerateTextParams["tools"];
  querySource: string;
  maxOutputTokens?: number;
  signal?: AbortSignal;
  /**
   * Protocol layer RPC timeout. The long request of the thinking model will exceed the protocol client default
   * 3 minutes; the caller must transparently transmit its own deadline here, otherwise the default timeout will be triggered first.
   * The process may also be misjudged to be stale by onRequestTimeout.
   */
  requestTimeoutMs?: number;
}

export interface PixCodeAgentTestModelConnectivityParams extends PixCodeAgentWorkspaceTarget {
  selection: PixCodeProviderTestModelConnectivityParams["selection"];
  signal?: AbortSignal;
}

// The Agent's complete authentication response was used when merging; the UI can only send back request verification, and the account authentication must be synthesized by the Host.
export type ProviderRuntimeHeadersUiResponse =
  | { headersApplied: true; runtimeProviderHeaders: Record<string, string>; errorMessage?: string }
  | { headersApplied: false; errorMessage?: string };

export interface PixCodeAgentRespondProviderRuntimeHeadersParams extends PixCodeAgentSessionTarget {
  requestId: string;
  response: ProviderRuntimeHeadersUiResponse;
}

export interface PixCodeAgentSessionRuntimePreferencesRequest extends PixCodeSessionRequestRuntimePreferencesParams {
  requestId: string;
}

export interface PixCodeAgentRespondSessionRuntimePreferencesParams {
  requestId: string;
  resolution:
    | { status: "resolved"; preferences: PixCodeSessionRuntimePreferencesResult }
    | { status: "failed"; message: string };
}

export interface PixCodeAgentSessionSubscribeParams extends PixCodeAgentSessionTarget {
  deliveryKind: PixCodeDeliveryKind;
  afterSeq?: number;
  includeSnapshot?: boolean;
  eventCoalescing?: {
    mode: "background-summary";
    intervalMs?: number;
  };
}

// ── v4 conversation channel (vertical cut)──
// The host only forwards: subscribe/unsubscribe/command is transparently transmitted to the CLI v4 gateway.
// v4/conversation/frame notifications are given to renderers by workspace fan-out.

export interface PixCodeAgentConversationSubscribeParams extends PixCodeAgentSessionTarget {
  retryInitialization?: string;
  /** Water level invariant: only allowed if the client really holds a consistent state at that moment. */
  base?: { logEpoch: string; seq: number };
  visibility?: "foreground" | "background";
}

export interface PixCodeAgentConversationUnsubscribeParams extends PixCodeAgentWorkspaceTarget {
  subscriptionId: string;
  runtimePolicy?: PixCodeAgentRuntimePolicy;
}

export interface PixCodeAgentConversationResyncParams extends PixCodeAgentWorkspaceTarget {
  subscriptionId: string;
  base: { logEpoch: string; seq: number } | null;
  forceSnapshot?: boolean;
  runtimePolicy?: PixCodeAgentRuntimePolicy;
}

/** Row paging query (rows/range): Press the cursor to take a window of historical rows upward. */
export interface PixCodeAgentConversationRowsRangeParams extends PixCodeAgentSessionTarget {
  /** Get rows with rowId < beforeRowId; default = forward from the current tail. */
  beforeRowId?: number;
  /** 1..rowsRangeMaxLimit(200). */
  limit: number;
  /**
   * Mobile preloading: read-only hot sessions. The workspace CLI is not running, the execution end is not supported, and the session is not in memory.
   * proto.sessionNotResident, does not start the process and does not cold restore.
   */
  residency?: "resident-only";
}

/** The final ExitPlanMode directory in the current active branch. */
export type PixCodeAgentConversationPlansParams = PixCodeAgentSessionTarget;

/** Mobile phone remote control input prediction (ghost hint); see docs/web-remote-control/mobile-input-prediction.md for line format. */
export interface PixCodeAgentConversationInputPredictionParams extends PixCodeAgentSessionTarget {
  /** The session revision currently seen by the mobile phone; participates in the CLI side cache key, and discards expired results accordingly in the return packet. */
  revision: number;
  /** Current draft; default/empty = predict next input, non-empty = continue draft. */
  draft?: string;
  /** Request id on the mobile phone side, echo as it is, used to discard expired reply packets. */
  requestId?: string;
}

/** Event log paging of workflow run (details page audit page); cursor = journal sequence. */
export interface PixCodeAgentConversationWorkflowRunEventsParams extends PixCodeAgentSessionTarget {
  runId: string;
  afterSequence?: number;
  limit?: number;
}

/** Enum for dwf run (discovery query after restart). */
export interface PixCodeAgentConversationWorkflowRunsParams extends PixCodeAgentSessionTarget {
  limit?: number;
}

// ── dwf user interface product──
// ⚠ Terminology: artifact = the output of the script published to **users** via `artifact.*` (file/markdown/preset Kanban),
// Not the top-level return value of run (the engine's internal name for the latter).

/** Product list; durable reading of UI cold recovery and hub details. */
export interface PixCodeAgentConversationWorkflowRunArtifactsParams extends PixCodeAgentSessionTarget {
  runId: string;
}

/** Preset number side of the kanban board; cursor = journal sequence (strictly greater than). */
export interface PixCodeAgentConversationWorkflowRunArtifactDataParams extends PixCodeAgentSessionTarget {
  runId: string;
  artifactId: string;
  afterSequence?: number;
  limit?: number;
}

/** Bytes of the content product, one piece at a time (≤ 512 KiB, shape verbatim as attachmentRead). */
export interface PixCodeAgentConversationWorkflowRunArtifactReadParams extends PixCodeAgentSessionTarget {
  runId: string;
  artifactId: string;
  version: number;
  offset: number;
  limit: number;
}

// ── dwf workspace transcript──
/** Light line listing: a run files.* / git.* / world.run line, without body. */
export interface PixCodeAgentConversationWorkflowRunWorkspaceParams extends PixCodeAgentSessionTarget {
  runId: string;
}

/** The body of a workspace node, conformally bounded by maxBytes (default and upper limit on CLI gateway side). */
export interface PixCodeAgentConversationWorkflowRunNodeResultParams extends PixCodeAgentSessionTarget {
  runId: string;
  siteId: string;
  ordinal: number;
  maxBytes?: number;
}

export interface PixCodeAgentBackgroundBashOutputParams extends PixCodeAgentSessionTarget {
  workId: string;
}

export interface PixCodeAgentConversationFileChangesParams extends PixCodeAgentSessionTarget {
  target: ConversationRowTarget;
  baseRevision: number;
  baseLogEpoch: string;
}

export interface PixCodeAgentConversationFileRewindPreviewParams extends PixCodeAgentSessionTarget {
  target: ConversationRowTarget;
  baseRevision: number;
  baseLogEpoch: string;
}

/**
 * Flag set when the managed worktree service within the Host process sends a command. Only commands with this flag can carry
 * createSession.cwd / worktreeCreation and forkAssistant.targetCwd; Symbol keys cannot be forged via RPC serialization.
 */
export const HOST_WORKTREE_COMMAND: unique symbol = Symbol("pixcode.hostWorktreeCommand");

export interface PixCodeAgentConversationCommandParams extends PixCodeAgentWorkspaceTarget {
  /** Host only consumption; explicit NULL indicates a global task and no project concepts are sent to the CLI. */
  projectId?: string | null;
  envelope: CommandEnvelope;
  /** Only managed worktree service settings within the Host process (see HOST_WORKTREE_COMMAND). */
  [HOST_WORKTREE_COMMAND]?: true;
  /** Only used within host for Browser Use runtime boundaries, does not enter v4 wire envelope. */
  clientMode?: PixCodeTaskClientMode;
}

export interface PixCodeAgentCommandsQueryParams extends PixCodeAgentWorkspaceTarget {
  clock?: true;
  commands: CommandKey[];
}

/** UI does not carry connectionId; connection scope injects wire identity with trusted carrier. */
export interface PixCodeAgentAttachmentBeginParams extends PixCodeAgentSessionTarget {
  uploadId: string;
  fileName: string;
  mime: string;
  totalBytes: number;
  totalChunks: number;
  checksum: string;
}

export interface PixCodeAgentAttachmentChunkParams extends PixCodeAgentSessionTarget {
  uploadId: string;
  chunkIndex: number;
  dataBase64: string;
}

export interface PixCodeAgentAttachmentTerminalParams extends PixCodeAgentSessionTarget {
  uploadId: string;
}

export interface PixCodeAgentAttachmentReadParams extends PixCodeAgentSessionTarget {
  ref: string;
  target?: ConversationRowTarget;
  attachmentIndex?: number;
  offset: number;
  limit: number;
}

export interface PixCodeAgentConversationAttachmentReadParams extends PixCodeAgentSessionTarget {
  ref: string;
  target: ConversationRowTarget;
  attachmentIndex: number;
  offset: number;
  limit: number;
}

export interface PixCodeAgentConversationAttachmentStatParams extends PixCodeAgentSessionTarget {
  ref: string;
  target: ConversationRowTarget;
  attachmentIndex: number;
}

export interface PixCodeAgentAttachmentPreviewSourceParams extends PixCodeAgentSessionTarget {
  ref: string;
  target?: ConversationRowTarget;
  attachmentIndex?: number;
}

/** Host scope internal transport control plane; connectionId can only be injected by trusted carrier. */
export interface PixCodeAgentConnectionFlowParams extends PixCodeAgentWorkspaceTarget {
  state: V4ConnectionFlowState;
}

/** sessions-index: workspace-level list subscription (no sessionId dimension). */
export interface PixCodeAgentSessionsIndexSubscribeParams extends PixCodeAgentWorkspaceTarget {
  base?: { logEpoch: string; seq: number };
  visibility?: "foreground" | "background";
  /**
   * Subscriber scope suffix: CLI focuses on subscription replacement by (connectionId, topic) judgment,
   * When multiple independent consumers (renderer sidebar/task-index syncer) in the host process subscribe to the same topic
   * Different connectionIds must be used, otherwise the subscription generations of each other will be replaced. Default shared host connection id.
   */
  subscriberScope?: string;
  /**
   * Passive observers such as task-list must use existing-only; when runtime does not exist, it returns stable unavailable.
   * Disable starting the Agent for the purpose of establishing a list subscription. The default is to keep the old behavior of explicit session entries.
   */
  runtimePolicy?: PixCodeAgentRuntimePolicy;
}

/** workspace-config: workspace-level configuration directory subscription (config options + slash directory). */
export interface PixCodeAgentWorkspaceConfigSubscribeParams extends PixCodeAgentWorkspaceTarget {
  base?: { logEpoch: string; seq: number };
  visibility?: "foreground" | "background";
  subscriberScope?: string;
  runtimePolicy?: PixCodeAgentRuntimePolicy;
}

/** Host is the current configuration bound to the App responder; the Agent wire protocol is not extended. */
export type PixCodeAgentProviderRuntimeHeadersRequest =
  PixCodeProviderRuntimeHeadersRequestParams & {
    requestVerificationConfig?: RequestVerificationConfig;
  };

export type PixCodeAgentServiceEvent =
  | { type: "session.event"; event: PixCodeSessionEvent }
  | { type: "state.updated"; notification: PixCodeStateUpdatedNotification }
  | { type: "permission.request"; request: PixCodePermissionRequestParams }
  | { type: "userInput.request"; request: PixCodeUserInputRequestParams }
  | {
      type: "userInput.response";
      requestId: string;
      response: PixCodeUserInputResponse;
    }
  | { type: "providerRuntimeHeaders.request"; request: PixCodeAgentProviderRuntimeHeadersRequest }
  | { type: "snapshot"; snapshot: PixCodeSessionStateSnapshot };

export interface PixCodeAgentAppRuntimePreferences {
  askUserQuestionAutoResolutionEnabled: boolean;
  modelIoFullRetentionEnabled?: boolean;
  pluginAutoRecommendationEnabled?: boolean;
}

export interface PixCodeAgentLocalRuntimeChildProcesses {
  pid: number;
  provider: string;
  workspacePath: string;
  lane?: string;
  children: PixCodeProcessChildProcess[];
}

export interface PixCodeAgentStorageStartupSnapshot {
  generation: number;
  state: PixCodeStorageStartupState | null;
}

export interface IPixCodeAgentService {
  /** The control plane does not require an account or model, and does not send ordinary protocol requests. */
  prepareStorage(params: PixCodeAgentWorkspaceTarget): Promise<void>;
  getStorageStartupState(
    params: PixCodeAgentWorkspaceTarget,
  ): Promise<PixCodeAgentStorageStartupSnapshot | null>;
  onDynamicStorageStartupState(
    params: PixCodeAgentWorkspaceTarget,
  ): Event<PixCodeAgentStorageStartupSnapshot>;
  initialize(params: PixCodeAgentWorkspaceTarget): Promise<PixCodeAgentInitializeResult>;
  /**
   * Synchronizes the app's global runtime preferences to all active workspaces; idle Agents must not be started for this purpose.
   */
  syncAppRuntimePreferences(preferences: PixCodeAgentAppRuntimePreferences): Promise<void>;
  /**
   * Signals of changes in user choice of dynamic workflow (docs/dynamic-workflow/launch.md "The user's choice"): Host recalculation
   * Validate mode and serially resend workspace/updateDynamicWorkflowPolicy. Hosts with authoritative local settings shall refer to the settings file;
   * desktop-attached remote Host takes precedence over the passed value (absent = follows the server). The idle Agent must not be started for this purpose.
   * The Host notes the selection and returns without waiting for a CLI response; the availability snapshot reread after the return is already in the new mode.
   */
  syncDynamicWorkflowUserMode(params: { mode?: DynamicWorkflowMode }): Promise<void>;
  getWorkspaceRuntimeIdentity(
    params: PixCodeAgentWorkspaceTarget,
  ): Promise<PixCodeAgentWorkspaceRuntimeIdentity>;
  createSession(params: PixCodeAgentCreateSessionParams): Promise<PixCodeSessionStateSnapshot>;
  resumeSession(params: PixCodeAgentResumeSessionParams): Promise<PixCodeSessionStateSnapshot>;
  listSessions(params: PixCodeAgentListSessionsParams): Promise<PixCodeSessionInfo[]>;
  listSessionSubagents(
    params: PixCodeAgentListSessionSubagentsParams,
  ): Promise<PixCodeSessionSubagentsResult>;
  getAppUsageStats(params: PixCodeAgentAppUsageParams): Promise<AppUsageSnapshot>;
  previewSessionDeletion?(params: V4SessionDeletionParams): Promise<V4SessionDeletionPreview>;
  /** Batch preflight: Grouped by workspace, each group is scanned once by CLI; the results are returned one by one in the order of items. */
  previewSessionDeletions?(
    params: V4SessionDeletionPreviewBatchParams,
  ): Promise<V4SessionDeletionPreviewBatchResult>;
  executeSessionDeletion?(params: V4SessionDeletionExecuteParams): Promise<V4SessionDeletionResult>;
  /** Measurement before deletion of project data: read-only, use the local runtime or management plane process, and do not start the Agent for a certain project. */
  measureSessionData?(params: V4SessionDataParams): Promise<V4SessionDataMeasureResult>;
  /**
   * Completely deletes session and directory memory. When the workspace already has an Agent process, hand it over to it (it holds the session running state and can determine whether it is running
   * and release the loaded session); otherwise, it is handed over to the management plane process. For use with this unit only.
   */
  purgeSessionData?(
    params: V4SessionDataParams & { workspace: PixCodeAgentWorkspaceTarget },
  ): Promise<V4SessionDataPurgeResult>;
  /** Whether the CLI of this workspace declares worktreeCwd in runtime/capabilities (only for calls within the Host process). */
  supportsWorktreeCwd?(target: PixCodeAgentWorkspaceTarget): Promise<boolean>;
  /**
   * Whether the CLI of this workspace declares extensionInputSource in runtime/capabilities (only for calls within the Host process).
   * Confirmation is required before sending a message on behalf of the extension; when false, the caller reports unavailable and is sent without removing the source.
   * (apps/pixcode-cli/docs/design/v2/conversation-input-source.md §7).
   */
  supportsExtensionInputSource?(target: PixCodeAgentWorkspaceTarget): Promise<boolean>;
  /**
   * Whether this workspace's CLI declares conversationQuoteComment in runtime/capabilities.
   * The renderer decides based on this whether to provide the selection "annotation" entry; if it is not implemented (old Host/remote), it will be treated as not supported.
   */
  supportsConversationQuoteComment?(target: PixCodeAgentWorkspaceTarget): Promise<boolean>;
  getTaskTokenUsage(params: PixCodeAgentTaskTokenUsageParams): Promise<PixCodeTaskTokenUsageResult>;
  readSession(params: PixCodeAgentReadSessionParams): Promise<PixCodeSessionStateSnapshot>;
  readSessionMessages(
    params: PixCodeAgentReadSessionMessagesParams,
  ): Promise<PixCodeMessageWithParts[]>;
  readSessionDebug(params: PixCodeAgentSessionTarget): Promise<SessionDebugSnapshot>;
  readSessionEvents(params: PixCodeAgentReadSessionEventsParams): Promise<PixCodeSessionEvent[]>;
  readWorkspacePresentation(
    params: PixCodeAgentReadWorkspacePresentationParams,
  ): Promise<PixCodeWorkspacePresentation>;
  /** No task/session Settings are pre-trusted; the Agent will rediscover and verify the canonical snapshot. */
  grantWorkspaceHookTrust(
    params: PixCodeAgentGrantWorkspaceHookTrustParams,
  ): Promise<PixCodeWorkspaceHookTrustGrantResult>;
  setWorkspaceMcpTrust(params: WorkspaceMcpTrustDecision): Promise<PixCodeWorkspaceMcpTrustResult>;
  listMcpServerStatuses(
    params: PixCodeAgentListMcpServerStatusesParams,
  ): Promise<PixCodeMcpListResult>;
  disconnectMcpServer?(
    params: PixCodeAgentDisconnectMcpServerParams,
  ): Promise<PixCodeMcpDisconnectResult>;
  listPlugins(params: PixCodeAgentPluginViewParams): Promise<PixCodePluginsListResult>;
  /**
   * Plugin conversation reference catalog:session-scoped read-only projection.
   * Use the workspace level agent client (session records only exist in this process), and do not use the independent plug-in management process.
   */
  getPluginReferenceCatalog(
    params: PixCodeAgentPluginReferenceCatalogParams,
  ): Promise<PixCodePluginsReferenceCatalogResult>;
  /** Composer Skill refers to the catalog; with sessionId, read the frozen snapshot of the runtime. */
  getSkillReferenceCatalog(
    params: PixCodeAgentSkillReferenceCatalogParams,
  ): Promise<PixCodeSkillsReferenceCatalogResult>;
  /** Plug-in UI: Read the `ui://` resource of the plug-in MCP; go to the workspace agent process where the session is located. */
  openMcpUiInstance(
    params: import("../plugin-ui-bridge/contract.js").PluginUiPrepareSandboxParams & {
      accountContext?: string;
    },
  ): Promise<import("@pixcode/shared/mcp-apps").McpAppInstance>;
  validateMcpUiInstance(
    params: import("../plugin-ui-bridge/contract.js").PluginUiPluginScope,
  ): Promise<void>;
  recycleMcpUiInstance(
    params: import("../plugin-ui-bridge/contract.js").PluginUiPluginScope,
  ): Promise<boolean>;
  closeMcpUiInstance(
    params: import("../plugin-ui-bridge/contract.js").PluginUiPluginScope,
  ): Promise<void>;
  readMcpResource(params: PixCodeAgentReadMcpResourceParams): Promise<PixCodeMcpReadResourceResult>;
  /** Plug-in UI: Tool call initiated by UI; reuses existing permissions for approval and does not generate transcript row. */
  sampleMcpApp(
    params: import("../plugin-ui-bridge/samplingContract.js").PluginUiSamplingParams,
  ): Promise<import("@pixcode/shared/mcp-apps").McpAppsSamplingResult>;
  cancelMcpAppSampling(
    params: import("../plugin-ui-bridge/samplingContract.js").PluginUiCancelSamplingParams,
  ): Promise<{ cancelled: boolean }>;
  callMcpToolForUi(params: PixCodeAgentCallMcpToolForUiParams): Promise<PixCodeMcpUiCallToolResult>;
  /** Plug-in UI cancels ongoing UI tool calls with callId; agent side aborts to MCP client. */
  cancelMcpToolCallForUi(
    params: PixCodeAgentCancelMcpToolCallForUiParams,
  ): Promise<PixCodeMcpUiCancelCallResult>;
  /** For `resources/read` initiated by the plug-in UI page, the agent limits are the same as the plug-in server, 8 MiB, and mimeType whitelist. */
  readMcpResourceForUi(
    params: PixCodeAgentReadMcpResourceForUiParams,
  ): Promise<PixCodeMcpUiReadResourceResult>;
  /** plug-in UI Initiated by the page resources/list,resources/templates/list,subscribe,unsubscribe acting. */
  listMcpResourcesForUi(
    params: PixCodeAgentListMcpResourcesForUiParams,
  ): Promise<PixCodeMcpUiListResourcesResult>;
  listMcpResourceTemplatesForUi(
    params: PixCodeAgentListMcpResourcesForUiParams,
  ): Promise<PixCodeMcpUiListResourceTemplatesResult>;
  subscribeMcpResourceForUi(params: PixCodeAgentMcpResourceSubscriptionForUiParams): Promise<void>;
  unsubscribeMcpResourceForUi(
    params: PixCodeAgentMcpResourceSubscriptionForUiParams,
  ): Promise<void>;
  /** App-Provided Tools: Page tool registration/logout and model call claim/postback (mailbox delivery v4 live incremental). */
  registerAppToolsForUi(
    params: PixCodeAgentRegisterAppToolsForUiParams,
  ): Promise<PixCodeMcpUiRegisterAppToolsResult>;
  unregisterAppToolsForUi(
    params: PixCodeAgentAppToolInstanceForUiParams,
  ): Promise<PixCodeMcpUiUnregisterAppToolsResult>;
  claimAppToolCallForUi(
    params: PixCodeAgentAppToolCallForUiParams,
  ): Promise<PixCodeMcpUiAppToolAcceptedResult>;
  resolveAppToolCallForUi(
    params: PixCodeAgentResolveAppToolCallForUiParams,
  ): Promise<PixCodeMcpUiAppToolAcceptedResult>;
  /** Plugin UI workspace level panel entry (plugin manifest `ui.surfaces[]` enabled). */
  listPluginUiSurfaces(
    params: PixCodeAgentWorkspaceTarget,
  ): Promise<PixCodePluginsListUiSurfacesResult>;
  // GUI hub for saved workflows: workspace level, no session, scan `<cwd>/.pixcode/workflows/` for each call.
  // Global file transfer `scope: "global"`: If the workspace is provided, it will be used as the carrier. If it is not provided, the services layer will choose the local carrier runtime.
  listSavedWorkflows(
    params: PixCodeAgentListSavedWorkflowsParams,
  ): Promise<PixCodeWorkflowsListResult>;
  getSavedWorkflow(params: PixCodeAgentGetSavedWorkflowParams): Promise<PixCodeWorkflowsGetResult>;
  updateSavedWorkflowMeta(
    params: PixCodeAgentUpdateSavedWorkflowMetaParams,
  ): Promise<PixCodeWorkflowsUpdateMetaResult>;
  deleteSavedWorkflow(
    params: PixCodeAgentDeleteSavedWorkflowParams,
  ): Promise<PixCodeWorkflowsDeleteResult>;
  listSavedWorkflowRuns(
    params: PixCodeAgentListSavedWorkflowRunsParams,
  ): Promise<PixCodeWorkflowsRunsResult>;
  // Move files with the same name between project files/global files:
  // `workspace` is the carrier (move to the project to transfer the target project, move to the global transfer to the source project), `to` is the drop-in file; the existing target will not be overwritten.
  moveSavedWorkflow(
    params: PixCodeAgentMoveSavedWorkflowParams,
  ): Promise<PixCodeWorkflowsMoveResult>;
  // Complete the "direct save" of the card (docs/dynamic-workflow/transcript-and-notifications.md): press runId from
  // The journal takes the script actually run by this run and writes it to disk without going through the model round. Both must bring a workspace (journal is there).
  saveSavedWorkflowFromRun(
    params: PixCodeAgentSaveSavedWorkflowFromRunParams,
  ): Promise<PixCodeWorkflowsSaveResult>;
  /** Which saved workflow corresponds to this run (derivation, not memorized); by the way, the actual parameters of run are prefilled for "run again". */
  findSavedWorkflowForRun(
    params: PixCodeAgentFindSavedWorkflowForRunParams,
  ): Promise<PixCodeWorkflowsForRunResult>;
  resolveSuggestedPluginReference(
    params: PixCodeAgentResolveSuggestedPluginReferenceParams,
  ): Promise<import("@pixcode/shared").PixCodePluginsResolveSuggestedReferenceResult>;
  /** Recommended Plugin first local check for operation-scoped refresh progress after missing. */
  onDynamicPluginOperationProgress(
    operationId: string,
  ): Event<PixCodePluginOperationProgressNotification>;
  getPluginsOverview(params: PixCodeAgentPluginViewParams): Promise<PixCodePluginsOverviewResult>;
  /**
   * Resource Manager: Enumerate all local Agent processes in this Host (including plugin / mcp-status lane),
   * And request `process/childProcesses` to each surviving runtime; a single runtime failure will only have its children empty.
   */
  collectLocalRuntimeChildProcesses(
    signal?: AbortSignal,
  ): Promise<PixCodeAgentLocalRuntimeChildProcesses[]>;
  addPluginMarketplace(
    params: PixCodeAgentAddPluginMarketplaceParams,
  ): Promise<PixCodePluginsMarketplaceMutationResult>;
  removePluginMarketplace(
    params: PixCodeAgentRemovePluginMarketplaceParams,
  ): Promise<PixCodePluginsMarketplaceMutationResult>;
  updatePluginMarketplace(
    params: PixCodeAgentUpdatePluginMarketplaceParams,
  ): Promise<PixCodePluginsMarketplaceMutationResult>;
  installPlugin(params: PixCodeAgentInstallPluginParams): Promise<PixCodePluginsInstallResult>;
  cancelPluginOperation(
    params: PixCodeAgentCancelPluginOperationParams,
  ): Promise<PixCodePluginsCancelOperationResult>;
  uninstallPlugin(
    params: PixCodeAgentUninstallPluginParams,
  ): Promise<PixCodePluginsUninstallResult>;
  updatePlugin(params: PixCodeAgentUpdatePluginParams): Promise<PixCodePluginsInstallResult>;
  restoreBuiltinPlugin(
    params: PixCodeAgentRestoreBuiltinPluginParams,
  ): Promise<PixCodePluginsRestoreBuiltinResult>;
  configurePlugin(
    params: PixCodeAgentConfigurePluginParams,
  ): Promise<PixCodePluginsConfigureResult>;
  resetPluginConfig(
    params: PixCodeAgentResetPluginConfigParams,
  ): Promise<PixCodePluginsConfigureResult>;
  validatePlugin(params: PixCodeAgentValidatePluginParams): Promise<PixCodePluginsValidateResult>;
  describePlugin(params: PixCodeAgentDescribePluginParams): Promise<PixCodePluginsDescribeResult>;
  setPluginEnabled(
    params: PixCodeAgentSetPluginEnabledParams,
  ): Promise<PixCodePluginsSetEnabledResult>;
  setWorkspacePluginTrust(
    params: PixCodeAgentSetWorkspacePluginTrustParams,
  ): Promise<PixCodePluginsWorkspaceTrustResult>;
  // ---- Scheduled task (automation) management ----
  listAutomations(params: PixCodeAgentWorkspaceTarget): Promise<PixCodeAutomation[]>;
  listAllAutomations(): Promise<PixCodeAutomation[]>;
  createAutomation(params: PixCodeAgentCreateAutomationParams): Promise<PixCodeAutomation>;
  updateAutomation(params: PixCodeAgentUpdateAutomationParams): Promise<PixCodeAutomation | null>;
  deleteAutomation(params: PixCodeAgentAutomationIdParams): Promise<void>;
  setAutomationEnabled(params: PixCodeAgentSetAutomationEnabledParams): Promise<void>;
  restartAutomation(params: PixCodeAgentAutomationIdParams): Promise<void>;
  runAutomationNow(
    params: PixCodeAgentAutomationIdParams,
  ): Promise<PixCodeAgentRunAutomationNowResult>;
  listAutomationRuns(params: PixCodeAgentAutomationIdParams): Promise<PixCodeAutomationRun[]>;
  deleteAutomationRun(params: PixCodeAgentDeleteAutomationRunParams): Promise<void>;
  generateWorkspaceText(
    params: PixCodeAgentGenerateWorkspaceTextParams,
  ): Promise<PixCodeWorkspaceGenerateTextResult>;
  testModelConnectivity(
    params: PixCodeAgentTestModelConnectivityParams,
  ): Promise<PixCodeProviderTestModelConnectivityResult>;
  /**
   * @deprecated: The send primary path has converged for the v4 sendText command. There are only two consumption points left——
   * adapter with attachment input fallback (removed after the attachment command surface is implemented) and pixcodeSessionService
   * pass-through; reuse of new code is prohibited.
   */
  sendPrompt(params: PixCodeAgentSendPromptParams): Promise<PixCodeSessionSendResult>;
  compactSession(params: PixCodeAgentCompactParams): Promise<PixCodeSessionCompactResult>;
  goalSession(params: PixCodeAgentGoalParams): Promise<PixCodeSessionGoalResult>;
  closeSession(
    params: PixCodeAgentSessionTarget & { expectedPersistence?: "deferred" | "immediate" },
  ): Promise<boolean>;
  /**
   * Uninstall all resident sessions where cwd is located in directory (session/releaseUnderDirectory, docs/git/worktree.md §8.3).
   * Session selection and busyness are determined by the CLI. When any session is busy, it will not be uninstalled. Only existing processes are used; there are no resident sessions when there are no processes.
   */
  releaseSessionsUnderDirectory?(
    params: PixCodeAgentWorkspaceTarget & { directory: string },
  ): Promise<{ released: string[]; busy: string[] }>;
  /**
   * Query the CLI's decision on a command by commandId (commands/query); used internally by Host to confirm failed session commands
   * Whether it is actually executed (docs/git/worktree.md §3.5). The CLI returns "unknown" when there is no record.
   */
  queryCommandResult?(
    params: PixCodeAgentWorkspaceTarget & { key: CommandKey },
  ): Promise<CommandAck | "unknown">;
  setModel(params: PixCodeAgentSetModelParams): Promise<PixCodeSessionStateSnapshot>;
  setThoughtLevel(params: PixCodeAgentSetThoughtLevelParams): Promise<PixCodeSessionStateSnapshot>;
  setMode(params: PixCodeAgentSetModeParams): Promise<PixCodeSessionStateSnapshot>;
  respondProviderRuntimeHeaders(
    params: PixCodeAgentRespondProviderRuntimeHeadersParams,
  ): Promise<void>;
  respondSessionRuntimePreferences(
    params: PixCodeAgentRespondSessionRuntimePreferencesParams,
  ): Promise<void>;
  /**
   * The Start Plan runtime-auth bridge of v4 UI only requires local pending request events.
   * The old `session/subscribe` cannot be opened additionally for this, otherwise the old replay/continuous read path will be
   * Bringing back v4 pane.
   */
  onDynamicProviderRuntimeHeadersRequest(
    params: PixCodeAgentSessionTarget,
  ): Event<PixCodeAgentProviderRuntimeHeadersRequest>;
  /**
   * Workspace-level subscription entry for Start Plan runtime headers (used by production responders).
   * Bug reason (2026-08-16 web remote control stuck): The session-level entry is only mounted and subscribed with the desktop pane.
   * When creating a new web remote control session, there is no pane on the desktop and no responder on the web side. The verification request remains pending.
   * The task is permanently "in progress". Desktop windows use this entry to maintain a resident responder for each open workspace tab;
   * When subscribing, first register the live listener and then add pending according to the workspaceKey prefix, which has the same semantics as the session level.
   */
  onDynamicWorkspaceProviderRuntimeHeadersRequest(
    params: PixCodeAgentWorkspaceTarget,
  ): Event<PixCodeAgentProviderRuntimeHeadersRequest>;
  /** Only the verification cancellation of this workspace is delivered, and it does not belong to the conversation stream. */
  onDynamicWorkspaceProviderRuntimeHeadersCancelled(
    params: PixCodeAgentWorkspaceTarget,
  ): Event<PixCodeProviderRuntimeHeadersCancelled>;
  onDynamicSessionRuntimePreferencesRequest(): Event<PixCodeAgentSessionRuntimePreferencesRequest>;
  /**
   * CLI process-level resource sample, with lane label marked by services (CLI itself does not know the lane).
   * Use dynamic events to prevent the RPC service from buffering periodic events when no one subscribes;
   * This event does not belong to the session/conversation continuous or replayable state.
   */
  onDynamicProcessResourceSample(): Event<AgentLaneResourceSample>;
  /** Workspace prompt for plug-in startup timeout; re-invest the downgrade fact of the current process when subscribing. */
  onDynamicPluginStartupDegraded(params: PixCodeAgentWorkspaceTarget): Event<void>;
  /** MCP process life cycle and low-frequency memory events are only reported to ARMS by trusted Host relay. */
  /** Only trusted Host relay subscription; mobile phone statistics do not depend on renderer life cycle. */
  onDynamicRemoteConversationTelemetry(): Event<RemoteConversationTelemetryEvent>;

  onDynamicMcpTelemetry(): Event<PixCodeMcpTelemetryEvent>;
  /** MCP process tree resource facts are only provided for trusted Host summary reporting. */
  onDynamicMcpResourceSamples(): Event<PixCodeMcpResourceSample[]>;
  /** Bash completion de facto, only trusted Host resource bypass subscription. */
  onDynamicToolExecResource(): Event<PixCodeToolExecResource>;
  /**
   * @deprecated Old protocol subscription interface (session/subscribe + session/event + state.updated).
   * task-index syncer has migrated v4 sessions-index/workspace-config frame;
   * Only pixcodeTaskServiceAdapter.onDynamicTaskEvent (replayable read path) consumption is left.
   * The write path has converged v4 command plane; this subscription is the read path projection source.
   */
  onDynamicSessionEvent(
    params: PixCodeAgentSessionSubscribeParams,
  ): Event<PixCodeAgentServiceEvent>;
  // ── v4 conversation channel (vertical cut)──
  /** After the RPC attachment is established, first read the host trusted hello. */
  helloConversationV4(): Promise<HelloMessage>;
  /** ClientHello is sent back after hello verification; metadata cannot cover connection mode/profile. */
  initializeConversationV4(clientHello: ClientHello): Promise<void>;
  /** For trusted host relay/facade only; terminal RPC caller must be rejected by connection scope. */
  setConnectionFlowStateV4(params: PixCodeAgentConnectionFlowParams): Promise<void>;
  subscribeConversationV4(
    params: PixCodeAgentConversationSubscribeParams,
  ): Promise<V4ConversationSubscribeResult>;
  resyncConversationV4(
    params: PixCodeAgentConversationResyncParams,
  ): Promise<V4ConversationResyncResult>;
  unsubscribeConversationV4(params: PixCodeAgentConversationUnsubscribeParams): Promise<void>;
  /** rows/range row paging query (loadOlder cursor fills up the history). */
  conversationRowsRangeV4(
    params: PixCodeAgentConversationRowsRangeParams,
  ): Promise<V4ConversationRowsRangeResult>;
  conversationPlansV4(
    params: PixCodeAgentConversationPlansParams,
  ): Promise<V4ConversationPlansResult>;
  /** Input prediction: read-only, stateless; when the Host switch is turned off/no runtime/failure, an empty result will be returned and no error will be thrown. */
  conversationInputPredictionV4(
    params: PixCodeAgentConversationInputPredictionParams,
  ): Promise<V4ConversationInputPredictionResult>;
  /** Workflow run event log paging; same family as plans (read-only, stateless, timeout retransmission safe). */
  conversationWorkflowRunEventsV4(
    params: PixCodeAgentConversationWorkflowRunEventsParams,
  ): Promise<V4ConversationWorkflowRunEventsResult>;
  /** workflow run enumeration; discovered after journal-backed restart. */
  conversationWorkflowRunsV4(
    params: PixCodeAgentConversationWorkflowRunsParams,
  ): Promise<V4ConversationWorkflowRunsResult>;
  /** User interface product list of workflow run; same family as plans (read-only, stateless, timeout and reissue safe). */
  conversationWorkflowRunArtifactsV4(
    params: PixCodeAgentConversationWorkflowRunArtifactsParams,
  ): Promise<V4ConversationWorkflowRunArtifactsResult>;
  /** Preset the item paging of the Kanban board; the hook uses the itemCount change as a signal to pull in increments. */
  conversationWorkflowRunArtifactDataV4(
    params: PixCodeAgentConversationWorkflowRunArtifactDataParams,
  ): Promise<V4ConversationWorkflowRunArtifactDataResult>;
  /** Bytes of content products, one piece at a time; authorization is on the CLI side (the journal line is the basis for fetching bytes). */
  conversationWorkflowRunArtifactReadV4(
    params: PixCodeAgentConversationWorkflowRunArtifactReadParams,
  ): Promise<V4ConversationWorkflowRunArtifactReadResult>;
  /** List of dwf workspace transcripts. */
  conversationWorkflowRunWorkspaceV4(
    params: PixCodeAgentConversationWorkflowRunWorkspaceParams,
  ): Promise<V4ConversationWorkflowRunWorkspaceResult>;
  /** The bounded body of a workspace node. */
  conversationWorkflowRunNodeResultV4(
    params: PixCodeAgentConversationWorkflowRunNodeResultParams,
  ): Promise<V4ConversationWorkflowRunNodeResultResult>;
  backgroundBashOutputV4(
    params: PixCodeAgentBackgroundBashOutputParams,
  ): Promise<BackgroundBashOutputResult>;
  conversationFileChangesV4(
    params: PixCodeAgentConversationFileChangesParams,
  ): Promise<V4ConversationFileChangesResult>;
  conversationFileRewindPreviewV4(
    params: PixCodeAgentConversationFileRewindPreviewParams,
  ): Promise<V4ConversationFileRewindPreviewResult>;
  sendConversationCommandV4(params: PixCodeAgentConversationCommandParams): Promise<CommandAck>;
  queryConversationCommandsV4(
    params: PixCodeAgentCommandsQueryParams,
  ): Promise<CommandsQueryResult>;
  attachmentBeginV4(params: PixCodeAgentAttachmentBeginParams): Promise<V4AttachmentBeginResult>;
  attachmentChunkV4(params: PixCodeAgentAttachmentChunkParams): Promise<V4AttachmentChunkResult>;
  attachmentCommitV4(
    params: PixCodeAgentAttachmentTerminalParams,
  ): Promise<V4AttachmentCommitResult>;
  attachmentAbortV4(params: PixCodeAgentAttachmentTerminalParams): Promise<void>;
  /** Desktop local has sent video source query; remote and Web return chunked. */
  attachmentPreviewSourceV4(
    params: PixCodeAgentAttachmentPreviewSourceParams,
  ): Promise<V4AttachmentPreviewSourceResult>;
  /** Sent image/video Read-only block query;connection scope Inject trusted workspace connect. */
  attachmentReadV4(params: PixCodeAgentAttachmentReadParams): Promise<V4AttachmentReadResult>;
  /** Share reads userInput attachments, allowing non-media types such as text/plain. */
  conversationAttachmentReadV4(
    params: PixCodeAgentConversationAttachmentReadParams,
  ): Promise<V4ConversationAttachmentReadResult>;
  /** Share selection phase only reads userInput attachment metadata, and does not read the complete content. */
  conversationAttachmentStatV4(
    params: PixCodeAgentConversationAttachmentStatParams,
  ): Promise<V4ConversationAttachmentStatResult>;
  getSessionLifecycle(
    params: PixCodeAgentSessionTarget,
  ): Promise<import("@pixcode/shared").SessionLifecycleSnapshot | null>;
  ensureSessionReady(params: PixCodeAgentSessionTarget): Promise<void>;
  stopSessionRuntime(params: PixCodeAgentSessionTarget): Promise<void>;
  restartSessionRuntime(params: PixCodeAgentSessionTarget): Promise<void>;
  /** Independent of the lifecycle facts of the conversation publisher that can be released. */
  onDynamicSessionLifecycle(
    params: PixCodeAgentWorkspaceTarget,
  ): Event<import("@pixcode/shared").SessionLifecycleSnapshot>;
  /** Workspace-level downstream frame stream (v4/conversation/frame), the renderer can route it by itself according to the topic. */
  onDynamicConversationFrame(
    params: PixCodeAgentWorkspaceTarget,
  ): Event<ConversationTopicWireCandidate>;
  /** Workspace-level live telemetry fact; connection facade exposed only to trusted desktop-continuous downstream. */
  onDynamicLocalTtftFacts(
    params: PixCodeAgentWorkspaceTarget,
  ): Event<import("@pixcode/shared").LocalTtftFacts>;
  onDynamicConversationTelemetryFact(
    params: PixCodeAgentWorkspaceTarget,
  ): Event<ConversationTelemetryInput>;
  /**
   * context composition (apps/pixcode-cli/docs/design/v2/model/context-composition.md §3.6).
   * existing-only: There is no running CLI in the workspace, the session is not in memory, the old CLI (method-not-found) returns null, and the CLI is not started.
   */
  getContextComposition?(
    params: PixCodeAgentContextCompositionParams,
  ): Promise<ContextComposition | null>;
  // Note: readPluginUserOptions for reading the user layer settings (including sensitive values) of this plug-in is intentionally not on this interface. The entire service
  // The PixCodeAgent channel is exposed via RPC (desktop Renderer; mobile remote control allowlist also includes it), and it will be called by any client if it hangs here.
  // Window Host is obtained in-process via getPluginUserOptionsReader(services) of node.ts (see pluginHostQueriesClient.ts).
  /**
   * Input box `@` Candidate for panel `tool` target (docs/plugins/extension-host.md §16.6). existing-only：
   * No running CLI throws runtime-unavailable; session not in CLI memory throws -32004; other failed `data.code` is
   * `plugin_mention_*`. The tool calls the MCP App authorization chain of the session, and may wait for user approval in the session for the first time.
   * Old CLI (method-not-found) → `{ supported: false }`. No cancellation is designed, the caller only uses the latest result.
   */
  getPluginMentionItems?(
    params: PixCodeAgentPluginMentionItemsParams,
  ): Promise<PixCodeAgentPluginMentionItemsResult>;
  /** Context composition change: only with revision number, live-only; call getContextComposition as needed after receiving it. */
  onDynamicContextCompositionChanged?(
    target: PixCodeAgentWorkspaceTarget,
  ): Event<ContextCompositionChangedEvent>;
  /**
   * Model request metrics (docs/monitoring/conversation-telemetry-v4.md "Model request metrics"): one for each completed request,
   * With usage and first content time; distinguish main wheel and bypass by querySource. The old CLI is not distributed.
   */
  onDynamicModelRequestMetrics?(
    target: PixCodeAgentWorkspaceTarget,
  ): Event<ModelRequestMetricsFact>;
  /** Host consumes the idle life cycle of the resident CLI; does not participate in chat snapshot recovery. */
  onDynamicOffPeakLifecycle(
    params: PixCodeAgentWorkspaceTarget,
  ): Event<import("@pixcode/shared").OffPeakLifecycleNotification>;
  controlOffPeakExecutionV4(
    params: PixCodeAgentWorkspaceTarget & {
      control: import("@pixcode/shared").OffPeakControlParams;
    },
  ): Promise<import("@pixcode/shared").OffPeakControlResult>;
  /** Observe the CUA permissions of all local live tasks in the current window; history, remote and replayable are not included in this event. */
  onDynamicCuaPermissionObservation(): Event<PixCodeAgentCuaPermissionObservation>;
  /** Create plug-in pages in local desktop windows without relying on conversation subscriptions. */
  onDynamicPluginUiToolResult(): Event<
    PluginUiToolResultNotification & { workspacePath: string; workspaceIdentity?: string }
  >;
  /** Read-only CLI persistence fact; does not restore session running instance. The old remote end may not provide this capability. */
  reconcileSessionsIndexV4?(
    params: PixCodeAgentWorkspaceTarget & { sessionIds: string[] },
  ): Promise<SessionsIndexReconcileResult>;
  // ── M5 sessions-index channel (list active)──
  subscribeSessionsIndexV4(
    params: PixCodeAgentSessionsIndexSubscribeParams,
  ): Promise<V4SessionsIndexSubscribeResult>;
  resyncSessionsIndexV4(
    params: PixCodeAgentConversationResyncParams,
  ): Promise<V4ConversationResyncResult>;
  unsubscribeSessionsIndexV4(params: PixCodeAgentConversationUnsubscribeParams): Promise<void>;
  /** Workspace-level sessions-index downstream frame stream (same notification as conversation, split according to topic prefix). */
  onDynamicSessionsIndexFrame(
    params: PixCodeAgentWorkspaceTarget,
  ): Event<SessionsIndexTopicWireCandidate>;
  // ── workspace-config channel (configuration directory activity; task-index syncer consumption)──
  subscribeWorkspaceConfigV4(
    params: PixCodeAgentWorkspaceConfigSubscribeParams,
  ): Promise<V4WorkspaceConfigSubscribeResult>;
  resyncWorkspaceConfigV4(
    params: PixCodeAgentConversationResyncParams,
  ): Promise<V4ConversationResyncResult>;
  unsubscribeWorkspaceConfigV4(params: PixCodeAgentConversationUnsubscribeParams): Promise<void>;
  /** workspace-level workspace-config downstream frame stream (same notification as conversation, split according to topic prefix). */
  onDynamicWorkspaceConfigFrame(
    params: PixCodeAgentWorkspaceTarget,
  ): Event<WorkspaceConfigTopicWireCandidate>;
  /**
   * (CLI reconnection and resubscription): Agent process replacement notification (timeout recycling/restarting after crash).
   * v4 subscription lives in the CLI process memory and becomes invalid when the process is replaced; subscriber (task-index syncer, etc.)
   * After receiving it, you must resend subscribe to the workspaceKey, otherwise the frame flow will be silently interrupted.
   */
  onAgentRuntimeRestarted(listener: (event: { workspaceKey: string }) => void): IDisposable;
  /**
   * Agent client publishes available after completing registration in the service, and publishes unavailable after the current client is closed.
   * This is the only lifecycle signal for passive observer attach/detach and does not express user usage leases.
   */
  onAgentRuntimeLifecycle?: (
    listener: (event: PixCodeAgentRuntimeLifecycleEvent) => void,
  ) => IDisposable;
  /** The current runtime process exits unexpectedly; the interface prompts the reason accordingly and provides reconnection. */
  onAgentRuntimeExited?: (listener: (event: PixCodeAgentRuntimeExitedEvent) => void) => IDisposable;
  /** Whether the current desktop-local CUA turn is still executing, used for Helper recovery to avoid recycling the Agent midway. */
  hasActiveCuaOperationTurn(): boolean;
  disposeWorkspace(
    params: PixCodeAgentWorkspaceTarget & { releasePreparation?: boolean },
  ): Promise<void>;
  disposeAll(): void;
}

export const IPixCodeAgentService = createServiceDescriptor<IPixCodeAgentService>(
  ServiceChannels.PixCodeAgent,
);
