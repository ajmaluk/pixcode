/**
 * The run arguments `args` reach the sandbox via the **real entry**: runWorkflowScript → ChildPayload → vm context.
 *
 * There are four connectors on this chain that can be disconnected silently (options → payload, payload → sandbox global, BOOTSTRAP
 * `__host.args`, lowering `args` → `__host.args`), and the performance of breaking is the same: the script reads
 * `undefined` or direct ReferenceError. So what is running here is a real child process, not a stub.
 *
 * The other half (the actual parameters fall into dwf_run.args_json, resume is read back from there for replay) by the assertions of run-metadata and
 * Bootstrap's resume tests each have one end.
 */

import { describe, expect, it } from "vitest";
import { InMemoryJournalStore } from "@pixcode/dynamic-workflow";
import { runWorkflowScript } from "../src/index.js";
import { AutoDriver } from "./auto-driver.js";
import { askSpecsFor, TEST_CWD } from "./helpers.js";

const RUN = "run";

function baseOptions(scriptText: string, journal: InMemoryJournalStore) {
  const driver = new AutoDriver(journal, {});
  return {
    scriptText,
    cwd: TEST_CWD,
    runId: RUN,
    caps: { maxConcurrency: 16 },
    askSpecs: askSpecsFor(scriptText),
    validate: () => [],
    makeDriver: (sink: Parameters<typeof driver.attach>[0]) => {
      driver.attach(sink);
      return driver;
    },
    timeoutMs: 20000,
  };
}

describe("args in the sandbox", () => {
  it("delivers the validated bag to the script", async () => {
    const journal = new InMemoryJournalStore();
    const script = "return [String(args.target), Number(args.depth), args.deep];";

    const settlement = await runWorkflowScript({
    cwd: TEST_CWD,
      ...baseOptions(script, journal),
      args: { target: "packages/core", depth: 3, deep: { nested: true } },
    });

    expect(settlement).toEqual({
      status: "completed",
      artifact: ["packages/core", 3, { nested: true }],
    });
  });

  // Invariant 7: `args` is always defined. The inline run read of `args.x` must be a legal attribute read,
  // Not a ReferenceError - that's exactly what the line encoded as "{}" in the absence of payload looks like.
  it("is an empty object, never undefined, for a run with no arguments", async () => {
    const journal = new InMemoryJournalStore();
    const script = "return [typeof args, Object.keys(args).length, args.missing === undefined];";

    const settlement = await runWorkflowScript(baseOptions(script, journal));

    expect(settlement).toEqual({ status: "completed", artifact: ["object", 0, true] });
  });

  it("journals the args alongside the rest of the run metadata", async () => {
    const journal = new InMemoryJournalStore();

    await runWorkflowScript({
    cwd: TEST_CWD,
      ...baseOptions("return String(args.who);", journal),
      args: { who: "ada" },
    });

    // This is what resume reads: the identity of run contains its arguments (invariant 6).
    expect(journal.getRun(RUN)?.args).toEqual({ who: "ada" });
  });

  it("leaves args off the run record entirely when the run had none", async () => {
    const journal = new InMemoryJournalStore();
    await runWorkflowScript(baseOptions("return 1;", journal));
    // Absent key, not `{}`: record level keeps "no arguments" and "actual arguments are empty bags" distinguishable.
    expect(journal.getRun(RUN)?.args).toBeUndefined();
  });

  // The freeze is **shallow** (the child-source comment states this limit): top-level reassignments fail silently (not strictly
  // lowered body of the pattern) or throw an error, while nested objects can still be modified. This pins the top half and also pins the "changes that cannot be made"
  // "Penetrate back to the host" - the actual parameter bag obtained by the host should not be overwritten by the script.
  it("freezes the top level of the bag", async () => {
    const journal = new InMemoryJournalStore();
    const script = [
      "const frozen = Object.isFrozen(args);",
      "let threw = false;",
      "try { (args as Record<string, unknown>).injected = 1; } catch { threw = true; }",
      "return [frozen, threw || args.injected === undefined];",
    ].join("\n");

    const settlement = await runWorkflowScript({
    cwd: TEST_CWD,
      ...baseOptions(script, journal),
      args: { original: 1 },
    });

    expect(settlement).toEqual({ status: "completed", artifact: [true, true] });
    // The one on the host side has not been touched by the script.
    expect(journal.getRun(RUN)?.args).toEqual({ original: 1 });
  });
});
