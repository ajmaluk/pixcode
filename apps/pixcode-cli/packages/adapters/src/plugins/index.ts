import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import type {
  CustomCommandRoot,
  HookConfig,
  HookEventName,
  HookMatcherConfig,
  HookPluginContext,
  PluginConfig,
  PluginDiagnostic,
  PluginDiscoverRequest,
  PluginHookDetail,
  PluginLoadOutcome,
  PluginManifest,
  PluginUiSurfaceDefinition,
  PluginMetadata,
  PluginPort,
  SkillRoot,
} from "@pixcode/contracts";
import {
  HookEventName as HookEventNameValue,
  HookMatcherConfigSchema,
  PIXCODE_INLINE_PLUGIN_MARKETPLACE,
  PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE,
} from "@pixcode/contracts";
import {
  directoryExistsAsync,
  isNotFoundError,
  isRecord,
  parsePathList,
  resolveInside,
  sanitizePluginId,
  throwIfAborted,
  PluginMaterialCache,
  type PluginMaterialReader,
  pluginSourcesChanged,
  isPluginMaterialChange,
  rethrowPluginMaterialInterrupt,
  waitForPluginQuery,
} from "./helpers.js";
import { parsePluginManifest, pluginManifestName } from "./discovery/index.js";
import { loadPluginMcpServerDefinitions, resolvePluginMcpServers } from "./mcp.js";
import { parsePluginUiSurfaces } from "./ui-surfaces.js";
import { createHookPluginContext, listPluginHookSources } from "./hook-sources.js";
import {
  countSkillFiles,
  materializeCommandMetadataRoot,
  warnEmptyDeclaredSkillRoots,
  enumeratePluginComponents,
} from "./plugin-components.js";
import {
  listInstalledPluginRecordsAsync,
  normalizeAuthorValue,
  resolveInstalledPluginRootAsync,
} from "./marketplace.js";
import { loadBundledOfficialPluginRoots } from "./official-marketplace.js";
import type {
  LoadedPlugin,
  PluginAbortOptions,
  PluginCandidate,
  PluginComponents,
} from "./types.js";
import * as workspacePlugins from "./workspace-plugin-declaration/index.js";

export {
  addMarketplace,
  applyClaudePluginIcons,
  describeMarketplacePlugin,
  enrichCachedClaudeMarketplaceIcons,
  ensureDefaultPluginMarketplaces,
  ensureMarketplaceManifestAvailable,
  getPluginDataDir,
  installMarketplacePlugin,
  listInstalledPluginRecords,
  loadKnownMarketplacesSync,
  loadMarketplaceManifestSync,
  normalizeAuthorValue,
  parseEntryExtensionSummary,
  parseEntryStoreListing,
  parsePluginIconSources,
  parseMarketplaceSourceInput,
  readPluginSourceIdentityPin,
  readPluginSourceSha,
  removeMarketplace,
  uninstallMarketplacePlugin,
  updateMarketplace,
  validateMarketplacePlugin,
  validateLocalPluginPath,
  validateMarketplaceSource,
  type DescribeMarketplacePluginResult,
  type InstalledPluginRecord,
  type KnownMarketplaceRecord,
  type MarketplaceSource,
  type PluginComponentGroup,
  type PluginComponentItem,
  type PluginComponentKind,
  type PluginExtensionSummary,
  type PluginManifestDisplayMetadata,
  type PluginMarketplaceEntry,
  type PluginMarketplaceManifest,
} from "./marketplace.js";

export {
  writeBundledOfficialMarketplacePartition,
  writeCdnOfficialMarketplacePartition,
} from "./official-marketplace.js";

export { getPluginSourceDiagnosticCode } from "./source-errors.js";

export { inspectWorkspacePluginRoot, workspacePluginRootKey } from "./workspace-plugin-declaration/index.js";

export {
  comparePluginUpdate,
  comparePluginVersions,
  type PluginUpdateStatus,
} from "./version-compare.js";

