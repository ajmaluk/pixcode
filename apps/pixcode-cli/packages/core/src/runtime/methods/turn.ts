import {
  PLUGIN_DISCOVERY_INPUT,
  beginLocalTurnPreparation,
  type LocalTtftDetail,
} from "@pixcode/contracts";
import { runtimeInputMetadata } from "../../agent/runtime-input-presentation.js";
import {
  buildLifecycleHookContextEntry,
  commitPendingSessionStartContext,
  stageSessionStartContext,
} from "./hooks.js";
import { refreshWorkspaceTrustAdmission } from "./mcp.js";
import { withConversationQuotes } from "../helpers/conversation-quotes.js";
import {
  ensureGroupTaskPermissionScope,
  readFirstMessageAttribution,
  telemetryInputOrigin,
  TELEMETRY_INPUT_ORIGIN_ATTRIBUTE,
} from "./input-intent-persistence.js";
import { prepareOffPeakTurn } from "../off-peak/runtime.js";
import {
  CoreErrorType,
  HookEventName,
  SessionEventType,
  createChildTraceContext,
  createQueryId,
  createModelUsageSummaryFromEvents,
  createMessageId,
  createTurnId,
  runWithContextAsync,
  traceContextToLogContext,
  TurnMachineImpl,
} from "../deps.js";
import type {
  HookRunResult,
  MessageId,
  MessagePart,
  Model,
  ModelSelection,
  QueryId,
  SessionEvent,
  SessionGoal,
  TurnState,
} from "../deps.js";
import {
  parseCompactCommand,
  parseRewindCommand,
  createTurnAbortScope,
  throwIfTurnAborted,
  createTurnFailureError,
  isExternalTurnFault,
  isTurnCancellationError,
  appendTurnOutcomeEvent,
  buildRuntimeUserEntriesFromTurn,
  buildUserContentFromTurn,
  logResolvedTurnAttachments,
  resolveTurnAttachments,
  summarizeTurnAttachmentsForEvent,
  runtimeMetadataForSyntheticUserMessageSource,
} from "../helpers/index.js";
import type { ActiveTurnSteeringState, ExecuteTurnOptions, TurnResult } from "../types.js";
import type { ActiveTurnStartReservation } from "../types.js";
import type { AgentRuntimeInternal } from "../internal.js";
import { createRuntimeCommandId } from "../command-queue.js";
import type { PromptRuntimeCommand } from "../command-queue.js";
import { enqueueCancellableRuntimeCommand } from "./runtime-command-submit.js";
import { buildReferencedSessionContextReminderBody } from "../../session-context/references.js";
import { VISUAL_REFERENCE_REQUIRED_MARKER } from "../../skills/native-interactive.js";
import { ensureVisualizationReference } from "../helpers/gen-ui-output.js";
import { runRegularTurnLoop } from "./turn-loop.js";
import { appendInterruptMarker } from "./interrupt-marker.js";
import {
  maybeStartDeferredSessionTitleGeneration,
  maybeStartSessionTitleGeneration,
} from "./session-title.js";
import type { RegularTurnLoopState } from "./turn-loop-state.js";
import { finishOutputTokenRecovery } from "./turn-output-token-continuation.js";
import { recordTurnUsageFact } from "./usage-observability.js";
import { persistStableForkCompletionBoundary } from "./stable-fork-boundary.js";
import {
  closeGoalStateChangeReminderDeferral,
  openGoalStateChangeReminderDeferral,
} from "./goal-state-reminder.js";
import {
  disposeProjectMemoryRecallPrefetch,
  startProjectMemoryRecallPrefetch,
} from "../helpers/project-memory-recall.js";
import { ACTIVE_PROJECT_MEMORY_RETRIEVAL_BRANCH } from "../../memory/project-memory-retrieval-branch.js";
import { scheduleProjectMemoryExtraction } from "../helpers/project-memory-extraction.js";
import { appendBrowserTurnScreenshot } from "./browser-turn-screenshot.js";
import { clearBrowserTurnState } from "../../repl/browser-turn-state.js";
import {
  acceptSubmissionModelSelection,
  captureHighspeedFallbackSelection,
  applySubmissionExecutionState,
  createTurnModel,
  resolveExecutionModelRetryBudget,
} from "./turn-model.js";
import { rebuildContextPrefix } from "./context-refresh.js";
import {
  matchExecutionSelectionCreationFallback,
  resolveExecutionFallbackCandidates,
} from "./turn-execution-fallback.js";

const TARGET_RUN_HEARTBEAT_MS = 15_000;
const MODEL_CREATION_FAILED_MESSAGE = "Model creation failed";
const MODEL_CREATION_TURN_PHASE = "model_creation";
const TURN_EXECUTION_FAILED_MESSAGE = "Turn execution failed";

export async function executeTurn(
  this: AgentRuntimeInternal,
  input: string,
  attachments?: TurnState["attachments"],
  options?: ExecuteTurnOptions,
): Promise<TurnResult> {
  if (options?.modelExecution) {
    options = {
      ...options,
      modelExecution: captureHighspeedFallbackSelection(this, options.modelExecution),
    };
  }
  return await enqueueCancellableRuntimeCommand<TurnResult, PromptRuntimeCommand>(this, {
    abortSignal: options?.abortSignal,
    onCommandAccepted: () => {
      // The original executeTurn shares admission semantics with protocol admission; old selections are no longer overwritten after the Loop starts.
      void acceptSubmissionModelSelection(
        this,
        options?.intent,
        options?.traceContext ?? this.rootTraceContext,
        options?.modelExecution,
      ).catch((error) => {
        this.logger?.warn("Accepted model selection projection failed", { error: String(error) });
      });
    },
    createCommand: ({ reject, resolve }) => ({
      attachments,
      createdAt: new Date(),
      id: createRuntimeCommandId(),
      input,
      mode: "prompt",
      options,
      priority: "next",
      reject,
      resolve,
      traceContext: options?.traceContext ?? this.rootTraceContext,
    }),
  });
}

