// queue command group: deleteQueueItem / editQueueItem / lockQueueItemEdit / releaseQueueItemEdit /
// reorderQueueItem / setAutoDrain / setFollowupMode / sendQueuedNow (native rework, see session-flow.ts for group file template).
// Decision logic directly drives core (app layer queue API, batch 1 has been moved); queueItemId ≡ core
// pendingInputId (same id space, no translation required). Queue change events are initiated by the core runtime.
// Push v4 projection via gateway ingest - no legacy broadcast hook is required for this group.
import type {
  CommandEnvelope,
  CommandPayloadMap,
  CommandResult,
} from "@pixcode/shared/pixcode-protocol-v4";
import { isHighspeedProviderId } from "@pixcode/shared";
import { createModelExecutionContext } from "../../../session-execution/index.js";
import { mapAttachmentRefsToTurnAttachments } from "../attachment-refs.js";
import { inputIntentMetadataFromQueueItem } from "../input-intent.js";
import { startPromptTurn, turnBackgroundAttributionOf } from "../prompt-turn.js";
import { requireRecord } from "../record-access.js";
import type { V4CommandCoreHost } from "../types.js";
import {
  applyGoalCommand,
  parseGoalObjectiveFromCommandText,
  startManualCompact,
  V4GoalCompactRejectedError,
} from "./goal-compact.js";
import { resolveSessionFallbackModelSelection } from "../input-admission.js";
import { preemptActiveTurnAndWait } from "./session-flow.js";
import { V4CommandNoopError } from "../../v4-gateway.js";
import { commandExecutionContextOf } from "../executor.js";
export { V4SessionIdleTimeoutError } from "./session-flow.js";

/** sendQueuedNow The original text of the item cannot be found in the projection (has been drained/deleted or the id is invalid) → reject. */
export class V4QueueItemTextUnavailableError extends Error {
  constructor(queueItemId: string) {
    super(`v4 sendQueuedNow queue item text unavailable: ${queueItemId}`);
    this.name = "V4QueueItemTextUnavailableError";
  }
}

export class V4QueueItemReservedError extends Error {
  readonly reasonCode = "guard.queueItemReserved";
  constructor(queueItemId: string) {
    super(`v4 sendQueuedNow queue item already reserved: ${queueItemId}`);
    this.name = "V4QueueItemReservedError";
  }
}

export class V4QueuePromotionCommitError extends Error {
  readonly reasonCode = "fault.command.queuePromotionCommitFailed";
  constructor(queueItemId: string) {
    super(`v4 sendQueuedNow started but failed to remove queue item: ${queueItemId}`);
    this.name = "V4QueuePromotionCommitError";
  }
}

export class V4QueueItemNotEditableError extends Error {
  readonly reasonCode = "guard.queueItemNotEditable";
  constructor(queueItemId: string) {
    super(`v4 queue item is not editable: ${queueItemId}`);
    this.name = "V4QueueItemNotEditableError";
  }
}

/** Frozen items (composer editing mode, docs/ui/composer-edit-mode.md) refuse to be deleted, rearranged, sent immediately and rewritten by others. */
export class V4QueueItemEditLockedError extends Error {
  readonly reasonCode = "guard.queueItemEditLocked";
  constructor(queueItemId: string) {
    super(`v4 queue item is locked by composer edit: ${queueItemId}`);
    this.name = "V4QueueItemEditLockedError";
  }
}

/** The edit lock declared by editQueueItem has been released or changed owners: Submission cannot overwrite content seen by others later. */
export class V4QueueEditLockLostError extends Error {
  readonly reasonCode = "guard.queueEditLockLost";
  constructor(queueItemId: string) {
    super(`v4 queue edit lock is no longer held: ${queueItemId}`);
    this.name = "V4QueueEditLockLostError";
  }
}

export class V4QueuePromotionLeaseUnavailableError extends Error {
  readonly reasonCode = "guard.queuePromotionBusy";
  constructor(activeLeaseId?: string) {
    super(
      activeLeaseId
        ? `v4 queue promotion is owned by another lease: ${activeLeaseId}`
        : "v4 queue promotion requires an idle Core runtime",
    );
    this.name = "V4QueuePromotionLeaseUnavailableError";
  }
}

