import { sortByCompleteIndex, type ToolSearchExecutionContext } from "@pixcode/contracts";
import { createPartId, TurnMachineImpl } from "../deps.js";
import {
  resolveGenUiOutputDirectory,
  resolveVisualizationArtifactPath,
} from "../helpers/gen-ui-output.js";
import type {
  MessageId,
  ToolCallId,
  TraceContext,
  ToolCall,
  ToolExecutionResult,
} from "../deps.js";
import {
  emitStreamingToolLedgerUpdate,
  throwIfTurnAborted,
  toRecordInput,
} from "../helpers/index.js";
import type { RuntimeModelTextResult, StreamedToolExecutionResult } from "../types.js";
import type { AgentRuntimeInternal } from "../internal.js";
import { emitSyntheticStreamedToolError } from "./streaming-tool-synthetic-result.js";
import {
  persistPendingToolPart,
  projectToolNameForNonEmptyBoundary,
} from "./tool-part-persistence.js";
import { persistToolModelStepFinish } from "./turn-step-finish.js";
import { mcpToolPartMetadata } from "./tool-part-metadata.js";
import { drainInlineGuideForNextRequest } from "./turn-guide-drain.js";
import { handleToolCallAnomalyWarnings } from "./turn-tool-warnings.js";
import type { RegularTurnLoopState } from "./turn-loop-state.js";
import {
  isAutomationMutationRestrictedTurn,
  isOffPeakCreateRestrictedTurn,
  recordCompletedToolBatch,
} from "./turn-loop-state.js";
import type { ToolCallInput } from "../../agent/message-history.js";
import { settleToolResults, type ToolResultPart } from "./tool-result-settlement.js";
import { withUserStoppedToolResultContent } from "./interrupt-marker.js";

