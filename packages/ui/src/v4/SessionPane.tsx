import { GitBranchActionsHost } from "@/GitBranchSwitcher.js";
import { completeNewModelSelection } from "@pixcode/provider";
import { useSubagents } from "@/hooks/useSubagents.js";
import { ToolPresentationCapabilitiesProvider } from "@/ToolCallBlocks/presentationCapabilities.js";
import { V4_PRIMARY_PANE_ID } from "@/v4/paneLayoutStore.js";
import { useConfirmDialog } from "@/hooks/useConfirmDialog.js";
import { useSessionRuntimeRestart } from "@/app-shell/useWorkspaceSessionReload.js";
import { isRequestVerificationConfigNetworkError } from "@/request-security-edition/errors.js";
import { useShallow } from "zustand/react/shallow";
import { remoteHostIdFromWorkspaceIdentity } from "@pixcode/shared";
import { useRemoteConversationAvailable } from "@/v4/RemoteConversationAvailability.js";
import {
  createRemoteWorkspaceDisconnectedError,
  getRemoteConnectionFailureCode,
} from "@/lib/remoteWorkspaceServiceError.js";
import { buildConversationShareItems } from "@/v4/conversationShareItems.js";
import { resolveSelectionSideInheritedModel } from "@/lib/selectionSideInheritedModel.js";
import { useStartPlanRecommendation } from "@/hooks/useStartPlanRecommendation.js";
import type { SessionCreateSource } from "@pixcode/shared";
import { reportSessionCreate } from "@/lib/sessionCreateTelemetry.js";
import { getLocalTtftObserver } from "@/v4/telemetry/local-ttft/contract.js";
import { BotGroupDeliveryProvider } from "@/v4/BotGroupDeliveryAction.js";
/* oxlint-disable eslint(max-lines) -- SessionPane is a single pane vertical cut command arrangement interface (subscribe/send/stop/fork/edit/retry/queue/slash complete set), with the same granularity as the old ChatView; HEAD has exceeded the limit (693 rows count), and breaking up the command group will break up the closure discipline of dispatchCommand/snapshotRef. */
import { useOptionalProjectDirectoryActions } from "@/project-sidebar/index.js";
import { useIsOfficeMode } from "@/hooks/useInterfaceMode.js";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Hand } from "lucide-react";
import {
  getModelProviderFamilySpec,
  buildCustomSupplierKey,
  isRemoteWorkspaceIdentity,
  PIXCODE_AGENT_PROVIDER,
} from "@pixcode/shared";
import { TID_CHAT_EMPTY, TID_V4_SESSION_PANE, testId } from "@pixcode/shared/test-ids";
import type {
  ConversationShareAccessMode,
  ConversationShareTtlOptions,
  GitChangeSourceId,
  HighspeedCardSnapshot,
  HighspeedPrepareTurnResult,
  GitRepositorySummary,
  ModelSelection,
  PixCodeProvider,
  PixCodeTaskChangeSummary,
} from "@pixcode/shared";
import type {
  AttachmentRef,
  CommandAck,
  CommandEnvelope,
  CommandType,
  ConversationSnapshot,
  ConversationRowTarget,
  SessionErrorInfo,
  SessionModelTransition,
  V4ConversationFileChangesResult,
} from "@pixcode/shared/pixcode-protocol-v4";
import { submissionModeSchema } from "@pixcode/shared/pixcode-protocol-v4";
import { logger } from "@/logger.js";
import {
  PluginUiSessionProvider,
  registerPluginUiPaneSession,
  useOpenPluginUi,
} from "@/plugin-ui/index.js";
import { useExtensionWorkbenchPane } from "@/extension-slots/index.js";
import {
  getConversationShareErrorDetails,
  resolveConversationShareFallbackIssueCode,
  resolveConversationSharePublishErrorMessageId,
  sanitizeConversationShareWarnings,
} from "@/lib/conversationShareError.js";
import { localizeConversationShareUrl } from "@pixcode/shared";
import { resolveConversationSharePublishTtlMs } from "@/conversation-share-interaction/ConversationShareExpiryPicker.js";
import type {
  ConversationShareAllowedArtifact,
  ConversationShareTurnPreflightResult,
  ImportedConversationShare,
} from "@pixcode/services";
import { useCodingPlanBillingDiscountFromService } from "@/CodingPlanBillingDiscount.js";
import { toast } from "@/components/ui/toast.js";
import { cn } from "@/components/lib/utils.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { DEFAULT_CODE_PREVIEW_SETTINGS } from "@/lib/codePreviewSettings.js";
import type { CodeViewerSource } from "@/lib/codeViewer.js";
import type { OpenAutomationsMain } from "@/lib/taskNavigationHistory.js";
import { WORKSPACE_FILE_DRAG_MIME } from "@/lib/workspaceFileDrag.js";
import { buildChatSessionScrollMemoryKey } from "@/lib/chatSessionScrollMemory.js";
import type { MessageFileLinkTarget } from "@/components/ai-elements/message.js";
import { useServices } from "@/hooks/useServices.js";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import { browserGlobalNoticeStore } from "@/global-notice/globalNoticeStore.js";
import {
  HIGHSPEED_SEND_WAIT_BUDGET_MS,
  prepareHighspeedSendContext,
  readRegularTpsWithinSendBudget,
  resolveHighspeedPrepareSelection,
  type HighspeedSendContext,
  type HighspeedTurnPreparer,
} from "@/highspeed/highspeedSend.js";
import {
  calculateHighspeedSavedDurationFromMetrics,
  readHighspeedRegularTpsFromHealth,
} from "@/highspeed/highspeedSavedTime.js";
import { buildHighspeedShareNotice } from "@/highspeed/highspeedShare.js";
import {
  findTurnHeaderBySourceCommandId,
  findUserInputBySourceCommandId,
  listHighspeedInputRows,
} from "@/highspeed/highspeedConversationRows.js";
import {
  claimHighspeedCardAutoShare,
  claimHighspeedHealthyAttempt,
  releaseHighspeedHealthyAttempt,
  resetHighspeedHealthyAttempts,
  completeHighspeedTurn,
  discardHighspeedTurn,
  getHighspeedCardTps,
  getHighspeedSessionDependencies,
  hydrateHighspeedTurnsFromTranscript,
  listExpiredHighspeedCardsAwaitingTps,
  listHighspeedCardAutoShareCandidates,
  listHighspeedTurnsAwaitingMetricsPersistence,
  listPendingHighspeedTurns,
  markHighspeedCardAutoShared,
  markHighspeedTurnMetricsPersisted,
  recordHighspeedTurn,
  resolveNextHighspeedAutoShareAt,
  setHighspeedCardTps,
  subscribeHighspeedTurns,
} from "@/highspeed/highspeedTurnStore.js";
import {
  claimHighspeedCardInvalidation,
  claimHighspeedFallbackToast,
  releaseHighspeedCardInvalidation,
} from "@/highspeed/highspeedToastClaims.js";
import {
  collectHighspeedCardShareBlockers,
  listHighspeedCardsAwaitingAutoShare,
} from "@/highspeed/highspeedShareDiagnostics.js";
import type { SessionOpenTrigger } from "@/lib/sessionOpenArmsTelemetry.js";
import { useDynamicWorkflowAvailability } from "@/hooks/useDynamicWorkflowAvailability.js";
import { resolveWorkflowResumeHandler } from "@/v4/workflowResumeGate.js";
import {
  workflowSessionModelOf,
  type WorkflowRunSettingsChange,
} from "@/components/workflow-timeline/workflowRunSettings.js";
import { useWorkflowRunJournalSummaries } from "@/hooks/useWorkflowRunJournalSummaries.js";
import { usePlanIdentitySnapshot } from "@/hooks/usePlanIdentitySnapshot.js";
import { useBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { selectGenUiModelContext } from "@pixcode/shared/gen-ui";
import { useWorkspaceHomePath } from "@/hooks/useWorkspaceHomePath.js";
import { prepareWorkspaceWithPixCodeSessionService } from "@/hooks/useWorkspacePrepare.js";
import {
  createCodingPlanFunnelContext,
  resolveCodingPlanEntryPlanState,
} from "@/lib/codingPlanFunnelTelemetry.js";
import { decodeCustomModelValue, encodeCustomModelValue } from "@/lib/pixcodeCustomModelValue.js";
import { parseModelPickerValue } from "@/lib/pixcodeSessionProjection.js";
import { prepareComposerRecentReceipt } from "@/lib/composerRecent.js";
import { useComposerClientNamespace } from "@/hooks/useServices.js";
import {
  readPendingTaskDraft,
  resolveComposerScope,
  composerScopeKey,
} from "@/v4/composer/composerDraftStore.js";
import { resolveProviderLabel } from "@/lib/registryProviderView.js";
import { resolveEntitledAccountProviderAccess } from "@/lib/accountProviderAccess.js";
import { getProviderSettingsSnapshot } from "@/lib/providerSettingsSnapshot.js";
import {
  buildDraftCreateConfigPayload,
  useDraftConfigControl,
} from "@/v4/composer/useDraftConfigControl.js";
import { resolveDraftModelMigrationNoticeText } from "@/v4/composer/draftModelMigration.js";
import type { ModelSelectionSource } from "@/v4/composer/V4ComposerToolbar.js";
import { formatModelChangeLabel } from "@/v4/composer/modelTriggerDisplay.js";
import { resolveAppFollowupMode } from "@/v4/composer/followupModeSettings.js";
import {
  createComposerSubmissionConfig,
  resolveSessionModelUnavailable,
  type ComposerSubmissionConfig,
} from "@/v4/composer/composerSubmissionConfig.js";
import { useDraftSessionPrewarm } from "@/v4/composer/useDraftSessionPrewarm.js";
import { projectSessionConfigToTaskConfigOptions } from "@/v4/composer/sessionConfigTaskCache.js";
import { useDraftRuntimeRebuildGate } from "@/v4/composer/useDraftRuntimeRebuildGate.js";
import { useDraftModelReadinessGate } from "@/v4/composer/useDraftModelReadinessGate.js";
import { useSettings } from "@/hooks/useSettingService.js";
import { usePixCodeStoreWithDefault } from "@/store/StoreProvider.js";
import { usePixCodeSessionStore } from "@/store/pixcodeSessionStore.js";
import {
  DEFAULT_CONVERSATION_SHARE_ACCESS_MODE,
  DEFAULT_CONVERSATION_SHARE_DOCK_STATE,
  getConversationShareDockState,
  getConversationShareSelectedProductTurnIds,
  useConversationShareSelectionStore,
  type ConversationShareDisplayWarnings,
} from "@/store/conversationShareSelectionStore.js";
import {
  ConversationComposer,
  type ConversationComposerSendOptions,
  type ConversationComposerSendResult,
} from "@/v4/ConversationComposer.js";
import {
  useConversationDropTarget,
  type RegisterConversationDropTarget,
  type ConversationDropTargetController,
} from "@/v4/composer/conversationDropTarget.js";
import { shouldIgnoreEscapeForStopGeneration } from "@/v4/composer/escapeStop.js";
import {
  ComposerEditBar,
  composerEditSessionKey,
  getComposerEditSession,
  useComposerEditMode,
  useComposerEditStore,
  type ComposerEditSession,
  useQueueConfigApplyPrompt,
} from "@/composer-edit-mode/index.js";
import { ConversationFileRewindDialog } from "@/v4/ConversationFileRewindDialog.js";
import { useConversationPanePresentation } from "@/side-pane-full-view/index.js";
import { ConversationDraftEmptyState } from "@/v4/ConversationDraftEmptyState.js";
import { ConversationDraftSuggestedPromptsContainer } from "@/v4/ConversationDraftSuggestedPromptsContainer.js";
import { ConversationHeader, type PaneWorkspaceBadge } from "@/v4/ConversationHeader.js";
import { ConversationQueuePanel } from "@/v4/ConversationQueuePanel.js";
import { projectPendingGuideQueue } from "@/v4/pendingGuideProjection.js";
import { ConversationQuotaBanner } from "@/v4/ConversationQuotaBanner.js";
import { PendingCommandRecoveryBanner } from "@/v4/PendingCommandRecoveryBanner.js";
import { AgentRuntimeExitBanner, useAgentRuntimeExitNotice } from "@/v4/AgentRuntimeExitBanner.js";
import { ComposerStatusRow, ConversationStatusPanel } from "@/v4/ConversationStatusPanel.js";
import { SessionSubscriptionErrorPanel } from "@/v4/SessionSubscriptionErrorPanel.js";
import { ConversationTimeline } from "@/v4/ConversationTimeline.js";
import type { ConversationLatestTurnSummary } from "@/v4/conversationTimelineLiveTail.js";
import { ConversationShareImportNotice } from "@/v4/ConversationShareImportNotice.js";
import { ConversationShareConfirmationDock } from "@/v4/ConversationShareConfirmationDock.js";
import { ConversationShareSuccessDock } from "@/v4/ConversationShareSuccessDock.js";
import {
  ConversationSharePreflightStatus,
  type ConversationSharePreflightState,
} from "@/conversation-share-interaction/ConversationSharePreflightStatus.js";
import { ConversationShareSelectionPanel } from "@/v4/ConversationShareSelectionPanel.js";
import { ConversationSharePopover } from "@/conversation-share-interaction/ConversationSharePopover.js";
import {
  conversationSharePreflightCacheKey,
  conversationShareTurnFingerprint,
  dedupeConversationShareIssues,
  aggregateConversationShareBlockingIssues,
  getMissingConversationSharePreflightTurnIds,
} from "@/conversation-share-interaction/conversationSharePreflightCache.js";
import { createConversationSharePreflightResponseHandlers } from "@/conversation-share-interaction/conversationSharePreflightResponse.js";
import { scheduleConversationSharePreflightRequest } from "@/conversation-share-interaction/conversationSharePreflightRequest.js";
import { ConversationBottomDockTransition } from "@/v4/ConversationBottomDockTransition.js";
import {
  ensureConversationShareAttempt,
  retainConversationShareAttemptAfterFailure,
} from "@/v4/conversationShareAttempt.js";
import { resolveConversationSelectionTooltipEnabled } from "@/v4/conversationShareModePolicy.js";
import { buildConversationTurnRenderUnits } from "@/v4/conversationTurnRenderUnits.js";
import { SessionPluginReferenceIconBoundary } from "@/v4/SessionPluginReferenceIconProvider.js";
import type { ConversationStatusPanelWorkflowRunTarget } from "@/v4/conversationStatusPanelModel.js";
import {
  buildWorkflowRunByRunId,
  buildWorkflowSaveCandidatesByRunId,
  buildWorkflowRunByToolCallId,
  buildWorkflowRunPendingQuestionsByRunId,
  buildWorkflowFillGraphByRunId,
  buildWorkflowGraphByToolCallId,
  selectWorkflowJoinRowsInPartition,
} from "@/v4/workflowRunCardJoin.js";
import { buildWorkflowDraftByToolCallId } from "@/v4/workflowDraftJoin.js";
import {
  WORKFLOW_RUN_DIRECTORY_LIMIT,
  countEndedWorkflowRuns,
  workflowRunDirectoryRefreshKey,
} from "@/v4/workflowRunDirectoryModel.js";
import {
  getConversationRowsPartition,
  hasOlderRows,
  requiresAcceptedInputProjection,
  shouldAutoLoadIncompleteLeadingTurn,
} from "@/v4/conversationProjectionStore.js";
import type {
  ConversationFileChangesRequestOptions,
  ConversationRowRenderContext,
} from "@/v4/conversationRowContext.js";
import type { AssistantPreviewCardsAutoOpenRequest } from "@/lib/assistantPreviewCards.js";
import {
  advanceAssistantPreviewPptxAutoOpenGate,
  createAssistantPreviewPptxAutoOpenGateState,
  resolveLatestCompletedAssistantPreviewTurn,
  type AssistantPreviewPptxAutoOpenTarget,
} from "@/v4/assistantPreviewPptxAutoOpen.js";
import {
  hasPluginReferenceRowsInPartition,
  isSessionPluginCatalogReady,
} from "@/v4/pluginReferenceIconProjection.js";
import { shouldResyncForStaleAuthority } from "@/v4/staleAuthorityRecovery.js";
import { createCommandEnvelope } from "@/v4/commandFactory.js";
import { ForkDestinationContext, useTaskWorktreePlacement } from "@/managed-worktrees/index.js";
import { useWorktreeSupport } from "@/managed-worktrees/index.js";
import { useSelectionCommentSupport } from "@/selection-comment/index.js";
import { formatManagedWorktreeError } from "@/managed-worktrees/index.js";
import { createConfigCommandBarrier } from "@/v4/configCommandBarrier.js";
import { recordV4CommandAck } from "@/v4/commandAckObservability.js";
import { pendingCommandRegistry } from "@/v4/pendingCommandRegistry.js";
import type {
  ChatSearchResultHighlightRequest,
  ConversationFindMatchState,
} from "@/v4/legacyChatViewTypes.js";
import type { SessionLease } from "@/v4/sessionDataLayer.js";
import { V4InteractionDialogs } from "@/v4/V4InteractionDialogs.js";
import {
  useScopedConversationTelemetryForegroundEnabled,
  useScopedConversationTelemetrySupervisor,
} from "@/v4/telemetry/ConversationTelemetryAttachment.js";
import type { ConversationPromptTelemetrySeed } from "@/v4/telemetry/conversationTelemetrySupervisor.js";
import {
  buildConversationRewindTelemetryEvent,
  resolveConversationRewindTarget,
  resolveSendAckSettlement,
} from "@/v4/telemetry/conversationTelemetrySupervisor.js";
import { reportAppTelemetryEvent } from "@/lib/appTelemetry.js";
import { useSessionSubscriptionErrorTelemetry } from "@/v4/telemetry/useSessionSubscriptionErrorTelemetry.js";
import { useSessionOpenArmsTelemetry } from "@/v4/telemetry/useSessionOpenArmsTelemetry.js";
import {
  parseV4VisibleSlashCommand,
  parseSelectionSideSlashCommand,
  type V4VisibleSlashCommand,
} from "@/v4/slashCommands.js";
import { useSlashCommands } from "@/hooks/useSlashCommands.js";
import { useV4Conversation } from "@/v4/V4ConversationContext.js";
import { useConversationProjection } from "@/v4/useConversationProjection.js";
import { usePendingCommandRecovery } from "@/v4/usePendingCommandRecovery.js";
import { useV4SessionQuotaBanner } from "@/v4/useV4SessionQuotaBanner.js";
import { resolveMcpUnavailableNoticeInPartition } from "@/v4/mcpUnavailableBannerNotice.js";
import { shouldFocusTimelineAfterComposerSend } from "@/v4/promptScrollFocusPolicy.js";
import {
  hasChatLoadingBlockingActiveWork,
  hasChatLoadingBlockingInteraction,
} from "@/v4/chatLoadingVisibility.js";
import type { PixCodeUiError } from "@/lib/pixcodeUiError.js";
import {
  isModelNotInRegistryError,
  type ChatErrorBannerModelConfigTarget,
} from "@/ChatErrorBanner.js";
import { isProviderNotReadyError } from "@/lib/chatPrepareError.js";
import { useOptionalCodingPlanUpgradeDialog } from "@/settings/CodingPlanUpgradeDialogProvider.js";
import { shouldShowDesktopUpdateEntry } from "@/lib/desktopUpdateMenu.js";
import { setPendingSettingsSectionIntent } from "@/lib/settingsNavigation.js";
import { useOptionalTabStore } from "@/store/TabStoreProvider.js";
import { useIsMobileTextInputViewport } from "@/lib/mobileTextInput.js";
import type {
  OpenPlanDetailSideTabRequest,
  OpenScopedPlanDetailSideTabRequest,
  OpenWorkflowRunSideTabRequest,
  OpenWorkflowRunDirectorySideTabRequest,
  OpenScopedWorkflowActorSessionSideTabRequest,
  OpenScopedWorkflowArtifactSideTabRequest,
  OpenScopedWorkflowRunSideTabRequest,
  OpenWorkflowActorSessionSideTabRequest,
  OpenWorkflowArtifactSideTabRequest,
  OpenScopedWorkflowRunDirectorySideTabRequest,
  OpenScopedWorkflowWorkspaceSideTabRequest,
  OpenWorkflowWorkspaceSideTabRequest,
  OpenScopedSubagentSideTabRequest,
  OpenBackgroundBashSideTabRequest,
  OpenScopedSubagentDirectorySideTabRequest,
  OpenSelectionSideChatRequest,
  SyncSubagentSessionTabsRequest,
  OpenSubagentSideTabRequest,
} from "@/lib/workspaceSidePane.js";
import {
  buildSelectionSideChatKey,
  clearSelectionSideChat,
  createSelectionSideChat,
  isSelectionSideChatBlocked,
  registerSelectionSideChatOpener,
  setSelectionSideChatBlocked,
  subscribeSelectionSideChatRuntime,
} from "@/lib/selectionSideChatRuntime.js";
import {
  normalizeSlashCommandValue,
  shouldOfferSideSlashCommand,
  type AppSlashCommand,
} from "@/slashCommandHelpers.js";
import {
  clearConversationSelectionReferenceScope,
  dispatchConversationSelectionAdd,
  type ConversationSelectionReference,
} from "@/lib/conversationSelectionReference.js";

export interface SessionPaneProps {
  paneId: string;
  sessionId: string | null;
  /** Low radix open entry, provided by pane host; default only for compatibility with old calls. */
  openTrigger?: SessionOpenTrigger;
  rootSessionId?: string;
  /** Observation view such as details on the right side of subagent: composer/input is not displayed, and inline editing commands are not sent. */
  readOnly?: boolean;
  /** The reason why the workspace is read-only; the ordinary subagent observation view is not transmitted to avoid false alarms of directory failure. */
  readOnlyReason?: string;
  /** Explicit exception for observation view: allows file summary recovery workspace, but does not enable session editing capabilities. */
  allowWorkspaceFileRewind?: boolean;
  /** Frame selection secondary screen: keep ordinary composer/tools, but hide and disable edit/retry/fork/goal. */
  selectionSideChat?: boolean;
  /** The word delimitation action of the main session is only delivered to the currently activated auxiliary child of the Side Pane. */
  activeSelectionSideChatSessionId?: string | null;
  workspacePath: string;
  workspaceIdentity?: string;
  remoteSessionId?: string | null;
  /** Prompt template embedding currently only covers Desktop; Web/mobile phone remote control retains UI behavior but does not trigger this event. */
  isDesktop?: boolean;
  compactForRemoteControl?: boolean;
  provider?: PixCodeProvider;
  onSessionCreated?: (sessionId: string, origin?: "draft-promotion") => void;
  /** deleteSession: Return to draft after deleting the current session (shell starts a new draft). */
  onSessionDeleted?: () => void;
  /** When the child hiding the secondary screen no longer exists, the host will remove the corresponding tab. */
  onSelectionSideChatUnavailable?: () => void;
  /**
   * Focus layer: Global shortcut keys (Esc stop) and add-to-chat events are only routed to
   * focused pane. Single pane consumer (V4ChatPane) defaults to true.
   */
  focused?: boolean;
  /** When the right panel is closed, the main area focused pane can receive Esc outside the conversation. */
  allowEscapeStopOutsidePane?: boolean;
  /**
   * Whether pane is actually visible. The unfocused pane of the split screen still passes true; the hidden sidebar tab of forceMount passes false.
   * Only affects foreground UI telemetry, not live subscription or background /event/report.
   */
  telemetryVisible?: boolean;
  /** Close this pane (only delivered to non-primary pane; close pane ≠ stop session). */
  onClosePane?: () => void;
  /** Attribution logo across workspace panes (issued when pane workspace ≠ shell current workspace). */
  workspaceBadge?: PaneWorkspaceBadge;
  /**
   * contextHeader above draft composer (m5: workspace switch menu + Git branch).
   * Issued by the app-shell structure (relying on shell capabilities such as workspaceTabs/remote connection callbacks);
   * Non-primary panes are not delivered (workspace switching is a shell-level action).
   */
  draftComposerHeader?: ReactNode;
  /** The main draft provides the drop controller to the title bar of the app shell; other panes are only consumed on their own surface. */
  onDropTargetControllerChange?: RegisterConversationDropTarget;
  gitSummary?: GitRepositorySummary | null;
  gitDirtyFileCount?: number;
  gitWorktreeReviewSourceId?: GitChangeSourceId | null;
  gitWorktreeChangeSummary?: { added: number; removed: number } | null;
  activeTaskChangeSummary?: PixCodeTaskChangeSummary | null;
  onRefreshGit?: () => void;
  onOpenGitReview?: (sourceId?: GitChangeSourceId) => void;
  onOpenBrowserUrl?: (url: string) => void;
  onOpenAutomationsMain?: OpenAutomationsMain;
  onOpenCodeViewer?: (source: CodeViewerSource) => void;
  onAutoOpenAssistantPptx?: (request: AssistantPreviewCardsAutoOpenRequest) => void;
  onOpenFileLink?: (target: MessageFileLinkTarget) => void;
  onOpenBackgroundBash?: (request: OpenBackgroundBashSideTabRequest) => void;
  onOpenSubagentSession?: (request: OpenScopedSubagentSideTabRequest) => void;
  onOpenSubagentDirectory?: (request: OpenScopedSubagentDirectorySideTabRequest) => void;
  onSyncSubagentSessionTabs?: (request: SyncSubagentSessionTabsRequest) => void;
  onOpenSelectionSideChat?: (request: OpenSelectionSideChatRequest) => void;
  onOpenPlanDetail?: (request: OpenScopedPlanDetailSideTabRequest) => void;
  onOpenWorkflowRun?: (request: OpenScopedWorkflowRunSideTabRequest) => void;
  /** Notification line product chip → Full size view tab. */
  onOpenWorkflowArtifact?: (request: OpenScopedWorkflowArtifactSideTabRequest) => void;
  onOpenWorkflowRunDirectory?: (request: OpenScopedWorkflowRunDirectorySideTabRequest) => void;
  /** Subagent pill on tool card → transcript tab; same host processor as subagent row on details page. */
  onOpenWorkflowActorSession?: (request: OpenScopedWorkflowActorSessionSideTabRequest) => void;
  /** Script pill on the tool card → Script transcript tab; the same host processor as the script line on the details page. */
  onOpenWorkflowWorkspace?: (request: OpenScopedWorkflowWorkspaceSideTabRequest) => void;
  conversationFindQuery?: string;
  conversationFindActiveIndex?: number;
  conversationFindNavigationRequestId?: number;
  onConversationFindMatchStateChange?: (state: ConversationFindMatchState) => void;
  searchResultHighlightRequest?: ChatSearchResultHighlightRequest | null;
  onSearchResultHighlightDone?: (requestId: number) => void;
}

const MOBILE_PLAN_INTERACTION_RECONCILE_DELAY_MS = 500;
function createSessionErrorKey(
  sessionId: string | null | undefined,
  error: SessionErrorInfo,
): string {
  return [
    sessionId?.trim() || "draft",
    error.code,
    error.at,
    error.message,
    error.traceId ?? "",
    error.detail ?? "",
  ].join(":");
}

const EMPTY_SUBAGENT_PROJECTION: NonNullable<ConversationSnapshot["subagents"]> = {
  revision: 0,
  childSessionIds: [],
  running: [],
  endedTotal: 0,
};

const MAX_CONVERSATION_FILE_CHANGES_CACHE_ENTRIES = 20;

function toComposerUiError(
  sessionId: string | null | undefined,
  error: SessionErrorInfo,
): PixCodeUiError {
  return {
    code: error.code,
    message: error.message,
    ...(error.traceId ? { traceId: error.traceId } : {}),
    ...(error.detail ? { detail: error.detail } : {}),
    ...(error.underlyingErrorMessage
      ? { underlyingErrorMessage: error.underlyingErrorMessage }
      : {}),
    ...(error.underlyingErrorDetail ? { underlyingErrorDetail: error.underlyingErrorDetail } : {}),
    // V4 snapshot already carries security attribution; the attribution field is transparently transmitted here to ensure that errors are clustered according to security attribution.
    ...(error.attribution ? { attribution: error.attribution } : {}),
    ...(sessionId ? { taskId: sessionId } : {}),
  };
}

function submissionConfigFromCommand(
  type: CommandType,
  payload: Record<string, unknown>,
): ComposerSubmissionConfig | null {
  const candidate =
    type === "createSession"
      ? (payload.firstInput as Record<string, unknown> | undefined)
      : type === "sendText" || type === "sendGoalCommand"
        ? payload
        : undefined;
  if (!candidate?.modelSelection || !candidate.mode) return null;
  return {
    modelSelection: candidate.modelSelection as ComposerSubmissionConfig["modelSelection"],
    mode: candidate.mode as ComposerSubmissionConfig["mode"],
    planEnabled:
      typeof candidate.planEnabled === "boolean"
        ? candidate.planEnabled
        : candidate.mode === "plan",
  };
}

function isConversationFileDrag(dataTransfer: DataTransfer): boolean {
  const types = Array.from(dataTransfer.types);
  return (
    types.includes("Files") ||
    types.includes(WORKSPACE_FILE_DRAG_MIME) ||
    Array.from(dataTransfer.items ?? []).some((item) => item.kind === "file")
  );
}

/**
 * Kind does not change when editing queued messages (docs/ui/composer-edit-mode.md): the goal item must remain /goal,
 * Ordinary items cannot be changed to the /goal command, otherwise the consumption semantics after in-place replacement by the CLI will be inconsistent with the text seen by the user.
 */
export function composerEditQueueKindMismatch(
  inputKind: ComposerEditSession["inputKind"],
  text: string,
): "goal" | "text" | null {
  const isGoal = parseV4VisibleSlashCommand(text.trim())?.kind === "sendGoalCommand";
  if (inputKind === "sendGoalCommand" && !isGoal) return "goal";
  if (inputKind === "sendText" && isGoal) return "text";
  return null;
}

/**
 * Pane binding of Highspeed send start point (spec §9.2): frozen during the synchronization phase that triggers the send, and prepared accordingly when returning
 * Determine whether the pane is still stopped in this round and send the corresponding Task/Draft, and decide whether to present the card in this pane and register for activation.
 */
interface HighspeedPaneOrigin {
  sessionId: string | null;
  /** The binding generation of the pane when sending the starting point; the draft first determines whether the pane has left the draft based on this. */
  paneBinding: number;
  draftId: string | null;
}

interface SessionPaneLeaseBinding {
  sessionId: string | null;
  layer: object;
  lease: SessionLease | null;
}

// The original binding remains in the independent hook scope and cannot allow the SessionPane's event closure to capture the invalid owner.
export function useSessionPaneLease(sessionId: string | null, layer: object) {
  const [binding, setBinding] = useState<SessionPaneLeaseBinding>({
    sessionId,
    layer,
    lease: null,
  });
  if (binding.sessionId !== sessionId || binding.layer !== layer) {
    // Bug root cause: If the first frame of the new session reads the old lease, the stable callback will capture the old snapshot/store.
    // Shared render closures from different generations will be strung together into a retention chain. Tighten the owner first, then let the acquire effect take over.
    // Draft promotion still reuses the same warm-up lease; Composer is not resuspended, and the resources of the original effect are not released in advance.
    const promoted =
      binding.layer === layer &&
      binding.sessionId === null &&
      binding.lease?.sessionId === sessionId;
    const lease = promoted ? binding.lease : null;
    setBinding({ sessionId, layer, lease });
    return [lease, setBinding] as const;
  }
  return [binding.lease, setBinding] as const;
}

// Configuration readers only capture configuration refs/model projections; they cannot carry around old leases of SessionPane due to reuse callbacks.
function createSubmissionConfigReader(
  draftConfigRef: ReturnType<typeof useDraftConfigControl>["draftConfigRef"],
  modelSelectionView: Parameters<typeof createComposerSubmissionConfig>[1],
) {
  return () => createComposerSubmissionConfig(draftConfigRef.current, modelSelectionView);
}

function createDraftConfigReader(
  draftConfigRef: ReturnType<typeof useDraftConfigControl>["draftConfigRef"],
) {
  return () => {
    const config = draftConfigRef.current;
    const mode = submissionModeSchema.safeParse(config.mode);
    return {
      ...(mode.success ? { mode: mode.data } : {}),
      planEnabled: config.planEnabled ?? false,
      ...(config.modelSelection ? { modelSelection: config.modelSelection } : {}),
    };
  };
}

// Bug reason: The cached agentColor once held the old lease of the SessionPane; the factory only captures presentation data.
function createAgentPresentationCapabilities(agents: ReturnType<typeof useSubagents>["agents"]) {
  return {
    agentColor: (name: string) => {
      const key = name.trim().toLowerCase();
      return agents.find(
        (agent) => agent.name.trim().toLowerCase() === key || agent.id.trim().toLowerCase() === key,
      )?.color;
    },
  };
}

/**
 * Single pane vertical cut: subscribe → render rows → composer send/stop (06-ui §SessionPane).
 *
 * React performance (vercel-react-best-practices):
 * - Leaf components (Header/Timeline/QueuePanel/InputControls/Composer/GoalBanner) are all memo;
 * - Long-term callbacks are reused through independent factories or useCallback, and do not rely on high-frequency snapshots - the snapshot/composer text is read through ref,
 *   Make the callback maintain a stable reference during the streaming increment to avoid pouring new functions into the memo subcomponent to trigger unnecessary re-rendering;
 * - The local input state of the model form sinks to the corresponding sub-component, and the entire pane is not affected when input.
 */
export function SessionPane({
  paneId,
  sessionId,
  openTrigger,
  rootSessionId,
  readOnly: workspaceReadOnly = false,
  readOnlyReason: workspaceReadOnlyReason,
  allowWorkspaceFileRewind = false,
  selectionSideChat = false,
  activeSelectionSideChatSessionId = null,
  workspacePath,
  workspaceIdentity,
  remoteSessionId,
  isDesktop = false,
  compactForRemoteControl = false,
  provider,
  onSessionCreated,
  onSelectionSideChatUnavailable,
  focused = true,
  allowEscapeStopOutsidePane = false,
  telemetryVisible = true,
  onClosePane,
  workspaceBadge,
  draftComposerHeader,
  onDropTargetControllerChange,
  gitSummary,
  gitDirtyFileCount,
  gitWorktreeReviewSourceId,
  gitWorktreeChangeSummary,
  activeTaskChangeSummary,
  onRefreshGit,
  onOpenGitReview,
  onOpenBrowserUrl,
  onOpenAutomationsMain,
  onOpenCodeViewer,
  onAutoOpenAssistantPptx,
  onOpenFileLink,
  onOpenSubagentSession,
  onOpenBackgroundBash,
  onOpenSubagentDirectory,
  onSyncSubagentSessionTabs,
  onOpenSelectionSideChat,
  onOpenPlanDetail,
  onOpenWorkflowRun,
  onOpenWorkflowArtifact,
  onOpenWorkflowRunDirectory,
  onOpenWorkflowActorSession,
  onOpenWorkflowWorkspace,
  conversationFindQuery = "",
  conversationFindActiveIndex = -1,
  conversationFindNavigationRequestId = 0,
  onConversationFindMatchStateChange,
  searchResultHighlightRequest,
  onSearchResultHighlightDone,
}: SessionPaneProps) {
  const paneRef = useRef<HTMLDivElement>(null);
  const remoteAvailable = useRemoteConversationAvailable();
  const {
    layer,
    sendCommand,
    attachmentPut,
    attachmentRead,
    attachmentReadRange,
    onRuntimeRestart,
    onRuntimeLifecycle,
    fileChanges,
    fileRewindPreview,
  } = useV4Conversation();
  const platform = useOptionalPlatform();
  const {
    conversationShareService,
    highspeedCardService,
    oauthService,
    modelSelectionService,
    usageStatsService,
    pixcodeSessionService,
    pixcodeTaskService,
  } = useServices();
  const { intl, locale, localeResolved } = usePixCodeIntl();
  const slashCommands = useSlashCommands(workspacePath, workspaceIdentity);
  const baseWorkspaceServices = useBaseWorkspaceServices();
  const composerClientNamespace = useComposerClientNamespace();
  const composerProjectId = usePixCodeSessionStore(
    (store) => store.getWorkspaceState(workspacePath, workspaceIdentity).draftProjectId,
  );
  const draftWorktreeEnabled = usePixCodeSessionStore((store) =>
    Boolean(store.getWorkspaceState(workspacePath, workspaceIdentity).draftWorktree),
  );
  const viewWorktreeCreation = usePixCodeSessionStore((state) => state.viewWorktreeCreation);
  // After the worktree is deleted, the task is read-only according to the "workspace directory invalidation" rule (docs/git/worktree.md §3.12).
  const {
    cwd: sessionCwd,
    worktreeRoot: sessionWorktreeRoot,
    worktreeAvailable,
  } = useTaskWorktreePlacement({ workspacePath, workspaceIdentity, remoteSessionId, sessionId });
  const readOnly = workspaceReadOnly || !worktreeAvailable;
  const readOnlyReason =
    workspaceReadOnlyReason ??
    (worktreeAvailable
      ? undefined
      : intl.formatMessage({ id: "workspaceSidebar.unavailableLocalDirectory" }));
  const newTaskComposerScope = useMemo(
    () => resolveComposerScope(composerProjectId, workspaceIdentity, composerClientNamespace),
    [composerProjectId, workspaceIdentity, composerClientNamespace],
  );
  const composerDraftGeneration = usePixCodeSessionStore(
    (store) => store.getWorkspaceState(workspacePath, workspaceIdentity).draftFocusVersion,
  );
  const pendingAtEntry = useMemo(() => {
    if (sessionId !== null || newTaskComposerScope.projectId !== null) return null;
    const pending = readPendingTaskDraft(newTaskComposerScope);
    return pending?.workspacePath === workspacePath && pending.commandId ? pending : null;
  }, [sessionId, workspacePath, newTaskComposerScope, composerDraftGeneration]);
  const [resolvedDraftCommand, setResolvedDraftCommand] = useState<string | null>(null);
  const recoveringDraft =
    pendingAtEntry?.commandId !== resolvedDraftCommand ? pendingAtEntry : null;
  const workspaceHomePath = useWorkspaceHomePath({
    workspacePath,
    workspaceIdentity,
    remoteSessionId,
  });
  // SessionPane is already located in the ServiceProvider of the target Workspace and directly subscribes to the Host Service;
  // No longer parse the workspace/remote route twice from the presentation component.
  const conversationTelemetry = useScopedConversationTelemetrySupervisor({
    workspacePath,
    ...(workspaceIdentity ? { workspaceIdentity } : {}),
    ...(remoteSessionId ? { remoteSessionId } : {}),
  });
  const conversationTelemetryForegroundEnabled = useScopedConversationTelemetryForegroundEnabled({
    workspacePath,
    ...(workspaceIdentity ? { workspaceIdentity } : {}),
    ...(remoteSessionId ? { remoteSessionId } : {}),
  });
  const conversationTelemetryForegroundOwnerRef = useRef<object>({});
  useEffect(() => {
    if (
      !conversationTelemetry ||
      !conversationTelemetryForegroundEnabled ||
      !telemetryVisible ||
      !sessionId
    ) {
      return undefined;
    }
    return conversationTelemetry.attachForeground(
      conversationTelemetryForegroundOwnerRef.current,
      sessionId,
    );
  }, [conversationTelemetry, conversationTelemetryForegroundEnabled, sessionId, telemetryVisible]);
  const [lease, setLease] = useSessionPaneLease(sessionId, layer);
  const state = useConversationProjection(lease);
  const snapshot = state.snapshot;
  useEffect(() => {
    if (!lease || lease.sessionId !== sessionId || readOnly || selectionSideChat || !onRefreshGit)
      return;
    let previous = lease.store.getState();
    // File monitoring has 60 seconds of anti-shake, and the entire round must be refreshed immediately if successful; directly subscribe to the authoritative projection to avoid React
    // The combined batch misses the running edge. Mounting history, disconnection and log replacement only reset the baseline and do not pretend to be new completions.
    return lease.store.subscribe(() => {
      const next = lease.store.getState();
      const completed =
        previous.status === "live" &&
        next.status === "live" &&
        previous.snapshot?.sessionId === sessionId &&
        next.snapshot?.sessionId === sessionId &&
        previous.snapshot?.logEpoch === next.snapshot?.logEpoch &&
        previous.snapshot?.control.phase === "running" &&
        next.snapshot?.control.phase === "completedSuccess";
      previous = next;
      if (completed) {
        logger.debug("[v4-pane] The whole round is completed successfully, refresh Git", {
          sessionId,
          workspacePath,
        });
        onRefreshGit();
      }
    });
  }, [lease, onRefreshGit, readOnly, selectionSideChat, sessionId, workspacePath]);
  // "Freeze History + Tailwheel" partition (spec: docs/ui/chat-virtual-scroll.md "Cost derived per frame"):
  // The line scans executed in each frame of the snapshot below refer to the cache history segment by history, and only sweep the tail wheel.
  const rowsPartition = snapshot ? getConversationRowsPartition(snapshot.rows.window) : null;
  const confirmLifecycleRecovery = useConfirmDialog();
  const taskRestart = useSessionRuntimeRestart(
    workspacePath,
    sessionId,
    remoteSessionId,
    workspaceIdentity,
  );
  const runtimeReady =
    sessionId === null ||
    (state.status === "live" &&
      state.projectionReady !== false &&
      (!state.lifecycle || state.lifecycle.state === "ready") &&
      snapshot?.sessionId === sessionId &&
      (!snapshot.runtimeInitialization || snapshot.runtimeInitialization.status === "ready"));
  const newlyCreatedSessionIdRef = useRef<string | null>(null);
  const shareDraft = useConversationShareSelectionStore((storeState) =>
    sessionId ? storeState.drafts[sessionId] : undefined,
  );
  const shareDockState = useConversationShareSelectionStore((storeState) =>
    sessionId ? storeState.dockStates[sessionId] : undefined,
  );
  const shareDock = shareDockState ?? DEFAULT_CONVERSATION_SHARE_DOCK_STATE;
  const shareTitle = shareDock.title ?? snapshot?.meta.title?.trim() ?? sessionId ?? "";
  const shareDisclosureAccepted = shareDock.disclosureAccepted;
  const sharePublishing = shareDock.publishing;
  const shareProgress = shareDock.progress;
  const shareCompletedArtifacts = shareDock.completedArtifacts;
  const shareTotalArtifacts = shareDock.totalArtifacts;
  const publishedShareUrl = shareDock.publishedShareUrl;
  const shareError = shareDock.error;
  const shareWarnings = shareDock.warnings;
  const shareActive = shareDraft?.open === true;
  // The existence of the pending draft means it is in scope editing, avoiding the need to maintain a second set of stage/view states.
  const shareSelectionPanelVisible = shareActive && shareDraft?.pendingExcludedRowIds != null;
  const closeShare = useConversationShareSelectionStore((value) => value.closeShare);
  const updateShareDockState = useConversationShareSelectionStore((value) => value.updateDockState);
  const confirmShareSelection = useConversationShareSelectionStore(
    (value) => value.confirmSelectionEdit,
  );
  const beginShareSelection = useConversationShareSelectionStore(
    (value) => value.beginSelectionEdit,
  );
  const syncAvailableTurns = useConversationShareSelectionStore(
    (value) => value.syncAvailableTurns,
  );
  const toggleShareRow = useConversationShareSelectionStore((value) => value.togglePendingRow);
  const setAllPendingShareRows = useConversationShareSelectionStore(
    (value) => value.setAllPendingRowsSelected,
  );
  const deselectShareProductTurn = useConversationShareSelectionStore(
    (value) => value.deselectProductTurn,
  );
  const setShareAccessMode = useConversationShareSelectionStore((value) => value.setAccessMode);
  const setShareTtlMs = useConversationShareSelectionStore((value) => value.setTtlMs);
  const cancelShareSelection = useConversationShareSelectionStore(
    (value) => value.cancelSelectionEdit,
  );
  const dismissShareSelectionPanel = useCallback(() => {
    if (sessionId) cancelShareSelection(sessionId);
  }, [sessionId, cancelShareSelection]);
  const pendingShareRowIds = useMemo(
    () =>
      new Set(
        (shareDraft?.availableRowIds ?? []).filter(
          (id) =>
            !(shareDraft?.pendingExcludedRowIds ?? shareDraft?.excludedRowIds ?? []).includes(id),
        ),
      ),
    [shareDraft],
  );
  const pendingShareTurnCount = useMemo(
    () =>
      new Set([...pendingShareRowIds].map((id) => shareDraft?.productTurnIdByRowId[id] ?? id)).size,
    [pendingShareRowIds, shareDraft],
  );
  const shareRenderUnits = useMemo(
    // There is no need for a directory when sharing is not opened; originally each text delta repeatedly constructed the entire history and generated a sharing summary.
    () => (shareActive ? buildConversationTurnRenderUnits(snapshot?.rows.window ?? []) : null),
    [shareActive, snapshot?.rows.window],
  );
  const shareItems = useMemo(
    () =>
      shareRenderUnits
        ? buildConversationShareItems(shareRenderUnits, {
            assistantEmptyPreview: intl.formatMessage({
              id: "chat.turnNavigator.emptyAssistant",
            }),
            assistantRunningPreview: intl.formatMessage({
              id: "chat.turnNavigator.runningAssistant",
            }),
            userFallbackPreview: intl.formatMessage({
              id: "chat.turnNavigator.userFallback",
            }),
          })
        : [],
    [intl, shareRenderUnits],
  );
  const eligibleShareItems = useMemo(
    () => shareItems.filter((item) => !item.isRunning),
    [shareItems],
  );
  useEffect(() => {
    if (!sessionId || !shareActive) return;
    const rowsById = new Map((snapshot?.rows.window ?? []).map((row) => [row.rowId, row]));
    syncAvailableTurns(
      sessionId,
      eligibleShareItems.flatMap((item) => {
        const productTurnId = rowsById.get(item.rowId)?.productTurnId;
        return productTurnId ? [{ rowId: item.rowId, productTurnId }] : [];
      }),
    );
  }, [eligibleShareItems, sessionId, shareActive, snapshot?.rows.window, syncAvailableTurns]);
  const selectedShareProductTurnIds = useMemo(
    () =>
      sessionId
        ? getConversationShareSelectedProductTurnIds(
            useConversationShareSelectionStore.getState(),
            sessionId,
          )
        : [],
    [sessionId, shareDraft],
  );
  const preflightShareProductTurnIds = useMemo(
    // The selector preflight reads the draft to be confirmed; after cancellation, it automatically returns to the confirmed range and does not submit the selection in advance.
    () =>
      sessionId
        ? getConversationShareSelectedProductTurnIds(
            useConversationShareSelectionStore.getState(),
            sessionId,
            "pending",
          )
        : [],
    [sessionId, shareDraft],
  );
  const sharePreflightMetaRef = useRef<{
    revision: number;
    logEpoch: string;
    capabilitiesFingerprint: string;
    supportedArtifactTypes: readonly ConversationShareAllowedArtifact[];
    /** The validity range and publication go to the same authority (local Host or remote Source Server), and are refreshed with preflight. */
    ttlOptions?: ConversationShareTtlOptions;
  }>({
    revision: 0,
    logEpoch: "",
    capabilitiesFingerprint: "",
    supportedArtifactTypes: [],
  });
  const [sharePreflightVersion, setSharePreflightVersion] = useState(0);
  const selectedShareTurnFingerprints = useMemo(
    () =>
      new Map(
        preflightShareProductTurnIds.map((productTurnId) => [
          productTurnId,
          conversationShareTurnFingerprint(
            snapshot?.rows.window ?? [],
            productTurnId,
            workspacePath,
            {
              workspaceKey: workspaceIdentity?.trim() || workspacePath,
              remoteSessionId: remoteSessionId ?? "",
              sessionId: sessionId ?? "",
              revision: snapshot?.revision,
              logEpoch: snapshot?.logEpoch,
              capabilitiesFingerprint: sharePreflightMetaRef.current.capabilitiesFingerprint,
            },
          ),
        ]),
      ),
    [
      remoteSessionId,
      preflightShareProductTurnIds,
      sessionId,
      sharePreflightVersion,
      snapshot?.logEpoch,
      snapshot?.revision,
      snapshot?.rows.window,
      workspaceIdentity,
      workspacePath,
    ],
  );
  const eligibleShareProductTurnIds = useMemo(() => {
    if (eligibleShareItems.length === 0) return [];
    const rowsById = new Map((snapshot?.rows.window ?? []).map((row) => [row.rowId, row]));
    const seen = new Set<string>();
    return eligibleShareItems.flatMap((item) => {
      const productTurnId = rowsById.get(item.rowId)?.productTurnId;
      if (!productTurnId || seen.has(productTurnId)) return [];
      seen.add(productTurnId);
      return [productTurnId];
    });
  }, [eligibleShareItems, snapshot?.rows.window]);
  const sharePreflightCacheRef = useRef(new Map<string, ConversationShareTurnPreflightResult>());
  // If the transmission class fails, it will be cached as a blocking item by pressing turn. RPC cannot be triggered again just by changing the selection;
  // When retrying the token change, clear the cache and reinitiate to avoid a network jitter that may freeze the user in the selection phase.
  const [sharePreflightRetryToken, setSharePreflightRetryToken] = useState(0);
  const sharePreflightScopeKey = `${workspaceIdentity?.trim() || workspacePath}\u0000${remoteSessionId ?? ""}\u0000${sessionId ?? ""}`;
  const sharePreflightScopeKeyRef = useRef<string | null>(null);
  const sharePreflightCacheKey = useCallback(
    (productTurnId: string) =>
      conversationSharePreflightCacheKey(sharePreflightScopeKey, productTurnId),
    [sharePreflightScopeKey],
  );
  const retrySharePreflight = useCallback(() => {
    for (const productTurnId of preflightShareProductTurnIds) {
      sharePreflightCacheRef.current.delete(sharePreflightCacheKey(productTurnId));
    }
    setSharePreflightRetryToken((token) => token + 1);
    setSharePreflightVersion((version) => version + 1);
  }, [preflightShareProductTurnIds, sharePreflightCacheKey]);
  const shareHydratedSessionRef = useRef<string | null>(null);
  const sharePreflight = useMemo<ConversationSharePreflightState>(() => {
    if (!shareActive || !sessionId || compactForRemoteControl) {
      return { status: "idle" };
    }
    if (preflightShareProductTurnIds.length === 0) {
      return { status: "idle" };
    }
    const entries = preflightShareProductTurnIds.map((productTurnId) => {
      const entry = sharePreflightCacheRef.current.get(sharePreflightCacheKey(productTurnId));
      return entry?.turnFingerprint === selectedShareTurnFingerprints.get(productTurnId)
        ? entry
        : undefined;
    });
    if (entries.some((entry) => entry === undefined)) {
      return { status: "checking" };
    }
    const resolvedEntries = entries.filter(
      (entry): entry is ConversationShareTurnPreflightResult => entry !== undefined,
    );
    return {
      status: "ready",
      ...sharePreflightMetaRef.current,
      blockingIssues: aggregateConversationShareBlockingIssues(resolvedEntries),
      skippableWarnings: dedupeConversationShareIssues(
        resolvedEntries.flatMap((entry) => entry.skippableWarnings),
      ),
      deferredIssues: dedupeConversationShareIssues(
        resolvedEntries.flatMap((entry) => entry.deferredIssues),
      ),
      turnResults: resolvedEntries,
    };
  }, [
    compactForRemoteControl,
    sessionId,
    preflightShareProductTurnIds,
    selectedShareTurnFingerprints,
    sharePreflightCacheKey,
    shareActive,
    sharePreflightVersion,
  ]);

  useEffect(() => {
    if (sharePreflightScopeKeyRef.current === sharePreflightScopeKey) return;
    sharePreflightScopeKeyRef.current = sharePreflightScopeKey;
    sharePreflightCacheRef.current.clear();
    sharePreflightMetaRef.current = {
      revision: 0,
      logEpoch: "",
      capabilitiesFingerprint: "",
      supportedArtifactTypes: [],
    };
    setSharePreflightVersion((version) => version + 1);
  }, [sharePreflightScopeKey]);

  useEffect(() => {
    if (shareActive && sessionId) return;
    sharePreflightCacheRef.current.clear();
    sharePreflightMetaRef.current = {
      revision: 0,
      logEpoch: "",
      capabilitiesFingerprint: "",
      supportedArtifactTypes: [],
    };
    setSharePreflightVersion((version) => version + 1);
  }, [sessionId, shareActive]);

  useEffect(() => {
    // Preflight results are cached by turn: select/cancel only reaggregates currently selected items, only first time join or turn fingerprint
    // Only changes trigger RPC; the release phase still uses independent authoritative stat/read/SHA verification, and the cache here cannot be regarded as the final fact.
    const requestScopeKey = sharePreflightScopeKey;
    if (
      !shareActive ||
      !sessionId ||
      compactForRemoteControl ||
      preflightShareProductTurnIds.length === 0
    ) {
      return undefined;
    }
    const missingProductTurnIds = getMissingConversationSharePreflightTurnIds(
      sharePreflightScopeKey,
      preflightShareProductTurnIds,
      sharePreflightCacheRef.current,
      selectedShareTurnFingerprints,
    );
    if (missingProductTurnIds.length === 0) return undefined;
    const requestRows = snapshot?.rows.window ?? [];
    return scheduleConversationSharePreflightRequest({
      request: () =>
        conversationShareService.preflight({
          workspacePath,
          ...(workspaceIdentity ? { workspaceIdentity } : {}),
          ...(remoteSessionId ? { remoteSessionId } : {}),
          sessionId,
          selection: {
            kind: "productTurns",
            productTurnIds: missingProductTurnIds,
          },
        }),
      ...createConversationSharePreflightResponseHandlers({
        sessionId,
        workspacePath,
        workspaceIdentity,
        remoteSessionId,
        missingProductTurnIds,
        requestRows,
        selectedShareTurnFingerprints,
        sharePreflightCacheRef,
        sharePreflightMetaRef,
        sharePreflightCacheKey,
        isCurrent: () => shareActive && requestScopeKey === sharePreflightScopeKeyRef.current,
        onUpdated: () => setSharePreflightVersion((version) => version + 1),
      }),
    });
  }, [
    compactForRemoteControl,
    conversationShareService,
    remoteSessionId,
    preflightShareProductTurnIds,
    selectedShareTurnFingerprints,
    sharePreflightCacheKey,
    sharePreflightRetryToken,
    sharePreflightScopeKey,
    sessionId,
    shareActive,
    snapshot?.rows.window,
    workspaceIdentity,
    workspacePath,
  ]);
  const sessionLeaseReady = lease?.sessionId === sessionId;
  const shouldMeasureExistingSessionOpen =
    sessionLeaseReady && newlyCreatedSessionIdRef.current !== sessionId;
  useSessionOpenArmsTelemetry({
    sessionId,
    snapshot,
    openTiming: sessionLeaseReady ? state.openTiming : undefined,
    rendererTiming: sessionLeaseReady ? state.rendererTiming : undefined,
    openKind: sessionLeaseReady ? lease?.openKind : undefined,
    openTrigger,
    startedAt: sessionLeaseReady ? lease?.startedAt : undefined,
    status: state.status,
    lastError: state.lastError,
    enabled: shouldMeasureExistingSessionOpen,
    readOnly,
    reporter: platform,
  });
  useEffect(() => {
    const newlyCreatedSessionId = newlyCreatedSessionIdRef.current;
    if (newlyCreatedSessionId !== null && newlyCreatedSessionId !== sessionId) {
      newlyCreatedSessionIdRef.current = null;
    }
  }, [sessionId]);
  const mobilePlanInteractionReconcileTimersRef = useRef(
    new Map<string, ReturnType<typeof setTimeout>>(),
  );
  useEffect(() => {
    const timers = mobilePlanInteractionReconcileTimersRef.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, [lease, sessionId]);
  const handleMobilePlanInteractionAccepted = useCallback(
    (interactionId: string) => {
      if (!compactForRemoteControl || !lease) return;
      const timers = mobilePlanInteractionReconcileTimersRef.current;
      if (timers.has(interactionId)) return;
      const timer = setTimeout(() => {
        timers.delete(interactionId);
        const authoritativeSnapshot = lease.store.getState().snapshot;
        const stillPending = authoritativeSnapshot?.pendingInteractions.some(
          (interaction) => interaction.interactionId === interactionId,
        );
        if (!stillPending) return;
        // Bug root cause: Mobile phone plan receipt ACK and replayable clearing belong to two asynchronous paths; clearing frame
        // When lost, the old interaction will remain permanently. Reuse only when authoritative pending is still read after grace
        // It has same-sub recovery, does not hide pop-ups locally, and does not affect desktop continuity.
        logger.warn(
          "[v4-pane] After mobile phone Plan ACK, pending is not closed, triggering authority restoration.",
          {
            interactionId,
            sessionId,
            workspaceKey: workspaceIdentity?.trim() || workspacePath,
          },
        );
        lease.store.recoverFromStaleAuthority();
      }, MOBILE_PLAN_INTERACTION_RECONCILE_DELAY_MS);
      timers.set(interactionId, timer);
    },
    [compactForRemoteControl, lease, sessionId, workspaceIdentity, workspacePath],
  );
  const pluginReferenceIconsEnabled =
    isSessionPluginCatalogReady(state.status, sessionId, snapshot?.sessionId) &&
    rowsPartition !== null &&
    hasPluginReferenceRowsInPartition(rowsPartition);
  // The final signal of send_result: user messages are truly drawn into the conversation history. z-code does not have optimistic rendering,
  // The bubble must wait for the projection to flow back out of the userInput row before it appears, so ACK accepted cannot be considered as sending.
  // Use useEffect instead of store to subscribe to the callback - the effect runs after the DOM commit, when the bubble is already on the screen.
  useEffect(() => {
    const rows = snapshot?.rows.window;
    if (!rows || rows.length === 0) return;
    // Root cause of the bug: Originally, each streaming frame scanned the entire history line by line; if no notification was sent while waiting for rendering, it must be a no-op and skipped directly.
    if (!conversationTelemetry?.hasPendingSendRenders()) return;
    // You cannot just take the last userInput: the background result line may be inserted to the end immediately after.
    // If you only look at the tail, the user's own entry will be missed and misjudged as render_timeout. supervisor side press
    // The table to be rendered is O(1) filtered, and the old rows pushed by historical backfill/cut session reload will not be accidentally triggered.
    for (const row of rows) {
      if (row.kind === "userInput" && row.sourceCommandId) {
        conversationTelemetry.notifyUserInputRendered(row.sourceCommandId);
      }
    }
  }, [conversationTelemetry, snapshot]);
  const fileChangesRequestCache = useMemo(
    () => new Map<string, Promise<V4ConversationFileChangesResult>>(),
    [fileChanges, sessionId, snapshot?.logEpoch],
  );
  const [dismissedErrorKeys, setDismissedErrorKeys] = useState<readonly string[]>([]);
  const [sendSubmissionError, setSendSubmissionError] = useState<PixCodeUiError | null>(null);
  const [dropTargetController, handleDropTargetControllerChange] = useConversationDropTarget(
    onDropTargetControllerChange,
  );
  const readOnlyDropTargetController = useMemo<ConversationDropTargetController>(
    () => ({
      active: false,
      kind: null,
      onDragLeave: () => {},
      onDragOver: (event) => {
        if (!isConversationFileDrag(event.dataTransfer)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "none";
      },
      onDrop: (event) => {
        if (!isConversationFileDrag(event.dataTransfer)) return;
        event.preventDefault();
        event.stopPropagation();
      },
    }),
    [],
  );
  const effectiveDropTargetController = readOnly
    ? readOnlyDropTargetController
    : dropTargetController;
  const isMobileTextInputViewport = useIsMobileTextInputViewport();

  // The latest value read by the stable callback is transparently transmitted through ref to prevent the callback from relying on snapshots/texts that change frequently.
  const snapshotRef = useRef<ConversationSnapshot | null>(snapshot);
  const sessionIdRef = useRef(sessionId);
  const [highspeedOwner, setHighspeedOwner] = useState<{ key: string | null; generation: number }>({
    key: null,
    generation: 0,
  });
  useEffect(() => {
    let generation = 0;
    let disposed = false;
    const refresh = (changed = false) => {
      const current = ++generation;
      if (changed) resetHighspeedHealthyAttempts();
      void highspeedCardService
        .getCurrentOwnerKey()
        .then((key) => {
          if (!disposed && current === generation) setHighspeedOwner({ key, generation: current });
        })
        .catch(() => {
          if (!disposed && current === generation)
            setHighspeedOwner({ key: null, generation: current });
        });
    };
    const subscription = oauthService.onDidChangeSession(() => refresh(true));
    refresh();
    return () => {
      disposed = true;
      subscription.dispose();
    };
  }, [highspeedCardService, oauthService]);
  const [activeHighspeedCard, setActiveHighspeedCard] = useState<HighspeedCardSnapshot | null>(
    null,
  );
  const invalidateActiveHighspeedCard = useCallback(
    (cardId: string, failureKey: string) => {
      if (!claimHighspeedCardInvalidation(failureKey)) return;
      void highspeedCardService
        .invalidateCard(cardId)
        .then(() => {
          // Bug root cause: If the card remains in the service after Highspeed fails, Composer will continue to display the acceleration state and lock the model selection.
          // Service invalidates the only truth by cardId, and then clears the display projection of the same card; the old failure cannot clear the new card drawn later.
          setActiveHighspeedCard((current) => (current?.cardId === cardId ? null : current));
        })
        .catch((error) => {
          releaseHighspeedCardInvalidation(failureKey);
          logger.warn("[highspeed] Failed to invalidate the failed accelerator card", {
            cardId,
            error: error instanceof Error ? error.message : String(error),
            sessionId,
          });
        });
    },
    [highspeedCardService, sessionId],
  );
  // A one-time request to activate the animation: only the new hit is registered by the sending path draw, and the composer locks the entry method and then consumes it.
  const [highspeedActivationCardId, setHighspeedActivationCardId] = useState<string | null>(null);
  // The identity of the card most recently presented to this pane: restores and reuses of the same card are judged not to be new hits.
  const presentedHighspeedCardIdRef = useRef<string | null>(null);
  const highspeedMetricsInFlightRef = useRef(new Set<string>());
  const selectHighspeed = useShallow(getHighspeedSessionDependencies);
  const highspeedState = useSyncExternalStore(
    subscribeHighspeedTurns,
    () => selectHighspeed(sessionId),
    () => selectHighspeed(sessionId),
  );
  const [highspeedAutoShareClock, refreshHighspeedAutoShareClock] = useState(0);
  const dispatchCommandRef = useRef<
    | ((
        type: CommandType,
        payload: Record<string, unknown>,
        targetSessionId: string | null,
        baseRevision?: number,
        baseLogEpoch?: string,
      ) => Promise<CommandAck>)
    | null
  >(null);
  const autoOpenedAssistantPptxKeysRef = useRef<Set<string>>(new Set());
  const assistantPreviewPptxGateRef = useRef(createAssistantPreviewPptxAutoOpenGateState());
  const [assistantPreviewPptxAutoOpenTarget, setAssistantPreviewPptxAutoOpenTarget] =
    useState<AssistantPreviewPptxAutoOpenTarget | null>(null);
  const autoLoadIncompleteTurnCursorRef = useRef<string | null>(null);
  snapshotRef.current = snapshot;
  sessionIdRef.current = sessionId;
  const handleAutoOpenAssistantPptx = useCallback(
    (request: AssistantPreviewCardsAutoOpenRequest) => {
      if (!onAutoOpenAssistantPptx || request.sources.length === 0) return;
      if (autoOpenedAssistantPptxKeysRef.current.has(request.key)) return;
      autoOpenedAssistantPptxKeysRef.current.add(request.key);
      onAutoOpenAssistantPptx(request);
    },
    [onAutoOpenAssistantPptx],
  );
  const composerDraftStateRef = useRef({ hasContent: false, busy: false });
  // Used in composer editing mode to determine "whether it has been changed": it is only read when switching the editing target.
  const composerTextRef = useRef("");
  const composerEditWorkspaceModeRef = useRef<"preserve" | "rewind">("preserve");
  const [composerEditSubmitRequest, setComposerEditSubmitRequest] = useState(0);
  const timelineScrollToBottomRef = useRef<(() => void) | null>(null);
  const timelineScrollToQueryRef = useRef<
    ((target: { unitIndex: number; rowId: number }) => void) | null
  >(null);
  const conversationLayoutContainerRef = useRef<HTMLDivElement>(null);
  const workspaceKey = workspaceIdentity?.trim() || workspacePath;
  // pane increments the generation each time the Task/Workspace is re-bound: A → B → A. After that, the sessionId is the same but the generation is different.
  // Like sessionIdRef, it is synchronized during the rendering period for sending callbacks across await to read the latest binding.
  const paneBindingKey = `${workspaceKey}\u0000${sessionId ?? ""}`;
  const paneBindingRef = useRef({ key: paneBindingKey, generation: 0 });
  if (paneBindingRef.current.key !== paneBindingKey) {
    paneBindingRef.current = {
      key: paneBindingKey,
      generation: paneBindingRef.current.generation + 1,
    };
  }
  useEffect(() => {
    let disposed = false;
    if (!sessionId) {
      setActiveHighspeedCard(null);
      return () => undefined;
    }
    void highspeedCardService
      .getSnapshot()
      .then((serviceSnapshot) => {
        if (disposed) return;
        const card = serviceSnapshot.card;
        const now = Date.now();
        if (!card || card.taskId !== sessionId || card.expiresAt <= now) {
          setActiveHighspeedCard(null);
          return;
        }
        presentedHighspeedCardIdRef.current = card.cardId;
        setActiveHighspeedCard(card);
      })
      .catch((error) => {
        if (disposed) return;
        setActiveHighspeedCard(null);
        logger.warn(
          "[highspeed] Failed to read the card status, the input box is displayed in the normal state",
          {
            error: error instanceof Error ? error.message : String(error),
            sessionId,
          },
        );
      });
    return () => {
      disposed = true;
    };
  }, [highspeedCardService, sessionId]);
  useEffect(() => {
    if (!activeHighspeedCard) return;
    const cardId = activeHighspeedCard.cardId;
    const expiresAt = activeHighspeedCard.expiresAt;
    // Root cause of the bug: Clearing the card once only relied on one-time setTimeout; the page was frozen by Chromium when the window was hidden/screen rested,
    // The timer stops, and the backlog of timeout after waking up is not triggered for a long time, while the composer countdown reads Date.now() every second
    // interval, wake up and self-heal - a zombie card appears that says "the countdown has reached 00:00:00 but the input box accelerates and does not exit".
    // It can only wait for the prepareTurn of the next message to be revived. When you return to the window, it will be revalued according to the real clock: the expired card will be cleared immediately.
    // The remaining duration of unexpired re-hanging (same caliber as the clock compensation shared below, spec §9.2/§9.3).
    const clearIfExpired = () => {
      if (Date.now() < expiresAt) return false;
      setActiveHighspeedCard((current) => (current?.cardId === cardId ? null : current));
      return true;
    };
    if (clearIfExpired()) return;
    let timer: number | undefined;
    const arm = () => {
      window.clearTimeout(timer);
      // Bug root cause: setTimeout is timed according to a monotonic clock, and the expiration judgment reads the wall clock Date.now(); the millisecond deviation between the two or
      // NTP callback causes the timer to fire before the wall clock expires. When only determining not to rehang, the accelerated state of the window that stays in the foreground will never exit.
      timer = window.setTimeout(() => {
        if (!clearIfExpired()) arm();
      }, expiresAt - Date.now());
    };
    arm();
    const refreshFromWindowWake = () => {
      if (document.visibilityState === "hidden") return;
      if (!clearIfExpired()) arm();
    };
    document.addEventListener("visibilitychange", refreshFromWindowWake);
    window.addEventListener("focus", refreshFromWindowWake);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refreshFromWindowWake);
      window.removeEventListener("focus", refreshFromWindowWake);
    };
  }, [activeHighspeedCard]);
  useEffect(() => {
    if (!sessionId) return;
    const nextAutoShareAt = resolveNextHighspeedAutoShareAt(sessionId);
    if (nextAutoShareAt === null) return;
    const delayMs = Math.max(0, nextAutoShareAt - Date.now()) + 20;
    // Bug root cause: The old logic uses Turn completion as the sharing clock, and the card is released at the end of the first round; here the entire card is used
    // expiresAt wakes up the aggregation process. If there is still Turn running when the card expires, wait for its completion event to be triggered again.
    const timer = window.setTimeout(
      () => refreshHighspeedAutoShareClock((revision) => revision + 1),
      delayMs,
    );
    return () => window.clearTimeout(timer);
  }, [highspeedState, sessionId]);
  useEffect(() => {
    if (!sessionId) return;
    // Bug root cause (2026-08-31): Expiration wake-up relies on renderer setTimeout; the page is blocked when the window is hidden/occluded
    // Chromium freezes, the timer stops, card-level TPS sampling and completion state persistence stop in place, and the footer view button
    // It remains gray until the user sends another message and is revived by the store version number change (violating spec 9.3 "Expiration Boundary"
    // Re-rendering is triggered by the session time clock and does not require the user to send another message"). Make it up immediately when you return to the window
    // Clock; each entrance of the aggregate link has claim/idempotent protection, and repeated triggering has no side effects.
    const refreshFromWindowWake = () => {
      if (document.visibilityState === "hidden") return;
      refreshHighspeedAutoShareClock((revision) => revision + 1);
    };
    document.addEventListener("visibilitychange", refreshFromWindowWake);
    window.addEventListener("focus", refreshFromWindowWake);
    return () => {
      document.removeEventListener("visibilitychange", refreshFromWindowWake);
      window.removeEventListener("focus", refreshFromWindowWake);
    };
  }, [refreshHighspeedAutoShareClock, sessionId]);
  useEffect(() => {
    if (!sessionId || snapshot?.sessionId !== sessionId) return;
    const terminalStates = new Set(["completedSuccess", "completedInterrupted", "failed"]);
    const partition = getConversationRowsPartition(snapshot.rows.window);
    // Only rows with highspeed metadata and sourceCommandId will be used by hydration; the history segment index is cached by reference.
    hydrateHighspeedTurnsFromTranscript(
      sessionId,
      listHighspeedInputRows(partition).map((row) => ({
        sourceCommandId: row.sourceCommandId,
        createdAt: row.createdAt,
        highspeed: row.highspeed,
      })),
    );
    const pendingTurns = listPendingHighspeedTurns(sessionId);
    for (const record of pendingTurns) {
      const userRow = findUserInputBySourceCommandId(partition, record.sourceCommandId);
      if (userRow && !userRow.highspeed) {
        // Bug root cause: Highspeed queue first registers statistics during admission ACK; if the card has expired when it is actually upgraded,
        // The CLI will remove the Highspeed intent and use the original model. Cancel pre-registration with authoritative user row to avoid ordinary
        // Output was incorrectly counted into Highspeed shares.
        discardHighspeedTurn(record.sourceCommandId);
        continue;
      }
      const header = findTurnHeaderBySourceCommandId(partition, record.sourceCommandId);
      // Diagnosis (debug, triggered frequently with snapshots): When the completion statistics cannot be collected for a long time, the log will directly identify where the card is.
      if (!header) {
        logger.debug(
          "[highspeed] turn statistics not completed: turnHeader missing in rows.window",
          {
            sourceCommandId: record.sourceCommandId,
          },
        );
        continue;
      }
      if (!terminalStates.has(header.state) || header.outputTokens === undefined) {
        logger.debug(
          "[highspeed] turn statistics are not completed: turnHeader is not final or has no outputTokens",
          {
            sourceCommandId: record.sourceCommandId,
            state: header.state,
            hasOutputTokens: header.outputTokens !== undefined,
          },
        );
        continue;
      }
      const durationMs = Math.max(
        0,
        header.activeMs ?? (header.endedAt !== undefined ? header.endedAt - header.startedAt : 0),
      );
      completeHighspeedTurn({
        sourceCommandId: record.sourceCommandId,
        outputTokens: header.outputTokens,
        durationMs,
        ...(header.modelDurationMs !== undefined
          ? { modelDurationMs: header.modelDurationMs }
          : {}),
        ...(header.toolDurationMs !== undefined ? { toolDurationMs: header.toolDurationMs } : {}),
        ...(header.otherDurationMs !== undefined
          ? { otherDurationMs: header.otherDurationMs }
          : {}),
      });
    }

    const autoShareNow = Date.now();
    for (const card of listExpiredHighspeedCardsAwaitingTps(sessionId, autoShareNow)) {
      if (card.ownerKey !== highspeedOwner.key) continue;
      const attempt = claimHighspeedHealthyAttempt(card.cardId, card.allTurnsCompleted);
      if (!attempt) {
        // Diagnosis (debug): once for each card expiration + once for re-checking after completion. When the opportunity is exhausted and there is still no TPS, the sharing link will inevitably stop.
        logger.debug(
          "[highspeed] Card-level healthy query opportunities have been exhausted, and there is still no valid TPS",
          {
            cardId: card.cardId,
            allTurnsCompleted: card.allTurnsCompleted,
          },
        );
        continue;
      }
      void highspeedCardService
        .healthy(card.cardId, card.ownerKey)
        .then((usage) => {
          if (!usage) {
            releaseHighspeedHealthyAttempt(attempt);
            return;
          }
          if (usage.completionTokens <= 0 || usage.durationSeconds <= 0) {
            logger.warn(
              "[highspeed] Card level healthy did not return a valid TPS, please check again after this round is completed.",
              {
                cardId: card.cardId,
                completionTokens: usage.completionTokens,
                durationSeconds: usage.durationSeconds,
              },
            );
            return;
          }
          setHighspeedCardTps(card.cardId, usage.completionTokens / usage.durationSeconds);
        })
        .catch((error) => {
          logger.warn(
            "[highspeed] Card level healthy query failed, please check again after this round is completed.",
            {
              cardId: card.cardId,
              error: error instanceof Error ? error.message : String(error),
            },
          );
        });
    }

    const dispatch = dispatchCommandRef.current;
    if (dispatch) {
      for (const record of listHighspeedTurnsAwaitingMetricsPersistence(sessionId)) {
        if (!record.metrics || highspeedMetricsInFlightRef.current.has(record.sourceCommandId)) {
          continue;
        }
        const userRow = findUserInputBySourceCommandId(partition, record.sourceCommandId);
        const regularTps = record.card.regularTps ?? userRow?.highspeed?.regularTps;
        const highspeedTps = getHighspeedCardTps(record.card.cardId);
        // Diagnosis (debug): The lack of persistence preconditions will cause the round to stay in the waiting queue forever, and the silent skip cannot be positioned.
        if (!userRow || !userRow.entityId || !regularTps || !highspeedTps) {
          logger.debug(
            "[highspeed] The completion state persistence prefix is ​​missing and will not be distributed this round.",
            {
              sourceCommandId: record.sourceCommandId,
              userRowInWindow: userRow !== undefined && userRow !== null,
              hasEntityId: Boolean(userRow?.entityId),
              hasRegularTps: Boolean(regularTps),
              hasCardTps: Boolean(highspeedTps),
            },
          );
          continue;
        }
        const savedDurationMs = calculateHighspeedSavedDurationFromMetrics(
          record.metrics,
          regularTps,
          highspeedTps,
        );
        highspeedMetricsInFlightRef.current.add(record.sourceCommandId);
        let metricsPersisted = false;
        void dispatch(
          "setHighspeedMetrics",
          {
            target: { rowId: userRow.rowId, entityId: userRow.entityId },
            regularTps,
            outputTokens: record.metrics.outputTokens,
            durationMs: record.metrics.durationMs,
            highspeedTps,
            savedDurationMs,
            ...(record.metrics.modelDurationMs !== undefined
              ? { modelDurationMs: record.metrics.modelDurationMs }
              : {}),
            ...(record.metrics.toolDurationMs !== undefined
              ? { toolDurationMs: record.metrics.toolDurationMs }
              : {}),
            ...(record.metrics.otherDurationMs !== undefined
              ? { otherDurationMs: record.metrics.otherDurationMs }
              : {}),
          },
          sessionId,
          snapshot.revision,
          snapshot.logEpoch,
        )
          .then((ack) => {
            if (ack.status !== "accepted" && ack.status !== "duplicate") {
              logger.warn("[highspeed] Completion statistics persistence rejected", {
                reasonCode: ack.reasonCode,
                sourceCommandId: record.sourceCommandId,
                status: ack.status,
              });
              return;
            }
            markHighspeedTurnMetricsPersisted(record.sourceCommandId, savedDurationMs);
            metricsPersisted = true;
          })
          .catch((error) => {
            logger.warn("[highspeed] Failed to persist completion statistics", {
              error: error instanceof Error ? error.message : String(error),
              sourceCommandId: record.sourceCommandId,
            });
          })
          .finally(() => {
            highspeedMetricsInFlightRef.current.delete(record.sourceCommandId);
            // Bug root cause: store updates triggered by persistent ACK may be consumed by React before in-flight cleanup.
            // As a result, this round of recalculation is skipped; explicitly wake up once after the ACK is successful to avoid having to send the next prompt.
            if (metricsPersisted) {
              refreshHighspeedAutoShareClock((revision) => revision + 1);
            }
          });
      }
    }

    for (const candidate of listHighspeedCardAutoShareCandidates(sessionId)) {
      if (candidate.expiresAt > autoShareNow) continue;
      // Root cause of the bug: Only cleaning in-flight after failure will cause subsequent snapshots to trigger automatic sharing repeatedly, eventually reaching 429.
      if (!claimHighspeedCardAutoShare(candidate.cardId, autoShareNow)) continue;
      // The sharing card is changed to client-generated and no longer requests the back-end share interface; after expiration, local statistics are directly released to the lower left corner.
      browserGlobalNoticeStore?.publish(
        buildHighspeedShareNotice({ cardId: candidate.cardId, metrics: candidate.metrics }),
      );
      markHighspeedCardAutoShared(candidate.cardId);
    }

    // Diagnosis (debug, triggered frequently with snapshot): When the card has expired, sharing has never been attempted, and no candidate has been selected,
    // Directly output the cause of the blocking. 2026-08-31 The sharing card in the lower left corner stayed on the old card for 36 minutes without any logs to check.
    // The root cause is that all these gates were silently skipped before.
    for (const cardId of listHighspeedCardsAwaitingAutoShare(sessionId, autoShareNow)) {
      const blockers = collectHighspeedCardShareBlockers(cardId);
      if (blockers.length > 0) {
        logger.debug(
          "[highspeed] The card has expired but has not entered automatic sharing. Reason for blocking.",
          {
            cardId,
            blockers,
          },
        );
      }
    }
  }, [
    highspeedAutoShareClock,
    highspeedCardService,
    highspeedOwner,
    highspeedState,
    sessionId,
    snapshot,
  ]);
  const workspaceConfigOptions = usePixCodeSessionStore(
    (store) => store.getWorkspaceState(workspacePath, workspaceIdentity).configOptions,
  );
  useEffect(() => {
    if (
      !sessionId ||
      snapshot?.sessionId !== sessionId ||
      !snapshot.config.provider.trim() ||
      !snapshot.config.model.trim() ||
      !workspaceConfigOptions?.length
    ) {
      return;
    }
    // Reason for the bug: V4 session configuration only exists ConversationSnapshot, and the legacy task configuration bucket is always empty;
    // When a user creates a new task from a custom model session, startDraft can only inherit the workspace default model.
    // Here only the authoritative configuration is stacked into the complete directory and cached by task, without changing the session or workspace fact source.
    usePixCodeSessionStore
      .getState()
      .setTaskConfigOptions(
        workspacePath,
        sessionId,
        projectSessionConfigToTaskConfigOptions(workspaceConfigOptions, snapshot.config),
        workspaceIdentity,
      );
  }, [
    sessionId,
    snapshot?.config.mode,
    snapshot?.config.model,
    snapshot?.config.provider,
    snapshot?.config.thought,
    snapshot?.sessionId,
    workspaceConfigOptions,
    workspaceIdentity,
    workspacePath,
  ]);
  useEffect(() => {
    const scopeKey = `${workspaceKey}\u0000${sessionId ?? "draft"}`;
    const enabled = Boolean(onAutoOpenAssistantPptx && focused && sessionId);
    const result = advanceAssistantPreviewPptxAutoOpenGate(assistantPreviewPptxGateRef.current, {
      enabled,
      scopeKey,
      logEpoch: snapshot?.logEpoch,
      phase: snapshot?.control.phase,
      completedTurn: resolveLatestCompletedAssistantPreviewTurn(snapshot?.rows.window ?? []),
    });
    assistantPreviewPptxGateRef.current = result.state;
    if (result.target !== undefined) {
      setAssistantPreviewPptxAutoOpenTarget(result.target);
    }
  }, [
    focused,
    onAutoOpenAssistantPptx,
    sessionId,
    snapshot?.control.phase,
    snapshot?.logEpoch,
    snapshot?.rows.window,
    workspaceKey,
  ]);
  useEffect(() => {
    // Prevent the old key from being used after switching workspace/session/logEpoch; the key itself has been isolated, and cleaning is only
    // Life cycle boundary to avoid Set growth with the number of sessions in long-term workbench.
    autoOpenedAssistantPptxKeysRef.current.clear();
  }, [sessionId, snapshot?.logEpoch, workspaceKey]);
  const composerTextInsertRequest = usePixCodeSessionStore(
    (store) => store.getWorkspaceState(workspacePath, workspaceIdentity).composerTextInsertRequest,
  );
  const timelineBottomRequest = usePixCodeSessionStore(
    (store) => store.getWorkspaceState(workspacePath, workspaceIdentity).timelineBottomRequest,
  );
  const draftRuntimeInvalidationVersion = usePixCodeSessionStore(
    (store) =>
      store.getWorkspaceState(workspacePath, workspaceIdentity).draftRuntimeInvalidationVersion,
  );
  const handleExternalTextInsertApplied = useCallback(
    (requestId: number) => {
      usePixCodeSessionStore
        .getState()
        .clearComposerTextInsertRequest(workspacePath, requestId, workspaceIdentity);
    },
    [workspaceIdentity, workspacePath],
  );
  // The configuration/sending sequence only belongs to the current session, and A's slow receipt cannot block B.
  const configCommandBarrier = useMemo(
    () => createConfigCommandBarrier(),
    [workspaceKey, sessionId],
  );
  // Soft auditing is not blocking interaction and cannot hide Composer or disable selection references.
  const blockingInteractionId =
    snapshot?.pendingInteractions.find(
      (interaction) => interaction.payload.kind !== "workspaceHookReview",
    )?.interactionId ?? null;
  const panePresentation = useConversationPanePresentation();
  const isFloatingPresentation = panePresentation.presentation === "floating";
  const isRunning = Boolean(snapshot?.control.canStop);
  const { reportFloatingStatus } = panePresentation;
  const floatingOwnerKey = sessionId ?? "__draft__";
  // In the floating window mode, the last round (the running status, duration and final answer of the same render unit) is reported from the timeline;
  // The record carries the owner, and the digest of the old session will not be mixed into the new session after switching sessions.
  const [floatingLatestTurn, setFloatingLatestTurn] = useState<{
    ownerKey: string;
    summary: ConversationLatestTurnSummary;
  } | null>(null);
  const handleFloatingLatestTurnSummaryChange = useCallback(
    (summary: ConversationLatestTurnSummary) =>
      setFloatingLatestTurn({ ownerKey: floatingOwnerKey, summary }),
    [floatingOwnerKey],
  );
  const floatingLatestTurnSummary =
    isFloatingPresentation && floatingLatestTurn?.ownerKey === floatingOwnerKey
      ? floatingLatestTurn.summary
      : null;
  const floatingTurnKey = floatingLatestTurnSummary?.turnKey ?? null;
  const floatingTurnRunning = floatingLatestTurnSummary?.running ?? false;
  const floatingTurnAnswer = floatingLatestTurnSummary?.answer ?? null;
  const hasFloatingLatestTurn = floatingLatestTurnSummary !== null;
  useEffect(() => {
    // The full view floating window only displays the status of the focus pane; when docked, reportFloatingStatus is noop.
    if (!focused) return;
    reportFloatingStatus({
      running: isRunning,
      blockingInteractionId,
      ownerKey: floatingOwnerKey,
      latestTurn: hasFloatingLatestTurn
        ? { turnKey: floatingTurnKey, running: floatingTurnRunning, answer: floatingTurnAnswer }
        : null,
    });
  }, [
    blockingInteractionId,
    floatingOwnerKey,
    floatingTurnAnswer,
    floatingTurnKey,
    floatingTurnRunning,
    focused,
    hasFloatingLatestTurn,
    isRunning,
    reportFloatingStatus,
  ]);
  const selectionSideChatKey = sessionId
    ? buildSelectionSideChatKey(workspaceKey, sessionId)
    : null;
  const selectionSideActionBlocked = useSyncExternalStore(
    subscribeSelectionSideChatRuntime,
    () =>
      activeSelectionSideChatSessionId
        ? isSelectionSideChatBlocked(activeSelectionSideChatSessionId)
        : false,
    () => false,
  );
  const timelineScrollMemoryKey = buildChatSessionScrollMemoryKey({
    workspacePath,
    workspaceIdentity,
    paneId,
    sessionId,
    taskId: null,
  });

  const {
    agentStartupAllowed: providerAgentStartupAllowed,
    error: draftModelReadinessError,
    dismissError: dismissDraftModelReadinessError,
    ensureReadyForSend: ensureDraftModelReadyForSend,
    markProviderNotReady: markDraftProviderNotReady,
  } = useDraftModelReadinessGate({
    workspacePath,
    workspaceIdentity,
    provider,
    sessionId,
    modelSelectionService,
  });

  // Cold recovery may first connect to the remote end and then restore the project ownership; at this time, the warm-up will issue the creation of a missing projectId and fail repeatedly.
  // Directly use the ownership of the draft owner as the creation prerequisite, and recover naturally after selecting the project; formal sessions and local uncategorization are not restricted.
  const draftProjectReady =
    sessionId !== null ||
    !isRemoteWorkspaceIdentity(workspaceIdentity ?? "") ||
    Boolean(composerProjectId);
  const draftAgentStartupAllowed =
    providerAgentStartupAllowed && remoteAvailable && draftProjectReady;

  // Composer editing mode: The draft is switched to the edit scope (docs/ui/composer-edit-mode.md), and the original draft remains in the original scope.
  const composerEditScopeId = useComposerEditStore((store) =>
    sessionId
      ? store.sessions[composerEditSessionKey(workspaceKey, sessionId)]?.scopeId
      : undefined,
  );
  // Composer saves the renderer intent of the next Submission; the prewarm session only carries draft preheating.
  const {
    composerDraft,
    composerDraftScopeToken,
    modelSelectionRead,
    draftConfig,
    draftConfigRef,
    resolveInitialDraftConfig,
    handleDraftSelectModel,
    handleDraftSelectThought,
    handleDraftSwitchMode,
    observeDraftPermissionGrant,
    promoteComposerDraft,
    captureAcceptedModelSelection,
    replaceComposerDraft,
    stageComposerContent,
    captureComposerContentLifecycleCommit,
    captureComposerSubmissionDraftTransaction,
    updateComposerContent,
    persistComposerContent,
    keepEditConfigOnExit,
    modelMigrationNotice,
    markModelMigrationNoticeShown,
    dismissModelMigrationNotice,
  } = useDraftConfigControl({
    workspacePath,
    workspaceIdentity,
    provider,
    sessionId,
    sessionConfig: runtimeReady && snapshot?.sessionId === sessionId ? snapshot.config : null,
    agentStartupAllowed: draftAgentStartupAllowed,
    modelSelectionService,
    editScopeId: composerEditScopeId ?? null,
  });
  // Bubble after server-side rule migration draft model: The copy only comes from the server, and is taken according to the interface language of this device;
  // If you can't get it, no bubble will pop up, and "prompt" will not be recorded. The copy is displayed as is, without placeholder formatting.
  // Before the language setting is read, the locale is just a placeholder value and cannot be displayed and recorded as "prompted" accordingly.
  const modelGuideMessage =
    modelMigrationNotice && localeResolved
      ? resolveDraftModelMigrationNoticeText(modelMigrationNotice, locale)
      : null;
  const modelGuide = useMemo(
    () =>
      modelGuideMessage
        ? {
            message: modelGuideMessage,
            dismissLabel: intl.formatMessage({ id: "common.close" }),
            onShown: markModelMigrationNoticeShown,
            onDismiss: dismissModelMigrationNotice,
          }
        : null,
    [dismissModelMigrationNotice, intl, markModelMigrationNoticeShown, modelGuideMessage],
  );
  useEffect(() => {
    if (
      !sessionId ||
      snapshot?.sessionId !== sessionId ||
      snapshot.control.phase !== "error" ||
      !snapshot.control.lastError ||
      activeHighspeedCard?.taskId !== sessionId
    ) {
      return;
    }
    const lastError = snapshot.control.lastError;
    const attribution = lastError.attribution;
    if (attribution?.highspeedCardId !== undefined) {
      // The new Agent uses string/null to clearly express whether to use Highspeed in this round, and fails to hit the return statement during the creation period or request period.
      // But there is no fallback target to create when publishing highspeedFallbackUnavailable (spec §2.2 Return card on failure).
      // Bug root cause: only two directory error codes provider_not_found / model_not_found were recognized here. Request period 3402 or network
      // There is no fallback event when failure has nowhere to go. The code of TurnError is the provider error code "3402", which is missed by the whitelist.
      // The card remains locked in the model selector and the expired card will be reused in the next round. When canceling a card, only look at the structured facts released by Core and no longer press the error code.
      // Inference: Errors that do not participate in the return, such as window overflow and local runtime failure, do not have this field and will not invalidate the card by mistake.
      if (
        attribution.highspeedCardId !== activeHighspeedCard.cardId ||
        attribution.highspeedFallbackUnavailable !== true
      ) {
        return;
      }
    } else if (
      !["provider_not_found", "model_not_found"].includes(lastError.code) ||
      lastError.at < activeHighspeedCard.issuedAt
    ) {
      // Compatible with old Agents (no highspeedCardId field): only accept model directory errors as recovery boundary, avoid tools or local runtime
      // The error invalidates the card; the wrong final state remains in the projection until the start of the next round, and the card draw occurs before sending, and the time lower bound ensures that the previous round
      // The directory error cannot clear the new card that was just drawn (the claim key contains the new cardId, which cannot be prevented by deduplication).
      return;
    }
    // It is still invalidated by the Service owner by cardId, and nextDrawAt is retained for cooling.
    invalidateActiveHighspeedCard(
      activeHighspeedCard.cardId,
      `turn-error:${sessionId}:${lastError.at}:${activeHighspeedCard.cardId}`,
    );
  }, [activeHighspeedCard, invalidateActiveHighspeedCard, sessionId, snapshot]);

  useEffect(() => {
    if (!sessionId || snapshot?.sessionId !== sessionId) return;
    const now = Date.now();
    // Only userInput with highspeed metadata and sourceCommandId may have fallbackAt; history segments are cached by reference.
    for (const row of listHighspeedInputRows(getConversationRowsPartition(snapshot.rows.window))) {
      if (row.highspeed.fallbackAt === undefined) continue;
      const sourceCommandId = row.sourceCommandId;
      if (
        !compactForRemoteControl &&
        activeHighspeedCard?.taskId === sessionId &&
        activeHighspeedCard.cardId === row.highspeed.cardId
      ) {
        // Bug root cause: The historical fallback line has unconditionally invalidated the "current card", the old card event will mistakenly renew the card, and the mobile phone will also call
        // Unopened write RPC. Equity write operations only accept the precise identity of the Service's current card; Toast still independently displays historical facts.
        invalidateActiveHighspeedCard(
          row.highspeed.cardId,
          `fallback:${sourceCommandId}:${row.highspeed.cardId}`,
        );
      }
      if (
        focused &&
        now - row.highspeed.fallbackAt >= -5_000 &&
        now - row.highspeed.fallbackAt <= 15_000 &&
        claimHighspeedFallbackToast(sourceCommandId)
      ) {
        // Card expiration and acceleration service unavailability prompts respectively; old data does not have a fallbackReason and is processed according to the card expiration document.
        toast(
          intl.formatMessage({
            id:
              row.highspeed.fallbackReason === "highspeed_card_expired" ||
              row.highspeed.fallbackReason === undefined
                ? "chat.highspeed.cardExpiredFallback"
                : "chat.highspeed.requestFailedFallback",
          }),
        );
      }
    }
  }, [
    activeHighspeedCard,
    compactForRemoteControl,
    focused,
    intl,
    invalidateActiveHighspeedCard,
    sessionId,
    snapshot,
  ]);
  const modelSelectionView =
    modelSelectionRead.state.status === "ready" ? modelSelectionRead.state.view : null;
  // Rereading selection does not mean that the Provider directory is invalid. The historical name follows the same Host directory retained by the hook.
  // Avoid falling back to the internal ID first and then jumping back to the name; committing the configuration still only uses the full view of ready.
  const modelSelectionDisplayView =
    modelSelectionView ??
    (modelSelectionRead.state.status === "loading" ? modelSelectionRead.state.catalog : null);
  const draftModelSelectionRevisionRef = useRef<number | null>(null);
  useEffect(() => {
    if (sessionId !== null) {
      draftModelSelectionRevisionRef.current = null;
      return;
    }
    const revision = modelSelectionView?.revision ?? null;
    const previousRevision = draftModelSelectionRevisionRef.current;
    draftModelSelectionRevisionRef.current = revision;
    if (
      revision === null ||
      previousRevision === null ||
      revision === previousRevision ||
      (draftConfigRef.current.provider && draftConfigRef.current.model)
    ) {
      return;
    }
    // Reason for the bug: During cold start, the normal Provider will let the draft warm up first, and then the Account Overlay will enter.
    // Selection View. The old warm-up session freezes the early fallback, even though the latest View already contains the current account connection,
    // The Renderer will also be permanently stuck on the old model. A draft that is not sent and has no explicit selection is not an execution fact; when the View updates
    // Recycled and rebuilt with the latest selection fact, explicit selections and formal sessions remain frozen.
    usePixCodeSessionStore.getState().invalidateDraftRuntime(workspacePath, workspaceIdentity);
  }, [draftConfigRef, modelSelectionView?.revision, sessionId, workspaceIdentity, workspacePath]);
  const recommendStartPlan = useStartPlanRecommendation(modelSelectionView);
  const createSubmissionFromComposer = useMemo(
    () => createSubmissionConfigReader(draftConfigRef, modelSelectionView),
    [draftConfigRef, modelSelectionView],
  );
  const composerSubmissionReady = useMemo(
    () => createComposerSubmissionConfig(draftConfig, modelSelectionView) !== null,
    [draftConfig, modelSelectionView],
  );
  // When the session resident model is no longer in the Registry (package expires/account switching), View only gives selectionIssue, draftConfig and no model.
  // Submitting the gate will silently disable sending; here the same selectionIssue is derived into a closeable banner telling the user to reselect the model.
  const [dismissedModelUnavailableKey, setDismissedModelUnavailableKey] = useState<string | null>(
    null,
  );
  const sessionModelUnavailable = useMemo(
    () =>
      resolveSessionModelUnavailable({
        sessionId,
        // composerDraft.modelSelection is the original selection of the session and the parsed input of modelSelectionRead;
        // draftConfig.modelSelection is the parsing result and is empty when it expires. It cannot be used to identify which selection is invalid.
        modelSelection: composerDraft.modelSelection,
        modelSelectionState: modelSelectionRead.state,
      }),
    [composerDraft.modelSelection, modelSelectionRead.state, sessionId],
  );
  const codingPlanUpgradeDialog = useOptionalCodingPlanUpgradeDialog();
  const openSettingsTab = useOptionalTabStore((state) => state.openSettingsTab);
  const billingDiscount = useCodingPlanBillingDiscountFromService(
    baseWorkspaceServices.codingPlanSubscriptionService,
  );
  const projectDirectory = useOptionalProjectDirectoryActions();
  const commitCreatedTask = projectDirectory?.commitCreatedTask;
  const refreshTaskGroups = projectDirectory?.refreshTaskGroups;
  const draftNavigation = useMemo(
    () => ({ controller: new AbortController() }),
    [workspaceKey, sessionId],
  );
  useEffect(() => {
    // StrictMode replays the effect; requests from the old scope still use their respective cancellation signals.
    draftNavigation.controller = new AbortController();
    return () => draftNavigation.controller.abort();
  }, [draftNavigation]);
  // The first commandId already exists when accepted, and is also the message_id of completion; there is no need to wait for the reply to be completed.
  const reportDraftCreated = useCallback(
    (createdSessionId: string, source: SessionCreateSource, messageId: string) => {
      void reportSessionCreate(platform, {
        sessionId: createdSessionId,
        messageId,
        workspacePath,
        workspaceIdentity,
        remoteSessionId,
        source,
        clientKind: isDesktop ? "desktop" : compactForRemoteControl ? "mobile" : "web",
      });
    },
    [
      platform,
      workspacePath,
      workspaceIdentity,
      remoteSessionId,
      isDesktop,
      compactForRemoteControl,
    ],
  );
  const handleDraftSessionCreated = useCallback(
    async (
      createdSessionId: string,
      createSource?: SessionCreateSource,
      messageId?: string,
      taskGroupId?: string | null,
    ) => {
      if (messageId) reportDraftCreated(createdSessionId, createSource ?? "session", messageId);
      const commit = () => {
        // The old initial release cannot retrieve the pages that have been cut away; navigation and draft handover share the generational judgment of the owner.
        if (!promoteComposerDraft(createdSessionId)) return;
        // Root cause of the bug: When Session is opened, only existing Sessions are measured, but in the past when the draft was released, new/warm-up was improved.
        // sessionId is given directly to the same hook. The warm-up lease also retains the startedAt and empty snapshot timing of the draft period.
        // Thus, hours of idle time are mistakenly recorded as total/react. To create a boundary, first mark the first binding of this pane; after leaving
        // When the same Session is explicitly opened again, the mark will be cleared and normal measurement of existing Session openings will resume.
        newlyCreatedSessionIdRef.current = createdSessionId;
        onSessionCreated?.(createdSessionId, "draft-promotion");
      };
      const organize =
        taskGroupId !== undefined
          ? async () => {
              const task = {
                taskId: createdSessionId,
                workspacePath,
                ...(workspaceIdentity ? { workspaceIdentity } : {}),
                hostId: remoteHostIdFromWorkspaceIdentity(workspaceIdentity ?? "") ?? "local",
              };
              const attempt = async () => {
                try {
                  if (!baseWorkspaceServices.taskGroupService)
                    throw new Error("task-group.service-unavailable");
                  await baseWorkspaceServices.taskGroupService.admit({
                    tasks: [task],
                    placement: {
                      task,
                      groupId: taskGroupId,
                      creationId: messageId ?? createdSessionId,
                    },
                  });
                  // The grouping structure is an independent projection; reread lag does not extend the completion time of accepted first or organization writes.
                  void refreshTaskGroups?.();
                } catch (cause) {
                  // The session has been created; if the organization fails, an error cannot be thrown to the sending layer, otherwise the user will be induced to send again.
                  // The retry closure only holds the address and placement created this time and never calls createSession.
                  logger.error("[task-groups] New task ownership submission failed", cause);
                  toast(intl.formatMessage({ id: "taskGroup.failed" }), {
                    durationMs: 0,
                    actionLabel: intl.formatMessage({ id: "taskGroup.retryPlacement" }),
                    onAction: () => void attempt(),
                    dedupeKey: `task-group:${createdSessionId}`,
                  });
                }
              };
              await attempt();
            }
          : undefined;
      if (commitCreatedTask) {
        await commitCreatedTask(
          { taskId: createdSessionId, workspacePath, workspaceIdentity },
          commit,
          draftNavigation.controller.signal,
          organize,
        );
      } else {
        void organize?.();
        commit();
      }
    },
    [
      commitCreatedTask,
      baseWorkspaceServices.taskGroupService,
      refreshTaskGroups,
      intl,
      draftNavigation,
      reportDraftCreated,
      onSessionCreated,
      promoteComposerDraft,
      workspaceIdentity,
      workspacePath,
    ],
  );
  const { settings: sharedSettings } = useSettings();
  const readPlanIdentitySnapshot = usePlanIdentitySnapshot(
    sharedSettings?.providerFamilyDomain,
    sharedSettings?.providerFamilyDomain
      ? sharedSettings.providerFamilyConnectionSelections?.[sharedSettings.providerFamilyDomain]
      : undefined,
    baseWorkspaceServices.usageStatsService,
  );
  const appFollowupMode = resolveAppFollowupMode(sharedSettings);
  const messageStreamShowReasoning = sharedSettings?.messageStreamShowReasoning ?? true;
  const messageStreamShowTodos = sharedSettings?.messageStreamShowTodos ?? false;
  const snapshotSessionId = snapshot?.sessionId ?? null;
  const snapshotFollowupMode = snapshot?.config.followupMode ?? null;
  const snapshotRevision = snapshot?.revision ?? null;

  // Injection mode alignment PermissionDialog: theme/codePreviewSettings gets the store in the host,
  // The stable referenced rowContext is sent to the memo row component (MessageResponse/ToolCallBlocks).
  const theme = usePixCodeStoreWithDefault((state) => state.theme, "system");
  const codePreviewSettings = usePixCodeStoreWithDefault(
    (state) => state.codePreviewSettings,
    DEFAULT_CODE_PREVIEW_SETTINGS,
  );
  // Tier 1 fork jump: click the forkNotice of the child session → cut the current pane to the parent session in place and reuse the fork
  // The same model is implemented onSessionCreated (primary→setActiveTaskId, split screen→bindPaneSession). rowId reserved
  // Tier 2 precise scrolling - the current forkNotice.parentRowId is always a 0 placeholder and is ignored here.
  const handleNavigateToRow = useCallback(
    (targetSessionId: string, _rowId: number) => {
      if (!targetSessionId || targetSessionId === sessionId) {
        return;
      }
      onSessionCreated?.(targetSessionId);
    },
    [onSessionCreated, sessionId],
  );
  const resolveRecentScope = useCallback(
    async (targetSessionId: string) => {
      if (!sessionId) return newTaskComposerScope;
      const projectService = baseWorkspaceServices.projectService;
      if (!projectService) throw new Error("project.service-unavailable");
      // Auxiliary sessions are not in the main task index; normal sessions and forks always use their own ownership.
      const taskId =
        selectionSideChat && targetSessionId === sessionId && rootSessionId
          ? rootSessionId
          : targetSessionId;
      const { projectId } = await projectService.resolveSessionDirectories(
        { workspacePath, workspaceIdentity, taskId },
        newTaskComposerScope.hostId,
      );
      return { ...newTaskComposerScope, projectId };
    },
    [
      sessionId,
      newTaskComposerScope,
      baseWorkspaceServices.projectService,
      selectionSideChat,
      rootSessionId,
      workspacePath,
      workspaceIdentity,
    ],
  );

  const dispatchCommand = useCallback(
    async (
      type: CommandType,
      payload: Record<string, unknown>,
      targetSessionId: string | null,
      baseRevision?: number,
      baseLogEpoch?: string,
      telemetrySeed?: ConversationPromptTelemetrySeed,
      highspeedCard?: HighspeedCardSnapshot,
      onEnvelopeCreated?: (envelope: CommandEnvelope) => void,
      creationProjectId?: string | null,
      sessionCreateSource?: SessionCreateSource,
      recentSubmissionOverride?: ComposerSubmissionConfig | null,
      creationTaskGroupId?: string | null,
      submittedDraftText?: string,
    ): Promise<CommandAck> => {
      // Offline clicks/shortcut keys cannot enter the accepted command to restore the ledger, nor can it be automatically sent after reconnection.
      if (!remoteAvailable) throw createRemoteWorkspaceDisconnectedError();
      const submission = submissionConfigFromCommand(type, payload);
      // The modelSelection of the acceleration wheel payload will be overwritten by the execution material to hide the acceleration Provider; the Recent record is
      // The user's original selection in Composer (the model seed for the new task draft), the acceleration wheel must be passed in by the caller before sending
      // Frozen submission (spec §5.1). Acceptance writing also accelerates identity blocking.
      const recentSubmission = recentSubmissionOverride ?? submission;
      // The organization affiliation is fixed when sending; the same cwd can belong to multiple projects, and page cuts and late ACKs must not rewrite the target.
      let recentScope =
        creationProjectId === undefined
          ? newTaskComposerScope
          : { ...newTaskComposerScope, projectId: creationProjectId };
      // Freeze the selection and initiation order before asynchronous query ownership to prevent slow queries from arranging early commands to be the latest.
      const recentReceipt = recentSubmission
        ? prepareComposerRecentReceipt(recentScope, recentSubmission)
        : undefined;
      if (recentSubmission && sessionId && targetSessionId) {
        recentScope = await resolveRecentScope(targetSessionId);
      }
      if (recentReceipt) recentReceipt.scope = recentScope;
      const pendingDraft =
        sessionId === null && recentScope.projectId === null
          ? readPendingTaskDraft(recentScope)
          : null;
      const acceptSelection =
        submission && (sessionId === null || targetSessionId === sessionId)
          ? captureAcceptedModelSelection(submission.modelSelection)
          : undefined;
      const envelope = createCommandEnvelope({
        type,
        sessionId: targetSessionId,
        payload: payload as never,
        ...(baseRevision !== undefined ? { baseRevision } : {}),
        ...(baseLogEpoch ? { baseLogEpoch } : {}),
      });
      onEnvelopeCreated?.(envelope);
      const projectId =
        type === "createSession"
          ? creationProjectId !== undefined
            ? creationProjectId
            : usePixCodeSessionStore.getState().getWorkspaceState(workspacePath, workspaceIdentity)
                .draftProjectId
          : undefined;
      // It must be earlier than the first upstream: there are still clues that can be queried after transport error/renderer refresh.
      pendingCommandRegistry.record(
        envelope,
        type === "createSession"
          ? {
              workspace: {
                workspacePath,
                ...(workspaceIdentity ? { workspaceIdentity } : {}),
              },
              ...(projectId !== undefined ? { projectId } : {}),
              ...(recentReceipt
                ? {
                    composer: {
                      ...recentReceipt,
                      submittedText: submittedDraftText,
                      ...(pendingDraft?.workspacePath === workspacePath
                        ? { draftId: pendingDraft.draftId }
                        : {}),
                    },
                  }
                : {}),
              taskGroupId:
                creationTaskGroupId !== undefined
                  ? creationTaskGroupId
                  : usePixCodeSessionStore
                      .getState()
                      .getWorkspaceState(workspacePath, workspaceIdentity).draftTaskGroupId,
              sessionCreateSource:
                sessionCreateSource ??
                usePixCodeSessionStore
                  .getState()
                  .getWorkspaceState(workspacePath, workspaceIdentity).draftCreateSource,
            }
          : recentReceipt
            ? {
                workspace: { workspacePath, ...(workspaceIdentity ? { workspaceIdentity } : {}) },
                ...(sessionId === null
                  ? {
                      projectId: recentScope.projectId,
                      taskGroupId:
                        creationTaskGroupId ??
                        usePixCodeSessionStore
                          .getState()
                          .getWorkspaceState(workspacePath, workspaceIdentity).draftTaskGroupId,
                      sessionCreateSource:
                        sessionCreateSource ??
                        usePixCodeSessionStore
                          .getState()
                          .getWorkspaceState(workspacePath, workspaceIdentity).draftCreateSource,
                    }
                  : {}),
                composer: {
                  ...recentReceipt,
                  submittedText: submittedDraftText,
                  ...(pendingDraft?.workspacePath === workspacePath
                    ? { draftId: pendingDraft.draftId }
                    : {}),
                },
              }
            : undefined,
      );
      // When the initial launch is waiting for warm-up, the page lease in the closure may still be empty; press the command target to obtain the same projection owner,
      // This avoids placeholder flashback caused by missing input to be projected, and avoids writing command status into another session after switching pages.
      const commandLease =
        targetSessionId && type !== "createSession" ? layer.acquire(targetSessionId) : null;
      try {
        if (commandLease) {
          commandLease.store.markCommandPending({
            commandId: envelope.commandId,
            type: envelope.type,
            issuedAt: envelope.issuedAt,
          });
        }
        let ack: CommandAck;
        try {
          if (telemetrySeed?.localTtft && !workspaceIdentity?.trim()) {
            envelope.ttft = getLocalTtftObserver()?.dispatch(
              telemetrySeed.localTtft,
              workspacePath,
              envelope.commandId,
              targetSessionId,
            );
          }
          ack =
            projectId !== undefined
              ? await sendCommand(envelope, { projectId })
              : await sendCommand(envelope);
          if (telemetrySeed?.localTtft && ack.reasonCode === "guard.heldQueueConfirmationStale")
            getLocalTtftObserver()?.confirmationRetry(telemetrySeed.localTtft);
          else if (telemetrySeed?.localTtft)
            getLocalTtftObserver()?.ack(telemetrySeed.localTtft, ack.status, ack.ttftExcluded);
        } catch (error) {
          if (telemetrySeed?.localTtft)
            getLocalTtftObserver()?.exclude(telemetrySeed.localTtft, "failed");
          if (commandLease) {
            commandLease.store.settleCommand(envelope.commandId);
          }
          if (isProviderNotReadyError(error)) {
            // provider_not_ready deterministically rejects before Host getClient, CLI may not have
            // admission. The unknown query only remains pending, so rejected records must be cleared explicitly here.
            pendingCommandRegistry.rejectCommand(envelope.sessionId, envelope.commandId);
          }
          recordV4CommandAck({
            type,
            status: "transport-error",
            reasonCode: String(error),
            at: Date.now(),
          });
          // The sending funnel is settled: telemetrySeed is carried only when sent by real users, two-step createSession
          // There is no seed with background tasks, so send_result will not be forged naturally.
          if (telemetrySeed) {
            conversationTelemetry?.settleSendResult({
              seed: telemetrySeed,
              sessionId: targetSessionId,
              commandId: envelope.commandId,
              status: "fail",
              reasonCode: isProviderNotReadyError(error) ? "provider_not_ready" : "transport_error",
            });
          }
          throw error;
        }
        pendingCommandRegistry.applyAck(envelope, ack);
        const editBlocked =
          ack.result?.type === "editUserQuery" && ack.result.disposition === "blocked";
        if (ack.status === "accepted") {
          acceptSelection?.();
        }
        if (
          commandLease &&
          !editBlocked &&
          requiresAcceptedInputProjection(type) &&
          (ack.status === "accepted" || ack.status === "duplicate")
        ) {
          // Bug root cause: editUserQuery will issue branch cut first; if the topic of replacement user row
          // The projection is silent and the UI is left with only the truncated result. After ACK, you must wait for the authoritative input projection just like sendText;
          // watchdog only resubscribes and does not forge messages, restore old branches, or replay commands.
          commandLease.store.expectAcceptedInputProjection(envelope.commandId);
        }
        // The editor of file conflict did not issue a new round: do not build a seed, otherwise send_btn without completion will be reported.
        if (ack.status === "accepted" && telemetrySeed && !editBlocked) {
          const acceptedSessionId =
            ack.result?.type === "createSelectionSideSession"
              ? ack.result.sessionId
              : (targetSessionId ??
                (ack.result?.type === "createSession" ? ack.result.sessionId : null));
          if (acceptedSessionId) {
            conversationTelemetry?.acceptPromptSeed({
              ...telemetrySeed,
              sessionId: acceptedSessionId,
              sourceCommandId: envelope.commandId,
              memoryEnabled: ack.memoryEnabled,
            });
          }
        }
        if (ack.status === "accepted" && highspeedCard && targetSessionId) {
          recordHighspeedTurn({
            sessionId: targetSessionId,
            sourceCommandId: envelope.commandId,
            card: highspeedCard,
            createdAt: Date.now(),
          });
        }
        if (telemetrySeed) {
          // The ACK of the second confirmation of the queue returns null (non-final state), and the settlement will allow first-wins to eat the real result.
          const outcome = resolveSendAckSettlement(ack);
          if (outcome) {
            const settledSessionId =
              ack.result?.type === "createSelectionSideSession"
                ? ack.result.sessionId
                : (targetSessionId ??
                  (ack.result?.type === "createSession" ? ack.result.sessionId : null));
            if (outcome.kind === "awaitRender") {
              // ACK only means that the Host has accepted the command, and the user bubble has not been drawn yet;
              // It takes time to wait for the projection to flow back out of the userInput row (or 30s timeout) before settling on the end-to-end result.
              conversationTelemetry?.awaitSendRender({
                seed: telemetrySeed,
                sessionId: settledSessionId,
                commandId: envelope.commandId,
                ackStatus: outcome.ackStatus,
              });
            } else {
              conversationTelemetry?.settleSendResult({
                seed: telemetrySeed,
                sessionId: settledSessionId,
                commandId: envelope.commandId,
                status: outcome.status,
                ackStatus: outcome.ackStatus,
                reasonCode: outcome.reasonCode,
              });
            }
          }
        }
        // Production build renderer logs are turned off and ack summaries are written to the bounded debug buffer for e2e/live probes.
        recordV4CommandAck({
          type,
          status: ack.status,
          ...(ack.reasonCode ? { reasonCode: ack.reasonCode } : {}),
          revisionAtDecision: ack.revisionAtDecision,
          at: Date.now(),
        });
        if (shouldResyncForStaleAuthority(ack)) {
          // When the epoch/entity authority has changed, only optimistic overlay will be cleared and the old one will still be used.
          // target sends the command; after unifying same-sub recovery, the decision can be made based on the rowId/entityId of the same generation.
          commandLease?.store?.recoverFromStaleAuthority();
        }
        // If it is not settled when rejected/stale/failed, optimistic overlay will remain permanently.
        if (
          commandLease &&
          (editBlocked || (ack.status !== "accepted" && ack.status !== "duplicate"))
        ) {
          commandLease.store.settleCommand(envelope.commandId);
        }
        if (commandLease && type === "editUserQuery") {
          // When ACK is earlier than replacement, the inline editor is still retained to avoid additional height changes caused by it being collapsed first.
          await commandLease.store.waitForEditPresentation(envelope.commandId);
        }
        return ack;
      } finally {
        commandLease?.release();
      }
    },
    [
      captureAcceptedModelSelection,
      newTaskComposerScope,
      resolveRecentScope,
      conversationTelemetry,
      layer,
      provider,
      sendCommand,
      remoteAvailable,
      sessionId,
      workspaceIdentity,
      workspacePath,
    ],
  );
  dispatchCommandRef.current = dispatchCommand;

  const handleFetchFileChanges = useCallback(
    (target: ConversationRowTarget, options: ConversationFileChangesRequestOptions) => {
      const current = snapshotRef.current;
      if (!sessionId || !current) {
        return Promise.resolve({
          files: 0,
          additions: 0,
          deletions: 0,
          items: [],
        });
      }
      const cacheKey = JSON.stringify([
        options.cachePolicy,
        sessionId,
        current.logEpoch,
        // rewind will switch active to reverted under the same logEpoch, row/entity;
        // The final state cache must carry this semantic version and cannot continue to reuse the complete diff before undoing it.
        options.cachePolicy === "in-flight"
          ? current.revision
          : (options.fileChangesState ?? "unknown"),
        target.rowId,
        target.entityId,
      ]);
      const cachedRequest = fileChangesRequestCache.get(cacheKey);
      if (cachedRequest) {
        fileChangesRequestCache.delete(cacheKey);
        fileChangesRequestCache.set(cacheKey, cachedRequest);
        return cachedRequest;
      }

      // Uninstalling the virtual row will lose the in-row state. After remounting, the preview card will be repeatedly pulled including the complete
      // patch's fileChanges; the cache must be placed in the SessionPane to share the same request with the file changes panel.
      let request: Promise<V4ConversationFileChangesResult>;
      request = fileChanges({
        sessionId,
        target,
        baseRevision: current.revision,
        baseLogEpoch: current.logEpoch,
      }).then(
        (result) => {
          // The result of a successful run may still be only a local diff of the current revision; only shared
          // In-flight Promise, removed once settled so the final card cannot reuse an early result.
          if (
            options.cachePolicy === "in-flight" &&
            fileChangesRequestCache.get(cacheKey) === request
          ) {
            fileChangesRequestCache.delete(cacheKey);
          }
          return result;
        },
        (error: unknown) => {
          // Failure cannot contaminate subsequent retries; only the current Promise is deleted to avoid old requests accidentally deleting new requests with the same key.
          if (fileChangesRequestCache.get(cacheKey) === request) {
            fileChangesRequestCache.delete(cacheKey);
          }
          if (shouldResyncForStaleAuthority(error)) {
            lease?.store?.recoverFromStaleAuthority();
          }
          throw error;
        },
      );
      fileChangesRequestCache.set(cacheKey, request);
      while (fileChangesRequestCache.size > MAX_CONVERSATION_FILE_CHANGES_CACHE_ENTRIES) {
        const oldestKey = fileChangesRequestCache.keys().next().value;
        if (oldestKey === undefined) break;
        fileChangesRequestCache.delete(oldestKey);
      }
      return request;
    },
    [fileChanges, fileChangesRequestCache, lease, sessionId],
  );

  const handlePreviewFileRewind = useCallback(
    (target: ConversationRowTarget) => {
      const current = snapshotRef.current;
      if (!sessionId || !current) {
        return Promise.resolve({
          canApply: false,
          safeFiles: [],
          unsafeFiles: [],
          ignoredFiles: [],
        });
      }
      return fileRewindPreview({
        sessionId,
        target,
        baseRevision: current.revision,
        baseLogEpoch: current.logEpoch,
      }).catch((error: unknown) => {
        if (shouldResyncForStaleAuthority(error)) {
          lease?.store?.recoverFromStaleAuthority();
        }
        throw error;
      });
    },
    [fileRewindPreview, lease, sessionId],
  );

  const handleApplyFileRewind = useCallback(
    async (target: ConversationRowTarget) => {
      const current = snapshotRef.current;
      if (!sessionId || !current) {
        throw new Error("Cannot apply file rewind without an active session revision");
      }
      const rewindTarget = resolveConversationRewindTarget(current.rows.window, target.rowId);
      let commandId: string | null = null;
      const ack = await dispatchCommand(
        "applyFileRewind",
        { target },
        sessionId,
        current.revision,
        current.logEpoch,
        undefined,
        undefined,
        (envelope) => {
          commandId = envelope.commandId;
        },
      );
      if (platform && commandId) {
        void reportAppTelemetryEvent(
          platform,
          buildConversationRewindTelemetryEvent({
            action: "file_only",
            sessionId,
            commandId,
            target: rewindTarget,
            ack,
          }),
          "SessionPane",
        );
      }
      return ack;
    },
    [dispatchCommand, platform, sessionId],
  );

  const handleOpenSubagentSession = useCallback(
    (request: OpenSubagentSideTabRequest) => {
      onOpenSubagentSession?.({
        ...request,
        rootSessionId: request.rootSessionId ?? rootSessionId ?? request.parentSessionId,
        workspacePath,
        ...(workspaceIdentity ? { workspaceIdentity } : {}),
        ...(remoteSessionId ? { remoteSessionId } : {}),
      });
    },
    [onOpenSubagentSession, remoteSessionId, rootSessionId, workspaceIdentity, workspacePath],
  );
  const handleOpenSubagentDirectory = useCallback(
    (request: import("@/lib/workspaceSidePane.js").OpenSubagentDirectorySideTabRequest) => {
      if (compactForRemoteControl) return;
      onOpenSubagentDirectory?.({
        ...request,
        rootSessionId: request.rootSessionId ?? rootSessionId ?? request.parentSessionId,
        workspacePath,
        ...(workspaceIdentity ? { workspaceIdentity } : {}),
        ...(remoteSessionId ? { remoteSessionId } : {}),
      });
    },
    [
      compactForRemoteControl,
      onOpenSubagentDirectory,
      remoteSessionId,
      rootSessionId,
      workspaceIdentity,
      workspacePath,
    ],
  );
  const handleOpenPlanDetail = useCallback(
    (request: OpenPlanDetailSideTabRequest) => {
      onOpenPlanDetail?.({
        ...request,
        workspacePath,
        ...(workspaceIdentity ? { workspaceIdentity } : {}),
        ...(remoteSessionId ? { remoteSessionId } : {}),
      });
    },
    [onOpenPlanDetail, remoteSessionId, workspaceIdentity, workspacePath],
  );
  // Completely isomorphic with plan-detail: the card only sends the intention (runId + toolCallId + display name),
  // The session and workspace identities are all completed by the host (here), and the card is not scope-aware.
  const handleOpenWorkflowRun = useCallback(
    (request: OpenWorkflowRunSideTabRequest) => {
      onOpenWorkflowRun?.({
        ...request,
        workspacePath,
        ...(workspaceIdentity ? { workspaceIdentity } : {}),
        ...(remoteSessionId ? { remoteSessionId } : {}),
      });
    },
    [onOpenWorkflowRun, remoteSessionId, workspaceIdentity, workspacePath],
  );
  // Pill → subagent transcript: Isomorphic to plan-detail / workflow-run, the card only hands over the instance identity, and the scope is filled in here.
  const handleOpenWorkflowActorSession = useCallback(
    (request: OpenWorkflowActorSessionSideTabRequest) => {
      onOpenWorkflowActorSession?.({
        ...request,
        workspacePath,
        ...(workspaceIdentity ? { workspaceIdentity } : {}),
        ...(remoteSessionId ? { remoteSessionId } : {}),
      });
    },
    [onOpenWorkflowActorSession, remoteSessionId, workspaceIdentity, workspacePath],
  );
  // Script pill isomorphism: card handover run + initiating line + phase, scope is made up here.
  const handleOpenWorkflowWorkspace = useCallback(
    (request: OpenWorkflowWorkspaceSideTabRequest) => {
      onOpenWorkflowWorkspace?.({
        ...request,
        workspacePath,
        ...(workspaceIdentity ? { workspaceIdentity } : {}),
        ...(remoteSessionId ? { remoteSessionId } : {}),
      });
    },
    [onOpenWorkflowWorkspace, remoteSessionId, workspaceIdentity, workspacePath],
  );
  // The product chip and run details are isomorphic: the card/notification row only sends the intention, and the scope is completed from here.
  const handleOpenWorkflowArtifact = useCallback(
    (request: OpenWorkflowArtifactSideTabRequest) => {
      onOpenWorkflowArtifact?.({
        ...request,
        workspacePath,
        ...(workspaceIdentity ? { workspaceIdentity } : {}),
        ...(remoteSessionId ? { remoteSessionId } : {}),
      });
    },
    [onOpenWorkflowArtifact, remoteSessionId, workspaceIdentity, workspacePath],
  );
  // Tool card → association table of workflow run. The authoritative source is the toolCallId of each run in the workflowRuns projection.
  // (The schema comment says that it is the "association key of the tool card → details page"); the tool line's own output is under v4
  // Only the prose picked out by formatCreateWorkflowModelContent is left, and the structured fields cannot be obtained.
  //
  // The value is not just runId: the run state card itself needs to render the status word and step number, so the summary is completed once the connection is made.
  // (See buildWorkflowRunByToolCallId for counting rules and its single-test exhaustive settled / observed semantics).
  // The projection is no longer empty after restarting: CLI cold materialization replays the journal into the same reducer,
  // Card join read-only projection, no longer merges discovery queries. Discovery query has only one purpose left here——
  //
  // `limit` and `refreshKey` serve the "Ended Workflow·N" footer line of the task list:
  // - The depth takes the same constant as the run directory page, otherwise the count of footer rows and the rows on the page will be two sets of calibers;
  // - The trigger takes the same derived function (run number + settled number), so the footer row has the same freshness as the directory page it opens;
  //   `revision` followed by projection will turn a paged read into a stream that follows node events.
  const workflowRunJournalSummaries = useWorkflowRunJournalSummaries({
    sessionId,
    // Bug root cause (tested on 2026-08-24): Nested read-only transcript (dwf actor/subagent) is also a SessionPane,
    // Sending this query without distinction is equivalent to using the child session id to ask a journal that is keyed by **parent session**; CLI's cold session prefix
    // Then materialize a second runtime (ghost) for the running detached actor session, double-write the event log,
    // The live broadcast freezes at "Worked for xx seconds". The read-only pane does not consume the join fallback and task list footer, and is turned off directly.
    enabled: !readOnly && runtimeReady,
    live: state.status === "live" && runtimeReady,
    limit: WORKFLOW_RUN_DIRECTORY_LIMIT,
    refreshKey: workflowRunDirectoryRefreshKey(snapshot?.workflowRuns?.runs),
  });
  const endedWorkflowRunCount = useMemo(
    () => countEndedWorkflowRuns(workflowRunJournalSummaries ?? null),
    [workflowRunJournalSummaries],
  );
  const workflowRunByToolCallId = useMemo(
    () => buildWorkflowRunByToolCallId(snapshot?.workflowRuns?.runs),
    [snapshot?.workflowRuns],
  );
  // The same source table of the runId key: the connection entry of the ResumeWorkflowRun tool line (display with runId, projected
  // toolCallId follows the original CreateWorkflow line across resume, and the resume line cannot be found by toolCallId).
  const workflowRunByRunId = useMemo(
    () => buildWorkflowRunByRunId(snapshot?.workflowRuns?.runs),
    [snapshot?.workflowRuns],
  );
  // Initiate toolCallId → static diagram: the diagram is an attribute of run,
  // The tail run cards from three sources are drawn from this table. The row window is built in one pass and rebuilt along with the window.
  const selectWorkflowRows = useShallow(selectWorkflowJoinRowsInPartition);
  const workflowRows = selectWorkflowRows(rowsPartition);
  const workflowGraphByToolCallId = useMemo(
    () => buildWorkflowGraphByToolCallId(workflowRows),
    [workflowRows],
  );
  // runId → The latest completed valid script diagram (docs/dynamic-workflow/presentation.md "Holes on the timeline"): after completion
  // Run the card with the side panel to take it. The row window is built in one pass and rebuilt along with the window.
  const workflowFillGraphByRunId = useMemo(
    () => buildWorkflowFillGraphByRunId(workflowRows),
    [workflowRows],
  );
  // Workflow toolbar → Draft location: draft number and
  // "There will be an updated draft later" can only be read in line order. The line window is built in one pass and reconstructed along with the window.
  const workflowDraftByToolCallId = useMemo(
    () => buildWorkflowDraftByToolCallId(workflowRows),
    [workflowRows],
  );
  // runId → the SaveWorkflow candidate that claimed it in the transcript (docs/dynamic-workflow/transcript-and-notifications.md
  // "Which workflow a run is saved as" rule 1). The row window is built in one pass and rebuilt along with the window.
  const workflowSaveCandidatesByRunId = useMemo(
    () => buildWorkflowSaveCandidatesByRunId(workflowRows),
    [workflowRows],
  );
  // Workflow notifies the upgrade entry of the manifest Waiting→Answered query table (runId → parked qid set).
  const workflowRunPendingQuestionsByRunId = useMemo(
    () => buildWorkflowRunPendingQuestionsByRunId(snapshot?.workflowRuns?.runs),
    [snapshot?.workflowRuns],
  );
  // Details page entry (row in the Workflows section of the panel). OK, just hand over "which run to open" (runId + toolCallId),
  // The identity of the session and workspace is still completed here - it uses the same handler as the tool card, and there is no second opening path.
  const handleOpenWorkflowRunFromPanel = useCallback(
    (target: ConversationStatusPanelWorkflowRunTarget) => {
      if (!sessionId) return;
      handleOpenWorkflowRun({ ...target, parentSessionId: sessionId });
    },
    [handleOpenWorkflowRun, sessionId],
  );
  // Run entry to the directory page (same footer line). Also only add scope, don't create an extra open path here.
  const handleOpenWorkflowRunDirectoryFromPanel = useCallback(
    (request: OpenWorkflowRunDirectorySideTabRequest) => {
      onOpenWorkflowRunDirectory?.({
        ...request,
        workspacePath,
        ...(workspaceIdentity ? { workspaceIdentity } : {}),
        ...(remoteSessionId ? { remoteSessionId } : {}),
      });
    },
    [onOpenWorkflowRunDirectory, remoteSessionId, workspaceIdentity, workspacePath],
  );
  const handleAddSelectionToCurrentTask = useCallback(
    (reference: ConversationSelectionReference) => {
      if (!sessionId) return undefined;
      // Return additional results: When the annotation exceeds the limit, the floating layer retains the input and prompts accordingly, instead of silently discarding the annotation written by the user.
      return dispatchConversationSelectionAdd({
        targetSessionId: sessionId,
        workspaceKey,
        reference,
      });
    },
    [sessionId, workspaceKey],
  );
  const handleOpenSelectionSideConversation = useCallback(
    async (reference?: ConversationSelectionReference, forceNew = false) => {
      if (!sessionId || !selectionSideChatKey || !onOpenSelectionSideChat) return;
      try {
        let targetChildSessionId = reference && !forceNew ? activeSelectionSideChatSessionId : null;
        let replacesChildSessionId: string | undefined;
        if (targetChildSessionId) {
          try {
            await pixcodeSessionService.readSession({
              workspacePath,
              ...(workspaceIdentity ? { workspaceIdentity } : {}),
              sessionId: targetChildSessionId,
              messageLimit: 1,
            });
          } catch (error) {
            if (!String(error).includes("sessionNotFound")) throw error;
            // After multiple openings, the tab id contains child. The old singleton implementation relies on the new child to cover the same parent tab.
            // to remove invalid items is no longer valid. ReplacesChildSessionId is explicitly carried here, allowing the host to atomically delete the old one and create a new one.
            replacesChildSessionId = targetChildSessionId;
            clearSelectionSideChat(targetChildSessionId);
            clearConversationSelectionReferenceScope(targetChildSessionId, workspaceKey);
            targetChildSessionId = null;
          }
        }

        if (targetChildSessionId) {
          onOpenSelectionSideChat({
            workspacePath,
            ...(workspaceIdentity ? { workspaceIdentity } : {}),
            ...(remoteSessionId ? { remoteSessionId } : {}),
            parentSessionId: sessionId,
            childSessionId: targetChildSessionId,
          });
          if (reference) {
            dispatchConversationSelectionAdd({
              targetSessionId: targetChildSessionId,
              workspaceKey,
              reference,
            });
          }
          return;
        }

        const childSessionId = await createSelectionSideChat(selectionSideChatKey, async () => {
          const ack = await dispatchCommand("createSelectionSideSession", {}, sessionId);
          if (
            (ack.status !== "accepted" && ack.status !== "duplicate") ||
            ack.result?.type !== "createSelectionSideSession"
          ) {
            throw new Error(ack.reasonCode ?? "createSelectionSideSession was rejected");
          }
          return ack.result.sessionId;
        });
        onOpenSelectionSideChat({
          workspacePath,
          ...(workspaceIdentity ? { workspaceIdentity } : {}),
          ...(remoteSessionId ? { remoteSessionId } : {}),
          parentSessionId: sessionId,
          childSessionId,
          ...(replacesChildSessionId ? { replacesChildSessionId } : {}),
        });
        if (reference) {
          dispatchConversationSelectionAdd({
            targetSessionId: childSessionId,
            workspaceKey,
            reference,
          });
        }
      } catch (error) {
        logger.warn("[v4-pane] Failed to create frame selection secondary screen session", {
          error: error instanceof Error ? error.message : String(error),
          parentSessionId: sessionId,
          workspaceKey,
        });
      }
    },
    [
      activeSelectionSideChatSessionId,
      dispatchCommand,
      onOpenSelectionSideChat,
      remoteSessionId,
      selectionSideChatKey,
      sessionId,
      workspaceIdentity,
      workspaceKey,
      workspacePath,
      pixcodeSessionService,
    ],
  );

  const handleOpenSelectionSideConversationWithPrompt = useCallback(
    async (text: string, telemetrySeed?: ConversationPromptTelemetrySeed): Promise<boolean> => {
      if (!sessionId || !selectionSideChatKey || !onOpenSelectionSideChat) {
        throw new Error("selection side chat is unavailable");
      }
      const inherited = resolveSelectionSideInheritedModel(
        snapshotRef.current?.config,
        modelSelectionView,
      );
      const chosen = inherited ? await recommendStartPlan(inherited) : undefined;
      if (chosen === null) return false;
      const modelSelection = chosen && chosen !== inherited ? chosen : undefined;
      // The parameter command is a new child every time; the same text will still be reused pending when the ACK is not returned.
      // Different text cannot be combined with bare `/side` or another prompt.
      const pendingKey = `${selectionSideChatKey}\u0000prompt\u0000${text}`;
      const childSessionId = await createSelectionSideChat(pendingKey, async () => {
        const ack = await dispatchCommand(
          "createSelectionSideSession",
          { firstInput: { text, ...(modelSelection ? { modelSelection } : {}) } },
          sessionId,
          undefined,
          undefined,
          telemetrySeed,
        );
        if (
          (ack.status !== "accepted" && ack.status !== "duplicate") ||
          ack.result?.type !== "createSelectionSideSession"
        ) {
          throw new Error(ack.reasonCode ?? "createSelectionSideSession was rejected");
        }
        return ack.result.sessionId;
      });
      onOpenSelectionSideChat({
        workspacePath,
        ...(workspaceIdentity ? { workspaceIdentity } : {}),
        ...(remoteSessionId ? { remoteSessionId } : {}),
        parentSessionId: sessionId,
        childSessionId,
      });
      return true;
    },
    [
      dispatchCommand,
      modelSelectionView,
      recommendStartPlan,
      onOpenSelectionSideChat,
      remoteSessionId,
      selectionSideChatKey,
      sessionId,
      workspaceIdentity,
      workspacePath,
    ],
  );

  useEffect(() => {
    if (
      !selectionSideChatKey ||
      !sessionId ||
      readOnly ||
      selectionSideChat ||
      isMobileTextInputViewport ||
      !onOpenSelectionSideChat
    ) {
      return;
    }

    // The Side Pane fixed entrance does not have a session provider; only the existing command orchestration capabilities of the main pane are registered here.
    // The parent session remains registered even if it is in a blocking state such as Permission/AskUser, and the direct entry can still create/activate the secondary screen.
    return registerSelectionSideChatOpener(
      selectionSideChatKey,
      // References were discarded during merging, resulting in only a blank secondary screen for the Markdown entry; existing reference routes were reused.
      (reference) => handleOpenSelectionSideConversation(reference, !reference),
      focused,
      Boolean(blockingInteractionId) || selectionSideActionBlocked,
    );
  }, [
    blockingInteractionId,
    selectionSideActionBlocked,
    focused,
    handleOpenSelectionSideConversation,
    isMobileTextInputViewport,
    onOpenSelectionSideChat,
    readOnly,
    selectionSideChat,
    selectionSideChatKey,
    sessionId,
  ]);

  const cliSlashCommandNames = useMemo(
    () =>
      new Set(
        (slashCommands ?? []).map((command) =>
          normalizeSlashCommandValue(command.name).toLowerCase(),
        ),
      ),
    [slashCommands],
  );
  const availableSelectionSideSlashCommandNames = useMemo(
    () => ["side", "btw"].filter((name) => !cliSlashCommandNames.has(name)),
    [cliSlashCommandNames],
  );

  const openSoftwareUpdateSettings = useCallback(() => {
    setPendingSettingsSectionIntent("softwareUpdate");
    openSettingsTab();
  }, [openSettingsTab]);

  // When Plan is selected, the standard Composer switch is turned on, and the text cannot be parsed before sending; it shares the local operation entry with /side.
  const appSlashCommands = useMemo<AppSlashCommand[] | undefined>(() => {
    if (readOnly) return undefined;
    const reloadActions: AppSlashCommand[] = sessionId
      ? [
          {
            value: "reload",
            recovery: true,
            description: intl.formatMessage({ id: "chat.slash.app.reload.description" }),
            keywords: ["reload", "restart", "Restart"],
            run: taskRestart.restart,
          },
        ]
      : [];
    const planAction: AppSlashCommand = {
      value: "plan",
      label: intl.formatMessage({ id: "chat.slash.app.plan.label" }),
      description: intl.formatMessage({ id: "chat.slash.app.plan.description" }),
      keywords: ["plan", "plan", "planning mode"],
      run: () => handleDraftSwitchMode("plan"),
    };
    const updateActions: AppSlashCommand[] =
      isDesktop && shouldShowDesktopUpdateEntry()
        ? [
            {
              value: "update",
              label: intl.formatMessage({ id: "chat.slash.app.update.label" }),
              description: intl.formatMessage({ id: "chat.slash.app.update.description" }),
              keywords: ["update", "upgrade", "software update", "version"],
              run: openSoftwareUpdateSettings,
            },
          ]
        : [];
    if (
      !sessionId ||
      !onOpenSelectionSideChat ||
      !shouldOfferSideSlashCommand({
        isDraft: sessionId === null,
        selectionSideChat,
        readOnly,
        isMobileViewport: isMobileTextInputViewport,
      })
    ) {
      return [...reloadActions, planAction, ...updateActions];
    }
    const openNewSelectionSideChat = () => {
      void handleOpenSelectionSideConversation(undefined, true);
    };
    // Keywords always include both Chinese and English aliases, and they can be searched by typing side / btw / auxiliary in any locale.
    // `/btw` is the equivalent alias of `/side`. It adapts to different user input habits and is displayed independently in the panel.
    const sharedKeywords = [
      "side",
      "btw",
      "side chat",
      "auxiliary",
      "Assisted dialogue",
      "Auxiliary",
      "side",
    ];
    const description = intl.formatMessage({ id: "chat.slash.app.side.description" });
    return [
      ...reloadActions,
      planAction,
      ...updateActions,
      ...[
        { value: "side", description, keywords: sharedKeywords, run: openNewSelectionSideChat },
        { value: "btw", description, keywords: sharedKeywords, run: openNewSelectionSideChat },
      ].filter((command) => !cliSlashCommandNames.has(command.value)),
    ];
  }, [
    taskRestart.restart,
    cliSlashCommandNames,
    handleDraftSwitchMode,
    handleOpenSelectionSideConversation,
    intl,
    isDesktop,
    isMobileTextInputViewport,
    onOpenSelectionSideChat,
    openSoftwareUpdateSettings,
    readOnly,
    selectionSideChat,
    sessionId,
  ]);

  const chatLoadingBlockedByInteraction = hasChatLoadingBlockingInteraction(
    snapshot?.pendingInteractions ?? [],
  );
  const chatLoadingBlockedByActiveWork = hasChatLoadingBlockingActiveWork(
    snapshot?.control.activeWorks ?? [],
  );
  // The session content of the sub-agent details is still read-only; the file undo restores the workspace, which must be judged as an independent capability.
  // session locks (running, compact, pending interaction) only on availability.rewindFiles, line
  // canRewindFiles only expresses whether the round can be revoked (02-projection "Session lock and row-level qualifications"). The old CLI does not deliver this key,
  // The lock is still written on the row, so the miss is handled as allowed.
  const fileRewindLocked = snapshot?.availability.rewindFiles?.allowed === false;
  const fileRewindAllowedByPane = !readOnly || allowWorkspaceFileRewind;
  const workspaceFileRewindEnabled = fileRewindAllowedByPane && !fileRewindLocked;
  // The lock prompt is only for the scenario where "the lock can be revoked as soon as it is released"; no prompt is given when the read-only pane or runtime is not ready.
  // (docs/ui/task-file-change-summary.md).
  const fileRewindLockedHint = runtimeReady && fileRewindAllowedByPane && fileRewindLocked;
  // cancelBackgroundWork: The "cancel" entry of the startup card/background task card. Defined before rowContext memo,
  // For binding (onOpenWorkflowRun is also defined before memo); it is not issued in read-only mode (consistent with 4213).
  const handleCancelBackgroundWork = useCallback(
    (workId: string) => {
      if (!sessionId) return;
      void dispatchCommand("cancelBackgroundWork", { workId }, sessionId).then((ack) => {
        if (ack.status !== "accepted" && ack.status !== "noop") {
          logger.warn(
            `[v4-pane] cancelBackgroundWork rejected: ${ack.status} ${ack.reasonCode ?? ""}`,
          );
        }
      });
    },
    [dispatchCommand, sessionId],
  );

  const pendingSubagentStopsRef = useRef(
    new Map<
      string,
      { sessionId: string; childSessionId: string; executionId: string; revision: number }
    >(),
  );
  const [pendingSubagentStops, setPendingSubagentStops] = useState<
    ReadonlyMap<
      string,
      { sessionId: string; childSessionId: string; executionId: string; revision: number }
    >
  >(pendingSubagentStopsRef.current);
  const handleStopSubagent = useCallback(
    (control: { taskId: string; executionId: string }) => {
      const current = snapshotRef.current;
      const row = current?.subagents?.running.find(
        (candidate) =>
          candidate.stopControl?.taskId === control.taskId &&
          candidate.stopControl.executionId === control.executionId,
      );
      if (!sessionId || readOnly || current?.sessionId !== sessionId || !row) return;
      const key = JSON.stringify([
        sessionId,
        row.childSessionId,
        control.taskId,
        control.executionId,
      ]);
      if (pendingSubagentStopsRef.current.has(key)) return;
      // ACK acceptance does not mean that the execution has ended; the execution is not unlocked until the authoritative projection removes it, preventing the connection point from being stopped repeatedly.
      const next = new Map(pendingSubagentStopsRef.current);
      next.set(key, {
        sessionId,
        childSessionId: row.childSessionId,
        executionId: control.executionId,
        revision: current.subagents?.revision ?? 0,
      });
      pendingSubagentStopsRef.current = next;
      setPendingSubagentStops(next);
      const reportFailure = (reason: unknown) => {
        if (pendingSubagentStopsRef.current.has(key)) {
          const next = new Map(pendingSubagentStopsRef.current);
          next.delete(key);
          pendingSubagentStopsRef.current = next;
          setPendingSubagentStops(next);
        }
        logger.warn("[v4-pane] stopSubagent failed", { ...control, sessionId, reason });
        if (sessionIdRef.current === sessionId) {
          toast(intl.formatMessage({ id: "chat.summaryPanel.stopSubagentFailed" }));
        }
      };
      void dispatchCommand("stopSubagent", control, sessionId)
        .then((ack) => {
          if (ack.status !== "accepted") {
            reportFailure(`${ack.status} ${ack.reasonCode ?? ""}`);
          }
        })
        .catch(reportFailure);
    },
    [dispatchCommand, intl, readOnly, sessionId],
  );

  // Dynamic workflow grayscale snapshot: read-only store,
  // Fetching the number is done once in Root. When not ready, enabled is false and is treated as a miss.
  const { enabled: dynamicWorkflowEnabled } = useDynamicWorkflowAvailability();

  // resumeWorkflowRun: Resume of the tool card footer. and details page
  // The same v4 command, without baseRevision; `name` is the topic of completion notification after recovery.
  const handleResumeWorkflowRun = useCallback(
    (workId: string, name?: string) => {
      if (!sessionId) return;
      void dispatchCommand(
        "resumeWorkflowRun",
        { workId, ...(name ? { name } : {}) },
        sessionId,
      ).then((ack) => {
        if (ack.status !== "accepted" && ack.status !== "noop") {
          logger.warn(
            `[v4-pane] resumeWorkflowRun rejected: ${ack.status} ${ack.reasonCode ?? ""}`,
          );
        }
      });
    },
    [dispatchCommand, sessionId],
  );

  // amendWorkflowRunSettings: "Configuration" of the run card. Return ACK to the pop-up layer - the rejection reason is drawn in the pop-up layer, not a line of warn in the console. The gate is the same as Resume.
  const handleAmendWorkflowRunSettings = useCallback(
    (workId: string, change: WorkflowRunSettingsChange): Promise<CommandAck> =>
      dispatchCommand("amendWorkflowRunSettings", { workId, ...change }, sessionId),
    [dispatchCommand, sessionId],
  );
  const workflowSessionModel = useMemo(
    () => workflowSessionModelOf(snapshot?.sessionId === sessionId ? snapshot?.config : undefined),
    [sessionId, snapshot?.config, snapshot?.sessionId],
  );

  /**
   * "Let PixCode help me refine and save" the sending port of the user message (docs/dynamic-workflow/transcript-and-notifications.md
   * "The message the lead sends"): The same precedent as the hub's "promoting to global" - GUI writing, automatic sending, and no user confirmation.
   *
   * passed through ref instead of directly referencing `handleSendText`: the latter is defined further down in this document, and the memo of rowContext
   * The factory will run in the same rendering, and the direct boot will fall into the TDZ. ref is assigned during rendering, and the click is always after mounting.
   */
  const sendTextRef = useRef<typeof handleSendText | null>(null);
  const handleSendWorkflowSaveRequest = useCallback(async (text: string) => {
    const send = sendTextRef.current;
    if (send === null) throw new Error("send path not mounted");
    const result = await send(text);
    // Being blocked (the session is busy confirming other things, the queue is paused for confirmation) is not "handed to PixCode": throw back the pop-up layer and let it stay where it is.
    if (result !== "sent") throw new Error(`workflow save request not sent: ${result}`);
  }, []);

  const rowContext = useMemo<ConversationRowRenderContext>(
    () => ({
      workspacePath,
      workspaceHomePath,
      workspaceIdentity,
      workspaceRemoteSessionId: remoteSessionId ?? undefined,
      modelSelectionView: modelSelectionDisplayView,
      logEpoch: snapshot?.logEpoch,
      theme,
      codePreviewSettings,
      sessionId,
      rootSessionId: rootSessionId ?? sessionId,
      compactForRemoteControl,
      chatLoadingBlockedByActiveWork,
      chatLoadingBlockedByInteraction,
      messageStreamShowReasoning,
      messageStreamShowTodos,
      onNavigateToRow: handleNavigateToRow,
      onOpenBrowserUrl,
      onOpenAutomationsMain,
      onOpenCodeViewer,
      onAutoOpenAssistantPptx: runtimeReady ? handleAutoOpenAssistantPptx : undefined,
      assistantPreviewPptxAutoOpenTarget,
      onOpenFileLink,
      onOpenSubagentSession:
        runtimeReady && onOpenSubagentSession ? handleOpenSubagentSession : undefined,
      onOpenPlanDetail: runtimeReady && onOpenPlanDetail ? handleOpenPlanDetail : undefined,
      onOpenWorkflowRun: runtimeReady && onOpenWorkflowRun ? handleOpenWorkflowRun : undefined,
      onOpenWorkflowActor:
        runtimeReady && onOpenWorkflowActorSession ? handleOpenWorkflowActorSession : undefined,
      onOpenWorkflowWorkspace:
        runtimeReady && onOpenWorkflowWorkspace ? handleOpenWorkflowWorkspace : undefined,
      onOpenWorkflowArtifact:
        runtimeReady && onOpenWorkflowArtifact ? handleOpenWorkflowArtifact : undefined,
      onCancelBackgroundWork: readOnly || !runtimeReady ? undefined : handleCancelBackgroundWork,
      // Resume is the only supply point to enter the session context; both grayscale and read-only gates are in resolveWorkflowResumeHandler.
      // Breaking here means that the tool card footer disappears together with the summary card button.
      onResumeWorkflowRun: resolveWorkflowResumeHandler({
        readOnly: readOnly || !runtimeReady,
        dynamicWorkflowEnabled,
        handler: handleResumeWorkflowRun,
      }),
      onAmendWorkflowRunSettings:
        runtimeReady && sessionId
          ? resolveWorkflowResumeHandler({
              readOnly,
              dynamicWorkflowEnabled,
              handler: handleAmendWorkflowRunSettings,
            })
          : undefined,
      // Save the same door and the same supply point as Resume: writing files and starting the engine belong to "the place where Resume was taken away is also taken away"
      // (docs/dynamic-workflow/launch.md "Gray release"). The chip does not go through this door, it is just a fact.
      onSendWorkflowSaveRequest:
        runtimeReady && sessionId
          ? resolveWorkflowResumeHandler({
              readOnly,
              dynamicWorkflowEnabled,
              handler: handleSendWorkflowSaveRequest,
            })
          : undefined,
      workflowSaveCandidatesByRunId,
      ...(workflowSessionModel === undefined ? {} : { workflowSessionModel }),
      workflowRunByToolCallId,
      workflowRunByRunId,
      workflowRunPendingQuestionsByRunId,
      workflowGraphByToolCallId,
      workflowFillGraphByRunId,
      workflowDraftByToolCallId,
      fetchFileChanges: runtimeReady ? handleFetchFileChanges : undefined,
      previewFileRewind:
        runtimeReady && workspaceFileRewindEnabled ? handlePreviewFileRewind : undefined,
      applyFileRewind:
        runtimeReady && workspaceFileRewindEnabled ? handleApplyFileRewind : undefined,
      fileRewindLocked: fileRewindLockedHint,
      readAttachment: runtimeReady ? attachmentRead : undefined,
      readAttachmentRange: runtimeReady ? attachmentReadRange : undefined,
    }),
    [
      workspacePath,
      workspaceHomePath,
      workspaceIdentity,
      remoteSessionId,
      modelSelectionDisplayView,
      snapshot?.logEpoch,
      theme,
      codePreviewSettings,
      sessionId,
      rootSessionId,
      compactForRemoteControl,
      chatLoadingBlockedByActiveWork,
      chatLoadingBlockedByInteraction,
      messageStreamShowReasoning,
      messageStreamShowTodos,
      handleNavigateToRow,
      onOpenBrowserUrl,
      onOpenAutomationsMain,
      onOpenCodeViewer,
      handleAutoOpenAssistantPptx,
      assistantPreviewPptxAutoOpenTarget,
      onOpenFileLink,
      onOpenSubagentSession,
      handleOpenSubagentSession,
      onOpenPlanDetail,
      handleOpenPlanDetail,
      onOpenWorkflowRun,
      handleOpenWorkflowRun,
      onOpenWorkflowActorSession,
      handleOpenWorkflowActorSession,
      onOpenWorkflowWorkspace,
      handleOpenWorkflowWorkspace,
      onOpenWorkflowArtifact,
      handleOpenWorkflowArtifact,
      readOnly,
      runtimeReady,
      handleCancelBackgroundWork,
      dynamicWorkflowEnabled,
      handleResumeWorkflowRun,
      handleAmendWorkflowRunSettings,
      handleSendWorkflowSaveRequest,
      workflowSaveCandidatesByRunId,
      workflowSessionModel,
      workflowRunByToolCallId,
      workflowRunByRunId,
      workflowRunPendingQuestionsByRunId,
      workflowGraphByToolCallId,
      workflowFillGraphByRunId,
      workflowDraftByToolCallId,
      workspaceFileRewindEnabled,
      fileRewindLockedHint,
      handleFetchFileChanges,
      handlePreviewFileRewind,
      handleApplyFileRewind,
      attachmentRead,
      attachmentReadRange,
    ],
  );

  // ── Draft v4 draft session warm-up (m5)──
  // When pane is not bound to a session, a phase=draft session is created in the background as a preheating carrier: configure write CAS direct access and initial reuse.
  // The external binding semantics remain unchanged (shell activeTaskId is still null), and the warm-up session is just the effective subscription target within pane.
  const { binding: prewarmBinding, waitForSession: waitForDraftSession } = useDraftSessionPrewarm({
    // The worktree draft is not warmed up: the session is created by the Host after the worktree is built, and cwd is determined once (§3.2).
    enabled:
      sessionId === null && draftAgentStartupAllowed && !recoveringDraft && !draftWorktreeEnabled,
    workspaceKey,
    paneId,
    invalidationVersion: draftRuntimeInvalidationVersion,
    // SessionDataLayer comes from workspace connection registry: same as pane/remount of transport generation
    // Shared identity; the new sendCommand function generated by provider wrapper reconstruction cannot be misjudged as transport replacement.
    transportIdentity: layer,
    dispatchCommand,
    // The warm-up session only consumes the one-time initialization result of the current Root Composer Draft.
    resolveInitialConfig: resolveInitialDraftConfig,
  });
  const prewarmBindingRef = useRef(prewarmBinding);
  prewarmBindingRef.current = prewarmBinding;
  const prewarmSessionId = prewarmBinding?.sessionId ?? null;
  // Runtime replacement (CUA Helper readiness, liveness recovery, etc. triggering workspace-dispose) will flush out the draft state.
  // Persistent warm-up session. It is forbidden to send during reconstruction, otherwise the attachment will hang on the disappeared session (sessionNotFound).
  const { rebuilding: draftRuntimeRebuilding } = useDraftRuntimeRebuildGate({
    enabled: sessionId === null,
    onRuntimeRestart,
    onRuntimeLifecycle,
    prewarmSessionId,
    workspaceIdentity,
    workspacePath,
  });
  const ensureDraftPrewarmConfigBeforeSendRef = useRef<(targetSessionId: string) => Promise<void>>(
    async () => undefined,
  );
  const effectiveSessionId = sessionId ?? recoveringDraft?.sessionId ?? prewarmSessionId;
  const pluginUiRuntimeReady = Boolean(
    effectiveSessionId &&
    lease?.sessionId === effectiveSessionId &&
    snapshot?.sessionId === effectiveSessionId &&
    (!snapshot.runtimeInitialization || snapshot.runtimeInitialization.status === "ready"),
  );
  useEffect(() => {
    if (sessionId === null && effectiveSessionId && pluginUiRuntimeReady && snapshot) {
      observeDraftPermissionGrant(effectiveSessionId, snapshot.config);
    }
  }, [
    sessionId,
    effectiveSessionId,
    pluginUiRuntimeReady,
    snapshot?.config,
    observeDraftPermissionGrant,
  ]);
  useLayoutEffect(() => {
    if (!effectiveSessionId || !pluginUiRuntimeReady || readOnly) return;
    return registerPluginUiPaneSession(
      paneId,
      sessionId,
      {
        workspacePath,
        workspaceIdentity,
        remoteSessionId: remoteSessionId ?? undefined,
        sessionId: effectiveSessionId,
      },
      sessionId === null ? prewarmBinding?.retain : undefined,
    );
  }, [
    paneId,
    sessionId,
    effectiveSessionId,
    pluginUiRuntimeReady,
    workspacePath,
    workspaceIdentity,
    remoteSessionId,
    readOnly,
    prewarmBinding,
  ]);
  // Extended screen session reporting (docs/plugins/extension-host.md §3.4, §9): only reports the main dialog pane of the local workspace,
  // Observation view and auxiliary dialogue are not reported. Draft multi-selected model: it is only in Renderer, Window Host uses it for context preview.
  useExtensionWorkbenchPane(
    effectiveSessionId &&
      !readOnly &&
      !selectionSideChat &&
      !rootSessionId &&
      !remoteSessionId &&
      !(workspaceIdentity && isRemoteWorkspaceIdentity(workspaceIdentity))
      ? {
          paneId,
          sessionId: effectiveSessionId,
          workspacePath,
          ...(workspaceIdentity ? { workspaceIdentity } : {}),
          isDraft: sessionId === null,
          focused,
          ...(sessionId === null && draftConfig.modelSelection
            ? { draftModel: draftConfig.modelSelection }
            : {}),
        }
      : null,
  );
  const openPluginUi = useOpenPluginUi();
  const pluginUiOpenRequest = usePixCodeSessionStore(
    (store) => store.getWorkspaceState(workspacePath, workspaceIdentity).pluginUiOpenRequest,
  );
  useEffect(() => {
    if (
      !pluginUiOpenRequest ||
      paneId !== V4_PRIMARY_PANE_ID ||
      !focused ||
      sessionId !== null ||
      readOnly
    )
      return;
    const store = usePixCodeSessionStore.getState();
    // Requests belong to the original draft generation; StrictMode replays and configuration changes cannot allow old requests to open new sessions.
    if (
      store.getWorkspaceState(workspacePath, workspaceIdentity).pluginUiOpenRequest !==
      pluginUiOpenRequest
    )
      return;
    if (pluginUiOpenRequest.invalidationVersion !== draftRuntimeInvalidationVersion) {
      store.clearPluginUiOpenRequest(
        workspacePath,
        pluginUiOpenRequest.requestId,
        workspaceIdentity,
      );
      return;
    }
    if (!pluginUiRuntimeReady || !effectiveSessionId || !openPluginUi) return;
    store.clearPluginUiOpenRequest(workspacePath, pluginUiOpenRequest.requestId, workspaceIdentity);
    const {
      requestId: _requestId,
      invalidationVersion: _version,
      ...request
    } = pluginUiOpenRequest;
    openPluginUi({ ...request, parentSessionId: effectiveSessionId });
  }, [
    pluginUiOpenRequest,
    paneId,
    focused,
    sessionId,
    readOnly,
    workspacePath,
    workspaceIdentity,
    draftRuntimeInvalidationVersion,
    pluginUiRuntimeReady,
    effectiveSessionId,
    openPluginUi,
  ]);

  useEffect(() => {
    if (!recoveringDraft?.commandId || !remoteAvailable) return;
    let current = true;
    const commandId = recoveringDraft.commandId;
    const off = pendingCommandRegistry.subscribeResolution(commandId, (resolution) => {
      if (!current) return;
      if (
        resolution === "accepted" ||
        resolution === "duplicate" ||
        resolution === "authoritative"
      ) {
        const entry = pendingCommandRegistry.findCommand(commandId);
        const recoveredSessionId = entry?.sessionId ?? recoveringDraft.sessionId;
        if (recoveredSessionId)
          void handleDraftSessionCreated(
            recoveredSessionId,
            entry?.clientContext?.sessionCreateSource,
            commandId,
            entry?.clientContext?.taskGroupId,
          );
      } else if (resolution === "failed" || resolution === "discarded") {
        setResolvedDraftCommand(commandId);
      }
    });
    void pendingCommandRegistry
      .reconcileSession(
        pendingCommandRegistry.findCommand(commandId)?.sessionId ??
          recoveringDraft.sessionId ??
          null,
        (params) => layer.queryCommands(params),
        workspaceIdentity?.trim() || workspacePath,
      )
      .catch((error) => {
        logger.warn(
          "[v4-composer] First result recovery query failed, draft status retained",
          error,
        );
      });
    return () => {
      current = false;
      off();
    };
  }, [
    recoveringDraft,
    remoteAvailable,
    layer,
    handleDraftSessionCreated,
    newTaskComposerScope,
    workspacePath,
    workspaceIdentity,
  ]);
  const showModelChangeNotice = useCallback(
    (sourceModel: ModelSelectionSource | null, targetModel: ModelSelectionSource) => {
      // Bug reason: The draft has not yet formed an actual session, and the model selection itself is already visible in composer;
      // If the switching result pops up repeatedly at this time, the initialization or prewarm fallback will be mistakenly reported as an intra-session switching.
      if (sessionId === null) {
        return;
      }

      const fromProviderId = sourceModel?.provider ?? "";
      const fromModelId = sourceModel?.model ?? "";
      const providerChanged = Boolean(
        fromProviderId && targetModel.provider && fromProviderId !== targetModel.provider,
      );
      if (
        !fromModelId ||
        !targetModel.model ||
        (fromModelId === targetModel.model && !providerChanged)
      ) {
        return;
      }

      const fromProvider = resolveProviderLabel(fromProviderId, modelSelectionView);
      const toProvider = resolveProviderLabel(targetModel.provider, modelSelectionView);
      const fromModel = formatModelChangeLabel(fromProviderId, fromProvider, fromModelId, intl);
      const toModel = formatModelChangeLabel(
        targetModel.provider,
        toProvider,
        targetModel.model,
        intl,
      );
      toast(intl.formatMessage({ id: "chat.modelChangeNotice.changed" }, { fromModel, toModel }));
    },
    [intl, modelSelectionView, sessionId],
  );

  const handleOnlineModelTransition = useCallback(
    (
      subscribedSessionId: string,
      _store: SessionLease["store"],
      transition: SessionModelTransition,
    ) => {
      if (!focused || subscribedSessionId !== effectiveSessionId) return;
      // Bug reason: Automatic fallback prompts and preferences were promoted by online events and arbitrary events respectively.
      // Snapshot diff-driven, recovery/history projection may silently overwrite the next draft. Now both are only
      // Consume the same realtime online event after the store has pressed deliveryKind to remove duplicates.
      showModelChangeNotice(transition.from, transition.to);
    },
    [
      effectiveSessionId,
      focused,
      provider,
      sessionId,
      showModelChangeNotice,
      workspaceIdentity,
      workspaceKey,
      workspacePath,
    ],
  );
  const onlineModelTransitionHandlerRef = useRef(handleOnlineModelTransition);
  useLayoutEffect(() => {
    onlineModelTransitionHandlerRef.current = handleOnlineModelTransition;
  }, [handleOnlineModelTransition]);

  const recoverableCommands = usePendingCommandRecovery({
    layer,
    sessionId: effectiveSessionId,
    snapshot,
    status: state.status,
    subscriptionId: state.subscriptionId,
    workspacePath,
    workspaceIdentity,
  });

  useEffect(() => {
    if (!effectiveSessionId) {
      setLease({ sessionId, layer, lease: null });
      return;
    }
    const nextLease = layer.acquire(effectiveSessionId);
    // Bug reason: acquire will start connect immediately, and activation may be released before the next round of effect
    // One-time online frame; must be monitored synchronously after acquire returns, and cannot be compensated by snapshot replay.
    const offOnlineModelTransition = nextLease.store.onOnlineModelTransition((transition) => {
      onlineModelTransitionHandlerRef.current(effectiveSessionId, nextLease.store, transition);
    });
    setLease({ sessionId, layer, lease: nextLease });
    return () => {
      offOnlineModelTransition();
      nextLease.release();
    };
  }, [layer, effectiveSessionId]);

  useEffect(() => {
    if (!sessionId || !lease || snapshot?.sessionId !== sessionId) return;
    void lease.store.refreshPlans();
  }, [lease, sessionId, snapshot?.sessionId, state.planDirectoryRevision]);

  // Preheating session subscription fails (CLI restarts and the memory session disappears, etc.) → discard the old binding and retry the next sending by the owner.
  useEffect(() => {
    if (sessionId === null && prewarmBinding && state.status === "error") {
      logger.warn(
        "[v4-draft-prewarm] Prewarming session subscription failed, discarding old binding",
        {
          prewarmSessionId: prewarmBinding.sessionId,
          lastError: state.lastError ?? null,
        },
      );
      prewarmBinding.discard();
    }
  }, [prewarmBinding, sessionId, state.lastError, state.status]);

  useEffect(() => {
    if (
      !selectionSideChat ||
      state.status !== "error" ||
      !state.lastError?.includes("sessionNotFound")
    ) {
      return;
    }
    // The secondary screen is a temporary UI binding; if the persistent child is lost, the tab will be cleared, and the next frame selection will be rebuilt according to the parent session.
    onSelectionSideChatUnavailable?.();
  }, [onSelectionSideChatUnavailable, selectionSideChat, state.lastError, state.status]);

  const settleCurrentQueueInputs = useCallback((targetSessionId: string) => {
    const current = snapshotRef.current;
    if (!current || current.sessionId !== targetSessionId) return;
    for (const item of current.queue.items) {
      pendingCommandRegistry.settle(targetSessionId, item.sourceCommandId);
    }
  }, []);

  const dispatchSlashCommand = useCallback(
    async (
      command: V4VisibleSlashCommand,
      targetSessionId: string,
      baseRevision: number | undefined,
      heldQueueDisposition: "clearQueueAndSend" | "keepQueueAndSend" | undefined,
      expectedHeldQueueItemIds?: readonly string[],
      submission?: ComposerSubmissionConfig,
      onAccepted?: (messageId: string) => void,
    ): Promise<boolean | "confirmationRequired"> => {
      let type: CommandType | null = null;
      let payload: Record<string, unknown> = {};
      // Compact can queue input commands without going through CAS; resumeGoal is still CAS.
      let withBaseRevision = false;
      const currentRoutingMode = snapshotRef.current?.inputRouting.mode;
      const compactExpectedToQueue =
        command.kind === "compact" &&
        currentRoutingMode !== undefined &&
        currentRoutingMode !== "startNow";
      switch (command.kind) {
        case "compact":
          type = "compact";
          // The old command discards the Composer selection, so the summary follows the old session model; this commit is fixed, and subsequent changes will not be written back.
          if (!submission) return false;
          payload = { modelSelection: submission.modelSelection };
          break;
        case "sendGoalCommand":
          type = "sendGoalCommand";
          // Manual merging used to cause /goal to re-read Composer after preparation, overwriting stalls that were frozen when clicked.
          // This Submission will be used the same as sendText; subsequent menu modifications will only affect the next send.
          if (!submission) return false;
          payload = {
            text: command.objective,
            displayText: command.displayText,
            ...submission,
            ...(heldQueueDisposition ? { heldQueueDisposition } : {}),
            ...(expectedHeldQueueItemIds ? { expectedHeldQueueItemIds } : {}),
          };
          break;
        case "resumeGoal":
          type = "resumeGoal";
          withBaseRevision = true;
          break;
        case "emptyGoal":
          logger.warn("[v4-pane] /goal requires target text");
          return true;
        case "unsupportedGoal":
          logger.warn(`[v4-pane] Currently not supported /goal ${command.action}`);
          return true;
        default:
          return false;
      }
      if (withBaseRevision && baseRevision === undefined) {
        logger.warn(`[v4-pane] slash ${command.kind} missing baseRevision`);
        return true;
      }
      const ack = await dispatchCommand(
        type,
        payload,
        targetSessionId,
        withBaseRevision ? baseRevision : undefined,
      );
      if (ack.status === "accepted") onAccepted?.(ack.commandId);
      if (ack.reasonCode === "guard.heldQueueConfirmationStale") {
        return "confirmationRequired";
      }
      if (ack.status !== "accepted" && ack.status !== "noop") {
        logger.warn(
          `[v4-pane] slash ${command.kind} rejected: ${ack.status} ${ack.reasonCode ?? ""}`,
        );
        if (command.kind === "compact" && ack.reasonCode === "compactOperationLock") {
          toast(intl.formatMessage({ id: "chat.compact.duplicateBlocked" }));
        } else if (command.kind === "compact" && ack.reasonCode === "activeTurn") {
          // Compatible with CLIs that have not yet been upgraded: the old end will still return activeTurn and cannot silently clear the command again.
          toast(intl.formatMessage({ id: "chat.compact.runningBlocked" }));
        }
      } else if (command.kind === "compact" && compactExpectedToQueue) {
        toast(intl.formatMessage({ id: "chat.compact.queued" }));
      } else if (heldQueueDisposition === "clearQueueAndSend") {
        settleCurrentQueueInputs(targetSessionId);
      }
      return true;
    },
    [dispatchCommand, intl, settleCurrentQueueInputs],
  );

  const readGroupedDraftId = useCallback(
    () =>
      String(
        usePixCodeSessionStore.getState().getWorkspaceState(workspacePath, workspaceIdentity)
          .draftFocusVersion,
      ),
    [workspacePath, workspaceIdentity],
  );
  /**
   * Freeze the starting point of this sending (spec §9.2). Must be called during the synchronization phase that triggers the send: before the barrier is configured, the draft model is ready,
   * Start package recommendations, empty session creation, etc. all await before sending, otherwise the starting point will be read as the Task after user switching.
   */
  const captureHighspeedPaneOrigin = useCallback(
    (): HighspeedPaneOrigin => ({
      sessionId: sessionIdRef.current,
      paneBinding: paneBindingRef.current.generation,
      draftId: sessionIdRef.current === null ? readGroupedDraftId() : null,
    }),
    [readGroupedDraftId],
  );

  const prepareHighspeedTurnFrom = useCallback(
    (origin: HighspeedPaneOrigin): HighspeedTurnPreparer =>
      async (
        taskId: string,
        submissionSelection?: ModelSelection,
      ): Promise<HighspeedPrepareTurnResult | null> => {
        // Rule 15: The choice of prepare has the same origin as the current submission - the model just switched by the user must be driven the first time it is sent.
        // admission. I used to draw cards based on session projection old combinations, and after the draw, the user was switched to the submission of non-Coding Plan models.
        // Covering the card model, the performance is "if you choose another model, you still draw the acceleration".
        const selection = resolveHighspeedPrepareSelection({
          submissionSelection,
          projectedConfig:
            snapshotRef.current?.sessionId === taskId ? snapshotRef.current.config : null,
          draftConfig: draftConfigRef.current,
          initialDraftConfig: resolveInitialDraftConfig(),
        });
        if (!selection) return null;
        // The accelerator card follows the session model and must bring the thinking gear for the session to take effect; when the gear is missing, the CLI will select execution
        // Incomplete reporting "Reasoning level is required" will cause the entire round of sending to fail. Prioritize the submitted options.
        // Then fall back to thought (the effective gear of CLI projection); an empty string means that the model has no gear, and it is passed to service and options are omitted.
        const { provider, model, reasoningLevel } = selection;
        try {
          const sendStartedAt = Date.now();
          const result = await highspeedCardService.prepareTurn({
            taskId,
            providerId: provider,
            model,
            ...(reasoningLevel ? { reasoningLevel } : {}),
            waitBudgetMs: HIGHSPEED_SEND_WAIT_BUDGET_MS,
          });
          if (result.kind === "accelerated") {
            // Bug root cause: The query only decided to save time for display, but it synchronized await after the draw; the monitor side timed out 15s
            // The 1s sending commitment is extended to a maximum of 16s (especially obvious when a new session is launched: the empty session has been created and the text has not been sent for a long time).
            // Now it only waits best-effort within the remaining sending budget. No regularTps will be attached in this round when timeout/failure occurs.
            // The request is continued by the Service layer and cached for the next round (spec §3 rule 12, §9.4).
            const regularTps = await readRegularTpsWithinSendBudget({
              read: async () => {
                // The time-saving benchmark TPS comes from the Coding Plan usage health interface. The request period authentication can only be accessed by the account.
                // Contextual analysis. Here, take a snapshot based on the currently selected Coding Plan Provider without subscribing to the configuration interface.
                // (SessionPane does not need to be re-rendered for this); when it is not connected or has no rights, it will not be displayed directly to save time.
                const providerSettingsState = getProviderSettingsSnapshot();
                const accountAccess =
                  providerSettingsState.status === "ready"
                    ? resolveEntitledAccountProviderAccess(providerSettingsState.view, provider)
                    : null;
                if (!accountAccess) return undefined;
                return readHighspeedRegularTpsFromHealth({
                  usageStatsService,
                  preferredProviderId: provider,
                  accountAccess: accountAccess.access,
                  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                });
              },
              elapsedMs: Date.now() - sendStartedAt,
              onError: (error) =>
                logger.warn(
                  "[highspeed] Failed to read ordinary Decode TPS, not displayed in this round to save time",
                  {
                    error: error instanceof Error ? error.message : String(error),
                    provider,
                    taskId,
                  },
                ),
              onTimeout: (budgetMs) =>
                logger.info(
                  "[highspeed] Normal Decode TPS is not returned within the sending budget, no regularTps are attached in this round",
                  {
                    budgetMs,
                    provider,
                    taskId,
                  },
                ),
            });
            const acceleratedResult: HighspeedPrepareTurnResult = regularTps
              ? { ...result, card: { ...result.card, regularTps } }
              : result;
            const cardId = acceleratedResult.card.cardId;
            // Bug root cause: SessionPane reuses the same instance across Tasks, configuration barriers before sending, package recommendations, session creation, and
            // During prepare and TPS read await, the user may switch to other tasks; writing the card status at this time will cause the old Task to be stuck.
            // Presents to the new Task's input box and plays the activation. The starting point was read at the prepare entry, and the switch occurred before prepare.
            // The starting point is already a new Task, and the judgment is invalid; it is now frozen by the caller during the sending synchronization phase. Only pane is showing the Task to which the card belongs,
            // Or the draft is first rendered and the pane has never left the draft (the first session has not yet been bound back to the pane). The card is still handed to this round
            // Sending continues to accelerate, and only the rendering of this pane is skipped; switch back to the corresponding Task and restore the snapshot and press restore to render.
            const paneSessionId = sessionIdRef.current;
            const paneShowsSendTarget =
              paneSessionId === taskId ||
              (origin.sessionId === null &&
                paneSessionId === null &&
                paneBindingRef.current.generation === origin.paneBinding &&
                readGroupedDraftId() === origin.draftId);
            if (!paneShowsSendTarget) {
              return acceleratedResult;
            }
            // Bug root cause: The recovery link and the draw hit share the same card rendering path. Pressing "Card Appear" to trigger the activation effect will
            // Replay when switching back to Task; prepare and reuse an existing card will also return to accelerated. Only cards presented for the first time in this pane are registered.
            if (presentedHighspeedCardIdRef.current !== cardId) {
              presentedHighspeedCardIdRef.current = cardId;
              setHighspeedActivationCardId(cardId);
            }
            setActiveHighspeedCard(acceleratedResult.card);
            return acceleratedResult;
          } else if (
            !result.card ||
            result.card.taskId !== taskId ||
            result.card.expiresAt <= Date.now()
          ) {
            setActiveHighspeedCard((current) => (current?.taskId === taskId ? null : current));
          }
          return result;
        } catch (error) {
          logger.warn("[highspeed] Card drawing failed, this round will be sent as normal model", {
            error: error instanceof Error ? error.message : String(error),
            taskId,
          });
          return null;
        }
      },
    [
      draftConfigRef,
      highspeedCardService,
      readGroupedDraftId,
      resolveInitialDraftConfig,
      usageStatsService,
    ],
  );

  const dispatchSendTextAfterConfig = useCallback(
    async (
      text: string,
      options: ConversationComposerSendOptions | undefined,
      createSourceAtSend: SessionCreateSource,
      highspeedOriginAtSend: HighspeedPaneOrigin,
      taskGroupIdAtSend?: string | null,
    ) => {
      let onAcceptedSelection: (() => void) | undefined;
      const prepareHighspeedTurn = prepareHighspeedTurnFrom(highspeedOriginAtSend);
      const dispatchSubmissionCommand = async (...args: Parameters<typeof dispatchCommand>) => {
        args[9] = createSourceAtSend;
        args[11] = taskGroupIdAtSend;
        args[12] = options?.submittedDraftText ?? text;
        if (args[0] === "sendText") args[1] = { ...args[1], genUiContext: [] };
        if (
          args[0] === "sendText" &&
          args[2] &&
          baseWorkspaceServices.genUiService &&
          typeof args[1]?.text === "string"
        ) {
          try {
            const context = selectGenUiModelContext(
              await baseWorkspaceServices.genUiService.listState({
                workspacePath,
                workspaceIdentity,
                sessionId: args[2],
              }),
            );
            // The page status was mixed with text, and exits such as queues leaked tail blocks; the text and snapshot were passed separately with the same command.
            args[1] = { ...args[1], genUiContext: context };
          } catch {
            // The state is an auxiliary context; a read failure cannot block the existing CommandInbox input path.
            logger.warn("[gen-ui] Widget context unavailable");
          }
        }
        const ack = await dispatchCommand(...args);
        // Write back the recommended selection at the original accepted boundary, before the draft transfer of the new Session; failure does not change the user intent.
        if (ack.status === "accepted" && submissionConfigFromCommand(args[0], args[1]))
          onAcceptedSelection?.();
        return ack;
      };
      // It has been frozen before entering the barrier; Composer or Session will no longer be read back while waiting for configuration/attachment.
      let submission = options?.submission ?? null;
      const heldQueueDisposition = options?.heldQueueDisposition;
      const expectedHeldQueueItemIds = options?.expectedHeldQueueItemIds;
      const readyAttachments = options?.attachments ?? [];
      const sharedContextRefs = options?.sharedContextRefs;
      const contextAttachmentCount = options?.contextAttachmentCount ?? 0;
      const slashCommand = parseV4VisibleSlashCommand(text, readyAttachments, {
        contextAttachmentCount,
      });

      if (!draftProjectReady || !(await ensureDraftModelReadyForSend())) {
        return "blocked" as const;
      }

      const selectionSideSlashCommand =
        sessionId &&
        appSlashCommands?.some((command) => command.value === "side" || command.value === "btw")
          ? parseSelectionSideSlashCommand(text, readyAttachments, {
              contextAttachmentCount,
              enabledCommandNames: availableSelectionSideSlashCommandNames,
            })
          : null;
      if (sessionId && selectionSideSlashCommand) {
        const created = await handleOpenSelectionSideConversationWithPrompt(
          selectionSideSlashCommand.text,
          options?.telemetrySeed,
        );
        return created ? ("sent" as const) : ("blocked" as const);
      }
      if (
        submission?.planEnabled &&
        slashCommand !== null &&
        (slashCommand.kind === "sendGoalCommand" ||
          slashCommand.kind === "resumeGoal" ||
          slashCommand.kind === "emptyGoal" ||
          slashCommand.kind === "unsupportedGoal")
      ) {
        // Plan mode cannot create, update or restore goals. Must be used in draft promotion / command dispatch
        // Reject before, otherwise even if the CLI subsequently rejects, composer will mistakenly think that the send is successful and clear the user input.
        toast(intl.formatMessage({ id: "chat.goal.planModeBlocked" }));
        return "blocked" as const;
      }
      if (!submission) {
        logger.warn("[v4-pane] Submission missing complete model or schema configuration");
        return "blocked" as const;
      }
      const currentRoutingMode = snapshotRef.current?.inputRouting.mode;
      if (
        currentRoutingMode === "choice" &&
        !heldQueueDisposition &&
        (slashCommand === null || slashCommand.kind === "sendGoalCommand")
      ) {
        // UI choice only takes effect for normal input and /goal <new goal>; /compact directly adds to the pause queue.
        // Control commands such as resumeGoal should not be intercepted by the send message confirmation box.
        return "confirmationRequired" as const;
      }
      // The slash command takes precedence: the existing session is consumed directly; the draft first /goal reuses the same preheating session.
      if (slashCommand === null || slashCommand.kind === "sendGoalCommand") {
        const original = submission.modelSelection;
        const chosen = await recommendStartPlan(original);
        if (!chosen) return "blocked" as const;
        if (chosen !== original) {
          onAcceptedSelection = captureAcceptedModelSelection(chosen, original);
          submission = { ...submission, modelSelection: chosen };
        }
      }
      // The first release of the worktree draft is arranged by the Host: first build the worktree, then create a session under the project workspace and send the first message
      // (docs/git/worktree.md §8.1). Only the command is handed over here, and the progress and results come from the Host's creation record.
      const draftWorktree =
        sessionId === null
          ? usePixCodeSessionStore.getState().getWorkspaceState(workspacePath, workspaceIdentity)
              .draftWorktree
          : null;
      if (draftWorktree) {
        const service = baseWorkspaceServices.managedWorktreeService;
        const projectId = usePixCodeSessionStore
          .getState()
          .getWorkspaceState(workspacePath, workspaceIdentity).draftProjectId;
        if (!service || !projectId) return "blocked" as const;
        if (slashCommand !== null) {
          toast(intl.formatMessage({ id: "git.managedWorktree.error.slash-unsupported" }));
          return "blocked" as const;
        }
        const envelope = createCommandEnvelope({
          type: "createSession",
          sessionId: null,
          payload: {
            workspaceId: workspaceKey,
            firstInput: {
              text,
              ...(readyAttachments.length > 0 ? { attachments: readyAttachments } : {}),
              modelSelection: submission.modelSelection,
              mode: submission.mode,
              planEnabled: submission.planEnabled,
            },
          } as never,
        });
        const started = await service.startNewTask({
          workspacePath,
          projectId,
          ref: draftWorktree.ref,
          envelope,
        });
        if (!started.ok) {
          toast(formatManagedWorktreeError(intl, started.error.code));
          return "blocked" as const;
        }
        onAcceptedSelection?.();
        viewWorktreeCreation(workspacePath, started.creationId, workspaceIdentity);
        return "sent" as const;
      }
      const prewarmTargetBeforeSend =
        sessionId === null ? prewarmBindingRef.current?.sessionId : null;
      if (prewarmTargetBeforeSend) {
        // The barrier only ensures that the queued commands are completed; if the session/snapshot has not been warmed up when you click configure,
        // Ready, the command may not have a target at the time. Synchronize again before the warm-up session determined by initial binding
        // Draft authoritative configuration prohibits forking of new UI values ​​and old runtime values.
        await ensureDraftPrewarmConfigBeforeSendRef.current(prewarmTargetBeforeSend);
      }
      // The slash command takes priority: there is an existing session and is consumed directly; the draft command /goal first creates an empty session and then sends the command.
      // When carrying attachments or web page element context, they are not consumed as v4 native commands (no attachment semantics such as compact/goal) and are sent directly with sendText.
      if (sessionId && slashCommand) {
        const consumed = await dispatchSlashCommand(
          slashCommand,
          sessionId,
          snapshotRef.current?.revision,
          heldQueueDisposition,
          expectedHeldQueueItemIds,
          submission,
        );
        if (consumed === "confirmationRequired") return consumed;
        if (consumed) {
          onAcceptedSelection?.();
          return;
        }
      }
      const draftSlashCommand =
        slashCommand?.kind === "sendGoalCommand" ||
        slashCommand?.kind === "resumeGoal" ||
        slashCommand?.kind === "emptyGoal" ||
        slashCommand?.kind === "unsupportedGoal"
          ? slashCommand
          : null;
      if (!sessionId && draftSlashCommand) {
        if (
          draftSlashCommand.kind === "emptyGoal" ||
          draftSlashCommand.kind === "unsupportedGoal"
        ) {
          await dispatchSlashCommand(
            draftSlashCommand,
            prewarmBindingRef.current?.sessionId ?? "__draft__",
            undefined,
            heldQueueDisposition,
            expectedHeldQueueItemIds,
            submission,
          );
          return;
        }
      }
      // Root cause of the bug: The first batch of users treated binding=null as no preheating and bypassed the owner to create a session.
      // Text, attachment/context and goal are all waiting for the same creation task. If the creation fails or is replaced, the draft will be retained directly.
      const draftBinding = sessionId === null ? await waitForDraftSession() : null;
      if (draftBinding) {
        await ensureDraftPrewarmConfigBeforeSendRef.current(draftBinding.sessionId);
        if (!draftBinding.beginPromotion())
          throw new Error("The draft session has switched. Please send again.");
      }
      const targetSessionId = sessionId ?? draftBinding!.sessionId;
      if (draftBinding && draftSlashCommand) {
        const consumed = await dispatchSlashCommand(
          draftSlashCommand,
          targetSessionId,
          0,
          heldQueueDisposition,
          expectedHeldQueueItemIds,
          submission,
          (messageId) => reportDraftCreated(targetSessionId, createSourceAtSend, messageId),
        );
        if (consumed === "confirmationRequired") return consumed;
        if (consumed) {
          draftBinding.promote();
          await handleDraftSessionCreated(
            targetSessionId,
            createSourceAtSend,
            undefined,
            taskGroupIdAtSend,
          );
          return;
        }
      }
      // Failure or transport error after admission is written out cannot prove that the CLI is not executed; retain the original binding
      // The pending life cycle is handed over to Composer to retain the input, and automatic session change/command resending is prohibited.
      // The attachment ref has been closed in the composer pre-upload state machine.
      const highspeed = await prepareHighspeedSendContext(
        targetSessionId,
        prepareHighspeedTurn,
        submission.modelSelection,
      );
      const ack = await dispatchSubmissionCommand(
        "sendText",
        {
          text,
          ...submission,
          ...(options?.requestedDelivery ? { requestedDelivery: options.requestedDelivery } : {}),
          conversationQuotes: options?.conversationQuotes,
          ...(readyAttachments.length > 0 ? { attachments: readyAttachments } : {}),
          ...(sessionId && options?.requestedDelivery
            ? {
                // Bug root cause: sending immediately projected the QueueItem first and then waited a second time
                // sendQueuedNow, causing the queue intermediate state to be leaked and the input box to be cleared delayed. now by
                // CLI atomic stop + start, accepted ACK means Composer clears the boundary.
                requestedDelivery: options.requestedDelivery,
              }
            : {}),
          ...(heldQueueDisposition ? { heldQueueDisposition } : {}),
          ...(expectedHeldQueueItemIds ? { expectedHeldQueueItemIds } : {}),
          ...(sharedContextRefs?.length ? { context_refs: sharedContextRefs } : {}),
          ...(options?.source ? { source: options.source } : {}),
          ...highspeed.override,
        },
        targetSessionId,
        undefined,
        undefined,
        options?.telemetrySeed,
        highspeed.acceleratedCard,
        options?.onCommandCreated
          ? (envelope) => {
              if (envelope.type === "sendText") options.onCommandCreated?.(envelope.commandId);
            }
          : undefined,
        undefined,
        undefined,
        // Recent records the original Composer selection before acceleration, without overwriting the payload Selection.
        submission,
      );
      if (ack.reasonCode === "guard.heldQueueConfirmationStale") {
        return "confirmationRequired" as const;
      }
      if (ack.status !== "accepted") {
        if (
          ack.reasonCode === "modelUnavailable" &&
          highspeed.acceleratedCard &&
          highspeed.override.modelExecution?.selectionFallback
        ) {
          // Bug root cause: When neither Highspeed nor the fallback model was available, the admission rejection was handled as a normal exception.
          // Composer preserves input, but freezes model selection and displays an error that doesn't help recovery. void service
          // holds the same card and returns blocked, allowing Composer's commit transaction to restore the body and attachments.
          setSendSubmissionError(null);
          invalidateActiveHighspeedCard(
            highspeed.acceleratedCard.cardId,
            `admission:${ack.commandId}:${highspeed.acceleratedCard.cardId}`,
          );
          return "blocked" as const;
        }
        throw new Error(ack.reasonCode ?? "sendText was rejected");
      }
      if (draftBinding) {
        // After merging, the commandId will be missed in the first batch; statistics will only be collected at the accepted boundary to avoid repeated counting of empty pre-heated data.
        draftBinding.promote();
        await handleDraftSessionCreated(
          targetSessionId,
          createSourceAtSend,
          ack.commandId,
          taskGroupIdAtSend,
        );
      } else if (heldQueueDisposition === "clearQueueAndSend") {
        settleCurrentQueueInputs(targetSessionId);
      }
    },
    [
      dispatchCommand,
      recommendStartPlan,
      baseWorkspaceServices,
      captureAcceptedModelSelection,
      dispatchSlashCommand,
      draftProjectReady,
      ensureDraftModelReadyForSend,
      availableSelectionSideSlashCommandNames,
      appSlashCommands,
      handleDraftSessionCreated,
      reportDraftCreated,
      handleOpenSelectionSideConversationWithPrompt,
      invalidateActiveHighspeedCard,
      intl,
      prepareHighspeedTurnFrom,
      resolveInitialDraftConfig,
      createSubmissionFromComposer,
      sessionId,
      settleCurrentQueueInputs,
      waitForDraftSession,
    ],
  );

  const dispatchSendText = useCallback(
    (text: string, options?: ConversationComposerSendOptions) => {
      const createSource = usePixCodeSessionStore
        .getState()
        .getWorkspaceState(workspacePath, workspaceIdentity).draftCreateSource;
      const submissionOptions = {
        ...options,
        submission:
          options?.submission === undefined ? createSubmissionFromComposer() : options.submission,
      };
      // Freeze the Highspeed sending starting point before entering the configuration barrier; users may switch tasks during the barrier and subsequent await.
      const highspeedOrigin = captureHighspeedPaneOrigin();
      const taskGroupId =
        sessionId === null
          ? usePixCodeSessionStore.getState().getWorkspaceState(workspacePath, workspaceIdentity)
              .draftTaskGroupId
          : undefined;
      // followupMode is still synchronized through Session CAS; the model and schema have been encapsulated into Submission and are no longer
      // Rely on the cross-command timing of "configuration command comes first, sendText comes last".
      return configCommandBarrier.enqueue(async () => {
        try {
          return await dispatchSendTextAfterConfig(
            text,
            submissionOptions,
            createSource,
            highspeedOrigin,
            taskGroupId,
          );
        } catch (error) {
          if (sessionId === null && isProviderNotReadyError(error)) {
            // The registry may still fail between UI precheck and Host getClient. When the race condition hits, it converges to
            // The same normal waiting state does not take the exception sending path and does not clear the composer.
            markDraftProviderNotReady();
            return "blocked" as const;
          }
          throw error;
        }
      });
    },
    [
      captureHighspeedPaneOrigin,
      configCommandBarrier,
      createSubmissionFromComposer,
      dispatchSendTextAfterConfig,
      markDraftProviderNotReady,
      sessionId,
      workspacePath,
      workspaceIdentity,
    ],
  );

  const focusTimelineToLatest = useCallback(() => {
    timelineScrollToBottomRef.current?.();
  }, []);

  const sendComposerText = useCallback(
    async (
      text: string,
      options?: ConversationComposerSendOptions,
    ): Promise<ConversationComposerSendResult> => {
      // Freeze this admission before sending. Expectation: When the command ACK comes back, the projection may have been switched to running.
      // The updated enqueue mode cannot be used to determine whether the prompt submitted just now was originally sent immediately.
      const shouldFocusLatest = shouldFocusTimelineAfterComposerSend({
        draftMode: sessionId === null,
        inputRoutingMode: snapshotRef.current?.inputRouting.mode ?? null,
        heldQueueDisposition: options?.heldQueueDisposition,
      });
      try {
        const sendResult = await dispatchSendText(text, options);
        if (sendResult === "blocked" || sendResult === "confirmationRequired") {
          return sendResult;
        }
        setSendSubmissionError(null);
        if (shouldFocusLatest) {
          focusTimelineToLatest();
        }
        return "sent";
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        const runtimeModelUnavailable = detail.includes("provider.notInRegistry");
        // Failure of switchModelConfig before the launch will only throw it back to Composer; Composer in order to retain the draft
        // Only writing logs will not generate snapshot.control.lastError, and the result the user sees is "No response when clicking."
        // Here, the pre-admission failure is closed as a pane-local error banner, without changing the desktop continuous or
        // Send/restore semantics of Web remote replayable, drafts are still retained by Composer original path.
        setSendSubmissionError({
          code:
            getRemoteConnectionFailureCode(error) ??
            (runtimeModelUnavailable ? "PIXCODE_RUNTIME_MODEL_UNAVAILABLE" : "SEND_FAILED"),
          message: runtimeModelUnavailable
            ? detail
            : intl.formatMessage({ id: "chat.error.sendFailed" }),
          detail,
          ...(sessionId ? { taskId: sessionId } : {}),
        });
        throw error;
      }
    },
    [dispatchSendText, focusTimelineToLatest, intl, sessionId],
  );

  const handleComposerDraftStateChange = useCallback(
    (state: { hasContent: boolean; busy: boolean }) => {
      composerDraftStateRef.current = state;
    },
    [],
  );
  const handleComposerTextChange = useCallback((text: string) => {
    composerTextRef.current = text;
  }, []);
  const handleHighspeedActivationApplied = useCallback((cardId: string) => {
    // Spend by cardId: The late callback of the old card cannot clear the activation request of the new card.
    setHighspeedActivationCardId((current) => (current === cardId ? null : current));
  }, []);

  const handleFork = useCallback(
    (target: ConversationRowTarget) => {
      const current = snapshotRef.current;
      if (!sessionId || current === null) return;
      // forkAssistant is a CAS command: baseRevision takes the current projection revision.
      void dispatchCommand(
        "forkAssistant",
        { target },
        sessionId,
        current.revision,
        current.logEpoch,
      ).then(
        (ack) => {
          if (ack.status !== "accepted" && ack.status !== "duplicate") {
            // Failure ACK is also a normal RPC return; only writing the development log will make the production end look unresponsive to clicks.
            logger.lifecycle.warn("[v4-pane] fork rejected", {
              sessionId,
              status: ack.status,
              reasonCode: ack.reasonCode,
            });
            toast(intl.formatMessage({ id: "chat.message.fork.failed" }));
            return;
          }
          if (ack.result?.type === "forkAssistant") {
            // Cut to the child session in place (same selection path as creating a new session).
            onSessionCreated?.(ack.result.sessionId);
          }
        },
        (error: unknown) => {
          logger.lifecycle.warn("[v4-pane] fork request failed", { sessionId, error });
          toast(intl.formatMessage({ id: "chat.message.fork.failed" }));
        },
      );
    },
    [dispatchCommand, intl, onSessionCreated, sessionId],
  );
  const handleForkToWorktree = useCallback(
    (target: ConversationRowTarget) => {
      const current = snapshotRef.current;
      const service = baseWorkspaceServices.managedWorktreeService;
      if (!sessionId || current === null || !service) return;
      // The same CAS semantics as in-place forking; the Host builds a worktree, reserves subtasks, injects targetCwd and forwards it to the project CLI.
      const envelope = createCommandEnvelope({
        type: "forkAssistant",
        sessionId,
        payload: { target } as never,
        baseRevision: current.revision,
        ...(current.logEpoch ? { baseLogEpoch: current.logEpoch } : {}),
      });
      void service.forkToWorktree({ workspacePath, envelope }).then(
        (result) => {
          if (!result.ok) {
            toast(formatManagedWorktreeError(intl, result.error.code));
            return;
          }
          // The main area switches to the creation record; after the subtask is started, it is opened by the settlement process of the Shell (§3.6).
          viewWorktreeCreation(workspacePath, result.creationId, workspaceIdentity);
        },
        (error: unknown) => {
          logger.warn("[v4-pane] fork to worktree failed", { error });
          toast(formatManagedWorktreeError(intl, error));
        },
      );
    },
    [
      baseWorkspaceServices.managedWorktreeService,
      intl,
      sessionId,
      viewWorktreeCreation,
      workspaceIdentity,
      workspacePath,
    ],
  );

  const handleEdit = useCallback(
    async (
      target: ConversationRowTarget,
      newText: string,
      attachments?: readonly AttachmentRef[],
      workspaceMode: "preserve" | "rewind" = "preserve",
      conversationQuotes?: import("@pixcode/shared").ConversationSelectionText[],
      submission?: ComposerSubmissionConfig | null,
      // Only composer's real user submissions are carried; automatic resends after configuration read failure are not counted in the editing points.
      telemetrySeed?: ConversationPromptTelemetrySeed,
    ) => {
      const current = snapshotRef.current;
      if (!sessionId || current === null) return false;
      if (
        !newText.trim() &&
        (!attachments || attachments.length === 0) &&
        !conversationQuotes?.length
      ) {
        logger.warn("[v4-pane] edit skip: edit content is empty and has no attachments");
        return false;
      }
      const highspeed = await prepareHighspeedSendContext(
        sessionId,
        prepareHighspeedTurnFrom(captureHighspeedPaneOrigin()),
      );
      const latest = snapshotRef.current;
      if (!latest || latest.sessionId !== sessionId) {
        logger.warn("[v4-pane] edit skip: session has been switched after Highspeed prepare");
        return false;
      }
      // Must be taken before dispatch: ACK when the edited turn has been truncated from the row window.
      const rewindTarget = telemetrySeed
        ? resolveConversationRewindTarget(latest.rows.window, target.rowId)
        : null;
      let editCommandId: string | null = null;
      const ack = await dispatchCommand(
        "editUserQuery",
        {
          target,
          newText,
          workspaceMode,
          conversationQuotes,
          // The default attachments of editUserQuery means to retain the canonical original attachments;
          // Only with explicit passthrough [] can the CLI distinguish between "user deleted all" and "caller did not modify the attachment".
          ...(attachments ? { attachments: [...attachments] } : {}),
          // The composer editing state reuses the toolbar sent normally: this rerun uses the model/mode/Plan during editing.
          ...(submission
            ? {
                modelSelection: submission.modelSelection,
                mode: submission.mode,
                planEnabled: submission.planEnabled,
              }
            : {}),
          ...highspeed.override,
        },
        sessionId,
        latest.revision,
        latest.logEpoch,
        // Bug root cause: The editor re-sent without seed, and there is no send_btn / completion / agent_step in this round.
        // localTtft maintains the original caliber and is not included in the editing wheel.
        telemetrySeed && {
          ...telemetrySeed,
          localTtft: undefined,
          extraDetail: { ...telemetrySeed.extraDetail, send_type: "edit" },
        },
        highspeed.acceleratedCard,
        (envelope) => {
          editCommandId = envelope.commandId;
        },
      );
      if (platform && rewindTarget && editCommandId) {
        void reportAppTelemetryEvent(
          platform,
          buildConversationRewindTelemetryEvent({
            action: "edit_resend",
            sessionId,
            commandId: editCommandId,
            target: rewindTarget,
            workspaceMode,
            ack,
          }),
          "SessionPane",
        );
      }
      if (ack.status !== "accepted" && ack.status !== "duplicate") {
        logger.warn(`[v4-pane] edit rejected: ${ack.status} ${ack.reasonCode ?? ""}`);
        return false;
      }
      // Fork ACK only makes decoding compatible with old protocols; new edit never navigates children. blocked is handled by an inline conflict popup.
      return ack;
    },
    [captureHighspeedPaneOrigin, dispatchCommand, platform, prepareHighspeedTurnFrom, sessionId],
  );

  const readComposerDraftConfig = useMemo(
    () => createDraftConfigReader(draftConfigRef),
    [draftConfigRef],
  );
  const dispatchComposerEditCommand = useCallback(
    (
      type: "lockQueueItemEdit" | "releaseQueueItemEdit",
      payload: Record<string, unknown>,
      targetSessionId: string,
    ) => dispatchCommand(type, payload, targetSessionId),
    [dispatchCommand],
  );
  const composerEdit = useComposerEditMode({
    sessionId,
    workspacePath,
    workspaceIdentity,
    workspaceKey,
    remoteSessionId: remoteSessionId ?? undefined,
    snapshot,
    snapshotRef,
    composerDraftStateRef,
    composerTextRef,
    readCurrentDraftConfig: readComposerDraftConfig,
    readAttachment: runtimeReady ? attachmentRead : undefined,
    dispatchCommand: dispatchComposerEditCommand,
    intl,
  });
  const composerEditInvalidReasonRef = useRef(composerEdit.invalidReason);
  composerEditInvalidReasonRef.current = composerEdit.invalidReason;
  const { finishEdit: finishComposerEdit, editorId: composerEditorId } = composerEdit;
  const readQueueItems = useCallback(
    () => (snapshotRef.current?.sessionId === sessionId ? snapshotRef.current.queue.items : null),
    [sessionId],
  );
  const promptApplyEditConfigToQueue = useQueueConfigApplyPrompt({
    sessionId,
    readQueueItems,
    dispatchCommand,
  });

  /**
   * Send route in composer edit mode (docs/ui/composer-edit-mode.md): The send button and Enter remain unchanged.
   * Just resubmit the submission to editUserQuery / editQueueItem. Return blocked to let composer preserve the edits.
   */
  const submitComposerEdit = useCallback(
    async (
      editSession: ComposerEditSession,
      text: string,
      options?: ConversationComposerSendOptions,
    ): Promise<ConversationComposerSendResult> => {
      const workspaceMode = composerEditWorkspaceModeRef.current;
      composerEditWorkspaceModeRef.current = "preserve";
      const current = snapshotRef.current;
      if (!sessionId || current === null) return "blocked";
      const submission =
        options?.submission === undefined ? createSubmissionFromComposer() : options.submission;
      // What composer displays is the complete attachment list: explicitly submit the complete array, [] indicates that the user has deleted all attachments.
      const attachments = options?.attachments ?? [];
      const editKey = composerEditSessionKey(workspaceKey, sessionId);
      if (editSession.target.kind === "userQuery") {
        const result = await handleEdit(
          { rowId: editSession.target.rowId, entityId: editSession.target.entityId },
          text,
          attachments,
          workspaceMode,
          // By default, the reference will cause the CLI to fall back to the reference of the original message; the editing mode displays the complete list and must be submitted explicitly.
          options?.conversationQuotes ?? [],
          submission,
          options?.telemetrySeed,
        );
        if (result === false) {
          toast(intl.formatMessage({ id: "chat.composerEdit.saveFailed" }));
          return "blocked";
        }
        if (
          result.result?.type === "editUserQuery" &&
          result.result.disposition === "blocked" &&
          result.result.preview
        ) {
          // "Conversation + File Reset" encounters a file conflict: remain in the editing state, and the conflict dialog box determines whether to reset only the conversation.
          useComposerEditStore
            .getState()
            .update(editKey, { conflictPreview: result.result.preview });
          return "blocked";
        }
        // The editing state is exited by onSubmissionSettled after composer settlement (attachment adopt).
        focusTimelineToLatest();
        if (submission) promptApplyEditConfigToQueue(submission);
        return "sent";
      }
      const kindMismatch = composerEditQueueKindMismatch(editSession.inputKind, text);
      if (kindMismatch) {
        toast(intl.formatMessage({ id: `chat.composerEdit.kindMismatch.${kindMismatch}` }));
        return "blocked";
      }
      const ack = await dispatchCommand(
        "editQueueItem",
        {
          queueItemId: editSession.target.queueItemId,
          newText: text,
          editorId: composerEditorId,
          attachments: [...attachments],
          // Composer displays the complete reference list: explicitly committed, [] indicates that the user has removed all session references.
          conversationQuotes: options?.conversationQuotes ?? [],
          ...(submission
            ? {
                modelSelection: submission.modelSelection,
                mode: submission.mode,
                planEnabled: submission.planEnabled,
              }
            : {}),
        },
        // Bug root cause: CAS was pressed to carry baseRevision; revision continued to increment during operation, and the commit was staleRevision
        // The editing state cannot exit after rejection (recurs when the goal queue E2E runs concurrently). Concurrency protection is now handled by CLI edit locks.
        sessionId,
      );
      if (ack.status === "accepted" || ack.status === "duplicate") {
        if (submission) promptApplyEditConfigToQueue(submission, editSession.target.queueItemId);
        return "sent";
      }
      logger.warn(`[v4-pane] editQueueItem rejected: ${ack.status} ${ack.reasonCode ?? ""}`);
      // noop / lockLost is driven by the projection to enter the invalid state; other failures prompt retry, and the edited content is retained.
      if (ack.status !== "noop" && ack.reasonCode !== "guard.queueEditLockLost") {
        toast(intl.formatMessage({ id: "chat.composerEdit.saveFailed" }));
      }
      return "blocked";
    },
    [
      composerEditorId,
      createSubmissionFromComposer,
      dispatchCommand,
      focusTimelineToLatest,
      handleEdit,
      intl,
      promptApplyEditConfigToQueue,
      sessionId,
      workspaceKey,
    ],
  );

  const handleSendText = useCallback(
    async (
      text: string,
      options?: ConversationComposerSendOptions,
    ): Promise<ConversationComposerSendResult> => {
      const editSession = sessionId
        ? getComposerEditSession(composerEditSessionKey(workspaceKey, sessionId))
        : undefined;
      if (editSession && composerEditInvalidReasonRef.current === null) {
        return submitComposerEdit(editSession, text, options);
      }
      // Sending in the failed state is an ordinary new message; after settlement, onSubmissionSettled will also exit the editing state and restore the original draft.
      return sendComposerText(text, options);
    },
    [sendComposerText, sessionId, submitComposerEdit, workspaceKey],
  );
  const handleComposerSubmissionSettled = useCallback(
    (scopeId: string) => {
      if (!sessionId) return;
      const editSession = getComposerEditSession(composerEditSessionKey(workspaceKey, sessionId));
      // Only end the editing to which this submission belongs; if you switch to another editing target during submission, the new editing state will be maintained.
      if (editSession?.scopeId !== scopeId) return;
      // Submission successful: The model and mode in the editing state are retained when returning to the original draft (docs/ui/composer-edit-mode.md).
      keepEditConfigOnExit(scopeId);
      finishComposerEdit();
    },
    [finishComposerEdit, keepEditConfigOnExit, sessionId, workspaceKey],
  );
  // The only assignment point of the above ref (see the description of handleSendWorkflowSaveRequest).
  sendTextRef.current = handleSendText;

  const handleComposerEditRewindWorkspace = useCallback(() => {
    composerEditWorkspaceModeRef.current = "rewind";
    setComposerEditSubmitRequest((request) => request + 1);
  }, []);
  const handleComposerEditConflictConversationOnly = useCallback(() => {
    if (sessionId) {
      useComposerEditStore
        .getState()
        .update(composerEditSessionKey(workspaceKey, sessionId), { conflictPreview: undefined });
    }
    composerEditWorkspaceModeRef.current = "preserve";
    setComposerEditSubmitRequest((request) => request + 1);
  }, [sessionId, workspaceKey]);
  const handleComposerEditConflictOpenChange = useCallback(
    (open: boolean) => {
      if (open || !sessionId) return;
      useComposerEditStore
        .getState()
        .update(composerEditSessionKey(workspaceKey, sessionId), { conflictPreview: undefined });
    },
    [sessionId, workspaceKey],
  );

  const dispatchRetryTurn = useCallback(
    async (target: ConversationRowTarget): Promise<CommandAck> => {
      const current = snapshotRef.current;
      if (!sessionId || current === null) {
        throw new Error("retryTurn is missing the current session projection");
      }
      // retryTurn is a CAS command: baseRevision takes the current projection revision.
      return dispatchCommand(
        "retryTurn",
        { target },
        sessionId,
        current.revision,
        current.logEpoch,
      );
    },
    [dispatchCommand, sessionId],
  );

  const handleRetry = useCallback(
    (target: ConversationRowTarget) => {
      void dispatchRetryTurn(target)
        .then((ack) => {
          if (ack.status !== "accepted") {
            logger.warn(`[v4-pane] retry rejected: ${ack.status} ${ack.reasonCode ?? ""}`);
          }
        })
        .catch((error: unknown) => {
          logger.warn("[v4-pane] retry submission failed", {
            error: error instanceof Error ? error.message : String(error),
          });
        });
    },
    [dispatchRetryTurn],
  );

  const handleAssistantFeedback = useCallback(
    async (
      target: ConversationRowTarget,
      feedback: "like" | "dislike" | null,
    ): Promise<boolean> => {
      const current = snapshotRef.current;
      if (!sessionId || current === null) return false;
      const ack = await dispatchCommand(
        "setAssistantFeedback",
        { target, feedback },
        sessionId,
        current.revision,
        current.logEpoch,
      );
      const accepted = ack.status === "accepted" || ack.status === "duplicate";
      if (!accepted) {
        logger.warn(`[v4-pane] assistant feedback rejected: ${ack.status} ${ack.reasonCode ?? ""}`);
      }
      return accepted;
    },
    [dispatchCommand, sessionId],
  );

  const handleDeleteQueueItem = useCallback(
    (queueItemId: string) => {
      const current = snapshotRef.current;
      if (!sessionId || current === null) return;
      const sourceCommandId = current.queue.items.find(
        (item) => item.queueItemId === queueItemId,
      )?.sourceCommandId;
      void dispatchCommand("deleteQueueItem", { queueItemId }, sessionId, current.revision).then(
        (ack) => {
          if (ack.status !== "accepted" && ack.status !== "noop") {
            logger.warn(
              `[v4-pane] deleteQueueItem rejected: ${ack.status} ${ack.reasonCode ?? ""}`,
            );
            return;
          }
          if (sourceCommandId) pendingCommandRegistry.settle(sessionId, sourceCommandId);
        },
      );
    },
    [dispatchCommand, sessionId],
  );

  const handleSendQueuedNow = useCallback(
    (queueItemId: string) => {
      const current = snapshotRef.current;
      if (!sessionId || current === null) return;
      // When the user explicitly clicks "Send Now", the visual intent is equivalent to clicking "Scroll to bottom"; the command's
      // The reserve/stop/promote lifecycle is still arbitrated by the CLI, and rolling state is not mixed into the protocol.
      focusTimelineToLatest();
      const highspeedOrigin = captureHighspeedPaneOrigin();
      void (async () => {
        const queueItem = current.queue.items.find((item) => item.queueItemId === queueItemId);
        let highspeedOverride: HighspeedSendContext["override"] = {};
        if (queueItem?.highspeed && queueItem.highspeed.expiresAt > Date.now()) {
          const refreshed = await prepareHighspeedSendContext(
            sessionId,
            prepareHighspeedTurnFrom(highspeedOrigin),
            queueItem.modelSelection,
          );
          // Bug reason: CLI staging runtime may be missing across asynchronous boundaries; supplement the same card during manual upgrade
          // New runtime. If the service returns a different card, the original queue intention must not be secretly bound to another card.
          if (refreshed.acceleratedCard?.cardId === queueItem.highspeed.cardId) {
            highspeedOverride = refreshed.override;
          }
        }
        const latest = snapshotRef.current;
        const latestQueueItem = latest?.queue.items.find(
          (item) => item.queueItemId === queueItemId,
        );
        if (!latest || latest.sessionId !== sessionId || !latestQueueItem) {
          logger.warn(
            "[v4-pane] sendQueuedNow skipped: Queue status has changed after Highspeed prepare",
            {
              queueItemId,
            },
          );
          return null;
        }
        return dispatchCommand(
          "sendQueuedNow",
          { queueItemId, ...highspeedOverride },
          sessionId,
          latest.revision,
        );
      })().then((ack) => {
        if (!ack) return;
        if (ack.status !== "accepted" && ack.status !== "noop") {
          logger.warn(`[v4-pane] sendQueuedNow rejected: ${ack.status} ${ack.reasonCode ?? ""}`);
        }
      });
    },
    [
      captureHighspeedPaneOrigin,
      dispatchCommand,
      focusTimelineToLatest,
      prepareHighspeedTurnFrom,
      sessionId,
    ],
  );

  const handleReorderQueueItem = useCallback(
    (queueItemId: string, beforeQueueItemId: string | null) => {
      const current = snapshotRef.current;
      if (!sessionId || current === null) return;
      void dispatchCommand(
        "reorderQueueItem",
        { queueItemId, beforeQueueItemId },
        sessionId,
        current.revision,
      ).then((ack) => {
        if (ack.status !== "accepted" && ack.status !== "noop") {
          logger.warn(`[v4-pane] reorderQueueItem rejected: ${ack.status} ${ack.reasonCode ?? ""}`);
        }
      });
    },
    [dispatchCommand, sessionId],
  );

  const handleResumeQueue = useCallback(async () => {
    const current = snapshotRef.current;
    if (!sessionId || !current || current.queue.autoDrain || current.queue.items.length === 0) {
      return;
    }
    const ack = await dispatchCommand(
      "setAutoDrain",
      { autoDrain: true },
      sessionId,
      current.revision,
    );
    if (ack.status !== "accepted" && ack.status !== "noop") {
      logger.warn(`[v4-pane] Resume pause queue rejected: ${ack.status} ${ack.reasonCode ?? ""}`);
    }
  }, [dispatchCommand, sessionId]);

  // Configure stale retries of CAS commands. Model→Thinking Depth→Mode When operating continuously, the value of the previous command
  // The revision bump may not have been reflowed to the local projection, and using the local revision directly will be judged as stale by CAS.
  // stale ack takes revisionAtDecision (CLI current revision), which can be used to converge on retries (bounded 3 times).
  // m5: target = effective session (bound session or draft warm-up session); projection must match target
  // Same source (snapshot.sessionId verification) to prevent the wrong revision from being used during warm-up switching.
  const dispatchConfigCas = useCallback(
    async (
      type: CommandType,
      payload: Record<string, unknown>,
      options?: { initialBaseRevision?: number; targetSessionId?: string },
    ): Promise<CommandAck | null> => {
      const targetSessionId =
        options?.targetSessionId ?? sessionId ?? prewarmBindingRef.current?.sessionId ?? null;
      const current = snapshotRef.current;
      if (!targetSessionId) {
        recordV4CommandAck({
          type: `ui:${type}`,
          status: "skipped",
          reasonCode: "no-session",
          at: Date.now(),
        });
        return null;
      }
      // When the draft warm-up session has been created and the snapshot has not yet been projected, the old logic is skipped directly.
      // Configure CAS; the first build then inherits the runtime's build defaults. CAS natively supports stale revision
      // The packet is returned and retried, so even if there is no snapshot, starting from 0 can also determine convergence, and "not projected" cannot be regarded as success.
      let baseRevision =
        options?.initialBaseRevision ??
        (current?.sessionId === targetSessionId ? current.revision : 0);
      let lastAck: CommandAck | null = null;
      try {
        for (let attempt = 0; attempt < 3; attempt++) {
          const ack = await dispatchCommand(type, payload, targetSessionId, baseRevision);
          lastAck = ack;
          if (ack.status === "stale") {
            baseRevision = ack.revisionAtDecision;
            continue;
          }
          if (ack.status !== "accepted" && ack.status !== "noop") {
            logger.warn(`[v4-pane] ${type} rejected: ${ack.status} ${ack.reasonCode ?? ""}`);
          }
          return ack;
        }
        logger.warn(`[v4-pane] ${type} continuous stale, give up and try again`);
        return lastAck;
      } catch (error) {
        if (isProviderNotReadyError(error)) {
          // After the provider readiness race condition is swallowed as null by the configured CAS, the first release will be rewritten as
          // missing-ack, the draft page cannot be restored to the model configuration boot. Deterministically activated access control must be thrown up as is.
          throw error;
        }
        // The production renderer log is closed, and exceptions are also put into the ack debugging buffer to avoid silent loss.
        recordV4CommandAck({
          type: `ui:${type}`,
          status: "dispatch-error",
          reasonCode: String(error),
          at: Date.now(),
        });
        logger.warn(`[v4-pane] ${type} failed: ${String(error)}`);
        return null;
      }
    },
    [dispatchCommand, sessionId],
  );
  const ensureDraftPrewarmConfigBeforeSend = useCallback(
    async (targetSessionId: string) => {
      // followupMode is still the Session behavior setting; the model and mode belong to this Submission, and will be sent with sendText
      // Atomic commit, shared Session cannot be rewritten through CAS before sending.
      const desiredConfig = buildDraftCreateConfigPayload(
        draftConfigRef.current,
        appFollowupMode,
      ).config;
      if (!desiredConfig) return;
      const projectedConfig =
        snapshotRef.current?.sessionId === targetSessionId ? snapshotRef.current.config : null;

      const requireAcceptedConfigAck = (type: CommandType, ack: CommandAck | null) => {
        if (
          ack &&
          (ack.status === "accepted" || ack.status === "noop" || ack.status === "duplicate")
        ) {
          return;
        }
        throw new Error(
          `${type} has not converged before the first release: ${ack?.status ?? "missing-ack"} ${ack?.reasonCode ?? ""}`,
        );
      };

      if (
        desiredConfig.followupMode &&
        desiredConfig.followupMode !== projectedConfig?.followupMode
      ) {
        const ack = await dispatchConfigCas(
          "setFollowupMode",
          { mode: desiredConfig.followupMode },
          { targetSessionId },
        );
        requireAcceptedConfigAck("setFollowupMode", ack);
      }
    },
    [appFollowupMode, dispatchConfigCas, draftConfigRef],
  );
  ensureDraftPrewarmConfigBeforeSendRef.current = ensureDraftPrewarmConfigBeforeSend;

  const followupModeSyncKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const targetSessionId = sessionId ?? prewarmSessionId;
    if (!targetSessionId || !appFollowupMode || snapshotRevision === null) return;
    if (snapshotSessionId !== targetSessionId) return;
    if (snapshotFollowupMode === appFollowupMode) {
      followupModeSyncKeyRef.current = `${targetSessionId}:${appFollowupMode}:synced`;
      return;
    }
    const syncKey = `${targetSessionId}:${appFollowupMode}:${snapshotRevision}`;
    if (followupModeSyncKeyRef.current === syncKey) return;
    followupModeSyncKeyRef.current = syncKey;
    // The user fact source for interactive behavior is the app settings page; v4 projection followupMode is just
    // CLI/runtime synchronization results. Here, the setting changes are reissued into the existing setFollowupMode command.
    // Avoid composer exposing a synonymous "append mode" entry to cause upstream and downstream bifurcation.
    void configCommandBarrier.enqueue(() =>
      dispatchConfigCas("setFollowupMode", { mode: appFollowupMode }),
    );
  }, [
    appFollowupMode,
    configCommandBarrier,
    dispatchConfigCas,
    prewarmSessionId,
    sessionId,
    snapshotFollowupMode,
    snapshotRevision,
    snapshotSessionId,
  ]);

  const modelSelectionFlightsRef = useRef(new Map<string, symbol>());
  const [, refreshModelSelectionPending] = useState(0);
  const modelSelectionOwnerKey = JSON.stringify([workspaceKey, sessionId]);
  const modelSelectionPending = modelSelectionFlightsRef.current.has(modelSelectionOwnerKey);
  const modelSelectionOwnerRef = useRef({
    key: modelSelectionOwnerKey,
    confirm: handleDraftSelectModel,
  });
  modelSelectionOwnerRef.current = { key: modelSelectionOwnerKey, confirm: handleDraftSelectModel };
  const handleSelectModel = useCallback(
    async (
      modelProvider: string,
      model: string,
      sourceModel: ModelSelectionSource | null,
      reasoningLevel?: string,
    ) => {
      const resolvedProvider =
        modelProvider || draftConfigRef.current.provider || sourceModel?.provider || "";
      // Bug reason: Highspeed's model lock is intercepted together with the model adjustment, resulting in no commands for control operations.
      // Only the explicit gear update of the current model is allowed, the configuration ACK access control is still reused, and the Provider/Model switch is not released.
      if (
        activeHighspeedCard &&
        (!reasoningLevel ||
          resolvedProvider !== draftConfigRef.current.provider ||
          model !== draftConfigRef.current.model)
      ) {
        toast(intl.formatMessage({ id: "chat.highspeed.modelLocked" }));
        return;
      }
      if (!sessionId) {
        handleDraftSelectModel(resolvedProvider, model, reasoningLevel);
        return;
      }
      if (modelSelectionFlightsRef.current.has(modelSelectionOwnerKey)) return;
      const targetSessionId = sessionId;
      const selection = reasoningLevel
        ? { providerId: resolvedProvider, modelId: model, options: { reasoningLevel } }
        : modelSelectionDisplayView
          ? completeNewModelSelection(modelSelectionDisplayView, {
              providerId: resolvedProvider,
              modelId: model,
            })
          : undefined;
      if (!selection?.options?.reasoningLevel) {
        toast(intl.formatMessage({ id: "chat.toolbar.connection.switchFailed" }));
        return;
      }
      // Bug reason: Panel sharing pending will block B; according to session and request ownership, return A and still retain access control.
      const flight = Symbol();
      modelSelectionFlightsRef.current.set(modelSelectionOwnerKey, flight);
      refreshModelSelectionPending((value) => value + 1);
      try {
        // Cause of the bug: Only the Composer draft is modified, Feishu still reads the old Session. Configuration commands are common to sending
        // Sequence barrier; the draft is confirmed only after success, and UI display changes cannot be regarded as the session has taken effect.
        const ack = await configCommandBarrier.enqueue(() =>
          dispatchConfigCas(
            "switchModelConfig",
            {
              provider: selection.providerId,
              model: selection.modelId,
              thought: selection.options!.reasoningLevel,
            },
            { targetSessionId },
          ),
        );
        if (ack?.status !== "accepted" && ack?.status !== "noop" && ack?.status !== "duplicate")
          throw new Error(`switchModelConfig: ${ack?.status ?? "missing-ack"}`);
        logger.debug("[v4-pane] Session model configuration receipt", {
          targetSessionId,
          status: ack.status,
          currentOwner: modelSelectionOwnerRef.current.key === modelSelectionOwnerKey,
          thought: selection.options.reasoningLevel,
        });
        if (modelSelectionOwnerRef.current.key !== modelSelectionOwnerKey) return;
        // Use the current draft entry after returning to the original session; the page scope bound by the old closure has expired.
        modelSelectionOwnerRef.current.confirm(
          selection.providerId,
          selection.modelId,
          selection.options.reasoningLevel,
        );
        showModelChangeNotice(sourceModel, {
          provider: selection.providerId,
          model: selection.modelId,
        });
      } catch (error) {
        logger.warn("[v4-pane] Session model switching failed, old selection retained", {
          targetSessionId,
          error: String(error),
        });
        if (modelSelectionOwnerRef.current.key === modelSelectionOwnerKey)
          toast(intl.formatMessage({ id: "chat.toolbar.connection.switchFailed" }));
      } finally {
        // The old receipt can only release its own request and cannot release the pending request of another session.
        if (modelSelectionFlightsRef.current.get(modelSelectionOwnerKey) === flight) {
          modelSelectionFlightsRef.current.delete(modelSelectionOwnerKey);
          refreshModelSelectionPending((value) => value + 1);
        }
      }
    },
    [
      activeHighspeedCard,
      configCommandBarrier,
      dispatchConfigCas,
      draftConfigRef,
      handleDraftSelectModel,
      intl,
      modelSelectionDisplayView,
      modelSelectionOwnerKey,
      sessionId,
      showModelChangeNotice,
    ],
  );

  const handleSelectThought = useCallback(
    async (thought: string, modelContext: { provider: string; model: string }) => {
      if (!sessionId) {
        handleDraftSelectThought(thought);
        return;
      }
      // Reason: Simply changing the draft will cause Feishu to continue reading the old session files. Reuse the complete model selection command,
      // The draft is acknowledged on a successful ACK; the command does not override the run wheel or the freeze selection of the admitted queue.
      await handleSelectModel(modelContext.provider, modelContext.model, modelContext, thought);
    },
    [handleDraftSelectThought, handleSelectModel, sessionId],
  );

  const handleRecoverCustomModelSelection = useCallback(
    async (value: string, sourceModel: ModelSelectionSource | null) => {
      const decoded = decodeCustomModelValue(value);
      if (!decoded?.providerId) {
        return;
      }
      const displayProvider = provider ?? PIXCODE_AGENT_PROVIDER;
      let modelValue = value;
      if (!decoded.modelName) {
        const fallbackModel =
          modelSelectionView?.providers.find(
            (candidate) => candidate.providerId === decoded.providerId,
          )?.models[0]?.modelId ?? (modelSelectionView ? null : undefined);
        if (!fallbackModel) {
          logger.warn(
            "[v4-pane] custom provider recovery skipped: provider has no available model",
            {
              customProviderId: decoded.providerId,
              workspacePath,
            },
          );
          return;
        }
        modelValue = encodeCustomModelValue(decoded.providerId, fallbackModel);
      }
      const modelSelection = parseModelPickerValue(modelValue);
      // Bug reason: configOptions error of custom provider selection bypasses ordinary onSelectModel;
      // Bound tasks still reuse the same prompt entrance, and the draft state is uniformly silenced by the entrance.
      showModelChangeNotice(sourceModel, {
        provider: modelSelection.providerId,
        model: modelSelection.modelId,
      });
      const store = usePixCodeSessionStore.getState();
      store.setModelSelectionResolution(
        workspacePath,
        {
          selectedSupplierKey: buildCustomSupplierKey(decoded.providerId),
          isGhostSupplier: false,
          supplierMismatchReason: null,
        },
        workspaceIdentity,
      );
      store.setConfigOptionsStatus(workspacePath, "loading", workspaceIdentity);
      logger.info("[v4-pane] configOptions error custom provider recovery start", {
        modelId: modelSelection.modelId,
        providerId: modelSelection.providerId,
        workspaceIdentity: workspaceIdentity ?? null,
        workspacePath,
      });

      try {
        await pixcodeTaskService.restartWorkspaceProcess({
          workspacePath,
          workspaceIdentity,
          provider: displayProvider,
          bumpRuntimeEpoch: true,
        });

        const prepareResult = await prepareWorkspaceWithPixCodeSessionService({
          workspacePath,
          workspaceIdentity,
          provider: displayProvider,
          pixcodeSessionService,
        });
        handleDraftSelectModel(modelSelection.providerId, modelSelection.modelId);
        store.setConfigOptions(workspacePath, prepareResult.configOptions ?? [], workspaceIdentity);
        store.setConfigOptionsStatus(workspacePath, "ready", workspaceIdentity);
        store.setSlashCommands(workspacePath, prepareResult.slashCommands ?? [], workspaceIdentity);
        logger.info("[v4-pane] configOptions error custom provider recovery done", {
          configOptionsCount: prepareResult.configOptions?.length ?? 0,
          modelId: modelSelection.modelId,
          providerId: modelSelection.providerId,
          workspacePath,
        });
      } catch (error) {
        store.setConfigOptionsStatus(workspacePath, "error", workspaceIdentity);
        logger.warn("[v4-pane] configOptions error custom provider recovery failed", {
          error: error instanceof Error ? error.message : String(error),
          modelId: modelSelection.modelId,
          providerId: modelSelection.providerId,
          workspacePath,
        });
        throw error;
      }
    },
    [
      provider,
      handleDraftSelectModel,
      sessionId,
      showModelChangeNotice,
      workspaceIdentity,
      workspacePath,
      pixcodeSessionService,
      pixcodeTaskService,
    ],
  );

  // The pattern belongs to the next submission as does the model; only Composer is updated when selected.
  const handleSwitchMode = useCallback(
    (mode: string) => {
      handleDraftSwitchMode(mode);
    },
    [handleDraftSwitchMode],
  );

  // The compression entry of the context usage panel (command text = "/compact", reuse slash parsing path).
  const handleSendCompressionCommand = useCallback(
    (command: string) => {
      if (!sessionId) return;
      const parsed = parseV4VisibleSlashCommand(command);
      if (!parsed) return;
      const submission = createSubmissionFromComposer();
      if (!submission) return;
      void dispatchSlashCommand(
        parsed,
        sessionId,
        snapshotRef.current?.revision,
        undefined,
        undefined,
        submission,
      );
    },
    [createSubmissionFromComposer, dispatchSlashCommand, sessionId],
  );

  // To troubleshoot accidental stops, you need to distinguish between buttons and Esc; ordinary info is disabled in production, and the life cycle log must be logged.
  const handleStop = useCallback(
    (source: "button" | "escape") => {
      const current = snapshotRef.current;
      if (!sessionId || !current?.control.canStop) {
        logger.lifecycle.info("[v4-pane] stop command is skipped (no stop execution)", {
          source,
          sessionId: sessionId ?? "",
        });
        return;
      }
      const foregroundExecutionId = current.control.activeWorks.find(
        (work) => work.foregroundExecutionId,
      )?.foregroundExecutionId;
      logger.lifecycle.info("[v4-pane] stop command is issued", {
        source,
        sessionId,
        foregroundExecutionId: foregroundExecutionId ?? "",
      });
      void dispatchCommand(
        "stop",
        foregroundExecutionId ? { expectedForegroundExecutionId: foregroundExecutionId } : {},
        sessionId,
      ).catch((error) => {
        logger.lifecycle.warn(`[v4-pane] stop failed: ${String(error)}`);
      });
    },
    [dispatchCommand, sessionId],
  );

  const handlePauseGoal = useCallback(() => {
    const current = snapshotRef.current;
    if (!sessionId || !current?.availability.pauseGoal.allowed) return;
    void dispatchCommand("pauseGoal", {}, sessionId, current.revision).then((ack) => {
      if (ack.status !== "accepted" && ack.status !== "noop") {
        logger.warn(`[v4-pane] pauseGoal rejected: ${ack.status} ${ack.reasonCode ?? ""}`);
      }
    });
  }, [dispatchCommand, sessionId]);

  const handleResumeGoal = useCallback(() => {
    const current = snapshotRef.current;
    if (!sessionId || !current?.availability.resumeGoal.allowed) return;
    void dispatchCommand("resumeGoal", {}, sessionId, current.revision).then((ack) => {
      if (ack.status !== "accepted" && ack.status !== "noop") {
        logger.warn(`[v4-pane] resumeGoal rejected: ${ack.status} ${ack.reasonCode ?? ""}`);
      }
    });
  }, [dispatchCommand, sessionId]);

  // The main and auxiliary dialogues can be focused at the same time (the visible state of their respective layouts), and cannot compete for the window Esc accordingly.
  // When the panel is open, it is isolated by DOM ownership; when it is closed, the Shell authorizes the main area to receive the Esc outside the dialog to avoid being unable to stop after the focus leaves the input box.
  // Keep the window bubbling phase and let mention/slash's preventDefault and dialog take priority.
  // The voice input shortcut keys follow the same ownership determination: within the area, they belong to the event target, and outside the area, they only belong to the focus main area (isKeyboardEventForPane).
  const ownsComposerKeyboardShortcut = useCallback(
    (event: KeyboardEvent) =>
      isKeyboardEventForPane(event, paneRef.current, focused && allowEscapeStopOutsidePane),
    [allowEscapeStopOutsidePane, focused],
  );
  useEffect(() => {
    if (!focused || readOnly) return;
    if (!sessionId || !snapshot?.control.canStop) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (!paneRef.current) return;
      if (!allowEscapeStopOutsidePane && !event.composedPath().includes(paneRef.current)) return;
      if (shouldIgnoreEscapeForStopGeneration(event)) return;
      event.preventDefault();
      handleStop("escape");
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    allowEscapeStopOutsidePane,
    focused,
    handleStop,
    readOnly,
    sessionId,
    snapshot?.control.canStop,
  ]);

  // handleStop takes source parameters (button / escape two call points), but ConversationComposer is memo:
  // Directly write onStop={() => handleStop("button")} and change the reference every time you render, memo is in vain, and composer
  // It happens to be a component that may be re-rendered every time it is input. The reference to the button version is fixed here, and the dual-entry design of handleStop is unchanged.
  const handleStopFromButton = useCallback(() => handleStop("button"), [handleStop]);

  const handleRetrySubscribe = useCallback(() => {
    if (state.lifecycle?.state !== "faulted") {
      void lease?.store.retry();
      return;
    }
    // faulted cannot be recovered by repeated single-task close; expansion to the workspace must be explicitly selected by the user.
    void (async () => {
      if (
        !(await confirmLifecycleRecovery({
          title: intl.formatMessage({ id: "taskList.recoverWorkspace" }),
          description: intl.formatMessage({ id: "taskList.recoverWorkspaceDescription" }),
          confirmLabel: intl.formatMessage({ id: "taskList.recoverWorkspace" }),
        }))
      )
        return;
      try {
        await pixcodeTaskService.restartWorkspaceProcess({
          workspacePath,
          workspaceIdentity,
          provider: provider ?? PIXCODE_AGENT_PROVIDER,
          bumpRuntimeEpoch: true,
        });
        await lease?.store.retry();
      } catch (error) {
        logger.warn("[session-lifecycle] Workspace recovery failed", { workspacePath, error });
        toast(intl.formatMessage({ id: "taskList.restartFailed" }));
      }
    })();
  }, [
    lease,
    state.lifecycle?.state,
    confirmLifecycleRecovery,
    intl,
    pixcodeTaskService,
    workspacePath,
    workspaceIdentity,
    provider,
  ]);

  // loadOlder fires (automatic prefetching near top). Anti-reentrancy for single flight inside the store.
  const handleLoadOlder = useCallback(() => {
    return lease?.store.loadOlder();
  }, [lease]);

  const handleLoadAllOlder = useCallback(() => {
    return lease
      ? lease.store.loadAllOlder()
      : Promise.resolve({
          status: "stale" as const,
          logEpoch: snapshot?.logEpoch ?? "unknown",
        });
  }, [lease, snapshot?.logEpoch]);

  useEffect(() => {
    if (!shareActive || !sessionId || !hasOlderRows(snapshot)) return;
    const key = `${sessionId}:${snapshot?.logEpoch ?? "unknown"}`;
    if (shareHydratedSessionRef.current === key) return;
    shareHydratedSessionRef.current = key;
    void handleLoadAllOlder().catch((error) => {
      shareHydratedSessionRef.current = null;
      logger.warn("[conversation-share] Failed to complete the share directory", { error });
    });
  }, [handleLoadAllOlder, sessionId, shareActive, snapshot]);

  useEffect(() => {
    if (
      !sessionId ||
      !lease?.store ||
      !shouldAutoLoadIncompleteLeadingTurn(snapshot, state.loadingOlder)
    ) {
      return;
    }
    const firstRowId = snapshot?.rows.window[0]?.rowId;
    if (firstRowId === undefined) return;
    const cursorKey = `${sessionId}:${state.subscriptionId ?? "connecting"}:${firstRowId}`;
    if (autoLoadIncompleteTurnCursorRef.current === cursorKey) return;
    autoLoadIncompleteTurnCursorRef.current = cursorKey;

    // snapshotTailWindowRows is truncated by row, maybe a long turn header/user
    // Stay outside the window. The old UI only loadsOlder when the scroll event reaches the top edge; the content is less than one screen or scrollTop
    // When it is already 0, no more events will be generated, so only the assistant will be rendered, and it must be scrolled down and then up. First turn detected
    // Missing headers are immediately filled window by window; cursor deduplication avoids empty range or effect spin when failure occurs.
    logger.debug(
      "[v4-pane] The first turn of the cold snapshot is incomplete, and automatic replenishment is performed earlier.",
      {
        firstRowId,
        sessionId,
        turnId: snapshot?.rows.window[0]?.turnId,
      },
    );
    void lease.store.loadOlder();
  }, [lease, sessionId, snapshot, state.loadingOlder, state.subscriptionId]);

  // subscribe ACK will first set the store to live, and the initial snapshot will arrive later; only view
  // status will enable the editor in advance in a non-projected window. A formal session must wait for the first snapshot before it can be entered.
  const connecting =
    sessionId !== null &&
    (snapshot === null || (state.status === "connecting" && !snapshot.runtimeInitialization));
  const errored = sessionId !== null && state.status === "error";
  // When the runtime is not online (reconnecting after a crash or reconnecting fails), the running items in the old snapshot have no executors: the capsule timing stops at
  // Before disconnection, the stop entrance is hidden; the CLI projection after reconnection gives the real final state.
  const runtimeOffline = sessionId !== null && snapshot !== null && state.status !== "live";
  const runtimeExitNotice = useAgentRuntimeExitNotice({ workspacePath, workspaceIdentity });
  const runtimeExitBanner = runtimeExitNotice.exit ? (
    <AgentRuntimeExitBanner exit={runtimeExitNotice.exit} onDismiss={runtimeExitNotice.dismiss} />
  ) : null;
  useSessionSubscriptionErrorTelemetry({
    supervisor: conversationTelemetry,
    sessionId,
    lastError: state.lastError,
    visible: errored && telemetryVisible && conversationTelemetryForegroundEnabled,
  });
  // retry's product rulings are row-level authority projections. Only command capabilities are provided here, whether the entrance is displayed
  // Read row.actions.canRetry completely and prohibit using pane phase to form a second set of guard.
  const retryActionsEnabled = runtimeReady && !readOnly && !selectionSideChat && Boolean(sessionId);
  // fork availability is determined by row-level row.actions.canFork (projected by CLI stable resolver) and session lock
  // availability.fork(compact) common decision; pane only provides command callback when the lock is closed.
  const forkActionsEnabled =
    runtimeReady &&
    !readOnly &&
    !selectionSideChat &&
    Boolean(sessionId) &&
    snapshot?.availability.fork.allowed !== false;
  const forkToWorktreeSupport = useWorktreeSupport(
    workspacePath,
    workspaceIdentity,
    forkActionsEnabled && !compactForRemoteControl,
  );
  // The auxiliary dialogue reuses the comment ability of the main dialogue: comments are written to this pane (sub-session)'s own composer, and the auxiliary dialogue is no longer excluded.
  const selectionCommentSupported = useSelectionCommentSupport(
    workspacePath,
    workspaceIdentity,
    Boolean(sessionId) && !readOnly && !isMobileTextInputViewport,
  );
  // value maintains a stable reference to avoid invalidating the memo of all row components every time it is rendered.
  const forkDestinationValue = useMemo(
    () => ({
      forkToWorktree: forkToWorktreeSupport.visible ? handleForkToWorktree : null,
      available: forkToWorktreeSupport.available,
      inWorktree: Boolean(sessionWorktreeRoot),
    }),
    [
      forkToWorktreeSupport.available,
      forkToWorktreeSupport.visible,
      handleForkToWorktree,
      sessionWorktreeRoot,
    ],
  );
  // editUserQuery has been defended by the command layer against latest real user query, and is running
  // When submitting, stop barrier first and then rewind/rerun; the UI should no longer use completed gate to hide the entrance for the entire round.
  const editActionsEnabled = runtimeReady && !readOnly && !selectionSideChat && Boolean(sessionId);
  const isDraft = sessionId === null;
  // Rolling recovery must use a lease projection that matches sessionId. Switch session render with
  // The passive effect is not at the same time. If the rows of the old lease are handed over to the timeline in advance, the new memory will be based on the old
  // The content is highly clamped, and the temporary landing point cannot be distinguished when subsequent target rows arrive.
  const timelineSnapshot =
    !isDraft && (lease === null || sessionLeaseReady) && snapshot?.sessionId === sessionId
      ? snapshot
      : null;
  const timelineRows = timelineSnapshot
    ? (state.editPresentation?.rows ?? timelineSnapshot.rows)
    : null;
  // worktree creates views that overlay this session until content appears in the timeline or a subscription error occurs (docs/git/worktree.md §3.3).
  const finishWorktreeHandoff = usePixCodeSessionStore((store) => store.finishWorktreeHandoff);
  const timelineHasRows = (timelineRows?.totalCount ?? 0) > 0;
  useEffect(() => {
    if (sessionId && (timelineHasRows || errored))
      finishWorktreeHandoff(workspacePath, sessionId, workspaceIdentity);
  }, [
    errored,
    finishWorktreeHandoff,
    sessionId,
    timelineHasRows,
    workspaceIdentity,
    workspacePath,
  ]);
  const shareHandoverContext =
    snapshot?.sharedContextImport && "contextId" in snapshot.sharedContextImport
      ? snapshot.sharedContextImport
      : null;
  // Imported Shared Conversations: Read the public rows of the disk for the read-only block at the top of the session.
  // The shared page may be expired or not online, so only the local copy can be read and the source will not be returned.
  const [importedShare, setImportedShare] = useState<ImportedConversationShare | null>(null);
  const importedShareContextId =
    shareHandoverContext && shareHandoverContext.status !== "discarded"
      ? shareHandoverContext.contextId
      : null;
  useEffect(() => {
    if (!importedShareContextId || compactForRemoteControl) {
      setImportedShare(null);
      return;
    }
    let disposed = false;
    void conversationShareService
      .getImportedConversation({
        workspacePath,
        contextId: importedShareContextId,
      })
      .then((imported) => {
        if (disposed) return;
        setImportedShare(imported);
      })
      .catch((error: unknown) => {
        if (disposed) return;
        // Read-only blocks are enhanced, they will not be rendered if they cannot be read, and the session will not be interrupted.
        logger.warn("[conversation-share] Failed to read imported sharing conversation", { error });
        setImportedShare(null);
      });
    return () => {
      disposed = true;
    };
  }, [compactForRemoteControl, conversationShareService, importedShareContextId, workspacePath]);
  // When normalizeConversationShareMarkdown cannot find a matching name in artifactNames, it will
  // File references are replaced with empty strings (deleted directly). Without this mapping, file references in read-only blocks will disappear silently.
  const importedShareArtifactNames = useMemo(
    () =>
      new Map(
        (importedShare?.artifacts ?? []).map((artifact) => [
          artifact.artifactId,
          artifact.displayName,
        ]),
      ),
    [importedShare],
  );
  const importedShareArtifactWorkspaceRelativePaths = useMemo(() => {
    const entries: Array<[string, string]> = [];
    for (const artifact of importedShare?.artifacts ?? []) {
      if (artifact.workspaceRelativePath) {
        entries.push([artifact.artifactId, artifact.workspaceRelativePath]);
      }
    }
    return new Map(entries);
  }, [importedShare]);
  useLayoutEffect(() => {
    if (
      compactForRemoteControl ||
      !timelineBottomRequest ||
      timelineBottomRequest.taskId !== sessionId ||
      !importedShare ||
      importedShare.contextId !== importedShareContextId
    ) {
      return;
    }
    // Shared blocks are mounted asynchronously; requests are held until the target task and the local copy are ready, and then consumed after the layout is stable.
    const scrollToBottom = () => {
      const action = timelineScrollToBottomRef.current;
      if (!action) return false;
      action();
      return true;
    };
    let secondFrame: number | null = null;
    const firstFrame = window.requestAnimationFrame(() => {
      scrollToBottom();
      secondFrame = window.requestAnimationFrame(() => {
        if (!scrollToBottom()) return;
        usePixCodeSessionStore
          .getState()
          .clearTimelineBottomRequest(
            workspacePath,
            timelineBottomRequest.requestId,
            workspaceIdentity,
          );
      });
    });
    return () => {
      window.cancelAnimationFrame(firstFrame);
      if (secondFrame !== null) window.cancelAnimationFrame(secondFrame);
    };
  }, [
    compactForRemoteControl,
    importedShare,
    importedShareContextId,
    sessionId,
    timelineBottomRequest,
    workspaceIdentity,
    workspacePath,
  ]);
  const handleOpenImportedShareUrl = useCallback(() => {
    if (!shareHandoverContext || !onOpenBrowserUrl) return;
    // What is persisted is the standard /cn/share/ path; it is localized according to the interface language when displayed/opened.
    onOpenBrowserUrl(localizeConversationShareUrl(shareHandoverContext.shareUrl, locale));
  }, [locale, onOpenBrowserUrl, shareHandoverContext]);
  const initialDraftConfigForDiagnostics = isDraft ? resolveInitialDraftConfig() : undefined;
  const telemetryDraftConfig = draftConfig;
  // CLI V4 projection is the only authority on running/count/manifest; renderer is no longer in spawn
  // After the event, another query is sent to splice the second status to avoid losing updates during the concurrent child's in-flight refresh.
  const subagents = snapshot?.subagents ?? EMPTY_SUBAGENT_PROJECTION;
  useEffect(() => {
    const next = new Map(
      [...pendingSubagentStopsRef.current].filter(([, pending]) => {
        if (pending.sessionId !== sessionId) return false;
        if (subagents.revision <= pending.revision) return true;
        const row = subagents.running.find(
          (candidate) => candidate.childSessionId === pending.childSessionId,
        );
        return row && (!row.stopControl || row.stopControl.executionId === pending.executionId);
      }),
    );
    if (next.size === pendingSubagentStopsRef.current.size) return;
    pendingSubagentStopsRef.current = next;
    setPendingSubagentStops(next);
  }, [sessionId, subagents.running]);
  const panelPendingSubagentStops = useMemo(
    () =>
      new Set(
        subagents.running.flatMap((row) => {
          const control = row.stopControl;
          return control &&
            sessionId &&
            pendingSubagentStops.has(
              JSON.stringify([sessionId, row.childSessionId, control.taskId, control.executionId]),
            )
            ? [JSON.stringify([control.taskId, control.executionId])]
            : [];
        }),
      ),
    [pendingSubagentStops, sessionId, subagents.running],
  );
  useEffect(() => {
    if (!sessionId || subagents.revision === 0 || !onSyncSubagentSessionTabs) return;
    onSyncSubagentSessionTabs({
      rootSessionId: rootSessionId ?? sessionId,
      parentSessionId: sessionId,
      validChildSessionIds: subagents.childSessionIds,
    });
  }, [
    onSyncSubagentSessionTabs,
    rootSessionId,
    sessionId,
    subagents.childSessionIds,
    subagents.revision,
  ]);
  useEffect(() => {
    if (!selectionSideChat || !sessionId) return;
    setSelectionSideChatBlocked(sessionId, Boolean(blockingInteractionId));
    return () => setSelectionSideChatBlocked(sessionId, false);
  }, [blockingInteractionId, selectionSideChat, sessionId]);
  const isOfficeMode = useIsOfficeMode();
  const controlLastError = snapshot?.control.lastError ?? null;
  const controlLastErrorKey = controlLastError
    ? createSessionErrorKey(snapshot?.sessionId ?? sessionId, controlLastError)
    : null;
  const projectedComposerError =
    controlLastError && controlLastErrorKey && !dismissedErrorKeys.includes(controlLastErrorKey)
      ? toComposerUiError(snapshot?.sessionId ?? sessionId, controlLastError)
      : null;
  // Official Server MCP is not available (exhausted credit / no Coding Plan): the fact comes from the structured identifier on the tool row,
  // The model quota and the model quota are two independent information channels, and only projection is done here.
  const mcpUnavailableNotice = useMemo(
    () => resolveMcpUnavailableNoticeInPartition(rowsPartition),
    [rowsPartition],
  );
  const quotaBanner = useV4SessionQuotaBanner({
    sessionId: snapshot?.sessionId ?? sessionId,
    error: controlLastError,
    errorKey: controlLastErrorKey,
    phase: snapshot?.control.phase ?? null,
    providerId: snapshot?.config.provider ?? null,
    modelId: snapshot?.config.model ?? null,
    usageStatsService: baseWorkspaceServices.usageStatsService,
    mcpUnavailableNotice,
  });
  // Bug root cause: Who owns which error is currently displayed and "closed" have been judged separately in two places - the rendering takes the banner according to the "unclosed" state, but the closing process presses
  // Original state branch; after the user closes the model invalid banner, the close button of the subsequent projection error banner will always fall on the closed one and become invalid.
  // Here, the display and close actions are derived at the same place, and the two cannot be bifurcated.
  const composerBanner = useMemo<{ error: PixCodeUiError; dismiss: () => void } | null>(() => {
    if (draftModelReadinessError) {
      return { error: draftModelReadinessError, dismiss: dismissDraftModelReadinessError };
    }
    if (sendSubmissionError) {
      return { error: sendSubmissionError, dismiss: () => setSendSubmissionError(null) };
    }
    // The fact that the session model is invalid is currently the most actionable fact (explaining why sending is disabled), before the historical projection error shows up.
    if (sessionModelUnavailable && sessionModelUnavailable.key !== dismissedModelUnavailableKey) {
      const { error, key } = sessionModelUnavailable;
      return { error, dismiss: () => setDismissedModelUnavailableKey(key) };
    }
    // The provider_not_found / model_not_found generated by the Core residual path (subagent, target continuation) is the same as the banner above
    // Facts and the same copy; when the model is still invalid, it will not be displayed repeatedly to avoid closing one and popping up the same prompt again.
    const projected =
      quotaBanner.takesOverError ||
      (sessionModelUnavailable &&
        projectedComposerError &&
        isModelNotInRegistryError(projectedComposerError))
        ? null
        : projectedComposerError;
    if (!projected || !controlLastErrorKey) return null;
    const key = controlLastErrorKey;
    return {
      error: projected,
      // v4 control.lastError is the projection fact, simply closing the banner will not change the projection.
      // Only the current error fingerprint is recorded here to prevent the same error from being pushed back immediately in the next render; new errors at/message changes will still be displayed.
      dismiss: () =>
        setDismissedErrorKeys((keys) => (keys.includes(key) ? keys : [...keys.slice(-19), key])),
    };
  }, [
    controlLastErrorKey,
    dismissDraftModelReadinessError,
    dismissedModelUnavailableKey,
    draftModelReadinessError,
    projectedComposerError,
    quotaBanner.takesOverError,
    sendSubmissionError,
    sessionModelUnavailable,
  ]);
  const composerError = composerBanner?.error ?? null;
  const retryConfigReadRow = snapshot?.rows.window.findLast(
    (row) => row.kind === "userInput" && row.origin === "realUser",
  );
  const retryConfigReadEnabled =
    retryActionsEnabled &&
    !isRunning &&
    isRequestVerificationConfigNetworkError(composerError) &&
    retryConfigReadRow?.actions?.canEdit === true &&
    Boolean(retryConfigReadRow.entityId);
  const handleRetryConfigRead = useCallback(() => {
    const current = snapshotRef.current;
    if (
      !retryActionsEnabled ||
      !current ||
      current.control.canStop ||
      !isRequestVerificationConfigNetworkError(current.control.lastError)
    )
      return;
    const row = current.rows.window.findLast(
      (item) => item.kind === "userInput" && item.origin === "realUser",
    );
    if (!row || row.kind !== "userInput" || !row.actions?.canEdit || !row.entityId) return;
    // There is no assistant line when the configuration fails; reuse the authoritative edit command to rerun the original input, retain the attachment and do not append the second message.
    const text = row.epilogueStart === undefined ? row.text : row.text.slice(0, row.epilogueStart);
    void handleEdit(
      { rowId: row.rowId, entityId: row.entityId },
      text,
      row.attachments,
      "preserve",
      row.conversationQuotes,
    ).catch((error: unknown) => {
      logger.warn(
        "[v4-pane] Retrying the original message failed after configuration reading failed.",
        { error },
      );
    });
  }, [handleEdit, retryActionsEnabled]);
  useEffect(() => {
    setSendSubmissionError(null);
    setDismissedModelUnavailableKey(null);
  }, [sessionId]);
  const handleDismissComposerError = useCallback(() => composerBanner?.dismiss(), [composerBanner]);
  // The model directory of the remote workspace comes from the remote Registry; after the local configuration is saved, it is automatically delivered by Provisioning.
  // Therefore, the missing model banner only switches the wording, and the configuration/upgrade actions are still directed to the local machine.
  const modelConfigTarget: ChatErrorBannerModelConfigTarget = isRemoteWorkspaceIdentity(
    workspaceIdentity ?? "",
  )
    ? "remote"
    : "local";
  const handleOpenModelSettings = useCallback(() => {
    setPendingSettingsSectionIntent("modelProvider");
    openSettingsTab();
  }, [openSettingsTab]);
  const handleOpenModelUpgrade = useCallback(() => {
    if (!codingPlanUpgradeDialog) return;
    const familyDomain = sharedSettings?.providerFamilyDomain;
    const providerId = familyDomain
      ? getModelProviderFamilySpec(familyDomain)?.individualCodingPlanProviderId
      : null;
    if (!providerId) return;
    codingPlanUpgradeDialog.openCodingPlanUpgrade({ providerId });
  }, [codingPlanUpgradeDialog, sharedSettings?.providerFamilyDomain]);
  const handleOpenQuotaUpgrade = useCallback(() => {
    const providerId = quotaBanner.upgradeProviderId;
    if (!providerId || !codingPlanUpgradeDialog) return;
    const eventText = intl.formatMessage({
      id: quotaBanner.upgradeActionLabelId,
    });
    // The banner only establishes the funnel context; coding_plan_upgrade_ck is still reported uniformly after the real purchase panel is opened.
    codingPlanUpgradeDialog.openCodingPlanUpgrade({
      providerId,
      funnelContext: createCodingPlanFunnelContext({
        providerId,
        upgradeSource: "session_quota_alert",
        eventRegion: "app.session",
        eventText,
        entryPlanState: resolveCodingPlanEntryPlanState({
          providerId,
          displayStatus: "purchased",
          planLevel: "start",
        }),
      }),
    });
  }, [
    codingPlanUpgradeDialog,
    intl,
    quotaBanner.upgradeActionLabelId,
    quotaBanner.upgradeProviderId,
  ]);

  const handleConfirmShareDisclosure = useCallback(async () => {
    if (!sessionId || !shareDraft || sharePublishing) return;
    const productTurnIds = getConversationShareSelectedProductTurnIds(
      useConversationShareSelectionStore.getState(),
      sessionId,
    );
    if (productTurnIds.length === 0 || !shareTitle.trim()) return;
    const ttlMs = resolveConversationSharePublishTtlMs(
      shareDraft.ttlMs,
      sharePreflightMetaRef.current.ttlOptions,
    );
    const attemptKey = JSON.stringify({
      title: shareTitle.trim(),
      accessMode: shareDraft.accessMode,
      ttlMs: ttlMs ?? null,
      productTurnIds,
      revision: snapshot?.revision ?? null,
      logEpoch: snapshot?.logEpoch ?? null,
    });
    const shareAttempt = ensureConversationShareAttempt(
      getConversationShareDockState(useConversationShareSelectionStore.getState(), sessionId)
        .attempt,
      attemptKey,
      sessionId,
      { randomUUID: () => globalThis.crypto?.randomUUID?.() },
    );
    const operationId = `share-operation-${globalThis.crypto?.randomUUID?.() ?? Date.now()}`;
    let activePhase = "collecting";
    let collectedWarnings: ConversationShareDisplayWarnings | null = null;
    const progressSubscription = conversationShareService.onDynamicPublishProgress(operationId)((
      progress,
    ) => {
      activePhase = progress.phase;
      updateShareDockState(sessionId, {
        progress: progress.phase === "complete" ? "checking" : progress.phase,
        completedArtifacts: progress.completedArtifacts,
        totalArtifacts: progress.totalArtifacts,
      });
      const warnings = sanitizeConversationShareWarnings(progress.warnings);
      if (warnings.length > 0) {
        collectedWarnings = {
          issues: warnings,
          issueCount: warnings.length,
          ...(progress.omittedWarningCount
            ? { omittedIssueCount: progress.omittedWarningCount }
            : {}),
        };
      }
    });
    updateShareDockState(sessionId, {
      attempt: shareAttempt,
      publishing: true,
      progress: "collecting",
      completedArtifacts: 0,
      totalArtifacts: 0,
      publishedShareUrl: null,
      error: null,
      warnings: null,
    });
    try {
      const share = await conversationShareService.publish(
        {
          workspacePath,
          ...(workspaceIdentity ? { workspaceIdentity } : {}),
          ...(remoteSessionId ? { remoteSessionId } : {}),
          sessionId,
          title: shareTitle.trim(),
          accessMode: shareDraft.accessMode,
          ...(ttlMs === undefined ? {} : { ttlMs }),
          selection: { kind: "productTurns", productTurnIds },
          clientRequestId: shareAttempt.clientRequestId,
          disclosureAcceptedAt: shareAttempt.disclosureAcceptedAt,
          locale,
        },
        operationId,
      );
      const warnings = collectedWarnings as ConversationShareDisplayWarnings | null;
      updateShareDockState(sessionId, {
        publishedShareUrl: share.share_url,
        warnings,
      });
      // collectedWarnings is only assigned in the progress callback, and TS's control flow analysis cannot see cross-closure writes.
      // will narrow it to null, where the true type is explicitly restored.
      if (warnings) {
        toast(
          intl.formatMessage(
            { id: "conversationShare.publishSucceededWithSkips" },
            { count: warnings.issueCount },
          ),
        );
      } else {
        toast(intl.formatMessage({ id: "conversationShare.publishSucceeded" }));
      }
    } catch (error) {
      const details = getConversationShareErrorDetails(error);
      // Transmission errors such as 401 usually do not have server-side issues and can no longer be downgraded to general copywriting in the collecting stage.
      const resolvedMessageId = resolveConversationSharePublishErrorMessageId(error);
      const messageId =
        resolvedMessageId === "conversationShare.publishFailed" ? undefined : resolvedMessageId;
      updateShareDockState(sessionId, {
        attempt: retainConversationShareAttemptAfterFailure(
          shareAttempt,
          details.code,
          details.rejection?.rule,
        ),
        error:
          details.issues && details.issues.length > 0
            ? {
                issues: details.issues,
                issueCount: details.issueCount ?? details.issues.length,
                omittedIssueCount: details.omittedIssueCount,
                requestId: details.requestId,
                clientRequestId: details.clientRequestId,
                operationId,
                status: details.status,
                code: details.code,
                rejection: details.rejection,
              }
            : {
                issues: [
                  {
                    code: resolveConversationShareFallbackIssueCode(details),
                    scope: "transport",
                    phase: activePhase as "collecting" | "uploading" | "checking" | "complete",
                  },
                ],
                issueCount: 1,
                requestId: details.requestId,
                clientRequestId: details.clientRequestId,
                operationId,
                status: details.status,
                code: details.code,
                rejection: details.rejection,
                messageId,
                ...(details.retryAfterMs === undefined
                  ? {}
                  : { retryAfterSeconds: Math.ceil(details.retryAfterMs / 1000) }),
              },
      });
      logger.warn("[conversation-share] Conversation publishing failed", {
        sessionId,
        operationId,
        phase: activePhase,
        accessMode: shareDraft.accessMode,
        selectedProductTurnCount: productTurnIds.length,
        remoteWorkspace: Boolean(workspaceIdentity || remoteSessionId),
        errorName: details.name,
        kind: details.kind,
        ...(details.reasonCode === undefined ? {} : { reasonCode: details.reasonCode }),
        ...(details.diagnostics === undefined ? {} : { diagnostics: details.diagnostics }),
        ...(details.status === undefined ? {} : { status: details.status }),
        ...(details.code === undefined ? {} : { code: details.code }),
        ...(details.rejection ? { rejection: details.rejection } : {}),
        ...(details.requestId === undefined ? {} : { requestId: details.requestId }),
      });
    } finally {
      progressSubscription.dispose();
      updateShareDockState(sessionId, { publishing: false });
    }
  }, [
    conversationShareService,
    intl,
    remoteSessionId,
    sessionId,
    shareDraft,
    sharePublishing,
    shareTitle,
    snapshot?.logEpoch,
    snapshot?.revision,
    updateShareDockState,
    workspaceIdentity,
    workspacePath,
  ]);

  const handleCopyPublishedShare = useCallback(async () => {
    if (!publishedShareUrl || !navigator.clipboard?.writeText) return false;
    try {
      await navigator.clipboard.writeText(publishedShareUrl);
      toast(intl.formatMessage({ id: "conversationShare.copySucceeded" }));
      return true;
    } catch {
      toast(intl.formatMessage({ id: "conversationShare.copyFailed" }));
      return false;
    }
  }, [intl, publishedShareUrl]);

  const handleOpenPublishedShare = useCallback(() => {
    if (!publishedShareUrl || !onOpenBrowserUrl) return;
    // The server saves the standard /cn/share/ path; when opening, switch the landing page path according to the current interface language.
    onOpenBrowserUrl(localizeConversationShareUrl(publishedShareUrl, locale));
  }, [locale, onOpenBrowserUrl, publishedShareUrl]);

  const handleCopyShareRequestId = useCallback(() => {
    const requestId = shareError?.requestId;
    if (!requestId || !navigator.clipboard?.writeText) {
      toast(intl.formatMessage({ id: "conversationShare.copyFailed" }));
      return;
    }
    void navigator.clipboard.writeText(requestId).then(
      () => toast(intl.formatMessage({ id: "conversationShare.copySucceeded" })),
      () => toast(intl.formatMessage({ id: "conversationShare.copyFailed" })),
    );
  }, [intl, shareError?.requestId]);

  const handleShareCancel = useCallback(() => {
    if (sharePublishing || !sessionId) return;
    closeShare(sessionId);
  }, [closeShare, sessionId, sharePublishing]);

  const handleConfirmShareSelection = useCallback(() => {
    if (!sharePublishing && sessionId) confirmShareSelection(sessionId);
  }, [confirmShareSelection, sessionId, sharePublishing]);

  const handleDismissShareError = useCallback(() => {
    if (sessionId) updateShareDockState(sessionId, { error: null });
  }, [sessionId, updateShareDockState]);
  const handleDismissShareWarnings = useCallback(() => {
    if (sessionId) updateShareDockState(sessionId, { warnings: null });
  }, [sessionId, updateShareDockState]);

  const handleDeselectShareTurn = useCallback(
    (productTurnId: string) => {
      if (!sessionId || !productTurnId) return;
      // Remove the whole round according to the product turn identity: the service issue has productTurnId,
      // No longer use turnOrdinal to index the per-query list of the UI (the two sets of numbers will be misaligned).
      deselectShareProductTurn(sessionId, productTurnId);
    },
    [deselectShareProductTurn, sessionId],
  );

  const handleShareTitleChange = useCallback(
    (value: string) => {
      if (!sessionId) return;
      updateShareDockState(sessionId, {
        title: value,
        disclosureAccepted: false,
        publishedShareUrl: null,
        error: null,
        warnings: null,
      });
    },
    [sessionId, updateShareDockState],
  );

  const handleShareAccessModeChange = useCallback(
    (accessMode: ConversationShareAccessMode) => {
      if (!sessionId) return;
      setShareAccessMode(sessionId, accessMode);
      updateShareDockState(sessionId, {
        disclosureAccepted: false,
        publishedShareUrl: null,
        error: null,
        warnings: null,
      });
    },
    [sessionId, setShareAccessMode, updateShareDockState],
  );

  const handleShareTtlChange = useCallback(
    (ttlMs: number) => {
      if (!sessionId) return;
      // The validity period does not change the public content and does not reset sensitive information confirmation; it only clears the results and errors bound to the old input.
      setShareTtlMs(sessionId, ttlMs);
      updateShareDockState(sessionId, { publishedShareUrl: null, error: null, warnings: null });
    },
    [sessionId, setShareTtlMs, updateShareDockState],
  );

  // The inline callback will let memo confirm that the Dock is re-rendered every time; it relies on the current session to avoid writing back the old session after switching.
  const handleShareDisclosureAcceptedChange = useCallback(
    (accepted: boolean) => {
      if (sessionId) {
        updateShareDockState(sessionId, { disclosureAccepted: accepted });
      }
    },
    [sessionId, updateShareDockState],
  );

  const handleEditShareSelection = useCallback(() => {
    if (sharePublishing || publishedShareUrl || !sessionId) return;
    updateShareDockState(sessionId, { error: null });
    beginShareSelection(sessionId);
  }, [beginShareSelection, publishedShareUrl, sessionId, sharePublishing, updateShareDockState]);

  const handleShareConfirm = useCallback(() => {
    if (
      !shareDisclosureAccepted ||
      shareSelectionPanelVisible ||
      sharePreflight.status !== "ready" ||
      sharePreflight.blockingIssues.length > 0
    )
      return;
    void handleConfirmShareDisclosure();
  }, [
    handleConfirmShareDisclosure,
    shareDisclosureAccepted,
    shareSelectionPanelVisible,
    sharePreflight,
  ]);

  const handleShareSelectionToggle = useCallback(
    (rowId: number) => {
      if (sessionId) toggleShareRow(sessionId, rowId);
    },
    [sessionId, toggleShareRow],
  );

  const handleShareSelectionInspect = useCallback(
    (target: { unitIndex: number; rowId: number }) => {
      timelineScrollToQueryRef.current?.(target);
    },
    [],
  );

  const recoverableCommand = recoverableCommands[0] ?? null;
  const handleDismissPendingRecovery = useCallback(() => {
    if (!recoverableCommand) return;
    pendingCommandRegistry.dismissRecovery(
      recoverableCommand.sessionId,
      recoverableCommand.commandId,
    );
  }, [recoverableCommand]);
  const handleResendPendingCommand = useCallback(() => {
    if (!recoverableCommand) return;
    const replay = pendingCommandRegistry.consumeReplay({
      sessionId: recoverableCommand.sessionId,
      commandId: recoverableCommand.commandId,
    });
    if (!replay) return;
    void dispatchCommand(
      replay.type,
      replay.payload,
      replay.sessionId,
      replay.baseRevision,
      undefined,
      undefined,
      undefined,
      undefined,
      replay.clientContext?.projectId,
      replay.clientContext?.sessionCreateSource,
      undefined,
      replay.clientContext?.taskGroupId,
    )
      .then((ack) => {
        if (
          replay.type === "createSession" &&
          (ack.status === "accepted" || ack.status === "duplicate") &&
          ack.result?.type === "createSession"
        ) {
          const originWorkspace = replay.clientContext?.workspace;
          const originWorkspaceKey =
            originWorkspace?.workspaceIdentity?.trim() || originWorkspace?.workspacePath;
          if (originWorkspaceKey && originWorkspaceKey !== workspaceKey) {
            // Defend stale UI/old closures from directly triggering cross-workspace replay; normal entries have been filtered through hooks.
            logger.error(
              "[v4-pending-command] Refuse to submit createSession recovery results across workspaces",
              {
                originWorkspaceKey,
                workspaceKey,
              },
            );
            return;
          }
          return handleDraftSessionCreated(
            ack.result.sessionId,
            replay.clientContext?.sessionCreateSource,
            replay.payload.firstInput ? ack.commandId : undefined,
            replay.clientContext?.taskGroupId,
          );
        }
      })
      .catch((error) => {
        // The new command has been written to the registry first; if the transport fails this time, the reconciliation can be continued on the next connection.
        logger.warn("[v4-pending-command] User confirmation resend failed", error);
      });
  }, [dispatchCommand, handleDraftSessionCreated, recoverableCommand, workspaceKey]);

  // The child tab on the right side of the subagent is the observation view; when reusing the ordinary SessionPane
  // If the composer is still created, the user will mistakenly think that they can continue input directly to the child session.
  const showQuotaBanner =
    quotaBanner.state.visible &&
    !quotaBanner.dismissed &&
    (!projectedComposerError || quotaBanner.takesOverError || quotaBanner.state.blocksSubmit);
  const statusCapsules = !isDraft ? (
    <ConversationStatusPanel
      workspacePath={workspacePath}
      gitCwd={sessionCwd}
      workspaceIdentity={workspaceIdentity}
      gitSummary={gitSummary}
      gitDirtyFileCount={gitDirtyFileCount}
      gitWorktreeReviewSourceId={gitWorktreeReviewSourceId}
      gitWorktreeChangeSummary={gitWorktreeChangeSummary}
      activeTaskChangeSummary={activeTaskChangeSummary}
      goal={selectionSideChat ? null : (snapshot?.goal ?? null)}
      plan={snapshot?.plan ?? null}
      backgroundWorks={snapshot?.backgroundWorks ?? []}
      runningSubagents={subagents.running}
      endedSubagents={subagents.ended}
      completedActivityCount={snapshot?.completedActivityCount}
      activitySummaryDismissed={snapshot?.activitySummaryDismissed}
      workflowRuns={snapshot?.workflowRuns?.runs ?? []}
      endedSubagentCount={subagents.endedTotal}
      rootSessionId={rootSessionId ?? sessionId ?? undefined}
      parentSessionId={sessionId ?? undefined}
      onRefreshGit={onRefreshGit}
      onOpenGitReview={onOpenGitReview}
      onPauseGoal={
        !readOnly && !selectionSideChat && snapshot?.availability.pauseGoal.allowed
          ? handlePauseGoal
          : undefined
      }
      onResumeGoal={
        !readOnly && !selectionSideChat && snapshot?.availability.resumeGoal.allowed
          ? handleResumeGoal
          : undefined
      }
      onOpenBackgroundBash={
        onOpenBackgroundBash && sessionId
          ? (work) =>
              onOpenBackgroundBash({
                workspacePath,
                workspaceIdentity: workspaceIdentity ?? undefined,
                remoteSessionId: remoteSessionId ?? undefined,
                rootSessionId: rootSessionId ?? sessionId,
                sessionId,
                workId: work.workId,
                title: work.title,
              })
          : undefined
      }
      onCancelBackgroundWork={readOnly || runtimeOffline ? undefined : handleCancelBackgroundWork}
      onStopSubagent={readOnly || runtimeOffline ? undefined : handleStopSubagent}
      timersPaused={runtimeOffline}
      pendingSubagentStops={panelPendingSubagentStops}
      onOpenSubagentSession={onOpenSubagentSession ? handleOpenSubagentSession : undefined}
      onOpenSubagentDirectory={
        onOpenSubagentDirectory && !compactForRemoteControl
          ? handleOpenSubagentDirectory
          : undefined
      }
      onOpenWorkflowRun={
        onOpenWorkflowRun && sessionId ? handleOpenWorkflowRunFromPanel : undefined
      }
      endedWorkflowRunCount={endedWorkflowRunCount}
      onOpenWorkflowRunDirectory={
        onOpenWorkflowRunDirectory && !compactForRemoteControl
          ? handleOpenWorkflowRunDirectoryFromPanel
          : undefined
      }
    />
  ) : null;

  const pendingGuideProjection = snapshot ? projectPendingGuideQueue(snapshot.queue) : null;
  // Returning null from a child component will not make the React element a false value; use the same visible queue to control the content and the blocking outer layer to leave it blank.
  const visibleQueue = pendingGuideProjection?.visibleQueue ?? snapshot?.queue;
  const queueNode =
    sessionId && visibleQueue && visibleQueue.items.length > 0 ? (
      <ConversationQueuePanel
        key="conversation-queue"
        queue={visibleQueue}
        onDeleteItem={handleDeleteQueueItem}
        onEditItem={composerEdit.beginQueueItemEdit}
        pendingEditQueueItemId={composerEdit.pendingLockQueueItemId}
        editorId={composerEdit.editorId}
        activeEditQueueItemId={
          composerEdit.editSession?.target.kind === "queueItem"
            ? composerEdit.editSession.target.queueItemId
            : null
        }
        activeEditLockConfirmed={composerEdit.editSession?.lockConfirmed ?? false}
        onReleaseEditLock={composerEdit.releaseQueueItemEditLock}
        onFocusEditInComposer={composerEdit.requestEditFocus}
        onSendNow={handleSendQueuedNow}
        onMoveItem={handleReorderQueueItem}
        onResume={handleResumeQueue}
      />
    ) : null;
  const composerNode = readOnly ? null : (
    <ConversationComposer
      statusContent={showQuotaBanner ? null : statusCapsules}
      queueContent={blockingInteractionId ? null : queueNode}
      key="conversation-composer"
      // Snapshot still serves usage, routing and running status; the mode/model in the toolbar is only readable under Composer Draft.
      snapshot={snapshot}
      inputPending={state.optimisticCommands.some((command) =>
        requiresAcceptedInputProjection(command.type),
      )}
      lifecycle={state.lifecycle}
      sessionId={sessionId}
      selectionCommentEnabled={selectionCommentSupported}
      // The draft taskId is still null, but prewarm already has a standalone AgentRuntime.
      // Only the effective id is issued to the Skill catalog to prevent the UI from scanning new Skills that have not been loaded in the prewarm runtime.
      skillCatalogSessionId={effectiveSessionId}
      pluginUiSessionId={effectiveSessionId}
      draftMode={isDraft}
      draftConfig={draftConfig}
      composerDraft={composerDraft}
      composerDraftScopeToken={composerDraftScopeToken}
      rootDraftScopeKey={composerScopeKey(newTaskComposerScope)}
      replaceComposerDraft={replaceComposerDraft}
      modelSelectionPending={modelSelectionPending}
      submissionReady={
        draftProjectReady &&
        composerSubmissionReady &&
        runtimeReady &&
        !recoveringDraft &&
        !modelSelectionPending
      }
      stageComposerContent={stageComposerContent}
      captureComposerContentLifecycleCommit={captureComposerContentLifecycleCommit}
      captureComposerSubmissionDraftTransaction={captureComposerSubmissionDraftTransaction}
      updateComposerContent={updateComposerContent}
      persistComposerContent={persistComposerContent}
      createSubmissionFromComposer={createSubmissionFromComposer}
      telemetryDraftConfig={telemetryDraftConfig}
      // The full view floating window is an input box by default: the draft project bar does not enter the floating window, switch to the dialog tab and then select the item.
      contextHeader={isDraft && !isFloatingPresentation ? draftComposerHeader : undefined}
      centered={isDraft}
      layout={isFloatingPresentation ? "inline" : "stacked"}
      workingDurationMs={
        floatingTurnRunning ? floatingLatestTurnSummary?.workDurationMs : undefined
      }
      blockingRequestId={blockingInteractionId}
      listenAddToChatEvents={focused}
      externalTextInsertRequest={focused && sessionId === null ? composerTextInsertRequest : null}
      onExternalTextInsertApplied={handleExternalTextInsertApplied}
      autoFocusEnabled={focused}
      ownsKeyboardShortcut={ownsComposerKeyboardShortcut}
      disabled={
        connecting ||
        draftRuntimeRebuilding ||
        composerEdit.pendingLockQueueItemId !== null ||
        quotaBanner.state.blocksSubmit
      }
      isWebRemoteControl={compactForRemoteControl}
      workspacePath={workspacePath}
      workspaceIdentity={workspaceIdentity}
      worktreeCwd={sessionWorktreeRoot ? sessionCwd : undefined}
      remoteSessionId={remoteSessionId ?? undefined}
      modelSelectionView={modelSelectionDisplayView}
      modelSelectionState={modelSelectionRead.state}
      modelSelectionReload={modelSelectionRead.reload}
      modelSelectionRefresh={modelSelectionRead.refresh}
      attachmentSessionId={effectiveSessionId}
      attachmentPut={attachmentPut}
      onRuntimeRestart={onRuntimeRestart}
      onRuntimeLifecycle={onRuntimeLifecycle}
      provider={provider}
      telemetryVisible={telemetryVisible && conversationTelemetryForegroundEnabled}
      readPlanIdentitySnapshot={readPlanIdentitySnapshot}
      onSendText={handleSendText}
      highspeedCard={activeHighspeedCard}
      highspeedActivationCardId={highspeedActivationCardId}
      onHighspeedActivationApplied={handleHighspeedActivationApplied}
      onDraftStateChange={handleComposerDraftStateChange}
      onTextChange={handleComposerTextChange}
      onSubmissionSettled={handleComposerSubmissionSettled}
      draftScopeId={composerEditScopeId}
      editFocusRequest={composerEdit.editSession?.focusRequest ?? 0}
      editSubmitRequest={composerEditSubmitRequest}
      editBar={
        composerEdit.editSession ? (
          <ComposerEditBar
            target={composerEdit.editSession.target}
            invalidReason={composerEdit.invalidReason}
            workspaceRewind={composerEdit.editSession.workspaceRewind}
            submitting={state.optimisticCommands.some(
              (command) => command.type === "editUserQuery" || command.type === "editQueueItem",
            )}
            onRewindWorkspace={handleComposerEditRewindWorkspace}
            onCancel={composerEdit.cancelEdit}
          />
        ) : undefined
      }
      onStop={handleStopFromButton}
      onSelectModel={handleSelectModel}
      onSelectThought={handleSelectThought}
      onSwitchMode={handleSwitchMode}
      onRecoverCustomModelSelection={handleRecoverCustomModelSelection}
      onSendCompressionCommand={handleSendCompressionCommand}
      modelGuide={modelGuide}
      error={composerError}
      onDismissError={handleDismissComposerError}
      onRetryInitialization={handleRetrySubscribe}
      onRetryError={retryConfigReadEnabled ? handleRetryConfigRead : undefined}
      onOpenModelSettings={handleOpenModelSettings}
      onOpenModelUpgrade={handleOpenModelUpgrade}
      modelConfigTarget={modelConfigTarget}
      onOpenCodeViewer={onOpenCodeViewer}
      suppressGoalCommands={selectionSideChat}
      appSlashCommands={appSlashCommands}
      onDropTargetControllerChange={handleDropTargetControllerChange}
    />
  );
  const sharePreflightContent = useMemo(
    () => (
      <ConversationSharePreflightStatus
        preflight={sharePreflight}
        onDeselectTurn={handleDeselectShareTurn}
        onRetryPreflight={retrySharePreflight}
      />
    ),
    [sharePreflight, handleDeselectShareTurn, retrySharePreflight],
  );
  const handleSelectAllShareRows = useCallback(
    (selected: boolean) => {
      if (sessionId) setAllPendingShareRows(sessionId, selected);
    },
    [sessionId, setAllPendingShareRows],
  );
  const sharePopoverContent =
    readOnly || !sessionId ? null : publishedShareUrl ? (
      <ConversationShareSuccessDock
        url={publishedShareUrl}
        title={shareTitle}
        warnings={shareWarnings}
        onOpen={handleOpenPublishedShare}
        onCopy={handleCopyPublishedShare}
        onDismiss={handleShareCancel}
      />
    ) : (
      <ConversationShareConfirmationDock
        preflightChecking={
          sharePreflight.status === "checking" ||
          sharePreflight.status === "stale" ||
          (sharePreflight.status === "idle" && preflightShareProductTurnIds.length > 0)
        }
        selectionEditing={shareSelectionPanelVisible}
        publishDisabled={
          sharePreflight.status !== "ready" || sharePreflight.blockingIssues.length > 0
        }
        preflightContent={sharePreflightContent}
        selectedCount={selectedShareProductTurnIds.length}
        totalCount={eligibleShareProductTurnIds.length}
        title={shareTitle}
        accessMode={shareDraft?.accessMode ?? DEFAULT_CONVERSATION_SHARE_ACCESS_MODE}
        ttlOptions={sharePreflightMetaRef.current.ttlOptions}
        ttlMs={shareDraft?.ttlMs ?? null}
        onTtlChange={handleShareTtlChange}
        progressLabel={intl.formatMessage({
          id:
            shareProgress === "uploading"
              ? "conversationShare.progress.uploading"
              : shareProgress === "checking"
                ? "conversationShare.progress.checking"
                : "conversationShare.progress.collecting",
        })}
        progressPhase={shareProgress}
        completedArtifacts={shareCompletedArtifacts}
        totalArtifacts={shareTotalArtifacts}
        pending={sharePublishing}
        error={shareError}
        warnings={shareWarnings}
        onDismissError={handleDismissShareError}
        onDismissWarnings={handleDismissShareWarnings}
        onCopyRequestId={handleCopyShareRequestId}
        onDeselectTurn={handleDeselectShareTurn}
        onTitleChange={handleShareTitleChange}
        onAccessModeChange={handleShareAccessModeChange}
        disclosureAccepted={shareDisclosureAccepted}
        onDisclosureAcceptedChange={handleShareDisclosureAcceptedChange}
        onCancel={handleShareCancel}
        onEditSelection={handleEditShareSelection}
        onConfirm={handleShareConfirm}
      />
    );
  // Input is still prohibited if the directory is invalid; the host's existing reasons are returned to the original input area, and the directory is not detected or restored in the pane.
  const conversationBottomDockContent = readOnly ? (
    <>
      <ComposerStatusRow key={sessionId}>{statusCapsules}</ComposerStatusRow>
      {readOnlyReason ? (
        <div
          role="status"
          data-testid="v4-workspace-readonly-notice"
          className="w-full min-w-0 break-words rounded-xl border border-border bg-surface px-4 py-3 text-ui-base text-foreground-subtle"
        >
          {readOnlyReason}
        </div>
      ) : null}
    </>
  ) : (
    <>
      {showQuotaBanner ? (
        <ConversationQuotaBanner
          state={quotaBanner.state}
          onShown={quotaBanner.markShown}
          billingDiscountActive={billingDiscount.active}
          billingDiscountConfig={billingDiscount.config}
          upgradeActionLabelId={quotaBanner.upgradeActionLabelId}
          onUpgrade={
            quotaBanner.upgradeProviderId && codingPlanUpgradeDialog
              ? handleOpenQuotaUpgrade
              : undefined
          }
          onDismiss={quotaBanner.dismiss}
        />
      ) : null}
      {runtimeExitBanner}
      {recoverableCommand ? (
        <PendingCommandRecoveryBanner
          entry={recoverableCommand}
          onResend={
            recoverableCommand.replay.kind === "input" ? handleResendPendingCommand : undefined
          }
          onDismiss={handleDismissPendingRecovery}
        />
      ) : null}
      {/* Bugfix: v4 permission/question and answer wait state is just a blocking interaction of the runtime and must be interacted with the composer
          Shared timeline bottom dock; rendering outside the SessionPane will break away from the main column width and occupy the lower half of the screen. */}
      {effectiveSessionId && snapshot?.sessionId === effectiveSessionId ? (
        <V4InteractionDialogs
          key="conversation-interactions"
          resolveRecentScope={resolveRecentScope}
          sessionId={effectiveSessionId}
          workspacePath={workspacePath}
          workspaceIdentity={workspaceIdentity}
          remoteSessionId={remoteSessionId ?? undefined}
          isWebRemoteControl={compactForRemoteControl}
          provider={provider}
          snapshot={snapshot}
          onPlanInteractionAccepted={
            compactForRemoteControl ? handleMobilePlanInteractionAccepted : undefined
          }
        />
      ) : null}
      {/* Blocking interactions only hide the editor; the queue is accepting input and must remain manageable.
          When displayed independently, the negative margin of the queue connection input box is offset, without changing the original command or data ownership. */}
      {blockingInteractionId && queueNode ? <div className="pb-7">{queueNode}</div> : null}
      {composerNode}
      {composerEdit.editSession?.conflictPreview ? (
        <ConversationFileRewindDialog
          variant="editConflict"
          open
          onOpenChange={handleComposerEditConflictOpenChange}
          preview={composerEdit.editSession.conflictPreview}
          previewLoading={false}
          applying={false}
          error={null}
          onApply={() => {}}
          onConversationOnly={handleComposerEditConflictConversationOnly}
        />
      ) : null}
      {/* Office mode displays active task recommendations; programming mode retains the original small scene entrance. */}
      {/* The full view floating window only shows the input box, and the draft recommendation prompt does not enter the floating window. */}
      {isDraft &&
      !isFloatingPresentation &&
      (!isOfficeMode || sharedSettings?.proactiveSuggestionsEnabled === true) ? (
        <ConversationDraftSuggestedPromptsContainer
          className={isOfficeMode ? "mt-4" : "mt-6"}
          proactive={isOfficeMode}
          onOpenAutomations={
            onOpenAutomationsMain && !compactForRemoteControl
              ? (automationTab) => onOpenAutomationsMain(undefined, automationTab)
              : undefined
          }
          workspacePath={workspacePath}
          workspaceIdentity={workspaceIdentity}
          remoteSessionId={remoteSessionId ?? undefined}
          isWebRemoteControl={compactForRemoteControl}
          isDesktop={isDesktop}
        />
      ) : null}
    </>
  );
  // Plug-in images and draft attachments share a valid session, and attachments will not be migrated during the initial upgrade.
  const pluginUiUploadAttachment = useCallback(
    async (input: { fileName: string; mime: string; dataBase64: string }) => {
      if (!effectiveSessionId) throw new Error("Plugin UI attachments need an open session");
      const { ref } = await attachmentPut({ sessionId: effectiveSessionId, ...input });
      const padding = input.dataBase64.endsWith("==") ? 2 : input.dataBase64.endsWith("=") ? 1 : 0;
      return {
        ref,
        fileName: input.fileName,
        mime: input.mime,
        bytes: Math.floor((input.dataBase64.length * 3) / 4) - padding,
      };
    },
    [attachmentPut, effectiveSessionId],
  );
  // The sharing floating window no longer replaces the input area, keeping the Composer and conversation scrolling positions stable.
  const conversationBottomDock = conversationBottomDockContent ? (
    <ConversationBottomDockTransition mode="chat">
      {conversationBottomDockContent}
    </ConversationBottomDockTransition>
  ) : null;

  const { agents: presentationAgents } = useSubagents(
    workspacePath,
    PIXCODE_AGENT_PROVIDER,
    workspaceIdentity,
  );
  const agentPresentationCapabilities = useMemo(
    () => createAgentPresentationCapabilities(presentationAgents),
    [presentationAgents],
  );

  const paneContent = (
    <PluginUiSessionProvider
      workspacePath={workspacePath}
      workspaceIdentity={workspaceIdentity}
      remoteSessionId={remoteSessionId}
      sessionId={pluginUiRuntimeReady ? effectiveSessionId : null}
      readOnly={readOnly || !pluginUiRuntimeReady || (sessionId === null && !focused)}
      sendText={dispatchSendText}
      uploadAttachment={pluginUiUploadAttachment}
      projectionStore={pluginUiRuntimeReady ? lease?.store : null}
    >
      <div
        ref={paneRef}
        // Window-level shortcut keys are routed to the dialog area (isKeyboardEventForPane) according to this mark
        data-session-pane-root=""
        data-testid={testId(TID_V4_SESSION_PANE, paneId)}
        data-session-id={sessionId ?? "draft"}
        data-session-lifecycle={state.lifecycle?.state}
        data-session-generation={state.lifecycle?.generation}
        data-initial-draft-provider={initialDraftConfigForDiagnostics?.provider ?? ""}
        data-initial-draft-model={initialDraftConfigForDiagnostics?.model ?? ""}
        data-projection-seq={snapshot?.seq ?? ""}
        // After the old panel is removed, diagnostics should still read the current session projection and cannot fall back to the potentially lagging sidebar summary.
        data-goal-status={snapshot?.goal?.status}
        data-goal-objective={snapshot?.goal?.objective}
        data-running-subagent-ids={subagents.running.map((item) => item.childSessionId).join(",")}
        data-running-subagent-work-ids={(snapshot?.backgroundWorks ?? [])
          .filter((work) => work.kind === "subagent" && work.status === "running")
          .map((work) => work.childSessionId ?? work.workId)
          .join(",")}
        data-v4-conversation-drop-target="true"
        onDragOver={effectiveDropTargetController?.onDragOver}
        onDragLeave={effectiveDropTargetController?.onDragLeave}
        onDrop={effectiveDropTargetController?.onDrop}
        className={cn(
          "relative flex h-full min-h-0 flex-col",
          compactForRemoteControl && "min-w-0",
        )}
      >
        {effectiveDropTargetController?.active ? (
          <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center bg-accent/55 backdrop-blur-sm">
            <div className="flex items-center gap-2 rounded-full border border-border bg-accent px-4 py-2 text-ui-base text-foreground shadow-sm">
              <Hand className="size-4 text-foreground" />
              <span>
                {intl.formatMessage({
                  id:
                    effectiveDropTargetController.kind === "workspace"
                      ? "chat.composer.workspaceFileDragHint"
                      : "chat.attachments.dragHint",
                })}
              </span>
            </div>
          </div>
        ) : null}
        <ConversationHeader
          title={snapshot?.meta.title ?? ""}
          onClosePane={onClosePane}
          workspaceBadge={workspaceBadge}
        />

        <div
          ref={conversationLayoutContainerRef}
          className={cn(
            "@container/conversation relative flex min-h-0 flex-1 flex-col",
            compactForRemoteControl && "min-w-0",
          )}
        >
          {sessionId && !compactForRemoteControl ? (
            <ConversationSharePopover
              key={sessionId}
              sessionId={sessionId}
              open={shareActive}
              publishing={sharePublishing}
              selecting={shareSelectionPanelVisible}
              onClose={handleShareCancel}
              onCancelSelection={dismissShareSelectionPanel}
            >
              {sharePopoverContent}
            </ConversationSharePopover>
          ) : null}
          <ConversationShareSelectionPanel
            visible={shareSelectionPanelVisible}
            items={shareItems}
            selectedRowIds={pendingShareRowIds}
            selectedCount={pendingShareTurnCount}
            preflight={sharePreflight}
            onSelectAllChange={handleSelectAllShareRows}
            onToggle={handleShareSelectionToggle}
            onInspect={handleShareSelectionInspect}
            onConfirm={handleConfirmShareSelection}
            onCancel={dismissShareSelectionPanel}
          />

          {readOnly && controlLastError ? (
            <div
              role="alert"
              data-testid="v4-subagent-readonly-error"
              className="mx-4 mt-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-hover)] px-3 py-2 text-ui-base text-[var(--color-danger)]"
            >
              {controlLastError.message}
            </div>
          ) : null}

          {errored && remoteAvailable ? (
            <>
              <SessionSubscriptionErrorPanel
                error={state.lastError ?? intl.formatMessage({ id: "chat.error.connectionLost" })}
                sessionId={sessionId}
                workspacePath={workspacePath}
                onReconnect={handleRetrySubscribe}
                reconnectLabel={
                  state.lifecycle?.state === "faulted"
                    ? intl.formatMessage({ id: "taskList.recoverWorkspace" })
                    : undefined
                }
              />
              {/* The error panel replaces the timeline and its bottom area; the reason banner must follow, otherwise the explanation will be gone when reconnection fails.
                  Still at the bottom of the pane: Top right is a floating status capsule that covers the banner's close button. */}
              {runtimeExitBanner ? (
                <div className="mx-auto w-full max-w-2xl shrink-0 px-4">{runtimeExitBanner}</div>
              ) : null}
            </>
          ) : (
            <SessionPluginReferenceIconBoundary
              enabled={pluginReferenceIconsEnabled}
              remoteSessionId={remoteSessionId}
              sessionId={sessionId}
              workspaceIdentity={workspaceIdentity}
              workspacePath={workspacePath}
            >
              <BotGroupDeliveryProvider
                taskId={sessionId}
                workspacePath={workspacePath}
                workspaceIdentity={workspaceIdentity}
              >
                <ForkDestinationContext.Provider value={forkDestinationValue}>
                  <ConversationTimeline
                    compactForRemoteControl={compactForRemoteControl}
                    scrollToBottomActionRef={timelineScrollToBottomRef}
                    scrollToQueryActionRef={timelineScrollToQueryRef}
                    selectionPanelLayoutContainerRef={conversationLayoutContainerRef}
                    rows={timelineRows?.window ?? []}
                    pendingGuides={timelineSnapshot ? pendingGuideProjection?.pendingGuides : []}
                    apiRetry={timelineSnapshot?.control.apiRetry ?? null}
                    totalCount={timelineRows?.totalCount ?? 0}
                    sessionKey={sessionId ?? "draft"}
                    scrollMemoryKey={timelineScrollMemoryKey}
                    rowContext={rowContext}
                    onFork={forkActionsEnabled ? handleFork : undefined}
                    onRetry={retryActionsEnabled ? handleRetry : undefined}
                    onFeedbackChange={
                      !readOnly && !selectionSideChat && sessionId
                        ? handleAssistantFeedback
                        : undefined
                    }
                    onEdit={editActionsEnabled ? composerEdit.beginUserQueryEdit : undefined}
                    canLoadOlder={
                      !state.editPresentation && timelineSnapshot
                        ? hasOlderRows(timelineSnapshot)
                        : false
                    }
                    loadingOlder={timelineSnapshot ? state.loadingOlder : false}
                    onLoadOlder={handleLoadOlder}
                    onLoadAllOlder={state.editPresentation ? undefined : handleLoadAllOlder}
                    turnNavigatorDirectoryRevision={state.turnNavigatorDirectoryRevision}
                    bottomDock={conversationBottomDock}
                    hideTurnNavigator={shareSelectionPanelVisible && !compactForRemoteControl}
                    backgroundScrollLocked={false}
                    headerSlot={
                      // unsupportedRowCount also opens this door: when the rows of the entire copy are skipped by this build
                      // rows is empty, but the read-only block must be left to display "PixCode needs to be updated", and the entire block cannot disappear.
                      importedShare &&
                      (importedShare.rows.length > 0 || importedShare.unsupportedRowCount > 0) ? (
                        <ConversationShareImportNotice
                          rows={importedShare.rows}
                          contentBlocks={importedShare.contentBlocks}
                          unsupportedRowCount={importedShare.unsupportedRowCount}
                          artifactNames={importedShareArtifactNames}
                          artifactWorkspaceRelativePaths={
                            importedShareArtifactWorkspaceRelativePaths
                          }
                          workspacePath={workspacePath}
                          {...(workspaceIdentity ? { workspaceIdentity } : {})}
                          {...(remoteSessionId
                            ? { workspaceRemoteSessionId: remoteSessionId }
                            : {})}
                          locale={locale}
                          theme={theme}
                          codePreviewSettings={codePreviewSettings}
                          onOpenShareUrl={onOpenBrowserUrl ? handleOpenImportedShareUrl : undefined}
                          onOpenFileLink={onOpenFileLink}
                          onOpenCodeViewer={onOpenCodeViewer}
                        />
                      ) : null
                    }
                    emptyState={
                      !remoteAvailable ? (
                        <div className="p-6 text-center text-ui-base text-foreground-subtle">
                          {intl.formatMessage({ id: "remote.conversation.placeholder" })}
                        </div>
                      ) : isDraft ? (
                        <div data-testid={TID_CHAT_EMPTY} className="w-full">
                          <ConversationDraftEmptyState
                            compactForRemoteControl={compactForRemoteControl}
                          />
                        </div>
                      ) : null
                    }
                    // The floating window form only exposes the bottom input area, and empty sessions must also be attached to the bottom and cannot be centered.
                    centerEmptyStateWithDock={isDraft && !isFloatingPresentation}
                    floatingComposerDock={isFloatingPresentation}
                    onComposerDockHeightChange={
                      isFloatingPresentation && focused
                        ? panePresentation.reportComposerDockHeight
                        : undefined
                    }
                    onLatestTurnSummaryChange={
                      isFloatingPresentation && focused
                        ? handleFloatingLatestTurnSummaryChange
                        : undefined
                    }
                    compactEmptyStateWithDock={compactForRemoteControl}
                    conversationFindQuery={!isDraft && focused ? conversationFindQuery : ""}
                    conversationFindActiveIndex={
                      !isDraft && focused ? conversationFindActiveIndex : -1
                    }
                    conversationFindNavigationRequestId={
                      !isDraft && focused ? conversationFindNavigationRequestId : 0
                    }
                    onConversationFindMatchStateChange={
                      !isDraft && focused ? onConversationFindMatchStateChange : undefined
                    }
                    searchResultHighlightRequest={isDraft ? null : searchResultHighlightRequest}
                    onSearchResultHighlightDone={onSearchResultHighlightDone}
                    sessionPhase={isDraft ? undefined : snapshot?.control.phase}
                    selectionActions={
                      // The auxiliary chat (selection side chat) reuses the same set of selection annotations as the main chat:
                      // handleAddSelectionToCurrentTask is written according to the sessionId of this pane (i.e. sub-session),
                      // Comments naturally enter the helper dialogue's own composer. "Restart auxiliary conversation" is not provided in the auxiliary conversation.
                      // enabled is determined by focused (the sidebar is visible and the tab is active) and blocked state, including closing the sidebar, cutting tabs,
                      // If blocking occurs, the same path will be taken from enabled to false, the floating layer will be closed and unsaved input will be discarded.
                      !isDraft && sessionId && !readOnly && !isMobileTextInputViewport
                        ? {
                            enabled: resolveConversationSelectionTooltipEnabled({
                              selectionActionsEnabled: focused && !blockingInteractionId,
                              partialShareActive: shareActive,
                            }),
                            commentEnabled: selectionCommentSupported,
                            annotationWorkspaceKey: workspaceKey,
                            onAddToCurrentTask: handleAddSelectionToCurrentTask,
                            ...(selectionSideChat
                              ? {}
                              : {
                                  sideActionDisabled: selectionSideActionBlocked,
                                  onAskInSideChat: handleOpenSelectionSideConversation,
                                }),
                          }
                        : undefined
                    }
                  />
                </ForkDestinationContext.Provider>
              </BotGroupDeliveryProvider>
            </SessionPluginReferenceIconBoundary>
          )}
        </div>
      </div>
    </PluginUiSessionProvider>
  );
  return (
    <ToolPresentationCapabilitiesProvider value={agentPresentationCapabilities}>
      <GitBranchActionsHost
        scopeKey={JSON.stringify([workspaceIdentity, sessionId, sessionCwd ?? workspacePath])}
        workspacePath={sessionCwd ?? workspacePath}
        gitSummary={gitSummary}
        dirtyFileCount={gitDirtyFileCount ?? 0}
        onRefreshGit={onRefreshGit}
      >
        {paneContent}
      </GitBranchActionsHost>
    </ToolPresentationCapabilitiesProvider>
  );
}

