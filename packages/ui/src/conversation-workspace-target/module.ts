/**
 * conversation-workspace-target module list (architecture-governance managed module).
 * Layer: app. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const conversationWorkspaceTargetModule = {
  id: "conversation-workspace-target",
  requires: ["shared", "ui"],
  provides: ["conversation-workspace-target"],
  publicEntrypoints: [
    "index.ts",
    "contract.ts",
    "purpose.ts",
    "sourceIdentity.ts",
    "workbenchTarget.ts",
    "usePluginCreator.ts",
    "PluginAddMenu.tsx",
  ],
} as const;
