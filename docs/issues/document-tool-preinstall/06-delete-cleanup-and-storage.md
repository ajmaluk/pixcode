# 06 — Delete, old version clean-up and storage attribution

Status: done

## Parent

[01 - Desktop document tool preloading: LibreOffice](01-libreoffice-preinstall.md)

## What to build

Enable users to recycle disks and ensure that disk occupancy does not accumulate with upgrades; It also allows other clean-up functions not to delete managed resources by mistake.

- When ready, the card provides "Delete". Popup confirmation box after clicking, see text page (add "The next start will be redownloaded" when auto preloading).
  - Check before deleting whether there is a process initiated from the managed installation directory. Others refused to delete, and the card shows " Is being used by the document task, please try again later ", and is ready.
  - (b) Dismantling the installation records and then deleting the files; The remaining undeleted remains will be cleared at the next start. Deletes do not change the switch.
- Deletes the other versions of the directory next time App starts after the new target version is published. The old controlled version will no longer be given when target version is not ready Agent Use, the dialogue box does not show it.
- "Clean all data" does not delete the resource under management. The resource manager storage page shows the managed resources separately and does not provide for clean-up.
- The official and preview versions each use a separate installation root directory, while running without covering each other.

## Acceptance criteria

- [x] LOP-25: confirm that the box is correct; Successfully removed when no call was made, the card became uninstalled and the switch remained the same; Deleting and showing reasons is refused when calling.
- [x] LOP-26: A new target version is ready and restarted, an old version of the directory is deleted and a new version is available.
- [x] LOP-27: The official version runs and prepares each for the preview, and is installed in their respective directories, without covering each other, and each is in the right state.
- [x] LOP-28: Retention of managed resources after implementation of "cleaning up all data"; The storage page shows this category separately and does not provide for clean-up.

## Blocked by

- [04 — Full interactive preloading tool dialog](04-dialog-full-interaction.md)

## Authentication

All on board. macOS Arm64 is done.

- `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`.
- Desktop E2E: Overwrite LOP-25,26,28. LOP-25 , which is "used ", simulates a long run test process from the managed directory. New use by [E2E Example life cycle](../../../.agents/skills/e2e-case-lifecycle/SKILL.md)Turn it around.
- LOP-27: Start two releases simultaneously on this machine (e.g., development and preview construction) and check two installed root directories and their respective state; If not automated, steps and results of manual validation are recorded.

## Comments

### 2026-10-28 – completed

- \_Other Organiser`e6c4e62e947`; Based on `23cd234c639` Started and integrated pre-rehabilitation `24ed016af5c`.
- Deletes are executed by preloading process. The current call mark and actual program/ library map is closed for door-to-door inspection; The normal file does not prevent deletion. Records and documents cannot be kept while you are idle and the process in use is not terminated.
- Update the spec 01: button to delete all current versions under release; Activity record atoms changed name `deleting-record.json` Undo usability. This file is only saved for incomplete deletion, not for use Agent Use; Restores a fixed path that only operates on the current release, without trusting the records to be deleted.
- Run the evidence to find and correct two time lines: the old version was cleaned only when the real App started, and the workker crash resumed without earlier clean-up; Deleter first take the name snapshot, then take the PID Snapshot to avoid misdeducting to a live call mark. The staggered probe reproduces old sequences and leaves new sequences.
- The resource manager adds a separate, non-cleaning category, and the service level rejects the category clean-up. ClearAll first calls the existing exit barrier and then clears the existing V2 range; The managed resources are retained and the existing guiding rules for the self-defined data roots remain unchanged.
- Validation: root typecheck, Lint (172 existing waring, 0 error), architecure (0 contribution); E2E Typecheck, three fixure checks, 3/3 impact engineering tests, change file formats, diff and competitive word checks.
- This is it. macOS Arm64, App 3.15.3, Small-scale controllable resources: delete/store and double release identity final batch 2/2 PASS, run `desktop-e2e-20261027214457801-p17851-9a6187a80a958bab`. Overwrites the original program occupancy, live/ old marker, undetermined query, common reading negatives, other releasing, old version cleanup and crash recovery. Use Electron and electron-builder Build, native isPackaged Prepare and produce independent records for the true, together with development; No system application directory installed.
- ClearAll Candidates in Run `desktop-e2e-20261027212224472-p99674-658c353fabd45a01` Medium PASS: Real clearance of V2, exit of writing party, re-use of the same installation identity for cold sessions, download/run check once each. The old dual-identity candidate who ran the source had failed to debug the port file and could not call the entire batch of the source pass; The dual status has been approved for the final batch amendment mentioned above.
- Test environment statement: The original confirmation of ClearAll and automatic relanch are controlled by the one-time test boundary; Real exit release test Main release, avoid debugging the connection to stop exit and create a cold session. No additional waiting or delay was given to the product. Copy unnamed directly Electron.app Not a real packaged identity, abandoned; The real directory package is finally used.
- Pending manual review: `conversation-session-preinstalled-tools-delete.test.ts`,`conversation-session-preinstalled-tools-clear-data.test.ts`,`conversation-session-preinstalled-tools-release-isolation.test.ts`, both in `conversation-session/manual-review/pending/`; No change or claim of formal coverage. Checked for deletion confirmation, busy alerts and storage screenshots of the medium/English, deep/subsidiary theme.
- Evidence copied to local coordination directory `evidence-ticket06`; Keep Counterpart `.e2e-artifacts/<runId>/` Logs, screenshots, fact sheets, case-by-case results, and staggered probes between process and marker. The clean-up of the trees will not result in the loss of such evidence.
- Unverified: Real LibreOffice Calles and CDN, Windows/Linux process probe and UI; This run validation only macOS arm64. Toggle the data roots to migrate resources that do not belong to the promissory notes and are not claimed to be covered; The operational operation of other platforms remains at 12.
