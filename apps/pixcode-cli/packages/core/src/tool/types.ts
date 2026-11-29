import type {
  ToolSearchExecutionContext,
  ModelCallWrapper,
  WaitForMcpServersOutput,
  InputPreemptionControl,
  InputPreemptionHandling,
} from "@pixcode/contracts";
import type { SessionControlBinding } from "./session-control/contract.js";
import type { McpToolUiDescriptor } from "@pixcode/shared/mcp-apps";
// ============================================================
// Tool Types - Core tool types for registry and executor
// ============================================================

import type {
  CollaborationMode,
  AutomationPort,
  BrowserControlPort,
  CoordinatorResponsePort,
  DynamicWorkflowRunPort,
  DynamicWorkflowSnippetPort,
  PluginDiscoveryPort,
  EmbeddedSearchBackend,
  ExecutionPort,
  ExecutionShellSelection,
  FileSystemPort,
  HttpClientPort,
  ImageProcessorPort,
  JsonSchema,
  Logger,
  Model,
  ModelCatalogPort,
  ModelContentProtection,
  ModelMessageContent,
  ModelToolSideEffectScope,
  OffPeakPort,
  TopicResourcePort,
  PdfDocumentPort,
  PermissionBrokerReasonSource,
  PermissionCapabilityGroup,
  PermissionRuleBehavior,
  PermissionRuleValue,
  PermissionUpdate,
  ProviderNativeToolSpec,
  RiskLevel,
  SessionEvent,
  SessionId,
  SessionModePort,
  SessionStorePort,
  SkillPort,
  SkillTelemetryMetadata,
  SubagentIdentity,
  SubagentPort,
  SubagentRunOptions,
  ToolArtifactStorePort,
  ToolCancellationPolicy,
  ToolContractDeclaration,
  ToolExecutionMode,
  ToolExecutionSpanWriter,
  ToolExecutionTelemetry,
  ToolResultBudgetStrategy,
  ToolResultDisplayPayload,
  ToolTimeoutPolicy,
  TraceContext,
  TraceId,
  TurnId,
  WorkflowEscalatePort,
  WorkflowWebSearchBudgetPort,
  WorkflowPort,
  WorkflowSubmitPort,
} from "@pixcode/contracts";
import type { RuntimeTaskRegistry } from "../runtime-task/registry.js";
import type { SystemReminderSource } from "../system-reminder/source.js";
import type {
  PersistedReadFileStateMetadata,
  PersistedReadFileStateTool,
} from "./read-file-state-metadata.js";

// -----------------------------------------------
// Tool Metadata
// -----------------------------------------------

export interface ToolMetadata {
  shouldDefer?: boolean;
  alwaysLoad?: boolean;
  searchHint?: string;
  name: string;
  description?: string;
  modelInstructions?: readonly string[];
  allowedInPlanMode?: boolean;
  readOnly: boolean;
  destructive: boolean;
  concurrentSafe: boolean;
  requiresUserInteraction?: boolean;
  timeoutMs?: number;
  maxOutputBytes?: number;
  sideEffectScope: ModelToolSideEffectScope;
  riskLevel: RiskLevel;
  needsApproval: boolean;
  providerVisible?: boolean;
  /**
   * Declare the tool to be a final tool that "terminates on success": once a successful result is returned, the executor hangs on that result
   * turnControl terminates the current turn. This is a declaration of the tool's intrinsic capabilities (like concurrentSafe/destructive),
   * Read by the executor instead of guessing the tool name when calling. submit_result Use it to implement the actor's final state submission.
   */
  stopTurnOnSuccess?: boolean;
  /** Trusted display source of MCP discovery; only participates in UI projection and does not participate in permission determination. */
  mcpPresentation?: {
    serverName: string;
    toolName: string;
    description?: string;
    /** From an MCP server declaring pixcode_official authentication; only used to trust structured identifiers in its results. */
    official?: boolean;
    /** The stable id of the plug-in to which this server belongs (`${name}@${marketplace}`); non-plug-in MCP is empty. */
    pluginId?: string;
    /** Tool `_meta` normalized MCP App description; if present, display.ui is projected (pluginId is replaced by serverName by default). */
    ui?: McpToolUiDescriptor;
  };
}

