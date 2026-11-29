/**
 * List of remote-resident-rows-range modules (architecture-governance managed module).
 * Range: rowsRange Host-side execution capability confirmation for read-only hot sessions (residency="resident-only").
 * Layer: app. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const remoteResidentRowsRangeModule = {
  id: "remote-resident-rows-range",
  requires: ["shared", "services"],
  provides: ["remote-resident-rows-range"],
  publicEntrypoints: ["contract.ts"],
} as const;
