# browser-client library + node_repl injection spec (T6, P0 acceptance)

> Status: implemented.
> 2026-07-13 boundary update: the object-graph implementation still reuses core, but "automatic injection at session creation" has been replaced by the explicit bootstrap in the plugin `scripts/browser-client.mjs` from
> `2026-07-13-node-repl-mcp-runtime-spec.md`; the injection paragraphs below record only the historical T6 route.
> Parent: `2026-07-07-browser-use-cdp-node-repl-spec.md`; depends on T1-T5 all being in place.
> Scope: implement the `agent.browsers.*` object graph (browser-client library) + inject it into node_repl (bridging to T3's `BrowserControlPort`). Achieve P0 acceptance: the agent writes JS → controls the main WebContentsView → a screenshot comes back.

## 1. Locations

- `apps/pixcode-cli/packages/core/src/browser-client/index.ts` (new): `setupBrowserRuntime` + the `agent.browsers` object graph.
- `apps/pixcode-cli/packages/core/src/browser-client/facade.ts` (new): the `BrowsersFacade`/`Browser`/`Tab` classes, turning method calls into `BrowserCommand` → `execute(cmd)`.
- Modify `packages/core/src/tool/handlers/node-repl.ts`: `getSession` builds the injected globals from `context.browserControlPort`.

## 2. Object graph (P0 core subset)

```ts
// browser-client/index.ts
export function setupBrowserRuntime(opts: {
  globals: Record<string, unknown>;
  execute: (command: BrowserCommand) => Promise<BrowserCommandResult>;
}): void {
  const agent = (opts.globals.agent ??= {}) as { browsers?: BrowsersFacade };
  agent.browsers = new BrowsersFacade(opts.execute);
}
```

```ts
// facade.ts
class BrowsersFacade {
  constructor(private execute: ExecuteFn) {}
  async open(url?: string): Promise<Browser>; // if url, navigate first
  get default(): Browser; // returns the current one (single-tab P0)
}
class Browser {
  async navigate(url): Promise<BrowserCommandResult>; // {method:"navigate",url}
  async getState(): Promise<BrowserCommandResult>;
  async screenshot(): Promise<BrowserCommandResult>; // {method:"screenshot"} → {image:{base64}}
  // P0 skeleton kept, throw NotImplemented:
  async snapshot(): Promise<never>; // T8
  async click(): Promise<never>;
  async type(): Promise<never>;
  get playwright(): never; // getter throws (structure placeholder first, escape hatch T10)
  get cua(): never;
  get dom_cua(): never;
}
```

- Each method: build a `BrowserCommand` → `await execute(cmd)` → return the `BrowserCommandResult` (on `ok:false` do not throw; let the model read the error; only unimplemented snapshot/click/... throw NotImplemented so unsupported methods fail explicitly).
- The library is pure TS; all external effects go through the injected `execute` (converged I/O boundary).

## 3. node_repl injection bridge

- When `getSession(context)` constructs a session: if `context.browserControlPort` exists, inject globals:
  ```ts
  const execute = (command) =>
    context.browserControlPort!.execute({ sessionId: context.sessionId, command });
  const globals = {};
  setupBrowserRuntime({ globals, execute }); // globals.agent.browsers is ready
  new NodeReplSession({ injectedGlobals: { agent: globals.agent, setupBrowserRuntime } });
  ```
  That is, `agent.browsers` is **ready out of the box** in the REPL (no manual import by the model). `setupBrowserRuntime` is also injected (for advanced use and the explicit-initialization style in the bootstrap documentation).
- `browserControlPort` absent (pure CLI/remote control): do not inject `agent.browsers`; `agent` in the REPL has no browsers and model calls get undefined (or inject a stub that throws "browser unavailable") — P0 injecting a throwing stub is friendlier.
- **Note**: the port comes from the first call's context; later calls in the same session reuse the built session (the port does not change, which is safe).

## 4. P0 acceptance (end-to-end, real device)

Start desktop with `PIXCODE_BROWSER_USE=1` (or temporarily enable includeNodeRepl + browserControlPort unconditionally in the desktop assembly) → in an agent session the model:

```js
const b = await agent.browsers.open("https://example.com");
nodeRepl.write(JSON.stringify(await b.getState()));
const shot = await b.screenshot();
nodeRepl.write("shot bytes: " + (shot.image ? shot.image.base64.length : "none"));
```

Assertions: main logs show WebContentsView creation + CDP attach + Page.captureScreenshot; the REPL returns non-empty base64; getState.url === example.com.

## 5. Switches (P0 minimum)

- The node_repl tool needs `includeNodeRepl:true` (T2's opt-in). The desktop assembly passes true (P0 unconditional first; connect to a settings switch later).
- `browserControlPort` is already injected on the desktop path (T3/T4).
- Pure CLI: includeNodeRepl may be on (a pure REPL is useful), but browserControlPort is not injected → agent.browsers reports unavailable.

## 6. Verification points (T6 unit tests)

- `BrowsersFacade`/`Browser`: fake execute (records commands) → `open(url)` sends navigate, `screenshot()` sends screenshot, `getState()` sends getState; command structures correct.
- Unimplemented methods (snapshot/click/playwright getter) throw NotImplemented.
- node_repl injection: give the handler a context with a fake `browserControlPort` → in the REPL `return typeof agent.browsers.open` ("function"); `await agent.browsers.open("https://x")` triggers port.execute (the fake port returns a preset result) → the REPL gets the result.
- A context without a port → agent.browsers calls in the REPL report browser unavailable.
