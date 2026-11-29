import type {
  OAuthProviderId,
  PluginStoreModeOrder,
  PixCodeAvailablePluginSummary,
  PixCodeInstalledPluginSummary,
  PixCodePluginInfo,
  PixCodePluginMarketplaceSummary,
  PixCodePluginStoreListing,
  PixCodePluginStoreRegion,
} from "@pixcode/shared";
import {
  sortPluginStoreEntries,
  compareDocumentPluginPriority,
  resolvePluginStoreCategory as resolveStoreCategory,
  FALLBACK_PLUGIN_STORE_CATEGORY as FALLBACK_CATEGORY,
  formatCanonicalPluginName,
  isPublicStoreMarketplaceId,
  resolveLocalizedText,
  resolvePluginDisplayName,
  PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE_ID,
} from "@pixcode/shared";
import { isExtensionEngineCompatible } from "@pixcode/shared/extension-host";
import { DEFAULT_MARKETPLACE_ID } from "@/settings/recommendedPlugins.js";
import { pluginSearchMatches } from "@/settings/pluginSearch.js";

export {
  formatCanonicalPluginName,
  resolveLocalizedText,
  resolvePluginDisplayName,
} from "@pixcode/shared";

export { isPublicStoreMarketplaceId };
export { isTrustedImageUrl } from "@/lib/trustedImageUrl.js";

/**
 * Allows falling back on parsing listings from directory entries only if the name is unique.
 * The old payload of the capability protocol may not have a pluginId; when plugins with the same name coexist, continue to join by their bare names.
 * The brand and icon of the third-party entry will be mistakenly linked to another marketplace, and it is more reliable to safely downgrade it to a slug.
 */
export function resolveUniquePluginListingByName(
  plugins: readonly Pick<PixCodeAvailablePluginSummary, "name" | "listing">[],
  name: string,
): PixCodePluginStoreListing | undefined {
  const normalizedName = name.trim().toLocaleLowerCase();
  let match: PixCodePluginStoreListing | undefined;
  let count = 0;
  for (const plugin of plugins) {
    if (plugin.name.trim().toLocaleLowerCase() !== normalizedName) continue;
    count += 1;
    match = plugin.listing;
  }
  return count === 1 ? match : undefined;
}

/**
 * Store entry: Combine the overview directory entry (listing/installation state), runtime plug-in information (enabled state/component) with
 * Installed records (update logo/install time) are joined by id into a UI single view model.
 */
export interface StorePluginItem {
  id: string;
  name: string;
  marketplace: string;
  installed: boolean;
  /** Uninstalled built-in plug-ins (recoverable): Install button and go to restoreBuiltin. */
  restorable: boolean;
  /** Installed but the original marketplace has been removed; can still be run and managed, but cannot be updated. */
  orphaned: boolean;
  listing?: PixCodePluginStoreListing;
  summary?: PixCodeAvailablePluginSummary;
  /** Runtime information (only found for installed plugins): enabled state, components, manifest fallback fields. */
  info?: PixCodePluginInfo;
  installedMeta?: PixCodeInstalledPluginSummary;
}

// The market and right recommendation sharing are determined by the busyness of the plug-in to avoid disabling the entire recommendation list when installing a plug-in.
export function isItemBusy(
  item: StorePluginItem,
  actions: { activeOperations: ReadonlyArray<{ id: string }>; togglingPluginId: string | null },
): boolean {
  return (
    actions.activeOperations.some(
      (operation) => operation.id === `plugin:install:${item.name}@${item.marketplace}`,
    ) ||
    actions.activeOperations.some((operation) => operation.id === `plugin:restore:${item.id}`) ||
    actions.activeOperations.some((operation) => operation.id === `plugin:uninstall:${item.id}`) ||
    actions.activeOperations.some((operation) => operation.id === `plugin:update:${item.id}`) ||
    actions.activeOperations.some(
      (operation) => operation.id === `plugin:reset-config:${item.id}`,
    ) ||
    // Saving the configuration is also the same as the plug-in write operation; if you miss it, it will be restored to default, and updates can be clicked during save.
    actions.activeOperations.some((operation) => operation.id === `plugin:configure:${item.id}`) ||
    actions.togglingPluginId === item.id
  );
}

