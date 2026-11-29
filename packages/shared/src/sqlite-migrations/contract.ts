import { z } from "zod";
import type { DatabaseSync } from "node:sqlite";

/** Historical SQL is a checksum input and must not be modified after release; apply is only for migrations with data backfill. */
export interface SqliteMigration {
  id: string;
  /** Keep legacy accounting when a dev-branch migration is shifted later; all existing aliases must have the same SQL checksum. */
  previousIds?: readonly string[];
  appVersion: string;
  sql: string;
  touchedTables: readonly string[];
  apply?: (db: DatabaseSync) => void;
}

export interface MigrationBackupTable {
  name: string;
  columns: string[];
  rows: number;
  hash: string;
}

export interface MigrationBackup {
  /** v2 verifies incrementally by row digest; restore still supports v1 sorted JSON hashing. */
  version: 1 | 2;
  database: string;
  journalTable?: "schema_migration" | "tasks_schema_migration";
  migrations: string[];
  tables: MigrationBackupTable[];
  skipped?: "insufficient-space";
}

export interface MigrationOptions {
  database: string;
  transactionOpen?: boolean;
  onBeforeApply?: (migrationId: string) => void | Promise<void>;
  onApplied?: (migrationId: string) => void;
  onCommitting?: () => void | Promise<void>;
  /** Preserve the three-column accounting structure of published Host task DBs; defaults to the four-column CLI/project structure. */
  journalTable?: "schema_migration" | "tasks_schema_migration";
  /** Writable volume directories ordered by priority; the first entry is usually ~/.pixcode/backup. */
  backupDirectories: readonly string[];
  /** Probe after the preferred volume fails; defaults to enumerating platform mounted volumes, and tests can inject a controlled temp directory. */
  fallbackBackupDirectories?: () => Promise<readonly string[]>;
  /** Compatible with existing CLI schema_migration column names; app uses applied_at. */
  appliedAtColumn?: "time_applied" | "applied_at";
  now?: () => number;
  onBackupSkipped?: (backup: MigrationBackup) => void;
}

export interface MigrationResult {
  applied: string[];
  backupPath?: string;
  backupSkipped: boolean;
}

export class MigrationChecksumError extends Error {
  constructor(readonly migrationId: string) {
    super(`Migration checksum mismatch: ${migrationId}`);
    this.name = "MigrationChecksumError";
  }
}

export interface SqliteMigrationsContract {
  /** Serialized admission, checksum verification, table-level backup, single-transaction migration; rolls back and throws on failure. */
  migrate(
    db: DatabaseSync,
    migrations: readonly SqliteMigration[],
    options: MigrationOptions,
  ): Promise<MigrationResult>;
  /** Engineering recovery: call after stopping business writers; disables foreign keys to prevent cascades, verifies each table, and rolls back on failure. */
  restore(db: DatabaseSync, backupPath: string): Promise<void>;
}

/** One-off CLI command before window creation; does not enter session/message protocols. */
export const STORAGE_MIGRATION_COMMAND = "storage-migrate";
export const storageMigrationReportSchema = z
  .object({
    version: z.literal(1),
    kind: z.literal("storage-migrated"),
    applied: z.array(z.string()),
    backupPath: z.string().optional(),
    backupSkipped: z.boolean(),
  })
  .strict();
