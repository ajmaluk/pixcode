# Windows Installer Diagnostics Specification

## Goal

For managed updates generated after this version, users can see locatable stages and processes in the installer details and file logs, and silent updates still record the same set of stage events. The installer uses `.pixcode-install-manifest` to judge the previous version's uninstaller capability rather than relying on numeric version numbers: when the manifest is missing, it handles the old uninstaller's full-deletion risk; when the manifest exists, it handles the new uninstaller's selective cleanup.

## Stage Events

After the installer starts, it records in order:

1. `installer-process-started`: records the installer process PID and role (`outer` or `elevated-inner`).
2. `installer-initialized`: records the install mode (`interactive` or `silent`).
3. `install-started`: enters the electron-builder install section.
4. `cleanup-started` / `cleanup-completed`: calls the previous version's uninstaller and handles its return result.
5. `extract-started` / `extract-completed`: starts/completes app file extraction; NSIS `File` entries between them display item by item in the details area.
6. `shortcuts-started` / `shortcuts-completed`: handles Start Menu and desktop shortcuts.
7. `install-finalization-started`: enters project custom finalization (shortcut stale-target repair, startup target setup).
8. `install-completed`: the install section returns successfully.

```text
NSIS .onInit
   │
   ├─ Initialize log path and write installer-process-started(pid)
   └─ Determine silent/interactive mode and write installer-initialized
          │
          └─ install-started
                  ├─ cleanup-started → cleanup-completed
                  ├─ extract-started → File entries → extract-completed
                  ├─ shortcuts-started → shortcuts-completed
                  └─ customInstall: install-finalization-started → install-completed
```

The interactive installer always shows the NSIS Details area and, at install-section start, changes electron-builder's default `SetDetailsPrint none` to `listonly`. Therefore each NSIS `File` entry during extraction continuously appears in the details area; stage events are written to both the details area and the log file. Process-start and initialization events occur in `.onInit`; when the details control is not yet created, backfilling to the page is not promised, and the file log is authoritative.

The old uninstaller runs as an independent process via electron-builder; the outer details area first shows cleanup start/completion, and after the process returns, replays the per-entry records from this uninstaller log; the original log remains at `%TEMP%\\PixCode-uninstaller.log` for verifying which files deletion was actually attempted on. Historical-version uninstallers may still show only native retry text.

## Log Paths and Safety Boundaries

- Default log: `%TEMP%\PixCode-installer.log`.
- The outer installer can specify a path with `/LOG=<path>` so support staff can collect logs.
- The UAC-elevated inner instance does not accept an inherited `/LOG` path and directly tries to write `%WINDIR%\Logs\PixCode-installer.log`, preventing a low-privilege caller from controlling a high-privilege file path. Copying the outer `%TEMP%` log to Windir is not currently promised.
- Every log line contains `pid=<decimal PID>`; log write failure affects only diagnostics and must not block the install flow.
- The production installer's inner-instance criterion must connect to the `UAC_IsInnerInstance` used by electron-builder; it must not default to constant false, with inner simulation forced only in smoke fixtures. Test replacements are allowed only when explicitly defined by isolated fixtures; production default behavior must use the real UAC state.

## Uninstaller Capability Judgment

- Before calling the old uninstaller, the installer checks the old `$INSTDIR\\.pixcode-install-manifest`.
- Manifest exists: the previous uninstaller supports ownership cleanup; skip the `.pixcode` directory protection scan.
- Manifest missing: the previous version may be an old full-deletion uninstaller; first scan the install directory and subdirectories; if `.pixcode` is found, block continued installation.
- A missing manifest does not equal any precise numeric version; it may be a historical version, a manually deleted manifest, or a damaged install; the conservative path applies uniformly.

## Compatibility Boundaries

- Only when the previous version already carries `.pixcode-install-manifest` do ownership cleanup and `cleanup-failed` classification belong to this specification's strong guarantees; the missing-manifest path uses old-uninstaller compatibility and `.pixcode` protection.
- When upgrading from a historical version without a manifest, electron-builder's native uninstaller retries and native error text are allowed; this round does not take over its backup, recovery, or full-tree cleanup.
- If an interactive managed update exhausts old-uninstaller retries, show this project's cleanup-failure and exit-code prompt; after user cancellation, restore deleted files. Real app-process checks retain the original prompts, and silent updates rely on exit codes and logs.
- The cleanup-failure prompt uses `/SD IDOK`: interactive mode shows an error box, silent mode automatically takes the default confirmation and returns exit code `2` without waiting for user action.

## Currently Uncovered Diagnostics

- Directory protection scan reparse point/junction rejection, access budgets, cycle detection, and `.pixcode-dev` recognition.
- Win32 error codes for each Copy/Extract in the electron-builder extraction stage (stages and file entries are covered).

## Silent Installation

Silent mode has no visible page, but must still record `installer-initialized mode=silent` in `.onInit` and record start and completion events in the install section. Later error classification can correlate the installer process and stage accordingly.

## Acceptance

- Compile order: when `installer.nsh` loads, it declares only the log-initialization macro depending on extension plugins; after electron-builder registers the plugin directory, `customHeader` expands the function, and `.onInit`'s `preInit` still calls the same function. Do not depend on the completion order of `!addplugindir` and custom includes during asynchronous header generation.
- Compile regression must register the NSIS extension plugin directory after the custom include, use the real `UAC_IsInnerInstance`, and cover both installer and uninstaller; ordinary smoke no longer replaces the outer judgment with constant false, and only the elevated-inner isolated scenario retains explicit simulation.
- The Windows NSIS smoke fixture can compile and run interactive/silent installs.
- Logs contain the above stages with positive-integer PIDs; `/LOG` overrides the default path.
- Elevated-inner tests prove caller-provided log paths are not modified.

## Cleanup Recovery Diagnostics

Before executing a manifest-carrying old uninstaller, the new installer records `cleanup-backup-completed`, including the backup path and `failed`. When old-uninstaller retries are exhausted, it records `cleanup-retries-exhausted exit-code=...` and no longer shows "app cannot close" on this path. Real app-process checks still use the original prompts.

After cleanup failure, it records `cleanup-restore-completed`; copy failures also record the relative path and `win32-error`. Recovery failure must retain the backup and show its path to the user. This guarantee covers only the old-uninstaller cleanup stage; it does not mean extraction failure or power loss can roll back, nor does it prove all "app cannot close" feedback comes from cleanup retries.
