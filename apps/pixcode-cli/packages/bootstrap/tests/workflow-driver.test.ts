/**
 * Deterministic integration testing (phase 1.5 step 7, CI security layer): real AgentRuntime driver + scripted model, run through
 * dynamic-workflow engine ↔ real runtime submit bridge. See docs/execution-engine.md "The driver (Boundary B)" "Typed asks and `submit_result`".
 *
 * This document first establishes the smallest accept path and verifies the three-value→two-value decision mapping and submit→turn-stop; other scenarios (same as turn repair,
 * nudge, untyped, world-read) will be rolled out in subsequent describe.
 */

import { describe, expect, it, vi } from "vitest";
import { createTestAgentRuntime } from "./helpers/test-agent-runtime.js";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInMemorySessionEventStore, createSqliteSessionStore } from "@pixcode/adapters/storage";
import {
  SUBMIT_RESULT_TOOL_NAME,
  type ModelRequest,
  type SessionId,
  type SessionStorePort,
} from "@pixcode/contracts";
import { AgentRuntime } from "@pixcode/core";
import {
  inputHash,
  InMemoryJournalStore,
  refToString,
  type ActorRef,
  type ActorSessionSeed,
  type WorkflowReportSink,
} from "@pixcode/dynamic-workflow";
import { workflowActorToolPolicy } from "../src/app/workflow-actor-tools.js";
import type { ActorTranscriptStore } from "../src/app/workflow-actor-transcript.js";
import { createWorkflowEscalationRegistry } from "../src/app/workflow-escalation-registry.js";
import {
  createAgentRuntimeWorkflowDriver,
  mintActorSessionId,
} from "../src/app/workflow-driver.js";
import {
  fakeFileSystemPort,
  runDriverScript,
  unsupportedExecutionPort,
} from "./workflow-driver.helpers.js";

const RUN = "run";

describe("workflow driver — accept path", () => {
  it("bridges a valid submit through the real runtime and returns the artifact", async () => {
    const script = [
      "interface Summary { title: string; points: string[]; }",
      'const worker = agent("worker", "You summarize repos.");',
      'const s = await worker.ask<Summary>("Summarize the repo");',
      "log(`title: ${s.title}`);",
      "return s;",
    ].join("\n");

    const artifact = { title: "The Repo", points: ["a", "b"] };
    const { settlement, journal, events, modelCalls } = await runDriverScript(script, {
      caps: { maxConcurrency: 16 },
      actorScripts: {
        // Durable runtime for actor#1@1: Submits legal results on first model request.
        "actor#1@1": [{ kind: "submit", result: artifact }],
      },
    });

    // Settlement: The artifact returned by the script appears unchanged.
    expect(settlement).toEqual({ status: "completed", artifact });

    // journal: ask node completed, with actorSeq / inputHash / result / actor ownership.
    const node = journal.getNode(RUN, "ask#1", 1);
    expect(node?.status).toBe("completed");
    expect(node?.result).toEqual(artifact);
    expect(node?.actorSeq).toBe(0);
    expect(node?.inputHash).toBe(inputHash("Summarize the repo"));
    expect(node?.actorSiteId).toBe("actor#1");

    // stats come from real turn usage. The stats under the accept path arrive later than settle (the real runtime is only in turn
    // resolve (that is, the usage is not known until after submit), the engine's post-settle backfill writes it back to the settled journal node.
    expect(node?.stats?.tokens ?? 0).toBeGreaterThan(0);
    expect(node?.stats?.turns).toBeGreaterThanOrEqual(1);

    // Run-level usage is also accumulated (askStats unconditionally accumulates spentTokens) as additional coverage.
    const usageEvents = events.filter((e) => e.type === "usage-updated");
    const lastUsage = usageEvents.at(-1);
    expect(lastUsage?.type === "usage-updated" && lastUsage.spentTokens).toBeGreaterThan(0);

    // A single model request is completed (no repair, no nudge).
    expect(modelCalls["actor#1@1"]?.calls).toBe(1);

    // Event flow: run-started → actor-created → node-dispatched → node-settled(ok) → run-settled(completed).
    const types = events.map((e) => e.type);
    expect(types[0]).toBe("run-started");
    expect(types).toContain("actor-created");
    expect(types).toContain("node-dispatched");
    const settled = events.filter((e) => e.type === "node-settled");
    expect(settled.at(-1)).toMatchObject({ outcome: "ok" });
    expect(types.at(-1)).toBe("run-settled");
  });
});

const TYPED_ASK_SCRIPT = [
  "interface Summary { title: string; points: string[]; }",
  'const worker = agent("worker", "You summarize repos.");',
  'const s = await worker.ask<Summary>("Summarize the repo");',
  "return s;",
].join("\n");

describe("workflow driver — in-session repair (reject)", () => {
  it("rejects an invalid submit, retries within the same turn, then accepts", async () => {
    const valid = { title: "Repo", points: ["x"] };
    const { settlement, journal, events, modelCalls } = await runDriverScript(TYPED_ASK_SCRIPT, {
      actorScripts: {
        // Within the same turn: Illegal submission first (wrong title type, missing points) → engine reject → error tool_result
        // → Model retries within session → Submission is valid → accept.
        "actor#1@1": [
          { kind: "submit", result: { title: 42 } },
          { kind: "submit", result: valid },
        ],
      },
    });

    expect(settlement).toEqual({ status: "completed", artifact: valid });
    // repair is a real in-session tool_result retry: 2 model requests occurred in the same turn.
    expect(modelCalls["actor#1@1"]?.calls).toBe(2);
    // The engine issued a node-repairing (with violation) and finally settled (ok).
    const repairing = events.filter((e) => e.type === "node-repairing");
    expect(repairing.length).toBe(1);
    expect(journal.getNode(RUN, "ask#1", 1)?.status).toBe("completed");
  });

  it("fails the ask with ValidationFailed after the repair attempts are exhausted", async () => {
    // The upper limit of repair times is 3: the engine cancelAsk + settleFailed(ValidationFailed) after 4 illegal submissions are exhausted.
    const invalid = { kind: "submit" as const, result: { title: 1 } };
    const { settlement, journal, events } = await runDriverScript(TYPED_ASK_SCRIPT, {
      actorScripts: { "actor#1@1": [invalid, invalid, invalid, invalid] },
    });

    // ask refuses to cross Boundary A and bubbles up as the script throws an error → run fails.
    expect(settlement.status).toBe("errored");
    const node = journal.getNode(RUN, "ask#1", 1);
    expect(node?.status).toBe("failed");
    expect(node?.error?.code).toBe("ValidationFailed");
    // Exhausted after 3 repair attempts.
    expect(events.filter((e) => e.type === "node-repairing").length).toBe(3);
  });
});

