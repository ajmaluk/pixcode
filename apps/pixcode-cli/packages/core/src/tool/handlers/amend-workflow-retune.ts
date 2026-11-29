// ============================================================
// AmendWorkflow: Just change the concurrency and it will take effect locally
// ============================================================
// docs/dynamic-workflow/launch.md "Changing only the parallelism of a live run"; engine and driver side
// See docs/dynamic-workflow/concurrency.md "Retuning a live run" for how to catch the new upper bound.
//
// A call with just `run_id` and `max_concurrency`, and the predecessor is still alive is not a revision: it moves a number in place,
// run keeps its own id, subagent, transcription, and running ask, and does not stop anything, replace anything, or pop up any windows.
// The reason for separating amend-workflow.ts is the same as amend-workflow-source.ts (400 lines of discipline + one paragraph for each):
// Over there is the revised handler, and here is everything about this route - determination, port calling, model copywriting, and settlement competition.
// Fall back on those facts to re-read during a real revision.

import {
  AmendWorkflowInputSchema,
  isAmendWorkflowOwnedPredecessor,
  type AmendWorkflowInput,
  type AmendWorkflowPredecessor,
  type CreateWorkflowOutput,
  type DynamicWorkflowRunPort,
  type DynamicWorkflowRunRetuneResult,
} from "@pixcode/contracts";
import type { ToolExecutionContext, ToolHandlerFailure } from "../types.js";
import {
  AMEND_WORKFLOW_ERROR_CODE,
  describePredecessor,
  resolveAmendMaxConcurrency,
  resolveAmendScript,
} from "./amend-workflow-source.js";
import { normalizeWorkflowMaxConcurrency } from "./create-workflow-source.js";
import { workflowRunNotFoundFailure } from "./workflow-run-introspection.js";

/**
 * "Nothing has changed except concurrency" (docs/dynamic-workflow/launch.md): What is judged is the shape of the input parameter, not the new field.
 * No matter what `script`, `path`, `subagent_model` and `name` bring, this call will be sent to revise that path——
 * Each of them may change what will be run, and the premise of this path is that "the same script and the same batch of subagents are still running."
 *
 * The same applies to input parameters after normalization: revising that path will always finalize a script, so "no script, but concurrency" can only be
 * Adjust concurrency in place.
 */
export function isConcurrencyOnlyAmend(model: AmendWorkflowInput): boolean {
  return (
    model.max_concurrency !== undefined &&
    model.script === undefined &&
    model.path === undefined &&
    model.subagent_model === undefined &&
    model.name === undefined
  );
}

/**
 * Routing determination in resolveInput (docs/dynamic-workflow/launch.md: routing is the only one that knows both halves of the conditions at the same time
 * that step). If hit, the normalized input parameters without script are returned - after that, prepareApproval releases and handler calls
 * `retuneConcurrency`; if not hit, `undefined` will be returned, and the caller will revise as usual.
 *
 * Three prerequisites are indispensable: the input parameter shape only changes the concurrency, and the predecessor is still alive (try both `pending` and `running`, whether it is alive or not depends on the port)
 * Forget it), the port can connect to this control plane. When the port does not have `retuneConcurrency` (old host), the entire path does not exist. Call
 * Complete today's revision as it is - including the confirmation window for other people's runs.
 */
export function resolveConcurrencyRetuneRoute(options: {
  model: AmendWorkflowInput;
  port: DynamicWorkflowRunPort;
  predecessor: AmendWorkflowPredecessor;
  /** The upper bound on the predecessor snapshot; absent it runs on the default concurrency. */
  inherited: number | undefined;
}): { result: true; input: AmendWorkflowInput } | ToolHandlerFailure | undefined {
  const { model, port, predecessor } = options;
  if (!isConcurrencyOnlyAmend(model)) return undefined;
  if (predecessor.status !== "pending" && predecessor.status !== "running") return undefined;
  if (typeof port.retuneConcurrency !== "function") return undefined;

  // Three states are **not** normalized here: `null` is passed to the port unchanged (see the comment on resolveAmendMaxConcurrency).
  const requested = model.max_concurrency ?? null;
  const defaultConcurrency = port.defaultConcurrency?.();
  const unchanged = refuseUnchangedBound(
    model.run_id,
    requested,
    options.inherited,
    defaultConcurrency,
  );
  if (unchanged !== undefined) return unchanged;
  return {
    result: true,
    input: { run_id: model.run_id, max_concurrency: requested, predecessor },
  };
}

