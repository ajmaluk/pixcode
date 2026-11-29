# Browser Empty State Compact Style

## Background

Embedded browser displays empty status when not navigating. The original style is overweight in the high density working area of the right-hand pane using large icons and large title characters.

## Objective

- Empty browser logo usage `size-16`, avoid pressing the address bar and pane content level.
- Use the icon `foreground` and supersume `opacity-30`, while inheriting the main theme, lowers the visual weight.
- between icons and titles `mb-6`, keep the air tight but not crowded.
- Use main title fonts `text-sm`, corresponds to the title level of the workspace.
- Secondary description text fixed to `13px`, the secondary text rule for Design System is met.

## Scope

- Adjustments `packages/ui/src/EmbeddedBrowserPaneParts.tsx` Medium `BrowserEmptyState` is the visual style.
- Human empty tab webview created when this is included in this spec; Do not change the long life cycle of the navigational results, angent guest handshake, remote control links and created guest.

## Empty Page Guest Created Border (2026-08-17 Supplement)

- A new user who has not confirmed the navigation human Browner tab only render empty state, not created `src="about:blank"` It's... `<webview>`. Electron guest uses an independent synthetic surface, and synchronizes the creation to draw a white frame before the mask and hidden style of React takes effect.
- The draft address bar does not trigger guest creation; Return confirmation, initial. URL or the external navigation request triggers the creation.
- Unrequested to create an empty human to show the Globe icon directly, not to `isReady=false` (a) is interpreted as being loaded; Only spinners are shown when a request has been made for the creation of a capital and is not ready.
- Before creation URL Continue to pass. `pendingUrlRef` Line up. `dom-ready` And then the new guest takes over. `loadURL`. guest continues to be mounted after creation and is not rebuilt by empty state or visible changes.
- agent/browser-use Tab still needs to create and report guest before the first navigator, otherwise main waiting for attach and the first browser company to form a loop waiting. Residency status also maintains immediate mount.

```text
human blank tab -> empty state -> confirm navigation -> create guest -> dom-ready -> loadURL
agent/restore tab -> create guest -> did-attach -> main take over/restore
```

## Authentication

- Single-scale coverage of human blank tab no webview, draft no webview, and back-to-car creation and consumption of navigation.
- Single-check to overwrite empty-state display of Globe instead of spinner, which does not create guest.
- Single-covered angent tab is still reported before the first navigation.
- Official Electron E2E `browser-empty-state-deferred-guest.test.ts` Covers the real life cycle of human tab: renderer when new empty tab DOM With main `webContents` None of them, and the address bar only enters a non-return vehicle and remains empty; Only create a guest when you get back to the car. URL and show the page.
- Implementation `pnpm typecheck`.
- Implementation `pnpm lint`.
