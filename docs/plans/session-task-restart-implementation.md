# Single-task restart implementation plan

## Baseline and confirmed syntax

Starting point: 5b0dbc3ee3. Combined: e2f0897d565907c0c2fd3d43f3681ede11bdb5c4 Achieving norms:[Restart single task](../session-task-restart.md); CLI Interface specification:[Life cycle](../../apps/pixcode-cli/docs/design/v2/session-runtime-lifecycle.md).

(a) The current round follows existing recovery-based contracts that are queued and not automatically re-played; (b) Interact on travel; Faulted does not automatically restart workspace. All work and products are performed in a dedicated development environment without changes to copies of other work.

## Upstream change reconciliations

- App Businesssheets are retired; CLI Continue with single test, App uses real E2E/Browser accepts and does not restore the deleted protocol client list.
- New Architecture workspace-mcp-trust, with session-lifecycle Registered together.
- Remote control RPC The restoration of service route and mobile submission has been repaired and the new interface must enter the same proxy route.
- MCP Trust and configurations are hot updates, session history is restored, and their behaviour is preserved.
- Merge conflicts: architecture-policy (b) Retain both sides of the module; The protocol client test follows upstream deletions.

## Implementation steps

- [x] Pull up the status, analyze and resolve the merger conflict.
- [x] Determine the final semantics and drop the disc spec/Plan.
- [x] By scene first CLI Return and sending E2E Updates case/coverage.
- [x] Achieving life-cycle coherence and a safe end; Rebuild publisher, restore history as a priority.
- [x] Complet the share agreement, Host single job notification, and subscription identity.
- [x] Add task menus and/or reloads, and harmonize service entrances and enforcement doors.
- [x] Type of implementation, Lint, structure, CLI Impact testing, E2E With the actual running check.
- [x] Self-check diff, update final norms and evidence, complete local submission.

## Focus return.

(b) Initialization and restarting cycle waiting; The remnants of the old publisher when the example of the operation does not exist; in-flight (a) Orders and lasting finality; Repeat requests; Late results of closure/starting; Cross workspace, session, desktop/mobile Segregation;(a) The historical framework; Drafts; Model and additional catalogue restoration; Permission to wait; Backstage work; faulted; Don't take the snapshot failure as an example of failure.

## Evidence of execution

Validation date: 2026-10-27. New Interactive E2E Keep pending, without artificial review, not claiming to have turned or accessed the CI.

- Root `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed` Adopted; Add a new 0 to the structure. Lint, keep the upstream alarm.
- CLI `pnpm --dir apps/pixcode-cli typecheck` and `lint` Pass. The latest statusing model/index.ts List of effective but missing inventories; This round is only available. max-lines This precise path is registered by the SIG, and the other rules remain unchanged.
- CLI Bootstrap OrientationVitest: controller, session-execution contract, resident-pool, command-inbox, v4-history-first, v4-cold-resume, session-selection-cold-resume 7 Documents 210 adopted. Overwrites the initialization restart, the existence of the subscriber, the failure to close the isolation, the end of the historical reading, the settlement of old commands, and the restoration of configuration.
- The root project is affected by the test. `5b0dbc3ee3` Select, the official runner skips the full amount according to the warehouse rules because of the large-scale statging merger selection 215/215; This is not recorded as passing the test.
- E2E fixture validates. QUEUED The tag is intentionally not modelled to respond to fixure and must fail if the old queue is replayed; Fixed response is used by the side of the title.
- Format, diff blank check and open-source word check for this change passed.

Two types of validation environment were modified in the operation: packaging completion of the Electron Gallery and the corresponding browser driver; Test a fixture to merge a follow-up request in the same user message after the break. The themeshots use a real pointer to close the model menu without changing the product code to adapt to the test.

Unvalidated range: Windows/macOS Real. SSH Source Server, real cross-line network, UI workspace after a malfunction is injected back to confirm, another task performed in parallel, and separate screens and grid links. Normal and faulty life cycle ownership by CLI Targeted testing validation; Do not equate these single measurements with the corresponding UI accepted and accepted.

Final desktop/cell phone combination E2E Adopted:`desktop-e2e-20261027083213059-p46165-f51b74dc89ecadc4`, 1 group example to cover 3 restarts (desktop menu,/reload, cell phone menu), the same session from 1 to 4. Real running streams are cancelled, waiting lines are cleared; Follow-up request does not contain /reload with discarded input. Desktop drafts and historical reservations are maintained, both clients are restored and can continue to send. The Deep Theme menu and the mobile phone screenshot have been manually visualized.

