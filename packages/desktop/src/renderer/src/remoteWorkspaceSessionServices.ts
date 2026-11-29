import type { IHighspeedCardService, IServiceAccessor } from "@pixcode/services";
import type { RemoteTarget } from "@pixcode/shared";

/**
 * High-speed cards and idle tasks only take effect locally (2026-10-21 product decision), and remote workspaces must not be routed to the remote end.
 *
 * Reason for the bug: Starting from 3.16, the remote workspace with identified Source uses the remote service, but the remote contract does not
 * highspeed-card / off-peak-task channel. Before sending, await prepareTurn must wait until the Host ChannelServer is full.
 * The unknown channel will wait for 1000ms before continuing; idle notification polling will also timeout every 30s.
 * Repair: High-speed card injection does not implement draw, and the normal model is used immediately after sending; idle time tasks only belong to local projects, and local services are always used.
 */
const remoteUnsupportedHighspeedCardService: IHighspeedCardService = {
  prepareTurn: async () => ({ kind: "fallback", reason: "unavailable", nextDrawAt: null }),
  getSnapshot: async () => ({ card: null, nextDrawAt: null, drawing: false }),
  invalidateCard: async () => false,
  // The remote does not support high-speed cards, but the shared SessionPane will still be queried for ownership; the missing implementation will throw an error synchronously when mounting.
  getCurrentOwnerKey: async () => null,
  healthy: async () => {
    throw new Error("highspeed.remote-unsupported");
  },
};

function withLocalOnlyAccountServices(
  baseServices: IServiceAccessor,
  services: IServiceAccessor,
): IServiceAccessor {
  return {
    ...services,
    highspeedCardService: remoteUnsupportedHighspeedCardService,
    offPeakTaskService: baseServices.offPeakTaskService,
  };
}

export function buildRemoteWorkspaceSessionServices(
  baseServices: IServiceAccessor,
  remoteServices: IServiceAccessor,
): IServiceAccessor {
  return withLocalOnlyAccountServices(baseServices, {
    ...baseServices,
    fileService: remoteServices.fileService,
    // Root cause: Omitting this coverage will use the local output root directory to verify the remote HTML, and legal files will also be judged to be out of bounds.
    // The file is read from the execution end; the status and sandbox of useGenUi are still desktop base services.
    genUiService: remoteServices.genUiService,
    mediaPreviewService: remoteServices.mediaPreviewService,
    gitService: remoteServices.gitService,
    gitCheckpointService: remoteServices.gitCheckpointService,
    systemService: remoteServices.systemService,
    terminalService: remoteServices.terminalService,
    // Remote attachments must be uploaded by the current workspace host and the path rewritten; using the local service will
    // The absolute path of the desktop computer is passed unchanged to the CLI in SSH/WSL/Docker, causing the attachment to be unreadable.
    promptAttachmentTransferService: remoteServices.promptAttachmentTransferService,
    // MCP/plugin status check goes to pixcodeAgentService's control plane app-server.
    // If the SSH remote end continues to use the local base service, the remote MCP configuration will be checked in the local app-server.
    // Its PATH / cwd are not remote environments, causing `spawn npx ENOENT` to still be displayed after synchronization.
    pixcodeAgentService: remoteServices.pixcodeAgentService,
    pixcodeTaskService: remoteServices.pixcodeTaskService,
    pixcodeSessionService: remoteServices.pixcodeSessionService,
    // Sharing uses local login/API, but Rows and files must be bound to the current remote connection scope.
    conversationShareService: remoteServices.conversationShareService,
    fileWatcherService: remoteServices.fileWatcherService,
    // Provider/Model facts belong to the target Environment; they cannot fall back to local because merge expands baseServices first.
    modelSelectionService: remoteServices.modelSelectionService,
    providerSettingsService: remoteServices.providerSettingsService,
    // The skills/plugins/commands directory of the SSH/Docker remote project is located on the remote file system.
    // Previously, the local base services were used here, and the remote workspacePath was scanned locally, resulting in project-level capabilities not being read.
    skillsService: remoteServices.skillsService,
    // remote skill synchronous import Must be written SSH host ~/.pixcode/skills.
    // If you continue to use base service,UI It will show that the synchronization is successful but it is actually written to the local machine. ~/.pixcode/skills.
    skillSyncService: remoteServices.skillSyncService,
    // remote MCP synchronous import Must be written SSH host ~/.pixcode/cli/config.json.
    // Here, we use remote service like skillSyncService to avoid writing the remote configuration back to the local user directory.
    mcpSyncService: remoteServices.mcpSyncService,
    // Remote plugin synchronization will be written to ~/.pixcode/plugins and plugins.dirs of the SSH host;
    // The remote service must be used like skill/MCP, and the local base service cannot be used.
    pluginSyncService: remoteServices.pluginSyncService,
    // The synchronous writing of sub-agents/commands/hooks to the remote user directory cannot also use the local base service.
    userConfigSyncService: remoteServices.userConfigSyncService,
    pluginsService: remoteServices.pluginsService,
    // The plug-in management of the settings page is the same as the pluginsService and must be sent to the remote end (the plug-in directory is in the remote file system).
    pluginManagementService: remoteServices.pluginManagementService,
    commandsService: remoteServices.commandsService,
    // The SSH/Docker workspace's hooks declaration, trust status, and pending items are all located on the remote file system.
    // hooksService must override the local service in baseServices, otherwise the local file system will be scanned using the remote path.
    // Unable to read remote pending Hook.
    // Both hooks reading and writing (loadHooks/saveHooks) and grantWorkspaceHookTrust authorization must go to the remote host.
    hooksService: remoteServices.hooksService,
  });
}

export function buildServerRemoteWorkspaceSessionServices(
  baseServices: IServiceAccessor,
  remoteServices: IServiceAccessor,
): IServiceAccessor {
  // Server remote connects to the fully running PixCode server; workspace/runtime/model-provider
  // The status is subject to the server. The local renderer only retains the window and UI shell status.
  return withLocalOnlyAccountServices(baseServices, remoteServices);
}

export function buildRemoteWorkspaceSessionServicesForRegistration(params: {
  baseServices: IServiceAccessor;
  remoteServices: IServiceAccessor;
  targetKind: RemoteTarget["kind"];
  sourceServerId?: string;
}): IServiceAccessor {
  // Bug root cause: Source Server can be reached through SSH/WSL/Docker transport, target.kind still describes
  // line rather than service authority. After Host injects sourceServerId, it must use the complete set of remote services; only the
  // Legacy attachments identified as Source are reserved for desktop-attached mixed services.
  return params.targetKind === "server" || params.sourceServerId?.trim()
    ? buildServerRemoteWorkspaceSessionServices(params.baseServices, params.remoteServices)
    : buildRemoteWorkspaceSessionServices(params.baseServices, params.remoteServices);
}
