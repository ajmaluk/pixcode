import { formatBotInputClientId, isAuxiliarySessionKind } from "@pixcode/shared";
import { createBotTopicAdmission } from "#src/pixcode-agent/botTopicAdmission.js";
import {
  readBotGroupRuntimeSnapshot,
  waitBotGroupExecutionEnd,
} from "#src/pixcode-agent/groupRuntimeSnapshot.js";
import { uploadBotGroupAttachments } from "./groupAttachmentUpload.js";
/* oxlint-disable eslint(max-lines) -- During the migration period, it is necessary to centrally maintain the protocol adaptation of the old task projection to the PixCode session in one facade. */
import { createHash, randomUUID } from "node:crypto";
import { createPixCodeAgentConnectionScope } from "#src/pixcode-agent/pixcodeAgentConnectionScope.js";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  Emitter,
  Event,
  emitNetworkTelemetryObservation,
  type NetworkObservation,
} from "@pixcode/rpc";
import {
  coalesceConsecutivePixCodeAssistants,
  createSessionTraceId,
  decodeCustomModelValue,
  derivePixCodeTaskStatusFromSessionSnapshot,
  extractPlanStepsFromToolInput,
  extractPlanStepsFromToolOutput,
  generateTraceId,
  getPixCodeGoalActiveIterationCount,
  getPixCodeGoalIterationByAssistantMessageId,
  getPixCodeUserVisibleMessages,
  isMainAgentToolProjectionSource,
  normalizePixCodeApiRetryStatus,
  attachPixCodeBackgroundTaskNotificationToRaw,
  collectPixCodeBackgroundTaskNotificationsByToolUseId,
  mergePixCodeBackgroundTaskControlItems,
  parsePixCodeBackgroundTaskControlItems,
  parsePixCodeBackgroundTaskNotifications,
  parseModelPickerValue as parseSharedModelSelection,
  resolveWorkspaceKey,
  resolvePixCodeVisibleSessionTitle,
  textFromPixCodeMessageParts,
  PIXCODE_AGENT_PROVIDER,
  pixcodeBackgroundTaskNotificationFailureText,
  pixcodeBackgroundTaskNotificationToolUpdateStatus,
  appendPixCodeStreamingToolInputDelta,
  buildPixCodeStreamingToolInputPreview,
  createPixCodeToolProjectionMemory,
  finalizePixCodeToolProjectionInput,
  forgetPixCodeToolProjectionMetadata,
  isPixCodeModelRetryRecoveryProgressPayload,
  markPixCodeStreamingToolInputPreviewMaterialized,
  resolvePixCodeToolProjectionMetadata,
  pixcodeApiRetryFromModelNetworkStatusPayload,
  pixcodeApiRetryFromStreamRecoveryPayload,
  pixcodeTaskNetworkDebugStatusFromPayload,
  shouldMaterializePixCodeStreamingToolInputPreview,
  type PixCodeApiRetryStatus,
  type PixCodeAssistantMessageFeedback,
  type PixCodeBackgroundTaskNotificationInfo,
  type PixCodeBackgroundTaskControlItem,
  type PixCodeBackgroundTurnAttribution,
  type PixCodeAutomationBotDeliveryTarget,
  type PixCodeCancelTaskCommandResult,
  type PixCodeCodexConnectivityCheckResult,
  type PixCodeConfigOption,
  type PixCodeEnqueueTaskCommandResult,
  type PixCodeError,
  type PixCodeGoalVerificationTimelineMeta,
  type PixCodeImportSessionsResult,
  type PixCodeImportableSessionCandidate,
  type PixCodeUsage,
  type PixCodePersistedMessage,
  type PixCodePersistedMessagePart,
  type PixCodePersistedToolCall,
  type PixCodePromptAttachment,
  type PixCodeProvider,
  type PixCodeSessionFile,
  type PixCodeTaskGoal,
  type PixCodeTaskGoalStats,
  type PixCodeTaskMode,
  type PixCodePlanStep,
  type PixCodeSlashCommand,
  type PixCodeStreamEvent,
  type PixCodeSwitchAgentResult,
  type PixCodeSyncTaskSessionBindingResult,
  type PixCodeTaskCreateResult,
  type PixCodeTaskMeta,
  type PixCodeTaskClientMode,
  type PixCodeTaskRuntimeCommand,
  type PixCodeTaskSnapshot,
  type PixCodeTaskSnapshotBody,
  type PixCodeTaskSnapshotRefContent,
  type PixCodeTaskSnapshotToolCallsSlice,
  type PixCodeTaskTokenUsageResult,
  type PixCodeTodoGroup,
  type PixCodeTurnSteerCommandKind,
  type PixCodeTurnSteerSource,
  type PixCodeWorkspaceEvent,
  type PixCodeWorkspaceTaskListChanged,
  type InputId,
  type TraceId,
  pixcodeContextUsageBreakdownSchema,
  pixcodeSessionSettingsStateSchema,
  type PixCodeDeliveryKind,
  type PixCodeMessagePart,
  type PixCodeMessageWithParts,
  type ModelSelection,
  type PixCodePermissionOption,
  type PixCodePermissionRequestParams,
  type PixCodePermissionRequest,
  type PixCodeSessionEvent,
  type PixCodeSessionMode,
  type PixCodeSessionSettingsState,
  type PixCodeSessionStateSnapshot,
  type PixCodeStateUpdatedNotification,
  type PixCodeContextCompactionTimelineMeta,
  type PixCodeTimelineMeta,
  type PixCodeTimelineStatus,
  type PixCodeTimelineTrigger,
  type PixCodeToolProjectionMemory,
  type PixCodeUserInputRequestParams,
  type PixCodeUserInputResponse,
  type PixCodeAgentMcpServer,
} from "@pixcode/shared";
import type {
  PixCodeTaskListQuery,
  PixCodeTaskListResult,
  PixCodeWorkspaceEventSubscriptionParams,
  IPixCodeTaskService,
  PixCodeArchivedTaskDeletionResult,
  PixCodeTaskReadyOutcome,
  PixCodeTaskTerminalOutcome,
} from "../session/pixcodeTaskService.js";
import { createServiceLogger } from "#src/logger/serviceLogger.js";
import {
  AUTOMATION_MUTATION_TOOL_NAMES,
  OFF_PEAK_MUTATION_TOOL_NAMES,
} from "#src/pixcode-agent/automationToolPolicy.js";
import type { ISettingService } from "#src/setting/setting.js";
import type {
  SessionMessageDeliveryResult,
  SessionMessageSendRequested,
} from "#src/session/sessionMailbox.js";
import { TaskIndexRepo } from "#src/session/taskIndexRepo.js";
import type {
  IPixCodeAgentService,
  PixCodeAgentServiceEvent,
  PixCodeAgentWorkspaceTarget,
} from "./pixcodeAgent.js";
import type {
  PixCodeTaskIndexReadyEvent,
  PixCodeTaskIndexSyncer,
  PixCodeTaskIndexTerminalEvent,
} from "./pixcodeTaskIndexSyncer.js";
import { readModelTrajectory } from "./modelTrajectory.js";
import {
  errorAttributionSchema,
  type CommandAck,
  type CommandPayloadMap,
} from "@pixcode/shared/pixcode-protocol-v4";
import {
  assertV4CommandAckOk,
  createHostCommandEnvelope,
  sendHostCasCommandV4,
} from "./pixcodeV4HostCommand.js";
import {
  getLegacyDeletedTaskSessionSnapshotPath,
  getLegacyTaskSessionSnapshotPath,
} from "#src/paths.js";
import { claudeNativeSessionImportRepo } from "#src/session/claude-native/claudeNativeSessionImportRepo.js";
import { importClaudeNativeSessions } from "#src/session/claude-native/claudeNativeSessionImportService.js";
import { repairImportedClaudeSessionSnapshot } from "#src/session/claude-native/importedClaudeHistoryRepair.js";
import { safeParseLegacyTaskSessionFile } from "#src/session/legacyTaskSessionFile.js";
import {
  MODEL_CONFIG_ID,
  MODE_CONFIG_ID,
  THOUGHT_LEVEL_CONFIG_ID,
  formatTaskMetaModelSelectionFromSnapshot,
  formatModelPickerValue,
  getPixCodeAgentAvailableModes,
  normalizeAvailablePixCodeMode,
  settingsToConfigOptions,
} from "./pixcodeConfigOptions.js";
import type { CuaProductMcpServerResolver } from "#src/cua-permission-broker/index.js";
import { registerMemoryDiagnosticsProvider } from "#src/memoryDiagnostics.js";

interface CreatePixCodeTaskServiceAdapterOptions {
  pixcodeAgentService: IPixCodeAgentService;
  taskIndexRepo?: TaskIndexRepo;
  // The syncer now holds the workspace emitter and broadcast entries, and the adapter must share the same instance.
  // Otherwise, the event subscriptions of the desktop-continuous path and task adapter path will be split into two parts, and the UI will not be fully received.
  taskIndexSyncer: PixCodeTaskIndexSyncer;
  settingService?: Pick<ISettingService, "get">;
  cuaProductMcpServerResolver?: CuaProductMcpServerResolver;
}

interface TaskTarget {
  taskId: string;
  workspacePath: string;
  workspaceIdentity?: string;
  cronAutomationId?: string;
  remoteSessionId?: string;
}

interface TaskTargetWithMcpServers extends TaskTarget {
  additionalDirectories?: string[];
  model?: string;
  thoughtLevel?: string;
  mcpServers?: PixCodeAgentMcpServer[];
  toolDenylist?: string[];
}

type WorkspaceEventInput = string | PixCodeWorkspaceEventSubscriptionParams;
type PixCodeSendPromptRuntimeCommand = Extract<PixCodeTaskRuntimeCommand, { type: "send_prompt" }>;
type PixCodeTerminalStreamEvent =
  | Extract<PixCodeStreamEvent, { type: "task_complete" }>
  | Extract<PixCodeStreamEvent, { type: "task_error" }>;

const GLM_PROVIDER: PixCodeProvider = PIXCODE_AGENT_PROVIDER;
const EMPTY_SLASH_COMMANDS: PixCodeSlashCommand[] = [];
const logger = createServiceLogger("pixcode-task-service");
const ASK_USER_QUESTION_TOOL_NAME = "AskUserQuestion";
const EXIT_PLAN_MODE_TOOL_NAME = "ExitPlanMode";
const EXIT_PLAN_MODE_APPROVAL_QUESTION = "Review this implementation plan.";
const EXIT_PLAN_MODE_APPROVAL_APPROVE = "approve";

const MAX_LIVE_TOOL_PROJECTION_TASKS = 128;
const MAX_LIVE_TOOL_PROJECTION_TOOLS_PER_TASK = 2000;

interface LiveToolProjection {
  order: number;
  parentToolUseId: string | null;
  tool: PixCodePersistedToolCall;
  toolId: string;
}

function padDatePart(value: number): string {
  return value.toString().padStart(2, "0");
}

function formatPixCodeAgentLogDate(now: Date): string {
  return [now.getFullYear(), padDatePart(now.getMonth() + 1), padDatePart(now.getDate())].join("-");
}

function resolvePixCodeAgentCurrentLogFilePath(now = new Date()): string {
  const configuredLogDir = process.env.PIXCODE_LOG_DIR?.trim();
  const logDir = configuredLogDir || join(homedir(), ".pixcode", "cli", "log");
  return join(logDir, `pixcode-${formatPixCodeAgentLogDate(now)}.jsonl`);
}

