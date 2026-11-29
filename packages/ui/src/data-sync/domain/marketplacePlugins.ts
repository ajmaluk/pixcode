import type {
  DataSyncBlockedReason,
  DataSyncListItem,
  PixCodeInstalledPluginSummary,
  PixCodePluginInfo,
  PixCodePluginMarketplaceSummary,
  PixCodePluginsOverviewResult,
} from "@pixcode/shared";

/**
 * Pure mapping of marketplace plug-in categories (docs/remote/data-sync.md "plug-ins · marketplace plug-ins").
 * Both ends use the same set of rules to project the plug-in management overview into data synchronization entries, and the comparison is handed over to compare.ts.
 */

/** How the marketplace source is prepared on the target side. */
export type MarketplaceSourcePlan =
  /**Official marketplace: Both ends exist by default, no add is required (official IDs are not allowed to be added by users). */
  | { kind: "official" }
  /** Network source (github/git/url): add directly on the target side. */
  | { kind: "network"; input: string }
  /** Local directory source of Personal Source (file / directory / settings): first mirror to the target and then add. */
  | { kind: "mirror"; source: Record<string, unknown> }
  | { kind: "unsupported" };

const MIRROR_SOURCE_KINDS = new Set(["file", "directory", "settings"]);

function readTrimmed(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

/** The same source serialization as the old plug-in synchronization pop-up window: github takes `repo[#ref]`, git takes `url[#ref]`, and url takes `url`. */
export function resolveMarketplaceSourcePlan(
  marketplace: PixCodePluginMarketplaceSummary,
): MarketplaceSourcePlan {
  if (marketplace.isOfficial) return { kind: "official" };
  const source = marketplace.source;
  const kind = readTrimmed(source.source) ?? "";
  const ref = readTrimmed(source.ref);
  const refSuffix = ref ? `#${ref}` : "";
  const repo = readTrimmed(source.repo);
  const url = readTrimmed(source.url);
  if (kind === "github" && repo) return { kind: "network", input: `${repo}${refSuffix}` };
  if (kind === "git" && url) return { kind: "network", input: `${url}${refSuffix}` };
  if (kind === "url" && url) return { kind: "network", input: url };
  if (MIRROR_SOURCE_KINDS.has(kind)) return { kind: "mirror", source };
  return { kind: "unsupported" };
}

export function marketplacePluginKey(pluginId: string): string {
  return pluginId.trim().toLowerCase();
}

export interface UserMarketplacePlugin {
  installed: PixCodeInstalledPluginSummary;
  info?: PixCodePluginInfo;
  /** undefined means that the marketplace (Orphaned Installed Plugin) does not exist on this end. */
  marketplace?: PixCodePluginMarketplaceSummary;
}

/**
 * The marketplace plug-in under the User scope on this end: only take the installation record of the user scope;
 * Those whose source is official in listPlugins (Builtin Plugin, plug-ins that come with the official resource package) are not listed.
 */
export function selectUserMarketplacePlugins(
  overview: PixCodePluginsOverviewResult,
  plugins: readonly PixCodePluginInfo[],
): UserMarketplacePlugin[] {
  const infoById = new Map(plugins.map((plugin) => [plugin.id, plugin]));
  const marketplaceById = new Map(overview.marketplaces.map((item) => [item.id, item]));
  return overview.installedPlugins.flatMap((installed) => {
    if (installed.scope !== "user") return [];
    const info = infoById.get(installed.id);
    if (info?.source === "official") return [];
    const marketplace = marketplaceById.get(installed.marketplace);
    return [{ installed, ...(info ? { info } : {}), ...(marketplace ? { marketplace } : {}) }];
  });
}

function resolveExportBlockedReason(
  plugin: UserMarketplacePlugin,
  mirrorBlocked: ReadonlySet<string>,
): DataSyncBlockedReason | undefined {
  if (!plugin.marketplace) return "source-removed";
  const plan = resolveMarketplaceSourcePlan(plugin.marketplace);
  if (plan.kind === "unsupported") return "unsupported-source";
  if (mirrorBlocked.has(plugin.installed.id)) return "cross-marketplace-dependency";
  return undefined;
}

/**
 * Projected into data synchronization entries: only compare by version; `latestVersion` takes the version of the plug-in in the catalog of the end,
 * When acting as a target, it determines whether it can be "updated" (the version cannot be specified, only the latest version currently available from the source can be installed).
 */
export function buildMarketplacePluginSyncItems(params: {
  overview: PixCodePluginsOverviewResult;
  plugins: readonly UserMarketplacePlugin[];
  /** The ID of the plug-in that the mirror preflight determines cannot be mirrored. */
  mirrorBlocked: ReadonlySet<string>;
}): DataSyncListItem[] {
  const catalogVersionById = new Map(
    params.overview.availablePlugins.map((plugin) => [plugin.id, plugin.version]),
  );
  return params.plugins.map((plugin) => {
    const { installed } = plugin;
    const description = [installed.marketplace, installed.description ?? plugin.info?.description]
      .filter(Boolean)
      .join(" · ");
    const latestVersion = catalogVersionById.get(installed.id);
    const exportBlockedReason = resolveExportBlockedReason(plugin, params.mirrorBlocked);
    return {
      key: marketplacePluginKey(installed.id),
      name: installed.name,
      pluginId: installed.id,
      description,
      ...(installed.version ? { version: installed.version } : {}),
      versionOnly: true,
      ...(latestVersion ? { latestVersion } : {}),
      enabled: installed.enabled,
      ...(exportBlockedReason ? { exportBlockedReason } : {}),
    };
  });
}

/** Plug-ins from local directory sources are grouped by marketplace for image pre-checking and image export. */
export function groupMirrorMarketplacePlugins(
  plugins: readonly UserMarketplacePlugin[],
): Map<string, { source: Record<string, unknown>; plugins: UserMarketplacePlugin[] }> {
  const groups = new Map<
    string,
    { source: Record<string, unknown>; plugins: UserMarketplacePlugin[] }
  >();
  for (const plugin of plugins) {
    if (!plugin.marketplace) continue;
    const plan = resolveMarketplaceSourcePlan(plugin.marketplace);
    if (plan.kind !== "mirror") continue;
    const group = groups.get(plugin.marketplace.id) ?? { source: plan.source, plugins: [] };
    group.plugins.push(plugin);
    groups.set(plugin.marketplace.id, group);
  }
  return groups;
}
