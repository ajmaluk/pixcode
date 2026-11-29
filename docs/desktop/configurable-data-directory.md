# Configurable Data Storage Directory

## Overview

App data is stored by default in `~/.pixcode/v2/` (`~` is `os.homedir()`). Users can change the root directory corresponding to `~` in "Settings -> General -> Data storage path"; the `.pixcode/v2` suffix cannot be changed.

## Directory Structure

```
<dataBaseDir>/.pixcode/v2/          <- configurable data directory
  ├── logs/
  ├── perf/
  ├── sessions/
  ├── tasks-index.sqlite
  ├── telemetry-state.json
  └── ...

<dataBaseDir>/.pixcode/workspace/default/  <- real working directory shared by non-project conversations

~/.pixcode/v2/setting.json          <- Bootstrap pointer (always under the default homedir)
```

## Bootstrap Mechanism

`setting.json` always exists only at the default `homedir()/.pixcode/v2/setting.json` and does not migrate with custom directories. It is the bootstrap entry for the whole path switch:

1. Main process starts -> reads `dataBaseDir` from `homedir()/.pixcode/v2/setting.json`
2. If a value exists -> calls `setDataBaseDir(dir)` to switch all subsequent data paths
3. When starting the host process, passes it to the child process via the `PIXCODE_DATA_BASE_DIR` environment variable

Path resolution precedence (`getDataBaseDir()`):

1. The value set by `setDataBaseDir()` (main process bootstrap)
2. `process.env.PIXCODE_DATA_BASE_DIR` (host process receives via environment variable)
3. `os.homedir()` (fallback default)

## Copy Behavior

When the user changes the data directory, data from the old directory is copied to the new directory:

| Rule                                                    | Description                                                                                                                                                                                                                                  |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **setting.json and its transient files are not copied** | `setting.json` is the bootstrap pointer; `setting.json.lock` and `setting.json.*.tmp` are atomic-write intermediate states, existing only under the default homedir; copying them would cause migration races or old/new directory conflicts |
| **Existing files are not overwritten**                  | `force: false` — if the target directory already has a same-name file, the target version is kept. Prevents newly produced data from being overwritten by old copies when restoring to the old directory                                     |
| **New files copy normally**                             | Files present in the source but not the target are copied over                                                                                                                                                                               |
| **conversation workspace not yet migrated**             | Currently `copyDataDirectory()` copies only `.pixcode/v2`; non-overwriting copy of `.pixcode/workspace` belongs to the target semantics and will be included in data directory migration after CDD02/follow-up implementation                |

### Scenario Examples

**Forward migration** (`/Users/a` -> `/Users/a/test`):

- All files under `/Users/a/.pixcode/v2/` (except setting.json) copy to `/Users/a/test/.pixcode/v2/`
- The target directory is auto-created if it does not exist

**Restore** (`/Users/a/test` -> `/Users/a`):

- Files under `/Users/a/test/.pixcode/v2/` copy to `/Users/a/.pixcode/v2/`
- But files newly produced in `/Users/a/.pixcode/v2/` during this period are not overwritten
- `setting.json` is always unaffected

## Windows Install Directory Protection

On Windows, setting the data root to the PixCode install directory or its subdirectories is prohibited. The reason is that the install directory is managed by the installer and auto-update flow; putting `<dataBaseDir>/.pixcode/v2/` there could let later updates overwrite or clean user data.

Blocking rules:

| Source                                | Example                                                                                      |
| ------------------------------------- | -------------------------------------------------------------------------------------------- |
| Current desktop app install directory | Parent of `process.resourcesPath`, e.g. `C:\Users\{UserName}\AppData\Local\Programs\PixCode` |
| Program Files install directory       | `%ProgramFiles%\PixCode`, `%ProgramFiles(x86)%\PixCode`, `%ProgramW6432%\PixCode`            |
| User LocalAppData install directory   | `%LOCALAPPDATA%\Programs\PixCode`                                                            |

`packages/desktop/src/main/desktopRuntimeEnv.ts` passes the current install directory to the host process via `PIXCODE_WINDOWS_APP_INSTALL_DIR` in Windows packaged mode. `packages/services/src/paths.ts` performs case-insensitive "equal or under" judgment at the service layer per Windows path rules, and `packages/services/src/setting/settingService.ts` executes that validation before copying data. The UI only shows error prompts and is not the sole safety boundary.

### Installer Blocking Protection

The Windows installer package does not prohibit users from choosing arbitrary install directories. To cover users of historical versions who already put data into the install directory, the NSIS assisted installer checks, after the user selects the install directory and before actually writing files, whether the final install directory and its subdirectories contain `.pixcode`:

