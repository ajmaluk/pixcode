import { describe, expect, it } from "vitest";
import {
  InMemoryJournalStore,
  WorkflowEngine,
  WorkflowError,
  inputHash,
  refToString,
  type AskSpec,
  type Caps,
  type InstanceRef,
  type NodeKind,
  type NodeRecord,
  type PersonaSpec,
  type RunEvent,
  type StoredEvent,
  type ValidateFn,
} from "../../src/engine/index.js";
import { FakeDriver, flush } from "./fake-driver.js";
import { REPORT_CAPS } from "../../src/facade/report-caps.js";
import { validate } from "../../src/schema/validate.js";
import type { JsonSchema } from "../../src/schema/types.js";

const RUN = "run";

function inst(siteId: string, ordinal = 1): InstanceRef {
  return { siteId, ordinal };
}

/** A minimal validator based on schema.required (simulating the violation output of a real validator). */
const requireFields: ValidateFn = (schema, value) => {
  const required = (schema as { required?: string[] } | undefined)?.required ?? [];
  const obj = (value ?? {}) as Record<string, unknown>;
  return required
    .filter((k) => obj[k] === undefined)
    .map((k) => ({ path: k, expected: "present", got: "undefined" }));
};

interface SetupOpts {
  journal?: InMemoryJournalStore;
  caps?: Caps;
  askSpecs?: Map<string, AskSpec>;
  validate?: ValidateFn;
  deferSessions?: boolean;
  name?: string;
  scriptText?: string;
  scriptHash?: string;
  parentSessionId?: string;
  cwd?: string;
  toolCallId?: string;
  resumedFrom?: string;
  /** Simulate model file parsing on the driver side (write the parsing results into the actor record when the session is created). */
  resolveModel?: (persona: { model?: string }) => string;
}

function setup(opts: SetupOpts = {}) {
  const journal = opts.journal ?? new InMemoryJournalStore();
  const driver = new FakeDriver(journal, {
    deferSessions: opts.deferSessions,
    ...(opts.resolveModel === undefined ? {} : { resolveModel: opts.resolveModel, runId: RUN }),
  });
  const engine = new WorkflowEngine({
    runId: RUN,
    driver,
    caps: opts.caps ?? { maxConcurrency: 16 },
    // askSpecs must cover every ask site in the script (miss is a hard error), and the fixture defaults to this file
    // The two sites used are explicitly marked as untyped.
    askSpecs: opts.askSpecs ?? untypedSpecs("ask#1", "ask#2"),
    validate: opts.validate ?? (() => []),
    ...(opts.name === undefined ? {} : { name: opts.name }),
    ...(opts.scriptText === undefined ? {} : { scriptText: opts.scriptText }),
    ...(opts.scriptHash === undefined ? {} : { scriptHash: opts.scriptHash }),
    ...(opts.parentSessionId === undefined ? {} : { parentSessionId: opts.parentSessionId }),
    ...(opts.cwd === undefined ? {} : { cwd: opts.cwd }),
    ...(opts.toolCallId === undefined ? {} : { toolCallId: opts.toolCallId }),
    ...(opts.resumedFrom === undefined ? {} : { resumedFrom: opts.resumedFrom }),
  });
  return { journal, driver, engine };
}

/** Explicitly mark several ask sites as untyped (the engine no longer treats absence as untyped). */
const untypedSpecs = (...siteIds: string[]): Map<string, AskSpec> =>
  new Map(siteIds.map((id) => [id, { typed: false } as AskSpec]));

const typedSpecs = () =>
  new Map<string, AskSpec>([["ask#1", { typed: true, schema: { required: ["x"] } }]]);

describe("WorkflowEngine — happy path", () => {
  it("dispatches, accepts a valid submit, and journals the node", async () => {
    const { engine, driver, journal } = setup({ askSpecs: typedSpecs(), validate: requireFields });
    const actor = engine.createActor("actor#1", "planner");
    const p = engine.ask("ask#1", actor, "do it");
    await flush();

    expect(driver.startAskCount()).toBe(1);
    expect(driver.startAsks[0]?.message.typed).toBe(true);
    expect(driver.startAsks[0]?.message.schema).toEqual({ required: ["x"] });

    engine.askStats(inst("ask#1"), { tokens: 10, toolCalls: 1, turns: 1 });
    engine.askSubmitAttempted(inst("ask#1"), { x: 1 });

    expect(driver.submitResponses.at(-1)?.verdict.kind).toBe("accept");
    await expect(p).resolves.toEqual({ x: 1 });

    const node = journal.getNode(RUN, "ask#1", 1);
    expect(node?.status).toBe("completed");
    expect(node?.actorSeq).toBe(0);
    expect(node?.inputHash).toBe(inputHash("do it"));
    expect(node?.result).toEqual({ x: 1 });
    expect(node?.stats).toEqual({ tokens: 10, toolCalls: 1, turns: 1 });
    expect(node?.actorSiteId).toBe("actor#1");

    engine.complete("final artifact");
    await expect(engine.settled).resolves.toEqual({
      status: "completed",
      artifact: "final artifact",
    });
    expect(engine.status()).toBe("completed");
  });
});

describe("WorkflowEngine — validation + repair", () => {
  it("rejects invalid submits and fails after the 3 repair attempts are exhausted", async () => {
    const { engine, driver, journal } = setup({ askSpecs: typedSpecs(), validate: requireFields });
    const actor = engine.createActor("actor#1");
    const p = engine.ask("ask#1", actor, "do it");
    await flush();

    // 4 invalid submissions: the first 3 rejections (repair), the 4th budget exhausted → failed.
    for (let i = 0; i < 4; i++) engine.askSubmitAttempted(inst("ask#1"), {});

    const rejects = driver.submitResponses.filter((r) => r.verdict.kind === "reject");
    expect(rejects).toHaveLength(3);
    expect(driver.cancels).toContainEqual(inst("ask#1"));

    await expect(p).rejects.toMatchObject({ code: "ValidationFailed" });
    const err = await p.catch((e: unknown) => e as { violations?: unknown[] });
    expect(err.violations?.length).toBeGreaterThan(0);

    const node = journal.getNode(RUN, "ask#1", 1);
    expect(node?.status).toBe("failed");
    expect(node?.error?.code).toBe("ValidationFailed");
  });

  it("repairs successfully within the attempt limit", async () => {
    const { engine, driver } = setup({ askSpecs: typedSpecs(), validate: requireFields });
    const actor = engine.createActor("actor#1");
    const p = engine.ask("ask#1", actor, "do it");
    await flush();
    engine.askSubmitAttempted(inst("ask#1"), {}); // reject
    engine.askSubmitAttempted(inst("ask#1"), { x: 7 }); // accept
    await expect(p).resolves.toEqual({ x: 7 });
    expect(driver.submitResponses.map((r) => r.verdict.kind)).toEqual(["reject", "accept"]);
  });
});

describe("WorkflowEngine — nudge policy", () => {
  it("nudges once when the turn ends without a submit, then accepts", async () => {
    const { engine, driver } = setup({ askSpecs: typedSpecs(), validate: requireFields });
    const actor = engine.createActor("actor#1");
    const p = engine.ask("ask#1", actor, "do it");
    await flush();
    engine.askTurnEnded(inst("ask#1"), "not yet");
    expect(driver.submitResponses.at(-1)?.verdict.kind).toBe("nudge");
    engine.askSubmitAttempted(inst("ask#1"), { x: 1 });
    await expect(p).resolves.toEqual({ x: 1 });
  });

  it("fails with ResultNotSubmitted + final text when nudge is exhausted", async () => {
    const { engine, driver } = setup({ askSpecs: typedSpecs(), validate: requireFields });
    const actor = engine.createActor("actor#1");
    const p = engine.ask("ask#1", actor, "do it");
    await flush();
    engine.askTurnEnded(inst("ask#1"), "text one"); // nudge
    engine.askTurnEnded(inst("ask#1"), "final words"); // exhausted → fail
    await expect(p).rejects.toMatchObject({ code: "ResultNotSubmitted", finalText: "final words" });
    expect(driver.cancels).toContainEqual(inst("ask#1"));
  });
});

describe("WorkflowEngine — untyped ask", () => {
  it("settles on turn end with the final text and offers no submit tool", async () => {
    const { engine, driver, journal } = setup(); // Sites are explicitly marked as untyped
    const actor = engine.createActor("actor#1");
    const p = engine.ask("ask#1", actor, "summarize");
    await flush();
    expect(driver.startAsks[0]?.message.typed).toBe(false);
    engine.askTurnEnded(inst("ask#1"), "the answer");
    await expect(p).resolves.toBe("the answer");
    expect(journal.getNode(RUN, "ask#1", 1)?.result).toBe("the answer");
  });
});

describe("WorkflowEngine — per-actor FIFO", () => {
  it("serializes concurrent asks on one actor and journals actorSeq in admission order", async () => {
    const { engine, driver, journal } = setup();
    const actor = engine.createActor("actor#1");
    const p1 = engine.ask("ask#1", actor, "A");
    const p2 = engine.ask("ask#2", actor, "B");
    await flush();

    // Only the leader of the team is dispatched, and the second ask waits for the first to settle.
    expect(driver.startAskCount()).toBe(1);
    expect(driver.startAsks[0]?.instance).toEqual(inst("ask#1"));

    engine.askTurnEnded(inst("ask#1"), "ra");
    await flush();
    expect(driver.startAskCount()).toBe(2);
    expect(driver.startAsks[1]?.instance).toEqual(inst("ask#2"));

    engine.askTurnEnded(inst("ask#2"), "rb");
    await expect(Promise.all([p1, p2])).resolves.toEqual(["ra", "rb"]);

    expect(journal.getNode(RUN, "ask#1", 1)?.actorSeq).toBe(0);
    expect(journal.getNode(RUN, "ask#2", 1)?.actorSeq).toBe(1);
  });
});

describe("WorkflowEngine — replay", () => {
  it("short-circuits journaled nodes with zero startAsk calls", async () => {
    const journal = new InMemoryJournalStore();
    journal.createRun({
      runId: RUN,
      caps: { maxConcurrency: 16 },
      spentTokens: 0,
      status: "running",
    });
    journal.putActor({ runId: RUN, siteId: "actor#1", ordinal: 1 });
    journal.putNode({
      runId: RUN,
      siteId: "ask#1",
      ordinal: 1,
      kind: "ask",
      actorSiteId: "actor#1",
      actorOrdinal: 1,
      actorSeq: 0,
      inputHash: inputHash("do it"),
      status: "completed",
      result: { x: 42 },
    });

    const { engine, driver } = setup({ journal });
    const actor = engine.createActor("actor#1");
    const p = engine.ask("ask#1", actor, "do it");
    await flush();

    expect(driver.startAskCount()).toBe(0);
    await expect(p).resolves.toEqual({ x: 42 });
  });

  it("fails the run loudly on an inputHash mismatch", async () => {
    const journal = new InMemoryJournalStore();
    journal.createRun({
      runId: RUN,
      caps: { maxConcurrency: 16 },
      spentTokens: 0,
      status: "running",
    });
    journal.putActor({ runId: RUN, siteId: "actor#1", ordinal: 1 });
    journal.putNode({
      runId: RUN,
      siteId: "ask#1",
      ordinal: 1,
      kind: "ask",
      actorSiteId: "actor#1",
      actorOrdinal: 1,
      actorSeq: 0,
      inputHash: "deadbeef", // Does not match the hash calculated during replay
      status: "completed",
      result: { x: 1 },
    });

    const { engine } = setup({ journal });
    const actor = engine.createActor("actor#1");
    const p = engine.ask("ask#1", actor, "do it");
    await expect(p).rejects.toMatchObject({ code: "InputHashMismatch" });
    await expect(engine.settled).resolves.toMatchObject({
      status: "errored",
      error: { code: "InputHashMismatch" },
    });

    // Two hashes are structured along with the error (same mismatch field as ScriptHashMismatch): one only in
    // Structured fields that appear on one of the two hash mismatch errors are a trap for readers.
    const err = await p.catch((e: unknown) => e as WorkflowError);
    expect(err.mismatch).toEqual({ expected: "deadbeef", got: inputHash("do it") });
    // The serializable form of the journal also carries it (failure_json is a persistent record read by the app).
    expect(err.toJSON()).toMatchObject({
      code: "InputHashMismatch",
      mismatch: { expected: "deadbeef", got: inputHash("do it") },
    });
    expect(journal.getRun(RUN)?.failure?.mismatch).toEqual({
      expected: "deadbeef",
      got: inputHash("do it"),
    });
  });

  it("enforces the recorded actorSeq via the hold rule when arrivals are scrambled", async () => {
    const journal = new InMemoryJournalStore();
    journal.createRun({
      runId: RUN,
      caps: { maxConcurrency: 16 },
      spentTokens: 0,
      status: "running",
    });
    journal.putActor({ runId: RUN, siteId: "actor#1", ordinal: 1 });
    // Recording order: ask#1@1 = seq0, ask#2@1 = seq1.
    journal.putNode({
      runId: RUN,
      siteId: "ask#1",
      ordinal: 1,
      kind: "ask",
      actorSiteId: "actor#1",
      actorOrdinal: 1,
      actorSeq: 0,
      inputHash: inputHash("A"),
      status: "completed",
      result: "r1",
    });
    journal.putNode({
      runId: RUN,
      siteId: "ask#2",
      ordinal: 1,
      kind: "ask",
      actorSiteId: "actor#1",
      actorOrdinal: 1,
      actorSeq: 1,
      inputHash: inputHash("B"),
      status: "completed",
      result: "r2",
    });

    const { engine, driver } = setup({ journal });
    const actor = engine.createActor("actor#1");
    // The order of arrival is opposite to that of records: first ask#2 (seq1, should be held), then ask#1 (seq0, trigger release).
    const pB = engine.ask("ask#2", actor, "B");
    const pA = engine.ask("ask#1", actor, "A");
    await expect(Promise.all([pA, pB])).resolves.toEqual(["r1", "r2"]);

    // Release order follows the recorded actorSeq, not arrival order.
    expect(driver.cachedSettleOrder()).toEqual(["ask#1@1", "ask#2@1"]);
    expect(driver.startAskCount()).toBe(0);
  });

  it("turns the same-site nondeterministic-ordinal gap into a loud inputHash failure (not wrong results)", async () => {
    // v1 limited design support: ask at the same site, gated by a non-deterministic precursor, has an ordinal based on arrival order rather than certainty.
    // The journal records ask#1@1=「plan A」, ask#1@2=「plan B」; replay if the order of the two is reversed,
    // The first arrival gets ordinal 1 but with "plan B" → does not match the recorded hash → run fails loudly and never gives an error result.
    const journal = new InMemoryJournalStore();
    journal.createRun({
      runId: RUN,
      caps: { maxConcurrency: 16 },
      spentTokens: 0,
      status: "running",
    });
    journal.putActor({ runId: RUN, siteId: "actor#1", ordinal: 1 });
    journal.putNode({
      runId: RUN,
      siteId: "ask#1",
      ordinal: 1,
      kind: "ask",
      actorSiteId: "actor#1",
      actorOrdinal: 1,
      actorSeq: 0,
      inputHash: inputHash("plan A"),
      status: "completed",
      result: "A",
    });
    journal.putNode({
      runId: RUN,
      siteId: "ask#1",
      ordinal: 2,
      kind: "ask",
      actorSiteId: "actor#1",
      actorOrdinal: 1,
      actorSeq: 1,
      inputHash: inputHash("plan B"),
      status: "completed",
      result: "B",
    });

    const { engine } = setup({ journal });
    const actor = engine.createActor("actor#1");
    const pB = engine.ask("ask#1", actor, "plan B"); // Get ordinal 1, but record plan A → mismatch
    await expect(pB).rejects.toMatchObject({ code: "InputHashMismatch" });
    await expect(engine.settled).resolves.toMatchObject({
      status: "errored",
      error: { code: "InputHashMismatch" },
    });
  });
});

