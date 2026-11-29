/**
 * ui-file-menu module list (architecture-governance managed module).
 * Layer: ui. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const uiFileMenuModule = {
  id: "ui-file-menu",
  requires: ["shared", "ui"],
  provides: ["ui-file-menu"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
