/**
 * extension-slots module list (architecture-governance managed module).
 * Renderer: Contribution table snapshot store, composer.status slot, startup page "extended" partition, extended view tab, screen session report.
 * The sequence domain → app → adapters → components.
 */
export const extensionSlotsModule = {
  id: "extension-slots",
  requires: [
    "ui",
    "shared",
    "services",
    "plugin-ui",
    "extension-host-protocol",
    "mcp-apps-protocol",
  ],
  provides: ["extension-slots-components"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
