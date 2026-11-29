/**
 * List of remote-projects modules (architecture-governance managed module).
 * Layers: adapters. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const remoteProjectsModule = {
  id: "remote-projects",
  requires: ["services", "shared", "project-storage"],
  provides: ["remote-projects"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
