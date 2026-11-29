import { useSyncExternalStore } from "react";
import { toast } from "@/components/ui/toast.js";
import {
  getConversationSelectionReferenceScope,
  getSentConversationSelections,
  removeConversationSelectionReferenceFromScope,
  restoreConversationSelectionReferenceInScope,
  subscribeConversationSelectionReferenceScopes,
} from "@/lib/conversationSelectionReference.js";

/** Undo window: It can be undone within 6 seconds after deletion, and the remaining numbers will be automatically filled and restored after deletion. */
export const ANNOTATION_UNDO_MS = 6000;

/**
 * Delete the entire comment and provide undo entry. The text editing floating layer is shared with the composer annotation list.
 * Both places are directly written to use domain storage, and chip and text tags are subscribed to maintain the same data.
 */
export function deleteConversationAnnotationWithUndo(options: {
  sessionId: string | null;
  workspaceKey: string;
  draftScopeKey?: string;
  id: string;
  formatMessage: (id: string) => string;
}): void {
  const { sessionId, workspaceKey, draftScopeKey, id, formatMessage } = options;
  const removed = removeConversationSelectionReferenceFromScope(
    sessionId,
    workspaceKey,
    id,
    draftScopeKey,
  );
  if (!removed) return;
  // Only the notice variant (info/warning/success) renders the action button; the default variant silently discards "undo".
  toast(formatMessage("chat.selections.commentDeleted"), {
    variant: "info",
    durationMs: ANNOTATION_UNDO_MS,
    actionLabel: formatMessage("chat.selections.commentUndo"),
    dedupeKey: `conversation-annotation-delete:${workspaceKey}:${sessionId ?? ""}:${id}`,
    onAction: () => {
      if (
        !restoreConversationSelectionReferenceInScope(
          sessionId,
          workspaceKey,
          removed,
          draftScopeKey,
        )
      ) {
        toast(formatMessage("chat.selections.limit.count"), { variant: "warning" });
      }
    },
  });
}

/** The timeline reads the comments and sent comments in the main composer scope; the array reference in the storage is stable and can be directly taken as a snapshot. */
export function useConversationAnnotationScope(sessionId: string, workspaceKey: string) {
  const references = useSyncExternalStore(subscribeConversationSelectionReferenceScopes, () =>
    getConversationSelectionReferenceScope(sessionId, workspaceKey),
  );
  const sent = useSyncExternalStore(subscribeConversationSelectionReferenceScopes, () =>
    getSentConversationSelections(sessionId, workspaceKey),
  );
  return { references, sent };
}
