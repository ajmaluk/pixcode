# System Zoom Shortcuts

## Background

The desktop app previously removed PixCode's custom UI zoom settings to stop historical `localStorage` zoom factors from continuing to affect the first screen. After removal, the app menu also no longer contained Electron's native page-zoom roles, so the common system shortcuts `Cmd/Ctrl + +/-/0` could not zoom the current window's content.

## Goals

- Restore desktop system-level page zoom shortcuts.
- Use desktop commands to handle `Cmd/Ctrl + 0/+/-`, limiting the current window's page zoom level between shrink `-3` and enlarge `+5`.
- On macOS, after each zoom synchronously adjust the vertical position of the top-left traffic-light native buttons and notify the renderer to reverse-adjust the top overlay's left safe area; the traffic-light width itself does not change with page zoom, and the horizontal position temporarily keeps the system initial value.
- Affect only the desktop current window's page zoom; do not reintroduce a UI settings page, account-menu entry, persisted zoom level, or dedicated platform API.

## Non-goals

- Do not restore the old three-level UI zoom preference.
- Do not read or write the historical `pixcode-zoom-level`.
- Do not change the Web / mobile remote-control path; mobile still uses the browser's own zoom capability and the existing replayable recovery boundaries.

## Implementation

- `packages/shared/src/desktopMenu.ts` adds View-menu desktop menu copy for Actual Size, Zoom In, and Zoom Out.
- `packages/desktop/src/main/desktopApplicationMenu.ts` adds `CmdOrCtrl+0`, `CmdOrCtrl+Plus`, and `CmdOrCtrl+-` accelerators in the View menu, keeping a hidden `CmdOrCtrl+=` zoom-in fallback for different keyboard layouts.
- The View menu's Actual Size, Zoom In, and Zoom Out set disabled states by the currently focused window's zoom level: at default size Actual Size is disabled, at maximum `+5` Zoom In is disabled, at minimum `-3` Zoom Out is disabled; the hidden `CmdOrCtrl+=` fallback item shares Zoom In's disabled state.
- `packages/desktop/src/main/desktopCommandHandlers.ts` uniformly handles `ResetZoom`, `ZoomIn`, and `ZoomOut`, reading the current `zoomFactor` to convert to an internal level, calling `webContents.setZoomFactor(1.1 ^ level)`, and clamping the zoom level to `[-3, 5]`.
- After each zoom command the app menu refreshes; when the main window regains focus the menu also refreshes, avoiding the system menu keeping stale disabled states.
- `packages/desktop/src/main/desktopWindowButtonPosition.ts` reuses the macOS initial traffic-light position `{ x: 24, y: 25 }`, temporarily keeping horizontal `x` at `24`, computing vertical `y` displacement from the unified zoom factor `1.1 ^ level` multiplied by a `1.5` visual follow gain, then setting `setWindowButtonPosition`; the top overlay receives `leftPaddingPx` as `96 / zoomFactor`. Windows does not adjust native button coordinates but syncs `titleBarOverlay.height` to the current zoom level as `48 * zoomFactor`, so the top-right minimize/maximize/close buttons keep following zoom; the renderer uses Window Controls Overlay's `titlebar-area-*` CSS geometry as the right safe-area source of truth, keeping `136 / zoomFactor` as the fallback when the environment variable is unavailable. Self-drawn caption button width is derived from the real safe area divided by the three native buttons, avoiding zoom or DPI differences pushing the dropdown button into the minimize button area. Linux does not compensate the native button area for now.
- `packages/desktop/src/main/desktopWindowChrome.ts` reads the current `zoomFactor` immediately after window creation and syncs the macOS traffic-light position; `packages/desktop/src/preload/index.ts` synchronously reads `webFrame.getZoomFactor()` before React takes over the root, caching the top overlay safe area for `RootStartupLoading`'s first render while notifying main through `WindowControlsOverlayReady` to reset the traffic-light position early, avoiding waiting until the App page is entered.
- `packages/desktop/test/desktopApplicationMenu.test.ts` verifies the View menu forwards shortcuts to controlled desktop commands, and `packages/desktop/test/desktopCommandHandlers.test.ts` verifies the zoom upper/lower bounds.
