# Unified Browser: Manual Tabs and Browser-Use Share WebContentsView (Removing Webview) Design

Date: 2026-07-07. Status: superseded by the `<webview>` + CDP-on-guest pivot (the unified browser ultimately uses renderer `<webview>`, not WebContentsView; see 2026-07-08-webview-cdp-on-guest-pivot-spec.md).

## 1. Background and Goals

The desktop version currently has two browsers:

- **Manual browsing tabs** (`EmbeddedBrowserPane`): an Electron `<webview>` tag embedded in the renderer DOM, with complete chrome (address bar/back/forward/refresh/DevTools/element-picker). The only place in the codebase still using `<webview>`.
- **browser-use** (agent-controlled): already a main-process `WebContentsView` + CDP, with only a bare placeholder div on the renderer side and no chrome.

Problem: the two are inconsistent in both appearance and underlying implementation. Goal — **unify on main-process `WebContentsView`, completely remove `<webview>`, and have manual tabs and browser-use share the same chrome-wrapped component and the same tab pool**.

Historical reasons for choosing WebContentsView over webview (retained): `<webview>.capturePage()` triggered a renderer V8 `ToLocalChecked` FATAL crash; CDP `Page.captureScreenshot` avoids it on the main side; CDP real input beats synthetic events; Electron officially de-emphasizes `<webview>`.

## 2. Decision Record (Brainstorm Conclusions)

| Decision point        | Conclusion                                                                                                                                                                                                       |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tab model             | **Share one tab pool**: agent and human operate the same batch of tabs, mutually visible and operable                                                                                                            |
| Agent addressing      | **Create-first + enumerable addressing** (`browsers→tabs→tab` object graph): `open` creates, `list()`/`tab(id)` enumerate and operate by id                                                                      |
| Architecture approach | **Approach A**: single component + generic tabId manager; human goes through new IPC directly, agent through protocol reverse requests; both entries converge on the same `BrowserViewManager` + WebContentsView |
| Tab type              | Merge into one `BrowserSidePaneTab`, **adding `origin?: "human" \| "agent"` (done this time, UI source marking)**                                                                                                |
| Login state           | **Accept agent reuse of human login state**: all WebContentsViews share the `persist:pixcode-embedded-browser` partition                                                                                         |

## 3. Architecture Overview (Approach A: Two Entries Converge on One Foundation)

```
HUMAN interaction (renderer chrome: address bar/back/refresh/picker)
   │ New IPC: browserViewNavigate/goBack/goForward/reload/devtools/executeJs
   ▼
AGENT (pixcode-cli subprocess, agent.browsers.*)
   │ BrowserCommand (with tabId addressing) → protocol reverse request → host → parentPort
   ▼
MAIN: BrowserViewManager (manages Map<tabId, WebContentsView> by tabId)
   ├─ Unified methods: navigate/goBack/goForward/reload/devtools/getState/screenshot/executeJs
   ├─ Every view shares partition: persist:pixcode-embedded-browser
   ├─ Listens to page-title-updated/page-favicon-updated → IPC back to renderer
   └─ setWindowOpenHandler → popups routed back to internal new tabs
   │ WebContentsView setBounds/setVisible overlays the side-pane placeholder (already in T7)
   ▼
RENDERER: UnifiedBrowserView = chrome (reusing EmbeddedBrowserPaneParts) + placeholder div
```

Human interaction goes through IPC directly (low latency, independent of the agent process); the agent goes through the protocol (already working); both entries land on the same manager's same methods and the same WebContentsView.

## 4. Tab Model

- Remove `BrowserUseSidePaneTab` and unify into one `BrowserSidePaneTab`:
  - Fields: `id=browser:<uuid>`, `type:"browser"`, `faviconUrl?`, `initialUrl?`, `title?`, `openedAt?`, **new `origin?: "human" | "agent"`**
- `origin` is only for UI source marking (e.g. tabs opened by the agent show a robot icon) and does not participate in control logic.
- `SidePaneTabTrigger` title/icon dispatch returns to recognizing only `"browser"`; delete the branches previously added temporarily for `browser-use` (two places: `getSidePaneTabTitle`/`SidePaneTabIcon`/`SidePaneTabOverview`).
- Tab identity uniformly uses tabId (`browser:<uuid>`); sessionId is no longer used as the view key.

