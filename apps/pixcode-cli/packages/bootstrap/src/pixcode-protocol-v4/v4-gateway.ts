import {
  pluginUiToolResultNotificationSchema,
  type PluginUiToolResultNotification,
} from "@pixcode/shared/mcp-apps";
import { randomUUID } from "node:crypto";
import { LocalTtftRecorder } from "./local-ttft/contract.js";
import { localTtftNow, localTtftFactsSchema } from "@pixcode/shared/pixcode-protocol-v4";
import {
  backgroundBashOutputResultSchema,
  v4BackgroundBashOutputParamsSchema,
  type BackgroundBashOutputResult,
} from "@pixcode/shared/pixcode-protocol-v4";
// V4 conversation gateway (host channel layer CLI side).
// Responsibilities: per-session ConversationTopicPublisher registry + flushWindowMs scheduled scheduling
// + v4/command → CommandInbox → The inbox of the host executor.
//
// Layered Discipline:
// - This class does not do network IO: the physical frame is handed over to the host via host.emitWireFrame (stdio notification/test collector).
// - Command side effects are not implemented in this class: after the inbox ruling is passed, the host operation is called via host.executeCommand
//   Unimplemented commands are returned via structured errors.
// - The flush timer is the only time source, and the publisher itself remains pure pushing (boundaries unchanged).
import type {
  DynamicWorkflowRunArtifact,
  DynamicWorkflowRunArtifactBytes,
  DynamicWorkflowRunArtifactItemsResult,
  DynamicWorkflowRunWorkspaceNode,
  DynamicWorkflowRunWorkspaceNodeResult,
  DynamicWorkflowRunEventsResult,
  DynamicWorkflowRunSessionSummary,
  MessageWithParts,
  SessionEvent,
  TargetChangedPayload,
  TurnId,
  FileSystemErrorCode,
} from "@pixcode/contracts";
import type { ConversationSnapshot } from "@pixcode/shared/pixcode-protocol-v4";
import {
  SessionEventType,
  isFileSystemPortError,
  slimRetainedModelRequest,
} from "@pixcode/contracts";
import type { PixCodeWorkspaceRef } from "@pixcode/shared";
import { extractMarkdownArtifactImageRefs } from "@pixcode/shared";
import type {
  CommandAck,
  AttachmentRef,
  CommandEnvelope,
  CommandKey,
  CommandResult,
  ConversationRowTarget,
  CommandsQueryResult,
  ConversationInputIntent,
  ConversationTopicFrame,
  QueueItem,
  RoutedTopicFrame,
  RoutedTopicWireFrame,
  SessionSummary,
  SessionsIndexReconcileParams,
  SessionsIndexReconcileResult,
  SessionsIndexTopicFrame,
  SubscribeAck,
  V4AttachmentBeginResult,
  V4AttachmentChunkResult,
  V4AttachmentCommitResult,
  V4AttachmentPreviewSourceResult,
  V4AttachmentReadResult,
  V4ConversationAttachmentReadResult,
  V4ConversationAttachmentStatResult,
  V4ConversationFileChangesResult,
  V4ConversationFileRewindPreviewResult,
  V4ConversationPlansResult,
  V4ConversationWorkflowRunArtifactDataResult,
  V4ConversationWorkflowRunArtifactReadResult,
  V4ConversationWorkflowRunArtifactsResult,
  V4ConversationWorkflowRunNodeResultResult,
  V4ConversationWorkflowRunWorkspaceResult,
  V4ConversationWorkflowRunEventsResult,
  V4ConversationWorkflowRunsResult,
  V4ConversationRowsRangeResult,
  WorkspaceConfigState,
  WorkspaceConfigTopicFrame,
  ConversationTelemetryFact,
  CuaPermissionObservation,
  ConversationOpenTiming,
} from "@pixcode/shared/pixcode-protocol-v4";
import {
  DELIVERY_PROFILES,
  PROTOCOL_V4_LIMITS,
  PIXCODE_ATTACHMENT_FAULT_CODES,
  PixCodeAttachmentFaultError,
  readPixCodeAttachmentFaultCode,
  encodeTopicWireFrames,
  commandsQueryParamsSchema,
  commandsQueryResultSchema,
  parseCommandEnvelope,
  measureTopicNotificationEnvelopeBytes,
  parseConversationTopic,
  parseSessionsIndexTopic,
  sessionsIndexReconcileParamsSchema,
  sessionsIndexReconcileResultSchema,
  parseWorkspaceConfigTopic,
  v4AttachmentAbortParamsSchema,
  v4AttachmentBeginParamsSchema,
  v4AttachmentChunkParamsSchema,
  v4AttachmentCommitParamsSchema,
  v4AttachmentPreviewSourceParamsSchema,
  v4AttachmentPreviewSourceResultSchema,
  v4AttachmentReadParamsSchema,
  v4ConversationAttachmentReadParamsSchema,
  v4ConversationAttachmentReadResultSchema,
  v4ConversationAttachmentStatParamsSchema,
  v4ConversationAttachmentStatResultSchema,
  v4ConnectionFlowParamsSchema,
  v4ConversationFileChangesParamsSchema,
  v4ConversationFileRewindPreviewParamsSchema,
  v4ConversationPlansParamsSchema,
  WORKFLOW_ARTIFACT_LIMITS,
  v4ConversationWorkflowRunArtifactDataParamsSchema,
  v4ConversationWorkflowRunArtifactDataResultSchema,
  v4ConversationWorkflowRunArtifactReadParamsSchema,
  v4ConversationWorkflowRunArtifactReadResultSchema,
  v4ConversationWorkflowRunArtifactsParamsSchema,
  v4ConversationWorkflowRunArtifactsResultSchema,
  v4ConversationWorkflowRunNodeResultParamsSchema,
  v4ConversationWorkflowRunNodeResultResultSchema,
  v4ConversationWorkflowRunWorkspaceParamsSchema,
  v4ConversationWorkflowRunWorkspaceResultSchema,
  WORKFLOW_WORKSPACE_LIMITS,
  WORKFLOW_RUN_EVENTS_PAGE_LIMITS,
  v4ConversationWorkflowRunEventsParamsSchema,
  v4ConversationWorkflowRunEventsResultSchema,
  v4ConversationWorkflowRunsParamsSchema,
  v4ConversationWorkflowRunsResultSchema,
  v4ConversationRowsRangeParamsSchema,
  v4ConversationResyncParamsSchema,
  v4ConversationSubscribeParamsSchema,
  v4ConversationUnsubscribeParamsSchema,
} from "@pixcode/shared/pixcode-protocol-v4";
import { AttachmentUploadRegistry } from "./attachment-upload-registry.js";
import {
  ColdSessionResumeCoordinator,
  V4SessionNotResidentError,
  V4SubscribeSessionUnavailableError,
  type ColdSessionResumeOutcome,
} from "./cold-session-resume.js";
import { CommandInbox } from "./command-inbox.js";
import {
  ConversationTopicPublisher,
  ProjectionPayloadTooLargeError,
} from "./conversation-topic-publisher.js";
import type {
  SessionConfigSeed,
  SessionSubagentsSeed,
  SessionUsageSeed,
} from "./product-projection.js";
import type { ConversationRowTargetAction } from "./product-projection.js";
import { SessionsIndexFanoutThrottle } from "./sessions-index-fanout-throttle.js";
import { SessionsIndexPublisher } from "./sessions-index-publisher.js";
import { SessionsIndexPublisherRegistry } from "./sessions-index-publisher-registry.js";
import { WorkspaceConfigPublisher } from "./workspace-config-publisher.js";
import type { TopicFrameReservation } from "./topic-frame-reservation.js";
import {
  ConversationTelemetryFactNormalizer,
  PluginDiscoveryFactNormalizer,
} from "./conversation-telemetry-facts.js";
import { CuaPermissionObservationNormalizer } from "./cua-permission-observation.js";
import { V4CapabilityUnsupportedError } from "./commands/handlers/interaction-background.js";

function toRuntimeTurnId(turnId: string | null): TurnId | null {
  // conversation projection saves product turnId as string for row index;
  // When leaving the gateway to adjust runtime file digest/fallback capabilities, the brand type of contracts needs to be restored.
  return turnId as TurnId | null;
}

function rowTargetActionForCommand(
  type: CommandEnvelope["type"],
): ConversationRowTargetAction | null {
  switch (type) {
    case "forkAssistant":
    case "editUserQuery":
    case "retryTurn":
    case "applyFileRewind":
    case "setAssistantFeedback":
    case "setHighspeedMetrics":
      return type;
    default:
      return null;
  }
}

interface PersistedEventsLoadResult {
  events: SessionEvent[];
  synthesized: boolean;
  /** durable transcript After replaying,live buffer Injected before replacement store-verified child manifest. */
  subagentsSeed?: SessionSubagentsSeed;
  workflowActivityHistory?: import("@pixcode/contracts").DynamicWorkflowActivityHistory | null;
  /** shared_context does not generate visible rows; only desensitized handover metadata is sent. */
  sharedContextImport?: ConversationSnapshot["sharedContextImport"];
  /** Memory eventStore contains the raw sequence water level when taking the snapshot. */
  sourceEventSeq?: number;
  /** Use the same capacity seed as this historical event; null means that the historical water level has been queried but there is no historical water level. */
  usageSeed?: SessionUsageSeed | null;
}

export type V4GatewayErrorContext = Record<string, unknown>;

/**
 * A **whole byte** that has been read back for block read multiplexing.
 *
 * Two families share this table: the preview of the sent attachment (`attachmentRead`) and the bytes of the dwf user plane product
 * (`workflowRunArtifactRead`). Sharing is intentional - the invalidation rules for both are verbatim (TTL, byte budget,
 * The oldest is sorted first, and when the session is destroyed, press `sessionId` to clear), and splitting into two tables will result in two **respective** byte budgets.
 * So the constraint "how many bytes can be cached at most" is no longer clear.
 *
 * Key spaces are distinguished by **first segment tag** (`att` / `dwfart`), not by the number or content of fields - the keys of both families are
 * Four or five segments separated by NUL. The number of segments is the same and the contents may collide (a product id called "1" and an attachmentIndex
 * 1 will look the same), only a first segment that cannot be equal is provably isolated.
 *
 * `bytes` is null indicating that the read is still in flight: it is not counted in the budget at this time, and will not be evicted according to the budget (evicting a
 * The await entry simply causes the next block to reread the entire file, which is what this table is trying to eliminate).
 */
interface BinaryReadCacheEntry {
  sessionId: string;
  accessedAt: number;
  bytes: number | null;
  payload: Promise<{ bytes: Uint8Array; mediaType: string }>;
}

export interface V4GatewayHost {
  /** When the old instance is being dismantled, subscriptions are not allowed to preemptively rebuild the publisher. */
  isSessionStopping?(sessionId: string): boolean;
  cliVersion?: string;
  /** Whether the session is active in the host registry (inbox's sessionNotFound rule based on this). */
  sessionExists(sessionId: string): boolean;
  /**
   * V4 cold recovery hook. gateway wraps runtime activation and projection with the same READY promise
   * hydration; the host is only responsible for restoring the record.
   */
  loadPersistedMessages?(sessionId: string): Promise<MessageWithParts[]>;
  retainSessionRuntime?(sessionId: string): Promise<() => void>;
  resumePersistedSession?(
    sessionId: string,
    resumeThoughtLevel?: string,
    workspace?: PixCodeWorkspaceRef,
    additionalDirectories?: string[],
    persistedMessages?: MessageWithParts[],
  ): Promise<ColdSessionResumeOutcome>;
  /**
   * Downlink physical frame export (the host is responsible for delivery: stdio notification / MessagePort / ws).
   *
   * Logical frame fallback bypasses the 1MiB cap, sharding, and sink-side atomic assembly boundaries; therefore production
   * Both the host and the test host must explicitly receive the physical wire, and the type layer no longer allows logical frames to be returned.
   */
  emitWireFrame(frame: RoutedTopicWireFrame): void;
  /** The fact that the current process live ingest has no text; does not cache and does not enter topic replay. */
  emitConversationTelemetryFact?(fact: ConversationTelemetryFact): void;
  /** Admission ownership is notified independently after the original started, and the old strict fact is not extended. */
  emitTurnAdmissionTelemetry?(
    fact: import("@pixcode/shared/pixcode-protocol-v4").TurnAdmissionTelemetry,
  ): void;
  /** Model request indicators of the current process live; independent notification, without telemetry fact union. */
  emitModelRequestMetrics?(
    fact: import("@pixcode/shared/pixcode-protocol-v4").ModelRequestMetricsFact,
  ): void;
  emitLocalTtftFacts?(facts: import("@pixcode/shared").LocalTtftFacts): void;
  /** Current process live request_access permission fact; no caching, no entry into topic replay. */
  emitCuaPermissionObservation?(observation: CuaPermissionObservation): void;
  /** Window side effect on successful UI tool results; independent of conversation subscription, history hydration. */
  emitPluginUiToolResult?(result: PluginUiToolResultNotification): void;
  /**
   * sessions-index: session → belonging workspaceId (bucket key of list topic).
   * Not implemented (old host) → the sessions-index path is not activated as a whole (no-op) and does not affect conversation.
   */
  getSessionWorkspaceId?(sessionId: string): string | null;
  /** sessions-index: List of sessions with meta information (createdAt/parent session/last activity time). */
  getSessionIndexMeta?(sessionId: string): {
    createdAt: number;
    lastActivityAt: number;
    lastOutcome?: SessionSummary["lastOutcome"];
    parentSessionId?: string;
  } | null;
  /**
   * config seed: the current truth value of the session runtime (model selection/thinking depth/collaboration mode).
   * The initial value of the projection cannot be written as a null value - the default startup model of the runtime, the project persistence mode preference, and the historical session
   * The last selection restored by resume only lives in the runtime (ModelSelected only after switchModelConfig
   * Reissue, there may not be any in the log), the seeds are the only channel for them to enter the projection.
   * Returns null if the session is not registered (gateway skips, keeping empty initial value); not implemented (old host/test stub) same.
   */
  getSessionConfigSeed?(sessionId: string): SessionConfigSeed | null;
  /** Read-only App switches during session creation, do not read real-time settings or infer Memory tool usage. */
  getSessionMemoryEnabled?(sessionId: string): boolean | undefined;
  /**
   * Cold recovery usage seed: transcript synthesis path may only generate 0/default window placeholders
   * ModelComplete; the host can provide real water levels from persistent assistant tokens / runtime snapshot.
   * Persistence of event log reduction results when not implemented.
   */
  getSessionUsageSeed?(
    sessionId: string,
    persistedMessages?: MessageWithParts[],
  ): Promise<SessionUsageSeed | null> | SessionUsageSeed | null;
  /** sessions-index: The session id currently registered in a certain workspace (used for cold start snapshot). */
  listWorkspaceSessionIds?(workspaceId: string): string[];
  /**
   * sessions-index: draft judgment - deferred sessions that are persistent and have not sent the first input are not included in the list.
   * The old workspace prepare path will pre-build the deferred session (list reading sqlite,
   * deferred is not visible); after sessions-index is derived from the live registry, these ghost drafts will
   * Appears in the sidebar as "New Task". After the first sendText upgrades persistence to immediate,
   * The event stream naturally triggers fanOutToIndex to enqueue the session. Not implemented (old host/test stub) → no filtering.
   */
  isDraftSession?(sessionId: string): boolean;
  /**
   * sessions-index: Construct a lightweight summary (cold start seed) of all sessions in a workspace directly from the persistence store.
   * Sessions that are not loaded (without a live publisher) are listed by it; loaded sessions are overwritten by the gateway with a live projection.
   * Store reading is asynchronous, so Promise is allowed to be returned (gateway awaits when subscribing; synchronous stub returns an array directly).
   */
  getStoredSessionSummaries?(workspaceId: string): Promise<SessionSummary[]> | SessionSummary[];
  reconcileSessions?(params: SessionsIndexReconcileParams): Promise<SessionsIndexReconcileResult>;
  /**
   * 3.3.6 Remote history compatibility: use precise task allowlist idempotent claim to return strict identity digest.
   * Non-remote workspace returns null; failure can be downgraded to an empty array, and subsequent subscriptions carrying allowlist will be retried.
   */
  refreshLegacySessionSummaries?(
    workspaceId: string,
    legacyTaskIds: readonly string[],
  ): Promise<SessionSummary[] | null> | SessionSummary[] | null;
  /**
   * Session summary of cwd in managed worktree under local workspace (docs/git/worktree.md §6.6.2).
   * The id is accurately provided by the Host from tasks-index; it is read-only and will be returned after the host verifies ownership.
   */
  getWorktreeSessionSummaries?(
    workspaceId: string,
    sessionIds: readonly string[],
  ): Promise<SessionSummary[]> | SessionSummary[];
  /**
   * workspace-config: The configuration directory of a certain workspace (config options + slash command).
   * The seed and invalidateWorkspaceConfig re-pull when subscribing all go here.
   * Not implemented (old host/test stub) → workspace-config path degrades to an empty directory snapshot.
   */
  getWorkspaceConfig?(
    workspaceId: string,
  ): Promise<WorkspaceConfigState | null> | WorkspaceConfigState | null;
  readBackgroundBashOutput?(sessionId: string, workId: string): Promise<BackgroundBashOutputResult>;
  /** Side effects of executing the accepted command; the return value is entered into ACK.result (fork/createSession with sessionId). */
  executeCommand(
    envelope: CommandEnvelope,
    admission?: { admissionSeq: number; admittedAt: number; queueItemId: string },
  ): Promise<CommandResult | undefined>;
  /** Enter durable admission before executing the command; return the same complete intent for inbox pin. */
  admitCommandInput?(
    envelope: CommandEnvelope,
    admission: { admissionSeq: number; admittedAt: number; queueItemId: string },
  ): Promise<ConversationInputIntent | null>;
  cancelCommandInput?(
    envelope: CommandEnvelope,
    queueItemId: string,
    reason: string,
  ): Promise<void>;
  /** Terminate the current turn when the projection exceeds 16MiB during operation; the same fault cycle is guaranteed to be called only once by the gateway. */
  terminateTurnForProjectionFault?(
    sessionId: string,
    reasonCode: "proto.payloadTooLarge",
  ): Promise<void> | void;
  /** commands/query persistence fallback; four sources must be hit exactly by sourceCommandId. */
  lookupTranscriptCommand?(key: CommandKey): Promise<CommandAck | null> | CommandAck | null;
  lookupTimelineCommand?(key: CommandKey): Promise<CommandAck | null> | CommandAck | null;
  lookupChildCommand?(key: CommandKey): Promise<CommandAck | null> | CommandAck | null;
  lookupDiscardedCommand?(key: CommandKey): Promise<CommandAck | null> | CommandAck | null;
  /** After transcript atomic promotion, the old lazy seed is synchronized and invalidated, and then the CommandInbox live pin is released. */
  invalidatePersistentCommandFacts?(sessionId: string): void;
  /** canonical goal complete has entered projection; host side effects must be detached, blocking ingest is prohibited. */
  onTargetCompleted?(sessionId: string, event: SessionEvent): void;
  /** Highspeed's actual time is spent in CLI final state transcript; host side effects must be detached. */
  onHighspeedTurnTerminal?(
    sessionId: string,
    event: SessionEvent,
    snapshot: ConversationSnapshot,
  ): void;
  /** Write session artifacts in one go after complete chunk transaction commit. */
  putSessionAttachment?(
    sessionId: string,
    input: { fileName: string; mime: string; bytes: Uint8Array },
  ): Promise<{ ref: string }>;
  /** Sent image/video/PDF read-only query;gateway Finish row/ref Access to the host is only allowed after authorization. */
  readSessionAttachment?(
    sessionId: string,
    input: {
      ref: string;
      mime: string;
      maxBytes: number;
      messageId?: string;
      attachmentIndex?: number;
    },
  ): Promise<{ bytes: Uint8Array; mediaType: string }>;
  /** Share userInput attachment metadata stat in the selection stage; gateway first completes row/index authorization. */
  statSessionAttachment?(
    sessionId: string,
    input: {
      ref: string;
      mime: string;
      messageId?: string;
      attachmentIndex?: number;
    },
  ): Promise<{ totalBytes: number; mediaType: string; mtimeMs?: number }>;
  /** Desktop local has sent the video path; gateway is allowed to enter the host after completing row/index authorization. */
  resolveSessionAttachmentPreviewSource?(
    sessionId: string,
    input: {
      ref: string;
      mime: string;
      messageId?: string;
      attachmentIndex?: number;
    },
  ): Promise<V4AttachmentPreviewSourceResult>;
  getConversationFileChanges?(
    sessionId: string,
    targetRowId: number,
    messageIds: string[],
    targetTurnId: TurnId | null,
  ): Promise<V4ConversationFileChangesResult>;
  previewConversationFileRewind?(
    sessionId: string,
    targetRowId: number,
    messageIds: string[],
    targetTurnId: TurnId | null,
  ): Promise<V4ConversationFileRewindPreviewResult>;
  /**
   * The event log pagination of workflow run (details page audit page). Absent = the session runtime does not have this capability
   * (dwf journal is unavailable → run service is not structured at all), the gateway returns an error that the structuring capability is not supported accordingly.
   */
  listDynamicWorkflowRunEvents?(
    sessionId: string,
    input: { runId: string; afterSequence?: number; limit?: number; maxBytes?: number },
  ): Promise<DynamicWorkflowRunEventsResult>;
  /**
   * Enumeration side of dwf run (discovery query after restart).
   * The absence condition is the same as {@link listDynamicWorkflowRunEvents}.
   */
  listDynamicWorkflowRuns?(
    sessionId: string,
    input: { limit?: number },
  ): Promise<DynamicWorkflowRunSessionSummary[]>;
  /**
   * Read the user interface product of workflow run. Sanjo was present together,
   * Absent together (registration with the same condition on the app side). The absence condition is the same as {@link listDynamicWorkflowRunEvents}.
   *
   * ⚠ Terminology: artifact = the output of a script published to the user via `artifact.*`, not the top-level return value of run.
   */
  listDynamicWorkflowRunArtifacts?(
    sessionId: string,
    input: { runId: string },
  ): Promise<readonly DynamicWorkflowRunArtifact[] | undefined>;
  listDynamicWorkflowRunArtifactItems?(
    sessionId: string,
    input: {
      runId: string;
      artifactId: string;
      afterSequence?: number;
      limit: number;
      maxBytes: number;
      fields?: readonly string[];
    },
  ): Promise<DynamicWorkflowRunArtifactItemsResult>;
  readDynamicWorkflowRunArtifact?(
    sessionId: string,
    input: { runId: string; artifactId: string; version: number },
  ): Promise<DynamicWorkflowRunArtifactBytes | undefined>;
  /**
   * workflow run's workspace transcript: two items present together,
   * Absent together. Authorization is on the host side (run belongs to this session); rejection and unknown return `undefined`.
   */
  listDynamicWorkflowRunWorkspaceNodes?(
    sessionId: string,
    input: { runId: string },
  ): Promise<readonly DynamicWorkflowRunWorkspaceNode[] | undefined>;
  readDynamicWorkflowRunNodeResult?(
    sessionId: string,
    input: { runId: string; siteId: string; ordinal: number; maxBytes: number },
  ): Promise<DynamicWorkflowRunWorkspaceNodeResult | undefined>;
  /**
   * hydration: Read the session's persistence events for cold subscription reconstruction projection (fork child/resume/
   * app-restart). `synthesized=true` means that the event log cannot cover transcript, and events are from
   * Transcript is synthesized in reverse - even if there is a cold publisher at this time (the ingest of fork resume takes the lead)
   * (built) must also be rebuilt, otherwise history will not be reflected. `synthesized=false` (full event log) is retained
   * There is a live publisher (streaming cannot be interrupted by rebuilding). Unimplemented (old host) cold subscriptions degrade to empty projections.
   */
  loadPersistedEvents?(
    sessionId: string,
    persistedMessages?: MessageWithParts[],
  ): Promise<PersistedEventsLoadResult>;
  /** Only used for low-frequency life cycle and recovery decisions; high-frequency event/stream trace is prohibited from taking production logs. */
  onDebug?(message: string): void;
  onError?(scope: string, error: unknown, context?: V4GatewayErrorContext): void;
}

