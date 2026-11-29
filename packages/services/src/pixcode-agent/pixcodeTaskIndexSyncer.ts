import { isAuxiliarySessionKind } from "@pixcode/shared";
/* eslint-disable max-lines -- v4 frame ingestion, snapshot upsert and workspace broadcast of task index must share the same closure state. */
import { repairSubagentTaskIndex } from "#src/task-facts/repairSubagentTaskIndex.js";
import {
  generateTraceId,
  getPixCodeUserVisibleMessages,
  isPixCodeGoalContinuationReminderText,
  isPixCodeModelOnlySyntheticUserMessage,
  resolveWorkspaceKey,
  PIXCODE_AGENT_PROVIDER_NOT_READY_CODE,
  type PixCodeTaskGoal,
  type PixCodeTaskMode,
  type PixCodeTaskMeta,
  type PixCodeMessagePart,
  type PixCodeSessionMode,
  type PixCodeSessionStateSnapshot,
  type PixCodeWorkspaceEvent,
  type PixCodeWorkspaceTaskListChanged,
} from "@pixcode/shared";
import {
  PROTOCOL_V4_LIMITS,
  sessionsIndexTopic,
  sessionsIndexTopicFrameSchema,
  workspaceConfigTopic,
  workspaceConfigTopicFrameSchema,
  TopicWireFrameAssembler,
  type SessionPhase,
  type SessionSummary,
  type SessionsIndexTopicFrame,
  type SessionsIndexTopicWireCandidate,
  type V4SessionsIndexSubscribeResult,
  type V4WorkspaceConfigSubscribeResult,
  type WorkspaceConfigTopicFrame,
  type WorkspaceConfigTopicWireCandidate,
} from "@pixcode/shared/pixcode-protocol-v4";
import { Emitter, type Event, type IDisposable } from "@pixcode/rpc";
import { createServiceLogger } from "#src/logger/serviceLogger.js";
import { TaskIndexRepo } from "#src/session/taskIndexRepo.js";
import type { PixCodeWorkspaceEventSubscriptionParams } from "#src/session/pixcodeTaskListTypes.js";
import type {
  IPixCodeAgentService,
  PixCodeAgentSessionTarget,
  PixCodeAgentWorkspaceTarget,
} from "./pixcodeAgent.js";
import { PIXCODE_AGENT_RUNTIME_UNAVAILABLE_CODE } from "./pixcodeAgent.js";
import { formatTaskMetaModelSelectionFromSnapshot } from "./pixcodeConfigOptions.js";

import { createTaskFacts, type TaskFactMutation } from "#src/task-facts/index.js";
import {
  assertV4CommandAckOk,
  createHostCommandEnvelope,
} from "#src/pixcode-agent/pixcodeV4HostCommand.js";

const logger = createServiceLogger("pixcode-task-index-syncer");

/** v4 subscription connectionId scope: shared with renderer sidebar topic of different generations (replacement of subscription). */
const TASK_INDEX_SUBSCRIBER_SCOPE = "task-index";
const MAX_PENDING_TOPIC_FRAMES = 1_024;
const MAX_PENDING_TOPIC_BYTES = 32 * 1024 * 1024;
const INITIAL_BASELINE_SEED_BATCH_SIZE = 64;
const PROVIDER_NOT_READY_RETRY_MS = 5_000;
const TOPIC_SUBSCRIBE_WARN_INTERVAL_MS = 60_000;

type TopicSubscribeReason =
  | "initial"
  | "runtime-restart"
  | "snapshot-recovery-gap"
  | "recovery-frame-timeout"
  | "resync-ack-mismatch"
  | "resync-failed"
  | "force-recovery-gap"
  | "pre-ack-overflow"
  | "provider-not-ready-wait"
  | "retry";
type TopicRetryKind = "provider-not-ready" | "transient";
type TaskIndexTopicKind = "sessions-index" | "workspace-config";

type WorkspaceEventInput = string | PixCodeWorkspaceEventSubscriptionParams;

interface WorkspaceBroadcastTarget {
  workspacePath: string;
  workspaceIdentity?: string;
  taskId?: string;
}

export interface PixCodeTaskIndexTerminalEvent {
  target: PixCodeAgentSessionTarget;
  /** v4 phase final state mapping: completedSuccess/completedInterrupted → turn.completed; error → turn.failed. */
  kind: "turn.completed" | "turn.failed";
}

export interface PixCodeTaskIndexReadyEvent {
  target: PixCodeAgentSessionTarget;
  /** v4 phase final state mapping: the ready boundary that the agent can accept the next input after closing. */
  reason: "prompt_completed" | "prompt_failed";
}

export interface PixCodeTaskIndexSyncer {
  mutateSessionFacts(
    target: PixCodeAgentSessionTarget,
    intent: TaskFactMutation,
  ): Promise<PixCodeTaskMeta | null>;

  /**
   * Establish a v4 background ingest subscription (sessions-index + workspace-config) for the specified workspace idempotently,
   * Drop the session end state/title/configuration directory of the CLI authoritative projection to task index sqlite and workspace broadcast.
   * Multiple calls to the same workspace will only create it once.
   */
  ensureWorkspaceSubscription(target: PixCodeAgentWorkspaceTarget): void;
  /** The activation signals of the session dimension are uniformly converged into workspace-level v4 subscriptions; the initial snapshot only silently fills in missing rows. */
  ensureSessionSubscription(target: PixCodeAgentSessionTarget): void;
  /**
   * Synchronize a session snapshot to sqlite and broadcast workspace_task_list_changed.
   * On the desktop-continuous path, pixcodeSessionService is in createSession/resumeSession/setModel
   * Then call this method (send/steer/fork/compact/rewind. The old writing path has been deleted, and the writing path is unified.
   * v4 command + sessions-index/workspace event), let sqlite get the latest title/updatedAt and trigger a UI list refresh.
   */
  syncSnapshotAndBroadcast(
    snapshot: PixCodeSessionStateSnapshot,
    options: {
      modelOverride?: string;
      thoughtLevelOverride?: string;
      unreadSignal?: PixCodeWorkspaceTaskListChanged["unreadSignal"];
      /**
       * Design Correction: Required. Cut model (task_model_changed)/snapshot convergence (task_status_changed)
       * Such changes must not fall into task_meta_changed - the latter will be treated as ownership-related changes by the UI
       * Trigger global membership re-pull and list refresh.
       */
      broadcastReason: PixCodeWorkspaceTaskListChanged["reason"] | null;
    },
  ): Promise<PixCodeTaskMeta>;
  /**
   * Only the model records in the task index are updated and historical snapshots are not broadcast.
   * Resume will turn off the snapshot broadcast before sending to prevent the old final state from overwriting the local streaming UI.
   * But it is still necessary to update the sqlite model from the deleted historical model to the available model actually used this time.
   */
  syncTaskModel(target: PixCodeAgentSessionTarget, model: string): Promise<PixCodeTaskMeta | null>;
  /**
   * Actively trigger a workspace_task_list_changed broadcast.
   * For adapter: archive / rename / pin / delete, etc. Task metadata still needs to be broadcast after changes.
   * Design revision: reason is required. The previous default value (task_meta_changed) made all non-committal emission points
   * Silently falls into the most important refresh semantics of the UI (global membership re-pull), which is "input box operation/task closing"
   * The root cause of triggering the "cleanup" of the left list; the launch point must explicitly declare the change category.
   */
  emitWorkspaceTaskListChanged(
    target: WorkspaceBroadcastTarget,
    meta: PixCodeTaskMeta | undefined,
    reason: PixCodeWorkspaceTaskListChanged["reason"],
    options?: Pick<PixCodeWorkspaceTaskListChanged, "unreadSignal">,
  ): void;
  /**
   * Get the shared workspace emitter and use it for the adapter to fire non-task_list_changed events.
   * (such as workspace_config_options_update). In this way, adapter and syncer share the same emitter,
   * Subscribers only need to subscribe once to receive all events.
   */
  getWorkspaceEmitter(workspace: WorkspaceEventInput): Emitter<PixCodeWorkspaceEvent>;
  /** Subscribe to the workspace dimension event stream. adapter.onDynamicWorkspaceEvent is forwarded directly here. */
  onDynamicWorkspaceEvent(workspace: WorkspaceEventInput): Event<PixCodeWorkspaceEvent>;
  /**
   * Subscribe to v4 sessions-index observed session phase final state migration.
   * This is not a UI stream, it is only used to collect the internal status of services such as host runtime command queue.
   */
  onSessionTerminalEvent: Event<PixCodeTaskIndexTerminalEvent>;
  /**
   * The prompt ready state after the subscription session is closed (phase enters completedSuccess/completedInterrupted/error).
   * The mobile phone host command queue can only use this event as the boundary to continue sending the next one.
   */
  onSessionReadyEvent: Event<PixCodeTaskIndexReadyEvent>;
  /** Only observe existing subscriptions and do not create a runtime or second phase state for automatic archiving. */
  activeTaskRefs(): Array<{ workspacePath: string; workspaceIdentity?: string; taskId: string }>;
  /** Release all v4 subscriptions and workspace emitters; do not close injected taskIndexRepo. */
  disposeAll(): void;
}

interface CreatePixCodeTaskIndexSyncerOptions {
  agentService: IPixCodeAgentService;
  taskIndexRepo: TaskIndexRepo;
  reportActiveSessionCount?: (count: number) => void;
}

/** phase final state set (used to determine migration in the latest conflated state of sessions-index). */
function isTerminalPhase(phase: SessionPhase): boolean {
  return phase === "completedSuccess" || phase === "completedInterrupted" || phase === "error";
}

function resolveTerminalUnreadSignal(
  summary: Pick<SessionSummary, "phase" | "goalStatus">,
): PixCodeWorkspaceTaskListChanged["unreadSignal"] {
  if (summary.phase === "error") {
    return "background_terminal";
  }
  // completedInterrupted means that the user actively stops, interrupts by sending a new message, or interrupts the old execution when creating a new conversation.
  // It is still the terminal/ready boundary, and the task status is still closed as completed; it just does not create an unread reminder.
  // Avoid red dots appearing after the user takes an active action and having to switch away and back to clear them.
  if (summary.phase === "completedInterrupted") return undefined;
  if (
    summary.phase === "completedSuccess" &&
    (summary.goalStatus === undefined || summary.goalStatus === "verified")
  ) {
    return "background_terminal";
  }
  return undefined;
}

