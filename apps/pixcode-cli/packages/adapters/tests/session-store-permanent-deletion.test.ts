import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { SqliteSessionStore } from "../src/storage/session-store/sqlite-session-store.js";
import { SQLITE_MIGRATIONS } from "../src/storage/session-store/migrations.js";
import { inspectSessionDeletions } from "../src/storage/session-store/repositories/sessions.js";
import { sqliteMigrations, type MigrationOptions } from "@pixcode/shared/sqlite-migrations";
import type { SessionId } from "@pixcode/contracts";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("Permanent deletion migration compatibility", () => {
  const migrationId = "0025_session_permanent_deletion";
  // Pin the digest of published SQL to prevent test fixtures from changing with the implementation and missing old database checksum incompatibilities.
  const publishedChecksum = "608f3ea3aad458679a4b377968413575749f2231c88133765a088564fc20691e";

  function contentHashes(db: DatabaseSync) {
    return Object.fromEntries(
      db
        .prepare(
          "select name from sqlite_master where type='table' and name not like 'sqlite_%' and name!='schema_migration' order by name",
        )
        .all()
        .map(({ name }) => {
          if (typeof name !== "string") throw new Error("Invalid table name");
          const rows = db.prepare(`select * from "${name.replaceAll('"', '""')}"`).all();
          return [
            name,
            createHash("sha256")
              .update(JSON.stringify(rows.map((row) => JSON.stringify(row)).sort()))
              .digest("hex"),
          ];
        }),
    );
  }

  async function legacyFixture() {
    const root = await mkdtemp(join(tmpdir(), "permanent-delete-migration-"));
    roots.push(root);
    const db = new DatabaseSync(join(root, "db.sqlite"));
    const options = {
      database: "cli",
      appliedAtColumn: "time_applied",
      backupDirectories: [join(root, "backup")],
    } satisfies MigrationOptions;
    try {
      // Legacy 025 directly executed SQL; fixtures must bypass added apply to realistically simulate upgraded databases.
      await sqliteMigrations.migrate(
        db,
        SQLITE_MIGRATIONS.map((migration) =>
          migration.id === migrationId ? { ...migration, apply: undefined } : migration,
        ),
        options,
      );
      expect(
        db.prepare("select checksum from schema_migration where id=?").get(migrationId)?.checksum,
      ).toBe(publishedChecksum);
      db.exec(`
        insert into session(id,project_id,slug,directory,title,version,time_created,time_updated)
          values('kept','project','kept','/work/example','Kept session','1',1,1);
        insert into message(id,session_id,time_created,time_updated,data)
          values('message','kept',1,1,'{"text":"Kept text"}');
        insert into session_purge values('deleting','deleting','operation','["artifact"]','/work/example',null,'deleting');
        insert into session_purge values('deleted','deleted','operation','[]','/work/example',null,'deleted');
        insert into session_runtime_presence values('kept','owner',123);
      `);
      return { db, options };
    } catch (error) {
      db.close();
      throw error;
    }
  }

  it(
    "Databases that have been billed according to old SQL skip 025 and retain the ledger and all data",
    async () => {
      const { db, options } = await legacyFixture();
      try {
        const before = contentHashes(db);
        const journal = db.prepare("select * from schema_migration order by id").all();
        expect((await sqliteMigrations.migrate(db, SQLITE_MIGRATIONS, options)).applied).toEqual([]);
        expect(contentHashes(db)).toEqual(before);
        expect(db.prepare("select * from schema_migration order by id").all()).toEqual(journal);
      } finally {
        db.close();
      }
    },
    20_000,
  );

  it.each([
    { name: "No 025 structure yet", keep: [] },
    { name: "Only purge credentials table", keep: ["session_purge"] },
    { name: "Only runtime table", keep: ["session_runtime_presence"] },
    {
      name: "Has two tables and partial triggers",
      keep: ["session_purge", "session_runtime_presence", "session_purge_insert_guard"],
    },
    { name: "Has complete structure", keep: null },
  ])("Fills missing structure when not billed and $name, preserving data and restoring write protection", async ({ keep }) => {
    const { db, options } = await legacyFixture();
    try {
      const schema = () =>
        db
          .prepare(
            "select type,name,tbl_name,sql from sqlite_master where sql is not null order by name",
          )
          .all();
      const expectedSchema = schema();
      if (keep) {
        const objects = db
          .prepare(
            "select type,name from sqlite_master where sql is not null and (name glob 'session_purge*' or name='session_runtime_presence') order by type='table',name",
          )
          .all();
        for (const { type, name } of objects) {
          if (typeof type !== "string" || typeof name !== "string")
            throw new Error("Invalid schema object");
          if (!keep.includes(name)) db.exec(`drop ${type} "${name}"`);
        }
      }
      db.prepare("delete from schema_migration where id=?").run(migrationId);
      const emptyHash = createHash("sha256").update("[]").digest("hex");
      const expectedContents = {
        session_purge: emptyHash,
        session_runtime_presence: emptyHash,
        ...contentHashes(db),
      };
      expect((await sqliteMigrations.migrate(db, SQLITE_MIGRATIONS, options)).applied).toEqual([
        migrationId,
      ]);
      expect(schema()).toEqual(expectedSchema);
      expect(contentHashes(db)).toEqual(expectedContents);
      expect(
        db.prepare("select checksum from schema_migration where id=?").get(migrationId)?.checksum,
      ).toBe(publishedChecksum);
      db.exec(
        "insert or ignore into session_purge values('deleted','deleted','operation','[]','/work/example',null,'deleted')",
      );
      expect(() =>
        db.exec("insert into session_runtime_presence values('deleted','owner',123)"),
      ).toThrow("session-data.deleting");
      expect(() =>
        db.exec(
          "insert into message(id,session_id,time_created,time_updated,data) values('late','deleted',1,1,'{}')",
        ),
      ).toThrow("session-data.deleting");
      const journal = db.prepare("select * from schema_migration order by id").all();
      expect((await sqliteMigrations.migrate(db, SQLITE_MIGRATIONS, options)).applied).toEqual([]);
      expect(db.prepare("select * from schema_migration order by id").all()).toEqual(journal);
    } finally {
      db.close();
    }
  });
});
async function setup() {
  const root = await mkdtemp(join(tmpdir(), "permanent-delete-"));
  roots.push(root);
  const store = await SqliteSessionStore.open({ dbPath: join(root, "db.sqlite") });
  const session = (id: string, parentID?: string, taskType = "interactive") =>
    store.createSession({
      id: id as SessionId,
      projectID: "project" as never,
      slug: id,
      directory: "/work/example",
      title: id,
      version: "1",
      parentID: parentID as SessionId | undefined,
      taskType: taskType as never,
    });
  await session("root");
  await session("child", "root", "subagent_child");
  await session("fork", "root", "fork");
  return { store, session };
}
describe("Permanent deletion storage", () => {
  it("Purge credential prevents recreation and runtime registration, deletes owned tree while keeping independent fork", async () => {
    const { store, session } = await setup();
    try {
      const preview = await store.inspectSessionDeletion("root" as SessionId);
      expect(preview.sessionIds.sort()).toEqual(["child", "root"]);
      expect(preview.forks.map((f) => f.sessionId)).toEqual(["fork"]);
      await store.beginSessionDeletion("root" as SessionId, preview.revision, "operation", []);
      await expect(store.registerSessionRuntime("root" as SessionId)).rejects.toThrow(
        "session-data.deleting",
      );
      await store.completeSessionDeletion("root" as SessionId);
      expect(await store.getSession("root" as SessionId)).toBeNull();
      expect(await store.getSession("child" as SessionId)).toBeNull();
      expect(await store.getSession("fork" as SessionId)).not.toBeNull();
      await expect(session("root")).rejects.toThrow("session-data.deleting");
      await store.completeSessionDeletion("root" as SessionId);
    } finally {
      store.close();
    }
  });
  it("Rejects legacy plan when new child session appears after confirmation", async () => {
    const { store, session } = await setup();
    try {
      const preview = await store.inspectSessionDeletion("root" as SessionId);
      await session("newchild", "root", "subagent_child");
      await expect(
        store.beginSessionDeletion("root" as SessionId, preview.revision, "operation", []),
      ).rejects.toThrow("session-data.changed");
      expect(await store.getSession("root" as SessionId)).not.toBeNull();
    } finally {
      store.close();
    }
  });
});

