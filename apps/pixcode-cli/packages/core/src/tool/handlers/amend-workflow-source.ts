// ============================================================
// AmendWorkflow - Which script should be run for this revision?
// ============================================================
//
// There are three sources of scripts, which are grouped into the same set of fields: `path` (normal: a script file modified in place), `script` (the entire inline copy),
// Neither will be given (the one saved by the precursor will be used). Split from resolveInput body (amend-workflow-resolve.ts)
// The reason is the same as `create-workflow-source.ts`: This is the place to **read the world** (script files, precursor archived scripts),
// The handler is the place that changes the world. When the two are mixed together, the next person will naturally read the disk again in the handler, and the confirmation window will see
// It is no longer the byte that will be executed.

import {
  AMEND_WORKFLOW_SOURCE_ERROR,
  AmendWorkflowInputSchema,
  type AmendWorkflowInput,
  type AmendWorkflowPredecessor,
  type DynamicWorkflowRunPort,
  type DynamicWorkflowRunSnapshot,
} from "@pixcode/contracts";
import type { ToolHandlerFailure } from "../types.js";
import { normalizeWorkflowMaxConcurrency } from "./create-workflow-source.js";
import { readWorkflowScriptFile } from "./workflow-path-source.js";

/**
 * Local failure code table. The value is just a log bit (the executor is projected into `code: "N"`), and the discrimination key is in the message prefix;
 * `run_not_found` reuses the same key and code of the introspection table ("the referenced run does not exist" is the same thing on the three tools).
 * Programming from 21 onwards is only for visual non-collision with the introspection table (1/2) and ResumeWorkflowRun (11–15).
 */
export const AMEND_WORKFLOW_ERROR_CODE = {
  AMEND_UNAVAILABLE: 21,
  MISSING_BOUNDARIES: 22,
  SUBAGENT_MODEL: 23,
  SCRIPT_UNCHANGED: 24,
  SCRIPT_FILE: 25,
  SCRIPT_UNAVAILABLE: 26,
  // Only change the three rejections of the concurrent route (docs/dynamic-workflow/launch.md "Changing only the
  // parallelism of a live run"); none of the three can run.
  RETUNE_UNCHANGED: 27,
  RUN_SETTLED: 28,
  NOT_RETUNABLE: 29,
  HELD_ELSEWHERE: 30,
} as const;

/** The code for parameter level violation (given by both sources) is the same 400 as `CreateWorkflow`. */
const AMEND_WORKFLOW_INPUT_FAILURE_CODE = 400;

/**
 * The revision script ** gives at most one **, which is only true for the input parameters sent by the model (the reason is the same as `validateCreateWorkflowSource`: normalization
 * After that, if `script` and `path` are present at the same time, it is a legal execution state). Not giving both is not a violation - it is "following the predecessor's script".
 */
export function validateAmendWorkflowSource(input: unknown): { result: true } | ToolHandlerFailure {
  const parsed = AmendWorkflowInputSchema.safeParse(input);
  if (!parsed.success) return { result: true };
  if (parsed.data.script !== undefined && parsed.data.path !== undefined) {
    return {
      result: false,
      errorCode: AMEND_WORKFLOW_INPUT_FAILURE_CODE,
      message: AMEND_WORKFLOW_SOURCE_ERROR,
    };
  }
  return { result: true };
}

/**
 * Both sources are omitted, but there is no script to follow. Both reasons have the same key: the next step for the model is the same thing - hand in the script.
 *
 *   - `record`: There is no script in the predecessor record (the old run before the script was dropped into the library);
 *   - `host`: This session does not have a run port, or the port does not have `getScript` (old host).
 */
export function scriptUnavailableFailure(
  runId: string,
  cause: "record" | "host",
): ToolHandlerFailure {
  const why =
    cause === "record"
      ? `run ${runId} has no stored script to keep (it predates script persistence)`
      : `this host cannot read run ${runId}'s stored script`;
  return {
    result: false,
    errorCode: AMEND_WORKFLOW_ERROR_CODE.SCRIPT_UNAVAILABLE,
    message: `workflow_amend_script_unavailable: ${why}, so the script cannot be omitted here — pass the whole script as \`script\`, or its file as \`path\`. Nothing was stopped or created.`,
  };
}

