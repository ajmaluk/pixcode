/**
 * browser-local-preview module manifest (architecture-governance managed module).
 * Layers: adapters. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const browserLocalPreviewModule = {
  id: "browser-local-preview",
  requires: ["shared"],
  provides: ["browser-local-preview"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
