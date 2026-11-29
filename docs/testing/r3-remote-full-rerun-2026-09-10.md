# R3 Long-range connection full run record (2026-09-10 ~ 09-11)

> Background: R3 Merged code with more changes to remote connection e2e full run (49) case: standard 37 + special 10 + soak 2). Principle: ** The failure of environmental-type fakes must be repaired and eliminated, the real defects of the product must not be concealed, and vice versa must not be miscalculated as test defects. ** For detailed evidence, round by round. `.e2e-artifacts/r3-rerun-20260910/ANALYSIS.md`(§1-§61, summary of which is de-sensitization).

## Means of implementation

- Unique Runner()`run.mjs`): per case stand-alone container + home, FAIL Automatically rerun round; failure to keep containers and home (docker stop filesystem site), successfully cleaned
- Self-rehabilitation master control `recover-all.sh`: Queue round, complete judgement = console `[rec] <case> exit=` Tag (Note: `exit=` Runner process exit code zero,\*\*PASS/FAIL The verdict must be read. results.json , the trap misjudged the striker, § 54
- Environmental threshold (mem_gate, 0911 revision): memory pressure level = NOrmal and recoverable residual 3000MB to open new case (swap used is a single-tone cold page count, recorded only as a log without a gate, §44); 5 memory killers encountered during testing (§43 §44), with main controls running from breakpoints
- All the evidence is injected into the environment variable; the password is allergic (redactText/redactDir; This document does not contain any key material

## Summary of results (historical end, 0911 12:48 full intake)

| Batch                                | Total  | PASS   | FAIL                                   | BLOCKED |
| ------------------------------------ | ------ | ------ | -------------------------------------- | ------- |
| Standard (separate container replay) | 37     | 34     | 3                                      | 0       |
| special(docker/live/systemd/mobile)  | 10     | 7      | 3 (inclusive of 1) BLOCKED)            | 1       |
| soak(reconnect/dual)                 | 2      | 2      | 0                                      | 0       |
| ** Total**                           | **49** | **43** | **6** (of which 1 is actually BLOCKED) | **1**   |

> FAIL 6: r3-install-faults / r3-live-account-provider-team(=BLOCKED)/ r3-provisioning-gui / r3-settings-scopes / r3-terminal / ssh-remote-project-conversation-scope.(b) Historical last resort; Of these, 2 were identified as product defects and 2 were tested as deficiencies (see table 2). r3-install-faults, ssh-remote-project-conversation-scope We're running again. PASS), 1 product suspected (terminal), 1 environmental material disabled (BLOCKED).

Soak Case closed: soak-reconnect 50 Rounds of green; soak-dual 56 Full green (five-minute fixed wheel) - Two-way double-heavy reconciliation of desktop/phones 0 missing, grid-breaking restored 18 full-over, no leak. ** Product side zero defects, all root causes being test code deficiencies**DOM Virtual reconciliation model modified, § 55).

## FAIL Root Classification

### i. Product defects (conclusion, maintenance) FAIL (Book item)

| case                | Deficiencies                                                                                                    | Evidence                                                                                    | Section of analysis |
| ------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------- |
| r3-provisioning-gui | Synchronising folder failed:%s%s RPC, Provisioning light blocking contact; Recovered, 0911 16:15 Full run. PASS | The real connection between the probe and GUI Run again. See the restoration records below. | §19/§25             |
| r3-settings-scopes  | scope select user to create antent, file to a remote home (attribution ambiguity/write)                         | Keep the container real hammer file at a remote end                                         | §42                 |

> Follow-up status: `r3-settings-scopes` Original defects established, 2026-09-11 repaired GUI Return PASS See the record of the review at the end of the present document. The above table and the 49 case summary retain the historical calibre.

### II. Product defects (suspect, status, maintenance) FAIL)

