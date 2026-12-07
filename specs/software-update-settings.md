# Software update settings section

Status: implemented with this change.

## Product rule

Production desktop builds expose a **Settings → Software update** section. It shows the running
version, the latest version known from the updater, the last manual check time, and the current
update state. Preview builds and Web/mobile clients do not expose it; they keep the existing menu
behavior.

The section never invents a latest version. Until a check returns, the latest field shows an
em dash and the status says the user has not checked yet. A check that reports up to date displays
the running version as the latest. An available update displays the feed version and links to the
existing update dialog for release notes and skip/install choices.

The underlying updater remains the sole owner of `UpdateStatePayload`. The section only reads
`getUpdateState()` / `onUpdateStateChanged()` and triggers the existing
`DesktopCommandIds.CheckForUpdates`, `downloadUpdate`, `cancelUpdateDownload`, and
`quitAndInstallUpdate` paths. It does not duplicate download queues, version caches, or install
scheduling.

## States

| State             | Latest field        | Primary action    | Status copy                             |
| ----------------- | ------------------- | ----------------- | --------------------------------------- |
| not checked       | —                   | Check for updates | Check to see the latest release         |
| checking          | previous value or — | disabled checking | Checking for updates…                   |
| up to date        | running version     | Check again       | PixCode is up to date                   |
| update available  | feed version        | Download update   | Version `{version}` is available        |
| downloading       | feed version        | Cancel download   | Downloading update… with progress       |
| ready to install  | ready version       | Restart to update | Downloaded and ready to restart         |
| development build | —                   | Check for updates | Updates are unavailable in development  |
| error             | previous value or — | Try again         | Update check failed with the error text |

Download progress uses the existing `UpdateStatePayload.download-progress` progress value. Restart
goes through `UpdateStatusDialogController`, so the running-task confirmation and installer
handoff stay unchanged.

The section retains the last version observed from updater payloads while a new check is running
or after a check error; it never derives a version on its own. An idle updater snapshot clears the
previous manual check result, so skipping a version stops the section from continuing to advertise
it as available.

## State owner and event order

```text
Settings section mount
  -> getUpdateState() snapshot (UI cache, not a second updater owner)
  -> onUpdateStateChanged / onUpdateCheckResult subscriptions
  -> Check for updates -> DesktopCommandIds.CheckForUpdates
  -> UpdateCheckResultPayload -> latest/status/last-checked UI
  -> Download update -> platform.downloadUpdate()
  -> UpdateStatePayload download-progress -> progress UI
  -> update-downloaded -> Restart to update -> existing UpdateStatusDialogController
```

Only one in-flight check is shown; the main updater already deduplicates concurrent checks. The
section does not start timers or background polling; opening it does not trigger an automatic
network check, so the latest field stays unknown until the user checks or the startup updater has
already broadcast a state. The existing auto-updater cadence remains unchanged.

## Acceptance

1. Production desktop Settings contains Software update; Preview and Web do not.
2. Opening the section shows the running version and does not claim a latest version before a
   check completes.
3. Check for updates updates latest/status and the last-checked time, including an up-to-date or
   error result.
4. An available update shows its version and a Download update action; progress and cancel states
   follow the existing updater payloads.
5. A downloaded update offers Restart to update through the existing dialog/confirmation path.
6. Existing Help-menu Check for updates and the top update button continue to use the same updater
   state.
