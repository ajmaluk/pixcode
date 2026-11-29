import type { IRemoteProjectService } from "#src/remote-projects/contract.js";
import type { ITaskGroupService } from "#src/task-groups/contract.js";
import type { WindowProjectDirectoryServices } from "#src/window-project-directory/contract.js";
import type { IProjectService } from "#src/project/contract.js";
import type { IManagedWorktreeService } from "#src/managed-worktree-tasks/contract.js";
import type { IGenUiService } from "./gen-ui/contract.js";
import { IOffPeakTaskService } from "./session/offPeakTask.js";
import type { IHighspeedCardService } from "./highspeed/highspeedCard.js";
import type { IPluginUiBridgeService } from "./plugin-ui-bridge/contract.js";
import type { IPluginUiSamplingService } from "./plugin-ui-bridge/samplingContract.js";
import type { IPluginUiAppToolsService } from "./plugin-ui-bridge/appToolsContract.js";
import type { IFileService } from "./file/file.js";
import type { IMediaPreviewService } from "./media-preview/mediaPreview.js";
import type { ICloudContentService } from "#src/cloud-content/cloudContent.js";
import type { IMarketingTouchService } from "#src/marketing-touch/marketingTouch.js";
import type { IGitService } from "./git/git.js";
import type { IGitCheckpointService } from "./git/gitCheckpoint.js";
import type { ISystemService } from "./system/system.js";
import type { ITerminalService } from "./terminal/terminal.js";
import type { ISettingService } from "./setting/setting.js";
import type { ICredentialService } from "./credential/credential.js";
import type { IBroadcastService } from "./broadcast/broadcast.js";
import type { IPixCodeTaskService } from "./session/pixcodeTaskService.js";
import type { IPixCodeAgentService } from "./pixcode-agent/pixcodeAgent.js";
import type { IPixCodeSessionService } from "./pixcode-session/pixcodeSession.js";
import type { ICuaPermissionService } from "./cua-permission-broker/cuaPermissionService.js";
import type { IBotsService } from "./bots/bots.js";
import type { IFileWatcherService } from "./fileWatcher/fileWatcher.js";
import type { IOAuthService } from "./oauth/oauth.js";
import type {
  IModelSelectionService,
  IProviderSettingsService,
} from "./model-provider/providerFacadeServices.js";
import type { IUsageStatsService } from "./usage-stats/usageStats.js";
import type { ICodingPlanSubscriptionService } from "./coding-plan-subscription/codingPlanSubscription.js";
import type { IClientConfigService } from "./client-config/clientConfig.js";
import type { IClientScenesService } from "./client-scenes/clientScenes.js";
import type { ISkillsService } from "./skills/skills.js";
import type { ISkillSyncService } from "./skill-sync/skillSync.js";
import type { IDeviceSyncStateService, IUserConfigSyncService } from "./data-sync/index.js";
import type { IProviderProvisioningStatusService } from "./provider-provisioning-status/index.js";
import type {
  IExtensionGrantsService,
  IExtensionsService,
  IExtensionViewsService,
} from "./extensions/index.js";
import type { IVoiceInputService } from "./voice-input/index.js";
import type { IMcpSyncService } from "./mcp-sync/mcpSync.js";
import type { IPluginSyncService } from "./plugin-sync/pluginSync.js";
import type { IPluginsService } from "./plugins/plugins.js";
import type { IPluginManagementService } from "./plugins/pluginManagement.js";
import type { ISubagentsService } from "./subagents/subagents.js";
import type { ICommandsService } from "./commands/commands.js";
import type { IHooksService } from "./hooks/hooks.js";
import type { IMemoryService } from "./memory/memory.js";
import type { IOutputStyleService } from "./output-style/outputStyle.js";
import type { ISettingsSyncService } from "./settings-sync/settingsSync.js";
import type { IFeedbackService } from "./feedback/feedback.js";
import type { IPromptAttachmentTransferService } from "./prompt-attachment-transfer/promptAttachmentTransfer.js";
import type { IWindowControllerService } from "./window-controller/windowController.js";
import type { ISourceServerWorkspaceService } from "./source-server-workspace/sourceServerWorkspace.js";
import type { ISourceServerManagementService } from "./source-server-management/sourceServerManagement.js";
import type { IOnboardingRecordService } from "./onboarding/onboardingRecord.js";
import type { IConversationShareService } from "./conversation-share/conversationShare.js";