const PIXCODE_MANIFEST_PATH = join(".pixcode-plugin", "plugin.json");
const CLAUDE_MANIFEST_PATH = join(".claude-plugin", "plugin.json");
const CODEX_MANIFEST_PATH = join(".codex-plugin", "plugin.json");
const FIRST_PLUGIN_PRIORITY = 1_000;
const PRIORITY_STEP = 10;

/** Priority range for plug-in skill roots; live skill directories are assigned in the same candidate order as startup discovery. */
export const PLUGIN_SKILL_ROOT_PRIORITY = { first: FIRST_PLUGIN_PRIORITY, step: PRIORITY_STEP };
const PLUGIN_DISCOVERY_REBUILD_LIMIT = 3;
const UNSUPPORTED_COMPONENT_KEYS = ["channels", "lspServers", "outputStyles", "settings"] as const;
const SUPPORTED_HOOK_EVENTS = new Set<string>(Object.values(HookEventNameValue));

interface PluginHookInspection {
  details: PluginHookDetail[];
  events: Partial<Record<HookEventName, HookMatcherConfig[]>>;
}

export interface NodePluginAdapterOptions {
  storageRoot: string;
}

export class NodePluginAdapter implements PluginPort {
  private readonly materials = new PluginMaterialCache();
  invalidate(): void {
    this.materials.invalidate();
  }
  dispose(): void {
    this.materials.dispose();
  }

  async discoverPlugins(
    request: PluginDiscoverRequest,
    options?: PluginAbortOptions,
  ): Promise<PluginLoadOutcome> {
    const signal = options?.signal
      ? AbortSignal.any([options.signal, this.materials.signal])
      : this.materials.signal;
    return waitForPluginQuery(this.discoverCurrent(request, options), signal);
  }

  private async discoverCurrent(
    request: PluginDiscoverRequest,
    options?: PluginAbortOptions,
  ): Promise<PluginLoadOutcome> {
    for (let attempt = 0; attempt < PLUGIN_DISCOVERY_REBUILD_LIMIT; attempt += 1) {
      this.materials.signal.throwIfAborted();
      throwIfAborted(options);
      const scope = JSON.stringify([
        resolve(request.workingDirectory),
        request.workspaceIdentity?.trim() || resolve(request.workingDirectory),
        request.remoteSessionId?.trim() ?? "",
        resolve(request.storageRoot || this.options.storageRoot),
      ]);
      const materials = this.materials.reader(scope);
      try {
        const outcome = await this.loadDiscovery(request, options, materials);
        throwIfAborted(options);
        if (await materials.validate()) return outcome;
      } catch (error) {
        if (!isPluginMaterialChange(error)) throw error;
      }
    }
    throw pluginSourcesChanged();
  }

  constructor(private readonly options: NodePluginAdapterOptions) {}