| case                                | Suspect                                                                                                                                                                                                                                                                                              | Section of analysis |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| r3-terminal                         | Remote Terminal PTY Data stream intermittent (output 45s zero data / input echo 32s complete failure, two rounds each); SSH Level excluded; Suspected surrender 6a1de7485c / 9b56031ac2 / 13c82d12e1                                                                                                 | §57                 |
| r3-uninstall(Guidance section)      | Unmounted error reporting guide "Re-identify identity in connection management" while connection management actually only re-installed and connected to the portal - ** the guidance file is not consistent with the actual entry**                                                                  | §56                 |
| r3-uninstall(repeated silent crowd) | Unmount the last three UI reconnected paths all silently locked to death: 2 Device line attach silently (§52)3 "Re-install and connect" to click-clicked directory fast-choice panel, line constant disabled, Main side zero-link action 10min (§58 forensics: 12:05:40-12:15:52 main process blank) | §52/§53/§58         |

### III. BLOCKED(Inefficientness of environmental materials, non-product issues)

| case                          | Reason                  | Disposal                                 |
| ----------------------------- | ----------------------- | ---------------------------------------- |
| r3-live-account-provider-team | Live certificate lapsed | Rerun after re-entry on this machine app |

### IV. Test defects (recovered, complete) PASS)

| case                                  | Original deficiency                                                                                                                                                                                                                | Rehabilitation                                                                                                                                                           | Status                        |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------- |
| r3-install-faults                     | Fault damage x 64 package but target is ARM64; B Repetition session online is not verified                                                                                                                                         | Selecting packages according to each target structure and recovering them; B Visible Disconnect and Cutback Local Drafts                                                 | **PASS(0911 14:43: Runback)** |
| ssh-remote-project-conversation-scope | The first conversion connection leaking wizard embedded installation confirmation; § 26/ § 40 Product attribution cancelled before the original log expired before the project scene was executed                                  | First call public. waitForSSHDirectoryStep Keep it that way. conversation/project Isolation claims.                                                                      | **PASS(0911 16:32 repeat)**   |
| r3-uninstall(Operational assertion)   | Full new packagings unloaded if branch cannot enter; identity change contracts do not follow product processes; seven-part card catalogue fast selection panel (product silent defects)                                            | Eight-part version: initial load unmount reconciliation silent forensic sampling removal of all connections complete new front-line reload installationId The assertion. | **PASS(round 36)**            |
| r3-subagent                           | angent process cwd filter calibration (cwd is daemon home /home/dev, § 59 to take the confirmed hammer)                                                                                                                            | Claim args matches existential calibre (1), cwd stays facts observation                                                                                                  | **PASS(round 37)**            |
| r3-ui-pairwise                        | § 32 Installation of a confirmation hanger in the same section (bundory catch misincorporated)                                                                                                                                     | waitForSSHConversation Plug in waitForSSHDirectoryStep                                                                                                                   | **PASS(round 38)**            |
| ssh-remote-provisioning-ready         | § 32 Same paragraph (90s) waitUntil Only recognize ConfirmDialog cannot reach inline button) §60: model-selection Contract was awarded provider-refactor-m2(b10e5e5d80) Removed as a whole, local/distant end provider_config.json | submit after plug waitForSSHDirectoryStep; at remote + local reconciliation provider_config existential (content containing supporting evidence, dissensitisation)       | **PASS(round 42)**            |

## Test side deposition (methodology)

1. **spec Validation**: esbuild single file waitForWorkspaceApp Accident § 56; must `tsc --noEmit --ignoreConfig` + grep `TS2305|TS2724|does not provide`
2. **wdio loader time series**: workingrker read on startup spec/helper, the old version --spec changes must confirm the next wdio start time later than the set time (§55 actual)
3. **DOM Virtual reconciliations**: full-end reconciliations expire at high times; round-to-round reconciliations (marks sent must be at the bottom of windows) + wait-to-see (toleration of re-mounting of off-grid wheels) are the correct pattern (§55)
4. ** Master exit= trap**: Completed mark value exit is runner process code constant 0, PASS/FAIL It has to be read. results.json(§ 54 Notes)
5. ** Deletor mode**: etc. `[rec] <case> exit=`(until grep-q, no use) `grep -c` Count Comparison - zsh Zero Match `$()` Catch double-line integer to die) results.json status → FAIL To delete the mark master weight schedule; PASS Freeze; demarking ** Rewrite full ** (open w + replace, inode, tail monitoring not lost; r+ seek writing in-situ is not reliable, §59 attachment)
6. **FAIL On-site reserved**: wdio.conf `onComplete` Deleted unconditionally, changed `exitCode!==0 && PIXCODE_E2E_KEEP_HOME_ON_FAIL=1` retained (§47)
7. **ssh2 noise**: REQUEST_FAILURE Following keepalive ping is sshd rejecting global request, harmless, without miscalculation of connection failure (§57)

