import { PIXCODE_PREINSTALLED_TOOLS_AVAILABLE_ENV } from "@pixcode/shared/preinstalled-tools";
import {
  createRemoteProjectService,
  IRemoteProjectService,
  projectWorkspaceSettings,
  readRemoteProjectDirectory,
} from "#src/remote-projects/index.js";
export {
  createRemoteProjectConnectionAdmission,
  releaseRemoteProjectProfileHost,
  findRemoteProjectHostIdForProfile,
  remoteProjectHostIdForProfile,
  remoteProjectHostIdForTarget,
  prepareRemoteServerConnection,
} from "#src/remote-projects/index.js";
import {
  createProjectDataPort,
  createProjectService,
  createTaskAutoArchiveScheduler,
  IProjectService,
  shouldRescanTaskAutoArchive,
} from "#src/project/index.js";
import {
  createManagedWorktreeService,
  createWorktreeRemovalGate,
  IManagedWorktreeService,
} from "#src/managed-worktree-tasks/index.js";
export { createLegacySingleRootProjectService } from "#src/project/index.js";
import { createAppControlService } from "#src/app-control/index.js";
import {
  createAppControlDiscoveryDirectory,
  type AppControlDiscoveryConnection,
} from "#src/app-control/discovery-directory.js";
import type {
  AppControlNavigationPort,
  AppControlService,
  AppControlServiceHandle,
} from "#src/app-control/contract.js";
export type {
  AppControlNavigationPort,
  AppControlBinding,
  AppControlServiceHandle,
} from "#src/app-control/contract.js";
export { createRemoteProjectService } from "#src/remote-projects/index.js";
import { getPixCodeDataRootDir as projectDataRoot } from "#src/paths.js";
import { getDataBaseDir } from "#src/paths.js";
import { createGitWorktreeRepo } from "#src/git/managed-worktree/index.js";
import { createGitCommandProvider } from "#src/git/providers/gitCommandProvider.js";
import { HOST_WORKTREE_COMMAND } from "#src/pixcode-agent/pixcodeAgent.js";
import { createTaskGroupService, ITaskGroupService, groupTaskKey } from "#src/task-groups/index.js";
import { IGenUiService } from "./gen-ui/contract.js";
import { createGenUiService } from "./gen-ui/node.js";
// import { channelReplyHostRequestSchema, channelReplyResultSchema } from "@pixcode/shared";
/* eslint-disable max-lines -- host process service registration and startup assembly require centralized maintenance. After disassembly, it will be more difficult to track the dependency injection sequence. */
// Node.js service implementations — NOT safe to import in browser code
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { prependPathEntries } from "#src/runtime-tools/runtimeToolResolver.js";
import {
  createNodeProviderRuntimePathEnv,
  NodeModelSelectionConfigRepository,
  PERSONAL_PROVIDER_CONFIG_FILE_NAME,
} from "@pixcode/provider-node";
import { getAppConfigDir as resolveAppConfigDir, getCredentialsFilePath } from "./paths.js";
import {
  createSystemCredentialCipher,
  createServerCredentialCipher,
  type CredentialCipher,
} from "@pixcode/shared/credential-security";
import {
  createHasExistingLocalTask,
  hasAnyAgentSessionRow,
  resolveAgentSessionDbPath,
} from "./onboarding/localUsageEvidence.js";
import {
  buildLocalMediaPreviewUrl,
  OAUTH_SESSION_REVISION_KEY,
  type DynamicWorkflowMode,
  type ProviderProvisioningSourceTrigger,
  toBearerAuthorization,
  PIXCODE_CLIENT_LANGUAGE_ENV,
} from "@pixcode/shared";

export {
  materializePixCodeBuiltinProviderConfig,
  PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV,
} from "@pixcode/provider-node";
import { randomUUID } from "node:crypto";
import { getAppConfigDir as getContentAppConfigDir } from "#src/paths.js";
import { ICloudContentService } from "#src/cloud-content/cloudContent.js";
import { createCloudContentService } from "#src/cloud-content/cloudContentService.js";
import { IMarketingTouchService } from "#src/marketing-touch/marketingTouch.js";
import { createMarketingTouchService } from "#src/marketing-touch/marketingTouchService.js";
import { IVoiceInputService } from "#src/voice-input/contract.js";
import { createVoiceInputService } from "#src/voice-input/voiceInputService.js";
import { createMarketingAssetRegistry } from "#src/marketing-touch/marketingAssetRegistry.js";
import type { IChannel } from "@pixcode/rpc";
import {
  readTopicResourceFromRelay,
  validateTopicResourceFromRelay,
} from "./pixcode-agent/topicResourceRelayClient.js";
export {
  createTopicResourcePeers,
  type TopicResourcePeers,
} from "./pixcode-agent/topicResourcePeers.js";
export { createTopicResourceRelayChannel } from "./pixcode-agent/topicResourceRelayChannel.js";

export { createFileService } from "./file/fileService.js";
export {
  attributeHostProcessTree,
  createProcessResourceSampler,
  createProcessResourceTableReader,
  type HostResourceUsageAgent,
  type ProcessResourceSample,
  type ProcessResourceSampler,
} from "./process/processResourceSampler.js";
export { createMediaPreviewService } from "./media-preview/mediaPreview.js";
export { createContentBundleCache } from "#src/cloud-content/contentBundleCache.js";
export type { ContentBundle } from "#src/cloud-content/contentBundleCache.js";
export type { CreateFileServiceOptions } from "./file/fileService.js";
export {
  defaultWorkspaceFileSearchFilter,
  type WorkspaceFileSearchDecision,
  type WorkspaceFileSearchEntry,
  type WorkspaceFileSearchFilter,
} from "./file/workspaceFileMentionFilter.js";
export {
  createFsFaultInjector,
  getProcessFsFaultInjector,
  maybeThrowInjectedFsFault,
  parseFsFaultRulesFromEnvValue,
  resetProcessFsFaultInjectorForTests,
  setFsFaultInjectorForTests,
  PIXCODE_E2E_FS_FAULTS_ALLOW_ENV,
  PIXCODE_E2E_FS_FAULTS_ENV,
} from "./fs/fsFaultInjection.js";
export type {
  FsFaultCheckInput,
  FsFaultHit,
  FsFaultInjector,
  FsFaultOperation,
  FsFaultRuleConfig,
  InjectedFsFaultError,
} from "./fs/fsFaultInjection.js";
// config.json "strict read + reread before writing + atomic replacement (0600)" shared by multiple writers (also used by the main process MCP settings page).
export {
  JsonObjectFileUnreadableError,
  readJsonObjectFileForUpdate,
  updateJsonObjectFile,
} from "./fs/atomicFileUtils.js";
export {
  setDataBaseDir,
  getDataBaseDir,
  getPixCodeDataRootDir,
  getConversationWorkspaceDir,
  getAppConfigDir,
  getCredentialsFilePath,
  getExportLogStageDir,
  getExportLogDir,
  getFeedbackRootDir,
  getFeedbackAttachmentDir,
  getFeedbackLogArchiveDir,
  getGitCheckpointIndexRootDir,
  copyDataDirectory,
  validateDataBaseDirTarget,
  PIXCODE_WINDOWS_APP_INSTALL_DIR_ENV,
} from "./paths.js";
export { createGitService } from "./git/gitService.js";
export { GitCommitMessageGenerator } from "./git/gitCommitMessageGenerator.js";
export { createGitCheckpointService } from "./git/gitCheckpointService.js";
export { createSystemService } from "./system/systemService.js";
export { listSSHConfigAliasesFromLocalConfig } from "./system/sshConfigAlias.js";
export { createTerminalService } from "./terminal/terminalService.js";
export {
  createSettingService,
  createSettingServiceWithMigrations,
} from "./setting/settingService.js";
export { createCredentialService } from "./credential/credentialService.js";
export { createBroadcastService } from "./broadcast/broadcastService.js";
export { createPixCodeAgentService } from "./pixcode-agent/pixcodeAgentService.js";
export type {
  PluginUserOptionsReader,
  PixCodeAgentPluginUserOptionsResult,
  PixCodeAgentReadPluginUserOptionsParams,
} from "./pixcode-agent/pluginHostQueriesClient.js";
export { createPixCodeTaskServiceAdapter } from "./pixcode-agent/pixcodeTaskServiceAdapter.js";
export { createPixCodeSessionService } from "./pixcode-session/pixcodeSessionService.js";
export {
  resolveDefaultPixCodeAgentCommand,
  PixCodeAgentProcessManager,
} from "./pixcode-agent/pixcodeAgentProcessManager.js";
export type {
  PixCodeAgentCommand,
  PixCodeAgentCommandResolver,
  PixCodeAgentCommandResolverContext,
  PixCodeAgentProcessManagerOptions,
} from "./pixcode-agent/pixcodeAgentProcessManager.js";
export { PixCodeProtocolClient } from "./pixcode-agent/pixcodeProtocolClient.js";
export type { PixCodeProtocolTransport } from "./pixcode-agent/pixcodeProtocolTransport.js";
export { PixCodeStdioTransport } from "./pixcode-agent/pixcodeStdioTransport.js";
export {
  getPixCodeStdioTapDevLogDir,
  readPixCodeStdioTapDevState,
  setPixCodeStdioTapDevEnabled,
} from "./pixcode-agent/pixcodeStdioTapDevConfig.js";
export type { PixCodeStdioTapDevState } from "@pixcode/shared";
export {
  createCuaHelperInstaller,
  requestHelperAccessibilityPermissionViaLaunchServices,
  requestHelperScreenRecordingPermissionViaLaunchServices,
} from "./cua-permission-broker/index.js";
export {
  canonicalizeCuaHelperInstallerOptions,
  createCanonicalCuaHelperInstaller,
  normalizeCuaHelperArch,
  normalizeCuaHelperArchs,
} from "./cua-permission-broker/cuaHelperInstaller.js";
export type {
  CuaHelperInstaller,
  CuaHelperInstallerOptions,
} from "./cua-permission-broker/index.js";
export { createProjectWorkspaceNavigation } from "#src/project-workspace-navigation/index.js";
export { createBotsService } from "./bots/botsService.js";
export { createFileWatcherService } from "./fileWatcher/fileWatcherService.js";
export { createOAuthService } from "./oauth/oauthService.js";
export { createOAuthProviderLogoutHandler } from "./oauth/oauthProviderLogout.js";
export { OAuthCredentialRepo } from "./oauth/repo/oauthCredentialRepo.js";
export { createTelemetryCore, ensureTelemetryDeviceMid } from "./telemetry/telemetryCore.js";
export type { EnsureTelemetryDeviceMidOptions } from "./telemetry/telemetryCore.js";
export type { AccountRequestAuthResolver } from "./model-provider/accountProviderRequestAuthService.js";
export { createAccountProviderCredentialStore } from "./model-provider/accountProviderCredentialStore.js";
export type {
  AccountProviderCredentialStore,
  AccountProviderCredentialStoreOptions,
} from "./model-provider/accountProviderCredentialStore.js";
export { importLegacyPersonalProviderConfig } from "./model-provider/legacyPersonalProviderConfigImporter.js";
export {
  createAccountProviderConfigSource,
  createAccountProviderConnectionResolver,
  createCodingPlanFamilyAvailabilityResolver,
  resolveCurrentAccountAccess,
} from "./model-provider/accountProviderConnectionResolver.js";
export { bindAccountProviderInvalidation } from "./model-provider/accountProviderInvalidation.js";
export type {
  AccountProviderConfigSourceOptions,
  AccountProviderConnectionResolverOptions,
  AccountProviderConnectionSettings,
  AccountProviderFamilyAvailabilityInput,
  AccountProviderFamilyAvailabilityResolver,
  CodingPlanFamilyAvailabilityResolverOptions,
} from "./model-provider/accountProviderConnectionResolver.js";
export {
  createProviderConfigRuntime,
  ProviderConfigRuntime,
} from "./model-provider/providerConfigRuntime.js";
export type { ProviderConfigRuntimeOptions } from "./model-provider/providerConfigRuntime.js";
export {
  createProviderRuntime,
  createProviderRuntimeFromConfigRuntime,
  EmptyAccountProviderConfigSource,
  ProviderRuntime,
} from "./model-provider/providerRuntime.js";
export type {
  ProviderRuntimeDependencies,
  ProviderRuntimeOptions,
} from "./model-provider/providerRuntime.js";
export {
  createProviderProvisioningSource,
  listProviderProvisioningCredentialKeys,
  type ProviderProvisioningSource,
  type ProviderProvisioningSourceOptions,
} from "./model-provider/providerProvisioningSource.js";
export {
  createProviderProvisioningTarget,
  type ProviderProvisioningTargetOptions,
} from "./model-provider/providerProvisioningTarget.js";
export {
  createModelSelectionService,
  createProviderSettingsService,
  IModelSelectionService,
  IProviderSettingsService,
} from "./model-provider/providerFacadeServices.js";
export { createAccountRequestAuthService } from "./model-provider/accountRequestAuthService.js";
export type { IAccountRequestAuthService } from "./model-provider/accountRequestAuthService.js";
export { createAccountProviderRequestAuthService } from "./model-provider/accountProviderRequestAuthService.js";
export {
  resolveAccountTeamPlanRuntimeApiKey,
  resolveAccountTeamPlanRuntimeMaterial,
} from "./model-provider/accountProviderTeamPlanRequestKey.js";
export { createAccountProjectTokenClient } from "./model-provider/accountProjectTokenClient.js";
export { createAccountProviderCredentialService } from "./model-provider/accountProviderCredentialService.js";
export { createSourceServerWorkspaceService } from "./source-server-workspace/sourceServerWorkspaceService.js";
export {
  SourceServerWorkspaceIdentityChannelServer,
  SourceServerWorkspaceIdentityMapper,
} from "./source-server-workspace/sourceServerWorkspaceIdentityChannelServer.js";
export {
  SourceServerWorkspaceAliasRepo,
  SourceServerWorkspaceIdentityConflictError,
} from "./session/sourceServerWorkspaceAliasRepo.js";
export { migrateControllerRemoteWorkspaceIdentity } from "./session/controllerRemoteIdentityMigration.js";
export type {
  ControllerRemoteIdentityMigrationOptions,
  ControllerRemoteIdentityMigrationReport,
} from "./session/controllerRemoteIdentityMigration.js";
export { createUsageStatsService } from "./usage-stats/usageStatsService.js";
// Storage: service and adapters factory; desktop host is responsible for assembly (Worker runner is in the desktop package)
export { createStorageService } from "./storage/app/storageService.js";
// The assembler and the factory obtain the type at the same entrance to avoid desktop main as the service interface and then refer to the browser entrance.
export type { IStorageService } from "./storage/contract.js";
export type {
  FsCleanerPort as StorageFsCleanerPort,
  RootsResolverPort as StorageRootsResolverPort,
  ScanRunnerPort as StorageScanRunnerPort,
  StorageScanProgress,
  StorageScanRunRequest,
} from "./storage/app/ports.js";
export { createFsStorageCleaner } from "./storage/adapters/fsCleaner.js";
export {
  createStorageRootsResolver,
  resolveStorageRoots,
} from "./storage/adapters/rootsResolver.js";
export { createFsVolumeProbe } from "./storage/adapters/volumeProbe.js";
export { runStorageScan } from "./storage/adapters/inProcessScanRunner.js";
export { createCodingPlanSubscriptionService } from "./coding-plan-subscription/codingPlanSubscriptionService.js";
export { createClientConfigService } from "./client-config/clientConfigService.js";
export { createClientScenesService } from "./client-scenes/clientScenesService.js";
export { createSkillsService } from "./skills/skillsService.js";
export { createSkillSyncService } from "./skill-sync/skillSyncService.js";
export { createDeviceSyncStateService, createUserConfigSyncService } from "./data-sync/node.js";
export { createHostProviderProvisioningStatus } from "./provider-provisioning-status/node.js";
export { createWindowHostExtensions, type WindowHostExtensions } from "./extensions/node.js";
export { createMcpSyncService } from "./mcp-sync/mcpSyncService.js";
export { createPluginSyncService } from "./plugin-sync/pluginSyncService.js";
export { createPluginsService } from "./plugins/pluginsService.js";
export { createPluginManagementService } from "./plugins/pluginManagementService.js";
export { createSubagentsService } from "./subagents/subagentsService.js";
export { createCommandsService } from "./commands/commandsService.js";
export { createHooksService } from "./hooks/hooksService.js";
export { createMemoryService } from "./memory/memoryService.js";
export { createOutputStyleService } from "./output-style/outputStyleService.js";
export { createSettingsSyncService } from "./settings-sync/settingsSyncService.js";
export { createFeedbackDiagnosticArchive } from "./feedback/feedbackLogArchive.js";
export { createFeedbackService } from "./feedback/feedbackService.js";
export type { CreateFeedbackServiceOptions } from "./feedback/feedbackService.js";
export { createLocalPromptAttachmentTransferService } from "./prompt-attachment-transfer/promptAttachmentTransferService.js";
export {
  createLocalConversationShareArtifactSource,
  createRemoteConversationShareArtifactSource,
} from "./conversation-share/conversationShareArtifactSource.js";
export { createNodeApiClient, NodeApiClient } from "./providers/api/nodeApiClient.js";
export {
  createHostApiNetworkTransport,
  type HostApiNetworkTransport,
} from "./providers/api/nodeApiNetwork.js";
export {
  buildRuntimeProcessEnvPatch,
  captureLoginShellEnvSnapshot,
  normalizeRuntimeProcessEnv,
  prepareRuntimeProcessEnvPatch,
} from "./runtime-tools/runtimeCommandEnv.js";

// Scheduled task management and scheduler share the same set of node-only storage and cron semantics.
export {
  AutomationRepo,
  DISPATCH_RETRY_BASE_MS,
  DISPATCH_RETRY_CAP_MS,
  DISPATCH_MAX_ATTEMPTS,
  CLAIM_STALE_MS,
  computeRetryAt,
} from "./session/automationRepo.js";
export { AutomationService, InvalidCronExprError } from "./session/automationService.js";
// The idle tasks and automation are in the same database but in different tables; types/constants are all independent.
export { OffPeakTaskRepo, OFF_PEAK_CLAIM_STALE_MS } from "./session/offPeakTaskRepo.js";
// Host domain final state backfill files_changed reuses existing task diff summary.
export { buildTaskChangeSummary } from "./session/taskChangeSummary.js";
export { OffPeakTaskService } from "./session/offPeakTaskService.js";
export { IOffPeakTaskService } from "./session/offPeakTask.js";
export { IHighspeedCardService } from "./highspeed/highspeedCard.js";
export { createOffPeakServerClient, OffPeakServerError } from "./session/offPeakServerClient.js";
export { isOffPeakMockEnabled, startOffPeakMockGateway } from "./session/offPeakMockGateway.js";
export {
  buildOffPeakRequestAuth,
  createOffPeakOriginResolver,
  resolveOffPeakCredentials,
  resolveOffPeakCodingPlanSupport,
  resolveOffPeakMockUpstream,
  OffPeakCodingPlanUnavailableError,
  OffPeakCredentialsUnavailableError,
  OffPeakModelUnavailableError,
  OffPeakPermanentDispatchError,
} from "./session/offPeakRuntimeModel.js";
export { createServiceLogger } from "./logger/serviceLogger.js";
export {
  buildOfficialMcpAuthHeaders,
  createOfficialMcpAuthHeadersResolver,
  resolveOfficialMcpCredentials,
} from "./official-mcp/officialMcpCredentials.js";
export {
  computeAutomationNextRunAt,
  computeNextRunAt,
  computeScheduleRuleNextRunAt,
  isOneShotAutomation,
  isValidCronExpr,
} from "./session/automationCron.js";

