/**
 * local-ttft-contract module manifest (architecture-governance managed module).
 * Layer: contract. Keep architecture-policy.yaml in sync when modifying requires (checked by the governance validator).
 */
export const localTtftContractModule = {
  id: "local-ttft-contract",
  requires: [],
  provides: ["local-ttft-contract"],
  publicEntrypoints: ["contract.ts"],
} as const;
