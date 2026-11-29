// Canonical-intent resend primitive for edit/retry: after a rewind truncates, the intent resolved by the projection resolver is
// Canonical user intent (including attachment reference, model Selection, goal command semantics) is reinitiated into one round.
// Extracted from fork-edit-retry.ts: editUserQuery is shared with retryTurn, forkAssistant does not pass here
// (fork only does conversation-only copy, no rewind or resend).
import type { CommandEnvelope, CommandPayloadMap } from "@pixcode/shared/pixcode-protocol-v4";
import { isHighspeedProviderId } from "@pixcode/shared";
import type { mapAttachmentRefsToTurnAttachments } from "../attachment-refs.js";
import {
  resolveOrdinaryQueueModelSelection,
  resolveSessionFallbackModelSelection,
} from "../input-admission.js";
import { inputIntentMetadataFromCanonical } from "../input-intent.js";
import { preflightPromptTurn, startPreflightedPromptTurn } from "../prompt-turn.js";
import { createModelExecutionContext } from "../../../session-execution/index.js";
import type { V4CommandCoreHost, V4SessionRecordView, V4TurnExecution } from "../types.js";
import { applyGoalCommand } from "./goal-compact.js";
import type { ConversationEditTarget } from "../../product-projection.js";

const EDIT_QUEUE_FALLBACK_REASON = "edit.admissionRace";

type CanonicalHighspeed = {
  card: NonNullable<CommandPayloadMap["editUserQuery"]["highspeedMeta"]>;
  modelSelection: NonNullable<CommandPayloadMap["editUserQuery"]["modelSelection"]>;
  execution: V4TurnExecution;
};

export function stableAttachmentRefs(editTarget: ConversationEditTarget) {
  return editTarget.intent.attachments?.flatMap((attachment) =>
    attachment.ref ? [{ ...attachment, ref: attachment.ref }] : [],
  );
}

function buildCanonicalIntent(
  record: V4SessionRecordView,
  envelope: CommandEnvelope,
  editTarget: ConversationEditTarget,
  text: string,
  attachmentRefs: ReturnType<typeof stableAttachmentRefs>,
  highspeed: CanonicalHighspeed | undefined,
  requireQueue: boolean,
  canRetainQueuedHighspeed: boolean,
) {
  // Composer edit mode reuses the toolbar sent normally: the model/mode/Plan carried by edit is the submitted configuration for this rerun.
  // Same semantics as sendText; default (old client, retry) follows the original canonical intent.
  const editPayload =
    envelope.type === "editUserQuery"
      ? (envelope.payload as CommandPayloadMap["editUserQuery"])
      : undefined;
  const intent = inputIntentMetadataFromCanonical(
    envelope,
    {
      kind: editTarget.intent.kind,
      conversationQuotes:
        envelope.type === "editUserQuery"
          ? ((envelope.payload as CommandPayloadMap["editUserQuery"]).conversationQuotes ??
            editTarget.intent.conversationQuotes)
          : editTarget.intent.conversationQuotes,
      text: editTarget.intent.text,
      genUiContext: editTarget.intent.genUiContext,
      sourceCommandId: editTarget.intent.sourceCommandId,
      clientId: editTarget.intent.clientId,
      queueItemId: editTarget.intent.queueItemId,
      requestedDelivery: editTarget.intent.requestedDelivery,
      admittedDelivery: editTarget.intent.admittedDelivery,
      fallbackReasonCode: editTarget.intent.fallbackReasonCode,
      modelSelection: editPayload?.modelSelection ?? editTarget.intent.modelSelection,
      mode: editPayload?.mode ?? editTarget.intent.mode,
      planEnabled: editPayload?.planEnabled ?? editTarget.intent.planEnabled,
      attachmentRefs,
      provenance: editTarget.intent.provenance,
    },
    text,
  );
  const appliesHighspeed = highspeed !== undefined && (!requireQueue || canRetainQueuedHighspeed);
  if (appliesHighspeed && highspeed) {
    intent.highspeed = highspeed.card;
    if (requireQueue) {
      // Bug root cause: The temporary Highspeed Selection was written back to the canonical intent when the editor resent into the queue.
      // Subsequent retractions pollute Composer. Normal Selection writes boundary filtering uniformly below.
      intent.modelSelection = highspeed.execution.selectionFallback?.target;
    } else {
      intent.modelSelection = highspeed.modelSelection;
    }
  } else if (isHighspeedProviderId(intent.modelSelection?.providerId)) {
    // Bug root cause: retry, card expired/edit whose card has not been drawn again, and queued edit whose host cannot temporarily store credentials have no execution materials for this round.
    // However, the account:*-highspeed-card Selection that was persisted in the round of rewind is used. Accelerate Selection only with the same round
    // requestAuth is only valid in pairs: keeping it alone will cause Core to fail with ModelRequestAuthMissing and will be fixed into a new one.
    // canonical intent, allowing subsequent normal sends to continue carrying the unavailable acceleration provider. Shares the same resolver as queue promotion
    // Return to the session-resident Selection, only change the intent of this round, and do not change the session model (spec §3 rule 13).
    intent.modelSelection = resolveSessionFallbackModelSelection(record);
  }
  if (requireQueue) {
    intent.modelSelection = resolveOrdinaryQueueModelSelection(record, intent.modelSelection);
    intent.requestedDelivery = "queue";
    intent.admittedDelivery = "queue";
    intent.fallbackReasonCode = EDIT_QUEUE_FALLBACK_REASON;
  }
  return intent;
}