import {
  buildServerRemoteWorkspaceIdentity,
  DEFAULT_APP_TOOL_SEARCH_MODE,
  remoteHostIdFromWorkspaceIdentity,
} from "@pixcode/shared";
import { SourceServerWorkspaceAliasRepo } from "./session/sourceServerWorkspaceAliasRepo.js";
import { SourceServerWorkspaceIdentityMapper } from "./source-server-workspace/sourceServerWorkspaceIdentityChannelServer.js";
import { ServiceCollection } from "./collection.js";
import { IFileService } from "./file/file.js";
import { IMediaPreviewService } from "./media-preview/mediaPreview.js";
import { IGitService } from "./git/git.js";
import { IGitCheckpointService } from "./git/gitCheckpoint.js";
import { ISystemService } from "./system/system.js";
import { ITerminalService } from "./terminal/terminal.js";
import { ISettingService } from "./setting/setting.js";
import { IOnboardingRecordService } from "./onboarding/onboardingRecord.js";
import { ICredentialService } from "./credential/credential.js";
import { IBroadcastService } from "./broadcast/broadcast.js";
import { IPixCodeTaskService } from "./session/pixcodeTaskService.js";
import { IPixCodeAgentService } from "./pixcode-agent/pixcodeAgent.js";
import type { CuaOperationStateReporter } from "./pixcode-agent/cuaOperationTurnTracker.js";
import { IPixCodeSessionService } from "./pixcode-session/pixcodeSession.js";
import {
  createUnsupportedConversationShareService,
  IConversationShareService,
  type IConversationShareService as IConversationShareServiceType,
} from "./conversation-share/conversationShare.js";
import {
  ConversationShareService,
  conversationShareConnectionScopeFactory,
} from "./conversation-share/conversationShareService.js";
import { createLocalConversationShareArtifactSource } from "./conversation-share/conversationShareArtifactSource.js";
import { ConversationShareHttpClient } from "./conversation-share/conversationShareHttpClient.js";
import { IBotsService } from "./bots/bots.js";
import { IFileWatcherService } from "./fileWatcher/fileWatcher.js";
import { IOAuthService } from "./oauth/oauth.js";
import { ISourceServerWorkspaceService } from "./source-server-workspace/sourceServerWorkspace.js";
import { IUsageStatsService } from "./usage-stats/usageStats.js";
import { ICodingPlanSubscriptionService } from "./coding-plan-subscription/codingPlanSubscription.js";
import { IClientScenesService } from "./client-scenes/clientScenes.js";
import { ISkillsService } from "./skills/skills.js";
import { ISkillSyncService } from "./skill-sync/skillSync.js";
import { IMcpSyncService } from "./mcp-sync/mcpSync.js";
import { IPluginSyncService } from "./plugin-sync/pluginSync.js";
import { IUserConfigSyncService } from "./data-sync/contract.js";
import { createUserConfigSyncService } from "./data-sync/userConfigSyncService.js";
import { IPluginsService } from "./plugins/plugins.js";
import { IPluginManagementService } from "./plugins/pluginManagement.js";
import { ISubagentsService } from "./subagents/subagents.js";
import { ICommandsService } from "./commands/commands.js";
import { IHooksService } from "./hooks/hooks.js";
import { IMemoryService } from "./memory/memory.js";
import { IOutputStyleService } from "./output-style/outputStyle.js";
import { ISettingsSyncService } from "./settings-sync/settingsSync.js";
import { IFeedbackService } from "./feedback/feedback.js";
import { IPromptAttachmentTransferService } from "./prompt-attachment-transfer/promptAttachmentTransfer.js";
import { createFileService } from "./file/fileService.js";
import { createMediaPreviewService } from "./media-preview/mediaPreview.js";
import type { WorkspaceFileSearchFilter } from "./file/workspaceFileMentionFilter.js";
import { createGitService } from "./git/gitService.js";
import { GitCommitMessageGenerator } from "./git/gitCommitMessageGenerator.js";
import { createGitCheckpointService } from "./git/gitCheckpointService.js";
import { getWorkspaceCheckpointDirectory } from "./git/repo/gitCheckpointStore.js";
import { createSystemService } from "./system/systemService.js";
import { createTerminalService } from "./terminal/terminalService.js";
import {
  createSettingService,
  createSettingServiceWithMigrations,
} from "./setting/settingService.js";
import { createOnboardingRecordService } from "./onboarding/onboardingRecordService.js";
import { createLegacyTeamOrganizationResolver } from "./model-provider/legacyTeamOrganizationResolver.js";
import { createObservableSettingService } from "./setting/observableSettingService.js";
import { createCredentialService } from "./credential/credentialService.js";
import { createBroadcastService } from "./broadcast/broadcastService.js";
import {
  createPixCodeAgentService,
  getInProcessPluginUserOptionsReader,
} from "./pixcode-agent/pixcodeAgentService.js";
import type { PluginUserOptionsReader } from "./pixcode-agent/pluginHostQueriesClient.js";
import type { PixCodeAgentCommandResolver } from "./pixcode-agent/pixcodeAgentProcessManager.js";
import { buildAgentTelemetrySpawnEnv } from "./pixcode-agent/agentTelemetryEnv.js";
import { resolvePixCodeAgentPresentationSurface } from "./pixcode-agent/pixcodeAgentPresentationSurface.js";
import { createPixCodeTaskServiceAdapter } from "./pixcode-agent/pixcodeTaskServiceAdapter.js";
import { createPixCodeSessionService } from "./pixcode-session/pixcodeSessionService.js";
import { createPixCodeTaskIndexSyncer } from "./pixcode-agent/pixcodeTaskIndexSyncer.js";
import { TaskIndexRepo } from "./session/taskIndexRepo.js";
import { AutomationRepo } from "#src/session/automationRepo.js";
import type { AppSettings } from "@pixcode/shared";
import { createBotsService } from "./bots/botsService.js";
import { BotsRepo } from "#src/bots/repo.js";
import {
  createBotProjectRuntime,
  type BotProjectConnection,
} from "#src/bot-project-runtime/index.js";
export type { BotProjectConnection } from "#src/bot-project-runtime/contract.js";
import type { SessionMessageSendRequested } from "#src/session/sessionMailbox.js";
import { createFileWatcherService } from "./fileWatcher/fileWatcherService.js";
import { createOAuthService } from "./oauth/oauthService.js";
import {
  isOAuthBusinessRequest,
  resolveOAuthBusinessCredentialValidationRequest,
  isCurrentOAuthCredentialRequest,
  resolveAssociatedOAuthCredentialRequest,
} from "#src/oauth/oauthUnauthorizedRequest.js";
import { createOAuthProviderLogoutHandler } from "./oauth/oauthProviderLogout.js";
import { OAuthCredentialRepo } from "./oauth/repo/oauthCredentialRepo.js";
import { readLegacyPixCodeConfigProviders } from "./model-provider/legacyPixCodeConfigProviderReader.js";
import { resolveAccountTeamPlanRuntimeMaterial } from "./model-provider/accountProviderTeamPlanRequestKey.js";
import { createAccountProviderCredentialStore } from "./model-provider/accountProviderCredentialStore.js";
import { createAccountProviderCredentialService } from "./model-provider/accountProviderCredentialService.js";
import { createAccountProviderRequestAuthService } from "./model-provider/accountProviderRequestAuthService.js";
import {
  createAccountProviderConfigSource,
  createCodingPlanFamilyAvailabilityResolver,
  resolveCurrentAccountAccess,
} from "./model-provider/accountProviderConnectionResolver.js";
import { bindAccountProviderInvalidation } from "./model-provider/accountProviderInvalidation.js";
import { AccountProviderApiClient } from "./model-provider/accountProviderApiClient.js";
import { createAccountProjectTokenClient } from "./model-provider/accountProjectTokenClient.js";
import { AccountProviderApiKeyResolver } from "./model-provider/accountProviderApiKeyResolver.js";
import { createProviderConfigRuntime } from "./model-provider/providerConfigRuntime.js";
import { fetchPixCodeBuiltinRemoteRelease } from "./model-provider/pixcodeBuiltinRemoteConfig.js";
import {
  createProviderRuntimeFromConfigRuntime,
  type ProviderRuntime,
} from "./model-provider/providerRuntime.js";
import {
  IModelSelectionService,
  IProviderSettingsService,
} from "./model-provider/providerFacadeServices.js";
import { createProviderSettingsConnectivityTester } from "./model-provider/providerSettingsConnectivity.js";
import {
  createProviderProvisioningSource,
  listProviderProvisioningCredentialKeys,
  PROVIDER_PROVISIONING_OAUTH_CREDENTIAL_KEYS,
  type ProviderProvisioningSource,
} from "./model-provider/providerProvisioningSource.js";
import { createProviderProvisioningTarget } from "./model-provider/providerProvisioningTarget.js";
import { IProviderProvisioningTargetService } from "./model-provider/providerProvisioning.js";
import { buildOffPeakModelSelectionView } from "./model-provider/offPeakModelSelectionView.js";
import { resolveClientConfigPlatform } from "./runtime-tools/clientPlatform.js";
import {
  createAccountRequestAuthService,
  type IAccountRequestAuthService,
} from "./model-provider/accountRequestAuthService.js";
import { createSourceServerWorkspaceService } from "./source-server-workspace/sourceServerWorkspaceService.js";
import { createUsageStatsService } from "./usage-stats/usageStatsService.js";
import { createCodingPlanSubscriptionService } from "./coding-plan-subscription/codingPlanSubscriptionService.js";
import { createClientConfigService } from "./client-config/clientConfigService.js";
import { IClientConfigService } from "./client-config/clientConfig.js";
import { createClientScenesService } from "./client-scenes/clientScenesService.js";
import { createSkillsService } from "./skills/skillsService.js";
import { createSkillSyncService } from "./skill-sync/skillSyncService.js";
import { createMcpSyncService } from "./mcp-sync/mcpSyncService.js";
import {
  IPluginUiAppToolsService,
  IPluginUiSamplingService,
  createPluginUiSamplingService,
  IPluginUiBridgeService,
  createPluginUiAppToolsService,
  createPluginUiBridgeService,
} from "./plugin-ui-bridge/index.js";
import type { PluginSandboxHandle, PluginSandboxRegisterInput } from "@pixcode/shared/mcp-apps";
import { createPluginSyncService } from "./plugin-sync/pluginSyncService.js";
import { createPluginsService } from "./plugins/pluginsService.js";
import { createPluginManagementService } from "./plugins/pluginManagementService.js";
import { createSubagentsService } from "./subagents/subagentsService.js";
import { createCommandsService } from "./commands/commandsService.js";
import { createHooksService } from "./hooks/hooksService.js";
import { createMemoryService } from "./memory/memoryService.js";
import { createOutputStyleService } from "./output-style/outputStyleService.js";
import { createSettingsSyncService } from "./settings-sync/settingsSyncService.js";
import {
  createFeedbackService,
  type CreateFeedbackServiceOptions,
} from "./feedback/feedbackService.js";
import { createLocalPromptAttachmentTransferService } from "./prompt-attachment-transfer/promptAttachmentTransferService.js";
import { createNodeApiClient } from "./providers/api/nodeApiClient.js";
import {
  createHostApiNetworkTransport,
  type HostApiNetworkTransport,
} from "./providers/api/nodeApiNetwork.js";
import type {
  RuntimeProcessLifecycleReporter,
  RuntimeTaskReporter,
} from "#src/process/runtimeProcessLifecycle.js";
import { initializeRuntimeProcessEnv } from "./runtime-tools/runtimeCommandEnv.js";
import {
  buildAgentEndpointOriginEnv,
  buildAgentRuntimeEnv,
} from "./runtime-tools/agentProxyEnv.js";
import { ensureAppCaCert } from "./runtime-tools/appCaCert.js";
import {
  buildHelperOpenArgs,
  isCuaLocalDevelopmentRuntime,
} from "@pixcode/pixcode-cua/broker/server";
import { createServiceLogger, type ServiceLogger } from "#src/logger/serviceLogger.js";
import { ensureTelemetryDeviceMid } from "#src/telemetry/telemetryCore.js";
import { IOffPeakTaskService } from "./session/offPeakTask.js";
import type { HighspeedMockScenario } from "@pixcode/shared";
import { IHighspeedCardService } from "./highspeed/highspeedCard.js";
import {
  buildHighspeedCodingPlanAuthHeaders,
  HighspeedCardService,
  createHighspeedHttpTransport,
} from "./highspeed/highspeedCardService.js";
import { createHighspeedMockTransport } from "./highspeed/highspeedMockTransport.js";
import { OffPeakTaskService } from "./session/offPeakTaskService.js";
import { OffPeakTaskRepo } from "./session/offPeakTaskRepo.js";
import { createOffPeakServerClient } from "./session/offPeakServerClient.js";
import {
  buildOffPeakRequestAuth,
  createOffPeakOriginResolver,
  resolveOffPeakCredentials,
  resolveOffPeakCodingPlanSupport,
  resolveOffPeakMockUpstream,
} from "./session/offPeakRuntimeModel.js";
import {
  createOfficialMcpAuthHeadersResolver,
  resolveOfficialMcpCredentials,
} from "./official-mcp/officialMcpCredentials.js";
import {
  createOfficialMcpTrustedOriginRegistry,
  OFFICIAL_MCP_DEV_TRUSTED_ORIGINS_ENV,
} from "@pixcode/shared";
import {
  BROKER_SOCKET_ENV,
  BROKER_UNAVAILABLE_ENV,
  createCuaPipSessionService,
  createCuaProductMcpServerResolver,
  createProductCuaHelperHost,
  CuaHelperLifecycleManager,
  ICuaPermissionService,
  ICuaPipSessionService,
  isOfficialCuaPluginEnabledForWorkspace,
  isPotentialPixCodeCuaAgentMcpServer,
  isScreenCaptureProbeSuccess,
  reapOrphanedHelpers,
  resolveStandaloneStatusLaunchAppPath,
  shouldRunCuaScreenCaptureProbe,
  type CuaHelperHost,
  type CuaHelperTransportRestartOptions,
  type CuaHelperTransportRestartResult,
  type ManagedCuaProductHelperHost,
  type CuaProductMcpServerResolver,
  type CuaProductMcpServerResolverContext,
  type CuaPermissionRestartOptions,
  type CuaPermissionRestartResult,
  type CuaPermissionState,
  type CuaPermissionStatusQueryOptions,
  type CuaPermissionStatusResult,
} from "#src/cua-permission-broker/index.js";
import {
  resolveWindowsCuaRuntime,
  WindowsCuaDevRuntimeResolutionError,
  type WindowsCuaRuntime,
} from "#src/cua-permission-broker/windowsCuaDevRuntime.js";
import { createCanonicalCuaHelperInstaller } from "./cua-permission-broker/cuaHelperInstaller.js";
import { WindowsCuaHelperHost } from "#src/cua-permission-broker/windowsCuaDevHelperHost.js";
import {
  getStableCuaPipeName,
  resolveStableCuaWinRecipe,
} from "#src/cua-permission-broker/stableCuaTransport.js";
import { HELPER_APP_NAME } from "@pixcode/pixcode-cua/broker/helperConstants";
import { resolveBrokerSocketPath } from "@pixcode/pixcode-cua/broker/socketPath";
import {
  DEFAULT_PIXCODE_MODEL_CONTEXT_BUDGET_STRATEGY,
  PIXCODE_JWT_INVALID_BROADCAST_CHANNEL,
  formatLogPrefix,
  isCredentialDecryptError,
  isBuiltinOAuthProvider,
  isStartPlanModelProviderId,
  OFF_PEAK_PROVIDER_IDS,
  type ProviderFamilyDomain,
  type OAuthAccountAvailability,
  type ServiceAuthorityMode,
  resolveRuntimePixCodeEndpointOrigin,
  resolveSafeTelemetryHostname,
  type BrowserBackendDescriptor,
  type BrowserClientMode,
  type BrowserCommand,
  isPixCodeCuaMcpCommand,
  isPixCodeCuaMcpPackageArg,
  isPixCodeCuaInternalFeatureEnabled,
  PIXCODE_CUA_PLUGIN_AUTHORITY_ENV_KEY,
  type PixCodeAutomation,
  type PixCodeAutomationRun,
  getCapturedPixCodeAgentTelemetryEnv,
  PIXCODE_DESKTOP_CONTEXT_PROMPT_ENABLED_ENV,
  pixcodeAccountAccessSchema,
  pixcodeProviderAccountAccessSchema,
  PIXCODE_VERSION,
  PIXCODE_ENV,
  buildRuntimePixCodeApiUrl,
} from "@pixcode/shared";

// These conversation-share implementations rely on the Node file system; only exposed through @pixcode/services/node,
// Prevent the browser-safe root entry from bringing node:* dependencies into the renderer.
export {
  ConversationShareService,
  ConversationShareHttpClient,
  conversationShareConnectionScopeFactory,
};

import { createPluginUiAccountBindings } from "./plugin-ui-bridge/instanceAccounts.js";
interface ServiceWithDisposeAll {
  disposeAll: () => void;
}

interface ServiceWithDisposeAllAndWait {
  disposeAllAndWait: () => Promise<void>;
}

// Bug A: the Helper's first cold launch (large Node SEA + first-time Gatekeeper/notarization
// assessment) routinely exceeds the old 5s health budget; warm it is <1s. Give the cold path
// plenty of headroom.
const CUA_HELPER_HEALTH_TIMEOUT_MS = 30_000;

type DefaultCuaProductHelper = {
  host: ManagedCuaProductHelperHost;
  macPermissionHost?: CuaHelperHost;
  resolver: CuaProductMcpServerResolver;
};

type ManagedDefaultCuaProductHelper = {
  helper: DefaultCuaProductHelper;
  seedContext?: CuaProductMcpServerResolverContext;
};

function hasDisposeAll(instance: unknown): instance is ServiceWithDisposeAll {
  return (
    typeof instance === "object" &&
    instance !== null &&
    "disposeAll" in instance &&
    typeof (instance as { disposeAll?: unknown }).disposeAll === "function"
  );
}

function hasDisposeAllAndWait(instance: unknown): instance is ServiceWithDisposeAllAndWait {
  return (
    typeof instance === "object" &&
    instance !== null &&
    typeof (instance as { disposeAllAndWait?: unknown }).disposeAllAndWait === "function"
  );
}

interface ManagedCuaHelperHostDispose {
  stop(): Promise<void>;
}

// The default Computer Use Helper is a long-life independent TCC authorization process (supports broker socket + Accessibility/Screen Recording).
// It is not an IPC service and does not enter the disposeAll list of ServiceCollection, but it must be explicitly terminated when the host is released, otherwise it will be
// Authorized principals persist and even arise when services are rebuilt → Multi-instance/orphan/privileged principal leaks. Used to bind with ServiceCollection
// WeakMap side table registration, uniform termination when dispose (best-effort, does not block other resource recycling).
const managedCuaHelperHosts = new WeakMap<ServiceCollection, ManagedCuaHelperHostDispose>();
const providerRuntimes = new WeakMap<ServiceCollection, ProviderRuntime>();
const providerProvisioningSources = new WeakMap<ServiceCollection, ProviderProvisioningSource>();
const providerProvisioningTriggerDisposers = new WeakMap<
  ServiceCollection,
  readonly (() => void)[]
>();
// The automatic archiving scheduled scanner is not an IPC service. When the services are released, the timer is stopped and the monitoring is set.
const taskAutoArchiveDisposers = new WeakMap<ServiceCollection, () => void>();
// TaskIndexRepo / OffPeakTaskRepo, etc. each hold the connection handle of tasks-index.sqlite;
// The dispose chain must be closed uniformly: hanging handles on Windows will cause the host to recycle the temporary directory rm and hit EBUSY
// (stdioDesktopPresentationSurface single test stable recurrence), Linux's unlink-while-open semantics mask the leak.
// Like other side tables, it is registered by ServiceCollection and closed uniformly when dispose.
const sharedSqliteRepos = new WeakMap<ServiceCollection, ReadonlyArray<{ close(): void }>>();
const accountRequestAuthServices = new WeakMap<ServiceCollection, IAccountRequestAuthService>();
export type OffPeakRequestAuthBuilder = (
  ticketId: string,
) => Promise<{ apiKey: string; headers: Record<string, string>; accountScope?: string }>;
const offPeakRequestAuthBuilders = new WeakMap<ServiceCollection, OffPeakRequestAuthBuilder>();

/** Local Host in-process capabilities; not exposed to the generic RPC Channel with ServiceCollection. */
export function getAccountRequestAuthService(
  services: ServiceCollection,
): IAccountRequestAuthService | undefined {
  return accountRequestAuthServices.get(services);
}

/** Provisioning Source within the Local Host process; does not expose credentials to the Renderer via generic RPC. */
export function getProviderProvisioningSource(
  services: ServiceCollection,
): ProviderProvisioningSource | undefined {
  return providerProvisioningSources.get(services);
}

/** Local Host private idle request authentication device; reuses formal Registry/Account Access resolution without entering RPC. */
export function getOffPeakRequestAuthBuilder(
  services: ServiceCollection,
): OffPeakRequestAuthBuilder | undefined {
  return offPeakRequestAuthBuilders.get(services);
}

const pluginUserOptionsReaders = new WeakMap<ServiceCollection, PluginUserOptionsReader>();

/**
 * Local Host process: Extend settings ability to read the user layer valid values ​​of this plug-in (including sensitive values, docs/plugins/extension-host.md
 * §16.7). It is not registered as a service and does not hang on any service object, so it will not be exposed to any RPC channel with the ServiceCollection.
 * (Desktop Renderer, mobile phone remote control, remote workspace). Window Host hands it to the extension gateway as a dependency, and the gateway only gives it to the caller
 * own plugin. Only the collection of createLocalServices has a value; other collections return undefined (the caller treats it as "not supported").
 */
export function getPluginUserOptionsReader(
  services: ServiceCollection,
): PluginUserOptionsReader | undefined {
  return pluginUserOptionsReaders.get(services);
}
const managedHostApiNetworkTransports = new WeakMap<ServiceCollection, HostApiNetworkTransport>();

export function registerManagedCuaHelperHostForDispose(
  services: ServiceCollection,
  host: ManagedCuaHelperHostDispose,
): void {
  managedCuaHelperHosts.set(services, host);
}

export function registerHostApiNetworkTransportForDispose(
  services: ServiceCollection,
  transport: HostApiNetworkTransport,
): void {
  managedHostApiNetworkTransports.set(services, transport);
}

export function shouldEnableDefaultCuaProductHelper(
  options: {
    platform?: NodeJS.Platform;
    env?: NodeJS.ProcessEnv;
  } = {},
): boolean {
  // CUA is enabled by default with the official version (isPixCodeCuaInternalFeatureEnabled is ON by default, only explicitly 0/false/off off; 2026-08 comment correction - the old comment saying that the default off is expired). After explicitly turning it on, macOS uses the existing product Helper, and Windows uses the runtime in the installation package;
  // Both ends remain enabled on demand. When shutting down, no host is created, resources are not detected, child processes or permission prompts are not generated.
  const env = options.env ?? process.env;
  if (!isPixCodeCuaInternalFeatureEnabled(env)) return false;
  const platform = options.platform ?? process.platform;
  return platform === "darwin" || platform === "win32";
}

/**
 * Whether to create a default CUA product Helper on the current host. Computer Use Helper can only be created by the **desktop local** authority:
 * - desktop-attached-remote and standalone-server are never automatically created to avoid remote workspace in the wrong
 *   Start Helper on the host, destroying shared-host attachment and permission boundaries;
 * - No duplicate creation when resolver has been explicitly injected.
 * Whether it is enabled at the platform/environment level is determined by shouldEnableDefaultCuaProductHelper.
 */
export function shouldCreateDefaultCuaProductHelper(opts: {
  serviceAuthorityMode?: ServiceAuthorityMode;
  hasRemoteWorkspaceIdentity?: boolean;
  hasInjectedResolver: boolean;
  hasBuiltInCuaPlugin: boolean;
}): boolean {
  return (
    opts.hasBuiltInCuaPlugin &&
    opts.serviceAuthorityMode === "desktop-local" &&
    !opts.hasRemoteWorkspaceIdentity &&
    !opts.hasInjectedResolver
  );
}

export function shouldUseCuaPermissionService(opts: {
  platform?: NodeJS.Platform;
  cuaEnabled: boolean;
}): boolean {
  const platform = opts.platform ?? process.platform;
  return (platform === "darwin" || platform === "win32") && opts.cuaEnabled;
}

export function shouldRetainDefaultCuaProductHelper(): boolean {
  // The CUA switch only gates subsequent Agent admission; the created Helper is only stopped when Host/App disposes.
  return true;
}

