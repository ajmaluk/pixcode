import type { RuntimeModelTextResult } from "../types.js";
import type { AgentRuntimeInternal } from "../internal.js";
import { toTokenUsageInfo } from "../helpers/index.js";
import {
  OUTPUT_TOKEN_CONTINUATION_SOURCE,
  buildAssistantEntries,
  countContextPrefixMessages,
  createRuntimeAssistantEntry,
  hasAssistantReasoningContent,
  withSignedReasoningReset,
  type RuntimeMessageEntry,
} from "../../agent/message-history.js";
import {
  createProviderToolRoundEntries,
  hasProviderToolRoundContent,
  orderedAssistantHistoryBlocks,
  providerToolRoundsCompactGroupKey,
  withCompactGroupKey,
} from "../provider-tool-rounds/contract.js";
import { buildProjectionAnchor } from "./projection-anchor.js";
import { persistRuntimeReminderMessage } from "./runtime-reminder-persistence.js";
import type { RegularTurnLoopState, TurnRequestState } from "./turn-loop-state.js";

export const OUTPUT_TOKEN_CONTINUE_PROMPT =
  "Output token limit hit. Resume directly — no apology, no recap of what you were doing. Pick up mid-thought if that is where the cut happened. Break remaining work into smaller pieces.";

export const OUTPUT_TOKEN_LIMIT_ERROR_MESSAGE =
  "The model's response exceeded the output token maximum.";

const MAX_OUTPUT_TOKEN_CONTINUATIONS = 3;
const OUTPUT_LIMIT_RAW_REASONS = new Set([
  "max_tokens",
  "max_output_tokens",
  "model_context_window_exceeded",
]);

type OutputTokenContinuationDecision = "continue" | "exhausted" | "none";

export function classifyOutputTokenContinuation(input: {
  finishReason: string | undefined;
  rawFinishReason: string | undefined;
  toolCallCount: number;
  continuationCount: number;
}): OutputTokenContinuationDecision {
  if (input.toolCallCount > 0) return "none";
  if (!isOutputTokenLimitFinishReason(input.finishReason, input.rawFinishReason)) {
    return "none";
  }
  return input.continuationCount < MAX_OUTPUT_TOKEN_CONTINUATIONS ? "continue" : "exhausted";
}

export function isOutputTokenLimitFinishReason(
  finishReason: string | undefined,
  rawFinishReason: string | undefined,
): boolean {
  // By design (not a bug): successfully responded model_context_window_exceeded belongs to Continue.

  // Share up to 3 restores even if the content is empty;
  // Anthropic allows input not to exceed the window but input + max_tokens to exceed the window; generating a filled window will truncate the successful response.
  // This is not equivalent to a request failure caused by the input itself exceeding the window. It cannot be converted into an exception by name and preempt Reactive Compact.
  // Differences in behavior: I tried Reactive Compact when I saw the success stop reason before; now save partial,
  // Append Continue, then return to the outer loop to check Micro/Auto Compact, and initiate continuation after compression if necessary.
  // If a true over-window exception is thrown during the continuation, Reactive Compact will retry the current continuation after success. If it cannot recover, an error will be reported;
  // Compression neither appends additional Continue nor resets the used count, and the three limit does not include compression requests and exception retries.
  // If the truncation is still successful for the fourth time, an error will be reported according to the output upper limit, and Reactive Compact will not be tried again.
  // Therefore, if the server continues to return this mark but local automatic compression is not triggered, it may be exhausted after multiple invalid renewals;
  // This trade-off retains the original agreement of continuation first and compression on demand, and there is no guarantee that the next continuation will be successful.
  return finishReason === "length" || OUTPUT_LIMIT_RAW_REASONS.has(rawFinishReason ?? "");
}

function createOutputTokenContinuationEntry(): RuntimeMessageEntry {
  return {
    message: { role: "user", content: OUTPUT_TOKEN_CONTINUE_PROMPT },
    metadata: { source: OUTPUT_TOKEN_CONTINUATION_SOURCE },
  };
}

export function preserveCanonicalContextPrefix(
  currentCanonicalEntries: readonly RuntimeMessageEntry[],
  turnLocalEntries: readonly RuntimeMessageEntry[],
): readonly RuntimeMessageEntry[] {
  // The configuration refresh immediately replaces the canonical prefix, while the recovery chain continues to hold the old atomic Turn
  // prefix. turn-local Compact will cancel the refresh if it is written back as a whole, so only the converted conversation tail is submitted.
  return [
    ...currentCanonicalEntries.slice(0, countContextPrefixMessages(currentCanonicalEntries)),
    ...turnLocalEntries.slice(countContextPrefixMessages(turnLocalEntries)),
  ];
}

export function appendTurnRequestEntries(
  state: TurnRequestState,
  entries: readonly RuntimeMessageEntry[],
): void {
  if (entries.length === 0) return;
  state.entries = [...state.entries, ...entries];
}

export function commitTurnRequestEntries(
  runtime: AgentRuntimeInternal,
  state: TurnRequestState,
  entries: readonly RuntimeMessageEntry[],
): void {
  if (entries.length === 0) return;
  // Record the time first and then add the history and current round request entries respectively. Both sides are the same time (silent reminder to press it to time).
  const time = runtime.now().getTime();
  const timed = entries.map((entry) => (entry.time === undefined ? { ...entry, time } : entry));
  // Candidate definitions cannot be dropped into history while requesting preparation/estimation; normal, streaming recovery and retained partial share this commit point.
  const delivery = state.toolSearchDelivery;
  let recorded = committedToolSearchDelivery(state) !== undefined;
  const committed = delivery
    ? timed.map((entry) => {
        if (recorded || entry.kind === "attachment" || entry.message.role !== "assistant")
          return entry;
        // Empty responses can be retained as usage anchors, but the delivered definition cannot be solidified against them.
        const message = entry.message;
        if (!message.content.length && !message.toolCalls?.length) return entry;
        recorded = true;
        return { ...entry, toolSearchDelivery: delivery };
      })
    : timed;
  runtime.messageHistory.addEntries(committed);
  appendTurnRequestEntries(state, committed);
}

