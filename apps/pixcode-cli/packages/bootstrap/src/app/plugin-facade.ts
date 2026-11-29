import type { ConfigResult } from "@pixcode/adapters/config";
import type { PluginLoadOutcome } from "@pixcode/contracts";
import { PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE } from "@pixcode/contracts";
import {
  listPixCodePlugins,
  setPixCodePluginEnabled,
  uninstallPixCodeMarketplacePlugin,
} from "../plugins.js";
import type {
  PixCodeApp,
  PixCodeAppOptions,
  PixCodePluginSetResult,
  PixCodePluginUninstallResult,
} from "./types.js";

type PluginFacade = Pick<PixCodeApp, "listPlugins" | "setPluginEnabled" | "uninstallPlugin">;

interface CreatePluginFacadeOptions {
  workspaceIdentity?: string;
  remoteSessionId?: string;
  pluginPreparation?: PixCodeAppOptions["pluginPreparation"];
  pluginDiscovery?: PixCodeAppOptions["pluginDiscovery"];
  configResult: ConfigResult;
  env?: NodeJS.ProcessEnv;
  officialPluginRoots?: string[];
  pluginStorageRoot?: string;
  workingDirectory: string;
}

function createPluginFacade(options: CreatePluginFacadeOptions): PluginFacade {
  let enabledPlugins = { ...options.configResult.config.plugins.enabledPlugins };
  // The suppressedBuiltins should also be mirrored in the session: If the old suppression set at startup is used after uninstalling the built-in plug-in, the subsequent list
  // It will be parsed again. Like enabledPlugins, a local copy is maintained and updated upon uninstallation.
  let suppressedBuiltins = [...options.configResult.config.plugins.suppressedBuiltins];
  const commonOptions = () => ({
    configResult: currentConfigResult(options.configResult, enabledPlugins, suppressedBuiltins),
    env: options.env,
    officialPluginRoots: options.officialPluginRoots,
    pluginStorageRoot: options.pluginStorageRoot,
    pluginPreparation: options.pluginPreparation,
    pluginDiscovery: options.pluginDiscovery,
    workspaceIdentity: options.workspaceIdentity,
    remoteSessionId: options.remoteSessionId,
    workingDirectory: options.workingDirectory,
  });

  return {
    listPlugins: async (): Promise<PluginLoadOutcome> => listPixCodePlugins(commonOptions()),
    setPluginEnabled: async (plugin: string, enabled: boolean): Promise<PixCodePluginSetResult> => {
      const result = await setPixCodePluginEnabled({
        ...commonOptions(),
        enabled,
        plugin,
      });
      enabledPlugins = {
        ...enabledPlugins,
        [result.plugin.id]: result.enabled,
      };
      return result;
    },
    uninstallPlugin: async (plugin: string): Promise<PixCodePluginUninstallResult> => {
      const removed = await uninstallPixCodeMarketplacePlugin({
        ...commonOptions(),
        pluginId: plugin,
      });
      if (removed) {
        // Uninstalling will clear enabledPlugins[id] in user config; synchronize the local cache to prevent subsequent lists from still parsing the enabled status according to the old value.
        const next = { ...enabledPlugins };
        delete next[removed.id];
        enabledPlugins = next;
        // Built-in (official) plug-in uninstallation is to write the suppressedBuiltins tag; synchronize the local suppression collection,
        // Otherwise, subsequent lists in the same session will use the old collection at startup and re-parse it.
        if (removed.marketplace === PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE) {
          if (!suppressedBuiltins.includes(removed.id)) {
            suppressedBuiltins = [...suppressedBuiltins, removed.id];
          }
        }
      }
      return { removed };
    },
  };
}

export function createPluginFacadeForApp(input: {
  configResult: ConfigResult;
  options: PixCodeAppOptions;
  workingDirectory: string;
}): PluginFacade {
  return createPluginFacade({
    configResult: input.configResult,
    env: input.options.env,
    officialPluginRoots: input.options.officialPluginRoots,
    pluginStorageRoot: input.options.pluginStorageRoot,
    pluginPreparation: input.options.pluginPreparation,
    pluginDiscovery: input.options.pluginDiscovery,
    workspaceIdentity: input.options.runtimeConfig?.memory?.workspaceIdentity,
    remoteSessionId: input.options.runtimeConfig?.remoteSessionId,
    workingDirectory: input.workingDirectory,
  });
}

function currentConfigResult(
  configResult: ConfigResult,
  enabledPlugins: Record<string, boolean>,
  suppressedBuiltins: string[],
): ConfigResult {
  return {
    ...configResult,
    config: {
      ...configResult.config,
      plugins: {
        ...configResult.config.plugins,
        enabledPlugins,
        suppressedBuiltins,
      },
    },
  };
}
