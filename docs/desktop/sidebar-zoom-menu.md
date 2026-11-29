# Sidebar Zoom Menu

## Background

The desktop app already supports page zoom through the View menu and `Cmd/Ctrl + +/-/0`, with internal levels `[-3, 5]` and a per-level factor of `1.1 ^ level`. The sidebar avatar menu previously removed the legacy `pixcode-zoom-level` localStorage preference; the later restored lightweight menu reused only the current window's system zoom commands, so after a user adjusted zoom through the menu or shortcuts, the next restart returned to the default size.

## Goals

- Show an `Interface zoom` submenu in the desktop sidebar avatar menu, expanding to the three commands `Zoom In`, `Zoom Out`, and `Actual Size`.
- Menu items execute the existing `DesktopCommandIds.ZoomIn` / `ZoomOut` / `ResetZoom` and save the successful desktop zoom level as `AppSettings.desktopZoomLevel`.
- At main-window creation, the main process reads the saved level and applies it to `BrowserWindow.webContents` first, so the first screen, the macOS traffic-light position, and the Windows title-bar control area use the same zoom source of truth.
- Menu disabled states match the View menu: at the maximum `+5` level `Zoom In` is disabled, at the minimum `-3` level `Zoom Out` is disabled, and at the default level `Actual Size` is disabled.
- The renderer reads and subscribes to the current desktop zoom level through platform capabilities, so the sidebar menu state also synchronizes after shortcuts or the top menu trigger a change.

## Non-goals

- Do not change the Web / phone browsers' own zoom capabilities.
- Do not change the Web remote replayable recovery path, and do not add zoom state to the remote path.
- Do not restore the legacy settings-page Interface zoom preference or `pixcode-zoom-level` localStorage reads/writes.
- Do not spread phone Web remote replayable recovery semantics into the desktop continuous main path; the zoom preference affects only the desktop BrowserWindow.

## Implementation

- `packages/shared/src/platform.ts` defines `DesktopZoomState` and the `IPlatformService` desktop zoom read/subscribe capabilities.
- `packages/shared/src/channels.ts` adds the `GetDesktopZoomLevel` and `DesktopZoomLevelChanged` platform channels.
- `packages/shared/src/protocol.ts` and `packages/shared/src/validationAppSettings.ts` add `desktopZoomLevel`, allowing legacy configurations to omit it and accepting persisted levels within `[-3, 5]`.
- After a zoom command succeeds, desktop main sends the latest level to the corresponding window, writes `setting.json`, and continues refreshing the native View menu disabled states.
- At startup, desktop main reads `AppSettings.desktopZoomLevel` and passes it into the window creation flow as `initialDesktopZoomLevel`.
- Desktop preload caches the latest level and provides `getDesktopZoomLevel` / `onDesktopZoomLevelChanged`.
- `WorkspaceSidebarFooter` shows the `Interface zoom` submenu only when `isDesktop` and reuses the existing View menu command copy; the avatar menu restores the original display-preference order: `Language`, `App theme`, `Interface zoom`.
- The visible zoom item order in the desktop system View menu matches the sidebar submenu: `Zoom In`, `Zoom Out`, `Actual Size`.

## Verification

- Unit tests cover writing `desktopZoomLevel` after a successful zoom command and applying the persisted zoom first at window creation.
- `pnpm typecheck`
- `pnpm lint`
