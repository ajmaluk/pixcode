import {
  createCatalogSkillPort,
  createSkillCatalogSource,
  type CatalogSkillPort,
} from "@pixcode/adapters/skills/catalog";
import { resolvePath, type ConfigResult } from "@pixcode/adapters/config";
import { discoverWorkspaceHookConfigPathsAsync } from "@pixcode/shared/workspace-hook-discovery";
import type { Logger, PluginLoadOutcome, SkillRoot } from "@pixcode/contracts";
import type { PixCodeAppOptions } from "./types.js";
import { getPluginStorageRoot } from "./paths.js";
import {
  DEFAULT_ENABLED_OFFICIAL_PLUGIN_IDS,
  OFFICIAL_VISUALIZE_PLUGIN_ID,
} from "./official-plugin-definitions.js";
import { collectDynamicWorkflowDisabledSkillPaths } from "./dynamic-workflow-gate.js";

/**
 * The session's skill port reads the process-level live catalog (see the root directory docs/skills-live-catalog.md for rules).
 * The configuration file path is the same as the MCP configuration source: both listen to the same set of submission points, and the same path shares the system handle within the process.
 */
export async function createAppSkillPort(input: {
  options: PixCodeAppOptions;
  configResult: ConfigResult;
  pluginOutcome: PluginLoadOutcome;
  bundledSkillRoots: readonly SkillRoot[];
  cliStorageRoot: string;
  workingDirectory: string;
  logger: Logger;
}): Promise<CatalogSkillPort> {
  const { options, configResult, workingDirectory } = input;
  const projectPaths = await discoverWorkspaceHookConfigPathsAsync({
    workingDirectory,
    explicitProjectConfigPath: options.projectConfigPath,
    includeMissing: true,
  });
  const userPath = options.skipUserConfig ? undefined : configResult.sources.user.path;
  const sourceOptions = {
    homeDirectory: resolvePath("~/"),
    workingDirectory,
    additionalDirectories: options.additionalDirectories,
    configPaths: [...projectPaths.map((ref) => ref.path), ...(userPath ? [userPath] : [])],
    userConfigPath: userPath,
    pluginStorageRoot: options.pluginStorageRoot ?? getPluginStorageRoot(input.cliStorageRoot),
    pluginRoots: input.pluginOutcome.plugins,
    defaultEnabledPlugins: new Set(DEFAULT_ENABLED_OFFICIAL_PLUGIN_IDS),
    bundledRoots: input.bundledSkillRoots,
    // The dynamic-workflows skill is not available when dynamic workflows are turned off:
    // Ten tools are not present, and asking the model to read "how to write workflow scripts" will only induce it to adjust tools that do not exist.
    fixedDisabledPaths:
      options.runtimeConfig?.dynamicWorkflowEnabled === false
        ? collectDynamicWorkflowDisabledSkillPaths(input.bundledSkillRoots)
        : [],
    // Terminal sessions do not have inline view hosts; only official plugin identities are filtered, consistent with the visualize gate on startup.
    excludedPluginIds: options.includeVisualize ? [] : [OFFICIAL_VISUALIZE_PLUGIN_ID],
    logger: input.logger,
  };
  const source = options.skillCatalogSourceRegistry
    ? await options.skillCatalogSourceRegistry.acquire(sourceOptions)
    : await createSkillCatalogSource(sourceOptions);
  return createCatalogSkillPort(source);
}
