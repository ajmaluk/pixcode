/**
 * cli-memory-diagnostics module manifest (architecture-governance managed module).
 * Layers: adapters. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const cliMemoryDiagnosticsModule = {
  id: "cli-memory-diagnostics",
  requires: ["shared", "pixcode-cli", "agent-crash-diagnostic"],
  provides: ["cli-memory-diagnostics"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
