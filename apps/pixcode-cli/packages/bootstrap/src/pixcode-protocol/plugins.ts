import {
  pixcodePluginsConfigureParamsSchema,
  pixcodePluginsResetConfigParamsSchema,
  pixcodePluginsInstallParamsSchema,
  pixcodePluginsMarketplaceAddParamsSchema,
  pixcodePluginsMarketplaceRemoveParamsSchema,
  pixcodePluginsMarketplaceUpdateParamsSchema,
  pixcodePluginsOverviewParamsSchema,
  pixcodePluginsListParamsSchema,
  pixcodePluginsSetEnabledParamsSchema,
  pixcodePluginsWorkspaceTrustParamsSchema,
  pixcodePluginsUninstallParamsSchema,
  pixcodePluginsUpdateParamsSchema,
  pixcodePluginsValidateParamsSchema,
  pixcodePluginsDescribeParamsSchema,
  pixcodePluginsRestoreBuiltinParamsSchema,
  type PixCodeAvailablePluginSummary,
  type PixCodeInstalledPluginSummary,
  type PixCodePluginComponentGroup,
  type PixCodePluginDiagnostic,
  type PixCodePluginInfo,
  type PixCodePluginExtensionSummary,
  type PixCodePluginMarketplaceSummary,
  type PixCodePluginStoreListing,
  type PixCodePluginsConfigureResult,
  type PixCodePluginsDescribeResult,
  type PixCodePluginsInstallResult,
  type PixCodePluginsListResult,
  type PixCodePluginsMarketplaceMutationResult,
  type PixCodePluginsOverviewResult,
  type PixCodePluginsRestoreBuiltinResult,
  type PixCodePluginsSetEnabledResult,
  type PixCodePluginsUninstallResult,
  type PixCodePluginsValidateResult,
  type PixCodePluginsWorkspaceTrustResult,
  isUserFacingPlugin,
} from "@pixcode/shared";
import type { PluginDiagnostic, PluginMetadata } from "@pixcode/contracts";
import {
  addPixCodePluginMarketplace,
  configurePixCodePlugin,
  describePixCodePlugin,
  enrichCachedClaudeMarketplaceIconsForOverview,
  getPixCodePluginsOverview,
  installPixCodeMarketplacePlugin,
  removePixCodePluginMarketplace,
  resolvePixCodePluginConfigWithSecrets,
  resolvePixCodePlugins,
  resetPixCodePluginConfig,
  restoreBuiltinPlugin as restoreBuiltinPluginCore,
  setPixCodePluginEnabled,
  uninstallPixCodeMarketplacePlugin,
  updatePixCodePluginMarketplace,
  validatePixCodePlugin,
} from "../plugins.js";
import { listInstalledPluginRecords } from "@pixcode/adapters/plugins";
import { setWorkspacePluginTrust } from "../workspace-plugin-trust/index.js";
import { withPluginStorageLock } from "../lib/plugin-storage-lock.js";
import { getCliStorageRoot, getPluginStorageRoot } from "../app/paths.js";
import {
  createConfig,
  createConfigWithPluginMigrations,
  resolvePath,
  type ConfigResult,
} from "@pixcode/adapters/config";
import { parseParams, type PixCodeProtocolAgentServerContext } from "./server-types.js";

