// fork/edit/retry command group: forkAssistant/editUserQuery/retryTurn.
// What they have in common: {rowId, entityId} is used to locate historical entities, and is replaced by transcript messageId through the v4 projection translation surface of the host.
// (Translation is v4’s native decision-making. If it cannot be translated, it will be rejected directly, and it will never silently reveal the latestCheckpoint - it will be wrong).
// - editUserQuery = retryTurn for changing text: rewind truncates the turn → native prompt turn resends new text.
// - retryTurn = rewind truncation + resend the original user prompt (the original text must be parsed before rewind, and cannot be obtained after truncation).
// - forkAssistant = stable resolver + conversation-only copy; running parent and workspace do not move.
import type {
  CommandEnvelope,
  CommandPayloadMap,
  CommandResult,
} from "@pixcode/shared/pixcode-protocol-v4";
import { isHighspeedProviderId } from "@pixcode/shared";
import {
  RewindStrategy,
  traceContextToLogContext,
  type MessageId,
  type TurnId,
} from "@pixcode/contracts";
import { mapAttachmentRefsToTurnAttachments } from "../attachment-refs.js";
import { V4PromptRejectedError } from "../prompt-turn.js";
import { commandAdmissionOf } from "../executor.js";
import { hasPromptInput, V4InputAdmissionRejectedError } from "../input-admission.js";
import { requireRecord } from "../record-access.js";
import type { V4CommandCoreHost, V4SessionRecordView } from "../types.js";
import {
  preflightCanonicalIntent,
  stableAttachmentRefs,
  startCanonicalIntent,
} from "./canonical-intent-replay.js";
import { preemptActiveTurnAndWait } from "./session-flow.js";

const CONVERSATION_COMMAND_LOG_MODULE = "bootstrap.pixcode_protocol_v4.commands";
const EDIT_USER_QUERY_COMPLETED_EVENT = "conversation.command.edit_user_query.completed";
const FORK_ASSISTANT_COMPLETED_EVENT = "conversation.command.fork_assistant.completed";

/** row target → messageId translation failed (non-assistant row/late entity/session no projection). */
export class V4RowTranslationError extends Error {
  readonly reasonCode = "fault.command.executionFailed";

  constructor(command: string, targetRowId: number) {
    super(`${command} targetRowId ${targetRowId} cannot be parsed to transcript messageId`);
    this.name = "V4RowTranslationError";
  }
}

/** The fork target is not the last paragraph of the corresponding round assistantText → explicitly rejected. */
export class V4ForkTargetNotLatestSegmentError extends Error {
  readonly reasonCode = "fault.command.executionFailed";

  constructor(targetRowId: number) {
    super(
      `forkAssistant targetRowId ${targetRowId} is not the last segment of the wheel it belongs to assistant (fork only hangs the last segment of the wheel)`,
    );
    this.name = "V4ForkTargetNotLatestSegmentError";
  }
}

export class V4ForkTargetGuardError extends Error {
  constructor(
    readonly reasonCode: string,
    targetRowId: number,
  ) {
    super(`forkAssistant targetRowId ${targetRowId} rejected by stable target resolver: ${reasonCode}`);
    this.name = "V4ForkTargetGuardError";
  }
}

/** latestQueryEditOnly: Old rows / non-realUser rows / no projections are directly rejected without stopping the current turn. */
export class V4EditTargetNotLatestError extends Error {
  readonly reasonCode = "guard.latestQueryEditOnly";

  constructor(targetRowId: number) {
    super(`editUserQuery targetRowId ${targetRowId} is not the last round of real user query`);
    this.name = "V4EditTargetNotLatestError";
  }
}

/** latestAssistantRetryOnly: historical assistant reply retry will roll back the active branch and must be rejected. */
export class V4RetryTargetNotLatestError extends Error {
  readonly reasonCode = "guard.latestAssistantRetryOnly";

  constructor(targetRowId: number) {
    super(`retryTurn targetRowId ${targetRowId} is not the last round of assistant replies`);
    this.name = "V4RetryTargetNotLatestError";
  }
}

/**
 * rewind truncation (direct drive core): edit/retry no longer fakes `/rewind` slash turn, but
 * Submit same-session active branch cut directly. workspaceMode=rewind will write all
 * After success, call this primitive in the same commit gate.
 *
 * Combining rewind used to call app.submitPrompt in the file transaction callback,
 * It will queue `/rewind` into the runtime command queue; the current edit command is waiting for callback,
 * Nested rewind waits for the current command to release the queue, and finally the UI permanently stops in the editing state.
 * After completion legacy broadcast session_rewound (transition hook, old sidebar consumer awareness; v4 projection goes
 * The RewindTriggered event closes itself and does not rely on this broadcast).
 */
