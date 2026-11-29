import {
  EMPTY_PLUGIN_UI_SURFACE_FEED,
  mergePluginUiSurfaceFeed,
  type PluginUiSurfaceFeed,
} from "../domain/pluginUiToolFeed.js";

/**
 * The owner of the panel feeding snapshot (renderer memory, not persisted). The key is `buildPluginUiSurfaceKey(target, surfaceScope)`,
 * Same set of isolation as pluginUiSurfaceStore / pluginUiWidgetStateStore. The panel model reduces the snapshot from the projection window and merges it here.
 * You can still get the "last successful result" when closing and reopening the panel or cropping old rows in the projection window. Only monotonically merge by rowId, no rollback is accepted.
 */
const feeds = new Map<string, PluginUiSurfaceFeed>();
const listeners = new Set<() => void>();

export function getPluginUiSurfaceFeed(key: string): PluginUiSurfaceFeed {
  return feeds.get(key) ?? EMPTY_PLUGIN_UI_SURFACE_FEED;
}

/** Return the stored snapshot after merging; if there are no changes, return the original reference without notification. */
export function offerPluginUiSurfaceFeed(
  key: string,
  candidate: PluginUiSurfaceFeed,
): PluginUiSurfaceFeed {
  const current = getPluginUiSurfaceFeed(key);
  const next = mergePluginUiSurfaceFeed(current, candidate);
  if (next === current) return current;
  feeds.set(key, next);
  for (const listener of listeners) listener();
  return next;
}

export function subscribePluginUiSurfaceFeeds(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** For testing: clear all records. */
export function resetPluginUiSurfaceFeedsForTest(): void {
  feeds.clear();
  listeners.clear();
}

export function clearPluginUiSurfaceFeed(key: string): void {
  feeds.delete(key);
}