export type PluginUpdateStatus = NonNullable<PixCodeInstalledPluginSummary["updateStatus"]>;

export function isPluginUpdatePending(
  updateStatus: PluginUpdateStatus | undefined,
): updateStatus is Exclude<PluginUpdateStatus, "none"> {
  return updateStatus === "update-available" || updateStatus === "version-changed";
}

/**
 * The version in the directory has extensions, and the plug-in API version of this app cannot run it (docs/plugins/plugin-publishing.md §3.2, §4.3).
 * The same judgment is made when using the extension process to load the manifest; if the range writing method is not recognized, it is also considered incompatible (the new version of the App may recognize it).
 * If there is no extension summary (no extension, or the old CLI does not provide it), it will not be blocked. After installation, the extension process will determine "version incompatibility".
 */
export function isExtensionIncompatible(
  listing: Pick<PixCodePluginStoreListing, "extensionSummary"> | undefined,
): boolean {
  const range = listing?.extensionSummary?.engines.pixcode;
  return range !== undefined && !isExtensionEngineCompatible(range);
}

/** If the items are not installed, you must update PixCode before they can be installed. Cards, detail page buttons and handleInstall share this judgment. */
export function isStoreItemInstallBlocked(
  item: Pick<StorePluginItem, "installed" | "restorable" | "listing">,
): boolean {
  return !item.installed && !item.restorable && isExtensionIncompatible(item.listing);
}

/**
 * The CLI only reports updates based on version numbers; the App does not prompt for updates when the latest version of the directory is incompatible (§4.3).
 * The listing of installed plugins comes from the latest version of the directory entry, so what you see here is the latest version of the extended summary.
 */
export function hasInstallableUpdate(
  summary: Pick<PixCodeInstalledPluginSummary, "updateStatus" | "listing"> | undefined,
): boolean {
  return isPluginUpdatePending(summary?.updateStatus) && !isExtensionIncompatible(summary?.listing);
}

/**
 * Orphaned plug-ins may retain the updateStatus before deleting the source; if each entry only determines the cache status,
 * The details page will still display the update button even if updates are disabled in the menu. The update capability must satisfy both "the source exists" and "there are updates that can be installed".
 */
export function canUpdatePluginItem(
  item: Pick<StorePluginItem, "installedMeta" | "orphaned"> | null | undefined,
): boolean {
  return Boolean(item && !item.orphaned && hasInstallableUpdate(item.installedMeta));
}

/**
 * "Update all" reads the store in each round to determine whether it still needs to be updated: updateStatus will not change to none until loadInto ends.
 * When an inline update has been issued but has not ended, it can only be identified by activeOperations, otherwise the same plugin will concurrently issue plugins/update twice.
 */
export function needsPluginUpdate(
  state: {
    installedPlugins: readonly Pick<
      PixCodeInstalledPluginSummary,
      "id" | "updateStatus" | "listing"
    >[];
    activeOperations: readonly { id: string }[];
  },
  pluginId: string,
): boolean {
  if (state.activeOperations.some((operation) => operation.id === `plugin:update:${pluginId}`)) {
    return false;
  }
  return hasInstallableUpdate(state.installedPlugins.find((plugin) => plugin.id === pluginId));
}

/**
 * "Update all": Wait for single plug-in updates one by one. A single failure (including an error) will not interrupt subsequent plug-ins.
 * Current status of guard reading store: Batch takes a long time, during which the user may switch Scope or update a plug-in in the row first.
 * The context change is aborted and does not count towards the one completed during the switch (runWorkspaceOperation returns false at this point, but may have been dropped).
 */