  private async loadDiscovery(
    request: PluginDiscoverRequest,
    options: PluginAbortOptions | undefined,
    materials: PluginMaterialReader,
  ): Promise<PluginLoadOutcome> {
    if (!request.config.enabled) return emptyOutcome();

    const diagnostics: PluginDiagnostic[] = [];
    const dataRoot = join(request.storageRoot || this.options.storageRoot, "data");
    const candidates = await this.resolveCandidates(request, diagnostics, materials, options);
    const commandRoots: CustomCommandRoot[] = [];
    const hooks: PluginLoadOutcome["hooks"] = {};
    const mcpServers: PluginLoadOutcome["mcpServers"] = {};
    const plugins: PluginMetadata[] = [];
    const seen = new Set<string>();
    const skillRoots: SkillRoot[] = [];
    let priority = FIRST_PLUGIN_PRIORITY;

    for (const candidate of candidates) {
      throwIfAborted(options);
      const loaded = await loadPlugin(candidate, diagnostics, materials);
      if (!loaded) continue;
      // After the built-in (official) plug-in is "uninstalled", only suppressedBuiltins tag is written in user config. Here in the discovery layer
      // Filter using the plugin's authoritative id (manifest name @ marketplace), regardless of whether the cached file has been physically deleted -
      // In this way, even if the app upgrade leaves behind the old version cache directory, or the in-session facade holds outdated configurations and uninstalled built-in plug-ins,
      // Nor will it be rediscovered. Only works on official sources, inline/cache (market installation) is not affected.
      if (loaded.source === "official" && request.config.suppressedBuiltins.includes(loaded.id)) {
        continue;
      }
      if (seen.has(loaded.id)) {
        diagnostics.push({
          code: "plugin_duplicate_id",
          message: `Duplicate plugin ignored: ${loaded.id}`,
          path: loaded.rootPath,
          pluginId: loaded.id,
          severity: "warning",
        });
        continue;
      }
      seen.add(loaded.id);
      // If component preparation fails for a single plug-in, only that plug-in is removed. Before the fix, exceptions disrupted the entire boot load, and a bad plugin made session creation fail.
      try {
        warnUnsupportedComponents(loaded, diagnostics);

        // candidate.defaultEnabled cannot access plugin id during candidate construction,
        // Here, the "default open" list provided by bootstrap is superimposed (matched by `<name>@<marketplace>`).
        const candidateDefaultEnabled =
          candidate.defaultEnabled ||
          (request.officialPluginsEnabledByDefault?.has(loaded.id) ?? false);
        // To-be-trusted project plug-ins are forcibly deactivated: Hooks, MCPs, skills, and commands are not parsed, and the Agent will not be loaded if the plug-in is deactivated.
        const workspaceTrust = await workspacePlugins.trustOf(request, candidate, loaded);
        const enabled =
          workspaceTrust?.state !== "pending" &&
          resolveEnabled(request.config, loaded.id, candidateDefaultEnabled);
        const dataPath = join(dataRoot, sanitizePluginId(loaded.id));
        // Only generate mcpServerNames from component.mcpServers resolved after enabling,
        // The built-in MCP without the plug-in enabled will be completely invisible in the admin page. Here we first read the declaration name and display it to the UI for read-only display.
        // Actual runtime injection still only uses component.mcpServers resolved from the enabled branch.
        const mcpServerDefinitions = await loadPluginMcpServerDefinitions({ diagnostics, loaded });
        const hooksRunnable = canRunPluginHooks(loaded);
        const hookInspection = await inspectPluginHooks({
          dataPath,
          diagnostics,
          loaded,
          runnable: hooksRunnable,
        });
        const component = enabled
          ? await resolveEnabledComponents({
              dataPath,
              diagnostics,
              env: request.env ?? {},
              hookEvents: hooksRunnable ? hookInspection.events : {},
              hookDetails: hookInspection.details,
              loaded,
              mcpServerDefinitions,
              options: request.config.options[loaded.id] ?? {},
              priority,
              workingDirectory: request.workingDirectory,
            })
          : emptyComponents(hookInspection.details);
        const declaredMcpServerNames = Object.keys(mcpServerDefinitions);
        const metadata = await createPluginMetadata(
          loaded,
          component,
          dataPath,
          enabled,
          declaredMcpServerNames,
          request.config.options[loaded.id] ?? {},
          // Plug-in UI panel entry (A5): parsed regardless of enabled state, entries for disabled plug-ins are filtered by listUiSurfaces.
          parsePluginUiSurfaces({ loaded, declaredMcpServerNames, diagnostics }),
        );
        // The shared results will be merged only after all parsing is successful, and failed plug-ins will not leave some components.
        priority += PRIORITY_STEP;
        Object.assign(mcpServers, component.mcpServers);
        mergeHookEvents(hooks, component.hooks);
        skillRoots.push(...component.skillRoots);
        commandRoots.push(...component.commandRoots);
        plugins.push(workspaceTrust ? { ...metadata, workspaceTrust } : metadata);
      } catch (error) {
        // Material changes and cancellations must be left to the outer layer for reconstruction or the end of this discovery, and cannot be recorded as a single plug-in failure.
        rethrowPluginMaterialInterrupt(error);
        diagnostics.push({
          code: "plugin_load_failed",
          message: error instanceof Error ? error.message : String(error),
          path: loaded.rootPath,
          pluginId: loaded.id,
          severity: "error",
        });
      }
    }

    return {
      commandRoots,
      diagnostics,
      hooks,
      mcpServers,
      plugins,
      skillRoots,
    };
  }

