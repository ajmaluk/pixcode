/**
 * project-storage module list (architecture-governance managed module).
 * Layers: adapters. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const projectStorageModule = {
  id: "project-storage",
  requires: ["shared", "sqlite-migrations", "services", "session", "task-groups"],
  provides: ["project-storage"],
  publicEntrypoints: ["index.ts", "contract.ts", "startup.ts", "startup-entry.ts"],
} as const;
