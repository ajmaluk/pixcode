/**
 * mcp-apps-protocol module manifest (architecture-governance managed module).
 * Pure domain: MCP Apps PixCode extension constants, `_meta` normalization, `display.ui` schema, and sandbox contract types; zero IO.
 * Page <-> host wire protocol is handled by the official `@modelcontextprotocol/ext-apps`; this module no longer holds a state machine.
 */
export const mcpAppsProtocolModule = {
  id: "mcp-apps-protocol",
  requires: [],
  provides: ["mcp-apps-protocol"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
