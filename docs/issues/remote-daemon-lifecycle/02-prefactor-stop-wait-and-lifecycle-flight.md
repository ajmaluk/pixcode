# 02 — Preparatory re-engineering: unified "stop and wait", extended life-cycle operation

Status: done

## Parent

[01 — Stop and restart remote service on the device card](01-stop-restart-remote-service.md)

## What to build

Preparation for a re-construction of behaviour-neutral, paving the way for subsequent cessation and re-establishment.

- Remote Server CLI There are two almost identical "stop the existing Supervisor and wait" logic: the stop step of update handoff, and `serve --daemon` Move and `stop-failed` Stopping steps when closing. Both combine a function: read the pre-stop baseline, send stop to control, until data-root Lock release and status is new to the baseline `stopped`. The lock is considered to have stopped when it is missing or stale. All of the existing callers have been switched to it.
- Host connect manager update in-flight The pool is for service upgrades only. Pancreasing it into a belt type of Life Cycle Operation flight, currently only `update` A type. The "expected breakline" judgement for online connections when closed, the apparent disconnection and the termination of removal connections, and the clean-up of dispose are all judged on a life-cycle operation flight.
- No new command, status, error code or UI.

## Acceptance criteria

- [x] CLI Only one of the "Stop Supervisor and Waiting to Stop" realizations, update handoff and `serve --daemon` Call it all.
- [x] The connection manager uses a life cycle only to determine " expected breaklines ", which are no longer maintained separately.
- [x] The online connection shut-down during the upgrade is still only failed and is not retried; Visible disconnections and removal of connections can still suspend ongoing upgrades.
- [x] Server CLI The existing test of the package and connection manager is confirmed and all is passed.
- [x] `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed` Pass.

## Blocked by

None (can start immediately)

## Comments

### 2026-10-20 Completed records

- Commit:`029e231c1f` refactor(remote): unify supervisor stop wait and lifecycle flights
- Achieved:`shutdownWait.ts` Add `stopSupervisorAndWait`, update handoff with `serve --daemon`(fallback migration, `stop-failed` (b) Harmonization of calls; Connection Manager `updateFlights` Pancreas `lifecycleOperationFlights`(`kind` Only for now `update`, preserve the Set semantic of Souse MultiFlight). Add `packages/pixcode-server-cli/test/shutdownWait.test.ts`(4 cases, red after green); The existing test assertion remains unchanged.
- Authentication:`pnpm typecheck` Adopted;`pnpm lint` Pass (0 perror, all alarms are stock); `pnpm architecture:check --changed` 0 violation; `pnpm test:unit:affected` Adopted (10 documents / 176 instances); server-cli All test and connect manager, update de-directional test passed (35 files / 315 cases); `check-competitor-terms` Photo by Flickr user @un.org.
- `pnpm fmt:check`: whole warehouse failed, integrated baseline `9547d7c901` The same is true for the 1985 stock files; This change document is separate `oxfmt --check` Pass.
- Behaviour details: `serve --daemon` , replaces the prechecking of the lock with the error-backing of the Supervisor when it exits between reading status and hair stop; Failed before stop when lock is not readable; Unable to verify failed files before stopping as `Cannot verify Server status/lock before <operation>`.
- Unverified: not running E2E(The promissory note does not alter the interaction with UI).
- Leave #04: Call when online connection closes `invalidateOnlineConnectionForUpdate` Projection `updating` Reasons for invalidity `update`), removeProfile And then the recovery is only checked. `updating`; Add `restart` . Distinct by flash type.
