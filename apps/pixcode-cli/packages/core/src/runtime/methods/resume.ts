import { restorePermissionGrantMarker } from "../helpers/permission-grant-resume.js";
import { executionStateSchema, resolveExecutionState } from "@pixcode/shared";
import { SESSION_ENTRY_EXECUTION_STATE } from "@pixcode/contracts";
import {
  CoreErrorType,
  SessionEventType,
  createCoreError,
  traceContextToLogContext,
  formatGoalStateForModel,
  activeSessionMessages,
  hydrateReadFileStateFromSession,
  hydrateMessageHistoryFromSession,
  MessageHistoryImpl,
} from "../deps.js";
import type {
  EnvInfo,
  MessageWithParts,
  SessionEvent,
  SessionGoal,
  SessionInfo,
  SessionTitleSource,
  TodoItem,
  TraceContext,
  TurnId,
  TurnState,
  ToolSchedule,
} from "../deps.js";
import { getLatestActiveSessionMessageId, isHiddenReminderMessage } from "../helpers/index.js";
import type { ResumeSessionOptions, ResumeSessionResult } from "../types.js";
import type { AgentRuntimeInternal } from "../internal.js";
import { resetProjectMemoryRecall } from "../helpers/project-memory-recall.js";
import { restoreDynamicWorkflowActivationOnResume } from "./dynamic-workflow-activation.js";
import { restoreSessionFeaturesOnResume } from "../session-features/contract.js";
import { repairPersistedRemoteSessionPaths } from "../helpers/persisted-remote-session-path-repair.js";
import {
  restoreWorkspaceCheckpointEntries,
  restoreWorkspaceFileRewindEntries,
} from "./workspace-checkpoint-persistence.js";
import { mainTurnCacheHitAggregateFromMessages } from "./turn-model-step-usage.js";
import { loadPromptSnapshot } from "../helpers/prompt-snapshot.js";
import { stageSessionStartContext } from "./hooks.js";
import { collectPreviousRuntimeAgentInterruptions } from "./background-notifications.js";
import { isSubagentDispatchToolName } from "../../tool/compat.js";
import { createTotalTokensBudgetState } from "../helpers/total-tokens-budget.js";

/**
 * When the fork subsession has no input after the fork prompt, SessionStart uses fork, and then resume.
 * Launched from history without saving state.
 */
function sessionStartSourceForResume(
  activeMessages: readonly MessageWithParts[],
): "resume" | "fork" {
  const forkNoticeIndex = activeMessages.findLastIndex(
    (message) => message.info.role === "user" && message.info.source === "fork",
  );
  if (forkNoticeIndex < 0) return "resume";
  const hasInputAfterFork = activeMessages
    .slice(forkNoticeIndex + 1)
    .some(
      (message) =>
        message.info.role === "user" && !message.info.summary && !isHiddenReminderMessage(message),
    );
  return hasInputAfterFork ? "resume" : "fork";
}

export function toScheduleState(
  this: AgentRuntimeInternal,
  schedule: ToolSchedule,
): TurnState["scheduledTools"] {
  return {
    items: schedule.items.map((item) => ({
      toolCallId: item.toolCallId,
      dependencies: item.dependencies,
      canRunParallel: item.canRunParallel,
    })),
    parallelGroups: schedule.parallelGroups,
    executionOrder: schedule.executionOrder,
  };
}

