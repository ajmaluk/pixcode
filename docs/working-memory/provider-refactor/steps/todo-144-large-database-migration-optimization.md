# Todo 144: Database startup protection ((SQL optimization has been removed)

> The subsequent execution has been moved to [Todo 145: Get into the pre-unified preparationdatabase of PixCode](./todo-145-global-database-startup-loading.md). This article only retains the first implementation trace; workspace loading and Host deferral are no longer current options.

> state: Range adjustment; 2026-09-14 user cancel SQL optimization, before full screen loading is started to be redesigned. Priority: P 0 The first is the "Greatest Day of the Year". The main line of the project is `hotfix/3.12.2`, `16c3f15c3f`. Current authorization: 2026-09-14 users "start execution", implement and isolate databaseverify; performance measurements of 20 GB are still pending. 2026-09-14

## The latest range and execution lists (priority to historyrecord below)

Users consider that existing optimization does not solve critical peak memory problems, and decide that the hotfix is not a migration SQL optimization, nor will it continue to implement batch.

- [x] delete 0020 / 0022 Optimize SQL and run a whitelist, runner directly execute the frozen SQL.
- [x] delete the optimized proprietary scan program test, keep the original SQL execution, book compatible, user modification and failure rollback regression.
- [x] remove version and implement fingerprint field, retaining only the existing migration checksum; do not change the original SQL, ID, ledger or database structure.
- [x] Verifysync/async starts the original SQL;continueverify, state flush, ready, crash and restore after submitting.
- [x] The preparationcurrentdraft MR is available with veriyrecord, and the current submission pushes the update; do not use the history optimization test as evidence of current performance.
- [ ] The button in the PixCode front full-screen loading pad is redesigned to start the entry point. The existing workspace access restriction does not meet the target and cannot be marked as completed.

This withdrawal only reduces execution implementation, does not reset branches, does not remove independent Provider JSON protection, and does not modify user databases. SQLite/continue accounts have the only migration fact; Host/UI only observes the stages. The following is a first-round implementation trace, in which SQL optimization and its veriyresult have been removed from delivery.

### This time, withdraw Verify

- First, add the actual assert of the original SQL execution, withdraw the previous failure (0020 / 0022 is replaced), and withdraw after approval.
- Storage, freeze original migration with sync/async runner, real lock and crash restore: 4 file 55 case passed; old migration and old Reader regression: 5 file 46 case passed.
- Host protocol and access: 2 file 15 case passed; bootstrap Writable flush: 1 file 1 case passed.
- `pnpm typecheck`, CLI adapters/bootstrap typecheck, `pnpm lint` (42 has already been warned, `pnpm architecture:check --changed` error) and 0 (0 violation) are passed.
- bootstrap first testloading old adapters/dist, because old execution fingerprints did not match the new schema failure; rebuild adapters passed the same test, without producing code bottom.
- The original migrations.ts is empty with the migrations/ relative hotfix target branch diff; no modification of the user database, no database performance measurement or UI E 2 E.
- dep:refs Unloading CLI adapters project; delete boundaries based on warehouse full text referencescan with CLI/cross-pack type check, not claiming language service confirm zero reference.

## The first round of implementation history (revised coverage)

## This is a hotfix decision.

After discussing the initial change in the scale of the Host, the 2026-09-14 user confirms the session library range continuous:

- This time: SQL optimization, locking, waiting, launch notifications, business request access and loading of the `db.sqlite` session library.
- The following is the full text of the following: [Host tasks-index Initial visibility](./host-tasks-index-startup-followup.md). This time it does not change its initialization thread, transaction or service release order.
- 20 GB performance measurements, Windows/macOS authentication and release-grade rollout are still recorded separately, without isolated libraries testing replacing them.

## 1. Background and target

Some users have gradual rolloutupgrade, while others have not migrated; the historyysessiondatabase may reach 20 GB. Current 0020 performs three JSON conditions UPDATE for part, 0022 corrects the history user message ranking with the object associated with the repair, there is space to reduce the scan and middle result. Databasemigration is also in the process of launching the transaction, and may be in a conflict with other Agent's 5 second lock waiting for the normal 3 minutes request timeout and process recycling protocol.

target: the same hotfix compatible with users who have completed and uncompleted migration, reducing the cost of large desktop processing and allowing users to enter the workspace on which they depend after the actual migration is completed. The scanning, time-consuming and memory analysis of 20 GB is currently only static estimates, not as a performance result or through thresholds.

