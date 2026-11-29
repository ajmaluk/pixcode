export const pluginDiscoveryModule = {
  id: "plugin-discovery",
  requires: ["pixcode-cli", "shared"],
  provides: ["plugin-discovery"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
