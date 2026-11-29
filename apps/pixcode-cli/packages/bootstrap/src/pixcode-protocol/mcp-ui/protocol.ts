import { SessionEventType, createEventId } from "@pixcode/contracts";
import {
  pixcodeMcpReadResourceParamsSchema,
  pixcodeMcpUiCallToolParamsSchema,
  pixcodeMcpUiCancelCallParamsSchema,
  pixcodeMcpUiCloseInstanceParamsSchema,
  pixcodeMcpUiListResourcesParamsSchema,
  pixcodeMcpUiOpenInstanceParamsSchema,
  pixcodeMcpUiReadResourceParamsSchema,
  pixcodeMcpUiResourceSubscriptionParamsSchema,
  type PixCodeMcpReadResourceResult,
  type PixCodeMcpUiCallToolResult,
  type PixCodeMcpUiCancelCallResult,
  type PixCodeMcpUiListResourceTemplatesResult,
  type PixCodeMcpUiListResourcesResult,
  type PixCodeMcpUiReadResourceResult,
} from "@pixcode/shared";
import {
  ProtocolRequestError,
  parseParams,
  requireSession,
  type PixCodeProtocolAgentServerContext,
} from "../server-types.js";
import { getSessionLifecycle } from "../session-residency.js";
import { getMcpUiAppToolRegistry } from "./appToolsProtocol.js";
import {
  McpUiNotSupportedError,
  McpUiResourceRejectedError,
  McpUiServerScopeError,
  McpUiToolAccessError,
} from "./contract.js";
import { clearMcpUiInstanceCalls, createMcpUiHandlers } from "./handlers.js";
import { mcpUiInstances } from "./instances.js";
import { createMcpUiSessionAccess } from "./sessionAccess.js";

/** `mcp/readResource`: The `ui://` resource of the plug-in UI is read through the session's own mcpPort. */
export async function readMcpUiResource(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
  signal?: AbortSignal,
): Promise<PixCodeMcpReadResourceResult> {
  const params = parseParams(pixcodeMcpReadResourceParamsSchema, rawParams);
  const record = requireSession(context, params.sessionId, { operation: "mcp/readResource" });
  const active = mcpUiInstances.validate(
    params.instance,
    params,
    record.app.getMcpAppConnectionSnapshot(params.serverName),
  );
  if (active.binding.resourceUri !== params.uri)
    throw new ProtocolRequestError(-32602, "MCP App resource binding mismatch");
  return translateScopeError(() =>
    createMcpUiHandlers({ logger: context.logger }).readResource(
      createMcpUiSessionAccess(record, params),
      params,
      { signal },
    ),
  );
}

/** `mcp/uiCallTool`: The plug-in UI calls back this plug-in tool; reuses the tool authorization path and does not generate transcript row. */
export async function callMcpUiTool(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
  signal?: AbortSignal,
): Promise<PixCodeMcpUiCallToolResult> {
  const params = parseParams(pixcodeMcpUiCallToolParamsSchema, rawParams);
  const record = requireSession(context, params.sessionId, { operation: "mcp/uiCallTool" });
  return translateScopeError(() =>
    createMcpUiHandlers({ logger: context.logger }).callTool(
      createMcpUiSessionAccess(record, params),
      params,
      { signal },
    ),
  );
}

/** `mcp/uiCancelCall`(): Cancel the ongoing call of `mcp/uiCallTool` with callId; also fail closed to verify ownership. */
export async function cancelMcpUiToolCall(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
): Promise<PixCodeMcpUiCancelCallResult> {
  const params = parseParams(pixcodeMcpUiCancelCallParamsSchema, rawParams);
  const record = requireSession(context, params.sessionId, { operation: "mcp/uiCancelCall" });
  return translateScopeError(async () =>
    createMcpUiHandlers({ logger: context.logger }).cancelToolCall(
      createMcpUiSessionAccess(record, params),
      params,
    ),
  );
}

/** `mcp/uiListResources` / `mcp/uiListResourceTemplates` (same as plug-in server, paging cursor transparent transmission). */
export async function listMcpUiResources(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
  signal?: AbortSignal,
): Promise<PixCodeMcpUiListResourcesResult> {
  const params = parseParams(pixcodeMcpUiListResourcesParamsSchema, rawParams);
  const record = requireSession(context, params.sessionId, { operation: "mcp/uiListResources" });
  return translateScopeError(() =>
    createMcpUiHandlers({ logger: context.logger }).listResources(
      createMcpUiSessionAccess(record, params),
      params,
      { signal },
    ),
  );
}

