# Computer Use unsupported-environment settings and plugin list notices

## Background

Computer Use depends on the desktop app's local Helper to access the current machine's screen and input devices. SSH, WSL, Docker, remote Server, and Linux desktop currently have no available CUA Helper. Previously the settings page hid the whole block with `return null`, which left remote settings pages blank; the plugin page only read the target environment's runtime plugin catalog, so when the remote catalog had no CUA, users also saw no capability entry point.

## Goals

- When settings are opened in a remote workspace or on Linux desktop, show the Computer Use settings entry with a clear "current environment not supported" explanation instead of a blank page.
- When the plugin list is opened in the same target environments, show a read-only CUA placeholder item with the reason it is unavailable.
- Do not send CUA enable, disable, install, uninstall, or update requests to SSH, WSL, Docker, Server, or Linux targets.
- Keep existing macOS/Windows local switches, the macOS permission flow, and mobile Web remote control behavior unchanged.

## Capability boundaries

```text
Target environment               Computer Use
Local macOS                      Supported: switch + macOS permissions
Local Windows                    Supported: switch
Local Linux                      Not supported: notice, no operation controls
Remote SSH / WSL / Docker / Server Not supported: notice, no operation controls
Mobile Web remote control        Follows Web capability rollout, does not start local CUA Helper
```

## UI behavior

1. The settings page still uses the rollout switch to decide whether the Computer Use navigation item is shown. When the rollout is on, Linux desktop also shows the entry.
2. The unsupported-environment settings page shows an information card explaining that Computer Use does not yet support current environments such as SSH and Linux; the plugin master switch, input-box entry switch, and permission operations are hidden.
3. The plugin list adds a read-only "Computer control" row in the user scope, showing a "Not available in current environment" badge and the reason; the row does not count toward installed/built-in totals, does not open details, and shows no enable/disable, update, or uninstall operations.
4. Plugin search matches the notice row by "Computer Control", "Computer Use", "pixcode-cua", and "cua".

## Data and implementation constraints

- Use a unified UI capability function to distinguish local macOS, Windows, Linux, and remote targets; remote identity continues to be determined through `workspaceIdentity` / `remoteTarget`.
- The CUA placeholder item is a UI projection; it does not fabricate remote plugin runtime data and does not modify the plugin protocol or remote Host capabilities.
- This change only adjusts settings and plugin-list display; it does not change the desktop `continuous` or mobile `replayable` live paths.

## Acceptance

- Settings pages on remote SSH, WSL, Docker, Server, and local Linux are not blank and show the unsupported explanation.
- In the above environments, the plugin list can search and show the read-only "Computer control" row, and clicking/toggling it does not trigger plugin-management writes.
- Existing macOS/Windows local unit tests keep passing; add capability-matrix, Linux-entry, and unsupported-notice tests.
