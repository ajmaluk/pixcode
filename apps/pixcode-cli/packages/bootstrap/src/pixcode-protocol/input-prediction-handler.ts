// CLI side processor of v4/conversation/inputPrediction (mobile phone remote control ghost hint).
// Specifications: docs/web-remote-control/mobile-input-prediction.md.
//
// Responsibilities:
// - Only one ongoing prediction is retained in the same session: when a new request arrives, the old request is aborted, and the old request returns canceled;
// - According to (sessionId, revision, draft) small LRU caches the final results, and reconnects/retransmits without duplicating the model;
// - Session not in memory / not enough rounds → suppress_no_context; no model, timeout, model failure → unavailable.
// Read only, do not do CAS: Predictions are suggestions, not status.
import type { Logger, MessageWithParts, SessionId, SessionStorePort } from "@pixcode/contracts";
import {
  decideInputPrediction,
  generateInputPredictionCandidates,
  inputPredictionMinTurns,
  normalizeInputPredictionDraft,
  type InputPredictionModelCall,
  type InputPredictionTurnContext,
} from "@pixcode/core";
import { isConversationRealUserTurnStarter } from "@pixcode/shared";
import {
  emptyInputPredictionResult,
  v4ConversationInputPredictionParamsSchema,
  type V4ConversationInputPredictionResult,
} from "@pixcode/shared/pixcode-protocol-v4";
import type { PixCodeProtocolSessionRecord } from "./server-types.js";

/** Number of final result cache entries (shared across sessions). */
const INPUT_PREDICTION_CACHE_MAX_ENTRIES = 16;

/** Predict required session material; null if session is not in memory. */
export interface InputPredictionSessionMaterial {
  turns: InputPredictionTurnContext[];
  /** null if the session has no available model selections. */
  callModel: InputPredictionModelCall | null;
}

export interface ConversationInputPredictionHandlerDeps {
  loadSession(sessionId: string): Promise<InputPredictionSessionMaterial | null>;
  logger?: Logger;
  timeoutMs?: number;
}

type CachedResult = Omit<V4ConversationInputPredictionResult, "requestId">;

export class ConversationInputPredictionHandler {
  private readonly inFlight = new Map<string, AbortController>();
  private readonly cache = new Map<string, CachedResult>();

  constructor(private readonly deps: ConversationInputPredictionHandlerDeps) {}

  async handle(rawParams: unknown): Promise<V4ConversationInputPredictionResult> {
    const params = v4ConversationInputPredictionParamsSchema.parse(rawParams);
    const { sessionId, requestId } = params;
    const draft = normalizeInputPredictionDraft(params.draft);
    const cacheKey = JSON.stringify([sessionId, params.revision, draft]);
    const withRequestId = (result: CachedResult): V4ConversationInputPredictionResult =>
      requestId === undefined ? result : { ...result, requestId };

    const cached = this.cache.get(cacheKey);
    if (cached) {
      // LRU touch.
      this.cache.delete(cacheKey);
      this.cache.set(cacheKey, cached);
      return withRequestId(cached);
    }

    // New requests replace old requests from the same session: the phone only cares about the latest draft.
    this.inFlight.get(sessionId)?.abort();
    const controller = new AbortController();
    this.inFlight.set(sessionId, controller);
    try {
      const result = await this.predict(sessionId, draft, controller.signal);
      if (controller.signal.aborted) return emptyInputPredictionResult("cancelled", requestId);
      if (result.decision !== "unavailable") this.remember(cacheKey, result);
      return withRequestId(result);
    } finally {
      if (this.inFlight.get(sessionId) === controller) this.inFlight.delete(sessionId);
    }
  }

  /** Connection broken/process closed: abort all ongoing predictions. */
  dispose(reason?: unknown): void {
    for (const controller of this.inFlight.values()) controller.abort(reason);
    this.inFlight.clear();
    this.cache.clear();
  }

