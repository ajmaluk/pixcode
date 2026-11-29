import { ProxyChannel, type IDisposable, type IChannelServer } from "@pixcode/rpc";
import {
  ServiceCollection,
  type ITerminalService,
  IProjectService,
  IRemoteProjectService,
  IBroadcastService,
  IWindowProjectService,
  IWindowRemoteProjectService,
  IWindowProjectChangesService,
  IMcpSyncService,
  IFeedbackService,
  IGenUiService,
  IHighspeedCardService,
  createWindowProjectChangesService,
  type ServiceExposurePolicy,
  type PixCodeAgentV4ClientMode,
} from "@pixcode/services";
import { ServiceChannels } from "@pixcode/shared";

const WEB_REMOTE_REPLAYABLE_ALLOWED_CHANNELS = new Set<string>([
  ServiceChannels.File,
  ServiceChannels.MediaPreview,
  ServiceChannels.System,
  // The mobile terminal was previously whitelisted and blocked from service calls and timed out; the paired attachment reused the original terminal service.
  ServiceChannels.Terminal,
  ServiceChannels.Git,
  ServiceChannels.GitCheckpoint,
  ServiceChannels.Setting,
  // The boot record and settings belong to the same owner of the attachment; when the release is missed, the phone call times out, and the settings are rolled back to determine whether the boot is accidentally triggered.
  ServiceChannels.OnboardingRecord,
  ServiceChannels.Credential,
  ServiceChannels.CuaPermission,
  ServiceChannels.CuaPipSession,
  ServiceChannels.Broadcast,
  ServiceChannels.PixCodeTask,
  ServiceChannels.WindowController,
  ServiceChannels.PixCodeAgent,
  ServiceChannels.PixCodeSession,
  ServiceChannels.Project,
  ServiceChannels.TaskGroups,
  ServiceChannels.RemoteProjects,
  ServiceChannels.WindowProject,
  ServiceChannels.WindowRemoteProjects,
  ServiceChannels.WindowProjectChanges,
  // ConversationShare is wrapped by scopeConversationShareServiceForAttachment by clientMode: mobile only retain
  // getCapabilities/getPreview are read-only and transparent, publish/import/continuation are all feature_disabled.
  ServiceChannels.ConversationShare,
  ServiceChannels.FileWatcher,
  ServiceChannels.OAuth,
  ServiceChannels.ProviderSettings,
  ServiceChannels.ModelSelection,
  // ProviderProvisioningTarget carries cross-Environment credentials for writing, and only allows calls from trusted Desktop Hosts, never entering the mobile allowlist.
  ServiceChannels.SourceServerWorkspace,
  ServiceChannels.UsageStats,
  ServiceChannels.CodingPlanSubscription,
  ServiceChannels.ClientScenes,
  // The mobile phone was previously blocked by the whitelist, and the plug-in recommendations and draft model migration rules could not read the public configuration.
  // The service only returns the cropped public fields, the JWT is left on the desktop for Host injection, and the mobile phone does not touch the credentials.
  ServiceChannels.ClientConfig,
  ServiceChannels.Skills,
  // There is no synchronized UI on the mobile phone, and hiding it at the UI layer is not enough to prevent writing: the import method can still be called at the RPC layer.
  // Therefore, SkillSync, PluginSync and subsequent newly added synchronization channels will not be included in the mobile phone allowlist.
  // McpSync exception: There are configuration methods used by the mobile phone MCP settings page mixed in the channel. Release according to the method, see scopeMcpSyncServiceForMobile.
  ServiceChannels.McpSync,
  ServiceChannels.Plugins,
  ServiceChannels.PluginManagement,
  ServiceChannels.Subagents,
  ServiceChannels.Commands,
  ServiceChannels.Hooks,
  ServiceChannels.Memory,
  ServiceChannels.OutputStyle,
  ServiceChannels.SettingsSync,
  ServiceChannels.Bots,
  ServiceChannels.Feedback,
  ServiceChannels.PromptAttachmentTransfer,
  ServiceChannels.OffPeakTask,
]);

const WEB_REMOTE_REPLAYABLE_EXPOSURE_POLICY: ServiceExposurePolicy = {
  allowedChannels: WEB_REMOTE_REPLAYABLE_ALLOWED_CHANNELS,
};

export function resolveWindowHostServiceExposurePolicy(
  clientMode: PixCodeAgentV4ClientMode,
): ServiceExposurePolicy | undefined {
  // Host only exposes explicitly allowed channels to mobile phones to prevent newly registered high-privilege services from being automatically opened.
  // Mobile must use an explicit allowlist so that unreviewed channels fail-closed by default; the desktop continues to maintain a full service surface.
  return clientMode === "web-remote-replayable" ? WEB_REMOTE_REPLAYABLE_EXPOSURE_POLICY : undefined;
}