async function deleteQueueItem(
  host: V4CommandCoreHost,
  envelope: CommandEnvelope,
): Promise<CommandResult | undefined> {
  const payload = envelope.payload as CommandPayloadMap["deleteQueueItem"];
  const record = requireRecord(host, envelope.sessionId);
  const queueItem = host.getQueueItem?.(record.app.sessionId, payload.queueItemId) ?? null;
  // Core also refuses to delete frozen items; here we first provide a distinguishable guard to avoid false positives as itemMissing.
  if (record.app.runtime.getPendingInputEditLock?.(payload.queueItemId)) {
    throw new V4QueueItemEditLockedError(payload.queueItemId);
  }
  // Miss (concurrent drain/duplicate deletion race) = noop, not considered a failure; leave warn for observation.
  const removed = await record.app.removeQueueItem(payload.queueItemId);
  if (!removed) {
    host.logger?.warn?.("v4 deleteQueueItem missed", {
      queueItemId: payload.queueItemId,
      sessionId: record.app.sessionId,
    });
    // A miss has returned undefined, and the gateway will falsely report concurrent drain/duplication deletion as accepted;
    // queue undoes edits so it is possible to restore old projections that have been consumed to composer again.
    throw new V4CommandNoopError("queue.itemMissing");
  }
  if (queueItem) {
    host.deleteQueuedTurnExecution?.(record.app.sessionId, queueItem.sourceCommandId);
  }
  return undefined;
}

async function editQueueItem(
  host: V4CommandCoreHost,
  envelope: CommandEnvelope,
): Promise<CommandResult | undefined> {
  const payload = envelope.payload as CommandPayloadMap["editQueueItem"];
  const record = requireRecord(host, envelope.sessionId);
  const queueItem = host.getQueueItem?.(record.app.sessionId, payload.queueItemId) ?? null;
  if (queueItem?.kind === "compact") {
    // compact is a typed maintenance intent; allowing text to be modified will disguise it as normal input.
    // But commandKind is still compact, which produces compression side effects that are inconsistent with the UI copy when consumed.
    throw new V4QueueItemNotEditableError(payload.queueItemId);
  }
  // Attachment mapping is done before writing back: reference failures are exposed before queue entries are overwritten.
  const attachments = payload.attachments
    ? await mapAttachmentRefsToTurnAttachments(record.app, payload.attachments)
    : undefined;
  // The user changed the model in the edit mode: Highspeed cards and temporary credentials frozen when joining the team can no longer overwrite the new selection.
  const modelChanged =
    payload.modelSelection !== undefined &&
    JSON.stringify(payload.modelSelection) !== JSON.stringify(queueItem?.modelSelection);
  // core reducer updates in place (same as id); miss = noop + warn (same race semantics as delete).
  const result = await record.app.editQueueItem(payload.queueItemId, payload.newText, {
    ...(payload.editorId ? { editorId: payload.editorId } : {}),
    ...(payload.attachments
      ? {
          attachmentRefs: payload.attachments.map((ref) => ({ ...ref })),
          ...(attachments ? { attachments } : {}),
        }
      : {}),
    ...(payload.conversationQuotes ? { conversationQuotes: payload.conversationQuotes } : {}),
    ...(payload.modelSelection ? { modelSelection: payload.modelSelection } : {}),
    ...(payload.mode ? { mode: payload.mode } : {}),
    ...(payload.planEnabled !== undefined ? { planEnabled: payload.planEnabled } : {}),
    ...(modelChanged ? { dropHighspeed: true } : {}),
  });
  if (result === "editLocked") throw new V4QueueItemEditLockedError(payload.queueItemId);
  if (result === "lockLost") throw new V4QueueEditLockLostError(payload.queueItemId);
  if (result === "missing") {
    host.logger?.warn?.("v4 editQueueItem missed", {
      queueItemId: payload.queueItemId,
      sessionId: record.app.sessionId,
    });
    // The editing state accordingly enters the invalid state (the original item has been consumed or deleted), and the miss cannot be regarded as saved.
    throw new V4CommandNoopError("queue.itemMissing");
  }
  if (modelChanged && queueItem) {
    host.deleteQueuedTurnExecution?.(record.app.sessionId, queueItem.sourceCommandId);
  }
  // Editing and submission are unlocked at the same time; if the frozen one is the team leader, it needs to be re-evaluated and automatically resumed.
  await host.afterLegacyStateMutation?.(record, "queue_item_edited");
  return undefined;
}

