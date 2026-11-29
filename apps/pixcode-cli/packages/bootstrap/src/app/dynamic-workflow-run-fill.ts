// ============================================================
// Dynamic Workflow Run Service: Fill in the function body for a waiting blank
// ============================================================
// docs/dynamic-workflow/launch.md "The `FillWorkflowHole` tool"; engine documentation "Holes" → "The fill
// service's checks". This is the implementation of `DynamicWorkflowRunPort.fillHole`, which is the same as `retuneConcurrency`
// The same posture, separated from the three starting entrances: it does not cast a single run, but only says a word to the one that is already flying.
//
// The order is all semantics, and **rejection has zero side effects** (leave blank and still wait):
//   1. Find run (journal line ∪ registry) → `run_not_found`; do not fly in this process → `hole_not_waiting`;
//   2. Read the script at the moment of run, collect the site table, and find the open space according to the site ID → not available / filled → `hole_not_waiting`;
//   3. Splice the function body into the last actual parameter of the call (`spliceHoleBody`), and run the **entire** valid script with the same version as submitted
//      Analyze and then check that the named models are all in the binding table of this run (diagnostics are divided into function bodies/drafts according to placement points) → `compile_failed`;
//   4. Site stability review (`checkSiteStability`): There are a lot of old IDs, the position is only shifted by the number of inserted rows, and the new IDs are all this time
//      Complete what is written (with the prefix of the filled blank, or the newly left blank in the body and its internal site) → If it is not established, it is a host fault →
//      `fill_ids_unstable`;
//   5. Pass `holeBodies[siteId]`, valid script and its specification table/stage table to the engine via the control plane (`fillHole` a
//      In the synchronization step, write back the run line, note `hole-filled`, and release the parked branch) → `not_waiting` / `settled` →
//      `hole_not_waiting`;
//   6. The host side is moved only after the engine is accepted: the fact that the registry entry is replaced by a valid script, the draft is rewritten **in place**, `scriptPath`
//      constant. If the draft fails to write, the completion will not be undone - the journal is already the truth, and the draft is just a handle.
//
// The only thing placed before the engine is the new draft of the run without a draft: its path must be followed by `hole-filled` into the journal
// (Cold reading relies on it to find this draft after restarting), and the event is recorded by the engine in the same synchronization step, so it can only be cast first. engine
// Then delete the newly minted file when rejecting (competition status: just settled / not waiting) - "Nothing is deleted from the draft" refers to the model
// Edited drafts, a file created exclusively by this call a few milliseconds ago and that no one has seen yet, are not included.

import { rm, writeFile } from "node:fs/promises";
import type { DynamicWorkflowRunFillHoleRequest, FillWorkflowHoleResult } from "@pixcode/contracts";
import {
  analyzeWorkflowScript,
  checkSiteStability,
  collectPhaseNames,
  collectSites,
  createWorkflowProgram,
  interpret,
  projectControlFlow,
  spliceHoleBody,
  type SiteTable,
  type WorkflowProgram,
} from "@pixcode/dynamic-workflow";
import { compileProgram } from "./dynamic-workflow-run-compile.js";
import { mapFillDiagnostics, unboundFillModelDiagnostics } from "./dynamic-workflow-run-holes.js";
import {
  isRunLiveInThisProcess,
  type RunRegistryEntry,
} from "./dynamic-workflow-run-observation.js";
import type { DynamicWorkflowRunServiceDeps } from "./dynamic-workflow-run-service.js";

/** The internal state of the service borrowed by this module; all are references, this file does not hold any state of its own. */
export interface DynamicWorkflowRunFillContext {
  deps: DynamicWorkflowRunServiceDeps;
  runs: Map<string, RunRegistryEntry>;
  /**
   * Completion serial chain for each run (see {@link fillDynamicWorkflowHole}): runId → the last time the run was queued
   * Complete. The key is deleted when the chain is emptied and does not persist for the lifetime of the run. One is held by service.
   */
  fillQueues: Map<string, Promise<unknown>>;
}

