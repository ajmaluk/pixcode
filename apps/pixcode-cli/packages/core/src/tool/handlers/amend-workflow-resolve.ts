// ============================================================
// AmendWorkflow: confirm everything before (resolveInput fails with its structuring)
// ============================================================
//
// Take it out from amend-workflow.ts: there are handler and tool declarations, here is the only read port in the whole process - put the model
// The input parameters are normalized into "execution facts that will occur". Each omitted field follows the same rule (if omitted, the predecessor will be used). All three are here.
// Settled: scripts (three sources, see amend-workflow-source.ts), concurrency upper bound, sub-agent model. Afterwards hook, permission,
// The confirmation window and handler face only "a script, a number or nothing, a specification form or nothing".

import {
  AmendWorkflowInputSchema,
  type AmendWorkflowInput,
  type ModelCatalogPort,
} from "@pixcode/contracts";
import type {
  ToolHandlerFailure,
  ToolInputResolutionContext,
  ToolInputResolutionResult,
} from "../types.js";
import { SUBAGENT_MODEL_UNAVAILABLE } from "./create-workflow-source.js";
import { resolveConcurrencyRetuneRoute } from "./amend-workflow-retune.js";
import {
  AMEND_WORKFLOW_ERROR_CODE,
  describePredecessor,
  refuseUnchangedScript,
  resolveAmendMaxConcurrency,
  resolveAmendScript,
} from "./amend-workflow-source.js";
import { resolveModelReference } from "./model-reference.js";
import { withScriptModelBindings } from "./workflow-script-models.js";
import { workflowRunNotFoundFailure } from "./workflow-run-introspection.js";

export {
  AMEND_WORKFLOW_ERROR_CODE,
  resolveAmendMaxConcurrency,
  scriptUnavailableFailure,
  validateAmendWorkflowSource,
} from "./amend-workflow-source.js";

/** The delimiter between provider and model in the specification string (`providerId/modelId[$level]`). */
const CANONICAL_PROVIDER_SEPARATOR = "/";

/** The predecessor does not exist: reuse the `run_not_found` of the introspection tool, and only add a line to name `run_id`. */
export function predecessorNotFoundFailure(runId: string): ToolHandlerFailure {
  const base = workflowRunNotFoundFailure(runId);
  return {
    ...base,
    message: `${base.message} Nothing was stopped or created: \`run_id\` pointed at a run that does not exist — pass an existing run's ID (see ListWorkflowRuns), or start a fresh run with CreateWorkflow.`,
  };
}

/** The precursor is running in another process: this process cannot stop it, and the revision cannot be started. It can only be revised from here after the final state. */
function heldElsewhereFailure(runId: string): ToolHandlerFailure {
  return {
    result: false,
    errorCode: AMEND_WORKFLOW_ERROR_CODE.HELD_ELSEWHERE,
    message: `workflow_run_held_elsewhere: run ${runId} is running in another session's process, so this session cannot stop it to start a revision. Nothing was stopped or created. Amend it from the session that started it, or amend it from here once it has ended.`,
  };
}

/**
 * The only read port in the whole process: parse `run_id` into `predecessor` and backfill the entry parameters in the fact block.
 *
 * Permission determination (confirmation-free run of this session, permission/service.ts) and confirmation window ("still running, will be stopped") are both
 * Read it, and both places are before the handler and must be synchronized, so it can only be considered here. **Unconditional coverage**Any given by the model
 * `predecessor`: Forging this has no effect. If the precursor does not exist, stop here - not popping up a confirmation window that is destined to fail.
 *
 * The order cannot be changed: predecessor search (if it does not exist, it means `run_not_found`, which has nothing to do with the script) → settle the script (read the file or read the predecessor
 * Archive; cannot read the reason for roll call) → than bytes (`script_unchanged`). If you do it the other way around, one points to the non-existent run
 * The call will first report an error because the file cannot be read, and the model will fix something that is not a problem at all.
 *
 * When the port is absent (unwired host), if the script (inline or file) is given, it will be released as is: the handler will go "only typecheck,
 * The path "Do not execute" is the same as CreateWorkflow; if the permission side cannot read `predecessor`, just ask as usual. Neither source gave
 * There is no way to continue using it and it fails on the spot - it cannot be reduced to "just typecheck" because there is nothing compilable.
 */
