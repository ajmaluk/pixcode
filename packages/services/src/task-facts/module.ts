/**
 * task-facts module list (architecture-governance managed module).
 * Layer: app. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const taskFactsModule = {
  id: "task-facts",
  requires: ["shared"],
  provides: ["task-facts"],
  publicEntrypoints: ["index.ts", "contract.ts", "repairSubagentTaskIndex.ts"],
} as const;
