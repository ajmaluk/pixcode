/**
 * local-ttft-cli module manifest (architecture-governance managed module).
 * Layers: adapters. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const localTtftCliModule = {
  id: "local-ttft-cli",
  requires: ["shared", "pixcode-cli"],
  provides: ["local-ttft-cli"],
  publicEntrypoints: ["contract.ts"],
} as const;
