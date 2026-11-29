# Plugin MCP Skill Case Catalog

Goal: Expand PixCode desktop "plugin-provided MCP skill" product semantics from import to disable into e2e cases for product, QA, and development review. Catalog v1 covers only the three most basic happy-path states (not installed / installed and enabled / installed but disabled); subsequent multi-step import paths, per-skill disable, cross-workspace inheritance, post-uninstall state cleanup, and similar behaviors are maintained separately as catalog increments.

## Naming and Fixed Markers

- Tool namespace (runtime): after the agent loads a plugin MCP server, it rewrites `plugin:<plugin-name>:<server>` through `apps/pixcode-cli/packages/adapters/src/mcp/descriptor.ts` into the anthropic-compatible `mcp__plugin_<plugin-name>_<server>__<tool>`, which is the tool name actually sent to the model. Cases in this catalog fixedly use:
  - Plugin: `e2e-plugin-mcp-ping` (fixture path `packages/desktop/test/e2e/fixtures/plugin-mcp-skill/e2e-plugin-mcp-ping/`)
  - Server: `ping`
  - Plugin namespace (plugin-internal): `plugin:e2e-plugin-mcp-ping:ping` (only for debug logs / `getEnabledMcpServers`)
  - Actual model tools array name: `mcp__plugin_e2e-plugin-mcp-ping_ping__ping`
  - Plugin id (id in installed_plugins.json): `e2e-plugin-mcp-ping@e2e-fixture`
- e2e marker prefix: `E2E_PLUGIN_MCP_PING_<STATE>_<runId>`
- State A: `not-installed`; State B: `installed-enabled`; State C: `installed-disabled`

## Enumeration Boundaries

| Dimension                        | Equivalence Classes                                                                                           |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Installation state               | `not-installed`, `installed-enabled`, `installed-disabled`                                                    |
| Trigger surfaces                 | `installed_plugins.json` present/absent, `config.json#plugins.enabledPlugins[id]` true/false/missing          |
| MCP server startup               | `lazy` (spawn only on listTools); `eager` (spawn when plugin enabled)                                         |
| Conversation-layer tool exposure | `tools[]` array contains namespaced tool name / does not contain                                              |
| Soft evidence                    | chat shows `chat-tool-call-block-<toolName>` block / does not show                                            |
| Fixture reuse                    | `fixtures/upstream/plugin-mcp-skill/conversation-session-plugin-mcp-skill-{baselines,installed-enabled}.json` |

## Review Status

| Status        | Meaning                                                                      |
| ------------- | ---------------------------------------------------------------------------- |
| accepted      | Product expectations clear, tests can be generated                           |
| undefined     | Product expectations undefined, to be completed                              |
| bug-candidate | Current implementation conflicts with case, not necessarily a protocol issue |

## Case List

| ID  | Precondition State                                                          | User/System Event             | Rule Hit                            | Expected Result                                                                                                            | Review   |
| --- | --------------------------------------------------------------------------- | ----------------------------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | -------- |
| P01 | `installed_plugins.json` does not contain this plugin                       | User sends plain text in chat | `not-installed` baseline            | Request `tools[]` does not contain `mcp__plugin_e2e-plugin-mcp-ping_ping__ping`; chat has no corresponding tool-call block | accepted |
| P02 | `installed_plugins.json` contains this plugin, `enabledPlugins[id] = true`  | User sends "call tool" prompt | `installed-enabled` strong evidence | Request `tools[]` contains `mcp__plugin_e2e-plugin-mcp-ping_ping__ping`; chat shows that tool's tool-call block            | accepted |
| P03 | `installed_plugins.json` contains this plugin, `enabledPlugins[id] = false` | User sends plain text         | `installed-disabled`                | Request `tools[]` does not contain `mcp__plugin_e2e-plugin-mcp-ping_ping__ping`; chat has no corresponding tool-call block | accepted |

## v1 Verification Record

- 2026-07-05: Under local macOS (Apple M4 Pro) + Electron desktop real startup, all three specs passed:
  - P01 not-installed baseline (marker `E2E_PLUGIN_MCP_PING_NOT_INSTALLED_*`, deepseek replay returns plain text) -> passed in 9s.
  - P02 installed and enabled (marker `E2E_PLUGIN_MCP_PING_INSTALLED_ENABLED_*`, deepseek replay returns `toolUse.name="mcp__plugin_e2e-plugin-mcp-ping_ping__ping"`) -> passed in 9s; chat successfully rendered the corresponding tool-call block.
  - P03 installed but disabled (marker `E2E_PLUGIN_MCP_PING_DISABLED_*`) -> passed in 7s; `enabledPlugins[id] = false` took effect, request `tools[]` had 0 plugin MCPs.
