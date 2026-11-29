/**
 * List of workflow-tool-entrypoints modules (architecture-governance managed module).
 * Layer: app. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const workflowToolEntrypointsModule = {
  id: "workflow-tool-entrypoints",
  requires: ["pixcode-cli"],
  provides: ["workflow-tool-entrypoints"],
  publicEntrypoints: [
    "../handlers/amend-workflow.ts",
    "../handlers/list-models.ts",
    "../handlers/fill-workflow-hole.ts",
    "contract.ts",
  ],
} as const;
