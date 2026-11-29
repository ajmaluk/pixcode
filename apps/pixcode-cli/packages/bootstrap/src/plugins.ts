import { rm } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, resolve, sep, win32 } from "node:path";
import { isDeepStrictEqual } from "node:util";
import {
  addSuppressedBuiltinInFileConfig,
  createConfig,
  createConfigWithPluginMigrations,
  resolvePath,
  enablePluginsByDefaultInFileConfig,
  normalizePluginConfigPathForComparison,
  removePluginEnabledFromFileConfig,
  removePluginFromFileConfig,
  removeSuppressedBuiltinInFileConfig,
  updatePluginEnabledInFileConfig,
  type ConfigResult,
} from "@pixcode/adapters/config";
import {
  addMarketplace,
  comparePluginUpdate,
  describeMarketplacePlugin,
  enrichCachedClaudeMarketplaceIcons,
  ensureDefaultPluginMarketplaces,
  discoverNodePlugins,
  ensureMarketplaceManifestAvailable,
  getPluginSourceDiagnosticCode,
  getPluginDataDir,
  installMarketplacePlugin,
  listInstalledPluginRecords,
  loadKnownMarketplacesSync,
  loadMarketplaceManifestSync,
  parseMarketplaceSourceInput,
  parseEntryExtensionSummary,
  parseEntryStoreListing,
  readPluginSourceIdentityPin,
  removeMarketplace,
  uninstallMarketplacePlugin,
  updateMarketplace,
  validateLocalPluginPath,
  validateMarketplacePlugin,
  validateMarketplaceSource,
  type DescribeMarketplacePluginResult,
  type InstalledPluginRecord,
  type KnownMarketplaceRecord,
  type MarketplaceSource,
  type PluginExtensionSummary,
  type PluginMarketplaceEntry,
} from "@pixcode/adapters/plugins";
import type {
  Logger,
  PluginHookDetail,
  PluginLoadOutcome,
  PluginMetadata,
  PluginStoreListing,
  PluginPort,
} from "@pixcode/contracts";
import { PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE, isOfficialMarketplaceId } from "@pixcode/contracts";
import {
  DEFAULT_PLUGIN_MARKETPLACES,
  PIXCODE_CUA_OFFICIAL_PLUGIN_ID,
  isPixCodeCuaInternalFeatureEnabled,
} from "@pixcode/shared";
import {
  resolveOfficialPluginRoots,
  type OfficialPluginPreparation,
} from "./app/bundled-plugins.js";
import {
  DEFAULT_ENABLED_OFFICIAL_PLUGIN_IDS,
  OFFICIAL_NODE_REPL_HOST_PLUGIN_NAME,
  OFFICIAL_PLUGIN_DEFINITIONS,
} from "./app/official-plugin-definitions.js";
import { getCliStorageRoot, getPluginStorageRoot } from "./app/paths.js";
import { type PluginStorageLock, withPluginStorageLock } from "./lib/plugin-storage-lock.js";
import { resolveWorkspacePluginDiscovery } from "./workspace-plugin-trust/index.js";
import {
  removeStoredPluginSecrets,
  resolvePluginSecretsPath,
  savePluginOptions,
  withPluginSecrets,
} from "./plugin-secrets.js";

export interface ResolvePixCodePluginsOptions {
  pluginStorageLock?: PluginStorageLock;
  abortSignal?: AbortSignal;
  workspaceIdentity?: string;
  remoteSessionId?: string;
  pluginPreparation?: OfficialPluginPreparation;
  pluginDiscovery?: PluginPort;
  configResult?: ConfigResult;
  env?: NodeJS.ProcessEnv;
  logger?: Logger;
  officialPluginRoots?: string[];
  pluginStorageRoot?: string;
  projectConfigPath?: string;
  skipUserConfig?: boolean;
  userConfigPath?: string;
  workingDirectory?: string;
}

/** This boundary is shared by all write portals (including standalone CLI). The combined operation explicitly transfers the current lock to avoid recursive waiting. */
function pluginMutation<O extends ResolvePixCodePluginsOptions, T>(
  operation: (options: O) => Promise<T>,
): (options: O) => Promise<T> {
  return async (options) => {
    const root =
      options.pluginStorageRoot ?? (await resolvePluginContext(options)).pluginStorageRoot;
    return withPluginStorageLock(
      root,
      (lock) =>
        operation({
          ...options,
          pluginStorageRoot: lock.root,
          pluginStorageLock: lock,
        }),
      options.pluginStorageLock,
      options.abortSignal ?? options.pluginPreparation?.signal,
    );
  };
}

export interface ListPixCodePluginsOptions extends ResolvePixCodePluginsOptions {}

export interface SetPixCodePluginEnabledOptions extends ResolvePixCodePluginsOptions {
  enabled: boolean;
  plugin: string;
  scope?: "user" | "workspace";
}

export interface SetPixCodePluginEnabledResult {
  enabled: boolean;
  path: string;
  plugin: PluginMetadata;
}

export interface PixCodeMarketplaceSummaryData {
  id: string;
  name: string;
  source: Record<string, unknown>;
  description?: string;
  lastUpdated?: string;
  pluginCount: number;
  isOfficial: boolean;
  refreshFailure?: {
    code: string;
    failedAt: string;
    message: string;
  };
  // The featured curation list at the top level of the directory (Featured area of ​​the "public" section of the store) is distributed with the manifest.
  featured?: string[];
}

export interface PixCodeAvailablePluginData {
  id: string;
  name: string;
  marketplace: string;
  description?: string;
  version?: string;
  installed: boolean;
  componentTypes?: string[];
  hookDetails?: PluginHookDetail[];
  // Store information (display name/icon/category/author/link/hero/example prompt word), from catalog entry.
  listing?: PluginStoreListing;
  // Extended summary of table of contents entries (plugin-publishing.md §4.2). The protocol layer decides whether to put it into listing according to the request parameters (§4.3).
  extensionSummary?: PluginExtensionSummary;
}

export interface PixCodeInstalledPluginData {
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
  hookDetails?: PluginHookDetail[];
  updateStatus?: "none" | "update-available" | "version-changed";
  latestVersion?: string;
  // The store information of installed plug-ins is obtained by joining the directory entries by id (missing when the market is removed, the UI will be downgraded).
  listing?: PluginStoreListing;
  // An expanded summary of the latest version of the entry in the directory (not the installed version); the App will use this to determine whether the latest version can be installed.
  extensionSummary?: PluginExtensionSummary;
}

export interface PixCodePluginsOverviewData {
  marketplaces: PixCodeMarketplaceSummaryData[];
  availablePlugins: PixCodeAvailablePluginData[];
  installedPlugins: PixCodeInstalledPluginData[];
  restorableBuiltins: PixCodeAvailablePluginData[];
  diagnostics: PluginLoadOutcome["diagnostics"];
}

export interface PixCodeMarketplaceUpdateData {
  diagnostics: PluginLoadOutcome["diagnostics"];
  marketplaces: PixCodeMarketplaceSummaryData[];
}

export interface AddPixCodeMarketplaceOptions extends ResolvePixCodePluginsOptions {
  dryRun?: boolean;
  source: string;
  /** `marketplace add --sparse`: Only git/github sources support sparse checkout subdirectory. */
  sparsePaths?: string[];
}

export interface RemovePixCodeMarketplaceOptions extends ResolvePixCodePluginsOptions {
  marketplace: string;
}

export interface UpdatePixCodeMarketplaceOptions extends ResolvePixCodePluginsOptions {
  marketplace?: string;
}

export interface InstallPixCodeMarketplacePluginOptions extends ResolvePixCodePluginsOptions {
  dryRun?: boolean;
  marketplace: string;
  pluginName: string;
  scope?: "user" | "workspace";
}

export interface UninstallPixCodeMarketplacePluginOptions extends ResolvePixCodePluginsOptions {
  pluginId?: string;
  pluginName?: string;
  marketplace?: string;
  removeCache?: boolean;
  /** Keep the data/<plugin-id> user data directory (`pixcode plugins uninstall --keep-data`). */
  keepData?: boolean;
}

