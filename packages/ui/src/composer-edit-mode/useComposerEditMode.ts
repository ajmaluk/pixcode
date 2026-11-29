// Composer edit mode arrangement (docs/ui/composer-edit-mode.md): enter/cancel/end editing, queue item freeze lock,
// Failure determination and lock self-healing after refresh. The edited content is placed in an independent edit scope; the original draft remains in the original scope and is restored when switching back.
// Invalidation only looks at CLI projections (row.actions.canEdit, queue item and editLock) and does not use timers.
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type {
  AttachmentRef,
  CommandAck,
  ConversationRowTarget,
  ConversationSnapshot,
} from "@pixcode/shared/pixcode-protocol-v4";
import { createUuid, isHighspeedProviderId, type ConversationSelectionText } from "@pixcode/shared";
import {
  isConversationSelectionReference,
  setConversationSelectionReferenceScope,
} from "@/lib/conversationSelectionReference.js";
import { toast } from "@/components/ui/toast.js";
import { useConfirmDialogStore } from "@/store/confirmDialogStore.js";
import { TID_V4_COMPOSER_EDIT_SWITCH_DIALOG } from "@pixcode/shared/test-ids";
import { logger } from "@/logger.js";
import { parseConversationShareContext } from "@/lib/conversationShareContext.js";
import { v4QueuedCommandText } from "@/v4/slashCommands.js";
import { splitUserInputEpilogue } from "@/v4/ConversationUserInputEpilogue.js";
import { parseComposerPromptContexts } from "@/v4/composer/composerPromptContexts.js";
import { persistV4ComposerDraft, type V4ComposerDraft } from "@/v4/composer/composerDraftStore.js";
import {
  replaceComposerAttachmentsForScope,
  setComposerAttachmentPreviewUrlForScope,
} from "@/v4/composer/useComposerAttachments.js";
import type { ConversationAttachmentReadParams, ConversationTransport } from "@/v4/transport.js";
import { seedCodeCommentContextsForScope } from "@/v4/composer/useCodeCommentContexts.js";
import { seedWebElementContextsForScope } from "@/v4/composer/useWebElementContexts.js";
import { seedPptxElementReferencesForScope } from "@/v4/composer/usePptxElementReferences.js";
import { composerEditSessionKey } from "./contract.js";
import { ensureEditorIdentity, useEditorIdentity } from "./editorIdentity.js";
import type {
  ComposerEditInvalidReason,
  ComposerEditSession,
  ComposerEditTarget,
} from "./contract.js";
import {
  createComposerEditScopeId,
  getComposerEditSession,
  useComposerEditStore,
} from "./store.js";

type DispatchCommand = (
  type: "lockQueueItemEdit" | "releaseQueueItemEdit",
  payload: Record<string, unknown>,
  sessionId: string,
) => Promise<CommandAck>;

type DraftConfig = Pick<V4ComposerDraft, "mode" | "planEnabled" | "modelSelection">;

interface EditContent {
  inputKind: "sendText" | "sendGoalCommand";
  /** Original text with serialization context block; split into visible text and chip when loading. */
  text: string;
  attachments: readonly AttachmentRef[];
  conversationQuotes?: readonly ConversationSelectionText[];
  config: DraftConfig;
}

/** A local lock may have occurred in the lock ACK pre-projection: the self-healing logic in this window cannot release it as a legacy lock. */
const lockRequestsInFlight = new Set<string>();

/**
 * When editing a message, the toolbar loads the configuration when it was submitted (the last message has the same rule as the queued item, docs/ui/composer-edit-mode.md);
 * Missing fields for old messages/old queue items retain the current draft configuration. The old version used to persist the single-round Highspeed Provider into the input.
 * Loading the toolbar pollutes subsequent fallbacks, so the Highspeed model is not loaded.
 */