describe("WorkflowEngine — mid-run crash + resume", () => {
  it("resumes over the same journal, short-circuiting finished nodes and finishing the rest", async () => {
    const journal = new InMemoryJournalStore();

    // run1: resolves ask#1, then "crashes" (ask#2 is not executed).
    {
      const driver1 = new FakeDriver(journal);
      const e1 = new WorkflowEngine({
        runId: RUN,
        driver: driver1,
        caps: { maxConcurrency: 16 },
        askSpecs: untypedSpecs("ask#1", "ask#2"),
        validate: () => [],
      });
      const a = e1.createActor("actor#1");
      const p1 = e1.ask("ask#1", a, "A");
      await flush();
      e1.askTurnEnded(inst("ask#1"), "RA");
      await expect(p1).resolves.toBe("RA");
    }

    // run2: Replay on the same journal.
    const driver2 = new FakeDriver(journal);
    const e2 = new WorkflowEngine({
      runId: RUN,
      driver: driver2,
      caps: { maxConcurrency: 16 },
      askSpecs: untypedSpecs("ask#1", "ask#2"),
      validate: () => [],
    });
    const a2 = e2.createActor("actor#1");

    const r1 = await e2.ask("ask#1", a2, "A"); // journal hit
    expect(r1).toBe("RA");
    expect(driver2.startAskCount(inst("ask#1"))).toBe(0); // Not re-executed

    const p2 = e2.ask("ask#2", a2, "B"); // New node, actual distribution
    await flush();
    expect(driver2.startAskCount(inst("ask#2"))).toBe(1);
    e2.askTurnEnded(inst("ask#2"), "RB");
    await expect(p2).resolves.toBe("RB");

    e2.complete("done");
    await expect(e2.settled).resolves.toMatchObject({ status: "completed", artifact: "done" });
  });

  it("re-dispatches a crash-mid-flight node (status running) live, enforcing its recorded actorSeq", async () => {
    const journal = new InMemoryJournalStore();
    journal.createRun({
      runId: RUN,
      caps: { maxConcurrency: 16 },
      spentTokens: 0,
      status: "running",
    });
    journal.putActor({ runId: RUN, siteId: "actor#1", ordinal: 1 });
    // ask#1 has completed (seq0), ask#2 crashed during execution (seq1, status running).
    journal.putNode({
      runId: RUN,
      siteId: "ask#1",
      ordinal: 1,
      kind: "ask",
      actorSiteId: "actor#1",
      actorOrdinal: 1,
      actorSeq: 0,
      inputHash: inputHash("A"),
      status: "completed",
      result: "RA",
    });
    journal.putNode({
      runId: RUN,
      siteId: "ask#2",
      ordinal: 1,
      kind: "ask",
      actorSiteId: "actor#1",
      actorOrdinal: 1,
      actorSeq: 1,
      inputHash: inputHash("B"),
      status: "running",
    });

    const { engine, journal: j, driver } = setup({ journal });
    const actor = engine.createActor("actor#1");
    const p1 = engine.ask("ask#1", actor, "A"); // Final hit, short circuit
    const p2 = engine.ask("ask#2", actor, "B"); // running → re-live distribution
    await flush();

    expect(await p1).toBe("RA");
    expect(driver.startAskCount(inst("ask#1"))).toBe(0); // The completion node is not rerun
    expect(driver.startAskCount(inst("ask#2"))).toBe(1); // The running node is re-executed live

    engine.askTurnEnded(inst("ask#2"), "RB");
    expect(await p2).toBe("RB");
    // The running record is updated to completed, and actorSeq retains the record value.
    expect(j.getNode(RUN, "ask#2", 1)?.status).toBe("completed");
    expect(j.getNode(RUN, "ask#2", 1)?.actorSeq).toBe(1);
  });

  it("re-creates the actor session via the driver even when the journal records a sessionId", async () => {
    // Bug root cause (resume redistribution will explode on the production driver): registerActor originally recorded in the journal
    // sessionId is pre-parsed into actor.sessionPromise, allowing ensureSession to skip driver.createActorSession;
    // The sessions map of the production driver is **only** filled in createActorSession. StartAsk presses the map to check the session.
    // → Every redistributed ask fails immediately with DriverError "unknown session". Pure replay (zero dispatch) vs.
    // The fake driver (startAsk does not check the map) cannot detect it, so the number of calls to createActorSession is directly pinned here.
    // The session identity is owned by the driver (the production casting function is purely determined by (runId, actorRef)), the journal value is just a record.
    const journal = new InMemoryJournalStore();
    journal.createRun({
      runId: RUN,
      caps: { maxConcurrency: 16 },
      spentTokens: 0,
      status: "running",
    });
    journal.putActor({ runId: RUN, siteId: "actor#1", ordinal: 1, sessionId: "session:actor#1@1" });
    journal.putNode({
      runId: RUN,
      siteId: "ask#1",
      ordinal: 1,
      kind: "ask",
      actorSiteId: "actor#1",
      actorOrdinal: 1,
      actorSeq: 0,
      inputHash: inputHash("A"),
      status: "running",
    });

    const { engine, journal: j, driver } = setup({ journal });
    const actor = engine.createActor("actor#1");
    const p = engine.ask("ask#1", actor, "A");
    await flush();

    // Key assertion: The session is rebuilt by the driver (exactly once), and the session created by the driver is used for dispatch.
    expect(driver.sessionCreations).toEqual([{ siteId: "actor#1", ordinal: 1 }]);
    expect(driver.startAskCount(inst("ask#1"))).toBe(1);
    expect(driver.startAsks[0]?.session.id).toBe("session:actor#1@1");

    engine.askTurnEnded(inst("ask#1"), "RA");
    await expect(p).resolves.toBe("RA");
    // The putActor of ensureSession re-records the sessionId (which must be the same in production).
    expect(j.getActor(RUN, "actor#1", 1)?.sessionId).toBe("session:actor#1@1");
  });

  it("restores the tokens already spent by the crashed run instead of starting from zero", async () => {
    // Regression: The usage was originally only logged once in createRun(0), and the accumulation of askStats was never written back.
    // Therefore, the resumed engine starts counting from zero, and the run-level usage is not continuous across the life cycle.
    const caps: Caps = { maxConcurrency: 16 };
    const journal = new InMemoryJournalStore();

    {
      const e1 = new WorkflowEngine({
        runId: RUN,
        driver: new FakeDriver(journal),
        caps,
        askSpecs: untypedSpecs("ask#1", "ask#2"),
        validate: () => [],
      });
      const a = e1.createActor("actor#1");
      const p = e1.ask("ask#1", a, "A");
      await flush();
      e1.askStats(inst("ask#1"), { tokens: 300, toolCalls: 1, turns: 1 });
      e1.askTurnEnded(inst("ask#1"), "RA");
      await expect(p).resolves.toBe("RA");
    }

    expect(journal.getRun(RUN)?.spentTokens).toBe(300);

    const driver2 = new FakeDriver(journal);
    const e2 = new WorkflowEngine({
      runId: RUN,
      driver: driver2,
      caps,
      askSpecs: untypedSpecs("ask#1", "ask#2"),
      validate: () => [],
    });
    const b = e2.createActor("actor#2");
    void e2.ask("ask#2", b, "B").catch(() => {});
    await flush();
    e2.askStats(inst("ask#2"), { tokens: 100, toolCalls: 0, turns: 1 });
    // Event payloads and column values ​​are generated in the same synchronization step: accumulation continues after resume, rather than restarting from 0.
    expect(driver2.events.at(-1)).toEqual({ type: "usage-updated", spentTokens: 400 });
    expect(journal.getRun(RUN)?.spentTokens).toBe(400);
  });
});

describe("WorkflowEngine — cancellation", () => {
  it("cancels in-flight asks, settles cancelled, and keeps finished journal entries", async () => {
    const { engine, driver, journal } = setup();
    const actor = engine.createActor("actor#1");

    const pDone = engine.ask("ask#1", actor, "A");
    await flush();
    engine.askTurnEnded(inst("ask#1"), "RA"); // Settlement is completed, enter journal
    await expect(pDone).resolves.toBe("RA");

    const pInFlight = engine.ask("ask#2", actor, "B");
    await flush();
    expect(driver.startAskCount(inst("ask#2"))).toBe(1);

    engine.stop("user");
    expect(driver.cancels).toContainEqual(inst("ask#2"));
    await expect(pInFlight).rejects.toMatchObject({ code: "Cancelled" });
    await expect(engine.settled).resolves.toEqual({ status: "stopped", reason: "user" });
    expect(journal.getRun(RUN)).toMatchObject({ status: "stopped", stopReason: "user" });
    expect(driver.events.at(-1)).toEqual({
      type: "run-settled",
      status: "stopped",
      stopReason: "user",
    });

    // The completed node is retained as completed; when the flying node stops at the running record at the time of admission (not the "completed" result), resume can be rerun accordingly.
    expect(journal.getNode(RUN, "ask#1", 1)?.status).toBe("completed");
    expect(journal.getNode(RUN, "ask#2", 1)?.status).toBe("running");
  });
});

describe("WorkflowEngine — complete() with in-flight asks", () => {
  // Scripts can return while ask is still in flight (loser of Promise.race, ask without await). complete their disposal
  // It must be the same shape as cancel byte by byte, otherwise the scheduler will always hold the node and driver side and continue to burn tokens and events.
  // A node-dispatched in the log will never wait for node-settled. See docs/execution-engine.md.
  it("aborts the in-flight ask like stop() does, then settles completed with the artifact", async () => {
    const { engine, driver, journal } = setup();
    const actor = engine.createActor("actor#1");

    const pDone = engine.ask("ask#1", actor, "A");
    await flush();
    engine.askTurnEnded(inst("ask#1"), "RA");
    await expect(pDone).resolves.toBe("RA");

    const pInFlight = engine.ask("ask#2", actor, "B");
    await flush();
    expect(driver.startAskCount(inst("ask#2"))).toBe(1);

    engine.complete("done");
    expect(driver.cancels).toContainEqual(inst("ask#2"));
    await expect(pInFlight).rejects.toMatchObject({ code: "Cancelled" });
    await expect(engine.settled).resolves.toEqual({ status: "completed", artifact: "done" });
    expect(engine.status()).toBe("completed");

    // Event sequence: first cancelled on the flying node, then run-settled(completed).
    const types = driver.events.map((e) => e.type);
    const settledIdx = types.lastIndexOf("node-settled");
    const runIdx = types.lastIndexOf("run-settled");
    expect(driver.events[settledIdx]).toMatchObject({
      instance: inst("ask#2"),
      outcome: "cancelled",
    });
    expect(driver.events[runIdx]).toMatchObject({ status: "completed" });
    expect(settledIdx).toBeLessThan(runIdx);

    // The journal and cancel paths have the same shape: the completion node is completed, and the flying node stops at running; run has the product completed.
    expect(journal.getNode(RUN, "ask#1", 1)?.status).toBe("completed");
    expect(journal.getNode(RUN, "ask#2", 1)?.status).toBe("running");
    expect(journal.getRun(RUN)?.status).toBe("completed");
    expect(journal.getRun(RUN)?.result).toBe("done");
  });

  it("does nothing extra when no ask is in flight (byte-for-byte the plain complete)", async () => {
    const { engine, driver } = setup();
    const actor = engine.createActor("actor#1");
    const p = engine.ask("ask#1", actor, "A");
    await flush();
    engine.askTurnEnded(inst("ask#1"), "RA");
    await expect(p).resolves.toBe("RA");

    engine.complete("done");
    expect(driver.cancels).toEqual([]);
    expect(driver.eventsOfType("node-settled").map((e) => e.outcome)).toEqual(["ok"]);
    await expect(engine.settled).resolves.toEqual({ status: "completed", artifact: "done" });
  });

  it("persists straggler stats after complete() to the usage row without emitting events", async () => {
    const { engine, driver, journal } = setup();
    const winner = engine.createActor("actor#1");
    const loser = engine.createActor("actor#2");
    const pWin = engine.ask("ask#1", winner, "fast");
    void engine.ask("ask#2", loser, "slow").catch(() => {});
    await flush();
    engine.askTurnEnded(inst("ask#1"), "won");
    await expect(pWin).resolves.toBe("won");
    engine.complete("won");

    const eventCount = driver.events.length;
    // The actual actor usage is not known until turn parsing: the final stats often arrive later than complete.
    // Accounting must be retained (the usage row + node backfill are all journal row updates), and the event stream cannot be appended - run-settled is the last one.
    engine.askStats(inst("ask#2"), { tokens: 7, toolCalls: 0, turns: 1 });
    expect(driver.events.length).toBe(eventCount);
    expect(journal.getRun(RUN)?.spentTokens).toBe(7);
    expect(journal.getNode(RUN, "ask#2", 1)?.stats).toEqual({ tokens: 7, toolCalls: 0, turns: 1 });
  });
});

