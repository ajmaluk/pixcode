/**
 * composer-edit-mode module manifest (architecture-governance managed module).
 * Layer: ui. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const composerEditModeModule = {
  id: "composer-edit-mode",
  requires: ["shared", "ui"],
  provides: ["composer-edit-mode"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