/**
 * Completions of the same run are executed serially. Bug root cause (2026-09-28 review): A run can stop in two blank spaces at the same time
 * (One for each of the two futures, or one for each of the two branches), the model will also put the two FillWorkflowHole into the same parallel batch;
 * This function has await between reading `entry.scriptText` and handing the valid script to the engine (cast the draft first if there is no draft). The second time
 * The call will use the text before the first completion to spell it out, and the engine's `updateRunScript` will then cover up the entire first function body.
 * Therefore, each completion will start after the last completion of the run **completely returns**, and the script will be read only when it is your turn; the last time it was completed was
 * Rejection (even throwing an error) does not block the next time. There is no queue between different runs.
 */
export function fillDynamicWorkflowHole(
  ctx: DynamicWorkflowRunFillContext,
  request: DynamicWorkflowRunFillHoleRequest,
): Promise<FillWorkflowHoleResult> {
  const { runId } = request;
  const previous = ctx.fillQueues.get(runId) ?? Promise.resolve();
  const turn = previous.then(
    () => fillOnce(ctx, request),
    () => fillOnce(ctx, request),
  );
  // What hangs on the chain is the fact that it is "over", and success or failure counts; when the chain is empty, the key is deleted (only the one that is still yours is deleted).
  const settled: Promise<unknown> = turn.then(
    () => undefined,
    () => undefined,
  );
  ctx.fillQueues.set(runId, settled);
  void settled.then(() => {
    if (ctx.fillQueues.get(runId) === settled) ctx.fillQueues.delete(runId);
  });
  return turn;
}

/** run has no name, and the stage table is empty. The nickname used for drafting (the same as the nickname on the tool side). */
const DRAFT_FALLBACK_NAME = "workflow";

type Refusal = Extract<FillWorkflowHoleResult, { ok: false }>;

