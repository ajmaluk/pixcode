# Browser official plugin runtime boundary

## Background

`browser-use@pixcode-plugins-official` is a PixCode official plugin. Its manifest still declares only `skills` and does not extend the plugin schema.

The goal is for the browser-use plugin's enable/disable state to control model-visible browser guidance/bridge, while making clear the relationship among the stateless
`node_repl` MCP frontend, the browser client, and the plugin's physical asset carrier:

The browser-use package is the physical release carrier of these runtime assets; `enabled === false` only turns off skill/bridge
and does not hand the host node_repl identity to third-party plugins.

- Enabling `browser-use@pixcode-plugins-official`: sessions use Browser Use through the host stateless `node_repl`'s `js` tool.
- Disabling or uninstalling that plugin: the host `node_repl` identity may still be retained by the runtime, but the browser-use skill does not enter skill roots,
  and there is no Browser bridge/runtime feature.

## Design

Arbitrary plugins are not allowed to self-declare high-privilege runtime capabilities through manifests. PixCode core recognizes only the official plugin id:

```text
browser-use@pixcode-plugins-official
```

After plugin resolution completes, bootstrap reads `PluginLoadOutcome.plugins`, and only when that official plugin has `enabled === true` does it write to `AgentRuntimeConfig.runtimeFeatures`:

```ts
{
  browserUse: true,
  browserDocumentationRoot: "<browser-use plugin>/docs"
}
```

`node_repl` is registered by the host built-in MCP configuration and is no longer implicitly enabled by `browserControlPort`; the Browser
bridge requires both `runtimeFeatures.browserUse` and a host-injected `browserControlPort`. The MCP frontend stores no
conversation or JavaScript kernel state; browser continuity continues to be maintained by the existing session-scoped BrowserControl/tab
owner. This way desktop browser view / CDP / protocol bridges can stay in core and remain dormant.

## Parts kept in core

- The `interaction/browserExecute` protocol and shared browser-use command/result schemas.
- Desktop main / host / renderer browser view, CDP, IPC, and tab display logic.
- `NodeReplSession`'s single-call execution engine, permissions, timeouts, and image result formatting inside one-shot workers.
- The `browser-client` object graph implementation.

These parts are either cross-process infrastructure or high-privilege execution surfaces and are not dynamically declared by ordinary plugin manifests.

## REPL release dependency boundary

`@pixcode/core/repl` is the independent public entry for `NodeReplSession` and its types, directly reusing the existing execution engine;
the MCP server's core dependencies may enter only `core/repl` and cannot bring in Agent,
tool registry, Subagent, or workflow compilers through the `@pixcode/core` aggregate entry. The core aggregate entry keeps its original exports, compatible with existing callers.
The independent `browser-client.mjs` continues providing the browser object graph through `@pixcode/core/browser-client`.

The App's Electron Node mode, ordinary Node CLI, and SEA built-in Node share the CLI entry's lightweight plugin-host branch:

```text
main → environment cleanup / SEA tool preparation → plugin-host authentication → MCP server → one-shot Worker
                              └ ordinary CLI commands → Provider preparation → run / Agent Runtime
```

`__pixcode-plugin-host` must branch before importing the general `run.ts` and Provider initialization modules. The REPL subprocess
does not evaluate Agent Runtime, tool registry, or workflow modules; those modules continue to be used by the conversation's parent Agent.
It reuses the existing plugin-host credential validation, argv passthrough, and exit owner: authentication failure rejects before import, successful MCP
continues relying on stdio liveness, and initialization failure is still closed out by the existing watchdog. Plugin parameters do not trigger Provider initialization.
Regression tests must actively throw when business entries evaluate and prove that ordinary and compressed CLI plugin-hosts still load plugins normally.
The startup layer reads environment handling,
identity constants, and SEA tool descriptions through `@pixcode/shared/runtime-env`, `@pixcode/shared/mcp`,
`@pixcode/shared/runtime-tool-runtime`, and the existing `@pixcode/contracts/plugins`, avoiding irrelevant schema initialization from aggregate entries. All entries point to the original files,
and broker credential capture remains the sole state held by the same module, without copying validation or environment implementations.

The MCP server reads JS tool schemas through `@pixcode/contracts/tools/node-repl` and MCP result metadata constants through
`@pixcode/contracts/mcp`; the browser bridge reads the existing broker protocol through
`@pixcode/shared/node-repl-browser-broker`. Evaluating the contracts/shared aggregate entries for these few definitions is prohibited, avoiding every MCP process and one-shot Worker initializing irrelevant business schemas.
These public sub-entries point directly to the original files, keeping the single source of truth for validation, tool descriptions, and return formats.

This boundary does not change MCP tools, one-shot Workers, module directory isolation, timeout/cancellation,
browser broker, result formats, permissions, or desktop continuous / mobile replayable delivery contracts.
Acceptance reuses real-bundle MCP handshake and Worker isolation tests and checks the build dependency graph contains none of the above business modules.

## Host and plugin responsibilities

After MCP `2026-07-28`, PixCode still uses the host `node_repl` tool identity; the official browser-use plugin carries
frontend bundle and browser-client/docs/skills assets. The protocol bridge and desktop CDP execution path remain in the host;
after disabling the plugin there is no Browser Use skill/bridge, and no second `browser_use` tool is created.

## Acceptance

- With the official browser-use plugin enabled by default, desktop sessions can see `mcp__node_repl__js` and the `control-browser`
  skill; no `mcp__browser_use__*` appears, and neither do the deleted `js_reset` / `js_add_node_module_dir`.
- After explicitly disabling `browser-use@pixcode-plugins-official`, new sessions no longer provide the `control-browser` skill or
  `agent.browsers`; the host may keep the single `js` node_repl tool identity for configuration compatibility, but model copy remains limited to
  the two official capabilities Browser Use and Computer Use and must not be turned into a general JavaScript tool.
- Even if the host still injects `browserControlPort`, without the browser-use runtime feature no Browser bridge is injected;
  the node_repl identity is not taken over by third-party configuration on that account.
- Pure CLI without explicit `--browser-use=headless` has no browser host and does not inject `agent.browsers`.
- When pure CLI explicitly enables headless, the CLI adapter injects a real managed `cdp` BrowserControlPort; backends are discoverable only after the Chromium
  handshake completes. This path continues using the official plugin's skill/client and host node_repl MCP
  and cannot bypass into `agent-browser` or another model tool set.
- The PixCode app-server does not consume CLI managed headless parameters; Desktop/Web Remote continue using the shared-host-injected
  BrowserControlPort and cannot start separate browser runtimes for mobile or protocol sessions.
