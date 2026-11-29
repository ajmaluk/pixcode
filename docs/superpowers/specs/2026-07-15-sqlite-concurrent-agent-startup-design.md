# SQLite More Agent Co-starter design.

## Background

PixCode The local and teleworking areas will be independent. Agent Process; Under the same system user Agent Share `~/.pixcode/cli/db/db.sqlite`. Window Level SSH Most popling allows the same SSH Multiple workspaces on the host start in parallel after the host is ready Agent As a result, initialization of the database must support the simultaneous entry of multiple processes.

2026-07-15 `mac-studio` Two remote workspaces were observed up there at the same time: two Agent Enter SQLite migration, one of which is thrown in migration prelude `database is locked` And quit. App, all I saw was... `PixCode agent transport closed` And it's as if another workspace of the same group is not reconnected.

Existing `migration-runner` Execute first `pragma journal_mode = wal`, and then set `pragma busy_timeout = 5000`; In the meantime, `schema_migration` The table is also located outside the migration transport. Therefore, the first initialization operation requiring a database lock does not have to wait or be serialized for protection.

## Conduct contract

1. Local and Remote Agent Must use the same session-store Starts the entry and simultaneous semantics without adding a branch of the workspace type.
2. Multiple Agent SQLite is the sole authority for the initialisation order when opening the same session DVD at the same time; UI, Host and SSH Reconnection level does not cover serialized database migration.
3. Database connections must be limited from the time they are opened, and cannot wait until the first locking operation.
4. WAL journal Mode Initialization only competes with external writers `SQLITE_BUSY` (a) Perform a limited re-test; `SQLITE_LOCKED` Quick-forward error, avoiding confrontation with the connection, etc. Already. WAL Do not duplicate journal mode writing.
5. `schema_migration` Form-building, checksum verification, non-application of migration and migration records must be located in the same location `BEGIN IMMEDIATE` Transaction. The second process must be rechecked after the writing lock, and no duplicate of the submitted migration should be performed.
6. After the lock waiting period, the database must be closed and returned to structure `lock_timeout`; checksum mismatch, SQL Errors, opening failure, etc., are not allowed to be retried or downgraded.
7. After the migration, a sessionStorePort, database path, session data model and reading and writing is available API No change. The order in which local workspaces start, read and write history, restore session functions and call cannot be changed.
8. `:memory:` Store Keep SQLite Native `memory` journal mode; It doesn't cross process sharing, it doesn't force switching WAL, existing local tests and injection paths continue to be available.

## Start Sequence

```text
Agent A                                  Agent B
   |                                        |
   +-- open DB (busy timeout active)        +-- open DB (busy timeout active)
   +-- ensure WAL --------------------------+-- ensure WAL / observe WAL
   +-- BEGIN IMMEDIATE (lock owner)          +-- BEGIN IMMEDIATE (wait)
   +-- create migration table               |
   +-- verify/apply migrations              |
   +-- COMMIT ------------------------------+-- acquire lock
                                            +-- verify migrations (no-op)
                                            +-- COMMIT
   +-- startup continues                    +-- startup continues
```

## Non-target

- Not the same. SSH Most of the workspace is changed to a serial reconnection.
- Do not split session DB for every workspace.
- Do not hold migration locks in UI, desktop Main, Host or replay.
- Not All Agent Start failed to try again without distinction.

## Return Authentication

1. Two real ones. Agent Process opens the same brand-new DB, both of which complete the migration, eventually the migration id only and complete.
2. One. Agent Holds the migration lock while another Agent Wait and succeed when the former is submitted, not throw it away immediately. `database is locked`; The co-generation process test requires a double running to magnify the competitive window.
3. Return when lock continues beyond the deadline `SqliteSessionMigrationError(kind=lock_timeout)`.
4. Checksum mismatch still returning immediately `checksum_mismatch`, will not be locked and tried again.
5. Yes, I do. session-store The single test is passed to prove that the creation, reading, and restoration paths used in the local workspace are not re-enacted.
6. `:memory:` Still can complete the entire migration and verify that local bootstream's injections are the same.

## 2026-09-14 Large library startup replenishment

CLI/TUI Start with Protocol to switch to a walk-in entrance; WAL and BEGIN External lock waiting to share 60 minutes budget, single-time busy 25ms, walk away 10-2000ms. (a) The synchronous constructor retains the original 5-second compatibility portal; The 5-second policy for business connections is restored when the migration is over. SQLite Long SQL It's still running simultaneously, but every stage of the control frame is first flush. Host/UI Process isolation allows for continued demonstration.

Migration/The books are still all in the same place. IMMEDIATE Questions, ready only COMMIT Sent after success. History SQL/ID/checksum No change, white list equivalent implementers are used only for entries that have not been recorded. Full design, error and verification of boundary. `docs/desktop/database-migration-startup-gate-plan.md` With Todo 144; Host tasks-index Initialization is not included in this load.