  private async predict(
    sessionId: string,
    draft: string,
    abortSignal: AbortSignal,
  ): Promise<CachedResult> {
    let material: InputPredictionSessionMaterial | null;
    try {
      material = await this.deps.loadSession(sessionId);
    } catch (error) {
      this.warn("transcript_failed", sessionId, error);
      return emptyInputPredictionResult("unavailable");
    }
    if (!material || material.turns.length < inputPredictionMinTurns(draft)) {
      return emptyInputPredictionResult("suppress_no_context");
    }
    if (!material.callModel) return emptyInputPredictionResult("unavailable");

    let rawCandidates;
    try {
      rawCandidates = await generateInputPredictionCandidates({
        turns: material.turns,
        draft,
        callModel: material.callModel,
        abortSignal,
        ...(this.deps.timeoutMs !== undefined ? { timeoutMs: this.deps.timeoutMs } : {}),
      });
    } catch (error) {
      // Timeout/Network/Model Unavailable: Silent downgrade, does not affect the main link of the mobile phone. Superseded requests are not logged.
      if (!abortSignal.aborted) this.warn("model_failed", sessionId, error);
      return emptyInputPredictionResult("unavailable");
    }
    if (!rawCandidates) return emptyInputPredictionResult("suppress_below_threshold");
    return decideInputPrediction({
      rawCandidates,
      draft,
      recentUserInputs: material.turns.map((turn) => turn.userText),
      turnCount: material.turns.length,
    });
  }

  private remember(cacheKey: string, result: CachedResult): void {
    this.cache.set(cacheKey, result);
    while (this.cache.size > INPUT_PREDICTION_CACHE_MAX_ENTRIES) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined) break;
      this.cache.delete(oldest);
    }
  }

  private warn(reason: string, sessionId: string, error: unknown): void {
    // Only the error type and message are remembered, never the draft or conversation content.
    this.deps.logger?.warn("v4 input prediction degraded", {
      event: `pixcode_protocol.v4.input_prediction_${reason}`,
      module: "bootstrap.pixcode_protocol",
      sessionId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Round pairing: real user input → the last non-empty helper text before the next real user input.
 * Synthetic messages, provider-only contexts do not count turns, nor do they truncate turns.
 */
export function collectInputPredictionTurns(
  messages: readonly MessageWithParts[],
): InputPredictionTurnContext[] {
  const turns: InputPredictionTurnContext[] = [];
  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index]!;
    if (!isConversationRealUserTurnStarter(message)) continue;
    const userText = visibleText(message);
    if (userText.trim().length === 0) continue;
    let assistantText: string | null = null;
    for (let next = index + 1; next < messages.length; next += 1) {
      const candidate = messages[next]!;
      // Reason for repair: Previously, it stopped when encountering any user line; UserPromptSubmit, Stop context and announcements were all written in
      // For the hidden user line between prompt and answer, no answer will be obtained in this round, or only the middle answer will be obtained.
      if (isConversationRealUserTurnStarter(candidate)) break;
      if (candidate.info.role !== "assistant") continue;
      const text = visibleText(candidate);
      if (text.trim().length > 0) assistantText = text;
    }
    turns.push({ userText, assistantText });
  }
  return turns;
}

function visibleText(message: MessageWithParts): string {
  return message.parts
    .filter(
      (part): part is Extract<MessageWithParts["parts"][number], { type: "text" }> =>
        part.type === "text" && part.ignored !== true,
    )
    .map((part) => part.text)
    .join("");
}

/** Production loader: The session must reside in this process (the session being watched by the phone must reside). */
export function createInputPredictionSessionLoader(input: {
  sessions: ReadonlyMap<string, PixCodeProtocolSessionRecord>;
  sessionStore?: SessionStorePort;
}): ConversationInputPredictionHandlerDeps["loadSession"] {
  return async (sessionId) => {
    const record = input.sessions.get(sessionId);
    if (!record || !input.sessionStore) return null;
    const messages = await input.sessionStore.messages({ sessionID: sessionId as SessionId });
    const selection =
      record.app.runtime.getSessionModelSelection() ?? record.restoredModelSelection;
    const callModel: InputPredictionModelCall | null = selection
      ? async (modelMessages, options) => {
          const result = await record.app.generateWorkspaceText(
            { selection, messages: modelMessages, querySource: options.querySource },
            { abortSignal: options.abortSignal },
          );
          return { text: result.text };
        }
      : null;
    return { turns: collectInputPredictionTurns(messages), callModel };
  };
}
