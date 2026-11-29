/**
 * provider-provisioning-status module list (architecture-governance managed module).
 * Layer: app. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const providerProvisioningStatusModule = {
  id: "provider-provisioning-status",
  requires: ["services", "shared"],
  provides: ["provider-provisioning-status-service"],
  publicEntrypoints: ["index.ts", "contract.ts", "node.ts"],
} as const;
