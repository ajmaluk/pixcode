// `plugins/mentionItems`: Candidates for the `tool` target in the `@` panel of the input box.
// Specifications: docs/design/v2/plugin-compat.md "Composer Mention Items"; general design extension-host.md §16.6.
// Execute only on in-memory sessions: no sessions are started, no sessions are restored, and no new MCP connections are created. No cancellation is designed (App only uses the latest seq).
// The tool call goes through the same authorization chain as the MCP App page (mcp/uiCallTool) callMcpToolForUi: schema verification →
// PreToolUse hook → Permission rules/approval → Connect generation revalidation. There is no new host calling path that bypasses approval.
import { CoreErrorType, isCoreError } from "@pixcode/contracts";
import { findPluginReferenceCatalogEntry } from "@pixcode/core";
import {
  PIXCODE_PLUGIN_MENTION_ERROR_CODES,
  pixcodePluginMentionItemsSchema,
  pixcodePluginsMentionItemsParamsSchema,
  type PixCodePluginMentionErrorCode,
  type PixCodePluginsMentionItemsResult,
} from "@pixcode/shared";
import {
  ProtocolRequestError,
  parseParams,
  requireSession,
  type PixCodeProtocolAgentServerContext,
  type PixCodeProtocolSessionRecord,
} from "./server-types.js";

const OPERATION = "plugins/mentionItems";
const LOG_EVENT = "plugins.mention_items";
const LOG_MODULE = "bootstrap.plugins.mention";
const APP_VISIBILITY = "app";
const INVALID_PARAMS_CODE = -32602;
const SERVER_ERROR_CODE = -32000;
/** The error message of result_invalid can list at most this many schema paths (only the path is given, not the content). */
const MAX_REPORTED_ISSUE_PATHS = 5;

export async function getPluginMentionItems(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
): Promise<PixCodePluginsMentionItemsResult> {
  const params = parseParams(pixcodePluginsMentionItemsParamsSchema, rawParams);
  // Session not in memory → -32004 (sessionUnavailable); session is not a candidate for cold recovery.
  const record = requireSession(context, params.sessionId, { operation: OPERATION });
  const startedAt = Date.now();
  const logBase = {
    event: LOG_EVENT,
    module: LOG_MODULE,
    pluginId: params.pluginId,
    tool: params.tool,
  };
  let serverName: string | undefined;
  try {
    serverName = await resolveMentionToolServer(record, params.pluginId, params.tool);
    const items = await callMentionTool(record, serverName, params.tool, params.query);
    // For key-level frequency, only debug is recorded; query and result content are not recorded.
    context.logger?.debug("Plugin mention items resolved", {
      ...logBase,
      serverName,
      durationMs: Date.now() - startedAt,
      itemCount: items.length,
    });
    return { items };
  } catch (error) {
    context.logger?.debug("Plugin mention items failed", {
      ...logBase,
      ...(serverName ? { serverName } : {}),
      durationMs: Date.now() - startedAt,
      code: readMentionErrorCode(error),
    });
    throw error;
  }
}

/** Find the plug-in according to the session frozen catalog, and then find the first server that provides the tool according to the sorted server name. */
async function resolveMentionToolServer(
  record: PixCodeProtocolSessionRecord,
  pluginId: string,
  tool: string,
): Promise<string> {
  const entry = findPluginReferenceCatalogEntry(record.app.getPluginReferenceCatalog(), pluginId);
  // When a plug-in with the same name conflicts, the MCP server namespace (plugin:<name>:…) is ambiguous and will be treated as unavailable.
  if (!entry || !entry.enabled || entry.conflictingPluginIds.length > 0) {
    throw mentionError(
      INVALID_PARAMS_CODE,
      PIXCODE_PLUGIN_MENTION_ERROR_CODES.pluginUnavailable,
      `Plugin is not available in this session: ${pluginId}`,
    );
  }
  for (const serverName of [...entry.mcpServerNames].sort()) {
    const visibility = await record.app.getMcpToolVisibility(serverName, tool);
    if (!visibility) continue;
    // Tools only given to the model are not called to the host (consistent with the app visibility rules of mcp/uiCallTool).
    if (!visibility.includes(APP_VISIBILITY)) {
      throw mentionError(
        INVALID_PARAMS_CODE,
        PIXCODE_PLUGIN_MENTION_ERROR_CODES.toolNotAppVisible,
        `Plugin tool is not visible to the app: ${serverName}/${tool}`,
      );
    }
    return serverName;
  }
  throw mentionError(
    INVALID_PARAMS_CODE,
    PIXCODE_PLUGIN_MENTION_ERROR_CODES.toolNotFound,
    `Plugin tool not found: ${pluginId}/${tool}`,
  );
}