export interface UpdatePixCodeMarketplacePluginOptions extends ResolvePixCodePluginsOptions {
  pluginId: string;
}

export interface ValidatePixCodePluginPathOptions extends ResolvePixCodePluginsOptions {
  path: string;
}

export interface PixCodePluginUpdateData extends PixCodePluginInstallData {
  previousVersion: string;
}

export interface RestoreBuiltinPluginOptions extends ResolvePixCodePluginsOptions {
  pluginId: string;
}

export interface ConfigurePixCodePluginOptions extends ResolvePixCodePluginsOptions {
  clearOptionKeys?: string[];
  dryRun?: boolean;
  options: Record<string, unknown>;
  pluginId: string;
  scope?: "user" | "workspace";
}

export interface ResetPixCodePluginConfigOptions extends ResolvePixCodePluginsOptions {
  pluginId: string;
  scope?: "user" | "workspace";
}

export interface ValidatePixCodePluginOptions extends ResolvePixCodePluginsOptions {
  marketplace?: string;
  pluginName?: string;
  source?: string;
}

export interface DescribePixCodePluginOptions extends ResolvePixCodePluginsOptions {
  marketplace: string;
  pluginName: string;
}

export interface PixCodePluginInstallData {
  dependencyClosure: string[];
  installedPlugins: PixCodeInstalledPluginData[];
  diagnostics: PluginLoadOutcome["diagnostics"];
}

/**
 * Market widgets count only user-visible entries.
 *
 * node-repl-host is the runtime host shared by Browser Use and Computer Use: it must remain in the official manifest
 * (Otherwise it will not be discovered, installed, or enabled), but there is no skill, no listing, and it should not appear on the settings page. Taking it into account will make
 * The number of plugins shown is one more than it can list.
 *
 * The criterion is deliberately "this named entry in the official market" rather than "the entry without listing" - the latter will accidentally injure a third party
 * Market: The items in the custom manifest do not need to be listed. They are real and visible plug-ins.
 */
function countVisibleMarketplacePlugins(
  marketplaceId: string,
  plugins: readonly { name: string }[] | undefined,
): number | undefined {
  if (!plugins) return undefined;
  if (marketplaceId !== PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE) return plugins.length;
  return plugins.filter((entry) => entry.name !== OFFICIAL_NODE_REPL_HOST_PLUGIN_NAME).length;
}

export async function resolvePixCodePlugins(
  options: ResolvePixCodePluginsOptions = {},
): Promise<PluginLoadOutcome> {
  const resolve = async (): Promise<PluginLoadOutcome> => {
    options.pluginPreparation?.signal.throwIfAborted();
    const context = await resolvePluginContext(options);
    const { pluginStorageRoot, workingDirectory } = context;
    // Sensitive options are in private files; they are stacked in layers and then handed over to discovery. The same valid values ​​are read during runtime expansion and projection.
    const secrets = await withPluginSecrets(
      context.configResult,
      context.pluginSecretsPath,
      options.logger,
    );
    const configResult = secrets.configResult;

    const outcome = await (
      options.pluginDiscovery
        ? options.pluginDiscovery.discoverPlugins.bind(options.pluginDiscovery)
        : discoverNodePlugins
    )(
      {
        workspaceIdentity: options.workspaceIdentity,
        remoteSessionId: options.remoteSessionId,
        config: configResult.config.plugins,
        env: options.env ?? process.env,
        officialPluginRoots: await resolveOfficialPluginRoots({
          preparation: options.pluginPreparation,
          extraRoots: options.officialPluginRoots,
          // Cache lock conflicts have been changed from fatal to degraded, and normal plug-in entries must also keep diagnostic logs.
          logger: options.logger,
          storageRoot: pluginStorageRoot,
          suppressedBuiltins: new Set(configResult.config.plugins.suppressedBuiltins),
        }),
        officialPluginsEnabledByDefault: DEFAULT_ENABLED_OFFICIAL_PLUGIN_IDS,
        storageRoot: pluginStorageRoot,
        workingDirectory,
        workspacePlugins: await resolveWorkspacePluginDiscovery({
          configResult,
          env: options.env,
          logger: options.logger,
          workingDirectory,
          workspaceIdentity: options.workspaceIdentity,
        }),
      },
      { signal: options.pluginPreparation?.signal },
    );
    return secrets.diagnostics.length > 0
      ? { ...outcome, diagnostics: [...outcome.diagnostics, ...secrets.diagnostics] }
      : outcome;
  };
  return options.pluginPreparation
    ? await options.pluginPreparation.resolvePlugins(resolve)
    : await resolve();
}

/**
 * Configuration view after overlaying sensitive option private files, for protocol projection to read `optionSources`.
 * resolvePixCodePlugins will internally superimpose the same view again; superimposing the read-only original configuration layer, the result will remain unchanged.
 */
export async function resolvePixCodePluginConfigWithSecrets(
  options: ResolvePixCodePluginsOptions,
): Promise<ConfigResult> {
  const { configResult, pluginSecretsPath } = await resolvePluginContext(options);
  return (await withPluginSecrets(configResult, pluginSecretsPath)).configResult;
}

