// ============================================================
// Two adjustable run settings in the confirmation window: pure rules
// ============================================================
// docs/dynamic-workflow/launch.md「Adjusting the settings in the window」; see the appearance
// docs/dynamic-workflow/presentation.md "The confirmation window".
//
// It is the same draft as the "Configuration" pop-up layer, and the same judgment of "what has been changed" (workflowRunSettings.ts). The difference is only in the starting point and exit:
// The starting point is the **input parameter of this call** (the normalized value of CLI resolveInput), and the outlet is the `content` of the Allow response. Use the tool
// Own field names and three states - the agent side has only one set of parsing (WorkflowSettingsAdjustmentSchema of contracts).

import {
  readWorkflowMaxConcurrency,
  readWorkflowSubagentModel,
} from "@/ToolCallBlocks/renderers/createWorkflowInput.js";
import {
  workflowRunSettingsChange,
  workflowRunSettingsModelOf,
  type WorkflowRunSettingsDraft,
} from "./workflowRunSettings.js";

/** Allow the `content` of the response: only contains changed fields; `null` = return to default (session model / default concurrency). */
export interface WorkflowAskSettingsContent {
  subagent_model?: string | null;
  max_concurrency?: number | null;
}

/**
 * Starting point: the value entered in the parameter. The absence of the model is the session model; the absence of the upper bound is the default concurrency ("no own bound" is the number on the stepper),
 * If it is also unknown by default, it is null (the stepper is left blank, and the boundary is set after hitting a number).
 */
export function initialWorkflowAskSettingsDraft(
  input: unknown,
  defaultConcurrency: number | undefined,
): WorkflowRunSettingsDraft {
  return {
    model: workflowRunSettingsModelOf(readWorkflowSubagentModel(input)),
    bound: readWorkflowMaxConcurrency(input) ?? defaultConcurrency ?? null,
  };
}

/**
 * Exit: changed field → response content; if nothing is changed, it is undefined (Allow still only contains optionId). The rules are all flexible:
 * Just changing the thinking file counts as changing the model. The upper bound is equal to the default concurrent issue `null` (a number higher than the default is a true number).
 */
export function workflowAskSettingsContent(
  initial: WorkflowRunSettingsDraft,
  draft: WorkflowRunSettingsDraft,
  defaultConcurrency: number | undefined,
): WorkflowAskSettingsContent | undefined {
  const change = workflowRunSettingsChange(initial, draft, defaultConcurrency);
  if (change === undefined) return undefined;
  return {
    ...(change.subagentModel === undefined ? {} : { subagent_model: change.subagentModel }),
    ...(change.maxConcurrency === undefined ? {} : { max_concurrency: change.maxConcurrency }),
  };
}

/** Which line has been changed (the changed line is bolded with "originally..."). */
export function workflowAskSettingsChangedLines(
  initial: WorkflowRunSettingsDraft,
  draft: WorkflowRunSettingsDraft,
  defaultConcurrency: number | undefined,
): { model: boolean; bound: boolean } {
  const content = workflowAskSettingsContent(initial, draft, defaultConcurrency);
  return {
    model: content?.subagent_model !== undefined,
    bound: content?.max_concurrency !== undefined,
  };
}