  private async resolveCandidates(
    request: PluginDiscoverRequest,
    diagnostics: PluginDiagnostic[],
    materials: PluginMaterialReader,
    options?: PluginAbortOptions,
  ): Promise<PluginCandidate[]> {
    const candidates: PluginCandidate[] = [];
    for (const rootPath of request.config.dirs) {
      candidates.push({
        defaultEnabled: true,
        marketplace: PIXCODE_INLINE_PLUGIN_MARKETPLACE,
        rootPath: resolve(rootPath),
        source: "inline",
      });
    }
    candidates.push(...workspacePlugins.candidatesOf(request.workspacePlugins, candidates));
    for (const rootPath of request.officialPluginRoots ?? []) {
      candidates.push({
        defaultEnabled: false,
        marketplace: PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE,
        rootPath: resolve(rootPath),
        source: "official",
      });
    }
    candidates.push(
      ...(await scanOfficialCache(request.storageRoot, diagnostics, materials, options)).map(
        (rootPath) => ({
          defaultEnabled: false,
          marketplace: PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE,
          rootPath,
          source: "official" as const,
        }),
      ),
    );
    for (const name of [
      "installed_plugins.json",
      ".installed_plugins.json.backup",
      ".installed_plugins.json.transaction.json",
    ]) {
      try {
        await materials.observe(join(request.storageRoot, name));
      } catch (error) {
        rethrowPluginMaterialInterrupt(error);
      }
    }
    for (const installed of await listInstalledPluginRecordsAsync(request.storageRoot)) {
      candidates.push({
        defaultEnabled: false,
        marketplace: installed.marketplace,
        rootPath: await resolveInstalledPluginRootAsync(request.storageRoot, installed),
        source: "cache",
      });
    }
    return candidates;
  }
}

export function createNodePluginAdapter(options: NodePluginAdapterOptions): NodePluginAdapter {
  return new NodePluginAdapter(options);
}

export async function discoverNodePlugins(
  request: PluginDiscoverRequest,
  options?: PluginAbortOptions,
): Promise<PluginLoadOutcome> {
  const adapter = createNodePluginAdapter({ storageRoot: request.storageRoot });
  try {
    return await adapter.discoverPlugins(request, options);
  } finally {
    adapter.dispose();
  }
}

async function createPluginMetadata(
  loaded: LoadedPlugin,
  component: PluginComponents,
  dataPath: string,
  enabled: boolean,
  declaredMcpServerNames: string[],
  configuredOptions: Record<string, string | number | boolean>,
  uiSurfaces: PluginUiSurfaceDefinition[],
): Promise<PluginMetadata> {
  // The author/homepage of the manifest serves as the fallback source for the information area of ​​the details page (store listing takes precedence).
  const author = normalizeAuthorValue(loaded.manifest.author);
  const homepage =
    typeof loaded.manifest.homepage === "string" && loaded.manifest.homepage.trim().length > 0
      ? loaded.manifest.homepage
      : undefined;
  return {
    ...(author?.name ? { author: author.name } : {}),
    ...(author?.url ? { authorUrl: author.url } : {}),
    ...(homepage ? { homepage } : {}),
    commandRootCount: component.commandRoots.length,
    // Details UI used to rely on plugin.skillCount (authoritative count) + a UI side join (filtered by pluginName
    // skillsService result) takes the name, and the two data sources are separated. To disable the plugin, use emptyComponents() to make skillCount=0,
    // And UI join does not generate a name for deactivated plug-ins (`if (!enabled) continue` in skillsService), resulting in: When deactivated
    // The entire skill group disappears, and when enabled, there is only a quantity but no name. Here we change the authoritative enumeration of the plug-in root directory (independent of the enabled state).
    // Directly send the name + description with the list, and the UI no longer needs fragile joins.
    components: await enumeratePluginComponents(loaded.rootPath, loaded.manifest, { loaded }),
    configuredOptions: { ...configuredOptions },
    dataPath,
    declaredMcpServerNames,
    description: loaded.manifest.description,
    enabled,
    id: loaded.id,
    manifestPath: loaded.manifestPath,
    marketplace: loaded.marketplace,
    mcpServerNames: Object.keys(component.mcpServers),
    name: loaded.manifest.name,
    hookDetails: component.hookDetails,
    rootPath: loaded.rootPath,
    skillCount: component.skillCount,
    skillRootCount: component.skillRoots.length,
    source: loaded.source,
    ...(uiSurfaces.length > 0 ? { uiSurfaces } : {}),
    userConfig: loaded.manifest.userConfig,
    version: loaded.manifest.version,
  };
}

