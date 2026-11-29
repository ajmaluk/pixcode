/**
 * List of bot-project-runtime modules (architecture-governance managed module).
 * Layer: app. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const botProjectRuntimeModule = {
  id: "bot-project-runtime",
  requires: ["services", "shared", "remote-projects"],
  provides: ["bot-project-runtime"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