interface WorkspaceIngestState {
  target: PixCodeAgentWorkspaceTarget;
  /** The currently attached Agent runtime generation; null = dormant. */
  runtimeGeneration: number | null;
  /** sessions-index subscription generation (frame filter gate; null = subscription being created). */
  indexSubscriptionId: string | null;
  /** workspace-config subscription generation. */
  configSubscriptionId: string | null;
  /** The two topics are replaced separately; the recovery of a single topic must not invalidate the late ACK of the sibling. */
  indexSubscriptionGeneration: number;
  configSubscriptionGeneration: number;
  indexPending: PendingTopicFrames<SessionsIndexTopicWireCandidate> | null;
  configPending: PendingTopicFrames<WorkspaceConfigTopicWireCandidate> | null;
  /** The confirmed water level of each topic is independently accounted and cannot share a seq/epoch. */
  indexLogEpoch: string | null;
  indexSeq: number;
  configLogEpoch: string | null;
  configSeq: number;
  /** ACK only proves admission; only the first logical frame atomic apply allows epoch/seq to be used as resume base. */
  indexHasAppliedBase: boolean;
  configHasAppliedBase: boolean;
  indexRecovery: TopicRecoveryState | null;
  configRecovery: TopicRecoveryState | null;
  indexRecoveryGeneration: number;
  configRecoveryGeneration: number;
  /** Runtime restarts/restores topic-local backoff after RPC transient failure, and sibling continues to live. */
  indexRetryTimer: ReturnType<typeof setTimeout> | null;
  configRetryTimer: ReturnType<typeof setTimeout> | null;
  indexRetryAttempt: number;
  configRetryAttempt: number;
  /** The frequency of production warn for persistent faults is limited; it will be cleared after successful subscription, so that the next new fault will be immediately visible. */
  indexLastWarnAt: number | null;
  configLastWarnAt: number | null;
  /** Session summary baseline (diff basis for terminal migrations/title changes). */
  summaries: Map<string, SessionSummary>;
  /** Active snapshots have been applied to the current runtime; re-subscriptions of the same generation are retained and canceled on generation changes. */
  hasActivityBaseline: boolean;
  /** The first frame (snapshot) silently fills in missing lines, but does not play back historical final events or list broadcasts. */
  seeded: boolean;
  /** Workspace-level frame emitters are stable across runtime generations and only allow one set of listeners to be installed. */
  frameListenersInstalled: boolean;
  disposables: IDisposable[];
  indexAssembler: TopicWireFrameAssembler<SessionsIndexTopicFrame>;
  configAssembler: TopicWireFrameAssembler<WorkspaceConfigTopicFrame>;
  assemblyTimer: ReturnType<typeof setTimeout> | null;
}

type TopicDeliveryKind = "initial" | "online" | "recovery";

interface TopicRecoveryState {
  generation: number;
  subscriptionId: string;
  forceSnapshot: boolean;
  ackReceived: boolean;
  frameApplied: boolean;
  upgradeToSnapshot: boolean;
  postRecoveryGapPending: boolean;
  frameDeadline: ReturnType<typeof setTimeout> | null;
}

interface PendingTopicFrames<TFrame> {
  generation: number;
  frames: TFrame[];
  stagedBytes: number;
  recoveryNeeded: boolean;
}