function submittedEditConfig(
  submitted: Pick<DraftConfig, "mode" | "planEnabled" | "modelSelection">,
  fallback: DraftConfig,
): DraftConfig {
  const modelSelection =
    submitted.modelSelection && !isHighspeedProviderId(submitted.modelSelection.providerId)
      ? submitted.modelSelection
      : undefined;
  return {
    mode: submitted.mode ?? fallback.mode,
    planEnabled: submitted.planEnabled ?? fallback.planEnabled,
    modelSelection: modelSelection ?? fallback.modelSelection,
  };
}

export interface ComposerEditMode {
  editSession: ComposerEditSession | undefined;
  invalidReason: ComposerEditInvalidReason | null;
  editorId: string;
  pendingLockQueueItemId: string | null;
  beginUserQueryEdit: (target: ConversationRowTarget) => Promise<void>;
  beginQueueItemEdit: (queueItemId: string) => Promise<void>;
  /** Cancel: Release the queue lock and switch back to the original scope; the original draft is restored with the scope. */
  cancelEdit: () => void;
  /** Edit submission is successful: the lock has been released by editQueueItem, and only the editing state ends. */
  finishEdit: () => void;
  releaseQueueItemEditLock: (queueItemId: string) => void;
  requestEditFocus: () => void;
}

// Preset operations are reused across renders, but cannot share scope with dispatch/releaseLock; otherwise the old command callback will still hold the old pane.
function createEnterEditScope({
  readAttachment,
  remoteSessionId,
  workspaceIdentity,
  workspaceKey,
  workspacePath,
}: {
  readAttachment?: ConversationTransport["attachmentRead"];
  remoteSessionId?: string;
  workspaceIdentity?: string;
  workspaceKey: string;
  workspacePath: string;
}) {
  return (
    targetSessionId: string,
    target: ComposerEditTarget,
    content: EditContent,
    extra?: Partial<ComposerEditSession>,
  ) => {
    const scopeId = createComposerEditScopeId(targetSessionId);
    const parsed = parseComposerPromptContexts(content.text, {
      workspacePath,
      workspaceIdentity,
    });
    const visibleText = parseConversationShareContext(parsed.visibleContent).visibleContent;
    persistV4ComposerDraft(workspacePath, workspaceIdentity, scopeId, {
      text: visibleText,
      ...content.config,
    });
    const attachmentItems = replaceComposerAttachmentsForScope(
      workspacePath,
      workspaceIdentity,
      scopeId,
      content.attachments,
    );
    // Bug root cause: session-owned attachment does not have a local objectUrl, the editing media card has neither thumbnails nor can the gallery be opened.
    // (VI06/VI07 Video Preview E2E). Read back according to the original sequence number consistent with the message line; the video has row target,
    // After deleting the previous attachment, the preview will still be read according to the original persistent serial number.
    if (readAttachment) {
      content.attachments.forEach((attachment, index) => {
        const isVideo = attachment.mime.startsWith("video/");
        if (!isVideo && !attachment.mime.startsWith("image/")) return;
        const item = attachmentItems[index];
        if (!item) return;
        void readAttachment({
          sessionId: targetSessionId,
          ref: attachment.previewRef ?? attachment.ref,
          ...(isVideo ? { mediaType: attachment.mime } : {}),
          ...(isVideo && target.kind === "userQuery"
            ? {
                target: { rowId: target.rowId, entityId: target.entityId },
                attachmentIndex: index,
              }
            : {}),
        })
          .then((result) => {
            const url =
              "url" in result
                ? result.url
                : URL.createObjectURL(
                    new Blob([Uint8Array.from(result.bytes)], { type: result.mediaType }),
                  );
            const applied = setComposerAttachmentPreviewUrlForScope(
              workspacePath,
              workspaceIdentity,
              scopeId,
              item.id,
              url,
            );
            if (!applied && !("url" in result)) URL.revokeObjectURL(url);
          })
          .catch((error: unknown) =>
            logger.warn("[v4-composer-edit] Failed to read edit attachment preview", error),
          );
      });
    }
    seedCodeCommentContextsForScope(`${workspaceKey}\0${scopeId}`, parsed.codeComments);
    seedWebElementContextsForScope(workspacePath, workspaceIdentity, scopeId, parsed.webElements);
    seedPptxElementReferencesForScope(
      { workspacePath, workspaceIdentity, remoteSessionId },
      scopeId,
      parsed.pptxElements,
    );
    // Session references are loaded as composer's reference chip and brought back as structured quotes on commit.
    // Bug root cause: once read-only structured conversationQuotes; the `# userselect:` block-form reference at the end of the text was
    // parseComposerPromptContexts is directly lost after being stripped from the visible body (AL attachment layout E2E editing state is missing one chip).
    // Consistent with the original inline editor: use it if there are structured quotes, otherwise use quotes parsed from the text.
    const selections = content.conversationQuotes ?? parsed.conversationSelections;
    setConversationSelectionReferenceScope(
      scopeId,
      workspaceKey,
      selections.map((quote) =>
        isConversationSelectionReference(quote)
          ? quote
          : {
              ...quote,
              id: createUuid(),
              sourceSessionId: targetSessionId,
              sourceRowId: target.kind === "userQuery" ? target.rowId : 0,
              contentType: "user" as const,
            },
      ),
    );
    useComposerEditStore.getState().begin(composerEditSessionKey(workspaceKey, targetSessionId), {
      target,
      scopeId,
      inputKind: content.inputKind,
      loadedText: visibleText,
      lockConfirmed: false,
      ...extra,
    });
  };
}

