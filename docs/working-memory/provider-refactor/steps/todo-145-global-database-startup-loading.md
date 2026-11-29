# Todo 145: Get into the pre-unified preparationdatabase of PixCode

> state: Code implemented and reviewed; desktop GUI/Windows, macOS and ARMS backend acceptance has not been approved and is not classified as releasable. The first is the "Greatest Day of the Year". The code evaluation baseline is `fix-database-migration-startup`, `845391b5dc`. The latest range: Reboot application startup process, including host database initialization, ARMS startup diagnostics and light disk sampling; no changes to migration scripts. This article replaces the Todo 144 follow-up execution list and the old program's workspace loading design; historyverifyrecordcontinue is retained, but does not represent the adoption of the new program. Planning completeness and impact review: [The review of the work](../../../desktop/database-startup-plan-review.md). Current implementation evidence is available at [Implementation of the review](../../../desktop/database-startup-implementation-review.md), where it is clear that the project has been completed, the boundary has been achieved and the release has not been accepted. 2026-09-14

## 1. Target and invariant

The user opens PixCode and sees the separate launch page. After the necessary database preparation is completed, the local startup will install the normal business Root, restoreworkspace and release the database-based backend business. It's not just about covering the interface, leaving the root hooks or scheduler behind the unreadable continuueaccess database. New users without workspace must follow the same startup process.

- The original migration ID, SQL, checksum, ledger and execution sequence remain unchanged; the completed item is left in the same rulevalidation and skipped.
- No SQL optimization, substitute executor, batch, new index, data cleanup or migration format fork; no commitment to reduce peak memory or diskusage of the original script.
- The transaction and ledger of SQLite determine the migration and completion of the fact; the host only holds the current startup state, no newpersistence log has already been tagged or cross-process file locks.
- Local boot covers `tasks-index.sqlite`, session `db.sqlite` and other boot-necessary libraries for audit discovery. First, list the actual list, and don't use all the cache to cover the gaps.
- The first is the "SMS" and "SMS" and the "SMS" are the "SMS" and "SMS" and "SMS" and "SMS" are the "SMS" and "SMS" and "SMS" and "SMS" are the "SMS" and "SMS" and "SMS" and "SMS" are the "SMS" and "SMS" and "SMS" and "SMS" are the "SMS" and "SMS" and "SMS" and "SMS" and "SMS" and "SMS" are the "SMS" and "SMS" and "SMS" and "SMS" are the "SMS" and "SMS" and "SMS" and "SMS" are the "SMS" and "SMS" and "SMS" and "SMS" and "SMS" are the "SMS" and "SMS" and "SMS" all-s. Remotedatabase is not a prerequisite for local startup when the corresponding connection is set up.
- path must be used along real configuration parsing, including custom data directory, session library path; cannot be used to move a database, business reopen another database with default path.
- Independent Provider configurationread protection is retained; this task does not modify account,Provider or model selectionsemantics.

## 2. Target timing and responsibilities

```text
Main Createwindow, start HostRelay to start the message
           ↓
Renderer display independent launch pages, subscription and read launch snapshots
           ↓
Host Set up a pre-accessed startup control panel
           ↓
Resolve local configuration and database status without waiting for loginKeyRights or Optional Networks
           ↓
preparation Host database: migration + Initiation of the necessary migration
           ↓
The Agent The storage entry point preparations session library
           ↓
All the databases are ready. + The key to success in installation
           ↓
Start the coordinator report ready → Business consumers are being let go → The business Root / restoreworkspace

Failure at any stage → failed → Display diagnostics and restore operations
                              ↓ Retry of the user
                  New attempt → Re-check the configuration and the real migration ledger
```

The establishment of the start state path must be done before the blocked database operation; the snapshot must be able to match the state if the order of start is different or the message arrives early. Main only channels and transmits, not carrying migration business. Host has boot sorting, Agent has session library migration implementation, and UI only displays state and submitretry intent. The start page must display failure when the normal service path has not been released; it cannot rely on `createLocalServices()` success to get to state.

Recommended state: `starting → preparing_host_storage → preparing_session_storage → starting_services → ready`, at any stage to enter `failed`. The database sub-stages are checking / waiting_for_lock / migrating / committing / ready / failed. Keep attempt, database identity, phase sequence number, start time, error code and diagnostic ID; old attempt and disordered event cannot cover new state. `starting_services` failure should indicate service startup failure and cannot misreport databasemigration failure.

### 2.1 Retryrule (implemented restrictions)

After migrationfailure, stop the failure page, specify the cause and handle suggestions; do not automatically retry; do not restart SQL due to timeout; do not start a new migration due to pagerefresh. Only the user clickretry creates a new attempt, and the repeat request for the current and old attempt is invalid. Locks such as SQLite are current attempts; ARMS network limited retry is independent remote-control behavior, not trigger database operations. Bad library/validation mismatches should guide diagnostic processing, and cannot imply that repeated retry will be fixed.

## 3. Old list of implemented processing

