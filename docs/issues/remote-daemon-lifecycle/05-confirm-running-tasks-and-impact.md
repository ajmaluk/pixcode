# 05 — Identification of bullet windows: list of ongoing tasks and impact statement

Status: done

## Parent

[01 — Stop and restart remote service on the device card](01-stop-restart-remote-service.md)

## What to build

Users who click " Stop the remote service" or "Relaunch the remote service" confirm that the bullet window first lists the running tasks that will be interrupted and then gives a complete picture of the effect of the operation, so that users can judge whether they can stop now. See the rules. [Connect UX RDLC-01](../../architecture/remote-device-connection-ux-spec.md#stop-and-restart-remote-service-rdlc-01).

- **Host**: Connect manager to add the capability to read running tasks by device, executed by transport `running-tasks --json` The route is the same rule as the evidence #03. Output as `null`, the command failed or the schema did not match, returns the List is not available and is not considered as without task.
- **Management services**: new `getSourceRunningTasks(sourceServerId)`, there is a strict schema, which is open only to the desktop.
- ** Device card**: Click on the menu entry to read the task and open the signature confirmation. The menu entry for the reading period enters the same device and avoids repetitious clicks. The description of the bullet window is, in order:
  1. All running tasks on this device will be interrupted and the task will not be automatically continued;
  2. List of tasks: Re-enactment of mandatory updates of the list; Display "Equipment does not provide task lists" when not available;
  3. It's on other computers. PixCode If the equipment is connected, it is possible to restart the remote service;
  4. Only stop and "autoreconnect" on startup: next time PixCode It will restart the remote service.
- When the evidence cannot be obtained silently, the same additional evidence advice is given at the reading stage as for the update and the confirmation window is not opened.
- Synchronization of the English and Chinese texts.

## Acceptance criteria

- [x] Connect manager testing: return list; `null`, non-zero exits, schema mismatches return "lists are not available"; Offline devices are read with default connection; Return when the evidence cannot be obtained silently `credentials-required`.
- [x] Test of equipment cards: The stop and restarted bullet windows are correct in the three cases of "taught-in" "no-task" list not available; (a) The "automatic reconnection on start-up" hint only occurs when the switch is stopped and the switch is on; Read Failed As `credentials-required` (b) Do not open the bullet window from time to time and display additional supporting instructions; No triggers can be repeated during reading.
- [x] i18nkey is the same; Readable and scrollable list of tasks under a shallow theme and narrow window.
- [x] `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`, the impact is individually measured.

## Blocked by

- [03 — Stop remote service (end-to-end)](03-stop-remote-service.md)
- [04 — Restart remote service (end-to-end)](04-restart-remote-service.md)

## Comments

### 2026-10-21 Completed records

- Commit:`ce7e66f994` feat(remote): list running tasks before stop or restart
- Achieved: Host read-only `getSourceRunningTasks`♪ It's the same way ♪ `restartSource`;`null`, non-zero exits, performance anomalies, and failure of schema to match returns "lists are not available"; Do not change the status of the connection, do not write the operation log; Update the list of processes to read and change to the same function; shared `sourceServerRunningTasksResultSchema`(List / Not available); Management services `getSourceRunningTasks`(Open only to desktops); Device card reads the job before confirmation, reads, confirms, executes the same `source:<id>` (a) mutual reticence; The order in which the statements are made is the interruptive description. `formatSourceServerRunningTasks`, empty list and one new key is not available for each other, and other computers may restart remote service, only the hint to stop and start automatic reconnecting; `credentials-required` (b) Do not open the bullet window and display additional evidence instructions; Cannot initialise Evolution's mail component. `scrollableDescription`(High-limit rolling, unset callers are not affected).
- Authentication:`pnpm typecheck`,`typecheck:e2e` Adopted;`pnpm lint` 0 error;`pnpm architecture:check --changed` 0 violation; 12 files / 202 passed (10 new cases for Host and 11 new cases for the device card); `pnpm test:unit:affected --base 9442e3fff9` 1490 Document passed, 1 case failed: `packages/services/test/subagentRuntimeConfigWatcher.test.ts` (a) Document listening examples, this time unaltered, run all 27 separate reruns, judged to be stock instability under load; Change document `oxfmt --check` Adopted;`check-competitor-terms` Photo by Flickr user @un.org.
- E2E(macOS Desktop + Host Docker Remotely, Not Undetected: Stop R3A-BLD-10 run `local-docker-20261020172600-b21ce3` Adopted (new assertion: four paragraphs describe; Remote Output `[]` Displays " This device is currently not running a task ". 480x640 A narrow long list of windows can scroll, long paths do not spill horizontally and buttons are in the view mouth; Deep theme x narrow window screenshot is manually viewed; Restart R3A-BLD-11 run `local-docker-20261020173010-b7488c` Adopted; Two cases. `e2e:fixture:check` Adopted; `pnpm audit:conversation-session-coverage` Pass.
- Uncertified: Server queue; WSL / Docker transport; Windows / Linux desktop; English Interface E2E; E2E A list line (single-covered only) at the middle and far end of a job that is actually running.
- Known phenomena: Remote service ready in about 10 seconds `running-tasks --json` Output `null`(Supervisor only learns the list from Core heartbeat and does not report immediately when it is ready), the bullet window shows "Equipment does not provide the task list ", which corresponds to spec; The remote unattainable reading phase waits for the transfer timeout and the period menu is disabled (`exec` Not responding to suspension in execution).
