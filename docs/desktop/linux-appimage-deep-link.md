# Linux AppImage Deep Link callback

## Background

Linux `.deb` / `.rpm` installers register the `pixcode://` protocol through a system-level desktop entry, so login callbacks reliably return to the installed app. A directly-run AppImage has no fixed install entry; PixCode writes a user-level `~/.local/share/applications/pixcode.desktop` at startup so that `pixcode://...` after browser login can be handed to the current AppImage (provided no system-level entry with the same ID exists in the system; see "Coexisting with system installs" below).

A user on Ubuntu 24.04 + NVIDIA found: when manually launching the AppImage with parameters such as `--no-sandbox`, `--disable-gpu`, and `--use-gl=swiftshader`, both the window and the login page open; but after the browser callback triggers the `.desktop Exec`, the system relaunches by the bare AppImage path without those parameters, the process crashes during Electron sandbox/GPU initialization, and the app stays stuck on "waiting for browser callback".

## Approach

- Only in the AppImage scenario, use the `APPIMAGE` environment variable as the protocol handler executable; the premise is that no system-level entry with the same ID exists (when one exists, skip the user-level write; see "Coexisting with system installs").
- In the AppImage scenario, preserve from the current `process.argv` a small set of safe launch switches that affect Electron/Chromium startup success, and write them into `.desktop Exec`.
- `.deb`, development mode, and ordinary binary installs continue to write the bare executable and do not copy the current argv.
- Do not persist one-time or sensitive parameters such as deep link URLs, workspace paths, debug ports, or user data directories.

Switches currently allowed to persist:

- `--no-sandbox`
- `--disable-gpu`
- `--disable-software-rasterizer`
- `--use-gl=...`
- `--use-angle=...`
- `--disable-features=...`
- `--enable-features=...`

## Coexisting with system installs (rpm/deb)

In XDG resolution, a user-level desktop entry always takes precedence over a system-level entry with the same ID (`~/.local/share/applications` before `/usr/share/applications`). Historically, the user-level `pixcode.desktop` written by an old AppImage would keep shadowing `/usr/share/applications/pixcode.desktop` after the user migrated to rpm/deb, leaving shortcuts and `zcode://` callbacks pointing at the old AppImage (while the file still exists) or simply broken (after the file is deleted). The registration logic therefore works by the following priority:

1. At startup, probe for a system-level `pixcode.desktop` along `XDG_DATA_DIRS` (default `/usr/local/share:/usr/share`); **it must be a regular file** to count as a valid system entry.
2. **When a system-level entry exists**: AppImage runs no longer write a user-level entry with the same name or a user-level icon, avoiding shadowing the system install again; system install forms such as rpm/deb clean up leftover user-level entries written by this app when they run. Ownership identification relies on the `Comment=PixCode Desktop App` marker line — only entries carrying that marker are deleted; user hand-written custom `pixcode.desktop` files (no marker, read failure, or unconfirmable ownership) are always kept and never cleaned up.
3. **When no system-level entry exists**: the original AppImage user-level registration behavior is unchanged.

Cleanup and read failures only log `warn` and degrade; they do not block `update-desktop-database` / `xdg-mime` protocol registration.

## Boundaries

This change only fixes AppImage protocol-callback relaunch parameter loss; it does not change OAuth state routing, single-instance forwarding, or `.deb` protocol registration semantics. If the user environment still needs `chrome-sandbox` SUID or `libfuse2`, the installation documentation needs to cover that separately.
