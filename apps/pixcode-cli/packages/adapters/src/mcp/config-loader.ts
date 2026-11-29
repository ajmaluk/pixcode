import { mkdir, stat } from "node:fs/promises";
import { join, normalize } from "node:path";
import type {
  Logger,
  McpConfigurationSnapshot,
  McpServerConfig,
  PluginMetadata,
  PluginDiagnostic,
} from "@pixcode/contracts";
import { DefaultRuntimeConfig } from "@pixcode/contracts";
import {
  readPluginSecretsFile,
  resolvePluginSecretOverrides,
  resolvePluginSecretsPath,
} from "../config/plugin-secrets.adapter.js";
import type { PluginOptionLayer } from "../config/config-factory.js";
import { parseConfigFileToRuntimePatchWithDiagnostics } from "../config/schema.js";
import {
  normalizeMcpServersShape,
  pluginMcpSources,
  resolvePluginMcpServers,
} from "../plugins/mcp.js";
import { sanitizePluginId } from "../plugins/helpers.js";
import {
  createLiveFileReader,
  readEnabledPlugins,
  readLiveConfig,
  type LivePluginCandidate,
} from "../plugins/live-inventory.js";
import { normalizeProjectMcpServer } from "../config/project-config.adapter.js";

export interface McpConfigurationLoaderOptions {
  configPaths: string[];
  userConfigPath?: string;
  fallbackPaths?: Record<string, string>;
  pluginStorageRoot: string;
  pluginRoots: LivePluginCandidate[];
  explicitServers?: Record<string, McpServerConfig>;
  workingDirectory: string;
  env?: Record<string, string | undefined>;
  defaultEnabledPlugins?: ReadonlySet<string>;
  logger?: Logger;
}

type StablePlugins = Map<string, { id: string; servers: Record<string, McpServerConfig> }>;

