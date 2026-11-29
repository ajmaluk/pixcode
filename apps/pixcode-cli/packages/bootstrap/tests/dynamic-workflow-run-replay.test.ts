// The settlement source of dwf run cold replay (docs/dynamic-workflow/presentation.md "Cold replay"):
// When the line is the final state, the `run-settled` at the end of the playback will always be cast according to the line - the one stored in the journal (regardless of the old and new vocabulary) will give way;
// Appended when the tail is not settled (process death/orphan convergence only redirects).
//
// Reason for repair (2026-09-15, desktop actual test): 2026-09-14 The `run-settled` written before the reconstruction of the final state vocabulary contains old words
// canceled / failed, the event payload is played back as it is, the reducer cannot recognize it, and the run is left running. Use real SQLite here
// The journal drops exactly the same bytes (appendEvent stores JSON as it is), and the run must be in the final state after pinning the playback + reducer.
import { SessionEventType, type SessionEvent } from "@pixcode/contracts";
import { ProductProjection } from "../src/pixcode-protocol-v4/product-projection.js";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createSqliteSessionStore, type DwfRunSessionListItem } from "@pixcode/adapters/storage";
import type { JournalStorePort, RunEvent } from "@pixcode/dynamic-workflow";
import { reduceWorkflowRunsState, type WorkflowRunsState } from "@pixcode/shared/pixcode-protocol-v4";
import { toProgressPayload } from "../src/app/dynamic-workflow-run-launch.js";
import { replayRunProgress } from "../src/app/dynamic-workflow-run-replay.js";
import { mintActorSessionId } from "../src/app/workflow-driver.js";
import { resolveDynamicWorkflowJournalStore } from "../src/app/dynamic-workflow-run-service.js";

const PARENT = "sess_replay_parent";
// The third parameter of cold playback: the concurrency ceiling of this process only falls on the `run-started` load (docs/dynamic-workflow/concurrency.md "Two bounds on a run").
// The use case here only looks at settlement, just take a fixed value; the live side (toProgressPayload) passes the same value, and the byte-by-byte contract is established.
const CEILING = 6;

type Journal = JournalStorePort & {
  listRunsByParentSession(parentSessionId: string, limit: number): DwfRunSessionListItem[];
};

let tempRoot: string;
let store: Awaited<ReturnType<typeof createSqliteSessionStore>>;
let journal: Journal;

beforeEach(async () => {
  tempRoot = await mkdtemp(join(tmpdir(), "pixcode-dwf-replay-"));
  store = await createSqliteSessionStore({ dbPath: join(tempRoot, "session.sqlite") });
  const resolved = resolveDynamicWorkflowJournalStore(store as never);
  if (resolved === undefined) throw new Error("sqlite store must expose the dwf journal");
  journal = resolved as Journal;
});

afterEach(async () => {
  await store.close?.();
  await rm(tempRoot, { force: true, recursive: true });
});

function createRun(runId: string): void {
  journal.createRun({
    runId,
    parentSessionId: PARENT,
    cwd: "/repo",
    toolCallId: `call-${runId}`,
    scriptText: "const a = agent('a');",
    scriptHash: "sha-a",
    caps: { maxConcurrency: 4 },
    spentTokens: 0,
    status: "running",
  });
  journal.appendEvent(runId, {
    type: "run-started",
    runId,
    caps: { maxConcurrency: 4 },
  } as RunEvent);
  journal.appendEvent(runId, {
    type: "actor-created",
    actor: { siteId: "actor#1", ordinal: 1 },
    name: "a",
  } as RunEvent);
}

/** The settlement event of the old vocabulary: `appendEvent` stores JSON as it is, and the bytes left behind are the bytes before 2026-09-14. */
function appendLegacySettle(runId: string, status: "cancelled" | "failed", error?: unknown): void {
  journal.appendEvent(runId, {
    type: "run-settled",
    status,
    ...(error === undefined ? {} : { error }),
  } as unknown as RunEvent);
}

function rowOf(runId: string): DwfRunSessionListItem {
  const row = journal.listRunsByParentSession(PARENT, 8).find((item) => item.runId === runId);
  if (row === undefined) throw new Error(`row missing for ${runId}`);
  return row;
}

function reduce(runId: string): WorkflowRunsState["runs"][number] {
  let state: WorkflowRunsState | undefined;
  for (const payload of replayRunProgress(rowOf(runId), journal, CEILING)) {
    state = reduceWorkflowRunsState(state, payload) ?? state;
  }
  const run = state?.runs.find((item) => item.runId === runId);
  if (run === undefined) throw new Error("run not projected");
  return run;
}

