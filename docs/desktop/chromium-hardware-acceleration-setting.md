# Chromium Hardware Acceleration Setting

## Background

The PixCode desktop app runs on Electron/Chromium. Some GPU or driver environments may show white screens, crashes, or rendering anomalies on the GPU initialization, page compositing, or WebGL paths. Electron allows `app.disableHardwareAcceleration()` only before `app.ready`, so the product switch must be saved as startup configuration and take effect on the next launch.

## Product semantics

- Setting name: Chrome hardware acceleration.
- Default: on.
- When off: the next desktop launch calls `app.disableHardwareAcceleration()`.
- When on: `app.disableHardwareAcceleration()` is not called, restoring the Electron/Chromium default hardware-acceleration behavior.
- After a change, the user must be prompted to restart the app for it to take effect; this change does no runtime live switching.
- This scope does not include Linux AppImage deep-link `.desktop Exec` parameter synchronization.

## Implementation boundaries

- The configuration field is written to the global `AppSettings` and expresses only desktop startup behavior; Web and phone clients reading the field produce no platform action.
- Early startup synchronously reads the file `~/.pixcode/v2/setting.json`, avoiding reading only after `createSettingService().get()` or `app.whenReady()`, which would be too late.
- A read failure, missing configuration, or illegal configuration type all fall back to the default on and do not affect app startup.
- The UI shows the switch only on the desktop settings page; the copy explains that turning hardware acceleration off can avoid some GPU/driver problems and makes clear that it takes effect after a restart.

## Verification

- Unit tests cover the settings schema default and patch.
- Unit tests cover startup-configuration extraction and the `app.disableHardwareAcceleration()` call boundary.
- Unit tests cover the settings-page desktop switch rendering and callback.
- After completion, run `pnpm typecheck` and `pnpm lint`.
