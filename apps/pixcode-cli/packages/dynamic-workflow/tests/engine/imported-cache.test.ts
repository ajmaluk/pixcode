/**
 * Engine side of amend-resume: import cache hits, divergences, session seeds match world content
 * (docs/execution-engine.md "Amend-resume").
 *
 * All use fake driver: caching is pure data injection. The only things that need to be checked on the engine side are "what is hit, what is passed, and what line is dropped."
 * How the driver copies the transcription after getting the seed is a matter on the bootstrap side (idempotence is tested there).
 */

import { describe, expect, it } from "vitest";
import {
  InMemoryJournalStore,
  WorkflowEngine,
  inputHash,
  type AskSpec,
  type AskStats,
  type Caps,
  type ImportedActorCandidate,
  type ImportedAskEntry,
  type ImportedRunCache,
  type ImportedWorldEntry,
  type NodeRecord,
  type PersonaSpec,
  type WorldReadOp,
} from "../../src/engine/index.js";
import { FakeDriver, flush } from "./fake-driver.js";

const RUN = "run-b";

/** Explicitly mark several ask sites as untyped (the engine no longer treats absence as untyped). */
const untypedSpecs = (...siteIds: string[]): Map<string, AskSpec> =>
  new Map(siteIds.map((id) => [id, { typed: false } as AskSpec]));

const ASK_SITES = untypedSpecs("ask#1", "ask#2", "ask#3", "ask#4", "ask#5", "ask#6", "ask#7");

interface SetupOpts {
  journal?: InMemoryJournalStore;
  caps?: Caps;
  importedCache?: ImportedRunCache;
  inheritedTokens?: number;
}

function setup(opts: SetupOpts = {}) {
  const journal = opts.journal ?? new InMemoryJournalStore();
  const driver = new FakeDriver(journal);
  const engine = new WorkflowEngine({
    runId: RUN,
    driver,
    caps: opts.caps ?? { maxConcurrency: 16 },
    askSpecs: ASK_SITES,
    validate: () => [],
    resumedFrom: "run-a",
    ...(opts.importedCache === undefined ? {} : { importedCache: opts.importedCache }),
    ...(opts.inheritedTokens === undefined ? {} : { inheritedTokens: opts.inheritedTokens }),
  });
  return { journal, driver, engine };
}

/** An import ask entry: the hash is derived from the instruction body (same origin as the engine's inputHash). */
function entry(
  instructions: string,
  result: unknown,
  messageBoundary: number,
  stats?: AskStats,
): ImportedAskEntry {
  return {
    inputHash: inputHash(instructions),
    result,
    messageBoundary,
    ...(stats === undefined ? {} : { stats }),
  };
}

function candidate(
  entries: ImportedAskEntry[],
  overrides: Partial<ImportedActorCandidate> = {},
): ImportedActorCandidate {
  return {
    persona: { name: "planner" },
    entries,
    transcriptSourceSessionId: "sess-a",
    resolvedModel: "acme/glm-5.3",
    ...overrides,
  };
}

/** The content key of the world node: has the same origin as the engine's `inputHash({op, args})`. */
const worldKey = (op: WorldReadOp, args: unknown[]): string => inputHash({ op, args });

function worldEntry(op: WorldReadOp, args: unknown[], result: unknown): ImportedWorldEntry {
  return {
    inputHash: worldKey(op, args),
    kind: op === "run" ? "world-run" : "world-read",
    result,
  };
}

function cacheOf(
  actors: Array<[string, ImportedActorCandidate]>,
  world: Array<[string, ImportedWorldEntry[]]> = [],
): ImportedRunCache {
  return { actors: new Map(actors), world: new Map(world) };
}

describe("Import cache - all hits", () => {
  it("Zero driver round-trips; node row copy result/stats/bound; events only node-settled(cached)", async () => {
    const cache = cacheOf(
      [
        [
          "planner",
          candidate([
            entry("step 1", "r1", 4, { tokens: 10, toolCalls: 1, turns: 2 }),
            entry("step 2", "r2", 9),
          ]),
        ],
      ],
      [[worldKey("grep", ["todo"]), [worldEntry("grep", ["todo"], ["a.ts"])]]],
    );
    const { engine, driver, journal } = setup({ importedCache: cache });

    const planner = engine.createActor("actor#1", "planner");
    const p1 = engine.ask("ask#1", planner, "step 1");
    const p2 = engine.ask("ask#2", planner, "step 2");
    const w = engine.worldRead("world#1", "grep", ["todo"]);
    await flush();

    await expect(p1).resolves.toBe("r1");
    await expect(p2).resolves.toBe("r2");
    await expect(w).resolves.toEqual(["a.ts"]);

    // Zero tokens, zero side effects: no sessions are ever created.
    expect(driver.sessionCreations).toHaveLength(0);
    expect(driver.startAskCount()).toBe(0);
    expect(driver.worldReads).toHaveLength(0);

    const settled = driver.eventsOfType("node-settled");
    expect(settled).toHaveLength(3);
    expect(settled.every((e) => e.cached === true)).toBe(true);
    // cached settle and replay hit the same posture: no queuing, no dispatch.
    expect(driver.eventsOfType("node-queued")).toHaveLength(0);
    expect(driver.eventsOfType("node-dispatched")).toHaveLength(0);

    expect(journal.getNode(RUN, "ask#1", 1)).toMatchObject({
      kind: "ask",
      status: "completed",
      actorSiteId: "actor#1",
      actorOrdinal: 1,
      actorSeq: 0,
      inputHash: inputHash("step 1"),
      result: "r1",
      messageBoundary: 4,
      stats: { tokens: 10, toolCalls: 1, turns: 2 },
    });
    const second = journal.getNode(RUN, "ask#2", 1);
    expect(second).toMatchObject({ actorSeq: 1, result: "r2", messageBoundary: 9 });
    expect(second?.stats).toBeUndefined();
    expect(journal.getNode(RUN, "world#1", 1)).toMatchObject({
      kind: "world-read",
      status: "completed",
      result: ["a.ts"],
    });

    engine.complete("done");
    await expect(engine.settled).resolves.toEqual({ status: "completed", artifact: "done" });
  });
});

