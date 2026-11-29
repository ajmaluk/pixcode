# Prepare Databases Uniformly Before Entering PixCode

Status: implemented 2026-09-14, code review complete; automation verification and platform limits are in the [implementation review](./database-startup-implementation-review.md). The execution and acceptance checklist is [Todo 145](../working-memory/provider-refactor/steps/todo-145-global-database-startup-loading.md).

## Goal and Frozen Boundaries

The desktop window first shows an independent startup page, and the business Root mounts only after local required databases and service assembly complete. New users with no workspace also execute this. Original migration IDs, SQL, checksums, execution order, transactions, and ledgers are unchanged; no batches, indexes, cleanup, empty-database fallback, or SQL optimization are added. Provider read-failure protection is retained.

## Startup Dependencies and Ownership

```text
Main creates window + window-scoped Host
  ├─ Renderer independent startup page <- Main pass-through <- Host startup-state snapshots
  └─ Host preparation coordinator (one per window, single in-flight attempt)
       -> Resolve real data paths
       -> Host Worker: tasks-index.sqlite original migrations + required Repo initialization
       -> Host-owned Worker loads companion CLI storage command: original db.sqlite migration, exits after close
       -> createLocalServices / publish service ports
       -> ready -> Renderer mounts business Root; Main starts existing scheduler
Failure -> failed -> stays on error page -> user clicks retry -> new attempt / reread ledger
```

The Host is the sole owner of startup state and retries; the SQLite ledger is the persisted completion fact. Main only keeps a disposable notification mirror, passes through control messages, records telemetry, and schedules processes. State is established through an independent IPC control plane and cannot depend on ordinary services being published. Renderer reload reads the current snapshot without restarting migrations. Early-arriving service ports are retained, and no business service consumers are built before ready.

Coverage list: TaskIndexRepo, AutomationRepo, and OffPeakTaskRepo share the real `getTasksIndexDatabasePath()`; the Worker serially completes original migrations plus TaskIndexRepo's historical ID/grouping fixes and OffPeak legacy-state fixes, then releases the connection. Repos in the Host reuse only the current startup's completed path-preparation results, with no new persistence markers; path changes re-enter the original preparation entry. SQL inside the Worker shares implementation with business Repos.

The session database is resolved by the Agent's `createConfig` / `getSessionDbPath`, and the storage-only entry returns before Provider Registry, login, MCP, telemetry, and business runtime. The execution cwd is an existing real directory; no fictitious workspace is created or bound. Relative `sessionDbPath` values resolve and prepare one by one against the local startup recovery/prewarm directories Main provides (at most three); with no directories, the real fallback cwd is used. Directories are deduplicated, and short-lived Workers run serially to avoid migrating multiple large databases simultaneously. Different physical databases added later remain protected by normal Agent protocol admission. The private preparation protocol first publishes resolved paths for Host sampling; paths do not enter ARMS. Normal Agents retain protocol admission by actual physical database, covering later configuration changes or added databases.

Host synchronous SQLite sits in its owned Worker so the Host event loop can keep sampling and responding. The Main scheduler delays until local preparation succeeds, avoiding preemptive migration of the same database. Normal RPC is not published before Host required-service assembly succeeds; prewarm, bots, Wiki, and scheduler do not access unprepared databases early.

Remote SSH/WSL/Docker do not become local startup prerequisites; on connection, remote Agent storage admission applies as before. Phones continue attaching to the existing shared-host without starting another Host/runtime; workspaceIdentity, desktop continuous, and phone replayable boundaries are retained. Port attachments during preparation wait for existing Host readiness.

## State, Failure, and Retry

Stages: `starting → preparing_host_storage → preparing_session_storage → starting_services → ready`, with any stage able to enter failed. Database substages are checking / waiting_for_lock / migrating / committing. State carries startup/attempt IDs, monotonic sequence numbers, start time, stage, standard errors, and diagnostic IDs; snapshots and events share one source.

**After migration failure, never retry automatically.** The user first sees the reason and handling advice, and only clicking "Retry" starts the next preparation; duplicate clicks while running, old-attempt requests, and late notifications must not create a second executor. Successfully committed databases do not roll back; failed databases recover per SQLite transactions and recheck the ledger. Original exceptions take priority over rollback/close/notification exceptions, and atomic rollback of the entire multi-database startup cannot be promised. Checksum mismatches/corrupt databases need diagnostic handling; repeated clicking is not encouraged. If databases are already prepared and failure occurs during service assembly, prompt exit-and-reopen: services are not reconstructed in a possibly partially assembled Host, avoiding duplicate background side effects.

