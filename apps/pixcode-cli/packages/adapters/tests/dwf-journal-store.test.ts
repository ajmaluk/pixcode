import {
  applySqliteSchemaMigration,
  ensureSqliteSchemaMigrationTable,
} from "@pixcode/shared/sqlite-migrations";
import { SQLITE_MIGRATIONS } from "../src/storage/session-store/migrations.js";
/**
 * Test of SQLite version of JournalStorePort (dwf_* tables).
 *
 * Two layers: shared contract suite (same as memory implementation, from `@pixcode/dynamic-workflow/testing`) +
 * The memory implementation cannot express the exclusive semantics of SQLite at all - the records are still there after the cross-process is restarted, the event sequence number continues to grow,
 * run deletes the cascade and clears actor/node/event. The latter is the real purpose of roadmap step 8.
 */

import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, describe, expect, it, vi } from "vitest";
import type {
  ActorRecord,
  Caps,
  JournalStorePort,
  NodeRecord,
  RunRecord,
} from "@pixcode/dynamic-workflow";
import { runJournalStoreContract } from "@pixcode/dynamic-workflow/testing";
import type { DwfRunIntrospectionQueries, DwfRunSessionListItem } from "../src/storage/index.js";
import { createDwfJournalStore, createSqliteSessionStore } from "../src/storage/index.js";
import { runSqliteSessionMigrations } from "../src/storage/session-store/migration-runner.js";

const openDatabases: DatabaseSync[] = [];

/** Each call opens a new migrated library; the contract suite requires that implementations do not share state with each other. */
function openJournalDb(dbPath = ":memory:"): { db: DatabaseSync; journal: JournalStorePort } {
  const db = new DatabaseSync(dbPath);
  openDatabases.push(db);
  // Journal synchronization factory only loads frozen schema; asynchronous startup, backup and locking are verified by migration-specific tests.
  db.exec("BEGIN IMMEDIATE");
  ensureSqliteSchemaMigrationTable(db);
  for (const migration of SQLITE_MIGRATIONS) applySqliteSchemaMigration(db, migration);
  db.exec("COMMIT");
  return { db, journal: createDwfJournalStore(db) };
}

afterAll(() => {
  for (const db of openDatabases) {
    try {
      db.close();
    } catch {
      // A library for testing; a shutdown failure should not mask a true assertion failure.
    }
  }
});

runJournalStoreContract(() => openJournalDb().journal);

const CAPS: Caps = { maxConcurrency: 4 };

const RUN: RunRecord = {
  runId: "dwf_run_1",
  parentSessionId: "ses_parent",
  cwd: "/repo",
  scriptText: "const planner = agent('planner');",
  scriptHash: "sha-1",
  caps: CAPS,
  spentTokens: 0,
  status: "running",
};

const ACTOR: ActorRecord = {
  runId: RUN.runId,
  siteId: "actor#1",
  ordinal: 1,
  name: "planner",
  persona: { name: "planner", system: "plan carefully" },
  sessionId: "ses_actor",
  // The frozen persona is stored separately from the model actually run by the subagent, and both must survive across restarts.
  resolvedModel: "anthropic/haiku",
};

const NODE: NodeRecord = {
  runId: RUN.runId,
  siteId: "ask#1",
  ordinal: 1,
  kind: "ask",
  actorSiteId: "actor#1",
  actorOrdinal: 1,
  actorSeq: 0,
  inputHash: "abc123",
  status: "completed",
  result: { plan: ["step one", "step two"], nested: { depth: 2 } },
  stats: { tokens: 120, toolCalls: 2, turns: 1 },
};