| Scope                                                                                              | Treatment                                                                       | Recycling must be proven                                                                                    |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `Root.tsx` In-house migration interception, `useStorageStartup`, workspaces snapshots subscription | Remove old access and re-implement when the application is started              | Business Root is not installed in advance and no workspace is protected                                     |
| `prepareStorage(workspace)` and the destruction of workspaceretry                                  | Not as a universal entry point; deleted or narrowed after the audit call        | No counterfeiting workspace, no tabs, and restarting the trigger                                            |
| SQL runner, wait lock, roll back, come and get ready                                               | Recycling by design                                                             | Still running the freeze-in SQL, book compatible, waiting for observation                                   |
| Early notification and protocol request access                                                     | Maintain the necessary capability to adjust access and fix failure transmission | Noticeless process withdrawal also produces observable termination; normal RPC timeout does not degrade     |
| Loading Displays components, styles and text                                                       | Reusable as needed                                                              | Unmanned workspace, multi-stage support and error restore                                                   |
| The first is the "Transaction", the "SQL freeze", the "lock competition", the "restoretest crash". | Stored and used for reception                                                   | The new entry point is running; the old one cannot be replaced by the current regression through the result |
| The first step is to create a work space hook / Root / Start E 2 E                                 | delete failed asert, add new scenarios and then implement                       | Verify the actual boot order, not just the component display                                                |
| Provider configuration protection                                                                  | Keeping independent submission and test                                         | Re-writing is withdrawn when no reboot is in place                                                          |

The first is that the file is not hard reset or rewritten. Substitute the old implementation by subsequent submissions; delete unused protocols, exports, document cases and tests, avoiding long-term maintenance of two sets of access restrictions.

## 4. Executed in the order

### A. Starting spec and dependence audits

- [x] update `docs/desktop/database-migration-startup-gate-plan.md` for new program, remove current design conflicts with the new range; historyytrace remains with Todo 144.
- [ ] Perform architecture context/check and feature-boundary scan; read Agent instructions, DESIGN, remote control current fact documentation and related E 2 E skill.
- [ ] List the create, state paths, configurationread, DB open, service release, preheating and scheduler/bot/Wiki boot sequences of the Main/Renderer/Host/CLI.
- [x] AutomationRepo, OffPeakTaskRepo, TaskIndexRepo are repaired after each verification of the construct, insureReady, migration and migration; the instance construct cannot be equated with the already-migration.
- [x] Verify that the session path may change with the workspace configuration; the physical library collection of local global preparation must match the subsequent consumer, and new physical libraries still need their own access.
- [x] The location of the Host sync SQLite execution is specified. Prioritize the Worker of the Host to ensure that the Host event cycle continues to respond; write the boundaries and lifecycle in the spec if other execution units are used.
- [x] Clearly not dependent on workspace Agent storage preparationentry points and connection duplication/closerule; not copied by Host SQL, not activated by the full business Agent to directly detect the database.
- [x] Freeze the protocol, error classification, timeout, exit, retry and multi-window contracts, and then write the test to be executed. If the audit of discovery needs to expand the scope of the confirmed architecture, communicate the specific gaps.

### B. Create a behavior test first

- [ ] Use a separate library, real old data and stage barrier to prove that the page that started before Host migration has been displayed, and that the root and backend database consumers have not yet entered.
- [ ] The new users are not covered by workspace, the old users are not covered by migration, the partial accounts, the migration and subsequent changes to the user.
- [x] Keep sync/async runner to actually execute SQL freeze, same data and ledgers, error roll and cross-version Reader regression.
- [x] Initiate failures after joining Host migration, service installation failures, first state failures and process exit failures snapshottest.
- [ ] The 5.1 error classification and end-to-end texting test are added to cover the original cause, submit/cleanupfailure, temporary disk failure and general IO error failure.
- [x] The newly launched E 2 E, case cannot bypass the waiting phase by waiting for the chat box ready to be set.

### C. Enable Host and Agent start-up sorting

- [x] Set up a boot message channel, snapshotread and retryentry point in advance; use strict type and runtime schema, protocol changes sync to shared definition.
- [x] Unified Host is the same physical library's preparationentry point, serial completes the necessary initialization; business Repo reuses the result, avoiding multiple Repo pre-opens and their respective migrations.
- [x] Keep SQLite inter-processed between Host/independent CLI; do not re-process preparation as a cross-process lock.
- [x] Access the original SQL preparationentry point, state notification is sent out before SQL is actually long, and ready must be later than COMMIT.
- [ ] The service is split by preparation and start: registration/construction should not be done to stealthily start database-based back-end tasks; scheduler, bot, wiki, preheating and remote access are all subject to access.
- [ ] Distinguish storage ready from application ready; maintain the failure page for subsequent installation failures and release the service/subscription/Worker resources that were not successful in this release.
- [x] Fixed the previous failure-no-observation problem when first state was missing; not killed repeatedly by the normal request watchdog or idle recall in migration.
- [x] Host and Agent share semantics-conforming error classification, which explicitly passes the security error code; do not compress all non-BUSY errors into sql_failed. Keep the original error as a diagnosis, not change the original migration SQL.
- [x] Access ARMS lifecycle, time, error and disk sampling by 9 section; sampling and report failure cannot change the start result.