describe("WorkflowEngine — driver dispose at settlement", () => {
  // Engine contract: driver.dispose is called exactly once for each of the three final paths, later than run-settled; it is not repeated under first-wins.
  async function withInFlightAsk() {
    const { engine, driver } = setup();
    const actor = engine.createActor("actor#1");
    const p = engine.ask("ask#1", actor, "A");
    void p.catch(() => {});
    await flush();
    expect(driver.disposeCalls).toBe(0);
    return { engine, driver };
  }

  function expectDisposedOnceAfterRunSettled(driver: FakeDriver): void {
    expect(driver.disposeCalls).toBe(1);
    const runSettledIdx = driver.events.findIndex((e) => e.type === "run-settled");
    expect(runSettledIdx).toBeGreaterThanOrEqual(0);
    expect(driver.eventsAtDispose).toBe(runSettledIdx + 1);
  }

  it("complete(): once, after run-settled, and not again on a later stop()/fail()", async () => {
    const { engine, driver } = await withInFlightAsk();
    engine.complete("done");
    expectDisposedOnceAfterRunSettled(driver);
    engine.stop("user");
    engine.fail(new WorkflowError("DriverError", "late"));
    expect(driver.disposeCalls).toBe(1);
  });

  it("stop(): once, after run-settled", async () => {
    const { engine, driver } = await withInFlightAsk();
    engine.stop("user");
    expectDisposedOnceAfterRunSettled(driver);
    engine.complete("late");
    expect(driver.disposeCalls).toBe(1);
  });

  it("fail(): once, after run-settled", async () => {
    const { engine, driver } = await withInFlightAsk();
    engine.fail(new WorkflowError("DriverError", "boom"));
    expectDisposedOnceAfterRunSettled(driver);
    expect(driver.disposeCalls).toBe(1);
  });

  it("a driver without dispose is fine (the hook is optional)", async () => {
    const journal = new InMemoryJournalStore();
    const driver = new FakeDriver(journal);
    (driver as { dispose?: () => void }).dispose = undefined;
    const engine = new WorkflowEngine({
      runId: RUN,
      driver,
      caps: { maxConcurrency: 16 },
      askSpecs: untypedSpecs("ask#1"),
      validate: () => [],
    });
    engine.complete("done");
    await expect(engine.settled).resolves.toEqual({ status: "completed", artifact: "done" });
  });
});

describe("WorkflowEngine — usage (no caps)", () => {
  it("never caps the node count: well past the old limit of 100 the run is still running", async () => {
    // docs/dynamic-workflow/authoring.md: The node upper limit has been removed as a whole, and cancellation is the only way to stop.
    const { engine, driver, journal } = setup({ caps: { maxConcurrency: 200 } });
    for (let i = 1; i <= 120; i++) {
      const actor = engine.createActor(`actor#${i}`);
      void engine.ask("ask#1", actor, `job ${i}`).catch(() => {});
    }
    await flush();

    expect(journal.getRun(RUN)?.status).toBe("running");
    expect(driver.events.filter((e) => e.type === "node-dispatched")).toHaveLength(120);
    engine.stop("user");
  });

  it("emits usage-updated with the accumulated spentTokens and never fails the run on usage", async () => {
    const { engine, driver, journal } = setup({ askSpecs: typedSpecs(), validate: requireFields });
    const actor = engine.createActor("actor#1");
    void engine.ask("ask#1", actor, "do it").catch(() => {});
    await flush();

    engine.askStats(inst("ask#1"), { tokens: 30, toolCalls: 0, turns: 1 });
    expect(driver.events.at(-1)).toEqual({ type: "usage-updated", spentTokens: 30 });
    expect(journal.getRun(RUN)?.spentTokens).toBe(30);

    engine.askStats(inst("ask#1"), { tokens: 80, toolCalls: 0, turns: 1 });
    expect(driver.events.at(-1)).toEqual({ type: "usage-updated", spentTokens: 110 });
    expect(journal.getRun(RUN)?.spentTokens).toBe(110);
    expect(journal.getRun(RUN)?.status).toBe("running");
    engine.stop("user");
  });
});

describe("WorkflowEngine — fail() (harness-driven run failure)", () => {
  it("settles failed, cancels in-flight asks, records failure_json, and is first-wins", async () => {
    const { engine, driver, journal } = setup();
    const actor = engine.createActor("actor#1");
    const p = engine.ask("ask#1", actor, "A");
    void p.catch(() => {}); // If the run fails, the ask will be rejected.
    await flush();
    expect(driver.startAskCount(inst("ask#1"))).toBe(1);

    // Harness classifies child process throws/crash/timeouts as run failures.
    const boom = new WorkflowError("DriverError", "child crashed");
    engine.fail(boom);

    expect(driver.cancels).toContainEqual(inst("ask#1")); // Cancel on fly ask driver side
    await expect(p).rejects.toBe(boom); // On the fly ask to run error reject
    await expect(engine.settled).resolves.toEqual({ status: "errored", error: boom });
    expect(engine.status()).toBe("errored");

    const run = journal.getRun(RUN);
    expect(run?.status).toBe("errored");
    expect(run?.failure).toEqual({ code: "DriverError", message: "child crashed" });
    expect(run?.stopReason).toBeUndefined();

    // first-wins: subsequent complete()/fail()/stop() again are all no-op.
    engine.complete("late");
    engine.fail(new WorkflowError("Cancelled", "ignored"));
    engine.stop("interrupted", new WorkflowError("Interrupted", "late"));
    await expect(engine.settled).resolves.toEqual({ status: "errored", error: boom });
  });

  it("createActorSession rejection surfaces the cause text in the DriverError (journal + reject)", async () => {
    // 2026-09-03 Actual machine: The first actor started directly hit FOREIGN KEY when building session_task_link, and run only left
    // "Failed to create actor session" - cause does not enter toJSON, and no one keeps logs, so it is impossible to diagnose. Pinned here message must
    // Text with cause.
    const { engine, journal, driver } = setup({ deferSessions: true });
    const actor = engine.createActor("actor#1");
    const p = engine.ask("ask#1", actor, "A");
    driver.sessionDeferrals[0]!.reject(new Error("FOREIGN KEY constraint failed"));
    // What is nailed is the presence of the cause text (the variable part), not the wording of the entire sentence.
    await expect(p).rejects.toMatchObject({
      code: "DriverError",
      message: expect.stringContaining("FOREIGN KEY constraint failed"),
    });
    expect(journal.getNode(RUN, "ask#1", 1)?.error).toMatchObject({
      code: "DriverError",
      message: expect.stringContaining("FOREIGN KEY constraint failed"),
    });
  });

  it("complete() first wins over a later fail()", async () => {
    const { engine } = setup();
    engine.complete("ok");
    engine.fail(new WorkflowError("DriverError", "too late"));
    await expect(engine.settled).resolves.toEqual({ status: "completed", artifact: "ok" });
  });

  it("createActor throws synchronously once the run has failed (harness can catch → fail())", async () => {
    const { engine } = setup();
    engine.fail(new WorkflowError("DriverError", "boom"));
    // Throwing synchronously (no async leaks), harness' try/catch can directly catch it and convert it to fail().
    expect(() => engine.createActor("actor#1")).toThrow();
  });
});

describe("WorkflowEngine — stats backfill after settle", () => {
  it("backfills stats onto a typed ask journaled at settle when askStats arrives after the submit", async () => {
    // typed-accept path (leading path): submit stops turning and is dropped when settling; the actual actor usage is
    // It is not known until turn is parsed (after submit), so askStats does not arrive until the node has left liveNodes. Engine backfill.
    const { engine, journal } = setup({ askSpecs: typedSpecs(), validate: requireFields });
    const actor = engine.createActor("actor#1", "planner");
    const p = engine.ask("ask#1", actor, "do it");
    await flush();

    engine.askSubmitAttempted(inst("ask#1"), { x: 1 });
    await expect(p).resolves.toEqual({ x: 1 });

    const settled = journal.getNode(RUN, "ask#1", 1);
    expect(settled?.status).toBe("completed");
    expect(settled?.stats).toBeUndefined(); // settle when stats have not yet arrived

    engine.askStats(inst("ask#1"), { tokens: 42, toolCalls: 2, turns: 1 });

    const node = journal.getNode(RUN, "ask#1", 1);
    expect(node?.stats).toEqual({ tokens: 42, toolCalls: 2, turns: 1 });
    // Only stats are added, and the other fields remain unchanged (status/result/actorSeq/inputHash/actor identity).
    expect(node?.status).toBe("completed");
    expect(node?.result).toEqual({ x: 1 });
    expect(node?.actorSeq).toBe(0);
    expect(node?.inputHash).toBe(inputHash("do it"));
    expect(node?.actorSiteId).toBe("actor#1");
    expect(node?.actorOrdinal).toBe(1);
    expect(node?.kind).toBe("ask");
  });

  it("is a no-op when the node was never journaled (defensive, best-effort)", async () => {
    // Report stats from unadmitted instances: there are neither live nodes nor journal records, and backfilling is silently skipped (no errors are thrown, and no records are created).
    const { engine, journal } = setup({ askSpecs: typedSpecs(), validate: requireFields });
    engine.createActor("actor#1");
    engine.askStats(inst("ask#404"), { tokens: 5, toolCalls: 0, turns: 1 });
    expect(journal.getNode(RUN, "ask#404", 1)).toBeUndefined();
  });
});

describe("WorkflowEngine — run metadata", () => {
  it("persists supplied run metadata through createRun", async () => {
    // The first four fields RunRecord have been declared long ago, but createRun is never filled in - so resume's script_hash
    // There is no comparison object for verification. Logging into the library is the only prerequisite for that verification. toolCallId is the cancel & resume attribute
    // The fifth appended: the only persistent source of tool card join and resume notification anchors after restart.
    const { journal } = setup({
      scriptText: 'await agent("a").ask("hi");',
      scriptHash: "hash-a",
      parentSessionId: "sess_parent",
      cwd: "/tmp/project",
      toolCallId: "call-abc",
      name: "nightly triage",
      resumedFrom: "run-predecessor",
    });
    expect(journal.getRun(RUN)).toMatchObject({
      runId: RUN,
      status: "running",
      scriptText: 'await agent("a").ask("hi");',
      scriptHash: "hash-a",
      parentSessionId: "sess_parent",
      cwd: "/tmp/project",
      toolCallId: "call-abc",
      name: "nightly triage",
      resumedFrom: "run-predecessor",
    });
  });

  it("omits the metadata fields entirely when the config carries none", async () => {
    // The default must not be undefined keys: storage implementations differentiate between "field is absent" and "field is null" (see contract testing).
    const { journal } = setup();
    const run = journal.getRun(RUN)!;
    expect("scriptText" in run).toBe(false);
    expect("scriptHash" in run).toBe(false);
    expect("parentSessionId" in run).toBe(false);
    expect("cwd" in run).toBe(false);
    // Unnamed runs must be **absent keys** and not null/undefined values: the reader should read the first line of the script accordingly.
    expect("name" in run).toBe(false);
    expect("toolCallId" in run).toBe(false);
    // Most runs are not revisions: the lineage pointer must also be absent, not null
    // (docs/execution-engine.md).
    expect("resumedFrom" in run).toBe(false);
  });
});

// A named actor is an identity key imported by amend-resume cache, and **any** runs are future revisions
// Potential predecessor - so this uniqueness rule applies to all runs, not just revision runs
// (docs/execution-engine.md "Amend-resume").
describe("WorkflowEngine — actor name uniqueness", () => {
  it("fails the run when a non-empty name repeats (both sites via the name argument)", async () => {
    const { engine, journal } = setup();
    engine.createActor("actor#1", "planner");
    // createActor is a synchronous surface (no promise can be rejected), so it has the same attitude as assertRunning: throw.
    expect(() => engine.createActor("actor#2", "planner")).toThrow(
      expect.objectContaining({ code: "DuplicateActorName" }),
    );
    await expect(engine.settled).resolves.toMatchObject({
      status: "errored",
      error: expect.objectContaining({ code: "DuplicateActorName" }),
    });
    expect(journal.getRun(RUN)?.failure?.code).toBe("DuplicateActorName");
  });

  it("compares the effective name, so persona.name collides with a plain name argument", async () => {
    // Valid name = spec.name after normalizePersona, persona.name overrides the name argument. Must read for plagiarism check
    // That value, otherwise "name is written as b, persona.name is written as a" can bypass the rule and create two a's in the precursor.
    const { engine } = setup();
    engine.createActor("actor#1", "reviewer");
    expect(() => engine.createActor("actor#2", "second", { name: "reviewer" })).toThrow(
      expect.objectContaining({ code: "DuplicateActorName" }),
    );
  });

  it("does not collide when persona.name renames one of two identical name arguments", async () => {
    // The other side of the same rule: the name arguments are the same but persona.name overrides one of them, so the effective names are different.
    const { engine, journal } = setup();
    engine.createActor("actor#1", "worker");
    engine.createActor("actor#2", "worker", { name: "worker-2" });
    expect(journal.getRun(RUN)?.status).toBe("running");
    expect(
      journal
        .listActors(RUN, { withPersona: true })
        .map((a) => a.persona?.name)
        .sort(),
    ).toEqual(["worker", "worker-2"]);
  });

  it("allows any number of anonymous actors (absent or empty names)", async () => {
    // Anonymous legal and no censorship - the price has been adjudicated: no cache eligibility. Empty strings and absences are both anonymous.
    const { engine, journal } = setup();
    engine.createActor("actor#1");
    engine.createActor("actor#2");
    engine.createActor("actor#3", "");
    engine.createActor("actor#4", "", { name: "" });
    expect(journal.getRun(RUN)?.status).toBe("running");
    expect(journal.listActors(RUN, { withPersona: true })).toHaveLength(4);
  });

  it("allows distinct names", async () => {
    const { engine, journal } = setup();
    engine.createActor("actor#1", "planner");
    engine.createActor("actor#2", "reviewer");
    expect(journal.getRun(RUN)?.status).toBe("running");
  });

  it("does not false-positive on a byte-identical resume (fresh engine, names re-registered once)", async () => {
    // replay security: The duplication check table is purely memory-based and is generated with the engine instance. resume Rerun from scratch in a new engine
    // The same string of createActor calls, so each name is registered exactly once. This is also the reason why it cannot be placed in the journal.
    const journal = new InMemoryJournalStore();
    {
      const e1 = setup({ journal }).engine;
      e1.createActor("actor#1", "planner");
      e1.createActor("actor#2", "reviewer");
      e1.stop("user");
    }
    const { engine, journal: same } = setup({ journal });
    expect(() => {
      engine.createActor("actor#1", "planner");
      engine.createActor("actor#2", "reviewer");
    }).not.toThrow();
    expect(same.getRun(RUN)?.status).toBe("running");
  });
});

