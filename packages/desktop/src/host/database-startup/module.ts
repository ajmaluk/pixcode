/**
 * host-database-startup module manifest (architecture-governance managed module).
 * Layers: adapters. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const hostDatabaseStartupModule = {
  id: "host-database-startup",
  requires: ["project-storage", "shared", "desktop"],
  provides: ["host-database-startup"],
  publicEntrypoints: [
    "contract.ts",
    "tasksStorageWorker.ts",
    "hostDatabaseStartup.ts",
    "storagePreparationProcesses.ts",
  ],
} as const;
