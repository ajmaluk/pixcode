/**
 * workspace-mcp-trust module list (architecture-governance managed module).
 * Layers: adapters. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const workspaceMcpTrustModule = {
  id: "workspace-mcp-trust",
  requires: ["pixcode-cli", "shared"],
  provides: ["workspace-mcp-trust"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
