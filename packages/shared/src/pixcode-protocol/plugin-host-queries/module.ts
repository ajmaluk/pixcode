/**
 * plugin-host-queries module manifest (architecture-governance managed module).
 * Scope: Extension host P2 plugin host queries — sensitive option private storage and plugins/readUserOptions (extension host §16.7),
 * plugins/mentionItems (§16.6); wire format is in this directory, CLI-side implementation in adapters/bootstrap, App-side client in services.
 * Spec: apps/pixcode-cli/docs/design/v2/plugin-compat.md "Sensitive Option Storage", "Composer Mention Items".
 * Layer: app. When modifying requires, update architecture-policy.yaml in sync (checker validates consistency between both).
 */
export const pluginHostQueriesModule = {
  id: "plugin-host-queries",
  requires: ["services", "shared", "pixcode-cli"],
  provides: ["plugin-host-queries"],
  publicEntrypoints: [
    "contract.ts",
    "../../../../../apps/pixcode-cli/packages/adapters/src/config/plugin-secrets.adapter.ts",
    "../../../../../apps/pixcode-cli/packages/bootstrap/src/plugin-secrets.ts",
    "../../../../../apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/plugin-user-options.ts",
    "../../../../../apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/plugin-mention-items.ts",
    "../../../../services/src/pixcode-agent/pluginHostQueriesClient.ts",
  ],
} as const;
