import {
  AMEND_WORKFLOW_TOOL_NAME,
  CREATE_WORKFLOW_TOOL_NAME,
  FILL_WORKFLOW_HOLE_TOOL_NAME,
  GET_WORKFLOW_RUN_TOOL_NAME,
  LIST_WORKFLOW_RUNS_TOOL_NAME,
  RESOLVE_WORKFLOW_QUESTION_TOOL_NAME,
  RESPOND_TO_COORDINATOR_TOOL_NAME,
  RESUME_WORKFLOW_RUN_TOOL_NAME,
  SAVE_WORKFLOW_TOOL_NAME,
  type SessionTaskType,
} from "@pixcode/contracts";
import { EXPLORE_AGENT_ALLOWED_TOOLS } from "../../subagent/explore-tools.js";
import type { AgentRuntimeConfig } from "../types.js";
import type { DynamicWorkflowToolSurfaceDeferral } from "../../tool/types.js";
import { normalizeToolNameAlias } from "../../tool/tool-visibility.js";

const EXPLORE_AGENT_ALLOWED_TOOL_SET = new Set<string>(EXPLORE_AGENT_ALLOWED_TOOLS);

/**
 * Additional tools that are not registered at workflow child runtime.
 *
 * Root cause: workflow child (agent call of `/workflow`, `/expert` and script workflow) is forced to
 * yolo, while its interaction events are only mirrored to the parent session on the subagent path (`runtime/methods/subagent.ts` is
 * The only access point for `mirrorSubagentToolEvent`). CreateWorkflow declares alwaysAsk, so a section can be compiled
 * The script will issue a confirmation request in the child that cannot be seen by the parent interface, and hang all the way until the permission times out. Do not register the tool directly.
 * The child gets a clean "tool unavailable" error, not an invisible hang.
 *
 * The long-term solution is to mirror the interaction events of the workflow child to the parent session and process them when the execution engine is implemented.
 */
const WORKFLOW_CHILD_DISALLOWED_TOOLS = [
  CREATE_WORKFLOW_TOOL_NAME,
  // AmendWorkflow and CreateWorkflow have the same alwaysAsk gate, the same nested orchestration, and are enqueued by the same root cause.
  AMEND_WORKFLOW_TOOL_NAME,
  // SaveWorkflow is enqueued for the same root cause: it also declares alwaysAsk, so in the child it will also emit an
  // The parent interface cannot see the confirmation request and times out. ListSavedWorkflows is not listed - the reason for that ban is that there is no window to pop up,
  // Read-only queries do not apply (the two run introspection tools have another root cause, see RUN_INTROSPECTION_TOOLS below).
  SAVE_WORKFLOW_TOOL_NAME,
  // **Structural Disabled** - No further layout is allowed within the child. Recovery = re-execute the entire script (completed node replay, unfinished
  // redistributed), it is the same capability profile as CreateWorkflow new startup; even if the technical problem of "no window to pop up" disappears after no confirmation is required,
  // Nested orchestration (child is pulled up or revived again) is still not open.
  RESUME_WORKFLOW_RUN_TOOL_NAME,
  // ResolveWorkflowQuestion and ResumeWorkflowRun are both structurally disabled, but they adhere to another invariant:
  // The semantics of upgraded Q&A are "the actor asks a question, and the party who created this workflow answers".
  // Letting a child answer easily is tantamount to handing over the right to judge to someone who can change the door. It has quietly degenerated into a conflict between actors.
  // Convince each other - and an actor who is also blocked is the one least qualified to make the decision.
  //
  // **Intentionally duplicated** with bootstrap's `ACTOR_DISALLOWED_TOOLS` (CreateWorkflow already has the same double column
  // Precedent): That one is a subtraction of the persona tool surface on the driver side; this one covers all workflows by taskType
  // child, does not depend on driver, remember to write it.
  RESOLVE_WORKFLOW_QUESTION_TOOL_NAME,
  // FillWorkflowHole and AmendWorkflow have the same root cause (alwaysAsk has no window to pop up in the child) plus the same invariant
  // (Leaving blank means the script asks the **main agent** for code, and subagents are not allowed to write for it): Enter them together.
  FILL_WORKFLOW_HOLE_TOOL_NAME,
] as const;

