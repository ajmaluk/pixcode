/**
 * Resume e2e: First run the script to completion and drop a journal; then use **new child process** + the same journal + a
 * "Any startAsk is considered a failure" driver rerun - it must be completed as a pure replay, with zero driver dispatch (journal hit short circuit).
 * See "Resume" and "Journal-write timing" in docs/execution-engine.md.
 */

import { describe, expect, it } from "vitest";
import { InMemoryJournalStore } from "@pixcode/dynamic-workflow";
import { runScript } from "./helpers.js";

const RUN = "run";

const SCRIPT = [
  "interface Verdict { approved: boolean; reason: string; }",
  'const paths = await files.glob("src/**/*.ts");',
  "const verdicts = await Promise.all(",
  // Element-by-element name: Each element in fan-out is a new actor. Sharing a static name will cause runtime problems.
  // DuplicateActorName (there is also a 9005 fan-out clause at compile time, see analysis/actor-names.ts).
  '  paths.map((p) => agent(`reviewer-${p}`).ask<Verdict>(`Review ${p}`)),',
  ");",
  'const lead = agent("lead");',
  "const summary = await lead.ask(`Reviewed ${paths.length} files`);",
  "return { reviewed: paths.length, summary, rejected: verdicts.filter((v) => !v.approved).length };",
].join("\n");

describe("e2e — resume by pure replay", () => {
  it("re-runs over a populated journal with a fresh child and zero driver dispatches", async () => {
    const paths = ["src/a.ts", "src/b.ts"];
    const journal = new InMemoryJournalStore();

    // The first pass: live execution, log in to journal.
    const first = await runScript(SCRIPT, {
      journal,
      worldReads: () => paths,
      asks: {
        "ask#1": ({ message }) => ({
          type: "submit",
          payload: { approved: !message.instructions.includes("src/b.ts"), reason: "r" },
        }),
        "ask#2": () => ({ type: "text", finalText: "all reviewed" }),
      },
    });
    expect(first.settlement).toEqual({
      status: "completed",
      artifact: { reviewed: 2, summary: "all reviewed", rejected: 1 },
    });
    expect(first.driver.startAskCount()).toBe(3); // 2 review + 1 summary

    // Second pass: Brand new child process + the same journal; any live effects on the driver are considered failures (should be pure replay).
    const second = await runScript(SCRIPT, {
      journal,
      worldReads: () => {
        throw new Error("resume must not trigger world-read (the journal should hit)");
      },
      onStartAsk: (instance) => {
        throw new Error(`resume must not call startAsk: ${instance.siteId}@${instance.ordinal}`);
      },
    });

    // Byte-for-byte identical artifact with zero dispatch.
    expect(second.settlement).toEqual(first.settlement);
    expect(second.driver.startAskCount()).toBe(0);
    expect(second.driver.sessionCreations).toHaveLength(0);
    // Replay hits are presented as cached settlement events.
    const cached = second.driver.eventsOfType("node-settled").filter((e) => e.cached === true);
    expect(cached.length).toBeGreaterThanOrEqual(3);
  });

  it("keeps the first run's journaled node results intact on resume", async () => {
    const journal = new InMemoryJournalStore();
    await runScript(SCRIPT, {
      journal,
      worldReads: () => ["only.ts"],
      asks: {
        "ask#1": () => ({ type: "submit", payload: { approved: true, reason: "clean" } }),
        "ask#2": () => ({ type: "text", finalText: "done" }),
      },
    });
    const node = journal.getNode(RUN, "ask#1", 1);
    expect(node?.result).toEqual({ approved: true, reason: "clean" });

    await runScript(SCRIPT, {
      journal,
      worldReads: () => {
        throw new Error("no world-read on resume");
      },
      onStartAsk: () => {
        throw new Error("no dispatch on resume");
      },
    });
    // The node results remain unchanged after resume.
    expect(journal.getNode(RUN, "ask#1", 1)?.result).toEqual({ approved: true, reason: "clean" });
  });

  it("re-dispatches the interrupted ask on a re-created actor session after a cancel", async () => {
    // The end-to-end form of the cancel & resume feature: the first trip is canceled during the execution of ask#2 (journal leaves a running record +
    // actor with sessionId), the second pass must (a) short-circuit ask#1, (b) **rebuild** the actor session through the driver,
    // (c) Re-dispatch ask#2 and run to completion. Assertion (b) is the raison d'être of this use case: registerActor if from journal
    // Short-circuit sessions, the sessions map of the production driver is empty, and redistribution on the real driver will fail with "unknown session".
    const TWO_ASKS = [
      'const worker = agent("worker");',
      'const first = await worker.ask("first task");',
      "const second = await worker.ask(`second after ${first}`);",
      "return { first, second };",
    ].join("\n");

    const journal = new InMemoryJournalStore();
    const controller = new AbortController();

    // First run: ask#1 is completed; the entire run is canceled as soon as ask#2 is dispatched.
    const first = await runScript(TWO_ASKS, {
      journal,
      signal: controller.signal,
      asks: { "ask#1": () => ({ type: "text", finalText: "R1" }) },
      onStartAsk: (instance) => {
        if (instance.siteId === "ask#2") controller.abort();
      },
    });
    expect(first.settlement).toEqual({ status: "stopped", reason: "user" });
    expect(journal.getNode(RUN, "ask#1", 1)?.status).toBe("completed");
    expect(journal.getNode(RUN, "ask#2", 1)?.status).toBe("running"); // Access record retention
    expect(journal.getActor(RUN, "actor#1", 1)?.sessionId).toBeDefined();

    // Second pass: same journal recovery.
    const second = await runScript(TWO_ASKS, {
      journal,
      asks: { "ask#2": () => ({ type: "text", finalText: "R2" }) },
      onStartAsk: (instance) => {
        if (instance.siteId !== "ask#2") {
          throw new Error(`only ask#2 may be redispatched, got ${instance.siteId}@${instance.ordinal}`);
        }
      },
    });
    expect(second.settlement).toEqual({
      status: "completed",
      artifact: { first: "R1", second: "R2" },
    });
    // ask#1 is short-circuited (zero dispatch), ask#2 is redistributed exactly once.
    expect(second.driver.startAskCount()).toBe(1);
    // The session is reconstructed by the driver - not a bare reference short-circuited from the journal.
    expect(second.driver.sessionCreations).toEqual([{ siteId: "actor#1", ordinal: 1 }]);
  });
});