// The configuration method used by the mobile phone MCP setting page (status list, remote workspace MCP directory reading and writing); the rest are synchronization methods.
const MOBILE_MCP_SYNC_ALLOWED_METHODS = new Set<string>([
  "loadMcpFromUserDirectory",
  "saveMcpToUserDirectory",
  "listWorkspaceMcpServerStatuses",
  // Trust is the setting command for the same target Host; the desktop-specific batch synchronization method is not released.
  "setWorkspaceMcpTrust",
] satisfies ReadonlyArray<keyof IMcpSyncService>);

function scopeMcpSyncServiceForMobile(service: IMcpSyncService): IMcpSyncService {
  const rejectMobileSync = async (): Promise<never> => {
    throw Object.assign(new Error("Remote sync is only available from Desktop"), {
      kind: "feature_disabled" as const,
    });
  };
  // Use allowlist instead of listing synchronization methods one by one: McpSync methods added in the future will be rejected by default on the phone.
  return new Proxy({} as IMcpSyncService, {
    get: (_target, key) => {
      // Non-string keys, thenable probes, and on* event keys are not disguised as methods to avoid being treated as promises or event subscriptions.
      if (typeof key !== "string" || key === "then" || /^on[A-Z]/.test(key)) return undefined;
      if (!MOBILE_MCP_SYNC_ALLOWED_METHODS.has(key)) return rejectMobileSync;
      const method = service[key as keyof IMcpSyncService] as (...args: unknown[]) => unknown;
      return (...args: unknown[]) => method.apply(service, args);
    },
  });
}

function resolveAttachmentOverrides(
  services: ServiceCollection,
  clientMode: PixCodeAgentV4ClientMode,
  overrides: ReadonlyMap<string, unknown> | undefined,
): ReadonlyMap<string, unknown> | undefined {
  if (clientMode !== "web-remote-replayable") return overrides;
  const mcpSync =
    (overrides?.get(IMcpSyncService.channelName) as IMcpSyncService | undefined) ??
    services.getOptional(IMcpSyncService);
  if (!mcpSync) return overrides;
  const scoped = new Map(overrides);
  if (mcpSync) scoped.set(IMcpSyncService.channelName, scopeMcpSyncServiceForMobile(mcpSync));
  return scoped;
}

export function exposeWindowHostAttachmentServices(params: {
  server: IChannelServer;
  services: ServiceCollection;
  clientMode: PixCodeAgentV4ClientMode;
  overrides?: ReadonlyMap<string, unknown>;
  attachmentScope?: { kind: "local" | "remote" | "source-settings" };
  windowServices?: ServiceCollection;
  /** The mobile window directory and the project channel are also overlaid with real-time interaction to avoid the lack of "pending" in the remote scope list. */
  decorateWindowProjectService?: (service: IProjectService) => IProjectService;
}): void {
  if (params.clientMode === "web-remote-replayable" && params.attachmentScope?.kind === "remote") {
    if (!params.windowServices) throw new Error("window-project-directory.unavailable");
    // The original project belongs to Source, and replacement will destroy mentions and other calls in the workspace; the window directory uses a complete channel group instead.
    // Obtain all required services first, and do not publish partial channels if missing, nor modify the shared remote ServiceCollection.
    const directory = new ServiceCollection()
      .register(
        IWindowProjectService,
        (params.decorateWindowProjectService ?? ((service: IProjectService) => service))(
          params.windowServices.get(IProjectService),
        ),
      )
      .register(IWindowRemoteProjectService, params.windowServices.get(IRemoteProjectService))
      .register(
        IWindowProjectChangesService,
        createWindowProjectChangesService(params.windowServices.get(IBroadcastService)),
      );
    directory.exposeOnChannelServer(
      params.server,
      undefined,
      resolveWindowHostServiceExposurePolicy(params.clientMode),
    );
  }
  params.services.exposeOnChannelServer(
    params.server,
    resolveAttachmentOverrides(params.services, params.clientMode, params.overrides),
    {
      ...resolveWindowHostServiceExposurePolicy(params.clientMode),
      // Only the local desktop MessagePort has recovery permission; remote, mobile and unknown scopes are all denied by default.
      ...(params.clientMode === "desktop-continuous" && params.attachmentScope?.kind === "local"
        ? { credentialStoreRecovery: "local-desktop" as const }
        : {}),
    },
  );
  if (params.clientMode === "web-remote-replayable") {
    if (params.attachmentScope?.kind === "local") {
      const highspeed = params.services.getOptional(IHighspeedCardService);
      if (highspeed) {
        // Bug reason: The mobile phone does not release the Highspeed channel, and the independent gear adjustment entrance cannot be displayed after the card reading timeout.
        // Only publish existing methods to trusted local attachments; do not expand service coverage for remote or unknown scopes.
        // getCurrentOwnerKey only returns the anonymous ownership hash; without it, the shared SessionPane cannot get ownership.
        // healthy will never be queried due to the lack of ownerKey, and the acceleration statistics on the mobile phone will disappear.
        params.server.registerChannel(
          IHighspeedCardService.channelName,
          ProxyChannel.fromService({
            getSnapshot: highspeed.getSnapshot.bind(highspeed),
            prepareTurn: highspeed.prepareTurn.bind(highspeed),
            invalidateCard: highspeed.invalidateCard.bind(highspeed),
            getCurrentOwnerKey: highspeed.getCurrentOwnerKey.bind(highspeed),
            healthy: highspeed.healthy.bind(highspeed),
          } satisfies IHighspeedCardService),
        );
      }
    }
    const controllerServices =
      params.attachmentScope?.kind === "remote" ? params.windowServices! : params.services;
    if (params.attachmentScope?.kind === "remote") {
      // The Source collection does not have a feedback service; after the mobile phone is switched to the remote end, the control account, device and diagnostic logs must still be reused.
      params.server.registerChannel(
        IFeedbackService.channelName,
        ProxyChannel.fromService(controllerServices.get(IFeedbackService)),
      );
    }
    const genUi = controllerServices.getOptional(IGenUiService);
    if (genUi) {
      // Before sending, listState had a fixed wait timeout due to the entire channel being rejected. Only publishes the read-only context interface of the control side,
      // Does not expose sandbox, file reading or state writing to mobile phones along with full Gen UI services.
      params.server.registerChannel(
        IGenUiService.channelName,
        ProxyChannel.fromService({ listState: genUi.listState.bind(genUi) }),
      );
    }
  }
}