describe("replayRunProgress — Settling cast by row", () => {
  it("Old word list run-settled{cancelled} (line has been translated as stopped) → the end of the playback is the line cast stopped, the reducer is in the final state and can be restored", () => {
    createRun("dwfrun-legacy-cancelled");
    appendLegacySettle("dwfrun-legacy-cancelled", "cancelled");
    journal.updateRunStatus("dwfrun-legacy-cancelled", "stopped", { stopReason: "user" });

    const payloads = replayRunProgress(rowOf("dwfrun-legacy-cancelled"), journal, CEILING);
    const stored = journal.listEvents("dwfrun-legacy-cancelled", {
      types: "all",
      reportItems: "all",
    });
    // One in, one out: The existing settlement is replaced, not appended - the number of entries is consistent with the journal, and the water level follows the sequence of the replaced entry.
    expect(payloads).toHaveLength(stored.length);
    const last = payloads.at(-1);
    expect(last).toMatchObject({
      eventType: "run-settled",
      sequence: stored.at(-1)?.sequence,
      payload: { status: "stopped", stopReason: "user", resumable: true },
    });
    expect(
      payloads.some((payload) => (payload.payload as { status?: unknown }).status === "cancelled"),
    ).toBe(false);

    const run = reduce("dwfrun-legacy-cancelled");
    expect(run.status).toBe("stopped");
    expect(run.stopReason).toBe("user");
    expect(run.resumable).toBe(true);
  });

  it("Old word list run-settled{failed} (line is errored) → errored, the failed copy is by itself", () => {
    createRun("dwfrun-legacy-failed");
    appendLegacySettle("dwfrun-legacy-failed", "failed", { code: "DriverError", message: "boom" });
    journal.updateRunStatus("dwfrun-legacy-failed", "errored", {
      failure: { code: "DriverError", message: "boom" },
    });

    const run = reduce("dwfrun-legacy-failed");
    expect(run.status).toBe("errored");
    expect(run.error).toBe("boom");
    expect(run.resumable).toBeUndefined();
  });

  it("Current vocabulary: The settlement of line casting is the same as the saved one byte by byte (the same byte contract between live and cold playback remains unchanged)", () => {
    createRun("dwfrun-current");
    journal.updateRunStatus("dwfrun-current", "stopped", { stopReason: "model" });
    journal.appendEvent("dwfrun-current", {
      type: "run-settled",
      status: "stopped",
      stopReason: "model",
    } as RunEvent);

    const row = rowOf("dwfrun-current");
    const live = journal
      .listEvents("dwfrun-current", { types: "all", reportItems: "all" })
      .map((entry) =>
        toProgressPayload({
          event: entry.event,
          runId: row.runId,
          sequence: entry.sequence,
          toolCallId: row.toolCallId!,
          concurrencyCeiling: CEILING,
        }),
      );
    expect(JSON.stringify(replayRunProgress(row, journal, CEILING))).toBe(JSON.stringify(live));
  });

  it("The row is in the final state and the event stream is not settled (orphan convergence only changes the row) → append an interrupted settlement, explicit synthetic settlement does not advance the real water level", () => {
    createRun("dwfrun-orphan");
    journal.updateRunStatus("dwfrun-orphan", "stopped", {
      stopReason: "interrupted",
      failure: { code: "Interrupted", message: "owner exited" },
    });

    const stored = journal.listEvents("dwfrun-orphan", { types: "all", reportItems: "all" });
    const payloads = replayRunProgress(rowOf("dwfrun-orphan"), journal, CEILING);
    expect(payloads).toHaveLength(stored.length + 1);
    expect(payloads.at(-1)).toMatchObject({
      eventType: "run-settled",
      sequence: stored.at(-1)?.sequence ?? 0,
      syntheticSettlement: true,
      payload: { status: "stopped", stopReason: "interrupted", resumable: true },
    });
    expect(reduce("dwfrun-orphan").status).toBe("stopped");
  });

  it("The previous life settlement (cancel → resume) in the middle is retained as it is, and only the last one is replaced.", () => {
    createRun("dwfrun-resumed");
    appendLegacySettle("dwfrun-resumed", "cancelled");
    journal.appendEvent("dwfrun-resumed", {
      type: "run-started",
      runId: "dwfrun-resumed",
      caps: { maxConcurrency: 4 },
    } as RunEvent);
    journal.updateRunStatus("dwfrun-resumed", "completed");
    journal.appendEvent("dwfrun-resumed", { type: "run-settled", status: "completed" } as RunEvent);

    const payloads = replayRunProgress(rowOf("dwfrun-resumed"), journal, CEILING);
    const settles = payloads.filter((payload) => payload.eventType === "run-settled");
    expect(settles.map((payload) => (payload.payload as { status: string }).status)).toEqual([
      "cancelled",
      "completed",
    ]);
    expect(reduce("dwfrun-resumed").status).toBe("completed");
  });

  // ── Subagent model of this run (docs/dynamic-workflow/launch.md)───────────────────
  // It lives with the launch anchor `run-launched` (zero SQL, there is no such column on dwf_run): the live side gets it from the launch input parameter
  // Canonical concatenation is hung on the `run-started` payload, and cold replay is read back from the same event. The same key must be given on both sides,
  // Otherwise the projections before and after restart will no longer be consistent byte by byte.
  it("subagentModel on run-launched into run-started payload; cold playback is byte-for-byte equal to live", () => {
    const SUBAGENT = "acme/glm-5.3-flash$high";
    createRun("dwfrun-subagent");
    journal.appendEvent("dwfrun-subagent", {
      type: "run-launched",
      inputId: "input-origin",
      subagentModel: SUBAGENT,
    } as RunEvent);
    journal.updateRunStatus("dwfrun-subagent", "completed");
    journal.appendEvent("dwfrun-subagent", {
      type: "run-settled",
      status: "completed",
    } as RunEvent);

    const row = rowOf("dwfrun-subagent");
    const payloads = replayRunProgress(row, journal, CEILING);
    const started = payloads.find((payload) => payload.eventType === "run-started");
    expect(started?.payload).toMatchObject({
      subagentModel: SUBAGENT,
      concurrencyCeiling: CEILING,
    });
    // Derived fields only hang on run-started: other events carrying it will just repeat the same run-level fact for every payload.
    // `run-launched` itself is not counted - the payload is the original content of the event, and the model string is originally written in it.
    for (const payload of payloads) {
      if (payload.eventType === "run-started" || payload.eventType === "run-launched") continue;
      expect("subagentModel" in payload.payload).toBe(false);
    }

    // The same casting chain and the same value on the live side → byte-for-byte equality (the only contract of this module).
    const live = journal
      .listEvents("dwfrun-subagent", { types: "all", reportItems: "all" })
      .map((entry) =>
        toProgressPayload({
          event: entry.event,
          runId: row.runId,
          sequence: entry.sequence,
          toolCallId: row.toolCallId!,
          launchInputId: "input-origin",
          concurrencyCeiling: CEILING,
          subagentModel: SUBAGENT,
        }),
      );
    expect(JSON.stringify(payloads)).toBe(JSON.stringify(live));
  });

  it("run-launched does not have a sub-agent model: run-started payload does not have this key", () => {
    createRun("dwfrun-no-subagent");
    journal.appendEvent("dwfrun-no-subagent", {
      type: "run-launched",
      inputId: "input-origin",
    } as RunEvent);
    const started = replayRunProgress(rowOf("dwfrun-no-subagent"), journal, CEILING).find(
      (payload) => payload.eventType === "run-started",
    );
    // Absent rather than an empty string: the reader will use this to determine whether this run has a subagent model.
    expect("subagentModel" in started!.payload).toBe(false);
  });

  // ── Models of script names (docs/dynamic-workflow/launch.md "Models the script names")──────────
  // The binding table resides with `run-launched`, a derived `model` from actor-created which maps persona names to canonical strings.
  // Cold playback reads back the same table from the same event, and the loads on both sides are equal byte by byte.
  it("Derived model for actor-created payloads from run-launched's binding table; cold replay is byte-for-byte equal to live", () => {
    const BINDINGS = { "GLM-5.3-Flash": "acme/GLM-5.3-Flash" };
    createRun("dwfrun-bindings");
    journal.appendEvent("dwfrun-bindings", {
      type: "run-launched",
      inputId: "input-origin",
      modelBindings: BINDINGS,
    } as RunEvent);
    journal.appendEvent("dwfrun-bindings", {
      type: "actor-created",
      actor: { siteId: "actor#7", ordinal: 1 },
      name: "Reviewer",
      persona: { name: "Reviewer", model: "GLM-5.3-Flash" },
    } as RunEvent);
    journal.appendEvent("dwfrun-bindings", {
      type: "actor-created",
      actor: { siteId: "actor#8", ordinal: 1 },
      name: "Bystander",
      persona: { name: "Bystander" },
    } as RunEvent);

    const row = rowOf("dwfrun-bindings");
    const payloads = replayRunProgress(row, journal, CEILING);
    // createRun also built a subagent (without model); here we only look at the two added in this use case.
    const created = payloads.filter(
      (payload) =>
        payload.eventType === "actor-created" &&
        ["Reviewer", "Bystander"].includes(String(payload.payload.name)),
    );
    expect(created[0]?.payload).toMatchObject({ model: "acme/GLM-5.3-Flash" });
    expect("model" in created[1]!.payload).toBe(false);

    const live = journal
      .listEvents("dwfrun-bindings", { types: "all", reportItems: "all" })
      .map((entry) =>
        toProgressPayload({
          event: entry.event,
          runId: row.runId,
          sequence: entry.sequence,
          toolCallId: row.toolCallId!,
          launchInputId: "input-origin",
          concurrencyCeiling: CEILING,
          modelBindings: BINDINGS,
        }),
      );
    expect(JSON.stringify(payloads)).toBe(JSON.stringify(live));
  });

  // ── node-dispatched by ask (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Events")─────
  // It repeats the instance's birth fact and names the subagent, so `actorSessionId` is patched at the seams like actor-created.
  // Cold playback uses the same casting chain, and the envelope must be exactly the same - otherwise different instances will be included in the table before and after restarting the projection.
  it("ask's node-dispatched brings birth fact with actorSessionId; cold replay is byte-for-byte equal to live", () => {
    const actor = { siteId: "actor#1", ordinal: 1 };
    createRun("dwfrun-dispatch");
    journal.appendEvent("dwfrun-dispatch", {
      type: "node-dispatched",
      instance: { siteId: "ask#1", ordinal: 1 },
      kind: "ask",
      actor,
      actorName: "planner",
      actorPhaseName: "Prepare",
      phaseName: "Work",
      instructionsHead: "write a research outline",
    } as RunEvent);
    // Same article journal on world-read Distribution: None actor, there should not be a long session id.
    journal.appendEvent("dwfrun-dispatch", {
      type: "node-dispatched",
      instance: { siteId: "world-read#1", ordinal: 1 },
    } as RunEvent);

    const row = rowOf("dwfrun-dispatch");
    const payloads = replayRunProgress(row, journal, CEILING);
    const [ask, world] = payloads.filter((payload) => payload.eventType === "node-dispatched");
    expect(ask).toMatchObject({
      actorSessionId: mintActorSessionId("dwfrun-dispatch", actor),
      payload: {
        instance: { siteId: "ask#1", ordinal: 1 },
        kind: "ask",
        actor,
        actorName: "planner",
        actorPhaseName: "Prepare",
        phaseName: "Work",
        instructionsHead: "write a research outline",
      },
    });
    // cast is the same id as actor-created: both events refer to the same transcription of the same subagent.
    const created = payloads.find((payload) => payload.eventType === "actor-created");
    expect(ask?.actorSessionId).toBe(created?.actorSessionId);
    expect(world).toMatchObject({ payload: { instance: { siteId: "world-read#1", ordinal: 1 } } });
    expect("actorSessionId" in world!).toBe(false);

    const live = journal
      .listEvents("dwfrun-dispatch", { types: "all", reportItems: "all" })
      .map((entry) =>
        toProgressPayload({
          event: entry.event,
          runId: row.runId,
          sequence: entry.sequence,
          toolCallId: row.toolCallId!,
          concurrencyCeiling: CEILING,
        }),
      );
    expect(JSON.stringify(payloads)).toBe(JSON.stringify(live));
  });

  it("The cache settlement of ask contains the birth fact and actorSessionId; the settlement of world and live is not supplementary; the cold replay and live are equal byte by byte.", () => {
    const actor = { siteId: "actor#1", ordinal: 1 };
    createRun("dwfrun-cached");
    // Import hit: The answer is read from the predecessor's session.
    journal.appendEvent("dwfrun-cached", {
      type: "node-settled",
      instance: { siteId: "ask#1", ordinal: 1 },
      outcome: "ok",
      cached: true,
      kind: "ask",
      actor,
      actorSeq: 0,
      instructionsHead: "research",
      sourceSessionId: "sess-predecessor",
    } as RunEvent);
    // Replay hit: The answer was generated by the run itself.
    journal.appendEvent("dwfrun-cached", {
      type: "node-settled",
      instance: { siteId: "ask#2", ordinal: 1 },
      outcome: "ok",
      cached: true,
      kind: "ask",
      actor,
      actorSeq: 1,
    } as RunEvent);
    // There are two items without subagents: world-read cache settlement, and live settlement (not a birth event, without naming subagents).
    journal.appendEvent("dwfrun-cached", {
      type: "node-settled",
      instance: { siteId: "world-read#1", ordinal: 1 },
      outcome: "ok",
      cached: true,
    } as RunEvent);
    journal.appendEvent("dwfrun-cached", {
      type: "node-settled",
      instance: { siteId: "ask#3", ordinal: 1 },
      outcome: "ok",
    } as RunEvent);

    const row = rowOf("dwfrun-cached");
    const payloads = replayRunProgress(row, journal, CEILING);
    const settles = payloads.filter((payload) => payload.eventType === "node-settled");
    const own = mintActorSessionId("dwfrun-cached", actor);
    expect(settles.map((payload) => payload.actorSessionId)).toEqual([
      own,
      own,
      undefined,
      undefined,
    ]);
    // The payload is left as is: the precursor session remains in the payload (what the engine sent), and the derived fields are outside the payload.
    expect(settles[0]).toMatchObject({
      payload: { kind: "ask", actor, actorSeq: 0, sourceSessionId: "sess-predecessor" },
    });
    expect("actorSessionId" in settles[2]!).toBe(false);
    expect("actorSessionId" in settles[3]!).toBe(false);

    const live = journal
      .listEvents("dwfrun-cached", { types: "all", reportItems: "all" })
      .map((entry) =>
        toProgressPayload({
          event: entry.event,
          runId: row.runId,
          sequence: entry.sequence,
          toolCallId: row.toolCallId!,
          concurrencyCeiling: CEILING,
        }),
      );
    expect(JSON.stringify(payloads)).toBe(JSON.stringify(live));

    // Reduction surface: Both cache settlements are returned to the name of the subagent; the last one is the replay hit of this run, and the sessionId points back to this run.
    const run = reduce("dwfrun-cached");
    expect(
      run.nodes.filter((node) => node.actorSiteId === "actor#1").map((node) => node.siteId),
    ).toEqual(["ask#1", "ask#2"]);
    expect(run.actors[0]?.sessionId).toBe(own);
  });

  it("The line is not in the final state (the run that is really running in this session is excluded by the caller; here it is from another process) → the event is played back as it is, without additional settlement.", () => {
    createRun("dwfrun-live");
    const stored = journal.listEvents("dwfrun-live", { types: "all", reportItems: "all" });
    const payloads = replayRunProgress(rowOf("dwfrun-live"), journal, CEILING);
    expect(payloads).toHaveLength(stored.length);
    expect(payloads.some((payload) => payload.eventType === "run-settled")).toBe(false);
    expect(reduce("dwfrun-live").status).toBe("running");
  });
});

