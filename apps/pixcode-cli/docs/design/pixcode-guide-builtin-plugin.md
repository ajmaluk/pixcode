# Built-in plug-in: pixcode-guide (usage and self-diagnosis guide)

> Spec v2 · 2026-07-01 · Actual measurement based on staging branch source code

## Target

Provide an official plug-in `pixcode-guide` that is built into the package and enabled by default. Its skill set allows agents and users to:

1. Correctly configure PixCode’s five types of extension resources: MCP, commands, skills, hooks, and plugins.
2. When there is a problem with the configuration, localize it **category-by-category** and perform self-repair**.

The ultimate goal: **With the skills of this plug-in alone, the agent can diagnose and fix configuration problems by itself** - without relying on external documentation, all actions fall on the executable `pixcode` subcommand and explicit configuration file editing.

## Why is the built-in plug-in enabled by default?

- It is a **pure content** plug-in like `skill-creator` / `document-skills` (only `skills/`, no MCP, no system dependencies), safe `defaultEnabled: true`, and can be used out of the box.
- Reuse the existing official plug-in seed link: Shouchi materializes the plug-ins in the bundle to `<storageRoot>/cache/pixcode-plugins-official/<name>/<version>/`, and writes them into the official marketplace.json.
- Users can deactivate it on the plug-in management page (built-in plug-ins can only be deactivated and cannot be uninstalled).

## Register change points (only two manual lists)

| File | Change | Function |
|---|---|---|
| `apps/pixcode-cli/packages/bootstrap/src/app/official-plugin-definitions.ts` | Added `OFFICIAL_PLUGIN_DEFINITIONS` entry, `defaultEnabled: true` | Runtime seed + automatically enter `DEFAULT_ENABLED_OFFICIAL_PLUGIN_IDS`, two readers (CLI `resolvePixCodePlugins`, application startup `resolveStartupPlugins`) will be enabled by default |
| `apps/pixcode-cli/packages/cli/scripts/sea-official-plugin-assets.mjs` | Added `officialSeaPlugins` entry, `requiresRuntime: false` | Enter SEA single executable file; `requiresRuntime:false` skips `dist/mcp/server.js` verification |

The rest of the readers (`bundled-plugins.ts` seed, `writeOfficialMarketplace`, `getPixCodePluginsOverview` retrievable built-in list, plugin root injection of skills/commands) are automatically derived from `OFFICIAL_PLUGIN_DEFINITIONS` without modification.

> ⚠️ The built-in plug-in has multiple reading entrances. The default set of enabled dependencies `officialPluginsEnabledByDefault` is passed through **every** discovery entry. Historically, `resolveStartupPlugins` was missed (commit c0120fa), causing `pixcode plugins list` to show that it is enabled but `/skill <name>` in the session reported not found. Acceptance must run both the CLI list and the real session.

## Plug-in directory structure

```
apps/pixcode-cli/packages/pixcode-guide-plugin/
├── .pixcode-plugin/plugin.json # List: name=pixcode-guide, skills="skills"
├── package.json # @pixcode/pixcode-guide-plugin (SEA script reads by packageName)
├── README.md
└── skills/
    ├── pixcode-configuration-guide/SKILL.md # General outline: Five types of resource location/priority + routing to diagnostic skills
    ├── diagnosing-mcp/SKILL.md
    ├── diagnosing-skills/SKILL.md
    ├── diagnosing-commands/SKILL.md
    ├── diagnosing-hooks/SKILL.md
    └── diagnosing-plugins/SKILL.md
```

## Skill design

> The skill text is intended for **users and external agents** and is written in **formal and professional English**, and **does not contain any internal source code** (no `file:line`, function name, commit number, internal registration process). What is retained is what the user really needs: CLI commands, configuration file paths, priority and merge rules, and diagnostic codes. This spec and code comments remain in Chinese.

### pixcode-configuration-guide (general outline)
Configure a general table of the **position, scope, priority, and merge rules** of five types of resources, plus selection suggestions for "where should I allocate them?"; at the end, each type of problem is routed to the corresponding `diagnosing-*` skill.

