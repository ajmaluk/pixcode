import {
  appendRequestAnnouncements,
  appendRuntimeContextAnnouncements,
  appendRuntimeSkillsAnnouncement,
  persistAnnouncements,
} from "./context-refresh.js";
import { getTurnTools } from "./turn-tool-visibility.js";
import { refreshOffPeakTurnAfterTakeover } from "../off-peak/turn.js";
import { appendRuntimeAgentListing } from "../helpers/agent-listing.js";
import { beginLocalTurnPreparation } from "@pixcode/contracts";
import { createLiveToolSearchContext, latchMcpServerWait } from "./mcp.js";
import { buildToolSearchAnnouncement } from "../../tool/search/exposure.js";
import {
  CompactPhase,
  CompactReason,
  createMessageId,
  traceContextToLogContext,
  TurnMachineImpl,
} from "../deps.js";
import {
  buildRuntimeModeReminderBodyForTask,
  buildPlanModeExitReminderBody,
  buildRuntimeOutputStyleReminderBody,
  buildTodoReminderBody,
  buildSilentTurnReminderBody,
  prepareRuntimeProviderRequest,
  createCompactRapidRefillError,
  throwIfTurnAborted,
  shouldBuildTodoReminder,
} from "../helpers/index.js";
import {
  isRuntimeAttachmentEntry,
  systemReminderAttachmentEntry,
  todoReminderRuntimeMetadata,
  type RuntimeMessageEntry,
} from "../../agent/message-history.js";
import type { AgentRuntimeInternal } from "../internal.js";
import { runModelBackedTurnStep } from "./turn-model-step.js";
import { latestContextTokens, querySourceForTask } from "./turn-model-step-usage.js";
import { inputRoleOf, isRealUserPrompt } from "../helpers/provider-entry-origins.js";
import {
  consumeTotalTokensBudget,
  decideTotalTokensReminder,
  reanchorTotalTokensBudget,
  type InputAttachmentCollectionReason,
} from "../helpers/total-tokens-budget.js";
import { formatTotalTokensReminder } from "../../context/total-tokens.js";
import {
  evaluateRapidRefill,
  isAutomationMutationRestrictedTurn,
  isOffPeakCreateRestrictedTurn,
  MAX_CONSECUTIVE_RAPID_REFILLS,
  RAPID_REFILL_TOOL_TURN_THRESHOLD,
  recordCompactHistoryRound,
  recordCompactSuccess,
} from "./turn-loop-state.js";
import type { RegularTurnLoopState } from "./turn-loop-state.js";
import { consumeSettledProjectMemoryRecall } from "../helpers/project-memory-recall.js";
import { consumePendingProjectMemoryUpdate } from "../helpers/project-memory-dream.js";
import { ACTIVE_PROJECT_MEMORY_RETRIEVAL_BRANCH } from "../../memory/project-memory-retrieval-branch.js";
import {
  appendTurnRequestEntries,
  commitTurnRequestEntries,
} from "./turn-output-token-continuation.js";
import { recordSessionFeatureFromToolSearchExposure } from "../session-features/contract.js";
import { recordPromptSnapshot } from "../helpers/prompt-snapshot.js";