The following is a list of articles related to:

- [Full boot access, protocol, error and cross-end program](../../../desktop/database-migration-startup-gate-plan.md)
- [Todo 109: Database migration and back-readability](./todo-109-database-migration-consolidation-and-rollback-readability.md)
- [SQLite Multi-Agent concurrency startup contract](../../../superpowers/specs/2026-07-15-sqlite-concurrent-agent-startup-design.md)
- [Chat configuration waiting to be isolated](../../../performance/session-config-blocking-hotfix.md): No re-introduction of the remote configuration dependence option in the boot access lock.

## 2. Implementing the list

### A. First fixed semantics and test

- [x] Check the latest branch `dc1026894d`, 0020, 0022 freeze definitions and config.storage.sessionDbPath path source.
- [ ] Release Review: Implementation of the contract to transfer database owner review. No schema changes, no trigger "modify database structure must sync" conditions; no contact with others.
- [x] First, build a differential test to freeze old SQL and candidate new implementations, and then optimize.
- [x] It covers new libraries, unmigration, already-migration, partial ledgers, failure rolls, back-up and upgrades of old versions.
- [x] Fixed JSON null/missing, unknown field, obviously empty selection, bad JSON, same ranking value, old backfield and user modified assert.

### B. P 0: Part of 0020 Scanned three times

- [x] FromModel, toModel, to subtask.model conversion merges into a candidate scan.
- [x] Timeline/model_change is the same line that deals with from/to; the subtask is converted by its own rule.
- [x] Make sure to keep the trigger conditions for each field, not to write unmatched lines, and not to turn the missing field unconditionally to null.
- [x] Preserves all old members, unknown members, authenticity, attachmentreference, line ID and timefield.
- [x] The verification of the execution plan does reduce the part scan, rather than just repeating the scan after the three SQL segments are embedded in the CTE.

```text
current: scan part → fromscan part → toscan part → subtask.model
target: scan part → Conversion by type and field conditions → Each match is updated once
```

### C. P 0: 0022 narrowed the scope of the historyquery

- [x] First, select the candidate session_entry/session that meets the original rule, and the candidate ends in a blank.
- [x] Select candidate sessions in the ranking input, or use the candidate session-driven index query to get the latest user messages.
- [x] Keep the current user message in the order of the checkmodel/level order; cannot be changed to look for an earlier valid level.
- [x] Keep the original sequence, time_created, roid and parallel rules.
- [x] The user has not modified the model and the model is consistent with the original string migration, and no correction is not relevant to the session.

### D. P 1: message conversion with middle result

- [x] Evaluate two UPDATE mergescan of 0020 user/assistant messages, keeping two types of trigger conditions and results.
- [x] Assessment rankings: 0020 removed `message.*`, only carrying session_id/time/data; 0022 was changed to indexquery. The 0020 pure ID ranking return table remains as a follow-up performance comparison, and has not been declared to be achieved.
- [x] Priority is given to indexing; the cost of building, disk space and lock use, not defaultnew, are taken into account when adding larger indexes.
- [x] The number of calls to SQL functions is not directly expressed as the JSON total parsing number; the results are later confirmed by execution of the plan and measurement.

### E.P 0: gradual rollout compatible with execution of contracts

- [x] Keep the original migration ID, original SQL definition, original checksum and ledger format; the history definition is not modified.
- [x] Review and implement the clear whitelist optimization executor / executionRevision as an auditable execution implementation of the same frozen semantics.
- [x] The already recorded item still jumps to the original checksum validation; only the unexecuted item enters the optimization implementation.
- [x] Optimize the implementation of transactions with the account; not write success in advance, not delete accounts, not skip checksum error.
- [x] Keep the original migration order and skip-by-step behavior; only missing items are dealt with when there are partial accounts.
- [x] The newly implemented error/roll behaviour must also be equivalent; the old checksum cannot be filled in only after the normal result has been compared.
- [x] The original version of Reader/binary verify is freeze-back readable, upgrades are not relocated or re-use user-free settings.

```text
Migration completed → Validation of the original checksum → Jump over the big scan
Unfinished Migration → Equality Optimization → Data submitted to Migration Record and Transactions
Failure to execute   → Back to the drawing board → Next time, it's a real account retry.
```

### F. P 0: Supported to start protection

