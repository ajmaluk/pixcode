// Config Factory - Load and merge all config sources

import { readFile, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { resolve } from "node:path";
import type {
  ConfigPort,
  HookConfigSource,
  LoggerFactory,
  McpServerConfig,
  RuntimeConfig,
  RuntimeConfigPatch,
  WorkspaceHookBundleSnapshot,
} from "@pixcode/contracts";
import {
  ConfigScope,
  DefaultRuntimeConfig,
  createWorkspaceHookBundleSnapshot,
} from "@pixcode/contracts";
import { remoteWorkspaceTrustIdentity } from "@pixcode/shared";
import {
  buildWorkspaceHookBundleSnapshot,
  readWorkspaceHookScriptStates,
  resolveWorkspaceHookRuntimeRoot,
  type WorkspaceHookScriptState,
  type WorkspaceHookRuntimeRoot,
} from "@pixcode/shared/workspace-hook-discovery";
import {
  parseManagedWorktreePath,
  resolveManagedWorktreeRoot,
  resolveWorkspaceHookTrustIdentity,
  type WorkspaceHookTrustIdentityFs,
} from "@pixcode/shared/managed-worktree";
import { createConfigPort } from "./index.js";
import {
  loadFileConfig,
  getDefaultConfigPath,
  migrateVisualizeDefaultOffInFileConfig,
  VISUALIZE_PLUGIN_ID,
  type LoadedConfig,
} from "./file-config.adapter.js";
import { parseEnvConfig } from "./env-config.adapter.js";
import { mergeConfigs, createPrioritizedConfig } from "./config-merger.js";
import { createNodeLoggerFactory } from "../logging/index.js";
import {
  loadProjectConfigFile,
  loadProjectConfigs,
  summarizeProjectConfigs,
  type ProjectConfigDiscovery,
  type ProjectConfigFile,
} from "./project-config.adapter.js";

export interface ConfigFactoryOptions {
  /** Path to user config file (default: ~/.pixcode/cli/config.json) */
  userConfigPath?: string;
  /** Path to project config file */
  projectConfigPath?: string;
  /** Working directory used to discover project config files */
  workingDirectory?: string;
  /** Opaque workspace identity supplied by the existing Host resolver; local callers fall back to workspacePath. */
  workspaceIdentity?: string;
  /**
   * Hook Trust identity (D23) is pre-calculated by the caller through resolveWorkspaceHookTrustIdentityForWorkspace.
   * createConfig is a synchronous function, and resolver needs to read the .git link asynchronously, so it is not resolved here.
   * By default, the old rules are followed (remote identity takes precedence, otherwise working directory).
   */
  workspaceHookTrustIdentity?: string;
  /** Environment variables (default: process.env) */
  env?: Record<string, string | undefined>;
  /** CLI overrides (highest priority) */
  cliOverrides?: RuntimeConfigPatch;
  /** Skip loading user config file */
  skipUserConfig?: boolean;
  /** Optional logger factory for tests or embedding runtimes. Defaults to the node JSONL logger. */
  loggerFactory?: LoggerFactory;
}

export interface ConfigResult {
  configPort: ConfigPort;
  config: RuntimeConfig;
  sources: {
    user: {
      diagnostics: LoadedConfig["diagnostics"];
      path: string;
      loaded: boolean;
      hasMcpServers: boolean;
      hasUiLocale: boolean;
      hasUiTheme: boolean;
      mcpServerNames: string[];
    };
    project: {
      diagnostics: LoadedConfig["diagnostics"];
      path: string | undefined;
      paths: string[];
      loaded: boolean;
      hasUiLocale: boolean;
      hasUiTheme: boolean;
      hasMcpServers: boolean;
      mcpServerNames: string[];
      uiLocalePath: string | undefined;
      uiThemePath: string | undefined;
      workspaceHookSnapshot?: WorkspaceHookBundleSnapshot;
      /**
       * The review request and the "under review toggle" have each derived the runtimeRoot (the former traverses
       * default/user/project/env/cli all layers, the latter only reads single layer runtimeConfig.hooks),
       * As long as there is one difference between the two, bundleDigest will be different, and toggle will be misjudged as
       * workspace_hooks_snapshot_mismatch. Here export the runtimeRoot actually used by the snapshot,
       * Let downstream reuse the same value, turning consistency into a structural constraint rather than a coincidence.
       */
      workspaceHookRuntimeRoot?: WorkspaceHookRuntimeRoot;
    };
    plugins: PluginConfigSources;
    mcp: {
      serverSources: Record<string, McpServerConfigSource>;
    };
    env: boolean;
    cli: boolean;
  };
}

type OptionalPathLoadedConfig = Omit<LoadedConfig, "path"> & {
  path: string | undefined;
};

export type McpServerConfigSource = "system" | "project" | "user" | "env" | "cli";
export type PluginConfigScope = "user" | "workspace";

export interface PluginConfigSources {
  dirs: {
    user: string[];
    workspace: string[];
  };
  enabled: Record<string, PluginConfigScope>;
  marketplaces: Record<string, PluginConfigScope>;
  options: Record<string, Record<string, PluginConfigScope>>;
  /**
   * Raw configuration layer for plugin options, ordered from lowest to highest priority (user, then project configuration files in order of discovery).
   * The merged options cannot tell which layer the value comes from; sensitive options require superimposing private files by layer, so the original layer is retained.
   */
  optionLayers: PluginOptionLayer[];
  paths: {
    user: string;
    workspace: string | undefined;
  };
}

export interface PluginOptionLayer {
  scope: PluginConfigScope;
  path: string;
  /** The baseDir of the workspace layer configuration file; private files use it to find workspace entries. There is no user layer. */
  workspaceRoot?: string;
  options: Record<string, Record<string, string | number | boolean>>;
}

interface LoadedConfigSources {
  userConfigResult: LoadedConfig;
  discoveredProjectConfigs: ProjectConfigDiscovery;
}

function loadConfigSources(options: ConfigFactoryOptions): LoadedConfigSources {
  const userConfigResult: LoadedConfig = options.skipUserConfig
    ? { config: {}, diagnostics: [], path: getDefaultConfigPath(), loaded: false }
    : loadFileConfig(options.userConfigPath);
  const discoveredProjectConfigs: ProjectConfigDiscovery = options.workingDirectory
    ? loadProjectConfigs(options.workingDirectory, options.projectConfigPath)
    : options.projectConfigPath
      ? summarizeProjectConfigs([
          loadProjectConfigFile(options.projectConfigPath, {
            discoveryOrder: 0,
            explicitProjectConfig: true,
          }),
        ])
      : summarizeProjectConfigs([]);
  return { userConfigResult, discoveredProjectConfigs };
}

/** Reuse the configuration layer that is read once; optional migration failure only affects this layer and cannot block session assembly. */
export async function createConfigWithPluginMigrations(
  options: ConfigFactoryOptions = {},
): Promise<ConfigResult> {
  const sources = loadConfigSources(options);
  const migrationResults = new Map<string, boolean | undefined>();
  for (const file of [sources.userConfigResult, ...sources.discoveredProjectConfigs.files]) {
    if (!file.pendingVisualizeMigration) continue;
    let enabled: boolean | undefined;
    if (migrationResults.has(file.path)) {
      // The same file may be used for both the user layer and the explicit project layer; only migrate and alert once per load.
      enabled = migrationResults.get(file.path);
    } else {
      try {
        enabled = await migrateVisualizeDefaultOffInFileConfig(file.path);
      } catch (error) {
        // The old implementation allowed read-only repository or file lock failures to block App/skill queries. Only closed at this configuration level,
        // The completion mark is not written; the merge still follows the original priority and cannot overwrite values ​​explicitly enabled after higher levels.
        enabled = false;
        const failure = error as NodeJS.ErrnoException & { cause?: NodeJS.ErrnoException };
        const loggerFactory =
          options.loggerFactory ?? createNodeLoggerFactory({ env: options.env });
        loggerFactory
          .createLogger("pixcode")
          .child({ module: "adapters.config" })
          .warn("Visualize config migration deferred", {
            event: "config.visualize_migration.deferred",
            configPath: file.path,
            errorCode: failure?.code ?? failure?.cause?.code ?? "UNKNOWN",
          });
      }
      migrationResults.set(file.path, enabled);
    }
    const enabledPlugins = { ...file.config.plugins?.enabledPlugins };
    if (enabled === undefined) delete enabledPlugins[VISUALIZE_PLUGIN_ID];
    else enabledPlugins[VISUALIZE_PLUGIN_ID] = enabled;
    file.config = { ...file.config, plugins: { ...file.config.plugins, enabledPlugins } };
  }
  // Hook Trust binding entry script content (docs/specs/workspace-hook-trust.md D24): Reading files is asynchronous IO,
  // This can only be done on this asynchronous entry. Runtime sessions only use this entry; the entry for synchronous createConfig is marked as unverifiable.
  const workspaceHookScriptStates = await readWorkspaceHookScriptStates({
    workspacePath: resolve(options.workingDirectory ?? process.cwd()),
    sources: sources.discoveredProjectConfigs.hookCandidates,
  });
  return assembleConfig(options, sources, workspaceHookScriptStates);
}

/**
 * Create ConfigPort with all sources merged
 *
 * Priority (lowest to highest):
 * 1. System defaults
 * 2. User config file (~/.pixcode/cli/config.json)
 * 3. Project config files (root to cwd, then explicit projectConfigPath)
 * 4. Environment variables (PIXCODE_*)
 * 5. CLI overrides
 */
export function createConfig(options: ConfigFactoryOptions = {}): ConfigResult {
  return assembleConfig(options, loadConfigSources(options));
}

function assembleConfig(
  options: ConfigFactoryOptions,
  sources: LoadedConfigSources,
  workspaceHookScriptStates?: ReadonlyMap<string, WorkspaceHookScriptState>,
): ConfigResult {
  const { userConfigResult, discoveredProjectConfigs } = sources;
  // 1. System defaults
  const configs: ReturnType<typeof createPrioritizedConfig>[] = [
    createPrioritizedConfig(DefaultRuntimeConfig, ConfigScope.System),
  ];

  // 2. User config file
  if (userConfigResult.loaded) {
    configs.push(
      createPrioritizedConfig(
        withHookConfigSource(userConfigResult.config, {
          kind: "user",
          path: userConfigResult.path,
        }),
        ConfigScope.User,
      ),
    );
  }

  // 3. Project config files
  // The explicit configuration was manually appended after auto-discovery and numbered by itself, bypassing shared
  // canonical-path dedup; the same file will be entered into snapshot twice and all existing Trusts will be stale.
  // Modification: When there is a workspace, use loadProjectConfigs to uniformly use discoverWorkspaceHookConfigPaths.
  // Deduplication, failed candidate placeholders, and discoveryOrder all have the same origin as the Settings builder.
  const projectConfigFiles = discoveredProjectConfigs.files;
  const projectSummary = discoveredProjectConfigs;
  const projectDiagnostics = discoveredProjectConfigs.diagnostics;
  // In the past, configuration diagnostics were only returned to the caller. When users exported logs, they could not see MCP servers that failed to load or were skipped.
  // Write warn in the summary entry and retain the specific file path and JSON path to facilitate locating migration configuration issues.
  logConfigDiagnostics({
    env: options.env,
    loggerFactory: options.loggerFactory,
    projectDiagnostics,
    userDiagnostics: userConfigResult.diagnostics,
  });
  const projectConfigResult: OptionalPathLoadedConfig =
    summarizeOptionalProjectConfig(projectConfigFiles);
  const projectUiLocalePath = [...projectConfigFiles]
    .reverse()
    .find((file) => file.config.ui?.locale !== undefined)?.path;
  const projectUiThemePath = [...projectConfigFiles]
    .reverse()
    .find((file) => file.config.ui?.theme !== undefined)?.path;

  for (const projectConfig of projectConfigFiles) {
    configs.push(createPrioritizedConfig(projectConfig.config, ConfigScope.Project));
  }

  // 4. Environment variables
  const envConfig = parseEnvConfig(options.env ?? process.env);
  if (Object.keys(envConfig).length > 0) {
    configs.push(
      createPrioritizedConfig(
        withHookConfigSource(envConfig, { kind: "internal" }),
        ConfigScope.Env,
      ),
    );
  }

  // 5. CLI overrides (applied last = highest priority)
  if (options.cliOverrides) {
    configs.push(
      createPrioritizedConfig(
        withHookConfigSource(options.cliOverrides, { kind: "internal" }),
        ConfigScope.Cli,
      ),
    );
  }

  const workspaceHookRuntimeRoot = resolveWorkspaceHookRuntimeRoot([
    DefaultRuntimeConfig.hooks,
    userConfigResult.config.hooks,
    ...projectSummary.hookCandidates.map((candidate) => candidate.hooks),
    envConfig.hooks,
    options.cliOverrides?.hooks,
  ]);
  const workspacePath = resolve(options.workingDirectory ?? process.cwd());
  const fallbackIdentity = options.workspaceIdentity?.trim();
  const workspaceHookSnapshotData = buildWorkspaceHookBundleSnapshot({
    // The unresolved identity has the same rules as the shared resolver: the host namespace is reserved remotely, and the path is taken as the execution directory.
    // Other self-reported identities are ignored.
    workspaceIdentity:
      options.workspaceHookTrustIdentity?.trim() ||
      (fallbackIdentity && remoteWorkspaceTrustIdentity(fallbackIdentity, workspacePath)) ||
      workspacePath,
    workspacePath,
    sources: projectSummary.hookCandidates,
    runtimeRoot: workspaceHookRuntimeRoot,
    ...(workspaceHookScriptStates ? { scriptStates: workspaceHookScriptStates } : {}),
  });
  const workspaceHookSnapshot = workspaceHookSnapshotData
    ? createWorkspaceHookBundleSnapshot(workspaceHookSnapshotData)
    : undefined;

  // Project Hook events stay outside this executable merge. The snapshot above is the only
  // Phase 1 side-channel and cannot be consumed by configured-runner.
  const merged = mergeConfigs(...configs);
  const pluginConfigSources = resolvePluginConfigSources({
    projectConfig: projectConfigResult.config,
    projectFiles: projectConfigFiles,
    projectPath: projectConfigResult.path,
    skipUserConfig: options.skipUserConfig === true,
    userConfig: userConfigResult.config,
    userPath: userConfigResult.path,
  });
  const mcpServerResolution = resolveEffectiveMcpServers({
    cliOverrides: options.cliOverrides,
    envConfig,
    projectConfig: projectConfigResult.config,
    userConfig: userConfigResult.config,
  });
  merged.mcp = {
    ...merged.mcp,
    servers: mcpServerResolution.servers,
  };

  // Create ConfigPort with merged config
  const configPort = createConfigPort(merged);

  return {
    configPort,
    config: configPort.getAll(),
    sources: {
      user: {
        diagnostics: userConfigResult.diagnostics,
        path: userConfigResult.path,
        loaded: userConfigResult.loaded,
        hasMcpServers: userConfigResult.config.mcp?.servers !== undefined,
        hasUiLocale: userConfigResult.config.ui?.locale !== undefined,
        hasUiTheme: userConfigResult.config.ui?.theme !== undefined,
        mcpServerNames: Object.keys(userConfigResult.config.mcp?.servers ?? {}),
      },
      project: {
        diagnostics: projectDiagnostics,
        path: projectConfigResult.path,
        paths: projectSummary.paths,
        loaded: projectConfigResult.loaded,
        hasUiLocale: projectConfigResult.config.ui?.locale !== undefined,
        hasUiTheme: projectConfigResult.config.ui?.theme !== undefined,
        hasMcpServers: projectConfigResult.config.mcp?.servers !== undefined,
        mcpServerNames: projectSummary.mcpServerNames,
        uiLocalePath: projectUiLocalePath,
        uiThemePath: projectUiThemePath,
        ...(workspaceHookSnapshot ? { workspaceHookSnapshot } : {}),
        workspaceHookRuntimeRoot,
      },
      plugins: pluginConfigSources,
      mcp: {
        serverSources: mcpServerResolution.sources,
      },
      env: Object.keys(envConfig).length > 0,
      cli: !!options.cliOverrides,
    },
  };
}

function resolvePluginConfigSources(input: {
  projectConfig: RuntimeConfigPatch;
  projectFiles: readonly ProjectConfigFile[];
  projectPath: string | undefined;
  skipUserConfig: boolean;
  userConfig: RuntimeConfigPatch;
  userPath: string;
}): PluginConfigSources {
  const enabled: Record<string, PluginConfigScope> = {};
  const marketplaces: Record<string, PluginConfigScope> = {};
  const options: Record<string, Record<string, PluginConfigScope>> = {};

  for (const pluginId of Object.keys(input.userConfig.plugins?.enabledPlugins ?? {})) {
    enabled[pluginId] = "user";
  }
  for (const pluginId of Object.keys(input.projectConfig.plugins?.enabledPlugins ?? {})) {
    enabled[pluginId] = "workspace";
  }

  for (const marketplaceId of Object.keys(input.userConfig.plugins?.extraKnownMarketplaces ?? {})) {
    marketplaces[marketplaceId] = "user";
  }
  for (const [pluginId, pluginOptions] of Object.entries(input.userConfig.plugins?.options ?? {})) {
    options[pluginId] = {};
    for (const key of Object.keys(pluginOptions)) options[pluginId][key] = "user";
  }
  for (const [pluginId, pluginOptions] of Object.entries(
    input.projectConfig.plugins?.options ?? {},
  )) {
    const sourceByKey = (options[pluginId] ??= {});
    for (const key of Object.keys(pluginOptions)) sourceByKey[key] = "workspace";
  }

  return {
    dirs: {
      user: input.userConfig.plugins?.dirs ?? [],
      // Project directories are only candidates for trust; config.plugins.dirs does not contain them, and they are admitted according to the trust record when discovered.
      workspace: [...new Set(input.projectFiles.flatMap((file) => file.pluginDirCandidates ?? []))],
    },
    enabled,
    marketplaces,
    options,
    optionLayers: [
      ...(input.skipUserConfig
        ? []
        : [
            {
              scope: "user" as const,
              path: input.userPath,
              options: input.userConfig.plugins?.options ?? {},
            },
          ]),
      ...input.projectFiles.map((file) => ({
        scope: "workspace" as const,
        path: file.path,
        workspaceRoot: file.baseDir,
        options: file.config.plugins?.options ?? {},
      })),
    ],
    paths: {
      user: input.userPath,
      workspace: input.projectPath,
    },
  };
}

function withHookConfigSource(
  config: RuntimeConfigPatch,
  source: HookConfigSource,
): RuntimeConfigPatch {
  if (!config.hooks?.events) return config;
  return {
    ...config,
    hooks: {
      ...config.hooks,
      events: Object.fromEntries(
        Object.entries(config.hooks.events).map(([eventName, matchers]) => [
          eventName,
          matchers?.map((matcher) => ({
            ...matcher,
            hooks: matcher.hooks.map((hook) => ({ ...hook, source: hook.source ?? source })),
          })),
        ]),
      ) as NonNullable<RuntimeConfigPatch["hooks"]>["events"],
    },
  };
}

export function resolveWorkspaceStorageDir(input: {
  env?: Record<string, string | undefined>;
  workingDirectory: string;
}): string {
  const baseStorageDir = createConfig({ env: input.env }).config.storage.dir;
  const projectConfig = loadProjectConfigs(input.workingDirectory);
  let projectStorageDir: string | undefined;
  for (const file of projectConfig.files) {
    projectStorageDir = file.config.storage?.dir ?? projectStorageDir;
  }
  const envStorageDir = parseEnvConfig(input.env ?? process.env).storage?.dir;
  return envStorageDir ?? projectStorageDir ?? baseStorageDir;
}

function resolveEffectiveMcpServers(input: {
  cliOverrides?: RuntimeConfigPatch;
  envConfig: RuntimeConfigPatch;
  projectConfig: RuntimeConfigPatch;
  userConfig: RuntimeConfigPatch;
}): {
  servers: Record<string, McpServerConfig>;
  sources: Record<string, McpServerConfigSource>;
} {
  const servers: Record<string, McpServerConfig> = {};
  const sources: Record<string, McpServerConfigSource> = {};
  const apply = (source: McpServerConfigSource, patch: RuntimeConfigPatch | undefined) => {
    for (const [name, server] of Object.entries(patch?.mcp?.servers ?? {})) {
      servers[name] = server;
      sources[name] = source;
    }
  };

  apply("system", DefaultRuntimeConfig);
  // The session's dynamic MCP loader (mcp/config-loader.ts) only rereads the project and user file layers and explicit server map.
  // Both are locked by consistency testing. When the env or CLI layer provides mcp.servers in the future, the loader must be synchronized,
  // Otherwise, configuration hot update will lose this layer.
  // MCP server discovery has an extension-specific rule: user config shadows project config.
  // This does not change the global config precedence for model/permission/UI fields.
  apply("project", input.projectConfig);
  apply("user", input.userConfig);
  apply("env", input.envConfig);
  apply("cli", input.cliOverrides);
  return { servers, sources };
}

function logConfigDiagnostics(input: {
  env?: Record<string, string | undefined>;
  loggerFactory?: LoggerFactory;
  projectDiagnostics: LoadedConfig["diagnostics"];
  userDiagnostics: LoadedConfig["diagnostics"];
}): void {
  const diagnostics = [
    ...input.userDiagnostics.map((diagnostic) => ({ ...diagnostic, configScope: "user" })),
    ...input.projectDiagnostics.map((diagnostic) => ({ ...diagnostic, configScope: "project" })),
  ];
  if (diagnostics.length === 0) return;

  const loggerFactory = input.loggerFactory ?? createNodeLoggerFactory({ env: input.env });
  const logger = loggerFactory.createLogger("pixcode").child({
    module: "adapters.config",
  });

  for (const diagnostic of diagnostics) {
    logger.warn(resolveConfigDiagnosticLogMessage(diagnostic.code), {
      configPath: diagnostic.filePath,
      configScope: diagnostic.configScope,
      diagnosticCode: diagnostic.code,
      diagnosticMessage: diagnostic.message,
      diagnosticPath: diagnostic.path,
      event: resolveConfigDiagnosticLogEvent(diagnostic.code),
      severity: diagnostic.severity,
    });
  }
}

function resolveConfigDiagnosticLogMessage(
  code: LoadedConfig["diagnostics"][number]["code"],
): string {
  if (code === "config_mcp_server_invalid") return "MCP server config skipped";
  if (code === "config_project_hooks_pending_trust") {
    return "Project hooks pending workspace trust";
  }
  return "Config file failed to load";
}

function resolveConfigDiagnosticLogEvent(
  code: LoadedConfig["diagnostics"][number]["code"],
): string {
  if (code === "config_mcp_server_invalid") return "config.mcp_server.skipped";
  if (code === "config_project_hooks_pending_trust") {
    return "config.project_hooks.pending_trust";
  }
  return "config.file.invalid";
}

function summarizeOptionalProjectConfig(files: ProjectConfigFile[]): OptionalPathLoadedConfig {
  if (files.length === 0) {
    return { config: {}, diagnostics: [], path: undefined, loaded: false };
  }

  const path = files[files.length - 1]?.path;
  const config = mergeConfigs(
    ...files.map((file) => createPrioritizedConfig(file.config, ConfigScope.Project)),
  );

  return {
    config,
    diagnostics: files.flatMap((file) => file.diagnostics),
    path,
    loaded: true,
  };
}

// ── Hook Trust identity (docs/specs/workspace-hook-trust.md D23)──
// The only resolver is @pixcode/shared/managed-worktree; only Node's read-only file port and data root directory are provided here.

const PIXCODE_DATA_BASE_DIR_ENV_KEY = "PIXCODE_DATA_BASE_DIR";

/** Same rules as Host getDataBaseDir: PIXCODE_DATA_BASE_DIR takes precedence, and empty values ​​fall back to homedir. */
export function resolvePixCodeDataBaseDir(
  env: Record<string, string | undefined> = process.env,
): string {
  return env[PIXCODE_DATA_BASE_DIR_ENV_KEY]?.trim() || homedir();
}

const nodeTrustIdentityFs: WorkspaceHookTrustIdentityFs = {
  readFile: (path) => readFile(path, "utf8"),
  realpath: (path) => realpath(path),
  stat: async (path) => {
    try {
      const info = await stat(path);
      return { isFile: info.isFile(), isDirectory: info.isDirectory() };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  },
};

/**
 * Calculate the Hook Trust identity of the workspace. The remote identity retains the host namespace and path to the execution directory; after the local managed worktree passes strict verification
 * Normalized to the corresponding path of the source warehouse; in other cases, workspacePath is returned (the caller is responsible for passing in the normalized path).
 */
export function resolveWorkspaceHookTrustIdentityForWorkspace(input: {
  workspacePath: string;
  workspaceIdentity?: string;
  env?: Record<string, string | undefined>;
}): Promise<string> {
  return resolveWorkspaceHookTrustIdentity(
    {
      workspacePath: input.workspacePath,
      ...(input.workspaceIdentity ? { workspaceIdentity: input.workspaceIdentity } : {}),
      dataBaseDir: resolvePixCodeDataBaseDir(input.env),
    },
    nodeTrustIdentityFs,
  );
}

/** For the file system relationship between the local session directory and the workspace directory, see classifyLocalSessionDirectory. */
export type LocalSessionDirectoryRelation = "same" | "worktree" | "removed-worktree" | "other";

/**
 * The file system relationship between the local session directory and the workspace directory (docs/git/worktree.md §9.3 Ownership determination):
 * - same: the same real directory (realpath comparison, absorbing the difference between the input case retained by the Host key and the real case on the disk);
 * - worktree: The directory is a managed worktree, and the strict resolver maps back to the real directory;
 * - removed-worktree: The directory is within the managed worktree layout but no longer exists. The file system cannot prove ownership. The caller can only use
 *   Identity security that is persisted at creation time;
 * - other: does not belong.
 * Only do file system determination, do not use projectID: projectID is a lossy slug (convert to lowercase, replace characters, truncate),
 * Different projects may be the same and cannot be used as proof of ownership of a cold recovery/activation path that will execute code.
 */
export async function classifyLocalSessionDirectory(input: {
  directory: string;
  workspacePath: string;
  env?: Record<string, string | undefined>;
}): Promise<LocalSessionDirectoryRelation> {
  const directory = resolve(input.directory);
  const workspacePath = resolve(input.workspacePath);
  if (directory === workspacePath) return "same";
  const [realDirectory, realWorkspace] = await Promise.all([
    realpathOrNull(directory),
    realpathOrNull(workspacePath),
  ]);
  if (realDirectory !== null && realDirectory === realWorkspace) return "same";
  const dataBaseDir = resolvePixCodeDataBaseDir(input.env);
  if (realDirectory === null) {
    // The session cwd is the realpath when it is downloaded; the managed root directory itself may be soft-linked, and both forms are recognized.
    const managedRoot = resolveManagedWorktreeRoot(dataBaseDir);
    const realManagedRoot = (await realpathOrNull(managedRoot)) ?? managedRoot;
    return parseManagedWorktreePath(realManagedRoot, directory) ||
      parseManagedWorktreePath(managedRoot, directory)
      ? "removed-worktree"
      : "other";
  }
  if (realWorkspace === null) return "other";
  const mapped = await resolveWorkspaceHookTrustIdentity(
    { workspacePath: directory, dataBaseDir },
    nodeTrustIdentityFs,
  );
  if (mapped === directory) return "other";
  return (await realpathOrNull(mapped)) === realWorkspace ? "worktree" : "other";
}

async function realpathOrNull(path: string): Promise<string | null> {
  try {
    return await realpath(path);
  } catch {
    return null;
  }
}
