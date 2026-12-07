import { OFF_PEAK_EXECUTION_TOOL_DENYLIST } from "@pixcode/shared";
// Native prompt turn runner.
//
// Core admission is only responsible for accepting input and establishing session-scoped reservation; this file no longer owns
// activeAbortController does not wait for projection commit. In this way, any Core after TurnStarted
// The starting/active status will continue to block the second start of the same session.
import {
  type ModelSelection,
  type TurnBackgroundAttribution,
  type TurnInputIntentMetadata,
} from "@pixcode/contracts";
import type { TurnAttachment } from "@pixcode/core";
import type { PixCodeAutomationBotDeliveryTarget } from "@pixcode/shared";
import type { SendInputOptions, SendInputResult } from "../../app/types.js";
import { runWithSessionResidencyFinalization } from "../../session-execution/index.js";
import type { V4CommandCoreHost, V4SessionRecordView } from "./types.js";

/**
 * Model admission result code shared by all entries that create Turn: Selection is not in the current Worker Provider Registry.
 * V4 commands are exposed with ACK reasonCode; older protocols are exposed with ProtocolRequestError.data.reasonCode.
 */
export const MODEL_UNAVAILABLE_REASON_CODE = "modelUnavailable";

/** Stable error code shared by the old protocol and restoreWarning; Renderer is localized to it and does not display Registry internal text. */
export const RUNTIME_MODEL_UNAVAILABLE_ERROR_CODE = "PIXCODE_RUNTIME_MODEL_UNAVAILABLE";

type ModelCatalogRecord = Pick<V4SessionRecordView, "app">;

/**
 * Read the model directory published by the Worker's current Registry; if the host does not provide a directory, undefined is returned, indicating that it cannot be determined (released to Core).
 */
export function listAvailableModelSelections(
  record: ModelCatalogRecord,
): readonly Pick<ModelSelection, "providerId" | "modelId">[] | undefined {
  if (typeof record.app.listModels !== "function") return undefined;
  return record.app.listModels().map((model) => model.ref);
}

export function isModelSelectionAvailable(
  selection: Pick<ModelSelection, "providerId" | "modelId"> | undefined,
  availableModels: readonly Pick<ModelSelection, "providerId" | "modelId">[],
): boolean {
  return (
    selection !== undefined &&
    availableModels.some(
      (model) => model.providerId === selection.providerId && model.modelId === selection.modelId,
    )
  );
}

/**
 * The only model admission criterion: Selection must exist in the current Worker Provider Registry. Returns the rejection copy; returns undefined if it is available or cannot be determined.
 *
 * Root cause of the bug: After the trial package (Start Plan) expires, the event ends, or the account is switched, the account provider is removed from the Registry.
 * But the session resident selection still points to it. Previously, only V4 sendText was verified before ACK; old protocols session/send, /compact,
 * The continuation of /goal relies on a ensureModelReady hook that has been degraded to an empty implementation. Only after the input is accepted, the Core modeling phase
 * throws "Provider: account:pixcode-start-plan does not exist in Provider Registry" and ends with TurnError,
 * What the user sees is the Registry internal copy instead of "Please reselect the model". All entrances are changed to share this judgment.
 * Reject before accepting with a stable reasonCode; the session model is not automatically rewritten here, reselection is done by the user.
 */
export function resolveModelUnavailableMessage(
  record: ModelCatalogRecord,
  selection: Pick<ModelSelection, "providerId" | "modelId"> | undefined,
): string | undefined {
  if (!selection) return undefined;
  const availableModels = listAvailableModelSelections(record);
  if (!availableModels || isModelSelectionAvailable(selection, availableModels)) return undefined;
  return `Model: ${selection.providerId}/${selection.modelId} does not exist in Provider Registry`;
}

export interface TurnModelAdmissionInput {
  selection: Pick<ModelSelection, "providerId" | "modelId"> | undefined;
  modelExecution?: Pick<
    NonNullable<SendInputOptions["modelExecution"]>,
    "selectionScope" | "selectionFallback"
  >;
  /** The execution of queued input is only applied at the promotion boundary, and the admission phase is always pre-checked according to the normal Selection. */
  requireQueue?: boolean;
}

