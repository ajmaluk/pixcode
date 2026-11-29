import {
  SuggestPluginInstallOutputSchema,
  type PluginActivationPort,
  type PluginActivationStatus,
  type PluginDiscoveryCandidate,
  type PluginDiscoveryPort,
  type SessionId,
} from "@pixcode/contracts";
import { boundPluginLocalizedText } from "@pixcode/shared/pixcode-protocol-v4";
import { buildPluginReferenceCatalog } from "@pixcode/core";
import {
  createConfig,
  createConfigWithPluginMigrations,
  resolvePath,
} from "@pixcode/adapters/config";
import {
  isDiscoverableOfficialPlugin,
  PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE_ID,
  type PixCodeWorkspaceRef,
} from "@pixcode/shared";
import {
  getPixCodePluginsOverview,
  resolvePixCodePlugins,
  installPixCodeMarketplacePlugin,
  setPixCodePluginEnabled,
  updatePixCodePluginMarketplace,
} from "../plugins.js";
import { getCliStorageRoot, getPluginStorageRoot } from "../app/paths.js";
import { type PluginStorageLock, withPluginStorageLock } from "../lib/plugin-storage-lock.js";
import { createPluginDiscoveryPort } from "../plugin-discovery/port.js";
import { officialPluginCatalogRefresh } from "../plugin-discovery/refresh.js";
import { requestPluginSessionReload } from "./session-residency.js";
import { confirmPluginInstall } from "./plugin-install-interaction.js";
import type {
  PixCodeProtocolAgentServerContext,
  PixCodeProtocolSessionRecord,
} from "./server-types.js";

const DESCRIPTION_LIMIT = 4_000;
const boundText = (value?: string) => value?.slice(0, DESCRIPTION_LIMIT);