// -----------------------------------------------
// Tool Execution Context
// -----------------------------------------------

export type ToolRuntimeScope = "main" | "subagent";

/**
 * The Agent tool writes the child agent facts into the parent transcript tool part. The identity (including output files) is recorded when the child session is ready;
 * Remember again when launch returns `async_launched`, with `background`.
 */
export interface SubagentToolPartFacts extends SubagentIdentity {
  background?: true;
}

export interface BackgroundTaskControlStopOptions {
  /** Who is stopping: Fill in "model" for TaskStop, and the final status notification will be worded accordingly. */
  initiator?: "user" | "model";
  strict: true;
  traceContext?: TraceContext;
}

export interface BackgroundTaskControlStopResult {
  command?: string;
  ok: boolean;
  reason?:
    | "background_task_cancel_not_supported"
    | "background_task_not_found"
    | "background_task_not_running";
  status?: string;
  taskId: string;
  type?: string;
}

export interface BackgroundTaskControlPort {
  stopBackgroundTask(
    taskId: string,
    options: BackgroundTaskControlStopOptions,
  ): Promise<BackgroundTaskControlStopResult>;
}

/** Input preemption takeover point on the executor side: the tool registers the judgment function through `register`, and the executor uses `decide` to get the result. */
export interface InputPreemptionSlot extends InputPreemptionControl {
  /** Returns `cancel` when no judgment function is registered. */
  decide(): InputPreemptionHandling;
}

/**
 * The inactive form of the workflow tool surface (docs/dynamic-workflow/launch.md "On demand: activation").
 * - `none`: Not "on demand and not activated" (disabled, alwaysOn, activated).
 * - `session`: A session with `/workflow` entry. After the user sends a command, the tool will appear in this session.
 * - `subagent`: sub-runtime (Agent sub-agent, `/expert` and other workflow sub-sessions). The inactive state is created from the parent configuration
 *   Brought, there is no command entry, and the tool surface of this session will not change again.
 */
export type DynamicWorkflowToolSurfaceDeferral = "none" | "session" | "subagent";

