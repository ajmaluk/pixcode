/**
 * CreateWorkflow's scorecard display constructor. Unpacked from result-display.ts (400 lines of discipline):
 * Same family as workflow-observation-display.ts - dispatch by tool name, safeParse output schema,
 * The display side has an independent length limit.
 */

import {
  AMEND_WORKFLOW_TOOL_NAME,
  CREATE_WORKFLOW_DISPLAY_MAX_DIAGNOSTICS,
  CREATE_WORKFLOW_DISPLAY_MAX_MESSAGE_CHARS,
  CREATE_WORKFLOW_TOOL_NAME,
  CreateWorkflowOutputSchema,
  FILL_WORKFLOW_HOLE_TOOL_NAME,
  type ToolResultDisplayPayload,
} from "@pixcode/contracts";

/**
 * Three tools that share `create_workflow` display: two startup tools, plus blank completion - its output is
 * CreateWorkflowOutput, the picture is a picture of a valid script. The same line renderer of the UI recognizes "this is completion" by the tool name.
 * ("The fill row" of "Holes on the timeline" in docs/dynamic-workflow/presentation.md).
 */
const CREATE_WORKFLOW_DISPLAY_TOOL_NAMES: ReadonlySet<string> = new Set([
  CREATE_WORKFLOW_TOOL_NAME,
  AMEND_WORKFLOW_TOOL_NAME,
  FILL_WORKFLOW_HOLE_TOOL_NAME,
]);

/**
 * ⚠ This projected field set is frozen (the contracts schema comment explains why). gate exclusive
 * In fact - such as the source of saved run and the parsed script - all go through the parameter channel of the tool and do not go to display.
 */
export function createCreateWorkflowDisplay(
  toolName: string,
  output: unknown,
): ToolResultDisplayPayload | undefined {
  // The two startup tools share the same display kind: there is only one implementation on the UI side for pictures, scratch pens and diagnostic cards.
  if (!CREATE_WORKFLOW_DISPLAY_TOOL_NAMES.has(toolName)) return undefined;
  const parsed = CreateWorkflowOutputSchema.safeParse(output);
  if (!parsed.success) return undefined;
  // There is no display for in-place concurrency (docs/dynamic-workflow/launch.md「Changing only the parallelism of a
  // live run"): Not a single line of script in this path is compiled, and the `ok` of the `create_workflow` payload is read on the UI as
  // "Compiled". The criterion is an explicit `retuned` block** rather than a shape - "ok and no status" is also available in this tool
  // This is the origin of "no run port, only typecheck". The tool card therefore returns to the response body section.
  if (parsed.data.retuned !== undefined) return undefined;

  const { causalityGraph, diagnostics, fill, ok } = parsed.data;
  // display does not go through the tool result budget: both the number of diagnoses and the length of a single message must be entered into the real-time event and
  // The length of persistent metadata is independently limited to avoid type errors and extending continuous/replayable messages into unbounded payloads.
  // The causalityGraph has been bounded by the tool output boundary (handler's boundCausalityGraph + output schema),
  // Direct passthrough.
  const errorCount = diagnostics.length;
  const bounded = diagnostics
    .slice(0, CREATE_WORKFLOW_DISPLAY_MAX_DIAGNOSTICS)
    .map((diagnostic) => ({
      line: diagnostic.line,
      column: diagnostic.column,
      code: diagnostic.code,
      message: diagnostic.message.slice(0, CREATE_WORKFLOW_DISPLAY_MAX_MESSAGE_CHARS),
    }));
  const truncated = errorCount > bounded.length;

  return {
    kind: "create_workflow",
    ok,
    errorCount,
    diagnostics: bounded,
    ...(causalityGraph === undefined ? {} : { causalityGraph }),
    ...(truncated ? { truncated: true } : {}),
    // Complete the line to name yourself (CreateWorkflowOutputSchema.fill in contracts explains why display is used).
    ...(fill === undefined ? {} : { fill }),
  };
}
