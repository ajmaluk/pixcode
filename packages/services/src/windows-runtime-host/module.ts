/**
 * windows-runtime-host module list (architecture-governance managed module).
 * Layers: adapters. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const windowsRuntimeHostModule = {
  id: "windows-runtime-host",
  requires: ["services"],
  provides: ["windows-runtime-host"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