export interface ToolExecutionContext {
  toolSearch?: ToolSearchExecutionContext;
  toolCallId: string;
  /**
   * Real-time observation writer for the current Tool. The Handler can only write facts through the narrow interface and cannot touch the original OTel Span.
   */
  telemetry?: ToolExecutionSpanWriter;
  /**
   * Runtime log. Only used by handlers that need to log internal facts about the tool (such as the Bash child process pid).
   * Common logs of start/end of tool calls are still written by the executor.
   */
  logger?: Logger;
  /** Whether the current tool call belongs to the automation dispatch round; write the tool handler to use it for final permission verification. */
  automationTurn?: boolean;
  /**Host admits the current round of automationId injected; CronPauseSelf is the only pause target that does not come from model input. */
  automationId?: string;
  /** Whether the current tool call belongs to the idle task dispatch round; the OffPeakCreate handler uses it for final rejection. */
  offPeakTurn?: boolean;
  traceContext?: TraceContext;
  traceId: TraceId;
  spanId?: string;
  parentSpanId?: string;
  abortSignal: AbortSignal;
  /**
   * The input preemption takeover point for this call (newly created for each executor call). Only the Agent handler passes it to the SubagentPort;
   * Other tools do not register the judgment function and will still cancel it when sending immediately. Only register is exposed here: the judgment function has side effects
   * (When it can be transferred to the background, the foreground Agent will be transferred to the background). It is only called by the executor when the immediate send arrives.
   */
  inputPreemption?: InputPreemptionControl;
  backgroundTaskControlPort?: BackgroundTaskControlPort;
  emitEvent?: (event: SessionEvent) => Promise<void>;
  executionPort?: ExecutionPort;
  /** browser-use control port; node_repl's agent.browsers.* is executed here. By default, browser is disabled. */
  browserControlPort?: BrowserControlPort;
  /** Official browser-use plugin docs asset catalog; only used in agent.browsers.documentation() when browser-use is enabled. */
  browserDocumentationRoot?: string;
  fileSystemPort?: FileSystemPort;
  httpClientPort?: HttpClientPort;
  imageProcessorPort?: ImageProcessorPort;
  pdfDocumentPort?: PdfDocumentPort;
  model?: Model;
  /** Core Server's Selection override for the front-end child. */
  subagentModelOverride?: SubagentRunOptions["modelOverride"];
  skillPort?: SkillPort;
  subagentPort?: SubagentPort;
  coordinatorResponsePort?: CoordinatorResponsePort;
  /** The port where the workflow actor submits the final results and waits for the engine's decision; only injected in the workflow actor session. */
  workflowSubmitPort?: WorkflowSubmitPort;
  /** The port on which workflow actor escalation blocks questions and waits for a reply from the master agent; only injected in workflow actor sessions. */
  workflowEscalatePort?: WorkflowEscalatePort;
  /** WebSearch budget per ask for workflow actors; only injected in workflow actor sessions, no limit if absent. */
  webSearchBudget?: WorkflowWebSearchBudgetPort;
  artifactStore?: ToolArtifactStorePort;
  /** Trusted root session assembly only; subagents do not inherit this control. */
  sessionControl?: SessionControlBinding;
  automationPort?: AutomationPort;
  offPeakPort?: OffPeakPort;
  topicResourcePort?: TopicResourcePort;
  pluginDiscoveryPort?: PluginDiscoveryPort;
  sessionStore?: SessionStorePort;
  sessionModePort?: SessionModePort;
  workflowPort?: WorkflowPort;
  /** workflow run submission port; if absent, CreateWorkflow will return to placeholder diagnosis without starting. */
  dynamicWorkflowRunPort?: DynamicWorkflowRunPort;
  /** dwf snippet synchronization execution port; if it is absent, EvalWorkflowSnippet will report business failure if the capability is absent. */
  dynamicWorkflowSnippetPort?: DynamicWorkflowSnippetPort;
  /** Model directory port; if it is absent, ListModels will report that the capability is absent, and the subagent_model of CreateWorkflow will be rejected. */
  modelCatalogPort?: ModelCatalogPort;
  /** The port of WaitForMcpServers; if it is absent, the tool will report the capability is absent. */
  mcpServerWaitPort?: McpServerWaitPort;
  runtimeTaskRegistry?: RuntimeTaskRegistry;
  readFileState?: ReadFileStateMap;
  recordReadFileStateMetadata?: (metadata: PersistedReadFileStateMetadata) => void;
  /** Record the subagent facts derived from this call; the executor hangs the last record (both successful and failed results are hung), and the settlement is written into the tool part. */
  recordSubagent?: (facts: SubagentToolPartFacts) => void;
  /** Record Skill resolved metadata; only used for telemetry, does not change the visible results of the model. */
  recordSkillTelemetryMetadata?: (metadata: SkillTelemetryMetadata) => void;
  /**
   * Synchronous read-only probe (of handlers/skill.ts) "Whether the workflow tool surface of this session is on-demand and not yet activated at the moment, and which one it is"
   * Inactive prompt). The runtime reads directly from its own `dynamicWorkflowToolsActivated`, no copy is stored here. absent =
   * The caller does not participate (the context created directly by the unit test, the embeddant without runtime), no prompt is given - and the skill gate "probe is absent"
   * The same agreement shall not take effect.
   */
  getDynamicWorkflowToolSurfaceDeferral?: () => DynamicWorkflowToolSurfaceDeferral;
  bashShellSelection?: ExecutionShellSelection;
  embeddedSearch?: ToolEmbeddedSearchContext;
  setWorkingDirectory?: (cwd: string) => Promise<void> | void;
  workingDirectory: string;
  workspaceRoot: string;
  workspaceIdentity?: string;
  /** The key of the workspace to which the session belongs; managed worktree session = project, not equal to workingDirectory. */
  workspaceKey?: string;
  remoteSessionId?: string;
  clientMode?: "desktop-continuous" | "web-remote-replayable";
  deliveryKind?: "desktop-continuous" | "web-remote-replayable";
  memoryRoot?: string;
  runtimeScope?: ToolRuntimeScope;
  /** This runtime is a subagent started in the foreground; the background Bash uses this to indicate that there will be no further notifications after the final reply. */
  syncSubagent?: boolean;
  providerVisibleToolNames?: readonly string[];
  sessionId: SessionId;
  turnId?: TurnId;
  /**
   * Fields that the user has adjusted in the confirmation window and have been applied to this input parameter ({@link ToolEntry.applyInputAdjustments}
   * `applied`). According to it, the handler tells the model that "the actual running value is not the value you passed"; its absence means that there is no adjustment.
   */
  inputAdjustments?: Readonly<Record<string, unknown>>;
}

