/**
 * project-catalog module list (architecture-governance managed module).
 * Layer: app. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const projectCatalogModule = {
  id: "project-catalog",
  requires: ["project", "remote-projects"],
  provides: ["project-catalog"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
