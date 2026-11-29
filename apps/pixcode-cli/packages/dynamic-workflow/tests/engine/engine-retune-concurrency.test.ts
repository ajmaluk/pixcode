/**
 * Modify run's own concurrency upper bound in place (`engine.setMaxConcurrency`, docs/dynamic-workflow/concurrency.md
 * "Two bounds on a run"). What is measured here is the **first bound**: the upper bound of the scheduler's flying ask, and the unit is a subagent.
 * Process-level shared caps (units are model requests) live under the driver and have nothing to do with this document.
 *
 * The same set of fixtures as engine-concurrency-observations.test.ts, separated into separate files: the test is
 * The engine only records three observations. This test is the only concurrent **command** of the engine.
 */

import { describe, expect, it } from "vitest";
import {
  InMemoryJournalStore,
  WorkflowEngine,
  type AskSpec,
  type Caps,
  type InstanceRef,
  type RunEvent,
} from "../../src/engine/index.js";
import { FakeDriver, flush } from "./fake-driver.js";

const RUN = "run";
const inst = (siteId: string, ordinal = 1): InstanceRef => ({ siteId, ordinal });
const untypedSpecs = (...siteIds: string[]): Map<string, AskSpec> =>
  new Map(siteIds.map((id) => [id, { typed: false } as AskSpec]));

const SITES = ["ask#1", "ask#2", "ask#3"] as const;

function setup(caps: Caps, journal = new InMemoryJournalStore()) {
  const driver = new FakeDriver(journal);
  const engine = new WorkflowEngine({
    runId: RUN,
    driver,
    caps,
    askSpecs: untypedSpecs(...SITES),
    validate: () => [],
  });
  return { journal, driver, engine };
}

/**
 * One ask per actor: The scheduler serializes the same actor, so "whether it can dispatch another one" is only determined by the concurrency upper bound.
 * Return the promise for each ask (in site order).
 */
function askEachOnItsOwnActor(engine: WorkflowEngine, count: number): Array<Promise<unknown>> {
  return SITES.slice(0, count).map((siteId, i) => {
    const actor = engine.createActor(`actor#${i + 1}`);
    return engine.ask(siteId, actor, `A${i + 1}`);
  });
}

const capsEvents = (driver: FakeDriver): Array<Extract<RunEvent, { type: "run-caps-changed" }>> =>
  driver.eventsOfType("run-caps-changed");

