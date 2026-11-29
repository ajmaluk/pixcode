import { normalizeGenUiInput } from "@pixcode/core";
// Session flow command group: sendText/stop (mode boilerplate).
// One file per command group: handler pure function (host, envelope) → CommandResult|undefined,
// The decision-making logic directly drives the core, and the environment capabilities use the host hook (see the transition annotation of ../types.ts).
import type {
  CommandEnvelope,
  CommandPayloadMap,
  CommandResult,
} from "@pixcode/shared/pixcode-protocol-v4";
import { isHighspeedProviderId } from "@pixcode/shared";
import { createModelExecutionContext } from "../../../session-execution/index.js";
import { mapAttachmentRefsToTurnAttachments } from "../attachment-refs.js";
import {
  applyHeldQueueDisposition,
  hasPromptInput,
  resolveOrdinaryQueueModelSelection,
  resolveSubmittedExecutionState,
  V4InputAdmissionRejectedError,
} from "../input-admission.js";
import { inputIntentMetadata } from "../input-intent.js";
import {
  resolveTurnAutomationId,
  startPromptTurn,
  turnBackgroundAttributionOf,
  V4PromptRejectedError,
} from "../prompt-turn.js";
import { requireRecord } from "../record-access.js";
import type { V4CommandCoreHost, V4SessionRecordView, V4TurnExecution } from "../types.js";
import { V4CommandNoopError } from "../../v4-gateway.js";

/** Wait for idle polling parameters: 25ms interval, 5s timeout. */
const IDLE_POLL_INTERVAL_MS = 25;
const IDLE_POLL_TIMEOUT_MS = 5_000;
const HIGHSPEED_QUEUE_FALLBACK_REASON = "highspeed.requiresQueue";

/** Wait for idle timeout (the lock is not released within finally 5s of active turn) → give up retransmission and report an error. */
export class V4SessionIdleTimeoutError extends Error {
  constructor(sessionId: string) {
    super(`v4 timed out waiting for session idle: ${sessionId}`);
    this.name = "V4SessionIdleTimeoutError";
  }
}

/**
 * sendText: only performs protocol/held/model/attachment verification, and hands start/queue to Core admission of the same session.
 * held(choice) is still determined by heldQueueDisposition.
 */