async function submitConversationRewind(
  host: V4CommandCoreHost,
  record: V4SessionRecordView,
  anchorMessageId: string,
): Promise<void> {
  const result = await record.app.runtime.rewindConversationToMessage({
    events: [],
    targetMessageId: anchorMessageId as MessageId,
    traceContext: record.traceContext,
  });
  if (result.strategy !== RewindStrategy.ActiveChain) {
    throw new Error(`conversation rewind unavailable for ${anchorMessageId}: ${result.strategy}`);
  }
  await host.afterLegacyStateMutation?.(record, "session_rewound");
}

/**
 * editUserQuery: target is the user entity, use its canonical transcript messageId for rewind
 * Anchor point → truncate the entire paragraph → native prompt turn and resend newText.
 * Attachment command surface: attachments (AttachmentRef → TurnAttachment) is submitted with reissue.
 */
async function editUserQuery(
  host: V4CommandCoreHost,
  envelope: CommandEnvelope,
): Promise<CommandResult | undefined> {
  const payload = envelope.payload as CommandPayloadMap["editUserQuery"];
  const record = requireRecord(host, envelope.sessionId);
  const resolution = host.resolveRowActionTarget?.(
    record.app.sessionId,
    payload.target,
    "editUserQuery",
  );
  if (!resolution?.ok || !resolution.editTarget) {
    throw new V4EditTargetNotLatestError(payload.target.rowId);
  }
  const editTarget = resolution.editTarget;
  const attachmentRefs = payload.attachments ?? stableAttachmentRefs(editTarget);
  // The default semantics of attachments are different from []; they must be verified based on effective refs.
  // Only attachment-only edit can be allowed at the same time, and rejected before rewind when both the text and attachments are cleared.
  if (
    !hasPromptInput(payload.newText, attachmentRefs) &&
    !(payload.conversationQuotes ?? editTarget.intent.conversationQuotes)?.length
  ) {
    throw new V4InputAdmissionRejectedError("proto.invalidPayload", "input must not be empty");
  }
  // Attachment mapping is completed before rewind: reference failures should be exposed before truncation of history to avoid half-way failures.
  const attachments = await mapAttachmentRefsToTurnAttachments(record.app, attachmentRefs);
  // Edit resending is processed as a new active sending: only the card that is re-prepared this time (taskId of this session, not expired) is recognized.
  // And Selection must really point to the acceleration provider to avoid using old credentials or cross-session card acceleration.
  const highspeedEdit =
    editTarget.intent.kind === "sendText" &&
    payload.highspeedMeta !== undefined &&
    payload.highspeedMeta.taskId === record.app.sessionId &&
    payload.highspeedMeta.expiresAt > Date.now() &&
    payload.modelSelection !== undefined &&
    payload.modelExecution !== undefined &&
    isHighspeedProviderId(payload.modelSelection.providerId)
      ? {
          card: payload.highspeedMeta,
          modelSelection: payload.modelSelection,
          execution: payload.modelExecution,
        }
      : undefined;
  // Bug root cause: model check was located after branch cut; modelUnavailable will leave persisted history truncation,
  // workspaceMode=rewind will also change the file first. This truly reissued canonical intent must be used to preflight all destructive operations.
  await preflightCanonicalIntent(
    host,
    record,
    envelope,
    editTarget,
    payload.newText,
    attachmentRefs,
    attachments,
    highspeedEdit,
  );
  const runtimeHasActiveTurn =
    record.app.runtime?.getActiveTurnInfo?.() !== undefined ||
    record.app.runtime?.getActiveForegroundExecutionId?.() !== undefined;
  if (record.activeAbortController || runtimeHasActiveTurn) {
    // Bug root cause: Highspeed/notification turn is held by Core runtime without Bootstrap
    // activeAbortController; only checking the latter will cause rewind to be concurrent with the old model request, and then the new prompt will be
    // turn_not_steerable Deny. The runtime-owned active turn must also be included in the preempt barrier.
    await preemptActiveTurnAndWait(host, record, {
      abortMessage: "v4 editUserQuery preempts active turn",
      goalPausedMutationReason: "edit_user_query_goal_paused",
    });
  }
  let conversationRewindCommitted = false;
  if ((payload.workspaceMode ?? "preserve") === "rewind") {
    const turnMessageIds = resolution.messageIds ??
      host.getMessageIdsForTurnRow?.(record.app.sessionId, resolution.row.rowId) ?? [
        editTarget.transcriptMessageId,
      ];
    const fileOptions = {
      targetMessageIds: turnMessageIds as MessageId[],
      targetTurnId: resolution.row.turnId as TurnId,
      traceContext: record.traceContext,
    };
    const preview = await record.app.runtime.previewWorkspaceFileRewind(fileOptions);
    // shell/ignored Changes cannot prove a full rollback. Combination mode fail closed, and put the latest preview Return as is UI.
    if (!preview.canApply || preview.ignoredFiles.length > 0 || preview.safeFiles.length === 0) {
      const reasonCode =
        preview.unsafeFiles.length > 0
          ? "guard.workspaceRewindUnsafeFiles"
          : preview.ignoredFiles.length > 0
            ? "guard.workspaceRewindIgnoredFiles"
            : preview.safeFiles.length === 0
              ? "guard.workspaceRewindUnavailable"
              : "guard.workspaceRewindApplyConflict";
      await host.cancelInputCommand?.(
        record.app.sessionId,
        commandAdmissionOf(envelope).queueItemId,
        reasonCode,
      );
      return {
        type: "editUserQuery",
        disposition: "blocked",
        sessionId: record.app.sessionId,
        reasonCode,
        preview,
      };
    }
    const applied = await record.app.runtime.applyWorkspaceFileRewind({
      ...fileOptions,
      commitAfterApply: async () => {
        await submitConversationRewind(host, record, editTarget.transcriptMessageId);
        conversationRewindCommitted = true;
      },
    });
    if (!applied.applied) {
      await host.cancelInputCommand?.(
        record.app.sessionId,
        commandAdmissionOf(envelope).queueItemId,
        "guard.workspaceRewindApplyConflict",
      );
      return {
        type: "editUserQuery",
        disposition: "blocked",
        sessionId: record.app.sessionId,
        reasonCode: "guard.workspaceRewindApplyConflict",
        preview: applied.preview,
      };
    }
  }
  if (!conversationRewindCommitted) {
    await submitConversationRewind(host, record, editTarget.transcriptMessageId);
  }
  try {
    await startCanonicalIntent(
      host,
      record,
      envelope,
      editTarget,
      payload.newText,
      attachmentRefs,
      attachments,
      highspeedEdit,
    );
  } catch (error) {
    if (
      editTarget.intent.kind === "sendText" &&
      error instanceof V4PromptRejectedError &&
      error.reasonCode === "activePrompt"
    ) {
      // Bug root cause: After rewind has been submitted, Core may still be closing the old turn and admission with accelerated execution materials
      // Cannot steer, only turn_not_steerable will be returned. At this time, the new text atom must be enqueued,
      // Otherwise the old message has been truncated and the new message is lost along with the exception.
      host.logger?.warn?.("v4 editUserQuery admission recovered by queue", {
        reason: error.message,
        sessionId: record.app.sessionId,
        targetRowId: payload.target.rowId,
      });
      await startCanonicalIntent(
        host,
        record,
        envelope,
        editTarget,
        payload.newText,
        attachmentRefs,
        attachments,
        highspeedEdit,
        { requireQueue: true },
      );
    } else {
      throw error;
    }
  }
  // Bugfix: The production renderer does not leave logs. In the past, it could only be guessed from the general rewind + send that editing occurred.
  // Indistinguishable from retry stability. After the command side effects are completed, the Agent server writes the low-frequency info audit index.
  host.logger?.info?.("v4 editUserQuery completed", {
    ...traceContextToLogContext(record.traceContext),
    attachmentCount: attachmentRefs?.length ?? 0,
    clientId: envelope.clientId,
    commandId: envelope.commandId,
    event: EDIT_USER_QUERY_COMPLETED_EVENT,
    intentKind: editTarget.intent.kind,
    module: CONVERSATION_COMMAND_LOG_MODULE,
    sessionId: record.app.sessionId,
    status: "completed",
    targetEntityId: payload.target.entityId,
    targetRowId: payload.target.rowId,
    workspaceMode: payload.workspaceMode ?? "preserve",
  });
  return {
    type: "editUserQuery",
    disposition: "rewind",
    sessionId: record.app.sessionId,
  };
}

