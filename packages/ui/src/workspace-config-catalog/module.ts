/**
 * workspace-config-catalog module inventory (architecture-governance managed module).
 * Layer: ui. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const workspaceConfigCatalogModule = {
  id: "workspace-config-catalog",
  requires: ["services", "shared", "ui"],
  provides: ["workspace-config-catalog"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
