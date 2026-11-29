// ============================================================
// CreateWorkflow Tool Handler
// ============================================================
// Typechecks a dynamic-workflow script against the facade, and — once the user has
// confirmed at the gate — starts the run in the background through
// `DynamicWorkflowRunPort`.
//
// Two paths, determined by whether the port is injected:
//   1. Port present (production wiring): clean compile + Allow → port.submit → output
//      {status: "backgrounded", backgroundTaskId: runId}, the result is returned to the main agent through the background notification pipeline.
//   2. Port absence (unwired host, single test): Keep the occupancy behavior before wiring - only return the diagnosis and cause-and-effect diagram, and execute nothing.
//
// The bad script path has nothing to do with the port and is completely unchanged: `prepareApproval` cuts off the pop-up window, and the handler returns directly to diagnosis.
// Do not start or build a run (asking the user to approve a piece of code that cannot be compiled will only interrupt the agent's own decision-making with an ineffective decision.
// Correct the error and retry the circuit).

import {
  CreateWorkflowInputJsonSchema,
  CreateWorkflowInputSchema,
  CreateWorkflowOutputJsonSchema,
  CreateWorkflowOutputSchema,
  type CreateWorkflowInput,
  type CreateWorkflowOutput,
  type ModelMessageContent,
  type TraceContext,
  createWorkflowPhaseAlongside,
  createWorkflowPhaseNames,
} from "@pixcode/contracts";
import type {
  ToolApprovalGate,
  ToolEntry,
  ToolExecutionContext,
  ToolHandler,
} from "../types.js";
import { CREATE_WORKFLOW_TOOL_DESCRIPTION } from "./create-workflow-description.js";
import {
  CREATE_WORKFLOW_FAILURE_CODE,
  resolveCreateWorkflowInput,
  validateCreateWorkflowSource,
} from "./create-workflow-source.js";
import {
  describeWorkflowSubagentModel,
  parseWorkflowSubagentModel,
} from "./model-reference.js";
import { boundGraphOfAnalysis, displayOfAnalysis } from "./workflow-analysis-display.js";
import { recordAuthoredWorkflowDraft } from "./workflow-draft-read-state.js";
import { resolveWorkflowDraftName, writeWorkflowDraft } from "./workflow-drafts.js";
import {
  formatWorkflowDiagnosticLines,
  workflowLaunchedScriptSentence,
  workflowSavedDraftNote,
  workflowScriptFileNote,
  type WorkflowScriptLocation,
} from "./workflow-script-notes.js";
import { analyzeScript } from "./workflow-script-analysis.js";
import { describeWorkflowScriptPath } from "./workflow-script-path.js";
import { createWorkflowNeedsSkill, requireDynamicWorkflowSkill } from "./workflow-skill-gate.js";
import {
  allScriptModelsBound,
  describeScriptModelBindings,
  readScriptModelBindings,
  scriptModelSelections,
  unresolvedScriptModelDiagnostics,
  withScriptModelBindingsResolved,
} from "./workflow-script-models.js";
import {
  applyWorkflowSettingsAdjustments,
  describeWorkflowRunSettings,
  readAppliedWorkflowSettings,
  withWorkflowAdjustableSettings,
} from "./workflow-settings-adjustment.js";

const CREATE_WORKFLOW_TOOL_NAME = "CreateWorkflow";
const CREATE_WORKFLOW_TIMEOUT_MS = 15_000;
const CREATE_WORKFLOW_MODEL_BYTES = 24_000;

// The "not executed" NOTE is divided into two sentences according to the path, and each one only says that the path is true. Combined into an old way of writing a constant
// (PLACEHOLDER_HINT) After wiring the engine both assertions turned out to be lies: it said that the execution model was still under development and that the tool only did
// Type checking, while clean script + port presence already really starts a background run. The copywriter is the only reader of the model, and the cost of lying is
// It accordingly abandons the submission or duplicates the submission.
export const DIAGNOSTICS_NOT_EXECUTED_NOTE =
  "NOTE: The workflow was NOT executed — fix the errors above and resubmit.";
export const EXECUTION_UNAVAILABLE_NOTE =
  "NOTE: The workflow was NOT executed — workflow execution is not available in this session, so the script was only typechecked.";