// Bug reason: The projection effect shares the lexical scope with the long-term reused edit callback, and the old callback will retain the entire history.
// The independent scope is only responsible for this round of projection verification and lock synchronization; event processing still reads the current projection through snapshotRef.
function useComposerEditProjection({
  snapshot,
  sessionId,
  workspaceKey,
  sessionKey,
  editSession,
  editorId,
  editorIdentityConfirmed,
  releaseLock,
}: {
  snapshot: ConversationSnapshot | null;
  sessionId: string | null;
  workspaceKey: string;
  sessionKey: string | null;
  editSession: ComposerEditSession | undefined;
  editorId: string;
  editorIdentityConfirmed: boolean;
  releaseLock: (sessionId: string, queueItemId: string) => Promise<boolean>;
}): ComposerEditInvalidReason | null {
  // Invalidation only depends on the projection: the last message is no longer editable, the queue item no longer exists, or the lock no longer belongs to this editor.
  const invalidReason = useMemo<ComposerEditInvalidReason | null>(() => {
    if (!editSession || !snapshot || snapshot.sessionId !== sessionId) return null;
    const target = editSession.target;
    if (target.kind === "userQuery") {
      const row = snapshot.rows.window.find((candidate) => candidate.rowId === target.rowId);
      return row && row.kind === "userInput" && row.actions?.canEdit ? null : "notLatest";
    }
    const item = snapshot.queue.items.find(
      (candidate) => candidate.queueItemId === target.queueItemId,
    );
    if (!item) return "queueItemRemoved";
    if (editSession.lockConfirmed && item.editLock?.editorId !== editorId) return "editLockLost";
    return null;
  }, [editSession, editorId, sessionId, snapshot]);

  useEffect(() => {
    if (!editSession || editSession.lockConfirmed || !sessionKey || !snapshot) return;
    const target = editSession.target;
    if (target.kind !== "queueItem") return;
    const item = snapshot.queue.items.find(
      (candidate) => candidate.queueItemId === target.queueItemId,
    );
    if (item?.editLock?.editorId === editorId) {
      useComposerEditStore.getState().update(sessionKey, { lockConfirmed: true });
    }
  }, [editSession, editorId, sessionKey, snapshot]);

  // After refreshing or restarting: The lock belonging to this editor in the projection does not have a corresponding editing state, indicating that the initiating end has lost editing and will be released immediately.
  // The root cause of the bug: once the item was permanently marked as processed when the release was issued, and the item was not retried after the release failed (disconnection, non-accepted ACK).
  // The leader of the team remains frozen. The mark only represents "in progress or confirmed release". If it fails, it will be cleared and will be tried again at the next projection update.
  // Before the release is completed, this line displays the "Release" entry (ConversationQueuePanel), and the user can also handle it manually.
  const releasedOrphanLocksRef = useRef(new Set<string>());
  useEffect(() => {
    if (!editorIdentityConfirmed) return;
    if (!sessionId || !snapshot || snapshot.sessionId !== sessionId) return;
    for (const item of snapshot.queue.items) {
      if (item.editLock?.editorId !== editorId) continue;
      if (lockRequestsInFlight.has(item.queueItemId)) continue;
      const active = getComposerEditSession(composerEditSessionKey(workspaceKey, sessionId));
      if (active?.target.kind === "queueItem" && active.target.queueItemId === item.queueItemId) {
        continue;
      }
      if (releasedOrphanLocksRef.current.has(item.queueItemId)) continue;
      releasedOrphanLocksRef.current.add(item.queueItemId);
      logger.info("[v4-composer-edit] Release the queue edit lock left behind by this editor", {
        queueItemId: item.queueItemId,
        sessionId,
      });
      const queueItemId = item.queueItemId;
      void releaseLock(sessionId, queueItemId).then((released) => {
        if (!released) releasedOrphanLocksRef.current.delete(queueItemId);
      });
    }
  }, [editorId, editorIdentityConfirmed, releaseLock, sessionId, snapshot, workspaceKey]);

  return invalidReason;
}

