import type { McpUiHostCapabilities } from "@modelcontextprotocol/ext-apps/app-bridge";
import {
  MCP_APPS_NESTED_FRAMES_EXPERIMENTAL_KEY,
  MCP_APPS_RESOURCE_SUBSCRIBE_EXPERIMENTAL_KEY,
  MCP_APPS_SURFACE_EXPERIMENTAL_KEY,
  MCP_APPS_WIDGET_STATE_EXPERIMENTAL_KEY,
  buildMcpAppsCspExperimentalCapability,
} from "@pixcode/shared/mcp-apps";

/** Really usable interaction of the host instance; the capabilities corresponding to the default items are not declared, and the plug-in is downgraded accordingly. */
export interface PluginUiHostCapabilityInput {
  canSample?: boolean;
  canSendFollowUpMessage: boolean;
  canUpdateModelContext: boolean;
  canSetWidgetState: boolean;
  /** The host can proxy resources/subscribe and route server notifications back to this instance. */
  canSubscribeResources: boolean;
  /** Only declare downloadFile if the platform has saveFile (desktop). */
  canDownloadFile: boolean;
  /** Resident panel instance: declare `experimental["pixcode/surface"]: { id }`, based on which the page determines that it is running in the panel. */
  surfaceId?: string;
  /** Window recovery key, only accepts host-derived opaque digests. */
  surfaceStateKey?: string;
}

/**
 * The only construction point for hostCapabilities. The declaration corresponds to the handler one-to-one: if there is no session action binding, the message will not be declared, and if there is no composer, it will not be declared.
 * updateModelContext. PixCode extensions (widgetState, resourceSubscribe, surface, csp relaxation, nestedFrames) always put `experimental["pixcode/…"]`,
 * The official SDK's zod strips away unknown ability keys outside of the standard bits.
 */
export function buildPluginUiHostCapabilities(
  input: PluginUiHostCapabilityInput,
): McpUiHostCapabilities {
  return {
    openLinks: {},
    serverTools: {},
    serverResources: input.canSubscribeResources ? { listChanged: true } : {},
    logging: {},
    ...(input.canSample ? { sampling: {} } : {}),
    ...(input.canDownloadFile ? { downloadFile: {} } : {}),
    // image is declared along with text (png/jpeg/webp, single ≤ 4 MiB).
    ...(input.canSendFollowUpMessage ? { message: { text: {}, image: {} } } : {}),
    ...(input.canUpdateModelContext
      ? { updateModelContext: { text: {}, structuredContent: {}, image: {} } }
      : {}),
    experimental: {
      ...buildMcpAppsCspExperimentalCapability(),
      [MCP_APPS_NESTED_FRAMES_EXPERIMENTAL_KEY]: {},
      ...(input.canSetWidgetState ? { [MCP_APPS_WIDGET_STATE_EXPERIMENTAL_KEY]: {} } : {}),
      ...(input.canSubscribeResources
        ? { [MCP_APPS_RESOURCE_SUBSCRIBE_EXPERIMENTAL_KEY]: {} }
        : {}),
      ...(input.surfaceId
        ? {
            [MCP_APPS_SURFACE_EXPERIMENTAL_KEY]: {
              id: input.surfaceId,
              stateKey: input.surfaceStateKey,
            },
          }
        : {}),
    },
  };
}