describe("Import cache — hit settlement reissue event (docs/execution-engine.md \"Events\")", () => {
  it("ask hits: kind / actor / actorSeq / task summary + precursor session; world hits are still naked", async () => {
    const cache = cacheOf(
      [["planner", candidate([entry("  step 1  ", "r1", 4), entry("step 2", "r2", 9)])]],
      [[worldKey("grep", ["todo"]), [worldEntry("grep", ["todo"], ["a.ts"])]]],
    );
    const { engine, driver } = setup({ importedCache: cache });

    const planner = engine.createActor("actor#1", "planner");
    const p1 = engine.ask("ask#1", planner, "  step 1  ");
    const p2 = engine.ask("ask#2", planner, "step 2");
    const w = engine.worldRead("world#1", "grep", ["todo"]);
    await flush();
    await Promise.all([p1, p2, w]);

    // There is no node-queued hit, and this settlement is a birth event: according to the reading, the node is assigned to the subagent; the answer is read from the predecessor's
    // That session (this run did not create a session for it), transcript wants to look there.
    expect(driver.eventsOfType("node-settled")).toEqual([
      {
        type: "node-settled",
        instance: { siteId: "ask#1", ordinal: 1 },
        outcome: "ok",
        cached: true,
        kind: "ask",
        actor: { siteId: "actor#1", ordinal: 1 },
        actorSeq: 0,
        // The same summary rules as node-queued: remove whitespace at both ends and do not add ellipses.
        instructionsHead: "step 1",
        sourceSessionId: "sess-a",
      },
      {
        type: "node-settled",
        instance: { siteId: "ask#2", ordinal: 1 },
        outcome: "ok",
        cached: true,
        kind: "ask",
        actor: { siteId: "actor#1", ordinal: 1 },
        actorSeq: 1,
        instructionsHead: "step 2",
        sourceSessionId: "sess-a",
      },
      { type: "node-settled", instance: { siteId: "world#1", ordinal: 1 }, outcome: "ok", cached: true },
    ]);
  });

  it("A different live ask after a hit is node-queued; the hit before it still points to the predecessor session", async () => {
    const cache = cacheOf([["planner", candidate([entry("s0", "r0", 4), entry("old instruction", "r1", 9)])]]);
    const { engine, driver } = setup({ importedCache: cache });
    const planner = engine.createActor("actor#1", "planner");
    const p0 = engine.ask("ask#1", planner, "s0");
    const p1 = engine.ask("ask#2", planner, "new instruction");
    await flush();
    await expect(p0).resolves.toBe("r0");

    const cachedSettles = driver.eventsOfType("node-settled").filter((e) => e.cached === true);
    expect(cachedSettles).toHaveLength(1);
    expect(cachedSettles[0]).toMatchObject({ actorSeq: 0, sourceSessionId: "sess-a" });
    expect(driver.eventsOfType("node-queued")).toMatchObject([
      { instance: { siteId: "ask#2", ordinal: 1 }, actorSeq: 1 },
    ]);
    engine.askTurnEnded({ siteId: "ask#2", ordinal: 1 }, "live-1");
    await expect(p1).resolves.toBe("live-1");
    // The live settlement does not take the birth fact, nor the predecessor session: the answer is in this run's own session.
    const liveSettle = driver.eventsOfType("node-settled").find((e) => e.instance.siteId === "ask#2");
    expect(liveSettle).toEqual({
      type: "node-settled",
      instance: { siteId: "ask#2", ordinal: 1 },
      outcome: "ok",
    });
  });
});

describe("Import Cache - Divergence", () => {
  it("Disagreement midway: If the hit prefix is ​​saved, if the difference hits the full live, the suffix will not be checked even if the hash matches.", async () => {
    // The instructions for entries[1] differ from the new script ("old instructions" vs "s1") → seq 1 diverge;
    // entries[2] **intentionally** has the same hash as the seq 2 instruction of the new script, which is used to prove the difference without checking the cache.
    const cache = cacheOf([
      ["planner", candidate([entry("s0", "r0", 4), entry("old instruction", "r1", 9), entry("s2", "r2", 14)])],
    ]);
    const { engine, driver, journal } = setup({ importedCache: cache });

    const planner = engine.createActor("actor#1", "planner");
    const p0 = engine.ask("ask#1", planner, "s0");
    const p1 = engine.ask("ask#2", planner, "s1");
    const p2 = engine.ask("ask#3", planner, "s2");
    await flush();

    await expect(p0).resolves.toBe("r0");
    expect(journal.getNode(RUN, "ask#1", 1)).toMatchObject({ status: "completed", result: "r0" });

    // Sessions are truncated by the last consumed entry: seq 1 divergence ⇒ copied transcript = complete exchange of seq 0.
    expect(driver.sessionCreations).toHaveLength(1);
    expect(driver.sessionSeeds[0]).toEqual({
      sourceSessionId: "sess-a",
      messageCount: 4,
      resolvedModel: "acme/glm-5.3",
    });

    // Actor serialization: The two asks after the divergence are distributed live in turn, and the second one will never eat entries[2].
    expect(driver.startAskCount()).toBe(1);
    expect(driver.startAsks[0]?.instance.siteId).toBe("ask#2");
    engine.askTurnEnded({ siteId: "ask#2", ordinal: 1 }, "live-1");
    await flush();
    await expect(p1).resolves.toBe("live-1");

    expect(driver.startAskCount()).toBe(2);
    expect(driver.startAsks[1]?.instance.siteId).toBe("ask#3");
    engine.askTurnEnded({ siteId: "ask#3", ordinal: 1 }, "live-2");
    await expect(p2).resolves.toBe("live-2");
    expect(journal.getNode(RUN, "ask#3", 1)?.result).toBe("live-2");
    // Only seq 0 is a cache hit.
    expect(driver.eventsOfType("node-settled").filter((e) => e.cached === true)).toHaveLength(1);
  });

  it("Out-of-bounds expansion: newly added ask after the import entries are exhausted is converted to live, and the seed boundary is the last one", async () => {
    const cache = cacheOf([["planner", candidate([entry("s0", "r0", 7)])]]);
    const { engine, driver } = setup({ importedCache: cache });

    const planner = engine.createActor("actor#1", "planner");
    const p0 = engine.ask("ask#1", planner, "s0");
    const p1 = engine.ask("ask#2", planner, "s1");
    await flush();

    await expect(p0).resolves.toBe("r0");
    expect(driver.startAskCount()).toBe(1);
    expect(driver.startAsks[0]?.instance.siteId).toBe("ask#2");
    expect(driver.sessionSeeds[0]).toEqual({
      sourceSessionId: "sess-a",
      messageCount: 7,
      resolvedModel: "acme/glm-5.3",
    });

    engine.askTurnEnded({ siteId: "ask#2", ordinal: 1 }, "live");
    await expect(p1).resolves.toBe("live");
  });
});

describe("Import cache - actor attachment", () => {
  it("persona inconsistent = brand new actor: no candidate attached, full live, session created without seed", async () => {
    const cache = cacheOf([
      ["planner", candidate([entry("s0", "r0", 4)], { persona: { name: "planner", system: "old prompt" } })],
    ]);
    const { engine, driver } = setup({ importedCache: cache });

    const planner = engine.createActor("actor#1", "planner", "new prompt");
    const p0 = engine.ask("ask#1", planner, "s0");
    await flush();

    expect(driver.startAskCount()).toBe(1);
    expect(driver.sessionCreations).toHaveLength(1);
    expect(driver.sessionSeeds[0]).toBeUndefined();
    expect(driver.eventsOfType("node-settled").filter((e) => e.cached === true)).toHaveLength(0);

    engine.askTurnEnded({ siteId: "ask#1", ordinal: 1 }, "live");
    await expect(p0).resolves.toBe("live");
  });

  it("Persona comparisons are normalized: absent members have the same value as explicit undefined", async () => {
    const persona: PersonaSpec = { name: "planner", system: undefined };
    const cache = cacheOf([["planner", candidate([entry("s0", "r0", 4)], { persona })]]);
    const { engine, driver } = setup({ importedCache: cache });

    const planner = engine.createActor("actor#1", "planner");
    await expect(engine.ask("ask#1", planner, "s0")).resolves.toBe("r0");
    expect(driver.startAskCount()).toBe(0);
  });

  // docs/dynamic-workflow/authoring.md "Choosing a model per subagent": The model is not part of the cached identity.
  it("Only the model of persona is changed: it is still attached and hit; the persistent persona has a new model name", async () => {
    const cache = cacheOf([
      [
        "planner",
        candidate([entry("s0", "r0", 4)], {
          persona: { name: "planner", system: "You are responsible for planning.", model: "GLM-5.3" },
        }),
      ],
    ]);
    const { engine, driver, journal } = setup({ importedCache: cache });

    const planner = engine.createActor("actor#1", "planner", {
      system: "You are responsible for planning.",
      model: "GLM-5.3-Flash",
    });
    await expect(engine.ask("ask#1", planner, "s0")).resolves.toBe("r0");
    expect(driver.startAskCount()).toBe(0);
    expect(journal.getActor(RUN, "actor#1", 1)?.persona).toEqual({
      name: "planner",
      system: "You are responsible for planning.",
      model: "GLM-5.3-Flash",
    });
  });

  it("Even if the model is created from scratch, the attachment will not be dismantled; if the system changes, it will still be dismantled.", async () => {
    const cache = cacheOf([
      ["planner", candidate([entry("s0", "r0", 4)], { persona: { name: "planner" } })],
      ["judge", candidate([entry("j0", "v0", 4)], { persona: { name: "judge", system: "old" } })],
    ]);
    const { engine, driver } = setup({ importedCache: cache });

    const planner = engine.createActor("actor#1", "planner", { model: "GLM-5.3-Flash" });
    const judge = engine.createActor("actor#2", "judge", { system: "new", model: "GLM-5.3-Flash" });
    await expect(engine.ask("ask#1", planner, "s0")).resolves.toBe("r0");
    const live = engine.ask("ask#2", judge, "j0");
    await flush();
    expect(driver.startAskCount()).toBe(1);
    engine.askTurnEnded({ siteId: "ask#2", ordinal: 1 }, "live");
    await expect(live).resolves.toBe("live");
  });

  it("Anonymous actors are never attached (the name is the cache identity key)", async () => {
    const cache = cacheOf([["planner", candidate([entry("s0", "r0", 4)])]]);
    const { engine, driver } = setup({ importedCache: cache });

    const anon = engine.createActor("actor#1");
    const p0 = engine.ask("ask#1", anon, "s0");
    await flush();

    expect(driver.startAskCount()).toBe(1);
    expect(driver.sessionSeeds[0]).toBeUndefined();
    engine.askTurnEnded({ siteId: "ask#1", ordinal: 1 }, "live");
    await expect(p0).resolves.toBe("live");
  });
});

