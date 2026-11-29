/**
 * amend-resume imports the unit test of the builder (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Amend-resume" and
 * "Transcription source analysis" two lines).
 *
 * The object under test is a pure function `buildImportedCache`: feed a real InMemoryJournalStore (journal contract
 * One of two implementations, semantics nailed by journal-contract.ts), assertion gates and tables. End-to-end "hit really short-circuited the model"
 * In the run-service test, it only matters whether the table is built correctly or not.
 */

import { describe, expect, it } from "vitest";
import { InMemoryJournalStore, type PersonaSpec } from "@pixcode/dynamic-workflow";
import type { MessageWithParts, SessionId } from "@pixcode/contracts";
import { buildImportedCache, preflightAmendImport } from "../src/app/dynamic-workflow-import.js";
import type { ActorTranscriptStore } from "../src/app/workflow-actor-transcript.js";

const PERSONA: PersonaSpec = { name: "worker", system: "you are a worker" };

/** A preset precursor journal: one run + several actor lines + several node lines. */
function makeJournal(): InMemoryJournalStore {
  return new InMemoryJournalStore();
}

function putRun(
  journal: InMemoryJournalStore,
  input: {
    runId: string;
    status?: "completed" | "errored" | "stopped" | "running" | "pending";
    resumedFrom?: string;
  },
): void {
  journal.createRun({
    runId: input.runId,
    caps: { maxConcurrency: 4 },
    spentTokens: 0,
    status: input.status ?? "completed",
    ...(input.resumedFrom === undefined ? {} : { resumedFrom: input.resumedFrom }),
  });
}

function putActor(
  journal: InMemoryJournalStore,
  input: {
    runId: string;
    siteId?: string;
    ordinal?: number;
    name?: string;
    persona?: PersonaSpec;
    sessionId?: string;
    resolvedModel?: string;
  },
): { siteId: string; ordinal: number } {
  const siteId = input.siteId ?? "actor#1";
  const ordinal = input.ordinal ?? 1;
  journal.putActor({
    runId: input.runId,
    siteId,
    ordinal,
    ...(input.name === undefined ? {} : { name: input.name }),
    persona: input.persona ?? PERSONA,
    ...(input.sessionId === undefined ? {} : { sessionId: input.sessionId }),
    ...(input.resolvedModel === undefined ? {} : { resolvedModel: input.resolvedModel }),
  });
  return { siteId, ordinal };
}

function putAsk(
  journal: InMemoryJournalStore,
  input: {
    runId: string;
    actor: { siteId: string; ordinal: number };
    seq: number;
    siteId?: string;
    ordinal?: number;
    status?: "completed" | "failed" | "running";
    result?: unknown;
    inputHash?: string;
    messageBoundary?: number;
    stats?: { inputTokens: number; outputTokens: number; totalTokens: number };
  },
): void {
  journal.putNode({
    runId: input.runId,
    siteId: input.siteId ?? "ask#1",
    ordinal: input.ordinal ?? input.seq + 1,
    kind: "ask",
    actorSiteId: input.actor.siteId,
    actorOrdinal: input.actor.ordinal,
    actorSeq: input.seq,
    inputHash: input.inputHash ?? `hash-${input.seq}`,
    status: input.status ?? "completed",
    ...(input.status === "running" ? {} : { result: input.result ?? `answer-${input.seq}` }),
    ...(input.messageBoundary === undefined ? {} : { messageBoundary: input.messageBoundary }),
    ...(input.stats === undefined ? {} : { stats: input.stats }),
  });
}

function putWorld(
  journal: InMemoryJournalStore,
  input: {
    runId: string;
    siteId: string;
    ordinal: number;
    kind?: "world-read" | "world-run";
    inputHash: string;
    status?: "completed" | "failed";
    result?: unknown;
  },
): void {
  journal.putNode({
    runId: input.runId,
    siteId: input.siteId,
    ordinal: input.ordinal,
    kind: input.kind ?? "world-read",
    inputHash: input.inputHash,
    status: input.status ?? "completed",
    result: input.result,
  });
}

