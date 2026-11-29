# Linux AppImage Desktop Icon Integration

## Background

Running a Linux AppImage directly does not stably write system-level `.desktop` files and hicolor icon themes as a deb installation package does. Some desktop environments' taskbars/Docks do not rely only on Electron `BrowserWindow.icon`; they also match running windows through `.desktop` `Icon` and `StartupWMClass`, so direct AppImage runs may display a default icon.

## Goal

- Enhance only the Linux AppImage direct-run experience without affecting deb, Windows, macOS, local development, or remote-control chains.
- Refresh the user-level `pixcode.desktop` at startup so `pixcode://` protocol callbacks continue pointing to the current AppImage path—write user-level only when no system-level `pixcode.desktop` ordinary file exists in `XDG_DATA_DIRS` (default `/usr/local/share:/usr/share`); when a system-level entry exists (rpm/deb installed), skip user-level writing and icon installation to avoid shadowing the system installation, and the system installation form also cleans legacy user-level entries marked `Comment=PixCode Desktop App` (see `docs/desktop/linux-appimage-deep-link.md`).
- At startup, install the bundled 512x512 PNG into the user-level hicolor icon theme, increasing the probability that `Icon=pixcode` is matched by taskbars/Docks.

## Implementation

During Linux packaged startup, `registerDeepLinkProtocol` receives the current bundled 512x512 icon path. `registerLinuxDeepLinkProtocol` prefers `XDG_DATA_HOME` when resolving the user data directory and falls back to `~/.local/share` when unset. It writes only when the `APPIMAGE` environment variable is detected, the icon source file exists, and no system-level `pixcode.desktop` ordinary file exists in `XDG_DATA_DIRS`:

```text
$XDG_DATA_HOME/icons/hicolor/512x512/apps/pixcode.png
$XDG_DATA_HOME/applications/pixcode.desktop
```

After writing, refresh on a best-effort basis:

```text
gtk-update-icon-cache -f -t $XDG_DATA_HOME/icons/hicolor
update-desktop-database $XDG_DATA_HOME/applications
xdg-mime default pixcode.desktop x-scheme-handler/pixcode
```

When refresh commands do not exist, fail, or time out, only record `warn`. External commands must set short timeouts; when the icon is unchanged, skip `gtk-update-icon-cache` and do not block application startup unboundedly.

Core deep link registration must execute before icon installation. Icon installation is optional desktop integration; failures in directory creation, file reading, copying, or cache refresh can only degrade to `warn` records and must not block `.desktop` writing or `xdg-mime` protocol association.

## Boundary

This capability cannot guarantee that all Linux desktop environments display taskbar icons 100%. Wayland/X11, GNOME/KDE/other Docks, users running AppImage directly from terminals, and icon cache policies all affect matching results. When stable desktop integration is needed, the deb installation package remains the preferred recommended path.