### D. Access to the independent launch page

- [x] Set up a startup entry point outside of normal Root; initialize the required subject, language, error boundaries, and do not rely on the full business store or service.
- [x] The presentation shows the preparationlocal data set is updatetaskindex/chatrecord and the actual phase and time it takes to complete the data update is waiting for the other windows.
- [x] Do not display false percentages or expect remaining time; long-term prompting does not trigger success, skip or automatically restart.
- [x] Failure to show understandable causes, diagnose ID, copy errordetails, applicable retry and exit entry points; validation damage cannot encourage unlimited retry.
- [x] Space is insufficient to identify the text with the restoreentry point using 5.1; the UI and ARMS consume the same standard errorcategory, not the translation text.
- [ ] Support English, deep-short themes, keyboard operation and window scales; mobile display already has a shared-hosted preparation/failurestate, without starting a second runtime.
- [x] deleteworkspace driven global loading; remote connection error returns to the connection process, cannot be mistaken for local DB failure and blocks the re-connection entry point.

### E. Verify and Cleanup

- [ ] The following acceptance matrix, save UI, phase log, process and ledger proofs are executed; UI mock test cannot replace the real process and E 2 E.
- [ ] Run `pnpm typecheck`, `pnpm lint`, `pnpm architecture:check --changed`, CLI correspondence type check, affected single measurement and desktop E 2 E.
- [ ] update spec, case catalog, coverage matrix; only the targeted items with actual evidence are completed.
- [x] delete the workspace interface and repeat state; confirmmmigration defines the relative target branch diff as empty, and the Provider patch is still there.
- [ ] The final scope, evidence and limitations of updatedraft MR are subject to a necessary check-submit; push/MR update using pixcode-mr skill.

## 5. Failure, rollback and restore contracts

Transaction boundaries are calculated by database, and do not commit to cross-database rollovers. After the session session library failure, the host library remains in the submitted state; retry validation skips the completed migration, only performing the actual missing item. After migration, Host repairs can be done outside of the migration transaction: verify the submit boundaries, idempotency and re-initialization side effects of each of them; the host cannot be considered available only because the migration ledger is complete.

- SQL/COMMIT failure: Following the original transaction rolls back; rollback failure itself also retains the original error and restorestate, and cannot guarantee to users that the roll has been completed.
- Crash or forced exit: next time SQLite restores and re-checks the ledger; COMMIT notification of loss cannot trigger re-conversion.
- disk full, permissions, I/O, memory allocation failure, damage, checksum inconsistent, locking overbudget and execution withdrawal should be categorized separately; unknown error retains the security diagnosis.
- Retry only starts a new attempt after the previous execution ends, transaction/connection cleanupstate is specified; the waiters cannot terminate the migration owner of another window.
- Refreshpage or mobile phone disconnect canceledmigration; re-subscription to get currentsnapshot. Withdrawing from the process requires testing normal closure and system crashes, and cannot guarantee that all system terminations will have a neat rollback.
- Do not delete DB/WAL/SHM accounts, do not create an empty replacement library, do not automatically cover checksum, and do not automatically start a failure as a first time.
- By default, 20 GB full-backup is duplicated without requiring a minimum of space required for the remaining space larger than the database size. The required error can be copied from the status snapshot when the disk is full, without export ZIP success.
- log by phase, migration items and terminal records, including attempt, phase, time-consuming, error codes and de-sensitive database identity; unlocked routing brush, message text or API Key.

### 5.1 Identification and Tipping of Space Insufficiency and Other Failures

Current code is only roughly classified as open_failed / lock_timeout / checksum_mismatch / sql_failed; runner assigns a non-BUSY ordinary SQLite exception to sql_failed, the original error in the cause. Shared schema and old loading cannot be used to express the lack of storage space separately. This change is the error transmission and display, not the migration definition.

| Primary evidence                                                                     | Standard category                     | UI behavior                                                                                                                                                                        |
| ------------------------------------------------------------------------------------ | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The SQLite main error code is 13 (SQLITE_FULL)                                       | storage_full                          | Indicates insufficient storage space or capacity limit; retry after cleanup space/checkquota                                                                                       |
| ENOSPC for operating system files                                                    | storage_full                          | Instructions for storage space insufficient; do not automatically clean up user files                                                                                              |
| EDQUOT of the system file operation (if any)                                         | storage_quota_exceeded                | The user's file is not required to be cleaned.                                                                                                                                     |
| SQLITE_BUSY; SQLITE_LOCKED Judging separately                                        | database_busy / database_locked       | External BUSY: Lock-based budget processing; Lock-based non-blind-repeated with connection LOCKED; Conflict diagnostics reporting; Disk-based non-contact and non-end-of-operation |
| The following is a list of the most commonly used names for the name of the company: | access_denied / read_only             | Accesspermission/read-only prompt; cannot be estimated for specific OS reasons solely on SQLITE_PERM                                                                               |
| SQLITE_NOMEM / Clear ENOMEM (with identifiable extension code)                       | memory_unavailable                    | Memory allocation failure; not withdrawing from unknown processes as confirmed OOM                                                                                                 |
| SQLITE_CORRUPT / NOTADB / checksum mismatch                                          | database_invalid / migration_mismatch | Blocking, providing diagnostic and entry point assistance; not deleting libraries, not changing books, not automatically repairing                                                 |
| General SQLITE_IOERR / CANTOPEN, unknown exception                                   | io_failed / open_failed / unknown     | Read/openfailure or unknown cause; no clear underlying evidence can be reported for full disk                                                                                      |

