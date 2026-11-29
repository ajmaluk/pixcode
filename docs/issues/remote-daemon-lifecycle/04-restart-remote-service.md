# 04 — Restart remote service (end-to-end)

Status: done

## Parent

[01 — Stop and restart remote service on the device card](01-stop-restart-remote-service.md)

## What to build

Users click " Restart remote service" on the "More" menu of the device card, confirming that the back end of the remote service is replaced by a new process, that the device automatically returns " Connected", that the open remote items and sessions are hung back and can continue to be sent. It can be launched from a connected, unconnected, unconnected state; At a far end. `crash-loop-stopped` I can also save them. The contract is with the father. [R2 §8.1](../../architecture/r2-server-cli-and-daemon.md#81-stop---wait-and-whole-process-tree-restart-2026-10-20), [R3 Master Specification](../../architecture/r3-source-server-remote-architecture.md) § 7.1 and § 8.4.5.

- ** Far CLI**:`pixcode restart` Replaced by the order-in-chief CLI The whole coordinated process tree is restarted:
  - daemon, while running, stop the existing Supervisor with the stop waiting function #02; Skipped when not running or Supervisor is dead (remnant lock pressed stale recovered);
  - Execute as current release `serve --daemon` And wait for the ready to export the new Server Status;
  - Maintain the original start-up mode: OS service continues to be hosted by the service manager, skipping the service registration environment continues detached fallback;
  - From `crash-loop-stopped`,`stop-failed` and `pid:null` Recovery, new Supervisor reset crash budget;
  - Control Back in time `source-server-control-unresponsive`;
  - Remove Core only from Supervisor control protocol `restart` Operation and its branches.
- **Transport Adapter** SSH Implementation `restart` ♪ When with ♪ `serve --daemon` Same environment variable that skips service registration.
- **Host**: Connect manager to run life-cycle operations `restart` Type.
  - Starts to clear the timer, the device displays " Connecting ", without adding a Host state.
  - When flight exists, the online connection is considered to have been cut off and only failed without retrying.
  - Command successfully follows the existing connection process and sends reconnect to registry to replace the open workspace and eventually removes the flight.
  - (a) Retain the failed update when it fails: automatically from the first tranche when there was an intention to restore it and it was not final; Otherwise, `failed`.
  - (b) Renovation, re-launching and cessation of retortion of the same equipment; Visible disconnections and removal of devices will suspend ongoing restarts.
  - The route is the same as the rule of proof #03.
- **Management services**: new `restartSource(sourceServerId)`, there is a strict schema, which is open to the desktop only, and a device log is written.
- ** Device card**: Add "restarting remote services" before "stopping remote services" in grouping #03. Available status and version door disabled for reuse #03, confirm that bullet windows and toast rules are the same #03.

## Acceptance criteria

- [x] CLI Test: From ready, not running, `crash-loop-stopped` Supervisor's dead, but four locks are running. `restart` Finally, there are new Supervisor and Core in ready and the crash budget has been reset; (b) Not register services in an environment that skips the service registration; Controll returns the open error code without the kill process; Control protocol no longer accepted `restart`.
- [x] Adapter test: WSL Down, Docker. `restart` The order contains an environment variable that skips service registration. SSH Don't bring it down.
- [x] Connection manager testing: no retrying of online connection shut-down during restart; (ii) initiate connection and dispatch subsequent to successful command; Autorecover from failure initiated online to failure initiated in first tranche, failure initiated from offline as `failed`; Update, restart, stop rebuffing; Disconnect and remove devices to stop restarting.
- [x] The device card test: "Relaunching remote service" display, disable, hide and release door-ban #03; Call after confirmation `restartSource`; Success and failure are right.
- [x] Desktop E2E(R3 daemon test environment): After restarting from the device card "More", Supervisor and Core's pid changed, the device returned to the "connected" and the open session could continue to be sent.
- [x] Case directory to synchronize the new use with the overlay matrix; Use the existing breakline to restore the cell phone end, for example, without adding a new one.
- [x] `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`, the impact is individually measured.

## Blocked by

- [02 — Preparatory re-engineering: unified "stop and wait", extended life-cycle operation](02-prefactor-stop-wait-and-lifecycle-flight.md)
- [03 — Stop remote service (end-to-end)](03-stop-remote-service.md)

## Comments

### 2026-10-21 Completed records

- Commit:`ad37cd0289` feat(remote): restart remote service from device card
- Achieved: CLI `restart` By order of the initiating officer. CLI Process coordinated the whole tree of the process restart (Uniform Stop Waiting) `serve --daemon` Starts the logic, the error classification is consistent with it), deletes the Supervisor control protocol `restart`; Not SSH `restart` (a) Carrying the service register environment variable; Host `restart` Type flight, projecting "connecting" during restart, new invalid event `reason: "restart"`(Host wrapper divided) `profile-removed` (a) External pressure can be restored to shut down; Management services `restartSource`; Device card "Restart remote service" with generic interruption statement key to read `settings.source.remoteServiceInterruptionDescription`(Stop sharing and restart). Host fixes two competing positions: a remote command returning the old connection close may not have arrived and the old connection is disabled before the connection is connected; Read-out circuits are automatically restored from the first tranche when the user is connected by another connection during the certificate period and the connection is then deleted. Both sites were examined for variations that failed after repair.
- Authentication:`pnpm typecheck`,`typecheck:e2e` Adopted;`pnpm lint` 0 error;`pnpm architecture:check --changed` 0 violation; `pnpm test:unit:affected` Adopted (1490 documents / 16756, 6 skips); CLI Real Process `restartIntegration.test.ts`(ready, unrun, Supervisor dead lock and socket) and process `cliRestart.test.ts`(`crash-loop-stopped`,`stop-failed` and `pid:null`, control no response, OS service maintenance, control protocol denied `restart`(a) The testing of equipment cards; `e2e:fixture:check`, `pnpm audit:conversation-session-coverage` Adopted; Change document `oxfmt --check` Adopted;`check-competitor-terms` Photo by Flickr user @un.org.
- E2E:`conversation-session-r3-restart-remote-service`(R3A-BLD-11, pending), macOS Desktop+Run Docker Remote, `local-docker-20261020164304-74afb1` 1/1 Pass: the device card has been connected to the connection in the connection; Supervisor pid 147→349, Core pid 158→360; Session `remoteSessionId` Changed follow-up successful.
- Unverified: Server queue `r3-server-qa-restartservice`; WSL / Docker transport; Windows / Linux desktop; English Interface E2E; Mobile Phone Reuse RDUX-08 (b) Failure to rerun; Restarts undeep thematic chart of menu items (ordinary menu item styles); `crash-loop-stopped` No real process (31 seconds away) overwrites the real process + mark fork.
- Known limits:`restart` Do Not Take `run/update.lock`, the rebuff with the update is guaranteed only by the desktop Host press the device (debate and restart and update are not covered). 2026-10-21 The evaluation decision of 01 has been changed to locking, and the lock has failed directly when it was taken; see R2 § 8.1.
- To be confirmed: Restarting failed before the old process exits (e.g., lack of response) and using the updated failure rule reverts to the online tape error while the online connection is still in place. The existing display model is shown as " Connection failed" and is consistent with the status quo of the update failure.