async function sendText(
  host: V4CommandCoreHost,
  envelope: CommandEnvelope,
): Promise<CommandResult | undefined> {
  const originalPayload = envelope.payload as CommandPayloadMap["sendText"];
  const rawPayload = {
    ...originalPayload,
    ...normalizeGenUiInput(originalPayload.text, originalPayload.genUiContext),
  };
  const record = requireRecord(host, envelope.sessionId);
  // Root cause of the bug: The old verification only looked at the text, and the attachment-only query that was allowed by the UI would be mistakenly judged to be empty in the CLI.
  if (
    !hasPromptInput(rawPayload.text, rawPayload.attachments) &&
    !rawPayload.conversationQuotes?.length
  ) {
    throw new V4InputAdmissionRejectedError("proto.invalidPayload", "input must not be empty");
  }
  const activeAutomationId = resolveTurnAutomationId({
    automationId: rawPayload.automationId,
  });
  // Bug root cause: Highspeed admission and automation distribution come from different upstreams; when the contract drifts, the
  // automationId, highspeedMeta and acceleration execution material are sent to the same round at the same time. The scheduled execution identity must take priority:
  // It is neither possible to send requests with accelerator card credentials, nor to persist ordinary model output into Highspeed messages.
  const dropsHighspeed =
    activeAutomationId !== undefined &&
    (rawPayload.highspeedMeta !== undefined ||
      isHighspeedProviderId(rawPayload.modelSelection?.providerId));
  const payload: CommandPayloadMap["sendText"] = dropsHighspeed
    ? {
        ...rawPayload,
        highspeedMeta: undefined,
        modelSelection: undefined,
        modelExecution: undefined,
      }
    : rawPayload;
  // The canonical intent must look at the same payload as the admission, otherwise the transcript will leave an acceleration mark without credentials.
  const intentEnvelope = { ...envelope, payload } as CommandEnvelope;
  const attachments = await mapAttachmentRefsToTurnAttachments(record.app, payload.attachments);
  const submittedExecutionState = resolveSubmittedExecutionState(record, payload);
  const submissionIntent = (options: Parameters<typeof inputIntentMetadata>[1]) =>
    inputIntentMetadata(intentEnvelope, {
      ...options,
      ...submittedExecutionState,
      genUiContext: payload.genUiContext,
    });
  const routingMode = host.getInputRoutingMode?.(envelope.sessionId ?? "") ?? null;
  const forceStartNow = payload.requestedDelivery === "startNow";
  // The Core may be completely idle when the leader of the queue is frozen in the composer editing state; if not forced into the queue, startNow will override the frozen item.
  const queueHeadEditLocked =
    !forceStartNow &&
    routingMode === "enqueue" &&
    host.isQueueHeadEditLocked?.(record.app.sessionId) === true;
  // The current round of acceleration is expressed by "standard Selection pointing to acceleration Provider + single execution material"; the judgment must use Family
  // The predicate cannot be compared with a single provider id constant, otherwise the card of the account provider account will be silently discarded as an ordinary round.
  const highspeedExecution: V4TurnExecution | undefined = isHighspeedProviderId(
    payload.modelSelection?.providerId,
  )
    ? payload.modelExecution
    : undefined;
  const highspeedActiveTurn = highspeedExecution
    ? record.app.runtime?.getActiveTurnInfo?.()
    : undefined;
  const highspeedRequiresQueue =
    !forceStartNow &&
    highspeedExecution !== undefined &&
    (record.activeAbortController !== undefined ||
      highspeedActiveTurn !== undefined ||
      routingMode === "enqueue" ||
      routingMode === "guide");

  const queueHighspeedTurn = async (): Promise<CommandResult | undefined> => {
    const highspeedSelection = payload.modelSelection;
    if (!highspeedExecution || !highspeedSelection) {
      throw new V4InputAdmissionRejectedError(
        "fault.command.inputRejected",
        "Highspeed queue requires turn execution material",
      );
    }
    const ordinarySelection = resolveOrdinaryQueueModelSelection(
      record,
      highspeedExecution.selectionFallback?.target,
    );
    const retainQueuedTurnExecution = host.retainQueuedTurnExecution;
    // Bug root cause: Queue once persisted a single round of Highspeed Selection into QueueItem, and undoing the edit will delete it.
    // Revert to Composer and pollute the next fallback. The queue only saves ordinary submission models; speeds up Selection
    // The CLI memory must reside with the same execution bundle as the credentials.
    if (retainQueuedTurnExecution) {
      retainQueuedTurnExecution(record.app.sessionId, envelope.commandId, {
        modelSelection: highspeedSelection,
        modelExecution: highspeedExecution,
      });
    }
    try {
      const requestedDelivery = routingMode === "guide" ? "guide" : "queue";
      const intent = submissionIntent({
        text: payload.text,
        requestedDelivery,
        admittedDelivery: "queue",
        ...(routingMode === "guide" ? { fallbackReasonCode: HIGHSPEED_QUEUE_FALLBACK_REASON } : {}),
        attachmentRefs: payload.attachments,
      });
      intent.modelSelection = ordinarySelection;
      if (!retainQueuedTurnExecution) delete intent.highspeed;
      // Enqueuing is the same as canonical editing enqueuing, only ordinary Selection is submitted: Core uses it to write the session resident model,
      // execution does not enter admissions and is only applied by the staging bundle at the promotion boundary.
      const queued = await startPromptTurn(host, record, {
        content: payload.text,
        ...(payload.browserAmbientContext
          ? { browserAmbientContext: payload.browserAmbientContext }
          : {}),
        inputId: envelope.commandId,
        intent,
        requireQueue: true,
        ...(attachments ? { attachments } : {}),
        toolDisallowlist: payload.toolDisallowlist,
      });
      if (queued.admission.kind !== "queued") {
        throw new V4InputAdmissionRejectedError(
          "fault.command.inputRejected",
          "Highspeed input was not admitted to the queue",
        );
      }
      return {
        type: "inputAccepted",
        delivery: "queue",
        inputId: envelope.commandId,
      };
    } catch (error) {
      if (retainQueuedTurnExecution) {
        host.deleteQueuedTurnExecution?.(record.app.sessionId, envelope.commandId);
      }
      throw error;
    }
  };

  if (highspeedRequiresQueue) {
    // Bug root cause: temporary Highspeed provider cannot guide to the current turn; leave it to Core's requireQueue
    // Atomic admission prevents cross-layer busy snapshots from being started directly with ordinary models after they expire during await.
    return await queueHighspeedTurn();
  }
  const foregroundPromotionLeaseId = forceStartNow ? `send-now:${envelope.commandId}` : undefined;
  let foregroundPromotionLeaseAcquired = false;
  const releaseForegroundPromotionLease = () => {
    if (!foregroundPromotionLeaseAcquired || !foregroundPromotionLeaseId) return;
    record.app.runtime.releaseForegroundPromotionLease(foregroundPromotionLeaseId);
    foregroundPromotionLeaseAcquired = false;
  };
  if (forceStartNow) {
    // Bug root cause: Highspeed prepare makes it easier for "send immediately" to fall into Core busy admission; hold first
    // The front desk leases and preempts the current round to ensure that requestedDelivery=startNow is not silently changed to queue.
    const leaseResult = record.app.runtime.acquireForegroundPromotionLease({
      leaseId: foregroundPromotionLeaseId!,
      mode: "after-current",
      promotedInputId: envelope.commandId,
    });
    if (leaseResult.kind !== "acquired") {
      throw new V4InputAdmissionRejectedError(
        "fault.command.inputRejected",
        "send now foreground promotion is busy",
      );
    }
    foregroundPromotionLeaseAcquired = true;
    try {
      // The delivery of a single message only determines when new input is consumed and cannot bypass the user decision of the existing queue.
      await applyHeldQueueDisposition(
        host,
        record,
        payload.heldQueueDisposition,
        payload.expectedHeldQueueItemIds,
      );
      await preemptActiveTurnAndWait(host, record, {
        abortMessage: "v4 sendText startNow preempts active turn",
        goalPausedMutationReason: "send_now_goal_paused",
        preserveQueueAutoDrainOnCancel: true,
      });
    } catch (error) {
      releaseForegroundPromotionLease();
      throw error;
    }
  }
  if (!forceStartNow) {
    await applyHeldQueueDisposition(
      host,
      record,
      payload.heldQueueDisposition,
      payload.expectedHeldQueueItemIds,
    );
  }
  let started;
  // Attachment command surface: AttachmentRef → TurnAttachment is mapped behind the gate (active turn is excluded).
  try {
    const intent = submissionIntent({
      text: payload.text,
      inputOrigin: payload.inputOrigin,
      botGroupSource: payload.botGroupSource,
      conversationQuotes: payload.conversationQuotes,
      requestedDelivery:
        payload.requestedDelivery ??
        (routingMode === "guide" ? "guide" : routingMode === "enqueue" ? "queue" : "startNow"),
      ...(payload.requestedDelivery !== "guide" && routingMode === "guide" && attachments?.length
        ? { fallbackReasonCode: "guide.attachmentsUnsupported" }
        : {}),
      attachmentRefs: payload.attachments,
      sharedContextRefs: payload.context_refs,
      ...(payload.source ? { source: payload.source } : {}),
    });
    started = await startPromptTurn(host, record, {
      content: payload.text,
      ...(payload.browserAmbientContext
        ? { browserAmbientContext: payload.browserAmbientContext }
        : {}),
      inputId: envelope.commandId,
      // Send immediately is the user's new instruction: after preemption, a new round will be started as normal user messages, as when idle, without any prompts in the middle.
      // Reason for repair: It was originally marked as user_steer after preemption, and the model saw the prompt "Continue in the current round"; this prompt was displayed when MCS was turned off.
      // It also incorporates the tool_result issued by the previous request, and overwrites the cache written by that request.
      intent,
      ...(payload.context_refs ? { sharedContextRefs: payload.context_refs } : {}),
      ...turnBackgroundAttributionOf(payload),
      ...(payload.botDeliveryTarget ? { botDeliveryTarget: payload.botDeliveryTarget } : {}),
      toolDisallowlist: payload.toolDisallowlist,
      ...(payload.modelExecution
        ? { modelExecution: createModelExecutionContext(payload.modelExecution) }
        : {}),
      ...(attachments ? { attachments } : {}),
      // The promotion lease itself belongs to Core busy authority; if requireIdle is not declared,
      // After the preemption is completed, startNow will first fall into the deferred queue, and will be automatically drained after the lease is released.
      ...(forceStartNow ? { requireIdle: true } : {}),
      ...(queueHeadEditLocked ? { requireQueue: true } : {}),
    });
  } catch (error) {
    if (
      highspeedExecution &&
      error instanceof V4PromptRejectedError &&
      error.reasonCode === "activePrompt"
    ) {
      // Root cause of the bug: A reservation may be created between Bootstrap read idle and Core admission.
      // At this time, Highspeed cannot be downgraded and lost, nor can acceleration credentials be inserted into the current turn. Instead, Core is forced to join the team.
      return await queueHighspeedTurn();
    }
    throw error;
  } finally {
    releaseForegroundPromotionLease();
  }
  if (started.admission.kind === "queued") {
    return {
      type: "inputAccepted",
      delivery: "queue",
      inputId: envelope.commandId,
    };
  }
  return {
    type: "inputAccepted",
    delivery: "startNow",
    inputId: envelope.commandId,
  };
}