/** Count only reference scan SQL (including 13 statements with artifact:// pre-filter; runtime scanning uses this marker for both schemes), passing through all other prepare calls. */
function countingReferenceScans(db: DatabaseSync) {
  const counter = { scans: 0 };
  const proxy = new Proxy(db, {
    get(target, property) {
      if (property === "prepare")
        return (sql: string) => {
          if (sql.includes("artifact://")) counter.scans++;
          return target.prepare(sql);
        };
      const value = Reflect.get(target, property, target) as unknown;
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return { db: proxy, counter };
}

describe("Batch deletion preflight", () => {
  async function batchSetup() {
    const root = await mkdtemp(join(tmpdir(), "permanent-delete-batch-"));
    roots.push(root);
    const dbPath = join(root, "db.sqlite");
    const store = await SqliteSessionStore.open({ dbPath });
    const db = new DatabaseSync(dbPath);
    const session = (id: string, parentID?: string, taskType = "interactive") =>
      store.createSession({
        id: id as SessionId,
        projectID: "project" as never,
        slug: id,
        directory: "/work/example",
        title: `Title-${id}`,
        version: "1",
        parentID: parentID as SessionId | undefined,
        taskType: taskType as never,
      });
    let seq = 0;
    const part = (sessionId: string, url: string) => {
      const id = `ref-${seq++}`;
      db.prepare(
        "INSERT INTO message(id,session_id,time_created,time_updated,data) VALUES(?,?,1,1,'{}')",
      ).run(`${id}-m`, sessionId);
      db.prepare(
        "INSERT INTO part(id,message_id,session_id,time_created,time_updated,data) VALUES(?,?,?,1,1,?)",
      ).run(id, `${id}-m`, sessionId, JSON.stringify({ url }));
    };
    return {
      store,
      db,
      session,
      part,
      close: () => {
        db.close();
        store.close();
      },
    };
  }

  it("Batch and individual preflight results are identical: cross-root references, tree-internal references, forks, workflow journal, and continuation receipts", async () => {
    const { store, db, session, part, close } = await batchSetup();
    try {
      await session("a");
      await session("a-child", "a", "subagent_child");
      await session("a-fork", "a", "fork");
      await session("b");
      await session("c");
      await session("d");
      await session("kept");
      // Artifact of a is referenced by b in the same batch: from a's perspective, b is outside the tree and counts as external.
      part("b", "zcode-artifact://a/shared");
      // References within the same tree are deleted along with the root and do not count as external.
      part("a-child", "zcode-artifact://a/private");
      // Artifact of b is referenced by a's child session; fork also references a.
      part("a-child", "zcode-artifact://b/report");
      part("a-fork", "zcode-artifact://a/shared");
      // Artifact of c only appears in the workflow journal of the kept session.
      db.exec(`INSERT INTO dwf_run(id,parent_session_id,caps_max_concurrency,status,time_created,time_updated) VALUES('run','kept',1,'completed',1,1);
        INSERT INTO dwf_event(run_id,sequence,type,payload_json,time_created) VALUES('run',1,'artifact','{"uri":"zcode-artifact://c/chart"}',1);`);
      // d has entered deleting state: retained attachments in receipts must appear in references even without referrers.
      const fresh = await store.inspectSessionDeletion("d" as SessionId);
      await store.beginSessionDeletion("d" as SessionId, fresh.revision, "op", [
        { sessionId: "d" as SessionId, artifactId: "kept-file" },
      ]);
      const ids = ["a", "b", "c", "d", "missing"] as SessionId[];
      const single = [];
      for (const id of ids) single.push(await store.inspectSessionDeletion(id));
      const batch = await store.inspectSessionDeletions(ids.map((sessionId) => ({ sessionId })));
      expect(batch).toEqual(single);
      expect(batch[0]!.forks.map((fork) => fork.sessionId)).toEqual(["a-fork"]);
      expect(batch[0]!.references).toEqual([
        {
          sessionId: "a",
          artifactId: "shared",
          referrers: [
            { sessionId: "a-fork", title: "Title-a-fork" },
            { sessionId: "b", title: "Title-b" },
          ],
        },
      ]);
      expect(batch[1]!.references.map((ref) => ref.referrers[0]!.sessionId)).toEqual(["a-child"]);
      expect(batch[2]!.references.map((ref) => ref.referrers[0]!.sessionId)).toEqual(["kept"]);
      expect(batch[3]).toMatchObject({
        deleting: true,
        references: [{ sessionId: "d", artifactId: "kept-file", referrers: [] }],
      });
      expect(batch[4]!.sessionIds).toEqual([]);
      // When scan decisions are the same, batch and individual results match; roots with retained attachments in receipts will still be scanned.
      const flags = ids.map((sessionId, index) => ({
        sessionId,
        scanArtifactReferences: index % 2 === 0,
      }));
      const singleFlags = [];
      for (const target of flags)
        singleFlags.push(
          await store.inspectSessionDeletion(target.sessionId, {
            scanArtifactReferences: target.scanArtifactReferences,
          }),
        );
      expect(await store.inspectSessionDeletions(flags)).toEqual(singleFlags);
      // Duplicate targets are calculated independently.
      expect(
        await store.inspectSessionDeletions([
          { sessionId: "a" as SessionId },
          { sessionId: "a" as SessionId },
        ]),
      ).toEqual([single[0], single[0]]);
    } finally {
      close();
    }
  });

  it("Roots without artifacts do not execute reference scans; recheck under write lock uses the same judgment", async () => {
    const { store, db, session, part, close } = await batchSetup();
    try {
      await session("a");
      await session("b");
      part("b", "zcode-artifact://a/lost");
      const counted = countingReferenceScans(db);
      const skipped = inspectSessionDeletions(
        counted.db,
        [
          { root: "a" as SessionId, scanArtifactReferences: false },
          { root: "b" as SessionId, scanArtifactReferences: false },
        ],
        "owner",
      );
      expect(counted.counter.scans).toBe(0);
      // When artifact files do not exist, they are not listed in retained attachments (spec: only scan sessions with actually existing artifacts).
      expect(skipped[0]!.references).toEqual([]);
      const scanned = inspectSessionDeletions(counted.db, [{ root: "a" as SessionId }], "owner");
      expect(counted.counter.scans).toBe(13);
      expect(scanned[0]!.references.map((ref) => ref.artifactId)).toEqual(["lost"]);
      // A revision obtained with false must pass recheck under write lock using the same judgment; differing judgments are treated as manifest changes.
      await expect(
        store.beginSessionDeletion("a" as SessionId, skipped[0]!.revision, "op", []),
      ).rejects.toThrow("session-data.changed");
      await store.beginSessionDeletion("a" as SessionId, skipped[0]!.revision, "op", [], {
        scanArtifactReferences: false,
      });
      expect((await store.inspectSessionDeletion("a" as SessionId)).deleting).toBe(true);
    } finally {
      close();
    }
  });

  it(
    "The whole batch of 300 sessions only ran one round of reference SQL, and the results were consistent with each one",
    async () => {
      const { store, db, session, part, close } = await batchSetup();
      try {
        const ids: SessionId[] = [];
        for (let index = 0; index < 300; index++) {
          const id = `s${String(index).padStart(3, "0")}`;
          await session(id);
          ids.push(id as SessionId);
        }
        // Each session references the artifact of the next session, forming a cross-root reference chain.
        for (let index = 0; index < 300; index++)
          part(ids[index]!, `zcode-artifact://${ids[(index + 1) % 300]}/file-${index}`);
        const counted = countingReferenceScans(db);
        let started = performance.now();
        const single = ids.map(
          (root) => inspectSessionDeletions(counted.db, [{ root }], "owner")[0]!,
        );
        const singleMs = performance.now() - started;
        expect(counted.counter.scans).toBe(300 * 13);
        counted.counter.scans = 0;
        started = performance.now();
        const batch = inspectSessionDeletions(
          counted.db,
          ids.map((root) => ({ root })),
          "owner",
        );
        const batchMs = performance.now() - started;
        expect(counted.counter.scans).toBe(13);
        expect(batch).toEqual(single);
        expect(batch[1]!.references[0]!.referrers).toEqual([
          { sessionId: "s000", title: "Title-s000" },
        ]);
        // Duration recorded for diagnostics only, no assertions.
        console.info(
          `[permanent-deletion] 300 roots individually ${singleMs.toFixed(1)}ms, full batch ${batchMs.toFixed(1)}ms`,
        );
      } finally {
        close();
      }
    },
    30_000,
  );
});