// Project the CLI's PluginMetadata into a protocol-serializable PixCodePluginInfo (retaining only the fields required by the UI).
function toPluginInfo(plugin: PluginMetadata, configResult?: ConfigResult): PixCodePluginInfo {
  const configuredOptions = Object.fromEntries(
    Object.entries(plugin.configuredOptions ?? {}).filter(
      ([key]) => plugin.userConfig?.[key]?.sensitive !== true,
    ),
  );
  const enabledSource = configResult?.sources.plugins.enabled[plugin.id];
  const optionSources = configResult?.sources.plugins.options[plugin.id];
  const rootSource =
    plugin.source === "inline" && configResult
      ? resolveInlinePluginRootSource(plugin.rootPath, configResult)
      : undefined;
  return {
    id: plugin.id,
    name: plugin.name,
    ...(plugin.description !== undefined ? { description: plugin.description } : {}),
    ...(plugin.version !== undefined ? { version: plugin.version } : {}),
    enabled: plugin.enabled,
    source: plugin.source,
    marketplace: plugin.marketplace,
    // Author/homepage fallback field for manifest (store listing takes precedence).
    ...(plugin.author !== undefined ? { author: plugin.author } : {}),
    ...(plugin.authorUrl !== undefined ? { authorUrl: plugin.authorUrl } : {}),
    ...(plugin.homepage !== undefined ? { homepage: plugin.homepage } : {}),
    skillCount: plugin.skillCount,
    skillRootCount: plugin.skillRootCount,
    commandRootCount: plugin.commandRootCount,
    // The authoritative component list is issued with the list, and the name + description is enumerated by the loader (independent of the enabled state) for direct display in the detailed UI.
    components: plugin.components.map((group) => ({
      kind: group.kind,
      items: group.items.map((item) => ({
        name: item.name,
        ...(item.description ? { description: item.description } : {}),
      })),
    })),
    declaredMcpServerNames: plugin.declaredMcpServerNames,
    ...(plugin.uiSurfaces?.length
      ? {
          uiSurfaces: plugin.uiSurfaces.map((surface) => ({
            pluginId: plugin.id,
            pluginName: plugin.name,
            id: surface.id,
            title: surface.title,
            ...(surface.icon ? { icon: surface.icon } : {}),
            server: surface.server,
            resourceUri: surface.resourceUri,
            availability: surface.availability,
          })),
        }
      : {}),
    mcpServerNames: plugin.mcpServerNames,
    hookDetails: plugin.hookDetails,
    rootPath: plugin.rootPath,
    // The persistent data directory of the plug-in: App hands it to the extension as ctx.extension.dataPath (plugin-compat.md "Storage Layout").
    dataPath: plugin.dataPath,
    ...(plugin.userConfig ? { userConfig: plugin.userConfig } : {}),
    ...(Object.keys(configuredOptions).length > 0 ? { configuredOptions } : {}),
    ...(rootSource ? { rootSource } : {}),
    ...(enabledSource ? { enabledSource } : {}),
    ...(optionSources && Object.keys(optionSources).length > 0 ? { optionSources } : {}),
    ...(plugin.workspaceTrust ? { workspaceTrust: plugin.workspaceTrust } : {}),
  };
}

function resolveInlinePluginRootSource(
  pluginRootPath: string,
  configResult: ConfigResult,
): "user" | "workspace" | undefined {
  const resolvedPluginRoot = normalizePluginRootForComparison(pluginRootPath);
  // Workspace priority: When the same path appears in both tier configurations, the project statement is the ownership evidence of the higher priority.
  if (
    configResult.sources.plugins.dirs.workspace.some(
      (rootPath) => normalizePluginRootForComparison(rootPath) === resolvedPluginRoot,
    )
  ) {
    return "workspace";
  }
  if (
    configResult.sources.plugins.dirs.user.some(
      (rootPath) => normalizePluginRootForComparison(rootPath) === resolvedPluginRoot,
    )
  ) {
    return "user";
  }
  return undefined;
}

async function createPluginConfigView(
  context: PixCodeProtocolAgentServerContext,
  workspacePath: string,
  configScope: "user" | "workspace" | undefined,
): Promise<ConfigResult> {
  // User and Workspace of Settings are now two configuration views of the same Host Plugin.
  // If the User view continues to load the project config, Workspace override will be projected into the current value of User;
  // Not passing workingDirectory can retain the User/default layer, and it is still determined by the caller's workspacePath.
  // package storage and relative execution context.
  return createConfigWithPluginMigrations({
    env: context.deps?.env,
    ...(configScope === "user" ? {} : { workingDirectory: workspacePath }),
  });
}

