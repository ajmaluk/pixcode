/**
 * Storage module list: Disk usage scanning and cleaning in the "Storage Management" settings page.
 * The dependency declaration is consistent with architecture-policy.yaml; only contract.ts is exposed to the outside world.
 */
export const storageModule = {
  id: "storage",
  requires: ["shared", "rpc", "services"],
  provides: ["storage-service"],
  publicEntrypoints: ["contract.ts"],
} as const;
