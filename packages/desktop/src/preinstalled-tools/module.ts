/**
 * desktop-preinstalled-tools module manifest (architecture-governance managed module).
 * Layers: adapters. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const desktopPreinstalledToolsModule = {
  id: "desktop-preinstalled-tools",
  requires: ["desktop", "services", "shared", "preinstalled-tools-contract"],
  provides: ["desktop-preinstalled-tools"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
