// dwf run initiates the parsing and reading back of anchor points (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Token telemetry for subagents").
import { describe, expect, it } from "vitest";
import { createRootTraceContext, createSessionId, createTurnId } from "@pixcode/contracts";
import { InMemoryJournalStore } from "@pixcode/dynamic-workflow";
import {
  readRunLaunchAnchor,
  readRunScriptPath,
  resolveLaunchAnchor,
} from "../src/app/dynamic-workflow-run-launch-anchor.js";
import { runScriptPathField } from "../src/app/dynamic-workflow-run-observation.js";

const trace = createRootTraceContext({
  sessionId: createSessionId("anchor"),
  turnId: createTurnId("anchor"),
});

describe("resolveLaunchAnchor: priority", () => {
  it("Predecessor Anchors > Explicit launchInputId > Activity Wheel Parsing > Cast Value", () => {
    const mint = () => "minted";
    expect(
      resolveLaunchAnchor({
        predecessor: { inputId: "pred" },
        requested: "req",
        resolveLaunchInputId: () => "active",
        trace,
        mint,
      }),
    ).toEqual({ inputId: "pred" });
    expect(
      resolveLaunchAnchor({ requested: "req", resolveLaunchInputId: () => "active", trace, mint }),
    ).toEqual({ inputId: "req" });
    expect(resolveLaunchAnchor({ resolveLaunchInputId: () => "active", trace, mint })).toEqual({
      inputId: "active",
    });
    expect(resolveLaunchAnchor({ resolveLaunchInputId: () => undefined, trace, mint })).toEqual({
      inputId: "minted",
    });
  });

  it("Default cast UUID v7", () => {
    const { inputId } = resolveLaunchAnchor({ trace });
    expect(inputId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u,
    );
  });
});

describe("readRunLaunchAnchor: read back from journal", () => {
  it("The inputId of the first run-launched item; if not, undefined", () => {
    const journal = new InMemoryJournalStore();
    journal.createRun({
      runId: "r1",
      caps: { maxConcurrency: 1 },
      spentTokens: 0,
      status: "running",
    });
    journal.appendEvent("r1", { type: "run-started", runId: "r1", caps: { maxConcurrency: 1 } });
    expect(readRunLaunchAnchor(journal, "r1")).toBeUndefined();
    journal.appendEvent("r1", { type: "run-launched", inputId: "launch-1", toolCallId: "tool-1" });
    // Resume sends run-started again without affecting the anchor point.
    journal.appendEvent("r1", { type: "run-started", runId: "r1", caps: { maxConcurrency: 1 } });
    expect(readRunLaunchAnchor(journal, "r1")).toEqual({ inputId: "launch-1" });
    expect(readRunLaunchAnchor(journal, "missing")).toBeUndefined();
  });
});

// The script file of this run (Provenance of "Script files" in docs/dynamic-workflow/launch.md).
//
// What this group nails is the **absence semantics of cold read paths**: two reads facing a run that has no entries in this process can only scan event headers, and
// The run launched before this feature either does not have the entire `run-launched` (before the anchor point), or has an event but does not have this key.
// Both must make the fields on the reading surface **not appear** entirely, instead of appearing as a key with a value of undefined - `GetWorkflowRun`
// The output of is an "absent" projection, an undefined value will cause the model to read a path that it cannot `Edit`.
describe("readRunScriptPath: read back script files from journal", () => {
  const seedRun = (journal: InMemoryJournalStore, runId: string): void => {
    journal.createRun({
      runId,
      caps: { maxConcurrency: 1 },
      spentTokens: 0,
      status: "running",
    });
    journal.appendEvent(runId, { type: "run-started", runId, caps: { maxConcurrency: 1 } });
  };

  it("The entire run-launched is gone (the old run before the anchor) → undefined", () => {
    const journal = new InMemoryJournalStore();
    seedRun(journal, "r-old");
    expect(readRunScriptPath(journal, "r-old")).toBeUndefined();
    // Unknown run is the same thing as "there is no such event".
    expect(readRunScriptPath(journal, "missing")).toBeUndefined();
  });

  it("There is run-launched but there is no such key (run before this feature) → undefined", () => {
    const journal = new InMemoryJournalStore();
    seedRun(journal, "r-no-key");
    journal.appendEvent("r-no-key", { type: "run-launched", inputId: "launch-1" });
    expect(readRunScriptPath(journal, "r-no-key")).toBeUndefined();
  });

  it("There is this key → the absolute path on the first run-launched, resume and then run-started will not affect it", () => {
    const journal = new InMemoryJournalStore();
    seedRun(journal, "r-path");
    journal.appendEvent("r-path", {
      type: "run-launched",
      inputId: "launch-2",
      scriptPath: "/repo/.pixcode/workflow-drafts/audit.dwf.ts",
    });
    journal.appendEvent("r-path", {
      type: "run-started",
      runId: "r-path",
      caps: { maxConcurrency: 1 },
    });
    expect(readRunScriptPath(journal, "r-path")).toBe("/repo/.pixcode/workflow-drafts/audit.dwf.ts");
  });

  // The other half of cold reading: After reading back undefined, the fields on the two reading surfaces must not appear at all.
  it("runScriptPathField turns undefined into an empty object: the key does not appear, not the value is undefined", () => {
    const absent = runScriptPathField(undefined);
    expect(absent).toEqual({});
    expect("scriptPath" in absent).toBe(false);
    expect(runScriptPathField("/repo/audit.dwf.ts")).toEqual({
      scriptPath: "/repo/audit.dwf.ts",
    });
  });
});