async function resolveEnabledComponents(input: {
  dataPath: string;
  diagnostics: PluginDiagnostic[];
  env: Record<string, string | undefined>;
  hookDetails: PluginHookDetail[];
  hookEvents: Partial<Record<HookEventName, HookMatcherConfig[]>>;
  loaded: LoadedPlugin;
  mcpServerDefinitions: Record<string, unknown>;
  options: Record<string, string | number | boolean>;
  priority: number;
  workingDirectory: string;
}): Promise<PluginComponents> {
  await mkdir(input.dataPath, { recursive: true });

  const skillRoots = await resolvePluginSkillRoots(input, input.priority);
  return {
    commandRoots: await resolveCommandRoots(input, input.priority + 1),
    hooks: input.hookEvents,
    hookDetails: input.hookDetails,
    mcpServers: resolvePluginMcpServers({
      ...input,
      definitions: input.mcpServerDefinitions,
    }),
    // The plug-in page should display the actual number of skills. Previously, only the number of skills root was counted.
    // document-skills This kind of one root There are multiple SKILL.md The plug-in will be displayed as 1.
    skillCount: await countSkillFiles(skillRoots, input.loaded.materials),
    skillRoots,
  };
}

function canRunPluginHooks(_loaded: LoadedPlugin): boolean {
  // Third-party marketplace plug-in hooks are allowed by default (consistent with built-in/official).
  // Upper limit: The trust boundary of "only official executable hooks" is abandoned, and third-party plug-in hooks will be executed directly;
  // Upgrade path: When you need to trust plugins one by one (such as user config whitelist), take back your judgment here.
  return true;
}

function warnUnsupportedComponents(loaded: LoadedPlugin, diagnostics: PluginDiagnostic[]): void {
  for (const key of UNSUPPORTED_COMPONENT_KEYS) {
    if (key in loaded.manifest) {
      diagnostics.push({
        code: "plugin_unsupported_component",
        message: `Plugin component is diagnostic-only in this PixCode runtime: ${key}`,
        path: loaded.manifestPath,
        pluginId: loaded.id,
        severity: "warning",
      });
    }
  }
}

/** Start the discovery of plug-in skill root resolution that is shared with the real-time skill directory: there is only one explicit declaration and the default `skills/` rule. */
export async function resolvePluginSkillRoots(
  input: { diagnostics: PluginDiagnostic[]; loaded: LoadedPlugin },
  priority: number,
): Promise<SkillRoot[]> {
  await warnEmptyDeclaredSkillRoots(input);
  return await resolveComponentRoots("skills", input, priority);
}

async function resolveCommandRoots(
  input: { dataPath: string; diagnostics: PluginDiagnostic[]; loaded: LoadedPlugin },
  priority: number,
): Promise<CustomCommandRoot[]> {
  const roots = await resolveComponentRoots<CustomCommandRoot>(
    "commands",
    input,
    priority,
    createHookPluginContext(input.loaded, input.dataPath),
  );
  const generatedRoot = await materializeCommandMetadataRoot(input, priority + 1);
  if (generatedRoot) roots.push(generatedRoot);
  return roots;
}

async function inspectPluginHooks(input: {
  dataPath: string;
  diagnostics: PluginDiagnostic[];
  loaded: LoadedPlugin;
  runnable: boolean;
}): Promise<PluginHookInspection> {
  const inspection = emptyHookInspection();
  for (const source of await listPluginHookSources({
    diagnostics: input.diagnostics,
    loaded: input.loaded,
  })) {
    const loaded = parsePluginHookEvents({
      diagnostics: input.diagnostics,
      loaded: input.loaded,
      pluginDataPath: input.dataPath,
      rawHooks: source.rawHooks,
      runnable: input.runnable,
      sourcePath: source.sourcePath,
      wrapper: source.wrapper,
    });
    mergeHookInspection(inspection, loaded);
  }

  return inspection;
}

