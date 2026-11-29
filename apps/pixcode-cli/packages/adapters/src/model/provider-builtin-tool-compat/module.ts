/**
 * List of provider-builtin-tool-compat modules (architecture-governance managed module).
 * Layers: adapters. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const providerBuiltinToolCompatModule = {
  id: "provider-builtin-tool-compat",
  requires: [],
  provides: ["provider-builtin-tool-compat"],
  publicEntrypoints: ["contract.ts"],
} as const;
