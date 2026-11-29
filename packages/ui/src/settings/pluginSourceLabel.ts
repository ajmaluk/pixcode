import type { PixCodePluginMarketplaceSummary } from "@pixcode/shared";
import { DEFAULT_MARKETPLACE_ID } from "@/settings/recommendedPlugins.js";

// The source value of the official plug-in on the agent side; other values ​​(such as inline local directory) are all processed as "built-in".
// Note: The source of plug-ins installed from the market is "cache", and their real ownership is on plugin.marketplace.
const MARKETPLACE_INSTALLED_SOURCE = "cache";

/**
 * Resolve the marketplace id into a user-friendly display name:
 * The name in the marketplaces overview is used first, and falls back to the original ID if missing.
 * Pure function that facilitates reuse of the same set of names between directory title bars and installed source tags.
 */
export function resolveMarketplaceDisplayName(
  marketplaceId: string,
  marketplaces: readonly PixCodePluginMarketplaceSummary[],
  claudeCodePluginsLabel: string,
): string {
  if (marketplaceId === DEFAULT_MARKETPLACE_ID) {
    return claudeCodePluginsLabel;
  }
  const matched = marketplaces.find((marketplace) => marketplace.id === marketplaceId);
  return matched?.name ?? marketplaceId;
}

/**
 * The source tags of installed plug-ins are only divided into two categories:
 * - Install from market (source==="cache") → "Install from {market name}";
 * - Others (official / inline, etc.) → "Built-in".
 */
export function resolvePluginSourceLabel(input: {
  source: string;
  marketplace: string;
  marketplaces: readonly PixCodePluginMarketplaceSummary[];
  builtinLabel: string;
  claudeCodePluginsLabel: string;
  formatFromMarketplace: (marketplaceName: string) => string;
}): string {
  if (input.source !== MARKETPLACE_INSTALLED_SOURCE) {
    return input.builtinLabel;
  }
  const marketplaceName = resolveMarketplaceDisplayName(
    input.marketplace,
    input.marketplaces,
    input.claudeCodePluginsLabel,
  );
  return input.formatFromMarketplace(marketplaceName);
}