Rerun command as `pnpm --filter @pixcode/desktop test:e2e -- --spec './test/e2e/conversation-session/runtime/manual-review/pending/conversation-session-runtime-restart.test.ts'`, configure container mode, manual-review and case-local provider fixture; The last time only the cut-off steps were amended, the previous complete construction was repeated and the product logic was not changed. The result and the intercept were kept at the time. `.e2e-artifacts` Don't go to Git. CLI Formatting changes only layouts.

Delivery using a stand-alone status submission and functional submission; Do not send, do not create MR. Final regulation `docs/session-task-restart.md` Yes.

## Reviewing pending release

Forward to the remote end of the release `63b665f46e`, consolidate the version again. Configure network restoration and add a new service/sessionPane import for this function, to be combined and preserved; Two scene documents retained CFG and SLR; Model compacts max-lines Registration follows the new upstream version. No change to the contract for this functional product.

Merge the later root type, lint, structure and CLI Type/lint passed. Checked for exit 137 due to parallel memory occupancy, serial execution completed; There was no relaxation of the checks. The new baseline scope selected 216/216, which is still fully jumped by the official runner. Desktop/cell phone combination after complete re-engineering E2E `desktop-e2e-20261027084424404-p51676-86bb0d680a4b5c5a` Adopted, covering the original three restarts and queues/renewals. Upstream CFG The document content triggers the open source alarm, keeps its contents, and this function does not include the corresponding word entry.

## Review Revision: Start Ownership with AppSlashCommand

Current Round From `aa6fa0729d` Starting, integrating `5ae55cc654`; Two scene files keep the parties ' new chapters. The final contract was first upgraded to functionality spec and CLI Spec, add returns and modify realization.

- [x] Revert cold startup information readlist/ ensureReady Stuck, and stop when the old start is finished, grab the queue and restart.
- [x] Getaway directly using the established life cycle; Initialization is registered prior to start-up information reading, sharing the same completion results. No new management.
- [x] The life-cycle direct activation example, Gateway provides only a repeatable history and independent projection end, removing back-to-back calls and waiting. Restarts to retain operational qualifications while waiting for the old initialization.
- [x] Differentiate the title menu, AppSlashCommand selection, plain text command submission. The panel chooses to retain the body and annexes; Do not add a new rule that prohibits enforcement when searching for token expires.
- [x] CLI Targeted validation and root/CLI/E2E Type, Lint, structure check.
- [x] Rebuild and validate desktop mouse/keypad, cell phone touch screen, text and attachment retention and Plan Come back.
- [x] Update final evidence and self-inspection prior to submission; Publishes along the existing MR branch.

Three additional competitive returns failed before the restoration and passed after the restoration; CLI 10 Documents 230 were adopted, including cold restoration, historical headlines, life cycle, logs, resident pools, execution settlements, orders inbox and exit. And then there's a pointy assertion that after the failed retest, the snapshot back to the body. The project increment selects all 217 specifications from the starting point of the current round, skips the rule, and does not execute the full amount. The root is 174 warrings / 0 errors, CLI For 72 warnings / 0 error; There is no relaxation of the door.

After full reconstruction E2E `desktop-e2e-20261027103341109-p60256-ceec2ba78163072c`:2 Document 4 was adopted without retry. Rebooting combinations is done six times in a row, from source 1 to 7; The desktop title menu, panel mouse/keyboard, plain text/reload, cell panel touch screen and mobile phone running menus are passed. (a) The panel retains the body and the desktop attachment; (b) No increase in user messages and model requests; Canceling, queuing and subsequent renewal are all done. Plan It's... Tab/Enter/Click, retain, narrowscreen and submit the three existing examples for simultaneous adoption. The bottom theme of the desktop and the cell phone screenshot have been checked.

## Work is closed as a whole (2026-10-28)

Survey starting point: 5ab611c07b; Received status bdcc1a838e before release. (a) Scope and contract are set out in both of the above-mentioned spec; The current survey found that the backstage subagent and the old Workflow missing whole was closed, and the dynamic workflow run settment did not wait for an actual cleanup. Before E2E They cannot be covered and their adopted conclusions cannot be followed.

