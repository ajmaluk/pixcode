/**
 * List of session-tool-presentation modules (architecture-governance managed module).
 * Layer: ui. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const sessionToolPresentationModule = {
  id: "session-tool-presentation",
  requires: ["ui"],
  provides: ["session-tool-presentation"],
  publicEntrypoints: ["contract.ts"],
} as const;
