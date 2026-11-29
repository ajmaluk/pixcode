import { readFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import type { Logger, PluginMetadata, RuntimeConfigPatch } from "@pixcode/contracts";
import {
  ConfigScope,
  DefaultRuntimeConfig,
  PIXCODE_INLINE_PLUGIN_MARKETPLACE,
  PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE,
} from "@pixcode/contracts";
import { createPrioritizedConfig, mergeConfigs } from "../config/config-merger.js";
import {
  getProjectConfigBaseDir,
  normalizeProjectConfig,
} from "../config/project-config.adapter.js";
import { parseConfigFileToRuntimePatchWithDiagnostics } from "../config/schema.js";
import {
  bundledOfficialMarketplacePath,
  parseBundledOfficialPluginRoots,
} from "./official-marketplace.js";
import { parsePluginManifest } from "./discovery/index.js";
import { isRecord } from "./helpers.js";
import type { LoadedPlugin } from "./types.js";
import {
  computeWorkspacePluginDeclarationDigest,
  readTextIfExists,
} from "./workspace-plugin-declaration/index.js";
import { readAtomicTarget } from "./atomic-directory.js";
import { installedPluginPath, normalizeInstalledPluginsState } from "./marketplace.js";

// ============================================================
// Reread the configuration and sharing rules of the enabled plug-in in the open session.
// MCP configuration source and Skill real-time directory each have their own loaders, but reading files, configuration parsing and merging, plug-in candidates,
// This is the only way to enable judgment and monitoring narrowing to prevent the two fields from drawing different conclusions about the same file or plug-in.
// ============================================================

/** Fixed search order for plugin manifests, consistent with plugin discovery at startup. */
const PLUGIN_MANIFEST_DIRECTORIES = [".pixcode-plugin", ".claude-plugin", ".codex-plugin"];
const INSTALLED_PLUGINS_FILE = "installed_plugins.json";

type LiveWarning = [message: string, context: Record<string, unknown>];

type LivePluginsConfig = Pick<
  (typeof DefaultRuntimeConfig)["plugins"],
  "enabled" | "dirs" | "enabledPlugins" | "suppressedBuiltins"
>;

/** Read in full at once; commit only when the caller adopts this result. */
export interface LiveReadPass {
  /** The files read or relied upon this time are the monitoring collection; missing files are also registered. */
  files: Set<string>;
  warnings: LiveWarning[];
  json(
    path: string,
    validate?: (value: Record<string, unknown>) => void,
    watched?: Set<string>,
  ): Promise<Record<string, unknown> | undefined>;
  manifest(
    root: string,
    watched: Set<string>,
  ): Promise<{ manifestPath: string; manifest: LoadedPlugin["manifest"] } | undefined>;
  /** Read the text and register the listener; if it does not exist, return undefined. Project plug-in recalculation statement summary is used. */
  text(path: string, watched: Set<string>): Promise<string | undefined>;
  /** Submit the rollback basis and only record the warns that are not in the last adopted result. */
  commit(): void;
}

export type LivePluginCandidate = Pick<PluginMetadata, "rootPath" | "marketplace" | "source"> &
  Partial<Pick<PluginMetadata, "workspaceTrust">>;

export interface LiveConfigFile {
  /** Missing project configuration does not provide layer anchors for private workspace options, consistent with startup discovery. */
  loaded: boolean;
  path: string;
  /** User configuration; other paths are processed according to project configuration. */
  user: boolean;
  /** The base directory of the relative path in the project file. */
  base: string;
  patch: RuntimeConfigPatch;
}

export interface LiveEnabledPlugin {
  candidate: LivePluginCandidate;
  loaded: LoadedPlugin;
  /** False when the installation transaction is not completed: the caller will use the last stable result of the plug-in. */
  stable: boolean;
  /** The collection registered when reading the plug-in declaration file; only inline plug-ins enter monitoring. */
  watched: Set<string>;
}

/** Label distinguishes the reader ("MCP configuration", "Skill catalog"), and writes the read failure text and the context of each warn. */
export function createLiveFileReader(options: { label: string; logger?: Logger }) {
  // The fallback basis is only committed when the load result is accepted. Before the repair, every read was directly rewritten, and the drain was replaced by new events in the middle.
  // Unpublished reads also become the fallback value the next time parsing fails.
  let lastValid = new Map<string, Record<string, unknown>>();
  // Reason for repair: Loading warn (configuration read failure, manifest invalid, plug-in diagnostics, etc.) was all recorded again every time it was reread.
  // When saving configuration frequently, the same warn message keeps flushing the logs. Now only entries that are not in the last adopted result are recorded.
  let loggedWarnings = new Set<string>();

  return {
    begin(): LiveReadPass {
      const files = new Set<string>();
      const nextValid = new Map(lastValid);
      const warnings: LiveWarning[] = [];
      async function json(
        path: string,
        validate?: (value: Record<string, unknown>) => void,
        watched: Set<string> = files,
      ): Promise<Record<string, unknown> | undefined> {
        watched.add(path);
        try {
          const parsed: unknown = JSON.parse(await readFile(path, "utf8"));
          if (!isRecord(parsed)) throw new Error("Configuration must be an object");
          validate?.(parsed);
          nextValid.set(path, parsed);
          return parsed;
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "ENOENT") {
            nextValid.delete(path);
            return undefined;
          }
          warnings.push([`${options.label} read failed`, { path, error: String(error) }]);
          return nextValid.get(path);
        }
      }
      /** The first existing manifest takes effect; when it is invalid, the plugin is skipped and does not fall back to the next directory. */
      async function manifest(root: string, watched: Set<string>) {
        for (const directory of PLUGIN_MANIFEST_DIRECTORIES) {
          const manifestPath = join(root, directory, "plugin.json");
          watched.add(manifestPath);
          let text: string;
          try {
            text = await readFile(manifestPath, "utf8");
          } catch (error) {
            const code = (error as NodeJS.ErrnoException).code;
            if (code === "ENOENT" || code === "ENOTDIR") continue;
            warnings.push([
              "Plugin manifest read failed",
              { path: manifestPath, error: String(error) },
            ]);
            return undefined;
          }
          try {
            return { manifestPath, manifest: parsePluginManifest(JSON.parse(text)) };
          } catch (error) {
            warnings.push([
              "Plugin manifest invalid",
              { path: manifestPath, error: String(error) },
            ]);
            return undefined;
          }
        }
        return undefined;
      }
      async function text(path: string, watched: Set<string>) {
        watched.add(path);
        return readTextIfExists(path);
      }
      return {
        files,
        warnings,
        json,
        manifest,
        text,
        commit() {
          lastValid = nextValid;
          const keys = new Set<string>();
          for (const [message, context] of warnings) {
            const key = JSON.stringify([message, context]);
            keys.add(key);
            // MCP and Skill each read the same batch of plug-ins. When the manifest is broken, the same copy is recorded on both sides; the context marks the reader.
            if (!loggedWarnings.has(key))
              options.logger?.warn(message, { ...context, reader: options.label });
          }
          loggedWarnings = keys;
        },
      };
    },
  };
}