export async function getPixCodePluginsOverview(
  options: ResolvePixCodePluginsOptions = {},
): Promise<PixCodePluginsOverviewData> {
  const { configResult, pluginStorageRoot, workingDirectory } = await resolvePluginContext(options);
  const knownIds = new Set(loadKnownMarketplacesSync(pluginStorageRoot).map(({ id }) => id));
  if (DEFAULT_PLUGIN_MARKETPLACES.some(({ id }) => !knownIds.has(id))) {
    // Only the default market that is missing in the first registration is written and re-read within the lock; ordinary browsing of existing directories does not need to wait for downloading.
    await withPluginStorageLock(
      pluginStorageRoot,
      async () => ensureDefaultPluginMarketplaces(pluginStorageRoot),
      options.pluginStorageLock,
      options.abortSignal ?? options.pluginPreparation?.signal,
    );
  }
  const outcome = await resolvePixCodePlugins({
    ...options,
    configResult,
    pluginStorageRoot,
  });
  const known = loadKnownMarketplacesSync(pluginStorageRoot);
  const effectiveMarketplaces = resolveEffectiveMarketplaceRecords({
    configResult,
    known,
    workingDirectory,
  });
  const marketplaceDeclarationDiagnostics = resolveMarketplaceDeclarationDiagnostics({
    configResult,
    known,
    workingDirectory,
  });
  const installed = listInstalledPluginRecords(pluginStorageRoot);
  const installedIds = new Set(installed.map((record) => record.id));

  // Each market's manifest is read only once: both entries (directory entries) and featured (curated list) are taken.
  // pixcode-plugins-official's built-in and CDN sharding have been merged into a single canonical manifest at the adapter layer.
  const catalogs: Array<{
    summary: PixCodeMarketplaceSummaryData;
    entries: PluginMarketplaceEntry[];
  }> = [];
  for (const { record, useCachedManifest } of effectiveMarketplaces) {
    // Marketplace source only comes from User/Host configuration. Only the target Host has passed explicit refresh/install
    // The Host cache is read only when the same source is materialized; sources with the same ID but different sources must fail closed to avoid
    // Misuse of wrong global marketplace snapshot by different host or old configuration.
    const manifest = useCachedManifest
      ? loadMarketplaceManifestSync(pluginStorageRoot, record.id)
      : null;
    catalogs.push({
      summary: toMarketplaceSummaryData(
        record,
        manifest?.featured,
        countVisibleMarketplacePlugins(record.id, manifest?.plugins),
      ),
      entries: manifest?.plugins ?? [],
    });
  }

  // While traversing the marketplace catalog, the latest "version pin" of each plug-in ID is recorded for update detection.

  // An entry may have only version, only sha, or both, so collect both version and sha
  // Two axes, comparePluginUpdate determines which axis to use to compare installed records.
  const latestPinByPluginId = new Map<string, { version?: string; sha?: string }>();
  // At the same time, store information of directory entries is collected by id for installed plug-in join (shared by details/icon bar/management view).
  const listingByPluginId = new Map<string, PluginStoreListing>();
  const extensionSummaryByPluginId = new Map<string, PluginExtensionSummary>();
  const availablePlugins = catalogs.flatMap((catalog) =>
    catalog.entries.map((entry) => {
      const data = toAvailablePluginData(entry, catalog.summary.id, installedIds);
      latestPinByPluginId.set(data.id, {
        ...(entry.version ? { version: entry.version } : {}),
        ...(readPluginSourceIdentityPin(entry.source)
          ? { sha: readPluginSourceIdentityPin(entry.source) }
          : {}),
      });
      if (entry.listing) listingByPluginId.set(data.id, entry.listing);
      if (data.extensionSummary) extensionSummaryByPluginId.set(data.id, data.extensionSummary);
      return data;
    }),
  );
  const loadedById = new Map(outcome.plugins.map((plugin) => [plugin.id, plugin]));

  // Suppressed (uninstalled) built-in (official) plug-ins can be restored with one click: from OFFICIAL_PLUGIN_DEFINITIONS
  // Select those whose id falls within the suppressedBuiltins collection and map them into available form for use by the "restore" entrance of the UI.
  // The complete Catalog/cache is still retained, the restorable is just a projection of the Runtime suppressed state, and the store information directly takes the listing seed in the definition.
  const suppressed = new Set(configResult.config.plugins.suppressedBuiltins);
  const restorableBuiltins: PixCodeAvailablePluginData[] = OFFICIAL_PLUGIN_DEFINITIONS.filter(
    (def) =>
      suppressed.has(`${def.name}@${PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE}`) &&
      // The computer-use recovery entry requires the internal feature to be enabled (same caliber as restoreBuiltinPluginCore).
      (def.name !== "computer-use" || isPixCodeCuaInternalFeatureEnabled(options.env ?? process.env)),
  ).map((def) => {
    const listing = def.listing
      ? parseEntryStoreListing({ name: def.name, ...def.listing })
      : undefined;
    return {
      id: `${def.name}@${PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE}`,
      name: def.name,
      marketplace: PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE,
      version: def.version,
      installed: false,
      // Bugfix: "ui" is missing when the recoverable entry only contains listing, and the uninstalled document plug-in falls into the category group from the "UI plug-in".
      ...(def.componentTypes ? { componentTypes: [...def.componentTypes] } : {}),
      ...(listing ? { listing } : {}),
    };
  });

  return {
    marketplaces: catalogs.map((catalog) => catalog.summary),
    availablePlugins,
    installedPlugins: installed.map((record) => {
      const enabled = configResult.config.plugins.enabledPlugins[record.id] ?? false;
      const data = toInstalledPluginData(record, enabled, loadedById.get(record.id));
      const pin = latestPinByPluginId.get(record.id);
      const installedSha = readPluginSourceIdentityPin(record.source);
      const updateStatus = comparePluginUpdate({
        installedVersion: data.version,
        installedSha,
        latestVersion: pin?.version,
        latestSha: pin?.sha,
      });
      // latestVersion display: priority is given to the version of the manifest; otherwise, the latest sha (short 7 digits) is used to make the UI have a readable prompt.
      const latestLabel = pin?.version ?? (pin?.sha ? pin.sha.slice(0, 7) : undefined);
      const listing = listingByPluginId.get(record.id);
      const extensionSummary = extensionSummaryByPluginId.get(record.id);
      return {
        ...data,
        updateStatus,
        ...(latestLabel ? { latestVersion: latestLabel } : {}),
        ...(listing ? { listing } : {}),
        ...(extensionSummary ? { extensionSummary } : {}),
      };
    }),
    restorableBuiltins,
    diagnostics: [
      ...outcome.diagnostics,
      ...marketplaceDeclarationDiagnostics,
      ...known.flatMap((record): PluginLoadOutcome["diagnostics"] =>
        record.lastRefreshFailure
          ? [
              {
                code: record.lastRefreshFailure.code,
                message: record.lastRefreshFailure.message,
                pluginId: record.id,
                severity: "error",
              },
            ]
          : [],
      ),
    ],
  };
}

export function enrichCachedClaudeMarketplaceIconsForOverview(
  options: ResolvePixCodePluginsOptions = {},
): void {
  const configResult = options.configResult ?? createConfig(options);
  const pluginStorageRoot =
    options.pluginStorageRoot ??
    getPluginStorageRoot(getCliStorageRoot(resolvePath(configResult.config.storage.dir)));
  // The icon is an optional display enhancement: the overview does not wait for the network; only the writeback phase enters the storage lock.
  void enrichCachedClaudeMarketplaceIcons(pluginStorageRoot, (write) =>
    withPluginStorageLock(pluginStorageRoot, write),
  );
}

export async function listPixCodePlugins(
  options: ListPixCodePluginsOptions = {},
): Promise<PluginLoadOutcome> {
  const outcome = await resolvePixCodePlugins(options);
  const { pluginStorageRoot } = await resolvePluginContext(options);
  return {
    ...outcome,
    // The user-visible name must be resolved from the marketplace listing; here it is passed to the CLI by full id,
    // No mixing of presentation metadata into the adapter's runtime PluginMetadata, nor guessing by bare name.
    pluginListingsById: loadPluginListingsById(pluginStorageRoot),
  };
}

function loadPluginListingsById(storageRoot: string): Record<string, PluginStoreListing> {
  const listings = new Map<string, PluginStoreListing>();

  // When there is no marketplace snapshot, bundled official definition is still a safe fallback for built-in plugin listings.
  for (const definition of OFFICIAL_PLUGIN_DEFINITIONS) {
    if (!definition.listing) continue;
    const listing = parseEntryStoreListing({ name: definition.name, ...definition.listing });
    if (listing) {
      listings.set(`${definition.name}@${PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE}`, listing);
    }
  }

  // Directory entries are related by full `${name}@${marketplace}`; plugins with the same name will not overwrite each other.
  for (const marketplace of loadKnownMarketplacesSync(storageRoot)) {
    const manifest = loadMarketplaceManifestSync(storageRoot, marketplace.id);
    for (const entry of manifest?.plugins ?? []) {
      if (entry.listing) listings.set(`${entry.name}@${marketplace.id}`, entry.listing);
    }
  }

  return Object.fromEntries(listings);
}

export const setPixCodePluginEnabled = pluginMutation(setPixCodePluginEnabledLocked);
async function setPixCodePluginEnabledLocked(
  options: SetPixCodePluginEnabledOptions,
): Promise<SetPixCodePluginEnabledResult> {
  const workingDirectory = resolve(options.workingDirectory ?? process.cwd());
  const configResult =
    options.configResult ??
    (await createConfigWithPluginMigrations({
      env: options.env,
      projectConfigPath: options.projectConfigPath,
      workingDirectory,
      skipUserConfig: options.skipUserConfig,
      userConfigPath: options.userConfigPath,
    }));
  const outcome = await resolvePixCodePlugins({
    ...options,
    configResult,
    workingDirectory,
  });
  const plugin = resolvePluginSelector(options.plugin, outcome.plugins);
  const patch = await updatePluginEnabledInFileConfig(
    resolvePluginConfigPath(options, configResult, workingDirectory),
    plugin.id,
    options.enabled,
  );

  return {
    enabled: patch.enabled,
    path: patch.path,
    plugin: {
      ...plugin,
      enabled: patch.enabled,
    },
  };
}