### diagnostic-* (five diagnostic skills)
Unified structure, each directly executable:
1. **Configuration location and priority** - The exact file path and coverage order of each type of resource read at the user/project level.
2. **Inspect command**——`pixcode <plugins|skills|commands> list --json` / `inspect --json` and other structured diagnostic entrances (self-healing skeleton).
3. **Common pitfalls table** - symptoms → root causes → code detection points → repair actions.
4. **Positioning process** - ordered commands + file inspection, converging into a clear repair action.
5. **Self-healing action** - the exact edit or command corresponding to each pitfall.

## Key facts (align source code, fix old documentation)

- **The user's main configuration is `~/.pixcode/cli/config.json`** (not `~/.pixcode/config.json`). Project configuration `<repo>/.pixcode/config.json` or `<repo>/pixcode.json`.
- **MCP `.agents/mcp.json` difference (CLI vs client)**: `apps/pixcode-cli` CLI runtime does not read `.agents/mcp.json`; but **desktop client does** (`AGENTS_MCP_DESCRIPTOR` of `packages/desktop/src/main/mcpUserDirectory/index.ts`), as the same The scope's fallback (the scope's `.pixcode` is read only when there is no MCP server, and the key uses the top-level `mcpServers`), and is fed to the running session. Skills are client-oriented, so they are written according to client behavior. Project-level MCP defaults to **untrusted**, does not automatically connect, and requires `/mcp connect`. MCP coverage order `cli > env > user > project > system` (user covers project).
- **MCP has no headless subcommands**: `/mcp`, `/mcp connect` are TUI interactive commands; no `--json`. The closest structured view is `pixcode plugins list --json` (only lists plugin MCP names, no connection status).
- **skills/commands discovery order**: explicit → user `.pixcode` → user `.agents` → project `.pixcode` (cwd traces up to git root) → project `.agents` → plugin enabled. Skills is based on **path** as the identity, and when loading, **the first one with the same name wins**; commands is based on **standardized command name** to remove duplicates, **first come, first win**, and the loser is recorded as `custom_command_duplicate_name`.
- **Nested command names are concatenated with `:`**: `review/code.md` → `/review:code` (not `/review/code`). The command name is regular `^[a-z0-9][a-z0-9_:-]{0,63}$`.
- **Diagnostics hidden by default**: `pixcode commands|skills|plugins list` In human mode, you need to add `--verbose` to print diagnostics; `--json` is always included.
- **hooks trust gate has been removed** (commit bfde6ff44): `canRunPluginHooks` is now always `true`, and third-party plug-in hooks **will also be executed**. The old "official implementation only/third party diagnostics only" statement is obsolete; a misleading `plugin_unsupported_component` warning still remains in `marketplace.ts`. Configuration file hooks need to explicitly set `hooks.enabled=true`; the runner is forcibly enabled when there is any plug-in hook.
- **hooks event names** (7 to be exact): `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PermissionRequest`, `PostToolUse`, `PostToolUseFailure`, `Stop`. `matcher` is a **case-sensitive regular expression** that matches the tool name (including aliases `Task→Agent`, `Write|Edit→ApplyPatch`) for tool events. The `timeout` unit of `command` is **seconds**, and the `timeoutMs` of `process` is **milliseconds**; the `async` field is currently runtime no-op.
- **git proxy only recognizes `PIXCODE_HTTP_PROXY`** (does not recognize naked `http_proxy`) - check this first when marketplace clone fails.
- The deactivated/disabled state is persisted in `plugins.enabledPlugins[id]` in `~/.pixcode/cli/config.json`; the built-in "uninstall" is written in `plugins.suppressedBuiltins`; the skill/command is disabled by path with `skill["/abs/SKILL.md"].enable=false`.

## Acceptance

- `pnpm typecheck` + `pnpm lint` passed.
- `pixcode plugins list --json` can see `pixcode-guide` with `enabled:true`.
- Skills such as `/skill diagnosing-mcp` can be loaded in real sessions (not just CLI).
