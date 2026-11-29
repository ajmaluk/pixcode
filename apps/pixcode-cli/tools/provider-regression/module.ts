/**
 * provider-regression module list (architecture-governance managed module).
 * Layers: adapters. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const providerRegressionModule = {
  id: "provider-regression",
  requires: ["pixcode-cli", "provider", "provider-node", "shared"],
  provides: ["provider-regression"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
