# Windows Installer Overhaul Spec

## Goals

This spec constrains four user problems in Windows NSIS overwrite installations:

1. Managed updates must not delete unrelated files in the installation directory because of NSIS's default whole-tree cleanup; historical upgrades without manifests are outside this round's guarantee scope.
2. For update paths generated after this version carrying ownership manifests, insufficient disk, insufficient permissions, and file-cleanup failures must display real stages and reasons, never uniformly disguised as "PixCode is running". Historical-version uninstallers are outside this round's compatibility commitments.
3. The installer needs verifiable stage steps and retains offline logs.
4. After updates, Start Menu shortcuts, desktop shortcuts, and the Windows AUMID must stay consistent; shortcuts users actively deleted must not be secretly rebuilt.

## Scope and Invariants

- Continue using `electron-updater` for download/verification, with Windows targets continuing on NSIS; this round does not migrate to Squirrel or MSIX.
- The installation directory is the application files' execution directory, not a data directory; only when the previous version is detected to lack an ownership manifest and may still be fully deleted by the old uninstaller does `.pixcode` data hitting the installation directory or its subdirectories block overwrite installation. Manifest-supporting new uninstallers delete only declared files and no longer block because of `.pixcode`.
- Only files the current version explicitly declares as app-owned may be deleted; unknown files are retained by default, with new-version app files winning conflicts.
- Manifest cleanup must reject absolute paths, `..` escapes, and the uninstaller's own entries; interactive directory-protection scans' reparse point/junction hardening and access budgets are follow-up convergence items.
- The installer leaves logs on a best-effort basis for implemented stages; log-write failures must not block installation, and logs must not record complete raw command lines, user data content, or credentials.
- Shortcuts are repaired in place only when "existing but with invalid/inconsistent targets"; nonexistent shortcuts continue respecting user deletion behavior.
- The packaged main-process AUMID must equal the electron-builder `appId`; development builds retain an independent AUMID.
- macOS/Linux do not enter Windows install-handoff branches; desktop continuous and phone web-remote replayable state paths do not spread into each other.

## Version Boundaries and Forward Convergence

- `.pixcode-install-manifest` is the capability marker between old and new uninstallers, requiring no numeric version comparison. Before invoking the old uninstaller during updates, the installer checks whether the old installation directory contains that file: presence means manifest cleanup without triggering `.pixcode` protection scans; absence means legacy full-cleanup risk handling with `.pixcode` protection scans first.
- On first upgrades from historical versions without manifests, continuing to use electron-builder's old uninstaller flow is a known limitation: the old uninstaller may fully clean the installation directory, use native retry copy, or fail to return classifiable error reasons. This round adds no backup, recovery, rollback, or custom uninstaller compatibility layer for that path.
- Users whose historical-version upgrades fail can complete upgrades by uninstalling/reinstalling or manually migrating files; this does not change reliability goals for updates between new versions.
- Each subsequent version converges only failures still observable in the current version, without targeting one-time compatibility with all historical installation states. New guarantees must be covered by real installer/uninstaller smoke before being written into this spec.

## Installation State and Timing

```text
update-downloaded
      |
      v
prepare app exit ----(failure/timeout)----> updater error (button retained for retry)
      |
      v
launch NSIS
  CHECK_APP_RUNNING
      |
      v
  check old installation directory manifest capability
      |
      +----(no manifest)----> `.pixcode` protection scan
      |                           |
      |                           +----(data)----> blocked
      |                           |
      |                           v
      |                      legacy best-effort (native retry/error copy allowed)
      |
      +----(has manifest)----> ownership cleanup (skip `.pixcode` scan)
                                  |
                                  +----(lock/ACL/space)----> restore deleted files + cleanup log
      |
      v
extract new files -> repair existing shortcuts -> write AUMID/notify Shell
      |
      v
installer-completed (logs queryable, completion page launches `$INSTDIR\\PixCode.exe` directly)
```

## File Ownership and Migration

### New Versions

