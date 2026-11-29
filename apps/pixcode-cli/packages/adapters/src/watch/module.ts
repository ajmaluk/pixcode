/**
 * live-config-watch module manifest (architecture-governance managed module).
 * Layers: adapters. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const liveConfigWatchModule = {
  id: "live-config-watch",
  requires: ["pixcode-cli", "plugin-discovery", "workspace-plugin-declaration"],
  provides: ["live-config-watch"],
  publicEntrypoints: ["watched-source.ts", "contract.ts", "../plugins/live-inventory.ts"],
} as const;
