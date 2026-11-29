import {
  createMessageId,
  createSessionId,
  STREAM_RECOVERY_DISCARDED_ERROR_NAME,
  traceContextToLogContext,
} from "../deps.js";
import type { MessageId, MessageWithParts, SessionId, TraceContext } from "../deps.js";
import type { BackgroundResultOriginMeta, ToolStateCompleted } from "@pixcode/contracts";
import { createRuntimeCommandId, type TaskNotificationRuntimeCommand } from "../command-queue.js";
import { runtimeInputMetadata } from "../../agent/runtime-input-presentation.js";
import type { AgentRuntimeInternal } from "../internal.js";
import type { SealBackgroundTaskNotificationsInput } from "../types.js";
import { shouldSuppressSealedSubagentBashNotification } from "../../runtime-task/notification-policy.js";
import { joinTaskNotificationBatch } from "../../runtime-task/notification.js";
import { formatLocalAgentTaskNotification } from "../../subagent/completion-notification.js";
import {
  hasStructuredSubagentFacts,
  readLegacySubagentRunMetadata,
  readSubagentRunMetadata,
  type SubagentRunMetadata,
} from "../../subagent/runner.js";
import { isSubagentDispatchToolName } from "../../tool/compat.js";
import { isBackgroundSubagentStallReminderCurrent } from "../../subagent/background-stall.js";

export function enqueueBackgroundTaskNotification(
  this: AgentRuntimeInternal,
  notification: {
    originMeta?: BackgroundResultOriginMeta;
    taskId?: string;
    text: string;
    toolName?: string;
    traceContext: TraceContext;
  },
): void {
  if (this.shuttingDown) {
    // Defense direct call path: During session teardown, only the task status is allowed to be closed, and the model round cannot be started again.
    this.logger?.info?.("Dropped background task notification during runtime shutdown", {
      ...traceContextToLogContext(notification.traceContext),
      event: "runtime.background_task_notification.shutdown_dropped",
      module: "core.runtime",
      taskId: notification.taskId,
      toolName: notification.toolName,
    });
    return;
  }
  const task = notification.taskId ? this.runtimeTaskRegistry.get(notification.taskId) : undefined;
  const branchGeneration = task?.branchGeneration ?? this.branchGeneration;
  if (branchGeneration !== this.branchGeneration) {
    this.logger?.debug("Dropped stale-branch background task notification", {
      ...traceContextToLogContext(notification.traceContext),
      branchGeneration,
      currentBranchGeneration: this.branchGeneration,
      event: "runtime.background_task_notification.stale_branch_dropped",
      module: "core.runtime",
      taskId: notification.taskId,
    });
    return;
  }
  const commandId = createRuntimeCommandId();
  this.enqueueRuntimeCommand({
    branchGeneration,
    createdAt: new Date(),
    id: commandId,
    mode: "task-notification",
    priority: "next",
    source: "background_task",
    originMeta: notification.originMeta,
    taskId: notification.taskId,
    text: notification.text,
    toolName: notification.toolName,
    traceContext: notification.traceContext,
  });
  // wake is entered into the ledger (admitted). The runtime command queue is purely memory-based, and the ledger is unique
  // Durable traces - after a crash and restart, the background child process is dead and the notification cannot be recovered. Resume will remove the remaining
  // The closure of admitted is discarded(session_resumed) (leaving traces is not silent, the same semantics).
  const admission = this.sessionStore?.saveSessionInput?.({
    id: String(commandId),
    sessionID: this.sessionId,
    kind: "backgroundNotification",
    delivery: "queue",
    payload: {
      text: notification.text,
      ...(notification.taskId ? { taskId: notification.taskId } : {}),
      ...(notification.originMeta ? { originMeta: notification.originMeta } : {}),
    },
  });
  if (admission) {
    rememberBackgroundNotificationAdmission(this, String(commandId), admission);
    void this.trackResidencyBlockingWork(admission).catch((error) => {
      this.logger?.warn("Failed to admit background notification to ledger", {
        ...traceContextToLogContext(notification.traceContext),
        errorMessage: error instanceof Error ? error.message : String(error),
        event: "session_input.admit_failed",
        module: "core.runtime",
        status: "failed",
      });
    });
  }
}

