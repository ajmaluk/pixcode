export interface V4TurnCompletionSnapshot {
  canStop: boolean;
  sessionId: string | null;
  timelineText: string;
}

/**
 * Determine whether a certain round of business projection has been completed.
 *
 * Bug root cause: the projection after sending will keep canStop=false briefly before entering running.
 * Only judging "no stop button" will mistake this pre-start idle frame as completed, causing subsequent session switching and sending to compete with each other.
 */
export function isV4TurnCompleted(
  snapshot: V4TurnCompletionSnapshot,
  expectedAssistantReply: string,
) {
  return (
    snapshot.sessionId !== null &&
    snapshot.sessionId !== "draft" &&
    !snapshot.canStop &&
    snapshot.timelineText.includes(expectedAssistantReply)
  );
}
