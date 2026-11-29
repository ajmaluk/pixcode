import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import {
  runSqliteSessionMigrations,
  runSqliteSessionMigrationsAsync,
  type SqliteMigrationProgress,
} from "../src/storage/session-store/migration-runner.js";
import { runSessionDatabaseIdentityMigration } from "@pixcode/shared/sqlite-migrations";
it("Source accounting fails and rolls back the new table. Both Agent and Source reject the existing checksum damage.", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`CREATE TABLE schema_migration (id TEXT PRIMARY KEY, checksum TEXT NOT NULL, app_version TEXT, time_applied INTEGER NOT NULL);
      CREATE TRIGGER reject_identity BEFORE INSERT ON schema_migration
      WHEN NEW.id='0024_session_database_identity'
      BEGIN SELECT RAISE(ABORT, 'injected identity ledger failure'); END;`);
    expect(() => runSessionDatabaseIdentityMigration(db)).toThrow(
      "injected identity ledger failure",
    );
    expect(
      db.prepare("SELECT 1 FROM sqlite_master WHERE name='pixcode_database_identity'").get(),
    ).toBeUndefined();
    expect(db.prepare("SELECT * FROM schema_migration").all()).toEqual([]);
    db.exec("DROP TRIGGER reject_identity");
    runSessionDatabaseIdentityMigration(db);
    db.exec("UPDATE schema_migration SET checksum='broken'");
    expect(() => runSessionDatabaseIdentityMigration(db)).toThrow(/checksum mismatch/);
    await expect(runSqliteSessionMigrations(db, ":memory:")).rejects.toThrow(/checksum mismatch/);
    // Agent's earlier migrations are also rolled back within the same transaction, and corrupted records will not be overwritten.
    expect(db.prepare("SELECT id, checksum FROM schema_migration").all()).toEqual([
      { id: "0024_session_database_identity", checksum: "broken" },
    ]);
  } finally {
    db.close();
  }
});

it("Agent officially migrates and takes over the existing Source identity, without overwriting generations and opening it repeatedly does not change the ledger.", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`CREATE TABLE pixcode_database_identity (scope TEXT PRIMARY KEY, identity TEXT NOT NULL);
      INSERT INTO pixcode_database_identity VALUES ('session', 'existing-generation')`);
    await runSqliteSessionMigrations(db, ":memory:");
    expect(
      db.prepare("SELECT id FROM schema_migration WHERE id='0024_session_database_identity'").get(),
    ).toEqual({
      id: "0024_session_database_identity",
    });
    const ledger = db.prepare("SELECT * FROM schema_migration ORDER BY id").all();
    await runSqliteSessionMigrations(db, ":memory:");
    expect(db.prepare("SELECT * FROM schema_migration ORDER BY id").all()).toEqual(ledger);
    expect(db.prepare("SELECT identity FROM pixcode_database_identity").get()).toEqual({
      identity: "existing-generation",
    });
  } finally {
    db.close();
  }
});

it("Agent/Source share application primitives, and the real execution number is retained when identity SQL succeeds but accounting fails.", async () => {
  const db = new DatabaseSync(":memory:");
  const states: SqliteMigrationProgress[] = [];
  try {
    await expect(
      runSqliteSessionMigrationsAsync(db, ":memory:", {
        onProgress: async (state) => {
          states.push(state);
          if (
            state.phase === "migrating" &&
            state.migrationId === "0024_session_database_identity"
          ) {
            db.exec(`CREATE TRIGGER reject_identity BEFORE INSERT ON schema_migration
              WHEN NEW.id='0024_session_database_identity'
              BEGIN SELECT RAISE(ABORT, 'injected identity ledger failure'); END;`);
          }
        },
      }),
    ).rejects.toMatchObject({ kind: "sql_failed", migrationId: "0024_session_database_identity" });
    expect(states.at(-1)).toMatchObject({
      phase: "failed",
      migration: { kind: "initialize", executedCount: 24, committedCount: 0 },
    });
    expect(db.isTransaction).toBe(false);
    expect(
      db.prepare("SELECT 1 FROM sqlite_master WHERE name='pixcode_database_identity'").get(),
    ).toBeUndefined();
    expect(
      db.prepare("SELECT 1 FROM sqlite_master WHERE name='schema_migration'").get(),
    ).toBeUndefined();
  } finally {
    db.close();
  }
});