export async function listMcpUiResourceTemplates(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
  signal?: AbortSignal,
): Promise<PixCodeMcpUiListResourceTemplatesResult> {
  const params = parseParams(pixcodeMcpUiListResourcesParamsSchema, rawParams);
  const record = requireSession(context, params.sessionId, {
    operation: "mcp/uiListResourceTemplates",
  });
  return translateScopeError(() =>
    createMcpUiHandlers({ logger: context.logger }).listResourceTemplates(
      createMcpUiSessionAccess(record, params),
      params,
      { signal },
    ),
  );
}

/** `mcp/uiSubscribeResource` / `mcp/uiUnsubscribeResource`; Subscriber = sessionId + scopeId + generation. */
export async function subscribeMcpUiResource(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
  signal?: AbortSignal,
): Promise<Record<string, never>> {
  const params = parseParams(pixcodeMcpUiResourceSubscriptionParamsSchema, rawParams);
  const record = requireSession(context, params.sessionId, {
    operation: "mcp/uiSubscribeResource",
  });
  await translateScopeError(() =>
    createMcpUiHandlers({ logger: context.logger }).subscribeResource(
      createMcpUiSessionAccess(record, params),
      params,
      { signal },
    ),
  );
  return {};
}

export async function unsubscribeMcpUiResource(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
  signal?: AbortSignal,
): Promise<Record<string, never>> {
  const params = parseParams(pixcodeMcpUiResourceSubscriptionParamsSchema, rawParams);
  const record = requireSession(context, params.sessionId, {
    operation: "mcp/uiUnsubscribeResource",
  });
  await translateScopeError(() =>
    createMcpUiHandlers({ logger: context.logger }).unsubscribeResource(
      createMcpUiSessionAccess(record, params),
      params,
      { signal },
    ),
  );
  return {};
}

/** `mcp/uiReadResource`: resources/read (A7) initiated by the plug-in page; limited to the same plug-in server, 8 MiB, mimeType whitelist. */
export async function readMcpUiResourceForUi(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
  signal?: AbortSignal,
): Promise<PixCodeMcpUiReadResourceResult> {
  const params = parseParams(pixcodeMcpUiReadResourceParamsSchema, rawParams);
  const record = requireSession(context, params.sessionId, { operation: "mcp/uiReadResource" });
  return translateScopeError(() =>
    createMcpUiHandlers({ logger: context.logger }).readResourceForUi(
      createMcpUiSessionAccess(record, params),
      params,
      { signal },
    ),
  );
}

async function translateScopeError<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof McpUiServerScopeError) {
      throw new ProtocolRequestError(error.code, error.message, {
        serverName: error.serverName,
      });
    }
    if (error instanceof McpUiToolAccessError) {
      throw new ProtocolRequestError(error.code, error.message, {
        reason: error.reason,
        serverName: error.serverName,
        toolName: error.toolName,
      });
    }
    if (error instanceof McpUiNotSupportedError) {
      throw new ProtocolRequestError(error.code, error.message, {
        reason: error.reason,
        serverName: error.serverName,
        operation: error.operation,
      });
    }
    if (error instanceof McpUiResourceRejectedError) {
      throw new ProtocolRequestError(error.code, error.message, {
        reason: error.reason,
        uri: error.uri,
        ...error.detail,
      });
    }
    throw error;
  }
}

