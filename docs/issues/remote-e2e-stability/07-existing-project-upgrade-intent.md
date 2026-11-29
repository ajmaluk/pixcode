# Lack of interface between authentication, upgrade and reloading in the original project connection

Status: done

## 2026-10-11 Return of the current project entrance

Operational baseline `d31e735905cf744e75a0a93548a80acabe871ae5`, test build. Batch `r3-server-20261011101534847-c8a52a` It's... `version-snapshot-failure-required` Completed Real SSH Firsts, A/B Project creation and installation of old metadata folders. Clicking on the original item menu "Connect" did not open the wizard, and the page was stopped on "Does need to be processed / reconnected" and the remote end was still the `3.14.0`.

- Run Log Confirmation `remote-projects.connectHost` Back `SourceServerUpgradeRequiredError`: `Source Server 3.14.0 must be upgraded to at least 3.15.1`.
- (b) The fast-line fail-safe device is intercepted only when the wizard exists; All operational samples were zero requests. This failure took place before the upgrade was intended to transfer, and cannot be attributed to the recovery logic of the rejection of the snapshot, nor can it be claimed that the malfunction branch was covered.
- Current `packages/ui/src/project-sidebar/index.tsx` , and the project connection action will be called directly. `remoteService.connectHost`, does not follow the upgrade of the wizard that had previously resumed the original project. The call chain is consistent with the above-mentioned error.
- The evidence is in `packages/desktop/.e2e-artifacts/r3-server-20261011101534847-c8a52a-version-snapshot-failure-required/`: `version-policy.json`,`test-results.ndjson`, failed video and `logs/desktop` Log.

Full batch `r3-server-20261011105317614-4a6780` Again: `manual-required` 397.3 seconds failed, `snapshot-failure-required` 213.9 seconds failed. Both `finalInstalledVersion` It's all still there. `3.14.0` I didn't get it. `restoredProjects`. There's another upgraded hard code in the test. `3.15.0` the late assertion has been changed to the current round of real first-hand versions; These two failures occurred during the recovery waiting phase and have not been implemented to the version ' s assertion and cannot be classified as errors caused by hard code.

This round only records business returns, and retention fails to assert that business is achieved without modification. An independent review of the normal manual update of the variant in the full queue is also required; The following old versions were repaired and retained through records and were not used as evidence of the current baseline.

Batch with baseline test patch 07 `r3-server-20261011125749338-152f05` I'm sorry.`serverupdate` (213.3 seconds) and `serverupdate-force`(226.7 seconds) also stop at "No update is provided for restoring access". These two are different versions. SHA Examples not reached running-task Compulsively update confirmation that they cannot be counted as guard already overwrited. The original assertion and the goal of independence remain, and subsequent cancellations/compulsory branches will continue to be validated after the resumption of operations.

Same amount `version-snapshot-failure-required` Failed in 225.7 seconds, original initial version is `3.15.1`, the failure is over. `3.14.0`No, I don't. `restoredProjects` or `snapshotFailure` Results. This is a barrier before the upgrade of the handover; The follow-up assertion, which was rejected and only updated once, has not yet arrived. Amount `manual-required` 398.4 Seconds fail, and eventually it remains. `3.14.0` No rehabilitation projects.

## Recovery from the upgrade of the backstage is still pending.

Same full batch `automatic-required` ♪ The far end has finally been ♪ `3.15.1` is different from the manual branch, which is not updated. Run Log Log Log `source-server-management.updateSource OK (64480.1ms)`; Only one source connection was seen since ACK I don't see anything. A/B It's... workspace-context-bound. Waiting for B to restore the snapshot to remain active identity/path, but does not match tab or remoteSessionId 382.8 seconds after failure.

The branch cannot be recorded as "an upgrade was not performed" or as asserting that physical connection failed simply because of the lack of navigational caches. The contract retention of the original project for automatic restoration will continue to be divided into a combination of Source attachment and Project Navigator owner. `optional` Restored A/B And keep it at a remote end. `3.16.0`. After testing the extra walk, patch 07 still lacks a new hint. A/B (a) Normalization of the situation; \_Other Organiser[Optional Update Hint Missing](21-optional-update-notice-missing.md), avoid mixing with the original project upgrade/restoration failure.

Test patch for 07 `automatic-required` Failed again after 395.2 seconds: `finalInstalledVersion=3.15.1`♪ But no ♪ `restoredProjects`. Keep with same batch branch `3.14.0` The result is different, and the project recovery after the backstage upgrade has been completed still needs to be repaired separately and cannot be declared to be fully restored with the manual upgrade steering hand in hand.

