// V4 user input admission sharedware: text/attachment non-null check, held queue arbitration, and old sender's
// Selection/Mode fixed. These primitives are used by session-flow/goal-compact/session-mgmt/
// queue / fork-edit-retry The five command groups are consumed together and belong to the horizontal capabilities of the commands layer.
// Therefore, it is placed under commands/ alongside prompt-turn.ts and record-access.ts.
// Instead of residing in a handler file.
import type { SubmissionMode } from "@pixcode/shared/pixcode-protocol-v4";
import { isHighspeedProviderId, resolveExecutionState, type ModelSelection } from "@pixcode/shared";
import type { TurnAttachment } from "@pixcode/core";
import type { SteerTurnOptions } from "../../app/types.js";
import { parseProviderQualifiedModelSelection } from "../../app/provider-registry-selection.js";
import type { V4CommandCoreHost, V4SessionRecordView } from "./types.js";

export class V4InputAdmissionRejectedError extends Error {
  constructor(
    readonly reasonCode: string,
    message: string,
  ) {
    super(message);
    this.name = "V4InputAdmissionRejectedError";
  }
}

/** V4 unified access to user input: at least one text or attachment exists. */
export function hasPromptInput(text: string, attachments: readonly unknown[] | undefined): boolean {
  return text.trim().length > 0 || Boolean(attachments && attachments.length > 0);
}

/** held (inputRouting.mode=choice) under sendText/sendGoalCommand deficient disposition → reject (10 §6.4). */
export class V4HeldQueueDispositionRequiredError extends Error {
  readonly reasonCode = "heldQueueDispositionRequired";
  constructor() {
    super("held queue requires heldQueueDisposition (clearQueueAndSend | keepQueueAndSend)");
    this.name = "V4HeldQueueDispositionRequiredError";
  }
}

/** After the confirmation box is opened, the queue is added or deleted by the other end: old confirmations cannot continue to be cleared/retained and sent. */
export class V4HeldQueueConfirmationStaleError extends Error {
  readonly reasonCode = "guard.heldQueueConfirmationStale";
  constructor() {
    super("paused queue changed after send confirmation opened");
    this.name = "V4HeldQueueConfirmationStaleError";
  }
}

export async function enqueueDeferredInputForBusyWork(
  record: V4SessionRecordView,
  text: string,
  options: {
    commandKind?: SteerTurnOptions["commandKind"];
    inputId: string;
    queryId: SteerTurnOptions["queryId"];
    intent?: SteerTurnOptions["intent"];
    attachments?: TurnAttachment[];
    toolDisallowlist?: SteerTurnOptions["toolDisallowlist"];
  },
): Promise<boolean> {
  if (!record.app.enqueueDeferredInput) return false;
  const result = await record.app.enqueueDeferredInput(text, {
    ...(options.commandKind ? { commandKind: options.commandKind } : {}),
    delivery: "queue",
    inputId: options.inputId,
    ...(options.intent ? { intent: options.intent } : {}),
    ...(options.attachments ? { attachments: options.attachments } : {}),
    ...(options.toolDisallowlist ? { toolDisallowlist: options.toolDisallowlist } : {}),
    queryId: options.queryId,
  });
  if (result.kind === "queued") return true;
  throw new V4InputAdmissionRejectedError(
    result.reason === "input_too_large"
      ? "proto.payloadTooLarge"
      : result.reason === "empty_input"
        ? "proto.invalidPayload"
        : "fault.command.inputRejected",
    `deferred input rejected: ${result.reason}`,
  );
}

/**
 * held choice ruling common parts (catalog B06/B07, 2026-07-05 ruling): completed + queue>0 +
 * When autoDrain=false (projection inputRouting.mode=choice), the input is not silently queued——
 * clear → clear the queue first and then startNow; keep → keep the queue and startNow directly; default → reject.
 */
export async function applyHeldQueueDisposition(
  host: V4CommandCoreHost,
  record: V4SessionRecordView,
  disposition: "clearQueueAndSend" | "keepQueueAndSend" | undefined,
  expectedQueueItemIds?: readonly string[],
): Promise<void> {
  const routing = host.getInputRoutingMode?.(record.app.sessionId) ?? null;
  if (routing !== "choice") return;
  if (!disposition) {
    throw new V4HeldQueueDispositionRequiredError();
  }
  if (expectedQueueItemIds) {
    const expected = new Set(expectedQueueItemIds);
    const sameItems =
      expected.size === expectedQueueItemIds.length &&
      host.getQueueLength?.(record.app.sessionId) === expected.size &&
      expectedQueueItemIds.every(
        (queueItemId) => host.getQueueItem?.(record.app.sessionId, queueItemId) !== null,
      );
    if (!sameItems) {
      throw new V4HeldQueueConfirmationStaleError();
    }
  }
  if (disposition === "clearQueueAndSend") {
    await record.app.clearQueueItems();
    host.clearQueuedTurnExecutions?.(record.app.sessionId);
  }
}

