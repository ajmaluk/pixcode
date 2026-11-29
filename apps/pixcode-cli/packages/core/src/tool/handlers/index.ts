// import { replyToChannelToolEntry } from "./reply-to-channel.js";
import {
  SESSION_CONTROL_TOOL_NAMES,
  sessionControlTools,
  sessionControlToolsByKind,
} from "../session-control/index.js";
// ============================================================
// Built-in Tool Handlers
// ============================================================

import {
  AMEND_WORKFLOW_TOOL_NAME,
  CREATE_WORKFLOW_TOOL_NAME,
  EVAL_WORKFLOW_SNIPPET_TOOL_NAME,
  FILL_WORKFLOW_HOLE_TOOL_NAME,
  GET_WORKFLOW_RUN_TOOL_NAME,
  LIST_MODELS_TOOL_NAME,
  LIST_SAVED_WORKFLOWS_TOOL_NAME,
  LIST_WORKFLOW_RUNS_TOOL_NAME,
  RESOLVE_WORKFLOW_QUESTION_TOOL_NAME,
  RESUME_WORKFLOW_RUN_TOOL_NAME,
  SAVE_WORKFLOW_TOOL_NAME,
  SUBMIT_RESULT_TOOL_NAME,
  WAIT_FOR_MCP_SERVERS_TOOL_NAME,
  type JsonSchema,
} from "@pixcode/contracts";
import type { ToolEntry } from "../types.js";
import { deferredToolCallEntry } from "./deferred-tool-call.js";
import { toolSearchToolEntry } from "./tool-search.js";
import { readToolEntry } from "./read.js";
import { writeToolEntry } from "./write.js";
import { editToolEntry } from "./edit.js";
import { bashToolEntry, createBashToolEntry } from "./bash.js";
import type { BashTimeoutPolicy } from "../bash-timeout-policy.js";
import { createJsToolEntry, jsToolEntry } from "./node-repl.js";
import { globToolEntry } from "./glob.js";
import { grepToolEntry } from "./grep.js";
import { webFetchToolEntry } from "./webfetch.js";
import { webSearchToolEntry } from "./websearch.js";
import {
  agentToolEntry,
  createAgentToolEntry,
  createTaskToolEntry,
  taskToolEntry,
} from "./agent.js";
import { isSubagentDispatchToolName } from "../compat.js";
import { skillToolEntry } from "./skill.js";
import { todoReadToolEntry, todoWriteToolEntry } from "./todo.js";
import {
  cronCreateToolEntry,
  cronDeleteToolEntry,
  cronListToolEntry,
  cronPauseSelfToolEntry,
  cronUpdateToolEntry,
} from "./cron.js";
import { offPeakCreateToolEntry, offPeakListToolEntry } from "./off-peak.js";
import { searchPluginsToolEntry, suggestPluginInstallToolEntry } from "./plugin-discovery.js";
import {
  createEnterPlanModeToolEntry,
  enterPlanModeToolEntry,
  exitPlanModeToolEntry,
} from "./plan-mode.js";
import { askUserQuestionToolEntry } from "./ask-user-question.js";
import { sendMessageToolEntry } from "./send-message.js";
import { respondToCoordinatorToolEntry } from "./respond-to-coordinator.js";
import { createSubmitResultToolEntry, submitResultToolEntry } from "./submit-result.js";
import { escalateToolEntry } from "./escalate.js";
import { resolveWorkflowQuestionToolEntry } from "./resolve-workflow-question.js";
import { fillWorkflowHoleToolEntry } from "./fill-workflow-hole.js";
import { taskOutputToolEntry } from "./task-output.js";
import { taskStopToolEntry } from "./task-stop.js";
import { readTopicResourceToolEntry } from "./read-topic-resource.js";
import { amendWorkflowToolEntry } from "./amend-workflow.js";
import { createWorkflowToolEntry } from "./create-workflow.js";
import { saveWorkflowToolEntry } from "./save-workflow.js";
import { listSavedWorkflowsToolEntry } from "./list-saved-workflows.js";
import { listModelsToolEntry } from "./list-models.js";
import { waitForMcpServersToolEntry } from "./wait-for-mcp-servers.js";
import { evalWorkflowSnippetToolEntry } from "./eval-workflow-snippet.js";
import { listWorkflowRunsToolEntry } from "./list-workflow-runs.js";
import { getWorkflowRunToolEntry } from "./get-workflow-run.js";
import { resumeWorkflowRunToolEntry } from "./resume-workflow-run.js";
// import { workflowToolEntry } from "./workflow.js";
import { createToolRuleNameSet } from "../tool-visibility.js";