export function createPixCodeTaskServiceAdapter(
  options: CreatePixCodeTaskServiceAdapterOptions,
): IPixCodeTaskService {
  // Bot originally bypassed the connection facade, causing the real attachment admission to lack a trusted identity; reusing the existing scope,
  // Attachments, commands and reconciliations accessed by the same Bot share the same connection and do not change the respective transmission modes of the desktop and mobile phones.
  const botConnectionScopes = new Map<
    string,
    ReturnType<typeof createPixCodeAgentConnectionScope>
  >();
  function botAgent(workspace: PixCodeAgentWorkspaceTarget) {
    const key = JSON.stringify([resolveWorkspaceKey(workspace), workspace.remoteSessionId ?? ""]);
    let scope = botConnectionScopes.get(key);
    if (!scope) {
      scope = createPixCodeAgentConnectionScope(options.pixcodeAgentService, {
        connectionId: `bot-${randomUUID()}`,
        clientMode: "desktop-continuous",
        role: "trusted-host-relay",
      });
      botConnectionScopes.set(key, scope);
    }
    return scope.service;
  }
  const errorEmitter = new Emitter<PixCodeError>();
  const taskEmitters = new Map<string, Emitter<PixCodeStreamEvent>>();
  const globalTaskEmitters = new Map<string, Emitter<PixCodeStreamEvent>>();
  const taskTargets = new Map<string, TaskTarget>();
  const topicAdmission = createBotTopicAdmission();
  const runtimeCommands = new Map<string, PixCodeTaskRuntimeCommand[]>();
  const runtimeCommandDrains = new Map<string, Promise<void>>();
  const apiRetryByTaskKey = new Map<string, PixCodeApiRetryStatus | null>();
  const backgroundTaskControlsByTaskKey = new Map<string, PixCodeBackgroundTaskControlItem[]>();
  const streamedTurnText = new Map<string, { messageId?: string; text: string }>();
  const activePromptInputIds = new Map<string, InputId>();
  const toolProjectionMemoryByTaskKey = new Map<string, PixCodeToolProjectionMemory>();
  const liveToolProjectionsByTaskKey = new Map<string, Map<string, LiveToolProjection>>();
  let liveToolProjectionOrder = 0;
  const legacySnapshotTaskKeys = new Set<string>();
  // Memory diagnostic counter (docs/monitoring/memory-diagnostics-log.md): corresponds to deleteTask in audit
  // Not cleaned per-task table, read only size.
  const memoryDiagnostics = registerMemoryDiagnosticsProvider("task", () => ({
    runtimeCommands: runtimeCommands.size,
    toolMemoryTasks: toolProjectionMemoryByTaskKey.size,
    taskEmitters: taskEmitters.size,
  }));
  const taskIndexRepo = options.taskIndexRepo ?? new TaskIndexRepo();
  const taskIndexSyncer = options.taskIndexSyncer;

  // Previously, when the adapter came with notifySyncerSession, syncer was considered optional; now syncer is required for construction.
  // Simplified to direct calls to avoid making short judgments on each callsite.
  function notifySyncerSession(target: TaskTarget): void {
    taskIndexSyncer.ensureSessionSubscription({
      workspacePath: target.workspacePath,
      workspaceIdentity: target.workspaceIdentity,
      sessionId: target.taskId,
    });
  }

  function unsupported(name: string): never {
    throw Object.assign(
      new Error(`PixCode task service adapter does not support IPixCodeTaskService.${name} yet.`),
      {
        code: "PIXCODE_AGENT_UNSUPPORTED_LEGACY_TASK_METHOD",
      },
    );
  }

  function resolvePromptToolDenylist(params: {
    automationId?: string;
    offPeakTaskId?: string;
    toolDenylist?: string[];
  }): string[] | undefined {
    const toolDenylist = new Set(params.toolDenylist);
    // The persistent cronAutomationId cannot be used as the execution identity of the current turn, otherwise the scheduled task
    // After running it once, users who actively modify the schedule in the same session will never see CronUpdate. Permission must only view this round
    // automationId; cronAutomationId only retains task ownership and UI presentation semantics.
    if (params.automationId) {
      for (const toolName of AUTOMATION_MUTATION_TOOL_NAMES) {
        toolDenylist.add(toolName);
      }
    }
    // OffPeakCreate is deep-hidden in dispatching wheels when idle; it is not merged with the automation branch (cron wheels are released).
    if (params.offPeakTaskId) {
      for (const toolName of OFF_PEAK_MUTATION_TOOL_NAMES) {
        toolDenylist.add(toolName);
      }
    }
    return toolDenylist.size > 0 ? [...toolDenylist] : undefined;
  }

  function turnAttributionOf(
    params: PixCodeBackgroundTurnAttribution,
  ): PixCodeBackgroundTurnAttribution {
    if (params.automationId) return { automationId: params.automationId };
    if (params.offPeakTaskId) {
      return {
        offPeakTaskId: params.offPeakTaskId,
        ...(params.offPeakRunType ? { offPeakRunType: params.offPeakRunType } : {}),
      };
    }
    return {};
  }

  async function resolveProductMcpServers(
    servers: PixCodeAgentMcpServer[] | undefined,
  ): Promise<PixCodeAgentMcpServer[] | undefined> {
    const configuredServers = (servers?.length ?? 0) > 0 ? servers : undefined;
    if (!configuredServers || !options.cuaProductMcpServerResolver) {
      return configuredServers;
    }
    return options.cuaProductMcpServerResolver.resolveMcpServers(configuredServers);
  }

  function workspaceKey(params: { workspacePath: string; workspaceIdentity?: string }): string {
    return resolveWorkspaceKey(params);
  }

  function taskKey(params: { workspacePath: string; workspaceIdentity?: string; taskId: string }) {
    return `${workspaceKey(params)}\u0000${params.taskId}`;
  }

  function createTaskOwnerCommandError(
    message: string,
    code: "NO_ACTIVE_TASK_OWNER" | "STALE_TASK_OWNER_COMMAND",
  ): Error & { code: "NO_ACTIVE_TASK_OWNER" | "STALE_TASK_OWNER_COMMAND" } {
    return Object.assign(new Error(message), { code });
  }

  function assertCurrentOwnerRun(params: TaskTarget, ownerRunId: TraceId | undefined): void {
    if (!ownerRunId) {
      return;
    }
    const key = taskKey(params);
    const activeRunId = activePromptInputIds.get(key);
    if (!activeRunId) {
      // When the owner command on the mobile phone reaches the host, the task may have been terminated.
      // When there is no active run, the old command cannot be written to the host queue, otherwise the old input will be mistakenly sent on the desktop shared host.
      throw createTaskOwnerCommandError("No active task owner.", "NO_ACTIVE_TASK_OWNER");
    }
    if (activeRunId !== ownerRunId) {
      // ownerRunId is the stale protection boundary of the remote control request.
      // The old run's enqueue/promote cannot modify the current task command queue.
      throw createTaskOwnerCommandError("Stale task owner command.", "STALE_TASK_OWNER_COMMAND");
    }
  }

  async function sendPromptToAgent(
    target: TaskTarget,
    params: {
      traceId: TraceId;
      queryId?: string;
      messageId?: string;
      content: string;
      attachments?: PixCodePromptAttachment[];
      toolDenylist?: string[];
      botDeliveryTarget?: PixCodeAutomationBotDeliveryTarget;
      clientId?: string;
      clientMode?: PixCodeTaskClientMode;
      logReason?: string;
      modelSelection?: CommandPayloadMap["sendText"]["modelSelection"];
      modelSelectionBasis?: CommandPayloadMap["sendText"]["modelSelectionBasis"];
      modelExecution?: CommandPayloadMap["sendText"]["modelExecution"];
    } & PixCodeBackgroundTurnAttribution,
  ): Promise<CommandAck | undefined> {
    const startedAt = Date.now();
    notifySyncerSession(target);
    // The live tool projection is only used for the final state of the current run.
    // When new input begins, the previous round of live-only sub-tools must be cleared to prevent subsequent snapshots from appending old tools to the end of the new reply.
    clearLiveToolProjection(target);
    clearStreamingToolInputCache(target);
    // The field of PixCode task wrapper is still called traceId, but the semantics here are single input inputId.
    // The inputId is recorded first, and the subsequent PixCode session event is returned to the PixCode Agent so that the final UI state can be closed according to the input round.
    activePromptInputIds.set(taskKey(target), params.traceId);
    logger.info(params.traceId, "PixCode task facade sendPrompt start", {
      attachmentCount: params.attachments?.length ?? 0,
      queryId: params.queryId ?? null,
      reason: params.logReason ?? "direct",
      taskId: target.taskId,
      textLength: params.content.length,
      workspaceIdentity: target.workspaceIdentity ?? null,
      workspaceKey: resolveWorkspaceKey(target),
      workspacePath: target.workspacePath,
    });
    try {
      const promptToolDenylist = resolvePromptToolDenylist(params);
      // The attachment old path has no v4 ACK and remains undefined.
      let ack: CommandAck | undefined;
      if (params.attachments?.length) {
        // Legacy (attachment command surface): v4 sendText 's attachments are attachmentRef reference models,
        // The upload/deposit command surface has not yet been modeled (the CLI side fork-edit-retry.ts has the same ruling as "Attachment command surface follow-up").
        // Keep the old session/send with attachment input to avoid the regression of mobile phone replayable image/file input;
        // Transition destination = v4 attachment command surface (which will be taken over by v4 sendText).
        await options.pixcodeAgentService.sendPrompt({
          workspacePath: target.workspacePath,
          workspaceIdentity: target.workspaceIdentity,
          ...(target.remoteSessionId ? { remoteSessionId: target.remoteSessionId } : {}),
          sessionId: target.taskId,
          inputId: params.traceId,
          queryId: params.queryId,
          messageId: params.messageId,
          content: params.content,
          attachments: params.attachments.map((attachment) => ({
            ...attachment,
          })),
          // Attachment rollback only changes the payload transmission and must not discard the parsed model or execution scope this time.
          modelSelection: params.modelSelection,
          modelSelectionBasis: params.modelSelectionBasis,
          modelExecution: params.modelExecution,
          ...turnAttributionOf(params),
          toolDenylist: promptToolDenylist,
          botDeliveryTarget: params.botDeliveryTarget,
          ...(params.clientMode ? { clientMode: params.clientMode } : {}),
        });
      } else {
        // send primary path convergence v4 sendText. Idempotent key inputId→commandId alignment:
        // On the CLI side, commandId is used as the inputId to start the turn, and the final event inputId can be related to the host command.
        // Queue's traceId reconciliation (completeRuntimeCommandByInputId semantics remain unchanged).
        // heldQueueDisposition=keepQueueAndSend: old session/send does not have a held choice gate,
        // The replayable drone interaction path follows the old semantics equivalent to "send immediately, not queue".
        const sendAck = await options.pixcodeAgentService.sendConversationCommandV4({
          workspacePath: target.workspacePath,
          workspaceIdentity: target.workspaceIdentity,
          ...(target.remoteSessionId ? { remoteSessionId: target.remoteSessionId } : {}),
          ...(params.clientMode ? { clientMode: params.clientMode } : {}),
          envelope: createHostCommandEnvelope({
            type: "sendText",
            payload: {
              text: params.content,
              heldQueueDisposition: "keepQueueAndSend",
              ...(params.modelSelection ? { modelSelection: params.modelSelection } : {}),
              ...(params.modelSelectionBasis
                ? { modelSelectionBasis: params.modelSelectionBasis }
                : {}),
              ...(params.modelExecution ? { modelExecution: params.modelExecution } : {}),
              ...turnAttributionOf(params),
              ...(params.botDeliveryTarget ? { botDeliveryTarget: params.botDeliveryTarget } : {}),
              ...(promptToolDenylist ? { toolDisallowlist: promptToolDenylist } : {}),
            },
            sessionId: target.taskId,
            commandId: params.traceId,
            clientId: params.clientId,
          }),
        });
        // The caller needs to distinguish accepted from duplicate: duplicate does not open a new round and has no final event.
        ack = assertV4CommandAckOk("sendText", sendAck, `session=${target.taskId}`);
      }
      logger.info(params.traceId, "PixCode task facade sendPrompt ACK", {
        ackStatus: ack?.status ?? null,
        durationMs: Date.now() - startedAt,
        queryId: params.queryId ?? null,
        reason: params.logReason ?? "direct",
        taskId: target.taskId,
        workspaceIdentity: target.workspaceIdentity ?? null,
        workspaceKey: resolveWorkspaceKey(target),
        workspacePath: target.workspacePath,
      });
      return ack;
    } catch (error) {
      activePromptInputIds.delete(taskKey(target));
      logger.warn(params.traceId, "PixCode task facade sendPrompt failed", {
        durationMs: Date.now() - startedAt,
        error: error instanceof Error ? error.message : String(error),
        queryId: params.queryId ?? null,
        reason: params.logReason ?? "direct",
        taskId: target.taskId,
        workspaceIdentity: target.workspaceIdentity ?? null,
        workspaceKey: resolveWorkspaceKey(target),
        workspacePath: target.workspacePath,
      });
      throw error;
    }
  }

  function setRuntimeCommands(params: TaskTarget, commands: PixCodeTaskRuntimeCommand[]): void {
    const key = taskKey(params);
    if (commands.length === 0) {
      runtimeCommands.delete(key);
      return;
    }
    runtimeCommands.set(key, commands);
  }

  function markRuntimeCommandRunning(
    params: TaskTarget,
    command: PixCodeSendPromptRuntimeCommand,
  ): PixCodeSendPromptRuntimeCommand {
    const key = taskKey(params);
    const runningCommand: PixCodeSendPromptRuntimeCommand = {
      ...command,
      status: "running",
      updatedAt: Date.now(),
    };
    runtimeCommands.set(
      key,
      (runtimeCommands.get(key) ?? []).map((item) =>
        item.commandId === command.commandId ? runningCommand : item,
      ),
    );
    return runningCommand;
  }

  function markRuntimeCommandFailed(
    params: TaskTarget,
    command: PixCodeSendPromptRuntimeCommand,
    error: unknown,
  ): void {
    const key = taskKey(params);
    const failedCommand: PixCodeSendPromptRuntimeCommand = {
      ...command,
      status: "failed",
      updatedAt: Date.now(),
      error: error instanceof Error ? error.message : String(error),
    };
    runtimeCommands.set(
      key,
      (runtimeCommands.get(key) ?? []).map((item) =>
        item.commandId === command.commandId ? failedCommand : item,
      ),
    );
  }

  function removeRuntimeCommand(params: TaskTarget, commandId: string): void {
    setRuntimeCommands(
      params,
      (runtimeCommands.get(taskKey(params)) ?? []).filter(
        (command) => command.commandId !== commandId,
      ),
    );
  }

  function emitRuntimeCommandSnapshotUpdated(params: TaskTarget, traceId?: TraceId): void {
    emitTaskEvent(params, {
      type: "task_snapshot_updated",
      workspacePath: params.workspacePath,
      workspaceIdentity: params.workspaceIdentity,
      workspaceKey: workspaceKey(params),
      taskId: params.taskId,
      traceId: traceId ?? generateTraceId(params.taskId),
      reason: "task_status_changed",
    });
  }

  function completeRuntimeCommandByInputId(
    params: TaskTarget,
    terminalInputId: string | undefined,
    terminalType: string,
  ): void {
    if (!terminalInputId) {
      return;
    }
    const command = (runtimeCommands.get(taskKey(params)) ?? []).find(
      (candidate) =>
        candidate.type === "send_prompt" &&
        candidate.status === "running" &&
        candidate.traceId === terminalInputId,
    );
    if (!command) {
      return;
    }
    // The mobile host command must still be running after sendPrompt ACK.
    // Otherwise, the mobile phone refresh will not be able to get the pendingCommands of "Started to Send". Only when the true final state is reached can it be removed from the host queue.
    removeRuntimeCommand(params, command.commandId);
    logger.info(command.traceId, "PixCode task command final state closing", {
      commandId: command.commandId,
      terminalType,
      taskId: params.taskId,
      workspaceIdentity: params.workspaceIdentity ?? null,
      workspaceKey: resolveWorkspaceKey(params),
      workspacePath: params.workspacePath,
    });
  }

  function completeRuntimeCommandForTerminalEvent(
    params: TaskTarget,
    event: PixCodeTerminalStreamEvent,
  ): void {
    completeRuntimeCommandByInputId(params, event.inputId ?? event.traceId, event.type);
  }

  async function drainRuntimeCommands(params: TaskTarget, reason: string): Promise<void> {
    const key = taskKey(params);
    if (activePromptInputIds.has(key)) {
      return;
    }
    const commands = runtimeCommands.get(key) ?? [];
    if (commands.some((command) => command.status === "running")) {
      return;
    }
    const command = commands.find(
      (candidate): candidate is PixCodeSendPromptRuntimeCommand =>
        candidate.type === "send_prompt" && candidate.status === "accepted",
    );
    if (!command) {
      return;
    }

    const runningCommand = markRuntimeCommandRunning(params, command);
    logger.info(runningCommand.traceId, "PixCode task command drain start", {
      commandId: runningCommand.commandId,
      queryId: runningCommand.queryId ?? null,
      reason,
      taskId: params.taskId,
      workspaceIdentity: params.workspaceIdentity ?? null,
      workspaceKey: resolveWorkspaceKey(params),
      workspacePath: params.workspacePath,
    });
    try {
      await sendPromptToAgent(params, {
        traceId: runningCommand.traceId,
        queryId: runningCommand.queryId,
        messageId: runningCommand.commandId,
        content: runningCommand.content,
        attachments: runningCommand.attachments,
        ...turnAttributionOf(
          runningCommand.automationId ? { automationId: runningCommand.automationId } : {},
        ),
        // The v4 sendText envelope retains the clientId of the mobile submission end (pendingCommands display and idempotent table are distinguished by submission end).
        clientId: runningCommand.clientId,
        logReason: "host-command-drain",
      });
    } catch (error) {
      markRuntimeCommandFailed(params, runningCommand, error);
      logger.warn(runningCommand.traceId, "PixCode task command drain failed", {
        commandId: runningCommand.commandId,
        error: error instanceof Error ? error.message : String(error),
        reason,
        taskId: params.taskId,
        workspaceIdentity: params.workspaceIdentity ?? null,
        workspaceKey: resolveWorkspaceKey(params),
        workspacePath: params.workspacePath,
      });
    }
  }

  async function drainRuntimeCommandsSafely(params: TaskTarget, reason: string): Promise<void> {
    try {
      await drainRuntimeCommands(params, reason);
    } catch (error) {
      logger.warn(undefined, "PixCode task command drain scheduling failed", {
        error: error instanceof Error ? error.message : String(error),
        reason,
        taskId: params.taskId,
        workspaceIdentity: params.workspaceIdentity ?? null,
        workspaceKey: resolveWorkspaceKey(params),
        workspacePath: params.workspacePath,
      });
    }
  }

  function scheduleRuntimeCommandDrain(params: TaskTarget, reason: string): void {
    const key = taskKey(params);
    const existingDrain = runtimeCommandDrains.get(key);
    if (existingDrain) {
      const nextDrainPromise = existingDrain
        .finally(() => drainRuntimeCommandsSafely(params, reason))
        .finally(() => {
          if (runtimeCommandDrains.get(key) === nextDrainPromise) {
            runtimeCommandDrains.delete(key);
          }
        });
      runtimeCommandDrains.set(key, nextDrainPromise);
      return;
    }
    const drainPromise = (async () => {
      await drainRuntimeCommandsSafely(params, reason);
    })().finally(() => {
      if (runtimeCommandDrains.get(key) === drainPromise) {
        runtimeCommandDrains.delete(key);
      }
    });
    runtimeCommandDrains.set(key, drainPromise);
  }

  function getLiveToolProjectionMap(params: TaskTarget): Map<string, LiveToolProjection> {
    const key = taskKey(params);
    let projection = liveToolProjectionsByTaskKey.get(key);
    if (!projection) {
      projection = new Map<string, LiveToolProjection>();
      liveToolProjectionsByTaskKey.set(key, projection);
      while (liveToolProjectionsByTaskKey.size > MAX_LIVE_TOOL_PROJECTION_TASKS) {
        const oldestKey = liveToolProjectionsByTaskKey.keys().next().value;
        if (typeof oldestKey !== "string") break;
        liveToolProjectionsByTaskKey.delete(oldestKey);
      }
    }
    return projection;
  }

  function trimLiveToolProjectionMap(projection: Map<string, LiveToolProjection>): void {
    while (projection.size > MAX_LIVE_TOOL_PROJECTION_TOOLS_PER_TASK) {
      let oldestKey: string | undefined;
      let oldestOrder = Number.POSITIVE_INFINITY;
      for (const [toolId, item] of projection) {
        if (item.order < oldestOrder) {
          oldestOrder = item.order;
          oldestKey = toolId;
        }
      }
      if (!oldestKey) return;
      projection.delete(oldestKey);
    }
  }

  function clearLiveToolProjection(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    taskId: string;
  }): void {
    liveToolProjectionsByTaskKey.delete(taskKey(params));
  }

  function normalizeLiveToolRaw(
    raw: unknown,
    toolId: string,
    parentToolUseId: string | null | undefined,
  ): unknown {
    const rawRecord = asRecord(raw);
    const rawBase =
      Object.keys(rawRecord).length > 0 ? rawRecord : raw === undefined ? {} : { raw };
    const parentFromRaw =
      stringValue(rawRecord.parentToolUseId) ??
      stringValue(rawRecord.parentToolCallId) ??
      parentToolUseId ??
      null;
    return {
      ...rawBase,
      toolCallId: stringValue(rawRecord.toolCallId) ?? toolId,
      ...(parentFromRaw
        ? {
            parentToolCallId: stringValue(rawRecord.parentToolCallId) ?? parentFromRaw,
          }
        : {}),
    };
  }

  function persistedStatusFromToolUpdate(
    status: Extract<PixCodeStreamEvent, { type: "tool_call_update" }>["status"],
  ): PixCodePersistedToolCall["status"] | undefined {
    return status === "completed" ||
      status === "failed" ||
      status === "denied" ||
      status === "stopped"
      ? status
      : undefined;
  }

  function rememberLiveToolProjection(params: TaskTarget, event: PixCodeStreamEvent): void {
    if (event.type !== "tool_call" && event.type !== "tool_call_update") {
      return;
    }

    const projection = getLiveToolProjectionMap(params);
    const existing = projection.get(event.toolId);
    const parentToolUseId = event.parentToolUseId ?? existing?.parentToolUseId ?? null;
    const raw = normalizeLiveToolRaw(event.raw, event.toolId, parentToolUseId);
    const nextTool: PixCodePersistedToolCall =
      event.type === "tool_call"
        ? {
            ...existing?.tool,
            toolName: event.toolName ?? existing?.tool.toolName,
            title: event.title ?? existing?.tool.title ?? event.toolName,
            kind: event.kind ?? existing?.tool.kind ?? event.toolName,
            input: event.input,
            raw,
          }
        : {
            ...existing?.tool,
            toolName: event.toolName ?? existing?.tool.toolName,
            title: event.title ?? existing?.tool.title ?? event.toolName ?? event.kind,
            kind: event.kind ?? existing?.tool.kind ?? event.toolName ?? existing?.tool.toolName,
            input: event.input !== undefined ? event.input : existing?.tool.input,
            output: event.content !== undefined ? event.content : existing?.tool.output,
            error: event.error ?? existing?.tool.error,
            raw,
            status: persistedStatusFromToolUpdate(event.status) ?? existing?.tool.status,
          };
    projection.set(event.toolId, {
      order: existing?.order ?? ++liveToolProjectionOrder,
      parentToolUseId,
      tool: nextTool,
      toolId: event.toolId,
    });
    trimLiveToolProjectionMap(projection);
  }

  function persistedToolId(tool: PixCodePersistedToolCall): string | undefined {
    return stringValue(asRecord(tool.raw).toolCallId);
  }

  function mergeToolRaw(snapshotRaw: unknown, liveRaw: unknown): unknown {
    const snapshotRecord = asRecord(snapshotRaw);
    const liveRecord = asRecord(liveRaw);
    if (Object.keys(snapshotRecord).length === 0) {
      return liveRaw;
    }
    if (Object.keys(liveRecord).length === 0) {
      return snapshotRaw;
    }
    return {
      ...liveRecord,
      ...snapshotRecord,
      parentToolCallId:
        stringValue(snapshotRecord.parentToolCallId) ?? stringValue(liveRecord.parentToolCallId),
      toolCallId: stringValue(snapshotRecord.toolCallId) ?? stringValue(liveRecord.toolCallId),
    };
  }

  function mergePersistedToolCall(
    snapshotTool: PixCodePersistedToolCall | undefined,
    liveTool: PixCodePersistedToolCall,
  ): PixCodePersistedToolCall {
    if (!snapshotTool) {
      return liveTool;
    }
    return {
      ...liveTool,
      ...snapshotTool,
      // The final state snapshot comes from the parent session message parts and may not have a live mirror.
      // subagent parentToolCallId/raw/output. Here, snapshot is used as the final state fact source, while retaining
      // The live protocol event has provided parent-child ownership and large fields to avoid the tool tree being overwritten and lost after task_complete.
      input: snapshotTool.input ?? liveTool.input,
      output: snapshotTool.output ?? liveTool.output,
      raw: mergeToolRaw(snapshotTool.raw, liveTool.raw),
      error: snapshotTool.error ?? liveTool.error,
      status: snapshotTool.status ?? liveTool.status,
      snapshotRefs: snapshotTool.snapshotRefs ?? liveTool.snapshotRefs,
    };
  }

  function findToolLocation(
    messages: readonly PixCodePersistedMessage[],
    toolId: string,
  ): { messageIndex: number; toolIndex: number } | null {
    for (let messageIndex = 0; messageIndex < messages.length; messageIndex += 1) {
      const message = messages[messageIndex];
      if (!message?.tools) continue;
      const toolIndex = message.tools.findIndex((tool) => persistedToolId(tool) === toolId);
      if (toolIndex >= 0) {
        return { messageIndex, toolIndex };
      }
    }
    return null;
  }

  function latestAssistantMessageIndex(messages: readonly PixCodePersistedMessage[]): number {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      if (messages[index]?.role === "assistant") {
        return index;
      }
    }
    return -1;
  }

  function upsertPersistedToolPart(
    parts: readonly PixCodePersistedMessagePart[] | undefined,
    toolIndex: number,
  ): PixCodePersistedMessagePart[] {
    if (parts?.some((part) => part.type === "tool-call" && part.toolIndex === toolIndex)) {
      return [...parts];
    }
    return [...(parts ?? []), { type: "tool-call", toolIndex }];
  }

  function updateSnapshotMessageTool(
    message: PixCodePersistedMessage,
    toolIndex: number,
    tool: PixCodePersistedToolCall,
  ): PixCodePersistedMessage {
    const tools = [...(message.tools ?? [])];
    tools[toolIndex] = mergePersistedToolCall(tools[toolIndex], tool);
    return {
      ...message,
      tools,
      parts:
        message.role === "assistant"
          ? upsertPersistedToolPart(message.parts, toolIndex)
          : message.parts,
    };
  }

  function appendSnapshotMessageTool(
    message: PixCodePersistedMessage,
    tool: PixCodePersistedToolCall,
  ): PixCodePersistedMessage {
    const tools = [...(message.tools ?? []), tool];
    const toolIndex = tools.length - 1;
    return {
      ...message,
      tools,
      parts:
        message.role === "assistant"
          ? upsertPersistedToolPart(message.parts, toolIndex)
          : message.parts,
    };
  }

  function mergeLiveToolProjectionIntoSnapshotMessages(
    meta: PixCodeTaskMeta,
    messages: PixCodePersistedMessage[],
  ): PixCodePersistedMessage[] {
    const projection = liveToolProjectionsByTaskKey.get(taskKey(meta));
    if (!projection || projection.size === 0 || messages.length === 0) {
      return messages;
    }

    let nextMessages = messages;
    let changed = false;
    let mergedToolCount = 0;
    const liveTools = [...projection.values()].sort((a, b) => a.order - b.order);
    for (const liveTool of liveTools) {
      const existingLocation = findToolLocation(nextMessages, liveTool.toolId);
      if (existingLocation) {
        nextMessages = nextMessages.map((message, index) =>
          index === existingLocation.messageIndex
            ? updateSnapshotMessageTool(message, existingLocation.toolIndex, liveTool.tool)
            : message,
        );
        changed = true;
        mergedToolCount += 1;
        continue;
      }

      const parentLocation = liveTool.parentToolUseId
        ? findToolLocation(nextMessages, liveTool.parentToolUseId)
        : null;
      const targetMessageIndex =
        parentLocation?.messageIndex ?? latestAssistantMessageIndex(nextMessages);
      if (targetMessageIndex < 0) {
        continue;
      }

      nextMessages = nextMessages.map((message, index) =>
        index === targetMessageIndex ? appendSnapshotMessageTool(message, liveTool.tool) : message,
      );
      changed = true;
      mergedToolCount += 1;
    }

    if (changed) {
      logger.debug(undefined, "PixCode snapshot merge live tool projection", {
        event: "pixcode_task.snapshot.live_tool_projection.merged",
        liveToolCount: liveTools.length,
        mergedToolCount,
        taskId: meta.taskId,
        workspaceIdentity: meta.workspaceIdentity,
        workspacePath: meta.workspacePath,
      });
    }
    return changed ? nextMessages : messages;
  }

  function rememberTaskTarget(params: TaskTarget): void {
    const existing = taskTargets.get(params.taskId);
    taskTargets.set(params.taskId, {
      ...params,
      // cronAutomationId is the sticky ownership tag of the session, used for UI display and task association, and does not participate in the current
      // turn tool permissions. When resume/onDynamicTaskEvent and other entries do not have a value, the authoritative ownership still needs to be retained; set it explicitly
      // Or clear can only go rememberIndexedTaskMeta.
      cronAutomationId: params.cronAutomationId ?? existing?.cronAutomationId,
    });
  }

  function getTaskTarget(taskId: string): TaskTarget {
    const target = taskTargets.get(taskId);
    if (!target) {
      throw Object.assign(new Error(`PixCode session target is not loaded: ${taskId}`), {
        code: "PIXCODE_SESSION_TARGET_NOT_FOUND",
      });
    }
    return target;
  }

  function getToolProjectionMemory(params: TaskTarget): PixCodeToolProjectionMemory {
    const key = taskKey(params);
    let memory = toolProjectionMemoryByTaskKey.get(key);
    if (!memory) {
      memory = createPixCodeToolProjectionMemory();
      toolProjectionMemoryByTaskKey.set(key, memory);
    }
    return memory;
  }

  function clearStreamingToolInputCache(params: TaskTarget): void {
    toolProjectionMemoryByTaskKey.get(taskKey(params))?.streamingToolInputById?.clear();
  }

  // Bugfix: workspace emitter has mentioned syncer, and the adapter obtains the shared emitter through syncer.
  // Ensure that the task adapter path and desktop-continuous path share the same subscription, and the UI will not miss events.
  function getWorkspaceEmitter(workspace: WorkspaceEventInput): Emitter<PixCodeWorkspaceEvent> {
    return taskIndexSyncer.getWorkspaceEmitter(workspace);
  }

  function getTaskEmitter(params: TaskTarget): Emitter<PixCodeStreamEvent> {
    const key = taskKey(params);
    let emitter = taskEmitters.get(key);
    if (!emitter) {
      emitter = new Emitter<PixCodeStreamEvent>();
      taskEmitters.set(key, emitter);
    }
    return emitter;
  }

  function getGlobalTaskEmitter(taskId: string): Emitter<PixCodeStreamEvent> {
    let emitter = globalTaskEmitters.get(taskId);
    if (!emitter) {
      emitter = new Emitter<PixCodeStreamEvent>();
      globalTaskEmitters.set(taskId, emitter);
    }
    return emitter;
  }

  function emitTaskEvent(params: TaskTarget, event: PixCodeStreamEvent): void {
    getTaskEmitter(params).fire(event);
    getGlobalTaskEmitter(params.taskId).fire(event);
  }

  // Delegate to syncer to allow archive/rename/pin/delete and other task metadata changes and
  // desktop-continuous paths (turn.completed, etc.) take the same broadcast channel.
  // Design modification: reason is required, the launch point must declare the change category.
  function emitWorkspaceTaskListChanged(
    params: {
      workspacePath: string;
      workspaceIdentity?: string;
      taskId?: string;
    },
    taskMeta: PixCodeTaskMeta | undefined,
    reason: PixCodeWorkspaceTaskListChanged["reason"],
  ) {
    taskIndexSyncer.emitWorkspaceTaskListChanged(params, taskMeta, reason);
  }

  function emitWorkspaceConfig(
    params: PixCodeAgentWorkspaceTarget,
    settings: PixCodeSessionSettingsState,
  ) {
    getWorkspaceEmitter(params).fire({
      type: "workspace_config_options_update",
      workspacePath: params.workspacePath,
      workspaceIdentity: params.workspaceIdentity,
      configOptions: settingsToConfigOptions(settings),
    });
  }

  async function resumeSnapshot(
    params: TaskTargetWithMcpServers,
  ): Promise<PixCodeSessionStateSnapshot> {
    rememberTaskTarget(params);
    const thoughtLevel = params.thoughtLevel?.trim();
    const mcpServers = await resolveProductMcpServers(params.mcpServers);
    return options.pixcodeAgentService.resumeSession({
      workspacePath: params.workspacePath,
      workspaceIdentity: params.workspaceIdentity,
      sessionId: params.taskId,
      ...(params.additionalDirectories !== undefined
        ? { additionalDirectories: params.additionalDirectories }
        : {}),
      // Bugfix: replayable mobile recovery still goes through the task adapter, but the stale model guard is in
      // Execute within session resume; bring the current UI model here to avoid protecting only the desktop continuous main link.
      model: params.model ? parseModelPickerValue(params.model) : undefined,
      ...(thoughtLevel ? { thoughtLevel } : {}),
      ...(mcpServers ? { mcpServers } : {}),
      ...(params.toolDenylist ? { toolDenylist: params.toolDenylist } : {}),
    });
  }

  /**
   * v4 CAS command submission for session level configuration write (model/thinkdepth/schema).
   * The host has no local v4 projection, revision converges with stale ACK's revisionAtDecision (sendHostCasCommandV4).
   * Note that the same pitfalls are marked with compact/goal: old protocol stateRevision and v4 conversation revision
   * There are two sets of counters. Only the revision reported by v4 ACK is used throughout the whole process, and the old expectedRevision is never mixed with it.
   */
  async function sendConfigCasCommandV4<T extends "switchModelConfig" | "switchCollaborationMode">(
    target: TaskTarget,
    type: T,
    payload: CommandPayloadMap[T],
    contextMessage: string,
  ): Promise<void> {
    await sendHostCasCommandV4({
      send: (envelope) =>
        options.pixcodeAgentService.sendConversationCommandV4({
          workspacePath: target.workspacePath,
          workspaceIdentity: target.workspaceIdentity,
          envelope,
        }),
      type,
      payload,
      sessionId: target.taskId,
      contextMessage,
    });
  }

  /**
   * session/setMode → v4 switchCollaborationMode.
   * Auto exception fidelity: v4 command value range deliberately excludes auto ("auto is not user-cuttable and does not enter the UI command surface",
   * command.ts ruling), while the old protocol PixCodeSessionMode contains auto and the old op accepts it - for UI behavior
   * Zero changes, auto continues to use the old op, and the other values ​​​​are all v4 native. Transition destination = auto semantics are closed after v4 side ruling.
   */
  async function switchCollaborationModeViaProtocol(
    target: TaskTarget,
    mode: PixCodeSessionMode,
  ): Promise<void> {
    if (mode === "auto") {
      await options.pixcodeAgentService.setMode({
        workspacePath: target.workspacePath,
        workspaceIdentity: target.workspaceIdentity,
        sessionId: target.taskId,
        mode,
      });
      return;
    }
    await sendConfigCasCommandV4(
      target,
      "switchCollaborationMode",
      { mode },
      `session=${target.taskId} mode=${mode}`,
    );
  }

  async function repairEmptyImportedClaudeSnapshot(
    params: TaskTargetWithMcpServers,
    snapshot: PixCodeSessionStateSnapshot,
  ): Promise<PixCodeSessionStateSnapshot> {
    const repaired = await repairImportedClaudeSessionSnapshot({
      snapshot,
      target: params,
      createSession: (input) => options.pixcodeAgentService.createSession(input),
      onRepair: (history) => {
        logger.warn(
          undefined,
          `Claude imports protocol session history exception and backfills taskId=${params.taskId} according to ${history.source}`,
        );
      },
    });
    if (!repaired) {
      return snapshot;
    }
    const meta = await syncTaskIndexSnapshot(repaired);
    await updateIndexedPresentation({ ...meta, migrationSource: "claudeCode" });
    return repaired;
  }

  function isSessionMissingError(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error ?? "");
    return /\bSession (not found|is not active):/i.test(message);
  }

  async function readLegacyTaskSnapshot(params: TaskTarget): Promise<PixCodeTaskSnapshot | null> {
    const paths = [
      getLegacyTaskSessionSnapshotPath(
        params.workspacePath,
        params.taskId,
        params.workspaceIdentity,
      ),
      getLegacyDeletedTaskSessionSnapshotPath(
        params.workspacePath,
        params.taskId,
        params.workspaceIdentity,
      ),
    ];
    const snapshotPath = paths.find((path) => existsSync(path));
    if (!snapshotPath) {
      return null;
    }

    try {
      const rawSnapshot = JSON.parse(readFileSync(snapshotPath, "utf-8")) as unknown;
      const parsed = safeParseLegacyTaskSessionFile(rawSnapshot);
      if (!parsed.success) {
        logger.warn(
          undefined,
          `Reading legacy task snapshot is illegal taskId=${params.taskId}`,
          parsed.error.flatten(),
        );
        return null;
      }

      const legacyFile = parsed.data;
      const indexedMeta = await taskIndexRepo.getTaskMeta(params).catch(() => null);
      const legacyMeta: PixCodeTaskMeta = {
        ...legacyFile.meta,
        // Bugfix: old ACP task only falls on ~/.pixcode/v2/sessions/*.json, no writing
        // pixcode-cli's sqlite session table. The new protocol resume will treat taskId as sessionId
        // Directly report Session not found; here restore the read-only historical content according to the old snapshot, and use task index
        // Complete the user name change, archive status and final status to avoid mistaking old tasks for new sessions that can be subscribed to.
        taskId: params.taskId,
        workspacePath: params.workspacePath,
        workspaceIdentity: params.workspaceIdentity ?? legacyFile.meta.workspaceIdentity,
        title: indexedMeta?.title ?? legacyFile.meta.title,
        updatedAt: indexedMeta?.updatedAt ?? legacyFile.meta.updatedAt,
        mode: legacyFile.meta.mode ?? indexedMeta?.mode ?? "default",
        provider: legacyFile.meta.provider ?? indexedMeta?.provider ?? GLM_PROVIDER,
        status: legacyFile.meta.status ?? indexedMeta?.status ?? "completed",
        lastError: legacyFile.meta.lastError ?? indexedMeta?.lastError,
      };
      const snapshot: PixCodeTaskSnapshot = {
        ...legacyFile,
        meta: {
          ...legacyMeta,
          ...(indexedMeta ? { title: indexedMeta.title, unreadAt: indexedMeta.unreadAt } : {}),
        },
        runtime: {
          apiRetry: apiRetryByTaskKey.get(taskKey(params)) ?? null,
          pendingCommands: runtimeCommands.get(taskKey(params)) ?? [],
        },
      };
      legacySnapshotTaskKeys.add(taskKey(params));
      rememberIndexedTaskMeta(snapshot.meta);
      return snapshot;
    } catch (error) {
      logger.warn(undefined, `Failed to read legacy task snapshot taskId=${params.taskId}`, error);
      return null;
    }
  }

  async function resumeSnapshotOrLegacy(
    params: TaskTargetWithMcpServers,
  ): Promise<
    | { kind: "session"; snapshot: PixCodeSessionStateSnapshot }
    | { kind: "legacy"; snapshot: PixCodeTaskSnapshot }
  > {
    try {
      const snapshot = await resumeSnapshot(params);
      return {
        kind: "session",
        snapshot: await repairEmptyImportedClaudeSnapshot(params, snapshot),
      };
    } catch (error) {
      if (!isSessionMissingError(error)) {
        throw error;
      }
      const legacySnapshot = await readLegacyTaskSnapshot(params);
      if (!legacySnapshot) {
        throw error;
      }
      if (legacySnapshot.meta.migrationSource === "claudeCode") {
        try {
          const mcpServers = await resolveProductMcpServers(params.mcpServers);
          const snapshot = await options.pixcodeAgentService.createSession({
            workspacePath: params.workspacePath,
            workspaceIdentity: params.workspaceIdentity,
            sessionId: params.taskId,
            sessionTraceId: legacySnapshot.meta.traceId ?? createSessionTraceId(),
            persistence: "immediate",
            model: params.model ? parseModelPickerValue(params.model) : undefined,
            ...(mcpServers ? { mcpServers } : {}),
            ...(params.toolDenylist ? { toolDenylist: params.toolDenylist } : {}),
            importedHistory: {
              source: "claudeCode",
              title: legacySnapshot.meta.title,
              createdAt: legacySnapshot.meta.createdAt,
              updatedAt: legacySnapshot.meta.updatedAt,
              messages: legacySnapshot.messages.map((message) => ({
                role: message.role,
                content: message.content,
                timestamp: message.timestamp,
              })),
            },
          });
          const meta = await syncTaskIndexSnapshot(snapshot);
          await updateIndexedPresentation({ ...meta, migrationSource: "claudeCode" });
          logger.info(
            undefined,
            `legacy Claude import task has been upgraded to PixCode session taskId=${params.taskId}`,
          );
          return { kind: "session", snapshot };
        } catch (upgradeError) {
          logger.warn(
            undefined,
            `Legacy Claude import task fails to be upgraded to PixCode session, continue read-only recovery taskId=${params.taskId}`,
            upgradeError,
          );
        }
      }
      logger.warn(
        undefined,
        `PixCode Protocol session is missing and has been restored by legacy task snapshot taskId=${params.taskId}`,
        error,
      );
      return { kind: "legacy", snapshot: legacySnapshot };
    }
  }

  function snapshotToMeta(snapshot: PixCodeSessionStateSnapshot): PixCodeTaskMeta {
    const target = {
      taskId: snapshot.session.sessionId,
      workspacePath: snapshot.session.workspace.workspacePath,
      workspaceIdentity: snapshot.session.workspace.workspaceIdentity,
    };
    rememberTaskTarget(target);
    return {
      taskId: snapshot.session.sessionId,
      traceId: snapshot.session.traceId ?? generateTraceId(snapshot.session.sessionId),
      title: deriveTitleFromSnapshot(snapshot),
      workspacePath: snapshot.session.workspace.workspacePath,
      workspaceIdentity: snapshot.session.workspace.workspaceIdentity,
      createdAt: snapshot.session.createdAt,
      updatedAt: snapshot.session.updatedAt,
      mode: fromPixCodeMode(snapshot.session.mode),
      model: formatTaskMetaModelSelectionFromSnapshot(snapshot),
      thoughtLevel: snapshot.settings.thoughtLevel.current,
      provider: GLM_PROVIDER,
      status: derivePixCodeTaskStatusFromSessionSnapshot(snapshot),
      lastError: snapshot.projection.lastError
        ? {
            code: snapshot.projection.lastError.code ?? snapshot.projection.lastError.type,
            ...(snapshot.projection.lastError.detail
              ? { detail: snapshot.projection.lastError.detail }
              : {}),
            // Reason for repair: service snapshot is the source of mobile replayable/cold task meta and cannot
            // Let it drift attributively from the UI's directly projected lastError.
            ...(snapshot.projection.lastError.attribution
              ? { attribution: snapshot.projection.lastError.attribution }
              : {}),
            message: snapshot.projection.lastError.message,
          }
        : undefined,
      target: snapshot.projection.target
        ? fromPixCodeGoal(snapshot.projection.target)
        : snapshot.projection.target,
    };
  }

  function rememberIndexedTaskMeta(meta: PixCodeTaskMeta): PixCodeTaskMeta {
    const existing = taskTargets.get(meta.taskId);
    // Authoritative attribution refresh: index meta is the only source that can set/clear cronAutomationId, which is directly based on meta.
    // Write (bypassing the merge-preserve of rememberTaskTarget) so that it can be truly cleared after unbinding/deleting the automation.
    taskTargets.set(meta.taskId, {
      ...existing,
      taskId: meta.taskId,
      workspacePath: meta.workspacePath,
      workspaceIdentity: meta.workspaceIdentity,
      cronAutomationId: meta.cronAutomationId,
    });
    return meta;
  }

  async function resolveTaskIndexResumeHints(
    params: TaskTarget,
    reason: "replayable_snapshot" | "resume_task",
  ): Promise<{ model?: string; thoughtLevel?: string }> {
    const meta = await taskIndexRepo.getTaskMeta(params).catch((error) => {
      logger.warn(
        undefined,
        "Failed to read task index resume hint, resume without historical configuration",
        {
          error: error instanceof Error ? error.message : String(error),
          reason,
          taskId: params.taskId,
          workspaceIdentity: params.workspaceIdentity ?? null,
          workspacePath: params.workspacePath,
        },
      );
      return null;
    });
    const model = meta?.model?.trim();
    const thoughtLevel = meta?.thoughtLevel?.trim();
    if (model || thoughtLevel) {
      // task-local thoughtLevel belongs to the historical session recovery hint like model.
      // When thoughtLevel is not backfilled, the default value of draft in the same workspace will overwrite the active task after session/resume.
      logger.info(undefined, "Backfill PixCode session resume configuration from task index", {
        model: model || null,
        thoughtLevel: thoughtLevel || null,
        reason,
        taskId: params.taskId,
        workspaceIdentity: params.workspaceIdentity ?? null,
        workspacePath: params.workspacePath,
      });
    }
    return {
      ...(model ? { model } : {}),
      ...(thoughtLevel ? { thoughtLevel } : {}),
    };
  }

  async function updateIndexedPresentation(meta: PixCodeTaskMeta): Promise<PixCodeTaskMeta> {
    const {
      mode,
      model,
      thoughtLevel,
      lastError,
      target,
      migrationSource,
      cronAutomationId,
      offPeakTaskId,
    } = meta;
    const presentation = Object.fromEntries(
      Object.entries({
        mode,
        model,
        thoughtLevel,
        lastError,
        target,
        migrationSource,
        cronAutomationId,
        offPeakTaskId,
      }).filter(([, value]) => value !== undefined),
    );
    const indexedMeta = await taskIndexRepo.updateTaskPresentation({ ...meta, presentation });
    return rememberIndexedTaskMeta(indexedMeta ?? meta);
  }

  async function syncTaskIndexSnapshot(
    snapshot: PixCodeSessionStateSnapshot,
    broadcastReason: PixCodeWorkspaceTaskListChanged["reason"] | null = "task_status_changed",
  ): Promise<PixCodeTaskMeta> {
    if (isAuxiliarySessionKind(snapshot.session.sessionKind)) return snapshotToMeta(snapshot);
    return rememberIndexedTaskMeta(
      await taskIndexSyncer.syncSnapshotAndBroadcast(snapshot, {
        broadcastReason,
      }),
    );
  }

  async function updateIndexedTaskState(
    params: TaskTarget,
    patch: { pinned?: boolean; archived?: boolean; unreadAt?: number },
  ): Promise<PixCodeTaskMeta> {
    return taskIndexRepo.updateTaskState({
      workspacePath: params.workspacePath,
      workspaceIdentity: params.workspaceIdentity,
      taskId: params.taskId,
      patch,
    });
  }

  function updateTaskApiRetryFromStreamEvent(params: TaskTarget, event: PixCodeStreamEvent): void {
    const key = taskKey(params);
    if (event.type === "session_info_update" && event.apiRetry !== undefined) {
      apiRetryByTaskKey.set(key, event.apiRetry ?? null);
      return;
    }
    if (event.type === "task_complete" || event.type === "task_error") {
      apiRetryByTaskKey.set(key, null);
    }
  }

  function hasActiveTaskApiRetry(params: TaskTarget): boolean {
    return apiRetryByTaskKey.get(taskKey(params)) != null;
  }

  function snapshotToPixCode(
    snapshot: PixCodeSessionStateSnapshot,
    options?: { includeEmptyPendingElicitations?: boolean },
  ): PixCodeTaskSnapshot {
    const meta = snapshotToMeta(snapshot);
    const activeGoalIterationCount = getSnapshotGoalActiveIterationCount(snapshot);
    const goalIterationByAssistantMessageId = getPixCodeGoalIterationByAssistantMessageId(
      snapshot.messages,
      {
        ...(activeGoalIterationCount > 0 ? { maxGoalIteration: activeGoalIterationCount } : {}),
        target: snapshot.projection.target,
      },
    );
    const backgroundTaskNotifications = collectPixCodeBackgroundTaskNotificationsByToolUseId(
      snapshot.messages,
    );
    const messages = mergeLiveToolProjectionIntoSnapshotMessages(
      meta,
      normalizeGoalVerificationTimelineMessageOrder(
        addGoalVerificationTimelineSnapshotFallback(
          addSessionForkSnapshotFallback(
            coalesceConsecutivePixCodeAssistants(
              getPixCodeUserVisibleMessages(snapshot.messages, {
                target: snapshot.projection.target,
              }).map((message) =>
                mapMessage(
                  message,
                  message.info.role === "assistant"
                    ? goalIterationByAssistantMessageId.get(message.info.messageId)
                    : undefined,
                  backgroundTaskNotifications,
                ),
              ),
            ),
            snapshot,
          ),
          snapshot,
        ),
      ),
    );
    const pendingPermissions: PixCodePermissionRequest[] = snapshot.projection.pendingPermissions
      .filter((permission) => !isUserInputBackedPermissionToolName(permission.toolName))
      .map((permission) => pendingPermissionToStreamEvent(snapshot.session.sessionId, permission));
    const pendingElicitations = snapshot.projection.pendingPermissions
      .filter((permission) => isUserInputBackedPermissionToolName(permission.toolName))
      .map((permission) =>
        pendingUserInputBackedPermissionToElicitationEvent(snapshot.session.sessionId, permission),
      )
      .filter(
        (event): event is Extract<PixCodeStreamEvent, { type: "elicitation_request" }> =>
          event !== null,
      );
    const backgroundTaskControls = parsePixCodeBackgroundTaskControlItems(
      snapshot.projection.backgroundJobs,
    );
    setTaskBackgroundTaskControlCache(
      backgroundTaskControlsByTaskKey,
      taskKey(meta),
      backgroundTaskControls,
    );
    return {
      meta,
      messages,
      fileChanges: [],
      configOptions: settingsToConfigOptions(snapshot.settings),
      // The agent protocol snapshot contains commands such as `/compact`; the task facade must be retained during projection.
      // Otherwise replayable/legacy task restore will backfill the UI's slashCommands to empty.
      slashCommands: snapshot.slashCommands ?? EMPTY_SLASH_COMMANDS,
      runtime: {
        activeTurnKind: snapshot.runtime.activeTurnKind,
        apiRetry: apiRetryByTaskKey.get(taskKey(meta)) ?? null,
        contextUsage:
          contextUsageFromRuntime(snapshot.runtime.contextUsage) ??
          contextUsageFromProjection(snapshot.projection) ??
          undefined,
        pendingPermissions,
        backgroundBashJobs: backgroundTaskControls,
        // Mobile replayable snapshots need to use an empty array to express "the user input queue has been emptied".
        // The desktop-continuous main link still maintains the original projection form to avoid spreading the replayable collection recovery semantics.
        ...(pendingElicitations.length > 0 || options?.includeEmptyPendingElicitations
          ? { pendingElicitations }
          : {}),
        pendingCommands: runtimeCommands.get(taskKey(meta)) ?? [],
        // The authoritative data of todo is in the agent DB; when restoring history, it must be mapped to the UI along with the snapshot.
        // You cannot rely solely on the plan stream event received by the renderer during runtime.
        plan: sessionTodosToPlanSteps(snapshot.todos),
        goalStats: sessionGoalStatsToRuntime(snapshot.goalStats),
        goalVerifications: snapshot.runtime.goalVerifications ?? null,
        goalVerificationTimeline: snapshot.runtime.goalVerificationTimeline ?? null,
        todoGroups: sessionTodoGroupsToRuntime(snapshot.todoGroups),
      },
    };
  }

  function mapServiceEvent(params: TaskTarget, event: PixCodeAgentServiceEvent): void {
    if (event.type === "snapshot") {
      void syncTaskIndexSnapshot(event.snapshot).catch((error) => {
        logger.warn(undefined, "Synchronization of PixCode snapshot to task index failed", error);
      });
      const snapshotEvent: PixCodeStreamEvent = {
        type: "task_snapshot_updated",
        workspacePath: params.workspacePath,
        workspaceIdentity: params.workspaceIdentity,
        workspaceKey: workspaceKey(params),
        taskId: params.taskId,
        traceId: generateTraceId(params.taskId),
      };
      emitTaskEvent(params, snapshotEvent);
      emitWorkspaceConfig(params, event.snapshot.settings);
      return;
    }

    if (event.type === "state.updated") {
      for (const streamEvent of mapStateUpdated(params, event.notification)) {
        emitTaskEvent(params, streamEvent);
      }
      return;
    }

    if (event.type === "permission.request") {
      emitTaskEvent(params, permissionRequestToStreamEvent(params.taskId, event.request));
      return;
    }

    if (event.type === "userInput.request") {
      emitTaskEvent(params, userInputRequestToElicitationStreamEvent(params.taskId, event.request));
      return;
    }

    if (event.type === "userInput.response") {
      emitTaskEvent(
        params,
        userInputResponseToElicitationStreamEvent(params.taskId, event.requestId, event.response),
      );
      return;
    }

    if (event.type === "providerRuntimeHeaders.request") {
      return;
    }

    if (event.type === "session.event") {
      recordAgentModelNetworkTelemetry(event.event);
      if (event.event.type === "turn.started") {
        const payload = asRecord(event.event.payload);
        const inputId = stringValue(payload.inputId);
        if (inputId) {
          // remote/replayable/fallback subscriptions are not necessarily established by sendPrompt.
          // turn.started is the protocol fact that subsequent model.streaming events belong to the current input, and must be recorded synchronously in the services projection layer.
          activePromptInputIds.set(taskKey(params), inputId);
        }
      }
    }

    const activePromptInputId = activePromptInputIds.get(taskKey(params));
    const streamEvents = mapSessionEvent(
      params,
      event.event,
      streamedTurnText,
      activePromptInputId,
      getToolProjectionMemory(params),
      backgroundTaskControlsByTaskKey,
      hasActiveTaskApiRetry(params),
    );
    for (const streamEvent of streamEvents) {
      rememberLiveToolProjection(params, streamEvent);
      updateTaskApiRetryFromStreamEvent(params, streamEvent);
      emitTaskEvent(params, streamEvent);
      if (streamEvent.type === "task_complete" || streamEvent.type === "task_error") {
        completeRuntimeCommandForTerminalEvent(params, streamEvent);
      }
    }
    if (event.event.type === "turn.completed" || event.event.type === "turn.failed") {
      activePromptInputIds.delete(taskKey(params));
    }
  }

  let disposed = false;

  function handleTaskIndexTerminalEvent(event: PixCodeTaskIndexTerminalEvent): void {
    const params: TaskTarget = {
      taskId: event.target.sessionId,
      workspacePath: event.target.workspacePath,
      workspaceIdentity: event.target.workspaceIdentity,
    };
    const key = taskKey(params);
    if (!activePromptInputIds.has(key) && !runtimeCommands.has(key)) {
      return;
    }
    // The final event source is replaced by phase migration of v4 sessions-index, and the summary does not carry inputId.
    // Always use the locally recorded active input to close it (the backend path when the old protocol payload.inputId is missing, the semantics remain unchanged).
    const terminalInputId = activePromptInputIds.get(key);
    completeRuntimeCommandByInputId(params, terminalInputId, event.kind);
    // The final state of turn only indicates that the stream closing has arrived, but does not mean that the active lock of the agent server has been released.
    // Only the current input is closed here; the next host command must wait for the ready event to be triggered.
    activePromptInputIds.delete(key);
  }

  const taskIndexTerminalDisposable = taskIndexSyncer.onSessionTerminalEvent((event) => {
    queueMicrotask(() => {
      if (!disposed) {
        handleTaskIndexTerminalEvent(event);
      }
    });
  });

  function handleTaskIndexReadyEvent(event: PixCodeTaskIndexReadyEvent): void {
    const params: TaskTarget = {
      taskId: event.target.sessionId,
      workspacePath: event.target.workspacePath,
      workspaceIdentity: event.target.workspaceIdentity,
    };
    const key = taskKey(params);
    if (!activePromptInputIds.has(key) && !runtimeCommands.has(key)) {
      return;
    }
    const activeInputId = activePromptInputIds.get(key);
    completeRuntimeCommandByInputId(params, activeInputId, event.reason);
    // prompt_completed/prompt_failed is issued by the agent server after releasing activeAbortController.
    // The mobile phone host command queue uses it as the ready boundary of "the next message can be sent" to avoid fixed delay retries.
    // Nor does it change the desktop continuous renderer-local queue.
    activePromptInputIds.delete(key);
    scheduleRuntimeCommandDrain(params, "session-ready");
  }

  const taskIndexReadyDisposable = taskIndexSyncer.onSessionReadyEvent((event) => {
    queueMicrotask(() => {
      if (!disposed) {
        handleTaskIndexReadyEvent(event);
      }
    });
  });

  function disposeLocalTaskState(): void {
    taskIndexTerminalDisposable.dispose();
    taskIndexReadyDisposable.dispose();
    taskIndexRepo.close();
    for (const emitter of taskEmitters.values()) emitter.dispose();
    for (const emitter of globalTaskEmitters.values()) emitter.dispose();
    errorEmitter.dispose();
    taskEmitters.clear();
    globalTaskEmitters.clear();
    runtimeCommandDrains.clear();
    streamedTurnText.clear();
  }

  async function disposePixCodeAgentServiceAndWait(): Promise<void> {
    const agentService = options.pixcodeAgentService as IPixCodeAgentService & {
      disposeAllAndWait?: () => Promise<void>;
    };
    if (agentService.disposeAllAndWait) {
      await agentService.disposeAllAndWait();
      return;
    }
    agentService.disposeAll();
  }

  const service: IPixCodeTaskService & {
    disposeAll(): void;
    disposeAllAndWait(): Promise<void>;
  } = {
    async initialize(params) {
      const result = await options.pixcodeAgentService.initialize(params);
      return {
        available: result.available,
        version: result.protocolName
          ? `${result.protocolName}/${result.protocolVersion ?? 1}`
          : undefined,
      };
    },

    async releaseWorkspacePreparation(params): Promise<void> {
      await options.pixcodeAgentService.disposeWorkspace({
        ...normalizeWorkspaceParams(params),
        releasePreparation: true,
      });
    },

    async checkCodexConnectivity(): Promise<PixCodeCodexConnectivityCheckResult> {
      return { target: "pixcode-agent", reachable: true };
    },

    async createTask(params): Promise<PixCodeTaskCreateResult> {
      const target = normalizeWorkspaceParams(params);
      const requestedSelection =
        params.modelSelection ??
        (params.model
          ? {
              ...parseModelPickerValue(params.model),
              ...(params.thoughtLevel ? { options: { reasoningLevel: params.thoughtLevel } } : {}),
            }
          : undefined);
      const mcpServers = await resolveProductMcpServers(params.mcpServers);
      let snapshot: PixCodeSessionStateSnapshot;
      // M5 ③-2 evaluation annotation (life cycle op, not migrated): v4 createSession command has been native (desktop
      // v4 UI is in use), but replayable createTask requires mcpServers/model/importedHistory
      // The load and snapshot return value (task index synchronization dependency), v4 command surface are not modeled;
      // Migration belongs to ③-3/wave 3 life cycle closure.
      if (params.v4Create === true) {
        const model = requestedSelection;
        const ack = assertV4CommandAckOk(
          "createSession",
          await options.pixcodeAgentService.sendConversationCommandV4({
            ...target,
            projectId: params.projectId ?? null,
            envelope: createHostCommandEnvelope({
              type: "createSession",
              sessionId: null,
              payload: {
                workspaceId: target.workspaceIdentity?.trim() || target.workspacePath,
                ...(params.additionalDirectories !== undefined
                  ? { additionalDirectories: params.additionalDirectories }
                  : {}),
                ...(params.permissionScope ? { permissionScope: params.permissionScope } : {}),
                config: {
                  ...(model ? { provider: model.providerId, model: model.modelId } : {}),
                  ...(model?.options?.reasoningLevel
                    ? { thought: model.options.reasoningLevel }
                    : {}),
                  ...(params.mode ? { mode: toPixCodeMode(params.mode) } : {}),
                },
                ...(mcpServers ? { mcpServers } : {}),
              },
            }),
          }),
          `workspace=${target.workspacePath}`,
        );
        const sessionId = ack.result?.type === "createSession" ? ack.result.sessionId : undefined;
        if (!sessionId) {
          throw new Error("v4 createSession accepted without sessionId result");
        }
        snapshot = await options.pixcodeAgentService.readSession({
          ...target,
          sessionId,
        });
      } else {
        snapshot = await options.pixcodeAgentService.createSession({
          ...target,
          projectId: params.projectId ?? null,
          additionalDirectories: params.additionalDirectories,
          sessionTraceId: createSessionTraceId(),
          mode: toPixCodeMode(params.mode),
          model: requestedSelection,
          thoughtLevel: requestedSelection?.options?.reasoningLevel,
          ...(params.automationId || params.deferPersistenceUntilFirstPrompt
            ? {
                // Reason for repair: automation/idle time task will sendText immediately after creating an empty session. session_input has
                // The session foreign key must allow V4 admission to uniformly persist the session master record before launching;
                // Otherwise, the first prompt after create returns successfully will stably trigger FOREIGN KEY constraint failed.
                persistence: "deferred" as const,
              }
            : {}),
          ...(params.automationId
            ? {
                titleGenerationEnabled: false,
              }
            : {}),
          // Bugfix: The replayable task facade will also start the runtime when creating a session;
          // Previously, mcpServers was lost here, resulting in inconsistent behavior between the mobile remote control path and desktop-continuous MCP.
          mcpServers,
        });
      }
      const baseMeta = await syncTaskIndexSnapshot(snapshot, null);
      const meta = await updateIndexedPresentation({
        ...baseMeta,
        ...(params.automationId ? { cronAutomationId: params.automationId } : {}),
        // Free time distribution is stamped with permanent ownership when it is created; the moon icon and subsequent system grouping ownership only look at this mark.
        ...(params.offPeakTaskId ? { offPeakTaskId: params.offPeakTaskId } : {}),
      });

      notifySyncerSession({
        taskId: meta.taskId,
        workspacePath: meta.workspacePath,
        workspaceIdentity: meta.workspaceIdentity,
      });
      emitWorkspaceConfig(target, snapshot.settings);
      // When creating a task through shared-host on the mobile phone, the desktop renderer does not have local optimistic insertion.
      // The create event must retain task_created semantics, otherwise the UI will only rearrange existing items according to ordinary meta events, and the remote control homepage will not be able to get new tasks.
      emitWorkspaceTaskListChanged(target, meta, "task_created");
      // The task creation result needs to carry the command list in the agent protocol snapshot; otherwise, the replayable first screen will be overwritten and empty.
      return {
        ...meta,
        initialSlashCommands: snapshot.slashCommands ?? EMPTY_SLASH_COMMANDS,
      };
    },

    async readBotTopicSummaries(params) {
      const target = taskTargets.get(params.taskId);
      if (target && taskKey(target) !== taskKey(params))
        throw new Error("Topic task workspace mismatch");
      const messages = await options.pixcodeAgentService.readSessionMessages({
        workspacePath: params.workspacePath,
        workspaceIdentity: params.workspaceIdentity,
        remoteSessionId: params.remoteSessionId ?? target?.remoteSessionId,
        sessionId: params.taskId,
        limit: 200,
      });
      return messages
        .flatMap(({ info, parts }) => {
          if (info.role !== "user" || info.source !== "bot_topic_context") return [];
          return [
            {
              checkpoint: String(info.metadata?.checkpoint ?? ""),
              text:
                typeof info.metadata?.displayText === "string"
                  ? info.metadata.displayText
                  : textFromParts(parts),
            },
          ];
        })
        .slice(-20);
    },

    async invalidateBotTopicInputs(params) {
      const target = getTaskTarget(params.taskId);
      if (taskKey(target) !== taskKey(params)) throw new Error("Group task workspace mismatch");
      const key = JSON.stringify([
        taskKey(params),
        params.remoteSessionId ?? target.remoteSessionId ?? null,
      ]);
      await topicAdmission.invalidate(key);
    },
    async readBotTopicExecution(params) {
      const target = getTaskTarget(params.taskId);
      if (taskKey(target) !== taskKey(params)) throw new Error("Group task workspace mismatch");
      const workspace = {
        ...params,
        remoteSessionId: params.remoteSessionId ?? target.remoteSessionId,
      };
      const snapshot = await readBotGroupRuntimeSnapshot(botAgent(workspace), {
        ...workspace,
        sessionId: params.taskId,
      });
      if (snapshot.control.stopState === "idle") return undefined;
      const execution = snapshot.control.activeWorks.find((work) => work.foregroundExecutionId);
      if (!execution?.foregroundExecutionId)
        throw new Error("Topic execution identity is unavailable");
      return {
        executionId: execution.foregroundExecutionId,
        sourceCommandId: execution.sourceCommandId,
      };
    },
    async stopBotTopicExecution(params) {
      const target = getTaskTarget(params.taskId);
      if (taskKey(target) !== taskKey(params)) throw new Error("Group task workspace mismatch");
      const workspace = {
        workspacePath: params.workspacePath,
        workspaceIdentity: params.workspaceIdentity,
        remoteSessionId: params.remoteSessionId ?? target.remoteSessionId,
      };
      const agent = botAgent(workspace);
      // Register the final state listener first and then stop it to avoid quick termination between ACK and subscription.
      const observation = new AbortController();
      const ended = waitBotGroupExecutionEnd(
        agent,
        { ...workspace, sessionId: params.taskId },
        params.executionId,
        observation.signal,
      );
      void ended.catch(() => undefined);
      try {
        const ack = await agent.sendConversationCommandV4({
          ...workspace,
          envelope: createHostCommandEnvelope({
            type: "stop",
            sessionId: params.taskId,
            payload: { expectedForegroundExecutionId: params.executionId },
          }),
        });
        assertV4CommandAckOk("stop", ack, `session=${params.taskId}`);
        await ended;
      } finally {
        observation.abort();
      }
    },

    async getBotGroupTaskBlockReason(params) {
      const target = taskTargets.get(params.taskId);
      if (target && taskKey(target) !== taskKey({ ...params, taskId: params.taskId }))
        throw new Error("Group task workspace mismatch");
      const snapshot = await readBotGroupRuntimeSnapshot(botAgent(params), {
        ...params,
        ...((params.remoteSessionId ?? target?.remoteSessionId)
          ? { remoteSessionId: params.remoteSessionId ?? target?.remoteSessionId }
          : {}),
        sessionId: params.taskId,
      });
      if (snapshot.pendingInteractions.length > 0) return "interaction";
      if (snapshot.control.phase === "running" || snapshot.control.phase === "prewarming")
        return "running";
      if (snapshot.queue.items.length > 0) return "queued";
      return null;
    },
    async cancelBotGroupInput(params) {
      const target = getTaskTarget(params.taskId);
      if (
        params.workspacePath &&
        taskKey(target) !== taskKey({ ...params, workspacePath: params.workspacePath })
      )
        throw new Error("Group task workspace mismatch");
      const workspace = {
        workspacePath: params.workspacePath ?? target.workspacePath,
        workspaceIdentity: params.workspaceIdentity ?? target.workspaceIdentity,
        ...((params.remoteSessionId ?? target.remoteSessionId)
          ? { remoteSessionId: params.remoteSessionId ?? target.remoteSessionId }
          : {}),
      };
      const snapshot = await readBotGroupRuntimeSnapshot(botAgent(workspace), {
        ...workspace,
        sessionId: target.taskId,
      });
      const item = snapshot.queue.items.find(
        (entry) => entry.sourceCommandId === params.sourceCommandId,
      );
      if (!item || item.dispatch.state !== "queued") throw new Error("Input is no longer queued");
      const source = item.botGroupSource;
      if (
        !source ||
        source.botId !== params.botId ||
        source.chatId !== params.chatId ||
        (params.actorId !== params.ownerId && source.senderId !== params.actorId)
      )
        throw new Error("Queue cancellation is not authorized");
      return botAgent(workspace).sendConversationCommandV4({
        ...workspace,
        envelope: createHostCommandEnvelope({
          type: "deleteQueueItem",
          sessionId: target.taskId,
          commandId: params.commandId,
          baseRevision: snapshot.revision,
          payload: { queueItemId: item.queueItemId },
        }),
      });
    },

    async submitBotGroupInput(params) {
      const target = getTaskTarget(params.taskId);
      if (
        params.workspacePath &&
        taskKey(target) !== taskKey({ ...params, workspacePath: params.workspacePath })
      )
        throw new Error("Group task workspace mismatch");
      const workspace = {
        workspacePath: params.workspacePath ?? target.workspacePath,
        workspaceIdentity: params.workspaceIdentity ?? target.workspaceIdentity,
        ...((params.remoteSessionId ?? target.remoteSessionId)
          ? { remoteSessionId: params.remoteSessionId ?? target.remoteSessionId }
          : {}),
      };
      const admissionKey = JSON.stringify([
        taskKey({ ...workspace, taskId: target.taskId }),
        workspace.remoteSessionId ?? null,
      ]);
      const version = topicAdmission.capture(admissionKey);
      // Reason for the bug: The task index is still there after the Host is restarted, but the CLI has not yet loaded the original session; direct admission
      // sessionNotFound will be returned. Reuse the cold recovery barrier of background subscriptions and do not rely on Desktop opening tasks.
      await readBotGroupRuntimeSnapshot(botAgent(workspace), {
        ...workspace,
        sessionId: target.taskId,
      });
      const attachments = await uploadBotGroupAttachments(
        botAgent(workspace),
        { ...workspace, sessionId: target.taskId },
        params.attachments ?? [],
      );
      // Stopping can occur during attachment upload; completion of the upload does not mean that old input is still allowed to be accepted.
      if (params.source.threadId && version !== topicAdmission.capture(admissionKey)) {
        throw new Error("Topic input was cancelled during preparation");
      }
      const envelope = createHostCommandEnvelope({
        type: "sendText",
        sessionId: target.taskId,
        commandId: params.commandId,
        clientId: formatBotInputClientId(params.source),
        payload: {
          text: params.content,
          attachments,
          requestedDelivery: params.source.threadId ? "startNow" : "queue",
          botGroupSource: params.source,
          conversationQuotes: params.conversationQuotes,
          botDeliveryTarget: {
            provider: params.source.provider,
            botId: params.source.botId,
            providerUserId: params.source.chatId,
            chatType: "group",
            ...(params.source.threadId
              ? { threadId: params.source.threadId, rootMessageId: params.source.rootMessageId }
              : {}),
          },
        },
      });
      const send = async () => {
        try {
          return await botAgent(workspace).sendConversationCommandV4({
            ...workspace,
            envelope,
          });
        } catch (error) {
          // When the ACK is lost, the same command is queried and a new ID cannot be generated to resend the input.
          const query = await botAgent(workspace)
            .queryConversationCommandsV4({
              ...workspace,
              commands: [{ sessionId: target.taskId, commandId: params.commandId }],
            })
            .catch(() => null);
          const result = query?.results[0]?.result;
          if (result && result !== "unknown") return result;
          throw error;
        }
      };
      return params.source.threadId ? topicAdmission.run(admissionKey, version, send) : send();
    },

    async sendPrompt(params): Promise<CommandAck | undefined> {
      const storedTarget = getTaskTarget(params.taskId);
      const target = {
        ...storedTarget,
        ...(params.remoteSessionId ? { remoteSessionId: params.remoteSessionId } : {}),
      };
      return sendPromptToAgent(target, {
        traceId: params.traceId,
        queryId: params.queryId,
        messageId: params.messageId,
        content: params.content,
        attachments: params.attachments,
        ...turnAttributionOf(params),
        toolDenylist: params.toolDenylist,
        botDeliveryTarget: params.botDeliveryTarget,
        clientId: params.clientId,
        clientMode: params.clientMode,
        modelSelection: params.modelSelection,
        modelExecution: params.modelExecution,
      });
    },

    async deliverSessionMessage(
      _request: SessionMessageSendRequested,
    ): Promise<SessionMessageDeliveryResult> {
      unsupported("deliverSessionMessage");
    },

    async sendSessionMessageDeliveryResult(): Promise<void> {
      unsupported("sendSessionMessageDeliveryResult");
    },

    async enqueueTaskCommand(params): Promise<PixCodeEnqueueTaskCommandResult> {
      assertCurrentOwnerRun(params, params.ownerRunId);
      const workspaceKeyValue = workspaceKey(params);
      const command: PixCodeTaskRuntimeCommand = {
        commandId: params.commandId,
        taskId: params.taskId,
        traceId: params.traceId,
        queryId: params.queryId,
        workspacePath: params.workspacePath,
        workspaceIdentity: params.workspaceIdentity,
        workspaceKey: workspaceKeyValue,
        status: "accepted",
        createdAt: Date.now(),
        updatedAt: Date.now(),
        clientId: params.clientId,
        clientLabel: params.clientLabel,
        type: "send_prompt",
        content: params.content,
        attachments: params.attachments,
        // The prompt of manual run / mobile phone replayable may enter the host command queue first;
        // If the automationId is lost here, it will be sent as normal user input during drain, and CronCreate will be exposed again.
        automationId: params.automationId,
      };
      const key = taskKey(params);
      runtimeCommands.set(key, [...(runtimeCommands.get(key) ?? []), command]);
      // After the mobile replayable host command is accepted, the front-end local drain will actively skip the hostCommand.
      // Therefore, the host needs to trigger consumption by itself when the current task is idle; desktop continuous does not call this entry and will not be affected.
      scheduleRuntimeCommandDrain(params, "enqueue");
      return { accepted: true, command };
    },

    async promoteTaskCommand(params): Promise<PixCodeEnqueueTaskCommandResult> {
      assertCurrentOwnerRun(params, params.ownerRunId);
      const key = taskKey(params);
      const commands = runtimeCommands.get(key) ?? [];
      const command = commands.find((candidate) => candidate.commandId === params.commandId);
      if (!command) {
        throw Object.assign(new Error("Task command not found."), {
          code: "OWNER_COMMAND_FAILED",
        });
      }
      if (command.status === "running") {
        return { accepted: true, command };
      }
      const nextCommand = {
        ...command,
        status: "accepted" as const,
        updatedAt: Date.now(),
      };
      runtimeCommands.set(key, [nextCommand, ...commands.filter((item) => item !== command)]);
      scheduleRuntimeCommandDrain(params, "promote");
      return { accepted: true, command: nextCommand };
    },

    async cancelTaskCommand(params): Promise<PixCodeCancelTaskCommandResult> {
      assertCurrentOwnerRun(params, params.ownerRunId);
      const key = taskKey(params);
      const commands = runtimeCommands.get(key) ?? [];
      const command = commands.find((candidate) => candidate.commandId === params.commandId);
      if (!command) {
        logger.info(undefined, "PixCode task command no longer exists when canceled", {
          commandId: params.commandId,
          taskId: params.taskId,
          workspaceIdentity: params.workspaceIdentity ?? null,
          workspaceKey: resolveWorkspaceKey(params),
          workspacePath: params.workspacePath,
        });
        return {
          canceled: true,
          commandId: params.commandId,
          reason: "not_found",
        };
      }
      if (command.status === "running") {
        logger.info(
          command.traceId,
          "PixCode task command has started running, skipping cancellation",
          {
            commandId: command.commandId,
            taskId: params.taskId,
            workspaceIdentity: params.workspaceIdentity ?? null,
            workspaceKey: resolveWorkspaceKey(params),
            workspacePath: params.workspacePath,
          },
        );
        return {
          canceled: false,
          commandId: command.commandId,
          reason: "already_running",
          status: command.status,
        };
      }
      // The source of truth for the mobile replayable queue is the host runtime command queue.
      // The delete button cannot only clear the renderer local store, otherwise the accepted command will be restored in the next snapshot.
      setRuntimeCommands(
        params,
        commands.filter((item) => item.commandId !== command.commandId),
      );
      emitRuntimeCommandSnapshotUpdated(params, command.traceId);
      logger.info(command.traceId, "PixCode task command canceled", {
        commandId: command.commandId,
        status: command.status,
        taskId: params.taskId,
        workspaceIdentity: params.workspaceIdentity ?? null,
        workspaceKey: resolveWorkspaceKey(params),
        workspacePath: params.workspacePath,
      });
      return {
        canceled: true,
        commandId: command.commandId,
        status: command.status,
      };
    },

    async stopGeneration(params): Promise<void> {
      const startedAt = Date.now();
      const target = params.workspacePath
        ? {
            taskId: params.taskId,
            workspacePath: params.workspacePath,
            workspaceIdentity: params.workspaceIdentity,
          }
        : getTaskTarget(params.taskId);
      logger.info(params.runId, "PixCode task facade stopGeneration start", {
        hasRunId: Boolean(params.runId),
        taskId: params.taskId,
        workspaceIdentity: target.workspaceIdentity ?? null,
        workspaceKey: resolveWorkspaceKey(target),
        workspacePath: target.workspacePath,
      });
      // session/stop → v4 stop command (goal-pause barrier semantics are taken over by the CLI native handler).
      const ack = await options.pixcodeAgentService.sendConversationCommandV4({
        workspacePath: target.workspacePath,
        workspaceIdentity: target.workspaceIdentity,
        envelope: createHostCommandEnvelope({
          type: "stop",
          // Topic stopping must preserve the observed execution identity; the log traceId is not a substitute for the CLI execution identity.
          payload: params.expectedForegroundExecutionId
            ? { expectedForegroundExecutionId: params.expectedForegroundExecutionId }
            : {},
          sessionId: params.taskId,
        }),
      });
      assertV4CommandAckOk("stop", ack, `session=${params.taskId}`);
      logger.info(params.runId, "PixCode task facade stopGeneration ACK", {
        durationMs: Date.now() - startedAt,
        taskId: params.taskId,
        workspaceIdentity: target.workspaceIdentity ?? null,
        workspaceKey: resolveWorkspaceKey(target),
        workspacePath: target.workspacePath,
      });
    },

    async compactSession(params) {
      // v4 compact is a CAS command (required v4 conversation revision
      // baseRevision), and the expectedRevision of this facade is the old protocol stateRevision——
      // The two sets of counters are not interchangeable; forcibly migrating the replayable side before getting v4 revision will cause false stale.
      // And v4 compact has no instructions/runtimeModel payload.
      const target = params.workspacePath
        ? {
            taskId: params.taskId,
            workspacePath: params.workspacePath,
            workspaceIdentity: params.workspaceIdentity,
          }
        : getTaskTarget(params.taskId);
      notifySyncerSession(target);
      if (params.inputId) {
        activePromptInputIds.set(taskKey(target), params.inputId);
      }
      try {
        const result = await options.pixcodeAgentService.compactSession({
          workspacePath: target.workspacePath,
          workspaceIdentity: target.workspaceIdentity,
          sessionId: params.taskId,
          inputId: params.inputId,
          instructions: params.instructions,
          expectedRevision: params.expectedRevision,
        });
        if (result.compact?.state === "accepted") {
          return result;
        }
        const meta = await syncTaskIndexSnapshot(result.snapshot);
        // Compact convergence is state synchronization and does not involve ownership; the default task_meta_changed will trigger global membership re-pull.
        emitWorkspaceTaskListChanged(target, meta, "task_status_changed");
        activePromptInputIds.delete(taskKey(target));
        return result;
      } catch (error) {
        activePromptInputIds.delete(taskKey(target));
        throw error;
      }
    },

    async goalSession(params) {
      // v4 sendGoalCommand only covers set semantics (text original text),
      // The action=resume/clear/replace/status of this facade relies on the structured action surface of the old op.
      // (ResumeGoal on the v4 side is a CAS command, and the revision counter issue is the same as compactSession).
      // Transition destination = replayable v4 read path closure, the same batch as compactSession.
      const startedAt = Date.now();
      const target = params.workspacePath
        ? {
            taskId: params.taskId,
            workspacePath: params.workspacePath,
            workspaceIdentity: params.workspaceIdentity,
          }
        : getTaskTarget(params.taskId);
      notifySyncerSession(target);
      const mayStartContinuation =
        params.action === "set" || params.action === "replace" || params.action === "resume";
      if (mayStartContinuation) {
        // goal resume may also start a new round of model output and cannot inherit the previous round of live-only tools.
        clearLiveToolProjection(target);
        clearStreamingToolInputCache(target);
      }
      if (params.inputId && mayStartContinuation) {
        activePromptInputIds.set(taskKey(target), params.inputId);
      }
      logger.info(params.inputId, "[pixcode-task-service] goalSession start", {
        action: params.action,
        hasObjective: Boolean(params.objective?.trim()),
        mayStartContinuation,
        taskId: params.taskId,
        workspaceIdentity: target.workspaceIdentity,
        workspacePath: target.workspacePath,
      });
      const result = await options.pixcodeAgentService.goalSession({
        workspacePath: target.workspacePath,
        workspaceIdentity: target.workspaceIdentity,
        sessionId: params.taskId,
        inputId: params.inputId,
        action: params.action,
        objective: params.objective,
        expectedRevision: params.expectedRevision,
      });
      logger.info(params.inputId, "[pixcode-task-service] goalSession agent return", {
        action: params.action,
        durationMs: Date.now() - startedAt,
        responseLength: result.response?.length ?? 0,
        startedTurn: result.startedTurn,
        status: result.snapshot.session.status,
        taskId: params.taskId,
        workspaceIdentity: target.workspaceIdentity,
        workspacePath: target.workspacePath,
      });
      const syncStartedAt = Date.now();
      const meta = await syncTaskIndexSnapshot(result.snapshot);
      // The snapshot convergence after the goal action is also state synchronization, does not involve ownership, and avoids global membership re-pull.
      emitWorkspaceTaskListChanged(target, meta, "task_status_changed");
      logger.info(
        params.inputId,
        "[pixcode-task-service] goalSession task index synchronization completed",
        {
          action: params.action,
          durationMs: Date.now() - startedAt,
          startedTurn: result.startedTurn,
          status: result.snapshot.session.status,
          syncDurationMs: Date.now() - syncStartedAt,
          taskId: params.taskId,
          workspaceIdentity: target.workspaceIdentity,
          workspacePath: target.workspacePath,
        },
      );
      if (!mayStartContinuation || result.snapshot.session.status !== "running") {
        activePromptInputIds.delete(taskKey(target));
      }
      return result;
    },

    async respondPermission(params): Promise<boolean> {
      const target = params.workspacePath
        ? {
            taskId: params.taskId,
            workspacePath: params.workspacePath,
            workspaceIdentity: params.workspaceIdentity,
          }
        : getTaskTarget(params.taskId);
      // permission receipt convergence v4 resolveInteraction.
      // interactionId ≡ business requestId (CLI interaction-broker homologous registration); optionId consists of
      // CLI side buildProtocolPermissionOptions accurately reflects response (allow_project's
      // permissionUpdates persistence rules are not lost, see interaction-broker v4AnswerToPermissionResponse).
      const ack = await options.pixcodeAgentService.sendConversationCommandV4({
        workspacePath: target.workspacePath,
        workspaceIdentity: target.workspaceIdentity,
        envelope: createHostCommandEnvelope({
          type: "resolveInteraction",
          payload: {
            interactionId: params.requestId,
            answer: { optionId: params.optionId },
          },
          sessionId: params.taskId,
        }),
      });
      assertV4CommandAckOk("resolveInteraction", ack, `permission ${params.requestId}`);
      return true;
    },

    async respondElicitation(params): Promise<boolean> {
      const target = params.workspacePath
        ? {
            taskId: params.taskId,
            workspacePath: params.workspacePath,
            workspaceIdentity: params.workspaceIdentity,
          }
        : getTaskTarget(params.taskId);
      // AskUserQuestion/plan-approval receipt convergence v4 resolveInteraction.
      // answer.action/content is an additive extension (multi-question answers/annotations are losslessly carried, CLI side
      // interaction-broker gives priority to accurate mapping by action, and falls back to the optionId/freeText compatible path by default).
      const ack = await options.pixcodeAgentService.sendConversationCommandV4({
        workspacePath: target.workspacePath,
        workspaceIdentity: target.workspaceIdentity,
        envelope: createHostCommandEnvelope({
          type: "resolveInteraction",
          payload: {
            interactionId: params.requestId,
            answer: {
              action: params.action,
              ...(params.content ? { content: params.content } : {}),
            },
          },
          sessionId: params.taskId,
        }),
      });
      assertV4CommandAckOk("resolveInteraction", ack, `elicitation ${params.requestId}`);
      if (params.clientMode === "web-remote-replayable") {
        // Semantic fidelity (original web-remote-replayable branch of agentService.respondUserInput):
        // After the mobile phone remote control responds, the desktop/other observer needs to explicitly respond to the event to clear the pop-up window with the same requestId;
        // The v4 command path no longer passes through the old respondUserInput, where the same event is re-invested locally by the adapter.
        emitTaskEvent(
          target,
          userInputResponseToElicitationStreamEvent(params.taskId, params.requestId, {
            action: params.action,
            content: params.content,
          }),
        );
      }
      return true;
    },

    async resumeTask(params): Promise<PixCodeTaskMeta> {
      // v4 side resume has gone subscribe cold recovery hook
      // (CLI cold-resume), but replayable resumeTask also assumes model/thoughtLevel backfilling with
      // snapshot→task index returns the text index to the source, and the old resumeSession op is retained until the end of the v4 life cycle.
      const explicitModel = params.model?.trim();
      const explicitThoughtLevel = params.thoughtLevel?.trim();
      const indexHints =
        explicitModel && explicitThoughtLevel
          ? {}
          : await resolveTaskIndexResumeHints(params, "resume_task");
      const model = explicitModel || indexHints.model;
      const thoughtLevel = explicitThoughtLevel || indexHints.thoughtLevel;
      const restored = await resumeSnapshotOrLegacy({
        taskId: params.taskId,
        workspacePath: params.workspacePath,
        workspaceIdentity: params.workspaceIdentity,
        model,
        thoughtLevel,
        mcpServers: params.mcpServers,
        additionalDirectories: params.additionalDirectories,
      });
      if (restored.kind === "legacy") {
        const meta = await updateIndexedPresentation({
          ...restored.snapshot.meta,
          ...(params.automationId ? { cronAutomationId: params.automationId } : {}),
          // D48: The pre-management session is rewritten when the session is idle and resumed; double insurance in addition to backfill.
          ...(params.offPeakTaskId ? { offPeakTaskId: params.offPeakTaskId } : {}),
        });
        // Open/resume tasks are snapshot convergence, do not involve ownership, and have the same semantics as resumeSession broadcast.
        emitWorkspaceTaskListChanged(params, meta, "task_status_changed");
        return meta;
      }
      const snapshot = restored.snapshot;
      emitWorkspaceConfig(params, snapshot.settings);
      const snapshotMeta = await syncTaskIndexSnapshot(snapshot);
      const meta =
        params.automationId || params.offPeakTaskId
          ? await updateIndexedPresentation({
              ...snapshotMeta,
              ...(params.automationId ? { cronAutomationId: params.automationId } : {}),
              // When continuing to run, write the idle time ownership mark.
              ...(params.offPeakTaskId ? { offPeakTaskId: params.offPeakTaskId } : {}),
            })
          : snapshotMeta;
      notifySyncerSession({
        taskId: meta.taskId,
        workspacePath: meta.workspacePath,
        workspaceIdentity: meta.workspaceIdentity,
      });
      return meta;
    },

    async listTasks(params): Promise<PixCodeTaskMeta[]> {
      const tasks = await taskIndexRepo.listTaskMetas({
        workspacePath: params.workspacePath,
        workspaceIdentity: params.workspaceIdentity,
        provider: GLM_PROVIDER,
        pinned: false,
        archived: false,
      });
      return tasks.map(rememberIndexedTaskMeta);
    },

    async listPinnedTaskIds(): Promise<string[]> {
      const tasks = await taskIndexRepo.listTaskMetas({
        provider: GLM_PROVIDER,
        pinned: true,
        archived: false,
      });
      return tasks.map((task) => task.taskId);
    },

    async listPinnedTasks(params): Promise<PixCodeTaskMeta[]> {
      const tasks = await taskIndexRepo.listTaskMetas({
        workspacePath: params.workspacePath,
        workspaceIdentity: params.workspaceIdentity,
        provider: GLM_PROVIDER,
        pinned: true,
        archived: false,
      });
      return tasks.map(rememberIndexedTaskMeta);
    },

    async listDeletedTaskIds(params): Promise<string[]> {
      return taskIndexRepo.listDeletedTaskIds({
        workspacePath: params.workspacePath,
        workspaceIdentity: params.workspaceIdentity,
        provider: GLM_PROVIDER,
      });
    },

    async listActiveTaskIds(params): Promise<string[]> {
      const key = workspaceKey(params);
      return taskIndexSyncer
        .activeTaskRefs()
        .filter((ref) => workspaceKey(ref) === key)
        .map((ref) => ref.taskId);
    },

    async listPermanentlyDeletedTaskIds(params) {
      return taskIndexRepo.listPermanentlyDeletedTaskIds(params);
    },

    // Global search and explicit scopes queries for Controllers are retained; the project sidebar no longer maintains a mirror of the old remote list.
    async listTaskList(params: PixCodeTaskListQuery): Promise<PixCodeTaskListResult> {
      const result = await taskIndexRepo.queryTaskList({
        ...params,
        provider: GLM_PROVIDER,
      });
      return {
        ...result,
        items: result.items.map(rememberIndexedTaskMeta),
      };
    },

    async listArchivedTasks(params): Promise<PixCodeTaskMeta[]> {
      const tasks = await taskIndexRepo.listTaskMetas({
        workspacePath: params.workspacePath,
        workspaceIdentity: params.workspaceIdentity,
        provider: GLM_PROVIDER,
        archived: true,
      });
      return tasks.map(rememberIndexedTaskMeta);
    },

    async getTaskSnapshot(params): Promise<PixCodeTaskSnapshot | null> {
      const startedAt = Date.now();
      const resumeStartedAt = Date.now();
      const explicitModel = params.model?.trim();
      const explicitThoughtLevel = params.thoughtLevel?.trim();
      const shouldBackfillTaskIndexResumeHints =
        params.clientMode === "web-remote-replayable" &&
        params.resumeModelPolicy !== "ui-resolved-only" &&
        (!explicitModel || !explicitThoughtLevel);
      const indexHints = shouldBackfillTaskIndexResumeHints
        ? await resolveTaskIndexResumeHints(params, "replayable_snapshot")
        : {};
      const model = explicitModel || indexHints.model;
      const thoughtLevel = explicitThoughtLevel || indexHints.thoughtLevel;
      const restored = await resumeSnapshotOrLegacy({
        taskId: params.taskId,
        workspacePath: params.workspacePath,
        workspaceIdentity: params.workspaceIdentity,
        // The replayable first screen snapshot of the mobile phone will be read before the subsequent resumeTask.
        // Here, the historical model and thoughtLevel parsed by task meta must be passed into session/resume.
        // Avoid cold recovery from polluting the context window and thinking intensity with the workspace/draft default configuration.
        model,
        thoughtLevel,
      });
      const resumeDurationMs = Date.now() - resumeStartedAt;
      if (restored.kind === "legacy") {
        const limitStartedAt = Date.now();
        const legacySnapshot = limitTaskSnapshotMessages(restored.snapshot, params.messageLimit);
        const limitDurationMs = Date.now() - limitStartedAt;
        const indexStartedAt = Date.now();
        const indexedMeta = (await taskIndexRepo.getTaskMeta(params)) ?? legacySnapshot.meta;
        const indexDurationMs = Date.now() - indexStartedAt;
        logger.info(undefined, "[pixcode-task-service] Historical snapshot reading completed", {
          clientMode: params.clientMode ?? "unknown",
          durationMs: Date.now() - startedAt,
          indexDurationMs,
          limitDurationMs,
          messageLimit: params.messageLimit ?? null,
          resumeDurationMs,
          snapshotKind: "legacy",
          stats: getTaskSnapshotMessageDiagnostics(legacySnapshot),
          taskId: params.taskId,
          workspaceIdentity: params.workspaceIdentity ?? null,
          workspacePath: params.workspacePath,
        });
        return { ...legacySnapshot, meta: indexedMeta };
      }
      const snapshot = restored.snapshot;
      const projectionStartedAt = Date.now();
      const pixcodeSnapshot = limitTaskSnapshotMessages(
        snapshotToPixCode(snapshot, {
          includeEmptyPendingElicitations: params.clientMode === "web-remote-replayable",
        }),
        params.messageLimit,
      );
      const projectionDurationMs = Date.now() - projectionStartedAt;
      // Restore facts from CLI first, then add model/depth of thinking/text; snapshots no longer deduce persistent state.
      const indexStartedAt = Date.now();
      const indexedMeta = await syncTaskIndexSnapshot(snapshot);
      const indexDurationMs = Date.now() - indexStartedAt;
      logger.info(undefined, "[pixcode-task-service] Historical snapshot reading completed", {
        clientMode: params.clientMode ?? "unknown",
        durationMs: Date.now() - startedAt,
        indexDurationMs,
        messageLimit: params.messageLimit ?? null,
        projectionDurationMs,
        resumeDurationMs,
        snapshotKind: "session",
        stats: getTaskSnapshotMessageDiagnostics(pixcodeSnapshot),
        taskId: params.taskId,
        workspaceIdentity: params.workspaceIdentity ?? null,
        workspacePath: params.workspacePath,
      });
      return { ...pixcodeSnapshot, meta: indexedMeta };
    },

    async getTaskSnapshotWithEtag(params) {
      const startedAt = Date.now();
      const snapshot = await service.getTaskSnapshot(params);
      if (!snapshot) {
        logger.info(undefined, "[pixcode-task-service] Historical snapshot ETag read is empty", {
          clientMode: params.clientMode ?? "unknown",
          durationMs: Date.now() - startedAt,
          messageLimit: params.messageLimit ?? null,
          taskId: params.taskId,
          workspaceIdentity: params.workspaceIdentity ?? null,
          workspacePath: params.workspacePath,
        });
        return { snapshot: null };
      }
      const etagStartedAt = Date.now();
      const etag = createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");
      const etagDurationMs = Date.now() - etagStartedAt;
      if (params.ifNoneMatch && params.ifNoneMatch === etag) {
        logger.info(undefined, "[pixcode-task-service] Historical snapshot ETag hit cache", {
          clientMode: params.clientMode ?? "unknown",
          durationMs: Date.now() - startedAt,
          etagDurationMs,
          messageLimit: params.messageLimit ?? null,
          stats: getTaskSnapshotMessageDiagnostics(snapshot),
          taskId: params.taskId,
          workspaceIdentity: params.workspaceIdentity ?? null,
          workspacePath: params.workspacePath,
        });
        return { snapshot: null, etag, notModified: true };
      }
      logger.info(
        undefined,
        "[pixcode-task-service] Historical snapshot ETag generation completed",
        {
          clientMode: params.clientMode ?? "unknown",
          durationMs: Date.now() - startedAt,
          etagDurationMs,
          messageLimit: params.messageLimit ?? null,
          stats: getTaskSnapshotMessageDiagnostics(snapshot),
          taskId: params.taskId,
          workspaceIdentity: params.workspaceIdentity ?? null,
          workspacePath: params.workspacePath,
        },
      );
      return { snapshot, etag };
    },

    async getTaskSnapshotBody(): Promise<PixCodeTaskSnapshotBody | null> {
      return null;
    },

    async getTaskSnapshotRef(): Promise<PixCodeTaskSnapshotRefContent | null> {
      return null;
    },

    async getTaskSnapshotToolCallsSlice(): Promise<PixCodeTaskSnapshotToolCallsSlice | null> {
      return null;
    },

    async getTaskMeta(params): Promise<PixCodeTaskMeta | null> {
      const meta = await taskIndexRepo.getTaskMeta(params);
      return meta ? rememberIndexedTaskMeta(meta) : null;
    },

    async getTaskConfigOptions(params): Promise<PixCodeConfigOption[]> {
      const snapshot = await resumeSnapshot(getTaskTarget(params.taskId));
      return settingsToConfigOptions(snapshot.settings);
    },

    async getTaskModelSelection(params): Promise<ModelSelection | null> {
      const target = getTaskTarget(params.taskId);
      const snapshot = await options.pixcodeAgentService.readSession({
        workspacePath: target.workspacePath,
        workspaceIdentity: target.workspaceIdentity,
        sessionId: params.taskId,
      });
      return snapshot.settings.model.current ?? null;
    },

    async setAssistantMessageFeedback(params): Promise<PixCodeSessionFile> {
      const snapshot = await service.getTaskSnapshot(params);
      if (!snapshot) {
        unsupported("setAssistantMessageFeedback");
      }
      const assistantMessages = snapshot.messages.filter((message) => message.role === "assistant");
      const targetMessage = assistantMessages[params.turnIndex];
      if (targetMessage) {
        targetMessage.feedback = params.feedback as PixCodeAssistantMessageFeedback | undefined;
      }
      return snapshot;
    },

    async syncTaskSessionBinding(): Promise<PixCodeSyncTaskSessionBindingResult> {
      unsupported("syncTaskSessionBinding");
    },

    async switchAgent(): Promise<PixCodeSwitchAgentResult> {
      unsupported("switchAgent");
    },

    async scanImportableClaudeSessions(params: {
      workspacePath?: string;
      workspaceIdentity?: string;
      modifiedSince?: number;
      limit?: number;
    }): Promise<PixCodeImportableSessionCandidate[]> {
      // legacy ACP After offline scanImportableClaudeSessions It is left as an empty pile and cannot be scanned by the migration wizard. ~/.claude/projects.
      // workspaceIdentity only affects the imported directory, and the scan is still filtered by cwd and optional workspacePath in jsonl.
      void params.workspaceIdentity;
      return claudeNativeSessionImportRepo.scanImportableSessions({
        workspacePath: params.workspacePath,
        modifiedSince: params.modifiedSince,
        limit: params.limit,
      });
    },

    async importClaudeSessions(params: {
      workspacePath?: string;
      workspaceIdentity?: string;
      sessionIds: string[];
    }): Promise<PixCodeImportSessionsResult> {
      return importClaudeNativeSessions({
        taskIndexRepo,
        workspacePath: params.workspacePath,
        workspaceIdentity: params.workspaceIdentity,
        sessionIds: params.sessionIds,
        createImportedSession: async (source) => {
          const targetWorkspaceIdentity = params.workspacePath
            ? params.workspaceIdentity
            : undefined;
          const snapshot = await options.pixcodeAgentService.createSession({
            workspacePath: source.workspacePath,
            workspaceIdentity: targetWorkspaceIdentity,
            // An explicit re-import results in a new CLI session and cannot overwrite records of deleted or continued conversations with the source hash.
            sessionTraceId: createSessionTraceId(),
            persistence: "immediate",
            importedHistory: {
              source: "claudeCode",
              title: source.title,
              createdAt: source.createdAt,
              updatedAt: source.updatedAt,
              messages: source.messages.map((message) => ({
                role: message.role,
                content: message.content,
                timestamp: message.timestamp,
              })),
            },
          });
          const meta = await syncTaskIndexSnapshot(snapshot);
          // The imported task must be a real PixCode session so that setModel/sendPrompt can continue to hit the runtime.
          // At the same time, the migrationSource is retained to prevent the task list from treating the Claude Code migration history as a new local session.
          return updateIndexedPresentation({ ...meta, migrationSource: "claudeCode" });
        },
        onTaskImported: (meta) => {
          rememberIndexedTaskMeta(meta);
          emitWorkspaceTaskListChanged(
            {
              workspacePath: meta.workspacePath,
              workspaceIdentity: meta.workspaceIdentity,
              taskId: meta.taskId,
            },
            meta,
            // Imports inherit the old semantics of task_meta_changed.
            "task_meta_changed",
          );
        },
      });
    },

    async setMode(params): Promise<void> {
      // session/setMode → v4 switchCollaborationMode(CAS, revision convergence see
      // sendHostCasCommandV4). v4 handler does not send old state.updated, the observer is consistent with the desktop
      // The v4 toolbar switches to the same batch (the read path is closed by the v4 store); the initiator resumeSnapshot fidelity from below.
      const target = getTaskTarget(params.taskId);
      await switchCollaborationModeViaProtocol(target, toPixCodeMode(params.mode) ?? "build");
      const snapshot = await resumeSnapshot(target);
      await syncTaskIndexSnapshot(snapshot);
    },

    async setConfigOption(params): Promise<PixCodeConfigOption[]> {
      const target = getTaskTarget(params.taskId);
      if (params.configId === MODEL_CONFIG_ID) {
        return service.setModel({
          taskId: params.taskId,
          traceId: params.traceId,
          modelSelection: parseModelPickerValue(params.value),
        });
      }
      if (params.configId === THOUGHT_LEVEL_CONFIG_ID) {
        // session/setThoughtLevel → v4 switchModelConfig (v4 has no independent thinking depth command,
        // thought field carries; provider/model takes the current session selection, the same command surface as the desktop v4 toolbar).
        // The same as provider and model, without involving runtimeModel (provider credentials) resolution - this is exactly
        // The reason why setModel cannot be migrated yet (see setModel annotation below).
        const current = await options.pixcodeAgentService.readSession({
          workspacePath: target.workspacePath,
          workspaceIdentity: target.workspaceIdentity,
          sessionId: params.taskId,
        });
        const model = current.settings.model.current;
        // Unbound sessions can be viewed, but Provider/Model cannot be guessed by switching gears alone.
        if (!model) throw new Error("Select a model before setting the reasoning level.");
        await sendConfigCasCommandV4(
          target,
          "switchModelConfig",
          {
            provider: model.providerId,
            model: model.modelId,
            thought: params.value,
          },
          `session=${params.taskId} thought=${params.value}`,
        );
      } else if (params.configId === MODE_CONFIG_ID) {
        await switchCollaborationModeViaProtocol(
          target,
          toPixCodeMode(params.value as PixCodeTaskMode) ?? "build",
        );
      }
      const snapshot = await resumeSnapshot(target);
      await syncTaskIndexSnapshot(snapshot);
      return settingsToConfigOptions(snapshot.settings);
    },

    async setModel(params): Promise<PixCodeConfigOption[]> {
      // The replayable facade still relies on the Session returned by the legacy op
      // Snapshot; model execution fact has converged to target Worker Registry, Host only sends Selection.
      // Transition destination = task facade native consumption V4 config projection and revision.
      const target = getTaskTarget(params.taskId);
      await options.pixcodeAgentService.setModel({
        workspacePath: target.workspacePath,
        workspaceIdentity: target.workspaceIdentity,
        sessionId: params.taskId,
        // The modelId of the replayable/legacy facade may be just the UI running model name (such as gpt-5.5).
        // When multiple custom providers have the same name, only the structured ModelSelection passed in by the UI can be trusted.
        model: params.modelSelection,
      });
      const snapshot = await resumeSnapshot(target);
      await syncTaskIndexSnapshot(snapshot);
      return settingsToConfigOptions(snapshot.settings);
    },

    async setAutomationSessionConfig(params): Promise<PixCodeConfigOption[]> {
      const target = getTaskTarget(params.taskId);
      const model = params.modelSelection;
      const thoughtLevel = params.thoughtLevel?.trim() ?? "";
      // In the past, automation used legacy session/setModel first and then V4 Think. If the target model
      // With the same default Think, the second step will be a noop and does not produce ModelSelected, causing the runtime to be switched but
      // conversation projection still shows the old model. Here, a V4 command is used to atomically update the runtime and projection.
      await sendConfigCasCommandV4(
        target,
        "switchModelConfig",
        {
          provider: model.providerId,
          model: model.modelId,
          thought: thoughtLevel,
        },
        `automation session=${params.taskId} model=${model.providerId}/${model.modelId} thought=${thoughtLevel}`,
      );
      if (thoughtLevel) {
        // Cross-model switchModelConfig will first use the default Think of the target model to avoid misuse of the source model gear.
        // The thought of automation has been verified by the create/edit form according to the target model, and can be used after the model event is landed.
        // Then use the same model command to explicitly converge; when the default value is the same, noop is used, and when the non-default value is used, the second config delta is issued.
        await sendConfigCasCommandV4(
          target,
          "switchModelConfig",
          {
            provider: model.providerId,
            model: model.modelId,
            thought: thoughtLevel,
          },
          `automation session=${params.taskId} thought=${thoughtLevel}`,
        );
      }
      if (params.mode?.trim()) {
        await switchCollaborationModeViaProtocol(target, toPixCodeMode(params.mode) ?? "build");
      }
      const snapshot = await resumeSnapshot(target);
      await syncTaskIndexSnapshot(snapshot);
      return settingsToConfigOptions(snapshot.settings);
    },

    async getWorkspaceProviderConfigFile(params) {
      return {
        provider: GLM_PROVIDER,
        path: params.workspacePath,
        exists: false,
      };
    },

    async getTaskNativeSessionLogFile() {
      const path = resolvePixCodeAgentCurrentLogFilePath();
      // Returns the structured log JSONL of PixCode Agent; the sessionId in the log line is used to troubleshoot by current task.
      return { provider: GLM_PROVIDER, path, exists: existsSync(path) };
    },

    async getModelTrajectory(params) {
      // PixCode Agent treats taskId as sessionId and writes it to model-io (see other sessionId: params.taskId usage in this document).
      // Here, the model call trace of the task is restored according to sessionId for visualization in the UI sidebar.
      const trajectory = await readModelTrajectory(params.taskId, params.limit);
      logger.info(
        `[PixCodeTaskService] getModelTrajectory taskId=${params.taskId} records=${trajectory.records.length} files=${trajectory.sourceFiles.length} truncated=${trajectory.truncated}`,
      );
      return trajectory;
    },

    async getTaskTokenUsage(params): Promise<PixCodeTaskTokenUsageResult> {
      // The summary panel needs to display the cumulative model consumption of the task, and the context window of usage_update cannot be reused.
      // Here, the model_usage aggregation of agent SQLite is read through PixCode Protocol to maintain the same source of truth for the desktop and remote control.
      return options.pixcodeAgentService.getTaskTokenUsage({
        workspacePath: params.workspacePath,
        workspaceIdentity: params.workspaceIdentity,
        sessionId: params.taskId,
      });
    },

    async getTaskSessionFilePath(params) {
      return {
        path: `${params.workspacePath}/${params.taskId}.pixcode-session`,
        exists: false,
      };
    },

    async restartWorkspaceProcess(params): Promise<void> {
      await options.pixcodeAgentService.disposeWorkspace(normalizeWorkspaceParams(params));
    },

    async previewArchivedTaskDeletion(params) {
      const preview = options.pixcodeAgentService.previewSessionDeletion;
      if (!preview) throw new Error("session-data.unavailable");
      const archived = await taskIndexRepo.isTaskArchived(params);
      const result = await preview({
        sessionId: params.taskId,
        workspace: normalizeWorkspaceParams(params),
      });
      if (!archived && !result.completed && !result.incomplete)
        return { ...result, blockedReason: "not-archived" as const };
      return result;
    },

    async previewArchivedTaskDeletions({ tasks }) {
      const preview = options.pixcodeAgentService.previewSessionDeletions;
      if (!preview) throw new Error("session-data.unavailable");
      if (!tasks.length) return { results: [] };
      const archived = await Promise.all(tasks.map((task) => taskIndexRepo.isTaskArchived(task)));
      const { results } = await preview({
        items: tasks.map((task) => ({
          sessionId: task.taskId,
          workspace: normalizeWorkspaceParams(task),
        })),
      });
      // The determination of not being archived is consistent with the single-item pre-check: deletions that have been deleted or completed continued deletions are not affected by the archiving status.
      return {
        results: results.map((result, index) =>
          "preview" in result &&
          !archived[index] &&
          !result.preview.completed &&
          !result.preview.incomplete
            ? { preview: { ...result.preview, blockedReason: "not-archived" as const } }
            : result,
        ),
      };
    },

    async permanentlyDeleteArchivedTask(params) {
      const execute = options.pixcodeAgentService.executeSessionDeletion;
      if (!execute) throw new Error("session-data.unavailable");
      if (!(await taskIndexRepo.reservePermanentDeletion(params)))
        return {
          sessionId: params.taskId,
          status: "blocked" as const,
          sessionIds: [],
          retainedArtifacts: 0,
          reason: "not-archived",
        };
      // Preserve admission when a response is lost; retry querying the CLI for persistent results for the same identity, and do not treat unknown results as a resumable session.
      const result = await execute({
        sessionId: params.taskId,
        workspace: normalizeWorkspaceParams(params),
        revision: params.revision,
        operationId: params.operationId,
      });
      if (result.status === "deleted") {
        await taskIndexRepo.completePermanentDeletion(params, result.sessionIds);
        emitWorkspaceTaskListChanged(params, undefined, "task_deleted");
      } else if (result.status === "blocked") await taskIndexRepo.releasePermanentDeletion(params);
      return result;
    },

    async deleteTask(params): Promise<void> {
      await taskIndexSyncer.mutateSessionFacts(
        { ...params, sessionId: params.taskId },
        { type: "delete" },
      );
    },

    async deleteArchivedTask(params): Promise<boolean> {
      const meta = await taskIndexRepo.deleteArchivedTask(params);
      if (!meta) return false;
      await taskIndexSyncer.mutateSessionFacts(
        { ...params, sessionId: params.taskId },
        { type: "delete" },
      );
      emitWorkspaceTaskListChanged(params, meta, "task_deleted");
      return true;
    },

    async deleteArchivedTasks(params): Promise<PixCodeArchivedTaskDeletionResult> {
      const result: PixCodeArchivedTaskDeletionResult = {
        deletedTaskIds: [],
        skippedTaskIds: [],
        failedTaskIds: [],
      };
      const taskIds = [...new Set(params.taskIds)];
      if (taskIds.length === 0) return result;
      const startedAt = Date.now();
      for (const taskId of taskIds) {
        const target = {
          workspacePath: params.workspacePath,
          workspaceIdentity: params.workspaceIdentity,
          taskId,
        };
        try {
          // Preserve itemized transactions and archive guard: A failure cannot roll back other successful items, nor can failed items be hidden in advance.
          const meta = await taskIndexRepo.deleteArchivedTask(target);
          if (!meta) {
            result.skippedTaskIds.push(taskId);
            continue;
          }
          await taskIndexSyncer.mutateSessionFacts(
            { ...target, sessionId: taskId },
            { type: "delete" },
          );
          result.deletedTaskIds.push(taskId);
        } catch (error) {
          result.failedTaskIds.push(taskId);
          logger.warn(undefined, "[ArchivedTaskDeletion] Batch target deletion failed", {
            ...target,
            error,
          });
        }
      }
      if (result.deletedTaskIds.length > 0) {
        // Root cause: cyclically calling a single interface will broadcast each item one by one, driving the Host and UI to reread in full.
        // After the batch is completed, only one workspace event is sent, which still causes all observers to replace deleted membership, preventing task resurgence.
        emitWorkspaceTaskListChanged(params, undefined, "task_deleted");
      }
      logger.info(undefined, "[ArchivedTaskDeletion] batch completed", {
        workspaceKey: resolveWorkspaceKey(params),
        requested: taskIds.length,
        deleted: result.deletedTaskIds.length,
        skipped: result.skippedTaskIds.length,
        failed: result.failedTaskIds.length,
        durationMs: Date.now() - startedAt,
      });
      return result;
    },

    async renameTask(params): Promise<PixCodeTaskMeta> {
      const meta = await taskIndexSyncer.mutateSessionFacts(
        { ...params, sessionId: params.taskId },
        { type: "rename", title: params.title },
      );
      if (!meta) throw new Error("task.not-found");
      return meta;
    },

    async setTaskPinned(params): Promise<PixCodeTaskMeta> {
      const meta = await updateIndexedTaskState(params, {
        pinned: params.pinned,
      });
      emitWorkspaceTaskListChanged(params, meta, params.pinned ? "task_pinned" : "task_unpinned");
      return meta;
    },

    async setTaskUnread(params): Promise<PixCodeTaskMeta> {
      if (!params.unread && typeof params.expectedUnreadAt === "number") {
        const result = await taskIndexRepo.clearTaskUnreadIfMatches({
          taskId: params.taskId,
          workspacePath: params.workspacePath,
          workspaceIdentity: params.workspaceIdentity,
          expectedUnreadAt: params.expectedUnreadAt,
        });
        // Bug reason: Old phone clicks may arrive later than the new final unread state. When CAS misses, the current meta must be
        // Broadcast out for renderer to reconcile. You cannot optimistically clear it first and then leave the renderer-only read state.
        if (result.cleared) {
          emitWorkspaceTaskListChanged(params, result.meta, "task_meta_changed");
        }
        return result.meta;
      }

      const unreadAt = params.unread ? Date.now() : undefined;
      const meta = await updateIndexedTaskState(params, { unreadAt });
      // Bug reason: The repository may advance unreadAt to avoid collision with the same millisecond CAS version;
      // The final persistent value must be broadcast to the renderer for reconciliation, otherwise subsequent snapshots will continue to expose the old marker.
      // The unread attribute is not carried in tasks-index and sessions-index, and task_meta_changed must be used to trigger membership re-pull.
      emitWorkspaceTaskListChanged(params, meta, "task_meta_changed");
      return meta;
    },

    async archiveTask(params): Promise<PixCodeTaskMeta> {
      const meta = await updateIndexedTaskState(params, { archived: true });
      emitWorkspaceTaskListChanged(params, meta, "task_archived");
      return meta;
    },

    async unarchiveTask(params): Promise<PixCodeTaskMeta> {
      const meta = await updateIndexedTaskState(params, { archived: false });
      emitWorkspaceTaskListChanged(params, meta, "task_unarchived");
      return meta;
    },

    async branchTaskFromPrompt(): Promise<PixCodeTaskCreateResult> {
      unsupported("branchTaskFromPrompt");
    },

    onDynamicStreamEvent(taskId: string): Event<PixCodeStreamEvent> {
      return getGlobalTaskEmitter(taskId).event;
    },

    onDynamicTaskTerminalOutcome(taskId: string): Event<PixCodeTaskTerminalOutcome> {
      // Merge migration: V4 syncer only exposes the normalized final state kind and no longer carries the old protocol event payload.
      // Automation only needs to stabilize the closing results, so completed/failed is mapped here as a public outcome.
      return (listener) =>
        taskIndexSyncer.onSessionTerminalEvent((terminal) => {
          if (terminal.target.sessionId !== taskId) {
            return;
          }
          const target = {
            taskId,
            workspacePath: terminal.target.workspacePath,
            workspaceIdentity: terminal.target.workspaceIdentity,
          };
          const inputId = activePromptInputIds.get(taskKey(target));
          listener({
            taskId,
            ...(inputId ? { inputId } : {}),
            outcome: terminal.kind === "turn.failed" ? "failed" : "succeeded",
          });
        });
    },

    onDynamicTaskReady(taskId: string): Event<PixCodeTaskReadyOutcome> {
      return (listener) =>
        taskIndexSyncer.onSessionReadyEvent((ready) => {
          if (ready.target.sessionId !== taskId) {
            return;
          }
          listener({ taskId, reason: ready.reason });
        });
    },

    onDynamicTaskEvent(params): Event<PixCodeStreamEvent> {
      const target = {
        taskId: params.taskId,
        workspacePath: params.workspacePath,
        workspaceIdentity: params.workspaceIdentity,
      };
      rememberTaskTarget(target);
      return (listener) => {
        const localDisposable = getTaskEmitter(target).event(listener);
        if (legacySnapshotTaskKeys.has(taskKey(target))) {
          // Bugfix: legacy ACP task does not have pixcode-cli sqlite session, and can only be used as read-only history after recovery.
          // If you continue to establish desktop-continuous/replayable subscription to PixCode Protocol, it will be triggered repeatedly.
          // Session is not active and the log is flushed; the local emitter is enough to handle metadata events such as rename/archive.
          return localDisposable;
        }
        // M5 ③-2 Review (2026-07-06): This is still the old session/subscribe vocabulary in services/
        // Last consumption point (stream projection source of replayable/bots). Write path (send/stop/interaction receipt)
        // This wave has converged on the v4 command; the read path consumer is bots handleStreamEvent (10 types of event vocabulary) and
        // host mirrors taskRealtimePort (the vocabulary is the same as PixCodeStreamEvent), the two exchange v4 frames = relay
        // Protocol + mobile store + bots project the entire wave to be redone (and ui/store this wave is dominated by parallel agents, avoid it).
        // Death date modification = replayable read path v4 store wave (wave 3), mirrored with host/index.ts,
        // mapStateUpdated/mapServiceEvent and agentService.onDynamicSessionEvent are removed in the same batch.
        const upstreamDisposable = options.pixcodeAgentService.onDynamicSessionEvent({
          workspacePath: params.workspacePath,
          workspaceIdentity: params.workspaceIdentity,
          sessionId: params.taskId,
          deliveryKind: toPixCodeDeliveryKind(params.deliveryKind),
          includeSnapshot: params.deliveryKind === "replayable",
        })((event) => mapServiceEvent(target, event));
        return {
          dispose() {
            upstreamDisposable.dispose();
            localDisposable.dispose();
          },
        };
      };
    },

    onDynamicWorkspaceEvent(workspace): Event<PixCodeWorkspaceEvent> {
      return taskIndexSyncer.onDynamicWorkspaceEvent(workspace);
    },

    onError: errorEmitter.event,

    disposeAll(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      memoryDiagnostics.dispose();
      // syncer holds the v4 frame subscription of agentService (sessions-index/workspace-config),
      // It must be released before agentService.disposeAll, otherwise the emitter will still call back to the expired syncer when dispose.
      // workspaceEmitters have been sunk to syncer and are recycled uniformly by syncer.disposeAll.
      taskIndexSyncer.disposeAll();
      for (const scope of botConnectionScopes.values()) void scope.dispose();
      botConnectionScopes.clear();
      options.pixcodeAgentService.disposeAll();
      disposeLocalTaskState();
    },

    async disposeAllAndWait(): Promise<void> {
      if (disposed) {
        return;
      }
      disposed = true;
      // To exit the app, you must first disconnect the subscription of the task index syncer, and then wait for the agent process tree to complete the cleanup;
      // Otherwise, when the host exits, the SIGKILL timer of pixcode-cli will be taken away with it.
      taskIndexSyncer.disposeAll();
      await Promise.all([...botConnectionScopes.values()].map((scope) => scope.dispose()));
      botConnectionScopes.clear();
      await disposePixCodeAgentServiceAndWait();
      disposeLocalTaskState();
    },
  };

  return service;
}

