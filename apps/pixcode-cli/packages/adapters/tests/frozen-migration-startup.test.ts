import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SQLITE_MIGRATIONS } from "../src/storage/session-store/migrations.js";
import {
  runSqliteSessionMigrations,
  runSqliteSessionMigrationsAsync,
} from "../src/storage/session-store/migration-runner.js";

const SELECTION = "0020_provider_model_selection";
const REASONING = "0022_backfilled_session_reasoning";
const APPLIED_AT = 1_000;
const databases: DatabaseSync[] = [];
const checksum = (sql: string) => createHash("sha256").update(sql.trim()).digest("hex");
const legacy = { providerID: "builtin:account-provider-coding-plan", modelID: "glm-5.3", variant: "high" };

function createFixture() {
  const db = new DatabaseSync(":memory:");
  databases.push(db);
  db.exec(
    "PRAGMA foreign_keys=ON; CREATE TABLE schema_migration(id TEXT PRIMARY KEY, checksum TEXT NOT NULL, app_version TEXT, time_applied INTEGER NOT NULL)",
  );
  applyFrozen(db, SELECTION);
  return db;
}
function applyFrozen(db: DatabaseSync, before = "9999") {
  for (const migration of SQLITE_MIGRATIONS.filter((m) => m.id < before)) {
    if (db.prepare("SELECT 1 FROM schema_migration WHERE id=?").get(migration.id)) continue;
    db.exec(migration.sql);
    db.prepare("INSERT INTO schema_migration VALUES(?,?,?,?)").run(
      migration.id,
      checksum(migration.sql),
      migration.appVersion,
      APPLIED_AT,
    );
  }
}
function seedSession(db: DatabaseSync, id: string) {
  db.prepare(
    "INSERT INTO session(id,project_id,slug,directory,title,version,time_created,time_updated) VALUES(?,?,?,?,?,?,?,?)",
  ).run(id, "project", id, "/fixture", "legacy body", "old", 1, 2);
}
function message(db: DatabaseSync, session: string, id: string, data: unknown, sequence = 1) {
  db.prepare(
    "INSERT INTO message(id,session_id,time_created,time_updated,data,sequence) VALUES(?,?,?,?,?,?)",
  ).run(id, session, 10, 12, JSON.stringify(data), sequence);
}
function entry(db: DatabaseSync, session: string, data: unknown) {
  db.prepare(
    "INSERT INTO session_entry(id,session_id,type,time_created,time_updated,data) VALUES(?,?,?,?,?,?)",
  ).run(
    `${session}:runtime-model-selection`,
    session,
    "runtime/model_selection",
    1,
    2,
    JSON.stringify(data),
  );
}
function snapshot(db: DatabaseSync) {
  return Object.fromEntries(
    ["session", "message", "part", "session_entry", "schema_migration"].map((table) => [
      table,
      db.prepare(`SELECT * FROM ${table} ORDER BY id`).all(),
    ]),
  );
}
function seedSelections(db: DatabaseSync) {
  const models = [
    undefined,
    null,
    {},
    legacy,
    { ...legacy, label: "label", unknown: { body: "retained" } },
    { providerID: null },
    { providerID: 3, modelID: "x" },
    { providerID: " p ", modelID: " m ", variant: " " },
    { providerId: "new", modelId: "new" },
  ];
  for (const [i, model] of models.entries()) {
    const session = `session-${i}`;
    seedSession(db, session);
    message(db, session, `user-${i}`, { role: "user", model, unknown: ["body", 1] });
    message(
      db,
      session,
      `assistant-${i}`,
      { role: "assistant", ...legacy, providerId: "existing", reasoningLevel: "low" },
      2,
    );
    for (const [j, toModel] of models.entries()) {
      const data = {
        type: "timeline",
        timelineType: "model_change",
        fromModel: model,
        toModel,
        fromModelSelection: { existing: true },
        unknown: { text: "body", file: "attachment://ref" },
      };
      db.prepare(
        "INSERT INTO part(id,message_id,session_id,time_created,time_updated,data) VALUES(?,?,?,?,?,?)",
      ).run(`part-${i}-${j}`, `user-${i}`, session, 11, 13, JSON.stringify(data));
    }
    for (const [j, type] of ["subtask", "text", "tool"].entries()) {
      db.prepare(
        "INSERT INTO part(id,message_id,session_id,time_created,time_updated,data) VALUES(?,?,?,?,?,?)",
      ).run(
        `sub-${i}-${j}`,
        `user-${i}`,
        session,
        11,
        13,
        JSON.stringify({ type, model, text: "must not be deleted", modelSelection: null }),
      );
    }
  }
  seedSession(db, "explicit-null");
  message(db, "explicit-null", "null-old", { role: "user", model: legacy });
  // Same as sequence/time_created: the last explicit source must be selected by rowid and does not exceed null.
  message(db, "explicit-null", "null-new", { role: "user", modelSelection: null });
  seedSession(db, "entry");
  entry(db, "entry", { providerId: "custom", modelId: "x", thoughtLevel: "max", unknown: true });
  seedSession(db, "bad");
  message(db, "bad", "bad-json", {});
  db.exec("UPDATE message SET data='{' WHERE id='bad-json'");
  db.prepare(
    "INSERT INTO part(id,message_id,session_id,time_created,time_updated,data) VALUES(?,?,?,?,?,?)",
  ).run("bad-part", "bad-json", "bad", 1, 2, "{");
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const db of databases.splice(0)) db.close();
});