The packaging stage generates an installer-readable ownership manifest recording app files relative to `$INSTDIR` (directories are not listed separately). The manifest lands with the installer for the next update's use; cleanup-failure recovery boundaries are in the "Windows Updates: Installation Directory File Preservation Specification", without promising complete filesystem transactions for extraction stages or power loss. `customRemoveFiles` handles only manifest-declared entries; unknown entries are not deleted.

### Upgrading from Old Versions (Follow-Up Incremental Design)

When old versions lack manifests, the target scheme moves entries unprovable as app-owned into an independent temporary backup before invoking the old uninstaller; after new-version installation completes, only entries absent from the new version are restored. Backup directories do not sit in `$PLUGINSDIR`, and rollback failures retain paths written to logs. This round has not taken over electron-builder's outer `uninstallOldVersion` call, so it cannot change the old uninstaller's whole-tree cleanup behavior during "first upgrades from manifest-less versions"; the current implementation takes effect for subsequent updates between new versions, detailed in the "Windows Updates: Installation Directory File Preservation Specification".

### Failure and Rollback

- Manifest cleanup Delete failures must record the cleanup stage, failure reason, and uninstaller PID, returning nonzero exit codes; unprocessed files remain untouched; the new installer best-effort backs up managed files before invoking the old uninstaller, restoring deleted files on old-uninstall failure only after complete backups succeed. Backup failures count as no backup, recording logs and continuing installation; partial backups must not serve recovery. Backup-directory deletion failures only record paths without dialog-blocking installation.
- During updates between managed versions, nonzero returns from old uninstallers on both SHELL_CONTEXT and HKCU paths display cleanup-failure information in the outer installer; electron-builder's five retries are retained, but retry exhaustion displays cleanup-failure retry/cancel prompts; with complete backups, cancellation restores deleted files, while discarded failed backups make cancellation exit installation only, with prompts explicitly stating automatic recovery is impossible and never promising nonexistent recovery, no longer displaying "the app cannot close".
- Manifest-less historical uninstallers are not required to return classifiable errors or execute backup/recovery/rollback.
- Fine-grained Win32 error paths for extraction, copying, and directory protection are follow-up convergence items; they must not currently be written as implemented strong guarantees.

## Diagnostics and Step Display

- This version's interactive installer always shows the Details area (overriding electron-builder's default `nevershow`) and changes the install section's `SetDetailsPrint none` to `listonly`. Installation details display in order: installation start, cleanup stage, extraction stage, per-item NSIS `File` entries, shortcut stage, and completion wrap-up; process startup and initialization events occur in `.onInit` and follow file logs.
- The previous version's uninstaller is an independent process; outer details first show cleanup start/completion, replaying this uninstaller's log after the process returns; the current version's uninstaller writes relative paths actually attempted for deletion in the manifest item by item to `%TEMP%\\PixCode-uninstaller.log`.
- Silent updates show no UI but write `%TEMP%\\PixCode-installer.log`; UAC-elevated inner processes directly attempt `%WINDIR%\\Logs\\PixCode-installer.log`. No "outer temporary logs copied to Windir by permission" implementation currently exists, and unwritable logs should not block installation.
- Log markers use numeric PIDs and stage enums without writing `$CMDLINE`. Installation stages are `install-started`, `cleanup-started/completed`, `extract-started/completed`, `shortcuts-started/completed`, `install-finalization-started`, and `install-completed`; managed cleanup file-deletion failures record relative paths and immediate Win32 error codes, no longer fixed as `permission-or-disk-space`. Old installation-process close-out records path matching, termination/wait/recheck stages, and PIDs; old uninstaller nonzero exits retain original exit codes. Fine-grained `reparse-point` and `extract` diagnostics are follow-up convergence items.
- Interactive managed updates retain at most 5 old-uninstaller retries; after retry exhaustion, this project's cleanup-failure and exit-code prompts are used, distinguishing by complete-backup existence: with backups, cancellation promises deleted-file restoration; without backups, cancellation explicitly exits installation only with automatic recovery impossible. Real app-process checks still use the original "the app cannot close" prompt; silent paths follow exit codes and logs.
- Cleanup-failure error dialogs carry `/SD IDOK`, displaying prompts in interactive mode and auto-confirming with exit code `2` in silent mode, never blocking unattended updates.