/** SessionPane root node selector, corresponding to data-session-pane-root on the root node. */
const SESSION_PANE_ROOT_SELECTOR = "[data-session-pane-root]";
// The inline search bar of TaskFindDialog is a non-modal dialog with aria-modal="false" and is not intercepted.
const MODAL_DIALOG_SELECTOR = '[role="dialog"]:not([aria-modal="false"]), [role="alertdialog"]';

/**
 * Dialog area routing for window-level shortcut keys (docs/chat/composer-voice-input.md "Shortcut Keys").
 * A window may have multiple SessionPane hanging at the same time (split screen, sidebar auxiliary dialogue, undisplayed workspace), each monitoring on the window.
 * The ownership is determined according to the dialog area where the event target is located, ensuring that there is only one pane response:
 * - The target is within a SessionPane root node: only belongs to this pane;
 * - The target is not in any SessionPane: not processed in the modal dialog box, otherwise it will only be a pane that can receive keys outside the area.
 */
function isKeyboardEventForPane(
  event: KeyboardEvent,
  pane: HTMLElement | null,
  acceptOutsidePane: boolean,
): boolean {
  if (!pane) return false;
  const target = event.target instanceof Element ? event.target : null;
  const targetPane = target?.closest(SESSION_PANE_ROOT_SELECTOR) ?? null;
  if (targetPane) return targetPane === pane;
  if (target?.closest(MODAL_DIALOG_SELECTOR)) return false;
  return acceptOutsidePane;
}
