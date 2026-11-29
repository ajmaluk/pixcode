/**
 * List of shortcuts modules (architecture-governance managed module).
 * Layer: ui. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 * The public entrance inherits the files that have been directly referenced by various places before registration, and the caller is not changed during registration.
 */
export const shortcutsModule = {
  id: "shortcuts",
  requires: ["shared", "ui"],
  provides: ["shortcuts"],
  publicEntrypoints: [
    "contract.ts",
    "bindings.ts",
    "conflicts.ts",
    "label.ts",
    "useShortcutBindings.ts",
    "composerShortcuts.ts",
  ],
} as const;