export function shouldEnableCuaOperationStateReporter(opts: {
  serviceAuthorityMode?: ServiceAuthorityMode;
  hasReporter: boolean;
}): boolean {
  // The CUA operating state belongs to the physical desktop projection; the remote workspace/server is not allowed to project its own turn to the local screen.
  return opts.hasReporter && opts.serviceAuthorityMode === "desktop-local";
}

export async function runCuaScreenCaptureReadinessProbe(
  host: Pick<CuaHelperHost, "queryScreenCaptureProbe">,
  screenRecording: "granted" | "denied" | "unknown",
  queryOptions?: CuaPermissionStatusQueryOptions,
): Promise<boolean> {
  if (!shouldRunCuaScreenCaptureProbe(screenRecording, queryOptions)) {
    return false;
  }
  try {
    return isScreenCaptureProbeSuccess(await host.queryScreenCaptureProbe());
  } catch {
    return false;
  }
}

/**
 * The display state value of Screen Recording: give priority to the TCC true value read by the short-lived Helper, and only use the report of the resident Helper if it cannot be obtained.
 *
 * Why can’t you directly contact the resident Helper: macOS canceling Screen Recording does not take effect on **running processes**——
 * The process retains the acquired screen recording capability before exiting, and `CGPreflightScreenCaptureAccess()` also continues to return the value before cancellation.
 * Therefore, after the user turns off authorization in the system settings, the resident broker Helper will continue to report granted until it restarts.
 * The settings page then displays "Authorized"; and the next time Helper is restarted, CUA will really be unavailable.
 * The grant direction is also obsolete: the resident Helper may still report denied just after authorization.
 *
 * fail-open is intentional: the reported value will be used when preflight fails (open failure/timeout/invalid result),
 * No worse than not doing a preflight. A hard report of denied will push the authorized user into a meaningless authorization guidance.
 */
export async function resolveCuaScreenRecordingState(
  host: Pick<CuaHelperHost, "queryScreenRecordingPreflight">,
  reported: "granted" | "denied" | "unknown",
): Promise<"granted" | "denied" | "unknown"> {
  // unknown means that the CGPreflight symbol is not even obtained (before macOS 10.15). The preflight runs the same native call,
  // Changing the process will only get unknown, and it is not worth spending a cold start of LaunchServices.
  if (reported === "unknown") return reported;
  try {
    return (await host.queryScreenRecordingPreflight()) ?? reported;
  } catch {
    return reported;
  }
}

export function createDynamicCuaProductMcpServerResolver(options: {
  isPluginEnabled: (context?: CuaProductMcpServerResolverContext) => boolean;
  getResolver: (
    context?: CuaProductMcpServerResolverContext,
  ) => CuaProductMcpServerResolver | undefined | Promise<CuaProductMcpServerResolver | undefined>;
  isResolverCurrent?: (
    resolver: CuaProductMcpServerResolver,
    context?: CuaProductMcpServerResolverContext,
  ) => boolean;
}): CuaProductMcpServerResolver {
  return {
    async resolveMcpServers(servers, context) {
      if (!options.isPluginEnabled(context)) return servers;
      const resolver = await options.getResolver(context);
      if (!resolver) return servers;
      const resolved = await resolver.resolveMcpServers(servers, context);
      // delegate may cross Helper start/health await; dispose cannot put the old generation when waiting for terminal.
      // The newly injected socket/token is handed over to the late arriving Agent. Remove the CUA candidate, leaving other MCPs as is.
      return options.isResolverCurrent?.(resolver, context) === false
        ? servers?.filter((server) => !isPotentialPixCodeCuaAgentMcpServer(server))
        : resolved;
    },
    async restart() {
      // Delegate to the underlying real resolver (called by ICuaPermissionService.restartHelper via this).
      const resolver = await options.getResolver();
      if (!resolver) {
        throw new Error("PixCode Computer Use is not enabled (plugin off or not product mode).");
      }
      await resolver.restart();
    },
    async restartAfterPermissionGrant(onboardingSessionId) {
      // The restart after authorization must retain the session id in order to reuse the underlying idempotence and timing guarantees.
      const resolver = await options.getResolver();
      if (!resolver) {
        throw new Error("PixCode Computer Use is not enabled (plugin off or not product mode).");
      }
      await resolver.restartAfterPermissionGrant(onboardingSessionId);
    },
  };
}

let orphanHelperReaperHasRun = false;

type CreateDefaultCuaProductHelperOptions = {
  // Forwarded to resolver, used to determine whether there is an active turn before restart (see cuaProductMcpResolver.ts).
  // The desktop-local agent service will provide the real CUA turn status; it will fall back to false when other callers do not have this status.
  hasActiveTurn?: () => boolean;
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  resourcesPath?: string;
  arch?: NodeJS.Architecture;
  electronVersion?: string;
  resolveWindowsRuntime?: () => Promise<WindowsCuaRuntime>;
  createMacHost?: () => CuaHelperHost;
  createWindowsHost?: (runtime: WindowsCuaRuntime) => ManagedCuaProductHelperHost;
};

/**
 * Lazy parsing packaging of the Windows side Helper host: defer "parsing the installation package runtime" to the first start()/checkHealth(),
 * And cache the parsing results (including rejection).
 *
 * resolveWindowsCuaRuntime may be caused by missing-native-addon, artifact-integrity-mismatch,
 * Failed for reasons such as incompatible-runtime-manifest. If an error is only thrown to the caller without diagnostic logging, the settings page
 * The "Not Loading" status cannot explain the specific reason. So record a line with reason here
 * error log, and because rejection is cached and the log is hung on the same promise chain, repeated start() will not refresh the screen.
 * The payload is only reason/artifact/errorName/message: parsing occurs before mint token and named pipe, and naturally does not contain keys.
 */
export function createWindowsCuaHelperHost(options: {
  resolveRuntime: () => Promise<WindowsCuaRuntime>;
  createHost: (runtime: WindowsCuaRuntime) => ManagedCuaProductHelperHost;
  logger?: ServiceLogger;
}): ManagedCuaProductHelperHost {
  let host: ManagedCuaProductHelperHost | undefined;
  let resolving: Promise<ManagedCuaProductHelperHost> | undefined;
  let stopped = false;
  let lifecycleEpoch = 0;
  let stopDrain: Promise<void> | undefined;
  const logResolutionFailure = (error: unknown): void => {
    if (!options.logger) return;
    const resolutionError =
      error instanceof WindowsCuaDevRuntimeResolutionError ? error : undefined;
    const artifact = resolutionError?.artifact;
    options.logger.error(undefined, "Windows CUA Helper runtime resolution failed", {
      reason: resolutionError?.reason ?? "unknown",
      ...(artifact ? { artifact } : {}),
      errorName: error instanceof Error ? error.name : typeof error,
      message: error instanceof Error ? error.message : String(error),
    });
  };
  const assertActive = (epoch: number): void => {
    if (stopped || epoch !== lifecycleEpoch) {
      throw new Error("Windows Computer Use Helper startup stopped");
    }
  };
  const getHost = async (epoch: number): Promise<ManagedCuaProductHelperHost> => {
    assertActive(epoch);
    if (host) return host;
    resolving ??= options
      .resolveRuntime()
      // catch only wraps resolveRuntime itself: the assertionActive in then below throws a stop() race condition, not a parsing failure.
      // They cannot be mixed into the same diagnostic log.
      .catch((error: unknown) => {
        logResolutionFailure(error);
        throw error;
      })
      .then((runtime) => {
        // stop() will advance epochs synchronously. After the runtime parsing is completed, it must be checked again to prevent the orphan Helper from being constructed and started after dispose returns.
        assertActive(epoch);
        const nextHost = options.createHost(runtime);
        assertActive(epoch);
        host = nextHost;
        return nextHost;
      });
    const resolvedHost = await resolving;
    assertActive(epoch);
    return resolvedHost;
  };
  const withActiveHost = async <T>(
    operation: (activeHost: ManagedCuaProductHelperHost) => Promise<T>,
  ): Promise<T> => {
    const epoch = lifecycleEpoch;
    const activeHost = await getHost(epoch);
    assertActive(epoch);
    return operation(activeHost);
  };
  return {
    get running() {
      return host?.running ?? false;
    },
    get socketPath() {
      return host?.socketPath ?? null;
    },
    get pluginAuthority() {
      return host?.pluginAuthority ?? null;
    },
    async start() {
      return withActiveHost((activeHost) => activeHost.start());
    },
    async checkHealth(timeoutMs?: number) {
      return withActiveHost((activeHost) => activeHost.checkHealth(timeoutMs));
    },
    async waitForTransport(timeoutMs?: number) {
      return withActiveHost((activeHost) => {
        if (!activeHost.waitForTransport) {
          // Compatible with old injected Host: when there is no two-phase interface, the complete start handle is the only available tuple.
          return activeHost.start().then((handle) => ({
            socketPath: handle.socketPath,
            pluginAuthority: handle.pluginAuthority,
          }));
        }
        return activeHost.waitForTransport(timeoutMs);
      });
    },
    async restart() {
      return withActiveHost((activeHost) => activeHost.restart());
    },
    async restartAfterCurrentStart() {
      return withActiveHost((activeHost) => activeHost.restartAfterCurrentStart());
    },
    async restartAfterCurrentStartPreservingTransport(
      restartOptions?: CuaHelperTransportRestartOptions,
    ): Promise<CuaHelperTransportRestartResult> {
      return withActiveHost((activeHost) => {
        if (activeHost.restartAfterCurrentStartPreservingTransport) {
          return activeHost.restartAfterCurrentStartPreservingTransport(restartOptions);
        }
        // Compatible with old injection Host: Once the wrapper exposes the preserving interface, it must submit fresh-start on its behalf.
        // marker; otherwise the producer will determine that the fail-closed contract is broken after the new tuple has been started.
        restartOptions?.beforeFreshStart?.();
        return activeHost.restartAfterCurrentStart().then((handle) => ({ handle, reused: false }));
      });
    },
    async stop() {
      if (stopDrain) return stopDrain;
      stopped = true;
      lifecycleEpoch += 1;
      const pendingResolution = resolving;
      stopDrain = (async () => {
        // Wait for the started dispose to settle and make sure it observes the terminal epoch; otherwise the helper may still be started late after dispose.
        await pendingResolution?.catch(() => undefined);
        await host?.stop();
      })();
      return stopDrain;
    },
  };
}

export function createDefaultCuaProductHelper(
  options: CreateDefaultCuaProductHelperOptions,
): DefaultCuaProductHelper | undefined {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  if (!shouldEnableDefaultCuaProductHelper({ platform, env })) {
    return undefined;
  }
  const logger = createServiceLogger("cua-product-helper");
  // Best-effort, once per process: reap Helpers orphaned by prior sessions before minting a
  // fresh one. Complements the per-Helper launcher-pid watchdog (helperMain); the reaper never
  // throws, so it cannot block startup.
  if (platform === "darwin" && !orphanHelperReaperHasRun) {
    orphanHelperReaperHasRun = true;
    reapOrphanedHelpers({ logger, env });
  }
  let macPermissionHost: CuaHelperHost | undefined;
  let host: ManagedCuaProductHelperHost;
  if (platform === "darwin") {
    const bundledHelperAppPath = resolveBundledCuaHelperAppPath();
    if (!bundledHelperAppPath) {
      logger.error(
        undefined,
        "CUA product Helper is unavailable: packaged Resources path was not resolved",
      );
      return undefined;
    }
    macPermissionHost =
      options.createMacHost?.() ??
      createProductCuaHelperHost({
        logger,
        env: process.env,
        helperInstaller: createCanonicalCuaHelperInstaller({
          logger,
          env: process.env,
          bundledAppPath: bundledHelperAppPath,
        }),
        // Conflict resolution principle: macOS continues to strictly consume the built-in Helper of applications and cannot return to the download source;
        // Windows only uses the independent installation package runtime resolution link below.
        bundledHelperAppPath,
        // tolerate the Helper's cold first-launch instead of the 5s default.
        healthTimeoutMs: CUA_HELPER_HEALTH_TIMEOUT_MS,
        // The producer product factory uniformly fixes ghost cursor/PiP=true and background=false.
        // The consumer no longer passes pseudo-dynamic getters to prevent two warehouses from each storing a product strategy.
      });
    host = macPermissionHost;
  } else {
    host = createWindowsCuaHelperHost({
      resolveRuntime:
        options.resolveWindowsRuntime ??
        (() =>
          resolveWindowsCuaRuntime({
            platform,
            env,
            resourcesPath: options.resourcesPath,
            arch: options.arch,
            electronVersion: options.electronVersion,
          })),
      createHost:
        options.createWindowsHost ??
        ((runtime) =>
          new WindowsCuaHelperHost({
            runtime,
            logger,
            mintSocketPath: () => getStableCuaPipeName(),
          })),
      logger,
    });
  }
  const resolver = createCuaProductMcpServerResolver(host, {
    hasActiveTurn: options.hasActiveTurn,
  });
  return {
    host,
    ...(macPermissionHost ? { macPermissionHost } : {}),
    resolver,
  };
}

export const PIXCODE_CUA_BUNDLED_HELPER_APP_PATH_ENV = "PIXCODE_CUA_BUNDLED_HELPER_APP_PATH";

export function resolveBundledCuaHelperAppPath(
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  const injectedPath = env[PIXCODE_CUA_BUNDLED_HELPER_APP_PATH_ENV]?.trim();
  if (injectedPath) {
    return injectedPath;
  }
  const resourcesPath = (
    process as NodeJS.Process & { resourcesPath?: string }
  ).resourcesPath?.trim();
  return resourcesPath ? join(resourcesPath, "cua-helper", HELPER_APP_NAME) : undefined;
}

export { isOfficialCuaPluginEnabledForWorkspace };

export function hasGlobalCliPixCodeCuaServer(env: NodeJS.ProcessEnv = process.env): boolean {
  const home = env.HOME?.trim() || homedir();
  const configPath = join(home, ".pixcode", "cli", "config.json");
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(configPath, "utf8"));
  } catch {
    return false;
  }
  if (!isRecord(parsed)) return false;
  if (isRecord(parsed.features) && parsed.features.mcp === false) return false;
  if (!isRecord(parsed.mcp) || !isRecord(parsed.mcp.servers)) return false;
  return Object.entries(parsed.mcp.servers).some(([name, config]) =>
    isGlobalCliPixCodeCuaServer(name, config),
  );
}