/**
 * Full model admission ruling for a Turn (V4 sendText is shared with the old protocol session/send).
 * The execution Selection with the Provider fallback statement allows the acceleration model to be temporarily missing and handed over to Core to do the creation phase fallback.
 * Reject only if both the execution model and the fallback target are missing; the remaining Selection must be in the Registry.
 */
export function resolveTurnModelAdmissionMessage(
  record: ModelCatalogRecord,
  input: TurnModelAdmissionInput,
): string | undefined {
  const { selection, modelExecution, requireQueue } = input;
  const selectionFallback = modelExecution?.selectionFallback;
  const defersSelectionValidationToCore =
    modelExecution?.selectionScope === "execution" &&
    !requireQueue &&
    selection !== undefined &&
    selectionFallback !== undefined &&
    selectionFallback.providerId === selection.providerId;
  if (!defersSelectionValidationToCore) return resolveModelUnavailableMessage(record, selection);
  const availableModels = listAvailableModelSelections(record);
  if (!availableModels) return undefined;
  const fallbackTarget = selectionFallback?.target;
  if (
    isModelSelectionAvailable(selection, availableModels) ||
    isModelSelectionAvailable(fallbackTarget, availableModels)
  ) {
    return undefined;
  }
  // Bug root cause: Admission once forced the existence of the return target and refused to edit even if the Highspeed execution model was still available;
  // Correct gating is to retain at least one createable path and reject it only if both the execution model and the fallback target are missing.
  const requestedLabel = selection ? `${selection.providerId}/${selection.modelId}` : "Not declared";
  const fallbackLabel = fallbackTarget
    ? `${fallbackTarget.providerId}/${fallbackTarget.modelId}`
    : "Not declared";
  return `The execution Model (${requestedLabel}) or the fallback target Model (${fallbackLabel}) does not exist in the Provider Registry`;
}

export interface StartPromptTurnParamsBase {
  content: string;
  /** v4 anchor: inputId=queryId=commandId (authoritative data sourceCommandId reconciliation). */
  inputId: string;
  /** Attachment command surface: AttachmentRef has been mapped to core TurnAttachment in the handler layer. */
  attachments?: TurnAttachment[];
  browserAmbientContext?: SendInputOptions["browserAmbientContext"];
  intent?: TurnInputIntentMetadata;
  /** Single execution constraint for standard Selection; does not override Session Selection. */
  modelExecution?: SendInputOptions["modelExecution"];
  sharedContextRefs?: SendInputOptions["sharedContextRefs"];
  toolDisallowlist?: readonly string[];
  /** The current input must be retained as a future independent turn and cannot be started directly due to the admission moment becoming idle. */
  requireQueue?: boolean;
  /** sendQueuedNow already holds a Core promotion lease, requiring this admission to occupy only free slots. */
  requireIdle?: boolean;
  /** Stable pushback address for Bot's inbound turn; only exposed to CronCreate within this turn. */
  botDeliveryTarget?: PixCodeAutomationBotDeliveryTarget;
}

export type StartPromptTurnParams = StartPromptTurnParamsBase & TurnBackgroundAttribution;

export interface PromptTurnStartResult {
  /** Core admission completed; not waiting for TurnStarted or projection commit. */
  turnStarted: Promise<void>;
  /** Core actually completes the promise, which is only used for life cycle cleanup and does not belong to the ACK boundary. */
  completion?: Promise<unknown>;
  admission: SendInputResult;
  /** Compatible with old callers; initial ACK no longer relies on messageId. */
  messageId?: string;
}

export class V4PromptRejectedError extends Error {
  readonly turnStartUncertain = false;

  constructor(
    readonly reasonCode: "restoreWarning" | "activePrompt" | typeof MODEL_UNAVAILABLE_REASON_CODE,
    message: string,
  ) {
    super(message);
    this.name = "V4PromptRejectedError";
  }
}

/** Old queue promotion compatibility predicate: the new Core admission no longer produces projection authority uncertainty. */
export function isPromptTurnStartUncertainFailure(_error: unknown): boolean {
  return false;
}