- [x] Let's finish. CLI Barrier returns: subagent front/back/back/SendMessage, closed and independent owner isolated.
- [x] Achieve subagent access closure, cancellation and real execution/final writing in the dry; Unique Child runtime cleanup.
- [x] WordFlow run/resume/The tool entry is closed as a whole with child activity dry.
- [x] A dynamic workwork actor dry, covering run run-over and cleaning is still on the way; Spreading clean-up failed.
- [x] App.close (a) A parallel notification of all downers, pending completion of the ancillary work and tools before releasing the resources; Validation is not late for writing/ waking up.
- [x] Update SLR case/coverage With pending E2E, covering desktop/phone rebooting backstage agents and preserving history; Independent tasks are also tested and shared by owner CLI E2E Authentication.
- [x] Orientation CLI Test, root/CLI/E2E Type, Lint, Structure, Format, Fixture and Actual E2E Authentication.
- [x] Updates final evidence, diff self-inspection, commission, pushes the subsequent branch and creates a connection MR (old!3241 has been merged 2026-10-27).

Could not close temporary folder:%s Permission to wait, Bash, MCP Reference, Browser/Node REPL, autonotify the boundary with Goal as extended by existing tests; Do not hide the competition through fixed sleep or fake terminal.

Confirmed before release!3241 has been merged, so this round creates links MR with a dedicated successor branch. Keep share while accessing status CLI, remote preloading, input predictions and upstream changes to session plan; All three conflicts were added to the file and the content was retained. Single-task closure is still limited to actual owner, not recreate shared CLI. Share CLI E2E Also, cross-mission segregation.

Orientation of the current cycle CLI Returns 25 files / 847 passed on the new baseline, and 1 live projecter file / 8 skips on the current condition. Overwrites five normal sub-agent forms, another owner is running, creates an actor, a real script for old Workflow and a processor clean-up for child, triminal run, amend/close Competition, partial cancellation failures, memory and flow tools, life cycle and cold recovery. Root type checks, CLI Type check (33 items), root/CLI lint and structural check pass; # 173 warnings # 0 error, #CLI 75 warnings / 0 errors. The root engineering increment is used to issue baseline options 0/217, and the non-implementation of the works is used as an example and is not recorded as passed for the engineering test; Pushing the door ban to check additional architecture tools and schema. fixture validates: QUEUED No response is a deliberate configuration to prohibit re-play, bitle fixture is a fixed sideline response.

Maintaining two types of authentication environment failure in operational evidence: parallel inspection of trigger containers OOM, CLI Type/single test terminated; Root tsc output overwrite Host bookle, and then reuse construction leads to Host exit before database startup. Reconstructed to complete after a serial check E2E, does not modify the product or extend the test time. The real script returned and caught late writing the old pipe after the cancellation. EPIPE; Deals with remaining in the host run and waits for the host to request closure.

After complete re-engineering, run `desktop-e2e-20261028034030622-p96108-e06044f1941b97a8` Two combinations. E2E All through. SLR Eight consecutive restarts (generation 1 in 9), with desktop/phone back-office agents cancelled; STCLI Repetition process for other tasks, movement and process exit. A screenshot of the desktop deep theme menu and mobile phone recovery was viewed. Finally, the newly renewed assertion is supplemented by a new version of the "New ansistant response matching the text, waiting for the idle" and avoiding misdirecting the old idle before sending it to a new round. The test is reruned separately and the product binary remains unchanged.

Completing functional charts session-owned-shutdown Retrieving nodes, six code seeds and three relationships. A new cut-off 0 for structural checks and baseline comparisons; The total figure is 4 with faulty edges and is not expanded; There is no environment for codegraph, and the files and symbols for the new torrent are checked by local source code. Unverified Windows/macOS Live, physical, offline, breakscreen and workflow GUI; pending E2E No conversion or access to CI.

After the renewal of the claim, SLR RUN OVER:`desktop-e2e-20261028034551147-p100750-24abd4a9969d2d48` 1/1, re-engineered in full before confirming that new responses were received after desktop and mobile phones were restarted.

## Review Closure Reconstruction

Beginning point: 976 ab7 cb1b. Modify the existing spec and then add the failed return, then verify and add the existing MR.