describe("WorkflowEngine — actor persona and resolved model", () => {
  // persona is **purely transparent data** to the engine: the engine does not interpret it, but it must send it to the driver, event and journal as it is——
  // It is a frozen identity and will be re-created from the same identity when resumed. The model is not in persona (there is no model slot starting from 2026-09-11):
  // The model on which the subagent runs is a host fact, written into resolvedModel by the driver.
  it("carries the persona through to the driver, the actor-created event and the journal", async () => {
    const { engine, driver, journal } = setup();
    const actor = engine.createActor("actor#1", "judge", {
      system: "You judge.",
    });
    const p = engine.ask("ask#1", actor, "judge it");
    await flush();

    expect(driver.sessionPersonas[0]).toEqual({
      name: "judge",
      system: "You judge.",
    });
    const created = driver.events.find((e) => e.type === "actor-created");
    expect(created).toMatchObject({
      persona: { name: "judge", system: "You judge." },
    });
    expect(journal.getActor(RUN, "actor#1", 1)?.persona).toEqual({
      name: "judge",
      system: "You judge.",
    });

    engine.askTurnEnded(inst("ask#1"), "ok");
    await expect(p).resolves.toBe("ok");
  });

  // docs/dynamic-workflow/authoring.md "Choosing a model per subagent": Persona can name a model.
  // The engine only remembers the name and hands it over to the driver as it is - it is the host's responsibility to check the binding table and establish a session.
  it("carries a persona model name verbatim to the driver, the event and the journal", async () => {
    const { engine, driver, journal } = setup();
    const actor = engine.createActor("actor#1", "judge", {
      system: "You judge.",
      model: "GLM-5.3-Flash$high",
    });
    const p = engine.ask("ask#1", actor, "judge it");
    await flush();

    const expected = { name: "judge", system: "You judge.", model: "GLM-5.3-Flash$high" };
    expect(driver.sessionPersonas[0]).toEqual(expected);
    expect(driver.events.find((e) => e.type === "actor-created")).toMatchObject({
      persona: expected,
    });
    expect(journal.getActor(RUN, "actor#1", 1)?.persona).toEqual(expected);
    // Dispatches the duplicate birth fact, including the persona's model name (the subagent that reads the recall table needs to carry it with it).
    expect(driver.events.find((e) => e.type === "node-dispatched")).toMatchObject({
      actorName: "judge",
      actorPersonaModel: "GLM-5.3-Flash$high",
    });

    engine.askTurnEnded(inst("ask#1"), "ok");
    await expect(p).resolves.toBe("ok");
  });

  it("a dispatch of a persona without a model carries no actorPersonaModel", async () => {
    const { engine, driver } = setup();
    const actor = engine.createActor("actor#1", "judge", { system: "You judge." });
    const p = engine.ask("ask#1", actor, "judge it");
    await flush();
    const dispatched = driver.events.find((e) => e.type === "node-dispatched");
    expect(dispatched).toBeDefined();
    expect("actorPersonaModel" in dispatched!).toBe(false);
    engine.askTurnEnded(inst("ask#1"), "ok");
    await expect(p).resolves.toBe("ok");
  });

  it("keeps only the known string fields of an object persona off the wire", async () => {
    // Strange values ​​stuffed into the sandbox via type assertions should not be moved into the journal's session path with the host.
    const { engine, journal } = setup();
    engine.createActor("actor#1", "judge", {
      system: "You judge.",
      model: 42,
      tools: "none",
    } as unknown as PersonaSpec);
    expect(journal.getActor(RUN, "actor#1", 1)?.persona).toEqual({
      name: "judge",
      system: "You judge.",
    });
  });

  it("carries a string persona through unchanged (nothing invented)", async () => {
    const { engine, journal } = setup();
    engine.createActor("actor#1", "planner", "You plan.");
    const persona = journal.getActor(RUN, "actor#1", 1)?.persona;
    expect(persona).toEqual({ name: "planner", system: "You plan." });
  });

  it("does not clobber the driver-written resolvedModel when journaling the session", async () => {
    // resolvedModel is a field owned by **driver: only the host knows which model the subagent runs on, so it is
    // createActorSession is written internally. And putActor is the replacement of the entire record. The engine returns after the session creation
    // You have to write it again (fill in the sessionId) - you must bring it with you that time, otherwise the cost audit and resume pin
    // The basis is lost on the normal path.
    const { engine, journal } = setup({
      resolveModel: (persona) =>
        persona.name === "judge" ? "anthropic/haiku" : "anthropic/sonnet",
    });
    const actor = engine.createActor("actor#1", "judge", { system: "You judge." });
    const p = engine.ask("ask#1", actor, "judge it");
    await flush();

    const record = journal.getActor(RUN, "actor#1", 1);
    expect(record?.resolvedModel).toBe("anthropic/haiku");
    // On the same record, the engine's own fields are still intact.
    expect(record?.sessionId).toBe("session:actor#1@1");
    expect(record?.persona).toEqual({ name: "judge", system: "You judge." });

    engine.askTurnEnded(inst("ask#1"), "ok");
    await expect(p).resolves.toBe("ok");
  });

  it("preserves a journaled resolvedModel across a replayed createActor", async () => {
    // resume path: When creatingActor again with the same (siteId, ordinal), the putActor of the engine must not replace the previous
    // The model parsed by run is erased - this is the basis for "resume to reattach to the same model".
    const journal = new InMemoryJournalStore();
    journal.createRun({
      runId: RUN,
      caps: { maxConcurrency: 16 },
      spentTokens: 0,
      status: "running",
    });
    journal.putActor({
      runId: RUN,
      siteId: "actor#1",
      ordinal: 1,
      sessionId: "session:actor#1@1",
      resolvedModel: "anthropic/haiku",
    });

    const { engine } = setup({ journal });
    engine.createActor("actor#1", "judge", { system: "You judge." });

    expect(journal.getActor(RUN, "actor#1", 1)).toMatchObject({
      sessionId: "session:actor#1@1",
      resolvedModel: "anthropic/haiku",
      persona: { name: "judge", system: "You judge." },
    });
  });
});

describe("WorkflowEngine — resume script identity", () => {
  /** Create an existing run record (simulate the journal left by the previous run). */
  function seedRun(journal: InMemoryJournalStore, scriptHash?: string): void {
    journal.createRun({
      runId: RUN,
      caps: { maxConcurrency: 16 },
      spentTokens: 7,
      status: "stopped",
      stopReason: "user",
      ...(scriptHash === undefined ? {} : { scriptHash }),
    });
  }

  it("refuses to resume when the journaled scriptHash differs from the config's", () => {
    // The V1 resume limit is "byte-for-byte identical script text". Inconsistent hashes mean the caller gets another copy of the script
    // The same runId is reused: reject this resume instead of accepting it and then letting the run fail.
    const journal = new InMemoryJournalStore();
    seedRun(journal, "hash-old");
    const driver = new FakeDriver(journal);

    const construct = () =>
      new WorkflowEngine({
        runId: RUN,
        driver,
        caps: { maxConcurrency: 16 },
        askSpecs: new Map(),
        validate: () => [],
        scriptHash: "hash-new",
      });
    expect(construct).toThrowError(expect.objectContaining({ code: "ScriptHashMismatch" }));

    // The two hashes must be structured to follow the error: the person who checked the resume and was rejected must see which side has changed.
    // Instead of extracting the value from the message (the process judgment does not rely on the error text).
    let thrown: WorkflowError | undefined;
    try {
      construct();
    } catch (error) {
      thrown = error as WorkflowError;
    }
    expect(thrown?.mismatch).toEqual({ expected: "hash-old", got: "hash-new" });
    // The serializable form of the journal also carries it (failure_json is a persistent record read by the app).
    expect(thrown?.toJSON()).toMatchObject({
      code: "ScriptHashMismatch",
      mismatch: { expected: "hash-old", got: "hash-new" },
    });
    expect(WorkflowError.fromJSON(thrown!.toJSON()).mismatch).toEqual({
      expected: "hash-old",
      got: "hash-new",
    });

    // Existing journal records must not be overwritten by this rejection - it can still be resumed with the correct script.
    expect(journal.getRun(RUN)).toMatchObject({
      status: "stopped",
      scriptHash: "hash-old",
      spentTokens: 7,
    });
    // Rejection occurs before any event: no run-started, no run-settled.
    expect(driver.events).toEqual([]);
    expect(journal.listEvents(RUN, { types: "all", reportItems: "all" })).toEqual([]);
  });

  it("resumes when the two hashes match", () => {
    const journal = new InMemoryJournalStore();
    seedRun(journal, "hash-same");
    const driver = new FakeDriver(journal);
    const engine = new WorkflowEngine({
      runId: RUN,
      driver,
      caps: { maxConcurrency: 16 },
      askSpecs: new Map(),
      validate: () => [],
      scriptHash: "hash-same",
    });
    expect(engine.status()).toBe("running");
    expect(journal.getRun(RUN)?.spentTokens).toBe(7); // Budget is still restored from records
  });

  it("resumes when either side has no hash (records predating run metadata)", () => {
    // Only "both sides are present and different" will be rejected: if one side is missing, there will be no comparable object, and at this time, a mismatch cannot be determined out of thin air.
    const withoutRecordHash = new InMemoryJournalStore();
    seedRun(withoutRecordHash);
    expect(
      new WorkflowEngine({
        runId: RUN,
        driver: new FakeDriver(withoutRecordHash),
        caps: { maxConcurrency: 16 },
        askSpecs: new Map(),
        validate: () => [],
        scriptHash: "hash-new",
      }).status(),
    ).toBe("running");

    const withoutConfigHash = new InMemoryJournalStore();
    seedRun(withoutConfigHash, "hash-old");
    expect(
      new WorkflowEngine({
        runId: RUN,
        driver: new FakeDriver(withoutConfigHash),
        caps: { maxConcurrency: 16 },
        askSpecs: new Map(),
        validate: () => [],
      }).status(),
    ).toBe("running");
  });
});

describe("WorkflowEngine — askSpecs completeness", () => {
  it("fails the run loudly instead of degrading an unlisted ask site to untyped", async () => {
    // The site table and schema synthesis are from the same compilation, so a miss can only be a wiring error. old
    // `?? { typed: false }` will silently downgrade typed ask: do not register submit_result,
    // Taking the last round of text as the result and schema checking completely disappears - a type system with "the result is always valid" is worse than nothing.
    const { engine, driver } = setup({ askSpecs: typedSpecs(), validate: requireFields });
    const actor = engine.createActor("actor#1");

    const p = engine.ask("ask#2", actor, "unlisted site"); // There is only ask#1 in askSpecs
    await expect(p).rejects.toMatchObject({ code: "MissingAskSpec" });
    await flush();

    // Key assertion: Never dispatched in untyped form.
    expect(driver.startAsks).toEqual([]);
    await expect(engine.settled).resolves.toMatchObject({
      status: "errored",
      error: { code: "MissingAskSpec" },
    });
  });
});