/**
 * Only performs prompt's model admission check and does not accept input or modify the turn life cycle.
 * edit/retry Submitting branch cut Reuse this entry to avoid using two sets of directory rules for destructive operations and ordinary sending.
 */
export async function preflightPromptTurn(
  host: V4CommandCoreHost,
  record: V4SessionRecordView,
  params: StartPromptTurnParams,
): Promise<void> {
  // The execution of queued input is only applied at the promotion boundary. The admission phase is always pre-checked according to the ordinary Selection, and is promoted after the supply card fails.
  const usesExecutionSelection =
    params.modelExecution?.selectionScope === "execution" && !params.requireQueue;
  if (!usesExecutionSelection && record.restoreWarning) {
    // After the app is restarted, cold recovery may run in the provider registry push
    // Previously, when the record was created, a "model cannot be parsed" alarm was raised; when the registry subsequently arrived, the runtime
    // It has been available for service for a long time, but no one came back to clear this one-time mark - the delivery was permanently rejected (the user can only manually cut the model
    // unlocked). Before the gate is re-evaluated by the host's ability: If there are already available targets, the expired alarm will be cleared, and then the same one below will be used.
    // Model admission verifies the current selection; you cannot change models or clear persistent selections here.
    // Still no model available/host not supported → Maintain rejection.
    if (host.hasUsableRuntimeModelTarget?.(record) === true) {
      host.logger?.info?.("v4 restoreWarning cleared by model catalog recovery", {
        sessionId: record.app.sessionId,
        warningType: record.restoreWarning.type,
      });
      record.restoreWarning = undefined;
    }
  }
  if (!usesExecutionSelection && record.restoreWarning) {
    throw new V4PromptRejectedError("restoreWarning", record.restoreWarning.message);
  }
  // Ordinary Selection must be rejected before ACK to avoid silently losing input after failure to create Model in the background.
  // Reason for the bug: The execution Selection with declarative return was also rejected as a normal Selection.
  // This causes Highspeed's Provider/Model to fail directly before Core executes fallback. Only non-queuing,
  // And when the return statement is consistent with the execution Provider, the parsing will be delayed to Core; compact, goal, old protocol
  // session/send shares the same decision as here.
  const unavailable = resolveTurnModelAdmissionMessage(record, {
    selection: params.intent?.modelSelection,
    modelExecution: params.modelExecution,
    requireQueue: params.requireQueue,
  });
  if (unavailable) throw new V4PromptRejectedError(MODEL_UNAVAILABLE_REASON_CODE, unavailable);
}

/**
 * The entrance only does model/persistence pre-verification, and then calls app -> Core admission. When Core returns started,
 * The background lifecycle waits for completion to clean up turn attribution and broadcast status; the RPC itself returns an admission receipt immediately.
 */
export async function startPromptTurn(
  host: V4CommandCoreHost,
  record: V4SessionRecordView,
  params: StartPromptTurnParams,
): Promise<PromptTurnStartResult> {
  await preflightPromptTurn(host, record, params);
  return startPromptTurnAfterPreflight(host, record, params);
}

/**
 * destructive edit/retry has completed the same admission check before branch cut; the result must be consumed directly after submission.
 * Bug root cause: Reading the mutable Registry again rejects the replacement input after the history has been truncated.
 */
export async function startPreflightedPromptTurn(
  host: V4CommandCoreHost,
  record: V4SessionRecordView,
  params: StartPromptTurnParams,
): Promise<PromptTurnStartResult> {
  return startPromptTurnAfterPreflight(host, record, params);
}

