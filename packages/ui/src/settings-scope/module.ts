/**
 * List of settings-scope modules (architecture-governance managed module).
 * Layer: contract < domain (grouping/default selection/selected item parsing pure function) < app (useSettingsScope state owner, useSettingsScopeForm form device owner) < ui (form device context, offline prompt).
 * Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const settingsScopeModule = {
  id: "settings-scope",
  requires: [
    "services",
    "shared",
    "ui",
    "conversation-workspace-target",
    "workspace-config-catalog",
  ],
  provides: ["settings-scope"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
