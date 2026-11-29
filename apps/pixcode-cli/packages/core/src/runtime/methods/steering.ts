import { PLUGIN_DISCOVERY_INPUT } from "@pixcode/contracts";
import { parseRuntimeInputPresentation } from "@pixcode/contracts";
import {
  unpublishedPermissionGrants,
  recoverPendingPermissionGrant,
} from "../permission-grant-recovery.js";
import { runtimeInputMetadata } from "../../agent/runtime-input-presentation.js";
import { refreshWorkspaceTrustAdmission } from "./mcp.js";
import { withConversationQuotes } from "../helpers/conversation-quotes.js";
import {
  CoreErrorType,
  SessionEventType,
  createCoreError,
  createMessageId,
  createQueryId,
  createSessionEvent,
  traceContextToLogContext,
} from "../deps.js";
import type {
  CollaborationMode,
  MessageId,
  ModelSelection,
  ModelSelectionOrigin,
  PendingInputEditLock,
  PendingSteerInputInfo,
  PendingTurnInput,
  QueryId,
  SessionEvent,
  TraceContext,
  TurnSteerInput,
  TurnSteerRejectReason,
  TurnSteerResult,
  TurnSteerSource,
  TurnId,
  TurnInputIntentMetadata,
} from "../deps.js";
import { cloneModelSelection } from "../model-selection.js";
import { acceptSubmissionModelSelection, recordPublishedModelSelection } from "./turn-model.js";
import { createRuntimeModel } from "./runtime-model.js";
import {
  buildUserContentFromTurn,
  measureUtf8Bytes,
  MAX_TURN_STEER_INPUT_BYTES,
  previewInput,
  resolveTurnAttachments,
} from "../helpers/index.js";
import type {
  ActiveTurnKind,
  ActiveTurnSteeringState,
  DrainedPendingInputDiagnostics,
  EditPendingInputOptions,
  EditPendingInputResult,
  LockPendingInputEditResult,
} from "../types.js";
import {
  attachGenUiContext,
  createRuntimeUserEntry,
  realUserRuntimeMetadata,
  type RuntimeMessageEntry,
} from "../../agent/message-history.js";
import type { AgentRuntimeInternal } from "../internal.js";

function hasSteerInput(request: Pick<TurnSteerInput, "attachments" | "input" | "intent">): boolean {
  return (
    request.input.trim().length > 0 ||
    Boolean(request.attachments?.length) ||
    Boolean(request.intent?.conversationQuotes?.length)
  );
}

export async function steerTurn(
  this: AgentRuntimeInternal,
  input: string | TurnSteerInput,
): Promise<TurnSteerResult> {
  const request = typeof input === "string" ? { input } : input;
  const activeTurn = this.activeTurn;
  const inputSize = measureUtf8Bytes(request.input);
  const inputPreview = previewInput(request.input);

  // The attachment input can have no text; the old verification only looks at the input, resulting in accepted attachments not being able to enter the authoritative queue.
  if (!hasSteerInput(request)) {
    return await this.rejectTurnSteer("empty_input", {
      activeTurn,
      expectedTurnId: request.expectedTurnId,
      inputPreview,
      inputSize,
      traceContext: request.traceContext,
    });
  }

  if (inputSize > MAX_TURN_STEER_INPUT_BYTES) {
    return await this.rejectTurnSteer("input_too_large", {
      activeTurn,
      expectedTurnId: request.expectedTurnId,
      inputPreview,
      inputSize,
      traceContext: request.traceContext,
    });
  }

  if (!activeTurn) {
    return await this.rejectTurnSteer("no_active_turn", {
      expectedTurnId: request.expectedTurnId,
      inputPreview,
      inputSize,
      traceContext: request.traceContext,
    });
  }

  if (request.expectedTurnId !== undefined && request.expectedTurnId !== activeTurn.turnId) {
    return await this.rejectTurnSteer("expected_turn_mismatch", {
      activeTurn,
      expectedTurnId: request.expectedTurnId,
      inputPreview,
      inputSize,
      traceContext: request.traceContext,
    });
  }

  if (!activeTurn.steerable) {
    return await this.rejectTurnSteer("turn_not_steerable", {
      activeTurn,
      expectedTurnId: request.expectedTurnId,
      inputPreview,
      inputSize,
      traceContext: request.traceContext,
    });
  }

  const queryId = request.queryId ?? (request.inputId as QueryId | undefined) ?? createQueryId();
  const commandKind = request.commandKind;
  const source: TurnSteerSource | undefined = request.source;
  const delivery = request.delivery;
  const automationId = request.automationId;
  const toolDisallowlist = request.toolDisallowlist;
  const queuePosition = activeTurn.pendingInputs.length;
  const intent = request.intent
    ? {
        ...request.intent,
        admittedDelivery: request.delivery ?? request.intent.admittedDelivery,
        queuePosition,
      }
    : undefined;
  const pendingInput: PendingTurnInput = {
    id:
      request.pendingInputId ??
      request.intent?.queueItemId ??
      this.createPendingInputId(activeTurn.turnId),
    input: request.input,
    queuedAt: new Date(),
    traceId: activeTurn.traceContext.traceId,
    queryId,
    ...(commandKind ? { commandKind } : {}),
    ...(source ? { source } : {}),
    ...(request.inputPresentation ? { inputPresentation: request.inputPresentation } : {}),
    ...(delivery ? { delivery } : {}),
    ...(intent ? { intent } : {}),
    ...(request.attachments ? { attachments: request.attachments } : {}),
    ...(automationId ? { automationId } : {}),
    ...(toolDisallowlist ? { toolDisallowlist } : {}),
    turnId: activeTurn.turnId,
  };
  const selectionAccepted = acceptSubmissionModelSelection(
    this,
    intent,
    activeTurn.traceContext,
    request.modelSelectionScope
      ? {
          selectionScope: request.modelSelectionScope,
          highspeedFallbackSelection: request.highspeedFallbackSelection,
        }
      : undefined,
  );
  activeTurn.pendingInputs.push(pendingInput);
  // Like prompt, the user's hand steers in and gives a new reminder to each run that needs to be decided.
  if (isUserSteer(request)) this.workflowBlockedReminder?.userSpoke();
  const queueLength = activeTurn.pendingInputs.length;
  const event = createSessionEvent(
    SessionEventType.TurnSteerQueued,
    this.sessionId,
    {
      inputId: request.inputId,
      queryId,
      pendingInputId: pendingInput.id,
      input: pendingInput.input,
      inputPreview,
      inputSize,
      ...(commandKind ? { commandKind } : {}),
      ...(source ? { source } : {}),
      ...(request.inputPresentation ? { inputPresentation: request.inputPresentation } : {}),
      ...(delivery ? { delivery } : {}),
      ...(intent ? { intent } : {}),
      ...(automationId ? { automationId } : {}),
      ...(toolDisallowlist ? { toolDisallowlist } : {}),
      targetTurnId: activeTurn.turnId,
      queueLength,
    },
    {
      traceId: activeTurn.traceContext.traceId,
      turnId: activeTurn.turnId,
    },
  );
  await this.appendEvent(event, activeTurn.traceContext);
  await selectionAccepted;
  this.logger?.debug("Turn steer queued", {
    ...traceContextToLogContext(activeTurn.traceContext),
    activeTurnKind: activeTurn.kind,
    activeTurnSteerable: activeTurn.steerable,
    inputId: request.inputId,
    queryId,
    event: "turn.steer.queued",
    expectedTurnId: request.expectedTurnId,
    inputPreview,
    inputSize,
    module: "core.runtime",
    pendingInputId: pendingInput.id,
    queueLength,
    ...(source ? { source } : {}),
    ...(request.inputPresentation ? { inputPresentation: request.inputPresentation } : {}),
    status: "waiting",
    targetTurnId: activeTurn.turnId,
  });

  return {
    kind: "queued",
    pendingInputId: pendingInput.id,
    queueLength,
    turnId: activeTurn.turnId,
  };
}