The first startup-state budget is 30 seconds; external write locks wait at most 60 minutes, while business busy timeout remains 5 seconds. No automatic process-kill/skip timeout is set for long SQL. At 10 minutes only a waiting hint displays. Executor abnormal exit or state-channel disconnect is observable as failure; user exit still uses existing window/Host cleanup without starting another migration.

Error classification checks the original cause's structured codes and SQLite primary code (`errcode & 0xff`): FULL/ENOSPC/EDQUOT, permissions, IOERR, CANTOPEN, NOMEM, corrupt database, checksum, lock timeout, and unknown exits. Error text is not used to infer disk-full or OOM. FULL can come from a temporary disk or capacity limit and cannot be negated because the main database disk still has space.

Insufficient-space prompt: **Insufficient storage space or a capacity limit has been reached, so the data update cannot complete. Check available space on the disks holding the data directory and system temporary directory, free space or adjust storage quotas, then retry.** The failure page provides a diagnostic ID, copy diagnostics, export logs, manual retry (when applicable), and exit. Copied content contains no Keys/accounts/chat body text. The startup page reuses theme, internationalization, and responsive specifications, with no fake percentages.

Log export reuses the Help menu's same export path (`packages/desktop/src/main/exportLogs.ts`), depending only on the Main process without requiring Host or Agent readiness, so logs can still be packaged when the migration stage fails. After successful export, Main locates the zip in the file manager; on failure, the failure page shows an inline prompt without leaving the startup page or triggering retry. The button appears only on the failure page and is disabled during export to avoid duplicate packaging.

## Disk Observation and ARMS

Follows the Todo 145 §9 contract. Each reliably identified storage scope records `max(0, baselineAvailable - minObservedAvailable)`; the name explicitly means observed available-space decline peak, not migration-exclusive physical bytes. By default, one async statfs runs every 2 seconds with at most one query at a time, and slow queries are skipped rather than queued; no directory traversal, no DB content reads, and no per-sample arrays or disk logs are recorded. The SQL Worker and sampling are isolated.

A baseline must precede writes to compute a full-course peak; late/failed baselines are marked partial or unknown, and unknown values are not filled with 0. Identical scopes share a baseline, multiple scopes are not summed; after rollback the historical minimum headroom is retained, and terminal states use the cache without depending on the faulty disk being readable again.

The Host sends Main finite aggregate snapshots, and Main holds the latest summary so observed values can still be reported if the executor crashes. ARMS sends only start, stage, terminal state, and terminal disk summaries; this version sends no periodic network checkpoints and implements no cross-restart outbox; killing the whole app mid-way may lose the terminal state. Attempt, duration, state, unified error, and sampling quality/staleness are recorded; paths, messages, Keys, and all samples are not sent.

**Reporting's limited retries are completely separate from database retries.** Send results distinguish SDK enqueue, HTTP receipt confirmation, and backend queryability. HTTP non-success and network exceptions/timeouts may back off finitely, with stable event IDs aiding deduplication; reporting faults do not block startup or the error page. If a cross-restart summary is implemented, the terminal outbox caps at 64 KiB/7 days, with full-disk write failures going to memory. 100% delivery is not promised under offline, full-disk, and whole-app simultaneous force-kill conditions.

## Verification and Delivery

Write tests before implementing, using isolated temporary databases, never real user databases, and without testing 20 GB performance. GLOBALDB-01 through 26 are in Todo 145; new UI cases enter manual-review/pending without unauthorized promotion. Frozen migration compatibility, new/old/already-migrated databases, manual retry, missing first state, lock/commit/cleanup failures, missing disk sampling, SDK failures, reload, service admission, and process resource cleanup must be verified.

Run architecture check, typecheck, lint, affected unit tests, desktop build, and startup E2E. After development, review the actual diff, cross-end boundaries, and resource/error paths. Unrun or environment-blocked verifications are recorded explicitly; old tests passing cannot represent acceptance of the new startup experience.

## Boundary Clarifications During Implementation