export interface ConversationV4GatewayOptions {
  now?: () => number;
  /** logEpoch generator (random in-process by default; test injects fixed values ​​to ensure determinism). */
  createLogEpoch?: (sessionId: string) => string;
}

interface FlushState {
  sessionId: string;
  topic: string;
  subscriptionId: string;
  connectionId: string;
  deliveryProfile: "continuous" | "replayable";
  flushWindowMs: number;
  timer: ReturnType<typeof setTimeout> | null;
}

interface HydrationBuffer {
  cancelled: boolean;
  eventIds: Set<string>;
  rawEvents: SessionEvent[];
}

interface RawSequenceState {
  /** A runtime raw cursor that has been consumed by cold snapshot or live replay. */
  sourceEventSeq: number;
  /** transportSeq = rawSeq + offset; it will be corrected forward when sequence=0 is encountered. */
  offset: number;
  lastTransportSeq: number;
  seenEventIds: Set<string>;
  /** Events that the publisher has successfully applied; events that the runtime sink has seen but are still in the gap buffer are not included in this collection. */
  appliedEventIds: Set<string>;
  /** The fact that publisher apply fails; the temporary sink must reject immediately when it is late to register the waiter. */
  failedEventById: Map<string, Error>;
  /** notify sink can be out of order; it can only drain to the projection if it is continuous from sourceEventSeq+1. */
  pendingByRawSeq: Map<number, SessionEvent>;
  /** synthesized hydration When reconstructing the projection, make up for the raw facts that have been reached after the persistent read boundary. */
  recentRawEventsById: Map<string, SessionEvent>;
}

interface ProjectionEventCommitWaiter {
  resolve(): void;
  reject(error: Error): void;
}

const PROJECTION_EVENT_COMMIT_TIMEOUT_MS = 25_000;
const MAX_TELEMETRY_EVENT_IDS = 2_000;
/** When the detached subagent child has no subscribers after the final state, the publisher is retained for a period of time before being released by a low-frequency tick. */
export const DETACHED_CHILD_PUBLISHER_GRACE_MS = 120_000;

class ProjectionEventCommitWaitError extends Error {
  constructor(
    readonly reasonCode:
      | "fault.projectionEventCommit.aborted"
      | "fault.projectionEventCommit.applyFailed"
      | "fault.projectionEventCommit.disposed"
      | "fault.projectionEventCommit.gatewayDisposed"
      | "fault.projectionEventCommit.rehydrated"
      | "fault.projectionEventCommit.timeout",
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "ProjectionEventCommitWaitError";
  }
}

/**
 * Server internal dispatch results: initial frame only for request-scoped post-response outbox
 * Consumed, the public JSON-RPC result schema is always strictly `{ ack }`.
 */
export interface V4SubscribeDispatchResult<TFrame> {
  ack: SubscribeAck & { openTiming?: ConversationOpenTiming };
  initialFrame: TFrame | null;
  initialWires: RoutedTopicWireFrame[];
  commit(): boolean;
}

export function encodeReservedTopicFrame(
  reservation: TopicFrameReservation<RoutedTopicFrame>,
): RoutedTopicWireFrame[] {
  return encodeTopicWireFrames(reservation.frame, {
    deliveryKind: reservation.deliveryKind,
    topic: reservation.frame.topic,
    subscriptionId: reservation.frame.subscriptionId,
    logicalFrameId: reservation.logicalFrameId,
    logicalFrameOrdinal: reservation.logicalFrameOrdinal,
    measurePhysicalFrameBytes: (wire) => measureTopicNotificationEnvelopeBytes(wire).maxBytes,
  }) as RoutedTopicWireFrame[];
}

/** Commit publisher water level only after all physical wires are accepted by downstream. */
export function emitReservedTopicFrame<F extends RoutedTopicFrame>(
  reservation: TopicFrameReservation<F>,
  emit: (wire: RoutedTopicWireFrame) => unknown,
): boolean {
  const wires = encodeReservedTopicFrame(reservation as TopicFrameReservation<RoutedTopicFrame>);
  for (const wire of wires) emit(wire);
  return reservation.commit();
}

function subscriptionRouteKey(topic: string, subscriptionId: string, connectionId: string): string {
  return `${topic}\0${subscriptionId}\0${connectionId}`;
}