/** Discovery, installation and session initialization use the same host identity and plug-in preparation cache. */
export function createProtocolPluginDiscoveryPort(
  server: PixCodeProtocolAgentServerContext,
  workspace: PixCodeWorkspaceRef,
  sessionId: string,
  activationPort?: PluginActivationPort,
  owner?: () => PixCodeProtocolSessionRecord | undefined,
): PluginDiscoveryPort {
  const options = {
    workingDirectory: workspace.workspacePath,
    logger: server.logger,
    workspaceIdentity: workspace.workspaceIdentity,
    remoteSessionId: workspace.remoteSessionId,
    pluginDiscovery: server.deps.pluginDiscovery,
    pluginPreparation: server.deps.pluginPreparation,
  };
  function invalidate() {
    options.pluginPreparation?.invalidate();
    options.pluginDiscovery?.invalidate?.();
  }
  const storageRoot = getPluginStorageRoot(
    getCliStorageRoot(resolvePath(createConfig(options).config.storage.dir)),
  );
  async function catalog(
    pluginStorageLock?: PluginStorageLock,
  ): Promise<PluginDiscoveryCandidate[]> {
    const configResult = await createConfigWithPluginMigrations(options);
    const overview = await getPixCodePluginsOverview({
      ...options,
      configResult,
      pluginStorageRoot: storageRoot,
      pluginStorageLock,
    });
    const outcome = await resolvePixCodePlugins({
      ...options,
      configResult,
      pluginStorageRoot: storageRoot,
    });
    const references = buildPluginReferenceCatalog(outcome.plugins).plugins;
    const loaded = new Map(outcome.plugins.map((plugin) => [plugin.id, plugin]));
    const entries = new Map(
      [...overview.availablePlugins, ...overview.restorableBuiltins].map((entry) => [
        entry.id,
        entry,
      ]),
    );
    return [...entries.values()]
      .filter((entry) => isDiscoverableOfficialPlugin(entry.id))
      .flatMap((entry) => {
        const reference = references.find((plugin) => plugin.pluginId === entry.id);
        if (reference?.conflictingPluginIds.length) return [];
        const plugin = loaded.get(entry.id);
        if (
          outcome.plugins.some(
            (other) => other.enabled && other.name === entry.name && other.id !== entry.id,
          )
        )
          return [];
        const installed = Boolean(plugin) || entry.installed;
        const enabled = plugin?.enabled ?? false;
        const listing = entry.listing;
        return [
          {
            pluginId: entry.id,
            name: entry.name,
            displayName: listing?.displayName,
            displayNameI18n: boundPluginLocalizedText(listing?.displayNameI18n),
            description: boundText(entry.description ?? plugin?.description),
            descriptionI18n: boundPluginLocalizedText(listing?.descriptionI18n),
            category: listing?.category,
            icon: listing?.icon,
            examplePrompts: [
              ...(listing?.examplePrompts ?? []),
              ...Object.values(listing?.examplePromptsI18n ?? {}).flat(),
            ]
              .slice(0, 20)
              .map((text) => text.slice(0, 1_000)),
            installed,
            enabled,
            action: !installed
              ? ("install" as const)
              : enabled
                ? ("none" as const)
                : ("enable" as const),
            // Session confirmation only authorizes the current workspace; user-level disabling remains unchanged with other workspace overrides.
            scope: "workspace" as const,
          },
        ];
      });
  }
  async function resolve(pluginId: string, lock?: PluginStorageLock) {
    return (await catalog(lock)).find((entry) => entry.pluginId === pluginId);
  }
  return createPluginDiscoveryPort({
    list: () => catalog(),
    resolve,
    refresh: async (request) => {
      const lastUpdated = (await getPixCodePluginsOverview(options)).marketplaces.find(
        (market) => market.id === PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE_ID,
      )?.lastUpdated;
      return officialPluginCatalogRefresh.ensure(
        storageRoot,
        lastUpdated,
        async (signal) => {
          const result = await updatePixCodePluginMarketplace({
            ...options,
            pluginStorageRoot: storageRoot,
            marketplace: PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE_ID,
            abortSignal: signal,
          });
          invalidate();
          if (result.diagnostics.some((item) => item.severity === "error"))
            throw new Error("official_marketplace_refresh_failed");
        },
        request,
      );
    },
    confirm: (plugin, reason, context) => confirmPluginInstall(server, plugin, reason, context),
    async apply(expected, context) {
      return withPluginStorageLock(
        storageRoot,
        async (lock) => {
          context.signal.throwIfAborted();
          const current = await resolve(expected.pluginId, lock);
          if (!current) throw new Error("plugin_no_longer_available");
          if (current.action === "none") return false;
          if (current.action !== expected.action || current.scope !== expected.scope)
            throw new Error("plugin_state_changed");
          if (current.action === "install") {
            const result = await installPixCodeMarketplacePlugin({
              ...options,
              pluginStorageRoot: lock.root,
              pluginStorageLock: lock,
              pluginName: current.name,
              marketplace: PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE_ID,
              scope: "user",
              abortSignal: context.signal,
            });
            const error = result.diagnostics.find((item) => item.severity === "error");
            if (error || result.installedPlugins.length === 0)
              throw new Error(error?.message ?? "plugin_install_empty");
            invalidate();
          }
          try {
            // The old process only writes user installation, and the remaining false in the workspace will override it; confirm that it is now also authorized to enable the current workspace.
            await setPixCodePluginEnabled({
              ...options,
              pluginStorageRoot: lock.root,
              pluginStorageLock: lock,
              plugin: current.pluginId,
              abortSignal: context.signal,
              enabled: true,
              scope: current.scope,
            });
          } catch (error) {
            if (current.action !== "install") throw error;
            throw new Error(
              `Plugin is installed, but could not enable it in this workspace: ${error instanceof Error ? error.message : String(error)}`,
              { cause: error },
            );
          }
          invalidate();
          const installed = await resolve(current.pluginId, lock);
          if (!installed?.installed || !installed.enabled)
            throw new Error("plugin_install_verification_failed");
          return true;
        },
        undefined,
        context.signal,
      );
    },
    async activate(pluginId, context, changed) {
      // Installation and disk registration means reloading; missing configuration and OAuth does not mean installation failure.
      let status: PluginActivationStatus = "refreshRequired";
      if (changed) {
        if (activationPort)
          status = await activationPort.activate({ sessionId, pluginId, ...workspace }, context);
        else {
          const record = owner?.();
          if (record) requestPluginSessionReload(server, record);
        }
      }
      const plugin = (await resolvePixCodePlugins(options)).plugins.find(
        (entry) => entry.id === pluginId,
      );
      if (plugin && !plugin.enabled) return "disabled";
      if (!plugin) return "needsConfiguration";
      if (
        plugin?.userConfig &&
        Object.entries(plugin.userConfig).some(([key, option]) => {
          const value = plugin.configuredOptions?.[key] ?? option.default;
          return option.required === true && (value === undefined || value === "");
        })
      ) {
        return "needsConfiguration";
      }
      return status;
    },
    async readSkipped() {
      const skipped = new Map<string, string | undefined>();
      const messages =
        (await server.deps.sessionStore?.messages({ sessionID: sessionId as SessionId })) ?? [];
      for (const message of messages)
        for (const part of message.parts) {
          if (
            part.type !== "tool" ||
            part.tool !== "SuggestPluginInstall" ||
            part.state.status !== "completed"
          )
            continue;
          try {
            const result = SuggestPluginInstallOutputSchema.safeParse(
              JSON.parse(part.state.output),
            );
            if (result.success && result.data.status === "skipped")
              skipped.set(result.data.pluginId, message.info.anchor?.turnId);
            else if (
              result.success &&
              ["installed", "enabled", "alreadyAvailable"].includes(result.data.status)
            )
              skipped.delete(result.data.pluginId);
          } catch {
            /* History tool output MUST not be JSON; installation intent cannot be deduced from arbitrary text. */
          }
        }
      return skipped;
    },
  });
}
