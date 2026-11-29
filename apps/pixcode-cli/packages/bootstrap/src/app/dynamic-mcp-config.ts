import { join } from "node:path";
import {
  createDynamicMcpConfigSource,
  type McpConfigurationSourceOptions,
} from "@pixcode/adapters/mcp";
import { resolvePath, type ConfigResult } from "@pixcode/adapters/config";
import { discoverWorkspaceHookConfigPathsAsync } from "@pixcode/shared/workspace-hook-discovery";
import type { AgentRuntimeConfig } from "@pixcode/core";
import type { Logger, McpServerConfig, PluginLoadOutcome } from "@pixcode/contracts";
import type { PixCodeAppOptions } from "./types.js";
import { getPluginStorageRoot } from "./paths.js";
import { DEFAULT_ENABLED_OFFICIAL_PLUGIN_IDS } from "./official-plugin-definitions.js";
import { resolveEffectiveMcpConfiguration } from "../mcp-config.js";
import {
  injectNodeReplBrowserBroker,
  type NodeReplBrowserBroker,
} from "./node-repl-browser-broker.js";

export async function createAppMcpConfigurationSource(input: {
  options: PixCodeAppOptions;
  configResult: ConfigResult;
  runtimeFeatures: AgentRuntimeConfig["runtimeFeatures"];
  pluginOutcome: PluginLoadOutcome;
  builtInMcpServers: Record<string, McpServerConfig>;
  cliStorageRoot: string;
  workingDirectory: string;
  getNodeReplBrowserBroker?: () => NodeReplBrowserBroker | undefined;
  logger: Logger;
}) {
  const { options, workingDirectory, configResult } = input;
  // Apps (including forks) have their own connections; borrowed children are assembled by the runtime factory and do not go through this entry.
  const projectPaths = await discoverWorkspaceHookConfigPathsAsync({
    workingDirectory,
    explicitProjectConfigPath: options.projectConfigPath,
    includeMissing: true,
  });
  const userPath = options.skipUserConfig ? undefined : configResult.sources.user.path;
  const paths = projectPaths.map((ref) => ref.path);
  // MCP's existing dedicated priority is user over project, regardless of configuration source tags.
  if (userPath) paths.push(userPath);
  const sourceOptions: McpConfigurationSourceOptions = {
    configPaths: paths,
    userConfigPath: userPath,
    fallbackPaths: {
      ...(userPath ? { [userPath]: join(resolvePath("~/"), ".agents", "mcp.json") } : {}),
      [join(workingDirectory, ".pixcode", "config.json")]: join(
        workingDirectory,
        ".agents",
        "mcp.json",
      ),
    },
    pluginStorageRoot: options.pluginStorageRoot ?? getPluginStorageRoot(input.cliStorageRoot),
    pluginRoots: input.pluginOutcome.plugins,
    explicitServers: options.runtimeConfig?.mcp?.servers,
    workingDirectory,
    env: options.env,
    defaultEnabledPlugins: new Set(DEFAULT_ENABLED_OFFICIAL_PLUGIN_IDS),
    logger: input.logger,
    prepare(servers, pluginServers, enabled) {
      const effective = resolveEffectiveMcpConfiguration({
        enabled,
        servers,
        pluginServers,
        explicit: options.runtimeConfig?.mcp,
        builtInServers: input.builtInMcpServers,
        computerUse: input.runtimeFeatures?.computerUse === true,
      });
      const broker =
        effective.mcp.servers.node_repl?.type === "stdio"
          ? input.getNodeReplBrowserBroker?.()
          : undefined;
      return broker
        ? { ...effective.mcp, servers: injectNodeReplBrowserBroker(effective.mcp.servers, broker) }
        : effective.mcp;
    },
  };
  // The same session entered in the same process shares a set of watchers and disk reading results; prepare is still executed per session.
  return options.mcpConfigSourceRegistry
    ? options.mcpConfigSourceRegistry.acquire(sourceOptions)
    : createDynamicMcpConfigSource(sourceOptions);
}
