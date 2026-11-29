/**
 * workspace-plugin-preview module list (architecture-governance managed module).
 * Layer: ui. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const workspacePluginPreviewModule = {
  id: "workspace-plugin-preview",
  requires: ["shared", "ui"],
  provides: ["workspace-plugin-preview"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
