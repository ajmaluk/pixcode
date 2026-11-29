import type { IServiceAccessor } from "@pixcode/services";

export const REMOTE_WORKSPACE_RPC_CONTRACT_VERSION = 1 as const;

export const REMOTE_WORKSPACE_RPC_CHANNELS = [
  "fileService",
  "genUiService",
  "gitService",
  "gitCheckpointService",
  "systemService",
  "terminalService",
  "settingService",
  "onboardingRecordService",
  "credentialService",
  "broadcastService",
  "pixcodeTaskService",
  "pixcodeAgentService",
  "pixcodeSessionService",
  "conversationShareService",
  "botsService",
  "fileWatcherService",
  "oauthService",
  "providerSettingsService",
  "modelSelectionService",
  "mediaPreviewService",
  "sourceServerWorkspaceService",
  "usageStatsService",
  "codingPlanSubscriptionService",
  "clientScenesService",
  "skillsService",
  "skillSyncService",
  "mcpSyncService",
  "pluginSyncService",
  "userConfigSyncService",
  "pluginsService",
  "pluginManagementService",
  "subagentsService",
  "commandsService",
  "hooksService",
  "memoryService",
  "outputStyleService",
  "settingsSyncService",
  "promptAttachmentTransferService",
] as const satisfies readonly (keyof IServiceAccessor)[];

/**
 * The channels in the contract are always closed according to "remote must provide": optional mediaPreviewService on IServiceAccessor
 * It is also necessary after verification by assertRemoteWorkspaceRpcContract, and the optionality is removed synchronously on the type.
 */
export type RemoteWorkspaceRpcContract = {
  readonly [K in (typeof REMOTE_WORKSPACE_RPC_CHANNELS)[number]]: NonNullable<IServiceAccessor[K]>;
};

export function assertRemoteWorkspaceRpcContract(
  value: Partial<IServiceAccessor>,
): asserts value is Partial<IServiceAccessor> & RemoteWorkspaceRpcContract {
  const missing = REMOTE_WORKSPACE_RPC_CHANNELS.filter((channel) => {
    const service = value[channel];
    return (typeof service !== "object" || service === null) && typeof service !== "function";
  });
  if (missing.length > 0) {
    throw new Error(
      `Remote workspace RPC v${REMOTE_WORKSPACE_RPC_CONTRACT_VERSION} channel incomplete: ${missing.join(", ")}`,
    );
  }
}