export async function updatePluginsSerially(
  pluginIds: readonly string[],
  update: (pluginId: string) => Promise<boolean>,
  guard: { isCurrent: () => boolean; needsUpdate: (pluginId: string) => boolean },
): Promise<{ succeeded: string[]; failed: string[]; aborted: boolean }> {
  const succeeded: string[] = [];
  const failed: string[] = [];
  for (const pluginId of pluginIds) {
    if (!guard.isCurrent()) return { succeeded, failed, aborted: true };
    if (!guard.needsUpdate(pluginId)) continue;
    const ok = await update(pluginId).catch(() => false);
    if (!guard.isCurrent()) return { succeeded, failed, aborted: true };
    (ok ? succeeded : failed).push(pluginId);
  }
  return { succeeded, failed, aborted: false };
}

export function resolveLocalizedList(
  locale: string,
  base: string[] | undefined,
  i18n: Record<string, string[]> | undefined,
): string[] | undefined {
  if (i18n) {
    const exact = i18n[locale];
    if (exact && exact.length > 0) return exact;
    const language = locale.split("-")[0];
    if (language) {
      const match = Object.entries(i18n).find(([key]) => key.split("-")[0] === language);
      if (match?.[1] && match[1].length > 0) return match[1];
    }
  }
  return base && base.length > 0 ? base : undefined;
}

export function formatCanonicalMarketplaceName(name: string, locale: string): string {
  return formatCanonicalPluginName(name, locale);
}

export function resolveItemDisplayName(item: StorePluginItem, locale: string): string {
  return resolvePluginDisplayName(item, locale);
}

export function resolveItemDescription(item: StorePluginItem, locale: string): string | undefined {
  const base =
    item.summary?.description ?? item.info?.description ?? item.installedMeta?.description;
  return resolveLocalizedText(locale, base, item.listing?.descriptionI18n);
}

/** Management lists and stores reuse display information associated with complete IDs to avoid English manifests bypassing localization. */
export function resolveManagedPluginDisplay(
  plugin: PixCodePluginInfo,
  item: StorePluginItem | undefined,
  locale: string,
): { name: string; description: string | undefined } {
  const matchingItem = item?.id === plugin.id ? item : undefined;
  return {
    name: resolvePluginDisplayName(matchingItem ?? plugin, locale),
    description: matchingItem ? resolveItemDescription(matchingItem, locale) : plugin.description,
  };
}

/** i18n mappings for known classes; unknown classes are displayed as-is. Uncategorized → "other" block (last). */
export const KNOWN_CATEGORY_LABEL_IDS: Record<string, string> = {
  "developer-tools": "settings.plugins.store.category.developerTools",
  productivity: "settings.plugins.store.category.productivity",
  utilities: "settings.plugins.store.category.utilities",
  legal: "settings.plugins.store.category.legal",
  template: "settings.plugins.store.category.template",
  finance: "settings.plugins.store.category.finance",
  other: "settings.plugins.store.category.other",
};

export {
  resolvePluginStoreCategory as resolveStoreCategory,
  FALLBACK_PLUGIN_STORE_CATEGORY as FALLBACK_CATEGORY,
  PLUGIN_STORE_CATEGORY_ORDER as KNOWN_CATEGORY_ORDER,
} from "@pixcode/shared";

export interface StoreCategoryGroup {
  category: string;
  items: StorePluginItem[];
}

export type PluginStoreSegment = "public" | "community" | "personal";

export function resolvePluginStoreSegment(item: StorePluginItem): PluginStoreSegment {
  if (!isPublicStoreMarketplaceId(item.marketplace)) return "personal";
  return item.listing?.publisherType === "community" ? "community" : "public";
}

export function isUiPluginItem(item: StorePluginItem): boolean {
  // Installed manifests take precedence over catalog promotions; disabling still preserves verified surface metadata.
  if (item.info) return Boolean(item.info.uiSurfaces?.length);
  return Boolean(
    (item.installedMeta?.componentTypes ?? item.summary?.componentTypes)?.includes("ui"),
  );
}