function parsePluginHookEvents(input: {
  diagnostics: PluginDiagnostic[];
  loaded: LoadedPlugin;
  pluginDataPath: string;
  rawHooks: unknown;
  runnable: boolean;
  sourcePath: string;
  wrapper: boolean;
}): PluginHookInspection {
  const hooksRoot = input.wrapper
    ? isRecord(input.rawHooks)
      ? input.rawHooks.hooks
      : undefined
    : input.rawHooks;
  const inspection = emptyHookInspection();
  if (!isRecord(hooksRoot)) {
    input.diagnostics.push({
      code: "plugin_hook_invalid",
      message: input.wrapper
        ? "Plugin hooks file must contain a hooks object"
        : "Plugin manifest hooks entry must be an object, a path, or an array",
      path: input.sourcePath,
      pluginId: input.loaded.id,
      severity: "error",
    });
    return inspection;
  }

  const plugin = createHookPluginContext(input.loaded, input.pluginDataPath, input.sourcePath);
  for (const [eventName, matcherConfigs] of Object.entries(hooksRoot)) {
    if (!SUPPORTED_HOOK_EVENTS.has(eventName)) {
      input.diagnostics.push({
        code: "plugin_hook_unsupported_event",
        message: `Plugin hook event is not supported by this PixCode runtime: ${eventName}`,
        path: input.sourcePath,
        pluginId: input.loaded.id,
        severity: "warning",
      });
      continue;
    }
    if (!Array.isArray(matcherConfigs)) {
      input.diagnostics.push({
        code: "plugin_hook_invalid",
        message: `Plugin hook event must be an array: ${eventName}`,
        path: input.sourcePath,
        pluginId: input.loaded.id,
        severity: "error",
      });
      continue;
    }

    const event = eventName as HookEventName;
    for (const matcherConfig of matcherConfigs) {
      const validation = HookMatcherConfigSchema.safeParse(matcherConfig);
      if (!validation.success) {
        input.diagnostics.push({
          code: "plugin_hook_invalid",
          message: `Invalid plugin hook matcher for ${eventName}: ${validation.error.issues
            .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
            .join("; ")}`,
          path: input.sourcePath,
          pluginId: input.loaded.id,
          severity: "error",
        });
        continue;
      }
      const withPlugin: HookMatcherConfig = {
        ...validation.data,
        hooks: validation.data.hooks.map((hook) => attachPluginToHook(hook, plugin)),
      };
      (inspection.events[event] ??= []).push(withPlugin);
      for (const hook of validation.data.hooks) {
        inspection.details.push(
          toPluginHookDetail({
            event,
            hook,
            ...(validation.data.matcher !== undefined ? { matcher: validation.data.matcher } : {}),
            runnable: input.runnable,
            sourcePath: input.sourcePath,
          }),
        );
      }
    }
  }

  return inspection;
}

function toPluginHookDetail(input: {
  event: HookEventName;
  hook: HookConfig;
  matcher?: string;
  runnable: boolean;
  sourcePath: string;
}): PluginHookDetail {
  const detail: PluginHookDetail = {
    command: input.hook.command,
    event: input.event,
    runnable: input.runnable,
    sourcePath: input.sourcePath,
    type: input.hook.type,
  };
  if (input.matcher !== undefined) detail.matcher = input.matcher;
  if (input.hook.statusMessage !== undefined) detail.statusMessage = input.hook.statusMessage;
  if (input.hook.timeoutMs !== undefined) detail.timeoutMs = input.hook.timeoutMs;
  if (input.hook.type === "process") {
    if (input.hook.args !== undefined) detail.args = input.hook.args;
    return detail;
  }
  if (input.hook.async !== undefined) detail.async = input.hook.async;
  if (input.hook.shell !== undefined) detail.shell = input.hook.shell;
  if (input.hook.timeout !== undefined) detail.timeout = input.hook.timeout;
  return detail;
}

