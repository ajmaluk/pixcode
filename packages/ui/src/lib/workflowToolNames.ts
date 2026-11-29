/**
 * The workflow tools are identified by name and are merged into three original matchers of the same type:
 * - Reusable workflows: `SaveWorkflow` / `ListSavedWorkflows`;
 * - Upgrade Q&A: `escalate` / `ResolveWorkflowQuestion`;
 * - Observation and recovery: `GetWorkflowRun` / `ListWorkflowRuns` / `EvalWorkflowSnippet` and `ResumeWorkflowRun`;
 * - Model catalog: `ListModels`.
 *
 * Why not go to `resolveToolCallIdentity`: these tool names are not in `packages/shared`
 * In `PIXCODE_KNOWN_TOOL_NAMES`, the identity will only return `unknown` for them, and the diversion will fall into the raw JSON trap.
 *
 * And these determinations must be ranked before family diversion: the bottom branch of `workflow` family is CreateWorkflow
 * card (`resolveRenderer.ts`) with the run confirmation block (`PermissionDialog.tsx`) once someone registers these names
 * Entering the workflow family, saving and enumerating will be silently rendered into "Create Workflow" - the save confirmation window will even grow.
 * Cause and Effect Diagram with Refine option. Determine first by name so that both worlds before and after registration can be established.
 */

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeToolToken(value: unknown): string {
  // Follow the same method as cron-create.tsx: erase the uppercase and lowercase characters and delimiters, `SaveWorkflow` / `save_workflow`
  // Both wire spellings match.
  return typeof value === "string" ? value.toLowerCase().replace(/[^a-z0-9]/gu, "") : "";
}

interface WorkflowToolNameSource {
  toolName?: string | null;
  kind?: string | null;
  title?: string | null;
  raw?: unknown;
}

function matchesToolName(source: WorkflowToolNameSource, token: string): boolean {
  const rawNames = isPlainRecord(source.raw)
    ? [source.raw.toolName, source.raw.tool_name, source.raw.name]
    : [];
  return [source.toolName, source.kind, source.title, ...rawNames].some(
    (value) => normalizeToolToken(value) === token,
  );
}

export function isSaveWorkflowToolCall(source: WorkflowToolNameSource): boolean {
  return matchesToolName(source, "saveworkflow");
}

export function isListSavedWorkflowsToolCall(source: WorkflowToolNameSource): boolean {
  return matchesToolName(source, "listsavedworkflows");
}

export function isEscalateToolCall(source: WorkflowToolNameSource): boolean {
  return matchesToolName(source, "escalate");
}

export function isResolveWorkflowQuestionToolCall(source: WorkflowToolNameSource): boolean {
  return matchesToolName(source, "resolveworkflowquestion");
}

export function isGetWorkflowRunToolCall(source: WorkflowToolNameSource): boolean {
  return matchesToolName(source, "getworkflowrun");
}

export function isListWorkflowRunsToolCall(source: WorkflowToolNameSource): boolean {
  return matchesToolName(source, "listworkflowruns");
}

export function isEvalWorkflowSnippetToolCall(source: WorkflowToolNameSource): boolean {
  return matchesToolName(source, "evalworkflowsnippet");
}

export function isResumeWorkflowRunToolCall(source: WorkflowToolNameSource): boolean {
  return matchesToolName(source, "resumeworkflowrun");
}

/**
 * Model directory. The same style is judged by name:
 * `ListModels` is not in the list of known tools, and the backend card will spread out the model text starting with providerId as it is.
 */
export function isListModelsToolCall(source: WorkflowToolNameSource): boolean {
  return matchesToolName(source, "listmodels");
}

/**
 * Create portal. Rendering offloading still uses the `workflow` family (its core is to create cards); this judgment by name is only for readers who have not gone through the offloading:
 * The manuscript number link of the compilation feedback must be recognized in the line window.
 * Each time it is created, the family will include revisions.
 */
export function isCreateWorkflowToolCall(source: WorkflowToolNameSource): boolean {
  return matchesToolName(source, "createworkflow");
}

/**
 * Revised entry. It has been registered into workflow
 * family (press family in the confirmation window to select the run confirmation block), but the tool line is still judged by name: the same create-workflow renderer is replaced
 * A revision vocabulary, rather than having the family draw it out as a regular "Create Workflow" card.
 */
export function isAmendWorkflowToolCall(source: WorkflowToolNameSource): boolean {
  return matchesToolName(source, "amendworkflow");
}

/**
 * Blank completion (docs/dynamic-workflow/launch.md "The `FillWorkflowHole` tool"). Same path as revision: registered
 * workflow family (press family in the confirmation window to select the run confirmation block), and the tool line is replaced by a set of blank words from the create-workflow renderer
 * ——"The blank is being filled / the blank is completed in draft / the blank has been completed" (docs/dynamic-workflow/presentation.md "The fill row").
 */
export function isFillWorkflowHoleToolCall(source: WorkflowToolNameSource): boolean {
  return matchesToolName(source, "fillworkflowhole");
}