const createWorkflowHandler: ToolHandler = async (input, context) => {
  // The input up to this point has been normalized by resolveInput: `script` must be present, and the two sources are completely isomorphic here.
  // `saved` is just the context (the run tag reads it and the arguments are persisted), the execution does not read a single byte of it - so
  // If a hook rewrites `saved` after normalization, it is **intentionally invalid** and cannot change what will be run.
  const parsed = CreateWorkflowInputSchema.parse(input) as CreateWorkflowInput;
  const script = parsed.script;
  if (script === undefined) {
    // Unable to reach: validateInput has blocked "neither", resolveInput will fill saved into script.
    // If it really happens, it means someone has bypassed the executor life cycle. It is better to tell it than to silently run an empty script.
    throw new Error("CreateWorkflow handler received input without a resolved script");
  }
  const saved = parsed.saved;
  const cwd = context.workingDirectory;

  const analysis = analyzeScript(script);
  // Models named by scripts (docs/dynamic-workflow/launch.md "Models the script names"): `resolveInput` has been
  // The solutions are written into `model_bindings`, and the unbound names are reported here as 9011 - the same path as the compilation error, but the script was changed.
  const modelBindings = readScriptModelBindings(parsed);
  const modelDiagnostics = analysis.ok
    ? unresolvedScriptModelDiagnostics(analysis, modelBindings, context.modelCatalogPort)
    : [];
  const diagnostics = [...analysis.diagnostics, ...modelDiagnostics];
  const ok = analysis.ok && modelDiagnostics.length === 0;
  // The confirmation window and the persistence output read the same static analysis: there are no model calls in between to rewrite the names.
  const causalityGraph = boundGraphOfAnalysis(analysis);

  // A working copy of the inline script is saved regardless of compilation results:
  // A script that cannot be edited cannot go to the confirmation window. The handler is the only place it must pass. Not writing it is equivalent to "the only one that needs to be edited."
  // The script has no file." The analysis is ranked first just for naming: when there is no `name`, the file name takes the first stage name, and the stage name
  // on the picture. The copy of the saved source has been written in resolveInput, but the `path` source has not been written.
  const inlineDraft =
    saved === undefined && parsed.path === undefined
      ? await writeWorkflowDraft({
          cwd,
          name: resolveWorkflowDraftName(parsed.name, causalityGraph),
          source: script,
        })
      : undefined;
  // The bytes of this draft are the `script` of the model this time: it is recorded as the file it has written, and there is no need to read it first when editing next time.
  if (inlineDraft !== undefined) {
    await recordAuthoredWorkflowDraft(context, {
      path: inlineDraft.path,
      source: script,
      toolName: "CreateWorkflow",
    });
  }
  const location = describeScriptLocation(parsed, inlineDraft?.path, cwd);

  if (!ok) {
    return {
      diagnostics,
      ok,
      response: [
        // The saved definition is just a problem with it, not the input of this call; if you don’t name the file, the model
        // You will think that you just wrote something wrong, and then try again as is.
        saved === undefined
          ? "The workflow script has errors:"
          : `The saved workflow '${saved.name}'${saved.path === undefined ? "" : ` (${saved.path})`} has errors:`,
        // If there is a file, press **file line** to report (the line number must be directly pasted into `Edit`); the `diagnostics` array in the output
        // Keep the text lines unchanged—the transcription side shows the text.
        ...formatWorkflowDiagnosticLines(diagnostics, location),
        "",
        diagnosticsNote(parsed, location, cwd),
      ].join("\n"),
      ...(causalityGraph === undefined ? {} : { causalityGraph }),
    } satisfies CreateWorkflowOutput;
  }

  const port = context.dynamicWorkflowRunPort;
  if (port === undefined) {
    // Unwired hosts: Preserve placeholder semantics. Deliberately not downgrade to "pretend to be started" - the model will then wait for a notification that never comes.
    return {
      diagnostics,
      ok,
      response: `The workflow script compiled cleanly.\n\n${EXECUTION_UNAVAILABLE_NOTE}`,
      ...(causalityGraph === undefined ? {} : { causalityGraph }),
    } satisfies CreateWorkflowOutput;
  }

  // What run remembers is always an absolute path: it is part of the run identity, and the session's working directory will change. How to write the model surface
  // Responsible for `location.described` (another way of writing the same absolute path, not another source).
  const scriptPath = resolveSubmittedScriptPath(parsed, inlineDraft?.path);

  // Submission failure (the compiled product is damaged, the journal is unavailable) bubbles up into a tool call failure: it will never be swallowed into a band
  // The successful output of backgroundTaskId will cause the background tracker to poll for a run that does not exist.
  const submitted = await port.submit(
    {
      scriptText: script,
      cwd: context.workingDirectory,
      // The optional display name goes all the way down to dwf_run.name (submit → EngineConfig → createRun) and cannot just be left in
      // The link between the tool line and the task title - otherwise the run enumerated across sessions can only be a string of bare runIds.
      ...(parsed.name === undefined ? {} : { name: parsed.name }),
      // The actual parameters follow the same metadata path as name / scriptText / cwd: submit → EngineConfig →
      // createRun writes dwf_run.args_json → sandbox injection. Inline run has no arguments and fields are completely absent.
      // The sandbox side interprets absence as `{}` (Invariant 7: `args` is always defined).
      // Each of the two sources has its own landing point: `saved` is in `saved.args`, and `path` is in the top-level `args` (the model surface is
      // Written like this), both cannot be present at the same time (`validateInput` ties `args` and `path` to death).
      ...(() => {
        const args = parsed.args ?? saved?.args;
        return args === undefined ? {} : { args };
      })(),
      parentSessionId: context.sessionId,
      toolCallId: context.toolCallId,
      // The declaration stage table is run-launched with the submission, and the sidebar mini-track draws the site accordingly. "Running at the same time" means with it
      // Same source and same peer: The subscripts point to the same table, and the calculations will be misaligned if they are separated.
      ...(() => {
        const phaseNames = createWorkflowPhaseNames(causalityGraph);
        if (phaseNames === undefined) return {};
        const phaseAlongside = createWorkflowPhaseAlongside(causalityGraph);
        return { phaseNames, ...(phaseAlongside === undefined ? {} : { phaseAlongside }) };
      })(),
      // The concurrency upper bound has been rounded to at least 1 in resolveInput (the confirmation window displays the value that will take effect), and there is no upper limit;
      // The absence means concurrency by default, so no empty shell keys are created.
      ...(parsed.max_concurrency === undefined ? {} : { maxConcurrency: parsed.max_concurrency }),
      // The subagent model has also been parsed into the canonical form in resolveInput (calls that cannot be resolved will not go here at all),
      // So here we just split that string back into structured selection. Absence means inheriting the session model, and no empty shell keys are created - port keys
      // "Field present = model explicitly selected in this run" reads it.
      ...(() => {
        const subagentModel = parseWorkflowSubagentModel(parsed.subagent_model);
        return subagentModel === undefined ? {} : { subagentModel };
      })(),
      // The model named by the script has the same path as the subagent model: it has been parsed into the canonical form, and only the structured selection is unpacked here. Didn't name anyone
      // Model when the entire key is absent.
      ...(() => {
        const selections = scriptModelSelections(modelBindings);
        return selections === undefined ? {} : { modelBindings: selections };
      })(),
      // The script's home goes into `run-launched` with the commit, and the final state notification and `GetWorkflowRun` are read back from there. When the draft cannot be written, the entire field is absent:
      // The port reads it as "field present = this run has an editable file", an undefined would make that statement a lie.
      ...(scriptPath === undefined ? {} : { scriptPath }),
      trace: resolveTraceContext(context),
    },
    { signal: context.abortSignal },
  );

  const { runId } = submitted;
  const defaultConcurrency = port.defaultConcurrency?.();
  // Confirm the adjustments in the window (docs/dynamic-workflow/launch.md "Adjusting the settings in the window"): Enter the parameters now
  // It is an adjusted value, but the tool_use block of the model still retains the copy it passed, so the adjustment must be stated first.
  const settingsSentences = describeWorkflowRunSettings({
    applied: readAppliedWorkflowSettings(context.inputAdjustments),
    defaultConcurrency,
    describeLimit: () =>
      describeWorkflowConcurrencyLimit(parsed.max_concurrency, defaultConcurrency),
    describeModel: () => describeWorkflowSubagentModel(parsed.subagent_model),
    describeScriptModels: () => describeScriptModelBindings(modelBindings),
  });

  return {
    diagnostics,
    ok,
    // Copywriting photo backgrounded Bash (bash-model-content.ts): Give the id and indicate that it is still running.
    // Clear results come back in the form of notifications. The placeholder must disappear on this path.
    // After the model gets the backgrounded output, it immediately uses TaskOutput to block and wait.
    // Turn asynchronous run into synchronous wait - copywriting must explicitly discourage default polling (when the user explicitly asks to wait
    // TaskOutput is still available, only the default boot is changed here, and the tool semantics are not changed).
    response: `The workflow script compiled cleanly and the run started in the background with ID: ${runId}. It is still running — you will be notified with the final output when it completes. Do not wait for it or poll it with TaskOutput; continue with other work unless the user asked you to wait.${settingsSentences}${location === undefined ? "" : workflowLaunchedScriptSentence(location)}`,
    status: "backgrounded",
    backgroundTaskId: runId,
    ...(causalityGraph === undefined ? {} : { causalityGraph }),
  } satisfies CreateWorkflowOutput;
};

