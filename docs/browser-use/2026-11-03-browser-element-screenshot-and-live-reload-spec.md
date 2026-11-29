# Built-in Browser: Design-Mockup Elements with Screenshots, Local-Page Auto-Refresh, HTML Single-Click Open

Date: 2026-11-03
Status: Implemented

This document covers three increments to the built-in browser; for prerequisite semantics, see
[Free-size viewport](2026-07-15-responsive-browser-viewport-spec.md) and
[Device presets and export](2026-10-16-browser-device-presets-and-export-spec.md). All three serve only human users' browser display;
they add no Agent tools and do not change the Browser Use protocol.

## 1. Design-mockup elements with screenshots

After click-selecting an element on a design-mockup page ([Design Tools](2026-11-03-browser-design-mode-spec.md), section 4), an element token appears in the composer body; at the same time, a screenshot of that element is added to the composer as
a hidden image attachment, sent with the message with no thumbnail shown (on upload failure it returns to the attachment row for display). "Select element" on ordinary web pages stays as before: only an element card, no screenshot (11-05 feedback).

- **Frame capture location**: renderer-side `<webview>.capturePage()` crashes the renderer natively, so it takes the same
  `CaptureBrowserGuestPage` channel as "Export as PNG", with main capturing the guest's current full frame and then cropping by the request's `clip`.
- **Coordinate conversion**: `clip` is the element's `getBoundingClientRect()` in guest CSS px, with the `innerWidth/innerHeight` at that moment.
  Main uses "actual frame dimensions / CSS viewport dimensions" as the ratio and does not read the host DPR: this holds under Retina, Windows 125% / 150% fractional scaling, free size
  (DPR=1 but the native surface allocated at the host backing scale), and Desktop zoom compensation. Edges round outward so nothing is clipped off;
  parts beyond the viewport are cropped away, and a fully invisible element returns `clip_out_of_view`.
- **Highlight layer**: the selection script has already removed the highlight layer before returning its result; the renderer waits two frames before reading the viewport size, ensuring no highlight box appears in the screenshot.
- **Attachment**: the chip's payload carries an optional `screenshot` (in memory only, not in the prompt text). The composer uses
  `useContextImageAttachments` (the plugin-ui public entry point, the same implementation as plugin context images) to pre-upload it as an image attachment when the chip is added, on the same path as pasted screenshots; the N in the filename
  `element-N.png` matches `## Element N` in the prompt: both use the stable number assigned when the chip is added (current maximum + 1; overwriting the same id keeps the original value), so after earlier chips are deleted they still correspond one to one, and numbering may be non-contiguous. When a chip with the same id is overwritten or deleted, the old attachment is withdrawn;
  when switching conversations the chips are cleared, and the undo function captured at attach time deletes the old conversation scope's attachments, leaving no orphaned screenshots without chips.
  While a send is in flight (the attachment is already frozen into this send, ACK not yet arrived), deleting a chip or switching away still withdraws as usual: the screenshot finishes uploading as a conversation attachment at selection time and
  does not go through cross-machine staging; `useComposerAttachments.removeAttachment` calls cancel only for staged / uploading attachments, and withdrawal only removes the composer entry,
  leaving the sent reference and remote file unaffected (verified locally and on an SSH remote; see coverage matrix BU-E2E-021). Withdrawal after sending is a no-op.
- **Limit**: screenshots count toward the existing 8-attachment limit. When full, no screenshot is added, only the text chip, and the attachment area shows the limit-reached hint as usual.
- **Failure**: when frame capture fails or the host does not support it (no `<webview>` on Web), only the text chip is added, without affecting selection itself.

## 2. Local-page auto-refresh

When a human user's tab opens a `file://` page, the page auto-refreshes after a local file it actually loaded changes, with scroll position preserved.

- **Only page resources count**: the main HTML + `file://` resources the page references (read once after each `dom-ready`, waiting for `load`, at most 200).
  file:// loads do not enter Resource Timing, so it scans the DOM (link / script / img / source / video / audio / iframe / object) and
  readable stylesheets (including `@import`, `url(...)`), then merges in `performance.getEntriesByType("resource")` (fetch / XHR etc.). A refresh happens only when the changed path is in the manifest; other files in the same directory (another repo's build output on the Desktop, etc.) do not trigger it.
  When a path outside the manifest changes, the current manifest is read once more to recognize resources the page requested only after load. Changes under `node_modules` and `.git` do not trigger it.
- **Watch scope**: the directories containing the resources, non-recursive, at most 16 directories (the main HTML directory first). When the watcher merges multiple paths in one debounce window
  without giving specific paths, it re-stats the resources in that directory and refreshes only when `mtime`/`size` differ from load time.
  file:// is always the local disk, so watching and stat go through the local base host regardless of whether the current workspace is remote.
- **Refresh**: after a 300 ms change debounce, `reload()`. Before reload it reads `scrollX/scrollY`, injects a restore script at the new page's `dom-ready`,
  and `scrollTo`s after `load` (once images have expanded the height). When the webview is rebuilt (`webviewGeneration` changes), a pending restore is voided.
- **Visibility**: a hidden tab only records "there was a change" and refreshes once when it becomes visible again; it does not refresh repeatedly in the background.
- **Scope**: only tabs opened by human users; the Agent's browser-use tabs do not auto-refresh, to avoid interrupting the Agent's page operations.
  http(s) pages are not handled (dev servers have their own hot reload). A watch failure only logs; the page remains usable and manually refreshable.

## 3. Single-clicking HTML in the file tree opens the built-in browser

Settings → Browser → Open with gains a new toggle, "Open in the built-in browser when single-clicking an HTML file" (`fileTreeHtmlClickOpensBrowser`).

- **Off by default**: current behavior stays — single-clicking `.html` opens the source preview; changing the default open behavior is a product decision and does not switch with this feature.
- **When on**: single-clicking a local `.html` / `.htm` file in the file tree opens the built-in browser through the same entry point as the context menu's "Open in browser".
  The conditions match that menu item too: files in a remote workspace are not on the local disk and still open the source preview; Git-deleted virtual rows do not open.
- **Source entry unchanged**: the context menu's "Open" is always the source preview, and double-click behavior is unchanged.
- **Storage**: a local UI preference, always reading and writing the local base host's settings; even when the settings page renders under a remote workspace it does not write to the remote.
  The new field is optional with default false, and old versions ignore unknown fields when reading (the settings schema is not strict; a validation failure would reset the whole file to defaults, so it must not become strict). E2E: BU-E2E-025.

## Acceptance

- After click-selecting on a design-mockup page, an element token appears in the composer with a hidden `element-1.png` (the sent message carries that attachment); the screenshot contains only that element, with no highlight box; on Retina it is 2x pixels.
- Deleting the token withdraws the screenshot at the same time; switching to another conversation and back leaves no residual screenshot attachments.
- Click-selecting with 8 attachments already present: only the token appears, with a hint shown.
- "Select element" on an ordinary web page: only an element card, and no screenshot attachment in the composer.
- Open a workspace HTML file, scroll to the middle, and edit the CSS it references: within 2 seconds the page refreshes, the styles take effect, and the scroll position is unchanged.
- Editing a file while the tab is hidden does not refresh; switching back to the tab refreshes once. Editing a file does not refresh tabs the Agent opened.
- By default, single-clicking `landing.html` opens the source preview; with the toggle on, single-clicking enters the built-in browser while the context menu's "Open" remains the source preview; the toggle persists after restart.