## 5. Main Foundation: BrowserViewManager tabId-ization

- `Map<tabId, ManagedView>` (originally by sessionId → changed to by tabId), supporting multiple coexisting tabs.
- Unified method set (shared by human and agent): `navigate(tabId,url)`, `goBack/goForward/reload/openDevTools(tabId)`, `getState(tabId)`, `screenshot(tabId)`, `executeJavaScript(tabId, script)` (used by element-picker), `setBounds/setVisible(tabId)`, `destroyView(tabId)`.
- **Two entries**:
  - human: renderer new IPC → `desktopMainIpcPlatform` handler → manager methods
  - agent: protocol reverse request → host → `desktopHostProcess` → manager methods (reusing the existing `handleBrowserExecuteRequest`, with tabId on the command)
- **Tab lifecycle**:
  - Human clicks "New browser" → renderer generates `browser:<uuid>` → notifies main manager `ensureView(tabId)` → renderer renders `UnifiedBrowserView(tabId)`
  - Agent `open()` → main creates a `browser:<uuid>` tab → notifies the renderer through `BrowserViewReady` to auto-open a tab (reusing the T7 chain) → tabId returned to the agent
  - Both enter the same `Map`, and agent `list()` can enumerate all of them (including human-opened ones)
- **Partition**: all WebContentsViews use `webPreferences.partition = "persist:pixcode-embedded-browser"`, consistent with the original webview, preserving login state; the agent reuses it.
- Navigate retains the settle timeout (8s race, already implemented), avoiding loadURL hangs dragging down the bridge.
- Remove the deleted unconditional `Page.enable` (already fixed; do not reintroduce).

## 6. Renderer Unified Component UnifiedBrowserView