/**
 * retryTurn: assistant target → canonical input messageId → rewind truncate + resend
 * canonical user intent. The intent is resolved in the projection resolver phase and before rewind.
 * Visible text is no longer read back after truncation or the transcript parent guesses the original input.
 */
async function retryTurn(
  host: V4CommandCoreHost,
  envelope: CommandEnvelope,
): Promise<CommandResult | undefined> {
  const payload = envelope.payload as CommandPayloadMap["retryTurn"];
  const record = requireRecord(host, envelope.sessionId);
  const resolution = host.resolveRowActionTarget?.(
    record.app.sessionId,
    payload.target,
    "retryTurn",
  );
  if (!resolution?.ok || !resolution.messageId || !resolution.editTarget) {
    throw new V4RetryTargetNotLatestError(payload.target.rowId);
  }
  const attachmentRefs = stableAttachmentRefs(resolution.editTarget);
  const attachments = await mapAttachmentRefsToTurnAttachments(record.app, attachmentRefs);
  // retry and edit share the destructive branch cut; the original active branch must be retained when the model is unavailable.
  await preflightCanonicalIntent(
    host,
    record,
    envelope,
    resolution.editTarget,
    resolution.editTarget.intent.text,
    attachmentRefs,
    attachments,
  );
  // Backtracking from the assistant to the nearest user will mistakenly select a synthetic reminder halfway through; use the parsed original input bounds.
  await submitConversationRewind(host, record, resolution.editTarget.transcriptMessageId);
  await startCanonicalIntent(
    host,
    record,
    envelope,
    resolution.editTarget,
    resolution.editTarget.intent.text,
    attachmentRefs,
    attachments,
  );
  return undefined;
}