## Re-install the entrance after unloading with the baseline

Full batch `r3-server-20261011105317614-4a6780` It's... `uninstall` There was also no installation confirmation to the original project. `uninstall.json` Official record CLI Twice. DELETE Confirm completion of: `current.json`/releases cleared, original installationId, configuration, history and user data sentry retention. The original tool is in offline retention and does not have a " Install and Continue " wizard in 30 seconds after clicking on the " Connect " item. Failed video ending frame to keep original message, page display " Need to process / reconnect ", sidebar item is still offline and no installation confirmation appears.

This is the observed lack of re-installation interfaces; It is not possible to assert on the basis of a similar interface that there are exactly the same root causes as the promotion branch. from running log `remote-projects.connectHost OK (32.3ms)` Nor can it be proved that the re-installation was complete. Head back. `r3-server-20261011123601821-eca14c` Confirmed: after failure `current=none` Releases is empty, original tab remoteSessionId For nulla, item offline, dialog is nulla. No silent re-installation took place. No change is made to install the new equipment entrance to circumvent the original project contract. List of evidence:`packages/desktop/.e2e-artifacts/r3-server-20261011105317614-4a6780-uninstall/`.

## Failure to enter the authentication wizard when the original project lacks supporting documentation

Patch 08, Batch `r3-server-20261011143037600-31012b` It's... `projectnavigation` Checks have been made through offline items... smoothing, time-line switching, equipment labeling, project menus and decommissioning of remote project-free entry points. The clip was deliberately not kept. SSH Password, after clicking on connection from the item menu, Host returns explicitly `Connection Profile requires interactive credentials`, but no authentication wizard in 20 seconds, the whole failed in 86.5 seconds.

This is the lack of a handover at the time of the lack of proof, not the loss of evidence: the folder did not have a password in place. A follow-up assertion that the equipment forms are isolated and that there are already downloads has not yet been reached. Current Item Action Direct Call connectHost The path should continue to be handed over to the existing authentication process and not just to the user for unprocessable failures. Operational realization is unchanged.

## Specifications and original failed behaviour