// The direct branch retains the Glob/Grep tool implementation; the embedded search branch is implemented by registerBuiltInTools
// Unify to hide Glob/Grep and take over searching via Bash find/grep.

export const builtInTools: ToolEntry[] = [
  searchPluginsToolEntry,
  suggestPluginInstallToolEntry,
  ...sessionControlTools,
  toolSearchToolEntry,
  deferredToolCallEntry,
  readToolEntry,
  writeToolEntry,
  editToolEntry,
  // applyPatchToolEntry,
  bashToolEntry,
  globToolEntry,
  grepToolEntry,
  webFetchToolEntry,
  webSearchToolEntry,
  todoReadToolEntry,
  todoWriteToolEntry,
  cronCreateToolEntry,
  cronListToolEntry,
  cronUpdateToolEntry,
  cronDeleteToolEntry,
  cronPauseSelfToolEntry,
  offPeakCreateToolEntry,
  offPeakListToolEntry,
  enterPlanModeToolEntry,
  exitPlanModeToolEntry,
  askUserQuestionToolEntry,
  sendMessageToolEntry,
  respondToCoordinatorToolEntry,
  submitResultToolEntry,
  // Upgrade channel for actors. Completely isomorphic to submit_result:
  // The port is registered on the presence (includeEscalate), by workflow_child's allowlist under `tools:"none"`
  // Make up for it with logic and save it. Default disallow for actors - the actors most likely to hit an unforeseen wall are precisely
  // The one not marked by the author.
  escalateToolEntry,
  taskOutputToolEntry,
  taskStopToolEntry,
  readTopicResourceToolEntry,
  // The channel reply is waiting for the plug-in entrance to be accessed; only the default registration is commented, and the complete implementation is retained.
  // replyToChannelToolEntry,
  agentToolEntry,
  taskToolEntry,
  skillToolEntry,
  jsToolEntry,
  createWorkflowToolEntry,
  amendWorkflowToolEntry,
  // Saved definition: The write-side gate is in the same file as CreateWorkflow (alwaysAsk), and there is no gate on the read-side.
  saveWorkflowToolEntry,
  // Experimental pipeline for workflow authoring: synchronous, read-only (v1), fully transient.
  evalWorkflowSnippetToolEntry,
  // Two read-only tools for run introspection: main session always-on, no gate. They don't enter WORKFLOW_CHILD_DISALLOWED_TOOLS——
  // The reason for that ban is that CreateWorkflow's alwaysAsk has no window to pop up in the sub-runtime, and read-only queries are not applicable; but the sub-runtime
  // runtimes do not hold run ports, they must fail there, so are removed from child runtimes by another rule
  // (RUN_INTROSPECTION_TOOLS in runtime/helpers/tool-allowlist.ts).
  listWorkflowRunsToolEntry,
  getWorkflowRunToolEntry,
  // The recovery entry of run: It is of the same family as the above two read-only introspection tools (same as run_id key and port detection failure), but it is
  // Execution semantics - alwaysAsk must be yolo (cancelled is the user's explicit stop decision, and resurrection must be asked first),
  // Therefore, WORKFLOW_CHILD_DISALLOWED_TOOLS must be entered (child yolo has no window to pop up). Inserted after GetWorkflowRun: run tool cluster next to list/get/resume.
  resumeWorkflowRunToolEntry,
  // Upgrade the main agent side of Q&A: the same family as the above three run tools——
  // The same dwf run port and the same typeof detection failed. The difference with them is downstream: it enters the actor session
  // Disabled list (bootstrap's workflowActorToolPolicy), subagents are not allowed to answer for the main agent.
  resolveWorkflowQuestionToolEntry,
  // The main agent side of blank completion (docs/dynamic-workflow/launch.md "The `FillWorkflowHole` tool"): with
  // Same family as ResolveWorkflowQuestion (same run port, typeof detection failure), but it is writing scripts - same as AmendWorkflow
  // The same alwaysAsk gate and the same owner confirmation-free rule are also included in the disabled list of the workflow child.
  fillWorkflowHoleToolEntry,
  // Definition list (two different things from the two run tools above: that's history, that's something runnable). Both are read-only and have no gate.
  listSavedWorkflowsToolEntry,
  // Model directory: also a read-only, gate-less discovery surface, serving CreateWorkflow / AmendWorkflow
  // `subagent_model`. Not entering WORKFLOW_CHILD_DISALLOWED_TOOLS
  // ——The reason for that ban is that alwaysAsk has no window to pop up in the child, and read-only queries are not applicable.
  listModelsToolEntry,
  // Waiting entry in the MCP connection; only registered when the runtime holds the MCP session. Whether it is visible in this round is determined by getTools(model).
  waitForMcpServersToolEntry,
  // workflowToolEntry,
];

