import { resolve } from "node:path";
import { SessionLifecycleError } from "../session-lifecycle/index.js";
import { closeSessionRuntime, getSessionLifecycle } from "./session-residency.js";
import { isReadonlyAgentSessionKind } from "@pixcode/shared";
import { readBackgroundBashOutputFromOwner } from "./background-work-owner.js";
// v4 gateway binder.
// Positioning: ConversationV4Gateway is a domain-independent channel runtime, this document binds it to the protocol server context:
// - frame egress = context.notify(stdio NDJSON notification, coexisting with the same pipe as the old session/event);
// - Command execution = V4CommandExecutor (pixcode-protocol-v4/commands/, native direct drive core);
//   20 Commands are all native, supports() misses (unknown command) → notImplemented.
// - Transition hooks (afterLegacyStateMutation/deleteSession/
//   createSessionRecord / child record registration / resumePersistedSession) inject the old implementation here,
//   Dead date = M5 Wave 2 (removed along with old protocol).
//
// No bridging: The dependency direction only allows old directory → v4 directory.
// This file is in the old directory, and it is legal to import v4 executor; reverse import of any module in this directory is prohibited in the v4 directory.
import {
  isConversationRealUserTurnStarter,
  parseRemoteWorkspaceIdentity,
  type PixCodeSessionContextUsage,
  type PixCodeWorkspaceRef,
} from "@pixcode/shared";
import { createExternalTurnFaultError, normalizeGenUiInput } from "@pixcode/core";
import {
  V4_NOTIFICATIONS,
  conversationInputIntentSchema,
  type AttachmentRef,
  type CommandEnvelope,
  type ConversationInputIntent,
  type ConversationSnapshot,
  type V4ConversationFileChangesResult,
  type V4ConversationFileRewindPreviewResult,
  type SessionSummary,
} from "@pixcode/shared/pixcode-protocol-v4";
import { V4CommandExecutor } from "../pixcode-protocol-v4/commands/executor.js";
import {
  V4QueueItemEditLockedError,
  V4QueuePromotionLeaseUnavailableError,
} from "../pixcode-protocol-v4/commands/handlers/queue.js";
import { V4CapabilityUnsupportedError } from "../pixcode-protocol-v4/commands/handlers/interaction-background.js";
import {
  buildColdFileChangeSummaries,
  readConversationFileChangesFromEvents,
} from "../pixcode-protocol-v4/cold-file-change-summaries.js";
import {
  loadPersistedConversationMaterialization,
  mergeColdConversationEvents,
} from "../pixcode-protocol-v4/cold-event-merge.js";
import { lookupGlobalCreateSessionCommand } from "../pixcode-protocol-v4/create-session-command-fact.js";
import type {
  V4CommandCoreHost,
  V4QueuedTurnExecution,
} from "../pixcode-protocol-v4/commands/types.js";
import type {
  ConversationRowTargetResolution,
  SessionUsageSeed,
} from "../pixcode-protocol-v4/product-projection.js";
import { PersistentCommandIndex } from "../pixcode-protocol-v4/persistent-command-index.js";
import { queueItemIdForCommand } from "../pixcode-protocol-v4/command-inbox.js";
import { resolveStableForkTargetFromTranscript } from "../pixcode-protocol-v4/stable-fork-target.js";
import { shouldAutoDrainV4QueueHead } from "../pixcode-protocol-v4/queue-auto-drain.js";
import { persistAssistantFeedback } from "../pixcode-protocol-v4/assistant-feedback-persistence.js";
import {
  persistHighspeedMetrics,
  persistHighspeedTiming,
} from "../pixcode-protocol-v4/highspeed-metrics-persistence.js";
import {
  TASK_LIST_SESSION_TYPES,
  isTaskListSessionType,
} from "../pixcode-protocol-v4/task-list-session-membership.js";
import {
  loadPersistentCommandFacts,
  savePersistentCommandFact,
} from "../pixcode-protocol-v4/persistent-command-facts.js";
import {
  ConversationV4Gateway,
  V4CommandNotImplementedError,
} from "../pixcode-protocol-v4/v4-gateway.js";
import {
  SESSION_ENTRY_TARGET_COMPLETION_VERIFICATION,
  SessionEventType,
  createEventId,
  createSessionId,
} from "@pixcode/contracts";
import type {
  CollaborationMode,
  DynamicWorkflowRunProgressPayload,
  EventId,
  ForkCommitBundle,
  GoalStatus,
  MessageId,
  MessageWithParts,
  SessionEvent,
  SessionEventStorePort,
  SessionId,
  SessionInfo,
  SessionStorePort,
  StableForkGoalBoundaryMetadata,
  TraceId,
  TurnId,
  WorkspaceId,
} from "@pixcode/contracts";
import { HYDRATION_TRACE_ID } from "../pixcode-protocol-v4/projection-state.js";
import { cloneModelSelection, derivedSessionModelSelection } from "./fork-model-selection.js";
import { resolveWorkspaceRefFromId } from "./mapper.js";
import { workspaceRefWithCwd } from "./workspace.js";
import { projectIdFromDirectory } from "../app/paths.js";
import { resolveWorkspaceHookTrustIdentityForWorkspace } from "@pixcode/adapters/config";
import { buildLiveWorkspaceConfigStateV4 } from "./v4-workspace-config.js";
import {
  hasSessionModelProvider,
  resolveSessionModelContextWindow,
} from "./workspace-model-runtime.js";
import {
  afterStateMutation,
  activateSessionRuntime,
  discardFailedSessionResume,
  createSessionRecordForV4,
  isLocalSessionDirectoryInWorkspace,
  listSessionSubagents,
  registerForkedSession,
  readSessionContextUsage,
} from "./server-operations.js";
import type {
  PixCodeProtocolAgentServerContext,
  PixCodeProtocolSessionRecord,
} from "./server-types.js";
import { createProtocolLogger } from "./server-types.js";

function normalizeStoredTitleSource(
  source: string | undefined,
): NonNullable<SessionSummary["titleSource"]> {
  if (source === "custom") return "custom";
  if (source === "default") return "default";
  return "generated";
}

function sessionUsageSeedFromRuntimeContextUsage(
  contextUsage: PixCodeSessionContextUsage | undefined,
  contextWindowOverride?: number,
): SessionUsageSeed | null {
  if (!contextUsage || contextUsage.used <= 0) {
    return null;
  }
  return {
    contextWindow: {
      usedTokens: contextUsage.used,
      maxTokens: contextWindowOverride ?? null,
      autoCompactThresholdTokens: null,
      ...(contextUsage.cache ? { cache: contextUsage.cache } : {}),
      ...(contextUsage.breakdown ? { breakdown: contextUsage.breakdown } : {}),
    },
  };
}

const STABLE_FORK_MODES = new Set<CollaborationMode>([
  "plan",
  "build",
  "edit",
  "yolo",
  "guarded",
  "auto",
]);

function stableForkMode(value: string, fallback: CollaborationMode): CollaborationMode {
  return STABLE_FORK_MODES.has(value as CollaborationMode)
    ? (value as CollaborationMode)
    : fallback;
}

async function readConversationFileChanges(
  record: PixCodeProtocolSessionRecord,
  sessionId: string,
  messageIds: readonly string[],
  targetTurnId?: TurnId | null,
): Promise<V4ConversationFileChangesResult> {
  const events = await record.eventStore.getEvents(sessionId as SessionId);
  return readConversationFileChangesFromEvents({
    events,
    messageIds,
    readArtifact: async (snapshotRef) =>
      (await record.app.readToolResultArtifact(snapshotRef)).content,
    ...(targetTurnId ? { targetTurnId } : {}),
  });
}

/**
 * During cold materialization, the workflow run of this session is played back from the journal into the `DynamicWorkflowRunProgress` session event.
 *
 *   - Only reseed the parent session that directly hits the record: fall back to the child session (actor) of the parent record via parentID
 *     transcript) is not supplemented - journal is created according to the parent session, and the projection of the child session should not grow beyond the run of the parent session;
 *   - The runId that has appeared in the memory event is handed over to the CLI for elimination (the run events run by this process are all in the memory store,
 *     Progress events do not have turnId and are not eliminated by turn-window), and are warm materialized so there is no duplication;
 *   - If the replay fails, only the log will be recorded, and the return will be empty: the observation surface will never allow the cold open to fail.
 *
 * Event id / traceId is a synthetic event according to transcript hydration; sequenceNumber is uniformly rearranged by cold merge.
 */
async function replayDynamicWorkflowRunEvents(
  context: PixCodeProtocolAgentServerContext,
  sessionId: string,
  record: PixCodeProtocolSessionRecord,
  memoryEvents: readonly SessionEvent[],
): Promise<SessionEvent[]> {
  if (context.sessions.get(sessionId) !== record) return [];
  const replay = record.app.replayDynamicWorkflowRuns;
  if (!replay) return [];
  const excludeRunIds = new Set<string>();
  for (const event of memoryEvents) {
    if (event.type !== SessionEventType.DynamicWorkflowRunProgress) continue;
    const runId = (event.payload as { runId?: unknown } | undefined)?.runId;
    if (typeof runId === "string") excludeRunIds.add(runId);
  }
  let payloads: DynamicWorkflowRunProgressPayload[];
  try {
    payloads = await replay({ excludeRunIds });
  } catch (error) {
    context.logger?.warn("v4 hydrate dynamic workflow replay failed", {
      error: error instanceof Error ? error.message : String(error),
      event: "pixcode_protocol.v4.hydrate_workflow_replay_failed",
      module: "bootstrap.pixcode_protocol",
      sessionId,
    });
    return [];
  }
  return payloads.map((payload, index) => ({
    id: `dwf-replay-${index + 1}` as EventId,
    sessionId: sessionId as SessionId,
    type: SessionEventType.DynamicWorkflowRunProgress,
    timestamp: new Date(0),
    traceId: HYDRATION_TRACE_ID as TraceId,
    sequenceNumber: 0,
    payload,
  }));
}

async function resolveConversationBackingRecord(
  context: PixCodeProtocolAgentServerContext,
  sessionId: string,
): Promise<PixCodeProtocolSessionRecord | undefined> {
  const direct = context.sessions.get(sessionId);
  if (direct) return direct;

  // The running subagent has an independent child event log, but no independent bootstrap record.
  // File summaries only need to share the event/artifact store, so the parent record is found by persisting parentID as
  // artifact reader, still explicitly uses childSessionId when reading events; cannot query for read-only cold resume
  // The second child runtime.
  const stored = await context.deps.sessionStore?.getSession(sessionId as SessionId);
  const parentSessionId = stored?.parentID ? String(stored.parentID) : null;
  return parentSessionId ? context.sessions.get(parentSessionId) : undefined;
}

async function previewConversationFileRewind(
  record: PixCodeProtocolSessionRecord,
  messageIds: readonly string[],
  targetTurnId?: TurnId | null,
): Promise<V4ConversationFileRewindPreviewResult> {
  return record.app.runtime.previewWorkspaceFileRewind({
    targetMessageIds: messageIds as MessageId[],
    ...(targetTurnId ? { targetTurnId } : {}),
  });
}

interface InputCommandForAdmission {
  inputOrigin?: "desktop" | "mobile";
  conversationQuotes?: import("@pixcode/contracts").TurnInputIntentMetadata["conversationQuotes"];
  botGroupSource?: ConversationInputIntent["botGroupSource"];
  kind: ConversationInputIntent["kind"];
  text: string;
  attachments: readonly AttachmentRef[];
  genUiContext?: ConversationInputIntent["genUiContext"];
  sharedContextRefs?: ConversationInputIntent["sharedContextRefs"];
  requestedDelivery?: ConversationInputIntent["delivery"]["requested"];
  admittedDelivery?: ConversationInputIntent["delivery"]["admitted"];
  fallbackReasonCode?: string;
  highspeed?: ConversationInputIntent["highspeed"];
  provenance?: ConversationInputIntent["provenance"];
}

type ResolveAdmissionRowTarget = (
  sessionId: string,
  target: { rowId: number; entityId: string },
  action: "editUserQuery" | "retryTurn",
) => ConversationRowTargetResolution | null;

function admissionAttachmentRefs(
  attachments: NonNullable<
    Extract<ConversationRowTargetResolution, { ok: true }>["editTarget"]
  >["intent"]["attachments"],
): AttachmentRef[] {
  return (
    attachments?.flatMap((attachment) =>
      attachment.ref
        ? [
            {
              // Retries/edits must retain the same attachment source as the original row, and fields cannot be re-enumerated to lose text material markers.
              ...attachment,
              ref: attachment.ref,
            },
          ]
        : [],
    ) ?? []
  );
}

