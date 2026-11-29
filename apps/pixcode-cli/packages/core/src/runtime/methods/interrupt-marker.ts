import { CoreErrorType, type TraceContext } from "@pixcode/contracts";
import { traceContextToLogContext, type ToolExecutionResult } from "../deps.js";
import { INTERRUPT_MARKER_SOURCE, type RuntimeMessageEntry } from "../../agent/message-history.js";
import type { AgentRuntimeInternal } from "../internal.js";
import type { RegularTurnLoopState } from "./turn-loop-state.js";
import { buildProjectionAnchor } from "./projection-anchor.js";
import { persistRuntimeReminderMessage } from "./runtime-reminder-persistence.js";
import { commitTurnRequestEntries } from "./turn-output-token-continuation.js";

/** After the user stops this round, the mark seen by the model in the next request: the model request phase and the tool execution phase have different text. */
const INTERRUPT_MARKER = "[Request interrupted by user]";
const TOOL_USE_INTERRUPT_MARKER = "[Request interrupted by user for tool use]";

/** When the user stops, the canceled tools (not started, executing, waiting for permission) will be given this text to the model. */
export const USER_STOPPED_TOOL_RESULT_CONTENT =
  "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

/**
 * User-stopped tool batches: Canceled tool results use the fixed text above instead.
 * Only the modelContent of the model is changed (cold recovery replays the same text from part metadata); error.message remains unchanged,
 * Tool cards still show each tool's own cancellation reason. Results completed before stopping remain intact.
 * send-now preempts and does not change: it is to deliver the next input and keep each tool's own cancellation text.
 */
export function withUserStoppedToolResultContent(
  runtime: AgentRuntimeInternal,
  state: RegularTurnLoopState,
  results: ToolExecutionResult[],
): ToolExecutionResult[] {
  if (!state.turnAbortSignal.aborted) return results;
  if (runtime.activeForegroundExecution?.preserveQueueAutoDrainOnCancel === true) return results;
  return results.map((result) =>
    result.error?.type === CoreErrorType.ToolCancelled
      ? { ...result, modelContent: USER_STOPPED_TOOL_RESULT_CONTENT }
      : result,
  );
}

/**
 * Stopped rounds append a plain user text tag after the submitted assistant / tool result.
 * History is written only after persistence is successful; cold recovery restores the same entry according to runtimeMessage.source.
 * The same hidden reminder record as the dynamic announcement, without writing the top-level source: the old version of the app verifies this field according to the closed list.
 */
export async function appendInterruptMarker(
  runtime: AgentRuntimeInternal,
  state: RegularTurnLoopState,
  traceContext: TraceContext,
): Promise<void> {
  const text = state.interruptedDuringToolBatch ? TOOL_USE_INTERRUPT_MARKER : INTERRUPT_MARKER;
  let entry: RuntimeMessageEntry = {
    message: { role: "user", content: text },
    metadata: { source: INTERRUPT_MARKER_SOURCE },
  };
  try {
    // Like other hidden reminders, the conversation pointer is not moved.
    entry = await persistRuntimeReminderMessage.call(runtime, entry, traceContext, {
      anchor: buildProjectionAnchor(traceContext, "synthetic"),
    });
  } catch (error) {
    // Canceling errors will still continue to be thrown; mark writing failure only lacks this context, and the cancellation result cannot be replaced.
    runtime.logger?.warn("Failed to persist interrupt marker", {
      ...traceContextToLogContext(traceContext),
      errorMessage: error instanceof Error ? error.message : String(error),
      event: "turn.interrupt_marker.persist_failed",
      module: "core.runtime",
    });
    return;
  }
  commitTurnRequestEntries(runtime, state.turnRequestState, [entry]);
}