async function startPromptTurnAfterPreflight(
  host: V4CommandCoreHost,
  record: V4SessionRecordView,
  params: StartPromptTurnParams,
): Promise<PromptTurnStartResult> {
  if (record.persistence === "deferred") record.persistence = "immediate";

  const previousAutomationId = record.activeAutomationId;
  const previousOffPeakTaskId = record.activeOffPeakTaskId;
  const previousBotDeliveryTarget = record.activeBotDeliveryTarget;
  const activeAutomationId = resolveTurnAutomationId(params);
  const activeOffPeakTaskId = resolveTurnOffPeakTaskId(params);
  const turnToolDisallowlist = buildTurnToolDisallowlist(
    params,
    activeAutomationId,
    activeOffPeakTaskId,
  );
  if (activeAutomationId) record.activeAutomationId = activeAutomationId;
  if (activeOffPeakTaskId) {
    // Dispatch round-robin flags at idle times for offpeak-port to reject recursive OffPeakCreate before the tool executes.
    record.activeOffPeakTaskId = activeOffPeakTaskId;
  }
  record.activeBotDeliveryTarget = params.botDeliveryTarget;

  let admission: SendInputResult;
  try {
    admission = await record.app.sendInput(
      {
        text: params.content,
        ...(params.attachments ? { attachments: params.attachments } : {}),
      },
      {
        // Bootstrap controller was once regarded as Core busy truth and was replaced by projection watchdog
        // Clean it up; now Core admission holds the reservation itself, and Stop calls Core execution directly.
        delivery: "start_turn",
        ...(params.intent?.requestedDelivery === "guide"
          ? { queueDelivery: "guide" as const }
          : {}),
        ...(params.browserAmbientContext
          ? { browserAmbientContext: params.browserAmbientContext }
          : {}),
        inputId: params.inputId,
        ...turnBackgroundAttributionOf({
          automationId: activeAutomationId,
          // Attribution uses the parsed id: the resume segment also needs to enter the core loop state when it only relies on the inputId prefix.
          offPeakTaskId: activeOffPeakTaskId,
          offPeakRunType: params.offPeakRunType,
        }),
        intent: params.intent,
        ...(params.modelExecution ? { modelExecution: params.modelExecution } : {}),
        ...(params.sharedContextRefs ? { sharedContextRefs: params.sharedContextRefs } : {}),
        ...(turnToolDisallowlist ? { toolDisallowlist: turnToolDisallowlist } : {}),
        ...(params.requireQueue ? { requireQueue: true } : {}),
        ...(params.requireIdle ? { requireIdle: true } : {}),
        // The desktop renderer draws native quiz/flashcard cards, so quiz-like input must load
        // the Visualize skill deterministically instead of relying on the model to pick it.
        nativeInteractiveRouting: true,
        queryId: params.inputId as SendInputOptions["queryId"],
      },
    );
  } catch (error) {
    clearPromptRecordState(
      record,
      previousAutomationId,
      previousOffPeakTaskId,
      previousBotDeliveryTarget,
    );
    await host.afterLegacyStateMutation?.(record, "prompt_failed");
    throw error;
  }

  if (admission.kind === "rejected") {
    clearPromptRecordState(
      record,
      previousAutomationId,
      previousOffPeakTaskId,
      previousBotDeliveryTarget,
    );
    throw new V4PromptRejectedError(
      "activePrompt",
      `Core prompt admission rejected: ${admission.reason}`,
    );
  }

  if (admission.kind === "queued") {
    clearPromptRecordState(
      record,
      previousAutomationId,
      previousOffPeakTaskId,
      previousBotDeliveryTarget,
    );
    return { admission, turnStarted: Promise.resolve() };
  }

  const completion = runWithSessionResidencyFinalization(record, async () => {
    let mutationReason = "prompt_completed";
    try {
      await admission.completion;
    } catch (error) {
      mutationReason = "prompt_failed";
      host.logger?.warn?.("v4 background turn failed", {
        error: error instanceof Error ? error.message : String(error),
        inputId: params.inputId,
        sessionId: record.app.sessionId,
      });
    } finally {
      clearPromptRecordState(
        record,
        previousAutomationId,
        previousOffPeakTaskId,
        previousBotDeliveryTarget,
      );
      await host.afterLegacyStateMutation?.(record, mutationReason);
    }
  });
  void completion.catch(() => undefined);
  host.logger?.info?.("v4 prompt admitted", {
    attachmentCount: params.attachments?.length ?? 0,
    inputId: params.inputId,
    sessionId: record.app.sessionId,
    textLength: params.content.length,
  });
  return { admission, completion, turnStarted: Promise.resolve() };
}