export function sealBackgroundTaskNotifications(
  this: AgentRuntimeInternal,
  input: SealBackgroundTaskNotificationsInput,
): void {
  if (this.config.taskType !== "subagent_child") return;
  this.backgroundTaskNotificationsSealed = true;
  this.backgroundTaskNotificationSealReason = input.reason;
  this.logger?.info?.("Subagent runtime background task notifications sealed", {
    ...traceContextToLogContext(input.traceContext ?? this.rootTraceContext),
    event: "runtime.background_task_notifications.sealed",
    module: "core.runtime",
    reason: input.reason,
  });
}

export async function persistBackgroundTaskNotificationCommand(
  this: AgentRuntimeInternal,
  command: TaskNotificationRuntimeCommand,
): Promise<MessageId> {
  const persisted = await persistBackgroundTaskNotificationBatch.call(this, [command], true);
  return persisted.messageId;
}

export interface PersistedBackgroundTaskNotificationBatch {
  /** Only present if the entire batch of sources is consistent; mixed/missing sources cannot be inferred from representative tasks. */
  backgroundSource?: BackgroundResultOriginMeta["backgroundSource"];
  messageId: MessageId;
  originMeta?: BackgroundResultOriginMeta;
  text: string;
}

const MAX_BACKGROUND_RESULT_TITLES = 3;

function resolveBackgroundTaskNotificationSource(
  commands: readonly [TaskNotificationRuntimeCommand, ...TaskNotificationRuntimeCommand[]],
): BackgroundResultOriginMeta["backgroundSource"] | undefined {
  // The no-progress reminder is not a background result: don't let it count this round as "evoked by subagent completion"
  // (message_source=background_subagent). Whole batch only reminder without source (!3563 review SG-01).
  const results = commands.filter((command) => command.originMeta?.subagentStall === undefined);
  const source = results[0]?.originMeta?.backgroundSource;
  if (!source || results.some((command) => command.originMeta?.backgroundSource !== source)) {
    // Display metadata only retains representative tasks, and the first source cannot be regarded as the entire batch of causal sources;
    // Leave blank for mixed or missing sources to avoid notification arrival order changing message_source.
    return undefined;
  }
  return source;
}

export function resolveBackgroundTaskNotificationOriginMeta(
  commands: readonly [TaskNotificationRuntimeCommand, ...TaskNotificationRuntimeCommand[]],
): BackgroundResultOriginMeta | undefined {
  // Single item: originMeta is fully transparently transmitted, and workflowNotification payload is free (the only data source for manifest rendering).
  if (commands.length === 1) return commands[0].originMeta;

  const originMetas: BackgroundResultOriginMeta[] = [];
  for (const command of commands) {
    const originMeta = command.originMeta;
    if (!originMeta?.workId.trim() || !originMeta.title.trim()) return undefined;
    originMetas.push(originMeta);
  }

  const representative = originMetas[0];
  if (!representative) return undefined;
  const visibleTitles = originMetas
    .slice(0, MAX_BACKGROUND_RESULT_TITLES)
    .map((originMeta) => originMeta.title.trim());
  const remainingCount = originMetas.length - visibleTitles.length;
  const title = [...visibleTitles, ...(remainingCount > 0 ? [`+${remainingCount}`] : [])].join(
    " · ",
  );

  // If originMeta is discarded directly after multiple notifications share a turn, the background result will degrade to
  // Normal assistant rendering. Here, the display anchor point of the first task is reused and only the title is synthesized without introducing batch schema.
  //
  // The workflowNotification payload is **deliberately not synthesized**: the manifest corresponds to "one round ↔ one". This relationship does not hold in batches - the first item is falsely reported.
  // The payload is worse than the whole round degenerating into a bare header line. Only keep the three base fields {backgroundSource, title, workId},
  // The entire round is accordingly returned to the status quo title line.
  return {
    backgroundSource: representative.backgroundSource,
    title,
    workId: representative.workId,
  };
}

const TASK_NOTIFICATION_OPEN = "<task-notification>";

/**
 * The standard `<task-notification>` is ranked first, and other text such as no progress reminder, workflow running notification, etc. is ranked behind (each remains
 * original order). Reason for fix: App and V4 product projections are only parsed one by one when the entire input begins with `<task-notification>`
 * Final state; if the first item in the batch is a reminder, the final states of other Agents in the same batch will not be updated to their toolbars.
 * The originMeta for display (title order, workId representing the task) is taken in the same order, and the title will not start with "no progress".
 * But the main text is the final state first.
 */