Flying Book Desktop SSH Guide " Remote Version Update " and Master Specification [§6.3](../../architecture/r3-source-server-remote-architecture.md#63-version-compatibility-and-remote-updates-d10) Requires that a protected update be automatically initiated when a visible manual connection is connected, and that the operation be continued without a running task. The original project entry for the original test opens the correct "update" page, but does not automatically initiate the update.

## Run Evidence

- Operational baseline `a13999a28927f629d0c64080a5096cf8b4f23bae`.
- `conversation-session-ssh-remote-version-policy.test.ts`,`manual-required`.
- Batch `r3-server-20261009223735233-3b63ee` and `r3-server-20261009234650716-227ddc`.
- (b) Simulation of Server 3.14.0 by the stand-alone target using the full runtime version of the current round metadata variant; CLI Records of daemon runtime have been condensed to 3.14.0. This is not done with a version string impersonating an old business.
- A/B Opened, no running tasks; Click to connect from the original item B. Host `Source Server 3.14.0 must be upgraded to at least 3.15.0`.
- The original item, directory, is still in place, and the wizard displays "update remote" but the session waiting 180 seconds for B is still empty. The Desktop log does not trigger this operation `source-server-management.updateSource`; After running again, `finalInstalledVersion` Still 3.14.0.

## Determination of the boundary

The original test retained it as the difference between the original project entrance and the automatic contract renewal; Follow-up cause verification is provided in the following section. Do not greenen the "automatic update" assertion by adding a "renewed remote" point to the case. The original return wheel was not changed to business. The fact that back-offices are independently supported by evidence of mandatory updates pending user updates and confirmations does not mean that the original project automatically updates branch approvals.

## Root causes and rehabilitation (2026-10-10)

Restoring Start `6ea1a0e30e8c62c278cb7c948ea936f8ff5b7704`. Wizards, project portals, updated actions and host compatible inspection codes are the same as the original business baseline. `requestRemoteProjectConnection` Could not close temporary folder:%s `initialFailure` (a) Hand it over to the wizard; `acceptInitialFailure` Only set the bug and update button to return, bypass `startRemoteConnection` Automatically updates the logic that already exists in the abnormal branch. (a) The manual connection is automatically updated in version 41 of the guide and in the main specification § 6.3; The rule that ordinary connections fail without automatic retry does not cancel the promotion contract.

Current real dispatcher + Hook probe recovered: same SSH Profile and Upgrade Snapshot, Normal Wizard Auto-Appoint `updateSource(force:false)` One, zero calls from the original project; A little more update button to continue the original directory. The border uses simulation services I/O History is real. SSH Errors, screenshots and session results are not reconciled separately, and no probes are used to replace remote installation evidence.

Fixes the organization that must be updated to the same function of the wizard, where both the original item interface and normal connection error read the Most latest snapshot, and only perform an automatic protected update for remote required status. Following running tasks guard, visible mandatory confirmation, original catalogue intent and existing epoch; The result of cancellation or change of intent does not continue with the old connection, failed to keep the operation entry, and is not compatible with automatic cycle after updating. This is an old, common failure and backstage recovery without adding automatic updates.

```text
Failed to connect to the original project/failed to connect to the normal wizard
  -> Same wizard intent -> Host snapshot confirmation remote required -> updateSource(force=false)
  -> running-task guard: wait for user confirmation; success: only continue the original directory connection once
  -> Cancel / change intention: the old epoch is invalid and the old project will not be restored
```

Validation record:

- Add 9 real dispatcher/ Hook returns, pre-recovered 7 failed, 2 regularly cross-checked; All 27 of the relevant documents were adopted after the restoration. Covers first-time upgrades, status of upgrades required, operational tasks cancelled/confirmed, late after cancellation updates failed, updates failed, updates remain incompatible, recovery, old and common failures.
- `pnpm test:unit:affected --base 6ea1a0e30e8c62c278cb7c948ea936f8ff5b7704`: 370 VITEST files / 4379 examples and 28 Node audits passed without running a single measure.
- Root type checks, E2E Type check, Lint, architecture, fixture, change code format and open source term check passed; lint keeps 81 already-made warnings.
- macOS Electron, independence, Linux arm64. SSH packagings, `desktop-e2e-20261010-version-fix-manual-required-r2` **1/1 PASS**. Click only on original item B connection, real `updateSource` Success, remote end from device 3.14.0, updated to 3.15.0, A/B Keeps the original opinion, directory and gets a new session. Add these two sessions of the session to the original version of the claim and resume the claim in 180 seconds. Build evidence `fresh-stable` The CP source summary is consistent with the restoration work area.
- The first wheel of this plane has no budget for the outer layer with the server. WDIO Default 120 seconds to cut in the prep stage, not yet reconnect to the original item. Run again and press what you already have. `PIXCODE_E2E_MANUAL_REVIEW_HOLD_MS=780000` Configure the outer layer of 15 minutes budget, consistent with the spec budget itself; There has been no relaxation of claims or the addition of business retests.
- `desktop-e2e-20261010-version-fix-{automatic-required,optional,controller-required}-r2` Average of three independent variants **1/1 PASS**: Backstage waits, clicks to update and restore A/B; An optional version is maintained at 3.16.0, the two items are restored and the "later" cross-set is restarted; This machine is too old to indicate only upgrades to the machine, and the remote archive remains the same. The latter two do not appear in the Disktop Management Service Update Successful Log, remote version/product maintained. The original status of the three reused structures remains unchanged `unverified-reused-build`; Also compare all 5282 product summaries with the above `fresh-stable` Build one-by-one comparisons, fully consistent, and verify results to be kept as run-off `version-fix-verification.json`.

Four variants of the current round are retained `manual-review/pending`, does not do manual rectification or CI access. Version input is still the complete current runtime metadata variant and does not claim to validate the original 3.14.0 old business. Run job cancellation/compulsory confirmation and late result covered by real Hook border test, true without running another task SSH (a) Force an update of the scene; Unremoved natives Windows/Linux Desktop host and cell phone replay whole link. Fixes the wizard organization that only adjusts the visible desktop connection, without change Host/Agreement, data migration or continuous/replayable Authority; Roll back to this submission to restore the original waiting button behavior.

## Visible recovery of failed upgrade snapshots (2026-10-10)

`dcf125265e` After introducing automatic handover, add a new snapshot to read if it fails, only empty `upgradeProfileId`, keep old promotion errors; The Update Remote button returns directly due to lack of Profile. Fixes the old upgrade error in the same anomaly branch, displays real reading anomalies and existing "retests" and re-starts the connection and upgrade of the original circuit/director. Continue epoch isolation, without automatic updating with old snapshots and without adding backstage retry.

- (b) The first to replace the normal connection with the original project has failed to return and both have failed before it is repaired; Post-cancellation snapshots are contrasted. Three of the repairs and original Hooks used for example **23/23 PASS**.
- Impact validation (beginning point) `dcf125265e55416eed962a342250b592c0f46461`: **370 Vitast files/ 4382 examples, 28 Node audits adopted**; Eventually. E2E Helper adjusted audit **9/9 PASS**. Type check, E2E Type check, Lint, structure and fixture check passed; lint keeps 81 already-made warnings.
- `r3-server-snapshot-fix-20261010-r2` **1/1 PASS**: Rebuild Desktop End, Real SSH Upgrade the device. Injecting a short snapshot to read the malfunction, the wizard has actual error details and "retest" and has not been updated during the failure; This is the first time that the media has been able to use the Internet to create a new environment. A/B Keeps the original identity and directory and obtains a new session, with a remote final version of 3.15.0. `version-policy.json` Saves the number of refusals (2 times in the current round), buttons, updates the number of calls and the result of the restoration; `snapshot-failure.png` Saves the failed interface.
- The first round of tests rejected only the first non-parametric snapshot request, and hit and sent backstage readings without covering the wizard, which was not valid evidence for repair. The test is changed to read the failure briefly until the wizard has confirmed failure and then resumes reading and validates the user ' s retest; No changes to the operational programme or liberalization of recovery claims.

This validation still uses the current runtime version of the metadata variant and does not prove that the real old version of the business was achieved; We didn't run back to the original. Windows/Linux Desktop host or cell phone play. The mobile phone does not use this desktop visible connection wizard, but it does not use the current desktop connection wizard. Host/The protocol and restoration of the owner remains unchanged.

## 2026-10-12 Current baseline review and rehabilitation of the border

Restoring Start `07c35ed00085b9bb105d07633488951ff02032c2`. The item menu in the original log is still called directly remoteProjectService.connectHost Current RPN-06/§ 2.2 requires that the only wizard be handed over and the directory kept when interaction is required. Yes, Root. dispatcher/The wizard has documented, protected up-to-date and installed confirmation processing, and the menu is not accessible; Direct replacement callback not sufficient: new version only returns active tab, Root old entry unloaded tab/History is going to go straight back. The return of the real Root Hook without tab confirmed this boundary: the authentication/upgrading/installation of the interface and the normal equipment connection were not implemented.

```text
Loaded project → Root reconnect in place → Waiting for processing → Only wizard → Original directory
Unloaded saved project → Host member connectHost → Waiting for processing → Same wizard → Original directory
                                   └─ Ordinary success only restores the device and does not create a new navigation tab.
```

Recommended fixation: Desktop project menu calls for existing Root reconnection portals; Root parsing target from member directory without tab, using existing dispatchers and connectHost. Reread the member before handing over, and the late result after removal/replacement does not open the old wizard. Connection status, proof and physical connection remain host; Do not restore Renderer tab to the project portal authority. Non-desktop path continues to use the original Host connection and does not add a mobile phone wizard.

For background updates, for example, check F5 as follows: cold start-up only resumes active items, and another item in the old compatible list should be opened as required. Unmounted A tab cannot be considered as an update failure; Already running A/B The manual upgrade of attachments still retains the restoration of the claim.

### First round running and further forensics

Batch `r3-server-20261012022109986-c4ed79` Recovery using current baseline plus project entrances, result 5 PASS / 2 FAIL: serverupdate 271.8 seconds, serverupdate-force 268.9 seconds, manual-required 260.0 seconds, snapshot-failure-required 263.3 seconds, automatic-required 270.1 seconds are passed. The latter two failed: projectnavigation does not authenticate the wizard; uninstall clicked installation confirmation, but received source-server-install-required. Arrival installation was not confirmed as successful reloading.

Authenticate the new root cause: SourceServerDirectory.resolveProfileTarget He's missing the usual Error when he's missing the papers. credentials-required (a) Public codes; The real Directory returns first fails and then passes after an error creates the border patch. Root 's text classification is not extended to guessed authentication reasons. Install confirmed real Flow hook verified out confirmSourceServerInstall= true and old wrongs emptied; Next round in Main IPC Only confirm signs and returns are recorded, and no target or evidence is recorded to continue locating the remaining reloading failed.

### Reloading root for review: new recovery cycle reading the old end failure

Round four Main confirmed confirmSourceServerInstall= true, excluded UI/Main Lost confirmation. Round six registry records confirmed route = noull, but there is another line in Souse, recovery = false, failure = true; New connections are then entered into the Canadian Source attributed. The synthesis probe that was previously linked to recovering did not cover the site, and the installation of special sentences and Manager's approved candidate was withdrawn and not included in the final realization.

On-site: project navigation uses metadata lines without passwords; User confirms that the connection is loaded with a password, different from the route key, and remains the same source after handshake. When Manager reissues the physical connection, the old ender starts to walk back to workspace, but... recoveryFailure It's not until the end of all the hang-backs. recoveryReady It has been emptied in its final state. During this period, join canonical owner will throw the last installation waiting error, even though the new installation connection has been established.

```text
old owner: terminal + old failure + no recoveryReady
new physical connection → logical hangback (asynchronous) → new line join → misread old failure
Repair: new physical connection → new recoveryReady, clear old failure → logical hangback → join and other new cycle results
```

Real Registry returns to the scene. agent/password Two circuits, key, same Source and controlled workspace, ready for the same thing before repair. Remote Errors with respect to breaching exhausted. Eventually only call existing when new physics is received by the neural owner beginRecovery, and mark new reporting cycles; Do not add a new installation special, Manager flight field, retry or timeout. Return and next door. Registry/Manager Two documents 120 were adopted. Batch of the final patch `r3-server-20261012042036306-3218d0` It has been activated by real reloading (187.4 seconds), by restoring the guard (177.4 seconds) and by cold initiation (187.1 seconds). Source List SHA-256 Yes. `3da756d09a6a91969782149c7f1d177124e49e5def287fcfde14ed11d56cd85d`. Reload evidence to confirm the installation of ID, Profile, project identity, deployment of sentry and user data retention; The session has been replaced, the original task can continue, and the Host process collection has not increased.

### Final server acceptance

Batch `r3-server-20261012042909750-5eed5a` Reuse the same source list and verified construction above `beb4f93a0a86d3c6f4d0fab7d21188f5838fd7a07248f9eb7162e7d0db5551ae` All six passed. Joint coverage with the previous three groups of seven issues and adjacent recovery/cold starters; No combination of different patches PASS.

| Example                           | Result / Time-consuming |
| --------------------------------- | ----------------------- |
| serverupdate                      | PASS / 256.9 seconds    |
| serverupdate-force                | PASS / 255.3 seconds    |
| uninstall                         | PASS 187.4 seconds      |
| version-manual-required           | PASS / 273.6 seconds    |
| version-snapshot-failure-required | PASS / 231.5 seconds    |
| version-automatic-required        | PASS / 237.5 seconds    |
| projectnavigation                 | PASS / 73.1 seconds     |
| recov                             | PASS / 1774 seconds     |
| coldreconnect                     | PASS 187.1 seconds      |

Cancel Force Updates to Stay SHA/Core; Confirms that it will not be replaced until it has been mandatory. Only one update is called after the flashback, which is being upgraded manually. A/B Two original directories; The cold-start automatic upgrade resumes activity B, A and opens as required. The authentication saver does not need to have a tab to enter the wizard and toggle the device without leaking the password or downloading method of the previous device. The final code matches the file-by-file list of server sources; , and then only the acceptance document is added.

### Local validation and impact boundary

- `pnpm test:unit:affected --base 07c35ed00085b9bb105d07633488951ff02032c2`: 442 Vitast files, 5174 examples and 70 Node checks passed; No full-scale single measurements are running. The previous round of unmodified Web construction tests failed because of the simultaneous occurrence of time overruns, the independent review of 45 passes and the final impact of the tests is fully passed without modification of the timeout or assertion.
- Type check, Lint, structural check passed; Lint has a warning, 0 error and a structure of 0 violations for 208.
- Four changes E2E (a) the inspection of the fixture contract; server-update Keeps the existing upgrade tags not covered by the alarm.
- The version policy scene uses the current runtime version metadata folder, which does not support the data migration of the real old version. Server Runs Overwrite Linux Electron and Real SSH/Docker; Unrevealed birth Windows/macOS Or a cell phone. Non-desktop connection is still active Host, Direct Server's connection and error semantics are maintained by the new return.
- There is no storage format, proof migration or protocol field change. Roll back to this submission so that it can return to its original status; No roll-back user data is required.