export async function enqueueDeferredInput(
  this: AgentRuntimeInternal,
  input: string | TurnSteerInput,
): Promise<TurnSteerResult> {
  const request = typeof input === "string" ? { input } : input;
  const inputSize = measureUtf8Bytes(request.input);
  const inputPreview = previewInput(request.input);
  const traceContext = request.traceContext ?? this.rootTraceContext;

  if (!hasSteerInput(request)) {
    return await this.rejectTurnSteer("empty_input", {
      inputPreview,
      inputSize,
      traceContext,
    });
  }

  if (inputSize > MAX_TURN_STEER_INPUT_BYTES) {
    return await this.rejectTurnSteer("input_too_large", {
      inputPreview,
      inputSize,
      traceContext,
    });
  }

  const targetTurnId =
    this.activeTurn?.turnId ??
    this.latestAssistantTurnId ??
    traceContext.turnId ??
    ("deferred" as TurnId);
  const queryId = request.queryId ?? (request.inputId as QueryId | undefined) ?? createQueryId();
  const commandKind = request.commandKind;
  const source: TurnSteerSource | undefined = request.source;
  const delivery = request.delivery ?? "queue";
  const automationId = request.automationId;
  const toolDisallowlist = request.toolDisallowlist;
  const pendingInputId =
    request.pendingInputId ??
    request.intent?.queueItemId ??
    this.createPendingInputId(targetTurnId);
  const projection = await this.rebuildProjection();
  const queueLength = projection.pendingSteerInputs.length + 1;
  const intent = request.intent
    ? {
        ...request.intent,
        admittedDelivery: delivery,
        queuePosition: queueLength - 1,
      }
    : undefined;
  const event = createSessionEvent(
    SessionEventType.TurnSteerQueued,
    this.sessionId,
    {
      ...(request.inputId ? { inputId: request.inputId } : {}),
      queryId,
      pendingInputId,
      input: request.input,
      inputPreview,
      inputSize,
      ...(commandKind ? { commandKind } : {}),
      ...(source ? { source } : {}),
      ...(request.inputPresentation ? { inputPresentation: request.inputPresentation } : {}),
      delivery,
      ...(intent ? { intent } : {}),
      ...(automationId ? { automationId } : {}),
      ...(toolDisallowlist ? { toolDisallowlist } : {}),
      targetTurnId,
      queueLength,
    },
    {
      traceId: traceContext.traceId,
      turnId: targetTurnId,
    },
  );
  await this.appendEvent(event, traceContext);
  await acceptSubmissionModelSelection(
    this,
    intent,
    traceContext,
    request.modelSelectionScope
      ? {
          selectionScope: request.modelSelectionScope,
          highspeedFallbackSelection: request.highspeedFallbackSelection,
        }
      : undefined,
  );
  this.logger?.debug("Deferred input queued", {
    ...traceContextToLogContext(traceContext),
    delivery,
    event: "turn.deferred_input.queued",
    inputId: request.inputId,
    inputPreview,
    inputSize,
    module: "core.runtime",
    pendingInputId,
    queueLength,
    status: "waiting",
    targetTurnId,
  });

  return {
    kind: "queued",
    pendingInputId,
    queueLength,
    turnId: targetTurnId,
  };
}

export function beginActiveTurn(
  this: AgentRuntimeInternal,
  turnId: TurnId,
  traceContext: TraceContext,
  kind: ActiveTurnKind,
  steerable: boolean,
  options?: { inputId?: string },
): ActiveTurnSteeringState {
  if (this.activeTurn) {
    throw createTurnInProgressError(kind, this.activeTurn.turnId, turnId);
  }
  const reservation = this.activeTurnStartReservation;
  if (reservation && reservation.turnId !== turnId) {
    throw createTurnInProgressError(kind, reservation.turnId, turnId);
  }

  const activeTurn: ActiveTurnSteeringState = {
    goalStateChangeReminderDeferralOpen: false,
    kind,
    pendingInputs: [],
    steerable,
    traceContext,
    turnId,
    ...(options?.inputId === undefined ? {} : { inputId: options.inputId }),
  };
  this.activeTurnStartReservation = undefined;
  this.activeTurn = activeTurn;
  return activeTurn;
}

export function reserveTurnStart(
  this: AgentRuntimeInternal,
  turnId: TurnId,
  traceContext: TraceContext,
  kind: ActiveTurnKind,
): void {
  if (this.activeTurn) {
    throw createTurnInProgressError(kind, this.activeTurn.turnId, turnId);
  }
  if (this.activeTurnStartReservation) {
    throw createTurnInProgressError(kind, this.activeTurnStartReservation.turnId, turnId);
  }
  this.activeTurnStartReservation = {
    kind,
    traceContext,
    turnId,
  };
}

export function releaseTurnStart(this: AgentRuntimeInternal, turnId: TurnId): void {
  if (this.activeTurnStartReservation?.turnId === turnId) {
    this.activeTurnStartReservation = undefined;
  }
}

export function finishActiveTurn(
  this: AgentRuntimeInternal,
  activeTurn: ActiveTurnSteeringState | undefined,
): void {
  if (activeTurn !== undefined && this.activeTurn === activeTurn) {
    this.activeTurn = undefined;
  }
}

export function createPendingInputId(this: AgentRuntimeInternal, turnId: TurnId): string {
  this.pendingInputSequence += 1;
  return `pending_${turnId}_${this.pendingInputSequence}`;
}

function createTurnInProgressError(
  kind: ActiveTurnKind,
  activeTurnId: TurnId,
  nextTurnId: TurnId,
): Error {
  return createCoreError(
    CoreErrorType.TurnInProgress,
    `Cannot start ${kind} turn while another turn is active`,
    {
      context: {
        activeTurnId,
        nextTurnId,
      },
      recoverable: true,
    },
  );
}

export async function rejectTurnSteer(
  this: AgentRuntimeInternal,
  reason: TurnSteerRejectReason,
  options: {
    activeTurn?: ActiveTurnSteeringState;
    expectedTurnId?: TurnId;
    inputPreview?: string;
    inputSize?: number;
    traceContext?: TraceContext;
  },
): Promise<TurnSteerResult> {
  const traceContext =
    options.activeTurn?.traceContext ?? options.traceContext ?? this.rootTraceContext;
  const event = createSessionEvent(
    SessionEventType.TurnSteerRejected,
    this.sessionId,
    {
      activeTurnId: options.activeTurn?.turnId,
      expectedTurnId: options.expectedTurnId,
      inputPreview: options.inputPreview,
      inputSize: options.inputSize,
      reason,
    },
    {
      traceId: traceContext.traceId,
      turnId: options.activeTurn?.turnId,
    },
  );
  await this.appendEvent(event, traceContext);
  this.logger?.debug("Turn steer rejected", {
    ...traceContextToLogContext(traceContext),
    activeQueueLength: options.activeTurn?.pendingInputs.length,
    activeTurnId: options.activeTurn?.turnId,
    activeTurnKind: options.activeTurn?.kind,
    activeTurnSteerable: options.activeTurn?.steerable,
    event: "turn.steer.rejected",
    expectedTurnId: options.expectedTurnId,
    inputPreview: options.inputPreview,
    inputSize: options.inputSize,
    module: "core.runtime",
    reason,
    status: "completed",
  });
  return {
    activeTurnId: options.activeTurn?.turnId,
    kind: "rejected",
    reason,
  };
}

export function hasPendingInput(
  this: AgentRuntimeInternal,
  activeTurn: ActiveTurnSteeringState,
): boolean {
  return this.activeTurn === activeTurn && activeTurn.pendingInputs.length > 0;
}

function pendingInputDelivery(pendingInput: PendingTurnInput | undefined): "guide" | "queue" {
  const delivery = pendingInput?.delivery ?? pendingInput?.intent?.admittedDelivery;
  return delivery === "guide" ? "guide" : "queue";
}