/**
 * Which script file is the run this time (absolute path, enter the journal with submission): The source of `path` is that file.
 * The `saved` source is the freshly written copy, and the inline is the freshly written draft. All three may be absent (the draft cannot be written).
 */
function resolveSubmittedScriptPath(
  parsed: CreateWorkflowInput,
  inlineDraft: string | undefined,
): string | undefined {
  if (parsed.path !== undefined) return parsed.path;
  if (parsed.saved !== undefined) return parsed.saved.draft;
  return inlineDraft;
}

/** The identity of the script file on the model; when there is no file (the draft cannot be written), the copywriting will return to the old one. */
function describeScriptLocation(
  parsed: CreateWorkflowInput,
  inlineDraft: string | undefined,
  cwd: string,
): WorkflowScriptLocation | undefined {
  const absolute = resolveSubmittedScriptPath(parsed, inlineDraft);
  if (absolute === undefined) return undefined;
  return {
    // The `path` source file is given by the model itself, not just written by the tool - the verb is therefore different.
    kind: parsed.path === undefined ? "draft" : "path",
    described: describeWorkflowScriptPath(absolute, cwd),
    lineOffset: parsed.script_line_offset ?? 0,
  };
}

/**
 * A timeless NOTE. Three situations: the saved source names which definition it is copied from, and the other files that have files name that file.
 * Preservation of no files changes the old saying before (the model on that path can indeed only be submitted inline once).
 */
