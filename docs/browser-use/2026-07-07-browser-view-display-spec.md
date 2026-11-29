# WebContentsView overlaying the side-pane display spec (T7, P1)

> Status: superseded by the <webview>+CDP-on-guest pivot (executor reused, WebContentsView positioning/manager deleted; see 2026-07-08-webview-cdp-on-guest-pivot-spec.md).
> Parent: `2026-07-07-browser-use-cdp-node-repl-spec.md`; depends on T5's `BrowserViewManager` (which setBounds the view offscreen).
> Scope: make main's controlled WebContentsView actually display — covering a rectangular region of the renderer's side-pane. The renderer reports bounds; main positions with setBounds. P0 is headless (view offscreen); T7 moves it into the visible region.

## 1. Architecture (renderer only reports bounds, does not touch commands)

Under the CDP design, browser commands all go agent→host→main (interaction/browserExecute); **the renderer is not on the command path**. T7 renderer's only responsibilities:

1. Render an empty placeholder `<div>` (browser pixels are covered over it by main's WebContentsView).
2. `ResizeObserver` + scroll/layout changes → report that div's `getBoundingClientRect()` (CSS px, relative to the viewport=content area) to main over IPC.
3. Show/hide: when the pane appears/hides, notify main to show/hide (hide = move the view offscreen or removeChildView).

main receives bounds → `browserViewManager.setBounds(key, rect)` (WebContentsView.setBounds uses CSS px relative to the window content area, the same coordinate system as the DOM rect, no DPR conversion needed).

## 2. When it appears (P0 minimum)

The controlled view belongs to a pixcode session (key=sessionId). T7 P0: a new side-pane tab type `browser-use`; when it is visible it renders the placeholder and reports bounds; main covers the corresponding session's view over it. Tab creation timing (auto-open on the agent's first browser command / manual open) is left for later; T7 first supports "displays correctly when the tab exists".

> Simplification: P0 does not auto-open tabs. First have `BrowserViewManager` record on view creation, provide a `BrowserUseViewPane` component on the renderer side, and wire it into the side-pane rendering branch. Manual verification can trigger it temporarily in the UI. Auto-opening tabs (agent command → expand pane) is recorded as T7.1/later.

## 3. Locations

### Contract / IPC (`packages/shared/src/channels.ts`)

- Add to `PlatformChannels`:
  - `BrowserViewSetBounds: "pixcode:browser-view-set-bounds"` (renderer→main, invoke/send, payload `{key, rect:{x,y,width,height}}`).
  - `BrowserViewSetVisible: "pixcode:browser-view-set-visible"` (payload `{key, visible}`).
- The channel type table gains request/response (response void).

### main

- `desktopMainIpcPlatform.ts`: `ipcMain.handle(BrowserViewSetBounds)` → `browserViewManager.setBounds(key, rect, senderWindow)`; `BrowserViewSetVisible` → `browserViewManager.setVisible(key, visible, senderWindow)`.
- `browserViewManager.ts`: add
  - `setBounds(win, key, rect)`: ensureAttached(win, key) + `view.setBounds(rect)`.
  - `setVisible(win, key, visible)`: visible=false → `view.setVisible(false)` or move offscreen; true → restore and setBounds the most recent rect.
  - Cache the most recent bounds per key, applied when the view is built/shown.
  - Change T5's "offscreen setBounds" to: hidden by default (`setVisible(false)`), displayed only after the renderer reports bounds + show.

### renderer (`packages/ui`)

- Add `packages/ui/src/browser-use/BrowserUseViewPane.tsx`:
  - Renders a `<div ref>` placeholder (`bg-surface` etc., following DESIGN.md).
  - `ResizeObserver` observes the div + listens for window resize/side-pane animation end → `platform.browserViewSetBounds({key, rect})` (rect=getBoundingClientRect taking x/y/width/height, rounded to integers).
  - On mount setVisible(true) + first bounds report; on unmount setVisible(false).
- `platform.ts` (IPlatformService) + preload + renderer platform implementation: add `browserViewSetBounds?`/`browserViewSetVisible?` (modeled on captureWindowScreenshot). Web fallback no-op.
- Side-pane type `workspaceSidePane.ts` adds `BrowserUseSidePaneTab { type:"browser-use"; sessionId }`; `AnimatedSidePanePanel.tsx`'s tab branch renders `BrowserUseViewPane`.

## 4. Coordinates and timing

- WebContentsView.setBounds uses CSS px relative to the window content area's top-left; DOM `getBoundingClientRect` is also CSS px relative to the content-area viewport → they correspond directly, with no DPR/title-bar offset conversion needed (Electron's content area excludes the native title bar).
- Timing: the view may be built before the renderer reports bounds (the agent sends a command first) → main defaults to hidden and waits for the first setBounds+show. The renderer pane may exist before the view → main caches bounds and applies them once the view is built. ensure is idempotent.
- The side-pane has an expand animation: rect changes during animation → ResizeObserver reports continuously (possibly high-frequency; add rAF throttling).

## 5. Verification points (T7)

- Unit tests (browserViewManager, stub WebContentsView): setBounds caches + calls view.setBounds; setVisible(false) calls view.setVisible(false); ensure idempotent; setBounds before the view is built caches and applies after building.
- BrowserUseViewPane (no jsdom: verify the bounds calculation/throttling pure functions — extract rect extraction+rounding into pure functions for unit tests).
- typecheck: channels/platform/preload/main/ui.
- Real device (manual): desktop starts, the browser-use pane appears, after the agent navigates the web page is visible in the pane region; resizing the window/pane makes the page follow.

## 6. Boundaries

- Desktop only (Web/mobile have no WebContentsView; platform methods no-op).
- Multi-tab (multiple view positioning) is left to T9; T7 is a single view (key=sessionId).
- P0 does not auto-open the pane; first ensure "correct overlay display when the pane exists".

## 7. Auto-opening tabs (T7 closure supplement)

On top of P0, add a main→renderer reverse notification so the page appears automatically after the agent's first browser command:

- When `BrowserViewManager` first builds a view for a key, it triggers the `onViewCreated(win, sessionId)` callback.
- In the callback, `win.webContents.send(PlatformChannels.BrowserViewReady, { sessionId })` (main→renderer).
- Add `PlatformChannels.BrowserViewReady` (main→renderer, payload `{sessionId}`).
- preload `onBrowserViewReady(cb)` subscription (modeled on onOpenBrowserUrl); platform.ts adds `onBrowserViewReady?`.
- The renderer `useAppPanels` subscribes → `openBrowserUseSidePane(current, {sessionId})` opens the tab + expands the side-pane.
- `workspaceSidePane.ts` adds `openBrowserUseSidePane` (reuses the tab with the same sessionId, never opens duplicates).
- Boundaries: desktop only; tab id = `browser-use:<sessionId>`, deduplicated and reused.
