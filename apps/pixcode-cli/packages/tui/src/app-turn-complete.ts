// Turn_complete processing: usage/cache statistics + results summary.
//
// The two things are put together because they have the same origin as one event; by the way, let the switch of app-events.ts stay within max-lines.
import type React from "react";
import type { ModelUsageSummary } from "@pixcode/contracts";
import type { CacheStats, Message } from "./app-model.js";
import { cacheStatsFromPayload, usageFromPayload } from "./app-event-data.js";
import { projectedTranscriptHasResponse } from "./app-transcript-stream.js";
import { stringField } from "./state.js";

/**
 * turn_complete carries the authoritative `response`; only added if the text is not yet available in the transcription.
 *
 * Why it is needed: The notification-driven round does not have submitPrompt, and there is no applyResult to append results. vast majority
 * Situation flow event has drawn the text, but only tool calls, or flow in
 * Not a word is left in a round that is interrupted by mistake - then this pocket is the only source of answers.
 *
 * Why not double writing: The criterion is content rather than timing. `projectedTranscriptHasResponse` already exists in
 * on the same guard of appendAgentResult, so whether it is filled first here or applyResult first, it will be seen on the other side.
 * The content is already there but skipped - the same idea as event id deduplication (idempotent according to content/identity, no betting on order).
 *
 * But there is a premise for this symmetry: the guard only scans `streamProjected` messages, so the messages added here
 * You must bring `streamProjected: true`** yourself - otherwise the stream will be cut off in the user turn but turn_complete will be set.
 * response" scenario, a normal message will be added here first, and then the guard of applyResult will not be able to see it and add another message.
 * The same answer appears twice. `transcriptText` falls back to `content` for messages without parts, so there is no need to synthesize parts.
 */
export function applyTurnCompleteFallbackResponse(
  payload: Record<string, unknown>,
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>,
): void {
  const response = stringField(payload, "response");
  if (!response || response.trim().length === 0) return;
  setMessages((current) =>
    projectedTranscriptHasResponse(current, response)
      ? current
      : [...current, { content: response, role: "agent", streamProjected: true }],
  );
}

export function applyTurnCompleteEvent(
  payload: Record<string, unknown>,
  setUsage: React.Dispatch<React.SetStateAction<ModelUsageSummary | undefined>>,
  setCacheStats: React.Dispatch<React.SetStateAction<CacheStats | undefined>>,
): void {
  const turnUsage = usageFromPayload(payload);
  if (turnUsage) setUsage(turnUsage);

  const cacheStats = cacheStatsFromPayload(payload);
  if (cacheStats) setCacheStats(cacheStats);
}