function diagnosticsNote(
  parsed: CreateWorkflowInput,
  location: WorkflowScriptLocation | undefined,
  cwd: string,
): string {
  const saved = parsed.saved;
  if (location === undefined) {
    return saved === undefined
      ? DIAGNOSTICS_NOT_EXECUTED_NOTE
      : "NOTE: The workflow was NOT executed — the saved file needs fixing (edit it, or save a corrected version).";
  }
  if (saved !== undefined) {
    return workflowSavedDraftNote({
      savedName: saved.name,
      // The definition itself is also written according to the model surface: if it wants to change the definition next, it uses `SaveWorkflow`, but reads a
      // The absolute path and the rest of the paths are relative to the workspace will make people think that it is something on another machine.
      savedPath:
        saved.path === undefined
          ? location.described
          : describeWorkflowScriptPath(saved.path, cwd),
      draft: location.described,
    });
  }
  return workflowScriptFileNote(location);
}

/**
 * The effective concurrency upper bound is a sentence in the result copy (common to `AmendWorkflow`). **Only appears when an upper bound is set**: Run on
 * There is nothing to say about the default concurrency of run. Adding "at most N" will only make the model think that it has set something.
 *
 * When it is exactly equal to the default concurrency, indicate "(default)": the number required by the model is exactly the same as the default. Only when you tell it, you will know whether this run is different from the default.
 * In the same way, I will not regard it as a self-defined boundary to repeat or "revise" later.
 */