describe("SQLite dwf journal store", () => {
  it("survives closing and reopening the database file", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-dwf-journal-"));
    const dbPath = join(tempRoot, "session.sqlite");

    try {
      const first = await createSqliteSessionStore({ dbPath });
      const journal = first.workflowJournalStore();
      journal.createRun(RUN);
      journal.putActor(ACTOR);
      journal.putNode(NODE);
      journal.appendEvent(RUN.runId, { type: "run-started", runId: RUN.runId, caps: CAPS });
      journal.appendEvent(RUN.runId, { type: "log", message: "before the crash" });
      // The last usage writeback before settlement: resume must see it instead of starting over from scratch.
      journal.updateRunUsage(RUN.runId, 120);
      first.close();

      const second = await createSqliteSessionStore({ dbPath });
      const resumed = second.workflowJournalStore();

      expect(resumed.getRun(RUN.runId)).toEqual({ ...RUN, spentTokens: 120 });
      expect(resumed.getActor(RUN.runId, "actor#1", 1)).toEqual(ACTOR);
      expect(resumed.getNode(RUN.runId, "ask#1", 1)).toEqual(NODE);
      expect(resumed.listActors(RUN.runId, { withPersona: true })).toEqual([ACTOR]);
      expect(resumed.listNodes(RUN.runId, { kinds: "all", withResult: true })).toEqual([NODE]);
      expect(
        resumed.listEvents(RUN.runId, { types: "all", reportItems: "all" }).map((e) => e.sequence),
      ).toEqual([0, 1]);

      // The event sequence number continues to grow across resumes (engine-assigned, monotonic across resumes).
      // Assert using toMatchObject: appending will also bring back the writing time (StoredEvent.timeCreated), and this use case
      // It's the sequence number, not the clock - the clock is pegged by the contract suite's timeCreated use case.
      expect(
        resumed.appendEvent(RUN.runId, { type: "log", message: "after resume" }),
      ).toMatchObject({
        sequence: 2,
        event: { type: "log", message: "after resume" },
      });
      expect(
        resumed.listEvents(RUN.runId, { types: "all", reportItems: "all" }).at(-1)?.event,
      ).toEqual({
        type: "log",
        message: "after resume",
      });
      second.close();
    } finally {
      await rm(tempRoot, { force: true, recursive: true });
    }
  });

  // Second writer of `caps_max_concurrency` (docs/dynamic-workflow/concurrency.md
  // "Two bounds on a run"). The contract suite has nailed read and write semantics; here it nails two things that the memory implementation cannot express:
  // UPDATE really only lists this column (the rest of the columns are unchanged), and the new value is still there when restarted across processes - resume inherits it.
  it("retunes caps_max_concurrency in place, touching no other column", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-dwf-journal-caps-"));
    const dbPath = join(tempRoot, "session.sqlite");
    try {
      const first = await createSqliteSessionStore({ dbPath });
      const journal = first.workflowJournalStore();
      journal.createRun(RUN);
      journal.updateRunUsage(RUN.runId, 120);
      journal.updateRunCaps(RUN.runId, { maxConcurrency: 2 });

      // In the same library, every column except caps is still the same as when the run was created.
      expect(journal.getRun(RUN.runId)).toEqual({
        ...RUN,
        caps: { maxConcurrency: 2 },
        spentTokens: 120,
      });
      first.close();

      const second = await createSqliteSessionStore({ dbPath });
      expect(second.workflowJournalStore().getRun(RUN.runId)?.caps).toEqual({ maxConcurrency: 2 });
      second.close();
    } finally {
      await rm(tempRoot, { force: true, recursive: true });
    }
  });

  it("cascades a run delete to its actors, nodes and events", async () => {
    const { db, journal } = openJournalDb();
    journal.createRun(RUN);
    journal.createRun({ ...RUN, runId: "dwf_run_2" });
    journal.putActor(ACTOR);
    journal.putNode(NODE);
    journal.appendEvent(RUN.runId, { type: "log", message: "doomed" });
    journal.putActor({ ...ACTOR, runId: "dwf_run_2" });

    db.prepare("delete from dwf_run where id = ?").run(RUN.runId);

    expect(journal.getRun(RUN.runId)).toBeUndefined();
    expect(journal.listActors(RUN.runId, { withPersona: true })).toEqual([]);
    expect(journal.listNodes(RUN.runId, { kinds: "all", withResult: true })).toEqual([]);
    expect(journal.listEvents(RUN.runId, { types: "all", reportItems: "all" })).toEqual([]);
    // The cascade only eats deleted run lines.
    expect(journal.listActors("dwf_run_2", { withPersona: true })).toHaveLength(1);
  });

  it("rejects an actor belonging to no run", async () => {
    // FK is on (migration runner sets pragma foreign_keys = on), orphan writes must fail on the spot,
    // Rather than leaving a record that can never be read back. The semantics of orphan events and null/absent results have been changed by the shared contract
    // The kit checks both implementations together, and here I only mention that FK itself does take effect.
    const { journal } = openJournalDb();
    expect(() => journal.putActor({ ...ACTOR, runId: "ghost" })).toThrow();
  });

  it("run products survive across database file restarts", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-dwf-result-"));
    const dbPath = join(tempRoot, "session.sqlite");

    try {
      const first = await createSqliteSessionStore({ dbPath });
      const journal = first.workflowJournalStore();
      journal.createRun(RUN);
      journal.updateRunStatus(RUN.runId, "completed", {
        result: { report: "done", steps: [1, 2, 3] },
      });
      first.close();

      // The persistence aspect of the desktop actual bug: once the process exits, the product must still be read back from the journal.
      const second = await createSqliteSessionStore({ dbPath });
      const resumed = second.workflowJournalStore().getRun(RUN.runId);
      expect(resumed?.status).toBe("completed");
      expect(resumed?.result).toEqual({ report: "done", steps: [1, 2, 3] });
      second.close();
    } finally {
      await rm(tempRoot, { force: true, recursive: true });
    }
  });

  it("result_json is NULL and the old row is not decoded and result is absent.", async () => {
    // Run row dropped before 0020: The column is newly added and the value is NULL. decodeRun must return a message without a result key
    // Record, rather than undefined values ​​or throwing errors - otherwise all historical runs will not be read after the upgrade.
    const { db, journal } = openJournalDb();
    journal.createRun(RUN);
    db.prepare("update dwf_run set result_json = null where id = ?").run(RUN.runId);

    const record = journal.getRun(RUN.runId);
    expect(record).toEqual(RUN);
    expect("result" in (record ?? {})).toBe(false);
  });

  it("Old rows where resolved_model is NULL are not decoded and resolvedModel is absent.", async () => {
    // 0023 Actor lines that were previously dropped into the library (and lines that have not been parsed by the host): must be resolved without a resolvedModel key
    // Log instead of undefined values ​​or throwing errors. The stalls in the persona are independent of this column.
    const { db, journal } = openJournalDb();
    journal.createRun(RUN);
    journal.putActor(ACTOR);
    db.prepare("update dwf_actor set resolved_model = null where run_id = ?").run(RUN.runId);

    const record = journal.getActor(RUN.runId, "actor#1", 1);
    expect(record).toEqual({ ...ACTOR, resolvedModel: undefined });
    expect("resolvedModel" in (record ?? {})).toBe(false);
    // persona is still in persona_json: losing the model record does not mean losing the identity.
    expect(record?.persona?.system).toBe("plan carefully");
  });

  it("When rewriting the same key, only resolved_model is replaced, persona and session_id are retained as they are.", async () => {
    // In production, this is exactly the read and write shape of `journalActorResolvedModel` on the driver side: putActor is a complete replacement,
    // Therefore, "only update the parsing result" must be completed by the caller with the remaining fields, and the storage layer must faithfully copy it.
    const { journal } = openJournalDb();
    journal.createRun(RUN);
    journal.putActor(ACTOR);
    journal.putActor({ ...ACTOR, resolvedModel: "anthropic/sonnet" });

    expect(journal.getActor(RUN.runId, "actor#1", 1)).toEqual({
      ...ACTOR,
      resolvedModel: "anthropic/sonnet",
    });
    expect(journal.listActors(RUN.runId, { withPersona: true })).toHaveLength(1);
  });

  it("The final state and product are written in one stroke: a single UPDATE contains status and result_json at the same time", async () => {
    // Writing in two strokes will create a crash window of "completed but product lost", which is the type of loss that this column wants to close.
    const { db, journal } = openJournalDb();
    journal.createRun(RUN);
    journal.updateRunStatus(RUN.runId, "completed", { result: "artifact text" });

    const row = db
      .prepare("select status, result_json from dwf_run where id = ?")
      .get(RUN.runId) as { result_json: string | null; status: string } | undefined;
    expect(row?.status).toBe("completed");
    expect(row?.result_json).toBe(JSON.stringify("artifact text"));
  });

  it("CHECK still rejects a non-existent kind", async () => {
    // The significance of rebuilding CHECK is that it is still blocking: releasing a value does not mean tearing down the gate.
    const { journal } = openJournalDb();
    journal.createRun(RUN);
    expect(() =>
      journal.putNode({
        runId: RUN.runId,
        siteId: "bogus#1",
        ordinal: 1,
        kind: "made-up" as NodeRecord["kind"],
        inputHash: "h",
        status: "completed",
      }),
    ).toThrow();
  });

  // CHECK of `kind` contains 'world-run' (journalized command execution of world.run, docs/dynamic-workflow/authoring.md).
  it('dwf_node accepts kind:"world-run" and reads it back verbatim', async () => {
    const { journal } = openJournalDb();
    journal.createRun(RUN);
    const worldRun: NodeRecord = {
      runId: RUN.runId,
      siteId: "world-read#3",
      ordinal: 2,
      kind: "world-run",
      inputHash: "h-run",
      status: "completed",
      result: { exitCode: 1, stdout: "", stderr: "proof failed" },
    };
    journal.putNode(worldRun);
    expect(journal.getNode(RUN.runId, "world-read#3", 2)).toEqual(worldRun);
  });

  it("dwf_node with input_json column: bounded input read back unchanged, ask line absent", async () => {
    // "what ran" for workspace transcript (docs/dynamic-workflow/transcript-and-notifications.md).
    const { db, journal } = openJournalDb();
    journal.createRun(RUN);
    const worldRun: NodeRecord = {
      runId: RUN.runId,
      siteId: "world-read#4",
      ordinal: 1,
      kind: "world-run",
      inputHash: "h-in",
      input: { op: "run", args: ["pnpm", ["vitest", "run", "--changed"], { timeoutMs: 60_000 }] },
      status: "running",
    };
    journal.putNode(worldRun);
    expect(journal.getNode(RUN.runId, "world-read#4", 1)).toEqual(worldRun);
    // The settlement is that the entire upsert: input must be returned along with it, rather than being wiped to NULL.
    const settled: NodeRecord = {
      ...worldRun,
      status: "completed",
      result: { exitCode: 1, stdout: "FAIL", stderr: "" },
    };
    journal.putNode(settled);
    expect(journal.getNode(RUN.runId, "world-read#4", 1)).toEqual(settled);
    const column = db
      .prepare("select input_json from dwf_node where site_id = ?")
      .get("world-read#4") as { input_json: string | null };
    expect(JSON.parse(column.input_json ?? "null")).toEqual(worldRun.input);
    journal.putNode(NODE);
    const ask = journal.getNode(RUN.runId, NODE.siteId, NODE.ordinal);
    expect(ask !== undefined && "input" in ask).toBe(false);
  });

  it("input_json is NULL old row decoding does not explode and input is absent", async () => {
    const { db, journal } = openJournalDb();
    journal.createRun(RUN);
    db.prepare(
      `insert into dwf_node (run_id, site_id, ordinal, kind, input_hash, status, result_json, time_created, time_updated)
       values (?, ?, ?, 'world-read', 'h', 'completed', ?, 1, 2)`,
    ).run(RUN.runId, "world-read#9", 1, JSON.stringify("file body"));
    const row = journal.getNode(RUN.runId, "world-read#9", 1);
    expect(row).toBeDefined();
    expect(row !== undefined && "input" in row).toBe(false);
    expect(row?.result).toBe("file body");
  });

  it("listWorldNodes only returns world-read / world-run lines, in order of drop-in, with timestamp and number of text bytes, without text.", async () => {
    const { journal } = openJournalDb();
    const queries = journal as unknown as DwfRunIntrospectionQueries;
    journal.createRun(RUN);
    journal.putNode(NODE);
    journal.putNode({
      runId: RUN.runId,
      siteId: "world-read#2",
      ordinal: 1,
      kind: "world-read",
      inputHash: "a",
      input: { op: "read", args: ["src/x.ts"] },
      status: "completed",
      result: "export const x = 1;\n",
    });
    journal.putNode({
      runId: RUN.runId,
      siteId: "world-read#3",
      ordinal: 1,
      kind: "world-run",
      inputHash: "b",
      input: { op: "run", args: ["lake", ["build"]] },
      status: "running",
    });
    journal.putNode({
      runId: RUN.runId,
      siteId: "report#1",
      ordinal: 1,
      kind: "report",
      inputHash: "r",
      status: "completed",
      result: { finding: "x" },
    });
    const rows = queries.listWorldNodes(RUN.runId);
    expect(rows.map((row) => row.siteId)).toEqual(["world-read#2", "world-read#3"]);
    expect(rows[0]).toMatchObject({
      kind: "world-read",
      status: "completed",
      input: { op: "read", args: ["src/x.ts"] },
      resultBytes: JSON.stringify("export const x = 1;\n").length,
    });
    expect("result" in rows[0]!).toBe(false);
    expect(typeof rows[0]!.timeCreated).toBe("number");
    expect(typeof rows[0]!.timeUpdated).toBe("number");
    expect("resultBytes" in rows[1]!).toBe(false);
    expect(queries.listWorldNodes("dwfrun-unknown")).toEqual([]);
  });

  it("listWorldNodes uses SQLite's JSON functions to calculate summaries in the library: array count, run's exitCode and output bytes", async () => {
    const { journal } = openJournalDb();
    const queries = journal as unknown as DwfRunIntrospectionQueries;
    journal.createRun(RUN);
    journal.putNode({
      runId: RUN.runId,
      siteId: "world-read#1",
      ordinal: 1,
      kind: "world-read",
      inputHash: "g",
      input: { op: "glob", args: ["src/**/*.ts"] },
      status: "completed",
      result: ["src/a.ts", "src/b.ts", "src/c.ts"],
    });
    journal.putNode({
      runId: RUN.runId,
      siteId: "world-read#2",
      ordinal: 1,
      kind: "world-run",
      inputHash: "r",
      input: { op: "run", args: ["pnpm", ["test"]] },
      status: "completed",
      result: { exitCode: 1, stdout: "ok\n", stderr: "é" },
    });
    journal.putNode({
      runId: RUN.runId,
      siteId: "world-read#3",
      ordinal: 1,
      kind: "world-read",
      inputHash: "s",
      input: { op: "git-status", args: [] },
      status: "completed",
      result: " M src/a.ts\n",
    });
    journal.putNode({
      runId: RUN.runId,
      siteId: "world-read#4",
      ordinal: 1,
      kind: "world-run",
      inputHash: "f",
      input: { op: "run", args: ["false"] },
      status: "failed",
      error: { code: "DriverError", message: "boom" },
    });
    const rows = queries.listWorldNodes(RUN.runId);
    expect(rows[0]).toMatchObject({ resultCount: 3 });
    expect("exitCode" in rows[0]!).toBe(false);
    // stderr is a double-byte character: it reports the number of UTF-8 bytes, not the number of characters.
    expect(rows[1]).toMatchObject({ exitCode: 1, stdoutBytes: 3, stderrBytes: 2 });
    expect("resultCount" in rows[1]!).toBe(false);
    // String body: neither array nor object, summary columns are all absent, just number of bytes.
    expect(rows[2]).toMatchObject({ resultBytes: JSON.stringify(" M src/a.ts\n").length });
    expect("resultCount" in rows[2]!).toBe(false);
    expect("exitCode" in rows[2]!).toBe(false);
    // Failure lines have no text: no summary, just error.
    expect(rows[3]).toMatchObject({
      status: "failed",
      error: { code: "DriverError", message: "boom" },
    });
    expect("resultBytes" in rows[3]!).toBe(false);
    expect("exitCode" in rows[3]!).toBe(false);
  });

  // The expression index on dwf_event not only needs to exist, but also needs to actually be used: the whole reason for its existence is to allow Kanban to access numbers.
  // You don't have to scan the entire event table (which is the largest table) for a long run. This will sound when the query plan changes.
  it("The expression index of dwf_event really serves to retrieve events by artifactId", async () => {
    const { db } = openJournalDb();
    const plan = (
      db
        .prepare(
          `explain query plan
           select sequence from dwf_event
           where run_id = ? and type = 'report' and json_extract(payload_json, '$.artifactId') = ?
           order by sequence`,
        )
        .all("run_1", "perf") as unknown as { detail: string }[]
    )
      .map((row) => row.detail)
      .join(" | ");
    expect(plan).toContain("dwf_event_artifact_idx");
  });
});

/**
 * Orphan convergence for narrow queries. Deliberately **not** on `JournalStorePort`: the engine never looks for run by parent session, this query
 * Only serves host-side convergence (`bootstrap/src/app/dynamic-workflow-run-service.ts` when constructed by capabilities
 * probe calls it). The memory implementation does not provide it, so its semantics can only be nailed here, against the real library.
 */
interface DwfNonTerminalRunQuery {
  listNonTerminalRuns(parentSessionId: string): RunRecord[];
}

/**
 * Start a journal with narrow queries. The same capability as the host side is used here to detect: once the method name drifts, the host’s convergence
 * It will be silently skipped (back to the "orphan run runs forever" bug), so it will fail loudly here.
 */
function openSweepableJournal(): JournalStorePort & DwfNonTerminalRunQuery {
  const { journal } = openJournalDb();
  if (typeof (journal as Partial<DwfNonTerminalRunQuery>).listNonTerminalRuns !== "function") {
    throw new Error("sqlite dwf journal is missing listNonTerminalRuns: host-side orphan convergence would silently skip");
  }
  return journal as JournalStorePort & DwfNonTerminalRunQuery;
}

