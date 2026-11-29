import { useCallback, useEffect, useRef, useState } from "react";
import {
  clearConversationSelectionReferenceLimitReason,
  getConversationSelectionReferenceScope,
  getConversationSelectionReferenceLimitReason,
  getConversationSelectionAddEventName,
  isConversationSelectionAddEvent,
  subscribeConversationSelectionReferenceScopes,
  retainSelectionCommentsWithLiveSource,
  setConversationSelectionReferenceScope,
  type ConversationSelectionLimitReason,
  type ConversationSelectionReference,
} from "@/lib/conversationSelectionReference.js";

export function useConversationSelectionReferences(options: {
  sessionId: string | null;
  workspaceKey: string;
  draftScopeKey?: string;
  /** Authoritative rows for the current session; when provided, commented comments for the rows deleted from rewind will be removed synchronously. */
  liveSourceRows?: Parameters<typeof retainSelectionCommentsWithLiveSource>[2] | null;
}) {
  const [references, setReferencesState] = useState<readonly ConversationSelectionReference[]>(() =>
    getConversationSelectionReferenceScope(
      options.sessionId,
      options.workspaceKey,
      options.draftScopeKey,
    ),
  );
  const [limitReason, setLimitReason] = useState<ConversationSelectionLimitReason | null>(() =>
    getConversationSelectionReferenceLimitReason(
      options.sessionId,
      options.workspaceKey,
      options.draftScopeKey,
    ),
  );

  useEffect(() => {
    setReferencesState(
      getConversationSelectionReferenceScope(
        options.sessionId,
        options.workspaceKey,
        options.draftScopeKey,
      ),
    );
    setLimitReason(
      getConversationSelectionReferenceLimitReason(
        options.sessionId,
        options.workspaceKey,
        options.draftScopeKey,
      ),
    );
  }, [options.sessionId, options.workspaceKey, options.draftScopeKey]);

  const setReferences = useCallback(
    (
      update:
        | readonly ConversationSelectionReference[]
        | ((
            current: readonly ConversationSelectionReference[],
          ) => readonly ConversationSelectionReference[]),
    ) => {
      setReferencesState((current) => {
        const next = typeof update === "function" ? update(current) : update;
        setConversationSelectionReferenceScope(
          options.sessionId,
          options.workspaceKey,
          next,
          options.draftScopeKey,
        );
        return next;
      });
    },
    [options.sessionId, options.workspaceKey, options.draftScopeKey],
  );

  useEffect(() => {
    const handleAdd = (event: Event) => {
      if (!isConversationSelectionAddEvent(event)) return;
      if (
        event.detail.targetSessionId !== options.sessionId ||
        event.detail.workspaceKey !== options.workspaceKey ||
        (options.sessionId === null && event.detail.draftScopeKey !== options.draftScopeKey)
      ) {
        return;
      }
      setReferencesState(
        getConversationSelectionReferenceScope(
          options.sessionId,
          options.workspaceKey,
          options.draftScopeKey,
        ),
      );
      setLimitReason(
        getConversationSelectionReferenceLimitReason(
          options.sessionId,
          options.workspaceKey,
          options.draftScopeKey,
        ),
      );
    };
    window.addEventListener(getConversationSelectionAddEventName(), handleAdd);
    return () => window.removeEventListener(getConversationSelectionAddEventName(), handleAdd);
  }, [options.sessionId, options.workspaceKey, options.draftScopeKey]);

  const liveSourceRowsRef = useRef(options.liveSourceRows);
  liveSourceRowsRef.current = options.liveSourceRows;

  // Text comment tags can also edit/delete comments (directly written in domain storage) without going through setReferences.
  // You must subscribe to storage changes in order for chip and body tags to maintain the same data.
  useEffect(
    () =>
      subscribeConversationSelectionReferenceScopes(() => {
        const latest = getConversationSelectionReferenceScope(
          options.sessionId,
          options.workspaceKey,
          options.draftScopeKey,
        );
        // Undoing the deletion will put the comment back as it is; if the source line has been deleted during rewind, the comment with the comment cannot be revived.
        // When the rows remain unchanged, the pruning effect below will not be re-run, so the latest rows will be pruned when the changes are stored.
        const rows = liveSourceRowsRef.current;
        if (options.sessionId && rows) {
          const pruned = retainSelectionCommentsWithLiveSource(latest, options.sessionId, rows);
          if (pruned !== latest) {
            setConversationSelectionReferenceScope(
              options.sessionId,
              options.workspaceKey,
              pruned,
              options.draftScopeKey,
            );
            return;
          }
        }
        setReferencesState((current) =>
          current === latest || (current.length === 0 && latest.length === 0) ? current : latest,
        );
      }),
    [options.sessionId, options.workspaceKey, options.draftScopeKey],
  );

  const { sessionId, workspaceKey, draftScopeKey, liveSourceRows } = options;
  useEffect(() => {
    if (!sessionId || !liveSourceRows) return;
    const current = getConversationSelectionReferenceScope(sessionId, workspaceKey, draftScopeKey);
    const next = retainSelectionCommentsWithLiveSource(current, sessionId, liveSourceRows);
    // Each streaming delta of rows will change the reference; only write it back when the annotation is really deleted to avoid clearing the over-limit prompt.
    if (next !== current) setReferences(next);
  }, [sessionId, workspaceKey, draftScopeKey, liveSourceRows, setReferences]);

  const removeReference = useCallback(
    (id: string) => {
      setReferences((current) => current.filter((reference) => reference.id !== id));
      setLimitReason(null);
    },
    [setReferences],
  );
  const clearReferences = useCallback(() => {
    setReferences([]);
    setLimitReason(null);
  }, [setReferences]);
  const dismissLimitReason = useCallback(() => {
    clearConversationSelectionReferenceLimitReason(
      options.sessionId,
      options.workspaceKey,
      options.draftScopeKey,
    );
    setLimitReason(null);
  }, [options.sessionId, options.workspaceKey, options.draftScopeKey]);

  return {
    references,
    limitReason,
    dismissLimitReason,
    removeReference,
    clearReferences,
  };
}
