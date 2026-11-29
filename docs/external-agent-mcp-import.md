# External Agent MCP Server Import

## Background

Settings pages already support importing skills, commands, and plugins from external Agents. MCP servers are not directory-type resources and cannot reuse symlink/copy semantics; their import target is `mcp.servers` in the PixCode configuration file.

MCP migration in the onboarding flow is responsible only for old generic MCP configuration migration. Manual import on settings pages needs to independently scan external Agents' MCP configuration files and merge user-selected servers into PixCode configuration.

## Goal

- Provide an "Import from external Agent" entry on the MCP Servers settings page.
- Dialog interaction reuses the existing external import dialog: source scope, refresh, two-level source list, per-item selection, target global/project import, and import result list.
- MCP import does not show "symlink/direct copy" options because it only merges configuration objects.
- Import targets:
  - Global: `mcp.servers` in `~/.pixcode/cli/config.json`
  - Project: `mcp.servers` in `<workspace>/.pixcode/config.json`
- Same-name servers retain existing PixCode configuration; external servers are marked skipped and do not overwrite.
- Do not scan Gemini-related directories.

## Scan Scope

First-batch supported external MCP sources:

| Agent             | Global                             | Project                                                      | Format                            |
| ----------------- | ---------------------------------- | ------------------------------------------------------------ | --------------------------------- |
| Claude Code       | `~/.claude/settings.json`          | `<workspace>/.claude/settings.json`, `<workspace>/.mcp.json` | `mcpServers` JSON                 |
| Codex CLI         | `~/.codex/config.toml`             | `<workspace>/.codex/config.toml`                             | `mcp_servers` / `mcpServers` TOML |
| OpenCode          | `~/.config/opencode/opencode.json` | `<workspace>/.opencode/opencode.json`                        | `mcp` JSON                        |
| OpenClaw          | `~/.openclaw/settings.json`        | `<workspace>/settings.json`                                  | `mcpServers` JSON                 |
| Qwen Code         | `~/.qwen/settings.json`            | `<workspace>/.qwen/settings.json`                            | `mcpServers` JSON                 |
| Qoder             | `~/.qoder/settings.json`           | `<workspace>/.qoder/settings.json`                           | `mcpServers` JSON                 |
| Qoder CN          | `~/.qoder-cn/settings.json`        | `<workspace>/.qoder/settings.json`                           | `mcpServers` JSON                 |
| Trae              | `~/.trae/settings.json`            | `<workspace>/.trae/settings.json`                            | `mcpServers` JSON                 |
| Kiro CLI          | `~/.kiro/settings.json`            | `<workspace>/.kiro/settings.json`                            | `mcpServers` JSON                 |
| Roo Code          | `~/.roo/settings.json`             | `<workspace>/.roo/settings.json`                             | `mcpServers` JSON                 |
| CodeBuddy         | `~/.codebuddy/settings.json`       | `<workspace>/.codebuddy/settings.json`                       | `mcpServers` JSON                 |
| Generic `.agents` | `~/.agents/mcp.json`               | `<workspace>/.agents/mcp.json`                               | `mcpServers` JSON                 |

## Compatibility

- JSON reads/writes use structured parsing and retain other top-level fields in the target file.
- TOML is read only as an external source; write targets are always PixCode JSON.
- OpenCode's `command: string[]` is converted to PixCode/Claude-compatible `command + args`.
- The Project target is disabled when there is no workspace.