SQLite uses the original numerical errcode (which is lower than 8 bits when extended) and the structural reasoning; the general ERR_SQLITE_ERROR of the node cannot replace SQLite's hash code, prohibiting only English message matching. Read cause Chains must be bounded, pre-circulating, and open sequencing across the Worker/IPC allows fields. If a specific capacity limit such as database max_page_count is identified, the capacity limit is suggested; SQLITE_FULL itself does not prove that a disk has zero available space. The temporary file may be inadequate, and the D-file may not be filled without confirmation. The following is the list of the countries of the world: [SQLite error is defined](https://www.sqlite.org/rescode.html#full)

The default text is: 18

> The data is not updated due to insufficient storage space or capacity limitations. Please check the data directory and the system temporary directory for available space on the disk, free space or adjust the storage quota after retry.

entry point: retry, copy errordetails, exit; the specific fault path that has been confirmed is only shown in local details, and the master library path cannot be guessed as a temporary filepath failure. Retry is waiting for the attempt to clean up and then the actual account preparation, not bypassing migration directly into the business. Disk sampling is only a supporting feature, and the error-free space is not changed by the original storage_full category. Finally, the space available is greater than zero, no sampling, and no sampling failure can cover the clear space of insufficient error. Open, migration SQL, COMMIT, and post-migration repair cover all error categories; the subsequent exception to roll/close/restore PRAGMA is a separate record, which cannot cover the cause of the first migration failure, nor can it claim to have been securely roll-out when the restorestate is not confirmed.

Acceptance: Isolate the real SQLite capacity limit test to produce FULL and single-scale OS error objects; inject error to cover other file system errors, not filling user disks. UI E 2 E assert the document case, action and standard error code are consistent; the capacity limit fixture cannot prove that all OS real disk-filled paths have been passed.

## 6. Waiting for the budget ((new implementation recommendations, waiting for phase A write spec)

| The scene                           | Recommended rule                                                                                                                              |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Global loading                      | The total timeout of the process is not set to kill; the state is determined by the phase and the lifecycle of the executor                   |
| Start the control panel first state | Temporarily along 30 sec, but only for control-side builds; must be built before long SQL, not on the entire migration                        |
| SQLite writes a lock waiting        | Temporary withdrawal along 60 Minutes Limit with async; independent of normal business 5 seconds busy timeout, over budget clear failure      |
| Running the original SQL            | SQL timeout for non-automatic kill processes; cannot be executed without updating according to progress, as SQL sync may last for a long time |
| Long-term suggestions               | 10 minute display time indicates, continue waiting; not deadline time, not committing memory or space enough                                  |
| Common business requests            | Keeping the original timeout; migration access waiting separated from business request schedule                                               |

The execution of threads and state channels should ensure that the window is responsive; SQL's timeout cannot be the reason for UI-free or forever loading after the process leaves.

## 7. Minimum acceptance matrix

The following are all to be executed without inheriting the old TODO completion selection.

