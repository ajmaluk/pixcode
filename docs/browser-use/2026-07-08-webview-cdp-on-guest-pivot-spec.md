# Built-in Browser Switches to `<webview>` + CDP-on-guest (Dropping WebContentsView) Design

Date: 2026-07-08. Status: implemented (P1–P5 all landed; real-device end-to-end verification passed: both human tab and agent handshake attachGuest cdp=true, navigate/snapshot ok).

## 1. Background

Earlier, the built-in browser was migrated from `<webview>` to main's `WebContentsView` on the grounds of "avoiding the V8 crash in `webview.capturePage()`". Review found that premise invalid:

- **`<webview>` + CDP-on-guest is fully viable**: main manages guests through `webviewTag` + `will|did-attach-webview`, obtains the guest webContents with `webContents.fromId`, and then executes CDP commands such as `Page.captureScreenshot` through `webContents.debugger.attach`, without needing `WebContentsView`/`BrowserView` (see the Spike evidence below).
- WebContentsView is **a window native layer, always composited above the renderer DOM** → menus/dropdowns/tooltips get covered when they meet the pane, and z-index cannot fix it (an inherent flaw). It also brought manual setBounds/setVisible positioning, DPR/scale conversion, "the second tab won't open", and a pile of positioning bugs.
- The `webview.capturePage()` crash is only a problem with **that method**; switching screenshots to **CDP `Page.captureScreenshot`** avoids it. So webview itself is fine; we originally conflated "webview" with "the capturePage crash".

**Spike evidence** (`/tmp/webview-cdp-spike`, with host.png as proof): renderer `<webview>` guest → main `debugger.attach("1.3")` → `Page.navigate`/`Page.captureScreenshot` all worked; and a high z-index DOM menu **successfully covered** the webview content (under WebContentsView it would be covered).