function normalizeWorkspaceParams(params: {
  workspacePath: string;
  workspaceIdentity?: string;
}): PixCodeAgentWorkspaceTarget {
  return {
    workspacePath: params.workspacePath,
    workspaceIdentity: params.workspaceIdentity,
  };
}

function deriveTitleFromSnapshot(snapshot: PixCodeSessionStateSnapshot): string {
  return resolvePixCodeVisibleSessionTitle({
    title: snapshot.session.title,
    messages: snapshot.messages,
    target: snapshot.projection.target,
  });
}

function normalizeSnapshotMessageLimit(messageLimit: number | undefined): number | undefined {
  if (!messageLimit || !Number.isFinite(messageLimit) || messageLimit <= 0) {
    return undefined;
  }
  return Math.floor(messageLimit);
}

function buildSnapshotHistory(
  totalMessages: number,
  messageLimit: number,
): NonNullable<PixCodeTaskSnapshot["history"]> {
  return {
    truncatedBefore: totalMessages > messageLimit,
    totalMessages,
  };
}

function getTaskSnapshotMessageDiagnostics(snapshot: PixCodeTaskSnapshot) {
  let assistantMessages = 0;
  let userMessages = 0;
  let toolCalls = 0;
  let bodyRefs = 0;
  let toolSliceMessages = 0;
  let contentChars = 0;
  let thoughtChars = 0;

  for (const message of snapshot.messages) {
    if (message.role === "assistant") {
      assistantMessages += 1;
    } else {
      userMessages += 1;
    }
    toolCalls += message.tools?.length ?? 0;
    bodyRefs += message.bodyRefs?.length ?? 0;
    if (message.toolSlice) {
      toolSliceMessages += 1;
    }
    contentChars += message.content.length;
    thoughtChars += message.thought?.length ?? 0;
  }

  return {
    assistantMessages,
    bodyRefs,
    contentChars,
    fileChanges: snapshot.fileChanges?.length ?? 0,
    historyTotalMessages: snapshot.history?.totalMessages ?? snapshot.messages.length,
    messages: snapshot.messages.length,
    slashCommands: snapshot.slashCommands?.length ?? 0,
    thoughtChars,
    toolCalls,
    toolSliceMessages,
    truncatedBefore: snapshot.history?.truncatedBefore ?? false,
    userMessages,
  };
}