describe("Todo144: Start runner to keep frozen migration contract", () => {
  it.each(["sync", "async"])(
    "%s start runs the original migration: all rows, JSON, legacy fields, times, and ledger stay identical",
    async (mode) => {
      vi.spyOn(Date, "now").mockReturnValue(APPLIED_AT);
      const oldDb = createFixture();
      const nextDb = createFixture();
      for (const db of [oldDb, nextDb]) seedSelections(db);
      applyFrozen(oldDb);
      if (mode === "async") await runSqliteSessionMigrationsAsync(nextDb, ":memory:");
      else await runSqliteSessionMigrations(nextDb, ":memory:");
      expect(snapshot(nextDb)).toEqual(snapshot(oldDb));
      expect(nextDb.prepare("SELECT count(*) AS n FROM part").get()?.n).toBe(109);
    },
  );

  it("The original ledger that has been migrated can be read repeatedly; it will not be relocated after the user clears the new selection.", async () => {
    const db = createFixture();
    seedSelections(db);
    applyFrozen(db);
    db.exec("UPDATE session_entry SET data=json_set(data,'$.modelSelection',NULL)");
    const before = snapshot(db);
    await runSqliteSessionMigrations(db, ":memory:");
    applyFrozen(db);
    expect(snapshot(db)).toEqual(before);
  });

  it("If the checksum does not match, it still fails and rolls back without tampering with the ledger.", async () => {
    const db = createFixture();
    applyFrozen(db);
    db.prepare("UPDATE schema_migration SET checksum='changed' WHERE id=?").run(SELECTION);
    const before = snapshot(db);
    await expect(runSqliteSessionMigrations(db, ":memory:")).rejects.toThrow(/checksum mismatch/);
    expect(snapshot(db)).toEqual(before);
  });

  it("When the original SQL encounters a trigger that refuses to write, the entire transaction is rolled back and can be recovered by retrying.", async () => {
    const db = createFixture();
    seedSelections(db);
    db.exec(
      "CREATE TRIGGER reject_part BEFORE UPDATE ON part BEGIN SELECT RAISE(ABORT,'fixture failure'); END",
    );
    const before = snapshot(db);
    await expect(runSqliteSessionMigrations(db, ":memory:")).rejects.toThrow(/migration/);
    expect(snapshot(db)).toEqual(before);
    expect(db.isTransaction).toBe(false);
    db.exec("DROP TRIGGER reject_part");
    await runSqliteSessionMigrations(db, ":memory:");
    expect(db.prepare("SELECT 1 FROM schema_migration WHERE id=?").get(REASONING)).toBeDefined();
  });
});