/** Unified service interface for UI layer consumption */
export interface IServiceAccessor {
  readonly taskGroupService?: ITaskGroupService;
  readonly projectService?: IProjectService;
  /** Managed worktree management; only provided by local desktop Host, default for mobile and old Host. */
  readonly managedWorktreeService?: IManagedWorktreeService;
  readonly remoteProjectService?: IRemoteProjectService;
  readonly windowProjectDirectory?: WindowProjectDirectoryServices;
  readonly fileService: IFileService;
  readonly mediaPreviewService?: IMediaPreviewService;
  readonly cloudContentService?: ICloudContentService;
  readonly marketingTouchService?: IMarketingTouchService;
  readonly gitService: IGitService;
  readonly gitCheckpointService: IGitCheckpointService;
  readonly systemService: ISystemService;
  readonly terminalService: ITerminalService;
  readonly settingService: ISettingService;
  /** Onboarding completion record (local persistence); old test double / unsupported host may not be provided. */
  readonly onboardingRecordService?: IOnboardingRecordService;
  readonly credentialService: ICredentialService;
  readonly broadcastService: IBroadcastService;
  readonly pixcodeTaskService: IPixCodeTaskService;
  /** Window Host aggregation surface; old server wire or test double may not be provided for the time being. */
  readonly windowControllerService?: IWindowControllerService;
  readonly pixcodeAgentService: IPixCodeAgentService;
  readonly pixcodeSessionService: IPixCodeSessionService;
  // CUA is an opt-in internal testing feature: it is provided by the local macOS host, but not by the remote host. Optional to avoid chaining Required.
  readonly cuaPermissionService?: ICuaPermissionService;
  readonly conversationShareService: IConversationShareService;
  readonly botsService: IBotsService;
  readonly fileWatcherService: IFileWatcherService;
  readonly oauthService: IOAuthService;
  /** Provider configuration and settings view of the current Environment. */
  readonly providerSettingsService: IProviderSettingsService;
  /** Currently the only model selection View published by Environment Registry. */
  readonly modelSelectionService: IModelSelectionService;
  /** Source Server side workspace identity resolution; local Host also registers one to keep the contract consistent. */
  readonly sourceServerWorkspaceService: ISourceServerWorkspaceService;
  /** Only base attachment registration for desktop window Host; remote/Web not provided. */
  readonly sourceServerManagementService?: ISourceServerManagementService;
  /** Desktop native Host registration only: Device sync status of the data sync page. */
  readonly deviceSyncStateService?: IDeviceSyncStateService;
  /** Desktop native Host registration only: Data sync page model provider's Provisioning lane status and retries. */
  readonly providerProvisioningStatusService?: IProviderProvisioningStatusService;
  /** Desktop native Host registration only: extension (docs/plugins/extension-host.md). Web/Mobile/Remote Not available. */
  readonly extensionsService?: IExtensionsService;
  /** Desktop native Host registration only: extensions view (same switch as extensionsService). Web/Mobile/Remote Not available. */
  readonly extensionViewsService?: IExtensionViewsService;
  /** Desktop native Host registration only: extension authorization (same switch as extensionsService, §17.7). Web/Mobile/Remote Not available. */
  readonly extensionGrantsService?: IExtensionGrantsService;
  /** Voice input; only exists in desktop base connection */
  readonly voiceInputService?: IVoiceInputService;
  readonly usageStatsService: IUsageStatsService;
  readonly codingPlanSubscriptionService: ICodingPlanSubscriptionService;
  readonly clientConfigService: IClientConfigService;
  readonly clientScenesService: IClientScenesService;
  /** Free time task management (independent service surface). */
  readonly offPeakTaskService: IOffPeakTaskService;
  readonly highspeedCardService: IHighspeedCardService;
  readonly skillsService: ISkillsService;
  readonly skillSyncService: ISkillSyncService;
  readonly mcpSyncService: IMcpSyncService;
  /** Plug-in UI bridge; web or old host may not be provided, and the UI will fall back to the ordinary MCP card accordingly. */
  readonly genUiService?: IGenUiService;
  readonly pluginUiBridgeService?: IPluginUiBridgeService;
  /** Page sampling; only desktop local tasks are open. */
  readonly pluginUiSamplingService?: IPluginUiSamplingService;
  /** App-Provided Tools; only exists for desktop local agent. */
  readonly pluginUiAppToolsService?: IPluginUiAppToolsService;
  readonly pluginSyncService: IPluginSyncService;
  /** Data synchronization: User configuration synchronization channel shared by sub-agent/command/hook (distinguished by category). */
  readonly userConfigSyncService: IUserConfigSyncService;
  readonly pluginsService: IPluginsService;
  /** Settings page plug-in management (UI no longer directly touches the plugins/* side of pixcodeAgentService) */
  readonly pluginManagementService: IPluginManagementService;
  readonly subagentsService: ISubagentsService;
  readonly commandsService: ICommandsService;
  readonly hooksService: IHooksService;
  readonly memoryService: IMemoryService;
  readonly outputStyleService: IOutputStyleService;
  readonly settingsSyncService: ISettingsSyncService;
  readonly feedbackService: IFeedbackService;
  readonly promptAttachmentTransferService: IPromptAttachmentTransferService;
}