function limitTaskSnapshotMessages(
  snapshot: PixCodeTaskSnapshot,
  messageLimit: number | undefined,
): PixCodeTaskSnapshot {
  const limit = normalizeSnapshotMessageLimit(messageLimit);
  if (!limit) {
    return snapshot;
  }
  const history = buildSnapshotHistory(snapshot.messages.length, limit);
  return {
    ...snapshot,
    messages: history.truncatedBefore ? snapshot.messages.slice(-limit) : snapshot.messages,
    // For mobile phone replayable first screen, only the rear window is used for performance.
    // The UI can no longer use "whether the number of returned items is equal to the limit" to guess whether there is earlier history, because the short-tail final state snapshot may also be a clipped window.
    history,
  };
}

function parseModelPickerValue(value: string): ModelSelection {
  const customModel = decodeCustomModelValue(value);
  if (customModel?.providerId && customModel.modelName) {
    // The custom:provider:model in the UI drop-down is only in display state and cannot be passed to pixcode-cli as it is.
    // The old parsing will first be truncated into custom by colon, and finally glm/custom will be issued, triggering Unsupported model.
    return {
      providerId: customModel.providerId,
      modelId: customModel.modelName,
    };
  }

  return parseSharedModelSelection(value);
}

function toPixCodeMode(mode: PixCodeTaskMode | undefined): PixCodeSessionMode | undefined {
  switch (mode) {
    case "plan":
      return "plan";
    case "edit":
      // The automation UI saves "automatic edits" using canonical edit. The old mapping missed the value,
      // The caller's ?? build will silently downgrade the permission mode to "confirm before change".
      return "edit";
    case "guarded":
      return "guarded";
    case "yolo":
    case "bypassPermissions":
    case "dontAsk":
      return "yolo";
    case "auto":
      return "auto";
    case "build":
    case "default":
    case "acceptEdits":
    case "autoEdit":
      return "build";
    default:
      return undefined;
  }
}