/**
 * Apply the new model/mode to other queued items after editing is submitted (docs/ui/composer-edit-mode.md).
 * In the same command, the in-place rewrite path of editQueueItem is followed item by item, and the text is retained by core by default to retain the original input;
 * Items that have been promoted, deleted, or frozen during the pop-up window will be skipped without error reporting - the user's intention is only for items that are still waiting.
 */
async function applyQueueItemsConfig(
  host: V4CommandCoreHost,
  envelope: CommandEnvelope,
): Promise<CommandResult | undefined> {
  const payload = envelope.payload as CommandPayloadMap["applyQueueItemsConfig"];
  const record = requireRecord(host, envelope.sessionId);
  let applied = 0;
  for (const queueItemId of payload.queueItemIds) {
    const queueItem = host.getQueueItem?.(record.app.sessionId, queueItemId) ?? null;
    if (!queueItem || queueItem.kind === "compact" || queueItem.dispatch.state !== "queued") {
      continue;
    }
    const modelChanged =
      payload.modelSelection !== undefined &&
      JSON.stringify(payload.modelSelection) !== JSON.stringify(queueItem.modelSelection);
    const result = await record.app.editQueueItem(queueItemId, undefined, {
      ...(payload.modelSelection ? { modelSelection: payload.modelSelection } : {}),
      ...(payload.mode ? { mode: payload.mode } : {}),
      ...(modelChanged ? { dropHighspeed: true } : {}),
    });
    if (result !== "edited") continue;
    applied += 1;
    if (modelChanged) host.deleteQueuedTurnExecution?.(record.app.sessionId, queueItem.sourceCommandId);
  }
  if (applied === 0) throw new V4CommandNoopError("queue.itemMissing");
  return undefined;
}

/** Composer freezes the queued item in editing mode: Automatically resumes and stops in front of the item during editing, and the lock ownership is visible to all ends. */
async function lockQueueItemEdit(
  host: V4CommandCoreHost,
  envelope: CommandEnvelope,
): Promise<CommandResult | undefined> {
  const payload = envelope.payload as CommandPayloadMap["lockQueueItemEdit"];
  const record = requireRecord(host, envelope.sessionId);
  const queueItem = host.getQueueItem?.(record.app.sessionId, payload.queueItemId) ?? null;
  if (queueItem?.kind === "compact") throw new V4QueueItemNotEditableError(payload.queueItemId);
  const result = await record.app.lockQueueItemEdit(payload.queueItemId, {
    editorId: payload.editorId,
    clientId: envelope.clientId,
    // The inputOrigin is injected by the Host and is only used by other terminals to display whether the lock comes from the desktop or the mobile phone.
    ...(envelope.inputOrigin ? { inputOrigin: envelope.inputOrigin } : {}),
  });
  if (result === "reserved") throw new V4QueueItemReservedError(payload.queueItemId);
  if (result === "lockedByOther") throw new V4QueueItemEditLockedError(payload.queueItemId);
  if (result === "missing") throw new V4CommandNoopError("queue.itemMissing");
  return undefined;
}

/** Release the edit lock: the initiator cancels/refreshes the lock, or other terminals manually release it when the initiator is offline. */
async function releaseQueueItemEdit(
  host: V4CommandCoreHost,
  envelope: CommandEnvelope,
): Promise<CommandResult | undefined> {
  const payload = envelope.payload as CommandPayloadMap["releaseQueueItemEdit"];
  const record = requireRecord(host, envelope.sessionId);
  const released = await record.app.releaseQueueItemEdit(payload.queueItemId);
  if (!released) throw new V4CommandNoopError("queue.editLockMissing");
  // It may be the leader of the team who is frozen: after unlocking, you must re-evaluate the automatic continuation, otherwise the idle session will remain here.
  await host.afterLegacyStateMutation?.(record, "queue_edit_lock_released");
  return undefined;
}

async function reorderQueueItem(
  host: V4CommandCoreHost,
  envelope: CommandEnvelope,
): Promise<CommandResult | undefined> {
  const payload = envelope.payload as CommandPayloadMap["reorderQueueItem"];
  const record = requireRecord(host, envelope.sessionId);
  if (record.app.runtime.getPendingInputEditLock?.(payload.queueItemId)) {
    throw new V4QueueItemEditLockedError(payload.queueItemId);
  }
  // beforeQueueItemId = null → Move to the end of the queue (the protocol is the same as the app API, direct transmission).
  const moved = await record.app.reorderQueueItem(payload.queueItemId, payload.beforeQueueItemId);
  if (!moved) {
    host.logger?.warn?.("v4 reorderQueueItem missed", {
      queueItemId: payload.queueItemId,
      sessionId: record.app.sessionId,
    });
  }
  return undefined;
}