/** Market grouping of individual segments: marketplace is the sort key and title is the display name. */
export interface PersonalMarketplaceGroup {
  marketplace: string;
  title: string;
  items: StorePluginItem[];
}

const OFFICIAL_MARKETPLACE_ORDER = [
  PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE_ID,
  DEFAULT_MARKETPLACE_ID,
] as const;

/**
 * Market source management sorting: official sources are fixed at the top; custom sources are in descending order according to the latest refresh time, and those that have not been refreshed are at the bottom.
 * At the same time, localized names are used to ensure stability and avoid market source order drifting with the persistence array history.
 */
export function sortMarketplaceSources(
  marketplaces: readonly PixCodePluginMarketplaceSummary[],
  locale: string,
): PixCodePluginMarketplaceSummary[] {
  const officialRank = new Map(OFFICIAL_MARKETPLACE_ORDER.map((id, index) => [id, index]));
  return marketplaces.toSorted((left, right) => {
    const leftRank = officialRank.get(left.id);
    const rightRank = officialRank.get(right.id);
    if (leftRank !== undefined || rightRank !== undefined) {
      if (leftRank === undefined) return 1;
      if (rightRank === undefined) return -1;
      return leftRank - rightRank;
    }

    const leftAt = left.lastUpdated ?? "";
    const rightAt = right.lastUpdated ?? "";
    if (leftAt !== rightAt) return rightAt.localeCompare(leftAt);
    const byName = left.name.localeCompare(right.name, locale);
    return byName !== 0 ? byName : left.id.localeCompare(right.id, locale);
  });
}

/**
 * Personal segment market grouping sorting: in reverse order by lastUpdated - the most recently refreshed/added market is at the top,
 * You can see it at first glance when the user is successfully added; there is no lastUpdated (the official seed has not been refreshed) at the bottom.
 * If they are both engraved or missing, press the displayed name in alphabetical order to stabilize the bottom. The lexicographic order of ISO time strings is time order.
 */
export function sortPersonalMarketplaceGroups(
  groups: PersonalMarketplaceGroup[],
  marketplaces: readonly PixCodePluginMarketplaceSummary[],
  locale: string,
): PersonalMarketplaceGroup[] {
  const lastUpdatedById = new Map(
    marketplaces.flatMap((marketplace) =>
      marketplace.lastUpdated ? ([[marketplace.id, marketplace.lastUpdated]] as const) : [],
    ),
  );
  return groups.toSorted((left, right) => {
    const leftAt = lastUpdatedById.get(left.marketplace) ?? "";
    const rightAt = lastUpdatedById.get(right.marketplace) ?? "";
    // The lexicographic order of the empty string is smaller than any time string, and the reverse order comparison will naturally sink the missing time to the bottom.
    if (leftAt !== rightAt) return rightAt.localeCompare(leftAt);
    return left.title.localeCompare(right.title, locale);
  });
}

/**
 * Join the overview data into a collection of store items.
 * Entry universe = availablePlugins ∪ restorableBuiltins ∪ Actual discovered plugin packages (overrides inline/orphan plugins).
 */
