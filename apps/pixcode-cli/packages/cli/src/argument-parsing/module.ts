/**
 * cli-arguments module list (architecture-governance managed module).
 * Layers: adapters. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const cliArgumentsModule = {
  id: "cli-arguments",
  requires: [],
  provides: ["cli-arguments"],
  publicEntrypoints: ["../arguments.ts", "contract.ts"],
} as const;
