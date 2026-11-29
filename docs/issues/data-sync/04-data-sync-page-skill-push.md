# 04: Tracer: Data Synchronization Pages and Skills Transfer

Status: done

**Parent:** [Data Synchronization: Push the in-house configuration to remote devices](../../remote/data-sync.md)

**What to build:**

1. Desktop users see online in "Setting data in sync with statistical data" SSH, WSL, Docker device, each displays the last sync status (not yet synchronized / at a certain time / last sync failed).
2. Dot "Sync" opens the device's data-sync bullet window. In the left column, only "overview" and "skill" are added to the respective votes. Sessions, memories do not appear, and no segment controls are being pushed/ pulled.
3. The skills rows in the overview show the number of machines, the number of remotes and "N change / is consistent" with a tri-state category tick box and "send all".
4. The skills classification lists the skills of the machine by status, and users check and push them to a remote end to support new construction and updating. Send the result back to the device ' s sync and the device is updated.

This is the first cross-state storage, service, Renderer and E2E the path. Subsequent classifications follow the synchronous service shapes and Renderer adapter layers established by this vote.

**Blocked by:** [01: config.json Writing for Strengthening](01-harden-user-config-writers.md),[03: This is Docker Far End E2E runner](03-local-docker-remote-e2e-runner.md)

```text
Settings → Data synchronization → Device row [Sync]
  └─ Pop-up window: Overview (Skills row) / Skills
       list ×2 → contentHashes (only items with the same signature at both ends) → compare
       → check → export → checkWriteAccess → import(createOnly | overwrite, expectedTargetHash)
       → Write device synchronization status → Refresh remote skill list → Re-compare
```

## Acceptance criteria

- [x] "Data Synchronization" is the first in the "Data and Statistics" sub-group. Web does not show a cell phone, and the way to jump is the same as the "tele-equipment" page.
- [x] The equipment is derived from a snapshot of the local Source Server management, and the promissory note shows only the online equipment (offline, connection, failure, etc., at 05, released by 05). Displays the status point, name, mode of transmission, target address and last sync status of the device line.
- [x] (a) The appearance of the bullet window follows the draft design: the moving guidance shell, the left-hand classification navigation, the equipment line under the heading, and the fixed bottom operating column; The narrow window subclasses into top horizontal scrolling tabs.
- [x] From the far end of the equipment. source-settings Attachment, do not open workspace tab, and do not create a new Host, Connect or Agent.
- [x] Skill services are performed in a uniform shape of a spec `list`,`contentHashes`,`checkWriteAccess`,`export`,`import`(Each designation) `createOnly` or `overwrite`Take it. `expectedTargetHash`). Renderer adapter is assigned by category. The old "Listing the remote state" interface is temporarily reserved for the use of the old bullet window, to be deleted in 14 (14).
- [x] Compare to Renderer pure function: skills alignment is a unified name; The version only takes store-based metadata and compares time at both ends. Line status, description, sorting and default ticking by spec status table; The yellow "discrepancies" can be manually ticked. Beyond the maximum size, containing a soft chain in the directory, targeting a soft chain, or located in `~/.agents` . The entry is shown as not being synchronized, and the reason is stated.
- [x] 5 Accomplishment of all performance measures: Hashi is calculated for both ends; (a) Pre-check files + bytes; (a) Excess items are not counted; Parallel ends, with overviews loaded by row; The bullet window caches, which are then recalculated only for the affected items.
- [x] Update first to a temporary directory of the same disk, with the original directory renamed as a backup and then a new directory; Delete the backup after success, and the failure is reversed. The target returns condition when the list changes, prompting " remote changes, refresh and try again ", and does not write.
- [x] Enabled status: New entry with source enabled state, path keys converted to target end path; Updates the target end of the entry to be enabled.
- [x] The overview classification tick box is triangulated, and the ticking is the selection of all tickable options, which are synchronized with the classification page. " Send All " executes only the type with the tick option, and the buttons in turn show all, all synchronised... all synchronized.
- [x] At the bottom of the classification, you can see "Subject N will be synchronized" or "No content selected". "Unselect" and "sport skills" are enabled or disabled as a state. Sending shows "Sync..." and "Sync again" after completion. When a partial failure occurs, the failure item shows the cause in the line and the number of failures is aggregated at the bottom.
- [x] The window was not cancelled at all. (a) Shows offline and disables the operation after the device has been cut off and discards the late results of the old generation; Reload the equipment after re-linking and reloading the table.
- [x] At the end of each push, this machine, Host press sourceServerId Writing `lastSyncAt` and `lastResult`(success / partial / failed). This status is not written `setting.json`, do not modify the Schema record of the source device; Device rows are read only here.
- [x] Post-renewed list of remote skills and invalidated draft sessions according to the current logic.
- [x] In Chinese English `remoteSync.*` Namespace; Follow `DESIGN.md`, the labels are clear and readable under the underlying theme.
- [x] (a) Tests and code changes; The specifications are updated as they become available.

## Verification

- Seam 1 (service pair, two temporary) HOME: Alignment and comparison results, comparison of versions, pre-checking, over-limits / soft-chain / compatible directory judgement, new and updated, failed reduction, `expectedTargetHash` Conflict, Enable Status Rules.
- Seam 2 (Bullet window, injection of false services): line status and sorting, default ticking, manual ticking of differences, overview of three-states and push-out of all, partial display failure, denial of off-limits without global cancellation, disconnection, device synchronized writing, session/ memory/ segment control not present.
- Seam 3 (desktop) E2E, run with the 03 machine Docker remote runner: set data sync equipment push skills in containers with docker exec `~/.pixcode/skills` The assertion is actually written; The existing content in the remote field is not covered by default, which is only overridden by manually ticking. Press E2E Workstream registration case ID and update case directory and overlay matrix.
