/**
 * workspace-plugin-declaration module manifest (architecture-governance managed module).
 * Layers: adapters. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const workspacePluginDeclarationModule = {
  id: "workspace-plugin-declaration",
  requires: ["plugin-discovery", "pixcode-cli"],
  provides: ["workspace-plugin-declaration"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
