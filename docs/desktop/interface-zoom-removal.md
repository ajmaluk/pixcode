# Interface Zoom Removal

## Background

PixCode formerly offered three interface zoom levels: small, normal, and large. Entry points included the desktop View menu shortcuts, the settings page, and the sidebar account menu, and the current window zoom was persisted through `localStorage` and Electron `webFrame` / `webContents`.

## Goals

- Remove the user-visible interface zoom feature.
- Remove the logic that restores `pixcode-zoom-level` at startup, so a historical scale no longer affects the first screen.
- Remove Actual Size / Zoom In / Zoom Out and their shortcuts from the desktop View menu.
- Remove the interface zoom entries from the UI settings page and the account menu.
- Remove the platform/preload/web fallback APIs that existed solely for interface zoom.

## Non-goals

- Do not remove the macOS system window green-button zoom/maximize/fullscreen behavior.
- Do not remove zoom with its own semantics in business canvases, graphs, PDFs, documents, or animation components.
- Do not proactively migrate or clean the historical `pixcode-zoom-level` key in `localStorage` on user machines; once the code no longer reads it, it naturally expires.

## Impact surface

- Desktop: the app menu no longer registers interface zoom shortcuts, and the main process no longer handles the `resetZoom` / `zoomIn` / `zoomOut` desktop commands.
- Web/phone: these were only no-op fallbacks before, so removal does not change the remote path.
- UI layer: the settings page and sidebar account menu no longer show interface zoom.

## Later addition

- `docs/desktop/system-zoom-shortcuts.md` restored controlled system page-zoom shortcuts. It provides only the current-window zoom capability of `Cmd/Ctrl + +/-/0`, limited to 5 steps above and below the default size, and does not restore the legacy persisted interface zoom setting or UI entry points.