/** Transcription reading avatar: each session id has a number of messages (this module only counts the length, not the content). */
function transcriptsWith(lengths: Record<string, number>): ActorTranscriptStore {
  return {
    async messages({ sessionID }: { sessionID: SessionId }): Promise<MessageWithParts[]> {
      const count = lengths[sessionID as string];
      if (count === undefined) throw new Error(`session not found: ${sessionID}`);
      return Array.from({ length: count }, () => ({}) as MessageWithParts);
    },
    async saveMessage() {
      throw new Error("not used");
    },
    async savePart() {
      throw new Error("not used");
    },
  };
}

/** A minimal importable precursor of "two completed ask + conversation". */
function seedSimplePredecessor(journal: InMemoryJournalStore, runId = "runA"): void {
  putRun(journal, { runId });
  const actor = putActor(journal, { runId, name: "worker", sessionId: "sess-A" });
  putAsk(journal, { runId, actor, seq: 0, messageBoundary: 2 });
  putAsk(journal, { runId, actor, seq: 1, messageBoundary: 5 });
}

describe("buildImportedCache — Three Doors", () => {
  it("Predecessor does not exist → run_not_found", async () => {
    const result = await buildImportedCache({ journal: makeJournal() }, "missing");
    expect(result).toEqual({ ok: false, reason: "run_not_found" });
  });

  // The construction still requires the final state: the amend path first stops the flying precursor and waits for it to settle, and then builds it; it is not the final state here because of a wiring failure.
  it("Precursor non-final state → not_amendable (constructed internal invariant)", async () => {
    const journal = makeJournal();
    putRun(journal, { runId: "runA", status: "running" });
    const result = await buildImportedCache({ journal }, "runA");
    expect(result).toEqual({ ok: false, reason: "not_amendable" });
  });

  // Revisable set = **any** final state, including completed (User Verdict: Warm-start extended analysis is one of the primary use cases for this feature).
  // Deliberately different from plain resume's resumeable set (stopped).
  it.each(["completed", "errored", "stopped"] as const)("terminal state %s is still amendable", async (status) => {
    const journal = makeJournal();
    putRun(journal, { runId: "runA", status });
    const result = await buildImportedCache({ journal }, "runA");
    expect(result.ok).toBe(true);
  });

  it("Completed ask missing messageBoundary → missing_boundaries (rejected overall)", async () => {
    const journal = makeJournal();
    putRun(journal, { runId: "runA" });
    const actor = putActor(journal, { runId: "runA", name: "worker", sessionId: "sess-A" });
    putAsk(journal, { runId: "runA", actor, seq: 0, messageBoundary: 2 });
    putAsk(journal, { runId: "runA", actor, seq: 1 });

    const result = await buildImportedCache({ journal }, "runA");
    expect(result).toEqual({ ok: false, reason: "missing_boundaries" });
  });

  // Unfinished asks never import prefixes, so it's normal for them to be unbounded - the gate only looks at completed lines.
  it("failed / running ask unbounded does not trigger the gate", async () => {
    const journal = makeJournal();
    putRun(journal, { runId: "runA" });
    const actor = putActor(journal, { runId: "runA", name: "worker", sessionId: "sess-A" });
    putAsk(journal, { runId: "runA", actor, seq: 0, messageBoundary: 2 });
    putAsk(journal, { runId: "runA", actor, seq: 1, status: "failed" });
    putAsk(journal, { runId: "runA", actor, seq: 2, status: "running", ordinal: 3 });

    const result = await buildImportedCache({ journal }, "runA");
    expect(result.ok).toBe(true);
  });
});

