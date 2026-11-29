/**
 * side-pane-full-view module manifest (architecture-governance managed module).
 * Layer: ui. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const sidePaneFullViewModule = {
  id: "side-pane-full-view",
  requires: ["shared", "ui"],
  provides: ["side-pane-full-view"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
