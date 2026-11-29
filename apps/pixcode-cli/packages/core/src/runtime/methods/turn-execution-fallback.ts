import { committedToolSearchDelivery } from "./turn-output-token-continuation.js";
import {
  STREAM_RECOVERY_DISCARDED_ERROR_NAME,
  STREAM_RECOVERY_DISCARDED_FINISH,
  ModelErrorCode,
  SessionEventType,
  TurnMachineImpl,
  traceContextToLogContext,
} from "../deps.js";
import type { MessageId, Model, TraceContext } from "../deps.js";
import type { ModelSelection } from "@pixcode/contracts";
import { isModelContextExceededError, projectExecutionErrorPayload } from "../helpers/index.js";
import type { AgentRuntimeInternal } from "../internal.js";
import type { ModelExecutionContext } from "../types.js";
import { rebuildContextPrefix } from "./context-refresh.js";
import { recordModelHistoryRound, type RegularTurnLoopState } from "./turn-loop-state.js";
import { createTurnModel, sameModelSelection } from "./turn-model.js";

type SelectionFallbackDeclaration = NonNullable<ModelExecutionContext["selectionFallback"]>;

export interface ExecutionSelectionFallbackMatch {
  reason: SelectionFallbackDeclaration["rules"][number]["reason"];
  providerErrorCode?: string;
  statusCode?: number;
}

export interface ExecutionSelectionCreationFallbackMatch {
  reason: "highspeed_selection_unavailable";
}

export type ExecutionFallbackCandidateSource = "declared_target" | "session_selection";

export interface ExecutionFallbackCandidate {
  source: ExecutionFallbackCandidateSource;
  selection: ModelSelection;
}

export interface ExecutionSelectionFallbackResult {
  applied: boolean;
  settledAcceptedTools: boolean;
}

/**
 * Pure match: When execution-scoped Selection cannot be parsed before the request is issued, the statement target is returned to continue the round.
 * Bug root cause: only adapter attribution is observed during request period return; Provider/Model disappears from Registry and will be deleted in createTurnModel
 * The stage fails first and the boundary is never reached. Only explicit Registry parsing errors are received here, configuration or request construction errors cannot be swallowed.
 */
export function matchExecutionSelectionCreationFallback(input: {
  error: unknown;
  selection: ModelSelection | undefined;
  selectionFallback: ModelExecutionContext["selectionFallback"];
  selectionScope: ModelExecutionContext["selectionScope"] | undefined;
}): ExecutionSelectionCreationFallbackMatch | undefined {
  const fallback = input.selectionFallback;
  if (input.selectionScope !== "execution" || !input.selection || !fallback) return undefined;
  if (input.selection.providerId !== fallback.providerId) return undefined;
  const code =
    typeof input.error === "object" && input.error !== null && "code" in input.error
      ? (input.error as { code?: unknown }).code
      : undefined;
  if (code !== ModelErrorCode.ProviderNotFound && code !== ModelErrorCode.ModelNotFound) {
    return undefined;
  }
  return { reason: "highspeed_selection_unavailable" };
}

/**
 * Pure parsing: Return target candidates sorted by priority (docs/highspeed/highspeed-card-spec.md §2.2).
 * - First take the `target` declared by the initiator (the submission selection when drawing cards, that is, the original session model), and then take the runtime session resident Selection.
 *   Bug root cause: The rollback target once relied only on the session-resident Selection, which was only in the runtime memory - cold recovery fell on the Registry
 *   When the window is just ready and the account rights are not resolved, the verification fails and is not bound. After that, only the acceleration wheel is sent and it will not be bound again. The downgrade is silently skipped at 3402.
 *   The entire round failed and the wrong bullet was played. The initiator clearly knows the original model when drawing cards, and it no longer bets on the runtime state after declaring the target.
 * - The candidate cannot be the current execution provider itself: returning the same failed endpoint will only fail again.
 * - Only one of the two candidates is the same to avoid recording the same target modeling failure twice.
 */
export function resolveExecutionFallbackCandidates(input: {
  declaredTarget: ModelSelection | undefined;
  executionProviderId: string;
  sessionSelection: ModelSelection | undefined;
}): ExecutionFallbackCandidate[] {
  const candidates: ExecutionFallbackCandidate[] = [];
  const seen = new Set<string>();
  const push = (
    source: ExecutionFallbackCandidateSource,
    selection: ModelSelection | undefined,
  ) => {
    if (!selection || selection.providerId === input.executionProviderId) return;
    const key = `${selection.providerId}/${selection.modelId}$${selection.options?.reasoningLevel ?? ""}`;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push({ source, selection });
  };
  push("declared_target", input.declaredTarget);
  push("session_selection", input.sessionSelection);
  return candidates;
}