async function callMentionTool(
  record: PixCodeProtocolSessionRecord,
  serverName: string,
  tool: string,
  query: string,
): Promise<PixCodePluginsMentionItemsResult["items"]> {
  let result: Awaited<ReturnType<PixCodeProtocolSessionRecord["app"]["callMcpToolForUi"]>>;
  try {
    // The parameters are fixed to { query }. If the request is pending for approval, it will continue to wait; after the user selects "Always Allow", subsequent calls will not be asked again.
    result = await record.app.callMcpToolForUi(serverName, tool, { query });
  } catch (error) {
    // The rejection of the authorization chain has a stable type (authorizeAppTool throws CoreError, see 00-tool-change-chain.md);
    // Rejection reasons may be user feedback or hook text, without forwarding error messages.
    if (isAuthorizationDenied(error)) {
      throw mentionError(
        SERVER_ERROR_CODE,
        PIXCODE_PLUGIN_MENTION_ERROR_CODES.toolDenied,
        `Plugin tool call was denied: ${serverName}/${tool}`,
        error,
      );
    }
    throw mentionError(
      SERVER_ERROR_CODE,
      PIXCODE_PLUGIN_MENTION_ERROR_CODES.toolFailed,
      `Plugin tool call failed: ${serverName}/${tool}`,
      error,
    );
  }
  // The error text returned by the tool may contain user content and will not be forwarded to the error message.
  if (result.isError === true) {
    throw mentionError(
      SERVER_ERROR_CODE,
      PIXCODE_PLUGIN_MENTION_ERROR_CODES.toolFailed,
      `Plugin tool returned an error: ${serverName}/${tool}`,
    );
  }
  const structured = result.structuredContent;
  const parsed = pixcodePluginMentionItemsSchema.safeParse(
    typeof structured === "object" && structured !== null && "items" in structured
      ? (structured as { items: unknown }).items
      : undefined,
  );
  if (!parsed.success) {
    // Only the schema path is reported, not the value: the value comes from the tool results and may be user content.
    const paths = parsed.error.issues
      .slice(0, MAX_REPORTED_ISSUE_PATHS)
      .map((issue) => ["items", ...issue.path].join("."));
    throw mentionError(
      SERVER_ERROR_CODE,
      PIXCODE_PLUGIN_MENTION_ERROR_CODES.resultInvalid,
      `Plugin tool returned invalid mention items: ${serverName}/${tool} (${paths.join(", ")})`,
    );
  }
  return parsed.data;
}

function mentionError(
  jsonRpcCode: number,
  code: PixCodePluginMentionErrorCode,
  message: string,
  cause?: unknown,
): ProtocolRequestError {
  const error = new ProtocolRequestError(jsonRpcCode, message, { code });
  if (cause !== undefined) error.cause = cause;
  return error;
}

function isAuthorizationDenied(error: unknown): boolean {
  return (
    isCoreError(error) &&
    (error.type === CoreErrorType.PermissionDenied ||
      error.type === CoreErrorType.PermissionEscalation)
  );
}

function readMentionErrorCode(error: unknown): string | number | undefined {
  if (!(error instanceof ProtocolRequestError)) return undefined;
  const data = error.data;
  if (typeof data === "object" && data !== null && "code" in data) {
    const code = (data as { code?: unknown }).code;
    if (typeof code === "string") return code;
  }
  return error.code;
}
