# Browser-Use CDP + node_repl master spec (redo)

> Status: implemented (node_repl/protocol/interaction surfaces all landed; the browser base has been replaced by the <webview>+CDP-on-guest pivot from WebContentsView).
> Current-facts entry points: `2026-07-13-node-repl-mcp-runtime-spec.md` and `browser-use-plugin-runtime-boundary.md`. This document is kept as the redo phase's master spec; historical statements involving `WebContentsView` follow the current-facts documents.
> Branch: `feat/browser-use-cdp` (newly created from staging).
> Replaces: the `feat/in-app-browser-use` branch's "MCP single tool + renderer webview + executeJavaScript" approach (archived as a reference/rollback point).
> Component-level specs (each written before its task lands): `2026-07-07-node-repl-engine-spec.md`, `-node-repl-tools-spec.md`, `-browser-control-protocol-spec.md`, `-browser-cdp-view-spec.md`, `-browser-client-lib-spec.md`.

## 1. Target form

Three dimensions:

1. **Tool surface = node_repl (Code-Act)**: the model does not call discrete tools; it writes JS in a **persistent Node REPL**; the REPL injects the `agent.browsers.*` object graph, and variables persist across calls. The tools are `js`/`js_reset`/`js_add_node_module_dir` (currently exposed through the node_repl MCP as `mcp__node_repl__js*`).
2. **Browser base = renderer `<webview>` guest + main-process CDP attach**. The early target was a main-process `WebContentsView`; the current implementation has pivoted to a `<webview>` guest, with main only managing the guest webContents and CDP.
3. **Control means = CDP** (`webContents.debugger`): real input via `Input.dispatchMouseEvent`/`dispatchKeyEvent`, `Page.captureScreenshot`, page-script snapshots, and state reads.

Non-goals (not in P0): real browsers (extension backend), multi-tab concurrency, complete cua/dom_cua/playwright escape hatches (skeleton throws kept), UI visibility (headless first).

## 2. Why this way (key design basis)

- **node_repl is a runtime core primitive and does not live in the browser-use plugin**. The browser-use plugin only provides the `browser-client.mjs` library and relies on the SKILL to instruct the model to use the existing REPL's `import setupBrowserRuntime` to inject `agent.browsers`. So first build the **general persistent REPL tool**, then layer the **browser-client library** on top. The two are decoupled: node_repl is usable without a browser.
- **The old approach's renderer `capturePage` triggered a V8 `Empty MaybeLocal (ToLocalChecked)` native FATAL** (measured crash). CDP `Page.captureScreenshot` executes on the main side, avoiding it at the root. This is one of the direct motivations for switching to CDP.
- **Current Electron base**: the renderer `<webview>` handles display and lifecycle; main attaches the guest through `webContents.fromId(webContentsId)` and executes CDP commands with `WebContents.debugger.sendCommand`.

## 3. Layered architecture (4 process boundaries)

```
AGENT (pixcode-cli subprocess, stdio NDJSON PixCode Protocol)
  node_repl: one persistent vm.Context per session (sandbox === globalThis, persists across calls)
             + nodeRepl.write sink + dynamic import() + require
  browser-client library: setupBrowserRuntime({globals,execute}) → agent.browsers.*
                     each async method → build BrowserCommand → BrowserControlPort.execute(cmd)
  BrowserControlPort = ProtocolBrowserControlBroker
                     → context.requestClient("interaction/browserExecute", {command})
        │ stdio JSON-RPC reverse request (server→client request)
HOST (utilityProcess, business services)
  pixcodeAgentService.client.onRequest: case "interaction/browserExecute"
        validate → BrowserControlMainBridge.execute() → respondResult/respondError
        (pure RPC relay: no emitSessionEvent, does not enter UI, unlike permission requests)
        │ parentPort (MessagePortMain, correlated by requestId)
MAIN (Electron main process)
  desktopHostProcess child.on("message"): case BrowserExecuteRequest
  BrowserGuestManager: manages renderer <webview> guest webContents by sessionId/tabId
  browserCommandExecutor: dispatches by command.method
  CDP: guest.webContents.debugger attach/sendCommand
        navigate→loadURL / screenshot→Page.captureScreenshot / snapshot→page-script snapshot
        click/type/press/scroll/hover/drag→Input.* / page-script assisted locating
        │ renderer dom-ready reports webContentsId
RENDERER (UI)
  side-pane browser tab renders <webview>; unmounting the tab releases the guest
```

**Responsibility discipline**: the agent only expresses intent and does not touch the base; the host is a pure RPC relay; main exclusively owns guest attach and CDP; the renderer only handles `<webview>` display and reporting the guest id.

## 4. Core path (P0 headless)

The model executes in the REPL:

```js
nodeRepl.write(await agent.browsers.documentation());
const tab = await agent.browsers.open("https://example.com");
const shot = await tab.screenshot();
await nodeRepl.emitImage({ base64: shot.image.base64, mimeType: shot.image.mimeType });
```

Path: `js` tool → NodeReplSession.run → `agent.browsers.open` → BrowserCommand{navigate} → BrowserControlPort → requestClient → host router → parentPort → main BrowserGuestManager(loadURL) → back; then screenshot makes the same trip to the guest CDP `Page.captureScreenshot`.

## 5. Shared-source contract (drift prevention)

`BrowserCommand` (discriminated union) is the single source of truth in three places: the agent browser-client builds it, the protocol params carry it, and the main executor consumes it. Migration reuses the old branch `shared/src/browser-use/commands.ts` `browserCommandSchema` (P0 core subset: navigate/snapshot/click/type/screenshot/getState). Bidirectional round-trip unit tests + keep-in-sync comments prevent drift.

## 6. Tasks and verification

See the plan (T0–T6 are P0, T7–T11 are P1). Each task writes its component spec before coding, with a separate Conventional Commit.

- **T1/T2 verification**: `pnpm --filter @pixcode/core test` + `@pixcode/contracts`; pure REPL semantics (globalThis persistence/reset clearing/top-level await/dynamic import/write collection/AbortSignal) unit tests all green.
- **P0 end-to-end**: desktop starts (feature switch on) → the agent session model writes the JS above → assert main's WebContentsView actually navigates and returns non-empty PNG base64; capture main logs to confirm CDP attach + `Page.captureScreenshot`.
- **Wrap-up**: `pnpm typecheck` (including separate tsc for desktop renderer/main/preload) + `pnpm lint`.

## 7. Risks (see plan for details)

vm is not a secure sandbox (same privileges as bash, relying on permission gates + try/catch structured non-crashing); cross-4-process latency (coarse-grained commands + snapshots with refs for batched decisions); CDP attach conflicts with DevTools; renderer `<webview>` guest handshake timing (execute waits for attach, timeout returns `backend_unavailable`); contract drift (single zod + round-trip tests); pure CLI/remote control without main (absent port/bridge structurally report "browser unavailable" without crashing the REPL).
