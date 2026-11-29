/**
 * List of provider-tool-rounds modules (architecture-governance managed module).
 * Layer: app. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const providerToolRoundsModule = {
  id: "provider-tool-rounds",
  requires: ["pixcode-cli"],
  provides: ["provider-tool-rounds"],
  publicEntrypoints: ["contract.ts"],
} as const;
