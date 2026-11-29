# Browser View authoritative event subscription decoupled from visibility

## Background

Ticket ZCT-2089607799244095488 (3.8.0 Windows) reported "cannot open the sidebar bua". Main logs show three `newTab`s in the same
session all timing out in the 10-second attach window:

```text
14:55:09.535 newTab -> 14:55:19.540 waitForGuest timeout ok=false (10004ms)
14:55:29.891 newTab -> 14:55:39.892 waitForGuest timeout ok=false (9999ms)
14:55:50.514 newTab -> 14:56:00.525 waitForGuest timeout ok=false (10011ms)
```

In the same period `list`, `listUserTabs`, `browserVisibilityGet`, and `browserVisibilitySet` all succeeded, with no renderer
crash, no error-level logs, and no `attachGuest` records anywhere in the full log (including skip / rejected) — the renderer never
reported the guest's `webContentsId` back to main, i.e. the renderer never created a webview.

All three `newTab`s were adjacent to `system.listIntegratedTerminalShells` (only `SettingsPage` calls it), accompanied by
`getStaticTeamProducts`, `getEnterprisePricing`, and `file-watcher.unwatch`, indicating the settings page was active during the fault.
The user reproduced it: switching to the settings page while running a Browser Use conversation triggers it.

## Root cause

`isWorkspaceVisible` simultaneously carried two semantics:

- Display semantics: whether this view is currently shown to the user.
- Subscription semantics: whether to receive main's authoritative events.

`RootWorkspaceContent` passed `isWorkspaceVisible={!isSettingsTabActive}`, and `useAppPanels` hung the four
Browser View event subscriptions on that flag. As soon as the settings page opened, effect cleanup cancelled the subscriptions, the `BrowserViewReady` sent by main's
`onOpenTabRequested` had no receiver, `waitForGuest` waited 10 seconds and judged failure, and
the `newTab` branch then `closeTabDurably(tab)` deleted the tab. When the user exited the settings page, the sidebar had no browser
tab at all; subjectively, "the sidebar cannot open".

Main is the sole authority for browser tab lifecycle; the renderer is only a passive receiver. Closing subscriptions by visibility lets
authoritative events fall into a black hole during the settings page — a design defect, not an occasional bug.

## Target semantics

- Subscribing to main's authoritative events is unrelated to view visibility: subscriptions stay resident while the settings page covers.
- Whether to seize focus is still decided by the existing `shouldReveal` (workspace / remoteSession / ownerTaskId scope matching), with no new
  pending reveal state.
- During the settings page, the agent can normally create, navigate, and operate iab tabs; tabs and web content remain intact after exiting the settings page.
- The settings page is an overlay; the App and side pane do not unmount, so "keeping content" needs no extra state saving or recovery logic.
- Capability semantics remain the gate: `isDesktop` and `supportsEmbeddedBrowser` continue participating in judgment.

## Event path

```text
Before the fix (settings page active -> isWorkspaceVisible=false)

  main (tab lifecycle authority)              renderer
  --------------------------                  --------
  newTab
   +- ensureGuest
   |   +- onOpenTabRequested
   |       +- send BrowserViewReady ---X--->  subscription cleaned up, event dropped
   +- waitForGuest (10s)
       +- timeout -> ok=false
           +- closeTabDurably --------------> tab deleted
                                              no browser tab in the sidebar after exiting settings

After the fix

  newTab
   +- ensureGuest
   |   +- send BrowserViewReady ----------->  subscription resident
   |                                          +- applyBrowserUseSidePaneEvent
   |                                          |   +- mount tab (unconditional)
   |                                          |   +- shouldReveal decided by scope
   |                                          +- <webview> created and attached
   +- waitForGuest <------ browserViewAttachGuest
       +- attachGuest -> resolveWaiters ok=true
```

## Implementation constraints

- In `packages/ui/src/hooks/useAppPanels.ts`, four effects drop the `!isWorkspaceVisible` check:
  `onOpenBrowserUrl`, `onBrowserViewReady`, `onBrowserViewOperation`, `onBrowserViewVisibility`.
  All four are main-authoritative forwards, and missing any one leaks its events: missing ready causes attach timeout and tab deletion, missing visibility makes
  `browserVisibilitySet` return ok while the UI does not move, missing operation desyncs tab operation indicator state, and
  missing `onOpenBrowserUrl` silently swallows in-page `target=_blank`.
- `isWorkspaceVisible` remains in the hook's parameter type, but the hook does not consume it. Display semantics are borne by `App.tsx`'s own consumption points;
  the parameter itself serves no runtime semantics, and its sole reason to stay is the regression guardrail: unit tests pass `false` to express "settings page
  covering", and once visibility is written back into subscription conditions, the four cases fail immediately. Deleting the parameter deletes that protection.
- `App.tsx`'s other consumption points are unchanged: `useGitAutoRefresh`'s `enabled`, `getCloseActiveContextSidePaneTab`,
  `runWorkspaceVisibleCommand`, and `useWorkspaceMainViewSettingsExit` all use "user intent / performance" semantics.
- No pending reveal is introduced and no events are cached for replay: the existing `shouldReveal` already expresses focus semantics, and replay would contend with main
  authority over tab lifecycle.
- A hidden or 0-width pane's first `tabs.new()` can still attach, obtaining only a 0×0 viewport, covered by
  `browserGuestManager`'s `applyBackgroundViewportFallback`; this round does not change that path.

## Acceptance

- With `isWorkspaceVisible: false`, `BrowserViewReady` still mounts the tab and expands/activates on scope match.
- After `isWorkspaceVisible` switches from `true` to `false`, subscriptions do not disconnect.
- With `isWorkspaceVisible: false`, visibility events still switch the active tab.
- With `isWorkspaceVisible: false`, in-page `target=_blank` still opens a right-side browser tab.
- Unit tests cover the above four: `packages/ui/test/useAppPanelsBrowserViewLifecycle.test.ts`.

## Runtime verification record (2026-08-18, macOS dev)

With the settings page kept open, the agent executed "open https://example.com with the built-in browser"; main and renderer
logs:

```text
18:12:38.983 [main]     browser-use execute start method=newTab
18:12:38.984 [renderer] [App] expand and activate browser-use tab tabId=iab-tab:2...
18:12:39.088 [main]     browser-use attachGuest tabId=iab-tab:2994a9a5... windowId=1 cdp=true
18:12:39.090 [main]     browser-use execute done method=newTab ok=true elapsedMs=107
18:12:39.221 [main]     browser-use execute done method=navigate ok=true
18:12:40.046 [main]     browser-use execute done method=playwright ok=true
18:12:42.712 [main]     browser-use execute done method=screenshot ok=true
```

`newTab` completed in 107ms (before the fix, a 10004ms timeout then tab deletion), and navigate / playwright /
screenshot all succeeded while the settings page covered, showing the guest did not get an unusable 0×0 state. After exiting the settings page the webview still existed,
with visible size 385×216, the sidebar tab title synced to `Example Domain`, and content fully kept.
