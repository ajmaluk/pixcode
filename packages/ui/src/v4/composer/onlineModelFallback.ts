import type {
  SessionConfigState,
  SessionModelTransition,
} from "@pixcode/shared/pixcode-protocol-v4";

export interface ModelConfigProjectionObservation {
  sessionId: string;
  config: Pick<SessionConfigState, "provider" | "model" | "thought">;
}

/**
 * Only confirm that the online fallback of the current target Session has fallen to the authoritative projection.
 *
 * The old implementation also generated a copy of the global string model preference, causing Session facts to back-contaminate the next Workspace Draft.
 * App Recent now only writes to the structured ModelSelection when a normal user Submission is accepted; selections are no longer persisted here.
 */
export function isOnlineModelFallbackAuthoritative(params: {
  targetSessionId: string | null;
  current: ModelConfigProjectionObservation | null;
  transition: SessionModelTransition;
  hasPendingExplicitIntent: boolean;
}): boolean {
  const { targetSessionId, current, transition, hasPendingExplicitIntent } = params;
  if (
    hasPendingExplicitIntent ||
    !targetSessionId ||
    !current ||
    current.sessionId !== targetSessionId ||
    !current.config.provider ||
    !current.config.model ||
    current.config.provider !== transition.to.provider ||
    current.config.model !== transition.to.model
  ) {
    return false;
  }
  return !(
    transition.from.provider === current.config.provider &&
    transition.from.model === current.config.model
  );
}