describe("Import cache — world node", () => {
  it("Same as the nth occurrence of {op,args} for the nth item; exhaustion or parameter change means live", async () => {
    const cache = cacheOf(
      [],
      [
        [
          worldKey("grep", ["x"]),
          [worldEntry("grep", ["x"], "first time"), worldEntry("grep", ["x"], "second time")],
        ],
      ],
    );
    const { engine, driver } = setup({ importedCache: cache });

    await expect(engine.worldRead("world#1", "grep", ["x"])).resolves.toBe("first time");
    await expect(engine.worldRead("world#1", "grep", ["x"])).resolves.toBe("second time");
    expect(driver.worldReads).toHaveLength(0);

    // Queue exhausted → live.
    const third = engine.worldRead("world#1", "grep", ["x"]);
    expect(driver.worldReads).toHaveLength(1);
    driver.worldReads[0]?.deferred.resolve("fresh read");
    await expect(third).resolves.toBe("fresh read");

    // Parameter change → different content keys → live.
    const other = engine.worldRead("world#2", "grep", ["y"]);
    expect(driver.worldReads).toHaveLength(2);
    driver.worldReads[1]?.deferred.resolve("y result");
    await expect(other).resolves.toBe("y result");
  });

  it("World-run will never hit executeWorldRead (the effect is not replayed silently), and the line kind is world-run", async () => {
    const cache = cacheOf(
      [],
      [[worldKey("run", ["deploy.sh"]), [worldEntry("run", ["deploy.sh"], { exitCode: 0 })]]],
    );
    const { engine, driver, journal } = setup({ importedCache: cache });

    await expect(engine.worldRead("world#1", "run", ["deploy.sh"])).resolves.toEqual({ exitCode: 0 });
    expect(driver.worldReads).toHaveLength(0);
    expect(journal.getNode(RUN, "world#1", 1)).toMatchObject({
      kind: "world-run",
      status: "completed",
      inputHash: worldKey("run", ["deploy.sh"]),
      result: { exitCode: 0 },
    });
  });
});

describe("Import cache — opts of world.run belongs to the content key", () => {
  it("Only change opts.output, which is the new node: the predecessor's record and live execution are not hit, and the input of the journal brings new opts.", async () => {
    // The precursor is run in full mode (the result is the full text); if it still hits after being revised to discard, the script will get the full text and
    // The journal line claims discard - the same result in both shapes. Opts enters inputHash to ensure that the new node is the new node.
    const fullArgs = ["pnpm", ["test"]];
    const discardArgs = ["pnpm", ["test"], { output: "discard" }];
    const cache = cacheOf(
      [],
      [[worldKey("run", fullArgs), [worldEntry("run", fullArgs, { exitCode: 0, stdout: "full text" })]]],
    );
    const { engine, driver, journal } = setup({ importedCache: cache });

    expect(worldKey("run", discardArgs)).not.toBe(worldKey("run", fullArgs));
    expect(worldKey("run", ["pnpm", ["test"], { output: { tail: 64 } }])).not.toBe(
      worldKey("run", ["pnpm", ["test"], { output: { tail: 65 } }]),
    );

    const run = engine.worldRead("world#1", "run", discardArgs);
    expect(driver.worldReads).toHaveLength(1);
    driver.worldReads[0]?.deferred.resolve({ exitCode: 0, stdout: "", stderr: "" });
    await expect(run).resolves.toEqual({ exitCode: 0, stdout: "", stderr: "" });
    expect(journal.getNode(RUN, "world#1", 1)).toMatchObject({
      kind: "world-run",
      inputHash: worldKey("run", discardArgs),
      input: { op: "run", args: discardArgs },
    });
  });
});

describe("Import cache — divergent rebuild of resume after crash", () => {
  it("According to the journal line by seq, the divergence points are re-recommended: the actors that have been diverged originally will not be accidentally hit by the suffix hash.", async () => {
    // Revise the original execution of run: seq 0 hits the import, seq 1 diverges (the command is different from entries[1]) and then all lives.
    // All three lines have been completed and dropped into the library, and then the process disappeared. The cache is rebuilt by the entire table when resume - if the differences are not re-pushed,
    // The following entries[3] has the same hash as the new ask of seq 3, which will incorrectly import an irrelevant history back.
    const journal = new InMemoryJournalStore();
    journal.createRun({
      runId: RUN,
      caps: { maxConcurrency: 16 },
      spentTokens: 0,
      status: "running",
      resumedFrom: "run-a",
    });
    const recordedAsk = (siteId: string, seq: number, instructions: string): NodeRecord => ({
      runId: RUN,
      siteId,
      ordinal: 1,
      kind: "ask",
      actorSiteId: "actor#1",
      actorOrdinal: 1,
      actorSeq: seq,
      inputHash: inputHash(instructions),
      status: "completed",
      result: `journal-${seq}`,
    });
    journal.putNode(recordedAsk("ask#1", 0, "s0"));
    journal.putNode(recordedAsk("ask#2", 1, "s1"));
    journal.putNode(recordedAsk("ask#3", 2, "s2"));

    const cache = cacheOf([
      [
        "planner",
        candidate([
          entry("s0", "r0", 4),
          entry("old instruction different from the new script", "r1", 9),
          entry("s2", "r2", 14),
          entry("s3", "r3", 19),
        ]),
      ],
    ]);
    const { engine, driver } = setup({ journal, importedCache: cache });

    const planner = engine.createActor("actor#1", "planner");
    const p0 = engine.ask("ask#1", planner, "s0");
    const p1 = engine.ask("ask#2", planner, "s1");
    const p2 = engine.ask("ask#3", planner, "s2");
    const p3 = engine.ask("ask#4", planner, "s3");
    await flush();

    // Three lines of replay short-circuit (the result comes from the journal, not the imported entry).
    await expect(p0).resolves.toBe("journal-0");
    await expect(p1).resolves.toBe("journal-1");
    await expect(p2).resolves.toBe("journal-2");

    // Replay settlement also replays the birth fact. The row of seq 0 was originally an import hit, and the exchange was only in the predecessor's session;
    // Since seq 1, the original time has been diverged, the live run has been run, and this run's own session holds them (the seed has been copied into the prefix).
    expect(
      driver
        .eventsOfType("node-settled")
        .filter((e) => e.cached === true)
        .map((e) => ({ seq: e.actorSeq, actor: e.actor, kind: e.kind, source: e.sourceSessionId })),
    ).toEqual([
      { seq: 0, actor: { siteId: "actor#1", ordinal: 1 }, kind: "ask", source: "sess-a" },
      { seq: 1, actor: { siteId: "actor#1", ordinal: 1 }, kind: "ask", source: undefined },
      { seq: 2, actor: { siteId: "actor#1", ordinal: 1 }, kind: "ask", source: undefined },
    ]);

    // Key assertion: seq 3 has the same hash as entries[3], but the original hashed in seq 1 → must live.
    expect(driver.startAskCount()).toBe(1);
    expect(driver.startAsks[0]?.instance.siteId).toBe("ask#4");
    // The consumption count only goes up to seq 0 (the boundary of entries[0]), and the seed is truncated accordingly.
    expect(driver.sessionSeeds[0]).toEqual({
      sourceSessionId: "sess-a",
      messageCount: 4,
      resolvedModel: "acme/glm-5.3",
    });

    engine.askTurnEnded({ siteId: "ask#4", ordinal: 1 }, "live-3");
    await expect(p3).resolves.toBe("live-3");
  });
});