export const addPixCodePluginMarketplace = pluginMutation(addPixCodePluginMarketplaceLocked);
async function addPixCodePluginMarketplaceLocked(
  options: AddPixCodeMarketplaceOptions,
): Promise<PixCodeMarketplaceSummaryData> {
  const { pluginStorageRoot } = await resolvePluginContext(options);
  const source = applySparsePaths(
    await parseMarketplaceSourceInput(options.source),
    options.sparsePaths,
  );
  if (options.dryRun === true) {
    return {
      id: "dry-run",
      name: "dry-run",
      source: source as unknown as Record<string, unknown>,
      pluginCount: 0,
      isOfficial: false,
    };
  }
  const record = await addMarketplace({
    signal: options.abortSignal,
    source,
    storageRoot: pluginStorageRoot,
  });
  return toMarketplaceSummaryData(record);
}

export const removePixCodePluginMarketplace = pluginMutation(removePixCodePluginMarketplaceLocked);
async function removePixCodePluginMarketplaceLocked(
  options: RemovePixCodeMarketplaceOptions,
): Promise<void> {
  const { pluginStorageRoot } = await resolvePluginContext(options);
  await removeMarketplace({
    marketplace: options.marketplace,
    storageRoot: pluginStorageRoot,
  });
}

const updateMarketplaceWithLock = pluginMutation(updatePixCodePluginMarketplaceLocked);
export async function updatePixCodePluginMarketplace(
  options: UpdatePixCodeMarketplaceOptions,
): Promise<PixCodeMarketplaceUpdateData> {
  try {
    return await updateMarketplaceWithLock(options);
  } catch (error) {
    // Refresh the interface and return diagnostics to cancel; the lock access check may precede the market initialization, so it cannot be changed to throwing an error or writing to the default directory.
    if (!options.abortSignal?.aborted || options.abortSignal.reason !== error) throw error;
    return {
      marketplaces: [],
      diagnostics: [toMarketplaceRefreshDiagnostic(error, options.marketplace)],
    };
  }
}
async function updatePixCodePluginMarketplaceLocked(
  options: UpdatePixCodeMarketplaceOptions,
): Promise<PixCodeMarketplaceUpdateData> {
  const { configResult, pluginStorageRoot, workingDirectory } = await resolvePluginContext(options);
  await ensureDefaultPluginMarketplaces(pluginStorageRoot);
  const declared = resolveDeclaredMarketplaceSources({
    configResult,
  });
  const known = loadKnownMarketplacesSync(pluginStorageRoot);
  const knownById = new Map(known.map((record) => [record.id, record]));
  const targetIds = resolveMarketplaceRefreshTargetIds({
    declaredIds: declared.keys(),
    knownIds: knownById.keys(),
    marketplace: options.marketplace,
  });
  if (
    options.marketplace &&
    !knownById.has(options.marketplace) &&
    !declared.has(options.marketplace)
  ) {
    throw new Error(`Marketplace not found: ${options.marketplace}`);
  }

  const updated: KnownMarketplaceRecord[] = [];
  const declarationDiagnostics: PluginLoadOutcome["diagnostics"] = [];
  for (const marketplaceId of targetIds) {
    const declarationSource = declared.get(marketplaceId);
    const knownRecord = knownById.get(marketplaceId);
    if (
      options.marketplace &&
      declarationSource &&
      knownRecord &&
      !isDeepStrictEqual(knownRecord.source, declarationSource)
    ) {
      declarationDiagnostics.push(createMarketplaceSourceRepointDiagnostic(marketplaceId));
      continue;
    }
    if (declarationSource && !knownRecord) {
      try {
        updated.push(
          await addMarketplace({
            expectedId: marketplaceId,
            signal: options.abortSignal,
            source: declarationSource,
            storageRoot: pluginStorageRoot,
          }),
        );
      } catch (error) {
        declarationDiagnostics.push(toMarketplaceRefreshDiagnostic(error, marketplaceId));
      }
      continue;
    }
    updated.push(
      ...(await updateMarketplace({
        marketplace: marketplaceId,
        signal: options.abortSignal,
        storageRoot: pluginStorageRoot,
      })),
    );
  }

  // The map callback only takes the first parameter: the second parameter of toMarketplaceSummaryData is featured and cannot be connected to the index of the map.
  const records = loadKnownMarketplacesSync(pluginStorageRoot);
  const selectedFailures = records.flatMap((record): PluginLoadOutcome["diagnostics"] => {
    if (options.marketplace && record.id !== options.marketplace) return [];
    if (!record.lastRefreshFailure) return [];
    return [
      {
        code: record.lastRefreshFailure.code,
        message: record.lastRefreshFailure.message,
        pluginId: record.id,
        severity: "error",
      },
    ];
  });
  return {
    marketplaces: updated.map((record) => toMarketplaceSummaryData(record)),
    diagnostics: [...declarationDiagnostics, ...selectedFailures],
  };
}

export const installPixCodeMarketplacePlugin = pluginMutation(installPixCodeMarketplacePluginLocked);
async function installPixCodeMarketplacePluginLocked(
  options: InstallPixCodeMarketplacePluginOptions,
): Promise<PixCodePluginInstallData> {
  const { configResult, pluginStorageRoot, workingDirectory } = await resolvePluginContext(options);
  await ensureDefaultPluginMarketplaces(pluginStorageRoot);
  if (options.dryRun === true) {
    const declarationSource = resolveDeclaredMarketplaceSources({
      configResult,
    }).get(options.marketplace);
    const known = loadKnownMarketplacesSync(pluginStorageRoot).find(
      (record) => record.id === options.marketplace,
    );
    if (declarationSource && known && !isDeepStrictEqual(known.source, declarationSource)) {
      return {
        dependencyClosure: [],
        installedPlugins: [],
        diagnostics: [createMarketplaceSourceRepointDiagnostic(options.marketplace)],
      };
    }
    if (
      declarationSource &&
      (!known || !loadMarketplaceManifestSync(pluginStorageRoot, options.marketplace))
    ) {
      return {
        dependencyClosure: [],
        installedPlugins: [],
        diagnostics: (
          await validateMarketplaceSource({
            expectedId: options.marketplace,
            pluginName: options.pluginName,
            signal: options.abortSignal,
            source: declarationSource,
            storageRoot: pluginStorageRoot,
          })
        ).map(toPluginDiagnostic),
      };
    }
    return {
      dependencyClosure: [],
      installedPlugins: [],
      diagnostics: (
        await validateMarketplacePlugin({
          marketplace: options.marketplace,
          name: options.pluginName,
          storageRoot: pluginStorageRoot,
        })
      ).map(toPluginDiagnostic),
    };
  }
  const pluginId = `${options.pluginName}@${options.marketplace}`;
  const bundledEntry = loadMarketplaceManifestSync(
    pluginStorageRoot,
    options.marketplace,
  )?.plugins.find((entry) => entry.name === options.pluginName);
  const isSuppressedBundledOfficial =
    options.marketplace === PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE &&
    configResult.config.plugins.suppressedBuiltins.includes(pluginId) &&
    (bundledEntry?.source === "filesystem" || bundledEntry?.source === "sea");
  if (isSuppressedBundledOfficial) {
    // The filesystem/SEA entry of the built-in plug-in is just a Catalog pointer, not an ordinary Marketplace source.
    // Direct installation must reuse restore to avoid writing the same official cache into installed_plugins.json.
    // Otherwise uninstall/update will misidentify built-in assets as user-installed and break recovery semantics.
    // Installation and recovery belong to the same lock-holding operation; the core is reused and file locks are not acquired repeatedly.
    await restoreBuiltinPluginCore({ ...options, configResult, pluginId });
    const fresh = await resolvePluginContext({ ...options, configResult: undefined });
    const outcome = await resolvePixCodePlugins({
      ...options,
      configResult: fresh.configResult,
      pluginStorageRoot: fresh.pluginStorageRoot,
    });
    const restored = outcome.plugins.find((plugin) => plugin.id === pluginId);
    if (!restored) {
      return {
        dependencyClosure: [],
        installedPlugins: [],
        diagnostics: [
          toPluginDiagnostic({
            code: "plugin_not_found",
            message: `Bundled plugin could not be restored: ${pluginId}`,
            pluginId,
            severity: "error",
          }),
        ],
      };
    }
    const now = new Date().toISOString();
    return {
      dependencyClosure: [pluginId],
      installedPlugins: [
        toInstalledPluginData(
          {
            id: restored.id,
            name: restored.name,
            marketplace: restored.marketplace,
            version: restored.version ?? "",
            installPath: restored.rootPath,
            installedAt: now,
            updatedAt: now,
            scope: "user",
          },
          restored.enabled,
          restored,
        ),
      ],
      diagnostics: [],
    };
  }
  let installed: Awaited<ReturnType<typeof installMarketplacePlugin>>;
  try {
    await materializeDeclaredMarketplaceForExplicitAction({
      configResult,
      marketplaceId: options.marketplace,
      pluginStorageRoot,
      abortSignal: options.abortSignal,
      workingDirectory,
    });
    installed = await installMarketplacePlugin({
      signal: options.abortSignal,
      marketplace: options.marketplace,
      name: options.pluginName,
      // package/cache/installed record is the User inventory of the target Host;
      // The Workspace scope of the old protocol is reserved for compatibility only and cannot be changed. The Marketplace is enabled by default to write User config.
      // semantics. The installed record does not have a workspace identity and cannot be involved in Workspace configuration ownership.
      scope: "user",
      storageRoot: pluginStorageRoot,
    });
  } catch (error) {
    return {
      dependencyClosure: [],
      installedPlugins: [],
      diagnostics: [
        toMarketplaceInstallDiagnostic(error, `${options.pluginName}@${options.marketplace}`),
      ],
    };
  }
  if (options.marketplace === PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE) {
    // The official marketplace reuses the ID space of built-in plug-ins. If the CDN plug-in with the same name is reinstalled,
    // Clearing the history has built-in suppression, otherwise the runtime will still misjudge the existing installation as suppressed.
    for (const record of installed.installed) {
      await removeSuppressedBuiltinInFileConfig(configResult.sources.user.path, record.id);
    }
  }
  // Marketplace only manages Host User inventory; even if the old protocol caller passes in the workspace scope,
  // Even if the installation is enabled by default, it must also be written to the User config, and the Marketplace action cannot be turned into Workspace override.
  // Only works on ids that have not been explicitly declared in the user configuration (explicit choices such as reinstalling after deactivation will not be overwritten).
  const { enabledIds } = await enablePluginsByDefaultInFileConfig(
    configResult.sources.user.path,
    installed.installed.map((record) => record.id),
  );
  const enabledIdSet = new Set(enabledIds);
  // If it has been explicitly configured, its current enabled status will be used; this time, the default enable flag is set to true.
  const enabledById = (id: string): boolean =>
    enabledIdSet.has(id) || (configResult.config.plugins.enabledPlugins[id] ?? false);
  return {
    dependencyClosure: installed.closure,
    installedPlugins: installed.installed.map((record) =>
      toInstalledPluginData(record, enabledById(record.id)),
    ),
    diagnostics: [],
  };
}