- [x] The full program is to create a checking / waiting_for_lock / migrating / committing / ready / failed state.
- [x] Repeat existing Agent, which sends strict type of startup notification before database operations are ready, and prohibit parsing stderr as a state protocol.
- [x] Host provides snapshots and subscriptions with attempt/generation/sequence, Root shows real stages with time spent, and does not display false percentages.
- [x] SQLite remains the only migration coordinator; recheck accounts after the lock is obtained, preventing the host/UI from holding a second migration lock.
- [x] Migration locks are distinguished from normal request timeout; normal business requests are not sent during migration, and watchdog recalls are prevented from leading to repeated migration.
- [x] The service layer prevents the session, history, wiki, scheduler/bot from accessing the dependent database in advance; it cannot only cover the UI.
- [x] Data preparation is not dependent on account, key, privilege or remote configuration; different physical libraries remain independent.
- [x] Complete the static review of the Host sync initialization; user confirm the transfer to the subsequent task, this loading does not cover the tasks-index initialization prior to the service release.
- [ ] Multi-window coverage, independent CLI, SSH/WSL/Docker, Web; mobile phones use shared-host, no runtime, and no continuous/replayable.
- [ ] Review specific waiting budgets, withdrawals and error retrypolicy; failure to maintain databases, not build an empty database, not delete WAL/SHM.

## 3. Acceptance and evidence

- [x] Difference: Old/new implementation of final line semantics, old field, sequence, time series, ledger and error roll back in line.
- [x] concurrency: The waiters can still complete the lock after more than the old 5 seconds; the same library is moved only once; the different libraries do not block each other.
- [ ] lifecycle: COMMIT before crash, COMMIT after loss notification, root reload, phone reconnection, delay to old ready correct processing.
- [x] Gradual rollout: No user re-scan, no subsequent changes covered; first time the partial upgrade was performed correctly; original checksum error still shows a failure.
- [ ] E 2 E: First confirm the complete program DBSTART-01 18 case, and enter the pending, record UI/protocol/DB evidence in the e-case-life cycle according to e 2.
- [ ] Performance: 20 GB isolated, with different table volume distributions and super-large single lines; contrasting scan/ execution, schedule time, peak RSS, WAL/ temporary space, and lock time.
- [ ] Platform: Windows/macOS/Linux, and deep-thinking themes, Chinese, mobile phone viewpoints; projects that cannot be verified are clearly listed.
- [ ] Mechanical check:typecheck,lint,architecture:check, related differential/multiprocess/protocoltest has been passed; E 2 E type check has been passed, but the desktop run is blocked by the current environment and cannot be scored overall passing.

## 4. Release and rollback

- [ ] The package button has migrated → unmoved library → unmoved library → Multi-process/remote file is gradually rollout, observing failure rates and resource expenditure respectively.
- [ ] The optimization of the execution branch can be reversed to freeze-old implementation; migrations that have been submitted do not run backwards, and the risk of old performance must be written down.
- [x] Normal business timeout is not generally relaxed by upgrade policies; no modification of task owner/lease,CommandInbox or replay boundaries.
- [ ] submit and MR separate list SQL optimization, execution contracts, launch UI/protocol and platformverify; and the range of protection patches with Provider JSON read.

Not done in Todo: COMMIT batch, back-end semi-migration format, every read relocation while running, unconditional full library backup, unknown data cleaning or direct modification of the user's real database. The completion standard is data-compatible, with evidence of the cost of first migration and the launch experience; only loading or single migration is considered to be a final success, not completed.

## 5. 2026-09-14 Implemented with veriyrecord

The code is landed and, at the request of the user, is submitted to the independent branch with draft MR;E 2 E and release acceptance not marked Todo completed before completion.