function fromPixCodeMode(mode: PixCodeSessionMode): PixCodeTaskMode {
  return mode === "build" ? "build" : mode;
}

function addSessionForkSnapshotFallback(
  messages: PixCodePersistedMessage[],
  snapshot: PixCodeSessionStateSnapshot,
): PixCodePersistedMessage[] {
  const parentSessionId = snapshot.session.parentSessionId;
  if (
    !parentSessionId ||
    messages.some((message) => message.syntheticTimeline?.type === "session_fork")
  ) {
    return messages;
  }

  return [
    ...messages,
    {
      id: `pixcode-timeline-fork-${parentSessionId}-`,
      role: "user",
      content: "",
      timestamp: snapshot.session.createdAt,
      // The old pure conversation fork does not have synthetic notice, and can only be retrieved from session.parentSessionId
      // Restore a non-jumpable dividing line to prevent historical fork sessions from being completely blind to source boundaries.
      syntheticTimeline: {
        version: 1,
        kind: "synthetic",
        type: "session_fork",
        display: "separator",
        parentSessionId,
        targetMessageId: "",
      },
    },
  ];
}

function addGoalVerificationTimelineSnapshotFallback(
  messages: PixCodePersistedMessage[],
  snapshot: PixCodeSessionStateSnapshot,
): PixCodePersistedMessage[] {
  const timeline = snapshot.runtime.goalVerificationTimeline ?? [];
  if (timeline.length === 0) {
    return messages;
  }
  const existingIds = new Set(
    messages
      .map((message) =>
        message.syntheticTimeline?.type === "goal_verification"
          ? goalVerificationTimelineIdentityKey(message.syntheticTimeline)
          : null,
      )
      .filter((id): id is string => Boolean(id)),
  );
  const timelineMessages = timeline
    .filter((item) => !existingIds.has(goalVerificationTimelineIdentityKey(item)))
    .map<PixCodePersistedMessage>((item) => ({
      id: goalVerificationTimelineMessageId(item),
      role: "assistant",
      content: "",
      timestamp: item.startedAt ?? item.updatedAt,
      // The goal verifier lifecycle is the persistent state of the agent snapshot and may not be
      // Corresponding to the message history; the task facade also needs to add the divider according to target+iteration and anchor to avoid duplication or misalignment after recovery.
      syntheticTimeline: item,
    }));
  if (timelineMessages.length === 0) {
    return messages;
  }
  return insertGoalVerificationTimelineMessages(messages, timelineMessages);
}

function goalVerificationTimelineIdentityKey(
  item: Extract<PixCodeGoalVerificationTimelineMeta, { type: "goal_verification" }>,
): string {
  if (typeof item.goalIteration === "number") {
    return `${item.targetId}:${item.goalIteration}`;
  }
  return `verification:${item.verificationId}`;
}

function goalVerificationTimelineMessageId(
  item: Extract<PixCodeGoalVerificationTimelineMeta, { type: "goal_verification" }>,
): string {
  if (typeof item.goalIteration === "number") {
    return `pixcode-goal-verification-${item.targetId}-${item.goalIteration}`;
  }
  return `pixcode-goal-verification-${item.verificationId}`;
}

function insertGoalVerificationTimelineMessages(
  messages: PixCodePersistedMessage[],
  timelineMessages: PixCodePersistedMessage[],
): PixCodePersistedMessage[] {
  const result = [...messages];
  for (const message of [...timelineMessages].sort(
    (left, right) => left.timestamp - right.timestamp,
  )) {
    const timeline = message.syntheticTimeline;
    const anchorIndex =
      timeline?.type === "goal_verification" && timeline.anchorAssistantMessageId
        ? findPersistedMessageIndexById(result, timeline.anchorAssistantMessageId)
        : -1;
    if (anchorIndex >= 0) {
      result.splice(goalVerificationAnchorInsertIndex(result, anchorIndex), 0, message);
      continue;
    }
    result.splice(timestampInsertIndex(result, message.timestamp), 0, message);
  }
  return result;
}

