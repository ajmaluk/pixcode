// ============================================================
// FillWorkflowHole: confirm everything before (resolveInput fails with its structuring)
// ============================================================
// docs/dynamic-workflow/launch.md「The `FillWorkflowHole` tool」→「Input and output」「Approval」.
//
// Detached from fill-workflow-hole.ts (same division as amend-workflow-resolve.ts): there are handlers and tools
// Statement, this is the only read port in the whole process - normalize the input parameters of the model into "execution facts that will occur": bytes of the function body
// (Inline or read file), whether the blank is what this run is waiting for, whether it returns to the original session, and where the draft is. Afterwards, the permissions, confirmation window and
// The handler only faces a function body and a `hole` fact block.

import { readFile } from "node:fs/promises";
import {
  FILL_WORKFLOW_HOLE_SOURCE_ERROR,
  FillWorkflowHoleInputSchema,
  type DynamicWorkflowRunHole,
  type DynamicWorkflowRunPort,
  type DynamicWorkflowRunSnapshot,
  type FillWorkflowHoleHole,
  type FillWorkflowHoleInput,
} from "@pixcode/contracts";
import type {
  ToolHandlerFailure,
  ToolInputResolutionContext,
  ToolInputResolutionResult,
} from "../types.js";
import { spliceHoleBodyPreview } from "./fill-workflow-hole-splice.js";
import { resolveWorkflowScriptFilePath } from "./workflow-path-source.js";
import { workflowRunNotFoundFailure } from "./workflow-run-introspection.js";
import { describeWorkflowScriptPath } from "./workflow-script-path.js";

/**
 * Local failure code table. The value is just a log bit (the executor is projected into `code: "N"`), and the discrimination key is in the message prefix;
 * `run_not_found` reuses the same key and code of the introspection table. Starting from 31, compiled only for introspection table (1/2), ResumeWorkflowRun (11–15),
 * ResolveWorkflowQuestion (21–24), AmendWorkflow (21–29) do not collide visually - the numerical spaces of each table are independent of each other.
 */
export const FILL_WORKFLOW_HOLE_ERROR_CODE = {
  FILL_UNAVAILABLE: 31,
  HOLE_NOT_WAITING: 32,
  FILL_UNCHANGED: 33,
  FILL_FILE: 34,
  IDS_UNSTABLE: 35,
  BODY_UNAVAILABLE: 36,
} as const;

/** The code for input parameter level violation (the source is not exactly one) is the same as 400 for CreateWorkflow / AmendWorkflow. */
const FILL_WORKFLOW_HOLE_INPUT_FAILURE_CODE = 400;

/**
 * The source of the function body is exactly one, and it is only true for the input parameters sent by the model (after normalization, it is legal for `script` and `path` to be present at the same time
 * Execution state: The bytes of `path` are read into `script`). Giving neither is a violation - there is no function body that can be used.
 */
export function validateFillWorkflowHoleSource(
  input: unknown,
): { result: true } | ToolHandlerFailure {
  const parsed = FillWorkflowHoleInputSchema.safeParse(input);
  if (!parsed.success) return { result: true };
  const sources = [parsed.data.script, parsed.data.path].filter((value) => value !== undefined);
  if (sources.length === 1) return { result: true };
  return {
    result: false,
    errorCode: FILL_WORKFLOW_HOLE_INPUT_FAILURE_CODE,
    message: FILL_WORKFLOW_HOLE_SOURCE_ERROR,
  };
}

// ------------------------------------------------------------
// Last rejected attempt (`fill_unchanged` in docs/dynamic-workflow/launch.md)
// ------------------------------------------------------------
// "One byte of `path` is equal to the last rejected copy of this blank." I forgot to edit it, so I need to catch it before opening the window. One table per session,
// The key is (session, run, hole): handler records the bytes when the port reports `compile_failed`, resolveInput
// `path` submits the comparison. Only true for `path` - pasting it inline will create a new fill file, which is another bug, says the diagnostic.