export function createPixCodeTaskIndexSyncer(
  options: CreatePixCodeTaskIndexSyncerOptions,
): PixCodeTaskIndexSyncer {
  const { agentService, taskIndexRepo } = options;
  // Event ingestion of task index is from the old protocol shadow subscription (session/subscribe +
  // session/event + state.updated) is moved to v4 frame as a whole - provided by sessions-index topic
  // The workspace level conflated latest status of status(phase)/title/lastActivity,
  // The workspace-config topic provides hot updates of the configuration directory; the text search index is migrated during the final phase of the phase.
  // Complete snapshot convergence back to the source (the v4 command path no longer has op-driven snapshot synchronization).
  const workspaceIngests = new Map<string, WorkspaceIngestState>();
  let reportedActiveSessionCount = 0;
  function reportActiveSessions(): void {
    if (!options.reportActiveSessionCount) return;
    let count = 0;
    for (const state of workspaceIngests.values()) {
      // A summary of the old runtime is still left for task-index reconciliation; only the current generation's applied baseline can prove activity.
      if (!state.hasActivityBaseline) continue;
      for (const summary of state.summaries.values()) {
        if (
          summary.phase === "prewarming" ||
          summary.phase === "running" ||
          summary.hasBackgroundWork ||
          summary.hasCompactWork === true
        )
          count += 1;
      }
    }
    if (count === reportedActiveSessionCount) return;
    reportedActiveSessionCount = count;
    options.reportActiveSessionCount(count);
  }
  // Previously, workspaceEmitters were privately stored in the adapter, and after the syncer was written, there was no broadcast channel for sqlite.
  // The UI never receives workspace_task_list_changed. Change the mention of syncer and adapter on emitter to forwarding,
  // Let the adapter path and desktop-continuous path share the same subscription, and events will no longer be split.
  const workspaceEmitters = new Map<string, Emitter<PixCodeWorkspaceEvent>>();
  const terminalEventEmitter = new Emitter<PixCodeTaskIndexTerminalEvent>();
  const readyEventEmitter = new Emitter<PixCodeTaskIndexReadyEvent>();
  let disposed = false;

  const indexTopicFor = (state: WorkspaceIngestState) =>
    sessionsIndexTopic(resolveWorkspaceKey(state.target));
  const configTopicFor = (state: WorkspaceIngestState) =>
    workspaceConfigTopic(resolveWorkspaceKey(state.target));
  const isProviderNotReadyError = (error: unknown): boolean =>
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === PIXCODE_AGENT_PROVIDER_NOT_READY_CODE;
  const isRuntimeUnavailableError = (error: unknown): boolean =>
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === PIXCODE_AGENT_RUNTIME_UNAVAILABLE_CODE;
  const logTopicSubscribeFailure = (
    state: WorkspaceIngestState,
    topic: TaskIndexTopicKind,
    reason: TopicSubscribeReason,
    error: unknown,
    retryKind: TopicRetryKind,
  ): void => {
    const message = `task index ${topic} subscription failed reason=${reason} workspace=${state.target.workspacePath}`;
    if (retryKind === "provider-not-ready") {
      // New users who have not yet configured a model are in a normal waiting state; if the two topics of each workspace continue to warn,
      // A log storm will be created before the user performs any operations. debug will not be deployed in production builds.
      logger.debug(undefined, message, error);
      return;
    }

    const lastWarnAt = topic === "sessions-index" ? state.indexLastWarnAt : state.configLastWarnAt;
    const now = Date.now();
    if (lastWarnAt === null || now - lastWarnAt >= TOPIC_SUBSCRIBE_WARN_INTERVAL_MS) {
      if (topic === "sessions-index") state.indexLastWarnAt = now;
      else state.configLastWarnAt = now;
      logger.warn(undefined, message, error);
      return;
    }
    // High-frequency retry details are only used for local troubleshooting and cannot be written to the production log at the same level as the message flow.
    logger.debug(undefined, message, error);
  };
  const createPendingFrames = <TFrame>(generation: number): PendingTopicFrames<TFrame> => ({
    generation,
    frames: [],
    stagedBytes: 0,
    recoveryNeeded: false,
  });
  const discardPendingFrames = <TFrame>(pending: PendingTopicFrames<TFrame> | null): void => {
    if (!pending) return;
    pending.frames.length = 0;
    pending.stagedBytes = 0;
  };
  const frameBytes = (
    frame: SessionsIndexTopicWireCandidate | WorkspaceConfigTopicWireCandidate,
  ): number => new TextEncoder().encode(JSON.stringify(frame)).byteLength;
  const stagePendingFrame = <
    TFrame extends SessionsIndexTopicWireCandidate | WorkspaceConfigTopicWireCandidate,
  >(
    state: WorkspaceIngestState,
    kind: "sessions-index" | "workspace-config",
    pending: PendingTopicFrames<TFrame>,
    frame: TFrame,
  ): void => {
    if (pending.recoveryNeeded) return;
    const bytes = frameBytes(frame);
    if (
      bytes > MAX_PENDING_TOPIC_BYTES ||
      pending.frames.length + 1 > MAX_PENDING_TOPIC_FRAMES ||
      pending.stagedBytes + bytes > MAX_PENDING_TOPIC_BYTES
    ) {
      // The ACK-only initial notification will arrive before the Promise continuation. Before the subscription is created
      // When the temporary buffer exceeds the limit, it can neither accumulate without bounds nor drop frames; at this time, a provable base has not yet been obtained.
      // Therefore, the mark needs to be restored, and after the ACK arrives, only a new generation snapshot subscription will be initiated for the topic.
      discardPendingFrames(pending);
      pending.recoveryNeeded = true;
      logger.warn(
        undefined,
        `task index ${kind} ACK staging overflow; recovery-needed workspace=${resolveWorkspaceKey(state.target)}`,
      );
      return;
    }
    pending.frames.push(frame);
    pending.stagedBytes += bytes;
  };
  const clearIndexPendingState = (state: WorkspaceIngestState): void => {
    discardPendingFrames(state.indexPending);
    state.indexPending = null;
    state.indexAssembler.clear();
  };
  const clearConfigPendingState = (state: WorkspaceIngestState): void => {
    discardPendingFrames(state.configPending);
    state.configPending = null;
    state.configAssembler.clear();
  };
  const clearPendingState = (state: WorkspaceIngestState): void => {
    clearIndexPendingState(state);
    clearConfigPendingState(state);
    if (state.assemblyTimer) clearTimeout(state.assemblyTimer);
    state.assemblyTimer = null;
  };
  const unsubscribeIndex = async (
    state: WorkspaceIngestState,
    subscriptionId: string,
  ): Promise<void> => {
    try {
      await agentService.unsubscribeSessionsIndexV4({
        ...state.target,
        subscriptionId,
        runtimePolicy: "existing-only",
      });
    } catch (error) {
      logger.warn(
        undefined,
        `Cleanup task index sessions-index subscription failed workspace=${state.target.workspacePath}`,
        error,
      );
    }
  };
  const unsubscribeConfig = async (
    state: WorkspaceIngestState,
    subscriptionId: string,
  ): Promise<void> => {
    try {
      await agentService.unsubscribeWorkspaceConfigV4({
        ...state.target,
        subscriptionId,
        runtimePolicy: "existing-only",
      });
    } catch (error) {
      logger.warn(
        undefined,
        `Cleanup task index workspace-config subscription failed workspace=${state.target.workspacePath}`,
        error,
      );
    }
  };
  const clearActiveSubscriptions = (state: WorkspaceIngestState): void => {
    const indexSubscriptionId = state.indexSubscriptionId;
    const configSubscriptionId = state.configSubscriptionId;
    state.indexSubscriptionId = null;
    state.configSubscriptionId = null;
    if (indexSubscriptionId) void unsubscribeIndex(state, indexSubscriptionId);
    if (configSubscriptionId) void unsubscribeConfig(state, configSubscriptionId);
  };

  function getWorkspaceEmitter(workspace: WorkspaceEventInput): Emitter<PixCodeWorkspaceEvent> {
    const key =
      typeof workspace === "string"
        ? workspace
        : resolveWorkspaceKey({
            workspacePath: workspace.workspacePath,
            workspaceIdentity: workspace.workspaceIdentity,
          });
    let emitter = workspaceEmitters.get(key);
    if (!emitter) {
      emitter = new Emitter<PixCodeWorkspaceEvent>();
      workspaceEmitters.set(key, emitter);
    }
    return emitter;
  }

  function emitWorkspaceTaskListChanged(
    target: WorkspaceBroadcastTarget,
    taskMeta: PixCodeTaskMeta | undefined,
    reason: PixCodeWorkspaceTaskListChanged["reason"],
    options?: Pick<PixCodeWorkspaceTaskListChanged, "unreadSignal">,
  ): void {
    // Check the log (the list on the left is refreshed with the input box operation): Confirm which operations are sending task list broadcasts and what the reason is.
    logger.debug(
      undefined,
      `[list-refresh-trace] emitWorkspaceTaskListChanged reason=${reason} taskId=${target.taskId ?? "-"} workspace=${target.workspacePath} hasMeta=${Boolean(taskMeta)}`,
    );
    getWorkspaceEmitter({
      workspacePath: target.workspacePath,
      workspaceIdentity: target.workspaceIdentity,
    }).fire({
      type: "workspace_task_list_changed",
      workspacePath: target.workspacePath,
      workspaceIdentity: target.workspaceIdentity,
      taskId: target.taskId,
      reason,
      ...(taskMeta ? { taskMeta } : {}),
      ...(options?.unreadSignal ? { unreadSignal: options.unreadSignal } : {}),
    });
  }

  async function resyncTaskIndexRowFromAgent(
    target: PixCodeAgentSessionTarget,
    reason: string,
    options?: {
      unreadSignal?: PixCodeWorkspaceTaskListChanged["unreadSignal"];
    },
  ): Promise<void> {
    try {
      // task-index is a passive observer and can only read the existing runtime. Call resumeSession
      // Will be in the user's next round prompt has been Core Re-accept materialize/resume same session,
      // Form a second life cycle writer; readSession(existing-only) retains the complete snapshot
      // indexing capabilities without pulling up or modifying the runtime.
      // Performance reasons: Every turn is completed/title is changed/visible will go here. A single line of the complete history can reach ~15MB.
      // Host stdio frame parsing and JSON.parse are full; index only reads title/text/visibility/status,
      // Therefore, contentProfile "index" is requested (the tool/reasoning/data URL large payload is stripped off, and the structure remains unchanged).
      // Cannot use messageLimit:searchableText with title fallback dependency history at the beginning.
      const snapshot = await agentService.readSession({
        ...target,
        runtimePolicy: "existing-only",
        contentProfile: "index",
      });
      // Back-to-origin convergence is status/text synchronization and does not involve pin/archive/unread ownership (task_status_changed).
      await syncSnapshotAndBroadcast(snapshot, {
        ...(options?.unreadSignal ? { unreadSignal: options.unreadSignal } : {}),
        broadcastReason: "task_status_changed",
      });
    } catch (error) {
      logger.warn(
        undefined,
        `Back-to-source synchronization task index row failed reason=${reason} taskId=${target.sessionId}`,
        error,
      );
    }
  }

  function sessionTargetFrom(
    workspace: PixCodeAgentWorkspaceTarget,
    sessionId: string,
  ): PixCodeAgentSessionTarget {
    return {
      workspacePath: workspace.workspacePath,
      workspaceIdentity: workspace.workspaceIdentity,
      sessionId,
    };
  }

  function broadcastTargetFrom(target: PixCodeAgentSessionTarget): WorkspaceBroadcastTarget {
    return {
      workspacePath: target.workspacePath,
      workspaceIdentity: target.workspaceIdentity,
      taskId: target.sessionId,
    };
  }

  function emitTerminalAndReady(target: PixCodeAgentSessionTarget, summary: SessionSummary): void {
    const phase = summary.phase;
    const failed = phase === "error";
    // The order maintains the semantics of the old protocol: first turn the final state (close the current input), then prompt ready (release the next one).
    terminalEventEmitter.fire({
      target,
      kind: failed ? "turn.failed" : "turn.completed",
    });
    readyEventEmitter.fire({
      target,
      reason: failed ? "prompt_failed" : "prompt_completed",
    });
  }

  const taskFacts = createTaskFacts({
    store: taskIndexRepo,
    source: {
      reconcile: async (target, sessionIds) => {
        if (!agentService.reconcileSessionsIndexV4)
          throw new Error("sessions-index.reconcile-unavailable");
        return agentService.reconcileSessionsIndexV4({ ...target, sessionIds });
      },
      execute: async (target, intent) => {
        const envelope =
          intent.type === "delete"
            ? createHostCommandEnvelope({
                type: "deleteSession",
                sessionId: target.taskId,
                payload: {},
              })
            : createHostCommandEnvelope({
                type: "renameSession",
                sessionId: target.taskId,
                payload: { title: intent.title },
              });
        const ack = await agentService.sendConversationCommandV4({
          workspacePath: target.workspacePath,
          workspaceIdentity: target.workspaceIdentity,
          envelope,
        });
        assertV4CommandAckOk(envelope.type, ack, target.taskId);
      },
    },
    changed: ({ target, meta, reason }) => emitWorkspaceTaskListChanged(target, meta, reason),
  });

  async function reconcileSnapshotOmissions(
    state: WorkspaceIngestState,
    snapshotSeq: number,
  ): Promise<void> {
    if (!agentService.reconcileSessionsIndexV4) return;
    try {
      await taskFacts.reconcile(
        state.target,
        new Set(state.summaries.keys()),
        () => isLiveState(state) && state.indexSeq === snapshotSeq,
      );
    } catch (error) {
      if (isLiveState(state))
        logger.warn(
          undefined,
          "CLI session reconciliation is not completed, existing rows and pending handover intents are retained",
          error,
        );
    }
  }

  const refreshSessionFacts = (target: PixCodeAgentSessionTarget) =>
    taskFacts.refresh({ ...target, taskId: target.sessionId });
  const mutateSessionFacts = (target: PixCodeAgentSessionTarget, intent: TaskFactMutation) =>
    taskFacts.mutate({ ...target, taskId: target.sessionId }, intent);
  const mirrorSummary = taskFacts.ingest;

  /** phase final state migration → sqlite status convergence + broadcast + return to source text index. */
  function applyTerminalTransition(
    target: PixCodeAgentSessionTarget,
    summary: SessionSummary,
    options?: { captureRepoSnapshot?: boolean },
  ): void {
    emitTerminalAndReady(target, summary);
    const failed = summary.phase === "error";
    const unreadSignal = resolveTerminalUnreadSignal(summary);
    logger.debug(undefined, "task final state unread judgment", {
      goalStatus: summary.goalStatus ?? null,
      phase: summary.phase,
      taskId: target.sessionId,
      unreadSignal: unreadSignal ?? null,
    });
    // Activity time and final state come from CLI; Host frame closing time cannot reschedule historical tasks to the top.
    void mirrorSummary(target, summary)
      .then((meta) => {
        if (meta) {
          // Previously, only sqlite was updated without broadcasting. The UI monitored workspace_task_list_changed and could not receive notifications.
          // As a result, the spinner does not disappear and the updatedAt sorting does not refresh. Add one more broadcast to allow the list to converge.
          // The final state convergence is a status change, and task_status_changed must be used;
          // Previously, the default task_meta_changed was set, and membership would be globally bumped every time the turn was completed.
          // Version number, all list instances are repulsed, and the performance is "the list on the left flashes when the task ends".
          emitWorkspaceTaskListChanged(
            broadcastTargetFrom(target),
            meta,
            "task_status_changed",
            unreadSignal ? { unreadSignal } : undefined,
          );
        }
        // The final state reads the complete snapshot: v4 command path (createSession/sendText goes to v4/command)
        // Without op driver snapshot synchronization of pixcodeSessionService, row missing/text search/lastError
        // It all depends on convergence here; readSession(existing-only) only reads the existing runtime and does not restore the session.
        void resyncTaskIndexRowFromAgent(target, failed ? "phase.error" : "phase.completed", {
          // Reason for repair: When the patch has been broadcast, subsequent snapshots cannot be returned to the source to create completion reminders again;
          // When a row is missing, the same signal is given to the source result to ensure that reminders are neither lost nor repeated.
          ...(meta || !unreadSignal ? {} : { unreadSignal }),
        });
      })
      .catch((error) => {
        logger.warn(
          undefined,
          `Synchronizing v4 phase final state to task index failed taskId=${target.sessionId}`,
          error,
        );
      });
  }

  /** Title change → sqlite title patch; row missing back to source full snapshot (aligns with old first_input semantics). */
  function applyTitleChange(target: PixCodeAgentSessionTarget, summary: SessionSummary): void {
    void mirrorSummary(target, summary)
      .then((meta) => {
        if (meta) {
          // Title changes (first message/automatic title generation) are independent of attribution and must be posted for every task,
          // Use exclusive reason to avoid triggering global membership re-pull every time the first/last title is placed.
          emitWorkspaceTaskListChanged(broadcastTargetFrom(target), meta, "task_title_changed");
        } else {
          // The draft session does not prewrite placeholder lines; the first header (old first_input) precedes any
          // When the snapshot upsert arrives, it returns the complete snapshot to the source to avoid relying on empty session placeholder lines.
          // Bugfix: v4 createSession does not go through pixcodeSessionService.createSession; the first header arrives and
          // There is no row in the task index yet, indicating that this is the first time a new session has been logged into the database, and the complete task row must be written back to the source.
          void resyncTaskIndexRowFromAgent(target, "meta.titleUpdated", {});
        }
      })
      .catch((error) => {
        logger.warn(
          undefined,
          `Sync v4 title change to task index failed taskId=${target.sessionId}`,
          error,
        );
      });
  }

  /** A single persistent summary diffs against the baseline; terminal migration/title changes converge individually. */
  function processSummary(
    state: WorkspaceIngestState,
    previous: SessionSummary | undefined,
    next: SessionSummary,
    _deliveryKind: TopicDeliveryKind,
  ): void {
    state.summaries.set(next.sessionId, next);
    // Bug root cause: CLI filtered uncommitted drafts by persistence; input accepted during initialization phase
    // Still a draft. If the Host is then filtered by execution phase, the new task will be postponed until after Hook/TurnStarted.
    const target = sessionTargetFrom(state.target, next.sessionId);
    const becameVisibleTask = previous === undefined;
    // Final state migration = non-final state actually observed in baseline → final state. Sessions without baseline (cold recovery hydration,
    // New historical sessions that appear after downgrading) do not play back the final state; active sessions must first running/prewarming
    // Enter the baseline (gateway fan-out for each event), and the real closure will not be missed.
    const becameTerminal =
      previous !== undefined && !isTerminalPhase(previous.phase) && isTerminalPhase(next.phase);
    if (becameTerminal) {
      applyTerminalTransition(target, next, {
        // Bug root cause: deliveryKind only describes the transmission method and cannot prove that the completion side effects have been executed. state.summaries
        // The workspace life cycle idempotent boundary has been provided; the recovery of running -> terminal must be supplemented.
        captureRepoSnapshot: true,
      });
      return;
    }
    if (becameVisibleTask) {
      // The summary is sufficient to create the real row; waiting for the full text to be re-sourced will again rely on TurnStarted and incorrectly issue status
      // Unable to express row collection addition. Submit the same facts image first, and then broadcast the existing task_created.
      void mirrorSummary(target, next)
        .then((meta) => {
          if (meta) emitWorkspaceTaskListChanged(broadcastTargetFrom(target), meta, "task_created");
        })
        .catch((error) => logger.warn(undefined, "Failed to synchronize new session facts", error));
      return;
    }
    const title = next.title.trim();
    if (title && (previous === undefined || previous.title !== next.title)) {
      applyTitleChange(target, next);
    } else {
      void mirrorSummary(target, next).catch((error) =>
        logger.warn(undefined, "Synchronizing CLI session facts failed", error),
      );
    }
  }

  async function seedMissingRowsFromInitialSnapshot(
    state: WorkspaceIngestState,
    summaries: Iterable<SessionSummary>,
  ): Promise<void> {
    const candidates = [...summaries];
    if (candidates.length === 0) return;
    // Bugfix: Pure V4 UI does not go through pixcodeSessionService.initializeWorkspace, and the old implementation changes the first frame
    // As a silent baseline of "existing sqlite stock", the remote new library will always have 0 rows. Refresh the CLI every time the baseline
    // In fact, it does not broadcast, does not play back the historical final state, and does not overwrite the existing product shell state; it will be opened later/
    // When closing, the complete snapshot is used to supplement model, text search and other authoritative fields.
    // Disaster protection: There may be many historical sessions, and the same number of Promises cannot be created at once to crowd out the host event loop.
    // Fixed small batch writing; only one production log will be summarized upon failure to avoid session-by-session errors causing log storms again.
    let failedCount = 0;
    let firstError: unknown;
    for (let offset = 0; offset < candidates.length; offset += INITIAL_BASELINE_SEED_BATCH_SIZE) {
      const batch = candidates.slice(offset, offset + INITIAL_BASELINE_SEED_BATCH_SIZE);
      const results = await Promise.allSettled(
        batch.map((summary) => mirrorSummary(state.target, summary)),
      );
      for (const result of results) {
        if (result.status === "rejected") {
          failedCount += 1;
          firstError ??= result.reason;
        }
      }
    }
    if (failedCount > 0) {
      logger.warn(
        undefined,
        `first sessions-index Baseline completion task index fail workspace=${resolveWorkspaceKey(state.target)} failed=${failedCount} total=${candidates.length}`,
        firstError,
      );
    }
  }

  function deliveryKindOf(event: unknown): TopicDeliveryKind {
    const deliveryKind = (event as { deliveryKind?: unknown }).deliveryKind;
    return deliveryKind === "initial" || deliveryKind === "recovery" ? deliveryKind : "online";
  }

  function faultDeliveryKindOf(event: unknown): TopicDeliveryKind | undefined {
    const deliveryKind = (event as { fault?: { deliveryKind?: unknown } }).fault?.deliveryKind;
    return deliveryKind === "initial" || deliveryKind === "online" || deliveryKind === "recovery"
      ? deliveryKind
      : undefined;
  }

  function isLiveState(state: WorkspaceIngestState): boolean {
    return !disposed && workspaceIngests.get(resolveWorkspaceKey(state.target)) === state;
  }

  function clearRecoveryDeadline(recovery: TopicRecoveryState | null): void {
    if (!recovery?.frameDeadline) return;
    clearTimeout(recovery.frameDeadline);
    recovery.frameDeadline = null;
  }

  function discardIndexRecovery(state: WorkspaceIngestState): void {
    clearRecoveryDeadline(state.indexRecovery);
    state.indexRecovery = null;
  }

  function discardConfigRecovery(state: WorkspaceIngestState): void {
    clearRecoveryDeadline(state.configRecovery);
    state.configRecovery = null;
  }

  function settleIndexRecovery(state: WorkspaceIngestState, recovery: TopicRecoveryState): void {
    if (state.indexRecovery !== recovery || !recovery.ackReceived) return;
    if (recovery.upgradeToSnapshot) {
      discardIndexRecovery(state);
      if (recovery.forceSnapshot) void subscribeIndexTopic(state, "snapshot-recovery-gap", true);
      else requestIndexRecovery(state, true);
      return;
    }
    if (recovery.frameApplied) {
      const followup = recovery.postRecoveryGapPending;
      discardIndexRecovery(state);
      if (followup) requestIndexRecovery(state, false);
      return;
    }
    if (recovery.frameDeadline) return;
    recovery.frameDeadline = setTimeout(() => {
      recovery.frameDeadline = null;
      if (!isLiveState(state) || state.indexRecovery !== recovery || recovery.frameApplied) return;
      discardIndexRecovery(state);
      if (!recovery.forceSnapshot) requestIndexRecovery(state, true);
      else void subscribeIndexTopic(state, "recovery-frame-timeout", true);
    }, PROTOCOL_V4_LIMITS.logicalFrameAssemblyTimeoutMs);
    recovery.frameDeadline.unref?.();
  }

  function settleConfigRecovery(state: WorkspaceIngestState, recovery: TopicRecoveryState): void {
    if (state.configRecovery !== recovery || !recovery.ackReceived) return;
    if (recovery.upgradeToSnapshot) {
      discardConfigRecovery(state);
      if (recovery.forceSnapshot) void subscribeConfigTopic(state, "snapshot-recovery-gap", true);
      else requestConfigRecovery(state, true);
      return;
    }
    if (recovery.frameApplied) {
      const followup = recovery.postRecoveryGapPending;
      discardConfigRecovery(state);
      if (followup) requestConfigRecovery(state, false);
      return;
    }
    if (recovery.frameDeadline) return;
    recovery.frameDeadline = setTimeout(() => {
      recovery.frameDeadline = null;
      if (!isLiveState(state) || state.configRecovery !== recovery || recovery.frameApplied) return;
      discardConfigRecovery(state);
      if (!recovery.forceSnapshot) requestConfigRecovery(state, true);
      else void subscribeConfigTopic(state, "recovery-frame-timeout", true);
    }, PROTOCOL_V4_LIMITS.logicalFrameAssemblyTimeoutMs);
    recovery.frameDeadline.unref?.();
  }

  function completeIndexRecoveryFrame(
    state: WorkspaceIngestState,
    deliveryKind: TopicDeliveryKind,
  ): void {
    if (deliveryKind !== "recovery" || !state.indexRecovery) return;
    state.indexRecovery.frameApplied = true;
    settleIndexRecovery(state, state.indexRecovery);
  }

  function completeConfigRecoveryFrame(
    state: WorkspaceIngestState,
    deliveryKind: TopicDeliveryKind,
  ): void {
    if (deliveryKind !== "recovery" || !state.configRecovery) return;
    state.configRecovery.frameApplied = true;
    settleConfigRecovery(state, state.configRecovery);
  }

  function requestIndexRecovery(state: WorkspaceIngestState, forceSnapshot = false): void {
    const subscriptionId = state.indexSubscriptionId;
    if (!subscriptionId || !isLiveState(state)) return;
    const active = state.indexRecovery;
    if (active) {
      if (forceSnapshot && !active.forceSnapshot) {
        active.upgradeToSnapshot = true;
        settleIndexRecovery(state, active);
      }
      return;
    }
    const effectiveForceSnapshot =
      forceSnapshot || !state.indexHasAppliedBase || state.indexLogEpoch === null;
    const recovery: TopicRecoveryState = {
      generation: ++state.indexRecoveryGeneration,
      subscriptionId,
      forceSnapshot: effectiveForceSnapshot,
      ackReceived: false,
      frameApplied: false,
      upgradeToSnapshot: false,
      postRecoveryGapPending: false,
      frameDeadline: null,
    };
    state.indexRecovery = recovery;
    const base = effectiveForceSnapshot
      ? null
      : { logEpoch: state.indexLogEpoch!, seq: state.indexSeq };
    void agentService
      .resyncSessionsIndexV4({
        ...state.target,
        subscriptionId,
        base,
        runtimePolicy: "existing-only",
        ...(effectiveForceSnapshot ? { forceSnapshot: true } : {}),
      })
      .then((result) => {
        if (!isLiveState(state) || state.indexRecovery !== recovery) return;
        if (
          state.indexSubscriptionId !== subscriptionId ||
          result.ack.subscriptionId !== subscriptionId
        ) {
          discardIndexRecovery(state);
          void subscribeIndexTopic(state, "resync-ack-mismatch", true);
          return;
        }
        recovery.ackReceived = true;
        recovery.forceSnapshot ||= result.ack.mode === "snapshot";
        settleIndexRecovery(state, recovery);
      })
      .catch((error) => {
        if (!isLiveState(state) || state.indexRecovery !== recovery) return;
        discardIndexRecovery(state);
        logger.warn(
          undefined,
          `task index sessions-index resync failed, use fresh subscription instead workspace=${state.target.workspacePath}`,
          error,
        );
        void subscribeIndexTopic(state, "resync-failed", true);
      });
  }

  function requestConfigRecovery(state: WorkspaceIngestState, forceSnapshot = false): void {
    const subscriptionId = state.configSubscriptionId;
    if (!subscriptionId || !isLiveState(state)) return;
    const active = state.configRecovery;
    if (active) {
      if (forceSnapshot && !active.forceSnapshot) {
        active.upgradeToSnapshot = true;
        settleConfigRecovery(state, active);
      }
      return;
    }
    const effectiveForceSnapshot =
      forceSnapshot || !state.configHasAppliedBase || state.configLogEpoch === null;
    const recovery: TopicRecoveryState = {
      generation: ++state.configRecoveryGeneration,
      subscriptionId,
      forceSnapshot: effectiveForceSnapshot,
      ackReceived: false,
      frameApplied: false,
      upgradeToSnapshot: false,
      postRecoveryGapPending: false,
      frameDeadline: null,
    };
    state.configRecovery = recovery;
    const base = effectiveForceSnapshot
      ? null
      : { logEpoch: state.configLogEpoch!, seq: state.configSeq };
    void agentService
      .resyncWorkspaceConfigV4({
        ...state.target,
        subscriptionId,
        base,
        runtimePolicy: "existing-only",
        ...(effectiveForceSnapshot ? { forceSnapshot: true } : {}),
      })
      .then((result) => {
        if (!isLiveState(state) || state.configRecovery !== recovery) return;
        if (
          state.configSubscriptionId !== subscriptionId ||
          result.ack.subscriptionId !== subscriptionId
        ) {
          discardConfigRecovery(state);
          void subscribeConfigTopic(state, "resync-ack-mismatch", true);
          return;
        }
        recovery.ackReceived = true;
        recovery.forceSnapshot ||= result.ack.mode === "snapshot";
        settleConfigRecovery(state, recovery);
      })
      .catch((error) => {
        if (!isLiveState(state) || state.configRecovery !== recovery) return;
        discardConfigRecovery(state);
        logger.warn(
          undefined,
          `task index workspace-config resync failed, use fresh subscription instead workspace=${state.target.workspacePath}`,
          error,
        );
        void subscribeConfigTopic(state, "resync-failed", true);
      });
  }

  function handleIndexGap(state: WorkspaceIngestState, deliveryKind: TopicDeliveryKind): void {
    if (deliveryKind === "recovery") {
      const recovery = state.indexRecovery;
      if (!recovery) return;
      if (recovery.forceSnapshot) {
        // If the forced snapshot is still unavailable, it means that the current same-sub stream is no longer verifiable.
        // You cannot continue to guess the splicing, and instead subscribe to the new generation snapshot of the topic.
        discardIndexRecovery(state);
        void subscribeIndexTopic(state, "force-recovery-gap", true);
      } else {
        requestIndexRecovery(state, true);
      }
      return;
    }
    requestIndexRecovery(state);
  }

  function handleConfigGap(state: WorkspaceIngestState, deliveryKind: TopicDeliveryKind): void {
    if (deliveryKind === "recovery") {
      const recovery = state.configRecovery;
      if (!recovery) return;
      if (recovery.forceSnapshot) {
        discardConfigRecovery(state);
        void subscribeConfigTopic(state, "force-recovery-gap", true);
      } else {
        requestConfigRecovery(state, true);
      }
      return;
    }
    requestConfigRecovery(state);
  }

  function applySessionsIndexFrame(
    state: WorkspaceIngestState,
    frame: SessionsIndexTopicFrame,
    deliveryKind: TopicDeliveryKind,
  ): void {
    if (disposed) return;
    if (deliveryKind === "online" && state.indexRecovery && frame.payload.kind === "deltas") {
      if (state.indexRecovery.frameApplied && frame.toSeq > state.indexSeq) {
        state.indexRecovery.postRecoveryGapPending = true;
      }
      return;
    }
    if (frame.payload.kind === "snapshot") {
      if (deliveryKind === "online" && state.indexHasAppliedBase && frame.toSeq <= state.indexSeq) {
        return;
      }
      state.indexLogEpoch = frame.payload.snapshot.logEpoch;
      state.indexSeq = frame.toSeq;
      state.indexHasAppliedBase = true;
      const nextSummaries = new Map<string, SessionSummary>();
      for (const summary of frame.payload.snapshot.sessions) {
        nextSummaries.set(summary.sessionId, summary);
      }
      if (!state.seeded) {
        // First frame = silent baseline: do not play back the historical final state, do not send list broadcasts; only complete missing lines atomically,
        // Prevent remote/newly installed empty sqlite from being stored in pure V4 paths.
        state.summaries = nextSummaries;
        state.seeded = true;
        state.hasActivityBaseline = true;
        reportActiveSessions();
        void seedMissingRowsFromInitialSnapshot(state, nextSummaries.values()).then(() =>
          reconcileSnapshotOmissions(state, frame.toSeq),
        );
        const generation = state.indexSubscriptionGeneration;
        void repairSubagentTaskIndex({
          target: state.target,
          visibleSessionIds: new Set(nextSummaries.keys()),
          agentService,
          taskIndexRepo,
          isCurrent: () => isLiveState(state) && state.indexSubscriptionGeneration === generation,
          onRemoved: () =>
            emitWorkspaceTaskListChanged(state.target, undefined, "task_meta_changed"),
        }).catch((error) => {
          logger.warn(
            undefined,
            `Subagent history list index repair failed workspace=${resolveWorkspaceKey(state.target)}`,
            error,
          );
        });
        completeIndexRecoveryFrame(state, deliveryKind);
        return;
      }
      // Snapshot downgrade: baseline diff post-processing, which is equivalent to re-injecting lost deltas (conflated semantics).
      const previousSummaries = state.summaries;
      state.summaries = new Map();
      for (const summary of nextSummaries.values()) {
        processSummary(state, previousSummaries.get(summary.sessionId), summary, deliveryKind);
      }
      state.hasActivityBaseline = true;
      reportActiveSessions();
      void reconcileSnapshotOmissions(state, frame.toSeq);
      completeIndexRecoveryFrame(state, deliveryKind);
      return;
    }
    if (!state.indexHasAppliedBase) {
      // fresh task-index subscribe never carries base; any delta cannot be used after the initial batch is lost
      // Establish a cold baseline. Only owned snapshots can prove complete status.
      handleIndexGap(state, deliveryKind === "recovery" ? "recovery" : "online");
      return;
    }
    if (frame.toSeq <= state.indexSeq) {
      // Any fully verified recovery can be confirmed if it has been overwritten by a later authoritative snapshot/online
      // The delivery is successful; ordinary duplicate frames are still silently discarded.
      if (deliveryKind === "recovery" && state.indexHasAppliedBase) {
        completeIndexRecoveryFrame(state, deliveryKind);
      }
      return;
    }
    if (frame.fromSeq !== state.indexSeq) {
      handleIndexGap(state, deliveryKind);
      return;
    }
    for (const delta of frame.payload.deltas) {
      if (delta.op === "session.upserted") {
        processSummary(
          state,
          state.summaries.get(delta.session.sessionId),
          delta.session,
          deliveryKind,
        );
        continue;
      }
      // The deletion fact is written only if the CLI deletes the event explicitly; the task cannot be deleted based on the absence of snapshot.
      state.summaries.delete(delta.sessionId);
      const target = sessionTargetFrom(state.target, delta.sessionId);
      void taskFacts
        .removed({
          workspacePath: target.workspacePath,
          workspaceIdentity: target.workspaceIdentity,
          taskId: delta.sessionId,
        })
        .catch((error) => logger.warn(undefined, "Sync CLI delete fact failed", error));
    }
    state.indexSeq = frame.toSeq;
    state.indexHasAppliedBase = true;
    reportActiveSessions();
    completeIndexRecoveryFrame(state, deliveryKind);
  }

  function applyWorkspaceConfigFrame(
    state: WorkspaceIngestState,
    frame: WorkspaceConfigTopicFrame,
    deliveryKind: TopicDeliveryKind,
  ): void {
    if (disposed) return;
    if (deliveryKind === "online" && state.configRecovery && frame.payload.kind === "deltas") {
      if (state.configRecovery.frameApplied && frame.toSeq > state.configSeq) {
        state.configRecovery.postRecoveryGapPending = true;
      }
      return;
    }
    if (frame.payload.kind === "snapshot") {
      if (
        deliveryKind === "online" &&
        state.configHasAppliedBase &&
        frame.toSeq <= state.configSeq
      ) {
        return;
      }
      state.configLogEpoch = frame.payload.snapshot.logEpoch;
      state.configSeq = frame.toSeq;
      state.configHasAppliedBase = true;
    } else {
      if (!state.configHasAppliedBase) {
        handleConfigGap(state, deliveryKind === "recovery" ? "recovery" : "online");
        return;
      }
      if (frame.toSeq <= state.configSeq) {
        if (deliveryKind === "recovery" && state.configHasAppliedBase) {
          completeConfigRecoveryFrame(state, deliveryKind);
        }
        return;
      }
      if (frame.fromSeq !== state.configSeq) {
        handleConfigGap(state, deliveryKind);
        return;
      }
      state.configSeq = frame.toSeq;
      state.configHasAppliedBase = true;
    }
    const config =
      frame.payload.kind === "snapshot"
        ? frame.payload.snapshot.config
        : frame.payload.deltas.at(-1)?.config;
    if (!config || config.configOptions.length === 0) {
      // Empty directories (subscription seeds without live sessions) are not delivered: downstream usePixCodeConfig receives empty
      // configOptions will clear the model directory of the chat toolbar.
      completeConfigRecoveryFrame(state, deliveryKind);
      return;
    }
    // v4 payload is aligned with PixCodeConfigOption structure (shared gold test endorsement), zero mapping pass-through,
    // The downstream workspace_config_options_update consumption side (usePixCodeConfig, etc.) does not change.
    getWorkspaceEmitter({
      workspacePath: state.target.workspacePath,
      workspaceIdentity: state.target.workspaceIdentity,
    }).fire({
      type: "workspace_config_options_update",
      workspacePath: state.target.workspacePath,
      workspaceIdentity: state.target.workspaceIdentity,
      configOptions: config.configOptions,
    });
    completeConfigRecoveryFrame(state, deliveryKind);
  }

  function markAssemblyFault(
    state: WorkspaceIngestState,
    kind: "sessions-index" | "workspace-config",
    reasonCode: string,
    deliveryKind: TopicDeliveryKind | undefined,
  ): void {
    logger.warn(
      undefined,
      `task index ${kind} physical assembly failed reason=${reasonCode} workspace=${resolveWorkspaceKey(state.target)}`,
    );
    if (kind === "sessions-index") {
      if (deliveryKind === "online" && state.indexRecovery) {
        state.indexRecovery.postRecoveryGapPending ||= state.indexRecovery.frameApplied;
        return;
      }
      // The owned fault of malformed deliveryKind cannot be reduced to online and then stuck and already has flight;
      // Upgrade has been advanced by recovery fault on recovery, otherwise normal same-sub resync is initiated.
      handleIndexGap(state, deliveryKind ?? (state.indexRecovery ? "recovery" : "online"));
    } else {
      if (deliveryKind === "online" && state.configRecovery) {
        state.configRecovery.postRecoveryGapPending ||= state.configRecovery.frameApplied;
        return;
      }
      handleConfigGap(state, deliveryKind ?? (state.configRecovery ? "recovery" : "online"));
    }
  }

  function scheduleAssemblyExpiry(state: WorkspaceIngestState): void {
    if (state.assemblyTimer) clearTimeout(state.assemblyTimer);
    const expiries = [state.indexAssembler.nextExpiryAt, state.configAssembler.nextExpiryAt].filter(
      (value): value is number => value !== null,
    );
    if (expiries.length === 0) {
      state.assemblyTimer = null;
      return;
    }
    const nextExpiryAt = Math.min(...expiries);
    const timer = setTimeout(
      () => {
        state.assemblyTimer = null;
        const now = Date.now();
        for (const event of state.indexAssembler.expire(now)) {
          if (event.kind === "fault") {
            markAssemblyFault(
              state,
              "sessions-index",
              event.fault.reasonCode,
              faultDeliveryKindOf(event),
            );
          }
        }
        for (const event of state.configAssembler.expire(now)) {
          if (event.kind === "fault") {
            markAssemblyFault(
              state,
              "workspace-config",
              event.fault.reasonCode,
              faultDeliveryKindOf(event),
            );
          }
        }
        scheduleAssemblyExpiry(state);
      },
      Math.max(0, nextExpiryAt - Date.now()),
    );
    timer.unref?.();
    state.assemblyTimer = timer;
  }

  function handleSessionsIndexWire(
    state: WorkspaceIngestState,
    wire: SessionsIndexTopicWireCandidate,
  ): void {
    if (disposed || wire.topic !== indexTopicFor(state)) return;
    // ownership must precede assembly; foreign sub must not occupy decoded staging.
    if (state.indexSubscriptionId === null) {
      if (state.indexPending) {
        stagePendingFrame(state, "sessions-index", state.indexPending, wire);
      }
      return;
    }
    if (wire.subscriptionId !== state.indexSubscriptionId) return;
    const events = state.indexAssembler.accept(wire);
    const fault = events.find((event) => event.kind === "fault");
    if (fault?.kind === "fault") {
      state.indexAssembler.abort(wire.topic, wire.subscriptionId);
      markAssemblyFault(
        state,
        "sessions-index",
        fault.fault.reasonCode,
        faultDeliveryKindOf(fault),
      );
    } else {
      for (const event of events) {
        if (event.kind === "complete") {
          applySessionsIndexFrame(state, event.frame, deliveryKindOf(event));
        }
      }
    }
    scheduleAssemblyExpiry(state);
  }

  function handleWorkspaceConfigWire(
    state: WorkspaceIngestState,
    wire: WorkspaceConfigTopicWireCandidate,
  ): void {
    if (disposed || wire.topic !== configTopicFor(state)) return;
    if (state.configSubscriptionId === null) {
      if (state.configPending) {
        stagePendingFrame(state, "workspace-config", state.configPending, wire);
      }
      return;
    }
    if (wire.subscriptionId !== state.configSubscriptionId) return;
    const events = state.configAssembler.accept(wire);
    const fault = events.find((event) => event.kind === "fault");
    if (fault?.kind === "fault") {
      state.configAssembler.abort(wire.topic, wire.subscriptionId);
      markAssemblyFault(
        state,
        "workspace-config",
        fault.fault.reasonCode,
        faultDeliveryKindOf(fault),
      );
    } else {
      for (const event of events) {
        if (event.kind === "complete") {
          applyWorkspaceConfigFrame(state, event.frame, deliveryKindOf(event));
        }
      }
    }
    scheduleAssemblyExpiry(state);
  }

  async function activateIndexSubscribe(
    state: WorkspaceIngestState,
    generation: number,
    pending: PendingTopicFrames<SessionsIndexTopicWireCandidate>,
    result: V4SessionsIndexSubscribeResult,
  ): Promise<void> {
    const stale =
      disposed ||
      generation !== state.indexSubscriptionGeneration ||
      pending.generation !== generation ||
      workspaceIngests.get(resolveWorkspaceKey(state.target)) !== state;
    if (stale) {
      discardPendingFrames(pending);
      // Runtime replacement may reuse subscriptionId; late old ACK cannot
      // Reverse unsubscribe from the same id route that has been taken over by the new generation.
      if (state.indexSubscriptionId !== result.ack.subscriptionId) {
        await unsubscribeIndex(state, result.ack.subscriptionId);
      }
      return;
    }
    if (state.indexPending === pending) state.indexPending = null;
    if (pending.recoveryNeeded) {
      discardPendingFrames(pending);
      await unsubscribeIndex(state, result.ack.subscriptionId);
      if (generation === state.indexSubscriptionGeneration && isLiveState(state)) {
        void subscribeIndexTopic(state, "pre-ack-overflow", false);
      }
      return;
    }
    state.indexSubscriptionId = result.ack.subscriptionId;
    state.indexLogEpoch = result.ack.logEpoch;
    state.indexSeq = 0;
    // epoch/seq0 of subscribe ACK is just admission metadata; initial physical
    // The frame may not be fragmented yet or the verification may fail. Only logical snapshot/delta atoms have base after apply.
    state.indexHasAppliedBase = false;
    discardIndexRecovery(state);
    state.indexRetryAttempt = 0;
    state.indexLastWarnAt = null;
    const frames = pending.recoveryNeeded ? [] : [...pending.frames];
    discardPendingFrames(pending);
    for (const frame of frames) {
      if (frame.subscriptionId === result.ack.subscriptionId) {
        handleSessionsIndexWire(state, frame);
      }
    }
  }

  async function activateConfigSubscribe(
    state: WorkspaceIngestState,
    generation: number,
    pending: PendingTopicFrames<WorkspaceConfigTopicWireCandidate>,
    result: V4WorkspaceConfigSubscribeResult,
  ): Promise<void> {
    const stale =
      disposed ||
      generation !== state.configSubscriptionGeneration ||
      pending.generation !== generation ||
      workspaceIngests.get(resolveWorkspaceKey(state.target)) !== state;
    if (stale) {
      discardPendingFrames(pending);
      if (state.configSubscriptionId !== result.ack.subscriptionId) {
        await unsubscribeConfig(state, result.ack.subscriptionId);
      }
      return;
    }
    if (state.configPending === pending) state.configPending = null;
    if (pending.recoveryNeeded) {
      discardPendingFrames(pending);
      await unsubscribeConfig(state, result.ack.subscriptionId);
      if (generation === state.configSubscriptionGeneration && isLiveState(state)) {
        void subscribeConfigTopic(state, "pre-ack-overflow", false);
      }
      return;
    }
    state.configSubscriptionId = result.ack.subscriptionId;
    state.configLogEpoch = result.ack.logEpoch;
    state.configSeq = 0;
    state.configHasAppliedBase = false;
    discardConfigRecovery(state);
    state.configRetryAttempt = 0;
    state.configLastWarnAt = null;
    const frames = pending.recoveryNeeded ? [] : [...pending.frames];
    discardPendingFrames(pending);
    for (const frame of frames) {
      if (frame.subscriptionId === result.ack.subscriptionId) {
        handleWorkspaceConfigWire(state, frame);
      }
    }
  }

  function scheduleIndexRetry(state: WorkspaceIngestState, retryKind: TopicRetryKind): void {
    if (!isLiveState(state) || state.indexRetryTimer) return;
    const delay =
      retryKind === "provider-not-ready"
        ? PROVIDER_NOT_READY_RETRY_MS
        : Math.min(1_000, 25 * 2 ** Math.min(state.indexRetryAttempt, 5));
    state.indexRetryAttempt += 1;
    const timer = setTimeout(() => {
      state.indexRetryTimer = null;
      if (isLiveState(state)) {
        void subscribeIndexTopic(
          state,
          retryKind === "provider-not-ready" ? "provider-not-ready-wait" : "retry",
          false,
        );
      }
    }, delay);
    timer.unref?.();
    state.indexRetryTimer = timer;
  }

  function scheduleConfigRetry(state: WorkspaceIngestState, retryKind: TopicRetryKind): void {
    if (!isLiveState(state) || state.configRetryTimer) return;
    const delay =
      retryKind === "provider-not-ready"
        ? PROVIDER_NOT_READY_RETRY_MS
        : Math.min(1_000, 25 * 2 ** Math.min(state.configRetryAttempt, 5));
    state.configRetryAttempt += 1;
    const timer = setTimeout(() => {
      state.configRetryTimer = null;
      if (isLiveState(state)) {
        void subscribeConfigTopic(
          state,
          retryKind === "provider-not-ready" ? "provider-not-ready-wait" : "retry",
          false,
        );
      }
    }, delay);
    timer.unref?.();
    state.configRetryTimer = timer;
  }

  async function subscribeIndexTopic(
    state: WorkspaceIngestState,
    reason: TopicSubscribeReason,
    unsubscribeActive: boolean,
  ): Promise<void> {
    if (!isLiveState(state)) return;
    if (state.indexRetryTimer) clearTimeout(state.indexRetryTimer);
    state.indexRetryTimer = null;
    const generation = ++state.indexSubscriptionGeneration;
    const previousSubscriptionId = state.indexSubscriptionId;
    state.indexSubscriptionId = null;
    discardIndexRecovery(state);
    clearIndexPendingState(state);
    if (unsubscribeActive && previousSubscriptionId) {
      await unsubscribeIndex(state, previousSubscriptionId);
      if (!isLiveState(state) || generation !== state.indexSubscriptionGeneration) return;
    }
    const indexPending = createPendingFrames<SessionsIndexTopicWireCandidate>(generation);
    state.indexPending = indexPending;
    try {
      const result = await agentService.subscribeSessionsIndexV4({
        ...state.target,
        visibility: "background",
        subscriberScope: TASK_INDEX_SUBSCRIBER_SCOPE,
        runtimePolicy: "existing-only",
      });
      await activateIndexSubscribe(state, generation, indexPending, result);
    } catch (error) {
      if (isLiveState(state) && state.indexSubscriptionGeneration === generation) {
        clearIndexPendingState(state);
        if (isRuntimeUnavailableError(error)) {
          if (state.runtimeGeneration !== null) {
            suspendWorkspaceAfterRuntimeUnavailable(
              resolveWorkspaceKey(state.target),
              state.runtimeGeneration,
            );
          }
          return;
        }
        const retryKind = isProviderNotReadyError(error) ? "provider-not-ready" : "transient";
        logTopicSubscribeFailure(state, "sessions-index", reason, error, retryKind);
        scheduleIndexRetry(state, retryKind);
      }
    }
  }

  async function subscribeConfigTopic(
    state: WorkspaceIngestState,
    reason: TopicSubscribeReason,
    unsubscribeActive: boolean,
  ): Promise<void> {
    if (!isLiveState(state)) return;
    if (state.configRetryTimer) clearTimeout(state.configRetryTimer);
    state.configRetryTimer = null;
    const generation = ++state.configSubscriptionGeneration;
    const previousSubscriptionId = state.configSubscriptionId;
    state.configSubscriptionId = null;
    discardConfigRecovery(state);
    clearConfigPendingState(state);
    if (unsubscribeActive && previousSubscriptionId) {
      await unsubscribeConfig(state, previousSubscriptionId);
      if (!isLiveState(state) || generation !== state.configSubscriptionGeneration) return;
    }
    const configPending = createPendingFrames<WorkspaceConfigTopicWireCandidate>(generation);
    state.configPending = configPending;
    try {
      const result = await agentService.subscribeWorkspaceConfigV4({
        ...state.target,
        visibility: "background",
        subscriberScope: TASK_INDEX_SUBSCRIBER_SCOPE,
        runtimePolicy: "existing-only",
      });
      await activateConfigSubscribe(state, generation, configPending, result);
    } catch (error) {
      if (isLiveState(state) && state.configSubscriptionGeneration === generation) {
        clearConfigPendingState(state);
        if (isRuntimeUnavailableError(error)) {
          if (state.runtimeGeneration !== null) {
            suspendWorkspaceAfterRuntimeUnavailable(
              resolveWorkspaceKey(state.target),
              state.runtimeGeneration,
            );
          }
          return;
        }
        const retryKind = isProviderNotReadyError(error) ? "provider-not-ready" : "transient";
        logTopicSubscribeFailure(state, "workspace-config", reason, error, retryKind);
        scheduleConfigRetry(state, retryKind);
      }
    }
  }

  function ensureWorkspaceFrameListeners(state: WorkspaceIngestState): void {
    if (!isLiveState(state) || state.frameListenersInstalled) return;
    const workspace = state.target;
    // dormant state skips the first establishment, but goes directly after runtime available
    // resubscribe; if the default listener already exists, the initial of response will follow in the same read
    // The frame is not consumed by anyone. The listener must be installed synchronously before any subscribe and reused across runtime generations.
    state.disposables.push(
      agentService.onDynamicSessionsIndexFrame(workspace)((frame) =>
        handleSessionsIndexWire(state, frame),
      ),
      agentService.onDynamicWorkspaceConfigFrame(workspace)((frame) =>
        handleWorkspaceConfigWire(state, frame),
      ),
    );
    state.frameListenersInstalled = true;
  }

  async function establishWorkspaceSubscriptions(state: WorkspaceIngestState): Promise<void> {
    // First hang frame monitoring and then initiate subscription: the same read on stdio will first resolve response promise and then synchronize fire
    // initial notification, and await continuation has not yet run; therefore the handler must staging,
    // Don't mistake "byte response first" for "subscriptionId has taken effect in the JS state".
    ensureWorkspaceFrameListeners(state);
    await Promise.all([
      subscribeIndexTopic(state, "initial", false),
      subscribeConfigTopic(state, "initial", false),
    ]);
  }

  /**
   * (CLI reconnection and resubscription): After the agent process is replaced, all subscriptions in the CLI memory will be lost and there will be no
   * When the gap frame arrives (the subscription is silently deactivated), the placeholder of ensureWorkspaceSubscription will not be resubscribed if it leaves early.
   * Here press the workspaceKey to resend subscribe: the frame monitoring is hung on the workspace level persistent emitter
   * (agentService wireClient automatically reconnects after generation change), just refresh the subscriptionId gate;
   * The new snapshot frame converges on the existing "downgraded snapshot" diff path to the seeded baseline.
   */
  function resubscribeWorkspaceAfterRuntimeRestart(workspaceKey: string): void {
    if (disposed) return;
    const state = workspaceIngests.get(workspaceKey);
    if (!state) return;
    ensureWorkspaceFrameListeners(state);
    // The previous two topics share the Promise.all generation, and transient failure on one side will
    // Undo a new subscription that has been successful on the other side. Now each fresh subscribe + backoff retry.
    void subscribeIndexTopic(state, "runtime-restart", false);
    void subscribeConfigTopic(state, "runtime-restart", false);
  }

  const availableRuntimeGenerationByWorkspaceKey = new Map<string, number>();
  const hasRuntimeLifecycle = Boolean(agentService.onAgentRuntimeLifecycle);

  function suspendWorkspaceAfterRuntimeUnavailable(workspaceKey: string, generation: number): void {
    const state = workspaceIngests.get(workspaceKey);
    if (!state || state.runtimeGeneration !== generation) return;
    state.runtimeGeneration = null;
    state.hasActivityBaseline = false;
    reportActiveSessions();
    state.indexSubscriptionGeneration += 1;
    state.configSubscriptionGeneration += 1;
    state.indexRecoveryGeneration += 1;
    state.configRecoveryGeneration += 1;
    if (state.indexRetryTimer) clearTimeout(state.indexRetryTimer);
    if (state.configRetryTimer) clearTimeout(state.configRetryTimer);
    state.indexRetryTimer = null;
    state.configRetryTimer = null;
    discardIndexRecovery(state);
    discardConfigRecovery(state);
    clearPendingState(state);
    // Calling unsubscribe/retry after the runtime has exited will re-enter getClient.
    // unavailable only clears local ownership; the subscription in the CLI has been destroyed along with the process, and cleanup RPCs will no longer be sent.
    state.indexSubscriptionId = null;
    state.configSubscriptionId = null;
  }

  const runtimeLifecycleDisposable = agentService.onAgentRuntimeLifecycle?.((event) => {
    if (disposed) return;
    if (event.state === "unavailable") {
      if (
        availableRuntimeGenerationByWorkspaceKey.get(event.workspaceKey) ===
        event.runtimeIdentity.generation
      ) {
        availableRuntimeGenerationByWorkspaceKey.delete(event.workspaceKey);
      }
      suspendWorkspaceAfterRuntimeUnavailable(event.workspaceKey, event.runtimeIdentity.generation);
      return;
    }

    availableRuntimeGenerationByWorkspaceKey.set(
      event.workspaceKey,
      event.runtimeIdentity.generation,
    );
    const existing = workspaceIngests.get(event.workspaceKey);
    if (!existing) {
      ensureWorkspaceSubscription({
        workspacePath: event.workspacePath,
        workspaceIdentity: event.workspaceIdentity,
      });
      return;
    }
    if (existing.runtimeGeneration === event.runtimeIdentity.generation) return;
    existing.runtimeGeneration = event.runtimeIdentity.generation;
    existing.hasActivityBaseline = false;
    reportActiveSessions();
    resubscribeWorkspaceAfterRuntimeRestart(event.workspaceKey);
  });

  // The old test fixture/host remains restart compatible when there is no lifecycle; production only uses available/unavailable.
  const runtimeRestartedDisposable = hasRuntimeLifecycle
    ? undefined
    : agentService.onAgentRuntimeRestarted?.((event) => {
        const state = workspaceIngests.get(event.workspaceKey);
        if (state) state.hasActivityBaseline = false;
        reportActiveSessions();
        resubscribeWorkspaceAfterRuntimeRestart(event.workspaceKey);
      });

  function ensureWorkspaceSubscription(target: PixCodeAgentWorkspaceTarget): void {
    if (disposed) {
      return;
    }
    if (!target.workspacePath) {
      return;
    }
    const key = resolveWorkspaceKey(target);
    if (workspaceIngests.has(key)) {
      return;
    }
    const state: WorkspaceIngestState = {
      target: {
        workspacePath: target.workspacePath,
        workspaceIdentity: target.workspaceIdentity,
      },
      runtimeGeneration: availableRuntimeGenerationByWorkspaceKey.get(key) ?? null,
      indexSubscriptionId: null,
      configSubscriptionId: null,
      indexSubscriptionGeneration: 0,
      configSubscriptionGeneration: 0,
      indexPending: null,
      configPending: null,
      indexLogEpoch: null,
      indexSeq: 0,
      configLogEpoch: null,
      configSeq: 0,
      indexHasAppliedBase: false,
      configHasAppliedBase: false,
      indexRecovery: null,
      configRecovery: null,
      indexRecoveryGeneration: 0,
      configRecoveryGeneration: 0,
      indexRetryTimer: null,
      configRetryTimer: null,
      indexRetryAttempt: 0,
      configRetryAttempt: 0,
      indexLastWarnAt: null,
      configLastWarnAt: null,
      summaries: new Map(),
      hasActivityBaseline: false,
      seeded: false,
      frameListenersInstalled: false,
      disposables: [],
      indexAssembler: new TopicWireFrameAssembler(sessionsIndexTopicFrameSchema),
      configAssembler: new TopicWireFrameAssembler(workspaceConfigTopicFrameSchema),
      assemblyTimer: null,
    };
    // The placeholders are written to the Map first to avoid repeated subscriptions during concurrent calls during subscription establishment.
    workspaceIngests.set(key, state);
    // When lifecycle is available, the workspace lacking runtime only retains the dormant placeholder; passive observer
    // The CLI must not be started. When the old host does not have a lifecycle, it will continue to use the compatibility behavior of explicit ensure.
    if (!hasRuntimeLifecycle || state.runtimeGeneration !== null) {
      void establishWorkspaceSubscriptions(state);
    }
  }

  async function syncSnapshotAndBroadcast(
    snapshot: PixCodeSessionStateSnapshot,
    options: {
      modelOverride?: string;
      thoughtLevelOverride?: string;
      unreadSignal?: PixCodeWorkspaceTaskListChanged["unreadSignal"];
      broadcastReason: PixCodeWorkspaceTaskListChanged["reason"] | null;
    },
  ): Promise<PixCodeTaskMeta> {
    if (isAuxiliarySessionKind(snapshot.session.sessionKind))
      return {
        ...snapshot.session.workspace,
        taskId: snapshot.session.sessionId,
        traceId: snapshot.session.traceId ?? generateTraceId(snapshot.session.sessionId),
        title: snapshot.session.title,
        createdAt: snapshot.session.createdAt,
        updatedAt: snapshot.session.updatedAt,
        ...buildPresentationFromSnapshot(snapshot, options),
      };
    const target = { ...snapshot.session.workspace, taskId: snapshot.session.sessionId };
    if (hasUserVisibleContent(snapshot)) {
      await refreshSessionFacts({
        ...snapshot.session.workspace,
        sessionId: snapshot.session.sessionId,
      });
    }
    const presentation = buildPresentationFromSnapshot(snapshot, options);
    // Bugfix: At the same time, index the chat text visible in snapshot.messages.
    // Let the TaskSearchDialog text search hit; the old sqlite row will be naturally backfilled the next time it comes here.
    const searchableText = buildSearchableTextFromSnapshot(snapshot);
    const persisted = await taskIndexRepo.updateTaskPresentation({
      ...target,
      presentation,
      searchableText,
    });
    // Lazy-persistent drafts have no CLI line; only the display value for this call is returned, no index facts are created.
    if (!persisted)
      return {
        ...target,
        traceId: snapshot.session.traceId ?? generateTraceId(target.taskId),
        title: snapshot.session.title,
        createdAt: snapshot.session.createdAt,
        updatedAt: snapshot.session.updatedAt,
        ...presentation,
      };
    // An empty draft is not a persistent session and cannot make list rows or task change broadcasts in advance.
    if (!hasUserVisibleContent(snapshot) || options.broadcastReason === null) return persisted;
    emitWorkspaceTaskListChanged(
      {
        workspacePath: persisted.workspacePath,
        workspaceIdentity: persisted.workspaceIdentity,
        taskId: persisted.taskId,
      },
      persisted,
      options.broadcastReason,
      options.unreadSignal ? { unreadSignal: options.unreadSignal } : undefined,
    );
    return persisted;
  }

  async function syncTaskModel(
    target: PixCodeAgentSessionTarget,
    model: string,
  ): Promise<PixCodeTaskMeta | null> {
    const normalizedModel = model.trim();
    if (!normalizedModel) {
      return null;
    }
    try {
      return await taskIndexRepo.updateTaskPresentation({
        workspacePath: target.workspacePath,
        workspaceIdentity: target.workspaceIdentity,
        taskId: target.sessionId,
        presentation: { model: normalizedModel },
      });
    } catch (error) {
      logger.warn(
        undefined,
        `Synchronizing task model to task index failed taskId=${target.sessionId}`,
        error,
      );
      return null;
    }
  }

  return {
    activeTaskRefs() {
      return [...workspaceIngests.values()].flatMap((state) =>
        [...state.summaries.values()]
          .filter((summary) => !isTerminalPhase(summary.phase))
          .map((summary) => ({ ...state.target, taskId: summary.sessionId })),
      );
    },
    ensureWorkspaceSubscription,

    ensureSessionSubscription(target: PixCodeAgentSessionTarget): void {
      if (!target.sessionId || !target.workspacePath) {
        return;
      }
      ensureWorkspaceSubscription({
        workspacePath: target.workspacePath,
        workspaceIdentity: target.workspaceIdentity,
      });
    },

    mutateSessionFacts,
    syncSnapshotAndBroadcast,

    syncTaskModel,

    emitWorkspaceTaskListChanged,

    getWorkspaceEmitter,

    onDynamicWorkspaceEvent(workspace: WorkspaceEventInput) {
      // Task list mounting will call this entry for all restored workspaces. Listening for events does not mean
      // Users using this workspace are prohibited from activating sessions-index or starting Agent here.
      return getWorkspaceEmitter(workspace).event;
    },

    onSessionTerminalEvent: terminalEventEmitter.event,

    onSessionReadyEvent: readyEventEmitter.event,

    disposeAll(): void {
      disposed = true;
      for (const state of workspaceIngests.values()) {
        state.indexSubscriptionGeneration += 1;
        state.configSubscriptionGeneration += 1;
        state.indexRecoveryGeneration += 1;
        state.configRecoveryGeneration += 1;
        if (state.indexRetryTimer) clearTimeout(state.indexRetryTimer);
        if (state.configRetryTimer) clearTimeout(state.configRetryTimer);
        state.indexRetryTimer = null;
        state.configRetryTimer = null;
        discardIndexRecovery(state);
        discardConfigRecovery(state);
        clearPendingState(state);
        clearActiveSubscriptions(state);
        for (const disposable of state.disposables) {
          try {
            disposable.dispose();
          } catch {
            // Ignore dispose exceptions and ensure all subscriptions are attempted to be released
          }
        }
      }
      workspaceIngests.clear();
      reportActiveSessions();
      for (const emitter of workspaceEmitters.values()) {
        emitter.dispose();
      }
      workspaceEmitters.clear();
      terminalEventEmitter.dispose();
      readyEventEmitter.dispose();
      runtimeLifecycleDisposable?.dispose();
      runtimeRestartedDisposable?.dispose();
      availableRuntimeGenerationByWorkspaceKey.clear();
    },
  };
}

