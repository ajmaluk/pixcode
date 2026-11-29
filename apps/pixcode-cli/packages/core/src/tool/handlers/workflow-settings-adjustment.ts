// ============================================================
// Confirm the two run settings adjusted in the window (shared by CreateWorkflow / AmendWorkflow)
// ============================================================
// docs/dynamic-workflow/launch.md「Adjusting the settings in the window」.
//
// Three things, achieved in one place:
//   1. The `adjustable_settings` block of `resolveInput` backfill (tells the confirmation window that this agent will apply the value changed in the window);
//   2. After approval, drop the changes in the response into the input parameters (the executor is called here via `ToolEntry.applyInputAdjustments`);
//   3. As a result, the sentence in the copy "Before approval, the user adjusted the settings in the confirmation window."
//
// The shape after the input parameter is exactly the same as the product of `resolveInput` - "a canonical shape or nothing" "a number or nothing" - so
// Neither the handler nor the run port nor the journal need to know that the adjustment has occurred; only the sentence on the model side does.

import {
  parseWorkflowSettingsAdjustment,
  type WorkflowAdjustableSettings,
  type WorkflowSettingsAdjustment,
} from "@pixcode/contracts";
import type {
  ToolHandlerFailure,
  ToolInputAdjustmentResult,
  ToolInputResolutionContext,
  ToolInputResolutionResult,
} from "../types.js";
import { normalizeWorkflowMaxConcurrency } from "./create-workflow-source.js";
import { resolveModelReference } from "./model-reference.js";

