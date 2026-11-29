/**
 * web-auth module manifest (architecture-governance managed module).
 * Layer: app. Update architecture-policy.yaml in sync when modifying requires (checked by the verifier).
 */
export const webAuthModule = {
  id: "web-auth",
  requires: ["mobile-ui", "shared", "ui"],
  provides: ["web-auth"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