export function describeWorkflowConcurrencyLimit(
  limit: number | undefined,
  defaultConcurrency: number | undefined,
): string {
  if (limit === undefined) return "";
  const subject = limit === 1 ? "1 subagent runs" : `${limit} subagents run`;
  return ` At most ${subject} at once${limit === defaultConcurrency ? " (the default)" : ""}.`;
}

/**
 * The port contract requires `trace` to be non-optional, and `context.traceContext` to be optional, so synthesized as discrete fields.
 */
export function resolveTraceContext(context: ToolExecutionContext): TraceContext {
  return (
    context.traceContext ??
    ({
      traceId: context.traceId,
      spanId: context.spanId,
      parentSpanId: context.parentSpanId,
      sessionId: context.sessionId,
      turnId: context.turnId,
    } as TraceContext)
  );
}

/**
 * Decide whether "run this script" is worth interrupting the user, and construct a preview of the confirmation window to render.
 *
 * **The same code for both sources**: The input reached here has been normalized by `resolveInput`, `script` must be present,
 * So here we neither know nor need to know whether the script is written inline or read from disk. The confirmation window for saved run is therefore the same as the inline
 * Byte-by-byte isomorphism - this is exactly what the test "The same script produces the same display through two paths" is nailed.
 *
 * The two failure modes are directly released to the handler without pop-up windows: the input does not conform to the schema and the compilation fails. Let the user approve a paragraph
 * Code that cannot be compiled will only interrupt the agent's own error correction and retry loop with a decision that has no effect. (parsing failed
 * I closed it earlier in `resolveInput` and couldn't get here at all. )
 */
function prepareCreateWorkflowApproval(input: unknown): ToolApprovalGate {
  const parsed = CreateWorkflowInputSchema.safeParse(input);
  if (!parsed.success || parsed.data.script === undefined) return { gate: "proceed" };

  const analysis = analyzeScript(parsed.data.script);
  if (!analysis.ok) return { gate: "proceed" };
  // Is the model named by the script bound (not in the directory): it cannot be in the same posture as the editor, do not open the window, and let the handler report 9011.
  if (!allScriptModelsBound(analysis, readScriptModelBindings(parsed.data))) {
    return { gate: "proceed" };
  }

  // The pop-up window has its own title and takes the picture as the main body; display has the same constructor as the directly launched startup wheel metadata.
  const display = displayOfAnalysis(analysis);
  return { gate: "ask", ...(display ? { display } : {}) };
}

