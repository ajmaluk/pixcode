/**
 * List of skill-live-catalog modules (architecture-governance managed module).
 * Layer: app. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const skillLiveCatalogModule = {
  id: "skill-live-catalog",
  requires: ["pixcode-cli", "shared", "live-config-watch"],
  provides: ["skill-live-catalog"],
  publicEntrypoints: ["listing.ts", "listing-metadata.ts", "contract.ts"],
} as const;