function isInlineGuide(pendingInput: PendingTurnInput): boolean {
  return (
    pendingInput.commandKind !== "sendGoalCommand" &&
    pendingInput.commandKind !== "compact" &&
    pendingInputDelivery(pendingInput) === "guide"
  );
}

/**
 * The user personally steers the incoming input (App, remote control, and bot are all marked `user_steer`). The coordinator, mailbox, and tool follow-up also use steer,
 * They don't count. This criterion is shared when joining the queue and when taking it out; the metadata written into the history after taking it out will not leave a mark when it is attached or sourced.
 * Therefore, we cannot extrapolate from history.
 */
function isUserSteer(input: Pick<PendingTurnInput, "inputPresentation">): boolean {
  return input.inputPresentation === "user_steer";
}

function firstInlineGuideIndex(activeTurn: ActiveTurnSteeringState): number {
  // pendingInputs carries both future queue and current-turn guide, only checking
  // Array queue head, causing the ordinary message that enters the queue first to permanently block subsequent explicit guides. Delivery is the consumption lane;
  // Here only the admission FIFO is maintained within the guide subsequence, and the ordinary queue remains in place waiting for outer promotion.
  return activeTurn.pendingInputs.findIndex(isInlineGuide);
}

function withQueryId(traceContext: TraceContext, queryId: QueryId | undefined): TraceContext {
  return queryId ? { ...traceContext, queryId } : traceContext;
}

export function hasInlineGuidePendingInput(
  this: AgentRuntimeInternal,
  activeTurn: ActiveTurnSteeringState,
): boolean {
  const guideIndex = firstInlineGuideIndex(activeTurn);
  const pendingInput = guideIndex >= 0 ? activeTurn.pendingInputs[guideIndex] : undefined;
  return (
    this.activeTurn === activeTurn &&
    !this.permissionFullAccessPending &&
    !this.queueExternalDrainActive &&
    !this.pendingInputReservations.has(pendingInput?.id ?? "") &&
    pendingInput?.commandKind !== "sendGoalCommand" &&
    pendingInput?.commandKind !== "compact" &&
    pendingInputDelivery(pendingInput) === "guide"
  );
}

/**
 * current product turn quilt stop/interrupted,or FIFO barrier Block security inline when, take the unconsumed
 * guide is converted to a normal queue in place. Normally consumable text-only guides continue to run within the current active turn.
 */
export async function fallbackPendingGuidesToQueue(
  this: AgentRuntimeInternal,
  options: {
    activeTurn: ActiveTurnSteeringState;
    events?: SessionEvent[];
    reasonCode: "guide.noToolBoundary" | "guide.turnInterrupted";
    traceContext: TraceContext;
  },
): Promise<number> {
  if (this.activeTurn !== options.activeTurn) return 0;
  let changed = 0;
  for (const pendingInput of options.activeTurn.pendingInputs) {
    if (pendingInputDelivery(pendingInput) !== "guide") continue;
    const intent = pendingInput.intent
      ? {
          ...pendingInput.intent,
          admittedDelivery: "queue" as const,
          fallbackReasonCode: options.reasonCode,
        }
      : undefined;
    const event = this.createEvent(
      SessionEventType.TurnSteerDeliveryChanged,
      {
        admittedDelivery: "queue",
        fallbackReasonCode: options.reasonCode,
        ...(intent ? { intent } : {}),
        pendingInputId: pendingInput.id,
        requestedDelivery: "guide",
        targetTurnId: options.activeTurn.turnId,
      },
      options.traceContext,
    );
    await this.appendEvent(event, options.traceContext);
    options.events?.push(event);
    pendingInput.delivery = "queue";
    if (intent) pendingInput.intent = intent;
    changed += 1;
    this.logger?.debug("Guide input fell back to ordinary queue", {
      ...traceContextToLogContext(options.traceContext),
      event: "turn.guide.fell_back",
      fallbackReasonCode: options.reasonCode,
      module: "core.runtime",
      pendingInputId: pendingInput.id,
      status: "completed",
      targetTurnId: options.activeTurn.turnId,
    });
  }
  return changed;
}

async function pendingInputTargetTurnId(
  runtime: AgentRuntimeInternal,
  pendingInputId: string,
): Promise<TurnId | undefined> {
  const active = runtime.activeTurn?.pendingInputs.find((item) => item.id === pendingInputId);
  if (active) return active.turnId;
  const projection = await runtime.rebuildProjection();
  return projection.pendingSteerInputs.find((item) => item.pendingInputId === pendingInputId)
    ?.targetTurnId;
}

async function appendPendingInputDispatch(
  runtime: AgentRuntimeInternal,
  options: {
    pendingInputId: string;
    reservationId?: string;
    state: "queued" | "reserved" | "promoting";
    targetTurnId: TurnId;
    traceContext: TraceContext;
  },
): Promise<void> {
  const event = createSessionEvent(
    SessionEventType.TurnSteerDispatchChanged,
    runtime.sessionId,
    {
      pendingInputId: options.pendingInputId,
      ...(options.reservationId ? { reservationId: options.reservationId } : {}),
      state: options.state,
      targetTurnId: options.targetTurnId,
    },
    { traceId: options.traceContext.traceId, turnId: options.targetTurnId },
  );
  await runtime.appendEvent(event, options.traceContext);
}

async function settleRemovedSessionInput(
  runtime: AgentRuntimeInternal,
  pendingInputId: string,
  reason: "user_removed" | "promoted",
): Promise<void> {
  if (reason !== "user_removed") return;
  // Only deleting the memory queue/event will leave the admitted durable session_input.
  // After LRU is eliminated, commands/query will return to unknown, and CLI restart will falsely report user active deletion as unknown.
  // inputDiscardedOnRestart. Write the canceled final state first, and the UI queue is not allowed to disappear first when it fails.
  await runtime.sessionStore?.settleSessionInput?.({
    id: pendingInputId,
    sessionID: runtime.sessionId,
    status: "cancelled",
    reason: "user_removed",
  });
}

async function persistSessionInputUpdates(
  runtime: AgentRuntimeInternal,
  updates: Array<{ id: string; text?: string; queuePosition?: number }>,
): Promise<void> {
  await runtime.sessionStore?.updateSessionInputs?.({
    sessionID: runtime.sessionId,
    updates,
  });
}

export async function reservePendingInputById(
  this: AgentRuntimeInternal,
  options: {
    pendingInputId: string;
    reservationId: string;
    traceContext: TraceContext;
  },
): Promise<boolean> {
  // Edit locks and reservations are mutually exclusive: frozen items cannot be sent immediately or automatically resumed and promoted.
  if (
    this.permissionFullAccessPending ||
    this.pendingInputReservations.has(options.pendingInputId) ||
    this.pendingInputEditLocks.has(options.pendingInputId)
  )
    return false;
  if (unpublishedPermissionGrants.has(this)) await recoverPendingPermissionGrant(this);
  const targetTurnId = await pendingInputTargetTurnId(this, options.pendingInputId);
  // There is await above rebuildProjection; it must be reviewed before locking to prevent both ends from reading unoccupied data at the same time.
  if (
    !targetTurnId ||
    this.permissionFullAccessPending ||
    this.pendingInputReservations.has(options.pendingInputId) ||
    this.pendingInputEditLocks.has(options.pendingInputId)
  )
    return false;
  this.pendingInputReservations.set(options.pendingInputId, options.reservationId);
  try {
    await appendPendingInputDispatch(this, {
      ...options,
      state: "reserved",
      targetTurnId,
    });
    return true;
  } catch (error) {
    this.pendingInputReservations.delete(options.pendingInputId);
    throw error;
  }
}