/**
 * Three-state normalization of concurrency upper bounds (docs/dynamic-workflow/concurrency.md "Two bounds on a run"):
 *
 *   - number → rounded down to at least 1, with no upper limit (counting above the default concurrency counts the same as below it);
 *   - `null` → Release, the key disappears (the new run runs on the default concurrency);
 *   - Omitted → Use the upper bound of the predecessor, **as is**. Snapshots only take `maxConcurrency` when they are not equal to the default, so "precursor"
 *     "Not set" and "Front drive running on default" are the same thing here: also the key disappears; a front drive that has been turned up changes its data
 *     Pass it on.
 *
 * The three states only live here: after the confirmation window and handler, they only face "a number or nothing". **The only exception is in-place concurrency**
 * Which route (amend-workflow-retune.ts): `retuneConcurrency` receives `number | null` by itself, and the default number is concurrent
 * Only the port knows it, the tool shouldn't guess a second time.
 */
export function resolveAmendMaxConcurrency(
  requested: number | null | undefined,
  inherited: number | undefined,
): { max_concurrency?: number } {
  if (requested === null) return {};
  const resolved = requested ?? inherited;
  if (resolved === undefined) return {};
  return { max_concurrency: normalizeWorkflowMaxConcurrency(resolved) };
}

/**
 * Predecessor fact block (docs/dynamic-workflow/launch.md "From call to run" step 2). resolveInput vs. in-place
 * The fallback loop for debugging concurrency (rereading a snapshot in a settlement race) shares this derivation, so that there is no need for two places to worry about "what is the status of this run now?"
 * Give different answers.
 */
export function describePredecessor(
  snapshot: DynamicWorkflowRunSnapshot,
  sessionId: string | undefined,
): AmendWorkflowPredecessor {
  // The `status` of the snapshot is the common word for the tracker (stopped is folded into canceled...); the real word is in `runStatus`, only in
  // The final state is present - all non-final states are pronounced running (pending here is no different from running: both are stopped by amend).
  const status = snapshot.runStatus ?? "running";
  return {
    ...(snapshot.name === undefined ? {} : { name: snapshot.name }),
    status,
    ...(snapshot.stopReason === undefined ? {} : { stop_reason: snapshot.stopReason }),
    owned_by_this_session:
      sessionId !== undefined &&
      snapshot.parentSessionId !== undefined &&
      snapshot.parentSessionId === sessionId,
  };
}

/** Normalized script fields (three sources are of the same shape), plus the file writing method and "whether to inherit" that should be seen on the model interface. */
export type AmendScriptResolution =
  | {
      result: true;
      fields: { script: string; path?: string; script_line_offset?: number };
      described?: string;
      inherited: boolean;
    }
  | ToolHandlerFailure;

/**
 * The three sources are unified into the same set of fields.
 *
 *   - `path`: read files. With metadata blocks the blocks are stripped and declarations ignored - revisions take no arguments (the arguments are the predecessor run
 *     fact, as the journal goes), so there is nothing to verify here; the block still has to be stripped, otherwise it would be considered part of the script
 *     Feed into the compiler.
 *   - `script`: as is.
 *   - Both are omitted: read the copy of the predecessor archive through the port (the same bytes replayed by resume). Read in resolveInput and not in
 *     handler: The confirmation window must draw a picture of the script to be run, and the hook and project rules must also match it, and both of these are
 *     before handler. Empty strings are synonymous with absence - the runtime schema's `.min(1)` does not collect empty scripts. The script still needs to be used
 *     Recognize home once ({@link resolveKeptScriptFile}): If the predecessor script file still has this byte, the new run will continue
 *     Remember it, otherwise `path` is missing and handler writes a new draft according to the rules of "script not from file".
 *
 * When `port` is absent (unconnected host), the first two are as usual, but the third cannot be used and fails on the spot.
 */
