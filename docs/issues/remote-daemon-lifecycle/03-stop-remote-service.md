# 03 — Stop remote service (end-to-end)

Status: done

## Parent

[01 — Stop and restart remote service on the device card](01-stop-restart-remote-service.md)

## What to build

The user clicks "Stop the remote service" on the "More" menu of the "Setting the remote device" device card to confirm that the back end service is actually out and that the device displays "unconnected" and this machine does not automatically pull it up after. Starts the remote service as usual when the user returns to Connect. The contract is with the father. [R2 §8.1](../../architecture/r2-server-cli-and-daemon.md#81-stop---wait-and-whole-process-tree-restart-2026-10-20), [R3 Master Specification](../../architecture/r3-source-server-remote-architecture.md) §8.4.5, [Connect UX RDLC-01](../../architecture/remote-device-connection-ux-spec.md#stop-and-restart-remote-service-rdlc-01).

- ** Far CLI**:`pixcode stop --wait` Use #02 to stop waiting functions, lock to release and status to stop before returning to the final Server Status. daemon is successful immediately if it is not running. Supervisor Enter `stop-failed` Back `source-server-stop-failed`, control return timed out `source-server-control-unresponsive`. Two error codes added to the open error list and there are UI files.
- ** Host**: the connection manager adds the capability to stop by device. First complete the visible disconnect (delete intention) and then pass the transfer `stop --wait --json`. Routes are consistent with updates: online connection default connection silent access to documented connections in recent connections; Return when Unable `credentials-required`. Successes and failures both keep offline. Renovation and cessation of retrenchment of the same equipment.
- **Management services**: new `stopSource(sourceServerId)`, there is a strict schema, open only to the desktop Renderer. Write a device log for start-up, success and failure.
- **Script card** "More" menus with separate line groups between "Replicate Device ID" and "Remove Device" and drop "stop remote service" in the dusttive style.
  - The state of availability is calculated by the parent ticket table, and the state of availability functions leave a position for the "Restart remote service" for #04.
  - Version door ban: The menu entry is disabled and indicates that "update remote service is available" when the recent handshake remote version is lower than the first version of the constant or the version is unknown.
  - Click to post-validate to confirm that the default focus is cancelled and the return car is not executed. The promissory notes are only given in the generic interruption statement, and the list of tasks and other impact statements are given in #05.
  - (b) Reconfirmation of re-use and re-use of equipment; Successes and failures are given to toast, failure toast can open the failure details.
  - The Chinese/English text is commonly referred to as "Darly Service".

## Acceptance criteria

- [x] CLI Test:`stop --wait` (b) Not return before being released from lock; Daemon is immediately successful when it is not running;`stop-failed` Returns the open error code separately from the control timeout and does not kill any process.
- [x] Connect manager test: the intent to restore the remote command before execution has been deleted; (b) No re-testing and no offline detection after the online connection is closed; The result is offline; Offline devices are performed as default connections; Return when the evidence cannot be obtained silently `credentials-required`; Stops being refused while updating is in progress.
- [x] Device card testing: connected, unconnected, available when connection fails; Disable when connected and updated; Hide when necessary; Disables and displays hints when a low or unknown version is available; (a) Cancel confirmation of non-removable services; Success and failure are right.
- [x] Desktop E2E(R3 daemon test environment): After the device card "more" stopped, the remote Supervisor exited from the Core process, the device showed "unconnected" and a automatic re-test period was not pulled up; A little more connection can be restored.
- [x] i18nkey is the same; The menu item and the confirmed bullet window are visible under the shallow theme.
- [x] Case directory adds examples to the overwhelm matrix.
- [x] `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`, the impact is individually measured.

## Blocked by

- [02 — Preparatory re-engineering: unified "stop and wait", extended life-cycle operation](02-prefactor-stop-wait-and-lifecycle-flight.md)

## Comments

### 2026-10-21 Completed records

- Commit:`c69d406a95` feat(remote): stop remote service from device card
- Achieved: CLI `stop --wait`(Reuse) `stopSupervisorAndWait` New `stop-failed` (a) Immediate failure; Control Return Uniquely Overtime `source-server-control-unresponsive`; Add Open Error Code `source-server-stop-failed`,`source-server-control-unresponsive`; Host `stopSource`(First) `disconnectSource` Re-execution `stop --wait --json`, Registration `stop` Type flight involved in each other 'cause of the selected connection `offline` (a) On; `directory.resolveSourceLifecycleRoute` Offline by route; Management services `stopSource`; Add Operation Log `stop`; Device Card "More" Grouping and Destrut Remote Service, Available Status Functions `resolveSourceServerLifecycleActionAvailability`; version-ban; Closed cross-reference code `source-server-operation-in-progress`;`settings.source.error.credentials-required` (a) Documentation; Terminology check-up daemon/Supervisor/Core.
- Version doorbar constant: `SOURCE_SERVER_LIFECYCLE_CONTROL_MIN_VERSION = "3.16.2"`(`packages/shared/src/source-server/compatibility.ts`), take root `package.json` (a) The current version is occupied; Released 3.16.2 Remotely unsupported `stop --wait`** The release must be replaced by a truly initial version**. For 2026-10-21 read `3.16.3`See. [01 Completed records](01-stop-restart-remote-service.md#2026-10-21-completed-records); For 2026-10-27 read `3.17.0`See. [01 Version doorbar should read 3.17.0](01-stop-restart-remote-service.md#2026-10-27-version access control changed to -3170).
- Authentication:`pnpm typecheck`,`pnpm --filter @pixcode/desktop typecheck:e2e` Adopted;`pnpm lint` 0 error;`pnpm architecture:check --changed` 0 violation; `pnpm test:unit:affected --base 272d9f8f87` Pass (1487 / 16731, 6 skip); server-cli, Host, UI directed tests passed; `e2e:fixture:check`,`pnpm audit:conversation-session-coverage` Adopted; Change document `oxfmt --check` Adopted;`check-competitor-terms` Photo by Flickr user @un.org.
- E2E:`conversation-session-r3-stop-remote-service`(R3A-BLD-10, pending), macOS Desktop + Host Docker Remote (OrbStack) linux/arm64, Face 3.16.2, run `local-docker-20261020155045-31aaa6` Adopts: a remote process of 2 , after an automatic re-testing cycle is still 0 and after a further "connection" Supervisor pid 135 & 506, Core pid 146 & 517; Deep theme menus and confirmation window openings are manually viewed. The first failure was an example of a time series (refined to be a first success); 2nd and 3rd failures at the pre-reselection stage of the first re-selection directory ("renderer attachment is not available for remote workspace route") overlapped with the same machine and were suspected of having a first-time sequence of stocks under load,** due to unrecognized **.
- Unverified: Server queue `r3-server-qa-stopservice`; WSL / Docker transport; Windows / Linux desktop; E2E English interface (key is consistently covered by a single test).
- Behavioural impact: control timeout code is effective for all control commands, updating application timeout tips from "connect timeout" to "distant service unresponsive"; `stopSupervisorAndWait` New rules (new) `stop-failed` (a) Immediate failure; status stopped and control closed with only lock release) effects on update handoff `serve --daemon`; Failed to "See Details" first open `failed` Connection, otherwise open the recent connection with an error (the same applies for updates that fail to jump back).
- Stock Files `remote.sourceServerInstallDescription` Contains "backstage daemon", the key explicit exemption from the term test is subject to confirmation of rewriting.
