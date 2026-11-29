// ============================================================
// Model face of workflow actor (run selection/journal pin → AgentRuntime model configuration)
// ============================================================
//
// persona's model level (`model?: "main" | "lite"`) has been retired. The host does not have a lite model source after the provider is refactored.
// "lite" and "main" already share the same path - inherit the current model of the parent session.
//
// So this module only answers one question: **Which model should this actor's session run on**. Four sources in order of priority:
// persona The named model (in the script `agent(…, { model })`,through run-launched Binding table analysis;
// docs/dynamic-workflow/authoring.md「Choosing a model per subagent」)> `subagentModel` of this run
// (`subagent_model` of `CreateWorkflow`/`AmendWorkflow`, docs/dynamic-workflow/launch.md)>
// resume pin (the last model actually run in the journal) > the current model of the parent session.
//
// 2026-09-26 Postscript: persona’s model is back, but it’s not the position where it left the scene - the script writes the specific model name, and it’s already launched
// Parse the model directory into a binding table. Here we only look up the table ({@link resolveActorPersonaModel}).
// It is a sister module on the same seam as workflow-actor-tools.ts: one gives the tool surface, the other gives the model surface,
// They are all expanded by the runtime factory on the driver side when creating AgentRuntime.

import type { ModelSelection } from "@pixcode/shared/model-selection";
import { parseModelPickerValue } from "@pixcode/shared/model-selection";
import { parseProviderQualifiedModelSelection } from "./provider-registry-selection.js";

/** Parse the host-side facts needed for the model side. */
interface WorkflowActorModelHost {
  /**
   * The parent session's current model selection (`runtime.getSessionModelSelection()`). Only if there is no run level option
   * Useful: Compare with pin (to determine whether the pinned model is the current main model), thereby determining whether the pin branch should be real
   * cover). Absent when the parent session has no selections.
   */
  parentSelection?: ModelSelection | undefined;
  /**
   * This run's own subagent model (`subagent_model` of `CreateWorkflow` / `AmendWorkflow`, from journal
   * The `run-launched` event reads back). **Entire selection**, including reasoning
   * Gear level - when the user says "subagent runs GLM-5.3-Flash$high", that gear level is part of the selection and cannot be dropped here.
   *
   * Position: **Top**. It is the user's explicit statement about this run; when present, both the pin and the parent model are just what it was intended to replace.
   * Default (see function comments below). The master agent is not affected by it - it only describes subagents.
   */
  runSelection?: ModelSelection | undefined;
  /**
   * The model named by this actor's persona has been parsed into the entire selection (including reasoning gear) according to the binding table of this run;
   * {@link resolveActorPersonaModel}). Position: **Top** - it is written for this subagent and the user is in the confirmation window
   * Approved binding selections are more specific than "subagent default model for the entire run".
   */
  actorSelection?: ModelSelection | undefined;
}

/** Model face slice of AgentRuntimeConfig. */
interface WorkflowActorModelPolicy {
  /**
   * Expand into the override for AgentRuntimeConfig. **Empty object means "no coverage"**: The baseline of the child runtime is
   * Model selection for the parent session (script-workflow-child-runtime.ts), so nothing when there is no run selection and no pin
   * If you don't write anything, you just inherit the parent model.
   */
  configOverrides: {
    modelSelection?: ModelSelection;
  };
}

/**
 * Thrown when the pinned model cannot be constructed. Bring the pin itself: the troubleshooter needs to know which model is pinned in the journal.
 * Instead of guessing from a generic message of "Illegal model reference".
 */
export class WorkflowActorPinnedModelError extends Error {
  readonly pinnedModel: string;

  constructor(pinnedModel: string, cause?: unknown) {
    super(`Cannot construct the model pinned for this subagent: ${pinnedModel}`);
    this.name = "WorkflowActorPinnedModelError";
    this.pinnedModel = pinnedModel;
    if (cause !== undefined) (this as { cause?: unknown }).cause = cause;
  }
}

/**
 * persona names a name that is not in the binding table for this run. Only type assertions that bypass compiler 9010 rules can get here.
 * (The name set is guaranteed to be closed during compilation and the entire table is parsed during launch); bring the name and the names in the table so that the troubleshooter will know which row it is.
 * The script is missing something. Rather fail loudly - quietly returning the run subagent model is to run a model that has not been approved by the user.
 */
export class WorkflowActorModelUnboundError extends Error {
  readonly modelName: string;

  constructor(modelName: string, bound: readonly string[]) {
    super(
      `This subagent's persona names the model "${modelName}", which the run did not resolve at launch` +
        (bound.length === 0
          ? " (the script named no models)."
          : ` (it resolved: ${bound.map((name) => `"${name}"`).join(", ")}).`),
    );
    this.name = "WorkflowActorModelUnboundError";
    this.modelName = modelName;
  }
}

/**
 * The model name of persona → Entire selection (docs/dynamic-workflow/launch.md "Models the script names"). Pure function.
 *
 * The name is looked up in the table **verbatim**: lowering. Erase `model("x")` into `"x"`. Persona contains the string written in the script.
 * And the key of the table is also it. When persona does not name a model, it returns undefined (leave it to run to select / pin / parent model).
 */
export function resolveActorPersonaModel(
  personaModel: string | undefined,
  bindings: Readonly<Record<string, string>> | undefined,
): ModelSelection | undefined {
  if (personaModel === undefined) return undefined;
  const canonical = bindings?.[personaModel];
  if (canonical === undefined) {
    throw new WorkflowActorModelUnboundError(personaModel, Object.keys(bindings ?? {}));
  }
  return parseModelPickerValue(canonical);
}

