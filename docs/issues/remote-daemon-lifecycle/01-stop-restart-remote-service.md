# 01 — Stop and restart remote service on the device card

Status: done

2026-10-20: Product decision-making Q1–Q19 The cut with the test has been confirmed. The promissory note is the implementing entrance; Long-term contract writing [R2 Server CLI §8](../../architecture/r2-server-cli-and-daemon.md#31-server-cli), [R3 Main specification § 7.1 and § 8.4.5](../../architecture/r3-source-server-remote-architecture.md), [Connect UX Specifications](../../architecture/remote-device-connection-ux-spec.md#connection-error-classification).

## Problem Statement

User Connection SSH, WSL Or after the Docker device, PixCode Run a permanent remote service (daemon: Supervisor, Server Core and Agent The process). The desktop end can only be connected and disconnected, and the back end remote service continues. UI doesn't have any way to stop or restart it.

- Remote service card death, disorder, or Core repeatedly crash into `crash-loop-stopped` After that, automatic recovery has been unsuccessful and the device has stopped at the "failure to connect". Users can only log in to the server manually, kill, or execute unfamiliar. `pixcode restart`. And there's one. `pixcode restart` Only rebooting Core, damon is not running, Supervisor is dead but fails when there are remnants, and cannot be used to save.
- Users want to stop remote service release memory after they have finished using the shared server CPU, or meet the restrictions on the permanent establishment process, but UI has no entrance. The "disconnect" only shuts down the in-house connection and the remote service and mission continue to operate.
- User Manually at Remote End `pixcode stop` After that, the automatic recovery will be performed in a few seconds. `serve --daemon`# Put the service back on the line. #
- Existing `pixcode stop` Just go back to the jack, not until it's stopped. Serialize by Desktopend `stop` and `serve --daemon` There will be a competition for reporting success, but eventually there will be no remote service running.

## Solution

Add the words "restart remote services" and "stop remote services" to the "More" menu of the "Setting remote devices" device card. This is the only entrance.

- ** Restart**: restart remote service on the entire device (replacement of Supervisor and Core into a new process) and automatically connect after completion. It can be initiated from a connected, unconnected, unconnected failure state, mainly for self-help.
- ** Stop**: this machine will stop auto-recovery and disconnect and then stop remote services. The device becomes "unconnected". Then, when the user point is "connected ", the remote end service is drawn up as usual.
- Both operations are pre-empted by hazard identification and list the operational tasks that will be interrupted.
- Time series by remote CLI Responsible.`pixcode stop --wait` We're not going back until we really stop. `pixcode restart` Replace it with a whole process tree that can be restarted from `crash-loop-stopped` Restore. The desktop end performs only one command, and the return order is the final result.
- Only available on the desktop end. The remote control and web end of the cell phone only passively displays breaklines and recovery.
- Stop without a persistent mark. Next time, open it. PixCode Whether or not to reconnect automatically (and thus pull up a remote service) is still determined by the " Autoreconnection on start " switch.

```text
Device card "More" ─▶ Read running tasks ─▶ Risk confirmation ─▶ Management services ─▶ Host connection manager
                                                          │
   Stop: Disconnect first (delete recovery intention) → Not connected ─────────────────────┤
   Restart: Register life cycle operation flight (disconnection is considered expected) → Connecting ──────┤
                                                          │ transport exec (SSH/WSL/Docker)
                                                          ▼
                 Remote bin/pixcode stop --wait: Return after the lock is released and the status is stopped
                                  restart: Stop the entire process tree → serve --daemon → return after ready
                                                          │
   Stop: remain unconnected ◀────────────────────────────────────────────────────────────────────────────────────
   Restart: Follow the existing connection process → Connected, remove flight ◀─────────────┘
```

Available status:

| Device Status                                                                               | Restart Remote Service                                 | Stop remote service            |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------ |
| Connected                                                                                   | Available; Reconnect after completion                  | Available; Turn to unconnected |
| Not connected (user disconnected)                                                           | Available; Connect after completion                    | Available; Keep unconnected    |
| Connection failed (recovery budget exhausted)                                               | Available; Connect after completion                    | Available; Turn to unconnected |
| Connecting / updating / This device has other operations under way                          | Disable                                                | Disable                        |
| Needs to be addressed (to be installed/ upgraded/ identified/ need to be documented)        | Hide                                                   | Hide                           |
| The remote version is known to be less than the first or the first version of this contract | Disable, hint after "Renewed remote service available" | Same Left                      |

## User Stories

### Self-help: Restart

1. As a desktop user, I would like to find "Reboot remote service" in the "More" menu of the device card so that the server does not log-in when the remote service is abnormal.
2. As a desktop end user, I hope that the device will be able to restart the remote service when the connection fails, so that it can automatically recover itself when repeated failure occurs.
3. As a desktop end user, I hope that the device will be able to restart the remote service when it is not connected, so that the service does not need to be connected to the card death first.
4. As a desktop user, I want to restart once it's finished PixCode Automatically connects the device to enable it to continue its work directly after restarting.
5. As a desktop end user, I want to restart the service to get out of the crash-protected state after the remote Core crash.
6. As a desktop end user, I would like to have the remote items and sessions that have been opened back and back automatically and with history to continue with the original task.
7. As a desktop end user, I would like to see the device display " connecting " during restart, without failure or retry count, to know that the operation is still in progress.
8. As a desktop end user, I hope to restart the connection only after the remote service is really ready so that it does not link to the old process that is being withdrawn.

### Release of resources: Stop

9. As a user on the shared server, I want to stop remote service on the device card to release the server memory and CPU.
10. As a desktop end user, I want the device to be shown "unconnected" after stopping. PixCode The service will not be automatically pulled up in seconds so that it does not really work.
11. As a desktop end user, I hope that remote services will also be discontinued when the device is disconnected in order to process services that are still running after the break.
12. As a desktop end user, I would like to stop after-dot connectivity to start remote service as usual so that it can be returned to use as needed.
13. As a desktop end user, I would like to stop the commands until they really stop at a remote end, so that the hint of "stop" is true.
14. As a desktop user, I want to open it next time. PixCode The automatic reconnection is still determined by the " Autoreconnection on start" switch only, so that the act of activation is controlled by a single switch.
15. As a user who has started the automatic reconnection, I want to stop confirming the inline hint "The next time to open it" PixCode The remote service will be restarted to know that the stop is valid only for the current operation.

### Identification and impact

16. As a desktop end user, I would like to eject confirmation before stopping and restarting, so as to avoid interruptions.
17. As a desktop end user, I wish to confirm that the bullet window default focus "cancelled" will not be performed so that the return mission will not be interrupted by an error in pressuring the return.
18. As users with active tasks, I would like to confirm that bullet windows list tasks that will be interrupted in order to judge whether they can be stopped.
19. As a user, I would like to indicate that the interrupted mission will not automatically continue so that it can be retransmitted manually after knowing that.
20. As a user, I hope that when the list of tasks is not provided at a remote end, the bullet window still indicates that all active missions will be interrupted so that it does not misjudge that it has no impact.
21. As a user of multiple computers connected to the same server, I'd like to put a bullet window on the other computers. PixCode Remote services may be restarted to understand why services are running after cessation.

### Failures and Feedback

22. As a desktop end user, I would like to see a hint when the operation is successful and to leave a record in the recent log of the device card to confirm what has been done after the fact.
23. As a desktop end user, I would like to see the error hint when restarting failed, and the device with the original intention of recovery continues with the existing automatic recovery, so that there is an opportunity to recover without extra operation.
24. As a desktop end user, I would like to stop the failure by seeing a hint of error that the device will remain "unconnected" and that it can be tried again in order to deal with a remote temporary non-response.
25. As a desktop end user, I would like to see a clear "remote service non-responsive" hint when the remote service is not responding, so as to know that the log-in server is required.
26. As SSH For users whose passwords are not saved, I would like to see the same additional supporting instructions as for updating remote services so that one connection can be made first.
27. As a Docker user, I would like to see a description of the failure of the execution of the order when the container has stopped, so that the container can be activated first.

### Usability & Door Bans

28. As end users of the desktop, I would like to see these two items disabled if connected, updated or if this device has other operations, so that they do not conflict with ongoing operations.
29. As a desktop end user, I hope that the equipment will not be shown when installed, upgraded or identified, so that the primary operation can be handled first.
30. As older users of the remote version, I would like both to disable and suggest that "renewal of remote services is available" to know how to acquire that capability.
31. As a Chinese and English user, I would like to see the text of the menus, bullet windows and tips in their respective language and to be referred to as "remote service" in order not to touch terms such as daemon.
32. As a user of dark or light themes, I want to stop remote services to be displayed and clearly identifiable in a dangerous style so that its effects can be identified.

### Scope and coherence

33. As a remote-controlled user of a mobile phone, I would like to see the end of the desktop displaying the breaklines and the restoration of the status of the remote mission after the desktop has stopped or restarted the remote service.
34. As SSH, WSL And Docker users, I want the three ways of connecting to be consistent so that there's no distinction.
35. As WSL or Docker users, I would like to restart the back end service, which is still running in the same way, without registering the system service, so that the distribution or container environment is not changed.
36. As a user of the server at the terminal, I hope `pixcode stop --wait` and `pixcode restart` It is also available for the reliable cessation or resumption of services in scripts.
37. As a user running a remote service through OS service, I hope that the stop service manager will not automatically pull it up and that it will be maintained by the service manager once restarted, so that the start-up mode remains unchanged.

## Implementation Decisions

### Remote Server CLI

- `stop --wait`: Waiting after sending stop"data-root The lock has been released and status is new stopped from the baseline, reuses the update handoff to stop waiting and align the ceiling with 20 seconds. Daemon was not running and was immediately successful; Supervisor Enter `stop-failed` Times fail. No, I don't. `--wait` The old act is reserved.
- `restart` Change to a whole process tree restarted by the initiating officer. CLI Process coordination, like update handoff, does not act on its own in a locked Supervisor process:
  1. Damon, while running, press `stop --wait` Stop the existing Supervisor; Skip without running;
  2. Execute as current release `serve --daemon` And wait for you to be ready;
  3. Maintain the original startup: OS service continues to be hosted by the service manager and skips the service registration environment (WSL I don't know what happened to him.
- `restart` From `crash-loop-stopped`,`stop-failed` and `pid:null`, Supervisor is dead but left with a lock or sock; The new Supervisor resets the crash budget. Do not check running Task, does not automatically restore interrupted Task.
- Supervisor control protocol deleted `restart`: It only restarts Core, the only caller is old `pixcode restart`.
- Control requests to return the new open error code when the time is running out `source-server-control-unresponsive` Not to kill Superior. R3-ISSUE-032). `stop-failed` Return new open error code `source-server-stop-failed`. Failed to follow startup phase `serve --daemon` , the current error classification.
- When successful `stop --wait` and `restart` Output Final ServerStatus JSON; Failed to continue `{ok:false,error,code?,retryable?}`.

### Transport Adapter

- Not SSH Implementation `restart` ♪ When with ♪ `serve --daemon` Add the same environment variable as service registration to avoid being in a container or WSL is registered as ssystemd service.
- Desktopend only fixargv: `stop --wait --json`,`restart --json`,`running-tasks --json`.

### Host Connection Manager

- Add three new capabilities by equipment stop, restart and read-in for running tasks. Route by Host Press `sourceServerId` Select (updates are still transmitted by Readderer) `profileId`, no change: equipment is connected online; Otherwise, use the default connection to select a connection (same sort as the candidate for starting silent reconnection) that can be obtained silently by the latest connection. Return when the evidence cannot be obtained silently `credentials-required`.
- ** Stop**: Before executing a remote command, complete access (timers, stop-links and updates, delete intent, release connection, offline) before execution `stop --wait`. The recovery intent has been deleted, so the WS disconnect will not be retried and offline detection will not run. Both success and failure remain offline; The cause of failure is presented through the results of operations, logs and toast.
- ** Restart**: update of existing in-flight The mechanism is broadly defined as a life cycle operation, with the coverage of updates and restarts. When flight exists, the current online connection is considered to be closed as an expected break, only to fail and not retry. Command successfully to follow the current connection process and send a reconnection event to replace Registry with an open workspace; Last removes flight.
- ** Reboot failed**: the existing automatic recovery from the first tranche is the same as the failure of the update when the intention was to restore was not final; When no intention is restored (never connect status initiated) then `failed`, displays the connection failed and does not start automatic recovery. Update failed and does not restore intent `offline` With errors, don't change.
- Life cycle operational cross-repeation of the same equipment: rejection of any new life cycle operation (renewal, restart, halt) when restarting or stopping an ongoing operation; Refusing to restart and stop while updating in progress; Multiple updates are kept together (sponsored by the sibling Profile). Disconnecting or removing the device will stop restarting in progress.
- Do not add a Host connection state during restart, projecting to " Connecting "; The progress statement is written in the Device Operations Log.
- The determinations are based only on remote command results and existing connection processes, without the use of overtime waiting to synchronize on-line status.

### Management services (Host Render)

- `ISourceServerManagementService` Add `stopSource(sourceServerId)`,`restartSource(sourceServerId)`, `getSourceRunningTasks(sourceServerId)`, the reference and return values are strictly run on schema.
- Capability is only available on desktop Renderer; Cell phone, attachment. RPC Allowlist doesn't add these methods.
- Operation to write to the device log used for connection: Start, succeed, fail, and fail for reasons.

### Device Card UI

- Two menu items are grouped in separate groups after Device Info "Replicate Device ID" and before "Remove Device"; Stop remote service with the destruttive menu item style.
- Calculates the available status in the solution table; "Required to process" by a pentagon model `pending` The judgement includes the need for proof. (a) The door-to-door prohibition to compare the last remote handshake in the equipment record with the first version of the contract constant; Version is missing by clicking unsupported. No command test: old CLI I'll forward the order to you if you get an unknown order. TUI Maybe it's stuck. " Available after the remote service is updated " is displayed in a line of small-numbered weakened text in a disabled menu item without relying on the suspension.
- Supplementary Note: Add `settings.source.error.credentials-required` Scripts (to the effect that "cannot be obtained automatically" SSH According to the certificate, connect this device once") the device is co-located with failed toast; Use it when updating the same error code.
- Click to read the running task first, then open the definition confirmation. The bullet window description consists of the following:
  - Interruption statement: all running tasks on this device will be interrupted and the mission will not automatically continue;
  - List of tasks: Re-enactment of mandatory updates of the list; Show "No list of tasks provided by equipment" when the list is not read;
  - Other clients: other computers PixCode If the equipment is connected, it is possible to restart the remote service;
  - Only stop and " Autoreconnect on startup" on: Next open PixCode It will restart the remote service.
- Call management services after confirmation, re-use equipment card by `source:<id>` The same equipment is mutually exclusive. Successes and failures are given to the toast, failure to the last to open the failed details of the device and the latest log.
- (a) Use of "distant service" for all files, without daemon, Supervisor, Core; Chinese and English-key-sync completion. The new English text is commonly used as a "remote service", and the inventory remains unchanged.

## Testing Decisions

- A good test only asserts that the exterior observed behaviour of the cut: CLI The exit code, JSON Output and real process status; Connection Manager Public API The resulting status event and transfer call; It's from the equipment card. DOM Called with management services. No private field or internal call order is asserted.
- Write the test and confirm the failure before it is realized.

Using four existing sides, no new sides are added:

1. **Server CLI Orders** (precedents: CLI Perform stop-tests for unrun daemon, update handoff tests)
   - `stop --wait` (b) Not return before being released from lock; Daemon is immediately successful when it is not running; `stop-failed` returns the corresponding error code;
   - `restart` From ready, not running, `crash-loop-stopped` And when Supervisor died but left four states, all of them ended up with a new Supervisor and Core in ready and a collapse budget reset.
   - Control returns when no response `source-server-control-unresponsive`, do not kill any process;
   - Maintain the original start-up mode: Non-registered services in an environment that skips service registration.
2. **Host Connection Manager + false transfer adapter** (precedents: update current tests of flight, visible disconnect, retry and terminal recovery)
   - Stop: the intention to restore the order before execution has been deleted; WS does not retry after closing and does not enter offline detection; The result is offline;
   - Restart: WS closed without retrying during flight; (a) Launching a connection and issuing a reconnection event after the order has been successful; (a) Separated in case of failure, depending on whether the intention is to restore;
   - (a) Mutual rebuff: there is only one execution at the time of renewal, restart, cessation and issuance; Disconnecting or removing the device will suspend the restart;
   - Routes and evidence: offline equipment performed as default connection; Return when the evidence cannot be obtained silently `credentials-required`;
   - Not SSH It's... `restart` Argv brings the environment variable that skips service registration.
3. ** Device card component + false management services** (precedents: mandatory update of existing tests of confirmation and task list)
   - The display, disable, and hide of two menu items in the five-state and version doors;
   - (a) Identification of the file branch of the bullet window: mission, no list, start of automatic reconnecting switch or switch; (a) Cancel non-removable services;
   - Success and failure toast, failure to open details; English and Chinese are the same.
4. ** Desktop R3 daemon E2E** (precedent: daemon detached example)SIGKILL ♪ And then back to back ♪
   - Stop from the card "More": the remote Supervisor exits from the Core process, the device shows "unconnected" and waits for an automatic re-testing cycle before it is pulled up;
   - Restart from the device card "More": Supervisor and Core's pid changed, the device returned to the "connected" and the session was opened to continue to be sent.

- The end of the cell phone is only passively shown as a breakline, reusing the existing breakline E2E, no examples are added.
- Added or modified E2E Synchronizes the case directory and the overwhelm matrix.

## Out of Scope

- Cell phone remote control and Web end stop, restart the entrance.
- Sidebar line, session breaker banner, entry into the bullet window for details of failure.
- Supervisor forced to kill Supervisor when he died. R3-ISSUE-032).
- `crash-loop-stopped` When the service is automatically restored and cannot pull up the defects of the remote service, and whether it is shown as "needs to be addressed" (see also below). R3-ISSUE-031).
- Persistent "user stopped" tags, and other clients are prevented from restarting remote services.
- A display of the status of remote service pid, running hours, resource occupancy etc.
- Clears the old remote release, unmounts the remote service.
- Yes. CLI It's... `stop`,`restart` Add up the active task guard.
- Starting automatic reconnection "Next 7 Days" is not consistent with code. R3-ISSUE-033).