| ID          | The scene                                                                                         | It must be proven                                                                                                                                        |
| ----------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GLOBALDB-01 | New users have no workspace, no account/key, no network                                           | The local required library preparations successfully enter normal first-time use process                                                                 |
| GLOBALDB-02 | Host suspended execution during old library migration                                             | Start page is visible, state readable, window response, business is not yet started                                                                      |
| GLOBALDB-03 | Host completed session manager migration                                                          | Stage switching correctly; both libraries and services are well prepared to get to Root                                                                  |
| GLOBALDB-04 | After the migration, the users modified the data.                                                 | No replication of completed items, no subsequent changes; original SQL/checksum/bookbook compatible                                                      |
| GLOBALDB-05 | After the host success session failure, retry                                                     | No return to the submitted host library; session not submitted transaction restore; no need to reconfigure                                               |
| GLOBALDB-06 | Fixed failure after host migration, required service installation and failure                     | No false ready, error attribution accurate, retry without repeated side effects or resource leaks                                                        |
| GLOBALDB-07 | Multi-window / independent CLI access to the same library, different libraries                    | SQLite database exclusive and non-repeated migration; different databases do not state strings                                                           |
| GLOBALDB-08 | The second is that the lock is over the old 5, and the over budget.                               | The former can continue success; the latter can diagnose without terminating the lock owner                                                              |
| GLOBALDB-09 | COMMIT before the killings, COMMIT after the loss of information                                  | True subprocess restore correctly, accounting consistent with data                                                                                       |
| GLOBALDB-10 | First state missing, Worker/Agent crash, IPC disconnect                                           | Failure/reconnection state, no permanent no feedback loading                                                                                             |
| GLOBALDB-11 | Pagerefresh, double-click retry, old ready, late                                                  | No reboot or cancelmigration; new attempt not covered by old state                                                                                       |
| GLOBALDB-12 | FULL, permissions, I/O, checksum, bad database and so on                                          | Clear reasons, security restoreentry point, no false success or empty bottom of the vault                                                                |
| GLOBALDB-13 | Custom data directory and different session library configuration                                 | The preparation library is consistent with the actual open library of the business, and cannot be misrepresented as a whole ready                        |
| GLOBALDB-14 | Trigger Scheduler / bot / Wiki / Preheat                                                          | The service end access is valid, does not depend on UI cover, does not copy accepted queue                                                               |
| GLOBALDB-15 | Local boot and remote history, remote connection failure, old Agent                               | The network failure is not reported by DB error; the old protocol has clear compatible behavior.                                                         |
| GLOBALDB-16 | Access during mobile pairings, reconnections and shared-host preparation                          | Uninterruptible runtime; desktop continuous and replayable with mobile phone                                                                             |
| GLOBALDB-17 | Windows/macOS/Linux, theme language and narrow screen                                             | Visible, operational, no white screen; after packing, the Worker/subprocess resource path is available                                                   |
| GLOBALDB-18 | Cold Started Migration Library, Retreat and Restart                                               | No need to leave Agent/Worker, repeat back-task or start Regression                                                                                      |
| GLOBALDB-19 | ARMS events, phase switching, failures and retry                                                  | Time boundary accuracy, UI and remote error synchronization, end-to-end weighting; final payload not exceeding the property budget                       |
| GLOBALDB-20 | Restore space available after a drop in long SQL execution                                        | The sample runs independently; save the maximum drop relative to the starting baseline, and after rolling back the space restore does not erase the peak |
| GLOBALDB-21 | Multi-volume, file absence, detecting failures, SDK exception and offline                         | Missing values are not zero, volume-based, and business is still normal preparation, no scanning or post-post blocking                                   |
| GLOBALDB-22 | The migration executor crashes, the application is forced to decline, only the start of the event | Can distinguish between confirmed failures and unknown terminals; no SQL error, true peak or reporting requirements                                      |
| GLOBALDB-23 | SQLite FULL / ENOSPC / EDQUOT; samples are still available or missing                             | Classification and documentation accuracy, no reliance on samples to identify, no misidentification of the fault disk                                    |
| GLOBALDB-24 | IOERR / CANTOPEN / permission / NOMEM / Unknown process is out                                    | Do not misreport disk full or OOM, unknown information is kept unknown, UI is the same as remote sensing                                                 |
| GLOBALDB-25 | Fixed failure after COMMIT or migration, then rollback/close again                                | The original reason is clear, cleanup and retrystate are clear, and not false to complete the rollback.                                                  |
| GLOBALDB-26 | The main disk has space, temporary disk failure; space restored when retry                        | The remaining balance of the main library is not negated FULL; the old peak is retained, the new attempt is independent, the book is correct             |

20 GB performance test is still pending, with subsequent explicit authorization re-testing; this round is only isolating library functionalityverify. The data is not available to the user, but it is possible to find a low memory memory and a low disk. The platforms, remote, E 2 E or performance verify that cannot be completed must be clearly ensured and cannot be delivered by loading and displaying.

## 8. Release and delivery boundaries

- The same package covers new users, unfinished migration and already-migration users; migration selection is determined by the actual account, not by version number or UI tag.
- The new scheme will keep existing MRs drafted before they are approved. Verify the migration has been started, verify the unmigration, the conversion, the failures and the cross-end; release must be performed separately.
- The re-rooting code does not reverse-engineer the submitted databasemigration; the entire package is re-routed along an existing version readability contract, without deleting accounts or data.
- This round is delivered for TODO, artificial impact review and document index; no new program code, codegraph automatic scan, runtime test or release.

## 9. ARMS starts diagnosis with disk sampling (2026-09-14 is added)

Users are asked to report the time, state and error of the unified database preparation and the disk peak during recordmigration as much as possible. This section does not indicate that ARMS has been collected or connected to the implementation of the implementation.

User restrictions: monitoring cannot significantly increase the burden on low memory, low residual space devices. Time-consuming/state/error priority, disk peak for downloadable diagnosis; not pursuing precise peak, not ready for remote delay.

### 9.1 Access and Responsibility

The following is the list of the current entries:

- `packages/desktop/src/main/desktopArmsCustomEvent.ts`: Unified custom payload, application version/platform etc. Context captured with the E 2 before the final shipment.
- `packages/desktop/src/main/desktopRemoteUsageArmsTelemetry.ts`: Host/lifecycle facts in the Main Summary
- `packages/services/src/storage/adapters/volumeProbe.ts`: async stat/statfs Detect volume capacity, failure returns null; replication must be done through a domain interface or dependent on injection, and cannot directly import an internal adapter across the domain.
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/storage-startup.ts`: existing migration notification entry point; new program generates UI from the same startup state and remote, non-parallel log text inference state.

```text
Host/Agent Starting the Facts ──→ Start the coordinator ──→ UI Stage and security error prompt
                            └─────→ The event is open to all ──→ Main Both ARMS Export