function defaultLogEpoch(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function artifactRefBelongsToSession(ref: string, sessionId: string): boolean {
  return ref.startsWith(`pixcode-artifact://${encodeURIComponent(sessionId)}/`);
}

/** A collection of error codes for attachments that "certainly do not exist" at the file system layer. */
const MISSING_ATTACHMENT_FS_CODES = new Set<FileSystemErrorCode>([
  "not_found",
  "is_directory",
  "not_file",
]);

/**
 * Convert errors thrown by host / FileSystemPort into attachment faults with stable codes.
 * When the host has given a structured fault code, it is transparently transmitted as it is, and the rest is determined according to FileSystemPortError.code;
 * If there is no match, the original error will be maintained and the upper layer will treat it as "unknown" instead of guessing a definite classification.
 */
function toShareStatFault(error: unknown): unknown {
  if (readPixCodeAttachmentFaultCode(error)) return error;
  if (isFileSystemPortError(error) && MISSING_ATTACHMENT_FS_CODES.has(error.code)) {
    return new PixCodeAttachmentFaultError(PIXCODE_ATTACHMENT_FAULT_CODES.shareStatNotFound, {
      cause: error,
    });
  }
  return error;
}

export class ConversationV4Gateway {
  private readonly publishers = new Map<string, ConversationTopicPublisher>();
  /** sessions-index: workspaceId → list publisher (parallel to conversation, independent of seq/logEpoch). */
  private readonly indexPublishers = new SessionsIndexPublisherRegistry();
  /** workspace-config: workspaceId → configuration directory publisher (conflated overall replacement state). */
  private readonly configPublishers = new Map<string, WorkspaceConfigPublisher>();
  /** The session that has completed the first hydration (to avoid repeated rebuilds/double counting, see hydratePublisher). */
  private readonly hydratedSessions = new Set<string>();
  /** The first hydration is flown individually according to the session; concurrent panes share the same reconstruction result. */
  private readonly hydrationInFlight = new Map<string, Promise<ConversationTopicPublisher>>();
  /** Cold activation reaches the READY water level of hydration; only blocks command/query during this recovery period. */
  private readonly historyOpenings = new Map<
    string,
    {
      history: Promise<ConversationTopicPublisher>;
      messages: Promise<MessageWithParts[]>;
      finished: Promise<void>;
      start: () => void;
      cancel: () => void;
    }
  >();
  private readonly readyFlights = new Map<string, Promise<ConversationTopicPublisher>>();
  /** load await raw accepted events in the window; fill them in according to cursor/eventId after reconstruction. */
  private readonly hydrationBuffers = new Map<string, HydrationBuffer>();
  /** transcript Synthetic sequence with runtime raw between sequences per-session Monotone mapping. */
  private readonly rawSequenceStates = new Map<string, RawSequenceState>();
  /** connection-independent; command admission is decoupled from the transport subscription life cycle. */
  private readonly projectionEventCommitWaiters = new Map<
    string,
    Map<string, Set<ProjectionEventCommitWaiter>>
  >();
  /** A live child that does not have an independent bootstrap record, but has raw events continuously forwarded by the parent runtime. */
  private readonly detachedLiveSessions = new Set<string>();
  /**
   * The detached subagent child’s parent record ownership and final state time. The child does not have its own record, and the publisher can only be released with the parent record.
   * Or it will be released by a low-frequency tick after the turn ends and there are no subscribers and exceeds grace; otherwise, it will stay until the process exits.
   */
  private readonly detachedChildParent = new Map<string, string>();
  private readonly detachedChildrenByParent = new Map<string, Set<string>>();
  private readonly detachedTerminalAt = new Map<string, number>();
  /** Cold recovery coordinator (existing activation solo + error typing). */
  private readonly coldResume: ColdSessionResumeCoordinator;
  /** Subscription → flush scheduling status (publisher does not hold a timer internally, scheduling belongs to the gateway). */
  private readonly flushStates = new Map<string, FlushState>();
  /** ACK/outbox control reservations that have not yet been admitted are prohibited from being preemptively sent by online flush. */
  private readonly controlReservations = new WeakSet<object>();
  /** transport high-water pause only isolates by trusted connectionId and does not change the true value of ingest/publisher. */
  private readonly pausedConnections = new Set<string>();
  /** A runtime stop is only triggered once in an out-of-bounds cycle; it is released after the final event arrives. */
  private readonly projectionFaultedSessions = new Set<string>();
  private readonly inbox: CommandInbox;
  private readonly attachmentUploads: AttachmentUploadRegistry;
  private readonly binaryReadCache = new Map<string, BinaryReadCacheEntry>();
  private binaryReadCacheBytes = 0;
  private readonly localTtft = new LocalTtftRecorder(
    localTtftNow,
    () => {
      this.host.onError?.(
        "v4.localTtft.completedCapacity",
        new Error("TTFT completed record capacity exceeded"),
      );
    },
    (facts) => {
      const parsed = localTtftFactsSchema.safeParse(facts);
      if (parsed.success) this.host.emitLocalTtftFacts?.(parsed.data);
    },
  );
  /** Index fan-out throttling of high-frequency progress events (14-sessions-index "event fan-out rhythm"). */
  private readonly indexFanoutThrottle = new SessionsIndexFanoutThrottle({
    publish: (sessionId) => this.publishCurrentSummaryToIndex(sessionId),
  });
  private readonly attachmentPruneTimer: ReturnType<typeof setInterval>;
  private readonly now: () => number;
  private readonly createLogEpoch: (sessionId: string) => string;
  private readonly telemetryNormalizer = new ConversationTelemetryFactNormalizer();
  private readonly pluginDiscoveryNormalizer = new PluginDiscoveryFactNormalizer();
  private readonly cuaPermissionNormalizer = new CuaPermissionObservationNormalizer();
  private readonly telemetryEventIds = new Set<string>();
  private disposed = false;

  /** Lightweight metadata update after session entry status change, without replaying conversation event. */
  updateSharedContextImport(
    sessionId: string,
    source: ConversationSnapshot["sharedContextImport"],
  ): void {
    const publisher = this.publishers.get(sessionId);
    if (!publisher) return;
    publisher.seedSharedContextImport(source);
    for (const [routeKey, state] of this.flushStates) {
      if (state.sessionId === sessionId) this.scheduleFlush(routeKey, state, publisher);
    }
  }

  /** After durable session_input has been submitted, it is released before Core starts; the life cycle is still controlled by the original owner. */
  admitPendingInput(sessionId: string, envelope: CommandEnvelope, admittedAt: number): void {
    const publisher = this.ensurePublisher(sessionId);
    const snapshot = publisher.getSnapshot();
    if (
      snapshot.pendingCommands.some((command) => command.commandId === envelope.commandId) ||
      snapshot.queue.items.some((item) => item.sourceCommandId === envelope.commandId)
    )
      return;
    this.updatePendingInputs(sessionId, publisher, [
      ...snapshot.pendingCommands,
      {
        commandId: envelope.commandId,
        clientId: envelope.clientId,
        type: envelope.type,
        state: "accepted",
        at: admittedAt,
      },
    ]);
  }

  cancelPendingInput(sessionId: string, commandId: string): void {
    const publisher = this.publishers.get(sessionId);
    if (!publisher) return;
    const pending = publisher.getSnapshot().pendingCommands;
    const remaining = pending.filter((command) => command.commandId !== commandId);
    if (remaining.length !== pending.length)
      this.updatePendingInputs(sessionId, publisher, remaining);
  }

  private updatePendingInputs(
    sessionId: string,
    publisher: ConversationTopicPublisher,
    pending: ConversationSnapshot["pendingCommands"],
  ): void {
    publisher.setPendingCommands(pending);
    const sequence = this.getOrCreateRawSequenceState(sessionId);
    sequence.lastTransportSeq = publisher.getSnapshot().seq;
    sequence.offset = sequence.lastTransportSeq - sequence.sourceEventSeq;
    for (const [routeKey, state] of this.flushStates) {
      if (state.sessionId === sessionId) this.scheduleFlush(routeKey, state, publisher);
    }
  }

  constructor(
    private readonly host: V4GatewayHost,
    options: ConversationV4GatewayOptions = {},
  ) {
    this.now = options.now ?? Date.now;
    this.createLogEpoch = options.createLogEpoch ?? defaultLogEpoch;
    this.coldResume = new ColdSessionResumeCoordinator(host);
    this.inbox = new CommandInbox({
      prepareDecision: async (envelope) => {
        // The restart is waiting for the old inbox to close, and the late command cannot be allowed to wait for the same restart in reverse, resulting in mutual equality.
        if (envelope.sessionId && this.host.isSessionStopping?.(envelope.sessionId))
          throw new Error("fault.sessionLifecycle.stopping");
        if (
          envelope.sessionId &&
          (envelope.type === "renameSession" || envelope.type === "deleteSession") &&
          !this.host.sessionExists(envelope.sessionId)
        ) {
          // Rename/deletion of historical rows is still written as a persistent fact by the original CLI command; only cold restored after the real command admission.
          // The identity is the workspace injected by the Host (docs/git/worktree.md §9.3), otherwise the key of the worktree session
          // The cwd will be reconstructed as the worktree path according to the storage.
          // Old title handover may occur before the subscription is restored. Reuse the two-stage opening and let the later arriving history subscribe
          // The first frame can be read; the migration command still waits for the same READY and does not create another publisher or execution instance.
          if (this.host.loadPersistedMessages)
            await this.prepareSessionHistory(envelope.sessionId, envelope.workspace);
          await this.ensureColdReadyPublisher(envelope.sessionId, undefined, envelope.workspace);
        }
      },
      getRevision: (sessionId) => {
        if (
          !this.host.sessionExists(sessionId) &&
          !this.publishers.get(sessionId)?.getSnapshot().runtimeInitialization
        )
          return null;
        // Session is known but no events yet → projection is not built, revision is considered 0 (draft starting point).
        return this.publishers.get(sessionId)?.getSnapshot().revision ?? 0;
      },
      getLogEpoch: (sessionId) => this.publishers.get(sessionId)?.getSnapshot().logEpoch ?? null,
      validateRowTarget: (envelope) => {
        const action = rowTargetActionForCommand(envelope.type);
        if (!action || envelope.sessionId === null) return { verdict: "allow" };
        const target = (envelope.payload as { target?: ConversationRowTarget }).target;
        if (!target) return { verdict: "reject", reasonCode: "proto.invalidPayload" };
        const resolution = this.publishers
          .get(envelope.sessionId)
          ?.resolveRowActionTarget(target, action);
        if (!resolution) return { verdict: "stale", reasonCode: "proto.staleTarget" };
        if (resolution.ok) return { verdict: "allow" };
        return resolution.status === "stale"
          ? { verdict: "stale", reasonCode: resolution.reasonCode }
          : { verdict: "reject", reasonCode: resolution.reasonCode };
      },
      // Reject new executions after inbox deduplication and do not accept unready input into the run queue.
      guard: (envelope) => {
        const initialization =
          envelope.sessionId === null
            ? undefined
            : this.publishers.get(envelope.sessionId)?.getSnapshot().runtimeInitialization;
        return initialization && initialization.status !== "ready"
          ? {
              verdict: "reject",
              reasonCode:
                initialization.status === "failed"
                  ? "guard.runtimeInitializationFailed"
                  : "guard.runtimeInitializing",
            }
          : { verdict: "allow" };
      },
      lookupTranscriptCommand: (key) => this.host.lookupTranscriptCommand?.(key) ?? null,
      lookupTimelineCommand: (key) => this.host.lookupTimelineCommand?.(key) ?? null,
      lookupChildCommand: (key) => this.host.lookupChildCommand?.(key) ?? null,
      lookupDiscardedCommand: (key) => this.host.lookupDiscardedCommand?.(key) ?? null,
      now: this.now,
    });
    this.attachmentUploads = new AttachmentUploadRegistry({
      now: this.now,
      putSessionAttachment: async (sessionId, input) => {
        if (!this.host.putSessionAttachment) {
          throw new Error("fault.attachment.putUnsupported");
        }
        return this.host.putSessionAttachment(sessionId, input);
      },
    });
    this.attachmentPruneTimer = setInterval(
      () => this.attachmentUploads.pruneExpired(),
      Math.min(30_000, PROTOCOL_V4_LIMITS.attachmentUploadTtlMs),
    );
    (
      this.attachmentPruneTimer as ReturnType<typeof setInterval> & { unref?: () => void }
    ).unref?.();
  }

  setConnectionFlowState(rawParams: unknown): void {
    const params = v4ConnectionFlowParamsSchema.parse(rawParams);
    if (params.state === "closed") {
      this.pausedConnections.delete(params.connectionId);
      this.clearConnectionFlushTimers(params.connectionId);
      this.attachmentUploads.clearConnection(params.connectionId);
      return;
    }
    if (params.state === "saturated") {
      if (this.pausedConnections.has(params.connectionId)) return;
      this.pausedConnections.add(params.connectionId);
      this.clearConnectionFlushTimers(params.connectionId);
      return;
    }
    if (!this.pausedConnections.delete(params.connectionId)) return;
    this.flushConnection(params.connectionId);
  }

  private clearConnectionFlushTimers(connectionId: string): void {
    for (const state of this.flushStates.values()) {
      if (state.connectionId !== connectionId || state.timer === null) continue;
      clearTimeout(state.timer);
      state.timer = null;
    }
  }

  private flushConnection(connectionId: string): void {
    for (const [routeKey, state] of this.flushStates) {
      if (state.connectionId !== connectionId) continue;
      if (state.timer) clearTimeout(state.timer);
      state.timer = null;
      const publisher = this.publishers.get(state.sessionId);
      if (!publisher?.hasSubscription(state.subscriptionId, connectionId)) {
        this.flushStates.delete(routeKey);
        continue;
      }
      const reservation = publisher.reserveFlush(state.subscriptionId);
      if (!reservation) continue;
      try {
        this.emitReservation(reservation);
      } catch (error) {
        this.host.onError?.("v4.frame.emit", error);
      }
    }
    for (const workspaceId of this.indexPublishers.keys()) {
      this.flushIndex(workspaceId, connectionId);
    }
    for (const workspaceId of this.configPublishers.keys()) {
      this.flushConfig(workspaceId, connectionId);
    }
  }

  /** Authoritative event entry: projection advancement + each subscriber schedules frames according to profile.flushWindowMs. */
  ingest(sessionId: string, event: SessionEvent): void {
    if (this.disposed) return;
    const hydrationBuffer = this.hydrationBuffers.get(sessionId);
    if (hydrationBuffer) {
      const eventId = String(event.id);
      if (hydrationBuffer.eventIds.has(eventId)) return;
      // Remember the raw fact first; it may not be included in the publisher temporarily because the preamble has not yet arrived.
      hydrationBuffer.eventIds.add(eventId);
      hydrationBuffer.rawEvents.push(event);
    }
    this.emitLiveTelemetryFact(sessionId, event);
    for (const normalizedEvent of this.normalizeRuntimeEventSequence(sessionId, event)) {
      try {
        this.localTtft.event(sessionId, normalizedEvent);
      } catch (error) {
        try {
          this.host.onError?.("v4.localTtft.observe", error);
        } catch {
          /* Diagnostic callbacks also cannot block the actual content. */
        }
      }
      this.ingestNormalizedEvent(sessionId, normalizedEvent);
    }
  }

  private emitLiveTelemetryFact(sessionId: string, event: SessionEvent): void {
    const eventId = String(event.id);
    // The main session and detached child maintain event sequences respectively, and eventId cannot be assumed to span
    // session is globally unique. The old deduplication only uses eventId, which will misjudge the child's event with the same number as the main session replay.
    // Causes the frontend Subagent's true turn facts to be silently discarded.
    const telemetryEventKey = `${sessionId}\0${eventId}`;
    if (this.telemetryEventIds.has(telemetryEventKey)) return;
    this.telemetryEventIds.add(telemetryEventKey);
    if (this.telemetryEventIds.size > MAX_TELEMETRY_EVENT_IDS) {
      const oldest = this.telemetryEventIds.values().next().value;
      if (typeof oldest === "string") this.telemetryEventIds.delete(oldest);
    }
    try {
      const config =
        this.publishers.get(sessionId)?.getSnapshot().config ??
        this.host.getSessionConfigSeed?.(sessionId) ??
        undefined;
      const fact = this.telemetryNormalizer.normalize(sessionId, event, {
        memoryEnabled: this.host.getSessionMemoryEnabled?.(sessionId),
        modelName: config?.model,
        modelProvider: config?.provider,
      });
      if (fact) {
        this.host.emitConversationTelemetryFact?.(fact);
      }
      const admission = this.telemetryNormalizer.normalizeTurnAdmission(sessionId, event);
      if (admission) this.host.emitTurnAdmissionTelemetry?.(admission);
      const metrics = this.telemetryNormalizer.normalizeModelRequestMetrics(sessionId, event, {
        memoryEnabled: this.host.getSessionMemoryEnabled?.(sessionId),
      });
      if (metrics) this.host.emitModelRequestMetrics?.(metrics);
    } catch (error) {
      // Turn facts must not back-block conversation projections; strict schema failures only log diagnostics.
      this.host.onError?.("v4.telemetry.normalize", error);
    }
    try {
      // The same event can generate tool facts and plug-in recommendation facts at the same time; the latter is converted from the desktop Host single point into a plug-in business buried point.
      const pluginFact = this.pluginDiscoveryNormalizer.normalize(sessionId, event);
      if (pluginFact) this.host.emitConversationTelemetryFact?.(pluginFact);
    } catch (error) {
      this.host.onError?.("v4.telemetry.pluginDiscovery", error);
    }
    try {
      const observation = this.cuaPermissionNormalizer.normalize(sessionId, event);
      if (observation) this.host.emitCuaPermissionObservation?.(observation);
    } catch (error) {
      // Permission observation is only a live UI prompt, and schema or projection exceptions cannot block the conversation main link.
      this.host.onError?.("v4.cuaPermissionObservation.normalize", error);
    }
  }

  /** Wait for the specified raw event to actually complete reorder drain + publisher projection apply. */
  waitForProjectionEventCommit(
    sessionId: string,
    eventId: string,
    options: { signal?: AbortSignal } = {},
  ): Promise<void> {
    if (this.disposed) {
      return Promise.reject(
        new ProjectionEventCommitWaitError(
          "fault.projectionEventCommit.gatewayDisposed",
          "conversation gateway is disposed",
        ),
      );
    }
    const state = this.getOrCreateRawSequenceState(sessionId);
    if (state.appliedEventIds.has(eventId)) return Promise.resolve();
    const failed = state.failedEventById.get(eventId);
    if (failed) return Promise.reject(failed);
    if (options.signal?.aborted) {
      return Promise.reject(
        new ProjectionEventCommitWaitError(
          "fault.projectionEventCommit.aborted",
          `projection event commit wait aborted: ${eventId}`,
          { cause: options.signal.reason },
        ),
      );
    }
    return new Promise<void>((resolve, reject) => {
      const byEvent = this.projectionEventCommitWaiters.get(sessionId) ?? new Map();
      this.projectionEventCommitWaiters.set(sessionId, byEvent);
      const waiters = byEvent.get(eventId) ?? new Set();
      byEvent.set(eventId, waiters);
      let settled = false;
      const cleanup = () => {
        clearTimeout(timeout);
        options.signal?.removeEventListener("abort", onAbort);
        waiters.delete(waiter);
        if (waiters.size === 0) byEvent.delete(eventId);
        if (byEvent.size === 0) this.projectionEventCommitWaiters.delete(sessionId);
      };
      const waiter: ProjectionEventCommitWaiter = {
        resolve: () => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve();
        },
        reject: (error) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(error);
        },
      };
      const onAbort = () => {
        // Only rejecting the current waiter will keep the TurnStarted in the raw gap alive;
        // After the command has been canceled, the gap is filled, and late events will still enter the canonical projection.
        // The event failure must be solidified into the sequence state. Subsequent drain will only advance the cursor and no longer apply.
        this.rejectProjectionEventCommit(
          sessionId,
          eventId,
          new ProjectionEventCommitWaitError(
            "fault.projectionEventCommit.aborted",
            `projection event commit wait aborted: ${eventId}`,
            { cause: options.signal?.reason },
          ),
        );
      };
      const timeout = setTimeout(() => {
        this.rejectProjectionEventCommit(
          sessionId,
          eventId,
          new ProjectionEventCommitWaitError(
            "fault.projectionEventCommit.timeout",
            `projection event commit wait timed out: ${eventId}`,
          ),
        );
      }, PROJECTION_EVENT_COMMIT_TIMEOUT_MS);
      timeout.unref?.();
      waiters.add(waiter);
      options.signal?.addEventListener("abort", onAbort, { once: true });
    });
  }

  /** Authorization has been submitted to the task transaction. Failure to retry must replay the authoritative log, and cannot elevate the authority again or discard the submission fact. */
  async waitForPermissionGrantCommit(sessionId: string, eventId: string): Promise<void> {
    const state = this.getOrCreateRawSequenceState(sessionId);
    if (state.failedEventById.has(eventId)) {
      const event = state.recentRawEventsById.get(eventId);
      if (
        event?.type !== SessionEventType.SessionModeChanged ||
        !(event.payload as { permissionGrant?: unknown }).permissionGrant
      ) {
        throw new Error("Permission grant event unavailable for recovery");
      }
      await this.hydrationInFlight.get(sessionId);
      this.hydratedSessions.delete(sessionId);
      await this.hydratePublisher(sessionId, undefined, true);
    }
    await this.waitForProjectionEventCommit(sessionId, eventId);
  }

  private ingestNormalizedEvent(sessionId: string, event: SessionEvent): void {
    const publisher = this.ensurePublisher(sessionId);
    const promotedQueueRemoval =
      event.type === SessionEventType.TurnSteerDiscarded &&
      (event.payload as { reason?: string }).reason === "promoted";
    const removedQueueItems =
      event.type === SessionEventType.TurnSteerDrained ||
      event.type === SessionEventType.TurnSteerDiscarded
        ? ((event.payload as { pendingInputIds?: string[] }).pendingInputIds ?? []).flatMap(
            (queueItemId) => {
              const item = publisher
                .getSnapshot()
                .queue.items.find((candidate) => candidate.queueItemId === queueItemId);
              return item ? [item] : [];
            },
          )
        : [];
    try {
      publisher.ingest(event);
    } catch (error) {
      const commitError =
        error instanceof ProjectionEventCommitWaitError
          ? error
          : new ProjectionEventCommitWaitError(
              "fault.projectionEventCommit.applyFailed",
              `projection failed to apply event ${String(event.id)}`,
              { cause: error },
            );
      this.rejectProjectionEventCommit(sessionId, String(event.id), commitError);
      if (!(error instanceof ProjectionPayloadTooLargeError)) throw error;
      this.host.onError?.("v4.projection.payloadTooLarge", error);
      if (!this.projectionFaultedSessions.has(sessionId)) {
        this.projectionFaultedSessions.add(sessionId);
        void Promise.resolve(
          this.host.terminateTurnForProjectionFault?.(sessionId, error.reasonCode),
        ).catch((terminateError) => {
          this.host.onError?.("v4.projection.terminate", terminateError);
        });
      }
      return;
    }
    this.resolveProjectionEventCommit(sessionId, String(event.id));
    // Reason: Unable to create guest when background session has no cards/subscriptions. Only delivered after the live projection is submitted,
    // Get the input and UI description from the same authoritative tool line; write the historical hydration directly to the publisher without going through this entrance.
    if (event.type === SessionEventType.ToolCallResult && this.host.emitPluginUiToolResult) {
      const toolCallId = (event.payload as { toolCallId: string }).toolCallId;
      const row = publisher
        .getSnapshot()
        .rows.window.find((row) => row.kind === "toolCall" && row.toolCallId === toolCallId);
      if (
        row?.kind === "toolCall" &&
        row.status === "success" &&
        row.display?.kind === "mcp_tool"
      ) {
        const result = pluginUiToolResultNotificationSchema.safeParse({
          sessionId,
          toolCallId,
          serverName: row.display.serverName,
          ui: row.display.ui,
          ...(row.input && typeof row.input === "object" && !Array.isArray(row.input)
            ? { input: row.input }
            : {}),
        });
        if (result.success) this.host.emitPluginUiToolResult(result.data);
      }
    }
    if (
      !this.hydrationBuffers.has(sessionId) &&
      (event.type === SessionEventType.TurnComplete || event.type === SessionEventType.TurnError)
    ) {
      try {
        this.host.onHighspeedTurnTerminal?.(sessionId, event, publisher.getSnapshot());
      } catch (error) {
        this.host.onError?.("v4.projection.highspeedMetrics", error);
      }
    }
    if (
      event.type === SessionEventType.TargetChanged &&
      (event.payload as TargetChangedPayload).target?.status === "complete"
    ) {
      try {
        this.host.onTargetCompleted?.(sessionId, event);
      } catch (error) {
        this.host.onError?.("v4.projection.targetCompleted", error);
      }
    }
    if (event.type === SessionEventType.TurnComplete || event.type === SessionEventType.TurnError) {
      this.projectionFaultedSessions.delete(sessionId);
    }
    if (event.type === SessionEventType.TurnSteerQueued) {
      const queueItemId = (event.payload as { pendingInputId?: string }).pendingInputId;
      const item = queueItemId
        ? publisher
            .getSnapshot()
            .queue.items.find((candidate) => candidate.queueItemId === queueItemId)
        : undefined;
      if (item) this.inbox.pinLiveInput(sessionId, item);
    }
    if (!promotedQueueRemoval) {
      if (removedQueueItems.length > 0) {
        // delete/clear has first written durable session_input as canceled, but this session
        // The persistent command index may have cached old empty results. You must first invalidate the live pin before releasing it.
        // Otherwise, the same commandId query may still be unknown and be executed repeatedly after LRU is eliminated.
        this.host.invalidatePersistentCommandFacts?.(sessionId);
      }
      for (const item of removedQueueItems) {
        this.inbox.releaseLiveInput({
          sessionId,
          commandId: item.sourceCommandId,
        });
      }
    }
    if (event.type === SessionEventType.SessionInputPromoted) {
      const sourceCommandId = (event.payload as { sourceCommandId?: string }).sourceCommandId;
      if (sourceCommandId) {
        // The persistent index may have been queried earlier than this user message; invalidate it first and then unpin it.
        // Only when the subsequent LRU is eliminated and returned to the source can the newly submitted transcript be re-read, instead of hitting the old empty seed.
        this.host.invalidatePersistentCommandFacts?.(sessionId);
        this.inbox.releaseLiveInput({ sessionId, commandId: sourceCommandId });
      }
    }
    // assistant conservation: the projection rejected the text stream (publisher was created mid-subscription, missed
    // Typical form of TurnStarted) → revoke the hydrated mark, and the next subscription is forced to restart from the persistent fact
    // Hydration fills in missing segments - Silent loss will cause the content to be missing until the user manually refreshes it.
    if (publisher.getDroppedContentStreamEventCount() > 0 && this.hydratedSessions.has(sessionId)) {
      this.hydratedSessions.delete(sessionId);
      this.host.onError?.(
        "v4.assistantConservation",
        new Error(
          `projection dropped content stream events for session ${sessionId}; scheduling re-hydration`,
        ),
      );
    }
    for (const [routeKey, state] of this.flushStates) {
      if (state.sessionId !== sessionId) continue;
      this.scheduleFlush(routeKey, state, publisher);
    }
    // sessions-index fan-out (defensive: any exception cannot interrupt the main conversation path).
    this.fanOutToIndex(sessionId, event);
  }

  /**
   * The subagent child uses the external sink of the parent record but retains an independent session topic. Explicitly register this class
   * detached live session to avoid misjudgment of any occasional cold publisher as a running child.
   */
  ingestDetachedLiveSession(
    sessionId: string,
    event: SessionEvent,
    parentSessionId?: string,
  ): void {
    if (!this.detachedLiveSessions.has(sessionId)) {
      this.host.onDebug?.(`register detached live child publisher session=${sessionId}`);
    }
    this.detachedLiveSessions.add(sessionId);
    if (parentSessionId && parentSessionId !== sessionId) {
      this.detachedChildParent.set(sessionId, parentSessionId);
      let children = this.detachedChildrenByParent.get(parentSessionId);
      if (!children) {
        children = new Set();
        this.detachedChildrenByParent.set(parentSessionId, children);
      }
      children.add(sessionId);
    }
    // Child is a one-time session with no record and no subsequent turn. The publisher stayed until the process exited.
    // Record the final state time for pruneDetachedChildPublishers to release after grace; if the child turns again, it will be cancelled.
    if (event.type === SessionEventType.TurnComplete || event.type === SessionEventType.TurnError) {
      this.detachedTerminalAt.set(sessionId, Date.now());
    } else if (event.type === SessionEventType.TurnStarted) {
      this.detachedTerminalAt.delete(sessionId);
    }
    this.ingest(sessionId, event);
  }

  /**
   * Low-frequency tick cover: release the detached child publisher that is finalized, has no subscribers, and does not have its own record.
   * After being released and then subscribed, there is a cold resume (child is persisted in the session store as subagent_child). Returns the number of releases.
   */
  pruneDetachedChildPublishers(
    nowMs: number = Date.now(),
    graceMs: number = DETACHED_CHILD_PUBLISHER_GRACE_MS,
  ): number {
    let released = 0;
    for (const [childId, terminalAt] of [...this.detachedTerminalAt]) {
      if (nowMs - terminalAt < graceMs) continue;
      if (this.host.sessionExists(childId)) continue;
      if (this.publishers.get(childId)?.hasSubscribers()) continue;
      this.releaseDetachedChild(childId);
      released += 1;
    }
    return released;
  }

  private releaseDetachedChild(childId: string): void {
    this.host.onDebug?.(`release detached live child publisher session=${childId}`);
    this.cleanupSessionRuntime(childId, { clearCommandInbox: false, notifyIndexRemoved: false });
  }

  /**
   * Push the latest summary of a session to its workspace's sessions-index publisher and flush it to list subscribers.
   * The projection must continue to advance even when there are no list subscribers to ensure that the next snapshot reads the authoritative current state;
   * High-frequency streaming increments (ModelStreaming) do not trigger list recalculation and avoid jitter (the preview is updated when the turn closes/other events).
   * Old host no getSessionWorkspaceId → overall no-op.
   */
  private fanOutToIndex(sessionId: string, event: SessionEvent): void {
    if (event.type === SessionEventType.ModelStreaming) return;
    // The workflow progress is also a high-frequency flow (actually measured 4000 items in 8s), but the list continues to move, so it is not discarded but
    // leading + trailing window throttling: the window is merged into the last frame of the window, and the final state is still delivered in one window.
    if (event.type === SessionEventType.DynamicWorkflowRunProgress) {
      this.indexFanoutThrottle.request(sessionId);
      return;
    }
    this.publishCurrentSummaryToIndex(sessionId);
  }

  /**
   * Publish the current complete projection to sessions-index.
   *
   * The resume of fork child will first use a small amount of live events to create a transient draft publisher.
   * Subsequent synthesized hydration completes the inheritance history. If you fan-out only during ingest(event),
   * If there is no next runtime event after hydration is completed, the child will always stop at the draft baseline.
   * The task-index syncer cannot observe draft→visible, so the sidebar task row will not be created.
   */
  private publishCurrentSummaryToIndex(sessionId: string): void {
    // What is released this time is the current summary after merging within the window: the trailing to be sent is satisfied at this point, and frames will not be sent again.
    this.indexFanoutThrottle.notePublished(sessionId);
    const getWorkspaceId = this.host.getSessionWorkspaceId;
    if (!getWorkspaceId) return;
    try {
      const workspaceId = getWorkspaceId.call(this.host, sessionId);
      if (!workspaceId) return;
      if (this.host.isDraftSession?.(sessionId)) return;
      const indexPublisher = this.indexPublishers.get(workspaceId);
      if (!indexPublisher) return;
      const conversationPublisher = this.publishers.get(sessionId);
      if (!conversationPublisher) return;
      const changed = indexPublisher.ingestConversation(
        conversationPublisher.getSnapshot(),
        this.resolveIndexMeta(sessionId),
      );
      if (changed) this.flushIndex(workspaceId);
    } catch (error) {
      this.host.onError?.("v4.sessionsIndex.ingest", error);
    }
  }

  /** Session list meta information (default host hook: createdAt=0, lastActivityAt=now). */
  private resolveIndexMeta(sessionId: string): {
    createdAt: number;
    lastActivityAt: number;
    lastOutcome?: SessionSummary["lastOutcome"];
    parentSessionId?: string;
  } {
    const meta = this.host.getSessionIndexMeta?.(sessionId);
    return {
      createdAt: meta?.createdAt ?? 0,
      lastActivityAt: meta?.lastActivityAt ?? this.now(),
      ...(meta?.lastOutcome ? { lastOutcome: meta.lastOutcome } : {}),
      ...(meta?.parentSessionId ? { parentSessionId: meta.parentSessionId } : {}),
    };
  }

  /** Push unsent incremental frames of a workspace index publisher to all list subscribers. */
  private flushIndex(workspaceId: string, onlyConnectionId?: string): void {
    const publisher = this.indexPublishers.get(workspaceId);
    if (!publisher) return;
    for (const subscriptionId of publisher.subscriptionIds()) {
      const connectionId = publisher.connectionIdForSubscription(subscriptionId);
      if (
        connectionId === null ||
        this.pausedConnections.has(connectionId) ||
        (onlyConnectionId !== undefined && connectionId !== onlyConnectionId)
      ) {
        continue;
      }
      const reservation = publisher.reserveFlush(subscriptionId);
      if (!reservation) continue;
      try {
        this.emitReservation(reservation);
      } catch (error) {
        this.host.onError?.("v4.sessionsIndex.emit", error);
      }
    }
  }

  /**
   * sessions-index subscription: Subscribe to the session list of a workspace (tied with conversation subscribe,
   * The same RPC method is dispatched by topic prefix). Cold start: store digest seed + loaded session live projection override.
   */
  async subscribeSessionsIndex(
    rawParams: unknown,
  ): Promise<V4SubscribeDispatchResult<SessionsIndexTopicFrame>> {
    const dispatch = await this.subscribeSessionsIndexReserved(rawParams);
    dispatch.commit();
    return dispatch;
  }

  async reconcileSessions(rawParams: unknown): Promise<SessionsIndexReconcileResult> {
    const params = sessionsIndexReconcileParamsSchema.parse(rawParams);
    if (!this.host.reconcileSessions) throw new Error("sessionsIndex/reconcile is unavailable");
    return sessionsIndexReconcileResultSchema.parse(await this.host.reconcileSessions(params));
  }

  async subscribeSessionsIndexReserved(
    rawParams: unknown,
  ): Promise<V4SubscribeDispatchResult<SessionsIndexTopicFrame>> {
    const params = v4ConversationSubscribeParamsSchema.parse(rawParams);
    const workspaceId = parseSessionsIndexTopic(params.topic);
    if (workspaceId === null) {
      throw new Error(`Not a sessions-index topic: ${params.topic}`);
    }
    const publisher = await this.ensureIndexPublisher(
      workspaceId,
      params.legacyTaskIds,
      params.worktreeSessionIds,
    );
    // ensure may internally span asynchronous store/claim; dispose occurs before await returns and prohibits continued registration of subscriptions.
    this.indexPublishers.ensureActive();
    const result = publisher.subscribeReserved(params.connectionId, params.base);
    try {
      return this.subscribeDispatch(
        {
          subscriptionId: result.subscriptionId,
          mode: result.mode,
          logEpoch: publisher.logEpoch,
        },
        result.reservation,
        () => this.flushIndex(workspaceId),
      );
    } catch (error) {
      // The initial logical frame can fail due to the 16MiB upper limit in the physical encode stage;
      // If the registered subscription/in-flight reservation fails, it must be rolled back, otherwise it will leave a ghost owner who can never unsubscribe.
      result.rollback();
      throw error;
    }
  }

  /** Create/get the index publisher of a certain workspace; store summary seed + live projection coverage when building. */
  private async ensureIndexPublisher(
    workspaceId: string,
    legacyTaskIds?: readonly string[],
    worktreeSessionIds?: readonly string[],
  ): Promise<SessionsIndexPublisher> {
    const existing = this.indexPublishers.get(workspaceId);
    const shouldRefreshLegacy =
      Boolean(legacyTaskIds?.length) && Boolean(this.host.refreshLegacySessionSummaries);
    const shouldLoadWorktree =
      Boolean(worktreeSessionIds?.length) && Boolean(this.host.getWorktreeSessionSummaries);
    if (existing && !shouldRefreshLegacy && !shouldLoadWorktree) return existing;

    return this.indexPublishers.runExclusive(workspaceId, () =>
      this.ensureIndexPublisherExclusive(workspaceId, legacyTaskIds, worktreeSessionIds),
    );
  }

  /** Same as workspace serial area: retryable claim/reread and publisher constructs must observe the same final snapshot. */
  private async ensureIndexPublisherExclusive(
    workspaceId: string,
    legacyTaskIds?: readonly string[],
    worktreeSessionIds?: readonly string[],
  ): Promise<SessionsIndexPublisher> {
    const refreshed =
      legacyTaskIds && legacyTaskIds.length > 0
        ? ((await this.host.refreshLegacySessionSummaries?.(workspaceId, legacyTaskIds)) ?? null)
        : null;
    // The managed worktree session is not in the directory scan results; every subscription with id is read once (only missing entries are filled in).
    const worktreeSummaries =
      worktreeSessionIds && worktreeSessionIds.length > 0
        ? ((await this.host.getWorktreeSessionSummaries?.(workspaceId, worktreeSessionIds)) ?? [])
        : [];
    const existing = this.indexPublishers.get(workspaceId);
    if (existing) {
      // The claim cannot be bound to the first construction: an empty seed permanently blocks retries once it enters the Map.
      // Rereading only fills in missing items to prevent the cold storage default state from overwriting the existing live projection.
      const mergedLegacy = refreshed ? existing.mergeMissingStoredSummaries(refreshed) : false;
      const mergedWorktree =
        worktreeSummaries.length > 0 && existing.mergeMissingStoredSummaries(worktreeSummaries);
      if (mergedLegacy || mergedWorktree) this.flushIndex(workspaceId);
      return existing;
    }
    const publisher = new SessionsIndexPublisher(
      workspaceId,
      this.createLogEpoch(`sessions-index/${workspaceId}`),
      this.now,
    );
    // Seed 1: A lightweight summary of all sessions in the store (unloaded ones are listed by this).
    const stored = refreshed ?? (await this.host.getStoredSessionSummaries?.(workspaceId)) ?? [];
    for (const summary of stored) publisher.seed(summary);
    for (const summary of worktreeSummaries) publisher.seed(summary);
    // Seed 2: Loaded session overlaid with live projection (more accurate phase/preview/backgroundWork).
    const liveIds = this.host.listWorkspaceSessionIds?.(workspaceId) ?? [...this.publishers.keys()];
    for (const sessionId of liveIds) {
      const conversationPublisher = this.publishers.get(sessionId);
      if (!conversationPublisher) continue;
      // Draft (the first deferred is not issued) does not enter the cold start seed, which is consistent with the filtering of fanOutToIndex.
      if (this.host.isDraftSession?.(sessionId)) continue;
      publisher.ingestConversation(
        conversationPublisher.getSnapshot(),
        this.resolveIndexMeta(sessionId),
      );
    }
    this.indexPublishers.set(workspaceId, publisher);
    return publisher;
  }

  /**
   * workspace-config subscription: subscribe to the configuration directory of a workspace (parallel with conversation subscribe,
   * The same RPC method is dispatched by topic prefix). When subscribing, the current configuration is pulled through the host hook as a seed.
   */
  async subscribeWorkspaceConfig(
    rawParams: unknown,
  ): Promise<V4SubscribeDispatchResult<WorkspaceConfigTopicFrame>> {
    const dispatch = await this.subscribeWorkspaceConfigReserved(rawParams);
    dispatch.commit();
    return dispatch;
  }

  async subscribeWorkspaceConfigReserved(
    rawParams: unknown,
  ): Promise<V4SubscribeDispatchResult<WorkspaceConfigTopicFrame>> {
    const params = v4ConversationSubscribeParamsSchema.parse(rawParams);
    const workspaceId = parseWorkspaceConfigTopic(params.topic);
    if (workspaceId === null) {
      throw new Error(`Not a workspace-config topic: ${params.topic}`);
    }
    const publisher = await this.ensureConfigPublisher(workspaceId);
    const result = publisher.subscribeReserved(params.connectionId, params.base);
    try {
      return this.subscribeDispatch(
        {
          subscriptionId: result.subscriptionId,
          mode: result.mode,
          logEpoch: publisher.logEpoch,
        },
        result.reservation,
        () => this.flushConfig(workspaceId),
      );
    } catch (error) {
      // Same atomic boundary as sessions-index: encode failed = subscribe not admitted.
      result.rollback();
      throw error;
    }
  }

  /**
   * Configuration directory publishing entry (called by the host after the provider registry application/workspace default item is changed,
   * Directly carry the built directory without going back and re-pulling the host to avoid repeating the temporary app cost of buildWorkspaceState).
   * The conflation is completed in the publisher (no changes are made and no frames are generated); when there is no publisher, an empty seed is created simultaneously.
   * The publisher stores the latest status, and subsequent subscribers get the complete snapshot accordingly.
   */
  publishWorkspaceConfig(workspaceId: string, state: WorkspaceConfigState): void {
    if (this.disposed) return;
    let publisher = this.configPublishers.get(workspaceId);
    if (!publisher) {
      publisher = new WorkspaceConfigPublisher(
        workspaceId,
        this.createLogEpoch(`workspace-config/${workspaceId}`),
        this.now,
      );
      this.configPublishers.set(workspaceId, publisher);
    }
    try {
      if (publisher.publish(state)) this.flushConfig(workspaceId);
    } catch (error) {
      this.host.onError?.("v4.workspaceConfig.publish", error);
    }
  }

  private async pullWorkspaceConfig(workspaceId: string): Promise<WorkspaceConfigState | null> {
    if (!this.host.getWorkspaceConfig) return null;
    return (await this.host.getWorkspaceConfig(workspaceId)) ?? null;
  }

  /** Create/get the config publisher of a certain workspace; when building, pull the current directory through the host hook as a seed. */
  private async ensureConfigPublisher(workspaceId: string): Promise<WorkspaceConfigPublisher> {
    const existing = this.configPublishers.get(workspaceId);
    if (existing) return existing;
    const publisher = new WorkspaceConfigPublisher(
      workspaceId,
      this.createLogEpoch(`workspace-config/${workspaceId}`),
      this.now,
    );
    const seed = await this.pullWorkspaceConfig(workspaceId).catch((error) => {
      this.host.onError?.("v4.workspaceConfig.seed", error);
      return null;
    });
    if (seed) publisher.publish(seed);
    // Concurrent subscriptions during await may have been registered with the workspace publisher → whichever is registered first.
    const raced = this.configPublishers.get(workspaceId);
    if (raced) return raced;
    this.configPublishers.set(workspaceId, publisher);
    return publisher;
  }

  /** Push unsent incremental frames of a certain workspace config publisher to all subscribers. */
  private flushConfig(workspaceId: string, onlyConnectionId?: string): void {
    const publisher = this.configPublishers.get(workspaceId);
    if (!publisher) return;
    for (const subscriptionId of publisher.subscriptionIds()) {
      const connectionId = publisher.connectionIdForSubscription(subscriptionId);
      if (
        connectionId === null ||
        this.pausedConnections.has(connectionId) ||
        (onlyConnectionId !== undefined && connectionId !== onlyConnectionId)
      ) {
        continue;
      }
      const reservation = publisher.reserveFlush(subscriptionId);
      if (!reservation) continue;
      try {
        this.emitReservation(reservation);
      } catch (error) {
        this.host.onError?.("v4.workspaceConfig.emit", error);
      }
    }
  }

  /** v4/conversation/subscribe: Judgment + server internal initial frame, the public response is only ACK taken by the server. */
  async subscribe(rawParams: unknown): Promise<V4SubscribeDispatchResult<ConversationTopicFrame>> {
    const dispatch = await this.subscribeReserved(rawParams);
    dispatch.commit();
    return dispatch;
  }

  async subscribeReserved(
    rawParams: unknown,
  ): Promise<V4SubscribeDispatchResult<ConversationTopicFrame>> {
    const params = v4ConversationSubscribeParamsSchema.parse(rawParams);
    const sessionId = parseConversationTopic(params.topic);
    if (sessionId === null) {
      throw new Error(`Unsupported topic: ${params.topic}`);
    }
    if (this.host.isSessionStopping?.(sessionId))
      throw new Error("fault.sessionLifecycle.stopping");
    const isLiveConversation = this.hasLiveConversation(sessionId);
    this.host.onDebug?.(
      `subscribe conversation session=${sessionId} coldResume=${String(!isLiveConversation)}`,
    );
    // Hydration: Reconstruct projections from authoritative sources when first subscribing.
    // - no publisher (cold) → build + replay.
    // - There is a publisher but the event log cannot cover the transcript (fork child: resume’s ingest takes precedence
    //   Created a cold publisher containing only fork events) → Use transcript synthesis to **rebuild**.
    // - With publisher and event log complete (streaming live) → reserved, replay will double count and interrupt the stream.
    const restoreStartedAt = performance.now();
    const existingReady = this.readyFlights.get(sessionId);
    const historyFirst = params.historyFirst === true && Boolean(this.host.loadPersistedMessages);
    const initialState = this.publishers.get(sessionId)?.getSnapshot().runtimeInitialization;
    if (!historyFirst && initialState?.status === "failed") {
      throw new V4SubscribeSessionUnavailableError(
        sessionId,
        "fault.subscribe.resumeFailed",
        initialState.message,
      );
    }
    const publisher =
      historyFirst &&
      (this.historyOpenings.has(sessionId) ||
        initialState?.status === "failed" ||
        (!isLiveConversation && !existingReady))
        ? await this.ensureHistoryReadyPublisher(
            sessionId,
            params.resumeThoughtLevel,
            params.workspace,
            params.additionalDirectories,
            params.retryInitialization,
          )
        : existingReady
          ? await existingReady
          : !isLiveConversation
            ? await this.ensureColdReadyPublisher(
                sessionId,
                params.resumeThoughtLevel,
                params.workspace,
                params.additionalDirectories,
              )
            : await this.hydratePublisher(sessionId);
    const cliSessionRestoreMs = !isLiveConversation
      ? Math.max(0, Math.round(performance.now() - restoreStartedAt))
      : undefined;
    // The old entrance allows the UI to select deliveryProfile, and will default to it when the desktop call is missed.
    // replayable. Now only trusted clientMode injected by host attachment is recognized.
    const profileName = params.clientMode === "desktop-continuous" ? "continuous" : "replayable";
    // subscribeReserved wire projection has been constructed; if timing starts after it, the large session's
    // Line filtering/window truncation will fall outside the restore and encode sections. The starting point must cover the build with physical encode.
    const initialFrameEncodeStartedAt = performance.now();
    const result = publisher.subscribeReserved({
      connectionId: params.connectionId,
      base: params.base,
      deliveryProfile: profileName,
      // Trusted injection of the same family as clientMode: the capability bit comes from the clientHello of the connection. If it is absent, it will be treated as the old consumer.
      // (integer patch + old bounds crop). resync / rehydrate uses the bit already recorded on the subscription and does not retrieve it again.
      workflowRunDeltas: params.workflowRunDeltas === true,
      pluginDiscoveryUi: params.pluginDiscoveryUi === true,
    });
    const routeKey = subscriptionRouteKey(
      params.topic,
      result.ack.subscriptionId,
      params.connectionId,
    );
    let dispatch: V4SubscribeDispatchResult<ConversationTopicFrame>;
    try {
      dispatch = this.subscribeDispatch(result.ack, result.reservation, () => {
        const state = this.flushStates.get(routeKey);
        if (state) this.scheduleFlush(routeKey, state, publisher);
        this.historyOpenings.get(sessionId)?.start();
      });
      dispatch.ack = {
        ...dispatch.ack,
        openTiming: {
          version: 1,
          ...(cliSessionRestoreMs !== undefined
            ? historyFirst
              ? { historyReadyMs: cliSessionRestoreMs }
              : { cliSessionRestoreMs }
            : {}),
          initialFrameEncodeMs: Math.max(
            0,
            Math.round(performance.now() - initialFrameEncodeStartedAt),
          ),
          sessionRuntimeState: isLiveConversation ? "warm" : "cold",
          snapshotRowCount: publisher.getSnapshot().rows.window.length,
        },
      };
    } catch (error) {
      // When reordering initial encode fails, the client still holds the old subId; replacement is required
      // Atomic rollback, old publisher subscription and flush timer are still valid.
      result.rollback();
      throw error;
    }
    // Replacement is admitted only after encode succeeds; at this time, the old scheduling status is cleared, and the failed path does not touch the old owner.
    for (const [staleRouteKey, staleState] of this.flushStates) {
      if (staleState.sessionId !== sessionId) continue;
      if (publisher.hasSubscription(staleState.subscriptionId, staleState.connectionId)) {
        continue;
      }
      if (staleState.timer) clearTimeout(staleState.timer);
      this.flushStates.delete(staleRouteKey);
    }
    this.flushStates.set(routeKey, {
      sessionId,
      topic: params.topic,
      subscriptionId: result.ack.subscriptionId,
      connectionId: params.connectionId,
      deliveryProfile: profileName,
      flushWindowMs: DELIVERY_PROFILES[profileName].flushWindowMs,
      timer: null,
    });
    return dispatch;
  }

  /**
   * v4/conversation/resync: Accurately hit existing subscription by owned topic/connection,
   * Keep subId/profile unchanged and resume/snapshot from client base.
   */
  resyncReserved(rawParams: unknown): V4SubscribeDispatchResult<RoutedTopicFrame> {
    const params = v4ConversationResyncParamsSchema.parse(rawParams);
    const request = {
      base: params.base,
      ...(params.forceSnapshot !== undefined ? { forceSnapshot: params.forceSnapshot } : {}),
    };
    const sessionId = parseConversationTopic(params.topic);
    if (sessionId !== null) {
      const publisher = this.publishers.get(sessionId);
      if (!publisher?.hasSubscription(params.subscriptionId, params.connectionId)) {
        throw new Error("fault.subscription.notOwned");
      }
      const routeKey = subscriptionRouteKey(
        params.topic,
        params.subscriptionId,
        params.connectionId,
      );
      const flushState = this.flushStates.get(routeKey);
      if (flushState?.timer) {
        clearTimeout(flushState.timer);
        flushState.timer = null;
      }
      const result = publisher.resyncReserved(params.subscriptionId, request);
      if (!result) throw new Error("fault.subscription.notOwned");
      try {
        return this.subscribeDispatch(result.ack, result.reservation, () => {
          const state = this.flushStates.get(routeKey);
          if (state) this.scheduleFlush(routeKey, state, publisher);
        });
      } catch (error) {
        // When physical encode fails before ACK admission, same-sub recovery
        // Cannot leave new inFlight or cancel old online flush; rehang timer after atomic restoration of old state.
        result.rollback();
        if (flushState) this.scheduleFlush(routeKey, flushState, publisher);
        throw error;
      }
    }

    const indexWorkspaceId = parseSessionsIndexTopic(params.topic);
    if (indexWorkspaceId !== null) {
      const publisher = this.indexPublishers.get(indexWorkspaceId);
      if (!publisher?.hasSubscription(params.subscriptionId, params.connectionId)) {
        throw new Error("fault.subscription.notOwned");
      }
      const result = publisher.resyncReserved(params.subscriptionId, request);
      if (!result) throw new Error("fault.subscription.notOwned");
      try {
        return this.subscribeDispatch(
          {
            subscriptionId: result.subscriptionId,
            mode: result.mode,
            logEpoch: publisher.logEpoch,
          },
          result.reservation,
          () => this.flushIndex(indexWorkspaceId),
        );
      } catch (error) {
        result.rollback();
        throw error;
      }
    }

    const configWorkspaceId = parseWorkspaceConfigTopic(params.topic);
    if (configWorkspaceId !== null) {
      const publisher = this.configPublishers.get(configWorkspaceId);
      if (!publisher?.hasSubscription(params.subscriptionId, params.connectionId)) {
        throw new Error("fault.subscription.notOwned");
      }
      const result = publisher.resyncReserved(params.subscriptionId, request);
      if (!result) throw new Error("fault.subscription.notOwned");
      try {
        return this.subscribeDispatch(
          {
            subscriptionId: result.subscriptionId,
            mode: result.mode,
            logEpoch: publisher.logEpoch,
          },
          result.reservation,
          () => this.flushConfig(configWorkspaceId),
        );
      } catch (error) {
        result.rollback();
        throw error;
      }
    }
    throw new Error(`Unsupported topic: ${params.topic}`);
  }

  /**
   * v4/conversation/rowsRange: Press the beforeRowId cursor to take one window up
   * History line. Read-only query, no subscription is created; data source = the session projects all rows - cold session (open directly after restart
   * History) Reuse the same cold recovery + hydration pipeline as subscribe to build the projection first.
   */
  async rowsRange(rawParams: unknown): Promise<V4ConversationRowsRangeResult> {
    const params = v4ConversationRowsRangeParamsSchema.parse(rawParams);
    const existingReady = this.readyFlights.get(params.sessionId);
    if (
      params.residency === "resident-only" &&
      !existingReady &&
      !this.historyOpenings.has(params.sessionId) &&
      !this.publishers.has(params.sessionId) &&
      !this.hasLiveConversation(params.sessionId)
    ) {
      // Preload read-only hot sessions: cold sessions are not restored (restoration requires read library replay and possible renewal runtime) and is skipped by the caller.
      throw new V4SessionNotResidentError(params.sessionId);
    }
    const publisher = this.historyOpenings.has(params.sessionId)
      ? await this.historyOpenings.get(params.sessionId)!.history
      : this.publishers.get(params.sessionId)?.getSnapshot().runtimeInitialization?.status ===
          "failed"
        ? this.publishers.get(params.sessionId)!
        : existingReady
          ? await existingReady
          : !this.hasLiveConversation(params.sessionId)
            ? await this.ensureColdReadyPublisher(params.sessionId, undefined, params.workspace)
            : await this.hydratePublisher(params.sessionId);
    return publisher.getRowsRange(
      {
        ...(params.beforeRowId !== undefined ? { beforeRowId: params.beforeRowId } : {}),
        limit: params.limit,
      },
      // clientMode determines the row visibility filtering gear: desktop continuous (default) / disconnection recovery replayable.
      params.clientMode === "desktop-continuous" ? "continuous" : "replayable",
    );
  }

  /** Complete and valid projection final state plan directory; cold session reuse subscription hydration. */
  async plans(rawParams: unknown): Promise<V4ConversationPlansResult> {
    const params = v4ConversationPlansParamsSchema.parse(rawParams);
    const existingReady = this.readyFlights.get(params.sessionId);
    const publisher = existingReady
      ? await existingReady
      : !this.hasLiveConversation(params.sessionId)
        ? await this.ensureColdReadyPublisher(params.sessionId, undefined, params.workspace)
        : await this.hydratePublisher(params.sessionId);
    return publisher.getPlans();
  }

  /**
   * workflow run paging reading of event log (cursor = journal sequence).
   *
   * Same family as rows/range and plans: read-only, stateless, timeout retransmission safe. Deliberately **not** v4 command——
   * The ACK result of command is the closed "change result" judgment combination, and the page read-only event does not belong to that vocabulary.
   *
   * The number of entries and bytes in a page are defined here (docs/execution-engine.md "Reading the journal"): Take the number of entries
   * The limit of the caller defaults to the upper limit of the protocol; bytes are always the upper limit of the protocol, and the renderer cannot relax it. `hasMore` by the storage layer
   * Judgment - The page may end early due to bytes, and "filling the limit" is no longer a criterion.
   */
  async workflowRunEvents(rawParams: unknown): Promise<V4ConversationWorkflowRunEventsResult> {
    const params = v4ConversationWorkflowRunEventsParamsSchema.parse(rawParams);
    if (!this.host.listDynamicWorkflowRunEvents) {
      throw new V4CapabilityUnsupportedError("listDynamicWorkflowRunEvents", params.sessionId);
    }
    await this.ensureHostRecordForJournalRead(params.sessionId, params.workspace);
    const page = await this.host.listDynamicWorkflowRunEvents(params.sessionId, {
      runId: params.runId,
      ...(params.afterSequence === undefined ? {} : { afterSequence: params.afterSequence }),
      limit: params.limit ?? WORKFLOW_RUN_EVENTS_PAGE_LIMITS.maxEvents,
      maxBytes: WORKFLOW_RUN_EVENTS_PAGE_LIMITS.maxBytes,
    });
    return v4ConversationWorkflowRunEventsResultSchema.parse(page);
  }

  /**
   * Enumeration query for dwf run. and
   * workflowRunEvents family: read-only, stateless, timeout retransmission safe. The default and clamping of limit are on the CLI side
   * (run service), here only transparent transmission is performed; `resumable` is calculated by the CLI according to the same predicate of the resume gate.
   */
  async workflowRuns(rawParams: unknown): Promise<V4ConversationWorkflowRunsResult> {
    const params = v4ConversationWorkflowRunsParamsSchema.parse(rawParams);
    if (!this.host.listDynamicWorkflowRuns) {
      throw new V4CapabilityUnsupportedError("listDynamicWorkflowRuns", params.sessionId);
    }
    await this.ensureHostRecordForJournalRead(params.sessionId, params.workspace);
    const runs = await this.host.listDynamicWorkflowRuns(params.sessionId, {
      ...(params.limit === undefined ? {} : { limit: params.limit }),
    });
    return v4ConversationWorkflowRunsResultSchema.parse({ runs });
  }

  /**
   * List of user interface products for workflow run.
   * Same family as workflowRunEvents: read-only, stateless, timeout retransmission safe.
   *
   * ⚠ Terminology: The artifact here is the output of the script published to the user through `artifact.*`, not the top level of run
   * Return value (the engine’s internal name for the latter).
   *
   * Unknown runId returns empty list instead of error: A run that has been eliminated/never existed has no artifacts, this is a
   * Fact rather than bug - see the event log's handling of an out-of-bounds cursor for the same gesture.
   */
  async workflowRunArtifacts(
    rawParams: unknown,
  ): Promise<V4ConversationWorkflowRunArtifactsResult> {
    const params = v4ConversationWorkflowRunArtifactsParamsSchema.parse(rawParams);
    if (!this.host.listDynamicWorkflowRunArtifacts) {
      throw new V4CapabilityUnsupportedError("listDynamicWorkflowRunArtifacts", params.sessionId);
    }
    await this.ensureHostRecordForJournalRead(params.sessionId, params.workspace);
    const artifacts = await this.host.listDynamicWorkflowRunArtifacts(params.sessionId, {
      runId: params.runId,
    });
    return v4ConversationWorkflowRunArtifactsResultSchema.parse({ artifacts: artifacts ?? [] });
  }

  /**
   * The access side of the preset Kanban board: feed the `report` entry pagination of a certain product.
   *
   * The **default and clamp** of the number of stripes, as well as the byte upper bound, are set here (the storage layer is accurately implemented, the page size is never created, and the page size is never clamped again). `fields` is uploaded as it is: the Kanban board only needs the fields named by spec, which are taken out by SQLite; `hasMore` is determined by the storage layer - the page may end early due to bytes, so the criterion must not be
   * "This page is just full", it is no longer the gateway to take an extra page.
   */
  async workflowRunArtifactData(
    rawParams: unknown,
  ): Promise<V4ConversationWorkflowRunArtifactDataResult> {
    const params = v4ConversationWorkflowRunArtifactDataParamsSchema.parse(rawParams);
    if (!this.host.listDynamicWorkflowRunArtifactItems) {
      throw new V4CapabilityUnsupportedError(
        "listDynamicWorkflowRunArtifactItems",
        params.sessionId,
      );
    }
    await this.ensureHostRecordForJournalRead(params.sessionId, params.workspace);
    const limit = Math.max(
      1,
      Math.min(
        params.limit ?? WORKFLOW_ARTIFACT_LIMITS.defaultItemsPerPage,
        WORKFLOW_ARTIFACT_LIMITS.maxItemsPerPage,
      ),
    );
    const page = await this.host.listDynamicWorkflowRunArtifactItems(params.sessionId, {
      runId: params.runId,
      artifactId: params.artifactId,
      ...(params.afterSequence === undefined ? {} : { afterSequence: params.afterSequence }),
      limit,
      maxBytes: WORKFLOW_ARTIFACT_LIMITS.maxPageBytes,
      ...(params.fields === undefined ? {} : { fields: params.fields }),
    });
    return v4ConversationWorkflowRunArtifactDataResultSchema.parse(page);
  }

  /**
   * Bytes of the content product, **verbatim attachmentRead**: one piece at a time, ≤ 512 KiB (schema limit has been pinned)
   * Upper bound), if `nextOffset` is null, read to the end.
   *
   * **Authorization is all on the host side** (port implementation): The run must belong to the `sessionId` session ∧ in the journal
   * The completed line of `(artifactId, version)`, and then take the ** uri on the ** line to read in the store. The gateway only does
   * Parameter verification and chunking - it does not have a journal, and there should not be a second authorization criterion (one judgment in each place, the same id
   * Sooner or later it will get different interpretations on both levels). The host returns `undefined` = no such version / not your run /
   * This is a kanban board (without bytes). The three are the same business fact to the caller, and are unified into structured not found.
   *
   * `offset` out of bounds is not an error: return an empty block + `nextOffset: null`, the same form as reading to the end.
   */
  async workflowRunArtifactRead(
    rawParams: unknown,
  ): Promise<V4ConversationWorkflowRunArtifactReadResult> {
    const params = v4ConversationWorkflowRunArtifactReadParamsSchema.parse(rawParams);
    if (!this.host.readDynamicWorkflowRunArtifact) {
      throw new V4CapabilityUnsupportedError("readDynamicWorkflowRunArtifact", params.sessionId);
    }
    await this.ensureHostRecordForJournalRead(params.sessionId, params.workspace);
    const artifact = await this.readWorkflowArtifactPayload(params);
    const totalBytes = artifact.bytes.byteLength;
    const start = Math.min(params.offset, totalBytes);
    const end = Math.min(start + params.limit, totalBytes);
    const chunk = artifact.bytes.subarray(start, end);
    return v4ConversationWorkflowRunArtifactReadResultSchema.parse({
      dataBase64: Buffer.from(chunk).toString("base64"),
      mediaType: artifact.mediaType,
      totalBytes,
      nextOffset: end < totalBytes ? end : null,
    });
  }

  /**
   * List of workspace transcripts: a run
   * `files.*` / `git.*` / `world.run` lines, without text.
   *
   * The host returns `undefined` (unknown run / not your run) and gets an empty list instead of an error: same behavior as the production list,
   * It is also a requirement of the authorization chain to "not tell the person who has exceeded the authority which half guessed correctly". List exceeds maxNodes truncated and concatenated `truncated`——
   * Running `world.run` three thousand times in a loop should not burst the side panels.
   */
  async workflowRunWorkspace(
    rawParams: unknown,
  ): Promise<V4ConversationWorkflowRunWorkspaceResult> {
    const params = v4ConversationWorkflowRunWorkspaceParamsSchema.parse(rawParams);
    if (!this.host.listDynamicWorkflowRunWorkspaceNodes) {
      throw new V4CapabilityUnsupportedError(
        "listDynamicWorkflowRunWorkspaceNodes",
        params.sessionId,
      );
    }
    await this.ensureHostRecordForJournalRead(params.sessionId, params.workspace);
    const nodes =
      (await this.host.listDynamicWorkflowRunWorkspaceNodes(params.sessionId, {
        runId: params.runId,
      })) ?? [];
    const truncated = nodes.length > WORKFLOW_WORKSPACE_LIMITS.maxNodes;
    return v4ConversationWorkflowRunWorkspaceResultSchema.parse({
      nodes: truncated ? nodes.slice(0, WORKFLOW_WORKSPACE_LIMITS.maxNodes) : nodes,
      ...(truncated ? { truncated: true } : {}),
    });
  }

  /**
   * The text of a workspace node, conformally bounded by `maxBytes` (the default and upper limit are resultMaxBytes, clamp here).
   * Authorization is all on the host side; the host returns `undefined` = no such node / not your run / not world line, normalized
   * Structured not found.
   */
  async workflowRunNodeResult(
    rawParams: unknown,
  ): Promise<V4ConversationWorkflowRunNodeResultResult> {
    const params = v4ConversationWorkflowRunNodeResultParamsSchema.parse(rawParams);
    if (!this.host.readDynamicWorkflowRunNodeResult) {
      throw new V4CapabilityUnsupportedError("readDynamicWorkflowRunNodeResult", params.sessionId);
    }
    await this.ensureHostRecordForJournalRead(params.sessionId, params.workspace);
    const maxBytes = Math.max(
      1,
      Math.min(
        params.maxBytes ?? WORKFLOW_WORKSPACE_LIMITS.resultMaxBytes,
        WORKFLOW_WORKSPACE_LIMITS.resultMaxBytes,
      ),
    );
    const result = await this.host.readDynamicWorkflowRunNodeResult(params.sessionId, {
      runId: params.runId,
      siteId: params.siteId,
      ordinal: params.ordinal,
      maxBytes,
    });
    if (result === undefined) {
      throw new Error(
        `fault.workflowRunNodeResult.notFound: ${params.runId}/${params.siteId}@${params.ordinal}`,
      );
    }
    return v4ConversationWorkflowRunNodeResultResultSchema.parse(result);
  }

  /**
   * The entire bytes of a production version, cached.
   *
   * The port's `readArtifact` returns the entire byte, while
   * `workflowRunArtifactRead` is a chunked query - without caching, a 20 MiB PDF is 512 KiB
   * Fetching it in 40 blocks will read the entire file from the store 40 times (800 MiB I/O), and each block must be read again.
   * journal authorization chain. `attachmentRead` already has this table, reuse it here (see {@link BinaryReadCacheEntry}
   * An argument for two families sharing a table).
   *
   * The promise is cached instead of the result, and is written to the table before being initiated: multiple chunks fetched concurrently are therefore shared
   * Read at the same time, instead of initiating each and writing to the cache separately.
   *
   * Authorization is not bypassed due to caching: the key contains `sessionId`, and `sessionId` is the authorization chain of the port
   * (the parentSessionId of run must be equal to it) comparison object - changing a session means another key, and must be re-
   * Take the port once. When the session is destroyed, press `sessionId` to clear the entire session, which is the same rule as attachments.
   *
   * The host returns `undefined` (not your run / no such version / a kanban board) here **throws an error** instead of being cached:
   * Use the existing catch branch to delete the entry, so a race condition of "the release has just been dropped and the read is a little early" will not be eliminated.
   * Negative cache pegs for 30 seconds.
   */
  private readWorkflowArtifactPayload(params: {
    sessionId: string;
    runId: string;
    artifactId: string;
    version: number;
  }): Promise<{ bytes: Uint8Array; mediaType: string }> {
    const now = this.now();
    this.pruneBinaryReadCache(now);
    // The first paragraph tag `dwfart`: shares the same table with the attachment preview and is isolated by the first paragraph (see BinaryReadCacheEntry).
    const key = `dwfart\u0000${params.sessionId}\u0000${params.runId}\u0000${params.artifactId}\u0000${params.version}`;
    const cached = this.binaryReadCache.get(key);
    if (cached) {
      cached.accessedAt = now;
      return cached.payload;
    }

    const payload = this.host.readDynamicWorkflowRunArtifact!(params.sessionId, {
      runId: params.runId,
      artifactId: params.artifactId,
      version: params.version,
    })
      .then((artifact) => {
        if (artifact === undefined) {
          throw new Error(
            `fault.workflowRunArtifactRead.notFound: ${params.runId}/${params.artifactId}@${params.version}`,
          );
        }
        const current = this.binaryReadCache.get(key);
        if (current) {
          current.bytes = artifact.bytes.byteLength;
          this.binaryReadCacheBytes += artifact.bytes.byteLength;
          this.pruneBinaryReadCache(this.now());
        }
        // contentType is normalized to the mediaType vocabulary in the table; the value is still the one in the journal record
        // (The exact matching contract of the UI dispatch renderer), not the one pushed by the store by file name.
        return { bytes: artifact.bytes, mediaType: artifact.contentType };
      })
      .catch((error: unknown) => {
        this.deleteBinaryReadCacheEntry(key);
        throw error;
      });
    this.binaryReadCache.set(key, {
      sessionId: params.sessionId,
      accessedAt: now,
      bytes: null,
      payload,
    });
    return payload;
  }

  /**
   * The host record prefix for the two journal reading surfaces of dwf.
   *
   * Both of these queries read the journal through the app's ability, and the host searches for the record by sessionId - history
   * Session records are only activated by the **subscription** path. In the renderer, the effect statement of the query is found in lease/subscription
   * effect before, while the CLI dispatched requests strictly serially (`pixcode-protocol/transport.ts`, only session/stop
   * Crossing the queue), so when "opening the historical session after restarting", it must be processed before the subscription and must get sessionNotFound:
   * The join block of the tool card disappears completely, the card returns to the compiled state, and the interrupted run does not even have an entry.
   *
   * Only pull record, **not** build READY publisher: journal has nothing to do with conversation log, read one page run
   * No projection is required (for the same judgment, see that these two queries deliberately do not include atSeq/atLogEpoch). Idioms with attachmentBegin
   * Literally the same; the host life cycle owner flies solo by session and shares the same activation with concurrent subscriptions.
   *
   * The activity determination must be the same as subscribe
   * `hasLiveConversation`, cannot just look at `sessionExists`. dwf actor transcript is detached live
   * Session - the real runtime lives in the run service, the host deliberately does not record; the discovery of nested SessionPane
   * The query comes here with the actor id, and the old decision materializes a second (ghost) for a **running** session.
   * runtime: It appends SessionResumed, discards pending steer, and replays resume hooks to the same event log.
   * Double writing messes up the serial ledger, and the transcript freezes (the symptom is that the live broadcast freezes at "xx seconds worked").
   */
  private async ensureHostRecordForJournalRead(
    sessionId: string,
    workspace?: PixCodeWorkspaceRef,
  ): Promise<void> {
    const ready = this.readyFlights.get(sessionId);
    if (ready) await ready;
    if (this.publishers.get(sessionId)?.getSnapshot().runtimeInitialization?.status === "failed")
      throw new Error("fault.subscribe.resumeFailed");
    if (this.hasLiveConversation(sessionId)) return;
    await this.coldResume.ensureResumed(sessionId, undefined, workspace);
  }

  async fileChanges(rawParams: unknown): Promise<V4ConversationFileChangesResult> {
    const params = v4ConversationFileChangesParamsSchema.parse(rawParams);
    if (!this.host.getConversationFileChanges) {
      throw new Error("fault.fileChanges.unsupported");
    }
    const existingReady = this.readyFlights.get(params.sessionId);
    const publisher = existingReady
      ? await existingReady
      : !this.hasLiveConversation(params.sessionId)
        ? await this.ensureColdReadyPublisher(params.sessionId, undefined, params.workspace)
        : await this.hydratePublisher(params.sessionId);
    const resolution = this.resolveQueryRowTarget(publisher, params, "fileChanges");
    const messageIds = resolution.messageIds ?? [];
    const targetTurnId = toRuntimeTurnId(resolution.row.turnId);
    return this.host.getConversationFileChanges(
      params.sessionId,
      params.target.rowId,
      messageIds,
      targetTurnId,
    );
  }

  async backgroundBashOutput(rawParams: unknown): Promise<BackgroundBashOutputResult> {
    const { sessionId, workId } = v4BackgroundBashOutputParamsSchema.parse(rawParams);
    // Observed queries cannot hydrate/restore cold sessions; tasks are authorized by the existing runtime.
    if (!this.host.readBackgroundBashOutput) return { kind: "unsupported", workId };
    return backgroundBashOutputResultSchema.parse(
      await this.host.readBackgroundBashOutput(sessionId, workId),
    );
  }

  async fileRewindPreview(rawParams: unknown): Promise<V4ConversationFileRewindPreviewResult> {
    const params = v4ConversationFileRewindPreviewParamsSchema.parse(rawParams);
    if (!this.host.previewConversationFileRewind) {
      throw new Error("fault.fileRewindPreview.unsupported");
    }
    const existingReady = this.readyFlights.get(params.sessionId);
    const publisher = existingReady
      ? await existingReady
      : !this.host.sessionExists(params.sessionId)
        ? await this.ensureColdReadyPublisher(params.sessionId, undefined, params.workspace)
        : await this.hydratePublisher(params.sessionId);
    const resolution = this.resolveQueryRowTarget(publisher, params, "fileRewindPreview");
    const messageIds = resolution.messageIds ?? [];
    const targetTurnId = toRuntimeTurnId(resolution.row.turnId);
    return this.host.previewConversationFileRewind(
      params.sessionId,
      params.target.rowId,
      messageIds,
      targetTurnId,
    );
  }

  private resolveQueryRowTarget(
    publisher: ConversationTopicPublisher,
    params: {
      target: ConversationRowTarget;
      baseRevision: number;
      baseLogEpoch: string;
    },
    action: "fileChanges" | "fileRewindPreview",
  ): Extract<ReturnType<ConversationTopicPublisher["resolveRowActionTarget"]>, { ok: true }> {
    const snapshot = publisher.getSnapshot();
    if (params.baseLogEpoch !== snapshot.logEpoch) throw new Error("proto.staleLogEpoch");
    if (params.baseRevision !== snapshot.revision) throw new Error("proto.staleRevision");
    const resolution = publisher.resolveRowActionTarget(params.target, action);
    if (!resolution.ok) throw new Error(resolution.reasonCode);
    return resolution;
  }

  /** begin only admits metadata and does not decode/stage the full payload. */
  async attachmentBegin(rawParams: unknown): Promise<V4AttachmentBeginResult> {
    const params = v4AttachmentBeginParamsSchema.parse(rawParams);
    if (!this.host.putSessionAttachment) {
      throw new Error("fault.attachment.putUnsupported");
    }
    if (!this.host.sessionExists(params.sessionId)) {
      await this.coldResume.ensureResumed(params.sessionId, undefined, params.workspace);
    }
    return this.attachmentUploads.begin(params);
  }

  async attachmentChunk(rawParams: unknown): Promise<V4AttachmentChunkResult> {
    return this.attachmentUploads.chunk(v4AttachmentChunkParamsSchema.parse(rawParams));
  }

  attachmentCommit(rawParams: unknown): Promise<V4AttachmentCommitResult> {
    return this.attachmentUploads.commit(v4AttachmentCommitParamsSchema.parse(rawParams));
  }

  async attachmentAbort(rawParams: unknown): Promise<void> {
    await this.attachmentUploads.abort(v4AttachmentAbortParamsSchema.parse(rawParams));
  }

  async attachmentRead(rawParams: unknown): Promise<V4AttachmentReadResult> {
    const params = v4AttachmentReadParamsSchema.parse(rawParams);
    if (!this.host.readSessionAttachment) {
      throw new Error("fault.attachment.readUnsupported");
    }
    const existingReady = this.readyFlights.get(params.sessionId);
    const publisher = existingReady
      ? await existingReady
      : !this.host.sessionExists(params.sessionId)
        ? await this.ensureColdReadyPublisher(params.sessionId, undefined, params.workspace)
        : await this.hydratePublisher(params.sessionId);
    const resolution = this.resolveReadableMediaAttachment(
      publisher,
      params.sessionId,
      params.ref,
      params.target,
      params.attachmentIndex,
    );
    if (!resolution) {
      // The ref passed by renderer cannot directly become a file path; it must first be passed by the current session
      // The authoritative user row proves ownership and avoids reading across sessions or arbitrary paths.
      throw new Error("fault.attachment.previewRefNotAuthorized");
    }

    const payload = await this.readAttachmentPayload(
      params.sessionId,
      params.ref,
      resolution.attachment.mime,
      resolution.messageId,
      resolution.attachmentIndex,
    );
    if (params.offset > payload.bytes.byteLength) {
      throw new Error("fault.attachment.previewRangeInvalid");
    }
    const end = Math.min(payload.bytes.byteLength, params.offset + params.limit);
    const chunk = payload.bytes.subarray(params.offset, end);
    return {
      dataBase64: Buffer.from(chunk).toString("base64"),
      mediaType: payload.mediaType,
      totalBytes: payload.bytes.byteLength,
      nextOffset: end < payload.bytes.byteLength ? end : null,
    };
  }

  async conversationAttachmentRead(
    rawParams: unknown,
  ): Promise<V4ConversationAttachmentReadResult> {
    const params = v4ConversationAttachmentReadParamsSchema.parse(rawParams);
    if (!this.host.readSessionAttachment) {
      throw new PixCodeAttachmentFaultError(PIXCODE_ATTACHMENT_FAULT_CODES.readUnsupported);
    }
    const existingReady = this.readyFlights.get(params.sessionId);
    const publisher = existingReady
      ? await existingReady
      : !this.host.sessionExists(params.sessionId)
        ? await this.ensureColdReadyPublisher(params.sessionId, undefined, params.workspace)
        : await this.hydratePublisher(params.sessionId);
    const row = publisher
      .getSnapshot()
      .rows.window.find(
        (candidate) =>
          candidate.rowId === params.target.rowId && candidate.entityId === params.target.entityId,
      );
    if (row?.kind !== "userInput") {
      throw new PixCodeAttachmentFaultError(PIXCODE_ATTACHMENT_FAULT_CODES.shareReadNotAuthorized);
    }
    const attachment = row.attachments?.[params.attachmentIndex];
    if (!attachment || (attachment.ref !== params.ref && attachment.previewRef !== params.ref)) {
      throw new PixCodeAttachmentFaultError(PIXCODE_ATTACHMENT_FAULT_CODES.shareReadNotAuthorized);
    }
    const messageId = publisher.getMessageIdForRow(row.rowId) ?? undefined;
    let payload: { bytes: Uint8Array; mediaType: string };
    try {
      payload = await this.readAttachmentPayload(
        params.sessionId,
        params.ref,
        attachment.mime,
        messageId,
        params.attachmentIndex,
        true,
      );
    } catch (error) {
      throw toShareStatFault(error);
    }
    if (params.offset > payload.bytes.byteLength) {
      throw new Error("fault.attachment.previewRangeInvalid");
    }
    const end = Math.min(payload.bytes.byteLength, params.offset + params.limit);
    const chunk = payload.bytes.subarray(params.offset, end);
    return v4ConversationAttachmentReadResultSchema.parse({
      dataBase64: Buffer.from(chunk).toString("base64"),
      mediaType: payload.mediaType,
      totalBytes: payload.bytes.byteLength,
      nextOffset: end < payload.bytes.byteLength ? end : null,
    });
  }

  async conversationAttachmentStat(
    rawParams: unknown,
  ): Promise<V4ConversationAttachmentStatResult> {
    const params = v4ConversationAttachmentStatParamsSchema.parse(rawParams);
    if (!this.host.statSessionAttachment) {
      throw new PixCodeAttachmentFaultError(PIXCODE_ATTACHMENT_FAULT_CODES.statUnsupported);
    }
    const existingReady = this.readyFlights.get(params.sessionId);
    const publisher = existingReady
      ? await existingReady
      : !this.host.sessionExists(params.sessionId)
        ? await this.ensureColdReadyPublisher(params.sessionId, undefined, params.workspace)
        : await this.hydratePublisher(params.sessionId);
    const row = publisher
      .getSnapshot()
      .rows.window.find(
        (candidate) =>
          candidate.rowId === params.target.rowId && candidate.entityId === params.target.entityId,
      );
    if (row?.kind !== "userInput") {
      throw new PixCodeAttachmentFaultError(PIXCODE_ATTACHMENT_FAULT_CODES.shareStatNotAuthorized);
    }
    const attachment = row.attachments?.[params.attachmentIndex];
    if (!attachment || (attachment.ref !== params.ref && attachment.previewRef !== params.ref)) {
      throw new PixCodeAttachmentFaultError(PIXCODE_ATTACHMENT_FAULT_CODES.shareStatNotAuthorized);
    }
    const messageId = publisher.getMessageIdForRow(row.rowId) ?? undefined;
    let result: { totalBytes: number; mediaType: string; mtimeMs?: number };
    try {
      result = await this.host.statSessionAttachment(params.sessionId, {
        ref: params.ref,
        mime: attachment.mime,
        ...(messageId ? { messageId } : {}),
        attachmentIndex: params.attachmentIndex,
      });
    } catch (error) {
      // "The attachment is indeed no longer there" is the only category that the share pre-check can definitely determine as skipped, and it must be thrown up with a stable code;
      // Otherwise the service can only guess the error text.
      throw toShareStatFault(error);
    }
    // The stat result was once stuck by the schema upper limit of 30MiB, and a ZodError was thrown here for oversized attachments.
    // Therefore, the share preflight downgrades the "known capacity exceeded" definite block to deferred and silently discards the content.
    // After the upper limit is relaxed, an explicit exit is still needed: a stable code is given when it really exceeds the expressible range of the protocol.
    if (result.totalBytes > PROTOCOL_V4_LIMITS.attachmentStatMaxBytes) {
      throw new PixCodeAttachmentFaultError(PIXCODE_ATTACHMENT_FAULT_CODES.shareStatTooLarge);
    }
    return v4ConversationAttachmentStatResultSchema.parse(result);
  }

  async attachmentPreviewSource(rawParams: unknown): Promise<V4AttachmentPreviewSourceResult> {
    const params = v4AttachmentPreviewSourceParamsSchema.parse(rawParams);
    const existingReady = this.readyFlights.get(params.sessionId);
    const publisher = existingReady
      ? await existingReady
      : !this.host.sessionExists(params.sessionId)
        ? await this.ensureColdReadyPublisher(params.sessionId, undefined, params.workspace)
        : await this.hydratePublisher(params.sessionId);
    const resolution = this.resolveReadableMediaAttachment(
      publisher,
      params.sessionId,
      params.ref,
      params.target,
      params.attachmentIndex,
    );
    if (!resolution) {
      throw new Error("fault.attachment.previewRefNotAuthorized");
    }
    if (
      params.clientMode !== "desktop-continuous" ||
      !resolution.attachment.mime.startsWith("video/") ||
      !this.host.resolveSessionAttachmentPreviewSource
    ) {
      return { kind: "chunked" };
    }
    const result = await this.host.resolveSessionAttachmentPreviewSource(params.sessionId, {
      ref: params.ref,
      mime: resolution.attachment.mime,
      ...(resolution.messageId ? { messageId: resolution.messageId } : {}),
      ...(resolution.attachmentIndex !== undefined
        ? { attachmentIndex: resolution.attachmentIndex }
        : {}),
    });
    return v4AttachmentPreviewSourceResultSchema.parse(result);
  }

  private resolveReadableMediaAttachment(
    publisher: ConversationTopicPublisher,
    sessionId: string,
    ref: string,
    target?: { rowId: number; entityId: string },
    attachmentIndex?: number,
  ): { attachment: AttachmentRef; messageId?: string; attachmentIndex?: number } | null {
    const isPreviewable = (attachment: AttachmentRef) => {
      const mime = attachment.mime.split(";", 1)[0]?.trim().toLowerCase() ?? "";
      // Root cause: The original preview only allows images, videos and PDFs, and text attachments are rejected even if they belong to the current line.
      // The text is only open to existing material tags, and must still pass the authoritative line, attachment index, and ref attribution verification later.
      return (
        mime.startsWith("image/") ||
        mime.startsWith("video/") ||
        mime === "application/pdf" ||
        (mime === "text/plain" &&
          (attachment.sourceKind === "topic-history" || attachment.sourceKind === "clipboard-text"))
      );
    };
    const matchesRef = (attachment: AttachmentRef) =>
      attachment.ref === ref || attachment.previewRef === ref;
    if (target && attachmentIndex !== undefined) {
      const row = publisher
        .getSnapshot()
        .rows.window.find(
          (candidate) => candidate.rowId === target.rowId && candidate.entityId === target.entityId,
        );
      if (row?.kind !== "userInput") return null;
      const attachment = row.attachments?.[attachmentIndex];
      if (!attachment || !isPreviewable(attachment) || !matchesRef(attachment)) {
        return null;
      }
      // The hot renderer may still hold the original ref, while the hydrated authoritative row has been filled in
      // previewRef; both belong to the same row/index, and the authorization cannot be misjudged as cross-row reading due to different projection timings.
      const messageId = publisher.getMessageIdForRow(row.rowId);
      return {
        attachment,
        attachmentIndex,
        ...(messageId ? { messageId } : {}),
      };
    }

    // The old renderer does not have a row target and cannot locate persistent artifacts by message; once
    // If previewRef exists, only the durable ref can be authorized, and the variable original path cannot be re-released.
    for (const row of publisher.getSnapshot().rows.window) {
      if (row.kind === "userInput") {
        for (const attachment of row.attachments ?? []) {
          if (!isPreviewable(attachment)) continue;
          if ((attachment.previewRef ?? attachment.ref) === ref) return { attachment };
        }
      }
      if (
        row.kind === "assistantText" &&
        artifactRefBelongsToSession(ref, sessionId) &&
        extractMarkdownArtifactImageRefs(row.text).includes(ref)
      ) {
        // assistant Markdown can reference the session artifact produced by the tool,
        // However, the old authorization only viewed userInput.attachments, causing legitimate images to be harden after entering the UI.
        // Interception. Still use the authoritative projection of the current session for accurate ref authorization, never accept renderer
        // Self-reported arbitrary artifact/path. Markdown is model-controllable text, so URI authority
        // It must also exactly match the current request session; just "appearing in the current projection" does not prove that it has the right
        // Read artifacts from another session.
        return {
          attachment: {
            ref,
            fileName: "assistant-image",
            mime: "image/*",
            bytes: 0,
          },
        };
      }
    }
    return null;
  }

  /**
   * Read all bytes of an attachment (with TTL/capacity caching).
   *
   * Note the semantics: the offset/limit of conversationAttachmentRead is **slicing**, not streaming reading——
   * Each first request will materialize the entire attachment into memory and then slice it, and subsequent chunks will hit the same cache.
   * The access party should not treat the chunk protocol as "on-demand segmented pull" to plan very large files; real range reading
   * ReadBinaryFile on the host side needs to support offset (not yet implemented).
   */
  private readAttachmentPayload(
    sessionId: string,
    ref: string,
    mime: string,
    messageId?: string,
    attachmentIndex?: number,
    allowGeneric = false,
  ): Promise<{ bytes: Uint8Array; mediaType: string }> {
    const now = this.now();
    this.pruneBinaryReadCache(now);
    // First section tag `att`: This table is shared with dwf product bytes (see BinaryReadCacheEntry), two key spaces
    // Can only be isolated by an impossible first segment.
    const key = `att\u0000${sessionId}\u0000${messageId ?? "legacy"}\u0000${attachmentIndex ?? -1}\u0000${ref}`;
    const cached = this.binaryReadCache.get(key);
    if (cached) {
      cached.accessedAt = now;
      return cached.payload;
    }

    // The preview read has a total limit of 20MiB that has been reused and uploaded; video use has a global input limit.
    // image and upload transactions continue to maintain the original boundaries.
    const maxBytes = allowGeneric
      ? PROTOCOL_V4_LIMITS.attachmentPreviewMaxBytes
      : mime.startsWith("video/")
        ? PROTOCOL_V4_LIMITS.attachmentPreviewMaxBytes
        : PROTOCOL_V4_LIMITS.attachmentMaxBytes;
    const payload = this.host.readSessionAttachment!(sessionId, {
      ref,
      mime,
      maxBytes,
      ...(messageId ? { messageId } : {}),
      ...(attachmentIndex !== undefined ? { attachmentIndex } : {}),
    })
      .then((result) => {
        const resultMime = result.mediaType.split(";", 1)[0]?.trim().toLowerCase() ?? "";
        if (
          !allowGeneric &&
          !resultMime.startsWith("image/") &&
          !resultMime.startsWith("video/") &&
          resultMime !== "application/pdf" &&
          !(
            resultMime === "text/plain" &&
            mime.split(";", 1)[0]?.trim().toLowerCase() === "text/plain"
          )
        ) {
          throw new PixCodeAttachmentFaultError(PIXCODE_ATTACHMENT_FAULT_CODES.previewNotMedia);
        }
        if (result.bytes.byteLength > maxBytes) {
          throw new PixCodeAttachmentFaultError(PIXCODE_ATTACHMENT_FAULT_CODES.previewTooLarge);
        }
        const current = this.binaryReadCache.get(key);
        if (current) {
          current.bytes = result.bytes.byteLength;
          this.binaryReadCacheBytes += result.bytes.byteLength;
          this.pruneBinaryReadCache(this.now());
        }
        return result;
      })
      .catch((error) => {
        this.deleteBinaryReadCacheEntry(key);
        throw error;
      });
    this.binaryReadCache.set(key, { sessionId, accessedAt: now, bytes: null, payload });
    return payload;
  }

  private pruneBinaryReadCache(now = this.now()): void {
    for (const [key, entry] of this.binaryReadCache) {
      if (now - entry.accessedAt > PROTOCOL_V4_LIMITS.attachmentReadCacheTtlMs) {
        this.deleteBinaryReadCacheEntry(key);
      }
    }
    if (this.binaryReadCacheBytes <= PROTOCOL_V4_LIMITS.attachmentReadCacheMaxBytes) return;
    const oldest = [...this.binaryReadCache.entries()]
      .filter(([, entry]) => entry.bytes !== null)
      .sort((left, right) => left[1].accessedAt - right[1].accessedAt);
    for (const [key] of oldest) {
      this.deleteBinaryReadCacheEntry(key);
      if (this.binaryReadCacheBytes <= PROTOCOL_V4_LIMITS.attachmentReadCacheMaxBytes) break;
    }
  }

  private deleteBinaryReadCacheEntry(key: string): void {
    const entry = this.binaryReadCache.get(key);
    if (!entry) return;
    this.binaryReadCache.delete(key);
    this.binaryReadCacheBytes = Math.max(0, this.binaryReadCacheBytes - (entry.bytes ?? 0));
  }

  /** v4/conversation/unsubscribe. */
  unsubscribe(rawParams: unknown): void {
    const params = v4ConversationUnsubscribeParamsSchema.parse(rawParams);
    const sessionId = parseConversationTopic(params.topic);
    if (sessionId === null) {
      const workspaceId = parseSessionsIndexTopic(params.topic);
      if (workspaceId !== null) {
        this.indexPublishers
          .get(workspaceId)
          ?.unsubscribe(params.subscriptionId, params.connectionId);
        return;
      }
      const configWorkspaceId = parseWorkspaceConfigTopic(params.topic);
      if (configWorkspaceId !== null) {
        this.configPublishers
          .get(configWorkspaceId)
          ?.unsubscribe(params.subscriptionId, params.connectionId);
      }
      return;
    }
    const routeKey = subscriptionRouteKey(params.topic, params.subscriptionId, params.connectionId);
    const state = this.flushStates.get(routeKey);
    if (!state) return;
    if (state?.timer) clearTimeout(state.timer);
    this.flushStates.delete(routeKey);
    // bare subscriptionId in different topic/connection Can be collided; press the old gateway first subId
    // If the counter-inspection casts a wide net on the three types of publishers, other links will be deleted. topic + connection must hit at the same time.
    this.publishers.get(sessionId)?.unsubscribe(params.subscriptionId, params.connectionId);
  }

  /**
   * v4/command: inbox six-state decision; when accepted, perform side effects and return the final state with the response.
   *
   * Here we have "immediately return initial ACK, background settle",
   * As a result, the caller of createSession/forkAssistant cannot get result.sessionId (settle only backfills
   * Idempotent table, can only be read by retrying with the same commandId) - Violation
   * "Accepted will bring result immediately". The command side effect itself returns quickly (sendPrompt turns in the background),
   * await will not hang RPC until the end of the entire turn, so it will wait for the final state synchronously.
   * settle still solidifies the results for duplicate to replay.
   */
  async handleCommand(rawParams: unknown): Promise<CommandAck> {
    let ttftCapacityRejected = false;
    const ttftCommand =
      typeof rawParams === "object" && rawParams !== null && "ttft" in rawParams
        ? parseCommandEnvelope(rawParams)
        : undefined;
    if (ttftCommand?.ok && ttftCommand.envelope.ttft) {
      const sessionId = ttftCommand.envelope.sessionId;
      const control = sessionId ? this.publishers.get(sessionId)?.getSnapshot().control : undefined;
      ttftCapacityRejected = !this.localTtft.receive(
        ttftCommand.envelope,
        control?.canStop === true,
      );
    }
    // READY only exists in the cold recovery window; normal commands enter the inbox directly to avoid repeated parsing of envelopes.
    if (this.readyFlights.size > 0) {
      const parsed = parseCommandEnvelope(rawParams);
      const sessionId = parsed.ok ? parsed.envelope.sessionId : null;
      const ready = sessionId === null ? undefined : this.readyFlights.get(sessionId);
      if (ready && sessionId !== null && !this.historyOpenings.has(sessionId)) await ready;
    }

    const outcome = await this.inbox.handle(rawParams);
    if (outcome.kind === "ack")
      return {
        ...outcome.ack,
        ...(ttftCapacityRejected ? { ttftExcluded: "capacity" as const } : {}),
      };
    this.localTtft.admitted(outcome.envelope.commandId);
    let durableInputIntent: ConversationInputIntent | null = null;
    let settledAck: CommandAck | null = null;
    type CommandFinal = Parameters<typeof outcome.settle>[0];
    const reportError = (scope: string, error: unknown): void => {
      try {
        this.host.onError?.(scope, error);
      } catch {
        // Error observers cannot reversely destroy command final and session FIFO closures.
      }
    };
    const settleOnce = (final: CommandFinal): CommandAck => {
      if (settledAck) return settledAck;
      const ack = {
        ...outcome.ack,
        ...final,
        ...(ttftCapacityRejected ? { ttftExcluded: "capacity" as const } : {}),
      };
      outcome.settle(final);
      settledAck = ack;
      return ack;
    };
    const cancelDurableInput = async (reason: string): Promise<void> => {
      if (!durableInputIntent) return;
      try {
        await this.host.cancelCommandInput?.(outcome.envelope, outcome.queueItemId, reason);
      } catch (cancelError) {
        // The original command ACK must retain the actual execution result; if the ledger cancel fails, a separate alarm will be issued and the original error cannot be overwritten.
        reportError("v4.command.input.cancel", cancelError);
      }
    };
    const releaseDurableInput = (
      final: Pick<CommandAck, "status" | "reasonCode" | "message" | "result">,
    ) => {
      if (!durableInputIntent || outcome.envelope.sessionId === null) return;
      try {
        this.inbox.releaseLiveInput(
          {
            sessionId: outcome.envelope.sessionId,
            commandId: durableInputIntent.sourceCommandId,
          },
          { ...outcome.ack, ...final },
        );
      } catch (releaseError) {
        reportError("v4.command.input.release", releaseError);
      }
    };
    try {
      const admission = {
        admissionSeq: outcome.admissionSeq,
        admittedAt: outcome.admittedAt,
        queueItemId: outcome.queueItemId,
      };
      const admissionPublisher =
        outcome.envelope.type === "createSession"
          ? new ConversationTopicPublisher(`pending-${outcome.envelope.commandId}`, "admission", {
              now: this.now,
            })
          : outcome.envelope.sessionId === null
            ? null
            : this.ensurePublisher(outcome.envelope.sessionId);
      const admissionProjectionBytes = admissionPublisher?.measureInputAdmissionProjectionBytes(
        outcome.envelope,
        admission,
      );
      if (
        admissionProjectionBytes !== null &&
        admissionProjectionBytes !== undefined &&
        admissionProjectionBytes > PROTOCOL_V4_LIMITS.logicalFrameAssemblyMaxBytes
      ) {
        return settleOnce({
          status: "failed",
          reasonCode: "proto.payloadTooLarge",
          message: `conversation projection would exceed ${PROTOCOL_V4_LIMITS.logicalFrameAssemblyMaxBytes} bytes`,
        });
      }
      durableInputIntent =
        (await this.host.admitCommandInput?.(outcome.envelope, admission)) ?? null;
      if (durableInputIntent && outcome.envelope.sessionId !== null) {
        this.inbox.pinLiveInput(outcome.envelope.sessionId, durableInputIntent);
      }
      const result = await this.host.executeCommand(outcome.envelope, admission);
      // Bug root cause: the first input title is issued before the deferred is promoted, and the list will filter it; if initialized/Hook after ACK
      // There will be no next event until it is over. Reissue the current summary using successful execution boundaries without waiting for TurnStarted.
      const admittedSessionId =
        result?.type === "createSession" ? result.sessionId : outcome.envelope.sessionId;
      if (admittedSessionId) this.publishCurrentSummaryToIndex(admittedSessionId);
      // The new/side chat command adopts the switch of the result session to avoid accidentally recording the parent session or current App settings to the new session.
      const telemetrySessionId =
        result?.type === "createSession" || result?.type === "createSelectionSideSession"
          ? result.sessionId
          : outcome.envelope.sessionId;
      const memoryEnabled = telemetrySessionId
        ? this.host.getSessionMemoryEnabled?.(telemetrySessionId)
        : undefined;
      const final = {
        status: "accepted" as const,
        ...(result ? { result } : {}),
        ...(memoryEnabled !== undefined ? { memoryEnabled } : {}),
      };
      return settleOnce(final);
    } catch (error) {
      // Noop is not a failure (the same value switch is closed): no onError is entered, and noop ACK is returned.
      if (error instanceof V4CommandNoopError) {
        await cancelDurableInput(error.reasonCode);
        const final = {
          status: "noop" as const,
          reasonCode: error.reasonCode,
        };
        releaseDurableInput(final);
        return settleOnce(final);
      }
      reportError("v4.command.execute", error);
      // Domain error carrying reasonCode (V4PromptRejectedError / heldQueueDispositionRequired, etc.)
      // Upstream as it is, the client can be diverted according to the guard error code; otherwise, it will be normalized to executionFailed.
      const domainReasonCode =
        typeof (error as { reasonCode?: unknown } | null)?.reasonCode === "string"
          ? String((error as { reasonCode: string }).reasonCode)
          : null;
      const final = {
        status: "failed" as const,
        reasonCode:
          error instanceof V4CommandNotImplementedError
            ? "fault.command.notImplemented"
            : (domainReasonCode ?? "fault.command.executionFailed"),
        message: error instanceof Error ? error.message : String(error),
      };
      await cancelDurableInput(final.reasonCode);
      releaseDurableInput(final);
      return settleOnce(final);
    } finally {
      if (!settledAck) {
        // publisher/measure/admission Any sync exception used to skip settle,
        // As a result, the same command will wait forever and the same session FIFO will not be able to continue admission.
        const final = {
          status: "failed" as const,
          reasonCode: "fault.command.executionFailed",
          message: "command admission terminated before a durable final was recorded",
        };
        releaseDurableInput(final);
        settleOnce(final);
      }
    }
  }

  /** v4/commands/query: The same key and handleCommand share the CommandInbox gate. */
  async queryCommands(rawParams: unknown): Promise<CommandsQueryResult> {
    const receivedAt = localTtftNow();
    const params = commandsQueryParamsSchema.parse(rawParams);
    // Calibration is a pure clock probe and cannot trigger command ledger queries, recovery, or admission gates.
    if (params.clock)
      return {
        results: params.commands.map((key) => ({ key, result: "unknown" as const })),
        clock: { instanceId: this.localTtft.instanceId, receivedAt, sentAt: localTtftNow() },
      };
    await Promise.all(
      params.commands.map((key) => {
        const ready = key.sessionId === null ? undefined : this.readyFlights.get(key.sessionId);
        return ready;
      }),
    );
    const results = await this.inbox.query(params.commands);
    return commandsQueryResultSchema.parse({
      results: results.map((item) => {
        const turn = this.commandTurn(item.key);
        return turn ? { ...item, turn } : item;
      }),
    });
  }

  /**
   * Reason for repair: Host can only find turnHeader by pressing sourceCommandId in the snapshot tail window (line 60), long turn header
   * After rolling out of the window, wait gets unknown, and the approval match cannot be completed. Projected internal snapshot retains full rows, answered directly by owner.
   * Take the first matching header, consistent with the client's matching rules in the tail window.
   */
  private commandTurn(key: { sessionId: string | null; commandId: string }) {
    if (key.sessionId === null) return undefined;
    const header = this.publishers
      .get(key.sessionId)
      ?.getSnapshot()
      .rows.window.find(
        (row) => row.kind === "turnHeader" && row.sourceCommandId === key.commandId,
      );
    return header?.kind === "turnHeader"
      ? { turnId: header.turnId, state: header.state }
      : undefined;
  }

  getQueueItem(sessionId: string, queueItemId: string): QueueItem | null {
    const snapshot = this.publishers.get(sessionId)?.getSnapshot();
    const item = snapshot?.queue.items.find((candidate) => candidate.queueItemId === queueItemId);
    return item ?? null;
  }

  hasQueueItemKind(sessionId: string, kind: QueueItem["kind"]): boolean {
    return Boolean(
      this.publishers
        .get(sessionId)
        ?.getSnapshot()
        .queue.items.some((candidate) => candidate.kind === kind),
    );
  }

  hasQueuedDelivery(sessionId: string, delivery: "guide" | "queue"): boolean {
    return Boolean(
      this.publishers
        .get(sessionId)
        ?.getSnapshot()
        .queue.items.some((candidate) => candidate.delivery.admitted === delivery),
    );
  }

  getQueueLength(sessionId: string): number {
    return this.publishers.get(sessionId)?.getSnapshot().queue.items.length ?? 0;
  }

  /** Resident recycling protection: neither publisher queue nor CommandInbox pinned facts can be turned off. */
  hasResidencyBlockingCommands(sessionId: string): boolean {
    return this.getQueueLength(sessionId) > 0 || this.inbox.hasPinnedSessionState(sessionId);
  }

  getQueueHead(sessionId: string): {
    autoDrain: boolean;
    dispatchState: QueueItem["dispatch"]["state"];
    editLocked: boolean;
    kind: QueueItem["kind"];
    queueItemId: string;
    text: string;
  } | null {
    const snapshot = this.publishers.get(sessionId)?.getSnapshot();
    const item = snapshot?.queue.items[0];
    if (!snapshot || !item) return null;
    return {
      autoDrain: snapshot.queue.autoDrain,
      dispatchState: item.dispatch.state,
      editLocked: item.editLock !== undefined,
      kind: item.kind,
      queueItemId: item.queueItemId,
      text: item.text,
    };
  }

  /**
   * Current input routing mode (v4 native capability, used by command layer host.getInputRoutingMode):
   * held choice ruling (heldQueueInputRequiresChoice) read projection inputRouting.mode .
   */
  getInputRoutingMode(
    sessionId: string,
  ): "startNow" | "enqueue" | "guide" | "reject" | "choice" | null {
    return this.publishers.get(sessionId)?.getSnapshot().inputRouting.mode ?? null;
  }

  getSessionFollowupMode(sessionId: string): "queue" | "guide" | null {
    return this.publishers.get(sessionId)?.getSnapshot().config.followupMode ?? null;
  }

  /**
   * rowId → authoritative messageId (v4 native capability for forkAssistant/retryTurn to locate assistant rows).
   * Session has no publisher / line does not exist / non-assistant line → null (the command layer rejects accordingly and does not silently accept the issue).
   */
  getMessageIdForRow(sessionId: string, rowId: number): string | null {
    return this.publishers.get(sessionId)?.getMessageIdForRow(rowId) ?? null;
  }

  resolveRowActionTarget(
    sessionId: string,
    target: ConversationRowTarget,
    action: ConversationRowTargetAction,
  ) {
    return this.publishers.get(sessionId)?.resolveRowActionTarget(target, action) ?? null;
  }

  /** rowId → all transcript messageIds in the product turn (file summary revocation/diff query). */
  getMessageIdsForTurnRow(sessionId: string, rowId: number): string[] {
    return this.publishers.get(sessionId)?.getMessageIdsForTurnRow(rowId) ?? [];
  }

  /** The fork target must be the last segment of assistantText in the corresponding round (no projection → null, treated as unknown). */
  isLatestAssistantSegmentRow(sessionId: string, rowId: number): boolean | null {
    return this.publishers.get(sessionId)?.isLatestAssistantSegmentRow(rowId) ?? null;
  }

  resolveStableForkCandidate(sessionId: string, rowId: number) {
    return this.publishers.get(sessionId)?.resolveStableForkCandidate(rowId) ?? null;
  }

  /** latestAssistantRetryOnly: The retry target must be the latest assistantText in the entire timeline and have realUser cause. */
  isLatestRetryAssistantRow(sessionId: string, rowId: number): boolean | null {
    return this.publishers.get(sessionId)?.isLatestRetryAssistantRow(rowId) ?? null;
  }

  /** latestQueryEditOnly: The edit target must be the last realUser userInput row in the current projection. */
  isLatestEditableUserRow(sessionId: string, rowId: number): boolean | null {
    return this.publishers.get(sessionId)?.isLatestEditableUserRow(rowId) ?? null;
  }

  /** rowId → product turnId (check user messageId when editUserQuery has no assistant anchor). */
  getTurnIdForRow(sessionId: string, rowId: number): string | null {
    return this.publishers.get(sessionId)?.getTurnIdForRow(rowId) ?? null;
  }

  /**
   * rowId → the rewind anchor messageId of the owning turn (for editUserQuery: user row has no messageId,
   * Use the messageId of the assistant line in the same turn as the `/rewind` target).
   */
  getTurnRewindAnchor(sessionId: string, rowId: number): string | null {
    return this.publishers.get(sessionId)?.getTurnRewindAnchor(rowId) ?? null;
  }

  /** Closing only releases the running state; session.removed is sent to the list only when the CLI has persisted soft deletion.
   * Reason for fix: Host treats removed as a deletion fact, and ordinary tab closing cannot delete persistent sessions. */
  disposeSession(sessionId: string, options: { deleted?: boolean } = {}): void {
    this.cleanupSessionRuntime(sessionId, {
      clearCommandInbox: false,
      notifyIndexRemoved: options.deleted === true,
    });
  }

  /** Wait for the old hydration to actually exit before releasing; canceling ready Promise does not mean that asynchronous reconstruction has stopped. */
  async releaseSessionProjection(sessionId: string): Promise<void> {
    const opening = this.historyOpenings.get(sessionId);
    const hydration = this.hydrationInFlight.get(sessionId);
    this.disposeSession(sessionId);
    await Promise.allSettled([opening?.history, opening?.finished, hydration]);
    this.disposeSession(sessionId);
  }

  /** The finally of the old runner may have released the final state; cleaning it up again after releasing the barrier cannot be left for new instances to inherit. */
  async finishSessionRelease(sessionId: string): Promise<void> {
    await this.inbox.resetReleasedSession(sessionId);
    this.disposeSession(sessionId);
  }

  /**
   * Remove the session from all sessions-index projections after clean deletion (project data deletion). Session is not loading when there is no
   * The registry record can be checked in the workspace, so all projections are traversed; the session ID is globally unique and other sessions will not be accidentally deleted.
   * Not removing will cause the existing projection to bring back the session in the next snapshot, and the Host will re-register it as a newly discovered session.
   */
  forgetIndexedSession(sessionId: string): void {
    for (const workspaceId of this.indexPublishers.keys()) {
      if (this.indexPublishers.get(workspaceId)?.removeSession(sessionId))
        this.flushIndex(workspaceId);
    }
  }

  /**
   * Resident capacity deactivation: same memory runtime cleanup as disposeSession, but not from sessions-index
   * Remove the session (do not issue session.removed) - deactivation is a pure memory optimization, and the sidebar list items must remain intact
   * Keep, subscribe again and rebuild transparently through cold recovery.
   */
  deactivateSession(sessionId: string): void {
    this.cleanupSessionRuntime(sessionId, {
      clearCommandInbox: true,
      notifyIndexRemoved: false,
    });
  }

  /**
   * Resident recycling is purely preflight: the caller can reject unsafe recycling before tearing down the runtime event subscription.
   * The same verification is still reused in deactivateSession to prevent new callers from bypassing the execution surface preflight in the future.
   */
  assertSessionRuntimeDeactivatable(sessionId: string): void {
    if (!this.inbox.hasPinnedSessionState(sessionId)) return;
    throw new Error(`Session command inbox is still pinned: ${sessionId}`);
  }

  /** Resident recycling determination: whether the session still has conversation subscribers (desktop tab / mobile phone remote). */
  hasConversationSubscribers(sessionId: string): boolean {
    return this.publishers.get(sessionId)?.hasSubscribers() ?? false;
  }

  /**
   * Memory diagnostic counters. Read only size, no touch state.
   * detachedLive is used to observe whether the child session publisher is released with the parent session.
   */
  collectMemoryDiagnostics(): Record<string, number> {
    return {
      publishers: this.publishers.size,
      detachedLive: this.detachedLiveSessions.size,
      detachedTerminal: this.detachedTerminalAt.size,
      rawSeqStates: this.rawSequenceStates.size,
      hydrations: this.hydrationInFlight.size,
      historyOpenings: this.historyOpenings.size,
      binaryCacheEntries: this.binaryReadCache.size,
      binaryCacheBytes: this.binaryReadCacheBytes,
    };
  }

  private cleanupSessionRuntime(
    sessionId: string,
    options: { clearCommandInbox: boolean; notifyIndexRemoved: boolean },
  ): void {
    if (options.clearCommandInbox) {
      // Clearing the in-flight/live command will break idempotence and FIFO. resident facts already before recycling
      // Interception; if it still hits here, it must fail before removing the publisher, and cannot leave a half-clear state.
      this.assertSessionRuntimeDeactivatable(sessionId);
    }
    this.rejectProjectionEventWaiters(
      sessionId,
      new ProjectionEventCommitWaitError(
        "fault.projectionEventCommit.disposed",
        `conversation session disposed while waiting for projection event commit: ${sessionId}`,
      ),
    );
    this.attachmentUploads.clearSession(sessionId);
    for (const [key, entry] of this.binaryReadCache) {
      if (entry.sessionId === sessionId) this.deleteBinaryReadCacheEntry(key);
    }
    if (options.notifyIndexRemoved) {
      // First get the workspaceId (while the session record is still there) and push session.removed to the list subscribers.
      try {
        const workspaceId = this.host.getSessionWorkspaceId?.(sessionId) ?? null;
        if (workspaceId !== null) {
          const indexPublisher = this.indexPublishers.get(workspaceId);
          // When there are no subscribers, the projection must be updated first to avoid existing publishers from
          // Resurrection of deleted sessions in subscribe's snapshot; flushIndex is naturally no-op for empty subscriptions.
          if (indexPublisher?.removeSession(sessionId)) {
            this.flushIndex(workspaceId);
          }
        }
      } catch (error) {
        this.host.onError?.("v4.sessionsIndex.remove", error);
      }
    }
    this.indexFanoutThrottle.clearSession(sessionId);
    for (const [routeKey, state] of this.flushStates) {
      if (state.sessionId !== sessionId) continue;
      if (state.timer) clearTimeout(state.timer);
      this.flushStates.delete(routeKey);
    }
    this.publishers.delete(sessionId);
    this.hydratedSessions.delete(sessionId);
    const hydrationBuffer = this.hydrationBuffers.get(sessionId);
    if (hydrationBuffer) hydrationBuffer.cancelled = true;
    this.hydrationBuffers.delete(sessionId);
    this.hydrationInFlight.delete(sessionId);
    this.readyFlights.delete(sessionId);
    this.historyOpenings.get(sessionId)?.cancel();
    this.rawSequenceStates.delete(sessionId);
    if (options.clearCommandInbox) this.inbox.clearSession(sessionId);
    this.telemetryNormalizer.clearSession(sessionId);
    this.detachedLiveSessions.delete(sessionId);
    this.projectionFaultedSessions.delete(sessionId);
    // detached child ownership cleanup: as a child, remove yourself from the parent table; as a parent, you will also release the child without a record.
    this.detachedTerminalAt.delete(sessionId);
    const parentId = this.detachedChildParent.get(sessionId);
    if (parentId !== undefined) {
      this.detachedChildParent.delete(sessionId);
      const siblings = this.detachedChildrenByParent.get(parentId);
      siblings?.delete(sessionId);
      if (siblings && siblings.size === 0) this.detachedChildrenByParent.delete(parentId);
    }
    const children = this.detachedChildrenByParent.get(sessionId);
    if (children) {
      this.detachedChildrenByParent.delete(sessionId);
      for (const childId of children) {
        this.detachedChildParent.delete(childId);
        if (this.host.sessionExists(childId)) continue;
        this.releaseDetachedChild(childId);
      }
    }
  }

  dispose(): void {
    this.disposed = true;
    this.localTtft.clear();
    for (const sessionId of this.projectionEventCommitWaiters.keys()) {
      this.rejectProjectionEventWaiters(
        sessionId,
        new ProjectionEventCommitWaitError(
          "fault.projectionEventCommit.gatewayDisposed",
          "conversation gateway disposed while waiting for projection event commit",
        ),
      );
    }
    clearInterval(this.attachmentPruneTimer);
    this.indexFanoutThrottle.clear();
    this.attachmentUploads.clear();
    this.binaryReadCache.clear();
    this.binaryReadCacheBytes = 0;
    for (const state of this.flushStates.values()) {
      if (state.timer) clearTimeout(state.timer);
    }
    this.flushStates.clear();
    this.publishers.clear();
    this.hydratedSessions.clear();
    for (const buffer of this.hydrationBuffers.values()) buffer.cancelled = true;
    this.hydrationBuffers.clear();
    this.hydrationInFlight.clear();
    this.readyFlights.clear();
    for (const opening of this.historyOpenings.values()) opening.cancel();
    this.historyOpenings.clear();
    this.rawSequenceStates.clear();
    this.telemetryEventIds.clear();
    this.detachedLiveSessions.clear();
    this.detachedChildParent.clear();
    this.detachedChildrenByParent.clear();
    this.detachedTerminalAt.clear();
    this.projectionFaultedSessions.clear();
    this.indexPublishers.dispose();
    this.configPublishers.clear();
    this.pausedConnections.clear();
  }

  /** Test probe: Drain a subscription immediately (bypassing the timer). */
  flushNow(subscriptionId: string): ConversationTopicFrame | null {
    const match = [...this.flushStates.entries()].find(
      ([, state]) => state.subscriptionId === subscriptionId,
    );
    const state = match?.[1];
    if (!state) return null;
    if (this.pausedConnections.has(state.connectionId)) return null;
    if (state.timer) {
      clearTimeout(state.timer);
      state.timer = null;
    }
    const publisher = this.publishers.get(state.sessionId);
    if (!publisher) return null;
    const reservation = publisher.reserveFlush(state.subscriptionId);
    if (!reservation || !reservation.commit()) return null;
    return reservation.frame;
  }

  private ensurePublisher(sessionId: string): ConversationTopicPublisher {
    let publisher = this.publishers.get(sessionId);
    if (!publisher) {
      publisher = new ConversationTopicPublisher(sessionId, this.createLogEpoch(sessionId), {
        now: this.now,
      });
      this.publishers.set(sessionId, publisher);
      // config seed: Create and inject runtime true values ​​(no delta / no bump revision).
      this.seedPublisherConfig(sessionId, publisher);
    }
    return publisher;
  }

  /**
   * config seed injection (defensive: seed failure does not interrupt the conversation main path).
   * Idempotent and events take precedence (seedConfig skips fields touched by events), so when publisher is created with
   * hydration is called in both places at the end - the creation time may be earlier than the record is fully in place (createSessionRecord
   * During event wiring), the hydration position is filled once to cover the window.
   */
  private seedPublisherConfig(sessionId: string, publisher: ConversationTopicPublisher): void {
    const getSeed = this.host.getSessionConfigSeed;
    if (!getSeed) return;
    try {
      const seed = getSeed.call(this.host, sessionId);
      if (seed) publisher.seedConfig(seed);
    } catch (error) {
      this.host.onError?.("v4.configSeed", error);
    }
  }

  /**
   * The life cycle owner only reuses historical results and directly performs instance activation; it cannot wait for the projected activation callback.
   * The old implementation discards the new callback when reusing opening, so ensureReady never waits for activated.
   */
  async prepareSessionHistory(
    sessionId: string,
    workspace?: PixCodeWorkspaceRef,
  ): Promise<MessageWithParts[]> {
    const history = this.ensureHistoryReadyPublisher(
      sessionId,
      undefined,
      workspace,
      undefined,
      this.publishers.get(sessionId)?.getSnapshot().runtimeInitialization?.attemptId,
    );
    const opening = this.historyOpenings.get(sessionId)!;
    await history;
    // start only observes the same life cycle results and does not wait for the caller; no subscribers will complete the projection.
    opening.start();
    // Let the first historical frame of the registered subscription enter the outbox first, and then the owner performs the activation of the possible synchronous scanning plug-in.
    await new Promise<void>((resolve) => setImmediate(resolve));
    return opening.messages;
  }

  /** The first frame falls into the transport queue first, and then the runtime of the plug-in will be scanned synchronously when started; failure hooks will not be rerun after reconnection. */
  private ensureHistoryReadyPublisher(
    sessionId: string,
    thought?: string,
    workspace?: PixCodeWorkspaceRef,
    additionalDirectories?: string[],
    retryAttempt?: string,
  ): Promise<ConversationTopicPublisher> {
    const existing = this.historyOpenings.get(sessionId);
    if (existing) return existing.history;
    const publisher = this.publishers.get(sessionId);
    const failed = publisher?.getSnapshot().runtimeInitialization;
    if (failed?.status === "failed" && failed.attemptId !== retryAttempt)
      return Promise.resolve(publisher!);
    // The failed app has been recycled, and the old raw tail does not belong to the event water level of the next runtime.
    if (failed?.status === "failed") this.rawSequenceStates.delete(sessionId);
    const attemptId = randomUUID();
    const initializationStartedAt = performance.now();
    let resolveReady!: (publisher: ConversationTopicPublisher) => void;
    let rejectReady!: (error: unknown) => void;
    const ready = new Promise<ConversationTopicPublisher>((resolve, reject) => {
      resolveReady = resolve;
      rejectReady = reject;
    });
    // Failures when there are no old clients waiting are also consumed by the status bar to avoid rejection due to no one awaiting.
    void ready.catch(() => undefined);
    this.readyFlights.set(sessionId, ready);
    let messages: MessageWithParts[] | undefined;
    let started = false;
    const clear = () => {
      messages = undefined;
      if (this.readyFlights.get(sessionId) === ready) this.readyFlights.delete(sessionId);
      if (this.historyOpenings.get(sessionId) === opening) this.historyOpenings.delete(sessionId);
    };
    const finished = Promise.withResolvers<void>();
    const persistedMessages = Promise.resolve().then(() =>
      this.host.loadPersistedMessages!(sessionId),
    );
    const opening = {
      messages: persistedMessages,
      finished: finished.promise,
      cancel: () => {
        if (!started) finished.resolve();
        rejectReady(new Error("cold opening disposed"));
        clear();
      },
      history: persistedMessages
        .then(async (loadedMessages) => {
          messages = loadedMessages;
          if (this.disposed || this.historyOpenings.get(sessionId) !== opening)
            throw new Error("cold opening disposed");
          const result = await this.hydratePublisher(sessionId, messages, true);
          this.setInitialization(sessionId, result, { status: "initializing", attemptId });
          return result;
        })
        .catch((error: unknown) => {
          rejectReady(error);
          clear();
          throw error;
        }),
      start: () => {
        if (started) return;
        started = true;
        // The post-response commit has confirmed that the first frame is enqueued; the next round gives stdio I/O a chance to deliver without timing UI guesswork.
        setImmediate(() => {
          let releaseRuntime: (() => void) | undefined;
          void (async () => {
            if (this.disposed || this.historyOpenings.get(sessionId) !== opening)
              throw new Error("cold opening disposed");
            releaseRuntime = await this.host.retainSessionRuntime?.(sessionId);
            if (this.disposed || this.historyOpenings.get(sessionId) !== opening)
              throw new Error("cold opening disposed");
            const restored = await this.coldResume.ensureResumed(
              sessionId,
              thought,
              workspace,
              additionalDirectories,
              messages,
            );
            if (this.disposed || this.historyOpenings.get(sessionId) !== opening)
              throw new Error("cold opening disposed");
            const result = await this.hydratePublisher(sessionId, restored ?? messages, true);
            this.setInitialization(sessionId, result, { status: "ready", attemptId });
            this.host.onDebug?.(
              `v4 runtime ready session=${sessionId} attempt=${attemptId} runtimeReadyMs=${Math.round(performance.now() - initializationStartedAt)}`,
            );
            resolveReady(result);
          })()
            .catch(async (error: unknown) => {
              // Instance failure will be cleaned up by the life cycle owner; pure projection failure cannot tear down the ready execution environment.
              if (!this.disposed && this.historyOpenings.get(sessionId) === opening) {
                const result = this.publishers.get(sessionId);
                if (result)
                  this.setInitialization(sessionId, result, {
                    status: "failed",
                    attemptId,
                    reasonCode: "fault.subscribe.resumeFailed",
                    message: error instanceof Error ? error.message : String(error),
                  });
                this.host.onError?.("v4.initialize", error, { sessionId, attemptId });
              }
              rejectReady(error);
            })
            .finally(() => {
              releaseRuntime?.();
              clear();
              finished.resolve();
            });
        });
      },
    };
    this.historyOpenings.set(sessionId, opening);
    return opening.history;
  }

  private setInitialization(
    sessionId: string,
    publisher: ConversationTopicPublisher,
    state: NonNullable<ConversationSnapshot["runtimeInitialization"]>,
  ): void {
    publisher.setRuntimeInitialization(state);
    const sequence = this.rawSequenceStates.get(sessionId);
    if (sequence) {
      sequence.lastTransportSeq = publisher.getSnapshot().seq;
      sequence.offset = sequence.lastTransportSeq - sequence.sourceEventSeq;
    }
    for (const connectionId of new Set(
      [...this.flushStates.values()]
        .filter((entry) => entry.sessionId === sessionId)
        .map((entry) => entry.connectionId),
    )) {
      if (!this.pausedConnections.has(connectionId)) this.flushConnection(connectionId);
    }
  }

  /**
   * Cold recovery READY is only created at entries that explicitly require activation; hydratePublisher remains projection-only.
   * Register promises earlier than activation to prevent concurrent command/query from exceeding the recovery water level after record is registered in advance.
   */
  private ensureColdReadyPublisher(
    sessionId: string,
    resumeThoughtLevel?: string,
    workspace?: PixCodeWorkspaceRef,
    additionalDirectories?: string[],
  ): Promise<ConversationTopicPublisher> {
    const existingFlight = this.readyFlights.get(sessionId);
    if (existingFlight) return existingFlight;
    // Register the same READY before starting all the time-consuming work.
    const operation = Promise.resolve().then(async () => {
      const persistedMessages = await this.coldResume.ensureResumed(
        sessionId,
        resumeThoughtLevel,
        workspace,
        additionalDirectories,
      );
      return this.hydratePublisher(sessionId, persistedMessages);
    });
    this.readyFlights.set(sessionId, operation);
    // Both success and failure are released by the same cleanup function; no derived promises are created that would propagate rejection repeatedly.
    const clear = () => {
      if (this.readyFlights.get(sessionId) === operation) this.readyFlights.delete(sessionId);
    };
    void operation.then(clear, clear);
    return operation;
  }

  /**
   * Projection reconstruction (hydration) on first subscription. See the subscribe annotation for semantics;
   * Synthesized events are deduplicated by sequenceNumber (live events that have been ingested by the publisher are not replayed).
   */
  private hydratePublisher(
    sessionId: string,
    persistedMessages?: MessageWithParts[],
    forceRebuild = false,
  ): Promise<ConversationTopicPublisher> {
    const existing = this.publishers.get(sessionId);
    // Hydrated live publisher: direct reuse (avoiding repeated rebuilds/double counting).
    if (!forceRebuild && existing && this.hydratedSessions.has(sessionId))
      return Promise.resolve(existing);

    const inFlight = this.hydrationInFlight.get(sessionId);
    if (inFlight) return inFlight;
    const buffer: HydrationBuffer = {
      cancelled: false,
      eventIds: new Set<string>(),
      rawEvents: [],
    };
    this.hydrationBuffers.set(sessionId, buffer);
    const hydration = this.performHydration(
      sessionId,
      buffer,
      persistedMessages,
      forceRebuild,
    ).finally(() => {
      if (this.hydrationBuffers.get(sessionId) === buffer) {
        this.hydrationBuffers.delete(sessionId);
      }
      if (this.hydrationInFlight.get(sessionId) === hydration) {
        this.hydrationInFlight.delete(sessionId);
      }
    });
    this.hydrationInFlight.set(sessionId, hydration);
    return hydration;
  }

  private async performHydration(
    sessionId: string,
    buffer: HydrationBuffer,
    persistedMessages?: MessageWithParts[],
    forceRebuild = false,
  ): Promise<ConversationTopicPublisher> {
    const existingAtStart = this.publishers.get(sessionId);
    const liveSessionAtStart = this.host.sessionExists(sessionId);
    const hydrationStartedAt = performance.now();
    this.host.onDebug?.(
      `v4 hydrate started session=${sessionId} liveSessionAtStart=${String(liveSessionAtStart)} ` +
        `existingPublisherAtStart=${String(existingAtStart !== undefined)} ` +
        `persistedMessages=${String(persistedMessages?.length ?? 0)}`,
    );
    const loaded: PersistedEventsLoadResult = this.host.loadPersistedEvents
      ? await this.host.loadPersistedEvents(sessionId, persistedMessages).catch((error) => {
          this.host.onError?.("v4.hydrate", error, {
            durationMs: Math.max(0, Math.round(performance.now() - hydrationStartedAt)),
            existingPublisherAtStart: existingAtStart !== undefined,
            liveSessionAtStart,
            phase: "loadPersistedEvents",
            persistedMessages: persistedMessages?.length ?? 0,
            sessionId,
          });
          if (this.historyOpenings.has(sessionId)) throw error;
          return { events: [] as SessionEvent[], synthesized: false, sourceEventSeq: 0 };
        })
      : { events: [] as SessionEvent[], synthesized: false, sourceEventSeq: 0 };

    this.host.onDebug?.(
      `v4 hydrate loaded session=${sessionId} events=${loaded.events.length} ` +
        `synthesized=${String(loaded.synthesized)} sourceEventSeq=${String(loaded.sourceEventSeq ?? 0)} ` +
        `durationMs=${String(Math.max(0, Math.round(performance.now() - hydrationStartedAt)))}`,
    );

    if (this.disposed || buffer.cancelled) {
      throw new Error(`v4 hydration cancelled for session ${sessionId}`);
    }

    // assistant conservation: publishers that have rejected text streams are not trusted - they are built on
    // After TurnStarted, missing segments cannot be filled in with append-only replay and can only be reconstructed as a whole.
    const latestPublisher = this.publishers.get(sessionId);
    const existingDroppedContent =
      latestPublisher !== undefined && latestPublisher.getDroppedContentStreamEventCount() > 0;
    // The event log is complete (synthesized=false) and has a healthy live publisher (streaming) → retained, not replayed.
    if (
      existingAtStart &&
      latestPublisher === existingAtStart &&
      !loaded.synthesized &&
      !forceRebuild &&
      !existingDroppedContent
    ) {
      // The seed may fail when created (the record has not yet been registered), and the first subscription will be replenished (idempotent, event priority).
      this.hydrationBuffers.delete(sessionId);
      this.seedPublisherConfig(sessionId, latestPublisher);
      if (loaded.sharedContextImport) {
        latestPublisher.seedSharedContextImport(loaded.sharedContextImport);
      }
      await this.seedPublisherUsage(
        sessionId,
        latestPublisher,
        persistedMessages,
        loaded.usageSeed,
      );
      this.hydratedSessions.add(sessionId);
      this.publishCurrentSummaryToIndex(sessionId);
      return latestPublisher;
    }

    // Just remembering the existing reference before awaiting is not enough: load awaits raw event during
    // The publisher will continue to be promoted, but it will be deleted entirely after the synthesized return, and the queue/stream will follow.
    // disappear. Rebuild using sourceEventSeq as the raw snapshot boundary, and fill in the events within the waiting window.
    const publisher = latestPublisher ?? existingAtStart ?? this.ensurePublisher(sessionId);
    this.rejectProjectionEventWaiters(
      sessionId,
      new ProjectionEventCommitWaitError(
        "fault.projectionEventCommit.rehydrated",
        `conversation projection rehydrated while waiting for event commit: ${sessionId}`,
      ),
    );
    publisher.rehydrate(loaded.events, {
      // When restored, the transcript/event store may still contain oversized text that was rejected at runtime. cannot let the same fact
      // After the CLI is restarted, the subscribe is stuck again; skip the non-transmissible projection event and continue the reduction.
      // Subsequent persistent TurnError/TurnComplete stops the cold snapshot at the last recoverable boundary.
      onPayloadTooLarge: (error) =>
        this.host.onError?.("v4.hydrate.payloadTooLarge", error, {
          phase: "publisher.rehydrate",
          sessionId,
        }),
    });
    if (loaded.sharedContextImport) {
      publisher.seedSharedContextImport(loaded.sharedContextImport);
    }
    if (loaded.subagentsSeed || loaded.workflowActivityHistory !== undefined) {
      publisher.seedSubagents(loaded.subagentsSeed, loaded.workflowActivityHistory);
    }
    // The seeds restored in the same time are applied first, and then the live buffer is filled; the newer usage and mode selection events always win.
    if (loaded.usageSeed) publisher.seedUsage(loaded.usageSeed);
    const sourceEventSeq = Math.max(
      0,
      loaded.sourceEventSeq ??
        (loaded.synthesized
          ? 0
          : loaded.events.reduce((maximum, event) => Math.max(maximum, event.sequenceNumber), 0)),
    );
    const previousSequenceState = this.rawSequenceStates.get(sessionId);
    const sequenceState: RawSequenceState = {
      sourceEventSeq,
      offset: publisher.getSnapshot().seq - sourceEventSeq,
      lastTransportSeq: publisher.getSnapshot().seq,
      seenEventIds: new Set(loaded.events.map((event) => String(event.id))),
      appliedEventIds: new Set(loaded.events.map((event) => String(event.id))),
      failedEventById: new Map(previousSequenceState?.failedEventById),
      pendingByRawSeq: new Map(),
      recentRawEventsById: new Map(),
    };
    this.rawSequenceStates.set(sessionId, sequenceState);
    // The sourceEventSeq of persistent reading is the water level at the beginning of load; hydration buffer
    // Only events after load starts can be logged. If seq=N has entered live publisher before buffer is created, and
    // When load only reads N-1, it cannot replay only N+1 after rehydrate: raw reorder will wait forever for data that has been
    // The missing N also causes the running Agent control line to disappear. Keep the raw tail the same size as publisher,
    // Merge with await window buffer and replay continuously from persistence boundary.
    const replayByEventId = new Map<string, SessionEvent>();
    for (const rawEvent of previousSequenceState?.recentRawEventsById.values() ?? []) {
      if (rawEvent.sequenceNumber <= 0 || rawEvent.sequenceNumber > sourceEventSeq) {
        replayByEventId.set(String(rawEvent.id), rawEvent);
      }
    }
    for (const rawEvent of buffer.rawEvents) {
      if (rawEvent.sequenceNumber <= 0 || rawEvent.sequenceNumber > sourceEventSeq) {
        replayByEventId.set(String(rawEvent.id), rawEvent);
      }
    }
    const replayEvents = [...replayByEventId.values()].sort((left, right) => {
      if (left.sequenceNumber > 0 && right.sequenceNumber > 0) {
        return left.sequenceNumber - right.sequenceNumber;
      }
      if (left.sequenceNumber > 0) return -1;
      if (right.sequenceNumber > 0) return 1;
      return 0;
    });
    for (const rawEvent of replayEvents) {
      for (const normalized of this.normalizeRuntimeEventSequence(sessionId, rawEvent)) {
        try {
          publisher.ingest(normalized);
          this.resolveProjectionEventCommit(sessionId, String(normalized.id));
        } catch (error) {
          this.rejectProjectionEventCommit(
            sessionId,
            String(normalized.id),
            new ProjectionEventCommitWaitError(
              "fault.projectionEventCommit.applyFailed",
              `projection failed to apply hydrated event ${String(normalized.id)}`,
              { cause: error },
            ),
          );
          if (!(error instanceof ProjectionPayloadTooLargeError)) throw error;
          this.host.onError?.("v4.hydrate.payloadTooLarge", error, {
            phase: "replayBufferedEvents",
            sessionId,
          });
        }
      }
    }
    // The publisher has been replaced and the buffer has been filled synchronously; within the asynchronous waiting window of usage seed, the new raw
    // The event directly enters the new publisher through the per-session sequence state above, without the need for a second replay.
    if (this.hydrationBuffers.get(sessionId) === buffer) {
      this.hydrationBuffers.delete(sessionId);
    }
    // Cold recovery seed (after replay): resume has written the last selection of the historical session back to the runtime
    // (reconcileResumedRuntimeSettings), and there may be no ModelSelected in the composition/persistence event——
    // The seed only fills in the fields not touched by the event. If the log has a value, the log shall prevail (cold recovery caliber).
    this.seedPublisherConfig(sessionId, publisher);
    if (loaded.usageSeed === undefined) {
      await this.seedPublisherUsage(sessionId, publisher, persistedMessages);
    }
    for (const [routeKey, state] of this.flushStates) {
      if (state.sessionId !== sessionId) continue;
      if (!publisher.hasSubscription(state.subscriptionId, state.connectionId)) continue;
      if (state.timer) {
        clearTimeout(state.timer);
        state.timer = null;
      }
      if (this.pausedConnections.has(state.connectionId)) continue;
      const reservation = publisher.reserveFlush(state.subscriptionId);
      if (!reservation) continue;
      try {
        this.emitReservation(reservation);
      } catch (error) {
        this.host.onError?.("v4.hydrate.subscriptionResync", error, {
          phase: "subscriptionResync",
          sessionId,
        });
        this.scheduleFlush(routeKey, state, publisher);
      }
    }
    this.hydratedSessions.add(sessionId);
    this.publishCurrentSummaryToIndex(sessionId);
    return publisher;
  }

  /**
   * Cold synthesis will renumber the events to 1..N, while the runtime still uses the eventStore raw seq. Used here
   * The source cursor establishes the N-C offset; raw seq=0 (live-only child) defers and corrects subsequent offsets synchronously.
   * The eventId holds the snapshot/buffer and sees the race condition of the same event at the same time, and the cursor holds the events that have been included in the snapshot.
   */
  private normalizeRuntimeEventSequence(sessionId: string, event: SessionEvent): SessionEvent[] {
    const state = this.getOrCreateRawSequenceState(sessionId);
    const eventId = String(event.id);
    if (state.seenEventIds.has(eventId)) return [];

    const rawSeq = event.sequenceNumber;
    // EventStore thinning will replace objects and old messages held by this cache cannot be released; only metadata and sequence numbers are needed for playback.
    state.recentRawEventsById.set(eventId, slimRetainedModelRequest(event));
    while (state.recentRawEventsById.size > PROTOCOL_V4_LIMITS.eventRetentionPerSession) {
      const oldestEventId = state.recentRawEventsById.keys().next().value;
      if (oldestEventId === undefined) break;
      state.recentRawEventsById.delete(oldestEventId);
    }
    if (rawSeq <= 0) {
      state.seenEventIds.add(eventId);
      state.lastTransportSeq += 1;
      return [{ ...event, sequenceNumber: state.lastTransportSeq }];
    }
    if (event.type === SessionEventType.SessionResumed) {
      // Old runtimes may miss trailing raw events when unsubscribe/rebuilding the window. new runtime
      // When the persistent eventStore reaches a high water level, the raw seq of SessionResumed will be larger than the old cursor;
      // If only seq rollback is processed, resume and subsequent TurnStarted will wait forever for the old gap that cannot be filled.
      // SessionResumed is a clear epoch boundary: discard the old pending before the boundary, while retaining the ones that may arrive out of order.
      // The subsequent events of the new epoch are continuously drained from resume itself.
      for (const pendingSeq of state.pendingByRawSeq.keys()) {
        if (pendingSeq <= rawSeq) state.pendingByRawSeq.delete(pendingSeq);
      }
      state.sourceEventSeq = rawSeq - 1;
      state.offset = state.lastTransportSeq - state.sourceEventSeq;
    }
    if (rawSeq <= state.sourceEventSeq) {
      state.seenEventIds.add(eventId);
      this.resolveProjectionEventCommit(sessionId, eventId);
      return [];
    }

    state.seenEventIds.add(eventId);
    if (!state.pendingByRawSeq.has(rawSeq)) state.pendingByRawSeq.set(rawSeq, event);
    const ready: SessionEvent[] = [];
    // The eventStore is numbered first, and each event awaits persistence before notifying.
    // So N+1 can arrive before N. High water level filtering will misjudge late N as duplicate;
    // It must be temporarily stored according to raw seq and only drained continuously to maintain the total queue/stream order.
    for (;;) {
      const nextRawSeq = state.sourceEventSeq + 1;
      const next = state.pendingByRawSeq.get(nextRawSeq);
      if (!next) break;
      state.pendingByRawSeq.delete(nextRawSeq);
      let transportSeq = nextRawSeq + state.offset;
      if (transportSeq <= state.lastTransportSeq) {
        transportSeq = state.lastTransportSeq + 1;
        state.offset = transportSeq - nextRawSeq;
      }
      state.sourceEventSeq = nextRawSeq;
      state.lastTransportSeq = transportSeq;
      // waiter timeout/abort It is not enough to clear the listener, but also to terminate the ones already in the raw gap.
      // event. After command returns failed, the same TurnStarted will still be projected when the missing seq arrives.
      // The failed event still consumes the raw sequence number to unblock subsequent events, but it must no longer become a canonical fact.
      if (state.failedEventById.has(String(next.id))) {
        continue;
      }
      ready.push(
        transportSeq === next.sequenceNumber ? next : { ...next, sequenceNumber: transportSeq },
      );
    }
    return ready;
  }

  private getOrCreateRawSequenceState(sessionId: string): RawSequenceState {
    const existing = this.rawSequenceStates.get(sessionId);
    if (existing) return existing;
    const created: RawSequenceState = {
      sourceEventSeq: 0,
      offset: 0,
      lastTransportSeq: 0,
      seenEventIds: new Set(),
      appliedEventIds: new Set(),
      failedEventById: new Map(),
      pendingByRawSeq: new Map(),
      recentRawEventsById: new Map(),
    };
    this.rawSequenceStates.set(sessionId, created);
    return created;
  }

  private resolveProjectionEventCommit(sessionId: string, eventId: string): void {
    const state = this.getOrCreateRawSequenceState(sessionId);
    state.failedEventById.delete(eventId);
    state.appliedEventIds.add(eventId);
    const waiters = this.projectionEventCommitWaiters.get(sessionId)?.get(eventId);
    if (!waiters) return;
    for (const waiter of [...waiters]) waiter.resolve();
  }

  private rejectProjectionEventCommit(sessionId: string, eventId: string, error: Error): void {
    const state = this.getOrCreateRawSequenceState(sessionId);
    state.failedEventById.set(eventId, error);
    const waiters = this.projectionEventCommitWaiters.get(sessionId)?.get(eventId);
    if (!waiters) return;
    for (const waiter of [...waiters]) waiter.reject(error);
  }

  private rejectProjectionEventWaiters(sessionId: string, error: Error): void {
    const byEvent = this.projectionEventCommitWaiters.get(sessionId);
    if (!byEvent) return;
    for (const waiters of byEvent.values()) {
      for (const waiter of [...waiters]) waiter.reject(error);
    }
    this.projectionEventCommitWaiters.delete(sessionId);
  }

  /**
   * The running subagent does not have an independent bootstrap record, but raw child events will create a publisher first.
   * If the publisher already exists, it means that conversation live can be subscribed, and the same child cold resume cannot be
   * The second runtime; the real historical session is still responsible for host record / persisted resume.
   */
  private hasLiveConversation(sessionId: string): boolean {
    return this.host.sessionExists(sessionId) || this.detachedLiveSessions.has(sessionId);
  }

  private async seedPublisherUsage(
    sessionId: string,
    publisher: ConversationTopicPublisher,
    persistedMessages?: MessageWithParts[],
    loadedSeed?: SessionUsageSeed | null,
  ): Promise<void> {
    if (loadedSeed !== undefined) {
      if (loadedSeed) publisher.seedUsage(loadedSeed);
      return;
    }
    const getSeed = this.host.getSessionUsageSeed;
    if (!getSeed) return;
    try {
      const seed = await getSeed.call(this.host, sessionId, persistedMessages);
      if (seed) publisher.seedUsage(seed);
    } catch (error) {
      this.host.onError?.("v4.usageSeed", error);
    }
  }

  private scheduleFlush(
    routeKey: string,
    state: FlushState,
    publisher: ConversationTopicPublisher,
  ): void {
    if (this.pausedConnections.has(state.connectionId)) return;
    if (state.timer !== null) return;
    const timer = setTimeout(() => {
      state.timer = null;
      // The timer may receive SAT after queuing; it must be checked twice before reserve, and race frames cannot be generated.
      if (this.pausedConnections.has(state.connectionId)) return;
      // Lazy cleanup: The subscription has been replaced/unsubscribed → the scheduling status is deleted and no frames are generated.
      if (!publisher.hasSubscription(state.subscriptionId, state.connectionId)) {
        this.flushStates.delete(routeKey);
        return;
      }
      const reservation = publisher.reserveFlush(state.subscriptionId);
      if (!reservation) return;
      try {
        this.emitReservation(reservation);
      } catch (error) {
        this.host.onError?.("v4.frame.emit", error);
      }
    }, state.flushWindowMs);
    // The CLI process exit is not hung up by the flush timer.
    timer.unref?.();
    state.timer = timer;
  }

  private emitReservation<F extends RoutedTopicFrame>(
    reservation: TopicFrameReservation<F>,
  ): boolean {
    // When resync/subscribe recovery has entered request-scoped outbox, online
    // If flush reuses the same inFlight, the physical wire will rush out of the station before the ACK response.
    if (this.controlReservations.has(reservation)) return false;
    const sessionId = parseConversationTopic(reservation.frame.topic);
    const route = this.flushStates.get(
      subscriptionRouteKey(
        reservation.frame.topic,
        reservation.frame.subscriptionId,
        sessionId
          ? (this.publishers
              .get(sessionId)
              ?.connectionIdForSubscription(reservation.frame.subscriptionId) ?? "")
          : "",
      ),
    );
    if (
      sessionId &&
      route?.deliveryProfile === "continuous" &&
      reservation.deliveryKind === "online" &&
      reservation.frame.payload.kind === "deltas" &&
      this.localTtft.forSession(sessionId)
    ) {
      const rows = this.publishers.get(sessionId)?.getSnapshot().rows.window ?? [];
      const turns = new Set<string>();
      for (const delta of reservation.frame.payload.deltas) {
        if (delta.op === "row.appended" || delta.op === "row.upserted") turns.add(delta.row.turnId);
        else if (delta.op === "row.delta") {
          const row = rows.find((item) => item.rowId === delta.rowId);
          if (row) turns.add(row.turnId);
        }
      }
      const related = rows
        .filter((row) => row.kind === "turnHeader" && turns.has(row.turnId))
        .flatMap((header) =>
          header.kind === "turnHeader" && header.sourceCommandId
            ? [this.localTtft.forSession(sessionId, header.sourceCommandId)]
            : [],
        )
        .filter((facts) => facts !== undefined);
      const candidates = related.length ? related : [this.localTtft.forSession(sessionId)];
      const observations: import("@pixcode/shared").LocalTtftFacts[] = [];
      for (const facts of candidates) {
        if (!facts || observations.some((item) => item.observationId === facts.observationId))
          continue;
        const header = rows.find(
          (row) => row.kind === "turnHeader" && row.sourceCommandId === facts.commandId,
        );
        const observation = localTtftFactsSchema.safeParse({
          ...facts,
          ...(this.host.cliVersion ? { cliVersion: this.host.cliVersion } : {}),
          ...(header ? { productTurnId: header.turnId } : {}),
        });
        // The content before and after the conversion may be sent in the same batch; the original input carries the fact according to the actual row, and the latest queue item cannot be taken.
        if (observation.success) observations.push(observation.data);
      }
      if (observations.length) {
        (reservation.frame as ConversationTopicFrame).ttft = observations[0];
        if (observations.length > 1)
          (reservation.frame as ConversationTopicFrame).ttftRelated = observations.slice(1, 17);
      }
    }
    const wires = encodeReservedTopicFrame(reservation as TopicFrameReservation<RoutedTopicFrame>);
    for (const wire of wires) this.host.emitWireFrame(wire);
    return reservation.commit();
  }

  private subscribeDispatch<F extends RoutedTopicFrame>(
    ack: SubscribeAck,
    reservation: TopicFrameReservation<F> | null,
    afterCommit?: () => void,
  ): V4SubscribeDispatchResult<F> {
    const initialWires = reservation
      ? encodeReservedTopicFrame(reservation as TopicFrameReservation<RoutedTopicFrame>)
      : [];
    if (reservation) this.controlReservations.add(reservation);
    let afterCommitRan = false;
    return {
      ack,
      initialFrame: reservation?.frame ?? null,
      initialWires,
      commit: () => {
        if (!reservation) return true;
        this.controlReservations.delete(reservation);
        const committed = reservation.commit();
        if (committed && !afterCommitRan) {
          afterCommitRan = true;
          // When controlling reservation and waiting for ACK/outbox admission, there is a flush timer
          // May have been triggered and suppressed by the same inFlight. After committing, you must actively re-drive the publisher.
          // Otherwise, the delta accumulated during the period will not be visible until the next ingest/publish.
          afterCommit?.();
        }
        return committed;
      },
    };
  }
}

/** The host executor throws this error for unwired commands → ACK failed fault.notImplemented. */
export class V4CommandNotImplementedError extends Error {
  constructor(type: string) {
    super(`v4 command not implemented in M3: ${type}`);
    this.name = "V4CommandNotImplementedError";
  }
}

/**
 * Command handler's noop closing channel ("Same value switching ACK must be distinguishable"):
 * The handler determines that the command has nothing to do (such as switchModelConfig/switchCollaborationMode hits
 * Thrown when runtime current value), gateway is mapped to ACK status="noop" + reasonCode——
 * It must not be swallowed silently with accepted (no result), so that the client can distinguish between "it has taken effect" and "it is this value".
 */
export class V4CommandNoopError extends Error {
  constructor(
    readonly reasonCode: string,
    message?: string,
  ) {
    super(message ?? `v4 command is a no-op (${reasonCode})`);
    this.name = "V4CommandNoopError";
  }
}