export function useComposerEditMode(params: {
  sessionId: string | null;
  workspacePath: string;
  workspaceIdentity?: string;
  workspaceKey: string;
  remoteSessionId?: string;
  snapshot: ConversationSnapshot | null;
  snapshotRef: RefObject<ConversationSnapshot | null>;
  composerDraftStateRef: RefObject<{ hasContent: boolean; busy: boolean }>;
  composerTextRef: RefObject<string>;
  readCurrentDraftConfig: () => DraftConfig;
  /** Read back the sent attachments for thumbnails and previews of the editing media card; default when the runtime is not ready. */
  readAttachment?: (
    params: ConversationAttachmentReadParams,
  ) => ReturnType<ConversationTransport["attachmentRead"]>;
  dispatchCommand: DispatchCommand;
  intl: { formatMessage: (descriptor: { id: string }) => string };
}): ComposerEditMode {
  const {
    sessionId,
    workspacePath,
    workspaceIdentity,
    workspaceKey,
    remoteSessionId,
    snapshot,
    snapshotRef,
    composerDraftStateRef,
    composerTextRef,
    readCurrentDraftConfig,
    readAttachment,
    dispatchCommand,
    intl,
  } = params;
  const { editorId, confirmed: editorIdentityConfirmed } = useEditorIdentity();
  const sessionKey = sessionId ? composerEditSessionKey(workspaceKey, sessionId) : null;
  const editSession = useComposerEditStore((state) =>
    sessionKey ? state.sessions[sessionKey] : undefined,
  );
  const [pendingLockQueueItemId, setPendingLockQueueItemId] = useState<string | null>(null);
  const bindingRef = useRef({ sessionId, workspaceKey });
  bindingRef.current = { sessionId, workspaceKey };

  /** Release the edit lock; return whether the release has been confirmed (accepted/noop), so that the legacy lock can self-heal to determine whether it needs to be retried. */
  const releaseLock = useCallback(
    (targetSessionId: string, queueItemId: string): Promise<boolean> =>
      dispatchCommand("releaseQueueItemEdit", { queueItemId }, targetSessionId)
        .then((ack) => {
          if (ack.status === "accepted" || ack.status === "noop") return true;
          logger.warn(
            `[v4-composer-edit] Failed to release edit lock: ${ack.status} ${ack.reasonCode ?? ""}`,
          );
          return false;
        })
        .catch((error: unknown) => {
          logger.warn("[v4-composer-edit] Failed to release edit lock", error);
          return false;
        }),
    [dispatchCommand],
  );

  const enterEditScope = useMemo(
    () =>
      createEnterEditScope({
        readAttachment,
        remoteSessionId,
        workspaceIdentity,
        workspaceKey,
        workspacePath,
      }),
    [readAttachment, remoteSessionId, workspaceIdentity, workspaceKey, workspacePath],
  );

  /**
   * The target has been switched in the editing state: the editing content has not been changed and the target is switched directly (the queued message releases the old lock first), and the changes are confirmed first.
   * What is temporarily saved is always the original draft before entering the editing state: the original scope has never been rewritten by the editing state.
   */
  const runWithSwitchGuard = useCallback(
    (action: () => void) => {
      const current = sessionKey ? getComposerEditSession(sessionKey) : undefined;
      if (!current) {
        action();
        return;
      }
      const dirty = (composerTextRef.current ?? "").trim() !== current.loadedText.trim();
      if (!dirty) {
        action();
        return;
      }
      void useConfirmDialogStore
        .getState()
        .requestConfirmation({
          testId: TID_V4_COMPOSER_EDIT_SWITCH_DIALOG,
          intent: "composer-edit-switch",
          title: intl.formatMessage({ id: "chat.composerEdit.switchTitle" }),
          description: intl.formatMessage({ id: "chat.composerEdit.switchDescription" }),
          confirmLabel: intl.formatMessage({ id: "chat.composerEdit.switchConfirm" }),
          confirmVariant: "destructive",
        })
        .then((confirmed) => {
          if (confirmed) action();
        });
    },
    [composerTextRef, intl, sessionKey],
  );

  const releaseCurrentQueueLock = useCallback(() => {
    if (!sessionKey || !sessionId) return;
    const current = getComposerEditSession(sessionKey);
    if (current?.target.kind === "queueItem")
      void releaseLock(sessionId, current.target.queueItemId);
  }, [releaseLock, sessionId, sessionKey]);

  const busyGuard = useCallback((): boolean => {
    if (!composerDraftStateRef.current?.busy) return false;
    toast(intl.formatMessage({ id: "chat.composerEdit.busy" }));
    return true;
  }, [composerDraftStateRef, intl]);

  const beginUserQueryEdit = useCallback(
    async (target: ConversationRowTarget) => {
      if (!sessionId || busyGuard()) return;
      const current = snapshotRef.current;
      const row = current?.rows.window.find((candidate) => candidate.rowId === target.rowId);
      if (!row || row.kind !== "userInput" || !row.actions?.canEdit || !row.entityId) return;
      const entityId = row.entityId;
      const { body } = splitUserInputEpilogue(row.text, row.epilogueStart);
      runWithSwitchGuard(() => {
        releaseCurrentQueueLock();
        enterEditScope(
          sessionId,
          { kind: "userQuery", rowId: row.rowId, entityId },
          {
            inputKind: "sendText",
            text: body,
            attachments: row.attachments ?? [],
            conversationQuotes: row.conversationQuotes,
            // Load the configuration when the message is submitted; it can be changed in the editing state and carried with editUserQuery when submitting.
            config: submittedEditConfig(row, readCurrentDraftConfig()),
          },
        );
      });
    },
    [
      busyGuard,
      enterEditScope,
      readCurrentDraftConfig,
      releaseCurrentQueueLock,
      runWithSwitchGuard,
      sessionId,
      snapshotRef,
    ],
  );

  const beginQueueItemEdit = useCallback(
    async (queueItemId: string) => {
      if (!sessionId || pendingLockQueueItemId || busyGuard()) return;
      const current = snapshotRef.current;
      const item = current?.queue.items.find((candidate) => candidate.queueItemId === queueItemId);
      if (!item || item.kind === "compact") return;
      const proceed = async () => {
        setPendingLockQueueItemId(queueItemId);
        lockRequestsInFlight.add(queueItemId);
        try {
          // No locking before identity confirmation: The copied Web tab will have a new ID upon confirmation.
          const confirmedEditorId = await ensureEditorIdentity();
          const ack = await dispatchCommand(
            "lockQueueItemEdit",
            { queueItemId, editorId: confirmedEditorId },
            sessionId,
          );
          if (ack.status !== "accepted" && ack.status !== "duplicate") {
            const reason =
              ack.reasonCode === "guard.queueItemReserved"
                ? "reserved"
                : ack.reasonCode === "guard.queueItemEditLocked"
                  ? "locked"
                  : "generic";
            toast(intl.formatMessage({ id: `chat.composerEdit.lockFailed.${reason}` }));
            return;
          }
          const binding = bindingRef.current;
          if (binding.sessionId !== sessionId || binding.workspaceKey !== workspaceKey) {
            // The pane has been cut before ACK returns: the content of the old session cannot be written to the new composer, and the lock must be returned immediately.
            void releaseLock(sessionId, queueItemId);
            return;
          }
          const latest = snapshotRef.current?.queue.items.find(
            (candidate) => candidate.queueItemId === queueItemId,
          );
          const source = latest ?? item;
          enterEditScope(
            sessionId,
            { kind: "queueItem", queueItemId },
            {
              inputKind: source.kind === "sendGoalCommand" ? "sendGoalCommand" : "sendText",
              text: v4QueuedCommandText(
                source.kind === "sendGoalCommand" ? "sendGoalCommand" : "sendText",
                source.text,
              ),
              attachments: source.attachments,
              conversationQuotes: source.conversationQuotes,
              config: submittedEditConfig(source, readCurrentDraftConfig()),
            },
            {
              lockConfirmed: latest?.editLock?.editorId === editorId,
            },
          );
        } catch (error) {
          logger.warn("[v4-composer-edit] Failed to freeze queue items", error);
          toast(intl.formatMessage({ id: "chat.composerEdit.lockFailed.generic" }));
        } finally {
          lockRequestsInFlight.delete(queueItemId);
          setPendingLockQueueItemId(null);
        }
      };
      runWithSwitchGuard(() => {
        releaseCurrentQueueLock();
        void proceed();
      });
    },
    [
      busyGuard,
      dispatchCommand,
      editorId,
      enterEditScope,
      intl,
      pendingLockQueueItemId,
      readCurrentDraftConfig,
      releaseCurrentQueueLock,
      releaseLock,
      runWithSwitchGuard,
      sessionId,
      snapshotRef,
      workspaceKey,
    ],
  );

  const endEdit = useCallback(
    (releaseQueueLock: boolean) => {
      if (!sessionKey) return;
      const current = getComposerEditSession(sessionKey);
      if (!current) return;
      if (releaseQueueLock && sessionId && current.target.kind === "queueItem") {
        void releaseLock(sessionId, current.target.queueItemId);
      }
      useComposerEditStore.getState().end(sessionKey);
    },
    [releaseLock, sessionId, sessionKey],
  );
  // Cancel without submitting: When composer leaves the edit scope, the attachments in it are cleaned according to the unsent rules, and the original draft attachments are not affected.
  const cancelEdit = useCallback(() => endEdit(true), [endEdit]);
  const finishEdit = useCallback(() => endEdit(false), [endEdit]);

  const invalidReason = useComposerEditProjection({
    snapshot,
    sessionId,
    workspaceKey,
    sessionKey,
    editSession,
    editorId,
    editorIdentityConfirmed,
    releaseLock,
  });

  const releaseQueueItemEditLock = useCallback(
    (queueItemId: string) => {
      if (!sessionId) return;
      void releaseLock(sessionId, queueItemId);
    },
    [releaseLock, sessionId],
  );
  const requestEditFocus = useCallback(() => {
    if (sessionKey) useComposerEditStore.getState().requestFocus(sessionKey);
  }, [sessionKey]);

  return {
    editSession,
    invalidReason,
    editorId,
    pendingLockQueueItemId,
    beginUserQueryEdit,
    beginQueueItemEdit,
    cancelEdit,
    finishEdit,
    releaseQueueItemEditLock,
    requestEditFocus,
  };
}
