import type { Logger } from "@pixcode/contracts";
import { McpResourceSubscribeUnsupportedError } from "@pixcode/contracts";
import {
  MCP_APPS_UI_READ_RESOURCE_MAX_BYTES,
  isMcpAppsUiReadResourceMimeAllowed,
} from "@pixcode/shared/mcp-apps";
import type {
  McpUiCallToolParams,
  McpUiCallToolResult,
  McpUiCancelCallParams,
  McpUiCancelCallResult,
  McpUiHandlers,
  McpUiListResourceTemplatesResult,
  McpUiListResourcesParams,
  McpUiListResourcesResult,
  McpUiPluginScope,
  McpUiReadResourceForUiResult,
  McpUiReadResourceParams,
  McpUiReadResourceResult,
  McpUiResourceContent,
  McpUiResourceSubscriptionParams,
  McpUiSessionAccess,
} from "./contract.js";
import {
  McpUiNotSupportedError,
  McpUiResourceRejectedError,
  McpUiServerScopeError,
  McpUiToolAccessError,
  buildMcpUiSubscriberKey,
} from "./contract.js";

/**
 * UI tool call in progress, key = sessionId + callId. The only owner; deleted after the call is completed.
 * Module level instead of handlers instance level: protocol.ts creates new handlers for each request. When canceling a request, you must be able to find other requests to register calls.
 */
const activeUiToolCalls = new Map<string, AbortController>();
const finishedUiToolCalls = new Set<string>();
const uiToolCallKey = (sessionId: string, callId: string) => `${sessionId}\u0000${callId}`;

/** For cleaning when the session is closed: abort all ongoing UI calls in this session. */
export function abortMcpUiToolCallsForSession(sessionId: string): number {
  for (const key of finishedUiToolCalls)
    if (key.startsWith(`${sessionId}\u0000`)) finishedUiToolCalls.delete(key);
  let count = 0;
  for (const [key, controller] of activeUiToolCalls) {
    if (!key.startsWith(`${sessionId}\u0000`)) continue;
    controller.abort();
    activeUiToolCalls.delete(key);
    count += 1;
  }
  return count;
}

export interface CreateMcpUiHandlersOptions {
  logger?: Logger;
}

/** Attribution verification fail closed: serverName is not in the MCP server table of this session -32602; pluginId does not participate in the determination. */
export async function assertMcpUiServerScope(
  access: McpUiSessionAccess,
  scope: McpUiPluginScope,
): Promise<void> {
  if (!(await access.hasMcpServer(scope.serverName))) {
    throw new McpUiServerScopeError(scope.serverName);
  }
}