export const uninstallPixCodeMarketplacePlugin = pluginMutation(
  async (
    options: UninstallPixCodeMarketplacePluginOptions,
  ): Promise<PixCodeInstalledPluginData | null> => {
    const { configResult, pluginSecretsPath, pluginStorageRoot, workingDirectory } =
      await resolvePluginContext(options);
    const pluginId = resolvePluginIdForMutation(options);

    // The official CDN marketplace shares the pixcode-plugins-official id space with the built-in plugins and its cache
    // Also located under official cache. If you look at runtime source="official" first, the existing
    // The CDN plug-in recorded in installed_plugins.json is misjudged as a built-in plug-in, and only suppression is written but the installation record is not deleted.
    // As a result, the UI remains installed forever and cannot be reinstalled. Persistent installation records are authoritative evidence of marketplace ownership.
    // It must be prioritized over runtime source classification; at the same time, any remaining error suppression must be cleared to allow the state to heal itself.
    const installedRecord = listInstalledPluginRecords(pluginStorageRoot).find(
      (record) => record.id === pluginId,
    );
    if (installedRecord) {
      const removed = await uninstallMarketplacePlugin({
        pluginId,
        // The uninstall semantics are complete clearing: unless the caller explicitly passes removeCache=false, the cache and data directory will be deleted together.
        removeCache: options.removeCache ?? true,
        keepData: options.keepData,
        storageRoot: pluginStorageRoot,
      });
      if (!removed) return null;
      await removePluginFromFileConfig(configResult.sources.user.path, removed.id);
      await removeSuppressedBuiltinInFileConfig(configResult.sources.user.path, removed.id);
      // Uninstalling is a complete cleanup: the user and all workspaces entries in the private files are deleted together.
      await removeStoredPluginSecrets(pluginSecretsPath, removed.id, "all");
      return toInstalledPluginData(removed, false);
    }

    // The built-in (official) plug-ins are not in installed_plugins.json and cannot be uninstalled through the marketplace.
    // Uninstallation only changes the Runtime suppression state and clears user data/config; the Catalog and immutable cache must be retained.
    // In this way, the details page can still read the components offline, and the recovery action does not rely on re-downloading or reconstructing the directory.
    const outcome = await resolvePixCodePlugins({
      ...options,
      configResult,
      pluginStorageRoot,
      workingDirectory,
    });
    const builtin = outcome.plugins.find(
      (plugin) => plugin.id === pluginId && plugin.source === "official",
    );
    if (builtin) {
      await addSuppressedBuiltinInFileConfig(configResult.sources.user.path, pluginId);
      // First clear enabledPlugins[id] and options[id] in user config, then delete the directory: the suppression mark is
      // The only source of truth (atom temp+rename is used for writing), even if subsequent deletion throws an error, resolve will skip and supplement the deletion next time.
      // Cache; placing config cleanup before deletion can ensure that "restoration starts from a clean state" even if the deletion fails midway.
      await removePluginFromFileConfig(configResult.sources.user.path, pluginId);
      await removeStoredPluginSecrets(pluginSecretsPath, pluginId, "all");
      // Do not delete the official cache: it is the same read-only asset required for details/restoration as the Marketplace Catalog.
      if (options.keepData !== true) {
        await rm(getPluginDataDir(pluginStorageRoot, pluginId), { force: true, recursive: true });
      }
      const now = new Date().toISOString();
      return toInstalledPluginData(
        {
          id: builtin.id,
          name: builtin.name,
          marketplace: builtin.marketplace,
          version: builtin.version ?? "",
          installPath: builtin.rootPath,
          installedAt: now,
          updatedAt: now,
          scope: "user",
        },
        false,
      );
    }

    return null;
  },
);

/**
 * `pixcode plugins update <plugin>`: First refresh the marketplace directory to which it belongs, and then reinstall according to the same entry.
 * cacheMarketplacePlugin overwrites existing installation records in place and retains installedAt; the enabled state will only
 * IDs that have not been explicitly declared in the user configuration are filled with default values, so the update will not change the switch selections the user has already made.
 */
export const updatePixCodeMarketplacePlugin = pluginMutation(updatePixCodeMarketplacePluginLocked);
async function updatePixCodeMarketplacePluginLocked(
  options: UpdatePixCodeMarketplacePluginOptions,
): Promise<PixCodePluginUpdateData> {
  const { pluginStorageRoot } = await resolvePluginContext(options);
  const record = listInstalledPluginRecords(pluginStorageRoot).find(
    (installed) => installed.id === options.pluginId,
  );
  if (!record) throw new Error(`Plugin not installed: ${options.pluginId}`);
  const refreshed = await updatePixCodePluginMarketplace({
    ...options,
    marketplace: record.marketplace,
  });
  const refreshErrors = refreshed.diagnostics.filter((item) => item.severity === "error");
  if (refreshErrors.length > 0) {
    return {
      dependencyClosure: [],
      installedPlugins: [],
      diagnostics: refreshErrors,
      previousVersion: record.version,
    };
  }
  const installed = await installPixCodeMarketplacePlugin({
    ...options,
    marketplace: record.marketplace,
    pluginName: record.name,
    scope: record.scope,
  });
  return { ...installed, previousVersion: record.version };
}