export async function runRegularTurnLoop(
  this: AgentRuntimeInternal,
  state: RegularTurnLoopState,
): Promise<void> {
  while (true) {
    throwIfTurnAborted(state.turnAbortSignal);
    refreshOffPeakTurnAfterTakeover(this, state);
    const outputTokenRecoveryActive = state.turnRequestState.outputTokenContinuationCount > 0;
    // The guide only allows this one-time diagnostic to be set by a complete tool result batch; not by a normal queue
    // The model roundtrips the starting point of consumption to avoid erroneously merging future turns into the current product turn.
    const drainedSteerForNextRequest = state.drainedSteerForNextRequest;
    state.drainedSteerForNextRequest = undefined;

    // The notification is only taken out before the request with new input: after the complete tool batch, the text reply is followed by the guide, and at the same time as the input attachment.
    // Reason for repair: When fetching each iteration, notifications for Stop hook continuation, stream retry, downgrade and other requests to resend the same input are also inserted;
    // So the rest of the time, the notification stays in the queue, and a new round starts after the current round ends.
    if (
      state.normalInputPreparationPending &&
      state.modelStepCount > 0 &&
      !outputTokenRecoveryActive
    ) {
      const drainedRuntimeCommands = await this.drainPendingRuntimeCommandsForActiveLoop();
      state.backgroundSubagentResultConsumed ||=
        drainedRuntimeCommands.backgroundSubagentResultConsumed;
      state.workflowResultConsumed ||= drainedRuntimeCommands.workflowResultConsumed;
      appendTurnRequestEntries(state.turnRequestState, drainedRuntimeCommands.runtimeEntries);
      if (drainedRuntimeCommands.drained > 0) {
        state.repeatedToolCallSignature = undefined;
        state.repeatedToolCallStreakCount = 0;
      }
    }

    const finishMcp = beginLocalTurnPreparation(state.turnTraceContext, "mcp");
    // Only normal new requests will apply the latest MCP list; recovery requests such as disconnection retry, admission retry, write renewal, etc. will use the tool list of the original request.
    const mcpToolListRefreshed = state.normalInputPreparationPending;
    // Automatic tasks (automation/idle time) require no interaction, even if the session policy is background, they will wait until the startup is completed.
    const mcpBackground =
      this.mcpStartupPolicy === "background" &&
      !isAutomationMutationRestrictedTurn(state) &&
      !isOffPeakCreateRestrictedTurn(state);
    if (mcpToolListRefreshed) {
      const view = await this.initializeMcp(state.turnTraceContext, { background: mcpBackground });
      if (state.pluginReferenceInput !== undefined) {
        const input = state.pluginReferenceInput;
        state.pluginReferenceInput = undefined;
        await this.injectPluginReferenceReminderFromTurn(
          input,
          state.turnTraceContext,
          state.turnRequestState,
          view,
          state.toolDisallowlist,
        );
      }
    }
    finishMcp();
    throwIfTurnAborted(state.turnAbortSignal);
    const finishTools = beginLocalTurnPreparation(state.turnTraceContext, "tools");
    const tools = getTurnTools(this, state);
    finishTools();

    // Input attachments are run before compaction: items generated by this round of input or the results of the previous batch of tools belong to compaction
    // Preserved or digested history. Only collected when there is new input (at the beginning of the round, after the complete tool batch, and after the text reply is on the guide);
    // The first request for a new round of notifications is skipped.
    // Stop hook continuation, model downgrade, flow recovery, Start Plan queuing retry, context overrun recovery, idle time ticket exchange
    // The same input is resent without collection: each collection will produce an additional attachment such as output_style without deduplication.
    const collectionReason = state.normalInputPreparationPending;
    if (collectionReason) {
      state.normalInputPreparationPending = false;
      // Only attachments are appended to the collection, and the latest non-attachment entry remains unchanged during the collection period; it is only checked once and shared with rules and budget reminders.
      const latestMessage = state.turnRequestState.entries.findLast(
        (entry) => !isRuntimeAttachmentEntry(entry),
      );
      if (!isNewTurnInput(latestMessage)) {
        // Whether the input that triggered the collection came from the user himself: After replying with plain text, look at the guide taken out this time (historical metadata is unreliable.
        // See isUserSteer), and the rest see the latest input.
        const fromUser =
          collectionReason === "text_guide"
            ? drainedSteerForNextRequest?.userSteered === true
            : latestMessage !== undefined && isRealUserPrompt(latestMessage);
        await collectInputAttachments(this, state, tools, collectionReason, fromUser);
      }
    }

    if (state.completedRealToolResultBatch && !outputTokenRecoveryActive) {
      state.completedRealToolResultBatch = false;
      // memory prefetch comes after input attachments.
      const recallEntry = consumeSettledProjectMemoryRecall(
        this,
        ACTIVE_PROJECT_MEMORY_RETRIEVAL_BRANCH,
      );
      appendTurnRequestEntries(state.turnRequestState, recallEntry ? [recallEntry] : []);
    }

    const compactPhase =
      state.modelStepCount === 0 ? CompactPhase.PreRequest : CompactPhase.MidTurn;
    await this.microcompactIfNeeded(state.turnTraceContext, state.events, state.turnAbortSignal, {
      model: state.model,
      modelStepIndex: state.modelStepCount,
      phase: compactPhase,
      turnRequestState: state.turnRequestState,
    });
    throwIfTurnAborted(state.turnAbortSignal);

    const rapidRefill = evaluateRapidRefill(state.compactTracking);
    const autoCompactOutcome = await this.autoCompactIfNeeded(
      state.turnTraceContext,
      state.events,
      state.turnAbortSignal,
      {
        getAgentListingTools: () => tools,
        compactReason: CompactReason.ContextLimit,
        modelStepIndex: state.modelStepCount,
        phase: compactPhase,
        rapidRefill,
        model: state.model,
        turnRequestState: state.turnRequestState,
        getContinuationTools: () => getTurnTools(this, state),
      },
    );
    if (autoCompactOutcome === "rapid_refill_blocked") {
      throw createCompactRapidRefillError({
        consecutiveRapidRefills: rapidRefill.consecutiveRapidRefills,
        maxConsecutiveRapidRefills: MAX_CONSECUTIVE_RAPID_REFILLS,
        toolTurnThreshold: RAPID_REFILL_TOOL_TURN_THRESHOLD,
        toolTurnsSinceCompact: rapidRefill.toolTurnsSinceCompact,
      });
    }
    if (autoCompactOutcome === "compacted") {
      recordCompactSuccess(state, rapidRefill);
      recordCompactHistoryRound(state);
    }
    throwIfTurnAborted(state.turnAbortSignal);

    // Pre-request announcements run after compaction,
    // Not affected by input attachment skipping rules; history deduplication by type, usually empty.
    await appendRequestAnnouncements(
      this,
      state.turnRequestState,
      state.turnTraceContext,
      state.turnAbortSignal,
    );
    const requestEntries = [...state.turnRequestState.entries];
    const prepared = prepareRuntimeProviderRequest(this, {
      model: state.model,
      tools,
      registry: this.getToolRegistry(),
      entries: requestEntries,
      applyCacheControl: true,
    });
    // When there is no prompt snapshot available for the main session, system is recorded according to the prefix of this request.
    await recordPromptSnapshot(this, {
      model: state.model,
      modelSelectionScope: state.modelSelectionScope,
      entries: requestEntries,
      traceContext: state.turnTraceContext,
    });
    Object.assign(
      prepared.toolSearch,
      createLiveToolSearchContext(this, state, prepared.toolSearch),
    );
    latchMcpServerWait(this, prepared.request.tools);
    this.logger?.debug("ToolSearch request exposure", {
      event: "tool.search.exposure",
      enabled: prepared.toolSearch.enabled,
      mode: prepared.toolSearch.mode,
      reason: prepared.reason,
      catalogSize: prepared.toolSearch.catalog.length,
      schemaCount: prepared.request.tools.length,
    });
    // The capability tag takes the effective mode of this main loop request, and it is set before the model is called, and it will be included in this request. The request preparation process itself does not write status.
    // Therefore, on the caller side, requests for compact, target verification, and memory are not prepared to pass through here.
    recordSessionFeatureFromToolSearchExposure.call(
      this,
      prepared.toolSearch,
      state.turnTraceContext,
    );
    // Reason for repair: provider-visible user ordering projection will change the final latest user placement point.
    // cache-control must be set uniformly after projection to prevent raw entries from seizing cache anchor points.
    const providerProjection = prepared.projection;
    const { messages } = prepared.request;
    state.turnMachine = new TurnMachineImpl(
      state.turnMachine.startModelRequest(
        `${state.model.providerId}/${state.model.modelId}`,
        messages,
      ),
    );

    // The production package needs to know whether Turn has crossed the provider boundary; only request metadata is recorded here,
    // Do not log prompts, message content or streaming chunks to avoid leaking content and control the amount of logs.
    this.logger?.info("Model request started", {
      ...traceContextToLogContext(state.turnTraceContext),
      event: "model.request.started",
      module: "core.runtime",
      status: "started",
      messageCount: messages.length,
      iteration: state.toolCallCount === 0 ? 0 : Math.ceil(state.toolCallCount / 10),
    });

    state.turnRequestState.toolSearchDelivery = prepared.delivery;
    const result = await runModelBackedTurnStep.call(this, state, {
      drainedSteerForNextRequest,
      latestRealUserMessageIndex: providerProjection.diagnostics.latestRealUserMessageIndex,
      messages,
      sourceEntries: providerProjection.sourceEntries,
      originEntries: providerProjection.originEntries,
      requestEntries,
      tools: prepared.request.tools,
      toolSearch: prepared.toolSearch,
    });

    if (result === "break") {
      break;
    }
  }
}