describe("SQLite dwf journal store — listNonTerminalRuns", () => {
  const PARENT = "ses_sweep_parent";

  /** Preset a line of dwf_run (only cares about the parent session and status). */
  function seed(
    journal: JournalStorePort,
    input: { runId: string; status: RunRecord["status"]; parentSessionId?: string },
  ): void {
    journal.createRun({
      runId: input.runId,
      ...(input.parentSessionId === undefined ? {} : { parentSessionId: input.parentSessionId }),
      caps: CAPS,
      spentTokens: 0,
      status: input.status,
    });
  }

  it("Only return non-final lines of this parent session", async () => {
    const journal = openSweepableJournal();
    seed(journal, { parentSessionId: PARENT, runId: "run_running", status: "running" });
    seed(journal, { parentSessionId: PARENT, runId: "run_pending", status: "pending" });
    seed(journal, { parentSessionId: PARENT, runId: "run_completed", status: "completed" });
    seed(journal, { parentSessionId: PARENT, runId: "run_errored", status: "errored" });
    seed(journal, { parentSessionId: PARENT, runId: "run_stopped", status: "stopped" });
    // The run in which the sibling session is flying and the rows in which the parent session is absent do not belong to this session - they will be marked if all are checked.
    seed(journal, { parentSessionId: "ses_other", runId: "run_sibling", status: "running" });
    seed(journal, { runId: "run_parentless", status: "running" });

    const rows = journal.listNonTerminalRuns(PARENT);

    expect(rows.map((row) => row.runId).sort()).toEqual(["run_pending", "run_running"]);
    // What is returned is a complete RunRecord (the same decodeRun), and the convergence strategy is judged based on status, and no secondary query is required.
    expect(rows.every((row) => row.parentSessionId === PARENT)).toBe(true);
    expect(rows.find((row) => row.runId === "run_running")?.status).toBe("running");
  });

  it("The same query returns null after convergent writes (idempotent SQL side basis)", async () => {
    const journal = openSweepableJournal();
    seed(journal, { parentSessionId: PARENT, runId: "run_orphan", status: "running" });

    journal.updateRunStatus("run_orphan", "stopped", {
      stopReason: "interrupted",
      failure: { code: "Interrupted", message: "owning process exited" },
    });

    expect(journal.listNonTerminalRuns(PARENT)).toEqual([]);
  });

  it("Unknown parent session returns empty array", async () => {
    const journal = openSweepableJournal();
    seed(journal, { parentSessionId: PARENT, runId: "run_running", status: "running" });

    expect(journal.listNonTerminalRuns("ses_never_seen")).toEqual([]);
  });
});

/**
 * Host-side query side of run introspection (`ListWorkflowRuns` / `GetWorkflowRun`). with listNonTerminalRuns
 * Similar treatment: the engine never enumerates run, so these methods do not enter the domain `JournalStorePort`, and the memory implementation does not provide them -
 * Their semantics can only be nailed here, against the real library (docs/dynamic-workflow/launch.md
 * "Enum query attribution" row).
 */
function openIntrospectableJournal(): {
  db: DatabaseSync;
  journal: JournalStorePort & DwfRunIntrospectionQueries;
} {
  const { db, journal } = openJournalDb();
  // The same capability detection as the host side**: Once the method name drifts, the two tools will silently downgrade to "This session does not have this capability".
  // So fail loudly here.
  for (const method of [
    "listRuns",
    "getRunRow",
    "countNodesByStatus",
    "listRecentLogEvents",
    "listArtifactRows",
    "listArtifactItems",
    "countTaggedReports",
    "listEventPage",
    "listRunLifeSpans",
  ] as const) {
    if (typeof (journal as Partial<DwfRunIntrospectionQueries>)[method] !== "function") {
      throw new Error(`sqlite dwf journal is missing ${method}: run introspection tools would silently be unavailable`);
    }
  }
  return { db, journal: journal as JournalStorePort & DwfRunIntrospectionQueries };
}

/**
 * Preset a line of dwf_run. `timeUpdated` must be explicitly pinned: createRun writes Date.now(), the same as in milliseconds
 * Multiple runs created will get the same timestamp, and reverse order assertion is out of the question.
 */
function seedRun(
  db: DatabaseSync,
  journal: JournalStorePort,
  input: {
    args?: Record<string, unknown>;
    cwd?: string;
    name?: string;
    parentSessionId?: string;
    result?: unknown;
    runId: string;
    scriptText?: string;
    status?: RunRecord["status"];
    timeUpdated?: number;
  },
): void {
  journal.createRun({
    runId: input.runId,
    ...(input.parentSessionId === undefined ? {} : { parentSessionId: input.parentSessionId }),
    ...(input.cwd === undefined ? {} : { cwd: input.cwd }),
    ...(input.name === undefined ? {} : { name: input.name }),
    ...(input.args === undefined ? {} : { args: input.args }),
    ...(input.scriptText === undefined ? {} : { scriptText: input.scriptText }),
    caps: CAPS,
    spentTokens: 0,
    status: input.status ?? "running",
  });
  if (input.result !== undefined) {
    journal.updateRunStatus(input.runId, input.status ?? "completed", { result: input.result });
  }
  if (input.timeUpdated !== undefined) {
    db.prepare("update dwf_run set time_updated = ? where id = ?").run(
      input.timeUpdated,
      input.runId,
    );
  }
}

describe("SQLite dwf journal store — dwf_run.name and cwd index", () => {
  it("dwf_run has a name column, and the shape of dwf_run_cwd_idx is facing the enumeration query", async () => {
    const { db } = openJournalDb();
    const columns = (
      db.prepare("select name from pragma_table_info('dwf_run')").all() as unknown as {
        name: string;
      }[]
    ).map((row) => row.name);
    expect(columns).toContain("name");

    // The index column order is the query shape (cwd equivalent + time_updated sorting): if the order is reversed, the index can only be scanned.
    const indexed = (
      db.prepare("select name from pragma_index_info('dwf_run_cwd_idx')").all() as unknown as {
        name: string;
      }[]
    ).map((row) => row.name);
    expect(indexed).toEqual(["cwd", "time_updated"]);
  });

  it("Old rows with name NULL are not decoded and name is absent", async () => {
    // Run row dropped before 0021: The column is newly added and the value is NULL (no backfilling is performed). decodeRun must return a message.
    // record of the name key, otherwise all historical runs cannot be read after the upgrade.
    const { db, journal } = openJournalDb();
    journal.createRun(RUN);
    db.prepare("update dwf_run set name = null where id = ?").run(RUN.runId);

    const record = journal.getRun(RUN.runId);
    expect(record).toEqual(RUN);
    expect("name" in (record ?? {})).toBe(false);
  });
});

describe("SQLite dwf journal store — baseline shape", () => {
  // docs/dynamic-workflow/authoring.md: Budget construct removed entirely. Baseline 0019 directly builds the table in the final state, pin it here
  // "The two columns do not exist, and the usage column is called spent_tokens", and when the run record of the old shape is read back from the store, only maxConcurrency is left in caps.
  it("dwf_run has no node upper limit/budget column, and the usage column is called spent_tokens", async () => {
    const { db } = openJournalDb();
    const columns = (db.prepare("pragma table_info(dwf_run)").all() as Array<{ name: string }>).map(
      (c) => c.name,
    );
    expect(columns).not.toContain("caps_max_nodes");
    expect(columns).not.toContain("caps_budget_total");
    expect(columns).not.toContain("budget_spent");
    expect(columns).toContain("spent_tokens");

    db.prepare(
      `insert into dwf_run (id, caps_max_concurrency, spent_tokens, status, time_created, time_updated)
       values ('run_legacy', 8, 4242, 'completed', 1, 2)`,
    ).run();
    const journal = createDwfJournalStore(db);
    expect(journal.getRun("run_legacy")).toEqual({
      runId: "run_legacy",
      caps: { maxConcurrency: 8 },
      spentTokens: 4242,
      status: "completed",
    });
  });
});

