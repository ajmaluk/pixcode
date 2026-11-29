import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import type { SessionId } from "@pixcode/contracts";
import { SqliteSessionStore } from "../../adapters/src/storage/session-store/sqlite-session-store.js";
import { createNodeSessionDataFiles } from "../../adapters/src/storage/session-data-files/index.js";
import { NodeToolArtifactStore } from "../../adapters/src/storage/index.js";
import {
  v4SessionDeletionPreviewBatchParamsSchema,
  v4SessionDeletionPreviewBatchResultSchema,
} from "@pixcode/shared/pixcode-protocol-v4";
import {
  previewSessionDeletionWith,
  previewSessionDeletionsWith,
  executeSessionDeletionWith,
  type SessionDeletionHost,
} from "../src/pixcode-protocol/session-data/permanent-deletion.js";
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});
const params = { sessionId: "root", workspace: { workspacePath: "/work/example" } };
async function setup() {
  const root = await mkdtemp(join(tmpdir(), "permanent-deletion-runtime-"));
  const dbPath = join(root, "db.sqlite");
  const store = await SqliteSessionStore.open({ dbPath });
  const db = new DatabaseSync(dbPath);
  cleanups.push(async () => {
    db.close();
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  for (const [id, parentID, taskType] of [
    ["root", undefined, "interactive"],
    ["child", "root", "subagent_child"],
    ["fork", "root", "interactive"],
  ] as const)
    await store.createSession({
      id: id as SessionId,
      projectID: "project" as never,
      slug: id,
      directory: params.workspace.workspacePath,
      title: id,
      version: "1",
      parentID: parentID as SessionId | undefined,
      taskType,
    });
  db.prepare(
    "INSERT INTO message(id,session_id,time_created,time_updated,data) VALUES('m','fork',1,1,'{}')",
  ).run();
  db.prepare(
    "INSERT INTO part(id,message_id,session_id,time_created,time_updated,data) VALUES('p','m','fork',1,1,?)",
  ).run(JSON.stringify({ url: "pixcode-artifact://root/shared" }));
  const dir = join(root, "artifacts", "root");
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "shared.png"), "shared");
  await writeFile(join(dir, "private.txt"), "private");
  const files = createNodeSessionDataFiles({
    cliStorageRoot: root,
    memoryRoot: () => join(root, "memories", "projects", "unused", "memory"),
  });
  const busy = new Set<string>();
  const host: SessionDeletionHost = {
    store,
    files,
    busy: (id) => busy.has(id),
    release: async () => {},
    forget: () => {},
  };
  const execute = async (revision: string) =>
    executeSessionDeletionWith(host, { ...params, revision, operationId: "op" });
  return { root, dbPath, db, store, dir, host, busy, execute };
}
describe("Archive permanently delete execution surface", () => {
  it("Keep the fork and reference files, physically delete the body, and repeat the request to return completed", async () => {
    const { root, host, store, dir, execute, db } = await setup();
    // Use real text to verify row-level cleanup. Don't just use getSession to hide records as evidence of permanent deletion.
    for (const id of ["root", "child"]) {
      db.prepare(
        "INSERT INTO message(id,session_id,time_created,time_updated,data) VALUES(?,?,1,1,?)",
      ).run(`${id}-message`, id, '{"role":"user","text":"E2E_PRIVATE_BODY"}');
      db.prepare(
        "INSERT INTO part(id,message_id,session_id,time_created,time_updated,data) VALUES(?,?,?,1,1,?)",
      ).run(`${id}-part`, `${id}-message`, id, '{"type":"text","text":"E2E_PRIVATE_BODY"}');
    }
    db.exec(
      "INSERT INTO input_history(id,project_id,session_id,text,kind,time_created) VALUES('history','project','root','E2E_PRIVATE_INPUT','prompt',1)",
    );
    db.exec(
      "INSERT INTO dwf_run(id,parent_session_id,caps_max_concurrency,status,time_created,time_updated) VALUES('owned-run','root',1,'completed',1,1)",
    );
    db.exec(
      `INSERT INTO dwf_event(run_id,sequence,type,payload_json,time_created) VALUES('owned-run',1,'result','{"text":"E2E_PRIVATE_WORKFLOW"}',1)`,
    );
    await writeFile(join(root, "workspace-file.txt"), "E2E_KEEP_WORKSPACE");
    const preview = await previewSessionDeletionWith(host, params);
    expect(preview.forks.map((f) => f.sessionId)).toEqual(["fork"]);
    expect(preview.retainedArtifacts[0]?.fileName).toBe("shared.png");
    expect(preview.deletedFiles).toBe(1);
    expect((await execute(preview.revision)).status).toBe("deleted");
    expect(await store.getSession("root" as SessionId)).toBeNull();
    expect(await store.getSession("fork" as SessionId)).not.toBeNull();
    expect(await readFile(join(dir, "shared.png"), "utf8")).toBe("shared");
    const artifacts = new NodeToolArtifactStore({
      rootDir: join(root, "artifacts"),
      imageCacheRootDir: join(root, "image-cache"),
      videoCacheRootDir: join(root, "video-cache"),
    });
    expect(
      Buffer.from(
        (await artifacts.readToolResultBinaryArtifact({ uri: "pixcode-artifact://root/shared" }))
          .bytes,
      ).toString(),
    ).toBe("shared");
    await expect(readFile(join(dir, "private.txt"))).rejects.toThrow();
    expect(db.prepare("SELECT 1 FROM session WHERE id IN ('root','child')").get()).toBeUndefined();
    for (const table of ["message", "part", "input_history"])
      expect(
        db.prepare(`SELECT 1 FROM ${table} WHERE session_id IN ('root','child')`).get(),
      ).toBeUndefined();
    expect(db.prepare("SELECT 1 FROM dwf_event WHERE run_id='owned-run'").get()).toBeUndefined();
    expect(await readFile(join(root, "workspace-file.txt"), "utf8")).toBe("E2E_KEEP_WORKSPACE");
    expect((await execute(preview.revision)).status).toBe("deleted");
  });
  it("Workflow product record references from other sessions are also retained as attachments", async () => {
    const { host, db } = await setup();
    db.exec(`UPDATE part SET data='{}';
      INSERT INTO dwf_run(id,parent_session_id,caps_max_concurrency,status,time_created,time_updated) VALUES('run','fork',1,'completed',1,1);
      INSERT INTO dwf_event(run_id,sequence,type,payload_json,time_created) VALUES('run',1,'artifact','{"uri":"pixcode-artifact://root/shared"}',1);`);
    expect(
      (await previewSessionDeletionWith(host, params)).retainedArtifacts.map(
        (file) => file.fileName,
      ),
    ).toEqual(["shared.png"]);
  });
  it("Running owned child prevents entire tree from being deleted", async () => {
    const { host, busy, execute, store } = await setup();
    const preview = await previewSessionDeletionWith(host, params);
    busy.add("child");
    expect(await execute(preview.revision)).toMatchObject({ status: "blocked", reason: "running" });
    expect(await store.getSession("root" as SessionId)).not.toBeNull();
  });
  it("Newly added documents after pre-checking require re-confirmation", async () => {
    const { host, dir, execute, store } = await setup();
    const preview = await previewSessionDeletionWith(host, params);
    await writeFile(join(dir, "new.txt"), "new");
    expect(await execute(preview.revision)).toMatchObject({ status: "blocked", reason: "changed" });
    expect(await store.getSession("root" as SessionId)).not.toBeNull();
  });
  it("New external references added after pre-checking require re-checking, and late references are rejected after admission.", async () => {
    const { host, db, store, execute } = await setup();
    const preview = await previewSessionDeletionWith(host, params);
    db.prepare("UPDATE part SET data=? WHERE id='p'").run(
      JSON.stringify({
        url: "pixcode-artifact://root/private",
      }),
    );
    expect(await execute(preview.revision)).toMatchObject({ status: "blocked", reason: "changed" });
    expect(db.prepare("SELECT 1 FROM session_purge").get()).toBeUndefined();
    const fresh = await store.inspectSessionDeletion("root" as SessionId);
    await store.beginSessionDeletion("root" as SessionId, fresh.revision, "op", []);
    expect(() =>
      db.prepare("UPDATE part SET data=? WHERE id='p'").run(
        JSON.stringify({
          url: "pixcode-artifact://root/shared",
        }),
      ),
    ).toThrow("session-data.deleting");
    expect(() =>
      db
        .prepare(
          "INSERT INTO dwf_run(id,parent_session_id,caps_max_concurrency,status,time_created,time_updated) VALUES('late-run','root',1,'running',1,1)",
        )
        .run(),
    ).toThrow("session-data.deleting");
  });
  it("Database failed after file cleanup, new storage connection continued with persistent credentials", async () => {
    const { host, store, dir, dbPath, execute } = await setup();
    const preview = await previewSessionDeletionWith(host, params);
    host.store = {
      inspectSessionDeletions: store.inspectSessionDeletions.bind(store),
      beginSessionDeletion: store.beginSessionDeletion.bind(store),
      completeSessionDeletion: async () => {
        throw new Error("injected SQL failure");
      },
    };
    expect((await execute(preview.revision)).status).toBe("incomplete");
    await expect(readFile(join(dir, "private.txt"))).rejects.toThrow();
    const reopened = await SqliteSessionStore.open({ dbPath });
    try {
      expect(await reopened.getSession("root" as SessionId)).toBeNull();
      expect((await reopened.inspectSessionDeletion("root" as SessionId)).deleting).toBe(true);
      host.store = reopened;
      expect((await execute(preview.revision)).status).toBe("deleted");
      expect(await readFile(join(dir, "shared.png"), "utf8")).toBe("shared");
    } finally {
      reopened.close();
    }
  });
  it("Partial failure leaves a write barrier, and retrying only completes the remainder.", async () => {
    const { host, execute, store, db } = await setup();
    const preview = await previewSessionDeletionWith(host, params);
    const remove = host.files.removeSession;
    host.files.removeSession = async () => {
      throw Object.assign(new Error("locked"), { code: "EBUSY" });
    };
    expect((await execute(preview.revision)).status).toBe("incomplete");
    expect(await store.getSession("root" as SessionId)).toBeNull();
    expect(db.prepare("SELECT 1 FROM session WHERE id='root'").get()).toBeDefined();
    expect(() =>
      db
        .prepare(
          "INSERT INTO message(id,session_id,time_created,time_updated,data) VALUES('late','root',1,1,'{}')",
        )
        .run(),
    ).toThrow("session-data.deleting");
    host.files.removeSession = remove;
    expect((await execute(preview.revision)).status).toBe("deleted");
  });
  it("Mutually exclusive runtime across connections and rejects wrong directory identity", async () => {
    const { host, store, dbPath, execute } = await setup();
    const other = await SqliteSessionStore.open({ dbPath });
    try {
      const preview = await previewSessionDeletionWith(host, params);
      await other.registerSessionRuntime("root" as SessionId);
      expect(await execute(preview.revision)).toMatchObject({
        status: "blocked",
        reason: "in-use",
      });
      await other.unregisterSessionRuntime("root" as SessionId);
      await expect(
        previewSessionDeletionWith(host, { ...params, workspace: { workspacePath: "/other" } }),
      ).rejects.toThrow("identity-mismatch");
      expect(await store.getSession("root" as SessionId)).not.toBeNull();
    } finally {
      other.close();
    }
  });
});