async function setAutoDrain(
  host: V4CommandCoreHost,
  envelope: CommandEnvelope,
): Promise<CommandResult | undefined> {
  const payload = envelope.payload as CommandPayloadMap["setAutoDrain"];
  const record = requireRecord(host, envelope.sessionId);
  await record.app.setQueueAutoDrain(payload.autoDrain);
  if (payload.autoDrain) {
    // You cannot just flip the authorization bit: the idle pause queue has no active turn to start the queue leader for it. Reuse CLI
    // Authoritative ready hook, only armed when busy, and promoted immediately by sendQueuedNow atomic path when idle.
    await host.afterLegacyStateMutation?.(record, "queue_auto_drain_resumed");
  }
  return undefined;
}

async function setFollowupMode(
  host: V4CommandCoreHost,
  envelope: CommandEnvelope,
): Promise<CommandResult | undefined> {
  const payload = envelope.payload as CommandPayloadMap["setFollowupMode"];
  const record = requireRecord(host, envelope.sessionId);
  await record.app.setFollowupMode(payload.mode);
  return undefined;
}

/**
 * sendQueuedNow: reserve → Core promotion lease → stop barrier → start/promote → remove.
 * - The complete QueueItem must be read; text-only fallback will lose sourceCommandId/attachment/client/order and is prohibited from use.
 * - Stop reuses the semantics of session-flow: goal-pause barrier (otherwise when the verifier does not receive abort
 *   queue cannot drain) → abort; only abort but not await.
 * - Wait for idle semantics: the lock is released by finally in the background turn (see prompt-turn file header 3),
 *   Resending immediately after abort will hit "A prompt is already running", and you must poll and wait for the lock to be released.
 * - If any step before start fails, the reservation will be released, and the original item will be kept in place; it will be removed after start succeeds.
 */