/** stop: Exactly cancel the runtime foreground execution seen in the projection, and close the active goal to paused. */
async function stop(
  host: V4CommandCoreHost,
  envelope: CommandEnvelope,
): Promise<CommandResult | undefined> {
  const record = requireRecord(host, envelope.sessionId);
  const payload = envelope.payload as CommandPayloadMap["stop"];
  const runtimeStop = record.app.runtime?.stopActiveForegroundExecution?.({
    expectedForegroundExecutionId: payload.expectedForegroundExecutionId,
    reason: "v4 session stopped",
  });
  host.logger?.info?.("v4 stop foreground execution inspected", {
    activeForegroundExecutionId:
      runtimeStop?.kind === "mismatch"
        ? runtimeStop.activeForegroundExecutionId
        : runtimeStop?.kind === "stopped"
          ? runtimeStop.foregroundExecutionId
          : undefined,
    event: "v4.stop.foreground_execution_inspected",
    expectedForegroundExecutionId: payload.expectedForegroundExecutionId,
    module: "bootstrap.pixcode_protocol_v4.commands",
    runtimeStopKind: runtimeStop?.kind ?? "unsupported",
    sessionId: record.app.sessionId,
  });
  if (
    payload.expectedForegroundExecutionId !== undefined &&
    (runtimeStop?.kind === "idle" || runtimeStop?.kind === "mismatch")
  ) {
    // Stop has an asynchronous window from renderer to host; if verifier has ended and the next round has started,
    // Continuing to abort the outer controller will accidentally kill new executions that the user does not see. Execution id does not match only noop.
    throw new V4CommandNoopError("guard.stopTargetChanged");
  }
  if (runtimeStop?.kind === "stopped") {
    // Interrupt the runtime-owned verifier/continuation first, and then wait for the goal pause; otherwise the verifier may be
    // Pause RPC is passed before completion and connected to the next continuation.
    record.activeAbortController?.abort(new Error("v4 session stopped"));
    if ((host.getQueueLength?.(record.app.sessionId) ?? 0) > 0) {
      try {
        // verifier has passed the normal turn catch and cannot rely on TurnComplete(cancelled)
        // Flip the runtime queue gate; explicitly write false to ensure the future queue is held in place.
        await record.app.setQueueAutoDrain(false);
      } catch (error) {
        host.logger?.warn?.("v4 stop failed to hold following queue", {
          error: error instanceof Error ? error.message : String(error),
          sessionId: record.app.sessionId,
        });
      }
    }
    const pausedGoal = await pauseActiveGoal(host, record);
    if (pausedGoal) {
      await host.afterLegacyStateMutation?.(record, "session_stop_goal_paused");
    }
    return undefined;
  }

  // Compatible with compact and older clients: they do not have runtime foreground execution tokens and are still controlled by
  // The bootstrap outer controller provides a cancellation window.
  const hadActivePrompt = Boolean(record.activeAbortController);
  let pausedGoal = false;
  if (hadActivePrompt) {
    pausedGoal = await pauseActiveGoal(host, record);
  }
  record.activeAbortController?.abort(new Error("v4 session stopped"));
  if (pausedGoal) {
    await host.afterLegacyStateMutation?.(record, "session_stop_goal_paused");
  }
  return undefined;
}