export async function resumeFromStore(
  this: AgentRuntimeInternal,
  options?: ResumeSessionOptions,
): Promise<ResumeSessionResult> {
  if (!this.sessionStore) {
    throw createCoreError(
      CoreErrorType.ConfigurationError,
      "Cannot resume session without a session store",
      { recoverable: false },
    );
  }

  const traceContext = options?.traceContext ?? this.rootTraceContext;
  const persistedSession = await this.sessionStore.getSession(this.sessionId);
  // deleted = CLI soft deleted (time_deleted). The archive has been archived in the Host organization state, and the CLI no longer has an archive column;
  // The old time.archived judgment is always false, here it is changed to refuse to restore soft-deleted sessions.
  if (!persistedSession || persistedSession.time.deleted !== undefined) {
    throw createCoreError(CoreErrorType.SessionNotFound, `Session not found: ${this.sessionId}`, {
      context: { sessionId: this.sessionId },
      recoverable: true,
    });
  }
  const session = await repairPersistedRemoteSessionPaths(this.sessionStore, persistedSession, {
    onPersistenceFailure: (error) => {
      this.logger?.warn("Session path repair persistence failed; using in-memory repair", {
        ...traceContextToLogContext(traceContext),
        errorMessage: error instanceof Error ? error.message : String(error),
        event: "session.path_repair.persist_failed",
        module: "core.runtime",
        sessionId: this.sessionId,
      });
    },
  });

  const messages =
    options?.persistedMessages ??
    (await this.sessionStore.messages({
      sessionID: this.sessionId,
    }));
  this.transcriptAgentOutputFiles = transcriptAgentOutputFiles(messages);
  const rewindTargetMessageId = session.revert?.targetMessageID;
  const rewindCreatedMessageId = session.revert?.createdMessageID;
  const rewindKeptMessageIds = session.revert?.keptMessageIDs;
  const branchCutAfterMessageId = session.revert?.branchCutAfterMessageID;
  this.branchGeneration = session.revert?.branchGeneration ?? 0;
  this.runtimeTaskRegistry.setActiveBranchGeneration?.(this.branchGeneration);
  if (messages.length === 0) {
    this.logger?.warn("Session resume loaded zero persisted messages", {
      ...traceContextToLogContext(traceContext),
      directory: session.directory,
      event: "session.resume.persisted_messages_zero",
      module: "core.runtime",
      rewindCreatedMessageId,
      rewindKeptMessageCount: rewindKeptMessageIds?.length ?? 0,
      rewindTargetMessageId,
      sessionId: this.sessionId,
    });
  }
  const persistedEnvInfo = extractPersistedEnvInfo(messages);
  if (persistedEnvInfo) {
    this.config.envInfo = persistedEnvInfo;
  }
  // The shell does not resume from the session: the resume entry has initialized the selection with the current settings, and changes are informed to the model by environment announcements.

  this.workingDirectory = session.directory;
  this.config.taskType = session.taskType;
  if (this.config.memory) {
    // The memory root must use the workspace identity when the session is dropped, and cannot use the process to start the workspace.
    this.config.memory.workspaceIdentity = session.workspaceID
      ? String(session.workspaceID)
      : undefined;
  }
  resetProjectMemoryRecall(this);
  this.messageHistory = new MessageHistoryImpl(() => this.now().getTime());
  this.contextBuilder = null;
  this.contextInitialized = false;
  // Reason for repair: When bootstrap reuses the same runtime and is restored again, the reason still stops at the last compaction;
  // File changes that are reread on startup after recovery are written as "reread after compaction". Recovery is equivalent to starting a new session, returning to session_start.
  this.instructionRefreshReason = undefined;
  // The token budget counter is in memory only: recovery is equivalent to starting a new session, starting from zero, and restarting with the next real user message.
  this.totalTokensBudget = createTotalTokensBudgetState();
  // The historical hydration of cold resume will first clear the runtime-local read-state; it must be
  // Completed before Context initialization, ensuring that the state of MEMORY.md subsequently loaded in a single time is consistent with what the provider sees.
  const readFileStateHydration = await hydrateReadFileStateFromSession({
    branchCutAfterMessageId,
    markRestoredFromSession: true,
    messages,
    readFileState: this.readFileState,
    rewindCreatedMessageId,
    rewindKeptMessageIds,
    rewindTargetMessageId,
    workingDirectory: this.workingDirectory,
    workspaceRoot: this.workspaceRoot,
  });
  await this.ensureContextInitialized(traceContext);
  // In the first round, the prompt snapshot is installed before rebuilding the prefix, and the restored request sends the session record to the system.
  await loadPromptSnapshot(this, traceContext);
  // The restored envInfo comes from storage, not the Git that was just read, and cannot be used as a prefetch; the restored window has not yet been determined and will be read again at the next request.
  this.sessionStartGitPrefetch = false;
  // "Whether it is a warehouse" in the storage is not read by this runtime; the first environment announcement is read again and announced when it changes.
  this.repositoryRecheckPending = true;
  const recoveredCompactTimelineCount = await this.recoverInterruptedCompactTimelines(
    messages,
    traceContext,
  );
  const hydration = await hydrateMessageHistoryFromSession({
    logger: this.logger,
    artifactStore: this.artifactStore,
    branchCutAfterMessageId,
    history: this.messageHistory,
    messages,
    rewindCreatedMessageId,
    rewindKeptMessageIds,
    rewindTargetMessageId,
  });
  const activeMessages = activeSessionMessages(messages, {
    branchCutAfterMessageId,
    rewindCreatedMessageId,
    rewindKeptMessageIds,
    rewindTargetMessageId,
  });
  // The compact preserved segment will insert the pre-compact message back into the provider context.
  // But it is not the latest anchor of the timeline after compaction and cannot be used for subsequent compaction parentID.
  const timelineActiveMessages = activeSessionMessages(messages, {
    branchCutAfterMessageId,
    includeCompactPreservedSegment: false,
    rewindCreatedMessageId,
    rewindKeptMessageIds,
    rewindTargetMessageId,
  });
  const latestAssistant = [...timelineActiveMessages]
    .reverse()
    .find((message) => message.info.role === "assistant");
  this.latestConversationMessageId = getLatestActiveSessionMessageId(timelineActiveMessages);
  this.latestAssistantMessageId = latestAssistant?.info.id;
  this.latestAssistantTurnId = latestAssistant?.info.anchor?.turnId as TurnId | undefined;
  this.lastAssistantCompletedAtMs =
    latestAssistant && "completed" in latestAssistant.info.time
      ? latestAssistant.info.time.completed
      : undefined;

  await restoreWorkspaceCheckpointEntries(this, traceContext);
  await restoreWorkspaceFileRewindEntries(this, traceContext);
  const restoredEvents = await this.eventStore.getEvents(this.sessionId);
  const restoredModeEvents = restoredEvents.filter(
    (event) =>
      event.type === SessionEventType.SessionCreated ||
      event.type === SessionEventType.SessionModeChanged,
  );
  const restoredMode =
    restoredModeEvents.length > 0 ? this.eventReducer.reduce(restoredModeEvents).mode : undefined;
  const resolvedMode = options?.modeOverride ?? restoredMode ?? session.permission?.mode;
  if (resolvedMode !== undefined) {
    // Cold resume will first restore local events such as checkpoint/rewind to the new memory eventStore.
    // These events do not carry mode. If you just press "any event exists" reduce, the default build will overwrite headless yolo.
    // Only authoritative mode events can restore historical values; the explicit/default mode of this invocation still maintains the highest priority.
    Object.assign(this.config, resolveExecutionState({ mode: resolvedMode }));
  }
  // The session's own new records take precedence over project preferences; old records are only compatible with reading, not batch backfilling.
  const executionEntries = await this.sessionStore.sessionEntries?.({
    sessionID: this.sessionId,
    type: SESSION_ENTRY_EXECUTION_STATE,
  });
  const savedExecution = executionStateSchema.safeParse(executionEntries?.at(-1)?.data);
  if (savedExecution.success && options?.modeOverride === undefined) {
    Object.assign(this.config, savedExecution.data);
  }
  // Reason for repair: The sub-session was restored to the execution state that had been inherited from the disk. After the parent session was changed from yolo to build, the restored sub-session still executed commands without approval;
  // The complete execution status given by the caller takes effect last, covering the above historical mode and placement status.
  if (options?.executionStateOverride) Object.assign(this.config, options.executionStateOverride);
  // onDemand The tool surface of the session is restored with the record (launch.md "On demand: activation"): entry is present, or in the history
  // There have been calls to `/workflow`/ ten tools. It needs to be completed before the first turn, so put it in resume instead of waiting for the next turn.
  await restoreDynamicWorkflowActivationOnResume.call(this, messages);
  // The session capability tag is only increasing: entry ∪ persistence history, which must be completed before the first model request
  // (docs/design/v2/model/session-features-header.md "Inheritance and Restoration").
  await restoreSessionFeaturesOnResume.call(this, messages, traceContext);

  await restorePermissionGrantMarker(this, traceContext);

  this.mainTurnCacheHitAggregate = mainTurnCacheHitAggregateFromMessages({
    activeMessages,
    persistedMessages: messages,
  });
  // The hidden reminder is not a conversation message and does not count as a round (the same criterion as rewind-message.ts).
  this.turnNumber = activeMessages.filter(
    (message) =>
      message.info.role === "user" && !message.info.summary && !isHiddenReminderMessage(message),
  ).length;
  this.sessionPersisted = true;
  await syncPersistedSessionTitleForResume.call(this, {
    restoredEvents,
    session,
    traceContext,
  });
  await this.discardPersistedPendingSteerInputs(traceContext);
  this.pendingPreviousRuntimeAgentNotice = await collectPreviousRuntimeAgentInterruptions
    .call(this, activeMessages)
    .catch((error: unknown) => {
      // Only one reminder is added for reconciliation; failure to read the child cannot cause session recovery to fail.
      this.logger?.warn("Previous runtime agent reconciliation failed", {
        ...traceContextToLogContext(traceContext),
        errorMessage: error instanceof Error ? error.message : String(error),
        event: "session.resume.previous_runtime_agents_failed",
        module: "core.runtime",
      });
      return undefined;
    });
  const recoveredSteerInputCount = 0;
  const resumedTodos = await this.readSessionTodosForContext(traceContext);
  const resumedTarget = await this.readSessionTargetForContext(traceContext);
  this.injectTargetStateIntoMessageHistory(resumedTarget);

  const resumedEvent = this.createEvent(
    SessionEventType.SessionResumed,
    {
      directory: session.directory,
      interruptedToolCount: hydration.interruptedToolCount,
      messageCount: hydration.messageCount,
      partCount: hydration.partCount,
      recoveredCompactTimelineCount,
      recoveredSteerInputCount,
      resumedTodoCount: resumedTodos.length,
      resumedTarget: resumedTarget?.status,
    },
    traceContext,
  );
  await this.appendEvent(resumedEvent, traceContext);
  const sessionStartHookResult = await this.runSessionStartHooks(
    sessionStartSourceForResume(activeMessages),
    traceContext,
    options?.abortSignal,
  );
  // Only open the session without writing the library, otherwise there will be one more line each time it is opened; the result will be submitted after the next session writes the library.
  stageSessionStartContext(this, sessionStartHookResult.additionalContexts);

  if (messages.length > 0 && activeMessages.length === 0) {
    this.logger?.warn("Session resume produced zero active messages", {
      ...traceContextToLogContext(traceContext),
      activeMessageCount: activeMessages.length,
      appliedMessageCount: hydration.appliedMessageCount,
      directory: session.directory,
      event: "session.resume.active_messages_zero",
      hydrationMessageCount: hydration.messageCount,
      module: "core.runtime",
      persistedMessageCount: messages.length,
      recoveredCompactTimelineCount,
      rewindCreatedMessageId,
      rewindKeptMessageCount: rewindKeptMessageIds?.length ?? 0,
      sessionId: this.sessionId,
      rewindTargetMessageId,
    });
  }
  if (activeMessages.length > 0 && hydration.appliedMessageCount === 0) {
    this.logger?.warn("Session resume applied zero history messages", {
      ...traceContextToLogContext(traceContext),
      activeMessageCount: activeMessages.length,
      directory: session.directory,
      event: "session.resume.applied_messages_zero",
      hydrationMessageCount: hydration.messageCount,
      module: "core.runtime",
      persistedMessageCount: messages.length,
      recoveredCompactTimelineCount,
      rewindCreatedMessageId,
      rewindKeptMessageCount: rewindKeptMessageIds?.length ?? 0,
      rewindTargetMessageId,
      sessionId: this.sessionId,
    });
  }

  this.logger?.info("Session resumed", {
    ...traceContextToLogContext(traceContext),
    appliedMessageCount: hydration.appliedMessageCount,
    directory: session.directory,
    event: "session.resumed",
    interruptedToolCount: hydration.interruptedToolCount,
    messageCount: hydration.messageCount,
    module: "core.runtime",
    partCount: hydration.partCount,
    readFileStateRestoredCount: readFileStateHydration.restoredCount,
    readFileStateSkippedUnreadableEditCount: readFileStateHydration.skippedUnreadableEditCount,
    recoveredCompactTimelineCount,
    resumedTodoCount: resumedTodos.length,
    resumedTargetStatus: resumedTarget?.status,
    sessionId: this.sessionId,
    status: "completed",
  });

  return {
    ...hydration,
    directory: session.directory,
    // Interrupting the compact recovery will write back the timeline part; bootstrap cannot continue to restore the previous
    // messages to V4, otherwise the first frame will briefly revive the started/retrying state.
    persistedMessagesReloadRequired: recoveredCompactTimelineCount > 0,
    readFileStateRestoredCount: readFileStateHydration.restoredCount,
    readFileStateSkippedUnreadableEditCount: readFileStateHydration.skippedUnreadableEditCount,
    traceId: traceContext.traceId,
  };
}

