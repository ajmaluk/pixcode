// ============================================================
// Observation of tool activity on the driver side: subagent is about to rewrite the workspace → engine off import cache
// ============================================================
// The same attitude as the active side of the model in workflow-driver-concurrency.ts: read-only session event flow of the actor runtime, without touching the turn
// Arrangement. Only one event is recognized here - `ToolCallStarted`, which is issued by the executor after the permission is determined and before the handler takes action. On the payload
// With `readOnly` / `sideEffectScope` after parsing the input parameters (Bash's read-only command judgment has been settled). Determine using contracts
// `isWorkspaceMutatingToolCall`; The same subload also counts the number of calls that "touched the external world" by `isWorldTouchingToolCall`.
// That number determines whether a cache entry is pure (see below).
//
// The same subscription is also responsible for the number of tool calls for this ask (the total number of writes in it), since AskStats requires it, and
// There are no tool events in `TurnResult.events` - according to the number, `toolCalls` is always 0 (actual measurement: 2097 events in the production journal
// ask line without exception, including subagents who explicitly wrote the file). The count is reset to zero at startAsk and accumulated across repair / nudge rounds,
// So the last askStats report is the full amount of this ask.
//
// The two counting divisions are different: `toolCalls` counts all calls (auditing is honest), `worldToolCalls` only counts those that have viewed or moved the external world
// ——Protocol tools (`submit_result`, `escalate`) do not count, otherwise each typed ask will appear to have "touched the world" because of the result.
// None of the pure ask exemptions are used.
//
// Each ask is only reported once to close the door: the engine side door is idempotent, reporting less times will only save event traffic; reset when changing ask.
//
// The same subscription also notes the name of the most recent tool call and a bounded target thread (the `lastTool` of `node-progress`). The name is on `ToolCallStarted`, but the input parameter is not——
// It is only on the earlier `ToolCallScheduled`, so subscribe to both here: scheduled. Save the input parameters by toolCallId.
// started Take it back, compress it into a clue, and then delete that move. Only drop `lastTool` on started, at the same time as both counts,
// So a call that is denied permission and never actually runs won't pretend to be "what it's doing".

import {
  isWorkspaceMutatingToolCall,
  isWorldTouchingToolCall,
  SessionEventType,
  type SessionEvent,
  type SessionId,
  type ToolCallScheduledPayload,
  type ToolCallStartedPayload,
} from "@pixcode/contracts";
import type { AgentRuntime } from "@pixcode/core";
import type { AskLastTool } from "@pixcode/dynamic-workflow";
import { summarizeToolCall } from "./workflow-driver-tool-target.js";

/**
 * The maximum number of scheduled inputs to be claimed can be stored in this number of lots. Under normal circumstances, each hand will be taken away by the following started, but it is authorized
 * A batch of rejected, canceled, or skipped calls won't - there's no upper limit and a long ask can turn them into a memory leak.
 * Throw away the oldest hand on overflow (Map is traversed in insertion order): the new call is the answer to "what is it doing".
 */
const MAX_PENDING_SCHEDULED_CALLS = 64;

/** Count of tool calls observed within an ask (two fields of `AskStats` are it). */
export interface ActorToolCounts {
  /** All calls, including protocol tools such as `submit_result` / `escalate`. */
  toolCalls: number;
  /** Among them, those that have seen or moved the external world (reading files, running commands, accessing the network); if it is 0, this ask is pure. */
  worldToolCalls: number;
}

interface ActorToolActivity {
  /** Return to zero when changing ask: the count is re-counted, and the first write of the next ask must be reported again. */
  reset(): void;
  /** Count of tool calls observed so far for this ask. */
  counts(): ActorToolCounts;
  /**
   * The number of tool calls that are still running at this moment (started minus result / error, deduplicated by toolCallId, so parallel in one round
   * The four times WebSearch is issued, the count is 4).
   *
   * The only reader is the seat gate (workflow-seat-gate.ts): there is only `{model}` on the admission call, and a model request cannot be distinguished
   * Is it the next turn step of this sub-agent or is it sent internally by one of its tools, and **requests on the tool side never stop**. There are tools
   * Running is the tool side, and none is the next turn step. Use started/end pairing instead of "what was the last event":
   * Under parallel calls, the latter will be mistakenly judged as idle when the first tool returns.
   */
  inFlight(): number;
  /** This ask is the **most recent** tool call that actually started running; it has not been absent even once. */
  lastTool(): AskLastTool | undefined;
  /** Subscribe to the runtime's `ToolCallStarted` session event; the minimal stub runtime has no subscribeEvents spatio-temporal operation. */
  observe(runtime: AgentRuntime, sessionId: SessionId): void;
  unsubscribe(): void;
}