/**
 * The same value ends here - before the hook, before the confirmation window, and the port is not touched once. By default, concurrent reading cannot be performed (the old host does not have
 * When `defaultConcurrency`), `null` cannot be converted into a number, so this network will get out of the way and the port will answer `unchanged` by itself.
 */
function refuseUnchangedBound(
  runId: string,
  requested: number | null,
  inherited: number | undefined,
  defaultConcurrency: number | undefined,
): ToolHandlerFailure | undefined {
  const current = inherited ?? defaultConcurrency;
  const next = requested === null ? defaultConcurrency : normalizeWorkflowMaxConcurrency(requested);
  if (current === undefined || next === undefined || current !== next) return undefined;
  return retuneUnchangedFailure(runId, current, defaultConcurrency);
}

/**
 * The ontology on the handler side: adjusts the port and translates the three responses into model-side results.
 *
 * Return `undefined` has only one meaning - the port answered `not_live` (or the host does not have this control plane at all), this call
 * What is described now is a revision, and whether it is done or not is determined by {@link resolveRetuneFallbackAmend}.
 */
export async function runConcurrencyRetune(
  parsed: AmendWorkflowInput,
  context: ToolExecutionContext,
): Promise<CreateWorkflowOutput | ToolHandlerFailure | undefined> {
  const port = context.dynamicWorkflowRunPort;
  if (port === undefined || typeof port.retuneConcurrency !== "function") return undefined;
  const answer = await port.retuneConcurrency({
    runId: parsed.run_id,
    // The routing decision already guarantees that this is "a number or null"; `?? null` just reads the absence of bypassing normalization as "back to default".
    maxConcurrency: parsed.max_concurrency ?? null,
  });
  if (answer.ok) {
    return {
      diagnostics: [],
      ok: true,
      // Do not enter the background tracker: the run is already in it, and it is the same run from beginning to end, without `backgrounded`
      // There is no contract to speak of, and there is no compiled product to draw (docs/dynamic-workflow/launch.md). `retuned` is **explicit**
      // Judgment block: The consumer should not press "ok and no status" to guess, there are other sources of that shape.
      response: retuneResponse(parsed.run_id, answer),
      retuned: {
        runId: parsed.run_id,
        maxConcurrency: answer.maxConcurrency,
        previous: answer.previous,
        defaultConcurrency: answer.defaultConcurrency,
      },
    } satisfies CreateWorkflowOutput;
  }
  if (answer.reason === "unchanged") {
    return retuneUnchangedFailure(parsed.run_id, answer.current, port.defaultConcurrency?.());
  }
  return undefined;
}

/**
 * Settlement race (docs/dynamic-workflow/launch.md "When the port says `not_live`"): The same input parameter is entered at this moment
 * Describes a revision. Whether it can be done depends on one thing - **whether the window should be opened in that revision**.
 *
 * This session's own run:owner rule, which was not stopped by the user, originally did not open the window, so it was revised as usual, and the script and compilation were postponed.
 * It didn’t happen until this moment (if the script is missing or the editor can’t edit it, I will report my rejection as a revision). Runs run by others, or runs stopped by the user: reject.
 * Not a single window has popped up on this road, so "nothing approved" cannot be converted into "start another run."
 */
export async function resolveRetuneFallbackAmend(
  parsed: AmendWorkflowInput,
  context: ToolExecutionContext,
): Promise<{ result: true; input: AmendWorkflowInput } | ToolHandlerFailure> {
  const port = context.dynamicWorkflowRunPort;
  // The facts need to be read again: run has just settled between the survival determination and the port call, and the part in the parameter still says "running".
  const snapshot = port === undefined ? undefined : await port.getTask(parsed.run_id);
  if (snapshot === undefined) return predecessorNotFoundFailure(parsed.run_id);
  const predecessor = describePredecessor(snapshot, context.sessionId);
  if (!isAmendWorkflowOwnedPredecessor(predecessor)) {
    // Not yet settled (pending, the engine has not been built) and settled are two different words, but the next step is the same: adjust it again.
    return predecessor.status === "pending" || predecessor.status === "running"
      ? notRetunableFailure(parsed.run_id)
      : runSettledFailure(parsed.run_id);
  }
  const script = await resolveAmendScript({
    model: parsed,
    cwd: context.workingDirectory,
    port,
    predecessorScriptPath: snapshot.scriptPath,
  });
  if (!script.result) return script;
  return {
    result: true,
    input: AmendWorkflowInputSchema.parse({
      run_id: parsed.run_id,
      ...script.fields,
      // Falling back to revision returns to "a number or nothing": the value is explicitly given in this call, and there is nothing to inherit.
      ...resolveAmendMaxConcurrency(parsed.max_concurrency, undefined),
      predecessor: {
        ...predecessor,
        ...(script.inherited ? { script_inherited: true as const } : {}),
      },
    }) as AmendWorkflowInput,
  };
}