function createMissingConfiguredPluginInfos(
  configResult: ConfigResult,
  discoveredPluginIds: ReadonlySet<string>,
): PixCodePluginInfo[] {
  const configuredPluginIds = new Set([
    ...Object.keys(configResult.config.plugins.enabledPlugins),
    ...Object.keys(configResult.config.plugins.options),
  ]);
  return [...configuredPluginIds].flatMap((pluginId) => {
    if (discoveredPluginIds.has(pluginId)) return [];
    const separatorIndex = pluginId.lastIndexOf("@");
    if (separatorIndex <= 0 || separatorIndex === pluginId.length - 1) {
      return [];
    }
    const enabledSource = configResult.sources.plugins.enabled[pluginId];
    const optionSources = configResult.sources.plugins.options[pluginId];
    return [
      {
        id: pluginId,
        name: pluginId.slice(0, separatorIndex),
        enabled: configResult.config.plugins.enabledPlugins[pluginId] ?? false,
        source: "missing",
        marketplace: pluginId.slice(separatorIndex + 1),
        skillCount: 0,
        skillRootCount: 0,
        commandRootCount: 0,
        components: [],
        declaredMcpServerNames: [],
        mcpServerNames: [],
        rootPath: "",
        packageStatus: "missing",
        ...(enabledSource ? { enabledSource } : {}),
        ...(optionSources && Object.keys(optionSources).length > 0 ? { optionSources } : {}),
      },
    ];
  });
}

export function normalizePluginRootForComparison(
  rootPath: string,
  platform: NodeJS.Platform = process.platform,
): string {
  const resolvedRoot = resolvePath(rootPath);
  // Windows paths are not case-sensitive, and configurations and loaders may return forward slashes and backslashes respectively.
  // If string comparison is performed directly, the same Workspace plugins.dirs root will be misjudged as unowned.
  return platform === "win32" ? resolvedRoot.replaceAll("\\", "/").toLowerCase() : resolvedRoot;
}

function toPluginDiagnostic(diagnostic: PluginDiagnostic): PixCodePluginDiagnostic {
  return {
    code: diagnostic.code,
    message: diagnostic.message,
    severity: diagnostic.severity,
    ...(diagnostic.pluginId !== undefined ? { pluginId: diagnostic.pluginId } : {}),
  };
}

export async function listPlugins(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
): Promise<PixCodePluginsListResult> {
  const params = parseParams(pixcodePluginsListParamsSchema, rawParams);
  context.deps?.pluginPreparation?.signal.throwIfAborted();
  // optionSources must contain sensitive keys that have been moved into private files (values ​​are still filtered), otherwise set the page's scope tag with
  // The "Clear" button will disappear after migration; so the projection uses the configuration view with private files overlaid.
  const configResult = await resolvePixCodePluginConfigWithSecrets({
    configResult: await createPluginConfigView(
      context,
      params.workspace.workspacePath,
      params.configScope,
    ),
    workingDirectory: params.workspace.workspacePath,
  });
  const outcome = await resolvePixCodePlugins({
    pluginPreparation: context.deps?.pluginPreparation,
    pluginDiscovery: context.deps?.pluginDiscovery,
    workspaceIdentity: params.workspace.workspaceIdentity,
    remoteSessionId: params.workspace.remoteSessionId,
    configResult,
    logger: context.logger,
    workingDirectory: params.workspace.workspacePath,
  });
  // Starting fallback only indicates that the capability is temporarily unavailable; management queries cannot project it as a disk shortage.
  context.deps?.pluginPreparation?.signal.throwIfAborted();
  const plugins = outcome.plugins.map((plugin) => toPluginInfo(plugin, configResult));
  return {
    plugins: [
      ...plugins,
      ...createMissingConfiguredPluginInfos(
        configResult,
        new Set(plugins.map((plugin) => plugin.id)),
      ),
    ].filter((plugin) => isUserFacingPlugin(plugin.id)),
    diagnostics: outcome.diagnostics.map(toPluginDiagnostic),
  };
}

export async function setPluginEnabled(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
  abortSignal?: AbortSignal,
): Promise<PixCodePluginsSetEnabledResult> {
  const params = parseParams(pixcodePluginsSetEnabledParamsSchema, rawParams);
  abortSignal?.throwIfAborted();
  const result = await setPixCodePluginEnabled({
    abortSignal,
    pluginPreparation: context.deps?.pluginPreparation,
    pluginDiscovery: context.deps?.pluginDiscovery,
    workspaceIdentity: params.workspace.workspaceIdentity,
    remoteSessionId: params.workspace.remoteSessionId,
    enabled: params.enabled,
    logger: context.logger,
    plugin: params.pluginId,
    scope: params.scope,
    workingDirectory: params.workspace.workspacePath,
  });
  // Enabling configuration writes is currently not rollable; if cancellation arrives during IO, only subsequent responses and UI writes are blocked.
  abortSignal?.throwIfAborted();
  return {
    plugin: {
      ...toPluginInfo(result.plugin),
      enabledSource: params.scope ?? "user",
    },
    enabled: result.enabled,
  };
}

