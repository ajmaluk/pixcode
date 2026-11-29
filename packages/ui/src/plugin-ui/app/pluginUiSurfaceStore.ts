/**
 * Only one active sandbox is maintained in the same scope at the same time.
 * The key is `buildPluginUiSurfaceKey(target, scope)`, which uniformly isolates workspace/session/plugin.
 * The inline card displays the placeholder when the sidebar is opened; the tool results with `display.ui.surface` are used to determine whether the panel has been opened in this session (R4 routing).
 * This only records "who is rendering" and does not hold any sandbox state. Rendering process memory, not persisted.
 */
export type PluginUiSurface = "inline" | "side-pane";

const surfaces = new Map<string, Map<symbol, PluginUiSurface>>();
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

export function claimPluginUiSurface(key: string, surface: PluginUiSurface): () => void {
  const token = Symbol();
  const claims = surfaces.get(key) ?? new Map<symbol, PluginUiSurface>();
  const before = getPluginUiSurface(key);
  claims.set(token, surface);
  surfaces.set(key, claims);
  if (before !== getPluginUiSurface(key)) notify();
  return () => {
    const before = getPluginUiSurface(key);
    claims.delete(token);
    if (!claims.size && surfaces.get(key) === claims) surfaces.delete(key);
    if (before !== getPluginUiSurface(key)) notify();
  };
}

export function getPluginUiSurface(key: string): PluginUiSurface | null {
  const claims = surfaces.get(key);
  return claims?.size
    ? [...claims.values()].includes("side-pane")
      ? "side-pane"
      : "inline"
    : null;
}

export function subscribePluginUiSurfaces(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** For testing: clear all records. */
export function resetPluginUiSurfacesForTest(): void {
  surfaces.clear();
  listeners.clear();
}