/**
 * admission only persists commands that actually produce input. edit/retry cannot guess the intent from the payload;
 * The projection's canonical target must be reused and old sources folded into provenance.
 */
export function resolveInputCommandForAdmission(
  envelope: CommandEnvelope,
  admissionSessionId: string,
  resolveRowTarget: ResolveAdmissionRowTarget,
): InputCommandForAdmission | null {
  if (envelope.type === "createSession") {
    const firstInput = (
      envelope.payload as {
        firstInput?: { text: string; attachments?: AttachmentRef[] };
      }
    ).firstInput;
    return firstInput
      ? {
          kind: "sendText",
          text: firstInput.text,
          attachments: firstInput.attachments ?? [],
        }
      : null;
  }
  if (envelope.type === "createSelectionSideSession") {
    const firstInput = (
      envelope.payload as {
        firstInput?: { text: string };
      }
    ).firstInput;
    return firstInput
      ? {
          kind: "sendText",
          text: firstInput.text,
          attachments: [],
        }
      : null;
  }
  if (envelope.type === "sendText" || envelope.type === "sendGoalCommand") {
    const payload = envelope.payload as {
      text: string;
      attachments?: AttachmentRef[];
      context_refs?: ConversationInputIntent["sharedContextRefs"];
      genUiContext?: ConversationInputIntent["genUiContext"];
      highspeedMeta?: ConversationInputIntent["highspeed"];
      inputOrigin?: "desktop" | "mobile";
      conversationQuotes?: import("@pixcode/contracts").TurnInputIntentMetadata["conversationQuotes"];
      botGroupSource?: ConversationInputIntent["botGroupSource"];
    };
    return {
      kind: envelope.type,
      ...(envelope.type === "sendText"
        ? normalizeGenUiInput(payload.text, payload.genUiContext)
        : { text: payload.text }),
      attachments: payload.attachments ?? [],
      ...(payload.context_refs ? { sharedContextRefs: payload.context_refs } : {}),
      ...(payload.highspeedMeta ? { highspeed: payload.highspeedMeta } : {}),
      ...(payload.inputOrigin ? { inputOrigin: payload.inputOrigin } : {}),
      ...(payload.conversationQuotes ? { conversationQuotes: payload.conversationQuotes } : {}),
      ...(payload.botGroupSource ? { botGroupSource: payload.botGroupSource } : {}),
    };
  }
  if (envelope.type === "compact") {
    return { kind: "compact", text: "/compact", attachments: [] };
  }
  if (envelope.type !== "editUserQuery" && envelope.type !== "retryTurn") return null;
  if (!envelope.sessionId) return null;
  const payload = envelope.payload as {
    target: { rowId: number; entityId: string };
    newText?: string;
    conversationQuotes?: ConversationInputIntent["conversationQuotes"];
    attachments?: AttachmentRef[];
  };
  const resolution = resolveRowTarget(envelope.sessionId, payload.target, envelope.type);
  if (!resolution?.ok || !resolution.editTarget) return null;
  const canonical = resolution.editTarget;

  // The append-only branch cut will be submitted first, and no hidden child will be created for edit.
  const originalSourceCommandId =
    canonical.intent.provenance?.sourceCommandId ?? canonical.intent.sourceCommandId;
  return {
    kind: canonical.intent.kind,
    ...(canonical.intent.genUiContext !== undefined
      ? { genUiContext: canonical.intent.genUiContext }
      : {}),
    ...(canonical.intent.inputOrigin ? { inputOrigin: canonical.intent.inputOrigin } : {}),
    ...((payload.conversationQuotes ?? canonical.intent.conversationQuotes)
      ? { conversationQuotes: payload.conversationQuotes ?? canonical.intent.conversationQuotes }
      : {}),
    ...(canonical.intent.botGroupSource ? { botGroupSource: canonical.intent.botGroupSource } : {}),
    text:
      envelope.type === "editUserQuery"
        ? (payload.newText ?? canonical.intent.text)
        : canonical.intent.text,
    attachments:
      envelope.type === "editUserQuery" && payload.attachments
        ? payload.attachments
        : admissionAttachmentRefs(canonical.intent.attachments),
    ...(canonical.intent.requestedDelivery
      ? { requestedDelivery: canonical.intent.requestedDelivery }
      : {}),
    ...(canonical.intent.admittedDelivery
      ? { admittedDelivery: canonical.intent.admittedDelivery }
      : {}),
    ...(canonical.intent.fallbackReasonCode
      ? { fallbackReasonCode: canonical.intent.fallbackReasonCode }
      : {}),
    ...(originalSourceCommandId
      ? {
          provenance: canonical.intent.provenance ?? {
            sourceCommandId: originalSourceCommandId,
            ...(canonical.intent.queueItemId ? { queueItemId: canonical.intent.queueItemId } : {}),
            ...(canonical.intent.clientId ? { clientId: canonical.intent.clientId } : {}),
          },
        }
      : {}),
  };
}

export function isConversationInputAdmissionCommand(type: CommandEnvelope["type"]): boolean {
  return (
    type === "sendText" ||
    type === "sendGoalCommand" ||
    type === "compact" ||
    type === "editUserQuery" ||
    type === "retryTurn"
  );
}

function buildForkInitialInput(
  envelope: CommandEnvelope,
  childSessionId: string,
  admission: { admissionSeq: number; admittedAt: number; queueItemId: string },
  input: InputCommandForAdmission,
): ForkCommitBundle["initialInput"] {
  const requested = input.requestedDelivery ?? "startNow";
  const fallbackReasonCode = input.fallbackReasonCode;
  const admitted =
    input.admittedDelivery ??
    (fallbackReasonCode ? "queue" : requested === "auto" ? "startNow" : requested);
  const intent = conversationInputIntentSchema.parse({
    sourceCommandId: envelope.commandId,
    queueItemId: admission.queueItemId,
    clientId: envelope.clientId || "cli",
    kind: input.kind,
    ...(input.inputOrigin ? { inputOrigin: input.inputOrigin } : {}),
    ...(input.conversationQuotes ? { conversationQuotes: input.conversationQuotes } : {}),
    ...(input.botGroupSource ? { botGroupSource: input.botGroupSource } : {}),
    text: input.text,
    ...(input.genUiContext !== undefined ? { genUiContext: input.genUiContext } : {}),
    attachments: input.attachments,
    delivery: {
      requested,
      admitted,
      ...(fallbackReasonCode ? { fallbackReasonCode } : {}),
    },
    order: { admissionSeq: admission.admissionSeq },
    steer: fallbackReasonCode
      ? { state: "fellBack", reasonCode: fallbackReasonCode }
      : { state: "notRequested" },
    dispatch: { state: "admitted" },
    admittedAt: admission.admittedAt,
    ...(input.highspeed ? { highspeed: input.highspeed } : {}),
    ...(input.provenance ? { provenance: input.provenance } : {}),
  });
  return {
    id: admission.queueItemId,
    sessionID: childSessionId as SessionId,
    kind: intent.kind,
    delivery: intent.delivery.admitted,
    payload: {
      text: intent.text,
      conversationInputIntent: intent,
      attachments: intent.attachments,
      sourceCommandType: envelope.type,
    },
  };
}

async function recordForkStartFailureBestEffort(
  context: PixCodeProtocolAgentServerContext,
  sessionId: string,
  command: Pick<CommandEnvelope, "commandId">,
  error: unknown,
  details: { parentSessionId?: string; registrationRequired?: boolean } = {},
): Promise<void> {
  const store = context.deps.sessionStore;
  const record = context.sessions.get(sessionId);
  const now = Date.now();
  const message = error instanceof Error ? error.message : String(error);
  const warn = (stage: string, failure: unknown) => {
    try {
      context.logger?.warn("fork child post-commit failure recording degraded", {
        commandId: command.commandId,
        error: failure instanceof Error ? failure.message : String(failure),
        forkedSessionId: sessionId,
        parentSessionId: details.parentSessionId,
        stage,
      });
    } catch {
      // Log sink failures are also post-commit; durable child/fact must not be reversed as a result.
    }
  };

  try {
    await store?.settleSessionInput?.({
      id: queueItemIdForCommand(command.commandId),
      sessionID: sessionId as SessionId,
      status: "failed",
      reason: "fault.command.childStartFailed",
    });
  } catch (failure) {
    warn("ledger", failure);
  }
  try {
    await store?.saveSessionEntry?.({
      id: `v4_fork_start_failure:${command.commandId}`,
      sessionID: sessionId as SessionId,
      type: "v4/fork_start_failure",
      time: { created: now, updated: now },
      data: {
        commandId: command.commandId,
        forkedSessionId: sessionId,
        parentSessionId: details.parentSessionId,
        ...(details.registrationRequired ? { registrationRequired: true } : {}),
        retryable: true,
        status: "failed",
        reasonCode: "fault.command.childStartFailed",
        message,
      },
    });
  } catch (failure) {
    warn("entry", failure);
  }
  if (!record) return;
  try {
    const event: SessionEvent = {
      id: createEventId(),
      sessionId: sessionId as SessionId,
      type: SessionEventType.TurnError,
      timestamp: new Date(now),
      traceId: record.traceContext.traceId,
      sequenceNumber: (await record.eventStore.getLatestSequenceNumber(sessionId as SessionId)) + 1,
      payload: {
        inputId: command.commandId,
        turnPhase: "fork_child_start",
        error: {
          type: "fault.command.childStartFailed",
          message,
          retryable: true,
        },
      },
    };
    const persisted = await record.eventStore.append(event);
    context.v4Gateway?.ingest(sessionId, persisted);
  } catch (failure) {
    warn("event", failure);
  }
}

/**
 * Fork bundle commit is command PONR; subsequent catalog/model/resume/snapshot only restores runtime reachability.
 * Failure in this phase must leave a retryable fact and warning, but durable accepted child cannot be reversed into failed.
 */
export async function registerCommittedForkBestEffort(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
  fork: Parameters<typeof registerForkedSession>[2],
  options: Parameters<typeof registerForkedSession>[3] & { commandId: string },
  register: typeof registerForkedSession = registerForkedSession,
): Promise<void> {
  const { commandId, ...registrationOptions } = options;
  try {
    await register(context, record, fork, registrationOptions);
  } catch (error) {
    const forkedSessionId = String(fork.forkedSessionId);
    const parentSessionId = String(fork.parentSessionId ?? record.app.sessionId);
    await recordForkStartFailureBestEffort(context, forkedSessionId, { commandId }, error, {
      parentSessionId,
      registrationRequired: true,
    });
    try {
      context.logger?.warn("fork child registration failed after durable commit", {
        commandId,
        error: error instanceof Error ? error.message : String(error),
        forkedSessionId,
        parentSessionId,
        retryable: true,
      });
    } catch {
      // The logger's own exception used to bubble up across the PONR, causing the gateway error to settle as failed.
    }
  }
}

/** Turn a narrowed context required for time-consuming persistence of final states; structured types are guaranteed to be compatible with the full server context. */
export interface HighspeedTurnTerminalPersistenceContext {
  sessions: Map<
    string,
    { eventStore: SessionEventStorePort; traceContext: { traceId: string | number } }
  >;
  deps: { sessionStore?: SessionStorePort };
  v4Gateway?: { ingest(sessionId: string, event: SessionEvent): unknown };
  logger?: { warn(message: string, data?: Record<string, unknown>): void };
}

/**
 * turn final state hook: split the actual time accumulated by the projection into metadata.highspeed of transcript.
 * Bug root cause (2026-08-31 Audit #1): This hook is triggered by gateway for all TurnComplete/TurnError,
 * And the projection also writes modelDurationMs/toolDurationMs for ordinary turns. The original "double undefined is returned"
 * The guard will never take effect - every ordinary turn final state will first do a full sessionStore.messages() scan,
 * Finally, due to missing metadata.highspeed, the long session hot path bears O(N) I/O in vain.
 * The userInput row has its own persistent highspeed identity. Press it to short-circuit before entering the scan.
 */