/** goal-pause barrier Shared parts:stop and sendQueuedNow(Preemptive retransmission) multiplexing, not copying. */
export async function pauseActiveGoal(
  host: V4CommandCoreHost,
  record: V4SessionRecordView,
): Promise<boolean> {
  // Note: Methods must be called by app (cannot be deconstructed, implementation may rely on this binding).
  const target = await record.app.readTarget();
  if (!target || target.status !== "active") {
    return false;
  }
  try {
    const paused = await record.app.updateTargetStatus("paused");
    return Boolean(paused);
  } catch (error) {
    host.logger?.warn?.("v4 stop failed to pause active goal", {
      error: error instanceof Error ? error.message : String(error),
      sessionId: record.app.sessionId,
    });
    return false;
  }
}

/** Polling, etc. The finally of Bootstrap turn and Core turn release authority. */
export async function waitForSessionIdle(record: V4SessionRecordView): Promise<void> {
  const deadline = Date.now() + IDLE_POLL_TIMEOUT_MS;
  while (true) {
    // Bug root cause: Bootstrap's abort/foreground tag will be cleaned earlier than Core activeTurn, edit here
    // After rewinding within a window, re-admission will receive turn_not_steerable. Core's activeTurn
    // Is the authoritative closing boundary used by prompt admission and must be waited for together.
    const coreTurnActive = record.app.runtime?.getActiveTurnInfo?.() !== undefined;
    if (
      record.activeAbortController === undefined &&
      record.app.runtime?.getActiveForegroundExecutionId?.() === undefined &&
      !coreTurnActive
    ) {
      return;
    }
    if (Date.now() >= deadline) {
      throw new V4SessionIdleTimeoutError(record.app.sessionId);
    }
    await new Promise((resolve) => setTimeout(resolve, IDLE_POLL_INTERVAL_MS));
  }
}