function isGlobalCliPixCodeCuaServer(name: string, config: unknown): boolean {
  if (!isRecord(config)) return false;
  if (config.enabled === false) return false;
  if (typeof config.type === "string" && config.type !== "stdio") return false;
  if (name === "computer-use") return true;
  // Single source of truth for @pixcode/shared with desktop/services resolver and CLI bootstrap, avoiding third parties
  // Determination drift: pixcode-cua in the form of git/.git/local path. If the determination is missed here, the global CLI env injection will not bring broker
  // socket/token, the agent will fall back to Python/uvx and hold macOS TCC (violating the product broker boundary).
  if (typeof config.command === "string" && isPixCodeCuaMcpCommand(config.command)) {
    return true;
  }
  return (
    Array.isArray(config.args) &&
    config.args.some((arg) => typeof arg === "string" && isPixCodeCuaMcpPackageArg(arg))
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Create a ServiceCollection containing all local services
 *
 * @param options.parentPort - the parentPort of the Electron host process,
 *        Used for BroadcastService cross-window relay. If null is passed, the broadcast is a no-op.
 */
export function createLocalServices(options: {
  /** Desktop injects Main's private encryption and decryption bridge; the system master key does not enter Host/CLI. */
  credentialCipherProvider?: CredentialCipher;
  /** Private lookback channel provided by authenticated Desktop stdio connections; not exposed as a public service. */
  topicResourceRelayChannel?: (request: unknown) => IChannel;
  parentPort?: Parameters<typeof createBroadcastService>[0];
  /** Desktop Window Host provides the current Source identity and line, other hosts do not infer Desktop status. */
  resolveBotRemoteWorkspace?: (target: {
    workspacePath: string;
    workspaceIdentity: string;
  }) => Promise<{ workspacePath: string; workspaceIdentity: string } | null>;
  /** Setting authority for Host assembly layer injection; must be from the same Window Host life cycle as the network transport. */
  settingService?: ISettingService;
  setWorkspaceProjection?: ReturnType<
    typeof createSettingServiceWithMigrations
  >["setWorkspaceProjection"];
  /** Share the write queue with the injected local Setting; the external remote Setting is not transmitted, and the migration is completed by its authoritative Host. */
  prepareLegacyAccountConnections?: ReturnType<
    typeof createSettingServiceWithMigrations
  >["prepareLegacyAccountConnections"];
  /** After injection, the ServiceCollection takes over and releases it, and can be downloaded and reused by other app-managed hosts. */
  hostApiNetworkTransport?: HostApiNetworkTransport;
  /** Desktop Host injects the real-time interface language pushed by Main for the X-Client-Language of PixCode endpoint; the remote server does not inject it. */
  resolveClientLanguage?: () => string | undefined;
  /** Desktop Host injects the Agent reply language pushed by Main (null means not set); the remote end and Web are not injected, and the CLI reads null. */
  resolveReplyLanguage?: () => string | null;
  /** Desktop Host requests Main to register the exact local video path authorized by Agent. */
  authorizeLocalMediaPreviewPath?: (path: string) => Promise<string>;
  /**
   * The forwarding port after the dynamic workflow user's choice changes (docs/dynamic-workflow/launch.md "The user's choice"):
   * Desktop Host pushes the selections in the local settings to all online desktop-attached remote Hosts in this window.
   */
  forwardDynamicWorkflowUserMode?: (mode: DynamicWorkflowMode | undefined) => void;
  /** Desktop Host requests Main to register the verified plug-in UI HTML in exchange for a sandbox handle. */
  registerPluginSandbox?: (input: PluginSandboxRegisterInput) => Promise<PluginSandboxHandle>;
  feedback?: Partial<
    Omit<CreateFeedbackServiceOptions, "apiClient" | "credentialService" | "oauthService">
  >;
  reportPluginTelemetryEvent?: (
    event: import("@pixcode/shared").RendererTelemetryEventPayload,
  ) => void | Promise<void>;
  /**
   * The plug-in management change returns successfully (Window Host side signal), and the desktop host uses it to re-push the plug-in list of the extension process.
   * Configure and reset also notify the plugin's extension settings subscribers (docs/plugins/extension-host.md §16.7).
   */
  onPluginManagementMutated?: (
    event: import("./plugins/pluginManagementService.js").PluginMutationSucceededEvent,
  ) => void;
  processLifecycleReporter?: RuntimeProcessLifecycleReporter;
  taskRuntimeReporter?: RuntimeTaskReporter;
  /** Changes that prevent exit (docs/git/worktree.md §6.4); desktop Host forwards to main for summary confirmation. */
  quitBlockerReporter?: {
    onQuitBlockersChanged(blockers: import("@pixcode/shared").HostQuitBlocker[]): void;
  };
  /** workspace file search uses built-in filters by default; subsequent rule sources only need to be injected into the final implementation during Host assembly. */
  workspaceFileSearchFilter?: WorkspaceFileSearchFilter;
  forwardSessionMessageSendRequested?: (
    request: SessionMessageSendRequested,
  ) => Promise<void> | void;
  /** Desktop local host is distributed directly after manual run is dropped into the library, without going through the normal path of the scheduler. */
  onAutomationManualRunRequested?: (params: {
    automation: PixCodeAutomation;
    run: PixCodeAutomationRun;
  }) => Promise<void>;
  /** After the idle task is turned into schedulable, it requests the host to wake up the scheduler immediately (desktop host injects parentPort forwarding). */
  onOffPeakSchedulerWakeRequested?: () => void;
  // Injection point: The default resolver can cover the three remote forms of dev/desktop/SSH;
  // Inject from here when a test or special host wants to force custom binary/parameters.
  pixcodeAgentCommandResolver?: PixCodeAgentCommandResolver;
  /** Desktop Main collects the local runtime environment asynchronously in advance; after Local Host injection, the login shell will no longer be started synchronously. */
  runtimeProcessEnvPatch?: Record<string, string>;
  /** Only injected when the desktop Local Host has a local publishing target; the path is fixed before installation, only locates the program, and does not deliver it to the remote end or the Web. */
  preinstalledToolsBinDir?: string;
  /** When the local desktop workspace was missing last time, it was only used for the Agent sub-process spawn.cwd. */
  pixcodeAgentSpawnFallbackCwd?: string;
  /** One-time Agent network configuration received by desktop-attached remote server from Desktop Host. */
  remoteAgentNetwork?: {
    httpProxy?: string;
    noProxy?: string;
  };
  /** The physical path of PixCode Built-in Provider Config belonging to Environment. */
  pixcodeBuiltinProviderConfigFilePath: string;
  /** HTTP Server only exposes cross-Environment Provisioning targets if the caller explicitly configures authentication. */
  providerProvisioningTargetEnabled?: boolean;
  /** Desktop Host private notification; only request Main to schedule remote mirroring after Source is successfully persisted. */
  onProviderProvisioningSourceChanged?: (trigger: ProviderProvisioningSourceTrigger) => void;
  serviceAuthorityMode?: ServiceAuthorityMode;
  /** Trusted Server Core injection, distinguishing the physical database host and historical workspace canonical route. */
  projectStorageHostId?: string;
  sourceServerWorkspaceService?: ISourceServerWorkspaceService;
  resolveProjectHostService?: (hostId: string) => Promise<IProjectService>;
  /** Only take a snapshot of the original project from an online source and do not trigger identity migration, connection or Agent startup. */
  resolveAppControlDiscoverySource?: (hostId: string) => Promise<AppControlDiscoveryConnection>;
  /** The Bot reuse window already has a Source connection; no workspace attachment is created through main. */
  resolveBotProjectConnection?: (hostId: string) => BotProjectConnection | undefined;
  remoteProjectConnection?: Pick<
    Parameters<typeof createRemoteProjectService>[0],
    "connectHost" | "readConnectionStates"
  >;
  cuaProductMcpServerResolver?: CuaProductMcpServerResolver;
  agentTelemetry?: {
    getDeviceMid?: () => string | undefined;
    runtimeSurface?: "desktop_local_host" | "remote_workspace_host";
  };
  /** Narrow App navigation port, injected by the actual window/mobile navigation owner; absent returns unavailable. */
  appControlNavigation?: AppControlNavigationPort;
  /**
   * Hand over the AppControlService of this Host to the trusted component in the process (extend the gateway’s session capabilities,
   * docs/plugins/extension-host.md §17.2). It is not registered with the ServiceCollection, nor is it on any RPC channel.
   */
  onAppControlServiceCreated?: (handle: AppControlServiceHandle) => void;
  /** browser-use execution bridge (host→main WebContentsView+CDP); desktop host injection, browser is not available by default. */
  browserControlExecutor?: {
    list(input: {
      requestId: string;
      sessionId: string;
      turnId?: string;
      workspaceKey: string;
      workspacePath: string;
      workspaceIdentity?: string;
      remoteSessionId?: string;
      clientMode: BrowserClientMode;
      sessionContext: "live" | "cached";
    }): Promise<BrowserBackendDescriptor[]>;
    execute(input: {
      requestId: string;
      browserId?: string;
      browserGeneration?: number;
      sessionId: string;
      turnId?: string;
      workspaceKey: string;
      workspacePath: string;
      workspaceIdentity?: string;
      remoteSessionId?: string;
      clientMode: BrowserClientMode;
      sessionContext: "live" | "cached";
      command: BrowserCommand;
    }): Promise<{ ok: boolean; [k: string]: unknown }>;
  };
  /** CUA turn state projection for Windows desktop-local Host; other authorities will be rejected at the assembly level. */
  cuaOperationStateReporter?: CuaOperationStateReporter;
}): ServiceCollection {
  const isDesktopAttachedRemote = options?.serviceAuthorityMode === "desktop-attached-remote";
  // Host/remote server used to directly use the current process environment to start subsequent services.
  // The desktop started by GUI and the remote server started by SSH/WSL/Docker often cannot get the PATH in the user's login shell.
  // As a result, commands such as bun that are only appended to the shell profile are not visible in PixCode Agent/Terminal.
  // Here, the runtime environment is uniformly corrected before all local services are started, and the built-in rg is injected into PATH.
  // Let PixCode Agent, terminal, and authentication runtime share the same set of command parsing results.
  initializeRuntimeProcessEnv(options?.runtimeProcessEnvPatch);

  const desktopContextPromptEnabledRaw =
    process.env[PIXCODE_DESKTOP_CONTEXT_PROMPT_ENABLED_ENV]?.trim();
  const desktopContextPromptEnabled =
    desktopContextPromptEnabledRaw === "1"
      ? true
      : desktopContextPromptEnabledRaw === "0"
        ? false
        : undefined;

  // App self-signed CA: Generates a root CA (idempotent) when first launched for agent sub-processes to trust via NODE_EXTRA_CA_CERTS.
  // The exit agent re-signs with its private key. Build failures should not block startup (e.g. read-only filesystems), just log and continue.
  try {
    ensureAppCaCert();
  } catch (error) {
    console.error(formatLogPrefix("appCaCert", process.pid), "ensure app CA cert failed:", error);
  }

  const localSettings = options?.settingService ? null : createSettingServiceWithMigrations();
  const settingService = createObservableSettingService(
    options?.settingService ?? localSettings!.service,
  );
  const resolveCurrentPixCodeEndpointOrigin = async () =>
    resolveRuntimePixCodeEndpointOrigin(process.env, {
      overrideOrigin: (await settingService.get()).pixcodeEndpointOrigin,
    });
  let invalidateProjectTokens = () => {};
  let invalidatePluginUiAccounts: (() => void) | undefined;
  const provisioningOAuthKeys = new Set<string>(PROVIDER_PROVISIONING_OAUTH_CREDENTIAL_KEYS);
  const credentialCipherProvider =
    options.credentialCipherProvider ??
    createSystemCredentialCipher({ filePath: getCredentialsFilePath() });
  const credentialService = createCredentialService({
    cipherProvider: credentialCipherProvider,
    onDidMutate: ({ keys, operation }) => {
      if (operation === "recover") {
        invalidatePluginUiAccounts?.();
        invalidateProjectTokens();
        options.onProviderProvisioningSourceChanged?.("credential");
        return;
      }
      if (
        keys.some((key) => key === "oauth:active_provider" || /^oauth:[^:]+:user_info$/.test(key))
      )
        invalidatePluginUiAccounts?.();
      if (keys.some((key) => provisioningOAuthKeys.has(key))) invalidateProjectTokens();
      if (keys.some((key) => provisioningOAuthKeys.has(key))) {
        options.onProviderProvisioningSourceChanged?.("credential");
      }
    },
  });
  const accountProviderCredentialStore = createAccountProviderCredentialStore({
    credentialService,
  });
  const broadcastService = createBroadcastService(options?.parentPort ?? null);
  const gitCheckpointService = createGitCheckpointService();
  const hostApiNetworkTransport =
    options?.hostApiNetworkTransport ??
    createHostApiNetworkTransport(async () => {
      const settings = await settingService.get();
      return {
        httpProxy: settings.httpProxy,
        noProxy: settings.httpProxyNoProxy,
        caCertPath: settings.httpProxyCaCertPath,
      };
    });
  const pixcodeJwtLogoutHandlerRef: {
    current: ((input: string | URL, headers: Headers) => void) | null;
  } = { current: null };
  const associatedProfileRefreshRef: {
    current:
      | ((
          expected: Pick<OAuthAccountAvailability, "loginProvider" | "userId" | "sessionRevision">,
        ) => Promise<void>)
      | null;
  } = { current: null };
  const apiClient = createNodeApiClient({
    fetchImpl: hostApiNetworkTransport.fetch,
    resolveAssociatedCredentialRefresh: async (input, headers) => {
      const material = await resolveAssociatedOAuthCredentialRequest({
        input,
        headers,
        loadMaterial: async () => null,
      });
      if (!material) return null;
      return async () => {
        await associatedProfileRefreshRef.current?.({
          loginProvider: material.loginProvider,
          userId: material.pixcodeUserId,
          sessionRevision: material.sessionRevision,
        });
      };
    },
    onPixCodeJwtInvalid: (input, headers) => pixcodeJwtLogoutHandlerRef.current?.(input, headers),
    isPixCodeJwtRequest: (input, headers) =>
      isCurrentOAuthCredentialRequest({ input, headers, credentialService }),
    isBusinessUnauthorizedRequest: (input, _headers) =>
      isOAuthBusinessRequest({ input, credentialService }),
    resolveBusinessCredentialValidationRequest: (input, headers) =>
      resolveOAuthBusinessCredentialValidationRequest({ input, headers, credentialService }),
    resolvePixCodeEndpointOrigin: resolveCurrentPixCodeEndpointOrigin,
    resolveClientLanguage: options?.resolveClientLanguage,
  });
  const systemService = createSystemService();
  // Onboarding qualifications and task lists share the same global tasks-index; repo lazily loads the database and does not construct it in advance.
  // Add startup I/O, and subsequent session syncer will continue to reuse this instance.
  const taskIndexRepo = new TaskIndexRepo(undefined, options?.projectStorageHostId);
  // onboarding completion record: userId is completed by the login state (apikey/not logged in is null), see docs/onboarding-record-spec.md.
  const onboardingEvidenceLogger = createServiceLogger("onboardingRecordService");
  const onboardingRecordService = createOnboardingRecordService({
    loadUserId: async () => (await oauthCredentialRepo.loadActiveUserProfile())?.id ?? null,
    // Old users cannot just check tasks-index for usage evidence: the index is a derived projection of the session synchronizer, and the synchronizer is
    // It is backfilled after the agent/provider is ready, and the judgment is executed when the login is completed and the main interface is mounted, earlier than the backfill——
    // 2026-10 Online accidental bomb: After the index is rebuilt, the instant you log in, you will see an empty index, and the old user will be treated as a new user in the pop-up guide.
    // (Evidence: All historical task lines are still in WAL at the time of judgment). The session library and legacy snapshot directories are disk-level
    // Persistent facts have nothing to do with synchronization timing; includeDeleted prevents existing users who have cleared the task list from losing
    // qualifications. Session evidence must be checked in the session table of cli/db/db.sqlite (Review CR-01: cli/sessions
    // is the workflow output directory, and the existence of the file does not mean there is a session).
    hasExistingLocalTask: createHasExistingLocalTask({
      listIndexTasks: () => taskIndexRepo.listTaskMetas({ includeDeleted: true }),
      // Parse result null (relative path/project override and other configurations that cannot be mirrored) → skip session evidence source,
      // Continue the old version snapshot check; do not guess the default path, otherwise the existing users of the custom session library will be missed.
      // Leave one debug each for skip/hit (review SG-02): Determine at most one for each login, online review
      // "Which evidence source was taken" is well-founded; the complete path is not recorded to prevent the home path from entering the log.
      hasAgentSessionRow: async () => {
        const sessionDbPath = await resolveAgentSessionDbPath();
        if (sessionDbPath === null) {
          onboardingEvidenceLogger.debug(
            "Skipping the onboarding session evidence source: the session DB path cannot be mirrored (relative path or project-level override)",
          );
          return false;
        }
        const hasRow = await hasAnyAgentSessionRow(sessionDbPath);
        onboardingEvidenceLogger.debug("onboarding session evidence source queried", { hasRow });
        return hasRow;
      },
      resolveLegacyTaskSessionsDir: () => join(resolveAppConfigDir(), "sessions"),
    }),
  });
  let handleOAuthProviderLogout: ReturnType<typeof createOAuthProviderLogoutHandler> | null = null;
  const oauthCredentialRepo = new OAuthCredentialRepo(credentialService, {
    onCorruptOAuthSessionCleared: async (providers) => {
      // Backend paths outside of telemetry may first read corrupted OAuth credentials.
      // This type of recovery must also be equivalent to logout, reusing the same handler to clean the derived model provider key.
      // The account refresh resolver may also read a corrupt token; waiting for the next round of refresh will cause the current round to wait for itself in a loop.
      // The OAuth deletion has been completed, the derived refresh is returned to the original Account Source queue, and the background only observes the failure.
      void Promise.all(
        providers.map((provider) => handleOAuthProviderLogout?.(provider) ?? Promise.resolve()),
      ).catch((error: unknown) => {
        createServiceLogger("oauth-credential-recovery").warn(
          "refresh derived providers after corrupt OAuth cleanup failed",
          { error },
        );
      });
    },
  });
  const loadOAuthAccountMaterial = (family: ProviderFamilyDomain) =>
    oauthCredentialRepo.loadFamilyMaterial(family);
  // Start and get materials separately from the paid plan.
  const loadStartPlanMaterial = (family: ProviderFamilyDomain) =>
    oauthCredentialRepo.loadStartPlanMaterial(family);
  const loadOAuthFamilyTokenSet = async (providerId: string) => {
    const account = await loadOAuthAccountMaterial(providerId);
    return account
      ? {
          accessToken: account.accessToken,
          pixcodeJwtToken: account.pixcodeJwtToken,
          sessionRevision: account.sessionRevision,
          accountIdentity: account.accountIdentity,
          pixcodeUserId: account.pixcodeUserId,
        }
      : null;
  };
  const projectTokenClient = createAccountProjectTokenClient(apiClient, credentialService);
  invalidateProjectTokens = () => projectTokenClient.clear();
  const accountProviderApiKeyRemoteClient = new AccountProviderApiClient(apiClient);
  const accountProviderApiKeyResolver = new AccountProviderApiKeyResolver(
    accountProviderApiKeyRemoteClient.fetchRemoteData.bind(accountProviderApiKeyRemoteClient),
    projectTokenClient,
  );
  const accountProviderCredentialService = createAccountProviderCredentialService({
    loadOAuthAccountMaterial,
    resolveProviderMaterial: (
      family,
      accessToken,
      accountIdentity,
      rejectedProjectTokenFingerprint,
    ) =>
      accountProviderApiKeyResolver.resolveProviderMaterial(
        family,
        accessToken,
        accountIdentity,
        rejectedProjectTokenFingerprint,
      ),
  });
  const resolveLegacyTeamOrganization = createLegacyTeamOrganizationResolver({
    apiClient,
    loadOAuthTokenSet: loadOAuthFamilyTokenSet,
  });
  const readAccountProviderSettings = async () => {
    // Migration is only coordinated at the account fact entry. ApiClient's agent/endpoint still reads the normal Setting and does not wait for migration recursively.
    // Externally injected Settings (remote attachments) are managed by their own Host and do not read local old files.
    const prepare =
      options?.prepareLegacyAccountConnections ?? localSettings?.prepareLegacyAccountConnections;
    const unresolvedFamilies = (await prepare?.(resolveLegacyTeamOrganization)) ?? [];
    const settings = await settingService.get();
    return {
      providerFamilyDomain: settings.providerFamilyDomain ?? null,
      selections: settings.providerFamilyConnectionSelections ?? {},
      unresolvedFamilies,
    };
  };
  const loadAccountIdentity = async (family: ProviderFamilyDomain) =>
    (await loadOAuthAccountMaterial(family))?.accountIdentity ?? null;
  const accountRequestAuthService = createAccountRequestAuthService(
    createAccountProviderRequestAuthService({
      resolveCurrentAccountAccess: (access) =>
        resolveCurrentAccountAccess({
          access,
          readSettings: readAccountProviderSettings,
          loadAccountIdentity,
          loadStartPlanMaterial,
        }),
      loadOAuthTokenSet: loadOAuthFamilyTokenSet,
      loadStartPlanPixCodeJwt: async (family) =>
        (await loadStartPlanMaterial(family))?.pixcodeJwtToken ?? null,
      async loadIndividualPlanMaterial(providerId, family, rejectedProjectTokenFingerprint) {
        const accountIdentity = (await loadOAuthAccountMaterial(family))?.accountIdentity;
        if (!accountIdentity) return null;
        return accountProviderCredentialService.loadCodingPlanMaterial({
          providerId,
          family,
          accountIdentity,
          rejectedProjectTokenFingerprint,
        });
      },
      resolveTeamPlanMaterial: async (access, rejectedProjectTokenFingerprint) => {
        const accountIdentity = await loadAccountIdentity(access.family);
        if (!accountIdentity) return null;
        return resolveAccountTeamPlanRuntimeMaterial({
          apiClient,
          loadOAuthAccountMaterial,
          access,
          accountIdentity,
          tokenClient: projectTokenClient,
          rejectedProjectTokenFingerprint,
        });
      },
    }),
  );
  const providerConfigLog = createServiceLogger("provider-config");
  const clientConfigPlatform = resolveClientConfigPlatform();
  const providerConfigRuntime = createProviderConfigRuntime({
    pixcodeBuiltinFilePath: options.pixcodeBuiltinProviderConfigFilePath,
    pixcodeBuiltinEnvironment: {
      environmentConfigRoot: resolveAppConfigDir(),
      platform: clientConfigPlatform,
      appVersion: PIXCODE_VERSION,
      resolveEndpointOrigin: resolveCurrentPixCodeEndpointOrigin,
      onRefreshResult: (event) => {
        if (event.result === "updated")
          providerConfigLog.info(undefined, "PixCode Built-in CDN configuration updated", event);
        else providerConfigLog.debug(undefined, "PixCode Built-in refresh check", event);
      },
      fetchRelease: (endpointOrigin, signal, { reuseUrl }) =>
        fetchPixCodeBuiltinRemoteRelease({
          apiClient,
          resolvePixCodeJwtToken: () => loadPixCodeJwtToken(credentialService),
          endpointOrigin,
          signal,
          appVersion: PIXCODE_VERSION,
          platform: clientConfigPlatform,
          reuseUrl,
        }),
    },
    onPixCodeBuiltinRefreshError: (error) => {
      providerConfigLog.warn(undefined, "PixCode Built-in Config remote refresh failed", { error });
    },
    onPersonalConfigRecovery: (event) => {
      providerConfigLog.warn(
        undefined,
        "Failed to load the Personal Provider Config; keeping the on-disk state and degrading to an in-memory empty config",
        {
          error: event.error,
        },
      );
    },
    onPersonalConfigPollingError: (error) => {
      // The polling error will only be called back once when it enters the failed state; it will still try again in the next round to avoid continuous failures and disk wipes.
      providerConfigLog.warn(
        undefined,
        "Personal Provider Config polling failed temporarily and will continue to retry",
        {
          error,
        },
      );
    },
    // The published config.json saves the PixCode user configuration; cleaning the third-party ACP cannot remove this upgrade path.
    // The Repository only imports the new Personal configuration if it does not exist, and retains the old files for rollback.
    readLegacyProviders: () => readLegacyPixCodeConfigProviders(),
  });
  const accountProviderConfigSource = createAccountProviderConfigSource({
    loadSessionRevision: async () =>
      (await oauthCredentialRepo.loadSessionSnapshot())[OAUTH_SESSION_REVISION_KEY] ?? null,
    configSource: providerConfigRuntime.configService,
    readSettings: readAccountProviderSettings,
    async loadCodingPlanApiKey(providerId, family, accountIdentity, forceRefresh) {
      if (isStartPlanModelProviderId(providerId)) return null;
      return accountProviderCredentialService.loadCodingPlanApiKey({
        providerId,
        family,
        accountIdentity,
        forceRefresh,
      });
    },
    loadAccountIdentity,
    loadStartPlanMaterial,
    resolveFamilyAvailability: createCodingPlanFamilyAvailabilityResolver({
      apiClient,
      credentialService,
      loadOAuthAccountMaterial,
      loadStartPlanMaterial,
    }),
  });
  const accountProviderRuntimeLog = createServiceLogger("account-provider-runtime");
  const modelSelectionConfiguredDefaultSource = new NodeModelSelectionConfigRepository({
    personalRepository: providerConfigRuntime.personalRepository,
  });
  const providerProvisioningSource = createProviderProvisioningSource({
    cipherProvider: credentialCipherProvider,
    personalRepository: providerConfigRuntime.personalRepository,
    settingService,
    credentialFilePath: getCredentialsFilePath(),
    personalConfigFilePath: join(resolveAppConfigDir(), PERSONAL_PROVIDER_CONFIG_FILE_NAME),
  });
  const providerProvisioningDisposers = [
    providerConfigRuntime.configService.onDidChange((reason) => {
      // Each Window Host will poll the same file; only updated files successfully submitted by this process will be
      // As a synchronization trigger, it prevents other Host's poll-changed from duplicating a save into multiple generations.
      if (reason === "personal:updated") {
        options.onProviderProvisioningSourceChanged?.("personal-config");
      }
    }),
    settingService.onDidUpdate((event) => {
      if (
        event.keys.includes("providerFamilyDomain") ||
        event.keys.includes("providerFamilyConnectionSelections")
      ) {
        options.onProviderProvisioningSourceChanged?.("account-settings");
      }
    }),
  ];
  const disposeAccountProviderInvalidation = bindAccountProviderInvalidation({
    onDidUpdateSetting: (listener) => settingService.onDidUpdate(listener),
    refresh: (reason) => accountProviderConfigSource.refresh(reason),
  });
  const accountProviderRefreshErrorDispose = accountProviderConfigSource.onDidRefreshError(
    (event) => {
      accountProviderRuntimeLog.warn(undefined, "account provider source refresh failed", {
        error: event.error,
        reasons: event.reasons,
      });
    },
  );
  let providerConnectivityAgentService:
    | Pick<IPixCodeAgentService, "testModelConnectivity">
    | undefined;
  const providerRuntime = createProviderRuntimeFromConfigRuntime({
    configRuntime: providerConfigRuntime,
    accountSource: accountProviderConfigSource,
    modelSelectionConfiguredDefaultSource,
    disposeModelSelectionConfiguredDefaultSource: () =>
      modelSelectionConfiguredDefaultSource.dispose(),
    testConnectivity: createProviderSettingsConnectivityTester({
      testModelConnectivity: async (input) => {
        if (!providerConnectivityAgentService) {
          throw new Error("Agent Service has not completed the model connectivity test assembly");
        }
        return providerConnectivityAgentService.testModelConnectivity(input);
      },
    }),
    disposeAccountSource: () => {
      disposeAccountProviderInvalidation();
      accountProviderRefreshErrorDispose();
      accountProviderConfigSource.dispose();
    },
  });
  handleOAuthProviderLogout = createOAuthProviderLogoutHandler({
    accountProviderCredentialStore,
    refreshAccountProviders: (reason: string) => accountProviderConfigSource.refresh(reason),
  });
  const sourceServerWorkspaceService =
    options.sourceServerWorkspaceService ?? createSourceServerWorkspaceService();
  // Official server MCP's credential resolution source. Identity header and MCP quota query for MCP calls (/api/v1/mcp/usage)
  // This implementation must be shared, otherwise the two determinations of the "currently selected Coding Plan connection" will diverge.
  // The credit side is injected with certificate parsing instead of resolveHeaders: providerFamily is required for attribution verification.
  // There is no family in the identity header; the identity header is still constructed from the same buildOfficialMcpAuthHeaders.
  const officialMcpCredentialSource = {
    resolve: () =>
      resolveOfficialMcpCredentials({
        accountRequestAuthService,
        getRegistryRevision: () =>
          providerRuntime.registryService.getSnapshot()?.registry.revision ?? null,
        loadOAuthIdentityMaterial: () => oauthCredentialRepo.loadIdentityMaterial(),
        loadOAuthAccountMaterial,
        modelSelectionService: providerRuntime.modelSelection,
      }),
  };
  // The closures referencing pixcodeAgentService in mcpSync/hooks are lazy calls, and the order of declaration does not affect initialization.
  const skillsService = createSkillsService({ isDesktopRuntime: true });
  const mcpSyncService = createMcpSyncService({
    // The host consumption point of mcp/list is folded into the mcpSync service; the real status check is still in the agent process.
    listMcpServerStatuses: (params) => pixcodeAgentService.listMcpServerStatuses(params),
    disconnectMcpServer: (params) => pixcodeAgentService.disconnectMcpServer!(params),
    setWorkspaceMcpTrust: (params) => pixcodeAgentService.setWorkspaceMcpTrust(params),
  });
  const pluginSyncService = createPluginSyncService();
  const pluginUiAccounts = createPluginUiAccountBindings({
    async readAccount() {
      const provider = await oauthCredentialRepo.loadActiveProvider();
      const profile = provider ? await oauthCredentialRepo.loadUserProfile(provider) : null;
      return [provider, profile?.id ?? null];
    },
    open: (params) => pixcodeAgentService.openMcpUiInstance(params),
    close: (params) => pixcodeAgentService.closeMcpUiInstance(params),
  });
  invalidatePluginUiAccounts = () => pluginUiAccounts.invalidate();
  const pluginUiBridgeService = createPluginUiBridgeService({
    reportTelemetryEvent: options?.reportPluginTelemetryEvent,
    openInstance: (params) => pluginUiAccounts.open(params),
    closeInstance: (params) => pluginUiAccounts.close(params),
    validateInstance: (params) => pixcodeAgentService.validateMcpUiInstance(params),
    recycleInstance: (params) => pixcodeAgentService.recycleMcpUiInstance(params),
    // Plug-in UI: Resource reading and UI tool invocation all occur in the agent process where the session is located; the host only performs verification and registration.
    readMcpResource: (params) => pixcodeAgentService.readMcpResource(params),
    callMcpToolForUi: (params) => pixcodeAgentService.callMcpToolForUi(params),
    cancelMcpToolCallForUi: (params) => pixcodeAgentService.cancelMcpToolCallForUi(params),
    readMcpResourceForUi: (params) => pixcodeAgentService.readMcpResourceForUi(params),
    listMcpResourcesForUi: (params) => pixcodeAgentService.listMcpResourcesForUi(params),
    listMcpResourceTemplatesForUi: (params) =>
      pixcodeAgentService.listMcpResourceTemplatesForUi(params),
    subscribeMcpResourceForUi: (params) => pixcodeAgentService.subscribeMcpResourceForUi(params),
    unsubscribeMcpResourceForUi: (params) =>
      pixcodeAgentService.unsubscribeMcpResourceForUi(params),
    listPluginUiSurfaces: (params) => pixcodeAgentService.listPluginUiSurfaces(params),
    registerSandbox: options?.registerPluginSandbox,
  });
  // App-Provided Tools: Page tool registration and model call claiming/postback all occur in the agent process where the session is located.
  const pluginUiSamplingService = createPluginUiSamplingService({
    sample: (params) => pixcodeAgentService.sampleMcpApp(params),
    cancelSampling: (params) => pixcodeAgentService.cancelMcpAppSampling(params),
  });
  const pluginUiAppToolsService = createPluginUiAppToolsService({
    registerAppToolsForUi: (params) => pixcodeAgentService.registerAppToolsForUi(params),
    unregisterAppToolsForUi: (params) => pixcodeAgentService.unregisterAppToolsForUi(params),
    claimAppToolCallForUi: (params) => pixcodeAgentService.claimAppToolCallForUi(params),
    resolveAppToolCallForUi: (params) => pixcodeAgentService.resolveAppToolCallForUi(params),
  });
  const subagentsService = createSubagentsService({
    isDesktopRuntime: true,
  });
  const commandsService = createCommandsService({ isDesktopRuntime: true });
  const hooksService = createHooksService({
    grantWorkspaceHookTrust: (params) => pixcodeAgentService.grantWorkspaceHookTrust(params),
  });
  const memoryService = createMemoryService();
  // As long as the current process has installed the Provider Runtime, the Environment's own Selection View
  // Determines execution readiness status. Desktop-attached remote also reads the remote's own Config/Account Facts.
  const modelSelectionReadinessSource = providerRuntime.modelSelection;
  const agentAccountProviderConfigSource = accountProviderConfigSource;
  // ===== Computer Use Helper lifecycle layer (port from feat) =====
  // Constraints: lifecycle coordinator lazy acquisition + intergenerational fence (dispose only from explicit workspace lifecycle);
  // Do not create scheduled health detection; Helper restart reuses host transport as much as possible, including Agent's session,
  // Processes and MCP streams remain unchanged.
  // P1-a mitigation: createDefaultCuaProductHelper() assembles the resolver before pixcodeAgentService exists,
  // However, the signal "whether there is an active turn" can only be queried after pixcodeAgentService is built. Use forward reference placeholder - resolver true
  // The call to hasActiveTurn() occurs at a subsequent resolveMcpServers (asynchronously), when hasActiveTurnRef has already been assigned.
  // First use a forward reference to connect to the CUA turn tracker of the agent service to avoid restarting the Helper in the middle of an active CUA request;
  // Assign the value after the service is created. Helper recovery can never recover Agent.
  let hasActiveTurnRef: (() => boolean) | undefined;
  const isCuaEnabledForContext = (context?: CuaProductMcpServerResolverContext): boolean =>
    // Retain the original gate behavior of main (avoid regression): when the dev/internal feature is turned on (PIXCODE_CUA_DEV_MODE=1 or
    // PIXCODE_CUA_PRODUCT_HELPER=1) is deemed to be enabled and does not depend on config.json explicit enable——main’s bootstrap
    // Gating bundled plugins with isPixCodeCuaInternalFeatureEnabled, unlike feat's workspace enablement.
    // The production path (dev mode off) falls back to the official plug-in workspace enablement judgment (consistent with feat).
    isPixCodeCuaInternalFeatureEnabled(process.env) ||
    isOfficialCuaPluginEnabledForWorkspace({
      env: process.env,
      workingDirectory: context?.workspacePath,
    });
  const defaultCuaProductHelperLifecycle =
    new CuaHelperLifecycleManager<ManagedDefaultCuaProductHelper>(async (managed) => {
      await managed.helper.host.stop();
    });
  const createManagedDefaultCuaProductHelper = (
    context?: CuaProductMcpServerResolverContext,
  ): ManagedDefaultCuaProductHelper | undefined => {
    const helper = createDefaultCuaProductHelper({
      // Forward active-turn query (forward reference, assigned after pixcodeAgentService is built).
      hasActiveTurn: () => hasActiveTurnRef?.() ?? false,
    });
    if (!helper) return undefined;

    // The historical default installation starts a 10-second period watchdog; once the broker_info times out during the idle period, it will be in the background.
    // Call resolver.restart(). Helper is not the Agent runtime owner and does not need to heal itself when there is no need for CUA;
    // Health checks are kept within the spawn env / resolver request boundary to avoid background timers from interfering with other modules.
    return {
      helper,
      ...(context ? { seedContext: context } : {}),
    };
  };
  const getOrCreateDefaultCuaProductHelper = async (
    context?: CuaProductMcpServerResolverContext,
  ): Promise<DefaultCuaProductHelper | undefined> => {
    const managed = await defaultCuaProductHelperLifecycle.acquire({
      isAdmitted: () =>
        shouldCreateDefaultCuaProductHelper({
          serviceAuthorityMode: options?.serviceAuthorityMode,
          hasRemoteWorkspaceIdentity: Boolean(context?.workspaceIdentity?.trim()),
          hasInjectedResolver: Boolean(options?.cuaProductMcpServerResolver),
          hasBuiltInCuaPlugin: isCuaEnabledForContext(context),
        }),
      shouldRetainCurrent: shouldRetainDefaultCuaProductHelper,
      create: () => createManagedDefaultCuaProductHelper(context),
    });
    return managed?.helper;
  };
  const isDefaultCuaProductHelperCurrent = (helper: DefaultCuaProductHelper): boolean =>
    defaultCuaProductHelperLifecycle.peek()?.helper === helper;
  // Helper lazy start: When the host starts, it only detects whether there is a stable socket on the
  // Helper that starts automatically (started by SDK first tune). Only ping, never pull up; 300ms budget. probe results are only used for
  // Status display/PiP credential discovery; permission details and onboarding still go through the explicit host flow.
  const probeStableCuaHelperSocket = async (): Promise<string | null> => {
    const socketPath =
      process.platform === "win32" ? getStableCuaPipeName() : resolveBrokerSocketPath();
    try {
      const { createConnection } = await import("node:net");
      return await new Promise<string | null>((resolve) => {
        const socket = createConnection(socketPath);
        const finish = (value: string | null): void => {
          socket.destroy();
          resolve(value);
        };
        const timer = setTimeout(() => finish(null), 300);
        socket.on("connect", () => {
          clearTimeout(timer);
          socket.write(`{"id":0,"method":"ping","params":{}}\n`);
          let buffer = "";
          socket.on("data", (chunk: Buffer) => {
            buffer += chunk.toString("utf8");
            if (buffer.includes("\n")) {
              try {
                const nl = buffer.indexOf("\n");
                const reply = JSON.parse(buffer.slice(0, nl)) as { ok?: boolean };
                finish(reply.ok === true ? socketPath : null);
              } catch {
                finish(null);
              }
            }
          });
        });
        socket.on("error", () => {
          clearTimeout(timer);
          finish(null);
        });
      });
    } catch {
      return null;
    }
  };

  // Start on demand: Pull up the standalone Helper (stable socket). dev scenario (this Helper builds embedded dev
  // policy) in pairs with unsigned-launcher/external-escape argv, so that the ad-hoc signed process can also pass
  // Signature gate query; product Helper does not embed dev policy, which is invalid for argv (product signature naturally passes the Team gate).
  // Polling for ping (5s/100ms) after pulling up, returns the socket path when ready, otherwise null.
  //
  // dev determination directly uses the upstream isCuaLocalDevelopmentRuntime (@pixcode/pixcode-cua/broker/server,
  // That is, the subpath that this file has been used to import buildHelperOpenArgs can be imported normally).
  //
  // Behavioral equivalence (not to be mistaken for security hardening): upstream is `COMPILED_LOCAL_DEVELOPMENT_RUNTIME &&
  // PIXCODE_RUNTIME_ENV!=="production"`, and the compile-time constant is only scripts/build-cua-helper-app.mjs
  // Will use define to collapse (Helper bundle); desktop host bundle does not have this define, so it falls back to
  // `process.env.NODE_ENV !== "production"` -- exactly what the copy says. So in the **current** packaging form
  // The two are literally equivalent, and the shutdown depends on PIXCODE_RUNTIME_ENV=production (packaged state is explicitly injected and NODE_ENV is not passed).
  //
  // The benefit of switching to the upstream is to eliminate the drift surface: the folding point, the number of factors and the fail-closed direction are all determined by the upstream.
  // One day the host bundle will also add __PIXCODE_LOCAL_DEVELOPMENT_RUNTIME__ define (already on the Helper side).
  // The compile-time gate takes effect automatically, and there is no need to come back and change it again.

  const cuaStatusLaunchLog = createServiceLogger("cua-status-launch");
  const launchStandaloneCuaHelperForStatus = async (): Promise<string | null> => {
    if (process.platform !== "darwin") return null;
    const { existsSync } = await import("node:fs");
    const { execFile } = await import("node:child_process");
    const { promisify } = await import("node:util");
    const socketPath = resolveBrokerSocketPath();
    let appPath: string | null;
    try {
      appPath = await resolveStandaloneStatusLaunchAppPath({
        env: process.env,
        bundledAppPath: resolveBundledCuaHelperAppPath(),
        exists: existsSync,
        ensureInstalled: (bundledAppPath) =>
          createCanonicalCuaHelperInstaller({
            logger: cuaStatusLaunchLog,
            env: process.env,
            bundledAppPath,
          }).ensureInstalled(),
      });
    } catch (error) {
      cuaStatusLaunchLog.warn(undefined, "CUA Helper install before status launch failed", {
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
    if (!appPath) return null;
    // Helper startup parameters are uniformly constructed from buildHelperOpenArgs to avoid missed transmission or drift caused by multiple handwritings.
    // The read-only permission detection of the settings page does not carry PiP, and does not pass --launcher-pid and --pip-mode;
    // exit-log uses .settings.exit.log. New parameters should be defined in HelperLaunchSpec for common use by callers.
    // ghostCursorOverlay must be passed: overlay is a process-level switch, the Helper is resident, and the settings page is pulled up first.
    // Real CUA actions will reuse the same process - if the transmission is missed, there will be no virtual cursor in the entire round of operations (actual test on this machine on 2026-10-27,
    // The 6th argv is missed, see docs/cua/producer/ghost-cursor-revival-and-polish.md §0).
    // PiP is different: it relies on the life cycle binding of --launcher-pid, which is still not passed according to the original design.
    const args = buildHelperOpenArgs({
      appPath,
      socketPath,
      exitLogPath: `${socketPath}.settings.exit.log`,
      ghostCursorOverlay: true,
      ...(isCuaLocalDevelopmentRuntime(process.env)
        ? { allowUnsignedLauncherLocalDev: true, allowExternalBrokerClientLocalDev: true }
        : {}),
    });
    try {
      await promisify(execFile)("/usr/bin/open", args, { timeout: 5_000 });
    } catch {
      // LaunchServices may time out after receiving the order; continue to wait for ping.
    }
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const ready = await probeStableCuaHelperSocket();
      if (ready) return ready;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return null;
  };

  const launchWindowsCuaHelperForStatus = async (): Promise<string | null> => {
    try {
      const managed = await getOrCreateDefaultCuaProductHelper(undefined);
      if (managed) void managed.host.start().catch(() => {});
    } catch {}
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const ready = await probeStableCuaHelperSocket();
      if (ready) return ready;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return null;
  };

  // Whether enabled and onCuaPipSessionLifecycle are mounted or not is determined by serviceAuthorityMode;
  // It is proposed to name it to avoid the following startup period diagnosis and real value drift.
  const cuaPipSessionEnabled =
    process.platform === "darwin" && options?.serviceAuthorityMode === "desktop-local";
  const cuaPipSessionService = createCuaPipSessionService({
    enabled: cuaPipSessionEnabled,
    resolveCredentials: async () => {
      const host = defaultCuaProductHelperLifecycle.peek()?.helper.macPermissionHost;
      // The PiP client is declared with role=presentation, and the qualification is determined by the Helper based on the signature identifier of the peer (PixCode main process).
      if (host?.running && host.socketPath) {
        return {
          socketPath: host.socketPath,
        };
      }
      // Lazy start: Detect the self-started Helper on the stable socket when there is no managed host (probe-only, not pulled up).
      const stable = await probeStableCuaHelperSocket();
      return stable ? { socketPath: stable } : undefined;
    },
  });
  // During the startup period, the wiring status of the PiP delivery chain is written out. None of the PiP events measured by dev were cast, and
  // "enabled=false" and "lifecycle callback is not hung (tracker is overall undefined, accept is no-op)"
  // These two causes do not generate any logs during the running period. They can only be distinguished at startup by relying on this line - it can be determined by restarting.
  // It is not necessary to run a round of CUA first. The scope follows cua-pip-session: it has been verified that the logger’s info will be entered into the host log.
  createServiceLogger("cua-pip-session").info(undefined, "[cua-pip-session] wiring resolved", {
    enabled: cuaPipSessionEnabled,
    platform: process.platform,
    serviceAuthorityMode: options?.serviceAuthorityMode ?? null,
    lifecycleWired: options?.serviceAuthorityMode === "desktop-local",
  });
  // Computer Use Helper macOS permission status service: renderer queries the current Helper running status and permissions via host RPC, and
  // After the user is authorized, the Helper will be restarted exactly from the specific entrance. Restart** must use resolver.restart()** (not bare host.restart),
  // Because the resolver first reuses the existing socket/token; bare host.restart() may fresh new credentials, so that the existing Agent
  // Continue to hold the old transport and cannot connect to the new broker.
  const cuaPermissionService: ICuaPermissionService = {
    async getStatus(
      workspacePath: string,
      workspaceIdentity?: string,
      queryOptions?: CuaPermissionStatusQueryOptions,
    ): Promise<CuaPermissionStatusResult> {
      if (process.platform !== "darwin" && process.platform !== "win32") {
        return {
          available: false,
          reason: "CUA permissions are only available on macOS and Windows.",
        };
      }
      const context = workspacePath ? { workspacePath, workspaceIdentity } : undefined;
      // When the plug-in is closed, only subsequent Agents will be gated; permission page refreshes must not enter acquire, otherwise Helpers that are still used by existing Agents will be stopped.
      if (
        !shouldUseCuaPermissionService({
          cuaEnabled: isCuaEnabledForContext(context),
        })
      ) {
        return {
          available: false,
          reason: "PixCode Computer Use is not enabled (plugin off or not product mode).",
        };
      }
      // Lazy startup: status query will never start the Helper. The managed host is in (for example, the authorization flow has just been completed) → Full query;
      // Otherwise, detect the self-started Helper on the stable socket (probe-only); none → not running (automatically started on first use).
      const peeked = defaultCuaProductHelperLifecycle.peek()?.helper;
      const helper = peeked && isDefaultCuaProductHelperCurrent(peeked) ? peeked : undefined;
      const host = helper ? helper.macPermissionHost : undefined;
      if (!host || !host.running) {
        // Helper starts on demand: Setting page query = pull up standalone Helper (stable socket,
        // No launcher-pid → Automatically sleeps for 300s without access and does not enter the hosting system). After pulling up, check the truth value through the stable socket.
        let stable = await probeStableCuaHelperSocket();
        if (!stable) {
          stable =
            process.platform === "darwin"
              ? await launchStandaloneCuaHelperForStatus()
              : await launchWindowsCuaHelperForStatus();
        }
        if (!stable) {
          return {
            available: false,
            reason:
              "PixCode Computer Use is not running; it will start automatically on first Computer Use use.",
            idle: true,
          } satisfies { available: false; reason: string; idle: true };
        }
        // Directly check the true value of permissions on the standalone Helper (identity mode, no token).
        try {
          const { callBrokerMethod } = await import("@pixcode/pixcode-cua/broker/helperHealth");
          const report = await callBrokerMethod<{
            grant_owner: string;
            owner?: { display_name?: string };
            accessibility: CuaPermissionState;
            accessibility_probe_ok?: boolean;
            screen_recording: CuaPermissionState;
          }>({
            socketPath: stable,
            method: "permission_status",
            timeoutMs: 3000,
          });
          return {
            grantOwner: report.grant_owner,
            grantOwnerDisplayName: report.owner?.display_name ?? report.grant_owner,
            accessibility: report.accessibility,
            accessibilityProbeOk: report.accessibility_probe_ok === true,
            screenRecording: report.screen_recording,
            screenCaptureProbeOk: false,
          };
        } catch {
          return {
            available: false,
            reason: "PixCode Computer Use is starting up; retry in a moment.",
            idle: true,
          } satisfies { available: false; reason: string; idle: true };
        }
      }
      try {
        const report = await host.queryPermissionStatus();
        if (!helper || !isDefaultCuaProductHelperCurrent(helper)) {
          return {
            available: false,
            reason: "PixCode Computer Use lifecycle is disposed.",
          };
        }
        // The true value for Screen Recording must come from a new process: undoing has no effect on an already running resident helper,
        // It will always report granted as it was before it was revoked. When the true value cannot be obtained, fail-open uses the report value.
        const screenRecording = await resolveCuaScreenRecordingState(host, report.screen_recording);
        if (!isDefaultCuaProductHelperCurrent(helper)) {
          return {
            available: false,
            reason: "PixCode Computer Use lifecycle is disposed.",
          };
        }
        // Real screen-capture probe: TCC screen_recording === "granted" only indicates that the system has recorded authorization, but does not guarantee
        // WindowServer has released pixels for this process (wallpaper-frame / SR-not-live deviation). Only really capture non-empty pixels
        // Only when the screen is available end-to-end - the "ready/auto-close" of the UI is determined based on this. fail-closed: Detection error/timeout is always false.
        // Use the state after preflight for gate control: there is no need to spend another screen capture when the preflight judgment is denied.
        const screenCaptureProbeOk = await runCuaScreenCaptureReadinessProbe(
          host,
          screenRecording,
          queryOptions,
        );
        if (!isDefaultCuaProductHelperCurrent(helper)) {
          return {
            available: false,
            reason: "PixCode Computer Use lifecycle is disposed.",
          };
        }
        const reportedOwnerDisplayName =
          typeof report.owner?.display_name === "string" ? report.owner.display_name : undefined;
        return {
          grantOwner: report.grant_owner,
          grantOwnerDisplayName: reportedOwnerDisplayName ?? report.grant_owner,
          accessibility: report.accessibility,
          accessibilityProbeOk:
            report.accessibility_probe?.ok === true &&
            report.accessibility_probe?.classification === "functional",
          screenRecording,
          screenCaptureProbeOk,
        };
      } catch (error) {
        return {
          available: false,
          reason: `Could not read Computer Use Helper permission status: ${
            error instanceof Error ? error.message : String(error)
          }`,
        };
      }
    },
    async restartHelper(
      workspacePath: string,
      workspaceIdentity?: string,
      restartOptions?: CuaPermissionRestartOptions,
    ): Promise<CuaPermissionRestartResult> {
      if (process.platform !== "darwin") {
        return {
          ok: false,
          reason: "CUA permissions are only available on macOS.",
        };
      }
      const context = workspacePath ? { workspacePath, workspaceIdentity } : undefined;
      // Consistent with getStatus: the existing Helper will not be touched when the plug-in is closed, preventing settings page actions from changing the existing Agent runtime.
      if (
        !shouldUseCuaPermissionService({
          cuaEnabled: isCuaEnabledForContext(context),
        })
      ) {
        return {
          ok: false,
          reason: "PixCode Computer Use is not enabled (plugin off or not product mode).",
        };
      }
      // Use resolver.restart() to let the host reuse transport as much as possible; disposeWorkspace is not allowed
      // Rebuild the running Agent.
      const helper = await getOrCreateDefaultCuaProductHelper(context);
      const resolver =
        helper && helper.macPermissionHost && isDefaultCuaProductHelperCurrent(helper)
          ? helper.resolver
          : undefined;
      if (!resolver) {
        return {
          ok: false,
          reason: "PixCode Computer Use is not enabled (plugin off or not product mode).",
        };
      }
      try {
        if (restartOptions?.reason === "permission_granted") {
          await resolver.restartAfterPermissionGrant(restartOptions.onboardingSessionId);
        } else {
          await resolver.restart();
        }
        if (!helper || !isDefaultCuaProductHelperCurrent(helper)) {
          return {
            ok: false,
            reason: "PixCode Computer Use lifecycle is disposed.",
          };
        }
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          reason: `Failed to restart PixCode Computer Use: ${
            error instanceof Error ? error.message : String(error)
          }`,
        };
      }
    },
  };
  // The user's choice of dynamic workflow (docs/dynamic-workflow/launch.md "The user's choice"): The local settings file is the only source,
  // Read each time it is used. desktop-attached remote Host cannot read the desktop settings, choose to be pushed by desktop
  // (pixcodeAgentService.syncDynamicWorkflowUserMode), not injected here. If the reading fails, press "Follow".
  const resolveDynamicWorkflowUserMode = isDesktopAttachedRemote
    ? undefined
    : async () => (await settingService.get()).dynamicWorkflowMode;
  const codingPlanSubscriptionService = createCodingPlanSubscriptionService({
    apiClient,
    loadOAuthAccountMaterial,
    credentialService,
    ...(resolveDynamicWorkflowUserMode ? { resolveDynamicWorkflowUserMode } : {}),
    resolveOffPeakModelSelectionView: async () => {
      await providerRuntime.start();
      return buildOffPeakModelSelectionView(providerRuntime.registryService.getView());
    },
  });
  // The OffPeakTaskService singleton is created in the DI register IIFE below (later than the agent service);
  // Lazy binding with forward reference holders - offPeak/create protocol requests will only occur after the service collection assembly is complete.
  let offPeakTaskServiceForAgent: OffPeakTaskService | undefined;
  // The desktop-attached-remote assembly does not expose the Off-Peak tool surface (remote is not supported).
  const offPeakToolWiring =
    options?.serviceAuthorityMode === "desktop-attached-remote"
      ? {}
      : {
          resolveOffPeakClientConfig: () => codingPlanSubscriptionService.getOffPeakClientConfig(),
          resolveOffPeakTaskService: () => offPeakTaskServiceForAgent,
        };
  const setWorkspaceProjection =
    options?.setWorkspaceProjection ?? localSettings?.setWorkspaceProjection;
  setWorkspaceProjection?.(async (settings) => {
    const db = await taskIndexRepo.getOrganizationDatabase();
    const repository = await taskIndexRepo.getProjectRepository();
    db.exec("BEGIN");
    try {
      const directory =
        !options?.projectStorageHostId || options.projectStorageHostId === "local"
          ? readRemoteProjectDirectory(db)
          : { hosts: [], entries: [] };
      const projection = projectWorkspaceSettings(
        repository.readTree({ includeTasks: false }).projects,
        directory,
        settings,
      );
      db.exec("COMMIT");
      return projection;
    } catch (error) {
      if (db.isTransaction) db.exec("ROLLBACK");
      throw error;
    }
  });
  const publishProjectChange = async () => {
    // SQLite committed; old fields can only be derived from the latest directory within a lock that sets the owner.
    if (setWorkspaceProjection) await settingService.update({});
    await broadcastService.send({ channel: "state:projects", payload: {} });
  };
  const remoteProjectService = createRemoteProjectService({
    ...options?.remoteProjectConnection,
    controller: !options?.projectStorageHostId || options.projectStorageHostId === "local",
    database: () => taskIndexRepo.getOrganizationDatabase(),
    afterChange: publishProjectChange,
  });
  const projectService = createProjectService({
    directories: {
      home: async () => (await systemService.info()).homedir,
      read: (params) => fileService.readdir(params),
    },
    ownerHostId: options?.projectStorageHostId,
    resolveHost: options?.resolveProjectHostService,
    repository: () => taskIndexRepo.getProjectRepository(),
    workspaceDirectory: join(projectDataRoot(), "workspace"),
    afterChange: publishProjectChange,
    // The pixcodeAgentService is created below; the port is only used when the command is executed.
    data: {
      repository: () => taskIndexRepo.getProjectDataRepository(),
      port: createProjectDataPort({
        agent: {
          measure: (params) => {
            if (!pixcodeAgentService.measureSessionData)
              throw new Error("project.data-unavailable");
            return pixcodeAgentService.measureSessionData(params);
          },
          purge: (params) => {
            if (!pixcodeAgentService.purgeSessionData) throw new Error("project.data-unavailable");
            return pixcodeAgentService.purgeSessionData(params);
          },
        },
        checkpointDirectory: (workspacePath) => getWorkspaceCheckpointDirectory(workspacePath),
      }),
    },
  });
  const taskGroupService = createTaskGroupService({
    database: () => taskIndexRepo.getOrganizationDatabase(),
    resolveTasks: async (refs) => {
      // Only the authoritative directory of the owning Host is read; project routing does not establish connections for groups or start agents.
      const hostIds = [...new Set(refs.map((task) => task.hostId))];
      const results = await Promise.all(
        hostIds.map(async (hostId) => {
          const tree = await projectService.readTree({ hostId, includeDeletedTasks: true });
          const facts = new Map(
            [
              ...tree.tasks,
              ...(tree.deletedTasks ?? []).map((task) => ({ ...task, deleted: true })),
            ].map((task) => [groupTaskKey(task), task]),
          );
          return refs
            .filter((ref) => ref.hostId === hostId)
            .flatMap((ref) => {
              const fact = facts.get(groupTaskKey(ref));
              return fact && fact.hostId === ref.hostId && fact.workspacePath === ref.workspacePath
                ? [{ ...fact, ...ref }]
                : [];
            });
        }),
      );
      return results.flat();
    },
    afterChange: () => broadcastService.send({ channel: "state:task-groups", payload: {} }),
  });
  const prepareProjectExecution = async (projectId: string) => ({
    ...(await projectService.prepareSession({ projectId })),
    hostId: options?.projectStorageHostId ?? "local",
    workspaceIdentity: undefined,
  });
  let appControlService: AppControlService | undefined;
  // Delete lease for a managed worktree: obtained by the worktree service and used by the Agent service and Terminal service to deny new operations (§8.3).
  // The lease only takes effect within this Host, provided that a machine has only one local Host: the application holds a single instance lock, and the main window only
  // primaryWindowCoordinator creates and reuses existing windows, and renderer refreshes and reuses the original Host. When multiple main windows are supported in the future,
  // Deletion needs to be coordinated across Hosts by main instead (docs/git/worktree.md §8.3).
  const worktreeRemovalGate = createWorktreeRemovalGate();
  const pixcodeAgentService = createPixCodeAgentService({
    credentialCipherProvider,
    reportPluginTelemetryEvent: options?.reportPluginTelemetryEvent,
    runSessionOperation: (target, operation) =>
      worktreeRemovalGate.runSessionOperation(
        target.sessionId,
        async () => {
          // Only local tasks may run in a managed worktree; cwd is only available via the tasks-index line (§2.1).
          // Returns null (unknown) when there are no task lines, rejected by the gate during deletion, without fallback to the workspace directory.
          if (target.workspaceIdentity?.trim()) return target.workspacePath;
          return (await taskIndexRepo.getProjectRepository()).readTaskCwd({
            workspacePath: target.workspacePath,
            taskId: target.sessionId,
          });
        },
        operation,
      ),
    resolveAppControlService: () => appControlService,
    appControlSourceServerId: options?.projectStorageHostId ?? "local",
    useSharedTaskRuntime: async (target) => {
      if (options?.projectStorageHostId && options.projectStorageHostId !== "local") return false;
      return !(await taskIndexRepo.getProjectRepository()).hasProjectWorkspace(target);
    },
    prepareProjectExecution,
    prepareForkCreation: async (target) => {
      (await taskIndexRepo.getProjectRepository()).reserveCreatedTask({
        task: { ...target, taskId: target.sessionId },
        parentTaskId: target.parentSessionId,
      });
    },
    prepareSessionCreation: async (target) => {
      const prepared = (await taskIndexRepo.getProjectRepository()).reserveCreatedTask({
        task: { ...target, taskId: target.sessionId },
        projectId: target.projectId,
        creationCommand: target.creationCommand,
        additionalDirectories: target.additionalDirectories,
      });
      return { sessionId: prepared.taskId, additionalDirectories: prepared.additionalDirectories };
    },
    resolveSessionDirectories: async (target) =>
      (await projectService.resolveSessionDirectories({ ...target, taskId: target.sessionId }))
        .additionalDirectories,
    ...(agentAccountProviderConfigSource
      ? { accountProviderConfigSource: agentAccountProviderConfigSource }
      : {}),
    accountRequestAuthService,
    readRequestVerificationConfig: () =>
      codingPlanSubscriptionService.getRequestVerificationConfig(),
    ...(modelSelectionReadinessSource ? { modelSelectionReadinessSource } : {}),
    authorizeLocalMediaPreviewPath: options?.authorizeLocalMediaPreviewPath,
    ...offPeakToolWiring,
    // Dynamic Workflow Grayscale: Unlike Off-Peak,
    // This is not tailored by serviceAuthorityMode - desktop-attached-remote Host for SSH/WSL/Docker
    // It is the sole arbiter of its own workspaces. When grayscale is turned on, the remote workspace also provides workflow.
    resolveDynamicWorkflowClientConfig: () =>
      codingPlanSubscriptionService.getDynamicWorkflowClientConfig(),
    ...(resolveDynamicWorkflowUserMode ? { resolveDynamicWorkflowUserMode } : {}),
    forwardDynamicWorkflowUserMode: options?.forwardDynamicWorkflowUserMode,
    commandResolver: options?.pixcodeAgentCommandResolver,
    presentationSurface: resolvePixCodeAgentPresentationSurface({
      runtimeSurface: options?.agentTelemetry?.runtimeSurface,
      serviceAuthorityMode: options?.serviceAuthorityMode,
      desktopContextPromptEnabled,
    }),
    onAutomationManualRunRequested: options?.onAutomationManualRunRequested,
    // Although createLocalServices exposes the reporter injection point, the old assembly is not passed on
    // PixCodeAgentProcessManager, causing the host to never report Agent spawn/exit to main, process monitor
    // Therefore, you cannot see the actual running Agent, and you cannot verify whether the read-only and writable upgrade reuses the same process.
    processLifecycleReporter: options?.processLifecycleReporter,
    spawnFallbackCwd: options?.pixcodeAgentSpawnFallbackCwd,
    // browser-use: host→main executes the bridge transparently to the onRequest browserExecute route of the agent service.
    browserControlExecutor: options?.browserControlExecutor,
    // Robot credentials only belong to the authorized Host; remote independent services cannot borrow local configuration to expand the read range.
    // The channel tool waits for the plug-in entrance to be accessed, only the default sending wiring is disabled, and the complete implementation is retained.
    // channelReplyExecutor: async (value) => {
    //   const request = channelReplyHostRequestSchema.parse(value);
    //   if (
    //     options?.topicResourceRelayChannel &&
    //     (isDesktopAttachedRemote || request.remoteSessionId)
    //   )
    //     return channelReplyResultSchema.parse(
    //       await options.topicResourceRelayChannel(request).call("reply", request),
    //     );
    //   if (isDesktopAttachedRemote) throw new Error("Desktop channel reply peer unavailable");
    //   const bots = services.getOptional(IBotsService);
    //   if (!bots?.replyToChannel) throw new Error("Bot channel reply unavailable");
    //   return bots.replyToChannel(request);
    // },
    topicResourceExecutor: async (request, signal) => {
      if (
        options?.topicResourceRelayChannel &&
        (isDesktopAttachedRemote || request.remoteSessionId)
      )
        return readTopicResourceFromRelay(
          options.topicResourceRelayChannel(request),
          request,
          signal,
        );
      if (isDesktopAttachedRemote) throw new Error("Desktop topic resource peer unavailable");
      const bots = services.getOptional(IBotsService);
      if (!bots?.readTopicResource) throw new Error("Topic resource service is unavailable");
      return bots.readTopicResource({ ...request, signal });
    },
    topicResourceValidator: async (request, signal) => {
      if (
        options?.topicResourceRelayChannel &&
        (isDesktopAttachedRemote || request.remoteSessionId)
      )
        return validateTopicResourceFromRelay(
          options.topicResourceRelayChannel(request),
          request,
          signal,
        );
      if (isDesktopAttachedRemote) throw new Error("Desktop topic resource peer unavailable");
      const bots = services.getOptional(IBotsService);
      if (!bots?.validateTopicResource)
        throw new Error("Topic resource authorization is unavailable");
      return bots.validateTopicResource({ ...request, signal });
    },
    // Official Server MCP identity header: host is the unique identity authority, and the Agent obtains it through a reverse request.
    // Provider existence reads formal Model Selection View; old Provider Snapshot is not restored.
    officialMcpAuthHeadersResolver: createOfficialMcpAuthHeadersResolver({
      accountRequestAuthService,
      getRegistryRevision: () =>
        providerRuntime.registryService.getSnapshot()?.registry.revision ?? null,
      loadOAuthIdentityMaterial: () => oauthCredentialRepo.loadIdentityMaterial(),
      loadOAuthAccountMaterial,
      modelSelectionService: providerRuntime.modelSelection,
    }),
    // Host is the identity authority boundary: provenance/origin must be verified again here, and cannot only rely on agent
    // fetch wrapper for adapter. Determine whether the implementation and the CLI side share the same copy of @pixcode/shared to avoid forking.
    // Origin parsing and reuse resolveCurrentPixCodeEndpointOrigin - the same caliber as the idle task (including settings
    // Cover), otherwise "the task can be connected in idle time, but the official MCP cannot be connected" will appear.
    // The dev switch must also be passed in, otherwise the local self-test will be unilaterally rejected by the host.
    officialMcpTrustedOrigins: createOfficialMcpTrustedOriginRegistry({
      devTrustedOriginsRaw: process.env[OFFICIAL_MCP_DEV_TRUSTED_ORIGINS_ENV],
      resolvePixCodeApiOrigin: resolveCurrentPixCodeEndpointOrigin,
    }),
    cuaOperationStateReporter: shouldEnableCuaOperationStateReporter({
      serviceAuthorityMode: options?.serviceAuthorityMode,
      hasReporter: Boolean(options?.cuaOperationStateReporter),
    })
      ? options?.cuaOperationStateReporter
      : undefined,
    // PixCode only publishes turn/session facts; the panel terminal policy is determined by the producer coordinator.
    ...(options?.serviceAuthorityMode === "desktop-local"
      ? {
          onCuaPipSessionLifecycle: (_workspace, event) => {
            void cuaPipSessionService.publishLifecycle(event);
          },
        }
      : {}),
    // Set the HTTP proxy of the page, No Proxy + Custom CA to read and inject the agent sub-process env when spawn is pressed.
    // Override model API/MCP/Bash egress traffic and trust the certificate explicitly configured by the user; the change will take effect the next time the agent is started.
    resolveSpawnEnv: async (context) => {
      const [settings] = await Promise.all([settingService.get(), providerRuntime.start()]);
      const agentNetwork =
        isDesktopAttachedRemote && options?.remoteAgentNetwork
          ? options.remoteAgentNetwork
          : {
              httpProxy: settings.httpProxy,
              noProxy: settings.httpProxyNoProxy,
            };
      const cuaPluginEnabled = isCuaEnabledForContext(context);
      let cuaProductHelperEnv: Record<string, string> = {};
      if (cuaPluginEnabled && (process.platform === "darwin" || process.platform === "win32")) {
        const brokerSocket =
          process.platform === "win32" ? getStableCuaPipeName() : resolveBrokerSocketPath();
        cuaProductHelperEnv = {
          [BROKER_SOCKET_ENV]: brokerSocket,
          [PIXCODE_CUA_PLUGIN_AUTHORITY_ENV_KEY]: randomBytes(16).toString("hex"),
        };
        if (process.platform === "win32") {
          const recipe = await resolveStableCuaWinRecipe();
          if (recipe) {
            cuaProductHelperEnv["PIXCODE_CUA_WIN_HELPER_RECIPE"] = JSON.stringify({
              ...recipe,
              hostPid: process.pid,
            });
          } else {
            cuaProductHelperEnv = {
              [BROKER_UNAVAILABLE_ENV]:
                "broker_unavailable: windows helper recipe could not be resolved",
            };
          }
        }
      }
      const telemetryEnv = getCapturedPixCodeAgentTelemetryEnv();
      const telemetryConfigured = Boolean(
        telemetryEnv.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT || telemetryEnv.OTEL_EXPORTER_OTLP_ENDPOINT,
      );
      const telemetryProfile = telemetryConfigured
        ? await oauthCredentialRepo.loadActiveUserProfile().catch(() => null)
        : null;
      const telemetryDeviceMid = telemetryConfigured
        ? options?.agentTelemetry?.getDeviceMid?.()?.trim()
        : undefined;
      // The Host is the only writer of the old configuration migration. Wait for initialization to complete before Agent spawn to avoid Worker
      // First get the provider_config.json that does not exist yet and publish a short empty Registry.
      await providerConfigRuntime.start();
      return {
        [PIXCODE_PREINSTALLED_TOOLS_AVAILABLE_ENV]:
          !isDesktopAttachedRemote && options.preinstalledToolsBinDir ? "1" : undefined,
        ...(!isDesktopAttachedRemote && options.preinstalledToolsBinDir
          ? { PATH: prependPathEntries(process.env.PATH ?? "", [options.preinstalledToolsBinDir]) }
          : {}),
        ...buildAgentRuntimeEnv({
          httpProxy: agentNetwork.httpProxy,
          noProxy: agentNetwork.noProxy,
          caCertPath: settings.httpProxyCaCertPath,
        }),
        // Send the authoritative origin parsed by the host (including settings override) to the agent, otherwise the agent side will just press
        // env derivation, the input bifurcation of trust determination on both sides when test env + custom endpoint, the official MCP fails closed as a whole.
        ...buildAgentEndpointOriginEnv(await resolveCurrentPixCodeEndpointOrigin()),
        // The X-Client-Language requested by the Agent model defaults to the Agent process Intl (when Dock is started without LANG, it falls back to en-US).
        // It has nothing to do with the interface language; here, the real-time interface language of the Host is delivered when spawn is pressed, and it will take effect the next time the Agent is started after the language is switched.
        // The remote Host does not inject resolveClientLanguage and maintains the remote Intl behavior.
        ...buildAgentClientLanguageEnv(options?.resolveClientLanguage?.()),
        // The broker credentials (socket/token) are injected into the agent spawn env, so that the built-in pixcode-cua plugin
        // The computer-use MCP server restores the token through __pixcode-plugin-host and connects to the broker.
        ...cuaProductHelperEnv,
        ...buildAgentTelemetrySpawnEnv({
          deviceMid: telemetryDeviceMid,
          runtimeSurface: options?.agentTelemetry?.runtimeSurface ?? "remote_workspace_host",
          telemetryEnv,
          userId: telemetryProfile?.id,
        }),
        ...createNodeProviderRuntimePathEnv({
          // Built-in Active paths are isolated by the current Endpoint and cannot be synchronized through fixed paths.
          // Getter reads; Agent spawn must wait for this round of Endpoint Source to complete parsing and materialization.
          pixcodeBuiltinFilePath: await providerConfigRuntime.resolvePixCodeBuiltinActiveFilePath(),
          personalFilePath: join(resolveAppConfigDir(), PERSONAL_PROVIDER_CONFIG_FILE_NAME),
        }),
      };
    },
    ...(!isDesktopAttachedRemote
      ? {
          prepareRuntimeWorkspace: subagentsService.prepareRuntimeState,
          readSubagentRuntimeConfig: subagentsService.readRuntimeConfig,
        }
      : {}),
    // Only the Desktop Host injects the reply language; the remote end and the Web do not inject it, and the CLI replies according to the conversation language after reading null.
    resolveReplyLanguage: options?.resolveReplyLanguage,
    ...(isDesktopAttachedRemote
      ? { sessionRuntimePreferencesAuthority: "external" as const }
      : {
          sessionRuntimePreferencesAuthority: "local" as const,
          resolveSessionRuntimePreferences: async (scope) => {
            // The budget has been unified and optional remote configuration cannot be used as a prerequisite for local/mobile shared-host session establishment.
            const settings = await settingService.get();
            const modelContextBudgetStrategy = DEFAULT_PIXCODE_MODEL_CONTEXT_BUDGET_STRATEGY;
            return {
              askUserQuestionAutoResolutionEnabled:
                settings.askUserQuestionAutoResolutionEnabled !== false,
              nativeSearchEnhancementsEnabled: settings.nativeSearchEnhancementsEnabled !== false,
              toolSearchMode: settings.toolSearchMode ?? DEFAULT_APP_TOOL_SEARCH_MODE,
              totalTokensReminderEnabled: settings.totalTokensReminderEnabled === true,
              agentAlwaysBackgroundEnabled: settings.agentAlwaysBackgroundEnabled !== false,
              memoryEnabled: settings.memoryEnabled === true,
              modelContextBudgetStrategy,
              // user-execution only consumes the Shell; the shared default policy is a compatible placeholder for the unified result schema.
              // The strategy already fixed in the runtime-materialization phase will not be overwritten.
              ...(scope === "user-execution" && settings.integratedTerminalShell
                ? { integratedTerminalShell: settings.integratedTerminalShell }
                : {}),
            };
          },
        }),
  });
  providerConnectivityAgentService = pixcodeAgentService;
  // Helper health probe short timeout should not recycle the Agent midway through the Computer Use turn. resolver will restart
  // Postponed to the next request/turn boundary; if the broker is indeed invalid, the current turn will naturally fail and be resumed by the next request.
  hasActiveTurnRef = () => pixcodeAgentService.hasActiveCuaOperationTurn();
  // desktop-continuous UI directly subscribes to pixcodeSessionService, bypassing PixCode task adapter
  // mapServiceEvent path, causing task_complete to never write back to sqlite and the sidebar spinner to stop.
  // Assemble a shared taskIndexRepo + syncer in the services layer, and any entry in the session will wake up
  // Shadow subscription converges the runtime final state into sqlite.
  const pixcodeTaskIndexSyncer = createPixCodeTaskIndexSyncer({
    agentService: pixcodeAgentService,
    taskIndexRepo,
    // v4 commands only return admission receipts, exit protection must consume authoritative session state instead of RPC in-transit numbers.
    reportActiveSessionCount: options?.taskRuntimeReporter?.onActiveSessionCountChanged
      ? (runningTaskCount) =>
          options.taskRuntimeReporter?.onActiveSessionCountChanged?.({ runningTaskCount })
      : undefined,
  });
  // Automatic archiving is only triggered by the scheduled scan here (starting the first round + every hour + setting changes to make up for the scan); readTree and task click
  // ArchiveInactive is no longer executed. The criterion still excludes non-terminal sessions observed by syncer and does not launch the CLI for scanning.
  const taskAutoArchiveScheduler = createTaskAutoArchiveScheduler({
    readPolicy: async () => {
      const settings = await settingService.get();
      if (!settings.taskAutoArchiveEnabled) return null;
      const days = Math.max(1, Math.floor(settings.taskAutoArchiveOlderThanDays ?? 30));
      return {
        cutoff: Date.now() - days * 86_400_000,
        activeTasks: pixcodeTaskIndexSyncer.activeTaskRefs(),
      };
    },
    repository: () => taskIndexRepo.getProjectRepository(),
    afterChange: async (archived) => {
      // Bug root cause: automatic archiving directly changes to sqlite, only broadcasts project changes and does not send task_archived;
      // The Controller relies on the task fact flow to close the tab of the archived task, and the missing event will cause the vocal Browser guest to stay in the background.
      for (const task of archived) {
        pixcodeTaskIndexSyncer.emitWorkspaceTaskListChanged(task, undefined, "task_archived");
      }
      await publishProjectChange();
    },
  });
  // The plugin can be toggled at runtime. Do not let a previously created resolver continue
  // health-checking/restarting Helper after disable, and create it lazily after enable.
  // Dynamic resolver: isPluginEnabled and helper are created using the same isCuaEnabledForContext gate (the same dev mode),
  // Avoid the separation of resolver pass-through and helper already built in development scenarios.
  const defaultCuaProductMcpServerResolver = createDynamicCuaProductMcpServerResolver({
    isPluginEnabled: (context) => isCuaEnabledForContext(context),
    getResolver: async () => {
      // peek-only——The resolver belongs to the managed host system, and returns undefined when the host is not built (lazy startup)
      // CUA via node_repl + stable socket, does not depend on this resolver); never acquired here.
      const helper = defaultCuaProductHelperLifecycle.peek()?.helper;
      return helper && isDefaultCuaProductHelperCurrent(helper) ? helper.resolver : undefined;
    },
    isResolverCurrent: (resolver) =>
      defaultCuaProductHelperLifecycle.peek()?.helper.resolver === resolver,
  });
  const cuaProductMcpServerResolver =
    options?.cuaProductMcpServerResolver ?? defaultCuaProductMcpServerResolver;
  const pixcodeSessionService = createPixCodeSessionService({
    agentService: pixcodeAgentService,
    taskIndexSyncer: pixcodeTaskIndexSyncer,
    cuaProductMcpServerResolver,
  });
  const gitCommitMessageGenerator = new GitCommitMessageGenerator({
    currentModelProvider: {
      async readCurrentModel() {
        // Git sidecar belongs to the target Environment; the initial model reads the same Host View directly,
        // No more inferring models and reasoning through temporary Agent workspace state.
        return (await providerRuntime.modelSelection.getView()).preferredSelection ?? null;
      },
    },
    textGenerator: {
      async generateText(params) {
        return await pixcodeAgentService.generateWorkspaceText({
          workspacePath: params.workspacePath,
          ...(params.workspaceIdentity ? { workspaceIdentity: params.workspaceIdentity } : {}),
          selection: params.selection,
          prompt: params.prompt,
          querySource: params.querySource,
        });
      },
    },
    logger: createServiceLogger("git-commit-message"),
  });
  const gitService = createGitService({
    commitMessageGenerator: gitCommitMessageGenerator,
  });
  // The terminal instance needs to be registered to the renderer at the same time and used for the occupancy check before the worktree is deleted. It must be the same instance.
  const terminalService = createTerminalService({
    settingService,
    isCwdBlocked: (cwd) => worktreeRemovalGate.isRemoving(cwd),
  });
  const isLocalProjectHost =
    !options?.projectStorageHostId || options.projectStorageHostId === "local";
  const managedWorktreeService = createManagedWorktreeService({
    isLocalHost: isLocalProjectHost,
    repository: () => taskIndexRepo.getProjectRepository(),
    git: createGitWorktreeRepo({
      commandProvider: createGitCommandProvider(),
      dataBaseDir: getDataBaseDir,
    }),
    removalGate: worktreeRemovalGate,
    runtime: {
      hasTerminalsUnder: async (path) =>
        (await terminalService.listTerminalIdsUnderPath({ path })).length > 0,
      releaseSessionsUnder: async (target) => {
        if (!pixcodeAgentService.releaseSessionsUnderDirectory)
          throw new Error("worktree.release-unsupported");
        return await pixcodeAgentService.releaseSessionsUnderDirectory(target);
      },
    },
    agent: {
      supportsWorktreeCwd: async (target) =>
        (await pixcodeAgentService.supportsWorktreeCwd?.(target)) ?? false,
      // HOST_WORKTREE_COMMAND can only be set by this service and cannot be carried by the rendering process via RPC (§5.1).
      sendCommand: (command) =>
        pixcodeAgentService.sendConversationCommandV4({
          ...command,
          [HOST_WORKTREE_COMMAND]: true,
        }),
      queryCommandResult: async (target) => {
        if (!pixcodeAgentService.queryCommandResult) throw new Error("worktree.query-unsupported");
        return await pixcodeAgentService.queryCommandResult(target);
      },
    },
    reportCreatingCount: (count) =>
      options?.quitBlockerReporter?.onQuitBlockersChanged(
        count > 0 ? [{ kind: "worktree-creating", count }] : [],
      ),
    afterChange: publishProjectChange,
  });
  // The task wrapper is provided by the PixCode task service adapter; the core session state is maintained by the PixCode agent server.
  const pixcodeTaskService = createPixCodeTaskServiceAdapter({
    pixcodeAgentService,
    taskIndexRepo,
    taskIndexSyncer: pixcodeTaskIndexSyncer,
    settingService,
    cuaProductMcpServerResolver,
  });
  appControlService = createAppControlService({
    sourceServerId: options?.projectStorageHostId ?? "local",
    projects: projectService,
    discovery: createAppControlDiscoveryDirectory({
      sourceServerId: options?.projectStorageHostId ?? "local",
      projects: projectService,
      ...(!options?.projectStorageHostId || options.projectStorageHostId === "local"
        ? { remoteProjects: remoteProjectService }
        : {}),
      resolveSource: options?.resolveAppControlDiscoverySource,
    }),
    resolveWorkspaceIdentity:
      options?.projectStorageHostId && options.projectStorageHostId !== "local"
        ? async (workspacePath) =>
            (await sourceServerWorkspaceService.resolveWorkspace({ workspacePath }))
              .canonicalWorkspaceKey
        : undefined,
    tasks: pixcodeTaskService,
    agent: pixcodeAgentService,
    models: providerRuntime.modelSelection,
    navigation: options?.appControlNavigation,
    prepareCreation: ({ projectId }) => projectService.prepareSession({ projectId }),
    findCreationReceipts: async (creationCommand) =>
      (await taskIndexRepo.getProjectRepository()).findCreationReceipts({ creationCommand }),
    reserveFork: async (target) => {
      // The fork body is created by the CLI; product ownership remains through the Host's existing atomic reservation owner.
      (await taskIndexRepo.getProjectRepository()).reserveCreatedTask({
        task: target,
        projectId: target.projectId,
        forkedFromTaskId: target.forkedFromTaskId,
      });
    },
  });
  options?.onAppControlServiceCreated?.({
    service: appControlService,
    sourceServerId: options?.projectStorageHostId ?? "local",
  });
  const botsRepo = new BotsRepo();
  const botLog = createServiceLogger("bots");
  const botRemoteWorkspaceService = options.resolveBotProjectConnection
    ? createBotProjectRuntime({
        remoteProjectService,
        resolveOnline: options.resolveBotProjectConnection,
        onConnectionsChanged: (listener) =>
          broadcastService.onMessage((event) => {
            if (event.channel === "state:projects") listener();
          }),
        readBoundTargets: async () =>
          Object.values((await botsRepo.readState()).bots).flatMap((context) =>
            context.workspaceIdentity
              ? [
                  {
                    workspacePath: context.workspacePath,
                    workspaceIdentity: context.workspaceIdentity,
                    hostId: context.hostId,
                  },
                ]
              : [],
          ),
        readRuntimePreferences: async () => {
          const settings = await settingService.get();
          return {
            askUserQuestionAutoResolutionEnabled:
              settings.askUserQuestionAutoResolutionEnabled !== false,
            modelIoFullRetentionEnabled: settings.modelIoFullRetentionEnabled === true,
            pluginAutoRecommendationEnabled: settings.pluginAutoRecommendationEnabled === true,
          };
        },
        warn: (message) => botLog.warn(message),
      })
    : undefined;
  const oauthService = createOAuthService(credentialService, {
    captureCredentialGuard: () => credentialService.captureRecoveryGuard(),
    apiClient,
    onProviderLogout: handleOAuthProviderLogout,
  });
  associatedProfileRefreshRef.current = async (expected) => {
    await oauthService.refreshAccountProfile(expected);
  };
  const pixcodeJwtLogoutLogger = createServiceLogger("pixcode-jwt-logout");
  pixcodeJwtLogoutHandlerRef.current = (input, headers) => {
    // The conditional exit itself is serially deduplicated; new credential 401s waiting for the arrival of old candidates cannot be discarded.
    void oauthService
      .logoutIfCurrentCredentialRequest(input, headers)
      .then((invalidated) => {
        // A new login may have been completed after the 401 classification; only old sessions that are actually cleared in the queue are broadcast to expire.
        if (invalidated) {
          void broadcastService.send({
            channel: PIXCODE_JWT_INVALID_BROADCAST_CHANNEL,
            payload: {},
          });
        }
      })
      .catch((error) => {
        pixcodeJwtLogoutLogger.warn("PixCode JWT logout failed", { error });
      });
  };
  // Desktop Host scanned Account Provider again from Settings View, bypassing
  // The entitlement/executable fact of the Registry also makes it impossible to uniquely select when multiple packages are visible at the same time.
  // The idle service and Host dispatch must share the same Registry-backed credential resolution closure.
  const offPeakCredentialResolverDeps = {
    loadOAuthAccountMaterial,
    getRegistryRevision: () =>
      providerRuntime.registryService.getSnapshot()?.registry.revision ?? null,
    accountRequestAuthService,
    resolveAccountProvider: async () => {
      await providerRuntime.start();
      // The start cache is ready for the first time; after the account is added or switched, the most recently completed snapshot of the Registry must be read.
      const snapshot = providerRuntime.registryService.getSnapshot()!;
      const providers = snapshot.resolution.registryProviders.filter(
        (candidate) =>
          candidate.config.access.type === "account" &&
          (candidate.config.access.mode === "individual-coding-plan" ||
            candidate.config.access.mode === "team-coding-plan"),
      );
      if (providers.length !== 1) return null;
      const provider = providers[0]!;
      const config = provider.config;
      const staticAccess = pixcodeProviderAccountAccessSchema.parse(config.access.toJSON());
      const access = await accountRequestAuthService.resolveAccessCurrent(staticAccess);
      if (!access) return null;
      return {
        providerId: provider.providerId,
        access: pixcodeAccountAccessSchema.parse(access),
        ...(config.api?.baseUrl ? { baseURL: config.api.baseUrl } : {}),
      };
    },
  };
  const buildOffPeakRequestAuthForTicket: OffPeakRequestAuthBuilder = async (ticketId) =>
    buildOffPeakRequestAuth({
      credentials: await resolveOffPeakCredentials(offPeakCredentialResolverDeps),
      ticketId,
    });
  const fileService = createFileService({
    workspaceFileSearchFilter: options?.workspaceFileSearchFilter,
  });
  const mediaPreviewService = createMediaPreviewService({
    fileService,
    authorizeLocalMediaPreviewPath: options?.authorizeLocalMediaPreviewPath,
    createLocalMediaPreviewUrl: buildLocalMediaPreviewUrl,
  });
  const conversationShareClient = new ConversationShareHttpClient({
    // Always use the real API when sharing the runtime; test/Mock scenarios should be explicitly injected in the service unit test or Web fixture.
    // You cannot have the development environment generate mock-share links by default that only exist in process memory.
    apiClient,
    baseUrl: buildRuntimePixCodeApiUrl(process.env, "/api/v1"),
    tokenProvider: async (): Promise<string | null> => {
      const activeProvider = await oauthCredentialRepo.getActiveProvider();
      if (!activeProvider) {
        return null;
      }
      const tokenSet = await oauthCredentialRepo.loadTokenSet(activeProvider);
      return tokenSet?.pixcodeJwtToken ?? tokenSet?.accessToken ?? null;
    },
  });
  const conversationShareService: IConversationShareServiceType = isDesktopAttachedRemote
    ? createUnsupportedConversationShareService({
        message: "Conversation publishing is not available for remote workspaces",
      })
    : new ConversationShareService({
        pixcodeAgentService,
        pixcodeSessionService,
        client: conversationShareClient,
        artifactSource: createLocalConversationShareArtifactSource(),
      });
  // Lazy factories on the registration chain (such as OffPeak) will create tasks-index sqlite repo respectively; first collect this array,
  // After the services collection is built, it is uniformly registered into the sharedSqliteRepos side table before return.
  const sqliteReposToClose: Array<{ close(): void }> = [];
  const marketingAssets = createMarketingAssetRegistry({
    allowLoopback: PIXCODE_ENV === "test" || process.env.NODE_ENV === "development",
  });
  const services = new ServiceCollection()
    .register(
      IMarketingTouchService,
      createMarketingTouchService({
        apiClient,
        getToken: () => loadPixCodeJwtToken(credentialService),
        getDeviceMid: () => options?.agentTelemetry?.getDeviceMid?.(),
        baseUrl: buildRuntimePixCodeApiUrl(process.env, "/"),
        appVersion: PIXCODE_VERSION,
        onSnapshot: (snapshot) => marketingAssets.accept(snapshot),
      }),
    )
    .register(
      IVoiceInputService,
      createVoiceInputService({
        apiClient,
        getToken: () => loadPixCodeJwtToken(credentialService),
        resolveOrigin: resolveCurrentPixCodeEndpointOrigin,
        createSocket: (url) => hostApiNetworkTransport.createWebSocket(url),
      }),
    )
    .register(IFileService, fileService)
    .register(IMediaPreviewService, mediaPreviewService)
    .register(
      ICloudContentService,
      createCloudContentService({
        publishedAssets: marketingAssets,
        cacheRoot: join(getContentAppConfigDir(), "cache", "content-bundles", randomUUID()),
      }),
    )
    .register(IGitService, gitService)
    .register(IManagedWorktreeService, managedWorktreeService)
    .register(IGitCheckpointService, gitCheckpointService)
    .register(ISystemService, systemService)
    .register(ITerminalService, terminalService)
    .register(ISettingService, settingService)
    .register(IOnboardingRecordService, onboardingRecordService)
    // RPC is distributed based on the runtime method name, and the Host private bulk credential port cannot be registered directly to the Renderer.
    .register(ICredentialService, {
      // The entire library is checked/restored without keystrokes for reading and writing; whether it is open to the current connection is determined by the recovery strategy of exposeOnChannelServer.
      inspectStore: () => credentialService.inspectStore(),
      recoverStore: (fingerprint) => credentialService.recoverStore(fingerprint),
      load: (key) => credentialService.load(key),
      save: (key, value) => credentialService.save(key, value),
      delete: (key) => credentialService.delete(key),
    })
    .register(IBroadcastService, broadcastService)
    .register(IPixCodeTaskService, pixcodeTaskService)
    .register(IPixCodeAgentService, pixcodeAgentService)
    .register(IPixCodeSessionService, pixcodeSessionService)
    .register(IProjectService, projectService)
    .register(ITaskGroupService, taskGroupService)
    .register(IRemoteProjectService, remoteProjectService)
    .register(ICuaPermissionService, cuaPermissionService)
    .register(ICuaPipSessionService, cuaPipSessionService)
    .register(IConversationShareService, conversationShareService)
    .register(
      IBotsService,
      createBotsService({
        repo: botsRepo,
        projectService,
        remoteProjectService,
        ownerHostId: options?.projectStorageHostId ?? "local",
        credentialService,
        pixcodeTaskService,
        broadcastService,
        settingService,
        modelSelectionService: providerRuntime.modelSelection,
        remoteWorkspaceService: botRemoteWorkspaceService
          ? { ...botRemoteWorkspaceService, resolveWorkspace: options?.resolveBotRemoteWorkspace }
          : undefined,
        // Both remote and local Bots read the Model Selection View of the Environment to which they belong.
        // The old Preset is no longer polled during remote startup to avoid re-creating a set of model candidate facts.
        runStartupBackgroundTasks: !isDesktopAttachedRemote,
      }),
    )
    .register(IFileWatcherService, createFileWatcherService())
    .register(IOAuthService, oauthService)
    .register(ISourceServerWorkspaceService, sourceServerWorkspaceService)
    .register(
      IUsageStatsService,
      createUsageStatsService({
        apiClient,
        loadOAuthAccountMaterial,
        accountRequestAuthService,
        pixcodeAgentService,
        officialMcpCredentialSource,
      }),
    )
    .register(ICodingPlanSubscriptionService, codingPlanSubscriptionService)
    .register(
      IClientConfigService,
      createClientConfigService({
        apiClient,
        resolvePixCodeJwtToken: () => loadPixCodeJwtToken(credentialService),
        resolveRequestContext: async () => ({
          endpointOrigin: await resolveCurrentPixCodeEndpointOrigin(),
          appVersion: PIXCODE_VERSION,
          platform: `${process.platform}-${process.arch}`,
        }),
      }),
    )
    .register(IClientScenesService, createClientScenesService({ apiClient }))
    .register(
      IOffPeakTaskService,
      (() => {
        // Free time task orchestration service (independent of automation service plane):
        // The singleton owner is in this collection, the renderer is directly connected via ProxyChannel, and the host dispatcher obtains the same instance via getOptional.
        const offPeakLogger = createServiceLogger("off-peak");
        const resolveCredentials = () => resolveOffPeakCredentials(offPeakCredentialResolverDeps);
        const originResolver = createOffPeakOriginResolver({
          logger: offPeakLogger,
          resolveUpstream: () => resolveOffPeakMockUpstream(offPeakCredentialResolverDeps),
        });
        const offPeakTaskRepo = new OffPeakTaskRepo();
        // OffPeakTaskRepo also holds the tasks-index.sqlite connection; collects the pre-chain array, and registers it uniformly after the services are built.
        // (The factory is executed during the registration chain evaluation period. At this time, the services constant has not yet been initialized and cannot be directly referenced)
        sqliteReposToClose.push(offPeakTaskRepo);
        const offPeakTaskService = new OffPeakTaskService({
          prepareProjectExecution,
          repo: offPeakTaskRepo,
          client: createOffPeakServerClient({
            resolveOrigin: originResolver.resolveOrigin,
            resolveCredentials,
            logger: offPeakLogger,
            resolveClientLanguage: options?.resolveClientLanguage,
          }),
          resolveCodingPlanSupport: () =>
            resolveOffPeakCodingPlanSupport(offPeakCredentialResolverDeps),
          resolveTelemetryProviderName: async () =>
            resolveSafeTelemetryHostname(await originResolver.resolveOrigin()),
          resolveModelSelection: async (input) => {
            await providerRuntime.start();
            const support = await resolveOffPeakCodingPlanSupport(offPeakCredentialResolverDeps);
            const providerId = support.supported
              ? OFF_PEAK_PROVIDER_IDS[support.providerFamily]
              : undefined;
            const provider = providerId
              ? providerRuntime.registryService
                  .getView()
                  .providers.find((candidate) => candidate.providerId === providerId)
              : undefined;
            const modelId = input.modelId ?? provider?.models[0]?.modelId;
            if (!provider || !modelId) {
              return {
                ok: false as const,
                validation: {
                  ok: false as const,
                  code: "provider-not-found" as const,
                  providerId: providerId ?? "",
                },
              };
            }
            // The old row does not have a Provider identity; it can only reuse the Account Family that has been decided in the current account credential chain.
            // Cannot guess the Registry/JSON order.
            const selection = {
              providerId: provider.providerId,
              modelId,
              ...(input.reasoningLevel
                ? { options: { reasoningLevel: input.reasoningLevel } }
                : {}),
            };
            const validation = providerRuntime.registryService.validateSelection(selection);
            return validation.ok
              ? { ok: true as const, selection }
              : { ok: false as const, validation };
          },
          logger: offPeakLogger,
          requestSchedulerWake: options?.onOffPeakSchedulerWakeRequested,
          stopRunningTask: async (params) => {
            await pixcodeTaskService.stopGeneration({
              taskId: params.conversationId,
              workspacePath: params.workspacePath,
              ...(params.workspaceIdentity ? { workspaceIdentity: params.workspaceIdentity } : {}),
            });
          },
          onDispose: () => {
            void originResolver.close().catch(() => undefined);
          },
        });
        offPeakTaskService.startSync();
        // Write back the forward reference for calls by the offPeak/create and offPeak/list protocol handlers of pixcodeAgentService.
        offPeakTaskServiceForAgent = offPeakTaskService;
        return offPeakTaskService;
      })(),
    )
    .register(
      IHighspeedCardService,
      (() => {
        const origin = resolveRuntimePixCodeEndpointOrigin(process.env);
        const rawMockScenario = process.env.PIXCODE_HIGHSPEED_MOCK_SCENARIO;
        const mockScenarios = new Set<HighspeedMockScenario>([
          "hit-fast",
          "miss",
          "hit-after-timeout",
          "hit-invalid-model",
          "hit-queue-edit",
          "existing-foreign-task-card",
          "expired-card",
        ]);
        const mockScenario = mockScenarios.has(rawMockScenario as HighspeedMockScenario)
          ? (rawMockScenario as HighspeedMockScenario)
          : null;
        const ownerKeyForUser = (userId: string) =>
          `v1:${createHash("sha256").update(userId).digest("hex")}`;
        const resolveHealthyIdentity = async () => {
          const identity = await oauthCredentialRepo.loadIdentityMaterial();
          return identity
            ? {
                ownerKey: ownerKeyForUser(identity.pixcodeUserId),
                sessionScope: JSON.stringify(identity),
                pixcodeJwt: identity.pixcodeJwtToken,
              }
            : null;
        };
        const transport = mockScenario
          ? createHighspeedMockTransport({ scenario: mockScenario })
          : createHighspeedHttpTransport({
              drawUrl: `${origin}/api/v1/highspeed/draw`,
              healthyBaseUrl: `${origin}/api/v1/highspeed/`,
              logger: createServiceLogger("highspeed"),
              drawHeaders: async () => {
                const credentials = await resolveOffPeakCredentials(offPeakCredentialResolverDeps, {
                  allowMockCredentials: false,
                });
                return buildHighspeedCodingPlanAuthHeaders({
                  pixcodeJwt: credentials.jwt,
                  codingPlanAuthorization: credentials.codingPlanAuthorization,
                  targetType:
                    credentials.organizationId && credentials.projectId ? "TEAM" : "PERSONAL",
                  ...(credentials.organizationId
                    ? { organizationId: credentials.organizationId }
                    : {}),
                  ...(credentials.projectId ? { projectId: credentials.projectId } : {}),
                });
              },
              healthyHeaders: async () => {
                throw new Error("highspeed healthy requires captured identity");
              },
            });
        return new HighspeedCardService({
          transport,
          resolveHealthyIdentity,
          // Ordinary mocks only verify the card drawing UI and do not rely on hidden execution providers; out-of-directory models and queue editing scenarios
          // Real Highspeed execution Selection must be used to cover creation period return and queue model isolation.
          inferenceMode:
            mockScenario &&
            mockScenario !== "hit-invalid-model" &&
            mockScenario !== "hit-queue-edit"
              ? "session-default"
              : "highspeed",
          // Rule 11: Draw is only open to Coding Plan users; mock scenes are allowed for local verification.
          resolveCodingPlanSupported: mockScenario
            ? async () => true
            : async () =>
                (await resolveOffPeakCodingPlanSupport(offPeakCredentialResolverDeps)).supported,
          // Rule 14: Session models must belong to the model directory of the selected Coding Plan Provider (Built-in Provider
          // Config projection) before initiating a new draw; the mock scene is released for local verification.
          resolveModelCovered: mockScenario
            ? async () => true
            : async (providerId, modelId) => {
                const view = await providerRuntime.modelSelection.getView();
                const provider = view.providers.find((item) => item.providerId === providerId);
                return provider?.models.some((model) => model.modelId === modelId) ?? false;
              },
          // Accelerated inference and draw use the same highspeed gateway and the same Coding Plan. Double JWT contracts: must be carried
          // pixcode JWT + Coding Plan business JWT + Team identity header. Previously, only pixcode JWT + card ID was sent to the gateway.
          // Coding Plan rights cannot be verified and 401 auth_failed is returned. Reuse the same selected with draw header
          // connection analysis to avoid transferring the card of one account identity to another acceleration provider.
          resolveInferenceAuth: async () => {
            const credentials = await resolveOffPeakCredentials(offPeakCredentialResolverDeps, {
              allowMockCredentials: false,
            });
            return {
              pixcodeJwt: credentials.jwt,
              family: credentials.providerFamily,
              accountScope: credentials.accountScope,
              ...(credentials.pixcodeUserId
                ? { ownerKey: ownerKeyForUser(credentials.pixcodeUserId) }
                : {}),
              codingPlanAuthorization: credentials.codingPlanAuthorization,
              targetType: credentials.organizationId && credentials.projectId ? "TEAM" : "PERSONAL",
              ...(credentials.organizationId ? { organizationId: credentials.organizationId } : {}),
              ...(credentials.projectId ? { projectId: credentials.projectId } : {}),
            };
          },
        });
      })(),
    )
    .register(ISkillsService, skillsService)
    .register(ISkillSyncService, createSkillSyncService())
    .register(IMcpSyncService, mcpSyncService)
    .register(
      IGenUiService,
      createGenUiService({ registerSandbox: options?.registerPluginSandbox }),
    )
    .register(IPluginUiBridgeService, pluginUiBridgeService)
    .register(IPluginUiSamplingService, pluginUiSamplingService)
    .register(IPluginUiAppToolsService, pluginUiAppToolsService)
    // The plugin-sync registration was mistakenly deleted when merging the MCP/Plugin Management service assembly.
    // RemoteServiceAccess will still request the channel, causing local candidate enumeration to time out and remote synchronization to fail to start.
    .register(IPluginSyncService, pluginSyncService)
    // Data synchronization: the user configuration synchronization channel shared by sub-agent/command/hook, both the local machine and the remote Host are registered through this.
    .register(IUserConfigSyncService, createUserConfigSyncService())
    .register(IPluginsService, createPluginsService({ isDesktopRuntime: true }))
    // Settings page plug-in management thin service - plugins/* is the only consumption point on the host side of the old protocol words.
    .register(
      IPluginManagementService,
      createPluginManagementService({
        pixcodeAgentService,
        reportTelemetryEvent: options?.reportPluginTelemetryEvent,
        onMutationSucceeded: options?.onPluginManagementMutated,
      }),
    )
    .register(ISubagentsService, subagentsService)
    .register(ICommandsService, createCommandsService({ isDesktopRuntime: true }))
    .register(
      IHooksService,
      createHooksService({
        grantWorkspaceHookTrust: (params) => pixcodeAgentService.grantWorkspaceHookTrust(params),
      }),
    )
    .register(IMemoryService, createMemoryService())
    .register(IOutputStyleService, createOutputStyleService())
    .register(ISettingsSyncService, createSettingsSyncService({ settingService }))
    .register(
      IFeedbackService,
      createFeedbackService({
        ...options?.feedback,
        apiClient,
        credentialService,
        oauthService,
      }),
    )
    .register(IPromptAttachmentTransferService, createLocalPromptAttachmentTransferService());

  // Must be registered even if initial configuration is turned off lifecycle disposer:terminal fence Required before any delay setting/acquire
  // For recovery, "there is no Helper yet" cannot be mistaken for "no life cycle owner is required". Serial stop host when dispose.
  registerManagedCuaHelperHostForDispose(services, {
    stop: async () => {
      await defaultCuaProductHelperLifecycle.dispose();
    },
  });
  registerHostApiNetworkTransportForDispose(services, hostApiNetworkTransport);
  // The disposer will be preheated only after registration is completed. If createLocalServices throws an error midway, it cannot leave an unheld one, but it will be in the current
  // A high-privilege Helper created after the call stack ends; if it is disposed immediately after returning, terminal fence will take effect before acquire.
  // Helper lazy start: no warm-up - Helper is pulled up by the first CUA call of the SDK (spawn env injection
  // stable socket), or the user explicitly authorizes the flow (restartHelper) to pull up. Zero Helper is resident at startup.

  accountRequestAuthServices.set(services, accountRequestAuthService);
  offPeakRequestAuthBuilders.set(services, buildOffPeakRequestAuthForTicket);
  const pluginUserOptionsReader = getInProcessPluginUserOptionsReader(pixcodeAgentService);
  if (pluginUserOptionsReader) pluginUserOptionsReaders.set(services, pluginUserOptionsReader);

  providerRuntimes.set(services, providerRuntime);
  providerProvisioningSources.set(services, providerProvisioningSource);
  providerProvisioningTriggerDisposers.set(services, providerProvisioningDisposers);
  // The organization state of desktop-attached-remote is in the remote Host library and archived by the remote's own scanner; it is not scanned by the local machine.
  if (!isDesktopAttachedRemote) {
    const stopSettingsRescan = settingService.onDidUpdate((event) => {
      if (shouldRescanTaskAutoArchive(event.keys)) {
        void taskAutoArchiveScheduler.scan().catch(() => {});
      }
    });
    taskAutoArchiveScheduler.start();
    taskAutoArchiveDisposers.set(services, () => {
      stopSettingsRescan();
      taskAutoArchiveScheduler.dispose();
    });
  }
  services
    .register(IProviderSettingsService, providerRuntime.providerSettings)
    .register(IModelSelectionService, providerRuntime.modelSelection);
  if (isDesktopAttachedRemote || options.providerProvisioningTargetEnabled === true) {
    services.register(
      IProviderProvisioningTargetService,
      createProviderProvisioningTarget({
        providerRuntime,
        personalRepository: providerConfigRuntime.personalRepository,
        accountProviderSource: accountProviderConfigSource,
        credentialService,
        settingService,
        personalConfigFilePath: join(resolveAppConfigDir(), PERSONAL_PROVIDER_CONFIG_FILE_NAME),
        stateFilePath: join(resolveAppConfigDir(), "runtime", "provider", "provisioning.json"),
        listProvisioningCredentialKeys: () =>
          listProviderProvisioningCredentialKeys(getCredentialsFilePath()),
      }),
    );
  }
  const log = createServiceLogger("provider-runtime");
  void providerRuntime.start().then(
    () => {
      const snapshot = providerRuntime.registryService.getSnapshot()!;
      log.info("Provider Registry is ready", {
        configRevision: snapshot.sourceRevisions.config,
        providerCount: snapshot.registry.providers.length,
      });
    },
    (error: unknown) => {
      log.error("Provider configuration fact initialization failed", error);
    },
  );

  // See the comments in the sharedSqliteRepos declaration: Register all tasks-index sqlite handles, and the dispose chain will be closed uniformly.
  sqliteReposToClose.push(taskIndexRepo);
  sharedSqliteRepos.set(services, sqliteReposToClose);
  return services;
}

async function loadPixCodeJwtToken(
  credentialService: Pick<ICredentialService, "load">,
): Promise<string | null> {
  const jwt = (await credentialService.load("pixcodejwttoken"))?.trim();
  if (jwt) return jwt;
  const provider = (await credentialService.load("oauth:active_provider"))?.trim();
  if (!provider || !isBuiltinOAuthProvider(provider)) return null;
  return credentialService.load(`oauth:${provider}:access_token`);
}

export function createTelemetryUserIdLoader(
  credentialService: Pick<ICredentialService, "load">,
): () => Promise<string> {
  const log = createServiceLogger("telemetry-user-id");
  return async () => {
    try {
      const activeProvider = (await credentialService.load("oauth:active_provider"))?.trim() ?? "";
      if (!activeProvider) {
        return "";
      }

      const rawUserInfo = await credentialService.load(`oauth:${activeProvider}:user_info`);
      return readTelemetryOAuthUserId(rawUserInfo);
    } catch (error) {
      if (!isCredentialDecryptError(error)) {
        throw error;
      }

      // Bugfix: telemetry is only a read-only userId reporting entry and cannot be used before host OAuthService.
      // Do a partial cleanup of damaged credentials; otherwise, the logout closure of the derived model provider key will be missed.
      log.warn(undefined, "skip telemetry user id: OAuth credential decrypt failed", error);
      return "";
    }
  };
}

/** Only return the current PixCode JWT to the same event account; do not cache or modify login credentials. */
export function createTelemetryAuthorizationLoader(
  credentialService: Pick<ICredentialService, "load">,
): (userId: string) => Promise<string | null> {
  return async (userId) => {
    if (!userId) return null;
    try {
      const provider = (await credentialService.load("oauth:active_provider"))?.trim();
      // China also holds the PixCode master JWT; the old two-channel whitelist cannot be used to block remote control and reporting.
      if (!provider || !isBuiltinOAuthProvider(provider)) return null;
      const readUserId = async () =>
        readTelemetryOAuthUserId(await credentialService.load(`oauth:${provider}:user_info`));
      if ((await readUserId()) !== userId) return null;
      const jwt =
        (await credentialService.load("pixcodejwttoken"))?.trim() ||
        (await credentialService.load(`oauth:${provider}:access_token`));
      // Exiting/switching accounts may occur during asynchronous reading; it is prohibited to attach the token of the old identity to other account events.
      if (
        (await credentialService.load("oauth:active_provider"))?.trim() !== provider ||
        (await readUserId()) !== userId
      )
        return null;
      return toBearerAuthorization(jwt);
    } catch {
      return null;
    }
  };
}

export function createTelemetryMarketingParamsLoader(
  credentialService: ICredentialService,
): () => Promise<import("@pixcode/shared").OAuthLoginAttribution | null> {
  // Reason for recovery: Fixed return of null will lose the saved channel attribution, and the data warehouse should read the same fact of OAuth.
  const repo = new OAuthCredentialRepo(credentialService);
  return () => repo.loadLoginAttribution();
}

function readTelemetryOAuthUserId(rawUserInfo: string | null): string {
  if (!rawUserInfo) {
    return "";
  }

  try {
    const parsed = JSON.parse(rawUserInfo) as {
      id?: unknown;
      user_id?: unknown;
    };
    const id = typeof parsed.id === "string" ? parsed.id : "";
    const userId = typeof parsed.user_id === "string" ? parsed.user_id : "";
    return id.trim() || userId.trim();
  } catch {
    return "";
  }
}

export function disposeServiceResources(services: ServiceCollection): void {
  const content = services.getOptional(ICloudContentService);
  if (content && hasDisposeAllAndWait(content)) void content.disposeAllAndWait().catch(() => {});
  (
    services.getOptional(IGenUiService) as (IGenUiService & { dispose?(): void }) | undefined
  )?.dispose?.();
  // Bugfix: The host process did not uniformly traverse local services for resource recycling before exiting.
  // Services such as terminal/task wrapper that start up child processes can only wait for the host process to end itself, and may leave short residues in the timing.
  // Here, the local disposeAll hook of each service is called centrally, and "exit app = recycle all managed resources" is implemented as a mechanical action.
  const disposableServices = [
    services.getOptional(ITerminalService),
    services.getOptional(IPixCodeTaskService),
    services.getOptional(IPixCodeAgentService),
    services.getOptional(IPixCodeSessionService),
    services.getOptional(IBotsService),
    services.getOptional(IFileWatcherService),
    services.getOptional(ISubagentsService),
    services.getOptional(IOffPeakTaskService),
  ].filter((service) => service !== undefined);

  for (const service of disposableServices) {
    if (hasDisposeAll(service)) {
      service.disposeAll();
    }
  }

  // Synchronous best-effort: Terminate managed Computer Use Helper (without await, to avoid blocking the synchronized dispose path).
  const managedCuaHelperHost = managedCuaHelperHosts.get(services);
  if (managedCuaHelperHost) {
    void managedCuaHelperHost.stop().catch(() => {});
  }
  // Close the shared tasks-index sqlite handle (a dangling handle on Windows will cause subsequent directory cleanup to hit EBUSY)
  for (const repo of sharedSqliteRepos.get(services) ?? []) repo.close();
  sharedSqliteRepos.delete(services);
  providerRuntimes.get(services)?.dispose();
  for (const dispose of providerProvisioningTriggerDisposers.get(services) ?? []) dispose();
  providerProvisioningTriggerDisposers.delete(services);
  providerProvisioningSources.delete(services);
  taskAutoArchiveDisposers.get(services)?.();
  taskAutoArchiveDisposers.delete(services);
  managedHostApiNetworkTransports.get(services)?.dispose();
}

export async function disposeServiceResourcesAndWait(services: ServiceCollection): Promise<void> {
  (
    services.getOptional(IGenUiService) as (IGenUiService & { dispose?(): void }) | undefined
  )?.dispose?.();
  // When the app is closed, the host needs to wait for the agent process tree to complete the graceful + force cleanup.
  // The old synchronous dispose will lose the kill timer when the host exits, causing pixcode-cli/app-server to become an orphan process.
  // The CLI's EOF grace cannot be consumed by cloud content or terminal cleanup; first close Agent admission and complete process recycling.
  const disposableServices = [
    services.getOptional(IPixCodeAgentService),
    services.getOptional(ICloudContentService),
    services.getOptional(ITerminalService),
    services.getOptional(IPixCodeTaskService),
    services.getOptional(IPixCodeSessionService),
    services.getOptional(IBotsService),
    services.getOptional(IFileWatcherService),
    services.getOptional(ISubagentsService),
    services.getOptional(IOffPeakTaskService),
  ].filter((service) => service !== undefined);

  for (const service of disposableServices) {
    if (hasDisposeAllAndWait(service)) {
      await service.disposeAllAndWait();
    } else if (hasDisposeAll(service)) {
      service.disposeAll();
    }
  }

  // Waiting for the managed Computer Use Helper to terminate (best-effort): Helper is a long-lived high-privilege process, and service release semantics must be explicit
  // To shut it down, you can't just rely on launcher-pid watchdog / process exit.
  const managedCuaHelperHost = managedCuaHelperHosts.get(services);
  if (managedCuaHelperHost) {
    await managedCuaHelperHost.stop().catch(() => {});
  }
  // Close the shared tasks-index sqlite handle (same as disposeServiceResources, the asynchronous closing path must also be released)
  for (const repo of sharedSqliteRepos.get(services) ?? []) repo.close();
  sharedSqliteRepos.delete(services);
  providerRuntimes.get(services)?.dispose();
  for (const dispose of providerProvisioningTriggerDisposers.get(services) ?? []) dispose();
  providerProvisioningTriggerDisposers.delete(services);
  providerProvisioningSources.delete(services);
  taskAutoArchiveDisposers.get(services)?.();
  taskAutoArchiveDisposers.delete(services);
  await managedHostApiNetworkTransports
    .get(services)
    ?.disposeAndWait()
    .catch(() => {});
}

/** All application entries wait before opening RPC/scheduler; failure will not start the business writer. */
export async function migrateApplicationStorage(
  settings?: Pick<AppSettings, "lastWorkspaceSession" | "recentProjects">,
  hostId?: string,
): Promise<{ backupSkipped: boolean }> {
  const automations = new AutomationRepo();
  const offPeak = new OffPeakTaskRepo();
  const tasks = new TaskIndexRepo(settings, hostId);
  try {
    await automations.ensureReady();
    await offPeak.ensureReady();
    await tasks.ensureReady();
    return {
      backupSkipped:
        tasks.migrationBackupSkipped ||
        automations.migrationBackupSkipped ||
        offPeak.migrationBackupSkipped,
    };
  } finally {
    tasks.close();
    offPeak.close();
    automations.close();
  }
}

export {
  bindRemoteProjectIdentities,
  createRemoteIdentityRegistrationCache,
} from "#src/project/index.js";

export { startupStorage } from "#src/startup-storage/index.js";

/** Independent Servers share migration barriers and identity devices; the portal cannot open remote project RPC as local owner. */
export async function createServerHostServices(options: {
  topicResourceRelayChannel?: NonNullable<
    Parameters<typeof createLocalServices>[0]
  >["topicResourceRelayChannel"];
  sourceServerId: string;
  pixcodeBuiltinProviderConfigFilePath: string;
  providerProvisioningTargetEnabled?: boolean;
  credentialCipherProvider?: CredentialCipher;
}) {
  // Desktop-less environments cannot wait until first login or Provisioning to discover that system libraries are missing.
  const credentialCipherProvider =
    options.credentialCipherProvider ??
    (await createServerCredentialCipher({ filePath: getCredentialsFilePath() }));
  const projectStorageHostId = remoteHostIdFromWorkspaceIdentity(
    buildServerRemoteWorkspaceIdentity({ serverId: options.sourceServerId, workspacePath: "/" }),
  );
  if (!projectStorageHostId) throw new Error("Invalid Source Server storage identity");
  // Bug reason: billing/balance regards X-Device-Mid as required, and the independent Server host does not have Desktop main to write the device identity.
  // buildPixCodeSourceHeaders() is only read-only and does not generate. The original fix was only placed on the old stdio entry, SSH/WSL/Docker Core and
  // The Lite HTTP portal shares this assembly but is not guaranteed. The first Start Plan benefit query returns 400, and the Start model is judged to be unavailable.
  // After closing the interface to this assembly, all independent server entries get the deviceMid of the local machine before creating services; if it fails, it will only alarm, not block startup, and do not forge IDs.
  await ensureTelemetryDeviceMid().catch((error: unknown) => {
    createServiceLogger("server-host").warn(
      undefined,
      "Failed to initialize deviceMid; PixCode endpoint requests will not carry X-Device-Mid:",
      error instanceof Error ? error.message : String(error),
    );
  });
  await migrateApplicationStorage(await createSettingService().get(), projectStorageHostId);
  const workspaceAliasRepo = new SourceServerWorkspaceAliasRepo();
  const workspaceIdentityMapper = new SourceServerWorkspaceIdentityMapper();
  const sourceServerWorkspaceService = createSourceServerWorkspaceService(workspaceAliasRepo, {
    defaultWorkspaceIdentity: (workspacePath) =>
      buildServerRemoteWorkspaceIdentity({ serverId: options.sourceServerId, workspacePath }),
    onResolved: ({ workspacePath, canonicalWorkspaceKey }) => {
      workspaceIdentityMapper.register({
        stableIdentity: buildServerRemoteWorkspaceIdentity({
          serverId: options.sourceServerId,
          workspacePath,
        }),
        canonicalIdentity: canonicalWorkspaceKey,
      });
    },
  });
  const migrationFailedPathCount = await workspaceAliasRepo.getFailedPathCount();
  const services = createLocalServices({
    credentialCipherProvider,
    pixcodeBuiltinProviderConfigFilePath: options.pixcodeBuiltinProviderConfigFilePath,
    providerProvisioningTargetEnabled: options.providerProvisioningTargetEnabled,
    serviceAuthorityMode: "standalone-server",
    topicResourceRelayChannel: options.topicResourceRelayChannel,
    projectStorageHostId,
    sourceServerWorkspaceService,
  });
  return { services, workspaceIdentityMapper, migrationFailedPathCount };
}

export { scopeConversationShareServiceForAttachment } from "./conversation-share/conversationShareConnectionScope.js";
export { localRuntimeNetworkCapture } from "./pixcode-agent/localRuntimeNetworkCapture.js";

/** Only the interface language that can print ASCII is delivered; if it is missing, the key will not be written, and the Agent will fall back to its own Intl. */
function buildAgentClientLanguageEnv(locale: string | undefined): Record<string, string> {
  const value = locale?.trim();
  return value && /^[\x20-\x7e]+$/.test(value) ? { [PIXCODE_CLIENT_LANGUAGE_ENV]: value } : {};
}
