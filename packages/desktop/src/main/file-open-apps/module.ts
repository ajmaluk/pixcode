/**
 * file-open-apps module list (architecture-governance managed module).
 * Layers: adapters. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const fileOpenAppsModule = {
  id: "file-open-apps",
  requires: ["shared"],
  provides: ["file-open-apps"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