/**
 * Map persona's model, run selection, and pins in journal to AgentRuntime's model configuration. Pure function.
 *
 * `pinnedModel` is the `resolvedModel` (`providerId/modelId`) recorded by this actor in the journal,
 * Only resume (including amend-resume seeds inherited from the predecessor) will bring it.
 *
 * Priority: **model named by persona > `subagentModel` of this run > resume pin > current model of parent session**.
 *
 * | run selection | pin | parse results |
 * |---|---|---|
 * | Yes | Any (including malformation, not parsed) | Covered to run selection (whole line, including reasoning gear) |
 * | None | None | Do not overwrite (parent session current model) |
 * | None | = Current model of parent session | Not overwritten (pinned is the current main model) |
 * | None | ≠ Parent session's current model | Overrides the pin parsed selection |
 * | None | Malformed (missing provider segment) | {@link WorkflowActorPinnedModelError} |
 *
 * **Omission means inheritance, explicit value means replacement. ** resume / amend of `resolveInput` versus `subagentModel` with
 * `max_concurrency` is already this rule; pin is the same rule used with **implicit default**: one without `subagentModel`
 * run, the default of its sub-agent is not "the model of the parent session at this moment", but "the model that this sub-agent actually ran last time". run has
 * `subagentModel`, there is no default to inherit, and pin has nothing to say. So pin is ranked below run selection - it guards against
 * Drift silently, while `AmendWorkflow` with `subagent_model` makes exactly that explicit, user-visible decision (confirmation window and
 * The tool output all says "Subagents run on..."). Previously the pin was ranked above the run selection, resulting in each
 * The continuation sub-agents with live work all run on the precursor model, and `run-launched` and the confirmation window are different.
 * The history will not be lost when changing the model: the new run's own `dwf_actor` line will record the new selection, and the predecessor line will still be the old model, lineage
 * Therefore, "Which run was changed" is retained.
 *
 * Why pin - it's the persistent half of persona's freezing invariant: persona freezes on agent(),
 * And resume will rebuild the actor from the journal. Without a pin, if the parent session changes the main model between runs, there will be a
 * actor transcript **quietly changed a frozen identity** in the middle: the first half of the ask is produced by model X, and the one after resume
 * Produced by model Y without any note of identity change anywhere.
 *
 * **v1 pin-miss strategy (no path selected by run): would rather fail than change the model silently. ** pin points to the host
 * When the model cannot be constructed (the provider is gone, the model is offline), this function does not fall back to the parent session model - which happens to be the pin
 * Beware of that silent identity change. Malformed pins fail here with {@link WorkflowActorPinnedModelError};
 * A model with "format is legal but the host no longer has it" cannot be found at the moment when the session is created (if the host's Registry can be checked, that is
 * Machines that this pure function intentionally does not introduce), it will surface with a node-level error on the first ask** model call - this is intentional
 * Acceptable: It is better to fail loudly later than to quietly change a model and continue running. To change models during resume, there is only one way:
 * `AmendWorkflow` brings `subagent_model`, which is what run selects.
 *
 * This function **does not produce** the fact "which model it will eventually run on": it will fall into the journal, and the authority is created by the child
 * runtime itself (`runtime.getSessionModelSelection()`). Let the runtime speak for itself, and there will be no "strategy thinking"
 * Selected A, runtime actually ran B" This is a deviation that can only occur if the two places are calculated twice. See you in the library
 * `journalActorResolvedModel` of dynamic-workflow-run-launch.ts.
 */
export function workflowActorModelPolicy(
  host: WorkflowActorModelHost,
  pinnedModel?: string,
): WorkflowActorModelPolicy {
  // persona names the model: it is the explicit choice for this subagent, and the run choice and pin are just the defaults it replaces.
  if (host.actorSelection !== undefined) {
    return { configOverrides: { modelSelection: host.actorSelection } };
  }
  // The run selection is present: the entire line is covered, and the pin is not even parsed - it is just the default that this run will replace.
  if (host.runSelection !== undefined) {
    return { configOverrides: { modelSelection: host.runSelection } };
  }
  if (pinnedModel === undefined) return { configOverrides: {} };
  const pinned = parsePinnedModel(pinnedModel);
  // What is nailed is the current model of the parent session: the baseline left to the child runtime expresses itself. "No coverage" is **stronger**
  // Expression-baseline inherits along with the reasoning option, while overriding by identity replaces the option with an equivalent without the options.
  if (host.parentSelection !== undefined && sameModelIdentity(pinned, host.parentSelection)) {
    return { configOverrides: {} };
  }
  // The parent session changed master models between runs. Still pinning the pin - silently changing models is exactly what pins are designed to prevent;
  // Use AmendWorkflow's subagent_model (the one above).
  // The reasoning option is not recalculated on this path: the pin holds the **model identity** (providerId/modelId), and only these two paragraphs are recorded in the journal.
  return { configOverrides: { modelSelection: pinned } };
}

/** Pin comparison only looks at two parts of the identity: journal only remembers `providerId/modelId`, options are not part of the identity. */
function sameModelIdentity(a: ModelSelection, b: ModelSelection): boolean {
  return a.providerId === b.providerId && a.modelId === b.modelId;
}

/**
 * Parse the pins in the journal. **Without default provider**: pin is `providerId/modelId` written natively,
 * If the provider segment is missing, it means that the record is not written in this format (or has been changed). At this time, the provider of the parent session is used to fill in the record.
 * It's tantamount to guessing a new identity—exactly what pins are designed to prevent. Rather fail loudly.
 */
function parsePinnedModel(pinnedModel: string): ModelSelection {
  const parsed = parseProviderQualifiedModelSelection(pinnedModel);
  if (parsed === undefined) throw new WorkflowActorPinnedModelError(pinnedModel);
  return parsed;
}
