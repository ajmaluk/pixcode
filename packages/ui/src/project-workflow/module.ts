/**
 * project-workflow module list (architecture-governance managed module).
 * Layer: app. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const projectWorkflowModule = {
  id: "project-workflow",
  requires: ["shared", "ui", "project-sidebar"],
  provides: ["project-workflow"],
  publicEntrypoints: [
    "contract.ts",
    "useWorkflowRunSave.ts",
    "WorkflowRunSaveControls.tsx",
    "WorkflowRunPaneSaveSlots.tsx",
  ],
} as const;