function attachPluginToHook(hook: HookConfig, plugin: HookPluginContext): HookConfig {
  return {
    ...hook,
    plugin,
  };
}

function mergeHookEvents(
  target: Partial<Record<HookEventName, HookMatcherConfig[]>>,
  source: Partial<Record<HookEventName, HookMatcherConfig[]>>,
): void {
  for (const [eventName, matchers] of Object.entries(source) as Array<
    [HookEventName, HookMatcherConfig[]]
  >) {
    if (matchers.length > 0) {
      (target[eventName] ??= []).push(...matchers);
    }
  }
}

function mergeHookInspection(target: PluginHookInspection, source: PluginHookInspection): void {
  mergeHookEvents(target.events, source.events);
  target.details.push(...source.details);
}

function emptyHookInspection(): PluginHookInspection {
  return {
    details: [],
    events: {},
  };
}

async function resolveComponentRoots<T extends CustomCommandRoot | SkillRoot>(
  key: "commands" | "skills",
  input: { diagnostics: PluginDiagnostic[]; loaded: LoadedPlugin },
  priority: number,
  plugin?: HookPluginContext,
): Promise<T[]> {
  const paths = parsePathList(input.loaded.manifest[key]);
  const defaultPath = join(input.loaded.rootPath, key);
  // The explicit declaration of skills is a complete entry list, and undeclared default directories cannot be scanned.
  if (
    (key !== "skills" || input.loaded.manifest.skills === undefined) &&
    (await (input.loaded.materials?.directoryExists(defaultPath) ??
      directoryExistsAsync(defaultPath)))
  ) {
    paths.unshift(key);
  }
  const roots: T[] = [];
  const seenPaths = new Set<string>();
  for (const rawPath of paths) {
    const path = resolveInside(input.loaded.rootPath, rawPath);
    if (!path) {
      input.diagnostics.push({
        code: "plugin_component_path_invalid",
        message: `Plugin ${key} path escapes plugin root: ${rawPath}`,
        path: input.loaded.manifestPath,
        pluginId: input.loaded.id,
        severity: "error",
      });
      continue;
    }
    if (seenPaths.has(path)) continue;
    seenPaths.add(path);
    roots.push({
      path,
      ...(plugin ? { plugin } : {}),
      ...(key === "skills" ? { pluginId: input.loaded.id } : {}),
      priority,
      scope: input.loaded.source === "official" ? "system" : "user",
      source: "plugin",
    } as T);
  }
  return roots;
}

async function scanOfficialCache(
  storageRoot: string,
  diagnostics: PluginDiagnostic[],
  materials: PluginMaterialReader,
  options?: PluginAbortOptions,
): Promise<string[]> {
  // The official plug-in upgrade will retain the old version cache directory; if you traverse all directories and then press the plug-in id
  // On a "first come, first served" basis, older versions will be loaded before the current version pointed to by the bundled marketplace.
  // The bundled shard is the authoritative manifest of assets currently published with the application; only its cachePath is loaded when present.
  // You cannot simply select the highest semver, otherwise the old cache will still be loaded incorrectly when the official version is rolled back.
  try {
    await materials.observe(
      join(
        storageRoot,
        "marketplaces",
        PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE,
        "bundled-marketplace.json",
      ),
    );
  } catch (error) {
    rethrowPluginMaterialInterrupt(error);
  }
  const bundledRoots = await loadBundledOfficialPluginRoots(storageRoot);
  if (bundledRoots !== undefined) {
    throwIfAborted(options);
    return bundledRoots;
  }

  const cacheRoot = join(storageRoot, "cache", PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE);
  try {
    const roots: string[] = [];
    for (const pluginEntry of await materials.directory(cacheRoot)) {
      throwIfAborted(options);
      if (!pluginEntry.isDirectory()) continue;
      const pluginDir = join(cacheRoot, pluginEntry.name);
      for (const versionEntry of await materials.directory(pluginDir)) {
        if (versionEntry.isDirectory()) roots.push(join(pluginDir, versionEntry.name));
      }
    }
    return roots;
  } catch (error) {
    rethrowPluginMaterialInterrupt(error);
    if (isNotFoundError(error)) return [];
    diagnostics.push({
      code: "plugin_root_not_found",
      message: error instanceof Error ? error.message : `Failed to scan ${cacheRoot}`,
      path: cacheRoot,
      severity: "warning",
    });
    return [];
  }
}