export async function markPendingInputPromoting(
  this: AgentRuntimeInternal,
  options: {
    pendingInputId: string;
    reservationId: string;
    traceContext: TraceContext;
  },
): Promise<boolean> {
  if (this.pendingInputReservations.get(options.pendingInputId) !== options.reservationId) {
    return false;
  }
  const targetTurnId = await pendingInputTargetTurnId(this, options.pendingInputId);
  if (!targetTurnId) return false;
  await appendPendingInputDispatch(this, {
    ...options,
    state: "promoting",
    targetTurnId,
  });
  return true;
}

export async function releasePendingInputReservation(
  this: AgentRuntimeInternal,
  options: {
    pendingInputId: string;
    reservationId: string;
    traceContext: TraceContext;
  },
): Promise<boolean> {
  if (this.pendingInputReservations.get(options.pendingInputId) !== options.reservationId) {
    return false;
  }
  const targetTurnId = await pendingInputTargetTurnId(this, options.pendingInputId);
  this.pendingInputReservations.delete(options.pendingInputId);
  if (!targetTurnId) return true;
  try {
    await appendPendingInputDispatch(this, {
      pendingInputId: options.pendingInputId,
      state: "queued",
      targetTurnId,
      traceContext: options.traceContext,
    });
  } catch (error) {
    // When event writing fails, the reservation must still be maintained and cannot be executed repeatedly by the second end.
    this.pendingInputReservations.set(options.pendingInputId, options.reservationId);
    throw error;
  }
  return true;
}

/**
 * (v4 queue single item management): Remove one item from the pendingInputs of the current active turn by id.
 * Send TurnSteerDiscarded([id]). v4 ProductProjection has consumed this event and removed the corresponding queue row.
 * The old architecture queue is renderer-local and has no single item op; v4 queue needs this native capability after moving into CLI projection.
 * Returns whether to remove (miss id / no active turn → false).
 */
export async function removePendingInputById(
  this: AgentRuntimeInternal,
  options: {
    pendingInputId: string;
    reason: "user_removed" | "promoted";
    reservationId?: string;
    traceContext: TraceContext;
  },
): Promise<boolean> {
  const reservationId = this.pendingInputReservations.get(options.pendingInputId);
  if (reservationId && reservationId !== options.reservationId) return false;
  // Frozen items can only be changed by editor submission or unlocking; single item deletion cannot exceed the edit lock.
  if (this.pendingInputEditLocks.has(options.pendingInputId)) return false;
  const activeTurn = this.activeTurn;
  const index =
    activeTurn?.pendingInputs.findIndex(
      (pendingInput) => pendingInput.id === options.pendingInputId,
    ) ?? -1;
  if (!activeTurn || index < 0) {
    // held falls back (queue remains held after stop/completion): held items only exist in
    // Event log/projection (active turn has ended), press the projection position and then add TurnSteerDiscarded.
    return this.discardHeldPendingInputById(
      options.pendingInputId,
      options.traceContext,
      options.reservationId,
      options.reason,
    );
  }
  await settleRemovedSessionInput(this, options.pendingInputId, options.reason);
  activeTurn.pendingInputs.splice(index, 1);
  const event = createSessionEvent(
    SessionEventType.TurnSteerDiscarded,
    this.sessionId,
    {
      pendingInputIds: [options.pendingInputId],
      reason: options.reason,
      targetTurnId: activeTurn.turnId,
    },
    {
      traceId: activeTurn.traceContext.traceId,
      turnId: activeTurn.turnId,
    },
  );
  await this.appendEvent(event, options.traceContext);
  this.pendingInputReservations.delete(options.pendingInputId);
  this.logger?.debug("Turn steer item removed", {
    ...traceContextToLogContext(options.traceContext),
    event: "turn.steer.removed",
    module: "core.runtime",
    pendingInputId: options.pendingInputId,
    status: "completed",
    targetTurnId: activeTurn.turnId,
  });
  return true;
}

/**
 * The held items are discarded by id (implementation of heldQueueDisposition=clearQueueAndSend):
 * After the active turn ends, the pendingInputs memory state dies, and the authority of the held queue is in the event log——
 * After projection back-checking, this item has not yet been found. drain/discard Supplementary TurnSteerDiscarded(user_removed).
 */
export async function discardHeldPendingInputById(
  this: AgentRuntimeInternal,
  pendingInputId: string,
  traceContext: TraceContext,
  reservationId?: string,
  reason: "user_removed" | "promoted" = "user_removed",
): Promise<boolean> {
  const currentReservation = this.pendingInputReservations.get(pendingInputId);
  if (currentReservation && currentReservation !== reservationId) return false;
  const projection = await this.rebuildProjection();
  const held = projection.pendingSteerInputs.find((item) => item.pendingInputId === pendingInputId);
  if (!held) return false;
  await settleRemovedSessionInput(this, pendingInputId, reason);
  const event = createSessionEvent(
    SessionEventType.TurnSteerDiscarded,
    this.sessionId,
    {
      pendingInputIds: [pendingInputId],
      reason,
      targetTurnId: held.targetTurnId,
    },
    {
      traceId: traceContext.traceId,
      turnId: held.targetTurnId,
    },
  );
  await this.appendEvent(event, traceContext);
  this.pendingInputReservations.delete(pendingInputId);
  this.logger?.debug("Turn steer item removed", {
    ...traceContextToLogContext(traceContext),
    event: "turn.steer.removed",
    module: "core.runtime",
    pendingInputId,
    status: "completed",
    targetTurnId: held.targetTurnId,
  });
  return true;
}

/**
 * Clear all queued inputs (implementation of heldQueueDisposition=clearQueueAndSend):
 * First pick the active turn memory item (to prevent subsequent roundtrip drain), and then press the projection to clear the held residue.
 * Returns the number of discarded items.
 */
export async function clearAllPendingInputs(
  this: AgentRuntimeInternal,
  traceContext: TraceContext,
): Promise<number> {
  let cleared = 0;
  // "Clear the queue and send" is the user's explicit processing of all confirmed items, and the frozen items are also deleted; the editor initiates the projection from
  // Enter the invalid state after seeing that the item does not exist.
  // The root cause of the bug: the lock table was cleared once at the beginning, and when the writing of the discard event failed, the item still remained in the projection (the lock was still displayed),
  // The runtime is no longer locked: the release returns false, and the deletion guard fails. The lock lives and dies with the item: it is only deleted after the discard event is written.
  const releaseLocks = (pendingInputIds: readonly string[]) => {
    for (const pendingInputId of pendingInputIds) this.pendingInputEditLocks.delete(pendingInputId);
  };
  const activeTurn = this.activeTurn;
  if (activeTurn && activeTurn.pendingInputs.length > 0) {
    for (const item of activeTurn.pendingInputs) {
      await settleRemovedSessionInput(this, item.id, "user_removed");
    }
    const removed = activeTurn.pendingInputs.splice(0);
    cleared += removed.length;
    const event = createSessionEvent(
      SessionEventType.TurnSteerDiscarded,
      this.sessionId,
      {
        pendingInputIds: removed.map((item) => item.id),
        reason: "user_removed",
        targetTurnId: activeTurn.turnId,
      },
      {
        traceId: activeTurn.traceContext.traceId,
        turnId: activeTurn.turnId,
      },
    );
    await this.appendEvent(event, traceContext);
    releaseLocks(removed.map((item) => item.id));
  }
  const projection = await this.rebuildProjection();
  const heldByTurn = new Map<TurnId, PendingSteerInputInfo[]>();
  for (const item of projection.pendingSteerInputs) {
    const group = heldByTurn.get(item.targetTurnId) ?? [];
    group.push(item);
    heldByTurn.set(item.targetTurnId, group);
  }
  for (const [targetTurnId, group] of heldByTurn) {
    for (const item of group) {
      await settleRemovedSessionInput(this, item.pendingInputId, "user_removed");
    }
    cleared += group.length;
    const event = createSessionEvent(
      SessionEventType.TurnSteerDiscarded,
      this.sessionId,
      {
        pendingInputIds: group.map((item) => item.pendingInputId),
        reason: "user_removed",
        targetTurnId,
      },
      {
        traceId: traceContext.traceId,
        turnId: targetTurnId,
      },
    );
    await this.appendEvent(event, traceContext);
    releaseLocks(group.map((item) => item.pendingInputId));
  }
  return cleared;
}