export function buildStoreItems(input: {
  marketplaces: PixCodePluginMarketplaceSummary[];
  marketplaceAvailabilityKnown: boolean;
  availablePlugins: PixCodeAvailablePluginSummary[];
  installedPlugins: PixCodeInstalledPluginSummary[];
  plugins: PixCodePluginInfo[];
  restorableBuiltins: PixCodeAvailablePluginSummary[];
}): StorePluginItem[] {
  const infoById = new Map(input.plugins.map((plugin) => [plugin.id, plugin]));
  const metaById = new Map(input.installedPlugins.map((item) => [item.id, item]));
  const marketplaceIds = new Set(input.marketplaces.map((item) => item.id));
  const items = new Map<string, StorePluginItem>();

  for (const summary of input.availablePlugins) {
    const info = infoById.get(summary.id);
    items.set(summary.id, {
      id: summary.id,
      name: summary.name,
      marketplace: summary.marketplace,
      installed:
        info?.packageStatus === "missing" ? false : summary.installed || info !== undefined,
      restorable: false,
      orphaned: false,
      ...(summary.listing ? { listing: summary.listing } : {}),
      summary,
      ...(info ? { info } : {}),
      ...(metaById.get(summary.id) ? { installedMeta: metaById.get(summary.id) } : {}),
    });
  }
  for (const summary of input.restorableBuiltins) {
    const existing = items.get(summary.id);
    if (existing) {
      // The built-in uninstall state exists in both the full Catalog and restorable lists: only no actual
      // Marketplace ownership is only overridden to restorable. If installed/installedMeta/info
      // It has been indicated that the CDN plug-in with the same name belongs to the user and must be kept installed to avoid Restore being displayed incorrectly on the details page.
      const hasMarketplaceOwnership =
        existing.installed || existing.installedMeta !== undefined || existing.info !== undefined;
      if (hasMarketplaceOwnership) continue;
      items.set(summary.id, {
        ...existing,
        installed: false,
        restorable: true,
        ...(existing.listing || summary.listing
          ? { listing: existing.listing ?? summary.listing }
          : {}),
        ...(existing.summary ? {} : { summary }),
      });
      continue;
    }
    items.set(summary.id, {
      id: summary.id,
      name: summary.name,
      marketplace: summary.marketplace,
      installed: false,
      restorable: true,
      orphaned: false,
      ...(summary.listing ? { listing: summary.listing } : {}),
      summary,
    });
  }
  // Plugins discovered at runtime but not in any directory (inline, legacy installations removed from the market) should also be visible/searchable.
  for (const info of input.plugins) {
    if (items.has(info.id)) continue;
    // After the old plugin is split/removed, the configuration will still generate a missing package diagnosis; it is not an installable directory source.
    // Keep the original plugins for settings page diagnosis, but do not generate store installation entries based on this; entries with directory/recovery source have been retained above.
    if (info.packageStatus === "missing") continue;
    items.set(info.id, {
      id: info.id,
      name: info.name,
      marketplace: info.marketplace,
      installed: true,
      restorable: false,
      // Missing directory entries do not mean that the Marketplace Source has been deleted, and the source status is unknown when the overview fails.
      // The official/inline plug-in cannot be deduced into an orphan installation due to a missing directory.
      orphaned:
        input.marketplaceAvailabilityKnown &&
        info.source === "cache" &&
        !marketplaceIds.has(info.marketplace),
      info,
      ...(metaById.get(info.id) ? { installedMeta: metaById.get(info.id) } : {}),
    });
  }
  return [...items.values()];
}

/**
 * The login area of ​​the plug-in store (docs/plugin-marketplace-ui-ux.md "Directed display by login area").
 * - `cn` / `global`: known regions, filtered by entry regions.
 * - `none`: Confirm not logged in or other channels, no filtering.
 * - `unknown`: Login information is being read or failed to be read, entries with regions are hidden.
 */
export type PluginLoginRegion = PixCodePluginStoreRegion | "none" | "unknown";

/**
 * Derive the store region from the OAuth read state. PixCode accounts use the global region.
 *
 * Bug root cause: The initial value of activeProvider is null, and it is also null before reading back and when reading fails; early implementations treat these nulls as
 * If you are not logged in, there will be no filtering. The directional plug-in will flash out on the first screen and when loading fails, and the marketing jump may also open the details of the hidden plug-in.
 * Correction: Return unknown when reading or if reading fails. Only if the reading is successful and is null is it confirmed that the user is not logged in (none).
 */
export function resolvePluginLoginRegion(input: {
  activeProvider: OAuthProviderId | null;
  loading: boolean;
  readFailed: boolean;
}): PluginLoginRegion {
  if (input.loading || input.readFailed) return "unknown";
  return "none";
}