- Startup-dedicated Repo connections wait for external write locks inside the Worker, and post-migration fixes also use the startup wait budget; connections close after preparation, and business Repos' 5-second policy is unchanged.
- `http_received` means only that the SDK's original request returned HTTP success. The current SDK provides no AbortSignal; a single request incomplete after 15 seconds is recorded unconfirmed without stacking new connections. Explicit failures/HTTP non-success try at most three times. This version implements no cross-restart outbox, so offline or whole-app-killed cases may have only the start event; guaranteed delivery is not claimed.
- Disk summaries without a baseline use a separate unavailable event and are not mixed into the peak distribution as 0.

- Lifecycle review correction: session preparation is also performed by a Host-owned Worker loading the companion CLI bundle's storage-only entry (virtual stdio control frames). No independent lock-holding subprocess starts, and when the Host is killed the thread ends with the process. Ordinary business Agent subprocess lifecycles are unchanged. CLI storage mode does not change the Host process name and explicitly receives cwd to resolve relative database paths.

## 2026-09-15: Host Generation and Invalid Project Directory Fixes

- Main assigns each new window-scoped Host a unique databaseStartupId as the Host coordinator's startupId, also placing it in initial and reload local ServicePort messages. It identifies only the process generation and replaces neither the database ledger, workspaceIdentity, nor task owner.
- Each window has only one valid startup relay; binding a new Host revokes the old relay's control listeners. After the old Host exits, the mirror becomes transport_closed and cannot replay ready; late old-generation states do not update the current window. The failure mirror remains readable on current-window refresh.
- The Renderer must obtain ready and the service port with the same startupId before mounting the business Root; state-first or port-first both work, while missing IDs or cross-generation pairs do not pass. Reload reuses the live Host's ID without re-executing migrations. Phone scoped attachment and remote replayable protocols are unchanged.

```text
Main assigns B -> InitLocal(B) -> Host state(B)
           `-> ServicePort(B)
Renderer: ready(B) + port(B) -> Root
          ready(A) + port(B) -> keep waiting
```

- The original Agent and global preparation share async working-directory selection: when a project path does not exist, is ENOTDIR, lacks permission, or is not a directory, the fallback directory is adopted only when the original fallback is usable; scenarios where a custom command.cwd is outside default workspace fallback retain original behavior.
- This handles only execution cwd; database opens, configuration reads, disk-full, and database permission errors continue to fail, without switching databases or creating empty-database fallbacks. After adding async preflight, cancellation/destruction/generation are rechecked before actual spawn.
- Regressions: old Host ready then exit/rebuild, late old-generation messages, both arrival orders, live-Host reload, port missing ID; real ENOTDIR, ordinary files, EACCES injection, unavailable fallback directory, and actual SQL errors still failing. E2E adds GLOBALDB-27/28, staying pending.

## 2026-09-15: Silent Startup with No Pending Migrations (Todo 146)

This section supersedes the old "all preparation stages display text" rule. See [Todo 146](../working-memory/provider-refactor/steps/todo-146-silent-database-startup.md). Normal startup shows only the Logo; initialization/upgrade, saving, and startup-completion text display only after pending migrations are confirmed to exist. Failures always display. Maintenance no longer reports migrating; empty check transactions show no upgrade results. The Host aggregates the executor's migration kinds and actual executed/committed counts, with Renderer and ARMS consuming the same-source facts. SQLite precheck is only for display; after acquiring the write lock the ledger is rechecked, and original SQL/IDs/checksums/transaction boundaries are unchanged. This round's successful session database is reused by real path; failures and new attempts do not reuse it. Silence does not mean skipping maintenance or guaranteeing zero IO.

## 2026-09-15: Report the Last Applied Number Before Migration

- Goal: combined with the current `app_version` and existing failure `migration_id`, locate the migration starting point without uploading the full ledger or checksums.
- After `BEGIN IMMEDIATE` succeeds and before any version-migration SQL executes, the executor reads the last item from the small ledger in descending ID order; frozen numbers all sort by zero-padded sequence. A newly created empty ledger records `null`; failing to acquire the lock or read successfully records the field as missing. Later commits/rollbacks must not overwrite this starting point.
- The optional `migration.lastAppliedMigrationId` passes through the existing strict startup protocol. The Host retains each identified database's starting point for this attempt, recording tasks/session databases separately, retaining on failure and clearing on retry; per-database starting points are not stuffed into cumulative migration statistics.
- At the existing `database_startup_result` moment, one additional `database_startup_baseline` is sent per database with value=1 and attributes `database_id` (existing internal identifier/hash), `database_kind` (tasks-index/session), and `last_applied_migration_id` (number/none/unknown). The event ID includes the database identifier to distinguish databases under the same attempt. After the first report there is no repetition; early faults with no identified database do not fabricate a starting-point event.
- Illegal ledger numbers do not upload their original text and are marked unknown; real read faults follow the original database-exception path. UI, disk sampling, migration SQL/checksums/transactions, phone shared-host, and continuous/replayable boundaries are all unchanged, with no new interactions, so existing GUI E2E needs no changes.

```text
SQLite acquires lock -> reads starting point -> original migration/COMMIT or failure
                  |              |
            original state protocol -> Host retains per database -> Main reports at preparation result