## Environmental side-repair history (false failure elimination)

- mem_gate: swap > 7500MB Pause the rotation and eliminate the memory serial killing (5 times, § 43 § 44)
- ♪ Docker exec-i CLI Unmount confirmation (stdin cunk, SSSH Exec channel will swallow early, §51)
- Packaging x 64 Simulation Start Slow probe/Install waiting window eased; test directory migration noexec environment fit (install-environment Three case)
- swap high slot (19:0)x/01:5x) All failed reruns verified, not used as a qualitative basis

## Product defects: list of issues (recommendation)

1. Remote access silence needs to be verified by root cause: §19 has been identified and repaired to the bottom RPC The lack of access has resulted in the release of the Provisioning barrier; I can't go back to it. openRemoteConversationWorkspace.§ 26/ § 40 Product line set off: Actual not implemented to project scenario, full runback after confirmation test correction PASS.§ 52, § 53 preserves their respective evidence and does not combine the causes of UI symptoms similar to those of UI.
2. Unmounted UI Reconnected Path Silent Inactivation Group: § 56 (inconsistent with entry) § 58 (Re-installed and Connected) Clicked Zero Connection Action, Main side 10min blank forensics)
3. Unload the installation of the Zimmerca dead item: §35 has been contradicted by the original successful log and can be reviewed below
4. Scope attributed error: §42 ("User" scope to remote home)
5. Remote Terminal PTY Data stream intermittent: § 57 (suspect, suspect submission list)

## r3-install-faults Review and testing of amendments (2026-09-11)

Conclusion: The original "Build installation failed Zimmerka death" was a miscarriage of justice. Spec code damage linux-x64 The bag, the ronner, uses it. linux/arm64 Containers; run.log:6081 The records are well uploaded. ARM64 Package, 8953 Records remote-connected,9239 Records workspace-context-bound 9413 is. dialog-gone. df13428b is a pre-facing B control device, not a semi-registered device left behind by failure; Remotely sensed batches cannot replace the connection result.

See amended contract. `r3-remote-automation-case-matrix.md` It's... BLD-04/06 Supplement: Select the package per remote structure, re-introduce it, maintain strict failure and install reconciliation claims. Add a new run found B is still on line and will repeat the session and skip the installation check; Tests have been completed by disconnecting the device menu and waiting for the same prefix to exit. Disconnected and visible cuts back to the local draft. **2026-09-11 14:42:13-14:43:49 (Beijing Time) Complete GUI E2E PASS**, test body 66.984s, History 49 case results remain original records.

Validation: new fixture returns and real resultr single measure 14/14 passed; Current modified Focus TypeScript Check, architecture: check(0 violation), oxfmt, lint(0 errors;59 existing warnings) passed. `pnpm typecheck` and `pnpm --filter @pixcode/desktop typecheck:e2e` Implemented but available `r3-docker-transport.test.ts:72–74` and `r3-live-zapi.test.ts:61–64` 7 places ProviderAccessConfig/nullability Type error blocking; No changes will be made to these two documents at this time.

Full new evidence: `packages/desktop/.e2e-artifacts/r3-install-faults-fix-final-20260911/cases/r3-install-faults/` It's... result.json, test-results.ndjson(endnotes passed=true)install-faults.json, install-cancel.json. Four Aces, all broken. error/none/null; B. Faults are clearly reported and SHA No change; After Cancel none/null; All Host reconciliations are single Local Host. Final restoration of package installation SHA In line with A corresponding description, the project opens successfully.

Validation scope: macOS Arm64 Desktop two Linux arm64 packagings; x64/Darwin Selective packages are individually measured and not declared true for these platforms GUI Authentication. Validation based on current working area (including existing E2E Helper modified). This time, only tests and documents, and no changes in products. remote/session State logic.

## r3-settings-scopes Rehabilitation and return (2026-09-11)