function normalizeGoalVerificationTimelineMessageOrder(
  messages: PixCodePersistedMessage[],
): PixCodePersistedMessage[] {
  const timelineMessages = messages.filter(
    (message) => message.syntheticTimeline?.type === "goal_verification",
  );
  if (timelineMessages.length === 0) {
    return messages;
  }
  // Agent history The existing verifier divider may also be queued behind the next user input due to asynchronous arrival;
  // The task facade snapshot must be reprojected according to the anchor, instead of just doing fallback for the missing divider.
  return insertGoalVerificationTimelineMessages(
    messages.filter((message) => message.syntheticTimeline?.type !== "goal_verification"),
    timelineMessages,
  );
}

function goalVerificationAnchorInsertIndex(
  messages: readonly PixCodePersistedMessage[],
  anchorIndex: number,
): number {
  let index = anchorIndex + 1;
  while (
    index < messages.length &&
    messages[index]?.syntheticTimeline?.type === "goal_verification"
  ) {
    index += 1;
  }
  return index;
}

function timestampInsertIndex(
  messages: readonly PixCodePersistedMessage[],
  timestamp: number,
): number {
  const index = messages.findIndex((message) => message.timestamp > timestamp);
  return index >= 0 ? index : messages.length;
}

function findPersistedMessageIndexById(
  messages: readonly PixCodePersistedMessage[],
  messageId: string,
): number {
  return messages.findIndex(
    (message) => message.id === messageId || message.mergedMessageIds?.includes(messageId) === true,
  );
}

function getSnapshotGoalActiveIterationCount(snapshot: PixCodeSessionStateSnapshot): number {
  const targetId = snapshot.projection.target?.targetId;
  const timeline =
    snapshot.runtime.goalVerificationTimeline?.filter(
      (item) => !targetId || item.targetId === targetId,
    ) ?? [];
  return getPixCodeGoalActiveIterationCount({
    targetStatus: snapshot.projection.target?.status ?? null,
    timeline,
  });
}

function toPixCodeDeliveryKind(
  deliveryKind: "continuous" | "bot-channel-continuous" | "replayable" | "mixed" | undefined,
): PixCodeDeliveryKind {
  return deliveryKind === "replayable" ? "web-remote-replayable" : "desktop-continuous";
}

function backgroundTaskNotificationToolUpdatesFromInput(params: {
  input: string | undefined;
  inputId: InputId | undefined;
  originMeta: unknown;
  taskId: string;
  traceId: TraceId;
}): Extract<PixCodeStreamEvent, { type: "tool_call_update" }>[] {
  // The final state and failure original text will take the structured result of originMeta of this round first, and the summary text will not be parsed.
  // Each notification in the merge wheel updates its own tool.
  return parsePixCodeBackgroundTaskNotifications(params.input, params.originMeta).map((parsed) => {
    const status = pixcodeBackgroundTaskNotificationToolUpdateStatus(parsed.notification.status);
    return {
      type: "tool_call_update",
      taskId: params.taskId,
      traceId: params.traceId,
      ...(params.inputId ? { inputId: params.inputId } : {}),
      toolId: parsed.toolUseId,
      status,
      content: parsed.notification.result ?? parsed.notification.summary,
      // Replayable dynamic events must also put notification errors into standard tool errors.
      // Otherwise, the failure details of mobile phone remote control and desktop continuous will be bifurcated.
      // Reason for fix: The merge round had no structured results, there was no <error> in the notification, and the failure details turned out to be empty.
      ...(status === "failed"
        ? { error: pixcodeBackgroundTaskNotificationFailureText(parsed.notification) }
        : {}),
      raw: attachPixCodeBackgroundTaskNotificationToRaw(
        { toolCallId: parsed.toolUseId },
        parsed.notification,
      ),
    };
  });
}

function mapMessage(
  message: PixCodeMessageWithParts,
  goalIteration?: number,
  backgroundTaskNotifications?: ReadonlyMap<string, PixCodeBackgroundTaskNotificationInfo>,
): PixCodePersistedMessage {
  const tools: PixCodePersistedToolCall[] = [];
  const parts: PixCodePersistedMessagePart[] = [];
  const attachments =
    message.info.role === "user" ? mapPromptAttachmentsFromParts(message.parts) : undefined;
  let syntheticTimeline: PixCodeTimelineMeta | undefined;
  for (const part of message.parts) {
    if (part.type === "text") {
      // Structured synthetic messages such as fork notice write timeline meta on part.metadata;
      // The persistence layer does not have a metadata field, so a copy is extracted and hung at the message level for the UI to render the separator bar.
      if (!syntheticTimeline) {
        const fromText = extractSyntheticTimelineFromTextPart(part);
        if (fromText) {
          syntheticTimeline = fromText;
        }
      }
    } else if (part.type === "compaction" && !syntheticTimeline) {
      // The compact model summary/timelineText belongs to the agent's internal context and cannot be exposed as the text.
      // Persistence recovery only synthesizes horizontal lines from structured fields, and the display text is determined by UI/TUI native i18n.
      syntheticTimeline = synthesizeCompactionTimeline(part);
    }
  }
  for (const part of message.parts) {
    if (part.type === "text") {
      parts.push({ type: "content", content: part.text });
    } else if (part.type === "reasoning") {
      parts.push({ type: "thought", content: part.text });
    } else if (part.type === "tool") {
      const toolIndex = tools.length;
      tools.push(mapToolPart(part, backgroundTaskNotifications));
      parts.push({ type: "tool-call", toolIndex });
    }
  }
  return {
    id: message.info.messageId,
    role: message.info.role,
    content: textFromParts(message.parts),
    timestamp: message.info.time.created,
    // Unbound recovery still needs to render the full history and cannot fill in the default model for missing sources.
    model: message.info.model ? formatModelPickerValue(message.info.model) : undefined,
    ...(syntheticTimeline ? { syntheticTimeline } : {}),
    ...(attachments ? { attachments } : {}),
    ...(message.info.role === "assistant"
      ? {
          ...(goalIteration ? { goalIteration } : {}),
          durationMs: message.info.time.completed
            ? message.info.time.completed - message.info.time.created
            : undefined,
          thought: reasoningFromParts(message.parts),
          tools: tools.length > 0 ? tools : undefined,
          parts: parts.length > 0 ? parts : undefined,
        }
      : {}),
  };
}

function mapPromptAttachmentsFromParts(
  parts: readonly PixCodeMessagePart[],
): PixCodePromptAttachment[] | undefined {
  const attachments = parts
    .filter((part): part is Extract<PixCodeMessagePart, { type: "file" }> => part.type === "file")
    .map(mapPromptAttachmentFromFilePart)
    .filter((attachment): attachment is PixCodePromptAttachment => attachment !== undefined);
  return attachments.length > 0 ? attachments : undefined;
}

function mapPromptAttachmentFromFilePart(
  part: Extract<PixCodeMessagePart, { type: "file" }>,
): PixCodePromptAttachment | undefined {
  const mimeType = part.mime || "application/octet-stream";
  const metadata = asRecord(part.metadata);
  const filename = part.filename?.trim() || filenameFromPathLike(part.url) || "attachment";
  const sizeBytes = numberValue(metadata.sizeBytes);
  const dataBase64 = dataBase64FromDataUrl(part.url);
  const localPath = localPathFromAttachmentPart(part.url, metadata);

  // Previously, the history recovery link only used the file part as the model context and did not backfill the attachments field of the UI.
  // After the user message is restored, the attachment chip disappears; here, the file part persisted by the agent is back-projected back to the attachment form when it was sent.
  if (mimeType.startsWith("image/")) {
    return {
      kind: "image",
      filename,
      mimeType,
      ...(sizeBytes !== undefined ? { sizeBytes } : {}),
      ...(dataBase64 ? { dataBase64 } : {}),
      ...(localPath ? { localPath } : {}),
    };
  }

  if (mimeType.startsWith("audio/")) {
    return {
      kind: "audio",
      filename,
      mimeType,
      ...(dataBase64 ? { dataBase64 } : {}),
      ...(localPath ? { localPath } : {}),
    };
  }

  if (mimeType.startsWith("video/")) {
    return {
      kind: "video",
      filename,
      mimeType,
      ...(sizeBytes !== undefined ? { sizeBytes } : {}),
      ...(dataBase64 ? { dataBase64 } : {}),
      ...(localPath ? { localPath } : {}),
    };
  }

  const preview = asRecord(metadata.preview);
  const textContent = !localPath ? stringValue(preview.text) : undefined;
  return {
    kind: "file",
    filename,
    mimeType,
    sizeBytes: sizeBytes ?? 0,
    ...(dataBase64 ? { dataBase64 } : {}),
    ...(textContent !== undefined ? { textContent } : {}),
    ...(localPath ? { localPath } : {}),
  };
}

function dataBase64FromDataUrl(value: string): string | undefined {
  const match = /^data:[^;,]+;base64,(.*)$/i.exec(value);
  return match?.[1] || undefined;
}

function localPathFromAttachmentPart(
  url: string,
  metadata: Record<string, unknown>,
): string | undefined {
  const originalUrl = stringValue(metadata.originalUrl);
  if (originalUrl && isAbsolutePathLike(originalUrl)) {
    return originalUrl;
  }
  return isAbsolutePathLike(url) ? url : undefined;
}

function isAbsolutePathLike(value: string): boolean {
  return value.startsWith("/") || /^[A-Za-z]:[\\/]/u.test(value) || value.startsWith("\\\\");
}

function filenameFromPathLike(value: string): string | undefined {
  if (value.startsWith("data:")) {
    return undefined;
  }
  const pathPart = value.split(/[?#]/u)[0] ?? "";
  const segments = pathPart.split(/[\\/]/u).filter(Boolean);
  const filename = segments.at(-1)?.trim();
  return filename && !filename.includes("://") ? filename : undefined;
}

function extractSyntheticTimelineFromTextPart(
  part: Extract<PixCodeMessagePart, { type: "text" }>,
): PixCodeTimelineMeta | undefined {
  const metadata = part.metadata;
  if (!metadata || typeof metadata !== "object") return undefined;
  const forkContext = (metadata as Record<string, unknown>)["forkContext"];
  if (!forkContext || typeof forkContext !== "object") return undefined;
  const ctx = forkContext as Record<string, unknown>;
  if (ctx["kind"] !== "session_fork") return undefined;
  const parentSessionId = typeof ctx["parentSessionId"] === "string" ? ctx["parentSessionId"] : "";
  const targetMessageId = typeof ctx["targetMessageId"] === "string" ? ctx["targetMessageId"] : "";
  const targetCheckpointId =
    typeof ctx["targetCheckpointId"] === "string" ? ctx["targetCheckpointId"] : undefined;
  if (!parentSessionId || !targetMessageId) return undefined;
  return {
    version: 1,
    kind: "synthetic",
    type: "session_fork",
    display: "separator",
    parentSessionId,
    targetMessageId,
    ...(targetCheckpointId ? { targetCheckpointId } : {}),
    ...(typeof ctx["restoredFileCount"] === "number"
      ? { restoredFileCount: ctx["restoredFileCount"] }
      : {}),
  };
}

function synthesizeCompactionTimeline(
  part: Extract<PixCodeMessagePart, { type: "compaction" }>,
): PixCodeTimelineMeta | undefined {
  const metadata = asRecord(part.metadata);
  const operationId = stringValue(metadata.operationId) ?? part.partId;
  const status = timelineStatusValue(metadata.timelineStatus);
  if (!status && !part.summaryMessageId) {
    // compact summary user message also carries compaction metadata,
    // But it is the model context, not the UI timeline; otherwise snapshot recovery will render an extra horizontal line.
    return undefined;
  }
  const trigger = timelineTriggerValue(metadata.trigger) ?? (part.auto ? "auto" : "manual");
  const replace = booleanValue(metadata.replace);
  const reason = part.reason ?? stringValue(metadata.reason);
  const boundaryId = stringValue(metadata.boundaryId) ?? part.summaryMessageId;
  const summaryMessageId = part.summaryMessageId ?? stringValue(metadata.summaryMessageId);
  const preCompactTokenCount = numberValue(metadata.preCompactTokenCount);
  const postCompactTokenCount = numberValue(metadata.postCompactTokenCount);
  const truePostCompactTokenCount = numberValue(metadata.truePostCompactTokenCount);
  const attempt = numberValue(metadata.attempt);
  const maxAttempts = numberValue(metadata.maxAttempts);
  const startedAt = numberValue(metadata.startedAt);
  const endedAt = numberValue(metadata.endedAt);
  return {
    version: 1,
    kind: "synthetic",
    type: "context_compaction",
    operationId,
    status: status ?? "completed",
    trigger,
    display: "separator",
    ...(replace !== undefined ? { replace } : {}),
    ...(reason ? { reason } : {}),
    ...(boundaryId ? { boundaryId } : {}),
    ...(summaryMessageId ? { summaryMessageId } : {}),
    ...(preCompactTokenCount !== undefined ? { preCompactTokenCount } : {}),
    ...(postCompactTokenCount !== undefined ? { postCompactTokenCount } : {}),
    ...(truePostCompactTokenCount !== undefined ? { truePostCompactTokenCount } : {}),
    ...(attempt !== undefined ? { attempt } : {}),
    ...(maxAttempts !== undefined ? { maxAttempts } : {}),
    ...(startedAt !== undefined ? { startedAt } : {}),
    ...(endedAt !== undefined ? { endedAt } : {}),
  };
}

function mapToolPart(
  part: Extract<PixCodeMessagePart, { type: "tool" }>,
  backgroundTaskNotifications?: ReadonlyMap<string, PixCodeBackgroundTaskNotificationInfo>,
): PixCodePersistedToolCall {
  const state = part.state;
  const taskNotification = backgroundTaskNotifications?.get(part.callId);
  // The part.callId of PixCode Protocol is the common tool identity of real-time streaming and final state snapshot.
  // In the past, toolCallId would be lost if only metadata was saved, and the result-only temporary tool in the mobile replayable could not be overwritten by the final snapshot.
  const raw = attachPixCodeBackgroundTaskNotificationToRaw(
    attachToolCallIdToRaw("metadata" in state ? (state.metadata ?? state) : state, part.callId),
    taskNotification,
  );
  if (state.status === "completed") {
    // completed in snapshot is background Agent launch ACK; failed
    // notification must be overridden in replayable restore, but existing semantics such as stopped cannot be changed incidentally.
    const notificationStatus = taskNotification?.status
      ? pixcodeBackgroundTaskNotificationToolUpdateStatus(taskNotification.status)
      : undefined;
    const notificationFailed = notificationStatus === "failed";
    return {
      toolName: part.tool,
      title: state.title || part.tool,
      kind: part.tool,
      status: notificationFailed ? "failed" : "completed",
      input: state.input,
      output: state.output,
      ...(notificationFailed && taskNotification
        ? { error: pixcodeBackgroundTaskNotificationFailureText(taskNotification) }
        : {}),
      raw,
    };
  }
  if (state.status === "error") {
    return {
      toolName: part.tool,
      title: part.tool,
      kind: part.tool,
      status: "failed",
      input: state.input,
      error: state.error,
      raw,
    };
  }
  return {
    toolName: part.tool,
    title: "title" in state && state.title ? state.title : part.tool,
    kind: part.tool,
    input: state.input,
    raw,
  };
}

function attachToolCallIdToRaw(raw: unknown, toolCallId: string): unknown {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { toolCallId, raw };
  }
  return {
    ...raw,
    toolCallId:
      typeof (raw as Record<string, unknown>).toolCallId === "string"
        ? (raw as Record<string, unknown>).toolCallId
        : toolCallId,
  };
}

function textFromParts(parts: readonly PixCodeMessagePart[]): string {
  return textFromPixCodeMessageParts(parts);
}

function reasoningFromParts(parts: readonly PixCodeMessagePart[]): string | undefined {
  const text = parts
    .filter(
      (part): part is Extract<PixCodeMessagePart, { type: "reasoning" }> =>
        part.type === "reasoning",
    )
    .map((part) => part.text)
    .join("");
  return text || undefined;
}

function fromPixCodeGoal(goal: unknown): PixCodeTaskGoal {
  const record = asRecord(goal);
  const time = asRecord(record.time);
  const status = stringValue(record.status);
  return {
    sessionID: stringValue(record.sessionID) ?? stringValue(record.sessionId) ?? "",
    targetID: stringValue(record.targetID) ?? stringValue(record.targetId) ?? "",
    objective: stringValue(record.objective) ?? "",
    summaryTitle: stringValue(record.summaryTitle) ?? null,
    status: isPixCodeTaskGoalStatus(status) ? status : "active",
    tokenBudget: typeof record.tokenBudget === "number" ? record.tokenBudget : null,
    tokensUsed: numberValue(record.tokensUsed) ?? 0,
    timeUsedSeconds: numberValue(record.timeUsedSeconds) ?? 0,
    time: {
      created: numberValue(time.created) ?? numberValue(record.createdAt) ?? 0,
      updated: numberValue(time.updated) ?? numberValue(record.updatedAt) ?? 0,
    },
  };
}

function isPixCodeTaskGoalStatus(status: string | undefined): status is PixCodeTaskGoal["status"] {
  return (
    status === "active" ||
    status === "paused" ||
    status === "budget_limited" ||
    status === "complete"
  );
}

function sessionTodosToPlanSteps(
  todos: PixCodeSessionStateSnapshot["todos"],
): PixCodePlanStep[] | null {
  if (!todos || todos.length === 0) {
    return null;
  }
  return todos.map((todo, index) => ({
    id: `todo-${index}`,
    status: todo.status,
    title: todo.content,
  }));
}

function sessionGoalStatsToRuntime(
  stats: PixCodeSessionStateSnapshot["goalStats"],
): PixCodeTaskGoalStats | null {
  return stats ? { ...stats } : null;
}

function sessionTodoGroupsToRuntime(
  groups: PixCodeSessionStateSnapshot["todoGroups"],
): PixCodeTodoGroup[] | null {
  if (!groups || groups.length === 0) {
    return null;
  }
  return groups.map((group) => ({
    id: group.id,
    source: group.source,
    ...(group.goalIteration ? { goalIteration: group.goalIteration } : {}),
    ...(group.targetId ? { targetId: group.targetId } : {}),
    ...(group.startedAt ? { startedAt: group.startedAt } : {}),
    ...(group.updatedAt ? { updatedAt: group.updatedAt } : {}),
    todos: group.todos.map((todo, index) => ({
      id: `${group.id}-todo-${index}`,
      status: todo.status,
      title: todo.content,
    })),
  }));
}

function mapStateUpdated(
  params: TaskTarget,
  notification: PixCodeStateUpdatedNotification,
): PixCodeStreamEvent[] {
  const parsedSettings = pixcodeSessionSettingsStateSchema.safeParse(notification.patch);
  if (!parsedSettings.success) {
    return [];
  }
  const traceId = generateTraceId(params.taskId);
  return [
    {
      type: "mode_update",
      taskId: params.taskId,
      traceId,
      currentModeId: normalizeAvailablePixCodeMode(parsedSettings.data.mode.current),
      availableModes: getPixCodeAgentAvailableModes(),
    },
    {
      type: "glm_agent_model_state_update",
      taskId: params.taskId,
      traceId,
      version: 1,
      sessionId: params.taskId,
      reason:
        notification.reason === "thought_level_changed"
          ? "thought_level_changed"
          : notification.reason === "model_changed"
            ? "model_changed"
            : "session_initialized",
      model: {
        currentValue: formatModelPickerValue(parsedSettings.data.model.current),
      },
      thoughtLevel: {
        enabled: parsedSettings.data.thoughtLevel.enabled,
        currentValue: parsedSettings.data.thoughtLevel.current,
        options: parsedSettings.data.thoughtLevel.available.map((option) => ({
          value: option.value,
          name: option.label,
        })),
      },
      contextWindow: {
        tokens:
          parsedSettings.data.model.available.find(
            (option) =>
              formatModelPickerValue(option.ref) ===
              formatModelPickerValue(parsedSettings.data.model.current),
          )?.contextWindow ?? 0,
      },
    },
  ];
}

function mapSessionEvent(
  params: TaskTarget,
  event: PixCodeSessionEvent,
  streamedTurnText: Map<string, { messageId?: string; text: string }>,
  activePromptInputId?: InputId,
  toolProjectionMemory?: PixCodeToolProjectionMemory,
  backgroundTaskControlsByTaskKey?: Map<string, PixCodeBackgroundTaskControlItem[]>,
  hasActiveApiRetry = false,
): PixCodeStreamEvent[] {
  const protocolTraceId = event.traceId ?? generateTraceId(params.taskId);
  const payload = asRecord(event.payload);
  const inputId = stringValue(payload.inputId);
  const queryId = stringValue(payload.queryId);
  // The external traceId semantics of the compatibility layer are the round identification of "one user input to the end of this round of reply".
  // PixCode Protocol runtime trace only provides information when the event does not have an inputId to prevent the same round of chunk/tool/complete from being split into different traces.
  const eventInputId = inputId ?? activePromptInputId;
  const traceId = eventInputId ?? protocolTraceId;
  if (eventInputId && eventInputId !== protocolTraceId) {
    logger.debug(
      eventInputId,
      `Align PixCode prompt inputId eventType=${event.type} protocolTrace=${protocolTraceId}`,
    );
  }
  const turnKey = `${resolveWorkspaceKey(params)}:${event.sessionId}:${event.turnId ?? eventInputId ?? traceId}`;

  if (event.type === "turn.started") {
    streamedTurnText.delete(turnKey);
    const inputOrigin = asRecord(payload.intent).inputOrigin;
    const runStartedEvent: PixCodeStreamEvent = {
      ...(inputOrigin === "desktop" || inputOrigin === "mobile" ? { inputOrigin } : {}),
      type: "task_run_started",
      taskId: params.taskId,
      traceId,
      ...(eventInputId ? { inputId: eventInputId } : {}),
      ...(event.turnId ? { turnId: event.turnId } : {}),
      startedAt: event.timestamp,
    };
    const taskNotificationToolUpdates = backgroundTaskNotificationToolUpdatesFromInput({
      input: stringValue(payload.input),
      originMeta: payload.originMeta,
      taskId: params.taskId,
      traceId,
      inputId: eventInputId,
    });
    if (taskNotificationToolUpdates.length > 0) {
      return [runStartedEvent, ...taskNotificationToolUpdates];
    }
    if (
      stringValue(payload.inputSource) === "goal-continuation" &&
      stringValue(payload.inputVisibility) === "model-only"
    ) {
      return [
        runStartedEvent,
        {
          type: "goal_iteration_started",
          taskId: params.taskId,
          traceId,
          ...(eventInputId ? { inputId: eventInputId } : {}),
          ...(stringValue(payload.targetId) ? { targetId: stringValue(payload.targetId) } : {}),
          startedAt: event.timestamp,
        },
      ];
    }
    return [runStartedEvent];
  }

  const compactTimeline = mapCompactTimelinePayload(params.taskId, traceId, eventInputId, payload);
  if (compactTimeline) {
    return [compactTimeline];
  }

  const partTimeline = mapSyntheticTimelinePartPayload(
    params.taskId,
    traceId,
    eventInputId,
    payload,
  );
  if (partTimeline) {
    return [partTimeline];
  }

  const modelStreaming = mapModelStreaming(
    params.taskId,
    traceId,
    eventInputId,
    payload,
    toolProjectionMemory,
  );
  const apiRetryClearEvent = maybeBuildApiRetryClearOnModelProgress(
    hasActiveApiRetry,
    params.taskId,
    traceId,
    eventInputId,
    payload,
  );
  if (modelStreaming) {
    if (modelStreaming.type === "agent_message_chunk" && !modelStreaming.parentToolUseId) {
      const previous = streamedTurnText.get(turnKey);
      const messageId = modelStreaming.messageId;
      const sameMessage = !messageId || !previous?.messageId || messageId === previous.messageId;
      streamedTurnText.set(turnKey, {
        messageId: messageId ?? previous?.messageId,
        text: (sameMessage ? (previous?.text ?? "") : "") + modelStreaming.content,
      });
    }
    return apiRetryClearEvent ? [apiRetryClearEvent, modelStreaming] : [modelStreaming];
  }
  if (apiRetryClearEvent) {
    return [apiRetryClearEvent];
  }

  if (event.type === "tool.updated") {
    // The preamble before a tool call is not the final answer; the next model message requires independent verification of the received body.
    if (payload.kind === "scheduled" && !parentToolUseIdFromToolPayload(payload)) {
      streamedTurnText.delete(turnKey);
    }
    return mapToolUpdated(params.taskId, traceId, eventInputId, payload, toolProjectionMemory);
  }

  if (event.type === "permission.requested") {
    const toolCallId = stringValue(payload.toolCallId);
    const toolName = stringValue(payload.toolName);
    if (toolCallId && toolName) {
      toolProjectionMemory?.toolNameById?.set(toolCallId, toolName);
    }
    if (isUserInputBackedPermissionToolName(toolName)) {
      // The permission.requested of AskUserQuestion/ExitPlanMode is just the waiting state mark of core;
      // The real questions that need to be displayed will be reached through interaction/requestUserInput. Continue to convert it to normal permissions,
      // The Allow/Deny pop-up window will appear in the UI and the answer cannot be written back to the tool input.
      return [];
    }
    return [permissionPayloadToStreamEvent(params.taskId, traceId, eventInputId, payload)];
  }

  if (event.type === "permission.resolved") {
    return permissionResolvedPayloadToStreamEvents(
      params.taskId,
      traceId,
      eventInputId,
      payload,
      toolProjectionMemory?.toolNameById,
    );
  }

  if (event.type === "turn.steerQueued") {
    const source = turnSteerSourceValue(payload.source);
    return [
      {
        type: "turn_steer_queued",
        taskId: params.taskId,
        traceId,
        ...(eventInputId ? { inputId: eventInputId } : {}),
        ...(queryId ? { queryId } : {}),
        pendingInputId: stringValue(payload.pendingInputId) ?? event.eventId,
        messageId: eventInputId,
        ...(turnSteerCommandKindValue(payload.commandKind)
          ? { commandKind: turnSteerCommandKindValue(payload.commandKind) }
          : {}),
        ...(source ? { source } : {}),
        targetTurnId: stringValue(payload.targetTurnId),
        content: stringValue(payload.input) ?? "",
        raw: payload,
      },
    ];
  }

  if (event.type === "turn.steerDrained") {
    return [
      {
        type: "turn_steer_status",
        taskId: params.taskId,
        traceId,
        ...(eventInputId ? { inputId: eventInputId } : {}),
        ...(stringArray(payload.queryIds).length > 0
          ? { queryIds: stringArray(payload.queryIds) }
          : {}),
        status: "drained",
        pendingInputIds: stringArray(payload.pendingInputIds),
        injectedMessageIds: stringArray(payload.injectedMessageIds),
        targetTurnId: stringValue(payload.targetTurnId),
        raw: payload,
      },
    ];
  }

  if (event.type === "turn.completed") {
    const events: PixCodeStreamEvent[] = [];
    const response = stringValue(payload.response);
    // Bugfix: Only recording "texts received this round" will cause the tool's preface to block the final answer.
    // Complete the missing suffix of the current model message before the final state; do not re-deliver when the complete text has arrived.
    const streamed = streamedTurnText.get(turnKey)?.text ?? "";
    const missingResponse = response?.startsWith(streamed)
      ? response.slice(streamed.length)
      : response;
    if (missingResponse) {
      events.push({
        type: "agent_message_chunk",
        taskId: params.taskId,
        traceId,
        ...(eventInputId ? { inputId: eventInputId } : {}),
        content: missingResponse,
      });
    }
    events.push({
      type: "task_complete",
      taskId: params.taskId,
      traceId,
      ...(eventInputId ? { inputId: eventInputId } : {}),
      stopReason: stringValue(payload.resultType) ?? "complete",
      usage: usageFromPayload(payload.usage),
    });
    toolProjectionMemory?.streamingToolInputById?.clear();
    streamedTurnText.delete(turnKey);
    return events;
  }

  if (event.type === "turn.failed") {
    toolProjectionMemory?.streamingToolInputById?.clear();
    streamedTurnText.delete(turnKey);
    const errorPayload = asRecord(payload.error);
    if (stringValue(payload.turnPhase) === "compact") {
      return [
        compactFailureToTimelineEvent(
          params.taskId,
          traceId,
          eventInputId,
          stringValue(errorPayload.message) ?? "PixCode compact failed",
        ),
      ];
    }
    const attribution = errorAttributionSchema.safeParse(errorPayload.attribution);
    // Dynamic task events will also be written to the task index; only modifying the snapshot read path will still lose live attribution.
    return [
      {
        type: "task_error",
        taskId: params.taskId,
        traceId,
        ...(eventInputId ? { inputId: eventInputId } : {}),
        error: stringValue(errorPayload.message) ?? "PixCode session failed",
        // type is the outer error classification, and code is the actual error code to be displayed by the provider/subagent.
        code: stringValue(errorPayload.code) ?? stringValue(errorPayload.type),
        detail: stringValue(errorPayload.detail),
        ...(attribution.success ? { attribution: attribution.data } : {}),
      },
    ];
  }

  return mapSessionInfoLikePayload(
    params.taskId,
    traceId,
    eventInputId,
    event.eventId,
    payload,
    backgroundTaskControlsByTaskKey,
    `${resolveWorkspaceKey(params)}\u0000${params.taskId}`,
  );
}

function maybeBuildApiRetryClearOnModelProgress(
  hasActiveApiRetry: boolean,
  taskId: string,
  traceId: TraceId,
  inputId: InputId | undefined,
  payload: Record<string, unknown>,
): Extract<PixCodeStreamEvent, { type: "session_info_update" }> | null {
  if (!hasActiveApiRetry || !isPixCodeModelRetryRecoveryProgressPayload(payload)) {
    return null;
  }
  // The start of a retry request does not mean that the recovery is successful. Clearing it immediately will cause the input field to flash;
  // Only when the retry attempt actually produces model content will the "retrying" running state be cleared.
  return {
    type: "session_info_update",
    taskId,
    traceId,
    ...(inputId ? { inputId } : {}),
    apiRetry: null,
  };
}

function mapModelStreaming(
  taskId: string,
  traceId: TraceId,
  inputId: InputId | undefined,
  payload: Record<string, unknown>,
  toolProjectionMemory?: PixCodeToolProjectionMemory,
): PixCodeStreamEvent | null {
  const kind = stringValue(payload.kind);
  const delta = stringValue(payload.delta);
  const parentToolUseId = parentToolUseIdFromToolPayload(payload);
  if (kind === "text_delta") {
    if (!delta) {
      return null;
    }
    return {
      type: "agent_message_chunk",
      taskId,
      traceId,
      ...(inputId ? { inputId } : {}),
      ...(parentToolUseId ? { parentToolUseId } : {}),
      messageId: stringValue(payload.assistantMessageId),
      content: delta,
    };
  }
  if (kind === "reasoning_delta") {
    if (!delta) {
      return null;
    }
    return {
      type: "agent_thought_chunk",
      taskId,
      traceId,
      ...(inputId ? { inputId } : {}),
      ...(parentToolUseId ? { parentToolUseId } : {}),
      content: delta,
    };
  }
  return mapToolInputStreaming(taskId, traceId, inputId, payload, toolProjectionMemory);
}

function mapToolInputStreaming(
  taskId: string,
  traceId: TraceId,
  inputId: InputId | undefined,
  payload: Record<string, unknown>,
  toolProjectionMemory?: PixCodeToolProjectionMemory,
): PixCodeStreamEvent | null {
  const streamingToolInputById = toolProjectionMemory?.streamingToolInputById;
  const toolNameById = toolProjectionMemory?.toolNameById;
  const kind = stringValue(payload.kind);
  const toolId = stringValue(payload.toolCallId);
  if (!toolId) {
    return null;
  }
  const toolName = stringValue(payload.toolName) ?? toolNameById?.get(toolId);
  if (toolName) {
    toolNameById?.set(toolId, toolName);
  }
  const title = toolName ?? "tool";
  const parentToolUseId = parentToolUseIdFromToolPayload(payload);
  const buildRaw = (input: unknown, rawInput: string | undefined) => ({
    ...payload,
    ...(input !== undefined ? { input } : {}),
    ...(rawInput ? { streamingRawInputLength: rawInput.length } : {}),
  });

  if (kind === "tool_input_start") {
    streamingToolInputById?.set(toolId, { rawInput: "" });
    logStreamingToolInputProjection(traceId, {
      inputKeys: [],
      kind,
      projectedType: "tool_call",
      rawInputLength: 0,
      taskId,
      toolId,
      toolName,
    });
    return {
      type: "tool_call",
      taskId,
      traceId,
      ...(inputId ? { inputId } : {}),
      toolId,
      parentToolUseId,
      input: {},
      toolName,
      kind: title,
      title,
      raw: buildRaw({}, undefined),
    };
  }

  if (kind === "tool_input_delta") {
    const state = appendPixCodeStreamingToolInputDelta(
      streamingToolInputById?.get(toolId),
      stringValue(payload.delta) ?? "",
    );
    streamingToolInputById?.set(toolId, state);
    if (!shouldMaterializePixCodeStreamingToolInputPreview(state, { toolName })) {
      // Performance fix: services compatible projection used to parse cumulative JSON for each delta and stuff rawInput into raw.
      // Here, only the tombstone buffer is maintained first, and then emitted when the budget or control boundary is reached, to avoid host/renderer double-ended O(n²).
      return null;
    }
    const preview = buildPixCodeStreamingToolInputPreview(state.rawInput);
    markPixCodeStreamingToolInputPreviewMaterialized(state);
    const previewToolName = toolName ?? inferStreamingToolInputToolName(preview.input);
    const previewTitle = previewToolName ?? title;
    if (previewToolName && !toolName) {
      toolNameById?.set(toolId, previewToolName);
    }
    logStreamingToolInputProjection(traceId, {
      inputKeys: inputPreviewKeys(preview.input),
      kind,
      projectedType: "tool_call_update",
      rawInputLength: state.rawInput.length,
      taskId,
      toolId,
      toolName: previewToolName,
    });
    return {
      type: "tool_call_update",
      taskId,
      traceId,
      ...(inputId ? { inputId } : {}),
      toolId,
      parentToolUseId,
      status: "pending",
      title: previewTitle,
      toolName: previewToolName,
      kind: previewTitle,
      input: preview.input,
      raw: buildRaw(preview.input, preview.rawInput),
    };
  }

  if (kind === "tool_input_end") {
    const state = streamingToolInputById?.get(toolId) ?? { rawInput: "" };
    const previewToolName = toolName ?? title;
    const previewTitle = previewToolName ?? title;
    logStreamingToolInputProjection(traceId, {
      inputKeys: [],
      kind,
      projectedType: "tool_call_update",
      rawInputLength: state.rawInput.length,
      taskId,
      toolId,
      toolName: previewToolName,
    });
    return {
      type: "tool_call_update",
      taskId,
      traceId,
      ...(inputId ? { inputId } : {}),
      toolId,
      parentToolUseId,
      status: "pending",
      title: previewTitle,
      toolName: previewToolName,
      kind: previewTitle,
      // Performance fix: tool_input_end no longer parses the same large JSON repeatedly when it is adjacent to the final tool_call;
      // end is only used as the life cycle boundary, and the complete input is handed over to tool_call for one-time storage/rendering.
      raw: buildRaw(undefined, state.rawInput),
    };
  }

  if (kind === "tool_call") {
    const state = streamingToolInputById?.get(toolId);
    const rawInput = state?.rawInput ?? "";
    const hasCompleteInput = "input" in payload;
    const completeInput = hasCompleteInput ? payload.input : undefined;
    const preview = buildPixCodeStreamingToolInputPreview(
      rawInput,
      hasCompleteInput ? completeInput : undefined,
    );
    const previewToolName = toolName ?? inferStreamingToolInputToolName(preview.input);
    const previewTitle = previewToolName ?? title;
    if (previewToolName && !toolName) {
      toolNameById?.set(toolId, previewToolName);
    }
    if ((hasCompleteInput || preview.complete) && toolProjectionMemory) {
      finalizePixCodeToolProjectionInput(toolId, preview.input, toolProjectionMemory);
    }
    streamingToolInputById?.set(toolId, {
      // Performance fix: The final tool_call already holds the complete input, and the compat projection is no longer retained for a long time.
      // Streaming raw buffer avoids the host-side memory and serialization costs from continuing to increase when long tasks are concurrently executed.
      rawInput: "",
      deltaCount: state?.deltaCount,
      lastPreviewAt: Date.now(),
      lastPreviewRawInputLength: rawInput.length,
    });
    logStreamingToolInputProjection(traceId, {
      inputKeys: inputPreviewKeys(preview.input),
      kind,
      projectedType: "tool_call_update",
      rawInputLength: rawInput.length,
      taskId,
      toolId,
      toolName: previewToolName,
    });
    return {
      type: "tool_call_update",
      taskId,
      traceId,
      ...(inputId ? { inputId } : {}),
      toolId,
      parentToolUseId,
      status: "pending",
      title: previewTitle,
      toolName: previewToolName,
      kind: previewTitle,
      input: preview.input,
      raw: buildRaw(preview.input, preview.rawInput),
    };
  }

  return null;
}

function logStreamingToolInputProjection(
  traceId: TraceId,
  details: {
    inputKeys: string[];
    kind: string;
    projectedType: "tool_call" | "tool_call_update";
    rawInputLength: number;
    taskId: string;
    toolId: string;
    toolName?: string;
  },
): void {
  logger.debug(traceId, "PixCode streaming tool input projected", {
    ...details,
    event: "pixcode.task.streaming_tool_input.projected",
  });
}

function inputPreviewKeys(input: unknown): string[] {
  return Object.keys(asRecord(input));
}

function inferStreamingToolInputToolName(input: unknown): string | undefined {
  const record = asRecord(input);
  const filePath = readStreamingToolInputStringField(record, [
    "file_path",
    "filePath",
    "path",
    "target_path",
    "targetPath",
    "filename",
    "file",
  ]);
  if (!filePath) {
    return undefined;
  }
  if (
    readStreamingToolInputStringField(record, ["old_string", "oldString", "old_text", "oldText"])
  ) {
    return "Edit";
  }
  if (
    readStreamingToolInputStringField(record, [
      "content",
      "new_string",
      "newString",
      "new_text",
      "newText",
    ]) !== undefined
  ) {
    return "Write";
  }
  return undefined;
}

function readStreamingToolInputStringField(
  record: Record<string, unknown>,
  keys: readonly string[],
): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string") {
      return value;
    }
  }
  return undefined;
}

