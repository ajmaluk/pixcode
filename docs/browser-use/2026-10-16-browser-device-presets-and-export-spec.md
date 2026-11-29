# Built-in browser device presets and export

Date: 2026-10-16
Status: implemented

This document describes only the increment on top of [built-in browser free-size viewport](2026-07-15-responsive-browser-viewport-spec.md);
existing semantics such as coordinates, zoom, metrics replay, screenshot surface, and Agent Browser Use isolation all follow that document and are not repeated here.

## Background

Design drafts are often delivered as HTML files in the workspace; users click preview cards to view them in the built-in Browser sidebar.
The two most common actions when viewing design drafts currently lack manual entry points:

- **Viewing at device sizes**: only manual width/height entry in free-size mode.
- **Sending the design draft to others**: the Browser sidebar has no screenshot or print exit, so the Agent must be asked to export again.

Both serve only human users' browser display, adding no Agent tools and changing no Browser Use protocol.

## 1. Device presets

Add a preset dropdown to the left of the width/height inputs in the free-size toolbar (`BrowserViewportToolbar`):

| Preset  | Width × Height |
| ------- | -------------- |
| Phone   | 390 × 844      |
| Tablet  | 834 × 1112     |
| Desktop | 1440 × 900     |
| Slides  | 1920 × 1080    |

- Selecting a preset is equivalent to the user submitting that width/height in the inputs: it calls the existing `onViewportSizeChange`, going through the same
  `updateResponsiveViewportSize` path and likewise writing the human user's browser display preference. No new IPC and no new viewport state.
- Preset values all lie within `BROWSER_VIEWPORT_LIMITS` (320–3840 × 320–2160); the preset table lives in shared, defined alongside the limits.
- The dropdown shows the preset name matching the current width/height; when no preset matches it shows "Custom". Width/height inputs keep their original behavior, and after manual value changes the dropdown becomes "Custom" accordingly.
- Selecting a preset does not change the current preview zoom level (Fit / percentage), following free-size mode's rule of "reset zoom only when the mode is enabled".
- No automatic tier selection by filename or slide markers: choice stays with the user, avoiding mutual overwriting with Agent `setViewportSize` results.

## 2. Export PNG / PDF

Add two items to the Browser toolbar "More" menu (`BrowserToolbarMoreMenu`): "Export as PNG" and "Export as PDF".

- **Execution location**: PDF is produced by the renderer directly calling the current `<webview>`'s `printToPDF()`; PNG is produced by the renderer handing the guest's
  `webContentsId` to main (the `CaptureBrowserGuestPage` channel), with main calling `capturePage()` on that guest and returning the bytes.
  Reason: real-device verification shows renderer-side `<webview>.capturePage()` natively crashes the renderer (`render-process-gone`
  `exitCode=5`), the same pit as the "V8 FATAL" Agent screenshots avoid in main; PDF's `printToPDF()` works normally in the renderer.
  Main accepts only requests from the window embedding that guest (`hostWebContents` is the sender), serializes per guest, and bounds frame waits (15 s); timeout only ends this wait, and before the underlying frame capture settles, new requests for that guest return `capture_in_progress` without stacking captures; release occurs at whichever comes first of underlying settlement, guest destruction, or exceeding 2× deadline from initiation (30 s; capturePage stays pending while the window is minimized), with forced release logging warn (E2E: BU-E2E-027).
  Results go through the existing `saveFile({ data, suggestedName })` for the user to choose the save location, bounded by its 50 MB cap.
- **PNG**: exports the current visible viewport's rendering result. In free-size mode this is the page viewport at the set width/height, excluding the sidebar frame and toolbar;
  no full-page long screenshots.
- **PDF**: `printBackground: true`; page size preferentially uses the page's own `@page` declaration (`preferCSSPageSize`), otherwise default paper;
  HTML presentation templates already provide print pagination styles and output per their pagination.
- **Filename**: defaults to the page title with filesystem-disallowed characters removed, plus `.png` / `.pdf`; empty titles use `page`.
- **Availability**: same as "open externally" — the guest is ready and the current URL is a Web URL or file URL; inline-protocol pages such as about/data disable both items.
- **Mutual exclusion**: while an export is in progress on the same tab, both items are disabled, preventing repeated print-pipeline triggers; export does not change page layout, DPR, viewport, or preview zoom and
  does not enter the Agent screenshot critical section. Failures prompt via toast and do not throw to the page.

## Not doing

- A separate design-canvas sidebar: it would form a second HTML preview alongside the Browser sidebar.
- Element style editing, design token adjustment, and presentation paging: handled by a later design mode inside the Browser sidebar, outside this document's scope.
- Automatic opening of HTML preview cards: evaluated separately.
- Agent-side export capability: the Agent continues using browser-use screenshots and the pdf plugin's HTML-to-PDF.

## Acceptance

- Presets: after selecting each of the four presets, width/height inputs match the actual guest viewport; after manually changing width/height the dropdown shows "Custom";
  after restart the last selected width/height restores; selecting presets does not change zoom levels; after Agent `setViewportSize` the dropdown shows per the new width/height.
- Export: local HTML and http pages can export PNG / PDF and save; pages such as about:blank are disabled; clicking again during export has no effect;
  page viewport, preview zoom, and scroll position are unchanged before/after export; PNG exported at free size 390 × 844 has an aspect ratio matching the viewport.
- Regression: free-size existing behavior (out-of-bounds prompts, Fit, Desktop zoom compensation, Agent viewport isolation) is unchanged.
- Windows: save dialogs with Chinese titles in default filenames save normally; file:// Chinese-path page export works.
