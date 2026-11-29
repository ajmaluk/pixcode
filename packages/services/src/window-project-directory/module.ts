/**
 * window-project-directory module list (architecture-governance managed module).
 * Layers: adapters. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const windowProjectDirectoryModule = {
  id: "window-project-directory",
  requires: ["project", "remote-projects", "rpc", "services", "shared"],
  provides: ["window-project-directory"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