```

Acceptance: empty databases report none, old databases report accurate starting points, reopening reports the latest number; after another writer commits first, its result is read; execution failure retains the pre-migration number; unknown and no-record are distinguished; multiple databases are not confused, duplicate snapshots do not report repeatedly, and manual retry clears; original SQL and checksums are unchanged.

Verification record: app-side 7 files/39 items and CLI original-migration/async-lock/crash-recovery/session-store 4 files/60 items passed; root `pnpm typecheck`, `pnpm lint` (45 warnings / 0 errors), architecture (0 violations), CLI adapters/bootstrap tsc and adapters lint, and desktop tsup passed. The built real tasks Worker verified in an isolated temporary database: empty-database starting point null; with only 0003 missing, starting point 0002 with 1 item committed; reopening gives starting point 0003 with 0 items executed. No UI/E2E interactions were modified and no production ARMS events were sent; backend ingestion remains to be verified. Logs are on this machine at `/tmp/pixcode-migration-baseline-*.log`.

## Memory Boundary for Large-Table Backup and Recovery (2026-10-27)

The old implementation kept all touchedTables rows in a JS array, then synthesized the sorted rows' JSON into one string. Multi-GB session databases could exhaust heap memory first, and enlarging the heap could still trigger V8's single-string length limit. Backup, verification, and recovery must process row by row, with JS memory growing only with the largest single row, never with table row count.

```text
Original database BEGIN IMMEDIATE -> reread ledger inside lock -> estimate space row by row
  -> copy row by row to an independent backup connection, computing row digests simultaneously
  -> temporary SQLite file sorts digests -> incrementally compute table hash -> commit backup, write completion metadata
  -> original migration SQL -> original database COMMIT
```

- The shared sqlite-migrations module continues to solely own backup and recovery logic; Host/CLI add no second executor. Historical SQL, checksums, single transactions, and touchedTables scope are unchanged, and backups are not automatically skipped by data size.
- New backup metadata is version=2. Each row follows the integer and BLOB type encodings and computes the row JSON's SHA-256; fixed 32-byte digests are sorted in binary ascending order (retaining duplicate rows), then SHA-256 is computed incrementally with the `sqlite-table-v2\0` prefix. Sorting is borne by a temporary SQLite file with limited page cache and disk temporary storage; no whole-table data or whole-table strings are collected.
- Recovery accepts both version=1/2 and rejects unknown versions. The old version performs disk sorting in the original JS UTF-16 string order, then incrementally reproduces the original outer JSON array hash, keeping existing backups usable. Old programs do not support reading new backups; ordinary downgrades still do not consume migration backups.
- During recovery, a backup-database read transaction is held, verifying table by table before writing row by row to the original database; foreign-key disabling, anti-cascade, original-database single transactions, post-recovery row-count/hash/foreign-key checks, and failure rollback are retained. Untouched tables are unchanged.
- Original disk candidate directories, insufficient-space handling, and the latest-two-backups rule are retained. Database out-of-memory, corruption, and verification failures still report as real errors and are not disguised as insufficient space.
- Acceptance uses CLI independent regression: a heap-limited subprocess processes data whose total body exceeds V8's single-string limit, completing migration backup, close-reopen, and recovery; it additionally verifies v1 Unicode/integer/BLOB compatibility, v2 row-order independence and duplicate rows, backup-tamper rejection, and migration-failure rollback. GUI interactions and phone protocols are unchanged.