Host Independent samplers ──Asyncread file system is available──→ Local gathering ──→ The disc summary event
      ↑
SQLite In the Worker / Agent Execute, sync SQL Can't block the sampler
```

Main does not solve DB, is not responsible for the detection of migrationstate machines or disk business. Reporter Injected Access: Web/independent CLI is not dependent on the Electron SDK. Remote monitoring does not wait for login; it does not introduce the necessary network requests to start, according to existing collection configuration and switch sending. ARMS is not ready, offline or error-prone, and cannot prevent migration, ready or error pages.

### 9.2 Time, state and error quality

- `startup_id` identifies the start of the current window, `attempt_id` identifies the preparation/retry, database sub attempt associated with it; pagerefresh does not remember any other migration.
- **Database preparation total time**: The start coordinator starts to parse the required configuration/preparation library, to all required libraries and database initialization success, or to this stage failure; includes the same lock, not including subsequent business service installation.
- \*\* Time spent on the main interface: start the coordinator, run the app ready to the required service, and separate the time spent on database preparation. windowcreate to the front screen belongs to the existing application startup indicator, without the need to counterfeit the clock across the process wall.
- The time taken to initialize the database after recordcheck, lock, migration, execution, submission and migration. Single-process internal time-clocking, which transfers the calculated duration across processes; total trans-database time is calculated separately by the coordinator, without blindly adding parallel time.
- State includes started / current phase / success / failed / interrupted or unknown; phase changes are from the authoritystate, without the need for repeated uploading by the Renderer.
- The error record failure stage, the library type, the available migration ID, the standard error code, the stable UI message key, the restore action type and diagnostic ID. UI documents and updates come from the same error category, and cannot prompt full disks or upload unknown SQL errors.
- ARMS does not directly receive the original exception message, full path, SQL, chat content or Key. The error summary that needs to be read by the user is based on a safety template; the original cause remains in the existing local diagnostic mechanism and is de-sensitive.
- SDK receives no more than a remote has entered the library; power outages/cuts may result in a tail event loss. The first event cannot directly statistics as a migration failure, nor can it assert OOM.

The following is a list of the most commonly used methods of execution:

| event                                                | Frequency/main indicator                                                                            | Useful                                                                                                                                      |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `database_startup_started`                           | Every attempt, once                                                                                 | Record preparation begins; associated with subsequent events                                                                                |
| `database_startup_stage`                             | Each actual phase is switched and the value is used for the previous phase.                         | Locate specific cards in which library, etc.                                                                                                |
| `database_startup_result`                            | Each attempt is a finite state, and the value is the total preparation time.                        | The first is the success rate, the cause of failure, the retry, the P 50 / P 95 / P 99                                                      |
| `app_startup_ready` or corresponding failure summary | Each time you try a terminal mode, the value for the coordinator is until the app is ready/failure. | Distinguishing DB from the business installation stuck after completion                                                                     |
| `database_startup_disk`                              | The maximum length of the migration is one aggregate summary per minute of 5.                       | Keep the latest observed space state, and reduce the executor crash when there is absolutely no tail evidence; no sample is sent per sample |

Priority is given to retaining the complete collection for a small number of started/result/error events without inheriting the default sample rate for high frequency resource roles; if necessary, sample and record proportions by attempt. The associated mark for started/result is only diagnostic, not high base number aggregation dimension; success rates must be considered for offline/unclosed samples, and cannot simply be used to reduce the result when the failure number is started. Existing resource remote-control codes suggest that ARMS custom has a 20 attribute budget; the final public field also accounts for the quota. When implementing the SDK/platform limit, event-by-event, test final payload, you cannot put all the stages into the same event with the diskfield.

### 9.3 Is a disk main indicator that distinguishes between input and output

Users are required to determine the metrics from the principles and differences between operating systems, avoid uploading large amounts of difficult to explain numerical values, and ensure that the failurepath is kept as long as possible. Previous multiple file sizes, 10 second sample candidates have been removed from the current list, and the history process is kept in Git submit; neither small test is used as actual disk IO cost or cross-platform reliability evidence. The new engine is not equipped with any additional performance tests or remote sensing capabilities.

#### Main indicators and signs

The main indicators for the maximum decrease in space available during **preparation**:

```text
A0 = Before the preparation begins, the number of bytes available in the targetfile system is valid.
Amin = The minimum number of available bytes in the sample valid during this preparation is A0)
observed_available_drop_peak_bytes = max(0, A0 - Amin)

Example: Starting to be available 30 GB → The minimum available 18 GB → Available after rolling 29 GB
    The decline in the top reported 12 GBNo end to the value 1 GB The replacement
