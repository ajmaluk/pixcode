/**
 * List of data-sync-service modules (architecture-governance managed module).
 * Layer: app. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const dataSyncServiceModule = {
  id: "data-sync-service",
  requires: ["services", "shared"],
  provides: ["data-sync-category-service", "device-sync-state-service", "user-config-sync-service"],
  publicEntrypoints: ["index.ts", "contract.ts", "node.ts"],
} as const;
