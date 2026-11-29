// ============================================================
// Skill Live Catalog: SkillPort for process-level shared entries, session views, and read snapshots.
// See the root directory docs/skills-live-catalog.md for rules.
// ============================================================

import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type {
  Logger,
  PluginDiagnostic,
  SkillContent,
  SkillLoadOutcome,
  SkillMetadata,
  SkillPort,
  SkillRoot,
} from "@pixcode/contracts";
import { DefaultRuntimeConfig, SkillNotFoundError } from "@pixcode/contracts";
import { SKILL_FILE_NAME, shouldWalkSkillDirectoryEntry } from "@pixcode/shared";
import { PLUGIN_SKILL_ROOT_PRIORITY, resolvePluginSkillRoots } from "../plugins/index.js";
import {
  createLiveFileReader,
  readEnabledPlugins,
  readLiveConfig,
  type LivePluginCandidate,
} from "../plugins/live-inventory.js";
import {
  createRefcountedRegistry,
  createWatchedEntry,
  type WatchedEntry,
  type WatchedLoad,
} from "../watch/watched-source.js";
import {
  isNotFoundError,
  matchesSkillRequest,
  NodeSkillAdapter,
  readSkillContent,
  scanSkillRoot,
  throwIfAborted,
} from "./index.js";
import { findWorktreeRoot, resolveDefaultSkillRoots } from "./roots.js";

const PIXCODE_DIR = ".pixcode";
const AGENTS_DIR = ".agents";

export interface SkillCatalogSourceOptions {
  /** If not passed, the current user directory will be obtained. */
  homeDirectory?: string;
  workingDirectory: string;
  additionalDirectories?: readonly string[];
  /** The project configuration path (missing ones are also registered) and user configuration path are the same as the MCP configuration source. */
  configPaths: string[];
  userConfigPath?: string;
  pluginStorageRoot: string;
  /** Plugins discovered on startup; only official plugin root directories are used. */
  pluginRoots: LivePluginCandidate[];
  defaultEnabledPlugins?: ReadonlySet<string>;
  /** Built-in skill root with CLI; does not listen. */
  bundledRoots: readonly SkillRoot[];
  /** Fixed disabled path during session (built-in skill when dynamic workflow is closed). */
  fixedDisabledPaths?: readonly string[];
  /** Not provided by the plugin (visualize when the terminal session does not have an inline view host). */
  excludedPluginIds?: readonly string[];
  logger?: Logger;
}

/** View held by the session: Snapshot is read-only, multiple sessions share the same object. */
export interface SkillCatalogSource {
  getSnapshot(): SkillLoadOutcome;
  /** Skip debounce and reread in full immediately, waiting until the results are accepted. */
  flush(): Promise<void>;
  /** Idempotent release; close the watcher when the last view is released. */
  close(): void;
}

export interface SkillCatalogSourceRegistry {
  acquire(options: SkillCatalogSourceOptions): Promise<SkillCatalogSource>;
  close(): void;
}

/** Ports for reading real-time catalogs: discover and currentCatalog read only the memory, loadSkill only reads the text of the hit item. */
export interface CatalogSkillPort extends SkillPort {
  currentCatalog(): SkillLoadOutcome;
  close(): void;
}

interface LoadedSkillCatalog extends WatchedLoad {
  outcome: SkillLoadOutcome;
}

type SharedSkillCatalogEntry = WatchedEntry<LoadedSkillCatalog>;

export function createSkillCatalogSourceRegistry(
  registryOptions: { logger?: Logger } = {},
): SkillCatalogSourceRegistry {
  return createRefcountedRegistry<
    SkillCatalogSourceOptions,
    SharedSkillCatalogEntry,
    SkillCatalogSource
  >({
    label: "Skill catalog source",
    key: catalogKey,
    create: (options) =>
      createSharedSkillCatalogEntry({
        ...options,
        logger: registryOptions.logger ?? options.logger,
      }),
    view: (entry, _options, release) => createCatalogView(entry, release),
  });
}

/**Private directory of a single caller (TUI, headless, test): view releases and closes all resources. */
export async function createSkillCatalogSource(
  options: SkillCatalogSourceOptions,
): Promise<SkillCatalogSource> {
  return createSkillCatalogSourceRegistry().acquire(options);
}