export interface ToolEmbeddedSearchContext {
  backend?: EmbeddedSearchBackend;
  enabled: boolean;
  findAndGrepEnabled?: boolean;
}

export interface ReadFileStateEntry {
  path: string;
  /**
   * The text that the model sees. All records written when the tool is executed; records reconstructed from a new snapshot by cold recovery or rewind only contain
   * contentSha256, no text.
   * Always use read-file-state.ts's readFileStateContentMatches for comparison content.
   */
  content?: string;
  /** sha256 of the body (hashReadFileStateContent of read-file-state.ts); only cold recovery or rewind records reconstructed from a new snapshot take it. */
  contentSha256?: string;
  offset?: number;
  limit?: number;
  isPartialView: boolean;
  readAt: Date;
  sourceTool?: PersistedReadFileStateTool;
  /**
   * The original writing of `file_path` in the tool input is only valid if it is different from path. Read permission rules match the original string,
   * Compaction compensation uses it and path to determine deny once each (see file recovery of rewind-compact.md).
   */
  requestedPath?: string;
  revisionId?: string;
  mtimeMs?: number;
  sizeBytes?: number;
  /** The session start is written by context (MEMORY.md index); only used within the process and does not enter tool part metadata. */
  seededFromContext?: true;
  /** Cold recovery is written from the tool part snapshot; only used within the process. compaction Sort by read time when selecting files for compaction. */
  restoredFromSession?: true;
}

/** The keys are `createReadFileStatePathKey(path)`: one per file. */
export type ReadFileStateMap = Map<string, ReadFileStateEntry>;

// -----------------------------------------------
// Tool Handler
// -----------------------------------------------

/**
 * Runtime port for WaitForMcpServers. The session view is the only source of state: ports only select targets by name, wait to leave the connection state and classify,
 * No connection or authorization is initiated. By default, servers wait for all pending; if there are no pending servers, the failed server is reported.
 */
export interface McpServerWaitPort {
  waitForServers(
    servers: readonly string[] | undefined,
    signal?: AbortSignal,
  ): Promise<WaitForMcpServersOutput>;
}

// The tool handler uses this return value to express expected business failure; the successful output does not use this reserved shape.
export interface ToolHandlerFailure {
  result: false;
  errorCode: number;
  message: string;
}

export interface ToolInputValidationContext {
  runtimeTaskRegistry?: RuntimeTaskRegistry;
  /** The same execution port as handler; Bash uses it to determine whether the background is available. */
  executionPort?: ExecutionPort;
  /** The same shell selection as handler; Bash syntax is not judged under CMD. */
  bashShellSelection?: ExecutionShellSelection;
}

export type ToolInputValidationResult = { result: true } | ToolHandlerFailure;

/**
 * The context of {@link ToolEntry.resolveInput}. Narrow enough to only parse what is really needed - the working directory is "in the project
 * "Where does the thing live?" If you give it more, it will turn a normalized hook into a second execution entrance.
 */
export interface ToolInputResolutionContext {
  workingDirectory?: string;
  runtimeTaskRegistry?: RuntimeTaskRegistry;
  /**
   * workflow run port and session id: AmendWorkflow uses them to parse `run_id` into "whether the predecessor belongs to this session,
   * Are you still running?" fact block. Still read only -
   * The normalization hook does not therefore become a second execution entry.
   */
  dynamicWorkflowRunPort?: DynamicWorkflowRunPort;
  /**
   * Model directory port: CreateWorkflow / AmendWorkflow Use it to parse `subagent_model` into a canonical form, but it cannot be solved
   * Before the confirmation window**, it will be returned as a business failure.
   * Synchronous, read-only, and here for the same reason as `dynamicWorkflowRunPort`. If the field is given in absence, it will be rejected——
   * Do not silently pass a string that the host cannot understand.
   */
  modelCatalogPort?: ModelCatalogPort;
  sessionId?: string;
  /**
   * Probe for "Is this session loaded with a skill at the moment?" (handlers/workflow-skill-gate.ts). Used by runtime
   * The provider can see the historical answers (agent/loaded-skills.ts), so after compaction the answers change back along with the history.
   * no. Absent = There is no Skill tool in this session or the caller does not participate (the context is directly created by the unit test), and the door does not take effect.
   */
  hasLoadedSkill?: (skillName: string) => boolean;
}