export function createMcpUiHandlers(options: CreateMcpUiHandlersOptions = {}): McpUiHandlers {
  const logger = options.logger?.child?.({ module: "bootstrap.mcp-ui" }) ?? options.logger;
  return {
    async readResource(
      access: McpUiSessionAccess,
      params: McpUiReadResourceParams,
      callOptions,
    ): Promise<McpUiReadResourceResult> {
      await assertMcpUiServerScope(access, params);
      return access.readResource(params.serverName, params.uri, callOptions);
    },
    async callTool(
      access: McpUiSessionAccess,
      params: McpUiCallToolParams,
      callOptions,
    ): Promise<McpUiCallToolResult> {
      const startedAt = Date.now();
      // H08-a: Call registration AbortController with callId. When the host unloads the card, it aborts to the MCP client via mcp/uiCancelCall.
      const cancel = new AbortController();
      const key = uiToolCallKey(params.sessionId, `${params.instance.token}:${params.callId}`);
      if (activeUiToolCalls.has(key) || finishedUiToolCalls.has(key))
        throw new Error("Duplicate MCP App callId");
      activeUiToolCalls.set(key, cancel);
      const signal = callOptions?.signal
        ? AbortSignal.any([callOptions.signal, cancel.signal])
        : cancel.signal;
      try {
        await assertMcpUiServerScope(access, params);
        // H03: In addition to attribution, it also depends on the caller's qualifications - the model-only tool does not adjust the page, and the permissions are still determined by the existing host policy.
        const visibility = await access.getToolVisibility(params.serverName, params.toolName);
        if (!visibility) {
          throw new McpUiToolAccessError("tool_not_found", params.serverName, params.toolName);
        }
        if (!visibility.includes("app")) {
          throw new McpUiToolAccessError(
            "tool_not_app_visible",
            params.serverName,
            params.toolName,
          );
        }
        signal?.throwIfAborted();
        const result = await access.callTool(params.serverName, params.toolName, params.arguments, {
          signal,
        });
        signal?.throwIfAborted();
        // UI calls reuse the host permission chain, and the result retains the original MCP shape and does not generate a dialogue turn.
        logger?.info("MCP UI tool call completed", {
          event: "mcp.ui.tool.call",
          pluginId: params.pluginId,
          mcpServerName: params.serverName,
          mcpToolName: params.toolName,
          durationMs: Date.now() - startedAt,
          isError: result.isError === true,
          status: "completed",
        });
        return result;
      } catch (error) {
        logger?.warn("MCP UI tool call failed", {
          event: "mcp.ui.tool.call",
          pluginId: params.pluginId,
          mcpServerName: params.serverName,
          mcpToolName: params.toolName,
          durationMs: Date.now() - startedAt,
          error: error instanceof Error ? error.message : String(error),
          status: cancel?.signal.aborted ? "cancelled" : "failed",
        });
        throw error;
      } finally {
        if (activeUiToolCalls.get(key) === cancel) {
          activeUiToolCalls.delete(key);
          finishedUiToolCalls.add(key);
        }
      }
    },
    async cancelToolCall(
      access: McpUiSessionAccess,
      params: McpUiCancelCallParams,
    ): Promise<McpUiCancelCallResult> {
      await assertMcpUiServerScope(access, params);
      const key = uiToolCallKey(params.sessionId, `${params.instance.token}:${params.callId}`);
      const controller = activeUiToolCalls.get(key);
      if (!controller) {
        finishedUiToolCalls.add(key);
        return { cancelled: false };
      }
      controller.abort();
      finishedUiToolCalls.add(key);
      logger?.info("MCP UI tool call cancelled", {
        event: "mcp.ui.tool.cancel",
        pluginId: params.pluginId,
        mcpServerName: params.serverName,
        callId: params.callId,
      });
      return { cancelled: true };
    },
    async listResources(
      access: McpUiSessionAccess,
      params: McpUiListResourcesParams,
      callOptions,
    ): Promise<McpUiListResourcesResult> {
      await assertMcpUiServerScope(access, params);
      const result = await translateUnsupported(params.serverName, "resources/list", () =>
        access.listResourcesForUi(params.serverName, params.cursor, callOptions),
      );
      // Only page standard descriptors are given; `_meta` is a standard field of MCP Resource and is reserved (the host also relies on it to fall back on reading resource-level csp).
      return {
        resources: result.resources.map(({ uri, name, title, description, mimeType, _meta }) => ({
          uri,
          ...(name !== undefined ? { name } : {}),
          ...(title !== undefined ? { title } : {}),
          ...(description !== undefined ? { description } : {}),
          ...(mimeType !== undefined ? { mimeType } : {}),
          ...(_meta !== undefined ? { _meta } : {}),
        })),
        ...(result.nextCursor ? { nextCursor: result.nextCursor } : {}),
      };
    },
    async listResourceTemplates(
      access: McpUiSessionAccess,
      params: McpUiListResourcesParams,
      callOptions,
    ): Promise<McpUiListResourceTemplatesResult> {
      await assertMcpUiServerScope(access, params);
      const result = await translateUnsupported(params.serverName, "resources/templates/list", () =>
        access.listResourceTemplatesForUi(params.serverName, params.cursor, callOptions),
      );
      return {
        resourceTemplates: result.resourceTemplates.map(
          ({ uriTemplate, name, title, description, mimeType }) => ({
            uriTemplate,
            ...(name !== undefined ? { name } : {}),
            ...(title !== undefined ? { title } : {}),
            ...(description !== undefined ? { description } : {}),
            ...(mimeType !== undefined ? { mimeType } : {}),
          }),
        ),
        ...(result.nextCursor ? { nextCursor: result.nextCursor } : {}),
      };
    },
    async subscribeResource(
      access: McpUiSessionAccess,
      params: McpUiResourceSubscriptionParams,
      callOptions,
    ): Promise<void> {
      await assertMcpUiServerScope(access, params);
      if (
        params.scopeId !== params.instance.token ||
        params.generation !== params.instance.generation
      )
        throw new Error("Invalid MCP App subscription binding");
      const key = buildMcpUiSubscriberKey(params.sessionId, params.scopeId, params.generation);
      await translateUnsupported(params.serverName, "resources/subscribe", () =>
        access.subscribeResourceForUi(params.serverName, params.uri, key, callOptions),
      );
      logger?.info("MCP UI resource subscribed", {
        event: "mcp.ui.resource.subscribe",
        pluginId: params.pluginId,
        mcpServerName: params.serverName,
        uri: params.uri,
        scopeId: params.scopeId,
        generation: params.generation,
      });
    },
    async unsubscribeResource(
      access: McpUiSessionAccess,
      params: McpUiResourceSubscriptionParams,
      callOptions,
    ): Promise<void> {
      await assertMcpUiServerScope(access, params);
      if (
        params.scopeId !== params.instance.token ||
        params.generation !== params.instance.generation
      )
        throw new Error("Invalid MCP App subscription binding");
      const key = buildMcpUiSubscriberKey(params.sessionId, params.scopeId, params.generation);
      await access.unsubscribeResourceForUi(params.serverName, params.uri, key, callOptions);
    },
    async readResourceForUi(
      access: McpUiSessionAccess,
      params: McpUiReadResourceParams,
      callOptions,
    ): Promise<McpUiReadResourceForUiResult> {
      await assertMcpUiServerScope(access, params);
      const startedAt = Date.now();
      const raw = await access.readResourceForUi(params.serverName, params.uri, callOptions);
      const result = boundUiResourceContents(params.uri, raw.contents);
      logger?.info("MCP UI resource read completed", {
        event: "mcp.ui.resource.read",
        pluginId: params.pluginId,
        mcpServerName: params.serverName,
        uri: params.uri,
        durationMs: Date.now() - startedAt,
        bytes: result.bytes,
        status: "completed",
      });
      return { contents: result.contents };
    },
  };
}