/**
 * The child runtime does not register the run introspection tool.
 *
 * The root cause is different from the above list: they are read-only and have no gate, but they need to be read through the dwf run port, and the port is only at the top level of the app
 * runtime - child runtime must not be held by invariant (`bootstrap/src/app/dynamic-workflow-run-progress-sink.ts`:
 * If held, the run initiated by the child session will throw the event into the transcript of the parent session). So they will only report in the sub-runtime
 * `workflow_introspection_unavailable` (online 2026-10-20: workflow child called 155 times, all failed).
 * Without registration, the model will not adjust a tool that is bound to fail.
 */
const RUN_INTROSPECTION_TOOLS = [LIST_WORKFLOW_RUNS_TOOL_NAME, GET_WORKFLOW_RUN_TOOL_NAME] as const;

/**
 * The taskType of the child runtime: does not hold the dwf run port (docs/dynamic-workflow/launch.md "workflow child sessions"),
 * There is also no `/workflow` command entry (resolveRuntimeDynamicWorkflowToolSurfaceDeferral below).
 */
const CHILD_TASK_TYPES_WITHOUT_RUN_PORT: ReadonlySet<SessionTaskType> = new Set<SessionTaskType>([
  "subagent_child",
  "workflow_child",
  "nested_workflow_child",
]);

/**
 * Final tool disallow list at runtime: turn-level `toolDisallowlist` overlays structural disables derived by taskType.
 * It is placed here instead of the construction points of each child runtime because there are two construction points
 * (`workflow-facade.ts` and `script-workflow-child-runtime.ts`), the two lists will inevitably drift.
 */
export function resolveRuntimeDisallowedTools(
  config: AgentRuntimeConfig,
): readonly string[] | undefined {
  const structural = [
    ...(config.taskType === "workflow_child" ? WORKFLOW_CHILD_DISALLOWED_TOOLS : []),
    ...(config.taskType !== undefined && CHILD_TASK_TYPES_WITHOUT_RUN_PORT.has(config.taskType)
      ? RUN_INTROSPECTION_TOOLS
      : []),
  ];
  if (structural.length === 0) return config.toolDisallowlist;

  const disallowed = new Set(config.toolDisallowlist ?? []);
  for (const toolName of structural) disallowed.add(toolName);
  return [...disallowed];
}

/**
 * The value of the dynamic workflow grayscale gate on registerBuiltInTools (docs/dynamic-workflow/launch.md "Gray release").
 * **Enabled in absence**: TUI and headless of independent CLI explicitly write true/false according to --workflow-mode,
 * The protocol session is controlled by the trusted Host, and the workflow_child inherits the parent configuration. The default value of fail-closed is
 * The independent CLI entry and appRuntimePreferences of the protocol server are not in this layer.
 *
 * The reason why it is stored here like resolveRuntimeDisallowedTools instead of written at the call point: there are **two** entrances on the registration page.
 * (First assembly of helpers/runtime-tools.ts, branch refresh of methods/embedded-search-branch.ts),
 * Both portals must use the same rule, otherwise closed workflow tools may be re-registered when the tool list is refreshed.
 */
export function resolveRuntimeDynamicWorkflowToolsIncluded(runtime: {
  config: AgentRuntimeConfig;
  dynamicWorkflowToolsActivated: boolean;
}): boolean {
  // enabled ∧ (¬onDemand ∨ activated): The activated state returns to runtime (launch.md "On demand: activation"),
  // Non-onDemand sessions are activated when they are born, so here we still only see enabled for alwaysOn / TUI / headless.
  return runtime.config.dynamicWorkflowEnabled !== false && runtime.dynamicWorkflowToolsActivated;
}