/** The mobile terminal belongs to the page owner and does not belong to the RPC attachment that can be updated with navigation. */
export function createWindowHostTerminalOwners(onCleanupError: (error: unknown) => void) {
  let current:
    | { id: string; scopes: Map<string, ReturnType<typeof createTerminalScope>> }
    | undefined;
  return {
    setOwner(id: string | null): void {
      if (current?.id === id) return;
      const previous = current;
      current = id === null ? undefined : { id, scopes: new Map() };
      // The old owner is revoked first and then asynchronously recycled; neither the old attachment nor the late create can revive it.
      for (const scope of previous?.scopes.values() ?? []) scope.dispose();
    },
    bind(ownerId: string, scopeKey: string, base: ITerminalService): ITerminalService {
      if (current?.id !== ownerId) throw new Error("Terminal owner has ended");
      let scope = current.scopes.get(scopeKey);
      if (!scope) {
        scope = createTerminalScope(base, onCleanupError);
        current.scopes.set(scopeKey, scope);
      }
      return scope.service;
    },
  };
}

/** When the old client does not have a page owner, it will be recycled by attachment to avoid continuing to generate unowned PTY. */
export function createTerminalScope(
  base: ITerminalService,
  onCleanupError: (error: unknown) => void,
) {
  let active = true;
  const terminals = new Map<string, IDisposable>();
  function assertActive(id?: string): void {
    if (!active || (id !== undefined && !terminals.has(id))) {
      throw new Error("Terminal owner has ended or does not own this terminal");
    }
  }
  const release = async (id: string) => {
    await base.dispose({ id });
    terminals.get(id)?.dispose();
    terminals.delete(id);
  };
  const service: ITerminalService = {
    async create(params) {
      assertActive();
      const result = await base.create(params);
      // create cross-RPC/load await; when the owner has ended, the real PTY returned must be recycled, and the response cannot be just lost.
      if (!active) {
        await base.dispose({ id: result.id });
        throw new Error("Terminal owner has ended");
      }
      const subscription = base.onDynamicExit(result.id)(() => {
        terminals.get(result.id)?.dispose();
        terminals.delete(result.id);
      });
      terminals.set(result.id, subscription);
      return result;
    },
    async write(params) {
      assertActive(params.id);
      await base.write(params);
    },
    async resize(params) {
      assertActive(params.id);
      await base.resize(params);
    },
    async dispose({ id }) {
      if (!active || !terminals.has(id)) return;
      await release(id);
    },
    async listTerminalIdsUnderPath(params) {
      assertActive();
      // The attachment can only see the terminals created by itself, and cannot query and enumerate the terminals of other owners on the Host.
      return (await base.listTerminalIdsUnderPath(params)).filter((id) => terminals.has(id));
    },
    onDynamicData(id) {
      assertActive(id);
      return base.onDynamicData(id);
    },
    onDynamicExit(id) {
      assertActive(id);
      return base.onDynamicExit(id);
    },
  };
  return {
    service,
    dispose(): void {
      if (!active) return;
      active = false;
      for (const [id, subscription] of terminals) {
        subscription.dispose();
        void release(id).catch(onCleanupError);
      }
    },
  };
}
