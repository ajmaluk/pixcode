# Settings Directory Sources

`command`, `mcp`, and `hooks` are now read from PixCode Agent's conventional directories. Settings pages identify only whether configuration belongs to `workspace` or `user` and no longer display directory names as CLI/provider sources.

## Read Order

The fixed order for `command` and `mcp` is as follows:

1. `<workspace>/.pixcode/*`
2. `<workspace>/.agents/*` (fallback only when workspace `.pixcode` has no valid entries)
3. `~/.pixcode/*`
4. `~/.agents/*` (fallback only when user `.pixcode` has no valid entries)

`command` and `mcp` no longer read `.claude`. The current workspace is the project-level configuration boundary; settings services do not scan upward through every directory level.

`hooks` still retains the compatible read order: `<workspace>/.pixcode/*`, `<workspace>/.agents/*`, `<workspace>/.claude/*`, `~/.pixcode/*`, `~/.agents/*`, `~/.claude/*`.

## Command

- workspace: prefer `<workspace>/.pixcode/commands`; fall back to `<workspace>/.agents/commands` when there are no valid commands
- user: prefer `~/.pixcode/commands`; fall back to `~/.agents/commands` when there are no valid commands
- Settings pages display directory paths, not specific command file paths
- Create/edit writes only `.pixcode/commands`, selecting user or workspace through a dropdown; `.agents` remains a read-only compatible fallback source
- Disabling a command does not modify the markdown file; it uniformly writes to `~/.pixcode/cli/config.json`: `command[absolute path of command file].enable = false`; re-enabling deletes that override

## MCP

MCP settings pages and runtime uniformly use the PixCode Agent MCP source. Old generic MCP configuration is migrated only once to the user-level `.pixcode` main configuration; after that, generic locations are no longer read.

- workspace `.pixcode`: `mcp.servers` under `<workspace>/.pixcode/config.json`
- workspace `.agents`: `mcpServers` under `<workspace>/.agents/mcp.json`, fallback only when workspace `.pixcode` has no MCP server
- user `.pixcode`: `mcp.servers` under `~/.pixcode/cli/config.json`
- user `.agents`: `mcpServers` under `~/.agents/mcp.json`, fallback only when user `.pixcode` has no MCP server
- Create/edit writes only the `.pixcode` main configuration, selecting user or workspace through a dropdown; compatible fallback sources remain read-only
- Disabling an MCP server writes directly back to the MCP configuration object where that server resides: `mcp.servers[serverName].enable = false` or `mcpServers[serverName].enable = false`; re-enabling deletes that `enable` field

## Hooks

- workspace `.pixcode`: `hooks` under `<workspace>/.pixcode/config.json`
- workspace `.agents`: `hooks` under `<workspace>/.agents/settings.json`
- workspace `.claude`: `hooks` under `<workspace>/.claude/settings.json`
- user `.pixcode`: `hooks` under `~/.pixcode/cli/config.json`
- user `.agents`: `hooks` under `~/.agents/settings.json`
- user `.claude`: `hooks` under `~/.claude/settings.json`
- Create/edit writes only `.pixcode` hooks, selecting user or workspace through a dropdown; compatible-source hooks are displayed read-only
- The form retains extra JSON fields for process hooks, avoiding settings-page saves losing hooks fields not modeled by the current UI
- Disabling a hook uniformly writes to `~/.pixcode/cli/config.json`: `hooks[configuration directory path][hook signature].enable = false`; the signature consists of `event`, `matcher`, `command`, and `args`, and re-enabling deletes that override