function mapCompactTimelinePayload(
  taskId: string,
  traceId: TraceId,
  inputId: InputId | undefined,
  payload: Record<string, unknown>,
): Extract<PixCodeStreamEvent, { type: "agent_message_chunk" }> | null {
  const timeline = compactTimelineMetaFromPayload(payload, inputId);
  if (!timeline) {
    return null;
  }
  const messageId = stringValue(payload.messageId);
  return {
    type: "agent_message_chunk",
    taskId,
    traceId,
    ...(inputId ? { inputId } : {}),
    ...(messageId ? { messageId } : {}),
    // compact lifecycle is a structured state event, not the assistant body.
    // Even if the upstream contains text by mistake, the internal summary/prompt cannot be projected into the chat area.
    content: "",
    pixcodeTimeline: timeline,
  };
}

function mapSyntheticTimelinePartPayload(
  taskId: string,
  traceId: TraceId,
  inputId: InputId | undefined,
  payload: Record<string, unknown>,
): Extract<PixCodeStreamEvent, { type: "agent_message_chunk" }> | null {
  const part = asRecord(payload.part);
  if (part.type !== "text") {
    return null;
  }
  const timeline = extractSyntheticTimelineFromTextPart(
    part as Extract<PixCodeMessagePart, { type: "text" }>,
  );
  if (!timeline) {
    return null;
  }
  const messageId = stringValue(part.messageId) ?? stringValue(payload.messageId);
  return {
    type: "agent_message_chunk",
    taskId,
    traceId,
    ...(inputId ? { inputId } : {}),
    ...(messageId ? { messageId } : {}),
    content: stringValue(part.text) ?? "",
    // The fork notice is the structured synthetic text in part.upserted, not the model body delta.
    // A timeline divider is cast here in advance to avoid losing horizontal lines after the UI is rendered as a normal message.
    pixcodeTimeline: timeline,
  };
}

function compactTimelineMetaFromPayload(
  payload: Record<string, unknown>,
  inputId: InputId | undefined,
): PixCodeContextCompactionTimelineMeta | null {
  const operationId = stringValue(payload.operationId);
  const status = timelineStatusValue(payload.status ?? payload.timelineStatus);
  if (!operationId || !status) {
    return null;
  }
  const trigger = timelineTriggerValue(payload.trigger) ?? "manual";
  const replace = booleanValue(payload.replace);
  const reason = stringValue(payload.reason);
  const boundaryId = stringValue(payload.boundaryId);
  const summaryMessageId = stringValue(payload.summaryMessageId);
  const preCompactTokenCount = numberValue(payload.preCompactTokenCount);
  const postCompactTokenCount = numberValue(payload.postCompactTokenCount);
  const truePostCompactTokenCount = numberValue(payload.truePostCompactTokenCount);
  const attempt = numberValue(payload.attempt);
  const maxAttempts = numberValue(payload.maxAttempts);
  const startedAt = numberValue(payload.startedAt);
  const endedAt = numberValue(payload.endedAt);
  return {
    version: 1,
    kind: "synthetic",
    type: "context_compaction",
    operationId,
    status,
    trigger,
    display: "separator",
    ...(inputId ? { inputId } : {}),
    ...(replace !== undefined ? { replace } : {}),
    ...(reason ? { reason } : {}),
    ...(boundaryId ? { boundaryId } : {}),
    ...(summaryMessageId ? { summaryMessageId } : {}),
    ...(preCompactTokenCount !== undefined ? { preCompactTokenCount } : {}),
    ...(postCompactTokenCount !== undefined ? { postCompactTokenCount } : {}),
    ...(truePostCompactTokenCount !== undefined ? { truePostCompactTokenCount } : {}),
    ...(attempt !== undefined ? { attempt } : {}),
    ...(maxAttempts !== undefined ? { maxAttempts } : {}),
    ...(startedAt !== undefined ? { startedAt } : {}),
    ...(endedAt !== undefined ? { endedAt } : {}),
  };
}

function compactFailureToTimelineEvent(
  taskId: string,
  traceId: TraceId,
  inputId: InputId | undefined,
  reason: string,
): Extract<PixCodeStreamEvent, { type: "agent_message_chunk" }> {
  return {
    type: "agent_message_chunk",
    taskId,
    traceId,
    ...(inputId ? { inputId } : {}),
    content: "",
    pixcodeTimeline: {
      version: 1,
      kind: "synthetic",
      type: "context_compaction",
      operationId: `compact-failed-${inputId ?? traceId}`,
      status: /abort|cancel|interrupt|stop/i.test(reason) ? "interrupted" : "failed",
      trigger: "manual",
      display: "separator",
      ...(inputId ? { inputId } : {}),
      reason,
      endedAt: Date.now(),
    },
  };
}

function mapToolUpdated(
  taskId: string,
  traceId: TraceId,
  inputId: InputId | undefined,
  payload: Record<string, unknown>,
  toolProjectionMemory?: PixCodeToolProjectionMemory,
): PixCodeStreamEvent[] {
  const toolId = stringValue(payload.toolCallId);
  if (!toolId) {
    return [];
  }
  const parentToolUseId = parentToolUseIdFromToolPayload(payload);
  const memory = toolProjectionMemory ?? {};
  const toolNameById = memory.toolNameById;
  const rememberedTool = resolvePixCodeToolProjectionMetadata(payload, toolId, memory);
  const rememberedToolName = rememberedTool.toolName;
  const rememberedInput = rememberedTool.hasInput ? rememberedTool.input : undefined;
  if ("input" in payload && "toolName" in payload) {
    const toolName = rememberedToolName ?? "tool";
    toolNameById?.set(toolId, toolName);
    finalizePixCodeToolProjectionInput(toolId, payload.input, memory);
    const toolEvent: PixCodeStreamEvent = {
      type: "tool_call",
      taskId,
      traceId,
      ...(inputId ? { inputId } : {}),
      toolId,
      parentToolUseId,
      input: payload.input,
      toolName,
      kind: toolName,
      title: toolName,
      raw: payload,
    };
    const planSteps = isMainAgentToolProjectionSource(payload)
      ? extractPlanStepsFromToolInput({
          title: toolName,
          kind: toolName,
          input: payload.input,
        })
      : null;
    if (!planSteps) {
      return [toolEvent];
    }
    return [
      toolEvent,
      {
        type: "plan",
        taskId,
        traceId,
        ...(inputId ? { inputId } : {}),
        steps: planSteps,
      },
    ];
  }
  if ("result" in payload) {
    const result = asRecord(payload.result);
    // The ToolCallResult of PixCode Protocol only has toolCallId/result, and toolName is no longer repeated.
    // After removing PixCode Agent, if you do not remember the TodoWrite name of the prefix ToolCallScheduled, the todos in the result
    // It can only be output as a normal string and cannot be projected into the top todo/plan event.
    const toolName = rememberedToolName;
    const content = normalizeToolResultContent(toolName, result);
    const status = toolResultStatus(toolName, result);
    const toolEvent: PixCodeStreamEvent = {
      type: "tool_call_update",
      taskId,
      traceId,
      ...(inputId ? { inputId } : {}),
      toolId,
      parentToolUseId,
      toolName,
      kind: toolName,
      title: toolName,
      ...(rememberedInput !== undefined ? { input: rememberedInput } : {}),
      status,
      content,
      error: stringValue(asRecord(result.error).message),
      raw: payload,
    };
    if (status !== "in_progress") {
      forgetPixCodeToolProjectionMetadata(toolId, memory);
    }
    const planSteps = isMainAgentToolProjectionSource(payload)
      ? extractPlanStepsFromToolOutput({
          title: toolName,
          kind: toolName,
          output: content ?? result,
        })
      : null;
    if (!planSteps) {
      return [toolEvent];
    }
    return [
      toolEvent,
      {
        type: "plan",
        taskId,
        traceId,
        ...(inputId ? { inputId } : {}),
        steps: planSteps,
      },
    ];
  }
  if ("error" in payload) {
    forgetPixCodeToolProjectionMetadata(toolId, memory);
    return [
      {
        type: "tool_call_update",
        taskId,
        traceId,
        ...(inputId ? { inputId } : {}),
        toolId,
        parentToolUseId,
        toolName: rememberedToolName,
        kind: rememberedToolName,
        title: rememberedToolName,
        ...(rememberedInput !== undefined ? { input: rememberedInput } : {}),
        status: "failed",
        error: stringValue(asRecord(payload.error).message) ?? "Tool failed",
        raw: payload,
      },
    ];
  }
  return [
    {
      type: "tool_call_update",
      taskId,
      traceId,
      ...(inputId ? { inputId } : {}),
      toolId,
      parentToolUseId,
      toolName: rememberedToolName,
      kind: rememberedToolName,
      title: rememberedToolName,
      ...(rememberedInput !== undefined && payload.inputOmitted !== true
        ? { input: rememberedInput }
        : {}),
      status: "in_progress",
      raw: payload,
    },
  ];
}

function toolResultStatus(
  toolName: string | undefined,
  result: Record<string, unknown>,
): Extract<PixCodeStreamEvent, { type: "tool_call_update" }>["status"] {
  if (result.success === false) {
    return "failed";
  }
  if (isBackgroundAgentLaunchResult(toolName, result)) {
    // Agent background startup ACK only means that the sub-agent has been created, but does not mean that the sub-agent has been completed;
    // Projecting to completed will cause the front end to mistakenly mark the subagent card as completed before the actual completion.
    return "in_progress";
  }
  return "completed";
}

function isBackgroundAgentLaunchResult(
  toolName: string | undefined,
  result: Record<string, unknown>,
): boolean {
  const content = stringValue(result.content);
  if (!content) {
    return false;
  }
  if (
    (isSubagentDispatchToolName(toolName) || toolName === undefined) &&
    isBackgroundAgentLaunchAcknowledgement(content)
  ) {
    return true;
  }
  const parsed = parseJsonRecord(content);
  const parsedStatus = stringValue(parsed?.status);
  return (
    parsed !== null &&
    (isSubagentDispatchToolName(toolName) || stringValue(parsed.agentId) !== undefined) &&
    ((parsedStatus === "backgrounded" && stringValue(parsed.backgroundTaskId) !== undefined) ||
      (parsedStatus === "async_launched" &&
        stringValue(parsed.agentId) !== undefined &&
        stringValue(parsed.outputFile) !== undefined))
  );
}

function isBackgroundAgentLaunchAcknowledgement(content: string): boolean {
  // The subagent async launch model can see that ACK is moved from the backgroundTaskId/outputFile copy to the output_file copy;
  // Service projection needs to recognize both the old and new formats, otherwise the startup confirmation will be sent to the UI as a completed result.
  return (
    isLegacyBackgroundAgentLaunchAcknowledgement(content) ||
    isPreviousBackgroundAgentLaunchAcknowledgement(content) ||
    isCurrentBackgroundAgentLaunchAcknowledgement(content)
  );
}

function isLegacyBackgroundAgentLaunchAcknowledgement(content: string): boolean {
  return (
    content.includes("backgroundTaskId:") &&
    content.includes("Runtime will wait for this background Agent")
  );
}

function isPreviousBackgroundAgentLaunchAcknowledgement(content: string): boolean {
  return (
    content.startsWith("Agent ") &&
    content.includes(" started in background.") &&
    content.includes("agentId:") &&
    content.includes("outputFile:") &&
    content.includes("You will be notified when the Agent completes.")
  );
}

function isCurrentBackgroundAgentLaunchAcknowledgement(content: string): boolean {
  return (
    content.startsWith("Async agent launched successfully.") &&
    content.includes("agentId:") &&
    content.includes("The agent is working in the background.") &&
    content.includes("notified automatically when it completes")
  );
}

function isSubagentDispatchToolName(toolName: string | undefined): boolean {
  return toolName === "Agent" || toolName === "Task";
}

function parentToolUseIdFromToolPayload(payload: Record<string, unknown>): string | null {
  // The parent field sent by PixCode Protocol is called parentToolCallId;
  // The UI stream model consumes parentToolUseId uniformly, and must complete one-time normalization at the service projection layer.
  return (
    stringValue(payload.parentToolUseId) ??
    stringValue(payload.parentToolCallId) ??
    rawClaudeParentToolUseId(payload)
  );
}

function rawClaudeParentToolUseId(raw: unknown): string | null {
  const meta = asRecord(raw)._meta;
  const claudeCode = asRecord(meta).claudeCode;
  return stringValue(asRecord(claudeCode).parentToolUseId) ?? null;
}

function normalizeToolResultContent(
  toolName: string | undefined,
  result: Record<string, unknown>,
): unknown {
  const content = result.content;
  const agentActivity = parseAgentActivityResultContent(toolName, content);
  return agentActivity ?? stringValue(content);
}

function parseAgentActivityResultContent(
  toolName: string | undefined,
  content: unknown,
): { kind: "agent_activity"; content: string; thought?: string } | null {
  if (typeof content !== "string" || content.trim().length === 0) {
    return null;
  }
  const parsed = parseJsonRecord(content);
  if (!parsed) {
    return null;
  }
  const isAgentResult =
    toolName === "Agent" ||
    toolName === "Task" ||
    stringValue(parsed.agentId) !== undefined ||
    stringValue(parsed.agentType) !== undefined;
  if (!isAgentResult) {
    return null;
  }
  // The Agent tool result is a JSON string, and the final summary is in content[].text;
  // The service layer first converts it to agent_activity to avoid guessing the original JSON for each rendering path of the UI.
  const output = agentTextFromContentField(parsed.content);
  if (!output) {
    return null;
  }
  const thought = stringValue(parsed.thought);
  return {
    kind: "agent_activity",
    content: output,
    ...(thought ? { thought } : {}),
  };
}

function parseJsonRecord(value: string): Record<string, unknown> | null {
  try {
    return asRecord(JSON.parse(value));
  } catch {
    return null;
  }
}

function agentTextFromContentField(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim().length > 0) {
    return value;
  }
  if (!Array.isArray(value)) {
    return undefined;
  }
  const text = value
    .map((item) => stringValue(asRecord(item).text))
    .filter((item): item is string => Boolean(item))
    .join("\n");
  return text || undefined;
}

function permissionRequestToStreamEvent(
  taskId: string,
  request: PixCodePermissionRequestParams,
): PixCodePermissionRequest {
  return {
    type: "permission_request",
    taskId,
    traceId: generateTraceId(taskId),
    requestId: request.requestId,
    description: request.reason || request.toolName,
    kind: request.toolName,
    title: request.toolName,
    options: request.options,
    ...(request.origin ? { origin: request.origin } : {}),
    raw: request,
  };
}

function pendingPermissionToStreamEvent(
  taskId: string,
  permission: PixCodeSessionStateSnapshot["projection"]["pendingPermissions"][number],
): PixCodePermissionRequest {
  return {
    type: "permission_request",
    taskId,
    traceId: generateTraceId(taskId),
    requestId: permission.requestId,
    description: permission.reason || permission.toolName,
    kind: permission.toolName,
    title: permission.toolName,
    options: permission.options,
    ...(permission.origin ? { origin: permission.origin } : {}),
    raw: permission,
  };
}

function userInputRequestToElicitationStreamEvent(
  taskId: string,
  request: PixCodeUserInputRequestParams,
): PixCodeStreamEvent {
  const questions =
    request.questions?.map((question) => ({
      question: question.question,
      header: question.header,
      options: question.options.map((option) => ({
        value: option.value,
        label: option.label,
        description: option.description,
      })),
      ...(question.multiSelect ? { multiSelect: true } : {}),
    })) ?? [];
  const firstQuestion = questions[0];
  const requestSchema = asRecord(request.schema);
  const requestInput = asRecord(request.input);
  const plan =
    requestSchema.interaction === "plan_approval" &&
    typeof requestInput.plan === "string" &&
    requestInput.plan.trim()
      ? requestInput.plan.trim()
      : undefined;
  return {
    type: "elicitation_request",
    taskId,
    traceId: generateTraceId(taskId),
    requestId: request.requestId,
    message: firstQuestion?.question ?? request.prompt ?? "Input required",
    header: firstQuestion?.header,
    options: firstQuestion?.options ?? [],
    ...(firstQuestion?.multiSelect ? { multiSelect: true } : {}),
    ...(questions.length > 0 ? { questions } : {}),
    ...(request.origin ? { origin: request.origin } : {}),
    // The request of ExitPlanMode carries both schema and input; directly take `schema ?? input`
    // input.plan will be lost and the approval projection will therefore lack the body.
    // Only plan is incorporated here, and the data boundaries of ordinary elicitation and other tool inputs are maintained.
    schema: plan ? { ...requestSchema, plan } : (request.schema ?? request.input),
  };
}

function userInputResponseToElicitationStreamEvent(
  taskId: string,
  requestId: string,
  response: PixCodeUserInputResponse,
): Extract<PixCodeStreamEvent, { type: "elicitation_response" }> {
  return {
    type: "elicitation_response",
    taskId,
    traceId: generateTraceId(taskId),
    requestId,
    action: response.action,
    ...(response.content ? { content: response.content } : {}),
  };
}

type PendingElicitationQuestion = {
  question: string;
  header: string;
  options: Array<{ value: string; label: string; description?: string }>;
  multiSelect?: boolean;
};