/** Press edit and write back to synthesize a new intent; the default fields retain their original values. */
function editedIntent(
  intent: TurnInputIntentMetadata | undefined,
  options: EditPendingInputOptions,
): TurnInputIntentMetadata | undefined {
  if (!intent) return undefined;
  const next: TurnInputIntentMetadata = {
    ...intent,
    ...(options.newText !== undefined ? { text: options.newText } : {}),
    ...(options.attachmentRefs ? { attachmentRefs: options.attachmentRefs } : {}),
    ...(options.conversationQuotes ? { conversationQuotes: options.conversationQuotes } : {}),
    ...(options.modelSelection
      ? { modelSelection: cloneModelSelection(options.modelSelection) }
      : {}),
    ...(options.mode ? { mode: options.mode } : {}),
    ...(options.planEnabled !== undefined ? { planEnabled: options.planEnabled } : {}),
  };
  if (options.dropHighspeed) delete next.highspeed;
  return next;
}

/** Editor lock ruling: If you carry the editorId, you must still hold the lock; if you do not carry it, you cannot rewrite other people's frozen items. */
function editLockVerdict(
  runtime: AgentRuntimeInternal,
  options: EditPendingInputOptions,
): "ok" | "editLocked" | "lockLost" {
  const lock = runtime.pendingInputEditLocks.get(options.pendingInputId);
  if (options.editorId !== undefined) {
    return lock?.editorId === options.editorId ? "ok" : "lockLost";
  }
  return lock ? "editLocked" : "ok";
}

/**
 * (v4 queue single item editing): Replace the queue input in place by id, and resend TurnSteerQueued (same id).
 * v4 reducer's onTurnSteerQueued updates the same id in place (retains the position). Write back in composer editing state at the same time
 * Change the attachment and submit the configuration, and release the edit lock in the same call. There is no intermediate state of "unlocked but the content remains".
 */
export async function editPendingInputById(
  this: AgentRuntimeInternal,
  options: EditPendingInputOptions & { traceContext: TraceContext },
): Promise<EditPendingInputResult> {
  const verdict = editLockVerdict(this, options);
  if (verdict !== "ok") return verdict;
  const activeTurn = this.activeTurn;
  const pendingInput = activeTurn?.pendingInputs.find((item) => item.id === options.pendingInputId);
  if (!activeTurn || !pendingInput) {
    // held fallback: held items are only in event log/projection, after projection positioning
    // Resend with the same id TurnSteerQueued (v4 reducer updates in place and keeps the position).
    const projection = await this.rebuildProjection();
    const held = projection.pendingSteerInputs.find(
      (item) => item.pendingInputId === options.pendingInputId,
    );
    if (!held) return "missing";
    const input = options.newText ?? held.input;
    if (options.newText !== undefined)
      await persistSessionInputUpdates(this, [{ id: held.pendingInputId, text: input }]);
    const intent = editedIntent(held.intent, options);
    const event = createSessionEvent(
      SessionEventType.TurnSteerQueued,
      this.sessionId,
      {
        pendingInputId: held.pendingInputId,
        input,
        inputPreview: previewInput(input),
        inputSize: measureUtf8Bytes(input),
        ...(held.commandKind ? { commandKind: held.commandKind } : {}),
        ...(intent ? { intent } : {}),
        ...(held.automationId ? { automationId: held.automationId } : {}),
        ...(held.toolDisallowlist ? { toolDisallowlist: held.toolDisallowlist } : {}),
        queueLength: projection.pendingSteerInputs.length,
        targetTurnId: held.targetTurnId,
      },
      {
        traceId: options.traceContext.traceId,
        turnId: held.targetTurnId,
      },
    );
    await this.appendEvent(event, options.traceContext);
    await releaseEditLockAfterEdit(this, held.pendingInputId, held.targetTurnId, options);
    return "edited";
  }
  if (options.newText !== undefined) {
    await persistSessionInputUpdates(this, [{ id: pendingInput.id, text: options.newText }]);
    pendingInput.input = options.newText;
  }
  // Canonical text must be synchronized after editing the body, otherwise the old body will be displayed when structured references are restored.
  pendingInput.intent = editedIntent(pendingInput.intent, options);
  if (options.attachments) pendingInput.attachments = options.attachments;
  const event = createSessionEvent(
    SessionEventType.TurnSteerQueued,
    this.sessionId,
    {
      pendingInputId: pendingInput.id,
      queryId: pendingInput.queryId,
      input: pendingInput.input,
      inputPreview: previewInput(pendingInput.input),
      inputSize: measureUtf8Bytes(pendingInput.input),
      ...(pendingInput.commandKind ? { commandKind: pendingInput.commandKind } : {}),
      ...(pendingInput.delivery ? { delivery: pendingInput.delivery } : {}),
      ...(pendingInput.inputPresentation
        ? { inputPresentation: pendingInput.inputPresentation }
        : {}),
      ...(pendingInput.intent ? { intent: pendingInput.intent } : {}),
      ...(pendingInput.automationId ? { automationId: pendingInput.automationId } : {}),
      ...(pendingInput.toolDisallowlist ? { toolDisallowlist: pendingInput.toolDisallowlist } : {}),
      queueLength: activeTurn.pendingInputs.length,
      targetTurnId: activeTurn.turnId,
    },
    {
      traceId: activeTurn.traceContext.traceId,
      turnId: activeTurn.turnId,
    },
  );
  await this.appendEvent(event, options.traceContext);
  await releaseEditLockAfterEdit(this, pendingInput.id, activeTurn.turnId, options);
  return "edited";
}

async function releaseEditLockAfterEdit(
  runtime: AgentRuntimeInternal,
  pendingInputId: string,
  targetTurnId: TurnId,
  options: EditPendingInputOptions & { traceContext: TraceContext },
): Promise<void> {
  const lock = runtime.pendingInputEditLocks.get(pendingInputId);
  // The lock may have been released by other parties during editing; only the lock held by this call is released.
  if (!lock || options.editorId === undefined || lock.editorId !== options.editorId) return;
  await commitEditLockRelease(runtime, pendingInputId, targetTurnId, options.traceContext);
}

/**
 * The only writing point for unlocking (shared with edit submission and cancel/unlock): write the unlock event first, and then delete the memory lock after success.
 * Root cause of the bug: I deleted the memory lock first and then wrote the event. When the write failed, the projection still showed the lock, but the runtime had no lock.
 * Unlock the guards that return false and delete/rearrange/send immediately. Locks and events live and die together, and there is no need to roll back on failure.
 */
async function commitEditLockRelease(
  runtime: AgentRuntimeInternal,
  pendingInputId: string,
  targetTurnId: TurnId,
  traceContext: TraceContext,
): Promise<void> {
  await appendPendingInputEditLock(runtime, { pendingInputId, targetTurnId, traceContext });
  runtime.pendingInputEditLocks.delete(pendingInputId);
}

async function appendPendingInputEditLock(
  runtime: AgentRuntimeInternal,
  options: {
    pendingInputId: string;
    editLock?: PendingInputEditLock;
    targetTurnId: TurnId;
    traceContext: TraceContext;
  },
): Promise<void> {
  const event = createSessionEvent(
    SessionEventType.TurnSteerEditLockChanged,
    runtime.sessionId,
    {
      pendingInputId: options.pendingInputId,
      targetTurnId: options.targetTurnId,
      ...(options.editLock ? { editLock: { ...options.editLock } } : {}),
    },
    { traceId: options.traceContext.traceId, turnId: options.targetTurnId },
  );
  await runtime.appendEvent(event, options.traceContext);
}

