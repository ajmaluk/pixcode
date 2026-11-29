/**
 * composer-toolbar-layout module manifest (architecture-governance managed module).
 * Layer: ui. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const composerToolbarLayoutModule = {
  id: "composer-toolbar-layout",
  requires: [],
  provides: ["composer-toolbar-layout"],
  publicEntrypoints: ["../prompt-editor/useComposerToolbarFit.ts", "contract.ts"],
} as const;
