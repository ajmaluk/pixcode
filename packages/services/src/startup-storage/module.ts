/**
 * startup-storage module manifest (architecture-governance managed module).
 * Layers: adapters. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const startupStorageModule = {
  id: "startup-storage",
  requires: ["sqlite-migrations"],
  provides: ["startup-storage"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