describe("SQLite dwf journal store — listRuns", () => {
  const CWD = "/repo/project";

  it("Only the run of this cwd is returned, in reverse order of time_updated", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_old", cwd: CWD, timeUpdated: 1_000 });
    seedRun(db, journal, { runId: "run_new", cwd: CWD, timeUpdated: 3_000 });
    seedRun(db, journal, { runId: "run_mid", cwd: CWD, timeUpdated: 2_000 });
    // The runs of other projects and the lines without cwd do not belong to this project: after checking everything, put other people's runs in front of the model.
    seedRun(db, journal, { runId: "run_other", cwd: "/repo/elsewhere", timeUpdated: 9_000 });
    seedRun(db, journal, { runId: "run_cwdless", timeUpdated: 9_000 });

    const rows = journal.listRuns({ cwd: CWD, limit: 20 });
    expect(rows.map((row) => row.runId)).toEqual(["run_new", "run_mid", "run_old"]);
  });

  it("cwd is a literal match without path normalization.", async () => {
    // Written from the same source as submit (context.workingDirectory is dropped into the database and queried as is). unilateral on reading side
    // Normalization only creates one-sided mismatches.
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_1", cwd: CWD });

    expect(journal.listRuns({ cwd: `${CWD}/`, limit: 20 })).toEqual([]);
    expect(journal.listRuns({ cwd: CWD, limit: 20 })).toHaveLength(1);
  });

  it("Limit only the latest ones", async () => {
    const { db, journal } = openIntrospectableJournal();
    for (let i = 0; i < 5; i++) {
      seedRun(db, journal, { runId: `run_${i}`, cwd: CWD, timeUpdated: 1_000 + i });
    }

    expect(journal.listRuns({ cwd: CWD, limit: 2 }).map((row) => row.runId)).toEqual([
      "run_4",
      "run_3",
    ]);
    // If the number of items is exceeded, the gaps will not be filled; limit 0 is an empty page rather than a full page (the SQLite idiom of `limit -1` does not apply here).
    expect(journal.listRuns({ cwd: CWD, limit: 50 })).toHaveLength(5);
    expect(journal.listRuns({ cwd: CWD, limit: 0 })).toEqual([]);
  });

  it("statuses filter to a given subset", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_running", cwd: CWD, status: "running" });
    seedRun(db, journal, { runId: "run_pending", cwd: CWD, status: "pending" });
    seedRun(db, journal, { runId: "run_completed", cwd: CWD, status: "completed" });
    seedRun(db, journal, { runId: "run_errored", cwd: CWD, status: "errored" });

    expect(
      journal
        .listRuns({ cwd: CWD, limit: 20, statuses: ["running", "pending"] })
        .map((row) => row.runId)
        .sort(),
    ).toEqual(["run_pending", "run_running"]);
    expect(journal.listRuns({ cwd: CWD, limit: 20, statuses: ["stopped"] })).toEqual([]);
    // An empty set means "not matching any status", not "no filtering" - the latter will silently cancel the filter.
    expect(journal.listRuns({ cwd: CWD, limit: 20, statuses: [] })).toEqual([]);
  });

  it("name filtering is pushed down to SQL, and can be superimposed with statuses (the GUI hub belongs to the running history according to the workflow name)", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_a1", cwd: CWD, name: "release-check", timeUpdated: 3 });
    seedRun(db, journal, { runId: "run_a2", cwd: CWD, name: "release-check", timeUpdated: 1 });
    seedRun(db, journal, { runId: "run_b", cwd: CWD, name: "port-driver", timeUpdated: 2 });
    seedRun(db, journal, { runId: "run_nameless", cwd: CWD, timeUpdated: 9 });
    seedRun(db, journal, {
      runId: "run_a_failed",
      cwd: CWD,
      name: "release-check",
      status: "errored",
      timeUpdated: 5,
    });

    expect(
      journal.listRuns({ cwd: CWD, limit: 20, name: "release-check" }).map((row) => row.runId),
    ).toEqual(["run_a_failed", "run_a1", "run_a2"]);
    expect(
      journal
        .listRuns({ cwd: CWD, limit: 20, name: "release-check", statuses: ["errored"] })
        .map((row) => row.runId),
    ).toEqual(["run_a_failed"]);
    // Names are literal equivalents; non-existent names return an empty page rather than returning "no filter".
    expect(journal.listRuns({ cwd: CWD, limit: 20, name: "nope" })).toEqual([]);
    // The behavior is unchanged without name (the same applies to nameless lines).
    expect(journal.listRuns({ cwd: CWD, limit: 20 })).toHaveLength(5);
  });

  it("By default, cwd is enumerated across all projects (the running history of the global workflow spans cwd), and the line contains cwd", async () => {
    // The global workflow is initiated in different projects, and dwf_run.cwd records the actual running projects of each. `workflows/runs`
    // The global variant of is not filtered by cwd. The history of the name in all projects is taken out together, and the row contains cwd for the GUI to mark the project.
    // (docs/dynamic-workflow/launch.md "Data path").
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, {
      runId: "run_a",
      cwd: "/repo/one",
      name: "deep-research",
      timeUpdated: 3,
    });
    seedRun(db, journal, {
      runId: "run_b",
      cwd: "/repo/two",
      name: "deep-research",
      timeUpdated: 2,
    });
    seedRun(db, journal, { runId: "run_c", cwd: "/repo/one", name: "other", timeUpdated: 5 });
    seedRun(db, journal, { runId: "run_cwdless", name: "deep-research", timeUpdated: 1 });

    const rows = journal.listRuns({ name: "deep-research", limit: 20 });
    // Spanning two cwd + rows without cwd, in reverse order by time_updated; other names will not be included.
    expect(rows.map((row) => row.runId)).toEqual(["run_a", "run_b", "run_cwdless"]);
    const byId = new Map(rows.map((row) => [row.runId, row]));
    expect(byId.get("run_a")?.cwd).toBe("/repo/one");
    expect(byId.get("run_b")?.cwd).toBe("/repo/two");
    // Rows with cwd NULL do not have a cwd key (new columns are not backfilled, absences are resolved).
    expect(byId.get("run_cwdless") !== undefined && "cwd" in (byId.get("run_cwdless") ?? {})).toBe(
      false,
    );

    // If you give cwd, you will still only get back the share of this project (mutually exclusive with the global variant, the behavior remains unchanged).
    expect(
      journal.listRuns({ cwd: "/repo/one", limit: 20, name: "deep-research" }).map((r) => r.runId),
    ).toEqual(["run_a"]);
  });

  it("Enumeration with args (arguments are small JSON bags that the hub's run history needs to show); row keys without arguments are absent", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, {
      runId: "run_args",
      cwd: CWD,
      name: "release-check",
      args: { target: "packages/ui", skipTests: false },
    });
    seedRun(db, journal, { runId: "run_bare", cwd: CWD, name: "release-check" });

    const byId = new Map(journal.listRuns({ cwd: CWD, limit: 20 }).map((row) => [row.runId, row]));
    expect(byId.get("run_args")?.args).toEqual({ target: "packages/ui", skipTests: false });
    expect(byId.get("run_bare")).not.toHaveProperty("args");
  });

  it("Empty result returns empty array", async () => {
    const { journal } = openIntrospectableJournal();
    expect(journal.listRuns({ cwd: "/never/seen", limit: 20 })).toEqual([]);
  });

  it("Each line carries all the fields required for downstream synthesis of the truth, but does not carry result/failure", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, {
      runId: "run_1",
      cwd: CWD,
      name: "nightly triage",
      parentSessionId: "ses_owner",
      scriptText: "const planner = agent('planner');",
      status: "completed",
      result: { big: "artifact" },
      timeUpdated: 4_242,
    });

    const [row] = journal.listRuns({ cwd: CWD, limit: 20 });
    expect(row).toMatchObject({
      runId: "run_1",
      name: "nightly triage",
      // parentSessionId is the criterion of ownedByThisSession / possiblyInterrupted, scriptText is
      // Label is the bottom-line raw material - if one of the two is missing, the downstream can only check it again.
      parentSessionId: "ses_owner",
      cwd: CWD,
      scriptText: "const planner = agent('planner');",
      status: "completed",
      spentTokens: 0,
      caps: CAPS,
      timeUpdated: 4_242,
    });
    expect(typeof row?.timeCreated).toBe("number");
    // The list is deliberately light: the product can be very large, and solving all 50 lines on a page is equivalent to reading the entire library of products into memory.
    expect(row !== undefined && "result" in row).toBe(false);
    expect(row !== undefined && "failure" in row).toBe(false);
  });

  it("rows where name is absent do not have the name key", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_1", cwd: CWD, scriptText: "log('hi');" });

    const [row] = journal.listRuns({ cwd: CWD, limit: 20 });
    expect(row !== undefined && "name" in row).toBe(false);
  });
});

describe("SQLite dwf journal store — getRunRow", () => {
  it("Return complete record + journal timestamp", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, {
      runId: "run_1",
      cwd: "/repo",
      name: "named run",
      status: "completed",
      result: { report: "done" },
      timeUpdated: 5_000,
    });

    const row = journal.getRunRow("run_1");
    // Timestamp direct reading journal: RunRecord itself does not carry time, but the details page reports createdAt / updatedAt.
    expect(row).toMatchObject({
      runId: "run_1",
      name: "named run",
      status: "completed",
      result: { report: "done" },
      timeUpdated: 5_000,
    });
    expect(typeof row?.timeCreated).toBe("number");
  });

  it("Unknown runId returns undefined", async () => {
    const { journal } = openIntrospectableJournal();
    expect(journal.getRunRow("nope")).toBeUndefined();
  });
});

describe("SQLite dwf journal store — countNodesByStatus", () => {
  /** Drop a node (only care about status and ownership run). */
  function seedNode(
    journal: JournalStorePort,
    runId: string,
    siteId: string,
    ordinal: number,
    status: NodeRecord["status"],
  ): void {
    journal.putNode({ runId, siteId, ordinal, kind: "ask", inputHash: "h", status });
  }

  it("Count according to three states, and only count the nodes of this run", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_1", cwd: "/repo" });
    seedRun(db, journal, { runId: "run_2", cwd: "/repo" });
    seedNode(journal, "run_1", "ask#1", 1, "completed");
    seedNode(journal, "run_1", "ask#1", 2, "completed");
    seedNode(journal, "run_1", "ask#2", 1, "running");
    seedNode(journal, "run_1", "ask#3", 1, "failed");
    seedNode(journal, "run_2", "ask#1", 1, "completed");

    expect(journal.countNodesByStatus("run_1")).toEqual({ running: 1, completed: 2, failed: 1 });
  });

  it("No node (including unknown run) returns three 0s instead of missing keys.", async () => {
    // The downstream needs to use it to directly calculate nodesObserved; the missing key will cause "no node yet" and "no this run" to become NaN.
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_1", cwd: "/repo" });

    expect(journal.countNodesByStatus("run_1")).toEqual({ running: 0, completed: 0, failed: 0 });
    expect(journal.countNodesByStatus("nope")).toEqual({ running: 0, completed: 0, failed: 0 });
  });
});

describe("SQLite dwf journal store — listRecentLogEvents", () => {
  it("Only take the last N log events and return them in time sequence", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_1", cwd: "/repo" });
    journal.appendEvent("run_1", { type: "run-started", runId: "run_1", caps: CAPS });
    for (const message of ["l0", "l1", "l2", "l3"]) {
      journal.appendEvent("run_1", { type: "log", message });
      journal.appendEvent("run_1", {
        type: "usage-updated",
        spentTokens: 10,
      });
    }

    const tail = journal.listRecentLogEvents("run_1", 3);
    // The last N items are fetched according to sequence desc, and then reversed back to the timing: reading all the items into the memory and then filtering them is the opposite of the existence of this query.
    expect(
      tail.map((e) => (e.event.type === "log" ? e.event.message : `<${e.event.type}>`)),
    ).toEqual(["l1", "l2", "l3"]);
    // The serial number is the real serial number of the journal (there are other events between the logs, so it is not consecutive), not a renumbered subscript——
    // Use it downstream to position "where the narrative goes."
    expect(tail.map((e) => e.sequence)).toEqual([3, 5, 7]);
  });

  it("When the limit exceeds the number of entries, all log events will be given.", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_1", cwd: "/repo" });
    journal.appendEvent("run_1", { type: "log", message: "only" });
    journal.appendEvent("run_1", { type: "run-settled", status: "completed" });

    expect(journal.listRecentLogEvents("run_1", 20).map((e) => e.event.type)).toEqual(["log"]);
  });

  it("If there is no log event (including unknown run, limit 0), an empty array will be returned.", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_1", cwd: "/repo" });
    journal.appendEvent("run_1", { type: "run-started", runId: "run_1", caps: CAPS });

    expect(journal.listRecentLogEvents("run_1", 20)).toEqual([]);
    expect(journal.listRecentLogEvents("nope", 20)).toEqual([]);
    expect(journal.listRecentLogEvents("run_1", 0)).toEqual([]);
  });

  it("Isolate by runId", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_1", cwd: "/repo" });
    seedRun(db, journal, { runId: "run_2", cwd: "/repo" });
    journal.appendEvent("run_1", { type: "log", message: "mine" });
    journal.appendEvent("run_2", { type: "log", message: "theirs" });

    expect(
      journal
        .listRecentLogEvents("run_1", 20)
        .map((e) => (e.event.type === "log" ? e.event.message : "")),
    ).toEqual(["mine"]);
  });
});