describe("WorkflowEngine — world reads", () => {
  it("journals a world.run dispatch under kind world-run (effects are not reads)", async () => {
    // docs/dynamic-workflow/authoring.md "Running commands: `world.run`": op "run" and other world-read
    // The mechanism is the same, but the kind of journal is world-run - the audit side does not disguise the effect as reading.
    const { engine, driver, journal } = setup();
    const p = engine.worldRead("world-read#1", "run", ["lean", ["a.lean"], { timeoutMs: 60000 }]);
    expect(driver.worldReads[0]?.op).toBe("run");
    driver.worldReads[0]?.deferred.resolve({ exitCode: 1, stdout: "", stderr: "boom" });
    await expect(p).resolves.toEqual({ exitCode: 1, stdout: "", stderr: "boom" });

    const node = journal.getNode(RUN, "world-read#1", 1);
    expect(node?.kind).toBe("world-run");
    expect(node?.inputHash).toBe(
      inputHash({ op: "run", args: ["lean", ["a.lean"], { timeoutMs: 60000 }] }),
    );
    // The node-queued event stream also carries world-run.
    const queued = driver.events.find(
      (event) => event.type === "node-queued" && event.instance.siteId === "world-read#1",
    );
    expect(queued !== undefined && queued.type === "node-queued" ? queued.kind : undefined).toBe(
      "world-run",
    );
  });

  it("dispatches a live world read, journals it, and resolves", async () => {
    const { engine, driver, journal } = setup();
    const p = engine.worldRead("world-read#1", "glob", ["src/**"]);
    expect(driver.worldReads).toHaveLength(1);
    // The actual parameters are sent to the driver according to their positions as they are (the engine does not look at the op and does not check the arity).
    expect(driver.worldReads[0]?.args).toEqual(["src/**"]);
    driver.worldReads[0]?.deferred.resolve(["a.ts", "b.ts"]);
    await expect(p).resolves.toEqual(["a.ts", "b.ts"]);

    const node = journal.getNode(RUN, "world-read#1", 1);
    expect(node?.kind).toBe("world-read");
    expect(node?.result).toEqual(["a.ts", "b.ts"]);
    // inputHash overrides {op, args} (previously {op, arg}): load deformation is intentional, journal earlier than this
    // Will fail loudly with an InputHashMismatch on the first world-read hit (see comments for engine.worldRead ).
    expect(node?.inputHash).toBe(inputHash({ op: "glob", args: ["src/**"] }));
    expect(node?.actorSeq).toBeUndefined();
  });

  it("hashes multi-argument world reads positionally (arg order is part of identity)", async () => {
    const { engine, driver, journal } = setup();
    // Use glob to carry a multi-parameter call: the engine does not interpret args at all, so this assertion targets "position array into hash",
    // Rather than the arity of a certain op (the arity belongs to the driver).
    const p = engine.worldRead("world-read#1", "glob", ["a", "b"]);
    expect(driver.worldReads[0]?.args).toEqual(["a", "b"]);
    driver.worldReads[0]?.deferred.resolve(["hit"]);
    await expect(p).resolves.toEqual(["hit"]);
    expect(journal.getNode(RUN, "world-read#1", 1)?.inputHash).toBe(
      inputHash({ op: "glob", args: ["a", "b"] }),
    );
    // Order sensitive: swapping arguments is another read.
    expect(inputHash({ op: "glob", args: ["a", "b"] })).not.toBe(
      inputHash({ op: "glob", args: ["b", "a"] }),
    );
  });

  it("short-circuits a journaled world read with zero driver calls", async () => {
    const journal = new InMemoryJournalStore();
    journal.createRun({
      runId: RUN,
      caps: { maxConcurrency: 16 },
      spentTokens: 0,
      status: "running",
    });
    journal.putNode({
      runId: RUN,
      siteId: "world-read#1",
      ordinal: 1,
      kind: "world-read",
      inputHash: inputHash({ op: "glob", args: ["src/**"] }),
      status: "completed",
      result: ["x.ts"],
    });
    const { engine, driver } = setup({ journal });
    const p = engine.worldRead("world-read#1", "glob", ["src/**"]);
    expect(driver.worldReads).toHaveLength(0);
    await expect(p).resolves.toEqual(["x.ts"]);
  });

  it("fails the run loudly when a journaled world read's args differ (arity/value change)", async () => {
    const journal = new InMemoryJournalStore();
    journal.createRun({
      runId: RUN,
      caps: { maxConcurrency: 16 },
      spentTokens: 0,
      status: "running",
    });
    journal.putNode({
      runId: RUN,
      siteId: "world-read#1",
      ordinal: 1,
      kind: "world-read",
      inputHash: inputHash({ op: "glob", args: ["src/**"] }),
      status: "completed",
      result: ["x.ts"],
    });
    const { engine } = setup({ journal });
    // Same as op, different arguments: the purity contract is broken and the entire run fails loudly instead of returning the old result.
    await expect(
      engine.worldRead("world-read#1", "glob", ["src/**", "extra"]),
    ).rejects.toMatchObject({
      code: "InputHashMismatch",
    });
    expect(journal.getRun(RUN)?.status).toBe("errored");
  });

  it("journals a multi-arg op's inputHash over {op, args} and short-circuits its replay", async () => {
    // A complete round trip of a multi-argument op: `files.grep(pattern, glob?)` where args is a positional array and the keys are
    // `{op, args}`. The second paragraph proves that replay hits zero driver calls - this is how journal-based world reading makes
    // resume is immune to disk changes between run and resume.
    const hits = [{ path: "src/a.ts", line: 12, text: "// TODO" }];
    const journal = new InMemoryJournalStore();
    journal.createRun({
      runId: RUN,
      caps: { maxConcurrency: 16 },
      spentTokens: 0,
      status: "running",
    });
    const live = setup({ journal });
    const p = live.engine.worldRead("world-read#1", "grep", ["TODO", "*.ts"]);
    expect(live.driver.worldReads[0]?.op).toBe("grep");
    expect(live.driver.worldReads[0]?.args).toEqual(["TODO", "*.ts"]);
    live.driver.worldReads[0]?.deferred.resolve(hits);
    await expect(p).resolves.toEqual(hits);
    expect(journal.getNode(RUN, "world-read#1", 1)?.inputHash).toBe(
      inputHash({ op: "grep", args: ["TODO", "*.ts"] }),
    );

    // Replay over the same journal: hit, no dispatch.
    const replay = setup({ journal });
    const replayed = replay.engine.worldRead("world-read#1", "grep", ["TODO", "*.ts"]);
    expect(replay.driver.worldReads).toHaveLength(0);
    await expect(replayed).resolves.toEqual(hits);
  });

  it("distinguishes an omitted trailing optional from a present one (shorter args array)", async () => {
    // `grep("TODO")` and `grep("TODO", "*.ts")` must be two different journal keys. lowering in
    // By default, shorter arrays are packed (not undefined holes), while canonicalJson lets the length go into the hash, so
    // This property is automatic - pinned because once dropped, a "grep with glob" will hit once
    // There is a record of "grep without adding glob", and the fault point is resume, which is far away from the cause.
    expect(inputHash({ op: "grep", args: ["TODO"] })).not.toBe(
      inputHash({ op: "grep", args: ["TODO", "*.ts"] }),
    );
    const journal = new InMemoryJournalStore();
    journal.createRun({
      runId: RUN,
      caps: { maxConcurrency: 16 },
      spentTokens: 0,
      status: "running",
    });
    journal.putNode({
      runId: RUN,
      siteId: "world-read#1",
      ordinal: 1,
      kind: "world-read",
      inputHash: inputHash({ op: "grep", args: ["TODO"] }),
      status: "completed",
      result: [],
    });
    const { engine } = setup({ journal });
    await expect(engine.worldRead("world-read#1", "grep", ["TODO", "*.ts"])).rejects.toMatchObject({
      code: "InputHashMismatch",
    });
  });

  it("settles the node failed on a driver WorldReadCapExceeded, keeping the run alive", async () => {
    // The upper bound overflow is **node level**: the script can catch it and narrow the pattern, so the run must still be alive,
    // And this code must not be folded into DriverError - the two are not operable (see the WorkflowErrorCode comment).
    const { engine, driver, journal } = setup();
    const p = engine.worldRead("world-read#1", "grep", [".", undefined]);
    driver.worldReads[0]?.deferred.reject(
      new WorkflowError(
        "WorldReadCapExceeded",
        "grep returned more than 2000 hits; narrow the pattern or add a glob",
      ),
    );
    await expect(p).rejects.toMatchObject({ code: "WorldReadCapExceeded" });
    const node = journal.getNode(RUN, "world-read#1", 1);
    expect(node?.status).toBe("failed");
    expect(node?.error?.code).toBe("WorldReadCapExceeded");
    // run is not stalled by this rejection; the script can continue (this is the meaning of node level).
    expect(journal.getRun(RUN)?.status).toBe("running");
  });

  it("replays a journaled cap failure as the same structured rejection", async () => {
    // The failed node is also dropped into the journal (replay reliability requirement: the script may have observed this rejection and branched accordingly).
    const journal = new InMemoryJournalStore();
    journal.createRun({
      runId: RUN,
      caps: { maxConcurrency: 16 },
      spentTokens: 0,
      status: "running",
    });
    journal.putNode({
      runId: RUN,
      siteId: "world-read#1",
      ordinal: 1,
      kind: "world-read",
      inputHash: inputHash({ op: "git-diff", args: [] }),
      status: "failed",
      error: { code: "WorldReadCapExceeded", message: "git.diff exceeds 512KB" },
    });
    const { engine, driver } = setup({ journal });
    await expect(engine.worldRead("world-read#1", "git-diff", [])).rejects.toMatchObject({
      code: "WorldReadCapExceeded",
    });
    expect(driver.worldReads).toHaveLength(0);
  });
});

describe("WorkflowEngine — lenient submit decode (real-model stringifies tool args)", () => {
  // Use the real subset validator: these scenarios require real type determination (object/number/anyOf), fake’s required-only
  // The validator cannot express it. The real model (real GLM-5.3) often passes the result of submit_result as a JSON string instead of an object.
  // Engines need to be schema-aware and parse loosely - see scheduler.normalizeSubmit.
  const realValidate: ValidateFn = (schema, value) => validate(schema as JsonSchema, value);

  const objectSchema: JsonSchema = {
    type: "object",
    required: ["title", "bullet_points"],
    properties: {
      title: { type: "string" },
      bullet_points: { type: "array", items: { type: "string" } },
    },
  };
  const specs = (schema: JsonSchema) =>
    new Map<string, AskSpec>([["ask#1", { typed: true, schema }]]);

  it("parses a stringified JSON object submit and journals the parsed OBJECT, not the string", async () => {
    const { engine, driver, journal } = setup({
      askSpecs: specs(objectSchema),
      validate: realValidate,
    });
    const actor = engine.createActor("actor#1");
    const p = engine.ask("ask#1", actor, "do it");
    await flush();

    engine.askSubmitAttempted(inst("ask#1"), '{"title":"x","bullet_points":["a"]}');

    expect(driver.submitResponses.at(-1)?.verdict.kind).toBe("accept");
    await expect(p).resolves.toEqual({ title: "x", bullet_points: ["a"] });

    const node = journal.getNode(RUN, "ask#1", 1);
    expect(node?.status).toBe("completed");
    // What is dropped is the parsed object, not the original string.
    expect(node?.result).toEqual({ title: "x", bullet_points: ["a"] });
    expect(typeof node?.result).toBe("object");
  });

  it("repairs when a stringified submit parses to JSON of the wrong shape (not accepted)", async () => {
    const { engine, driver, journal } = setup({
      askSpecs: specs(objectSchema),
      validate: realValidate,
    });
    const actor = engine.createActor("actor#1");
    const p = engine.ask("ask#1", actor, "do it");
    void p.catch(() => {}); // Eventually it will be rejected due to exhaustion of repair.
    await flush();

    engine.askSubmitAttempted(inst("ask#1"), '{"unexpected":1}'); // Parsed object but missing required fields

    const last = driver.submitResponses.at(-1)?.verdict;
    expect(last?.kind).toBe("reject");
    expect(last?.kind === "reject" && last.violations.length).toBeGreaterThan(0);
    // Not yet settled: still a running record at the time of admission.
    expect(journal.getNode(RUN, "ask#1", 1)?.status).toBe("running");
  });

  it("reports POST-parse violations when a stringified object misses a required field", async () => {
    // Bug: JSON.parse succeeded but the parsed value was still not out of date, repair reported a pre-parsing violation (`$: expected object, got string`),
    // The model cannot be repaired (requoted/double-encoded/degenerated into "{}"), and ValidationFailed failed after 3 times (dwfrun-60c20069).
    const { engine, driver } = setup({ askSpecs: specs(objectSchema), validate: realValidate });
    const actor = engine.createActor("actor#1");
    const p = engine.ask("ask#1", actor, "do it");
    void p.catch(() => {});
    await flush();

    engine.askSubmitAttempted(inst("ask#1"), '{"title":"x"}'); // Parsed object but missing bullet_points

    const last = driver.submitResponses.at(-1)?.verdict;
    expect(last?.kind).toBe("reject");
    // The violation must point to the path to the parsed object, not the root-level "expected object, got string".
    expect(last?.kind === "reject" && last.violations).toContainEqual({
      path: "$.bullet_points",
      expected: "present",
      got: "missing",
    });
    expect(
      last?.kind === "reject" &&
        last.violations.some((v) => v.path === "$" && v.expected === "object"),
    ).toBe(false);
  });

  it("reports POST-parse violations on the nested path when a stringified array field has wrong item shape", async () => {
    // Mirror real disk Critique/gaps failed (dwfrun-bc01726f): schema requires string[], model submits nested array,
    // And the whole is serialized into a string. The violation must fall on the nested path $.bullet_points[0], not the root-level string.
    const { engine, driver } = setup({ askSpecs: specs(objectSchema), validate: realValidate });
    const actor = engine.createActor("actor#1");
    const p = engine.ask("ask#1", actor, "do it");
    void p.catch(() => {});
    await flush();

    engine.askSubmitAttempted(inst("ask#1"), '{"title":"x","bullet_points":[["a"]]}');

    const last = driver.submitResponses.at(-1)?.verdict;
    expect(last?.kind).toBe("reject");
    expect(last?.kind === "reject" && last.violations).toContainEqual({
      path: "$.bullet_points[0]",
      expected: "string",
      got: "array(1)",
    });
    expect(
      last?.kind === "reject" &&
        last.violations.some((v) => v.path === "$" && v.expected === "object"),
    ).toBe(false);
  });

  it("repairs on a non-JSON string submit (JSON.parse throws → original violations)", async () => {
    const { engine, driver, journal } = setup({
      askSpecs: specs(objectSchema),
      validate: realValidate,
    });
    const actor = engine.createActor("actor#1");
    const p = engine.ask("ask#1", actor, "do it");
    void p.catch(() => {});
    await flush();

    engine.askSubmitAttempted(inst("ask#1"), "hello"); // JSON.parse throws

    const last = driver.submitResponses.at(-1)?.verdict;
    expect(last?.kind).toBe("reject");
    // What is reported is a raw-value violation (object expects a string but gets a string).
    expect(last?.kind === "reject" && last.violations.some((v) => v.expected === "object")).toBe(
      true,
    );
    expect(journal.getNode(RUN, "ask#1", 1)?.status).toBe("running");
  });

  it("preserves a legitimately-string result: raw string that validates is NOT parsed", async () => {
    // anyOf string|null accepts bare strings → passed directly → without parsing. "42" must remain "42" and never become the number 42.
    const stringSchema: JsonSchema = { anyOf: [{ type: "string" }, { type: "null" }] };
    const { engine, driver, journal } = setup({
      askSpecs: specs(stringSchema),
      validate: realValidate,
    });
    const actor = engine.createActor("actor#1");
    const p = engine.ask("ask#1", actor, "do it");
    await flush();

    engine.askSubmitAttempted(inst("ask#1"), "42");

    expect(driver.submitResponses.at(-1)?.verdict.kind).toBe("accept");
    await expect(p).resolves.toBe("42");
    const node = journal.getNode(RUN, "ask#1", 1);
    expect(node?.result).toBe("42");
    expect(typeof node?.result).toBe("string");
  });

  it("parses a number-string when the schema expects a number", async () => {
    const numberSchema: JsonSchema = { type: "number" };
    const { engine, driver, journal } = setup({
      askSpecs: specs(numberSchema),
      validate: realValidate,
    });
    const actor = engine.createActor("actor#1");
    const p = engine.ask("ask#1", actor, "do it");
    await flush();

    engine.askSubmitAttempted(inst("ask#1"), "42");

    expect(driver.submitResponses.at(-1)?.verdict.kind).toBe("accept");
    await expect(p).resolves.toBe(42);
    const node = journal.getNode(RUN, "ask#1", 1);
    expect(node?.result).toBe(42);
    expect(typeof node?.result).toBe("number");
  });
});