const rejectedFills = new Map<string, string>();

function rejectionKey(sessionId: string | undefined, runId: string, holeId: string): string {
  return `${sessionId ?? ""}\u0000${runId}\u0000${holeId}`;
}

export function rememberRejectedFill(
  sessionId: string | undefined,
  runId: string,
  holeId: string,
  body: string,
): void {
  rejectedFills.set(rejectionKey(sessionId, runId, holeId), body);
}

/** For testing: Clear the "Last Rejection" table so that test cases do not see each other. */
export function resetFillWorkflowHoleRejectionsForTests(): void {
  rejectedFills.clear();
  preview = undefined;
}

// ------------------------------------------------------------
// Preview of the confirmation window (docs/dynamic-workflow/launch.md "Approval")
// ------------------------------------------------------------
// prepareApproval is synchronous and only gets the input parameters, and the effective script needs to read the port (run script) to spell it out. so
// After resolveInput is put together, it is recorded in a **single slot**, and prepareApproval is claimed by (run, hole, body) - with
// The single-slot memory of workflow-script-analysis.ts has the same attitude: the only repetitions worthy of convergence are this set of immediately preceding and following calls.

/** A preview in a single slot: valid script, plus run's model binding table (which prepareApproval determines the model named in the function body). */
export interface FillPreview {
  effectiveScript: string;
  modelBindings: Record<string, string>;
}

let preview: ({ runId: string; holeId: string; body: string } & FillPreview) | undefined;

/** prepareApproval gets the preview: if the input parameters match, the valid script and binding table will be given, otherwise `undefined` (the window will be opened, but there will be no picture). */
export function takeFillPreview(
  runId: string,
  holeId: string,
  body: string,
): FillPreview | undefined {
  if (preview === undefined) return undefined;
  if (preview.runId !== runId || preview.holeId !== holeId || preview.body !== body)
    return undefined;
  return { effectiveScript: preview.effectiveScript, modelBindings: preview.modelBindings };
}

// ------------------------------------------------------------
// resolveInput
// ------------------------------------------------------------

/**
 * The only read port in the whole process: parse `run_id` + `hole_id` into `hole` fact block and backfill the input parameters.
 *
 * The order cannot be changed: run search (if it does not exist, it means `run_not_found`, which has nothing to do with the function body) → Leave blank to see if it is waiting (final state run,
 * Unknown ids and those that have been patched are all closed here - if you don't pop up the confirmation window, you are doomed to fail) → Finalize the function body (read the file; the named file cannot be read)
 * → Byte(`fill_unchanged`) → Backfill fact block, spell preview. **Unconditional coverage** Any `hole` given by the model:fake has no effect.
 *
 * When the port is absent (unconnected host), the function body is settled as usual and released as is: the handler will return a structured failure of "This session cannot be completed."
 * If the permission side cannot read `hole`, just ask as usual.
 */
export async function resolveFillWorkflowHoleInput(
  input: unknown,
  context: ToolInputResolutionContext,
): Promise<ToolInputResolutionResult> {
  const parsed = FillWorkflowHoleInputSchema.safeParse(input);
  if (!parsed.success) return { result: true, input };
  const cwd = context.workingDirectory ?? ".";
  const { hole: _forged, ...model } = parsed.data;
  void _forged;
  const port = context.dynamicWorkflowRunPort;
  if (port === undefined) {
    const body = await resolveFillBody(model, cwd);
    if (!body.result) return body;
    return { result: true, input: { ...model, ...body.fields } satisfies FillWorkflowHoleInput };
  }

  const snapshot = await port.getTask(model.run_id);
  if (snapshot === undefined) return runNotFoundFailure(model.run_id);
  const waiting = findWaitingHole(snapshot, model.run_id, model.hole_id);
  if (waiting !== undefined && "result" in waiting) return waiting;

  const body = await resolveFillBody(model, cwd);
  if (!body.result) return body;
  if (model.path !== undefined) {
    const rejected = rejectedFills.get(
      rejectionKey(context.sessionId, model.run_id, model.hole_id),
    );
    if (rejected !== undefined && rejected === body.fields.script) {
      return unchangedFillFailure(body.described ?? model.path, model.run_id, model.hole_id);
    }
  }

  const hole =
    waiting === undefined ? undefined : describeHole(snapshot, waiting, context.sessionId);
  await rememberFillPreview(port, model.run_id, model.hole_id, body.fields.script, snapshot);
  return {
    result: true,
    input: {
      ...model,
      ...body.fields,
      ...(hole === undefined ? {} : { hole }),
    } satisfies FillWorkflowHoleInput,
  };
}

