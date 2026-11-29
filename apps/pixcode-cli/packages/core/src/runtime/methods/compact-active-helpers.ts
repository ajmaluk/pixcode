import {
  COMPACT_PROMPT_TOO_LONG_USER_MESSAGE,
  CoreErrorType,
  createCoreError,
  formatCompactSummary,
  hasCompactSummaryBlock,
  selectCompactSummaryText,
  traceContextToLogContext,
} from "../deps.js";
import type {
  CompactTimelinePayload,
  CompactTrigger,
  SessionEvent,
  SessionEventType,
  TraceContext,
} from "../deps.js";
import {
  createModelContextExceededFinishError,
  isContextExceededFinishReason,
  readRawFinishReason,
} from "../helpers/index.js";
import type { RuntimeModelTextResult } from "../types.js";
import type { AgentRuntimeInternal } from "../internal.js";
import { isOutputTokenLimitFinishReason } from "./turn-output-token-continuation.js";

export function createCompactPromptTooLongError(options: {
  attempt: number;
  cause?: unknown;
  preCompactTokenCount: number;
}): Error {
  return createCoreError(
    CoreErrorType.ModelContextExceeded,
    COMPACT_PROMPT_TOO_LONG_USER_MESSAGE,
    {
      cause: options.cause instanceof Error ? options.cause : undefined,
      context: {
        compactPromptTooLongAttempts: options.attempt,
        preCompactTokenCount: options.preCompactTokenCount,
      },
      recoverable: true,
      // Reason for fix: compact has internally completed up to 3 old round truncation retries;
      // When the window is still exceeded in the end, it can no longer be enlarged to 3x3 by the auto compact outer layer retry.
      retryable: false,
    },
  );
}

export function createCompactContextExceededFinishError(
  result: RuntimeModelTextResult,
): Error | undefined {
  const rawFinishReason = readRawFinishReason(result.providerMetadata);
  if (
    !isContextExceededFinishReason(result.finishReason, rawFinishReason) &&
    !isCompactEmptyLengthFinish(result)
  ) {
    return undefined;
  }

  return createModelContextExceededFinishError({
    finishReason: result.finishReason,
    rawFinishReason,
  });
}

function isCompactEmptyLengthFinish(result: RuntimeModelTextResult): boolean {
  // GLM/Z.AI compact may be completed with length + empty text. The real meaning is that there is no summary that can be saved;
  // Classify it as over-window pressure only in the compact path, reuse the existing prompt-too-long drop input and try again.
  return result.finishReason.trim().toLowerCase() === "length" && result.text.trim().length === 0;
}

/**
 * If the summary is successful but ends with the upper limit of output, a warn message will be recorded, and the summary will still be stored according to the original logic.
 * Reason for repair: The length with text was treated as a normal success, and the unclosed <summary> was dropped into the database without any logs.
 * It can only be discovered online by capturing packets. The decision is the same as Output-limit Continue (normalized length or raw max_tokens, etc.).
 */
export function warnCompactSummaryOutputLimit(
  runtime: AgentRuntimeInternal,
  result: RuntimeModelTextResult,
  context: { maxOutputTokens: number; traceContext: TraceContext; trigger: CompactTrigger },
): void {
  const rawFinishReason = readRawFinishReason(result.providerMetadata);
  if (!isOutputTokenLimitFinishReason(result.finishReason, rawFinishReason)) return;

  runtime.logger?.warn("Compact summary hit the output limit; the summary may be truncated", {
    ...traceContextToLogContext(context.traceContext),
    event: "compact.summary.output_limit",
    finishReason: result.finishReason,
    module: "core.runtime",
    // Log desensitization key names match token; these numbers are not credentials. Use key names without token so that you can judge online whether the budget is sufficient.
    outputBudget: {
      limit: context.maxOutputTokens,
      output: result.usage.outputTokens,
      reasoning: result.usage.reasoningTokens,
    },
    rawFinishReason,
    textLength: result.text.length,
    trigger: context.trigger,
  });
}

export async function persistCompactTimelineEvent(
  runtime: AgentRuntimeInternal,
  type: SessionEventType,
  payload: CompactTimelinePayload,
  traceContext: TraceContext,
  events: SessionEvent[],
): Promise<void> {
  await runtime.persistCompactTimeline(payload, traceContext);
  const event = runtime.createEvent(type, payload, traceContext);
  await runtime.appendEvent(event, traceContext);
  events.push(event);
}

/**
 * The tool call for summary reply is not executed and a summary is generated based on the selected text block; fails when no text is available (can be retried).
 * Reason for repair: The original reply failed as long as there was a tool call; manual compression reported an error, and the reactive window error reappeared.
 * Existing summary text in the reply is also discarded. For rules, see docs/design/v2/compact/README.md "Selection of summary text".
 */
export function formatCompactSummaryOrThrow(
  runtime: AgentRuntimeInternal,
  result: RuntimeModelTextResult,
  traceContext?: TraceContext,
): string {
  const compactToolCalls = runtime.extractToolCallsFromResult(result);
  if (compactToolCalls.length > 0) {
    runtime.logger?.info("Compact summary reply called tools; ignoring them", {
      ...(traceContext ? traceContextToLogContext(traceContext) : {}),
      event: "compact.summary.tool_calls_ignored",
      module: "core.runtime",
      toolNames: compactToolCalls.map((toolCall) => toolCall.name),
    });
  }

  const text = selectCompactSummaryText(result);
  // When calling with a tool, if there is no summary in the selected block, it will not be used (such as the opening remarks before calling the tool). If there is no summary, it will fail.
  const usable = compactToolCalls.length === 0 || hasCompactSummaryBlock(text);
  const summary = usable ? formatCompactSummary(text) : "";
  if (!summary) {
    throw createCoreError(CoreErrorType.ModelError, "Failed to generate compact summary", {
      recoverable: true,
      retryable: true,
    });
  }
  return summary;
}
