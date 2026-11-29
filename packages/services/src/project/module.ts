/**
 * Project module list (architecture-governance managed module).
 * Layers: adapters. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const projectModule = {
  id: "project",
  requires: ["project-storage", "services", "shared"],
  provides: ["project"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