Original § 42 is a real product defect: Subagents selected User to inherit active remote workspace path/identity, leads to the user configuration writing to remote home. (a) Fixing normal User base host service at Subagents scope target, with the initialization of plugins using only available in-house workspace; User saves refreshing existing sub-intelligence context with service ability, avoids remote activation or absence of workspace defaulting, and protects uncompleted remote loading. Remote Workspace And the visible source User continues to use their services. Model Provider Proviging, Host Popping and desktoop continuous/ mobile replayable links remain unchanged.

The test first observed 4 associated failures before verifying the repair; The new race has also led to a claim of failure. Finally relevant single test 107/107 Passed, includes User/Remote and same path scope, offline and inorganic workspace, visible source injection and trans-altority cache. E2E Select a workspace with the same name, and check the files at the same time as the remote; The remote review default is a workspace, and the wrong caliber of "select the last default to pretend to be a remote User" has been removed. A visible source User GUI The reading and writing of the entrance and other settings are not included in the current pass.

** The final reality GUI E2E PASS: 2026-09-11 15:18:44–15:20:34 (Beijing time)** Independent home / Linux arm64, macOS Arm64 Desktop Rebuild; The User file owner exists, remote file is empty, conversion file is only available at a remote end backing workspace, project file is only available at a remote end, this machine user/project There are no remote items with the same name file, and the window has no change in the reconciliation. The first repairs have been made. PASS; The final round covered the version of the cache code after its consolidation.

Authentication:`pnpm architecture:check --changed` 0 violation;`pnpm lint` Change files oxfmt and diff check passed; `pnpm exec tsc -b packages/ui` Focus with this case E2E Type checked through. `pnpm typecheck` And Desktop `typecheck:e2e` All implemented, still available `r3-docker-transport.test.ts:72–74` and `r3-live-zapi.test.ts:61–64` 7 places ProviderAccessConfig/nullability There was an error in blocking and no change in the two documents was made this time.

Final evidence: `packages/desktop/.e2e-artifacts/r3-settings-scopes-fix-final-20260911/`, include `verification.md`, check logs and `cases/r3-settings-scopes/` It's... `result.json`,`settings-scopes.json` and `test-results.ndjson`. Original failure containers and history reports are not covered. Not running. Windows/Linux Desktop, cell phone and all the theme groups; This UI change does not involve styles or scripts, and continues to consume existing service injections across the spectrum.

## r3-provisioning-gui Root repairs and runback (2026-09-11)

Conclusion: original product defects established and completed after repair GUI E2E PASS. Gin is... `ServerRemoteConnection` Physical connection life cycle: closed only socket/agent No dissose ChannelClit, synchronous interruption of meeting to make old RPC Permanent Pending, Main Environment Lane cannot be finished, subsequent connection is being made initialSync (c) The release of barriers to blockage; This example is not yet in place openRemoteConversationWorkspace.

The repairs are owned by the connection. RPC Client and protocol, active disconnect, socket close/error, release of the cyborg, etc. when handshake fails, re-synchronizes the old synchronised failure and re-linking processes; Do not add time delay or retry, and do not bypass the first synchronized barrier. See Codex. `../remote/provider-provisioning.md` "Physical connection shut down and synchronized request closing".

Test pre-jury and repair: add WebSocket/Duplex x. Active disconnection/reverse closure of a total of 4 real network re-entry, all failed before repair and all passed after repair; Overrides the new Environment sync, late response, repeated release and call after close when the old response does not return. Connection, Source Autorehabilitation, Main Attachment, Cell Phone shared-host/relay With Bottom RPC Total of 179 tests passed.

Full GUI The first round is synchronized with the latest configuration through the project/conversion, which then exposes pre-test defects that were masked by the old fault: B-05 Cut to temporary in task A Provider , and then delete the Provider, cause A to renew the selection to lapse. The evidence wheel. `resumedModelConfig` It's... provider/model/thought It's empty. Test to New First B-05 The draft is retouched, and the final visible validation A still holds the original model and reflection slot. Also delete completed sentence restricted to supplier navigation: full page name cannot override successful deletion RPC Reconciliation with remote files. All business assertions are retained.