/**
 * When a new round of notifications and peer messages is started, the first request does not collect input attachments.
 * Pre-request announcements are unaffected and run as normal and bubble up before notifications when projected. Only look at historical judgment, after resume/fork/rewind
 * Naturally consistent; after calling the tool, the last one becomes tool result, and subsequent requests are collected as usual.
 */
function isNewTurnInput(latestMessage: RuntimeMessageEntry | undefined): boolean {
  return latestMessage !== undefined && inputRoleOf(latestMessage) === "new_turn";
}

/**
 * Input attachments are collected and executed in a fixed order; each item retains its own trigger condition.
 * All are written to history, and the prefix remains unchanged after resume. Todo reminds you to submit first and then place the order, and the rest must be persisted successfully before submitting.
 */
async function collectInputAttachments(
  runtime: AgentRuntimeInternal,
  state: RegularTurnLoopState,
  tools: ReturnType<typeof getTurnTools>,
  reason: InputAttachmentCollectionReason,
  fromUser: boolean,
): Promise<void> {
  await appendRuntimeContextAnnouncements(
    runtime,
    state.turnRequestState,
    state.model,
    state.turnOutputStyle,
    state.turnTraceContext,
    state.turnAbortSignal,
  );
  // ToolSearch announcement (deferred tools delta) comes after the model and before agent listing.
  await appendToolSearchAnnouncement(runtime, state, tools);
  await appendRuntimeAgentListing(runtime, state.turnRequestState, tools, state.turnTraceContext);
  await appendRuntimeSkillsAnnouncement(
    runtime,
    state.turnRequestState,
    tools,
    state.turnTraceContext,
  );
  // The background Agent that was interrupted when the previous generation runtime exited: only recorded during recovery and delivered with the next round of order placement (no separate round is opened for it).
  const previousRuntimeAgentNotice = runtime.pendingPreviousRuntimeAgentNotice;
  if (previousRuntimeAgentNotice) {
    await persistAnnouncements(
      runtime,
      state.turnRequestState,
      [systemReminderAttachmentEntry("task_status", previousRuntimeAgentNotice)],
      state.turnTraceContext,
    );
    runtime.pendingPreviousRuntimeAgentNotice = undefined;
  }
  // Exit reminders are derived from history (there are no exit reminders after the most recent plan reminder), and memory tags are just additional triggers.
  // Reason for repair: When only looking at memory marks, the marks are lost after cold recovery, and the exit reminder from plan mode will not be issued.
  if (
    !runtime.getPlanEnabled() &&
    (runtime.needsPlanModeExitReminder || isPlanModeExitPending(state.turnRequestState.entries))
  ) {
    await persistAnnouncements(
      runtime,
      state.turnRequestState,
      [systemReminderAttachmentEntry("plan_mode_exit", buildPlanModeExitReminderBody())],
      state.turnTraceContext,
    );
    runtime.needsPlanModeExitReminder = false;
  }
  const runtimeModeReminderBody = buildRuntimeModeReminderBodyForTask(
    state.turnRequestState.entries,
    {
      mode: runtime.getMode(),
      planEnabled: runtime.getPlanEnabled(),
      taskType: runtime.config.taskType,
      tools,
    },
  );
  if (runtimeModeReminderBody) {
    // Write-only memory will lose reminder and count boundaries during cold recovery; reuse dynamic announcement persistence and hydration.
    await persistAnnouncements(
      runtime,
      state.turnRequestState,
      [systemReminderAttachmentEntry("runtime_mode", runtimeModeReminderBody)],
      state.turnTraceContext,
    );
  }
  if (
    tools.some((tool) => tool.name === "TodoWrite") &&
    shouldBuildTodoReminder(state.turnRequestState.entries)
  ) {
    const currentTodos = await runtime.readSessionTodosForContext(state.turnTraceContext);
    const reminderBody = buildTodoReminderBody(currentTodos);
    commitTurnRequestEntries(runtime, state.turnRequestState, [
      systemReminderAttachmentEntry("todo_reminder", reminderBody),
    ]);
    await runtime.persistSyntheticUserNoticeForSession({
      messageID: createMessageId(),
      metadata: { runtimeMessage: todoReminderRuntimeMetadata() },
      sessionId: runtime.sessionId,
      source: "todo_reminder",
      text: reminderBody,
      traceContext: state.turnTraceContext,
    });
  }
  const silentReminderBody =
    state.modelStepCount > 0 && querySourceForTask(runtime.config.taskType) === "main_turn"
      ? buildSilentTurnReminderBody(state.turnRequestState.entries, runtime.now().getTime())
      : null;
  if (silentReminderBody) {
    // History is the only source of judgment; persist it first and then submit it to avoid leaving false reminders after failure.
    // The entry and the persistent row are at the same time, and the next time after cold recovery starts from the same point.
    await persistAnnouncements(
      runtime,
      state.turnRequestState,
      [systemReminderAttachmentEntry("silent_turn_reminder", silentReminderBody)],
      state.turnTraceContext,
    );
  }
  await appendTotalTokensReminder(runtime, state, reason, fromUser);
  // (2026-09-12): The original "round start injection plugin_ui_state reminder" has been deleted, the information given by the plug-in to the model
  // Always use ui/update-model-context.
  // output_style is output every time it is collected, without deduplication. Reason for repair: Only when the first step is sent and does not fall into the session,
  // Requests after the tool batch are missing it, and the prefix after resume will also change.
  const outputStyleReminderBody = buildRuntimeOutputStyleReminderBody(state.turnOutputStyle);
  // Dream may complete during the first model request in the same turn; it is checked for each collection and puts one-time updates into the requests that follow.
  // Reason for fixing: When used as an entry that only belongs to a single request, subsequent requests lack it, and the request prefix within the same session changes accordingly.
  const pendingMemoryUpdate = runtime.pendingMemoryUpdate;
  const memoryUpdate = consumePendingProjectMemoryUpdate(runtime);
  try {
    await persistAnnouncements(
      runtime,
      state.turnRequestState,
      [
        ...(outputStyleReminderBody
          ? [systemReminderAttachmentEntry("output_style", outputStyleReminderBody)]
          : []),
        ...(memoryUpdate ? [memoryUpdate] : []),
      ],
      state.turnTraceContext,
    );
  } catch (error) {
    // Reason for repair: The update is taken out first and then written to the library. If the writing to the library fails, this one-time update will be permanently lost.
    // Put it back for reissue in the next collection; keep the new one if Dream produces an updated version in the meantime.
    runtime.pendingMemoryUpdate ??= pendingMemoryUpdate;
    throw error;
  }
  // The context of UserPromptSubmit is the last item in the batch of input attachments this round, before the pre-request announcement; only written on the first collection of this round.
  // New rounds of notifications skip the first collection, but such rounds do not run UserPromptSubmit, so they will not be postponed.
  if (state.userPromptHookContext) {
    await persistAnnouncements(
      runtime,
      state.turnRequestState,
      [state.userPromptHookContext],
      state.turnTraceContext,
    );
    state.userPromptHookContext = undefined;
  }
}