describe("SQLite dwf journal store — listRunsByParentSession", () => {
  const PARENT = "ses_enum_parent";

  interface DwfRunEnumerationQuery {
    listRunsByParentSession(parentSessionId: string, limit: number): DwfRunSessionListItem[];
  }

  /** Capability detection on the same host side (supportsRunEnumeration): method name drift should be red here first. */
  function openEnumerableJournal(): JournalStorePort & DwfRunEnumerationQuery {
    const { journal } = openJournalDb();
    if (
      typeof (journal as Partial<DwfRunEnumerationQuery>).listRunsByParentSession !== "function"
    ) {
      throw new Error(
        "sqlite dwf journal is missing listRunsByParentSession: the UI's post-restart discovery would silently be empty",
      );
    }
    return journal as JournalStorePort & DwfRunEnumerationQuery;
  }

  function seed(
    journal: JournalStorePort,
    input: {
      runId: string;
      status: RunRecord["status"];
      parentSessionId?: string;
      toolCallId?: string;
    },
  ): void {
    journal.createRun({
      runId: input.runId,
      ...(input.parentSessionId === undefined ? {} : { parentSessionId: input.parentSessionId }),
      ...(input.toolCallId === undefined ? {} : { toolCallId: input.toolCallId }),
      caps: CAPS,
      spentTokens: 0,
      status: input.status,
    });
  }

  it("Only return the rows of this parent session, fully decoded (including toolCallId and failure)", async () => {
    const journal = openEnumerableJournal();
    seed(journal, {
      parentSessionId: PARENT,
      runId: "run_a",
      status: "stopped",
      toolCallId: "call-a",
    });
    seed(journal, { parentSessionId: PARENT, runId: "run_b", status: "completed" });
    seed(journal, { parentSessionId: "ses_other", runId: "run_sibling", status: "running" });
    seed(journal, { runId: "run_parentless", status: "running" });
    journal.updateRunStatus("run_b", "stopped", {
      stopReason: "interrupted",
      failure: { code: "Interrupted", message: "owning process exited" },
    });

    const rows = journal.listRunsByParentSession(PARENT, 10);

    expect(rows.map((row) => row.runId).sort()).toEqual(["run_a", "run_b"]);
    expect(rows.find((row) => row.runId === "run_a")?.toolCallId).toBe("call-a");
    // The logical vocabulary comes back as is: stopped + reason + structural failure (the physical layer is canceled + envelope).
    expect(rows.find((row) => row.runId === "run_a")).toMatchObject({
      status: "stopped",
      stopReason: "user",
    });
    expect(rows.find((row) => row.runId === "run_b")).toMatchObject({
      status: "stopped",
      stopReason: "interrupted",
      failure: { code: "Interrupted" },
    });
  });

  it("Most recently updated first, limit truncated to the oldest side", async () => {
    const journal = openEnumerableJournal();
    seed(journal, { parentSessionId: PARENT, runId: "run_old", status: "completed" });
    seed(journal, { parentSessionId: PARENT, runId: "run_mid", status: "completed" });
    seed(journal, { parentSessionId: PARENT, runId: "run_new", status: "running" });
    // Make time_updated really spread out (createRuns will be tied in the same millisecond): update the oldest row to make it latest.
    await new Promise((resolve) => setTimeout(resolve, 5));
    journal.updateRunUsage("run_old", 42);

    const rows = journal.listRunsByParentSession(PARENT, 2);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.runId).toBe("run_old"); // Just touched → Last updated
  });

  it("Unknown parent session returns empty array; limit 0 returns empty", async () => {
    const journal = openEnumerableJournal();
    seed(journal, { parentSessionId: PARENT, runId: "run_a", status: "running" });
    expect(journal.listRunsByParentSession("ses_never_seen", 10)).toEqual([]);
    expect(journal.listRunsByParentSession(PARENT, 0)).toEqual([]);
  });

  // Narrow projection: The enumeration surface reports updatedAt, so the row must have a journal timestamp (`RunRecord` itself does not have a time).
  it("Rows with journal timestamp (source of createdAt/updatedAt)", async () => {
    const journal = openEnumerableJournal();
    seed(journal, { parentSessionId: PARENT, runId: "run_timed", status: "running" });

    const [row] = journal.listRunsByParentSession(PARENT, 10);

    expect(typeof row?.timeCreated).toBe("number");
    expect(typeof row?.timeUpdated).toBe("number");
    expect(row?.timeUpdated).toBeGreaterThanOrEqual(row?.timeCreated ?? 0);
    // The metadata columns are complete (name/scriptText is required for tag derivation, and parentSessionId is required for attribution).
    expect(row).toMatchObject({ parentSessionId: PARENT, runId: "run_timed", status: "running" });
  });

  /**
   * `result_json` **Do not enter the SQL** of this query.
   *
   * The assertion must be made on the SQL rather than the decoded result: `decodeRunListItem` does not read result_json, so
   * After changing select back to `select *`, the behavior is **completely unchanged** (there is still no `result` key in the row), only the memory cost
   * Will come back quietly - a page run reads each product into memory together. Behavioral assertion is a false sentinel here, tested in practice.
   *
   * In turn `failure_json` must be in SQL: the resumable predicate depends on failure.code (see next use case).
   */
  it("The SQL of enumeration query takes failure_json instead of result_json", async () => {
    const db = new DatabaseSync(":memory:");
    openDatabases.push(db);
    await runSqliteSessionMigrations(db, ":memory:");
    const prepared: string[] = [];
    // Prepare bypass logger: just to see the list of columns actually issued by this query.
    const recordingDb = new Proxy(db, {
      get(target, property, receiver) {
        if (property === "prepare") {
          return (sql: string) => {
            prepared.push(sql);
            return target.prepare(sql);
          };
        }
        const value = Reflect.get(target, property, receiver);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }) as DatabaseSync;
    const journal = createDwfJournalStore(recordingDb) as JournalStorePort & DwfRunEnumerationQuery;
    seed(journal, { parentSessionId: PARENT, runId: "run_a", status: "running" });

    // Only look at the SQL issued by the enumeration query (the CCB/migration statement will of course mention result_json).
    prepared.length = 0;
    journal.listRunsByParentSession(PARENT, 10);
    const sql = prepared.join("\n");

    expect(sql).toContain("failure_json");
    expect(sql).not.toContain("result_json");
    expect(sql).not.toMatch(/select\s+\*/i);
  });

  /** Failure must survive the narrow projection: Interrupted is a recoverable state recognized by the resume gate. */
  it("Narrow projection still solves failure (input of resumable predicate)", async () => {
    const journal = openEnumerableJournal();
    seed(journal, { parentSessionId: PARENT, runId: "run_dead", status: "running" });
    journal.updateRunStatus("run_dead", "stopped", {
      stopReason: "interrupted",
      failure: { code: "Interrupted", message: "owning process exited" },
    });

    const [row] = journal.listRunsByParentSession(PARENT, 10);

    expect(row?.failure).toEqual({ code: "Interrupted", message: "owning process exited" });
    expect(row?.stopReason).toBe("interrupted");
  });
});

/**
 * Two host queries for user interface products (docs/dynamic-workflow/authoring.md "Journal rows and events").
 * ⚠ The artifact here is the deliverable that the script publishes to users, not `RunSettlement.artifact` (the top-level return value).
 *
 * Both are deliberately **not** on `JournalStorePort` (same argument as `listRuns`: things that the engine does not do should not enter the domain port),
 * So their semantics can only be nailed here, against the real library - the memory implementation simply doesn't provide them.
 */
describe("SQLite dwf journal store — listArtifactRows", () => {
  /** Drop a product line (release or announcement). */
  function seedArtifact(
    journal: JournalStorePort,
    runId: string,
    siteId: string,
    ordinal: number,
    artifactId: string,
    record: Record<string, unknown> | undefined,
  ): void {
    journal.putNode({
      runId,
      siteId,
      ordinal,
      kind: "artifact",
      inputHash: `${siteId}@${ordinal}`,
      status: record === undefined ? "failed" : "completed",
      ...(record === undefined
        ? { error: { code: "ArtifactSourceMissing" as const, message: "missing file" } }
        : { result: record }),
      artifactId,
    });
  }

  it("Only the product lines of this run will be returned, in the order in which they were dropped into the library.", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_1", cwd: "/repo" });
    seedRun(db, journal, { runId: "run_2", cwd: "/repo" });

    // Staggered release: Rows with the same ID are not naturally consecutive, so the order can only be the order in which they are dropped into the library (the order of versions is it).
    seedArtifact(journal, "run_1", "artifact#1", 1, "perf", {
      id: "perf",
      kind: "chart",
      version: 1,
    });
    seedArtifact(journal, "run_1", "artifact#2", 1, "book", {
      id: "book",
      kind: "file",
      version: 1,
      bytes: 10,
    });
    seedArtifact(journal, "run_1", "artifact#2", 2, "book", {
      id: "book",
      kind: "file",
      version: 2,
      bytes: 20,
    });
    // The label report and ordinary nodes are not product rows - mixed in, the reader will treat each data point as a deliverable.
    journal.putNode({
      runId: "run_1",
      siteId: "report#1",
      ordinal: 1,
      kind: "report",
      inputHash: "r",
      status: "completed",
      result: { round: 1 },
      artifactId: "perf",
    });
    journal.putNode({
      runId: "run_1",
      siteId: "ask#1",
      ordinal: 1,
      kind: "ask",
      inputHash: "k",
      status: "completed",
    });
    // Products of other runs: After checking all of them, put other people’s deliverables into the card area of ​​this run.
    seedArtifact(journal, "run_2", "artifact#1", 1, "other", {
      id: "other",
      kind: "markdown",
      version: 1,
    });

    const rows = journal.listArtifactRows("run_1");
    expect(rows.map((row) => [row.siteId, row.ordinal, row.artifactId])).toEqual([
      ["artifact#1", 1, "perf"],
      ["artifact#2", 1, "book"],
      ["artifact#2", 2, "book"],
    ]);
    expect(rows[2]?.result).toEqual({ id: "book", kind: "file", version: 2, bytes: 20 });
  });

  it("Failed releases are still in the results (with error, without result)", async () => {
    // Filtering out failed rows means that a user-visible failure does not exist on every surface.
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_1", cwd: "/repo" });
    seedArtifact(journal, "run_1", "artifact#1", 1, "book", undefined);

    const [row] = journal.listArtifactRows("run_1");
    expect(row?.status).toBe("failed");
    expect(row?.artifactId).toBe("book");
    expect(row?.error).toEqual({ code: "ArtifactSourceMissing", message: "missing file" });
    expect(row !== undefined && "result" in row).toBe(false);
  });

  it("No product (including unknown run) returns an empty array", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_1", cwd: "/repo" });
    expect(journal.listArtifactRows("run_1")).toEqual([]);
    expect(journal.listArtifactRows("nope")).toEqual([]);
  });
});

describe("SQLite dwf journal store — countTaggedReports", () => {
  it("counts tagged report rows per artifact id in SQL, ignoring untagged rows, other kinds and other runs", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_1", cwd: "/repo" });
    seedRun(db, journal, { runId: "run_2", cwd: "/repo" });
    const put = (
      runId: string,
      siteId: string,
      ordinal: number,
      extra: Partial<NodeRecord>,
    ): void =>
      journal.putNode({
        runId,
        siteId,
        ordinal,
        kind: "report",
        inputHash: `${siteId}@${ordinal}`,
        status: "completed",
        result: { big: "x".repeat(1024) },
        ...extra,
      });
    put("run_1", "report#1", 1, { artifactId: "perf" });
    put("run_1", "report#1", 2, { artifactId: "perf" });
    put("run_1", "report#2", 1, { artifactId: "queue" });
    put("run_1", "report#3", 1, {}); // Not tagged
    put("run_1", "artifact#1", 1, { kind: "artifact", artifactId: "perf" }); // Product line does not count
    put("run_2", "report#1", 1, { artifactId: "perf" }); // other run

    expect(journal.countTaggedReports("run_1")).toEqual(
      new Map([
        ["perf", 2],
        ["queue", 1],
      ]),
    );
    expect(journal.countTaggedReports("nope")).toEqual(new Map());
  });
});