describe("workflow driver — nudge", () => {
  it("nudges a turn that ended without a submit, then accepts on the fresh turn", async () => {
    const valid = { title: "Repo", points: ["x"] };
    const { settlement, events, modelCalls } = await runDriverScript(TYPED_ASK_SCRIPT, {
      actorScripts: {
        // The first turn only sends text (does not submit) → engine nudge → new turn submission is legal → accept.
        "actor#1@1": [
          { kind: "text", text: "Here is the summary." },
          { kind: "submit", result: valid },
        ],
      },
    });

    expect(settlement).toEqual({ status: "completed", artifact: valid });
    // nudge is a new executeTurn on the same persistent runtime: 2 model requests in total.
    expect(modelCalls["actor#1@1"]?.calls).toBe(2);
    expect(events.filter((e) => e.type === "node-nudged").length).toBe(1);
  });

  it("fails with ResultNotSubmitted when nudge is exhausted", async () => {
    // nudge budget 1: Two turns are not submitted → cancelAsk + settleFailed(ResultNotSubmitted).
    const { settlement, journal, events } = await runDriverScript(TYPED_ASK_SCRIPT, {
      actorScripts: {
        "actor#1@1": [
          { kind: "text", text: "no submit 1" },
          { kind: "text", text: "no submit 2" },
        ],
      },
    });

    expect(settlement.status).toBe("errored");
    const node = journal.getNode(RUN, "ask#1", 1);
    expect(node?.status).toBe("failed");
    expect(node?.error?.code).toBe("ResultNotSubmitted");
    expect(events.filter((e) => e.type === "node-nudged").length).toBe(1);
  });
});

describe("workflow driver — untyped ask", () => {
  it("settles an untyped ask from the turn's final text (no submit_result)", async () => {
    const script = [
      'const worker = agent("worker");',
      'const answer = await worker.ask("What is 2 + 2?");',
      "return answer;",
    ].join("\n");

    const { settlement, journal } = await runDriverScript(script, {
      actorScripts: { "actor#1@1": [{ kind: "text", text: "The answer is 4." }] },
    });

    expect(settlement).toEqual({ status: "completed", artifact: "The answer is 4." });
    expect(journal.getNode(RUN, "ask#1", 1)?.result).toBe("The answer is 4.");
  });

  it("guards submit_result called on an untyped ask without hanging", async () => {
    // If untyped ask is misadjusted by the model, submit_result: driver will intercept it locally and return it to rejection (not reported to the engine, not suspended),
    // The model uses plain text instead, and untyped ask is settled according to final text.
    const script = [
      'const worker = agent("worker");',
      'const answer = await worker.ask("Say hello.");',
      "return answer;",
    ].join("\n");

    const { settlement, modelCalls } = await runDriverScript(script, {
      actorScripts: {
        "actor#1@1": [
          { kind: "submit", result: { foo: "bar" } },
          { kind: "text", text: "hello there" },
        ],
      },
    });

    expect(settlement).toEqual({ status: "completed", artifact: "hello there" });
    // Interception is not suspended: submit is rejected in the first turn → the model responds with text → a total of 2 model requests.
    expect(modelCalls["actor#1@1"]?.calls).toBe(2);
  });
});

describe("workflow driver — lenient stringified submit", () => {
  it("accepts a submit whose result is a stringified JSON object and journals the parsed object", async () => {
    // Real disk discovery: The real model (GLM-5.3 via Anthropic compatible endpoint) often passes the result of submit_result into JSON
    // String instead of object. Engine schema-aware parsing (scheduler.normalizeSubmit), end-to-end should accept
    // And put the parsed object into the journal.
    const artifact = { title: "The Repo", points: ["a", "b"] };
    const { settlement, journal, modelCalls } = await runDriverScript(TYPED_ASK_SCRIPT, {
      actorScripts: {
        // result is a STRING (the JSON encoding of the object), not the object itself.
        "actor#1@1": [{ kind: "submit", result: JSON.stringify(artifact) }],
      },
    });

    expect(settlement).toEqual({ status: "completed", artifact });
    // A single model request is accepted (no repair).
    expect(modelCalls["actor#1@1"]?.calls).toBe(1);
    const node = journal.getNode(RUN, "ask#1", 1);
    expect(node?.status).toBe("completed");
    // What is dropped is the parsed object, not the original string.
    expect(node?.result).toEqual(artifact);
  });
});

describe("workflow driver — actor tool surface", () => {
  // The actor tool surface was completely ignored by the runtime factory before - the referee also got it in the real transcript
  // AskUserQuestion/CreateWorkflow. What is asserted here is the actual tool name in the model request.
  // Instead of configuration fields, because there are also core filtering and embedded-search branches stacked in the middle.
  const PROFILE_SCRIPT = (persona: string) =>
    [
      "interface Verdict { approved: boolean; }",
      `const judge = ${persona};`,
      'const v = await judge.ask<Verdict>("Approve it?");',
      "return v;",
    ].join("\n");

  /** Run a single ask typed script and get back the list of tool names for the actor's first model request. */
  async function toolNamesForPersona(persona: string): Promise<string[]> {
    const { settlement, modelCalls } = await runDriverScript(PROFILE_SCRIPT(persona), {
      actorScripts: { "actor#1@1": [{ kind: "submit", result: { approved: true } }] },
    });
    // First, make sure that ask really runs: if submit_result is filtered out in the tool, run will fail instead of giving an empty list.
    expect(settlement).toEqual({ status: "completed", artifact: { approved: true } });
    const names = modelCalls["actor#1@1"]?.toolNames[0];
    return names ?? [];
  }

  it("keeps the full working set for every actor, minus question, plan-mode and meta tools", async () => {
    const names = await toolNamesForPersona('agent("worker", "You do work.")');
    // Each actor works as usual (no tool slots starting from 2026-09-12, docs/dynamic-workflow/authoring.md).
    for (const expected of ["Bash", "Edit", "Write", SUBMIT_RESULT_TOOL_NAME]) {
      expect(names).toContain(expected);
    }
    // The sub-agent does not ask anyone: when asking for judgment, use escalate to hand it over to the main agent (docs/dynamic-workflow/launch.md
    // "Permissions inside a run"); plan approval does not belong to the subagent, CreateWorkflow will recursively submit the workflow,
    // ReadTopicResource reads the topic resource of the parent session out of bounds - all subtracted.
    for (const forbidden of [
      "AskUserQuestion",
      "EnterPlanMode",
      "ExitPlanMode",
      "CreateWorkflow",
      "ReadTopicResource",
    ]) {
      expect(names).not.toContain(forbidden);
    }
  });
});

