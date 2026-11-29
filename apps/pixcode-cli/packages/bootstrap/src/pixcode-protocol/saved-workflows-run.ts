// Two methods starting from a run (docs/dynamic-workflow/transcript-and-notifications.md
// "Saving the run, and running it again"): Save the script run by this run as a definition and answer
// "Which saved workflow does this run correspond to?"
//
// The same discipline as saved-workflows.ts (parser, serializer, name rule and type checker are only taken from @pixcode/core,
// Invariant 3), the file is divided only to guard the 400-line door.
//
// Why save **not collect the script** only the runId: the text to be written is the copy actually executed by this run, and it is in the journal
// inside(`scriptText`). There are two things that break about going through the caller: the modified run should save its share, and the tool line
// In the old dialogue where the input parameters were snapshotted into a preview, the caller did not have a complete script at all.
import {
  SavedWorkflowMetaSchema,
  isValidSavedWorkflowName,
  type SavedWorkflowScope,
} from "@pixcode/contracts";
import {
  analyzeScript,
  findSavedWorkflowShadowing,
  listSavedWorkflows,
  resolveSavedWorkflow,
  saveSavedWorkflow,
  savedWorkflowExists,
  savedWorkflowPath,
  savedWorkflowRoot,
  type ResolvedSavedWorkflow,
} from "@pixcode/core";
import {
  pixcodeWorkflowsForRunParamsSchema,
  pixcodeWorkflowsSaveParamsSchema,
  type PixCodeSavedWorkflowEntry,
  type PixCodeWorkflowsForRunResult,
  type PixCodeWorkflowsSaveResult,
} from "@pixcode/shared";
import type { RunRecord } from "@pixcode/dynamic-workflow";
import { resolveDynamicWorkflowJournalStore } from "../app/dynamic-workflow-run-service.js";
import { parseParams, type PixCodeProtocolAgentServerContext } from "./server-types.js";

/** The upper bound of the diagnostic return to the GUI: only the first few items can be placed in the pop-up layer, and the complete diagnosis belongs to the model path. */
const SAVE_DIAGNOSTICS_MAX_LINES = 5;
const SAVE_DIAGNOSTICS_MAX_CHARS = 1_000;

/**
 * The upper bound on the number of files to be scanned by script comparison. The definition of an item is one to two orders of magnitude; giving a constant is just to make the exception directory
 * (Someone poured thousands of files into `.pixcode/workflows/`) This will not turn a query into a full read.
 */
const SCRIPT_MATCH_SCAN_LIMIT = 50;