export type ToolInputResolutionResult = { result: true; input: unknown } | ToolHandlerFailure;

/**
 * The result of {@link ToolEntry.applyInputAdjustments}: the adjusted input parameters and the part of the adjustment that actually takes effect
 * (The key is the same as the input parameter field name; changes that are the same as the original value of the input parameter are not counted). The absence of `applied` means nothing has changed.
 */
export type ToolInputAdjustmentResult =
  | { result: true; input: unknown; applied?: Readonly<Record<string, unknown>> }
  | ToolHandlerFailure;

export type ToolHandler<TInput = unknown, TOutput = unknown> = (
  input: TInput,
  context: ToolExecutionContext,
) => Promise<TOutput>;

// -----------------------------------------------
// Tool Entry
// -----------------------------------------------

export interface ToolEntry extends ToolContractDeclaration {
  /** The ownership of host resources is fixed before approval; all return paths are released, and the cancellation signal enters the existing cancellation chain. */
  retainExecution?: (callId: string) => { signal: AbortSignal; release(): void };
  aliases?: readonly string[];
  /**
   * Host-issued atomicity policy for model content. Only an authority-verified
   * registration path may set this; executor code must never infer it from a
   * tool name or from model-visible content.
   */
  modelContentProtection?: ModelContentProtection["kind"];
  /**
   * Optional provider-visible character threshold for tools whose upstream contract
   * budgets UTF-16 characters rather than UTF-8 bytes.
   */
  maxModelChars?: number;
  /**
   * MIME type for provider-visible model content persisted by the result budget.
   * Defaults to the handler result shape when omitted.
   */
  resultArtifactContentType?: string;
  metadata: ToolMetadata;
  /**
   * Only written by trusted sources authenticated by the host; cannot be derived from MCP names or descriptors visible to the model.
   */
  permissionCapabilityGroup?: PermissionCapabilityGroup;
  /**
   * After the provider contract has been frozen, atomically switch the advertisement entry to the current live execution entry.
   * This step occurs before input verification, Hook and permission judgment, and provider-visible contracts cannot be changed.
   */
  resolveForExecution?: (input: {
    signal?: AbortSignal;
  }) => Promise<{ status: "ready"; entry: ToolEntry } | { status: "unavailable"; message: string }>;
  executionMode?: ToolExecutionMode;
  providerNative?: ProviderNativeToolSpec;
  handler: ToolHandler;
  /**
   * When the call times out or is canceled before the handler returns, the reconciliation instructions (specification 0.15) are appended to the model; return undefined and do not append.
   *
   * Only serve write operations where "the request may have been accepted, but the receipt has not been sent back": they rely on the receipt to hand over the request identity to the model, and the receipt cannot be sent back.
   * The model cannot get the identity and can only make a new request, so the execution is repeated. The executor only calls it on timeout and mid-execution cancellation errors.
   */
  describeUnsettledCall?: (input: unknown, toolCallId: string) => string | undefined;
  /**
   * When the tool call fails (the handler throws an error, or an error is reported in the subsequent result processing stage), the supplementary text is appended to the model, following the original error text;
   * Return undefined without appending. Only enter `ToolExecutionResult.modelContent` without changing `error.message`, tool error events and logs.
   * When calling synchronously in the failure branch of the executor, no error must be thrown: throwing an error will prevent the failure result from being generated.
   */
  formatErrorModelContent?: (error: unknown) => string | undefined;
  /** The homologous projection of the current turn model capability to the provider descriptor and executor schema. */
  resolveModelContract?: (context: ToolExecutionModelContext) => {
    description?: string;
    inputSchema?: JsonSchema;
  };
  validateInput?: (
    input: unknown,
    context: ToolInputValidationContext,
  ) => ToolInputValidationResult;
  /**
   * Normalize the input parameters emitted by the model into the execution facts that will occur. executor after `validateInput`,
   * Called before PreToolUse hook, the return value directly replaces `executionInput`.
   *
   * Location is what it's all about. Afterwards hook, project permission rules, permission event payload, `prepareApproval`, handler
   * Everything is read from the same normalized input, so three things are done at once:
   *   1. The strategy is not bypassed - a PreToolUse hook that scans the script can also see the real script on the saved run;
   *   2. Visible across versions - the input channel is schema-free transparent transmission for each client version, but the display channel is not;
   *   3. Confirm and execute the same byte - it is only parsed once, and that byte is brought all the way to the handler. There is no approval for A to run B.
   *
   * Therefore, the return value must still satisfy `inputSchema` / `runtimeInputSchema` (after the hook is rewritten, the executor will
   * Check again). If parsing fails, {@link ToolHandlerFailure} will be returned, and the executor will close before the hook - that is
   * Business failure is not an infrastructure failure, and users should not be interrupted to confirm first.
   */
  resolveInput?: (
    input: unknown,
    context: ToolInputResolutionContext,
  ) => Promise<ToolInputResolutionResult> | ToolInputResolutionResult;
  /**
   * Apply the adjustments the user makes to input parameters in the confirmation window (docs/dynamic-workflow/launch.md "Adjusting the settings in
   * the window"). The executor is called after authorization and before the handler. `adjustments` is the result of the broker.
   * `inputAdjustments`. The returned input parameters must still be in the shape produced by `resolveInput` - the handler is not opened for adjustment
   * One path; failure means the tool fails and the handler does not run. Synchronous: Read only existing ports in the context, no I/O is performed.
   * Undeclared tools ignore all adjustments.
   */
  applyInputAdjustments?: (
    input: unknown,
    adjustments: Readonly<Record<string, unknown>>,
    context: ToolInputResolutionContext,
  ) => ToolInputAdjustmentResult;
  formatModelContent?: (output: unknown) => ModelMessageContent;
  /**
   * formatModelContent returns true when the output has been limited to its own length (for example, the Bash failure result retains the head and tail by characters);
   * The serializer no longer places or truncates this type of output according to resultBudget.
   */
  isModelContentBounded?: (output: unknown) => boolean;
  /** The prompt that immediately follows the batch of results after the tool batch is settled does not enter tool_result (such as the truncated description of the Read partial view). */
  formatBatchNotice?: (output: unknown) => ToolBatchNotice | undefined;
  formatPersistedModelContent?: (
    input: ToolPersistedModelContentInput,
  ) => ModelMessageContent | undefined;
  resolveTimeoutBudgetMs?: (
    input: unknown,
    context?: ToolExecutionModelContext,
  ) => number | undefined;
  resolvePermissionCapability?: (
    input: unknown,
    context?: ToolRuntimePermissionCapabilityContext,
  ) => ToolRuntimePermissionCapability | undefined;
  resolvePermissionRulePolicy?: (
    input: unknown,
    context?: ToolRuntimePermissionCapabilityContext,
  ) => ToolPermissionRulePolicy | undefined;
  /**
   * Last word on an `ask` decision, owned by the tool. Runs after the permission service
   * has already decided to ask, so it can only narrow the ask to a pass (`proceed`) or
   * enrich it with a preview — it can never turn an allow into an ask.
   *
   * Synchronous like the other permission hooks: it inspects the input the executor
   * already holds and must not perform I/O on the approval path. A tool that needs to
   * read the world before it can build a preview belongs in {@link resolveInput}, which
   * runs earlier, is async, and whose result the whole downstream chain shares.
   */
  prepareApproval?: (input: unknown) => ToolApprovalGate;
  inputSchema: JsonSchema;
  runtimeInputSchema?: unknown;
  runtimeOutputSchema?: unknown;
  timeout: ToolTimeoutPolicy;
  cancellation: ToolCancellationPolicy;
}