describe("Import cache — off (before first write, not first live ask)", () => {
  const NPM_TEST = ["npm", ["test"]];
  const README = ["README.md"];
  // Pure entry: only answering, not touching the outside world (protocol tools such as `submit_result` are counted in toolCalls, not worldToolCalls).
  const PURE: AskStats = { tokens: 10, toolCalls: 1, turns: 1, worldToolCalls: 0 };
  // Entries that have touched the outside world: read files/ran commands, even if the hash is the same after closing the door, it will no longer hit.
  const TOOLED: AskStats = { tokens: 10, toolCalls: 3, turns: 1, worldToolCalls: 2 };

  /** Four subagents + two world record predecessor tables. planner/summarizer is pure ask; fixer/reviewer has tools. */
  function closingCache(): ImportedRunCache {
    return cacheOf(
      [
        ["planner", candidate([entry("plan", "r-plan", 4, PURE)])],
        [
          "fixer",
          candidate([entry("old repair instruction", "r-old-fix", 5, TOOLED)], { persona: { name: "fixer" } }),
        ],
        [
          "reviewer",
          candidate(
            [entry("review-1", "r-review-1", 6, TOOLED), entry("review-2", "r-review-2", 11, TOOLED)],
            { persona: { name: "reviewer" } },
          ),
        ],
        [
          "summarizer",
          candidate([entry("summarize", "r-sum", 7, PURE), entry("summarize-2", "r-sum-2", 9, PURE)], {
            persona: { name: "summarizer" },
          }),
        ],
      ],
      [
        [
          worldKey("run", NPM_TEST),
          [worldEntry("run", NPM_TEST, { exitCode: 0, round: 1 }), worldEntry("run", NPM_TEST, { exitCode: 0, round: 2 })],
        ],
        [worldKey("read", README), [worldEntry("read", README, "old readme")]],
      ],
    );
  }

  const closedEvents = (driver: FakeDriver) => driver.eventsOfType("import-cache-closed");

  it("The first missed ask in the fan-out turns live without closing the door: the brothers behind it hit as usual (two missed hits measured in 2026-09-14)", async () => {
    const { engine, driver } = setup({ importedCache: closingCache() });
    const fixer = engine.createActor("actor#2", "fixer");
    const planner = engine.createActor("actor#1", "planner");
    const reviewer = engine.createActor("actor#3", "reviewer");

    // In the same tick, the order of fixer → planner → reviewer → world-run is issued: fixer misses (the predecessor did not finish it),
    // The other three are found both inside and outside the front-wheel drive. The old rules closed the door the moment the fixer queued up, and the last three were all reruns.
    const fix = engine.ask("ask#3", fixer, "fix the parser");
    const plan = engine.ask("ask#1", planner, "plan");
    const review = engine.ask("ask#2", reviewer, "review-1");
    const test = engine.worldRead("world#1", "run", NPM_TEST);
    await flush();
    await expect(plan).resolves.toBe("r-plan");
    await expect(review).resolves.toBe("r-review-1");
    await expect(test).resolves.toEqual({ exitCode: 0, round: 1 });
    expect(driver.startAskCount()).toBe(1);
    expect(driver.startAsks[0]?.instance.siteId).toBe("ask#3");
    expect(driver.worldReads).toHaveLength(0);
    expect(closedEvents(driver)).toHaveLength(0);
    expect(driver.eventsOfType("log")).toHaveLength(0);

    engine.askTurnEnded({ siteId: "ask#3", ordinal: 1 }, "fixed");
    await expect(fix).resolves.toBe("fixed");
  });

  it("askMutating is closed: all subsequent entries with tools and world nodes are live, pure ask still hits; exactly one import-cache-closed", async () => {
    const { engine, driver } = setup({ importedCache: closingCache() });
    const fixer = engine.createActor("actor#2", "fixer");
    const reviewer = engine.createActor("actor#3", "reviewer");
    const summarizer = engine.createActor("actor#4", "summarizer");

    // Before closing: reviewer's first ask hit.
    await expect(engine.ask("ask#2", reviewer, "review-1")).resolves.toBe("r-review-1");

    // The fixer misses the transfer to live; its subagent is about to write the file - the driver reports askMutating ⇒ The door is closed, and the event calls the fixer.
    const fix = engine.ask("ask#3", fixer, "fix the parser");
    await flush();
    expect(driver.startAskCount()).toBe(1);
    expect(closedEvents(driver)).toHaveLength(0);
    engine.askMutating({ siteId: "ask#3", ordinal: 1 });
    const closed = closedEvents(driver);
    expect(closed).toHaveLength(1);
    expect(closed[0]).toMatchObject({
      instance: { siteId: "ask#3", ordinal: 1 },
      cause: "mutating-tool",
      actorName: "fixer",
    });
    // Reported again is no-op (closing monotonously).
    engine.askMutating({ siteId: "ask#3", ordinal: 1 });
    expect(closedEvents(driver)).toHaveLength(1);

    // After closing: the second record of world-run with the same hash is still in the table, but will never hit again - live execution.
    const rerun = engine.worldRead("world#1", "run", NPM_TEST);
    expect(driver.worldReads).toHaveLength(1);
    driver.worldReads[0]?.deferred.resolve({ exitCode: 1, round: "live" });
    await expect(rerun).resolves.toEqual({ exitCode: 1, round: "live" });
    // world-read is the same.
    const readme = engine.worldRead("world#2", "read", README);
    expect(driver.worldReads).toHaveLength(2);
    driver.worldReads[1]?.deferred.resolve("new readme");
    await expect(readme).resolves.toBe("new readme");

    // Reviewer has tools: the second ask has the same hash as entries[1], and it will still live after closing (it reads the rewritten warehouse);
    // The seed is truncated by the consumed prefix (bounds 6 for entries[0]), not 11 for entries[1].
    const review2 = engine.ask("ask#4", reviewer, "review-2");
    await flush();
    expect(driver.startAskCount()).toBe(2);
    expect(driver.startAsks[1]?.instance.siteId).toBe("ask#4");
    const reviewerSeed = driver.sessionSeeds[driver.sessionCreations.findIndex((ref) => ref.siteId === "actor#3")];
    expect(reviewerSeed).toEqual({ sourceSessionId: "sess-a", messageCount: 6, resolvedModel: "acme/glm-5.3" });

    // The summarizer is pure ask (toolCalls 0): both hits behind closed doors - it only relies on the command and transcription prefix, and has nothing to do with the workspace.
    await expect(engine.ask("ask#5", summarizer, "summarize")).resolves.toBe("r-sum");
    await expect(engine.ask("ask#5", summarizer, "summarize-2")).resolves.toBe("r-sum-2");
    expect(driver.startAskCount()).toBe(2);

    engine.askTurnEnded({ siteId: "ask#3", ordinal: 1 }, "fixed");
    await expect(fix).resolves.toBe("fixed");
    engine.askTurnEnded({ siteId: "ask#4", ordinal: 1 }, "reviewed");
    await expect(review2).resolves.toBe("reviewed");
    expect(closedEvents(driver)).toHaveLength(1);
  });

  it("Old entries (there is no worldToolCalls in stats) will be processed as \"touched\" after closing: conservatively converted to live", async () => {
    const legacy = cacheOf([
      ["planner", candidate([entry("plan", "r-plan", 4, { tokens: 5, toolCalls: 1, turns: 1 })])],
      ["fixer", candidate([entry("old repair instruction", "r-old-fix", 5, TOOLED)], { persona: { name: "fixer" } })],
    ]);
    const { engine, driver } = setup({ importedCache: legacy });
    const fixer = engine.createActor("actor#2", "fixer");
    const planner = engine.createActor("actor#1", "planner");
    const fix = engine.ask("ask#3", fixer, "fix the parser");
    await flush();
    engine.askMutating({ siteId: "ask#3", ordinal: 1 });

    // The planner's entry hash matches, and nothing has been written, but that version of the journal does not yet have the worldToolCalls key ⇒ and has been processed by touch.
    const plan = engine.ask("ask#1", planner, "plan");
    await flush();
    expect(driver.startAskCount()).toBe(2);
    engine.askTurnEnded({ siteId: "ask#1", ordinal: 1 }, "planned live");
    await expect(plan).resolves.toBe("planned live");
    engine.askTurnEnded({ siteId: "ask#3", ordinal: 1 }, "fixed");
    await expect(fix).resolves.toBe("fixed");
  });

  it("Once a pure actor chain is turned live after closing, the suffix will no longer be hit even if it is a pure entry (the transcription is different)", async () => {
    const { engine, driver } = setup({ importedCache: closingCache() });
    const fixer = engine.createActor("actor#2", "fixer");
    const summarizer = engine.createActor("actor#4", "summarizer");

    const fix = engine.ask("ask#3", fixer, "fix the parser");
    await flush();
    engine.askMutating({ siteId: "ask#3", ordinal: 1 });

    // The first command of summarizer changed: ⇒ missed transfer live ⇒ divergence; the second command has the same hash as entries[1] and is a pure entry.
    // But its transcription prefix is ​​already the round of live, so the answer of the precursor cannot be taken.
    const sum1 = engine.ask("ask#5", summarizer, "summarize differently");
    await flush();
    expect(driver.startAskCount()).toBe(2);
    engine.askTurnEnded({ siteId: "ask#5", ordinal: 1 }, "summary");
    await expect(sum1).resolves.toBe("summary");
    const sum2 = engine.ask("ask#5", summarizer, "summarize-2");
    await flush();
    expect(driver.startAskCount()).toBe(3);
    engine.askTurnEnded({ siteId: "ask#5", ordinal: 2 }, "summary-2");
    await expect(sum2).resolves.toBe("summary-2");

    engine.askTurnEnded({ siteId: "ask#3", ordinal: 1 }, "fixed");
    await expect(fix).resolves.toBe("fixed");
  });

  it("askMutating is no-op for instances that are no longer flying: late observations do not close the door", async () => {
    const { engine, driver } = setup({ importedCache: closingCache() });
    const planner = engine.createActor("actor#1", "planner");
    // The hit ask never lived, and reporting its instance does not count.
    await expect(engine.ask("ask#1", planner, "plan")).resolves.toBe("r-plan");
    engine.askMutating({ siteId: "ask#1", ordinal: 1 });
    engine.askMutating({ siteId: "ask#9", ordinal: 1 });
    expect(closedEvents(driver)).toHaveLength(0);
    await expect(engine.worldRead("world#1", "run", NPM_TEST)).resolves.toEqual({ exitCode: 0, round: 1 });
  });

  it("Live's world-run is a write: close before dispatch; live's world-read is not closed", async () => {
    const { engine, driver } = setup({ importedCache: closingCache() });
    const summarizer = engine.createActor("actor#4", "summarizer");
    const reviewer = engine.createActor("actor#3", "reviewer");

    // The world-read of the new parameter is live by itself (not in the table), and then the world-read with the same hash still hits: the read does not close.
    const peek = engine.worldRead("world#4", "read", ["CHANGELOG.md"]);
    expect(driver.worldReads).toHaveLength(1);
    driver.worldReads[0]?.deferred.resolve("changelog");
    await expect(peek).resolves.toBe("changelog");
    await expect(engine.worldRead("world#2", "read", README)).resolves.toBe("old readme");
    expect(closedEvents(driver)).toHaveLength(0);

    // New hashed world-run live ⇒ close the door (event before node-queued: close the door first and then start).
    const patch = engine.worldRead("world#3", "run", ["sed", ["-i", "s/a/b/", "x.ts"]]);
    expect(driver.worldReads).toHaveLength(2);
    const closedAt = driver.events.findIndex((e) => e.type === "import-cache-closed");
    const queuedAt = driver.events.findIndex(
      (e) => e.type === "node-queued" && e.instance.siteId === "world#3",
    );
    expect(closedAt).toBeGreaterThanOrEqual(0);
    expect(closedAt).toBeLessThan(queuedAt);
    expect(closedEvents(driver)[0]).toMatchObject({ instance: { siteId: "world#3", ordinal: 1 }, cause: "world-run" });
    driver.worldReads[1]?.deferred.resolve({ exitCode: 0 });
    await expect(patch).resolves.toEqual({ exitCode: 0 });

    // After closing: the world-run records with the same hash are still in the table, but no longer hit - live; the reviewer with tools is also live; the pure summarizer still hits.
    const rerun = engine.worldRead("world#1", "run", NPM_TEST);
    expect(driver.worldReads).toHaveLength(3);
    driver.worldReads[2]?.deferred.resolve({ exitCode: 1, round: "live" });
    await expect(rerun).resolves.toEqual({ exitCode: 1, round: "live" });
    const review = engine.ask("ask#2", reviewer, "review-1");
    await flush();
    expect(driver.startAskCount()).toBe(1);
    await expect(engine.ask("ask#5", summarizer, "summarize")).resolves.toBe("r-sum");
    engine.askTurnEnded({ siteId: "ask#2", ordinal: 1 }, "reviewed");
    await expect(review).resolves.toBe("reviewed");
  });

  it("Post-crash resume: resume \"closed\" from the import-cache-closed event; the ask line that was live does not advance the consumption cursor", async () => {
    // Original execution: reviewer seq0 hit; fixer seq0 live and wrote the file (closed); reviewer seq1 and entries[1] have the same hash but because
    // Close the door and live; then the process is gone. All three lines are completed. There are two node-queued events (hits are not queued) and one is closed.
    const journal = new InMemoryJournalStore();
    journal.createRun({ runId: RUN, caps: { maxConcurrency: 16 }, spentTokens: 0, status: "running", resumedFrom: "run-a" });
    journal.putActor({ runId: RUN, siteId: "actor#2", ordinal: 1, name: "fixer", persona: { name: "fixer" } });
    journal.putActor({
      runId: RUN,
      siteId: "actor#3",
      ordinal: 1,
      name: "reviewer",
      persona: { name: "reviewer" },
    });
    const row = (siteId: string, actor: [string, number], seq: number, instructions: string): NodeRecord => ({
      runId: RUN,
      siteId,
      ordinal: 1,
      kind: "ask",
      actorSiteId: actor[0],
      actorOrdinal: actor[1],
      actorSeq: seq,
      inputHash: inputHash(instructions),
      status: "completed",
      result: `journal-${siteId}`,
    });
    journal.putNode(row("ask#2", ["actor#3", 1], 0, "review-1"));
    journal.putNode(row("ask#3", ["actor#2", 1], 0, "fix the parser"));
    journal.putNode(row("ask#4", ["actor#3", 1], 1, "review-2"));
    journal.appendEvent(RUN, {
      type: "node-queued",
      instance: { siteId: "ask#3", ordinal: 1 },
      kind: "ask",
      actor: { siteId: "actor#2", ordinal: 1 },
      actorSeq: 0,
    });
    journal.appendEvent(RUN, {
      type: "import-cache-closed",
      instance: { siteId: "ask#3", ordinal: 1 },
      cause: "mutating-tool",
      actorName: "fixer",
    });
    journal.appendEvent(RUN, {
      type: "node-queued",
      instance: { siteId: "ask#4", ordinal: 1 },
      kind: "ask",
      actor: { siteId: "actor#3", ordinal: 1 },
      actorSeq: 1,
    });

    const { engine, driver } = setup({ journal, importedCache: closingCache() });
    const fixer = engine.createActor("actor#2", "fixer");
    const reviewer = engine.createActor("actor#3", "reviewer");

    // The prefix is ​​short-circuited by journal.
    await expect(engine.ask("ask#2", reviewer, "review-1")).resolves.toBe("journal-ask#2");
    await expect(engine.ask("ask#3", fixer, "fix the parser")).resolves.toBe("journal-ask#3");
    await expect(engine.ask("ask#4", reviewer, "review-2")).resolves.toBe("journal-ask#4");
    // resume does not resend the shutdown event: it is determined to be recovered and not a new occurrence.
    expect(closedEvents(driver)).toHaveLength(0);
    // The precursor session only follows the line where the original import hit: reviewer seq0. Fixer seq0 and reviewer seq1 were both originally
    // live run (the latter even has the same hash as the imported entry), their exchange is in this run's own session.
    expect(
      driver
        .eventsOfType("node-settled")
        .filter((e) => e.cached === true)
        .map((e) => [e.instance.siteId, e.sourceSessionId]),
    ).toEqual([
      ["ask#2", "sess-a"],
      ["ask#3", undefined],
      ["ask#4", undefined],
    ]);

    // Except for prefixes: world-run in the table is no longer hit.
    const rerun = engine.worldRead("world#1", "run", NPM_TEST);
    expect(driver.worldReads).toHaveLength(1);
    driver.worldReads[0]?.deferred.resolve({ exitCode: 0, round: "live" });
    await expect(rerun).resolves.toEqual({ exitCode: 0, round: "live" });

    // reviewer's seq2 live; seed boundary = last hit before closing (6 of entries[0]),
    // It's not the row of seq1 that happens to have the same hash as entries[1] (11) - that row was originally run by live.
    const review3 = engine.ask("ask#5", reviewer, "review-3");
    await flush();
    expect(driver.startAskCount()).toBe(1);
    expect(driver.startAsks[0]?.instance.siteId).toBe("ask#5");
    expect(driver.sessionSeeds[0]).toEqual({ sourceSessionId: "sess-a", messageCount: 6, resolvedModel: "acme/glm-5.3" });
    engine.askTurnEnded({ siteId: "ask#5", ordinal: 1 }, "reviewed");
    await expect(review3).resolves.toBe("reviewed");
  });

  it("Resume after crash: only live ask, no door closing event ⇒ The door is still open, and the entries in the table are hit as usual", async () => {
    // Original time: fixer seq0 live (missed) but no files were written; the process is gone. The old rule would read this node-queued as "the door is closed".
    const journal = new InMemoryJournalStore();
    journal.createRun({ runId: RUN, caps: { maxConcurrency: 16 }, spentTokens: 0, status: "running", resumedFrom: "run-a" });
    journal.putActor({ runId: RUN, siteId: "actor#2", ordinal: 1, name: "fixer", persona: { name: "fixer" } });
    journal.putNode({
      runId: RUN,
      siteId: "ask#3",
      ordinal: 1,
      kind: "ask",
      actorSiteId: "actor#2",
      actorOrdinal: 1,
      actorSeq: 0,
      inputHash: inputHash("fix the parser"),
      status: "completed",
      result: "journal-ask#3",
    });
    journal.appendEvent(RUN, {
      type: "node-queued",
      instance: { siteId: "ask#3", ordinal: 1 },
      kind: "ask",
      actor: { siteId: "actor#2", ordinal: 1 },
      actorSeq: 0,
    });

    const { engine, driver } = setup({ journal, importedCache: closingCache() });
    const fixer = engine.createActor("actor#2", "fixer");
    const reviewer = engine.createActor("actor#3", "reviewer");
    await expect(engine.ask("ask#3", fixer, "fix the parser")).resolves.toBe("journal-ask#3");
    await expect(engine.ask("ask#2", reviewer, "review-1")).resolves.toBe("r-review-1");
    await expect(engine.worldRead("world#1", "run", NPM_TEST)).resolves.toEqual({ exitCode: 0, round: 1 });
    expect(driver.startAskCount()).toBe(0);
    expect(driver.worldReads).toHaveLength(0);
  });
});

