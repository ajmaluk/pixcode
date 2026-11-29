/**
 * node-repl-call-ledger module manifest (architecture-governance managed module).
 * Layer: adapters (open native socket). Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const nodeReplCallLedgerModule = {
  id: "node-repl-call-ledger",
  requires: ["pixcode-cli"],
  provides: ["node-repl-call-ledger"],
  publicEntrypoints: ["contract.ts"],
} as const;