/**
 * The fan-out branch is `report` after await: the ordinal of those reports are dropped into the library in **completion order**. This is end-to-end
 * The use case runs the incident on the real sandbox process - the first review goes through one round of repair, so it is settled **later** than the second one.
 * report#1@1 in the journal is the second file. resume must release hits in the recorded settlement order, otherwise the first
 * The continuation of the branch runs first, report#1@1 gets the item of the other branch, and the run dies with InputHashMismatch.
 * See docs/execution-engine.md "Replaying the settle order".
 */
describe("e2e — resume of a fan-out that reports after the join", () => {
  const FAN_OUT = [
    "interface Verdict { approved: boolean; reason: string; }",
    'const paths = await files.glob("src/**/*.ts");',
    "const verdicts = await Promise.all(",
    "  paths.map(async (p) => {",
    "    const v = await agent(`reviewer-${p}`).ask<Verdict>(`Review ${p}`);",
    "    report({ path: p, approved: v.approved });",
    "    return v;",
    "  }),",
    ");",
    "return { reviewed: verdicts.length };",
  ].join("\n");

  const PATHS = ["src/a.ts", "src/b.ts"];

  it("resumes without an InputHashMismatch and never re-reports an item", async () => {
    const journal = new InMemoryJournalStore();

    // First trip: src/a.ts first submits an answer that does not conform to the schema. It will take an extra round trip to fix it, so it will be settled later.
    // Fix that step after the real timer (delayMs) instead of just one more microtask: two ask request lines would occasionally fall
    // The two chunks of stdout of the child process are admitted by the parent process in two ticks (the measured admission interval jumps from 0.03ms to
    // 0.15ms), then the entire repair chain of a will be completed before b's request arrives. "One more round trip" no longer means "late settlement".
    // Only the true time difference can make this premise of "completion order ≠ array order" hold true under any chunk splitting.
    const first = await runScript(FAN_OUT, {
      journal,
      worldReads: () => PATHS,
      asks: {
        "ask#1": ({ message }) =>
          message.instructions.includes("src/a.ts")
            ? [
                { type: "submit", payload: { approved: true } }, // Missing reason → The engine determines the violation and requires repair
                { type: "submit", payload: { approved: true, reason: "fixed" }, delayMs: 30 },
              ]
            : { type: "submit", payload: { approved: false, reason: "nit" } },
      },
    });
    expect(first.settlement).toEqual({ status: "completed", artifact: { reviewed: 2 } });

    const reportRows = journal
      .listNodes(RUN, { kinds: "all", withResult: true })
      .filter((n) => n.kind === "report")
      .sort((a, b) => a.ordinal - b.ordinal)
      .map((n) => n.result);
    // Completion order ≠ Array order: late-settled src/a.ts comes second.
    expect(reportRows).toEqual([
      { path: "src/b.ts", approved: false },
      { path: "src/a.ts", approved: true },
    ]);

    // Second pass: Brand new child process + the same journal, zero driver effect.
    const second = await runScript(FAN_OUT, {
      journal,
      worldReads: () => {
        throw new Error("resume must not trigger world-read (the journal should hit)");
      },
      onStartAsk: (instance) => {
        throw new Error(`resume must not call startAsk: ${instance.siteId}@${instance.ordinal}`);
      },
    });

    expect(second.settlement).toEqual(first.settlement);
    expect(journal.getRun(RUN)?.failure).toBeUndefined();
    expect(second.driver.startAskCount()).toBe(0);
    // Hits are released in recorded settlement order.
    expect(
      second.driver
        .eventsOfType("node-settled")
        .filter((e) => e.cached === true)
        .map((e) => `${e.instance.siteId}@${e.instance.ordinal}`),
    ).toEqual(["world-read#1@1", "ask#1@2", "ask#1@1"]);
    // Report hits are silently skipped: none is resent, and none of the lines are moved.
    expect(second.driver.eventsOfType("report")).toEqual([]);
    expect(
      journal
        .listNodes(RUN, { kinds: "all", withResult: true })
        .filter((n) => n.kind === "report")
        .sort((a, b) => a.ordinal - b.ordinal)
        .map((n) => n.result),
    ).toEqual(reportRows);
  });
});
