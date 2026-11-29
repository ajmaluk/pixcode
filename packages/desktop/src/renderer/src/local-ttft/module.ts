/**
 * local-ttft-desktop module list (architecture-governance managed module).
 * Layer: ui. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const localTtftDesktopModule = {
  id: "local-ttft-desktop",
  requires: ["shared", "ui"],
  provides: ["local-ttft-desktop"],
  publicEntrypoints: ["contract.ts"],
} as const;