function orderTaskNotificationsForParsing(
  commands: readonly [TaskNotificationRuntimeCommand, ...TaskNotificationRuntimeCommand[]],
): [TaskNotificationRuntimeCommand, ...TaskNotificationRuntimeCommand[]] {
  const isNotification = (command: TaskNotificationRuntimeCommand) =>
    command.text.trimStart().startsWith(TASK_NOTIFICATION_OPEN);
  return [
    ...commands.filter(isNotification),
    ...commands.filter((command) => !isNotification(command)),
  ] as [TaskNotificationRuntimeCommand, ...TaskNotificationRuntimeCommand[]];
}

export async function persistBackgroundTaskNotificationBatch(
  this: AgentRuntimeInternal,
  commands: readonly [TaskNotificationRuntimeCommand, ...TaskNotificationRuntimeCommand[]],
  midTurn = false,
): Promise<PersistedBackgroundTaskNotificationBatch> {
  const firstCommand = commands[0];
  const backgroundSource = resolveBackgroundTaskNotificationSource(commands);
  const ordered = orderTaskNotificationsForParsing(commands);
  const originMeta = resolveBackgroundTaskNotificationOriginMeta(ordered);
  const texts = ordered.map((command) => command.text);
  // The input text in this round is still connected with "\n\n", and the App parses the task cards one by one accordingly.
  const text = joinTaskNotificationBatch(texts);
  // Reason for repair: The entire batch was originally saved as a connection string. During projection, press <task-notification> at the beginning to guess the boundary of each string;
  // If the workflow running notification does not start with it, it will be merged into the package of the previous notification. Change each notification of the idle batch to the same message
  // A text block, what the model sees and what is read back by cold recovery are packaged in blocks, and the boundaries are not guessed. In the middle of the round, each team will be notified to join the team individually, not in batches.
  const blocks = !midTurn && texts.length > 1 ? texts : undefined;
  await this.ensureContextInitialized(firstCommand.traceContext);
  const messageID = createMessageId();
  const inputPresentation = midTurn ? "task_notification_steer" : "task_notification";
  this.messageHistory.addUser(
    blocks ? blocks.map((block) => ({ type: "text" as const, text: block })) : text,
    runtimeInputMetadata(inputPresentation),
  );
  await this.persistSyntheticUserNoticeForSession({
    messageID,
    metadata: {
      inputPresentation,
      ...(originMeta ? { originMeta } : {}),
      visibility: "model-only",
    },
    sessionId: this.sessionId,
    source: "background_task",
    text: blocks ?? text,
    traceContext: firstCommand.traceContext,
    visibility: "model-only",
  });
  // outer drain used to persist items one by one and start the model wheel one by one, and the number of pending items would be linearly enlarged.
  // number of requests. Only one synthetic message is written in the entire batch, while still settling the ledger identity item by item.
  for (const command of commands) {
    await this.sessionStore
      ?.markSessionInputPromoted?.({
        id: String(command.id),
        sessionID: this.sessionId,
        promotedMessageID: messageID,
      })
      .catch((error) => {
        this.logger?.warn("Failed to mark background notification promoted", {
          ...traceContextToLogContext(command.traceContext),
          commandId: command.id,
          errorMessage: error instanceof Error ? error.message : String(error),
          event: "session_input.promote_mark_failed",
          module: "core.runtime",
          status: "failed",
        });
      });
  }
  return {
    ...(backgroundSource ? { backgroundSource } : {}),
    messageId: messageID,
    ...(originMeta ? { originMeta } : {}),
    text,
  };
}

/**
 * The input (saveSessionInput) is asynchronous, and it may not be finished when it is dequeued and discarded: wait for it first, and then settle, otherwise the settle will fail.
 * Subsequent writes of admitted remain in the ledger forever. According to the runtime, it will be deleted after the entry is completed and will not grow with the session.
 */
const backgroundNotificationAdmissions = new WeakMap<object, Map<string, Promise<unknown>>>();

function rememberBackgroundNotificationAdmission(
  runtime: AgentRuntimeInternal,
  commandId: string,
  admission: Promise<unknown>,
): void {
  let admissions = backgroundNotificationAdmissions.get(runtime);
  if (!admissions) {
    admissions = new Map();
    backgroundNotificationAdmissions.set(runtime, admissions);
  }
  const pending = admission.catch(() => undefined);
  admissions.set(commandId, pending);
  void pending.then(() => {
    if (admissions.get(commandId) === pending) admissions.delete(commandId);
  });
}

