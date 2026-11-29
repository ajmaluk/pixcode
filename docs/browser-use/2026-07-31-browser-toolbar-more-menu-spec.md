# Built-in browser address-bar actions and More menu spec

> Status: implemented (2026-07-31)
> Scope: `packages/ui` unified built-in browser chrome; does not modify the Browser Use protocol, guest lifecycle, or remote-control message flow.

## 1. Goals

The built-in browser provides an "open in default browser" capability at the right of the address bar while converging action density in narrow sidebars.

The address input fixedly uses `h-7 rounded-lg` (28 CSS px high, 8 CSS px radius); the outer toolbar continues using `h-12` (48 CSS px), with the toolbar vertically centering the address box and action buttons.

After creating a new human browser tab, the empty state shows immediately, and no underlying `<webview>` is created before navigation is confirmed. Address-bar content before Enter is an unsubmitted draft: typing, pasting, or clearing the draft must not close the empty state or show the `<webview>` early; only after a legal URL submission is confirmed, an existing URL is restored, or an external navigation request is received does it enter the navigated state and show the `<webview>`.

The `<webview>` node itself fixedly uses a `#FFF` background, regardless of load state or PixCode light/dark theme. The human empty state delays guest creation, avoiding an initialized blank page compositing a white first frame early; it mounts and shows only after navigation is confirmed. No extra overlay may be added and no CSS injected into guest pages; page-declared backgrounds paint normally above that white base.

The address-bar actions' complete priority is fixed as:

```text
Free size -> Pick element -> Open in default browser -> Debug
```

The actual chrome permanently shows only the first two actions, with the third position fixed as the "More" menu:

```text
+---------- address ----------+ [Free size] [Pick element] [More]
                                                       |
                                                       +-- Open in default browser
                                                       +-- Debug
```

## 2. Interaction contract

- After submitting a legal URL, the address bar immediately shows the normalized target address. The first guest's initialization `about:blank` commit and load-end events must not clear that address; while waiting for the server response the target address continues to be kept.
- Attachment downloads do not commit pages: after confirming the same guest / URL's download event and navigation rejection, if the address bar still shows that download URL it restores to the current committed address; if the user has edited another draft or submitted a new URL, it is not overwritten. Download notifications and navigation rejections arriving in either order must converge, and ordinary load events still do not backfill the address bar.
- The address bar updates with real main-frame navigation commits, including redirects, page links, back/forward, and in-page navigation; subframes and general load-state sync do not backfill address drafts. When the user actively opens `about:blank`, the empty address still shows.

```text
Submit URL → address bar shows target → initialization about:blank (does not overwrite)
                         → real main-frame commit → address bar shows final URL
                         → confirmed download not committed → download address falls back to committed URL
```

- "Free size" and "Pick element" keep their existing icons, active states, disabled states, and order.
- "More" is the third permanent icon button at the address bar's right, supporting mouse and keyboard opening.
- The menu shows the two folded actions in complete action priority:
  1. Open in default browser.
  2. Open DevTools.
- "Open in default browser" uses the currently loaded page URL, not the unsubmitted draft in the address bar.
- External opening is allowed only when the current page is `http:`, `https:`, or `file:` and the guest is ready; `about:`, `data:`, empty pages, and not-ready states stay disabled.
- "Open DevTools" follows the existing guest-ready gate and `webview.openDevTools()` behavior.
- Clicking any menu item closes the menu; errors or detached guests continue using the existing safe-call and UI logger diagnostic boundaries.

## 3. Platform and state boundaries

External opening reuses `IPlatformService.openExternal`:

```text
  BrowserToolbar menu
  -> UnifiedBrowserView reads the current guest URL and validates http/https/file
    -> IPlatformService.openExternal(url)
      -> Desktop: Electron shell
      -> Web fallback: window.open
```

- No new UI direct access to `window.pixcode`.
- No new Desktop main / host process business state and no new synchronous IO.
- Desktop `desktop-continuous` and mobile `web-remote-replayable` stream, snapshot, queue, and owner/lease semantics are unchanged.
- Web currently does not expose the embedded-browser capability; shared components keep platform-injection compatibility.

## 4. Verification

- Component tests constrain the permanent actions to only "Free size, Pick element, More" and verify DOM order.
- Menu tests constrain "Open in default browser" to precede "Debug".
- Clicking external open on an `http/https` current page calls `platform.openExternal(currentUrl)` exactly once.
- Unsubmitted address-bar drafts cannot overwrite the current page URL.
- With `about/data` and guest not ready, external open is disabled and does not call the platform; all `file:` pages may call the platform.
- The Debug menu item continues calling the current guest's `openDevTools()`.
- App business unit tests are retired; run affected Desktop E2E, `pnpm typecheck`, `pnpm lint`, and architecture checks.
- `browser-empty-state-deferred-guest.test.ts` holds the first HTTP response, asserting the address bar keeps the target while the guest is still on the blank page; after releasing the redirect it shows the final address, and after actively opening a blank page the address bar is empty.

- CR-01: after a real attachment download completes, the page remains the original URL and the address bar and restored URL converge to the original page; covers download notifications later than navigation rejection, downloads initiated from blank pages, and late notifications not overwriting new drafts. Formal E2E: `browser/files/browser-download-navigation-address.test.ts`.