/** Trust a project directory plug-in in the "Project" view of the settings page; only write user domain records, which will take effect for subsequent new sessions. */
export async function setPluginWorkspaceTrust(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
): Promise<PixCodePluginsWorkspaceTrustResult> {
  const params = parseParams(pixcodePluginsWorkspaceTrustParamsSchema, rawParams);
  const result = await setWorkspacePluginTrust({
    workingDirectory: params.workspace.workspacePath,
    workspaceIdentity: params.workspace.workspaceIdentity,
    env: context.deps?.env,
    pluginRoot: params.pluginRoot,
    declarationDigest: params.declarationDigest,
    trusted: params.trusted,
  });
  context.logger?.info("Workspace plugin trust decided", {
    pluginRoot: params.pluginRoot,
    trusted: params.trusted,
    accepted: result.accepted,
    ...(result.reasonCode ? { reasonCode: result.reasonCode } : {}),
  });
  return result;
}

export async function getPluginsOverview(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
): Promise<PixCodePluginsOverviewResult> {
  const params = parseParams(pixcodePluginsOverviewParamsSchema, rawParams);
  context.deps?.pluginPreparation?.signal.throwIfAborted();
  enrichCachedClaudeMarketplaceIconsForOverview({
    logger: context.logger,
    workingDirectory: params.workspace.workspacePath,
  });
  const overview = await getPixCodePluginsOverview({
    pluginPreparation: context.deps?.pluginPreparation,
    pluginDiscovery: context.deps?.pluginDiscovery,
    workspaceIdentity: params.workspace.workspaceIdentity,
    remoteSessionId: params.workspace.remoteSessionId,
    configResult: await createPluginConfigView(
      context,
      params.workspace.workspacePath,
      params.configScope,
    ),
    logger: context.logger,
    workingDirectory: params.workspace.workspacePath,
  });
  // When the budget expires during the query, the existing failure channel is also used to avoid overwriting the installed status with empty discovery results.
  context.deps?.pluginPreparation?.signal.throwIfAborted();
  // Extended snippets are only put into listing when requested: both listing and results are strict, and services older than the CLI will resolve to new keys.
  // The entire store cannot be opened (docs/plugins/plugin-publishing.md §4.3). The services that can be requested in this way have read the capability bit first.
  const withSummary = params.includeExtensionSummary === true;
  return {
    marketplaces: overview.marketplaces.map(toMarketplaceSummary),
    availablePlugins: overview.availablePlugins
      .filter((plugin) => isUserFacingPlugin(plugin.id))
      .map((plugin) => toAvailablePluginSummary(withExtensionSummary(plugin, withSummary))),
    installedPlugins: overview.installedPlugins
      .filter((plugin) => isUserFacingPlugin(plugin.id))
      .map((plugin) => toInstalledPluginSummary(withExtensionSummary(plugin, withSummary))),
    restorableBuiltins: overview.restorableBuiltins
      .filter((plugin) => isUserFacingPlugin(plugin.id))
      .map(toAvailablePluginSummary),
    diagnostics: overview.diagnostics.map(toPluginDiagnostic),
    capability: { supported: true },
  };
}

export async function addPluginMarketplace(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
  abortSignal?: AbortSignal,
): Promise<PixCodePluginsMarketplaceMutationResult> {
  const params = parseParams(pixcodePluginsMarketplaceAddParamsSchema, rawParams);
  const marketplace = await addPixCodePluginMarketplace({
    abortSignal,
    dryRun: params.dryRun,
    logger: context.logger,
    source: params.source,
    workingDirectory: params.workspace.workspacePath,
  });
  return { marketplace: toMarketplaceSummary(marketplace), diagnostics: [] };
}