/** `pixcode plugins validate <path>`: Read-only verification of the local plugin directory or marketplace directory. */
export async function validatePixCodePluginPath(
  options: ValidatePixCodePluginPathOptions,
): Promise<PluginLoadOutcome["diagnostics"]> {
  const { pluginStorageRoot } = await resolvePluginContext(options);
  return (
    await validateLocalPluginPath({
      path: options.path,
      signal: options.abortSignal,
      storageRoot: pluginStorageRoot,
    })
  ).map(toPluginDiagnostic);
}

function applySparsePaths(
  source: MarketplaceSource,
  sparsePaths: string[] | undefined,
): MarketplaceSource {
  const paths = (sparsePaths ?? []).map((item) => item.trim()).filter((item) => item.length > 0);
  if (paths.length === 0) return source;
  if (source.source !== "git" && source.source !== "github") {
    throw new Error("--sparse only applies to git or GitHub marketplace sources");
  }
  return { ...source, sparsePaths: paths };
}

/**
 * Restore a locked-free core of a suppressed (uninstalled) built-in (official) plugin.
 *
 * The caller may already hold a storage lock for the same storageRoot (e.g. protocol install handler),
 * Therefore the core cannot acquire the promise-chain lock again; the public entry is then responsible for providing lock protection.
 */
async function restoreBuiltinPluginCore(options: RestoreBuiltinPluginOptions): Promise<void> {
  const pixcodeCuaPluginId = PIXCODE_CUA_OFFICIAL_PLUGIN_ID;
  if (
    options.pluginId === pixcodeCuaPluginId &&
    !isPixCodeCuaInternalFeatureEnabled(options.env ?? process.env)
  ) {
    // overview Although the recovery entry is hidden, protocol calls can still bypass the UI and write user configuration.
    // When the function switch is turned off, it fails before writing to disk, ensuring that both user configuration and plug-in cache remain zero trace.
    throw new Error("computer-use built-in plugin requires PIXCODE_CUA_PRODUCT_HELPER to be enabled");
  }
  const { configResult, pluginStorageRoot } = await resolvePluginContext(options);
  // When preparing to cancel or fail, the configuration cannot be changed first; seed is not filtered according to the suppressed state, and is submitted for recovery after success.
  options.pluginPreparation?.signal.throwIfAborted();
  options.pluginPreparation?.invalidate();
  await resolveOfficialPluginRoots({
    preparation: options.pluginPreparation,
    storageRoot: pluginStorageRoot,
  });
  options.pluginPreparation?.signal.throwIfAborted();
  await removeSuppressedBuiltinInFileConfig(configResult.sources.user.path, options.pluginId);
}

export const restoreBuiltinPlugin = pluginMutation(restoreBuiltinPluginCore);

export const configurePixCodePlugin = pluginMutation(configurePixCodePluginLocked);
async function configurePixCodePluginLocked(options: ConfigurePixCodePluginOptions): Promise<void> {
  const normalizedOptions = normalizePluginOptions(options.options);
  const clearOptionKeys = normalizePluginOptionKeys(options.clearOptionKeys);
  const { configResult, pluginSecretsPath, pluginStorageRoot, workingDirectory } =
    await resolvePluginContext(options);
  const outcome = await resolvePixCodePlugins({
    ...options,
    configResult,
    pluginStorageRoot,
    workingDirectory,
  });
  const plugin = resolvePluginSelector(options.pluginId, outcome.plugins);
  if (options.dryRun === true) return;
  await savePluginOptions({
    clearOptionKeys,
    configPath: resolvePluginConfigPath(options, configResult, workingDirectory),
    options: normalizedOptions,
    plugin,
    // The workspace configuration is always written in <workingDirectory>/.pixcode/config.json, and its baseDir is workingDirectory.
    scope:
      options.scope === "workspace"
        ? { kind: "workspace", root: workingDirectory }
        : { kind: "user" },
    secretsPath: pluginSecretsPath,
  });
}

/** Delete the Plugin configuration key of the specified scope and make the Workspace scope fall back to User. */
export const resetPixCodePluginConfig = pluginMutation(resetPixCodePluginConfigLocked);
async function resetPixCodePluginConfigLocked(
  options: ResetPixCodePluginConfigOptions,
): Promise<{ path: string; pluginId: string }> {
  const { configResult, pluginSecretsPath, workingDirectory } = await resolvePluginContext(options);
  const path = resolvePluginConfigPath(options, configResult, workingDirectory);
  if (options.scope === "workspace") {
    // "Restore inheritance" only removes the enable override of the Workspace. options is an independent configuration dimension,
    // Workspace options/secret cannot be erased due to user recovery switch inheritance (private files have the same semantics and are retained).
    await removePluginEnabledFromFileConfig(path, options.pluginId);
  } else {
    await removePluginFromFileConfig(path, options.pluginId);
    await removeStoredPluginSecrets(pluginSecretsPath, options.pluginId, { kind: "user" });
  }
  return { path, pluginId: options.pluginId };
}

export const validatePixCodePlugin = pluginMutation(validatePixCodePluginLocked);
async function validatePixCodePluginLocked(
  options: ValidatePixCodePluginOptions,
): Promise<PluginLoadOutcome["diagnostics"]> {
  const { pluginStorageRoot } = await resolvePluginContext(options);
  await ensureDefaultPluginMarketplaces(pluginStorageRoot);
  if (options.source) {
    try {
      const source = await parseMarketplaceSourceInput(options.source);
      return (
        await validateMarketplaceSource({
          source,
          storageRoot: pluginStorageRoot,
        })
      ).map(toPluginDiagnostic);
    } catch (error) {
      return [
        {
          code: "plugin_marketplace_invalid",
          message: error instanceof Error ? error.message : String(error),
          severity: "error",
        },
      ];
    }
  }
  if (options.marketplace && options.pluginName) {
    try {
      await ensureMarketplaceManifestAvailable({
        marketplace: options.marketplace,
        storageRoot: pluginStorageRoot,
      });
    } catch (error) {
      return [
        {
          code: "plugin_marketplace_invalid",
          message: error instanceof Error ? error.message : String(error),
          pluginId: `${options.pluginName}@${options.marketplace}`,
          severity: "error",
        },
      ];
    }
    return (
      await validateMarketplacePlugin({
        marketplace: options.marketplace,
        name: options.pluginName,
        storageRoot: pluginStorageRoot,
      })
    ).map(toPluginDiagnostic);
  }
  return [];
}

export async function describePixCodePlugin(
  options: DescribePixCodePluginOptions,
): Promise<DescribeMarketplacePluginResult> {
  const { pluginStorageRoot } = await resolvePluginContext(options);
  // Default market registration is done within a write lock by ensureMarketplaceManifestAvailable; the known list is no longer written lock-free here.
  return await describeMarketplacePlugin({
    marketplace: options.marketplace,
    name: options.pluginName,
    storageRoot: pluginStorageRoot,
    withWriteLock: (write) =>
      withPluginStorageLock(
        pluginStorageRoot,
        write,
        options.pluginStorageLock,
        options.abortSignal,
      ),
  });
}

async function resolvePluginContext(options: ResolvePixCodePluginsOptions): Promise<{
  configResult: ConfigResult;
  pluginSecretsPath: string;
  pluginStorageRoot: string;
  workingDirectory: string;
}> {
  const workingDirectory = resolve(options.workingDirectory ?? process.cwd());
  const configResult =
    options.configResult ??
    (await createConfigWithPluginMigrations({
      env: options.env,
      projectConfigPath: options.projectConfigPath,
      workingDirectory,
      skipUserConfig: options.skipUserConfig,
      userConfigPath: options.userConfigPath,
    }));
  const storageRoot = resolvePath(configResult.config.storage.dir);
  const pluginStorageRoot =
    options.pluginStorageRoot ?? getPluginStorageRoot(getCliStorageRoot(storageRoot));
  return {
    configResult,
    pluginSecretsPath: resolvePluginSecretsPath(pluginStorageRoot),
    pluginStorageRoot,
    workingDirectory,
  };
}

