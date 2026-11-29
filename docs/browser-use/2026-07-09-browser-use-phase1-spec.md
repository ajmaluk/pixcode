# Browser Use Phase 1 Spec

> Status: historical phase spec. Runtime enable/disable boundaries follow `browser-use-plugin-runtime-boundary.md`, and the Node REPL
> carrier follows `2026-07-13-node-repl-mcp-runtime-spec.md`; the text below keeps the Phase 1 scope, but examples are updated to the current
> `globalThis.browser + list → match → get` guidance so they are not mistaken for current operating instructions.

## Background

Phase 1 originally treated browser use as a capability wholly controlled by the official `browser` plugin. The current implementation has decoupled host
`node_repl` registration from the `agent.browsers` bridge: disabling the plugin only turns off the skill/browser runtime feature, and while the package is still discovered
the host REPL continues to exist. The first phase's goal was, without modifying the plugin manifest schema, to converge API self-description, REPL
metadata, Browser facade semantics, and the backend/tab object model into a unified SDK form.

## Scope

1. Documentation manifest: the official `browser` plugin provides `docs/api.json`, `docs/documents.json`, and accompanying markdown. Core no longer maintains large hardcoded API documentation; it generates `agent.browsers.documentation()` from the enabled official plugin assets.
2. REPL metadata completion: `js` input accepts `timeout_ms` and `title`; the REPL exposes `nodeRepl.requestMeta` and `nodeRepl.setResponseMeta(meta)`, and returns `responseMeta` to the tool output.
3. Direct-return facade wrapper: underneath it continues to use `BrowserCommandResult` and `BrowserCommand`; the outer SDK returns the payload directly on success and throws `BrowserCommandError` on failure; `tab.raw.*` keeps the raw-result channel.
4. Explicit backend and tabs model: `agent.browsers.get("iab")`, `getDefault()`, and `getForUrl(url)` return a `Browser`; `Browser.tabs` provides the basic `list()`, `selected()`, `get(id)`, and `new()` capabilities. Phase 1 supports only `iab` and does not introduce a Chrome backend.

## Non-goals

- Does not modify the `.pixcode-plugin/plugin.json` schema.
- Does not add Chrome / external browser support.
- Does not change the core `BrowserCommandResult` structure of the desktop browser command protocol.
- Does not complete UI display consumption of `responseMeta` in Phase 1; only the metadata path is provided.

## Design

### Plugin documentation assets

The official browser-use plugin adds:

- `docs/api.json`: declares backends, objects, methods, return semantics, and error semantics.
- `docs/documents.json`: declares the markdown documents that documentation needs to concatenate.
- `docs/*.md`: workflow, safety rules, and screenshot/image return notes.

When bootstrap resolves the official `browser-use@pixcode-plugins-official` plugin, it passes `rootPath/docs` to core as an internal runtime feature. That field belongs to PixCode's internal runtime config, not to the plugin schema.

### REPL metadata

`js` input:

- `code: string`
- `timeout_ms?: number`: the call timeout field; the executor also remains compatible with the old `timeout`.
- `title?: string`: a short title for this call, entering `nodeRepl.requestMeta.title`.

REPL globals:

- `nodeRepl.requestMeta`: contains `toolCallId`, `traceId`, `turnId`, `sessionId`, `workingDirectory`, `workspaceRoot`, `title`.
- `nodeRepl.setResponseMeta(meta)`: shallow-merges a JSON-like object; the tool output is `responseMeta`.
- `nodeRepl.cwd/homeDir/tmpDir`: completes the REPL's common environment metadata.

### SDK semantics

`Tab`'s outward methods use direct return:

- Action class: `goto/navigate/back/forward/reload/click/type/press/scroll/hover/select/check/drag/close/handleDialog` return `void` on success.
- Observation class: `snapshot()` returns `BrowserSnapshot`, `getState()` returns `BrowserPageState`, `screenshot()` returns `Uint8Array`, `evaluate()` returns `unknown`, `elementInfo()` returns an element or `undefined`, `getDialog()` returns a dialog or `null`.
- On failure it throws `BrowserCommandError`, whose error object carries `code`, `command`, and `result`.

`tab.raw.*` keeps the old `BrowserCommandResult` return values for troubleshooting and low-level integration.

### Backend / Tabs model

Phase 1 object model:

```ts
globalThis.browser = await agent.browsers.getDefault();
globalThis.controlledTabs = await browser.tabs.list();
controlledTabs;
```

After the model inspects the full list, it binds the target with a verified stable id in the next cell:

```ts
const matching = controlledTabs.filter((info) => info.url === "https://example.com/");
if (matching.length !== 1) throw new Error("Expected exactly one matching tab");
globalThis.tab = await browser.tabs.get(matching[0].id);
await tab.playwright.domSnapshot();
```

Compatibility entry points:

- `agent.browsers.open(url?)` remains a convenience entry point.
- `agent.browsers.current()` remains the current visible tab convenience entry point.
- `agent.browsers.tab(tabId)` remains the bind-tab convenience entry point.
- `agent.browsers.list()` becomes the backend list; tab lists use `browser.tabs.list()` or `agent.browsers.listTabs()`.

## Verification

- Unit tests cover:
  - The runtime feature carrying out `browserDocumentationRoot`.
  - Documentation generated from the plugin docs manifest, returning a built-in minimal fallback when missing.
  - Facade direct return / throw / raw result.
  - The basic `Browser.tabs` model.
  - `nodeRepl.requestMeta`, `setResponseMeta`, and `timeout_ms` schema.
- `pnpm typecheck` and `pnpm lint` must run.