describe("Archive permanent deletion batch preflight", () => {
  async function withSecondRoot() {
    const context = await setup();
    // other does not have any product files, but there is a reference to it in the library (the file has been lost).
    await context.store.createSession({
      id: "other" as SessionId,
      projectID: "project" as never,
      slug: "other",
      directory: params.workspace.workspacePath,
      title: "other",
      version: "1",
      taskType: "interactive",
    });
    context.db
      .prepare(
        "INSERT INTO part(id,message_id,session_id,time_created,time_updated,data) VALUES('p-lost','m','fork',1,1,?)",
      )
      .run(JSON.stringify({ url: "pixcode-artifact://other/lost" }));
    const scans: Array<{ sessionId: string; scanArtifactReferences?: boolean }> = [];
    const inspect = context.store.inspectSessionDeletions.bind(context.store);
    context.host.store = {
      inspectSessionDeletions: async (targets) => {
        scans.push(...targets);
        return inspect(targets);
      },
      beginSessionDeletion: context.store.beginSessionDeletion.bind(context.store),
      completeSessionDeletion: context.store.completeSessionDeletion.bind(context.store),
    };
    return { ...context, scans };
  }
  const other = { sessionId: "other", workspace: params.workspace };

  it("Strict parameter verification: at least 1 item, at most 100 items, reject redundant fields and illegal session IDs", () => {
    const parse = (value: unknown) => v4SessionDeletionPreviewBatchParamsSchema.safeParse(value);
    expect(parse({ items: [params] }).success).toBe(true);
    expect(parse({ items: [] }).success).toBe(false);
    expect(parse({ items: Array.from({ length: 101 }, () => params) }).success).toBe(false);
    expect(parse({ items: [params], extra: 1 }).success).toBe(false);
    expect(parse({ items: [{ ...params, sessionId: "../x" }] }).success).toBe(false);
    expect(parse({ items: [{ ...params, revision: "r" }] }).success).toBe(false);
  });

  it("The results are returned item by item in order, consistent with single-item preflight; single-item errors do not affect other items", async () => {
    const { host } = await withSecondRoot();
    const items = [
      params,
      { ...params, workspace: { workspacePath: "/other" } },
      other,
      { sessionId: "ghost", workspace: params.workspace },
    ];
    const batch = await previewSessionDeletionsWith(host, { items });
    expect(v4SessionDeletionPreviewBatchResultSchema.parse(batch)).toEqual(batch);
    expect(batch.results).toEqual([
      { preview: await previewSessionDeletionWith(host, params) },
      { error: { code: "session-data.identity-mismatch" } },
      { preview: await previewSessionDeletionWith(host, other) },
      { preview: await previewSessionDeletionWith(host, items[3]!) },
    ]);
    expect(batch.results[3]).toMatchObject({ preview: { blockedReason: "not-found" } });
  });

  it("The storage exception of a certain root will only be recorded as this error, and other roots in the same batch will return as usual.", async () => {
    const { host, db } = await withSecondRoot();
    const expected = await previewSessionDeletionWith(host, params);
    // The deletion credentials of other are damaged: the entire batch of storage calls will throw an error. You should recheck them one by one and only let other fail.
    db.prepare(
      "INSERT INTO session_purge(session_id,root_id,operation_id,retained_artifacts,workspace_path,workspace_identity,state) VALUES('other','other','op-bad','not-json',?,NULL,'deleting')",
    ).run(params.workspace.workspacePath);
    const batch = await previewSessionDeletionsWith(host, { items: [params, other] });
    expect(batch.results[0]).toEqual({ preview: expected });
    expect(batch.results[1]).toHaveProperty("error.code");
  });

  it("Only the root with product files is scanned for references; dangling references without product roots are not listed as reserved attachments", async () => {
    const { host, scans } = await withSecondRoot();
    const batch = await previewSessionDeletionsWith(host, { items: [params, other] });
    // The first round of the entire batch is checked as no product; the root has an artifact file, and the second round only scans references for it.
    expect(scans).toEqual([
      { sessionId: "root", scanArtifactReferences: false },
      { sessionId: "other", scanArtifactReferences: false },
      { sessionId: "root", scanArtifactReferences: true },
    ]);
    const [rootResult, otherResult] = batch.results;
    expect(rootResult).toMatchObject({
      preview: { retainedArtifacts: [{ fileName: "shared.png" }] },
    });
    expect(otherResult).toMatchObject({ preview: { retainedArtifacts: [], deletedFiles: 0 } });
  });

  it("Batch preflight revisions can be executed directly; running and changes are still rejected during the execution phase", async () => {
    const { host, busy, store, dir } = await withSecondRoot();
    const [rootResult, otherResult] = (
      await previewSessionDeletionsWith(host, { items: [params, other] })
    ).results;
    if (!rootResult || !("preview" in rootResult) || !otherResult || !("preview" in otherResult))
      throw new Error("preview missing");
    busy.add("child");
    expect(
      await executeSessionDeletionWith(host, {
        ...params,
        revision: rootResult.preview.revision,
        operationId: "op-root",
      }),
    ).toMatchObject({ status: "blocked", reason: "running" });
    busy.delete("child");
    await writeFile(join(dir, "late.txt"), "late");
    expect(
      await executeSessionDeletionWith(host, {
        ...params,
        revision: rootResult.preview.revision,
        operationId: "op-root",
      }),
    ).toMatchObject({ status: "blocked", reason: "changed" });
    expect(await store.getSession("root" as SessionId)).not.toBeNull();
    // No product root: Both pre-check and write-lock recheck skip reference scanning, the revision is consistent, and the deletion is successful.
    expect(
      await executeSessionDeletionWith(host, {
        ...other,
        revision: otherResult.preview.revision,
        operationId: "op-other",
      }),
    ).toMatchObject({ status: "deleted", retainedArtifacts: 0 });
    expect(await store.getSession("other" as SessionId)).toBeNull();
  });
});