export function persistHighspeedTimingOnTurnTerminal(
  context: HighspeedTurnTerminalPersistenceContext,
  sessionId: string,
  event: SessionEvent,
  snapshot: ConversationSnapshot,
): void {
  const record = context.sessions.get(sessionId);
  const sessionStore = context.deps.sessionStore;
  const payload = event.payload as { inputId?: unknown; duration?: unknown };
  const inputId = typeof payload.inputId === "string" ? payload.inputId : undefined;
  const header = snapshot.rows.window
    .filter(
      (row): row is Extract<(typeof snapshot.rows.window)[number], { kind: "turnHeader" }> =>
        row.kind === "turnHeader" &&
        (inputId === undefined
          ? row.turnId === String(event.turnId)
          : row.sourceCommandId === inputId),
    )
    .at(-1);
  if (!record || !sessionStore || !header?.sourceCommandId) return;
  const user = snapshot.rows.window.find(
    (row) => row.kind === "userInput" && row.sourceCommandId === header.sourceCommandId,
  );
  if (!user || user.kind !== "userInput") return;
  if (!user.highspeed) return;
  if (header.modelDurationMs === undefined && header.toolDurationMs === undefined) {
    return;
  }
  void persistHighspeedTiming({
    sessionStore,
    eventStore: record.eventStore,
    sessionId,
    sourceCommandId: header.sourceCommandId,
    timing: {
      modelDurationMs: header.modelDurationMs ?? 0,
      toolDurationMs: header.toolDurationMs ?? 0,
      otherDurationMs: header.otherDurationMs ?? 0,
    },
    ...(header.outputTokens !== undefined ? { outputTokens: header.outputTokens } : {}),
    ...(header.activeMs !== undefined ? { durationMs: header.activeMs } : {}),
    // fallbackAt only exists in live projection: the final state is written to transcript, HighspeedMetricsUpdated and cold
    // hydration will not throw it away (spec §5).
    ...(user.highspeed.fallbackAt !== undefined ? { fallbackAt: user.highspeed.fallbackAt } : {}),
    ...(user.highspeed.fallbackReason !== undefined
      ? { fallbackReason: user.highspeed.fallbackReason }
      : {}),
    traceId: String(record.traceContext.traceId),
    onPersistedEvent: (persisted) => context.v4Gateway?.ingest(sessionId, persisted),
    onLiveProjectionError: (error) =>
      context.logger?.warn("v4 highspeed timing live projection failed", {
        error: error instanceof Error ? error.message : String(error),
        sessionId,
      }),
  }).catch((error) => {
    context.logger?.warn("v4 highspeed timing persistence failed", {
      error: error instanceof Error ? error.message : String(error),
      sessionId,
    });
  });
}