function runNotFoundFailure(runId: string): ToolHandlerFailure {
  const base = workflowRunNotFoundFailure(runId);
  return {
    ...base,
    message: `${base.message} Nothing was filled: \`run_id\` pointed at a run that does not exist — take it from the hole notification or from ListWorkflowRuns.`,
  };
}

/**
 * Is this blank space what run is waiting for? All three types of "no" return `hole_not_waiting`, and the message indicates which one it is.
 * (Rejection table of docs/dynamic-workflow/launch.md): run is no longer flying (when stopped, it points to ResumeWorkflowRun - after recovery
 * Leave it blank and the question will be asked again), the ID is unknown or has not arrived yet, and has been added. When the snapshot does not have a `holes` table (old host), it returns `undefined`:
 * No way to judge, leave it to the port.
 */
function findWaitingHole(
  snapshot: DynamicWorkflowRunSnapshot,
  runId: string,
  holeId: string,
): DynamicWorkflowRunHole | ToolHandlerFailure | undefined {
  const status = snapshot.runStatus;
  if (status === "stopped") {
    return notWaitingFailure(
      `run ${runId} is stopped (${snapshot.stopReason ?? "unknown reason"}), so nothing is waiting at ${holeId}. Continue it with ResumeWorkflowRun first; the hole will ask again once the script reaches it.`,
    );
  }
  if (status === "completed" || status === "errored") {
    return notWaitingFailure(
      `run ${runId} has already ${status}, so nothing is waiting at ${holeId}.`,
    );
  }
  // Here, the port was released: the window was opened (`holes` was absent, and there was only the bare site ID in the window), and the port was rejected after the user approved it.
  if (snapshot.liveInThisProcess === false) {
    return notWaitingFailure(
      `run ${runId} is not running in this session's process, so this session cannot reach its engine. Only the session that started it can fill ${holeId}: ask the user to do it there. If that session has exited, the run is interrupted; ResumeWorkflowRun brings the hole back.`,
    );
  }
  const holes = snapshot.holes;
  if (holes === undefined) return undefined;
  const entry = holes.find((hole) => hole.siteId === holeId);
  if (entry === undefined) {
    return notWaitingFailure(
      `run ${runId} is not waiting at ${holeId}: no hole with that id has been reached (unknown id, or the script has not got there yet). GetWorkflowRun lists the holes it is waiting at.`,
    );
  }
  if (entry.state !== "waiting") {
    return notWaitingFailure(
      `hole ${holeId} ("${entry.name}") of run ${runId} is already filled; the branch has resumed with that body. To change what it does, edit the run's draft and use AmendWorkflow.`,
    );
  }
  return entry;
}

function notWaitingFailure(detail: string): ToolHandlerFailure {
  return {
    result: false,
    errorCode: FILL_WORKFLOW_HOLE_ERROR_CODE.HOLE_NOT_WAITING,
    message: `hole_not_waiting: ${detail} Nothing was filled.`,
  };
}

function unchangedFillFailure(
  described: string,
  runId: string,
  holeId: string,
): ToolHandlerFailure {
  return {
    result: false,
    errorCode: FILL_WORKFLOW_HOLE_ERROR_CODE.FILL_UNCHANGED,
    message: `fill_unchanged: ${described} is byte-for-byte the body that was just rejected for hole ${holeId} of run ${runId}, so resubmitting it would fail the same way. Edit the file first (the diagnostics name the lines), then call FillWorkflowHole again with the same \`path\`. Nothing was filled.`,
  };
}