// report ("Progressive results" of execution-engine.md): fire and forget, no driver round-trip, but **dropped in the journal**.
// This group nails three things: write-once node shapes, replay deduplication, and two upper bounds.
describe("WorkflowEngine — report", () => {
  it("journals one already-settled node and emits one event", () => {
    const { engine, journal, driver } = setup();
    engine.report("report#1", { finding: "dup impl", paths: ["a.ts", "b.ts"] });

    const node = journal.getNode(RUN, "report#1", 1);
    // Write once, settled, no actor field, result is item - the only exception to the "write twice" rule.
    expect(node).toMatchObject({
      kind: "report",
      status: "completed",
      result: { finding: "dup impl", paths: ["a.ts", "b.ts"] },
    });
    expect(node?.inputHash).toBe(inputHash({ finding: "dup impl", paths: ["a.ts", "b.ts"] }));
    expect(node !== undefined && "actorSeq" in node).toBe(false);
    expect(driver.eventsOfType("report")).toEqual([
      {
        type: "report",
        instance: inst("report#1"),
        item: { finding: "dup impl", paths: ["a.ts", "b.ts"] },
      },
    ]);
  });

  it("assigns per-site ordinals so one site reported twice is two nodes", () => {
    const { engine, journal, driver } = setup();
    engine.report("report#1", "first");
    engine.report("report#1", "second");
    engine.report("report#2", "other-site");

    expect(journal.getNode(RUN, "report#1", 1)?.result).toBe("first");
    expect(journal.getNode(RUN, "report#1", 2)?.result).toBe("second");
    expect(journal.getNode(RUN, "report#2", 1)?.result).toBe("other-site");
    expect(driver.eventsOfType("report")).toHaveLength(3);
  });

  it("ignores reports after the run settles (like log)", () => {
    const { engine, journal, driver } = setup();
    engine.complete("done");
    engine.report("report#1", "too late");

    expect(journal.getNode(RUN, "report#1", 1)).toBeUndefined();
    expect(driver.eventsOfType("report")).toEqual([]);
  });

  it("skips a journaled report on replay: no event, no re-append", () => {
    // The script is rerun, so each report call is executed again. Journaled (siteId, ordinal) is silently skipped——
    // Otherwise, the Results panel will display the same finding twice after resume, and that is the reason why the report needs a journal.
    const journal = new InMemoryJournalStore();
    const first = setup({ journal });
    first.engine.report("report#1", { n: 1 });
    first.engine.report("report#1", { n: 2 });
    first.engine.complete("ok");

    const before = journal.listEvents(RUN, { types: "all", reportItems: "all" }).length;
    const resumed = setup({ journal });
    resumed.engine.report("report#1", { n: 1 });
    resumed.engine.report("report#1", { n: 2 });

    expect(resumed.driver.eventsOfType("report")).toEqual([]);
    expect(journal.getRun(RUN)?.status).toBe("running");
    expect(
      journal.listNodes(RUN, { kinds: "all", withResult: true }).filter((n) => n.kind === "report"),
    ).toHaveLength(2);
    // There is only one more run-started event in resume, and no additional event in report is appended.
    expect(journal.listEvents(RUN, { types: "all", reportItems: "all" }).length).toBe(before + 1);
  });

  it("fails the run with InputHashMismatch when a replayed item differs", () => {
    // This alignment is defensive (a report is derived from the pinned value of journal), but the offset here means that the entire
    // replay is unreliable - readers of the Results panel should never unknowingly see that.
    const journal = new InMemoryJournalStore();
    setup({ journal }).engine.report("report#1", { n: 1 });

    const resumed = setup({ journal });
    resumed.engine.report("report#1", { n: 999 });

    return expect(resumed.engine.settled).resolves.toMatchObject({
      status: "errored",
      error: { code: "InputHashMismatch" },
    });
  });

  it("hashes canonically, so key order in the item is not a mismatch", () => {
    // inputHash uses canonicalJson (keys are sorted by code point), so the literal key order in the script will not change.
    // Considered a purity breach. This is the tightness that "defensive rather than load-bearing" should have.
    const journal = new InMemoryJournalStore();
    setup({ journal }).engine.report("report#1", { a: 1, b: 2 });

    const resumed = setup({ journal });
    resumed.engine.report("report#1", { b: 2, a: 1 });

    expect(resumed.driver.eventsOfType("report")).toEqual([]);
    expect(journal.getRun(RUN)?.status).toBe("running");
  });

  it("fails the run with ReportCapExceeded on the item past the cap (65,537th)", () => {
    const { engine, journal } = setup();
    expect(REPORT_CAPS.maxItemsPerRun).toBe(65_536);
    for (let i = 0; i < REPORT_CAPS.maxItemsPerRun; i += 1) engine.report("report#1", i);
    expect(journal.getRun(RUN)?.status).toBe("running");

    engine.report("report#1", "one too many");

    expect(journal.countNodes(RUN, "report")).toBe(REPORT_CAPS.maxItemsPerRun);
    return expect(engine.settled).resolves.toMatchObject({
      status: "errored",
      error: { code: "ReportCapExceeded" },
    });
  });

  it("fails the run with ReportCapExceeded on an oversized item, journaling nothing", () => {
    const { engine, journal } = setup();
    engine.report("report#1", "x".repeat(REPORT_CAPS.maxItemSerializedBytes));

    // The upper limit precedes the entry into the journal: not a single byte of the overflowed item should be entered into the journal.
    expect(journal.getNode(RUN, "report#1", 1)).toBeUndefined();
    return expect(engine.settled).resolves.toMatchObject({
      status: "errored",
      error: { code: "ReportCapExceeded" },
    });
  });

  it("accepts an item of exactly the per-item limit", () => {
    const { engine, journal } = setup();
    expect(REPORT_CAPS.maxItemSerializedBytes).toBe(1024 * 1024);
    // The two quotes in JSON are also counted in bytes: the text is two bytes less, which exactly equals the upper limit after serialization.
    engine.report("report#1", "x".repeat(REPORT_CAPS.maxItemSerializedBytes - 2));

    expect(journal.getNode(RUN, "report#1", 1)?.status).toBe("completed");
    expect(journal.getRun(RUN)?.status).toBe("running");
  });

  it("fails the run with ReportCapExceeded when its reports would pass the per-run byte limit, counted across resume", () => {
    // A run that actually accumulates 1 GiB cannot be built in a single test, so let the journal report a value close to the upper limit during resume.
    // Sum of Bytes: This nails two things at the same time - the count is restored from sumResultBytes, and the upper limit is accumulated by run, before being dropped.
    const nearlyFull = REPORT_CAPS.maxBytesPerRun - 50;
    class NearlyFullJournal extends InMemoryJournalStore {
      override sumResultBytes(runId: string, kind: NodeKind): number {
        return super.sumResultBytes(runId, kind) + nearlyFull;
      }
    }
    const journal = new NearlyFullJournal();
    const first = setup({ journal });
    first.engine.report("report#1", "a"); // 3 bytes, not read in the first life sumResultBytes
    first.engine.stop("user");

    const resumed = setup({ journal });
    resumed.engine.report("report#1", "a"); // hit, skip
    // 3 + nearlyFull + 42 = upper limit - 5: OK.
    resumed.engine.report("report#1", "x".repeat(40));
    expect(journal.getRun(RUN)?.status).toBe("running");
    // Another 10 bytes will be exceeded: the entire run fails and this one is not included in the library.
    resumed.engine.report("report#1", "y".repeat(8));

    expect(journal.countNodes(RUN, "report")).toBe(2);
    return expect(resumed.engine.settled).resolves.toMatchObject({
      status: "errored",
      error: { code: "ReportCapExceeded", message: expect.stringContaining("limit per run") },
    });
  });

  it("measures the cap in UTF-8 bytes, not characters", () => {
    // The number of characters in a Chinese finding is only one-third of the number of bytes; counting characters makes the upper limit useless.
    const { engine, journal } = setup();
    // 3 bytes per character, plus two quotes for JSON: just out of bounds.
    const chars = Math.ceil(REPORT_CAPS.maxItemSerializedBytes / 3);
    engine.report("report#1", "r".repeat(chars));

    expect(journal.getNode(RUN, "report#1", 1)).toBeUndefined();
    return expect(engine.settled).resolves.toMatchObject({
      status: "errored",
      error: { code: "ReportCapExceeded" },
    });
  });

  it("restores the report count across resume so the cap is run-level", () => {
    // The cap is run-level, so the count must be continuous across resumes - otherwise a run that resumes repeatedly can report infinitely.
    const journal = new InMemoryJournalStore();
    const first = setup({ journal });
    for (let i = 0; i < REPORT_CAPS.maxItemsPerRun; i += 1) first.engine.report("report#1", i);
    first.engine.stop("user");

    // resume: The script reruns, the first 65,536 are all hit and skipped, the next one is **new** - the cap must still block it.
    const resumed = setup({ journal });
    for (let i = 0; i < REPORT_CAPS.maxItemsPerRun; i += 1) resumed.engine.report("report#1", i);
    expect(resumed.driver.eventsOfType("report")).toEqual([]);
    resumed.engine.report("report#1", "one past the cap");

    return expect(resumed.engine.settled).resolves.toMatchObject({
      status: "errored",
      error: { code: "ReportCapExceeded" },
    });
  });

  it("fails the run loudly when the item is not a JSON value", () => {
    // Runtime guardrails (compile-time serializable diagnostics are suspenders). canonicalJson is fully functional - it converts
    // undefined is silently folded into "null", which will quietly drop a incomplete item into the journal. So the probe uses
    // JSON.stringify: returns undefined / throwing an error can be caught as a loud failure.
    const { engine, journal } = setup();
    engine.report("report#1", undefined);

    expect(journal.getNode(RUN, "report#1", 1)).toBeUndefined();
    return expect(engine.settled).resolves.toMatchObject({ status: "errored" });
  });

  it("fails the run loudly on a cyclic item instead of blowing the stack", () => {
    // canonicalJson will recurse infinitely and explode the stack when it encounters a loop - that is a crash rather than a readable failure, so the probe
    // Must run first. This use case is a proof of that sequence.
    const { engine, journal } = setup();
    const cyclic: Record<string, unknown> = { name: "loop" };
    cyclic.self = cyclic;
    expect(() => engine.report("report#1", cyclic)).not.toThrow();

    expect(journal.getNode(RUN, "report#1", 1)).toBeUndefined();
    return expect(engine.settled).resolves.toMatchObject({
      status: "errored",
      error: { code: "DriverError" },
    });
  });
});

// enterPhase (docs/dynamic-workflow/presentation.md): Control flow passes through a
// `phase("…")` tag. Same attitude as log - synchronous, no driver round-trip, no-op after settlement - but counted by name.
describe("WorkflowEngine — enterPhase", () => {
  it("emits phase-entered with a per-name ordinal and writes no journal row", () => {
    const { engine, journal, driver } = setup();
    engine.enterPhase("plan");
    engine.enterPhase("verify");
    engine.enterPhase("plan");
    expect(driver.eventsOfType("phase-entered")).toEqual([
      { type: "phase-entered", name: "plan", ordinal: 1 },
      { type: "phase-entered", name: "verify", ordinal: 1 },
      // A reentry with the same name is the second round: the parser also reads the second token with the same name as a back edge.
      { type: "phase-entered", name: "plan", ordinal: 2 },
    ]);
    // The tag is not a site: there is no dwf_node row, and no site sequence numbers are consumed.
    expect(journal.listNodes(RUN, { kinds: "all", withResult: true })).toEqual([]);
  });

  it("trims the name, drops an empty one, and does not share ordinals with sites", () => {
    const { engine, driver } = setup();
    engine.enterPhase("  plan  ");
    engine.enterPhase("   ");
    engine.report("report#1", "x");
    engine.enterPhase("report#1");
    expect(driver.eventsOfType("phase-entered")).toEqual([
      { type: "phase-entered", name: "plan", ordinal: 1 },
      // A stage name that happens to look like site id: its count starts from 1, and the node number of report#1 is not affected.
      { type: "phase-entered", name: "report#1", ordinal: 1 },
    ]);
  });

  it("is a no-op after the run settled", () => {
    const { engine, driver } = setup();
    engine.complete("done");
    engine.enterPhase("late");
    expect(driver.eventsOfType("phase-entered")).toEqual([]);
  });
});

/**
 * A thin layer of packaging: leave a reference to the **original object** received by `appendEvent` (the memory journal itself will clone,
 * The one saved is no longer the one transmitted by the engine). Used to nail "journal and emit get the same object"——
 * bootstrap's createJournalSequenceCapture checks the sequence number based on reference equality.
 */
class CapturingJournal extends InMemoryJournalStore {
  readonly appended: RunEvent[] = [];

  override appendEvent(runId: string, event: RunEvent): StoredEvent {
    this.appended.push(event);
    return super.appendEvent(runId, event);
  }
}