describe("Import the cache - continue running the predecessor's Zaifei ask (docs/execution-engine.md \"How the engine consumes the cache\")", () => {
  /** The ask when the predecessor is stopped on the fly: the hash is derived from the command body, and the boundary is the number of messages in the entire session of the predecessor. */
  const inFlightOf = (instructions: string, messageBoundary: number) => ({
    inputHash: inputHash(instructions),
    messageBoundary,
  });

  const cachedSettles = (driver: FakeDriver) =>
    driver.eventsOfType("node-settled").filter((e) => e.cached === true);

  it("Same ask (hash match): seed with the entire half-time transcript, ask still running live instead of settling from cache", async () => {
    const cache = cacheOf([
      ["planner", candidate([entry("s0", "r0", 4)], { inFlight: inFlightOf("s1", 12) })],
    ]);
    const { engine, driver, journal } = setup({ importedCache: cache });

    const planner = engine.createActor("actor#1", "planner");
    await expect(engine.ask("ask#1", planner, "s0")).resolves.toBe("r0");

    const p1 = engine.ask("ask#2", planner, "s1");
    await flush();

    // The continuation is not a hit: there is no result to import, this one is still distributed.
    expect(driver.startAskCount()).toBe(1);
    expect(driver.startAsks[0]?.instance.siteId).toBe("ask#2");
    expect(cachedSettles(driver)).toHaveLength(1);
    // The seed is taken from the boundary of inFlight (12), not the 4 at the end of the prefix.
    expect(driver.sessionSeeds[0]).toEqual({
      sourceSessionId: "sess-a",
      messageCount: 12,
      resolvedModel: "acme/glm-5.3",
    });

    engine.askTurnEnded({ siteId: "ask#2", ordinal: 1 }, "live-1");
    await expect(p1).resolves.toBe("live-1");
    expect(journal.getNode(RUN, "ask#2", 1)?.result).toBe("live-1");
  });

  it("Candidates with no completed entries (entries are empty + inFlight): Fan out the first round of common shapes that are revised in flight", async () => {
    const cache = cacheOf([["planner", candidate([], { inFlight: inFlightOf("s0", 6) })]]);
    const { engine, driver } = setup({ importedCache: cache });

    const planner = engine.createActor("actor#1", "planner");
    const p0 = engine.ask("ask#1", planner, "s0");
    await flush();

    expect(driver.startAskCount()).toBe(1);
    expect(cachedSettles(driver)).toHaveLength(0);
    // There are also seeds when the consumption number is 0 - this is the watershed between continuation and "different prefix truncation".
    expect(driver.sessionSeeds[0]).toEqual({
      sourceSessionId: "sess-a",
      messageCount: 6,
      resolvedModel: "acme/glm-5.3",
    });

    engine.askTurnEnded({ siteId: "ask#1", ordinal: 1 }, "live-0");
    await expect(p0).resolves.toBe("live-0");
  });

  it("Instructions changed (hash mismatch): fall back to old behavior - prefix boundary truncation, no seed without prefix", async () => {
    const withPrefix = cacheOf([
      ["planner", candidate([entry("s0", "r0", 4)], { inFlight: inFlightOf("old second question", 12) })],
    ]);
    const first = setup({ importedCache: withPrefix });
    const planner = first.engine.createActor("actor#1", "planner");
    await expect(first.engine.ask("ask#1", planner, "s0")).resolves.toBe("r0");
    const p1 = first.engine.ask("ask#2", planner, "edited second question");
    await flush();
    expect(first.driver.sessionSeeds[0]).toEqual({
      sourceSessionId: "sess-a",
      messageCount: 4,
      resolvedModel: "acme/glm-5.3",
    });
    first.engine.askTurnEnded({ siteId: "ask#2", ordinal: 1 }, "live");
    await expect(p1).resolves.toBe("live");

    // Empty prefix + hash mismatch ⇒ Brand new session, not even a seed.
    const noPrefix = cacheOf([
      ["planner", candidate([], { inFlight: inFlightOf("old first question", 6) })],
    ]);
    const second = setup({ importedCache: noPrefix });
    const fresh = second.engine.createActor("actor#1", "planner");
    const p0 = second.engine.ask("ask#1", fresh, "edited first question");
    await flush();
    expect(second.driver.startAskCount()).toBe(1);
    expect(second.driver.sessionSeeds[0]).toBeUndefined();
    second.engine.askTurnEnded({ siteId: "ask#1", ordinal: 1 }, "live");
    await expect(p0).resolves.toBe("live");
  });

  it("The door is closed: the half-time transcript is full of pioneers’ observations of the old workspace, no more running - return to the prefix boundary", async () => {
    const cache = cacheOf([
      ["planner", candidate([entry("s0", "r0", 4)], { inFlight: inFlightOf("s1", 12) })],
      ["fixer", candidate([], { persona: { name: "fixer" } })],
    ]);
    const { engine, driver } = setup({ importedCache: cache });

    const fixer = engine.createActor("actor#2", "fixer");
    const planner = engine.createActor("actor#1", "planner");
    await expect(engine.ask("ask#1", planner, "s0")).resolves.toBe("r0");

    // fixer failed to hit live and write file ⇒ Close.
    const fix = engine.ask("ask#3", fixer, "fix the parser");
    await flush();
    engine.askMutating({ siteId: "ask#3", ordinal: 1 });
    expect(driver.eventsOfType("import-cache-closed")).toHaveLength(1);

    const p1 = engine.ask("ask#2", planner, "s1");
    await flush();
    const plannerSeed =
      driver.sessionSeeds[driver.sessionCreations.findIndex((ref) => ref.siteId === "actor#1")];
    expect(plannerSeed).toEqual({
      sourceSessionId: "sess-a",
      messageCount: 4,
      resolvedModel: "acme/glm-5.3",
    });

    engine.askTurnEnded({ siteId: "ask#2", ordinal: 1 }, "live-1");
    await expect(p1).resolves.toBe("live-1");
    engine.askTurnEnded({ siteId: "ask#3", ordinal: 1 }, "fixed");
    await expect(fix).resolves.toBe("fixed");
  });

  it("The actors diverge earlier: they are no longer on the same transcript when they reach the flying position, and they will not continue running even if the hashes match.", async () => {
    // The instructions of entries[0] are different from the new script ⇒ seq 0 is different; seq 2 is exactly the same hash as inFlight and cannot be resurrected.
    const cache = cacheOf([
      [
        "planner",
        candidate([entry("old first question", "r0", 4), entry("s1", "r1", 9)], {
          inFlight: inFlightOf("s2", 14),
        }),
      ],
    ]);
    const { engine, driver } = setup({ importedCache: cache });

    const planner = engine.createActor("actor#1", "planner");
    const p0 = engine.ask("ask#1", planner, "s0");
    const p1 = engine.ask("ask#2", planner, "s1");
    const p2 = engine.ask("ask#3", planner, "s2");
    await flush();

    expect(driver.sessionSeeds[0]).toBeUndefined();
    engine.askTurnEnded({ siteId: "ask#1", ordinal: 1 }, "live-0");
    await expect(p0).resolves.toBe("live-0");
    await flush();
    engine.askTurnEnded({ siteId: "ask#2", ordinal: 1 }, "live-1");
    await expect(p1).resolves.toBe("live-1");
    await flush();
    engine.askTurnEnded({ siteId: "ask#3", ordinal: 1 }, "live-2");
    await expect(p2).resolves.toBe("live-2");
    expect(driver.startAskCount()).toBe(3);
    expect(cachedSettles(driver)).toHaveLength(0);
  });

  describe("Post-crash resume: Accurately restore \"Was the door open at the time\" according to the sequence of events?", () => {
    /** Revise the original execution of run: seq 0 hits (real row + no node-queued), seq 1 continues running (live row + node-queued). */
    function recordedFirstLife(closeBeforeCarry: boolean): InMemoryJournalStore {
      const journal = new InMemoryJournalStore();
      journal.createRun({
        runId: RUN,
        caps: { maxConcurrency: 16 },
        spentTokens: 0,
        status: "running",
        resumedFrom: "run-a",
      });
      journal.putActor({
        runId: RUN,
        siteId: "actor#1",
        ordinal: 1,
        name: "planner",
        persona: { name: "planner" },
      });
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
        result: `journal-${seq}`,
      });
      journal.putNode({ ...row("ask#1", 0, "s0"), messageBoundary: 4 });
      journal.putNode(row("ask#2", 1, "s1"));
      if (closeBeforeCarry) {
        journal.appendEvent(RUN, {
          type: "import-cache-closed",
          instance: { siteId: "world#1", ordinal: 1 },
          cause: "world-run",
        });
      }
      journal.appendEvent(RUN, {
        type: "node-queued",
        instance: { siteId: "ask#2", ordinal: 1 },
        kind: "ask",
        actor: { siteId: "actor#1", ordinal: 1 },
        actorSeq: 1,
      });
      return journal;
    }

    const carryCache = () =>
      cacheOf([["planner", candidate([entry("s0", "r0", 4)], { inFlight: inFlightOf("s1", 12) })]]);

    it("node-queued is earlier than the shutdown event ⇒ The original run was indeed continued, resume restores the same seed", async () => {
      const { engine, driver } = setup({
        journal: recordedFirstLife(false),
        importedCache: carryCache(),
      });
      const planner = engine.createActor("actor#1", "planner");
      await expect(engine.ask("ask#1", planner, "s0")).resolves.toBe("journal-0");
      await expect(engine.ask("ask#2", planner, "s1")).resolves.toBe("journal-1");

      const p2 = engine.ask("ask#3", planner, "s2");
      await flush();
      expect(driver.startAskCount()).toBe(1);
      expect(driver.sessionSeeds[0]).toEqual({
        sourceSessionId: "sess-a",
        messageCount: 12,
        resolvedModel: "acme/glm-5.3",
      });
      engine.askTurnEnded({ siteId: "ask#3", ordinal: 1 }, "live-2");
      await expect(p2).resolves.toBe("live-2");
    });

    it("The closing event is earlier than node-queued ⇒ There is no continuation of the original run, and the resume must return to the prefix boundary (copying an extra paragraph means skewing the transcription)", async () => {
      const { engine, driver } = setup({
        journal: recordedFirstLife(true),
        importedCache: carryCache(),
      });
      const planner = engine.createActor("actor#1", "planner");
      await expect(engine.ask("ask#1", planner, "s0")).resolves.toBe("journal-0");
      await expect(engine.ask("ask#2", planner, "s1")).resolves.toBe("journal-1");

      const p2 = engine.ask("ask#3", planner, "s2");
      await flush();
      expect(driver.sessionSeeds[0]).toEqual({
        sourceSessionId: "sess-a",
        messageCount: 4,
        resolvedModel: "acme/glm-5.3",
      });
      engine.askTurnEnded({ siteId: "ask#3", ordinal: 1 }, "live-2");
      await expect(p2).resolves.toBe("live-2");
    });
  });
});