async function syncPersistedSessionTitleForResume(
  this: AgentRuntimeInternal,
  input: {
    restoredEvents: SessionEvent[];
    session: SessionInfo;
    traceContext: TraceContext;
  },
): Promise<void> {
  const title = input.session.title.trim();
  if (!title) return;
  const source = input.session.titleSource ?? "generated";
  if (hasRestoredTitleEvent(input.restoredEvents, title, source)) return;

  // When the fork child is created, the title has been written into the sessionStore, but the copy history will not copy the parent session's
  // SessionTitleUpdated event. The v4 live projection only consumes the event stream. If this event is missing, the list title will be downgraded to "New Task".
  await this.appendEvent(
    this.createEvent(
      SessionEventType.SessionTitleUpdated,
      {
        previousTitle: "",
        source,
        title,
      },
      input.traceContext,
    ),
    input.traceContext,
  );
}

function hasRestoredTitleEvent(
  events: readonly SessionEvent[],
  title: string,
  source: SessionTitleSource,
): boolean {
  return events.some((event) => {
    if (event.type !== SessionEventType.SessionTitleUpdated) return false;
    const payload = event.payload as { source?: unknown; title?: unknown };
    return payload.title === title && payload.source === source;
  });
}

/**
 * The agentId recorded in the Agent part of the parent transcript → output file. After cold recovery, SendMessage clicks it to find the child agent (only in memory, no more than one IO).
 * Use all messages instead of the active branch: Agents that were rewinded before compacting are also included, which is consistent with the fact that the in-process registry does not filter by branch.
 */