describe("SQLite dwf journal store — listArtifactItems", () => {
  /** A large enough byte boundary: Use it for use cases that only want to measure the number of items/cursors/filter, so that the byte boundary does not participate. */
  const ANY_BYTES = 1 << 30;

  /** Add a label report event and return the sequence it got. */
  function seedTaggedReport(
    journal: JournalStorePort,
    runId: string,
    siteId: string,
    ordinal: number,
    item: unknown,
    artifactId?: string,
  ): number {
    return journal.appendEvent(runId, {
      type: "report",
      instance: { siteId, ordinal },
      item,
      ...(artifactId === undefined ? {} : { artifactId }),
    }).sequence;
  }

  it("Return the entries of this id in ascending order of sequence, with site coordinates and original values.", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_1", cwd: "/repo" });
    const s0 = seedTaggedReport(journal, "run_1", "report#1", 1, { round: 1 }, "perf");
    const s1 = seedTaggedReport(journal, "run_1", "report#1", 2, { round: 2 }, "perf");

    expect(journal.listArtifactItems("run_1", "perf", { limit: 10, maxBytes: ANY_BYTES })).toEqual({
      items: [
        { sequence: s0, siteId: "report#1", ordinal: 1, item: { round: 1 } },
        { sequence: s1, siteId: "report#1", ordinal: 2, item: { round: 2 } },
      ],
      hasMore: false,
    });
  });

  it("Exclude untagged reports, other IDs, other events, and other runs", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_1", cwd: "/repo" });
    seedRun(db, journal, { runId: "run_2", cwd: "/repo" });
    seedTaggedReport(journal, "run_1", "report#1", 1, { mine: true }, "perf");
    // Untagged: There is no artifactId key in the payload, and SQL's `= ?` does not match NULL.
    seedTaggedReport(journal, "run_1", "report#2", 1, { untagged: true });
    seedTaggedReport(journal, "run_1", "report#3", 1, { other: true }, "queue");
    // Other events: the id of `artifact-published` is hidden in the nested `artifact.id`, not the top-level artifactId;
    // But the type filter is the gatekeeper of this invariant (other events may have top-level artifactId tomorrow).
    journal.appendEvent("run_1", {
      type: "artifact-published",
      instance: { siteId: "artifact#1", ordinal: 1 },
      artifact: { id: "perf", kind: "chart", version: 1 },
    });
    journal.appendEvent("run_1", { type: "log", message: "perf" });
    seedTaggedReport(journal, "run_2", "report#1", 1, { crossRun: true }, "perf");

    const page = journal.listArtifactItems("run_1", "perf", { limit: 10, maxBytes: ANY_BYTES });
    expect(page.items.map((entry) => entry.item)).toEqual([{ mine: true }]);
    expect(page.hasMore).toBe(false);
  });

  it("afterSequence is a cursor that is strictly greater than", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_1", cwd: "/repo" });
    const s0 = seedTaggedReport(journal, "run_1", "report#1", 1, 1, "perf");
    // There is another event sandwiched in the middle: the cursor is the global sequence of the journal, not "which product entry".
    journal.appendEvent("run_1", { type: "log", message: "between" });
    const s1 = seedTaggedReport(journal, "run_1", "report#1", 2, 2, "perf");

    const after = (afterSequence: number) =>
      journal.listArtifactItems("run_1", "perf", { afterSequence, limit: 10, maxBytes: ANY_BYTES });
    expect(after(s0).items.map((entry) => entry.sequence)).toEqual([s1]);
    expect(after(s1)).toEqual({ items: [], hasMore: false });
  });

  it("limit is fulfilled literally, hasMore is determined by the storage layer: whether there are any entries after the page", async () => {
    // The storage layer does not add its own ceiling, and the caller does not need to take an extra line to guess: the existence of the line after the footer of the page is hasMore.
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_1", cwd: "/repo" });
    for (let round = 0; round < 5; round += 1) {
      seedTaggedReport(journal, "run_1", "report#1", round + 1, round, "perf");
    }
    const page = (limit: number) =>
      journal.listArtifactItems("run_1", "perf", { limit, maxBytes: ANY_BYTES });

    expect(page(2)).toMatchObject({ hasMore: true });
    expect(page(2).items.map((entry) => entry.item)).toEqual([0, 1]);
    expect(page(4).hasMore).toBe(true);
    // Exactly: do not report hasMore (will not let the board turn to an empty page).
    expect(page(5)).toMatchObject({ hasMore: false });
    expect(page(5).items).toHaveLength(5);
    expect(page(99).items).toHaveLength(5);
  });

  it("Byte bounds: Add one more and it will end and report hasMore when it exceeds the bounds. The first one is always included.", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_1", cwd: "/repo" });
    const pad = "x".repeat(1000);
    for (let round = 0; round < 4; round += 1) {
      seedTaggedReport(journal, "run_1", "report#1", round + 1, { round, pad }, "perf");
    }
    // Each payload is about 1.1 KB: a 2.5 KB boundary can fit two, but not a third.
    const first = journal.listArtifactItems("run_1", "perf", { limit: 10, maxBytes: 2500 });
    expect(first.items.map((entry) => (entry.item as { round: number }).round)).toEqual([0, 1]);
    expect(first.hasMore).toBe(true);
    // The continuation is from the end of the page, so there is no duplication or leakage.
    const rest = journal.listArtifactItems("run_1", "perf", {
      afterSequence: first.items.at(-1)!.sequence,
      limit: 10,
      maxBytes: 2500,
    });
    expect(rest.items.map((entry) => (entry.item as { round: number }).round)).toEqual([2, 3]);
    expect(rest.hasMore).toBe(false);
    // One item exceeds the limit: it forms a page of its own (otherwise, page turning will always be stuck on this item), and the following items will still report hasMore.
    const tiny = journal.listArtifactItems("run_1", "perf", { limit: 10, maxBytes: 10 });
    expect(tiny.items).toHaveLength(1);
    expect(tiny.hasMore).toBe(true);
  });

  it("limit ≤ 0 is an empty page, unknown run / unknown id is the same", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_1", cwd: "/repo" });
    seedTaggedReport(journal, "run_1", "report#1", 1, { round: 1 }, "perf");
    const empty = { items: [], hasMore: false };

    expect(journal.listArtifactItems("run_1", "perf", { limit: 0, maxBytes: ANY_BYTES })).toEqual(
      empty,
    );
    expect(journal.listArtifactItems("run_1", "perf", { limit: -1, maxBytes: ANY_BYTES })).toEqual(
      empty,
    );
    expect(journal.listArtifactItems("run_1", "nope", { limit: 10, maxBytes: ANY_BYTES })).toEqual(
      empty,
    );
    expect(journal.listArtifactItems("nope", "perf", { limit: 10, maxBytes: ANY_BYTES })).toEqual(
      empty,
    );
  });

  it("The original value of the entry is returned unchanged: null, scalar and array are not processed.", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_1", cwd: "/repo" });
    seedTaggedReport(journal, "run_1", "report#1", 1, null, "perf");
    seedTaggedReport(journal, "run_1", "report#1", 2, "text", "perf");
    seedTaggedReport(journal, "run_1", "report#1", 3, [1, { two: true }], "perf");

    const page = journal.listArtifactItems("run_1", "perf", { limit: 10, maxBytes: ANY_BYTES });
    expect(page.items.map((e) => e.item)).toEqual([null, "text", [1, { two: true }]]);
  });
});

describe("SQLite dwf journal store — listArtifactItems with fields", () => {
  const FIELD_VALUE_BYTES = 4096;

  function seed(journal: JournalStorePort, runId: string, items: unknown[]): void {
    items.forEach((item, index) =>
      journal.appendEvent(runId, {
        type: "report",
        instance: { siteId: "report#1", ordinal: index + 1 },
        item,
        artifactId: "perf",
      }),
    );
  }

  function readFields(
    journal: JournalStorePort & DwfRunIntrospectionQueries,
    paths: string[],
    page: { limit?: number; maxBytes?: number; afterSequence?: number } = {},
  ) {
    return journal.listArtifactItems("run_1", "perf", {
      limit: page.limit ?? 10,
      maxBytes: page.maxBytes ?? 1 << 30,
      ...(page.afterSequence === undefined ? {} : { afterSequence: page.afterSequence }),
      fields: { paths, maxValueBytes: FIELD_VALUE_BYTES },
    });
  }

  it("Return the named field, not the entire item; JSON null is in the table, and there is no dead path.", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_1", cwd: "/repo" });
    seed(journal, "run_1", [
      { round: 1, ok: true, timing: { ms: 12.5 }, note: null, big: "x".repeat(99) },
    ]);

    const page = readFields(journal, [
      "round",
      "ok",
      "timing.ms",
      "note",
      "missing",
      "round.deeper",
    ]);
    expect(page.hasMore).toBe(false);
    expect(page.items).toEqual([
      {
        sequence: expect.any(Number),
        siteId: "report#1",
        ordinal: 1,
        fields: { round: 1, ok: true, "timing.ms": 12.5, note: null },
      },
    ]);
    expect(page.items[0]).not.toHaveProperty("item");
  });

  it("Segments like integers are subscripts on arrays and keys on objects, the same as the renderer's path rules.", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_1", cwd: "/repo" });
    seed(journal, "run_1", [
      {
        rows: [{ v: 1 }, { v: 2 }],
        byKey: { "0": "zero", "01": "zero-one" },
        empty: { "": { b: 7 } },
      },
    ]);

    const [entry] = readFields(journal, [
      "rows.1.v",
      "rows.01.v", // Number("01") = 1: The array is still subscript 1
      "rows.5.v", // Cross the line
      "rows.x", // non-integer segment on array
      "byKey.0",
      "byKey.01",
      "empty..b", // An empty segment is an empty key
    ]).items;
    expect(entry?.fields).toEqual({
      "rows.1.v": 2,
      "rows.01.v": 2,
      "byKey.0": "zero",
      "byKey.01": "zero-one",
      "empty..b": 7,
    });
  });

  it("Keys with quotes and backslashes are still obtained", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_1", cwd: "/repo" });
    seed(journal, "run_1", [{ 'say"hi': 1, "back\\slash": 2, 中文: 3 }]);

    const [entry] = readFields(journal, ['say"hi', "back\\slash", "中文"]).items;
    expect(entry?.fields).toEqual({ 'say"hi': 1, "back\\slash": 2, 中文: 3 });
  });

  it("Values ​​that exceed the byte upper limit of the value are returned into a truncated string. A large value will not be entered into JavaScript as a whole segment.", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_1", cwd: "/repo" });
    seed(journal, "run_1", [
      { text: "y".repeat(10_000), list: Array.from({ length: 2000 }, (_v, i) => i) },
    ]);

    const [entry] = readFields(journal, ["text", "list"]).items;
    expect(entry?.fields?.text).toBe(`${"y".repeat(1000)}…`);
    const list = entry?.fields?.list as string;
    expect(typeof list).toBe("string");
    expect(list.startsWith("[0,1,2,3")).toBe(true);
    expect(list).toHaveLength(1001);
  });

  it("The page is calculated by bytes according to the retrieved field value: when only one small field is retrieved from a large item, many items can fit on one page.", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_1", cwd: "/repo" });
    seed(
      journal,
      "run_1",
      Array.from({ length: 5 }, (_v, round) => ({ round, pad: "z".repeat(50_000) })),
    );

    // The entire item is 50 KB each, but only round: 5 items are far within 1 KB.
    const small = readFields(journal, ["round"], { maxBytes: 1000 });
    expect(small.items.map((entry) => entry.fields?.round)).toEqual([0, 1, 2, 3, 4]);
    expect(small.hasMore).toBe(false);
    // When taking pad (each truncated to about 1 KB), the same 2.5 KB can only fit two, and hasMore is reported.
    const padded = readFields(journal, ["pad"], { maxBytes: 2500 });
    expect(padded.items).toHaveLength(2);
    expect(padded.hasMore).toBe(true);
    // The number of bars and cursors are as usual.
    const limited = readFields(journal, ["round"], { limit: 2 });
    expect(limited.items.map((entry) => entry.fields?.round)).toEqual([0, 1]);
    expect(limited.hasMore).toBe(true);
    const rest = readFields(journal, ["round"], { afterSequence: limited.items[1]!.sequence });
    expect(rest.items.map((entry) => entry.fields?.round)).toEqual([2, 3, 4]);
  });
});

