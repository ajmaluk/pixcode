/**
 * Path to failure: Errors are first-class citizens. Wall clock timeout / abort / script error / child process output corrupted NDJSON must be
 * Return it to a clear settlement and never swallow it silently. See "How the bridge settles the run" in docs/execution-engine.md
 * With apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md: script error → errored; host-side failure (timeout/crash/
 * protocol damaged) → stopped(interrupted); abort → stopped(user | model).
 */

import { describe, expect, it } from "vitest";
import { InMemoryJournalStore, WorkflowError, type Caps, type RunSettlement } from "@pixcode/dynamic-workflow";
import { runWorkflowScript } from "../src/index.js";
import { AutoDriver } from "./auto-driver.js";
import { TEST_CWD } from "./helpers.js";

interface LoweredOpts {
  timeoutMs?: number;
  signal?: AbortSignal;
  caps?: Caps;
}

async function runLowered(
  lowered: string,
  opts: LoweredOpts = {},
): Promise<{ settlement: RunSettlement; journal: InMemoryJournalStore }> {
  const journal = new InMemoryJournalStore();
  // HANG's ask never answers: the empty action string causes the driver to do nothing, and the request keeps flying.
  const driver = new AutoDriver(journal, { asks: { "ask#1": () => [] } });
  const settlement = await runWorkflowScript({
    cwd: TEST_CWD,
    lowered,
    runId: "run",
    caps: opts.caps ?? { maxConcurrency: 4 },
    askSpecs: new Map([["ask#1", { typed: false }]]),
    validate: () => [],
    makeDriver: (sink) => {
      driver.attach(sink);
      return driver;
    },
    timeoutMs: opts.timeoutMs,
    signal: opts.signal,
  });
  return { settlement, journal };
}

/**
 * Never settle sandbox (for timeout/abort): A driver never answers an ask. It is run "to live with nothing to do"
 * The only legal form of stalling is now a naked promise that will never be fulfilled. The run cell will end with ScriptStalled on the spot.
 * (tests/streams.test.ts), never wait for timeout or abort.
 */
const HANG = 'await __host.ask("ask#1", __host.createActor("actor#1", "waiter"), "wait forever");';

type Stopped = { status: "stopped"; reason: string; error?: WorkflowError };
type Errored = { status: "errored"; error: WorkflowError };

describe("failures — wall-clock timeout", () => {
  it("kills the child and stops the run as interrupted with a clear timeout error", async () => {
    const { settlement, journal } = await runLowered(HANG, { timeoutMs: 400 });
    expect(settlement.status).toBe("stopped");
    const stopped = settlement as Stopped;
    expect(stopped.reason).toBe("interrupted");
    expect(stopped.error).toBeInstanceOf(WorkflowError);
    expect(stopped.error?.code).toBe("Interrupted");
    expect(stopped.error?.message).toContain("wall-clock timeout of 400ms");
    // The engine judgment falls into the journal: stopped (interrupted) + failure_json (can be resumed), and does not pretend to be canceled by the user.
    const run = journal.getRun("run");
    expect(run?.status).toBe("stopped");
    expect(run?.stopReason).toBe("interrupted");
    expect(run?.failure?.code).toBe("Interrupted");
  });
});

