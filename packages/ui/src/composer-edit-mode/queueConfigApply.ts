// Apply the new model/mode to other queued messages after editing and submission (docs/ui/composer-edit-mode.md "Apply to other queued messages after submission").
// Candidates and fields to be taken are only derived from the current projection; when the pop-up window is confirmed, it is recalculated according to the current projection, and the list when the pop-up window is opened is not cached.
import { useCallback, useEffect, useRef } from "react";
import {
  isHighspeedProviderId,
  PIXCODE_AGENT_PROVIDER,
  type ModelSelection,
} from "@pixcode/shared";
import type { CommandAck, QueueItem, SubmissionMode } from "@pixcode/shared/pixcode-protocol-v4";
import { TID_V4_COMPOSER_EDIT_APPLY_QUEUE_DIALOG } from "@pixcode/shared/test-ids";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { toast } from "@/components/ui/toast.js";
import { useConfirmDialogStore } from "@/store/confirmDialogStore.js";
import { getModeOptionLabelMessageId } from "@/chat-input-toolbar/display.js";
import { thoughtLevelLabelId } from "@/chat-input-toolbar/thoughtLevelLabels.js";
import { logger } from "@/logger.js";

export interface QueueConfigApplySubmission {
  modelSelection?: ModelSelection;
  mode?: SubmissionMode;
}

export interface QueueConfigApplyPlan {
  queueItemIds: string[];
  modelSelection?: ModelSelection;
  mode?: SubmissionMode;
}

function sameModelSelection(a: ModelSelection | undefined, b: ModelSelection): boolean {
  return (
    a?.providerId === b.providerId &&
    a.modelId === b.modelId &&
    a.options?.reasoningLevel === b.options?.reasoningLevel
  );
}

/**
 * Candidates: still waiting (queued), no edit lock, non-compact, not an item being edited this time. Only take fields that are different from the candidate;
 * All are the same and return null (no prompt). Highspeed is a single-wheel accelerator card and is not a model that is queued.
 */
export function planQueueConfigApply(
  items: readonly QueueItem[],
  submitted: QueueConfigApplySubmission,
  excludeQueueItemId?: string,
): QueueConfigApplyPlan | null {
  const eligible = items.filter(
    (item) =>
      item.queueItemId !== excludeQueueItemId &&
      item.dispatch.state === "queued" &&
      !item.editLock &&
      item.kind !== "compact",
  );
  const model =
    submitted.modelSelection && !isHighspeedProviderId(submitted.modelSelection.providerId)
      ? submitted.modelSelection
      : undefined;
  const modelDiffers = (item: QueueItem) =>
    model !== undefined && !sameModelSelection(item.modelSelection, model);
  const modeDiffers = (item: QueueItem) =>
    submitted.mode !== undefined && item.mode !== submitted.mode;
  const targets = eligible.filter((item) => modelDiffers(item) || modeDiffers(item));
  if (targets.length === 0) return null;
  return {
    queueItemIds: targets.map((item) => item.queueItemId),
    ...(targets.some(modelDiffers) ? { modelSelection: model } : {}),
    ...(targets.some(modeDiffers) ? { mode: submitted.mode } : {}),
  };
}

/**
 * Confirmation pop-up window on the initiator. Close the unsettled pop-up window when switching or uninstalling the session, and do not write the configuration to another session.
 */
export function useQueueConfigApplyPrompt(params: {
  sessionId: string | null;
  readQueueItems: () => readonly QueueItem[] | null;
  dispatchCommand: (
    type: "applyQueueItemsConfig",
    payload: Record<string, unknown>,
    targetSessionId: string | null,
  ) => Promise<CommandAck>;
}): (submitted: QueueConfigApplySubmission, excludeQueueItemId?: string) => void {
  const { sessionId, readQueueItems, dispatchCommand } = params;
  const { intl } = usePixCodeIntl();
  const pendingRef = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      pendingRef.current?.abort();
      pendingRef.current = null;
    },
    [sessionId],
  );
  return useCallback(
    (submitted, excludeQueueItemId) => {
      const items = readQueueItems();
      const initial = items ? planQueueConfigApply(items, submitted, excludeQueueItemId) : null;
      if (!sessionId || !initial) return;
      const modeLabelId = initial.mode
        ? getModeOptionLabelMessageId(PIXCODE_AGENT_PROVIDER, { value: initial.mode })
        : null;
      const modeLabel = modeLabelId ? intl.formatMessage({ id: modeLabelId }) : initial.mode;
      const reasoning = initial.modelSelection?.options?.reasoningLevel;
      const reasoningId = reasoning ? thoughtLevelLabelId(reasoning) : undefined;
      const modelLabel = initial.modelSelection
        ? reasoning
          ? `${initial.modelSelection.modelId} · ${reasoningId ? intl.formatMessage({ id: reasoningId }) : reasoning}`
          : initial.modelSelection.modelId
        : undefined;
      const descriptionId =
        modeLabel && modelLabel
          ? "chat.composerEdit.applyQueue.modelAndMode"
          : modelLabel
            ? "chat.composerEdit.applyQueue.model"
            : "chat.composerEdit.applyQueue.mode";
      pendingRef.current?.abort();
      const controller = new AbortController();
      pendingRef.current = controller;
      void useConfirmDialogStore
        .getState()
        .requestConfirmation(
          {
            testId: TID_V4_COMPOSER_EDIT_APPLY_QUEUE_DIALOG,
            intent: "composer-edit-apply-queue",
            title: intl.formatMessage({ id: "chat.composerEdit.applyQueue.title" }),
            description: intl.formatMessage(
              { id: descriptionId },
              { mode: modeLabel ?? "", model: modelLabel ?? "" },
            ),
            confirmLabel: intl.formatMessage({ id: "chat.composerEdit.applyQueue.confirm" }),
            cancelLabel: intl.formatMessage({ id: "chat.composerEdit.applyQueue.cancel" }),
          },
          controller.signal,
        )
        .then(async (confirmed) => {
          if (pendingRef.current === controller) pendingRef.current = null;
          if (!confirmed || controller.signal.aborted) return;
          // During the pop-up window, the queue consumes as usual: it is recalculated according to the projection at the time of confirmation, and items that have left the queue are not sent.
          const latest = readQueueItems();
          const plan = latest
            ? planQueueConfigApply(
                latest,
                { modelSelection: initial.modelSelection, mode: initial.mode },
                excludeQueueItemId,
              )
            : null;
          if (!plan) return;
          try {
            const ack = await dispatchCommand("applyQueueItemsConfig", { ...plan }, sessionId);
            logger.info("[composer-edit] Apply configuration to queued messages", {
              sessionId,
              count: plan.queueItemIds.length,
              status: ack.status,
              reasonCode: ack.reasonCode,
            });
            if (ack.status === "rejected" || ack.status === "failed" || ack.status === "stale")
              toast(intl.formatMessage({ id: "chat.composerEdit.applyQueue.failed" }));
          } catch (error) {
            logger.warn("[composer-edit] Applying configuration to queued messages failed", {
              sessionId,
              error,
            });
            toast(intl.formatMessage({ id: "chat.composerEdit.applyQueue.failed" }));
          }
        });
    },
    [dispatchCommand, intl, readQueueItems, sessionId],
  );
}
