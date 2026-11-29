/**
 * web-platform module manifest (architecture-governance managed module).
 * Layer: adapters. Update architecture-policy.yaml in sync when modifying requires (checked by the verifier).
 */
export const webPlatformModule = {
  id: "web-platform",
  requires: ["shared", "ui", "web"],
  provides: ["web-platform"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