export function createActorToolActivity(handlers: {
  /** The current ask's subagent is about to execute a tool that will overwrite the workspace (at most once per ask). */
  onMutating(): void;
}): ActorToolActivity {
  let reported = false;
  let toolCalls = 0;
  let worldToolCalls = 0;
  let lastTool: AskLastTool | undefined;
  /** toolCallId → Name and input parameters when scheduled, wait for started to claim. */
  const scheduled = new Map<string, ToolCallSummaryHold>();
  /** Those toolCallIds that have been started but have not yet waited for result / error (see {@link ActorToolActivity.inFlight}). */
  const running = new Set<string>();
  let unsubscribeEvents: (() => void) | undefined;
  return {
    reset: () => {
      reported = false;
      toolCalls = 0;
      worldToolCalls = 0;
      lastTool = undefined;
      scheduled.clear();
      // There should not be any tools running on the ask boundary (the turn of the previous ask has already landed or been aborted), and zeroing is just not allowed.
      // An abnormal path carries residue into the next ask - that would cause the gate to always treat it as a tool-side request.
      running.clear();
    },
    counts: () => ({ toolCalls, worldToolCalls }),
    inFlight: () => running.size,
    lastTool: () => lastTool,
    observe: (runtime, sessionId) => {
      if (typeof (runtime as Partial<AgentRuntime>).subscribeEvents !== "function") return;
      unsubscribeEvents = runtime.subscribeEvents({
        onSessionEvent: (event: SessionEvent) => {
          if (event.sessionId !== sessionId) return;
          if (event.type === SessionEventType.ToolCallScheduled) {
            holdScheduled(scheduled, event.payload as ToolCallScheduledPayload);
            return;
          }
          // The end of a call: the executor sends one message to each of the two try/catch blocks after started, so started must have a match.
          // (Permission denial, schema failure, and registry miss all occur before started **, only errors are sent, and pairing is not affected).
          if (
            event.type === SessionEventType.ToolCallResult ||
            event.type === SessionEventType.ToolCallError
          ) {
            running.delete(String((event.payload as { toolCallId: unknown }).toolCallId));
            return;
          }
          if (event.type !== SessionEventType.ToolCallStarted) return;
          const capability = event.payload as ToolCallStartedPayload;
          running.add(String(capability.toolCallId));
          const hold = scheduled.get(String(capability.toolCallId));
          scheduled.delete(String(capability.toolCallId));
          lastTool =
            summarizeToolCall({
              ...(hold === undefined ? {} : { input: hold.input }),
              toolName: capability.toolName ?? hold?.toolName,
            }) ?? lastTool;
          toolCalls++;
          if (isWorldTouchingToolCall(capability)) worldToolCalls++;
          if (!isWorkspaceMutatingToolCall(capability)) return;
          if (reported) return;
          reported = true;
          handlers.onMutating();
        },
      });
    },
    unsubscribe: () => {
      unsubscribeEvents?.();
      unsubscribeEvents = undefined;
    },
  };
}

/** The first hand (name + input parameters) temporarily saved on the scheduled event, waiting for the corresponding started to be taken away. */
interface ToolCallSummaryHold {
  toolName?: string;
  input?: unknown;
}

/** Save a hand of scheduled input parameters, and press the table within {@link MAX_PENDING_SCHEDULED_CALLS} (throw away the oldest one). */
function holdScheduled(
  scheduled: Map<string, ToolCallSummaryHold>,
  payload: ToolCallScheduledPayload,
): void {
  scheduled.set(String(payload.toolCallId), { toolName: payload.toolName, input: payload.input });
  while (scheduled.size > MAX_PENDING_SCHEDULED_CALLS) {
    const oldest = scheduled.keys().next();
    if (oldest.done === true) return;
    scheduled.delete(oldest.value);
  }
}
