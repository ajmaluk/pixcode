# Restore Legacy Sessions Official Plugin

## Background

Legacy PixCode session snapshots are stored in `~/.pixcode/v2/sessions`. Migration capability has been verified as a local skill; it can list old agents, workspaces, and conversations and restore selected historical conversations into the new PixCode task index and CLI session DB.

To avoid default sessions exposing high-risk local migration capability, this skill needs to be wrapped as an official plugin but disabled by default. Only after the user explicitly enables it can new sessions see the migration skill and command.

## Plugin Identity

- Plugin name: `restore-legacy-sessions`
- Plugin id: `restore-legacy-sessions@pixcode-plugins-official`
- Version: `0.1.0`
- Type: official bundled plugin
- Default state: disabled

This plugin is not added to `DEFAULT_ENABLED_OFFICIAL_PLUGIN_IDS`; therefore, like `ios-simulator` / `android-emulator`, it injects capability only after the user explicitly enables it.

## Contents

The plugin package is located at:

```text
apps/pixcode-cli/packages/restore-legacy-sessions-plugin/
```

It contains:

```text
.pixcode-plugin/plugin.json
README.md
package.json
skills/restore-legacy-sessions/SKILL.md
skills/restore-legacy-sessions/scripts/scan-legacy-sessions.mjs
skills/restore-legacy-sessions/scripts/restore-conversation.mjs
commands/restore-legacy-sessions.md
```

This is a skill-only / command-only plugin; it does not declare `mcpServers` and does not start a long-running MCP server. Migration scripts are executed by the agent on demand through local Node.js.

## Behavior Boundaries

- The default source directory is `~/.pixcode/v2/sessions`.
- Only when the user explicitly requests reading another directory is `--legacy-dir <path>` passed to override the default source.
- Destinations remain:
  - `~/.pixcode/v2/tasks-index.sqlite`
  - `~/.pixcode/cli/db/db.sqlite`
- A timestamped backup must be created before restoration.
- The provider for restored legacy sessions is fixed to `glm`.
- Do not write `migration_source` or `meta_json.migrationSource`.
- Do not start the old runtime.
- Do not rewrite user continuation messages in existing new tasks.

## Enablement

CLI:

```sh
pixcode plugins enable restore-legacy-sessions
```

In session:

```text
/plugins enable restore-legacy-sessions
```

The change takes effect for new sessions. After enabling, the following can be used:

```text
/restore-legacy-sessions
```

Or directly request `$restore-legacy-sessions`.

## Packaging

Official plugin seed logic needs to discover this plugin in source runs, Electron packaged layout, and SEA runtime.

- `apps/pixcode-cli/packages/bootstrap/src/app/official-plugin-definitions.ts` registers official plugin root candidates.
- `apps/pixcode-cli/packages/cli/scripts/sea-official-plugin-assets.mjs` registers the SEA asset with `requiresRuntime: false`.
- Because there is no MCP runtime, the seed stage does not need to rewrite `.pixcode-plugin/plugin.json`.

## Verification

- `pixcode plugins list` can see `restore-legacy-sessions@pixcode-plugins-official`, disabled by default.
- Disabled state does not inject skill roots or command roots.
- After enable, `skillCount = 1` and `commandRootCount = 1`.
- The SEA asset manifest includes `skills/restore-legacy-sessions/SKILL.md`, the two scripts, and `commands/restore-legacy-sessions.md`.
- `pnpm typecheck`
- `pnpm lint`