async function sendQueuedNow(
  host: V4CommandCoreHost,
  envelope: CommandEnvelope,
): Promise<CommandResult | undefined> {
  const payload = envelope.payload as CommandPayloadMap["sendQueuedNow"];
  const record = requireRecord(host, envelope.sessionId);
  const reservationId = envelope.commandId;
  const autoDrainPromotion = commandExecutionContextOf(envelope)?.autoDrainPromotion === true;
  const foregroundPromotionLeaseId = `queue-promotion:${reservationId}`;
  const traceOptions = { traceContext: record.traceContext };
  let queueItemReserved = false;
  let startAdmitted = false;
  let leaseReleaseOwnedByBackground = false;
  let foregroundPromotionLeaseAcquired = false;
  try {
    const queueItem = host.getQueueItem?.(record.app.sessionId, payload.queueItemId) ?? null;
    if (queueItem === null) {
      throw new V4QueueItemTextUnavailableError(payload.queueItemId);
    }
    const acquirePromotionLease = (mode: "after-current" | "idle-only"): void => {
      const leaseResult = record.app.runtime.acquireForegroundPromotionLease({
        leaseId: foregroundPromotionLeaseId,
        mode,
        promotedInputId: queueItem.sourceCommandId,
      });
      if (leaseResult.kind !== "acquired") {
        throw new V4QueuePromotionLeaseUnavailableError(
          leaseResult.kind === "conflict" ? leaseResult.leaseId : undefined,
        );
      }
      foregroundPromotionLeaseAcquired = true;
    };
    // Frozen items cannot be promoted; auto-drain only stops accordingly and does not misjudge the queue as a failure and pause it.
    if (record.app.runtime.getPendingInputEditLock?.(payload.queueItemId)) {
      throw new V4QueueItemEditLockedError(payload.queueItemId);
    }
    if (autoDrainPromotion) acquirePromotionLease("idle-only");
    if (!(await record.app.reserveQueueItem(payload.queueItemId, reservationId, traceOptions))) {
      // There is an await window between reserve and locking; a identifiable lock error will still be reported when the lock is preempted.
      if (record.app.runtime.getPendingInputEditLock?.(payload.queueItemId)) {
        throw new V4QueueItemEditLockedError(payload.queueItemId);
      }
      throw new V4QueueItemReservedError(payload.queueItemId);
    }
    queueItemReserved = true;
    const objective =
      queueItem.kind === "sendGoalCommand"
        ? parseGoalObjectiveFromCommandText(queueItem.text)
        : undefined;
    if (queueItem.kind === "sendGoalCommand" && !objective) {
      throw new V4GoalCompactRejectedError("emptyObjective", "Usage: /goal <objective>");
    }
    const attachments =
      queueItem.kind === "compact"
        ? undefined
        : await mapAttachmentRefsToTurnAttachments(record.app, queueItem.attachments);
    if (!autoDrainPromotion) acquirePromotionLease("after-current");
    if (!autoDrainPromotion) {
      await preemptActiveTurnAndWait(host, record, {
        abortMessage: "v4 sendQueuedNow preempts active turn",
        goalPausedMutationReason: "send_queued_now_goal_paused",
        preserveQueueAutoDrainOnCancel: true,
      });
    }
    if (
      !(await record.app.markQueueItemPromoting(payload.queueItemId, reservationId, traceOptions))
    ) {
      throw new V4QueueItemReservedError(payload.queueItemId);
    }
    if (queueItem.kind === "compact") {
      // The old improvement only passes the commandId, and loses the B when entering the queue; the complete intent is restored like normal input, and re-reading Composer is prohibited.
      const intent = inputIntentMetadataFromQueueItem(queueItem, queueItem.text);
      intent.modelSelection ??= resolveSessionFallbackModelSelection(record);
      await startManualCompact(host, record, {
        inputId: queueItem.sourceCommandId,
        foregroundPromotionLeaseId,
        intent,
      });
      leaseReleaseOwnedByBackground = true;
    } else if (queueItem.kind === "sendGoalCommand") {
      const intent = inputIntentMetadataFromQueueItem(queueItem, objective ?? queueItem.text);
      const goalContinuationWillStart = !(
        intent.planEnabled ??
        record.app.runtime?.getPlanEnabled?.() ??
        record.app.getMode?.() === "plan"
      );
      await applyGoalCommand(host, record, {
        displayText: queueItem.text,
        foregroundPromotionLeaseId,
        inputId: queueItem.sourceCommandId,
        intent,
        objective: objective!,
      });
      leaseReleaseOwnedByBackground = goalContinuationWillStart;
    } else {
      const intent = inputIntentMetadataFromQueueItem(queueItem, queueItem.text);
      // Manual promotion allows the Renderer to supplement a new execution material for the same card; different cards are ignored to avoid changing credentials across cards.
      const refreshedHighspeedMatchesQueue =
        payload.highspeedMeta !== undefined &&
        queueItem.highspeed !== undefined &&
        payload.highspeedMeta.cardId === queueItem.highspeed.cardId &&
        payload.highspeedMeta.taskId === queueItem.highspeed.taskId;
      const ordinarySelection = isHighspeedProviderId(intent.modelSelection?.providerId)
        ? resolveSessionFallbackModelSelection(record)
        : intent.modelSelection;
      // Bug root cause: The old version has persisted temporary Highspeed Selection to QueueItem. After process upgrade
      // The execution bundle will inevitably be lost; if it is not migrated at the promotion boundary, the internal Provider will continue to be used and an error will be reported directly.
      intent.modelSelection = ordinarySelection;
      if (refreshedHighspeedMatchesQueue && payload.highspeedMeta) {
        intent.highspeed = payload.highspeedMeta;
      }
      // Credentials are not queued for persistence: first use the complete bundle provided this time, and then take the CLI memory for temporary storage.
      const refreshedExecution =
        refreshedHighspeedMatchesQueue && payload.modelSelection && payload.modelExecution
          ? { modelSelection: payload.modelSelection, modelExecution: payload.modelExecution }
          : undefined;
      const stagedExecution =
        refreshedExecution ??
        host.readQueuedTurnExecution?.(record.app.sessionId, queueItem.sourceCommandId);
      // Bug root cause: QueueItem.modelSelection assumes both the normal model and the temporary accelerated model, resulting in editing recovery and
      // Degraded targets contaminate each other. The bundle is only temporarily applied when the bounds are raised; on failure the queue item's own normal Selection is retained.
      const highspeedStillValid =
        intent.highspeed !== undefined &&
        intent.highspeed.expiresAt > Date.now() &&
        stagedExecution !== undefined &&
        isHighspeedProviderId(stagedExecution.modelSelection.providerId);
      if (highspeedStillValid && stagedExecution) {
        intent.modelSelection = stagedExecution.modelSelection;
      } else if (intent.highspeed) {
        if (intent.highspeed.expiresAt > Date.now()) {
          host.logger?.warn?.("v4 queued Highspeed execution unavailable; using queued model", {
            cardId: intent.highspeed.cardId,
            queueItemId: queueItem.queueItemId,
            reason: "execution_missing",
            sessionId: record.app.sessionId,
          });
        }
        delete intent.highspeed;
        host.deleteQueuedTurnExecution?.(record.app.sessionId, queueItem.sourceCommandId);
      }
      // The return target is unified to the normal Selection above (Rule 9). The bundle target of the new queue item is inherently the same;
      // When the old queue item is "Send Now" and the service still holds the same card, the Renderer is re-prepared with a persistent temporary Provider,
      // The target is also a temporary Provider. It is changed back here to avoid downgrading and still falling into the internal Provider.
      const turnExecution =
        highspeedStillValid && stagedExecution
          ? {
              ...stagedExecution.modelExecution,
              ...(stagedExecution.modelExecution.selectionFallback
                ? {
                    selectionFallback: {
                      ...stagedExecution.modelExecution.selectionFallback,
                      target: ordinarySelection,
                    },
                  }
                : {}),
            }
          : undefined;
      const started = await startPromptTurn(host, record, {
        content: queueItem.text,
        inputId: queueItem.sourceCommandId,
        // Even if manual elevation preempts old execution, the clicked text is a normal user message, the same as automatic drain (see sendText for the reason).
        intent,
        requireIdle: true,
        // Bug root cause: The upgrade only played back inputId and denylist, resulting in the loss of trusted automation attribution.
        ...turnBackgroundAttributionOf({ automationId: queueItem.automationId }),
        toolDisallowlist: queueItem.toolDisallowlist,
        ...(turnExecution ? { modelExecution: createModelExecutionContext(turnExecution) } : {}),
        ...(attachments ? { attachments } : {}),
      });
      // Old fake app/compatible commands may not return admission receipt; real app is already in Core admission
      // Complete started verification. Only when queued/rejected is clear can it be determined that promotion has not started.
      if (started.admission.kind === "queued" || started.admission.kind === "rejected") {
        throw new V4QueuePromotionLeaseUnavailableError();
      }
      // The credentials have been frozen into the Core with this round; the temporary copy is destroyed immediately after successful startup, and the failed path is retained for retry to still speed up the process.
      host.deleteQueuedTurnExecution?.(record.app.sessionId, queueItem.sourceCommandId);
    }
    startAdmitted = true;
    const removed = await record.app.removeQueueItem(payload.queueItemId, {
      reason: "promoted",
      reservationId,
      ...traceOptions,
    });
    if (!removed) throw new V4QueuePromotionCommitError(payload.queueItemId);
    if (queueItem.kind === "compact") {
      // The no-op compact may complete before the promoting item is deleted; its ready hook sees it at this time
      // It is still dispatch=promoting and cannot continue to consume the next typed intent. After deletion, perform another mutation
      // Boundaries can close this race condition; normal slow compact will not drain repeatedly due to the presence of the active controller.
      await host.afterLegacyStateMutation?.(record, "queue_compact_promoted");
    }
    return undefined;
  } finally {
    if (foregroundPromotionLeaseAcquired && !leaseReleaseOwnedByBackground) {
      record.app.runtime.releaseForegroundPromotionLease(foregroundPromotionLeaseId);
    }
    // Once start is admitted, it cannot be released, otherwise the other end will execute it repeatedly when remove exception occurs; at this time, it remains
    // promoting for explicit resync/fault handling. If it fails before start, it will safely roll back to queued.
    if (queueItemReserved && !startAdmitted) {
      await record.app.releaseQueueItemReservation(
        payload.queueItemId,
        reservationId,
        traceOptions,
      );
    }
  }
}

export const queueHandlers = {
  applyQueueItemsConfig,
  deleteQueueItem,
  editQueueItem,
  lockQueueItemEdit,
  releaseQueueItemEdit,
  reorderQueueItem,
  setAutoDrain,
  setFollowupMode,
  sendQueuedNow,
};
