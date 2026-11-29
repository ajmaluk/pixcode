import { useCallback, useEffect, useReducer, useRef } from "react";
import { usePixCodeSessionStore } from "@/store/pixcodeSessionStore.js";

/**
 * Rebuild window upper limit. The actual measured agent start→ready time is about 550-650ms, and the createSession time is several hundred ms, with a sufficient margin of 5s.
 * Timeout only releases the access control, but does not cancel the reconstruction - the late binding will still update the effectiveSessionId normally and wake up the attachment to retransmit.
 */
export const DRAFT_RUNTIME_REBUILD_TIMEOUT_MS = 5000;

export interface DraftRuntimeRebuildGateState {
  rebuilding: boolean;
  /** The warm-up session id when the generation change occurs; when a different non-empty id appears, the reconstruction is deemed complete. */
  pendingFrom: string | null;
  /** Monotonically increasing, only used to restart the timer effect when "renewed during reconstruction". */
  epoch: number;
}

export type DraftRuntimeRebuildGateEvent =
  | { type: "runtimeRestart"; prewarmSessionId: string | null }
  | { type: "prewarmSessionChanged"; prewarmSessionId: string | null }
  | { type: "rebuildTimeout" };

export const DRAFT_RUNTIME_REBUILD_GATE_IDLE: DraftRuntimeRebuildGateState = {
  epoch: 0,
  pendingFrom: null,
  rebuilding: false,
};

export function reduceDraftRuntimeRebuildGate(
  state: DraftRuntimeRebuildGateState,
  event: DraftRuntimeRebuildGateEvent,
): DraftRuntimeRebuildGateState {
  switch (event.type) {
    case "runtimeRestart":
      return {
        epoch: state.epoch + 1,
        pendingFrom: event.prewarmSessionId,
        rebuilding: true,
      };
    case "prewarmSessionChanged":
      if (!state.rebuilding) return state;
      // The binding is null between retire and the reconstruction is completed, and the access control cannot be released based on this.
      if (event.prewarmSessionId === null) return state;
      if (event.prewarmSessionId === state.pendingFrom) return state;
      return { epoch: state.epoch, pendingFrom: null, rebuilding: false };
    case "rebuildTimeout":
      if (!state.rebuilding) return state;
      return { ...state, rebuilding: false };
  }
}

export interface DraftRuntimeRebuildGate {
  /** The warm-up session is being rebuilt; when true, sending must be prohibited, otherwise attachments will hang on the disappeared session. */
  rebuilding: boolean;
}

/**
 * The agent runtime (workspace-dispose) will be recycled due to reasons such as CUA Helper readiness and liveness recovery, and the draft state will be
 * Warm-up sessions that have not yet been persisted are flushed together. This hook increments draftRuntimeInvalidationVersion when the runtime is replaced.
 * Trigger a rebuild and give rebuilding=true in the rebuild window for sending gates.
 *
 * The replacement signal takes precedence over the unavailable of onRuntimeLifecycle: it arrives on the spot at dispose. onRuntimeRestart
 * It is only sent when the new agent process spawns, and the agent is started lazily - no one sends a request and it will not spawn, so the generation change notification
 * It never arrives, the warm-up session is never rebuilt, and the attachment is always stuck in the waitingSession and is not activated until the user manually clicks Send.
 * (The actual measured interval between production helper ready and rebuild is 2.3s/6.0s/26.3s, which is equal to the user click time).
 *
 * Formal session state (sessionId !== null) is not enabled: that path is taken care of by the CLI's cold-session-resume.
 */
export function useDraftRuntimeRebuildGate(params: {
  /** Only enabled in draft state (sessionId === null). */
  enabled: boolean;
  workspacePath: string;
  workspaceIdentity?: string;
  /** Current warm-up session id; a new non-null value indicates that the reconstruction is complete. */
  prewarmSessionId: string | null;
  onRuntimeRestart?: (listener: () => void) => () => void;
  /** Use it first when transport transport exposes runtime live state, instead of onRuntimeRestart. */
  onRuntimeLifecycle?: (listener: (state: "available" | "unavailable") => void) => () => void;
  timeoutMs?: number;
}): DraftRuntimeRebuildGate {
  const {
    enabled,
    onRuntimeLifecycle,
    onRuntimeRestart,
    prewarmSessionId,
    timeoutMs = DRAFT_RUNTIME_REBUILD_TIMEOUT_MS,
    workspaceIdentity,
    workspacePath,
  } = params;
  const [state, dispatch] = useReducer(
    reduceDraftRuntimeRebuildGate,
    DRAFT_RUNTIME_REBUILD_GATE_IDLE,
  );

  // enabled / prewarmSessionId go ref: If handleRuntimeRestart depends on them, every time the session id changes
  // Will unsubscribe and then resubscribe, and the transport will dispose upstream when the listeners are cleared - in that window
  // Arriving generation events will be discarded.
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const prewarmSessionIdRef = useRef(prewarmSessionId);
  prewarmSessionIdRef.current = prewarmSessionId;

  const handleRuntimeRestart = useCallback(() => {
    if (!enabledRef.current) return;
    dispatch({ prewarmSessionId: prewarmSessionIdRef.current, type: "runtimeRestart" });
    usePixCodeSessionStore.getState().invalidateDraftRuntime(workspacePath, workspaceIdentity);
  }, [workspaceIdentity, workspacePath]);

  useEffect(() => {
    // Choose one of the two subscriptions: Subscribing to both channels will cause the same update to be processed twice. It is useless to create a warm-up session and upload the attachment one more time.
    if (onRuntimeLifecycle) {
      return onRuntimeLifecycle((state) => {
        // available No need to process: reconstruction has been initiated by unavailable, access control release is handed over to prewarmSessionChanged.
        if (state === "unavailable") handleRuntimeRestart();
      });
    }
    if (!onRuntimeRestart) return;
    return onRuntimeRestart(handleRuntimeRestart);
  }, [handleRuntimeRestart, onRuntimeLifecycle, onRuntimeRestart]);

  useEffect(() => {
    dispatch({ prewarmSessionId, type: "prewarmSessionChanged" });
  }, [prewarmSessionId]);

  // Rely on epoch rather than rebuilding: rebuilding remains true when another generation is replaced during reconstruction.
  // Only epoch changes can restart the timer.
  useEffect(() => {
    if (!state.rebuilding) return;
    const timer = setTimeout(() => dispatch({ type: "rebuildTimeout" }), timeoutMs);
    return () => clearTimeout(timer);
  }, [state.epoch, state.rebuilding, timeoutMs]);

  return { rebuilding: state.rebuilding };
}
