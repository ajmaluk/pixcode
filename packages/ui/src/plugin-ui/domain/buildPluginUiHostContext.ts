import type {
  McpUiAppCapabilities,
  McpUiDisplayMode,
  McpUiHostContext,
  McpUiStyles,
} from "@modelcontextprotocol/ext-apps/app-bridge";
import type { McpAppsHostTitleBar, McpAppsStyleVariables } from "@pixcode/shared/mcp-apps";
import { PLUGIN_UI_CARD_MAX_HEIGHT_PX } from "../contract.js";

export interface PluginUiHostContextInput {
  theme: "light" | "dark";
  locale: string;
  displayMode: McpUiDisplayMode;
  /** Container width (px); 0 if unknown. */
  width: number;
  /** Upper limit of card height (specification `containerDimensions.maxHeight`: page determines size-changed accordingly); default host upper limit. */
  maxHeight?: number;
  timeZone?: string;
  /** The head of the fullscreen container; inline is not passed. Extended keys provided by the host (hostContext allows additional keys). */
  titleBar?: McpAppsHostTitleBar;
  /** The mode that this example can actually switch to; both are available by default. */
  availableDisplayModes?: readonly McpUiDisplayMode[];
  /** MCP Apps standard variables mapped to theme tokens; styles are not included by default. */
  styleVariables?: McpAppsStyleVariables;
}

/** The only construction point of hostContext. */
export function buildPluginUiHostContext(input: PluginUiHostContextInput): McpUiHostContext {
  return {
    theme: input.theme,
    locale: input.locale,
    displayMode: input.displayMode,
    availableDisplayModes: [...(input.availableDisplayModes ?? ["inline", "fullscreen"])],
    // Specification: The height of the inline card follows the content (size-changed), and the host only gives an upper limit; the width is a certain value.
    containerDimensions: {
      width: Math.max(0, Math.round(input.width)),
      maxHeight: input.maxHeight ?? PLUGIN_UI_CARD_MAX_HEIGHT_PX,
    },
    safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 },
    platform: "desktop",
    userAgent: "pixcode",
    timeZone: input.timeZone ?? resolveTimeZone(),
    // The desktop host is fixed with hover and no touch.
    deviceCapabilities: { hover: true, touch: false },
    ...(input.styleVariables ? { styles: { variables: input.styleVariables as McpUiStyles } } : {}),
    ...(input.titleBar ? { titleBar: input.titleBar } : {}),
  };
}

function resolveTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** If the page does not declare `availableDisplayModes`, it is considered to be supported; if it is declared, it can only switch to the declared mode (specification MUST NOT). */
export function appAllowsDisplayMode(
  capabilities: McpUiAppCapabilities | undefined,
  mode: McpUiDisplayMode,
  preferredDisplayMode?: McpUiDisplayMode,
): boolean {
  const declared = capabilities?.availableDisplayModes;
  if (declared && !declared.includes(mode)) return false;
  // The fullscreen tool once returned to inline after closing the sidebar; the ability to support both does not mean that the presentation should return to the dialog this time.
  return !(
    mode === "inline" &&
    preferredDisplayMode === "fullscreen" &&
    (!declared || declared.includes("fullscreen"))
  );
}

/** Registration capabilities are hard boundaries; neither preference nor anchor updates can reintroduce modes that are not supported by the page. */
export function constrainPluginUiDisplayModes(
  context: McpUiHostContext,
  capabilities: McpUiAppCapabilities | undefined,
  preferredDisplayMode?: McpUiDisplayMode,
): McpUiHostContext {
  const availableDisplayModes = (context.availableDisplayModes ?? ["inline", "fullscreen"]).filter(
    (mode) => mode !== "pip" && appAllowsDisplayMode(capabilities, mode, preferredDisplayMode),
  );
  const current = context.displayMode ?? "inline";
  return {
    ...context,
    availableDisplayModes,
    displayMode: availableDisplayModes.includes(current)
      ? current
      : (availableDisplayModes[0] ?? current),
  };
}

/** Inline instances receive `ui/request-display-mode`: only switch within the host's available set, `pip` and unavailable modes faithfully return to the current mode. */
export function resolveRequestedDisplayMode(
  requested: McpUiDisplayMode,
  current: McpUiDisplayMode,
  available: readonly McpUiDisplayMode[],
): McpUiDisplayMode {
  return requested !== "pip" && available.includes(requested) ? requested : current;
}

/**
 * The sidebar instance receives `ui/request-display-mode`: the request inline is only true if the scope has inline cards in the session flow to take over.
 * (The host closes the panel and returns to inline); otherwise, it returns to fullscreen. pip also falls back to fullscreen.
 */
export function resolveSidePaneDisplayModeRequest(
  requested: McpUiDisplayMode,
  canReturnInline: boolean,
): McpUiDisplayMode {
  return requested === "inline" && canReturnInline ? "inline" : "fullscreen";
}
