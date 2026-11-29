import {
  applyContributionMessage,
  resolvePluginManifest,
  validateExtensionManifest,
  type ContributionSnapshot,
} from "#src/extension-host/contract.js";

// Two-step manifest validation: installing a newer plugin on an older host yields incompatible rather than invalid.
export const incompatibleExample = validateExtensionManifest({
  engines: { pixcode: "^2.0.0" },
  unknownField: true,
});

export const invalidExample = validateExtensionManifest({
  engines: { pixcode: "^1.0.0" },
  contributes: { commands: [{ id: "open", titel: "typo" }] },
});

// After Window Host reads plugin.json, it produces static table entries and extension declarations: top-level slots entries use target to point to the opened object;
// unknown slot ids only record diagnostics, and entries referencing undeclared views only mark that entry unavailable.
export const staticEntryExample = resolvePluginManifest(
  { pluginId: "demo@local", name: "demo", rootPath: "/Users/dev/plugins/demo" },
  {
    status: "ok",
    manifest: {
      name: "demo",
      extension: {
        engines: { pixcode: "^1.0.0" },
        main: "./dist/extension.js",
        contributes: { views: [{ id: "panel", title: "Demo" }] },
      },
      slots: {
        "sidePane.launcher": [
          { id: "open-panel", target: { view: "panel" } },
          { id: "broken", target: { view: "missing" } },
        ],
        "future.slot": [{ id: "later", target: { view: "panel" } }],
      },
    },
  },
);

// Receiver holds only the latest snapshot: delta rev must be strictly greater with the same gen, otherwise discard (return null).
const base: ContributionSnapshot = {
  kind: "snapshot",
  gen: 1,
  rev: 1,
  extensions: [{ pluginId: "demo@local", state: "active" }],
  values: {},
};
export const afterDelta = applyContributionMessage(base, {
  kind: "delta",
  gen: 1,
  rev: 2,
  itemId: "demo@local/status",
  scopeKey: "app",
  value: { text: "ready" },
});