/** destructive edit/retry is called before submitting branch cut; it only checks the model and does not accept input. */
export async function preflightCanonicalIntent(
  host: V4CommandCoreHost,
  record: V4SessionRecordView,
  envelope: CommandEnvelope,
  editTarget: ConversationEditTarget,
  text: string,
  attachmentRefs: ReturnType<typeof stableAttachmentRefs>,
  attachments: Awaited<ReturnType<typeof mapAttachmentRefsToTurnAttachments>>,
  highspeed?: CanonicalHighspeed,
): Promise<void> {
  if (editTarget.intent.kind === "sendGoalCommand") return;
  const intent = buildCanonicalIntent(
    record,
    envelope,
    editTarget,
    text,
    attachmentRefs,
    highspeed,
    false,
    false,
  );
  await preflightPromptTurn(host, record, {
    content: text,
    inputId: envelope.commandId,
    intent,
    ...(highspeed ? { modelExecution: createModelExecutionContext(highspeed.execution) } : {}),
    ...(attachments ? { attachments } : {}),
  });
}

export async function startCanonicalIntent(
  host: V4CommandCoreHost,
  record: V4SessionRecordView,
  envelope: CommandEnvelope,
  editTarget: ConversationEditTarget,
  text: string,
  attachmentRefs: ReturnType<typeof stableAttachmentRefs>,
  attachments: Awaited<ReturnType<typeof mapAttachmentRefsToTurnAttachments>>,
  highspeed?: CanonicalHighspeed,
  options?: { requireQueue?: boolean },
): Promise<void> {
  const requireQueue = options?.requireQueue === true;
  const retainQueuedTurnExecution = host.retainQueuedTurnExecution;
  // Credentials for the enqueuing path can only reside in memory; when the host does not provide temporary storage capabilities, it must return to the session model as a whole, leaving no half-way acceleration.
  const canRetainQueuedHighspeed =
    requireQueue && highspeed !== undefined && retainQueuedTurnExecution !== undefined;
  const intent = buildCanonicalIntent(
    record,
    envelope,
    editTarget,
    text,
    attachmentRefs,
    highspeed,
    requireQueue,
    canRetainQueuedHighspeed,
  );
  if (requireQueue) {
    if (canRetainQueuedHighspeed && highspeed && retainQueuedTurnExecution) {
      retainQueuedTurnExecution(record.app.sessionId, envelope.commandId, {
        modelSelection: highspeed.modelSelection,
        modelExecution: highspeed.execution,
      });
    }
  }
  if (editTarget.intent.kind === "sendGoalCommand") {
    await applyGoalCommand(host, record, {
      inputId: envelope.commandId,
      objective: text,
      intent,
    });
    return;
  }
  try {
    const started = await startPreflightedPromptTurn(host, record, {
      content: text,
      inputId: envelope.commandId,
      intent,
      ...(requireQueue
        ? { requireQueue: true }
        : highspeed
          ? { modelExecution: createModelExecutionContext(highspeed.execution) }
          : {}),
      ...(attachments ? { attachments } : {}),
    });
    if (requireQueue && started.admission.kind !== "queued") {
      throw new Error("edited input was not admitted to the queue");
    }
  } catch (error) {
    if (canRetainQueuedHighspeed) {
      host.deleteQueuedTurnExecution?.(record.app.sessionId, envelope.commandId);
    }
    throw error;
  }
}