function scopeOf(params: { scope?: SavedWorkflowScope }): SavedWorkflowScope {
  return params.scope ?? "project";
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function boundedDiagnostics(
  diagnostics: readonly { line: number; column: number; message: string }[],
): string {
  const text = diagnostics
    .slice(0, SAVE_DIAGNOSTICS_MAX_LINES)
    .map((diagnostic) => `L${diagnostic.line}:C${diagnostic.column} ${diagnostic.message}`)
    .join("\n");
  return text.length > SAVE_DIAGNOSTICS_MAX_CHARS
    ? `${text.slice(0, SAVE_DIAGNOSTICS_MAX_CHARS)}…`
    : text;
}

/** Parse result → protocol entry (same shape as the line of `workflows/list`, excluding script body). */
function entryOf(resolved: ResolvedSavedWorkflow): PixCodeSavedWorkflowEntry {
  return {
    name: resolved.name,
    description: resolved.meta.description,
    ...(resolved.meta.whenToUse === undefined ? {} : { whenToUse: resolved.meta.whenToUse }),
    ...(resolved.meta.args === undefined ? {} : { args: resolved.meta.args }),
    scope: resolved.scope,
    path: resolved.path,
  };
}

function runRecordOf(
  context: PixCodeProtocolAgentServerContext,
  runId: string,
): RunRecord | undefined {
  const journal = resolveDynamicWorkflowJournalStore(context.deps.sessionStore);
  return journal?.getRun(runId);
}

/**
 * Complete the "direct save" of the card: press runId to get the script, and press the same set of rules of SaveWorkflow to place it.
 *
 * The order is intentionally consistent with the tool: name legality → script availability → coverage determination → type checking → write. Override type checking
 * Previously, it was because "there is already one with the same name" was a question that the caller had to answer first, and when compilation failed, not a single byte was written.
 */
export async function saveSavedWorkflowFromRunOp(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
): Promise<PixCodeWorkflowsSaveResult> {
  const params = parseParams(pixcodeWorkflowsSaveParamsSchema, rawParams);
  const cwd = params.workspace.workspacePath;
  const scope = scopeOf(params);
  // The name is spelled a priori followed by the path: this order is the line of defense that the path crosses itself (same argument for store.ts).
  if (!isValidSavedWorkflowName(params.name)) return { ok: false, reason: "invalid_name" };
  // Shared is aligned verbatim with the contracts meta schema, but the serializer recognizes the contracts share; once again,
  // Let "drift on both sides" explode here instead of writing a file that you can't read back (same as updateMeta).
  const meta = SavedWorkflowMetaSchema.parse(params.meta);

  const record = runRecordOf(context, params.runId);
  if (record === undefined) return { ok: false, reason: "run_not_found" };
  const script = record.scriptText;
  // scriptText is dropped into the library starting from workflow-live-run; earlier records do not have the original script text that can be saved.
  if (script === undefined) return { ok: false, reason: "script_missing" };

  const path = savedWorkflowPath(savedWorkflowRoot(cwd, scope), params.name);
  // Overwriting is the user's decision, not a side effect of a save: reject it without saying it wants to be overwritten, and it is up to the caller to issue a warning and try again.
  if (params.overwrite !== true && savedWorkflowExists({ cwd, name: params.name, scope })) {
    return { ok: false, reason: "target_exists", path };
  }

  const analysis = analyzeScript(script);
  if (!analysis.ok) {
    return {
      ok: false,
      reason: "compile_failed",
      path,
      detail: boundedDiagnostics(analysis.diagnostics),
    };
  }

  const shadowing = findSavedWorkflowShadowing({ cwd, name: params.name, scope });
  try {
    const written = saveSavedWorkflow({ cwd, name: params.name, meta, script, scope });
    return {
      ok: true,
      name: params.name,
      scope: written.scope,
      path: written.path,
      // Re-judge at the moment of writing, without copying the parameters (the same reason for SaveWorkflow handler).
      overwritten: written.overwritten,
      ...(shadowing === undefined ? {} : { shadowing }),
    };
  } catch (error) {
    // Write failure (read-only mount, permission) is a business branch, not a protocol error: the GUI should draw it in the pop-up layer.
    return { ok: false, reason: "write_error", path, detail: describeError(error) };
  }
}

/**
 * "Which saved workflow does this run correspond to?" The three rules are returned if they are hit in order (the same order of spec):
 *
 * 1. **What the dialogue says**: The model has been saved and claimed by SaveWorkflow (input parameter `run_id`), and the caller puts the name
 *    Transcribe it into a candidate and submit it. It still needs to be parsed here - the user later deleted that copy, and it is no longer true.
 * 2. **Run**: The text of a certain definition is the same byte by byte as the script saved by this run. "Direct save" structure of GUI
 *    It falls on this line, and it still holds true after the dialogue is gone.
 * 3. **run is called**: The name of a certain definition is the same as the run name - this is the rule used by the hub to attribute run history to workflows.
 *    So a run started from the hub is naturally "saved".
 *
 * When no run records are found, only 2 and 3 are skipped (candidates still count): an unfound run should not cause the entire query to fail.
 */
export async function findSavedWorkflowForRunOp(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
): Promise<PixCodeWorkflowsForRunResult> {
  const params = parseParams(pixcodeWorkflowsForRunParamsSchema, rawParams);
  const cwd = params.workspace.workspacePath;
  const record = runRecordOf(context, params.runId);
  // It has nothing to do with whether the actual parameter is hit or not: it serves the prefilling of the actual parameter window of "run again", and it is given when run.
  const runArgs = record?.args === undefined ? {} : { runArgs: record.args };

  for (const candidate of params.candidates ?? []) {
    if (!isValidSavedWorkflowName(candidate.name)) continue;
    const resolved = resolveSavedWorkflow({
      cwd,
      name: candidate.name,
      ...(candidate.scope === undefined ? {} : { scope: candidate.scope }),
    });
    if (resolved.ok) return { entry: entryOf(resolved), match: "candidate", ...runArgs };
  }

  const script = record?.scriptText;
  if (script !== undefined) {
    // The project file precedes the global file: the direction of the mask with the same name is this direction. If the content is the same, it should also be reported to the project.
    for (const scope of ["project", "global"] as const) {
      const listed = listSavedWorkflows({ cwd, scope });
      for (const entry of listed.entries.slice(0, SCRIPT_MATCH_SCAN_LIMIT)) {
        const resolved = resolveSavedWorkflow({ cwd, name: entry.name, scope });
        if (resolved.ok && resolved.script === script) {
          return { entry: entryOf(resolved), match: "script", ...runArgs };
        }
      }
    }
  }

  const name = record?.name;
  if (name !== undefined && isValidSavedWorkflowName(name)) {
    // Undirected: Project files first-wins, the same as all name-based searches outside the hub.
    const resolved = resolveSavedWorkflow({ cwd, name });
    if (resolved.ok) return { entry: entryOf(resolved), match: "name", ...runArgs };
  }

  return { ...runArgs };
}