// Amend's pre-check (docs/execution-engine.md "Amend-resume"): ** is determined before stopping the precursor **, so the status is not looked at——
// The flying lead passes pre-check and is then stopped; the rejected amend is therefore never left with a stopped run.
describe("preflightAmendImport — stop the two doors before", () => {
  it("Predecessor does not exist → run_not_found", () => {
    expect(preflightAmendImport(makeJournal(), "missing")).toEqual({
      ok: false,
      reason: "run_not_found",
    });
  });

  it.each(["running", "pending", "completed", "errored", "stopped"] as const)(
    "the predecessor of state %s passes preflight and hands over the record",
    (status) => {
      const journal = makeJournal();
      putRun(journal, { runId: "runA", status });
      const result = preflightAmendImport(journal, "runA");
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.run.runId).toBe("runA");
    },
  );

  it("The completed ask of the flying precursor is missing boundaries → missing_boundaries, and the unfinished ask has no boundaries and is not triggered.", () => {
    const journal = makeJournal();
    putRun(journal, { runId: "runA", status: "running" });
    const actor = putActor(journal, { runId: "runA", name: "worker", sessionId: "sess-A" });
    putAsk(journal, { runId: "runA", actor, seq: 0, messageBoundary: 2 });
    putAsk(journal, { runId: "runA", actor, seq: 1, status: "running", ordinal: 2 });
    expect(preflightAmendImport(journal, "runA").ok).toBe(true);

    putAsk(journal, { runId: "runA", actor, seq: 2, ordinal: 3 });
    expect(preflightAmendImport(journal, "runA")).toEqual({
      ok: false,
      reason: "missing_boundaries",
    });
  });
});

describe("buildImportedCache — actor prefix", () => {
  it("Accept the full completed prefix, with result / stats / boundaries", async () => {
    const journal = makeJournal();
    putRun(journal, { runId: "runA" });
    const actor = putActor(journal, {
      runId: "runA",
      name: "worker",
      sessionId: "sess-A",
      resolvedModel: "anthropic/claude-x",
    });
    const stats = { inputTokens: 3, outputTokens: 4, totalTokens: 7 };
    putAsk(journal, { runId: "runA", actor, seq: 0, messageBoundary: 2, stats });
    putAsk(journal, { runId: "runA", actor, seq: 1, messageBoundary: 6 });

    const result = await buildImportedCache({ journal }, "runA");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.resumedFrom).toBe("runA");
    const candidate = result.cache.actors.get("worker");
    expect(candidate).toEqual({
      persona: PERSONA,
      entries: [
        { inputHash: "hash-0", result: "answer-0", messageBoundary: 2, stats },
        { inputHash: "hash-1", result: "answer-1", messageBoundary: 6 },
      ],
      transcriptSourceSessionId: "sess-A",
      resolvedModel: "anthropic/claude-x",
    });
  });

  // failed ask terminates the leadable prefix: it does not import itself (failure has no binding effect on new runs), and subsequent ones will not be imported -
  // Skipping it to import subsequent entries would smuggle context (that round of Q&A is still in the source conversation transcript).
  it("The prefix stops at failed", async () => {
    const journal = makeJournal();
    putRun(journal, { runId: "runA" });
    const actor = putActor(journal, { runId: "runA", name: "worker", sessionId: "sess-A" });
    putAsk(journal, { runId: "runA", actor, seq: 0, messageBoundary: 2 });
    putAsk(journal, { runId: "runA", actor, seq: 1, status: "failed" });
    putAsk(journal, { runId: "runA", actor, seq: 2, messageBoundary: 9, ordinal: 3 });

    const result = await buildImportedCache({ journal }, "runA");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cache.actors.get("worker")?.entries).toHaveLength(1);
  });

  it("Prefix stops at running (ask in crash is not imported)", async () => {
    const journal = makeJournal();
    putRun(journal, { runId: "runA", status: "stopped" });
    const actor = putActor(journal, { runId: "runA", name: "worker", sessionId: "sess-A" });
    putAsk(journal, { runId: "runA", actor, seq: 0, messageBoundary: 2 });
    putAsk(journal, { runId: "runA", actor, seq: 1, status: "running" });

    const result = await buildImportedCache({ journal }, "runA");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cache.actors.get("worker")?.entries).toHaveLength(1);
  });

  it("The prefix stops at the sequence number hole", async () => {
    const journal = makeJournal();
    putRun(journal, { runId: "runA" });
    const actor = putActor(journal, { runId: "runA", name: "worker", sessionId: "sess-A" });
    putAsk(journal, { runId: "runA", actor, seq: 0, messageBoundary: 2 });
    putAsk(journal, { runId: "runA", actor, seq: 2, messageBoundary: 8, ordinal: 3 });

    const result = await buildImportedCache({ journal }, "runA");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cache.actors.get("worker")?.entries).toHaveLength(1);
  });

  it("Empty prefix (seq 0 fails) does not generate candidates", async () => {
    const journal = makeJournal();
    putRun(journal, { runId: "runA", status: "errored" });
    const actor = putActor(journal, { runId: "runA", name: "worker", sessionId: "sess-A" });
    putAsk(journal, { runId: "runA", actor, seq: 0, status: "failed" });

    const result = await buildImportedCache({ journal }, "runA");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cache.actors.size).toBe(0);
  });

  it("Anonymous actors are not candidates (name is cached identity key)", async () => {
    const journal = makeJournal();
    putRun(journal, { runId: "runA" });
    const actor = putActor(journal, { runId: "runA", sessionId: "sess-A" });
    putAsk(journal, { runId: "runA", actor, seq: 0, messageBoundary: 2 });

    const result = await buildImportedCache({ journal }, "runA");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cache.actors.size).toBe(0);
  });

  // Neither one with the same name will be accepted: choosing a candidate by name is a roll of the dice on the precursor of the same name, and the cost of picking the wrong one is to prefix the session prefix of another actor.
  // When the cost actor is above. The engine's DuplicateActorName is a newly added runtime invariant that precedes its journal
  // There can really be rows with the same name.
  it("All actors with the same name in the predecessor will be skipped.", async () => {
    const journal = makeJournal();
    putRun(journal, { runId: "runA" });
    const first = putActor(journal, {
      runId: "runA",
      name: "worker",
      siteId: "actor#1",
      sessionId: "sess-1",
    });
    const second = putActor(journal, {
      runId: "runA",
      name: "worker",
      siteId: "actor#2",
      sessionId: "sess-2",
    });
    putAsk(journal, { runId: "runA", actor: first, seq: 0, messageBoundary: 2 });
    putAsk(journal, { runId: "runA", actor: second, seq: 0, siteId: "ask#2", messageBoundary: 3 });

    const result = await buildImportedCache({ journal }, "runA");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cache.actors.size).toBe(0);
  });

  it("persona The absent actor row is not a candidate", async () => {
    const journal = makeJournal();
    putRun(journal, { runId: "runA" });
    journal.putActor({
      runId: "runA",
      siteId: "actor#1",
      ordinal: 1,
      name: "worker",
      sessionId: "s",
    });
    putAsk(journal, {
      runId: "runA",
      actor: { siteId: "actor#1", ordinal: 1 },
      seq: 0,
      messageBoundary: 2,
    });

    const result = await buildImportedCache({ journal }, "runA");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cache.actors.size).toBe(0);
  });
});

