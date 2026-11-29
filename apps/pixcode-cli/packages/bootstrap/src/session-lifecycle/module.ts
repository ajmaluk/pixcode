/**
 * List of session-lifecycle modules (architecture-governance managed module).
 * Layer: app. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const sessionLifecycleModule = {
  id: "session-lifecycle",
  requires: ["shared"],
  provides: ["session-lifecycle"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