export async function executeTurnCommand(
  this: AgentRuntimeInternal,
  input: string,
  attachments?: TurnState["attachments"],
  options?: ExecuteTurnOptions,
  startReservation?: ActiveTurnStartReservation,
): Promise<TurnResult> {
  // Normal Turn used to read the Session Selection/output style after the asynchronous initialization was completed.
  // Die cutting that occurs during initialization will cross the admission boundary, and the error will affect the Turn that has already started.
  // This freezes the facts for this round before any awaits; subsequent configuration changes only apply to the next round.
  const offPeakTurn = prepareOffPeakTurn(this, options);
  options = offPeakTurn.options;
  const admittedModelSelection =
    options?.intent?.modelSelection ??
    (options && "executionSelection" in options
      ? options.executionSelection
      : this.getSessionModelSelection());
  // New input during the acceleration round can update the Session continuation selection; when the card expires, it must return to the normal model when this round is started.
  const highspeedFallbackSelection = options?.modelExecution?.selectionFallback
    ? structuredClone(
        "highspeedFallbackSelection" in options.modelExecution
          ? options.modelExecution.highspeedFallbackSelection
          : this.getSessionModelSelection(),
      )
    : undefined;
  const admittedOutputStyle = this.config.outputStyle;
  const compactInstructions = parseCompactCommand(input);
  const rewindCommand = parseRewindCommand(input);
  const turnId = startReservation?.turnId ?? createTurnId();
  const queryId = options?.queryId ?? (options?.inputId as QueryId | undefined) ?? createQueryId();
  const displayInput = options?.displayInput ?? input;
  const inputOrigin = telemetryInputOrigin(options?.intent, options?.traceContext?.attributes);
  const baseTurnTraceContext =
    startReservation?.traceContext ??
    createChildTraceContext(options?.traceContext ?? this.rootTraceContext, {
      queryId,
      sessionId: this.sessionId,
      turnId,
      attributes: {
        turnNumber: this.turnNumber,
      },
    });
  const turnTraceContext = inputOrigin
    ? {
        ...baseTurnTraceContext,
        attributes: {
          ...baseTurnTraceContext.attributes,
          [TELEMETRY_INPUT_ORIGIN_ATTRIBUTE]: inputOrigin,
        },
      }
    : baseTurnTraceContext;
  const traceId = turnTraceContext.traceId;
  const turnStartedAtMs = Date.now();
  const targetRunInputID = options?.inputId ?? String(turnId);
  const events: SessionEvent[] = [];
  let turnMachine = TurnMachineImpl.create(this.sessionId, this.turnNumber, input, traceId, turnId);
  this.currentTurnFileChanges = new Map();
  if (!startReservation) this.reserveTurnStart(turnId, turnTraceContext, "regular");

  const turnAbortScope = createTurnAbortScope(options?.abortSignal);
  const turnAbortSignal = turnAbortScope.signal;
  let activeTurn: ActiveTurnSteeringState | undefined;
  let startedTarget: SessionGoal | null = null;
  let targetRunHeartbeat: ReturnType<typeof setInterval> | undefined;
  let userMessageId: MessageId | undefined;
  let loopState: RegularTurnLoopState | undefined;
  let shouldRetryTitleGenerationAfterTurn = false;
  // The root cause candidate for "has been working for N seconds" but has no final state online is: await before the inner Turn try/catch
  // Refuse to wear it directly. Record the current stage and distinguish whether it has been processed by the inner layer to facilitate production log restoration stuck points.
  let turnPhase = "queued";
  let turnFailureHandled = false;
  let finishPreparation: () => void = () => {};
  const preparationStages: Record<string, LocalTtftDetail["stage"]> = {
    context_initialization: "context",
    session_start_hooks: "hooks",
    user_prompt_hooks: "hooks",
    session_persistence: "persistence",
    turn_started_event: "persistence",
    target_accounting: "persistence",
  };
  const startTurnPhase = (phase: string): number => {
    const stage = preparationStages[phase];
    finishPreparation =
      stage && stage !== "attempt" && stage !== "retry_wait" && stage !== "user_confirmation"
        ? beginLocalTurnPreparation(turnTraceContext, stage)
        : () => {};
    turnPhase = phase;
    const startedAt = Date.now();
    this.logger?.info("Turn phase started", {
      ...traceContextToLogContext(turnTraceContext),
      event: "turn.phase.started",
      module: "core.runtime",
      phase,
      status: "started",
    });
    return startedAt;
  };
  const completeTurnPhase = (phase: string, startedAt: number): void => {
    finishPreparation();
    this.logger?.info("Turn phase completed", {
      ...traceContextToLogContext(turnTraceContext),
      durationMs: Date.now() - startedAt,
      event: "turn.phase.completed",
      module: "core.runtime",
      phase,
      status: "completed",
    });
  };
  const turnTelemetry = this.agentTelemetry.turn({
    inputSource: options?.inputSource,
    traceContext: turnTraceContext,
    turnNumber: this.turnNumber,
  });

  const execute = () =>
    runWithContextAsync(turnTraceContext, async () => {
      const executionStartedAt = performance.timeOrigin + performance.now();
      beginLocalTurnPreparation(turnTraceContext, "execution")();
      throwIfTurnAborted(turnAbortSignal);
      let admittedModel: Model | undefined;
      let effectiveExecutionSelection = admittedModelSelection;
      let effectiveRequestDependencies = options?.modelExecution?.requestDependencies;
      let creationFallback:
        | {
            reason: "highspeed_selection_unavailable";
            fromModelSelection: ModelSelection;
            toModelSelection: ModelSelection;
          }
        | undefined;
      // After the ordinary round fails to create the model, the accepted input must still be retained; here only the original error is recorded, and the main life cycle is dropped and completed.
      let creationFailure: { error: unknown } | undefined;
      // The creation period return statement hits but all candidates cannot be created: TurnError attribution needs to bring this fact so that the Renderer can invalidate the matching card.
      let creationFallbackUnavailable = false;
      try {
        admittedModel =
          rewindCommand === null
            ? createTurnModel(this, {
                requestDependencies: options?.modelExecution?.requestDependencies,
                selection: admittedModelSelection,
                // Execution handle with fallback statement 0 retries: Failure immediately returns to the turn step fallback session model.
                retryBudget: resolveExecutionModelRetryBudget({
                  selection: admittedModelSelection,
                  selectionFallback: options?.modelExecution?.selectionFallback,
                }),
              })
            : undefined;
      } catch (error) {
        let reportedCreationError = error;
        const creationFallbackMatch = matchExecutionSelectionCreationFallback({
          error,
          selection: admittedModelSelection,
          selectionFallback: options?.modelExecution?.selectionFallback,
          selectionScope: options?.modelExecution?.selectionScope,
        });
        const selectionFallback = options?.modelExecution?.selectionFallback;
        if (creationFallbackMatch && admittedModelSelection && selectionFallback) {
          const skippedCandidates: Array<{
            source: string;
            providerId: string;
            modelId: string;
            error: string;
          }> = [];
          const candidates = resolveExecutionFallbackCandidates({
            declaredTarget: selectionFallback.target,
            executionProviderId: admittedModelSelection.providerId,
            sessionSelection: highspeedFallbackSelection,
          });
          for (const candidate of candidates) {
            try {
              admittedModel = createTurnModel(this, { selection: candidate.selection });
              effectiveExecutionSelection = candidate.selection;
              effectiveRequestDependencies = undefined;
              creationFallback = {
                reason: creationFallbackMatch.reason,
                fromModelSelection: admittedModelSelection,
                toModelSelection: candidate.selection,
              };
              this.logger?.warn(
                "Execution model selection was unavailable; falling back before the request",
                {
                  ...traceContextToLogContext(turnTraceContext),
                  event: "model.execution_selection.creation_fallback",
                  module: "core.runtime",
                  status: "completed",
                  reason: creationFallbackMatch.reason,
                  fromProviderId: admittedModelSelection.providerId,
                  fromModelId: admittedModelSelection.modelId,
                  toProviderId: candidate.selection.providerId,
                  toModelId: candidate.selection.modelId,
                  toSource: candidate.source,
                  ...(skippedCandidates.length > 0 ? { skippedCandidates } : {}),
                  errorMessage: error instanceof Error ? error.message : String(error),
                },
              );
              break;
            } catch (fallbackError) {
              // After Highspeed has been confirmed to be unavailable, if the normal model cannot be created, the user should see an actionable normal model error.
              // It is no longer possible to expose Registry errors that hide the execution of a Provider.
              reportedCreationError = fallbackError;
              skippedCandidates.push({
                source: candidate.source,
                providerId: candidate.selection.providerId,
                modelId: candidate.selection.modelId,
                error:
                  fallbackError instanceof Error ? fallbackError.message : String(fallbackError),
              });
            }
          }
          if (!creationFallback) {
            creationFallbackUnavailable = true;
            this.logger?.warn(
              "Execution model selection was unavailable and no fallback model could be created",
              {
                ...traceContextToLogContext(turnTraceContext),
                event: "model.execution_selection.creation_fallback_unavailable",
                module: "core.runtime",
                status: "failed",
                reason: creationFallbackMatch.reason,
                fromProviderId: admittedModelSelection.providerId,
                fromModelId: admittedModelSelection.modelId,
                skippedCandidates,
                errorMessage: error instanceof Error ? error.message : String(error),
              },
            );
          }
        }
        // Bug root cause: When Provider/Model is temporarily missing from the Registry, the old logic ends Turn directly before the request.
        // During the request period selectionFallback never gets a chance to run. After successfully creating the statement target, continue the existing Turn main chain.
        if (!admittedModel) {
          if (compactInstructions === null) {
            // Bug root cause: After the branch cut of edit/retry has been submitted, the Registry may still change before Core creates the model;
            // Accepted input must be promoted to TurnStarted + persistent message, otherwise only history truncation will be left, and the text cannot be restored even if restarted.
            // CR-01: The previous version copied a copy of the drop-in process and executed it outside the main try. Failure in attachment, cancellation or storage will directly exit.
            // There is no final state after TurnStarted and the original creation errors are overwritten. Only errors are recorded here, and the dropout and final state are handed over to the main chain.
            creationFailure = { error: reportedCreationError };
          } else {
            // /compact does not generate user messages, and writes the final state directly if the creation fails.
            turnFailureHandled = true;
            const coreError = createTurnFailureError(
              reportedCreationError,
              turnAbortSignal,
              MODEL_CREATION_FAILED_MESSAGE,
            );
            await appendTurnOutcomeEvent(this, {
              coreError,
              events,
              durationMs: Date.now() - turnStartedAtMs,
              turnPhase: MODEL_CREATION_TURN_PHASE,
              inputId: options?.inputId,
              // The card identity is still based on the intent frozen at the time of acceptance, and you cannot rely on userInput in the paging window to check back.
              highspeedCardId: options?.intent?.highspeed?.cardId,
              highspeedFallbackUnavailable: creationFallbackUnavailable,
              traceContext: turnTraceContext,
              fallbackMessage: MODEL_CREATION_FAILED_MESSAGE,
              logEvent: "turn.failed",
              logLabel: "Turn",
            });
            throw coreError;
          }
        }
      }
      let phaseStartedAt: number;
      // Bug root cause: Context/SessionStart is still executed after the creation error is determined, and it will be overwritten by a secondary I/O error before TurnStarted.
      // And consume a one-time SessionStart in advance. The failed round skips them and only reuses the subsequent input persistence and final state main chain.
      if (!creationFailure) {
        phaseStartedAt = startTurnPhase("context_initialization");
        if (this.contextInitialized) {
          // Each subsequent model step reprojects the Context according to the Model actually held by that step;
          // Session Selection only determines which Model will be created in the future and cannot serve as an execution fact.
          rebuildContextPrefix(this, { model: admittedModel });
        } else {
          // The first round of initialization has used admitted Model to construct and install the complete Context, and then rebuild
          // The same Prefix will be constructed twice in succession. The uninitialized and initialized branches are mutually exclusive and are only constructed once per model step.
          await this.ensureContextInitialized(turnTraceContext, admittedModel);
        }
        completeTurnPhase("context_initialization", phaseStartedAt);
        throwIfTurnAborted(turnAbortSignal);
        phaseStartedAt = startTurnPhase("session_start_hooks");
        const sessionStartHookResult = await this.runSessionStartHooks(
          "startup",
          turnTraceContext,
          turnAbortSignal,
          admittedModel,
        );
        completeTurnPhase("session_start_hooks", phaseStartedAt);
        // The first round of session rows has not been created yet, so the results are first put into the slot to be written, and then submitted after the session is written to the database (see session_persistence below).
        stageSessionStartContext(this, sessionStartHookResult.additionalContexts);
      }

      if (compactInstructions !== null) {
        const compactModel = await applySubmissionExecutionState(
          this,
          options?.intent,
          turnTraceContext,
          options?.modelExecution,
          admittedModel,
        );
        return this.executeManualCompact(
          input,
          compactInstructions,
          turnId,
          turnTraceContext,
          turnAbortSignal,
          options?.inputId,
          compactModel,
        );
      }
      if (rewindCommand !== null) {
        return this.executeRewindCommand(
          input,
          rewindCommand,
          turnId,
          turnTraceContext,
          turnAbortSignal,
          options?.inputId,
        );
      }
      // If the wheel fails to be created, it will not enter the model step, and the guide cannot be consumed; when it cannot be steered, the caller will change the queue.
      activeTurn = this.beginActiveTurn(
        turnId,
        turnTraceContext,
        "regular",
        creationFailure === undefined,
        {
          ...(options?.inputId === undefined ? {} : { inputId: options.inputId }),
        },
      );
      this.logger?.info("Turn started", {
        ...traceContextToLogContext(turnTraceContext),
        event: "turn.started",
        inputLength: input.length,
        module: "core.runtime",
        status: "started",
      });

      turnMachine = new TurnMachineImpl(turnMachine.start());
      phaseStartedAt = startTurnPhase("session_persistence");
      await this.ensureSessionPersisted(displayInput, turnTraceContext);
      // The context of SessionStart (startup/resume/fork) is written before this round of input.
      // Reason for repair: Only memory was written before, but it was lost after cold recovery, the request prefix was changed, and the cache was invalid.
      await commitPendingSessionStartContext(this, turnTraceContext);
      await this.persistPendingWorktreeCreationTimeline(turnTraceContext);
      await ensureGroupTaskPermissionScope(this.sessionStore, this.sessionId, options?.intent);
      // execution-scoped temporary Provider (such as idle tasks) has its own model for this round and does not rewrite it
      // Session Selection; Ordinary Submission only applies its atomic selection when it actually starts running.
      // The creation failure wheel is no longer applied: repeated modeling will throw an error again outside the main try; the selection, mode, and plan will not be overridden.
      // Does not occupy target turns.
      const submissionModel = creationFailure
        ? undefined
        : await applySubmissionExecutionState(
            this,
            options?.intent,
            turnTraceContext,
            options?.modelExecution,
            admittedModel,
          );
      startedTarget = creationFailure
        ? null
        : await this.readSessionTargetForContext(turnTraceContext);
      completeTurnPhase("target_read", phaseStartedAt);
      if (startedTarget?.status !== "active") {
        startedTarget = null;
      }
      userMessageId =
        options?.skipInputRecord === true
          ? (options.recordedInputMessageId ?? createMessageId())
          : createMessageId();
      // Attachment display meta-information is delivered with TurnStarted (v4 projection → userInput row.attachments).
      // The workspace checkpoint is hung on the user messageId; first generate the id and then send TurnStarted.
      // Only with v4 projection can you use turn rowId to retrieve the file checkpoint of this round, so as to avoid empty checking when the summary is counted.
      const attachmentMetas = summarizeTurnAttachmentsForEvent(attachments);
      const isFirstMessage = await readFirstMessageAttribution(
        this.sessionStore,
        this.sessionId,
        options?.intent?.queueItemId ?? options?.inputId,
        this.turnNumber,
      ).catch((error: unknown) => {
        this.logger?.warn("First message telemetry attribution unavailable", {
          ...traceContextToLogContext(turnTraceContext),
          event: "telemetry.first_message.unavailable",
          module: "core.runtime",
          errorMessage: error instanceof Error ? error.message : String(error),
        });
        return undefined;
      });
      const turnStartedEvent = this.createEvent(
        SessionEventType.TurnStarted,
        {
          isFirstMessage,
          executionStartedAt,
          turnNumber: this.turnNumber,
          input: displayInput,
          messageId: userMessageId,
          inputId: options?.inputId,
          ...(options?.automationId
            ? { automationId: options.automationId }
            : options?.offPeakTaskId
              ? {
                  offPeakTaskId: options.offPeakTaskId,
                  ...(options.offPeakRunType ? { offPeakRunType: options.offPeakRunType } : {}),
                }
              : {}),
          foregroundExecutionId: this.activeForegroundExecution?.foregroundExecutionId,
          queryId,
          inputSource: options?.inputSource,
          ...(inputOrigin ? { inputOrigin } : {}),
          inputVisibility: options?.inputVisibility,
          originMeta: options?.originMeta,
          ...(options?.epilogueStart === undefined ? {} : { epilogueStart: options.epilogueStart }),
          ...(options?.backgroundSource ? { backgroundSource: options.backgroundSource } : {}),
          targetId: options?.targetId,
          ...(options?.intent ? { intent: options.intent } : {}),
          ...(attachmentMetas ? { attachments: attachmentMetas } : {}),
        },
        turnTraceContext,
      );
      phaseStartedAt = startTurnPhase("turn_started_event");
      await this.appendEvent(turnStartedEvent, turnTraceContext);
      completeTurnPhase("turn_started_event", phaseStartedAt);
      events.push(turnStartedEvent);
      phaseStartedAt = startTurnPhase("target_accounting");
      startedTarget = await this.startTargetTurnAccounting({
        inputID: targetRunInputID,
        startedAtMs: turnStartedAtMs,
        startedTarget,
        traceContext: turnTraceContext,
      });
      completeTurnPhase("target_accounting", phaseStartedAt);
      if (startedTarget && this.sessionStore?.heartbeatTargetRun) {
        targetRunHeartbeat = setInterval(() => {
          void this.trackResidencyBlockingWork(
            this.heartbeatTargetTurnAccounting({
              inputID: targetRunInputID,
              seenAtMs: Date.now(),
              startedTarget,
              traceContext: turnTraceContext,
            }),
          );
        }, TARGET_RUN_HEARTBEAT_MS);
        if (typeof targetRunHeartbeat === "object" && "unref" in targetRunHeartbeat) {
          targetRunHeartbeat.unref();
        }
      }

      try {
        phaseStartedAt = startTurnPhase("user_prompt_hooks");
        const userPromptHookResult: HookRunResult = options?.skipUserPromptSubmitHooks
          ? { additionalContexts: [] }
          : await this.runUserPromptSubmitHooks(
              input,
              attachments,
              turnTraceContext,
              turnAbortSignal,
            );
        completeTurnPhase("user_prompt_hooks", phaseStartedAt);
        if (userPromptHookResult.preventContinuation) {
          const response =
            userPromptHookResult.stopReason ?? "Prompt blocked by UserPromptSubmit hook.";
          if (activeTurn) activeTurn.steerable = false;
          turnMachine = new TurnMachineImpl(turnMachine.complete(response, "success"));
          const turnUsage = createModelUsageSummaryFromEvents(events);
          const completeEvent = this.createEvent(
            SessionEventType.TurnComplete,
            {
              response,
              tokenCount: 0,
              usage: turnUsage,
              toolCallCount: 0,
              duration: Date.now() - turnMachine.state.startedAt.getTime(),
              resultType: "success",
              cacheStats: this.messageHistory.getCacheStats(),
              inputId: options?.inputId,
            },
            turnTraceContext,
          );
          await this.appendEvent(completeEvent, turnTraceContext);
          events.push(completeEvent);
          await recordTurnUsageFact(this, {
            completedAt: Date.now(),
            events,
            startedAt: turnStartedAtMs,
            status: "completed",
            traceContext: turnTraceContext,
            turnId,
          });
          this.turnNumber++;
          const projection = await this.rebuildProjection();
          await this.accountTargetTurnCompletion({
            inputID: targetRunInputID,
            startedAtMs: turnStartedAtMs,
            startedTarget,
            traceContext: turnTraceContext,
            usage: turnUsage,
          });
          return {
            response,
            turnId,
            traceId,
            usage: turnUsage,
            events,
            projection,
          };
        }
        // The context of UserPromptSubmit is handed over to the first input attachment collection of this round, ranked after prompt and at the end of the input attachment batch;
        // rewind / retry will be deleted together when switching to this prompt, and will not be repeated.
        const userPromptHookContext = buildLifecycleHookContextEntry(
          HookEventName.UserPromptSubmit,
          userPromptHookResult.additionalContexts,
        );
        injectReferencedSessionContextReminderIntoMessageHistory.call(this, input, options);
        // The original text of the topic is read on demand by standard text attachments, and the archive of trusted sources cannot generate hidden context again.
        const resolvedAttachments = await resolveTurnAttachments(attachments, {
          abortSignal: turnAbortSignal,
          artifactStore: this.artifactStore,
          fileSystemPort: this.fileSystemPort,
          imageProcessorPort: this.imageProcessorPort,
          sessionId: this.sessionId,
          traceContext: turnTraceContext,
          turnId,
          workingDirectory: this.workingDirectory,
        });
        logResolvedTurnAttachments(this.logger, turnTraceContext, resolvedAttachments);
        const sharedContextRefs = options?.sharedContextRefs ?? options?.intent?.sharedContextRefs;
        if (sharedContextRefs && sharedContextRefs.length > 0) {
          const [reference] = sharedContextRefs;
          if (!reference || reference.kind !== "shared_context_import") {
            throw new Error("invalid shared context reference");
          }
          if (!this.sessionStore) throw new Error("shared context import storage is unavailable");
          const alreadyHydrated = this.messageHistory
            .borrowReadOnlyRuntimeEntries()
            .some(
              (entry) => entry.kind !== "attachment" && entry.metadata?.source === "shared_context",
            );
          if (!alreadyHydrated) {
            const importedMessages = await this.sessionStore.messages({
              sessionID: this.sessionId,
            });
            const contextMessage = importedMessages.find(
              (message) =>
                message.info.role === "user" &&
                message.info.source === "shared_context" &&
                message.info.metadata &&
                typeof message.info.metadata === "object" &&
                (message.info.metadata as Record<string, unknown>).contextId ===
                  reference.context_id,
            );
            const contextText = contextMessage?.parts
              .filter(
                (part): part is Extract<MessagePart, { type: "text" }> => part.type === "text",
              )
              .map((part) => part.text)
              .join("\n")
              .trim();
            if (!contextText) throw new Error("shared context content is unavailable");
            this.messageHistory.addUser(
              contextText,
              runtimeMetadataForSyntheticUserMessageSource("shared_context"),
            );
          }
        }
        await this.persistPendingModelChangeTimeline(turnTraceContext);
        if (options?.skipInputRecord !== true && options?.inputVisibility === "model-only") {
          const inputSource = options.inputSource ?? "goal-continuation";
          const userContent = buildUserContentFromTurn(input, resolvedAttachments);
          this.messageHistory.addUser(
            userContent,
            runtimeInputMetadata(options.inputPresentation) ??
              runtimeMetadataForSyntheticUserMessageSource(inputSource),
          );
          // /goal automatic continuation is the internal user-role input injected into the model by the runtime.
          // It is not a new message sent by the user in the chat. During persistence, raw input is retained for recovery/troubleshooting.
          // But using model-only semantics prevents the UI-facing snapshot from rendering it as a user bubble.
          await this.persistSyntheticUserNoticeForSession({
            messageID: userMessageId,
            metadata: {
              ...(options.targetId ? { targetId: options.targetId } : {}),
              ...(options.inputPresentation
                ? { inputPresentation: options.inputPresentation }
                : {}),
              visibility: "model-only",
            },
            sessionId: this.sessionId,
            source: inputSource,
            text: input,
            traceContext: turnTraceContext,
            visibility: "model-only",
          });
        } else if (options?.skipInputRecord !== true) {
          this.messageHistory.addEntries(
            buildRuntimeUserEntriesFromTurn(
              withConversationQuotes(
                input,
                options?.intent?.conversationQuotes,
                options?.intent?.botGroupSource,
              ),
              resolvedAttachments,
              {
                browserAmbientContext: options?.browserAmbientContext,
                genUiContext: options?.intent?.genUiContext,
                // The design mode capability signal only recognizes the intent.inputOrigin injected by Host in the v4 command, and does not use the trace attribute to cover it up:
                // The old version of session/send (the fallback path when Bot has attachments) does not have intent.inputOrigin or Bot clientId.
                // Even if someone writes telemetry.inputOrigin in the trace in the future, the design pattern will not be declared to IM users.
                ...(options?.intent?.inputOrigin
                  ? { inputOrigin: options.intent.inputOrigin }
                  : {}),
                ...(options?.intent?.clientId ? { inputClientId: options.intent.clientId } : {}),
              },
            ).map((entry) => {
              const metadata = runtimeInputMetadata(options?.inputPresentation);
              // Merge rather than replace: The input entry also has page state (genUiState) hanging on it.
              // Reason for repair: The overall replacement will delete it, and the immediate sending of the running round will lose the page status in the hot request.
              // When cold recovery is performed by merging and restoring, the requests before and after are inconsistent. The writing method is the same as cold recovery.
              return entry.kind !== "attachment" && metadata
                ? { ...entry, metadata: { ...entry.metadata, ...metadata } }
                : entry;
            }),
          );
          // /init and custom slash commands will expand the model input into longer internal
          // prompt. The visible history of the model must use the expanded input, but the UI display, session title and
          // Restoring the snapshot can only display the original query actually submitted by the user.
          await this.persistUserPrompt(
            userMessageId,
            displayInput,
            resolvedAttachments,
            turnTraceContext,
            {
              intent: options?.intent,
              inputPresentation: options?.inputPresentation,
              sessionInputId: options?.intent?.queueItemId,
              sourceCommandId: options?.inputId,
              ...(options?.epilogueStart === undefined
                ? {}
                : { epilogueStart: options.epilogueStart }),
            },
          );
          // The prompt reading follows the real new input and does not repeat as the model continues; the first input reuses the reading initialized by MCP.
          if (
            this.mcpTrustAdmissionRead &&
            (options?.inputSource === undefined || options.inputSource === "workflow_launch") &&
            runtimeInputMetadata(options?.inputPresentation)?.source !== "legacy_synthetic"
          ) {
            await refreshWorkspaceTrustAdmission(this, turnTraceContext);
          }
        }
        if (creationFailure) {
          // The accepted input has been dropped with TurnStarted and user message; no Agent is prepared, no title is generated, and no model is requested.
          // The final state is written uniformly by the catch below.
          throw creationFailure.error;
        }
        if (creationFallback) {
          // TurnStarted and user messages have been dropped into the library first, and both continuous/replayable projections can associate the return fact to the same input line.
          const fallbackEvent = this.createEvent(
            SessionEventType.TurnExecutionModelFallback,
            {
              ...(options?.inputId ? { inputId: options.inputId } : {}),
              reason: creationFallback.reason,
              fromModelSelection: creationFallback.fromModelSelection,
              toModelSelection: creationFallback.toModelSelection,
            },
            turnTraceContext,
          );
          await this.appendEvent(fallbackEvent, turnTraceContext);
          events.push(fallbackEvent);
        }
        // Configuration reading was done before input was displayed/persisted, and failure would cause the sent message to disappear from the interface.
        // Fixed the current round definition after the original input record, error/cancel the reuse of this layer, and does not start the title or model request.
        await this.prepareAgentDefinitions({
          signal: turnAbortSignal,
          traceContext: turnTraceContext,
        });
        throwIfTurnAborted(turnAbortSignal);
        if (options?.skipInputRecord !== true && options?.inputVisibility !== "model-only") {
          // Reason for repair: The title was generated before waiting for the master turn Start only after success, the user stop/cancel During the first round of requests
          // generated title never gets a chance to be initiated. The first query can be generated asynchronously after being persisted to avoid being delayed by the main link cancellation.
          const titleGenerationStarted = maybeStartSessionTitleGeneration.call(
            this,
            displayInput,
            userMessageId,
            turnTraceContext,
            {
              deferIfProviderRuntimeHeadersRefresh: true,
              offPeakExecutionId: options?.offPeakExecutionId,
            },
          );
          shouldRetryTitleGenerationAfterTurn = !titleGenerationStarted;
        }

        this.messageHistory.setCacheMiss();
        const loopModel = submissionModel ?? admittedModel;
        if (!loopModel) {
          throw new Error("Turn model was not created before execution");
        }
        startProjectMemoryRecallPrefetch(
          this,
          {
            model: loopModel,
            traceContext: turnTraceContext,
            turnAbortSignal,
          },
          ACTIVE_PROJECT_MEMORY_RETRIEVAL_BRANCH,
        );
        loopState = {
          activeTurn,
          ...(options?.automationId ? { automationId: options.automationId } : {}),
          // When idle, the identity of the dispatch wheel enters the loop state for the tool to execute the boundary deny OffPeakCreate.
          ...(options?.offPeakTaskId ? { offPeakTaskId: options.offPeakTaskId } : {}),
          ...(options?.offPeakExecutionId
            ? { offPeakExecutionId: options.offPeakExecutionId }
            : {}),
          anomalyWarningsInjected: 0,
          backgroundSubagentResultConsumed: options?.backgroundSubagentResultConsumed === true,
          workflowResultConsumed: options?.workflowResultConsumed === true,
          completedRealToolResultBatch: false,
          normalInputPreparationPending: "turn_input",
          // Parses real persistent input only once and does not treat command expansion or model-only continuations as user references.
          pluginReferenceInput:
            options?.inputVisibility === "model-only" ? undefined : displayInput,
          ...(userPromptHookContext ? { userPromptHookContext } : {}),
          currentUserMessageId: userMessageId,
          events,
          input,
          requiresVisualReference: input.includes(VISUAL_REFERENCE_REQUIRED_MARKER),
          ...(options?.inputId ? { inputId: options.inputId } : {}),
          modelResponse: "",
          model: loopModel,
          ...(options?.modelExecution?.selectionScope === "execution"
            ? { modelSelectionScope: "execution" as const }
            : {}),
          // The accelerator card rollback only uses the startup snapshot and does not change with subsequent user selections.
          ...(!creationFallback && options?.modelExecution?.selectionFallback
            ? {
                selectionFallback: options.modelExecution.selectionFallback,
                highspeedFallbackSelection,
              }
            : {}),
          ...(options?.modelExecution?.subagents && effectiveExecutionSelection
            ? {
                subagentModelOverride: {
                  selection: effectiveExecutionSelection,
                  requestDependencies: effectiveRequestDependencies,
                  background: options.modelExecution.subagents.background,
                },
              }
            : {}),
          modelStepCount: 0,
          historyRoundCount: 0,
          reactiveCompactAttemptedInCurrentModelStep: false,
          repeatedToolCallSignature: undefined,
          repeatedToolCallStreakCount: 0,
          stopHookContinuationCount: 0,
          streamRecoveryRetryCount: 0,
          tokenCount: 0,
          toolCallCount: 0,
          turnRequestState: {
            // Turn only borrows the canonical member collection once, and is then advanced by an explicit commit; the entry itself
            // Follows the immutability convention of MessageHistory.
            entries: [...this.messageHistory.borrowReadOnlyRuntimeEntries()],
            outputTokenContinuationCount: 0,
          },
          pluginDiscoveryUi: options?.intent?.[PLUGIN_DISCOVERY_INPUT] === true,
          toolDisallowlist: options?.toolDisallowlist,
          traceId,
          turnAbortSignal,
          turnId,
          turnMachine,
          turnOutputStyle: admittedOutputStyle,
          turnTraceContext,
          userMessageId,
        };

        openGoalStateChangeReminderDeferral(activeTurn);
        phaseStartedAt = startTurnPhase("regular_turn_loop");
        try {
          await runRegularTurnLoop.call(this, loopState);
          completeTurnPhase("regular_turn_loop", phaseStartedAt);
        } finally {
          finishOutputTokenRecovery(loopState.turnRequestState);
          await closeGoalStateChangeReminderDeferral.call(this, activeTurn, turnTraceContext);
        }
        turnMachine = loopState.turnMachine;

        const turnUsage = createModelUsageSummaryFromEvents(events);
        // goal usage/active-run is settled first, and then the exact goal/verifier boundary is fixed; only both
        // After being persisted, TurnComplete can allow projection/UI to open the final assistant fork.
        await this.accountTargetTurnCompletion({
          inputID: targetRunInputID,
          startedAtMs: turnStartedAtMs,
          startedTarget,
          traceContext: turnTraceContext,
          usage: turnUsage,
        });
        if (loopState.stableProductStartMessageId && loopState.stableBoundaryAssistantMessageId) {
          await persistStableForkCompletionBoundary(this, {
            boundaryMessageId: loopState.stableBoundaryAssistantMessageId,
            startMessageId: loopState.stableProductStartMessageId,
            historyRoundCount: loopState.historyRoundCount,
            traceContext: turnTraceContext,
          });
        }
        if (loopState.stableBoundaryAssistantMessageId) {
          await appendBrowserTurnScreenshot(
            this,
            loopState,
            loopState.stableBoundaryAssistantMessageId,
          );
        }
        if (loopState.requiresVisualReference && loopState.visualArtifactPath) {
          // The skill's reference line is the renderer's only signal to mount the visual. When
          // the model wrote the artifact but forgot the line, attach it from the real file path.
          loopState.modelResponse = ensureVisualizationReference(
            loopState.modelResponse,
            loopState.visualArtifactPath,
          );
        }
        const completeEvent = this.createEvent(
          SessionEventType.TurnComplete,
          {
            response: loopState.modelResponse,
            tokenCount: loopState.tokenCount,
            usage: turnUsage,
            toolCallCount: loopState.toolCallCount,
            historyRoundCount: loopState.historyRoundCount,
            duration: Date.now() - turnMachine.state.startedAt.getTime(),
            resultType: "success",
            ...(loopState.backgroundSubagentResultConsumed
              ? { backgroundSubagentResultConsumed: true }
              : {}),
            ...(loopState.workflowResultConsumed ? { workflowResultConsumed: true } : {}),
            cacheStats: this.messageHistory.getCacheStats(),
            inputId: options?.inputId,
          },
          turnTraceContext,
        );
        await this.appendEvent(completeEvent, turnTraceContext);
        events.push(completeEvent);
        await recordTurnUsageFact(this, {
          completedAt: Date.now(),
          events,
          startedAt: turnStartedAtMs,
          status: "completed",
          traceContext: turnTraceContext,
          turnId,
          userMessageId,
        });
        if (shouldRetryTitleGenerationAfterTurn && userMessageId) {
          // Models that require refreshing provider runtime headers before requesting
          // If the title is generated before the main turn, the authentication refresh window will be occupied first, causing the real user message to fail.
          maybeStartDeferredSessionTitleGeneration.call(
            this,
            displayInput,
            userMessageId,
            turnTraceContext,
            options?.offPeakExecutionId,
          );
        }
        this.turnNumber++;

        const projection = await this.rebuildProjection();
        this.logger?.info("Turn completed", {
          ...traceContextToLogContext(turnTraceContext),
          durationMs: Date.now() - turnMachine.state.startedAt.getTime(),
          event: "turn.completed",
          module: "core.runtime",
          status: "completed",
          toolCallCount: loopState.toolCallCount,
        });
        // The single-round execution strategy only suppresses the background extraction of this successful Turn and does not modify the Session Memory configuration.
        if (options?.modelExecution?.memoryExtraction !== "skip") {
          scheduleProjectMemoryExtraction(this, {
            model: loopState.model,
            traceContext: turnTraceContext,
          });
        }

        const result: TurnResult = {
          response: loopState.modelResponse,
          turnId,
          traceId,
          usage: turnUsage,
          events,
          projection,
        };
        return result;
      } catch (error) {
        turnFailureHandled = true;
        // CR-01: The failed creation round enters the main chain only to retain the accepted input. Ordinary failures in the library cannot cover model creation errors.
        // Just remember to warn. If the user cancels, the port will still be canceled; the host fault is only passed in through the abort signal.
        // createTurnFailureError will recognize the error before it is created.
        const reportedCreationFailure =
          creationFailure && !isTurnCancellationError(error, turnAbortSignal)
            ? creationFailure
            : undefined;
        if (reportedCreationFailure && error !== reportedCreationFailure.error) {
          this.logger?.warn("Accepted input persistence failed after model creation failed", {
            ...traceContextToLogContext(turnTraceContext),
            errorMessage: error instanceof Error ? error.message : String(error),
            event: "turn.model_creation.input_persistence_failed",
            module: "core.runtime",
            status: "failed",
          });
        }
        const fallbackMessage = reportedCreationFailure
          ? MODEL_CREATION_FAILED_MESSAGE
          : TURN_EXECUTION_FAILED_MESSAGE;
        const coreError = createTurnFailureError(
          reportedCreationFailure ? reportedCreationFailure.error : error,
          turnAbortSignal,
          fallbackMessage,
        );
        const preserveQueueAutoDrainOnCancel =
          coreError.type === CoreErrorType.TurnCancelled &&
          this.activeForegroundExecution?.preserveQueueAutoDrainOnCancel === true;
        const finishedTarget = await this.finishTargetTurnAccounting({
          endedAtMs: Date.now(),
          inputID: targetRunInputID,
          startedTarget,
          status: coreError.type === CoreErrorType.TurnCancelled ? "paused" : undefined,
          traceContext: turnTraceContext,
        });
        if (finishedTarget?.targetID === startedTarget?.targetID) {
          startedTarget = finishedTarget;
        }
        // The stopped round leaves an interruption mark for the model; send-now preemption is to deliver the next input without marking it.
        // Reason for repair: When an external failure of the host terminates the current round, the canceled tool result has been written as stop text, but there is no mark;
        // It is also an abort, leaving the same mark as the user's abort.
        const abortedTurn =
          coreError.type === CoreErrorType.TurnCancelled ||
          isExternalTurnFault(turnAbortSignal?.reason);
        if (loopState && abortedTurn && !preserveQueueAutoDrainOnCancel) {
          await appendInterruptMarker(this, loopState, turnTraceContext);
        }
        if (coreError.type === CoreErrorType.TurnCancelled) {
          await this.pauseActiveTargetForCancellation(turnTraceContext);
          if (activeTurn) {
            await this.fallbackPendingGuidesToQueue({
              activeTurn,
              events,
              reasonCode: "guide.turnInterrupted",
              traceContext: turnTraceContext,
            });
          }
        }
        // Ordinary TurnError only ends the current turn and does not cancel the accepted future input.
        // V4 TurnError projection cuts the queue into error-paused, and the runtime synchronously closes the inline drain.
        // Retains queued input, waiting for the user to explicitly continue.
        if (activeTurn && coreError.type !== CoreErrorType.TurnCancelled) {
          const pendingInputs = (await this.rebuildProjection()).pendingSteerInputs;
          if (pendingInputs.length > 0) {
            this.queueAutoDrain = false;
            this.queueExternalDrainActive = false;
          }
        } else if (
          activeTurn &&
          coreError.type === CoreErrorType.TurnCancelled &&
          !preserveQueueAutoDrainOnCancel &&
          activeTurn.pendingInputs.length > 0
        ) {
          // The runtime authorization bit is synchronized with the projection: the projection changes when TurnComplete(cancelled)+queue>0
          // queue.autoDrain is set to false (held), and the drain gate of the runtime must also be flipped synchronously.
          // Otherwise, a new turn during the held period will drain the subsequent queued items, diverging from the projection semantics.
          this.queueAutoDrain = false;
          this.queueExternalDrainActive = false;
        }

        // The background wake may be canceled before loopState is initialized; at this time, the fact that the result has been dequeueed must still be retained.
        const backgroundSubagentResultConsumed =
          options?.backgroundSubagentResultConsumed === true ||
          loopState?.backgroundSubagentResultConsumed === true;
        const workflowResultConsumed =
          options?.workflowResultConsumed === true || loopState?.workflowResultConsumed === true;
        await appendTurnOutcomeEvent(this, {
          coreError,
          events,
          durationMs: Date.now() - turnMachine.state.startedAt.getTime(),
          turnPhase: reportedCreationFailure ? MODEL_CREATION_TURN_PHASE : turnMachine.state.phase,
          inputId: options?.inputId,
          highspeedCardId: options?.intent?.highspeed?.cardId,
          highspeedFallbackUnavailable:
            creationFallbackUnavailable || loopState?.highspeedFallbackUnavailable === true,
          traceContext: turnTraceContext,
          fallbackMessage,
          logEvent: "turn.failed",
          logLabel: "Turn",
          preserveQueueAutoDrainOnCancel,
          backgroundSubagentResultConsumed,
          workflowResultConsumed,
          historyRoundCount: loopState?.historyRoundCount,
        });
        await recordTurnUsageFact(this, {
          completedAt: Date.now(),
          error: coreError,
          events,
          startedAt: turnStartedAtMs,
          status: coreError.type === CoreErrorType.TurnCancelled ? "cancelled" : "error",
          traceContext: turnTraceContext,
          turnId,
          userMessageId,
        });
        throw coreError;
      }
    }).then(
      (result) => {
        turnTelemetry.finishCompleted("assistant_message");
        return result;
      },
      (error: unknown) => {
        if (!turnFailureHandled) {
          this.logger?.warn("Turn execution escaped lifecycle handler", {
            ...traceContextToLogContext(turnTraceContext),
            durationMs: Date.now() - turnStartedAtMs,
            errorMessage: error instanceof Error ? error.message : String(error),
            event: "turn.lifecycle.unhandled_rejection",
            module: "core.runtime",
            phase: turnPhase,
            status: "failed",
          });
        }
        if (isTurnCancellationError(error, turnAbortSignal)) {
          turnTelemetry.finishCancelled("abort_signal");
        } else {
          turnTelemetry.finishFailed("unhandled", "unknown", error);
        }
        throw error;
      },
    );

  return turnTelemetry.run(execute).finally(async () => {
    disposeProjectMemoryRecallPrefetch(this);
    if (targetRunHeartbeat) {
      clearInterval(targetRunHeartbeat);
    }
    this.releaseTurnStart(turnId);
    clearBrowserTurnState(this.sessionId, turnId);
    this.finishActiveTurn(activeTurn);
    offPeakTurn.release(
      turnAbortSignal.aborted
        ? "stopped"
        : events.some((event) => event.type === SessionEventType.TurnError)
          ? "failed"
          : "succeeded",
    );
    turnAbortScope.dispose();
    try {
      await this.browserControlPort?.turnEnded?.({
        sessionId: this.sessionId,
        turnId: String(turnId),
        traceContext: turnTraceContext,
      });
    } catch (error) {
      // Life cycle cleanup failure cannot overwrite the completed/failed main turn; the backend will be released completely after session close.
      this.logger?.warn("Browser turn cleanup failed", {
        error: error instanceof Error ? error.message : String(error),
        event: "browser.turn_cleanup.failed",
        turnId: String(turnId),
      });
    }
  });
}

function injectReferencedSessionContextReminderIntoMessageHistory(
  this: AgentRuntimeInternal,
  input: string,
  options?: ExecuteTurnOptions,
): void {
  if (options?.inputVisibility === "model-only") return;
  // ReadSession is only registered in the root session of a trusted bound session tool; subagents, etc. run without it and do not prompt for non-existent tools.
  if (!this.sessionControlKind) return;
  const reminderBody = buildReferencedSessionContextReminderBody(input);
  if (!reminderBody) return;
  this.messageHistory.addAttachment("referenced_session_context", reminderBody);
}