// Birth stage coordinates (docs/dynamic-workflow/presentation.md): Example cast in **
// The ordinal moment** records the phase at that time, and the birth event has `phaseName`. The casting point and the event emission point can be separated
// (hold rule), so the poke can only be taken from the moment of casting.
describe("WorkflowEngine — birth phase coordinates (phaseName)", () => {
  it("stamps the actor and the nodes minted after a phase marker", async () => {
    const { engine, driver } = setup();
    engine.enterPhase("Planning");
    const actor = engine.createActor("actor#1", "planner");
    void engine.ask("ask#1", actor, "do it");
    void engine.worldRead("world-read#1", "glob", ["src/**"]);
    await flush();

    expect(driver.eventsOfType("actor-created")[0]).toMatchObject({ phaseName: "Planning" });
    // ask and world-read take two different access paths (scheduler/engine itself), and both poke from the same casting point.
    expect(
      driver.eventsOfType("node-queued").map((e) => [refToString(e.instance), e.phaseName]),
    ).toEqual([
      ["ask#1@1", "Planning"],
      ["world-read#1@1", "Planning"],
    ]);
  });

  it("leaves instances born before any marker unstamped", async () => {
    const { engine, driver } = setup();
    const actor = engine.createActor("actor#1");
    void engine.ask("ask#1", actor, "do it");
    engine.enterPhase("Planning");
    await flush();

    // "Unstamped" means that the key is completely absent, not undefined: the reader (schema/reducer) distinguishes between the two.
    expect(driver.eventsOfType("actor-created")[0]).not.toHaveProperty("phaseName");
    expect(driver.eventsOfType("node-queued")[0]).not.toHaveProperty("phaseName");
  });

  it("carries the birth phase even when the queue event lands after a later marker", async () => {
    const journal = new InMemoryJournalStore();
    journal.createRun({
      runId: RUN,
      caps: { maxConcurrency: 16 },
      spentTokens: 0,
      status: "running",
    });
    journal.putActor({ runId: RUN, siteId: "actor#1", ordinal: 1 });
    // In the previous life, only seq0 = ask#2@1 was recorded. The first ask#1 in this rerun is fresh and is held by the hold rule.
    // It is not enqueued until seq0 is released - by then the control flow has already reached B.
    journal.putNode({
      runId: RUN,
      siteId: "ask#2",
      ordinal: 1,
      kind: "ask",
      actorSiteId: "actor#1",
      actorOrdinal: 1,
      actorSeq: 0,
      inputHash: inputHash("B"),
      status: "completed",
      result: "r2",
    });

    const { engine, driver } = setup({ journal });
    const actor = engine.createActor("actor#1");
    engine.enterPhase("A");
    const pA = engine.ask("ask#1", actor, "A"); // ordinal was cast in A, but did not join the team
    expect(driver.eventsOfType("node-queued")).toEqual([]);
    engine.enterPhase("B");
    const pB = engine.ask("ask#2", actor, "B"); // Hit seq0 → release it, then ask#1
    await flush();

    const queued = driver.eventsOfType("node-queued");
    expect(queued).toHaveLength(1);
    expect(refToString(queued[0]!.instance)).toBe("ask#1@1");
    // The event is emitted after the token of B, and the poke is still A at birth: the poke is taken from the casting point, not the point of emission.
    expect(driver.events.indexOf(queued[0]!)).toBeGreaterThan(
      driver.events.findIndex((e) => e.type === "phase-entered" && e.name === "B"),
    );
    expect(queued[0]!.phaseName).toBe("A");
    // The hit node born in B in the same rerun, the poke is B.
    expect(driver.eventsOfType("node-settled")[0]).toMatchObject({
      cached: true,
      phaseName: "B",
    });

    engine.askTurnEnded(inst("ask#1"), "RA");
    await expect(Promise.all([pA, pB])).resolves.toEqual(["RA", "r2"]);
  });

  it("stamps a replay-cached node-settled with the phase current at that point of the re-run", async () => {
    const journal = new InMemoryJournalStore();
    journal.createRun({
      runId: RUN,
      caps: { maxConcurrency: 16 },
      spentTokens: 0,
      status: "running",
    });
    journal.putActor({ runId: RUN, siteId: "actor#1", ordinal: 1 });
    journal.putNode({
      runId: RUN,
      siteId: "ask#1",
      ordinal: 1,
      kind: "ask",
      actorSiteId: "actor#1",
      actorOrdinal: 1,
      actorSeq: 0,
      inputHash: inputHash("A"),
      status: "completed",
      result: "r1",
    });

    const { engine, driver } = setup({ journal });
    // Re-run and re-run the mark along the same trajectory, so the hit node gets the same stamp in this life as in the previous life.
    engine.enterPhase("Planning");
    const actor = engine.createActor("actor#1");
    await expect(engine.ask("ask#1", actor, "A")).resolves.toBe("r1");

    expect(driver.startAskCount()).toBe(0);
    expect(driver.eventsOfType("actor-created")[0]).toMatchObject({ phaseName: "Planning" });
    // The hit node is not node-queued, and this cached settle is its birth event.
    expect(driver.eventsOfType("node-queued")).toEqual([]);
    expect(driver.eventsOfType("node-settled")[0]).toMatchObject({
      cached: true,
      phaseName: "Planning",
    });
  });

  it("a replayed ask's cached node-settled repeats its birth facts and names no predecessor session", async () => {
    // Ordinary resume (no import cache): The hit line is run by this run itself, and is exchanged in the session of this run.
    // Therefore, the sourceSessionId is not included; the birth fact is still included - according to the reading, the node is assigned to the subagent name.
    // (docs/execution-engine.md "Events"). The failed line is also short-circuited and reproduces with the same band.
    const journal = new InMemoryJournalStore();
    journal.createRun({
      runId: RUN,
      caps: { maxConcurrency: 16 },
      spentTokens: 0,
      status: "running",
    });
    journal.putActor({ runId: RUN, siteId: "actor#1", ordinal: 1 });
    const row = (siteId: string, seq: number, instructions: string): NodeRecord => ({
      runId: RUN,
      siteId,
      ordinal: 1,
      kind: "ask",
      actorSiteId: "actor#1",
      actorOrdinal: 1,
      actorSeq: seq,
      inputHash: inputHash(instructions),
      status: "completed",
      result: `r-${siteId}`,
    });
    journal.putNode(row("ask#1", 0, "first task"));
    journal.putNode({
      ...row("ask#2", 1, "second task"),
      status: "failed",
      error: new WorkflowError("DriverError", "boom").toJSON(),
    });

    const { engine, driver } = setup({ journal });
    const actor = engine.createActor("actor#1");
    await expect(engine.ask("ask#1", actor, "first task")).resolves.toBe("r-ask#1");
    await expect(engine.ask("ask#2", actor, "second task")).rejects.toMatchObject({
      code: "DriverError",
    });

    expect(driver.startAskCount()).toBe(0);
    const facts = { kind: "ask", actor: { siteId: "actor#1", ordinal: 1 } };
    expect(driver.eventsOfType("node-settled")).toEqual([
      {
        type: "node-settled",
        instance: { siteId: "ask#1", ordinal: 1 },
        outcome: "ok",
        cached: true,
        ...facts,
        actorSeq: 0,
        instructionsHead: "first task",
      },
      {
        type: "node-settled",
        instance: { siteId: "ask#2", ordinal: 1 },
        outcome: "failed",
        cached: true,
        error: expect.objectContaining({ code: "DriverError" }),
        ...facts,
        actorSeq: 1,
        instructionsHead: "second task",
      },
    ]);
  });

  it("stamps an ask's node-dispatched with its own birth phases, not a live node-settled", async () => {
    const { engine, driver } = setup();
    engine.enterPhase("Planning");
    const actor = engine.createActor("actor#1");
    const p = engine.ask("ask#1", actor, "do it");
    await flush();
    engine.askTurnEnded(inst("ask#1"), "RA");
    await expect(p).resolves.toBe("RA");

    // Dispatches a duplicate birth fact with both stage names present (each taken from the instance/actor's casting point).
    expect(driver.eventsOfType("node-dispatched")[0]).toMatchObject({
      phaseName: "Planning",
      actorPhaseName: "Planning",
    });
    // The remaining node-* events are still not carried (the reducer follows the precedent of actorSiteId and carries it forward).
    expect(driver.eventsOfType("node-settled")[0]).not.toHaveProperty("phaseName");
  });

  it("dispatches with the birth phases even after the script walked into later phases", async () => {
    // Dispatch is held by session creation, during which the script passes through two markers: the poke must still be the one at birth, not the current stage.
    const { engine, driver } = setup({ deferSessions: true });
    engine.enterPhase("A");
    const actor = engine.createActor("actor#1", "planner");
    const p = engine.ask("ask#1", actor, "do it");
    await flush();
    expect(driver.eventsOfType("node-dispatched")).toEqual([]);

    engine.enterPhase("B");
    engine.enterPhase("C");
    driver.sessionDeferrals[0]!.resolve({ id: "session:actor#1@1" });
    await flush();

    const dispatched = driver.eventsOfType("node-dispatched");
    expect(dispatched).toHaveLength(1);
    expect(dispatched[0]).toMatchObject({ phaseName: "A", actorPhaseName: "A" });
    // The dispatch does occur later than the mark of C (otherwise the assertion above would just happen to hold).
    expect(driver.events.indexOf(dispatched[0]!)).toBeGreaterThan(
      driver.events.findIndex((e) => e.type === "phase-entered" && e.name === "C"),
    );

    engine.askTurnEnded(inst("ask#1"), "RA");
    await expect(p).resolves.toBe("RA");
  });

  it("leaves the dispatch of an unstamped instance and of a world read bare", async () => {
    const { engine, driver } = setup();
    const actor = engine.createActor("actor#1");
    const p = engine.ask("ask#1", actor, "do it");
    void engine.worldRead("world-read#1", "glob", ["src/**"]);
    // Marked after two instances are born: without them in the birth table, neither dispatch should have a stage name.
    engine.enterPhase("Planning");
    await flush();

    // world-read is dispatched synchronously, and ask has to wait for a round of microtasks to establish a session, so the world is read first.
    const dispatched = driver.eventsOfType("node-dispatched");
    expect(dispatched.map((e) => refToString(e.instance))).toEqual(["world-read#1@1", "ask#1@1"]);
    for (const event of dispatched) {
      expect(event).not.toHaveProperty("phaseName");
      expect(event).not.toHaveProperty("actorPhaseName");
    }

    engine.askTurnEnded(inst("ask#1"), "RA");
    await expect(p).resolves.toBe("RA");
  });

  it("hands the journal and the driver the same stamped object", async () => {
    const journal = new CapturingJournal();
    const { engine, driver } = setup({ journal });
    engine.enterPhase("Planning");
    const actor = engine.createActor("actor#1");
    void engine.ask("ask#1", actor, "do it");
    await flush();

    expect(journal.appended).toHaveLength(driver.events.length);
    journal.appended.forEach((event, i) => {
      expect(event).toBe(driver.events[i]);
    });
    // The one being stamped must be the same object: the stamped one creates a new object, and the two paths must share it.
    // Three: actor-created, node-queued, and node-dispatched which duplicates birth facts.
    expect(journal.appended.filter((e) => "phaseName" in e && e.phaseName === "Planning")).toHaveLength(
      3,
    );
  });
});

/**
 * Dispatching repeated birth facts (`node-dispatched` line of docs/execution-engine.md "Events"): bounded reading button
 * "Run" instead of "queuing" to collect instances into the table. Therefore, this event must be self-sufficient - the birth fact of the instance + its sub-agent.
 */
describe("WorkflowEngine — node-dispatched duplicate birth facts", () => {
  it("repeats exactly what the instance's node-queued and its actor-created carried", async () => {
    const { engine, driver } = setup();
    engine.enterPhase("Planning");
    const actor = engine.createActor("actor#1", "planner");
    const p = engine.ask("ask#1", actor, "  write a research outline  ");
    await flush();

    const created = driver.eventsOfType("actor-created")[0]!;
    const queued = driver.eventsOfType("node-queued")[0]!;
    const dispatched = driver.eventsOfType("node-dispatched")[0]!;
    expect(dispatched).toEqual({
      type: "node-dispatched",
      instance: queued.instance,
      kind: queued.kind,
      actor: queued.actor,
      actorName: created.name,
      actorPhaseName: created.phaseName,
      phaseName: queued.phaseName,
      instructionsHead: queued.instructionsHead,
    });
    // The same word-for-word, not just the same shape: the beginning of the instruction is the portion counted at the admission time (blanks at both ends are removed, and there are no ellipses).
    expect(dispatched.instructionsHead).toBe("write a research outline");
    expect(dispatched.actorName).toBe("planner");

    engine.askTurnEnded(inst("ask#1"), "RA");
    await expect(p).resolves.toBe("RA");
  });

  it("omits the name of an anonymous subagent and keeps a world read's dispatch bare", async () => {
    const { engine, driver } = setup();
    const actor = engine.createActor("actor#1");
    const p = engine.ask("ask#1", actor, "do it");
    void engine.worldRead("world-read#1", "glob", ["src/**"]);
    await flush();

    // Anonymous actor: The name of `actor-created` is empty (the entire key is not there after serialization), and distribution is also not allowed to create one out of thin air.
    expect(driver.eventsOfType("actor-created")[0]!.name).toBeUndefined();
    const [world, ask] = driver.eventsOfType("node-dispatched");
    expect(ask).toEqual({
      type: "node-dispatched",
      instance: inst("ask#1"),
      kind: "ask",
      actor: { siteId: "actor#1", ordinal: 1 },
      instructionsHead: "do it",
    });
    // world-read is dispatched without any birth facts: it follows its own node-queued, and has no subagents.
    expect(world).toEqual({ type: "node-dispatched", instance: inst("world-read#1") });

    engine.askTurnEnded(inst("ask#1"), "RA");
    await expect(p).resolves.toBe("RA");
  });

  it("carries the facts of the new life when a running row is re-queued on resume", async () => {
    const journal = new InMemoryJournalStore();
    journal.createRun({
      runId: RUN,
      caps: { maxConcurrency: 16 },
      spentTokens: 0,
      status: "running",
    });
    journal.putActor({ runId: RUN, siteId: "actor#1", ordinal: 1 });
    // The previous life crashed during execution: this line is running, and re-running must be redistributed according to the recorded actorSeq.
    journal.putNode({
      runId: RUN,
      siteId: "ask#1",
      ordinal: 1,
      kind: "ask",
      actorSiteId: "actor#1",
      actorOrdinal: 1,
      actorSeq: 0,
      inputHash: inputHash("do it"),
      status: "running",
    });

    const { engine, driver } = setup({ journal });
    engine.enterPhase("Rerun");
    const actor = engine.createActor("actor#1", "planner");
    const p = engine.ask("ask#1", actor, "do it");
    await flush();

    // When you are born again in a new life, you will be given the node-queued share of this life.
    const queued = driver.eventsOfType("node-queued")[0]!;
    const dispatched = driver.eventsOfType("node-dispatched")[0]!;
    expect(queued.phaseName).toBe("Rerun");
    expect(dispatched).toMatchObject({
      kind: queued.kind,
      actor: queued.actor,
      actorName: "planner",
      actorPhaseName: "Rerun",
      phaseName: "Rerun",
      instructionsHead: queued.instructionsHead,
    });

    engine.askTurnEnded(inst("ask#1"), "RA");
    await expect(p).resolves.toBe("RA");
  });
});