async function loadPlugin(
  candidate: PluginCandidate,
  diagnostics: PluginDiagnostic[],
  materials: PluginMaterialReader,
): Promise<LoadedPlugin | null> {
  if (!(await materials.directoryExists(candidate.rootPath))) {
    diagnostics.push({
      code: "plugin_root_not_found",
      message: `Plugin root does not exist: ${candidate.rootPath}`,
      path: candidate.rootPath,
      severity: "warning",
    });
    return null;
  }

  try {
    await materials.directory(candidate.rootPath);
  } catch (error) {
    // Listing directories only reduces missing entry detection; without enumeration permissions, the manifest is still allowed to be read along known paths.
    rethrowPluginMaterialInterrupt(error);
  }
  const manifestPath = await findManifest(candidate.rootPath, materials);
  if (!manifestPath) {
    diagnostics.push({
      code: "plugin_manifest_not_found",
      message: `Plugin manifest not found: ${candidate.rootPath}`,
      path: candidate.rootPath,
      severity: "error",
    });
    return null;
  }

  const manifest = await readManifest(manifestPath, diagnostics, materials, candidate.marketplace);
  if (!manifest) return null;
  return {
    id: `${manifest.name}@${candidate.marketplace}`,
    manifest,
    manifestPath,
    materials,
    marketplace: candidate.marketplace,
    rootPath: candidate.rootPath,
    source: candidate.source,
  };
}

async function findManifest(
  rootPath: string,
  materials: PluginMaterialReader,
): Promise<string | null> {
  const pixcodePath = join(rootPath, PIXCODE_MANIFEST_PATH);
  if (await materials.fileExists(pixcodePath)) {
    return pixcodePath;
  }

  // Compatible with different manifest directory conventions, the discovery phase is rolled back according to stable priority.
  const claudePath = join(rootPath, CLAUDE_MANIFEST_PATH);
  if (await materials.fileExists(claudePath)) {
    return claudePath;
  }
  const codexPath = join(rootPath, CODEX_MANIFEST_PATH);
  return (await materials.fileExists(codexPath)) ? codexPath : null;
}

async function readManifest(
  path: string,
  diagnostics: PluginDiagnostic[],
  materials: PluginMaterialReader,
  marketplace: string,
): Promise<PluginManifest | null> {
  let parsed: unknown;
  try {
    parsed = await materials.json(path);
    // MCP configuration loading uses the same parsing function, and the selection of the same manifest is consistent between first load and hot update.
    return parsePluginManifest(parsed);
  } catch (error) {
    rethrowPluginMaterialInterrupt(error);
    const name = pluginManifestName(parsed);
    const pluginId = name === undefined ? undefined : `${name}@${marketplace}`;
    diagnostics.push({
      code: "plugin_manifest_invalid",
      ...(pluginId ? { pluginId } : {}),
      message: error instanceof Error ? error.message : `Invalid plugin manifest: ${path}`,
      path,
      severity: "error",
    });
    return null;
  }
}

function emptyOutcome(): PluginLoadOutcome {
  return {
    commandRoots: [],
    diagnostics: [],
    hooks: {},
    mcpServers: {},
    plugins: [],
    skillRoots: [],
  };
}

function emptyComponents(hookDetails: PluginHookDetail[] = []): PluginComponents {
  return {
    commandRoots: [],
    hooks: {},
    hookDetails,
    mcpServers: {},
    skillCount: 0,
    skillRoots: [],
  };
}

function resolveEnabled(config: PluginConfig, id: string, defaultEnabled: boolean): boolean {
  return config.enabledPlugins[id] ?? defaultEnabled;
}
