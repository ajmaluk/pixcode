/**
 * List of bash-cmd-readonly-policy modules (architecture-governance managed module).
 * Layer: app. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const bashCmdReadonlyPolicyModule = {
  id: "bash-cmd-readonly-policy",
  requires: ["pixcode-cli"],
  provides: ["bash-cmd-readonly-policy"],
  publicEntrypoints: ["../handlers/bash-cmd-readonly-policy.ts", "contract.ts"],
} as const;