describe("failures — abort signal", () => {
  it("kills the child and settles stopped(user)", async () => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 200);
    const { settlement, journal } = await runLowered(HANG, { signal: controller.signal });
    expect(settlement).toEqual({ status: "stopped", reason: "user" });
    // abort is the only true cancellation: journal remembers stopped(user) (can be resumed) without failure.
    expect(journal.getRun("run")).toMatchObject({ status: "stopped", stopReason: "user" });
    expect(journal.getRun("run")?.failure).toBeUndefined();
  });

  it('reads the initiator off the abort reason: "model" settles stopped(model)', async () => {
    const controller = new AbortController();
    setTimeout(() => controller.abort("model"), 200);
    const { settlement, journal } = await runLowered(HANG, { signal: controller.signal });
    expect(settlement).toEqual({ status: "stopped", reason: "model" });
    expect(journal.getRun("run")?.stopReason).toBe("model");
  });

  it('reads `{ superseded }` off the abort reason: settles stopped(superseded) with the successor', async () => {
    const controller = new AbortController();
    setTimeout(() => controller.abort({ superseded: "run-next" }), 200);
    const { settlement, journal } = await runLowered(HANG, { signal: controller.signal });
    expect(settlement).toEqual({ status: "stopped", reason: "superseded", supersededBy: "run-next" });
    // The successor id is the same as the reason (docs/execution-engine.md "Amend-resume").
    expect(journal.getRun("run")).toMatchObject({
      status: "stopped",
      stopReason: "superseded",
      supersededBy: "run-next",
    });
    expect(journal.getRun("run")?.failure).toBeUndefined();
  });

  // Stop the run it owns when the host App is closed (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Engine ownership" rule 2):
  // run service's close() aborts each in-flight entry with "interrupted", normalizing it to the same family as the timeout/sandbox crash
  // stopped(interrupted) + Interrupted - not stopped(user), which is read on the UI as the user pressed stop.
  it('reads "interrupted" off the abort reason: settles stopped(interrupted) with an Interrupted failure', async () => {
    const controller = new AbortController();
    setTimeout(() => controller.abort("interrupted"), 200);
    const { settlement, journal } = await runLowered(HANG, { signal: controller.signal });
    expect(settlement.status).toBe("stopped");
    const stopped = settlement as Stopped;
    expect(stopped.reason).toBe("interrupted");
    expect(stopped.error).toBeInstanceOf(WorkflowError);
    expect(stopped.error?.code).toBe("Interrupted");
    // The text names the run and the cause: the details page will interpret this line according to it the next time it is activated.
    expect(stopped.error?.message).toContain("run run was interrupted");
    expect(stopped.error?.message).toContain("the owning session closed");
    // The one written by the engine itself: resumeable stopped(interrupted) + failure_json.
    expect(journal.getRun("run")).toMatchObject({
      status: "stopped",
      stopReason: "interrupted",
    });
    expect(journal.getRun("run")?.failure?.code).toBe("Interrupted");
  });

  it("settles stopped(user) immediately when the signal is already aborted", async () => {
    const { settlement } = await runLowered(HANG, { signal: AbortSignal.abort() });
    expect(settlement).toEqual({ status: "stopped", reason: "user" });
  });
});

describe("failures — script error", () => {
  it("surfaces the script's thrown error as an errored run", async () => {
    const { settlement, journal } = await runLowered('throw new Error("boom from the script");');
    expect(settlement.status).toBe("errored");
    const error = (settlement as Errored).error;
    expect(error.code).toBe("DriverError");
    expect(error.message).toContain("boom from the script");
    expect(journal.getRun("run")?.status).toBe("errored");
    expect(journal.getRun("run")?.stopReason).toBeUndefined();
  });
});

describe("failures — malformed NDJSON from child", () => {
  it("surfaces a garbage line as interrupted rather than swallowing it", async () => {
    // In the sandbox, the cell-side transmission package __emitLine directly spits out a line of non-JSON, simulating "subprocess output corruption".
    const { settlement, journal } = await runLowered(
      '__emitLine("this is not json"); await new Promise(() => {});',
    );
    expect(settlement.status).toBe("stopped");
    const stopped = settlement as Stopped;
    expect(stopped.reason).toBe("interrupted");
    expect(stopped.error?.code).toBe("Interrupted");
    expect(stopped.error?.message).toContain("NDJSON");
    // Engine ruling falls into journal.
    expect(journal.getRun("run")).toMatchObject({ status: "stopped", stopReason: "interrupted" });
    expect(journal.getRun("run")?.failure?.code).toBe("Interrupted");
  });
});
