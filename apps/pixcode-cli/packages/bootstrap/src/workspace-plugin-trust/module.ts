/**
 * workspace-plugin-trust module list (architecture-governance managed module).
 * Layers: adapters. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const workspacePluginTrustModule = {
  id: "workspace-plugin-trust",
  requires: ["shared", "pixcode-cli"],
  provides: ["workspace-plugin-trust"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
