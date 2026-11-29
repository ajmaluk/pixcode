/**
 * plugin-sandbox module manifest (architecture-governance managed module).
 * Electron adaptation layer: `pixcode-sandbox://` scheme, sandbox registry, CSP generation, guest policy, user gesture agent,
 * Host registration adapter, host/guest preload, trusted relay shell and page-side window.pixcode alias (thin wrapper on the official app).
 */
export const pluginSandboxModule = {
  id: "plugin-sandbox",
  requires: ["desktop", "shared", "mcp-apps-protocol", "gen-ui-protocol"],
  provides: ["plugin-sandbox-registry", "plugin-sandbox-platform"],
  publicEntrypoints: ["index.ts", "contract.ts", "aliasRuntime.ts", "aliasApi.ts"],
} as const;