/**
 * Whether to display this item in the store browsing list. Installed plug-ins (installed or with runtime info) are always displayed to prevent installed plug-ins from disappearing from the store;
 * All entries are displayed when regions are not declared; no filtering is performed when the region is none; when the region is unknown, it cannot be concluded that the entry belongs to this region, and entries with regions are hidden.
 */
export function isPluginVisibleForLoginRegion(
  item: Pick<StorePluginItem, "installed" | "info" | "listing">,
  region: PluginLoginRegion,
): boolean {
  if (item.installed || item.info) return true;
  const regions = item.listing?.regions;
  if (!regions || region === "none") return true;
  return region !== "unknown" && regions.includes(region);
}

/** Public segmentation: Featured (in order of CDN featured list) + category aggregation (no categories are classified as other, ranked last). */
export function selectFeaturedItems(
  publicItems: StorePluginItem[],
  marketplaces: PixCodePluginMarketplaceSummary[],
): StorePluginItem[] {
  const byName = new Map<string, StorePluginItem>();
  for (const item of publicItems) {
    if (!byName.has(item.name)) byName.set(item.name, item);
  }
  const featured: StorePluginItem[] = [];
  const seen = new Set<string>();
  for (const marketplace of marketplaces) {
    if (!isPublicStoreMarketplaceId(marketplace.id)) continue;
    for (const name of marketplace.featured ?? []) {
      const item = byName.get(name);
      if (item && !seen.has(item.id)) {
        seen.add(item.id);
        featured.push(item);
      }
    }
  }
  return featured;
}

export function groupItemsByCategory(
  items: StorePluginItem[],
  locale: string,
  order?: PluginStoreModeOrder,
): StoreCategoryGroup[] {
  const groups = new Map<string, StorePluginItem[]>();
  const sorted = sortPluginStoreEntries(
    items,
    (item) => ({
      id: item.id,
      category: item.listing?.category,
      displayName: resolveItemDisplayName(item, locale),
    }),
    locale,
    order,
  );
  for (const item of sorted) {
    const category = resolveStoreCategory(item.listing?.category) ?? FALLBACK_CATEGORY;
    const group = groups.get(category) ?? [];
    group.push(item);
    groups.set(category, group);
  }
  return [...groups.entries()].map(([category, items]) => ({ category, items }));
}

export function storeItemMatches(item: StorePluginItem, keyword: string, locale: string): boolean {
  return pluginSearchMatches(
    keyword,
    [
      item.name,
      item.id,
      item.marketplace,
      resolveItemDisplayName(item, locale),
      resolveItemDescription(item, locale) ?? "",
      item.listing?.category ?? "",
      item.listing?.author ?? "",
    ],
    [item.name, item.listing?.displayName, ...Object.values(item.listing?.displayNameI18n ?? {})],
  );
}

/**
 * Sorting of installed icon bars: official document plug-ins are given priority, and other built-in/inline are sorted stably by name;
 * The market-installed plug-ins are then sorted in descending order of installation time, and again by name at the same time.
 */
export function sortInstalledStripItems(
  items: StorePluginItem[],
  locale: string,
): StorePluginItem[] {
  return items.toSorted((left, right) => {
    const documentPriority = compareDocumentPluginPriority(left.id, right.id);
    if (documentPriority !== 0) return documentPriority;

    const leftIsBuiltin = Boolean(left.info && left.info.source !== "cache");
    const rightIsBuiltin = Boolean(right.info && right.info.source !== "cache");
    if (leftIsBuiltin !== rightIsBuiltin) return leftIsBuiltin ? -1 : 1;

    const compareByName = () =>
      resolveItemDisplayName(left, locale).localeCompare(
        resolveItemDisplayName(right, locale),
        locale,
      );
    if (leftIsBuiltin) return compareByName();

    const leftAt = left.installedMeta?.installedAt ?? "";
    const rightAt = right.installedMeta?.installedAt ?? "";
    if (leftAt !== rightAt) return rightAt.localeCompare(leftAt);
    return compareByName();
  });
}