/**
 * Composer edit mode freeze (docs/ui/composer-edit-mode.md): lock and reservation are mutually exclusive, only for those still in the queue
 * The item takes effect; repeated locking of the same editor is idempotent. The lock only lives in the current CLI process and no timeout is used to release it.
 */
export async function lockPendingInputEdit(
  this: AgentRuntimeInternal,
  options: {
    pendingInputId: string;
    editLock: PendingInputEditLock;
    traceContext: TraceContext;
  },
): Promise<LockPendingInputEditResult> {
  const decide = (): LockPendingInputEditResult | undefined => {
    if (this.pendingInputReservations.has(options.pendingInputId)) return "reserved";
    const current = this.pendingInputEditLocks.get(options.pendingInputId);
    if (current) return current.editorId === options.editLock.editorId ? "locked" : "lockedByOther";
    return undefined;
  };
  const early = decide();
  if (early) return early;
  const targetTurnId = await pendingInputTargetTurnId(this, options.pendingInputId);
  if (!targetTurnId) return "missing";
  // The above await period may have been reserved or locked by other editors. Please review before locking.
  const late = decide();
  if (late) return late;
  this.pendingInputEditLocks.set(options.pendingInputId, { ...options.editLock });
  try {
    await appendPendingInputEditLock(this, {
      pendingInputId: options.pendingInputId,
      editLock: options.editLock,
      targetTurnId,
      traceContext: options.traceContext,
    });
  } catch (error) {
    this.pendingInputEditLocks.delete(options.pendingInputId);
    throw error;
  }
  return "locked";
}

/** Release the edit lock: the initiator cancels, self-recovers after refreshing, or other terminals manually release it when the initiator is offline. Returns false if no lock is available. */
export async function releasePendingInputEdit(
  this: AgentRuntimeInternal,
  options: { pendingInputId: string; traceContext: TraceContext },
): Promise<boolean> {
  if (!this.pendingInputEditLocks.has(options.pendingInputId)) return false;
  const targetTurnId = await pendingInputTargetTurnId(this, options.pendingInputId);
  if (!targetTurnId) {
    // When the item has been consumed or deleted, the lock disappears with the item and no longer needs to be projected.
    this.pendingInputEditLocks.delete(options.pendingInputId);
    return true;
  }
  await commitEditLockRelease(this, options.pendingInputId, targetTurnId, options.traceContext);
  return true;
}

export function getPendingInputEditLock(
  this: AgentRuntimeInternal,
  pendingInputId: string,
): PendingInputEditLock | undefined {
  const lock = this.pendingInputEditLocks.get(pendingInputId);
  return lock ? { ...lock } : undefined;
}

/**
 * (v4 queue rearrangement): Move pendingInputId before beforePendingInputId (null = move to the end of the queue),
 * Send TurnSteerReordered(new order). v4 reducer rearranges queue rows in new order. miss → false.
 */
export async function reorderPendingInput(
  this: AgentRuntimeInternal,
  options: {
    pendingInputId: string;
    beforePendingInputId: string | null;
    traceContext: TraceContext;
  },
): Promise<boolean> {
  if (this.pendingInputEditLocks.has(options.pendingInputId)) return false;
  const activeTurn = this.activeTurn;
  const fromIndexActive =
    activeTurn?.pendingInputs.findIndex((item) => item.id === options.pendingInputId) ?? -1;
  if (!activeTurn || fromIndexActive < 0) {
    // held: TurnSteerReordered (v4 reducer rearranges in new order) after rearrangement in projection order.
    const projection = await this.rebuildProjection();
    const heldIds = projection.pendingSteerInputs.map((item) => item.pendingInputId);
    const fromIndex = heldIds.indexOf(options.pendingInputId);
    if (fromIndex < 0) return false;
    heldIds.splice(fromIndex, 1);
    if (options.beforePendingInputId === null) {
      heldIds.push(options.pendingInputId);
    } else {
      const beforeIndex = heldIds.indexOf(options.beforePendingInputId);
      if (beforeIndex < 0) {
        heldIds.push(options.pendingInputId);
      } else {
        heldIds.splice(beforeIndex, 0, options.pendingInputId);
      }
    }
    await persistSessionInputUpdates(
      this,
      heldIds.map((id, queuePosition) => ({ id, queuePosition })),
    );
    const targetTurnId =
      projection.pendingSteerInputs.find((item) => item.pendingInputId === options.pendingInputId)
        ?.targetTurnId ?? projection.pendingSteerInputs[0]!.targetTurnId;
    const event = createSessionEvent(
      SessionEventType.TurnSteerReordered,
      this.sessionId,
      {
        orderedPendingInputIds: heldIds,
        targetTurnId,
      },
      {
        traceId: options.traceContext.traceId,
        turnId: targetTurnId,
      },
    );
    await this.appendEvent(event, options.traceContext);
    return true;
  }
  const items = [...activeTurn.pendingInputs];
  const fromIndex = items.findIndex((item) => item.id === options.pendingInputId);
  if (fromIndex < 0) return false;
  const [moved] = items.splice(fromIndex, 1);
  if (!moved) return false;
  if (options.beforePendingInputId === null) {
    items.push(moved);
  } else {
    const beforeIndex = items.findIndex((item) => item.id === options.beforePendingInputId);
    if (beforeIndex < 0) {
      // The target anchor point has disappeared → return to the end of the queue without losing items.
      items.push(moved);
    } else {
      items.splice(beforeIndex, 0, moved);
    }
  }
  // Just rearranging the array without updating intent.queuePosition will make the live queue order correct.
  // However, after drain, the transcript is written back to the old position at the time of admission, resulting in a bifurcation of hot and cold projections.
  const reorderedItems = items.map((item, index) =>
    item.intent ? { ...item, intent: { ...item.intent, queuePosition: index } } : item,
  );
  await persistSessionInputUpdates(
    this,
    reorderedItems.map((item, queuePosition) => ({ id: item.id, queuePosition })),
  );
  activeTurn.pendingInputs.splice(0, activeTurn.pendingInputs.length, ...reorderedItems);
  const event = createSessionEvent(
    SessionEventType.TurnSteerReordered,
    this.sessionId,
    {
      orderedPendingInputIds: reorderedItems.map((item) => item.id),
      targetTurnId: activeTurn.turnId,
    },
    {
      traceId: activeTurn.traceContext.traceId,
      turnId: activeTurn.turnId,
    },
  );
  await this.appendEvent(event, options.traceContext);
  return true;
}

/**
 * (v4 setAutoDrain): Toggle queue autoDrain authorization bit (session-level configuration, independent of active turn).
 * Only append the QueueAutoDrainChanged event for v4 projection consumption; held derivation (completed+queue>0+autoDrain=false
 * → choice routing) and subsequent heldQueueDisposition commands close the send semantics.
 */
export async function setQueueAutoDrain(
  this: AgentRuntimeInternal,
  options: {
    autoDrain: boolean;
    traceContext: TraceContext;
  },
): Promise<void> {
  // false -> true means the user resumes from the pause queue. The old pause item only exists in the event projection, not in the new
  // in activeTurn.pendingInputs; during recovery, the CLI outer layer is instead promoted item by item according to the full projected FIFO.
  if (options.autoDrain && !this.queueAutoDrain) {
    this.queueExternalDrainActive = true;
  } else if (!options.autoDrain) {
    this.queueExternalDrainActive = false;
  }
  // The authorization bit goes into both the runtime (drain gate) and the event log (projected derived pause queue).
  this.queueAutoDrain = options.autoDrain;
  const event = createSessionEvent(
    SessionEventType.QueueAutoDrainChanged,
    this.sessionId,
    { autoDrain: options.autoDrain },
    { traceId: options.traceContext.traceId },
  );
  await this.appendEvent(event, options.traceContext);
}

/** After CLI projection confirms that the recovery queue is empty, the core is allowed to consume guide at subsequent tool batch boundaries again. */
export function completeExternalQueueDrain(this: AgentRuntimeInternal): void {
  this.queueExternalDrainActive = false;
}

