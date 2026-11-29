/**
 * cli-session-data-files module manifest (architecture-governance managed module).
 * Layers: adapters. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const cliSessionDataFilesModule = {
  id: "cli-session-data-files",
  requires: [],
  provides: ["cli-session-data-files"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
