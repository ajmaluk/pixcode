import type {
  PixCodePersistedMessage,
  PixCodePersistedMessagePart,
} from "./pixcode-task-types-core.js";

// PixCode runtime persists each LLM call within the same user turn as a separate assistant message (each with time.created/completed).
// The legacy task projection model has only one assistant per turn, and the UI is designed around it (one assistant -> one "Worked for X s" block).
// This merges consecutive mapped assistants back into one, restoring the "one assistant per turn" invariant;
// legacy projection data is already strictly alternating, so this is a no-op for it.
//
// Also explicitly assigns turnIndex by counting user messages, fixing the minor bug in
// `toTaskChatMessages`'s fallback `Math.floor(index / 2)` when multiple assistants exist.
export function coalesceConsecutivePixCodeAssistants(
  messages: readonly PixCodePersistedMessage[],
): PixCodePersistedMessage[] {
  const merged: PixCodePersistedMessage[] = [];
  for (const message of messages) {
    const last = merged[merged.length - 1];
    // Synthetic timelines like compact/fork/goal verifier have role "assistant",
    // but they are message boundaries rather than part of the same turn's body; merging them would swallow dividers and count maintenance time into the previous reply.
    if (
      message.role === "assistant" &&
      last?.role === "assistant" &&
      !last.syntheticTimeline &&
      !message.syntheticTimeline &&
      last.goalIteration === message.goalIteration
    ) {
      merged[merged.length - 1] = mergeAssistantPair(last, message);
      continue;
    }
    merged.push(message);
  }

  let turn = -1;
  return merged.map((message) => {
    if (message.role === "user") {
      turn += 1;
    }
    const effectiveTurn = turn < 0 ? 0 : turn;
    return message.turnIndex === effectiveTurn ? message : { ...message, turnIndex: effectiveTurn };
  });
}

function mergeAssistantPair(
  first: PixCodePersistedMessage,
  next: PixCodePersistedMessage,
): PixCodePersistedMessage {
  const firstTools = first.tools ?? [];
  const nextTools = next.tools ?? [];
  const mergedTools =
    firstTools.length + nextTools.length > 0 ? [...firstTools, ...nextTools] : undefined;

  const toolIndexOffset = firstTools.length;
  const firstParts = first.parts ?? [];
  const shiftedNextParts: PixCodePersistedMessagePart[] = (next.parts ?? []).map((part) =>
    part.type === "tool-call"
      ? { type: "tool-call", toolIndex: part.toolIndex + toolIndexOffset }
      : part,
  );
  const mergedParts =
    firstParts.length + shiftedNextParts.length > 0
      ? [...firstParts, ...shiftedNextParts]
      : undefined;

  const mergedContent = first.content + next.content;
  const mergedThought =
    first.thought === undefined && next.thought === undefined
      ? undefined
      : (first.thought ?? "") + (next.thought ?? "");

  // If any round lacks a completed timestamp, treat the entire turn as still in progress; leave duration undefined so the UI shows "working".
  const durationMs =
    first.durationMs === undefined || next.durationMs === undefined
      ? undefined
      : Math.max(next.timestamp + next.durationMs - first.timestamp, 0);

  const characterCount =
    first.characterCount === undefined && next.characterCount === undefined
      ? undefined
      : mergedContent.length;
  const mergedMessageIds = collectMergedMessageIds(first, next);

  return {
    ...first,
    content: mergedContent,
    timestamp: first.timestamp,
    model: next.model ?? first.model,
    durationMs,
    characterCount,
    interrupted: next.interrupted ?? first.interrupted,
    feedback: next.feedback ?? first.feedback,
    mergedMessageIds: mergedMessageIds.length > 0 ? mergedMessageIds : undefined,
    goalIteration: next.goalIteration ?? first.goalIteration,
    attachments: next.attachments ?? first.attachments,
    tools: mergedTools,
    thought: mergedThought,
    parts: mergedParts,
    checkpointState: next.checkpointState ?? first.checkpointState,
    checkpointReason: next.checkpointReason ?? first.checkpointReason,
    checkpointUpdatedAt: next.checkpointUpdatedAt ?? first.checkpointUpdatedAt,
    bodyRefs: next.bodyRefs ?? first.bodyRefs,
    toolSlice: next.toolSlice ?? first.toolSlice,
  };
}

function collectMergedMessageIds(
  first: PixCodePersistedMessage,
  next: PixCodePersistedMessage,
): string[] {
  const ids = [
    first.id,
    ...(first.mergedMessageIds ?? []),
    next.id,
    ...(next.mergedMessageIds ?? []),
  ].filter((id): id is string => Boolean(id));
  return [...new Set(ids)];
}