export async function openMcpUiInstance(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
) {
  const params = parseParams(pixcodeMcpUiOpenInstanceParamsSchema, rawParams);
  // The historical subscription has been established during cold opening, but the session may still be restored; direct requireSession will cause the panel to stop on the error page.
  // Reuse the recovery Promise of the life cycle owner and issue the instance after it is ready, without relying on delays or repeated initialization.
  await getSessionLifecycle(context).ensureReady(params.sessionId);
  const record = requireSession(context, params.sessionId, { operation: "mcp/uiOpenInstance" });
  // Session ready does not mean that the target MCP is ready; the first issuance is waiting for connection, and the existing credential verification remains synchronized to reject the invalid source.
  let source = await record.app.waitForMcpAppConnection(params.serverName);
  if (!source && context.sessions.get(params.sessionId) === record) {
    // Subscription recovery is the responsibility of the host: shut down the instance during generation change and reopen when the user tries again. stdio connection after crash stops at failed,
    // It will not recover by itself; it will wait until the existing connection is still unavailable and then reconnect. If it is still unavailable within the budget, an error will be reported. Open request has no channel cancellation (protocol none
    // operationId), waiting is only subject to the reconnection budget.
    await record.app.reconnectMcpAppConnection(params.serverName);
    source = record.app.getMcpAppConnectionSnapshot(params.serverName);
  }
  const current = record.app.getMcpAppConnectionSnapshot(params.serverName);
  if (
    context.sessions.get(params.sessionId) !== record ||
    !source ||
    current?.identity !== source.identity ||
    current.generation !== source.generation
  )
    throw new ProtocolRequestError(-32001, "MCP App connection is unavailable");
  const lease = mcpUiInstances.open(
    {
      workspace: params.workspace.workspaceIdentity?.trim() || params.workspace.workspacePath,
      accountContext: params.accountContext,
      sessionId: params.sessionId,
      pluginId: params.pluginId,
      serverName: params.serverName,
      scopeId: params.scopeId,
      resourceUri: params.resourceUri,
      ownerWebContentsId: params.ownerWebContentsId,
    },
    source,
  );
  const active = mcpUiInstances.validate(lease, params, source);
  if (active.watched) return lease;
  active.watched = true;
  active.onActivity = (callId, activity) =>
    context.v4Gateway?.ingest(params.sessionId, {
      id: createEventId(),
      sessionId: params.sessionId as never,
      type: SessionEventType.PluginUiAppToolCallRequested,
      timestamp: new Date(),
      traceId: String(record.traceContext.traceId) as never,
      sequenceNumber: 0,
      payload: {
        pluginId: params.pluginId,
        serverName: params.serverName,
        subscribers: [{ scopeId: lease.token, generation: lease.generation, instance: lease }],
        callId,
        toolName: "",
        arguments: {},
        activity,
      },
    });
  const off = record.app.onMcpAppConnectionInvalidated(params.serverName, () =>
    mcpUiInstances.close(lease),
  );
  active.cancel.signal.addEventListener(
    "abort",
    () => {
      off();
      clearMcpUiInstanceCalls(params.sessionId, lease.token);
      getMcpUiAppToolRegistry(context).unregister(params.sessionId, {
        scopeId: lease.token,
        generation: lease.generation,
      });
      void record.app
        .unsubscribeMcpResourcesForUi(`${params.sessionId}|${lease.token}|`)
        .catch(() => undefined);
      context.v4Gateway?.ingest(params.sessionId, {
        id: createEventId(),
        sessionId: params.sessionId as never,
        type: SessionEventType.PluginUiInstanceClosed,
        timestamp: new Date(),
        traceId: String(record.traceContext.traceId) as never,
        sequenceNumber: 0,
        payload: {
          pluginId: params.pluginId,
          serverName: params.serverName,
          subscribers: [{ scopeId: lease.token, generation: lease.generation, instance: lease }],
        },
      });
    },
    { once: true },
  );
  return lease;
}
export async function closeMcpUiInstance(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
) {
  const params = parseParams(pixcodeMcpUiCloseInstanceParamsSchema, rawParams);
  const active = mcpUiInstances.find(params.instance.token);
  // Cleanup allows the connection to have been dropped, but not to revoke the current instance with the credentials of another source or session.
  if (active) mcpUiInstances.validate(params.instance, params, active.source);
  if (params.onlyIfIdle && mcpUiInstances.isBusy(params.instance)) return { closed: false };
  if (mcpUiInstances.close(params.instance)) {
    getMcpUiAppToolRegistry(context).unregister(params.sessionId, {
      scopeId: params.instance.token,
      generation: params.instance.generation,
    });
    await context.sessions
      .get(params.sessionId)
      ?.app.unsubscribeMcpResourcesForUi(`${params.sessionId}|${params.instance.token}|`);
  }
  return { closed: true };
}

export async function validateMcpUiInstance(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
) {
  const params = parseParams(pixcodeMcpUiCloseInstanceParamsSchema, rawParams);
  const record = requireSession(context, params.sessionId, { operation: "mcp/uiValidateInstance" });
  mcpUiInstances.validate(
    params.instance,
    params,
    record.app.getMcpAppConnectionSnapshot(params.serverName),
  );
  return {};
}
