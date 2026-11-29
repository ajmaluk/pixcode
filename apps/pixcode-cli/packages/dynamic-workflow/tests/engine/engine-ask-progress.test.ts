/**
 * Two "what is it doing" facts about ask (docs/execution-engine.md "Events"/"Progress within an ask"):
 *   - `node-queued` of ask takes the beginning of the author's instructions (`instructionsHead`, ≤ 240 characters, no ellipses);
 *   - The driver's `askProgress` is recorded as `node-progress` by the engine **as is** - no scheduling changes, no dwf_node writing,
 *     And the same as usage: observations arriving after run settlement are discarded.
 * fixture pose engine-concurrency-observations.test.ts.
 */

import { describe, expect, it } from "vitest";
import {
  INSTRUCTIONS_HEAD_MAX_CHARS,
  InMemoryJournalStore,
  WorkflowEngine,
  type AskSpec,
  type InstanceRef,
} from "../../src/engine/index.js";
import { FakeDriver, flush } from "./fake-driver.js";

const RUN = "run";
const inst = (siteId: string, ordinal = 1): InstanceRef => ({ siteId, ordinal });
const untypedSpecs = (...siteIds: string[]): Map<string, AskSpec> =>
  new Map(siteIds.map((id) => [id, { typed: false } as AskSpec]));

function setup() {
  const journal = new InMemoryJournalStore();
  const driver = new FakeDriver(journal);
  const engine = new WorkflowEngine({
    runId: RUN,
    driver,
    caps: { maxConcurrency: 16 },
    askSpecs: untypedSpecs("ask#1", "ask#2"),
    validate: () => [],
  });
  return { journal, driver, engine };
}

describe("instructionsHead on node-queued", () => {
  it("Bring the short instructions as they are (remove the blanks at both ends)", async () => {
    const { engine, driver } = setup();
    const actor = engine.createActor("actor#1");
    const p = engine.ask("ask#1", actor, "  review the error paths in the auth module  ");
    await flush();
    expect(driver.eventsOfType("node-queued")[0]?.instructionsHead).toBe(
      "review the error paths in the auth module",
    );
    engine.askTurnEnded(inst("ask#1"), "done");
    await expect(p).resolves.toBe("done");
  });

  it("Long instructions are limited to the upper limit and do not add an ellipsis (the ellipsis is a matter of rendering, not the load)", async () => {
    const { engine, driver } = setup();
    const actor = engine.createActor("actor#1");
    const long = "x".repeat(INSTRUCTIONS_HEAD_MAX_CHARS + 50);
    void engine.ask("ask#1", actor, long);
    await flush();
    const head = driver.eventsOfType("node-queued")[0]?.instructionsHead;
    expect(head).toBe("x".repeat(INSTRUCTIONS_HEAD_MAX_CHARS));
    expect(head?.endsWith("…")).toBe(false);
  });

  it("The empty command makes the key absent instead of leaving an empty string (absence is honest)", async () => {
    const { engine, driver } = setup();
    const actor = engine.createActor("actor#1");
    void engine.ask("ask#1", actor, "   \n  ");
    await flush();
    expect(driver.eventsOfType("node-queued")[0]).not.toHaveProperty("instructionsHead");
  });

  it("world read 's node-queued does not take it (no author directives there to speak of)", async () => {
    const { engine, driver } = setup();
    void engine.worldRead("world#1", "files.glob", ["**/*.ts"]);
    await flush();
    const queued = driver.eventsOfType("node-queued").find((e) => e.kind !== "ask");
    expect(queued).toBeDefined();
    expect(queued).not.toHaveProperty("instructionsHead");
  });
});

describe("askProgress → node-progress (pure transparent transmission)", () => {
  it("Drop the event as is, and precede the usage-updated of the same turn", async () => {
    const { engine, driver } = setup();
    const actor = engine.createActor("actor#1");
    const p = engine.ask("ask#1", actor, "A");
    await flush();
    driver.events.length = 0;

    engine.askProgress(inst("ask#1"), {
      turn: 2,
      toolCalls: 7,
      lastTool: { name: "Read", target: "src/auth/session.ts" },
    });
    engine.askStats(inst("ask#1"), { tokens: 20, toolCalls: 7, turns: 2 });

    expect(driver.events.map((e) => e.type)).toEqual(["node-progress", "usage-updated"]);
    expect(driver.eventsOfType("node-progress")[0]).toEqual({
      type: "node-progress",
      instance: { siteId: "ask#1", ordinal: 1 },
      turn: 2,
      toolCalls: 7,
      lastTool: { name: "Read", target: "src/auth/session.ts" },
    });
    engine.askTurnEnded(inst("ask#1"), "R");
    await expect(p).resolves.toBe("R");
  });

  it("When lastTool is absent, the event is also absent.", async () => {
    const { engine, driver } = setup();
    const actor = engine.createActor("actor#1");
    void engine.ask("ask#1", actor, "A");
    await flush();
    engine.askProgress(inst("ask#1"), { turn: 1, toolCalls: 0 });
    expect(driver.eventsOfType("node-progress")[0]).not.toHaveProperty("lastTool");
  });

  it("Do not change any scheduling: do not write the dwf_node line, do not change the settlement of ask", async () => {
    const { engine, driver, journal } = setup();
    const actor = engine.createActor("actor#1");
    const p = engine.ask("ask#1", actor, "A");
    await flush();
    const before = journal.getNode(RUN, "ask#1", 1);
    engine.askProgress(inst("ask#1"), { turn: 1, toolCalls: 3 });
    expect(journal.getNode(RUN, "ask#1", 1)).toEqual(before);
    expect(driver.startAskCount()).toBe(1);
    engine.askTurnEnded(inst("ask#1"), "R");
    await expect(p).resolves.toBe("R");
    expect(journal.getNode(RUN, "ask#1", 1)?.status).toBe("completed");
  });

  it("Drop the journal and get the same one as the real-time track", async () => {
    const { engine, journal } = setup();
    const actor = engine.createActor("actor#1");
    void engine.ask("ask#1", actor, "A");
    await flush();
    engine.askProgress(inst("ask#1"), { turn: 1, toolCalls: 1, lastTool: { name: "Bash" } });
    const stored = journal
      .listEvents(RUN, { types: "all", reportItems: "all" })
      .filter((e) => e.event.type === "node-progress");
    expect(stored).toHaveLength(1);
    expect(stored[0]?.event).toMatchObject({ turn: 1, toolCalls: 1, lastTool: { name: "Bash" } });
  });

  it("Observations arriving after the run resolves are discarded (same as usage: no long tail is given to completed runs)", async () => {
    const { engine, driver } = setup();
    const actor = engine.createActor("actor#1");
    const p = engine.ask("ask#1", actor, "A");
    await flush();
    engine.askTurnEnded(inst("ask#1"), "R");
    await expect(p).resolves.toBe("R");
    engine.complete(undefined);
    driver.events.length = 0;
    engine.askProgress(inst("ask#1"), { turn: 9, toolCalls: 9 });
    expect(driver.eventsOfType("node-progress")).toHaveLength(0);
  });
});