```

This is a net observation of the targetfile system, not a physical usage of migration, the cumulative write volume, the spatial boundary or the precise instant peak required by migration. Other programwriting/release, system recycling, quota adjustments can change numerical values, even mask migration's own growth; the index name and the sign must retain the hashing observational semantics. Selection Based: It is relatively long DB/WAL file logic, and it can observe the common effects of temporary files within the same space pool, real block allocations, and other available space; it runs over file and statistics physical blocks, and it does not need to scan, enumerate temporary files, or process complex attributes of cloned blocks.

The default tab only shows: total preparation time, result/failure stage/errorcategory, the above disk peak. Keep `min_available_bytes` as a failure screening assist field, showing default folding when; total capacity, start/end/maximum length of each file, and unusual updates of each round of samples. Each valid result retains a small amount of quality information: metric_version, baseline/coverage state, time at the end of the last sample interval; omits indicators when there is no valid baseline or sample, and does not fill in 0. Only one initial sample cannot prove growth to zero. The main result is to be weighted by attempt; checkpoint and terminal are clearly distinguished, the success rate and the final peak distribution are only used by the terminal, without closing the attempt.

#### The quality of the operating system

| The system | Unified entry point and quality                                                                                                       | The boundaries of interpretation must be preserved                                                                                                                                                                                              |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows    | Node async statfs returned `bavail * bsize`; verified the mapping of the CallerAvailableAllocationUnits of libuv packaging            | Using caller availability, the total volume of empty files cannot be replaced by ignoring user quotas; NTFS compressed/smaller files make logical lengths unequal to physical usage                                                             |
| macOS      | The same statfs can be used for block calibrations, not to confuse Finder capacity or Foundation for specific use capacity estimates. | APFS is a multi-volume shared space with containers, cloning/snapshot changes the physical distribution; different volume readings may repeatedly reflect changes in the same pool, never directly combined.                                    |
| Linux      | The same statfs `bavail * bsize`, not to be confused with units of statvfs or `bfree`                                                 | The standard user availability of the file system reflects the return of the normal user, but does not guarantee that it contains all user quota/inode/metadata limits; and the behavior required to be classified, such as ext 4/Btrfs/overlay |

General principle: Unified OS report's available space variation matrix, not assuming that the three OSs are exactly equivalent to quotas, cleanup space and allocation policies. Keep the platform dimensional group analysis. SQLITE_FULL is not equal to zero. The following is a list of the most commonly used names for the [Node StatFs](https://nodejs.org/docs/latest-v24.x/api/fs.html#class-fsstatfs), [Windows Caller Quota Semantics](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-getdiskfreespaceexa), [libuv Windows fs\_\_statfs](https://github.com/libuv/libuv/blob/v1.x/src/win/fs.c), [macOS statfs](https://developer.apple.com/library/archive/documentation/System/Conceptual/ManPages_iPhoneOS/man2/statfs.2.html), [Apple APFS Space Shared](https://support.apple.com/en-gb/guide/mac-help/sysp560a2952/mac), [Linux statfs](https://man7.org/linux/man-pages/man2/statfs.2.html).

When two libraries are in the same file system, the entire preparation attempt uses a single continuous sampling, without the library ending with the reset baseline. Different targetfile systems generate the same summary class by scope; one peak per scope, without adding the peak volumes to the overall value. It is impossible to prove that the same space pool does not merge without a disc marker or st_dev pretending to be a physical disk. Directly to directory statfs in the actual database, without having to go up and down the ladder to find the upload point. The default directory selection has an ancestor when path parsing is started and cannot be retrieved in each tick. The file system in the temporary directory is only listed as an additional scope when it can be reliably confirmed; it does not search the entire disk, nor does it claim to cover an unknown temporary directory.

#### Cost control and baseline

- default for each 2 second, for each target scope, async statfs; canceldefault for each round of 4 nextfile stat;; Only keep A 0, Amin, count and time, no time sequences, no disks or ARMS network running.
- The entire sampler is in the process of requiring more than one file system, scope by scope; slow calls do not return, skip tick, not stack. Asyncfile IO in Node/libuv would be a thread pool, and could not implement a string in a row that is parallel to the full thread pool as a constrained concurrency.
- It does not scan content/directory, does not look at SQL database statistics, does not trigger checkpoint/fsync, and does not create new sampling processes. The main sampling is located in a still responsive Host, SQLite executed in either an Agent or a planned migration worker.
- The configuration query is initiated as early as possible after the configuration has parsed the true path, and only the baseline completed before the start of the corresponding preparationwrite enters the full caliber. The start barrier for remote sensing is not added with an infinite wait; the delay to the baseline is marked partial/late, and cannot be confused with the full peak distribution; the baseline retains the timeout/error and the mark unavailable.
- Starting with a continuous maintenance of the minimum value until the end; failures do not reset peak values and no forced retesting of successes is allowed until updates are made. One can try to complete the final recall without blocking the error page or ready, nor can the space after the final recall be considered a history peak.
- Slow/unavailable only reduces the integrity of the observation, not covering migrationerror. Async information queries may still occur as file system locks or actual IO; based on a fixed number of queries rather than zero cost assurance.

#### Failure reservation and ARMS delivery

```text
Host Sampling and preservation of abstract → The results of the study are presented in a series of reports. Main The latest diagnosis of the mirror is that most of the 2 One second at a time, little message
Failure of the executor         → Host Produced failed + The peak → Main The final report
Host Retired          → Main Recycling of existing processes + Recently diagnosed lenses → The News interrupted
The whole application is backwards         → The first is the "Battle of the Sexes". checkpoint / Persistence terminal report; end value cannot be guaranteed
```

Main mirrors are disposable remote-control data, not as migration coordinators, completed ledgers or retry decision makers. UI reload does not repeat report; failure does not depend on Renderer upload, user login, export log ZIP or re-read fault disk. The 5 minutes pool checkpoint was retained, but the sign hides the intermediate records, showing only the final or most recent unclosed summary. The frequency of the checkpoint is a part of the network reliability budget and should not be confused with the local sampling frequency of 2 per second.

3: `sendCustom` returned void; Electron reporter request directly returned fetch, not checking HTTP status in that layer; base reporter relies on request reject trigger configuration retry. Not only can you capture assert network success with try/catch (sendCustom) or beforeReport/E 2 E, but you can also not assume that HTTP 500 is retry. The actual packaging patches and final effective configuration must be verified prior to implementation. Fact entry point: `node_modules/@arms/rum-electron/dist/index.mjs`'s electron-reporter/request, `@arms/rum-core/lib/model/reporter.js`'s tryRequest, `packages/desktop/src/main/desktopArmsCustomEvent.ts`'s pre-dispatch capture. `@arms/rum-electron` 0.0

- [x] Unified remote-export replenishes confirmable sending outcome contracts: differentiate into SDK queues, receive end HTTP receiving success, ARMS back-end query; HTTP failure with explicit network exception to enter limited retreat retry; timeout is only marked unconfirmed, not copying pending requests, and not modifying business start-up timeout when SDK does not support cancelation.
- [x] Priority is given to the capability of SDK support; if the SDK does not provide the necessary sending confirmation/reliable retry, the minimum SDK repair range and regression in the spec single column, without temporarily sending a naked HTTP set bypassing public filters from the Host.
- [x] The key terminals use the stable event_id to load, settings memory/times/time limit; record event_time to prevent the next start-up of the supplement from being mixed into the new attempt.
- [ ] If you want to cross-start the update, only a very small persistence to be confirmed final summary, recommended total limit 64 KiB,TTL 7 days, without sampling the disk; writefailure continues memory sending, without blocking the failure page. The boundary replaces the absolute limitations of early non-newpersistenceretryqueue and does not extend to a general remote storage system. success receives and removes, re-sends and re-transmits from event_id.
- [x] When a database is full and the summary cannot be discharged, it depends only on the memory of the surviving process and the available network; there is no claim that the discharge or upload will be successful. The use of power outages, long-term offline, SDK disable, ARMS rejection cannot guarantee delivery, cannot be used to access unlimited resources or prevent users from leaving.
- [ ] After the veriy FULL has been injected with a failure, peak retention, executer/host withdrawal, first sample missing, SDK unreadable, HTTP unsuccessful, network disconnection and overloading of the report has occurred. Confirmpaths require a real test response, not just verify mock sendCustom is called.
- [ ] release receipt of the actual ARMS input and query verification with the release permitted isolation event verification, quantified loss/reporting; this round does not send production telemetry, does not run migration performance test.

The delivery commitment should be expressed as: Restorefailure retains the observed indicator, network availability with confirmation and limited retry, and cross-reboot notification when conditions permit. The real peak of the whole scene and the delivery of 100% cannot be promised.

## 10. This landing is with the receipt of 2026-09-14)

- Two types of Host have been implemented: Worker, Business Root, Independent State/Control Path, Manual Retry, Security Error, 2 secondary border sampling and ARMS HTTP receipt confirmation.
- Service installation failure only provides exit reboot; Worker has been removed and cannot be reinstalled in the host that some services have created. The whole thing is not going backwards.
- This version uses abstract and limited network retry in the surviving Main memory, and does not provide an optional cross-boot outbox/cycle checkpoint. Timeoutrequest is not overlapping; no commitment to kill/offline is required.
- The phone still uses a shared-host connection/reconnection interface, attachment delay during preparation; no new phone has a dedicated database UI. The mobile phone and remote regresssion are still running environmentverify.
- The new E 2 E has been written manual-review/pending, not yet upgraded; Electron crashed before the createwindow and cannot accept monometry and the Node Worker probe as GUI validation.
- Checkresult, review correction and logentry point focus record on the implementation of the review, without the option of replacing the old scheme with a result.

## 11. 2026-09-15 Review Repaired

- [x] Host rebuilds the old boot monitor, and after exit no longer re-places ready; state and port binding for initial/reload boot IDs.
- [x] Async cwd fallback with regular Agent when historyproject is not available; true database error keeps failure.
- [x] Additional unit testing, ID passing test with GLOBALDB-27 / 28 pending E 2 E; type/Lint/architecture and build passing.
- [ ] The following table shows the following table of the E 2 E by Submit: This environment Minimum Electron is also SIGTRAP, record see Implementation Review.