## Further Notes

- Select the transport exec without adding the Core End: Life cycle owner is Supervisor, Core cannot restart itself; Core often doesn't respond when you save yourself, and transport exec doesn't depend on Core. The update process is already using the same channel.
- Select By CLI Responsible time series: `stop` Back only when the lock is written to stopped, the desktop does not see a reliable completion signal.
- Other clients (on another computer) PixCode) Auto-recovery may be re-extended for long-range service within seconds of cessation. The first stage of the product is accepted by single window, and the first stage is only specified in the confirmation window.
- First version of this contract `3.17.0`, participate as a desktop end constant in the door ban; Do not enhance the minimum compatible version. 3.17.0 is the first official version of the contract to include this contract.

## Comments

### 2026-10-20 Implementation confirmation

Check code facts before implementation to confirm the following 7 items, synchronized to promissory notes text, R3 § 8.4.5 and connect UX RDLC-01:

1. Reboot failed without intention `failed`(connection failed); Update the same scene still as `offline` With errors, don't change.
2. Host cross-crowding with equipment: restarting or stopping any new life-cycle operations that are in progress; Update is ongoing and refuses to restart and stop; Multiple updates are kept in place.
3. Route by Host Press `sourceServerId` New, reset to start silent re-election; Updates are still sent by Renderer `profileId`.
4. Existing update processes do not have specific supplementary supporting instructions; Add `settings.source.error.credentials-required`, the inline error is shared with the last.
5. `Required to process' by `pending` The judgement (including the need for proof) is all hidden.
6. Version door-disable hints are displayed in the disabled menu entry in smaller-numbered weakened text.
7. The new English text is used as a common "remote service".

### 2026-10-21 Confirmation after evaluation

Implementation evaluation (basis point) `024fa43b0b`) and then confirms the following seven:

1. Description of stock installation `remote.sourceServerInstallDescription` In it, "daemon" is reworded as "remote service" and the terminological test is no longer exempted.
2. Control requests unified return over time `source-server-control-unresponsive`, the time-out hint of the update process is then changed to "Face-Direct Service Non-Response", and is retained.
3. Manual connectivity is not within the life cycle operational cross-section; The connection that is created separately during the suspension period is processed by ordinary connection and retained.
4. The question of restarting or updating failed but displaying the "connection failure" while online connection is still in progress is not changed this time, and is open separately [06](06-online-error-shown-as-failed.md).
5. CLI `restart` Remove `run/update.lock`, with `update` / `uninstall` (a) mutual reticence; The lock fails directly when it is occupied.
6. Failed to "See Details" open first `failed` Connection, otherwise open the most recent connection with an error, keep.
7. The result of a failed life cycle operation `retryable` Unanimously Unsigned Defaults at a remote point `true`(includes stopping failure).

### 2026-10-21 Completed records

- Implementation submission:`029e231c1f`(#02 pre-reconstruct), `c69d406a95`(#03 Stop), `ad37cd0289`(#04 restart)`ce7e66f994`(#05 confirming bullet windows) `5ed16045f8`(Assisting)`b1357b6a9a`(Audit decision: installation instructions to daemon, `restart` Remove `run/update.lock`Failure. `retryable` Default `true`). I'll see you at the end of the ticket. [02](02-prefactor-stop-wait-and-lifecycle-flight.md)～[05](05-confirm-running-tasks-and-impact.md) The Comments.
- Review: `024fa43b0b` Standard / Spec double-axis review for base points, no hard-on-line violations; The issue that does not involve product decisions is: `5ed16045f8` Rehabilitated, pending issues are dealt with on the basis of the above "validation confirmation".
- Final Validation (Performance)`b1357b6a9a`):`pnpm typecheck`,`typecheck:e2e` Adopted;`pnpm lint` 0 error;`pnpm architecture:check --changed` 0 violation; `pnpm test:unit:affected --base b572d19571` 503 Documents / 5398 adopted; Targeted tests passed; Change document `oxfmt --check` Adopted; The competition is 0 places. Desktop R3 E2E(macOS Desktop + Host Docker remote: Stop R3A-BLD-10 run `local-docker-20261020231129-7bee66` Adopted; Restart R3A-BLD-11 run `local-docker-20261020231532-7c03eb` Pass.`pnpm fmt:check` Full warehouse stock failed (baseline 1985 documents), not introduced.
- Unverified: R3 Server Queue (`r3-server-qa-stopservice`,`r3-server-qa-restartservice`); WSL / Docker transport; Windows / Linux desktop; English Interface E2E; Mobile Phone Reuse RDUX-08 (b) Failure to rerun; `crash-loop-stopped` Restart unused real process (real process + mark fork); E2E List rows (single only) at the middle and far end when the task is actually being run; `restart` Locks the conflicting desktop display (guided by code path); A "retryable" case to close a working area after stopping a failure; Web, at the end of the short-sighted, confirm the bullet window. `max-h-96` The effect. Two. E2E Use example to keep pending, uncorrected.
- Version door prohibition (2026-10-21 MR evaluation) CR-01):`SOURCE_SERVER_LIFECYCLE_CONTROL_MIN_VERSION`(`packages/shared/src/source-server/compatibility.ts`) Placed in place `3.16.2`, equal to the version of this contract that has been issued and is not supported, and the recently unconnected or unconnected device that shook hands to 3.16.2 will open the menu and stop reporting failure and the remote end has actually stopped. was replaced by `3.16.3`; This contract is included in the first official version of the version, which is not less than 3.15.3. Do not upgrade the root version (temporarily determined by the team) and develop build and build before the upgrade E2E Remote Report 3.16.2, Menu disabled, R3A-BLD-10 / 11 The root version is not less than 3.16.3 to run.
- Follow-up:[06](06-online-error-shown-as-failed.md) Show Connection Failed when Operation failed but Connection is still active needs-triage).
- MR description to specify: Supervisor control protocol deleted `restart`,`pixcode restart` Replace with the whole process tree restart and output of the final ServerStatus `ad37cd0289` Not with `BREAKING CHANGE` Footnote).

### For 2026-10-27 version doorbar read 3.17.0

- Organisation REL3170-CAP-01(run `local-docker-20261027055024-798c8b`) found: v3.16.3 Issued from release branch, excluding this contract (`abf828b8dfc` No, it's not. v3.16.3 (Foreigners) the previous record is not valid. 3.17.0 The candidate desktop end remains open for stop and restart of equipment that is recently handshaked to 3.16.3 and is not connected; Real 3.16.3 CLI It's... `stop --wait` Just back. `{"stopping":true}`,`restart` Just trade for Core.
- Change doorbar to the first official version of this contract `3.17.0`; The root version does not follow the current amendment. Develop build and build before upgrade to 3.17.0 E2E Remote newspaper 3.15.3, menu disabled, R3A-BLD-10 / 11 The root version is not less than 3.17.0 to run. The door ban will again lapse if it is subsequently issued from a branch that does not contain this contract 3.17.0 and more versions.
