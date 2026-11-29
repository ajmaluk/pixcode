import {
  CoreErrorType,
  createCoreError,
  traceContextToLogContext,
  type ToolExecutionSpanWriter,
  type TraceContext,
} from "@pixcode/contracts";
import type { ExecutableToolCall, ToolEntry, ToolExecutionResult } from "../types.js";
import { createErrorResult } from "./errors.js";
import { emitToolCallError } from "./events.js";
import type { ToolExecuteOptions, ToolExecutorDeps } from "./types.js";

/** If the name is empty, the table will not be looked up, and the registry-miss life cycle will be used; table lookup and error reporting share the same judgment. */
export function isEmptyToolName(toolName: string): boolean {
  return toolName.trim().length === 0;
}

export type LiveEntryResolution =
  | { status: "ready"; entry: ToolEntry }
  | { status: "failed"; error: Error; cancelled: boolean; cause?: unknown };

/**
 * If there is no entry in the registry for this step, it will be handed over to the runtime for late analysis (the MCP server is connected after the step, or is still connected for the first time).
 * The cancellation result will be given when waiting for cancellation; parsing errors will only be logged and processed as unregistered tools without interrupting the entire batch of calls.
 */
export async function lookupToolEntry(
  deps: ToolExecutorDeps,
  toolCall: ExecutableToolCall,
  options: ToolExecuteOptions | undefined,
  traceContext: TraceContext,
  telemetry: ToolExecutionSpanWriter | undefined,
): Promise<{ entry?: ToolEntry; cancelled?: ToolExecutionResult }> {
  if (isEmptyToolName(toolCall.name)) return {};
  const registered = deps.registry.get(toolCall.name);
  if (registered || !deps.resolveUnregisteredTool) return { entry: registered };
  try {
    const { signal, responseId } = options ?? {};
    return { entry: await deps.resolveUnregisteredTool(toolCall.name, { signal, responseId }) };
  } catch (error) {
    if (!options?.signal?.aborted) {
      deps.logger?.warn("Unregistered tool resolution failed", {
        ...traceContextToLogContext(traceContext),
        event: "tool.call.late_resolution_failed",
        module: "core.tool.executor",
        error: error instanceof Error ? error.message : String(error),
        toolCallId: toolCall.id,
        toolName: toolCall.name,
      });
      return {};
    }
    const result = createErrorResult(
      toolCall,
      createCoreError(CoreErrorType.ToolCancelled, "Tool execution cancelled"),
    );
    const turnId = traceContext.turnId ?? deps.turnId;
    await emitToolCallError(deps, toolCall.id, traceContext, turnId, result.error);
    telemetry?.finishCancelled("abort_signal");
    return { cancelled: result };
  }
}

/**
 * The cached advertisement entry is replaced with a live entry before execution; unavailability/abnormality are uniformly converged into retryable tool errors.
 * The caller is responsible for re-applying the current round model contract projection to the returned live entry.
 */
export async function resolveLiveToolEntry(
  resolveForExecution: NonNullable<ToolEntry["resolveForExecution"]>,
  toolCall: ExecutableToolCall,
  signal: AbortSignal | undefined,
): Promise<LiveEntryResolution> {
  try {
    const resolution = await resolveForExecution({ signal });
    if (resolution.status === "ready") return resolution;
    return {
      status: "failed",
      cancelled: false,
      error: createLiveEntryUnavailableError(toolCall, resolution.message),
    };
  } catch (error) {
    const cancelled = signal?.aborted === true;
    return {
      status: "failed",
      cancelled,
      cause: error,
      error: cancelled
        ? createCoreError(CoreErrorType.ToolCancelled, "Tool execution cancelled")
        : createLiveEntryUnavailableError(toolCall, "Tool is not available", error),
    };
  }
}

function createLiveEntryUnavailableError(
  toolCall: ExecutableToolCall,
  message: string,
  cause?: unknown,
): Error {
  return createCoreError(CoreErrorType.ToolExecutionFailed, message, {
    ...(cause === undefined
      ? {}
      : { cause: cause instanceof Error ? cause : new Error(String(cause)) }),
    context: { toolCallId: toolCall.id, toolName: toolCall.name },
    recoverable: true,
    retryable: true,
  });
}