/**
 * Token budget countdown: The value comes from the runtime counter and the latest assistant with usage.
 * Write the library first and then submit and update the counter; when writing to the library fails, the counter retains its original value and errors bubble up. There is no output when the switch is closed.
 */
async function appendTotalTokensReminder(
  runtime: AgentRuntimeInternal,
  state: RegularTurnLoopState,
  reason: InputAttachmentCollectionReason,
  fromUser: boolean,
): Promise<void> {
  if (runtime.config.totalTokensReminder?.enabled !== true) return;
  const entries = state.turnRequestState.entries;
  const decision = decideTotalTokensReminder({
    reason,
    mainSession: querySourceForTask(runtime.config.taskType) === "main_turn",
    fromUser,
  });
  if (!decision.emit) return;
  const context = latestContextTokens(entries);
  const budget = decision.reanchor
    ? reanchorTotalTokensBudget(runtime.totalTokensBudget, context)
    : runtime.totalTokensBudget;
  const consumed = consumeTotalTokensBudget(budget, context);
  await persistAnnouncements(
    runtime,
    state.turnRequestState,
    [
      systemReminderAttachmentEntry(
        "total_tokens_reminder",
        formatTotalTokensReminder(consumed.remaining),
      ),
    ],
    state.turnTraceContext,
  );
  runtime.totalTokensBudget = consumed.state;
}

async function appendToolSearchAnnouncement(
  runtime: AgentRuntimeInternal,
  state: RegularTurnLoopState,
  tools: ReturnType<typeof getTurnTools>,
): Promise<void> {
  const announcement = buildToolSearchAnnouncement({
    model: state.model,
    mode: runtime.config.toolSearch?.mode,
    tools,
    registry: runtime.getToolRegistry(),
    entries: state.turnRequestState.entries,
    mcp: runtime.mcpServerStatusFacts,
  });
  // The announcement text and incremental facts must be placed together first; otherwise fork/resume will re-treat the announced tool as the first appearance.
  await persistAnnouncements(
    runtime,
    state.turnRequestState,
    announcement ? [announcement] : [],
    state.turnTraceContext,
    state.model,
  );
}

function isPlanModeExitPending(entries: readonly RuntimeMessageEntry[]): boolean {
  const latest = entries.findLast(
    (entry) =>
      isRuntimeAttachmentEntry(entry) &&
      (entry.metadata.source === "runtime_mode" || entry.metadata.source === "plan_mode_exit"),
  );
  return latest?.metadata?.source === "runtime_mode";
}
