# Automatically download and install updates

## Background

The Electron auto-update dialog needs to support the user choosing "automatically download and install updates from now on". That preference must persist to global settings and stay consistent with the same-named switch on the settings page. The standalone update window does not mount the full workspace service, so it cannot depend directly on the UI layer's `settingService`.

## Behavior

- A new setting `autoDownloadAndInstallUpdates` is added, off by default.
- In the "not downloaded" state, the update dialog shows a left-aligned checkbox above the bottom buttons: "Automatically download and install updates from now on".
- The same switch is shown in the settings page's general group.
- When the setting is on and an available update is detected, the main process automatically invokes the current download flow.
- During download, the main update entry shows progress/loading state and can still be clicked to reopen the same update window. Closing the small window only ends the display and does not cancel the background download; for the window rules, see [Server Manifest auto-update](auto-update-service-manifest.md).
- After the download completes, the user clicks "Restart to update":
  - If no Agent session is running, the existing `quitAndInstallUpdate()` executes directly.
  - If tasks are running, the user is first told that the app will quit and restart and in-progress tasks will be interrupted; the update executes after user confirmation.

## Architecture

- Setting persistence continues to use `AppSettings` and `settingService`.
- The main-process `autoUpdater` reads the setting in the `update-available` event and triggers the automatic download, avoiding dependence on whether any renderer window is open.
- The standalone update window reads and writes the auto-update preference through a narrow platform interface, without exposing the full setting service.
- The pre-restart task check reuses the existing `IPlatformService.getDesktopSessionActivity()`, avoiding the UI layer reading the task store directly or accessing service implementations across layers.

## Verification

- Unit tests cover:
  - The settings schema default and patch.
  - With the preference on, detecting an update starts the download automatically.
  - The dialog checkbox writes the setting and triggers a download under the currently available update.
  - During download, the main update entry can reopen the current progress.
  - With tasks running, the restart button requests confirmation first.
- `pnpm typecheck` and `pnpm lint` still need to run.
