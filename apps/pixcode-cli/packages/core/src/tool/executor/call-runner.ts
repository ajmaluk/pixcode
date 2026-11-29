import { toolSearchNameForMode } from "@pixcode/contracts";
import { resolveDeferredToolCall } from "../deferred-call.js";
import {
  type AgentTelemetryErrorCategory,
  CoreErrorType,
  HookEventName,
  createChildTraceContext,
  createCoreError,
  createRootTraceContext,
  getCurrentTraceContext,
  modelMessageContentToText,
  traceContextToLogContext,
  type ToolExecutionSpanWriter,
  type SessionEvent,
} from "@pixcode/contracts";
import {
  OFFICIAL_CUA_FRAME_MODEL_CONTENT_PROTECTION,
  attestOfficialCuaFrameContent,
  containsOfficialCuaImageRefCredentialText,
} from "@pixcode/pixcode-cua/frame-contract";
import {
  normalizeToolExecutionInput,
  prepareInitialToolExecutionInput,
} from "../input-normalization.js";
import { hasOfficialCuaFrameAuthority } from "../../mcp/image-normalization.js";
import type { SkillTelemetryMetadata } from "@pixcode/contracts";
import type { ToolExecutionContext, ToolExecutionResult } from "../types.js";
import type { ToolEntry } from "../types.js";
import type { BackgroundTaskTracker } from "./background-tasks.js";
import {
  annotateUnsettledCall,
  createErrorResult,
  createPermissionErrorResult,
  createToolHandlerFailureError,
  isToolHandlerFailure,
  isToolOutputError,
} from "./errors.js";
import { emitToolCallError, emitToolCallResult, emitToolCallStarted } from "./events.js";
import {
  formatToolHookAdditionalContexts,
  runPostToolUseFailureHooks,
  runPostToolUseHooks,
  runPreToolUseHooks,
} from "./hook-flow.js";
import { resolveToolCallCapabilityFlags } from "./permission-capability.js";
import { resolveToolPermission } from "./permission-flow.js";
import { snapshotPermissionInput } from "./permission-input.js";
import { buildToolInputResolutionContext } from "./permission-input-adjustments.js";
import { createMcpToolDisplay, createToolResultDisplay } from "./result-display.js";
import { serializeOutput } from "./result-serialization.js";
import {
  ToolDeadline,
  createInputPreemptionSlot,
  executeWithTimeout,
  linkAbortSignal,
  observeToolAdmissionClock,
  resolveTimeoutMs,
} from "./timeout.js";
import { createToolModelStatusSink, withDefaultToolModelStatusSink } from "./model-status-sink.js";
import { runToolCallWithTelemetry } from "./telemetry.js";
import {
  withAutomationCreateLimitTurnStop,
  withPlanExitDeniedTurnStop,
  withTerminalToolTurnStop,
  withWorkflowRefineDeniedFollowUp,
} from "./turn-control.js";
import { mergeToolExecutionTelemetry, readToolExecutionTelemetry } from "../handlers/tool-perf.js";
import type { ToolExecuteOptions, ToolExecutorDeps } from "./types.js";
import {
  createUnparsedToolInputError,
  validateHookUpdatedInput,
  validateInitialModelToolInput,
  validateOutput,
} from "./validation.js";
import type { ExecutableToolCall } from "../types.js";
import { resolveEmbeddedSearchBranchCapability } from "../../embedded-search/capability.js";
import { resolveToolEntryModelContract } from "../model-contract.js";
import { isEmptyToolName, lookupToolEntry, resolveLiveToolEntry } from "./live-entry-resolution.js";

const UNDISCOVERED_TOOL_SCHEMA_EXPLANATION =
  "\n\nThis tool's schema was not sent to the API — it was not in the discovered-tool set derived from message history. " +
  "Without the schema in your prompt, typed parameters (arrays, numbers, booleans) get emitted as strings and the client-side parser rejects them. ";

export async function executeToolCall(
  deps: ToolExecutorDeps,
  backgroundTasks: BackgroundTaskTracker,
  toolCall: ExecutableToolCall,
  options?: ToolExecuteOptions,
): Promise<ToolExecutionResult> {
  const admission = resolveDeferredToolCall(toolCall, options?.toolSearch, deps.registry);
  if (admission.error) {
    const result = createErrorResult(admission.call, admission.error);
    await emitToolCallError(
      deps,
      toolCall.id,
      options?.traceContext ??
        deps.traceContext ??
        createRootTraceContext({ sessionId: deps.sessionId, turnId: deps.turnId }),
      deps.turnId,
      result.error,
    );
    return result;
  }
  // The history only saves a copy of the original target parameters; objects that can be modified by execution/Hook are copied independently at the execution entry.
  toolCall = admission.call.modelCallWrapper
    ? { ...admission.call, input: structuredClone(admission.call.input) }
    : admission.call;
  const totalStartedAt = Date.now();
  const entry = isEmptyToolName(toolCall.name) ? undefined : deps.registry.get(toolCall.name);
  const canonicalToolCall =
    entry && toolCall.name !== entry.metadata.name
      ? { ...toolCall, name: entry.metadata.name }
      : toolCall;
  // Privacy and Cardinality Bounds: Unregistered tool names come from model outputs and cannot be assumed to be controlled enumerations.
  // Business errors still retain their real names for model self-repair, and remote traces fall into the fixed unknown bucket.
  const telemetryToolCall = entry ? canonicalToolCall : { ...toolCall, name: "unknown" };
  return runToolCallWithTelemetry(deps, telemetryToolCall, options, (telemetry) =>
    executeToolCallImpl(deps, backgroundTasks, toolCall, totalStartedAt, options, telemetry),
  );
}