describe("SQLite dwf journal store — listEventPage", () => {
  it("All types and items are as they are, paging by number of items and determining hasMore", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_1", cwd: "/repo" });
    journal.appendEvent("run_1", { type: "log", message: "a" });
    journal.appendEvent("run_1", {
      type: "report",
      instance: { siteId: "report#1", ordinal: 1 },
      item: { finding: 1 },
    });
    journal.appendEvent("run_1", { type: "log", message: "b" });
    const all = journal.listEvents("run_1", { types: "all", reportItems: "all" });

    const first = journal.listEventPage("run_1", { limit: 2, maxBytes: 1 << 30 });
    expect(first.events).toEqual(all.slice(0, 2));
    expect(first.hasMore).toBe(true);
    const rest = journal.listEventPage("run_1", {
      afterSequence: first.events.at(-1)!.sequence,
      limit: 2,
      maxBytes: 1 << 30,
    });
    expect(rest).toEqual({ events: all.slice(2), hasMore: false });
  });

  it("The byte world is the same as the Kanban entry: events with large items will end the page early, but there will be at least one event on each page.", async () => {
    const { db, journal } = openIntrospectableJournal();
    seedRun(db, journal, { runId: "run_1", cwd: "/repo" });
    for (let ordinal = 1; ordinal <= 3; ordinal += 1) {
      journal.appendEvent("run_1", {
        type: "report",
        instance: { siteId: "report#1", ordinal },
        item: "y".repeat(4096),
      });
    }
    const seen: number[] = [];
    let cursor: number | undefined;
    for (;;) {
      const page = journal.listEventPage("run_1", {
        ...(cursor === undefined ? {} : { afterSequence: cursor }),
        limit: 500,
        maxBytes: 5000,
      });
      expect(page.events).toHaveLength(1);
      seen.push(...page.events.map((stored) => stored.sequence));
      cursor = page.events.at(-1)!.sequence;
      if (!page.hasMore) break;
    }
    expect(seen).toHaveLength(3);
  });
});

