// ============================================================
// Skill gate of workflow authoring tool (docs/dynamic-workflow/authoring.md "The authoring surface")
// ============================================================
// 2026-09-21: Four creation tools (CreateWorkflow/AmendWorkflow/SaveWorkflow/EvalWorkflowSnippet)
// The description was shortened to a few hundred tokens, and the facade and writing rules were moved into the `dynamic-workflows` skill. What is saved is every model request
// About 19,000 tokens have to be reissued; the price is that the model may write scripts without reading the skills. This door turns "reading skills" into submitting scripts
// Premise: There is no successful `Skill(dynamic-workflows)` call in the session history, so reject on resolveInput——
// That step precedes the hook and confirmation window, so what the model gets back is a business failure, and the user cannot see a confirmation window that is destined to be invalid.
//
// The criterion for "reading" is the history visible to the model at the moment (messageHistory of the runtime), not a session-level flag:
// After compaction squeezes the skill text out of the context, the call in the history is no longer there, the door is closed again, and the model has to be read again——
// This is exactly the same semantics that Edit requires Read (after compacting readFileState only leaves the file to be appended to the model). Probe absent
// (Context created directly by session or unit test without Skill tool) Time gate does not take effect: You cannot put an unsatisfiable premise in front of the model.

import { DYNAMIC_WORKFLOW_SKILL_NAME } from "@pixcode/contracts";
import type { ToolHandlerFailure, ToolInputResolutionContext } from "../types.js";

/**
 * Stable error code for "Skill not loaded". Separate from the input parameter level 400 of the four tools: the caller must be able to distinguish "the parameter is wrong" without relying on text.
 * And "read skills first" - the former changes parameters, and the latter calls Skill one more time.
 */
export const WORKFLOW_SKILL_NOT_LOADED_CODE = 428;

/** Criteria for when the gate is present; exported separately for probe implementation and test reuse. */
export function isDynamicWorkflowSkillLoaded(context: ToolInputResolutionContext): boolean {
  return context.hasLoadedSkill?.(DYNAMIC_WORKFLOW_SKILL_NAME) ?? true;
}

/**
 * Refuse without reading the skills. Returning `undefined` means release: the skill has been loaded, or there are no probes in this session (see file header).
 *
 * @param toolName rejects the tool named in the copy, letting the model know which one to try again.
 */
export function requireDynamicWorkflowSkill(
  context: ToolInputResolutionContext,
  toolName: string,
): ToolHandlerFailure | undefined {
  if (isDynamicWorkflowSkillLoaded(context)) return undefined;
  return {
    result: false,
    errorCode: WORKFLOW_SKILL_NOT_LOADED_CODE,
    message: `${toolName} needs the \`${DYNAMIC_WORKFLOW_SKILL_NAME}\` skill loaded in this session before it accepts a script. Call the Skill tool with skill "${DYNAMIC_WORKFLOW_SKILL_NAME}" first — it carries the facade declarations the script is checked against, the authoring rules and this tool's full contract — then call ${toolName} again. Nothing was started.`,
  };
}

/**Exception for CreateWorkflow: Running a saved workflow by name is not scripting and requires no skills. */
export function createWorkflowNeedsSkill(input: unknown): boolean {
  const fields = asRecord(input);
  if (fields === undefined) return true;
  const runsSavedOnly =
    fields.saved !== undefined && fields.script === undefined && fields.path === undefined;
  return !runsSavedOnly;
}

/** Exception for AmendWorkflow: only changing the settings (neither `path` nor `script` is provided) will use the predecessor script instead of writing a script. */
export function amendWorkflowNeedsSkill(input: unknown): boolean {
  const fields = asRecord(input);
  if (fields === undefined) return true;
  return fields.script !== undefined || fields.path !== undefined;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
