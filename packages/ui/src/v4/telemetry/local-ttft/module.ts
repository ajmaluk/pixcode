/**
 * local-ttft-renderer module list (architecture-governance managed module).
 * Layer: ui. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const localTtftRendererModule = {
  id: "local-ttft-renderer",
  requires: ["shared", "ui"],
  provides: ["local-ttft-renderer"],
  publicEntrypoints: ["contract.ts"],
} as const;
