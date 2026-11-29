// composer-edit-mode contract (docs/ui/composer-edit-mode.md): the target of edit mode, failure reasons and edit scope rules.
// Edit the last message and the queued message both reuse the bottom composer: the edited content is placed in an independent edit scope, and the original draft remains in the original
// The scope does not move, so after cancellation, submission success or failure, you only need to switch back to the original scope to fully restore without saving a snapshot.
import type { V4ConversationFileRewindPreviewResult } from "@pixcode/shared/pixcode-protocol-v4";

/** The draft of edit scope only remains in memory: the editing content is not written to localStorage, and only the original draft is restored after refreshing. */
export const COMPOSER_EDIT_SCOPE_MARKER = "::composer-edit:";

export function isComposerEditScopeId(scopeId: string): boolean {
  return scopeId.includes(COMPOSER_EDIT_SCOPE_MARKER);
}

export function composerEditSessionKey(workspaceKey: string, sessionId: string): string {
  return `${workspaceKey}\0${sessionId}`;
}

export type ComposerEditTarget =
  | { kind: "userQuery"; rowId: number; entityId: string }
  | { kind: "queueItem"; queueItemId: string };

export type ComposerEditInvalidReason = "notLatest" | "queueItemRemoved" | "editLockLost";

export interface ComposerEditWorkspaceRewind {
  enabled: boolean;
  reason: string;
}

export interface ComposerEditSession {
  target: ComposerEditTarget;
  /** The edit scope used in this edit (createComposerEditScopeId). */
  scopeId: string;
  inputKind: "sendText" | "sendGoalCommand";
  /** Load the text in the editing state; compare it with the current text to determine whether there are unsaved changes. */
  loadedText: string;
  /** The projection has shown the lock of this editor; the previous lock was missing because the delta had not arrived and could not be considered to be released. */
  lockConfirmed: boolean;
  /** Availability of "Conversation + File Reset" reported by the target user row; the status bar is rendered according to it. */
  workspaceRewind?: ComposerEditWorkspaceRewind;
  /** Preview when "Dialogue + File Reset" encounters a file conflict, and the status bar opens the conflict dialog box. */
  conflictPreview?: V4ConversationFileRewindPreviewResult;
  /** Each click increases the placeholder; composer focuses on the input box after subscribing. */
  focusRequest: number;
}