async function executeToolCallImpl(
  deps: ToolExecutorDeps,
  backgroundTasks: BackgroundTaskTracker,
  toolCall: ExecutableToolCall,
  totalStartedAt: number,
  options?: ToolExecuteOptions,
  telemetry?: ToolExecutionSpanWriter,
): Promise<ToolExecutionResult> {
  const parentTraceContext =
    options?.traceContext ??
    getCurrentTraceContext() ??
    deps.traceContext ??
    createRootTraceContext({ sessionId: deps.sessionId, turnId: deps.turnId });
  const emptyToolName = isEmptyToolName(toolCall.name);
  const lookup = await lookupToolEntry(deps, toolCall, options, parentTraceContext, telemetry);
  if (lookup.cancelled) return lookup.cancelled;
  const model = options?.model ?? deps.model;
  const modelContractContext = { model };
  let entry = lookup.entry
    ? resolveToolEntryModelContract(lookup.entry, modelContractContext)
    : undefined;
  const pluginId = entry?.metadata.mcpPresentation?.pluginId;
  const canonicalToolCall =
    entry && toolCall.name !== entry.metadata.name
      ? { ...toolCall, name: entry.metadata.name }
      : toolCall;
  const traceContext = createChildTraceContext(parentTraceContext, {
    sessionId: deps.sessionId,
    turnId: deps.turnId,
    attributes: {
      toolCallId: canonicalToolCall.id,
      toolName: canonicalToolCall.name,
    },
  });
  const traceId = traceContext.traceId;
  const turnId = traceContext.turnId ?? deps.turnId;

  if (!entry) {
    const result = createErrorResult(
      toolCall,
      createCoreError(
        CoreErrorType.ToolNotFound,
        emptyToolName
          ? "Model returned an invalid tool call: tool name is empty."
          : `Tool not found: ${toolCall.name}`,
        {
          context: { toolCallId: toolCall.id, toolName: toolCall.name },
          recoverable: false,
        },
      ),
    );
    // Stopping an empty name during the admission phase will cause the model to never receive a pairing result. Reuse
    // registry-miss life cycle, provider content strictly retains the original name returned by the model (including blank names).
    // Reason for fix: There is no tool_use_error package when a non-empty unknown tool name is only sent as `Tool not found: X`.
    // The MCP tool attaches the status of the server it belongs to (pointing to WaitForMcpServers while still connected), and the model decides to wait or give up based on this;
    // For other suffixes (Grep/Glob, unregistered built-in tools, upper and lower case), see docs/model-tool-call-validation.md "Suffixes for unknown tools".
    const reason = deps.describeUnavailableTool?.(toolCall.name, model) ?? "";
    result.modelContent = `<tool_use_error>Error: No such tool available: ${toolCall.name}${reason}</tool_use_error>`;
    // The registry miss occurs before handler/ToolCallStarted; the old code only treats the failure
    // Returned to the provider, no ToolCallError is issued, and the V4 tool row is permanently stuck at inputStreaming.
    await emitToolCallError(
      deps,
      toolCall.id,
      traceContext,
      turnId,
      result.error,
      undefined,
      pluginId,
    );
    deps.logger?.warn("Tool call rejected because the tool is not registered", {
      ...traceContextToLogContext(traceContext),
      event: "tool.call.not_found",
      module: "core.tool.executor",
      status: "failed",
      toolCallId: toolCall.id,
      toolName: toolCall.name,
    });
    telemetry?.finishFailed("lookup", "configuration", result.error);
    return result;
  }

  let lifetime: ReturnType<NonNullable<ToolEntry["retainExecution"]>> | undefined;
  try {
    lifetime = entry.retainExecution?.(canonicalToolCall.id);
  } catch (error) {
    const result = createErrorResult(
      canonicalToolCall,
      createCoreError(
        CoreErrorType.ToolCancelled,
        error instanceof Error ? error.message : "Tool instance is unavailable",
      ),
    );
    await emitToolCallError(
      deps,
      canonicalToolCall.id,
      traceContext,
      turnId,
      result.error,
      undefined,
      pluginId,
    );
    return result;
  }
  if (lifetime)
    options = {
      ...options,
      signal: options?.signal
        ? AbortSignal.any([options.signal, lifetime.signal])
        : lifetime.signal,
    };
  try {
    const mode = deps.getMode();

    if (options?.signal?.aborted) {
      const result = createErrorResult(
        canonicalToolCall,
        createCoreError(CoreErrorType.ToolCancelled, "Tool execution cancelled"),
      );
      telemetry?.finishCancelled("abort_signal");
      return result;
    }

    if (entry.resolveForExecution) {
      const resolution = await resolveLiveToolEntry(
        entry.resolveForExecution,
        canonicalToolCall,
        options?.signal,
      );
      if (resolution.status === "failed") {
        const result = createErrorResult(canonicalToolCall, resolution.error);
        const id = canonicalToolCall.id;
        await emitToolCallError(deps, id, traceContext, turnId, result.error, undefined, pluginId);
        if (resolution.cancelled) {
          telemetry?.finishCancelled("abort_signal");
        } else {
          telemetry?.finishFailed(
            "lookup",
            "configuration",
            "cause" in resolution ? resolution.cause : result.error,
          );
        }
        return result;
      }
      // After switching to live entry, you must re-apply the model contract projection of this round, otherwise resolveModelContract will be bypassed.
      entry = resolveToolEntryModelContract(resolution.entry, modelContractContext);
    }

    const preparedInitialInput = prepareInitialToolExecutionInput({
      entry,
      input: canonicalToolCall.input,
      logger: deps.logger,
    });
    let executionInput = preparedInitialInput.input;
    const search = options?.toolSearch;
    const inputSchema = entry.inputSchema;
    // When the input parameter is not legal JSON, this error will be returned first, and {} will not be pressed for schema verification (we only get here after the tool exists, and unknown tools will still report unknown first).
    const initialInputValidation =
      createUnparsedToolInputError(canonicalToolCall.name, canonicalToolCall.input) ??
      validateInitialModelToolInput(
        executionInput,
        entry,
        preparedInitialInput.runtimeValidationIssues,
        // Delayed schema is not loaded. Only error correction prompts are provided, and tool execution rejection conditions are not added; it is only generated when verification fails.
        // The original prompt omits the cause of type degradation; a complete explanation is provided together with the schema to avoid blind retries.
        // Reason for repair: This prompt originally followed `</tool_use_error>` and fell outside the package; it belongs to this verification error.
        // Now placed inside the wrapper as part of the error body.
        () =>
          search?.enabled &&
          !search.discovered.has(canonicalToolCall.name) &&
          search.catalog.some((tool) => tool.name === canonicalToolCall.name && tool.deferred)
            ? UNDISCOVERED_TOOL_SCHEMA_EXPLANATION +
              `Load the tool first: call ${toolSearchNameForMode(search.mode)} with query "select:${canonicalToolCall.name}", then retry this call. ` +
              `For reference, this tool's input schema is: ${JSON.stringify(inputSchema)}` +
              (search.mode === "local"
                ? `\nCall DeferredToolCall with {name: "${canonicalToolCall.name}", input: {...}}.`
                : "")
            : "",
      );
    if (initialInputValidation) {
      const result = createErrorResult(canonicalToolCall, initialInputValidation);
      // Schema failure and registry miss belong to the same handler/ToolCallStarted. Early exit before; old code
      // Only failures are injected back into the model without issuing ToolCallError. Therefore, the V4 tool row stops at
      // inputStreaming (CreateWorkflow card continues to display "Writing Workflow"), and the model is stacked again after retrying.
      await emitToolCallError(
        deps,
        canonicalToolCall.id,
        traceContext,
        turnId,
        result.error,
        undefined,
        pluginId,
      );
      telemetry?.finishFailed("validation", "parse", result.error);
      return result;
    }

    const toolInputValidation = entry.validateInput?.(executionInput, {
      runtimeTaskRegistry: deps.runtimeTaskRegistry,
      executionPort: deps.executionPort,
      bashShellSelection: deps.getBashShellSelection?.() ?? deps.bashShellSelection,
    });
    if (toolInputValidation && isToolHandlerFailure(toolInputValidation)) {
      // tool-specific Semantic verification could originally only be placed in handler, causing the invalid call to still be executed first
      // PreToolUse, permissions and failure hook; semantic verification must end before the hook.
      const result = createErrorResult(
        canonicalToolCall,
        createToolHandlerFailureError(canonicalToolCall, toolInputValidation),
      );
      await emitToolCallError(
        deps,
        canonicalToolCall.id,
        traceContext,
        turnId,
        result.error,
        undefined,
        pluginId,
      );
      // The tool-specific verification returns a normal failure result and does not use the try/catch failure closure executed by the handler.
      // Issue a ToolCallError first to update the tool line, and then explicitly mark the telemetry failure to avoid being logged as abandoned.
      telemetry?.finishFailed("validation", "parse", result.error);
      return result;
    }

    // Normalization: Replace the input parameters emitted by the model with "execution facts that will occur". The position is deliberately **before hook** - after
    // hook, permission rules, confirmation window load, prepareApproval and handler all read the same input, so
    // "The strategy can see the real script", "Cross-version visibility", "Confirmation and execution of the same bytes" are all done at once.
    if (entry.resolveInput) {
      const resolution = await entry.resolveInput(
        executionInput,
        buildToolInputResolutionContext(deps),
      );
      if (isToolHandlerFailure(resolution)) {
        // The same life cycle exit as validateInput: If it cannot be parsed, it is something that the model should take back immediately for repair.
        // You shouldn't pop up a confirmation window that's doomed to fail.
        const result = createErrorResult(
          canonicalToolCall,
          createToolHandlerFailureError(canonicalToolCall, resolution),
        );
        await emitToolCallError(
          deps,
          canonicalToolCall.id,
          traceContext,
          turnId,
          result.error,
          undefined,
          pluginId,
        );
        telemetry?.finishFailed("validation", "parse", result.error);
        return result;
      }
      executionInput = resolution.input;
    }

    const preToolHookResult = await runPreToolUseHooks(
      deps,
      canonicalToolCall,
      executionInput,
      entry,
      mode,
      traceContext,
      options?.signal,
    );
    // Format on demand at each exit: the successful path must be filtered by credentials first and then formatted (see below); if the context is too long, it will be written to the disk. If calculated in advance, the file will be written one more time.
    const formatPreToolHookContexts = () =>
      formatToolHookAdditionalContexts(
        deps,
        HookEventName.PreToolUse,
        canonicalToolCall,
        preToolHookResult.additionalContexts,
        traceContext,
      );
    // Success path to the filtered, formatted Pre context; catch reuses it when an error is thrown later.
    let formattedSafePreContexts: string[] | undefined;
    if (preToolHookResult.permissionBehavior === "deny" || preToolHookResult.preventContinuation) {
      const result = withHookAdditionalContexts(
        withPlanExitDeniedTurnStop(
          createPermissionErrorResult(
            canonicalToolCall,
            preToolHookResult.hookPermissionDecisionReason ??
              preToolHookResult.stopReason ??
              `Hook PreToolUse:${canonicalToolCall.name} denied this tool`,
            {
              decision: "deny",
              mode,
              reason:
                preToolHookResult.hookPermissionDecisionReason ?? preToolHookResult.stopReason,
              source: "hook.PreToolUse",
            },
          ),
          {
            mode,
            planEnabled: deps.sessionModePort?.isPlanEnabled?.(),
            toolName: canonicalToolCall.name,
          },
        ),
        await formatPreToolHookContexts(),
      );
      telemetry?.setPermissionDecision("denied");
      telemetry?.finishDenied("policy_denied");
      return result;
    }
    if (preToolHookResult.updatedInput !== undefined) {
      executionInput = normalizeToolExecutionInput({
        entry,
        input: preToolHookResult.updatedInput,
        logger: deps.logger,
        source: "hook",
      });
      const hookInputValidation = validateHookUpdatedInput(executionInput, entry);
      if (hookInputValidation) {
        // If the modified input verification of Hook fails, it will be returned directly in front of the handler, and the old branch will not be carried.
        // PreToolUse context, causing the model to only see the schema error and not the Hook
        // Generated diagnostic context; inconsistent with early failure contract of deny, permission-deny.
        const result = withHookAdditionalContexts(
          createErrorResult(canonicalToolCall, hookInputValidation),
          await formatPreToolHookContexts(),
        );
        telemetry?.finishFailed("validation", "parse", result.error);
        return result;
      }
    }

    // The shell is already pinned by the session owner; match and execution reuse the same selection, and snapshots are not re-created for non-existent hotswitches.
    const bashShellSelection = deps.getBashShellSelection?.() ?? deps.bashShellSelection;
    const guardedWorkingDirectory = mode === "guarded" ? deps.getWorkingDirectory() : undefined;
    if (mode === "guarded") executionInput = snapshotPermissionInput(executionInput);
    const permissionResult = await resolveToolPermission(
      deps,
      canonicalToolCall,
      entry,
      executionInput,
      preToolHookResult,
      mode,
      traceContext,
      options?.signal,
      telemetry,
      {
        mode,
        bashShellSelection,
        ...(guardedWorkingDirectory === undefined
          ? {}
          : { workingDirectory: guardedWorkingDirectory }),
      },
    );
    if (!permissionResult.allowed) {
      const result = withHookAdditionalContexts(
        withWorkflowRefineDeniedFollowUp(
          withPlanExitDeniedTurnStop(permissionResult.result, {
            mode,
            planEnabled: deps.sessionModePort?.isPlanEnabled?.(),
            toolName: canonicalToolCall.name,
          }),
          { toolName: canonicalToolCall.name },
        ),
        await formatPreToolHookContexts(),
      );
      if (result.error?.type === CoreErrorType.PermissionDenied) {
        telemetry?.finishDenied("user_denied");
      } else {
        telemetry?.finishFailed(
          "permission",
          errorCategoryForToolError(result.error?.type),
          result.error,
        );
      }
      return result;
    }
    executionInput = permissionResult.executionInput;
    const permissionWaitMs = permissionResult.permissionWaitMs;
    const inputAdjustments = permissionResult.inputAdjustments;

    const startTime = Date.now();
    // Press **Execute input parameters** to parse the side effect flag once (Bash's read-only command judgment is settled here), and issue it with ToolCallStarted:
    // The event precedes the handler, so the subscriber (the dynamic-workflow driver's import cache is closed) knows before the first byte is written to disk.
    await emitToolCallStarted(
      deps,
      canonicalToolCall,
      traceContext,
      turnId,
      startTime,
      createMcpToolDisplay(entry.metadata.mcpPresentation),
      resolveToolCallCapabilityFlags(deps, entry, executionInput),
    );

    deps.logger?.info("Tool call started", {
      ...traceContextToLogContext(traceContext),
      event: "tool.call.started",
      module: "core.tool.executor",
      status: "started",
      toolCallId: canonicalToolCall.id,
      toolName: canonicalToolCall.name,
    });

    const timeoutMs = resolveTimeoutMs(entry, executionInput, deps.defaultTimeoutMs, {
      model,
    });
    const executionAbortController = new AbortController();
    const unlinkParentAbort = linkAbortSignal(options?.signal, executionAbortController);
    // Pauseable deadline: The model request inside this call is suspended when queuing in front of the admission gate. Both ends of the queue
    // The ModelNetworkStatus session event of this toolCallId arrives, so just block it at the event exit, and the handler has no idea.
    const deadline = new ToolDeadline(timeoutMs);
    const emitEvent =
      deps.emitEvent === undefined
        ? undefined
        : async (event: SessionEvent): Promise<void> => {
            observeToolAdmissionClock(event, canonicalToolCall.id, deadline);
            await deps.emitEvent(event);
          };
    let readFileStateMetadata: ToolExecutionResult["readFileStateMetadata"];
    let subagent: ToolExecutionResult["subagent"];
    let skillTelemetryMetadata: SkillTelemetryMetadata | undefined;
    let failureStage: "handler" | "serialize" | "post_hook" = "handler";

    try {
      const model = options?.model ?? deps.model;
      const embeddedSearchDecision = resolveEmbeddedSearchBranchCapability({
        bashAvailable: deps.registry.has("Bash"),
      });
      // The tool only gets the register; the takeover point with decide is left in the executor and handed over to executeWithTimeout.
      const inputPreemption = createInputPreemptionSlot();
      const context: ToolExecutionContext = {
        toolCallId: canonicalToolCall.id,
        toolSearch: options?.toolSearch,
        telemetry,
        logger: deps.logger,
        automationTurn: options?.automationTurn,
        automationId: options?.automationId,
        offPeakTurn: options?.offPeakTurn,
        traceContext,
        traceId,
        spanId: traceContext.spanId,
        parentSpanId: traceContext.parentSpanId,
        abortSignal: executionAbortController.signal,
        inputPreemption,
        backgroundTaskControlPort: deps.backgroundTaskControlPort,
        emitEvent,
        executionPort: deps.executionPort,
        browserControlPort: deps.browserControlPort,
        browserDocumentationRoot: deps.browserDocumentationRoot,
        fileSystemPort: deps.fileSystemPort,
        httpClientPort: deps.httpClientPort,
        imageProcessorPort: deps.imageProcessorPort,
        pdfDocumentPort: deps.pdfDocumentPort,
        // Model requests within the tool send status events to the session by default: deadline pauses and driver phases all rely on this stream.
        model: withDefaultToolModelStatusSink(
          model,
          createToolModelStatusSink({ emitEvent, sessionId: deps.sessionId, turnId, traceId }),
        ),
        subagentModelOverride: options?.subagentModelOverride,
        embeddedSearch: {
          ...(deps.embeddedSearchBackend ? { backend: deps.embeddedSearchBackend } : {}),
          enabled: embeddedSearchDecision?.useEmbeddedSearchBranch ?? false,
          ...(deps.nativeSearchEnhancementsEnabled === false ? { findAndGrepEnabled: false } : {}),
        },
        skillPort: deps.skillPort,
        subagentPort: deps.subagentPort,
        coordinatorResponsePort: deps.coordinatorResponsePort,
        workflowSubmitPort: deps.workflowSubmitPort,
        workflowEscalatePort: deps.workflowEscalatePort,
        webSearchBudget: deps.webSearchBudget,
        artifactStore: deps.artifactStore,
        sessionControl: deps.sessionControl,
        automationPort: deps.automationPort,
        offPeakPort: deps.offPeakPort,
        pluginDiscoveryPort: options?.pluginDiscoveryUi ? deps.pluginDiscoveryPort : undefined,
        topicResourcePort: deps.topicResourcePort,
        sessionStore: deps.sessionStore,
        sessionModePort: deps.sessionModePort,
        workflowPort: deps.workflowPort,
        dynamicWorkflowRunPort: deps.dynamicWorkflowRunPort,
        dynamicWorkflowSnippetPort: deps.dynamicWorkflowSnippetPort,
        modelCatalogPort: deps.modelCatalogPort,
        mcpServerWaitPort: deps.mcpServerWaitPort,
        runtimeTaskRegistry: deps.runtimeTaskRegistry,
        readFileState: deps.readFileState,
        recordReadFileStateMetadata: (metadata) => {
          // Reason for repair: parts are placed in the order of declaration before the tool starts and updated in place when completed; the order of the results returned by the tool is not equal to
          // Writing sequence (after the handler is written, there are asynchronous steps such as serialization, hook, and result events). Cold recovery replays in either order
          // Snapshot, parallel tool selects wrong view. The tool calls here synchronously after writing the live state. The number taken at this moment is the writing order of live.
          readFileStateMetadata = {
            ...metadata,
            snapshotIndex: deps.nextReadFileStateSnapshotIndex(),
          };
        },
        recordSkillTelemetryMetadata: (metadata) => {
          skillTelemetryMetadata = metadata;
        },
        getDynamicWorkflowToolSurfaceDeferral: deps.getDynamicWorkflowToolSurfaceDeferral,
        recordSubagent: (facts) => {
          subagent = facts;
        },
        bashShellSelection,
        setWorkingDirectory: deps.setWorkingDirectory,
        workingDirectory: guardedWorkingDirectory ?? deps.getWorkingDirectory(),
        workspaceRoot: deps.getWorkspaceRoot(),
        workspaceIdentity: deps.workspaceIdentity,
        workspaceKey: deps.workspaceKey,
        remoteSessionId: deps.remoteSessionId,
        clientMode: deps.clientMode,
        deliveryKind: deps.deliveryKind,
        memoryRoot: deps.getMemoryRoot?.(),
        runtimeScope: deps.runtimeScope,
        syncSubagent: deps.syncSubagent,
        providerVisibleToolNames: deps.registry
          .list()
          .filter((name) => deps.registry.getMetadata(name)?.providerVisible !== false),
        sessionId: deps.sessionId,
        turnId,
        ...(inputAdjustments === undefined ? {} : { inputAdjustments }),
      };

      const output = await executeWithTimeout(
        entry.handler,
        executionInput,
        context,
        deadline,
        executionAbortController,
        entry,
        inputPreemption,
      );
      const durationMs = Date.now() - startTime;
      if (isToolHandlerFailure(output)) {
        // The handler uses the return value to express expected business failure; here it only switches to the existing exception control flow,
        // Continue to reuse the original failure hook, events and logs without introducing a second set of execution life cycles.
        throw createToolHandlerFailureError(canonicalToolCall, output);
      }
      validateOutput(output, entry);
      // node_repl hosts both Browser Use and CUA, and cannot mark the entire server as official during registration.
      // When the CUA SDK result contains producer integrity metadata, atomic frame protection is temporarily turned on for this serialization;
      // Otherwise the generic resultBudget will truncate/rearrange the image_ref, or the non-authority path will strip the reference.
      const modelOutputEntry = resolveModelOutputEntry(entry, output);
      failureStage = "serialize";
      let serialization = await serializeOutput(
        deps,
        output,
        modelOutputEntry,
        traceContext,
        canonicalToolCall.id,
        executionAbortController.signal,
      );
      failureStage = "post_hook";
      // Reason for repair: Hook originally clicked "Whether to throw an error" to select the event; Bash exited with non-zero, MCP isError did not throw an error, and the model received
      // is_error: true, Hook runs PostToolUse. Now uses the same judgment as is_error (hooks.md "Definition of Failure"):
      // The error result only runs PostToolUseFailure, and error is the tool_result text seen by the model.
      // Hook uses the signal passed in by turn: it is aborted after it is sent immediately, and the hook is immediately recorded as cancelled.
      // (HookRunFailed, outcome canceled), the tool result remains unchanged; it is sent immediately and does not wait for the hook to finish running.
      const outputIsError = isToolOutputError(canonicalToolCall.name, output);
      const postToolHookEventName = outputIsError
        ? HookEventName.PostToolUseFailure
        : HookEventName.PostToolUse;
      const postToolHookResult = outputIsError
        ? await runPostToolUseFailureHooks(
            deps,
            canonicalToolCall,
            executionInput,
            createCoreError(
              CoreErrorType.ToolExecutionFailed,
              modelMessageContentToText(serialization.modelContent ?? serialization.content),
            ),
            traceContext,
            options?.signal,
          )
        : await runPostToolUseHooks(
            deps,
            canonicalToolCall,
            executionInput,
            output,
            serialization.artifactPath,
            traceContext,
            options?.signal,
          );
      // Reason for repair: Hook text was originally spelled into tool result, occupying its budget; now tool result only contains the original text of the tool.
      // The Hook text is written by the settlement as an attachment after this batch of results.
      // The image_ref credentials of official CUA frames cannot enter the model context via Hook text: remove this context and account for it as truncation.
      const isCredentialSafe = (context: string) =>
        modelOutputEntry.modelContentProtection !== OFFICIAL_CUA_FRAME_MODEL_CONTENT_PROTECTION ||
        !containsOfficialCuaImageRefCredentialText(context);
      const safePreContexts = preToolHookResult.additionalContexts.filter(isCredentialSafe);
      const safePostContexts = postToolHookResult.additionalContexts.filter(isCredentialSafe);
      if (
        safePreContexts.length < preToolHookResult.additionalContexts.length ||
        safePostContexts.length < postToolHookResult.additionalContexts.length
      ) {
        serialization = { ...serialization, truncated: true };
      }
      formattedSafePreContexts = await formatToolHookAdditionalContexts(
        deps,
        HookEventName.PreToolUse,
        canonicalToolCall,
        safePreContexts,
        traceContext,
      );
      const hookAdditionalContexts = [
        ...formattedSafePreContexts,
        ...(await formatToolHookAdditionalContexts(
          deps,
          postToolHookEventName,
          canonicalToolCall,
          safePostContexts,
          traceContext,
        )),
      ];
      const display = createToolResultDisplay(canonicalToolCall.name, output, {
        mcp: entry.metadata.mcpPresentation,
        officialCua: entry.modelContentProtection === OFFICIAL_CUA_FRAME_MODEL_CONTENT_PROTECTION,
      });
      const perf = mergeToolExecutionTelemetry(readToolExecutionTelemetry(output), {
        permissionWaitMs,
        // totalMs is the user-perceived tool life cycle: registry lookup, verification, Hook, permission waiting,
        // handlers, serialization and PostToolUse. durationMs continues to only represent the main execution section of the handler.
        totalMs: Date.now() - totalStartedAt,
      });

      const finalModelContent = serialization.modelContent ?? serialization.content;
      const modelContentProtection = modelOutputEntry.modelContentProtection
        ? attestOfficialCuaFrameContent(finalModelContent, modelOutputEntry.modelContentProtection)
        : undefined;
      if (
        modelOutputEntry.modelContentProtection &&
        Array.isArray(finalModelContent) &&
        finalModelContent.some((block) => block.type === "image") &&
        !modelContentProtection
      ) {
        throw createCoreError(
          CoreErrorType.ToolExecutionFailed,
          "Official CUA frame failed final model-content attestation",
          { recoverable: true },
        );
      }

      const result: ToolExecutionResult = withTerminalToolTurnStop(
        {
          toolCallId: canonicalToolCall.id,
          toolName: canonicalToolCall.name,
          success: true,
          output,
          display,
          modelContent: finalModelContent,
          ...(hookAdditionalContexts.length > 0 ? { hookAdditionalContexts } : {}),
          ...(readFileStateMetadata ? { readFileStateMetadata } : {}),
          ...(subagent ? { subagent } : {}),
          performance: perf,
          serialization,
          durationMs,
          startedAt: new Date(startTime),
          completedAt: new Date(),
        },
        { entry },
      );

      await emitToolCallResult(
        deps,
        canonicalToolCall,
        traceContext,
        turnId,
        serialization,
        durationMs,
        display,
        perf,
        skillTelemetryMetadata,
        pluginId,
      );

      await backgroundTasks.trackBackgroundTask(canonicalToolCall, output, traceContext, turnId);

      deps.logger?.info("Tool call completed", {
        ...traceContextToLogContext(traceContext),
        durationMs,
        event: "tool.call.completed",
        module: "core.tool.executor",
        status: "completed",
        toolCallId: canonicalToolCall.id,
        toolName: canonicalToolCall.name,
      });

      telemetry?.setOutputBytes(serialization.returnedBytes);
      telemetry?.setOutputTruncated(serialization.truncated);
      telemetry?.finishCompleted();
      return result;
    } catch (error) {
      const durationMs = Date.now() - startTime;
      const failureHookResult = await runPostToolUseFailureHooks(
        deps,
        canonicalToolCall,
        executionInput,
        error,
        traceContext,
        options?.signal,
      );
      // Reason for repair: Hook text originally used UI summary as the base to spell out the failure result, which is what the model sees when there is Hook or without Hook.
      // The errors are different. Now tool result only contains the original text of createErrorResult, and the Hook text is attached as an attachment.
      // Specification 0.15: Timeout and in-execution cancellation will interrupt the handler after "the request may have been accepted", and the receipt will not be sent back;
      // Let the tool append the reconciliation identity to the same error, otherwise the model can only make a new request and execute it repeatedly.
      const failure = annotateUnsettledCall(
        error instanceof Error ? error : new Error(String(error)),
        entry ?? {},
        executionInput,
        canonicalToolCall.id,
      );
      // Reason for repair: When the synchronization of the sub-agent fails, the parent model only receives the original text of the provider and cannot get the agentId for continuation.
      // The text of the tool supplement only follows the original text visible in the model; the UI summary, error events and logs remain unchanged.
      const errorResult = createErrorResult(canonicalToolCall, failure, durationMs, {
        modelNote: entry?.formatErrorModelContent?.(error),
      });
      let result = withHookAdditionalContexts(errorResult, [
        // Reason for repair: When an error is thrown after successful path formatting (for example, official CUA frame verification fails, writing result event fails),
        // Reformatting will use the unfiltered context and send the filtered credentials as an attachment. Extra long contexts will be downloaded again.
        ...(formattedSafePreContexts ?? (await formatPreToolHookContexts())),
        ...(await formatToolHookAdditionalContexts(
          deps,
          HookEventName.PostToolUseFailure,
          canonicalToolCall,
          failureHookResult.additionalContexts,
          traceContext,
        )),
      ]);
      result = withAutomationCreateLimitTurnStop(result, {
        error,
        toolName: canonicalToolCall.name,
      });
      // Reason for fix: When synchronizing the child agent failed after the child session was ready, there was no structured identity in the parent transcript.
      // Cold loading can only find the agentId line from the visible text of the model; the failure result also carries the identity, and the settlement is written into the tool part.
      if (subagent) result = { ...result, subagent };

      // After the skill has been parsed successfully, serialize/post_hook may still fail; error events must also be retained
      // resolved metadata, otherwise the failed Skill agent_step cannot be attributed to a specific skill.
      await emitToolCallError(
        deps,
        canonicalToolCall.id,
        traceContext,
        turnId,
        result.error,
        skillTelemetryMetadata,
        pluginId,
      );

      deps.logger?.error(
        "Tool call failed",
        error instanceof Error ? error : new Error(String(error)),
        {
          ...traceContextToLogContext(traceContext),
          durationMs,
          event: "tool.call.failed",
          module: "core.tool.executor",
          status: "failed",
          toolCallId: canonicalToolCall.id,
          toolName: canonicalToolCall.name,
        },
      );

      if (options?.signal?.aborted || result.error?.type === CoreErrorType.ToolCancelled) {
        telemetry?.finishCancelled("abort_signal");
      } else {
        telemetry?.finishFailed(
          failureStage,
          errorCategoryForToolError(result.error?.type),
          // The original exception is only handed over to Telemetry for controlled desensitization; result.error is an error repackaged for business protocols.
          // The source message/type/code used in Trace to locate the root cause cannot be overridden.
          error,
        );
      }
      return result;
    } finally {
      unlinkParentAbort();
    }
  } finally {
    lifetime?.release();
  }
}

