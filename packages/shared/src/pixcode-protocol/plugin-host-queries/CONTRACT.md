# plugin-host-queries

Extension process P2 requires the plug-in hosting capabilities provided by the CLI: private storage of sensitive setting values, queries for the App to read the setting values ​​of this plug-in, and MCP tool candidates for the `@` panel of the input box. For complete specifications, see `apps/pixcode-cli/docs/design/v2/plugin-compat.md` "Sensitive Option Storage" "Composer Mention Items".

This module consists of several parts:

- This directory `contract.ts`: App ↔ CLI line format (strict schema) and stable error codes.
- CLI `adapters/src/config/plugin-secrets.adapter.ts`: Read, write, lock, corruption backup of private file `plugin-secrets.json`, and per-layer coverage rules shared by startup and dynamic MCP.
- CLI `bootstrap/src/plugin-secrets.ts`: Cleaning rules for valid values ​​and source projection, diversion and migration on save, reset and uninstall.
- CLI `bootstrap/src/pixcode-protocol/plugin-user-options.ts`: `plugins/readUserOptions` handling.
- CLI `bootstrap/src/pixcode-protocol/plugin-mention-items.ts`: `plugins/mentionItems` processing (session existing MCP connection, results are verified against strict schema).
- `packages/services/src/pixcode-agent/pluginHostQueriesClient.ts`: App-side client; the method-not-found of the old CLI becomes `{ supported: false }`. `getPluginMentionItems` is an optional method of `IPixCodeAgentService`; `readPluginUserOptions` is not on any service object, but is only obtained in the Window Host process through `getPluginUserOptionsReader(services)` of `packages/services/src/node.ts`.

Invariants:

- One set of valid values: runtime MCP expansion, `plugins/list` projection, `plugins/readUserOptions` shared private override rules. User layer private values ​​take precedence over user configuration, Workspace layer read-only private values, and the warehouse `plugins.options` does not provide any value.
- Values ​​are not leaked: logs, diagnostics, and error messages only contain plugin ids, key names, and file paths; `plugins/list` continues to filter sensitive values; readers containing sensitive values ​​do not enter any RPC channels (structurally unreachable, and do not rely on blacklist stripping).
- Do not migrate at startup: read-only paths never write `config.json` or private files; only old sensitive values ​​​​of user configurations can be migrated when saving, old values ​​in the warehouse cannot be migrated.
- Writing order: private file first, then `config.json`; if there is a value in both places if it fails midway, the private file shall prevail when reading.
- Candidates are only taken from the session in the memory: the session is not started or restored; the tool call follows the same authorization chain (hook, permission rules, approval) as `mcp/uiCallTool`, and the rejection is mapped to `plugin_mention_tool_denied`; the error only contains the stability code and plug-in, server, and tool names, without query, rejection reason, and content returned by the tool.
- The old CLI returns method-not-found, and the App treats it as "not supported".
- Evolution: The line format is strict; new fields will cause the old App to fail to parse, and new methods or capabilities must be added.

CLI internal read example (not App protocol; the return value may contain sensitive values ​​and cannot be logged):

```ts
const { file } = await readPluginSecretsFile(resolvePluginSecretsPath(pluginStorageRoot));
// Layers are arranged by user → outer project → inner project; only the discovered project configuration layers are included.
for (const { pluginId, key, value, scope } of resolvePluginSecretOverrides(layers, file)) {
  options[pluginId] = { ...options[pluginId], [key]: value };
  optionSources[pluginId] = { ...optionSources[pluginId], [key]: scope };
}
```