export type ToolApprovalGate =
  | { gate: "proceed" }
  | { gate: "ask"; display?: ToolResultDisplayPayload };

export interface ToolPermissionRulePolicy {
  evaluateRules: (
    behavior: PermissionRuleBehavior,
    rules: readonly PermissionRuleValue[],
  ) => boolean;
  suggestedPermissionUpdates: PermissionUpdate[];
}

export interface ToolPersistedModelContentInput {
  output: unknown;
  content: string;
  persistedPath: string;
  originalBytes: number;
}

export interface ToolRuntimePermissionCapability {
  userApprovalRule?: string;
  allowedInPlanMode?: boolean;
  destructive?: boolean;
  needsApproval?: boolean;
  readOnly?: boolean;
  requiresUserInteraction?: boolean;
  riskLevel?: RiskLevel;
  sideEffectScope?: ModelToolSideEffectScope;
  permission?: Partial<ToolContractDeclaration["permission"]>;
}

export interface ToolRuntimePermissionCapabilityContext {
  mode?: CollaborationMode;
  bashShellSelection?: ExecutionShellSelection;
  runtimeScope?: ToolRuntimeScope;
  workingDirectory?: string;
  workspaceRoot?: string;
}

export interface ToolExecutionModelContext {
  model?: Model;
}

