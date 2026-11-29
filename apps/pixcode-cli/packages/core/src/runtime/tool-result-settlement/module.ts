/**
 * tool-result-settlement module list (architecture-governance managed module).
 * Layer: app. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const toolResultSettlementModule = {
  id: "tool-result-settlement",
  requires: ["pixcode-cli", "session-features"],
  provides: ["tool-result-settlement"],
  publicEntrypoints: ["../methods/tool-result-settlement.ts", "contract.ts"],
} as const;