export function committedToolSearchDelivery(state: TurnRequestState) {
  const delivery = state.toolSearchDelivery;
  return delivery &&
    state.entries.some(
      (entry) => entry.kind !== "attachment" && entry.toolSearchDelivery === delivery,
    )
    ? delivery
    : undefined;
}

export function commitAssistantToTurnRequest(
  runtime: AgentRuntimeInternal,
  state: RegularTurnLoopState,
  result: RuntimeModelTextResult,
  toolCalls: Parameters<typeof createRuntimeAssistantEntry>[1],
): boolean {
  // provider result metadata may report other models; assistant attribution must be used
  // Turn a bound Model to avoid the recovery chain reintroducing the old provider-owned model identity.
  const modelRef = { providerId: state.model.providerId, modelId: state.model.modelId };
  const orderedBlocks = orderedAssistantHistoryBlocks(result, toolCalls);
  if (orderedBlocks) {
    // Ordered results share buildAssistantEntries with cold recovery, live and cold recovery have the same entries.
    const entries = buildAssistantEntries({
      blocks: orderedBlocks,
      model: modelRef,
      tokens: toTokenUsageInfo(result.usage),
      groupKey: providerToolRoundsCompactGroupKey(result.providerToolRounds),
    });
    // Successful requests after signature repair are also marked on the first assistant; the ordered branch of cold recovery is based on message metadata
    // Do the same for the results of buildAssistantEntries, and the entries on both sides will be consistent.
    commitTurnRequestEntries(runtime, state.turnRequestState, markRepairedStep(entries, result));
    return entries.length > 0;
  }
  const reasoning = result.reasoning?.filter(hasAssistantReasoningContent);
  const hasFinalRoundContent =
    state.modelResponse.length > 0 || (reasoning?.length ?? 0) > 0 || (toolCalls?.length ?? 0) > 0;
  const hasProviderRounds = hasProviderToolRoundContent(result.providerToolRounds);
  if (!hasFinalRoundContent && !hasProviderRounds) return false;
  // The previous rounds cut out by the built-in tool on the server are ranked before the last round, and each round has its own call and result.
  const providerRoundEntries = createProviderToolRoundEntries(
    result.providerToolRounds,
    modelRef,
    hasAssistantReasoningContent,
  );
  // The previous round and the last round belong to the same persistent assistant, and compact must count them as a group.
  const compactGroupKey = providerToolRoundsCompactGroupKey(result.providerToolRounds);
  // When there are rounds of built-in tools on the server, provider usage is the total number of rounds of requests within the server (approximately multiples of the rounds of a single context).
  // It cannot be used as a context estimation anchor point; without tokens, the estimation falls back to the previous real anchor point plus local increment. Cold recovery also does not hang.
  const contextUsage = compactGroupKey ? undefined : toTokenUsageInfo(result.usage);
  const stepEntries = hasFinalRoundContent
    ? [
        ...providerRoundEntries,
        createRuntimeAssistantEntry(
          state.modelResponse,
          toolCalls,
          reasoning,
          modelRef,
          contextUsage,
        ),
      ]
    : providerRoundEntries;
  commitTurnRequestEntries(
    runtime,
    state.turnRequestState,
    withCompactGroupKey(markRepairedStep(stepEntries, result), compactGroupKey),
  );
  return true;
}

/** Successful requests after signature repair: mark the first assistant output in this step (see withSignedReasoningReset). */
export function markRepairedStep(
  entries: readonly RuntimeMessageEntry[],
  result: Pick<RuntimeModelTextResult, "signedReasoningReset">,
): RuntimeMessageEntry[] {
  return result.signedReasoningReset ? withSignedReasoningReset(entries) : [...entries];
}

export { hasAssistantReasoningContent };

/**
 * After the truncated assistant, a Continue is appended: first press the hidden reminder record to write to the library, and then enter the canonical history and current round of requests.
 * Reason for repair: Continue originally only existed in this round of requests; the first request in the next round does not have it, and the truncated assistant segments will be combined into one.
 * The prefix changes from the truncation point, the cache becomes invalid, and the same goes for cold recovery. When writing to the library fails, an error is thrown upward and does not fall back to Continue which is only in memory.
 */
export async function appendOutputTokenContinuation(
  runtime: AgentRuntimeInternal,
  state: RegularTurnLoopState,
): Promise<void> {
  // Like other hidden reminders, the conversation pointer is not moved.
  const entry = await persistRuntimeReminderMessage.call(
    runtime,
    createOutputTokenContinuationEntry(),
    state.turnTraceContext,
    { anchor: buildProjectionAnchor(state.turnTraceContext, "synthetic") },
  );
  commitTurnRequestEntries(runtime, state.turnRequestState, [entry]);
  state.turnRequestState.outputTokenContinuationCount += 1;
}

export function completeOutputTokenRecovery(state: TurnRequestState): void {
  state.outputTokenContinuationCount = 0;
}

export function finishOutputTokenRecovery(state: TurnRequestState): void {
  completeOutputTokenRecovery(state);
}