/**
 * Read and merge configuration files according to the rules of the startup configuration: project files are parsed using the project whitelist
 * (Root directory docs/security/deep-link-project-trust-boundary.md), then remove the Hook statement and plugins.dirs;
 * The entire file is merged according to scope priority, consistent with createConfig.
 */
export async function readLiveConfig(
  pass: LiveReadPass,
  input: { configPaths: readonly string[]; userConfigPath?: string },
): Promise<{ files: LiveConfigFile[]; merged: RuntimeConfigPatch }> {
  const files: LiveConfigFile[] = [];
  for (const path of input.configPaths) {
    const user = path === input.userConfigPath;
    // Reason for repair: MCP loader used user schema to parse project files, and global switches of features and plug-ins in the project
    // MCP can be turned off in an open session, and illegal values ​​for run parameters will invalidate the entire MCP declaration in the same file.
    const parse = (value: Record<string, unknown>) =>
      parseConfigFileToRuntimePatchWithDiagnostics(value, user ? "user" : "project");
    const value = await pass.json(path, (candidate) => {
      const result = parse(candidate);
      // Warnings for individual servers have been skipped by the parser, and valid entries cannot be discarded and configuration explicitly disabled.
      if (result.diagnostics.some((item) => item.severity === "error"))
        throw new Error(result.diagnostics.map((item) => item.message).join("; "));
    });
    const base = getProjectConfigBaseDir(path);
    const parsed = parse(value ?? {}).config;
    files.push({
      loaded: value !== undefined,
      path,
      user,
      base,
      patch: user ? parsed : normalizeProjectConfig(parsed, base),
    });
  }
  // Reason for repair: The MCP loader once only selected plugins and features to form each layer, and undeclared fields were explicitly undefined;
  // The combiner first assigns Object.assign as a whole, and the project layer will flush out features.mcp=false in the user layer. The entire push configuration is consistent with the launch configuration.
  const merged = mergeConfigs(
    createPrioritizedConfig(
      { plugins: DefaultRuntimeConfig.plugins, features: DefaultRuntimeConfig.features },
      ConfigScope.System,
    ),
    ...files.map(({ user, patch }) =>
      createPrioritizedConfig(patch, user ? ConfigScope.User : ConfigScope.Project),
    ),
  );
  return { files, merged };
}