describe("run-launched: The anchor point for the run round (docs/execution-engine.md \"Token telemetry for subagents\")", () => {
  const make = (journal: InMemoryJournalStore) =>
    new WorkflowEngine({
      runId: RUN,
      driver: new FakeDriver(journal),
      caps: { maxConcurrency: 16 },
      askSpecs: untypedSpecs("ask#1"),
      validate: () => [],
      toolCallId: "tool-1",
      parentSessionId: "parent-1",
      launch: { inputId: "launch-input-1" },
    });

  it("Create a run that immediately follows the first run-started and record a run-launched with inputId / toolCallId / parentSessionId", () => {
    const journal = new InMemoryJournalStore();
    make(journal);
    expect(
      journal
        .listEvents(RUN, { types: "all", reportItems: "all" })
        .map((stored) => stored.event.type),
    ).toEqual(["run-started", "run-launched"]);
    expect(journal.listEvents(RUN, { types: "all", reportItems: "all" })[1]?.event).toEqual({
      type: "run-launched",
      inputId: "launch-input-1",
      toolCallId: "tool-1",
      parentSessionId: "parent-1",
    });
  });

  it("When replaying (resume) on the same journal, only run-started will be sent again, and the second run-launched will not be sent.", () => {
    const journal = new InMemoryJournalStore();
    make(journal);
    make(journal);
    expect(
      journal
        .listEvents(RUN, { types: "all", reportItems: "all" })
        .map((stored) => stored.event.type),
    ).toEqual(["run-started", "run-launched", "run-started"]);
  });

  it("If there is no launch input parameter, the anchor point will not be remembered (CLI / old host assembly)", () => {
    const journal = new InMemoryJournalStore();
    new WorkflowEngine({
      runId: RUN,
      driver: new FakeDriver(journal),
      caps: { maxConcurrency: 16 },
      askSpecs: untypedSpecs("ask#1"),
      validate: () => [],
    });
    expect(
      journal
        .listEvents(RUN, { types: "all", reportItems: "all" })
        .map((stored) => stored.event.type),
    ).toEqual(["run-started"]);
  });

  it("When launch takes phaseNames, run-launched takes the declared phase table as is (site source of the sidebar mini-track)", () => {
    const journal = new InMemoryJournalStore();
    new WorkflowEngine({
      runId: RUN,
      driver: new FakeDriver(journal),
      caps: { maxConcurrency: 16 },
      askSpecs: untypedSpecs("ask#1"),
      validate: () => [],
      launch: { inputId: "launch-input-2", phaseNames: ["Research", "Write"] },
    });
    expect(journal.listEvents(RUN, { types: "all", reportItems: "all" })[1]?.event).toEqual({
      type: "run-launched",
      inputId: "launch-input-2",
      phaseNames: ["Research", "Write"],
    });
  });

  // The subagent model of this run (docs/dynamic-workflow/launch.md) is the same as the anchor point and stage table: zero SQL, only building the run
  // This incident was recorded in that life. The engine **doesn't read it** - the model side of the subagent session is entirely on the host side (bootstrap's
  // workflow-actor-model.ts), the host reads back the same specification string from the event header, and resume and the two reading surfaces are restored accordingly.
  it("When launch carries subagentModel, run-launched carries the specification string as it is (including the gear section), and resume does not remember the second item.", () => {
    const journal = new InMemoryJournalStore();
    const withModel = () =>
      new WorkflowEngine({
        runId: RUN,
        driver: new FakeDriver(journal),
        caps: { maxConcurrency: 16 },
        askSpecs: untypedSpecs("ask#1"),
        validate: () => [],
        launch: { inputId: "launch-input-3", subagentModel: "acme/glm-5.3-flash$high" },
      });
    withModel();
    expect(journal.listEvents(RUN, { types: "all", reportItems: "all" })[1]?.event).toEqual({
      type: "run-launched",
      inputId: "launch-input-3",
      // The gear segment is taken as it is: `$high` is the half spoken by the user, which is transcribed verbatim by the engine and not parsed.
      subagentModel: "acme/glm-5.3-flash$high",
    });

    // The life of the continued run is no longer remembered (the same door as the anchor point): the subagent model of the same run is therefore unique across life cycles.
    withModel();
    expect(
      journal
        .listEvents(RUN, { types: "all", reportItems: "all" })
        .filter((stored) => stored.event.type === "run-launched"),
    ).toHaveLength(1);
  });

  // Model binding table named by script (docs/dynamic-workflow/launch.md "Models the script names") and subagent model
  // Same car, same rules: The submitter gives and builds the run session once, and the engine does not read it; when the host creates a session, check it by the name of the persona.
  it("When launch carries modelBindings, run-launched brings the entire table as it is, and resume does not remember the second item.", () => {
    const journal = new InMemoryJournalStore();
    const bindings = {
      "GLM-5.3-Flash": "acme/GLM-5.3-Flash$high",
      "GLM-5.3$high": "acme/GLM-5.3$high",
    };
    const withBindings = () =>
      new WorkflowEngine({
        runId: RUN,
        driver: new FakeDriver(journal),
        caps: { maxConcurrency: 16 },
        askSpecs: untypedSpecs("ask#1"),
        validate: () => [],
        launch: { inputId: "launch-input-4", modelBindings: bindings },
      });
    withBindings();
    expect(journal.listEvents(RUN, { types: "all", reportItems: "all" })[1]?.event).toEqual({
      type: "run-launched",
      inputId: "launch-input-4",
      modelBindings: bindings,
    });
    withBindings();
    expect(
      journal
        .listEvents(RUN, { types: "all", reportItems: "all" })
        .filter((stored) => stored.event.type === "run-launched"),
    ).toHaveLength(1);
  });

  it("The entire key is absent when launched without modelBindings", () => {
    const journal = new InMemoryJournalStore();
    make(journal);
    expect(
      "modelBindings" in journal.listEvents(RUN, { types: "all", reportItems: "all" })[1]!.event,
    ).toBe(false);
  });

  it("When launched without subagentModel, the entire key is absent (absent means that the subagent runs on the session model)", () => {
    const journal = new InMemoryJournalStore();
    make(journal);
    // Completing a key with a value of undefined will cause the reader to read "not set" as "set an empty model", both of which are in AmendWorkflow
    // The three states have different meanings.
    expect(
      "subagentModel" in journal.listEvents(RUN, { types: "all", reportItems: "all" })[1]!.event,
    ).toBe(false);
  });

  // The script file of this run (Provenance of "Script files" in docs/dynamic-workflow/launch.md) and subagent
  // The model is consistent step by step: zero SQL, no engine reading, and only recorded once during the build run. The host reads back the event header and hands it to the model side.
  it("When launch carries scriptPath, run-launched carries the absolute path as it is, and resume does not remember the second item.", () => {
    const journal = new InMemoryJournalStore();
    const withPath = () =>
      new WorkflowEngine({
        runId: RUN,
        driver: new FakeDriver(journal),
        caps: { maxConcurrency: 16 },
        askSpecs: untypedSpecs("ask#1"),
        validate: () => [],
        launch: {
          inputId: "launch-input-4",
          scriptPath: "/repo/.pixcode/workflow-drafts/audit.dwf.ts",
        },
      });
    withPath();
    expect(journal.listEvents(RUN, { types: "all", reportItems: "all" })[1]?.event).toEqual({
      type: "run-launched",
      inputId: "launch-input-4",
      scriptPath: "/repo/.pixcode/workflow-drafts/audit.dwf.ts",
    });

    // Don’t remember that life after you continue running (the same door as the anchor point and sub-agent models): a run script file is unique across the life cycle.
    withPath();
    expect(
      journal
        .listEvents(RUN, { types: "all", reportItems: "all" })
        .filter((stored) => stored.event.type === "run-launched"),
    ).toHaveLength(1);
  });

  it("When launch does not contain scriptPath, the entire key is absent (absence means that this run does not have an editable script file)", () => {
    const journal = new InMemoryJournalStore();
    make(journal);
    // The same argument as subagentModel: completing a key with a value of undefined will cause the reader to read "no file" as
    // "There is a file but the path is empty", and the model decides which sentence to say based on this.
    expect(
      "scriptPath" in journal.listEvents(RUN, { types: "all", reportItems: "all" })[1]!.event,
    ).toBe(false);
  });

  it("When scriptPath, subagent model and stage table are on the same train, they coexist in the same run-launched", () => {
    const journal = new InMemoryJournalStore();
    new WorkflowEngine({
      runId: RUN,
      driver: new FakeDriver(journal),
      caps: { maxConcurrency: 16 },
      askSpecs: untypedSpecs("ask#1"),
      validate: () => [],
      launch: {
        inputId: "launch-input-5",
        phaseNames: ["Research"],
        subagentModel: "acme/glm-5.3-flash$high",
        scriptPath: "/repo/.pixcode/workflow-drafts/audit.dwf.ts",
      },
    });
    expect(journal.listEvents(RUN, { types: "all", reportItems: "all" })[1]?.event).toEqual({
      type: "run-launched",
      inputId: "launch-input-5",
      phaseNames: ["Research"],
      subagentModel: "acme/glm-5.3-flash$high",
      scriptPath: "/repo/.pixcode/workflow-drafts/audit.dwf.ts",
    });
  });

  it("phaseAlongside is in the same journal as the phase table, and the key does not appear when it is absent (the engine does not read either)", () => {
    const journal = new InMemoryJournalStore();
    new WorkflowEngine({
      runId: RUN,
      driver: new FakeDriver(journal),
      caps: { maxConcurrency: 16 },
      askSpecs: untypedSpecs("ask#1"),
      validate: () => [],
      launch: {
        inputId: "launch-input-3",
        phaseNames: ["A", "B", "C"],
        phaseAlongside: [[], [0], []],
      },
    });
    expect(journal.listEvents(RUN, { types: "all", reportItems: "all" })[1]?.event).toEqual({
      type: "run-launched",
      inputId: "launch-input-3",
      phaseNames: ["A", "B", "C"],
      phaseAlongside: [[], [0], []],
    });

    const straight = new InMemoryJournalStore();
    new WorkflowEngine({
      runId: RUN,
      driver: new FakeDriver(straight),
      caps: { maxConcurrency: 16 },
      askSpecs: untypedSpecs("ask#1"),
      validate: () => [],
      launch: { inputId: "launch-input-4", phaseNames: ["A"] },
    });
    expect(
      Object.hasOwn(
        straight.listEvents(RUN, { types: "all", reportItems: "all" })[1]!.event,
        "phaseAlongside",
      ),
    ).toBe(false);
  });
});

describe("Usage is accumulated along the lineage (docs/execution-engine.md \"Usage across the lineage\")", () => {
  const eventTypes = (journal: InMemoryJournalStore) =>
    journal
      .listEvents(RUN, { types: "all", reportItems: "all" })
      .map((stored) => stored.event.type);
  const make = (
    journal: InMemoryJournalStore,
    opts: { inheritedTokens?: number; launch?: { inputId: string } } = {},
  ) => {
    const driver = new FakeDriver(journal);
    const engine = new WorkflowEngine({
      runId: RUN,
      driver,
      caps: { maxConcurrency: 16 },
      askSpecs: untypedSpecs("ask#1"),
      validate: () => [],
      resumedFrom: "run-a",
      ...(opts.inheritedTokens === undefined ? {} : { inheritedTokens: opts.inheritedTokens }),
      ...(opts.launch === undefined ? {} : { launch: opts.launch }),
    });
    return { driver, engine };
  };

  it("inheritedTokens is the starting point of a new run: the row value is the total number of predecessors, run-started is followed by a usage-updated with the same value", () => {
    const journal = new InMemoryJournalStore();
    const { driver } = make(journal, { inheritedTokens: 300 });
    expect(journal.getRun(RUN)?.spentTokens).toBe(300);
    expect(eventTypes(journal)).toEqual(["run-started", "usage-updated"]);
    expect(journal.listEvents(RUN, { types: "all", reportItems: "all" })[1]?.event).toEqual({
      type: "usage-updated",
      spentTokens: 300,
    });
    // Projection relies on driver.emit to get the same one: run-started clears the usage, and this one immediately puts the inherited value back.
    expect(driver.events.at(-1)).toEqual({ type: "usage-updated", spentTokens: 300 });
  });

  it("With launch, the order is run-started → run-launched → usage-updated (the anchor point still follows the first run-started)", () => {
    const journal = new InMemoryJournalStore();
    make(journal, { inheritedTokens: 300, launch: { inputId: "launch-1" } });
    expect(eventTypes(journal)).toEqual(["run-started", "run-launched", "usage-updated"]);
  });

  it("live turn accumulates over the inherited value; event payload and row value are always equal", async () => {
    const journal = new InMemoryJournalStore();
    const { driver, engine } = make(journal, { inheritedTokens: 300 });
    const actor = engine.createActor("actor#1");
    void engine.ask("ask#1", actor, "do it").catch(() => {});
    await flush();
    engine.askStats(inst("ask#1"), { tokens: 50, toolCalls: 0, turns: 1 });
    expect(driver.events.at(-1)).toEqual({ type: "usage-updated", spentTokens: 350 });
    expect(journal.getRun(RUN)?.spentTokens).toBe(350);
    engine.stop("user");
  });

  it("Post-start usage-updated is not sent when the inheritance value is zero or absent (reset has already said zero)", () => {
    const zero = new InMemoryJournalStore();
    make(zero, { inheritedTokens: 0 });
    expect(eventTypes(zero)).toEqual(["run-started"]);
    const absent = new InMemoryJournalStore();
    make(absent);
    expect(absent.getRun(RUN)?.spentTokens).toBe(0);
    expect(eventTypes(absent)).toEqual(["run-started"]);
  });

  it("resume resumes the row value and is also followed by a usage-updated line, so that the projection of the second life is not displayed from scratch.", () => {
    const journal = new InMemoryJournalStore();
    journal.createRun({
      runId: RUN,
      caps: { maxConcurrency: 16 },
      spentTokens: 7,
      status: "stopped",
      stopReason: "user",
    });
    const { driver } = make(journal);
    expect(eventTypes(journal)).toEqual(["run-started", "usage-updated"]);
    expect(driver.events).toEqual([
      { type: "run-started", runId: RUN, caps: { maxConcurrency: 16 } },
      { type: "usage-updated", spentTokens: 7 },
    ]);
    expect(journal.getRun(RUN)?.spentTokens).toBe(7);
  });
});
