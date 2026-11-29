// Local persistence of pane ↔ session binding (pane binding belongs to the local UI state of the Layout layer).
// Motivation: The old link relies on useTaskRestore (deleted)
// Restore the selected task; after the renderer is refreshed under v4, the zustand selection state is reset to zero. If it is not persisted, the refresh will cause the user to
// Kick back the draft pane and the output session "disappears". The CLI/host process continues to run when the renderer refreshes,
// After restoring the selection state, pane resubscribes to get the snapshot+continuation.
// Renderer reload or TabStore-tagged launch-activated tabs are recoverable; explicit workspace-only entries remain in draft.
import { useCallback, useEffect, useRef } from "react";
import { useWorkspaceServicesResolution } from "@/hooks/useWorkspaceServices.js";
import { logger } from "@/logger.js";
import { isRendererReloadNavigation } from "@/lib/rendererNavigation.js";

const STORAGE_PREFIX = "pixcode-v4-last-session:v1:";

function storageKey(workspaceKey: string): string {
  return `${STORAGE_PREFIX}${workspaceKey}`;
}

export function readPersistedPaneSession(workspaceKey: string): string | null {
  try {
    return localStorage.getItem(storageKey(workspaceKey));
  } catch {
    return null;
  }
}

export function persistPaneSession(workspaceKey: string, sessionId: string | null): void {
  try {
    if (sessionId) {
      localStorage.setItem(storageKey(workspaceKey), sessionId);
    } else {
      localStorage.removeItem(storageKey(workspaceKey));
    }
  } catch {
    // No storage environment (test/stealth) silent downgrade: refresh recovery is not available, but does not affect normal sessions.
  }
}

/** The query always follows the current attachment; the query entry is not exposed when the remote end is not ready. */
export function useRemotePaneSessionLookup(
  workspacePath: string,
  workspaceIdentity?: string,
  remoteSessionId?: string,
) {
  const resolution = useWorkspaceServicesResolution(
    workspacePath,
    remoteSessionId ?? null,
    workspaceIdentity ?? null,
  );
  const lookup = useCallback(
    async (taskId: string) => {
      const meta = await resolution.services.pixcodeTaskService.getTaskMeta({
        workspacePath,
        workspaceIdentity,
        taskId,
      });
      return meta !== null;
    },
    [resolution.services, workspacePath, workspaceIdentity],
  );
  return resolution.connectionKind === "remote-ready" ? lookup : undefined;
}

export interface UsePaneSessionPersistenceParams {
  workspaceKey: string;
  activeSessionId: string | null;
  /** The explicit user intent generation of startDraft; when greater than 0, null indicates a draft, not to be restored. */
  draftFocusVersion: number;
  /** Mobile /remote does not consume desktop pane's local recovery state. */
  enabled?: boolean;
  /** TabStore restored startup activation tab; not used to explicitly open projects or mobile portals. */
  restoreOnStartup?: boolean;
  /** Recovery entrance: the same selection path as when the user clicks on the task list, ensuring that the side effects (read cleaning, etc.) are consistent. */
  selectSession: (sessionId: string) => void;
  /** Only the remote end that has hung back provides authoritative query; it will not be transmitted when it is not ready, and local fallback is prohibited. */
  lookupSession?: (sessionId: string) => Promise<boolean>;
  onSessionMissing?: () => void;
}

export function shouldRestorePersistedPaneSession(params: {
  activeSessionId: string | null;
  draftFocusVersion: number;
  enabled: boolean;
  rendererReload: boolean;
  restoreOnStartup?: boolean;
}): boolean {
  return (
    params.enabled &&
    (params.rendererReload || params.restoreOnStartup === true) &&
    params.activeSessionId === null &&
    params.draftFocusVersion === 0
  );
}

/**
 * The last bound session is restored when mounting; thereafter, selective state writing/clearing follows.
 * Only restored once per workspaceKey when first mounted - user explicitly returns to draft (new task)
 * It is a selection change, which will clear the persistence key and will not be repeatedly pulled back to the old session.
 */