export async function removePluginMarketplace(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
): Promise<PixCodePluginsMarketplaceMutationResult> {
  const params = parseParams(pixcodePluginsMarketplaceRemoveParamsSchema, rawParams);
  await removePixCodePluginMarketplace({
    logger: context.logger,
    marketplace: params.marketplace,
    workingDirectory: params.workspace.workspacePath,
  });
  return { diagnostics: [] };
}

export async function updatePluginMarketplace(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
  abortSignal?: AbortSignal,
): Promise<PixCodePluginsMarketplaceMutationResult> {
  const params = parseParams(pixcodePluginsMarketplaceUpdateParamsSchema, rawParams);
  const result = await updatePixCodePluginMarketplace({
    abortSignal,
    logger: context.logger,
    marketplace: params.marketplace,
    workingDirectory: params.workspace.workspacePath,
  });
  return {
    marketplaces: result.marketplaces.map(toMarketplaceSummary),
    diagnostics: result.diagnostics.map(toPluginDiagnostic),
  };
}

export async function installPlugin(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
  abortSignal?: AbortSignal,
): Promise<PixCodePluginsInstallResult> {
  const params = parseParams(pixcodePluginsInstallParamsSchema, rawParams);
  const result = await installPixCodeMarketplacePlugin({
    pluginPreparation: context.deps?.pluginPreparation,
    pluginDiscovery: context.deps?.pluginDiscovery,
    workspaceIdentity: params.workspace.workspaceIdentity,
    remoteSessionId: params.workspace.remoteSessionId,
    abortSignal,
    dryRun: params.dryRun,
    logger: context.logger,
    marketplace: params.marketplace,
    pluginName: params.pluginName,
    scope: params.scope,
    workingDirectory: params.workspace.workspacePath,
  });
  return {
    dependencyClosure: result.dependencyClosure,
    installedPlugins: result.installedPlugins.map(toInstalledPluginSummary),
    diagnostics: result.diagnostics.map(toPluginDiagnostic),
  };
}

export async function uninstallPlugin(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
): Promise<PixCodePluginsUninstallResult> {
  const params = parseParams(pixcodePluginsUninstallParamsSchema, rawParams);
  const removed = await uninstallPixCodeMarketplacePlugin({
    pluginPreparation: context.deps?.pluginPreparation,
    pluginDiscovery: context.deps?.pluginDiscovery,
    workspaceIdentity: params.workspace.workspaceIdentity,
    remoteSessionId: params.workspace.remoteSessionId,
    logger: context.logger,
    marketplace: params.marketplace,
    pluginId: params.pluginId,
    pluginName: params.pluginName,
    removeCache: params.removeCache,
    workingDirectory: params.workspace.workspacePath,
  });
  return {
    ...(removed ? { removedPlugin: toInstalledPluginSummary(removed) } : {}),
    diagnostics: [],
  };
}

export async function updatePlugin(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
): Promise<PixCodePluginsInstallResult> {
  const params = parseParams(pixcodePluginsUpdateParamsSchema, rawParams);
  const pluginStorageRoot = resolvePluginStorageRoot(params.workspace.workspacePath);
  // Select the record to be updated within the same write lock to avoid reinstalling plug-ins that were uninstalled while waiting for the lock.
  return withPluginStorageLock(pluginStorageRoot, async (lock) => {
    const installed = listInstalledPluginRecords(pluginStorageRoot).filter((record) => {
      if (params.pluginId) return record.id === params.pluginId;
      if (params.marketplace) return record.marketplace === params.marketplace;
      return true;
    });
    const installedPlugins: PixCodeInstalledPluginSummary[] = [];
    const dependencyClosure: string[] = [];
    // Aggregate the diagnosis generated by reinstallation of each record: installPixCodeMarketplacePlugin does not throw an error when it fails, but returns
    // PluginDiagnostic in CLI form (see toMarketplaceInstallDiagnostic in its error branch),
    // Here, each item is projected into PixCodePluginDiagnostic via protocol side toPluginDiagnostic and returned.
    // Make failed reinstalls explicit, rather than silently "successful".
    const diagnostics: PixCodePluginDiagnostic[] = [];
    for (const record of installed) {
      const result = await installPixCodeMarketplacePlugin({
        pluginStorageRoot: lock.root,
        pluginStorageLock: lock,
        pluginPreparation: context.deps?.pluginPreparation,
        pluginDiscovery: context.deps?.pluginDiscovery,
        workspaceIdentity: params.workspace.workspaceIdentity,
        remoteSessionId: params.workspace.remoteSessionId,
        logger: context.logger,
        marketplace: record.marketplace,
        pluginName: record.name,
        scope: record.scope,
        workingDirectory: params.workspace.workspacePath,
      });
      installedPlugins.push(...result.installedPlugins.map(toInstalledPluginSummary));
      dependencyClosure.push(...result.dependencyClosure);
      diagnostics.push(...result.diagnostics.map(toPluginDiagnostic));
    }
    return { dependencyClosure, installedPlugins, diagnostics };
  });
}

