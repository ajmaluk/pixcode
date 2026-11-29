/**
 * cli-official-command-endpoint module manifest (architecture-governance managed module).
 * Layers: adapters. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const cliOfficialCommandEndpointModule = {
  id: "cli-official-command-endpoint",
  requires: ["shared", "pixcode-cli"],
  provides: ["cli-official-command-endpoint"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
