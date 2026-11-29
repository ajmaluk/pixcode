/**
 * The living control surface of run and its two consequences in `retuneConcurrency`
 * (docs/dynamic-workflow/concurrency.md "The control path"):
 *   - **Runs that have not been bound to the engine are always not_live, and the value is never buffered**: a `pending`, a run that the engine has not yet constructed.
 *     Accepting this command and waiting for the engine to start up again is to secretly promise one more time where the UI only promises `running` to take effect locally;
 *   - Engine first, gate behind: The Boolean value of the engine is the verdict of this command. It says that it has not been changed and the upper limit of the gate does not move at all.
 */

import { describe, expect, it } from "vitest";
import { InMemoryJournalStore } from "@pixcode/dynamic-workflow";
import { retuneRunConcurrency } from "../src/app/dynamic-workflow-run-retune.js";
import type { RunRegistryEntry } from "../src/app/dynamic-workflow-run-observation.js";
import { createWorkflowRunControl } from "../src/app/workflow-run-control.js";

const RUN = "dwfrun-control";
const DEFAULT_CONCURRENCY = 8;

/** Only remember the fake engine called; `verdict` decides whether it admits that this time it was really changed. */
function fakeEngine(verdict = true) {
  const calls: number[] = [];
  return {
    calls,
    engine: {
      setMaxConcurrency: (next: number) => {
        calls.push(next);
        return verdict;
      },
    },
  };
}

/** Only the false gate in the upper realm is noted. */
function fakeGate() {
  const limits: number[] = [];
  return { limits, gate: { setLimit: (next: number) => limits.push(next) } };
}

/** A minimal on-the-fly entry: retune read-only terminal / control / maxConcurrency three things. */
function liveEntry(control: RunRegistryEntry["control"], maxConcurrency?: number): RunRegistryEntry {
  return {
    controller: new AbortController(),
    startedAt: new Date(),
    cwd: "/tmp",
    scriptText: "",
    settlement: Promise.resolve({ status: "stopped", reason: "user" }) as never,
    ...(control === undefined ? {} : { control }),
    ...(maxConcurrency === undefined ? {} : { maxConcurrency }),
  };
}

function contextWith(entry: RunRegistryEntry) {
  const journal = new InMemoryJournalStore();
  journal.createRun({ runId: RUN, caps: { maxConcurrency: 4 }, spentTokens: 0, status: "running" });
  return { defaultConcurrency: () => DEFAULT_CONCURRENCY, journal, runs: new Map([[RUN, entry]]) };
}

describe("workflow run control", () => {
  it("The engine has not been connected yet: setMaxConcurrency returns false, the gate does not move, and the value is never buffered.", () => {
    const control = createWorkflowRunControl();
    const { gate, limits } = fakeGate();
    control.bindSeatGate(gate);

    expect(control.setMaxConcurrency(2)).toBe(false);
    expect(limits).toEqual([]);

    // The engine didn't come up until later: that order **shouldn't have** been made at this moment.
    const { calls, engine } = fakeEngine();
    control.bind(engine);
    expect(calls).toEqual([]);
    expect(limits).toEqual([]);

    // Subsequent explicit calls take effect as usual.
    expect(control.setMaxConcurrency(2)).toBe(true);
    expect(calls).toEqual([2]);
    expect(limits).toEqual([2]);
  });

  it("The upper bound of the gate is motionless when the engine says it has not changed (resolved/value has not changed)", () => {
    const control = createWorkflowRunControl();
    const { gate, limits } = fakeGate();
    const { calls, engine } = fakeEngine(false);
    control.bind(engine);
    control.bindSeatGate(gate);

    expect(control.setMaxConcurrency(2)).toBe(false);
    expect(calls).toEqual([2]);
    expect(limits).toEqual([]);
  });

  it("Assembly without gates can be modified as usual (only the scheduler is left with one execution point)", () => {
    const control = createWorkflowRunControl();
    const { calls, engine } = fakeEngine();
    control.bind(engine);
    expect(control.setMaxConcurrency(3)).toBe(true);
    expect(calls).toEqual([3]);
  });

  // `pending` and the engine has not been constructed yet: the run: port must return to not_live instead of closing it and waiting for the engine to come up.
  // The caller takes a real revision based on this - that path would have dealt with a precursor that has not yet started running.
  it("retuneConcurrency returns not_live for an unbound control surface and writes nothing.", () => {
    const control = createWorkflowRunControl();
    const entry = liveEntry(control, 4);
    const ctx = contextWith(entry);

    expect(retuneRunConcurrency(ctx, { maxConcurrency: 2, runId: RUN })).toEqual({
      ok: false,
      reason: "not_live",
      current: 4,
    });
    expect(entry.maxConcurrency).toBe(4);
    expect(ctx.journal.getRun(RUN)?.caps).toEqual({ maxConcurrency: 4 });
    expect(ctx.journal.listEvents(RUN, { types: "all", reportItems: "all" })).toEqual([]);
  });

  it("retuneConcurrency also returns not_live for old entries without control surfaces.", () => {
    const ctx = contextWith(liveEntry(undefined, 4));
    expect(retuneRunConcurrency(ctx, { maxConcurrency: 2, runId: RUN })).toEqual({
      ok: false,
      reason: "not_live",
    });
  });
});
