# Task SQLite Index

> Historical documentation: 2026-09 virtual project re-engineering has replaced the operational model of this paper. Current behavior by[Virtual project design](../superpowers/specs/2026-09-09-virtual-project-design.md)Yes. Grouping Tables By[Group View](../ui/task-grouped-view.md)Resume to run state, add `task_group_admissions` (a) Record the initial grouping and creation of a placement; Workspace Bootstream is no longer executed. CLI Have the conversation fact, Host has the project and the organizational state. Only historical design records are presented below.

## Scope

`~/.pixcode/v2/tasks-index.sqlite` is the app/host-side index for task list queries. PixCode Agent owns core session content and runtime state; the sqlite index owns fast list metadata and product shell state.

The index is not a replacement for PixCode Protocol session snapshots.

## Bank level migration (Todo109)

`tasks-index.sqlite` Still holding. Automation and Off-Peak Table. Three Repos to reuse before open reading and writing `runTasksDatabaseMigrations`; Library Level `tasks_schema_migration` Checksum for registered migration only; To be applied to migration by `BEGIN IMMEDIATE` Serial review and application, failed rollback and failure. `0001_adopt_task_schema` To take over eight existing tables, historical supplements and indexes; `0002_provider_selection` It's settled. Automation Convert. Only new migrations can be added, no changes may be made SQL, freeze conversions or their semantic versions. Checksum Overwrite Declaration SQL/List of columns and convert semantic versions without using the function text that will be modified by the packager.

### R3 Additional tables are included in the bank books

Reason for repair: R3 Controller/Source Repo built his own forms, added columns, bypassed it. `tasks_schema_migration` Checksum and door-to-door prohibition. Structure upgrade unified by `runTasksDatabaseMigrations` Execute, select the migration pool for the call:

- Default `base` Keep it in place. `0001`–`0003`; Do Not Create Controller/Source Exclusive table.
- `controller-remote` Apply `0004_controller_remote_identity`Take over. `controller_remote_identity_migrations`; Audit records are maintained.
- `source-server` Apply `0005_source_server_workspace_schema`, take over the current structure of the lias, merge the ledger, conflits and the old v1/v2/v3 Upgrade. Old `workspace_migration_schema_version=3` Keep only the old binary compatible, with a formal execution record `tasks_schema_migration` Whichever is applicable; The takeover was met with an explicit rejection of an older version of the future format.

The three pools share the books of the same physical library and `BEGIN IMMEDIATE` Executor, in any initialization order, applies the respective collections and does not trigger the unrelated sheet/model selection conversion when reading only source management information. All new migrations are compatible with "the form already exists but the official books are not registered". Yes, I do. migration/checksum No change, when failed the structure rolls back with the bookkeeping, and does not add manual success records. Checksum must override the freeze SQL Converts semantics with structure.

#### Read-only restart of migration completed

`dc16292fa1` After decrypting the migration access to the Controller reconnection with the Source workspace, the migration also applies for a writing lock, bypassing a read-only path where there are no pending migration data. Real. WAL When another connection in the library holds a writing lock, the parent version is about 1-2 ms completed and the target version is waiting for about 5 seconds to report `database is locked`.

Fixing the boundary is the Apple Library Migration Executor and the Source Session entry:

- Physical library books are still the only applied status without adding process-level caches or changing history SQL, checksum, identity.
- When all of the selected migrations are registered and checksum is consistent, you return only after validation and do not apply for writing locks.
- When account book or migration is missing, obtain `BEGIN IMMEDIATE` and then reread the account book; and initializes the transaction by serializing the structure and successfully recording the atom submission. Checksum's non-conformity is still a clear failure, not masked by a lock error.
- Agent Complete start-up of the migration to continue holding the original level of the bank; This time only changes the lock-in conditions when reopening, without changing workspace information, merger plan, UI/RPC or desktop continuous/ mobile replayable border.

```text
Reconnect/Source query → Read-only ledger and checksum
                      ├─ All registered → Return
                      └─ There are missing items → Write lock → In-lock review → Structure upgrade + accounting → Submit
```

Return to `remoteSchemaMigrations.test.ts` Real SQLite Double Connection Overwrite: Moved Controller Unsourced Line Reconnection, Source Management Query, already lias session parsing held at another connection WAL It's all good when you're writing the lock. The successful book/business audit remained the same and the error checksum was still rejected. Continue to implement the new library with initialization and failure roll-back examples. \_Other Organiser E2E The operating contract remains unchanged; Press Remote Matrix `R3A-P-02`, the migration lock branch is covered by a real storage integration and does not copy the Electron examples of each database status.