## Shortcuts and AUMID

- Start Menu/desktop `.lnk` files with correct targets are retained verbatim (including parameters).
- Existing `.lnk` files with wrong targets are repaired in place, then given stable AUMIDs with `SHChangeNotify(SHCNE_UPDATEITEM)` sent.
- User-deleted `.lnk` files are not rebuilt; the completion page directly launches the new installation directory's exe.
- `app.setAppUserModelId()` uses the production/Preview `appId` in packaged builds and `cn.aminer.pixcode` in development builds.

## Acceptance Cases

| Case                      | Scenario                                                                         | Must observe                                                                                                                          |
| ------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| WIN-INSTALL-OWNERSHIP-001 | `notes.txt`/custom directories exist before update                               | Files remain after update with app files replaced                                                                                     |
| WIN-INSTALL-OWNERSHIP-002 | Old version without manifest                                                     | Outside this round's guarantees; old uninstallers may keep native behavior, with migration support added later only on clear benefit  |
| WIN-INSTALL-DIAG-001      | Managed cleanup hits lock/permission/disk errors                                 | Cleanup logs carry stages, classifications, and numeric PIDs; the outer layer returns nonzero and displays cleanup failure            |
| WIN-INSTALL-RECOVERY-001  | The old uninstaller deletes the main program first, then fails on file occupancy | Main-program original bytes restored, locked and unrelated files retained, nonzero exit code                                          |
| WIN-INSTALL-RECOVERY-002  | Backup source files are exclusively opened, with handles released after backup   | Backup failure recorded, partial backups discarded, new payload still written after old-uninstall success with zero exit code         |
| WIN-INSTALL-RECOVERY-003  | A same-name directory appears where the deleted main program was                 | Recovery success cannot be claimed; backups are retained with paths reported                                                          |
| WIN-INSTALL-RECOVERY-004  | After complete backup the old uninstall succeeds, but backup deletion fails      | Logs retain backup paths without dialogs; new payload still written with zero exit code                                               |
| WIN-INSTALL-RECOVERY-005  | After backup failure the old uninstall also fails                                | Partial backups are not used for recovery; old-uninstall failure exit codes are retained without claiming the old version is intact   |
| WIN-INSTALL-PROCESS-001   | PixCode.exe processes in the old installation directory are alive                | Handles verify paths, terminate, and confirm exit; same-name processes outside the old installation directory keep running            |
| WIN-INSTALL-PROCESS-002   | Old installation directory candidate processes cannot be queried or terminated   | Backup and uninstall never start; logs carry stages and PIDs with old-version files unmodified                                        |
| WIN-INSTALL-DIAG-003      | Old version without manifest or extraction-stage failure                         | Outside this round's fine-grained diagnostic guarantees; native installer results are retained, converging gradually on real problems |
| WIN-INSTALL-DIAG-002      | Silent `/S` updates                                                              | No UI but stage logs exist, with numeric log PIDs and no raw command lines                                                            |
| WIN-INSTALL-SHORTCUT-001  | Correct/invalid/deleted shortcuts                                                | Correct items retain parameters, invalid items repair, deleted items are not rebuilt                                                  |
| WIN-INSTALL-AUMID-001     | Production and Preview packaged runs                                             | Main-process AUMIDs equal NSIS `appId` values and can be correctly indexed/pinned by the Shell                                        |

## This Round's Implementation Boundaries

This round guarantees ownership cleanup, installation-detail stages and extraction file lists, per-file cleanup records in uninstaller logs, and shortcut/AUMID consistency, covered by real NSIS smoke. Complete installation transactions, reparse-safe directory scans, extraction Win32 error codes, Windir log copying, and cross-version manifest migration are all follow-up convergence items; these unimplemented capabilities must not be written as current-version guarantees.
