/**
 * ui-preinstalled-tools module list (architecture-governance managed module).
 * Layer: ui. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const uiPreinstalledToolsModule = {
  id: "ui-preinstalled-tools",
  requires: ["ui", "shared", "preinstalled-tools-contract"],
  provides: ["ui-preinstalled-tools"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