export function createMcpConfigurationLoader(options: McpConfigurationLoaderOptions) {
  // The fallback basis for reading files and warn deduplication are held by the shared reader and are only submitted when the results are adopted.
  const reader = createLiveFileReader({
    label: "MCP configuration",
    logger: options.logger,
  });
  // Only the stable execution configuration is retained across the uncommitted window of atomic installation; there is no rollback for parsing failure, disabling, and uninstallation.
  let stablePlugins: StablePlugins = new Map();

  async function load() {
    const pass = reader.begin();
    const { json, warnings } = pass;
    const { files, merged } = await readLiveConfig(pass, options);
    // The disk configuration is recalculated from the source each time, and the old merged result cannot be used as the bottom layer, otherwise the deleted server will be resurrected.
    let servers: Record<string, McpServerConfig> = {};
    // Reason for fix: The project configuration once entered the loader unchanged, and the project plugins.dirs could register and launch untrusted plug-in MCP.
    // The project file and startup configuration share the whitelist and normalizeProjectConfig, and remove the Hook statement and plugins.dirs.
    for (const { path, user, base, patch } of files) {
      let configured = patch.mcp?.servers;
      const fallback = options.fallbackPaths?.[path];
      if (!Object.keys(configured ?? {}).length && fallback) {
        const legacy = await json(fallback, (value) => {
          const result = parseConfigFileToRuntimePatchWithDiagnostics({
            mcp: { servers: value.mcpServers ?? {} },
          });
          if (result.diagnostics.some((item) => item.severity === "error"))
            throw new Error("Invalid legacy MCP configuration");
        });
        configured = parseConfigFileToRuntimePatchWithDiagnostics({
          mcp: { servers: legacy?.mcpServers ?? {} },
        }).config.mcp?.servers;
      }
      // Reason for repair: Before the repair, the disk server did not have a source, and the workspace guard had to infer it by itself. The read rules for rollback files are the same as
      // The declaration rules of guard are different. If the inference is not released, the commands in the untrusted workspace will be executed.
      // A source is tagged by the file in which it is declared: project files and their fallbacks are workspace, user configurations and their fallbacks are user.
      for (const [name, server] of Object.entries(configured ?? {})) {
        servers[name] = user
          ? { ...server, source: { kind: "user" } }
          : { ...normalizeProjectMcpServer(server, base), source: { kind: "workspace" } };
      }
    }
    const enabled = merged.features?.mcp ?? DefaultRuntimeConfig.features.mcp;
    const plugins = { ...DefaultRuntimeConfig.plugins, ...merged.plugins };
    // Private options used to only overlay the startup view and would be lost when the dynamic loader rereads them. Both paths share rules and listen for saves and clears.
    const secretsPath = resolvePluginSecretsPath(options.pluginStorageRoot);
    pass.files.add(secretsPath);
    const secrets = await readPluginSecretsFile(secretsPath);
    if (secrets.status === "unreadable") {
      warnings.push([
        "Plugin private options file is unreadable",
        { path: secretsPath, reason: secrets.reason },
      ]);
    }
    const layers: PluginOptionLayer[] = [
      ...files.filter((file) => file.user),
      ...files.filter((file) => !file.user && file.loaded),
    ].map(({ user, path, base, patch }) => ({
      scope: user ? "user" : "workspace",
      path,
      ...(user ? {} : { workspaceRoot: base }),
      options: patch.plugins?.options ?? {},
    }));
    plugins.options = { ...plugins.options };
    for (const { pluginId, key, value } of resolvePluginSecretOverrides(layers, secrets.file)) {
      plugins.options[pluginId] = { ...plugins.options[pluginId], [key]: value };
    }
    const pluginServers: Record<string, McpServerConfig> = {};
    const nextStablePlugins: StablePlugins = new Map();
    for (const { candidate, loaded, stable, watched } of await readEnabledPlugins(pass, {
      plugins,
      pluginStorageRoot: options.pluginStorageRoot,
      pluginRoots: options.pluginRoots,
      defaultEnabledPlugins: options.defaultEnabledPlugins,
    })) {
      if (!stable) {
        const previous = stablePlugins.get(candidate.rootPath);
        if (previous?.id === loaded.id) {
          nextStablePlugins.set(candidate.rootPath, previous);
          Object.assign(pluginServers, previous.servers);
        }
        continue;
      }
      try {
        const diagnostics: PluginDiagnostic[] = [];
        const context = { loaded, diagnostics };
        const definitions = Object.assign(
          {},
          ...(await Promise.all(
            pluginMcpSources(context).map(async (source) => {
              if (typeof source !== "string") return source;
              const value = await json(source, undefined, watched);
              return value === undefined ? {} : normalizeMcpServersShape(value, context);
            }),
          )),
        );
        const dataPath = join(options.pluginStorageRoot, "data", sanitizePluginId(loaded.id));
        const resolved = resolvePluginMcpServers({
          loaded,
          definitions,
          diagnostics,
          dataPath,
          env: options.env ?? process.env,
          options: plugins.options[loaded.id] ?? {},
          workingDirectory: options.workingDirectory,
        });
        // The first hot activation does not go through full plug-in startup; prepare cwd before release, and only remove the current plug-in if it fails.
        // These servers will not be started and directories will not be created when MCP is shut down.
        if (enabled && Object.keys(resolved).length > 0) await mkdir(dataPath, { recursive: true });
        for (const diagnostic of diagnostics)
          warnings.push(["Plugin MCP configuration diagnostic", { ...diagnostic }]);
        nextStablePlugins.set(candidate.rootPath, { id: loaded.id, servers: resolved });
        Object.assign(pluginServers, resolved);
      } catch (error) {
        // Plug-in-level errors such as variable declarations do not belong to a single server and cannot be allowed to block additions and deletions from other configuration sources.
        warnings.push([
          "Plugin MCP preparation failed",
          { pluginId: loaded.id, error: String(error) },
        ]);
      }
    }
    servers = { ...pluginServers, ...(options.explicitServers ?? servers) };
    const filesystem = servers.filesystem;
    // Configuration reloading occurs in the real execution environment; only the current workspace is replenished, and the directory authorization when first created cannot be lost.
    if (
      !options.explicitServers &&
      filesystem?.type === "stdio" &&
      filesystem.args?.some((arg) => arg.includes("@modelcontextprotocol/server-filesystem")) &&
      (
        await stat(options.workingDirectory).catch((error: NodeJS.ErrnoException) => {
          // Optional directory read failure only skips append. Before fixing, non-ENOENT errors will cause the entire load to fail and the configuration to be unable to be released.
          if (error.code !== "ENOENT" && error.code !== "ENOTDIR")
            warnings.push([
              "MCP filesystem workspace unavailable",
              { path: options.workingDirectory, error: String(error) },
            ]);
          return undefined;
        })
      )?.isDirectory()
    ) {
      const key = (value: string) => {
        const path = normalize(value.trim()).replace(/[\\/]+$/, "");
        return process.platform === "win32" ? path.toLowerCase() : path;
      };
      if (!filesystem.args.some((arg) => key(arg) === key(options.workingDirectory))) {
        servers.filesystem = {
          ...filesystem,
          args: [...filesystem.args, options.workingDirectory],
        };
      }
    }
    // Returns the unshaped result: a configuration source shared within the same process gives it to each session's own prepare.
    // servers and pluginServers share the same batch of objects. Official CUA trust is determined based on object identity, and the caller cannot make a deep copy.
    return {
      configuration: { enabled, servers } satisfies McpConfigurationSnapshot,
      pluginServers,
      files: pass.files,
      /** The caller will submit the rollback basis and stable plug-in configuration after adopting this result, and only record the newly loaded warn. */
      commit() {
        pass.commit();
        stablePlugins = nextStablePlugins;
      },
    };
  }

  return { load };
}
