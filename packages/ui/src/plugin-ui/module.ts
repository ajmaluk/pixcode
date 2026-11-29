/**
 * plugin-ui module list (architecture-governance managed module).
 * ui layer: plug-in UI inline card, sidebar tab, MCP Apps host state machine wiring, MessagePort transmission.
 * Layer sequence domain → app → adapters → components: domain is a pure function, app manages the life cycle, adapters bind external capabilities, and components render.
 * See this module CONTRACT.md for behavioral boundaries.
 */
export const pluginUiModule = {
  id: "plugin-ui",
  requires: ["services", "ui", "shared", "mcp-apps-protocol", "plugin-ui-bridge", "plugin-sandbox"],
  provides: ["plugin-ui-components"],
  publicEntrypoints: ["index.ts", "contract.ts", "hostPrimitives.ts"],
} as const;