**Goal**: switch the built-in browser back to `<webview>` rendering (composited inside the DOM, coverable by the DOM), with control still going through CDP (attached to the guest's `webContents.debugger`). This solves menu covering in one stroke and removes the manual positioning/scaling apparatus.

## 2. Architecture

```text
RENDERER (React UI)
  UnifiedBrowserView: chrome (address bar/back/forward/refresh/DevTools/picker) + <webview partition="persist:pixcode-embedded-browser">
    - webview positioned by DOM layout (no more setBounds/setVisible overlay)
    - on dom-ready, getWebContentsId() → IPC reports { key, webContentsId } to main
    - webview events (did-navigate/page-title-updated/did-fail-load) drive local chrome state
        │ IPC: browserViewAttachGuest({ key, webContentsId })
        ▼
MAIN
  BrowserGuestManager (replaces BrowserViewManager): Map<key, { guest: WebContents, cdpAttached }>
    - attachGuest(key, webContentsId): guest = webContents.fromId(id); guest.debugger.attach("1.3"); store in table
    - execute(key, command): toControlledView(guest) → executeBrowserCommandOnView (reused, zero changes)
    - guest provides loadURL/getURL/getTitle/navigationHistory/reload/executeJavaScript/debugger — naturally matching the ControlledView interface
    - guest 'destroyed' / tab close → detach + clear table entry
  Host desktopWindowChrome: re-enable webviewTag + will/did-attach-webview (URL allowlist, popups routed back to internal tabs)
```

**Key insight**: the executor (`executeBrowserCommandOnView` + SNAPSHOT/RESOLVE scripts + CDP Input) operates on a `ControlledView` (`{ webContents:{loadURL/getURL/...executeJavaScript}, cdp:{send} }`). WebContentsView's webContents and the webview guest's webContents have **identical interfaces**, so the **executor is fully reused with zero changes**; only the `toControlledView` data source switches from `WebContentsView.webContents` to the guest webContents.

## 3. Lifecycles of the Two Tab Sources

### human tab (renderer opens it actively)

1. The user opens a tab → the renderer renders `<webview src=about:blank or initialUrl>`.
2. Webview `dom-ready` → `getWebContentsId()` → IPC `browserViewAttachGuest({key=tab.id, webContentsId})`.
3. Main does `webContents.fromId` + `debugger.attach` and stores it in the table.
4. Address-bar navigation: the renderer directly calls `platform.browserViewNavigate({key,url})` → main → execute (CDP/loadURL on the guest). Alternatively, human tabs could use renderer-side `webview.loadURL` (choose one; uniformly going through main execute is more consistent).

### agent tab (agent actively opens it; the renderer has no webview yet) — handshake required

1. Agent `agent.browsers.open(url)` → protocol → host → main. Main's table has no guest for that session.
2. Main sends `BrowserViewReady({sessionId})` so the renderer **opens a browser-use tab + mounts a webview** (reusing the existing auto-open-tab chain).
3. Renderer webview dom-ready → reports the guest id → main attachGuest.
4. Only then can main execute commands on that guest. **Handshake-period handling**: if main's execute finds no attached guest for that key yet, it waits for attach (pending, with a timeout such as 10s) and then executes; on timeout it returns a structured error. (The webview attach lifecycle itself is asynchronous.)

## 4. Reuse / Change / Delete List

**Reuse (control plane, almost untouched)**

- `browserCommandExecutor.ts` (executeBrowserCommandOnView + SNAPSHOT_SCRIPT + RESOLVE + CDP Input + Page.captureScreenshot + settleNavigation) — zero changes.
- The `BrowserCommand`/`tabId`/`list`/result protocol, agent object model/facade/documentation, node_repl top-level persistence, element-picker (executeJs goes through the guest).
- New chrome: the chrome part of `UnifiedBrowserView` (BrowserToolbar/BrowserEmptyState), `embeddedBrowserHelpers`.

**Change**

- `UnifiedBrowserView.tsx`: placeholder div → `<webview>`; remove bounds/visible reporting; add dom-ready→report guestId, webview events driving chrome, and address bar/buttons navigating.
- Main: `BrowserViewManager` → `BrowserGuestManager` (attachGuest / execute (reusing executeBrowserCommandOnView) / detach / list / handshake pending). The `toControlledView` data source switches to the guest webContents.
- New IPC `browserViewAttachGuest({key, webContentsId})` (renderer→main).
- `desktopWindowChrome`: re-enable `webviewTag` + `will/did-attach-webview` (URL allowlist + popups routed back to internal tabs).
- AnimatedSidePanePanel: both human/agent branches render the new webview-based UnifiedBrowserView.

**Delete (the WebContentsView positioning apparatus)**

- `browserViewSetBounds`/`browserViewSetVisible` IPC + renderer reporting + manager setBounds/setVisible/ensureView(addChildView) + `browserViewBounds.ts` (rectToViewBounds/sameBounds).
- The preload setBounds scale conversion (the `webFrame.getZoomFactor()` part).
- `browserViewLifecycle.ts` diff-effect reclamation (replaced by natural reclamation via webview unmount + guest 'destroyed').
- `browserViewManager.ts` (replaced by BrowserGuestManager).

## 5. Migration Phases (each phase gets its own spec/commit; spec before code)

- **P1 main guest foundation**: `BrowserGuestManager` (attachGuest + execute reusing the executor + detach + handshake pending) + `browserViewAttachGuest` IPC + host webviewTag/will|did-attach-webview restored. Unit tests: after attach, execute goes through the guest; when unattached, pending/timeout.
- **P2 renderer webview component**: `UnifiedBrowserView` switches to `<webview>` + dom-ready guestId reporting + webview events driving chrome + navigation buttons. Human tabs switch over; real-device verification that menus are no longer covered + navigation/screenshots/element-picker.
- **P3 agent handshake**: agent open → BrowserViewReady → renderer opens a webview tab → reports guestId → main attach → completes the pending command. Real-device verification of agent open→snapshot→click.
- **P4 delete WebContentsView positioning assets**: setBounds/setVisible/bounds/scale conversion/diff-effect/browserViewManager cleanup.
- **P5 regression**: menu covering, multiple tabs, scaling, resize, element-picker, and the full agent chain on a real device.

## 6. Risks

- **Agent handshake asynchrony**: main must wait for the renderer to build the webview and report the guestId before executing the first command. Mitigation: pending + timeout + clear errors; human tabs have no such problem (the webview exists first).
- **guestId timing**: getWebContentsId may be invalid before dom-ready; use the dom-ready event as authoritative. After a webview crash/reload, the guestId changes → re-attach is needed (listen to destroyed/did-attach).
- **CDP attach conflicts**: only one debugger is allowed per guest; opening DevTools occupies it → attach failure needs structured handling.
- **`<webview>` is officially long-term discouraged**: but Electron 41 still supports it, and it is the approach that lets page content participate in DOM compositing and be covered by menus; accepted.
- **Partition login state**: the webview explicitly uses `partition="persist:pixcode-embedded-browser"`, consistent with before.

## 7. Popup / New-Tab Creation-Time Contract (supplemented 2026-07-20)

When a web page requests a new page through `<a target="_blank">`, `window.open()`, or `form target="_blank"`, main's `setWindowOpenHandler` must intercept it, validate the protocol, and route it to an internal PixCode Browser tab; it must not silently swallow the request, nor let Electron create a `BrowserWindow` detached from PixCode.

`allowpopups` is an Electron guest **creation-time capability** and must be emitted as an attribute when React creates the `<webview>` DOM node. Adding it later in a ref, effect, `dom-ready`, or after `did-attach-webview` is prohibited: at those stages the guest is already attached, and although the host DOM eventually shows the attribute, Chromium still swallows the new-window request directly at the earlier popup permission boundary, and main's `setWindowOpenHandler` never receives the event. `will-attach-webview` continues to handle security hardening and secondary parameter pinning, but cannot substitute for the renderer's creation-time declaration.

The timing is as follows:

```text
React creates the <webview allowpopups=""> node
  -> Electron creates/attaches the guest (popup capability frozen at this point)
  -> main did-attach-webview installs setWindowOpenHandler
  -> web page clicks target=_blank
  -> handler validates http/https and sends OpenBrowserUrl
  -> renderer creates and activates a Browser tab in the current visible workspace
```

Regression baseline:

- The renderer's static creation markup must contain `allowpopups`; asserting only the final DOM after mount is not enough;
- Main handler unit tests continue to cover internal tabs, the system-browser modifier, and illegal protocols;
- Electron real-device/CDP clicks a real guest `target="_blank"` and verifies the webview target count grows from 1 to 2 and the new target URL equals the requested URL.