describe("WorkflowEngine — setMaxConcurrency (change the concurrency upper bound of this run in place)", () => {
  it("Adjust it down: No new ask will be distributed, and the flying ones will run as usual.", async () => {
    const { engine, driver } = setup({ maxConcurrency: 2 });
    const [p1, p2, p3] = askEachOnItsOwnActor(engine, 3);
    await flush();
    expect(driver.startAskCount()).toBe(2);

    expect(engine.setMaxConcurrency(1)).toBe(true);
    await flush();
    // Turning down the ask will not recall the dispatched ask, nor will it dispatch one more out of thin air.
    expect(driver.startAskCount()).toBe(2);
    expect(driver.cancels).toEqual([]);

    // After one in-flight ask is settled, there is still one in-flight ⇒ The third ask in the queue shall not be released.
    engine.askTurnEnded(inst("ask#1"), "R1");
    await expect(p1).resolves.toBe("R1");
    await flush();
    expect(driver.startAskCount()).toBe(2);

    // It's its turn when it drops to 0 flying.
    engine.askTurnEnded(inst("ask#2"), "R2");
    await expect(p2).resolves.toBe("R2");
    await flush();
    expect(driver.startAskCount()).toBe(3);
    engine.askTurnEnded(inst("ask#3"), "R3");
    await expect(p3).resolves.toBe("R3");
  });

  it("Raise: Asks in the queue are dispatched immediately without waiting for the next settlement.", async () => {
    const { engine, driver } = setup({ maxConcurrency: 1 });
    const asks = askEachOnItsOwnActor(engine, 3);
    await flush();
    expect(driver.startAskCount()).toBe(1);

    expect(engine.setMaxConcurrency(3)).toBe(true);
    await flush();
    expect(driver.startAskCount()).toBe(3);

    for (const [i, site] of SITES.entries()) engine.askTurnEnded(inst(site), `R${i + 1}`);
    await expect(Promise.all(asks)).resolves.toEqual(["R1", "R2", "R3"]);
  });

  it("Record an event with two caps before and after the change, and write the new value into the journal line", () => {
    const { engine, driver, journal } = setup({ maxConcurrency: 8 });
    expect(engine.setMaxConcurrency(2)).toBe(true);

    expect(capsEvents(driver)).toEqual([
      {
        type: "run-caps-changed",
        runId: RUN,
        caps: { maxConcurrency: 2 },
        previous: { maxConcurrency: 8 },
      },
    ]);
    expect(journal.getRun(RUN)?.caps).toEqual({ maxConcurrency: 2 });
    // Only touch this column: status and usage are not within the scope of this write.
    expect(journal.getRun(RUN)?.status).toBe("running");

    // The event is also entered into the journal (the two tracks get the same event).
    const stored = journal
      .listEvents(RUN, { types: "all", reportItems: "all" })
      .filter((e) => e.event.type === "run-caps-changed");
    expect(stored).toHaveLength(1);
  });

  it("Same value: return false, no library is written and no event is sent.", () => {
    const { engine, driver, journal } = setup({ maxConcurrency: 4 });
    const eventsBefore = driver.events.length;
    expect(engine.setMaxConcurrency(4)).toBe(false);
    expect(driver.events.length).toBe(eventsBefore);
    expect(capsEvents(driver)).toEqual([]);
    expect(journal.getRun(RUN)?.caps).toEqual({ maxConcurrency: 4 });
  });

  it("run settled: returns false, does not write the library and does not send events (the caller falls back to a real amend in a race condition)", () => {
    const { engine, driver, journal } = setup({ maxConcurrency: 4 });
    engine.complete("done");
    const eventsBefore = driver.events.length;

    expect(engine.setMaxConcurrency(1)).toBe(false);
    expect(driver.events.length).toBe(eventsBefore);
    expect(capsEvents(driver)).toEqual([]);
    expect(journal.getRun(RUN)?.caps).toEqual({ maxConcurrency: 4 });
  });

  it("Non-limited value: Reject by normalization, not poison caps_max_concurrency", () => {
    const { engine, driver, journal } = setup({ maxConcurrency: 4 });
    expect(engine.setMaxConcurrency(Number.NaN)).toBe(false);
    // Clamping to [1, …] is the same as the current value, again a no-op (the real ceiling is clamped on the call side).
    expect(engine.setMaxConcurrency(0)).toBe(true);
    expect(journal.getRun(RUN)?.caps).toEqual({ maxConcurrency: 1 });
    expect(capsEvents(driver)).toHaveLength(1);
  });

  it("What resume reads is the modified value, and replay is still determined (the hit ask is zero dispatched)", async () => {
    const journal = new InMemoryJournalStore();
    const first = setup({ maxConcurrency: 8 }, journal);
    const actor = first.engine.createActor("actor#1");
    const p = first.engine.ask("ask#1", actor, "A1");
    await flush();
    expect(first.engine.setMaxConcurrency(2)).toBe(true);
    first.engine.askTurnEnded(inst("ask#1"), "R1");
    await expect(p).resolves.toBe("R1");
    first.engine.stop("user");

    // The caps of resume come from the journal line (the same read on the host side: record.caps of dynamic-workflow-run-submit).
    const resumedCaps = journal.getRun(RUN)!.caps;
    expect(resumedCaps).toEqual({ maxConcurrency: 2 });

    const second = setup(resumedCaps, journal);
    const actor2 = second.engine.createActor("actor#1");
    await expect(second.engine.ask("ask#1", actor2, "A1")).resolves.toBe("R1");
    await flush();
    // A hit is a short circuit: the extra run-caps-changed in the journal does not participate in the replay determination.
    expect(second.driver.startAskCount()).toBe(0);
    expect(second.driver.cachedSettleOrder()).toEqual(["ask#1@1"]);
    expect(second.driver.eventsOfType("run-started")[0]?.caps).toEqual({ maxConcurrency: 2 });
    expect(capsEvents(second.driver)).toEqual([]);
  });
});
