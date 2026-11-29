# 04 — Full interactive preload tool dialogue box (Program A)

Status: done

## Parent

[01 - Desktop document tool preloading: LibreOffice](01-libreoffice-preinstall.md)

## What to build

Completes the 03 read-only dialogue box as scenario A of spec "UI, feedback and implementation of environmental isolation" with complete control of pre-assembly by the user.

- "Auto preloading" switch: commands are forwarded by Main to the preloading tool process, which writes into the machine setting; Restart and hold. When the switch is turned on, start preparations once if resources are not available. Closing the switch does not cancel the current preparation or delete the installed resources.
- Card button: " Download" when not installed, "Undown" when prepared, and "Try again" when failed. Manual operation does not change the switch. Only one physical preparation takes place when a click is repeated, or when the automatic preparation overlaps with the manual request is initiated.
- (a) The intersection between cancellation and completion is subject to the issue point: the temporary directory is cleared and returned to uninstalled before the release; The cancellation of arrival after posting is ignored. The late progress or error of the old operation does not overwrite the new operation.
- The status labels, information rows and buttons for each state are shown by the status table of the spec; Seven reasons for failure are shown on the spec file. The note simply needs to be connected to the failure to show that the specific fault is identified at 05.
- Displays the "Home Here" hint when opening a remote working area.
- (b) The introduction of Chinese and English into internationalized resources; Fits to deep-seated themes, keyboard operations and small desktop windows. Don't pop any hints.

## Acceptance criteria

- [x] LOP-03,04,06: the persistence and semantic correctness of switches; (a) Maintenance of the original value after manual downloading of the switch; Turning off the switch while downloading does not affect the current operation.
- [x] LOP-07: The download was cancelled, the semi-finished products were not published and the card returned to uninstalled; The subsequent retest will be re-downloaded in the same preference.
- [x] LOP-09: Repeated click downloads or retrys, and only one physical preparation will overlap with the start of automatic preparation.
- [x] LOP-10: Try again immediately after cancellation and the late progress, error or completion message does not overwrite the new operation.
- [x] LOP-14,15: The portal and dialogue box are in line with option A; The Chinese and English languages, the underlying themes, the small windows and keyboard operations are clearly available.
- [x] LOP-24: The remote working area displays the in-house alerts and does not deploy to the remote end.

## Blocked by

- [03 — Preloading tool process closed and backstage set-up closed](03-preinstall-process-tracer.md)

## Authentication

All on board. macOS Arm64 is done.

- `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`.
- Desktop E2E (b) To cover the above-mentioned scenes; LOP-10 Revert late messages using the response of the controlled service to the old request. New use by [E2E Example life cycle](../../../.agents/skills/e2e-case-lifecycle/SKILL.md)Turn it around.
- Visual validation: C-English x deep and shallow themes, and a cross-reference to the state under the small window DESIGN.md and prototype option A.

## Comments

### 2026-10-28 – completed

- \_Other Organiser`ce0daff30f3`. Based on Integrated Branches `52f68a5f029`, the integrated branch has been merged again before submission.
- Automatic pre-loading, manual downloading, cancellation, re-testing, and remote working area home prompts have been accessed. The preference is still saved by preloading processes through existing settings in the writing queue; Main only transmits a strictly verified order. UI only uses the owner-spatting state, and does not need to return the late command to overwrite the new operation.
- (a) Clarify spec 01 before the order of issuance and cancellation: there is no spacing between the eventual cancellation of inspections and the release of access, and the admitted atoms are written into the first settlement; Successful records are not cancelled for overlap, failure to write retains real failure and clean-up. Release the old operation and send the uninstalled operation after it has been cancelled and the immediate immediate and explicit re-testing waits for competition for the same new operation after the old clean-up.
- Checked through: Root `pnpm typecheck`,`pnpm lint`(172 items already warning, 0 error)`pnpm architecture:check --changed`(0 violation); E2E Type check, two candidate fixture check, file change format and diff check; Impacted engineering inspection 22/22.
- macOS Arm64, App 3.16.3 Control Process Candidate 1/1 PASS:`desktop-e2e-20261027182451655-p99663-0416606e7fcca175`. 7 physical downloads, 4 operational checks and 1 late writing attempt for an old connection were observed; Verify that the switch is closed without cancellation, restart without automatic downloading after closing, manually download/retry to maintain preference, repeat requests for common operation, close to retry after cancellation, cancel the check phase, cancel non-revocation after release, release incomplete semi-finishment and retry. 25 Chinese English x PixCode Deep theme and small window screenshots cover uninstalled, downloaded, checked, failed and ready; There are also failed screenshots. The small window uses the 760 x 640 content dimensions that apply real support. The first request for 620 height was rejected by Electron ' s minimum 640 height limit, amended to test size and passed without changing the product size rule.
- Old read-only interface's re contrast: `desktop-e2e-20261027180317200-p88520-dd00e93643413789`, fails when the automatic preloading switch does not exist. 03 tracer returns 1/1 PASS:`desktop-e2e-20261027182721308-p1174-e141a57d6698295d`, automatic preparation, reuse, workspace switching and collapse recovery remain in place.
- LOP-24 Specialized 1/1 PASS:`local-docker-20261027183854-891ad8`.macOS Desktop is isolated via the existing Halness 64 SSH Objectives; dialogue box, cancel cleaning and do not publish records, and the remote receiver directory does not exist before or after operation. Runner has removed this quarantine container. Remotely Started Agent Not observed (the list of evidence is empty) so this time do not prove 02 remote Agent Environmental variables are not injected.
- New candidates pending manual review: `conversation-session/manual-review/pending/conversation-session-preinstalled-tools-controls.test.ts`, `conversation-session/manual-review/pending/conversation-session-preinstalled-tools-remote-context.test.ts`. Not modified, not included in official coverage. Work is corresponding `.e2e-artifacts/<runId>/`, have been stored in a local coordination directory to clean up worktree without loss.
- Unverified: Real LibreOffice, Real CDN, Windows/macOS x64/Linux Desktop and WSL/Docker Type of connection; The size of the small package is derived only from the test list and does not represent the volume of the package issued. Linux SSH Targets only for authentication macOS Desktop context does not constitute Linux LibreOffice acceptance.