/**
 * Ten Tools That Don’t Register When the Dynamic Workflow Grayscale Gate Is Closed
 * (Including FillWorkflowHole from 2026-09-28: If there is no run in the closed state, the blank will be reached).
 * The semantics of grayscale is "there is no way to start a workflow", so create, revise, save, snapshot experiments and four
 * The run surface tools are also removed from the shelves; the read-only run introspection tools are also listed, because in the closed state they will only point to the history that the user can no longer operate.
 * `ListModels` **not** in this list: this list is also the cold recovery activation criterion (isDynamicWorkflowToolName), but only for
 * Selecting a model for `CreateSession.model` and adjusting ListModels once does not mean that the session has used workflow. Its registration is subject to additional conditions, see
 * The section "Register only if there is a consumer" in registerBuiltInTools (specification 0.15).
 * The old `Workflow` tool (`/expert` script channel) is another feature that is not on this list.
 */
const DYNAMIC_WORKFLOW_TOOL_NAMES: ReadonlySet<string> = new Set([
  CREATE_WORKFLOW_TOOL_NAME,
  AMEND_WORKFLOW_TOOL_NAME,
  SAVE_WORKFLOW_TOOL_NAME,
  LIST_SAVED_WORKFLOWS_TOOL_NAME,
  EVAL_WORKFLOW_SNIPPET_TOOL_NAME,
  LIST_WORKFLOW_RUNS_TOOL_NAME,
  GET_WORKFLOW_RUN_TOOL_NAME,
  RESUME_WORKFLOW_RUN_TOOL_NAME,
  RESOLVE_WORKFLOW_QUESTION_TOOL_NAME,
  FILL_WORKFLOW_HOLE_TOOL_NAME,
]);

/** One of the ten most greyscale-gated workflow tools? Cold recovery is used when activation is determined based on history (launch.md "On demand: activation"). */
export function isDynamicWorkflowToolName(toolName: string): boolean {
  return DYNAMIC_WORKFLOW_TOOL_NAMES.has(toolName);
}