/**
 * The notification of dequeuing and discarding should be settled as discarded in the ledger (!3563 review fourth round CR-02): the memory command has been removed, and the remaining
 * Admitted will be regarded as unprocessed input by the session resident pool, blocking the automatic reloading of the plug-in when idle, and will not close until the next resume.
 * Settlement counts as resident blocking work and will not be misjudged as idle until completed.
 */
function settleDroppedBackgroundNotification(
  runtime: AgentRuntimeInternal,
  command: TaskNotificationRuntimeCommand,
  reason: string,
): void {
  const settle = runtime.sessionStore?.settleSessionInput;
  if (!settle) return;
  const commandId = String(command.id);
  const work = (async () => {
    // Dequeuing may occur in the same synchronization slice as enqueueing (enqueueing starts when idle), and enqueue has not been called yet.
    // saveSessionInput: Give up a microtask and wait until the queue synchronization piece is completed and the account is registered before taking it.
    await Promise.resolve();
    await backgroundNotificationAdmissions.get(runtime)?.get(commandId);
    await settle.call(runtime.sessionStore, {
      id: commandId,
      sessionID: runtime.sessionId,
      status: "discarded",
      reason,
    });
  })();
  const tracked = runtime.trackResidencyBlockingWork?.(work) ?? work;
  void tracked.catch((error: unknown) => {
    runtime.logger?.warn("Failed to settle dropped background notification", {
      ...traceContextToLogContext(command.traceContext),
      commandId,
      errorMessage: error instanceof Error ? error.message : String(error),
      event: "session_input.settle_failed",
      module: "core.runtime",
      reason,
      status: "failed",
    });
  });
}

export function shouldSuppressTaskNotificationRuntimeCommand(
  this: AgentRuntimeInternal,
  command: TaskNotificationRuntimeCommand,
): boolean {
  const registryTask = command.taskId ? this.runtimeTaskRegistry.get(command.taskId) : undefined;
  // The no-progress reminder is no longer valid when dequeued (the agent has ended, has new progress, is waiting for approval, or has been restored to a new execution): discarded.
  // The final state notification will be delivered separately, and the model will not read the outdated "no progress" first.
  const stall = command.originMeta?.subagentStall;
  if (stall !== undefined && !isBackgroundSubagentStallReminderCurrent(registryTask, stall)) {
    this.logger?.info?.("Dropped stale background subagent stall reminder", {
      ...traceContextToLogContext(command.traceContext),
      commandId: command.id,
      event: "runtime.background_task_notification.stall_reminder_stale",
      module: "core.runtime",
      taskId: command.taskId,
      taskStatus: registryTask?.status,
    });
    settleDroppedBackgroundNotification(this, command, "subagent_stall_reminder_stale");
    return true;
  }
  if (
    !shouldSuppressSealedSubagentBashNotification({
      isSubagentChildRuntime: this.config.taskType === "subagent_child",
      notificationSealed: this.backgroundTaskNotificationsSealed,
      registryTask,
      toolName: command.toolName,
    })
  ) {
    return false;
  }

  this.logger?.info?.("Suppressed sealed subagent background Bash notification", {
    ...traceContextToLogContext(command.traceContext),
    commandId: command.id,
    event: "runtime.background_task_notification.suppressed",
    module: "core.runtime",
    reason: this.backgroundTaskNotificationSealReason,
    taskId: command.taskId,
    toolName: command.toolName,
  });
  settleDroppedBackgroundNotification(this, command, "subagent_notifications_sealed");
  return true;
}

const PREVIOUS_RUNTIME_EXIT_REASON = "the PixCode runtime process exited before it finished";
const BACKGROUND_LAUNCH_ACK_PREFIX = "Async agent launched successfully.";
// Only recognize the task-id in the `<task-notification>` block: no progress reminder (`<background-agent-stall>`) also carries the same one
// task-id, but it is not a final notification, and the Agent that has received the reminder before the crash cannot be regarded as "notified".
const TASK_NOTIFICATION_ID_PATTERN =
  /<task-notification>(?:(?!<\/task-notification>)[\s\S])*?<task-id>([^<]+)<\/task-id>/g;

