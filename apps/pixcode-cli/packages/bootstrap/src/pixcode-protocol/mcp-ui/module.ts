/**
 * List of mcp-ui modules (architecture-governance managed module).
 * app layer: `mcp/readResource`, `mcp/uiCallTool`, `mcp/uiReadResource` three app→agent protocol method processors,
 * And fail-closed verification of serverName ownership (any configured MCP server can render MCP App).
 */
export const mcpUiModule = {
  id: "mcp-ui",
  requires: ["pixcode-cli", "shared", "mcp-apps-protocol"],
  provides: ["mcp-ui-handlers"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