function transcriptAgentOutputFiles(messages: readonly MessageWithParts[]): Map<string, string> {
  const outputFiles = new Map<string, string>();
  for (const message of messages) {
    for (const part of message.parts) {
      if (part.type !== "tool" || !isSubagentDispatchToolName(part.tool)) continue;
      const { agentId, outputFile } = (part.metadata ?? {}) as Record<string, unknown>;
      if (typeof agentId === "string" && typeof outputFile === "string") {
        outputFiles.set(agentId, outputFile);
      }
    }
  }
  return outputFiles;
}

function extractPersistedEnvInfo(messages: MessageWithParts[]): EnvInfo | undefined {
  for (const message of messages) {
    if (message.info.role !== "user") {
      continue;
    }

    const envInfo = message.info.contextSnapshot?.envInfo;
    if (envInfo) {
      return envInfo;
    }
  }

  return undefined;
}

export async function readSessionTodosForContext(
  this: AgentRuntimeInternal,
  traceContext: TraceContext,
): Promise<TodoItem[]> {
  if (!this.sessionStore) {
    return [];
  }

  try {
    return await this.sessionStore.readTodos({ sessionID: this.sessionId });
  } catch (error) {
    // Todo state is continuity context. If the store cannot read it, resume/compact can still
    // proceed from transcript history while surfacing the degradation in structured logs.
    this.logger?.warn("Failed to read session todos for context", {
      ...traceContextToLogContext(traceContext),
      errorMessage: error instanceof Error ? error.message : String(error),
      event: "todo.context.read.failed",
      module: "core.runtime",
      status: "failed",
    });
    return [];
  }
}