export async function resolveAmendScript(options: {
  model: AmendWorkflowInput;
  cwd: string;
  port: DynamicWorkflowRunPort | undefined;
  /** The script file (absolute path) on the predecessor snapshot; used to identify the home when inheriting the script. */
  predecessorScriptPath: string | undefined;
}): Promise<AmendScriptResolution> {
  const { model, cwd, port } = options;
  if (model.path !== undefined) {
    const read = await readWorkflowScriptFile({ cwd, inputPath: model.path });
    if (!read.ok) {
      return {
        result: false,
        errorCode: AMEND_WORKFLOW_ERROR_CODE.SCRIPT_FILE,
        message: `workflow_script_file_unreadable: ${read.message} Nothing was stopped or created.`,
      };
    }
    return {
      result: true,
      inherited: false,
      described: read.file.described,
      fields: {
        script: read.file.script,
        path: read.file.path,
        ...(read.file.bodyLineOffset === 0 ? {} : { script_line_offset: read.file.bodyLineOffset }),
      },
    };
  }
  if (model.script !== undefined) {
    return { result: true, inherited: false, fields: { script: model.script } };
  }
  if (port === undefined || typeof port.getScript !== "function") {
    return scriptUnavailableFailure(model.run_id, "host");
  }
  const stored = await port.getScript(model.run_id);
  if (stored === undefined || stored.length === 0) {
    return scriptUnavailableFailure(model.run_id, "record");
  }
  const kept = await resolveKeptScriptFile({
    cwd,
    scriptPath: options.predecessorScriptPath,
    script: stored,
  });
  return {
    result: true,
    inherited: true,
    ...(kept === undefined ? {} : { described: kept.described }),
    fields: {
      script: stored,
      ...(kept === undefined
        ? {}
        : {
            path: kept.path,
            ...(kept.lineOffset === 0 ? {} : { script_line_offset: kept.lineOffset }),
          }),
    },
  };
}

/**
 * Inherited script recognition: If the script file written down by the predecessor is **at this moment**
 * The same bytes are still read out, and the new run will continue to remember this file - the script has not changed, the file has not changed, it is the new run's
 * Script file, it will still be edited for the next revision of the model. The tool inheritance and GUI "configuration" share this article.
 *
 * If there is any mismatch (the file has not been recorded in the predecessor, the file is gone, cannot be read, or has been modified), `undefined` will be returned: the caller's
 * "Script not from file" Write a new draft. Never write a file whose contents are no longer this script to a new run - that would make
 * The diagnostic line number and "go edit that file" both point to another piece of code.
 */
export async function resolveKeptScriptFile(options: {
  cwd: string;
  scriptPath: string | undefined;
  script: string;
}): Promise<{ path: string; described: string; lineOffset: number } | undefined> {
  if (options.scriptPath === undefined) return undefined;
  const read = await readWorkflowScriptFile({ cwd: options.cwd, inputPath: options.scriptPath });
  if (!read.ok || read.file.script !== options.script) return undefined;
  return {
    path: read.file.path,
    described: read.file.described,
    lineOffset: read.file.bodyLineOffset,
  };
}

/**
 * "The file has not been modified" pre-check.
 *
 * This is only true for the ** `path` given by the ** model: What this network wants to catch is that ** forgot to edit **, and pasted the script again, or stated clearly that "the script does not move"
 * (Both sources omitted) Neither is that error. This is only true if nothing has been changed in this call - and `max_concurrency` is set
 * or the revision of `subagent_model` has its own meaning, it is reasonable for the script to be unchanged (`null` counts as "passed": it is a one-time
 * explicit release).
 *
 * `getScript` is an optional member of the port, and in its absence this precheck is skipped: it is a convenience, not a gate to correctness.
 */
export async function refuseUnchangedScript(options: {
  port: DynamicWorkflowRunPort;
  /** Input parameters sent by the model (before normalization): The `path` backfilled when inherited is not counted as "given by the model". */
  model: AmendWorkflowInput;
  resolvedScript: string;
  described: string | undefined;
}): Promise<ToolHandlerFailure | undefined> {
  const { port, model, resolvedScript, described } = options;
  if (model.path === undefined) return undefined;
  if (model.max_concurrency !== undefined || model.subagent_model !== undefined) return undefined;
  if (typeof port.getScript !== "function") return undefined;

  const previous = await port.getScript(model.run_id);
  if (previous === undefined || previous !== resolvedScript) return undefined;
  return {
    result: false,
    errorCode: AMEND_WORKFLOW_ERROR_CODE.SCRIPT_UNCHANGED,
    message: `workflow_script_unchanged: ${described ?? model.path} is byte-for-byte the script run ${model.run_id} was started with, so amending it would repeat that run exactly. Edit the file first, then call AmendWorkflow again with the same \`path\`; to change only the settings, pass them and omit \`path\`; to continue a stopped run under the same script, use ResumeWorkflowRun. Nothing was stopped or created.`,
  };
}
