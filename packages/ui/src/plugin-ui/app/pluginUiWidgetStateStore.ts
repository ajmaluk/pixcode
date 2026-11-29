/**
 * The sole owner of the widgetState of the plugin page.
 * The key is `buildPluginUiSurfaceKey(target, scope)`: workspaceKey + sessionId + pluginId + server + resource + scopeId,
 * Same set of isolation as pluginUiSurfaceStore. The page `ui/set-widget-state` is written here synchronously; `usePluginUiHost` is here
 * The initial value is taken from here when creating AppBridge, so it can be restored by folding and then expanding/closing the reopening panel within the session.
 * Renderer memory is not persistent: it will be empty after the process is restarted; the business data of the plug-in should be stored on its own server.
 * Starting from 4a-0, session storage is no longer written via CLI commands, and there is no "model visible" semantics - model information needs to be updated via updateModelContext.
 */
const states = new Map<string, unknown>();

/** Returns undefined if it has not been written; null written to the page is retained as is (distinguish between "not loaded" and "cleared"). */
export function getPluginUiWidgetState(key: string): unknown {
  return states.get(key);
}

export function setPluginUiWidgetState(key: string, widgetState: unknown): void {
  states.set(key, widgetState);
}

export function clearPluginUiWidgetState(key: string): void {
  states.delete(key);
}

/** For testing: clear all records. */
export function resetPluginUiWidgetStateForTest(): void {
  states.clear();
}