interface PreviousRuntimeBackgroundLaunch {
  agentId: string;
  childSessionId: string;
  /** Receipts from old parts may not have output_file lines (the parent agent does not have Read/Bash). */
  outputFile?: string;
  /** Read metadata.json in the output directory: new parts are only read according to the noted outputFile, and old parts are found according to the original logic. */
  readRun: () => Promise<SubagentRunMetadata | undefined>;
}

/**
 * The identity, child and output file of the Agent part started in the background; undefined is returned if it is not started in the background.
 *
 * Reason for repair (2026-11-10): It was originally based on the startup receipt prefix to determine the background startup, and then used regular expressions to get the agentId and
 * output_file; when the parent agent does not have Read/Bash, the receipt does not contain the output_file line, and the directory can only be guessed based on the current configuration. New part read only
 * The Agent tool resolves structured facts written into part.metadata and does not parse the receipt text.
 *
 * Reason for repair (2026-11-11): When only structured fields are recognized, old parts written before the upgrade are skipped. v3.18.0 crash legacy, after upgrade
 * In the open session, the sub-session directory displays the Agent as terminated according to the old logic, but the model does not receive the "interrupted" reminder and will wait for its report.
 * Old parts without structured fields read receipts according to the original logic, exactly the same as before the introduction of these fields; the old and new criteria are shared with sub-session directory queries
 * hasStructuredSubagentFacts.
 */