export async function resolveAmendWorkflowInput(
  input: unknown,
  context: ToolInputResolutionContext,
): Promise<ToolInputResolutionResult> {
  const parsed = AmendWorkflowInputSchema.safeParse(input);
  if (!parsed.success) return { result: true, input };
  const cwd = context.workingDirectory ?? ".";
  const port = context.dynamicWorkflowRunPort;
  if (port === undefined) {
    const {
      predecessor: _forged,
      max_concurrency: requested,
      subagent_model: _model,
      script_line_offset: _offset,
      ...rest
    } = parsed.data;
    void _forged;
    void _model;
    void _offset;
    // Without a port, there is neither a predecessor nor a default concurrency: `null` (dismissal) and "inherit" both collapse into absence, leaving the data unchanged.
    // The normalized input parameters will always have the shape of "one number or none".
    const subagentModel = resolveAmendSubagentModel(
      parsed.data.subagent_model,
      undefined,
      context.modelCatalogPort,
    );
    if (!subagentModel.result) return subagentModel;
    const script = await resolveAmendScript({
      model: parsed.data,
      cwd,
      port,
      predecessorScriptPath: undefined,
    });
    if (!script.result) return script;
    return {
      result: true,
      // Without a port, there is no predecessor to be used: the models named by the script will all be re-parsed against the directory.
      input: withScriptModelBindings(
        {
          ...rest,
          ...script.fields,
          ...(typeof requested === "number" ? { max_concurrency: requested } : {}),
          ...subagentModel.field,
        },
        context.modelCatalogPort,
      ),
    };
  }
  const snapshot = await port.getTask(parsed.data.run_id);
  if (snapshot === undefined) return predecessorNotFoundFailure(parsed.data.run_id);
  const predecessor = describePredecessor(snapshot, context.sessionId);
  // The route bifurcates here, and only here: I just finished reading the precursor (so I know whether it is still alive or not), and the shape of the entry is in front of me again.
  // (So ​​I know if there is anything else to change besides concurrency). Hit is to adjust concurrency in place - no script reading, no inheritance, no compilation,
  // There is no script in the normalized input parameters, which is also the basis for handler and prepareApproval to recognize this path.
  const retune = resolveConcurrencyRetuneRoute({
    model: parsed.data,
    port,
    predecessor,
    inherited: snapshot.maxConcurrency,
  });
  if (retune !== undefined) return retune;
  // It has been released here: after the user approves, the service cannot stop the run of other processes, and the import cache requires the predecessor to be settled, so it can only throw a host fault.
  if (snapshot.status === "running" && snapshot.liveInThisProcess === false) {
    return heldElsewhereFailure(parsed.data.run_id);
  }
  const subagentModel = resolveAmendSubagentModel(
    parsed.data.subagent_model,
    snapshot.subagentModel,
    context.modelCatalogPort,
  );
  if (!subagentModel.result) return subagentModel;
  const script = await resolveAmendScript({
    model: parsed.data,
    cwd,
    port,
    predecessorScriptPath: snapshot.scriptPath,
  });
  if (!script.result) return script;
  const unchanged = await refuseUnchangedScript({
    port,
    model: parsed.data,
    resolvedScript: script.fields.script,
    described: script.described,
  });
  if (unchanged !== undefined) return unchanged;
  const {
    predecessor: _forged,
    max_concurrency: _tristate,
    subagent_model: _model,
    // The row offset is the same as `predecessor`: the analysis results and those given by the model will be invalid (recalculated according to the file below).
    script_line_offset: _offset,
    ...rest
  } = parsed.data;
  void _forged;
  void _model;
  void _offset;
  const resolved: AmendWorkflowInput = {
    ...rest,
    ...script.fields,
    ...resolveAmendMaxConcurrency(parsed.data.max_concurrency, snapshot.maxConcurrency),
    ...subagentModel.field,
    predecessor: {
      ...predecessor,
      ...(script.inherited ? { script_inherited: true as const } : {}),
    },
  };
  // The model named by the script: the same name inherits the binding on the predecessor run-launched (the model changed by the user in the predecessor confirmation window is therefore retained),
  // The new name is resolved against the directory (docs/dynamic-workflow/launch.md "The `AmendWorkflow` tool").
  const bound = withScriptModelBindings(resolved, context.modelCatalogPort, snapshot.modelBindings);
  // The last step, after the binding table is finalized: the new provider can only read from the normalized model. Reading the original text given by the model will miss the script binding.
  const introduced = introducedProviders(bound, snapshot, context.modelCatalogPort);
  return {
    result: true,
    input:
      introduced.length === 0
        ? bound
        : {
            ...bound,
            predecessor: { ...resolved.predecessor, introduces_providers: introduced },
          },
  };
}

/**
 * This revision will allow subagents to use providers that are not used by sessions and predecessors (duplication, alphabetical order) -
 * The only source of `predecessor.introduces_providers` (docs/dynamic-workflow/launch.md "Amending this
 * session's runs").
 *
 *   - Used: the provider of the current model of the session, and the provider of the sub-agent model and script binding on the predecessor `run-launched`.
 *     The choice of the predecessor has been approved by the user in its own confirmation window. It is not a new choice to continue or change the name under the same provider.
 *   - Will use: normalized `subagent_model` (absent is the session model, will not be new) and the value of `model_bindings`.
 *
 * When the directory is absent, the provider of the session cannot be read and can only be compared with the predecessor: the model name given by the model at that time cannot be parsed (the entire call fails).
 * The only ones who can get here are those who have inherited it, and those who have inherited it are all in "used".
 */