/** The precursor does not exist: it has the same origin as the resolveInput one (a wrong run id should only have one explanation). */
function predecessorNotFoundFailure(runId: string): ToolHandlerFailure {
  const base = workflowRunNotFoundFailure(runId);
  return {
    ...base,
    message: `${base.message} Nothing was stopped or created: \`run_id\` pointed at a run that does not exist — pass an existing run's ID (see ListWorkflowRuns), or start a fresh run with CreateWorkflow.`,
  };
}

/** The upper bound that is now in effect is read as one sentence; it is equivalent to the default concurrency, which is "without its own bound". */
function describeBoundInForce(
  bound: number | undefined,
  defaultConcurrency: number | undefined,
): string {
  if (bound === undefined || bound === defaultConcurrency) {
    return defaultConcurrency === undefined
      ? "already runs at the default parallelism"
      : `already runs at the default parallelism (at most ${defaultConcurrency} subagents at once)`;
  }
  return bound === 1
    ? "already runs at most 1 subagent at once"
    : `already runs at most ${bound} subagents at once`;
}

/**Same value: nothing is written, nothing is stopped, and the realm that is in effect at the moment is named in the rejection. */
export function retuneUnchangedFailure(
  runId: string,
  current: number | undefined,
  defaultConcurrency: number | undefined,
): ToolHandlerFailure {
  return {
    result: false,
    errorCode: AMEND_WORKFLOW_ERROR_CODE.RETUNE_UNCHANGED,
    message: `workflow_retune_unchanged: run ${runId} ${describeBoundInForce(current, defaultConcurrency)}, so there is nothing to change. Nothing was stopped, created or changed — pass a different \`max_concurrency\`, or a revised script if you meant to amend the run.`,
  };
}

/** Someone else's run has been settled: adjust it again, and revise it from scratch this time, along with the confirmation window it requires. */
export function runSettledFailure(runId: string): ToolHandlerFailure {
  return {
    result: false,
    errorCode: AMEND_WORKFLOW_ERROR_CODE.RUN_SETTLED,
    message: `workflow_run_settled: run ${runId} settled before the new parallelism limit could take hold, so there is nothing running to retune. Nothing was stopped, created or changed — call AmendWorkflow again if you want a new run of it under that limit.`,
  };
}

/** This agent has never held other people's runs (`pending`, the engine has not been built yet): the same next step. */
export function notRetunableFailure(runId: string): ToolHandlerFailure {
  return {
    result: false,
    errorCode: AMEND_WORKFLOW_ERROR_CODE.NOT_RETUNABLE,
    message: `workflow_run_not_retunable: run ${runId} is not being executed by this agent, so its parallelism cannot be changed in place. Nothing was stopped, created or changed — call AmendWorkflow again if you want a new run of it under that limit.`,
  };
}

/**
 * Reply to the model (docs/dynamic-workflow/launch.md): **Name a run, no successor** - the model is based on this
 * You can tell which route you took this time without being told the route itself. When the upper bound is equal to the default concurrency, indicate "(default)", and
 * `CreateWorkflow` draws the same line.
 *
 * ⚠ This text is the **only** fact that survives v4: this path has no display payload (the `retuned` block only goes in-process for
 * As of now, the `toolOutputSchema` of the protocol only has text / display / truncated), and the tool card uses it as a whole line to draw. so it
 * It must be self-sufficient - name the run, name the current upper bound, make it clear that there is no new run - and be stable: changing the word is equivalent to changing the UI.
 * There is a verbatim test for each upper bound pinned in core/tests/amend-workflow-permission.test.ts.
 */
function retuneResponse(
  runId: string,
  answer: Extract<DynamicWorkflowRunRetuneResult, { ok: true }>,
): string {
  const count =
    answer.maxConcurrency === 1
      ? "at most 1 subagent runs at once"
      : `at most ${answer.maxConcurrency} subagents run at once`;
  const bound =
    answer.maxConcurrency === answer.defaultConcurrency ? `${count} (the default)` : count;
  return `Applied to the running run ${runId}; ${bound}. Run ${runId} keeps running under it: nothing was stopped and no new run was started.`;
}
