/**
 * sqlite-migrations module manifest (architecture-governance managed module).
 * Layer: adapters. Keep architecture-policy.yaml in sync when modifying requires (checked by the linter).
 */
export const sqliteMigrationsModule = {
  id: "sqlite-migrations",
  requires: [],
  provides: ["sqlite-migrations"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