/**
 * Pure match: Whether this model request fails and hits the return statement of Selection (docs/highspeed/highspeed-card-spec.md §2.2).
 * - Only check whether the model provider actually used in this step is the declared provider; failure must be clearly attributed to the provider/network boundary.
 * - User cancellation and context hyperwindow do not participate in the return: Cancel is closed by pressing Cancel, and the hyperwindow is handed over to reactive compact (returning to the same model and the same window will only exceed it once).
 * - Rules are matched in the order of declaration. The default providerErrorCode rule fails to match any upstream request; core does not interpret provider error codes by itself.
 *   Nor is it hard-coded by provider id prefix, model name, or error text.
 */
export function matchExecutionSelectionFallback(input: {
  error: unknown;
  executionProviderId: string;
  selectionFallback: ModelExecutionContext["selectionFallback"];
  turnAborted: boolean;
}): ExecutionSelectionFallbackMatch | undefined {
  const fallback = input.selectionFallback;
  if (!fallback || input.turnAborted) return undefined;
  if (input.executionProviderId !== fallback.providerId) return undefined;
  if (isModelContextExceededError(input.error)) return undefined;
  const attribution = projectExecutionErrorPayload(input.error).attribution;
  // Root cause of the bug: The no-error-code catch-all rule also received unattributed exceptions in the past, and stream events that failed to be dropped into the library would be misjudged as providers.
  // The request fails and a second model request is triggered. Only failures that are explicitly attributed by the adapter to the current provider/network boundary can be rolled back.
  if (
    (attribution?.source !== "provider" && attribution?.source !== "network") ||
    attribution.providerId !== fallback.providerId
  ) {
    return undefined;
  }
  const providerErrorCode = attribution.providerErrorCode;
  const rule = fallback.rules.find(
    (candidate) =>
      candidate.providerErrorCode === undefined ||
      candidate.providerErrorCode === providerErrorCode,
  );
  if (!rule) return undefined;
  return {
    reason: rule.reason,
    ...(providerErrorCode !== undefined ? { providerErrorCode } : {}),
    ...(attribution?.statusCode !== undefined ? { statusCode: attribution.statusCode } : {}),
  };
}

/**
 * Return the original model and continue the current round: retain the submitted history, only replace the subsequently requested model, and return it only once.
 * Even if there is nowhere to retreat, the settlement fact of the accepted tool is returned first, allowing the caller to retain the original error termination and not repeat the abandonment.
 */