export async function preemptActiveTurnAndWait(
  host: V4CommandCoreHost,
  record: V4SessionRecordView,
  options: {
    abortMessage: string;
    goalPausedMutationReason: string;
    preserveQueueAutoDrainOnCancel?: boolean;
  },
): Promise<void> {
  const bootstrapAbortController = record.activeAbortController;
  // background notification model-only turn by Core runtime command
  // Holds foreground authority independently and will not create Bootstrap activeAbortController.
  // Ignoring this will misjudge idle, and then steer the promoted queue item back to the old notification turn.
  const runtimeStop = record.app.runtime?.stopActiveForegroundExecution?.({
    preserveQueueAutoDrainOnCancel: options.preserveQueueAutoDrainOnCancel === true,
    reason: options.abortMessage,
  });
  if (bootstrapAbortController || runtimeStop?.kind === "stopped") {
    const pausedGoal = await pauseActiveGoal(host, record);
    if (runtimeStop?.kind !== "stopped") {
      bootstrapAbortController?.abort(new Error(options.abortMessage));
    }
    if (pausedGoal) {
      await host.afterLegacyStateMutation?.(record, options.goalPausedMutationReason);
    }
  }
  await waitForSessionIdle(record);
}

export const sessionFlowHandlers = { sendText, stop };