function resolveDeclaredMarketplaceSources(input: {
  configResult: ConfigResult;
}): Map<string, MarketplaceSource> {
  return new Map(
    Object.entries(input.configResult.config.plugins.extraKnownMarketplaces ?? {}).map(
      ([marketplaceId, declaration]) => {
        const baseDirectory = dirname(input.configResult.sources.plugins.paths.user);
        return [marketplaceId, resolveDeclaredMarketplaceSource(declaration.source, baseDirectory)];
      },
    ),
  );
}

function resolveDeclaredMarketplaceSource(
  source: ConfigResult["config"]["plugins"]["extraKnownMarketplaces"][string]["source"],
  baseDirectory: string,
): MarketplaceSource {
  // The relative path of User Marketplace is resolved according to the directory where User config is located; configuration reading does not touch the source.
  // Only explicit refresh/install will actually read, copy, or network.
  if (source.source === "file" || source.source === "directory") {
    return {
      ...source,
      path: isAbsolute(source.path) ? resolve(source.path) : resolve(baseDirectory, source.path),
    };
  }
  return source;
}

function resolveEffectiveMarketplaceRecords(input: {
  configResult: ConfigResult;
  known: KnownMarketplaceRecord[];
  workingDirectory: string;
}): Array<{ record: KnownMarketplaceRecord; useCachedManifest: boolean }> {
  const declared = resolveDeclaredMarketplaceSources(input);
  const knownIds = new Set(input.known.map((record) => record.id));
  const records = input.known.map((record) => {
    const declarationSource = declared.get(record.id);
    if (!declarationSource) return { record, useCachedManifest: true };
    if (isDeepStrictEqual(record.source, declarationSource)) {
      return { record, useCachedManifest: true };
    }
    // The official marketplace id is the Host reserved identity. Workspace declaration has the same id but different source
    // Only diagnostics can be generated, and the official cache projection cannot be replaced with an empty directory with pluginCount=0.
    if (isOfficialMarketplaceId(record.id)) {
      return { record, useCachedManifest: true };
    }
    return {
      record: createDeclaredMarketplaceRecord(record.id, declarationSource),
      useCachedManifest: false,
    };
  });
  for (const [marketplaceId, source] of declared) {
    if (knownIds.has(marketplaceId)) continue;
    if (isOfficialMarketplaceId(marketplaceId)) continue;
    records.push({
      record: createDeclaredMarketplaceRecord(marketplaceId, source),
      useCachedManifest: false,
    });
  }
  return records;
}

function resolveMarketplaceDeclarationDiagnostics(input: {
  configResult: ConfigResult;
  known: KnownMarketplaceRecord[];
  workingDirectory: string;
}): PluginLoadOutcome["diagnostics"] {
  const declared = resolveDeclaredMarketplaceSources(input);
  const knownById = new Map(input.known.map((record) => [record.id, record]));
  return [...declared.entries()].flatMap(([marketplaceId, source]) => {
    if (!isOfficialMarketplaceId(marketplaceId)) return [];
    const known = knownById.get(marketplaceId);
    if (known && isDeepStrictEqual(known.source, source)) return [];
    return [createReservedMarketplaceDeclarationDiagnostic(marketplaceId)];
  });
}

function createDeclaredMarketplaceRecord(
  marketplaceId: string,
  source: MarketplaceSource,
): KnownMarketplaceRecord {
  return {
    id: marketplaceId,
    source,
    name: marketplaceId,
    addedAt: "",
    pluginCount: 0,
  };
}

async function materializeDeclaredMarketplaceForExplicitAction(input: {
  abortSignal?: AbortSignal;
  configResult: ConfigResult;
  marketplaceId: string;
  pluginStorageRoot: string;
  workingDirectory: string;
}): Promise<void> {
  const source = resolveDeclaredMarketplaceSources(input).get(input.marketplaceId);
  if (!source) return;
  const known = loadKnownMarketplacesSync(input.pluginStorageRoot).find(
    (record) => record.id === input.marketplaceId,
  );
  if (known && !isDeepStrictEqual(known.source, source)) {
    throw new MarketplaceSourceRepointError(
      createMarketplaceSourceRepointDiagnostic(input.marketplaceId).message,
    );
  }
  if (known && loadMarketplaceManifestSync(input.pluginStorageRoot, input.marketplaceId)) {
    return;
  }
  await addMarketplace({
    expectedId: input.marketplaceId,
    signal: input.abortSignal,
    source,
    storageRoot: input.pluginStorageRoot,
  });
}

function resolvePluginSelector(selector: string, plugins: PluginMetadata[]): PluginMetadata {
  const normalized = selector.trim();
  const exact = plugins.find((plugin) => plugin.id === normalized);
  if (exact) return exact;

  const nameMatches = plugins.filter((plugin) => plugin.name === normalized);
  if (nameMatches.length === 1 && nameMatches[0]) return nameMatches[0];
  if (nameMatches.length > 1) {
    throw new Error(`Plugin name is ambiguous, use full plugin id: ${normalized}`);
  }
  throw new Error(`Plugin not found: ${normalized}`);
}

function toMarketplaceSummaryData(
  record: KnownMarketplaceRecord,
  featured?: string[],
  pluginCount?: number,
): PixCodeMarketplaceSummaryData {
  return {
    id: record.id,
    name: record.name,
    source: record.source as unknown as Record<string, unknown>,
    ...(record.description ? { description: record.description } : {}),
    ...(record.lastUpdated ? { lastUpdated: record.lastUpdated } : {}),
    pluginCount: pluginCount ?? record.pluginCount,
    isOfficial: isOfficialMarketplaceId(record.id),
    ...(record.lastRefreshFailure
      ? {
          refreshFailure: {
            code: record.lastRefreshFailure.code,
            failedAt: record.lastRefreshFailure.failedAt,
            message: record.lastRefreshFailure.message,
          },
        }
      : {}),
    ...(featured && featured.length > 0 ? { featured } : {}),
  };
}

function toAvailablePluginData(
  entry: PluginMarketplaceEntry,
  marketplace: string,
  installedIds: ReadonlySet<string>,
): PixCodeAvailablePluginData {
  const id = `${entry.name}@${marketplace}`;
  // Read from the original entry: The cached directory of the old version does not need to be migrated, and can be read in the next overview.
  const extensionSummary = parseEntryExtensionSummary(entry.raw);
  return {
    id,
    name: entry.name,
    marketplace,
    ...(entry.description ? { description: entry.description } : {}),
    ...(entry.version ? { version: entry.version } : {}),
    installed: installedIds.has(id),
    componentTypes: inferComponentTypes(entry.raw),
    ...(entry.listing ? { listing: entry.listing } : {}),
    ...(extensionSummary ? { extensionSummary } : {}),
  };
}

function toInstalledPluginData(
  record: InstalledPluginRecord,
  enabled: boolean,
  loaded?: PluginMetadata,
): PixCodeInstalledPluginData {
  return {
    id: record.id,
    name: record.name,
    marketplace: record.marketplace,
    ...((loaded?.description ?? undefined) ? { description: loaded?.description } : {}),
    version: loaded?.version ?? record.version,
    enabled,
    scope: record.scope,
    installPath: record.installPath,
    installedAt: record.installedAt,
    componentTypes: loaded ? inferComponentTypesFromMetadata(loaded) : undefined,
    ...(loaded ? { hookDetails: loaded.hookDetails } : {}),
  };
}

/** Component types that can only be self-reported by directory entries (docs/plugins/plugin-publishing.md §4.2). */
const CATALOG_CLAIMED_COMPONENT_TYPES = ["ui", "extension"] as const;

