/**
 * Second half of the MCP Apps host-side contract: ui/download-file items, tool-input / tool-result payloads, host-provided titleBar, and style variables.
 * hostInfo / hostCapabilities / hostContext directly use the official SDK's `McpUiHostCapabilities` / `McpUiHostContext` without redefining them.
 */

/**
 * An item in `ui/download-file { contents }` — an MCP-standard EmbeddedResource (inline text / blob)
 * or ResourceLink (uri only; the host fetches content via the same plugin server's `resources/read`).
 */
export type McpAppsDownloadFileItem =
  | {
      type: "resource";
      resource: { uri: string; name?: string; mimeType?: string; text?: string; blob?: string };
    }
  | { type: "resource_link"; uri: string; name?: string; mimeType?: string };
/** Max items per ui/download-file call and max decoded size per file (same 50 MiB limit as desktop saveFile). */
export const MCP_APPS_DOWNLOAD_FILE_MAX_ITEMS = 16;
export const MCP_APPS_DOWNLOAD_FILE_MAX_BYTES = 50 * 1024 * 1024;

/** MCP content block (text / image / resource…); the host passes it through without interpreting non-text blocks. */
export type McpAppsContentBlock = Record<string, unknown>;

/** Payloads for `ui/notifications/tool-input` and `tool-result` (same shape as official SDK notification params). */
export interface McpAppsToolInputPayload {
  arguments?: Record<string, unknown>;
}
export interface McpAppsToolResultPayload {
  content?: McpAppsContentBlock[];
  structuredContent?: unknown;
  isError?: boolean;
  _meta?: Record<string, unknown>;
}

/** Panel header drawn by the host above the page viewport; only provided in fullscreen (hostContext allows extra keys). */
export interface McpAppsHostTitleBar {
  height: number;
  leftInset: number;
  viewportLeftInset: number;
}
/** MCP Apps standard style variables (keys defined in official `McpUiStyleVariableKey`); values are CSS text directly usable by the page. */
export type McpAppsStyleVariables = Record<string, string>;