2026-09-15 Restoration Validation: three new cases first `dc16292fa1` Rewind All `database is locked`, re-modify the entrance; App/Source 6 test files 60, Agent All 57 of the three storage/displaced files were passed. Root type checks, Lint (57 with warnings, 0 errors), structural checks (0 violations) pass. Not running desktop/cellular E2E or Windows/Linux (b) Return; Evidence limited to macOS Node 24.14.0 real SQLite integration.

```text
Controller / Source pending application migration → same database transaction lock → structure upgrade + successful ledger
                                                     ↓ After submission
                             Workspace data migration (still has independent backup, progress, and recovery records)
```

CLI `db.sqlite` It's... `pixcode_database_identity` By shared `0024_session_database_identity` Inclusion of definitions `schema_migration`. Agent Initialization is the same as taking over re-use before the source merge SQL(b) Checksum and the application of the original language; Only use the separate tab to migrate, not run. Agent Other migrations. Table does not generate or overwrite information; Its value is still managed by the freezing merger plan. The old back-up take-over was also subject to the same door-bargain, registered but clearly failed when the structure was damaged and did not restore the form disguise.

Unpublished migration number by CLI Harmonized distribution of inventories:`0023_session_soft_delete_outcome` Pick up. `0024_session_database_identity`In both versions, CLI `0.16.9`. The migration test check complete ID, the four-digit number only and the list are added by number to prevent the merging of different branches and the repetition of the numbering. This time only amends the number of the office. SQL No change with checksum, no new old ID aliases. The developers stop the old writing process and back up, then check ID, checksum and old versions in a single transaction, fix the id status ID and the wrong fillout soft-delete `3.12.0`; Retain implementation time and operational data and do not re-run migrations again.

Validation of new libraries covering real SQLite, stock sheet take-over, V2 missing columns, re-opening, checksum mismatches, failure roll-backs, multiconnection initialization, and Agent/Source Two sequences. Only change the storage structure for initialization, no change UI/RPC, workspace key, merge decision or desktop continuous/ cell phone replayable link.

#### 2026-09-15 Authentication records

