/* Structured identifier sent by the official Server MCP when a tool call is blocked or fails.
 *
 * The server renders it as **JSON text inside the tool error content** (not `_meta`):
 * `{"error_code":"quota_exceeded","message":"...","request_id":"..."}`
 * See `ToolError.Error()` in pixcode-server `internal/domain/servermcp/toolerror.go`.
 *
 * It lives in shared because three consumers belong to different packages:
 * - `apps/pixcode-cli/packages/core`: parses MCP results and carries the code into the tool result display;
 * - `packages/shared/src/pixcode-protocol-v4/rows.ts`: the row schema validates the code;
 * - `packages/ui`: picks the composer hint copy and action based on the code.
 * All three must share one source; otherwise a new code is recognized on one side and dropped on another.
 */

/**
 * Codes the client uses to change UI behavior.
 *
 * The server also has `internal_error`, **deliberately excluded here**: it is the catch-all mask for
 * "everything else failed" (details stay in server logs only), and since users cannot resolve it
 * themselves, no hint should be shown.
 */
export const OFFICIAL_MCP_TOOL_ERROR_CODES = ["quota_exceeded", "coding_plan_required"] as const;

export type OfficialMcpToolErrorCode = (typeof OFFICIAL_MCP_TOOL_ERROR_CODES)[number];

const OFFICIAL_MCP_TOOL_ERROR_CODE_SET = new Set<string>(OFFICIAL_MCP_TOOL_ERROR_CODES);

export interface OfficialMcpToolError {
  code: OfficialMcpToolErrorCode;
  /** Human-readable English message from the server; used only for logs and troubleshooting, UI copy goes through i18n. */
  message?: string;
  /** Server request id, for cross-checking against backend logs. */
  requestId?: string;
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

/**
 * Parses the structured identifier out of the tool error text.
 *
 * Strict parsing: it must be a JSON object whose `error_code` matches a known code, otherwise undefined.
 * No message-text fallback matching -- that would silently break the moment the server rewords a sentence.
 */
export function parseOfficialMcpToolError(text: string): OfficialMcpToolError | undefined {
  const trimmed = text.trim();
  // Filter out the vast majority of ordinary error text by leading character so not every failure reaches JSON.parse.
  if (!trimmed.startsWith("{")) return undefined;

  let payload: unknown;
  try {
    payload = JSON.parse(trimmed) as unknown;
  } catch {
    return undefined;
  }
  if (typeof payload !== "object" || payload === null) return undefined;

  const record = payload as Record<string, unknown>;
  const code = readString(record.error_code);
  if (!code || !OFFICIAL_MCP_TOOL_ERROR_CODE_SET.has(code)) return undefined;

  const message = readString(record.message);
  const requestId = readString(record.request_id);
  return {
    code: code as OfficialMcpToolErrorCode,
    ...(message ? { message } : {}),
    ...(requestId ? { requestId } : {}),
  };
}
