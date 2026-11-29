import type { McpAppsStyleVariables } from "@pixcode/shared/mcp-apps";
import { buildPluginUiStyleVariables } from "../domain/pluginUiStyleVariables.js";

/**
 * Read the calculated value of the theme token from the host root element (`.dark` / PixCode changes after the theme class is switched),
 * The non-DOM environment (single test, SSR) all fell to the lowest value.
 */
export function readPluginUiStyleVariables(): McpAppsStyleVariables {
  if (typeof document === "undefined" || typeof getComputedStyle !== "function") {
    return buildPluginUiStyleVariables(() => undefined);
  }
  const style = getComputedStyle(document.documentElement);
  return buildPluginUiStyleVariables((token) => style.getPropertyValue(token));
}
