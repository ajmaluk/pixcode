// Convergence of platform capabilities: Thin service interface of "Plug-in Management" in the settings page.
//
// Background: pluginManagementStore / usePluginUninstall used to directly inject IPixCodeAgentService.
// The UI layer is therefore scattered with 13 plugins/* consumption points for the old protocol words. After converging into an independent thin service, the UI only relies on
// This interface; the host-side consumption points of plugins/* vocabulary are gathered into pluginManagementService (plug-in
// The source of fact is in the pixcode-cli process, and the service implementation is still round-trip via the agent protocol - the closure ownership of the plugins vocabulary
// The protocol evolution of the plug-in capability itself is not within the scope of the session v4 vocabulary).
// Note that it is different from the existing IPluginsService (retired marketplace pluginStore channel):
// That set of interfaces is addressed by pluginName+marketplace and the method semantics are outdated and are not reused to avoid signature conflicts.
import type { Event } from "@pixcode/rpc";
import type {
  PixCodePluginOperationProgressNotification,
  PixCodePluginsConfigureResult,
  PixCodePluginsCancelOperationResult,
  PixCodePluginsDescribeResult,
  PixCodePluginsInstallResult,
  PixCodePluginsListResult,
  PixCodePluginsMarketplaceMutationResult,
  PixCodePluginsOverviewResult,
  PixCodePluginsReferenceCatalogResult,
  PixCodePluginsRestoreBuiltinResult,
  PixCodePluginsSetEnabledResult,
  PixCodePluginsWorkspaceTrustResult,
  PixCodePluginsUninstallResult,
  PixCodePluginsValidateResult,
} from "@pixcode/shared";
import { ServiceChannels } from "@pixcode/shared";
import { createServiceDescriptor } from "../descriptors.js";
import type {
  PixCodeAgentAddPluginMarketplaceParams,
  PixCodeAgentConfigurePluginParams,
  PixCodeAgentCancelPluginOperationParams,
  PixCodeAgentDescribePluginParams,
  PixCodeAgentInstallPluginParams,
  PixCodeAgentPluginReferenceCatalogParams,
  PixCodeAgentResolveSuggestedPluginReferenceParams,
  PixCodeAgentResetPluginConfigParams,
  PixCodeAgentPluginViewParams,
  PixCodeAgentRemovePluginMarketplaceParams,
  PixCodeAgentRestoreBuiltinPluginParams,
  PixCodeAgentSetPluginEnabledParams,
  PixCodeAgentSetWorkspacePluginTrustParams,
  PixCodeAgentUninstallPluginParams,
  PixCodeAgentUpdatePluginMarketplaceParams,
  PixCodeAgentUpdatePluginParams,
  PixCodeAgentValidatePluginParams,
} from "../pixcode-agent/pixcodeAgentPluginParams.js";

export interface IPluginManagementService {
  listPlugins(params: PixCodeAgentPluginViewParams): Promise<PixCodePluginsListResult>;
  /**
   * The Plugin dialog references the catalog:
   * With sessionId → session-owned frozen catalog; without → workspace current catalog.
   * Implement routing to the workspace-level agent client without using plug-ins to manage independent processes.
   */
  getPluginReferenceCatalog(
    params: PixCodeAgentPluginReferenceCatalogParams,
  ): Promise<PixCodePluginsReferenceCatalogResult>;
  resolveSuggestedPluginReference(
    params: PixCodeAgentResolveSuggestedPluginReferenceParams,
  ): Promise<import("@pixcode/shared").PixCodePluginsResolveSuggestedReferenceResult>;
  onDynamicPluginOperationProgress(
    operationId: string,
  ): Event<PixCodePluginOperationProgressNotification>;
  getPluginsOverview(params: PixCodeAgentPluginViewParams): Promise<PixCodePluginsOverviewResult>;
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
  /** Trust project directory plug-in: Only write the user domain record of the target Host, and it will take effect for subsequent newly created sessions. */
  setWorkspacePluginTrust(
    params: PixCodeAgentSetWorkspacePluginTrustParams,
  ): Promise<PixCodePluginsWorkspaceTrustResult>;
}

export const IPluginManagementService = createServiceDescriptor<IPluginManagementService>(
  ServiceChannels.PluginManagement,
);

/** The entry only attaches the observation context; the RPC method is dynamically provided by Proxy and cannot be copied through object expansion. */
export function withPluginTelemetry(
  service: IPluginManagementService,
  telemetry: NonNullable<PixCodeAgentInstallPluginParams["telemetry"]>,
): IPluginManagementService {
  const mutations = new Set<PropertyKey>([
    "addPluginMarketplace",
    "removePluginMarketplace",
    "updatePluginMarketplace",
    "installPlugin",
    "uninstallPlugin",
    "updatePlugin",
    "restoreBuiltinPlugin",
    "configurePlugin",
    "resetPluginConfig",
    "setPluginEnabled",
  ]);
  return new Proxy(service, {
    get(target, property) {
      const method = Reflect.get(target, property, target);
      if (typeof method !== "function") return method;
      if (!mutations.has(property)) return method.bind(target);
      return (params: PixCodeAgentInstallPluginParams) =>
        method.call(target, { ...params, telemetry });
    },
  });
}