describe("workflow driver — resume by replay", () => {
  it("short-circuits journaled nodes on resume with zero actor dispatches", async () => {
    const script = [
      "interface Verdict { approved: boolean; }",
      'const paths = await files.glob("src/**/*.ts");',
      'const v = await agent("reviewer").ask<Verdict>(`Review ${paths.length} files`);',
      "return { count: paths.length, approved: v.approved };",
    ].join("\n");

    const journal = new InMemoryJournalStore();
    const files = { glob: ["src/a.ts", "src/b.ts"] };
    const artifact = { count: 2, approved: true };

    // First run: live dispatches an ask and writes the journal.
    const first = await runDriverScript(script, {
      journal,
      files,
      actorScripts: { "actor#1@1": [{ kind: "submit", result: { approved: true } }] },
    });
    expect(first.settlement).toEqual({ status: "completed", artifact });
    expect(first.modelCalls["actor#1@1"]?.calls).toBe(1);

    // Reuse the same journal and rerun the same script: all nodes hit the journal short circuit, and the driver does not create any actor sessions.
    // (runtimeFactory is never called → modelCalls is empty), nor startAsk.
    const resumed = await runDriverScript(script, {
      journal,
      files,
      // If resume accidentally triggers live dispatch, the script will hang/fail due to lack of response - an empty script will assert "zero dispatch".
      actorScripts: {},
    });
    expect(resumed.settlement).toEqual({ status: "completed", artifact });
    expect(Object.keys(resumed.modelCalls)).toHaveLength(0);
    // Boundary C: The ask settlement event of resume carries the cached flag.
    const cachedSettles = resumed.events.filter(
      (e) => e.type === "node-settled" && e.cached === true,
    );
    expect(cachedSettles.length).toBeGreaterThan(0);
  });
});

describe("workflow driver — world reads", () => {
  it("executes glob/read via the fs port and threads results into a typed ask", async () => {
    const script = [
      "interface Verdict { approved: boolean; }",
      'const paths = await files.glob("src/**/*.ts");',
      'const first = paths[0] ?? "none";',
      "const text = await files.read(first);",
      'const v = await agent("reviewer").ask<Verdict>(`Review ${first} (${text.length} bytes)`);',
      "return { count: paths.length, first, approved: v.approved };",
    ].join("\n");

    const { settlement, journal } = await runDriverScript(script, {
      files: { glob: ["src/a.ts", "src/b.ts"], read: "export const x = 1;\n" },
      actorScripts: { "actor#1@1": [{ kind: "submit", result: { approved: true } }] },
    });

    expect(settlement).toEqual({
      status: "completed",
      artifact: { count: 2, first: "src/a.ts", approved: true },
    });
    // world-read drops into journal, with results.
    const glob = journal.getNode(RUN, "world-read#1", 1);
    expect(glob?.kind).toBe("world-read");
    expect(glob?.result).toEqual(["src/a.ts", "src/b.ts"]);
    const read = journal.getNode(RUN, "world-read#2", 1);
    expect(read?.result).toBe("export const x = 1;\n");
  });
});

