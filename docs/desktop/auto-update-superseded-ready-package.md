# Auto-Update Downloaded Package Superseded by a Newer Version

## Background

The desktop uses the `electron-updater` generic feed. The running client version may lag behind an already-downloaded but not-yet-installed version; for example, the current process is `3.1.2`, `3.1.3` has been downloaded, and the user has not yet clicked restart to install.

The old state machine fixed the menu at "Restart to update" after `update-downloaded`, and background polling could start only from `idle`. So when the stable feed later advanced to `3.1.4`, the same running process never checked again and never replaced the installable package with `3.1.4`. The same class of gap existed when an update was only discovered, not yet downloaded: after the state stopped at `update-available`, neither polling nor the menu's "Check for updates" requested the manifest again, so the user could only first install the version initially seen.

## Target Semantics

- The server's latest version is the target; the local package is a separate fact. When `update-available`, `download-progress`, or `update-downloaded` is already displayed, background rechecks must not switch the UI to `checking`.
- Check once immediately at startup. With no visible update, recheck every 15 minutes; while the update entry remains, recheck every 2 minutes. When a download completes or is cancelled, if no check is in flight, check once more immediately. Download failure, whether from the download Promise or an error event, triggers one more check; if the failure occurs before the current check closes out, check after close-out. Forced-update failure does not recheck. Completion or cancellation with a check already in flight does not queue another; short polling takes over.
- The menu's "Check for updates" re-requests the manifest in `update-available` rather than replaying the old in-memory version. During download it only indicates downloading; when downloaded and still equal to the target, installation continues.
- When a recheck result is higher, it replaces the target's version, channel, and release notes. If automatic download is on and no download is in flight, download this new version; otherwise stay in the discovered state awaiting user confirmation.
- A recheck result equal to the current target does not download again. When lower than the current target or that version is skipped, stay ready if a ready package exists, otherwise return to idle.
- When the downloaded package version equals the current target, the user's click on "Restart to update" continues installing that package. When the target is already higher and the new package is not yet ready, "Restart to update" does not install the old package; ordinary quit never triggers installation in any version state.
- If a replacement download fails and the old ready package still exists, the menu restores to the old ready state so the user does not lose the originally installable update entry.

## Implementation Constraints

- Downloads are explicitly triggered by the main process: `electron-updater`'s `autoDownload` is off, and the `update-available` event decides whether to call `downloadUpdate()` based on the ready version. A higher target can be remembered during download, but no second download starts concurrently.
- Version comparison uses semver coercion, compatible with version strings like `v3.1.4`; when unparseable, a download is considered needed only when the strings differ.
- Automatic polling starts from `idle`, `update-available`, and `update-downloaded`. `checking` and genuine `download-progress` are still skipped to avoid concurrent downloads. Ordinary quit on all platforms never triggers installation; only the user's explicit choice of "Restart to update" enters the install flow, and the ready package must equal the current target.
- The sole installation state is held by main's `quitAndInstallState`, proceeding `idle → preparing → installing`, entering the terminal `recovering` state on failure with a controlled restart. On install confirmation the ready package locks immediately, and background manifest requests do not participate in install admission; late check results and check failures cannot modify the locked package or be misjudged as native install errors.
- Download events are first recorded on the corresponding CancellationToken, and ready is published only after the download Promise closes out successfully. Installation does not wait for network work: a suspended download is not yet ready, and an existing ready does not depend on background checks finishing; cancelled/failed downloads cannot publish a stale ready.
- After `preparing` starts, no new checks, downloads, or update results are accepted. Host/Agent cleanup cannot be revoked; preparation failure, staging errors during preparation, and native install failure after handoff all restart in a controlled way and cannot return to the old window whose services are destroyed. Recovery executes only once, and repeated errors do not restart again.
- `quitAndInstall()` returning does not mean installation has ended; after successful handoff `installing` is retained, native `before-quit` passes, and repeated install commands do not re-enter. Real install errors and check-sourced errors are handled separately, without guessing the source from the current menu.
- This fix changes only the desktop main update lifecycle; it does not modify the Host/Agent exit barrier, phone shared-host attachment, or desktop continuous / web remote replayable message boundaries.

```text
Download Promise closes successfully -> ready -> explicit install confirmation/package lock -> preparing -> installing -> exit
                                  Background checks do not participate in waiting   |          |
                                                      `-failure-----`-> recovering -> restart recovery
```

## Regression Verification

- Expected behavior: ordinary quit in the ready state on macOS/Linux/Windows performs no install preparation, calls no installer, and schedules no relaunch. After an install failure, even if the new process rediscovers the same pending package, ordinary quit should end normally; this recovery path must be separately accepted through the real startup recovery entry and cannot be substituted by the ready-state injection scenario below.
- The deb regression reuses the locked dependency's `DebUpdater`, verifying install success, privilege-escalation failure, and recovery through an isolated command-execution boundary; no real package manager runs on the dev machine. A real Ubuntu deb's privilege UI, file replacement, and version upgrade need independent real-device acceptance.
- Current Electron smoke covers suspended checks not blocking ready installation, new-version events and duplicate IPC during preparation, and native error recovery. Installation and Host/Agent cleanup each hand off only once; retired historical App unit tests are not current coverage.
- Electron process-level smoke uses the real `MacUpdater.quitAndInstall()`, renderer IPC, and `app.before-quit`, controlling the native staging callback to arrive after the install call returns; it asserts installation starts only once and the process exits normally. The native updater uses a fixture, replacing no user application and executing no real ShipIt installation.
- Signed release packages' ShipIt file replacement and automatic restart still need pre-release verification and are not substituted by smoke.

### Exit-Intent Regression Entry

`node packages/desktop/scripts/auto-update-install-reentry-smoke.mjs` runs real Electron, the production updater module, and the locked electron-updater in isolated userData:

- Default / `--pending-check` / `--preparing-download-failure`: Mac async install handoff, suspended checks, and duplicate commands during preparation.
- `--native-install-error`: Mac staging failure recovers and restarts only once.
- `--ordinary-quit`: a Mac downloaded package does not intercept ordinary quit.
- `--linux-deb`: the real DebUpdater still calls pkexec when non-root with `isAdminRightsRequired=false`; only the command-execution boundary is replaced.
- `--linux-deb --native-install-error`: simulated privilege-escalation failure recovers and restarts only once after service cleanup.
- `--linux-deb --ordinary-quit`: after updater initialization, injects the ready state through the `update-downloaded` event, then verifies ordinary quit neither installs nor relaunches. The fixture prepares no persistent pending data and does not pass through `hydratePendingPostUpdateReleaseNotes()`, so it does not cover the path where a new process recovers state from a pending package.

Running the Linux updater branch locally with macOS Electron does not represent verification of real Linux authorization dialogs, package managers, or installed-version changes.
