/**
 * windows-git-bash-discovery module manifest (architecture-governance managed module).
 * Layer: adapters. When modifying requires, update architecture-policy.yaml in sync (checker validates consistency between both).
 */
export const windowsGitBashDiscoveryModule = {
  id: "windows-git-bash-discovery",
  requires: [],
  provides: ["windows-git-bash-discovery"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