**2026-09-11 16:14:13-16:15:45 (Beijing Time) Complete GUI PASS**.facts: initialContainsSeeded, onlineSave, b05ExistingAgentRefresh, deletePropagated, offlineEditsNotSyncedWhileOffline, afterReconnectHasBothOfflineEdits Adopt them all; project/conversation Resume both and session is different, the original task is selected as lifecycle model/disabled and successfully completed the rollover. Evidence:`packages/desktop/.e2e-artifacts/r3-provisioning-fix-verified-20260911/cases/r3-provisioning-gui/`. First fix validate to rebuild the current Desktop source code, then adjust only E2E repeats the same construction; Historical Failure Saved in Independent Directory, Original 49 case results.json Not covered.

Authentication: Host/Main Passed with additional focus type tests for life-cycle tests; Lint 0 officers (59 old warrings), artchitecure 0 plans. `pnpm typecheck` and `pnpm --filter @pixcode/desktop typecheck:e2e` Implemented, still in place r3-docker-transport:72–74, r3-live-zapi:61–64 There are seven types of bugs blocking. Not here. Windows/WSL The real thing's reruning; Cell phone boundary by shared-host/relay Focus test coverage, cell phone not executed GUI.

Auto-restoration of additional measurements: `r3-transport-loss` On the same repair building PASS, overwrites after the breakup A/B The same group changed, the remote mission continued, and the mission blocked the restoration of the interlocking line, and the sentry carried out only once. Before and after the example is used permissionDialogId Samples are null and cannot be used to prove the continuity of the requested ID. Evidence:`packages/desktop/.e2e-artifacts/r3-provisioning-fix-verified-20260911/cases/r3-transport-loss/`.

## ssh-remote-project-conversation-scope Review and testing of amendments (2026-09-11)

Conclusion: Qualification of § 26/ § 40 "project point conversion portal silent" product. Failed stacks of the original four run logs are stopped in line 55 of unmodified spec, the initial conversion; Project and mission +, line 64-74, respectively, have not been implemented. Last round, 1201 rounds. `dialogOpen=true`, with §40 `false` (a) The opposite description; The project history is empty and cannot prove loss of history.

Tested. `waitForRemoteConversationTab` Only the old ConfirmDialog, missed. SSH Embedded " Install and continue " in the Wizard. Start with the original round query script in the history log with the current real connective step component: confirm that the button was not clicked and status maintained dialogOpen=true/tabs=[]; Public helper has access to the English and Chinese contrasts, 3/3 of which are passed. \_Other Organiser `connectSSHConversation` Called after surrender already `waitForSSHDirectoryStep` processing installation/frontier confirmation, re-execution identity/session/Activate the assertion; Not relaxed project/conversation Independent session or single Host contract, without modification of product code.

**2026-09-11:31:12-16:32:14 (Beijing Time) complete GUI E2E PASS**, test body 26.505s, no retry. New Linux arm64 container, home, based on `9267b534287a1248a32dfb03feeea0e9d3cf9fff` Workspace Rebuilds Desktop. run.log:4324 Record embedded installation button, 7600 records wizard closed; Then project completed with the new conversion attachment bind, formerly independent remoteSessionId, currently activate tab, Windows Host unaltered claims are all passed.

The new evidence is... `packages/desktop/.e2e-artifacts/r3-project-conversation-fix-20260911/` It's... verification.md and `cases/ssh-remote-project-conversation-scope/` Down result.json, test-results.ndjson, run.log. Original failure log, container and 49 case results.json Reservations. History application bundle cleaned and unrecorded SHA This time, only the above-mentioned current working area has been certified; The historical failure phase is checked with the original scripts and stacks retained.

Authentication: fixture check, focus E2E Type check, oxfmt, artchitecture (0 assistance), lint (0 officers, 59 established warnings) passed. `pnpm typecheck` With Desktop `typecheck:e2e` Implemented, remaining unchanged r3-docker-transport:72–74, r3-live-zapi:61–64 There are 7 types of bugs blocking. Not running. Windows/Linux Desktop or cell phone GUI; This time, only the pre-test is being fixed. desktop-continuous With a cell phone. shared-host/replayable The products remain the same.
