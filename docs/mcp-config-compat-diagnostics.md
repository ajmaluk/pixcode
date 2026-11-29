# MCP Configuration Compatibility Parsing and Diagnostics

## Background

`~/.pixcode/cli/config.json` may come from old versions, external Agent imports, or manual user writing. Historical configuration contains two common MCP field types:

- stdio servers use `environment` for environment variables.
- HTTP remote servers use `type: "remote"`.

The current runtime schema accepts only `env` and `type: "http" | "sse" | "stdio"`. If any MCP server fails validation, the old implementation would make the entire user configuration fail to load, losing unrelated configuration such as `plugins.enabledPlugins` and causing abnormal plugin-management UI state.

## Goal

- Compatibly handle `environment -> env` at the configuration entry.
- Compatibly handle `type: "remote" -> "http"` at the configuration entry.
- Parse MCP servers with per-server fault tolerance: when a single server is invalid, skip that server and record diagnostics.
- Other non-MCP configuration retains original strong validation and does not silently pass unknown runtime structures into the system.

## Behavior Conventions

- Legal legacy MCP servers are normalized and enter `RuntimeConfigPatch.mcp.servers`.
- An invalid single MCP server does not block the entire `config.json`.
- Skipped MCP servers are written to configuration parsing diagnostics, including JSON path and specific schema issues.
- `createConfig()` writes configuration-file load failures and MCP server skip diagnostics to warn logs, making it easier for users to locate migration problems after exporting logs.
- Top-level configuration errors still make that configuration file `loaded=false`, avoiding partial application of invalid provider/model/UI configuration.
- `type: "remote"` is normalized to HTTP under external import conventions; if the target endpoint is actually SSE, it needs to be explicitly written as `type: "sse"`.
- Diagnostic documentation and the built-in diagnosing-mcp skill must distinguish two chains:
  - When the CLI reads configuration directly, it passes through configuration-entry normalization and is compatible with `environment -> env`, `http_headers -> headers`, `enable -> enabled`, and `type: "remote" -> "http"`.
  - When desktop Settings / app-managed sessions deliver MCP, the UI first reads the user directory, then converts it to PixCode Protocol `mcpServers`. This chain should not make users depend on legacy fields; during troubleshooting, prefer recommending canonical fields: `env`, `headers`, `enabled`, `type: "http"`.
- When pasting external MCP configuration into the JSON editor, prompt that `command` must be a string; OpenCode-format `command: ["npx", "-y", "server"]` needs to be split into `command: "npx"` and `args: ["-y", "server"]`, otherwise the settings form will treat `command` as a string and trigger runtime errors.

## Verification

- Regression tests cover legacy `environment`, legacy `remote`, and a single bad server not affecting `plugins.enabledPlugins`.
- The diagnosing-mcp skill covers compatibility differences in the desktop app-managed chain and user self-repair wording.
- `pnpm typecheck` and `pnpm lint` serve as boundary checks.
