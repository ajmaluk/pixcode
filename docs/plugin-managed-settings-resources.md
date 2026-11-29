# Settings-Page Grouping for Plugin-Registered Resources

PixCode settings pages for Skills, Commands, and MCP Servers display local configuration resources and plugin-registered resources separately.

Plugin item descriptions and auxiliary metadata uniformly use `text-ui-sm text-foreground-subtle`, consistent with other settings list items.

## Grouping Rules

- Local resources: from workspace or user configuration directories, such as `.pixcode/skills`, `.pixcode/commands`, and user/workspace MCP configuration.
- Plugin resources: from `skills`, `commands`, and `mcpServers` declared in enabled plugin manifests.
- Plugin resources are displayed read-only on the corresponding settings pages, with a prompt saying "Registered by a plugin; make changes in the corresponding plugin."
- Manifest `skills` array items point, under Claude conventions, to "the skill directory itself" (the item directly contains `SKILL.md`), while string form points to a "skill collection directory"; both forms can be discovered (for shared scanning rules, see the skills field semantics section in `docs/claude-marketplace-triplet-plugin-compat.md`). When an explicitly declared path scans to 0 skills, the plugin details page "Warnings" area shows the `plugin_skill_root_empty` diagnostic instead of staying silent.

## Data Sources

- Skills: `skillsService.list()` returns skills with `scope: "plugin"`.
- Commands: `commandsService.list()` returns commands with `source: "plugin"`.
- MCP Servers: the settings page generates an ordinary plugin MCP read-only list from `mcpServerNames` in plugin management data; complete MCP configuration is still injected by the agent runtime at startup from plugin outcome.
- Host built-in MCP (the `node_repl` shared by Browser Use / Computer Use) is not displayed on settings pages (2026-11-05). The Agent no longer projects `hostMcpServerNames`, and settings pages do not read it; the protocol schema retains that optional field only for compatibility with older Agents. Host MCP runtime names and registration methods are unchanged, and Resource Manager still reverse-lookups process ownership by official plugin definitions.
- The Plugin MCP list needs to associate the live status snapshot returned by `mcp/list` by runtime injection name `plugin:<pluginName>:<serverName>`. If the snapshot carries a pending OAuth authorization URL, the settings page shows an "Open authorization" button on the read-only plugin MCP row; clicking it opens that URL through platform `openExternal`.
- After Plugin MCP OAuth authorization completes, the settings page cannot rely only on whether the pending authorization URL still exists to decide to stop refreshing. Between authorization callback completion and MCP reconnection, a brief intermediate state without `authorizationUrl` may appear; the settings page needs to retain a short follow-up refresh window and refresh immediately once when the user returns to the app from the browser, avoiding row state staying at the pre-authorization state.
- Plugin MCP rows need to explicitly display live snapshot `connecting`, `connected`, `disconnected`, and `error` states; "Plugin built-in" is used only for enabled plugins without a runtime snapshot yet and cannot overwrite real runtime state.
- Plugin MCP rows must retain authorization-button operability in narrow windows and mobile Web; longer marketplace names may truncate and cannot squeeze the main information column or cause horizontal overflow.

## Maintenance Boundaries

Local resources are still edited, deleted, or toggled on their corresponding management pages. Plugin resource content, command roots, MCP server configuration, and enable/disable entries belong to the plugin itself; they need to be maintained through the Plugins settings page or plugin source files.

The Plugin MCP OAuth authorization button only opens the authorization entry currently exposed by runtime; editing plugin MCP configuration, OAuth client secrets, or tokens on settings pages is not allowed.
