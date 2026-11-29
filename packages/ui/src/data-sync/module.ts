/**
 * List of data-sync modules (architecture-governance managed module).
 * Layer: contract < domain (relatively pure function) < app (category adapter, pop-up window status) < ui (setting page, pop-up window, index).
 * Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const dataSyncModule = {
  id: "data-sync",
  requires: ["services", "shared", "ui", "conversation-workspace-target"],
  provides: ["data-sync"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
