/**
 * cli-session-execution module manifest (architecture-governance managed module).
 * Layer: app. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const cliSessionExecutionModule = {
  id: "cli-session-execution",
  requires: ["shared", "pixcode-cli"],
  provides: ["cli-session-execution"],
  publicEntrypoints: [
    "index.ts",
    "contract.ts",
    "../../../core/src/runtime/permission-full-access.ts",
  ],
} as const;