/**
 * `hole` fact block. `owned_by_this_session` has been folded into the two conditions of the amend rule (initiated by this session and not by the user)
 * Stopped) - the permission service only reads this bit (docs/dynamic-workflow/launch.md "Approval").
 */
function describeHole(
  snapshot: DynamicWorkflowRunSnapshot,
  entry: DynamicWorkflowRunHole,
  sessionId: string | undefined,
): FillWorkflowHoleHole {
  const owned =
    sessionId !== undefined &&
    snapshot.parentSessionId !== undefined &&
    snapshot.parentSessionId === sessionId &&
    snapshot.stopReason !== "user";
  return {
    name: entry.name,
    type: entry.type,
    ...(snapshot.scriptPath === undefined ? {} : { draft_path: snapshot.scriptPath }),
    ...(entry.line === undefined ? {} : { line: entry.line }),
    owned_by_this_session: owned,
  };
}

/** The normalized function body field (the two sources are of the same shape), plus the file writing method that should be seen on the model surface. */
type FillBodyResolution =
  | { result: true; fields: { script: string; path?: string }; described?: string }
  | ToolHandlerFailure;

/**
 * The two sources are normalized into the same set of fields. `path` reads byte by byte (without stripping any metadata blocks: the fill file contains the statement itself),
 * Read in resolveInput instead of handler - the confirmation window should draw the bytes to be spelled in, and the hook and project rules should also match it.
 */
async function resolveFillBody(
  model: FillWorkflowHoleInput,
  cwd: string,
): Promise<FillBodyResolution> {
  if (model.path !== undefined) {
    const absolute = resolveWorkflowScriptFilePath(cwd, model.path);
    const described = describeWorkflowScriptPath(absolute, cwd);
    try {
      const script = await readFile(absolute, "utf8");
      if (script.length === 0) return fillFileFailure(`${described} is empty`);
      return { result: true, described, fields: { script, path: absolute } };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return fillFileFailure(`${described} could not be read: ${reason}`);
    }
  }
  if (model.script !== undefined) return { result: true, fields: { script: model.script } };
  return {
    result: false,
    errorCode: FILL_WORKFLOW_HOLE_ERROR_CODE.BODY_UNAVAILABLE,
    message: `workflow_fill_body_unavailable: ${FILL_WORKFLOW_HOLE_SOURCE_ERROR}`,
  };
}

function fillFileFailure(detail: string): ToolHandlerFailure {
  return {
    result: false,
    errorCode: FILL_WORKFLOW_HOLE_ERROR_CODE.FILL_FILE,
    message: `workflow_fill_file_unreadable: ${detail}. Pass \`path\` for the fill file a previous result named, or submit the body inline as \`script\`. Nothing was filled.`,
  };
}

/** Once a valid script is written, it will be recorded in a single slot (if the run script cannot be read or cannot be spelled, there will be no preview, and it will never fail). */
async function rememberFillPreview(
  port: DynamicWorkflowRunPort,
  runId: string,
  holeId: string,
  body: string,
  snapshot: DynamicWorkflowRunSnapshot,
): Promise<void> {
  preview = undefined;
  if (typeof port.getScript !== "function") return;
  let stored: string | undefined;
  try {
    stored = await port.getScript(runId);
  } catch {
    return;
  }
  if (stored === undefined || stored.length === 0) return;
  const effectiveScript = spliceHoleBodyPreview(stored, holeId, body);
  if (effectiveScript === undefined) return;
  // The absence of the binding table means that the run has not named the model (the `modelBindings` of the snapshot is only present when the model is named).
  preview = { runId, holeId, body, effectiveScript, modelBindings: snapshot.modelBindings ?? {} };
}
