/**
 * plugin-ui-bridge module manifest (architecture-governance managed module).
 * Host-side service: read and verify the plug-in `ui://` resource, register the sandbox with main, and proxy tool calls initiated by the UI,
 * And the registration/claim/passback channel of App-Provided Tools (appToolsContract.ts).
 */
export const pluginUiBridgeModule = {
  id: "plugin-ui-bridge",
  requires: ["services", "shared", "mcp-apps-protocol"],
  provides: ["plugin-ui-bridge-service"],
  publicEntrypoints: ["index.ts", "contract.ts", "appToolsContract.ts", "samplingContract.ts"],
} as const;