describe("Import cache — Transcribe ask that is older than this dispatch and do not remember worldToolCalls", () => {
  const TOUCHED = { tokens: 20, toolCalls: 4, turns: 2, worldToolCalls: 0 } as const;

  it("Continued ask: The stats dropped when settling are removed from worldToolCalls (the counter only counts the rounds distributed this time)", async () => {
    const cache = cacheOf([
      ["planner", candidate([], { inFlight: { inputHash: inputHash("s0"), messageBoundary: 6 } })],
    ]);
    const { engine, journal } = setup({ importedCache: cache });
    const planner = engine.createActor("actor#1", "planner");
    const p0 = engine.ask("ask#1", planner, "s0");
    await flush();

    engine.askStats({ siteId: "ask#1", ordinal: 1 }, { ...TOUCHED });
    engine.askTurnEnded({ siteId: "ask#1", ordinal: 1 }, "live-0");
    await expect(p0).resolves.toBe("live-0");

    expect(journal.getNode(RUN, "ask#1", 1)?.stats).toEqual({ tokens: 20, toolCalls: 4, turns: 2 });
  });

  it("The continued ask: the backfill of stats that arrives after settlement also removes worldToolCalls", async () => {
    const cache = cacheOf([
      ["planner", candidate([], { inFlight: { inputHash: inputHash("s0"), messageBoundary: 6 } })],
    ]);
    const { engine, journal } = setup({ importedCache: cache });
    const planner = engine.createActor("actor#1", "planner");
    const p0 = engine.ask("ask#1", planner, "s0");
    await flush();

    engine.askTurnEnded({ siteId: "ask#1", ordinal: 1 }, "live-0");
    await expect(p0).resolves.toBe("live-0");
    engine.askStats({ siteId: "ask#1", ordinal: 1 }, { ...TOUCHED });

    expect(journal.getNode(RUN, "ask#1", 1)?.stats).toEqual({ tokens: 20, toolCalls: 4, turns: 2 });
  });

  it("resume redistributes the running line: the previous round of tool calls is already included in the transcript, and worldToolCalls are also not remembered.", async () => {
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
      name: "planner",
      persona: { name: "planner" },
    });
    journal.putNode({
      runId: RUN,
      siteId: "ask#1",
      ordinal: 1,
      kind: "ask",
      actorSiteId: "actor#1",
      actorOrdinal: 1,
      actorSeq: 0,
      inputHash: inputHash("s0"),
      status: "running",
    });

    const { engine } = setup({ journal });
    const planner = engine.createActor("actor#1", "planner");
    const p0 = engine.ask("ask#1", planner, "s0");
    await flush();

    engine.askStats({ siteId: "ask#1", ordinal: 1 }, { ...TOUCHED });
    engine.askTurnEnded({ siteId: "ask#1", ordinal: 1 }, "live-0");
    await expect(p0).resolves.toBe("live-0");
    expect(journal.getNode(RUN, "ask#1", 1)?.stats).toEqual({ tokens: 20, toolCalls: 4, turns: 2 });
  });

  it("Common live ask: worldToolCalls note (purity criteria cannot be erased by this rule)", async () => {
    const { engine, journal } = setup();
    const planner = engine.createActor("actor#1", "planner");
    const p0 = engine.ask("ask#1", planner, "s0");
    await flush();

    engine.askStats({ siteId: "ask#1", ordinal: 1 }, { ...TOUCHED });
    engine.askTurnEnded({ siteId: "ask#1", ordinal: 1 }, "live-0");
    await expect(p0).resolves.toBe("live-0");
    expect(journal.getNode(RUN, "ask#1", 1)?.stats).toEqual({ ...TOUCHED });
  });
});

