import {
  V4_SESSION_DELETION_PREVIEW_BATCH_MAX,
  v4SessionDeletionPreviewSchema,
  v4SessionDeletionPreviewBatchResultSchema,
  v4SessionDeletionResultSchema,
  type V4SessionDeletionPreviewBatchItem,
} from "@pixcode/shared/pixcode-protocol-v4";
import { sessionLifecycleSnapshotSchema, type SessionLifecycleSnapshot } from "@pixcode/shared";
import { credentialCipherRequestSchema } from "@pixcode/shared";
import {
  executeCredentialCipherRequest,
  type CredentialCipher,
} from "@pixcode/shared/credential-security";
import {
  getNetworkErrorCodes,
  isNetworkFailure,
} from "#src/providers/api/networkErrorClassifier.js";
import {
  isProjectTokenTransportFailureCode,
  PIXCODE_PROVIDER_CONFIG_NETWORK_ERROR,
  PIXCODE_PROVIDER_PROJECT_TOKEN_NETWORK_ERROR,
  pixcodeProviderRuntimeHeadersErrorCode,
} from "@pixcode/shared";
import { RemoteConversationTelemetry } from "#src/conversation-telemetry/remoteConversationTelemetry.js";
import { toAgentPluginDiscoveryTelemetry } from "#src/plugins/pluginManagementService.js";
import {
  remoteConversationTelemetryEventSchema,
  type RemoteConversationTelemetryEvent,
} from "@pixcode/shared/conversation-telemetry";
import {
  resolveWorkspaceTelemetryDetail,
  type RendererTelemetryEventPayload,
} from "@pixcode/shared";
import { isAuxiliarySessionKind } from "@pixcode/shared";
import { createAppControlReverseRpc } from "#src/app-control/index.js";
import type { AppControlService } from "#src/app-control/contract.js";
import { SessionControlError } from "@pixcode/session-control/contracts";
import {
  pluginUiToolResultNotificationSchema,
  type PluginUiToolResultNotification,
} from "@pixcode/shared/mcp-apps";
import {
  supportsHistoryFirst,
  supportsPluginDiscoveryUi,
  supportsPluginExtensionSummary,
  ensureGenUiContextSupport,
  supportsHighspeedCardOwner,
} from "./independentPlanSupport.js";
import { supportsResidentRowsRange } from "./resident-rows-range/contract.js";
import {
  offPeakControlParamsSchema,
  offPeakControlResultSchema,
  offPeakLifecycleNotificationSchema,
  type OffPeakLifecycleNotification,
  type OffPeakControlParams,
} from "@pixcode/shared";
import {
  requiresRequestVerification,
  type RequestVerificationConfig,
  allowRequestVerificationHeaders,
  requestVerificationInteractionAvailable,
} from "@pixcode/shared";
import { pixcodeMcpUiSamplingResultSchema } from "@pixcode/shared";
import { MCP_APPS_SAMPLING_TRANSPORT_TIMEOUT_MS } from "@pixcode/shared/mcp-apps";
import {
  channelReplyRequestSchema,
  type ChannelReplyHostRequest,
  type ChannelReplyResult,
} from "@pixcode/shared";
import { requestPluginReferenceCatalog } from "#src/pixcode-agent/pluginReferenceCatalogRequest.js";
import {
  localTtftFactsSchema,
  sessionDebugSnapshotSchema,
  type LocalTtftFacts,
} from "@pixcode/shared";
/* oxlint-disable eslint(max-lines) -- PixCode Protocol transport, notification wiring, and app-facing session methods must share the same client/emitter context. */
import { ensureIndependentPlanSupport } from "./independentPlanSupport.js";
import { isRemoteInputPredictionEnabled } from "./inputPredictionSwitch.js";
import { randomUUID } from "node:crypto";
import { createTopicResourceBridge } from "./topicResourceBridge.js";
import { uploadTopicResourceToClient } from "./topicResourceUpload.js";
import {
  pixcodeTopicResourceCancelParamsSchema,
  type PixCodeTopicResourceReadParams,
  type PixCodeProtocolTrace,
  type PixCodePromptAttachment,
} from "@pixcode/shared";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { Emitter } from "@pixcode/rpc";
import type { IDisposable } from "@pixcode/rpc";
import type {
  AccountProviderConfigSnapshot,
  ModelSelectionView,
  ProviderSource,
} from "@pixcode/provider";
import { completeNewModelSelection } from "@pixcode/provider";
import type { OffPeakClientConfig } from "#src/coding-plan-subscription/codingPlanSubscription.js";
import {
  subagentRuntimeConfigSchema,
  pixcodeSubagentsReadRuntimeConfigParamsSchema,
  pixcodeSessionReadReplyLanguageParamsSchema,
  type SubagentRuntimeConfig,
  PIXCODE_SESSION_RUNTIME_PREFERENCES_REQUEST_TIMEOUT_MS,
  formatLogPrefix,
  resolveWorkspaceKey,
  type TraceId,
  PIXCODE_AGENT_PROVIDER,
  PIXCODE_AGENT_PROVIDER_NOT_READY_CODE,
  PIXCODE_AGENT_PROVIDER_NOT_READY_REASON,
  PIXCODE_MODEL_REASONING_SEPARATOR,
  isRemoteWorkspaceIdentity,
  PIXCODE_PROTOCOL_NAME,
  PIXCODE_PROTOCOL_VERSION,
  pixcodeMcpDisconnectResultSchema,
  pixcodeMcpListResultSchema,
  pixcodeWorkspaceMcpTrustResultSchema,
  pixcodePermissionRequestParamsSchema,
  pixcodeBrowserListParamsSchema,
  pixcodeBrowserExecuteParamsSchema,
  pixcodePluginsConfigureResultSchema,
  pixcodePluginsInstallResultSchema,
  pixcodePluginsListResultSchema,
  pixcodePluginsMarketplaceMutationResultSchema,
  pixcodePluginsOverviewResultSchema,
  pixcodeProcessChildProcessesResultSchema,
  type PixCodeProcessChildProcess,
  pixcodeSkillsReferenceCatalogResultSchema,
  pixcodeMcpReadResourceResultSchema,
  pixcodeMcpUiCallToolResultSchema,
  pixcodeMcpUiCancelCallResultSchema,
  pixcodeMcpUiReadResourceResultSchema,
  pixcodeMcpUiListResourcesResultSchema,
  pixcodeMcpUiAppToolAcceptedResultSchema,
  pixcodeMcpUiRegisterAppToolsResultSchema,
  pixcodeMcpUiUnregisterAppToolsResultSchema,
  pixcodeMcpUiListResourceTemplatesResultSchema,
  pixcodeMcpUiResourceSubscriptionResultSchema,
  pixcodePluginsListUiSurfacesResultSchema,
  pixcodeWorkflowsDeleteResultSchema,
  pixcodeWorkflowsForRunResultSchema,
  pixcodeWorkflowsGetResultSchema,
  pixcodeWorkflowsListResultSchema,
  pixcodeWorkflowsMoveResultSchema,
  pixcodeWorkflowsRunsResultSchema,
  pixcodeWorkflowsSaveResultSchema,
  pixcodeWorkflowsUpdateMetaResultSchema,
  pixcodePluginsResolveSuggestedReferenceResultSchema,
  pixcodePluginOperationProgressNotificationSchema,
  pixcodePluginsRestoreBuiltinResultSchema,
  pixcodePluginsSetEnabledResultSchema,
  pixcodePluginsWorkspaceTrustResultSchema,
  pixcodePluginsCancelOperationResultSchema,
  pixcodePluginsUninstallResultSchema,
  pixcodePluginsValidateResultSchema,
  pixcodePluginsDescribeResultSchema,
  pixcodeAutomationCheckTaskBindingParamsSchema,
  pixcodeAutomationCreateParamsSchema,
  pixcodeAutomationDeleteParamsSchema,
  pixcodeAutomationPauseParamsSchema,
  pixcodeAutomationListParamsSchema,
  pixcodeAutomationUpdateParamsSchema,
  pixcodeOffPeakCreateParamsSchema,
  pixcodeOffPeakListParamsSchema,
  OFF_PEAK_PROVIDER_IDS,
  pixcodeComputerUseOperationEventSchema,
  pixcodeProviderRuntimeHeadersCancelledSchema,
  pixcodeProviderRuntimeHeadersRequestParamsSchema,
  pixcodeProviderRefreshRegistryResultSchema,
  pixcodeProviderTestModelConnectivityResultSchema,
  pixcodeOfficialMcpAuthHeadersRequestParamsSchema,
  type OfficialAuthConsumerKind,
  summarizeOfficialMcpIdentityHeaders,
  pixcodeProtocolEmptyResultSchema,
  pixcodeProtocolMethods,
  pixcodeProtocolNotifications,
  pixcodeMcpTelemetryEventSchema,
  pixcodeMcpResourceSamplesSchema,
  pixcodeToolExecResourceSchema,
  pixcodeProcessResourceSampleSchema,
  pixcodeSessionCloseResultSchema,
  pixcodeSessionReleaseUnderDirectoryResultSchema,
  pixcodeSessionCompactResultSchema,
  pixcodeSessionEventsResultSchema,
  pixcodeSessionGoalResultSchema,
  pixcodeSessionListResultSchema,
  pixcodeSessionSubagentsResultSchema,
  pixcodeSessionMessagesResultSchema,
  pixcodeSessionEventSchema,
  pixcodeSessionSendResultSchema,
  pixcodeSessionRequestRuntimePreferencesParamsSchema,
  pixcodeRuntimeCapabilitiesSchema,
  pixcodeSessionRuntimePreferencesResultSchema,
  pixcodeSessionStateSnapshotSchema,
  pixcodeSessionSubscribeResultSchema,
  pixcodeStateUpdatedNotificationSchema,
  pixcodeUserInputRequestParamsSchema,
  pixcodeWorkspacePresentationSchema,
  pixcodeWorkspaceCancelGenerateTextResultSchema,
  pixcodeWorkspaceGenerateTextResultSchema,
  pixcodeWorkspaceHookTrustGrantResultSchema,
  pixcodeWorkspaceUpdateInteractionPreferencesResultSchema,
  pixcodeWorkspaceUpdateModelIoPreferencesResultSchema,
  pixcodeProviderUpdateAccountConfigResultSchema,
  type PixCodeSessionStateSnapshot,
  type PixCodeAutomation,
  type PixCodeAutomationRun,
  pixcodeWorkspaceUpdateOffPeakToolPolicyResultSchema,
  pixcodeWorkspaceUpdateDynamicWorkflowPolicyResultSchema,
  type DynamicWorkflowClientConfig,
  type DynamicWorkflowMode,
  applyDynamicWorkflowUserMode,
  createDynamicWorkflowClientConfig,
  DEFAULT_DYNAMIC_WORKFLOW_MODE,
  DYNAMIC_WORKFLOW_MODE_ON_FETCH_FAILURE,
  isDynamicWorkflowModeEnabled,
  normalizeDynamicWorkflowMode,
  type AgentLaneResourceSample,
  type ProcessResourceCliLane,
  type PixCodeMcpTelemetryEvent,
  type PixCodeMcpResourceSample,
  type PixCodeToolExecResource,
  type PixCodePluginOperationProgressNotification,
  type PixCodeTaskMode,
} from "@pixcode/shared";
import { createServiceLogger } from "#src/logger/serviceLogger.js";
import { createOfficialMcpIssuanceAudit } from "#src/official-mcp/officialMcpIssuanceAudit.js";
import type {
  AccountRequestAuthMaterial,
  IAccountRequestAuthService,
} from "#src/model-provider/accountRequestAuthService.js";
import {
  mergeAutomationMutationToolDenylist,
  mergeOffPeakMutationToolDenylist,
} from "#src/pixcode-agent/automationToolPolicy.js";
import { PIXCODE_AGENT_RUNTIME_UNAVAILABLE_CODE } from "./pixcodeAgent.js";
import { createContextCompositionClient } from "#src/pixcode-agent/contextCompositionClient.js";
import {
  createPluginHostQueriesClient,
  type PluginUserOptionsReader,
} from "#src/pixcode-agent/pluginHostQueriesClient.js";
import type {
  PixCodeProtocolRequestId,
  ModelSelection,
  PixCodeProviderRuntimeHeadersRequestParams,
  PixCodeProviderRuntimeHeadersCancelled,
  PixCodeSessionEvent,
  PixCodeSessionRuntimePreferencesScope,
  PixCodeSavedWorkflowScope,
  PixCodeStateUpdatedNotification,
  PixCodeWorkspacePresentation,
  PixCodeWorkspaceRef,
  PixCodeSessionRuntimePreferencesResult,
} from "@pixcode/shared";
import type {
  IPixCodeAgentService,
  PixCodeAgentBackgroundBashOutputParams,
  PixCodeAgentAppRuntimePreferences,
  PixCodeAgentRuntimeExitedEvent,
  PixCodeAgentRuntimeLifecycleEvent,
  PixCodeAgentAddPluginMarketplaceParams,
  PixCodeAgentAppUsageParams,
  PixCodeAgentCancelPluginOperationParams,
  PixCodeAgentCompactParams,
  PixCodeAgentConfigurePluginParams,
  PixCodeAgentResetPluginConfigParams,
  PixCodeAgentCreateSessionParams,
  PixCodeAgentDisconnectMcpServerParams,
  PixCodeAgentInstallPluginParams,
  PixCodeAgentGenerateWorkspaceTextParams,
  PixCodeAgentTestModelConnectivityParams,
  PixCodeAgentGoalParams,
  PixCodeAgentGrantWorkspaceHookTrustParams,
  PixCodeAgentInitializeResult,
  PixCodeAgentListSessionsParams,
  PixCodeAgentListSessionSubagentsParams,
  PixCodeAgentReadWorkspacePresentationParams,
  PixCodeAgentReadSessionEventsParams,
  PixCodeAgentReadSessionMessagesParams,
  PixCodeAgentReadSessionParams,
  PixCodeAgentRemovePluginMarketplaceParams,
  PixCodeAgentRespondProviderRuntimeHeadersParams,
  PixCodeAgentRespondSessionRuntimePreferencesParams,
  PixCodeAgentResumeSessionParams,
  PixCodeAgentSendPromptParams,
  PixCodeAgentServiceEvent,
  PixCodeAgentProviderRuntimeHeadersRequest,
  PixCodeAgentSessionSubscribeParams,
  PixCodeAgentSessionTarget,
  PixCodeAgentSessionRuntimePreferencesRequest,
  PixCodeAgentTaskTokenUsageParams,
  PixCodeAgentSetModeParams,
  PixCodeAgentSetModelParams,
  PixCodeAgentSetPluginEnabledParams,
  PixCodeAgentSetWorkspacePluginTrustParams,
  PixCodeAgentSetThoughtLevelParams,
  PixCodeAgentPluginReferenceCatalogParams,
  PixCodeAgentSkillReferenceCatalogParams,
  PixCodeAgentReadMcpResourceParams,
  PixCodeAgentCallMcpToolForUiParams,
  PixCodeAgentCancelMcpToolCallForUiParams,
  PixCodeAgentReadMcpResourceForUiParams,
  PixCodeAgentListMcpResourcesForUiParams,
  PixCodeAgentAppToolCallForUiParams,
  PixCodeAgentAppToolInstanceForUiParams,
  PixCodeAgentRegisterAppToolsForUiParams,
  PixCodeAgentResolveAppToolCallForUiParams,
  PixCodeAgentMcpResourceSubscriptionForUiParams,
  PixCodeAgentDeleteSavedWorkflowParams,
  PixCodeAgentFindSavedWorkflowForRunParams,
  PixCodeAgentGetSavedWorkflowParams,
  PixCodeAgentListSavedWorkflowRunsParams,
  PixCodeAgentListSavedWorkflowsParams,
  PixCodeAgentMoveSavedWorkflowParams,
  PixCodeAgentSaveSavedWorkflowFromRunParams,
  PixCodeAgentSavedWorkflowTarget,
  PixCodeAgentUpdateSavedWorkflowMetaParams,
  PixCodeAgentResolveSuggestedPluginReferenceParams,
  PixCodeAgentPluginViewParams,
  PixCodeAgentUninstallPluginParams,
  PixCodeAgentUpdatePluginParams,
  PixCodeAgentRestoreBuiltinPluginParams,
  PixCodeAgentUpdatePluginMarketplaceParams,
  PixCodeAgentValidatePluginParams,
  PixCodeAgentDescribePluginParams,
  PixCodeAgentListMcpServerStatusesParams,
  PixCodeAgentWorkspaceTarget,
  PixCodeAgentCuaPermissionObservation,
  PixCodeAgentCreateAutomationParams,
  PixCodeAgentUpdateAutomationParams,
  PixCodeAgentAutomationIdParams,
  PixCodeAgentSetAutomationEnabledParams,
  PixCodeAgentDeleteAutomationRunParams,
  PixCodeAgentAttachmentBeginParams,
  PixCodeAgentAttachmentChunkParams,
  PixCodeAgentAttachmentReadParams,
  PixCodeAgentConversationAttachmentReadParams,
  PixCodeAgentConversationAttachmentStatParams,
  PixCodeAgentAttachmentPreviewSourceParams,
  PixCodeAgentAttachmentTerminalParams,
  PixCodeAgentConversationCommandParams,
  PixCodeAgentCommandsQueryParams,
  PixCodeAgentConversationFileChangesParams,
  PixCodeAgentConversationFileRewindPreviewParams,
  PixCodeAgentConversationRowsRangeParams,
  PixCodeAgentConversationPlansParams,
  PixCodeAgentConversationInputPredictionParams,
  PixCodeAgentConversationWorkflowRunEventsParams,
  PixCodeAgentConversationWorkflowRunArtifactDataParams,
  PixCodeAgentConversationWorkflowRunArtifactReadParams,
  PixCodeAgentConversationWorkflowRunArtifactsParams,
  PixCodeAgentConversationWorkflowRunNodeResultParams,
  PixCodeAgentConversationWorkflowRunWorkspaceParams,
  PixCodeAgentConversationWorkflowRunsParams,
  PixCodeAgentConversationResyncParams,
  PixCodeAgentConversationSubscribeParams,
  PixCodeAgentConversationUnsubscribeParams,
  PixCodeAgentConnectionFlowParams,
  PixCodeAgentSessionsIndexSubscribeParams,
  PixCodeAgentWorkspaceConfigSubscribeParams,
} from "./pixcodeAgent.js";
import { HOST_WORKTREE_COMMAND } from "./pixcodeAgent.js";
import {
  backgroundBashOutputResultSchema,
  v4BackgroundBashOutputParamsSchema,
  V4_WIRE_PROTOCOL_VERSION,
  PROTOCOL_V4_LIMITS,
  clientHelloSchema,
  commandAckSchema,
  commandPayloadSchemas,
  commandsQueryParamsSchema,
  commandsQueryResultSchema,
  conversationTopic,
  parseConversationTopic,
  parseSessionsIndexTopic,
  parseWorkspaceConfigTopic,
  conversationTopicWireCandidateSchema,
  conversationTelemetryFactSchema,
  turnAdmissionTelemetrySchema,
  cuaPermissionObservationSchema,
  sessionsIndexTopic,
  sessionsIndexReconcileResultSchema,
  sessionsIndexTopicWireCandidateSchema,
  MAX_LEGACY_TASK_IDS_PER_SUBSCRIBE,
  V4_METHODS,
  V4_NOTIFICATIONS,
  v4AttachmentAbortResultSchema,
  v4AttachmentBeginResultSchema,
  v4AttachmentChunkResultSchema,
  v4AttachmentCommitResultSchema,
  v4AttachmentPreviewSourceParamsSchema,
  v4AttachmentPreviewSourceResultSchema,
  v4AttachmentReadParamsSchema,
  v4AttachmentReadResultSchema,
  v4ConversationAttachmentReadParamsSchema,
  v4ConversationAttachmentReadResultSchema,
  v4ConversationAttachmentStatParamsSchema,
  v4ConversationAttachmentStatResultSchema,
  v4ConnectionFlowResultSchema,
  v4ConversationFileChangesResultSchema,
  v4ConversationFileRewindPreviewResultSchema,
  v4ConversationRowsRangeResultSchema,
  v4ConversationPlansResultSchema,
  v4ConversationInputPredictionResultSchema,
  emptyInputPredictionResult,
  v4ConversationWorkflowRunEventsResultSchema,
  v4ConversationWorkflowRunArtifactDataResultSchema,
  v4ConversationWorkflowRunArtifactReadResultSchema,
  v4ConversationWorkflowRunArtifactsResultSchema,
  v4ConversationWorkflowRunNodeResultResultSchema,
  v4ConversationWorkflowRunWorkspaceResultSchema,
  v4ConversationWorkflowRunsResultSchema,
  v4ConversationResyncResultSchema,
  v4ConversationSubscribeResultSchema,
  v4ConversationUsageResultSchema,
  v4SessionsIndexSubscribeResultSchema,
  v4UsageStatsResultSchema,
  v4SessionDataMeasureResultSchema,
  v4SessionDataPurgeResultSchema,
  v4WorkspaceConfigSubscribeResultSchema,
  workspaceConfigTopic,
  workspaceConfigTopicWireCandidateSchema,
  utf8JsonByteLength,
  PIXCODE_ATTACHMENT_FAULT_CODES,
  PixCodeAttachmentFaultError,
  type CommandAck,
  type ConversationTopicWireCandidate,
  type ConversationTelemetryInput,
  type SessionsIndexTopicWireCandidate,
  type WorkspaceConfigTopicWireCandidate,
  type CommandEnvelope,
} from "@pixcode/shared/pixcode-protocol-v4";
import {
  readTrustedPixCodeAgentV4Connection,
  readTrustedPixCodeAgentV4UnsubscribeRoute,
  type PixCodeAgentV4ConnectionContext,
} from "./pixcodeAgentConnectionScope.js";
import { createBackgroundSessionEventCoalescer } from "#src/pixcode-agent/pixcodeSessionEventCoalescer.js";
import { AutomationService } from "#src/session/automationService.js";
import { AutomationRepo } from "#src/session/automationRepo.js";
import { TaskIndexRepo } from "#src/session/taskIndexRepo.js";
import {
  PixCodeAgentModelSelectionBasisUnsupportedError,
  PixCodeAgentMcpStatusModeUnsupportedError,
} from "#src/pixcode-agent/pixcodeAgentErrors.js";
import { PixCodeAgentProcessManager } from "./pixcodeAgentProcessManager.js";
import type { PixCodeAgentProcessManagerOptions } from "./pixcodeAgentProcessManager.js";
import type { IOffPeakTaskService } from "#src/session/offPeakTask.js";
import {
  PixCodeProtocolRequestTimeoutError,
  type PixCodeProtocolClient,
} from "./pixcodeProtocolClient.js";
import { getDataBaseDir } from "../paths.js";
import {
  collectBrowserAmbientContext,
  type BrowserAmbientContextExecutor,
} from "./pixcodeAgentBrowserAmbientContext.js";
import {
  createCuaOperationTurnTracker,
  type CuaOperationWorkspaceTarget,
  type CuaOperationStateReporter,
} from "./cuaOperationTurnTracker.js";
import type { PipSessionEvent } from "@pixcode/pixcode-cua/pip-session";
import { registerMemoryDiagnosticsProvider } from "#src/memoryDiagnostics.js";

import {
  pixcodeMcpUiResourceSubscriptionResultSchema as mcpUiEmptyResultSchema,
  pixcodeMcpUiCloseInstanceResultSchema,
  pixcodeMcpUiOpenInstanceResultSchema,
} from "@pixcode/shared";
const logger = createServiceLogger("pixcode-agent-service");
const cuaOperationLogger = createServiceLogger("cua-operation-turn");
const PLUGIN_MANAGEMENT_WORKSPACE_DIR_NAME = "plugin-workspace";
// After the status detection is completed, the idle MCP sub-process is released; it only acts on the control plane and does not recycle the session process.
const MCP_STATUS_LANE_IDLE_TIMEOUT_MS = 5 * 60_000;
// official Claude marketplace First time access required clone/copy GitHub storehouse,30s Default protocol timeout kills health agent.
// Plug-in market management is a low-frequency network I/O operation. Relaxing the timeout independently does not affect the real-time failure boundary of ordinary session messages.
const PLUGIN_MANAGEMENT_REQUEST_TIMEOUT_MS = 5 * 60_000;
/** The resource manager is refreshed every second; sub-process mapping is a pure memory request. If it times out, it will be treated as if there is no mapping in this round, and the sampling rhythm cannot be slowed down. */
const CHILD_PROCESSES_REQUEST_TIMEOUT_MS = 800;
const PLUGIN_OPERATION_CANCEL_REQUEST_TIMEOUT_MS = 5_000;
const SESSION_COMPACT_REQUEST_TIMEOUT_MS = 5 * 60_000;

interface PendingPermissionRequest {
  client: PixCodeProtocolClient;
  protocolRequestId: PixCodeProtocolRequestId;
}

interface PendingProviderRuntimeHeadersRequest extends PendingPermissionRequest {
  request: PixCodeAgentProviderRuntimeHeadersRequest;
  interactionRequired?: boolean;
  responding?: boolean;
}

interface PendingSessionRuntimePreferencesRequest extends PendingPermissionRequest {
  workspace: PixCodeAgentWorkspaceTarget;
  request: PixCodeAgentSessionRuntimePreferencesRequest;
  timeout: ReturnType<typeof setTimeout>;
  workspaceKey: string;
}

type SessionCreateCompatField =
  | "persistence"
  | "thoughtLevel"
  | "mcpServers"
  | "toolAllowlist"
  | "toolDenylist"
  | "offPeakToolEnabled"
  | "dynamicWorkflowEnabled"
  | "dynamicWorkflowMode";
type SessionResumeCompatField =
  | "thoughtLevel"
  | "mcpServers"
  | "toolAllowlist"
  | "toolDenylist"
  | "offPeakToolEnabled"
  | "dynamicWorkflowEnabled"
  | "dynamicWorkflowMode";
type SessionSendCompatField =
  | "browserAmbientContext"
  | "automationId"
  | "offPeakTaskId"
  | "offPeakRunType"
  | "botDeliveryTarget"
  | "toolDenylist";

const SESSION_CREATE_OPTIONAL_COMPAT_FIELDS = new Set<SessionCreateCompatField>([
  "persistence",
  "thoughtLevel",
  "mcpServers",
  // CUA tool isolation is new: buildSessionCreateParams will bring toolAllowlist/toolDenylist. If the old app-server
  // The .strict() schema is not recognized and needs to be downgraded and retried instead of the entire createSession hard failing.
  "toolAllowlist",
  "toolDenylist",
  // The Off-Peak tool surface flag is also a downgradeable field; if the old app-server does not recognize it, the retry will be omitted (the tool will not be registered and will fail-closed).
  "offPeakToolEnabled",
  // Dynamic workflow grayscale flag Same reason: the old CLI does not recognize time
  // By omitting the retry, the workflow tool cluster is not registered, never causing the entire create to hard fail.
  "dynamicWorkflowEnabled",
  // Grayscale mode (launch.md "On demand: activation"): CLI that only recognizes Boolean, omit it and act as alwaysOn.
  "dynamicWorkflowMode",
]);
const SESSION_RESUME_OPTIONAL_COMPAT_FIELDS = new Set<SessionResumeCompatField>([
  "thoughtLevel",
  "mcpServers",
  // Cold recovery also comes with tool surface constraints; old app-server does not retry when downgraded instead of hard failing (consistent with create).
  "toolAllowlist",
  "toolDenylist",
  "offPeakToolEnabled",
  "dynamicWorkflowEnabled",
  "dynamicWorkflowMode",
]);
const SESSION_SEND_OPTIONAL_COMPAT_FIELDS = new Set<SessionSendCompatField>([
  "browserAmbientContext",
  "automationId",
  "offPeakTaskId",
  "offPeakRunType",
  "botDeliveryTarget",
  "toolDenylist",
]);
// onDynamicSessionEvent If getClient / sessionSubscribe fails instantaneously when establishing an upstream subscription
// (The agent process has just started, the runtime throws "Session is not active" race condition, and the transport jitters),
// If .catch(() => {}) is swallowed silently without retrying, the caller (including syncer shadow subscription) will
// emitter.event is cached as "subscription successful" and will never be rebuilt - the final event of this session will never arrive again.
// SQLite is stuck in the old state and the sidebar spinner keeps spinning. This is changed to a limited number of exponential backoff retries to cover the instantaneous failure window.
const SESSION_SUBSCRIBE_RETRY_BASE_DELAY_MS = 500;
const SESSION_SUBSCRIBE_RETRY_MAX_DELAY_MS = 5_000;
const SESSION_SUBSCRIBE_MAX_ATTEMPTS = 8;
const MAX_TRACKED_SESSION_EVENT_IDS = 10_000;
const SSH_REMOTE_WORKSPACE_IDENTITY_PREFIX = "remote:ssh:";
const WSL_REMOTE_WORKSPACE_IDENTITY_PREFIX = "remote:wsl:";

export function supportsLegacyRemoteTaskAllowlist(workspaceIdentity: string | undefined): boolean {
  return Boolean(
    workspaceIdentity?.startsWith(SSH_REMOTE_WORKSPACE_IDENTITY_PREFIX) ||
    workspaceIdentity?.startsWith(WSL_REMOTE_WORKSPACE_IDENTITY_PREFIX),
  );
}

function isClosedStdioTransportError(error: unknown): boolean {
  return error instanceof Error && error.message === "PixCode agent stdio transport is closed";
}

interface SessionEventSequenceState {
  assignedSeqByEventId: Map<string, number>;
  assignedSeqEventIds: string[];
  liveEventIds: Set<string>;
  liveEventIdOrder: string[];
  lastAssignedSeq: number;
}

function isProtocolMethodNotFoundError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === -32601
  );
}

function buildWorkspaceRef(params: PixCodeAgentWorkspaceTarget): PixCodeWorkspaceRef {
  return {
    workspacePath: params.workspacePath,
    workspaceIdentity: params.workspaceIdentity,
    remoteSessionId: params.remoteSessionId,
    workspaceKey: resolveWorkspaceKey(params),
  };
}

/**
 * V4 queries and commands that trigger cold recovery are enveloped with the workspace of the current attachment (docs/git/worktree.md §9.3).
 * Reason for repair: Only subscribe brings it; after the runtime is uninstalled, queries such as the plan directory, row paging, and attachments that arrive first allow the CLI to query according to the stored
 * cwd rebuilds the identity, the key of the managed worktree session becomes the worktree path, and subsequent reverse requests are judged as "not belonging to this CLI".
 * The task cannot be opened or sent. Only inject into local workspace: the remote Source Server may be an old version that does not recognize this field
 * (Part of the schema is strict), and worktree only supports local.
 */
function coldResumeWorkspace(params: PixCodeAgentWorkspaceTarget): {
  workspace?: PixCodeWorkspaceRef;
} {
  return params.workspaceIdentity?.trim() || params.remoteSessionId
    ? {}
    : { workspace: buildWorkspaceRef(params) };
}

// Whether the target of the saved workflow contains workspace: project file, and
// GUI It was clearly stated in the project team `scope:"global"` All the movements workspacePath; only give `{ scope: "global" }` of
// The global group action is not taken and is given to the services optional carrier.
function savedWorkflowTargetHasWorkspace(
  params: PixCodeAgentSavedWorkflowTarget,
): params is PixCodeAgentWorkspaceTarget & { scope?: PixCodeSavedWorkflowScope } {
  return typeof (params as Partial<PixCodeAgentWorkspaceTarget>).workspacePath === "string";
}

// Only push down to RPC params if `scope` is defined: project files that do not give a scope keep the same online shape as it is today verbatim.
function savedWorkflowScopeParam(params: PixCodeAgentSavedWorkflowTarget): {
  scope?: PixCodeSavedWorkflowScope;
} {
  return params.scope === undefined ? {} : { scope: params.scope };
}

function ensurePluginManagementWorkspacePath(): string {
  const workspacePath = join(getDataBaseDir(), ".pixcode", PLUGIN_MANAGEMENT_WORKSPACE_DIR_NAME);
  // Plug-in management is a control plane capability and cannot reuse session processes that may EPIPE due to the real workspace being deleted.
  // Here, an internal cwd is fixed for it; the real workspace is still passed to the CLI through the protocol parameters for workspace-scope determination.
  mkdirSync(workspacePath, { recursive: true });
  return workspacePath;
}

// NOTE: this counts ONLY the per-session MCP servers passed through the PixCode Protocol
// session/create params (the app→protocol channel). It is deliberately independent of the
// CLI/bootstrap MCP servers configured in ~/.pixcode/cli/config.json (mcp.servers), which the agent
// runtime connects separately and reports via the `mcp.server.connected`/toolCount events. So a
// createSession log line with mcpServerCount:0 is EXPECTED when pixcode-cua is a CLI-config MCP server
// (e.g. the product Helper broker path injected through the gated bootstrap env): the model still receives those
// tools — the two numbers describe different channels, not a missing tool set. Verified on-machine:
// real kimi-k2.6 turns call mcp__pixcode-cua__* tools (get_app_state/type/open_application, status
// completed) in sessions whose createSession logged mcpServerCount:0.
function getMcpServerCount(params: { mcpServers?: readonly unknown[] }): number {
  return params.mcpServers?.length ?? 0;
}

function getMcpServerNames(params: { mcpServers?: readonly { name: string }[] }): string[] {
  return params.mcpServers?.map((server) => server.name) ?? [];
}

function parseInvalidParamsIssues(error: unknown): unknown[] {
  const errorLike = error as {
    code?: unknown;
    data?: unknown;
    message?: unknown;
  };
  const message = errorLike.message;
  if (
    errorLike.code !== -32602 ||
    typeof message !== "string" ||
    (message !== "Invalid params" && !message.startsWith("Invalid params — "))
  ) {
    return [];
  }
  const data = errorLike.data;
  if (!data || typeof data !== "object") {
    return [];
  }
  // The new version of Agent will append the Zod digest to the top-level message, but the old compatible parsing will only accept strict equals
  // "Invalid params" causes the App/Agent version to be misaligned and the new field cannot be omitted to retry. Field judgment is still only trusted
  // Structured issues in data, field names cannot be guessed from mutable human-readable summaries.
  const serializedIssues = (data as { message?: unknown }).message;
  if (typeof serializedIssues !== "string") {
    return [];
  }
  try {
    const parsed = JSON.parse(serializedIssues) as unknown;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function getUnrecognizedTopLevelKeys(error: unknown): string[] {
  const keys = new Set<string>();
  for (const issue of parseInvalidParamsIssues(error)) {
    if (!issue || typeof issue !== "object") {
      continue;
    }
    const issueLike = issue as {
      code?: unknown;
      keys?: unknown;
      path?: unknown;
    };
    if (
      issueLike.code !== "unrecognized_keys" ||
      (Array.isArray(issueLike.path) && issueLike.path.length > 0) ||
      !Array.isArray(issueLike.keys)
    ) {
      continue;
    }
    for (const key of issueLike.keys) {
      if (typeof key === "string") {
        keys.add(key);
      }
    }
  }
  return [...keys];
}

function getSessionCreateCompatFields(error: unknown): SessionCreateCompatField[] {
  const keys = getUnrecognizedTopLevelKeys(error);
  if (keys.length === 0) {
    return [];
  }
  if (
    !keys.every((key): key is SessionCreateCompatField =>
      SESSION_CREATE_OPTIONAL_COMPAT_FIELDS.has(key as SessionCreateCompatField),
    )
  ) {
    return [];
  }
  return keys;
}

function getSessionResumeCompatFields(error: unknown): SessionResumeCompatField[] {
  const keys = getUnrecognizedTopLevelKeys(error);
  if (keys.length === 0) {
    return [];
  }
  if (
    !keys.every((key): key is SessionResumeCompatField =>
      SESSION_RESUME_OPTIONAL_COMPAT_FIELDS.has(key as SessionResumeCompatField),
    )
  ) {
    return [];
  }
  return keys;
}

function getSessionSendCompatFields(error: unknown): SessionSendCompatField[] {
  const keys = getUnrecognizedTopLevelKeys(error);
  if (keys.length === 0) {
    return [];
  }
  if (
    !keys.every((key): key is SessionSendCompatField =>
      SESSION_SEND_OPTIONAL_COMPAT_FIELDS.has(key as SessionSendCompatField),
    )
  ) {
    return [];
  }
  return keys;
}

function isProtocolRequestTimeout(error: unknown, method: string): boolean {
  if (error instanceof PixCodeProtocolRequestTimeoutError) {
    return error.method === method;
  }
  return (
    error instanceof Error && error.message === `PixCode Protocol request timed out: ${method}`
  );
}

function assertV4AttachmentNdjsonEnvelope(method: string, params: unknown): void {
  // Actual CLI request ids are increasing integers; here the wider 32-char id is used for a conservative exact-JSON meter.
  const bytes = utf8JsonByteLength({ id: "9".repeat(32), method, params }) + 1; // NDJSON newline
  if (bytes > PROTOCOL_V4_LIMITS.maxFrameBytes) {
    throw new Error("proto.frameTooLarge");
  }
}

function buildSessionCreateParams(
  params: PixCodeAgentCreateSessionParams & {
    offPeakToolEnabled?: boolean;
    dynamicWorkflowEnabled?: boolean;
    dynamicWorkflowMode?: DynamicWorkflowMode;
  },
  omittedFields: ReadonlySet<SessionCreateCompatField> = new Set(),
) {
  // The source of the workspace is the permission boundary. If the old Agent does not support it, it cannot be omitted and then automatically perform local configuration.
  if (
    omittedFields.has("mcpServers") &&
    params.mcpServers?.some((server) => server.scope === "workspace")
  ) {
    throw new Error("workspace_mcp_trust_unavailable");
  }
  return {
    sessionId: params.sessionId,
    additionalDirectories: params.additionalDirectories,
    workspace: buildWorkspaceRef(params),
    parentSessionId: params.parentSessionId,
    mode: params.mode,
    model: params.model,
    ...(params.persistence !== undefined && !omittedFields.has("persistence")
      ? { persistence: params.persistence }
      : {}),
    ...(params.thoughtLevel !== undefined && !omittedFields.has("thoughtLevel")
      ? { thoughtLevel: params.thoughtLevel }
      : {}),
    ...(params.titleGenerationEnabled !== undefined
      ? { titleGenerationEnabled: params.titleGenerationEnabled }
      : {}),
    // desktop-continuous starter/resume walking session service, without passing legacy task adapter.
    // Previously, the UI-parsed MCP was not brought into strict protocol params, and runtimeConfig could only see empty MCP.
    // MCP is a runtime startup configuration and must be passed explicitly at the create/resume request boundary. Subsequent sendPrompt cannot make up for it.
    ...(params.mcpServers !== undefined && !omittedFields.has("mcpServers")
      ? { mcpServers: params.mcpServers }
      : {}),
    // CUA tool isolation fields are downgradeable: if the old app-server's .strict() schema is not recognized, the compatibility retry will put them in
    // Retry after omitting omittedFields (instead of hard failing). Therefore, this must also be gated by omittedFields.
    ...(params.toolAllowlist !== undefined && !omittedFields.has("toolAllowlist")
      ? { toolAllowlist: params.toolAllowlist }
      : {}),
    ...(params.toolDenylist !== undefined && !omittedFields.has("toolDenylist")
      ? { toolDenylist: params.toolDenylist }
      : {}),
    // importedHistory is the integrity boundary of imported history and cannot be like thoughtLevel/persistence
    // This is omitted in the old protocol compatibility retry, otherwise an empty session with a cuttable model but no historical content will be created.
    ...(params.importedHistory !== undefined ? { importedHistory: params.importedHistory } : {}),
    // True is only sent when grayscale hits (fields are not sent by default); compat is omitted when the old CLI strict schema does not recognize it.
    ...(params.offPeakToolEnabled === true && !omittedFields.has("offPeakToolEnabled")
      ? { offPeakToolEnabled: true }
      : {}),
    // Dynamic workflow grayscale: Same as Off-Peak's delivery shape,
    // Do not write fields when closing - The CLI's default is not to register those nine tools.
    ...(params.dynamicWorkflowEnabled === true && !omittedFields.has("dynamicWorkflowEnabled")
      ? { dynamicWorkflowEnabled: true }
      : {}),
    ...buildDynamicWorkflowModeField(params, omittedFields),
  };
}

/**
 * Grayscale mode goes with Boolean (launch.md "On demand: activation"): only written when it is turned on, and only when Boolean is also written
 * Write --mode on its own has no meaning to the CLI. The old CLI strict schema does not recognize when compat is omitted and acts according to alwaysOn.
 */
function buildDynamicWorkflowModeField(
  params: { dynamicWorkflowEnabled?: boolean; dynamicWorkflowMode?: DynamicWorkflowMode },
  omittedFields: ReadonlySet<SessionCreateCompatField | SessionResumeCompatField>,
): { dynamicWorkflowMode?: DynamicWorkflowMode } {
  return params.dynamicWorkflowEnabled === true &&
    params.dynamicWorkflowMode !== undefined &&
    !omittedFields.has("dynamicWorkflowEnabled") &&
    !omittedFields.has("dynamicWorkflowMode")
    ? { dynamicWorkflowMode: params.dynamicWorkflowMode }
    : {};
}

function buildSessionResumeParams(
  params: PixCodeAgentResumeSessionParams & {
    offPeakToolEnabled?: boolean;
    dynamicWorkflowEnabled?: boolean;
    dynamicWorkflowMode?: DynamicWorkflowMode;
  },
  omittedFields: ReadonlySet<SessionResumeCompatField> = new Set(),
) {
  // The source of the workspace is the permission boundary. If the old Agent does not support it, it cannot be omitted and then automatically perform local configuration.
  if (
    omittedFields.has("mcpServers") &&
    params.mcpServers?.some((server) => server.scope === "workspace")
  ) {
    throw new Error("workspace_mcp_trust_unavailable");
  }
  return {
    sessionId: params.sessionId,
    additionalDirectories: params.additionalDirectories,
    workspace: buildWorkspaceRef(params),
    ...(params.thoughtLevel !== undefined && !omittedFields.has("thoughtLevel")
      ? { thoughtLevel: params.thoughtLevel }
      : {}),
    // When cold resuming a session, app-server may re-create the runtime; MCP also needs to be issued with the resume request.
    ...(params.mcpServers !== undefined && !omittedFields.has("mcpServers")
      ? { mcpServers: params.mcpServers }
      : {}),
    // Tool surface constraints must be consistent with the create path and be issued with resume, otherwise allow/deny will be lost after cold recovery rebuilds the runtime.
    // Quarantine (CUA sessions become visible again to banned tools like Bash). The old app-server does not recognize omittedFields when downgraded.
    ...(params.toolAllowlist !== undefined && !omittedFields.has("toolAllowlist")
      ? { toolAllowlist: params.toolAllowlist }
      : {}),
    ...(params.toolDenylist !== undefined && !omittedFields.has("toolDenylist")
      ? { toolDenylist: params.toolDenylist }
      : {}),
    // Resume without this flag will cause cold recovery to lose the Off-Peak tool surface (same reason as toolAllowlist).
    ...(params.offPeakToolEnabled === true && !omittedFields.has("offPeakToolEnabled")
      ? { offPeakToolEnabled: true }
      : {}),
    // Same reason: Resume without this flag will cause cold recovery to lose the workflow tool cluster.
    ...(params.dynamicWorkflowEnabled === true && !omittedFields.has("dynamicWorkflowEnabled")
      ? { dynamicWorkflowEnabled: true }
      : {}),
    ...buildDynamicWorkflowModeField(params, omittedFields),
  };
}

function buildSessionSendParams(
  params: PixCodeAgentSendPromptParams,
  omittedFields: ReadonlySet<SessionSendCompatField> = new Set(),
) {
  return {
    sessionId: params.sessionId,
    // Execution identities/constraints are not ignorable compatibility fields; old Workers must fail when not supported and cannot be stripped silently.
    ...(params.modelSelection ? { modelSelection: params.modelSelection } : {}),
    ...(params.modelSelectionBasis ? { modelSelectionBasis: params.modelSelectionBasis } : {}),
    ...(params.modelExecution ? { modelExecution: params.modelExecution } : {}),
    inputId: params.inputId,
    queryId: params.queryId,
    content: params.content,
    attachments: params.attachments,
    ...(params.browserAmbientContext !== undefined && !omittedFields.has("browserAmbientContext")
      ? { browserAmbientContext: params.browserAmbientContext }
      : {}),
    expectedRevision: params.expectedRevision,
    expectedProviderRevision: params.expectedProviderRevision,
    ...(params.automationId !== undefined && !omittedFields.has("automationId")
      ? { automationId: params.automationId }
      : {}),
    ...(params.offPeakTaskId !== undefined && !omittedFields.has("offPeakTaskId")
      ? { offPeakTaskId: params.offPeakTaskId }
      : {}),
    ...(params.offPeakRunType !== undefined && !omittedFields.has("offPeakRunType")
      ? { offPeakRunType: params.offPeakRunType }
      : {}),
    ...(params.botDeliveryTarget !== undefined && !omittedFields.has("botDeliveryTarget")
      ? { botDeliveryTarget: params.botDeliveryTarget }
      : {}),
    ...(params.toolDenylist !== undefined && !omittedFields.has("toolDenylist")
      ? { toolDenylist: params.toolDenylist }
      : {}),
  };
}

function buildSessionCompactParams(params: PixCodeAgentCompactParams) {
  return {
    sessionId: params.sessionId,
    inputId: params.inputId,
    instructions: params.instructions,
    expectedRevision: params.expectedRevision,
  };
}

function formatModelSelectionForLog(ref: ModelSelection | undefined): string | null {
  if (!ref) {
    return null;
  }

  const base = `${ref.providerId}/${ref.modelId}`;
  const reasoningLevel = ref.options?.reasoningLevel;
  return reasoningLevel ? `${base}${PIXCODE_MODEL_REASONING_SEPARATOR}${reasoningLevel}` : base;
}

function sessionEventKey(params: PixCodeAgentSessionTarget): string {
  return `${resolveWorkspaceKey(params)}\u0000${params.sessionId}`;
}

function rememberBoundedEventId(ids: Set<string>, order: string[], eventId: string): boolean {
  if (ids.has(eventId)) {
    return false;
  }
  ids.add(eventId);
  order.push(eventId);
  while (order.length > MAX_TRACKED_SESSION_EVENT_IDS) {
    const removed = order.shift();
    if (removed) {
      ids.delete(removed);
    }
  }
  return true;
}

function permissionRequestKey(params: PixCodeAgentSessionTarget & { requestId: string }): string {
  return `${sessionEventKey(params)}\u0000${params.requestId}`;
}

function userInputRequestKey(params: PixCodeAgentSessionTarget & { requestId: string }): string {
  return `${sessionEventKey(params)}\u0000${params.requestId}`;
}

function providerRuntimeHeadersRequestKey(
  params: PixCodeAgentSessionTarget & { requestId: string },
): string {
  return `${sessionEventKey(params)}\u0000${params.requestId}`;
}

/**
 * A read-only selection projection of the process-level Provider Registry.
 *
 * The local Worker holds the complete Registry; the Host only uses this projection to determine whether model execution can be started.
 * It can no longer be expanded into a runtimeModel and override the Worker's execution fact source.
 */
interface ModelSelectionReadinessSource {
  getView(): Promise<ModelSelectionView>;
  onDidChange?: (listener: (view: ModelSelectionView) => void) => IDisposable;
}

interface PixCodeAgentProviderReadinessSnapshot {
  readonly providerCount: number;
  readonly revision: string;
  readonly readiness: {
    readonly ready: boolean;
    readonly providerId?: string;
    readonly modelId?: string;
  };
}

function createProviderReadinessSnapshotFromSelectionView(
  view: ModelSelectionView,
): PixCodeAgentProviderReadinessSnapshot {
  for (const provider of view.providers) {
    const model = provider.models[0];
    if (!model) continue;
    return {
      providerCount: view.providers.length,
      revision: `model-selection:${view.revision}`,
      readiness: {
        ready: true,
        providerId: provider.providerId,
        modelId: model.modelId,
      },
    };
  }
  return {
    providerCount: view.providers.length,
    revision: `model-selection:${view.revision}`,
    readiness: { ready: false },
  };
}

interface WaitingWorkspaceStartup {
  cancelled: boolean;
  lastLoggedRevision?: string;
  starting?: Promise<PixCodeProtocolClient>;
  workspace: PixCodeAgentWorkspaceTarget;
}

interface ActiveWorkspaceClient {
  client: PixCodeProtocolClient;
  interactionPreferencesReady?: Promise<void>;
  /**
   * Only records whether access control has been started through provider/model during the life cycle of the process.
   * A read-only topic can start the CLI first, but it cannot allow subsequent create/command to bypass the access control.
   */
  modelExecutionEnabled: boolean;
  workspace: PixCodeAgentWorkspaceTarget;
  /**
   * The dynamic workflow policy currently held by this CLI process (launch.md "The user's choice"). The CLI is turned off by default when starting,
   * Only updated after workspace/updateDynamicWorkflowPolicy succeeds; resync skips requests without changes accordingly.
   */
  dynamicWorkflowPolicyMode: DynamicWorkflowMode;
}

function requiresProviderRegistryRefresh(commandType: string): boolean {
  // Reason for the bug: The refresh barrier is omitted in model switching, and the old Registry of the existing Worker is used to verify the newly issued Provider.
  // Reuse the same refresh queue, and issue the switch command only after success. If it fails, the switch will be directly rejected.
  switch (commandType) {
    case "createSession":
    case "createSelectionSideSession":
    case "sendText":
    case "sendGoalCommand":
    case "compact":
    case "forkAssistant":
    case "editUserQuery":
    case "retryTurn":
    case "sendQueuedNow":
    case "switchModelConfig":
      return true;
    default:
      return false;
  }
}

/** The same reasonCode text as CLI V4SessionNotResidentError. Press it on the phone to identify "not in memory, skip". */
function sessionNotResidentError(sessionId: string): Error {
  return new Error(`session is not resident: ${sessionId} (proto.sessionNotResident)`);
}

function createRuntimeUnavailableError(params: PixCodeAgentWorkspaceTarget): Error & {
  code: typeof PIXCODE_AGENT_RUNTIME_UNAVAILABLE_CODE;
  workspaceKey: string;
} {
  const error = new Error("PixCode Agent runtime is not running.") as Error & {
    code: typeof PIXCODE_AGENT_RUNTIME_UNAVAILABLE_CODE;
    workspaceKey: string;
  };
  error.code = PIXCODE_AGENT_RUNTIME_UNAVAILABLE_CODE;
  error.workspaceKey = resolveWorkspaceKey(params);
  return error;
}

// Configuration GET has not yet sent a model request; only restore verifiable networks/services that are temporarily unavailable. Authentication or bad configuration cannot be regarded as network disconnection.
function isTemporaryVerificationConfigFailure(error: unknown): boolean {
  const failure = error as { status?: number; cause?: unknown } | null;
  // 200 only indicates that the response header is successful; reading the body may still be interrupted, and you must continue to check for structured transmission errors.
  if (typeof failure?.status === "number" && failure.status >= 400) {
    return failure.status === 408 || failure.status === 429 || failure.status >= 500;
  }
  if (isNetworkFailure(error)) return true;
  if (
    getNetworkErrorCodes(error).some((code) =>
      ["UND_ERR_SOCKET", "UND_ERR_HEADERS_TIMEOUT", "UND_ERR_BODY_TIMEOUT", "EAI_AGAIN"].includes(
        code,
      ),
    )
  )
    return true;
  // Configure the read port not to receive user AbortSignal, where the AbortError comes from the transmission timeout of that GET.
  return (
    failure?.cause instanceof Error && ["AbortError", "TimeoutError"].includes(failure.cause.name)
  );
}

/**
 * Configuration read failure must be able to be located in the log, and the original text of the exception cannot be written: the message of the underlying ApiError will be entrained
 * Full URL, query, and remote response body. Only the type, HTTP status and length are retained here for troubleshooting purposes.
 */
function describeVerificationConfigError(cause: unknown): {
  name: string;
  status?: number;
  messageLength?: number;
} {
  const error = cause instanceof Error ? cause : undefined;
  const status = (error as { status?: unknown } | undefined)?.status;
  return {
    name: error?.name ?? typeof cause,
    ...(typeof status === "number" ? { status } : {}),
    ...(error ? { messageLength: error.message.length } : {}),
  };
}

// Account authentication first uses a configuration snapshot to determine whether the Start Plan requires interface verification; only injecting services will make each
// Start Plan requests both fail at runtime without assembly time hints, so both must be injected in pairs.
type AccountRequestAuthOptions =
  | { accountRequestAuthService?: undefined; readRequestVerificationConfig?: undefined }
  | {
      accountRequestAuthService: IAccountRequestAuthService;
      readRequestVerificationConfig: () => Promise<RequestVerificationConfig | null>;
    };

type CreatePixCodeAgentServiceOptions = CreatePixCodeAgentServiceBaseOptions &
  AccountRequestAuthOptions;

interface CreatePixCodeAgentServiceBaseOptions extends Omit<
  PixCodeAgentProcessManagerOptions,
  "idleTimeoutMs"
> {
  /** Only used by MCP status detection process, idle collection cannot be passed to chat. */
  mcpStatusIdleTimeoutMs?: number;
  /** Desktop Host injection: Agent plug-in recommendation facts are converted into plug-in business embedding points at this single point. */
  reportPluginTelemetryEvent?: (event: RendererTelemetryEventPayload) => void;
  accountProviderConfigSource?: ProviderSource<AccountProviderConfigSnapshot>;
  /** Desktop Host requests Main to register the exact local video path authorized by Agent. */
  authorizeLocalMediaPreviewPath?: (path: string) => Promise<string>;
  modelSelectionReadinessSource?: ModelSelectionReadinessSource;
  prepareRuntimeWorkspace?: (workspace: PixCodeAgentWorkspaceTarget) => Promise<void>;
  readSubagentRuntimeConfig?: (workspace: {
    workspacePath: string;
    workspaceIdentity?: string;
  }) => Promise<SubagentRuntimeConfig>;
  /**
   * Agent reply language (synchronous, read-only memory, null means not set), responds to CLI's session/readReplyLanguage.
   * Only Desktop Hosts are injected (values ​​are held and pushed by Main); non-injected Hosts (remote, web) answer null.
   */
  resolveReplyLanguage?: () => string | null;
  sessionRuntimePreferencesAuthority?: "local" | "external";
  prepareProjectExecution?: (
    projectId: string,
  ) => Promise<import("@pixcode/shared").ProjectExecutionSnapshot>;
  prepareSessionCreation?: (
    target: Omit<PixCodeAgentSessionTarget, "sessionId"> & {
      sessionId?: string;
      projectId: string | null;
      creationCommand?: { clientId: string; commandId: string };
      additionalDirectories?: string[];
    },
  ) => Promise<{ sessionId: string; additionalDirectories: string[] }>;
  /** After the fork is submitted and before the ACK is returned, the Host ownership handover is completed; duplicate replay must be idempotent. */
  prepareForkCreation?: (
    target: PixCodeAgentSessionTarget & { parentSessionId: string },
  ) => Promise<void>;
  resolveSessionDirectories?: (target: PixCodeAgentSessionTarget) => Promise<string[]>;
  /**
   * Session operation gate (managed worktree delete lease, docs/git/worktree.md §8.3): session commands and cold subscriptions are executed through it,
   * Session cwd rejected while in worktree being deleted. Provided by the managed worktree service.
   */
  runSessionOperation?: <T>(
    target: PixCodeAgentSessionTarget,
    operation: () => Promise<T>,
  ) => Promise<T>;
  resolveSessionRuntimePreferences?: (
    scope: PixCodeSessionRuntimePreferencesScope,
  ) => Promise<PixCodeSessionRuntimePreferencesResult>;
  /** Manual run will be dispatched directly by the current host after being dropped; when returning, the prompt must have been accepted by the session. */
  onAutomationManualRunRequested?: (params: {
    automation: PixCodeAutomation;
    run: PixCodeAutomationRun;
  }) => Promise<void>;
  /**
   * Off-Peak created within a session. config also assumes the exposure gate (enabled && Selection View is not empty →
   * session create/resume issues offPeakToolEnabled) and default parsing (model=last of whitelist /
   * thoughtLevel=highest level); service is called by offPeak/create, offPeak/list protocol handlers.
   * Either one is turned off entirely by default (pure CLI/desktop-attached-remote assembly is not passed).
   */
  resolveOffPeakClientConfig?: () => Promise<OffPeakClientConfig | undefined>;
  /**
   * Grayscale snapshot of dynamic workflow. Host is the sole arbiter:
   * The results are not only sent to the CLI as workspace-level facts, but also determine whether session create/resume/v4 has
   * dynamicWorkflowEnabled. Default is not passed (pure CLI assembly) = always closed, consistent with CLI default.
   */
  resolveDynamicWorkflowClientConfig?: () => Promise<DynamicWorkflowClientConfig | undefined>;
  /**
   * The read point of the user's choice (launch.md "The user's choice"): Host injection with setting authority, read every time it is used
   * settings file. desktop-attached remote Host is not injected, and the value pushed by desktop (syncDynamicWorkflowUserMode) is used instead.
   */
  resolveDynamicWorkflowUserMode?: () => Promise<DynamicWorkflowMode | undefined>;
  /** After the user selects synchronization, it is handed over to the assembly layer for forwarding (Desktop Host is pushed to the remote Host of this window); the value is taken from the local machine settings. */
  forwardDynamicWorkflowUserMode?: (mode: DynamicWorkflowMode | undefined) => void;
  resolveOffPeakTaskService?: () =>
    | Pick<IOffPeakTaskService, "createTask" | "list" | "getCodingPlanSupport">
    | undefined;
  /**
   * browser-use execution bridge: forward the agent's interaction/browserExecute reverse request to main
   * (WebContentsView+CDP). Desktop host is injected during assembly; the default (pure CLI/remote control without main) is
   * The browser command returns backend_unavailable and does not affect other functions.
   */
  browserControlExecutor?: BrowserAmbientContextExecutor;
  /** App tools are only installed on trusted hosts; handlers do not accept model self-reported permissions. */
  resolveAppControlService?: () => AppControlService | undefined;
  appControlSourceServerId?: string;
  channelReplyExecutor?: (request: ChannelReplyHostRequest) => Promise<ChannelReplyResult>;
  topicResourceExecutor?: (
    request: PixCodeTopicResourceReadParams &
      PixCodeAgentWorkspaceTarget & { trace?: PixCodeProtocolTrace },
    signal: AbortSignal,
  ) => Promise<PixCodePromptAttachment>;
  topicResourceValidator?: (
    request: PixCodeTopicResourceReadParams &
      PixCodeAgentWorkspaceTarget & { trace?: PixCodeProtocolTrace },
    signal: AbortSignal,
  ) => Promise<void>;
  /**
   * Official Server MCP identity header parser. The Agent process does not hold user identity authority,
   * Obtain the identity header of this request from the host via interaction/requestOfficialMcpAuthHeaders.
   *
   * By default, this request will always return official_auth_unavailable and will never be downgraded to an anonymous request——
   * For example, the standalone CLI does not have a host auth port.
   */
  officialMcpAuthHeadersResolver?: {
    resolveHeaders(request: {
      /** plugin-command Analysis by "Package Optional": Only returns when there is no package PixCode Login identity. */
      consumer: OfficialAuthConsumerKind;
      mcpKey: string;
      pluginId: string;
      targetOrigin: string;
      workspace: { workspaceIdentity?: string; workspaceKey: string; workspacePath: string };
    }): Promise<
      | { ok: true; headers: Record<string, string> }
      | { ok: false; reason: "official_auth_unavailable" | "official_auth_plan_required" }
    >;
  };
  /**
   * Official MCP trusted Origin validator. **host is the identity authority boundary**, so
   * The verification of targetOrigin must be performed here, and cannot only rely on the fetch wrapper of the agent adapter - that is equivalent to letting
   * The party being reviewed shall act as the reviewer. In the desktop-attached remote scenario, the agent runs remotely and the host holds the local user identity.
   *
   * This check constrains the target origin of the credential request and does not provide per-plugin permission control.
   * HTTP authentication is injected by the host fetch wrapper, and stdio authentication will hand over the credentials to the plug-in process; the latter
   * Must be managed as trusted executable code. The server must still verify identity, permissions, and quotas for each call.
   *
   * By default, it is always rejected (fail closed) and does not degenerate into "only do schema verification and then issue credentials".
   */
  officialMcpTrustedOrigins?: {
    isTrusted(input: { pluginId: string; mcpKey: string; origin: string }): Promise<{
      detail?: string;
      trusted: boolean;
    }>;
  };
  /** The connected built-in CLI reuses host encryption and decryption and does not directly access the desktop system keychain. */
  credentialCipherProvider?: CredentialCipher;
  /** desktop-local Host injection; only consumes verified and deduplicated live session events. */
  cuaOperationStateReporter?: CuaOperationStateReporter;
  onCuaPipSessionLifecycle?: (
    workspace: CuaOperationWorkspaceTarget,
    event: Exclude<PipSessionEvent, { kind: "focus-changed" }>,
  ) => void;
}

function toProtocolAutomation(automation: PixCodeAutomation) {
  return {
    automationId: automation.automationId,
    title: automation.title,
    cronExpr: automation.cronExpr,
    prompt: automation.prompt,
    modelSelection: automation.modelSelection,
    mode: automation.mode,
    targetTaskId: automation.targetTaskId,
    enabled: automation.enabled,
    lifecycleStatus: automation.lifecycleStatus,
    nextRunAt: automation.nextRunAt,
    lastRunAt: automation.lastRunAt,
    runCount: automation.runCount,
    recurring: automation.recurring,
    maxRuns: automation.maxRuns,
    // Transparently transmits the authoritative scheduleRule; the session card must read this field to display the real interval that cron cannot express
    // (such as every 50 hours, every 40 days), otherwise error displays such as "00th minute of every hour" can only be inferred from compatible cronExpr.
    scheduleRule: automation.scheduleRule,
  };
}

export function toProtocolOffPeakTaskSnapshot(task: {
  offPeakTaskId: string;
  title: string;
  status: "queued" | "paused" | "running" | "completed" | "failed" | "cancelled";
  queuePosition?: number;
  sessionId?: string;
  createdAt: number;
}) {
  // Minimal aspect of the protocol: Do not expose serverTicketId / providerName / workspace details.
  return {
    offPeakTaskId: task.offPeakTaskId,
    title: task.title,
    status: task.status,
    ...(typeof task.queuePosition === "number" && task.queuePosition > 0
      ? { queuePosition: task.queuePosition }
      : {}),
    ...(task.sessionId ? { sessionId: task.sessionId } : {}),
    createdAt: task.createdAt,
  };
}

export const OFF_PEAK_INTERNAL_ERROR_CODE = "offpeak_internal_error";
export const OFF_PEAK_INTERNAL_ERROR_MESSAGE = "Internal off-peak service error";

/**
 * The catch of offPeak/create and offPeak/list must not include the cross-layer exception text (SQLite/file path/
 * Upstream response fragment) echoes the protocol as-is - it will go into the CLI log with model-visible errors. The original error is only entered into the server log.
 * Externally fixed and stable error codes + general copywriting; business failure classification still uses respond({ok:false}) without passing here.
 */
async function respondOffPeakInternalError(
  client: Pick<PixCodeProtocolClient, "respondError">,
  request: { id: PixCodeProtocolRequestId; method: string },
  workspace: PixCodeAgentWorkspaceTarget,
  error: unknown,
): Promise<void> {
  logger.warn(undefined, "Off-peak protocol request processing failed", {
    method: request.method,
    workspaceKey: resolveWorkspaceKey(workspace),
    errorName: error instanceof Error ? error.name : typeof error,
    message: error instanceof Error ? error.message : String(error),
  });
  await client.respondError(request.id, {
    code: -32603,
    message: OFF_PEAK_INTERNAL_ERROR_MESSAGE,
    data: { errorCode: OFF_PEAK_INTERNAL_ERROR_CODE },
  });
}

/** D49-8/SG-02: Only when grayscale is effectively turned on and the whitelist is not empty can it be considered "creatable"; the rest are considered closed (empty array). */
export function resolveOffPeakAllowedModels(
  grayConfig: OffPeakClientConfig | undefined,
  providerId?: string,
): readonly string[] {
  if (grayConfig?.enabled !== true) return [];
  return grayConfig.modelSelectionView.providers
    .filter((provider) => providerId === undefined || provider.providerId === providerId)
    .flatMap((provider) => provider.models.map((model) => model.modelId));
}

/**
 * Model parsing: omitted → the last position in the whitelist (the last position in the server order ≈ the latest and strongest); explicit → trim + case-insensitive matching,
 * A hit returns the original whitelist method, a miss returns null (the caller returns model_not_allowed).
 */
export function resolveOffPeakCreateModel(
  allowedModels: readonly string[],
  requested: string | undefined,
): string | null {
  const wanted = requested?.trim();
  if (!wanted) return allowedModels[allowedModels.length - 1] ?? null;
  const lower = wanted.toLowerCase();
  return allowedModels.find((model) => model.trim().toLowerCase() === lower) ?? null;
}

/**
 * New tool tasks reuse common top-level completions; old metadata/model specializations deviate from the semantic ordering of values.
 * Explicit gearing is left to the existing verification of createTask, and no unauthorized gear shifting is allowed on entry.
 */
export function resolveOffPeakToolSelection(
  view: ModelSelectionView,
  providerId: string,
  modelId: string,
  thoughtLevel?: string,
): ModelSelection | undefined {
  const selection = completeNewModelSelection(view, { providerId, modelId });
  if (!selection) return undefined;
  return thoughtLevel === undefined
    ? selection
    : { ...selection, options: { reasoningLevel: thoughtLevel } };
}
function isHostWorktreeCommand(params: PixCodeAgentConversationCommandParams): boolean {
  return (params as { [HOST_WORKTREE_COMMAND]?: unknown })[HOST_WORKTREE_COMMAND] === true;
}

function assertNoHostOnlyWorktreeFields(envelope: CommandEnvelope): void {
  const payload = (envelope.payload ?? {}) as Record<string, unknown>;
  const forbidden =
    envelope.type === "createSession"
      ? payload.cwd !== undefined || payload.worktreeCreation !== undefined
      : envelope.type === "forkAssistant" && payload.targetCwd !== undefined;
  if (forbidden) throw new Error("worktree.host-only-field");
}

export function createPixCodeAgentService(
  options?: CreatePixCodeAgentServiceOptions,
): IPixCodeAgentService & { disposeAllAndWait(): Promise<void> } {
  const processManager = new PixCodeAgentProcessManager(options);
  // Windows indicator and macOS producer lifecycle client share verified and deduplicated sideband facts.
  const cuaOperationTurnTracker =
    options?.cuaOperationStateReporter || options?.onCuaPipSessionLifecycle
      ? createCuaOperationTurnTracker({
          ...(options?.cuaOperationStateReporter
            ? { reporter: options.cuaOperationStateReporter }
            : {}),
          ...(options?.onCuaPipSessionLifecycle
            ? { onPipSessionLifecycle: options.onCuaPipSessionLifecycle }
            : {}),
          logger: {
            debug: (message) => cuaOperationLogger.debug(undefined, message),
            info: (message) => cuaOperationLogger.info(undefined, message),
            warn: (message) => cuaOperationLogger.warn(undefined, message),
          },
        })
      : undefined;
  // AutomationRepo also holds the tasks-index.sqlite connection, and disposeAll needs to be closed together (see the disposeAll comment below)
  const automationRepo = new AutomationRepo();
  const automationService = new AutomationService(automationRepo, options?.prepareProjectExecution);
  const automationTaskIndexRepo = new TaskIndexRepo();
  const pluginProcessManager = new PixCodeAgentProcessManager({
    commandResolver: options?.commandResolver,
    presentationSurface: options?.presentationSurface,
    requestTimeoutMs: options?.requestTimeoutMs,
    resolveSpawnEnv: options?.resolveSpawnEnv,
    waitForSpawnAdmission: options?.waitForSpawnAdmission,
  });
  // An independent process was mistakenly deleted during the merge: the slow handshake of mcp/list will block the serial stdio queue and also block the plug-in uninstallation.
  // Restore dedicated control plane processes and idle recycling; share workspace paths, not request queues or watchdogs.
  const mcpStatusProcessManager = new PixCodeAgentProcessManager({
    commandResolver: options?.commandResolver,
    presentationSurface: options?.presentationSurface,
    processLifecycleReporter: options?.processLifecycleReporter,
    requestTimeoutMs: options?.requestTimeoutMs,
    resolveSpawnEnv: options?.resolveSpawnEnv,
    waitForSpawnAdmission: options?.waitForSpawnAdmission,
    lane: "mcp-status",
    idleTimeoutMs: options?.mcpStatusIdleTimeoutMs ?? MCP_STATUS_LANE_IDLE_TIMEOUT_MS,
  });
  const sessionEmitters = new Map<string, Emitter<PixCodeAgentServiceEvent>>();
  /**
   * The "First Issuance of Official Identity Header" audit log has been recorded (pluginId, mcpKey, workspaceKey).
   *
   * Reason for existence: The path to success cannot just remember debug - the lowest level of the production build is Info, which cannot be answered afterwards.
   * "Which plug-in took the credentials?" But each time initialize / tools\_list / tools\_call will trigger an issuance,
   * Fully logging info is message-level log expansion. Compromise: Each triplet is only recorded with an info when it is first issued in this process.
   * Then still use debug. The audit trail goes to the granularity of "which plug-in, which workspace, and when was it first taken".
   */
  const officialMcpIssuanceAudit = createOfficialMcpIssuanceAudit();
  const providerRuntimeHeadersWorkspaceEmitters = new Map<
    string,
    Emitter<PixCodeAgentProviderRuntimeHeadersRequest>
  >();
  const providerRuntimeHeadersCancelledEmitters = new Map<
    string,
    Emitter<PixCodeProviderRuntimeHeadersCancelled>
  >();
  function cancelProviderRuntimeHeaders(
    key: string,
    pending: PendingProviderRuntimeHeadersRequest,
  ): void {
    pendingProviderRuntimeHeaders.delete(key);
    const { requestId, sessionId, workspace } = pending.request;
    // Delete first and then deliver to ensure that late subscriptions will not restart canceled request verification.
    providerRuntimeHeadersCancelledEmitters
      .get(resolveWorkspaceKey(workspace))
      ?.fire({ requestId, sessionId, workspace });
    logger.info(undefined, "Request verification canceled", {
      requestId,
      sessionId,
      workspaceKey: resolveWorkspaceKey(workspace),
    });
  }
  const sessionRuntimePreferencesRequestEmitter =
    new Emitter<PixCodeAgentSessionRuntimePreferencesRequest>();
  const processResourceSampleEmitter = new Emitter<AgentLaneResourceSample>();
  const pluginStartupDegradedEmitter = new Emitter<{
    workspaceKey: string;
    client: PixCodeProtocolClient;
  }>();
  const toolExecResourceEmitter = new Emitter<PixCodeToolExecResource>();
  const mcpResourceSamplesEmitter = new Emitter<PixCodeMcpResourceSample[]>();
  const mcpTelemetryEmitter = new Emitter<PixCodeMcpTelemetryEvent>();
  const pluginOperationProgressEmitters = new Map<
    string,
    Emitter<PixCodePluginOperationProgressNotification>
  >();
  // v4 conversation frame fan-out: workspace-level emitter, renderer routes by itself according to the topic.
  const sessionLifecycleEmitter = new Emitter<{
    workspaceKey: string;
    snapshot: SessionLifecycleSnapshot;
  }>();
  const conversationFrameEmitters = new Map<string, Emitter<ConversationTopicWireCandidate>>();
  const localTtftFactsEmitter = new Emitter<{ workspaceKey: string; facts: LocalTtftFacts }>();
  const conversationTelemetryFactEmitters = new Map<string, Emitter<ConversationTelemetryInput>>();
  const contextComposition = createContextCompositionClient({
    onModelRequestMetrics: (workspace, fact) => {
      if (!collectRemoteConversationFact(workspace, fact))
        getConversationTelemetryFactEmitter(workspace).fire(fact);
    },
    getExistingClient: (target) => getReadOnlyClient(target, "existing-only"),
    isRuntimeUnavailableError: (error) =>
      error instanceof Error &&
      "code" in error &&
      error.code === PIXCODE_AGENT_RUNTIME_UNAVAILABLE_CODE,
    resolveWorkspaceKey,
    logger,
  });
  // Plug-in host query: user layer settings go to the plug-in management interface process; `@` candidates go to the workspace CLI holding the session (existing-only).
  const pluginHostQueries = createPluginHostQueriesClient({
    getPluginManagementClient: () => getPluginManagementClient(),
    getExistingClient: (target) => getReadOnlyClient(target, "existing-only"),
  });
  const remoteConversationTelemetryEmitter = new Emitter<RemoteConversationTelemetryEvent>();
  const remoteConversationTelemetry = new Map<string, RemoteConversationTelemetry>();
  function collectRemoteConversationFact(
    workspace: PixCodeAgentWorkspaceTarget,
    fact: ConversationTelemetryInput,
  ): boolean {
    const key = resolveWorkspaceKey(workspace);
    let collector = remoteConversationTelemetry.get(key);
    if (!collector) {
      collector = new RemoteConversationTelemetry({
        workspaceScopeKey: `${v4ConnectionId}\0${key}`,
        workspaceTelemetryDetail: resolveWorkspaceTelemetryDetail(workspace),
        report: async (event) =>
          remoteConversationTelemetryEmitter.fire(
            remoteConversationTelemetryEventSchema.parse(event),
          ),
      });
      remoteConversationTelemetry.set(key, collector);
    }
    return collector.acceptFact(fact);
  }

  const offPeakLifecycleEmitters = new Map<string, Emitter<OffPeakLifecycleNotification>>();
  const pluginUiToolResultEmitter = new Emitter<
    PluginUiToolResultNotification & PixCodeAgentWorkspaceTarget
  >();
  const cuaPermissionObservationEmitter = new Emitter<PixCodeAgentCuaPermissionObservation>();
  // sessions-index frame fan-out: The same conversationFrame notification as conversation, shunted to this emitter according to the topic prefix.
  const sessionsIndexFrameEmitters = new Map<string, Emitter<SessionsIndexTopicWireCandidate>>();
  // workspace-config frame fan-out: configure directory activity (task-index syncer consumption), the same notification is distributed by prefix.
  const workspaceConfigFrameEmitters = new Map<
    string,
    Emitter<WorkspaceConfigTopicWireCandidate>
  >();
  // v4 subscription replacement is determined by (connectionId, topic); each host process serves one
  // renderer window, a stable connectionId allows re-subscription to naturally replace the old subscription.
  const v4ConnectionId = `host-${randomUUID()}`;
  interface V4SubscriptionRoute {
    workspaceKey: string;
    topic: string;
    subscriptionId: string;
    connectionId: string;
  }
  const v4SubscriptionRoutes = new Map<string, V4SubscriptionRoute>();
  const v4RouteKeyByOwnership = new Map<string, string>();
  const v4RouteRuntimeRestartDisposable = processManager.onRuntimeRestarted(({ workspaceKey }) => {
    clearV4SubscriptionRoutes(workspaceKey);
    cuaOperationTurnTracker?.clearWorkspaceKey(workspaceKey);
  });
  const sessionEventSequenceStates = new Map<string, SessionEventSequenceState>();
  const wiredClients = new WeakSet<PixCodeProtocolClient>();
  const clientWorkspaces = new WeakMap<
    PixCodeProtocolClient,
    Map<string, PixCodeAgentWorkspaceTarget>
  >();
  const clientSessions = new WeakMap<PixCodeProtocolClient, Map<string, string>>();

  function rememberClientTarget(
    client: PixCodeProtocolClient,
    target: PixCodeAgentWorkspaceTarget,
    sessionId?: string,
  ): void {
    let workspaces = clientWorkspaces.get(client);
    if (!workspaces) clientWorkspaces.set(client, (workspaces = new Map()));
    const key = resolveWorkspaceKey(target);
    // Running attribution only saves the address, preventing long-lived shared connections from retaining the initial envelope and complete message content.
    workspaces.set(key, {
      workspacePath: target.workspacePath,
      ...(target.workspaceIdentity ? { workspaceIdentity: target.workspaceIdentity } : {}),
      ...(target.remoteSessionId ? { remoteSessionId: target.remoteSessionId } : {}),
    });
    const request = target as PixCodeAgentWorkspaceTarget & {
      sessionId?: string;
      envelope?: { sessionId?: string | null };
    };
    const id = sessionId ?? request.sessionId ?? request.envelope?.sessionId;
    if (!id) return;
    let sessions = clientSessions.get(client);
    if (!sessions) clientSessions.set(client, (sessions = new Map()));
    const previous = sessions.get(id);
    if (previous && previous !== key)
      throw new Error("Session workspace does not match its runtime owner");
    sessions.set(id, key);
  }

  function routeClientMessage(
    client: PixCodeProtocolClient,
    value: unknown,
  ): PixCodeAgentWorkspaceTarget | undefined {
    const workspaces = clientWorkspaces.get(client);
    if (!workspaces) return undefined;
    const data = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
    let key: string | undefined;
    if (data.workspace && typeof data.workspace === "object") {
      const ref = data.workspace as {
        workspaceKey?: unknown;
        workspacePath?: unknown;
        workspaceIdentity?: unknown;
      };
      // Bug root cause: workspacePath in the ref of the worktree task is the session cwd (worktree), and workspaceKey is
      // Belonging to workspace (project, docs/git/worktree.md §1.1). Recalculating by identity || path will result in
      // worktree path, mistakenly rejecting the reverse request of the project CLI as "does not belong to this CLI". The workspaceKey that comes with ref is the unique identity.
      if (typeof ref.workspaceKey === "string" && ref.workspaceKey.trim()) key = ref.workspaceKey;
      else if (typeof ref.workspacePath === "string")
        key =
          (typeof ref.workspaceIdentity === "string" && ref.workspaceIdentity.trim()) ||
          ref.workspacePath;
    }
    if (!key && typeof data.workspacePath === "string") {
      key =
        (typeof data.workspaceIdentity === "string" && data.workspaceIdentity.trim()) ||
        data.workspacePath;
    }
    if (typeof data.topic === "string")
      key ??=
        parseSessionsIndexTopic(data.topic) ?? parseWorkspaceConfigTopic(data.topic) ?? undefined;
    const sessionId =
      typeof data.sessionId === "string"
        ? data.sessionId
        : typeof data.taskId === "string"
          ? data.taskId
          : typeof data.targetTaskId === "string"
            ? data.targetTaskId
            : typeof data.boundSessionId === "string"
              ? data.boundSessionId
              : typeof data.topic === "string"
                ? (parseConversationTopic(data.topic) ?? undefined)
                : undefined;
    const sessionWorkspaceKey = sessionId ? clientSessions.get(client)?.get(sessionId) : undefined;
    if (key && sessionWorkspaceKey && key !== sessionWorkspaceKey) return undefined;
    key ??= sessionWorkspaceKey;
    if (!key && typeof data.directorySessionId === "string")
      key = clientSessions.get(client)?.get(data.directorySessionId);
    // Single workspace is compatible with the old CLI; when the shared connection has a clear ownership but cannot be resolved, it is prohibited to borrow the first connection directory.
    if (!key && workspaces.size === 1) key = workspaces.keys().next().value;
    if (!key) return undefined;
    const target = workspaces.get(key);
    if (!target) return undefined;
    const current = activeClientsByWorkspaceKey.get(key);
    if (current && current.client !== client) return undefined;
    const workspace = current?.workspace ?? target;
    if (sessionId) rememberClientTarget(client, workspace, sessionId);
    return workspace;
  }

  const clientDisposables = new WeakMap<PixCodeProtocolClient, IDisposable[]>();
  const pendingPermissions = new Map<string, PendingPermissionRequest>();
  const pendingUserInputs = new Map<string, PendingPermissionRequest>();
  // Memory diagnostic counter: Read only the size of each per-session mirror table.
  const memoryDiagnostics = registerMemoryDiagnosticsProvider("agent", () => ({
    sessionEmitters: sessionEmitters.size,
    seqStates: sessionEventSequenceStates.size,
    pendingPermissions: pendingPermissions.size,
    pendingUserInputs: pendingUserInputs.size,
  }));
  const pendingProviderRuntimeHeaders = new Map<string, PendingProviderRuntimeHeadersRequest>();
  const pendingSessionRuntimePreferences = new Map<
    string,
    PendingSessionRuntimePreferencesRequest
  >();
  const activeClientsByWorkspaceKey = new Map<string, ActiveWorkspaceClient>();
  const interactionPreferenceSyncByClient = new WeakMap<PixCodeProtocolClient, Promise<void>>();
  let latestAppRuntimePreferences: PixCodeAgentAppRuntimePreferences | undefined;
  /** In-process single read "provided" by the server; see comments on resolveDynamicWorkflowGate. */
  let dynamicWorkflowOffer: Promise<DynamicWorkflowClientConfig | undefined> | undefined;
  /** Desktop pushed user choice; only used if there is no native settings authority (resolveDynamicWorkflowUserMode is not injected). */
  let pushedDynamicWorkflowUserMode: DynamicWorkflowMode | undefined;
  /** Policy synchronization chain for each physical CLI: the step that is enqueued later reads the effective mode and sends it after the previous step lands. */
  const dynamicWorkflowPolicySyncByClient = new WeakMap<PixCodeProtocolClient, Promise<void>>();
  const waitingWorkspaceStartups = new Map<string, WaitingWorkspaceStartup>();
  /** Declare the CLI connection for worktreeCwd in runtime/capabilities (docs/git/worktree.md §9.3). */
  const worktreeCwdClients = new WeakSet<PixCodeProtocolClient>();
  /**
   * Declare the CLI connection for extensionInputSource in runtime/capabilities
   * (apps/pixcode-cli/docs/design/v2/conversation-input-source.md §7).
   */
  const extensionInputSourceClients = new WeakSet<PixCodeProtocolClient>();
  /** Declare the CLI connection for conversationQuoteComment (selection annotation) in runtime/capabilities. */
  const conversationQuoteCommentClients = new WeakSet<PixCodeProtocolClient>();
  function cancelWaitingWorkspaceStartup(workspaceKey: string): void {
    const waiting = waitingWorkspaceStartups.get(workspaceKey);
    if (waiting) {
      waiting.cancelled = true;
      waitingWorkspaceStartups.delete(workspaceKey);
    }
  }
  function cancelAllWaitingWorkspaceStartups(): void {
    for (const waiting of waitingWorkspaceStartups.values()) {
      waiting.cancelled = true;
    }
    waitingWorkspaceStartups.clear();
  }
  const accountConfigSyncByClient = new WeakMap<PixCodeProtocolClient, Promise<void>>();
  // This cache only deduplicates the delivered account snapshot and does not mean that the Worker's Registry has applied this version.
  const accountConfigReceivedRevisionByClient = new WeakMap<PixCodeProtocolClient, string>();
  const sessionTraceIdBySessionKey = new Map<string, TraceId>();
  const accountRequestAuthService = options?.accountRequestAuthService;
  const accountProviderConfigSource = options?.accountProviderConfigSource;
  const modelSelectionReadinessSource = options?.modelSelectionReadinessSource;
  const sessionRuntimePreferencesAuthority = options?.sessionRuntimePreferencesAuthority ?? "local";
  const resolveSessionRuntimePreferences = options?.resolveSessionRuntimePreferences;

  function invalidateWorkspaceClient(workspaceKey: string, client: PixCodeProtocolClient): void {
    for (const [key, pending] of pendingPermissions) {
      if (pending.client === client) {
        pendingPermissions.delete(key);
      }
    }
    for (const [key, pending] of pendingUserInputs) {
      if (pending.client === client) {
        pendingUserInputs.delete(key);
      }
    }
    for (const [key, pending] of pendingProviderRuntimeHeaders) {
      if (pending.client === client) {
        cancelProviderRuntimeHeaders(key, pending);
      }
    }
    for (const [key, pending] of pendingSessionRuntimePreferences) {
      if (pending.client === client) {
        clearTimeout(pending.timeout);
        pendingSessionRuntimePreferences.delete(key);
      }
    }
    for (const disposable of clientDisposables.get(client) ?? []) {
      disposable.dispose();
    }
    clientDisposables.delete(client);

    const active = activeClientsByWorkspaceKey.get(workspaceKey);
    if (active?.client !== client) {
      // Runtime lifecycle events may interleave with next-generation startup; late cleanup of old clients can only release
      // Bind to itself, and the new client and new runtime status registered in the same workspace must not be deleted.
      return;
    }
    activeClientsByWorkspaceKey.delete(workspaceKey);
    // Interaction preference is the CLI process memory state; even if the runtime is updated, the app revision
    // If there is no change, it must be resynchronized, and the completion Promise of the old client cannot be used.
  }

  const runtimeLifecycleDisposable = processManager.onRuntimeLifecycle((event) => {
    if (event.state !== "unavailable") return;
    // When the protocol is closed, the process crashes, or the request times out, the runtime may no longer send turn-failed/
    // session-closed, it may not be able to successfully start the next generation runtime. This authority must be unavailable
    // Clear the CUA tracker at the life cycle boundary, otherwise the Windows top prompt and Helper recovery gate will remain permanently.
    cuaOperationTurnTracker?.clearWorkspaceKey(event.workspaceKey);
    const active = activeClientsByWorkspaceKey.get(event.workspaceKey);
    if (!active) return;
    // Process manager will only publish unavailable for the current available runtime; bind the current
    // The active client acts as the second layer of identity guard to prevent the late recycling of the old runtime from accidentally damaging the replacement results.
    invalidateWorkspaceClient(event.workspaceKey, active.client);
  });

  async function resolveAccountRequestAuth(
    request: PixCodeProviderRuntimeHeadersRequestParams,
  ): Promise<AccountRequestAuthMaterial | undefined> {
    if (!request.accountAccess || !accountRequestAuthService) {
      return undefined;
    }
    return accountRequestAuthService.resolveCurrent({
      providerId: request.providerId,
      modelId: request.modelSelection.modelId,
      accountAccess: request.accountAccess,
      expectedAccountScope: request.expectedAccountScope,
      rejectedProjectTokenFingerprint: request.rejectedProjectTokenFingerprint,
      reason: request.reason,
    });
  }

  async function respondAccountRequestAuthWithoutInteraction(params: {
    key: string;
    pending: PendingProviderRuntimeHeadersRequest;
  }): Promise<void> {
    params.pending.responding = true;
    try {
      const requestAuth = await resolveAccountRequestAuth(params.pending.request);
      // Account resolution is asynchronous IO; late materials cannot be sent to canceled requests after cancellation/process exit.
      if (pendingProviderRuntimeHeaders.get(params.key) !== params.pending) return;
      if (!requestAuth) {
        throw new Error("Account request auth resolver returned no material");
      }
      await params.pending.client.respond(params.pending.protocolRequestId, {
        headersApplied: true,
        requestAuth,
      });
      logger.info(undefined, "PixCode provider runtime headers applied", {
        modelId: params.pending.request.modelSelection.modelId,
        providerId: params.pending.request.providerId,
        requestId: params.pending.request.requestId,
        sessionId: params.pending.request.sessionId,
        workspaceKey: resolveWorkspaceKey(params.pending.request.workspace),
      });
    } catch (error) {
      if (pendingProviderRuntimeHeaders.get(params.key) !== params.pending) return;
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.warn(undefined, "PixCode provider runtime headers application failed", {
        modelId: params.pending.request.modelSelection.modelId,
        providerId: params.pending.request.providerId,
        requestId: params.pending.request.requestId,
        sessionId: params.pending.request.sessionId,
        error: errorMessage,
        workspaceKey: resolveWorkspaceKey(params.pending.request.workspace),
      });
      // Bug reason (ZCT-2122890271808978944, etc.): Cold cache certificate replacement encountered network disconnection/timeout, and the original response was the same as other failures.
      // headersApplied:false, the Agent is considered non-retryable and the round ends before the first model attempt. The client for certificate replacement only throws the fixed code
      // (See ProjectAccessTokenClient), here only these two transmission fault codes are changed to structured RPC error codes,
      // The network_error budget handed to the Agent; other failure codes and response forms remain unchanged.
      if (isProjectTokenTransportFailureCode(errorMessage)) {
        await params.pending.client.respondError(params.pending.protocolRequestId, {
          code: PIXCODE_PROVIDER_PROJECT_TOKEN_NETWORK_ERROR,
          message: errorMessage,
        });
        return;
      }
      await params.pending.client.respond(params.pending.protocolRequestId, {
        headersApplied: false,
        errorMessage,
      });
    } finally {
      if (pendingProviderRuntimeHeaders.get(params.key) === params.pending) {
        pendingProviderRuntimeHeaders.delete(params.key);
      }
    }
  }

  async function routeProviderRuntimeHeadersRequest(
    key: string,
    pending: PendingProviderRuntimeHeadersRequest,
    workspace: PixCodeAgentWorkspaceTarget,
  ): Promise<void> {
    let configFailureCode:
      | (typeof pixcodeProviderRuntimeHeadersErrorCode)[keyof typeof pixcodeProviderRuntimeHeadersErrorCode]
      | undefined;
    try {
      const access = pending.request.accountAccess;
      if (requiresRequestVerification(access)) {
        let config: RequestVerificationConfig | null;
        try {
          config = (await options?.readRequestVerificationConfig?.()) ?? null;
        } catch (error) {
          // Root cause: The underlying fetch/remote error text cannot enter the errorMessage visible to the Agent and interface.
          // Stable copywriting allows the Agent to still distinguish between "read failure" and "missing credentials", and the original exception will only be entered into the Host log along with the cause.
          configFailureCode = isTemporaryVerificationConfigFailure(error)
            ? pixcodeProviderRuntimeHeadersErrorCode.configNetwork
            : pixcodeProviderRuntimeHeadersErrorCode.configInvalid;
          throw new Error(
            configFailureCode === pixcodeProviderRuntimeHeadersErrorCode.configNetwork
              ? "Request verification configuration read failed"
              : "Request verification configuration is invalid",
            { cause: error },
          );
        }
        if (pendingProviderRuntimeHeaders.get(key) !== pending) return;
        if (!config) {
          configFailureCode = pixcodeProviderRuntimeHeadersErrorCode.configInvalid;
          throw new Error("Request verification configuration is invalid");
        }
        // Root cause: The shutdown switch is originally determined by the Renderer, and the background interface delay will also exhaust the authentication RPC time limit.
        // Host binds the same snapshot before deciding whether to deliver; when skipping, the account authentication is directly reused without waiting for the interface.
        pending.request = { ...pending.request, requestVerificationConfig: config };
      }
      if (
        accountRequestAuthService &&
        access &&
        !requiresRequestVerification(access, pending.request.requestVerificationConfig)
      ) {
        await respondAccountRequestAuthWithoutInteraction({ key, pending });
        return;
      }
      if (!requestVerificationInteractionAvailable)
        throw new Error("Provider request auth is unavailable");
      // Re-investment will only be open after the decision is made; late subscriptions during the IO configuration period cannot preemptively start interface verification.
      pending.interactionRequired = true;
      emitSessionEvent(workspace, pending.request.sessionId, {
        type: "providerRuntimeHeaders.request",
        request: pending.request,
      });
      // The session listener may respond or cancel synchronously, and can no longer deliver canceled requests to the workspace.
      if (pendingProviderRuntimeHeaders.get(key) !== pending || pending.responding) return;
      providerRuntimeHeadersWorkspaceEmitters
        .get(resolveWorkspaceKey(workspace))
        ?.fire(pending.request);
    } catch (error) {
      if (pendingProviderRuntimeHeaders.get(key) !== pending) return;
      pendingProviderRuntimeHeaders.delete(key);
      const errorMessage = error instanceof Error ? error.message : String(error);
      // The original text of the configuration read exception comes from the underlying HTTP layer and may contain URL, query, token or response body;
      // The log is saved to disk and will be collected. Only fields that can be safely classified are retained. User-visible errorMessage uses stable copy.
      const cause = error instanceof Error ? error.cause : undefined;
      const loggedError =
        cause === undefined ? errorMessage : describeVerificationConfigError(cause);
      logger.warn(undefined, "PixCode provider runtime headers application failed", {
        modelId: pending.request.modelSelection.modelId,
        providerId: pending.request.providerId,
        requestId: pending.request.requestId,
        sessionId: pending.request.sessionId,
        error: loggedError,
        workspaceKey: resolveWorkspaceKey(pending.request.workspace),
      });
      if (configFailureCode === pixcodeProviderRuntimeHeadersErrorCode.configNetwork) {
        await pending.client.respondError(pending.protocolRequestId, {
          code: PIXCODE_PROVIDER_CONFIG_NETWORK_ERROR,
          message: errorMessage,
        });
        return;
      }
      await pending.client.respond(pending.protocolRequestId, {
        headersApplied: false,
        errorMessage,
      });
    }
  }

  function takePendingSessionRuntimePreferences(
    requestId: string,
  ): PendingSessionRuntimePreferencesRequest | undefined {
    const pending = pendingSessionRuntimePreferences.get(requestId);
    if (!pending) {
      return undefined;
    }
    pendingSessionRuntimePreferences.delete(requestId);
    clearTimeout(pending.timeout);
    return pending;
  }

  function expireSessionRuntimePreferencesRequest(requestId: string): void {
    const pending = takePendingSessionRuntimePreferences(requestId);
    if (!pending) {
      return;
    }
    // When the remote Host transport is still alive but the set responder does not return, the old pending
    // Without a termination condition, the Session life cycle will be blocked. Timeout only ends this request without retrying or downgrading.
    logger.warn(undefined, "Runtime preference request timed out waiting for Host response", {
      event: "pixcode_agent.runtime_preferences.host_response_timeout",
      module: "services.pixcode_agent",
      requestId,
      scope: pending.request.scope,
      sessionId: pending.request.sessionId,
      timeoutMs: PIXCODE_SESSION_RUNTIME_PREFERENCES_REQUEST_TIMEOUT_MS,
      workspaceKey: pending.workspaceKey,
    });
    void pending.client
      .respondError(pending.protocolRequestId, {
        code: -32022,
        message: "Session runtime preferences request timed out",
        data: {
          timeoutMs: PIXCODE_SESSION_RUNTIME_PREFERENCES_REQUEST_TIMEOUT_MS,
        },
      })
      .catch((error: unknown) => {
        logger.debug(undefined, "Runtime preference timeout response failed to send", {
          error: error instanceof Error ? error.message : String(error),
          requestId,
          scope: pending.request.scope,
          sessionId: pending.request.sessionId,
        });
      });
  }

  let modelSelectionSubscription = modelSelectionReadinessSource?.onDidChange?.((view) => {
    void handleProviderReadinessChanged({
      reason: "model_selection_changed",
      snapshot: createProviderReadinessSnapshotFromSelectionView(view),
    }).catch((error) => {
      logger.warn(undefined, "model selection readiness hot synchronization failed", {
        message: error instanceof Error ? error.message : String(error),
      });
    });
  });
  let accountProviderConfigUnsubscribe = accountProviderConfigSource?.onDidChange((reason) => {
    void handleAccountProviderConfigChanged(reason).catch((error) => {
      logger.warn(undefined, "account provider config hot sync failed", {
        message: error instanceof Error ? error.message : String(error),
        reason,
      });
    });
  });

  async function syncAccountProviderConfigToClient(params: {
    client: PixCodeProtocolClient;
    reason: string;
    refreshRegistry?: boolean;
  }): Promise<void> {
    if (!accountProviderConfigSource) return;
    const previous = accountConfigSyncByClient.get(params.client) ?? Promise.resolve();
    const current = previous
      .catch(() => {
        // A previous failure cannot block subsequent newer Account Config; the current call will be retried.
      })
      .then(async () => {
        // Asynchronous reads before queuing may return late, queuing old results after new results. read and deliver
        // Share the existing Client serial queue; no new send barriers are added, and no time order is guessed based on content revision.
        const snapshot = await accountProviderConfigSource.read();
        if (accountConfigReceivedRevisionByClient.get(params.client) !== snapshot.revision) {
          const result = await params.client.request(
            pixcodeProtocolMethods.providerUpdateAccountConfig,
            {
              revision: snapshot.revision,
              basedOnPixCodeBuiltinRevision: snapshot.basedOnPixCodeBuiltinRevision,
              // Account is a runtime fact envelope, not a collection of disk Provider rules; keep the original protocol dictionary.
              providers: Object.fromEntries(
                [...snapshot.providers.entries()].map(([providerId, config]) => [
                  providerId,
                  config.toJSON(),
                ]),
              ),
              states: snapshot.states ?? {},
            },
            pixcodeProviderUpdateAccountConfigResultSchema,
          );
          if (result.receivedRevision !== snapshot.revision) {
            throw new Error(
              "Account Config receipt receipt version is inconsistent with delivery version",
            );
          }
          accountConfigReceivedRevisionByClient.set(params.client, result.receivedRevision);
          logger.info(undefined, "account provider config delivered to PixCode agent", {
            providerCount: result.providerCount,
            reason: params.reason,
            receivedRevision: result.receivedRevision,
            status: result.status,
          });
        }
        if (params.refreshRegistry) {
          await params.client.request(
            pixcodeProtocolMethods.providerRefreshRegistry,
            { reason: params.reason },
            pixcodeProviderRefreshRegistryResultSchema,
          );
        }
      });
    accountConfigSyncByClient.set(params.client, current);
    try {
      await current;
    } finally {
      if (accountConfigSyncByClient.get(params.client) === current) {
        accountConfigSyncByClient.delete(params.client);
      }
    }
  }

  async function ensureAccountProviderConfigSynced(params: {
    client: PixCodeProtocolClient;
    reason: string;
    workspace: PixCodeAgentWorkspaceTarget;
    refreshRegistry?: boolean;
  }): Promise<void> {
    await syncAccountProviderConfigToClient({
      client: params.client,
      reason: params.reason,
      refreshRegistry: params.refreshRegistry,
    });
  }

  async function handleAccountProviderConfigChanged(reason: string): Promise<void> {
    await Promise.all(
      Array.from(activeClientsByWorkspaceKey.values()).map(async (active) => {
        await syncAccountProviderConfigToClient({
          client: active.client,
          reason,
        });
      }),
    );
  }

  function enqueueInteractionPreferenceSync(params: {
    client: PixCodeProtocolClient;
    preferences: PixCodeAgentAppRuntimePreferences;
    workspace: PixCodeAgentWorkspaceTarget;
  }): Promise<void> {
    // Global preferences must be serialized on the same physical connection to prevent old workspace snapshots from overwriting new settings.
    const previous = interactionPreferenceSyncByClient.get(params.client) ?? Promise.resolve();
    const current = previous
      .catch(() => {
        // The previous failure cannot disrupt the order of subsequent switch submissions; the current snapshot must still be attempted.
      })
      .then(async () => {
        await params.client.request(
          pixcodeProtocolMethods.workspaceUpdateInteractionPreferences,
          {
            workspace: buildWorkspaceRef(params.workspace),
            preferences: {
              askUserQuestionAutoResolutionEnabled:
                params.preferences.askUserQuestionAutoResolutionEnabled,
            },
          },
          pixcodeWorkspaceUpdateInteractionPreferencesResultSchema,
        );
        try {
          await params.client.request(
            pixcodeProtocolMethods.workspaceUpdateModelIoPreferences,
            {
              workspace: buildWorkspaceRef(params.workspace),
              preferences: {
                fullRetentionEnabled: params.preferences.modelIoFullRetentionEnabled === true,
              },
            },
            pixcodeWorkspaceUpdateModelIoPreferencesResultSchema,
          );
        } catch (error) {
          // The new Host is compatible with CLI that has not yet been upgraded: only method-not-found can be downgraded, other synchronization failures still need to be thrown up.
          if (!isProtocolMethodNotFoundError(error)) throw error;
        }
      });
    interactionPreferenceSyncByClient.set(params.client, current);
    void current.then(
      () => {
        if (interactionPreferenceSyncByClient.get(params.client) === current) {
          interactionPreferenceSyncByClient.delete(params.client);
        }
      },
      () => {
        if (interactionPreferenceSyncByClient.get(params.client) === current) {
          interactionPreferenceSyncByClient.delete(params.client);
        }
      },
    );
    return current;
  }

  async function handleProviderReadinessChanged(event: {
    reason: string;
    snapshot: PixCodeAgentProviderReadinessSnapshot;
  }): Promise<void> {
    if (event.snapshot.readiness.ready) {
      await Promise.allSettled(
        Array.from(waitingWorkspaceStartups.entries()).map(async ([workspaceKey, waiting]) => {
          // The ready event may arrive before the old readiness read returns. Close the old attempt first, then read the new status,
          // Avoid events reusing a Promise that is about to fail with provider-not-ready and losing the only ready notification.
          try {
            await waiting.starting;
          } catch (error) {
            if (!isProviderNotReadyError(error)) throw error;
          }
          // Bug root cause: provider-ready event will first snapshot the waiting list and then start asynchronously; workspace is
          // After being removed during the await period, the old snapshot will still pull up the released Agent again. Only allow current
          // The generation corresponding to waiting identity continues, and the callback after deletion or replacement must be invalid.
          if (waiting.cancelled || waitingWorkspaceStartups.get(workspaceKey) !== waiting) {
            return;
          }
          const { workspace } = waiting;
          const client = await getClient(workspace);
          await ensureAccountProviderConfigSynced({
            client,
            reason: `startup_ready:${event.reason}`,
            workspace,
            refreshRegistry: true,
          });
          logger.info(
            undefined,
            "After provider/model is ready, the waiting PixCode agent has been started.",
            {
              providerCount: event.snapshot.providerCount,
              reason: event.reason,
              revision: event.snapshot.revision,
              workspaceKey: resolveWorkspaceKey(workspace),
              workspacePath: workspace.workspacePath,
            },
          );
        }),
      );
    }
  }

  function getSessionEmitter(params: PixCodeAgentSessionTarget) {
    const key = sessionEventKey(params);
    const existing = sessionEmitters.get(key);
    if (existing) {
      return existing;
    }
    const created = new Emitter<PixCodeAgentServiceEvent>();
    sessionEmitters.set(key, created);
    return created;
  }

  function getPluginOperationProgressEmitter(operationId: string) {
    const existing = pluginOperationProgressEmitters.get(operationId);
    if (existing) return existing;
    let created: Emitter<PixCodePluginOperationProgressNotification>;
    created = new Emitter({
      onDidRemoveLastListener: () => {
        if (pluginOperationProgressEmitters.get(operationId) !== created) return;
        pluginOperationProgressEmitters.delete(operationId);
        created.dispose();
      },
    });
    pluginOperationProgressEmitters.set(operationId, created);
    return created;
  }

  function getConversationFrameEmitter(workspace: PixCodeAgentWorkspaceTarget) {
    const key = resolveWorkspaceKey(workspace);
    const existing = conversationFrameEmitters.get(key);
    if (existing) {
      return existing;
    }
    const created = new Emitter<ConversationTopicWireCandidate>();
    conversationFrameEmitters.set(key, created);
    return created;
  }

  function getProviderRuntimeHeadersWorkspaceEmitter(workspace: PixCodeAgentWorkspaceTarget) {
    const key = resolveWorkspaceKey(workspace);
    const existing = providerRuntimeHeadersWorkspaceEmitters.get(key);
    if (existing) {
      return existing;
    }
    const created = new Emitter<PixCodeAgentProviderRuntimeHeadersRequest>();
    providerRuntimeHeadersWorkspaceEmitters.set(key, created);
    return created;
  }

  function getConversationTelemetryFactEmitter(workspace: PixCodeAgentWorkspaceTarget) {
    const key = resolveWorkspaceKey(workspace);
    const existing = conversationTelemetryFactEmitters.get(key);
    if (existing) return existing;
    const created = new Emitter<ConversationTelemetryInput>();
    conversationTelemetryFactEmitters.set(key, created);
    return created;
  }

  function getOffPeakLifecycleEmitter(workspace: PixCodeAgentWorkspaceTarget) {
    const key = resolveWorkspaceKey(workspace);
    let emitter = offPeakLifecycleEmitters.get(key);
    if (!emitter) {
      emitter = new Emitter<OffPeakLifecycleNotification>();
      offPeakLifecycleEmitters.set(key, emitter);
    }
    return emitter;
  }

  function getSessionsIndexFrameEmitter(workspace: PixCodeAgentWorkspaceTarget) {
    const key = resolveWorkspaceKey(workspace);
    const existing = sessionsIndexFrameEmitters.get(key);
    if (existing) {
      return existing;
    }
    const created = new Emitter<SessionsIndexTopicWireCandidate>();
    sessionsIndexFrameEmitters.set(key, created);
    return created;
  }

  function getWorkspaceConfigFrameEmitter(workspace: PixCodeAgentWorkspaceTarget) {
    const key = resolveWorkspaceKey(workspace);
    const existing = workspaceConfigFrameEmitters.get(key);
    if (existing) {
      return existing;
    }
    const created = new Emitter<WorkspaceConfigTopicWireCandidate>();
    workspaceConfigFrameEmitters.set(key, created);
    return created;
  }

  /** v4 subscription connectionId: Multiple independent consumers (renderer/syncer) in the same host process are distinguished by the scope suffix. */
  function v4ConnectionIdFor(subscriberScope?: string): string {
    return subscriberScope ? `${v4ConnectionId}#${subscriberScope}` : v4ConnectionId;
  }

  function resolveV4Connection(
    params: unknown,
    fallbackConnectionId: string = v4ConnectionId,
  ): PixCodeAgentV4ConnectionContext {
    return (
      readTrustedPixCodeAgentV4Connection(params) ?? {
        // Without a trusted carrier, it is a direct adjustment within the host: subscribe to the old consumer (whole key patch), without guessing the capabilities.
        connectionId: fallbackConnectionId,
        clientMode: "desktop-continuous" as const,
      }
    );
  }

  function v4SubscriptionRouteKey(route: V4SubscriptionRoute): string {
    return `${route.workspaceKey}\0${route.topic}\0${route.subscriptionId}\0${route.connectionId}`;
  }

  function v4SubscriptionOwnershipKey(route: V4SubscriptionRoute): string {
    return `${route.workspaceKey}\0${route.topic}\0${route.connectionId}`;
  }

  function rememberV4SubscriptionRoute(
    workspace: PixCodeAgentWorkspaceTarget,
    topic: string,
    subscriptionId: string,
    connectionId: string,
  ): void {
    const route: V4SubscriptionRoute = {
      workspaceKey: resolveWorkspaceKey(workspace),
      topic,
      subscriptionId,
      connectionId,
    };
    const ownershipKey = v4SubscriptionOwnershipKey(route);
    const previous = v4RouteKeyByOwnership.get(ownershipKey);
    if (previous) v4SubscriptionRoutes.delete(previous);
    const routeKey = v4SubscriptionRouteKey(route);
    v4RouteKeyByOwnership.set(ownershipKey, routeKey);
    v4SubscriptionRoutes.set(routeKey, route);
  }

  function forgetV4SubscriptionRoute(route: V4SubscriptionRoute): void {
    const routeKey = v4SubscriptionRouteKey(route);
    v4SubscriptionRoutes.delete(routeKey);
    const ownershipKey = v4SubscriptionOwnershipKey(route);
    if (v4RouteKeyByOwnership.get(ownershipKey) === routeKey) {
      v4RouteKeyByOwnership.delete(ownershipKey);
    }
  }

  function isCurrentV4SubscriptionRoute(route: V4SubscriptionRoute): boolean {
    return v4SubscriptionRoutes.get(v4SubscriptionRouteKey(route)) === route;
  }

  function clearV4SubscriptionRoutes(workspaceKey?: string): void {
    for (const route of v4SubscriptionRoutes.values()) {
      if (workspaceKey !== undefined && route.workspaceKey !== workspaceKey) {
        continue;
      }
      forgetV4SubscriptionRoute(route);
    }
  }

  function resolveV4UnsubscribeRoute(
    params: PixCodeAgentConversationUnsubscribeParams | PixCodeAgentConversationResyncParams,
    topicPrefix: string,
  ): V4SubscriptionRoute | null {
    const expectedWorkspaceKey = resolveWorkspaceKey(params);
    const trusted = readTrustedPixCodeAgentV4UnsubscribeRoute(params);
    if (trusted) {
      if (!trusted.topic.startsWith(topicPrefix)) return null;
      const route: V4SubscriptionRoute = {
        workspaceKey: expectedWorkspaceKey,
        topic: trusted.topic,
        subscriptionId: params.subscriptionId,
        connectionId: trusted.connectionId,
      };
      return v4SubscriptionRoutes.get(v4SubscriptionRouteKey(route)) ?? null;
    }
    // The internal direct consumer of the base service does not have a facade carrier; it is only unique within the method topic domain
    // It is compatible when hitting, but rejects guessing when it collides, and it cannot be deleted by multiple publisher broadcasts.
    const matches = [...v4SubscriptionRoutes.values()].filter(
      (route) =>
        route.workspaceKey === expectedWorkspaceKey &&
        route.subscriptionId === params.subscriptionId &&
        route.topic.startsWith(topicPrefix),
    );
    return matches.length === 1 ? matches[0]! : null;
  }

  async function unsubscribeV4Route(
    params: PixCodeAgentConversationUnsubscribeParams,
    topicPrefix: string,
  ): Promise<void> {
    const route = resolveV4UnsubscribeRoute(params, topicPrefix);
    if (!route) return;
    const client = await getReadOnlyClient(params, params.runtimePolicy);
    // getReadOnlyClient may pull up a new runtime in await; restart listener has cleared the old route, and the new
    // The runtime may reuse the same key/subId. It must be reviewed as an object, and partial old routes cannot be sent to the new CLI.
    if (!isCurrentV4SubscriptionRoute(route)) return;
    await client.request(
      V4_METHODS.conversationUnsubscribe,
      {
        topic: route.topic,
        subscriptionId: route.subscriptionId,
        connectionId: route.connectionId,
      },
      pixcodeProtocolEmptyResultSchema,
    );
    // When the request is in transit, runtime restart/resubscription can use the same route key to create a new object;
    // The late old response can only clean up its own generation and cannot delete the new route according to the composite key.
    if (isCurrentV4SubscriptionRoute(route)) forgetV4SubscriptionRoute(route);
  }

  async function resyncV4Route(params: PixCodeAgentConversationResyncParams, topicPrefix: string) {
    const route = resolveV4UnsubscribeRoute(params, topicPrefix);
    if (!route) throw new Error("fault.subscription.notOwned");
    const client = await getReadOnlyClient(params, params.runtimePolicy);
    if (!isCurrentV4SubscriptionRoute(route)) {
      throw new Error("fault.subscription.notOwned");
    }
    const result = await client.request(
      V4_METHODS.conversationResync,
      {
        topic: route.topic,
        connectionId: route.connectionId,
        subscriptionId: route.subscriptionId,
        base: params.base,
        ...(params.forceSnapshot !== undefined ? { forceSnapshot: params.forceSnapshot } : {}),
      },
      v4ConversationResyncResultSchema,
    );
    // Resync ACK is only valid for the route generation when initiated. If the wait period has been restarted/resubscribed,
    // Returning stale success will cause the consumer to treat the old recovery as the recovery result of the new subscription.
    if (!isCurrentV4SubscriptionRoute(route)) {
      throw new Error("fault.subscription.notOwned");
    }
    return result;
  }

  function emitSessionEvent(
    workspace: PixCodeAgentWorkspaceTarget,
    sessionId: string,
    event: PixCodeAgentServiceEvent,
  ): void {
    sessionEmitters.get(sessionEventKey({ ...workspace, sessionId }))?.fire(event);
  }

  function emitWorkspaceEvent(
    workspace: PixCodeAgentWorkspaceTarget,
    event: PixCodeAgentServiceEvent,
  ): void {
    const workspaceKey = resolveWorkspaceKey(workspace);
    for (const [key, emitter] of sessionEmitters) {
      if (key.startsWith(`${workspaceKey}\u0000`)) {
        emitter.fire(event);
      }
    }
  }

  function getSessionEventSequenceState(
    workspace: PixCodeAgentWorkspaceTarget,
    sessionId: string,
  ): SessionEventSequenceState {
    const key = sessionEventKey({ ...workspace, sessionId });
    const existing = sessionEventSequenceStates.get(key);
    if (existing) {
      return existing;
    }
    const created: SessionEventSequenceState = {
      assignedSeqByEventId: new Map<string, number>(),
      assignedSeqEventIds: [],
      liveEventIds: new Set<string>(),
      liveEventIdOrder: [],
      lastAssignedSeq: 0,
    };
    sessionEventSequenceStates.set(key, created);
    return created;
  }

  function normalizeSessionEventSeq(
    workspace: PixCodeAgentWorkspaceTarget,
    event: PixCodeSessionEvent,
  ): PixCodeSessionEvent {
    const state = getSessionEventSequenceState(workspace, event.sessionId);
    if (event.seq > 0) {
      state.lastAssignedSeq = Math.max(state.lastAssignedSeq, event.seq);
      return event;
    }

    const assignedSeq = state.assignedSeqByEventId.get(event.eventId);
    if (assignedSeq !== undefined) {
      return { ...event, seq: assignedSeq };
    }

    const nextSeq = state.lastAssignedSeq + 1;
    state.lastAssignedSeq = nextSeq;
    state.assignedSeqByEventId.set(event.eventId, nextSeq);
    state.assignedSeqEventIds.push(event.eventId);
    while (state.assignedSeqEventIds.length > MAX_TRACKED_SESSION_EVENT_IDS) {
      const removed = state.assignedSeqEventIds.shift();
      if (removed) {
        state.assignedSeqByEventId.delete(removed);
      }
    }
    // The old agent live sink will send the createSessionEvent default seq=0 directly to the app.
    // And replay/read goes through the event store before replenishing the number. Only the old version is compatible here; the sequence source of the new runtime is still the event store.
    return { ...event, seq: nextSeq };
  }

  function shouldDeliverLiveSessionEvent(
    workspace: PixCodeAgentWorkspaceTarget,
    event: PixCodeSessionEvent,
  ): boolean {
    const state = getSessionEventSequenceState(workspace, event.sessionId);
    return rememberBoundedEventId(state.liveEventIds, state.liveEventIdOrder, event.eventId);
  }

  function handleSessionEvent(
    workspace: PixCodeAgentWorkspaceTarget,
    event: PixCodeSessionEvent,
  ): void {
    const normalizedEvent = normalizeSessionEventSeq(workspace, event);
    if (!shouldDeliverLiveSessionEvent(workspace, normalizedEvent)) {
      return;
    }
    emitSessionEvent(workspace, normalizedEvent.sessionId, {
      type: "session.event",
      event: normalizedEvent,
    });
  }

  function handleStateUpdated(
    workspace: PixCodeAgentWorkspaceTarget,
    notification: PixCodeStateUpdatedNotification,
  ): void {
    if (notification.sessionId) {
      emitSessionEvent(workspace, notification.sessionId, {
        type: "state.updated",
        notification,
      });
      return;
    }
    emitWorkspaceEvent(workspace, { type: "state.updated", notification });
  }

  function wireClient(
    client: PixCodeProtocolClient,
    initialWorkspace: PixCodeAgentWorkspaceTarget,
    /**
     * The process lane to which this client belongs. The CLI process does not know which process manager it was pulled up by.
     * Therefore, the lane of the resource sample can only be filled here by the caller.
     */
    lane: ProcessResourceCliLane,
  ): void {
    rememberClientTarget(client, initialWorkspace);
    if (wiredClients.has(client)) {
      return;
    }
    wiredClients.add(client);
    const topicResources = new Map<string, ReturnType<typeof createTopicResourceBridge>>();
    const getTopicResources = (workspace: PixCodeAgentWorkspaceTarget) => {
      const key = resolveWorkspaceKey(workspace);
      const existing = topicResources.get(key);
      if (existing) return existing;
      // Each logical workspace cancels the domain independently; only one set of listeners is installed on the physical connection.
      const bridge = createTopicResourceBridge(() => {
        const active = activeClientsByWorkspaceKey.get(key);
        const resourceWorkspace = active?.client === client ? active.workspace : workspace;
        return {
          validate: (request, signal, trace) => {
            if (!options?.topicResourceValidator)
              throw new Error("Topic resource authorization is unavailable");
            return options.topicResourceValidator(
              { ...request, ...resourceWorkspace, trace },
              signal,
            );
          },
          read: (request, signal, trace) => {
            if (!options?.topicResourceExecutor)
              throw new Error("Topic attachment retrieval is unavailable on this host");
            return options.topicResourceExecutor(
              { ...request, ...resourceWorkspace, trace },
              signal,
            );
          },
          upload: (request, attachment, signal, trace) =>
            uploadTopicResourceToClient(
              client,
              v4ConnectionId,
              { ...resourceWorkspace, sessionId: request.taskId },
              attachment,
              signal,
              trace,
            ),
        };
      });
      topicResources.set(key, bridge);
      return bridge;
    };
    const appControlConnectionId = `app-control:${randomUUID()}`;
    const appControl = createAppControlReverseRpc({
      client,
      service: () => options?.resolveAppControlService?.(),
      onResponseError: (error) =>
        // This is the only place to record the reason before packaging; debug is no-op in the production build, when troubleshooting cold session read failure
        // I can’t see the reason at all (onsite on 2026-11-03). Failure is a single call that is recoverable, with the reason preserved using warn.
        logger.warn(undefined, "App control response failed", { error: String(error) }),
      bind: async ({ callerSessionId, callId, turnId, trace, signal }) => {
        // The shared CLI will host multiple workspaces, and the first connection directory no longer represents the caller.
        // Only follow the Host's registered session→workspace home route, and then still use the persistent session fact check.
        const callerWorkspace = routeClientMessage(client, { sessionId: callerSessionId });
        if (!callerWorkspace)
          throw new SessionControlError(
            "forbidden",
            "App caller workspace is not owned by this CLI",
          );
        const callerWorkspaceKey = resolveWorkspaceKey(callerWorkspace);
        const assertCurrent = () => {
          const active = activeClientsByWorkspaceKey.get(callerWorkspaceKey);
          if (active?.client !== client || client.isDisposed || signal.aborted)
            throw new SessionControlError("forbidden", "App caller connection is no longer active");
        };
        assertCurrent();
        const currentWorkspace = activeClientsByWorkspaceKey.get(callerWorkspaceKey)!.workspace;
        // The callerSessionId comes from the context in which the CLI tool is run, but must still be checked by a persistent fact of the same actual connection.
        // Cannot trust model parameters or demote unknown root to any session in the current path.
        const { sessions } = await client.request(
          pixcodeProtocolMethods.sessionList,
          { workspace: buildWorkspaceRef(currentWorkspace), sessionIds: [callerSessionId] },
          pixcodeSessionListResultSchema,
        );
        const session = sessions.find((item) => item.sessionId === callerSessionId);
        if (
          !session ||
          isAuxiliarySessionKind(session.sessionKind) ||
          session.workspace.workspacePath !== currentWorkspace.workspacePath ||
          resolveWorkspaceKey(session.workspace) !== resolveWorkspaceKey(currentWorkspace)
        )
          throw new SessionControlError(
            "forbidden",
            "App caller is not a bound product root session",
          );
        assertCurrent();
        return {
          workspacePath: currentWorkspace.workspacePath,
          workspaceIdentity: currentWorkspace.workspaceIdentity,
          remoteSessionId: currentWorkspace.remoteSessionId,
          callerSessionId,
          callId,
          turnId,
          trace,
          signal,
          assertCurrent,
          sourceServerId: options?.appControlSourceServerId ?? "local",
          connectionId: appControlConnectionId,
        };
      },
    });
    const disposables = [
      {
        dispose() {
          for (const bridge of topicResources.values()) bridge.dispose();
          topicResources.clear();
        },
      },
      appControl,
      client.onNotification((message) => {
        const routed = routeClientMessage(client, message.params);
        const data = message.params as {
          sessionId?: unknown;
          taskId?: unknown;
          topic?: unknown;
          workspace?: unknown;
        } | null;
        if (!routed && (data?.sessionId || data?.taskId || data?.topic || data?.workspace)) return;
        const workspace = routed ?? initialWorkspace;
        if (message.method === pixcodeProtocolMethods.sessionLifecycleChanged) {
          if (activeClientsByWorkspaceKey.get(resolveWorkspaceKey(workspace))?.client !== client)
            return;
          const parsed = sessionLifecycleSnapshotSchema.safeParse(message.params);
          if (parsed.success)
            sessionLifecycleEmitter.fire({
              workspaceKey: resolveWorkspaceKey(workspace),
              snapshot: parsed.data,
            });
          return;
        }
        if (message.method === pixcodeProtocolNotifications.pluginStartupDegraded) {
          if (client.pluginStartupDegraded && !client.isDisposed)
            pluginStartupDegradedEmitter.fire({
              workspaceKey: resolveWorkspaceKey(workspace),
              client,
            });
          return;
        }
        if (message.method === pixcodeProtocolNotifications.providerRuntimeHeadersCancelled) {
          const parsed = pixcodeProviderRuntimeHeadersCancelledSchema.safeParse(message.params);
          if (
            !parsed.success ||
            resolveWorkspaceKey(parsed.data.workspace) !== resolveWorkspaceKey(workspace)
          )
            return;
          const key = providerRuntimeHeadersRequestKey({
            ...workspace,
            sessionId: parsed.data.sessionId,
            requestId: parsed.data.requestId,
          });
          const pending = pendingProviderRuntimeHeaders.get(key);
          // Cancellation of the old client or the same path with a different identity cannot delete requests for new runtime/other workspaces.
          if (pending?.client === client) cancelProviderRuntimeHeaders(key, pending);
          return;
        }
        if (message.method === pixcodeProtocolNotifications.processResourceSample) {
          const parsed = pixcodeProcessResourceSampleSchema.safeParse(message.params);
          if (parsed.success) {
            processResourceSampleEmitter.fire({ ...parsed.data, lane });
          } else {
            logger.debug(undefined, "Discard invalid PixCode CLI resource samples", {
              issues: parsed.error.issues.map((issue) => ({
                code: issue.code,
                path: issue.path.join("."),
              })),
            });
          }
          return;
        }

        if (message.method === pixcodeProtocolNotifications.toolExecResource) {
          const parsed = pixcodeToolExecResourceSchema.safeParse(message.params);
          if (parsed.success) toolExecResourceEmitter.fire(parsed.data);
          return;
        }
        if (message.method === pixcodeProtocolNotifications.mcpResourceSamples) {
          const parsed = pixcodeMcpResourceSamplesSchema.safeParse(message.params);
          if (parsed.success) mcpResourceSamplesEmitter.fire(parsed.data);
          else logger.debug(undefined, "Discard invalid MCP resource samples");
          return;
        }

        if (message.method === pixcodeProtocolNotifications.mcpTelemetry) {
          const parsed = pixcodeMcpTelemetryEventSchema.safeParse(message.params);
          if (parsed.success) {
            mcpTelemetryEmitter.fire(parsed.data);
          } else {
            logger.debug(undefined, "Discarding invalid PixCode CLI MCP telemetry events", {
              issues: parsed.error.issues.map((issue) => ({
                code: issue.code,
                path: issue.path.join("."),
              })),
            });
          }
          return;
        }

        if (message.method === pixcodeProtocolNotifications.pluginOperationProgress) {
          const parsed = pixcodePluginOperationProgressNotificationSchema.safeParse(message.params);
          if (parsed.success) {
            pluginOperationProgressEmitters.get(parsed.data.operationId)?.fire(parsed.data);
          } else {
            logger.warn(undefined, "Discard invalid PixCode Protocol plug-in operation progress", {
              issues: parsed.error.issues.map((issue) => ({
                code: issue.code,
                message: issue.message,
                path: issue.path.join("."),
              })),
            });
          }
          return;
        }

        if (message.method === pixcodeProtocolMethods.computerUseOperationEvent) {
          const parsed = pixcodeComputerUseOperationEventSchema.safeParse(message.params);
          if (parsed.success) {
            // v4 Sessions are not projected legacy session/event,CUA Tips must be consumed directly runtime sideband,
            // Avoid confusing the sequenceNumber/seq of two independent event streams into the same sequence field.
            cuaOperationTurnTracker?.accept(workspace, parsed.data);
          } else {
            logger.warn(
              undefined,
              "Discard invalid PixCode Protocol Computer Use operation event",
              {
                issues: parsed.error.issues.map((issue) => ({
                  code: issue.code,
                  message: issue.message,
                  path: issue.path.join("."),
                })),
                workspaceKey: resolveWorkspaceKey(workspace),
              },
            );
          }
          return;
        }

        if (message.method === "session/event") {
          const parsed = pixcodeSessionEventSchema.safeParse(message.params);
          if (parsed.success) {
            handleSessionEvent(workspace, parsed.data);
          } else {
            const rawParams =
              typeof message.params === "object" && message.params !== null
                ? (message.params as Record<string, unknown>)
                : {};
            logger.warn(
              typeof rawParams.traceId === "string" ? rawParams.traceId : undefined,
              "Discard invalid PixCode Protocol session event",
              {
                eventId: rawParams.eventId,
                issues: parsed.error.issues.map((issue) => ({
                  code: issue.code,
                  message: issue.message,
                  path: issue.path.join("."),
                })),
                sessionId: rawParams.sessionId,
                type: rawParams.type,
              },
            );
          }
          return;
        }

        if (message.method === "state.updated") {
          const parsed = pixcodeStateUpdatedNotificationSchema.safeParse(message.params);
          if (parsed.success) {
            handleStateUpdated(workspace, parsed.data);
          }
          return;
        }

        if (message.method === V4_NOTIFICATIONS.localTtftFacts) {
          const parsed = localTtftFactsSchema.safeParse(message.params);
          if (parsed.success && !workspace.remoteSessionId && !workspace.workspaceIdentity?.trim())
            localTtftFactsEmitter.fire({
              workspaceKey: resolveWorkspaceKey(workspace),
              facts: parsed.data,
            });
          return;
        }
        if (message.method === V4_NOTIFICATIONS.turnAdmissionTelemetry) {
          const parsed = turnAdmissionTelemetrySchema.safeParse(message.params);
          if (parsed.success) {
            if (!collectRemoteConversationFact(workspace, parsed.data))
              getConversationTelemetryFactEmitter(workspace).fire(parsed.data);
          } else
            logger.debug(undefined, "Discard invalid session admission telemetry notifications");
          return;
        }
        if (contextComposition.handleNotification(workspace, message)) return;
        if (message.method === V4_NOTIFICATIONS.conversationTelemetryFact) {
          const parsed = conversationTelemetryFactSchema.safeParse(message.params);
          if (parsed.success && parsed.data.kind === "plugin.discovery") {
            // The plug-in recommendation fact is only reported once to the Host and does not enter the renderer/remote control engine to avoid repeated counting in multiple windows or mobile phones.
            try {
              options?.reportPluginTelemetryEvent?.(
                toAgentPluginDiscoveryTelemetry(parsed.data, workspace),
              );
            } catch {
              /* The failure of the observation end is isolated from the session main link. */
            }
          } else if (parsed.success) {
            // The remote control fact is exclusively owned by the execution service to avoid repeated step counting when the session is opened on the desktop at the same time.
            if (!collectRemoteConversationFact(workspace, parsed.data))
              getConversationTelemetryFactEmitter(workspace).fire(parsed.data);
          } else {
            // Strictly discard unknown fields to prevent new fields from the CLI runtime from penetrating into the renderer reporter without auditing.
            logger.warn(undefined, "Discard invalid v4 conversation telemetry fact", {
              issues: parsed.error.issues.map((issue) => ({
                code: issue.code,
                message: issue.message,
                path: issue.path.join("."),
              })),
              workspaceKey: resolveWorkspaceKey(workspace),
            });
          }
          return;
        }
        if (message.method === V4_NOTIFICATIONS.offPeakLifecycle) {
          const parsed = offPeakLifecycleNotificationSchema.safeParse(message.params);
          if (parsed.success) getOffPeakLifecycleEmitter(workspace).fire(parsed.data);
          else
            logger.warn(undefined, "Discard invalid idle lifecycle notifications", {
              workspaceKey: resolveWorkspaceKey(workspace),
            });
          return;
        }

        if (message.method === V4_NOTIFICATIONS.pluginUiToolResult) {
          const parsed = pluginUiToolResultNotificationSchema.safeParse(message.params);
          // Only the current local runtime is accepted; late results from old processes and remote clients cannot create UI in this window.
          if (
            parsed.success &&
            !workspace.remoteSessionId &&
            !isRemoteWorkspaceIdentity(workspace.workspaceIdentity ?? "") &&
            activeClientsByWorkspaceKey.get(resolveWorkspaceKey(workspace))?.client === client
          ) {
            pluginUiToolResultEmitter.fire({
              ...parsed.data,
              workspacePath: workspace.workspacePath,
              ...(workspace.workspaceIdentity
                ? { workspaceIdentity: workspace.workspaceIdentity }
                : {}),
            });
          }
          return;
        }
        if (message.method === V4_NOTIFICATIONS.cuaPermissionObservation) {
          const parsed = cuaPermissionObservationSchema.safeParse(message.params);
          if (
            parsed.success &&
            !workspace.remoteSessionId &&
            !(workspace.workspaceIdentity && isRemoteWorkspaceIdentity(workspace.workspaceIdentity))
          ) {
            cuaPermissionObservationEmitter.fire({
              ...parsed.data,
              workspacePath: workspace.workspacePath,
              ...(workspace.workspaceIdentity
                ? { workspaceIdentity: workspace.workspaceIdentity }
                : {}),
            });
          } else if (!parsed.success) {
            // Reason: Permission observation will trigger renderer side effects. Unknown fields must fail closed and cannot be passed through loosely.
            logger.warn(undefined, "Drop invalid v4 CUA permissions observations", {
              issues: parsed.error.issues.map((issue) => ({
                code: issue.code,
                message: issue.message,
                path: issue.path.join("."),
              })),
              workspaceKey: resolveWorkspaceKey(workspace),
            });
          }
          return;
        }

        if (message.method === V4_NOTIFICATIONS.conversationFrame) {
          // The same notification also carries the sessions-index frame and is shunted to the list emitter by topic prefix.
          // (Otherwise it will be discarded by conversation schema verification).
          const topic = (message.params as { topic?: unknown } | null)?.topic;
          if (typeof topic === "string" && topic.startsWith("sessions-index/")) {
            const indexParsed = sessionsIndexTopicWireCandidateSchema.safeParse(message.params);
            if (indexParsed.success) {
              getSessionsIndexFrameEmitter(workspace).fire(indexParsed.data);
            } else {
              logger.warn(undefined, "Discard invalid v4 sessions-index frame", {
                issues: indexParsed.error.issues.map((issue) => ({
                  code: issue.code,
                  message: issue.message,
                  path: issue.path.join("."),
                })),
                workspaceKey: resolveWorkspaceKey(workspace),
              });
            }
            return;
          }
          if (typeof topic === "string" && topic.startsWith("workspace-config/")) {
            const configParsed = workspaceConfigTopicWireCandidateSchema.safeParse(message.params);
            if (configParsed.success) {
              getWorkspaceConfigFrameEmitter(workspace).fire(configParsed.data);
            } else {
              logger.warn(undefined, "Discard invalid v4 workspace-config frame", {
                issues: configParsed.error.issues.map((issue) => ({
                  code: issue.code,
                  message: issue.message,
                  path: issue.path.join("."),
                })),
                workspaceKey: resolveWorkspaceKey(workspace),
              });
            }
            return;
          }
          const parsed = conversationTopicWireCandidateSchema.safeParse(message.params);
          if (parsed.success) {
            getConversationFrameEmitter(workspace).fire(parsed.data);
          } else {
            logger.warn(undefined, "Discard invalid v4 conversation frame", {
              issues: parsed.error.issues.map((issue) => ({
                code: issue.code,
                message: issue.message,
                path: issue.path.join("."),
              })),
              workspaceKey: resolveWorkspaceKey(workspace),
            });
          }
          return;
        }
      }),
      client.onRequest((request) => {
        if (request.method === pixcodeProtocolMethods.interactionRequestCredentialCipher) {
          const parsed = credentialCipherRequestSchema.safeParse(request.params);
          if (!parsed.success || !options?.credentialCipherProvider) {
            void client
              .respondError(request.id, {
                code: -32602,
                message: "Credential cipher is unavailable",
              })
              .catch(() => {});
            return;
          }
          // This private capability belongs to the established stdio process connection and is not forwarded to the UI and does not log payloads.
          void executeCredentialCipherRequest(options.credentialCipherProvider, parsed.data)
            .then((reply) => client.respond(request.id, reply))
            .catch(() => {});
          return;
        }
        // The reply language is a host-level value and is not routed according to workspace; it is placed after the guard to serve multiple workspaces.
        // CLI will be mistakenly rejected. Reply synchronously from memory, no IO (docs/i18n/agent-reply-language.md).
        if (request.method === pixcodeProtocolMethods.sessionReadReplyLanguage) {
          if (!pixcodeSessionReadReplyLanguageParamsSchema.safeParse(request.params).success) {
            void client
              .respondError(request.id, {
                code: -32602,
                message: "Invalid reply language request",
              })
              .catch(() => {});
            return;
          }
          // The injected value has been verified according to replyLanguageSchema when the Host receives the message, and will not be repeated here.
          void client
            .respond(request.id, { language: options?.resolveReplyLanguage?.() ?? null })
            .catch(() => {});
          return;
        }
        // The App Control reverse request does not have the sessionId/workspace top-level field; the shared CLI's route guard will mistakenly reject it.
        // It is routed individually per caller session in bind and therefore must be processed before the guard.
        if (appControl.handle(request)) return;
        const mcpStatusAuth =
          lane === "mcp-status" &&
          request.method === pixcodeProtocolMethods.interactionRequestOfficialMcpAuthHeaders
            ? pixcodeOfficialMcpAuthHeadersRequestParamsSchema.safeParse(request.params)
            : undefined;
        // There is a separate CLI for setting up probes, not the chat owner of the project. Only allow legitimate MCP authorization callbacks to be used
        // The target registered by Host before leaving the site; it cannot be rejected due to the existence of chat runtime, nor can it be self-established by callback.
        const routed = mcpStatusAuth
          ? mcpStatusAuth.success && (mcpStatusAuth.data.consumer ?? "mcp-server") === "mcp-server"
            ? clientWorkspaces.get(client)?.get(resolveWorkspaceKey(mcpStatusAuth.data.workspace))
            : undefined
          : routeClientMessage(client, request.params);
        const data = request.params as {
          sessionId?: unknown;
          taskId?: unknown;
          workspace?: unknown;
        } | null;
        if (
          !routed &&
          (mcpStatusAuth ||
            (clientWorkspaces.get(client)?.size ?? 0) > 1 ||
            data?.sessionId ||
            data?.taskId ||
            data?.workspace)
        ) {
          if (request.method === pixcodeProtocolMethods.interactionRequestOfficialMcpAuthHeaders) {
            logger.warn(
              request.trace?.traceId,
              "Official MCP identity header request not routed through workspace",
              {
                lane,
                stage: "workspace-routing",
                code: -32602,
                protocolRequestId: request.id,
                registeredWorkspaceCount: clientWorkspaces.get(client)?.size ?? 0,
              },
            );
          }
          void client.respondError(request.id, {
            code: -32602,
            message: "Request workspace is not owned by this CLI",
          });
          return;
        }
        const workspace = routed ?? initialWorkspace;
        if (request.method === pixcodeProtocolMethods.subagentsReadRuntimeConfig) {
          void (async () => {
            const parsed = pixcodeSubagentsReadRuntimeConfigParamsSchema.safeParse(request.params);
            if (!parsed.success) {
              await client.respondError(request.id, {
                code: -32602,
                message: "Invalid subagent runtime config request",
              });
              return;
            }
            let configuration: SubagentRuntimeConfig;
            try {
              if (!options?.readSubagentRuntimeConfig)
                throw new Error("Subagent runtime config is unavailable on this Host");
              configuration = subagentRuntimeConfigSchema.parse(
                await options.readSubagentRuntimeConfig(workspace),
              );
            } catch (error) {
              await client.respondError(request.id, {
                code: -32603,
                message: error instanceof Error ? error.message : String(error),
              });
              return;
            }
            await client.respond(request.id, configuration);
          })().catch((error) =>
            logger.debug(undefined, "Subagent configuration response failed to send", {
              error: String(error),
            }),
          );
          return;
        }
        if (request.method === pixcodeProtocolMethods.channelReply) {
          void (async () => {
            const params = channelReplyRequestSchema.parse(request.params);
            if (!options?.channelReplyExecutor) throw new Error("Channel reply unavailable");
            const active = activeClientsByWorkspaceKey.get(resolveWorkspaceKey(workspace));
            if (active?.client !== client)
              throw new Error("Channel reply client is no longer active");
            const currentWorkspace = active.workspace;
            const result = await options.channelReplyExecutor({
              ...params,
              // Active connections also carry internal fields such as V4 envelopes; cross-reply contracts can only project the workspace identity, not the entire object.
              workspacePath: currentWorkspace.workspacePath,
              workspaceIdentity: currentWorkspace.workspaceIdentity,
              remoteSessionId: currentWorkspace.remoteSessionId,
              trace: request.trace,
            });
            await client.respond(request.id, result);
          })().catch((error: unknown) =>
            client.respondError(request.id, {
              code: -32603,
              message: error instanceof Error ? error.message : "Channel reply failed",
            }),
          );
          return;
        }
        if (request.method === pixcodeProtocolMethods.topicResourceRead) {
          void getTopicResources(workspace)
            .read(request.params, request.trace)
            .then((result) => client.respond(request.id, result))
            .catch((error: unknown) =>
              client.respondError(request.id, {
                code: -32603,
                message: error instanceof Error ? error.message : "Topic resource read failed",
              }),
            );
          return;
        }
        if (request.method === pixcodeProtocolMethods.topicResourceCancel) {
          const parsed = pixcodeTopicResourceCancelParamsSchema.safeParse(request.params);
          void client.respond(request.id, {
            cancelled:
              parsed.success &&
              (topicResources.get(resolveWorkspaceKey(workspace))?.cancel(parsed.data) ?? false),
          });
          return;
        }
        if (request.method === pixcodeProtocolMethods.sessionRequestRuntimePreferences) {
          const reportResponseFailure = (error: unknown): void => {
            logger.debug(undefined, "Runtime preference response failed to send", {
              error: error instanceof Error ? error.message : String(error),
              workspaceKey: resolveWorkspaceKey(workspace),
            });
          };
          const parsed = pixcodeSessionRequestRuntimePreferencesParamsSchema.safeParse(
            request.params,
          );
          if (!parsed.success) {
            void client
              .respondError(request.id, {
                code: -32602,
                message: "Invalid session runtime preferences request params",
                data: parsed.error.flatten(),
              })
              .catch(reportResponseFailure);
            return;
          }
          if (sessionRuntimePreferencesAuthority === "local") {
            void (async () => {
              let preferences: PixCodeSessionRuntimePreferencesResult;
              try {
                preferences = pixcodeSessionRuntimePreferencesResultSchema.parse(
                  // The same RPC carries two opportunities: runtime creation and first execution; must continue to be passed
                  // The verified scope avoids waiting for the remote client config again for the shell during the first execution.
                  (await resolveSessionRuntimePreferences?.(parsed.data.scope)) ?? {
                    askUserQuestionAutoResolutionEnabled: true,
                    nativeSearchEnhancementsEnabled: true,
                    memoryEnabled: false,
                  },
                );
                if (
                  parsed.data.scope === "runtime-materialization" &&
                  options?.resolveSessionDirectories
                ) {
                  preferences.additionalDirectories = await resolveSessionDirectories(
                    { ...workspace, sessionId: parsed.data.sessionId },
                    parsed.data.directorySessionId,
                  );
                }
                // Fix: Remotes were excluded by workspace identity here. R3 remote Core also uses this branch, and its workspaces are all remote identities.
                // Therefore, the sub-agent snapshot is never handed over to the CLI. The newly created sub-agent pushed or remote settings page must create a new task before it can be used.
                // The CLI is started locally by the host and reads local files. Whether it is provided depends only on whether the host holds a snapshot.
                preferences.subagentRuntimeConfigEnabled = Boolean(
                  options?.readSubagentRuntimeConfig,
                );
                preferences.appControlEnabled = Boolean(options?.resolveAppControlService?.());
              } catch (error) {
                await client.respondError(request.id, {
                  code: -32603,
                  message: error instanceof Error ? error.message : String(error),
                });
                return;
              }
              // Failure to send the response indicates that the transport is closed and can no longer be treated as a failure to read the settings.
              // and try to send a second error response.
              await client.respond(request.id, preferences);
            })().catch(reportResponseFailure);
            return;
          }

          const requestId = randomUUID();
          const dynamicRequest: PixCodeAgentSessionRuntimePreferencesRequest = {
            ...parsed.data,
            requestId,
          };
          pendingSessionRuntimePreferences.set(requestId, {
            client,
            protocolRequestId: request.id,
            request: dynamicRequest,
            workspace,
            timeout: setTimeout(
              () => expireSessionRuntimePreferencesRequest(requestId),
              PIXCODE_SESSION_RUNTIME_PREFERENCES_REQUEST_TIMEOUT_MS,
            ),
            workspaceKey: resolveWorkspaceKey(workspace),
          });
          logger.info(undefined, "Runtime preference request forwarded to Host", {
            event: "pixcode_agent.runtime_preferences.host_request_dispatched",
            module: "services.pixcode_agent",
            requestId,
            scope: dynamicRequest.scope,
            sessionId: dynamicRequest.sessionId,
            workspaceKey: resolveWorkspaceKey(workspace),
          });
          sessionRuntimePreferencesRequestEmitter.fire(dynamicRequest);
          return;
        }

        if (request.method === pixcodeProtocolMethods.interactionRequestPermission) {
          const parsed = pixcodePermissionRequestParamsSchema.safeParse(request.params);
          if (!parsed.success) {
            void client.respondError(request.id, {
              code: -32602,
              message: "Invalid permission request params",
              data: parsed.error.flatten(),
            });
            return;
          }
          const key = permissionRequestKey({
            ...workspace,
            sessionId: parsed.data.sessionId,
            requestId: parsed.data.requestId,
          });
          const wasPending = pendingPermissions.has(key);
          pendingPermissions.set(key, {
            client,
            protocolRequestId: request.id,
          });
          if (!wasPending) {
            emitSessionEvent(workspace, parsed.data.sessionId, {
              type: "permission.request",
              request: parsed.data,
            });
          }
          return;
        }

        if (request.method === pixcodeProtocolMethods.interactionRequestUserInput) {
          const parsed = pixcodeUserInputRequestParamsSchema.safeParse(request.params);
          if (!parsed.success) {
            void client.respondError(request.id, {
              code: -32602,
              message: "Invalid user input request params",
              data: parsed.error.flatten(),
            });
            return;
          }
          const key = userInputRequestKey({
            ...workspace,
            sessionId: parsed.data.sessionId,
            requestId: parsed.data.requestId,
          });
          const wasPending = pendingUserInputs.has(key);
          pendingUserInputs.set(key, { client, protocolRequestId: request.id });
          if (!wasPending) {
            // In order to recover the lost protocol ID, the agent will resend the same service requestId.
            // The host needs to refresh the protocolRequestId that can respond, but cannot broadcast it to the UI repeatedly.
            // Otherwise the multi-question AskUserQuestion will be reset back to the first page when the user flips to subsequent questions.
            emitSessionEvent(workspace, parsed.data.sessionId, {
              type: "userInput.request",
              request: parsed.data,
            });
          }
          return;
        }

        if (request.method === pixcodeProtocolMethods.interactionRequestProviderRuntimeHeaders) {
          const parsed = pixcodeProviderRuntimeHeadersRequestParamsSchema.safeParse(request.params);
          if (!parsed.success) {
            void client.respondError(request.id, {
              code: -32602,
              message: "Invalid provider runtime headers request params",
              data: parsed.error.flatten(),
            });
            return;
          }
          const pendingKey = providerRuntimeHeadersRequestKey({
            ...workspace,
            sessionId: parsed.data.sessionId,
            requestId: parsed.data.requestId,
          });
          const pending = {
            client,
            protocolRequestId: request.id,
            request: parsed.data,
          };
          pendingProviderRuntimeHeaders.set(pendingKey, pending);
          logger.info(request.trace?.traceId, "PixCode provider runtime headers request received", {
            modelId: parsed.data.modelSelection.modelId,
            providerId: parsed.data.providerId,
            requestId: parsed.data.requestId,
            sessionId: parsed.data.sessionId,
            turnId: parsed.data.turnId ?? null,
            workspaceKey: resolveWorkspaceKey(workspace),
            workspacePath: workspace.workspacePath,
          });
          // Root cause: When the route fails, catch needs to await the failure response. The transport has been closed or the writing failed.
          // respond rejects, a void call turns it into an unhandled rejection. pending has been deleted before rejection, here only
          // Record and cannot reissue a second response.
          void routeProviderRuntimeHeadersRequest(pendingKey, pending, workspace).catch(
            (error: unknown) => {
              logger.warn(undefined, "PixCode provider runtime headers response failed to send", {
                modelId: parsed.data.modelSelection.modelId,
                providerId: parsed.data.providerId,
                requestId: parsed.data.requestId,
                sessionId: parsed.data.sessionId,
                error: error instanceof Error ? error.message : String(error),
                workspaceKey: resolveWorkspaceKey(workspace),
              });
            },
          );
          return;
        }

        // Official Server MCP identity header: pure RPC relay, host automatically resolves and responds.
        // Do not emitSessionEvent, do not enter the pending map - this request has no UI semantics, and the renderer does not participate.
        if (request.method === pixcodeProtocolMethods.interactionRequestOfficialMcpAuthHeaders) {
          const parsed =
            mcpStatusAuth ??
            pixcodeOfficialMcpAuthHeadersRequestParamsSchema.safeParse(request.params);
          if (!parsed.success) {
            void client.respondError(request.id, {
              code: -32602,
              message: "Invalid interaction/requestOfficialMcpAuthHeaders params",
              data: parsed.error.flatten(),
            });
            return;
          }
          const authWorkspace = mcpStatusAuth
            ? buildWorkspaceRef(workspace)
            : parsed.data.workspace;
          // The command process (plugin-command) does not have MCP: mcpKey is left blank and only belongs to pluginId;
          // Trust determination does not look at these two fields, only targetOrigin.
          const consumer = parsed.data.consumer ?? "mcp-server";
          const mcpKey = parsed.data.mcpKey ?? "";
          // The secondary verification on the host side must occur **before reading the credentials**: it will be returned if it is not hit, and resolveHeaders will not be called.
          // So no credentials are read into memory.
          void (async () => {
            const trustedOrigins = options?.officialMcpTrustedOrigins;
            const trust = trustedOrigins
              ? await trustedOrigins
                  .isTrusted({
                    mcpKey,
                    origin: parsed.data.targetOrigin,
                    pluginId: parsed.data.pluginId,
                  })
                  // Even if it is judged that it is abnormal, it will be treated as untrustworthy, and it will never be released just because the verification fails.
                  .catch(() => ({ detail: "validator_error", trusted: false }))
              : { detail: "validator_missing", trusted: false };
            if (!trust.trusted) {
              // Only non-sensitive request context is recorded; the credentials are not read and cannot be leaked.
              logger.warn(
                request.trace?.traceId,
                "The official MCP identity header request fails the host-side trust verification.",
                {
                  detail: trust.detail ?? "unknown",
                  mcpKey,
                  consumer,
                  pluginId: parsed.data.pluginId,
                  requestId: parsed.data.requestId,
                  targetOrigin: parsed.data.targetOrigin,
                  workspaceKey: authWorkspace.workspaceKey,
                },
              );
              void client.respond(request.id, {
                ok: false,
                reason: "official_mcp_origin_untrusted",
              });
              return;
            }
            const resolver = options?.officialMcpAuthHeadersResolver;
            if (!resolver) {
              void client.respond(request.id, {
                ok: false,
                reason: "official_auth_unavailable",
              });
              return;
            }
            try {
              const resolveStartedAt = Date.now();
              const result = await resolver.resolveHeaders({
                mcpKey,
                consumer,
                pluginId: parsed.data.pluginId,
                targetOrigin: parsed.data.targetOrigin,
                workspace: authWorkspace,
              });
              // The host side cannot only keep logs when it fails. If the success path is completely silent, it will not be able to answer "which headers were sent."
              // Only the header name and package dimensions are recorded: the credential value will never be entered into the log (the log retention period is not controlled).
              if (result.ok) {
                const firstIssuance = officialMcpIssuanceAudit.markFirst(
                  parsed.data.pluginId,
                  mcpKey,
                  authWorkspace.workspaceKey,
                );
                const logIssuance = firstIssuance ? logger.info : logger.debug;
                logIssuance(request.trace?.traceId, "Official MCP identity header parsed", {
                  lane,
                  firstIssuance,
                  ...summarizeOfficialMcpIdentityHeaders(result.headers),
                  mcpKey,
                  consumer,
                  pluginId: parsed.data.pluginId,
                  requestId: parsed.data.requestId,
                  resolveDurationMs: Date.now() - resolveStartedAt,
                  targetOrigin: parsed.data.targetOrigin,
                });
              } else {
                logger.info(
                  request.trace?.traceId,
                  "Official MCP identity header is not available",
                  {
                    mcpKey,
                    consumer,
                    pluginId: parsed.data.pluginId,
                    reason: result.reason,
                    requestId: parsed.data.requestId,
                    resolveDurationMs: Date.now() - resolveStartedAt,
                    targetOrigin: parsed.data.targetOrigin,
                  },
                );
              }
              void client.respond(request.id, result);
            } catch (error: unknown) {
              // Parse exceptions are returned as unavailable instead of respondError: adapter only shunts by enumerable reason.
              // And MCP must not be allowed to degenerate into anonymous requests here. The original text of the certificate is not entered in the log.
              logger.warn(request.trace?.traceId, "Official MCP identity header parsing failed", {
                error: error instanceof Error ? error.message : String(error),
                mcpKey,
                consumer,
                pluginId: parsed.data.pluginId,
                requestId: parsed.data.requestId,
                targetOrigin: parsed.data.targetOrigin,
              });
              void client.respond(request.id, {
                ok: false,
                reason: "official_auth_unavailable",
              });
            }
          })();
          return;
        }

        // browser-use discovery: backend online status and whether plugin/skill is exposed are two-tiered status.
        // By default, executor returns an empty list and facade is prohibited from forging IAB available.
        if (request.method === pixcodeProtocolMethods.interactionBrowserList) {
          const parsed = pixcodeBrowserListParamsSchema.safeParse(request.params);
          if (!parsed.success) {
            void client.respondError(request.id, {
              code: -32602,
              message: "Invalid interaction/browserList params",
              data: parsed.error.flatten(),
            });
            return;
          }
          const executor = options?.browserControlExecutor;
          if (!executor) {
            void client.respond(request.id, { browsers: [] });
            return;
          }
          void executor
            .list(parsed.data)
            .then((browsers) => client.respond(request.id, { browsers }))
            .catch((error: unknown) => {
              void client.respondError(request.id, {
                code: -32603,
                message: error instanceof Error ? error.message : String(error),
              });
            });
          return;
        }

        // browser-use: agent's agent.browsers.* is reached here via interaction/browserExecute.
        // Pure RPC relay - forward to main (WebContentsView+CDP) and respondResult after execution, without emitSessionEvent,
        // Do not enter the pending map (different from the UI blocking semantics of permission). The default executor is backend_unavailable.
        if (request.method === pixcodeProtocolMethods.interactionBrowserExecute) {
          const parsed = pixcodeBrowserExecuteParamsSchema.safeParse(request.params);
          if (!parsed.success) {
            void client.respondError(request.id, {
              code: -32602,
              message: "Invalid interaction/browserExecute params",
              data: parsed.error.flatten(),
            });
            return;
          }
          const executor = options?.browserControlExecutor;
          if (!executor) {
            void client.respond(request.id, {
              ...(parsed.data.command.method === "openScope" && parsed.data.controlScopeId
                ? { scope: { id: parsed.data.controlScopeId, state: "rejected" } }
                : {}),
              ok: false,
              error: {
                code: "backend_unavailable",
                message: "browser control not available",
              },
              elapsedMs: 0,
            });
            return;
          }
          void executor
            .execute({
              requestId: parsed.data.requestId,
              controlScopeId: parsed.data.controlScopeId,
              ...(parsed.data.browserId ? { browserId: parsed.data.browserId } : {}),
              ...(parsed.data.browserGeneration !== undefined
                ? { browserGeneration: parsed.data.browserGeneration }
                : {}),
              sessionId: parsed.data.sessionId,
              ...(parsed.data.turnId ? { turnId: parsed.data.turnId } : {}),
              workspaceKey: parsed.data.workspaceKey ?? resolveWorkspaceKey(workspace),
              workspacePath: parsed.data.workspacePath ?? workspace.workspacePath,
              ...((parsed.data.workspaceIdentity ?? workspace.workspaceIdentity)
                ? {
                    workspaceIdentity: parsed.data.workspaceIdentity ?? workspace.workspaceIdentity,
                  }
                : {}),
              ...(parsed.data.remoteSessionId
                ? { remoteSessionId: parsed.data.remoteSessionId }
                : {}),
              clientMode: parsed.data.clientMode ?? "desktop-continuous",
              sessionContext: parsed.data.sessionContext ?? "live",
              command: parsed.data.command,
            })
            .then((result) => client.respond(request.id, result))
            .catch((error: unknown) => {
              void client.respond(request.id, {
                ok: false,
                error: {
                  code: "execution_error",
                  message: error instanceof Error ? error.message : String(error),
                },
                elapsedMs: 0,
              });
            });
          return;
        }

        if (request.method === pixcodeProtocolMethods.automationCreate) {
          const parsed = pixcodeAutomationCreateParamsSchema.safeParse(request.params);
          if (!parsed.success) {
            void client.respondError(request.id, {
              code: -32602,
              message: "Invalid automation create params",
              data: parsed.error.flatten(),
            });
            return;
          }
          void (async () => {
            try {
              const automation = await automationService.create({
                title: parsed.data.title ?? "",
                cronExpr: parsed.data.cronExpr,
                relativeDelayMinutes: parsed.data.relativeDelayMinutes,
                // The long interval carrier (intervalUnit+interval) on the session side is transparently transmitted to the service and normalized to the authoritative scheduleRule.
                intervalUnit: parsed.data.intervalUnit,
                interval: parsed.data.interval,
                prompt: parsed.data.prompt,
                modelSelection: parsed.data.modelSelection,
                mode: parsed.data.mode,
                targetTaskId: parsed.data.targetTaskId,
                botDeliveryTarget: parsed.data.botDeliveryTarget,
                workspacePath: workspace.workspacePath,
                workspaceIdentity: workspace.workspaceIdentity,
                recurring: parsed.data.recurring ?? true,
                maxRuns: parsed.data.maxRuns,
              });
              if (automation.targetTaskId) {
                const taskMeta = await automationTaskIndexRepo
                  .getTaskMeta({
                    workspacePath: automation.workspacePath,
                    workspaceIdentity: automation.workspaceIdentity,
                    taskId: automation.targetTaskId,
                  })
                  .catch(() => null);
                if (taskMeta) {
                  await automationTaskIndexRepo.updateTaskPresentation({
                    ...taskMeta,
                    presentation: {
                      // Automations created within a session reuse the current session; explicitly write tags for display in the V4 sidebar.
                      cronAutomationId: automation.automationId,
                    },
                  });
                }
              }
              await client.respond(request.id, {
                automation: toProtocolAutomation(automation),
              });
            } catch (error) {
              await client.respondError(request.id, {
                code: -32603,
                message: error instanceof Error ? error.message : String(error),
              });
            }
          })();
          return;
        }

        if (request.method === pixcodeProtocolMethods.offPeakCreate) {
          const parsed = pixcodeOffPeakCreateParamsSchema.safeParse(request.params);
          if (!parsed.success) {
            void client.respondError(request.id, {
              code: -32602,
              message: "Invalid off-peak create params",
              data: parsed.error.flatten(),
            });
            return;
          }
          void (async () => {
            try {
              const offPeakTaskService = options?.resolveOffPeakTaskService?.();
              if (!offPeakTaskService) {
                await client.respondError(request.id, {
                  code: -32601,
                  message: "Off-peak task service is unavailable on this host",
                });
                return;
              }
              const grayConfig = await options
                ?.resolveOffPeakClientConfig?.()
                .catch(() => undefined);
              // When grayscale is turned off after tool registration/configuration parsing fails, the derivation of "whitelist is empty" cannot be continued.
              // (Explicit model will falsely report model_not_allowed, omitting model will result in an empty model being dropped into the library); directly return to the stable classification.
              // A model view can contain two fields at the same time; ownership must be confirmed with an existing support snapshot, not guessed from the first Provider.
              const support =
                resolveOffPeakAllowedModels(grayConfig).length > 0
                  ? await offPeakTaskService.getCodingPlanSupport()
                  : undefined;
              const providerId = support?.supported
                ? OFF_PEAK_PROVIDER_IDS[support.providerFamily]
                : undefined;
              const allowedModels = providerId
                ? resolveOffPeakAllowedModels(grayConfig, providerId)
                : [];
              if (allowedModels.length === 0) {
                await client.respond(request.id, {
                  ok: false,
                  failureStage: "client_validation",
                  errorCategory: "client_validation",
                  errorCode: "offpeak_disabled",
                });
                return;
              }
              // Model whitelist pre-calibration: explicit input parameters are not in the whitelist and return to stable classification.
              // Reuse the client_validation category + dedicated errorCode without expanding the category enumeration.
              // Matching has the same semantics as thoughtLevel/UI (trim + case-insensitive), and the whitelist original writing method is written back after a hit.
              const model = resolveOffPeakCreateModel(allowedModels, parsed.data.model);
              if (model === null) {
                await client.respond(request.id, {
                  ok: false,
                  failureStage: "client_validation",
                  errorCategory: "client_validation",
                  errorCode: "model_not_allowed",
                });
                return;
              }
              const modelSelection =
                grayConfig && providerId
                  ? resolveOffPeakToolSelection(
                      grayConfig.modelSelectionView,
                      providerId,
                      model,
                      parsed.data.thoughtLevel,
                    )
                  : undefined;
              if (!modelSelection) {
                await client.respond(request.id, {
                  ok: false,
                  failureStage: "client_validation",
                  errorCategory: "client_validation",
                  errorCode: "model_not_allowed",
                });
                return;
              }
              const result = await offPeakTaskService.createTask({
                title: parsed.data.title,
                prompt: parsed.data.prompt,
                permissionMode: parsed.data.permissionMode ?? "yolo",
                modelSelection,
                // Create and bind the current session within the session, and resume execution of the session when dispatched.
                ...(parsed.data.boundSessionId
                  ? { boundSessionId: parsed.data.boundSessionId }
                  : {}),
                // The workspace is injected from the current session by host (symmetric automation/create) without entering protocol parameters.
                workspacePath: workspace.workspacePath,
                ...(workspace.workspaceIdentity
                  ? { workspaceIdentity: workspace.workspaceIdentity }
                  : {}),
              });
              if (!result.ok) {
                // Failure classification is passed through the protocol unchanged (without respondError) for the CLI handler to translate into a stable error.
                await client.respond(request.id, {
                  ok: false,
                  failureStage: result.failureStage,
                  errorCategory: result.errorCategory,
                  errorCode: result.errorCode,
                });
                return;
              }
              await client.respond(request.id, {
                ok: true,
                task: toProtocolOffPeakTaskSnapshot(result.task),
              });
            } catch (error) {
              await respondOffPeakInternalError(client, request, workspace, error);
            }
          })();
          return;
        }

        if (request.method === pixcodeProtocolMethods.offPeakList) {
          const parsed = pixcodeOffPeakListParamsSchema.safeParse(request.params ?? {});
          if (!parsed.success) {
            void client.respondError(request.id, {
              code: -32602,
              message: "Invalid off-peak list params",
              data: parsed.error.flatten(),
            });
            return;
          }
          void (async () => {
            try {
              const offPeakTaskService = options?.resolveOffPeakTaskService?.();
              if (!offPeakTaskService) {
                await client.respondError(request.id, {
                  code: -32601,
                  message: "Off-peak task service is unavailable on this host",
                });
                return;
              }
              const workspaceKey = resolveWorkspaceKey(workspace);
              const tasks = (await offPeakTaskService.list())
                .filter((task) => task.workspaceKey === workspaceKey)
                .sort((a, b) => b.createdAt - a.createdAt)
                .slice(0, 20);
              await client.respond(request.id, {
                tasks: tasks.map(toProtocolOffPeakTaskSnapshot),
              });
            } catch (error) {
              await respondOffPeakInternalError(client, request, workspace, error);
            }
          })();
          return;
        }

        if (request.method === pixcodeProtocolMethods.automationList) {
          const parsed = pixcodeAutomationListParamsSchema.safeParse(request.params ?? {});
          if (!parsed.success) {
            void client.respondError(request.id, {
              code: -32602,
              message: "Invalid automation list params",
              data: parsed.error.flatten(),
            });
            return;
          }
          void (async () => {
            try {
              const automations = await automationService.list(workspace);
              await client.respond(request.id, {
                automations: automations.map(toProtocolAutomation),
              });
            } catch (error) {
              await client.respondError(request.id, {
                code: -32603,
                message: error instanceof Error ? error.message : String(error),
              });
            }
          })();
          return;
        }

        if (request.method === pixcodeProtocolMethods.automationCheckTaskBinding) {
          const parsed = pixcodeAutomationCheckTaskBindingParamsSchema.safeParse(request.params);
          if (!parsed.success) {
            void client.respondError(request.id, {
              code: -32602,
              message: "Invalid automation task binding params",
              data: parsed.error.flatten(),
            });
            return;
          }
          void (async () => {
            try {
              const bound = await automationService.hasTaskBinding({
                workspacePath: workspace.workspacePath,
                workspaceIdentity: workspace.workspaceIdentity,
                targetTaskId: parsed.data.targetTaskId,
              });
              await client.respond(request.id, { bound });
            } catch (error) {
              await client.respondError(request.id, {
                code: -32603,
                message: error instanceof Error ? error.message : String(error),
              });
            }
          })();
          return;
        }

        if (request.method === pixcodeProtocolMethods.automationUpdate) {
          const parsed = pixcodeAutomationUpdateParamsSchema.safeParse(request.params);
          if (!parsed.success) {
            void client.respondError(request.id, {
              code: -32602,
              message: "Invalid automation update params",
              data: parsed.error.flatten(),
            });
            return;
          }
          void (async () => {
            try {
              const automation = await automationService.update(
                parsed.data.automationId,
                {
                  title: parsed.data.title,
                  cronExpr: parsed.data.cronExpr,
                  prompt: parsed.data.prompt,
                  recurring: parsed.data.recurring,
                  maxRuns: parsed.data.maxRuns,
                  // The long interval carrier (intervalUnit+interval) on the session side is transparently transmitted to the service and normalized to the authoritative scheduleRule.
                  intervalUnit: parsed.data.intervalUnit,
                  interval: parsed.data.interval,
                },
                workspace,
              );
              if (!automation) {
                throw new Error("Scheduled task not found in the current workspace.");
              }
              await client.respond(request.id, {
                automation: toProtocolAutomation(automation),
              });
            } catch (error) {
              await client.respondError(request.id, {
                code: -32603,
                message: error instanceof Error ? error.message : String(error),
              });
            }
          })();
          return;
        }

        if (request.method === pixcodeProtocolMethods.automationDelete) {
          const parsed = pixcodeAutomationDeleteParamsSchema.safeParse(request.params);
          if (!parsed.success) {
            void client.respondError(request.id, {
              code: -32602,
              message: "Invalid automation delete params",
              data: parsed.error.flatten(),
            });
            return;
          }
          void (async () => {
            try {
              const deleted = await automationService.delete(parsed.data.automationId, workspace);
              await client.respond(request.id, { deleted });
            } catch (error) {
              await client.respondError(request.id, {
                code: -32603,
                message: error instanceof Error ? error.message : String(error),
              });
            }
          })();
          return;
        }

        if (request.method === pixcodeProtocolMethods.automationPause) {
          const parsed = pixcodeAutomationPauseParamsSchema.safeParse(request.params);
          if (!parsed.success) {
            void client.respondError(request.id, {
              code: -32602,
              message: "Invalid automation pause params",
              data: parsed.error.flatten(),
            });
            return;
          }
          void (async () => {
            try {
              // The target of CronPauseSelf comes from the current automationId of the CLI loop; the Host only does the current workspace
              // The conditions within are paused, and non-existing/non-active tasks return paused=false instead of an error.
              const paused = await automationService.pause(parsed.data.automationId, workspace);
              await client.respond(request.id, { paused });
            } catch (error) {
              await client.respondError(request.id, {
                code: -32603,
                message: error instanceof Error ? error.message : String(error),
              });
            }
          })();
          return;
        }

        void client.respondError(request.id, {
          code: -32601,
          message: `Unsupported PixCode Protocol request: ${request.method}`,
        });
      }),
      client.onClose(() => {
        for (const key of clientWorkspaces.get(client)?.keys() ?? [])
          invalidateWorkspaceClient(key, client);
        clientWorkspaces.delete(client);
        clientSessions.delete(client);
      }),
    ];
    clientDisposables.set(client, disposables);
  }

  function rememberSessionTrace(
    target: PixCodeAgentSessionTarget,
    snapshot: PixCodeSessionStateSnapshot,
  ): TraceId | undefined {
    const traceId = snapshot.session.traceId as TraceId | undefined;
    if (traceId) {
      sessionTraceIdBySessionKey.set(sessionEventKey(target), traceId);
    }
    return traceId;
  }

  function getSessionTraceId(target: PixCodeAgentSessionTarget): TraceId | undefined {
    return sessionTraceIdBySessionKey.get(sessionEventKey(target));
  }

  function createProviderNotReadyError(params: {
    snapshot?: PixCodeAgentProviderReadinessSnapshot;
    workspace: PixCodeAgentWorkspaceTarget;
  }): Error & {
    code: typeof PIXCODE_AGENT_PROVIDER_NOT_READY_CODE;
    data: {
      providerCount: number;
      reason: typeof PIXCODE_AGENT_PROVIDER_NOT_READY_REASON;
      revision: string | null;
      workspaceKey: string;
      workspacePath: string;
    };
  } {
    const workspaceKey = resolveWorkspaceKey(params.workspace);
    const error = new Error(
      "No model provider or model is available. Sign in or configure an API key first.",
    ) as Error & {
      code: typeof PIXCODE_AGENT_PROVIDER_NOT_READY_CODE;
      data: {
        providerCount: number;
        reason: typeof PIXCODE_AGENT_PROVIDER_NOT_READY_REASON;
        revision: string | null;
        workspaceKey: string;
        workspacePath: string;
      };
    };
    error.code = PIXCODE_AGENT_PROVIDER_NOT_READY_CODE;
    error.data = {
      providerCount: params.snapshot?.providerCount ?? 0,
      reason: PIXCODE_AGENT_PROVIDER_NOT_READY_REASON,
      revision: params.snapshot?.revision ?? null,
      workspaceKey,
      workspacePath: params.workspace.workspacePath,
    };
    return error;
  }

  function isProviderNotReadyError(
    error: unknown,
  ): error is Error & { code: typeof PIXCODE_AGENT_PROVIDER_NOT_READY_CODE } {
    return (
      error instanceof Error &&
      (error as { code?: unknown }).code === PIXCODE_AGENT_PROVIDER_NOT_READY_CODE
    );
  }

  async function resolveStartupReadiness(): Promise<
    PixCodeAgentProviderReadinessSnapshot | undefined
  > {
    if (modelSelectionReadinessSource) {
      return createProviderReadinessSnapshotFromSelectionView(
        await modelSelectionReadinessSource.getView(),
      );
    }
    return undefined;
  }

  /**
   * stop/cancel RPC timeout or watchdog will recycle the client/process, but the process exits asynchronously,
   * When client.onClose has not yet been triggered, activeClientsByWorkspaceKey still points to the disposed client.
   * All paths that reuse active entries must first pass this check; when disposed, the stale entries are cleared and false is returned.
   * Let the caller restart the process (start-if-needed) or handle it as "no runtime" (existing-only).
   */
  function isReusableActiveClientEntry(
    params: PixCodeAgentWorkspaceTarget,
    active: ActiveWorkspaceClient | undefined,
  ): boolean {
    if (!active) {
      return false;
    }
    if (!active.client.isDisposed) {
      return true;
    }
    const workspaceKey = resolveWorkspaceKey(params);
    activeClientsByWorkspaceKey.delete(workspaceKey);
    logger.warn(
      undefined,
      "The reused PixCode Protocol client has been disposed and the stale entry has been cleared.",
      {
        workspaceKey,
        workspacePath: params.workspacePath,
      },
    );
    return false;
  }

  async function resolveSessionDirectories(
    target: PixCodeAgentSessionTarget,
    directorySessionId = target.sessionId,
  ): Promise<string[] | undefined> {
    return options?.resolveSessionDirectories?.({ ...target, sessionId: directorySessionId });
  }

  async function readSessionDirectories(
    client: PixCodeProtocolClient,
    params: PixCodeAgentSessionTarget,
  ): Promise<string[] | undefined> {
    let directorySessionId = params.sessionId;
    if (options?.resolveSessionDirectories) {
      // By design, child sessions are not entered into the main task index; directly checking child items will be rejected by the remote required item verification.
      // The old child index cannot prove the identity of the main task; only the Agent persists the parent chain, and then performs the original project verification.
      const visited = new Set<string>();
      while (true) {
        if (visited.has(directorySessionId)) throw new Error("project.session-lineage-invalid");
        visited.add(directorySessionId);
        const { sessions } = await client.request(
          pixcodeProtocolMethods.sessionList,
          { workspace: buildWorkspaceRef(params), sessionIds: [directorySessionId] },
          pixcodeSessionListResultSchema,
        );
        const session = sessions.find((entry) => entry.sessionId === directorySessionId);
        if (!session) {
          if (directorySessionId !== params.sessionId)
            throw new Error("project.session-lineage-invalid");
          break;
        }
        if (
          resolveWorkspaceKey(session.workspace) !== resolveWorkspaceKey(params) ||
          session.workspace.workspacePath !== params.workspacePath
        )
          throw new Error("project.session-lineage-invalid");
        if (session.directorySessionId) {
          directorySessionId = session.directorySessionId;
          break;
        }
        // The old CLI retains the original query contract when the directory source is not negotiated; the new version only trusts the CLI's persistent parent chain results.
        if (!isAuxiliarySessionKind(session.sessionKind)) break;
        if (!session.parentSessionId) throw new Error("project.session-lineage-invalid");
        directorySessionId = session.parentSessionId;
      }
    }
    return resolveSessionDirectories(params, directorySessionId);
  }

  async function getOrStartReadOnlyClient(
    params: PixCodeAgentWorkspaceTarget,
    existingClient?: PixCodeProtocolClient,
  ): Promise<ActiveWorkspaceClient> {
    const workspaceKey = resolveWorkspaceKey(params);
    const active = activeClientsByWorkspaceKey.get(workspaceKey);
    if (active && isReusableActiveClientEntry(params, active)) {
      active.workspace = params;
      await active.interactionPreferencesReady;
      return active;
    }

    const client = existingClient ?? (await processManager.getClient(params));
    wireClient(client, params, "chat");

    // processManager will launch single-flight concurrently by workspaceKey. During the await period, if another
    // The read/write path has registered the same client, and the existing entry must be reused, and the improved write capability cannot be reduced back to false.
    const concurrent = activeClientsByWorkspaceKey.get(workspaceKey);
    if (concurrent && isReusableActiveClientEntry(params, concurrent)) {
      concurrent.workspace = params;
      await concurrent.interactionPreferencesReady;
      return concurrent;
    }

    const entry: ActiveWorkspaceClient = {
      client,
      modelExecutionEnabled: false,
      workspace: params,
      dynamicWorkflowPolicyMode: "disabled",
    };
    activeClientsByWorkspaceKey.set(workspaceKey, entry);
    const interactionPreferencesReady = (async () => {
      let appliedSnapshot: PixCodeAgentAppRuntimePreferences | undefined;
      while (latestAppRuntimePreferences && latestAppRuntimePreferences !== appliedSnapshot) {
        const snapshot = latestAppRuntimePreferences;
        await enqueueInteractionPreferenceSync({
          client,
          preferences: { ...snapshot },
          workspace: params,
        });
        appliedSnapshot = snapshot;
      }
    })();
    // Off-Peak native support capabilities are workspace-level facts that are synchronized to the CLI before any session is allowed to work.
    // Let v4 cold recovery (without per-request flag channel) also get the tool surface. Old CLI method-not-found downgrade ignored.
    // The CLI default is false; the shared pool only contains local workspaces and supports the same conditions. No request is sent when the access control is closed (for cases where this is not implemented)
    // Method's old CLI/test fake client (zero bother).
    const offPeakToolPolicyReady = (async () => {
      if (!isOffPeakToolSupported(params)) return;
      try {
        await client.request(
          pixcodeProtocolMethods.workspaceUpdateOffPeakToolPolicy,
          { workspace: buildWorkspaceRef(params), enabled: true },
          pixcodeWorkspaceUpdateOffPeakToolPolicyResultSchema,
        );
      } catch (error) {
        // Policy synchronization is a best-effort capability distribution, and the failure direction is fail-closed (CLI does not register tools by default).
        // Timeouts/transient IPC errors must not block client readiness; -32601 is a graceful downgrade from the old CLI.
        if (!isProtocolMethodNotFoundError(error)) {
          logger.warn(
            undefined,
            "Off-Peak tool policy synchronization failed, CLI remains closed by default",
            {
              workspaceKey,
              errorMessage: error instanceof Error ? error.message : String(error),
            },
          );
        }
      }
    })();
    // Dynamic Workflow Grayscale Access Control: Same as Off-Peak
    // The workspace-level facts of the mode are synchronized to the CLI before any session work is allowed, and v4 cold recovery only has access to the tool surface.
    // The effective mode is to not send requests when it is closed (CLI is closed by default, zero interruption to the old CLI/test fake client); when the user changes the selection later
    // Resend via the same workspace serial chain (launch.md "The user's choice").
    const dynamicWorkflowPolicyReady = enqueueDynamicWorkflowPolicySync(entry);
    // Reuse startup barrier: callbacks and metadata only carry the directory source after both parties confirm their capabilities, and the old Host does not accept new fields.
    const directorySourceReady = (async () => {
      try {
        const capabilities = await client.request(
          pixcodeProtocolMethods.runtimeCapabilities,
          {
            hostCapabilities: {
              sessionDirectorySource: Boolean(options?.resolveSessionDirectories),
            },
          },
          pixcodeRuntimeCapabilitiesSchema,
        );
        // The worktree task is only enabled when the CLI declares the capability: the old CLI would silently discard cwd/targetCwd,
        // Create the session in the workspace directory (docs/git/worktree.md §9.3), so the Host cannot be sent blindly.
        if (capabilities.worktreeCwd === true) worktreeCwdClients.add(client);
        // Extension sources are sent only to CLIs that declare the capability: the old CLI rejects sendText entirely and
        // Silently stripping the source, the message will be treated as if the user entered it themselves.
        if (capabilities.extensionInputSource === true) extensionInputSourceClients.add(client);
        // The old CLI would silently strip the comment/agent on the reference: the user saw the annotation but the model did not, and the entry was only open to the declarant.
        if (capabilities.conversationQuoteComment === true) {
          conversationQuoteCommentClients.add(client);
        }
        if (capabilities.sessionWorkspaceRouting) {
          await client.request(
            pixcodeProtocolMethods.runtimeCapabilities,
            { hostCapabilities: { sessionWorkspaceRouting: true } },
            pixcodeRuntimeCapabilitiesSchema,
          );
        } else if (processManager.isSharedRuntime(params)) {
          throw new Error("This Agent version does not support shared task workspace routing");
        }
      } catch (error) {
        if (processManager.isSharedRuntime(params) || !isProtocolMethodNotFoundError(error))
          throw error;
      }
    })();
    entry.interactionPreferencesReady = Promise.all([
      // The shared CLI's process cwd does not represent the task directory; each logical workspace must first prepare its own configuration snapshot.
      options?.prepareRuntimeWorkspace?.(params),
      directorySourceReady,
      interactionPreferencesReady,
      offPeakToolPolicyReady,
      dynamicWorkflowPolicyReady,
    ]).then(() => undefined);
    try {
      // New or restarted runtime flushes cache before allowing any session to work; new switch during synchronization
      // Because the entry has been registered, it will enter the same workspace serial queue and the submission order will not be lost.
      await entry.interactionPreferencesReady;
    } catch (error) {
      if (activeClientsByWorkspaceKey.get(workspaceKey) === entry) {
        activeClientsByWorkspaceKey.delete(workspaceKey);
      }
      throw error;
    } finally {
      delete entry.interactionPreferencesReady;
    }
    logger.info(undefined, "Start PixCode agent for read-only session control plane", {
      workspaceKey,
      workspacePath: params.workspacePath,
    });
    return entry;
  }

  async function getClient(params: PixCodeAgentWorkspaceTarget) {
    const client = await getExecutionClient(params);
    rememberClientTarget(client, params);
    return client;
  }

  async function getExecutionClient(params: PixCodeAgentWorkspaceTarget) {
    const workspaceKey = resolveWorkspaceKey(params);
    const active = activeClientsByWorkspaceKey.get(workspaceKey);
    if (active?.modelExecutionEnabled && isReusableActiveClientEntry(params, active)) {
      active.workspace = params;
      return active.client;
    }

    const waiting: WaitingWorkspaceStartup = waitingWorkspaceStartups.get(workspaceKey) ?? {
      cancelled: false,
      workspace: params,
    };
    waiting.workspace = params;
    waitingWorkspaceStartups.set(workspaceKey, waiting);

    // Bug root cause: concurrent calls to each await readiness, the one that succeeds first will delete the wait record, and the call is late.
    // Therefore, success is misjudged as the workspace has been released. The entire startup Promise is shared, cancellation is still controlled by the waiting identity.
    const starting = (waiting.starting ??= startModelExecutionClient(params, waiting));
    try {
      return await starting;
    } finally {
      if (waiting.starting === starting) delete waiting.starting;
    }
  }

  async function startModelExecutionClient(
    params: PixCodeAgentWorkspaceTarget,
    waiting: WaitingWorkspaceStartup,
  ): Promise<PixCodeProtocolClient> {
    const workspaceKey = resolveWorkspaceKey(params);
    const active = activeClientsByWorkspaceKey.get(workspaceKey);

    const readinessSnapshot = await resolveStartupReadiness();
    // Readiness reading may be interleaved with workspace release; after release deletes waiting identity,
    // Old continuations cannot create new processes. If you reopen the same path in the future, you will get a new identity without causing any harm to each other.
    if (waiting.cancelled || waitingWorkspaceStartups.get(workspaceKey) !== waiting) {
      throw createRuntimeUnavailableError(params);
    }
    const readiness = readinessSnapshot?.readiness;
    if (!readinessSnapshot || !readiness?.ready) {
      const revision = readinessSnapshot?.revision ?? "missing";
      if (waiting.lastLoggedRevision !== revision) {
        waiting.lastLoggedRevision = revision;
        logger.info(
          undefined,
          active
            ? "provider/model is not ready yet, PixCode agent remains read-only"
            : "provider/model is not ready yet, PixCode agent remains not started",
          {
            providerCount: readinessSnapshot?.providerCount ?? 0,
            revision: readinessSnapshot?.revision ?? null,
            workspaceKey,
            workspacePath: params.workspacePath,
          },
        );
      }
      throw createProviderNotReadyError({ snapshot: readinessSnapshot, workspace: params });
    }

    const entry = await getOrStartReadOnlyClient(params);
    if (waiting.cancelled) {
      throw createRuntimeUnavailableError(params);
    }
    entry.modelExecutionEnabled = true;
    processManager.markReady(params, entry.client);
    entry.workspace = params;
    waitingWorkspaceStartups.delete(workspaceKey);
    logger.info(undefined, "provider/model is ready to allow PixCode agent model execution", {
      modelId: readiness.modelId,
      providerId: readiness.providerId,
      revision: readinessSnapshot.revision,
      workspaceKey,
      workspacePath: params.workspacePath,
    });
    return entry.client;
  }

  /**
   * The rowsRange of read-only hot sessions: only reuses the running workspace CLI (existing-only), and the execution end also needs to know the residency;
   * If any unsatisfied condition is met, proto.sessionNotResident will be reported, the caller (mobile preloading) will skip it, and the process will never be started for preloading.
   */
  async function getResidentRowsClient(params: PixCodeAgentConversationRowsRangeParams) {
    let client: PixCodeProtocolClient;
    try {
      client = await getReadOnlyClient(params, "existing-only");
    } catch {
      throw sessionNotResidentError(params.sessionId);
    }
    if (!(await supportsResidentRowsRange(client))) throw sessionNotResidentError(params.sessionId);
    return client;
  }

  async function getReadOnlyClient(
    params: PixCodeAgentWorkspaceTarget,
    runtimePolicy: "start-if-needed" | "existing-only" = "start-if-needed",
  ) {
    const client = await getReadOnlyRuntimeClient(params, runtimePolicy);
    rememberClientTarget(client, params);
    return client;
  }

  async function getReadOnlyRuntimeClient(
    params: PixCodeAgentWorkspaceTarget,
    runtimePolicy: "start-if-needed" | "existing-only" = "start-if-needed",
  ) {
    if (runtimePolicy === "existing-only") {
      const workspaceKey = resolveWorkspaceKey(params);
      const active = activeClientsByWorkspaceKey.get(workspaceKey);
      // The observer path must also reject the disposed stale entry; after cleaning, it will be processed as "no runtime".
      // Never spin up a new process for observers (preserving existing-only semantics).
      if (active && isReusableActiveClientEntry(params, active)) {
        active.workspace = params;
        return active.client;
      }
      // The runtime available may arrive before the await continuation of the original startup call. It is allowed here
      // A client registered by the process manager is promoted to a service active entry, but a new process is never created.
      const existingClient = processManager.getExistingClient(params);
      if (!existingClient) {
        throw createRuntimeUnavailableError(params);
      }
      // The shared process available event may trigger subscription first; reusing the same preparation barrier cannot register an uninitialized workspace.
      return (await getOrStartReadOnlyClient(params, existingClient)).client;
    }
    return (await getOrStartReadOnlyClient(params)).client;
  }

  async function getPluginManagementClient(): Promise<PixCodeProtocolClient> {
    const workspace = { workspacePath: ensurePluginManagementWorkspacePath() };
    const client = await pluginProcessManager.getClient(workspace);
    wireClient(client, workspace, "plugin");
    return client;
  }

  // Vector runtime selection for global workflows:
  // When the caller only provides `{ scope: "global" }` without workspace, any active **local** runtime will be reused first.
  // (existing-only semantics: only look at activeClientsByWorkspaceKey, never start a new process for this), otherwise fall back to
  // Management surface workspace - follow the getPluginManagementClient precedent and use a dedicated pluginProcessManager to pull a control surface
  // runtime. Reasons to choose it instead of getOrStartReadOnlyClient: workflows/* are sessionless and do not rely on provider/model
  // A ready workspace level method, the management plane process is prepared for this kind of control plane capability that "does not host the real project", and will not be affected by the
  // The real workspace life cycle is recycled by watchdog; getOrStartReadOnlyClient will instead synthesize this into workspace
  // Stuff activeClientsByWorkspaceKey and run interaction preference synchronization again, polluting the session client map. Both paths are on this machine,
  // homedir() is the user's home directory, and the global root `~/.pixcode/workflows/` therefore resolves to the real directory.
  // The home of the remote runtime (SSH/WSL identity or with remoteSessionId) is not the local machine and should never be selected as the carrier.
  function isLocalActiveWorkspaceClient(workspace: PixCodeAgentWorkspaceTarget): boolean {
    return (
      !workspace.remoteSessionId &&
      !(workspace.workspaceIdentity && isRemoteWorkspaceIdentity(workspace.workspaceIdentity))
    );
  }

  /** Archive permanently deleted CLI carrier: Priority will be given to the existing runtime on the local machine, if not, the management plane process will be used; only the existing connection will be used on the remote end. */
  async function sessionDeletionClient(
    workspace: PixCodeAgentWorkspaceTarget,
  ): Promise<PixCodeProtocolClient> {
    return isLocalActiveWorkspaceClient(workspace)
      ? await getReadOnlyClient(workspace, "existing-only").catch(() => getPluginManagementClient())
      : await getReadOnlyClient(workspace, "existing-only");
  }

  async function resolveGlobalSavedWorkflowCarrier(): Promise<{
    client: PixCodeProtocolClient;
    workspace: PixCodeWorkspaceRef;
  }> {
    for (const active of activeClientsByWorkspaceKey.values()) {
      if (!isLocalActiveWorkspaceClient(active.workspace)) {
        continue;
      }
      // The cleanup semantics of disposed / stale entries are consistent with getReadOnlyClient(existing-only):
      // isReusableActiveClientEntry will clear the recycled entry, and then we will skip it and continue looking.
      if (!isReusableActiveClientEntry(active.workspace, active)) {
        continue;
      }
      return { client: active.client, workspace: buildWorkspaceRef(active.workspace) };
    }
    const managementWorkspace = { workspacePath: ensurePluginManagementWorkspacePath() };
    const client = await getPluginManagementClient();
    return { client, workspace: buildWorkspaceRef(managementWorkspace) };
  }

  // The carriers of the five workflows/* methods: direct access with workspace (project file, or action explicitly stated scope in the GUI project group),
  // Only given `scope:"global"` when passed to services optional native carrier.
  async function resolveSavedWorkflowCarrier(
    params: PixCodeAgentSavedWorkflowTarget,
  ): Promise<{ client: PixCodeProtocolClient; workspace: PixCodeWorkspaceRef }> {
    if (savedWorkflowTargetHasWorkspace(params)) {
      return { client: await getReadOnlyClient(params), workspace: buildWorkspaceRef(params) };
    }
    return resolveGlobalSavedWorkflowCarrier();
  }

  // mcp/list exclusive: isolate the process from the plug-in management command, see the instructions at mcpStatusProcessManager.
  async function getMcpStatusClient(): Promise<PixCodeProtocolClient> {
    const workspace = { workspacePath: ensurePluginManagementWorkspacePath() };
    const client = await mcpStatusProcessManager.getClient(workspace);
    wireClient(client, workspace, "mcp-status");
    return client;
  }

  function disposeLocalState(): void {
    accountProviderConfigUnsubscribe?.();
    accountProviderConfigUnsubscribe = undefined;
    modelSelectionSubscription?.dispose();
    modelSelectionSubscription = undefined;
    memoryDiagnostics.dispose();
    for (const emitter of sessionEmitters.values()) {
      emitter.dispose();
    }
    sessionEmitters.clear();
    for (const emitter of providerRuntimeHeadersWorkspaceEmitters.values()) {
      emitter.dispose();
    }
    providerRuntimeHeadersWorkspaceEmitters.clear();
    for (const emitter of providerRuntimeHeadersCancelledEmitters.values()) emitter.dispose();
    providerRuntimeHeadersCancelledEmitters.clear();
    sessionRuntimePreferencesRequestEmitter.dispose();
    processResourceSampleEmitter.dispose();
    mcpTelemetryEmitter.dispose();
    toolExecResourceEmitter.dispose();
    mcpResourceSamplesEmitter.dispose();
    pluginStartupDegradedEmitter.dispose();
    for (const emitter of pluginOperationProgressEmitters.values()) {
      emitter.dispose();
    }
    pluginOperationProgressEmitters.clear();
    for (const emitter of conversationFrameEmitters.values()) {
      emitter.dispose();
    }
    conversationFrameEmitters.clear();
    sessionLifecycleEmitter.dispose();
    for (const emitter of conversationTelemetryFactEmitters.values()) {
      emitter.dispose();
    }
    conversationTelemetryFactEmitters.clear();
    contextComposition.dispose();
    for (const collector of remoteConversationTelemetry.values()) collector.dispose();
    remoteConversationTelemetry.clear();
    remoteConversationTelemetryEmitter.dispose();
    for (const emitter of offPeakLifecycleEmitters.values()) emitter.dispose();
    offPeakLifecycleEmitters.clear();
    localTtftFactsEmitter.dispose();
    cuaPermissionObservationEmitter.dispose();
    pluginUiToolResultEmitter.dispose();
    for (const emitter of workspaceConfigFrameEmitters.values()) {
      emitter.dispose();
    }
    workspaceConfigFrameEmitters.clear();
    for (const emitter of sessionsIndexFrameEmitters.values()) {
      emitter.dispose();
    }
    sessionsIndexFrameEmitters.clear();
    sessionEventSequenceStates.clear();
    pendingPermissions.clear();
    pendingUserInputs.clear();
    pendingProviderRuntimeHeaders.clear();
    for (const pending of pendingSessionRuntimePreferences.values()) {
      clearTimeout(pending.timeout);
    }
    pendingSessionRuntimePreferences.clear();
    activeClientsByWorkspaceKey.clear();
    cancelAllWaitingWorkspaceStartups();
    cuaOperationTurnTracker?.clearAll();
    clearV4SubscriptionRoutes();
    v4RouteRuntimeRestartDisposable.dispose();
    runtimeLifecycleDisposable.dispose();
  }

  // 3.12.2: Remote grayscale reads cannot be put into client ready and create commands: serial retries will block normal chats on failure.
  // Registration only determines local support capabilities; grayscale, package and model access are still verified by the offPeak/create handler before taking an account.
  function isOffPeakToolSupported(params: {
    workspaceIdentity?: string;
    remoteSessionId?: string;
  }): boolean {
    if (!options?.resolveOffPeakClientConfig || !options.resolveOffPeakTaskService) return false;
    if (params.remoteSessionId) return false;
    return !params.workspaceIdentity || !isRemoteWorkspaceIdentity(params.workspaceIdentity);
  }

  /**
   * Server "provide" (docs/dynamic-workflow/launch.md "Gray release"): Host reads it once and fixes it in this process.
   * Three reasons:
   *   1. The judgment falls on the client ready path, and you cannot wait for the remote end every time you establish a session - 3.12.2 has already returned once because of this;
   *   2. Read failure on-demand loading (DYNAMIC_WORKFLOW_MODE_ON_FETCH_FAILURE = onDemand) is latched and will not be retried,
   *      Avoid incurring a request timeout for each create when offline; the cost is that the Host started offline will be onDemand until restarted;
   *   3. The server-side grayscale flip is designed to take effect in the next Host process (there is also a 1h snapshot and forceRefresh on the provider side).
   * Different from Off-Peak: remote workspace is also available, so workspaceIdentity / remoteSessionId is not looked at here.
   */
  function resolveDynamicWorkflowOffer(): Promise<DynamicWorkflowClientConfig | undefined> {
    const resolve = options?.resolveDynamicWorkflowClientConfig;
    if (!resolve) return Promise.resolve(undefined);
    dynamicWorkflowOffer ??= (async () => {
      try {
        return await resolve();
      } catch (error) {
        // The read error cannot indicate the server's intention, and the same ruling as the provider's request failure: on-demand loading and provision.
        // In the past, if it returned to undefined and then returned to disabled in the gate, the Host started offline would turn off the workflow entrance and tools;
        // AlwaysOn is not used because it requires ten workflow tools to be registered in the first round of each new session, which takes up too much context.
        logger.warn(
          undefined,
          "Dynamic workflow grayscale reading fails, on-demand loading processing",
          {
            errorMessage: error instanceof Error ? error.message : String(error),
          },
        );
        return createDynamicWorkflowClientConfig(DYNAMIC_WORKFLOW_MODE_ON_FETCH_FAILURE, "default");
      }
    })();
    return dynamicWorkflowOffer;
  }

  /** User choice (launch.md "The user's choice"): The local setting authority is read every time; otherwise, the value pushed by desktop is used. */
  async function resolveDynamicWorkflowUserMode(): Promise<DynamicWorkflowMode | undefined> {
    const read = options?.resolveDynamicWorkflowUserMode;
    if (!read) return pushedDynamicWorkflowUserMode;
    try {
      return normalizeDynamicWorkflowMode(await read());
    } catch (error) {
      // Failure to set the read cannot turn off the function, nor can it block the establishment of a session: press "Follow the server" to handle it.
      logger.warn(
        undefined,
        "Dynamic workflow user selection failed to read, please follow the server processing",
        {
          errorMessage: error instanceof Error ? error.message : String(error),
        },
      );
      return undefined;
    }
  }

  /**
   * Validity mode = latched "offer" + user selection at the moment. Policy synchronization is called from the same source as the three creation paths, so it will not appear.
   * "Policy says on, create says off" gap; if you choose not to latch it, you will get the new value immediately the next time you create a session after changing the settings.
   * `onDemand` is sent to the CLI unchanged: it decides whether the ten tools are registered on the first request or wait for the first `/workflow`.
   *
   * The user's choice takes effect forever (launch.md "The user's choice"): Provides that when reading fails, press onDemand (see
   * resolveDynamicWorkflowOffer), when the resolver is not given a value, it is disabled by default, and then the user selection is applied.
   * Hosts that are not equipped with a resolver do not accept this function, and the selection does not take effect.
   */
  async function resolveDynamicWorkflowGate(): Promise<DynamicWorkflowMode> {
    if (!options?.resolveDynamicWorkflowClientConfig) return "disabled";
    const offer =
      (await resolveDynamicWorkflowOffer()) ??
      createDynamicWorkflowClientConfig(DEFAULT_DYNAMIC_WORKFLOW_MODE, "default");
    return applyDynamicWorkflowUserMode(offer, await resolveDynamicWorkflowUserMode()).mode;
  }

  /**
   * Synchronize the effective mode to a workspace's CLI (launch.md "The user's choice"). Same CLI serial:
   * The effective mode is read only when each step is executed. The steps that are added later will definitely read the updated selection, and the slow request will not land after the new conclusion.
   * If it is the same as the policy already held by CLI, it will not be sent; when it is closed, it will send enabled:false, so that the slash directory of the online CLI will remove the workflow.
   */
  function enqueueDynamicWorkflowPolicySync(entry: ActiveWorkspaceClient): Promise<void> {
    const workspaceKey = resolveWorkspaceKey(entry.workspace);
    const previous = dynamicWorkflowPolicySyncByClient.get(entry.client) ?? Promise.resolve();
    const current = previous.then(async () => {
      const mode = await resolveDynamicWorkflowGate();
      if (mode === entry.dynamicWorkflowPolicyMode) return;
      const enabled = isDynamicWorkflowModeEnabled(mode);
      try {
        await entry.client.request(
          pixcodeProtocolMethods.workspaceUpdateDynamicWorkflowPolicy,
          // mode goes with Boolean (launch.md "On demand: activation"); strict of the old CLI that only recognizes Boolean
          // The schema will reject the mode. Take the warn branch below to keep it off by default - the same as other non-32601 errors.
          { workspace: buildWorkspaceRef(entry.workspace), enabled, ...(enabled ? { mode } : {}) },
          pixcodeWorkspaceUpdateDynamicWorkflowPolicyResultSchema,
        );
        entry.dynamicWorkflowPolicyMode = mode;
      } catch (error) {
        // The same criterion as Off-Peak: -32601 is a normal downgrade of the old CLI (its z.object will also lose the session flag,
        // The overall return is disabled); other errors are only recorded as warn, and the client is not blocked from being ready.
        if (!isProtocolMethodNotFoundError(error)) {
          logger.warn(
            undefined,
            "Dynamic workflow policy synchronization failed, CLI maintains the original policy",
            {
              workspaceKey,
              errorMessage: error instanceof Error ? error.message : String(error),
            },
          );
        }
      }
    });
    dynamicWorkflowPolicySyncByClient.set(entry.client, current);
    return current;
  }

  /** Shared by three creation paths: Boolean + mode delivery pair (both are absent when closed). */
  async function resolveDynamicWorkflowSessionFlags(): Promise<{
    dynamicWorkflowEnabled: boolean;
    dynamicWorkflowMode?: DynamicWorkflowMode;
  }> {
    const mode = await resolveDynamicWorkflowGate();
    return isDynamicWorkflowModeEnabled(mode)
      ? { dynamicWorkflowEnabled: true, dynamicWorkflowMode: mode }
      : { dynamicWorkflowEnabled: false };
  }

  async function buildConversationCommandEnvelope(
    params: PixCodeAgentConversationCommandParams,
  ): Promise<CommandEnvelope> {
    const envelope = params.envelope;
    // cwd/worktreeCreation/targetCwd only allows Host's worktree service settings (docs/git/worktree.md §5.1):
    // The JSON sent by the rendering process and the mobile phone via RPC cannot carry Symbol keys, so it cannot be forged.
    if (!isHostWorktreeCommand(params)) assertNoHostOnlyWorktreeFields(envelope);
    if (envelope.type === "createSession") {
      const { dynamicWorkflowEnabled, dynamicWorkflowMode } =
        await resolveDynamicWorkflowSessionFlags();
      const payload = commandPayloadSchemas.createSession.parse(envelope.payload);
      if (params.projectId !== undefined && !options?.prepareSessionCreation)
        throw new Error("project.creation-unavailable");
      // Old requests lack IDs and must be atomically allocated and remembered by the hosting Host; CLI deduplication occurs after reservation.
      const prepared = await options?.prepareSessionCreation?.({
        ...params,
        sessionId: payload.sessionId,
        projectId: params.projectId ?? null,
        creationCommand: { clientId: envelope.clientId, commandId: envelope.commandId },
        additionalDirectories: payload.additionalDirectories,
      });
      const sessionId = prepared?.sessionId ?? payload.sessionId;
      const additionalDirectories =
        prepared?.additionalDirectories ?? payload.additionalDirectories;
      const offPeakToolEnabled = isOffPeakToolSupported(params);
      return {
        ...envelope,
        payload: {
          ...payload,
          ...(dynamicWorkflowEnabled ? { dynamicWorkflowEnabled: true, dynamicWorkflowMode } : {}),
          ...(sessionId ? { sessionId } : {}),
          ...(additionalDirectories !== undefined ? { additionalDirectories } : {}),
          ...(offPeakToolEnabled ? { offPeakToolEnabled: true } : {}),
        },
      };
    }
    if (envelope.type !== "sendText") return envelope;

    const payload = commandPayloadSchemas.sendText.parse(envelope.payload);
    // After reading the persistent cronAutomationId, the entire binding session cannot be permanently regarded as automation
    // Execution context. The user's subsequent active input will therefore be lost in CronUpdate/CronDelete. Only the Host scheduler is recognized here.
    // The identity explicitly injected by this round of payload; runId/inputId are tracking fields, and the CLI must not use them to restore the authorized identity.
    if (payload.automationId) {
      // The automation dispatch of desktop continuous does not necessarily go through the task adapter; the current round is merged at the protocol envelope
      // denylist, and does not overwrite the caller's existing policies.
      return {
        ...envelope,
        payload: {
          ...payload,
          toolDisallowlist: mergeAutomationMutationToolDenylist(payload.toolDisallowlist ?? []),
        },
      };
    }
    if (payload.offPeakTaskId) {
      // Dispatch rounds of the same type in idle time - only deny OffPeakCreate (OffPeakList read-only reserved).
      return {
        ...envelope,
        payload: {
          ...payload,
          toolDisallowlist: mergeOffPeakMutationToolDenylist(payload.toolDisallowlist ?? []),
        },
      };
    }
    return envelope;
  }

  const service: IPixCodeAgentService & { disposeAllAndWait(): Promise<void> } = {
    async prepareStorage(params) {
      const client = await processManager.getClient(params);
      wireClient(client, params, "chat");
      await client.storageStartup.wait();
    },
    async getStorageStartupState(params) {
      return processManager.getStorageStartupState(params);
    },
    onDynamicStorageStartupState(params) {
      const workspaceKey = resolveWorkspaceKey(params);
      return (listener) =>
        processManager.onStorageStartupChanged((event) => {
          if (event.workspaceKey === workspaceKey) listener(event.snapshot);
        });
    },
    hasActiveCuaOperationTurn(): boolean {
      return cuaOperationTurnTracker?.hasActiveTurn() ?? false;
    },
    async initialize(params: PixCodeAgentWorkspaceTarget): Promise<PixCodeAgentInitializeResult> {
      const workspaceKey = resolveWorkspaceKey(params);
      const startedAt = Date.now();
      logger.info(undefined, "Start initializing PixCode agent", {
        workspaceKey,
        workspacePath: params.workspacePath,
      });
      try {
        const client = await getClient(params);
        logger.info(undefined, "PixCode agent initialization completed", {
          durationMs: Date.now() - startedAt,
          transportKind: client.transportKind === "websocket" ? "websocket" : "stdio",
          workspaceKey,
          workspacePath: params.workspacePath,
        });
        return {
          available: true,
          workspaceKey,
          protocolName: PIXCODE_PROTOCOL_NAME,
          protocolVersion: PIXCODE_PROTOCOL_VERSION,
          transportKind: client.transportKind === "websocket" ? "websocket" : "stdio",
        };
      } catch (error) {
        const providerNotReady = isProviderNotReadyError(error);
        logger[providerNotReady ? "info" : "warn"](
          undefined,
          providerNotReady
            ? "PixCode agent waits for provider/model to be ready"
            : "PixCode agent initialization failed",
          {
            durationMs: Date.now() - startedAt,
            message: error instanceof Error ? error.message : String(error),
            workspaceKey,
            workspacePath: params.workspacePath,
          },
        );
        // initialize now assumes the responsibility of host startup warm-up, but the first screen cannot crash directly due to the lack of agent.
        // Leave the available=false result to let the UI/caller follow the existing recoverable error path.
        return {
          available: false,
          workspaceKey,
          protocolName: PIXCODE_PROTOCOL_NAME,
          protocolVersion: PIXCODE_PROTOCOL_VERSION,
          reason: error instanceof Error ? error.message : String(error),
          ...(providerNotReady ? { reasonCode: PIXCODE_AGENT_PROVIDER_NOT_READY_REASON } : {}),
        };
      }
    },

    async syncDynamicWorkflowUserMode(params: { mode?: DynamicWorkflowMode }): Promise<void> {
      // launch.md "The user's choice": When the machine has setting authority, the value passed in is just a change signal, and the setting file shall prevail;
      // desktop-attached remote Host has no native settings, the pushed value is the choice.
      pushedDynamicWorkflowUserMode = normalizeDynamicWorkflowMode(params.mode);
      options?.forwardDynamicWorkflowUserMode?.(await resolveDynamicWorkflowUserMode());
      // Reason for fix: This originally awaited policy responses for each online CLI. CLI is busy (e.g. readPresentation in transit)
      // Or when it is still starting, the call does not return for a long time, and the renderer's availability snapshot remains in the old mode - after the user selects "Close"
      // The Automation page still displays the Workflow tab (DWG-23). Snapshots are only provided by the Host's server and calculated by user selection, and CLI
      // It has nothing to do with it, so I choose to write it down and return; the CLI will still go through the respective serial chain when retransmitting, without waiting for it.
      for (const entry of activeClientsByWorkspaceKey.values()) {
        enqueueDynamicWorkflowPolicySync(entry).catch((error: unknown) => {
          logger.warn(undefined, "Dynamic workflow policy resend failed", {
            workspaceKey: resolveWorkspaceKey(entry.workspace),
            errorMessage: error instanceof Error ? error.message : String(error),
          });
        });
      }
    },

    async syncAppRuntimePreferences(preferences: PixCodeAgentAppRuntimePreferences): Promise<void> {
      const normalizedPreferences: PixCodeAgentAppRuntimePreferences = {
        ...preferences,
        modelIoFullRetentionEnabled: preferences.modelIoFullRetentionEnabled === true,
        pluginAutoRecommendationEnabled: preferences.pluginAutoRecommendationEnabled === true,
      };
      latestAppRuntimePreferences = normalizedPreferences;
      const activeClients = [...activeClientsByWorkspaceKey.values()];
      await Promise.all(
        activeClients.map((entry) =>
          enqueueInteractionPreferenceSync({
            client: entry.client,
            preferences: { ...normalizedPreferences },
            workspace: entry.workspace,
          }),
        ),
      );
    },

    async getWorkspaceRuntimeIdentity(params: PixCodeAgentWorkspaceTarget) {
      // Querying runtime identity can only observe existing processes and cannot turn dormant workspace into active processes.
      await getReadOnlyClient(params, "existing-only");
      return await processManager.getRuntimeIdentity(params);
    },

    async createSession(params: PixCodeAgentCreateSessionParams) {
      if (options?.prepareSessionCreation) {
        const prepared = await options.prepareSessionCreation({
          ...params,
          projectId: params.projectId ?? null,
        });
        params = {
          ...params,
          sessionId: prepared.sessionId,
          additionalDirectories: params.additionalDirectories ?? prepared.additionalDirectories,
        };
      } else if (params.projectId !== undefined) {
        throw new Error("project.creation-unavailable");
      }
      const startedAt = Date.now();
      const client = await getClient(params);
      await ensureAccountProviderConfigSynced({
        client,
        reason: "session_create",
        workspace: params,
        refreshRegistry: true,
      });
      const sessionTraceId = params.sessionTraceId;
      logger.info(sessionTraceId, "Start requesting PixCode Protocol session/create", {
        hasInitialModel: params.model !== undefined,
        hasInitialThoughtLevel: params.thoughtLevel !== undefined,
        initialModel: formatModelSelectionForLog(params.model),
        mcpServerCount: getMcpServerCount(params),
        mcpServerNames: getMcpServerNames(params),
        persistence: params.persistence,
        workspaceKey: resolveWorkspaceKey(params),
        workspacePath: params.workspacePath,
      });
      const offPeakToolEnabled = isOffPeakToolSupported(params);
      // Grayscale has been determined when the client is ready. Here is the await again of the resolved promise in the process (without hitting the remote end).
      const dynamicWorkflowFlags = await resolveDynamicWorkflowSessionFlags();
      try {
        const snapshot = await client.request(
          pixcodeProtocolMethods.sessionCreate,
          buildSessionCreateParams({ ...params, offPeakToolEnabled, ...dynamicWorkflowFlags }),
          pixcodeSessionStateSnapshotSchema,
          sessionTraceId ? { trace: { traceId: sessionTraceId } } : undefined,
        );
        rememberSessionTrace({ ...params, sessionId: snapshot.session.sessionId }, snapshot);
        logger.info(sessionTraceId, "PixCode Protocol session/create completed", {
          durationMs: Date.now() - startedAt,
          messageCount: snapshot.messages.length,
          modelCurrent: formatModelSelectionForLog(snapshot.settings.model.current),
          mcpServerCount: getMcpServerCount(params),
          persistence: params.persistence,
          sessionId: snapshot.session.sessionId,
          snapshotTraceId: snapshot.session.traceId ?? null,
          workspaceKey: resolveWorkspaceKey(params),
          workspacePath: params.workspacePath,
        });
        return snapshot;
      } catch (error) {
        const compatFields = getSessionCreateCompatFields(error);
        if (compatFields.length === 0) {
          logger.warn(sessionTraceId, "PixCode Protocol session/create failed", {
            durationMs: Date.now() - startedAt,
            message: error instanceof Error ? error.message : String(error),
            persistence: params.persistence,
            workspaceKey: resolveWorkspaceKey(params),
            workspacePath: params.workspacePath,
          });
          throw error;
        }
        logger.warn(
          sessionTraceId,
          "PixCode Protocol session/create hits new and old protocol compatibility retry",
          {
            compatFields,
            durationMs: Date.now() - startedAt,
            workspaceKey: resolveWorkspaceKey(params),
            workspacePath: params.workspacePath,
          },
        );
        // host/UI may have sent a new version of session/create optional fields, but local packaging,
        // Remote deployments or old app-servers that are still alive are still using the old strict schema. only known
        // Optional field downgrade and retry to avoid thoughtLevel/persistence version differences blocking initial creation.
        const snapshot = await client.request(
          pixcodeProtocolMethods.sessionCreate,
          buildSessionCreateParams(
            { ...params, offPeakToolEnabled, ...dynamicWorkflowFlags },
            new Set(compatFields),
          ),
          pixcodeSessionStateSnapshotSchema,
          sessionTraceId ? { trace: { traceId: sessionTraceId } } : undefined,
        );
        rememberSessionTrace({ ...params, sessionId: snapshot.session.sessionId }, snapshot);
        if (!compatFields.includes("thoughtLevel") || !params.thoughtLevel) {
          logger.info(
            sessionTraceId,
            "PixCode Protocol session/create compatible retry completed",
            {
              durationMs: Date.now() - startedAt,
              sessionId: snapshot.session.sessionId,
              snapshotTraceId: snapshot.session.traceId ?? null,
              workspaceKey: resolveWorkspaceKey(params),
              workspacePath: params.workspacePath,
            },
          );
          return snapshot;
        }
        // When the old create schema does not recognize thoughtLevel, use the old protocol after creation.
        // session/setThoughtLevel ensures that the first round of prompts still uses the reasoning strength selected by the user on the toolbar.
        const snapshotWithThoughtLevel = await client.request(
          pixcodeProtocolMethods.sessionSetThoughtLevel,
          {
            sessionId: snapshot.session.sessionId,
            thoughtLevel: params.thoughtLevel,
            persistAsWorkspaceLastUsed: true,
          },
          pixcodeSessionStateSnapshotSchema,
          sessionTraceId ? { trace: { traceId: sessionTraceId } } : undefined,
        );
        rememberSessionTrace(
          { ...params, sessionId: snapshotWithThoughtLevel.session.sessionId },
          snapshotWithThoughtLevel,
        );
        logger.info(
          sessionTraceId,
          "PixCode Protocol session/create compatible retry setting thoughtLevel completed",
          {
            durationMs: Date.now() - startedAt,
            sessionId: snapshot.session.sessionId,
            snapshotTraceId: snapshotWithThoughtLevel.session.traceId ?? null,
            workspaceKey: resolveWorkspaceKey(params),
            workspacePath: params.workspacePath,
          },
        );
        return snapshotWithThoughtLevel;
      }
    },

    async resumeSession(params: PixCodeAgentResumeSessionParams) {
      const client = await getClient(params);
      params = {
        ...params,
        additionalDirectories:
          params.additionalDirectories ?? (await readSessionDirectories(client, params)),
      };
      const startedAt = Date.now();
      await ensureAccountProviderConfigSynced({
        client,
        reason: "session_resume",
        workspace: params,
        refreshRegistry: true,
      });
      const cachedTraceId = getSessionTraceId(params);
      const offPeakToolEnabled = isOffPeakToolSupported(params);
      // Cold recovery is also issued based on the host's grayscale determination, otherwise the restored session will lose the workflow tool cluster.
      const dynamicWorkflowFlags = await resolveDynamicWorkflowSessionFlags();
      logger.info(cachedTraceId, "Start requesting PixCode Protocol session/resume", {
        mcpServerCount: getMcpServerCount(params),
        mcpServerNames: getMcpServerNames(params),
        modelHint: params.model ?? null,
        sessionId: params.sessionId,
        workspaceKey: resolveWorkspaceKey(params),
        workspacePath: params.workspacePath,
      });
      try {
        const snapshot = await client.request(
          pixcodeProtocolMethods.sessionResume,
          buildSessionResumeParams({ ...params, offPeakToolEnabled, ...dynamicWorkflowFlags }),
          pixcodeSessionStateSnapshotSchema,
        );
        const sessionTraceId = rememberSessionTrace(params, snapshot) ?? cachedTraceId;
        logger.info(sessionTraceId, "PixCode Protocol session/resume completed", {
          durationMs: Date.now() - startedAt,
          messageCount: snapshot.messages.length,
          modelCurrent: formatModelSelectionForLog(snapshot.settings.model.current),
          mcpServerCount: getMcpServerCount(params),
          sessionId: params.sessionId,
          snapshotTraceId: snapshot.session.traceId ?? null,
          workspaceKey: resolveWorkspaceKey(params),
          workspacePath: params.workspacePath,
        });
        return snapshot;
      } catch (error) {
        const compatFields = getSessionResumeCompatFields(error);
        if (compatFields.length === 0) {
          logger.warn(cachedTraceId, "PixCode Protocol session/resume failed", {
            durationMs: Date.now() - startedAt,
            message: error instanceof Error ? error.message : String(error),
            sessionId: params.sessionId,
            workspaceKey: resolveWorkspaceKey(params),
            workspacePath: params.workspacePath,
          });
          throw error;
        }
        logger.warn(
          cachedTraceId,
          "PixCode Protocol session/resume hits new and old protocol compatibility retry",
          {
            compatFields,
            durationMs: Date.now() - startedAt,
            sessionId: params.sessionId,
            workspaceKey: resolveWorkspaceKey(params),
            workspacePath: params.workspacePath,
          },
        );
        const snapshot = await client.request(
          pixcodeProtocolMethods.sessionResume,
          buildSessionResumeParams(
            { ...params, offPeakToolEnabled, ...dynamicWorkflowFlags },
            new Set(compatFields),
          ),
          pixcodeSessionStateSnapshotSchema,
        );
        const sessionTraceId = rememberSessionTrace(params, snapshot) ?? cachedTraceId;
        logger.info(sessionTraceId, "PixCode Protocol session/resume compatible retry completed", {
          durationMs: Date.now() - startedAt,
          sessionId: params.sessionId,
          snapshotTraceId: snapshot.session.traceId ?? null,
          workspaceKey: resolveWorkspaceKey(params),
          workspacePath: params.workspacePath,
        });
        return snapshot;
      }
    },

    async listSessions(params: PixCodeAgentListSessionsParams) {
      const client = await getReadOnlyClient(params, params.runtimePolicy);
      const result = await client.request(
        pixcodeProtocolMethods.sessionList,
        {
          workspace: buildWorkspaceRef(params),
          limit: params.limit,
          ...(params.sessionIds ? { sessionIds: params.sessionIds } : {}),
        },
        pixcodeSessionListResultSchema,
      );
      for (const session of result.sessions) {
        if (session.traceId) {
          sessionTraceIdBySessionKey.set(
            sessionEventKey({ ...params, sessionId: session.sessionId }),
            session.traceId as TraceId,
          );
        }
      }
      return result.sessions;
    },

    async listSessionSubagents(params: PixCodeAgentListSessionSubagentsParams) {
      const client = await getReadOnlyClient(params);
      return client.request(
        pixcodeProtocolMethods.sessionSubagents,
        {
          sessionId: params.sessionId,
          endedCursor: params.endedCursor,
          endedLimit: params.endedLimit ?? 20,
        },
        pixcodeSessionSubagentsResultSchema,
      );
    },

    async getAppUsageStats(params: PixCodeAgentAppUsageParams) {
      // The usage table is located in the global session library; reuse any connected workspace client to obtain application-wide data.
      const active = activeClientsByWorkspaceKey.values().next().value;
      if (!active) {
        // No workspace client yet means no recorded usage; show the empty state.
        return {
          range: params.range,
          generatedAt: Date.now(),
          timeZone: params.timeZone ?? "UTC",
          source: "agent-db" as const,
          summary: {
            totalTokens: 0,
            inputTokens: 0,
            outputTokens: 0,
            reasoningTokens: 0,
            cacheCreationTokens: 0,
            cacheReadTokens: 0,
            cacheHitRate: 0,
            totalSessions: 0,
            totalTurns: 0,
            toolCallCount: 0,
            toolErrorRate: 0,
            modelErrorRate: 0,
            avgTimeToFirstTokenMs: null,
            avgTurnDurationMs: null,
            activeDays: 0,
            currentStreakDays: 0,
            longestSessionMs: 0,
            longestStreakDays: 0,
            peakDayTokens: 0,
            favoriteModel: null,
          },
          heatmap: { startDate: null, endDate: null, maxTokens: 0, weeks: [] },
          dailyModelUsage: [],
          models: [],
          tools: [],
        };
      }
      // usage/stats → v4/usage/stats (additive query, source of truth in CLI usage store,
      // The payloads are of the same shape; the consumption of old words is cleared, and the CLI old cases are retained until the old words are deleted).
      return active.client.request(
        V4_METHODS.usageStats,
        { range: params.range, timeZone: params.timeZone },
        v4UsageStatsResultSchema,
      );
    },

    async previewSessionDeletion(params) {
      const client = await sessionDeletionClient(params.workspace);
      return client.request(
        V4_METHODS.sessionDeletionPreview,
        params,
        v4SessionDeletionPreviewSchema,
      );
    },
    async previewSessionDeletions(params) {
      // Reason for fix: The item-by-item preflight allows the CLI to scan the entire table for each item (N×13 simultaneous scans). Grouped by actual CLI client,
      // The same client is scanned in one batch; if a certain group fails, only the items in that group will be recorded as errors and will not affect other groups.
      const results: V4SessionDeletionPreviewBatchItem[] = [];
      const clients = new Map<string, Promise<PixCodeProtocolClient>>();
      const groups = new Map<PixCodeProtocolClient, number[]>();
      for (const [index, item] of params.items.entries()) {
        const key = JSON.stringify([
          item.workspace.workspacePath,
          item.workspace.workspaceIdentity ?? "",
        ]);
        let client = clients.get(key);
        if (!client) {
          client = sessionDeletionClient(item.workspace);
          clients.set(key, client);
        }
        try {
          const resolved = await client;
          groups.set(resolved, [...(groups.get(resolved) ?? []), index]);
        } catch (error) {
          results[index] = { error: { code: sessionDeletionErrorCode(error) } };
        }
      }
      for (const [client, group] of groups)
        for (let start = 0; start < group.length; start += V4_SESSION_DELETION_PREVIEW_BATCH_MAX) {
          const indexes = group.slice(start, start + V4_SESSION_DELETION_PREVIEW_BATCH_MAX);
          const items = indexes.map((index) => params.items[index]!);
          let batch: V4SessionDeletionPreviewBatchItem[];
          try {
            batch = await client
              .request(
                V4_METHODS.sessionDeletionPreviewBatch,
                { items },
                v4SessionDeletionPreviewBatchResultSchema,
              )
              .then((result) => result.results)
              .catch(async (error: unknown) => {
                // When the old CLI does not recognize the batch method, it will fall back item by item, and the result semantics remain unchanged.
                if (!isProtocolMethodNotFoundError(error)) throw error;
                const fallback: V4SessionDeletionPreviewBatchItem[] = [];
                for (const item of items)
                  fallback.push(
                    await client
                      .request(
                        V4_METHODS.sessionDeletionPreview,
                        item,
                        v4SessionDeletionPreviewSchema,
                      )
                      .then(
                        (preview) => ({ preview }),
                        (itemError: unknown) => ({
                          error: { code: sessionDeletionErrorCode(itemError) },
                        }),
                      ),
                  );
                return fallback;
              });
            if (batch.length !== items.length) throw new Error("session-data.unavailable");
          } catch (error) {
            const code = sessionDeletionErrorCode(error);
            batch = items.map(() => ({ error: { code } }));
          }
          indexes.forEach((index, position) => {
            results[index] = batch[position]!;
          });
        }
      return { results };
    },
    async executeSessionDeletion(params) {
      const client = await sessionDeletionClient(params.workspace);
      return client.request(
        V4_METHODS.sessionDeletionExecute,
        params,
        v4SessionDeletionResultSchema,
      );
    },

    async measureSessionData(params) {
      // Read-only measurement: Select the same carrier as the global workflow (this machine has an active runtime, otherwise the management plane process).
      const { client } = await resolveGlobalSavedWorkflowCarrier();
      return client.request(
        V4_METHODS.sessionDataMeasure,
        { sessionIds: params.sessionIds, directories: params.directories },
        v4SessionDataMeasureResultSchema,
      );
    },

    async purgeSessionData({ workspace, ...params }) {
      if (!isLocalActiveWorkspaceClient(workspace)) throw new Error("project.data-local-only");
      // The session may have been loaded in the Agent process of the cwd: it must be deleted by that process before it can determine that it is running and release the session;
      // The Agent that pulls up the project will never be deleted (the folder may no longer exist). If there is no process, it will be handed over to the management plane process.
      const client = await getReadOnlyClient(workspace, "existing-only").catch(() =>
        getPluginManagementClient(),
      );
      return client.request(V4_METHODS.sessionDataPurge, params, v4SessionDataPurgeResultSchema);
    },

    async getTaskTokenUsage(params: PixCodeAgentTaskTokenUsageParams) {
      const client = await getReadOnlyClient(params);
      // session/usage → v4/conversation/usage (same as above; task is the UI projection concept,
      // v4 namespace placement conversation).
      return client.request(
        V4_METHODS.conversationUsage,
        { sessionId: params.sessionId },
        v4ConversationUsageResultSchema,
      );
    },

    async readSession(params: PixCodeAgentReadSessionParams) {
      const client = await getReadOnlyClient(params, params.runtimePolicy);
      // task-index When calling readSession for the supplementary text index, the default strategy will be in the runtime
      // Restart the Agent after it has been recycled; this observation path should not change the session life cycle. only explicit
      // Ordinary reads must synchronize the provider registry, and existing-only reads must maintain pure observation semantics.
      if (params.runtimePolicy !== "existing-only") {
        await ensureAccountProviderConfigSynced({
          client,
          reason: "session_read",
          workspace: params,
        });
      }
      const snapshot = await client.request(
        pixcodeProtocolMethods.sessionRead,
        {
          sessionId: params.sessionId,
          deliveryKind: params.deliveryKind,
          messageLimit: params.messageLimit,
          afterSeq: params.afterSeq,
          contentProfile: params.contentProfile,
        },
        pixcodeSessionStateSnapshotSchema,
      );
      rememberSessionTrace(params, snapshot);
      return snapshot;
    },

    async readSessionMessages(params: PixCodeAgentReadSessionMessagesParams) {
      const client = await getReadOnlyClient(params);
      const result = await client.request(
        pixcodeProtocolMethods.sessionMessages,
        {
          sessionId: params.sessionId,
          afterMessageId: params.afterMessageId,
          limit: params.limit,
          direction: params.direction,
        },
        pixcodeSessionMessagesResultSchema,
      );
      return result.messages;
    },

    async readSessionDebug(params) {
      const client = await getReadOnlyClient(params, "existing-only");
      return client.request(
        pixcodeProtocolMethods.sessionDebug,
        { sessionId: params.sessionId },
        sessionDebugSnapshotSchema,
      );
    },

    async readSessionEvents(params: PixCodeAgentReadSessionEventsParams) {
      const client = await getReadOnlyClient(params, params.runtimePolicy);
      const result = await client.request(
        pixcodeProtocolMethods.sessionEvents,
        {
          sessionId: params.sessionId,
          afterSeq: params.afterSeq,
          limit: params.limit,
        },
        pixcodeSessionEventsResultSchema,
      );
      return result.events;
    },

    async readWorkspacePresentation(params: PixCodeAgentReadWorkspacePresentationParams) {
      const startedAt = Date.now();
      logger.info(undefined, "Start requesting PixCode Protocol workspace/readPresentation", {
        workspaceKey: resolveWorkspaceKey(params),
        workspacePath: params.workspacePath,
      });
      try {
        let presentation: PixCodeWorkspacePresentation | undefined;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          const client = await getReadOnlyClient(params);
          try {
            await ensureAccountProviderConfigSynced({
              client,
              reason: "workspace_read_presentation",
              workspace: params,
            });
            presentation = await client.request(
              pixcodeProtocolMethods.workspaceReadPresentation,
              { workspace: buildWorkspaceRef(params) },
              pixcodeWorkspacePresentationSchema,
            );
            break;
          } catch (error) {
            if (attempt > 0 || !isClosedStdioTransportError(error)) {
              throw error;
            }
            // When reading the workspace status, a configuration update may happen to restart the workspace agent.
            // The old client has been obtained but the request has not yet been sent. The stdio transport is closed; read-only requests are reacquired.
            // current client and try again to avoid directly exposing life cycle race conditions to users.
            logger.warn(
              undefined,
              "workspace/readPresentation hits the closed transport and reacquires the Agent",
              {
                workspaceKey: resolveWorkspaceKey(params),
                workspacePath: params.workspacePath,
              },
            );
            const workspaceKey = resolveWorkspaceKey(params);
            if (activeClientsByWorkspaceKey.get(workspaceKey)?.client === client) {
              // transport.send may observe the shutdown first, but the onClose cleanup has not yet been executed; uniformly use identity-
              // guarded invalidation to avoid deleting the active entry but leaving the preference/model sync state.
              invalidateWorkspaceClient(workspaceKey, client);
            }
          }
        }
        if (!presentation) {
          throw new Error("PixCode Protocol workspace/readPresentation did not return a result");
        }
        logger.info(undefined, "PixCode Protocol workspace/readPresentation completed", {
          durationMs: Date.now() - startedAt,
          slashCommandCount: presentation.slashCommands.length,
          workspaceKey: resolveWorkspaceKey(params),
          workspacePath: params.workspacePath,
        });
        return presentation;
      } catch (error) {
        logger.warn(undefined, "PixCode Protocol workspace/readPresentation failed", {
          durationMs: Date.now() - startedAt,
          message: error instanceof Error ? error.message : String(error),
          workspaceKey: resolveWorkspaceKey(params),
          workspacePath: params.workspacePath,
        });
        throw error;
      }
    },

    async grantWorkspaceHookTrust(params: PixCodeAgentGrantWorkspaceHookTrustParams) {
      // Explicit pretrust is still allowed when there is no task, but only the read-only Agent control plane is started; it cannot be used for
      // The Settings operation fakes the session and cannot require the provider/model to be ready.
      const client = await getReadOnlyClient(params);
      return client.request(
        pixcodeProtocolMethods.workspaceHookTrustGrant,
        {
          workspace: buildWorkspaceRef(params),
          bundleDigest: params.bundleDigest,
          hookDeclarationDigest: params.hookDeclarationDigest,
        },
        pixcodeWorkspaceHookTrustGrantResultSchema,
      );
    },

    async setWorkspaceMcpTrust(params) {
      const client = await getReadOnlyClient(params);
      return client.request(
        pixcodeProtocolMethods.workspaceMcpTrust,
        {
          workspace: buildWorkspaceRef(params),
          serverName: params.serverName,
          declarationDigest: params.declarationDigest,
          trusted: params.trusted,
        },
        pixcodeWorkspaceMcpTrustResultSchema,
      );
    },

    async listMcpServerStatuses(params: PixCodeAgentListMcpServerStatusesParams) {
      const requestMcpList = async (options?: { omitMcpServers?: boolean; omitMode?: boolean }) => {
        const client = await getMcpStatusClient();
        // The management directory is only a process carrier; first register the actual detection target, and then reverse authorization can accurately verify the ownership.
        // Placed within the retry closure, registration will not be missed in compatible retries and process rebuilds.
        rememberClientTarget(client, params);
        return client.request(
          pixcodeProtocolMethods.mcpList,
          {
            workspace: buildWorkspaceRef(params),
            ...(params.mcpServers !== undefined && !options?.omitMcpServers
              ? { mcpServers: params.mcpServers }
              : {}),
            ...(params.mode !== undefined && !options?.omitMode ? { mode: params.mode } : {}),
          },
          pixcodeMcpListResultSchema,
        );
      };
      try {
        return await requestMcpList();
      } catch (error) {
        const unrecognizedKeys = getUnrecognizedTopLevelKeys(error);
        if (params.mode === "status" && unrecognizedKeys.includes("mode")) {
          // When the old Agent does not recognize status-only, omitting mode and retrying will return to the default connect.
          // Re-execute replace convergence and possibly disconnect MCPs that were explicitly delivered by the UI but do not exist in the old Agent configuration;
          // Stable error codes are retained across host RPCs and are used by the UI to stop polling that is unlikely to succeed.
          logger.warn(
            undefined,
            "Old Agents do not support MCP status-only and skip compatible retries that would change the connection set",
            {
              workspaceKey: resolveWorkspaceKey(params),
              workspacePath: params.workspacePath,
            },
          );
          throw new PixCodeAgentMcpStatusModeUnsupportedError();
        }
        if (
          (params.mode !== undefined && unrecognizedKeys.includes("mode")) ||
          (params.mcpServers !== undefined && unrecognizedKeys.includes("mcpServers"))
        ) {
          const omitMode = unrecognizedKeys.includes("mode");
          const omitMcpServers = unrecognizedKeys.includes("mcpServers");
          if (omitMcpServers && params.mcpServers?.some((server) => server.scope === "workspace")) {
            throw new Error("workspace_mcp_trust_unavailable");
          }
          logger.warn(undefined, "MCP status list hits old and new protocol compatibility retry", {
            omittedKeys: [...(omitMode ? ["mode"] : []), ...(omitMcpServers ? ["mcpServers"] : [])],
            workspaceKey: resolveWorkspaceKey(params),
            workspacePath: params.workspacePath,
          });
          return await requestMcpList({
            omitMcpServers,
            omitMode,
          });
        }
        if (!isProtocolRequestTimeout(error, pixcodeProtocolMethods.mcpList)) {
          throw error;
        }
        logger.warn(
          undefined,
          "The MCP status list request times out. Restart the unresponsive agent and try again.",
          {
            workspaceKey: resolveWorkspaceKey(params),
            workspacePath: params.workspacePath,
            message: error instanceof Error ? error.message : String(error),
          },
        );
        return await requestMcpList();
      }
    },

    async disconnectMcpServer(params: PixCodeAgentDisconnectMcpServerParams) {
      const client = await getMcpStatusClient();
      rememberClientTarget(client, params);
      return client.request(
        pixcodeProtocolMethods.mcpDisconnect,
        {
          workspace: buildWorkspaceRef(params),
          serverName: params.serverName,
          ...(params.clearOAuthCredentials !== undefined
            ? { clearOAuthCredentials: params.clearOAuthCredentials }
            : {}),
        },
        pixcodeMcpDisconnectResultSchema,
      );
    },

    async listPlugins(params: PixCodeAgentPluginViewParams) {
      const requestPluginsList = async () => {
        const client = await getPluginManagementClient();
        // plugins/list only reads local plugin metadata, and uses the default protocol timeout like mcp/list.
        // This allows the stale client to trigger recycling and retry within a reasonable amount of time, rather than being held back by a 5-minute market I/O timeout.
        return client.request(
          pixcodeProtocolMethods.pluginsList,
          {
            workspace: buildWorkspaceRef(params),
            ...(params.configScope ? { configScope: params.configScope } : {}),
          },
          pixcodePluginsListResultSchema,
        );
      };
      try {
        return await requestPluginsList();
      } catch (error) {
        if (!isProtocolRequestTimeout(error, pixcodeProtocolMethods.pluginsList)) {
          throw error;
        }
        logger.warn(
          undefined,
          "The plug-in list request times out. Restart the unresponsive agent and try again.",
          {
            workspaceKey: resolveWorkspaceKey(params),
            workspacePath: params.workspacePath,
            message: error instanceof Error ? error.message : String(error),
          },
        );
        // The plugin list only reads CLI plugin metadata. If the old agent process is still alive but the protocol does not return packets,
        // After the first plugins/list times out, the stale client cannot be reused. The process manager will recycle the client when it times out.
        // Here, the idempotent list request is retried so that the settings page can be automatically restored from the restarted app-server.
        return await requestPluginsList();
      }
    },

    async getPluginReferenceCatalog(params: PixCodeAgentPluginReferenceCatalogParams) {
      // The Plugin reference catalog must go to the workspace agent client that holds the session record.
      // (getReadOnlyClient reuses active client first), and cannot use independent plugin management process——
      // That process does not have any sessions, and the session-owned catalog will never be found.
      const client = await getReadOnlyClient(params);
      return requestPluginReferenceCatalog(client, {
        workspace: buildWorkspaceRef(params),
        ...(params.sessionId ? { sessionId: params.sessionId } : {}),
      });
    },

    async getSkillReferenceCatalog(params: PixCodeAgentSkillReferenceCatalogParams) {
      // Like Plugin references, Session snapshots only exist in the workspace agent process; independent management processes
      // Without a resident Session, it cannot be used as a conversation authority.
      const client = await getReadOnlyClient(params);
      return client.request(
        pixcodeProtocolMethods.skillsReferenceCatalog,
        {
          workspace: buildWorkspaceRef(params),
          ...(params.sessionId ? { sessionId: params.sessionId } : {}),
        },
        pixcodeSkillsReferenceCatalogResultSchema,
      );
    },

    async openMcpUiInstance(params) {
      const client = await getReadOnlyClient(params);
      return client.request(
        pixcodeProtocolMethods.mcpUiOpenInstance,
        {
          workspace: buildWorkspaceRef(params),
          sessionId: params.sessionId,
          pluginId: params.pluginId,
          serverName: params.serverName,
          scopeId: params.scopeId,
          accountContext: params.accountContext,
          resourceUri: params.resourceUri,
          ownerWebContentsId: params.ownerWebContentsId,
        },
        pixcodeMcpUiOpenInstanceResultSchema,
      );
    },
    async validateMcpUiInstance(params) {
      const client = await getReadOnlyClient(params);
      await client.request(
        pixcodeProtocolMethods.mcpUiValidateInstance,
        {
          workspace: buildWorkspaceRef(params),
          sessionId: params.sessionId,
          pluginId: params.pluginId,
          serverName: params.serverName,
          instance: params.instance,
        },
        mcpUiEmptyResultSchema,
      );
    },
    async recycleMcpUiInstance(params) {
      const client = await getReadOnlyClient(params);
      const result = await client.request(
        pixcodeProtocolMethods.mcpUiCloseInstance,
        {
          workspace: buildWorkspaceRef(params),
          sessionId: params.sessionId,
          pluginId: params.pluginId,
          serverName: params.serverName,
          instance: params.instance,
          onlyIfIdle: true,
        },
        pixcodeMcpUiCloseInstanceResultSchema,
      );
      return result.closed;
    },
    async closeMcpUiInstance(params) {
      const client = await getReadOnlyClient(params);
      await client.request(
        pixcodeProtocolMethods.mcpUiCloseInstance,
        {
          workspace: buildWorkspaceRef(params),
          sessionId: params.sessionId,
          pluginId: params.pluginId,
          serverName: params.serverName,
          instance: params.instance,
        },
        pixcodeMcpUiCloseInstanceResultSchema,
      );
    },
    async readMcpResource(params: PixCodeAgentReadMcpResourceParams) {
      // Like Skill/Plugin references, session frozen catalogs only exist in the workspace agent process.
      const client = await getReadOnlyClient(params);
      return client.request(
        pixcodeProtocolMethods.mcpReadResource,
        {
          workspace: buildWorkspaceRef(params),
          sessionId: params.sessionId,
          instance: params.instance,
          pluginId: params.pluginId,
          serverName: params.serverName,
          uri: params.uri,
        },
        pixcodeMcpReadResourceResultSchema,
      );
    },

    async sampleMcpApp(params) {
      const client = await getReadOnlyClient(params, "existing-only");
      const { workspacePath: _path, workspaceIdentity: _identity, ...bound } = params;
      const wire = { ...bound, workspace: buildWorkspaceRef(params) };
      try {
        return await client.request(
          pixcodeProtocolMethods.mcpUiSampling,
          wire,
          pixcodeMcpUiSamplingResultSchema,
          { timeoutMs: MCP_APPS_SAMPLING_TRANSPORT_TIMEOUT_MS },
        );
      } catch (error) {
        // In case of timeout/channel failure, only the original call is canceled and the Agent cannot be restored and sampling is reinitiated.
        const { request: _request, ...cancelParams } = wire;
        void client
          .request(
            pixcodeProtocolMethods.mcpUiCancelSampling,
            cancelParams,
            pixcodeMcpUiCancelCallResultSchema,
          )
          .catch(() => undefined);
        throw error;
      }
    },
    async cancelMcpAppSampling(params) {
      const client = await getReadOnlyClient(params, "existing-only");
      const { workspacePath: _path, workspaceIdentity: _identity, ...bound } = params;
      return client.request(
        pixcodeProtocolMethods.mcpUiCancelSampling,
        { ...bound, workspace: buildWorkspaceRef(params) },
        pixcodeMcpUiCancelCallResultSchema,
      );
    },
    async callMcpToolForUi(params: PixCodeAgentCallMcpToolForUiParams) {
      const client = await getReadOnlyClient(params);
      return client.request(
        pixcodeProtocolMethods.mcpUiCallTool,
        {
          workspace: buildWorkspaceRef(params),
          sessionId: params.sessionId,
          instance: params.instance,
          pluginId: params.pluginId,
          serverName: params.serverName,
          toolName: params.toolName,
          ...(params.arguments ? { arguments: params.arguments } : {}),
          callId: params.callId,
        },
        pixcodeMcpUiCallToolResultSchema,
      );
    },

    async cancelMcpToolCallForUi(params: PixCodeAgentCancelMcpToolCallForUiParams) {
      const client = await getReadOnlyClient(params);
      return client.request(
        pixcodeProtocolMethods.mcpUiCancelCall,
        {
          workspace: buildWorkspaceRef(params),
          sessionId: params.sessionId,
          instance: params.instance,
          pluginId: params.pluginId,
          serverName: params.serverName,
          callId: params.callId,
        },
        pixcodeMcpUiCancelCallResultSchema,
      );
    },

    async readMcpResourceForUi(params: PixCodeAgentReadMcpResourceForUiParams) {
      // Same process as callMcpToolForUi: ownership (pluginId ↔ serverName), mimeType whitelist and 8 MiB upper limit are all fail closed on the agent side.
      const client = await getReadOnlyClient(params);
      return client.request(
        pixcodeProtocolMethods.mcpUiReadResource,
        {
          workspace: buildWorkspaceRef(params),
          sessionId: params.sessionId,
          instance: params.instance,
          pluginId: params.pluginId,
          serverName: params.serverName,
          uri: params.uri,
        },
        pixcodeMcpUiReadResourceResultSchema,
      );
    },

    async listMcpResourcesForUi(params: PixCodeAgentListMcpResourcesForUiParams) {
      const client = await getReadOnlyClient(params);
      return client.request(
        pixcodeProtocolMethods.mcpUiListResources,
        {
          workspace: buildWorkspaceRef(params),
          sessionId: params.sessionId,
          instance: params.instance,
          pluginId: params.pluginId,
          serverName: params.serverName,
          ...(params.cursor ? { cursor: params.cursor } : {}),
        },
        pixcodeMcpUiListResourcesResultSchema,
      );
    },

    async listMcpResourceTemplatesForUi(params: PixCodeAgentListMcpResourcesForUiParams) {
      const client = await getReadOnlyClient(params);
      return client.request(
        pixcodeProtocolMethods.mcpUiListResourceTemplates,
        {
          workspace: buildWorkspaceRef(params),
          sessionId: params.sessionId,
          instance: params.instance,
          pluginId: params.pluginId,
          serverName: params.serverName,
          ...(params.cursor ? { cursor: params.cursor } : {}),
        },
        pixcodeMcpUiListResourceTemplatesResultSchema,
      );
    },

    async subscribeMcpResourceForUi(params: PixCodeAgentMcpResourceSubscriptionForUiParams) {
      // Subscriptions are registered on the agent side (counted by server/uri reference and replayed on reconnect); the host only forwards the identity triplet.
      const client = await getReadOnlyClient(params);
      await client.request(
        pixcodeProtocolMethods.mcpUiSubscribeResource,
        {
          workspace: buildWorkspaceRef(params),
          sessionId: params.sessionId,
          instance: params.instance,
          pluginId: params.pluginId,
          serverName: params.serverName,
          scopeId: params.scopeId,
          generation: params.generation,
          uri: params.uri,
        },
        pixcodeMcpUiResourceSubscriptionResultSchema,
      );
    },

    async unsubscribeMcpResourceForUi(params: PixCodeAgentMcpResourceSubscriptionForUiParams) {
      const client = await getReadOnlyClient(params);
      await client.request(
        pixcodeProtocolMethods.mcpUiUnsubscribeResource,
        {
          workspace: buildWorkspaceRef(params),
          sessionId: params.sessionId,
          instance: params.instance,
          pluginId: params.pluginId,
          serverName: params.serverName,
          scopeId: params.scopeId,
          generation: params.generation,
          uri: params.uri,
        },
        pixcodeMcpUiResourceSubscriptionResultSchema,
      );
    },

    async registerAppToolsForUi(params: PixCodeAgentRegisterAppToolsForUiParams) {
      const client = await getReadOnlyClient(params);
      return client.request(
        pixcodeProtocolMethods.mcpUiRegisterAppTools,
        {
          workspace: buildWorkspaceRef(params),
          sessionId: params.sessionId,
          instance: params.instance,
          pluginId: params.pluginId,
          serverName: params.serverName,
          scopeId: params.scopeId,
          generation: params.generation,
          tools: params.tools,
        },
        pixcodeMcpUiRegisterAppToolsResultSchema,
      );
    },

    async unregisterAppToolsForUi(params: PixCodeAgentAppToolInstanceForUiParams) {
      const client = await getReadOnlyClient(params);
      return client.request(
        pixcodeProtocolMethods.mcpUiUnregisterAppTools,
        {
          workspace: buildWorkspaceRef(params),
          sessionId: params.sessionId,
          instance: params.instance,
          pluginId: params.pluginId,
          serverName: params.serverName,
          scopeId: params.scopeId,
          generation: params.generation,
        },
        pixcodeMcpUiUnregisterAppToolsResultSchema,
      );
    },

    async claimAppToolCallForUi(params: PixCodeAgentAppToolCallForUiParams) {
      const client = await getReadOnlyClient(params);
      return client.request(
        pixcodeProtocolMethods.mcpUiClaimAppToolCall,
        {
          workspace: buildWorkspaceRef(params),
          sessionId: params.sessionId,
          instance: params.instance,
          pluginId: params.pluginId,
          serverName: params.serverName,
          scopeId: params.scopeId,
          generation: params.generation,
          callId: params.callId,
        },
        pixcodeMcpUiAppToolAcceptedResultSchema,
      );
    },

    async resolveAppToolCallForUi(params: PixCodeAgentResolveAppToolCallForUiParams) {
      const client = await getReadOnlyClient(params);
      return client.request(
        pixcodeProtocolMethods.mcpUiResolveAppToolCall,
        {
          workspace: buildWorkspaceRef(params),
          sessionId: params.sessionId,
          instance: params.instance,
          pluginId: params.pluginId,
          serverName: params.serverName,
          scopeId: params.scopeId,
          generation: params.generation,
          callId: params.callId,
          ...(params.result ? { result: params.result } : {}),
          ...(params.error ? { error: params.error } : {}),
        },
        pixcodeMcpUiAppToolAcceptedResultSchema,
      );
    },

    async listPluginUiSurfaces(params: PixCodeAgentWorkspaceTarget) {
      // The panel can only be opened when there is an existing session. At this time, the workspace agent must exist; use the read-only client to read the list it has parsed.
      // No independent plug-in is needed to manage the process (there is no start-stop status context of this workspace, the same as mcp/readResource).
      const client = await getReadOnlyClient(params);
      return client.request(
        pixcodeProtocolMethods.pluginsListUiSurfaces,
        { workspace: buildWorkspaceRef(params) },
        pixcodePluginsListUiSurfacesResultSchema,
      );
    },

    // GUI hub for saved workflows: same as Skill catalog
    // Workspace agent client path; the file is in the workspace, and the remote workspace is scanned in the remote process.
    // Global file: The carrier is selected by resolveSavedWorkflowCarrier,
    // `scope` is only pushed down if defined.
    async listSavedWorkflows(params: PixCodeAgentListSavedWorkflowsParams) {
      const { client, workspace } = await resolveSavedWorkflowCarrier(params);
      return client.request(
        pixcodeProtocolMethods.workflowsList,
        { workspace, ...savedWorkflowScopeParam(params) },
        pixcodeWorkflowsListResultSchema,
      );
    },

    async getSavedWorkflow(params: PixCodeAgentGetSavedWorkflowParams) {
      const { client, workspace } = await resolveSavedWorkflowCarrier(params);
      return client.request(
        pixcodeProtocolMethods.workflowsGet,
        { workspace, name: params.name, ...savedWorkflowScopeParam(params) },
        pixcodeWorkflowsGetResultSchema,
      );
    },

    async updateSavedWorkflowMeta(params: PixCodeAgentUpdateSavedWorkflowMetaParams) {
      const { client, workspace } = await resolveSavedWorkflowCarrier(params);
      return client.request(
        pixcodeProtocolMethods.workflowsUpdateMeta,
        { workspace, name: params.name, meta: params.meta, ...savedWorkflowScopeParam(params) },
        pixcodeWorkflowsUpdateMetaResultSchema,
      );
    },

    async deleteSavedWorkflow(params: PixCodeAgentDeleteSavedWorkflowParams) {
      const { client, workspace } = await resolveSavedWorkflowCarrier(params);
      return client.request(
        pixcodeProtocolMethods.workflowsDelete,
        { workspace, name: params.name, ...savedWorkflowScopeParam(params) },
        pixcodeWorkflowsDeleteResultSchema,
      );
    },

    async listSavedWorkflowRuns(params: PixCodeAgentListSavedWorkflowRunsParams) {
      const { client, workspace } = await resolveSavedWorkflowCarrier(params);
      return client.request(
        pixcodeProtocolMethods.workflowsRuns,
        {
          workspace,
          ...(params.name === undefined ? {} : { name: params.name }),
          limit: params.limit,
          ...savedWorkflowScopeParam(params),
        },
        pixcodeWorkflowsRunsResultSchema,
      );
    },

    // Move the global file back to the project file (only this time):
    // `workspace` is required, it is both the carrier and the target project (the protocol processor counts it as the project root), so go
    // getReadOnlyClient(params) Pass-through, without global carrier selection.
    async moveSavedWorkflow(params: PixCodeAgentMoveSavedWorkflowParams) {
      const client = await getReadOnlyClient(params);
      return client.request(
        pixcodeProtocolMethods.workflowsMove,
        { workspace: buildWorkspaceRef(params), name: params.name },
        pixcodeWorkflowsMoveResultSchema,
      );
    },

    // Complete the "direct save" of the card (docs/dynamic-workflow/transcript-and-notifications.md): Must hit
    // **The agent client of the workspace to which this run belongs** - the script reads from the journal of that process, as does the global file.
    // (The placement point is calculated by agent based on scope, regardless of the carrier). So go through getReadOnlyClient without going through global carrier selection.
    async saveSavedWorkflowFromRun(params: PixCodeAgentSaveSavedWorkflowFromRunParams) {
      const client = await getReadOnlyClient(params);
      return client.request(
        pixcodeProtocolMethods.workflowsSave,
        {
          workspace: buildWorkspaceRef(params),
          runId: params.runId,
          name: params.name,
          meta: params.meta,
          ...(params.scope === undefined ? {} : { scope: params.scope }),
          ...(params.overwrite === undefined ? {} : { overwrite: params.overwrite }),
        },
        pixcodeWorkflowsSaveResultSchema,
      );
    },

    async findSavedWorkflowForRun(params: PixCodeAgentFindSavedWorkflowForRunParams) {
      const client = await getReadOnlyClient(params);
      return client.request(
        pixcodeProtocolMethods.workflowsForRun,
        {
          workspace: buildWorkspaceRef(params),
          runId: params.runId,
          ...(params.candidates === undefined ? {} : { candidates: [...params.candidates] }),
        },
        pixcodeWorkflowsForRunResultSchema,
      );
    },

    async resolveSuggestedPluginReference(
      params: PixCodeAgentResolveSuggestedPluginReferenceParams,
    ) {
      const client = await getPluginManagementClient();
      return client.request(
        pixcodeProtocolMethods.pluginsResolveSuggestedReference,
        {
          workspace: buildWorkspaceRef(params),
          stableId: params.stableId,
          operationId: params.operationId,
          clientMode: params.clientMode,
          deliveryKind: params.deliveryKind,
        },
        pixcodePluginsResolveSuggestedReferenceResultSchema,
        { timeoutMs: PLUGIN_MANAGEMENT_REQUEST_TIMEOUT_MS },
      );
    },

    onDynamicPluginOperationProgress(operationId: string) {
      return getPluginOperationProgressEmitter(operationId).event;
    },

    async collectLocalRuntimeChildProcesses(signal?: AbortSignal) {
      const managed = [processManager, pluginProcessManager, mcpStatusProcessManager]
        .flatMap((manager) => manager.listManagedProcesses())
        .filter(
          (runtime) => !runtime.client.isDisposed && !runtime.client.storageStartup.isWaiting,
        );
      return Promise.all(
        managed.map(async (runtime) => {
          let children: PixCodeProcessChildProcess[] = [];
          try {
            const result = await runtime.client.request(
              pixcodeProtocolMethods.processChildProcesses,
              {},
              pixcodeProcessChildProcessesResultSchema,
              { timeoutMs: CHILD_PROCESSES_REQUEST_TIMEOUT_MS, lifecycle: "observation", signal },
            );
            children = result.processes;
          } catch {
            // The old CLI does not recognize this method or the runtime is busy: all the descendants of the Agent in this round belong to the CLI and do not affect other runtimes.
          }
          return {
            pid: runtime.pid,
            provider: PIXCODE_AGENT_PROVIDER,
            workspacePath: runtime.workspacePath,
            ...(runtime.lane ? { lane: runtime.lane } : {}),
            children,
          };
        }),
      );
    },

    async getPluginsOverview(params: PixCodeAgentPluginViewParams) {
      const client = await getPluginManagementClient();
      // Extended summaries are only required for CLIs that declare the capability bit (docs/plugins/plugin-publishing.md §4.3): parameters and results are
      // strict, the old CLI will reject all new parameters when it receives it; if it is not required, the CLI will not provide it, and the old services will not resolve the new key.
      const includeExtensionSummary = await supportsPluginExtensionSummary(client);
      return client.request(
        pixcodeProtocolMethods.pluginsOverview,
        {
          workspace: buildWorkspaceRef(params),
          ...(params.configScope ? { configScope: params.configScope } : {}),
          ...(includeExtensionSummary ? { includeExtensionSummary: true } : {}),
        },
        pixcodePluginsOverviewResultSchema,
        { timeoutMs: PLUGIN_MANAGEMENT_REQUEST_TIMEOUT_MS },
      );
    },

    async addPluginMarketplace(params: PixCodeAgentAddPluginMarketplaceParams) {
      const client = await getPluginManagementClient();
      return client.request(
        pixcodeProtocolMethods.pluginsMarketplaceAdd,
        {
          workspace: buildWorkspaceRef(params),
          source: params.source,
          ...(params.dryRun !== undefined ? { dryRun: params.dryRun } : {}),
          ...(params.operationId ? { operationId: params.operationId } : {}),
        },
        pixcodePluginsMarketplaceMutationResultSchema,
        { timeoutMs: PLUGIN_MANAGEMENT_REQUEST_TIMEOUT_MS },
      );
    },

    async removePluginMarketplace(params: PixCodeAgentRemovePluginMarketplaceParams) {
      const client = await getPluginManagementClient();
      return client.request(
        pixcodeProtocolMethods.pluginsMarketplaceRemove,
        {
          workspace: buildWorkspaceRef(params),
          marketplace: params.marketplace,
        },
        pixcodePluginsMarketplaceMutationResultSchema,
        { timeoutMs: PLUGIN_MANAGEMENT_REQUEST_TIMEOUT_MS },
      );
    },

    async updatePluginMarketplace(params: PixCodeAgentUpdatePluginMarketplaceParams) {
      const client = await getPluginManagementClient();
      return client.request(
        pixcodeProtocolMethods.pluginsMarketplaceUpdate,
        {
          workspace: buildWorkspaceRef(params),
          ...(params.marketplace ? { marketplace: params.marketplace } : {}),
          ...(params.operationId ? { operationId: params.operationId } : {}),
        },
        pixcodePluginsMarketplaceMutationResultSchema,
        { timeoutMs: PLUGIN_MANAGEMENT_REQUEST_TIMEOUT_MS },
      );
    },

    async installPlugin(params: PixCodeAgentInstallPluginParams) {
      const client = await getPluginManagementClient();
      return client.request(
        pixcodeProtocolMethods.pluginsInstall,
        {
          workspace: buildWorkspaceRef(params),
          pluginName: params.pluginName,
          marketplace: params.marketplace,
          ...(params.scope ? { scope: params.scope } : {}),
          ...(params.dryRun !== undefined ? { dryRun: params.dryRun } : {}),
          ...(params.operationId ? { operationId: params.operationId } : {}),
        },
        pixcodePluginsInstallResultSchema,
        { timeoutMs: PLUGIN_MANAGEMENT_REQUEST_TIMEOUT_MS },
      );
    },

    async cancelPluginOperation(params: PixCodeAgentCancelPluginOperationParams) {
      const client = await getPluginManagementClient();
      return client.request(
        pixcodeProtocolMethods.pluginsCancelOperation,
        { operationId: params.operationId },
        pixcodePluginsCancelOperationResultSchema,
        { timeoutMs: PLUGIN_OPERATION_CANCEL_REQUEST_TIMEOUT_MS },
      );
    },

    async uninstallPlugin(params: PixCodeAgentUninstallPluginParams) {
      const client = await getPluginManagementClient();
      return client.request(
        pixcodeProtocolMethods.pluginsUninstall,
        {
          workspace: buildWorkspaceRef(params),
          ...(params.pluginId ? { pluginId: params.pluginId } : {}),
          ...(params.pluginName ? { pluginName: params.pluginName } : {}),
          ...(params.marketplace ? { marketplace: params.marketplace } : {}),
          ...(params.removeCache !== undefined ? { removeCache: params.removeCache } : {}),
        },
        pixcodePluginsUninstallResultSchema,
        { timeoutMs: PLUGIN_MANAGEMENT_REQUEST_TIMEOUT_MS },
      );
    },

    async updatePlugin(params: PixCodeAgentUpdatePluginParams) {
      const client = await getPluginManagementClient();
      return client.request(
        pixcodeProtocolMethods.pluginsUpdate,
        {
          workspace: buildWorkspaceRef(params),
          ...(params.pluginId ? { pluginId: params.pluginId } : {}),
          ...(params.marketplace ? { marketplace: params.marketplace } : {}),
        },
        pixcodePluginsInstallResultSchema,
        { timeoutMs: PLUGIN_MANAGEMENT_REQUEST_TIMEOUT_MS },
      );
    },

    async restoreBuiltinPlugin(params: PixCodeAgentRestoreBuiltinPluginParams) {
      const client = await getPluginManagementClient();
      return client.request(
        pixcodeProtocolMethods.pluginsRestoreBuiltin,
        {
          workspace: buildWorkspaceRef(params),
          pluginId: params.pluginId,
        },
        pixcodePluginsRestoreBuiltinResultSchema,
        { timeoutMs: PLUGIN_MANAGEMENT_REQUEST_TIMEOUT_MS },
      );
    },

    async configurePlugin(params: PixCodeAgentConfigurePluginParams) {
      const client = await getPluginManagementClient();
      return client.request(
        pixcodeProtocolMethods.pluginsConfigure,
        {
          workspace: buildWorkspaceRef(params),
          pluginId: params.pluginId,
          options: params.options,
          ...(params.clearOptionKeys?.length ? { clearOptionKeys: params.clearOptionKeys } : {}),
          ...(params.scope ? { scope: params.scope } : {}),
          ...(params.dryRun !== undefined ? { dryRun: params.dryRun } : {}),
        },
        pixcodePluginsConfigureResultSchema,
        { timeoutMs: PLUGIN_MANAGEMENT_REQUEST_TIMEOUT_MS },
      );
    },

    async resetPluginConfig(params: PixCodeAgentResetPluginConfigParams) {
      const client = await getPluginManagementClient();
      return client.request(
        pixcodeProtocolMethods.pluginsResetConfig,
        {
          workspace: buildWorkspaceRef(params),
          pluginId: params.pluginId,
          ...(params.scope ? { scope: params.scope } : {}),
        },
        pixcodePluginsConfigureResultSchema,
        { timeoutMs: PLUGIN_MANAGEMENT_REQUEST_TIMEOUT_MS },
      );
    },

    async validatePlugin(params: PixCodeAgentValidatePluginParams) {
      const client = await getPluginManagementClient();
      return client.request(
        pixcodeProtocolMethods.pluginsValidate,
        {
          workspace: buildWorkspaceRef(params),
          ...(params.pluginName ? { pluginName: params.pluginName } : {}),
          ...(params.marketplace ? { marketplace: params.marketplace } : {}),
          ...(params.source ? { source: params.source } : {}),
        },
        pixcodePluginsValidateResultSchema,
        { timeoutMs: PLUGIN_MANAGEMENT_REQUEST_TIMEOUT_MS },
      );
    },

    async describePlugin(params: PixCodeAgentDescribePluginParams) {
      const client = await getPluginManagementClient();
      return client.request(
        pixcodeProtocolMethods.pluginsDescribe,
        {
          workspace: buildWorkspaceRef(params),
          marketplace: params.marketplace,
          pluginName: params.pluginName,
        },
        pixcodePluginsDescribeResultSchema,
        { timeoutMs: PLUGIN_MANAGEMENT_REQUEST_TIMEOUT_MS },
      );
    },

    async setPluginEnabled(params: PixCodeAgentSetPluginEnabledParams) {
      const client = await getPluginManagementClient();
      return client.request(
        pixcodeProtocolMethods.pluginsSetEnabled,
        {
          workspace: buildWorkspaceRef(params),
          pluginId: params.pluginId,
          enabled: params.enabled,
          ...(params.operationId ? { operationId: params.operationId } : {}),
          ...(params.scope ? { scope: params.scope } : {}),
        },
        pixcodePluginsSetEnabledResultSchema,
        { timeoutMs: PLUGIN_MANAGEMENT_REQUEST_TIMEOUT_MS },
      );
    },

    async setWorkspacePluginTrust(params: PixCodeAgentSetWorkspacePluginTrustParams) {
      const client = await getPluginManagementClient();
      return client.request(
        pixcodeProtocolMethods.pluginsWorkspaceTrust,
        {
          workspace: buildWorkspaceRef(params),
          pluginRoot: params.pluginRoot,
          declarationDigest: params.declarationDigest,
          trusted: params.trusted,
        },
        pixcodePluginsWorkspaceTrustResultSchema,
        { timeoutMs: PLUGIN_MANAGEMENT_REQUEST_TIMEOUT_MS },
      );
    },

    async listAutomations(params: PixCodeAgentWorkspaceTarget) {
      return automationService.list(params);
    },

    async listAllAutomations() {
      return automationService.list();
    },

    async createAutomation(params: PixCodeAgentCreateAutomationParams) {
      return automationService.create({
        projectId: params.projectId,
        title: params.title,
        cronExpr: params.cronExpr,
        relativeDelayMinutes: params.relativeDelayMinutes,
        prompt: params.prompt,
        modelSelection: params.modelSelection,
        mode: params.mode as PixCodeTaskMode | undefined,
        workspacePath: params.workspacePath,
        workspaceIdentity: params.workspaceIdentity,
        recurring: params.recurring ?? true,
        maxRuns: params.maxRuns,
        endAt: params.endAt,
        scheduleRule: params.scheduleRule,
      });
    },

    async updateAutomation(params: PixCodeAgentUpdateAutomationParams) {
      return automationService.update(
        params.automationId,
        {
          title: params.title,
          cronExpr: params.cronExpr,
          prompt: params.prompt,
          modelSelection: params.modelSelection,
          mode: params.mode === null ? null : (params.mode as PixCodeTaskMode | undefined),
          recurring: params.recurring,
          maxRuns: params.maxRuns,
          endAt: params.endAt,
          scheduleRule: params.scheduleRule,
          scheduleEditedByUser: params.scheduleEditedByUser,
        },
        // Ownership verification: The write operation must be limited to the current workspace of the caller, and unauthorized access across workspaces is prohibited.
        {
          workspacePath: params.workspacePath,
          workspaceIdentity: params.workspaceIdentity,
        },
      );
    },

    async deleteAutomation(params: PixCodeAgentAutomationIdParams) {
      await automationService.delete(params.automationId, {
        workspacePath: params.workspacePath,
        workspaceIdentity: params.workspaceIdentity,
      });
    },

    async setAutomationEnabled(params: PixCodeAgentSetAutomationEnabledParams) {
      return automationService.setEnabled(params.automationId, params.enabled, {
        workspacePath: params.workspacePath,
        workspaceIdentity: params.workspaceIdentity,
      });
    },

    async restartAutomation(params: PixCodeAgentAutomationIdParams) {
      return automationService.restart(params.automationId, {
        workspacePath: params.workspacePath,
        workspaceIdentity: params.workspaceIdentity,
      });
    },

    async runAutomationNow(params: PixCodeAgentAutomationIdParams) {
      const dispatch = options?.onAutomationManualRunRequested;
      if (!dispatch) {
        // runNow will write manual run first and occupy single-flight claim; dispatcher
        // Missing is a synchronously determinable configuration error, must fail before claiming, and cannot rely on stale crash recovery.
        throw new Error("Automation immediate dispatcher is unavailable.");
      }
      const claimed = await automationService.runNow(params.automationId, {
        workspacePath: params.workspacePath,
        workspaceIdentity: params.workspaceIdentity,
      });
      if (!claimed) {
        // When single-flight has refused to run repeatedly, the old empty success return will be misjudged by the UI as
        // A new run is enqueued, causing "Fired" to be displayed once for each repeated click.
        return { status: "duplicate" as const };
      }
      await dispatch(claimed);
      return { status: "queued" as const };
    },

    async listAutomationRuns(params: PixCodeAgentAutomationIdParams) {
      return automationService.listRuns(params.automationId, {
        workspacePath: params.workspacePath,
        workspaceIdentity: params.workspaceIdentity,
      });
    },

    async deleteAutomationRun(params: PixCodeAgentDeleteAutomationRunParams) {
      return automationService.deleteRun(params.runId, {
        workspacePath: params.workspacePath,
        workspaceIdentity: params.workspaceIdentity,
      });
    },

    async generateWorkspaceText(params: PixCodeAgentGenerateWorkspaceTextParams) {
      const client = await getClient(params);
      // Worker reads PixCode Built-in / Personal Config by itself; Host only ensures that the account status is formed before execution.
      // Account Config Overlay has been synchronized to prevent new processes from creating Models based on the old package status first.
      await ensureAccountProviderConfigSynced({
        client,
        reason: "workspace_generate_text",
        workspace: params,
        refreshRegistry: true,
      });
      const operationId = params.signal ? randomUUID() : undefined;
      const cancel = () => {
        if (!operationId) return;
        void client
          .request(
            pixcodeProtocolMethods.workspaceCancelGenerateText,
            { operationId },
            pixcodeWorkspaceCancelGenerateTextResultSchema,
            { timeoutMs: 5_000 },
          )
          .catch((error: unknown) => {
            // Cancellation is a best-effort control plane operation, and failure cannot overwrite the caller's original AbortError;
            // The debug trace is retained to differentiate between "local stop waiting" and "CLI received cancellation".
            logger.debug(undefined, "Workspace model request cancellation notification failed", {
              operationId,
              workspaceKey: resolveWorkspaceKey(params),
              error: error instanceof Error ? error.message : String(error),
            });
          });
      };
      params.signal?.addEventListener("abort", cancel, { once: true });
      try {
        return await client.request(
          pixcodeProtocolMethods.workspaceGenerateText,
          {
            workspace: buildWorkspaceRef(params),
            selection: params.selection,
            ...(params.prompt ? { prompt: params.prompt } : {}),
            ...(params.messages ? { messages: params.messages } : {}),
            ...(params.tools ? { tools: params.tools } : {}),
            querySource: params.querySource,
            ...(params.maxOutputTokens ? { maxOutputTokens: params.maxOutputTokens } : {}),
            ...(operationId ? { operationId } : {}),
          },
          pixcodeWorkspaceGenerateTextResultSchema,
          // When timeoutMs is not passed, the protocol client defaults to a timeout of 3 minutes, which will cause long requests to the thinking model.
          // It is triggered before the caller's own deadline, and is misjudged to be stale by onRequestTimeout and kills the process.
          // When the caller explicitly passes in requestTimeoutMs (self deadline + cancel buffering), it shall prevail.
          {
            signal: params.signal,
            ...(params.requestTimeoutMs ? { timeoutMs: params.requestTimeoutMs } : {}),
          },
        );
      } finally {
        params.signal?.removeEventListener("abort", cancel);
      }
    },

    async testModelConnectivity(params: PixCodeAgentTestModelConnectivityParams) {
      const client = await getClient(params);
      await ensureAccountProviderConfigSynced({
        client,
        reason: "provider_test_model_connectivity",
        workspace: params,
        refreshRegistry: true,
      });
      return client.request(
        pixcodeProtocolMethods.providerTestModelConnectivity,
        {
          workspace: buildWorkspaceRef(params),
          selection: params.selection,
        },
        pixcodeProviderTestModelConnectivityResultSchema,
        { signal: params.signal },
      );
    },

    async sendPrompt(params: PixCodeAgentSendPromptParams) {
      const startedAt = Date.now();
      const client = await getClient(params);
      await ensureAccountProviderConfigSynced({
        client,
        reason: "session_send",
        workspace: params,
        refreshRegistry: true,
      });
      const sessionTraceId = params.sessionTraceId?.trim() || getSessionTraceId(params);
      const logTraceId = sessionTraceId ?? params.inputId;
      const browserAmbientContext =
        params.browserAmbientContext ??
        (await collectBrowserAmbientContext(options?.browserControlExecutor, {
          sessionId: params.sessionId,
          workspacePath: params.workspacePath,
          ...(params.workspaceIdentity ? { workspaceIdentity: params.workspaceIdentity } : {}),
          ...(params.remoteSessionId ? { remoteSessionId: params.remoteSessionId } : {}),
          ...(params.clientMode ? { clientMode: params.clientMode } : {}),
        }));
      const protocolParams: PixCodeAgentSendPromptParams = {
        ...params,
        ...(browserAmbientContext ? { browserAmbientContext } : {}),
      };
      logger.info(logTraceId, "PixCode Agent session/send start", {
        attachmentCount: params.attachments?.length ?? 0,
        hasBrowserAmbientContext: browserAmbientContext !== undefined,
        inputId: params.inputId,
        queryId: params.queryId ?? null,
        sessionId: params.sessionId,
        sessionTraceId: sessionTraceId ?? null,
        textLength: params.content.length,
        workspaceKey: resolveWorkspaceKey(params),
        workspacePath: params.workspacePath,
      });
      try {
        const result = await client.request(
          pixcodeProtocolMethods.sessionSend,
          buildSessionSendParams(protocolParams),
          pixcodeSessionSendResultSchema,
        );
        logger.info(logTraceId, "PixCode Agent session/send ACK", {
          durationMs: Date.now() - startedAt,
          inputId: params.inputId,
          queryId: params.queryId ?? null,
          sessionId: params.sessionId,
          sessionTraceId: sessionTraceId ?? null,
          workspaceKey: resolveWorkspaceKey(params),
          workspacePath: params.workspacePath,
        });
        return result;
      } catch (error) {
        // When the old CLI rejects the basis, strip retry will readmit the old model before async resolution.
        // An explicit failure must precede optional field compatibility processing; the first schema rejection has not yet accepted the input.
        if (
          protocolParams.modelSelectionBasis &&
          getUnrecognizedTopLevelKeys(error).includes("modelSelectionBasis")
        ) {
          throw new PixCodeAgentModelSelectionBasisUnsupportedError(error);
        }
        const compatFields = getSessionSendCompatFields(error);
        if (compatFields.length > 0) {
          logger.warn(
            logTraceId,
            "PixCode Agent session/send hits new and old protocol compatibility retry",
            {
              compatFields,
              durationMs: Date.now() - startedAt,
              sessionId: params.sessionId,
              workspaceKey: resolveWorkspaceKey(params),
              workspacePath: params.workspacePath,
            },
          );
          const result = await client.request(
            pixcodeProtocolMethods.sessionSend,
            buildSessionSendParams(protocolParams, new Set(compatFields)),
            pixcodeSessionSendResultSchema,
          );
          return result;
        }
        logger.warn(logTraceId, "PixCode Agent session/send failed", {
          durationMs: Date.now() - startedAt,
          error: error instanceof Error ? error.message : String(error),
          inputId: params.inputId,
          queryId: params.queryId ?? null,
          sessionId: params.sessionId,
          sessionTraceId: sessionTraceId ?? null,
          workspaceKey: resolveWorkspaceKey(params),
          workspacePath: params.workspacePath,
        });
        throw error;
      }
    },

    async compactSession(params: PixCodeAgentCompactParams) {
      const startedAt = Date.now();
      const client = await getClient(params);
      const sessionTraceId = getSessionTraceId(params);
      logger.info(sessionTraceId ?? params.inputId, "PixCode Protocol session/compact start", {
        inputId: params.inputId,
        sessionId: params.sessionId,
        workspaceKey: resolveWorkspaceKey(params),
        workspacePath: params.workspacePath,
      });
      try {
        const result = await client.request(
          pixcodeProtocolMethods.sessionCompact,
          buildSessionCompactParams(params),
          pixcodeSessionCompactResultSchema,
          {
            // The compact model maintenance state may enter a minute-level window; what is relaxed here is the ACK boundary.
            // The final state is still pushed by the session timeline/snapshot and cannot be regarded as a synchronous compact result.
            timeoutMs: SESSION_COMPACT_REQUEST_TIMEOUT_MS,
          },
        );
        logger.info(sessionTraceId ?? params.inputId, "PixCode Protocol session/compact ACK", {
          durationMs: Date.now() - startedAt,
          inputId: params.inputId,
          sessionId: params.sessionId,
          workspaceKey: resolveWorkspaceKey(params),
          workspacePath: params.workspacePath,
        });
        return result;
      } catch (error) {
        logger.warn(sessionTraceId ?? params.inputId, "PixCode Protocol session/compact failed", {
          durationMs: Date.now() - startedAt,
          error: error instanceof Error ? error.message : String(error),
          inputId: params.inputId,
          sessionId: params.sessionId,
          workspaceKey: resolveWorkspaceKey(params),
          workspacePath: params.workspacePath,
        });
        throw error;
      }
    },

    async goalSession(params: PixCodeAgentGoalParams) {
      const startedAt = Date.now();
      const client = await getClient(params);
      logger.info(params.inputId, "Start requesting PixCode Protocol session/goal", {
        action: params.action,
        hasObjective: Boolean(params.objective?.trim()),
        sessionId: params.sessionId,
        workspaceKey: resolveWorkspaceKey(params),
        workspacePath: params.workspacePath,
      });
      try {
        const result = await client.request(
          pixcodeProtocolMethods.sessionGoal,
          {
            sessionId: params.sessionId,
            inputId: params.inputId,
            action: params.action,
            objective: params.objective,
            expectedRevision: params.expectedRevision,
          },
          pixcodeSessionGoalResultSchema,
        );
        logger.info(params.inputId, "PixCode Protocol session/goal completed", {
          action: params.action,
          durationMs: Date.now() - startedAt,
          messageCount: result.snapshot.messages.length,
          responseLength: result.response?.length ?? 0,
          sessionId: params.sessionId,
          startedTurn: result.startedTurn,
          status: result.snapshot.session.status,
          workspaceKey: resolveWorkspaceKey(params),
          workspacePath: params.workspacePath,
        });
        return result;
      } catch (error) {
        logger.warn(params.inputId, "PixCode Protocol session/goal failed", {
          action: params.action,
          durationMs: Date.now() - startedAt,
          message: error instanceof Error ? error.message : String(error),
          sessionId: params.sessionId,
          workspaceKey: resolveWorkspaceKey(params),
          workspacePath: params.workspacePath,
        });
        throw error;
      }
    },

    async closeSession(
      params: PixCodeAgentSessionTarget & {
        expectedPersistence?: "deferred" | "immediate";
      },
    ): Promise<boolean> {
      const client = await getClient(params);
      const result = await client.request(
        pixcodeProtocolMethods.sessionClose,
        {
          sessionId: params.sessionId,
          ...(params.expectedPersistence
            ? { expectedPersistence: params.expectedPersistence }
            : {}),
        },
        pixcodeSessionCloseResultSchema,
      );
      // Compatible with Agents that have not yet returned a closed field, but have successfully performed a normal close.
      return result.closed ?? true;
    },

    async releaseSessionsUnderDirectory(params) {
      // The CLI is never pulled for uninstallation: there are no resident sessions when there are no processes.
      const client = processManager.getExistingClient(params);
      if (!client || client.isDisposed) return { released: [], busy: [] };
      return await client.request(
        pixcodeProtocolMethods.sessionReleaseUnderDirectory,
        { directory: params.directory },
        pixcodeSessionReleaseUnderDirectoryResultSchema,
      );
    },

    async queryCommandResult(params) {
      // Command results are CLI facts; pulled up read-only when the process has exited, to read the persistent command record.
      const client = await getReadOnlyClient(params);
      const result = await client.request(
        V4_METHODS.commandsQuery,
        commandsQueryParamsSchema.parse({ commands: [params.key] }),
        commandsQueryResultSchema,
      );
      return result.results[0]?.result ?? "unknown";
    },

    async setModel(params: PixCodeAgentSetModelParams) {
      const startedAt = Date.now();
      const client = await getClient(params);
      logger.info(undefined, "Start requesting PixCode Protocol session/setModel", {
        expectedRevision: params.expectedRevision ?? null,
        persistAsWorkspaceLastUsed: params.persistAsWorkspaceLastUsed ?? null,
        requestedModel: formatModelSelectionForLog(params.model),
        sessionId: params.sessionId,
        workspaceKey: resolveWorkspaceKey(params),
        workspacePath: params.workspacePath,
      });
      try {
        const snapshot = await client.request(
          pixcodeProtocolMethods.sessionSetModel,
          {
            sessionId: params.sessionId,
            model: params.model,
            expectedRevision: params.expectedRevision,
            persistAsWorkspaceLastUsed: params.persistAsWorkspaceLastUsed,
          },
          pixcodeSessionStateSnapshotSchema,
        );
        logger.info(undefined, "PixCode Protocol session/setModel completed", {
          durationMs: Date.now() - startedAt,
          requestedModel: formatModelSelectionForLog(params.model),
          sessionId: params.sessionId,
          snapshotModel: formatModelSelectionForLog(snapshot.settings.model.current),
          workspaceKey: resolveWorkspaceKey(params),
          workspacePath: params.workspacePath,
        });
        return snapshot;
      } catch (error) {
        logger.warn(undefined, "PixCode Protocol session/setModel failed", {
          durationMs: Date.now() - startedAt,
          message: error instanceof Error ? error.message : String(error),
          requestedModel: formatModelSelectionForLog(params.model),
          sessionId: params.sessionId,
          workspaceKey: resolveWorkspaceKey(params),
          workspacePath: params.workspacePath,
        });
        throw error;
      }
    },

    async setThoughtLevel(params: PixCodeAgentSetThoughtLevelParams) {
      const client = await getClient(params);
      const snapshot = await client.request(
        pixcodeProtocolMethods.sessionSetThoughtLevel,
        {
          sessionId: params.sessionId,
          thoughtLevel: params.thoughtLevel,
          expectedRevision: params.expectedRevision,
          persistAsWorkspaceLastUsed: params.persistAsWorkspaceLastUsed,
        },
        pixcodeSessionStateSnapshotSchema,
      );
      return snapshot;
    },

    async setMode(params: PixCodeAgentSetModeParams) {
      const client = await getClient(params);
      return client.request(
        pixcodeProtocolMethods.sessionSetMode,
        {
          sessionId: params.sessionId,
          mode: params.mode,
          expectedRevision: params.expectedRevision,
        },
        pixcodeSessionStateSnapshotSchema,
      );
    },

    async respondSessionRuntimePreferences(
      params: PixCodeAgentRespondSessionRuntimePreferencesParams,
    ): Promise<void> {
      const pending = takePendingSessionRuntimePreferences(params.requestId);
      if (!pending) {
        logger.warn(undefined, "Runtime preferences response cannot find pending request", {
          event: "pixcode_agent.runtime_preferences.response_without_pending",
          module: "services.pixcode_agent",
          requestId: params.requestId,
        });
        throw new Error(
          `PixCode session runtime preferences request not found: ${params.requestId}`,
        );
      }
      const responseContext = {
        event: "pixcode_agent.runtime_preferences.host_response_received",
        module: "services.pixcode_agent",
        requestId: params.requestId,
        scope: pending.request.scope,
        sessionId: pending.request.sessionId,
        workspaceKey: pending.workspaceKey,
      };
      if (params.resolution.status === "failed") {
        logger.warn(undefined, "Host failed to return runtime preferences", {
          ...responseContext,
          error: params.resolution.message,
        });
        await pending.client.respondError(pending.protocolRequestId, {
          code: -32603,
          message: params.resolution.message,
        });
        return;
      }
      let preferences: PixCodeSessionRuntimePreferencesResult;
      try {
        preferences = pixcodeSessionRuntimePreferencesResultSchema.parse(
          params.resolution.preferences,
        );
        // App control capabilities belong to the current Host assembly and cannot be claimed by externally configured responders.
        preferences.appControlEnabled = Boolean(options?.resolveAppControlService?.());
        // The remote organization state is read by the remote Host; the client settings return packet cannot overwrite the local directory facts.
        if (
          pending.request.scope === "runtime-materialization" &&
          options?.resolveSessionDirectories
        ) {
          preferences.additionalDirectories = await resolveSessionDirectories(
            { ...pending.workspace, sessionId: pending.request.sessionId },
            pending.request.directorySessionId,
          );
        }
      } catch (error) {
        logger.warn(undefined, "The format of Host's return runtime preference is illegal.", {
          ...responseContext,
          error: error instanceof Error ? error.message : String(error),
        });
        await pending.client.respondError(pending.protocolRequestId, {
          code: -32603,
          message: error instanceof Error ? error.message : String(error),
        });
        return;
      }
      // Failure to send indicates that the transport is closed and cannot be misjudged as preference verification failure and sending a second response.
      await pending.client.respond(pending.protocolRequestId, preferences);
      logger.info(undefined, "Runtime preference response returned to Agent", responseContext);
    },

    onDynamicWorkspaceProviderRuntimeHeadersCancelled(params: PixCodeAgentWorkspaceTarget) {
      const key = resolveWorkspaceKey(params);
      let emitter = providerRuntimeHeadersCancelledEmitters.get(key);
      if (!emitter) {
        emitter = new Emitter<PixCodeProviderRuntimeHeadersCancelled>();
        providerRuntimeHeadersCancelledEmitters.set(key, emitter);
      }
      return emitter.event;
    },

    onDynamicSessionRuntimePreferencesRequest() {
      return (listener) => {
        const disposable = sessionRuntimePreferencesRequestEmitter.event(listener);
        for (const pending of pendingSessionRuntimePreferences.values()) {
          listener(pending.request);
        }
        return disposable;
      };
    },

    async respondProviderRuntimeHeaders(
      params: PixCodeAgentRespondProviderRuntimeHeadersParams,
    ): Promise<void> {
      const key = providerRuntimeHeadersRequestKey(params);
      const pending = pendingProviderRuntimeHeaders.get(key);
      if (!pending) {
        throw new Error(`PixCode provider runtime headers request not found: ${params.requestId}`);
      }
      if (!pending.interactionRequired) {
        throw new Error("Provider runtime headers request does not require interaction");
      }
      if (pending.responding) {
        throw new Error(
          `PixCode provider runtime headers response already pending: ${params.requestId}`,
        );
      }
      // Pending cannot be deleted before waiting for account IO, otherwise the newly merged cancellation notification cannot find the request;
      // Preserves identity until resolution is complete, while avoiding duplicate responses from two consumers of workspace/session.
      pending.responding = true;
      if (!params.response.headersApplied) {
        pendingProviderRuntimeHeaders.delete(key);
        await pending.client.respond(pending.protocolRequestId, {
          headersApplied: false,
          ...(params.response.errorMessage ? { errorMessage: params.response.errorMessage } : {}),
        });
        return;
      }
      let accountRequestAuth: AccountRequestAuthMaterial | undefined;
      try {
        accountRequestAuth = await resolveAccountRequestAuth(pending.request);
      } catch (error) {
        if (pendingProviderRuntimeHeaders.get(key) !== pending) return;
        pendingProviderRuntimeHeaders.delete(key);
        logger.warn(undefined, "PixCode provider runtime headers application failed", {
          modelId: pending.request.modelSelection.modelId,
          providerId: pending.request.providerId,
          requestId: pending.request.requestId,
          sessionId: pending.request.sessionId,
          error: error instanceof Error ? error.message : String(error),
          workspaceKey: resolveWorkspaceKey(pending.request.workspace),
        });
        await pending.client.respond(pending.protocolRequestId, {
          headersApplied: false,
          errorMessage: error instanceof Error ? error.message : String(error),
        });
        return;
      }
      if (pendingProviderRuntimeHeaders.get(key) !== pending) return;
      pendingProviderRuntimeHeaders.delete(key);
      const requestHeaders = {
        ...accountRequestAuth?.headers,
      };
      Object.assign(
        requestHeaders,
        allowRequestVerificationHeaders(params.response.runtimeProviderHeaders ?? {}),
      );
      const requestAuth =
        accountRequestAuth?.apiKey || Object.keys(requestHeaders).length > 0
          ? {
              ...(accountRequestAuth?.apiKey ? { apiKey: accountRequestAuth.apiKey } : {}),
              ...(accountRequestAuth?.apiKeyId ? { apiKeyId: accountRequestAuth.apiKeyId } : {}),
              ...(accountRequestAuth?.accountScope
                ? { accountScope: accountRequestAuth.accountScope }
                : {}),
              ...(Object.keys(requestHeaders).length > 0 ? { headers: requestHeaders } : {}),
            }
          : undefined;
      await pending.client.respond(
        pending.protocolRequestId,
        requestAuth
          ? { headersApplied: true, requestAuth }
          : { headersApplied: false, errorMessage: "Provider request auth is missing" },
      );
      const logContext = {
        modelId: pending.request.modelSelection.modelId,
        providerId: pending.request.providerId,
        requestId: pending.request.requestId,
        sessionId: pending.request.sessionId,
        ...(params.response.errorMessage ? { error: params.response.errorMessage } : {}),
        workspaceKey: resolveWorkspaceKey(pending.request.workspace),
      };
      if (requestAuth) {
        logger.info(undefined, "PixCode provider runtime headers applied", logContext);
      } else {
        logger.warn(undefined, "PixCode provider runtime headers application failed", logContext);
      }
    },

    onDynamicProviderRuntimeHeadersRequest(params: PixCodeAgentSessionTarget) {
      const emitter = getSessionEmitter(params);
      return (listener) => {
        const disposable = emitter.event((event) => {
          if (event.type !== "providerRuntimeHeaders.request") {
            return;
          }
          listener(event.request);
        });
        // Reason for the bug: Draft will first start turn and then bind the new sessionId to the React pane;
        // Provider runtime headers request may be earlier than pane's live subscription, the old implementation only fire event,
        // As a result, although the request remains in the pending map, the request verification consumer will never receive it, and the real model request cannot be sent.
        // You must first register the live listener, and then submit the pending request of the current session, sealing the front and back windows.
        const pendingSessionPrefix = `${sessionEventKey(params)}\u0000`;
        for (const [key, pending] of pendingProviderRuntimeHeaders) {
          if (
            key.startsWith(pendingSessionPrefix) &&
            pending.interactionRequired &&
            !pending.responding
          ) {
            listener(pending.request);
          }
        }
        return disposable;
      };
    },

    onDynamicWorkspaceProviderRuntimeHeadersRequest(params: PixCodeAgentWorkspaceTarget) {
      const emitter = getProviderRuntimeHeadersWorkspaceEmitter(params);
      return (listener) => {
        const disposable = emitter.event((request) => {
          listener(request);
        });
        // Bug reason (2026-08-16 web remote control stuck): session-level entry requires the subscriber to know the sessionId.
        // The session created by web remote control does not have any pane on the desktop, no one subscribes to it on the desktop side, and the headers request
        // Forever stuck in pending. Workspace-level subscriptions have the same semantics as session-level subscriptions: register the live listener first,
        // Then press the workspaceKey prefix to add pending to seal the window where the request arrives before the subscription;
        // Isolation is based on workspaceKey (identity takes precedence), and it is prohibited to send requests to remote workspaces with the same path to each other.
        const pendingWorkspacePrefix = `${resolveWorkspaceKey(params)}\u0000`;
        for (const [key, pending] of pendingProviderRuntimeHeaders) {
          if (
            key.startsWith(pendingWorkspacePrefix) &&
            pending.interactionRequired &&
            !pending.responding
          ) {
            listener(pending.request);
          }
        }
        return disposable;
      };
    },

    onDynamicSessionEvent(params: PixCodeAgentSessionSubscribeParams) {
      const emitter = getSessionEmitter(params);
      return (listener) => {
        // The scope of canceled / retryTimer is a single subscriber: the caller cancels its own retry when dispose,
        // Does not affect other subscribers on the shared emitter.
        let cancelled = false;
        let retryTimer: ReturnType<typeof setTimeout> | undefined;
        let subscriptionReady = false;
        const pendingLiveEvents: PixCodeAgentServiceEvent[] = [];
        const deliveredEventIds = new Set<string>();
        const deliveredEventIdOrder: string[] = [];
        const eventCoalescer =
          params.eventCoalescing?.mode === "background-summary"
            ? createBackgroundSessionEventCoalescer({
                emit: listener,
                flushDelayMs: params.eventCoalescing.intervalMs,
              })
            : null;

        const deliverToListener = (event: PixCodeAgentServiceEvent): void => {
          if (cancelled) {
            return;
          }
          if (event.type === "session.event") {
            const firstDelivery = rememberBoundedEventId(
              deliveredEventIds,
              deliveredEventIdOrder,
              event.event.eventId,
            );
            if (!firstDelivery) {
              return;
            }
          }
          // Performance optimization: background tasks only need low-frequency summaries, and token/progress of invisible tasks cannot be allowed
          // Wake up the renderer at the same frequency; active subscription does not have eventCoalescing and still maintains real-time continuous.
          if (eventCoalescer) {
            eventCoalescer.accept(event);
            return;
          }
          listener(event);
        };

        const releaseBufferedLiveEvents = (): void => {
          if (subscriptionReady) {
            return;
          }
          subscriptionReady = true;
          const bufferedEvents = pendingLiveEvents.splice(0);
          for (const event of bufferedEvents) {
            deliverToListener(event);
          }
        };

        const subscription = emitter.event((event) => {
          if (cancelled) {
            return;
          }
          if (!subscriptionReady) {
            pendingLiveEvents.push(event);
            return;
          }
          deliverToListener(event);
        });

        const establishSubscription = async (attempt: number): Promise<void> => {
          if (cancelled) {
            return;
          }
          try {
            const client = await getReadOnlyClient(params);
            if (cancelled) {
              return;
            }
            const result = await client.request(
              pixcodeProtocolMethods.sessionSubscribe,
              {
                sessionId: params.sessionId,
                deliveryKind: params.deliveryKind,
                afterSeq: params.afterSeq,
                includeSnapshot: params.includeSnapshot ?? false,
              },
              pixcodeSessionSubscribeResultSchema,
            );
            if (cancelled) {
              return;
            }
            const replayEvents = result.events
              .map((event) => normalizeSessionEventSeq(params, event))
              .sort((left, right) => left.seq - right.seq || left.timestamp - right.timestamp);
            // session/subscribe returns the current subscriber's own replay gap.
            // replay cannot fire to the shared emitter: historical events will be re-broadcast to other live subscribers.
            // Causes the completed tools in the UI timeline to be inserted back after the current model output.
            for (const event of replayEvents) {
              deliverToListener({ type: "session.event", event });
            }
            if (result.snapshot) {
              deliverToListener({
                type: "snapshot",
                snapshot: result.snapshot,
              });
            }
            releaseBufferedLiveEvents();
          } catch (error) {
            if (cancelled) {
              return;
            }
            if (attempt >= SESSION_SUBSCRIBE_MAX_ATTEMPTS - 1) {
              // When there is a complete failure, use warn to make the problem observable instead of silently failing.
              console.warn(
                formatLogPrefix("pixcode-agent", process.pid),
                "Session subscription establishment failed. The maximum number of retries has been reached. Give up.",
                {
                  sessionId: params.sessionId,
                  workspaceKey: resolveWorkspaceKey(params),
                  attempts: attempt + 1,
                  message: error instanceof Error ? error.message : String(error),
                },
              );
              // After the subscription fails, the live event will no longer be suppressed indefinitely; at this time, there is no replay authority to fill the hole, and the continuous stream can only be restored.
              releaseBufferedLiveEvents();
              return;
            }
            const delay = Math.min(
              SESSION_SUBSCRIBE_RETRY_BASE_DELAY_MS * 2 ** attempt,
              SESSION_SUBSCRIBE_RETRY_MAX_DELAY_MS,
            );
            retryTimer = setTimeout(() => {
              retryTimer = undefined;
              void establishSubscription(attempt + 1);
            }, delay);
          }
        };

        void establishSubscription(0);

        return {
          dispose() {
            cancelled = true;
            if (retryTimer) {
              clearTimeout(retryTimer);
              retryTimer = undefined;
            }
            pendingLiveEvents.length = 0;
            eventCoalescer?.dispose();
            subscription.dispose();
          },
        };
      };
    },

    // ── v4 conversation channel (vertical cut): host only does transparent transmission and does not leave any business status ──

    async helloConversationV4() {
      return {
        kind: "hello" as const,
        protocolVersion: V4_WIRE_PROTOCOL_VERSION,
        connectionId: v4ConnectionId,
        clientMode: "desktop-continuous" as const,
        deliveryProfile: "continuous" as const,
        serverTime: Date.now(),
        capabilities: {
          nativeDialogs: true,
          localTerminal: true,
          binaryFrames: false,
          compression: "none" as const,
          workspaceHookReview: true,
          independentPlanState: true,
          genUiContext: true,
          // The same capability set as hello in connection scope: directly connected to the host internal consumer of base service
          // It can also receive `workflowRun.*` increments (whether it is received or not is determined by its own clientHello).
          workflowRunDeltas: true,
          historyFirst: true,
          residentRowsRange: true,
        },
        auth: {},
      };
    },

    async initializeConversationV4(rawClientHello) {
      clientHelloSchema.parse(rawClientHello);
    },

    async setConnectionFlowStateV4(params: PixCodeAgentConnectionFlowParams) {
      const trusted = readTrustedPixCodeAgentV4Connection(params);
      if (!trusted) throw new Error("fault.connection.flowControlUntrusted");
      const client = await getReadOnlyClient(params);
      await client.request(
        V4_METHODS.connectionFlow,
        { connectionId: trusted.connectionId, state: params.state },
        v4ConnectionFlowResultSchema,
      );
    },

    async subscribeConversationV4(params: PixCodeAgentConversationSubscribeParams) {
      const subscribeStartedAt = performance.now();
      const existingClient = processManager.getExistingClient(params);
      const cliProcessState: "reused" | "spawned" =
        existingClient && !existingClient.isDisposed ? "reused" : "spawned";
      const cliBootstrapStartedAt = performance.now();
      // The history topic is a read-only source of truth after clicking on the task list. If provider/model is not configured, reuse it
      // The model implements access control. Although the list can appear, it cannot be opened after clicking; subscription only starts the CLI and does not improve writing capabilities.
      const client = await getReadOnlyClient(params);
      const cliBootstrapMs =
        cliProcessState === "spawned"
          ? Math.max(0, Math.round(performance.now() - cliBootstrapStartedAt))
          : undefined;
      // A conversation cold subscription will restore the historical Session directly inside the CLI and publish the first frame immediately.
      // If Account Config has not yet arrived, the first frame will be parsed according to the Registry lacking Account Overlay; here only the
      // Account Config sequence barrier does not increase model execution permissions. PixCode Built-in / Personal is still maintained by Worker.
      const providerRegistryStartedAt = performance.now();
      await ensureAccountProviderConfigSynced({
        client,
        reason: "conversation_subscribe",
        workspace: params,
        refreshRegistry: true,
      });
      const providerRegistrySyncMs = Math.max(
        0,
        Math.round(performance.now() - providerRegistryStartedAt),
      );
      const connection = resolveV4Connection(params);
      const historyFirst = connection.historyFirst === true && (await supportsHistoryFirst(client));
      const topic = conversationTopic(params.sessionId);
      const taskMetaStartedAt = performance.now();
      const resumeThoughtLevel = await automationTaskIndexRepo
        .getTaskMeta({
          workspacePath: params.workspacePath,
          workspaceIdentity: params.workspaceIdentity,
          taskId: params.sessionId,
        })
        .then((meta) => meta?.thoughtLevel?.trim() || undefined)
        .catch((error) => {
          // desktop-continuous of V4 Cold subscription bypass task adapter,old session No
          // Agent durable selection also loses the task-local thought. Index read failures still allow read-only recovery.
          logger.warn(
            undefined,
            "Failed to read V4 cold resume thought hint, continue without hint subscription",
            {
              error: error instanceof Error ? error.message : String(error),
              event: "v4.conversation.subscribe.resume_thought_hint_failed",
              sessionId: params.sessionId,
              workspaceIdentity: params.workspaceIdentity ?? null,
              workspaceKey: resolveWorkspaceKey(params),
              workspacePath: params.workspacePath,
            },
          );
          return undefined;
        });
      const additionalDirectories = await readSessionDirectories(client, params);
      const taskMetaReadMs = Math.max(0, Math.round(performance.now() - taskMetaStartedAt));
      const cliRequestStartedAt = performance.now();
      const result = await client.request(
        V4_METHODS.conversationSubscribe,
        {
          topic,
          connectionId: connection.connectionId,
          clientMode: connection.clientMode,
          // Trust bits of the same family as clientMode (10 §3.1): only injected here from the connection's clientHello.
          // Absent is the CLI. Press the old consumer to send the whole key patch, and cut it to the old world first - resubscription, recovery, mobile phone
          // Relay attachment all uses this subscribe, so just write it all here.
          ...(connection.workflowRunDeltas === true ? { workflowRunDeltas: true } : {}),
          ...(connection.pluginDiscoveryUi && (await supportsPluginDiscoveryUi(client))
            ? { pluginDiscoveryUi: true }
            : {}),
          ...(historyFirst
            ? {
                historyFirst: true,
                ...(params.retryInitialization
                  ? { retryInitialization: params.retryInitialization }
                  : {}),
              }
            : {}),
          // Root cause of the bug: cold subscription only passed sessionId in the past, and CLI could only infer from historical session.path
          // workspace identity; the path may have been overwritten by path.resolve. The current attachment is the authoritative source.
          workspace: buildWorkspaceRef(params),
          ...(resumeThoughtLevel ? { resumeThoughtLevel } : {}),
          ...(additionalDirectories !== undefined ? { additionalDirectories } : {}),
          ...(params.base ? { base: params.base } : {}),
          ...(params.visibility ? { visibility: params.visibility } : {}),
        },
        v4ConversationSubscribeResultSchema,
      );
      const cliRequestMs = Math.max(0, Math.round(performance.now() - cliRequestStartedAt));
      const hostPrepareMs = Math.max(0, Math.round(cliRequestStartedAt - subscribeStartedAt));
      const openTiming = {
        ...(result.ack.openTiming ? result.ack.openTiming : {}),
        version: 1 as const,
        hostPrepareMs,
        ...(cliBootstrapMs !== undefined ? { cliBootstrapMs } : {}),
        cliProcessState,
        providerRegistrySyncMs,
        taskMetaReadMs,
        cliRequestMs,
      };
      rememberV4SubscriptionRoute(
        params,
        topic,
        result.ack.subscriptionId,
        connection.connectionId,
      );
      return {
        ...result,
        ack: {
          ...result.ack,
          openTiming,
        },
      };
    },

    async unsubscribeConversationV4(params: PixCodeAgentConversationUnsubscribeParams) {
      await unsubscribeV4Route(params, "conversation/");
    },

    async resyncConversationV4(params: PixCodeAgentConversationResyncParams) {
      return resyncV4Route(params, "conversation/");
    },

    async sendConversationCommandV4(params: PixCodeAgentConversationCommandParams) {
      const ttft =
        !params.workspaceIdentity?.trim() &&
        !params.remoteSessionId &&
        (readTrustedPixCodeAgentV4Connection(params)?.clientMode ??
          params.clientMode ??
          "desktop-continuous") === "desktop-continuous"
          ? params.envelope.ttft
          : undefined;
      const logStage = (phase: string, status: string, at: number, durationMs?: number) => {
        if (!ttft) return;
        try {
          logger.info(undefined, "[ttft]", {
            event: "ttft.phase",
            observationId: ttft.observationId,
            commandId: params.envelope.commandId,
            sessionId: params.envelope.sessionId,
            phase,
            status,
            source: "host",
            at,
            durationMs,
            pid: process.pid,
          });
        } catch {
          /* Observation failure does not change the command verdict. */
        }
      };
      const measure = async <T>(phase: string, operation: () => Promise<T>): Promise<T> => {
        if (!ttft) return operation();
        const start = performance.timeOrigin + performance.now();
        logStage(phase, "started", start);
        try {
          const result = await operation();
          const end = performance.timeOrigin + performance.now();
          logStage(phase, "completed", end, end - start);
          return result;
        } catch (error) {
          const end = performance.timeOrigin + performance.now();
          logStage(phase, "failed", end, end - start);
          throw error;
        }
      };
      const client = await measure("host.runtime", () => getClient(params));
      // The legacy event mirror has no protocol-level completion callback. Every UI resolution
      // arrives as a V4 resolveInteraction command; prune the permission/elicitation mirrors here
      // so handled interactions do not stay in memory for the runtime's lifetime.
      if (params.envelope.type === "resolveInteraction" && params.envelope.sessionId) {
        const payload = params.envelope.payload as { interactionId?: unknown } | null | undefined;
        const interactionId =
          typeof payload?.interactionId === "string" ? payload.interactionId : null;
        if (interactionId) {
          const key = permissionRequestKey({
            workspacePath: params.workspacePath,
            ...(params.workspaceIdentity ? { workspaceIdentity: params.workspaceIdentity } : {}),
            sessionId: params.envelope.sessionId,
            requestId: interactionId,
          });
          pendingPermissions.delete(key);
          pendingUserInputs.delete(key);
        }
      }
      // The new Host may connect to the old CLI; check the execution side first to avoid executing user input after z.object is silently discarded.
      const genUiContext = (params.envelope.payload as { genUiContext?: unknown } | null)
        ?.genUiContext;
      if (
        params.envelope.type === "sendText" &&
        Array.isArray(genUiContext) &&
        genUiContext.length > 0
      ) {
        await ensureGenUiContextSupport(client);
      }
      const planPayload = params.envelope.payload as {
        planEnabled?: boolean;
        config?: { planEnabled?: boolean };
        firstInput?: { planEnabled?: boolean };
      };
      if (
        planPayload.planEnabled ||
        planPayload.config?.planEnabled ||
        planPayload.firstInput?.planEnabled
      ) {
        await measure("host.plan_support", () => ensureIndependentPlanSupport(client));
      }
      // The RPC facade will clear the top-level clientMode that the caller can forge, and then use the trusted carrier to inject the host
      // True; host internal adapter direct calls are still compatible with explicit clientMode.
      const commandClientMode =
        readTrustedPixCodeAgentV4Connection(params)?.clientMode ??
        params.clientMode ??
        "desktop-continuous";
      let envelope = {
        ...(await measure("host.envelope", () => buildConversationCommandEnvelope(params))),
        inputOrigin:
          commandClientMode === "web-remote-replayable"
            ? ("mobile" as const)
            : ("desktop" as const),
      };
      // A field with the same name from the UI is never an authorization; relay passes it through the downstream handshake. The old CLI has strict validation, and absence is safer than sending false.
      delete envelope.pluginDiscoveryUi;
      if (
        envelope.type === "createSession" &&
        envelope.payload &&
        typeof envelope.payload === "object"
      ) {
        const { pluginDiscoveryToolEnabled: _untrusted, ...payload } = envelope.payload as Record<
          string,
          unknown
        >;
        envelope.payload = payload;
      }
      if (
        readTrustedPixCodeAgentV4Connection(params)?.pluginDiscoveryUi &&
        (await supportsPluginDiscoveryUi(client))
      ) {
        // The preference controls the tool surface for the next input; the displayed confirmation card can still be completed or skipped to avoid getting the old wheel stuck after turning off the switch.
        if (
          latestAppRuntimePreferences?.pluginAutoRecommendationEnabled === true ||
          envelope.type === "resolveInteraction"
        ) {
          envelope.pluginDiscoveryUi = true;
        }
      }
      const highspeedPayload = envelope.payload as { highspeedMeta?: { ownerKey?: string } };
      if (highspeedPayload.highspeedMeta?.ownerKey && !(await supportsHighspeedCardOwner(client))) {
        // The old execution side strict schema will reject new fields; only the ownership will be stripped, and the current round of sending and acceleration materials will not be changed.
        const { ownerKey: _ownerKey, ...legacyMeta } = highspeedPayload.highspeedMeta;
        envelope = { ...envelope, payload: { ...highspeedPayload, highspeedMeta: legacyMeta } };
      }
      if (requiresProviderRegistryRefresh(envelope.type)) {
        await measure("host.provider_sync", () =>
          ensureAccountProviderConfigSynced({
            client,
            reason: "v4_command",
            workspace: params,
            refreshRegistry: true,
          }),
        );
      }
      // The first version of TTFT only allows local continuous on the trusted desktop, and mobile phone/remote transparent transmission cannot enable local observation.
      if (
        commandClientMode !== "desktop-continuous" ||
        params.workspaceIdentity?.trim() ||
        params.remoteSessionId
      ) {
        const { ttft: _ttft, ...withoutTtft } = envelope;
        envelope = withoutTtft;
      }
      if (envelope.type === "sendText" && envelope.sessionId) {
        const sessionId = envelope.sessionId;
        const payload = {
          ...commandPayloadSchemas.sendText.parse(envelope.payload),
          inputOrigin:
            commandClientMode === "web-remote-replayable"
              ? ("mobile" as const)
              : ("desktop" as const),
        };
        envelope = { ...envelope, payload };
        const browserAmbientContext = await measure("host.browser_context", () =>
          collectBrowserAmbientContext(options?.browserControlExecutor, {
            sessionId,
            workspacePath: params.workspacePath,
            ...(params.workspaceIdentity ? { workspaceIdentity: params.workspaceIdentity } : {}),
            ...(params.remoteSessionId ? { remoteSessionId: params.remoteSessionId } : {}),
            clientMode: commandClientMode,
          }),
        );
        if (browserAmbientContext) {
          envelope = {
            ...envelope,
            payload: { ...payload, browserAmbientContext },
          };
        }
      }
      if (envelope.type === "createSession") {
        const payload = commandPayloadSchemas.createSession.parse(envelope.payload);
        if (payload.sessionId) rememberClientTarget(client, params, payload.sessionId);
      }
      envelope = { ...envelope, ...coldResumeWorkspace(params) };
      // ACK round-trips can overlap with execution,diagnostic single-column and cannot be summed with the six,TTFT main phases.
      const ack: CommandAck = await measure("host.cli_ack", () =>
        client.request(V4_METHODS.command, envelope, commandAckSchema),
      );
      if (
        envelope.type === "forkAssistant" &&
        envelope.sessionId &&
        // The fork to the new worktree has the target cwd reserved by the Host before sending; the ACK can no longer be inherited by the parent directory and overwrite it.
        !commandPayloadSchemas.forkAssistant.parse(envelope.payload).targetCwd &&
        (ack.status === "accepted" || ack.status === "duplicate") &&
        ack.result?.type === "forkAssistant"
      ) {
        // Submitting the text does not mean that the Host organizational state has been written; wait for the ownership handover and then allow the interface to open immediately. If it fails, the same ACK can be replayed.
        await options?.prepareForkCreation?.({
          ...params,
          sessionId: ack.result.sessionId,
          parentSessionId: envelope.sessionId,
        });
      }
      // Prompt command in committed TurnStarted or committed WorkspaceHookReviewRequested
      // Any authority will return as soon as it arrives; manual review cannot occupy Host RPC, so continue to use the unified default
      // timeout/watchdog. Relaxing the deadline into the audit realm only masks the serial protocol queue deadlock.
      // Duplicate only proves that commandId has been processed before, but does not prove that its target is still the current session configuration.
      // When the old B command is replayed after the user has switched to C, the derived cache cannot be changed back to B through duplicate.
      return ack;
    },

    async queryConversationCommandsV4(params: PixCodeAgentCommandsQueryParams) {
      if (!readTrustedPixCodeAgentV4Connection(params)) {
        throw new Error("fault.command.queryConnectionUntrusted");
      }
      const query = commandsQueryParamsSchema.parse({
        commands: params.commands,
        ...(params.clock ? { clock: true } : {}),
      });
      const client = await getReadOnlyClient(params);
      return client.request(V4_METHODS.commandsQuery, query, commandsQueryResultSchema);
    },

    async attachmentBeginV4(params: PixCodeAgentAttachmentBeginParams) {
      const trusted = readTrustedPixCodeAgentV4Connection(params);
      if (!trusted) throw new Error("fault.attachment.connectionUntrusted");
      const client = await getClient(params);
      const wireParams = {
        ...coldResumeWorkspace(params),
        connectionId: trusted.connectionId,
        uploadId: params.uploadId,
        sessionId: params.sessionId,
        fileName: params.fileName,
        mime: params.mime,
        totalBytes: params.totalBytes,
        totalChunks: params.totalChunks,
        checksum: params.checksum,
      };
      assertV4AttachmentNdjsonEnvelope(V4_METHODS.attachmentBegin, wireParams);
      return client.request(V4_METHODS.attachmentBegin, wireParams, v4AttachmentBeginResultSchema);
    },

    async attachmentChunkV4(params: PixCodeAgentAttachmentChunkParams) {
      const trusted = readTrustedPixCodeAgentV4Connection(params);
      if (!trusted) throw new Error("fault.attachment.connectionUntrusted");
      const client = await getClient(params);
      const wireParams = {
        connectionId: trusted.connectionId,
        uploadId: params.uploadId,
        sessionId: params.sessionId,
        chunkIndex: params.chunkIndex,
        dataBase64: params.dataBase64,
      };
      assertV4AttachmentNdjsonEnvelope(V4_METHODS.attachmentChunk, wireParams);
      return client.request(V4_METHODS.attachmentChunk, wireParams, v4AttachmentChunkResultSchema);
    },

    async attachmentCommitV4(params: PixCodeAgentAttachmentTerminalParams) {
      const trusted = readTrustedPixCodeAgentV4Connection(params);
      if (!trusted) throw new Error("fault.attachment.connectionUntrusted");
      const client = await getClient(params);
      const wireParams = {
        connectionId: trusted.connectionId,
        uploadId: params.uploadId,
        sessionId: params.sessionId,
      };
      assertV4AttachmentNdjsonEnvelope(V4_METHODS.attachmentCommit, wireParams);
      return client.request(
        V4_METHODS.attachmentCommit,
        wireParams,
        v4AttachmentCommitResultSchema,
      );
    },

    async attachmentAbortV4(params: PixCodeAgentAttachmentTerminalParams) {
      const trusted = readTrustedPixCodeAgentV4Connection(params);
      if (!trusted) throw new Error("fault.attachment.connectionUntrusted");
      const client = await getClient(params);
      const wireParams = {
        connectionId: trusted.connectionId,
        uploadId: params.uploadId,
        sessionId: params.sessionId,
      };
      assertV4AttachmentNdjsonEnvelope(V4_METHODS.attachmentAbort, wireParams);
      await client.request(V4_METHODS.attachmentAbort, wireParams, v4AttachmentAbortResultSchema);
    },

    async attachmentReadV4(params: PixCodeAgentAttachmentReadParams) {
      if (!readTrustedPixCodeAgentV4Connection(params)) {
        throw new Error("fault.attachment.readConnectionUntrusted");
      }
      const wireParams = v4AttachmentReadParamsSchema.parse({
        ...coldResumeWorkspace(params),
        sessionId: params.sessionId,
        ref: params.ref,
        ...(params.target ? { target: params.target } : {}),
        ...(params.attachmentIndex !== undefined
          ? { attachmentIndex: params.attachmentIndex }
          : {}),
        offset: params.offset,
        limit: params.limit,
      });
      const client = await getReadOnlyClient(params);
      return client.request(V4_METHODS.attachmentRead, wireParams, v4AttachmentReadResultSchema);
    },

    async conversationAttachmentReadV4(params: PixCodeAgentConversationAttachmentReadParams) {
      if (!readTrustedPixCodeAgentV4Connection(params)) {
        throw new PixCodeAttachmentFaultError(
          PIXCODE_ATTACHMENT_FAULT_CODES.shareReadConnectionUntrusted,
        );
      }
      const wireParams = v4ConversationAttachmentReadParamsSchema.parse({
        ...coldResumeWorkspace(params),
        sessionId: params.sessionId,
        ref: params.ref,
        target: params.target,
        attachmentIndex: params.attachmentIndex,
        offset: params.offset,
        limit: params.limit,
      });
      const client = await getReadOnlyClient(params);
      return client.request(
        V4_METHODS.conversationAttachmentRead,
        wireParams,
        v4ConversationAttachmentReadResultSchema,
      );
    },

    async conversationAttachmentStatV4(params: PixCodeAgentConversationAttachmentStatParams) {
      if (!readTrustedPixCodeAgentV4Connection(params)) {
        throw new PixCodeAttachmentFaultError(
          PIXCODE_ATTACHMENT_FAULT_CODES.shareStatConnectionUntrusted,
        );
      }
      const wireParams = v4ConversationAttachmentStatParamsSchema.parse({
        ...coldResumeWorkspace(params),
        sessionId: params.sessionId,
        ref: params.ref,
        target: params.target,
        attachmentIndex: params.attachmentIndex,
      });
      const client = await getReadOnlyClient(params);
      return client.request(
        V4_METHODS.conversationAttachmentStat,
        wireParams,
        v4ConversationAttachmentStatResultSchema,
      );
    },

    async attachmentPreviewSourceV4(params: PixCodeAgentAttachmentPreviewSourceParams) {
      const trusted = readTrustedPixCodeAgentV4Connection(params);
      if (!trusted) throw new Error("fault.attachment.previewSourceConnectionUntrusted");
      if (trusted.clientMode !== "desktop-continuous" || params.remoteSessionId) {
        return { kind: "chunked" } as const;
      }
      const wireParams = v4AttachmentPreviewSourceParamsSchema.parse({
        ...coldResumeWorkspace(params),
        sessionId: params.sessionId,
        ref: params.ref,
        ...(params.target ? { target: params.target } : {}),
        ...(params.attachmentIndex !== undefined
          ? { attachmentIndex: params.attachmentIndex }
          : {}),
        clientMode: trusted.clientMode,
      });
      const client = await getReadOnlyClient(params);
      const source = await client.request(
        V4_METHODS.attachmentPreviewSource,
        wireParams,
        v4AttachmentPreviewSourceResultSchema,
      );
      if (source.kind !== "local_path") return source;
      if (!options?.authorizeLocalMediaPreviewPath) {
        throw new Error("fault.attachment.previewPathAuthorizationUnavailable");
      }
      return {
        ...source,
        path: await options.authorizeLocalMediaPreviewPath(source.path),
      };
    },

    // Row paging: read-only query transparent transmission (timeout retransmission is safe, no subscription status).
    async conversationRowsRangeV4(params: PixCodeAgentConversationRowsRangeParams) {
      const trusted = readTrustedPixCodeAgentV4Connection(params);
      if (!trusted) throw new Error("fault.conversation.rowsRangeConnectionUntrusted");
      const residentOnly = params.residency === "resident-only";
      const client = residentOnly
        ? await getResidentRowsClient(params)
        : await getReadOnlyClient(params);
      return client.request(
        V4_METHODS.conversationRowsRange,
        {
          ...coldResumeWorkspace(params),
          sessionId: params.sessionId,
          clientMode: trusted.clientMode,
          ...(params.beforeRowId !== undefined ? { beforeRowId: params.beforeRowId } : {}),
          limit: params.limit,
          ...(residentOnly ? { residency: "resident-only" as const } : {}),
        },
        v4ConversationRowsRangeResultSchema,
      );
    },

    // The read-only plan directory is transparently passed along the existing workspace attachment and no new runtime is created.
    async conversationPlansV4(params: PixCodeAgentConversationPlansParams) {
      const client = await getReadOnlyClient(params);
      return client.request(
        V4_METHODS.conversationPlans,
        { ...coldResumeWorkspace(params), sessionId: params.sessionId },
        v4ConversationPlansResultSchema,
      );
    },

    // Input prediction: read-only query; never pull up runtime for it (existing-only). Switch off, no operation,
    // The old CLI does not recognize methods and model failures are downgraded to empty results - ghost hint is a dispensable suggestion.
    async conversationInputPredictionV4(params: PixCodeAgentConversationInputPredictionParams) {
      if (!isRemoteInputPredictionEnabled()) {
        return emptyInputPredictionResult("unavailable", params.requestId);
      }
      try {
        const client = await getReadOnlyClient(params, "existing-only");
        return await client.request(
          V4_METHODS.conversationInputPrediction,
          {
            sessionId: params.sessionId,
            revision: params.revision,
            ...(params.draft !== undefined ? { draft: params.draft } : {}),
            ...(params.requestId !== undefined ? { requestId: params.requestId } : {}),
          },
          v4ConversationInputPredictionResultSchema,
        );
      } catch {
        return emptyInputPredictionResult("unavailable", params.requestId);
      }
    },

    // workflow run event log: It is also a read-only query, transparently transmitted along the existing workspace attachment.
    // Paging occurs at the storage layer (JournalStorePort.listEvents with afterSequence/limit), there is no slicing here;
    // Cutting at the RPC layer is equivalent to reading the entire journal into memory every time a page is turned.
    async conversationWorkflowRunEventsV4(params: PixCodeAgentConversationWorkflowRunEventsParams) {
      const client = await getReadOnlyClient(params);
      return client.request(
        V4_METHODS.conversationWorkflowRunEvents,
        {
          ...coldResumeWorkspace(params),
          sessionId: params.sessionId,
          runId: params.runId,
          ...(params.afterSequence !== undefined ? { afterSequence: params.afterSequence } : {}),
          ...(params.limit !== undefined ? { limit: params.limit } : {}),
        },
        v4ConversationWorkflowRunEventsResultSchema,
      );
    },

    // workflow run enumeration: journal-backed post-restart discovery surface (workflowRuns projection does not survive across processes).
    async conversationWorkflowRunsV4(params: PixCodeAgentConversationWorkflowRunsParams) {
      const client = await getReadOnlyClient(params);
      return client.request(
        V4_METHODS.conversationWorkflowRuns,
        {
          ...coldResumeWorkspace(params),
          sessionId: params.sessionId,
          ...(params.limit !== undefined ? { limit: params.limit } : {}),
        },
        v4ConversationWorkflowRunsResultSchema,
      );
    },

    // Three readings of the dwf user interface product.
    // ⚠ Terminology: artifact = the output that a script publishes to the user, not the top-level return value of run.
    // The three items are of the same family as plans/workflowRunEvents: read-only, stateless, timeout retransmission security, and read-only client.
    async conversationWorkflowRunArtifactsV4(
      params: PixCodeAgentConversationWorkflowRunArtifactsParams,
    ) {
      const client = await getReadOnlyClient(params);
      return client.request(
        V4_METHODS.conversationWorkflowRunArtifacts,
        { ...coldResumeWorkspace(params), sessionId: params.sessionId, runId: params.runId },
        v4ConversationWorkflowRunArtifactsResultSchema,
      );
    },

    // Kanban fetching: The default and clamping of limit are on the CLI gateway side. Here, only transparent transmission is performed - clamping once in each place.
    // Sooner or later the same limit will get different page sizes on the two layers.
    async conversationWorkflowRunArtifactDataV4(
      params: PixCodeAgentConversationWorkflowRunArtifactDataParams,
    ) {
      const client = await getReadOnlyClient(params);
      return client.request(
        V4_METHODS.conversationWorkflowRunArtifactData,
        {
          ...coldResumeWorkspace(params),
          sessionId: params.sessionId,
          runId: params.runId,
          artifactId: params.artifactId,
          ...(params.afterSequence !== undefined ? { afterSequence: params.afterSequence } : {}),
          ...(params.limit !== undefined ? { limit: params.limit } : {}),
        },
        v4ConversationWorkflowRunArtifactDataResultSchema,
      );
    },

    // Bytes: one piece at a time (≤ 512 KiB), splicing belongs to the renderer hook. Authorization is all on the CLI side -
    // The id passed here is only used to search for rows in the journal and will never become a path.
    async conversationWorkflowRunArtifactReadV4(
      params: PixCodeAgentConversationWorkflowRunArtifactReadParams,
    ) {
      const client = await getReadOnlyClient(params);
      return client.request(
        V4_METHODS.conversationWorkflowRunArtifactRead,
        {
          ...coldResumeWorkspace(params),
          sessionId: params.sessionId,
          runId: params.runId,
          artifactId: params.artifactId,
          version: params.version,
          offset: params.offset,
          limit: params.limit,
        },
        v4ConversationWorkflowRunArtifactReadResultSchema,
      );
    },

    // Two readings of the dwf workspace transcript. Same race:
    // Read-only, stateless, timeout retransmission security, use read-only client. The default and clamping of maxBytes is on the CLI gateway side.
    async conversationWorkflowRunWorkspaceV4(
      params: PixCodeAgentConversationWorkflowRunWorkspaceParams,
    ) {
      const client = await getReadOnlyClient(params);
      return client.request(
        V4_METHODS.conversationWorkflowRunWorkspace,
        { ...coldResumeWorkspace(params), sessionId: params.sessionId, runId: params.runId },
        v4ConversationWorkflowRunWorkspaceResultSchema,
      );
    },

    async conversationWorkflowRunNodeResultV4(
      params: PixCodeAgentConversationWorkflowRunNodeResultParams,
    ) {
      const client = await getReadOnlyClient(params);
      return client.request(
        V4_METHODS.conversationWorkflowRunNodeResult,
        {
          ...coldResumeWorkspace(params),
          sessionId: params.sessionId,
          runId: params.runId,
          siteId: params.siteId,
          ordinal: params.ordinal,
          ...(params.maxBytes !== undefined ? { maxBytes: params.maxBytes } : {}),
        },
        v4ConversationWorkflowRunNodeResultResultSchema,
      );
    },

    async backgroundBashOutputV4(params: PixCodeAgentBackgroundBashOutputParams) {
      if (!readTrustedPixCodeAgentV4Connection(params))
        throw new Error("fault.bashOutput.connectionUntrusted");
      const wireParams = v4BackgroundBashOutputParamsSchema.parse({
        sessionId: params.sessionId,
        workId: params.workId,
      });
      try {
        const client = await getReadOnlyClient(params, "existing-only");
        return await client.request(
          V4_METHODS.backgroundBashOutput,
          wireParams,
          backgroundBashOutputResultSchema,
        );
      } catch (error) {
        if (isProtocolMethodNotFoundError(error))
          return { kind: "unsupported", workId: params.workId };
        if (
          error instanceof Error &&
          "code" in error &&
          error.code === PIXCODE_AGENT_RUNTIME_UNAVAILABLE_CODE
        ) {
          return { kind: "unavailable", workId: params.workId };
        }
        throw error;
      }
    },

    async conversationFileChangesV4(params: PixCodeAgentConversationFileChangesParams) {
      const client = await getReadOnlyClient(params);
      return client.request(
        V4_METHODS.conversationFileChanges,
        {
          ...coldResumeWorkspace(params),
          sessionId: params.sessionId,
          target: params.target,
          baseRevision: params.baseRevision,
          baseLogEpoch: params.baseLogEpoch,
        },
        v4ConversationFileChangesResultSchema,
      );
    },

    async conversationFileRewindPreviewV4(params: PixCodeAgentConversationFileRewindPreviewParams) {
      const client = await getReadOnlyClient(params);
      return client.request(
        V4_METHODS.conversationFileRewindPreview,
        {
          ...coldResumeWorkspace(params),
          sessionId: params.sessionId,
          target: params.target,
          baseRevision: params.baseRevision,
          baseLogEpoch: params.baseLogEpoch,
        },
        v4ConversationFileRewindPreviewResultSchema,
      );
    },

    async getSessionLifecycle(params) {
      const client = await getReadOnlyClient(params);
      try {
        return await client.sessionLifecycle.getState(params.sessionId);
      } catch (error) {
        // Older CLIs don't yet have this protocol; only fallback on old subscriptions for method-not-found does not swallow disconnections or real initialization errors.
        if (error instanceof Error && "code" in error && error.code === -32601) return null;
        throw error;
      }
    },
    async ensureSessionReady(params) {
      const client = await getClient(params);
      await client.sessionLifecycle.ensureReady(params.sessionId, buildWorkspaceRef(params));
    },
    async stopSessionRuntime(params) {
      const client = await getClient(params);
      await client.sessionLifecycle.stop(params.sessionId);
    },
    async restartSessionRuntime(params) {
      const client = await getClient(params);
      try {
        await client.sessionLifecycle.restart(params.sessionId, buildWorkspaceRef(params));
      } catch (error) {
        if (error instanceof Error && "code" in error && error.code === -32601)
          throw new Error("fault.sessionLifecycle.unsupported", { cause: error });
        throw error;
      }
    },
    onDynamicSessionLifecycle(params) {
      return (listener: (snapshot: SessionLifecycleSnapshot) => void) =>
        sessionLifecycleEmitter.event((event) => {
          if (event.workspaceKey === resolveWorkspaceKey(params)) listener(event.snapshot);
        });
    },
    onDynamicConversationFrame(params: PixCodeAgentWorkspaceTarget) {
      return getConversationFrameEmitter(params).event;
    },

    onDynamicLocalTtftFacts(params: PixCodeAgentWorkspaceTarget) {
      return (listener: (facts: LocalTtftFacts) => void) =>
        localTtftFactsEmitter.event((event) => {
          if (event.workspaceKey === resolveWorkspaceKey(params)) listener(event.facts);
        });
    },
    onDynamicRemoteConversationTelemetry() {
      return remoteConversationTelemetryEmitter.event;
    },
    onDynamicConversationTelemetryFact(params: PixCodeAgentWorkspaceTarget) {
      return getConversationTelemetryFactEmitter(params).event;
    },
    getContextComposition: (params) => contextComposition.getContextComposition(params),
    getPluginMentionItems: (params) => pluginHostQueries.getPluginMentionItems(params),
    onDynamicContextCompositionChanged: (target) => contextComposition.onDidChange(target),
    onDynamicModelRequestMetrics: (target) => contextComposition.onModelRequestMetrics(target),
    onDynamicOffPeakLifecycle(params: PixCodeAgentWorkspaceTarget) {
      return getOffPeakLifecycleEmitter(params).event;
    },
    async controlOffPeakExecutionV4(
      params: PixCodeAgentWorkspaceTarget & { control: OffPeakControlParams },
    ) {
      const control = offPeakControlParamsSchema.parse(params.control);
      const client = await getReadOnlyClient(params, "existing-only");
      return client.request(V4_METHODS.offPeakControl, control, offPeakControlResultSchema);
    },

    onDynamicPluginUiToolResult() {
      return pluginUiToolResultEmitter.event;
    },
    onDynamicCuaPermissionObservation() {
      return cuaPermissionObservationEmitter.event;
    },

    // ── sessions-index channel (list active): reuse conversationSubscribe RPC,
    // Dispatched by CLI server by topic prefix──

    async reconcileSessionsIndexV4(params) {
      const client = await getReadOnlyClient(params, "existing-only");
      return client.request(
        V4_METHODS.sessionsIndexReconcile,
        { workspaceId: resolveWorkspaceKey(params), sessionIds: params.sessionIds },
        sessionsIndexReconcileResultSchema,
      );
    },

    async subscribeSessionsIndexV4(params: PixCodeAgentSessionsIndexSubscribeParams) {
      // The sidebar will register all restored workspaces at the same time. If you use a startup client for passive subscription,
      // The number of workspaces will be directly enlarged to the number of CLIs; only dormant will be entered when existing-only runtime is missing.
      const client = await getReadOnlyClient(params, params.runtimePolicy);
      const connection = resolveV4Connection(params, v4ConnectionIdFor(params.subscriberScope));
      const topic = sessionsIndexTopic(resolveWorkspaceKey(params));
      // The CLI session of 3.3.6 does not write the remote workspace_id, but the host task index is the same version.
      // Quarantined by full identity. When upgrading, the taskId under the current workspaceKey must be used as proof of ownership;
      // It is forbidden to pass only the workspacePath to the CLI, otherwise SSH/WSL authorities with the same path and different authorities will claim each other's history.
      let legacyTaskIds: string[] = [];
      if (supportsLegacyRemoteTaskAllowlist(params.workspaceIdentity)) {
        try {
          legacyTaskIds = (
            await automationTaskIndexRepo.listTaskMetas({
              workspacePath: params.workspacePath,
              workspaceIdentity: params.workspaceIdentity,
              provider: "glm",
            })
          )
            .slice(0, MAX_LEGACY_TASK_IDS_PER_SUBSCRIBE)
            .map((task) => task.taskId);
        } catch (error) {
          // The ownership certificate is only used for upgrade and migration; when the task index is unavailable, the existing one must still be complete.
          // Identity's 3.4 session uses strict querying and cannot allow compatible read failures to render the entire list unavailable.
          logger.warn(
            undefined,
            "Failed to read the remote historical task ownership certificate, continue to subscribe according to strict identity",
            {
              error: error instanceof Error ? error.message : String(error),
              event: "sessions_index.legacy_remote_allowlist_read_failed",
              workspaceIdentity: params.workspaceIdentity,
              workspacePath: params.workspacePath,
            },
          );
        }
      }
      // The cwd of the local worktree task is not the workspace directory, and CLI cold scanning by directory cannot see them;
      // Provide the exact id from tasks-index (docs/git/worktree.md §6.6.2). Read failures only affect the summary of these tasks.
      let worktreeSessionIds: string[] = [];
      if (!params.workspaceIdentity?.trim()) {
        try {
          worktreeSessionIds = (
            await automationTaskIndexRepo.listTaskMetas({
              workspacePath: params.workspacePath,
              provider: "glm",
            })
          )
            .filter((task) => Boolean(task.worktreeRoot))
            .slice(0, MAX_LEGACY_TASK_IDS_PER_SUBSCRIBE)
            .map((task) => task.taskId);
        } catch (error) {
          logger.warn(
            undefined,
            "Failed to read worktree task list, sessions-index does not contain cold summary of these tasks",
            {
              error: error instanceof Error ? error.message : String(error),
              event: "sessions_index.worktree_task_ids_read_failed",
              workspacePath: params.workspacePath,
            },
          );
        }
      }
      const result = await client.request(
        V4_METHODS.conversationSubscribe,
        {
          topic,
          connectionId: connection.connectionId,
          clientMode: connection.clientMode,
          ...(legacyTaskIds.length > 0 ? { legacyTaskIds } : {}),
          ...(worktreeSessionIds.length > 0 ? { worktreeSessionIds } : {}),
          ...(params.base ? { base: params.base } : {}),
          ...(params.visibility ? { visibility: params.visibility } : {}),
        },
        v4SessionsIndexSubscribeResultSchema,
      );
      rememberV4SubscriptionRoute(
        params,
        topic,
        result.ack.subscriptionId,
        connection.connectionId,
      );
      return result;
    },

    async unsubscribeSessionsIndexV4(params: PixCodeAgentConversationUnsubscribeParams) {
      await unsubscribeV4Route(params, "sessions-index/");
    },

    async resyncSessionsIndexV4(params: PixCodeAgentConversationResyncParams) {
      return resyncV4Route(params, "sessions-index/");
    },

    onDynamicSessionsIndexFrame(params: PixCodeAgentWorkspaceTarget) {
      return getSessionsIndexFrameEmitter(params).event;
    },

    // ── workspace-config channel (configuration directory activity): reuse conversationSubscribe RPC,
    // Dispatched by CLI server by topic prefix──

    async subscribeWorkspaceConfigV4(params: PixCodeAgentWorkspaceConfigSubscribeParams) {
      const client = await getReadOnlyClient(params, params.runtimePolicy);
      const connection = resolveV4Connection(params, v4ConnectionIdFor(params.subscriberScope));
      const topic = workspaceConfigTopic(resolveWorkspaceKey(params));
      const result = await client.request(
        V4_METHODS.conversationSubscribe,
        {
          topic,
          connectionId: connection.connectionId,
          clientMode: connection.clientMode,
          ...(params.base ? { base: params.base } : {}),
          ...(params.visibility ? { visibility: params.visibility } : {}),
        },
        v4WorkspaceConfigSubscribeResultSchema,
      );
      rememberV4SubscriptionRoute(
        params,
        topic,
        result.ack.subscriptionId,
        connection.connectionId,
      );
      return result;
    },

    async unsubscribeWorkspaceConfigV4(params: PixCodeAgentConversationUnsubscribeParams) {
      await unsubscribeV4Route(params, "workspace-config/");
    },

    async resyncWorkspaceConfigV4(params: PixCodeAgentConversationResyncParams) {
      return resyncV4Route(params, "workspace-config/");
    },

    onDynamicWorkspaceConfigFrame(params: PixCodeAgentWorkspaceTarget) {
      return getWorkspaceConfigFrameEmitter(params).event;
    },

    onDynamicProcessResourceSample() {
      return processResourceSampleEmitter.event;
    },

    onDynamicToolExecResource() {
      return toolExecResourceEmitter.event;
    },
    onDynamicMcpResourceSamples() {
      return mcpResourceSamplesEmitter.event;
    },

    onDynamicMcpTelemetry() {
      return mcpTelemetryEmitter.event;
    },
    onDynamicPluginStartupDegraded(params: PixCodeAgentWorkspaceTarget) {
      return (listener) => {
        const key = resolveWorkspaceKey(params);
        let seen: PixCodeProtocolClient | undefined;
        const accept = (client: PixCodeProtocolClient) => {
          if (client.isDisposed || !client.pluginStartupDegraded || seen === client) return;
          seen = client;
          listener();
        };
        const disposable = pluginStartupDegradedEmitter.event((event) => {
          if (event.workspaceKey === key) accept(event.client);
        });
        // Subscribe first and then play back, coverage warm-up is earlier than UI mounting and mobile phone access is late; only the current workspace process is read.
        for (const runtime of processManager.listManagedProcesses()) {
          if (resolveWorkspaceKey(runtime) === key) accept(runtime.client);
        }
        return disposable;
      };
    },

    // (CLI reconnection and resubscription): Process replacement goes directly to process manager; v4 subscriber (task-index
    // syncer, etc.) and resend the subscribe accordingly - the subscription lives in the CLI process memory and is silently deactivated when it is replaced.
    onAgentRuntimeRestarted(listener) {
      return processManager.onRuntimeRestarted(listener);
    },

    onAgentRuntimeLifecycle(listener: (event: PixCodeAgentRuntimeLifecycleEvent) => void) {
      return processManager.onRuntimeLifecycle(listener);
    },

    onAgentRuntimeExited(listener: (event: PixCodeAgentRuntimeExitedEvent) => void) {
      return processManager.onRuntimeExited(listener);
    },

    async disposeWorkspace(params): Promise<void> {
      const workspaces = processManager.getRuntimeWorkspaces(params);
      if (params.releasePreparation && processManager.isSharedRuntime(params)) {
        cancelWaitingWorkspaceStartup(resolveWorkspaceKey(params));
        const client = processManager.getExistingClient(params);
        if (client) {
          for (const [sessionId, key] of clientSessions.get(client) ?? []) {
            if (key !== resolveWorkspaceKey(params)) continue;
            await client.request(
              pixcodeProtocolMethods.sessionClose,
              { sessionId, expectedPersistence: "deferred" },
              pixcodeSessionCloseResultSchema,
              { invalidateConnectionOnTimeout: false },
            );
          }
        }
        return;
      }
      for (const target of workspaces.length ? workspaces : [params]) {
        const workspaceKey = resolveWorkspaceKey(target);
        // Release not only terminates the current process, but also invalidates the queued provider-ready continuation;
        // Otherwise it will start the Agent of the same workspace again after dispose is completed.
        cancelWaitingWorkspaceStartup(workspaceKey);
        clearV4SubscriptionRoutes(workspaceKey);
        cuaOperationTurnTracker?.clearWorkspaceKey(workspaceKey);
        const active = activeClientsByWorkspaceKey.get(workspaceKey);
        if (active) {
          invalidateWorkspaceClient(workspaceKey, active.client);
        }
        // This entry is used as runtime invalidation by restartWorkspaceProcess, not
        // workspace/service is a real teardown. Destroying the workspace emitter will leave the existing UI/task-index
        // The listener is permanently tied to the dead object; emitters are only released by disposeLocalState/disposeAll.
        remoteConversationTelemetry.get(workspaceKey)?.dispose();
        remoteConversationTelemetry.delete(workspaceKey);
      }
      await processManager.disposeWorkspace(params);
    },

    async supportsWorktreeCwd(target) {
      // The capability set is written in the startup barrier of getClient. What is read here is the result of this connection negotiation.
      const client = await getClient(target);
      return worktreeCwdClients.has(client);
    },

    async supportsExtensionInputSource(target) {
      // The same startup barrier as supportsWorktreeCwd; getClient returns a new connection after CLI replacement, and the result is recalculated accordingly.
      const client = await getClient(target);
      return extensionInputSourceClients.has(client);
    },

    async supportsConversationQuoteComment(target) {
      // Same as worktreeCwd: the capability collection is written within the startup barrier of getClient.
      const client = await getClient(target);
      return conversationQuoteCommentClients.has(client);
    },

    disposeAll(): void {
      processManager.disposeAll();
      pluginProcessManager.disposeAll();
      mcpStatusProcessManager.disposeAll();
      // Automation-specific AutomationRepo / TaskIndexRepo each supports tasks-index.sqlite
      // The connection handle must be closed after disposing, otherwise the handle will be hanging on Windows (temporary directory cleanup will hit EBUSY)
      automationRepo.close();
      automationTaskIndexRepo.close();
      disposeLocalState();
    },

    async disposeAllAndWait(): Promise<void> {
      await Promise.all([
        processManager.disposeAllAndWait(),
        pluginProcessManager.disposeAllAndWait(),
        mcpStatusProcessManager.disposeAllAndWait(),
      ]);
      automationRepo.close();
      automationTaskIndexRepo.close();
      disposeLocalState();
    },
  };

  // Reject new commands and cold subscriptions to sessions in the worktree during deletion to avoid starting turns or resuming sessions in the directory being deleted (§8.3).
  const runSessionOperation = options?.runSessionOperation;
  if (runSessionOperation) {
    const send = service.sendConversationCommandV4.bind(service);
    service.sendConversationCommandV4 = (params) => {
      const sessionId = params.envelope.sessionId;
      return sessionId
        ? runSessionOperation(sessionTargetOf(params, sessionId), () => send(params))
        : send(params);
    };
    const subscribe = service.subscribeConversationV4.bind(service);
    service.subscribeConversationV4 = (params) =>
      runSessionOperation(sessionTargetOf(params, params.sessionId), () => subscribe(params));
  }
  // Sensitive setting reading is not hung on the service object: the service will be registered into the ServiceCollection as a whole and exposed through RPC.
  // ProxyChannel is assigned according to the attribute name, so it is only put into the side table and used by the Window Host process.
  inProcessPluginUserOptionsReaders.set(service, {
    readPluginUserOptions: (params) => pluginHostQueries.readPluginUserOptions(params),
  });
  return service;
}

/**
 * The plug-in user layer settings in the Window Host process are read (including sensitive values), and the key is the object returned by createPixCodeAgentService.
 * WeakMap entries are not properties of any object and cannot be reached by name from RPC's ProxyChannel.
 */
const inProcessPluginUserOptionsReaders = new WeakMap<
  IPixCodeAgentService,
  PluginUserOptionsReader
>();

/** Only called by the Local Host assembly of node.ts; there is no entry for the agent service of the remote or test double, and undefined is returned. */
export function getInProcessPluginUserOptionsReader(
  service: IPixCodeAgentService,
): PluginUserOptionsReader | undefined {
  return inProcessPluginUserOptionsReaders.get(service);
}

function sessionTargetOf(
  workspace: { workspacePath: string; workspaceIdentity?: string },
  sessionId: string,
): PixCodeAgentSessionTarget {
  return {
    workspacePath: workspace.workspacePath,
    ...(workspace.workspaceIdentity ? { workspaceIdentity: workspace.workspaceIdentity } : {}),
    sessionId,
  };
}

/** JSON-RPC method-not-found: The old CLI does not recognize the new method. */
/** Single error code for batch preflight: get the error message (such as session-data.identity-mismatch), and record it as unavailable if it cannot be read. */
function sessionDeletionErrorCode(error: unknown): string {
  return (error instanceof Error && error.message) || "session-data.unavailable";
}