async function fillOnce(
  ctx: DynamicWorkflowRunFillContext,
  request: DynamicWorkflowRunFillHoleRequest,
): Promise<FillWorkflowHoleResult> {
  const { deps, runs } = ctx;
  const { runId, holeId } = request;
  const entry = runs.get(runId);
  const record = deps.journal.getRun(runId);
  if (entry === undefined && record === undefined) {
    return refuse("run_not_found", `No run with id ${runId}.`);
  }
  // Look at **this process registry** in Feijing: the journal says running, but there is no such thing here. It is the run of another process (or dead process).
  // This service cannot reach its engine. The stopped run points to ResumeWorkflowRun - resume will re-enter the blank and ask again.
  if (!isRunLiveInThisProcess(entry)) {
    const status = entry?.terminal?.status ?? record?.status;
    const hint =
      status === "stopped"
        ? `Run ${runId} is stopped; ResumeWorkflowRun it first, after which the hole asks again.`
        : status === "completed" || status === "errored"
          ? `Run ${runId} has ended (${status}); nothing is waiting.`
          : `Run ${runId} is not in flight in this session.`;
    return refuse("hole_not_waiting", hint);
  }

  // 2. Run the current script (the one on the entry is the one held by the engine: a completion will replace it simultaneously). Read only when it's your turn -
  //    The preceding completion has replaced it with a valid script with that function body.
  const scriptText = entry.scriptText;
  const workflow = createWorkflowProgram(scriptText);
  const before = collectSites(workflow);
  const site = before.holes.find((hole) => hole.id === holeId);
  if (site === undefined) {
    const known = before.holes.map((hole) => `${hole.id} (${hole.name ?? "?"})`).join(", ");
    return refuse(
      "hole_not_waiting",
      `${holeId} is not a hole of run ${runId}${known === "" ? "" : `; its holes are ${known}`}.`,
    );
  }
  if (site.body !== undefined) {
    return refuse("hole_not_waiting", `${holeId} of run ${runId} is already filled.`);
  }

  // 3. Splicing + analysis of the same submission (9012 and other authoring rules are included).
  const spliced = spliceHoleBody(scriptText, before, holeId, request.body);
  if (spliced === undefined) {
    return refuse("hole_not_waiting", `${holeId} of run ${runId} cannot take a body.`);
  }
  // The model name can only be taken from the binding table of this run (see unboundFillModelDiagnostics): the table is on the entry, and the completion is serialized by run.
  // So what you read here is the one that the subagent will check when establishing a session.
  const analysis = analyzeWorkflowScript(spliced.text);
  const diagnostics = analysis.ok
    ? unboundFillModelDiagnostics(analysis.modelReferences, entry.modelBindings)
    : analysis.diagnostics;
  if (diagnostics.length > 0) {
    return {
      ok: false,
      reason: "compile_failed",
      message: `The effective script does not compile (${diagnostics.length} diagnostic${
        diagnostics.length === 1 ? "" : "s"
      }); nothing was spliced and the hole is still waiting.`,
      diagnostics: mapFillDiagnostics({
        diagnostics,
        effectiveText: spliced.text,
        body: request.body,
        insertedAtLine: spliced.insertedAtLine,
        insertedLines: spliced.insertedLines,
      }),
    };
  }

  // 4. Stability review before compiling the product: Compilation (schema synthesis, lowering) is in vain for a script whose id will be misaligned.
  const effective = createWorkflowProgram(spliced.text);
  const after = collectSites(effective);
  const stability = checkSiteStability(
    before,
    after,
    holeId,
    spliced.insertedAtLine,
    spliced.insertedLines,
  );
  if (!stability.ok) {
    deps.logger?.error?.("Dynamic workflow hole fill renumbered an existing site", undefined, {
      detail: stability.detail,
      event: "dynamic_workflow.fill.ids_unstable",
      holeId,
      module: "bootstrap.app",
      runId,
    });
    return refuse(
      "fill_ids_unstable",
      `The compiled effective script renumbered an existing site (${stability.detail}). This is a host fault, not a problem with the body; the hole is still waiting.`,
    );
  }
  const compiled = compileProgram(spliced.text, effective, after);
  const code = compiled.holeBodies[holeId];
  if (code === undefined) {
    // The splicing is successful and the stability is passed. However, lowering does not provide a blank function body: it can only be the result of the analyzer and lowering.
    // Contract drift. Report host faults instead of passing undefined to the engine.
    return refuse(
      "fill_ids_unstable",
      `Lowering produced no body for ${holeId}; this is a host fault and the hole is still waiting.`,
    );
  }

  // 5. Hand it over to the engine (a synchronization step: change the table, write back the valid script, record hole-filled, and release the parked branch). No draft
  //    Run first creates a copy (see the file header), and the path is dropped into the journal along with the event.
  const minted =
    entry.scriptPath === undefined ? await mintDraft(ctx, entry, spliced.text) : undefined;
  const filledBy =
    request.parentSessionId === undefined ? {} : { filledBy: String(request.parentSessionId) };
  const result = entry.control.fillHole({
    siteId: holeId,
    code,
    script: { text: spliced.text, hash: compiled.scriptHash },
    askSpecs: compiled.askSpecs,
    sitePhases: compiled.sitePhases,
    phaseNames: compiled.phases.phaseNames,
    ...(compiled.phases.holes.length === 0 ? {} : { holes: compiled.phases.holes }),
    ...filledBy,
    ...(minted === undefined ? {} : { scriptPath: minted }),
  });
  if (result === undefined || !result.ok) {
    if (minted !== undefined) await discardMintedDraft(ctx, runId, minted);
    const reason = result?.reason;
    deps.logger?.info?.("Dynamic workflow hole fill refused by the engine", {
      event: "dynamic_workflow.fill.refused",
      holeId,
      module: "bootstrap.app",
      reason: reason ?? "engine_unbound",
      runId,
    });
    return refuse(
      "hole_not_waiting",
      reason === "settled"
        ? `Run ${runId} has already settled; nothing is waiting.`
        : `Run ${runId} is not waiting at ${holeId}: it has not reached it yet, or it is already filled.`,
    );
  }

  // 6. The engine accepts it: change the facts on the host side (the script, blank table, and stage table must describe the same script), and then write a draft.
  const previousPhases = phaseNamesOf(workflow, before);
  entry.scriptText = spliced.text;
  entry.holes = compiled.holes;
  entry.phaseNames = compiled.phases.phaseNames;
  if (minted !== undefined) entry.scriptPath = minted;
  else await rewriteDraft(ctx, entry, runId, spliced.text);
  const scriptPath = entry.scriptPath;
  deps.logger?.info?.("Dynamic workflow hole filled", {
    event: "dynamic_workflow.fill.applied",
    holeId,
    module: "bootstrap.app",
    runId,
    ...(scriptPath === undefined ? {} : { scriptPath }),
  });
  return {
    ok: true,
    phasesAdded: compiled.phases.phaseNames.filter((name) => !previousPhases.has(name)),
    ...(scriptPath === undefined ? {} : { scriptPath }),
    scriptText: spliced.text,
  };
}