describe("workflow driver — actor session ids", () => {
  /**
   * Two properties of session id (spec's Invariants: no collision, charset safe no `#`/`@`/`/`).
   *
   * sanitize is a two-step and the order is the contract: first escape the literal `_` into `__`, and then escape the characters other than `[A-Za-z0-9.-]`
   * Maps to a single `_`. Without the escaping step, `a_b` and `a#b` will collapse into the same string - this is not an illusion: it
   * "No collision" is based on the premise that "there are no underscores in the site id vocabulary", which is owned by the analyzer (not this document).
   */
  async function sessionIdsFor(runId: string): Promise<string[]> {
    const ids: string[] = [];
    await runDriverScript(['const a = await agent("w").ask("go");', "return a;"].join("\n"), {
      actorScripts: {},
      runId,
      runtimeFactory: ({ sessionId }) => {
        ids.push(sessionId);
        // Minimal stub: The driver only needs an object that can executeTurn; this use case only looks at the session id.
        return {
          close: async () => {},
          executeTurn: async () => ({ response: "ok", events: [], usage: undefined }),
        } as never;
      },
    });
    return ids;
  }

  it("Session id contains runId and does not contain # @ /", async () => {
    const ids = await sessionIdsFor("dwfrun-plain");

    expect(ids).toHaveLength(1);
    expect(ids[0]).toContain("dwfrun-plain");
    // refToString(actor) is `actor#1@1` - both characters must be collapsed.
    expect(ids[0]).not.toMatch(/[#@/]/);
  });

  it("Underscore escaping makes sanitize reversible without collision: a_b and a#b do not collapse into the same id", async () => {
    const [underscore] = await sessionIdsFor("a_b");
    const [hash] = await sessionIdsFor("a#b");

    // Under a naive whitelisting scheme these two would be equal; escaping first keeps them distinguishable.
    expect(underscore).not.toBe(hash);
    expect(underscore).toContain("a__b");
    expect(hash).toContain("a_b");
  });

  // Adversarial pairs: Every isomorphic risk of special characters in the site id vocabulary (`#`/`@`) and literal underscores.
  // Naive whitelisting (`_` is both in the whitelist and as a replacement character) will collapse each pair into the same string -
  // These three pairs are counterexamples to that plan, and are the entire reason for the existence of the escape-first step.
  it("Adversarial pairs do not collide pair by pair (actor#1 vs actor_1, etc.)", async () => {
    const pairs: readonly [string, string][] = [
      ["actor#1", "actor_1"],
      ["actor#1@2", "actor_1@2"],
      ["ask#3/2", "ask_3_2"],
    ];

    for (const [left, right] of pairs) {
      const [leftId] = await sessionIdsFor(left);
      const [rightId] = await sessionIdsFor(right);
      expect(leftId, `${left} vs ${right}`).not.toBe(rightId);
      // And both are character set safe (session id will go into URL/file path/log).
      expect(leftId).not.toMatch(/[#@/]/);
      expect(rightId).not.toMatch(/[#@/]/);
    }
  });
});

describe("workflow driver — resume session authentication", () => {
  const NOOP_SINK: WorkflowReportSink = {
    askSubmitAttempted: () => {},
    askTurnEnded: () => {},
    askProgress: () => {},
    askStats: () => {},
    askFailed: () => {},
    askWaiting: () => {},
    askExecuting: () => {},
    askMutating: () => {},
    concurrencyChanged: () => {},
    stopRun: () => {},
    runStalled: () => {},
  };

  function driverWith(journal: InMemoryJournalStore, onFactory?: () => void) {
    const makeDriver = createAgentRuntimeWorkflowDriver({
      journal,
      emit: () => {},
      escalationRegistry: createWorkflowEscalationRegistry(),
      fileSystemPort: fakeFileSystemPort({}),
      cwd: process.cwd(),
      runId: RUN,
      runtimeFactory: () => {
        onFactory?.();
        // Minimal stub: After mutual authentication is passed, the driver only needs one runtime object that can be held.
        return {
          close: async () => {},
          executeTurn: async () => ({ response: "ok", events: [], usage: undefined }),
        } as never;
      },
    });
    return makeDriver(NOOP_SINK);
  }

  it("If the sessionId recorded by the journal is inconsistent with the casting result, it will fail loudly and the runtime will not be constructed.", async () => {
    // The journal's session id is the record and the casting function is authoritative (spec's Invariants). Inconsistency between the two means
    // Casting rule drift (name change/second implementation), the consequences are that the wrong session is read in the heavy water, and the details page opens a non-existent session——
    // Far from the cause, it must fail loudly on the first step of the retrace, with a structured mismatch (identical to a hash mismatch).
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
      sessionId: "sess_drifted-scheme",
    });

    let factoryCalls = 0;
    const driver = driverWith(journal, () => factoryCalls++);
    await expect(
      driver.createActorSession({ siteId: "actor#1", ordinal: 1 }, {}),
    ).rejects.toMatchObject({
      code: "DriverError",
      mismatch: {
        expected: "sess_drifted-scheme",
        got: mintActorSessionId(RUN, { siteId: "actor#1", ordinal: 1 }),
      },
    });
    expect(factoryCalls).toBe(0);
  });

  it("Normal rehang when the journal record is consistent with the casting result (same session id)", async () => {
    const minted = mintActorSessionId(RUN, { siteId: "actor#1", ordinal: 1 });
    const journal = new InMemoryJournalStore();
    journal.createRun({
      runId: RUN,
      caps: { maxConcurrency: 16 },
      spentTokens: 0,
      status: "running",
    });
    journal.putActor({ runId: RUN, siteId: "actor#1", ordinal: 1, sessionId: minted });

    let factoryCalls = 0;
    const driver = driverWith(journal, () => factoryCalls++);
    await expect(driver.createActorSession({ siteId: "actor#1", ordinal: 1 }, {})).resolves.toEqual(
      {
        id: minted,
      },
    );
    expect(factoryCalls).toBe(1);
  });

  it("When there is no record in the journal (new actor), mutual authentication is not performed and the session is established normally.", async () => {
    const journal = new InMemoryJournalStore();
    journal.createRun({
      runId: RUN,
      caps: { maxConcurrency: 16 },
      spentTokens: 0,
      status: "running",
    });

    const driver = driverWith(journal);
    await expect(driver.createActorSession({ siteId: "actor#1", ordinal: 1 }, {})).resolves.toEqual(
      {
        id: mintActorSessionId(RUN, { siteId: "actor#1", ordinal: 1 }),
      },
    );
  });
});

// ————————————————————————————————————————————————————————————————
// driver half of amend-resume: ask boundary accounting + transcription truncation
// See the two lines "Amend-resume" and "Transcription truncation (driver)" in apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md.
//
// These two groups must go to the real library**: what is being tested is "whether the ones that were counted and copied are the same batch of messages", and the messages can only be connected to the real ones.
// The session store will really fall into the database. Using a stand-in that only returns a fixed number is equivalent to replacing the semantics being tested with a duplicate.
// ————————————————————————————————————————————————————————————————

/** One-time sqlite session store (real persistence layer), deleted after use. */
async function withSessionStore(run: (store: SessionStorePort) => Promise<void>): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "pixcode-dwf-transcript-"));
  const store = await createSqliteSessionStore({ dbPath: join(root, "session.sqlite") });
  try {
    await run(store as unknown as SessionStorePort);
  } finally {
    (store as unknown as { close(): void }).close();
    await rm(root, { force: true, recursive: true });
  }
}

/** Polling waits for a condition to be met (fire-and-forget's startAsk has no awaitable handle). */
async function waitFor(predicate: () => boolean, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error("waitFor timed out");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

const TWO_ASK_SCRIPT = [
  "interface A { text: string }",
  'const w = agent("worker", "You work.");',
  'const a = await w.ask<A>("first question");',
  'const b = await w.ask<A>("second question");',
  "return `${a.text}/${b.text}`;",
].join("\n");

const ACTOR_ONE: ActorRef = { siteId: "actor#1", ordinal: 1 };

describe("workflow driver — ask boundary accounting", () => {
  it("Write the number of messages for that actor session after each ask settles, with a larger bound for the second ask", async () => {
    await withSessionStore(async (store) => {
      const runId = "dwfrun-boundary";
      const { settlement, journal } = await runDriverScript(TWO_ASK_SCRIPT, {
        runId,
        sessionStore: store,
        actorScripts: {
          "actor#1@1": [
            { kind: "submit", result: { text: "one" } },
            { kind: "submit", result: { text: "two" } },
          ],
        },
      });
      expect(settlement).toEqual({ status: "completed", artifact: "one/two" });

      const first = journal.getNode(runId, "ask#1", 1);
      const second = journal.getNode(runId, "ask#2", 1);
      // The boundary is the length of the count from the same access plane: driver count, seed copy and core rehydration are all read
      // `sessionStore.messages`, the three calibers must be consistent, otherwise the same N will have different lengths in the eyes of two readers.
      const persisted = await store.messages({
        sessionID: mintActorSessionId(runId, ACTOR_ONE),
      });
      expect(second?.messageBoundary).toBe(persisted.length);
      expect(first?.messageBoundary).toBeGreaterThan(0);
      expect(second?.messageBoundary).toBeGreaterThan(first?.messageBoundary ?? 0);

      // Read, modify, and write (same family as stats backfill): None of the fields written by the engine are allowed to be deleted.
      expect(first).toMatchObject({
        status: "completed",
        actorSeq: 0,
        inputHash: inputHash("first question"),
        result: { text: "one" },
      });
      expect(first?.stats?.tokens).toBeGreaterThan(0);
      expect(second?.actorSeq).toBe(1);
      expect(second?.stats?.tokens).toBeGreaterThan(0);
    });
  }, 30_000);

  it("Multiple actor sessions, each with its own number (borders are not serialized)", async () => {
    await withSessionStore(async (store) => {
      const runId = "dwfrun-boundary-multi";
      const script = [
        "interface A { text: string }",
        'const a = agent("a", "You are A.");',
        'const b = agent("b", "You are B.");',
        'const one = await a.ask<A>("a-first");',
        'const other = await b.ask<A>("b-only");',
        'const two = await a.ask<A>("a-second");',
        "return `${one.text}${other.text}${two.text}`;",
      ].join("\n");
      const answer: { kind: "submit"; result: { text: string } } = {
        kind: "submit",
        result: { text: "x" },
      };
      const { settlement, journal } = await runDriverScript(script, {
        runId,
        sessionStore: store,
        actorScripts: { "actor#1@1": [answer, answer], "actor#2@1": [answer] },
      });
      expect(settlement.status).toBe("completed");

      const aFirst = journal.getNode(runId, "ask#1", 1)?.messageBoundary;
      const bOnly = journal.getNode(runId, "ask#2", 1)?.messageBoundary;
      const aSecond = journal.getNode(runId, "ask#3", 1)?.messageBoundary;
      // b is only asked once, so its boundary must stop on its own round - not grow with a.
      expect(bOnly).toBe(aFirst);
      // The first ask will also persist a date announcement, and the number of new posts for each ask is different; the boundaries are checked based on the actual number of posts in each session.
      const aPersisted = await store.messages({
        sessionID: mintActorSessionId(runId, { siteId: "actor#1", ordinal: 1 }),
      });
      expect(aSecond).toBeGreaterThan(aFirst ?? 0);
      expect(aSecond).toBe(aPersisted.length);
      const bPersisted = await store.messages({
        sessionID: mintActorSessionId(runId, { siteId: "actor#2", ordinal: 1 }),
      });
      expect(bOnly).toBe(bPersisted.length);
    });
  }, 30_000);

  it("When there is no transcription access surface, no boundary is written (the existing assembly remains unchanged)", async () => {
    const runId = "dwfrun-no-store";
    const { journal } = await runDriverScript(TWO_ASK_SCRIPT, {
      runId,
      actorScripts: {
        "actor#1@1": [
          { kind: "submit", result: { text: "one" } },
          { kind: "submit", result: { text: "two" } },
        ],
      },
    });
    // Absence means absence: do not write 0, nor write the guessed value. The price is that this run cannot be used for revision (the door on the service side will be blocked).
    expect(journal.getNode(runId, "ask#1", 1)?.messageBoundary).toBeUndefined();
    expect(journal.getNode(runId, "ask#2", 1)?.status).toBe("completed");
  }, 30_000);
});

describe("workflow driver — Transcription truncation (session seed)", () => {
  const NOOP_SINK: WorkflowReportSink = {
    askSubmitAttempted: () => {},
    askTurnEnded: () => {},
    askProgress: () => {},
    askStats: () => {},
    askFailed: () => {},
    askWaiting: () => {},
    askExecuting: () => {},
    askMutating: () => {},
    concurrencyChanged: () => {},
    stopRun: () => {},
    runStalled: () => {},
  };

  /** Run a source run, leaving behind a true transcription + its bounds accounting. */
  async function recordSourceRun(
    store: SessionStorePort,
    runId: string,
  ): Promise<{ boundaries: number[]; sessionId: SessionId }> {
    const { settlement, journal } = await runDriverScript(TWO_ASK_SCRIPT, {
      runId,
      sessionStore: store,
      actorScripts: {
        "actor#1@1": [
          { kind: "submit", result: { text: "one" } },
          { kind: "submit", result: { text: "two" } },
        ],
      },
    });
    expect(settlement.status).toBe("completed");
    return {
      boundaries: [
        journal.getNode(runId, "ask#1", 1)?.messageBoundary ?? 0,
        journal.getNode(runId, "ask#2", 1)?.messageBoundary ?? 0,
      ],
      sessionId: mintActorSessionId(runId, ACTOR_ONE),
    };
  }

  /** Transcription aspect that counts the number of writes (observation point for idempotent use cases: skipped copy = not a single write occurs). */
  function countingTranscriptStore(store: SessionStorePort): {
    store: ActorTranscriptStore;
    writes: { messages: number; parts: number };
  } {
    const writes = { messages: 0, parts: 0 };
    return {
      writes,
      store: {
        messages: (input) => store.messages(input),
        saveMessage: async (message) => {
          writes.messages++;
          await store.saveMessage(message);
        },
        savePart: async (part) => {
          writes.parts++;
          await store.savePart(part);
        },
      },
    };
  }

  /** Revised run driver: true runtime (connected to true library) + Note down the seed and model requests received by the factory. */
  function amendDriver(input: {
    journal: InMemoryJournalStore;
    runId: string;
    store: SessionStorePort;
    transcriptStore?: ActorTranscriptStore;
  }) {
    const seeds: (ActorSessionSeed | undefined)[] = [];
    const requests: ModelRequest[] = [];
    const fileSystemPort = fakeFileSystemPort({});
    const driver = createAgentRuntimeWorkflowDriver({
      journal: input.journal,
      emit: () => {},
      escalationRegistry: createWorkflowEscalationRegistry(),
      executionPort: unsupportedExecutionPort(),
      fileSystemPort,
      cwd: process.cwd(),
      runId: input.runId,
      actorTranscriptStore: input.transcriptStore ?? input.store,
      runtimeFactory: async ({ actor, persona, seed, sessionId, submitPort }) => {
        seeds.push(seed);
        const runtime = createTestAgentRuntime(
          sessionId,
          {
            systemPrompt: persona.system ?? "You are a workflow actor.",
            mode: "yolo",
            taskType: "workflow_child",
            subagents: { enabled: false },
            ...workflowActorToolPolicy(persona),
          },
          {
            eventStore: createInMemorySessionEventStore(),
            modelAdapter: {
              async generateText(request: ModelRequest) {
                requests.push(request);
                return {
                  finishReason: "stop",
                  model: "scripted",
                  providerMetadata: undefined,
                  text: "ok",
                  usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
                };
              },
            } as never,
            workflowSubmitPort: submitPort,
            fileSystemPort,
            sessionStore: input.store,
          },
        );
        // According to production (persistActorSession): the session row is dropped into the library first, and then the FK can be relied upon for replication.
        await runtime.ensureSessionPersistedForExternalActivity(
          `workflow actor ${refToString(actor)}`,
        );
        return runtime;
      },
    })(NOOP_SINK);
    return { driver, requests, seeds };
  }

  function journalFor(runId: string): InMemoryJournalStore {
    const journal = new InMemoryJournalStore();
    journal.createRun({
      runId,
      caps: { maxConcurrency: 16 },
      spentTokens: 0,
      status: "running",
    });
    return journal;
  }

  it("Copy the source session prefix into the new cast session according to the boundary, and the predecessor transcription will not change word by word.", async () => {
    await withSessionStore(async (store) => {
      const source = await recordSourceRun(store, "dwfrun-src");
      const sourceMessages = await store.messages({ sessionID: source.sessionId });
      const amendRunId = "dwfrun-amend";
      const { driver, seeds } = amendDriver({
        journal: journalFor(amendRunId),
        runId: amendRunId,
        store,
      });

      // The first ask hits the cache, the second diverges: seed = the boundary of the first ask.
      const ref = await driver.createActorSession(
        ACTOR_ONE,
        { name: "worker" },
        {
          sourceSessionId: source.sessionId,
          messageCount: source.boundaries[0]!,
          resolvedModel: "anthropic/some-model",
        },
      );

      // The new session id is minted as usual (mint rules unchanged), not the source session.
      expect(ref.id).toBe(mintActorSessionId(amendRunId, ACTOR_ONE));
      expect(ref.id).not.toBe(source.sessionId);

      const copied = await store.messages({ sessionID: ref.id as SessionId });
      expect(copied).toHaveLength(source.boundaries[0]!);
      expect(copied.map((m) => m.info.role)).toEqual(
        sourceMessages.slice(0, source.boundaries[0]!).map((m) => m.info.role),
      );
      // Each row is a copy: the id must be new, otherwise upsert will move the predecessor row into the new session.
      for (const [index, message] of copied.entries()) {
        expect(message.info.id).not.toBe(sourceMessages[index]!.info.id);
        expect(message.info.sessionID).toBe(ref.id);
        for (const part of message.parts) expect(part.sessionID).toBe(ref.id);
      }
      // Predecessor read-only: The source sessions are still the original four, one is no more and no less, and the ID remains unchanged.
      const sourceAfter = await store.messages({ sessionID: source.sessionId });
      expect(sourceAfter.map((m) => m.info.id)).toEqual(sourceMessages.map((m) => m.info.id));

      // The seed is handed over to the runtime factory as it is - the seam of pin inheritance (launch side counts pinnedModel according to it).
      expect(seeds).toEqual([
        {
          sourceSessionId: source.sessionId,
          messageCount: source.boundaries[0]!,
          resolvedModel: "anthropic/some-model",
        },
      ]);
    });
  }, 40_000);

  it("The copied transcript goes into the runtime context: the first model request after the divergence takes it with it", async () => {
    await withSessionStore(async (store) => {
      const source = await recordSourceRun(store, "dwfrun-src2");
      const amendRunId = "dwfrun-amend2";
      const { driver, requests } = amendDriver({
        journal: journalFor(amendRunId),
        runId: amendRunId,
        store,
      });

      const ref = await driver.createActorSession(
        ACTOR_ONE,
        { name: "worker" },
        {
          sourceSessionId: source.sessionId,
          messageCount: source.boundaries[0]!,
        },
      );

      // startAsk is fire-and-forget (Boundary B contract), so the observation surface is the model request itself.
      driver.startAsk(
        ref,
        { siteId: "ask#1", ordinal: 1 },
        {
          instructions: "continue from where we left off",
          typed: false,
        },
      );
      await waitFor(() => requests.length > 0);

      const conversation = JSON.stringify(requests[0]?.messages ?? []);
      // The first sentence of the source transcription must be in context - the full meaning of full-fidelity truncation.
      expect(conversation).toContain("first question");
      expect(conversation).toContain("continue from where we left off");
      // The round after the boundary is not there (truncation, not full copy).
      expect(conversation).not.toContain("second question");
    });
  }, 40_000);

  it("Idempotent: No more copying when the target session already has content (resume the same session ID after a crash)", async () => {
    await withSessionStore(async (store) => {
      const source = await recordSourceRun(store, "dwfrun-src3");
      const amendRunId = "dwfrun-amend3";
      const journal = journalFor(amendRunId);
      const seed: ActorSessionSeed = {
        sourceSessionId: source.sessionId,
        messageCount: source.boundaries[0]!,
      };

      const first = amendDriver({ journal, runId: amendRunId, store });
      const ref = await first.driver.createActorSession(ACTOR_ONE, { name: "worker" }, seed);
      const afterFirst = await store.messages({ sessionID: ref.id as SessionId });
      expect(afterFirst).toHaveLength(seed.messageCount);

      // Rehang: The session id is purely determined by (runId, actorRef), so the same one is cast the second time and has been installed in the previous life.
      // "Copied + newly produced" content. To copy it again is to double the text - so this time you must not write a word.
      journal.putActor({ ...ACTOR_ONE, runId: amendRunId, sessionId: ref.id });
      const counting = countingTranscriptStore(store);
      const second = amendDriver({
        journal,
        runId: amendRunId,
        store,
        transcriptStore: counting.store,
      });
      await second.driver.createActorSession(ACTOR_ONE, { name: "worker" }, seed);

      expect(counting.writes).toEqual({ messages: 0, parts: 0 });
      const afterSecond = await store.messages({ sessionID: ref.id as SessionId });
      expect(afterSecond.map((m) => m.info.id)).toEqual(afterFirst.map((m) => m.info.id));
    });
  }, 40_000);

  it("Source session does not exist or is shorter than bounds → structured fails loudly", async () => {
    await withSessionStore(async (store) => {
      const source = await recordSourceRun(store, "dwfrun-src4");
      const amendRunId = "dwfrun-amend4";

      const missing = amendDriver({ journal: journalFor(amendRunId), runId: amendRunId, store });
      await expect(
        missing.driver.createActorSession(
          ACTOR_ONE,
          { name: "worker" },
          {
            sourceSessionId: "sess_never-existed",
            messageCount: 2,
          },
        ),
      ).rejects.toMatchObject({ code: "DriverError", mismatch: { expected: "2", got: "0" } });

      const short = amendDriver({
        journal: journalFor("dwfrun-amend4b"),
        runId: "dwfrun-amend4b",
        store,
      });
      const tooFar = source.boundaries[1]! + 1;
      await expect(
        short.driver.createActorSession(
          ACTOR_ONE,
          { name: "worker" },
          {
            sourceSessionId: source.sessionId,
            messageCount: tooFar,
          },
        ),
      ).rejects.toMatchObject({
        code: "DriverError",
        mismatch: { expected: String(tooFar), got: String(source.boundaries[1]) },
      });
    });
  }, 40_000);

  it("no seed → brand new empty session (byte-for-byte behavior today)", async () => {
    await withSessionStore(async (store) => {
      await recordSourceRun(store, "dwfrun-src5");
      const amendRunId = "dwfrun-fresh";
      const { driver, seeds } = amendDriver({
        journal: journalFor(amendRunId),
        runId: amendRunId,
        store,
      });

      const ref = await driver.createActorSession(ACTOR_ONE, { name: "worker" });

      expect(seeds).toEqual([undefined]);
      expect(await store.messages({ sessionID: ref.id as SessionId })).toHaveLength(0);
    });
  }, 40_000);
});

// ── ask quality endnotes (docs/dynamic-workflow/authoring.md "Each ask")──
//
// Each ask directive is followed by a content specification; when typed, the schema endnote follows. Both sections are calculated in the scheduler.
// The inputHash is appended afterwards, so the cache identity remains unchanged - by the way, the inputHash in the journal is nailed to be consistent with the original instruction.
describe("workflow driver — quality epilogue on every ask", () => {
  const STANDARD = "Standard for this result:";

  it("typed ask: instructions, then the standard, then the schema epilogue", async () => {
    const valid = { title: "Repo", points: ["x"] };
    const { modelCalls } = await runDriverScript(TYPED_ASK_SCRIPT, {
      actorScripts: { "actor#1@1": [{ kind: "submit", result: valid }] },
    });
    const prompt = modelCalls["actor#1@1"]?.prompts[0] ?? "";
    const instructions = prompt.indexOf("Summarize the repo");
    const standard = prompt.indexOf(STANDARD);
    const schema = prompt.indexOf("call the `submit_result` tool to submit your final result");
    expect(instructions).toBeGreaterThanOrEqual(0);
    expect(instructions).toBeLessThan(standard);
    expect(standard).toBeLessThan(schema);
    expect(prompt).toContain("A check counts as passed only if you ran it during this ask.");
    // 2026-09-08 Postscript: The default file also requires running checks according to the ask roll call standards, and avatars do not count.
    expect(prompt).toContain("Run the check the ask names, at the scale it names.");
    expect(prompt).toContain("call `escalate` instead of inventing a value");
    // The schema has no evidence / confidence fields: the two lines do not appear.
    expect(prompt).not.toContain("`evidence` field");
    expect(prompt).not.toContain("Rate `confidence`");
  });

  it("untyped ask: instructions then the standard, no schema epilogue", async () => {
    const script = [
      'const worker = agent("worker");',
      'const answer = await worker.ask("What is 2 + 2?");',
      "return answer;",
    ].join("\n");
    const { modelCalls, settlement } = await runDriverScript(script, {
      actorScripts: { "actor#1@1": [{ kind: "text", text: "4" }] },
    });
    expect(settlement.status).toBe("completed");
    const prompt = modelCalls["actor#1@1"]?.prompts[0] ?? "";
    expect(prompt.indexOf("What is 2 + 2?")).toBeLessThan(prompt.indexOf(STANDARD));
    expect(prompt).not.toContain("submit_result");
  });

  it("names the evidence and confidence fields when the schema declares them", async () => {
    const script = [
      "interface Finding { where: string; evidence: string; confidence: number; }",
      'const worker = agent("worker");',
      'const f = await worker.ask<Finding>("Find the bug");',
      "return f;",
    ].join("\n");
    const { modelCalls } = await runDriverScript(script, {
      actorScripts: {
        "actor#1@1": [
          { kind: "submit", result: { where: "a.ts:1", evidence: "read it", confidence: 0.5 } },
        ],
      },
    });
    const prompt = modelCalls["actor#1@1"]?.prompts[0] ?? "";
    expect(prompt).toContain("Put each finding's citation in its `evidence` field.");
    expect(prompt).toContain("Rate `confidence` honestly");
  });

  it("nudge prompts carry no epilogue and the journaled inputHash ignores it", async () => {
    const valid = { title: "Repo", points: ["x"] };
    const { modelCalls, journal } = await runDriverScript(TYPED_ASK_SCRIPT, {
      actorScripts: {
        "actor#1@1": [
          { kind: "text", text: "no submit yet" },
          { kind: "submit", result: valid },
        ],
      },
    });
    const prompts = modelCalls["actor#1@1"]?.prompts ?? [];
    expect(prompts.length).toBe(2);
    expect(prompts[0]).toContain(STANDARD);
    expect(prompts[1]).not.toContain(STANDARD);
    expect(prompts[1]).toContain("You ended your turn without submitting a result.");
    // Cache identity = hash of the original instruction, independent of endnotes.
    expect(journal.getNode(RUN, "ask#1", 1)?.inputHash).toBe(inputHash("Summarize the repo"));
  });

  // docs/dynamic-workflow/transcript-and-notifications.md: The GUI needs to fold the endnotes, and the boundaries are marked by the driver——
  // It is the person who spelled this text. The boundary is dropped into the library along with the user message metadata (the full text is still in the text part, and the model history is the same as
  // Transcription copy unchanged); the entire nudge round is engine text with 0 boundaries.
  it("marks where the epilogue starts on the persisted user message; nudge is all epilogue", async () => {
    await withSessionStore(async (store) => {
      const runId = "dwfrun-epilogue-fold";
      const valid = { title: "Repo", points: ["x"] };
      await runDriverScript(TYPED_ASK_SCRIPT, {
        runId,
        sessionStore: store,
        actorScripts: {
          "actor#1@1": [
            { kind: "text", text: "no submit yet" },
            { kind: "submit", result: valid },
          ],
        },
      });
      const persisted = await store.messages({ sessionID: mintActorSessionId(runId, ACTOR_ONE) });
      // model-only contextual announcements (e.g. date)no ask Message, no epilogue mark.
      const users = persisted.filter(
        (message) =>
          message.info.role === "user" && message.info.semantics?.kind !== "system_reminder",
      );
      expect(users.length).toBe(2);
      const askText = users[0]?.parts.find((part) => part.type === "text");
      expect(askText?.type === "text" ? askText.text : "").toContain(STANDARD);
      expect(users[0]?.info.metadata?.epilogueStart).toBe("Summarize the repo".length);
      expect(users[1]?.info.metadata?.epilogueStart).toBe(0);
    });
  }, 30_000);
});

// ————————————————————————————————————————————————————————————————
// Actor runtime closing after run settlement (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md)
// The engine calls driver.dispose exactly once after run-settled; the driver runs the app to close the session for each actor runtime.
// In the same chain (closeBrowserSession), there is a session on the fly, wait for it to land and then close it.
// ————————————————————————————————————————————————————————————————

describe("workflow driver — release actor runtime after settlement", () => {
  const NOOP_SINK: WorkflowReportSink = {
    askSubmitAttempted: () => {},
    askTurnEnded: () => {},
    askProgress: () => {},
    askStats: () => {},
    askFailed: () => {},
    askWaiting: () => {},
    askExecuting: () => {},
    askMutating: () => {},
    concurrencyChanged: () => {},
    stopRun: () => {},
    runStalled: () => {},
  };

  /** Pile runtime: executeTurn rejects when abort (simulating a canceled on-the-fly turn), closeBrowserSession can be spied. */
  function stubRuntime(close: () => Promise<void> = async () => {}) {
    const closeBrowserSession = vi.fn(close);
    const executeTurn = vi.fn(
      (_input: string, _b: unknown, opts?: { abortSignal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          opts?.abortSignal?.addEventListener(
            "abort",
            () => reject(new Error("workflow ask cancelled")),
            {
              once: true,
            },
          );
        }),
    );
    return {
      closeBrowserSession,
      executeTurn,
      close: async () => {
        await Promise.allSettled(executeTurn.mock.results.map((result) => result.value));
        await closeBrowserSession();
      },
    };
  }

  function driverWith(
    runtimes: Record<string, ReturnType<typeof stubRuntime>>,
    logger?: { warn: (message: string, context?: Record<string, unknown>) => void },
  ) {
    const journal = new InMemoryJournalStore();
    journal.createRun({
      runId: RUN,
      caps: { maxConcurrency: 16 },
      spentTokens: 0,
      status: "running",
    });
    const makeDriver = createAgentRuntimeWorkflowDriver({
      journal,
      emit: () => {},
      escalationRegistry: createWorkflowEscalationRegistry(),
      fileSystemPort: fakeFileSystemPort({}),
      cwd: process.cwd(),
      runId: RUN,
      ...(logger === undefined ? {} : { logger: logger as never }),
      runtimeFactory: ({ actor }) => runtimes[refToString(actor)] as never,
    });
    return makeDriver(NOOP_SINK);
  }

  const A1: ActorRef = { siteId: "actor#1", ordinal: 1 };
  const A2: ActorRef = { siteId: "actor#2", ordinal: 1 };
  const flushMicrotasks = async () => {
    for (let i = 0; i < 8; i++) await Promise.resolve();
  };

  it("Closes when the created actor has not yet returned, waiting for late instances to be released and no longer accepting new actors", async () => {
    const factory = Promise.withResolvers<ReturnType<typeof stubRuntime>>();
    const cleanup = Promise.withResolvers<void>();
    const released = Promise.withResolvers<void>();
    const runtime = stubRuntime(async () => {
      released.resolve();
      await cleanup.promise;
    });
    let probe!: { drain(): Promise<void> };
    const driver = createAgentRuntimeWorkflowDriver({
      journal: new InMemoryJournalStore(),
      emit: () => {},
      escalationRegistry: createWorkflowEscalationRegistry(),
      fileSystemPort: fakeFileSystemPort({}),
      cwd: process.cwd(),
      runId: RUN,
      runtimeFactory: async () => (await factory.promise) as never,
      onQuiescenceProbe: (value) => {
        probe = value;
      },
    })(NOOP_SINK);
    const creating = driver.createActorSession(A1, {});
    const rejected = expect(creating).rejects.toThrow(/closed/);
    driver.dispose?.();
    let drained = false;
    const draining = probe.drain().then(() => {
      drained = true;
    });
    await flushMicrotasks();
    expect(drained).toBe(false);
    factory.resolve(runtime);
    await released.promise;
    expect(drained).toBe(false);
    cleanup.resolve();
    await rejected;
    await draining;
    expect(runtime.closeBrowserSession).toHaveBeenCalledTimes(1);
    await expect(driver.createActorSession(A2, {})).rejects.toThrow(/closed/);
  });

  it("A session without a flying turn will be closed immediately; a session with a flying turn will be closed after the turn lands.", async () => {
    const idle = stubRuntime();
    const busy = stubRuntime();
    const driver = driverWith({ "actor#1@1": idle, "actor#2@1": busy });
    await driver.createActorSession(A1, {});
    const s2 = await driver.createActorSession(A2, {});
    const instance = { siteId: "ask#1", ordinal: 1 };
    driver.startAsk(s2, instance, { instructions: "go", typed: false });
    expect(busy.executeTurn).toHaveBeenCalledTimes(1);

    // Engine settlement: first cancelAsk (abort on the fly ask), then dispose - consistent with the order of engine.cancel / complete.
    driver.cancelAsk(instance);
    driver.dispose?.();
    expect(idle.closeBrowserSession).not.toHaveBeenCalled(); // Queued via Promise.resolve().then
    await flushMicrotasks();
    expect(idle.closeBrowserSession).toHaveBeenCalledTimes(1);
    expect(busy.closeBrowserSession).toHaveBeenCalledTimes(1);
  });

  it("Do not close the runtime of the flight turn before it lands (waiting is load-related: askStats arrives after settle)", async () => {
    const busy = stubRuntime();
    // The turn of this pile does not respond to abort: simulates a turn that is still ending.
    busy.executeTurn.mockImplementation(() => new Promise(() => {}));
    const driver = driverWith({ "actor#1@1": busy });
    const s1 = await driver.createActorSession(A1, {});
    driver.startAsk(s1, { siteId: "ask#1", ordinal: 1 }, { instructions: "go", typed: false });

    driver.dispose?.();
    await flushMicrotasks();
    expect(busy.closeBrowserSession).not.toHaveBeenCalled();
  });

  it("Idempotent: dispose twice and close each runtime only once", async () => {
    const r = stubRuntime();
    const driver = driverWith({ "actor#1@1": r });
    await driver.createActorSession(A1, {});
    driver.dispose?.();
    driver.dispose?.();
    await flushMicrotasks();
    expect(r.closeBrowserSession).toHaveBeenCalledTimes(1);
  });

  it("If the shutdown fails, only warn (with sessionId), and the settlement will not be thrown due to it.", async () => {
    const r = stubRuntime(async () => {
      throw new Error("browser backend gone");
    });
    const warns: Array<{ message: string; context?: Record<string, unknown> }> = [];
    const driver = driverWith(
      { "actor#1@1": r },
      { warn: (message, context) => warns.push({ message, context }) },
    );
    await driver.createActorSession(A1, {});
    expect(() => driver.dispose?.()).not.toThrow();
    await flushMicrotasks();
    expect(warns).toHaveLength(1);
    expect(warns[0]?.context).toMatchObject({
      errorMessage: "browser backend gone",
      event: "dynamic_workflow.actor_runtime.close_failed",
      sessionId: mintActorSessionId(RUN, A1),
    });
  });

  it("Real pipeline: after run settlement, each actor runtime closes the chain exactly once, and the runtime can be recycled by GC", async () => {
    const script = [
      "interface A { text: string }",
      'const w1 = agent("w1", "You work.");',
      'const w2 = agent("w2", "You also work.");',
      'const [a, b] = await Promise.all([w1.ask<A>("first"), w2.ask<A>("second")]);',
      "return `${a.text}/${b.text}`;",
    ].join("\n");

    // The counter does not use vi.spyOn: the spy registry is at the module level and will root the spied instance, and the GC assertion will be invalidated.
    // The wrapper only hangs on the instance itself and does not reference the runtime from the outside.
    const closes = new Map<string, number>();
    const refs = new Map<string, WeakRef<object>>();
    const { settlement } = await runDriverScript(script, {
      actorScripts: {
        "actor#1@1": [{ kind: "submit", result: { text: "A" } }],
        "actor#2@1": [{ kind: "submit", result: { text: "B" } }],
      },
      onRuntimeCreated: (runtime, key) => {
        closes.set(key, 0);
        const original = runtime.closeBrowserSession.bind(runtime);
        (runtime as { closeBrowserSession: () => Promise<void> }).closeBrowserSession = () => {
          closes.set(key, (closes.get(key) ?? 0) + 1);
          return original();
        };
        refs.set(key, new WeakRef(runtime));
      },
    });
    expect(settlement).toEqual({ status: "completed", artifact: "A/B" });
    expect([...closes.keys()].sort()).toEqual(["actor#1@1", "actor#2@1"]);

    // The closing chain is run after the turn has landed (the accept path stats are later than the settle, and the end of the turn has to wait for persistence): poll and wait for it.
    await waitFor(() => [...closes.values()].every((count) => count >= 1));
    for (const [key, count] of closes) expect(count, key).toBe(1);

    // GC recyclability: After forcing full GC, no root is holding the actor runtime anymore.
    setFlagsFromString("--expose-gc");
    const gc = runInNewContext("gc") as () => void;
    for (
      let round = 0;
      round < 3 && [...refs.values()].some((ref) => ref.deref() !== undefined);
      round++
    ) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      gc();
    }
    for (const [key, ref] of refs) expect(ref.deref(), `${key} is still referenced by a root`).toBeUndefined();
  });
});