- [x] Runtme Unifies the signal and the truth; Title/goal type cancels return.
- [x] MCP The connect pool has a connection life cycle, session case is cancelled independently, late registration is prohibited and calls are closed.
- [x] (a) Universal closure/natural release, with initialization failing to end; Successful results are separated from clean-up failures.
- [x] Normal subagent, scriptwork, dynamicwork save unreleased resources instead of historical errors.
- [x] App, there is a waiting list for the actual closure of the dependency chain; After the time has passed, store survives until the dry.
- [x] CLI Return, type/lint/Structure/format, desktop phone restart and share CLI E2E.
- [x] Complete preparation of evidence, self-examination and MR description; Adds to the original branch, does not create parallel MR.

The closing sequence has been closed: close access parallel cancellation of the job real drain release resources / loan rights close the store. Runtme's retirre allows already existing backstage work to be done naturally. Close voluntarily to cancel and share re-tryable resource releases. The final permanence of the backstage tracker was also registered to the established residency ledger to avoid the task status being completed and the release before writing. Workflow Notification Format Conversion to Existing workflow-artifact Module, Tracker to maintain life cycle responsibilities; The content of the notice remains unchanged.

Current round of validation (executed in dedicated development environments):

- There's a failure to return first: Title has not been cancelled, MCP Water interacts with each other, cleans up abnormally over the Child result, closes the vault early after time, and the back stage ends with a release before the end.
- CLI Target 27 / 663 adopted; After notifying logical extraction and adding a new initialization failure scene, 4 files/ 72 are running through.
- CLI Type check 33/33, App type check passed; CLI lint 0 errors / 71 Warnings, App lint 0 errors / 173 Warnings (stock warning).
- Structural check 0 violations; Current branch root increment entry is as test: engineering: affected, select 2 files / 4 to pass.
- fixture check passed; Two of the existing Warnings are headlines for the matcher master request marker, queue marker should not generate model requests.
- SLR01–03/05/06/09: desktop-e2e-20261028044310791-p116682-50c5abe8b4f1cc6f,1/1, complete by current source code. The title requests to be pending before clicking, and the dialogue can continue at both ends after 8 re-starts.
- shared CLI: desktop-e2e-20261028044521734-p118965-9cf426d4f75cd1bc 1, re-construct the same product. This spec path is not matched in the first combination command, is not included in the overlay, and is then individually run by the actual pending path.

A screenshot of the desktop deep theme menu and mobile phone recovery was viewed. Original log, request to leave capture and intercept in the test environment. Run ID is a location information, not a remote archive link; Revertable access to corresponding pending E2E, fixture and above CLI Test. Unverified Windows/macOS Live, physical, offline, breakscreen, workflow GUI; Pending does not automatically correct or add to the CI.

## Browser Release and Presentation Amendment (2026-10-29)

Target baseline is release/v3.17.0 99ef6b1ec8; Updates and returns first, then changes it.

- [x] Browner broker saves verified routes; Close and cancel activity runtime.
- [x] Waiting for the full closure and the failure of dissemination; Successful entries are removed by object identity, failed entries and child binding reservations.
- [x] slash panel display /reload and English description; Delete Above the Input Box starting/stopping Tip, keep doorbars and errors.
- [x] Main jointly holds back education and control scene; The explicit establishment of a refusal to revoke liability is maintained and the unknown result is confirmed by the owner.
- [x] Main closes access, waits for orders in transit and records/CDP Release; Closed barrier quarantine late requests and follow-up examples.
- [x] runtime/subagent/workflow failed close flight can be retryed and no longer return the first rejection permanently.
- [x] CLI/owner/SDK Target 214 adopted; Project worked 334 passed / 2 skinped.
- [x] App / CLI / E2E Type, Lint, structure and fixture check passed. CLI The old Turbo entrance is not available, using root workspace to package typecheck.
- [x] Linux Electron + Touch screen Chromium Synthesis E2E Adopted; The same page is re-claimed, covered by deep themes, mobile phone menus and sub-agents. Evidence and scope are presented in the overlay matrix SLR10–11.

Prior period preflight failed due to the lack of container configuration; The issue of serialization of mobile phone monitors has been corrected. (a) The final construction of a running time when the automatic tailings are over, the resource is shut down and restarted, and the same construction is run back; Interceptions are not confirmed due to time overruns. Maintain as an example pending-review No automatic promotion formal/CI.

