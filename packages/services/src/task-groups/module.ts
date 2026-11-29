/**
 * task-groups module list (architecture-governance managed module).
 * Layers: adapters. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const taskGroupsModule = {
  id: "task-groups",
  requires: ["services", "session", "shared"],
  provides: ["task-groups"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