// -----------------------------------------------
// Execution Results
// -----------------------------------------------

export interface ToolBatchNotice {
  source: SystemReminderSource;
  content: string;
}

export interface ToolExecutionResult {
  toolCallId: string;
  toolName: string;
  success: boolean;
  output: unknown;
  turnControl?: ToolExecutionTurnControl;
  followUpUserInput?: ToolExecutionFollowUpUserInput;
  display?: ToolResultDisplayPayload;
  modelContent?: ModelMessageContent;
  /**
   * Tool Hook gives additional context to the model, each item has been written as `<Event>:<ToolName> hook additional context: …`.
   * Do not enter tool results; for settlement, write each item as a `tool_hook_context` attachment after this batch of tool results.
   */
  hookAdditionalContexts?: string[];
  readFileStateMetadata?: PersistedReadFileStateMetadata;
  /** Agent calls the derived sub-agent fact (available only after the child session is ready); both success and failure results are carried. */
  subagent?: SubagentToolPartFacts;
  serialization?: ToolResultSerialization;
  /** Executor's summarized internal performance facts; visible Tool Output without entering the model. */
  performance?: ToolExecutionTelemetry;
  error?: {
    code?: string;
    detail?: string;
    type: string;
    message: string;
    reasonSource?: PermissionBrokerReasonSource;
    stack?: string;
  };
  durationMs: number;
  startedAt: Date;
  completedAt: Date;
}

export interface ToolExecutionFollowUpUserInput {
  input: string;
  reasonSource: PermissionBrokerReasonSource;
}

export interface ToolExecutionTurnControl {
  reason: "automation_create_limit" | "plan_exit_denied" | "subagent_terminal";
  stopTurnAfterResult: boolean;
}

export interface ToolResultSerialization {
  content: string;
  modelContent?: ModelMessageContent;
  originalBytes: number;
  /**
   * The actual bytes requested going into the model. For protected CUA structured frames, serialize text within the image block
   * Only rendered as a short placeholder, but the real base64 raster is sent as-is - so here = serialized text
   * Bytes + real media payload, cost/usage observations (setOutputBytes, turn-tool-usage,
   * usage-observability) may not undercount images. The aggregate is the only public metering state.
   */
  returnedBytes: number;
  truncated: boolean;
  budgetStrategy: ToolResultBudgetStrategy;
  artifactPath?: string;
}

export interface ToolBatchResult {
  toolCallId: string;
  results: ToolExecutionResult[];
  allSucceeded: boolean;
}

// -----------------------------------------------
// Executable Tool Call
// -----------------------------------------------

export interface ExecutableToolCall {
  modelCallWrapper?: ModelCallWrapper;
  id: string;
  name: string;
  input: unknown;
}

// -----------------------------------------------
// Batch Events
// -----------------------------------------------

export type ToolBatchEvent =
  | { type: "batch_start"; parallelGroupIndex: number; toolCallIds: string[] }
  | {
      type: "batch_complete";
      parallelGroupIndex: number;
      results: ToolExecutionResult[];
    }
  | { type: "tool_start"; toolCallId: string }
  | { type: "tool_complete"; result: ToolExecutionResult }
  | { type: "error"; error: Error; toolCallId?: string };
