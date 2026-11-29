/**
 * Run metadata is stored through the **real entrance**: runWorkflowScript → engine structure → createRun.
 *
 * The direct single test of new WorkflowEngine (in the dynamic-workflow package) only proves that the engine can write these four fields;
 * This proves that the harness really passes them on - the performance of one missing field in the middle is that dwf_run will always be empty.
 * The script_hash check of resume therefore never has a comparison object.
 *
 * The harness deliberately does not calculate scriptHash by itself: the compiled path is passed to `lowered` (at this time, the harness does not have any
 * (without the original script text), if the harness "handily" hashes the text it sees, the library on that path will be lowered
 * The hash of the function body - a silently false comparison object. The hash is returned to the caller.
 */

import { describe, expect, it } from "vitest";
import { InMemoryJournalStore } from "@pixcode/dynamic-workflow";
import { runWorkflowScript } from "../src/index.js";
import { AutoDriver } from "./auto-driver.js";
import { askSpecsFor, TEST_CWD } from "./helpers.js";

const RUN = "run";

const SCRIPT = ['const a = agent("a");', 'const r = await a.ask("hello");', "return r;"].join("\n");

describe("run metadata through the real entry point", () => {
  it("forwards scriptText / scriptHash / parentSessionId / cwd / toolCallId onto the journaled run record", async () => {
    const journal = new InMemoryJournalStore();
    const driver = new AutoDriver(journal, { asks: { "ask#1": () => ({ type: "text", finalText: "hi" }) } });

    const settlement = await runWorkflowScript({
      scriptText: SCRIPT,
      runId: RUN,
      caps: { maxConcurrency: 16 },
      askSpecs: askSpecsFor(SCRIPT),
      validate: () => [],
      makeDriver: (sink) => {
        driver.attach(sink);
        return driver;
      },
      timeoutMs: 20000,
      // Metadata given by the caller: verbatim is passed to EngineConfig, and harness is not processed.
      scriptHash: "caller-computed-hash",
      parentSessionId: "sess_parent",
      cwd: TEST_CWD,
      toolCallId: "call-origin",
    });

    expect(settlement).toEqual({ status: "completed", artifact: "hi" });
    const run = journal.getRun(RUN);
    expect(run).toMatchObject({
      runId: RUN,
      status: "completed",
      // scriptText contains the original text of the script given by the caller, not the function body after lowered.
      scriptText: SCRIPT,
      scriptHash: "caller-computed-hash",
      parentSessionId: "sess_parent",
      cwd: TEST_CWD,
      // The only persistent source of tool card join / resume notification anchors after restart (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md).
      toolCallId: "call-origin",
    });
  });

  it("carries the run's subagent model on the journaled run-launched event, reasoning segment included", async () => {
    // The subagent model lives in `run-launched` (docs/dynamic-workflow/launch.md) with zero SQL, and launch anchor,
    // The stage table is the same: harness only transfers the entire launch verbatim to EngineConfig, without reading, parsing, or processing.
    const journal = new InMemoryJournalStore();
    const driver = new AutoDriver(journal, {
      asks: { "ask#1": () => ({ type: "text", finalText: "hi" }) },
    });

    await runWorkflowScript({
      scriptText: SCRIPT,
      runId: RUN,
      cwd: TEST_CWD,
      caps: { maxConcurrency: 16 },
      askSpecs: askSpecsFor(SCRIPT),
      validate: () => [],
      makeDriver: (sink) => {
        driver.attach(sink);
        return driver;
      },
      timeoutMs: 20000,
      launch: { inputId: "input-origin", subagentModel: "acme/glm-5.3-flash$high" },
    });

    const launched = journal
      .listEvents(RUN, { types: "all", reportItems: "all" })
      .find((stored) => stored.event.type === "run-launched");
    expect(launched?.event).toEqual({
      type: "run-launched",
      inputId: "input-origin",
      // The gear segment is taken as is: `$high` is part of the selection, and the host reads back the entire string from this event.
      subagentModel: "acme/glm-5.3-flash$high",
    });
    // There is no fact on the row: it is not a column of dwf_run (user decided not to do the migration).
    expect("subagentModel" in journal.getRun(RUN)!).toBe(false);
  });

  it("omits subagentModel entirely when launch carries none", async () => {
    // The absence means "the subagent runs on the session model". Completing a key with a value of undefined will cause the reader to read "not set" as
    // "Set an empty model" - the two have different meanings in the three states of AmendWorkflow.
    const journal = new InMemoryJournalStore();
    const driver = new AutoDriver(journal, {
      asks: { "ask#1": () => ({ type: "text", finalText: "hi" }) },
    });

    await runWorkflowScript({
      scriptText: SCRIPT,
      runId: RUN,
      cwd: TEST_CWD,
      caps: { maxConcurrency: 16 },
      askSpecs: askSpecsFor(SCRIPT),
      validate: () => [],
      makeDriver: (sink) => {
        driver.attach(sink);
        return driver;
      },
      timeoutMs: 20000,
      launch: { inputId: "input-origin" },
    });

    const launched = journal
      .listEvents(RUN, { types: "all", reportItems: "all" })
      .find((stored) => stored.event.type === "run-launched");
    expect("subagentModel" in launched!.event).toBe(false);
  });

  it("journals the authored scriptText, not the lowered body, when both are given", async () => {
    // "Compile once" form: the caller compiles it himself to get lowered, and at the same time hands over the author's original text. What must be dropped into the inventory must be
    // Original text - The two texts are deliberately different, so "simply substituting lowered" will be caught by this assertion.
    const journal = new InMemoryJournalStore();
    const driver = new AutoDriver(journal, {});

    const settlement = await runWorkflowScript({
    cwd: TEST_CWD,
      lowered: "return 7;",
      runId: RUN,
      caps: { maxConcurrency: 16 },
      askSpecs: new Map(),
      validate: () => [],
      makeDriver: (sink) => {
        driver.attach(sink);
        return driver;
      },
      timeoutMs: 20000,
      scriptText: "return 3 + 4; // authored",
      scriptHash: "hash-of-source",
    });

    expect(settlement).toEqual({ status: "completed", artifact: 7 });
    expect(journal.getRun(RUN)).toMatchObject({
      scriptText: "return 3 + 4; // authored",
      scriptHash: "hash-of-source",
    });
  });

  it("forwards the run name onto the journaled run record", async () => {
    // name is in the same metadata path as scriptText / cwd. The performance of harness missing this field is dwf_run.name
    // It is always empty, and the host's enumeration side can only list the bare runId (the label of the run introspection tool becomes invalid).
    const journal = new InMemoryJournalStore();
    const driver = new AutoDriver(journal, {});

    await runWorkflowScript({
    cwd: TEST_CWD,
      lowered: "return 1;",
      runId: RUN,
      caps: { maxConcurrency: 16 },
      askSpecs: new Map(),
      validate: () => [],
      makeDriver: (sink) => {
        driver.attach(sink);
        return driver;
      },
      timeoutMs: 20000,
      name: "nightly triage",
    });

    expect(journal.getRun(RUN)).toMatchObject({ name: "nightly triage" });
  });

  it("omits the metadata entirely when the caller passes none", async () => {
    const journal = new InMemoryJournalStore();
    const driver = new AutoDriver(journal, {});

    await runWorkflowScript({
    cwd: TEST_CWD,
      lowered: "return 1;",
      runId: RUN,
      caps: { maxConcurrency: 16 },
      askSpecs: new Map(),
      validate: () => [],
      makeDriver: (sink) => {
        driver.attach(sink);
        return driver;
      },
      timeoutMs: 20000,
    });

    const run = journal.getRun(RUN)!;
    for (const field of ["scriptText", "scriptHash", "parentSessionId", "name"]) {
      expect(field in run).toBe(false);
    }
  });

  it("rejects a resume whose scriptHash does not match the journaled one", async () => {
    // It is proved end-to-end that this verification now has a comparison object: the first pass drops the hash, and the second pass is rejected if it changes to a different hash.
    const journal = new InMemoryJournalStore();
    const driver = new AutoDriver(journal, { asks: { "ask#1": () => ({ type: "text", finalText: "hi" }) } });
    const base = {
      runId: RUN,
      caps: { maxConcurrency: 16 },
      askSpecs: askSpecsFor(SCRIPT),
      validate: () => [],
      timeoutMs: 20000,
    } as const;

    await runWorkflowScript({
    cwd: TEST_CWD,
      ...base,
      scriptText: SCRIPT,
      scriptHash: "hash-v1",
      makeDriver: (sink) => {
        driver.attach(sink);
        return driver;
      },
    });
    expect(journal.getRun(RUN)?.scriptHash).toBe("hash-v1");

    const resumed = new AutoDriver(journal, {});
    await expect(
      runWorkflowScript({
    cwd: TEST_CWD,
        ...base,
        scriptText: `${SCRIPT}\n// edited`,
        scriptHash: "hash-v2",
        makeDriver: (sink) => {
          resumed.attach(sink);
          return resumed;
        },
      }),
    ).rejects.toMatchObject({
      code: "ScriptHashMismatch",
      mismatch: { expected: "hash-v1", got: "hash-v2" },
    });

    // A rejected resume must not overwrite existing records (it can still be resumed using hash-v1 scripts).
    expect(journal.getRun(RUN)).toMatchObject({ status: "completed", scriptHash: "hash-v1" });
  });
});