export async function executeToolCallsForModelStep(
  this: AgentRuntimeInternal,
  state: RegularTurnLoopState,
  options: {
    toolSearch?: ToolSearchExecutionContext;
    assistantCreatedAt: number;
    assistantMessageId: MessageId;
    modelTraceContext: TraceContext;
    result: RuntimeModelTextResult;
    streamedToolResults?: StreamedToolExecutionResult[];
    toolCalls: ToolCallInput[];
  },
): Promise<"continue" | "break"> {
  const model = state.model;
  if (!model) {
    throw new Error("Model-backed tool execution requires the loop Model");
  }
  // Local tools are stably sorted by blockIndex before scheduling, executing and submitting results (docs/design/v2/model/assistant-block-order.md
  // "Tool Execution and Result Sequence"). Normal end, flow interruption recovery, and execution model rollback all pass here, and are only sorted here.
  // Reason for repair: blockIndex is allocated in tool_input_start, but toolCalls are arranged according to tool_call; openai-compatible
  // The following two may be different. Live results are in arrival order, cold recovery is in blockIndex, and request bytes are different.
  // Maintain the original order when there is a call missing a valid blockIndex (old data, unnumbered non-streaming results).
  const orderedToolCalls =
    sortByCompleteIndex(options.toolCalls, (toolCall) => toolCall.blockIndex) ?? options.toolCalls;
  const coreToolCalls: ToolCall[] = orderedToolCalls.map((tc) => ({
    id: tc.id as ToolCallId,
    // Model step admission has completed type/ID verification; the original blank name that can be restored is retained here.
    // Let the executor force a registry miss instead of treating the storage placeholder value as a real tool.
    name: tc.name,
    input: tc.input,
    ...(tc.modelCallWrapper ? { modelCallWrapper: tc.modelCallWrapper } : {}),
    ...(tc.blockIndex !== undefined ? { blockIndex: tc.blockIndex } : {}),
  }));
  const streamedResultsById = new Map(
    (options.streamedToolResults ?? []).map((entry) => [entry.toolCallId, entry]),
  );
  const toolCallById = new Map(coreToolCalls.map((toolCall) => [toolCall.id, toolCall]));
  const toolParts = new Map<string, ToolResultPart>();
  for (const toolCall of coreToolCalls) {
    const streamed = streamedResultsById.get(toolCall.id as ToolCallId);
    if (streamed) {
      toolParts.set(toolCall.id, {
        partID: streamed.partID,
        input: streamed.input,
        startedAt: streamed.result.startedAt.getTime(),
      });
      if (streamed.ledgerRecorded === false) {
        await persistPendingToolPart(this, {
          assistantMessageId: options.assistantMessageId,
          input: streamed.input,
          partID: streamed.partID,
          toolCall,
          traceContext: options.modelTraceContext,
          model,
          metadata: mcpToolPartMetadata(this.registry.getMetadata(toolCall.name)?.mcpPresentation),
        });
        await emitStreamingToolLedgerUpdate(this, state.events, options.modelTraceContext, {
          assistantMessageId: options.assistantMessageId,
          toolCall,
          status: "tool_call_closed",
          executionTiming: "during_stream",
          input: streamed.input,
        });
        await emitSyntheticStreamedToolError(
          this,
          state.events,
          options.modelTraceContext,
          streamed.result,
        );
      }
      continue;
    }
    const partID = createPartId();
    const normalizedInput = toRecordInput(toolCall.input);
    toolParts.set(toolCall.id, {
      partID,
      input: normalizedInput,
      startedAt: Date.now(),
    });
    await persistPendingToolPart(this, {
      assistantMessageId: options.assistantMessageId,
      input: normalizedInput,
      partID,
      toolCall,
      traceContext: options.modelTraceContext,
      model,
      metadata: mcpToolPartMetadata(this.registry.getMetadata(toolCall.name)?.mcpPresentation),
    });
    await emitStreamingToolLedgerUpdate(this, state.events, options.modelTraceContext, {
      assistantMessageId: options.assistantMessageId,
      toolCall,
      status: "tool_call_closed",
      input: normalizedInput,
    });
  }

  // After assistant tool_use has entered history, Stop cannot be in tool result
  // Throws directly before creation. Continue to hand over the aborted signal to the executor, and the existing cancellation path is
  // Each tool call generates a ToolCancelled result, and then the turn loop senses the abort.
  const schedule = await this.scheduleTools(coreToolCalls);
  state.turnMachine = new TurnMachineImpl(
    state.turnMachine.scheduleTools(coreToolCalls, this.toScheduleState(schedule)),
  );
  const pendingToolCalls = coreToolCalls.filter(
    (toolCall) => !streamedResultsById.has(toolCall.id as ToolCallId),
  );
  let pendingExecutionResults: ToolExecutionResult[] = [];
  state.turnMachine = new TurnMachineImpl(state.turnMachine.startToolExecution());
  if (pendingToolCalls.length > 0) {
    const pendingSchedule =
      pendingToolCalls.length === coreToolCalls.length
        ? schedule
        : await this.scheduleTools(pendingToolCalls);
    const scheduledEvents = await this.emitToolScheduledEvents(
      pendingToolCalls,
      pendingSchedule,
      options.assistantMessageId,
      options.modelTraceContext,
    );
    state.events.push(...scheduledEvents);
    for (const toolCall of pendingToolCalls) {
      await emitStreamingToolLedgerUpdate(this, state.events, options.modelTraceContext, {
        assistantMessageId: options.assistantMessageId,
        toolCall,
        status: "tool_queued",
        input: toolParts.get(toolCall.id)?.input,
      });
    }

    this.logger?.debug("Executing tools", {
      streamedToolCallCount: streamedResultsById.size,
      toolCallCount: pendingToolCalls.length,
      tools: pendingToolCalls.map((tc) => tc.name),
    });
    const execution = await this.executeTools(pendingToolCalls, pendingSchedule, {
      pluginDiscoveryUi: state.pluginDiscoveryUi,
      automationTurn: isAutomationMutationRestrictedTurn(state),
      automationId: state.automationId,
      offPeakTurn: isOffPeakCreateRestrictedTurn(state),
      signal: state.turnAbortSignal,
      traceContext: options.modelTraceContext,
      subagentModelOverride: state.subagentModelOverride,
      model: state.model,
      toolSearch: options.toolSearch,
      responseId: options.assistantMessageId,
      onBatchStart: async (toolCallIds) => {
        // Canceled batches are still returned canceled results by the executor, but they cannot be never entered.
        // The handler's tool parts are incorrectly marked as running.
        if (state.turnAbortSignal?.aborted) return;
        for (const toolCallId of toolCallIds) {
          const toolCall = toolCallById.get(toolCallId as ToolCallId);
          if (!toolCall) continue;
          const persisted = toolParts.get(toolCall.id);
          if (!persisted) continue;
          persisted.startedAt = Date.now();
          const projectedToolName = projectToolNameForNonEmptyBoundary(toolCall.name);
          await this.persistPart(
            {
              id: persisted.partID,
              sessionID: this.sessionId,
              messageID: options.assistantMessageId,
              type: "tool",
              callID: toolCall.id,
              ...(toolCall.blockIndex !== undefined ? { blockIndex: toolCall.blockIndex } : {}),
              tool: projectedToolName.toolName,
              metadata: {
                ...projectedToolName.metadata,
                ...(toolCall.modelCallWrapper
                  ? { modelCallWrapper: toolCall.modelCallWrapper }
                  : {}),
              },
              state: {
                status: "running",
                input: persisted.input,
                title: projectedToolName.toolName,
                metadata:
                  mcpToolPartMetadata(this.registry.getMetadata(toolCall.name)?.mcpPresentation) ??
                  {},
                time: {
                  start: persisted.startedAt,
                },
              },
            },
            options.modelTraceContext,
          );
          await emitStreamingToolLedgerUpdate(this, state.events, options.modelTraceContext, {
            assistantMessageId: options.assistantMessageId,
            toolCall,
            status: "tool_started",
            input: persisted.input,
            startedAt: new Date(persisted.startedAt),
          });
        }
      },
    });
    pendingExecutionResults = execution.results;
    state.events.push(...execution.events);
  }
  const resultById = new Map<string, ToolExecutionResult>();
  for (const streamed of streamedResultsById.values()) {
    resultById.set(streamed.result.toolCallId, streamed.result);
  }
  for (const pending of pendingExecutionResults) {
    resultById.set(pending.toolCallId, pending);
  }
  const results = withUserStoppedToolResultContent(
    this,
    state,
    coreToolCalls
      .map((toolCall) => resultById.get(toolCall.id))
      .filter((result): result is ToolExecutionResult => result !== undefined),
  );
  if (state.requiresVisualReference) {
    // The Visualize skill asks the model to write an HTML fragment and then emit ::visualize.
    // Smaller models sometimes finish with prose only; remember the actual artifact so the
    // turn can attach the reference the renderer needs.
    const visualRoot = resolveGenUiOutputDirectory(this);
    if (visualRoot) {
      for (const result of results) {
        if (!result.success || (result.toolName !== "Write" && result.toolName !== "Edit")) {
          continue;
        }
        const toolCall = toolCallById.get(result.toolCallId as ToolCallId);
        const artifactPath = resolveVisualizationArtifactPath(
          visualRoot,
          toRecordInput(toolCall?.input).file_path,
        );
        if (artifactPath) state.visualArtifactPath = artifactPath;
      }
    }
  }
  try {
    await settleToolResults.call(this, state, {
      assistantMessageId: options.assistantMessageId,
      modelTraceContext: options.modelTraceContext,
      results,
      toolParts,
      toolCallById,
      streamedResultsById,
    });
  } finally {
    // Stopped during tool execution: The break is marked with the text of the tool phase.
    // Reason for repair: When the checkpoint is canceled, the cancellation is thrown after the settlement and writing results are completed, and the following branch cannot be reached.
    // The tag will be used as text during the model request phase.
    if (state.turnAbortSignal.aborted) state.interruptedDuringToolBatch = true;
  }
  // Stop during tool execution: end the round directly after settlement.
  // Reason for repair: Continuing will drain the suspended guide into the stopped round; after the end, the guide will be returned to the queue through the cancellation path.
  if (state.turnAbortSignal.aborted) {
    await persistToolModelStepFinish(this, state, options);
    throwIfTurnAborted(state.turnAbortSignal);
  }

  const stopTurnResult = results.find((result) => result.turnControl?.stopTurnAfterResult === true);
  if (stopTurnResult) {
    await persistToolModelStepFinish(this, state, options);
    if (stopTurnResult.turnControl?.reason === "automation_create_limit") {
      // Cap error can only be released manually by the user. Continue to hand over ordinary errors to the model,
      // Causes the model to loop through List/Delete/Create, even trying a Bash bypass. Currently, turn only retains one text closing.
      state.automationCreateLimitReached = true;
      recordCompletedToolBatch(state);
      this.logger?.info("Automation create limit switched turn to text-only response", {
        event: "automation.create_limit.text_only_continuation",
        module: "core.runtime",
        reason: stopTurnResult.turnControl.reason,
        status: "completed",
        toolCallId: stopTurnResult.toolCallId,
        toolName: stopTurnResult.toolName,
      });
      return "continue";
    }
    if (state.activeTurn) {
      await this.fallbackPendingGuidesToQueue({
        activeTurn: state.activeTurn,
        events: state.events,
        reasonCode: "guide.noToolBoundary",
        traceContext: state.turnTraceContext,
      });
    }
    this.logger?.info("Tool result requested turn stop", {
      event: "tool.turn_control.stop",
      module: "core.runtime",
      reason: stopTurnResult.turnControl?.reason,
      status: "completed",
      toolCallId: stopTurnResult.toolCallId,
      toolName: stopTurnResult.toolName,
    });
    if (state.activeTurn) state.activeTurn.steerable = false;
    state.turnMachine = new TurnMachineImpl(
      state.turnMachine.complete(state.modelResponse, "success"),
    );
    return "break";
  }

  await handleToolCallAnomalyWarnings(this, state, {
    modelTraceContext: options.modelTraceContext,
    toolCalls: options.toolCalls,
  });
  await persistToolModelStepFinish(this, state, options);
  if (coreToolCalls.length > 0 && results.length === coreToolCalls.length) {
    state.completedRealToolResultBatch = true;
  }
  await drainInlineGuideForNextRequest(this, state);
  recordCompletedToolBatch(state);
  this.logger?.debug("After inject, message count", {
    compactToolTurnsSinceLastCompact: state.compactTracking?.toolTurnsSinceCompact,
    count: this.messageHistory.getMessageCount(),
    reactiveCompactAttemptedInCurrentModelStep: state.reactiveCompactAttemptedInCurrentModelStep,
  });
  return "continue";
}