function introducedProviders(
  input: Record<string, unknown>,
  snapshot: { subagentModel?: string; modelBindings?: Record<string, string> },
  catalog: ModelCatalogPort | undefined,
): string[] {
  const used = new Set<string>();
  const sessionProvider = catalog?.listModels().find((entry) => entry.current)?.providerId;
  if (sessionProvider !== undefined) used.add(sessionProvider);
  for (const model of [snapshot.subagentModel, ...Object.values(snapshot.modelBindings ?? {})]) {
    const provider = providerOfCanonical(model);
    if (provider !== undefined) used.add(provider);
  }
  const bindings = input.model_bindings;
  const next = [
    input.subagent_model,
    ...(typeof bindings === "object" && bindings !== null ? Object.values(bindings) : []),
  ];
  const introduced = new Set<string>();
  for (const model of next) {
    const provider = providerOfCanonical(model);
    if (provider !== undefined && !used.has(provider)) introduced.add(provider);
  }
  return [...introduced].sort();
}

/** The provider section of the canonical string `providerId/modelId[$level]`; if it is not a canonical string, it is absent. */
function providerOfCanonical(model: unknown): string | undefined {
  if (typeof model !== "string") return undefined;
  const separator = model.indexOf(CANONICAL_PROVIDER_SEPARATOR);
  return separator > 0 ? model.slice(0, separator) : undefined;
}

/**
 * Three-state normalization of subagent model and concurrency upper bound
 * The same shape convention - the three states only live up to this point. After the confirmation window and handler, they only face "a canonical shape or not":
 *
 *   - String → Parse; the entire call fails if it cannot be parsed (nothing is stopped, nothing is built, and the window is not opened).
 *   - `null` → Dismiss, the key disappears entirely (new run runs back to the session model).
 *   - Omit → Use the one from the predecessor snapshot and parse it again. The precursor may have started a few days ago, and that model has since
 *     It may be deleted or disabled; without refactoring, the failure will not occur until the subagent is first opened, which will look like a runtime failure.
 *
 * When the directory is absent, the two sources are processed separately: the string photo `CreateWorkflow` given by the model itself is rejected (something that the host cannot understand)
 * Not released silently), and the one that ** is used ** is brought over as it is - it has been parsed in the predecessor and is a call this time.
 * The field that was not mentioned at all made the entire revision fail, which was to pin a host wiring gap on the user's head.
 */
function resolveAmendSubagentModel(
  requested: string | null | undefined,
  inherited: string | undefined,
  catalog: ModelCatalogPort | undefined,
): { result: true; field: { subagent_model?: string } } | ToolHandlerFailure {
  const choice = resolveAmendSubagentModelChoice(requested, inherited, catalog);
  if (choice.ok) {
    return {
      result: true,
      field: choice.canonical === undefined ? {} : { subagent_model: choice.canonical },
    };
  }
  // When the inherited one fails, you must make it clear that it is **inherited**: The model is not called at all. The model name is directly parsed.
  // If you throw diagnostics to it, it will think that it has passed the wrong parameters and try again as is.
  return subagentModelFailure(
    choice.inherited
      ? `This amend inherited the predecessor run's subagent model (\`${choice.text}\`), which is no longer usable. ${choice.message}\n\nPass \`subagent_model: null\` to run the revision on the session model instead.`
      : choice.message,
  );
}

/**
 * The **determination ontology** of the three states of the subagent model, the tool is shared with the GUI "configuration" (amendWorkflowRunSettings of runtime)
 * (Parsing code shared, not copied). The two only failed in how to **say**
 * The difference is that the tool talks to the model (suggestion with `subagent_model: null`), the GUI talks to the human (diagnostic ACK message).
 *
 * Result: Absence of `canonical` is the "session model"; failure with `inherited` (the one that failed is the inherited one) and analytical diagnosis.
 */
export function resolveAmendSubagentModelChoice(
  requested: string | null | undefined,
  inherited: string | undefined,
  catalog: ModelCatalogPort | undefined,
):
  | { ok: true; canonical?: string }
  | { ok: false; inherited: boolean; text: string; message: string } {
  if (requested === null) return { ok: true };
  const text = requested ?? inherited;
  if (text === undefined) return { ok: true };
  if (catalog === undefined) {
    return requested === undefined
      ? { ok: true, canonical: text }
      : { ok: false, inherited: false, text, message: SUBAGENT_MODEL_UNAVAILABLE };
  }
  const resolution = resolveModelReference(text, catalog.listModels());
  if (!resolution.ok) {
    return { ok: false, inherited: requested === undefined, text, message: resolution.message };
  }
  return { ok: true, canonical: resolution.canonical };
}

/** Parsing failed → Structured business failed. The identification key is in the message prefix (same as the other codes in this document). */
function subagentModelFailure(message: string): ToolHandlerFailure {
  return {
    result: false,
    errorCode: AMEND_WORKFLOW_ERROR_CODE.SUBAGENT_MODEL,
    message: `workflow_subagent_model_unresolved: ${message} Nothing was stopped or created.`,
  };
}