function buildPresentationFromSnapshot(
  snapshot: PixCodeSessionStateSnapshot,
  options?: {
    modelOverride?: string;
    thoughtLevelOverride?: string;
  },
): Pick<PixCodeTaskMeta, "mode" | "model" | "thoughtLevel" | "lastError" | "target"> {
  const modelOverride = options?.modelOverride?.trim();
  const thoughtLevelOverride = options?.thoughtLevelOverride?.trim();
  const meta: Pick<PixCodeTaskMeta, "mode" | "model" | "thoughtLevel" | "lastError" | "target"> = {
    mode: fromPixCodeMode(snapshot.session.mode),
    // When the user explicitly switches the model or the historical model is unavailable, the session operation has already brought the new available model.
    // In this type of scenario, the task model of SQLite must be overwritten synchronously, otherwise the next recovery will still start from the deleted historical model;
    // Ordinary historical snapshots still give priority to the latest message model to avoid reverse contamination of the index by accidentally contaminated settings.current.
    model: modelOverride || formatTaskMetaModelSelectionFromSnapshot(snapshot),
    // When the historical task is restored, snapshot.settings.thoughtLevel may still be the latest value in the draft state of the same workspace.
    // When the recovery entry has brought task-local thoughtLevel, SQLite must write the entry value to avoid contamination when it is opened next time.
    thoughtLevel: thoughtLevelOverride || snapshot.settings.thoughtLevel.current,
    lastError: snapshot.projection.lastError
      ? {
          code: snapshot.projection.lastError.code ?? snapshot.projection.lastError.type,
          ...(snapshot.projection.lastError.detail
            ? { detail: snapshot.projection.lastError.detail }
            : {}),
          // sessions-index terminal resync and task service snapshot must share the same copy
          // lastError attribution, otherwise the error attribution of the hot and cold read paths will drift.
          ...(snapshot.projection.lastError.attribution
            ? { attribution: snapshot.projection.lastError.attribution }
            : {}),
          message: snapshot.projection.lastError.message,
        }
      : undefined,
  };
  if (Object.prototype.hasOwnProperty.call(snapshot.projection, "target")) {
    // The absence of the target field means that this snapshot does not provide goal information and cannot overwrite the old index;
    // Null means that the DB clearly does not have a goal, and the goal in task-index needs to be cleared.
    meta.target = snapshot.projection.target
      ? fromPixCodeGoal(snapshot.projection.target)
      : snapshot.projection.target;
  }
  return meta;
}

