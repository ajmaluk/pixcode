/**
 * List of selection-comment modules (architecture-governance managed module).
 * Layer: ui. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const selectionCommentModule = {
  id: "selection-comment",
  requires: ["ui"],
  provides: ["selection-comment"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