/**
 * (v4 setFollowupMode): Toggle followup routing mode (session-level configuration).
 * Only the FollowupModeChanged event is appended for v4 projection consumption; computeInputRouting is here when running
 * Choose between enqueue (queue) and guide.
 */
export async function setFollowupMode(
  this: AgentRuntimeInternal,
  options: {
    mode: "queue" | "guide";
    traceContext: TraceContext;
  },
): Promise<void> {
  const event = createSessionEvent(
    SessionEventType.FollowupModeChanged,
    this.sessionId,
    { mode: options.mode },
    { traceId: options.traceContext.traceId },
  );
  await this.appendEvent(event, options.traceContext);
}

/**
 * (v4 switchModelConfig): After the model selection changes, a ModelSelected event is added for projection consumption.
 * v4 reducer's onModelSelected updates config.provider/model/thought and the actual context window accordingly,
 * And (when switching midway) produce modelChange marker. The actual provider client switching is completed by app.setModel.
 * Here, the complete model capability tuple after switching is written into the same event.
 */
export async function emitModelSelected(
  this: AgentRuntimeInternal,
  options: {
    modelSelection: ModelSelection;
    model?: import("../deps.js").Model;
    effectiveReasoningLevel?: string;
    previousModelSelection?: ModelSelection | null;
    origin?: ModelSelectionOrigin;
    supportedThoughtLevels?: readonly string[];
    traceContext: TraceContext;
  },
): Promise<void> {
  const model = options.model ?? createRuntimeModel(this, { selection: options.modelSelection });
  const event = createSessionEvent(
    SessionEventType.ModelSelected,
    this.sessionId,
    {
      // The model switching event must read the window from the Active Model created this time, and the Runtime Config cannot be copied.
      contextWindow: model.properties.contextWindow,
      modelSelection: cloneModelSelection(options.modelSelection),
      ...(options.effectiveReasoningLevel
        ? { effectiveReasoningLevel: options.effectiveReasoningLevel }
        : {}),
      // previousModelSelection=null is an explicit ∅→X model boundary and cannot be lost based on truthy judgment.
      ...(options.previousModelSelection !== undefined
        ? {
            previousModelSelection: options.previousModelSelection
              ? cloneModelSelection(options.previousModelSelection)
              : null,
          }
        : {}),
      ...(options.origin ? { origin: options.origin } : {}),
      ...(options.supportedThoughtLevels
        ? { supportedThoughtLevels: [...options.supportedThoughtLevels] }
        : {}),
    },
    { traceId: options.traceContext.traceId },
  );
  await this.appendEvent(event, options.traceContext);
  recordPublishedModelSelection(this, options.modelSelection);
}

/**
 * (v4 switchCollaborationMode): Add SessionModeChanged event after switching collaboration mode on the command plane.
 * app.setMode only updates runtime config + persistence preferences and does not generate events (session-mode-port
 * enterPlanMode/exitPlanMode only covers the plan tool path), the config.mode update of v4 projection is reissued through this.
 */
export async function emitModeChanged(
  this: AgentRuntimeInternal,
  options: {
    mode: CollaborationMode;
    previousMode: CollaborationMode;
    traceContext: TraceContext;
  },
): Promise<void> {
  const event = createSessionEvent(
    SessionEventType.SessionModeChanged,
    this.sessionId,
    {
      mode: this.getMode(),
      planEnabled: this.getPlanEnabled(),
      previousMode: options.previousMode,
      source: "command",
    },
    { traceId: options.traceContext.traceId },
  );
  await this.appendEvent(event, options.traceContext);
}

export async function drainPendingInput(
  this: AgentRuntimeInternal,
  options: {
    activeTurn: ActiveTurnSteeringState;
    events: SessionEvent[];
    traceContext: TraceContext;
  },
): Promise<DrainedPendingInputDiagnostics | undefined> {
  if (this.permissionFullAccessPending || this.activeTurn !== options.activeTurn) return undefined;
  if (unpublishedPermissionGrants.has(this)) await recoverPendingPermissionGrant(this);
  if (this.permissionFullAccessPending || this.activeTurn !== options.activeTurn) return undefined;
  // Guide is dequeued and removed from memory first, followed by events; authorized targets cannot be captured from old projections during full consumption.
  this.pendingInputDrains = (this.pendingInputDrains ?? 0) + 1;
  try {
    return await drainPendingInputUnlocked.call(this, options);
  } finally {
    this.pendingInputDrains -= 1;
  }
}

