import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SESSION_ENTRY_MODEL_SELECTION, createProjectId, createSessionId } from "@pixcode/contracts";
import { createSqliteSessionStore } from "../src/storage/session-store/sqlite-session-store.js";

const sessionID = createSessionId("legacy-selection");
const oldProvider = "builtin:bigmodel-coding-plan";
const newProvider = "account:bigmodel-individual-coding-plan";
const current = {
  providerId: newProvider,
  modelId: "GLM-5.3",
  options: { reasoningLevel: "high" },
};

describe("Old Session currently selected single migration", () => {
  let root: string;
  let store: Awaited<ReturnType<typeof createSqliteSessionStore>>;
  let db: DatabaseSync;
  let opened = false;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "pixcode-selection-migration-"));
    const dbPath = join(root, "session.sqlite");
    store = await createSqliteSessionStore({ dbPath });
    opened = true;
    db = new DatabaseSync(dbPath);
    await store.createSession({
      id: sessionID,
      projectID: createProjectId("migration"),
      directory: root,
      slug: "migration",
      title: "Old history",
      version: "old",
    });
    // This fixture only uses the new version to create empty tables; delete the 0020 records that have not yet been seeded to simulate the pre-upgrade library.
    db.prepare("DELETE FROM schema_migration WHERE id = ?").run("0020_provider_model_selection");
  });
  const migrate = async (_input: { sessionID: typeof sessionID }) => {
    if (opened) store.close();
    opened = false;
    store = await createSqliteSessionStore({ dbPath: join(root, "session.sqlite") });
    opened = true;
  };
  afterEach(async () => {
    db.close();
    if (opened) store.close();
    await rm(root, { recursive: true, force: true });
  });
  const entry = async (data: unknown) =>
    store.saveSessionEntry({
      id: `${sessionID}:runtime-model-selection`,
      sessionID,
      type: SESSION_ENTRY_MODEL_SELECTION,
      touchSession: false,
      time: { created: 1, updated: 1 },
      data,
    });
  // Published fixtures write directly to disk; they cannot pass through a new version of writer and pretend to be pre-upgrade data.
  const legacyEntry = (data: unknown) => {
    db.prepare(
      "insert into session_entry(id, session_id, type, time_created, time_updated, data) values(?,?,?,?,?,?)",
    ).run(
      `${sessionID}:runtime-model-selection`,
      sessionID,
      SESSION_ENTRY_MODEL_SELECTION,
      1,
      1,
      JSON.stringify(data),
    );
  };
  const rawEntry = () =>
    JSON.parse(
      String(
        db
          .prepare("select data from session_entry where type = ?")
          .get(SESSION_ENTRY_MODEL_SELECTION)?.data,
      ),
    );
  const message = (data: unknown, id = "old-message", sequence = 1) => {
    db.prepare(
      "insert into message(id, session_id, sequence, time_created, time_updated, data) values(?,?,?,?,?,?)",
    ).run(id, sessionID, sequence, sequence, sequence, JSON.stringify(data));
  };
  const oldMessage = () =>
    message({
      role: "user",
      agent: "pixcode-agent",
      time: { created: 1 },
      model: { providerID: oldProvider, modelID: "GLM-5.3", variant: "high" },
    });
  const read = async () =>
    (await store.sessionEntries({ sessionID, type: SESSION_ENTRY_MODEL_SELECTION })).at(-1)?.data;

  it("Migrate old messages offline and fix personal identities in the same domain; old message members and task activity times remain unchanged", async () => {
    oldMessage();
    const before = db.prepare("select data from message").get();
    const sessionBefore = await store.getSession(sessionID);
    await migrate({ sessionID });
    expect(await read()).toEqual(current);
    expect(rawEntry()).toEqual({ modelSelection: current });
    expect(JSON.parse(String(db.prepare("select data from message").get()?.data))).toMatchObject(
      JSON.parse(String(before?.data)),
    );
    expect((await store.getSession(sessionID))?.time).toEqual(sessionBefore?.time);
    await migrate({ sessionID });
    expect(await read()).toEqual(current);
  });

  it.each([{}, { providerId: "current" }, current])(
    "existing current entry %j is not backfilled from old messages",
    async (data) => {
      oldMessage();
      await entry(data);
      await migrate({ sessionID });
      expect(await read()).toEqual(data);
    },
  );

  it("Corruption of old message identity options without loss of determinable model identity", async () => {
    const selection = {
      providerId: oldProvider,
      modelId: "GLM-5.3",
      options: { reasoningLevel: 42 },
    };
    message({
      role: "user",
      modelSelection: selection,
      model: { providerID: "other", modelID: "other", variant: "high" },
    });
    await migrate({
      sessionID,
    });
    expect(await read()).toEqual({ providerId: newProvider, modelId: "GLM-5.3" });
  });

  it("Repeatedly turning on idempotent, newly saved selections are not overwritten by subsequent launches", async () => {
    oldMessage();
    await Promise.all([migrate({ sessionID }), migrate({ sessionID })]);
    expect(await read()).toEqual(current);
    expect(
      db
        .prepare("select count(*) as count from session_entry where type = ?")
        .get(SESSION_ENTRY_MODEL_SELECTION)?.count,
    ).toBe(1);
    const userSelection = {
      providerId: "custom",
      modelId: "user-chosen",
      options: { reasoningLevel: "low" },
    };
    await entry(userSelection);
    await migrate({ sessionID });
    expect(await read()).toEqual(userSelection);
  });

  it("Recent messages already have the current structure and do not look for alternatives to older messages", async () => {
    oldMessage();
    message({ role: "user", modelSelection: {} }, "current-message", 2);
    await migrate({ sessionID });
    expect(await read()).toBeUndefined();
  });

  it("Unknown retired status is not bound by default, and the old record remains unchanged.", async () => {
    legacyEntry({ providerId: "builtin:unknown", modelId: "old-model", thoughtLevel: "high" });
    const before = db.prepare("select data from session_entry").get();
    await migrate({ sessionID });
    expect(db.prepare("select data from session_entry").get()).toEqual(before);
  });

  it("The thoughtLevel of the really old entry is only moved into options during a one-way migration", async () => {
    legacyEntry({ providerId: "custom", modelId: "old-model", thoughtLevel: "low" });
    await migrate({ sessionID });
    const row = db
      .prepare("select data from session_entry where type = ?")
      .get(SESSION_ENTRY_MODEL_SELECTION);
    expect(JSON.parse(String(row?.data))).toEqual({
      providerId: "custom",
      modelId: "old-model",
      thoughtLevel: "low",
      modelSelection: {
        providerId: "custom",
        modelId: "old-model",
        options: { reasoningLevel: "low" },
      },
    });
  });

  it.each([undefined, "high"])(
    "keeps the old identity/level and other fields; a normal update changes only new members: %s",
    async (thoughtLevel) => {
      const legacy = {
        providerId: oldProvider,
        modelId: "GLM-5.3",
        ...(thoughtLevel ? { thoughtLevel } : {}),
        note: { preserve: true },
      };
      legacyEntry(legacy);
      expect(await read()).toBeUndefined();
      await migrate({ sessionID });
      const migrated = {
        providerId: newProvider,
        modelId: "GLM-5.3",
        ...(thoughtLevel ? { options: { reasoningLevel: thoughtLevel } } : {}),
      };
      expect(rawEntry()).toEqual({ ...legacy, modelSelection: migrated });
      expect(await read()).toEqual(migrated);
      const next = { providerId: "custom", modelId: "next-model" };
      await entry(next);
      await migrate({ sessionID });
      expect(rawEntry()).toEqual({ ...legacy, modelSelection: next });
      // Source: 790884b1ce Old reader-only field projection of server-operations.ts:3931-3953.
      // This does not mean that the old app has been launched; checking the real JSON with this projection still restores the old identity and variant.
      const oldReader = (candidate: Record<string, unknown>) => {
        const modelId = typeof candidate.modelId === "string" ? candidate.modelId.trim() : "";
        const providerId =
          typeof candidate.providerId === "string" ? candidate.providerId.trim() : "";
        if (!modelId || !providerId) return undefined;
        const thoughtLevel =
          typeof candidate.thoughtLevel === "string" ? candidate.thoughtLevel.trim() : "";
        return {
          model: { modelId, providerId, ...(thoughtLevel ? { variant: thoughtLevel } : {}) },
          ...(thoughtLevel ? { thoughtLevel } : {}),
        };
      };
      expect(oldReader(rawEntry())).toEqual(oldReader(legacy));
      store.close();
      store = await createSqliteSessionStore({ dbPath: join(root, "session.sqlite") });
      expect(await read()).toEqual(next);
    },
  );

  it("Custom models without old gears are only migrated once", async () => {
    const legacy = { providerId: "custom-provider", modelId: "custom/model" };
    legacyEntry(legacy);
    await migrate({ sessionID });
    expect(rawEntry()).toEqual({ ...legacy, modelSelection: legacy });
    const before = db.prepare("select * from session_entry").get();
    await migrate({ sessionID });
    expect(db.prepare("select * from session_entry").get()).toEqual(before);
  });

  it.each([null, {}, { providerId: "new" }])(
    "new selection %j does not revive retained old fields/messages",
    async (selection) => {
      const legacy = { providerId: oldProvider, modelId: "GLM-5.3", thoughtLevel: "high" };
      legacyEntry(legacy);
      oldMessage();
      await migrate({ sessionID });
      await entry(selection);
      store.close();
      store = await createSqliteSessionStore({ dbPath: join(root, "session.sqlite") });
      await migrate({ sessionID });
      expect(rawEntry()).toEqual({ ...legacy, modelSelection: selection });
      expect(await read()).toEqual(selection);
    },
  );

  it("Database write failure does not corrupt old snapshots or leave behind partial migrations", async () => {
    legacyEntry({ providerId: oldProvider, modelId: "GLM-5.3", thoughtLevel: "high" });
    const before = db.prepare("select * from session_entry").get();
    db.exec(
      "create trigger block_selection_update before update on session_entry begin select raise(abort, 'fixture write failure'); end",
    );
    await expect(migrate({ sessionID })).rejects.toMatchObject({
      cause: expect.objectContaining({ message: "fixture write failure" }),
    });
    expect(db.prepare("select * from session_entry").get()).toEqual(before);
    db.exec("drop trigger block_selection_update");
    await migrate({ sessionID });
    expect(await read()).toEqual(current);
  });
});