export async function readSessionTargetForContext(
  this: AgentRuntimeInternal,
  traceContext: TraceContext,
): Promise<SessionGoal | null> {
  if (!this.sessionStore) {
    return null;
  }

  try {
    return await this.sessionStore.readTarget({ sessionID: this.sessionId });
  } catch (error) {
    // Goal state is continuity context. Resume should still work from transcript history
    // if goal storage is temporarily unavailable.
    this.logger?.warn("Failed to read session goal for context", {
      ...traceContextToLogContext(traceContext),
      errorMessage: error instanceof Error ? error.message : String(error),
      event: "target.context.read.failed",
      module: "core.runtime",
      status: "failed",
    });
    return null;
  }
}

export function injectTargetStateIntoMessageHistory(
  this: AgentRuntimeInternal,
  target: SessionGoal | null,
): void {
  const targetState = formatGoalStateForModel(target);
  if (!targetState) {
    return;
  }

  this.messageHistory.addAttachment(
    "resume_goal_state",
    [
      "The current session goal state was restored from session storage.",
      targetState,
      "Use it as the authoritative long-running objective unless a later GoalRead result or runtime goal event updates it.",
      "Do not mark the goal complete unless real evidence shows the objective has been achieved.",
      "A completed plan, todo list, checklist, or planning phase is not completion evidence unless the objective was only to produce that artifact.",
    ].join("\n"),
  );
}