function clearPromptRecordState(
  record: V4SessionRecordView,
  previousAutomationId: string | undefined,
  previousOffPeakTaskId: string | undefined,
  previousBotDeliveryTarget: V4SessionRecordView["activeBotDeliveryTarget"],
): void {
  record.activeAutomationId = previousAutomationId;
  // The same rules of idle wheel identity and automation are restored with the turn, preventing cross-round residuals from accidentally rejecting OffPeakCreate.
  record.activeOffPeakTaskId = previousOffPeakTaskId;
  record.activeBotDeliveryTarget = previousBotDeliveryTarget;
}

export function buildTurnToolDisallowlist(
  params: Pick<StartPromptTurnParams, "automationId" | "offPeakTaskId" | "toolDisallowlist">,
  activeAutomationId = params.automationId,
  activeOffPeakTaskId = params.offPeakTaskId,
): readonly string[] | undefined {
  const tools = new Set(params.toolDisallowlist ?? []);
  if (activeAutomationId) {
    // After the Host explicitly injects the automation identity, subsequent model steps cannot re-expose the Cron writing tool.
    for (const toolName of AUTOMATION_MUTATION_TOOL_NAMES) tools.add(toolName);
  }
  if (activeOffPeakTaskId) {
    // OffPeakCreate (anti-recursive self-derivation) is hidden when the dispatch wheel is idle; OffPeakList is read-only and reserved.
    // The automation round does not add this item - the cron round releases OffPeakCreate (scheduled idle time task).
    for (const toolName of OFF_PEAK_MUTATION_TOOL_NAMES) tools.add(toolName);
  }
  return tools.size > 0 ? [...tools] : undefined;
}

export function resolveTurnAutomationId(
  params: Pick<StartPromptTurnParams, "automationId">,
): string | undefined {
  // Bug reason: commandId/inputId can be specified by the caller, and the tracking field cannot be promoted to the authorization identity of CronPauseSelf.
  return params.automationId?.trim() || undefined;
}

export function resolveTurnOffPeakTaskId(
  params: Pick<StartPromptTurnParams, "offPeakTaskId" | "inputId">,
): string | undefined {
  const explicit = params.offPeakTaskId?.trim();
  if (explicit) return explicit;
  // Bottom line: the inputId distributed in the continuation is in the shape of `offpeak-<uuid>:resume:<uuid>`; there is no fixed prefix for the first segment of distribution.
  // The main signal must be explicit offPeakTaskId (host dispatch must be passed explicitly).
  const inputId = params.inputId.trim();
  if (!inputId.startsWith(OFF_PEAK_INPUT_ID_PREFIX)) return undefined;
  const separatorIndex = inputId.indexOf(":");
  const offPeakTaskId = separatorIndex >= 0 ? inputId.slice(0, separatorIndex) : inputId;
  return offPeakTaskId.length > OFF_PEAK_INPUT_ID_PREFIX.length ? offPeakTaskId : undefined;
}

export function turnBackgroundAttributionOf(params: {
  automationId?: string;
  offPeakTaskId?: string;
  offPeakRunType?: "init" | "resume";
}): TurnBackgroundAttribution {
  if (params.automationId) return { automationId: params.automationId };
  if (params.offPeakTaskId) {
    return {
      offPeakTaskId: params.offPeakTaskId,
      ...(params.offPeakRunType ? { offPeakRunType: params.offPeakRunType } : {}),
    };
  }
  return {};
}

const AUTOMATION_MUTATION_TOOL_NAMES = ["CronCreate", "CronUpdate", "CronDelete"] as const;
// Standalone constant, never merged into AUTOMATION_MUTATION_TOOL_NAMES (cron release OffPeakCreate).
// Same value as core turn-loop-state - idle wheel hides SendMessage / Workflow at the same time (both will be in this round
// Restart the child Agent outside of modelExecution).
const OFF_PEAK_INPUT_ID_PREFIX = "offpeak-";
const OFF_PEAK_MUTATION_TOOL_NAMES = OFF_PEAK_EXECUTION_TOOL_DENYLIST;
