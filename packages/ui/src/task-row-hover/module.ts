/**
 * List of task-row-hover modules (architecture-governance managed module).
 * Layer: ui. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const taskRowHoverModule = {
  id: "task-row-hover",
  requires: ["managed-worktree-ui", "shared", "ui"],
  provides: ["task-row-hover"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