/**
 * forkAssistant: The only stable resolver fixes the logical-turn/message boundary, and then goes
 * conversation-only fork. This path does not read activeAbortController, stop parent, or enter
 * legacy forkSession (the latter contains ensureNoActiveTurn + workspace rewind).
 */
async function forkAssistant(
  host: V4CommandCoreHost,
  envelope: CommandEnvelope,
): Promise<CommandResult | undefined> {
  const payload = envelope.payload as CommandPayloadMap["forkAssistant"];
  const record = requireRecord(host, envelope.sessionId);
  const targetResolution = host.resolveRowActionTarget?.(
    record.app.sessionId,
    payload.target,
    "forkAssistant",
  );
  if (!targetResolution?.ok) {
    throw new V4ForkTargetGuardError("guard.forkTargetNotStable", payload.target.rowId);
  }
  if (!host.resolveStableForkTarget) {
    throw new Error("v4 forkAssistant requires host.resolveStableForkTarget capability");
  }
  const resolution = await host.resolveStableForkTarget(record.app.sessionId, payload.target.rowId);
  if (!resolution.ok) {
    throw new V4ForkTargetGuardError(resolution.reasonCode, payload.target.rowId);
  }
  if (!host.forkStableConversation) {
    throw new Error("v4 forkAssistant requires host.forkStableConversation capability");
  }
  const { forkedSessionId } = await host.forkStableConversation(record.app.sessionId, {
    target: resolution.target,
    goalBoundary: resolution.goalBoundary,
    sourceCommandId: envelope.commandId,
    revisionAtDecision: envelope.baseRevision ?? 0,
    // The target cwd only changes the execution directory of the child; it is still a conversation-only fork and does not trigger checkpoint rollback.
    ...(payload.targetCwd ? { targetCwd: payload.targetCwd } : {}),
  });
  // fork The completion fact used to be only in session event/debug Medium, production default JSONL Cannot be retrieved directly.
  // Write info after the child has been created and completed host registration to avoid mistakenly recording rejected or failed requests as successful.
  host.logger?.info?.("v4 forkAssistant completed", {
    ...traceContextToLogContext(record.traceContext),
    childSessionId: forkedSessionId,
    clientId: envelope.clientId,
    commandId: envelope.commandId,
    event: FORK_ASSISTANT_COMPLETED_EVENT,
    module: CONVERSATION_COMMAND_LOG_MODULE,
    parentSessionId: record.app.sessionId,
    revisionAtDecision: envelope.baseRevision ?? 0,
    sessionId: record.app.sessionId,
    status: "completed",
    targetBoundaryMessageId: resolution.target.boundaryMessageId,
    targetEntityId: payload.target.entityId,
    targetRowId: payload.target.rowId,
    ...(payload.targetCwd ? { targetCwd: payload.targetCwd.cwd } : {}),
  });
  const result = { type: "forkAssistant" as const, sessionId: forkedSessionId };
  return result;
}

export const forkEditRetryHandlers = {
  forkAssistant,
  editUserQuery,
  retryTurn,
};