/** Mode selection may occur during Bot parsing; it is only verified when new input is accepted, and frozen queues are not overwritten. */
export function resolveModelSelectionAtAdmission(
  current: ModelSelection | undefined,
  payload: { modelSelection?: ModelSelection; modelSelectionBasis?: ModelSelection },
): ModelSelection | undefined {
  const basis = payload.modelSelectionBasis;
  // Reason for the bug: When the asynchronous read of the Host reaches the CLI later than the mode selection, the old value will be written back to the Session.
  // After the current value changes, the true value of owner is used; if the current value remains unchanged, the verified account mapping result of Host is retained.
  if (
    basis &&
    current &&
    (basis.providerId !== current.providerId ||
      basis.modelId !== current.modelId ||
      basis.options?.reasoningLevel !== current.options?.reasoningLevel)
  )
    return current;
  return payload.modelSelection;
}

/**
 * M3 compatible admission: The new sender explicitly submits Selection/Mode/Plan; the old sender submits the
 * The current Session value is fixed into the canonical intent. After pinning is completed, Queue/Guide will no longer read the variable Session.
 */
export function resolveSubmittedExecutionState(
  record: V4SessionRecordView,
  payload: {
    modelSelection?: ModelSelection;
    modelSelectionBasis?: ModelSelection;
    mode?: SubmissionMode;
    planEnabled?: boolean;
  },
): { modelSelection: ModelSelection; mode: SubmissionMode; planEnabled: boolean } {
  // During cold recovery, the temporary absence of the Provider will leave empty run bindings; the group input does not carry the model, and the old logic is in the Provider
  // After recovery, the model is still reported as empty. The Session selection retained by the owner is inherited, and the existing admission check continues to reject invalid models.
  const sessionSelection =
    record.app.runtime?.getSessionModelSelection?.() ?? record.restoredModelSelection;
  let modelSelection = resolveModelSelectionAtAdmission(sessionSelection, payload);
  if (!modelSelection) {
    const entrySelection = sessionSelection
      ? undefined
      : parseProviderQualifiedModelSelection(record.app.getModel());
    if (!sessionSelection && !entrySelection) {
      throw new Error(`Session model must be provider-qualified: ${record.app.getModel()}`);
    }
    // Reason for fix: getThoughtLevel() is an effective display fact for Active Model. make it up
    // canonical intent will disguise the Config default value as an explicit pin; the old sender can only pin the Session
    // A sparse Selection that is already held cannot be reinterpreted on admission.
    modelSelection = sessionSelection
      ? {
          providerId: sessionSelection.providerId,
          modelId: sessionSelection.modelId,
          ...(sessionSelection.options ? { options: { ...sessionSelection.options } } : {}),
        }
      : {
          providerId: entrySelection!.providerId,
          modelId: entrySelection!.modelId,
          ...(entrySelection!.options ? { options: { ...entrySelection!.options } } : {}),
        };
  }
  const current = resolveExecutionState({
    mode: record.app.getMode?.(),
    planEnabled: record.app.runtime?.getPlanEnabled?.(),
  });
  const state = resolveExecutionState(payload, current);
  return {
    modelSelection,
    mode: state.mode === "auto" ? "build" : state.mode,
    planEnabled: state.planEnabled,
  };
}

/**
 * Highspeed Selection is only valid when paired with material from the same round of execution. retry, edit reissue, card expiration and
 * When queue promotion does not have valid execution materials for this round, it will uniformly return to the session resident Selection through this resolver;
 * It is forbidden to delete modelExecution but keep account:*-highspeed-card Selection (spec §3 rule 13).
 * Reads only the current value of the session and does not overwrite the session resident model.
 */
export function resolveSessionFallbackModelSelection(record: V4SessionRecordView): ModelSelection {
  return resolveSubmittedExecutionState(record, {}).modelSelection;
}

/**
 * Queues can only persist the normal submission model. The root cause of the bug is that the protocol allows arbitrary fallback targets, and the old writing point directly trusts it.
 * So old versions or abnormal payloads can write the internal Highspeed Provider back to the QueueItem. The writing paths of the two queues are unified here
 * Filter by Provider Family; refuse to join the queue when the session resident model is also contaminated, and prohibit further diffusion of internal Selection.
 */
export function resolveOrdinaryQueueModelSelection(
  record: V4SessionRecordView,
  candidate?: ModelSelection,
): ModelSelection {
  const selection =
    candidate && !isHighspeedProviderId(candidate.providerId)
      ? candidate
      : resolveSessionFallbackModelSelection(record);
  if (isHighspeedProviderId(selection.providerId)) {
    throw new V4InputAdmissionRejectedError(
      "fault.command.inputRejected",
      "ordinary queue model selection is unavailable",
    );
  }
  return selection;
}