- Key fixes (v1 -> passing):
  1. `installed_plugins.json` must land in `<E2E_HOME>/.pixcode/cli/plugins/` rather than `cli/` (bootstrap's `pluginStorageRoot = cli/plugins`, `listInstalledPluginRecords(pluginStorageRoot)` reads `<pluginStorageRoot>/installed_plugins.json`).
  2. Install-type plugins have `defaultEnabled = false` and must explicitly set `config.plugins.enabledPlugins[id] = true`; deleting the field is treated as default false.
  3. The tool name the agent injects into models is `mcp__plugin_<plugin-name>_<server>__<tool>`, not `plugin:<plugin-name>:<server>` (the latter is only used in plugin-internal namespaces). Replay fixtures and chat assertions must both use the former.

## Fixture Contract

### Written by wdio.conf.ts Before e2e Startup

- `<E2E_HOME>/.pixcode/cli/plugins/installed_plugins.json`:
  - State A: `resetE2EHome()` has cleared E2E home; no plugin installation record is written
  - States B/C: rendered from `fixtures/plugin-mcp-skill/installed-plugins.{enabled,disabled}.template.json` (placeholder `__INSTALL_PATH__` replaced with absolute path), name=`e2e-plugin-mcp-ping`, marketplace=`e2e-fixture`, scope=`user`
- `<E2E_HOME>/.pixcode/cli/config.json` (must be patched after `seedUpstreamE2EModelConfig`):
  - State B: `plugins.enabledPlugins["e2e-plugin-mcp-ping@e2e-fixture"] = true` (must be explicitly true, because install-type plugins have `defaultEnabled = false` in `NodePluginAdapter.resolveCandidates`)
  - State C: `plugins.enabledPlugins["e2e-plugin-mcp-ping@e2e-fixture"] = false`

### deepseek replay fixture

- `fixtures/upstream/plugin-mcp-skill/conversation-session-plugin-mcp-skill-baselines.json`: shared by A and C, matches `E2E_PLUGIN_MCP_PING_{NOT_INSTALLED,DISABLED}`, returns plain text `deepseek-e2e-ok`
- `fixtures/upstream/plugin-mcp-skill/conversation-session-plugin-mcp-skill-installed-enabled.json`: dedicated to B, matches `E2E_PLUGIN_MCP_PING_INSTALLED_ENABLED`, first returns `toolUse.name="mcp__plugin_e2e-plugin-mcp-ping_ping__ping"`, then returns plain text `deepseek-e2e-ok` in the tool result round

## Reused Existing Helpers

- `prepareConversationE2E()` / `startNewTask()` / `sendPrompt()` / `waitForUserMessageContaining()` / `waitForUpstreamRequestContaining()` / `waitForAssistantMessageContaining()` / `waitForChatState()` — `helpers/conversation-session.ts`
- `ensureToolCrossProductFullAccessMode()` / `respondToToolCrossProductBlockers()` — `helpers/conversation-session-tool-cross-product.ts` (used only in State B, avoiding Full access / permission dialogs intercepting tool-calls)
- `getToolCallBlockByToolName()` — same as above
- New `helpers/plugin-mcp-skill.ts`: `PLUGIN_MCP_TOOL_NAME`, `captureArtifactAdvertisesToolName`, `findUpstreamRequestContaining`

## Not Reused / Not Done Yet

- Real MCP server `tools/call` response loops (v1 trusts deepseek replay faking; fixture `server.mjs` only ensures the agent can successfully start for listTools in enabled state)
- Per-skill disable (individually disabling multiple skills within a plugin)
- End-to-end tests pulling real plugins from marketplace (not in this catalog, only skill lifecycle "after plugin lands")
- Post-uninstall cache / data dir / skillRoot rescanning cleanup
- MCP tool inheritance on cross-workspace workspace identity switching

## Failure Localization Quick Reference

- If `installed_plugins.json` is ignored by the agent at wdio startup (path misalignment) -> check `PIXCODE_STORAGE_DIR` / `homedir()` in `apps/pixcode-cli/packages/adapters/src/exec/index.ts:78` to confirm the agent process actually reads `<E2E_HOME>/.pixcode/cli/`
- If `tools[]` namespace is not `plugin:<name>:<server>` -> directly grep `toNamespacedServerName` to confirm implementation
- If deepseek capture artifacts cannot obtain `requestJson` -> fall back to text scanning of `record.requestBody` (weak evidence, only proving the marker entered the request body)
