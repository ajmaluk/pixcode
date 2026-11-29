# Dev Build App Icon Badge

## Background

When the development build (`pnpm dev:desktop`) and the release build of PixCode run locally at the same time, the two Dock icons are completely identical and cannot be distinguished.

## Approach

When running unpackaged (`!app.isPackaged`), the main process overlays a blue diagonal "DEV" ribbon in the top-left corner of the app icon during startup:

- Rendering: `renderDevBadgeIcon()` in `packages/desktop/src/main/devIconBadge.ts`
  - Reads `build/icon.png` (`icon_windows.png` on Windows)
  - Composites directly with `sharp`: `buildDevRibbonSvg(size)` generates a blue ribbon SVG with white "DEV" text rotated around -45°, with geometry scaled proportionally to the icon size
  - The ribbon thickness uses `19.9%` of the icon size and the text uses `15.2%`, enlarged overall by about `20%` over the previous version
  - The rotation center is at `24%` of the icon size; after the ribbon is enlarged it also moves down and to the right, leaving a more visible black area of the original image in the top-left corner
  - The ribbon is first composited onto the original image with `composite`, then the original image itself is used as a `dest-in` mask so the ribbon is clipped along the icon's rounded outline and does not overflow into the transparent corners
  - The resulting PNG is converted to a `nativeImage`, entirely in memory and never written to disk
  - If any step fails, a warn log is recorded and `null` is returned, falling back to the original icon without affecting startup
  - The early implementation used a hidden offscreen `BrowserWindow` + canvas rendering (dependent on window lifecycle/polling/timeouts, slower and fragile); desktop already depends directly on `sharp`, so switching to pure image compositing is leaner and more reliable
- Application points (`packages/desktop/src/main/index.ts`):
  - macOS Dock: `applyAppIcon(devBadgeIcon ?? iconPath)` (`applyAppIcon` already supports passing a `NativeImage` directly)
  - Windows/Linux window icon: the main window is created through `createWindowInstance()` → `createWindow()` → `createBrowserWindow()`, the `iconPath` parameter has been extended to `string | NativeImage`, and in dev `devBadgeIcon ?? iconPath` is passed, so the taskbar/title bar shows the DEV badge accordingly; the update status window likewise uses the badged image
- The packaged build does not run this logic at all, and its icon is unchanged.

## Tests

- `packages/desktop/test/devIconBadge.test.ts`: ribbon SVG contract (diagonal rotation, blue background, proportional sizing, top-left positioning); `renderDevBadgeIcon` success, read failure, and empty image fallback paths
- `packages/desktop/test/desktopWindowChrome.test.ts`: `applyAppIcon` uses the passed `NativeImage` directly; `createBrowserWindow` passes the `NativeImage` icon through to `BrowserWindow.icon` (Windows/Linux main window badge regression guard)