export function usePaneSessionPersistence({
  workspaceKey,
  activeSessionId,
  draftFocusVersion,
  enabled = true,
  restoreOnStartup = false,
  selectSession,
  lookupSession,
  onSessionMissing,
}: UsePaneSessionPersistenceParams): void {
  const restoredKeysRef = useRef<Set<string>>(new Set());
  // Only the first workspace consumption startup selection is allowed; switching projects while waiting for hangback is a new user intent.
  const startupRestoreAvailableRef = useRef(true);
  const pendingRestoreRef = useRef<{
    workspaceKey: string;
    sessionId: string;
  } | null>(null);
  const selectSessionRef = useRef(selectSession);
  selectSessionRef.current = selectSession;
  const onSessionMissingRef = useRef(onSessionMissing);
  onSessionMissingRef.current = onSessionMissing;

  const lastLookupRef = useRef<{
    workspaceKey: string;
    lookupSession: typeof lookupSession;
  } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const attachmentChanged =
      lastLookupRef.current?.workspaceKey !== workspaceKey ||
      lastLookupRef.current?.lookupSession !== lookupSession;
    lastLookupRef.current = { workspaceKey, lookupSession };
    const restoringSession = pendingRestoreRef.current;
    // New task ACK is asynchronously dropped before task-index; only the existing selections at the moment of startup recovery or hangback can be verified.
    // Normal selection/new creation within a stable attachment cannot be returned to draft due to temporary empty checking.
    const restoringSelection =
      restoringSession?.workspaceKey === workspaceKey &&
      restoringSession.sessionId === activeSessionId;
    if (!lookupSession || !activeSessionId || (!attachmentChanged && !restoringSelection)) return;
    let cancelled = false;
    void lookupSession(activeSessionId)
      .then((exists) => {
        // After switching projects, sessions, drafts, or attachments, the old query does not have permission to clear new selections.
        if (cancelled || exists) return;
        pendingRestoreRef.current = null;
        persistPaneSession(workspaceKey, null);
        onSessionMissingRef.current?.();
      })
      .catch((error: unknown) => {
        // Disconnection and timeout do not mean that the task has been deleted; the retained target is handed over to the original connection recovery process.
        if (!cancelled)
          logger.warn("[usePaneSessionPersistence] Verification failed to restore session", {
            workspaceKey,
            error,
          });
      });
    return () => {
      cancelled = true;
    };
  }, [activeSessionId, draftFocusVersion, enabled, lookupSession, workspaceKey]);

  useEffect(() => {
    if (!enabled) return;
    if (restoredKeysRef.current.has(workspaceKey)) return;
    restoredKeysRef.current.add(workspaceKey);
    const startupRestoreAvailable = startupRestoreAvailableRef.current;
    startupRestoreAvailableRef.current = false;
    if (
      !shouldRestorePersistedPaneSession({
        activeSessionId,
        draftFocusVersion,
        enabled,
        rendererReload: startupRestoreAvailable && isRendererReloadNavigation(),
        restoreOnStartup: startupRestoreAvailable && restoreOnStartup,
      })
    ) {
      // Explicit workspace-only or new task intents cannot be overridden by session selections left over from the previous run.
      if (activeSessionId === null) {
        persistPaneSession(workspaceKey, null);
      }
      return;
    }
    const stored = readPersistedPaneSession(workspaceKey);
    if (stored) {
      pendingRestoreRef.current = { workspaceKey, sessionId: stored };
      selectSessionRef.current(stored);
    }
    // activeSessionId/draftFocusVersion deliberately does not enter dependencies: recovery only looks at the moment when workspace is first mounted.
    // Subsequent explicit new creation and selection changes have the following persistence effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, restoreOnStartup, workspaceKey]);

  useEffect(() => {
    if (!enabled) return;
    // Do not write the initial null before the recovery is completed (the value to be restored will be overwritten).
    if (!restoredKeysRef.current.has(workspaceKey)) return;
    const pendingRestore = pendingRestoreRef.current;
    if (pendingRestore?.workspaceKey === workspaceKey) {
      if (activeSessionId === null) {
        return;
      }
      // The recovery effect and the persistent effect belong to the same commit, and the closure of the latter is still possible
      // Read null before recovery. Wait until the selection state is truly backfilled before allowing writing to avoid deleting the reload recovery key first.
      pendingRestoreRef.current = null;
    }
    persistPaneSession(workspaceKey, activeSessionId);
  }, [activeSessionId, enabled, workspaceKey]);
}