/** safeParse is the runtime schema (the strict input schema of the two tools). */
interface WorkflowInputSchemaLike {
  safeParse(value: unknown): { success: boolean };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Backfill block: The port is written only when it is present - without the run port, there will be no run, and nothing adjusted in the window will take effect. In the model box, look at the directory port:
 * The host couldn't understand the model name, so the window only allowed the user to adjust the upper limit (after approval, it failed because "the model cannot be selected here", which marked the connection gap on the user).
 */
export function workflowAdjustableSettings(
  context: ToolInputResolutionContext,
): WorkflowAdjustableSettings | undefined {
  const port = context.dynamicWorkflowRunPort;
  if (port === undefined) return undefined;
  // The online key name `concurrency_ceiling` predates the concept of "default concurrency" and is reserved for compatibility with the old end; it is now installed with the default
  // Concurrency D——The prompt of the stepper and the criterion of "equal to default = no own boundary" are not the upper limit.
  const defaultConcurrency = port.defaultConcurrency?.();
  return {
    subagent_model: context.modelCatalogPort !== undefined,
    ...(defaultConcurrency === undefined ? {} : { concurrency_ceiling: defaultConcurrency }),
  };
}

/**
 * Add a backfill block to a successful normalization result (unconditionally overwrites the value given by the model: faking it is invalid). `includeWhen` lets the caller
 * Exclude shapes that do not open windows - AmendWorkflow has no script for in-place concurrent normalization results, and therefore no confirmation window.
 */
export function withWorkflowAdjustableSettings(
  resolution: ToolInputResolutionResult,
  context: ToolInputResolutionContext,
  includeWhen: (input: Record<string, unknown>) => boolean = () => true,
): ToolInputResolutionResult {
  if (!resolution.result || !isPlainRecord(resolution.input)) return resolution;
  const { adjustable_settings: _forged, ...rest } = resolution.input;
  void _forged;
  const block = includeWhen(rest) ? workflowAdjustableSettings(context) : undefined;
  return {
    result: true,
    input: block === undefined ? rest : { ...rest, adjustable_settings: block },
  };
}

/** The model selected in the window cannot be solved at the moment (it is deleted, disabled, or the host does not have a directory): the entire call fails and nothing is started. */
function adjustedModelFailure(errorCode: number, detail: string): ToolHandlerFailure {
  return {
    result: false,
    errorCode,
    message: `workflow_subagent_model_unresolved: the subagent model the user chose in the confirmation window cannot be used now. ${detail} Nothing was started; ask the user which model to use.`,
  };
}

/** There is no directory when selecting a model in the window: the backfill block originally says `subagent_model: false` on this kind of host, which only prevents clients from bypassing it. */
const ADJUSTED_MODEL_WITHOUT_CATALOG = "This host cannot choose a subagent model.";

/**
 * Put the changes in the response into a normalized input parameter. The three states are the same as the `AmendWorkflow` model: string → parsed into
 * Canonical form (what is sent in the window is the canonical form, hitting the first layer); `null` → delete key (session model / default concurrency); number → down
 * Rounded to at least 1, with no upper limit. Changes that are the same as the original value of the input parameter do not take effect (it is not included in `applied`), so that the result copy does not make empty words.
 */
export function applyWorkflowSettingsAdjustments(
  input: unknown,
  adjustments: Readonly<Record<string, unknown>>,
  context: ToolInputResolutionContext,
  options: { errorCode: number; schema: WorkflowInputSchemaLike },
): ToolInputAdjustmentResult {
  const adjustment = parseWorkflowSettingsAdjustment(adjustments);
  if (adjustment === undefined || !isPlainRecord(input)) return { result: true, input };
  const next: Record<string, unknown> = { ...input };
  const applied: WorkflowSettingsAdjustment = {};

  if (adjustment.subagent_model === null) {
    if (next.subagent_model !== undefined) applied.subagent_model = null;
    delete next.subagent_model;
  } else if (adjustment.subagent_model !== undefined) {
    const catalog = context.modelCatalogPort;
    if (catalog === undefined) {
      return adjustedModelFailure(options.errorCode, ADJUSTED_MODEL_WITHOUT_CATALOG);
    }
    const resolution = resolveModelReference(adjustment.subagent_model, catalog.listModels());
    if (!resolution.ok) return adjustedModelFailure(options.errorCode, resolution.message);
    if (next.subagent_model !== resolution.canonical) applied.subagent_model = resolution.canonical;
    next.subagent_model = resolution.canonical;
  }

  if (adjustment.max_concurrency === null) {
    if (next.max_concurrency !== undefined) applied.max_concurrency = null;
    delete next.max_concurrency;
  } else if (adjustment.max_concurrency !== undefined) {
    const bound = normalizeWorkflowMaxConcurrency(adjustment.max_concurrency);
    if (next.max_concurrency !== bound) applied.max_concurrency = bound;
    next.max_concurrency = bound;
  }

  // The final input parameters must still pass the tool's runtime schema: the handler only recognizes that shape and does not open another way for adjustment.
  if (!options.schema.safeParse(next).success) {
    return {
      result: false,
      errorCode: options.errorCode,
      message:
        "workflow_settings_adjustment_invalid: the settings adjusted in the confirmation window did not produce a valid call. Nothing was started.",
    };
  }
  return Object.keys(applied).length === 0
    ? { result: true, input: next }
    : { result: true, input: next, applied };
}

/** The handler reads `context.inputAdjustments`: what the executor hands over is the above `applied`, and the shape is only collected again here. */
export function readAppliedWorkflowSettings(
  inputAdjustments: Readonly<Record<string, unknown>> | undefined,
): WorkflowSettingsAdjustment {
  return parseWorkflowSettingsAdjustment(inputAdjustments) ?? {};
}

/**
 * The sentence in the resulting copy (docs/dynamic-workflow/launch.md "Adjusting the settings in the window"). model
 * The `tool_use` block retains the parameters it passes. If you don't tell it, it will think that the value it wants is in effect, and even "correct" a user who is pressing the button.
 * run means running. Only the changed half is mentioned; each of the two `null` has one sentence. Begin with a space and follow directly after the previous sentence.
 */
export function describeWorkflowSettingsAdjustment(
  applied: WorkflowSettingsAdjustment,
  defaultConcurrency: number | undefined,
): string {
  const halves: string[] = [];
  if (applied.subagent_model === null) {
    halves.push("subagents are back on the session model");
  } else if (applied.subagent_model !== undefined) {
    halves.push(
      `subagents run on ${applied.subagent_model} (the main agent stays on the session model)`,
    );
  }
  if (applied.max_concurrency === null) {
    halves.push("the limit on subagents at once is back to the default");
  } else if (applied.max_concurrency !== undefined) {
    const subject =
      applied.max_concurrency === 1
        ? "1 subagent runs"
        : `${applied.max_concurrency} subagents run`;
    halves.push(
      `at most ${subject} at once${defaultConcurrency === undefined ? "" : ` (the default is ${defaultConcurrency})`}`,
    );
  }
  if (halves.length === 0) return "";
  return ` Before approving, the user adjusted the settings in the confirmation window: ${halves.join("; ")}.`;
}

/**
 * As a result, there are three setting sentences in the copy: the adjusting sentence comes first, and the item that has not been adjusted still uses its own sentence (the adjusting sentence has already been said for it)
 * That item will not be repeated). The two tools are shared so that the same thing can be the same sentence in both results.
 */
export function describeWorkflowRunSettings(options: {
  applied: WorkflowSettingsAdjustment;
  defaultConcurrency: number | undefined;
  describeLimit: () => string;
  describeModel: () => string;
  /**
   * The sentence about the model named by the script (listing all bindings): they cannot be changed in the window, so it always appears so that the next call to the model can
   * Paste back each specification string as is.
   */
  describeScriptModels?: () => string;
}): string {
  const { applied, defaultConcurrency } = options;
  return [
    describeWorkflowSettingsAdjustment(applied, defaultConcurrency),
    applied.max_concurrency === undefined ? options.describeLimit() : "",
    applied.subagent_model === undefined ? options.describeModel() : "",
    options.describeScriptModels?.() ?? "",
  ].join("");
}