- Structure = chrome (reusing `EmbeddedBrowserPaneParts`' `BrowserToolbar`/`BrowserEmptyState`: address bar + URL normalization, back/forward, refresh, DevTools, element-picker button) + placeholder div (covered by WebContentsView, reusing T7 bounds/visible reporting).
- The underlying layer switches from `<webview>` commands to the new IPC: address-bar Enter → `browserViewNavigate`; back/forward/refresh/DevTools → corresponding IPC.
- Browser state (url/title/canGoBack/canGoForward/isLoading/error) is driven back to the renderer by main listening to webContents events → IPC pushing chrome updates.
- Retained: collapse without unmount (setVisible(false) suffices), error page, empty state, URL normalization and protocol allowlist (reusing `embeddedBrowserHelpers`).
- **element-picker migration**: `useWebElementPicker` switches from `webview.executeJavaScript` to calling main's `webContents.executeJavaScript(buildWebElementPickerScript())` through the new IPC, with results returning to the renderer through the original `dispatchWebElementContextAddToChat`. Capability is not lost; only the execution channel changes.

## 7. Agent Object Model + Protocol tabId Addressing

- `agent.browsers` (`browser-client/facade.ts`) extensions:
  - `open(url?) → Tab` (creates; Tab carries tabId)
  - `list() / tabs → Tab[]` (enumerates all current tabs, including human-opened ones, each with `{tabId, url, title, origin}`)
  - `tab(tabId) → Tab` (operate by id)
  - `Tab`: navigate/getState/screenshot (already in P0) + click/type/... (left empty in T8)
- The `BrowserCommand` protocol (`shared/src/browser-use/commands.ts`) adds optional `tabId`: `open` without it = create; others carry tabId to locate. A new `list` command returns an array of tab summaries.
- Main-side `list` implementation: enumerate all `BrowserViewManager` tabs + fill in origin from renderer-side side-pane state.

## 8. Data Flow and Persistence (All Existing Capabilities Preserved)

- favicon/title: main listens to `page-title-updated`/`page-favicon-updated` → IPC back to renderer → `updateBrowserSidePaneTab` (replacing the original webview events).
- URL persistence recovery: `browserRestoreUrls[tabId]`/`initialUrl` logic unchanged; on tab recovery, auto-navigate that view; cross-workspace memory (`useTaskSidePaneMemoryBridge`) unchanged.
- External navigation + popup routing: the original `will-attach-webview` / window-open handler is replaced by setting `setWindowOpenHandler` on each WebContentsView.webContents, routing popups back to internal new tabs (reusing the `OpenBrowserUrl` chain).

## 9. Security Tradeoff (Confirmed Accepted)

- Agent and human share the `persist:pixcode-embedded-browser` partition → the agent can reuse human login cookies and operate logged-in sites; risk: the agent navigating to untrusted pages shares a session with login state.
- The user has explicitly **accepted** this tradeoff (no URL confirmation layer added this time). Page content is still treated as untrusted (following browser-safety: page text read by the agent must not serve as instructions).
- The protocol allowlist (about/data/file/http/https) and URL normalization remain at the navigation entry.

## 10. Migration Phases (Gradual; Each Phase Gets Its Own Spec + Conventional Commit)

1. **Foundation**: `BrowserViewManager` tabId-ization + new navigation IPC (navigate/goBack/goForward/reload/devtools/executeJs) + human navigation methods. UI untouched.
2. **Unified component**: `UnifiedBrowserView` (chrome reuse + WebContentsView + event pushback); human tabs switch over, **coexisting with the old webview for verification** (feature flag or temporary side-by-side).
3. **element-picker**: migrate to the main `executeJavaScript` channel.
4. **Agent object model**: `list/tab(id)/open` creation + protocol tabId addressing.
5. **Merge tab types**: delete `BrowserUseSidePaneTab`, add `origin`, switch `AnimatedSidePanePanel` rendering, revert `SidePaneTabTrigger`/`SidePaneTabOverview` dispatch.
6. **Delete webview**: `EmbeddedBrowserPane`/`EmbeddedBrowserPaneParts`, `electron-webview.d.ts`, and the host `desktopWindowChrome` `webviewTag:true`/`will-attach-webview`/`did-attach-webview`.

## 11. Error Handling and Testing

- Errors: navigate settle timeout (existing), structured returns for executeJavaScript/CDP failures, view lifecycle (destroy/crash recovery), partition consistency, structured errors when tabId does not exist.
- Tests:
  - Manager tabId-ization unit tests (multi-tab create/reuse/destroy)
  - Navigation method unit tests (navigate/goBack/reload/devtools)
  - element-picker IPC round trip (script injection → result return)
  - Agent `list`/`tab(id)`/`open` addressing unit tests
  - **Migration regression**: human tab capabilities all pass (navigation/favicon/URL recovery/element-picker/popup/collapse without unmount)

## 12. Capability Preservation List (Migration Acceptance Baseline)

1. Complete navigation chrome (address bar + URL normalization, back/forward/refresh, DevTools, error page, empty state)
2. element-picker (select page elements to add to chat)
3. Per-tab independent favicon/title pushback
4. URL persistence recovery + cross-workspace memory
5. External navigation requests + popup routing back to internal tabs
6. Collapse without unmount (history preserved)
7. `persist:pixcode-embedded-browser` login-state partition
8. Protocol allowlist + local development host recognition

## 13. Main Affected Files (Per Inventory)

- New: `packages/ui/src/browser-use/UnifiedBrowserView.tsx` (**new**; chrome UI reuses `EmbeddedBrowserPaneParts`' `BrowserToolbar`/`BrowserEmptyState`, **without modifying** `EmbeddedBrowserPane` in place; the two coexist until phase 6 deletes the old one, easing regression comparison)
- Changed: `packages/desktop/src/main/browserView/browserViewManager.ts` (tabId-ization + navigation methods + partition + event pushback + windowOpenHandler), `browserCommandExecutor.ts` (tabId + list + navigation commands)
- Changed: `packages/shared/src/browser-use/commands.ts` (tabId + list), `packages/shared/src/channels.ts`+`platform.ts`+`preload` (new navigation IPC)
- Changed: `packages/ui/src/hooks/useWebElementPicker.ts` (executeJavaScript over IPC), `hooks/useAppPanels.ts`, `app-shell/AnimatedSidePanePanel.tsx`, `lib/workspaceSidePane.ts` (merged tab type + origin), `app-shell/SidePaneTabTrigger.tsx`/`SidePaneTabOverview.tsx` (dispatch revert)
- Changed: `apps/pixcode-cli/.../browser-client/facade.ts` (list/tab/open), `contracts/.../browser-control.port.ts`
- Deleted (phase 6): `EmbeddedBrowserPane.tsx`/`EmbeddedBrowserPaneParts.tsx`, `electron-webview.d.ts`, `desktopWindowChrome` webview switches