async function translateUnsupported<T>(
  serverName: string,
  operation: string,
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof McpResourceSubscribeUnsupportedError) {
      throw new McpUiNotSupportedError(serverName, operation);
    }
    throw error;
  }
}

/**
 * Boundary of page read resources: total size (text is decoded by UTF-8, blob is decoded by base64) ≤ 8 MiB, mimeType must be in the whitelist;
 * Blobs without mimeType are considered undecidable and will be rejected; remove `_meta`. No truncation over limits - half a GLB/picture makes no sense.
 */
function boundUiResourceContents(
  uri: string,
  contents: readonly McpUiResourceContent[],
): { contents: McpUiReadResourceForUiResult["contents"]; bytes: number } {
  let bytes = 0;
  const bounded: McpUiReadResourceForUiResult["contents"] = [];
  for (const content of contents) {
    const mimeType = content.mimeType;
    if (mimeType !== undefined && !isMcpAppsUiReadResourceMimeAllowed(mimeType)) {
      throw new McpUiResourceRejectedError("mime_not_allowed", content.uri || uri, { mimeType });
    }
    if (content.blob !== undefined && mimeType === undefined) {
      throw new McpUiResourceRejectedError("mime_not_allowed", content.uri || uri, {
        mimeType: "(missing)",
      });
    }
    if (content.text !== undefined) bytes += Buffer.byteLength(content.text, "utf8");
    if (content.blob !== undefined) bytes += Buffer.byteLength(content.blob, "base64");
    if (bytes > MCP_APPS_UI_READ_RESOURCE_MAX_BYTES) {
      throw new McpUiResourceRejectedError("too_large", uri, {
        bytes,
        maxBytes: MCP_APPS_UI_READ_RESOURCE_MAX_BYTES,
      });
    }
    bounded.push({
      uri: content.uri,
      ...(mimeType !== undefined ? { mimeType } : {}),
      ...(content.text !== undefined ? { text: content.text } : {}),
      ...(content.blob !== undefined ? { blob: content.blob } : {}),
    });
  }
  return { contents: bounded, bytes };
}

/** The idempotent ledger is released when the page's credentials expire; the old credentials can no longer be executed. */
export function clearMcpUiInstanceCalls(sessionId: string, token: string): void {
  const prefix = `${sessionId}\u0000${token}:`;
  for (const [key, controller] of activeUiToolCalls)
    if (key.startsWith(prefix)) {
      activeUiToolCalls.delete(key);
      controller.abort();
    }
  for (const key of finishedUiToolCalls)
    if (key.startsWith(prefix)) finishedUiToolCalls.delete(key);
}
