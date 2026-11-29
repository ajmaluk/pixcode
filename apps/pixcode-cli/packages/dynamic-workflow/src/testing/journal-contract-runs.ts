/**
 * Reason for repair: journal-contract.ts reaches the upper limit of oxlint max-lines (400 lines), and the use cases of run records (create run / settlement bag / metadata column / usage) are split into this file;
 * The public side is still exported from journal-contract.ts (`runJournalStoreContract` calls the registration functions of each topic in the original order).
 *
 * Note: Only `it(...)` is registered here, no description is opened - the grouping and use case order of the suite must be the same verbatim as before splitting.
 */

import { expect, it } from "vitest";
import type { JournalStorePort } from "../engine/index.js";
import { baseRun } from "./journal-contract-helpers.js";

export function registerRunCases(factory: () => JournalStorePort): void {
  it("creates and reads back a run record", () => {
    const store = factory();
    store.createRun(baseRun("r1"));
    expect(store.getRun("r1")).toMatchObject({ runId: "r1", status: "running", spentTokens: 0 });
    expect(store.getRun("missing")).toBeUndefined();
  });

  it("rejects duplicate run creation loudly", () => {
    const store = factory();
    store.createRun(baseRun("r1"));
    expect(() => store.createRun(baseRun("r1"))).toThrow();
  });

  it("updates run status and failure", () => {
    const store = factory();
    store.createRun(baseRun("r1"));
    store.updateRunStatus("r1", "errored", {
      failure: { code: "ReportCapExceeded", message: "cap" },
    });
    const run = store.getRun("r1");
    expect(run?.status).toBe("errored");
    expect(run?.failure).toEqual({ code: "ReportCapExceeded", message: "cap" });
    expect(run?.stopReason).toBeUndefined();
  });

  // Three final states (docs/execution-engine.md): stopped is written in one stroke with stopReason.
  // provider / interrupted with failure, user / model without. The readings from the two implementations must be consistent field by field——
  // The physical columns on the SQLite side are still old words (cancelled + failure_json envelope), and encoding and decoding is its own thing.
  it("settles a stopped run with its reason and a ProviderStop failure", () => {
    const store = factory();
    store.createRun(baseRun("r1"));
    const failure = {
      code: "ProviderStop" as const,
      message: "Sign-in to PixCode expired.",
      providerStop: {
        kind: "auth" as const,
        reason: "auth_failed",
        providerId: "account:pixcode-account-plan",
        modelId: "GLM-5.3",
        providerCode: "1006",
        subagent: "verify@2",
        phase: "Verify",
        rawMessage: "[1006] token expired",
      },
    };
    store.updateRunStatus("r1", "stopped", { stopReason: "provider", failure });
    const run = store.getRun("r1");
    expect(run?.status).toBe("stopped");
    expect(run?.stopReason).toBe("provider");
    expect(run?.failure).toEqual(failure);
    expect(run?.result).toBeUndefined();
  });

  it("settles a stopped run without a failure and reads the reason back", () => {
    const store = factory();
    store.createRun(baseRun("r1"));
    store.updateRunStatus("r1", "stopped", { stopReason: "model" });
    const run = store.getRun("r1");
    expect(run?.status).toBe("stopped");
    expect(run?.stopReason).toBe("model");
    expect(run?.failure).toBeUndefined();
  });

  it("settles an interrupted run with its Interrupted failure", () => {
    const store = factory();
    store.createRun(baseRun("r1"));
    store.updateRunStatus("r1", "stopped", {
      stopReason: "interrupted",
      failure: { code: "Interrupted", message: "owner process exited" },
    });
    const run = store.getRun("r1");
    expect(run?.status).toBe("stopped");
    expect(run?.stopReason).toBe("interrupted");
    expect(run?.failure?.code).toBe("Interrupted");
  });

  // The reason for the existence of the settlement bag: the final state and product must be written in one stroke. Writing in two strokes will open a crash window.
  // Create a "completed but unrecoverable" run.
  it("settles a completed run together with its artifact", () => {
    const store = factory();
    store.createRun(baseRun("r1"));
    store.updateRunStatus("r1", "completed", { result: { answer: 42, notes: ["a", "b"] } });
    const run = store.getRun("r1");
    expect(run?.status).toBe("completed");
    expect(run?.result).toEqual({ answer: 42, notes: ["a", "b"] });
    expect(run?.failure).toBeUndefined();
  });

  // The product is the top-level return value of the script - any JSON value, not just records.
  it.each([
    ["a string artifact", "plain text answer"],
    ["an array artifact", [1, "two", { three: true }]],
    ["a number artifact", 7],
    ["a boolean artifact", false],
    // `null` is a legal product and must be returned as is, rather than collapsed into "no result".
    ["a null artifact", null],
  ])("round-trips %s", (_label, artifact) => {
    const store = factory();
    store.createRun(baseRun("r1"));
    store.updateRunStatus("r1", "completed", { result: artifact });
    const run = store.getRun("r1");
    expect(run?.status).toBe("completed");
    expect("result" in (run ?? {})).toBe(true);
    expect(run?.result).toEqual(artifact);
  });

  it("leaves result absent for an errored settlement", () => {
    const store = factory();
    store.createRun(baseRun("r1"));
    store.updateRunStatus("r1", "errored", { failure: { code: "DriverError", message: "boom" } });
    const run = store.getRun("r1");
    expect(run?.status).toBe("errored");
    expect(run?.failure).toEqual({ code: "DriverError", message: "boom" });
    expect(run?.result).toBeUndefined();
  });

  // Settlement bag default = "do not touch failure and result". Both overwrite the engine's own `running` writes,
  // It also covers the historical lines dropped before 0020.
  it("leaves result absent when no settlement bag is passed", () => {
    const store = factory();
    store.createRun(baseRun("r1"));
    store.updateRunStatus("r1", "completed");
    expect(store.getRun("r1")!.result).toBeUndefined();
    expect(store.getRun("r1")?.status).toBe("completed");
  });

  // The storage side of rule three (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Engine ownership").
  // Bug root cause (2026-09-04): The orphan convergence of the second desktop instance failed to write the final state on the run where the process engine is still alive.
  // The engine then completed normally - and the old semantics of "absent = no touch" (SQLite's coalesce) made that foreign fail
  // Leave it as is, and the line says both "finished" and "interrupted." The failed three-piece set is therefore **overall rewritten**, and the product remains unchanged.
  it("clears a stale failure when a later settlement completes the run", () => {
    const store = factory();
    store.createRun(baseRun("r1"));
    store.updateRunStatus("r1", "stopped", {
      stopReason: "interrupted",
      failure: { code: "Interrupted", message: "foreign reconcile" },
    });
    store.updateRunStatus("r1", "completed", { result: { done: true } });
    const run = store.getRun("r1");
    expect(run?.status).toBe("completed");
    expect(run?.failure).toBeUndefined();
    expect(run?.stopReason).toBeUndefined();
    expect(run?.result).toEqual({ done: true });
  });

  it("clears an errored failure when a later settlement completes the run", () => {
    const store = factory();
    store.createRun(baseRun("r1"));
    store.updateRunStatus("r1", "errored", { failure: { code: "DriverError", message: "boom" } });
    store.updateRunStatus("r1", "completed", { result: { done: true } });
    const run = store.getRun("r1");
    expect(run?.status).toBe("completed");
    expect(run?.failure).toBeUndefined();
    expect(run?.result).toEqual({ done: true });
  });

  it("keeps an already-settled artifact when a later write omits it", () => {
    const store = factory();
    store.createRun(baseRun("r1"));
    store.updateRunStatus("r1", "completed", { result: { kept: true } });
    store.updateRunStatus("r1", "completed");
    expect(store.getRun("r1")!.result).toEqual({ kept: true });
  });

  // amend The stopped predecessor: `superseded` has the same entry as the successor id, and the same envelope is read back
  // (docs/execution-engine.md "Amend-resume"). Without the value in the sniffing whitelist, the entire packet cannot be decrypted and the line degenerates into user.
  it("round-trips stopped(superseded) together with supersededBy", () => {
    const store = factory();
    store.createRun(baseRun("r1"));
    store.updateRunStatus("r1", "stopped", { stopReason: "superseded", supersededBy: "r2" });
    const run = store.getRun("r1");
    expect(run?.status).toBe("stopped");
    expect(run?.stopReason).toBe("superseded");
    expect(run?.supersededBy).toBe("r2");
    expect(run?.failure).toBeUndefined();
    // The remaining reasons do not take successor pointers.
    store.createRun(baseRun("r3"));
    store.updateRunStatus("r3", "stopped", { stopReason: "model" });
    expect(store.getRun("r3")?.supersededBy).toBeUndefined();
  });

  // Resume semantics: When turning run back to a non-final state, the settlement residue of the previous life must be cleared together.
  // The resume branch of the engine is written as `updateRunStatus(runId, "running")` (no settlement bag), and
  // The final semantics of "absent key = not touched" will cause an orphaned run to converge to failed+Interrupted
  // After recovery, the old failure_json will coexist with running - the journal snapshot reading will be reported at the same time
  // "Running" and "Failed". Therefore, the semantics of non-final state writing is **clear**, not retention.
  it("clears failure and stopReason when flipping a stopped run back to a non-terminal status", () => {
    const store = factory();
    store.createRun(baseRun("r1"));
    store.updateRunStatus("r1", "stopped", {
      stopReason: "interrupted",
      failure: { code: "Interrupted", message: "killed" },
    });
    store.updateRunStatus("r1", "running");
    const run = store.getRun("r1");
    expect(run?.status).toBe("running");
    expect(run?.failure).toBeUndefined();
    expect(run?.stopReason).toBeUndefined();
    expect(run?.supersededBy).toBeUndefined();
  });

  it("clears result when flipping a completed run back to a non-terminal status", () => {
    // completed run is not in the recoverable set, but the port semantics are defined by status category, not by the caller's likes and dislikes:
    // Non-final state = no settlement. Making semantic exceptions only leaks knowledge about the gate into the storage layer.
    const store = factory();
    store.createRun(baseRun("r1"));
    store.updateRunStatus("r1", "completed", { result: { stale: true } });
    store.updateRunStatus("r1", "pending");
    const run = store.getRun("r1");
    expect(run?.status).toBe("pending");
    expect(run?.result).toBeUndefined();
  });

  it("ignores a settlement bag on a non-terminal write (cleared, not stored)", () => {
    // Carrying a settlement bag in a non-final state is a conflicting request from the caller: a "running" run has no settlement. The semantics are set to clear priority,
    // Lest the two implementations invent different explanations for this contradiction.
    const store = factory();
    store.createRun(baseRun("r1"));
    store.updateRunStatus("r1", "running", { failure: { code: "DriverError", message: "x" } });
    expect(store.getRun("r1")?.failure).toBeUndefined();
  });

  // createRun also needs to recognize this field: the entire clone record is implemented in memory. If SQLite does not write this column, the same record
  // Saving two implementations and reading them back will cause a fork. The engine is only built with running, but the semantics of the port should not have this hole.
  it("creates and reads back a run carrying an artifact", () => {
    const store = factory();
    store.createRun({ ...baseRun("r1"), status: "completed", result: { seeded: true } });
    expect(store.getRun("r1")!.result).toEqual({ seeded: true });
  });

  // name is the display tag of run (`input.name` → createRun → dwf_run.name), the same as scriptText/cwd
  // Metadata path. Both implementations have createRun/getRun, so it belongs to the contract: If SQLite omits this column, the same
  // If the record is stored in two implementations and then read back, it will fork (the result column contains the same argument verbatim).
  it("round-trips a run name and keeps it absent when unnamed", () => {
    const store = factory();
    store.createRun({ ...baseRun("named"), name: "nightly triage" });
    store.createRun(baseRun("unnamed"));

    expect(store.getRun("named")?.name).toBe("nightly triage");
    const unnamed = store.getRun("unnamed");
    expect(unnamed?.name).toBeUndefined();
    // Absent optional fields must be returned unchanged, not as name: null / name: undefined.
    expect(unnamed !== undefined && "name" in unnamed).toBe(false);
  });

  // The actual parameters (`dwf_run.args_json`, migration 0026) are the same as scriptText/name createRun
  // The reason why the metadata path belongs to the contract is even stronger: resume **replays** the saved actual parameters, so if SQLite misses this column,
  // The restored run will run silently with `{}` - "A is approved and B is restored."
  it("round-trips the run args and keeps them absent when the run had none", () => {
    const store = factory();
    store.createRun({
      ...baseRun("with-args"),
      args: { target: "packages/core", depth: 3, nested: { deep: true } },
    });
    store.createRun(baseRun("no-args"));

    expect(store.getRun("with-args")?.args).toEqual({
      target: "packages/core",
      depth: 3,
      nested: { deep: true },
    });
    const bare = store.getRun("no-args");
    // The absent optional fields return as they are (the old person before 0026 walked this exact path): Record level "No
    // Actual parameter" and "actual parameter is an empty bag" remain distinguishable, and the sandbox side will uniformly read the absence as `{}`.
    expect(bare?.args).toBeUndefined();
    expect(bare !== undefined && "args" in bare).toBe(false);
  });

  it("keeps the run args across a status settlement", () => {
    const store = factory();
    store.createRun({ ...baseRun("r-args"), args: { keep: "me" } });
    store.updateRunStatus("r-args", "completed", { result: "done" });
    // Resume can read it back because the settlement UPDATE does not touch this column.
    expect(store.getRun("r-args")?.args).toEqual({ keep: "me" });
  });

  // Settlement only changes the status and product: name is not on the write side of updateRunStatus (if the UPDATE on the SQLite side is
  // name is listed, and the name will be lost as soon as the run is settled).
  it("keeps the run name across a status settlement", () => {
    const store = factory();
    store.createRun({ ...baseRun("r1"), name: "keeps its name" });
    store.updateRunStatus("r1", "completed", { result: "done" });
    expect(store.getRun("r1")?.name).toBe("keeps its name");
  });

  // toolCallId is the CreateWorkflow tool call id that initiated the run - the tool will be stuck with join and resume after restart
  // persistence anchor (docs/execution-engine.md). It follows the same path as scriptText/cwd
  // createRun metadata path, belongs to the contract: If SQLite omits this column, the discovery query after restarting will not be able to get back the associated key.
  it("round-trips the originating toolCallId and keeps it absent when not given", () => {
    const store = factory();
    store.createRun({ ...baseRun("anchored"), toolCallId: "call-42" });
    store.createRun(baseRun("bare"));

    expect(store.getRun("anchored")?.toolCallId).toBe("call-42");
    const bare = store.getRun("bare");
    expect(bare?.toolCallId).toBeUndefined();
    // Absent optional fields must be returned unchanged and not as toolCallId: null / undefined.
    expect(bare !== undefined && "toolCallId" in bare).toBe(false);
  });

  // The settlement only changes the status and product: toolCallId is not on the writing surface of updateRunStatus.
  it("keeps the toolCallId across a status settlement and across a resume flip", () => {
    const store = factory();
    store.createRun({ ...baseRun("r1"), toolCallId: "call-7" });
    store.updateRunStatus("r1", "stopped", { stopReason: "user" });
    expect(store.getRun("r1")?.toolCallId).toBe("call-7");
    // resume turns run back to running to clear settlement, and the anchor point must be retained as is.
    store.updateRunStatus("r1", "running");
    expect(store.getRun("r1")?.toolCallId).toBe("call-7");
  });

  // resumedFrom is the lineage pointer of amend-resume (which predecessor run this run is revised from,
  // docs/execution-engine.md). The same createRun metadata path as toolCallId / args,
  // The reason why it belongs to the contract is that it is a **survival dependency**: the plain resume after the modified run crashes is rebuilt by reading back this pointer.
  // ImportedCache, if SQLite misses writing this column, the restored run will downgrade all unconsumed caches to live re-runs.
  it("round-trips the resumedFrom lineage pointer and keeps it absent for a fresh run", () => {
    const store = factory();
    store.createRun({ ...baseRun("amended"), resumedFrom: "run-predecessor" });
    store.createRun(baseRun("fresh"));

    expect(store.getRun("amended")?.resumedFrom).toBe("run-predecessor");
    const fresh = store.getRun("fresh");
    expect(fresh?.resumedFrom).toBeUndefined();
    // Absent optional fields must be returned as-is (NULL decodes to the absent key, not null/undefined) -
    // The vast majority of runs are not revisions, this is the normal path.
    expect(fresh !== undefined && "resumedFrom" in fresh).toBe(false);
  });

  // Both settlement and resume rollovers are not on the writing surface of the lineage: chain revisions should be traced back along this pointer to any depth.
  // Ancestors, if any link loses its pointer during settlement, the chain will be broken there.
  it("keeps resumedFrom across a status settlement and across a resume flip", () => {
    const store = factory();
    store.createRun({ ...baseRun("r1"), resumedFrom: "run-a" });
    store.updateRunStatus("r1", "stopped", { stopReason: "user" });
    expect(store.getRun("r1")?.resumedFrom).toBe("run-a");
    store.updateRunStatus("r1", "running");
    expect(store.getRun("r1")?.resumedFrom).toBe("run-a");
  });

  it("isolates a stored artifact from later mutation of the caller's object", () => {
    const store = factory();
    store.createRun(baseRun("r1"));
    const artifact = { nested: { value: 1 } };
    store.updateRunStatus("r1", "completed", { result: artifact });
    artifact.nested.value = 999;
    // r1 createsRun just two lines ago, getRun must hit; replace ?. with a non-empty assertion, otherwise the subsequent .nested.value chain
    // In the eyes of lint, access is unsafe optional chaining (?. will throw directly when short-circuited to undefined).
    expect((store.getRun("r1")!.result as { nested: { value: number } }).nested.value).toBe(1);
  });

  it("settles an artifact and a failure independently on separate runs", () => {
    const store = factory();
    store.createRun(baseRun("ok"));
    store.createRun(baseRun("bad"));
    store.updateRunStatus("ok", "completed", { result: "done" });
    store.updateRunStatus("bad", "errored", {
      failure: { code: "DriverError", message: "stop" },
    });
    expect(store.getRun("ok")?.result).toBe("done");
    expect(store.getRun("ok")?.failure).toBeUndefined();
    expect(store.getRun("bad")?.result).toBeUndefined();
    expect(store.getRun("bad")?.failure?.code).toBe("DriverError");
  });

  it("throws when updating an unknown run", () => {
    const store = factory();
    expect(() => store.updateRunStatus("nope", "completed")).toThrow();
  });

  it("persists accumulated usage without disturbing status or failure", () => {
    // Usage is an independent writing path other than run settlement: askStats must be dropped into the library every time it is accumulated.
    // Otherwise resume will restart from zero usage (lurking bug in stage 1.5).
    const store = factory();
    store.createRun(baseRun("r1"));
    store.updateRunUsage("r1", 4200);
    expect(store.getRun("r1")).toMatchObject({ spentTokens: 4200, status: "running" });
    expect(store.getRun("r1")?.failure).toBeUndefined();

    // The usage is written on the run that has been settled (including failure), and the status and failure reason must not be overwritten.
    store.updateRunStatus("r1", "errored", {
      failure: { code: "DriverError", message: "over" },
    });
    store.updateRunUsage("r1", 5100);
    const run = store.getRun("r1");
    expect(run?.spentTokens).toBe(5100);
    expect(run?.status).toBe("errored");
    expect(run?.failure).toEqual({ code: "DriverError", message: "over" });
  });

  it("throws when updating the usage of an unknown run", () => {
    const store = factory();
    expect(() => store.updateRunUsage("nope", 1)).toThrow();
  });

  // **Second writer** of `caps_max_concurrency` (docs/dynamic-workflow/concurrency.md
  // "Two bounds on a run"): A modification that only changes `max_concurrency` is applied locally to the living run.
  // And resume uses the caps in the row - if it is not dropped into the library, the old upper bound will be restored. Narrow write in the same family as usage:
  // Only touch this column, status/usage/settlement bag will not be moved at all.
  it("retunes the concurrency cap without disturbing status, usage or failure", () => {
    const store = factory();
    store.createRun(baseRun("r1"));
    store.updateRunUsage("r1", 4200);
    store.updateRunCaps("r1", { maxConcurrency: 2 });
    expect(store.getRun("r1")).toMatchObject({
      caps: { maxConcurrency: 2 },
      spentTokens: 4200,
      status: "running",
    });

    // The upper bound is written on the run that has been settled (including failure), and the status and failure reason cannot be overwritten.
    store.updateRunStatus("r1", "errored", {
      failure: { code: "DriverError", message: "over" },
    });
    store.updateRunCaps("r1", { maxConcurrency: 7 });
    const run = store.getRun("r1");
    expect(run?.caps).toEqual({ maxConcurrency: 7 });
    expect(run?.status).toBe("errored");
    expect(run?.failure).toEqual({ code: "DriverError", message: "over" });
  });

  it("throws when retuning the caps of an unknown run", () => {
    const store = factory();
    expect(() => store.updateRunCaps("nope", { maxConcurrency: 1 })).toThrow();
  });
}
