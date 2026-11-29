# Set working area memory by device

## Behaviour

- The desktop Setup Memory reuses devices that group the Spope menu, icon, selected state and keyboard from other settings.
- Memory switches are device-level settings that list only the "user" of each device and do not list items. Default selection of the device where the current item is located; This machine is always optional and only connected devices are listed at the remote end. The project is not required to be opened on this device.
- Select the machine to read and write the base Local Host `settingService`; Select a remote reading and writing option source-settings Attachment. `settingService`. No new Server RPC, do not sync two-end switches.
- Switches on the previous device are not shown when loading. Disables switches during saving to update the results confirmed by the service; Could not close temporary folder:%s The late outcome of each request to bind the services at the time of launch should not cover the new equipment.
- Keeps the target name and displays a common offline hint when the selected remote end is disconnected, and hides the switch; Don't get back on the plane. Users can select their own machines manually and re-select them after reconnecting at a remote end.
- Onboard revision; Remotely does not modify the in-house guide record.
- `memoryEnabled` default to false. Creates a new root session and a real cold resume to read the latest values, with Runtume, Fork and sub-intelligence maintaining the original inheritance rule.
- Memory file viewing is still limited to the desktop; Select to show only the instructions that are not currently available for remote switches and remote details, and not to read the host catalog as a remote. Synchronization of documents is not in the scope of this session.
- Web / Cell phones follow the current Host switch and local desktop viewer hint and do not apply for new source-settings attachment.

```text
Shared Scope owner → selected device → local base / remote source-settings
                                  │
                                  ├─ setting.get → switch
                                  └─ setting.update → the device setting.json
                                                       └─ Create a new Runtime to read
Device offline → shared blocked notice (no reading or writing)
```

## Receiving and Inspection

`MEM-DEVICE-01`: Real SSH Docker target; The menu is consistent with other settings pages and only devices user options are available; (a) Remote defaults, detonation and insulation of the unit value; Toggle and re-read the page correctly; This memory file is still available and is not commingled at the remote end.

`MEM-DEVICE-02`: Disconnect on remote selection, hide the switch, keep the remote target, and allow cutting to this machine; Read back a remote saved value after restoring the connection.

`MEM-DEVICE-03`: The previous equipment value shall not be displayed during the in-house/remote switch; (a) The original value remains unchanged at the time of the failure to save it and retry is allowed; The desktop window is narrow, the menu below the shallow theme and the switch can be reached.

Example in `packages/desktop/test/e2e/conversation-session/remote/configuration/conversation-session-remote-memory-settings.test.ts`Pass. `node harness/remote/run-local-docker.mjs <spec>` Run, return SSH P0, with an R3 set-up Scop and with the machine Memory, for example. Corrected; I'll see the evidence for formal review.[To the record.](../testing/conversation-session-e2e-coverage-matrix.md#2026-11-10-candidate acceptance).

Phone browser acceptance: `pnpm exec tsx packages/desktop/test/e2e/settings/agent/manual-review/pending/memory-settings-mobile.mjs`. Real Memory Component via WebSocket RPC Writing two sets of quarantined SettingService; Overwrite 390 / 768 width and PixCode Light / Dark, assert that the current Host writes, the other end remains unchanged, does not show the desktop device menu, does not read the catalog. This does not pretend to be a physical mobile phone or a real play pair verification.

## Historical validation records (2026-11-04)

- Path A: Inner macOS arm64, Docker SSH Containers `uname -m = aarch64`.
- Baseline UI()`cbde5bb2ed710532f37dd9cce275539bb1a343ea`):`local-docker-20261104095919-36f094` The first one is missing. `settings-memory-device-trigger` Failed to check out the problem.
- First round achieved: `local-docker-20261104100532-71e0fd`. MEM-DEVICE-01/02 Back through the meeting with this machine Memory. The rest of the operations are open using the case exposure test menu, the old memory page is not scope waiting conditions, P0 to show the problems of identifying items; Follow-up with the existing Pointerdown menu to update Scope expects that P0 will change to stable workspace identity.
- Rerun: `local-docker-20261104101204-57bef5` 3 specs, 5 examples adopted; Organisation MEM-DEVICE-01/02/03, SSH P0 and R3 Spope. The order reads as follows:

```sh
PIXCODE_E2E_MANUAL_REVIEW=1 node harness/remote/run-local-docker.mjs \
  packages/desktop/test/e2e/conversation-session/remote/configuration/conversation-session-remote-memory-settings.test.ts \
  packages/desktop/test/e2e/conversation-session/remote/connection/conversation-session-ssh-remote-p0.test.ts \
  packages/desktop/test/e2e/conversation-session/remote/configuration/conversation-session-r3-settings-scopes.test.ts
```

Menu for visual review: `local-docker-20261104101729-fe23eb`, add 3 new cases to pass all again. (a) The clear assertion that the menu was in an active state prior to the cut-off has been reviewed in English, the narrow window and the underlying themes; The screenshot is on that run `memory-devices/`.

\_Other Organiser `packages/desktop/.e2e-artifacts/<runId>/summary.json`. Cellular Browser's Screenshot `packages/desktop/.e2e-artifacts/memory-settings-mobile/`.

Type check, E2E Type check, Lint, structural check, kit check, coverage inspection and remote target list check passed; Lint's stock alert is not in this range, and this memory component does not have Hooks alarm. Remote target list engineering test 8/8 passed; Both sides of the cellular browser are isolated through the scene.

Accompany Docker does not cover real cross-line networks, Windows developers, VPN Or live account number. The historical batch has not yet been corrected; The current official status is based on this page, "Receiving and Inspection" and the Overriding Matrix.
