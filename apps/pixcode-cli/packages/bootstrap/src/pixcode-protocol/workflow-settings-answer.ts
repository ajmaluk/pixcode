// ============================================================
// Setting adjustments in workflow confirmation window response → inputAdjustments for broker results
// ============================================================
// docs/dynamic-workflow/launch.md「Adjusting the settings in the window」.
//
// Detached from interaction-broker.ts (max-lines gate): only do one thing - in CreateWorkflow / AmendWorkflow
// **Release** The response reads the `content` of v4 answer, collects those two fields according to the contract schema, and hands them to the executor for use.

import {
  AMEND_WORKFLOW_TOOL_NAME,
  CREATE_WORKFLOW_TOOL_NAME,
  parseWorkflowSettingsAdjustment,
} from "@pixcode/contracts";
import type { V4InteractionAnswer } from "../pixcode-protocol-v4/interaction-registry.js";

/**
 * Only allow responses from two tools are recognized. Refine (including Refine) is never adjusted: the setting belongs to the run that Allow is about to start,
 * Rejection starts nothing. Unrecognizable keys are discarded, and the entire content with incorrect shape is invalidated - this is not a decentralization (the upper bound can only
 * Press down, the model needs to be re-parsed through the directory), and invalidation only means running according to the input parameters before the confirmation window.
 */
export function withWorkflowSettingsAdjustment<T extends { decision: string }>(
  response: T,
  answer: V4InteractionAnswer,
  toolName: string,
): T & { inputAdjustments?: Readonly<Record<string, unknown>> } {
  if (toolName !== CREATE_WORKFLOW_TOOL_NAME && toolName !== AMEND_WORKFLOW_TOOL_NAME) {
    return response;
  }
  if (response.decision !== "allow" || answer.content === undefined) return response;
  const adjustment = parseWorkflowSettingsAdjustment(answer.content);
  return adjustment === undefined ? response : { ...response, inputAdjustments: adjustment };
}