describe("buildImportedCache — Transcript source parsing", () => {
  // Chain revision: The actor in B is hit all the way ⇒ B does not create a session for it; when C is revised from B, the transcription source is in A.
  it("Go two hops along resumed_from to find the conversation with the pin", async () => {
    const journal = makeJournal();
    putRun(journal, { runId: "runA" });
    putActor(journal, {
      runId: "runA",
      name: "worker",
      sessionId: "sess-A",
      resolvedModel: "anthropic/claude-a",
    });

    putRun(journal, { runId: "runB", resumedFrom: "runA" });
    putActor(journal, { runId: "runB", name: "worker", siteId: "actor#7" });

    putRun(journal, { runId: "runC", resumedFrom: "runB" });
    const actorC = putActor(journal, { runId: "runC", name: "worker", siteId: "actor#9" });
    putAsk(journal, { runId: "runC", actor: actorC, seq: 0, messageBoundary: 4 });

    const result = await buildImportedCache({ journal }, "runC");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const candidate = result.cache.actors.get("worker");
    expect(candidate?.transcriptSourceSessionId).toBe("sess-A");
    // The pin is taken from the same line as the conversation: the promise is "Don't change the model when continuing **this** transcription".
    expect(candidate?.resolvedModel).toBe("anthropic/claude-a");
  });

  it("There is no session at the end of the chain → discard the candidate (new rerun), other actors will not be affected", async () => {
    const journal = makeJournal();
    putRun(journal, { runId: "runA" });
    putActor(journal, { runId: "runA", name: "worker", siteId: "actor#1" });

    putRun(journal, { runId: "runB", resumedFrom: "runA" });
    const orphan = putActor(journal, { runId: "runB", name: "worker", siteId: "actor#1" });
    const kept = putActor(journal, {
      runId: "runB",
      name: "keeper",
      siteId: "actor#2",
      sessionId: "sess-keeper",
    });
    putAsk(journal, { runId: "runB", actor: orphan, seq: 0, messageBoundary: 2 });
    putAsk(journal, { runId: "runB", actor: kept, seq: 0, siteId: "ask#2", messageBoundary: 3 });

    const result = await buildImportedCache({ journal }, "runB");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cache.actors.has("worker")).toBe(false);
    expect(result.cache.actors.get("keeper")?.transcriptSourceSessionId).toBe("sess-keeper");
  });

  it("Duplicate names appear on the chain → stop tracing up and discard candidates", async () => {
    const journal = makeJournal();
    putRun(journal, { runId: "runA" });
    putActor(journal, { runId: "runA", name: "worker", siteId: "actor#1", sessionId: "sess-A1" });
    putActor(journal, { runId: "runA", name: "worker", siteId: "actor#2", sessionId: "sess-A2" });

    putRun(journal, { runId: "runB", resumedFrom: "runA" });
    const actorB = putActor(journal, { runId: "runB", name: "worker", siteId: "actor#1" });
    putAsk(journal, { runId: "runB", actor: actorB, seq: 0, messageBoundary: 2 });

    const result = await buildImportedCache({ journal }, "runB");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cache.actors.size).toBe(0);
  });

  // Pure defense: supersede only points to the terminated earlier run and cannot create a loop; however, damaged data should not turn into an infinite loop.
  it("resumed_from terminates when a loop is formed instead of an infinite loop", async () => {
    const journal = makeJournal();
    putRun(journal, { runId: "runA", resumedFrom: "runB" });
    putActor(journal, { runId: "runA", name: "worker", siteId: "actor#1" });
    putRun(journal, { runId: "runB", resumedFrom: "runA" });
    const actorB = putActor(journal, { runId: "runB", name: "worker", siteId: "actor#1" });
    putAsk(journal, { runId: "runB", actor: actorB, seq: 0, messageBoundary: 2 });

    const result = await buildImportedCache({ journal }, "runB");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cache.actors.size).toBe(0);
  });

  // Source honesty check: discard the candidate at build time when the session is cleaned/truncated below the boundary, driver side
  // DriverError thus degenerates into a corruption-level trap rather than a reachable user path.
  it("Source session shorter than bounds → discard candidate (when transcription session is present)", async () => {
    const journal = makeJournal();
    seedSimplePredecessor(journal);

    const short = await buildImportedCache(
      { actorTranscriptStore: transcriptsWith({ "sess-A": 4 }), journal },
      "runA",
    );
    expect(short.ok).toBe(true);
    if (!short.ok) return;
    expect(short.cache.actors.size).toBe(0);

    const enough = await buildImportedCache(
      { actorTranscriptStore: transcriptsWith({ "sess-A": 5 }), journal },
      "runA",
    );
    expect(enough.ok).toBe(true);
    if (!enough.ok) return;
    expect(enough.cache.actors.size).toBe(1);
  });

  it("The source session cannot be read → discard the candidate", async () => {
    const journal = makeJournal();
    seedSimplePredecessor(journal);
    const result = await buildImportedCache(
      { actorTranscriptStore: transcriptsWith({}), journal },
      "runA",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cache.actors.size).toBe(0);
  });

  // Assembly without transcription side (no session storage): Candidate acceptance, redemption is controlled by the driver.
  it("No honesty check will be done when there is no transcription interview", async () => {
    const journal = makeJournal();
    seedSimplePredecessor(journal);
    const result = await buildImportedCache({ journal }, "runA");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cache.actors.size).toBe(1);
  });
});

