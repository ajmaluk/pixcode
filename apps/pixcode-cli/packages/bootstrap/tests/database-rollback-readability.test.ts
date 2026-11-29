import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createSessionId } from "@pixcode/contracts";
import { pixcodeMessageWithPartsSchema } from "@pixcode/shared";
import { SQLITE_MIGRATIONS } from "../../adapters/src/storage/session-store/migrations.js";
import { createSqliteSessionStore } from "../../adapters/src/storage/session-store/sqlite-session-store.js";
import { mapMessageWithParts as oldMap } from "../../adapters/tests/fixtures/staging-backup-model-readers.mjs";
import { TASK_INDEX_SCHEMA } from "../../../../../packages/services/src/session/tasksDatabase/schema-v1.js";
import { mapMessageWithParts } from "../src/pixcode-protocol/message-mapper.js";

const exec = promisify(execFile);
const migrationId = "0020_provider_model_selection";
const sessionID = createSessionId("rollback-readable-session");
const restoreScript = fileURLToPath(
  new URL(
    "../../restore-legacy-sessions-plugin/skills/restore-legacy-sessions/scripts/restore-conversation.mjs",
    import.meta.url,
  ),
);

describe("DB109: The configuration can be invalidated, and no error can be reported when reading the content of rollback and re-upgrade.", () => {
  let root: string;
  let path: string;
  let db: DatabaseSync;
  let store: Awaited<ReturnType<typeof createSqliteSessionStore>> | undefined;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "pixcode-readability-"));
    path = join(root, "session.sqlite");
    db = new DatabaseSync(path);
    db.exec(
      "CREATE TABLE schema_migration(id TEXT PRIMARY KEY, checksum TEXT NOT NULL, app_version TEXT, time_applied INTEGER NOT NULL)",
    );
    for (const migration of SQLITE_MIGRATIONS.filter((item) => item.id < migrationId)) {
      db.exec(migration.sql);
      db.prepare("INSERT INTO schema_migration VALUES(?,?,?,?)").run(
        migration.id,
        createHash("sha256").update(migration.sql.trim()).digest("hex"),
        migration.appVersion,
        1,
      );
    }
    db.prepare(
      "INSERT INTO session(id,project_id,slug,directory,title,version,time_created,time_updated) VALUES(?,?,?,?,?,?,?,?)",
    ).run(sessionID, "project", "old", root, "session title", "old", 1, 2);
  });
  afterEach(async () => {
    store?.close();
    store = undefined;
    db.close();
    await rm(root, { recursive: true, force: true });
  });

  function seedMessage(id: string, extra: Record<string, unknown>) {
    db.prepare(
      "INSERT INTO message(id,session_id,time_created,time_updated,data) VALUES(?,?,?,?,?)",
    ).run(
      id,
      sessionID,
      1,
      2,
      JSON.stringify({ role: "user", time: { created: 1 }, agent: "main", ...extra }),
    );
    db.prepare(
      "INSERT INTO part(id,message_id,session_id,time_created,time_updated,data) VALUES(?,?,?,?,?,?)",
    ).run(`${id}-body`, id, sessionID, 1, 2, JSON.stringify({ type: "text", text: `body-${id}` }));
  }

  async function readCurrent() {
    const messages = await store!.messages({ sessionID });
    return messages.map((message) =>
      pixcodeMessageWithPartsSchema.parse(mapMessageWithParts(message)),
    );
  }

  function readOld() {
    return db
      .prepare("SELECT * FROM message WHERE session_id=? ORDER BY id")
      .all(sessionID)
      .map((row) => {
        const info = { ...JSON.parse(String(row.data)), id: row.id, sessionID: row.session_id };
        const parts = db
          .prepare("SELECT * FROM part WHERE message_id=? ORDER BY id")
          .all(row.id)
          .map((part) => ({
            ...JSON.parse(String(part.data)),
            id: part.id,
            messageID: part.message_id,
            sessionID: part.session_id,
          }));
        return oldMap({ info, parts });
      });
  }

  it("The non-convertible User projection of the real migration is missing, and the old snapshot, body and ledger remain", async () => {
    for (const [id, model] of Object.entries({
      empty: {},
      partial: { providerID: "p" },
      valid: { providerID: "historical", modelID: "m" },
    })) {
      seedMessage(id, { model });
    }
    const before = readOld();
    store = await createSqliteSessionStore({ dbPath: path });
    const current = await readCurrent();
    expect(current).toHaveLength(3);
    for (const message of current) {
      expect(message.parts).toEqual([
        expect.objectContaining({ text: `body-${message.info.messageId}` }),
      ]);
      expect(message.info.model).toEqual(
        message.info.messageId === "valid" ? { providerId: "historical", modelId: "m" } : undefined,
      );
    }
    expect(readOld()).toEqual(before);
    const disk = db.prepare("SELECT * FROM message ORDER BY id").all();
    const ledger = db.prepare("SELECT * FROM schema_migration ORDER BY id").all();
    store.close();
    store = await createSqliteSessionStore({ dbPath: path });
    expect(await readCurrent()).toEqual(current);
    expect(db.prepare("SELECT * FROM message ORDER BY id").all()).toEqual(disk);
    expect(db.prepare("SELECT * FROM schema_migration ORDER BY id").all()).toEqual(ledger);
  });

  it.each([
    undefined,
    null,
    {},
    { providerId: "p" },
    { providerId: "p", modelId: "m", options: { reasoningLevel: 3 } },
  ])("Invalid new selection %j appears after accounting has been done: Do not read back the old value, do not block the protocol, and retain the content", async (modelSelection) => {
    store = await createSqliteSessionStore({ dbPath: path });
    const ledger = db.prepare("SELECT * FROM schema_migration ORDER BY id").all();
    store.close();
    store = undefined;
    seedMessage("after-rollback", {
      model: { providerID: "old-p", modelID: "old-m" },
      modelSelection,
    });
    for (const [id, value] of Object.entries({
      timeline: {
        type: "timeline",
        timelineType: "model_change",
        display: "separator",
        toModel: {},
        toModelSelection: modelSelection,
      },
      subtask: {
        type: "subtask",
        prompt: "subtask body",
        description: "description",
        agent: "worker",
        model: {},
        modelSelection,
      },
    })) {
      db.prepare(
        "INSERT INTO part(id,message_id,session_id,time_created,time_updated,data) VALUES(?,?,?,?,?,?)",
      ).run(id, "after-rollback", sessionID, 1, 2, JSON.stringify(value));
    }
    const old = readOld();
    const disk = db.prepare("SELECT * FROM message ORDER BY id").all();
    store = await createSqliteSessionStore({ dbPath: path });
    const [message] = await readCurrent();
    expect(message.info.model).toBeUndefined();
    expect(message.parts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "text", text: "body-after-rollback" }),
        expect.objectContaining({ type: "subagent", prompt: "subtask body" }),
        expect.objectContaining({ type: "timeline", timelineType: "model_change" }),
      ]),
    );
    expect(JSON.stringify(message)).not.toContain("old-p");
    expect(readOld()).toEqual(old);
    expect(db.prepare("SELECT * FROM message ORDER BY id").all()).toEqual(disk);
    expect(db.prepare("SELECT * FROM schema_migration ORDER BY id").all()).toEqual(ledger);
  });

  it("After the real restore CLI is imported, it can be opened by the old Reader, and the text can be read without relocation after upgrading.", async () => {
    store = await createSqliteSessionStore({ dbPath: path });
    const ledger = db.prepare("SELECT * FROM schema_migration ORDER BY id").all();
    store.close();
    store = undefined;
    const taskPath = join(root, "tasks.sqlite");
    const tasks = new DatabaseSync(taskPath);
    tasks.exec(TASK_INDEX_SCHEMA);
    tasks.exec("ALTER TABLE tasks ADD COLUMN searchable_text TEXT NOT NULL DEFAULT ''");
    tasks.close();
    const snapshot = join(root, "snapshot.json");
    await writeFile(
      snapshot,
      JSON.stringify({
        meta: {
          taskId: sessionID,
          workspacePath: root,
          title: "imported task",
          model: "historic-model",
          createdAt: 1,
          updatedAt: 2,
        },
        messages: [
          { role: "user", content: "imported question body", timestamp: 1 },
          { role: "assistant", content: "imported answer body", timestamp: 2 },
        ],
      }),
    );
    const result = await exec(process.execPath, [
      restoreScript,
      "--snapshot",
      snapshot,
      "--task-index",
      taskPath,
      "--cli-db",
      path,
    ]);
    expect(result.stderr).toBe("");
    const old = readOld();
    expect(old.flatMap((message) => message.parts).map((part) => part.text)).toEqual([
      "imported question body",
      "imported answer body",
    ]);
    store = await createSqliteSessionStore({ dbPath: path });
    expect(
      (await readCurrent())
        .flatMap((message) => message.parts)
        .map((part) => (part.type === "text" ? part.text : undefined)),
    ).toEqual(["imported question body", "imported answer body"]);
    expect(readOld()).toEqual(old);
    expect(db.prepare("SELECT * FROM schema_migration ORDER BY id").all()).toEqual(ledger);
    const raw = db.prepare("SELECT data FROM message WHERE id=?").get(`msg_legacy_${sessionID}_0`)!;
    expect(JSON.parse(String(raw.data))).toMatchObject({
      model: {},
      modelSelection: { providerId: "glm", modelId: "historic-model" },
    });
  });
});
