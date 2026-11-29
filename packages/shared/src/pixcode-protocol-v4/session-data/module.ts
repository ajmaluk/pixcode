/**
 * protocol-session-data module manifest (architecture-governance managed module).
 * Layer: domain. Keep architecture-policy.yaml in sync when modifying requires (the checker enforces consistency).
 */
export const protocolSessionDataModule = {
  id: "protocol-session-data",
  requires: [],
  provides: ["protocol-session-data"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