function refuse(reason: Refusal["reason"], message: string): Refusal {
  return { ok: false, reason, message };
}

/** The phase table of the pre-splicing script (same projection rule), the comparison benchmark of `phasesAdded`. */
function phaseNamesOf(workflow: WorkflowProgram, table: SiteTable): Set<string> {
  return new Set(collectPhaseNames(projectControlFlow(interpret(workflow, table))).phaseNames);
}

/**
 * In-place rewriting of the draft (docs/dynamic-workflow/launch.md "The draft after a fill"): run Rewrite when there is a draft
 * The file and path remain unchanged - this is the only exception to "the draft is never overwritten behind the model", and it is this write that the model wants.
 * Try your best: If you can't write it in, just write a warn, and the path is still the same (the file is still there, but the content is old, and the log explains the reason).
 */
async function rewriteDraft(
  ctx: DynamicWorkflowRunFillContext,
  entry: RunRegistryEntry,
  runId: string,
  text: string,
): Promise<void> {
  if (entry.scriptPath === undefined) return;
  try {
    await writeFile(entry.scriptPath, text, "utf8");
  } catch (error) {
    ctx.deps.logger?.warn?.("Dynamic workflow draft could not be rewritten after a fill", {
      errorMessage: error instanceof Error ? error.message : String(error),
      event: "dynamic_workflow.fill.draft_rewrite_failed",
      module: "bootstrap.app",
      runId,
      scriptPath: entry.scriptPath,
    });
  }
}

/**
 * A run without a draft will cast a copy according to the inline rules (the rules are in the tool layer and injected by deps); if the run fails (no injection, cannot be written), the response will be returned.
 * `undefined` - completion succeeds as usual, but there is no path in the reply.
 */
async function mintDraft(
  ctx: DynamicWorkflowRunFillContext,
  entry: RunRegistryEntry,
  text: string,
): Promise<string | undefined> {
  const minted = await ctx.deps.writeWorkflowDraft?.({
    cwd: entry.cwd,
    name: entry.name ?? entry.phaseNames?.[0] ?? DRAFT_FALLBACK_NAME,
    source: text,
  });
  return minted?.path;
}

/** The engine rejected this completion: no one has seen the draft just created for it, so delete it (see file header); if it cannot be deleted, just log it. */
async function discardMintedDraft(
  ctx: DynamicWorkflowRunFillContext,
  runId: string,
  path: string,
): Promise<void> {
  try {
    await rm(path, { force: true });
  } catch (error) {
    ctx.deps.logger?.warn?.(
      "Dynamic workflow draft minted for a refused fill could not be removed",
      {
        errorMessage: error instanceof Error ? error.message : String(error),
        event: "dynamic_workflow.fill.minted_draft_orphaned",
        module: "bootstrap.app",
        runId,
        scriptPath: path,
      },
    );
  }
}