function previousRuntimeBackgroundLaunch(
  partMetadata: Record<string, unknown> | undefined,
  state: ToolStateCompleted,
  legacyOutputRoot: { outputRootDir?: string; parentSessionId: string },
): PreviousRuntimeBackgroundLaunch | undefined {
  if (hasStructuredSubagentFacts(partMetadata)) {
    if (partMetadata.background !== true) return undefined;
    const { agentId, childSessionId, outputFile } = partMetadata;
    return {
      agentId,
      childSessionId,
      outputFile,
      readRun: () => readSubagentRunMetadata({ agentId, outputFile }),
    };
  }
  const output = state.output;
  if (typeof output !== "string" || !output.startsWith(BACKGROUND_LAUNCH_ACK_PREFIX)) {
    return undefined;
  }
  const agentId = output.match(/(?:^|\n)agentId:\s*([^\s(]+)/)?.[1];
  if (!agentId) return undefined;
  // Get to the end of the line: Windows user directories may have spaces.
  const outputFile = output.match(/(?:^|\n)output_file:[ \t]*([^\r\n]+)/)?.[1]?.trim();
  const metadata = { ...partMetadata, ...state.metadata };
  const childSessionId =
    typeof metadata.childSessionId === "string"
      ? metadata.childSessionId
      : createSessionId(`subagent_${agentId}`);
  return {
    agentId,
    childSessionId,
    outputFile,
    readRun: () => readLegacySubagentRunMetadata({ agentId, outputFile, ...legacyOutputRoot }),
  };
}

/**
 * Agents that are still running in the background when the previous generation runtime process exits and do not return results are summarized into the text of the reminder to the model.
 *
 * Background: The parent session of the same workspace and all background Agents run in the same process, and the process crashes (such as system memory exhaustion)
 * Then the child ends, but there is no task-notification; the model only sees "Started in the background" and will wait or investigate by itself.
 * Here, reconciliation is performed when the parent session is restored: the background startup is earlier than the startup of this process, the registry of this process does not have this task, and the transcript
 * There is no notification about it, the metadata.json of the output directory is still running, the child is not saved after the process is started, and the child is also
 * There is no final state - it is judged to be interrupted.
 *
 * Reason for repair (!3562 review CR-01): When shutting down normally, the runtime will uniformly stop the background Agent, and the failed Agent also has a final state.
 * It's just that the notification isn't delivered before it closes or crashes. Initially, we only look at "whether the notification has been delivered", and these will also be reported as "the process unexpectedly exited", covering
 * Real stoppers and reasons for errors. The persistence fact that differentiates the two is metadata.json: SubagentStopped is only in process memory
 * In the event store, the new process cannot read it.
 *
 * Notifications are deduplicated by "most recent run" (!3562 review second round CR-02): SendMessage resumes using the same agentId.
 * The completion notification of the previous run is still in transcript; only notifications later than resumedAt in metadata.json are counted this time.
 * The run has already been notified, otherwise the run crash after recovery will be blocked by the old notification.
 * The text follows the standard local_agent notification (status=failed) and is delivered as a task_status reminder before the next round of requests;
 * The recovery itself does not open a new round, opening an old session does not consume tokens, and it does not redistribute it immediately when the memory is still tight.
 */
export async function collectPreviousRuntimeAgentInterruptions(
  this: AgentRuntimeInternal,
  messages: readonly MessageWithParts[],
  runtimeStartedAt: number = performance.timeOrigin,
): Promise<string | undefined> {
  if (!this.sessionStore) return undefined;
  // taskId → The writing time of the most recent notification (including the reminder to place orders for this reconciliation).
  const lastNotifiedAt = new Map<string, number>();
  for (const message of messages) {
    for (const part of message.parts) {
      if (part.type !== "text") continue;
      for (const match of part.text.matchAll(TASK_NOTIFICATION_ID_PATTERN)) {
        const taskId = match[1]?.trim();
        if (!taskId) continue;
        lastNotifiedAt.set(
          taskId,
          Math.max(lastNotifiedAt.get(taskId) ?? 0, message.info.time.created),
        );
      }
    }
  }

  const notifications: string[] = [];
  for (const message of messages) {
    if (message.info.role !== "assistant") continue;
    for (const part of message.parts) {
      if (part.type !== "tool" || !isSubagentDispatchToolName(part.tool)) continue;
      if (part.state.status !== "completed") continue;
      const launch = previousRuntimeBackgroundLaunch(part.metadata, part.state, {
        outputRootDir: this.config.subagents?.outputRootDir,
        parentSessionId: this.sessionId,
      });
      if (!launch || part.state.time.start >= runtimeStartedAt) continue;
      const { agentId, childSessionId, outputFile } = launch;
      if (this.runtimeTaskRegistry.get(agentId)) continue;
      // The final state has been written (completed, failed, stopped, including unified stop during normal shutdown): not interrupted by a crash.
      // When metadata.json cannot be read (old version, directory has been cleaned), return to the bottom and judge by child session.
      const run = await launch.readRun();
      // Notified: The notification is later than the most recent restore (any notification counts when there is no restore record).
      const notifiedAt = lastNotifiedAt.get(agentId);
      if (
        notifiedAt !== undefined &&
        (run?.resumedAt === undefined || notifiedAt >= run.resumedAt)
      ) {
        continue;
      }
      if (run !== undefined && run.status !== "running") continue;
      const child = await this.sessionStore.getSession(childSessionId as SessionId);
      // The child is still dropped after this process started: another process is running it, not a legacy.
      if (!child || child.time.updated >= runtimeStartedAt) continue;
      if (childHasTerminalOutcome(await this.sessionStore.messages({ sessionID: child.id }))) {
        continue;
      }
      const input = part.state.input as Record<string, unknown>;
      notifications.push(
        formatLocalAgentTaskNotification({
          agentId,
          description:
            typeof input.description === "string" && input.description.trim()
              ? input.description
              : "Subagent",
          error: PREVIOUS_RUNTIME_EXIT_REASON,
          outputFile: outputFile ?? "",
          parentToolCallId: part.callID,
          status: "failed",
        }),
      );
    }
  }
  if (notifications.length === 0) return undefined;
  return [
    "The previous PixCode runtime process for this workspace exited unexpectedly (for example, because the system ran out of memory).",
    `${notifications.length === 1 ? "This background agent was" : "These background agents were"} still running and stopped with it. ${notifications.length === 1 ? "It" : "They"} will not report back.`,
    "Before relaunching, check what each agent already changed, then decide whether the work still needs to run. Tell the user if they are waiting on it.",
    "",
    ...notifications,
  ].join("\n");
}

/**
 * The same criterion as sessions query (lastChildOutcome of subagent-session-query.ts): the last assistant
 * With errors (failure, cancellation), or without tool calls and completed, it is the final state. The invalid half-reply of stream recovery does not count.
 * The child session will be resent from the anchor. The process crashes when the last line is stuck in a tool call or streaming output, with no errors and no completion mark.
 */
function childHasTerminalOutcome(messages: readonly MessageWithParts[]): boolean {
  const last = messages.findLast((message) => message.info.role === "assistant");
  if (!last || last.info.role !== "assistant") return false;
  if (last.info.error) return last.info.error.name !== STREAM_RECOVERY_DISCARDED_ERROR_NAME;
  if (last.parts.some((part) => part.type === "tool")) return false;
  return Boolean(last.info.time.completed || last.info.finish);
}