// ————————————————————————————————————————————————————————————————
// Zero migration final state coding (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "The journal"): The physical column is still the old five values,
// Logic `errored` / `stopped{reason}` only lives in the codec. The table below is the one reviewed by users in the spec.
// ————————————————————————————————————————————————————————————————
describe("SqliteDwfJournalStore final state encoding (zero migration)", () => {
  const PARENT = "ses_terminal";

  function insertPhysicalRow(
    db: DatabaseSync,
    runId: string,
    status: string,
    failureJson: string | null,
    timeUpdated = 1,
  ): void {
    db.prepare(
      `insert into dwf_run (id, parent_session_id, cwd, caps_max_concurrency, spent_tokens, status,
         failure_json, time_created, time_updated) values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(runId, PARENT, "/repo", 4, 0, status, failureJson, 1, timeUpdated);
  }

  it("Historical rows are decoded according to the table: canceled→stopped(user), failed+Interrupted→stopped(interrupted), and the rest failed→errored", async () => {
    const { db, journal } = openIntrospectableJournal();
    insertPhysicalRow(db, "old_pending", "pending", null);
    insertPhysicalRow(db, "old_running", "running", null);
    insertPhysicalRow(db, "old_completed", "completed", null);
    insertPhysicalRow(db, "old_cancelled", "cancelled", null);
    insertPhysicalRow(
      db,
      "old_interrupted",
      "failed",
      JSON.stringify({ code: "Interrupted", message: "owning process exited" }),
    );
    insertPhysicalRow(
      db,
      "old_provider_crash",
      "failed",
      JSON.stringify({
        code: "DriverError",
        message: "Subagent turn failed",
        modelFailureReason: "rate_limited",
      }),
    );
    insertPhysicalRow(
      db,
      "old_script_error",
      "failed",
      JSON.stringify({ code: "DriverError", message: "boom" }),
    );
    insertPhysicalRow(
      db,
      "old_cap",
      "failed",
      JSON.stringify({ code: "ReportCapExceeded", message: "over" }),
    );
    insertPhysicalRow(db, "old_failed_bare", "failed", null);

    const statusOf = (runId: string) => {
      const record = journal.getRun(runId)!;
      return { status: record.status, stopReason: record.stopReason, code: record.failure?.code };
    };
    expect(statusOf("old_pending")).toEqual({
      status: "pending",
      stopReason: undefined,
      code: undefined,
    });
    expect(statusOf("old_running")).toEqual({
      status: "running",
      stopReason: undefined,
      code: undefined,
    });
    expect(statusOf("old_completed")).toEqual({
      status: "completed",
      stopReason: undefined,
      code: undefined,
    });
    expect(statusOf("old_cancelled")).toEqual({
      status: "stopped",
      stopReason: "user",
      code: undefined,
    });
    expect(statusOf("old_interrupted")).toEqual({
      status: "stopped",
      stopReason: "interrupted",
      code: "Interrupted",
    });
    // Line 6 (user review decision): The crash of the old provider is still errored and cannot be resumed.
    expect(statusOf("old_provider_crash")).toEqual({
      status: "errored",
      stopReason: undefined,
      code: "DriverError",
    });
    expect(statusOf("old_script_error")).toEqual({
      status: "errored",
      stopReason: undefined,
      code: "DriverError",
    });
    expect(statusOf("old_cap")).toEqual({
      status: "errored",
      stopReason: undefined,
      code: "ReportCapExceeded",
    });
    expect(statusOf("old_failed_bare")).toEqual({
      status: "errored",
      stopReason: undefined,
      code: undefined,
    });
    // Absent keys are really absent (contract-tested toEqual style).
    expect("stopReason" in journal.getRun("old_completed")!).toBe(false);
    expect("failure" in journal.getRun("old_cancelled")!).toBe(false);
  });

  it("Newly written stopped completed canceled + envelope, errored completed failed + failed as is; round trip field-by-field equality", async () => {
    const { db, journal } = openIntrospectableJournal();
    for (const runId of ["s_user", "s_model", "s_provider", "s_interrupted", "e_script"]) {
      journal.createRun({
        runId,
        parentSessionId: PARENT,
        cwd: "/repo",
        caps: CAPS,
        spentTokens: 0,
        status: "running",
      });
    }
    journal.updateRunStatus("s_user", "stopped", { stopReason: "user" });
    journal.updateRunStatus("s_model", "stopped", { stopReason: "model" });
    const providerStop = {
      code: "ProviderStop" as const,
      message: "Sign-in to PixCode expired.",
      providerStop: {
        kind: "auth" as const,
        reason: "auth_failed",
        providerCode: "1006",
        subagent: "verify@2",
      },
    };
    journal.updateRunStatus("s_provider", "stopped", {
      stopReason: "provider",
      failure: providerStop,
    });
    journal.updateRunStatus("s_interrupted", "stopped", {
      stopReason: "interrupted",
      failure: { code: "Interrupted", message: "owning process exited" },
    });
    journal.updateRunStatus("e_script", "errored", {
      failure: { code: "DriverError", message: "boom" },
    });

    const physical = db
      .prepare(
        "select id, status, failure_json from dwf_run where parent_session_id = ? order by id",
      )
      .all(PARENT) as { id: string; status: string; failure_json: string | null }[];
    expect(physical.map((row) => [row.id, row.status])).toEqual([
      ["e_script", "failed"],
      ["s_interrupted", "cancelled"],
      ["s_model", "cancelled"],
      ["s_provider", "cancelled"],
      ["s_user", "cancelled"],
    ]);
    expect(JSON.parse(physical.find((row) => row.id === "s_user")!.failure_json!)).toEqual({
      stopReason: "user",
    });
    expect(JSON.parse(physical.find((row) => row.id === "s_provider")!.failure_json!)).toEqual({
      stopReason: "provider",
      error: providerStop,
    });
    expect(JSON.parse(physical.find((row) => row.id === "e_script")!.failure_json!)).toEqual({
      code: "DriverError",
      message: "boom",
    });

    expect(journal.getRun("s_user")).toMatchObject({ status: "stopped", stopReason: "user" });
    expect("failure" in journal.getRun("s_user")!).toBe(false);
    expect(journal.getRun("s_model")).toMatchObject({ status: "stopped", stopReason: "model" });
    expect(journal.getRun("s_provider")).toMatchObject({
      status: "stopped",
      stopReason: "provider",
      failure: providerStop,
    });
    expect(journal.getRun("s_interrupted")).toMatchObject({
      status: "stopped",
      stopReason: "interrupted",
    });
    expect(journal.getRun("e_script")).toMatchObject({
      status: "errored",
      failure: { code: "DriverError" },
    });
    expect("stopReason" in journal.getRun("e_script")!).toBe(false);
    // The set of physical final states has not changed: none of the non-final state queries are returned.
    expect(journal.listNonTerminalRuns(PARENT)).toEqual([]);
    // resume Return to running Clear the envelope (same semantics as contract suite).
    journal.updateRunStatus("s_provider", "running");
    expect(journal.getRun("s_provider")).toMatchObject({ status: "running" });
    expect("stopReason" in journal.getRun("s_provider")!).toBe(false);
  });

  it("Statuses filtering distinguishes errored from stopped (shared physical failed) in SQL", async () => {
    const { db, journal } = openIntrospectableJournal();
    insertPhysicalRow(db, "p_cancelled", "cancelled", null, 5);
    insertPhysicalRow(
      db,
      "p_interrupted",
      "failed",
      JSON.stringify({ code: "Interrupted", message: "x" }),
      4,
    );
    insertPhysicalRow(
      db,
      "p_errored",
      "failed",
      JSON.stringify({ code: "DriverError", message: "x" }),
      3,
    );
    insertPhysicalRow(db, "p_errored_bare", "failed", null, 2);
    insertPhysicalRow(db, "p_completed", "completed", null, 1);
    journal.createRun({
      runId: "n_stopped",
      parentSessionId: PARENT,
      cwd: "/repo",
      caps: CAPS,
      spentTokens: 0,
      status: "running",
    });
    journal.updateRunStatus("n_stopped", "stopped", { stopReason: "provider" });

    const ids = (statuses: RunRecord["status"][]) =>
      journal
        .listRuns({ cwd: "/repo", limit: 20, statuses })
        .map((row) => row.runId)
        .sort();
    expect(ids(["stopped"])).toEqual(["n_stopped", "p_cancelled", "p_interrupted"]);
    expect(ids(["errored"])).toEqual(["p_errored", "p_errored_bare"]);
    expect(ids(["completed", "errored"])).toEqual(["p_completed", "p_errored", "p_errored_bare"]);
    // limit acts after filtering: when there are only two errored items, limit 1 returns the most recently updated item and is not occupied by stopped lines.
    expect(
      journal.listRuns({ cwd: "/repo", limit: 1, statuses: ["errored"] }).map((row) => row.runId),
    ).toEqual(["p_errored"]);
    // Enumerate with stopReason (logical vocabulary), without failure (still narrow projection).
    const stopped = journal.listRuns({ cwd: "/repo", limit: 20, statuses: ["stopped"] });
    expect(stopped.find((row) => row.runId === "p_interrupted")).toMatchObject({
      stopReason: "interrupted",
    });
    expect(stopped.find((row) => row.runId === "n_stopped")).toMatchObject({
      stopReason: "provider",
    });
    expect(stopped.every((row) => !("failure" in row))).toBe(true);
  });
});

/**
 * The activity interval of each life (the duration of the completion card,
 * docs/dynamic-workflow/transcript-and-notifications.md "How long it took").
 *
 * The time of the event is determined by appendEvent `Date.now()`, so "how long did it last" in the test can only be fixed afterwards: append is completed
 * The event is rewritten according to sequence `time_created` to simulate a run that lasts for several hours and is interrupted by a restart. What was rewritten is
 * The query shape of the only column read in this reading page is the same as that in the real database.
 */
describe("SQLite dwf journal store — listRunLifeSpans", () => {
  const RUN_ID = "run_lives";

  /** Press sequence to pin the moments of certain events. */
  function stampEvent(db: DatabaseSync, sequence: number, timeCreated: number): void {
    db.prepare("update dwf_event set time_created = ? where run_id = ? and sequence = ?").run(
      timeCreated,
      RUN_ID,
      sequence,
    );
  }

  function seedLifeRun(): {
    db: DatabaseSync;
    journal: JournalStorePort & DwfRunIntrospectionQueries;
  } {
    const { db, journal } = openIntrospectableJournal();
    journal.createRun({ runId: RUN_ID, caps: CAPS, spentTokens: 0, status: "running" });
    return { db, journal };
  }

  it("Single life: from run-started to the last event of this life", async () => {
    const { db, journal } = seedLifeRun();
    journal.appendEvent(RUN_ID, { type: "run-started", runId: RUN_ID, caps: CAPS });
    journal.appendEvent(RUN_ID, { type: "log", message: "working" });
    journal.appendEvent(RUN_ID, { type: "run-settled", status: "completed" });
    stampEvent(db, 0, 1_000);
    stampEvent(db, 1, 5_000);
    stampEvent(db, 2, 61_000);

    expect(journal.listRunLifeSpans(RUN_ID)).toEqual([
      { startedAt: 1_000, lastActivityAt: 61_000 },
    ]);
  });

  it("Multiple lives: Each life is counted as one period, and the gaps between lives do not appear in any one period.", async () => {
    const { db, journal } = seedLifeRun();
    // First life: ran for an hour and was interrupted by a restart (no run-settled).
    journal.appendEvent(RUN_ID, { type: "run-started", runId: RUN_ID, caps: CAPS });
    journal.appendEvent(RUN_ID, { type: "log", message: "last action of the first life" });
    // Second life: resume after the whole weekend and complete in two minutes.
    journal.appendEvent(RUN_ID, { type: "run-started", runId: RUN_ID, caps: CAPS });
    journal.appendEvent(RUN_ID, { type: "log", message: "replay" });
    journal.appendEvent(RUN_ID, { type: "run-settled", status: "completed" });
    stampEvent(db, 0, 0);
    stampEvent(db, 1, 3_600_000);
    stampEvent(db, 2, 200_000_000);
    stampEvent(db, 3, 200_060_000);
    stampEvent(db, 4, 200_120_000);

    const spans = journal.listRunLifeSpans(RUN_ID);

    expect(spans).toEqual([
      { startedAt: 0, lastActivityAt: 3_600_000 },
      { startedAt: 200_000_000, lastActivityAt: 200_120_000 },
    ]);
    // The sum of active durations = 1 hour + 2 minutes; the dead time between lifetimes (≈ 54 hours) is not included.
    const activeMs = spans.reduce((sum, span) => sum + (span.lastActivityAt - span.startedAt), 0);
    expect(activeMs).toBe(3_600_000 + 120_000);
  });

  it("There is only one event run-started in a lifetime: the interval degenerates to 0, not null", async () => {
    const { db, journal } = seedLifeRun();
    journal.appendEvent(RUN_ID, { type: "run-started", runId: RUN_ID, caps: CAPS });
    stampEvent(db, 0, 7_000);

    expect(journal.listRunLifeSpans(RUN_ID)).toEqual([{ startedAt: 7_000, lastActivityAt: 7_000 }]);
  });

  it("Runs without run-started and unknown runs return empty arrays (no evidence, not 0 duration)", async () => {
    const { journal } = seedLifeRun();
    journal.appendEvent(RUN_ID, { type: "log", message: "log only" });

    expect(journal.listRunLifeSpans(RUN_ID)).toEqual([]);
    expect(journal.listRunLifeSpans("run_never_seen")).toEqual([]);
  });

  it("Only look at the events of this run: events from another run will not sneak in.", async () => {
    const { db, journal } = seedLifeRun();
    journal.createRun({ runId: "run_other", caps: CAPS, spentTokens: 0, status: "running" });
    journal.appendEvent(RUN_ID, { type: "run-started", runId: RUN_ID, caps: CAPS });
    journal.appendEvent("run_other", { type: "run-started", runId: "run_other", caps: CAPS });
    journal.appendEvent("run_other", { type: "log", message: "someone else's work" });
    stampEvent(db, 0, 10_000);
    db.prepare("update dwf_event set time_created = ? where run_id = 'run_other'").run(999_000);

    expect(journal.listRunLifeSpans(RUN_ID)).toEqual([
      { startedAt: 10_000, lastActivityAt: 10_000 },
    ]);
    expect(journal.listRunLifeSpans("run_other")).toEqual([
      { startedAt: 999_000, lastActivityAt: 999_000 },
    ]);
  });
});

// Count queries must not reuse directories with limit, nor cross parent sessions or load result bodies.
it("reads complete lightweight workflow activity history beyond preview limits", () => {
  const { db, journal } = openJournalDb();
  for (let index = 0; index < 11; index++) {
    journal.createRun({
      ...RUN,
      runId: `history-${index}`,
      status: index < 9 ? "completed" : "stopped",
    });
  }
  journal.createRun({ ...RUN, runId: "foreign", parentSessionId: "another", status: "completed" });
  journal.putActor({ ...ACTOR, runId: "history-0" });
  const history = createDwfJournalStore(db) as JournalStorePort & {
    getActivityHistory(
      parentSessionId: string,
    ): import("@pixcode/contracts").DynamicWorkflowActivityHistory;
  };
  const result = history.getActivityHistory(RUN.parentSessionId!);
  expect(result.runs).toHaveLength(11);
  expect(result.runs.filter((run) => run.status === "completed")).toHaveLength(9);
  expect(
    result.runs.every((run) => Object.keys(run).sort().join() === "runId,sequence,status"),
  ).toBe(true);
  expect(result.childSessionIds).toEqual([ACTOR.sessionId]);
});

it.each(["baseline", "upgrade"] as const)(
  "%s activity history queries only this session; upgrade preserves data and reopening is idempotent",
  async (mode) => {
    const directory = await mkdtemp(join(tmpdir(), "dwf-parent-index-"));
    const dbPath = join(directory, "session.sqlite");
    const db = new DatabaseSync(dbPath);
    const migrationId = "0026_dwf_run_parent_session_index";
    try {
      if (mode === "baseline") {
        db.exec(
          await readFile(
            new URL("../src/storage/session-store/schema.baseline.sql", import.meta.url),
            "utf8",
          ),
        );
      } else {
        db.exec("BEGIN IMMEDIATE");
        ensureSqliteSchemaMigrationTable(db);
        for (const migration of SQLITE_MIGRATIONS.filter((item) => item.id < migrationId))
          applySqliteSchemaMigration(db, migration);
        db.exec("COMMIT");
      }
      const journal = createDwfJournalStore(db);
      const history = journal as JournalStorePort & {
        getActivityHistory(
          parent: string,
        ): import("@pixcode/contracts").DynamicWorkflowActivityHistory;
      };
      journal.createRun(RUN);
      journal.putActor(ACTOR);
      journal.appendEvent(RUN.runId, { type: "run-started", runId: RUN.runId, caps: CAPS });
      const expected = history.getActivityHistory(RUN.parentSessionId!);
      // There are far more irrelevant sessions than target sessions; assert query plans rather than relying on time-consuming thresholds based on machine speed.
      db.exec("BEGIN");
      const insertRun = db.prepare(
        "INSERT INTO dwf_run(id,parent_session_id,caps_max_concurrency,status,time_created,time_updated) VALUES(?,?,1,'completed',1,1)",
      );
      const insertActor = db.prepare(
        "INSERT INTO dwf_actor(run_id,site_id,ordinal,session_id,time_created,time_updated) VALUES(?,'worker',?,?,1,1)",
      );
      for (let i = 0; i < 10_000; i++) {
        const runId = `unrelated-${i}`;
        insertRun.run(runId, "another-parent");
        for (let j = 0; j < 3; j++) insertActor.run(runId, j, `${runId}-${j}`);
      }
      db.exec("COMMIT");
      const rows = () =>
        ["dwf_run", "dwf_actor", "dwf_node", "dwf_event"].map((table) =>
          db.prepare(`SELECT * FROM ${table} ORDER BY id`).all(),
        );
      const before = rows();
      if (mode === "upgrade") {
        await runSqliteSessionMigrations(db, dbPath);
        expect(rows()).toEqual(before);
        const record = db.prepare("SELECT * FROM schema_migration WHERE id=?").get(migrationId);
        expect(record).toBeDefined();
        await runSqliteSessionMigrations(db, dbPath);
        expect(db.prepare("SELECT * FROM schema_migration WHERE id=?").get(migrationId)).toEqual(
          record,
        );
        expect(rows()).toEqual(before);
      }
      const prepare = vi.spyOn(db, "prepare");
      const actual = history.getActivityHistory(RUN.parentSessionId!);
      const queries = prepare.mock.calls.map(([sql]) => sql);
      prepare.mockRestore();
      expect(actual).toEqual(expected);
      expect(queries).toHaveLength(2);
      const plans = queries.map((sql) =>
        db
          .prepare("EXPLAIN QUERY PLAN " + sql)
          .all(RUN.parentSessionId!)
          .map((row) => String(row.detail))
          .join("\n"),
      );
      for (const plan of plans) {
        expect(plan).toContain("SEARCH r USING INDEX dwf_run_parent_session_idx");
        expect(plan).not.toMatch(/SCAN [ra]\b/);
      }
      expect(plans[1]).toContain("SEARCH a USING INDEX dwf_actor_run_idx");
    } finally {
      db.close();
      await rm(directory, { force: true, recursive: true });
    }
  },
);
