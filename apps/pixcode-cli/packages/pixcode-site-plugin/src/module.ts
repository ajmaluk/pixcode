/**
 * List of pixcode-site-panel modules (architecture-governance managed module).
 * Layer: app. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const pixcodeSitePanelModule = {
  id: "pixcode-site-panel",
  requires: ["shared"],
  provides: ["pixcode-site-panel"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