function inferComponentTypes(raw: Record<string, unknown>): string[] {
  const types: string[] = [];
  if ("agents" in raw) types.push("agent");
  if ("commands" in raw) types.push("command");
  if ("skills" in raw) types.push("skill");
  if ("hooks" in raw) types.push("hook");
  if ("mcpServers" in raw) types.push("mcp");
  if ("lspServers" in raw) types.push("lsp");
  // The ui/extension self-reported by the directory is just a pre-installation promotion, and the actual list shall prevail after installation; the CLI only transparently transmits it and does not judge compatibility.
  for (const claimed of CATALOG_CLAIMED_COMPONENT_TYPES) {
    if (Array.isArray(raw.componentTypes) && raw.componentTypes.includes(claimed)) {
      types.push(claimed);
    }
  }
  return types;
}

function inferComponentTypesFromMetadata(plugin: PluginMetadata): string[] {
  const types: string[] = [];
  // The agent is enumerated from the agreed directory and does not necessarily appear in the manifest; only looking at the manifest will cause the installed list to miss the sub-agent capabilities.
  if (plugin.components.some((group) => group.kind === "agent" && group.items.length > 0)) {
    types.push("agent");
  }
  if (plugin.commandRootCount > 0) types.push("command");
  if (plugin.skillRootCount > 0 || plugin.skillCount > 0) types.push("skill");
  if (plugin.declaredMcpServerNames.length > 0 || plugin.mcpServerNames.length > 0) {
    types.push("mcp");
  }
  if (plugin.hookDetails.length > 0) types.push("hook");
  if (plugin.uiSurfaces?.length) types.push("ui");
  return types;
}

function resolvePluginIdForMutation(options: UninstallPixCodeMarketplacePluginOptions): string {
  if (options.pluginId) return options.pluginId;
  if (options.pluginName && options.marketplace) {
    return `${options.pluginName}@${options.marketplace}`;
  }
  throw new Error("pluginId or pluginName + marketplace is required");
}

function normalizePluginOptions(
  options: Record<string, unknown>,
): Record<string, string | number | boolean> {
  const result: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(options)) {
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      result[key] = value;
    }
  }
  return result;
}

function normalizePluginOptionKeys(keys: string[] | undefined): string[] {
  return [...new Set((keys ?? []).map((key) => key.trim()).filter((key) => key.length > 0))];
}

function resolvePluginConfigPath(
  options: ResolvePixCodePluginsOptions & { scope?: "user" | "workspace" },
  configResult: ConfigResult,
  workingDirectory: string,
): string {
  if (options.scope !== "workspace") {
    return configResult.sources.user.path;
  }

  // Workspace Plugin configuration is fixed in the current `<workspace>/.pixcode/config.json`. Nested workspaces
  // It is possible to discover the warehouse root and its own configuration at the same time. The reading end innermost takes priority; the writing end must also lock the current
  // workspace, the first outermost file of project discovery cannot be used.
  const workspaceConfigPath = join(workingDirectory, ".pixcode", "config.json");
  const projectConfigPaths = [
    ...(options.projectConfigPath ? [options.projectConfigPath] : []),
    ...configResult.sources.project.paths,
  ];
  const existingWorkspaceConfig = projectConfigPaths.find(
    (path) =>
      normalizePluginConfigPathForComparison(path) ===
      normalizePluginConfigPathForComparison(workspaceConfigPath),
  );
  if (existingWorkspaceConfig) return existingWorkspaceConfig;
  return workspaceConfigPath;
}

export function isWorkspacePluginConfigPath(
  path: string,
  platform: NodeJS.Platform = process.platform,
): boolean {
  if (platform === "win32") {
    return (
      win32.basename(path).toLowerCase() === "config.json" &&
      win32.basename(win32.dirname(path)).toLowerCase() === ".pixcode"
    );
  }
  return basename(path) === "config.json" && basename(dirname(path)) === ".pixcode";
}

export function resolveMarketplaceRefreshTargetIds(input: {
  declaredIds: Iterable<string>;
  knownIds: Iterable<string>;
  marketplace?: string;
}): string[] {
  if (input.marketplace) return [input.marketplace];
  // refresh-all only refreshes the Host known records that have been materialized; project declarations must be explicitly materialized one by one.
  // Avoid a full refresh from writing any Workspace declaration into the global marketplace state.
  return [...new Set(input.knownIds)];
}

function createMarketplaceSourceRepointDiagnostic(
  marketplaceId: string,
): PluginLoadOutcome["diagnostics"][number] {
  return {
    code: "plugin_marketplace_invalid",
    message:
      `Workspace marketplace declaration "${marketplaceId}" conflicts with an existing Host source. ` +
      "Remove the existing marketplace or use a different marketplace id before materializing it.",
    pluginId: marketplaceId,
    severity: "error",
  };
}

function createReservedMarketplaceDeclarationDiagnostic(
  marketplaceId: string,
): PluginLoadOutcome["diagnostics"][number] {
  return {
    code: "plugin_marketplace_declaration_reserved",
    message:
      `Workspace marketplace declaration "${marketplaceId}" uses a reserved official id and was ignored. ` +
      "Use a different marketplace id for project declarations.",
    pluginId: marketplaceId,
    severity: "warning",
  };
}

class MarketplaceSourceRepointError extends Error {}

function toPluginDiagnostic(diagnostic: {
  code: string;
  message: string;
  pluginId?: string;
  severity: "warning" | "error";
}): PluginLoadOutcome["diagnostics"][number] {
  return {
    code: diagnostic.code as PluginLoadOutcome["diagnostics"][number]["code"],
    message: diagnostic.message,
    ...(diagnostic.pluginId ? { pluginId: diagnostic.pluginId } : {}),
    severity: diagnostic.severity,
  };
}

function toMarketplaceInstallDiagnostic(
  error: unknown,
  pluginId: string,
): PluginLoadOutcome["diagnostics"][number] {
  const message = error instanceof Error ? error.message : String(error);
  if (error instanceof MarketplaceSourceRepointError) {
    return toPluginDiagnostic({
      code: "plugin_marketplace_invalid",
      message,
      pluginId,
      severity: "error",
    });
  }
  const sourceCode = getPluginSourceDiagnosticCode(error);
  if (sourceCode) {
    return toPluginDiagnostic({
      code: sourceCode,
      message,
      pluginId,
      severity: "error",
    });
  }
  if (message.startsWith("Plugin not found:")) {
    return toPluginDiagnostic({
      code: "plugin_not_found",
      message,
      pluginId,
      severity: "error",
    });
  }
  if (message.includes("Cross-marketplace dependency")) {
    return toPluginDiagnostic({
      code: "plugin_dependency_cross_marketplace",
      message,
      pluginId,
      severity: "error",
    });
  }
  if (message.includes("dependency cycle")) {
    return toPluginDiagnostic({
      code: "plugin_dependency_cycle",
      message,
      pluginId,
      severity: "error",
    });
  }
  if (
    message.includes("Dependency not found") ||
    message.includes("Marketplace not found for dependency")
  ) {
    return toPluginDiagnostic({
      code: "plugin_dependency_missing",
      message,
      pluginId,
      severity: "error",
    });
  }
  if (message.includes("source is recognized but not supported")) {
    return toPluginDiagnostic({
      code: "plugin_marketplace_source_unsupported",
      message,
      pluginId,
      severity: "error",
    });
  }
  return toPluginDiagnostic({
    code: "plugin_marketplace_invalid",
    message,
    pluginId,
    severity: "error",
  });
}

function toMarketplaceRefreshDiagnostic(
  error: unknown,
  marketplaceId?: string,
): PluginLoadOutcome["diagnostics"][number] {
  const message = error instanceof Error ? error.message : String(error);
  return toPluginDiagnostic({
    code: getPluginSourceDiagnosticCode(error) ?? "plugin_marketplace_invalid",
    message,
    pluginId: marketplaceId,
    severity: "error",
  });
}