| Levels                              | Evidence has been found                                                                                                                                                                                      | Limitations                                                                           |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| Old and new SQL differentials       | `optimized-migrations.test.ts` 16 single case; complete line with JSON bytes, ledgers, rolls, unknown fields, custom trigger; EXPLAIN verify part Single scan with candidate sessionindexquery               | Isolated libraries; does not represent 20 GB peak memory or time consuming            |
| Coordination of migration           | `async-migration-startup.test.ts` 4 individual case, real write lock maintains 5.1 seconds; same/disambiguation library, overbudget and error roll back                                                      | Unchecked differences between the database and operating system                       |
| The first is the storageregression. | `session-store.test.ts` 44 individual case with duplicate dual process start; the old Selection/Reasoning/Provider migration and the old version of the actual Reader 5 file 52 individual case pass through | Returns evidence using frozen old Reader, not running the full old version of the GUI |
| The crashes restore                 | `migration-crash-recovery.test.ts` 2 A real sub-process case; COMMIT before SIGKILL after relocation, COMMIT after notification of loss and non-movement                                                     | current Linux                                                                         |
| State notification and log          | `bootstrap/tests/storage-startup.test.ts` 1 individual case; true Writable flush barrier, strict schema, attempt/databaseId/sequence and diagnostic synonyms                                                 | statelog is generated in stages, with no SQL log in stages                            |
| Host and UI                         | The latest focus on 6 file 59 is the case of: protocolrequest timing, process management, access blocking, hook, switching generation/mobile observation, root remote subscription boundaries                | The real relay of the phone/SSH/WSL/Docker is still in the process of being regressed |
| E2E                                 | pending new `conversation-session-database-startup.test.ts`, real old library + write lock + pagerefresh + verify data after release                                                                         | Verify, not yet officially covered                                                    |

Implementation budget: built-in new version Agent first notifies 30 seconds; SQLite external write lock total waiting for 60 minutes, single native busy 25 ms, async backward 10 200 ms; long SQL plus automatic timeout kill process, 10 minute display time-consuming prompt. The restore operating time is 5 second busy timeout, normal RPC original timeout is unchanged. Custom Agents are still compatible with the old path; new semantics are enabled after the legitimate boot is received.

Keep the original compatible behavior of unknown IDs in the history ledger, only the checksum of validationcurrent known IDs; there is no rule for failure in the hotfix new file to encounter a future ID. When there is a non-standard trigger, the freezer SQL is executed; the two known AFTER INSERT sequence trigger in the original 0015 are not affected by the merge UPDATE.

Diagnostic environment: Initially desktop E 2 E was missing from the `/usr/bin/xkbcomp` server before sessioncreate in the browser. Decompressed to `/tmp`; not modified system installation or user real configuration. The following results are based on E 2 E product.

### The current environment is finally being reviewed.

- Added real subprocess regressiondiscovery and repair: When the old startup request is cleared, even pending RPC for 0, migration cannot enter idle recovery. `pixcodeAgentProcessManager.test.ts` 40 individual case passed; ready after restore original vacuum pump policy.
- The latest session library/crash/boot notification focus runs: 5 file 67 individual case is passed; App access focus 6 file previously 59 individual case is passed, and then the process manager adds the above 40 individual case.
- `pnpm typecheck`, `pnpm lint` (42 has already been warned, 0 error), `pnpm architecture:check --changed` (`typecheck:e2e` violation), CLI bootstrap typecheck, desktop 0 is passed.
- The last time I saw the desktop E 2 E product: `packages/desktop/.e2e-artifacts/desktop-e2e-20260914103736847-p37727-53170acac47dff56/summary.md`. The case has not yet entered the execution, and ChromeDriver fails during the createsession. After the virtual display is filled, the smallest Electron application that calls only `app.whenReady()`/`new BrowserWindow()`, without loading PixCode, still leaves with `Trace/breakpoint trap`; thus the current environment does not have the conditions to complete desktop UI verify, nor does it mark it as a business case failure or pass. `/tmp/pixcode-migration-electron-minimal.log`
- The desktop environment is still running loading/refresh/success release, failure retry, theme/language/mobile viewpoint and real remote links. 20 GB measurements have not been performed, have not been released. The user requests a new branch name, push and build MR, and explicitly ignores the Agent session trailer; no ID guess.
- The code is not codegraphed. `dep:refs` does not load CLI bootstrap project, the old protocolsync helper remove based on the type check after the warehouse full text reference check and entry point switch, and does not claim language service confirm zero reference.

### Submit the baseline and authorization

2026-09-14: The source branch is changed to `fix-database-migration-startup`, the target `hotfix/3.12.2`. Fast forward to `5d7165d328` (CLI exception remote measurement), and reconcile the changes without conflict; with the process management and protocol shared with new remote measurement through focused regression, the 7 file 72 is passed individually, typecheck passes through. Provider JSON read protects independent submissions, and Todo 144 is the same draft MR for review; the draft phase still retains the above E 2 E/platform/performance pending items.

Expanded regression before push: First related scan 971 file, 970 passes through the 6 individual case of the root update overlay, failure to return the original path as the old `useWorkspaceServices` mock. After modifying the test replacement service contract, the 6 individual case focus was passed; production code did not add to the test's empty service base.