function resolveModelOutputEntry(entry: ToolEntry, output: unknown): ToolEntry {
  const isSharedNodeRepl =
    entry.metadata.name === "mcp__node_repl__js" ||
    entry.metadata.mcpPresentation?.serverName === "node_repl";
  if (
    entry.modelContentProtection === OFFICIAL_CUA_FRAME_MODEL_CONTENT_PROTECTION ||
    !isSharedNodeRepl ||
    !hasOfficialCuaFrameAuthority(output)
  ) {
    return entry;
  }
  return {
    ...entry,
    modelContentProtection: OFFICIAL_CUA_FRAME_MODEL_CONTENT_PROTECTION,
    resultBudget: {
      ...entry.resultBudget,
      maxInlineBytes: Math.max(entry.resultBudget.maxInlineBytes, 256 * 1024),
      maxModelBytes: Math.max(entry.resultBudget.maxModelBytes, 256 * 1024),
      strategy: "truncate",
      preview: { direction: "head" },
    },
  };
}

function errorCategoryForToolError(type: string | undefined): AgentTelemetryErrorCategory {
  switch (type) {
    case CoreErrorType.ConfigurationError:
    case CoreErrorType.ToolNotFound:
      return "configuration";
    case CoreErrorType.PermissionDenied:
    case CoreErrorType.PermissionEscalation:
    case CoreErrorType.PermissionTimeout:
      return "permission";
    case CoreErrorType.InvalidInput:
      return "parse";
    case CoreErrorType.ToolCancelled:
      return "cancelled";
    case CoreErrorType.ToolTimeout:
      return "timeout";
    default:
      return "internal";
  }
}

/**
 * Success, failure, and early return failure (PreToolUse rejection, verification failure after Hook rewriting, permission denial) all bring Hook context.
 * PreToolUse deny and permission denial will return early before the handler. The old logic only has context in the success/exception path of the handler.
 * As a result, Hook clearly returns additionalContext, but the model cannot see it.
 */
function withHookAdditionalContexts(
  result: ToolExecutionResult,
  hookAdditionalContexts: readonly string[],
): ToolExecutionResult {
  if (hookAdditionalContexts.length === 0) return result;
  return { ...result, hookAdditionalContexts: [...hookAdditionalContexts] };
}