export async function applyExecutionSelectionFallback(
  runtime: AgentRuntimeInternal,
  state: RegularTurnLoopState,
  input: {
    assistantCreatedAt: number;
    assistantMessageId: MessageId;
    error: unknown;
    executionModel: Model;
    match: ExecutionSelectionFallbackMatch;
    modelTraceContext: TraceContext;
    streamingToolCoordinator: {
      settleForModelFallback(assistantCreatedAt: number): Promise<boolean>;
    };
  },
): Promise<ExecutionSelectionFallbackResult> {
  const executionModelSelection = {
    providerId: input.executionModel.providerId,
    modelId: input.executionModel.modelId,
  };
  const executionProviderId = String(executionModelSelection.providerId);
  const declaredTarget = state.selectionFallback?.target;
  // Subsequent input may have updated the Session; the old speed wheel could only read the normal selection that was fixed at startup.
  const sessionSelection = state.highspeedFallbackSelection;
  // The returned request will go through the user's own regular authentication, so the requestDependencies for this execution will no longer be carried, and the retry budget will also return to the default file.
  const candidates = resolveExecutionFallbackCandidates({
    declaredTarget,
    executionProviderId,
    sessionSelection,
  });
  const skippedCandidates: Array<{
    source: ExecutionFallbackCandidateSource;
    providerId: string;
    modelId: string;
    error: string;
  }> = [];
  let resolved: { candidate: ExecutionFallbackCandidate; model: Model } | undefined;
  for (const candidate of candidates) {
    try {
      // When the target is not resolvable in the current Registry (for example, the provider is not published), modeling will throw an error: just jump to the next candidate.
      // Modeling errors cannot be allowed to replace the true cause of acceleration failure.
      resolved = { candidate, model: createTurnModel(runtime, { selection: candidate.selection }) };
      break;
    } catch (error) {
      skippedCandidates.push({
        source: candidate.source,
        providerId: candidate.selection.providerId,
        modelId: candidate.selection.modelId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  const failureAttribution = {
    ...(input.match.statusCode !== undefined ? { statusCode: input.match.statusCode } : {}),
    ...(input.match.providerErrorCode !== undefined
      ? { providerErrorCode: input.match.providerErrorCode }
      : {}),
    errorMessage: input.error instanceof Error ? input.error.message : String(input.error),
  };
  // Bug root cause: The old implementation places tool settlement after successful target resolution; when there is no target, the caller prohibits recovery of the same model.
  // In the end, only abandon is executed, causing the real results to be lost and the durable ToolPart to stop in pending/running. Whether to close the accepted tool
  // There are two decisions on whether to continue to request the model, and the live/durable/cold history must be submitted by the coordinator first.
  const settledAcceptedTools = await input.streamingToolCoordinator.settleForModelFallback(
    input.assistantCreatedAt,
  );
  if (!resolved) {
    // There is no way to retreat but to make this round fail with real errors, but it must leave traces: this branch used to be completely silent, and users only saw the banner that the entire round failed.
    // The log cannot distinguish between "not downgraded" and "original model failed again after downgrading".
    runtime.logger?.warn(
      "Execution model request failed but no fallback target could be resolved",
      {
        ...traceContextToLogContext(input.modelTraceContext),
        event: "model.execution_selection.fallback_unavailable",
        module: "core.runtime",
        status: "failed",
        reason: input.match.reason,
        fromProviderId: executionProviderId,
        fromModelId: String(executionModelSelection.modelId),
        hasDeclaredTarget: declaredTarget !== undefined,
        hasSessionSelection: sessionSelection !== undefined,
        skippedCandidates,
        ...failureAttribution,
      },
    );
    // There is no fallback event for the Renderer to return the card, and the error code for the whole round is the provider error code; put "attributed and nowhere to return"
    // It is recorded in the status of this round, and TurnError attribution is issued accordingly (spec §2.2 Card will be ejected if it fails).
    state.highspeedFallbackUnavailable = true;
    return { applied: false, settledAcceptedTools };
  }
  const fallbackSelection = resolved.candidate.selection;
  const fallbackModel = resolved.model;
  // Downgrade will cover up the real failure of the acceleration endpoint (such as 401 caused by missing Coding Plan header), leaving a warn with attribution to return
  // It can still be found from the log; only the attribution field is recorded, and the authentication material and request body are not recorded.
  runtime.logger?.warn("Execution model request failed; falling back to the original model", {
    ...traceContextToLogContext(input.modelTraceContext),
    event: "model.execution_selection.fallback",
    module: "core.runtime",
    status: "completed",
    reason: input.match.reason,
    fromProviderId: executionProviderId,
    fromModelId: String(executionModelSelection.modelId),
    toProviderId: fallbackSelection.providerId,
    toModelId: fallbackSelection.modelId,
    toSource: resolved.candidate.source,
    ...(skippedCandidates.length > 0 ? { skippedCandidates } : {}),
    ...failureAttribution,
  });
  await runtime.persistAssistantMessage(
    input.assistantMessageId,
    state.userMessageId,
    input.assistantCreatedAt,
    {
      completed: Date.now(),
      toolSearchDelivery: committedToolSearchDelivery(state.turnRequestState),
      // Bug root cause: Only writing completed will cause the process to be misjudged as successful by cold recovery when it exits before returning the answer.
      // Reuse the unified discarded contract, indicating that the attempt has been invalidated but the entire user request is still waiting for subsequent assistants.
      error: {
        name: STREAM_RECOVERY_DISCARDED_ERROR_NAME,
        data: {
          message:
            "Execution-model output was discarded before continuing with the fallback model.",
        },
      },
      finish: STREAM_RECOVERY_DISCARDED_FINISH,
    },
    input.modelTraceContext,
    input.executionModel,
  );
  const fallbackEvent = runtime.createEvent(
    SessionEventType.TurnExecutionModelFallback,
    {
      ...(state.inputId ? { inputId: state.inputId } : {}),
      reason: input.match.reason,
      fromModelSelection: executionModelSelection,
      toModelSelection: {
        providerId: fallbackSelection.providerId,
        modelId: fallbackSelection.modelId,
      },
    },
    state.turnTraceContext,
  );
  await runtime.appendEvent(fallbackEvent, state.turnTraceContext);
  state.events.push(fallbackEvent);
  // Reason for repair: The Harness copy of Context Prefix is ​​generated according to the mid-conversation system capability of the request model;
  // When only changing state.model, the return request still contains the copy of the execution model, which is inconsistent with the actual reminder channel.
  const selectionChanged = !sameModelSelection(state.model, fallbackModel);
  state.model = fallbackModel;
  if (selectionChanged) {
    state.turnRequestState.entries = rebuildContextPrefix(runtime, {
      model: fallbackModel,
      turnRequestEntries: state.turnRequestState.entries,
    });
  }
  // Only downgrade once: If the returned normal model fails again, the entire round must fail with the true error.
  state.selectionFallback = undefined;
  if (!settledAcceptedTools) {
    state.modelResponse = "";
    state.modelStepCount += 1;
    recordModelHistoryRound(state);
    state.turnMachine = new TurnMachineImpl(state.turnMachine.receiveModelResponse(""));
    state.turnMachine = new TurnMachineImpl(state.turnMachine.aggregateResults());
  }
  return { applied: true, settledAcceptedTools };
}