export function createCatalogSkillPort(source: SkillCatalogSource): CatalogSkillPort {
  const find = (name: string) =>
    source.getSnapshot().skills.find((skill) => matchesSkillRequest(skill, name));
  return {
    async discoverSkills() {
      return source.getSnapshot();
    },
    currentCatalog: () => source.getSnapshot(),
    async loadSkill(request, options) {
      throwIfAborted(options);
      const listed = find(request.name);
      const content = listed && (await readListedSkill(listed, request.maxBytes));
      if (content) return content;
      // The skill just written to the model may still be within the debounce window: if it misses, it will be reread in full and then judged again. The result will be determined without waiting.
      await source.flush();
      // Reason for repair: Rereading is a full disk read, and the cancellation signal was not seen. The user still had to wait for it to end after stopping.
      throwIfAborted(options);
      const metadata = find(request.name);
      const reloaded = metadata && (await readListedSkill(metadata, request.maxBytes));
      if (!reloaded) throw new SkillNotFoundError(request.name);
      return reloaded;
    },
    close: () => source.close(),
  };
}

/** Read the text of the snapshot hit item; when the file has been deleted or the plug-in skill fails the scanning rule, undefined is returned and is treated as a miss. */
async function readListedSkill(
  skill: SkillMetadata,
  maxBytes: number | undefined,
): Promise<SkillContent | undefined> {
  // Reason for repair: The plug-in directory is not in the monitoring range. After the snapshot is created, the SKILL.md, skill directory or root directory of the plug-in is replaced.
  // Links pointing outside the plugin are not reread. It was read directly according to the snapshot path, and the content of the file outside the plug-in was given to the model as the text.
  // Before the change, every call was fully scanned, and the link was rejected by the plug-in scanning rules; before reading the text here, rerun the same rule for the plug-in root.
  // If the scan fails (if there is no read permission), it will also be treated as a miss, and the diagnosis will be recorded when rereading.
  if (skill.source === "plugin") {
    const files = await scanSkillRoot({ path: skill.rootPath, source: skill.source }).catch(
      (): string[] => [],
    );
    if (!files.includes(skill.path)) return undefined;
  }
  // Reason for repair: The file of the hit item may have been deleted (the directory was deleted in the debounce window, or only SKILL.md was deleted),
  // The original ENOENT was returned directly. Now, just like a miss, reread it in full before making a decision.
  return readSkillContent(skill, maxBytes).catch((error: unknown) => {
    if (isNotFoundError(error)) return undefined;
    throw error;
  });
}

/** key and loader input are taken from the same options; Set and unordered list are sorted first. */
function catalogKey(options: SkillCatalogSourceOptions): string {
  return createHash("sha256")
    .update(
      JSON.stringify([
        resolve(options.homeDirectory ?? homedir()),
        resolve(options.workingDirectory),
        [...(options.additionalDirectories ?? [])].map((path) => resolve(path)).toSorted(),
        options.configPaths,
        options.userConfigPath ?? null,
        options.pluginStorageRoot,
        // Reason for fix: Trusted project directory plugins are also loader inputs. When there is only the official root directory in the key, trust the ones created before and after
        // Sessions share the same source, and new sessions after trusting still cannot get the plug-in's MCP and skills (WPL-014 runtime log confirmation).
        options.pluginRoots
          .filter((root) => root.source === "official" || root.workspaceTrust?.state === "trusted")
          .map((root) => [
            root.rootPath,
            root.marketplace,
            root.workspaceTrust?.state === "trusted" ? root.workspaceTrust.declarationDigest : null,
          ]),
        [...(options.defaultEnabledPlugins ?? [])].toSorted(),
        options.bundledRoots.map((root) => [root.path, root.priority, root.scope, root.source]),
        [...(options.fixedDisabledPaths ?? [])].toSorted(),
        [...(options.excludedPluginIds ?? [])].toSorted(),
      ]),
    )
    .digest("hex");
}

function createCatalogView(
  entry: SharedSkillCatalogEntry,
  release: () => void,
): SkillCatalogSource {
  let closed = false;
  return {
    getSnapshot: () => entry.current().outcome,
    flush: () => (closed ? Promise.resolve() : entry.flush()),
    close() {
      // Once the app is closed, beginShutdown will be executed multiple times; the reference will only be released once.
      if (closed) return;
      closed = true;
      release();
    },
  };
}

async function createSharedSkillCatalogEntry(
  options: SkillCatalogSourceOptions,
): Promise<SharedSkillCatalogEntry> {
  const home = resolve(options.homeDirectory ?? homedir());
  const workingDirectory = resolve(options.workingDirectory);
  const projectBound = (await findWorktreeRoot(workingDirectory)) ?? workingDirectory;
  const loader = createSkillCatalogLoader({ ...options, homeDirectory: home, workingDirectory });
  return createWatchedEntry({
    load: () => loader.load(),
    // Missing directories only look for anchor points upward within these boundaries: large directories such as user directories are not monitored.
    bounds: [
      join(home, PIXCODE_DIR),
      join(home, AGENTS_DIR),
      projectBound,
      ...(options.additionalDirectories ?? []),
      options.pluginStorageRoot,
      ...(options.userConfigPath ? [dirname(options.userConfigPath)] : []),
    ],
    childName: shouldWalkSkillDirectoryEntry,
    label: "Skill catalog",
    logger: options.logger,
  });
}

