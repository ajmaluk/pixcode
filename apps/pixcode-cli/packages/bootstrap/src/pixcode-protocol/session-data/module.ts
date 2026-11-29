/**
 * cli-session-data module manifest (architecture-governance managed module).
 * Layer: app. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const cliSessionDataModule = {
  id: "cli-session-data",
  requires: ["shared", "pixcode-cli"],
  provides: ["cli-session-data"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