async function drainPendingInputUnlocked(
  this: AgentRuntimeInternal,
  options: Parameters<typeof drainPendingInput>[0],
): Promise<DrainedPendingInputDiagnostics | undefined> {
  // At the same boundary, all waiting guides are taken out according to the admission FIFO. Ordinary queues can only be used by bootstrap in
  // It is raised after session-ready + goal gate and stays in place. It cannot sneak away or block the current round of guidance.
  // sendQueuedNow The reserved guide can only be promoted by the reservation owner; until it is fetched, avoid
  // During the stop barrier period, the same input is consumed by the current turn again, and subsequent guides will not cross it.
  const pendingInputs: PendingTurnInput[] = [];
  for (const pendingInput of options.activeTurn.pendingInputs) {
    if (!isInlineGuide(pendingInput)) continue;
    if (this.pendingInputReservations.has(pendingInput.id)) break;
    pendingInputs.push(pendingInput);
  }
  if (pendingInputs.length === 0) return undefined;
  for (const pendingInput of pendingInputs) {
    options.activeTurn.pendingInputs.splice(
      options.activeTurn.pendingInputs.indexOf(pendingInput),
      1,
    );
  }
  const drainedQueryIds = pendingInputs.flatMap((pendingInput) =>
    pendingInput.queryId ? [pendingInput.queryId] : [],
  );
  const queryIds = drainedQueryIds.length > 0 ? drainedQueryIds : undefined;

  const drainedAt = Date.now();
  const messageIds: MessageId[] = [];
  const runtimeEntries: RuntimeMessageEntry[] = [];
  // The recording, dequeue (promote) and display (drained event) of each guide are completed one by one, and are merged only when the request is assembled.
  // Reason for repair: When the drained event occurs after the entire batch is submitted, the failure of the later one to write to the library will cause the previous one to be saved and removed from the queue.
  // But no formal user line is generated, and it is not visible on the real-time interface.
  for (const pendingInput of pendingInputs) {
    const messageId = createMessageId();
    // The delivery semantics are based on queue by default (queuing consumption = independent round); the guide is based on the v4 command surface
    // Explicitly labeled by inputRouting. Fall to persistent metadata for cold recovery to restore the same split.
    const delivery = pendingInput.delivery ?? "queue";
    // Each input record has its own query; when taken out together, they cannot all be classified into the last one.
    const inputTraceContext = withQueryId(options.traceContext, pendingInput.queryId);
    const resolvedAttachments = await resolveTurnAttachments(pendingInput.attachments, {
      artifactStore: this.artifactStore,
      fileSystemPort: this.fileSystemPort,
      imageProcessorPort: this.imageProcessorPort,
      sessionId: this.sessionId,
      traceContext: inputTraceContext,
      turnId: options.activeTurn.turnId,
      workingDirectory: this.workingDirectory,
    });
    // The new mark will only be solidified when the guide is actually consumed and there are no attachments; the approval feedback will still follow the original contract.
    const inputPresentation =
      delivery === "guide" && !pendingInput.source && !pendingInput.attachments?.length
        ? parseRuntimeInputPresentation(pendingInput.inputPresentation)
        : undefined;
    const runtimeEntry = createRuntimeUserEntry(
      buildUserContentFromTurn(
        withConversationQuotes(
          pendingInput.input,
          pendingInput.intent?.conversationQuotes,
          pendingInput.intent?.botGroupSource,
        ),
        resolvedAttachments,
      ),
      runtimeInputMetadata(inputPresentation) ?? realUserRuntimeMetadata(),
    );
    await this.persistUserPrompt(
      messageId,
      pendingInput.input,
      resolvedAttachments,
      inputTraceContext,
      {
        steerDelivery: delivery,
        inputPresentation,
        sessionInputId: pendingInput.id,
        sourceCommandId:
          pendingInput.intent?.sourceCommandId ?? String(pendingInput.queryId ?? pendingInput.id),
        clientId: pendingInput.intent?.clientId,
        intent: pendingInput.intent,
      },
    );
    // The memory history is entered only after the library is successfully written.
    // Reason for repair: When advancing the memory history, the guide that failed to write the library is still in the queue, but the next round of requests will already carry it;
    // After the user resumes the queue, the model sees it twice, and after cold recovery only once.
    // Reason for repair: History only records time for its own copy, and the copy submitted to this round's request has no time; Guide without display mark
    // It is the anchor point of the silent segment. When there is no time, the silent reminder will no longer be issued this round, but it will be issued after cold recovery. Remember the time first, and share the same portion on both sides.
    const entry = {
      ...attachGenUiContext(runtimeEntry, pendingInput.intent?.genUiContext),
      time: this.now().getTime(),
    };
    this.messageHistory.addEntries([entry]);
    runtimeEntries.push(entry);
    // Judge according to the original source; attachments will omit display tags, and synthetic messages cannot be mistaken for user input.
    if (
      this.mcpTrustAdmissionRead &&
      runtimeInputMetadata(pendingInput.inputPresentation)?.source !== "legacy_synthetic"
    ) {
      await refreshWorkspaceTrustAdmission(this, inputTraceContext);
    }
    messageIds.push(messageId);
    const event = this.createEvent(
      SessionEventType.TurnSteerDrained,
      {
        injectedMessageIds: [messageId],
        pendingInputIds: [pendingInput.id],
        drainedInputs: [
          {
            pendingInputId: pendingInput.id,
            messageId,
            text: pendingInput.input,
            delivery,
            ...(pendingInput.intent ? { intent: pendingInput.intent } : {}),
            ...(pendingInput.toolDisallowlist
              ? { toolDisallowlist: pendingInput.toolDisallowlist }
              : {}),
          },
        ],
        ...(pendingInput.queryId ? { queryIds: [pendingInput.queryId] } : {}),
        targetTurnId: options.activeTurn.turnId,
      },
      inputTraceContext,
    );
    await this.appendEvent(event, inputTraceContext);
    options.events.push(event);
    this.logger?.debug("Turn steer drained", {
      ...traceContextToLogContext(inputTraceContext),
      drainedCount: 1,
      event: "turn.steer.drained",
      injectedMessageIds: [messageId],
      inputPreviews: [previewInput(pendingInput.input)],
      inputSizes: [measureUtf8Bytes(pendingInput.input)],
      module: "core.runtime",
      pendingInputIds: [pendingInput.id],
      queryIds: pendingInput.queryId ? [pendingInput.queryId] : undefined,
      queuedDurationsMs: [drainedAt - pendingInput.queuedAt.getTime()],
      status: "completed",
      targetTurnId: options.activeTurn.turnId,
    });
  }

  const pendingInputIds = pendingInputs.map((pendingInput) => pendingInput.id);
  const toolDisallowlist = [
    ...new Set(pendingInputs.flatMap((pendingInput) => pendingInput.toolDisallowlist ?? [])),
  ];
  // When multiple entries are taken from the same boundary, the last input with intent determines the model, permissions and plan of the next step.
  const intent = pendingInputs.findLast((pendingInput) => pendingInput.intent)?.intent;
  return {
    injectedMessageIds: messageIds,
    ...(intent ? { intent } : {}),
    pluginDiscoveryUi: pendingInputs.every(
      (item) => item.intent?.[PLUGIN_DISCOVERY_INPUT] === true,
    ),
    latestMessageId: messageIds.at(-1),
    pendingInputIds,
    queryIds,
    runtimeEntries,
    ...(toolDisallowlist.length > 0 ? { toolDisallowlist } : {}),
    userSteered: pendingInputs.some(isUserSteer),
  };
}

export async function discardPendingInput(
  this: AgentRuntimeInternal,
  options: {
    activeTurn: ActiveTurnSteeringState;
    events?: SessionEvent[];
    reason: "turn_cancelled" | "turn_failed" | "session_resumed";
    traceContext: TraceContext;
  },
): Promise<void> {
  if (this.activeTurn !== options.activeTurn) return;
  const pendingInputs = options.activeTurn.pendingInputs.splice(0);
  if (pendingInputs.length === 0) return;
  const pendingInputIds = pendingInputs.map((pendingInput) => pendingInput.id);

  const event = createSessionEvent(
    SessionEventType.TurnSteerDiscarded,
    this.sessionId,
    {
      pendingInputIds,
      reason: options.reason,
      targetTurnId: options.activeTurn.turnId,
    },
    {
      traceId: options.activeTurn.traceContext.traceId,
      turnId: options.activeTurn.turnId,
    },
  );
  await this.appendEvent(event, options.traceContext);
  options.events?.push(event);
  this.logger?.debug("Turn steer discarded", {
    ...traceContextToLogContext(options.traceContext),
    discardedCount: pendingInputs.length,
    event: "turn.steer.discarded",
    module: "core.runtime",
    pendingInputIds,
    reason: options.reason,
    status: "completed",
    targetTurnId: options.activeTurn.turnId,
  });
}

export async function discardPersistedPendingSteerInputs(
  this: AgentRuntimeInternal,
  traceContext: TraceContext,
): Promise<number> {
  // (Restart without retaining the queue): Clean the ledger residue first admitted - the event log is
  // In the memory, there is nothing in the projection after the crash, and the ledger is the only trace (including background wake: background
  // The child process dies when the CLI is restarted, and its unconsumed notifications cannot be recovered). Traces (discarded/session_resumed)
  // Not silent, user/diagnosis can check "where this input went".
  try {
    const admitted =
      (await this.sessionStore?.listSessionInputs?.({
        sessionID: this.sessionId,
        status: "admitted",
      })) ?? [];
    for (const record of admitted) {
      await this.sessionStore?.settleSessionInput?.({
        id: record.id,
        sessionID: this.sessionId,
        status: "discarded",
        reason: "session_resumed",
      });
    }
  } catch (error) {
    this.logger?.warn("Failed to sweep admitted session inputs on resume", {
      ...traceContextToLogContext(traceContext),
      errorMessage: error instanceof Error ? error.message : String(error),
      event: "session_input.resume_sweep_failed",
      module: "core.runtime",
      status: "failed",
    });
  }

  const projection = await this.rebuildProjection();
  const pendingInputs = projection.pendingSteerInputs;
  if (pendingInputs.length === 0) return 0;

  const pendingByTurn = new Map<TurnId, PendingSteerInputInfo[]>();
  for (const pendingInput of pendingInputs) {
    const group = pendingByTurn.get(pendingInput.targetTurnId) ?? [];
    group.push(pendingInput);
    pendingByTurn.set(pendingInput.targetTurnId, group);
  }

  for (const [targetTurnId, group] of pendingByTurn) {
    const pendingInputIds = group.map((item) => item.pendingInputId);
    const event = createSessionEvent(
      SessionEventType.TurnSteerDiscarded,
      this.sessionId,
      {
        pendingInputIds,
        reason: "session_resumed",
        targetTurnId,
      },
      {
        traceId: traceContext.traceId,
        turnId: targetTurnId,
      },
    );
    await this.appendEvent(event, traceContext);
    this.logger?.debug("Turn steer discarded", {
      ...traceContextToLogContext(traceContext),
      discardedCount: group.length,
      event: "turn.steer.discarded",
      module: "core.runtime",
      pendingInputIds,
      reason: "session_resumed",
      status: "completed",
      targetTurnId,
    });
  }

  return pendingInputs.length;
}