/**
 * The precursor of "a completed ask (boundary 3) + followed by a flying ask", the source of the transcription is its own session `sess-A`.
 * This is the most common form of "revising a mid-run run".
 */
function seedInFlightPredecessor(journal: InMemoryJournalStore, runId = "runA"): void {
  putRun(journal, { runId, status: "stopped" });
  const actor = putActor(journal, { runId, name: "worker", sessionId: "sess-A" });
  putAsk(journal, { runId, actor, seq: 0, messageBoundary: 3 });
  putAsk(journal, { runId, actor, seq: 1, status: "running", inputHash: "hash-live" });
}

// The continuation of the flying ask (docs/execution-engine.md "What is imported"): the ask that is still flying when the front-wheel drive stops.
// There is no result to import. What is imported is the transcription that it has already run out.
describe("buildImportedCache — on the fly ask", () => {
  it("running lines after prefix → inFlight with number of messages for the entire session", async () => {
    const journal = makeJournal();
    seedInFlightPredecessor(journal);

    const result = await buildImportedCache(
      { actorTranscriptStore: transcriptsWith({ "sess-A": 7 }), journal },
      "runA",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const candidate = result.cache.actors.get("worker");
    expect(candidate?.entries).toHaveLength(1);
    // The boundary is the number of items in the entire conversation (including the unfinished questions and answers in the half), not the accounting boundary of a certain ask.
    expect(candidate?.inFlight).toEqual({ inputHash: "hash-live", messageBoundary: 7 });
  });

  // The first round of fan-out is revised on the fly: a candidate who has not completed one step is still a candidate.
  it("Empty prefix + in flight ask → candidate with inFlight, entries are empty", async () => {
    const journal = makeJournal();
    putRun(journal, { runId: "runA", status: "stopped" });
    const actor = putActor(journal, { runId: "runA", name: "worker", sessionId: "sess-A" });
    putAsk(journal, { runId: "runA", actor, seq: 0, status: "running", inputHash: "hash-live" });

    const result = await buildImportedCache(
      { actorTranscriptStore: transcriptsWith({ "sess-A": 2 }), journal },
      "runA",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const candidate = result.cache.actors.get("worker");
    expect(candidate?.entries).toEqual([]);
    expect(candidate?.inFlight).toEqual({ inputHash: "hash-live", messageBoundary: 2 });
  });

  it("The line after the prefix is ​​failed → No continuation, the prefix will still be accepted.", async () => {
    const journal = makeJournal();
    putRun(journal, { runId: "runA", status: "errored" });
    const actor = putActor(journal, { runId: "runA", name: "worker", sessionId: "sess-A" });
    putAsk(journal, { runId: "runA", actor, seq: 0, messageBoundary: 3 });
    putAsk(journal, { runId: "runA", actor, seq: 1, status: "failed" });

    const result = await buildImportedCache(
      { actorTranscriptStore: transcriptsWith({ "sess-A": 7 }), journal },
      "runA",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const candidate = result.cache.actors.get("worker");
    expect(candidate?.entries).toHaveLength(1);
    expect(candidate?.inFlight).toBeUndefined();
  });

  // Holes are the same thing as "the running line is not directly after the prefix": there is no flying ask in the position immediately following the prefix.
  it("There is a sequence number hole after the prefix → no continuation", async () => {
    const journal = makeJournal();
    putRun(journal, { runId: "runA", status: "stopped" });
    const actor = putActor(journal, { runId: "runA", name: "worker", sessionId: "sess-A" });
    putAsk(journal, { runId: "runA", actor, seq: 0, messageBoundary: 3 });
    putAsk(journal, { runId: "runA", actor, seq: 2, status: "running", ordinal: 3 });

    const result = await buildImportedCache(
      { actorTranscriptStore: transcriptsWith({ "sess-A": 7 }), journal },
      "runA",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cache.actors.get("worker")?.inFlight).toBeUndefined();
  });

  // That half of the conversation only exists within the predecessor's own conversation; sources parsed from earlier ancestors only have the full prefix.
  it("Transcription source comes from an earlier ancestor → only prefixed, no continuation", async () => {
    const journal = makeJournal();
    putRun(journal, { runId: "runA" });
    putActor(journal, { runId: "runA", name: "worker", sessionId: "sess-A" });

    putRun(journal, { runId: "runB", status: "stopped", resumedFrom: "runA" });
    const actorB = putActor(journal, { runId: "runB", name: "worker", siteId: "actor#7" });
    putAsk(journal, { runId: "runB", actor: actorB, seq: 0, messageBoundary: 3 });
    putAsk(journal, { runId: "runB", actor: actorB, seq: 1, status: "running" });

    const result = await buildImportedCache(
      { actorTranscriptStore: transcriptsWith({ "sess-A": 9 }), journal },
      "runB",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const candidate = result.cache.actors.get("worker");
    expect(candidate?.transcriptSourceSessionId).toBe("sess-A");
    expect(candidate?.entries).toHaveLength(1);
    expect(candidate?.inFlight).toBeUndefined();
  });

  // Asks that are queued but never dispatched have no extra transcriptions to carry; the messageCount of the seed must not be equal to the prefix boundary
  // (That is already the position of the prefix itself), let alone 0.
  it("The number of sessions is not strictly greater than the prefix boundary → do not continue", async () => {
    const journal = makeJournal();
    seedInFlightPredecessor(journal);

    const result = await buildImportedCache(
      { actorTranscriptStore: transcriptsWith({ "sess-A": 3 }), journal },
      "runA",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const candidate = result.cache.actors.get("worker");
    expect(candidate?.entries).toHaveLength(1);
    expect(candidate?.inFlight).toBeUndefined();
  });

  it("Empty prefix and empty session → the entire candidate is useless (nothing to continue)", async () => {
    const journal = makeJournal();
    putRun(journal, { runId: "runA", status: "stopped" });
    const actor = putActor(journal, { runId: "runA", name: "worker", sessionId: "sess-A" });
    putAsk(journal, { runId: "runA", actor, seq: 0, status: "running" });

    const result = await buildImportedCache(
      { actorTranscriptStore: transcriptsWith({ "sess-A": 0 }), journal },
      "runA",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cache.actors.size).toBe(0);
  });

  it("No transcription side → no continuation (cannot count the continuation positions), the prefix is ​​still accepted", async () => {
    const journal = makeJournal();
    seedInFlightPredecessor(journal);

    const result = await buildImportedCache({ journal }, "runA");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const candidate = result.cache.actors.get("worker");
    expect(candidate?.entries).toHaveLength(1);
    expect(candidate?.inFlight).toBeUndefined();
  });

  it("Source session cannot be read → entire candidate discarded", async () => {
    const journal = makeJournal();
    seedInFlightPredecessor(journal);

    const result = await buildImportedCache(
      { actorTranscriptStore: transcriptsWith({}), journal },
      "runA",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cache.actors.size).toBe(0);
  });
});

// Silent Gate (import line of "Tool contract and refusals" in docs/execution-engine.md): the replaced precursor
// It has just been aborted, and its turn may still be receiving the last few messages - the number counted at this moment is not trustworthy.
describe("buildImportedCache — session quiescing", () => {
  it("Session is still being written → with prefix only, no continuation", async () => {
    const journal = makeJournal();
    seedInFlightPredecessor(journal);

    const result = await buildImportedCache(
      { actorTranscriptStore: transcriptsWith({ "sess-A": 7 }), journal },
      "runA",
      { quietSessions: new Set<string>() },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const candidate = result.cache.actors.get("worker");
    expect(candidate?.entries).toHaveLength(1);
    expect(candidate?.inFlight).toBeUndefined();
  });

  it("Conversation in silent collection → continue as usual", async () => {
    const journal = makeJournal();
    seedInFlightPredecessor(journal);

    const result = await buildImportedCache(
      { actorTranscriptStore: transcriptsWith({ "sess-A": 7 }), journal },
      "runA",
      { quietSessions: new Set(["sess-A"]) },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cache.actors.get("worker")?.inFlight).toEqual({
      inputHash: "hash-live",
      messageBoundary: 7,
    });
  });

  // Reconstruction on the resume side does not include this collection: at that time, the predecessor has already been settled, there is no driver for it in the process, and nothing is being written.
  // If the gate reads "absent" as "not silent", the reconstructed table will have one less inFlight than the one submitted.
  it("Silent collection absent = all silent (resume reconstruction and submission give the same table)", async () => {
    const journal = makeJournal();
    seedInFlightPredecessor(journal);
    const deps = { actorTranscriptStore: transcriptsWith({ "sess-A": 7 }), journal };

    const built = await buildImportedCache(deps, "runA", { quietSessions: new Set(["sess-A"]) });
    const rebuilt = await buildImportedCache(deps, "runA");
    expect(rebuilt).toEqual(built);
  });
});

describe("buildImportedCache — world table", () => {
  it("Queues are divided according to content hash, and journal insertion order is maintained in the queue.", async () => {
    const journal = makeJournal();
    putRun(journal, { runId: "runA" });
    putWorld(journal, {
      runId: "runA",
      siteId: "w#1",
      ordinal: 1,
      inputHash: "h1",
      result: "first",
    });
    putWorld(journal, {
      runId: "runA",
      siteId: "w#2",
      ordinal: 1,
      inputHash: "h2",
      result: "other",
    });
    putWorld(journal, {
      runId: "runA",
      siteId: "w#1",
      ordinal: 2,
      inputHash: "h1",
      result: "second",
    });

    const result = await buildImportedCache({ journal }, "runA");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cache.world.get("h1")?.map((entry) => entry.result)).toEqual(["first", "second"]);
    expect(result.cache.world.get("h2")?.map((entry) => entry.result)).toEqual(["other"]);
  });

  // The import of world-run is a **safety feature**: revision continuation will never silently replay the effects of a journal.
  it("world-run and world-read are in the same table, report / ask are not included in the table", async () => {
    const journal = makeJournal();
    putRun(journal, { runId: "runA" });
    putWorld(journal, {
      runId: "runA",
      siteId: "w#1",
      ordinal: 1,
      kind: "world-run",
      inputHash: "hrun",
      result: { exitCode: 0 },
    });
    journal.putNode({
      runId: "runA",
      siteId: "report#1",
      ordinal: 1,
      kind: "report",
      inputHash: "hreport",
      status: "completed",
      result: "progress",
    });

    const result = await buildImportedCache({ journal }, "runA");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cache.world.get("hrun")?.[0]).toEqual({
      inputHash: "hrun",
      kind: "world-run",
      result: { exitCode: 0 },
    });
    expect(result.cache.world.has("hreport")).toBe(false);
  });

  it("The failed world node is not included in the table (reexecute)", async () => {
    const journal = makeJournal();
    putRun(journal, { runId: "runA", status: "errored" });
    putWorld(journal, {
      runId: "runA",
      siteId: "w#1",
      ordinal: 1,
      inputHash: "h1",
      status: "failed",
    });

    const result = await buildImportedCache({ journal }, "runA");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cache.world.size).toBe(0);
  });
});

// Determination is not a style preference but a correctness premise: after a crash, resume uses the same function to rebuild the same table, twice.
// It means "rebuilding" becomes "building another one".
it("The same journal status constructed twice is equal field by field.", async () => {
  const journal = makeJournal();
  putRun(journal, { runId: "runA" });
  const actor = putActor(journal, { runId: "runA", name: "worker", sessionId: "sess-A" });
  putAsk(journal, { runId: "runA", actor, seq: 0, messageBoundary: 2 });
  putAsk(journal, { runId: "runA", actor, seq: 1, messageBoundary: 5 });
  const other = putActor(journal, {
    runId: "runA",
    name: "reviewer",
    siteId: "actor#2",
    sessionId: "sess-B",
  });
  putAsk(journal, { runId: "runA", actor: other, seq: 0, siteId: "ask#2", messageBoundary: 3 });
  putWorld(journal, { runId: "runA", siteId: "w#1", ordinal: 1, inputHash: "h1", result: 1 });
  putWorld(journal, { runId: "runA", siteId: "w#1", ordinal: 2, inputHash: "h1", result: 2 });

  const first = await buildImportedCache({ journal }, "runA");
  const second = await buildImportedCache({ journal }, "runA");
  expect(first).toEqual(second);
  expect(first.ok).toBe(true);
  if (!first.ok || !second.ok) return;
  // The traversal order of the Map must also be consistent (the engine does not rely on it, but the statement of "same table" must withstand item-by-item verification).
  expect([...first.cache.actors.keys()]).toEqual([...second.cache.actors.keys()]);
  expect([...first.cache.world.keys()]).toEqual([...second.cache.world.keys()]);
});