function pendingUserInputBackedPermissionToElicitationEvent(
  taskId: string,
  permission: PixCodeSessionStateSnapshot["projection"]["pendingPermissions"][number],
): Extract<PixCodeStreamEvent, { type: "elicitation_request" }> | null {
  if (isAskUserQuestionToolName(permission.toolName)) {
    return pendingAskUserQuestionToElicitationEvent(taskId, permission);
  }
  if (isExitPlanModeToolName(permission.toolName)) {
    return pendingExitPlanModeToElicitationEvent(taskId, permission);
  }
  return null;
}

function pendingAskUserQuestionToElicitationEvent(
  taskId: string,
  permission: PixCodeSessionStateSnapshot["projection"]["pendingPermissions"][number],
): Extract<PixCodeStreamEvent, { type: "elicitation_request" }> | null {
  const questions = askUserQuestionInputToElicitationQuestions(permission.input);
  if (questions.length === 0) {
    return null;
  }
  const firstQuestion = questions[0];
  return {
    type: "elicitation_request",
    taskId,
    traceId: generateTraceId(taskId),
    requestId: permission.requestId,
    message: firstQuestion?.question ?? permission.reason,
    header: firstQuestion?.header,
    options: firstQuestion?.options ?? [],
    ...(firstQuestion?.multiSelect ? { multiSelect: true } : {}),
    questions,
    ...(permission.origin ? { origin: permission.origin } : {}),
    schema: permission.input,
  };
}

function pendingExitPlanModeToElicitationEvent(
  taskId: string,
  permission: PixCodeSessionStateSnapshot["projection"]["pendingPermissions"][number],
): Extract<PixCodeStreamEvent, { type: "elicitation_request" }> {
  const questions = createExitPlanModeApprovalQuestions();
  const firstQuestion = questions[0];
  const input = asRecord(permission.input);
  const plan = typeof input.plan === "string" && input.plan.trim() ? input.plan.trim() : undefined;
  return {
    type: "elicitation_request",
    taskId,
    traceId: generateTraceId(taskId),
    requestId: permission.requestId,
    message: firstQuestion.question,
    header: firstQuestion.header,
    options: firstQuestion.options,
    questions,
    ...(permission.origin ? { origin: permission.origin } : {}),
    // The plan approval projection must display the plan text corresponding to this ExitPlanMode;
    // Here only the plan is directionally projected to avoid leaking other permission inputs into the general elicitation schema.
    schema: {
      interaction: "plan_approval",
      toolName: permission.toolName,
      ...(plan ? { plan } : {}),
    },
  };
}

function setTaskBackgroundTaskControlCache(
  cache: Map<string, PixCodeBackgroundTaskControlItem[]> | undefined,
  cacheKey: string,
  jobs: PixCodeBackgroundTaskControlItem[],
) {
  cache?.set(cacheKey, jobs);
}

function updateTaskBackgroundTaskControlCacheFromPayload(
  cache: Map<string, PixCodeBackgroundTaskControlItem[]> | undefined,
  cacheKey: string,
  payload: Record<string, unknown>,
): PixCodeBackgroundTaskControlItem[] | null {
  const parsedJobs = parsePixCodeBackgroundTaskControlItems([payload]);
  if (parsedJobs.length === 0) {
    return null;
  }
  if (!cache) {
    return parsedJobs;
  }
  const nextJobs = mergePixCodeBackgroundTaskControlItems(cache.get(cacheKey) ?? [], parsedJobs);
  cache.set(cacheKey, nextJobs);
  return nextJobs;
}

function createExitPlanModeApprovalQuestions(): [PendingElicitationQuestion] {
  return [
    {
      header: "Plan",
      options: [
        {
          description: "Exit plan mode and start implementation.",
          label: "Approve",
          value: EXIT_PLAN_MODE_APPROVAL_APPROVE,
        },
      ],
      question: EXIT_PLAN_MODE_APPROVAL_QUESTION,
    },
  ];
}

function askUserQuestionInputToElicitationQuestions(input: unknown): PendingElicitationQuestion[] {
  type ElicitationOption = PendingElicitationQuestion["options"][number];
  const questions = asRecord(input).questions;
  if (!Array.isArray(questions)) {
    return [];
  }
  return questions
    .map((question) => {
      const record = asRecord(question);
      const questionText = stringValue(record.question);
      const header = stringValue(record.header) ?? questionText;
      const rawOptions = Array.isArray(record.options) ? record.options : [];
      const options: ElicitationOption[] = rawOptions
        .map((option) => {
          const optionRecord = asRecord(option);
          const label = stringValue(optionRecord.label);
          if (!label) {
            return null;
          }
          const description = stringValue(optionRecord.description);
          const parsedOption: ElicitationOption = {
            value: label,
            label,
            ...(description ? { description } : {}),
          };
          return parsedOption;
        })
        .filter((option): option is ElicitationOption => option !== null);
      if (!questionText || !header || options.length === 0) {
        return null;
      }
      const parsedQuestion: PendingElicitationQuestion = {
        question: questionText,
        header,
        options,
        ...(record.multiSelect === true ? { multiSelect: true } : {}),
      };
      return parsedQuestion;
    })
    .filter((question): question is PendingElicitationQuestion => question !== null);
}

function permissionPayloadToStreamEvent(
  taskId: string,
  traceId: TraceId,
  inputId: InputId | undefined,
  payload: Record<string, unknown>,
): PixCodeStreamEvent {
  return {
    type: "permission_request",
    taskId,
    traceId,
    ...(inputId ? { inputId } : {}),
    requestId: stringValue(payload.requestId) ?? stringValue(payload.toolCallId) ?? "unknown",
    description:
      stringValue(payload.reason) ?? stringValue(payload.toolName) ?? "Permission required",
    kind: stringValue(payload.toolName) ?? "tool",
    title: stringValue(payload.toolName),
    options: permissionOptionsFromPayload(payload),
    raw: payload,
  };
}

function permissionOptionsFromPayload(payload: Record<string, unknown>): PixCodePermissionOption[] {
  return Array.isArray(payload.options) ? (payload.options as PixCodePermissionOption[]) : [];
}

function permissionResolvedPayloadToStreamEvents(
  taskId: string,
  traceId: TraceId,
  inputId: InputId | undefined,
  payload: Record<string, unknown>,
  toolNameById?: Map<string, string>,
): PixCodeStreamEvent[] {
  const toolCallId = stringValue(payload.toolCallId);
  const toolName =
    stringValue(payload.toolName) ?? (toolCallId ? toolNameById?.get(toolCallId) : undefined);
  const decision = stringValue(payload.decision);
  const requestId = stringValue(payload.requestId) ?? toolCallId ?? "unknown";

  if (isUserInputBackedPermissionToolName(toolName)) {
    return [
      {
        type: "elicitation_response",
        taskId,
        traceId,
        ...(inputId ? { inputId } : {}),
        requestId,
        action: decision === "deny" ? "decline" : "accept",
      },
    ];
  }

  const permissionResponse = {
    type: "permission_response",
    taskId,
    traceId,
    ...(inputId ? { inputId } : {}),
    requestId,
    optionId: decision ?? "allow",
    response: {
      decision: decision === "deny" ? "deny" : "allow",
    },
  } as Extract<PixCodeStreamEvent, { type: "permission_response" }>;

  if (decision !== "deny" || !toolCallId) {
    return [permissionResponse];
  }

  // Plan mode and other runtime rejections will issue permission.resolved first.
  // But there may not be a corresponding tool.updated(error) real-time event; only clearing the permission request will cause the started tool to be stuck.
  return [
    permissionResponse,
    {
      type: "tool_call_update",
      taskId,
      traceId,
      ...(inputId ? { inputId } : {}),
      toolId: toolCallId,
      parentToolUseId: parentToolUseIdFromToolPayload(payload),
      status: "failed",
      toolName,
      kind: toolName,
      title: toolName,
      error: stringValue(payload.reason) ?? "Permission denied",
      raw: payload,
    },
  ];
}

function mapSessionInfoLikePayload(
  taskId: string,
  traceId: TraceId,
  inputId: InputId | undefined,
  eventId: string | undefined,
  payload: Record<string, unknown>,
  backgroundTaskControlsByTaskKey?: Map<string, PixCodeBackgroundTaskControlItem[]>,
  cacheKey = taskId,
): PixCodeStreamEvent[] {
  const events: PixCodeStreamEvent[] = [];
  // event.taskId is the external session id; the internal cache must use workspace-aware taskKey.
  // Otherwise, the replayable snapshot seed and subsequent live update will be split into two background job states.
  const backgroundTaskControlCacheKey = cacheKey;
  const tokenUsageDelta = taskTokenUsageDeltaFromPayload(
    taskId,
    traceId,
    inputId,
    eventId,
    payload,
  );
  if (tokenUsageDelta) {
    events.push(tokenUsageDelta);
  }
  const networkDebugStatus = pixcodeTaskNetworkDebugStatusFromPayload({
    taskId,
    traceId,
    ...(inputId ? { inputId } : {}),
    ...(eventId ? { eventId } : {}),
    payload,
  });
  if (networkDebugStatus) {
    events.push(networkDebugStatus);
  }
  const contextUsage = contextUsageFromPayload(payload);
  if (contextUsage) {
    events.push({
      type: "usage_update",
      taskId,
      traceId,
      ...(inputId ? { inputId } : {}),
      used: contextUsage.used,
      size: contextUsage.size,
      cost: contextUsage.cost ?? null,
      ...(contextUsage.cache ? { cache: contextUsage.cache } : {}),
      ...(contextUsage.breakdown ? { breakdown: contextUsage.breakdown } : {}),
    });
  }
  const title = stringValue(payload.title);
  if (title) {
    events.push({
      type: "session_info_update",
      taskId,
      traceId,
      ...(inputId ? { inputId } : {}),
      title,
    });
  }
  const apiRetry = apiRetryFromSessionInfoPayload(payload);
  if (apiRetry !== undefined) {
    events.push({
      type: "session_info_update",
      taskId,
      traceId,
      ...(inputId ? { inputId } : {}),
      apiRetry,
    });
  }
  if ("target" in payload && ("action" in payload || "source" in payload)) {
    events.push({
      type: "session_info_update",
      taskId,
      traceId,
      ...(inputId ? { inputId } : {}),
      target: {
        action: stringValue(payload.action) === "cleared" ? "cleared" : "set",
        source: stringValue(payload.source) === "tool" ? "tool" : "runtime",
        target: payload.target ? fromPixCodeGoal(payload.target as never) : null,
        previousTarget: payload.previousTarget
          ? fromPixCodeGoal(payload.previousTarget as never)
          : undefined,
      },
    });
  }
  const projection = asRecord(payload.projection);
  if (Array.isArray(projection.backgroundJobs)) {
    const jobs = parsePixCodeBackgroundTaskControlItems(projection.backgroundJobs);
    setTaskBackgroundTaskControlCache(
      backgroundTaskControlsByTaskKey,
      backgroundTaskControlCacheKey,
      jobs,
    );
    events.push({
      type: "background_bash_jobs_update",
      taskId,
      traceId,
      ...(inputId ? { inputId } : {}),
      jobs,
    });
  }
  const backgroundJobUpdate = updateTaskBackgroundTaskControlCacheFromPayload(
    backgroundTaskControlsByTaskKey,
    backgroundTaskControlCacheKey,
    payload,
  );
  if (backgroundJobUpdate) {
    events.push({
      type: "background_bash_jobs_update",
      taskId,
      traceId,
      ...(inputId ? { inputId } : {}),
      jobs: backgroundJobUpdate,
    });
  }
  return events;
}

function taskTokenUsageDeltaFromPayload(
  taskId: string,
  traceId: TraceId,
  inputId: InputId | undefined,
  eventId: string | undefined,
  payload: Record<string, unknown>,
): Extract<PixCodeStreamEvent, { type: "task_token_usage_delta" }> | null {
  if (!isModelCompleteUsagePayload(payload)) {
    return null;
  }
  const usage = usageFromPayload(payload.usage);
  if (!usage || usage.totalTokens <= 0) {
    return null;
  }
  const querySource = stringValue(payload.querySource);
  const queryId = stringValue(payload.queryId);
  // The accumulated Token should be updated in real time following each model completion, rather than waiting for the entire round of task_complete summary;
  // eventId is a stable single event identifier of the protocol stream. Using it to remove duplicates can avoid repeated accounting by front and back monitors.
  const eventKey =
    eventId ??
    `${traceId}:${inputId ?? "no-input"}:${queryId ?? "no-query"}:${querySource ?? "unknown"}:${usage.inputTokens}:` +
      `${usage.outputTokens}:${usage.totalTokens}`;
  return {
    type: "task_token_usage_delta",
    taskId,
    traceId,
    ...(inputId ? { inputId } : {}),
    ...(queryId ? { queryId } : {}),
    eventKey,
    ...(eventId ? { eventId } : {}),
    ...(querySource ? { querySource } : {}),
    usage,
  };
}

function isModelCompleteUsagePayload(payload: Record<string, unknown>): boolean {
  if (!("usage" in payload)) {
    return false;
  }
  return (
    stringValue(payload.stopReason) !== undefined ||
    "contextWindow" in payload ||
    stringValue(payload.querySource) !== undefined
  );
}

function apiRetryFromSessionInfoPayload(
  payload: Record<string, unknown>,
): PixCodeApiRetryStatus | null | undefined {
  if ("apiRetry" in payload) {
    return normalizePixCodeApiRetryStatus(payload.apiRetry);
  }

  const runtimeRetry = normalizePixCodeApiRetryStatus(asRecord(payload.runtime).apiRetry);
  if (runtimeRetry !== undefined) {
    return runtimeRetry;
  }

  const metaRetry = normalizePixCodeApiRetryStatus(
    asRecord(asRecord(payload._meta).pixcode).apiRetry,
  );
  if (metaRetry !== undefined) {
    return metaRetry;
  }

  return (
    pixcodeApiRetryFromStreamRecoveryPayload(payload) ??
    pixcodeApiRetryFromModelNetworkStatusPayload(payload)
  );
}

function recordAgentModelNetworkTelemetry(event: PixCodeSessionEvent): void {
  const observation = agentModelNetworkObservationFromEvent(event);
  if (!observation) {
    return;
  }
  try {
    emitNetworkTelemetryObservation(observation);
  } catch (error) {
    // Reason for repair: Agent model network telemetry is a bypass indicator, and sink exceptions cannot affect the main session message flow.
    logger.warn(undefined, "Report agent model network telemetry failure", error);
  }
}

function agentModelNetworkObservationFromEvent(
  event: PixCodeSessionEvent,
): NetworkObservation | null {
  const payload = asRecord(event.payload);
  const type = stringValue(payload.type);
  if (type !== "model_request_completed" && type !== "model_request_failed") {
    return null;
  }
  // Reason for repair: retryable failed is just an intermediate attempt of the same logical request, and the final completed/failed will bring the total attempt.
  // If we also count here, the success rate, failure rate and retry rate will be amplified at the same time.
  if (type === "model_request_failed" && booleanValue(payload.retryable) === true) {
    return null;
  }

  const durationMs = Math.max(0, Math.round(numberValue(payload.durationMs) ?? 0));
  const statusCode = nonNegativeIntegerValue(payload.statusCode);
  const ok = type === "model_request_completed";
  return {
    transport: "http",
    interface: buildAgentModelNetworkInterface(payload),
    durationMs,
    ok,
    ...(statusCode !== undefined ? { statusCode } : {}),
    ...(ok ? {} : { errorKind: classifyAgentModelNetworkError(payload, statusCode) }),
    attempt: positiveIntegerValue(payload.attempt) ?? 1,
  };
}

function buildAgentModelNetworkInterface(payload: Record<string, unknown>): string {
  const providerKind = safeNetworkDimension(stringValue(payload.providerKind)) ?? "unknown";
  const transport = safeNetworkDimension(stringValue(payload.transport)) ?? "unknown";
  const base = normalizeAgentModelBaseUrl(stringValue(payload.baseURL));
  return `pixcode_agent.model.${providerKind}.${transport}.${base}`;
}

function normalizeAgentModelBaseUrl(value: string | undefined): string {
  if (!value) {
    return "unknown";
  }
  try {
    const parsed = new URL(value);
    const pathname = parsed.pathname.replace(/\/+$/u, "") || "/";
    const safePath = pathname.length > 80 ? `${pathname.slice(0, 80)}...` : pathname;
    return `${parsed.host}${safePath}`;
  } catch {
    return safeNetworkDimension(value, 120) ?? "unknown";
  }
}

function safeNetworkDimension(value: string | undefined, maxLength = 48): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) {
    return undefined;
  }
  const safe = trimmed.replace(/[?#[\]{}|\\^`"'<>\s]+/gu, "_");
  return safe.length > maxLength ? `${safe.slice(0, maxLength)}...` : safe;
}

function classifyAgentModelNetworkError(
  payload: Record<string, unknown>,
  statusCode: number | undefined,
): string {
  const reason = stringValue(payload.reason);
  switch (reason) {
    case "timeout":
    case "stream_idle_timeout":
      return "timeout";
    case "network_error":
    case "stale_connection":
      return "connection_reset";
    case "proxy_error":
      return "proxy_error";
    case "tls_error":
      return "tls_error";
    default:
      if (statusCode !== undefined && statusCode >= 500) {
        return "server_error";
      }
      if (statusCode !== undefined && statusCode >= 400) {
        return "client_error";
      }
      return "other";
  }
}

type ContextUsageUpdate = Pick<
  Extract<PixCodeStreamEvent, { type: "usage_update" }>,
  "used" | "size" | "cost" | "cache" | "breakdown"
>;

function contextUsageFromProjection(
  projection: PixCodeSessionStateSnapshot["projection"],
): ContextUsageUpdate | null {
  if (projection.contextWindow <= 0 || projection.contextUsed <= 0) {
    return null;
  }
  return {
    used: projection.contextUsed,
    size: projection.contextWindow,
    cost: null,
  };
}

function contextUsageFromRuntime(
  runtimeUsage: PixCodeSessionStateSnapshot["runtime"]["contextUsage"] | undefined,
): ContextUsageUpdate | null {
  if (!runtimeUsage || runtimeUsage.size <= 0 || runtimeUsage.used <= 0) {
    return null;
  }
  // When session resumes, the protocol projection may not have replayed the main round usage.
  // runtime.contextUsage comes from persistent assistant token records and should be used first to restore the old task UI.
  return {
    used: runtimeUsage.used,
    size: runtimeUsage.size,
    cost: runtimeUsage.cost ?? null,
    ...(runtimeUsage.cache ? { cache: runtimeUsage.cache } : {}),
    ...(runtimeUsage.breakdown ? { breakdown: runtimeUsage.breakdown } : {}),
  };
}

function contextUsageFromPayload(payload: Record<string, unknown>): ContextUsageUpdate | null {
  const projection = asRecord(payload.projection);
  const usage = asRecord(payload.usage);
  const size = numberValue(payload.contextWindow ?? projection.contextWindow);
  const explicitUsed = numberValue(payload.contextUsed ?? projection.contextUsed);
  const useModelUsageForContext = shouldUseModelUsageForContext(payload);
  const modelUsageUsed = useModelUsageForContext ? contextUsageTokensFromPayload(usage) : undefined;
  const used =
    modelUsageUsed ??
    // When the main round model returns usage, it must be based on the real network token statistics;
    // The context window is an input + output shared window, and meter can no longer be rendered using inputTokens alone.
    // projection.contextUsed is the runtime estimate/recovery source of truth, only falling back when usage is missing.
    explicitUsed;
  if (size === undefined || size <= 0) {
    return null;
  }
  // In session.updated of PixCode Protocol, contextUsed/contextWindow is the projection fact source;
  // The old task stream only recognizes usage_update. If the adapter does not convert it, the context meter in the lower right corner will never get the data.
  // used=0 only indicates initialization or exception coverage, and cannot be rendered into a usable context meter.
  if (used === undefined || used <= 0) {
    return null;
  }
  return {
    used,
    size,
    cost: null,
    ...(useModelUsageForContext ? optionalContextCacheUsageFromPayload(payload, usage) : {}),
    ...(useModelUsageForContext ? optionalContextUsageBreakdownFromPayload(payload) : {}),
  };
}

function optionalContextUsageBreakdownFromPayload(
  payload: Record<string, unknown>,
): Pick<ContextUsageUpdate, "breakdown"> {
  const parsed = pixcodeContextUsageBreakdownSchema.safeParse(payload.contextUsageBreakdown);
  return parsed.success && parsed.data.length > 0 ? { breakdown: parsed.data } : {};
}

function contextUsageTokensFromPayload(usage: Record<string, unknown>): number | undefined {
  const inputTokens = positiveIntegerValue(usage.inputTokens ?? usage.input);
  if (inputTokens !== undefined) {
    // AI SDK v6 has incorporated Anthropic cache read/write into inputTokens.
    // The adapter only needs to add output; adding cacheReadTokens will make the input field context meter larger.
    return inputTokens + (nonNegativeIntegerValue(usage.outputTokens ?? usage.output) ?? 0);
  }

  const totalTokens = positiveIntegerValue(usage.totalTokens ?? usage.total);
  if (totalTokens !== undefined) {
    return totalTokens;
  }

  const cacheTokens =
    (nonNegativeIntegerValue(usage.cachedReadTokens ?? usage.cacheReadTokens) ?? 0) +
    (nonNegativeIntegerValue(usage.cachedWriteTokens ?? usage.cacheWriteTokens) ?? 0);
  return cacheTokens > 0
    ? cacheTokens + (nonNegativeIntegerValue(usage.outputTokens ?? usage.output) ?? 0)
    : undefined;
}

function optionalContextCacheUsageFromPayload(
  payload: Record<string, unknown>,
  usage: Record<string, unknown>,
): Pick<ContextUsageUpdate, "cache"> {
  const cache = contextCacheUsageFromPayload(payload, usage);
  return cache ? { cache } : {};
}

function shouldUseModelUsageForContext(payload: Record<string, unknown>): boolean {
  const querySource = stringValue(payload.querySource);
  // Only inputTokens requested by the main session model represent the currently visible context.
  // Even if sidecar requests such as title, compression, prompt enhance, etc. include contextWindow, they cannot cover the input field context meter.
  return querySource === undefined || querySource === "main_turn";
}

function contextCacheUsageFromPayload(
  payload: Record<string, unknown>,
  usage: Record<string, unknown>,
): ContextUsageUpdate["cache"] {
  const aggregate = asRecord(payload.cacheHit);
  if (Object.keys(aggregate).length > 0) {
    const inputTokens = nonNegativeIntegerValue(aggregate.inputTokens) ?? 0;
    const cacheReadTokens = nonNegativeIntegerValue(aggregate.cacheReadTokens) ?? 0;
    const cacheWriteTokens = nonNegativeIntegerValue(aggregate.cacheWriteTokens) ?? 0;
    const latestHitRate = numberValue(aggregate.latestHitRate);
    const hitRate = numberValue(aggregate.hitRate);
    const hitRateRequestCount = nonNegativeIntegerValue(aggregate.hitRateRequestCount);
    const totalInputTokens = nonNegativeIntegerValue(aggregate.totalInputTokens);
    const totalCacheReadTokens = nonNegativeIntegerValue(aggregate.totalCacheReadTokens);
    const totalCacheWriteTokens = nonNegativeIntegerValue(aggregate.totalCacheWriteTokens);
    return {
      inputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      ...(latestHitRate !== undefined ? { latestHitRate: Math.max(0, latestHitRate) } : {}),
      ...(hitRateRequestCount !== undefined ? { hitRateRequestCount } : {}),
      ...(totalInputTokens !== undefined ? { totalInputTokens } : {}),
      ...(totalCacheReadTokens !== undefined ? { totalCacheReadTokens } : {}),
      ...(totalCacheWriteTokens !== undefined ? { totalCacheWriteTokens } : {}),
      hitRate: hitRate !== undefined ? Math.max(0, hitRate) : null,
    };
  }

  const hasCacheRead = "cachedReadTokens" in usage || "cacheReadTokens" in usage;
  const hasCacheWrite = "cachedWriteTokens" in usage || "cacheWriteTokens" in usage;
  const hasHitRate = "cacheHitRate" in usage || "hitRate" in usage;
  if (!hasCacheRead && !hasCacheWrite && !hasHitRate) {
    return undefined;
  }
  const inputTokens = nonNegativeIntegerValue(usage.inputTokens ?? usage.input) ?? 0;
  const cacheReadTokens =
    nonNegativeIntegerValue(usage.cachedReadTokens ?? usage.cacheReadTokens) ?? 0;
  const cacheWriteTokens =
    nonNegativeIntegerValue(usage.cachedWriteTokens ?? usage.cacheWriteTokens) ?? 0;
  const explicitHitRate = numberValue(usage.cacheHitRate ?? usage.hitRate);
  return {
    inputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    latestHitRate:
      explicitHitRate !== undefined
        ? Math.max(0, explicitHitRate)
        : inputTokens > 0
          ? cacheReadTokens / inputTokens
          : null,
    // The UI displays the hit rate returned by the agent/app protocol; when the provider does not provide it directly,
    // On the adapter side, press provider usage to normalize once to prevent each UI entry from repeatedly understanding the token field.
    hitRate:
      explicitHitRate !== undefined
        ? Math.max(0, explicitHitRate)
        : inputTokens > 0
          ? cacheReadTokens / inputTokens
          : null,
  };
}

function usageFromPayload(value: unknown): PixCodeUsage | undefined {
  const usage = asRecord(value);
  if (Object.keys(usage).length === 0) {
    return undefined;
  }
  const inputTokens = numberValue(usage.inputTokens ?? usage.input) ?? 0;
  const outputTokens = numberValue(usage.outputTokens ?? usage.output) ?? 0;
  const reasoningTokens = numberValue(usage.reasoningTokens ?? usage.reasoning);
  const cachedInputTokens = numberValue(usage.cachedReadTokens ?? usage.cacheReadTokens);
  const cachedWriteInputTokens = numberValue(usage.cachedWriteTokens ?? usage.cacheWriteTokens);
  const inputSideTokens =
    inputTokens > 0 ? inputTokens : (cachedInputTokens ?? 0) + (cachedWriteInputTokens ?? 0);
  const totalTokens =
    numberValue(usage.totalTokens ?? usage.total) ?? inputSideTokens + outputTokens;
  return {
    inputTokens,
    outputTokens,
    totalTokens,
    reasoningTokens,
    cachedInputTokens,
    cachedWriteInputTokens,
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function isAskUserQuestionToolName(value: string | undefined): boolean {
  return value === ASK_USER_QUESTION_TOOL_NAME;
}

function isExitPlanModeToolName(value: string | undefined): boolean {
  return value === EXIT_PLAN_MODE_TOOL_NAME;
}

function isUserInputBackedPermissionToolName(value: string | undefined): boolean {
  return isAskUserQuestionToolName(value) || isExitPlanModeToolName(value);
}

function numberValue(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function nonNegativeIntegerValue(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : undefined;
}

function positiveIntegerValue(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : undefined;
}

function booleanValue(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function timelineStatusValue(value: unknown): PixCodeTimelineStatus | undefined {
  return value === "started" ||
    value === "retrying" ||
    value === "skipped" ||
    value === "completed" ||
    value === "failed" ||
    value === "interrupted"
    ? value
    : undefined;
}

function timelineTriggerValue(value: unknown): PixCodeTimelineTrigger | undefined {
  return value === "manual" ||
    value === "auto" ||
    value === "reactive" ||
    value === "partial" ||
    value === "session_memory"
    ? value
    : undefined;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function turnSteerSourceValue(value: unknown): PixCodeTurnSteerSource | undefined {
  return value === "plan_approval_feedback" || value === "workflow_refine_feedback"
    ? value
    : undefined;
}

function turnSteerCommandKindValue(value: unknown): PixCodeTurnSteerCommandKind | undefined {
  return value === "sendGoalCommand" || value === "sendText" || value === "compact"
    ? value
    : undefined;
}
