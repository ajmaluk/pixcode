/**
 * cli-subagent-config module manifest (architecture-governance managed module).
 * Layer:domain. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const cliSubagentConfigModule = {
  id: "cli-subagent-config",
  requires: ["shared"],
  provides: ["cli-subagent-config"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