/**
 * When the workflow tool interface is "open, but this session has not been activated", which inactive state is this session in (launch.md "On demand:
 * activation"). Only the onDemand session is not "none" before activation; disabled (the skill is not discoverable), alwaysOn,
 * Activated are all "none". Read the same runtime state as the registration gate above, without saving a copy.
 *
 * Reason for fix (review CR-01, two rounds): The sub-runtime does not have a `/workflow` entry - the command only expands in the input facade of the top-level session,
 * The child runtime is driven directly by `executeTurn` from the parent side, and subsequent activations of the parent session will not change its tool surface. So the sub-runtime is in a separate file
 * "subagent": The prompt given to it cannot promise that "the tool will appear in this session after the user sends /workflow".
 * The criterion is "whether it is a sub-runtime", not "whether it is an Agent sub-agent": the first version only recognized `subagent_child` and missed `/expert`
 * The `workflow_child` (bootstrap/src/app/workflow-facade.ts fully expands the parent configuration, and the onDemand tag follows,
 * born inactive), it is classified as "session". The runtime list above is reused here without making another list.
 */
export function resolveRuntimeDynamicWorkflowToolSurfaceDeferral(runtime: {
  config: AgentRuntimeConfig;
  dynamicWorkflowToolsActivated: boolean;
}): DynamicWorkflowToolSurfaceDeferral {
  if (runtime.config.dynamicWorkflowEnabled === false || runtime.dynamicWorkflowToolsActivated) {
    return "none";
  }
  const taskType = runtime.config.taskType;
  return taskType !== undefined && CHILD_TASK_TYPES_WITHOUT_RUN_PORT.has(taskType)
    ? "subagent"
    : "session";
}

/**
 * Whether Agent always runs in the background (07-subagent.md "PixCode Current Implementation"). Enabled in absence, only explicit false returns to the old form.
 * The same principle applies to the grayscale gate above: the two registration entrances must use the same rules, otherwise branch refresh will change the Agent to another form.
 */
export function resolveRuntimeAgentAlwaysBackground(config: AgentRuntimeConfig): boolean {
  // Reason for repair: The workflow child session (/expert node) expands the parent configuration and inherits the default enable; it only reads the reply of one round,
  // There is no reader for the completion notification after the background subagent, and the results will be lost. Similar to structural disabling, it is determined by taskType, regardless of the switch.
  if (config.taskType === "workflow_child") return false;
  return config.subagents?.alwaysBackground !== false;
}

export function resolveBuiltInToolAllowlist(
  config: AgentRuntimeConfig,
): readonly string[] | undefined {
  const normalizedAllowlist = normalizeBuiltInToolAllowlist(config.toolAllowlist);

  if (config.toolset !== "explore") {
    return appendChildControlTool(config, normalizedAllowlist);
  }

  if (!normalizedAllowlist) {
    return appendChildControlTool(config, EXPLORE_AGENT_ALLOWED_TOOLS);
  }

  return appendChildControlTool(
    config,
    normalizedAllowlist.filter((toolName) => EXPLORE_AGENT_ALLOWED_TOOL_SET.has(toolName)),
  );
}

function appendChildControlTool(
  config: AgentRuntimeConfig,
  allowlist: readonly string[] | undefined,
): readonly string[] | undefined {
  if (!allowlist) {
    return allowlist;
  }

  if (config.taskType === "subagent_child") {
    if (allowlist.includes(RESPOND_TO_COORDINATOR_TOOL_NAME)) {
      return allowlist;
    }
    // Explore will seek tool intersection again before runtime registration, and the child control tool must make up for the final result.
    return [...allowlist, RESPOND_TO_COORDINATOR_TOOL_NAME];
  }

  // workflow child does not have allowlist narrowing (persona has no tool gear, and the tool surface only has subtraction, see
  // bootstrap's workflow-actor-tools.ts), submit_result/elevated by includeSubmitResult/
  // includeEscalate is registered in two gates and does not need to be filled in here.
  return allowlist;
}

function normalizeBuiltInToolAllowlist(
  allowlist: readonly string[] | undefined,
): readonly string[] | undefined {
  return allowlist?.map((toolName) => normalizeToolNameAlias(toolName));
}
