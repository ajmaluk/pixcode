import type {
  ExecutableToolCall,
  ExecutionShellSelection,
  Model,
  ModelToolContract,
  ToolCall,
  ToolExecutionResult,
  TraceContext,
} from "../deps.js";
import type { AgentTelemetryCausation, ModelApiOperation } from "@pixcode/contracts";
import {
  PermissionService,
  createDenyPermissionBroker,
  createToolExecutor,
  defaultPermissionConfig,
  traceContextToLogContext,
} from "../deps.js";
import type { RuntimeMessageEntry } from "../../agent/message-history.js";
import type { ReadFileStateMap } from "../../tool/types.js";
import type { AgentRuntimeInternal } from "../internal.js";
import { getSessionShellSelectionFromConfig } from "../methods/session-shell-environment.js";
import { scheduleTools } from "../methods/tools.js";
import { prepareRuntimeProviderRequest } from "./runtime-provider-request-messages.js";
import { createRefreshRuntimeHeadersBeforeModelAttempt } from "../methods/model-runtime-headers.js";
import { createRuntimeModel, withModelInvocationContext } from "../methods/runtime-model.js";

export interface ProjectMemoryAgentContext {
  /** Memory executor executes the Bash shell; the tool strategy is determined based on the same copy, and both sides cannot read it once. */
  bashShellSelection: ExecutionShellSelection | undefined;
  causation?: AgentTelemetryCausation;
  memoryRoot: string;
  providerEntries: readonly RuntimeMessageEntry[];
  midConversationSystem: AgentRuntimeInternal["config"]["midConversationSystem"];
  model: Model;
  operation: ModelApiOperation;
  readFileState: ReadFileStateMap;
  tools: readonly ModelToolContract[];
  traceContext: TraceContext;
  workingDirectory: string;
  workspaceRoot: string;
}

export function captureProjectMemoryAgentContext(
  runtime: AgentRuntimeInternal,
  input: {
    memoryRoot: string;
    /** Extraction inherits the Turn Model that produced the job. */
    model?: Model;
    operation: ModelApiOperation;
    traceContext: TraceContext;
  },
): ProjectMemoryAgentContext {
  const baseModel =
    input.model ??
    createRuntimeModel(runtime, {
      selection: runtime.getSessionModelSelection(),
    });
  const model = withModelInvocationContext(baseModel, (request) => ({
    // Extraction is a consumer of transcript; it does not write its own requests back to the same model-io directory,
    // Prevent the background link from occupying the rollout slot and self-feedback in subsequent Extraction.
    metadata: {
      ...traceContextToLogContext(input.traceContext),
      querySource: input.operation,
      skipTranscript: true,
    },
    modelCall: { operation: input.operation },
    refreshRuntimeHeadersBeforeAttempt: createRefreshRuntimeHeadersBeforeModelAttempt(runtime, {
      abortSignal: request.abortSignal,
      model,
      traceContext: input.traceContext,
    }),
    traceContext: input.traceContext,
  }));
  return {
    bashShellSelection: getSessionShellSelectionFromConfig(runtime.config),
    causation: runtime.agentTelemetry.captureCausation(),
    memoryRoot: input.memoryRoot,
    // Extraction consumes this shallow snapshot of members across asynchronous boundaries; it relies on RuntimeMessageEntry
    // Remains immutable after entering MessageHistory. Subsequent operations can only be append, overall replace or copy-on-write.
    // It is prohibited to modify the shared entry/message/content in place, otherwise it will pollute the scheduled Memory context.
    providerEntries: [...runtime.messageHistory.borrowReadOnlyRuntimeEntries()],
    midConversationSystem: runtime.config.midConversationSystem,
    model,
    operation: input.operation,
    readFileState: new Map(runtime.readFileState),
    // Memory's existing execution policy does not allow ToolSearch; historical references are downgraded only in this request projection.
    tools: runtime
      .getTools(model)
      .filter((tool) => tool.name !== "ToolSearch")
      .map((tool) => ({ ...tool })),
    traceContext: input.traceContext,
    workingDirectory: runtime.workingDirectory,
    workspaceRoot: runtime.workspaceRoot,
  };
}

/** Memory Agent's initial entries: Main's provider entries plus prompt. */
export function projectMemoryAgentEntries(
  context: ProjectMemoryAgentContext,
  prompt: string,
): RuntimeMessageEntry[] {
  // It is the same as prepareRuntimeProviderRequest with prompt appended, and the first round of requests remains unchanged byte by byte.
  return [...context.providerEntries, { message: { role: "user", content: prompt } }];
}

/** Use Main's renderer to generate Memory requests from entries (MCS, merge tool_result, ToolSearch exposure, cache control). */
export function renderProjectMemoryAgentRequest(
  context: ProjectMemoryAgentContext,
  entries: readonly RuntimeMessageEntry[],
) {
  return prepareRuntimeProviderRequest(
    {
      config: { midConversationSystem: context.midConversationSystem },
    },
    {
      applyCacheControl: true,
      entries,
      model: context.model,
      tools: context.tools,
    },
  ).request;
}

/** Memory Agent's tools are executed according to Main's schedule: concurrentSafe's parallel, and the rest in sequence. */
export function createProjectMemoryAgentToolRunner(
  runtime: AgentRuntimeInternal,
  context: ProjectMemoryAgentContext,
) {
  const executor = createProjectMemoryAgentToolExecutor(runtime, context);
  return async (
    toolCalls: ExecutableToolCall[],
    options: { abortSignal?: AbortSignal },
  ): Promise<ToolExecutionResult[]> => {
    const schedule = await scheduleTools.call(runtime, toolCalls as ToolCall[]);
    const run = executor.executeSchedule(toolCalls, schedule, {
      signal: options.abortSignal,
      traceContext: context.traceContext,
    });
    for (;;) {
      const next = await run.next();
      if (next.done) return next.value;
    }
  };
}

function createProjectMemoryAgentToolExecutor(
  runtime: AgentRuntimeInternal,
  context: ProjectMemoryAgentContext,
) {
  return createToolExecutor({
    artifactStore: runtime.artifactStore,
    emitEvent: async () => {},
    executionPort: runtime.executionPort,
    fileSystemPort: runtime.fileSystemPort,
    getBashShellSelection: () => context.bashShellSelection,
    getMode: () => "yolo",
    getMemoryRoot: () => context.memoryRoot,
    getWorkingDirectory: () => context.workingDirectory,
    getWorkspaceRoot: () => context.workspaceRoot,
    imageProcessorPort: runtime.imageProcessorPort,
    pdfDocumentPort: runtime.pdfDocumentPort,
    maxConcurrency: runtime.config.toolConcurrency?.maxConcurrency,
    model: context.model,
    permissionBroker: createDenyPermissionBroker(),
    permissionService: new PermissionService(defaultPermissionConfig),
    // The Memory agent must inherit Main's completed Read; otherwise the provider context says the file has been read,
    // The Edit execution boundary will reject the same file, which is inconsistent with the baseline cloned tool context.
    readFileState: new Map(context.readFileState),
    registry: runtime.registry,
    runtimeScope: "main",
    sessionId: runtime.sessionId,
    sessionStore: runtime.sessionStore,
    skillPort: runtime.skillPort,
    traceContext: context.traceContext,
  });
}