1. Compute the final install directory per the electron-builder assisted installer's directory completion rules
2. If the user selected a parent directory, electron-builder installs to `$INSTDIR\PixCode`, so check `$INSTDIR\PixCode` and its subdirectories
3. On a hit, show a blocking page prompting that the install directory or its subdirectories contain `.pixcode` data and that continuing installation or updating would let the installer clean historical sessions and configuration
4. The blocking page disables "Next" and widens the "Back" button, changing its text to "Reselect directory"
5. After the user clicks "Reselect directory", return to the directory selection page; another install directory must be selected to continue installation
6. The user may still cancel the installer to exit; no "ignore and continue" entry is provided
7. Silent installation hitting `.pixcode` exits with failure directly, preventing automated installs from bypassing data protection

This blocking protection targets only the installer package flow and does not replace the settings page data migration validation.

## UI Interaction Flow

1. The read-only path box shows the currently effective path by default (the configured path or homedir)
2. Click "Select folder" and choose the new root directory through the system directory dialog
3. After confirming, click "Save"
4. The button shows a loading animation, the select button is disabled, and it prompts "Copying data, do not close the app..."
5. Copy complete -> prompts "Data saved, takes effect after restarting the app."
6. Copy failed -> prompts "Data copy failed, path unchanged." (red); can reselect and retry
7. On Windows, if the PixCode install directory or its subdirectory is selected -> prompts "Cannot select the PixCode install directory as the data storage path"; the path is not written to configuration
8. The new path takes effect after the user restarts the app

## Confirmed Migration Boundaries

The user confirmed the following target semantics on 2026-08-10:

1. App `.pixcode/v2` and non-project conversation `.pixcode/workspace` migrate together.
2. Migration may be initiated only when the current conversation is idle.
3. After successful saving, enter a restart-required state; the target product state should prevent continued writes to the old App data directory.
4. When the target directory already has PixCode data, reject migration; no per-file or SQLite merging.
5. After a complete cold restart, pre-migration task history remains visible and conversations can continue in the same task.
6. `dataBaseDir` changes only the App data directory; CLI user resources still use `<HOME>/.pixcode/cli`, and in-project `.pixcode/*` also keeps its original path.

The first automation case `CDD01` does not yet modify the above product behavior; it only verifies the currently safely executable representative path: Desktop local `desktop-continuous`, task idle, target directory empty, no business operations after saving and immediate complete restart of Electron, Host, and Agent.

```text
old App root + idle task
          |
          | choose empty target + save
          v
restart-required UI
          |
          | no more writes in the old process
          | immediate full cold restart
          v
new App root
          +--> old task history is visible
          +--> same task accepts a follow-up
          +--> App task-index writes stay under the new root
          +--> CLI stays under <HOME>/.pixcode/cli
```

`CDD01`'s idle and immediate-restart conditions are test preconditions/timing constraints and do not mean the current product already mechanically prevents busy migration or continued writes after saving; non-empty target rejection is also not proven by that case. Currently `copyDataDirectory()` copies only `.pixcode/v2` and has not yet implemented the `.pixcode/workspace` migration this spec requires, so workspace assertions are recorded separately as bug candidates; `CDD01` passing must not be interpreted as fully satisfying item 1.

## Related Code

| File                                              | Responsibility                                                                                                       |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `packages/services/src/paths.ts`                  | `setDataBaseDir` / `getDataBaseDir` / `getAppConfigDir` / `copyDataDirectory` / Windows install directory validation |
| `packages/services/src/setting/settingService.ts` | `updateDataBaseDir()` — validation + copy + persistence                                                              |
| `packages/services/src/setting/setting.ts`        | `ISettingService` interface definition                                                                               |
| `packages/shared/src/protocol.ts`                 | `AppSettings.dataBaseDir` type                                                                                       |
| `packages/shared/src/validation.ts`               | zod schema                                                                                                           |
| `packages/desktop/build/installer.nsh`            | Windows installer blocks installation when the install directory already contains `.pixcode`, before writing files   |
| `packages/desktop/src/main/index.ts`              | Main process bootstrap read                                                                                          |
| `packages/desktop/src/main/desktopRuntimeEnv.ts`  | `buildHostProcessEnv` passes environment variables                                                                   |
| `packages/ui/src/settingsPageHelpers.tsx`         | UI input box + save state management                                                                                 |
| `packages/ui/src/SettingsPage.tsx`                | Page-level state + service calls                                                                                     |
