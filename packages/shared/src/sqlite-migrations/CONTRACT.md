# sqlite-migrations

SQLite upgrade infrastructure shared by the CLI and the Host; it knows nothing about sessions, projects, or business ownership.

- Called only by the startup composition; business services must not trigger recovery on their own. At call time the database is not in a transaction, and the connection already sets busy_timeout.
- BEGIN IMMEDIATE serializes migration admission first; after acquiring the lock, the version is re-read. Backups are written to disk over an independent connection, the read source stays within the same snapshot, and a failed rollback does not lose the backup.
- Historical checksums are computed only from SQL.trim(). A new apply must record an immutable version with the corresponding sql, declare all written tables, and its add-column steps must be re-entrant after a table-level restore.
- Only touchedTables are backed up; the caller is responsible for declaring them completely, and fixture hash tests verify this mechanically. schema_migration is owned exclusively by the runner.
- Backup, verification, and restore are processed row by row; only single-row data enters JS, and sorting uses a temporary SQLite file with a bounded page cache. New backups with version=2 use incremental hashing over a SHA-256 digest of sorted rows, preserving duplicate rows; restore remains compatible with the version=1 original ordering/hashing format. For the format and large-table acceptance, see [startup spec](../../../../docs/desktop/database-migration-startup-gate-plan.md).
- Missing, empty, or illegal table names in touchedTables are rejected before any SQL write. The Host may specify tasks_schema_migration, preserving its time_applied and historical shape without app_version; backup metadata records the journal, and restore only cleans up the corresponding ledger.
- previousIds is only for moving a development-branch migration after the fact: all existing IDs are verified against the same SQL checksum, and when an old ID is already done, its accounting is copied to the new ID without re-running the conversion or changing old records.
- When space is insufficient, later volumes are attempted; if all are insufficient, skipped is recorded and the caller must surface it. Normal reads and normal degradation do not consume backups.
- Restore keeps the additive schema and new columns take their defaults; after restore, the corresponding migration records are deleted. Unknown migration IDs are preserved.
- The only side-effect entry points are migrate / restore; index.ts is the startup composition entry, and contract.ts is the stable port. SQLite uses the only synchronous API Node provides, while all filesystem operations are asynchronous.

The startup process shares the storage-migrate command name and strict version=1 JSON to complete the schema; SQL is still executed only by the runner of the CLI that owns the database. The completion result carries applied / backupPath / backupSkipped, errors surface as a non-zero exit, and completion frames are never faked.