interface RegisterBuiltInToolsOptions {
  includePluginDiscovery?: boolean;
  bashTimeoutPolicy?: BashTimeoutPolicy;
  includeSkill?: boolean;
  includeAgent?: boolean;
  includeSendMessage?: boolean;
  includeRespondToCoordinator?: boolean;
  includeSubmitResult?: boolean;
  /**
   * When present submit_result is registered with typed declaration (`{ result: <schema> }`, strict qualification) for dwf mono
   * Subagent; absence is a universal statement. Only meaningful when includeSubmitResult is true.
   */
  submitResultSchema?: JsonSchema;
  /** Actor upgrade channel; the gate is the same as includeSubmitResult (registered only after WorkflowEscalatePort is injected). */
  includeEscalate?: boolean;
  includeWorkflow?: boolean;
  /** Only specified by trusted boot binding: Select a variant of the session tool of the same name; none of these tools are registered when not specified. */
  sessionControlKind?: "cli" | "app";
  includeAutomation?: boolean;
  /** Off-Peak creates tool surfaces within the session; driven by the host's offPeakToolEnabled flag (grayscale/remote gate). */
  includeOffPeak?: boolean;
  /** Register ReadTopicResource only after injecting topicResourcePort (App hosting session); robot authorization is verified when calling. */
  includeTopicResource?: boolean;
  /**
   * Dynamic workflow grayscale gate. **Only explicit false
   * Only removed** DYNAMIC_WORKFLOW_TOOL_NAMES: Absence means that the caller does not participate in grayscale (TUI, headless,
   * workflow_child), they must retain all tool surfaces; the default value of fail-closed falls on the protocol server side
   * appRuntimePreferences, not at this level.
   */
  includeDynamicWorkflow?: boolean;
  /**
   * Whether Agent/Task always runs in the background (see createAgentToolEntry). Same polarity as dynamic workflow grayscale gate:
   * **On in absence**, only explicit false returns to the old form of optional run_in_background.
   */
  agentAlwaysBackground?: boolean;
  /** WaitForMcpServers: Register only when the runtime holds waitable MCP sessions. */
  includeMcpServerWait?: boolean;
  /** node_repl (js) is turned off by default, enabled by the official browser-use plugin. */
  includeNodeRepl?: boolean;
  /** browser-use instructions and agent.browsers injection are enabled by the official browser-use plugin + the host browser bridge. */
  includeBrowserUse?: boolean;
  embeddedSearchEnabled?: boolean;
  allowedTools?: readonly string[];
  disallowedTools?: readonly string[];
  silentDuplicateWarnings?: boolean;
}