// Restore a suppressed ("uninstalled") builtin: clear the suppressedBuiltins flag and reseed immediately.
// The function with the same name on the bootstrap side is aliased as restoreBuiltinPluginCore to avoid duplication of names with this protocol processor.
export async function restoreBuiltinPlugin(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
): Promise<PixCodePluginsRestoreBuiltinResult> {
  const params = parseParams(pixcodePluginsRestoreBuiltinParamsSchema, rawParams);
  await restoreBuiltinPluginCore({
    pluginPreparation: context.deps?.pluginPreparation,
    pluginDiscovery: context.deps?.pluginDiscovery,
    workspaceIdentity: params.workspace.workspaceIdentity,
    remoteSessionId: params.workspace.remoteSessionId,
    logger: context.logger,
    pluginId: params.pluginId,
    workingDirectory: params.workspace.workspacePath,
  });
  return { pluginId: params.pluginId, diagnostics: [] };
}

export async function configurePlugin(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
): Promise<PixCodePluginsConfigureResult> {
  const params = parseParams(pixcodePluginsConfigureParamsSchema, rawParams);
  await configurePixCodePlugin({
    pluginPreparation: context.deps?.pluginPreparation,
    pluginDiscovery: context.deps?.pluginDiscovery,
    workspaceIdentity: params.workspace.workspaceIdentity,
    remoteSessionId: params.workspace.remoteSessionId,
    clearOptionKeys: params.clearOptionKeys,
    dryRun: params.dryRun,
    logger: context.logger,
    options: params.options,
    pluginId: params.pluginId,
    scope: params.scope,
    workingDirectory: params.workspace.workspacePath,
  });
  return { pluginId: params.pluginId, diagnostics: [] };
}

export async function resetPluginConfig(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
): Promise<PixCodePluginsConfigureResult> {
  const params = parseParams(pixcodePluginsResetConfigParamsSchema, rawParams);
  await resetPixCodePluginConfig({
    logger: context.logger,
    pluginId: params.pluginId,
    scope: params.scope,
    workingDirectory: params.workspace.workspacePath,
  });
  return { pluginId: params.pluginId, diagnostics: [] };
}

export async function validatePlugin(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
): Promise<PixCodePluginsValidateResult> {
  const params = parseParams(pixcodePluginsValidateParamsSchema, rawParams);
  const diagnostics = await validatePixCodePlugin({
    logger: context.logger,
    marketplace: params.marketplace,
    pluginName: params.pluginName,
    source: params.source,
    workingDirectory: params.workspace.workspacePath,
  });
  return {
    ok: diagnostics.every((diagnostic) => diagnostic.severity !== "error"),
    diagnostics: diagnostics.map(toPluginDiagnostic),
    compatibility: {
      runnable: ["skills", "commands", "hooks", "mcpServers", "userConfig"],
      diagnosticOnly: ["agents", "lspServers", "outputStyles", "channels", "settings"],
      unsupported: ["mcpb", "dxt", "npm", "hostPattern", "pathPattern"],
    },
  };
}

