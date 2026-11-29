# Retain data offload loads should follow the original device identity and history

Status: done

## Original test expectations

Desktop SSH The guide "Reloading Remote Machines" requires that new equipment be established after confirmation, old connections be archived and old history be preserved, and that old history not be mixed into new devices.

## Real history.

- Operational baseline `a13999a28927f629d0c64080a5096cf8b4f23bae`.
- case `conversation-session-r3-uninstall.test.ts` Batch `r3-server-20261010001224807-40c41f`, Mission `uninstall`.
- After initial installation, complete the real round at the original project and get the assignment `sess_3b24f10d-ee85-48b9-b8ab-803cfbbff229`.
- Original Installed Identity `2a4c7471-3337-4631-a43c-6129aa1ed4b6`. Execute Real CLI Uninstall, re-installation requires identification; Cancels the retention of the old record and confirms the creation of the old Profile archive and the new Profile.
- The new identity is `c518b19a-5e27-4da8-b96a-3f57a0f5466b`. The list of visible tasks for the new equipment corresponding to the item, after the actual selection of the new device and the same directory, contains the above-mentioned tasks. `not.toContain` The claim is a failure.
- `uninstall.json` Save original tasks/identity, confirm results, maintain database lines and `newInstallationTaskIds`; Not just document sentry or old App cache instead of history validation.

## Data model boundaries

Server retains its current database line as a retort for compatibility SSH route key. `SourceServerWorkspaceAliasRepo` Find existing canonical by directory; App's device identity changes do not isolate the visibility of the tasks already in the Server user directory. The original test used the unloaded load of the data retained as a stand-alone device, but the same user data remained at the remote end. Could not delete user data or use installation UUID Acclaims existing storage formats.

## Semantics and repair targets after confirmation (2026-10-10)

User confirmation: Retention of data offloading must follow the original device identity, connection and project, which is visible and can be continued. This version is not on line and does not need to be compatible with the inventory of lost or duplicated equipment. Start of current round `1229463da32f09989cc474e0a8641c7f5b183d40`.

Root is unmounting listlist deleted `install.json`, resulting in reloading to generate new UUID, App archive original connection and build additional equipment; Historical reading itself is consistent with the semantics of the data retained. Fixes the preservation of existing identity tags at the Server unmounted boundary, recreates the current atom to create, validate and unmount the protection without changing the history of the canonical or App.

(a) The restoration of the original case-modification equipment; The identification/cancellation/archivation/historical isolation is replaced by a truly independent data environment variant. See the specifications. [R3 Identity life cycle](../../architecture/r3-source-server-remote-architecture.md#Uninstall and reinstall with retained data 2026-10-10).

## Implementation and validation

- Formal unmounting of reservations `install.json` remaining operating assets cleared and `uninstalled.json` Activate protection. App continues to use the same sourceServerId , the existing connection/project recovery path is not changed by history.
- For identity change tips read connect target identity changes, common installation confirmation no longer referred to as "new equipment"; Synchronization in Chinese and English.
- CLI Return to red before green: old realized `install.json` Inclusion `preservedPaths`, the identity document as it is is newly realized Retain, re-introduce ID, unmount the tag before installation is complete. 4 Related documents / 78 were adopted.
- Impact root test (start point) `1229463da32f09989cc474e0a8641c7f5b183d40`: 631 Vitast files/ 6272 and 28 Node audits were adopted; The final installation of the confirmation file related to 4/ 15 files passed without running the full single measure.
- Type check, E2E Type inspections, Lint, architecture, fixture and 105 queued contracts were approved; lint keeps 81 already-made warnings. The term scans only hit the existing branch name in the current specification and no new hits.
- macOS Electron, independence, Linux arm64. SSH packagings, `desktop-e2e-20261010-reinstall-fix-preserve-data-r2` **1/1 PASS**: Official unloading, clicking from original project Installation confirmation, real installation, original source/Profile/Project maintenance, original mandate visibility and continuation; Connects a session for a replacement. `uninstall.json`,`preserved-history.png` and `build-source-evidence.json` Save Evidence, Build As `fresh-stable` The actual Linux inventory has been checked for repair.
- The first round of data retention has verified the true unmounted retention identity, but case calls the wrong page waiting for helper without clicking on the installation confirmation on the original project interface page, because the installation has failed. Completing the actual user confirmation and waiting for the error page to exit and rerun without modifying the business logic or relaxing the identity/renewal assertion; Failed first round reservation.
- `desktop-e2e-20261010-reinstall-fix-replace-environment` **1/1 PASS**: Full storage of original `.pixcode` And then it was the same. SSH Installation of an empty data environment at the entrance; New UUID Trigger confirmation, cancel to maintain the originalProfile, confirm the archive of the old connection, and create a new independentProfile. The original task can be sealed in the database, the new device can be shown as an empty task list, and the current session and the main text do not mix with the old task. `identity-confirmation.png`,`new-environment-empty.png`,`uninstall.json` and `fresh-stable` Builds evidence to be kept in the corresponding run directory.
- Two. E2E Rebuild all Desktops, recreated using this source code Server/Agent archive; Finally, Server CLI Run File and E2E Use archive corresponding file SHA-256 Unanimously, save as `final-runtime-check.json`. Interim target containers have been cleared; The screenshot checks were not masked or not consistent.

Two variants to keep `manual-review/pending`, does not do manual rectification or CI access. History batch raw FAIL Keeps, its "Reserved data reloads do not show old history" is expected to be replaced by semantics confirmed by users in this round. Unverified native Windows/Linux Desktop host, WSL/Docker Product connection or mobile phone relay whole links; This time, it's the same. Host/Agreements and continuous/replayable Boundary.