export function registerBuiltInTools(
  registry: {
    register(entry: ToolEntry, options?: { silentDuplicateWarning?: boolean }): void;
  },
  options: RegisterBuiltInToolsOptions = {},
): void {
  const allowedTools = options.allowedTools ? new Set(options.allowedTools) : undefined;
  const disallowedTools = createToolRuleNameSet(options.disallowedTools);

  const sessionControlEntries = options.sessionControlKind
    ? new Map(
        sessionControlToolsByKind[options.sessionControlKind].map((entry) => [
          entry.metadata.name,
          entry,
        ]),
      )
    : undefined;
  for (const builtIn of builtInTools) {
    // There are two implementations of the session tool with the same name: there are only 8 independent CLIs and 4 Apps; absence means no registration.
    let entry = builtIn;
    if (SESSION_CONTROL_TOOL_NAMES.has(builtIn.metadata.name)) {
      const selected = sessionControlEntries?.get(builtIn.metadata.name);
      if (!selected) continue;
      entry = selected;
    }
    if (
      options.embeddedSearchEnabled === true &&
      (entry.metadata.name === "Glob" || entry.metadata.name === "Grep")
    ) {
      continue;
    }
    if (allowedTools && !allowedTools.has(entry.metadata.name)) {
      continue;
    }
    if (disallowedTools?.has(entry.metadata.name)) {
      continue;
    }
    if (isSubagentDispatchToolName(entry.metadata.name) && options.includeAgent !== true) {
      continue;
    }
    if (entry.metadata.name === "Skill" && options.includeSkill === false) {
      continue;
    }
    if (entry.metadata.name === "SendMessage" && options.includeSendMessage !== true) {
      continue;
    }
    if (
      entry.metadata.name === "RespondToCoordinator" &&
      options.includeRespondToCoordinator !== true
    ) {
      continue;
    }
    if (entry.metadata.name === "submit_result" && options.includeSubmitResult !== true) {
      continue;
    }
    if (entry.metadata.name === "escalate" && options.includeEscalate !== true) {
      continue;
    }
    if (
      (entry.metadata.name === "SearchPlugins" || entry.metadata.name === "SuggestPluginInstall") &&
      options.includePluginDiscovery !== true
    )
      continue;
    if (entry.metadata.name === "Workflow" && options.includeWorkflow !== true) {
      continue;
    }
    if (
      (entry.metadata.name === "CronCreate" ||
        entry.metadata.name === "CronList" ||
        entry.metadata.name === "CronUpdate" ||
        entry.metadata.name === "CronDelete" ||
        entry.metadata.name === "CronPauseSelf") &&
      options.includeAutomation !== true
    ) {
      continue;
    }
    if (
      (entry.metadata.name === "OffPeakCreate" || entry.metadata.name === "OffPeakList") &&
      options.includeOffPeak !== true
    ) {
      continue;
    }
    if (
      entry.metadata.name === readTopicResourceToolEntry.metadata.name &&
      options.includeTopicResource !== true
    ) {
      continue;
    }
    if (
      options.includeDynamicWorkflow === false &&
      DYNAMIC_WORKFLOW_TOOL_NAMES.has(entry.metadata.name)
    ) {
      continue;
    }
    // Spec 0.15: ListModels are only registered if they have consumers. Its two consumers are CreateWorkflow (grayscale enabled) and
    // CreateSession (session control is present); leave it when neither is present (such as a grayscale closed subagent), and it will only ask the model to fill in the
    // Tools that don't exist. It is not in DYNAMIC_WORKFLOW_TOOL_NAMES, because that list is also the cold recovery activation criterion,
    // And just adjusting ListModels once to select a model does not mean that the session has used the workflow - the two uses have different answers to it, so they are judged separately.
    if (
      entry.metadata.name === LIST_MODELS_TOOL_NAME &&
      options.includeDynamicWorkflow === false &&
      options.sessionControlKind === undefined
    ) {
      continue;
    }
    if (
      entry.metadata.name === WAIT_FOR_MCP_SERVERS_TOOL_NAME &&
      options.includeMcpServerWait !== true
    ) {
      continue;
    }
    if (entry.metadata.name === "js" && options.includeNodeRepl !== true) {
      continue;
    }
    registry.register(resolveBuiltInToolEntryForBranch(entry, options), {
      silentDuplicateWarning: options.silentDuplicateWarnings,
    });
  }
}

function resolveBuiltInToolEntryForBranch(
  entry: ToolEntry,
  options: RegisterBuiltInToolsOptions,
): ToolEntry {
  if (entry.metadata.name === "Bash") {
    return createBashToolEntry({
      bashTimeoutPolicy: options.bashTimeoutPolicy,
      embeddedSearchEnabled: options.embeddedSearchEnabled,
    });
  }
  if (entry.metadata.name === SUBMIT_RESULT_TOOL_NAME && options.submitResultSchema !== undefined) {
    return createSubmitResultToolEntry(options.submitResultSchema);
  }
  // Grayscale gate manages both tool surface and **description**: There is a line in the description of Agent/Task that "workflow requests must be used instead."
  // CreateWorkflow", that tool does not exist when it is closed, leaving it will only point the model to the non-existent tool. Use the same one as the registration filter
  // options.includeDynamicWorkflow, so the descriptions of the first assembly and branch refresh output must be consistent.
  if (entry.metadata.name === "Agent") {
    return createAgentToolEntry({
      alwaysBackground: options.agentAlwaysBackground !== false,
      dynamicWorkflowEnabled: options.includeDynamicWorkflow !== false,
    });
  }
  if (entry.metadata.name === "Task") {
    return createTaskToolEntry({
      alwaysBackground: options.agentAlwaysBackground !== false,
      dynamicWorkflowEnabled: options.includeDynamicWorkflow !== false,
    });
  }
  if (entry.metadata.name === "EnterPlanMode") {
    return createEnterPlanModeToolEntry({
      embeddedSearchEnabled: options.embeddedSearchEnabled,
    });
  }
  if (entry.metadata.name === "js") {
    return createJsToolEntry({
      browserUseEnabled: options.includeBrowserUse === true,
    });
  }
  return entry;
}