/**
 * Read the configuration, enabled plug-ins and skill roots in full each time. Listening collection: configuration file and plug-in submission point (same path as MCP),
 * Non-plugin, non-built-in skill root directory (directory entry) and SKILL.md in the root directory.
 * SKILL.md that already has a skill, subdirectories without SKILL.md, plug-in directories, and built-in directories are not monitored. The number has nothing to do with the number of skills and plug-ins.
 */
export function createSkillCatalogLoader(
  options: SkillCatalogSourceOptions & { homeDirectory: string },
) {
  const reader = createLiveFileReader({
    label: "Skill catalog",
    logger: options.logger,
  });
  // Only the last stable skill root of the plug-in is retained across the uncommitted window of atomic installation; there is no rollback when disabling or uninstalling.
  let stableRoots = new Map<string, { id: string; roots: SkillRoot[] }>();
  // A new adapter is created for each reread; the plug-in name cache is shared across rereads, and plugin.json is not searched repeatedly.
  const pluginNameCache = new Map<string, Promise<string | undefined>>();

  async function load(): Promise<LoadedSkillCatalog> {
    const pass = reader.begin();
    // The same scope as the startup configuration: skills.roots cannot be added to the project configuration, and only absolute path switches can be written.
    const { merged } = await readLiveConfig(pass, options);
    const plugins = { ...DefaultRuntimeConfig.plugins, ...merged.plugins };

    const diagnostics: PluginDiagnostic[] = [];
    const pluginRoots: SkillRoot[] = [];
    const nextStableRoots = new Map<string, { id: string; roots: SkillRoot[] }>();
    let priority = PLUGIN_SKILL_ROOT_PRIORITY.first;
    for (const { candidate, loaded, stable } of await readEnabledPlugins(pass, {
      plugins,
      pluginStorageRoot: options.pluginStorageRoot,
      pluginRoots: options.pluginRoots,
      defaultEnabledPlugins: options.defaultEnabledPlugins,
    })) {
      const current = priority;
      priority += PLUGIN_SKILL_ROOT_PRIORITY.step;
      if (options.excludedPluginIds?.includes(loaded.id)) continue;
      if (!stable) {
        const previous = stableRoots.get(candidate.rootPath);
        if (previous?.id === loaded.id) {
          nextStableRoots.set(candidate.rootPath, previous);
          pluginRoots.push(...previous.roots);
        }
        continue;
      }
      try {
        const roots = await resolvePluginSkillRoots({ diagnostics, loaded }, current);
        nextStableRoots.set(candidate.rootPath, { id: loaded.id, roots });
        pluginRoots.push(...roots);
      } catch (error) {
        // An error in a single plug-in only removes its skill and does not block additions and deletions from other sources.
        pass.warnings.push([
          "Plugin skill preparation failed",
          { pluginId: loaded.id, error: String(error) },
        ]);
      }
    }
    for (const diagnostic of diagnostics)
      pass.warnings.push(["Plugin skill configuration diagnostic", { ...diagnostic }]);

    const adapterOptions = {
      homeDirectory: options.homeDirectory,
      additionalDirectories: options.additionalDirectories,
      extraRoots: merged.skills?.roots ?? [],
      extraResolvedRoots: [...pluginRoots, ...options.bundledRoots],
      disabledPaths: [
        ...Object.entries(merged.skillOverrides ?? {})
          .filter(([, override]) => override.enable === false)
          .map(([path]) => path),
        ...(options.fixedDisabledPaths ?? []),
      ],
      pluginNameCache,
    };
    const roots = await resolveDefaultSkillRoots(options.workingDirectory, adapterOptions);
    const outcome = await new NodeSkillAdapter(adapterOptions).discoverSkills({
      workingDirectory: options.workingDirectory,
      roots,
    });
    const directories = new Set(
      roots
        .filter((root) => root.source !== "plugin" && root.source !== "bundled")
        .map((root) => resolve(root.path)),
    );
    for (const directory of directories) pass.files.add(join(directory, SKILL_FILE_NAME));
    return {
      outcome,
      files: pass.files,
      directories,
      commit() {
        pass.commit();
        stableRoots = nextStableRoots;
      },
    };
  }

  return { load };
}