- Restoration of baseline `b7881b4c2fe08e5f2b50d89db3e9dea96521c795`. Real temporary SQLite Controller/Source/Agent (a) Lack of formal accounting, and the fact that the source is not bound by the infusion of the book failure; Fix it and pass. Could not close temporary folder:%s
- App/Source 54 of the 7 test documents adopted; Agent 4 test files stored/moved 76 passed; Upon reconstruction, an additional 16 applications were adopted, bringing the total number of inspections to 146 without repetition. Include the restoration of the old v2 genuine missing column, late-to-air exclusion, multi-line initialization, checksum, transaction roll-back, Agent/Source Initialize the order. Contrast HEAD Real module confirmed 22 old Agent Define identical, 3 old App book records (inclusive) checksum/Time) does not change.
- Root `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed` and changes in the document formatAgent adapters `npm run typecheck` Passed after reconstructing expired constracts dist.
- Press Agent Request execution `npm test -- --run`:120 failed in file 11, 87 failed in 1750, 1659 passed, 4 jumped; There is also a missing module for config suit. It is not the record of this special adoption. Restore with TemporaryVitest Loader HEAD 2 migration modules, 5 associated failed files still exist and 51 failed (model options fixure, signature configuration, MCP Environment and missing catalog module. The failure of the old product runtime replay disappeared after reconstruction. Full load session and overtime in focus rerun through. The remaining extension tests failed to fully complete the baseline attribution and did not extend the repairs.
- Agent adapters `npm run lint` It's still multiple files. `max-lines` (a) Excessive stoppage; Includes an old 900-line definition file. No old changes this time SQL To split/close the door.
- No real user database operated, no desktop/cell phone live or Windows/Linux Joint returns; Not this time. UI/RPC Interactive change, already remotely interactive E2E The operational steps remain the same. Agent Schema must be pressed before publishing
  - Revert this code by retaining new tables/books and old compatible tags; Do not delete schema rows, do not rerun finished data merge. The data migration malfunctions continue to use the original backup and business recovery portal and are not manually completed to remove the blockages.

```text
Any Repo is opened for the first time → library-level ledger/transaction → all tables are ready → Repo reads and writes normally
Other Repo / other processes → Same ledger verification → Skip the applied version
```

Old column and timetamp not allowed Provider Conversion coverage; Normal Reader/Sends only new rows. Automation It's... JSON `null` This means that the default configuration is explicitly used. SQL NULL indicates that the configuration is missing and needs to be rechecked. The new and old format records generated by rollbacks are not duplicated by existing migrations, but must still be listed and opened. Off-Peak Missing Provider , the old selection does not search for the current account to guess, does not change Ticket or read to replace; The lack of configuration affects only subsequent eligibility for execution. TaskIndex Linked Cleanup and Projection Maintenance does not belong to Provider Convert.

## Responsibilities

- Keep task list queries fast without starting every workspace agent.
- Persist product shell state such as title, pinned, archived, deleted, unread, and title override.
- Store a compact `PixCodeTaskMeta` snapshot in `meta_json` for list rendering.
- Store bounded searchable text for global task search.
- Keep remote workspace identity isolation consistent through `workspaceKey = workspaceIdentity?.trim() || workspacePath`.

## Table

The `tasks` table is keyed by `(workspace_key, task_id)`.

Core columns:

- `workspace_key`
- `workspace_path`
- `workspace_identity`
- `task_id`
- `title`
- `task_status`
- `provider`
- `mode`
- `model`
- `migration_source`
- `forked_from_task_id`
- `created_at`
- `updated_at`
- `unread_at`
- `last_unread_at`
- `pinned`
- `archived`
- `deleted`
- `title_overridden`
- `searchable_text`
- `meta_json`

Indexes cover active workspace list queries, pinned list queries, archived list queries, deleted list queries, recent global timeline, and bounded text search.

## Runtime Rules

- Writes are serialized per `(workspace_key, task_id)` to avoid concurrent metadata overwrites.
- `unread_at` is the current unread membership/CAS marker. `last_unread_at` is an internal allocation watermark that survives clearing `unread_at`; repository writes allocate each new unread marker above that watermark so same-millisecond writes and clock rollback cannot reuse a stale compare-and-clear version.
- `unread_at` is authoritative over the copy in `meta_json`. Writes that do not explicitly mutate unread state must preserve the current row value at the SQLite conflict boundary, so a stale snapshot from another Host cannot roll back a newer marker.
- Every task-index connection uses a bounded SQLite busy timeout. Additive schema migrations are idempotent under concurrent Host startup: after lock contention, a duplicate-column result is accepted only when the column is present.
- `meta_json` is parsed with `pixcodeTaskMetaSchema`; invalid rows fall back to scalar columns and log a warning.
- SQLite row columns are authoritative for entity coordinates: reads must overwrite `meta_json` values with `task_id` and `workspace_path`. Because `(workspace_key, task_id)` is the actual query/primary-key boundary, a valid remote `workspace_key` is authoritative over a missing or stale `workspace_identity` projection; non-remote rows use the identity column only when it equals `workspace_key`. This keeps list queries and sessions-index joins on the same isolation key without ever falling back to a remote path.
- `searchable_text` is capped so long tasks cannot grow the sqlite file without bound.
- Query scopes must pass `workspaceIdentity` for remote workspaces; `workspacePath` remains the execution/display path.
- Task-list queries and dynamic workspace-event listeners are passive observers. Registering either one must not start a workspace Agent runtime, reconnect a remote workspace, or promote a dormant runtime retry.
- The desktop Main startup warmup is an explicit lifecycle action rather than a task-list side effect. When multiple local workspaces are restored, it may start at most three deduplicated targets selected from the last active workspace and persisted recent-project order. A failed warmup does not pull in a fourth target.
- The task-index `sessions-index` / `workspace-config` ingestion subscriptions attach only after an explicit workspace operation has made that exact `workspaceKey` runtime available. Their subscribe and retry paths use an `existing-only` policy, so a stopped runtime returns to dormant state instead of being started by observation.
- Runtime availability is keyed by `workspaceIdentity?.trim() || workspacePath`. An available event for one SSH, WSL, or Docker identity must not attach observers belonging to another identity with the same execution path.
- The first authoritative `sessions-index` snapshot is a silent reconciliation boundary: non-draft sessions seed only missing task rows, existing product-shell state is never overwritten, and no per-row list-change broadcast is emitted. This keeps late attachment/reconnect safe without replaying historical terminal events or causing a startup broadcast storm.

## Relationship To Session State

PixCode Agent session state remains authoritative for messages, model/runtime settings, permission requests, stream events, and active turn state.

The task index may cache enough metadata for list rendering, but it must not become the source of truth for session content. Missing rows are seeded from the authoritative `sessions-index` summary during initial reconciliation; opening, resuming, or completing a task later enriches that row from the full session snapshot (including model and searchable message text).

### Index read profile(2026-09-30)

Host task-index Return Source`resyncTaskIndexRowFromAgent`:`phase.completed/error`,`meta.titleUpdated`, `session.became-visible`) Call `session/read` Timeband `contentProfile: "index"`:

