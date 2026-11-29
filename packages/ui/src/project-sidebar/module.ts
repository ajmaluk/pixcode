/**
 * project-sidebar module list (architecture-governance managed module).
 * Layer: ui. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const projectSidebarModule = {
  id: "project-sidebar",
  requires: [
    "resource-manager",
    "services",
    "shared",
    "ui",
    "conversation-workspace-target",
    "web-remote-control-ui",
    "remote-connection-flow",
    "data-sync",
    "managed-worktree-ui",
    // Grouped session rows reuse the same hover card (docs/ui/task-row-hover-details.md).
    "task-row-hover",
    // The main navigation hangs the nav.primary slot component (docs/plugins/extension-host.md §16.4).
    "extension-slots",
  ],
  provides: ["project-sidebar"],
  publicEntrypoints: [
    "index.tsx",
    "contract.ts",
    "remote-project-connection.ts",
    "useSavedWorkflowProjectOptions.ts",
    "RemoteProjectMenu.tsx",
    "WorkspaceDragOverlay.tsx",
    "useRemoteProjectConnectionPresentation.ts",
    "OfflineRemoteProjectRows.tsx",
    "RemoteConversationDisconnected.tsx",
  ],
} as const;