/**
 * Returns the currently enabled plug-ins in the candidate order at startup (inline, official, bundled, cache).
 * Installation records and bundled shards always enter the listening collection; they are read even when the plug-in is disabled, and can only be discovered after being enabled.
 */
export async function readEnabledPlugins(
  pass: LiveReadPass,
  input: {
    plugins: LivePluginsConfig;
    pluginStorageRoot: string;
    pluginRoots: LivePluginCandidate[];
    defaultEnabledPlugins?: ReadonlySet<string>;
  },
): Promise<LiveEnabledPlugin[]> {
  // The installation list and the plug-in directory share atomic transaction determination: the official file in the Windows replacement window does not exist yet, read backup.
  // Before the repair, the official file was read directly, the list in the window was empty, and the installed plug-ins were briefly removed and then reloaded.
  const inventory = await readAtomicTarget(join(input.pluginStorageRoot, INSTALLED_PLUGINS_FILE));
  for (const file of inventory.files) pass.files.add(file);
  const installed = await pass.json(inventory.path, (value) => {
    if (!Array.isArray(value.plugins) && !isRecord(value.plugins))
      throw new Error("Invalid plugin installation inventory");
  });
  const bundled = parseBundledOfficialPluginRoots(
    await pass.json(bundledOfficialMarketplacePath(input.pluginStorageRoot)),
    input.pluginStorageRoot,
  );
  const candidates = input.pluginRoots.filter(
    (root) =>
      root.source === "official" &&
      (bundled === undefined ||
        !relative(join(input.pluginStorageRoot, "cache"), root.rootPath).startsWith(
          `${PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE}${sep}`,
        )),
  );
  for (const rootPath of bundled ?? [])
    candidates.push({
      rootPath,
      marketplace: PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE,
      source: "official",
    });
  for (const item of normalizeInstalledPluginsState(installed).plugins)
    candidates.push({
      // Reason for repair: When there is no installPath in the record, an empty string was used directly, which was parsed into process cwd; it is launched according to the cache directory like startup.
      rootPath: installedPluginPath(input.pluginStorageRoot, item),
      marketplace: item.marketplace,
      source: "cache",
    });
  candidates.unshift(
    ...input.plugins.dirs.map((rootPath) => ({
      rootPath: resolve(rootPath),
      marketplace: PIXCODE_INLINE_PLUGIN_MARKETPLACE,
      source: "inline" as const,
    })),
    // The project directory plug-in only inherits the batch that has been admitted when the session is started (new trusts are not hot-loaded); the summary is below for each recheck.
    ...input.pluginRoots.filter((root) => root.workspaceTrust?.state === "trusted"),
  );
  const enabled: LiveEnabledPlugin[] = [];
  const seen = new Set<string>();
  if (!input.plugins.enabled) return enabled;
  for (const candidate of candidates) {
    const readView = await readAtomicTarget(candidate.rootPath);
    // Only listen to submission points: the cache and official plug-in directories are only written by the installation process. The process writes installed_plugins.json or
    // The bundled shard is completed, and both are already in the listening set. Before repair, each plug-in occupied approximately 3 directory watchers.
    // There are about 84 plug-ins in 26. When a new session obtains the configuration source, it must wait serially for them to be ready. The inline plugin has no submission point and is still listening.
    const watched = candidate.source === "inline" ? pass.files : new Set<string>();
    for (const file of readView.files) watched.add(file);
    // The installation record is the commit point; temporary cache directories that have not yet been installed are not enumerated.
    const found = await pass.manifest(readView.path, watched);
    const loaded: LoadedPlugin | undefined = found && {
      ...candidate,
      ...found,
      id: `${found.manifest.name}@${candidate.marketplace}`,
    };
    if (!loaded || seen.has(loaded.id)) continue;
    const trust = candidate.workspaceTrust;
    // The statement changed mid-session (such as git pull), and the new statement has not been trusted: remove the MCP and skills of the plug-in,
    // The trust at startup cannot be allowed to overwrite the changed content.
    if (
      trust &&
      (await computeWorkspacePluginDeclarationDigest({
        pluginRoot: trust.pluginRoot,
        rootPath: loaded.rootPath,
        manifestPath: loaded.manifestPath,
        manifest: loaded.manifest,
        readText: (path) => pass.text(path, watched),
      })) !== trust.declarationDigest
    )
      continue;
    seen.add(loaded.id);
    if (loaded.source === "official" && input.plugins.suppressedBuiltins.includes(loaded.id))
      continue;
    if (
      !(
        input.plugins.enabledPlugins[loaded.id] ??
        (loaded.source === "inline" || input.defaultEnabledPlugins?.has(loaded.id))
      )
    )
      continue;
    enabled.push({ candidate, loaded, stable: readView.stable, watched });
  }
  return enabled;
}
