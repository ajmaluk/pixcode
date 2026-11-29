# main WebContentsView + CDP execution spec (T5)

> Status: superseded by the <webview>+CDP-on-guest pivot (executor reused, WebContentsView positioning/manager deleted; see 2026-07-08-webview-cdp-on-guest-pivot-spec.md).
> Parent: `2026-07-07-browser-use-cdp-node-repl-spec.md`; replaces T4's placeholder executor (`handleBrowserExecuteRequest`).
> Scope: the main process uses `WebContentsView` + CDP (`webContents.debugger`) to really execute browser commands. P0 core subset: navigate / getState / screenshot (Page.captureScreenshot, avoiding renderer capturePage's V8 FATAL). click/type/snapshot are left to T8.

## 1. Locations (new directory `packages/desktop/src/main/browserView/`)

- `browserViewManager.ts`: manages `WebContentsView` lifecycle by key (`sessionId`, P0 single tab).
  - `ensureView(key)`: if absent, `new WebContentsView({ webPreferences:{ sandbox:true, contextIsolation:true, nodeIntegration:false }})`; lazily created, cached in `Map<key,{view,cdp}>`. P0 does not attach to the window (headless: the view is not addChildView'd, or is addChildView'd then setBounds to zero size/offscreen) — UI display is T7.
  - `destroyView(key)`: CDP detach + `webContents.close()` + delete from the map.
  - `disposeAll()`: cleanup on app/host exit.
- `cdpSession.ts`: wraps one `WebContents`' debugger.
  - `attach()`: `wc.debugger.attach("1.3")` + `sendCommand("Page.enable")` (DOM/Runtime as needed). Idempotent when already attached.
  - `send(method, params)`: `wc.debugger.sendCommand(...)`.
  - `detach()`: `wc.debugger.detach()`.
- `browserCommandExecutor.ts`: `execute(win, sessionId, command)` switches on `command.method` and returns a `BrowserCommandResult` (shared contract).
  - navigate: `view.webContents.loadURL(url)` (first pass the about/http/https allowlist; out-of-bounds → `navigation_blocked`) → read state.
  - getState: read `webContents.getURL()/getTitle()/canGoBack()/canGoForward()` + CDP `Page.getLayoutMetrics` for scroll/viewport (or omit).
  - screenshot: CDP `Page.captureScreenshot({format:"png"})` → `{base64, mimeType:"image/png"}`. Do **not** use `webContents.capturePage` (the renderer side hits a V8 FATAL; the main side works, but unifying on CDP lets it share the channel with other control commands and capture the full page).
  - Other methods (click/type/snapshot/...): P0 returns `capability_unsupported` (T8 implements them).
  - Exceptions → structured `execution_error`, no throw.

## 2. Wiring (replaces the T4 placeholder)

- `packages/desktop/src/main/index.ts` (or wherever spawnHostProcess is called): construct a `BrowserViewManager` singleton, implement the `handleBrowserExecuteRequest` dependency as
  `({win, sessionId, command}) => browserCommandExecutor.execute(win, sessionId, command)`, and pass it into `spawnHostProcess`'s dependencies.
- win reuses the current window's `BrowserWindow` (spawnHostProcess already has a `win` parameter). In P0 the view belongs to that win.

## 3. headless-first (P0)

- P0 does not wire UI display (T7 does side-pane bounds overlay). Once created, the view can be driven by CDP to navigate/screenshot without being visible.
- If the view must attach to the window to render/screenshot: `win.contentView.addChildView(view)` + `view.setBounds({x:0,y:0,width:1280,height:800})`, but covering the UI is ugly — P0 can first setBounds offscreen or tiny, only verifying the CDP path; T7 positions it properly. Confirm in real testing whether headless (not added to the window) can captureScreenshot; if not, add to the window + offscreen bounds.

## 4. CDP and DevTools conflicts

- One webContents can have only one debugger. The controlled view does not open DevTools by default. Attach failure (already occupied) → structured `execution_error`, no crash.

## 5. Verification points (T5)

- Unit tests (`browserView/*` pure logic, fake webContents/debugger stubs):
  - `browserCommandExecutor` navigate → calls loadURL (allowlist passes); javascript:/file: → navigation_blocked without calling loadURL.
  - screenshot → calls CDP `Page.captureScreenshot`, returns a base64 image.
  - getState → reads getters to assemble state.
  - Unimplemented method → capability_unsupported.
  - CDP exception → execution_error.
  - `browserViewManager` ensureView idempotent (same key reuses), destroyView detach+close.
- typecheck: main tsconfig (WebContentsView/Debugger API).
- Real device (verified together with T6 P0): desktop starts, the agent triggers navigate+screenshot, main logs show CDP attach + captureScreenshot, and a non-empty PNG returns.

## 6. Boundaries

- The executor lives only in main (exclusive owner of WebContentsView+CDP). host/agent do not touch Electron.
- P0 single tab (key=sessionId); multi-tab lifecycle is T9.