```text
task-index syncer ──session/read {runtimePolicy: existing-only, contentProfile: "index"}──▶ CLI
                                                          │ according to index Read all message/part, analyze item by item
                                                          │ SQLite first crops the unused display content and then calculates the original snapshot
                                                          │ Then only strip the large payload fields (no adding or deleting message/part)
task-index syncer ◀──Same structure snapshot (tens of KB~hundreds of KB, not 15 MB)──┘
   └─ buildMetaFromSnapshot / searchableText / hasUserVisibleContent: The result is consistent with full byte by byte
```

- Segregation Rule`elideSessionSnapshotForIndex`,`@pixcode/shared`: Tool part `state.input` → `{}`, `state.output/raw/error` → `""`,`state.metadata` → `{}`; It's not like I'm going to be alone. `text` → `""`; File part `data:` URL → `data:,`.msage Number & Order,`info`All parts of it. `type/id/metadata`, text/compaction/timeline/subagent Waits for all other parts to remain as they are.
- Why didn't you use it? `messageLimit`: It keeps a tail N, while a searchable text takes the initial 200K character, a header returns the first real user message, a visible judgement looks at the whole message, and the end changes the index result.
- Reason for revision: Old realization of full snapshot, long session single line NDJSON Up to 15 MB (mainly 3 MB level tool output), Host 15 MB per round JSON/zod (a) Parsing; task index actually uses only text, info and part structures.
- This is a read view only for task index: other `session/read` No caller to pass on. `index`The snapshot is not allowed back. UI/conversation Status.default or default `full` Behavior remains unchanged.

#### Read memory constraints (2026-11-11)

- `SessionStorePort.messages` It's... `contentProfile: "index"` is the intermediate reading view for the build index snapshot: SQLite emptys only ahead of time `text`It's a pending tool. `state.raw`It's called "completed Tool." `state.output`I don't know what you're talking about. `state.error`. It's still the end of it. `elideSessionSnapshotForIndex` Execute the complete cropping.
- Tools `input`Two floors. `metadata`Time, state, message info, text/file/compaction/timeline (a) All data are retained;`TodoWrite` Grouping and Source Decision Dependence input/metadata, cannot be cut in advance by the final index shape.
- Message & Part Unlimited, Do Not Change the Existing Sorting active-branch (a) Selection; Do not add caches, database writing or restore actions. The default/fulll is still reading the full text. Both readings are article-by-article, part-part, avoiding retaining full originals at the same time JSON Line arrays.
- Under the same persistent input, the new index response must be equal to the old full response to the result of the final index cropping, including title, text, visibility, running state, usage, Goal stats and todo groups; The index reading cannot affect subsequent full reading.
- This optimization does not limit the total size of the body, tool input, metadata or photo attachments; It lowers reading peaks and doesn't constitute the whole thing. CLI. The fixed memory ceiling.
- Backcheck to overwrite index and full cut response value equal, goal/Mass/to-do delivery, full after reading remains the same, tools are isolated from cross-sessions.macOS Arm64, Electron 44.7.0 / Node 24.21.0, 11,136 messages, about 32 KiB per assistant, stage sampled JS peak from 999 MiB to 464 MiB, index response SHA-256 Same; This does not mean that a specific breakdown of a user has been repeated or repaired.

## Task Status Projection

`task_status` is a product task state, not a direct mirror of `session.status`.

- `session.status=running|waiting|paused` maps to `task_status=running` when the snapshot still has active runtime.
- `session.status=error|completed` maps directly to the same terminal task status.
- `session.status=idle` only means the agent engine has no active turn. If the latest user-visible assistant message has a completed timestamp and is not a tool-call continuation boundary, the task status is `completed`.
- `projection.lastError` takes precedence over a previously completed assistant message, because provider failures can happen before a new assistant message is persisted.

All snapshot-to-task-status callers must use the shared projection helper from `@pixcode/shared`. UI projection, service adapter, and sqlite index sync must not carry separate copies of this logic, otherwise switching workspaces can restore a task from a different terminal-status interpretation than the one used while streaming.

## Implementation

- `packages/services/src/session/taskIndexRepo.ts`
- `packages/services/src/session/pixcodeTaskService.ts`
- `packages/services/src/pixcode-agent/pixcodeTaskIndexSyncer.ts`
- `packages/shared/src/pixcode-task-types.ts`
- `docs/ui/pinned-task-storage.md`