// Bugfix: When createSession just returns, snapshot has neither real title nor user message.
// Broadcasting this "blank session" will cause a "New session" placeholder to flash in the sidebar.
// Here it is judged "whether there is content visible to the user". If not, just write sqlite without broadcasting, and then broadcast it after the real title arrives.
function hasUserVisibleContent(snapshot: PixCodeSessionStateSnapshot): boolean {
  const title = snapshot.session.title?.trim() ?? "";
  if (title && !isPixCodeGoalContinuationReminderText(title)) {
    return true;
  }
  if (snapshot.projection.target?.objective.trim()) {
    return true;
  }
  return snapshot.messages.some((message) => {
    if (message.info.role !== "user") return false;
    if (isPixCodeModelOnlySyntheticUserMessage(message)) return false;
    return message.parts.some((part) => part.type === "text" && part.text.trim().length > 0);
  });
}

const TASK_SEARCH_TEXT_MAX_CHARS = 200_000;

// Global conversation search only indexes the chat text that is visible by default, and does not include thought processes, tool calls, and compaction folding areas.
// The assistant saves a text part as a text block (apps/pixcode-cli/docs/design/v2/model/assistant-block-order.md).
// First, splice them directly in order, restore them to the content of the text part before the change, and then process them according to the original rules;
// Taking only the last part will miss the text before the tool is called.
function buildSearchableTextFromSnapshot(snapshot: PixCodeSessionStateSnapshot): string {
  const parts: string[] = [];
  let total = 0;
  // /goal automatic continuation will persist the internal system-reminder as runtime user turn;
  // This content is a model-only input, not a user-visible query, and cannot be written into the sidebar search text.
  for (const message of getPixCodeUserVisibleMessages(snapshot.messages, {
    target: snapshot.projection.target,
  })) {
    const textParts = message.parts.filter(
      (part): part is Extract<PixCodeMessagePart, { type: "text" }> => part.type === "text",
    );
    if (textParts.length === 0) {
      continue;
    }
    const texts =
      message.info.role === "assistant"
        ? [textParts.map((part) => part.text).join("")]
        : textParts.map((part) => part.text);
    for (const text of texts) {
      const content = text.trim();
      if (!content) {
        continue;
      }
      parts.push(content);
      total += content.length;
      if (total >= TASK_SEARCH_TEXT_MAX_CHARS) {
        break;
      }
    }
    if (total >= TASK_SEARCH_TEXT_MAX_CHARS) {
      break;
    }
  }
  // Key business logic: Upper limit truncation to prevent long tasks from enlarging tasks-index.sqlite to affect startup and list queries.
  return parts.join("\n").slice(0, TASK_SEARCH_TEXT_MAX_CHARS);
}

function fromPixCodeMode(mode: PixCodeSessionMode): PixCodeTaskMode {
  return mode === "build" ? "build" : mode;
}

function fromPixCodeGoal(
  goal: NonNullable<PixCodeSessionStateSnapshot["projection"]["target"]>,
): PixCodeTaskGoal {
  return {
    sessionID: goal.sessionId,
    targetID: goal.targetId,
    objective: goal.objective,
    summaryTitle: goal.summaryTitle,
    status: goal.status,
    tokenBudget: goal.tokenBudget,
    tokensUsed: goal.tokensUsed,
    timeUsedSeconds: goal.timeUsedSeconds,
    time: {
      created: goal.createdAt,
      updated: goal.updatedAt,
    },
  };
}