## Follow-up review: Umbient and recovery of admission

- [x] Separates the session list from the operation isolation of control scope, and the list of meta corresponds to the actual page.
- [x] Creates an unknown result to keep ID and clean-up responsibility, only clearing failed flight; And retry sharing, closing to prevent re-establishment.
- [x] New returns fail and pass; Main/broker/resident/workflow 80 were adopted. App/CLI/E2E Type, Lint, structure, fixture adopted; Project affected 0/218, no selection, no full run.
- [x] Desktop/cell phone synthesis E2E Adopted; Adds the next actual desktop version of the title. Run evidence for overlay matrix SLR10 Report supplement.

## Commencing attribution and closure complete implementation (2026-10-30)

Based on hotfix/v3.17.2; The workspace, which contains the sub-agent inheritance and patriarchy restoration, is only reused and returned.

1. Pre-facing test: Workspace pass, conflict flight/The destruction of pre-validation, synonyms, old root, illegal parent chains, slow closure of real completion, and the failure of the Goal pause still end.
2. Modify existing schema/SDK/Host/controller/Gateway Activate the connection; Capacity consultation to protect the old CLI; Read-only compatible and without changing the database.
3. Delete the single session to shut down the deadline and separate the dependent end; Logs retain the closure phase and the reasons for it.
4. CLI Orientation tests and real SQLite upgrade reading and writing; Desktop consinouous / replayable cell phone reload, menu, historical return.
5. Type, Lint, structure, affected engineering inspection, E2E; Up-to-date the evidence, submit it and deliver it to the target branch.

Three types of online alerts remain incomplete; This time, the restored code defect does not claim that all released came from the six-second budget.

Completion result:

- [x] (a) The failure to return is resumed and then repaired; Synchronizes the additional closure to test confirmation that it is performed only once.
- [x] CLI Target 9 Document 329 adopted; Project listed 48 file 334 passed / 2 skinped.
- [x] App, CLI(34 questions) and E2E Type check passed; App/CLI I don't have a problem. Structures 0 degrees; Fixture passes with the open source check.
- [x] Final build real Electron + touchscreen Chromium E2E 3/3 Adopted, for details see the overlay matrix current round HF01 / SLR Records.
- [x] Real SQLite with Agent Repeating old root, old child; Opens/resumes without returning to the directory, simulates the old Writer to resume again after writing.

Storage realization and v3.17.1 Same; Compatible authentication duplicates the same store, which is not the same as the old version GUI Binary complete upgrade/downgrade run. No schema, migration or persistent field synonym change this time. Native Windows/macOS..... SSH Not running on this wheel. Initial HF02 Run logs prove instances only projective reading failed because of the failure of the outdated Hook runback claim; The tests have been amended to conform to existing contracts. Single session no longer waits for the budget to be permanent after six seconds, but the resources themselves RPC The failure was to retain isolation and the visible process of restoring exports.

## Start access review repair (2026-11-02, completed)

- Let's finish. CLI Return, re-registration. create/fork/V4 workspace; Create is clearly separated from the rule of durability.
- (a) The identity of the person who joined the old flight without context is verified after completion; Old WSL Pre-inspection is shared with the original atom restoration for precise identification without increasing migration.
- Closure phase 30 seconds to warn of incomplete resources; Capability query as observation and request only timeout not to phase out the shared connection.
- CLI Target 11 378 documents adopted; Roots/CLI Type check, Lint, structure and open source check passed. Project selected 0 for this range without expanding the full run.
- Actual SDK Overtime probe confirmed the connection phase-out event as 0 and subsequent status queries were successful. Original probe development environment, not restored to library as App Business Sheet.
- E2E `desktop-e2e-20261102054133648-p182647-caa0869ba42a5410`: 2 spec / 3 test is fully adopted (Linux Electron, Touchscreen Web), scenes and limitations are shown in the overlay matrix.

The current V4 transport/convention profile transfers path and identity to service, which is the most important source of information available in the country. remoteSessionId Only for selection of connections; UI restarted the same calibre and did not relax the attribution verification for the current round. Not running. SSH And original. WSL/Windows/macOS. Slow closing logs do not provide new recovery buttons; The permanent hang-up will still require a visible reconstruction process or re-opening, and the original restoration button will remain unchanged.