export function createConversationV4Gateway(
  context: PixCodeProtocolAgentServerContext,
): ConversationV4Gateway {
  const log = createProtocolLogger(context.deps)?.child({
    module: "bootstrap.pixcode_protocol_v4_gateway",
  });
  const persistentCommands = new PersistentCommandIndex({
    loadSession: async (sessionId) => {
      const live = context.sessions.get(sessionId);
      const stored = await context.deps.sessionStore?.getSession(sessionId as SessionId);
      if (!live && !stored) return null;
      const workspacePath = live?.workspace.workspacePath ?? stored?.directory;
      if (!workspacePath) return null;
      const workspaceIdentity = live?.workspace.workspaceIdentity ?? stored?.workspaceID;
      const facts = context.deps.sessionStore
        ? await loadPersistentCommandFacts(context.deps.sessionStore, sessionId as SessionId, {
            discardAdmittedOnLoad: !live,
          })
        : undefined;
      return {
        workspacePath,
        ...(workspaceIdentity ? { workspaceIdentity: String(workspaceIdentity) } : {}),
        ...(facts ? { facts } : {}),
      };
    },
  });
  let nativeExecutor: V4CommandExecutor;
  const autoDrainRetryTimers = new Map<string, ReturnType<typeof setTimeout>>();
  // Highspeed execution material contains temporary credentials: only press session/sourceCommandId to reside in memory and never enter
  // TurnSteerQueued, snapshot or transcript. When the CLI is missing after restarting, the queue promotion will automatically return to the original model.
  const queuedTurnExecutions = new Map<string, Map<string, V4QueuedTurnExecution>>();
  const autoDrainV4QueueIfReady = async (record: PixCodeProtocolSessionRecord): Promise<void> => {
    const head = context.v4Gateway?.getQueueHead(record.app.sessionId);
    if (!head) {
      // The outer recovery FIFO has been consumed to empty; the guide is still only consumed within the core tool-batch boundary.
      record.app.completeExternalQueueDrain();
      return;
    }
    // Team leader freeze (composer editing state): Stop without retrying; unlocking or editing submission will trigger this function again.
    if (head.editLocked) return;
    const coreForegroundBusy = record.app.runtime.getActiveForegroundExecutionId() !== undefined;
    if (
      head.autoDrain &&
      head.dispatchState === "queued" &&
      (record.activeAbortController !== undefined || coreForegroundBusy)
    ) {
      // Bootstrap controller does not override model-only notification; old auto-drain
      // Only the outer lock is looked at, so the "consume after idle" error is executed as a preemption. Don't touch reservation when busy.
      scheduleAutoDrainRetry(record);
      return;
    }
    let targetStatus: GoalStatus | null = null;
    if (head.autoDrain && head.dispatchState === "queued" && !record.activeAbortController) {
      try {
        targetStatus = (await record.app.readTarget())?.status ?? null;
      } catch (error) {
        // When the target fails to read, it will be treated as "unknown and incomplete"; direct promotion will make
        // Ordinary queue escapes when the persistent final state of goal verification has not yet been verified.
        context.logger?.warn("v4 auto-drain held because target state could not be read", {
          error: error instanceof Error ? error.message : String(error),
          queueItemId: head.queueItemId,
          sessionId: record.app.sessionId,
        });
        return;
      }
    }
    if (
      !shouldAutoDrainV4QueueHead({
        autoDrain: head.autoDrain,
        dispatchState: head.dispatchState,
        editLocked: head.editLocked,
        sessionBusy: Boolean(record.activeAbortController) || coreForegroundBusy,
        targetStatus,
      })
    ) {
      return;
    }
    // After the pause queue resumes, the old item only exists in the projection and not in the new activeTurn memory; normal text must also
    // Like typed /goal, /compact, go to the head of the fully projected queue to prevent new input from crossing the old pause item.
    try {
      await nativeExecutor.execute(
        {
          baseRevision: 0,
          clientId: "v4-auto-drain",
          commandId: `auto-${head.kind}-${Date.now()}-${head.queueItemId}`,
          issuedAt: Date.now(),
          payload: { queueItemId: head.queueItemId },
          sessionId: record.app.sessionId,
          type: "sendQueuedNow",
        },
        undefined,
        { autoDrainPromotion: true },
      );
    } catch (error) {
      if (error instanceof V4QueuePromotionLeaseUnavailableError) {
        // New notifications may be added to the queue between precheck and handler; idle-only is the final atomic criterion.
        scheduleAutoDrainRetry(record);
        return;
      }
      if (error instanceof V4QueueItemEditLockedError) {
        // The head of the queue is frozen after precheck: This is because the user is editing, not because the promotion failed, and the queue cannot be changed to pause.
        return;
      }
      // If the automatic promotion fails, the FIFO barrier cannot be crossed; pause again and retain the original item, allowing the user to try again.
      await record.app.setQueueAutoDrain(false);
      context.logger?.warn("v4 auto-drain failed and queue was paused", {
        error: error instanceof Error ? error.message : String(error),
        queueItemId: head.queueItemId,
        sessionId: record.app.sessionId,
      });
    }
  };
  const scheduleAutoDrainRetry = (record: PixCodeProtocolSessionRecord): void => {
    const sessionId = record.app.sessionId;
    if (autoDrainRetryTimers.has(sessionId)) return;
    const timer = setTimeout(() => {
      autoDrainRetryTimers.delete(sessionId);
      if (context.sessions.get(sessionId) !== record) return;
      void autoDrainV4QueueIfReady(record).catch((error: unknown) => {
        context.logger?.warn("v4 auto-drain idle reevaluation failed", {
          error: error instanceof Error ? error.message : String(error),
          sessionId,
        });
      });
    }, 100);
    timer.unref?.();
    autoDrainRetryTimers.set(sessionId, timer);
  };
  const coreHost: V4CommandCoreHost = {
    // Reference to the same registry object: view is a structured narrow view of the old record, and field changes are visible in both directions.
    getRecord: (sessionId) => context.sessions.get(sessionId),
    // The same registration table instance: broker (old directory) registers reverse request deferred,
    // The v4 resolveInteraction handler delivers the response through this (v4 native infrastructure, not transition hook).
    interactions: context.v4Interactions,
    logger: {
      info: (message, fields) => context.logger?.info(message, fields),
      warn: (message, fields) => context.logger?.warn(message, fields),
    },
    // v4 native capability (non-transition hook): sendQueuedNow must read the complete intent in the v4 projection.
    // When the command is executed, context.v4Gateway has been injected by the server (createConversationV4Gateway
    // Return value backfill), lazy access here avoids self-reference during construction.
    getQueueItem: (sessionId, queueItemId) =>
      context.v4Gateway?.getQueueItem(sessionId, queueItemId) ?? null,
    isQueueHeadEditLocked: (sessionId) =>
      context.v4Gateway?.getQueueHead(sessionId)?.editLocked === true,
    hasQueueItemKind: (sessionId, kind) =>
      context.v4Gateway?.hasQueueItemKind(sessionId, kind) ?? false,
    hasQueuedDelivery: (sessionId, delivery) =>
      context.v4Gateway?.hasQueuedDelivery(sessionId, delivery) ?? false,
    getQueueLength: (sessionId) => context.v4Gateway?.getQueueLength(sessionId) ?? 0,
    retainQueuedTurnExecution: (sessionId, sourceCommandId, execution) => {
      const sessionExecutions = queuedTurnExecutions.get(sessionId) ?? new Map();
      sessionExecutions.set(sourceCommandId, execution);
      queuedTurnExecutions.set(sessionId, sessionExecutions);
    },
    readQueuedTurnExecution: (sessionId, sourceCommandId) =>
      queuedTurnExecutions.get(sessionId)?.get(sourceCommandId),
    deleteQueuedTurnExecution: (sessionId, sourceCommandId) => {
      const sessionExecutions = queuedTurnExecutions.get(sessionId);
      sessionExecutions?.delete(sourceCommandId);
      if (sessionExecutions?.size === 0) queuedTurnExecutions.delete(sessionId);
    },
    clearQueuedTurnExecutions: (sessionId) => {
      queuedTurnExecutions.delete(sessionId);
    },
    waitForProjectionEventCommit: (sessionId, eventId, options) => {
      const gateway = context.v4Gateway;
      if (!gateway) {
        return Promise.reject(new Error("v4 gateway unavailable for projection commit wait"));
      }
      return gateway.waitForProjectionEventCommit(sessionId, eventId, options);
    },
    admitInputCommand: async (envelope, sessionId, admission) => {
      if (!context.deps.sessionStore?.saveSessionInput) return null;
      const input = resolveInputCommandForAdmission(
        envelope,
        sessionId,
        (sourceSessionId, target, action) =>
          context.v4Gateway?.resolveRowActionTarget(sourceSessionId, target, action) ?? null,
      );
      if (!input) return null;
      const kind = input.kind;
      const record = context.sessions.get(sessionId);
      if (record?.persistence === "deferred") {
        // session_input has session foreign key; draft will not be persisted until startPromptTurn background stage.
        // If you write the ledger first, FK will fail directly, and there will still be no authoritative record before accepted. Therefore admission
        // First go to the unified initial persistence boundary of the runtime, then drop the ledger, and then the handler is only responsible for execution.
        await record.app.runtime.ensureSessionPersistedForExternalActivity(input.text ?? "", {
          traceContext: record.traceContext,
        });
        record.persistence = "immediate";
      }
      const routingMode = context.v4Gateway?.getInputRoutingMode(sessionId) ?? null;
      // This is the "estimated delivery boundary" of the ledger before execution; TurnSteerQueued will use the actual delivery/fallback reason
      // Idempotent updates to the same record. startNow cannot be disguised as a queue, otherwise the diagnostic facts of restart discarded will be distorted.
      const requestedDelivery =
        input.requestedDelivery ??
        (kind === "compact" && routingMode !== null && routingMode !== "startNow"
          ? "queue"
          : routingMode === "enqueue"
            ? "queue"
            : routingMode === "guide" && kind === "sendText"
              ? "guide"
              : "startNow");
      const attachmentRefs = input.attachments;
      const fallbackReasonCode =
        input.fallbackReasonCode ??
        (requestedDelivery === "guide" && attachmentRefs.length > 0
          ? "guide.attachmentsUnsupported"
          : undefined);
      const admittedDelivery =
        input.admittedDelivery ??
        (fallbackReasonCode
          ? "queue"
          : requestedDelivery === "auto"
            ? "startNow"
            : requestedDelivery);
      const conversationInputIntent = conversationInputIntentSchema.parse({
        ...(input.inputOrigin ? { inputOrigin: input.inputOrigin } : {}),
        ...(input.conversationQuotes ? { conversationQuotes: input.conversationQuotes } : {}),
        ...(input.botGroupSource ? { botGroupSource: input.botGroupSource } : {}),
        sourceCommandId: envelope.commandId,
        queueItemId: admission.queueItemId,
        clientId: envelope.clientId || "cli",
        kind,
        text: input.text ?? "",
        ...(input.genUiContext !== undefined ? { genUiContext: input.genUiContext } : {}),
        attachments: attachmentRefs,
        ...(input.sharedContextRefs ? { sharedContextRefs: input.sharedContextRefs } : {}),
        delivery: {
          requested: requestedDelivery,
          admitted: admittedDelivery,
          ...(fallbackReasonCode ? { fallbackReasonCode } : {}),
        },
        order: { admissionSeq: admission.admissionSeq },
        steer: fallbackReasonCode
          ? { state: "fellBack", reasonCode: fallbackReasonCode }
          : requestedDelivery === "guide"
            ? { state: "submitting" }
            : { state: "notRequested" },
        dispatch: { state: "admitted" },
        admittedAt: admission.admittedAt,
        ...(input.highspeed ? { highspeed: input.highspeed } : {}),
        ...(input.provenance ? { provenance: input.provenance } : {}),
      });
      await context.deps.sessionStore.saveSessionInput({
        id: admission.queueItemId,
        sessionID: sessionId as SessionId,
        kind,
        delivery: conversationInputIntent.delivery.admitted,
        payload: {
          text: conversationInputIntent.text,
          intent: {
            sourceCommandId: conversationInputIntent.sourceCommandId,
            queueItemId: conversationInputIntent.queueItemId,
            clientId: conversationInputIntent.clientId,
            kind: conversationInputIntent.kind,
            admissionSeq: admission.admissionSeq,
            admittedAt: admission.admittedAt,
            requestedDelivery: conversationInputIntent.delivery.requested,
            admittedDelivery: conversationInputIntent.delivery.admitted,
            ...(fallbackReasonCode ? { fallbackReasonCode } : {}),
            attachmentRefs,
            ...(conversationInputIntent.genUiContext !== undefined
              ? { genUiContext: conversationInputIntent.genUiContext }
              : {}),
            ...(conversationInputIntent.sharedContextRefs
              ? { sharedContextRefs: conversationInputIntent.sharedContextRefs }
              : {}),
          },
          conversationInputIntent,
          attachments: attachmentRefs,
          ...(conversationInputIntent.sharedContextRefs
            ? { sharedContextRefs: conversationInputIntent.sharedContextRefs }
            : {}),
          sourceCommandType: envelope.type,
        },
      });
      if (
        conversationInputIntent.sharedContextRefs?.length &&
        conversationInputIntent.delivery.admitted !== "startNow"
      ) {
        const reference = conversationInputIntent.sharedContextRefs[0]!;
        const reserved = await context.deps.sessionStore.transitionSharedContextImport?.({
          sessionID: sessionId as SessionId,
          contextId: reference.context_id,
          expectedStatus: "pending",
          status: "reserved",
          sourceId: admission.queueItemId,
        });
        if (!reserved) {
          await context.deps.sessionStore.settleSessionInput?.({
            id: admission.queueItemId,
            sessionID: sessionId as SessionId,
            status: "failed",
            reason: "shared_context_not_attachable",
          });
          throw new Error("fault.command.sharedContextNotAttachable");
        }
        const entry = (
          await context.deps.sessionStore.sessionEntries?.({
            sessionID: sessionId as SessionId,
            type: "v4/shared_context_import",
          })
        )?.find((candidate) => {
          const data = candidate.data;
          return Boolean(
            data &&
            typeof data === "object" &&
            !Array.isArray(data) &&
            (data as Record<string, unknown>).contextId === reference.context_id,
          );
        });
        const data = entry?.data;
        const session = await context.deps.sessionStore.getSession(sessionId as SessionId);
        if (
          data &&
          typeof data === "object" &&
          !Array.isArray(data) &&
          typeof (data as Record<string, unknown>).shareUrl === "string" &&
          session?.title
        ) {
          context.v4Gateway?.updateSharedContextImport(sessionId, {
            contextId: reference.context_id,
            title: session.title,
            shareUrl: String((data as Record<string, unknown>).shareUrl),
            status: "reserved",
          });
        }
      }
      // There is no current fact between durable acceptance and TurnStarted, and wait will misjudge the accepted input as unknown.
      // It must be released before calling Core; supplementary writing after ACK will compete with fast completion, resulting in permanent pending.
      context.v4Gateway?.admitPendingInput(sessionId, envelope, admission.admittedAt);
      return conversationInputIntent;
    },
    cancelInputCommand: async (sessionId, queueItemId, reason) => {
      const input = await context.deps.sessionStore?.getSessionInputById?.(queueItemId);
      await context.deps.sessionStore?.settleSessionInput?.({
        id: queueItemId,
        sessionID: sessionId as SessionId,
        status: "cancelled",
        reason,
      });
      const intent =
        input?.sessionID === sessionId
          ? conversationInputIntentSchema.safeParse(input.payload.conversationInputIntent)
          : undefined;
      if (intent?.success)
        context.v4Gateway?.cancelPendingInput(sessionId, intent.data.sourceCommandId);
      const store = context.deps.sessionStore;
      const entries = await store?.sessionEntries?.({
        sessionID: sessionId as SessionId,
        type: "v4/shared_context_import",
      });
      const reserved = entries?.find((entry) => {
        const data = entry.data;
        return Boolean(
          data &&
          typeof data === "object" &&
          !Array.isArray(data) &&
          (data as Record<string, unknown>).status === "reserved" &&
          (data as Record<string, unknown>).sourceId === queueItemId,
        );
      });
      const contextId =
        reserved?.data && typeof reserved.data === "object"
          ? (reserved.data as Record<string, unknown>).contextId
          : undefined;
      if (typeof contextId === "string") {
        await store?.transitionSharedContextImport?.({
          sessionID: sessionId as SessionId,
          contextId,
          expectedStatus: "reserved",
          status: "pending",
          sourceId: queueItemId,
        });
      }
    },
    discardSharedContext: async (sessionId, contextId) => {
      const store = context.deps.sessionStore;
      if (!store?.transitionSharedContextImport) return false;
      const updated = await store.transitionSharedContextImport({
        sessionID: sessionId as SessionId,
        contextId,
        expectedStatus: "pending",
        status: "discarded",
      });
      if (updated) {
        const entry = (
          await store.sessionEntries?.({
            sessionID: sessionId as SessionId,
            type: "v4/shared_context_import",
          })
        )?.find((candidate) => {
          const data = candidate.data;
          return Boolean(
            data &&
            typeof data === "object" &&
            !Array.isArray(data) &&
            (data as Record<string, unknown>).contextId === contextId,
          );
        });
        const data = entry?.data;
        const session = await store.getSession(sessionId as SessionId);
        if (
          data &&
          typeof data === "object" &&
          !Array.isArray(data) &&
          typeof (data as Record<string, unknown>).shareUrl === "string" &&
          typeof (data as Record<string, unknown>).contextId === "string" &&
          session?.title
        ) {
          context.v4Gateway?.updateSharedContextImport(sessionId, {
            contextId: String((data as Record<string, unknown>).contextId),
            title: session.title,
            shareUrl: String((data as Record<string, unknown>).shareUrl),
            status: "discarded",
          });
        }
      }
      return updated;
    },
    recordPersistentCommandFact: async (sessionId, source, ack, metadata) => {
      const store = context.deps.sessionStore;
      const live = context.sessions.get(sessionId);
      const stored = await store?.getSession(sessionId as SessionId);
      if (!store || (!live && !stored)) {
        throw new Error("fault.command.persistentFactSessionNotFound");
      }
      await savePersistentCommandFact(store, sessionId as SessionId, source, ack, metadata);
      const workspacePath = live?.workspace.workspacePath ?? stored?.directory;
      if (!workspacePath) throw new Error("fault.command.persistentFactWorkspaceMissing");
      const workspaceIdentity = live?.workspace.workspaceIdentity ?? stored?.workspaceID;
      await persistentCommands.record(
        {
          workspacePath,
          ...(workspaceIdentity ? { workspaceIdentity: String(workspaceIdentity) } : {}),
        },
        sessionId,
        source,
        ack,
      );
    },
    // held choice ruling (heldQueueInputRequiresChoice): Read projection inputRouting.mode .
    getInputRoutingMode: (sessionId) => context.v4Gateway?.getInputRoutingMode(sessionId) ?? null,
    // rowId→messageId translation surface (positioning decision of fork/edit/retry, data source = v4 projection):
    // Lazy walking of the gateway's projection lookup table.
    getMessageIdForRow: (sessionId, rowId) =>
      context.v4Gateway?.getMessageIdForRow(sessionId, rowId) ?? null,
    resolveRowActionTarget: (sessionId, target, action) =>
      context.v4Gateway?.resolveRowActionTarget(sessionId, target, action) ?? null,
    getMessageIdsForTurnRow: (sessionId, rowId) =>
      context.v4Gateway?.getMessageIdsForTurnRow(sessionId, rowId) ?? [],
    isLatestAssistantSegmentRow: (sessionId, rowId) =>
      context.v4Gateway?.isLatestAssistantSegmentRow(sessionId, rowId) ?? null,
    resolveStableForkTarget: async (sessionId, rowId) => {
      const candidate = context.v4Gateway?.resolveStableForkCandidate(sessionId, rowId) ?? null;
      if (!candidate) return { ok: false, reasonCode: "guard.forkTargetAmbiguous" };
      if (!candidate.ok) return candidate;
      const store = context.deps.sessionStore;
      if (!store) return { ok: false, reasonCode: "guard.forkTargetAmbiguous" };
      const messages = await store.messages({ sessionID: sessionId as SessionId });
      return await resolveStableForkTargetFromTranscript({
        candidate: candidate.candidate,
        messages,
        store,
      });
    },
    isLatestRetryAssistantRow: (sessionId, rowId) =>
      context.v4Gateway?.isLatestRetryAssistantRow(sessionId, rowId) ?? null,
    isLatestEditableUserRow: (sessionId, rowId) =>
      context.v4Gateway?.isLatestEditableUserRow(sessionId, rowId) ?? null,
    getTurnIdForRow: (sessionId, rowId) =>
      context.v4Gateway?.getTurnIdForRow(sessionId, rowId) ?? null,
    // restoreWarning timing self-healing probe: App's model view comes directly from the process Registry.
    hasUsableRuntimeModelTarget: (record) => record.app.listModels().length > 0,
    getTurnRewindAnchor: (sessionId, rowId) =>
      context.v4Gateway?.getTurnRewindAnchor(sessionId, rowId) ?? null,
    resolveUserMessageIdForRow: async (sessionId, rowId) => {
      const turnId = context.v4Gateway?.getTurnIdForRow(sessionId, rowId) ?? null;
      const sessionStore = context.deps.sessionStore;
      if (!turnId || !sessionStore) return null;
      const messages = await sessionStore.messages({
        sessionID: sessionId as SessionId,
      });
      const user = messages
        .filter(
          (message) =>
            message.info.role === "user" &&
            String(message.info.anchor?.turnId ?? "") === turnId &&
            isConversationRealUserTurnStarter(message),
        )
        .at(-1);
      return user ? String(user.info.id) : null;
    },
    // retryTurn Original prompt parsing: assistant messageId → parentID (user message) → text.
    // Data source = core sessionStore (transcript authority); implement binder only because of deps injection point
    // On the host (held natively with host). Returns null if not found → handler only truncates and does not resend.
    resolveTurnUserPrompt: async (sessionId, assistantMessageId) => {
      const sessionStore = context.deps.sessionStore;
      if (!sessionStore) return null;
      const messages = await sessionStore.messages({
        sessionID: sessionId as SessionId,
      });
      const assistantInfo = messages.find(
        (message) => message.info.id === assistantMessageId,
      )?.info;
      if (assistantInfo?.role !== "assistant") return null;
      const user = messages.find((message) => message.info.id === assistantInfo.parentID);
      if (!user || user.info.role !== "user") return null;
      const text = user.parts
        .filter(
          (part): part is Extract<(typeof user.parts)[number], { type: "text" }> =>
            part.type === "text" && part.ignored !== true,
        )
        .map((part) => part.text)
        .join("");
      return text.length > 0 ? text : null;
    },
    setAssistantFeedback: async (sessionId, input) => {
      const record = context.sessions.get(sessionId);
      const sessionStore = context.deps.sessionStore;
      if (!record || !sessionStore) throw new Error("proto.sessionNotFound");
      // Reason: The feedback must be dropped first, and the CLI can be restored from cold hydration after restarting;
      // The eventStore/projection is then advanced, and failed retries can still be filled idempotently from the same persistent fact.
      await persistAssistantFeedback({
        sessionStore,
        eventStore: record.eventStore,
        sessionId,
        messageId: input.messageId,
        entityId: input.entityId,
        feedback: input.feedback,
        traceId: String(record.traceContext.traceId),
        onPersistedEvent: (persisted) => context.v4Gateway?.ingest(sessionId, persisted),
        onLiveProjectionError: (error) =>
          context.logger?.warn("v4 assistant feedback live projection failed", {
            error: error instanceof Error ? error.message : String(error),
            sessionId,
          }),
      });
    },
    setHighspeedMetrics: async (sessionId, input) => {
      const record = context.sessions.get(sessionId);
      const sessionStore = context.deps.sessionStore;
      if (!record || !sessionStore) throw new Error("proto.sessionNotFound");
      await persistHighspeedMetrics({
        sessionStore,
        eventStore: record.eventStore,
        sessionId,
        messageId: input.messageId,
        entityId: input.entityId,
        metrics: input.metrics,
        traceId: String(record.traceContext.traceId),
        onPersistedEvent: (persisted) => context.v4Gateway?.ingest(sessionId, persisted),
        onLiveProjectionError: (error) =>
          context.logger?.warn("v4 highspeed metrics live projection failed", {
            error: error instanceof Error ? error.message : String(error),
            sessionId,
          }),
      });
    },
    // ── Transition hook (death period = M5 wave 2)──────────────────────────────
    // Before cutting the model, confirm that the target Provider already exists in the current Environment Registry. Ordinary model commands only submit
    // Selection; Provider facts are always interpreted by the Worker's own Registry.
    ensureProviderAvailable: async (sessionId, providerId) => {
      const record = context.sessions.get(sessionId);
      if (!record) return { available: false, reason: "session_not_found" };
      if (!hasSessionModelProvider(context, record, providerId)) {
        return { available: false, reason: "provider_not_in_registry" };
      }
      return { available: true };
    },
    afterLegacyStateMutation: async (record, reason) => {
      await afterStateMutation(context, record as PixCodeProtocolSessionRecord, reason);
      await autoDrainV4QueueIfReady(record as PixCodeProtocolSessionRecord);
    },
    // The execution side of deleteSession: the CLI first persists the soft deletion fact, and then inlines the old closeSession op.
    // Release the running instance in 4 steps (no importing the old op; it will be collected after the wave 2 session registry is returned to v4).
    deleteSession: async (sessionId) => {
      if (!context.deps.sessionStore?.softDeleteSession)
        throw new Error("Session soft deletion is unavailable");
      await context.deps.sessionStore.softDeleteSession(sessionId as SessionId);
      const record = context.sessions.get(sessionId);
      if (!record) {
        // The existence of the handler has been verified; only concurrency race conditions are covered here (duplicate deletion is idempotent and successful).
        return;
      }
      await closeSessionRuntime(context, sessionId, true);
      queuedTurnExecutions.delete(sessionId);
    },
    // The execution side of createSession: record creation/event wiring/catalog synchronization/failure self-cleaning are all in the old
    // In createSession op (the recycling order of semi-initialized records has been fixed with bugs and will not be implemented repeatedly).
    // Semantic decisions (draft persistence / firstInput take native prompt turn) are in the native handler.
    createSessionRecord: async ({
      sessionId,
      additionalDirectories,
      workspaceId,
      cwd,
      mcpServers,
      offPeakToolEnabled,
      dynamicWorkflowEnabled,
      dynamicWorkflowMode,
      permissionScope,
    }) => {
      if (permissionScope && !context.deps.sessionStore)
        throw new Error("Group task permission scope requires persistence");
      // workspaceId double form (Workspace Identity constraint):
      // - local workspace = workspacePath (identity default fallback);
      // - Remote pane (split screen across workspaces) = remote identity
      //   (remote:ssh/wsl/docker:...:<path>, UI buildRemoteWorkspaceIdentity construct).
      //   Restore the real workspacePath as workingDirectory through the unified parsing tool - the CLI runs on
      //   On the remote machine, path is the local path; identity is retained as it is in workspace ref
      //   (workspaceKey = identity, sessions-index topic / isolation semantics unchanged).
      // shared parser is uniformly compatible with WSL legacy and explicit user identity; for non-remote formats, continue to press
      // Local workspacePath handling.
      const created = await createSessionRecordForV4(context, {
        sessionId,
        additionalDirectories,
        // cwd: The managed worktree task belongs to the project workspace (key remains unchanged), and the execution path is worktree.
        workspace: cwd
          ? workspaceRefWithCwd(resolveWorkspaceRefFromId(workspaceId), cwd)
          : resolveWorkspaceRefFromId(workspaceId),
        // The group task has been triggered by the first real demand. The isolation authorization is placed first, and then the task and configuration are opened.
        // Normal Desktop draft remains deferred.
        persistence: "deferred",
        // MCP is a runtime creation configuration; v4 createSession must be configured with legacy
        // session/create are equivalent to transparent transmission, otherwise the created session will never start these tools.
        mcpServers,
        // The Off-Peak tool surface flag is also configured during runtime creation and must be entered into the record with create.
        ...(offPeakToolEnabled === true ? { offPeakToolEnabled: true } : {}),
        // The dynamic workflow grayscale gate is also configured during runtime creation:
        // v4 createSession must be transparently transmitted equivalently to legacy session/create, otherwise there will be no interface created session
        // The grayscale determination of the Host will be bypassed, leaving only the process-level default.
        ...(dynamicWorkflowEnabled === true ? { dynamicWorkflowEnabled: true } : {}),
        ...(dynamicWorkflowEnabled === true && dynamicWorkflowMode !== undefined
          ? { dynamicWorkflowMode }
          : {}),
      });
      if (permissionScope) {
        const record = context.sessions.get(created.sessionId);
        if (!record) throw new Error("Group task runtime is unavailable");
        await record.app.runtime.ensureSessionPersistedForExternalActivity("", {
          traceContext: record.traceContext,
        });
        await context.deps.sessionStore!.updateSession({
          id: created.sessionId as SessionId,
          permission: { version: 1, scope: "session", mode: "build" },
        });
        await record.app.runtime.setExecutionState({ mode: "build" }, record.traceContext);
        record.persistence = "immediate";
      }
      return { sessionId: created.sessionId };
    },
    createSelectionSideSession: async (sessionId, options) => {
      const record = context.sessions.get(sessionId);
      if (!record) throw new Error("proto.sessionNotFound");
      const modelSelection = cloneModelSelection(
        options.modelSelection ?? record.app.runtime.getSessionModelSelection(),
      );
      const fork = await record.app.runtime.createSelectionSideConversation({
        modelSelection,
        sourceCommandId: options.sourceCommandId,
        revisionAtDecision: options.revisionAtDecision,
        traceContext: record.traceContext,
      });
      await registerCommittedForkBestEffort(context, record, fork, {
        commandId: options.sourceCommandId,
        runtimeConfig: {
          mode: record.app.getMode(),
          model: modelSelection ? `${modelSelection.providerId}/${modelSelection.modelId}` : "",
          ...(modelSelection?.options?.reasoningLevel
            ? { thoughtLevel: modelSelection.options.reasoningLevel }
            : {}),
          followupMode: context.v4Gateway?.getSessionFollowupMode(sessionId) ?? "queue",
        },
        inheritLatestTarget: false,
      });
      return { sessionId: String(fork.forkedSessionId) };
    },
    // Running stable fork: only use core transcript copy, and then register child record. parent runtime,queue,
    // Neither background/continuation inbox nor shared workspace reads, stops, or copies.
    forkStableConversation: async (sessionId, options) => {
      const { goalBoundary, revisionAtDecision, sourceCommandId, target } = options;
      const record = context.sessions.get(sessionId);
      if (!record) throw new Error("proto.sessionNotFound");
      // Verify before reading history: remote workspace structures reject before any persistence.
      const targetCwd = options.targetCwd
        ? {
            directory: workspaceRefWithCwd(record.workspace, options.targetCwd.cwd).workspacePath,
            // Permissions and remembered project identities are derived from paths mapped back to the source repository (docs/git/worktree.md §6.6.3).
            projectID: projectIdFromDirectory(
              await resolveWorkspaceHookTrustIdentityForWorkspace({
                workspacePath: options.targetCwd.cwd,
                ...(context.deps.env ? { env: context.deps.env } : {}),
              }),
            ),
            worktreeCreation: options.targetCwd.worktreeCreation,
          }
        : undefined;
      const store = context.deps.sessionStore;
      if (!store) throw new Error("fault.command.stableForkStoreUnavailable");
      const messages = await store.messages({ sessionID: sessionId as SessionId });
      const boundary = messages.find(
        (message) => String(message.info.id) === target.boundaryMessageId,
      );
      if (boundary?.info.role !== "assistant") {
        throw new Error("guard.forkTargetAmbiguous");
      }
      // The bifurcation inherits the session selection of the bifurcation point; the acceleration round message records a single round of execution Selection, which must be skipped and then returned to the parent session permanent selection.
      const modelSelection = derivedSessionModelSelection(
        boundary.info.providerId && boundary.info.modelId
          ? {
              providerId: boundary.info.providerId,
              modelId: boundary.info.modelId,
              ...(boundary.info.reasoningLevel
                ? { options: { reasoningLevel: boundary.info.reasoningLevel } }
                : {}),
            }
          : undefined,
        record.app.runtime.getSessionModelSelection(),
      );
      const fork = await record.app.runtime.forkStableConversationAtMessage({
        modelSelection,
        target,
        goalBoundary,
        sourceCommandId,
        revisionAtDecision,
        traceContext: record.traceContext,
        // Host pre-allocated childSessionId as child ID. Idempotence is still based on (parent, sourceCommandId)
        // The command fact shall prevail: retry with the same commandId and return the same child that has been submitted by commitForkBundle.
        // The child remains in the same workspace and process and is registered as usual (cwd is taken from the persistent child session directory).
        ...(targetCwd && options.targetCwd
          ? { forkedSessionId: options.targetCwd.childSessionId as SessionId, targetCwd }
          : {}),
      });
      await registerCommittedForkBestEffort(context, record, fork, {
        commandId: sourceCommandId,
        runtimeConfig: {
          mode: stableForkMode(boundary.info.mode, record.app.getMode()),
          model: modelSelection ? `${modelSelection.providerId}/${modelSelection.modelId}` : "",
          ...(modelSelection?.options?.reasoningLevel
            ? { thoughtLevel: modelSelection.options.reasoningLevel }
            : {}),
        },
        // core has copied goal by copied message/verifier boundaries; overwriting with parent current target is prohibited.
        inheritLatestTarget: false,
      });
      return { forkedSessionId: String(fork.forkedSessionId) };
    },
    forkConversationBeforeInput: async (sessionId, { editTarget, envelope, admission }) => {
      const record = context.sessions.get(sessionId);
      if (!record) throw new Error("proto.sessionNotFound");
      const store = context.deps.sessionStore;
      if (!store) throw new Error("fault.command.stableForkStoreUnavailable");
      const messages = await store.messages({
        sessionID: sessionId as SessionId,
      });
      const targetMessage = messages.find(
        (message) => String(message.info.id) === editTarget.transcriptMessageId,
      );
      if (targetMessage?.info.role !== "user") {
        throw new Error("guard.latestQueryEditOnly");
      }
      const modelSelection = derivedSessionModelSelection(
        targetMessage.info.modelSelection,
        record.app.runtime.getSessionModelSelection(),
      );
      const events = await record.eventStore.getEvents(sessionId as SessionId);
      const targetStarted = events.find(
        (event) =>
          event.type === SessionEventType.TurnStarted &&
          String((event.payload as { messageId?: unknown }).messageId ?? "") ===
            editTarget.transcriptMessageId,
      );
      const priorTargetChange = targetStarted
        ? events
            .filter(
              (event) =>
                event.sequenceNumber < targetStarted.sequenceNumber &&
                event.type === SessionEventType.TargetChanged,
            )
            .at(-1)
        : undefined;
      const forkedSessionId = String(createSessionId());
      const input = resolveInputCommandForAdmission(
        envelope,
        forkedSessionId,
        (sourceSessionId, target, action) =>
          context.v4Gateway?.resolveRowActionTarget(sourceSessionId, target, action) ?? null,
      );
      if (!input) throw new Error("fault.command.forkInputAdmissionMissing");
      const initialInput = buildForkInitialInput(envelope, forkedSessionId, admission, input);
      let goalBoundary: StableForkGoalBoundaryMetadata | null = priorTargetChange
        ? (() => {
            const target = (priorTargetChange.payload as { target?: unknown }).target;
            return target
              ? {
                  kind: "snapshot" as const,
                  target: target as Extract<
                    StableForkGoalBoundaryMetadata,
                    { kind: "snapshot" }
                  >["target"],
                  verificationEntryIds: [],
                }
              : { kind: "none" as const };
          })()
        : null;
      if (goalBoundary?.kind === "snapshot" && store.sessionEntries && targetStarted) {
        const targetId = goalBoundary.target.targetID;
        const boundaryTime = targetStarted.timestamp.getTime();
        const entries = await store.sessionEntries({
          sessionID: sessionId as SessionId,
          type: SESSION_ENTRY_TARGET_COMPLETION_VERIFICATION,
        });
        goalBoundary = {
          ...goalBoundary,
          verificationEntryIds: entries.flatMap((entry) => {
            const data = entry.data as { payload?: { targetId?: unknown } };
            return entry.time.updated <= boundaryTime && data.payload?.targetId === targetId
              ? [entry.id]
              : [];
          }),
        };
      }
      if (!goalBoundary) {
        const targetIndex = messages.indexOf(targetMessage);
        const previousAssistant = messages
          .slice(0, targetIndex)
          .reverse()
          .find((message) => message.info.role === "assistant");
        goalBoundary = previousAssistant?.info.anchor?.goalBoundary ?? null;
        if (!previousAssistant) goalBoundary = { kind: "none" };
      }
      if (!goalBoundary) {
        throw new Error("guard.forkTargetAmbiguous");
      }
      const fork = await record.app.runtime.forkConversationBeforeMessage({
        modelSelection,
        forkedSessionId: forkedSessionId as SessionId,
        targetMessageId: targetMessage.info.id,
        targetProductTurnId: editTarget.productTurnId,
        targetTranscriptTurnId: String(
          targetMessage.info.anchor?.turnId ?? editTarget.productTurnId,
        ),
        sourceCommandId: envelope.commandId,
        initialInput,
        commandFact: {
          parentSessionId: sessionId,
          sourceCommandId: envelope.commandId,
          ack: {
            commandId: envelope.commandId,
            status: "accepted",
            revisionAtDecision: envelope.baseRevision ?? 0,
            result: {
              type: "editUserQuery",
              disposition: "fork",
              sessionId: forkedSessionId,
            },
          },
          metadata: {
            parentSessionId: sessionId,
            sourceCommandId: envelope.commandId,
            editTarget,
          },
        },
        // Strictly takes the TargetChanged before TurnStarted or the last stable assistant anchor; prohibited
        // Pretend parent's current target (which may be being written by the edited goal) as the input's previous state.
        goalBoundary,
        traceContext: record.traceContext,
      });
      await registerCommittedForkBestEffort(context, record, fork, {
        commandId: envelope.commandId,
        runtimeConfig: {
          mode: record.app.getMode(),
          model: modelSelection ? `${modelSelection.providerId}/${modelSelection.modelId}` : "",
          ...(modelSelection?.options?.reasoningLevel
            ? { thoughtLevel: modelSelection.options.reasoningLevel }
            : {}),
        },
        inheritLatestTarget: false,
      });
      return { forkedSessionId: String(fork.forkedSessionId) };
    },
    recordForkStartFailure: async (sessionId, envelope, error) => {
      await recordForkStartFailureBestEffort(context, sessionId, envelope, error, {
        parentSessionId: String(envelope.sessionId ?? ""),
      });
    },
  };
  nativeExecutor = new V4CommandExecutor(coreHost);
  // Storage metainformation → SessionSummary; directory scanning and managed worktree whitelisting share two read paths.
  const storedSessionSummary = (
    session: SessionInfo,
    workspaceId: string,
  ) => ({
        sessionId: String(session.id),
        workspaceId,
        ...(session.parentID ? { parentSessionId: String(session.parentID) } : {}),
        title: session.title ?? "",
        titleSource: normalizeStoredTitleSource(session.titleSource),
        phase:
          session.lastOutcome === "error"
            ? ("error" as const)
            : session.lastOutcome === "interrupted"
              ? ("completedInterrupted" as const)
              : ("completedSuccess" as const),
        ...(session.lastOutcome ? { lastOutcome: session.lastOutcome } : {}),
        sessionEnded: true,
        hasBackgroundWork: false,
        hasCompactWork: false,
        lastActivityAt: session.time?.updated ?? 0,
        createdAt: session.time?.created ?? 0,
      });
  /**
   * The session where cwd is located in the managed worktree under the local workspace (docs/git/worktree.md §6.6.2): ​​Directory scan cannot see it.
   * Host provides the exact id from tasks-index. Read-only: read one by one and return after verifying that cwd is mapped back to the workspace directory.
   * No storage fields are rewritten, and foreign ids passed in by the Host are ignored.
   */
  const loadWorktreeSessionSummaries = async (
    workspaceId: string,
    sessionIds: readonly string[],
  ): Promise<SessionSummary[]> => {
    const store = context.deps.sessionStore;
    if (!store || parseRemoteWorkspaceIdentity(workspaceId)) return [];
    const summaries = await Promise.all(
      [...new Set(sessionIds)].map(async (sessionId) => {
        try {
          const session = await store.getSession(sessionId as SessionId);
          if (
            !session ||
            session.time.deleted !== undefined ||
            session.workspaceID ||
            !isTaskListSessionType(session.taskType) ||
            !(await sessionBelongsToLocalWorkspace(session, workspaceId))
          )
            return null;
          return storedSessionSummary(session, workspaceId);
        } catch (error) {
          context.logger?.warn("sessions-index worktree summary failed", {
            error: error instanceof Error ? error.message : String(error),
            event: "pixcode_protocol.v4.sessions_index_worktree_summary_failed",
            module: "bootstrap.pixcode_protocol",
            sessionId,
          });
          return null;
        }
      }),
    );
    return summaries.filter((summary) => summary !== null);
  };
  // Attribution determination and cold recovery verification share isLocalSessionDirectoryInWorkspace (docs/git/worktree.md §9.3).
  const sessionBelongsToLocalWorkspace = (
    session: { directory: string; projectID: string },
    workspacePath: string,
  ) => isLocalSessionDirectoryInWorkspace(context, session, workspacePath);
  const loadStoredSessionSummaries = async (
    workspaceId: string,
    legacyTaskIds?: readonly string[],
  ) => {
    // A lightweight summary of the unloaded session: store meta information → SessionSummary (phase takes the idle completion state by default,
    // sessionEnded=true aligns with the "successful round closing is true" caliber; accurate after loading
    // phase/preview/backgroundWork is overridden by gateway with live projection).
    // The local fallback of workspaceKey = workspacePath, so use it as directory filtering for listSessions.
    if (!context.deps.sessionStore) return [];
    try {
      // The workspaceId of the remote sessions-index is the isolated identity, and the session store's
      // directory is the actual file path. The query must contain both path and identity; otherwise, other queries under the same path
      // The authority's session will be mislabeled as the current workspace. legacy empty identity cannot be based on path alone
      // claim, only proof of ownership of the exact taskId given by host task-index is allowed.
      const parsedRemote = parseRemoteWorkspaceIdentity(workspaceId);
      const persistedWorkspacePath = parsedRemote?.workspacePath ?? workspaceId;
      if (
        parsedRemote &&
        legacyTaskIds &&
        legacyTaskIds.length > 0 &&
        context.deps.sessionStore.claimLegacySessionWorkspace
      ) {
        try {
          const claimedCount = await context.deps.sessionStore.claimLegacySessionWorkspace({
            sessionIDs: legacyTaskIds as SessionId[],
            directory: persistedWorkspacePath,
            workspaceID: workspaceId as WorkspaceId,
          });
          if (claimedCount > 0) {
            context.logger?.info("legacy remote sessions claimed by task-index allowlist", {
              claimedCount,
              event: "pixcode_protocol.v4.sessions_index_legacy_remote_claimed",
              module: "bootstrap.pixcode_protocol",
              workspaceId,
            });
          }
        } catch (error) {
          // The claim is only an old data compatibility step; if it fails, the session with the full identity will still be read.
          // Subsequent subscriptions carrying allowlist will enter here again, and the migration cannot be blocked with failure results.
          context.logger?.warn("legacy remote sessions claim failed; continuing strict load", {
            error: error instanceof Error ? error.message : String(error),
            event: "pixcode_protocol.v4.sessions_index_legacy_remote_claim_failed",
            module: "bootstrap.pixcode_protocol",
            workspaceId,
          });
        }
      }
      const stored = await context.deps.sessionStore.listSessions({
        directory: persistedWorkspacePath,
        limit: 200,
        // parentID only expresses the session level and cannot be used as left-hand task membership.
        // Explicit fork must have parentID, but taskType should still be projected into sessions-index after restart.
        taskTypes: [...TASK_LIST_SESSION_TYPES],
        workspaceID: parsedRemote ? (workspaceId as WorkspaceId) : null,
      });
      return stored.map((session) => storedSessionSummary(session, workspaceId));
    } catch (error) {
      context.logger?.warn("sessions-index stored summaries failed", {
        error: error instanceof Error ? error.message : String(error),
        event: "pixcode_protocol.v4.sessions_index_stored_failed",
        module: "bootstrap.pixcode_protocol",
      });
      return [];
    }
  };
  return new ConversationV4Gateway({
    cliVersion: context.deps.version,
    isSessionStopping: (sessionId) => context.sessionLifecycle?.isStopping(sessionId) ?? false,
    sessionExists: (sessionId) =>
      context.sessions.has(sessionId) && (context.sessionLifecycle?.isReady(sessionId) ?? true),
    reconcileSessions: async ({ workspaceId, sessionIds }) => {
      const store = context.deps.sessionStore;
      if (!store) throw new Error("Session store is unavailable");
      const remote = parseRemoteWorkspaceIdentity(workspaceId);
      const directory = remote?.workspacePath ?? workspaceId;
      const sessions = await Promise.all(
        [...new Set(sessionIds)].map(async (sessionId) => {
          const session = await store.getSession(sessionId as SessionId);
          // The local workspace also contains sessions with cwd located in the managed worktree, mapped back to that directory (§6.6.2).
          const sameWorkspace =
            session &&
            (remote
              ? session.directory === directory && session.workspaceID === workspaceId
              : (!session.workspaceID || session.workspaceID === workspaceId) &&
                (await sessionBelongsToLocalWorkspace(session, directory)));
          if (!sameWorkspace) return { sessionId, exists: false as const, deleted: false as const };
          return {
            sessionId,
            exists: true as const,
            // The first host image may also be triggered by reconcile, and the persistent parent identity of the fork cannot be lost.
            ...(session.parentID ? { parentSessionId: String(session.parentID) } : {}),
            deleted: session.time.deleted !== undefined,
            title: session.title,
            titleSource: normalizeStoredTitleSource(session.titleSource),
            createdAt: session.time.created,
            updatedAt: session.time.updated,
            ...(session.lastOutcome ? { lastOutcome: session.lastOutcome } : {}),
          };
        }),
      );
      return { sessions };
    },
    onDebug: (message) => log?.debug(message),
    onTargetCompleted: (sessionId) => {
      const record = context.sessions.get(sessionId);
      if (!record) return;
      // The goal verifier of background task-notification does not pass through v4 prompt.
      // finally/afterLegacyStateMutation; TargetChanged(complete) Although it has been submitted, the future queue
      // Therefore there is no next mutation to re-evaluate. Here only detached triggers the existing gate and cannot block projection.
      void Promise.resolve()
        .then(() => autoDrainV4QueueIfReady(record))
        .catch((error: unknown) => {
          context.logger?.warn("v4 auto-drain reevaluation after target completion failed", {
            error: error instanceof Error ? error.message : String(error),
            sessionId,
          });
        });
    },
    onHighspeedTurnTerminal: (sessionId, event, snapshot) => {
      persistHighspeedTimingOnTurnTerminal(context, sessionId, event, snapshot);
    },
    // Gateway's single READY promise is responsible for concurrency and water levels; binder only restores the runtime and returns M0/M1.
    retainSessionRuntime: async (sessionId) =>
      (await context.sessionResidentPool?.acquireOperation(sessionId)) ?? (() => undefined),
    loadPersistedMessages: async (sessionId) => {
      const store = context.deps.sessionStore;
      if (!store || !(await store.getSession(sessionId as SessionId)))
        throw new Error("fault.subscribe.sessionNotFound");
      return store.messages({ sessionID: sessionId as SessionId });
    },
    resumePersistedSession: async (
      sessionId,
      resumeThoughtLevel,
      workspace?: PixCodeWorkspaceRef,
      additionalDirectories?: string[],
      persistedMessages?: MessageWithParts[],
    ) => {
      const existingRecord = context.sessions.get(sessionId);
      let activated: Awaited<ReturnType<typeof activateSessionRuntime>> | undefined;
      try {
        // The life cycle must be registered first and then the startup information is read. Otherwise restart will wait for the old opening,
        // The late old read is added to restart, and both parties wait forever.
        await getSessionLifecycle(context).initialize(
          sessionId,
          async () => {
            const persisted = await context.deps.sessionStore?.getSession(sessionId as SessionId);
            if (!persisted || persisted.time.deleted !== undefined) {
              throw new SessionLifecycleError("sessionNotFound", `Session not found: ${sessionId}`);
            }
            activated = await activateSessionRuntime(
              context,
              {
                sessionId,
                // The workspace identity and attached directory of the attachment are still passed by the original recovery entry.
                ...(workspace ? { workspace } : {}),
                ...(additionalDirectories !== undefined ? { additionalDirectories } : {}),
                ...(resumeThoughtLevel ? { thoughtLevel: resumeThoughtLevel } : {}),
              },
              { reusePersistedMessages: true, persistedMessages },
            );
          },
          workspace,
        );
      } catch (error) {
        if (!(error instanceof SessionLifecycleError) || error.code !== "sessionNotFound")
          throw error;
        context.logger?.warn("PixCode Protocol v4 cold resume has no persisted session", {
          activeSessionCount: context.sessions.size,
          event: "pixcode_protocol.v4.resume_persisted_missing",
          module: "bootstrap.pixcode_protocol",
          sessionId,
        });
        return { status: "notFound" };
      }
      const record = activated?.record ?? context.sessions.get(sessionId);
      if (!record) throw new Error("Session runtime unavailable after initialization");
      return {
        status: "resumed",
        persistedMessages: activated?.persistedMessages,
        ...(!existingRecord
          ? { disposeOnFailure: () => discardFailedSessionResume(context, sessionId, record) }
          : {}),
      };
    },
    emitWireFrame: (wire) =>
      context.notify({
        method: V4_NOTIFICATIONS.conversationFrame,
        params: wire,
      }),
    emitLocalTtftFacts: (facts) =>
      context.notify({ method: V4_NOTIFICATIONS.localTtftFacts, params: facts }),
    emitConversationTelemetryFact: (fact) =>
      context.notify({
        method: V4_NOTIFICATIONS.conversationTelemetryFact,
        params: fact,
      }),
    emitTurnAdmissionTelemetry: (fact) =>
      context.notify({ method: V4_NOTIFICATIONS.turnAdmissionTelemetry, params: fact }),
    emitModelRequestMetrics: (fact) =>
      context.notify({ method: V4_NOTIFICATIONS.modelRequestMetrics, params: fact }),
    emitPluginUiToolResult: (result) =>
      context.notify({ method: V4_NOTIFICATIONS.pluginUiToolResult, params: result }),
    emitCuaPermissionObservation: (observation) =>
      context.notify({
        method: V4_NOTIFICATIONS.cuaPermissionObservation,
        params: observation,
      }),
    // ── config seed: projection initial value = runtime true value ─────────────
    // Covers three seed sources: startup default (Workspace model preference + project persistence mode),
    // createSession.config (handler is applied to runtime first and then planted), historical session resume
    // (App recovery results can only have model identities, and cannot be bound to semi-finished execution models for projection).
    getSessionMemoryEnabled: (sessionId) => context.sessions.get(sessionId)?.memoryEnabled,
    getSessionConfigSeed: (sessionId) => {
      const record = context.sessions.get(sessionId);
      if (!record) return null;
      const selection =
        record.app.runtime.getSessionModelSelection() ?? record.restoredModelSelection;
      return {
        modelSelection: cloneModelSelection(selection),
        provider: selection?.providerId ?? "",
        model: selection?.modelId ?? "",
        thought: selection?.options?.reasoningLevel ?? "",
        thoughtLevels: selection
          ? (record.app
              .listModels()
              .find(
                (model) =>
                  model.ref.providerId === selection.providerId &&
                  model.ref.modelId === selection.modelId,
              )
              ?.reasoning?.levels.map((level) => level.value) ?? [])
          : [],
        mode: record.app.getMode(),
        planEnabled: record.app.runtime.getPlanEnabled(),
        ...(record.app.runtime.lastPermissionGrantId
          ? { permissionGrant: { interactionId: record.app.runtime.lastPermissionGrantId } }
          : {}),
      };
    },
    getSessionUsageSeed: async (sessionId, persistedMessages) => {
      const record = context.sessions.get(sessionId);
      if (!record) return null;
      const contextUsage = await readSessionContextUsage(context, sessionId, persistedMessages);
      // The usage seed will overwrite the denominator of the first frame again after hydration; it must be combined with the composite event
      // Using the same true copy of the current model registry, the window of the old runtime projection cannot be written back.
      return sessionUsageSeedFromRuntimeContextUsage(
        contextUsage,
        resolveSessionModelContextWindow(context, record),
      );
    },
    // ── sessions-index hooks (workspace bucketing + cold start store seed)──────────
    getSessionWorkspaceId: (sessionId) => {
      const record = context.sessions.get(sessionId);
      return !record || !isTaskListSessionType(record.taskType)
        ? null
        : record.workspace.workspaceKey;
    },
    getSessionIndexMeta: (sessionId) => {
      const record = context.sessions.get(sessionId);
      if (!record) return null;
      return {
        createdAt: record.createdAt,
        lastActivityAt: record.updatedAt,
        ...(record.lastOutcome ? { lastOutcome: record.lastOutcome } : {}),
        ...(record.parentSessionId ? { parentSessionId: String(record.parentSessionId) } : {}),
      };
    },
    listWorkspaceSessionIds: (workspaceId) =>
      [...context.sessions.values()]
        .filter(
          (record) =>
            isTaskListSessionType(record.taskType) && record.workspace.workspaceKey === workspaceId,
        )
        .map((record) => record.app.sessionId),
    // Draft judgment: deferred = the first input is not sent (prompt-turn is promoted to immediate).
    // Pre-built deferred sessions from old workspace prepare must not leak into the sidebar list as "new tasks".
    isDraftSession: (sessionId) => context.sessions.get(sessionId)?.persistence === "deferred",
    // ── workspace-config hook (configuration directory subscription seed; live session fast path to avoid temporary apps)──
    getWorkspaceConfig: (workspaceId) => buildLiveWorkspaceConfigStateV4(context, workspaceId),
    getStoredSessionSummaries: loadStoredSessionSummaries,
    getWorktreeSessionSummaries: loadWorktreeSessionSummaries,
    refreshLegacySessionSummaries: (workspaceId, legacyTaskIds) =>
      parseRemoteWorkspaceIdentity(workspaceId)
        ? loadStoredSessionSummaries(workspaceId, legacyTaskIds)
        : null,
    // Fallback surface cleared (20 commands all native): supports miss (unknown command type) →
    // notImplemented → ACK failed fault.command.notImplemented.
    executeCommand: (envelope, admission) =>
      nativeExecutor.supports(envelope.type)
        ? nativeExecutor.execute(envelope, admission)
        : Promise.reject(new V4CommandNotImplementedError(envelope.type)),
    admitCommandInput: async (envelope, admission) => {
      // Merely hiding composer does not prevent old child tabs from continuing. Type access must be earlier than
      // Ledger/input history writing; when detached child has no record, only metadata is checked and the second runtime is not activated.
      if (
        envelope.sessionId &&
        (isConversationInputAdmissionCommand(envelope.type) ||
          envelope.type === "resumeGoal" ||
          envelope.type === "sendQueuedNow" ||
          envelope.type === "forkAssistant" ||
          envelope.type === "createSelectionSideSession")
      ) {
        const taskType =
          context.sessions.get(envelope.sessionId)?.taskType ??
          (await context.deps.sessionStore?.getSession(envelope.sessionId as SessionId))?.taskType;
        if (isReadonlyAgentSessionKind(taskType)) {
          throw Object.assign(new Error("Subagent sessions are read-only"), {
            reasonCode: "guard.subagentReadOnly",
          });
        }
      }
      if (!isConversationInputAdmissionCommand(envelope.type)) return null;
      if (!envelope.sessionId) return null;
      return (await coreHost.admitInputCommand?.(envelope, envelope.sessionId, admission)) ?? null;
    },
    cancelCommandInput: async (envelope, queueItemId, reason) => {
      if (!envelope.sessionId) return;
      await coreHost.cancelInputCommand?.(envelope.sessionId, queueItemId, reason);
    },
    terminateTurnForProjectionFault: (sessionId, reasonCode) => {
      const record = context.sessions.get(sessionId);
      const controller = record?.activeAbortController;
      if (!controller || controller.signal.aborted) return;
      // Reason for fix: Continuing to generate after the projection exceeds 16MiB will only make all subsequent snapshots unable to be encoded.
      // The gateway first atomically rejects out-of-bounds events and registers protocol fault, and then calls here once to terminate the model turn;
      // The normal final state of abort is responsible for releasing the active lock, and TurnError cannot be forged across layers in the gateway.
      controller.abort(createExternalTurnFaultError(reasonCode));
    },
    // commands/query persistence fallback: Same as session for first query and lazy index building, and subsequent four sources
    // The index is shared; anchor/marker/child/discarded is written and the record is incrementally updated.
    lookupTranscriptCommand: (key) =>
      key.sessionId === null
        ? lookupGlobalCreateSessionCommand(context.deps.sessionStore, key.commandId)
        : persistentCommands.lookup("transcript", key),
    lookupTimelineCommand: (key) => persistentCommands.lookup("timeline", key),
    lookupChildCommand: (key) => persistentCommands.lookup("child", key),
    lookupDiscardedCommand: (key) => persistentCommands.lookup("discarded", key),
    invalidatePersistentCommandFacts: (sessionId) => persistentCommands.invalidate(sessionId),
    // The gateway has completed piece-by-piece total/checksum verification and only writes complete bytes atoms to the artifact.
    putSessionAttachment: async (sessionId, input) => {
      const record = context.sessions.get(sessionId);
      if (!record) {
        throw new Error(`fault.attachment.sessionNotFound: ${sessionId}`);
      }
      return record.app.writePromptAttachment(input);
    },
    readBackgroundBashOutput: (sessionId, workId) =>
      readBackgroundBashOutputFromOwner(context, sessionId, workId),
    readSessionAttachment: async (sessionId, input) => {
      const record = context.sessions.get(sessionId);
      if (!record) {
        throw new Error(`fault.attachment.sessionNotFound: ${sessionId}`);
      }
      return record.app.readPromptAttachment(input);
    },
    statSessionAttachment: async (sessionId, input) => {
      const record = context.sessions.get(sessionId);
      if (!record) {
        throw new Error(`fault.attachment.sessionNotFound: ${sessionId}`);
      }
      if (!record.app.statPromptAttachment) {
        throw new Error("fault.attachment.statUnsupported");
      }
      return record.app.statPromptAttachment(input);
    },
    resolveSessionAttachmentPreviewSource: async (sessionId, input) => {
      const record = context.sessions.get(sessionId);
      if (!record) {
        throw new Error(`fault.attachment.sessionNotFound: ${sessionId}`);
      }
      return record.app.resolvePromptAttachmentPreviewSource(input);
    },
    getConversationFileChanges: async (sessionId, _targetRowId, messageIds, targetTurnId) => {
      const record = await resolveConversationBackingRecord(context, sessionId);
      if (!record) {
        throw new Error(`fault.fileChanges.sessionNotFound: ${sessionId}`);
      }
      return readConversationFileChanges(record, sessionId, messageIds, targetTurnId);
    },
    // dwf event log: The ability is on the app (only available when the run service is constructed successfully). If it is absent, it will not be left as an empty page——
    // The gateway will return structured capability not supported errors, allowing the renderer to differentiate between "no event" and "no such capability".
    listDynamicWorkflowRunEvents: async (sessionId, input) => {
      const record = context.sessions.get(sessionId);
      if (!record) {
        throw new Error(`fault.workflowRunEvents.sessionNotFound: ${sessionId}`);
      }
      if (!record.app.listDynamicWorkflowRunEvents) {
        throw new V4CapabilityUnsupportedError("listDynamicWorkflowRunEvents", sessionId);
      }
      // Called via app (not destructible: implementations may rely on this binding).
      return record.app.listDynamicWorkflowRunEvents(input);
    },
    // Workflow run enumeration: The capability conditions are the same as above (only if the run service is constructed successfully).
    listDynamicWorkflowRuns: async (sessionId, input) => {
      const record = context.sessions.get(sessionId);
      if (!record) {
        throw new Error(`fault.workflowRuns.sessionNotFound: ${sessionId}`);
      }
      if (!record.app.listDynamicWorkflowRuns) {
        throw new V4CapabilityUnsupportedError("listDynamicWorkflowRuns", sessionId);
      }
      // Called via app (not destructible: implementations may rely on this binding).
      return record.app.listDynamicWorkflowRuns(input);
    },
    // There are three reading aspects of dwf user interface products: the ability conditions are the same as above.
    // ⚠ Terminology: artifact = the output of a script published to the user via `artifact.*`, not the top-level return value of run.
    listDynamicWorkflowRunArtifacts: async (sessionId, input) => {
      const record = context.sessions.get(sessionId);
      if (!record) {
        throw new Error(`fault.workflowRunArtifacts.sessionNotFound: ${sessionId}`);
      }
      if (!record.app.listDynamicWorkflowRunArtifacts) {
        throw new V4CapabilityUnsupportedError("listDynamicWorkflowRunArtifacts", sessionId);
      }
      return record.app.listDynamicWorkflowRunArtifacts(input);
    },
    listDynamicWorkflowRunArtifactItems: async (sessionId, input) => {
      const record = context.sessions.get(sessionId);
      if (!record) {
        throw new Error(`fault.workflowRunArtifactData.sessionNotFound: ${sessionId}`);
      }
      if (!record.app.listDynamicWorkflowRunArtifactItems) {
        throw new V4CapabilityUnsupportedError("listDynamicWorkflowRunArtifactItems", sessionId);
      }
      return record.app.listDynamicWorkflowRunArtifactItems(input);
    },
    readDynamicWorkflowRunArtifact: async (sessionId, input) => {
      const record = context.sessions.get(sessionId);
      if (!record) {
        throw new Error(`fault.workflowRunArtifactRead.sessionNotFound: ${sessionId}`);
      }
      if (!record.app.readDynamicWorkflowRunArtifact) {
        throw new V4CapabilityUnsupportedError("readDynamicWorkflowRunArtifact", sessionId);
      }
      return record.app.readDynamicWorkflowRunArtifact(input);
    },
    // Two reading surfaces of dwf workspace transcript: The ability conditions are the same as above.
    listDynamicWorkflowRunWorkspaceNodes: async (sessionId, input) => {
      const record = context.sessions.get(sessionId);
      if (!record) {
        throw new Error(`fault.workflowRunWorkspace.sessionNotFound: ${sessionId}`);
      }
      if (!record.app.listDynamicWorkflowRunWorkspaceNodes) {
        throw new V4CapabilityUnsupportedError("listDynamicWorkflowRunWorkspaceNodes", sessionId);
      }
      return record.app.listDynamicWorkflowRunWorkspaceNodes(input);
    },
    readDynamicWorkflowRunNodeResult: async (sessionId, input) => {
      const record = context.sessions.get(sessionId);
      if (!record) {
        throw new Error(`fault.workflowRunNodeResult.sessionNotFound: ${sessionId}`);
      }
      if (!record.app.readDynamicWorkflowRunNodeResult) {
        throw new V4CapabilityUnsupportedError("readDynamicWorkflowRunNodeResult", sessionId);
      }
      return record.app.readDynamicWorkflowRunNodeResult(input);
    },
    previewConversationFileRewind: async (sessionId, _targetRowId, messageIds, targetTurnId) => {
      const record = context.sessions.get(sessionId);
      if (!record) {
        throw new Error(`fault.fileRewindPreview.sessionNotFound: ${sessionId}`);
      }
      return previewConversationFileRewind(record, messageIds, targetTurnId);
    },
    // Cold subscriptions are no longer XORed between eventStore / transcript. message/part
    // It is the completed text authority, session_entry only complements the legacy goal, and memory events only complement
    // ephemeral states such as in-flight and queue/permission/control are not persisted.
    loadPersistedEvents: async (sessionId, persistedMessages) => {
      // dwf workflow actor / subagent such detached live child does not have its own
      // bootstrap record (events take the sink route of the parent record via ingestDetachedLiveSession).
      // context.sessions.get cannot directly return synthesized:false when the record cannot be obtained——
      // Otherwise, the performHydration subscribed for the first time will take the "preserve healthy live publisher" branch and exit early.
      // durable transcript Three-source merge is never performed - projections fed only by live events will lose all
      // Persistent text that does not appear as a live event. amend-resume prefixes the precursor transcript directly
      // Copy into the session store to seed actor sessions,
      // This prefix falls into this category, so the sidebar actor transcript only has this live increment left;
      // After ordinary crash recovery, the warm window also cannot see the actor messages before the crash.
      // Use resolveConversationBackingRecord instead: persist when child has no record of its own
      // parentID falls to the parent record and only borrows its shared event/artifact store. Event reading is still explicitly used
      // child's own sessionId (script workflow child runtime shared parent event store,
      // Events are filed by child sessionId), so sourceEventSeq is still the child's true water level.
      // Cost: The denominator of contextWindow will be parsed according to the current model of the parent record instead of the actor model, which is a pure display layer deviation.
      const record = await resolveConversationBackingRecord(context, sessionId);
      if (!record) {
        // The detached live child continues to use the online tail; only cold opens that explicitly carry M0 can materialize history independently.
        if (persistedMessages === undefined)
          return { events: [], synthesized: false, sourceEventSeq: 0 };
        // The main conversation history relies only on persistent facts; old paths returning empty arrays here will mistakenly draw cold sessions as blank.
        const store = context.deps.sessionStore;
        if (!store) throw new Error("fault.subscribe.sessionNotFound");
        const source = await loadPersistedConversationMaterialization({
          sessionId,
          persistedMessages,
          memoryEvents: [],
          store,
        });
        const merged = mergeColdConversationEvents({ ...source, sessionId });
        return {
          events: merged.events,
          synthesized: true,
          sourceEventSeq: 0,
          // The first frame of persistent history has not yet started the runtime, and the entire journal has not been read; the unread value cannot be falsely reported as 0.
          workflowActivityHistory: null,
          ...(source.sharedContextImport
            ? { sharedContextImport: source.sharedContextImport }
            : {}),
        };
      }
      // The live sink can still receive new events during asynchronous reading of message/part and session_entry.
      // The gateway must know the raw cursor of the memory eventStore when taking the snapshot, so that it can only fill in the await window.
      // tail, and stably map the transcript synthesized 1..N sequence back to the subsequent runtime raw seq.
      // The memory event store will eliminate transient events that have completed the turn, and max(events.seq) will be smaller than the real
      // Cursor, so that the eliminated delta is replayed as the end of the await window. There is no await between the two calls, what you get is
      // A consistent snapshot of the same moment in time.
      const [liveEvents, sourceEventSeq] = await Promise.all([
        record.eventStore.getEvents(sessionId as SessionId),
        record.eventStore.getLatestSequenceNumber(sessionId as SessionId),
      ]);
      // Cold playback of workflow run: progress played back by journal
      // Events are prepended before memory events - cold merge has classified this type as memory-only authoritative (order-preserving supplements),
      // The projection is reduced by the same reducer, so `workflowRuns` is consistent across restarts.
      // Read full lightweight summary before replay and live buffer padding; per-run watermark prevents overwriting of updated memory facts.
      const workflowActivityHistory =
        context.sessions.get(sessionId) === record
          ? await record.app.getWorkflowActivityHistory?.().catch((error) => {
              // The summary is not dependent on the session body; transcript and live buffer are retained on read failure.
              context.logger?.warn("v4 hydrate activity history read failed", {
                event: "pixcode_protocol.v4.hydrate_activity_history_failed",
                module: "bootstrap.pixcode_protocol",
                sessionId,
                error: error instanceof Error ? error.message : String(error),
              });
              return null;
            })
          : undefined;
      const replayed = await replayDynamicWorkflowRunEvents(context, sessionId, record, liveEvents);
      const events = replayed.length === 0 ? liveEvents : [...replayed, ...liveEvents];
      const store = context.deps.sessionStore;
      const source = await loadPersistedConversationMaterialization({
        memoryEvents: events,
        persistedMessages,
        sessionId,
        ...(store
          ? {
              store: {
                getSession: (id) => store.getSession(id),
                messages: (input) => store.messages(input),
                readTarget: (input) => store.readTarget(input),
                ...(store.sessionEntries
                  ? {
                      sessionEntries: (input) =>
                        store.sessionEntries!(input).catch((error) => {
                          context.logger?.warn("v4 hydrate session entries read failed", {
                            error: error instanceof Error ? error.message : String(error),
                            event: "pixcode_protocol.v4.hydrate_session_entries_failed",
                            module: "bootstrap.pixcode_protocol",
                          });
                          return [];
                        }),
                    }
                  : {}),
              },
            }
          : {}),
      });
      // live ModelComplete.fileChanges only exists for memory events; cold merge for persistence
      // When transcript is the text authority, the event will be suppressed, and transcript itself does not have a document summary field.
      // Workspace checkpoint + artifact is the cross-process persistence fact, here press user messageId
      // The summary is reconstructed and then handed over to transcript hydration to synthesize isomorphic ModelComplete.
      const fileChangeSummariesByMessageId = await buildColdFileChangeSummaries({
        events: source.memoryEvents,
        messageIds: source.messages.map((message) => String(message.info.id)),
        readArtifact: async (snapshotRef) =>
          (await record.app.readToolResultArtifact(snapshotRef)).content,
        onArtifactError: (messageId, error) =>
          context.logger?.warn("v4 cold file change artifact read failed", {
            error: error instanceof Error ? error.message : String(error),
            event: "pixcode_protocol.v4.hydrate_file_changes_failed",
            messageId,
            module: "bootstrap.pixcode_protocol",
            sessionId,
          }),
      });
      // Cold recovery transcript does not save model capabilities, and the old hydration fills in 200,000 by itself;
      // The provider registry has been synchronized before resume and should be accurately valued according to the current model after resume/backoff.
      const contextWindow = resolveSessionModelContextWindow(context, record);
      const usageSeed = sessionUsageSeedFromRuntimeContextUsage(
        await readSessionContextUsage(context, sessionId, source.messages),
        contextWindow,
      );
      const merged = mergeColdConversationEvents({
        contextWindow,
        fileChangeSummariesByMessageId,
        memoryEvents: source.memoryEvents,
        messages: source.messages,
        sessionId,
        goalVerificationEntries: source.goalVerificationEntries,
        ...(Object.prototype.hasOwnProperty.call(source, "target")
          ? { target: source.target }
          : {}),
      });
      for (const diagnostic of merged.diagnostics) {
        const fields = {
          ...diagnostic,
          event: "pixcode_protocol.v4.hydrate_three_source_merge",
          module: "bootstrap.pixcode_protocol",
          sessionId,
        };
        if (
          diagnostic.code === "cold_merge.ambiguous_legacy_turn_preserved" ||
          diagnostic.code === "cold_merge.memory_boundary_preserved" ||
          diagnostic.code === "cold_merge.unclassified_event_preserved"
        ) {
          context.logger?.warn("v4 hydrate preserved ambiguous cold fact", fields);
        } else {
          log?.debug("v4 hydrate merged duplicate cold facts", fields);
        }
      }
      // Transcript can restore the Agent row, but it cannot prove that the child session has been dropped.
      // Here, a verification seed is generated before the gateway's raw-event buffer is filled in, which excludes old ghost references.
      // This also prevents asynchronous queries from overwriting the newly arrived live spawn/stop after seed.
      const subagents = await listSessionSubagents(context, { sessionId }, persistedMessages, true);
      log?.debug("v4 hydrate seeded persisted subagent outcomes", {
        sessionId,
        ended: subagents.ended.items.map(({ childSessionId, status, endedAt }) => ({
          childSessionId,
          status,
          endedAt,
        })),
      });
      return {
        events: merged.events,
        // Share the query results with synthetic events; do not re-read another capacity in subsequent backfill stages.
        usageSeed,
        // The old field name of gateway is still called synthesized; here it means that the projection has been replaced by durable
        // Transcript needs to be rematerialized and needs to replace the cold publisher built first by ingest.
        synthesized: merged.usedDurableTranscript,
        ...(workflowActivityHistory !== undefined ? { workflowActivityHistory } : {}),
        subagentsSeed: {
          revision: subagents.revision,
          childSessionIds: subagents.childSessionIds,
          parentMessageIdsByChildId: subagents.parentMessageIdsByChildId,
          running: subagents.running,
          // lost has no confirmed execution final state and is not treated as a completion summary.
          ended: subagents.ended.items.flatMap((item) =>
            item.status === "lost" ? [] : [{ ...item, status: item.status }],
          ),
        },
        ...(source.sharedContextImport ? { sharedContextImport: source.sharedContextImport } : {}),
        sourceEventSeq,
      };
    },
    onError: (scope, error, errorContext) =>
      context.logger?.warn("PixCode Protocol v4 gateway error", {
        ...errorContext,
        error: error instanceof Error ? error.message : String(error),
        event: "pixcode_protocol.v4.gateway_error",
        module: "bootstrap.pixcode_protocol",
        scope,
      }),
  });
}