export async function describePlugin(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
): Promise<PixCodePluginsDescribeResult> {
  const params = parseParams(pixcodePluginsDescribeParamsSchema, rawParams);
  // The installed directory, cached manifest, and temporary source resolution do not hold locks; only the lazy-loaded manifest is written into the lock.
  const result = await describePixCodePlugin({
    logger: context.logger,
    marketplace: params.marketplace,
    pluginName: params.pluginName,
    workingDirectory: params.workspace.workspacePath,
  });
  const components: PixCodePluginComponentGroup[] = result.components.map((group) => ({
    kind: group.kind,
    items: group.items.map((item) => ({
      name: item.name,
      ...(item.description ? { description: item.description } : {}),
    })),
  }));
  const diagnostics = result.diagnostics.map(toPluginDiagnostic);
  return {
    components,
    ...(diagnostics.length > 0 ? { diagnostics } : {}),
    ...(result.metadata ? { metadata: result.metadata } : {}),
  };
}

function toMarketplaceSummary(input: {
  id: string;
  name: string;
  source: Record<string, unknown>;
  description?: string;
  lastUpdated?: string;
  pluginCount: number;
  isOfficial?: boolean;
  featured?: string[];
  refreshFailure?: PixCodePluginMarketplaceSummary["refreshFailure"];
}): PixCodePluginMarketplaceSummary {
  return {
    id: input.id,
    name: input.name,
    source: input.source,
    ...(input.description ? { description: input.description } : {}),
    ...(input.lastUpdated ? { lastUpdated: input.lastUpdated } : {}),
    pluginCount: input.pluginCount,
    ...(input.isOfficial !== undefined ? { isOfficial: input.isOfficial } : {}),
    ...(input.featured ? { featured: input.featured } : {}),
    ...(input.refreshFailure ? { refreshFailure: input.refreshFailure } : {}),
  };
}

/** Merge the extended summary within the CLI into listing upon request; return it as is if not requested (summary is not included). */
function withExtensionSummary<
  T extends { listing?: PixCodePluginStoreListing; extensionSummary?: PixCodePluginExtensionSummary },
>(plugin: T, include: boolean): T {
  if (!include || !plugin.extensionSummary) return plugin;
  return { ...plugin, listing: { ...plugin.listing, extensionSummary: plugin.extensionSummary } };
}

function toAvailablePluginSummary(input: {
  id: string;
  name: string;
  marketplace: string;
  description?: string;
  version?: string;
  installed: boolean;
  componentTypes?: string[];
  listing?: PixCodeAvailablePluginSummary["listing"];
}): PixCodeAvailablePluginSummary {
  return {
    id: input.id,
    name: input.name,
    marketplace: input.marketplace,
    ...(input.description ? { description: input.description } : {}),
    ...(input.version ? { version: input.version } : {}),
    installed: input.installed,
    ...(input.componentTypes ? { componentTypes: input.componentTypes } : {}),
    ...(input.listing ? { listing: input.listing } : {}),
  };
}

function toInstalledPluginSummary(input: {
  id: string;
  name: string;
  marketplace: string;
  description?: string;
  version?: string;
  enabled: boolean;
  scope: "user" | "workspace";
  installPath?: string;
  installedAt?: string;
  componentTypes?: string[];
  hookDetails?: PixCodeInstalledPluginSummary["hookDetails"];
  updateStatus?: "none" | "update-available" | "version-changed";
  latestVersion?: string;
  listing?: PixCodeInstalledPluginSummary["listing"];
}): PixCodeInstalledPluginSummary {
  return {
    id: input.id,
    name: input.name,
    marketplace: input.marketplace,
    ...(input.description ? { description: input.description } : {}),
    ...(input.version ? { version: input.version } : {}),
    enabled: input.enabled,
    scope: input.scope,
    ...(input.installPath ? { installPath: input.installPath } : {}),
    ...(input.installedAt ? { installedAt: input.installedAt } : {}),
    ...(input.componentTypes ? { componentTypes: input.componentTypes } : {}),
    ...(input.hookDetails ? { hookDetails: input.hookDetails } : {}),
    ...(input.updateStatus ? { updateStatus: input.updateStatus } : {}),
    ...(input.latestVersion ? { latestVersion: input.latestVersion } : {}),
    ...(input.listing ? { listing: input.listing } : {}),
  };
}

function resolvePluginStorageRoot(workingDirectory: string): string {
  const config = createConfig({ workingDirectory });
  const storageRoot = resolvePath(config.config.storage.dir);
  return getPluginStorageRoot(getCliStorageRoot(storageRoot));
}