export const createWorkflowToolEntry: ToolEntry = {
  capability:
    "Typecheck a dynamic-workflow TypeScript script against the facade and, once confirmed, start the run in the background",
  metadata: {
    shouldDefer: true,
    name: CREATE_WORKFLOW_TOOL_NAME,
    description: CREATE_WORKFLOW_TOOL_DESCRIPTION,
    // After the engine is wired, this call will start an execution subprocess and multiple actor sessions; the read-only declaration is flipped with execution semantics
    readOnly: false,
    destructive: false,
    concurrentSafe: true,
    timeoutMs: CREATE_WORKFLOW_TIMEOUT_MS,
    maxOutputBytes: CREATE_WORKFLOW_MODEL_BYTES,
    sideEffectScope: "none",
    riskLevel: "low",
    needsApproval: true,
  },
  handler: createWorkflowHandler,
  // Choosing one of the two sources is true for the model input parameters (after normalization, both of them are present at the same time, which is a legal execution state), so it lives here and
  // Not on the schema - see comments on CreateWorkflowInputSchema.
  validateInput: (input) => validateCreateWorkflowSource(input),
  // The only disk read in the whole process. From then on, hooks, permission rules, confirmation windows and handlers all see the same bytes.
  // The concurrency upper bound is the same as rounding here: the normalization must occur before the confirmation window, otherwise the user approves a number that will not take effect.
  // The model directory reads the same here: `subagent_model` must be parsed into canonical form before the confirmation window, otherwise the user approves a
  // For names that have not yet been recognized, the call will fail after approval.
  resolveInput: async (input, context) => {
    // Skill gates are parsed before anything else: scripts will be rejected if they have not read dynamic-workflows (except for saved sources, see the gate module).
    if (createWorkflowNeedsSkill(input)) {
      const refused = requireDynamicWorkflowSkill(context, CREATE_WORKFLOW_TOOL_NAME);
      if (refused) return refused;
    }
    const resolved = await resolveCreateWorkflowInput(
      input,
      context.workingDirectory ?? ".",
      context.modelCatalogPort,
    );
    // The model named by the script is parsed after script normalization (all three sources have `script` at the moment), and the confirmation window shows the binding that will take effect.
    const resolution = withScriptModelBindingsResolved(resolved, context.modelCatalogPort);
    // The two adjustable settings of the confirmation window are backfilled together with the normalization (docs/dynamic-workflow/launch.md "Adjusting the settings
    // in the window"): Go to parameter instead of display, because display's fieldset is frozen.
    return withWorkflowAdjustableSettings(resolution, context);
  },
  applyInputAdjustments: (input, adjustments, context) =>
    applyWorkflowSettingsAdjustments(input, adjustments, context, {
      errorCode: CREATE_WORKFLOW_FAILURE_CODE,
      schema: CreateWorkflowInputSchema,
    }),
  prepareApproval: prepareCreateWorkflowApproval,
  inputSchema: CreateWorkflowInputJsonSchema,
  outputSchema: CreateWorkflowOutputJsonSchema,
  runtimeInputSchema: CreateWorkflowInputSchema,
  runtimeOutputSchema: CreateWorkflowOutputSchema,
  formatModelContent: formatCreateWorkflowModelContent,
  permission: {
    permission: "createWorkflow",
    // For diagnostic purposes, not for users: the confirmation window renders the localized title itself, and the UI also filters reasons that read like internal information.
    reason: "createWorkflow.runConfirmation: user must confirm running the analyzed script",
    riskLevel: "low",
    sideEffectScope: "none",
    needsApproval: true,
    patternSources: ["toolName"],
    alwaysAllowPatternSources: ["toolName"],
    denyPriority: "beforeAsk",
    // The workflow is a whole block of execution + model call. Any permission mode (including yolo / plan) must be asked first.
    alwaysAsk: true,
    // "Every call is a different script" is no longer true for saved workflows: by name
    // When called, the same name is the "same" workflow every time. But the "same" workflow is not enough to support confirmation-free——
    // You still need to confirm every time, there are two more difficult reasons: run it once
    // It costs money and has real side effects; and the saved files may be modified at any time after approval (manual modification, git pull, submission by others),
    // Therefore, "this name was approved last time" cannot deduce "the code that will be run this time" cannot be derived at all. **Durable** Confirmed Never Waives.
    //
    // What is released is **session scope**: after the user has read and approved the first script of this session,
    // You can select "Always allow in this session" to avoid confirmation for subsequent CreateWorkflows in this session. Authorization only lives in
    // In the memory of the PermissionService instance, restart/cold recovery/`/new` starts from scratch.
    askOptions: { allowAlways: "session" },
  },
  resultBudget: {
    maxInlineBytes: CREATE_WORKFLOW_MODEL_BYTES,
    maxModelBytes: CREATE_WORKFLOW_MODEL_BYTES,
    strategy: "truncate",
    preview: {
      maxBytes: CREATE_WORKFLOW_MODEL_BYTES,
      direction: "head",
    },
  },
  timeout: {
    defaultMs: CREATE_WORKFLOW_TIMEOUT_MS,
    maxMs: CREATE_WORKFLOW_TIMEOUT_MS,
    allowCallOverride: false,
  },
  cancellation: {
    supported: false,
    cleanup: "none",
    userVisibleMessage: "CreateWorkflow typechecks synchronously and cannot be cancelled",
  },
  trace: {
    required: true,
    propagateToAdapters: true,
    recordInput: "summary",
    recordOutput: "summary",
  },
};

function formatCreateWorkflowModelContent(output: unknown): ModelMessageContent {
  const parsed = CreateWorkflowOutputSchema.safeParse(output);
  if (!parsed.success) return "CreateWorkflow returned an invalid result.";
  return parsed.data.response;
}
