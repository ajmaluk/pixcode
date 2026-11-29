import type { CallToolResult } from "@modelcontextprotocol/client";
import { INVALID_PARAMS, ProtocolError } from "@modelcontextprotocol/client";
import type { McpUiDisplayMode, McpUiHostContext } from "@modelcontextprotocol/ext-apps/app-bridge";
import type { IPluginUiBridgeService, PluginUiPluginScope } from "@pixcode/services";
import { resolveRequestedDisplayMode } from "../domain/buildPluginUiHostContext.js";
import type { PluginUiHostBridge } from "./pluginUiHostBridge.js";

/**
 * Canonical requests/notifications initiated by the page are received from the official AppBridge: `ui/request-display-mode`, `tools/call`, `ui/open-link`,
 * `ui/notifications/size-changed`, `ui/notifications/request-teardown`, `notifications/message`.
 * Session interactions (ui/message, etc.) are in pluginUiInteractionPorts, resource requests are in pluginUiResourceSubscriptions.
 */
export interface PluginUiHostAppHandlerDeps {
  currentContext(): McpUiHostContext;
  /** The host-adjudicated mode is written back to the hostContext and (when handshaked) pushes host-context-changed. */
  applyDisplayMode(mode: McpUiDisplayMode): void;
  onDisplayModeRequest(mode: McpUiDisplayMode): McpUiDisplayMode;
  pluginScope(): PluginUiPluginScope;
  bridge: Pick<IPluginUiBridgeService, "callTool" | "cancelToolCall">;
  createCallId(): string;
  /** The id of the ongoing page tool call; when the controller disposes, it is canceled to the agent one by one. */
  activeCalls: Set<string>;
  onBusyChange?(): void;
  onActivity?(): void;
  onOpenExternal(url: string): void;
}

const OPEN_LINK_PROTOCOLS = new Set(["http:", "https:"]);

export function installPluginUiHostAppHandlers(
  bridge: PluginUiHostBridge,
  deps: PluginUiHostAppHandlerDeps,
): void {
  bridge.onrequestdisplaymode = async (params) => {
    const context = deps.currentContext();
    const current = context.displayMode ?? "inline";
    const available = context.availableDisplayModes ?? [current];
    const resolved = resolveRequestedDisplayMode(params.mode, current, available);
    // The rejected request only returns to the current mode and cannot be executed again as a new open/close action.
    if (resolved !== params.mode) return { mode: current };
    const mode = deps.onDisplayModeRequest(resolved);
    if (mode !== context.displayMode) deps.applyDisplayMode(mode);
    return { mode };
  };
  bridge.oncalltool = async (params, ctx) => {
    const signal = ctx.mcpReq?.signal;
    signal?.throwIfAborted();
    const scope = deps.pluginScope();
    const callId = deps.createCallId();
    deps.activeCalls.add(callId);
    deps.onBusyChange?.();
    // The page aborts the request (the SDK’s canceled notification falls to ctx.mcpReq.signal) → cancels the request to the agent’s MCP client.
    const onAbort = () => {
      void deps.bridge.cancelToolCall({ ...scope, callId }).catch(() => undefined);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    try {
      const result = await deps.bridge.callTool({
        ...scope,
        toolName: params.name,
        ...(params.arguments ? { arguments: params.arguments } : {}),
        callId,
      });
      // Long polling is only renewed when actual work is delivered; activities must be marked first and then released as busy to avoid recycling from hitting task delivery.
      if (result._meta?.["pixcode/activity"] === true) deps.onActivity?.();
      return result as CallToolResult;
    } finally {
      signal?.removeEventListener("abort", onAbort);
      deps.activeCalls.delete(callId);
      deps.onBusyChange?.();
    }
  };
  bridge.onopenlink = async (params) => {
    let url: URL;
    try {
      url = new URL(params.url);
    } catch {
      throw new ProtocolError(INVALID_PARAMS, `invalid link ${params.url}`);
    }
    // Only http(s): file: / custom scheme will be opened when handed to the system to open the local program.
    if (!OPEN_LINK_PROTOCOLS.has(url.protocol)) {
      throw new ProtocolError(INVALID_PARAMS, `only http(s) links can be opened (${url.protocol})`);
    }
    deps.onOpenExternal(url.toString());
    return {};
  };
}

export function installPluginUiHostNotificationHandlers(
  bridge: PluginUiHostBridge,
  deps: {
    pluginId: string;
    onHeight(height: number): void;
    log?: (message: string, detail?: Record<string, unknown>) => void;
  },
): void {
  // The page requests the host to dismantle itself: the instance life cycle of this host follows the card/panel, which is only recorded and not actively destroyed.
  bridge.onrequestteardown = () => {
    deps.log?.("[plugin-ui] app requested teardown", { pluginId: deps.pluginId });
  };
  bridge.onsizechange = (params) => {
    if (typeof params.height === "number") deps.onHeight(params.height);
  };
  bridge.onloggingmessage = (params) => {
    deps.log?.(`[plugin-ui] app log (${params.level})`, {
      pluginId: deps.pluginId,
      data: params.data,
    });
  };
}