it("Synthetic settlement of orphan rows does not occupy the recovery startup sequence number. After recovery, stop control is available and success is only counted once.", () => {
  const runId = "orphan-resume";
  createRun(runId);
  journal.updateRunStatus(runId, "stopped", { stopReason: "interrupted" });
  const projection = new ProductProjection(PARENT, "epoch");
  let seq = 0;
  const emit = (payload: ReturnType<typeof replayRunProgress>[number]) => {
    projection.applyEvent({
      id: `event-${++seq}`,
      sessionId: PARENT,
      sequenceNumber: seq,
      timestamp: new Date(),
      traceId: "trace",
      type: SessionEventType.DynamicWorkflowRunProgress,
      payload,
    } as SessionEvent);
  };
  const coldPayloads = replayRunProgress(rowOf(runId), journal, CEILING);
  for (const payload of coldPayloads) emit(payload);
  expect(projection.getSnapshot().workflowRuns?.runs[0]?.status).toBe("stopped");
  const started = journal.appendEvent(runId, {
    type: "run-started",
    runId,
    caps: { maxConcurrency: 4 },
  } as RunEvent);
  emit(
    toProgressPayload({
      event: started.event,
      runId,
      sequence: started.sequence,
      concurrencyCeiling: CEILING,
    }),
  );
  // stop control is derived from the running state; the running state must be restored before the next engine event occurs.
  // A late stop of the old synthesis cannot overwrite the real running state that has been restored.
  emit(coldPayloads.at(-1)!);
  expect(projection.getSnapshot().workflowRuns?.runs[0]?.status).toBe("running");
  expect(projection.getSnapshot().completedActivityCount).toBe(0);
  const settled = journal.appendEvent(runId, {
    type: "run-settled",
    status: "completed",
  } as RunEvent);
  const payload = toProgressPayload({
    event: settled.event,
    runId,
    sequence: settled.sequence,
    concurrencyCeiling: CEILING,
  });
  emit(payload);
  emit(payload);
  expect(projection.getSnapshot().completedActivityCount).toBe(1);
});
