# Linux Close Window to Tray (close-to-tray) Spec

## Background and Goal

Windows already supports "hide to tray and stay resident when closing the window" (the `closeToTrayOnWindows` setting, on by default). Linux currently goes straight to "confirm exit → `app.quit()`" on window close, which conflicts with PixCode's product intent as a long-task background app (preventing accidental closes from interrupting agent sessions).

macOS's "close window without quitting" relies on the system-level app lifecycle model (Dock residency + running indicator); Linux desktops have no such model, and the only residency mechanism with a visible entry on Linux is the system tray (StatusNotifierItem). Linux therefore aligns with the **Windows tray mode**, not the mac mode.

Linux desktop tray support is inconsistent:

- KDE / XFCE and similar natively provide a StatusNotifierItem host
- GNOME removed the system tray by default from 3.26, requiring users to install AppIndicator-class extensions
- Electron `new Tray()` on hostless GNOME **succeeds in creation but does not render and does not error** — silent failure

The core design principle is therefore: **residency capability depends not on whether the tray was created successfully, but on whether the tray can actually be rendered; if undetectable, degrade to the existing "confirm exit" path so users never lose contact**.

## Behavior Matrix

| Platform / environment   | Setting toggle             | Default | Close behavior                                            | Tray                                      |
| ------------------------ | -------------------------- | ------- | --------------------------------------------------------- | ----------------------------------------- |
| Windows                  | Operable (unchanged)       | On      | Hide and stay resident (unchanged)                        | Resident                                  |
| Linux + tray available   | Operable                   | **Off** | After user enables: hide and stay resident                | Created after capability detection passes |
| Linux + tray unavailable | **Greyed out, locked off** | —       | Existing "confirm exit" path, same as today               | Not created                               |
| macOS                    | Setting not shown          | —       | System default (close without quitting, Dock keeps alive) | None (unchanged)                          |

Recovery entries for hidden residency: the tray icon (click/double-click to recall, menu includes quit) + the existing `second-instance` recall (clicking the pin icon/desktop icon, already implemented, no changes needed).

## Tray Capability Detection

### Detection Signal

Whether the `org.kde.StatusNotifierWatcher` name on the session DBus has an owner:

- Has owner → an SNI host exists (KDE/XFCE natively; GNOME after installing an AppIndicator extension) → tray available
- No owner / query failure / timeout → treated as "unavailable" (safe default)

**No hardcoded desktop-environment list is maintained** (no "GNOME means unsupported" judgments); one signal naturally covers all desktop environments, and future desktops need no code changes.

`XDG_CURRENT_DESKTOP` containing `gnome` (case-insensitive) → marks `gnomeLike`, used only for whether greyed-out copy appends an "install an AppIndicator extension" hint.

### Detection Implementation

Zero new dependencies: try system tools in order to query `org.freedesktop.DBus.NameHasOwner` on the session bus:

1. `gdbus call --session --dest org.freedesktop.DBus --object-path /org/freedesktop/DBus --method org.freedesktop.DBus.NameHasOwner org.kde.StatusNotifierWatcher` (standard on GNOME-family systems, outputs `(true,)` / `(false,)`)
2. `busctl --user call org.freedesktop.DBus /org/freedesktop/DBus org.freedesktop.DBus NameHasOwner s "org.kde.StatusNotifierWatcher"` (standard on systemd-family systems, outputs `b true` / `b false` — booleans unquoted; the parser also accepts quoted variants)
3. `qdbus org.freedesktop.DBus /org/freedesktop/DBus org.freedesktop.DBus.NameHasOwner org.kde.StatusNotifierWatcher` (Qt family, outputs `true` / `false`)

Any tool giving a definite result returns immediately; missing tools/execution failures/timeouts (about 1.5s) → treated as unavailable. The three tools cover mainstream distributions; extreme environments missing all three fall to the safe default, behaving like GNOME default (no residency) without losing contact.

### Cache and Refresh (monitor)

The close path `handleDesktopWindowCloseRequest` is a synchronous callback that cannot await probing; the main process therefore maintains a **synchronous cache**:

```
createCloseToTrayCapabilityMonitor
  ├─ getSync(): on Linux returns the cached value; before the first probe completes after startup returns null (treated as unavailable, taking the safe path)
  └─ refresh(): asynchronously probes and updates the cache
```

Refresh timing (no periodic polling, avoiding resident subprocesses):

- First probe after app ready
- When the settings page queries via IPC (re-probe if the cache is stale beyond 10s) — users who install an extension and open the settings page immediately see the toggle ungreyed

Startup timing note: in autostart scenarios Linux's StatusNotifierWatcher may start later than PixCode, making the first probe false; opening the settings page afterward re-probes and corrects it; window closes in the meantime take the safe path (confirm exit), which is acceptable.

### Tray Creation Timing and "Hideable Capability" Merge (CR-01)

- Windows: created after app ready, with `trayReady` set by the creation result
- Linux: **created after capability probing passes** (no creation on probe failure, avoiding registering DBus names nobody renders); tray creation follows capability, not the setting toggle (consistent with Windows semantics: the setting only controls whether closing stays resident, not tray residency); when a settings-page IPC query finds capability newly available without a tray built, it builds one then
- Linux tray icons use PNG (dev: `build/icon.png`; packaged: `resources/icon.png`, with extraResources already packaging unconditionally, no packaging-config changes needed); Windows continues using `tray_icon.ico`

**Final adjudication of hideable capability (`resolveCloseToTraySupported`)**: a DBus watcher's existence proves only that the desktop may have a host, not that an Electron `Tray` instance was created successfully (missing icons, unready sessions, and similar make `new Tray()` throw). Before hiding a window, the final user entry must be verified to really exist:

```
win32:  trayReady
linux:  trayReady ∧ DBus capability probe passed
other:  cannot hide
```

Both the close branch and settings-page capability queries (IPC) read this merged result; any unmet condition follows the unavailable path of confirm-exit/greying, eliminating "DBus available but Tray creation failed, so hiding loses contact".

## Close Path

The hide-branch condition in `handleDesktopWindowCloseRequest` generalizes:

```
Close request
  ├─ (win32 or (linux with closeToTraySupported)) + setting on + not forced/explicit quit
  │     → win.hide() residency (existing Windows branch behavior)
  ├─ darwin / not the last window → system default
  └─ otherwise (Linux without tray, or setting off)
        → existing "last window confirm exit" path (confirmation dialog in production with running sessions)
```

`closeToTraySupported` reads the monitor's synchronous cache (empty counts as false, the safe default). Setting on but capability unavailable at the close instant → no residency, taking confirm-exit instead, so "hidden with nowhere to recover from" never occurs.

`window-all-closed` needs no changes: `win.hide()` only hides without destroying the window and does not trigger it.

## Setting

### Storage Key Compatibility

The `closeToTrayOnWindows` storage key and schema are retained (avoiding stored-settings migration cost), with semantics extended only to Linux. Internal naming such as function parameters changes to the semantically neutral `closeToTray`.

### Linux Default-Value Migration

Problem: existing Linux users have already had `closeToTrayOnWindows` reset to `true` by `migrateCloseToTrayOnWindowsDefault` (shared, with no platform concept), and Linux previously had **no settings entry** (the UI showed only on Windows), so stored true cannot be an explicit Linux-user choice.

Scheme: add a marker field `closeToTrayLinuxMigrationInitialized` (schema default false); when the main process bootstrap loads settings:

```
Linux && !closeToTrayLinuxMigrationInitialized
  → force closeToTrayOnWindows false (reset to default off) + write initialized=true
Linux && initialized → closeToTrayOnWindows ?? false (respect explicit user choice)
non-Linux        → unchanged (closeToTrayOnWindows ?? true, marker field unread)
```

Fresh Linux installs complete the reset at first startup, defaulting off.

**Persistence timing (CR-02)**: the migration write must `await` completion before startup continues (before window creation/renderer settings reads), guaranteeing the settings page always reads post-migration values; local JSON write time is negligible. **Write failure** (disk full/read-only, etc.): the in-memory value falls back to the persisted file's current value (`resolveCloseToTrayRuntimeValue`), maintaining "the file is the sole trusted source" — main behavior and settings-page display stay consistent (both file values), avoiding dual data sources; migration retries at next startup, and during failure Linux users keep the pre-migration old behavior.

### Channel (State Hierarchy)

```
main process (sole data source)
  closeToTrayCapabilityMonitor ──cache──→ close branch (getSync)
  mainSettingService (settings persistence)──closeToTrayOnWindows──→ close branch
        │ ipcMain.handle(GetCloseToTrayCapability)
        ▼
preload bridge (window.pixcode.getCloseToTrayCapability)
        ▼
renderer desktopPlatform (IPlatformService adapter)
        ▼
SettingsPage (greying judgment; Web/remote without a bridge do not implement it, and the setting already shows only on desktop)
```

Return DTO: `{ supported: boolean; gnomeLikeWithoutTray: boolean }` (the latter = gnomeLike && !supported, deciding the copy).

### Settings Page UI

- Display condition expands from `isWindowsDesktop` to `isWindowsDesktop || isLinuxDesktop`
- Linux with `capability` querying/unavailable → Switch greyed out (`disabled`)
- Greyed description copy: "The current desktop environment provides no system tray, so close-to-tray residency cannot be enabled"; with `gnomeLikeWithoutTray`, append: "GNOME users can install an AppIndicator-class extension and restart the app to enable it"
- Windows does not query capability; the toggle is directly usable (unchanged)

## i18n

- Reuse the existing `settings.closeToTrayOnWindows` (the copy "Hide to tray when closing the window" is itself platform-neutral)
- Add `settings.closeToTrayUnavailable` and `settings.closeToTrayGnomeHint` (Chinese and English)

## Limits and Follow-Ups (Not This Phase)

- **Tray icon assets**: at 22–24px on Linux, directly using the color app PNG has mediocre recognizability; later produce monochrome symbolic-style icons (one per light/dark theme)
- **Dynamic capability listening**: could subscribe to DBus `NameOwnerChanged` to sense watcher online/offline in real time and dynamically build/destroy the tray; this phase covers the main scenario with "settings-page query refresh"
- **Real-device verification items** (CI containers have no desktop sessions and cannot cover them): KDE/XFCE tray interaction, GNOME before/after extension installation, AppImage/deb/rpm/pacman four package formats; listed as MR pending verification
- Left-click behavior on GNOME is affected by AppIndicator extension implementations (may pop a menu rather than trigger `click`); `double-click` and menu entries provide fallback

## Test Requirements

- Capability probing: mock the subprocess executor, covering gdbus/busctl/qdbus output parsing, missing tools, timeouts, and non-Linux pass-through
- Close branch: matrix unit tests for linux + supported/unsupported × setting on/off (supplementing the existing `desktopWindowLifecycle.test.ts`)
- Linux default-value reset: unit tests after pure-function extraction (uninitialized forces false; initialized respects explicit values; non-Linux untouched)
- monitor: cache refresh and stale semantics