describe("Import cache — usage is accumulated along the lineage (docs/execution-engine.md \"Usage across the lineage\")", () => {
  it("No token is added to the hit: the predecessor's account is already in the inheritance value, and the stats of the entry are only copied to the node row; the live differences are accumulated on it.", async () => {
    const cache = cacheOf([
      [
        "planner",
        candidate([
          entry("step 1", "r1", 4, { tokens: 100, toolCalls: 0, turns: 1 }),
          entry("step 2", "r2", 9, { tokens: 100, toolCalls: 0, turns: 1 }),
        ]),
      ],
    ]);
    const { engine, driver, journal } = setup({ importedCache: cache, inheritedTokens: 500 });
    const planner = engine.createActor("actor#1", "planner");
    await expect(engine.ask("ask#1", planner, "step 1")).resolves.toBe("r1");
    // After the hit, the row value remains unchanged, and there is no second usage-updated (only the inherited value after run-started).
    expect(journal.getRun(RUN)?.spentTokens).toBe(500);
    const hitStats = { tokens: 100, toolCalls: 0, turns: 1 };
    expect(journal.getNode(RUN, "ask#1", 1)?.stats).toEqual(hitStats);
    expect(driver.events.filter((event) => event.type === "usage-updated")).toEqual([
      { type: "usage-updated", spentTokens: 500 },
    ]);

    // Disagreement: The command in the second question has changed → live; its stats only accumulate above 500.
    void engine.ask("ask#2", planner, "step 2, revised").catch(() => {});
    await flush();
    expect(driver.startAskCount()).toBe(1);
    engine.askStats({ siteId: "ask#2", ordinal: 1 }, { tokens: 30, toolCalls: 0, turns: 1 });
    expect(journal.getRun(RUN)?.spentTokens).toBe(530);
    expect(driver.events.at(-1)).toEqual({ type: "usage-updated", spentTokens: 530 });
    engine.stop("user");
  });
});
