import { isAbsolute, relative, resolve } from "node:path";
import { classifyLocalSessionDirectory } from "@pixcode/adapters/config";
import { resolveModelSelectionAtAdmission } from "../pixcode-protocol-v4/commands/input-admission.js";
import { subscribeSessionContextComposition } from "./context-composition/index.js";

import {
  isAuxiliarySessionKind,
  isReadonlyAgentSessionKind,
  OFF_PEAK_EXECUTION_TOOL_DENYLIST,
} from "@pixcode/shared";
/* eslint-disable max-lines -- The session/workspace methods of PixCode Protocol share the same server context and snapshot helpers, and are maintained centrally during the migration period. */
import { observeSessionDebug } from "./session-debug.js";
import { createProtocolPluginDiscoveryPort } from "./plugin-discovery-port.js";
import {
  isTranscriptVisibleMessage,
  projectActiveSessionMessages,
} from "../active-transcript/index.js";
import {
  TASK_LIST_SESSION_TYPES,
  isTaskListSessionType,
} from "../pixcode-protocol-v4/task-list-session-membership.js";
import { resolveEffectiveBashShellSelection } from "@pixcode/adapters/exec";
import { inputIntentMetadata } from "../pixcode-protocol-v4/commands/input-intent.js";
import {
  MODEL_UNAVAILABLE_REASON_CODE,
  RUNTIME_MODEL_UNAVAILABLE_ERROR_CODE,
  resolveTurnModelAdmissionMessage,
} from "../pixcode-protocol-v4/commands/prompt-turn.js";
import { createModelExecutionContext } from "./model-execution.js";
import type { SendInputOptions } from "../app/types.js";
import { repairPersistedRemoteSessionPaths, type TurnAttachment } from "@pixcode/core";
import {
  CoreErrorType,
  SESSION_ENTRY_TARGET_COMPLETION_VERIFICATION,
  createMessageId,
  createPartId,
  createSessionId,
  createCoreError,
  type EventId,
  type ExecutionShellSelection,
  type MessageWithParts,
  type ModelSelection,
  type MessageId,
  type ModelId,
  type ModelProviderId,
  type QueryId,
  type SessionEvent,
  SessionEventType,
  type SessionId,
  type SessionInfo,
  type SessionTaskType,
  type CollaborationMode,
  type TargetCompletionVerificationPayload,
  type TraceId,
  type TurnBackgroundAttribution,
  type TurnId,
  type UsageStorePort,
  type WorkspaceId,
  WINDOWS_CMD_SHELL_DISPLAY_NAME,
} from "@pixcode/contracts";
import {
  subagentRuntimeConfigSchema,
  DEFAULT_PIXCODE_MODEL_CONTEXT_BUDGET_STRATEGY,
  PIXCODE_SESSION_RUNTIME_PREFERENCES_REQUEST_TIMEOUT_MS,
  pixcodeProtocolErrorCodes,
  pixcodeProtocolMethods,
  pixcodeSessionCancelBackgroundTaskParamsSchema,
  pixcodeSessionCompactParamsSchema,
  pixcodeSessionCloseParamsSchema,
  pixcodeSessionReleaseUnderDirectoryParamsSchema,
  pixcodeSessionCreateParamsSchema,
  pixcodeSessionEventsParamsSchema,
  pixcodeSessionForkParamsSchema,
  pixcodeSessionGoalParamsSchema,
  pixcodeSessionListParamsSchema,
  pixcodeSessionMessagesParamsSchema,
  pixcodeSessionReadParamsSchema,
  elideSessionSnapshotForIndex,
  pixcodeSessionRuntimePreferencesResultSchema,
  pixcodeSessionResumeParamsSchema,
  pixcodeSessionSendParamsSchema,
  pixcodeSessionSetModeParamsSchema,
  pixcodeSessionSetModelParamsSchema,
  pixcodeSessionSetThoughtLevelParamsSchema,
  pixcodeSessionStopParamsSchema,
  pixcodeSessionSubscribeParamsSchema,
  pixcodeSessionSubagentsParamsSchema,
  pixcodeTaskTokenUsageParamsSchema,
  pixcodeUsageStatsParamsSchema,
  pixcodeWorkspaceGenerateTextParamsSchema,
  getConversationMessageProjectionPolicy,
  isRemoteWorkspaceIdentity,
  parseRemoteWorkspaceIdentity,
  type AppToolSearchMode,
  type PixCodeAutomationBotDeliveryTarget,
  type PixCodeSessionCreateParams,
  type PixCodeDeliveryKind,
  type IntegratedTerminalShellSelection,
  type PixCodeSessionRuntimePreferencesScope,
  type PixCodeSessionRuntimePreferencesResult,
  type PixCodeModelContextBudgetStrategy,
  type PixCodeProtocolTrace,
  type PixCodeSessionEvent,
  type PixCodeSessionHistoryTarget,
  type PixCodeSessionResumeParams,
  type PixCodeSessionPersistence,
  type PixCodeWorkspaceRef,
  type PixCodeStateUpdatedNotification,
} from "@pixcode/shared";
import {
  buildSessionSnapshot,
  buildWorkspaceRef,
  formatProtocolModelSelection,
  mapSessionEventForProtocol,
  mapSessionInfo,
  mapSnapshotMessages,
  resolveSessionContextUsage,
  shouldExposeSessionEventToProtocol,
} from "./mapper.js";
import { optionalModelSelectionFromString } from "./model-mapper.js";
import { resolveResumeWorkspaceRef } from "./workspace.js";
import {
  ProtocolRequestError,
  assertExpectedRevision,
  createProtocolLogger,
  createProtocolRootTraceContext,
  protocolTraceFromTraceContext,
  parseParams,
  requireSession,
  type PixCodeProtocolAgentServerContext,
  type PixCodeProtocolSessionRecord,
  type PixCodeProtocolToolInputTransmissionState,
} from "./server-types.js";
import { createWorkspacePixCodeApp } from "./workspace-model-runtime.js";
import { buildAppUsageSnapshot, resolveTzOffsetMs } from "./usage-stats-builder.js";
import { createProtocolInteractionBroker } from "./interaction-broker.js";
import { createProtocolAutomationPort } from "./automation-port.js";
import { createAppSessionControlBinding } from "../session-control/index.js";
import { createProtocolOffPeakPort } from "./offpeak-port.js";
import { createProtocolTopicResourcePort } from "./topic-resource-port.js";
import { createProtocolBrowserControlBroker } from "./browser-control-broker.js";
import { mapComputerUseOperationEvent } from "./computer-use-operation-event.js";
import { protocolMcpServersToRuntimeMcpConfig } from "./protocol-mcp-config.js";
import {
  getCliStorageRoot,
  getSubagentOutputRootDir,
  projectIdFromDirectory,
} from "../app/paths.js";
import { createConfig, resolvePath } from "@pixcode/adapters/config";
import {
  collectSubagentChildSessionIds,
  collectSubagentParentMessageIds,
  loadPreviousRuntimeRunMetadata,
  paginateEndedSubagents,
  projectSessionSubagents,
} from "./subagent-session-query.js";
import { runSessionModelConfigMutation } from "../pixcode-protocol-v4/model-config-mutation.js";
import { resolveDynamicWorkflowRuntimeGate } from "./dynamic-workflow-policy.js";
import {
  runWithSessionResidencyFinalization,
  getSessionLifecycle,
  closeSessionRuntime,
  deactivateSessionRecord,
  discardSessionRuntime,
  readSessionBusyState,
} from "./session-residency.js";

const PLAN_MODE_GOAL_CONTINUATION_SKIPPED_MESSAGE = "The goal is recorded in Plan mode, but will not continue automatically.";
const SLOW_SNAPSHOT_LOG_THRESHOLD_MS = 1000;
const REMOTE_AUTOMATION_TOOL_NAMES = [
  "CronCreate",
  "CronList",
  "CronUpdate",
  "CronDelete",
  "CronPauseSelf",
] as const;

type ProtocolGoalTarget = NonNullable<
  Awaited<ReturnType<NonNullable<PixCodeProtocolSessionRecord["app"]["readTarget"]>>>
>;

type PixCodeSessionRecordParams = (
  | PixCodeSessionCreateParams
  | (PixCodeSessionResumeParams & {
      mode?: PixCodeSessionCreateParams["mode"];
      model?: PixCodeSessionCreateParams["model"];
      parentSessionId?: PixCodeSessionCreateParams["parentSessionId"];
      thoughtLevel?: PixCodeSessionCreateParams["thoughtLevel"];
      // Automation sessions turn off title regeneration during creation, and create/resume
      // Shared record initialization function; resume compatible branches must also declare this policy field.
      titleGenerationEnabled?: PixCodeSessionCreateParams["titleGenerationEnabled"];
    })
) & { taskType?: SessionTaskType };

interface SessionStartupPreferences {
  /** Only accept capability responses from the current Host; old Host and independent app-server are turned off by default. */
  appControlEnabled?: boolean;
  additionalDirectories?: readonly string[];
  subagentRuntimeConfigEnabled?: boolean;
  memoryEnabled: boolean;
  modelContextBudgetStrategy: PixCodeModelContextBudgetStrategy;
  nativeSearchEnhancementsEnabled: boolean;
  toolSearchMode: AppToolSearchMode;
  totalTokensReminderEnabled: boolean;
  agentAlwaysBackgroundEnabled: boolean;
  resolveInitialBashShellSelection: () => Promise<ExecutionShellSelection | undefined>;
}

type SessionStartupPreferencesSource =
  | { kind: "host" }
  | { kind: "inherit"; parent: PixCodeProtocolSessionRecord };

function resolveSupportedAppThoughtLevel(
  app: Pick<PixCodeProtocolSessionRecord["app"], "listThoughtLevels">,
  thoughtLevel: string | undefined,
): string | undefined {
  const normalizedThoughtLevel = thoughtLevel?.trim();
  if (!normalizedThoughtLevel) {
    return undefined;
  }
  const supportedLevels = app.listThoughtLevels();
  return supportedLevels.includes(normalizedThoughtLevel) ? normalizedThoughtLevel : undefined;
}

const DEFAULT_PROTOCOL_EVENT_SEQUENCE_KEY = "__default__";
const PROTOCOL_TOOL_INPUT_DELTA_BATCH_MAX_CHARS = 4 * 1024;
const PROTOCOL_TOOL_INPUT_DELTA_BATCH_MAX_INTERVAL_MS = 750;
const PROTOCOL_TEXT_STREAMING_DELTA_BATCH_MAX_CHARS = 2 * 1024;
const PROTOCOL_TEXT_STREAMING_DELTA_BATCH_MAX_INTERVAL_MS = 250;

type ProtocolStreamingDeltaKind = "reasoning_delta" | "text_delta" | "tool_input_delta";

interface ProtocolStreamingDeltaBatchInfo {
  batchKey: string;
  delta: string;
  kind: ProtocolStreamingDeltaKind;
  maxChars: number;
  shouldFlushFirstDelta: boolean;
  timestampMs: number;
}

interface ProtocolStreamingDeltaBatch {
  batchKey: string;
  delta: string;
  event: SessionEvent;
  kind: ProtocolStreamingDeltaKind;
  maxChars: number;
  startedAtMs: number;
  updatedAtMs: number;
}

interface LiveProtocolStreamingDeltaBatch {
  batch?: ProtocolStreamingDeltaBatch;
  flushedFirstDeltaBatchKeys: Set<string>;
  lastFlushAtByBatchKey: Map<string, number>;
}

const liveProtocolStreamingDeltaBatches = new WeakMap<
  PixCodeProtocolSessionRecord,
  Map<string, LiveProtocolStreamingDeltaBatch>
>();

function protocolEventSequenceKey(deliveryKind?: PixCodeDeliveryKind): string {
  return deliveryKind ?? DEFAULT_PROTOCOL_EVENT_SEQUENCE_KEY;
}

function getProtocolEventSequenceState(
  record: PixCodeProtocolSessionRecord,
  deliveryKind?: PixCodeDeliveryKind,
) {
  const key = protocolEventSequenceKey(deliveryKind);
  const existing = record.protocolEventSequences.get(key);
  if (existing) {
    return existing;
  }
  const created = {
    lastSeq: 0,
    seqBySourceEventKey: new Map<string, number>(),
  };
  record.protocolEventSequences.set(key, created);
  return created;
}

function getProtocolToolInputTransmissionState(
  record: PixCodeProtocolSessionRecord,
  deliveryKind?: PixCodeDeliveryKind,
): PixCodeProtocolToolInputTransmissionState {
  const key = protocolEventSequenceKey(deliveryKind);
  const existing = record.protocolToolInputTransmissions.get(key);
  if (existing) {
    return existing;
  }
  const created: PixCodeProtocolToolInputTransmissionState = {
    streamedToolCallIdsWithInput: new Set(),
  };
  record.protocolToolInputTransmissions.set(key, created);
  return created;
}

function protocolSourceEventKey(event: SessionEvent): string {
  return event.sequenceNumber > 0 ? `seq:${event.sequenceNumber}` : `event:${String(event.id)}`;
}

function assignProtocolEventSeq(
  record: PixCodeProtocolSessionRecord,
  event: SessionEvent,
  deliveryKind?: PixCodeDeliveryKind,
): number {
  const state = getProtocolEventSequenceState(record, deliveryKind);
  const sourceEventKey = protocolSourceEventKey(event);
  const existing = state.seqBySourceEventKey.get(sourceEventKey);
  if (existing !== undefined) {
    return existing;
  }
  const nextSeq = state.lastSeq + 1;
  state.lastSeq = nextSeq;
  state.seqBySourceEventKey.set(sourceEventKey, nextSeq);
  return nextSeq;
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function numberValue(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function getLiveProtocolStreamingDeltaBatchState(
  record: PixCodeProtocolSessionRecord,
  deliveryKind?: PixCodeDeliveryKind,
): LiveProtocolStreamingDeltaBatch {
  let byDeliveryKind = liveProtocolStreamingDeltaBatches.get(record);
  if (!byDeliveryKind) {
    byDeliveryKind = new Map();
    liveProtocolStreamingDeltaBatches.set(record, byDeliveryKind);
  }
  const key = protocolEventSequenceKey(deliveryKind);
  const existing = byDeliveryKind.get(key);
  if (existing) {
    return existing;
  }
  const created: LiveProtocolStreamingDeltaBatch = {
    flushedFirstDeltaBatchKeys: new Set(),
    lastFlushAtByBatchKey: new Map(),
  };
  byDeliveryKind.set(key, created);
  return created;
}

function buildProtocolStreamingDeltaBatchKey(params: {
  assistantMessageId?: string;
  inputId?: string;
  kind: ProtocolStreamingDeltaKind;
  partId?: string;
  parentToolUseId?: string;
  toolCallId?: string;
}): string {
  return [
    params.kind,
    params.assistantMessageId ?? "",
    params.inputId ?? "",
    params.partId ?? "",
    params.parentToolUseId ?? "",
    params.toolCallId ?? "",
  ].join(":");
}

function readProtocolStreamingParentToolUseId(
  payload: Record<string, unknown>,
): string | undefined {
  const direct = stringValue(payload.parentToolUseId) ?? stringValue(payload.parentToolCallId);
  if (direct) {
    return direct;
  }
  const meta = asRecord(payload._meta);
  const pixcode = asRecord(meta.pixcode);
  const claudeCode = asRecord(meta.claudeCode);
  return (
    stringValue(meta.parentToolUseId) ??
    stringValue(meta.parentToolCallId) ??
    stringValue(pixcode.parentToolUseId) ??
    stringValue(pixcode.parentToolCallId) ??
    stringValue(claudeCode.parentToolUseId) ??
    stringValue(claudeCode.parentToolCallId)
  );
}

function timestampMsForProtocolEvent(event: SessionEvent): number {
  const timestampMs = event.timestamp.getTime();
  return Number.isFinite(timestampMs) ? timestampMs : 0;
}

function readStreamingDeltaBatchableEvent(
  event: SessionEvent,
): ProtocolStreamingDeltaBatchInfo | null {
  if (event.type !== SessionEventType.ModelStreaming) {
    return null;
  }
  const payload = asRecord(event.payload);
  const kind = stringValue(payload.kind) as ProtocolStreamingDeltaKind | undefined;
  if (kind !== "tool_input_delta" && kind !== "text_delta" && kind !== "reasoning_delta") {
    return null;
  }
  const delta = stringValue(payload.delta);
  if (!delta) {
    return null;
  }
  const assistantMessageId = stringValue(payload.assistantMessageId);
  const inputId = stringValue(payload.inputId);
  const partId = stringValue(payload.partId);
  const parentToolUseId = readProtocolStreamingParentToolUseId(payload);
  const toolCallId = stringValue(payload.toolCallId);
  if (kind === "tool_input_delta" && !toolCallId) {
    return null;
  }
  return {
    batchKey: buildProtocolStreamingDeltaBatchKey({
      assistantMessageId,
      inputId,
      kind,
      partId,
      parentToolUseId,
      toolCallId,
    }),
    delta,
    kind,
    maxChars:
      kind === "tool_input_delta"
        ? PROTOCOL_TOOL_INPUT_DELTA_BATCH_MAX_CHARS
        : PROTOCOL_TEXT_STREAMING_DELTA_BATCH_MAX_CHARS,
    shouldFlushFirstDelta:
      kind === "text_delta" || kind === "reasoning_delta" || kind === "tool_input_delta",
    timestampMs: timestampMsForProtocolEvent(event),
  };
}

function mergeProtocolStreamingDeltaBatch(
  batch: ProtocolStreamingDeltaBatch | undefined,
  event: SessionEvent,
  deltaInfo: ProtocolStreamingDeltaBatchInfo,
): ProtocolStreamingDeltaBatch {
  if (!batch || batch.batchKey !== deltaInfo.batchKey) {
    return {
      batchKey: deltaInfo.batchKey,
      delta: deltaInfo.delta,
      event,
      kind: deltaInfo.kind,
      maxChars: deltaInfo.maxChars,
      startedAtMs: deltaInfo.timestampMs,
      updatedAtMs: deltaInfo.timestampMs,
    };
  }
  return {
    batchKey: deltaInfo.batchKey,
    delta: `${batch.delta}${deltaInfo.delta}`,
    event,
    kind: deltaInfo.kind,
    maxChars: deltaInfo.maxChars,
    startedAtMs: batch.startedAtMs,
    updatedAtMs: deltaInfo.timestampMs,
  };
}

function materializeProtocolStreamingDeltaBatch(batch: ProtocolStreamingDeltaBatch): SessionEvent {
  const payload = asRecord(batch.event.payload);
  return {
    ...batch.event,
    payload: {
      ...payload,
      delta: batch.delta,
    },
  };
}

function rememberProtocolStreamingDeltaBatchFlush(
  lastFlushAtByBatchKey: Map<string, number>,
  batch: ProtocolStreamingDeltaBatch,
): void {
  lastFlushAtByBatchKey.set(batch.batchKey, batch.updatedAtMs);
}

function shouldFlushProtocolStreamingDeltaBatchForInterval(
  batch: ProtocolStreamingDeltaBatch,
  lastFlushAtByBatchKey: Map<string, number>,
): boolean {
  const lastFlushAt = lastFlushAtByBatchKey.get(batch.batchKey);
  if (lastFlushAt === undefined) {
    return false;
  }
  // The streaming function call of the active task cannot only output packets according to the 4KB byte budget.
  // Single-line JSON parameters will stay at the protocol boundary for a long time, which means that the tool card parameters will no longer be updated in a streaming manner.
  const maxIntervalMs =
    batch.kind === "tool_input_delta"
      ? PROTOCOL_TOOL_INPUT_DELTA_BATCH_MAX_INTERVAL_MS
      : PROTOCOL_TEXT_STREAMING_DELTA_BATCH_MAX_INTERVAL_MS;
  return batch.updatedAtMs - lastFlushAt >= maxIntervalMs;
}

function markStreamedToolInputIfPresent(
  mappedEvent: PixCodeSessionEvent,
  toolInputTransmissions: PixCodeProtocolToolInputTransmissionState,
): void {
  if (mappedEvent.type !== "model.streaming") {
    return;
  }
  const payload = asRecord(mappedEvent.payload);
  if (payload.kind !== "tool_call" || !("input" in payload)) {
    return;
  }
  const toolCallId = stringValue(payload.toolCallId);
  if (!toolCallId) {
    return;
  }
  toolInputTransmissions.streamedToolCallIdsWithInput.add(toolCallId);
}

function omitDuplicateScheduledToolInput(
  event: SessionEvent,
  mappedEvent: PixCodeSessionEvent,
  toolInputTransmissions: PixCodeProtocolToolInputTransmissionState,
): PixCodeSessionEvent {
  markStreamedToolInputIfPresent(mappedEvent, toolInputTransmissions);
  if (event.type !== SessionEventType.ToolCallScheduled || mappedEvent.type !== "tool.updated") {
    return mappedEvent;
  }
  const payload = asRecord(mappedEvent.payload);
  if (payload.kind !== "scheduled" || !("input" in payload)) {
    return mappedEvent;
  }
  const toolCallId = stringValue(payload.toolCallId);
  if (!toolCallId || !toolInputTransmissions.streamedToolCallIdsWithInput.has(toolCallId)) {
    return mappedEvent;
  }

  const nextPayload: Record<string, unknown> = { ...payload };
  const input = nextPayload.input;
  delete nextPayload.input;
  nextPayload.inputByteLength = measureJsonBytes(input);
  nextPayload.inputOmitted = true;
  nextPayload.inputRef = "model_stream";
  // Performance fix: AI SDK's tool_call has delivered complete input in model.streaming;
  // Scheduled is just the life cycle boundary. Repeatedly carrying large Write/Edit parameters will double the stdio and renderer amplification.
  return {
    ...mappedEvent,
    payload: nextPayload,
  };
}

function mapProtocolPromptAttachments(
  attachments: unknown[] | undefined,
): TurnAttachment[] | undefined {
  const mapped = (attachments ?? [])
    .map(mapProtocolPromptAttachment)
    .filter((attachment): attachment is TurnAttachment => attachment !== undefined);
  return mapped.length > 0 ? mapped : undefined;
}

function mapProtocolPromptAttachment(attachment: unknown): TurnAttachment | undefined {
  const record = asRecord(attachment);
  const kind = stringValue(record.kind);
  const filename = stringValue(record.filename) ?? "attachment";
  const localPath = stringValue(record.localPath);
  const mimeType = stringValue(record.mimeType);
  const isPdf =
    kind === "pdf" || mimeType?.split(";", 1)[0]?.trim().toLowerCase() === "application/pdf";
  // The GUI protocol attachment uses kind/localPath/dataBase64, while the core runtime only recognizes type/path/content.
  // Here, semantic conversion is completed at the protocol boundary to avoid leaking the renderer's transmission format into the agent.
  // Display meta-information (filename/mimeType/sizeBytes) with fidelity and transparent transmission at protocol boundaries,
  // Attachment display for TurnStarted events and v4 userInput rows no longer relies on basename/extension inference.
  const displayMeta = {
    filename,
    ...(mimeType ? { mimeType } : {}),
    ...(typeof record.sizeBytes === "number" ? { sizeBytes: record.sizeBytes } : {}),
  };
  if (isPdf) {
    if (localPath) {
      return { path: localPath, type: "pdf", ...displayMeta };
    }
    const dataBase64 = stringValue(record.dataBase64);
    return dataBase64
      ? {
          content: `data:application/pdf;base64,${dataBase64}`,
          path: filename,
          type: "pdf",
          ...displayMeta,
        }
      : undefined;
  }
  if (kind === "image") {
    if (localPath) {
      return { path: localPath, type: "image", ...displayMeta };
    }
    const dataBase64 = stringValue(record.dataBase64);
    const mimeType = stringValue(record.mimeType) ?? "image/*";
    return dataBase64
      ? {
          content: `data:${mimeType};base64,${dataBase64}`,
          path: filename,
          type: "image",
          ...displayMeta,
        }
      : undefined;
  }

  // video: localPath zero copy (the agent reads the file for size verification); the dataBase64 group data URL inline on the Web side.
  if (kind === "video") {
    if (localPath) {
      return { path: localPath, type: "video", ...displayMeta };
    }
    const dataBase64 = stringValue(record.dataBase64);
    const mimeType = stringValue(record.mimeType) ?? "video/mp4";
    return dataBase64
      ? {
          content: `data:${mimeType};base64,${dataBase64}`,
          path: filename,
          type: "video",
          ...displayMeta,
        }
      : undefined;
  }

  if (kind === "file" || kind === "audio") {
    if (localPath) {
      return {
        path: localPath,
        ...(kind === "file" &&
        (stringValue(record.sourceKind) === "clipboard-text" ||
          stringValue(record.sourceKind) === "topic-history")
          ? { sourceKind: stringValue(record.sourceKind) as "clipboard-text" | "topic-history" }
          : {}),
        type: "file",
        ...displayMeta,
      };
    }
    const textContent = stringValue(record.textContent);
    if (textContent !== undefined) {
      return {
        content: textContent,
        path: filename,
        type: "file",
        ...displayMeta,
      };
    }
    const decoded = decodeTextProtocolAttachment(record);
    return decoded !== undefined
      ? { content: decoded, path: filename, type: "file", ...displayMeta }
      : undefined;
  }

  return undefined;
}

function decodeTextProtocolAttachment(record: Record<string, unknown>): string | undefined {
  const dataBase64 = stringValue(record.dataBase64);
  if (!dataBase64) return undefined;
  const sizeBytes = numberValue(record.sizeBytes);
  if (sizeBytes !== undefined && sizeBytes > 64 * 1024) return undefined;
  try {
    return Buffer.from(dataBase64, "base64").toString("utf8");
  } catch {
    return undefined;
  }
}

function shouldHideProtocolSessionEvent(
  record: PixCodeProtocolSessionRecord,
  event: SessionEvent,
): boolean {
  const payload = asRecord(event.payload);
  const querySource = stringValue(payload.querySource);
  if (event.type === "model_request" && querySource === "session_title") {
    return true;
  }
  if (event.type === "model_network_status" && querySource === "session_title") {
    // model_network_status cannot be hidden with the global suppress flag generated by the header:
    // When the title request is retried, the retry event of the concurrent main request will also be swallowed, resulting in the retry count not being visible in the lower right corner of the app input box.
    // The status event takes querySource and only hides the title to generate its own network status.
    return true;
  }
  if (event.type === "model_complete" && querySource === "session_title") {
    return true;
  }
  return false;
}

function mapProtocolSessionEvent(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
  event: SessionEvent,
  deliveryKind?: PixCodeDeliveryKind,
  options: {
    toolInputTransmissions?: PixCodeProtocolToolInputTransmissionState;
  } = {},
): PixCodeSessionEvent | null {
  if (shouldHideProtocolSessionEvent(record, event)) {
    return null;
  }
  if (!shouldExposeSessionEventToProtocol(event)) {
    const payload = asRecord(event.payload);
    context.logger?.debug("PixCode Protocol session event filtered", {
      event: "pixcode_protocol.session_event.filtered",
      eventId: String(event.id),
      module: "bootstrap.pixcode_protocol",
      payloadKind: stringValue(payload.kind),
      sessionEventSequenceNumber: event.sequenceNumber,
      sessionEventType: event.type,
      sessionId: String(event.sessionId),
      turnId: event.turnId ? String(event.turnId) : undefined,
    });
    return null;
  }
  // The sequenceNumber of eventStore is the internal full ledger, including the
  // tool_input_delta and other high-frequency model intermediate states. The seq of PixCode Protocol is the recovery key of UI/replay.
  // Must be re-numbered consecutively according to the "actual visible event stream of the protocol", and the internal sequenceNumber cannot be directly exposed.
  // The subagent mirror/live-only event with sequenceNumber=0 does not enter the parent eventStore and must
  // Independent seqs are allocated according to eventId, and the same mapping number 0 cannot be reused for all.
  const protocolSeq = assignProtocolEventSeq(record, event, deliveryKind);
  const mappedEvent = mapSessionEventForProtocol(event, deliveryKind, {
    seq: protocolSeq,
  });
  if (!mappedEvent) {
    return null;
  }
  return omitDuplicateScheduledToolInput(
    event,
    mappedEvent,
    options.toolInputTransmissions ?? getProtocolToolInputTransmissionState(record, deliveryKind),
  );
}

async function readProtocolSessionEvents(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
  deliveryKind?: PixCodeDeliveryKind,
  options: { afterSeq?: number; limit?: number } = {},
): Promise<PixCodeSessionEvent[]> {
  const events = await record.eventStore.getEvents(record.app.sessionId as SessionId);
  const visibleEvents: PixCodeSessionEvent[] = [];
  const toolInputTransmissions: PixCodeProtocolToolInputTransmissionState = {
    streamedToolCallIdsWithInput: new Set(),
  };
  let pendingStreamingDeltaBatch: ProtocolStreamingDeltaBatch | undefined;
  const flushedFirstDeltaBatchKeys = new Set<string>();
  const lastFlushAtByBatchKey = new Map<string, number>();
  const pushMappedEvent = (event: SessionEvent): void => {
    const mappedEvent = mapProtocolSessionEvent(context, record, event, deliveryKind, {
      toolInputTransmissions,
    });
    if (!mappedEvent) return;
    if (options.afterSeq !== undefined && mappedEvent.seq <= options.afterSeq) return;
    visibleEvents.push(mappedEvent);
  };
  const flushPendingStreamingDeltaBatch = (): void => {
    if (!pendingStreamingDeltaBatch) {
      return;
    }
    rememberProtocolStreamingDeltaBatchFlush(lastFlushAtByBatchKey, pendingStreamingDeltaBatch);
    pushMappedEvent(materializeProtocolStreamingDeltaBatch(pendingStreamingDeltaBatch));
    pendingStreamingDeltaBatch = undefined;
  };
  const resetPendingStreamingDeltaBatch = (): void => {
    flushPendingStreamingDeltaBatch();
    flushedFirstDeltaBatchKeys.clear();
    lastFlushAtByBatchKey.clear();
  };
  for (const event of events) {
    if (
      shouldHideProtocolSessionEvent(record, event) ||
      !shouldExposeSessionEventToProtocol(event)
    ) {
      resetPendingStreamingDeltaBatch();
      pushMappedEvent(event);
      continue;
    }
    const deltaInfo = readStreamingDeltaBatchableEvent(event);
    if (deltaInfo) {
      if (
        pendingStreamingDeltaBatch &&
        pendingStreamingDeltaBatch.batchKey !== deltaInfo.batchKey
      ) {
        flushPendingStreamingDeltaBatch();
      }
      pendingStreamingDeltaBatch = mergeProtocolStreamingDeltaBatch(
        pendingStreamingDeltaBatch,
        event,
        deltaInfo,
      );
      if (deltaInfo.shouldFlushFirstDelta && !flushedFirstDeltaBatchKeys.has(deltaInfo.batchKey)) {
        flushPendingStreamingDeltaBatch();
        flushedFirstDeltaBatchKeys.add(deltaInfo.batchKey);
        continue;
      }
      if (
        pendingStreamingDeltaBatch.delta.length >= pendingStreamingDeltaBatch.maxChars ||
        shouldFlushProtocolStreamingDeltaBatchForInterval(
          pendingStreamingDeltaBatch,
          lastFlushAtByBatchKey,
        )
      ) {
        flushPendingStreamingDeltaBatch();
      }
      continue;
    }
    resetPendingStreamingDeltaBatch();
    pushMappedEvent(event);
  }
  flushPendingStreamingDeltaBatch();
  return options.limit ? visibleEvents.slice(-options.limit) : visibleEvents;
}

async function getProtocolEventSeq(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
  deliveryKind?: PixCodeDeliveryKind,
): Promise<number> {
  await readProtocolSessionEvents(context, record, deliveryKind);
  return getProtocolEventSequenceState(record, deliveryKind).lastSeq;
}

function logProtocolSessionEventSent(
  context: PixCodeProtocolAgentServerContext,
  sourceEvent: SessionEvent,
  mappedEvent: PixCodeSessionEvent,
): void {
  const payload =
    typeof mappedEvent.payload === "object" && mappedEvent.payload !== null
      ? (mappedEvent.payload as Record<string, unknown>)
      : {};
  const protocolMessage = {
    method: "session/event",
    params: mappedEvent,
  };
  context.logger?.debug("PixCode Protocol session event sent", {
    deliveryKind: mappedEvent.deliveryKind,
    event: "pixcode_protocol.session_event.sent",
    eventId: mappedEvent.eventId,
    method: "session/event",
    module: "bootstrap.pixcode_protocol",
    payloadKeys: Object.keys(payload).sort(),
    payloadKind: typeof payload.kind === "string" ? payload.kind : undefined,
    payloadSummary: summarizeProtocolPayload(payload),
    protocolMessageBytes: measureJsonBytes(protocolMessage),
    protocolPayloadBytes: measureJsonBytes(mappedEvent.payload),
    protocolEventType: mappedEvent.type,
    protocolSeq: mappedEvent.seq,
    sessionEventSequenceNumber: sourceEvent.sequenceNumber,
    sessionEventType: sourceEvent.type,
    sessionId: mappedEvent.sessionId,
    turnId: mappedEvent.turnId,
  });
}

function summarizeProtocolPayload(payload: Record<string, unknown>): Record<string, unknown> {
  const summary: Record<string, unknown> = {};
  copyStringFields(summary, payload, [
    "action",
    "anchorId",
    "assistantMessageId",
    "inputId",
    "kind",
    "queryId",
    "reason",
    "requestId",
    "resultPartId",
    "source",
    "status",
    "taskId",
    "terminalId",
    "toolCallId",
    "toolName",
  ]);
  copyBooleanFields(summary, payload, ["concurrentSafe", "destructive", "done", "readOnly"]);
  copyNumberFields(summary, payload, [
    "durationMs",
    "elapsedMs",
    "outputBytes",
    "stderrBytes",
    "stdoutBytes",
    "tokenCount",
    "toolCallCount",
  ]);
  copyByteLength(summary, payload, "content", "contentBytes");
  copyByteLength(summary, payload, "delta", "deltaBytes");
  copyByteLength(summary, payload, "input", "inputBytes");
  copyByteLength(summary, payload, "outputTail", "outputTailBytes");
  copyByteLength(summary, payload, "previousTarget", "previousTargetBytes");
  copyByteLength(summary, payload, "response", "responseBytes");
  copyByteLength(summary, payload, "result", "resultBytes");
  copyByteLength(summary, payload, "stderrTail", "stderrTailBytes");
  copyByteLength(summary, payload, "stdoutTail", "stdoutTailBytes");
  copyByteLength(summary, payload, "target", "targetBytes");
  copyObjectKeySummary(summary, payload, "input", "input");
  copyObjectKeySummary(summary, payload, "requestHeaders", "requestHeader");
  copyObjectKeySummary(summary, payload, "responseHeaders", "responseHeader");
  copyObjectKeySummary(summary, payload, "result", "result");
  copySmallObject(summary, payload, "usage");
  copyContextUsageBreakdownSummary(summary, payload);
  return summary;
}

function copyStringFields(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
  keys: string[],
): void {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string" && value.length > 0) {
      target[key] = value;
    }
  }
}

function copyBooleanFields(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
  keys: string[],
): void {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "boolean") {
      target[key] = value;
    }
  }
}

function copyNumberFields(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
  keys: string[],
): void {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      target[key] = value;
    }
  }
}

function copyByteLength(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
  sourceKey: string,
  targetKey: string,
): void {
  if (source[sourceKey] !== undefined) {
    target[targetKey] = measureJsonBytes(source[sourceKey]);
  }
}

function copyObjectKeySummary(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
  sourceKey: string,
  targetPrefix: string,
): void {
  const value = source[sourceKey];
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return;
  }
  const keys = Object.keys(value).sort();
  target[`${targetPrefix}KeyCount`] = keys.length;
  target[`${targetPrefix}Keys`] = keys.slice(0, 20);
}

function copySmallObject(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
  sourceKey: string,
): void {
  const value = source[sourceKey];
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return;
  }
  if (measureJsonBytes(value) <= 1024) {
    target[sourceKey] = value;
  }
}

function copyContextUsageBreakdownSummary(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
): void {
  const value = source.contextUsageBreakdown;
  if (!Array.isArray(value)) {
    return;
  }
  target.contextUsageBreakdownCount = value.length;
  target.contextUsageBreakdownSources = value
    .map((item) => asRecord(item).source)
    .filter((source): source is string => typeof source === "string")
    .slice(0, 20);
}

function measureJsonBytes(value: unknown): number {
  try {
    return Buffer.byteLength(JSON.stringify(value) ?? "null", "utf8");
  } catch {
    return 0;
  }
}

function slugifyImportedSession(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
  return slug.length > 0 ? slug : "imported-session";
}

function isImportedHistoryMessage(
  message: MessageWithParts,
  source: NonNullable<PixCodeSessionCreateParams["importedHistory"]>["source"],
): boolean {
  const messageId = String(message.info.id);
  if (/^msg_import_\d+$/u.test(messageId) || messageId.startsWith("msg_claude-import-")) {
    return true;
  }
  const messageMetadata = asRecord((message.info as unknown as { metadata?: unknown }).metadata);
  if (messageMetadata.migrationSource === source) {
    return true;
  }
  return message.parts.some((part) => {
    const partMetadata = asRecord((part as unknown as { metadata?: unknown }).metadata);
    return partMetadata.migrationSource === source;
  });
}

async function removePreviousImportedSessionHistory(params: {
  sessionStore: NonNullable<PixCodeProtocolAgentServerContext["deps"]["sessionStore"]>;
  sessionId: SessionId;
  source: NonNullable<PixCodeSessionCreateParams["importedHistory"]>["source"];
}): Promise<number> {
  const existingMessages = await params.sessionStore.messages({
    sessionID: params.sessionId,
  });
  let removedCount = 0;
  for (const message of existingMessages) {
    if (!isImportedHistoryMessage(message, params.source)) {
      continue;
    }
    // The old import version reused global fixed IDs such as msg_import_0/msg_import_1.
    // The second imported session will change and bind the message of the previous session through the upsert of saveMessage.
    // and retains the old time_created, eventually causing the session string message, order to be reversed, or reverted to empty. Just clean before reimporting
    // The migrated messages of the current session retain the actual messages that the user continues to chat in the imported session.
    await params.sessionStore.removeMessage({
      sessionID: params.sessionId,
      messageID: message.info.id,
    });
    removedCount += 1;
  }
  return removedCount;
}

async function persistImportedSessionHistory(params: {
  context: PixCodeProtocolAgentServerContext;
  record: PixCodeProtocolSessionRecord;
  sessionId: SessionId;
  createParams: PixCodeSessionCreateParams;
}): Promise<void> {
  const importedHistory = params.createParams.importedHistory;
  const sessionStore = params.context.deps.sessionStore;
  if (!importedHistory) return;
  if (!sessionStore) {
    throw new ProtocolRequestError(-32003, "Cannot import session history without session store");
  }

  const workspace = params.record.workspace;
  const workspaceIdentity = workspace.workspaceIdentity?.trim();
  const now = Date.now();
  const createdAt =
    importedHistory.createdAt ??
    (importedHistory.source === "claudeCode"
      ? importedHistory.messages[0]?.timestamp
      : undefined) ??
    now;
  const updatedAt =
    importedHistory.source === "claudeCode"
      ? (importedHistory.updatedAt ?? importedHistory.messages.at(-1)?.timestamp ?? createdAt)
      : createdAt;
  // History import does not execute the model; message content is preserved when unbound, and cannot require the current selection or forge message sources.
  const currentModel = optionalModelSelectionFromString(params.record.app.getModel());
  const providerId = currentModel?.providerId as ModelProviderId | undefined;
  const modelId = currentModel?.modelId as ModelId | undefined;

  if (importedHistory.source === "sharedContext") {
    if (!sessionStore.commitSharedContextImportBundle) {
      throw new ProtocolRequestError(
        -32003,
        "Shared context import requires atomic session storage",
      );
    }
    const messageId = createMessageId(`${params.sessionId}_shared_context`);
    const importedAt = importedHistory.createdAt ?? now;
    const contextId =
      importedHistory.provenance.contextId ?? `legacy-shared-context-${params.sessionId}`;
    const contextStatus = importedHistory.provenance.status ?? "pending";
    await sessionStore.commitSharedContextImportBundle({
      session: {
        id: params.sessionId,
        projectID: projectIdFromDirectory(workspace.workspacePath),
        workspaceID: workspaceIdentity as WorkspaceId | undefined,
        traceID: params.record.traceContext.traceId,
        slug: slugifyImportedSession(params.sessionId),
        directory: workspace.workspacePath,
        path: workspace.workspacePath,
        title: importedHistory.title,
        titleSource: "custom",
        version: params.context.deps.version ?? "0.0.0",
        permission: { mode: params.record.app.getMode() },
        time: { created: importedAt, updated: importedAt },
      },
      contextMessage: {
        info: {
          id: messageId,
          sessionID: params.sessionId,
          role: "user",
          time: { created: importedAt },
          agent: "pixcode-agent",
          // When merging new shares and importing them, the old model fields are still used, which not only references invalid variables, but also loses unbound semantics.
          // Shares the structured selection contract with normal import; import does not require the model to be executable.
          ...(currentModel ? { modelSelection: currentModel } : {}),
          synthetic: true,
          source: "shared_context",
          visibility: "model-only",
          semantics: {
            origin: "import",
            kind: "shared_context",
            source: "conversation_share",
            uiVisibility: "hidden",
            providerVisibility: "visible",
            transcriptVisibility: "visible",
          },
          metadata: {
            shareId: importedHistory.provenance.shareId,
            contextId,
            sharedContextStatus: contextStatus,
          },
        },
        parts: [
          {
            id: createPartId(`${params.sessionId}_shared_context_text`),
            sessionID: params.sessionId,
            messageID: messageId,
            type: "text",
            text: importedHistory.markdown,
            time: { start: importedAt, end: importedAt },
            metadata: { sharedContext: true },
          },
        ],
      },
      provenance: {
        // session_entry.id is the primary key of the whole database (see sqlite-session-store.ts for similar fixes)
        // fork command fact), the old template only contains shareId. Import the same share into the second
        // When working in workspace, the deduplication of (shareCode, workspaceKey) does not hit, and the markers are also on their own.
        // There is no conflict in the workspace. The on conflict(id) of saveSessionEntry replaces the first session’s
        // The provenance is bound to the new session, and the shared context record of the old session disappears silently.
        // Verification: All reads go through (session_id, type) + data.contextId, and there is no reverse check based on id.
        // Therefore, the coexistence of old and new IDs is safe and no data migration is required.
        id: `v4_shared_context_import:${params.sessionId}:${importedHistory.provenance.shareId}`,
        sessionID: params.sessionId,
        type: "v4/shared_context_import",
        time: { created: importedAt, updated: importedAt },
        data: {
          ...importedHistory.provenance,
          contextId,
          status: contextStatus,
        },
      },
    });
    return;
  }

  await sessionStore.createSession({
    id: params.sessionId,
    projectID: projectIdFromDirectory(workspace.workspacePath),
    // The import session will resume immediately after it is created; the current identity must be downloaded first to avoid degenerating into path isolation during recovery.
    workspaceID: workspaceIdentity as WorkspaceId | undefined,
    traceID: params.record.traceContext.traceId,
    slug: slugifyImportedSession(params.sessionId),
    directory: workspace.workspacePath,
    path: workspace.workspacePath,
    title: importedHistory.title?.trim() || "Imported session",
    titleSource: "custom",
    version: params.context.deps.version ?? "0.0.0",
    permission: {
      mode: params.record.app.getMode(),
    },
    time: {
      created: createdAt,
      updated: Math.max(createdAt, updatedAt),
    },
  });

  const removedMessageCount = await removePreviousImportedSessionHistory({
    sessionStore,
    sessionId: params.sessionId,
    source: importedHistory.source,
  });
  let lastUserMessageId: MessageId | undefined;
  let lastImportedMessageTimestamp = createdAt - 1;
  for (const [index, message] of importedHistory.messages.entries()) {
    const rawTimestamp = message.timestamp ?? createdAt + index;

    // sessionStore reads messages sorted by time_created. If assistant time is earlier than user,
    // The UI will display the import session with assistant at the top and user at the bottom. The import boundary is based on array order.
    // Only converge the timestamps to a monotonically increasing value before writing to the database, leaving the message content and roles unchanged.
    const timestamp =
      rawTimestamp > lastImportedMessageTimestamp ? rawTimestamp : lastImportedMessageTimestamp + 1;
    lastImportedMessageTimestamp = timestamp;
    const messageId = createMessageId(`${params.sessionId}_import_${index}`);
    if (message.role === "user") {
      lastUserMessageId = messageId;
      await sessionStore.saveMessage({
        id: messageId,
        sessionID: params.sessionId,
        role: "user",
        time: { created: timestamp },
        agent: "pixcode-agent",
        ...(currentModel ? { modelSelection: currentModel } : {}),
        metadata: { migrationSource: importedHistory.source },
      });
    } else {
      await sessionStore.saveMessage({
        id: messageId,
        sessionID: params.sessionId,
        role: "assistant",
        time: { created: timestamp, completed: timestamp },
        parentID:
          lastUserMessageId ?? createMessageId(`${params.sessionId}_import_parent_${index}`),
        ...(currentModel ? { modelId, providerId } : {}),
        mode: params.record.app.getMode(),
        agent: "pixcode-agent",
        path: {
          cwd: workspace.workspacePath,
          root: workspace.workspacePath,
        },
        cost: 0,
        tokens: {
          input: 0,
          output: 0,
          reasoning: 0,
          cache: { read: 0, write: 0 },
        },
        finish: "stop",
      });
    }
    await sessionStore.savePart({
      id: createPartId(`${params.sessionId}_import_${index}_text`),
      sessionID: params.sessionId,
      messageID: messageId,
      type: "text",
      text: message.content,
      time: { start: timestamp, end: timestamp },
      metadata: { migrationSource: importedHistory.source },
    });
  }

  params.context.logger?.info("PixCode Protocol imported history persisted", {
    event: "pixcode_protocol.session_import.persisted",
    messageCount: importedHistory.messages.length,
    module: "bootstrap.pixcode_protocol",
    removedMessageCount,
    sessionId: params.sessionId,
    source: importedHistory.source,
    workspaceKey: workspace.workspaceKey,
    workspacePath: workspace.workspacePath,
  });
}

export async function createSession(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
  trace?: PixCodeProtocolTrace,
) {
  return createSessionWithProjection(context, rawParams, trace, async (record) => {
    const result = await snapshotWithDiagnostics(context, record);
    return {
      value: result.snapshot,
      phaseDurationsMs: result.phaseDurationsMs,
      messageCount: result.snapshot.messages.length,
    };
  });
}

/** Only records are required for V4 creation; do not force parsing of empty models for discarded legacy snapshots. */
export async function createSessionRecordForV4(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
) {
  return createSessionWithProjection(context, rawParams, undefined, async (record) => ({
    value: { sessionId: record.app.sessionId },
  }));
}

async function createSessionWithProjection<T>(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
  trace: PixCodeProtocolTrace | undefined,
  project: (
    record: PixCodeProtocolSessionRecord,
  ) => Promise<{ value: T; phaseDurationsMs?: SnapshotPhaseDurationsMs; messageCount?: number }>,
): Promise<T> {
  const params = parseParams(pixcodeSessionCreateParamsSchema, rawParams);
  const sessionId = (params.sessionId ?? createSessionId()) as SessionId;
  const claims = (context.sessionCreationIds ??= new Set<string>());
  // Host reservation only determines identity and ownership, and cannot overwrite existing/soft-deleted/created sessions in the CLI.
  // Occupy the ID before any await to prevent native and V4 from concurrently materializing the same runtime.
  if (context.sessions.has(sessionId) || claims.has(sessionId))
    throw new ProtocolRequestError(-32602, "sessionId already exists");
  claims.add(sessionId);
  try {
    if (await context.deps.sessionStore?.getSession(sessionId))
      throw new ProtocolRequestError(-32602, "sessionId already exists");
    let result!: T;
    await getSessionLifecycle(context).initialize(
      sessionId,
      async () => {
        result = await materializeCreatedSession(context, { ...params, sessionId }, trace, project);
      },
      params.workspace,
      "create",
    );
    return result;
  } finally {
    claims.delete(sessionId);
  }
}

async function materializeCreatedSession<T>(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
  trace: PixCodeProtocolTrace | undefined,
  project: (
    record: PixCodeProtocolSessionRecord,
  ) => Promise<{ value: T; phaseDurationsMs?: SnapshotPhaseDurationsMs; messageCount?: number }>,
): Promise<T> {
  const params = parseParams(pixcodeSessionCreateParamsSchema, rawParams);
  const startedAt = Date.now();
  const sessionId = params.sessionId! as SessionId;
  const workspace = params.workspace;
  context.logger?.info("PixCode Protocol session/create started", {
    event: "pixcode_protocol.session_create.started",
    hasInitialModel: params.model !== undefined,
    hasInitialThoughtLevel: params.thoughtLevel !== undefined,
    inboundTraceId: trace?.traceId,
    module: "bootstrap.pixcode_protocol",
    persistence: params.persistence,
    sessionId,
    status: "started",
    workspaceKey: workspace.workspaceKey,
    workspacePath: workspace.workspacePath,
  });
  const recordStartedAt = Date.now();
  const record = await materializeSessionRecord(
    context,
    { ...params, workspace },
    sessionId,
    false,
    { kind: "host" },
    trace,
  );
  const recordCreateDurationMs = Date.now() - recordStartedAt;
  context.assertServing?.();
  let setInitialModelDurationMs: number | undefined;
  let setInitialThoughtLevelDurationMs: number | undefined;
  let snapshotDurationMs = 0;
  let snapshotPhaseDurationsMs: SnapshotPhaseDurationsMs | undefined;
  const initialModel = params.model;
  const initialThoughtLevel = params.thoughtLevel;
  try {
    await runSessionModelConfigMutation(record.app, async () => {
      if (initialModel) {
        const setInitialModelStartedAt = Date.now();
        await record.app.setModel(formatProtocolModelSelection(initialModel));
        setInitialModelDurationMs = Date.now() - setInitialModelStartedAt;
        record.stateRevision++;
      }
      const supportedInitialThoughtLevel = resolveSupportedAppThoughtLevel(
        record.app,
        initialThoughtLevel,
      );
      if (supportedInitialThoughtLevel) {
        // The app has taken over the default model/thought depth persistence, and session/create will explicitly pass in thoughtLevel.
        // Workspace Preferences must be read persistent: read-only Agent memory will lose the user's last selection after restart.
        const setInitialThoughtLevelStartedAt = Date.now();
        await record.app.setThoughtLevel(supportedInitialThoughtLevel);
        setInitialThoughtLevelDurationMs = Date.now() - setInitialThoughtLevelStartedAt;
        record.stateRevision++;
      } else if (initialThoughtLevel) {
        // workspace default thoughtLevel may come from previous model. When a new session inherits another model,
        // Unsupported gears cannot be forced into the runtime, otherwise Unsupported reasoning effort will be thrown during the creation phase.
        context.logger?.warn("PixCode Protocol session/create skipped unsupported thought level", {
          event: "pixcode_protocol.session_create.thought_level_skipped",
          module: "bootstrap.pixcode_protocol",
          requestedThoughtLevel: initialThoughtLevel,
          sessionId,
          supportedThoughtLevels: record.app.listThoughtLevels(),
          workspaceKey: workspace.workspaceKey,
          workspacePath: workspace.workspacePath,
        });
      }
    });
    if (params.importedHistory) {
      // In the past, history import only wrote legacy snapshot, and taskId was not the real protocol sessionId.
      // setModel/sendPrompt will hit a runtime that does not exist. Here, the history is written to sessionStore and resumed during the creation period.
      // Let the import result be a PixCode session that can be continued and cut between models from the first moment.
      await persistImportedSessionHistory({
        context,
        record,
        sessionId,
        createParams: params,
      });
      await record.app.resume();
      record.stateRevision++;
    }
    const snapshotStartedAt = Date.now();
    const createdSnapshotResult = await project(record);
    const createdSnapshot = createdSnapshotResult.value;
    snapshotPhaseDurationsMs = createdSnapshotResult.phaseDurationsMs;
    snapshotDurationMs = Date.now() - snapshotStartedAt;
    context.logger?.info("PixCode Protocol session/create completed", {
      durationMs: Date.now() - startedAt,
      event: "pixcode_protocol.session_create.completed",
      hasInitialModel: initialModel !== undefined,
      hasInitialThoughtLevel: initialThoughtLevel !== undefined,
      messageCount: createdSnapshotResult.messageCount,
      module: "bootstrap.pixcode_protocol",
      persistence: params.persistence,
      recordCreateDurationMs,
      rootTraceId: record.traceContext.traceId,
      sessionId,
      setInitialModelDurationMs,
      setInitialThoughtLevelDurationMs,
      snapshotPhaseDurationsMs,
      snapshotDurationMs,
      status: "completed",
      workspaceKey: workspace.workspaceKey,
      workspacePath: workspace.workspacePath,
    });
    context.assertServing?.();
    return createdSnapshot;
  } catch (error) {
    context.logger?.warn("PixCode Protocol session/create failed", {
      durationMs: Date.now() - startedAt,
      errorMessage: error instanceof Error ? error.message : String(error),
      event: "pixcode_protocol.session_create.failed",
      module: "bootstrap.pixcode_protocol",
      persistence: params.persistence,
      recordCreateDurationMs,
      rootTraceId: record.traceContext.traceId,
      sessionId,
      setInitialModelDurationMs,
      setInitialThoughtLevelDurationMs,
      snapshotPhaseDurationsMs,
      snapshotDurationMs,
      status: "failed",
      workspaceKey: workspace.workspaceKey,
      workspacePath: workspace.workspacePath,
    });
    // Temporary projections are not retained if the new creation fails; historical projections that fail to be restored are managed by the gateway itself.
    context.v4Gateway?.disposeSession(sessionId);
    // The life cycle owner uniformly cleans up semi-initialized instances; it cannot swallow close and allows re-creation after failure.
    throw error;
  }
}

export interface ActivatedSessionForResume {
  record: PixCodeProtocolSessionRecord;
  knownSession?: SessionInfo;
  /** Only used to start this V4 hydration, no record written or cross-request cache. */
  persistedMessages?: MessageWithParts[];
}

/** Only remove the record that failed this time; do not delete the persistent history or gateway publisher. */
export async function discardFailedSessionResume(
  context: PixCodeProtocolAgentServerContext,
  sessionId: string,
  record: PixCodeProtocolSessionRecord,
): Promise<void> {
  if (context.sessions.get(sessionId) !== record) return;
  await discardSessionRuntime(context, sessionId);
}

/**
 * Only the session runtime life cycle is restored and no protocol representation is materialized.
 *
 * V4 cold subscription used to reuse resumeSession. Although the return value will be directly discarded, it will still be a large history.
 * Build a complete legacy snapshot. Runtime activation and legacy representation are two responsibilities; reserved here
 * The original order and side effects before the snapshot allow V4 to then hydrate with its own durable projection.
 */
export async function activateSessionForResume(
  context: PixCodeProtocolAgentServerContext,
  params: PixCodeSessionResumeParams,
  options: { reusePersistedMessages?: boolean; persistedMessages?: MessageWithParts[] } = {},
): Promise<ActivatedSessionForResume> {
  let activated: ActivatedSessionForResume | undefined;
  await getSessionLifecycle(context).initialize(
    params.sessionId,
    async () => {
      activated = await activateSessionRuntime(context, params, options);
    },
    params.workspace,
  );
  const record = activated?.record ?? context.sessions.get(params.sessionId);
  if (!record) throw new Error("Session runtime unavailable after initialization");
  return activated ?? { record };
}

/** Lifecycle owner-specific initialization execution surface; external recovery must call activateSessionForResume. */
export async function activateSessionRuntime(
  context: PixCodeProtocolAgentServerContext,
  params: PixCodeSessionResumeParams,
  options: { reusePersistedMessages?: boolean; persistedMessages?: MessageWithParts[] } = {},
): Promise<ActivatedSessionForResume> {
  const resumeStartedAt = Date.now();
  const activeBeforeWait = context.sessions.has(params.sessionId);
  context.logger?.debug("PixCode Protocol session resume started", {
    activeBeforeWait,
    event: "pixcode_protocol.session.resume_started",
    hasSessionStore: Boolean(context.deps.sessionStore),
    module: "bootstrap.pixcode_protocol",
    sessionId: params.sessionId,
  });
  const existing = context.sessions.get(params.sessionId);
  if (existing) {
    return { record: existing };
  }
  let session = await getPersistedSession(context, params.sessionId);
  if (!session || session.time.deleted !== undefined) {
    // Diagnosis: Cold recovery only goes so far if persistent records also don't exist; error text alone doesn't work with
    // The "runtime is not yet active" distinction of readSession, so the two levels of status and waiting time are placed together.
    context.logger?.warn("PixCode Protocol session resume found no persisted record", {
      activeBeforeWait,
      activeSessionCount: context.sessions.size,
      durationMs: Math.max(0, Date.now() - resumeStartedAt),
      event: "pixcode_protocol.session.resume_persisted_missing",
      hasSessionStore: Boolean(context.deps.sessionStore),
      module: "bootstrap.pixcode_protocol",
      sessionId: params.sessionId,
    });
    throw new ProtocolRequestError(
      pixcodeProtocolErrorCodes.sessionUnavailable,
      `Session not found: ${params.sessionId}`,
    );
  }
  session = await repairLegacyRemoteSessionWorkspaceForResume(context, session);
  // V4 historical session cold subscription only passes the sessionId and is rebuilt according to the storage: If the remote session only uses the directory to rebuild the workspace,
  // The identity will degenerate into a path key and cannot hit the provider registry isolated by workspaceID.
  // When the Host carries the local workspace, it only takes its identity, and the execution path still uses the stored cwd (managed worktree task).
  const workspace = resolveResumeWorkspaceRef(params.workspace, {
    ...(session.workspaceID ? { workspaceID: String(session.workspaceID) } : {}),
    ...(session.path ? { path: session.path } : {}),
    directory: session.directory,
  });
  let persistedMessages =
    options.persistedMessages ?? (await readPersistedSessionMessages(context, params.sessionId));
  const mode = derivePersistedSessionMode(persistedMessages);
  // The resume request does not carry shell settings; cold recovery reads the current settings from the Host through the resume entry of the app.
  const record = await materializeSessionRecord(
    context,
    {
      ...params,
      mode,
      // The model is only restored by the App's one-way migration/current entry, and cannot first construct a selection with a message or caller hint.
      model: undefined,
      ...(session.parentID ? { parentSessionId: String(session.parentID) } : {}),
      // resume has lost the persistent taskType, and createRecord has fallen back to the default
      // "interactive". So the resumed workflow_child / subagent_child session passes
      // The filter of isTaskListSessionType leaks into sessions-index through getSessionWorkspaceId.
      // The desktop task list grows "workflow actor actor#N@k" fake task, and the task index synchronizer also
      // Repeatedly send session/resume to them. The fork path always carries taskType, so it must carry the same here.
      taskType: session.taskType,
      workspace,
    },
    params.sessionId as SessionId,
    true,
    { kind: "host" },
    session.traceID ? { traceId: session.traceID } : undefined,
  );
  // createRecord writes createdAt/updatedAt to Date.now()——resume old session
  // will cause sessions-index to treat it as a "newly created" session (with the empty title before hydration, sidebar
  // It manifests as the original session disappearing and "new task just now" popping up). The actual time it takes for the recovery path to backfill the store.
  if (session.time?.created) record.createdAt = session.time.created;
  if (session.time?.updated) record.updatedAt = session.time.updated;
  record.lastOutcome = session.lastOutcome;
  context.assertServing?.();
  const resumeResult = await runSessionModelConfigMutation(record.app, async () => {
    const result = options.reusePersistedMessages
      ? await record.app.resume({ persistedMessages })
      : await record.app.resume();
    // Keep the original selection of cold recovery for projection and input re-verification, and do not directly bind the unavailable model to the runtime.
    record.restoredModelSelection = result.modelSelection;
    return result;
  });
  if (options.reusePersistedMessages && resumeResult.persistedMessagesReloadRequired) {
    persistedMessages = await readPersistedSessionMessages(context, params.sessionId);
  }
  context.logger?.info("PixCode Protocol session resume completed", {
    activeSessionCount: context.sessions.size,
    durationMs: Math.max(0, Date.now() - resumeStartedAt),
    event: "pixcode_protocol.session.resume_completed",
    module: "bootstrap.pixcode_protocol",
    persistedMessageCount: persistedMessages.length,
    sessionId: params.sessionId,
    traceId: record.traceContext.traceId,
  });
  context.assertServing?.();
  return {
    knownSession: session,
    record,
    ...(options.reusePersistedMessages ? { persistedMessages } : {}),
  };
}

export async function resumeSession(context: PixCodeProtocolAgentServerContext, rawParams: unknown) {
  const params = parseParams(pixcodeSessionResumeParamsSchema, rawParams);
  const activated = await activateSessionForResume(context, params);
  return await snapshot(context, activated.record, activated.knownSession);
}

async function repairLegacyRemoteSessionWorkspaceForResume(
  context: PixCodeProtocolAgentServerContext,
  session: SessionInfo,
): Promise<SessionInfo> {
  const legacyRemote = resolveLegacyRemoteSessionWorkspace(context, session);
  if (!legacyRemote || !context.deps.sessionStore?.repairLegacyRemoteSessionWorkspace)
    return session;
  const legacyWorkspaceDirectory = session.path ?? session.directory;

  const repaired = await context.deps.sessionStore.repairLegacyRemoteSessionWorkspace({
    sessionID: session.id,
    projectID: projectIdFromDirectory(legacyRemote.workspacePath),
    legacyWorkspaceDirectory,
    workspaceID: legacyRemote.workspaceIdentity,
    workspacePath: legacyRemote.workspacePath,
  });
  // Atomic fix returns false after still materializing the runtime with the old directory/path, ending up in error cwd
  // execution tools. The original persistent fact must be read here, and the memory path of the existing identity must not be repaired and pretended to have been dropped.
  const refreshed = await context.deps.sessionStore.getSession(session.id);
  const repairPersisted =
    refreshed?.workspaceID === legacyRemote.workspaceIdentity &&
    refreshed.directory === legacyRemote.workspacePath &&
    refreshed.path === legacyRemote.workspacePath;
  if (!repairPersisted) {
    context.logger?.warn("legacy remote session workspace repair was not persisted", {
      event: "pixcode_protocol.session_resume.legacy_remote_workspace_repair_rejected",
      legacyWorkspaceDirectory,
      legacyWorkspaceIdentity: legacyRemote.workspaceIdentity,
      module: "bootstrap.pixcode_protocol",
      repaired,
      sessionId: session.id,
      workspacePath: legacyRemote.workspacePath,
    });
    throw createCoreError(
      CoreErrorType.SessionCorrupted,
      "Legacy remote session workspace repair was not persisted",
      {
        context: {
          directory: refreshed?.directory ?? session.directory,
          path: refreshed?.path ?? session.path,
          reason: "legacy_remote_session_workspace_repair_rejected",
          sessionId: session.id,
          workspaceIdentity: legacyRemote.workspaceIdentity,
        },
        recoverable: true,
      },
    );
  }
  if (repaired) {
    context.logger?.info("legacy remote session workspace repaired", {
      event: "pixcode_protocol.session_resume.legacy_remote_workspace_repaired",
      legacyWorkspaceDirectory,
      legacyWorkspaceIdentity: legacyRemote.workspaceIdentity,
      module: "bootstrap.pixcode_protocol",
      sessionId: session.id,
      workspacePath: legacyRemote.workspacePath,
    });
  }
  // Core resumeFromStore will re-read the library; NULL identity repair must be persisted first and cannot just change the bootstrap memory value.
  return refreshed;
}

/** Preflight and atomic repair share precise identification rules; the identification itself is read-only and the history cannot be rewritten in advance. */
function resolveLegacyRemoteSessionWorkspace(
  context: PixCodeProtocolAgentServerContext,
  session: SessionInfo,
) {
  const directory = session.path ?? session.directory;
  return !session.workspaceID && session.directory === directory
    ? resolveLegacyRemoteWorkspace(context, directory)
    : null;
}

function resolveLegacyRemoteWorkspace(
  context: PixCodeProtocolAgentServerContext,
  legacyWorkspaceDirectory: string,
): { workspaceIdentity: WorkspaceId; workspacePath: string } | null {
  const currentWorkspacePath = context.deps.cwd ?? process.cwd();
  const direct = parseRemoteWorkspaceIdentity(legacyWorkspaceDirectory);
  if (direct?.kind === "wsl" && direct.workspacePath === currentWorkspacePath) {
    return {
      workspaceIdentity: legacyWorkspaceDirectory as WorkspaceId,
      workspacePath: direct.workspacePath,
    };
  }

  const identityPrefix = currentWorkspacePath === "/" ? "/" : `${currentWorkspacePath}/`;
  if (!legacyWorkspaceDirectory.startsWith(identityPrefix)) return null;
  const embeddedIdentity = legacyWorkspaceDirectory.slice(identityPrefix.length);
  const embedded = parseRemoteWorkspaceIdentity(embeddedIdentity);
  if (
    embedded?.kind !== "wsl" ||
    `${identityPrefix}${embeddedIdentity}` !== legacyWorkspaceDirectory ||
    embedded.workspacePath !== currentWorkspacePath
  ) {
    return null;
  }

  // Only accept the exact form directly spelled out by the current app-server cwd, and do not fuzzy search remote: prefix in any path.
  return {
    workspaceIdentity: embeddedIdentity as WorkspaceId,
    workspacePath: embedded.workspacePath,
  };
}

/**
 * Whether the local session directory belongs to the workspace (docs/git/worktree.md §9.3 Ownership determination). Cold recovery / activation checksum
 * Local cold list and sessionsIndex/reconcile share this function and cannot write one copy each:
 * - It is the same real directory as workspace (including case differences);
 * - cwd is a managed worktree and strictly resolver maps back to the real directory;
 * - cwd is a deleted managed worktree (not proven by the file system), so use the projectID that was persisted at creation time.
 * Reason for repair: Cold recovery once changed the resolver result (realpath, the real case of the disk) and workspace key (retain the user-entered
 * Case) is compared by string, if the key case is different or the worktree has been deleted, project.session-lineage-invalid will be reported.
 * projectID is a lossy slug, which may be the same in different projects (such as "my project" and "my-project") and cannot be used as a general attribution.
 * Prove that otherwise a session of another project can be executed under the current key (MR !3520 review CR-01).
 */
export async function isLocalSessionDirectoryInWorkspace(
  context: Pick<PixCodeProtocolAgentServerContext, "deps">,
  session: { directory: string; projectID?: string },
  workspacePath: string,
): Promise<boolean> {
  if (session.directory === workspacePath) return true;
  const relation = await classifyLocalSessionDirectory({
    directory: session.directory,
    workspacePath,
    ...(context.deps.env ? { env: context.deps.env } : {}),
  });
  if (relation === "same" || relation === "worktree") return true;
  return (
    relation === "removed-worktree" &&
    session.projectID !== undefined &&
    session.projectID === projectIdFromDirectory(workspacePath)
  );
}

async function isSameSessionWorkspacePath(
  context: PixCodeProtocolAgentServerContext,
  storedPath: string,
  workspace: PixCodeWorkspaceRef,
  projectID?: string,
): Promise<boolean> {
  if (
    storedPath === workspace.workspacePath ||
    (isAbsolute(storedPath) &&
      isAbsolute(workspace.workspacePath) &&
      resolve(storedPath) === resolve(workspace.workspacePath))
  )
    return true;
  if (workspace.workspaceIdentity?.trim() || workspace.workspaceKey.startsWith("remote:"))
    return false;
  // The cwd of the managed worktree is not equal to the project workspace; the key of the local workspace is the project directory. stored cwd with
  // The requested execution path must be proved to belong to the project according to the unified ownership determination. The ownership verification cannot be canceled or any different directories can be regarded as legal.
  // Cold restore/activation request.
  return (
    (await isLocalSessionDirectoryInWorkspace(
      context,
      { directory: storedPath, ...(projectID ? { projectID } : {}) },
      workspace.workspaceKey,
    )) &&
    (await isLocalSessionDirectoryInWorkspace(
      context,
      { directory: workspace.workspacePath },
      workspace.workspaceKey,
    ))
  );
}

async function resolvePersistedDirectorySession(
  context: PixCodeProtocolAgentServerContext,
  session: SessionInfo,
  workspace: PixCodeWorkspaceRef,
  resolveOwner: boolean,
): Promise<SessionInfo | null> {
  const expectedKey = workspace.workspaceIdentity?.trim() || workspace.workspacePath;
  const visited = new Set<string>();
  let current: SessionInfo | null = session;
  while (current && current.time.deleted === undefined && !visited.has(current.id)) {
    visited.add(current.id);
    // Old WSL records must first be attributed according to the original repair rules, otherwise the new preflight will block data that could otherwise be recovered.
    const legacy = resolveLegacyRemoteSessionWorkspace(context, current);
    const identity = current.workspaceID?.trim() || legacy?.workspaceIdentity;
    const path = legacy?.workspacePath ?? (current.path || current.directory);
    const key = identity || path;
    const auxiliary = isAuxiliarySessionKind(current.taskType);
    // The old root used to hold the canonical cwd; only compatible if the absolute path is lexically equivalent on the target OS, never overwriting the identity key.
    const samePath = await isSameSessionWorkspacePath(context, path, workspace, current.projectID);
    const sameIdentity =
      key === expectedKey || (!identity && !workspace.workspaceIdentity?.trim() && samePath);
    if (samePath && sameIdentity && (!resolveOwner || !auxiliary)) return current;
    // The execution of historical child cwd cannot negate the complete parent chain; explicit identity, missing parent, deletion, and ring still cannot cross ownership.
    if (!auxiliary || !current.parentID || (identity && (!sameIdentity || !samePath))) return null;
    current = (await context.deps.sessionStore?.getSession(current.parentID)) ?? null;
  }
  return null;
}

/** Verify existing session ownership before activation; restart must be called before releasing the old instance. */
export async function validateSessionActivationWorkspace(
  context: PixCodeProtocolAgentServerContext,
  sessionId: string,
  workspace?: PixCodeWorkspaceRef,
): Promise<void> {
  if (!workspace) return; // Old protocol calls are still provided with context by persistent records.
  const active = context.sessions.get(sessionId);
  if (active) {
    // The same key does not guarantee the same explicit identity; it is verified field-by-field just like in-transit operations to avoid incorrect requests to close the original instance.
    if (
      active.workspace.workspaceKey !== workspace.workspaceKey ||
      !(await isSameSessionWorkspacePath(context, active.workspace.workspacePath, workspace)) ||
      active.workspace.workspaceIdentity !== workspace.workspaceIdentity ||
      active.workspace.remoteSessionId !== workspace.remoteSessionId
    )
      throw new Error("project.session-lineage-invalid");
    return;
  }
  const session = await getPersistedSession(context, sessionId);
  if (
    !session ||
    !(await resolvePersistedDirectorySession(
      context,
      session,
      workspace,
      context.sessionDirectorySourceEnabled === true,
    ))
  )
    throw new Error("project.session-lineage-invalid");
}

export async function listSessions(context: PixCodeProtocolAgentServerContext, rawParams: unknown) {
  const params = parseParams(pixcodeSessionListParamsSchema, rawParams ?? {});
  const store = context.deps.sessionStore;
  // Explicit ID queries read-only persistent identities for the Host to repair old indexes; runtime cannot be activated to identify children.
  const candidates = params.sessionIds
    ? await Promise.all(params.sessionIds.map((id) => store?.getSession(id as SessionId) ?? null))
    : store
      ? await store.listSessions({
          directory: params.workspace?.workspacePath,
          limit: params.limit ?? 50,
          taskTypes: [...TASK_LIST_SESSION_TYPES],
        })
      : [];
  const scoped = await Promise.all(
    candidates.map(async (session) => {
      if (!session || session.time.deleted !== undefined) return null;
      const includeDirectorySource = Boolean(
        params.sessionIds && context.sessionDirectorySourceEnabled,
      );
      const source = params.workspace
        ? await resolvePersistedDirectorySession(
            context,
            session,
            params.workspace,
            includeDirectorySource,
          )
        : session;
      if (!source) return null;
      return {
        session,
        directorySessionId:
          includeDirectorySource && params.workspace ? String(source.id) : undefined,
      };
    }),
  );
  const stored = scoped.filter((entry) => entry !== null);
  const storedIds = new Set(stored.map(({ session }) => String(session.id)));
  const sessions = stored.map(({ session, directorySessionId }) => ({
    ...mapSessionInfo({
      session,
      workspace:
        params.workspace ?? buildWorkspaceRef({ workspacePath: session.path ?? session.directory }),
    }),
    ...(directorySessionId ? { directorySessionId } : {}),
  }));
  if (params.sessionIds) return { sessions };
  for (const record of context.sessions.values()) {
    if (record.persistence === "deferred") continue;
    if (!isTaskListSessionType(record.taskType)) continue;
    if (storedIds.has(record.app.sessionId)) continue;
    if (params.workspace && params.workspace.workspaceKey !== record.workspace.workspaceKey)
      continue;
    sessions.push(
      mapSessionInfo({
        app: record.app,
        workspace: record.workspace,
        taskType: record.taskType,
        parentSessionId: record.parentSessionId,
      }),
    );
  }
  return { sessions };
}

export async function listSessionSubagents(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
  persistedMessages?: MessageWithParts[],
  includeAllEnded = false,
) {
  const params = parseParams(pixcodeSessionSubagentsParamsSchema, rawParams ?? {});
  const store = context.deps.sessionStore;
  const liveParent = context.sessions.get(params.sessionId);
  if (!store) {
    return {
      parentMessageIdsByChildId: undefined as Record<string, string[]> | undefined,
      revision: liveParent?.stateRevision ?? 0,
      childSessionIds: [],
      running: [],
      ended: { total: 0, items: [] },
    };
  }

  const parentSession = await store.getSession(params.sessionId as SessionId);
  if (!parentSession) {
    // Diagnosis: hydrate will reuse subtask seed reading; if the task index/old ACP task has invalid IDs left,
    // Here, "persistent record does not exist" will be packaged into v4.hydrate, and the calling phase must be recorded instead of just looking at the error text.
    context.logger?.warn("PixCode Protocol session subagents has no persisted parent", {
      activeSessionCount: context.sessions.size,
      activeSession: Boolean(liveParent),
      event: "pixcode_protocol.session.persisted_missing",
      module: "bootstrap.pixcode_protocol",
      operation: "session_subagents",
      sessionId: params.sessionId,
    });
    throw new ProtocolRequestError(
      pixcodeProtocolErrorCodes.sessionUnavailable,
      `Session not found: ${params.sessionId}`,
    );
  }
  const messages = persistedMessages ?? (await store.messages({ sessionID: parentSession.id }));
  const parentEvents = liveParent
    ? await liveParent.eventStore.getEvents(parentSession.id).catch(() => [])
    : [];
  const childSessionIds = collectSubagentChildSessionIds(parentSession, messages, parentEvents);
  const childEntries = await Promise.all(
    childSessionIds.map(async (childSessionId) => {
      const childSession = await store.getSession(childSessionId as SessionId);
      if (!childSession || childSession.taskType !== "subagent_child") return null;
      const childMessages = await store.messages({
        sessionID: childSession.id,
      });
      const liveChild = context.sessions.get(childSessionId);
      const childProjection = liveChild
        ? await liveChild.app.runtime.getProjection().catch(() => undefined)
        : undefined;
      return { childMessages, childProjection, childSession, childSessionId };
    }),
  );
  const persistedChildren = childEntries.filter(
    (entry): entry is NonNullable<typeof entry> => entry !== null,
  );
  const parentProjection = liveParent
    ? await liveParent.app.runtime.getProjection().catch(() => undefined)
    : undefined;
  const runtimeStartedAt = performance.timeOrigin;
  const previousRuntimeRunMetadata = await loadPreviousRuntimeRunMetadata({
    parentSession,
    messages,
    parentEvents,
    runtimeStartedAt,
    // Same directory rule as create-app when writing; only launch ACK without output_file will parse the configuration.
    resolveOutputRootDir: () => {
      try {
        const configResult = createConfig({
          env: context.deps.env,
          workingDirectory: parentSession.directory,
        });
        return getSubagentOutputRootDir(
          getCliStorageRoot(resolvePath(configResult.config.storage.dir)),
        );
      } catch {
        return undefined;
      }
    },
  }).catch(() => new Map());
  const projection = projectSessionSubagents({
    revision: liveParent?.stateRevision ?? parentSession.time.updated,
    parentSession,
    messages,
    childSessionsById: new Map(
      persistedChildren.map((entry) => [entry.childSessionId, entry.childSession]),
    ),
    childMessagesById: new Map(
      persistedChildren.map((entry) => [entry.childSessionId, entry.childMessages]),
    ),
    childProjectionsById: new Map(
      persistedChildren.flatMap((entry) =>
        entry.childProjection ? [[entry.childSessionId, entry.childProjection]] : [],
      ),
    ),
    ...(parentProjection ? { parentProjection } : {}),
    ...(parentEvents.length > 0 ? { parentEvents } : {}),
    runtimeStartedAt,
    previousRuntimeRunMetadata,
  });
  const ended = paginateEndedSubagents(projection.ended, {
    cursor: params.endedCursor,
    limit: params.endedLimit,
  });
  return {
    ...(includeAllEnded
      ? {
          parentMessageIdsByChildId: collectSubagentParentMessageIds(
            parentSession,
            messages,
            parentEvents,
          ),
        }
      : {}),
    revision: projection.revision,
    childSessionIds: persistedChildren.map((entry) => entry.childSessionId),
    running: projection.running,
    ended: {
      total: projection.ended.length,
      items: includeAllEnded ? projection.ended : ended.items,
      ...(!includeAllEnded && ended.nextCursor ? { nextCursor: ended.nextCursor } : {}),
    },
  };
}

const APP_USAGE_RANGE_DAYS: Record<string, number> = { "7d": 7, "30d": 30 };

export async function getUsageStats(context: PixCodeProtocolAgentServerContext, rawParams: unknown) {
  const params = parseParams(pixcodeUsageStatsParamsSchema, rawParams ?? {});
  const timeZone = params.timeZone ?? "UTC";
  const until = Date.now();
  const tzOffsetMs = resolveTzOffsetMs(timeZone, until);
  const rangeDays = APP_USAGE_RANGE_DAYS[params.range] ?? 30;
  const since = params.range === "all" ? 0 : until - rangeDays * 86_400_000;
  const buildOptions = {
    range: params.range,
    timeZone,
    tzOffsetMs,
    generatedAt: until,
    since,
    until,
  };

  // SessionStorePort and UsageStorePort are separate interfaces, but the actual store implements both at the same time;
  // Access read-only aggregate methods using the runtime narrowing of core/usage-observability.
  const usageStore = context.deps.sessionStore as Partial<UsageStorePort> | undefined;
  if (!usageStore?.queryAppUsage) {
    // No usage store (should not happen): Return an empty snapshot instead of throwing an error, making it easier for the UI to display an empty state.
    return buildAppUsageSnapshot(
      {
        totals: {
          totalTokens: 0,
          inputTokens: 0,
          outputTokens: 0,
          reasoningTokens: 0,
          cacheCreationTokens: 0,
          cacheReadTokens: 0,
          modelRequestCount: 0,
          modelErrorCount: 0,
          avgTimeToFirstTokenMs: null,
        },
        turnTotals: {
          totalSessions: 0,
          totalTurns: 0,
          avgTurnDurationMs: null,
          longestSessionMs: 0,
        },
        toolTotals: { toolCallCount: 0, toolErrorCount: 0 },
        models: [],
        tools: [],
        days: [],
        dayModels: [],
      },
      buildOptions,
    );
  }

  const result = await usageStore.queryAppUsage({ since, until, tzOffsetMs });
  return buildAppUsageSnapshot(result, buildOptions);
}

export async function readSession(context: PixCodeProtocolAgentServerContext, rawParams: unknown) {
  const params = parseParams(pixcodeSessionReadParamsSchema, rawParams);
  const record = requireSession(context, params.sessionId, {
    deliveryKind: params.deliveryKind,
    operation: "session_read",
  });
  record.deliveryKind = params.deliveryKind ?? record.deliveryKind;
  const result = await snapshot(context, record, undefined, {
    contentProfile: params.contentProfile,
    messageLimit: params.messageLimit,
    modelAvailability: "current",
  });
  // task index resync only needs title/search text/visibility/status, the complete history can reach ~15MB in a single line and will fill up host stdio;
  // The text that does not participate in the derivation has been trimmed when reading; the input/metadata is retained to complete the to-do calculations, and then the final protocol trimming is performed.
  return params.contentProfile === "index" ? elideSessionSnapshotForIndex(result) : result;
}

/**
 * Narrow read for V4 cold recovery usage: reuses the legacy snapshot's meter calculations, but does not map the full protocol snapshot.
 */
export async function readSessionContextUsage(
  context: PixCodeProtocolAgentServerContext,
  sessionId: string,
  persistedMessages?: MessageWithParts[],
) {
  const record = context.sessions.get(sessionId);
  if (!record) return undefined;
  const [resolvedPersistedMessages, session, events] = await Promise.all([
    persistedMessages ?? readSessionMessages(context, record),
    getPersistedSession(context, sessionId),
    record.eventStore.getEvents(sessionId as SessionId),
  ]);
  // Maintain the order of accessing legacy buildSessionSnapshot: fix the persistent facts first, then read the runtime
  // projection. If the first subscription during operation coincides with ModelComplete/rewind, the projection cannot be changed due to narrow reading.
  // Advance to the parallel stage to create new cross-water level combinations.
  const projection = await record.app.runtime.getProjection();
  const messages = projectActiveSessionMessages(
    resolvedPersistedMessages,
    session,
    events.filter((event) => event.type === SessionEventType.RewindTriggered),
  );
  return resolveSessionContextUsage({
    messages,
    persistedContextUsageBreakdownEvents: events,
    projection,
  });
}

export async function readMessages(context: PixCodeProtocolAgentServerContext, rawParams: unknown) {
  const params = parseParams(pixcodeSessionMessagesParamsSchema, rawParams);
  // Bug root cause: forward only serves session-controlled ReadSession, but here it always requiresSession, cold session (such as user
  // Only referenced by #sess, never opened) If there is no active record, sessionUnavailable will be thrown, and it will be suppressed by the Host.
  // "App control failed"; the summary view of the same reference does not require runtime, so it can be read, but the main text cannot be read.
  // Specification 0.9: forward cold-reads from the session library when the record is missing, which is consistent with the reading caliber of the independent CLI;
  // backward (desktop paging history) maintains the original behavior and still requires an active record.
  const record =
    params.direction === "forward"
      ? context.sessions.get(params.sessionId)
      : requireSession(context, params.sessionId);
  const allMessages = record
    ? await readForwardVisibleMessages(context, record, params.direction)
    : await readColdVisibleMessages(context, params.sessionId);
  const afterMessageIndex = params.afterMessageId
    ? allMessages.findIndex((message) => String(message.info.id) === params.afterMessageId)
    : -1;
  // The forward cursor must be hit; if it is not found (for example, a rewind occurs between two pages), an error will be reported, and duplicate pages cannot be caused by rereading from the beginning.
  if (params.direction === "forward" && params.afterMessageId && afterMessageIndex < 0)
    throw createCoreError(CoreErrorType.InvalidInput, "Message cursor is no longer available", {
      recoverable: true,
    });
  const messages = afterMessageIndex >= 0 ? allMessages.slice(afterMessageIndex + 1) : allMessages;
  // The app pages from the earliest message backward; if it is still truncated, the limit+1 detection will skip the homepage and messages after the cursor.
  // Only explicit forward changes to take the header, other consumers continue to use the original recent history window.
  const page =
    params.direction === "forward"
      ? messages.slice(0, params.limit)
      : limitMessages(messages, params.limit);
  // Cold reading does not have a runtime that can backfill the data URL of historical images and retain the pixcode-artifact:// reference (the original value will be retained if hydrate fails).
  // ReadSession takes only the text part on both sides, backfilling only amplifies the result (see 32 KiB live in spec 0.4).
  return {
    // Originally, Core's id/sessionID/messageID was directly returned. The real client strictly followed the wire schema and therefore rejected the entire page history.
    // Shares the full mapping with session/read, preserves media backfill and tool presentation metadata, and continues to filter fields that are only recoverable by the Agent.
    messages: await mapSnapshotMessages(
      record?.app ?? {
        readToolResultArtifact: () => {
          throw new Error("Cold session read does not hydrate artifacts");
        },
      },
      page,
    ),
  };
}

async function readForwardVisibleMessages(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
  direction: "forward" | "backward" | undefined,
): Promise<MessageWithParts[]> {
  const activeMessages = await readActiveSessionMessages(context, record);
  // forward only serves session-controlled ReadSession. Staging start-up reminders, environment information and interrupt markers can also be hidden
  // User messages are dropped into the database; if they are not filtered first, they will be returned as the user's original words, and the paging limit and cursor will be dropped on the hidden messages.
  return direction === "forward"
    ? activeMessages.filter(isTranscriptVisibleMessage)
    : activeMessages;
}

/**
 * Active branch of cold session: without active runtime, there is no memory rewind event, only projection by session.revert,
 * Same caliber as standalone CLI's readVisibleMessages. Reading does not restore the runtime, does not claim the owner, and does not change the CLI facts.
 */
async function readColdVisibleMessages(
  context: PixCodeProtocolAgentServerContext,
  sessionId: string,
): Promise<MessageWithParts[]> {
  const sessionStore = context.deps.sessionStore;
  const session = sessionStore ? await getPersistedSession(context, sessionId) : null;
  if (!sessionStore || !session || session.time.deleted)
    throw new ProtocolRequestError(
      pixcodeProtocolErrorCodes.sessionUnavailable,
      `Session is not available: ${sessionId}`,
    );
  const messages = await sessionStore.messages({ sessionID: sessionId as SessionId });
  return projectActiveSessionMessages(messages, session, []).filter(isTranscriptVisibleMessage);
}

export async function readEvents(context: PixCodeProtocolAgentServerContext, rawParams: unknown) {
  const params = parseParams(pixcodeSessionEventsParamsSchema, rawParams);
  const record = requireSession(context, params.sessionId);
  return {
    events: await readProtocolSessionEvents(context, record, record.deliveryKind, {
      afterSeq: params.afterSeq,
      limit: params.limit,
    }),
  };
}

export async function subscribeSession(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
) {
  const params = parseParams(pixcodeSessionSubscribeParamsSchema, rawParams);
  const record = requireSession(context, params.sessionId);
  record.deliveryKind = params.deliveryKind;
  // Compatibility protection: There is no unsubscribe RPC for old replayable streams. Only the real subscribe is recorded here.
  // Do not reuse the deliveryKind that will be written by session/read to prevent ordinary reads from permanently blocking resident recycling.
  record.legacyStreamSubscribed = true;
  const events =
    params.afterSeq === undefined
      ? []
      : await readProtocolSessionEvents(context, record, record.deliveryKind, {
          afterSeq: params.afterSeq,
        });
  return {
    eventSeq: await getProtocolEventSeq(context, record, record.deliveryKind),
    events,
    sessionId: params.sessionId,
    snapshot: params.includeSnapshot
      ? await snapshot(context, record, undefined, {
          modelAvailability: "current",
        })
      : undefined,
  };
}

export async function sendPrompt(context: PixCodeProtocolAgentServerContext, rawParams: unknown) {
  const params = parseParams(pixcodeSessionSendParamsSchema, rawParams);
  const record = requireSession(context, params.sessionId);
  // The legacy input portal must also remain read-only for subagents and cannot bypass V4 user input access.
  if (isReadonlyAgentSessionKind(record.taskType)) {
    throw new ProtocolRequestError(-32010, "Subagent sessions are read-only", {
      reasonCode: "guard.subagentReadOnly",
    });
  }
  assertExpectedRevision(record, params.expectedRevision);
  assertExpectedProviderRevision(context, record, params.expectedProviderRevision);
  if (record.activeAbortController) {
    context.logger?.warn("PixCode Protocol session/send rejected: active prompt exists", {
      inputId: params.inputId,
      queryId: params.queryId,
      sessionId: params.sessionId,
      textLength: params.content.length,
      workspacePath: record.workspace.workspacePath,
    });
    throw new ProtocolRequestError(-32010, "A prompt is already running for this session");
  }
  if (record.restoreWarning) {
    throw new ProtocolRequestError(-32031, record.restoreWarning.message, {
      code: record.restoreWarning.type,
      sessionId: record.app.sessionId,
      workspace: record.workspace,
    });
  }
  // The old protocol entrance does not have V4 preflight; mobile phone remote control/Bot input with attachments still goes here and must share the same model access.
  assertLegacyTurnModelAvailable(record, {
    selection:
      params.modelSelection ??
      record.app.runtime.getSessionModelSelection() ??
      record.restoredModelSelection,
    modelExecution: params.modelExecution,
  });
  if (record.persistence === "deferred") {
    // The draft session before sending does not enter two copies of sqlite; when the user actually sends the first message,
    // Only then was it promoted to a normal session, allowing subsequent list/syncer/task index to be processed as real tasks.
    record.persistence = "immediate";
  }
  const abortController = new AbortController();
  record.activeAbortController = abortController;
  context.logger?.info("PixCode Protocol session/send accepted", {
    attachmentCount: params.attachments?.length ?? 0,
    inputId: params.inputId,
    queryId: params.queryId,
    sessionId: params.sessionId,
    textLength: params.content.length,
    workspacePath: record.workspace.workspacePath,
  });
  const inputId = params.inputId ?? (params.modelSelection ? crypto.randomUUID() : undefined);
  // The old attachment payload is also fixed this time by the same canonical intent, without changing the Session first. Only borrowing here
  // Public metadata constructor (non-V4 ACK/replay entry); sequence number edge without V4 admission already has value 0.
  const admittedModelSelection = resolveModelSelectionAtAdmission(
    record.app.runtime.getSessionModelSelection(),
    params,
  );
  const intent =
    admittedModelSelection && inputId
      ? inputIntentMetadata(
          {
            commandId: inputId,
            clientId: "legacy-session-send",
            sessionId: params.sessionId,
            type: "sendText",
            payload: {},
            issuedAt: Date.now(),
          },
          {
            text: params.content,
            requestedDelivery: "startNow",
            modelSelection: admittedModelSelection,
          },
        )
      : undefined;
  void runWithSessionResidencyFinalization(record, () =>
    runPromptTurnInBackground(context, record, {
      abortController,
      attachments: params.attachments,
      browserAmbientContext: params.browserAmbientContext,
      inputId,
      intent,
      modelExecution: params.modelExecution
        ? createModelExecutionContext(params.modelExecution)
        : undefined,
      queryId: (params.queryId ?? inputId) as QueryId | undefined,
      content: params.content,
      ...(params.automationId
        ? { automationId: params.automationId }
        : params.offPeakTaskId
          ? {
              offPeakTaskId: params.offPeakTaskId,
              ...(params.offPeakRunType ? { offPeakRunType: params.offPeakRunType } : {}),
            }
          : {}),
      toolDenylist: params.toolDenylist,
      botDeliveryTarget: params.botDeliveryTarget,
    }),
  ).catch(() => {
    // Errors in background turns will be reported through status/event stream degradation; this is a safety net to prevent unhandled rejection in the protocol process.
  });
  // session/send is just a protocol request to "submit user input" and cannot wait for the entire round of model generation to be completed synchronously.
  // Synchronously waiting for the first token/full round will trigger host timeout for requests exceeding 30 seconds, and block subsequent session/resume, list and other protocol messages.
  // Here, ACK is received immediately after input is received, and the background turn continues to push the progress through session event/state.updated.
  return afterPromptAccepted(context, record, "prompt_started");
}

export async function compactSession(context: PixCodeProtocolAgentServerContext, rawParams: unknown) {
  const params = parseParams(pixcodeSessionCompactParamsSchema, rawParams);
  const record = requireSession(context, params.sessionId);
  assertExpectedRevision(record, params.expectedRevision);
  const activeTurn = record.app.runtime.getActiveTurnInfo();
  if (activeTurn?.kind === "compact") {
    // Repeated `/compact` is a context maintenance request for the same session; when received again during compression, it should be discarded directly.
    // It cannot enter the normal prompt/steer queue, nor can it be rendered into a failed compression bar.
    return {
      response: "",
      snapshot: await snapshot(context, record, undefined, {
        modelAvailability: "current",
      }),
      compact: {
        state: "already_running" as const,
        ...(params.inputId ? { inputId: params.inputId } : {}),
      },
    };
  }
  ensureNoActiveTurn(record, "Cannot compact while a prompt is running");
  if (record.restoreWarning) {
    throw new ProtocolRequestError(-32031, record.restoreWarning.message, {
      code: record.restoreWarning.type,
      sessionId: record.app.sessionId,
      workspace: record.workspace,
    });
  }
  assertLegacyTurnModelAvailable(record, {
    selection: record.app.runtime.getSessionModelSelection() ?? record.restoredModelSelection,
  });
  const instructions = params.instructions?.trim();
  const command = instructions ? `/compact ${instructions}` : "/compact";
  const abortController = new AbortController();
  // The real model request for compact is executed in the background, but Stop is still interrupted via record.activeAbortController.
  // If the controller is not registered here, the model request during compression will continue to run to its natural end.
  record.activeAbortController = abortController;
  void runWithSessionResidencyFinalization(record, () =>
    runCompactTurnInBackground(context, record, {
      abortController,
      command,
      inputId: params.inputId,
    }),
  ).catch(() => {
    // Backend compact errors will be reported through compact timeline/state.updated downgrade; this is a safety net to prevent unhandled rejection.
  });
  record.stateRevision++;
  record.updatedAt = Date.now();
  const acceptedSnapshot = await snapshot(context, record, undefined, {
    modelAvailability: "current",
  });
  emitStateUpdated(context, record, "compact_started", { status: "running" });
  return {
    response: "",
    snapshot: acceptedSnapshot,
    compact: {
      state: "accepted" as const,
      ...(params.inputId ? { inputId: params.inputId } : {}),
    },
  };
}

async function runCompactTurnInBackground(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
  params: {
    abortController: AbortController;
    command: string;
    inputId?: string;
  },
): Promise<void> {
  const startedAt = Date.now();
  let mutationReason = "session_compacted";
  context.logger?.info("PixCode Protocol background compact started", {
    inputId: params.inputId,
    sessionId: record.app.sessionId,
    workspacePath: record.workspace.workspacePath,
  });
  try {
    await record.app.submitPrompt(params.command, {
      abortSignal: params.abortController.signal,
      inputId: params.inputId,
    });
    context.logger?.info("PixCode Protocol background compact completed", {
      durationMs: Date.now() - startedAt,
      inputId: params.inputId,
      sessionId: record.app.sessionId,
      workspacePath: record.workspace.workspacePath,
    });
  } catch (error) {
    mutationReason = params.abortController.signal.aborted
      ? "session_compact_cancelled"
      : "session_compact_failed";
    context.logger?.warn("PixCode Protocol background compact failed", {
      durationMs: Date.now() - startedAt,
      error: error instanceof Error ? error.message : String(error),
      inputId: params.inputId,
      sessionId: record.app.sessionId,
      workspacePath: record.workspace.workspacePath,
    });
  } finally {
    if (record.activeAbortController === params.abortController) {
      // After compacting, active lock must be released first before broadcasting the status; otherwise queued prompt
      // Or subsequent `/compact` will briefly hit the old controller at the ready boundary.
      record.activeAbortController = undefined;
    }
  }
  await afterStateMutation(context, record, mutationReason);
}

export async function goalSession(context: PixCodeProtocolAgentServerContext, rawParams: unknown) {
  const params = parseParams(pixcodeSessionGoalParamsSchema, rawParams);
  const record = requireSession(context, params.sessionId);
  assertExpectedRevision(record, params.expectedRevision);
  // /goal is the target status write, not a normal prompt; allowing execution during running except pause will bypass the front-end queue and pollute the current turn.
  // pause is a control surface command for the user to explicitly stop the active goal and must be able to interrupt the current assistant turn or verifier.
  const goalPauseMayInterruptActiveTurn = params.action === "pause";
  if (!goalPauseMayInterruptActiveTurn) {
    ensureNoActiveTurn(record, "Cannot manage goals while a prompt is running");
  }

  if (
    !record.app.readTarget ||
    !record.app.setTarget ||
    !record.app.updateTargetStatus ||
    !record.app.clearTarget
  ) {
    return {
      response: "Goal management is not available in this client.",
      snapshot: await snapshot(context, record),
      startedTurn: false,
    };
  }

  if (params.action === "show") {
    return {
      response: formatGoalSummary(await record.app.readTarget()),
      snapshot: await snapshot(context, record),
      startedTurn: false,
    };
  }

  if (params.action === "pause") {
    const activeAbortController = record.activeAbortController;
    const target = await record.app.updateTargetStatus("paused");
    if (target && activeAbortController) {
      context.logger?.info("PixCode Protocol goal pause aborting active turn", {
        inputId: params.inputId,
        sessionId: params.sessionId,
        targetId: target.targetID,
        workspacePath: record.workspace.workspacePath,
      });
      activeAbortController.abort(new Error("PixCode Protocol goal paused"));
    }
    const snapshotAfterGoal = await afterStateMutation(context, record, "goal_paused");
    return {
      // pause is a state control action, and the UI has reflected the results through the target panel and runtime closure;
      // Returning "Goal paused Objective..." will be rendered as a meaningless assistant bubble and expose the target text repeatedly.
      response: target ? "" : "No goal to pause.",
      snapshot: snapshotAfterGoal,
      startedTurn: false,
    };
  }

  if (params.action === "resume") {
    if (!(await record.app.readTarget())) {
      return {
        response: "No goal to resume.",
        snapshot: await snapshot(context, record),
        startedTurn: false,
      };
    }
    // Root cause of the bug: Model access was placed in the continuation stage, and the target state was changed to active first, but the request failed with modelUnavailable.
    // The caller treats it as a failure and the target has changed, and no longer broadcasts. Admission must precede any target write (same order as V4 resumeGoal).
    const continuation = resolveLegacyGoalContinuation(record);
    assertLegacyGoalModelAvailable(record, continuation);
    const target = await record.app.updateTargetStatus("active");
    if (!target) {
      return {
        response: "No goal to resume.",
        snapshot: await snapshot(context, record),
        startedTurn: false,
      };
    }
    return await continueGoalAfterChange(context, record, {
      continuation,
      inputId: params.inputId,
      reason: "goal_resumed",
      target,
      title: "Goal resumed",
    });
  }

  if (params.action === "clear") {
    const cleared = await record.app.clearTarget();
    const snapshotAfterGoal = await afterStateMutation(context, record, "goal_cleared");
    return {
      response: cleared ? "Goal cleared." : "No goal to clear.",
      snapshot: snapshotAfterGoal,
      startedTurn: false,
    };
  }

  const objective = params.objective?.trim() ?? "";
  if (objective.length === 0) {
    return {
      response:
        params.action === "replace"
          ? "Usage: /goal replace <objective>"
          : "Usage: /goal <objective>",
      snapshot: await snapshot(context, record),
      startedTurn: false,
    };
  }

  // `/goal <new goal>` typed in the App composer is an explicit new goal from the user; when a goal already exists it keeps asking
  // replace will make the user think that the target has changed but the database still retains the old target. Here, repeated set is converged into replace semantics.
  const replacesExistingGoal =
    params.action === "replace" || Boolean(await record.app.readTarget());

  // Same as resume: set/replace that will continue running will do model admission first, and then write the target; if it fails, the target and history will remain unchanged.
  const continuation = resolveLegacyGoalContinuation(record);
  assertLegacyGoalModelAvailable(record, continuation);
  const target = await record.app.setTarget({ objective, status: "active" });
  return await continueGoalAfterChange(context, record, {
    continuation,
    inputId: params.inputId,
    reason: replacesExistingGoal ? "goal_replaced" : "goal_set",
    target,
    title: "Goal active",
  });
}

export async function forkSession(context: PixCodeProtocolAgentServerContext, rawParams: unknown) {
  const params = parseParams(pixcodeSessionForkParamsSchema, rawParams);
  const record = requireSession(context, params.sessionId);
  assertExpectedRevision(record, params.expectedRevision);
  ensureNoActiveTurn(record, "Cannot fork while a prompt is running");
  const forkTarget = await resolveForkTarget(context, record, params.target);
  const parentMode = record.app.getMode();
  const parentModel = record.app.getModel();
  const parentThoughtLevel = record.app.getThoughtLevel();
  const fork = await record.app.forkFromCheckpoint({
    targetCheckpointId: forkTarget.targetCheckpointId,
    targetMessageId: forkTarget.targetMessageId,
  });
  return await registerForkedSession(context, record, fork, {
    runtimeConfig: {
      mode: parentMode,
      model: parentModel,
      thoughtLevel: parentThoughtLevel,
    },
    inheritLatestTarget: true,
  });
}

/**
 * Only the child record is registered after the core copy is completed. V4 running fork reuses this host life cycle,
 * But it will not enter the active-turn guard / workspace fork of forkSession; runtimeConfig can be fixed at the fork point.
 */
export async function registerForkedSession(
  ...args: Parameters<typeof registerForkedSessionRuntime>
) {
  const [context, record, fork] = args;
  let result: Awaited<ReturnType<typeof registerForkedSessionRuntime>> | undefined;
  await getSessionLifecycle(context).initialize(
    fork.forkedSessionId,
    async () => {
      result = await registerForkedSessionRuntime(...args);
    },
    record.workspace,
  );
  if (!result) throw new Error("Fork runtime already initialized");
  return result;
}

async function registerForkedSessionRuntime(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
  fork: Awaited<ReturnType<PixCodeProtocolSessionRecord["app"]["forkFromCheckpoint"]>>,
  options: {
    runtimeConfig: {
      mode: CollaborationMode;
      model: string;
      thoughtLevel?: string;
      followupMode?: "queue" | "guide";
    };
    inheritLatestTarget: boolean;
  },
) {
  const parentMode = options.runtimeConfig.mode;
  const parentModel = options.runtimeConfig.model;
  const parentThoughtLevel = options.runtimeConfig.thoughtLevel;
  const parentFollowupMode = options.runtimeConfig.followupMode;
  const forkedSession = await getPersistedSession(context, fork.forkedSessionId);
  if (!forkedSession) {
    throw new Error(`Persisted child session not found: ${fork.forkedSessionId}`);
  }
  const forkRecord = await materializeSessionRecord(
    context,
    {
      sessionId: fork.forkedSessionId,
      mode: parentMode,
      // Copy history is also allowed for unbound parent sessions; default models cannot be selected or empty strings parsed due to forks.
      model: optionalModelSelectionFromString(parentModel),
      ...(fork.parentSessionId ? { parentSessionId: fork.parentSessionId } : {}),
      taskType: forkedSession.taskType,
      // The child session belongs to the workspace of the parent session; the execution path takes the persistent cwd of the child session. fork to managed worktree
      // When the two are different (docs/git/worktree.md §8.2), it is the same as the parent path under ordinary fork.
      workspace: resolveResumeWorkspaceRef(record.workspace, {
        ...(forkedSession.path ? { path: forkedSession.path } : {}),
        directory: forkedSession.directory,
      }),
    },
    fork.forkedSessionId as SessionId,
    true,
    { kind: "inherit", parent: record },
  );
  context.assertServing?.();
  await runSessionModelConfigMutation(forkRecord.app, async () => {
    // Fork is a branch of the parent session's running state; if only the message is copied, the new record will be restored from the workspace default value.
    // So the current model/mode after forking will be overwritten by the latest default settings. Here the parent session settings are explicitly inherited before resume.
    if (forkRecord.app.getMode() !== parentMode) {
      await forkRecord.app.setMode(parentMode);
      forkRecord.stateRevision++;
    }
    if (parentModel && forkRecord.app.getModel() !== parentModel) {
      await forkRecord.app.setModel(parentModel);
      forkRecord.stateRevision++;
    }
    if (parentThoughtLevel && forkRecord.app.getThoughtLevel() !== parentThoughtLevel) {
      await forkRecord.app.setThoughtLevel(parentThoughtLevel);
      forkRecord.stateRevision++;
    }
    if (parentFollowupMode && parentFollowupMode !== "queue") {
      await forkRecord.app.setFollowupMode(parentFollowupMode);
      forkRecord.stateRevision++;
    }
  });
  if (options.inheritLatestTarget) {
    await inheritForkedSessionTarget(context, record, forkRecord, fork.forkedSessionId);
  }
  await forkRecord.app.resume();
  context.assertServing?.();
  return {
    forkedSessionId: fork.forkedSessionId,
    parentSessionId: fork.parentSessionId,
    targetMessageId: fork.targetMessageId,
    targetCheckpointId: fork.targetCheckpointId,
    response: fork.response,
    snapshot: await snapshot(context, forkRecord, forkedSession),
  };
}

async function inheritForkedSessionTarget(
  context: PixCodeProtocolAgentServerContext,
  parentRecord: PixCodeProtocolSessionRecord,
  forkRecord: PixCodeProtocolSessionRecord,
  forkedSessionId: string,
) {
  const parentTarget = await parentRecord.app.readTarget();
  if (!parentTarget || !context.deps.sessionStore) {
    return;
  }
  const existingChildTarget = await context.deps.sessionStore.readTarget({
    sessionID: forkedSessionId as SessionId,
  });
  if (existingChildTarget) {
    return;
  }
  if (!context.deps.sessionStore.cloneTargetForFork) {
    return;
  }

  // The core fork now copies the goal state; bootstrap only retains the backend of the old app/fake app.
  // You cannot setTarget to create a new targetId, otherwise the verifier timeline will be disconnected from the copied transcript.
  await context.deps.sessionStore.cloneTargetForFork({
    sessionID: forkedSessionId as SessionId,
    source: parentTarget,
    status: parentTarget.status,
  });
  forkRecord.stateRevision++;
  forkRecord.updatedAt = Date.now();
}

async function runPromptTurnInBackground(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
  params: {
    abortController: AbortController;
    intent?: SendInputOptions["intent"];
    modelExecution?: SendInputOptions["modelExecution"];
    attachments?: unknown[];
    browserAmbientContext?: {
      tabCount: number;
      currentUrl?: string;
    };
    inputId?: string;
    queryId?: QueryId;
    content: string;
    toolDenylist?: readonly string[];
    botDeliveryTarget?: PixCodeAutomationBotDeliveryTarget;
  } & TurnBackgroundAttribution,
): Promise<void> {
  const startedAt = Date.now();
  context.logger?.info("PixCode Protocol background turn started", {
    inputId: params.inputId,
    queryId: params.queryId,
    sessionId: record.app.sessionId,
    textLength: params.content.length,
    workspacePath: record.workspace.workspacePath,
  });
  let mutationReason = "prompt_completed";
  const previousAutomationId = record.activeAutomationId;
  const previousOffPeakTaskId = record.activeOffPeakTaskId;
  const previousBotDeliveryTarget = record.activeBotDeliveryTarget;
  const activeAutomationId = resolvePromptTurnAutomationId(params);
  const activeOffPeakTaskId = resolvePromptTurnOffPeakTaskId(params);
  const turnToolDisallowlist = buildPromptTurnToolDisallowlist(
    params,
    activeAutomationId,
    activeOffPeakTaskId,
  );
  if (activeAutomationId) {
    // The automation identity only accepts explicit injection from Host dispatch dispatch. inputId is a caller-controllable tracking field,
    // Cannot be used to restore permission identity, otherwise a normal user wheel could forge the pause target of CronPauseSelf.
    record.activeAutomationId = activeAutomationId;
  }
  if (activeOffPeakTaskId) {
    // Dispatch the same type of pocket mark when idle, for offpeak-port to reject recursive OffPeakCreate.
    record.activeOffPeakTaskId = activeOffPeakTaskId;
  }
  record.activeBotDeliveryTarget = params.botDeliveryTarget;
  try {
    const admission = await record.app.sendInput(
      {
        attachments: mapProtocolPromptAttachments(params.attachments),
        text: params.content,
      },
      {
        abortSignal: params.abortController.signal,
        intent: params.intent,
        modelExecution: params.modelExecution,
        browserAmbientContext: params.browserAmbientContext,
        inputId: params.inputId,
        queryId: params.queryId,
        // Only the task identity explicitly injected by the Host is transparently transmitted; inputId is only used for tracking and idempotence.
        ...(activeAutomationId
          ? { automationId: activeAutomationId }
          : activeOffPeakTaskId
            ? {
                offPeakTaskId: activeOffPeakTaskId,
                ...(params.offPeakRunType ? { offPeakRunType: params.offPeakRunType } : {}),
              }
            : {}),
        // Legacy session/send can also reuse active runtime; the model can still be seen when only port rejection is done.
        // CronCreate, and possibly CronDelete if it fails. Automation turn and cron task session follow-up input
        // All are directly removed from the current round of provider tool interface.
        ...(turnToolDisallowlist ? { toolDisallowlist: turnToolDisallowlist } : {}),
      },
    );
    // Admission is not the end of the round. Cleaning up in advance will lose automation ownership and Stop controller;
    // ACK has been returned by session/send, and the background only releases resources in this round after actual completion.
    if (admission.kind === "rejected") {
      throw new ProtocolRequestError(-32010, `Prompt admission rejected: ${admission.reason}`);
    }
    if (admission.kind === "started_turn") await admission.completion;
    context.logger?.info("PixCode Protocol background turn completed", {
      durationMs: Date.now() - startedAt,
      inputId: params.inputId,
      queryId: params.queryId,
      sessionId: record.app.sessionId,
      workspacePath: record.workspace.workspacePath,
    });
  } catch (error) {
    mutationReason = "prompt_failed";
    context.logger?.warn("PixCode Protocol background turn failed", {
      durationMs: Date.now() - startedAt,
      error: error instanceof Error ? error.message : String(error),
      inputId: params.inputId,
      sessionId: record.app.sessionId,
      workspacePath: record.workspace.workspacePath,
    });
  } finally {
    if (record.activeAbortController === params.abortController) {
      // prompt_completed/prompt_failed is the ready boundary of the downstream host queue.
      // The active lock must be released first before broadcasting the status, otherwise the mobile phone will be drained immediately after receiving ready.
      // session/send is rejected as "A prompt is already running for this session".
      record.activeAbortController = undefined;
      context.logger?.info("PixCode Protocol background turn cleared active controller", {
        durationMs: Date.now() - startedAt,
        inputId: params.inputId,
        sessionId: record.app.sessionId,
        workspacePath: record.workspace.workspacePath,
      });
    }
    record.activeAutomationId = previousAutomationId;
    record.activeOffPeakTaskId = previousOffPeakTaskId;
    // Reason for the bug: legacy record will be reused across turns; the Bot address must be restored to avoid subsequent normal UI turns
    // The created scheduled task error inherits the previous Bot session.
    record.activeBotDeliveryTarget = previousBotDeliveryTarget;
  }
  await afterStateMutation(context, record, mutationReason);
}

function resolveSessionToolDenylist(
  params: Pick<PixCodeSessionCreateParams, "toolDenylist">,
  workspace: PixCodeWorkspaceRef,
): readonly string[] | undefined {
  const tools = new Set(params.toolDenylist ?? []);
  if (workspace.workspaceIdentity && isRemoteWorkspaceIdentity(workspace.workspaceIdentity)) {
    // Bug reason: Remote sessions such as SSH/WSL/Docker/Server are still injected into automationPort, causing the Cron tool to be registered on the remote end;
    // The remote workspace does not have a reliable trigger boundary for the local scheduler, so it must be disabled uniformly during session initialization.
    // You cannot rely solely on UI or prompt text constraints.
    for (const toolName of REMOTE_AUTOMATION_TOOL_NAMES) {
      tools.add(toolName);
    }
  }
  return tools.size > 0 ? [...tools] : undefined;
}

function buildPromptTurnToolDisallowlist(
  params: {
    automationId?: string;
    offPeakTaskId?: string;
    inputId?: string;
    toolDenylist?: readonly string[];
  },
  activeAutomationId = params.automationId,
  activeOffPeakTaskId = params.offPeakTaskId,
): readonly string[] | undefined {
  const tools = new Set(params.toolDenylist ?? []);
  if (activeAutomationId) tools.add("CronCreate");
  // OffPeakCreate (anti-recursive self-derivation) is hidden when the dispatch wheel is idle; OffPeakList is read-only and reserved.
  // Note that the automation round does not add OffPeakCreate - the cron round is released (regularly derived idle tasks).
  // SendMessage / Workflow is also hidden and has the same value as V4 prompt-turn and core turn-loop-state.
  if (activeOffPeakTaskId) {
    for (const toolName of OFF_PEAK_EXECUTION_TOOL_DENYLIST) tools.add(toolName);
  }
  return tools.size > 0 ? [...tools] : undefined;
}

function resolvePromptTurnAutomationId(params: { automationId?: string }): string | undefined {
  // Bug reason: inputId can be specified by the session/send caller, and the tracking field cannot be promoted to the authorized identity.
  return params.automationId?.trim() || undefined;
}

function resolvePromptTurnOffPeakTaskId(params: {
  offPeakTaskId?: string;
  inputId?: string;
}): string | undefined {
  const explicit = params.offPeakTaskId?.trim();
  if (explicit) return explicit;
  // Bottom line: The inputId distributed by the continuation is in the shape of `offpeak-<uuid>:resume:<uuid>` (the first traceId has no fixed prefix.
  // The main signal must be explicit offPeakTaskId).
  const inputId = params.inputId?.trim();
  if (!inputId?.startsWith("offpeak-")) return undefined;
  const separatorIndex = inputId.indexOf(":");
  const offPeakTaskId = separatorIndex >= 0 ? inputId.slice(0, separatorIndex) : inputId;
  return offPeakTaskId.length > "offpeak-".length ? offPeakTaskId : undefined;
}

interface LegacyGoalContinuation {
  isPlanMode: boolean;
  /** continueActiveTarget is a required capability of App; whether it can continue only depends on the current mode and whether there is an active turn. */
  canContinue: boolean;
}

function resolveLegacyGoalContinuation(
  record: PixCodeProtocolSessionRecord,
): LegacyGoalContinuation {
  const isPlanMode = record.app.runtime.getPlanEnabled?.() ?? record.app.getMode?.() === "plan";
  return { isPlanMode, canContinue: !isPlanMode && !record.activeAbortController };
}

/** Only target commands that will continue to run require a session model; in Plan mode or when there is an active turn, only the target is written, and no access is performed. */
function assertLegacyGoalModelAvailable(
  record: PixCodeProtocolSessionRecord,
  continuation: LegacyGoalContinuation,
): void {
  if (!continuation.canContinue) return;
  assertLegacyTurnModelAvailable(record, {
    selection: record.app.runtime.getSessionModelSelection() ?? record.restoredModelSelection,
  });
}

async function continueGoalAfterChange(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
  params: {
    /** The continuation judgment and model admission that have been completed before the target is written; the judgment will not be repeated here to avoid writing two sets of conclusions before and after. */
    continuation: LegacyGoalContinuation;
    inputId?: string;
    reason: string;
    target: ProtocolGoalTarget;
    title: string;
  },
) {
  const response = formatGoalChanged(params.title, params.target);
  const { isPlanMode, canContinue } = params.continuation;

  if (canContinue) {
    const abortController = new AbortController();
    record.activeAbortController = abortController;
    void runWithSessionResidencyFinalization(record, () =>
      runGoalContinuationInBackground(context, record, {
        abortController,
        inputId: params.inputId,
      }),
    ).catch(() => {
      // The failure of the background goal continuation will be reported through the status/event flow downgrade; this is a safety net to prevent unhandled rejection.
    });
  }

  const snapshotAfterGoal = await afterStateMutation(context, record, params.reason);
  return {
    response: isPlanMode ? appendPlanModeGoalContinuationNote(response) : response,
    snapshot: snapshotAfterGoal,
    startedTurn: canContinue,
  };
}

async function runGoalContinuationInBackground(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
  params: {
    abortController: AbortController;
    inputId?: string;
  },
): Promise<void> {
  let mutationReason = "goal_continuation_completed";
  try {
    await record.app.continueActiveTarget?.({
      abortSignal: params.abortController.signal,
      inputId: params.inputId,
    });
  } catch {
    mutationReason = "goal_continuation_failed";
  } finally {
    if (record.activeAbortController === params.abortController) {
      // The active lock should be released immediately after the continuation itself is completed; snapshot/command discovery is just a subsequent broadcast,
      // If the lock continues to be occupied, consecutive `/goal` will be misjudged as an active turn.
      record.activeAbortController = undefined;
    }
  }
  await afterStateMutation(context, record, mutationReason);
}

export async function stopSession(context: PixCodeProtocolAgentServerContext, rawParams: unknown) {
  const params = parseParams(pixcodeSessionStopParamsSchema, rawParams);
  const record = requireSession(context, params.sessionId);
  const hadActivePrompt = Boolean(record.activeAbortController);
  let pausedTarget: ProtocolGoalTarget | null = null;
  context.logger?.info("PixCode Protocol session/stop received", {
    hadActivePrompt,
    sessionId: params.sessionId,
    workspacePath: record.workspace.workspacePath,
  });
  if (hadActivePrompt) {
    pausedTarget = await pauseActiveGoalForSessionStop(context, record, {
      sessionId: params.sessionId,
    });
  }
  record.activeAbortController?.abort(new Error("PixCode Protocol session stopped"));
  if (pausedTarget) {
    await afterStateMutation(context, record, "session_stop_goal_paused");
  }
  return {};
}

async function pauseActiveGoalForSessionStop(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
  params: { sessionId: string },
): Promise<ProtocolGoalTarget | null> {
  if (!record.app.readTarget || !record.app.updateTargetStatus) {
    return null;
  }
  const target = await record.app.readTarget();
  if (!target || target.status !== "active") {
    return null;
  }

  try {
    // When Stop only aborts the controller, if the goal verifier does not receive the abort in time,
    // The active goal will be retained while the queue still holds stopRequested, causing subsequent queues to be unable to drain.
    const pausedTarget = await record.app.updateTargetStatus("paused");
    if (pausedTarget) {
      context.logger?.info("PixCode Protocol session/stop paused active goal", {
        sessionId: params.sessionId,
        targetId: pausedTarget.targetID,
        workspacePath: record.workspace.workspacePath,
      });
    }
    return pausedTarget;
  } catch (error) {
    context.logger?.warn("PixCode Protocol session/stop failed to pause active goal", {
      error: error instanceof Error ? error.message : String(error),
      sessionId: params.sessionId,
      targetId: target.targetID,
      workspacePath: record.workspace.workspacePath,
    });
    return null;
  }
}

export async function cancelBackgroundTask(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
) {
  const params = parseParams(pixcodeSessionCancelBackgroundTaskParamsSchema, rawParams);
  const record = requireSession(context, params.sessionId);
  context.logger?.info("PixCode Protocol session/cancelBackgroundTask received", {
    sessionId: params.sessionId,
    taskId: params.taskId,
    workspacePath: record.workspace.workspacePath,
  });

  if (!record.app.cancelBackgroundTask) {
    throw new ProtocolRequestError(
      -32031,
      "Background task cancellation is not supported by this session runtime",
      {
        sessionId: params.sessionId,
        taskId: params.taskId,
      },
    );
  }

  const result = await record.app.cancelBackgroundTask(params.taskId);
  // Background bash cancellation is a running state change and will not go through the normal prompt final state.
  // Send state.updated immediately after cancellation, so that both desktop continuous and mobile phone replayable refresh the projection through their respective snapshot boundaries.
  await afterStateMutation(context, record, "background_task_cancelled");
  return result;
}

export async function setModel(context: PixCodeProtocolAgentServerContext, rawParams: unknown) {
  const params = parseParams(pixcodeSessionSetModelParamsSchema, rawParams);
  const record = requireSession(context, params.sessionId);
  assertExpectedRevision(record, params.expectedRevision);
  await runSessionModelConfigMutation(record.app, async () => {
    // Full session configuration commands cannot be discarded via identity string reasoning; atomically verified/saved by shared setter.
    await record.app.setModel(params.model);
  });
  return await afterStateMutation(context, record, "model_changed");
}

export async function setThoughtLevel(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
) {
  const params = parseParams(pixcodeSessionSetThoughtLevelParamsSchema, rawParams);
  if (!params.thoughtLevel) {
    throw new ProtocolRequestError(-32602, "thoughtLevel is required");
  }
  const thoughtLevel = params.thoughtLevel;
  const record = requireSession(context, params.sessionId);
  assertExpectedRevision(record, params.expectedRevision);
  await runSessionModelConfigMutation(record.app, async () => {
    await record.app.setThoughtLevel(thoughtLevel);
  });
  return await afterStateMutation(context, record, "thought_level_changed");
}

export async function setMode(context: PixCodeProtocolAgentServerContext, rawParams: unknown) {
  const params = parseParams(pixcodeSessionSetModeParamsSchema, rawParams);
  const record = requireSession(context, params.sessionId);
  assertExpectedRevision(record, params.expectedRevision);
  await record.app.setMode(params.mode);
  return await afterStateMutation(context, record, "mode_changed");
}

export async function closeSession(context: PixCodeProtocolAgentServerContext, rawParams: unknown) {
  const params = parseParams(pixcodeSessionCloseParamsSchema, rawParams);
  const record = requireSession(context, params.sessionId);
  if (!shouldCloseSessionForExpectedPersistence(record.persistence, params.expectedPersistence)) {
    // Connection switching and cross-end initialization may be concurrent. session/send will first promote deferred to
    // immediate; conditional closing must be judged atomically on the Agent record and cannot rely on the old snapshot of the renderer.
    return { closed: false };
  }
  await closeSessionRuntime(context, params.sessionId);
  return { closed: true };
}

/**
 * Uninstall all resident sessions where cwd is located in directory (Host is used before deleting the managed worktree, docs/git/worktree.md §8.3).
 * Session selection and busyness are based on the resident table of this process (including fork sub-sessions in the same directory that have not yet been synchronized by the Host mirror);
 * All are not uninstalled when any session is busy. There is no await between the judgment and the start of uninstallation; subsequent new commands are intercepted by the Host deleting the lease.
 * Only resident deactivation is performed, persistent sessions are not deleted, and session.removed is not issued.
 */
export async function releaseSessionsUnderDirectory(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
) {
  const params = parseParams(pixcodeSessionReleaseUnderDirectoryParamsSchema, rawParams);
  const sessionIds = [...context.sessions]
    .filter(([, record]) => isPathWithin(params.directory, record.workspace.workspacePath))
    .map(([sessionId]) => sessionId);
  const busy = sessionIds.filter(
    (sessionId) => readSessionBusyState(context, sessionId) === "busy",
  );
  if (busy.length > 0) return { released: [], busy };
  for (const sessionId of sessionIds) await deactivateSessionRecord(context, sessionId);
  return { released: sessionIds, busy: [] };
}

function isPathWithin(parent: string, candidate: string): boolean {
  const rel = relative(resolve(parent), resolve(candidate));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

export function shouldCloseSessionForExpectedPersistence(
  currentPersistence: PixCodeSessionPersistence,
  expectedPersistence?: PixCodeSessionPersistence,
): boolean {
  return expectedPersistence === undefined || currentPersistence === expectedPersistence;
}

export async function generateWorkspaceText(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
  abortSignal?: AbortSignal,
) {
  const params = parseParams(pixcodeWorkspaceGenerateTextParamsSchema, rawParams);
  const active = Array.from(context.sessions.values()).find(
    (record) => record.workspace.workspaceKey === params.workspace.workspaceKey,
  );
  const input = {
    selection: params.selection,
    ...(params.prompt ? { prompt: params.prompt } : {}),
    ...(params.messages ? { messages: params.messages } : {}),
    ...(params.tools
      ? {
          tools: params.tools.map((tool) => ({
            name: tool.name,
            description: tool.description,
            inputSchema: tool.inputSchema,
          })),
        }
      : {}),
    querySource: params.querySource,
    ...(params.maxOutputTokens ? { maxOutputTokens: params.maxOutputTokens } : {}),
  };
  const app =
    active?.app ??
    (await createWorkspacePixCodeApp(context, params.workspace, {
      env: context.deps.env,
      eventStore: context.deps.createSessionEventStore("workspace-generate-text"),
      runtimeConfig: {
        workingDirectory: params.workspace.workspacePath,
      },
      sessionStore: context.deps.sessionStore,
      version: context.deps.version,
    }));

  try {
    const result = await app.generateWorkspaceText(input, { abortSignal });
    return {
      text: result.text,
      selection: result.selection,
      finishReason: result.finishReason,
      ...(result.usage ? { usage: result.usage } : {}),
      ...(result.toolCalls ? { toolCalls: result.toolCalls } : {}),
    };
  } finally {
    if (!active) {
      await app.close?.();
    }
  }
}

function ensureNoActiveTurn(record: PixCodeProtocolSessionRecord, message: string): void {
  if (!record.activeAbortController) {
    return;
  }
  throw new ProtocolRequestError(-32010, message);
}

function appendPlanModeGoalContinuationNote(response: string): string {
  return `${response}\n\n${PLAN_MODE_GOAL_CONTINUATION_SKIPPED_MESSAGE}`;
}

function formatGoalSummary(target: ProtocolGoalTarget | null): string {
  if (!target) {
    return "No goal is set. Use /goal <objective> to set one.";
  }

  return formatGoalChanged(`Goal ${target.status}`, target);
}

function formatGoalChanged(title: string, target: ProtocolGoalTarget): string {
  const lines = [title, `Objective: ${target.objective}`];
  if (target.tokensUsed !== undefined || target.tokenBudget !== undefined) {
    const budget =
      target.tokenBudget === null || target.tokenBudget === undefined
        ? "none"
        : target.tokenBudget.toString();
    lines.push(`Usage: ${target.tokensUsed ?? 0} tokens / ${budget}`);
  }
  if (target.timeUsedSeconds !== undefined) {
    lines.push(`Time: ${target.timeUsedSeconds} seconds`);
  }
  return lines.join("\n");
}

function assertExpectedProviderRevision(
  _context: PixCodeProtocolAgentServerContext,
  _record: PixCodeProtocolSessionRecord,
  expectedProviderRevision: string | undefined,
): void {
  // Compatible with old client fields. Provider revision is managed by the process Registry itself and no longer accepts Host CAS.
  void expectedProviderRevision;
}

/**
 * Model access for old protocol entries (session/send, session/compact, goal continuation): Determination is shared with V4 preflight
 * prompt-turn's resolveTurnModelAdmissionMessage (containing execution scope return declaration rules),
 * Refuse to inherit restoreWarning's -32031 envelope with stable code/reasonCode,
 * The Renderer is accordingly localized as "The model is no longer available, please select again" and does not display the Registry's internal copy.
 */
function assertLegacyTurnModelAvailable(
  record: PixCodeProtocolSessionRecord,
  admission: Parameters<typeof resolveTurnModelAdmissionMessage>[1],
): void {
  const message = resolveTurnModelAdmissionMessage(record, admission);
  if (!message) return;
  throw new ProtocolRequestError(-32031, message, {
    code: RUNTIME_MODEL_UNAVAILABLE_ERROR_CODE,
    reasonCode: MODEL_UNAVAILABLE_REASON_CODE,
    sessionId: record.app.sessionId,
    workspace: record.workspace,
  });
}

async function resolveForkTarget(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
  target: PixCodeSessionHistoryTarget,
): Promise<{ targetCheckpointId?: string; targetMessageId?: string }> {
  if (target.kind === "latestCheckpoint") {
    return {};
  }
  if (target.kind === "checkpoint") {
    return { targetCheckpointId: target.checkpointId };
  }
  if (target.kind === "message") {
    return { targetMessageId: target.messageId };
  }
  return {
    targetMessageId: await resolveTurnMessageId(context, record, target.turnIndex, "assistant"),
  };
}

async function resolveTurnMessageId(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
  turnIndex: number,
  role: "assistant" | "user",
): Promise<MessageId> {
  const messages = (await readActiveSessionMessages(context, record)).filter(
    isUserVisibleSessionMessage,
  );
  let currentTurn = -1;
  let lastAssistantForTargetTurn: MessageId | undefined;
  for (const message of messages) {
    if (message.info.role === "user") {
      if (role === "assistant" && currentTurn === turnIndex && lastAssistantForTargetTurn) {
        // The legacy turn target of fork/rewind is the "assistant of the target turn",
        // Not "scan to the end of history while still in the target round". When encountering the next user, clear the ones found
        // assistant, so that only the last round can be forked; synthetics such as compact summary and fork notice
        // user will turn the last round into a non-final round. Return directly to the stable target before leaving the target turn.
        return lastAssistantForTargetTurn;
      }
      currentTurn += 1;
      if (role === "user" && currentTurn === turnIndex) {
        return message.info.id as MessageId;
      }
      continue;
    }
    if (message.info.role === "assistant" && currentTurn === turnIndex) {
      lastAssistantForTargetTurn = message.info.id as MessageId;
    }
  }
  if (role === "assistant" && lastAssistantForTargetTurn) {
    return lastAssistantForTargetTurn;
  }
  throw new ProtocolRequestError(
    pixcodeProtocolErrorCodes.sessionUnavailable,
    `Cannot resolve ${role} message for turnIndex=${turnIndex}`,
  );
}

export async function getTaskTokenUsage(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
) {
  const params = parseParams(pixcodeTaskTokenUsageParamsSchema, rawParams ?? {});
  const usageStore = context.deps.sessionStore as Partial<UsageStorePort> | undefined;
  if (!usageStore?.queryTaskUsage) {
    return {
      sessionId: params.sessionId,
      totalTokens: 0,
      inputTokens: 0,
      outputTokens: 0,
      reasoningTokens: 0,
      cacheCreationTokens: 0,
      cacheReadTokens: 0,
      modelRequestCount: 0,
      modelErrorCount: 0,
      inputBaselineBySource: {},
    };
  }

  const usage = await usageStore.queryTaskUsage({
    sessionID: params.sessionId as SessionId,
  });
  return {
    sessionId: params.sessionId,
    totalTokens: usage.totalTokens,
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    reasoningTokens: usage.reasoningTokens,
    cacheCreationTokens: usage.cacheCreationTokens,
    cacheReadTokens: usage.cacheReadTokens,
    modelRequestCount: usage.modelRequestCount,
    modelErrorCount: usage.modelErrorCount,
    inputBaselineBySource: usage.inputBaselineBySource,
  };
}

/**
 * Pure configuration event collection: only changes the session selection (model/collaboration mode) and does not represent user message activity.
 * These events do not bump record.updatedAt(=sessions-index lastActivityAt),
 * Avoid configuration operations driving sidebar lists to be rearranged by activity time.
 * - ModelSelected / SessionModeChanged: Pure configuration changes (switch model/switch mode).
 * - FollowupModeChanged: Opening a session will automatically synchronize queue/guide preferences; this is a configuration and historical activity time should not be refreshed.
 * - SessionTitleUpdated: The title is session metadata; cold recovery will reissue the title event for v4 projection,
 *   Therefore, historical tasks cannot be regarded as just active and pushed to the top of the list.
 * - SessionResumed: Opening/resuming a session is for reading, not activity. Cold recovery path just changed
 *   record.updatedAt is backfilled with the real time of the store (see the description in resumeSession op),
 *   If it is pushed into Date.now() by the resume event, the click/refresh task will be pushed to the front of the list and rearranged.
 * - WorkspaceHookAdmissionUpdated / WorkspaceMcpAdmissionUpdated: The refresh of the admission prompt does not represent user activity;
 *   If the blacklist is missed, the admission status event after SessionResumed will display the historical task as "Just now".
 * - HookRun*: hook lifecycle is the internal execution details of turn/session; a normal turn already has messages, tools, etc.
 *   The activity event is responsible for updating the time. The SessionStart hook of cold recovery cannot create a user activity alone.
 */
function isNonActivitySessionEvent(event: SessionEvent): boolean {
  return (
    event.type === SessionEventType.ModelSelected ||
    event.type === SessionEventType.SessionModeChanged ||
    event.type === SessionEventType.FollowupModeChanged ||
    event.type === SessionEventType.SessionTitleUpdated ||
    event.type === SessionEventType.SessionResumed ||
    event.type === SessionEventType.WorkspaceHookAdmissionUpdated ||
    event.type === SessionEventType.WorkspaceMcpAdmissionUpdated ||
    event.type === SessionEventType.HookRunStarted ||
    event.type === SessionEventType.HookRunProgress ||
    event.type === SessionEventType.HookRunCompleted ||
    event.type === SessionEventType.HookRunFailed ||
    event.type === SessionEventType.HookRunBlocked
  );
}

/**
 * `record.persistence` is the protocol-side image of the runtime "session has been persisted" fact: deferred = draft (do not enter session/list,
 * Without entering sessions-index, it can be closed and withdrawn by the condition of expectedPersistence="deferred"). Starting path at accepted moment
 * Preemptive promotion (closing race conditions requires atomic judgment, see startPromptTurn / admission), but **any** persisted for the first time by the runtime
 * The path must allow the session to leave draft - the session started directly by the hub is dropped by runtime and controlledOnly
 * Start the round, there is no starter, the record is always deferred, sessions-index treats it as a draft and skips it, and the sidebar never appears.
 * Therefore, the only entry of the event stream is aligned according to the runtime fact: after persistence, the runtime must send at least one event.
 * (SessionTitleUpdated first_input), the following ingest will push the session to sessions-index.
 * The test stub's runtime may not have this method (`as never`), and its absence means it is not aligned.
 */
function reconcileRecordPersistence(record: PixCodeProtocolSessionRecord): void {
  if (record.persistence !== "deferred") return;
  if (record.app.runtime?.isSessionPersisted?.() === true) record.persistence = "immediate";
}

export function onSessionEvent(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
  event: SessionEvent,
): void {
  const computerUseOperationEvent = mapComputerUseOperationEvent(event);
  if (computerUseOperationEvent) {
    try {
      // The desktop v4 main chain does not have the deliveryKind subscription for the old session/event, and the top prompt says that it cannot continue.
      // Rely on the old gate; only content-free lifecycle metadata is sent here, in parallel with the v4 projection without blocking each other.
      context.notify({
        method: pixcodeProtocolMethods.computerUseOperationEvent,
        params: computerUseOperationEvent,
      });
      // This notify used to only have logs when an error was thrown, and the success path was traceless, so "the agent was not sent at all"
      // It is indistinguishable from "sent but silently discarded by the host". The CLI's own jsonl is at debug level, which is enough to close the loop to the source.
      context.logger?.debug("Computer Use operation lifecycle notification sent", {
        event: "pixcode_protocol.computer-use.operation-event.sent",
        eventId: computerUseOperationEvent.eventId,
        sessionId: computerUseOperationEvent.sessionId,
        kind: computerUseOperationEvent.kind,
        turnId:
          "turnId" in computerUseOperationEvent ? computerUseOperationEvent.turnId : undefined,
      });
    } catch (error) {
      context.logger?.warn("Computer Use operation lifecycle notification failed", {
        error: error instanceof Error ? error.message : String(error),
        event: "pixcode_protocol.computer-use.operation-event.failed",
        eventId: computerUseOperationEvent.eventId,
        sessionId: computerUseOperationEvent.sessionId,
        turnId:
          "turnId" in computerUseOperationEvent ? computerUseOperationEvent.turnId : undefined,
      });
    }
  }
  if (String(event.sessionId) !== record.app.sessionId) {
    // The subagent runtime reuses the external event sink of the parent runtime, but raw child events
    // Still belongs to child session. Unconditionally using parent record id ingest will cause the child topic to open
    // It is no longer updated and may incorrectly bump the parent task activity time. Here you must first press the event's own sessionId
    // Route and return; the parent mirror event itself uses the parent sessionId and continues to follow the existing link below.
    context.v4Gateway?.ingestDetachedLiveSession(
      String(event.sessionId),
      event,
      record.app.sessionId,
    );
    return;
  }
  // record.updatedAt is the source of fact for sessions-index lastActivityAt (v4-bridge
  // getSessionIndexMeta), the UI sidebar is sorted by it. Pure configuration/restore/title metadata events are not user session activities,
  // The previously indistinguishable bump would cause "cut the model/click to open the task" to push the task to the top of the list and trigger the entire list to be rearranged.
  // core has persisted the result before publishing the final state; the list reuses the same fact and does not guess the result from the clipped text window.
  if (event.type === SessionEventType.TurnComplete || event.type === SessionEventType.TurnError) {
    const payload = event.payload as { resultType?: string };
    record.lastOutcome =
      event.type === SessionEventType.TurnError
        ? "error"
        : payload.resultType === "cancelled"
          ? "interrupted"
          : "completed";
  }
  const nonActivityEvent = isNonActivitySessionEvent(event);
  if (event.type === SessionEventType.ModelSelected) {
    // Restore the projection and input acceptance when the candidate service is not bound; after the new selection takes effect, it cannot be resurrected by the old candidate during subsequent clearing.
    delete record.restoredModelSelection;
  }
  if (!nonActivityEvent) {
    record.updatedAt = Date.now();
  }
  reconcileRecordPersistence(record);
  // The debugging bypass does not depend on the chat subscription; it is placed before the deliveryKind judgment to prevent the diagnosis from being cut off again after the old subscription is exited.
  observeSessionDebug(record, event);
  // v4 channel: authoritative events are unconditionally fed to v4 projections/publishers - v4 subscriptions do not rely on old protocols
  // deliveryKind is in subscription state, and the frame rhythm is scheduled by the gateway according to the subscriber profile.
  context.v4Gateway?.ingest(record.app.sessionId, event);
  if (!record.deliveryKind) return;
  const deltaInfo = readStreamingDeltaBatchableEvent(event);
  if (deltaInfo && !shouldHideProtocolSessionEvent(record, event)) {
    const batchState = getLiveProtocolStreamingDeltaBatchState(record, record.deliveryKind);
    if (batchState.batch && batchState.batch.batchKey !== deltaInfo.batchKey) {
      flushLiveProtocolStreamingDeltaBatch(context, record, record.deliveryKind);
    }
    batchState.batch = mergeProtocolStreamingDeltaBatch(batchState.batch, event, deltaInfo);
    if (
      deltaInfo.shouldFlushFirstDelta &&
      !batchState.flushedFirstDeltaBatchKeys.has(deltaInfo.batchKey)
    ) {
      flushLiveProtocolStreamingDeltaBatch(context, record, record.deliveryKind);
      batchState.flushedFirstDeltaBatchKeys.add(deltaInfo.batchKey);
      return;
    }
    if (
      batchState.batch.delta.length >= batchState.batch.maxChars ||
      shouldFlushProtocolStreamingDeltaBatchForInterval(
        batchState.batch,
        batchState.lastFlushAtByBatchKey,
      )
    ) {
      flushLiveProtocolStreamingDeltaBatch(context, record, record.deliveryKind);
    }
    return;
  }

  resetLiveProtocolStreamingDeltaBatch(context, record, record.deliveryKind);
  sendProtocolSessionEvent(context, record, event, record.deliveryKind);
}

function flushLiveProtocolStreamingDeltaBatch(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
  deliveryKind?: PixCodeDeliveryKind,
): void {
  const batchState = getLiveProtocolStreamingDeltaBatchState(record, deliveryKind);
  if (!batchState.batch) {
    return;
  }
  rememberProtocolStreamingDeltaBatchFlush(batchState.lastFlushAtByBatchKey, batchState.batch);
  const event = materializeProtocolStreamingDeltaBatch(batchState.batch);
  batchState.batch = undefined;
  // Performance fix: provider would chop Write/Edit input and reasoning/text output into a large number of very small deltas.
  // Merging adjacent diffs with a deterministic byte budget at protocol boundaries, the renderer still appends by delta, but no longer wakes up for each packet.
  // Text somatosensory uses SessionEvent.timestamp for low-frequency flush. Live setTimeout cannot be used, otherwise replay cannot reproduce the boundary.
  sendProtocolSessionEvent(context, record, event, deliveryKind);
}

function resetLiveProtocolStreamingDeltaBatch(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
  deliveryKind?: PixCodeDeliveryKind,
): void {
  const batchState = getLiveProtocolStreamingDeltaBatchState(record, deliveryKind);
  flushLiveProtocolStreamingDeltaBatch(context, record, deliveryKind);
  batchState.flushedFirstDeltaBatchKeys.clear();
  batchState.lastFlushAtByBatchKey.clear();
}

function sendProtocolSessionEvent(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
  event: SessionEvent,
  deliveryKind?: PixCodeDeliveryKind,
): void {
  const mappedEvent = mapProtocolSessionEvent(context, record, event, deliveryKind);
  if (!mappedEvent) return;
  context.notify({
    method: "session/event",
    params: mappedEvent,
  });
  logProtocolSessionEventSent(context, event, mappedEvent);
}

function integratedTerminalShellToExecutionSelection(
  selection: IntegratedTerminalShellSelection | undefined,
): ExecutionShellSelection | undefined {
  if (!selection || selection.mode === "auto") {
    return undefined;
  }
  return {
    display: {
      name: selection.dialect === "git-bash" ? "Git Bash" : WINDOWS_CMD_SHELL_DISPLAY_NAME,
    },
    dialect: selection.dialect,
    id: selection.id,
    label: selection.label,
    path: selection.path,
    source: "user-config",
  };
}

async function resolveProtocolBashShellSelection(
  context: PixCodeProtocolAgentServerContext,
  selection: IntegratedTerminalShellSelection | undefined,
): Promise<ExecutionShellSelection> {
  const configuredSelection = integratedTerminalShellToExecutionSelection(selection);
  return (
    await resolveEffectiveBashShellSelection({
      env: context.deps.env ?? process.env,
      override: configuredSelection,
      platform: context.deps.platform ?? process.platform,
    })
  ).selection;
}

async function requestSessionRuntimePreferences(
  context: PixCodeProtocolAgentServerContext,
  sessionId: SessionId,
  scope: PixCodeSessionRuntimePreferencesScope,
  trace?: PixCodeProtocolTrace,
  directorySessionId?: string,
  workspace?: PixCodeWorkspaceRef,
): Promise<PixCodeSessionRuntimePreferencesResult> {
  const startedAt = Date.now();
  // PixCodeProtocolTrace.traceId is the string of the protocol layer; LogContext requires branded TraceId.
  // End the assertion according to the existing conventions in this document to avoid repeated conversion of multiple log structures.
  const traceId = trace?.traceId as TraceId | undefined;
  context.logger?.debug("PixCode Protocol runtime preferences request started", {
    event: "pixcode_protocol.runtime_preferences.request_started",
    module: "bootstrap.pixcode_protocol",
    scope,
    sessionId,
    traceId,
  });
  try {
    const result = await context.requestClient(
      pixcodeProtocolMethods.sessionRequestRuntimePreferences,
      {
        sessionId,
        scope,
        ...(directorySessionId ? { directorySessionId } : {}),
        ...(context.sessionWorkspaceRoutingEnabled && workspace ? { workspace } : {}),
      },
      pixcodeSessionRuntimePreferencesResultSchema,
      {
        timeoutMs: PIXCODE_SESSION_RUNTIME_PREFERENCES_REQUEST_TIMEOUT_MS,
        ...(trace ? { trace } : {}),
      },
    );
    context.logger?.debug("PixCode Protocol runtime preferences response received", {
      durationMs: Math.max(0, Date.now() - startedAt),
      event: "pixcode_protocol.runtime_preferences.response_received",
      module: "bootstrap.pixcode_protocol",
      scope,
      sessionId,
      traceId,
    });
    return result;
  } catch (error) {
    const errorCode = error instanceof ProtocolRequestError ? error.code : undefined;
    const errorMessage = error instanceof Error ? error.message : String(error);
    const diagnostic = {
      durationMs: Math.max(0, Date.now() - startedAt),
      errorCode,
      errorMessage,
      event: "pixcode_protocol.runtime_preferences.request_failed",
      module: "bootstrap.pixcode_protocol",
      scope,
      sessionId,
      traceId,
    };
    if (errorCode === -32022) {
      // Diagnosis: Preference request timeout occurs before runtime registration; log session/scope, distinguish
      // "Host did not receive/reply the packet" and "Other stages of the recovery process failed."
      context.logger?.warn("PixCode Protocol runtime preferences request timed out", diagnostic);
    } else if (errorCode !== -32601 && errorCode !== -32020) {
      context.logger?.warn("PixCode Protocol runtime preferences request failed", diagnostic);
    } else {
      context.logger?.debug(
        "PixCode Protocol runtime preferences compatibility fallback",
        diagnostic,
      );
    }
    if (error instanceof ProtocolRequestError && (error.code === -32601 || error.code === -32020)) {
      // Compatible with old Host or pure CLI creation path without Host; Memory is turned off by default by the product.
      // Enhanced search remains enabled by default, and other protocol/transport errors still prevent runtime creation.
      return {
        askUserQuestionAutoResolutionEnabled: true,
        memoryEnabled: false,
        modelContextBudgetStrategy: DEFAULT_PIXCODE_MODEL_CONTEXT_BUDGET_STRATEGY,
        nativeSearchEnhancementsEnabled: true,
        toolSearchMode: "off",
        totalTokensReminderEnabled: false,
        // The old Host does not know this switch and turns it on by product default.
        agentAlwaysBackgroundEnabled: true,
      };
    }
    throw error;
  }
}

async function resolveSessionStartupPreferences(
  context: PixCodeProtocolAgentServerContext,
  sessionId: SessionId,
  source: SessionStartupPreferencesSource,
  trace?: PixCodeProtocolTrace,
  directorySessionId?: string,
  workspace?: PixCodeWorkspaceRef,
): Promise<SessionStartupPreferences> {
  if (source.kind === "inherit") {
    const inheritedShellSelection = source.parent.app.runtime.getSessionShellSelection();
    return {
      appControlEnabled: source.parent.appControlEnabled === true,
      memoryEnabled: source.parent.memoryEnabled,
      subagentRuntimeConfigEnabled: source.parent.subagentRuntimeConfigEnabled,
      modelContextBudgetStrategy: DEFAULT_PIXCODE_MODEL_CONTEXT_BUDGET_STRATEGY,
      nativeSearchEnhancementsEnabled: source.parent.nativeSearchEnhancementsEnabled,
      toolSearchMode: source.parent.toolSearchMode,
      totalTokensReminderEnabled: source.parent.totalTokensReminderEnabled,
      agentAlwaysBackgroundEnabled: source.parent.agentAlwaysBackgroundEnabled,
      resolveInitialBashShellSelection: async () => inheritedShellSelection,
    };
  }

  const runtimePreferences = await requestSessionRuntimePreferences(
    context,
    sessionId,
    "runtime-materialization",
    trace,
    directorySessionId,
    workspace,
  );
  // Must be applied before the session runtime can issue the first question; closing the path will wait for existing snooze persistence to complete.
  await context.v4Interactions.initializeAskUserQuestionAutoResolutionEnabled(
    runtimePreferences.askUserQuestionAutoResolutionEnabled,
  );
  return {
    appControlEnabled: runtimePreferences.appControlEnabled === true,
    additionalDirectories: runtimePreferences.additionalDirectories,
    subagentRuntimeConfigEnabled: runtimePreferences.subagentRuntimeConfigEnabled,
    memoryEnabled: runtimePreferences.memoryEnabled,
    modelContextBudgetStrategy: DEFAULT_PIXCODE_MODEL_CONTEXT_BUDGET_STRATEGY,
    nativeSearchEnhancementsEnabled: runtimePreferences.nativeSearchEnhancementsEnabled,
    toolSearchMode: runtimePreferences.toolSearchMode,
    totalTokensReminderEnabled: runtimePreferences.totalTokensReminderEnabled,
    agentAlwaysBackgroundEnabled: runtimePreferences.agentAlwaysBackgroundEnabled,
    resolveInitialBashShellSelection: async () => {
      const executionPreferences = await requestSessionRuntimePreferences(
        context,
        sessionId,
        "user-execution",
        trace,
        undefined,
        workspace,
      );
      return resolveProtocolBashShellSelection(
        context,
        executionPreferences.integratedTerminalShell,
      );
    },
  };
}

async function materializeSessionRecord(
  context: PixCodeProtocolAgentServerContext,
  params: PixCodeSessionRecordParams,
  sessionId: SessionId,
  resume: boolean,
  source: SessionStartupPreferencesSource,
  trace?: PixCodeProtocolTrace,
): Promise<PixCodeProtocolSessionRecord> {
  // Register cross-process persistence first, and then do asynchronous materialization; permanent deletion and new runtime cannot cross the same SQLite barrier.
  await context.deps.sessionStore?.registerSessionRuntime?.(sessionId);
  try {
    let directorySessionId: string | undefined;
    if (source.kind === "host" && context.sessionDirectorySourceEnabled) {
      directorySessionId = sessionId;
      if (resume) {
        const session = await getPersistedSession(context, sessionId);
        const workspace =
          params.workspace ??
          buildWorkspaceRef({ workspacePath: context.deps.cwd ?? process.cwd() });
        const directorySession = session
          ? await resolvePersistedDirectorySession(context, session, workspace, true)
          : null;
        if (!directorySession) throw new Error("project.session-lineage-invalid");
        directorySessionId = directorySession.id;
      }
    }
    // Cold recovery used child as the main task to check projects. Reverse requests directly carry persistent attribution to avoid Host retransmissions.
    // session/list is ranked after the current recovery request, so both parties are equal; the original sessionId and write target remain unchanged.
    const startupPreferences = await resolveSessionStartupPreferences(
      context,
      sessionId,
      source,
      trace,
      directorySessionId,
      params.workspace ?? buildWorkspaceRef({ workspacePath: context.deps.cwd ?? process.cwd() }),
    );
    return await createRecord(context, params, sessionId, resume, startupPreferences, trace);
  } catch (error) {
    await context.deps.sessionStore?.unregisterSessionRuntime?.(sessionId);
    throw error;
  }
}

async function createRecord(
  context: PixCodeProtocolAgentServerContext,
  params: PixCodeSessionRecordParams,
  sessionId: SessionId,
  resume: boolean,
  startupPreferences: SessionStartupPreferences,
  trace?: PixCodeProtocolTrace,
): Promise<PixCodeProtocolSessionRecord> {
  const workspace =
    "workspace" in params && params.workspace
      ? params.workspace
      : buildWorkspaceRef({ workspacePath: context.deps.cwd ?? process.cwd() });
  const eventStore = context.deps.createSessionEventStore(sessionId);
  const traceContext = createProtocolRootTraceContext(sessionId, trace);
  const initialModel = "model" in params ? params.model : undefined;
  const parentSessionId =
    "parentSessionId" in params && params.parentSessionId
      ? (params.parentSessionId as SessionId)
      : undefined;
  const taskType = params.taskType ?? "interactive";
  const runtimeMcp = protocolMcpServersToRuntimeMcpConfig(params.mcpServers);
  context.logger?.info("PixCode Protocol createRecord MCP config", {
    event: "pixcode_protocol.create_record.mcp_config",
    rootTraceId: traceContext.traceId,
    inboundTraceId: trace?.traceId,
    paramMcpServerCount: params.mcpServers?.length ?? 0,
    runtimeHasMcpConfig: Boolean(runtimeMcp),
    runtimeMcpServerCount: Object.keys(runtimeMcp?.servers ?? {}).length,
    sessionId,
    workspaceKey: workspace.workspaceKey,
    workspacePath: workspace.workspacePath,
  });
  // automation-port needs to read the real-time model/mode/thought of "this session"; record is created after app.
  // Use mutable holders for lazy binding: the record is already ready when CronCreate calls create() in the turn.
  let ownSessionRecord: PixCodeProtocolSessionRecord | undefined;
  const app = await createWorkspacePixCodeApp(context, workspace, {
    env: context.deps.env,
    eventStore,
    resume,
    additionalDirectories: params.additionalDirectories ?? startupPreferences.additionalDirectories,
    runtimeConfig: {
      mode: "mode" in params ? params.mode : undefined,
      modelSelection: "model" in params ? toRuntimeModelSelection(initialModel) : undefined,
      parentSessionId,
      taskType,
      // Dynamic workflow gray gate (docs/dynamic-workflow/launch.md "Gray release" "On demand: activation"):
      // The same set of reading methods as offPeakPort - this time the create/resume parameters take precedence, and when absent, the Host is read and synchronized to the process.
      // workspace level conclusion. The reason for the value and "must be explicit Boolean" is contained in resolveDynamicWorkflowRuntimeGate.
      ...resolveDynamicWorkflowRuntimeGate(
        {
          dynamicWorkflowEnabled:
            "dynamicWorkflowEnabled" in params ? params.dynamicWorkflowEnabled : undefined,
          dynamicWorkflowMode:
            "dynamicWorkflowMode" in params ? params.dynamicWorkflowMode : undefined,
        },
        context.appRuntimePreferences,
      ),
      // Reason for repair: The tool allow/deny list on the protocol side is a session-level security boundary and must be entered into runtimeConfig.
      // You cannot rely solely on prompt text constraints, otherwise built-in tools and dynamic MCP tools may still cross the call surface.
      toolAllowlist: "toolAllowlist" in params ? params.toolAllowlist : undefined,
      toolDisallowlist: resolveSessionToolDenylist(params, workspace),
      nativeSearchEnhancementsEnabled: startupPreferences.nativeSearchEnhancementsEnabled,
      toolSearch: { mode: startupPreferences.toolSearchMode },
      totalTokensReminder: { enabled: startupPreferences.totalTokensReminderEnabled },
      // Whether Agent always runs in the background (07-subagent.md "Current Implementation of PixCode"); retain the remaining fields when bootstrap merges subagents.
      subagents: { alwaysBackground: startupPreferences.agentAlwaysBackgroundEnabled },
      modelContextBudgetStrategy: startupPreferences.modelContextBudgetStrategy,
      // Memory Settings is a master switch in addition to the existing CLI features.memory/use. only when closed
      // Write override to prevent the enable value from overwriting the user's existing CLI disable configuration.
      ...(startupPreferences.memoryEnabled ? {} : { memory: { enabled: false } }),
      // desktop-continuous session/create first parses the enabled MCP of ~/.pixcode/.agents by the UI,
      // But the protocol app-server itself will not read the MCP store on the UI/main side; createRecord did not read it before.
      // params.mcpServers injection runtimeConfig, resulting in the log runtimeHasMcpConfig=false, the tool never starts.
      // MCP is a runtime startup configuration, so runtimeConfig.mcp must be written once at the session creation/restoration boundary.
      ...(runtimeMcp ? { mcp: runtimeMcp } : {}),
      // Previously only the TUI path (tui-prompt-handler) was injected into titleGeneration,
      // The session (desktop/web/mobile) created by PixCode Protocol app-server is not transmitted, resulting in
      // `if (!config.titleGeneration) return false` of shouldAttemptSessionTitleGeneration
      // Always hit, the request for the model to generate title is never triggered, and the sidebar title always stops at the user query of first_input.
      // Here is a supplementary default configuration to enable it; whether it is generated or not is still determined by the runtime according to parent/taskType/turnNumber.
      // The automation execution session explicitly turns off secondary naming to prevent the answer content from overwriting the original user query title.
      titleGeneration: params.titleGenerationEnabled === false ? { enabled: false } : {},
      workingDirectory: workspace.workspacePath,
      // Identity isolation is separated from path execution: core only writes identity to session.workspace_id,
      // workingDirectory remains the actual path on the remote machine; the local workspace remains undefined.
      workspaceIdentity: workspace.workspaceIdentity as WorkspaceId | undefined,
    },
    // PixCode Protocol app-server did not previously inject a waitable interactive broker.
    // When core encounters permission / AskUserQuestion, it can only reject it by default, and the UI will never receive blocking requests.
    // Here, the blocking interaction is converted into a server-to-client JSON-RPC request, and the app releases the runtime through response.
    permissionBroker: createProtocolInteractionBroker(context),
    // The parentID of fork records the historical source and is still an independent root session; lineage cannot be used as a sub-agent to inherit permissions.
    ...(startupPreferences.appControlEnabled === true &&
    (taskType === "fork" ||
      (!parentSessionId && (taskType === "interactive" || taskType === "workflow_parent")))
      ? {
          sessionControl: createAppSessionControlBinding({
            requestClient: context.requestClient.bind(context),
            sessionId,
            workspacePath: workspace.workspacePath,
            workspaceIdentity: workspace.workspaceIdentity,
          }),
        }
      : {}),
    automationPort: createProtocolAutomationPort(context, () => ownSessionRecord),
    topicResourcePort: createProtocolTopicResourcePort(context),
    // The ability belongs to each input, not to the first connection that creates/restores the record. Delayed directory initialization, old-end and headless do not read plug-in storage.
    ...(!isReadonlyAgentSessionKind(taskType)
      ? {
          pluginDiscoveryPort: (() => {
            let port: ReturnType<typeof createProtocolPluginDiscoveryPort> | undefined;
            const current = () =>
              (port ??= createProtocolPluginDiscoveryPort(
                context,
                workspace,
                sessionId,
                context.deps.pluginActivationPort,
                () => ownSessionRecord,
              ));
            return {
              search: (input, request) => current().search(input, request),
              suggest: (input, request) => current().suggest(input, request),
            };
          })(),
        }
      : {}),
    // Only access the tool surface that has been opened by the Host; no injection is performed by default. Reuse the existing asynchronous factory,
    // Does not restore the old deferred ModelAdapter/Registry overlay, nor changes the Session Selection.
    ...(("offPeakToolEnabled" in params && params.offPeakToolEnabled === true) ||
    context.appRuntimePreferences.offPeakToolEnabled === true
      ? { offPeakPort: createProtocolOffPeakPort(context, () => ownSessionRecord) }
      : {}),
    resolveInitialBashShellSelection: startupPreferences.resolveInitialBashShellSelection,
    // Repair: The remote host has been excluded based on the workspace identity. Even if the remote host has a snapshot, it cannot be connected. The pushed sub-agent needs to create a new task before it can be used.
    // Whether to access or not only depends on the ability declared by the Host holding this stdio.
    ...(startupPreferences.subagentRuntimeConfigEnabled
      ? {
          readSubagentRuntimeConfig: async ({ signal, traceContext }) => {
            signal.throwIfAborted();
            const result = await context.requestClient(
              pixcodeProtocolMethods.subagentsReadRuntimeConfig,
              { sessionId, ...(context.sessionWorkspaceRoutingEnabled ? { workspace } : {}) },
              subagentRuntimeConfigSchema,
              {
                signal,
                timeoutMs: PIXCODE_SESSION_RUNTIME_PREFERENCES_REQUEST_TIMEOUT_MS,
                trace: { traceId: traceContext.traceId },
              },
            );
            signal.throwIfAborted();
            return result;
          },
        }
      : {}),
    // browser-use: agent.browsers.* will convert the command into interaction/browserExecute reverse request.
    browserControlPort: createProtocolBrowserControlBroker(context),
    // Protocol server is a trusted Desktop/Web/Mobile Host; the grayscale switch is explicitly injected from here.
    // It is not read from the workspace/project configuration or environment variables. You can still roll back to the hard block by deleting this field when closing.
    workspaceHookTrustEnabled: true,
    // Settings Trust without session has bypassed managed policy; session Runtime and
    // Workspace RPC must share the same provider held by the Host and cannot create default policies individually.
    workspaceHookPolicyProvider: context.deps.workspaceHookPolicyProvider,
    workspaceHookReviewHost: {
      taskId: sessionId,
      runId: `workspace-hook-run:${sessionId}:${crypto.randomUUID()}`,
      workspaceLabel:
        workspace.workspacePath.split(/[\\/]/u).filter(Boolean).at(-1) ?? workspace.workspacePath,
      ...(workspace.remoteSessionId ? { remoteSessionId: workspace.remoteSessionId } : {}),
    },
    sessionId,
    sessionStore: context.deps.sessionStore,
    traceContext,
    version: context.deps.version,
    modelIoFullRetentionEnabled: context.appRuntimePreferences.modelIoFullRetentionEnabled,
  });
  const now = Date.now();
  const record: PixCodeProtocolSessionRecord = {
    app,
    appControlEnabled: startupPreferences.appControlEnabled === true,
    createdAt: now,
    eventStore,
    memoryEnabled: startupPreferences.memoryEnabled,
    subagentRuntimeConfigEnabled: startupPreferences.subagentRuntimeConfigEnabled,
    modelContextBudgetStrategy: startupPreferences.modelContextBudgetStrategy,
    nativeSearchEnhancementsEnabled: startupPreferences.nativeSearchEnhancementsEnabled,
    toolSearchMode: startupPreferences.toolSearchMode,
    totalTokensReminderEnabled: startupPreferences.totalTokensReminderEnabled,
    agentAlwaysBackgroundEnabled: startupPreferences.agentAlwaysBackgroundEnabled,
    ...(parentSessionId ? { parentSessionId } : {}),
    persistence: "persistence" in params ? (params.persistence ?? "immediate") : "immediate",
    protocolEventSequences: new Map(),
    protocolToolInputTransmissions: new Map(),
    stateRevision: 0,
    taskType,
    traceContext,
    updatedAt: now,
    workspace,
  };
  // Once the app is materialized, it is held by the life cycle execution side. It must also be able to find and release it when a subscription wiring error occurs.
  context.sessions.set(sessionId, record);
  context.assertServing?.();
  let subscribed = true;
  let unsubscribeSessionEvents = () => {};
  let unsubscribeContextComposition = () => {};
  record.unsubscribe = () => {
    subscribed = false;
    unsubscribeSessionEvents();
    unsubscribeContextComposition();
  };
  unsubscribeSessionEvents = app.runtime.subscribeEvents({
    // Callbacks queued before unsubscribing may still be late and cannot pollute the session projection of the same name after restarting.
    onSessionEvent: (event) => {
      if (subscribed) onSessionEvent(context, record, event);
    },
  });
  unsubscribeContextComposition = subscribeSessionContextComposition(
    context,
    sessionId,
    app.runtime,
  );
  // Bind the belonging session for automation-port to read the real-time model/mode/thought of this session.
  ownSessionRecord = record;
  return record;
}

async function readPersistedSessionMessages(
  context: PixCodeProtocolAgentServerContext,
  sessionId: string,
): Promise<MessageWithParts[]> {
  return await (context.deps.sessionStore?.messages({
    sessionID: sessionId as SessionId,
  }) ?? []);
}

function derivePersistedSessionMode(
  messages: readonly MessageWithParts[],
): PixCodeSessionCreateParams["mode"] | undefined {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const info = messages[index]?.info;
    if (info?.role === "assistant" && isPixCodeSessionMode(info.mode)) return info.mode;
  }
  return undefined;
}

function isPixCodeSessionMode(
  value: unknown,
): value is NonNullable<PixCodeSessionCreateParams["mode"]> {
  return (
    value === "plan" ||
    value === "build" ||
    value === "edit" ||
    value === "yolo" ||
    value === "guarded" ||
    value === "auto"
  );
}

function toRuntimeModelSelection(
  model: PixCodeSessionCreateParams["model"],
): ModelSelection | undefined {
  if (!model) return undefined;
  return {
    modelId: model.modelId,
    providerId: model.providerId,
    ...(model.options ? { options: model.options } : {}),
  };
}

interface SnapshotPhaseDurationsMs {
  contextUsageBreakdownEvents: number;
  eventSeq: number;
  goalVerificationEvents: number;
  persistedMessages: number;
  persistedSession: number;
  rewindEvents: number;
  target: number;
  todos: number;
  buildSnapshot: number;
}

interface SnapshotWithDiagnostics {
  snapshot: Awaited<ReturnType<typeof buildSessionSnapshot>>;
  phaseDurationsMs: SnapshotPhaseDurationsMs;
}

async function snapshot(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
  knownSession?: SessionInfo | null,
  options: {
    contentProfile?: "full" | "index";
    messageLimit?: number;
    modelAvailability?: "all" | "current";
  } = {},
) {
  return (await snapshotWithDiagnostics(context, record, knownSession, options)).snapshot;
}

async function snapshotWithDiagnostics(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
  knownSession?: SessionInfo | null,
  options: {
    contentProfile?: "full" | "index";
    messageLimit?: number;
    modelAvailability?: "all" | "current";
  } = {},
): Promise<SnapshotWithDiagnostics> {
  const snapshotStartedAt = Date.now();
  const phaseDurationsMs: SnapshotPhaseDurationsMs = {
    contextUsageBreakdownEvents: 0,
    eventSeq: 0,
    goalVerificationEvents: 0,
    persistedMessages: 0,
    persistedSession: 0,
    rewindEvents: 0,
    target: 0,
    todos: 0,
    buildSnapshot: 0,
  };
  const measureSnapshotPhase = async <T>(
    phase: keyof Omit<SnapshotPhaseDurationsMs, "buildSnapshot">,
    read: () => Promise<T>,
  ): Promise<T> => {
    const phaseStartedAt = Date.now();
    try {
      return await read();
    } finally {
      phaseDurationsMs[phase] = Date.now() - phaseStartedAt;
    }
  };
  const [
    eventSeq,
    persistedMessages,
    session,
    rewindEvents,
    persistedTarget,
    persistedTodos,
    persistedGoalVerificationEvents,
    persistedContextUsageBreakdownEvents,
  ] = await Promise.all([
    measureSnapshotPhase("eventSeq", () =>
      getProtocolEventSeq(context, record, record.deliveryKind),
    ),
    measureSnapshotPhase("persistedMessages", () =>
      readSessionMessages(context, record, options.contentProfile),
    ),
    knownSession === undefined
      ? measureSnapshotPhase("persistedSession", () =>
          getPersistedSession(context, record.app.sessionId),
        )
      : knownSession,
    measureSnapshotPhase("rewindEvents", () => readSessionRewindEvents(record)),
    measureSnapshotPhase("target", () => readSnapshotTarget(context, record)),
    measureSnapshotPhase("todos", () => readSnapshotTodos(context, record)),
    measureSnapshotPhase("goalVerificationEvents", () =>
      readSessionTargetCompletionVerificationEvents(context, record),
    ),
    measureSnapshotPhase("contextUsageBreakdownEvents", () =>
      readSessionContextUsageBreakdownEvents(record),
    ),
  ]);
  const messages = projectActiveSessionMessages(persistedMessages, session, rewindEvents);
  const buildStartedAt = Date.now();
  const builtSnapshot = await buildSessionSnapshot({
    app: record.app,
    deliveryKind: record.deliveryKind,
    eventSeq,
    fallbackCreatedAt: record.createdAt,
    fallbackUpdatedAt: record.updatedAt,
    lastError: record.restoreWarning,
    messages: limitMessages(messages, options.messageLimit),
    modelAvailability: options.modelAvailability,
    persistedContextUsageBreakdownEvents,
    persistedGoalVerificationEvents,
    session,
    slashCommandOptions: {
      pluginPreparation: context.deps?.pluginPreparation,
      pluginDiscovery: context.deps?.pluginDiscovery,
      workspaceIdentity: record.workspace.workspaceIdentity,
      remoteSessionId: record.workspace.remoteSessionId,
      // The `/` directory of the session snapshot and the workspace presentation must give the same grayscale conclusion.
      // Otherwise, you can still see `workflow` in the sidebar panel in the closed state.
      dynamicWorkflowEnabled: context.appRuntimePreferences.dynamicWorkflowEnabled,
      env: context.deps.env,
      logger: context.logger,
    },
    stateRevision: record.stateRevision,
    target: persistedTarget,
    todos: persistedTodos,
    workspace: record.workspace,
  });
  phaseDurationsMs.buildSnapshot = Date.now() - buildStartedAt;
  const totalDurationMs = Date.now() - snapshotStartedAt;
  if (totalDurationMs >= SLOW_SNAPSHOT_LOG_THRESHOLD_MS) {
    // In the SSH scenario, the slowness is concentrated in the session snapshot, but the old log only has the total time taken.
    // Record each sub-phase when the threshold is exceeded, making it easy to distinguish sqlite wait, message reading and projection construction.
    context.logger?.warn("PixCode Protocol session snapshot slow", {
      durationMs: totalDurationMs,
      event: "pixcode_protocol.session_snapshot.slow",
      messageCount: messages.length,
      module: "bootstrap.pixcode_protocol",
      phaseDurationsMs,
      sessionId: record.app.sessionId,
      status: "completed",
      workspaceKey: record.workspace.workspaceKey,
      workspacePath: record.workspace.workspacePath,
    });
  }
  return { snapshot: builtSnapshot, phaseDurationsMs };
}

async function readSnapshotTarget(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
) {
  try {
    return await record.app.readTarget();
  } catch (error) {
    // goal is the persistent business state of session_target; snapshot cannot be swallowed silently when recovery fails.
    // Otherwise the UI will mistakenly think that the historical session has no target. Here the runtime projection is kept and protocol layer logs are recorded.
    context.logger?.warn("Failed to read persisted session goal for protocol snapshot", {
      errorMessage: error instanceof Error ? error.message : String(error),
      event: "pixcode_protocol.snapshot.target_read_failed",
      sessionId: record.app.sessionId,
    });
    return undefined;
  }
}

async function readSnapshotTodos(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
) {
  try {
    return await record.app.readTodos();
  } catch (error) {
    // todo is the authoritative short-term plan in the DB; if the recovery read fails, the UI needs to see an explicit log,
    // However, the protocol snapshot can still be used to restore the message history to the first screen.
    context.logger?.warn("Failed to read persisted session todos for protocol snapshot", {
      errorMessage: error instanceof Error ? error.message : String(error),
      event: "pixcode_protocol.snapshot.todos_read_failed",
      sessionId: record.app.sessionId,
    });
    return [];
  }
}

async function readSessionTargetCompletionVerificationEvents(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
): Promise<SessionEvent[]> {
  const sessionStore = context.deps.sessionStore;
  if (!sessionStore?.sessionEntries) {
    return [];
  }
  try {
    const entries = await sessionStore.sessionEntries({
      sessionID: record.app.sessionId as SessionId,
      type: SESSION_ENTRY_TARGET_COMPLETION_VERIFICATION,
    });
    return entries
      .map((entry, index) =>
        sessionEntryToTargetCompletionVerificationEvent(entry, record.app.sessionId, index),
      )
      .filter((event): event is SessionEvent => event !== null);
  } catch (error) {
    // The goal verifier timeline is a persistent fact for UI rounds; cannot be affected by read failures
    // The session subject is restored, but the log must be left, otherwise it will be difficult to troubleshoot packet loss after cold start.
    context.logger?.warn("Failed to read persisted goal verification entries", {
      errorMessage: error instanceof Error ? error.message : String(error),
      event: "pixcode_protocol.snapshot.goal_verification_entries_read_failed",
      sessionId: record.app.sessionId,
    });
    return [];
  }
}

function sessionEntryToTargetCompletionVerificationEvent(
  entry: {
    id: string;
    sessionID: SessionId;
    time: { created: number; updated: number };
    data: unknown;
  },
  fallbackSessionId: string,
  index: number,
): SessionEvent | null {
  const data = asRecord(entry.data);
  const payload = readTargetCompletionVerificationPayload(data.payload);
  if (!payload) {
    return null;
  }
  const eventId = stringValue(data.eventId) ?? entry.id;
  const traceId = stringValue(data.traceId) ?? "trace_restored_goal_verification";
  const turnId = stringValue(data.turnId);
  return {
    id: eventId as EventId,
    payload,
    sequenceNumber: numberValue(data.sequenceNumber) ?? index + 1,
    sessionId: (entry.sessionID ?? fallbackSessionId) as SessionId,
    timestamp: new Date(entry.time.updated || entry.time.created),
    traceId: traceId as TraceId,
    ...(turnId ? { turnId: turnId as TurnId } : {}),
    type: SessionEventType.TargetCompletionVerification,
  };
}

function readTargetCompletionVerificationPayload(
  value: unknown,
): TargetCompletionVerificationPayload | null {
  const record = asRecord(value);
  const targetId = stringValue(record.targetId);
  const verificationId = stringValue(record.verificationId);
  const status = stringValue(record.status);
  if (!targetId || !verificationId || !isTargetCompletionVerificationStatus(status)) {
    return null;
  }
  const verification = asGoalCompletionVerification(record.verification);
  const goalIteration = numberValue(record.goalIteration);
  const anchorAssistantMessageId = stringValue(record.anchorAssistantMessageId);
  const anchorTurnId = stringValue(record.anchorTurnId);
  return {
    targetId,
    verificationId,
    status,
    ...(verification ? { verification } : {}),
    ...(goalIteration ? { goalIteration } : {}),
    ...(anchorAssistantMessageId
      ? { anchorAssistantMessageId: anchorAssistantMessageId as MessageId }
      : {}),
    ...(anchorTurnId ? { anchorTurnId: anchorTurnId as TurnId } : {}),
  };
}

function isTargetCompletionVerificationStatus(
  status: string | undefined,
): status is TargetCompletionVerificationPayload["status"] {
  return (
    status === "started" ||
    status === "completed" ||
    status === "failed_closed" ||
    status === "cancelled"
  );
}

function asGoalCompletionVerification(
  value: unknown,
): TargetCompletionVerificationPayload["verification"] | undefined {
  const record = asRecord(value);
  if (typeof record.passed !== "boolean") {
    return undefined;
  }
  const reason = stringValue(record.reason);
  if (!reason) {
    return undefined;
  }
  return {
    nextAction: stringValue(record.nextAction),
    passed: record.passed,
    reason,
  };
}

function limitMessages<T>(messages: T[], limit?: number): T[] {
  return limit && limit > 0 ? messages.slice(-limit) : messages;
}

async function readSessionMessages(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
  contentProfile?: "full" | "index",
) {
  if (!context.deps.sessionStore) return [];
  return await context.deps.sessionStore.messages({
    sessionID: record.app.sessionId as SessionId,
    ...(contentProfile ? { contentProfile } : {}),
  });
}

async function readSessionContextUsageBreakdownEvents(
  record: PixCodeProtocolSessionRecord,
): Promise<SessionEvent[]> {
  const events = await record.eventStore.getEvents(record.app.sessionId as SessionId);
  return events.filter((event) => event.type === SessionEventType.ModelComplete);
}

async function readActiveSessionMessages(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
): Promise<MessageWithParts[]> {
  const [messages, session, rewindEvents] = await Promise.all([
    readSessionMessages(context, record),
    getPersistedSession(context, record.app.sessionId),
    readSessionRewindEvents(record),
  ]);
  return projectActiveSessionMessages(messages, session, rewindEvents);
}

async function readSessionRewindEvents(
  record: PixCodeProtocolSessionRecord,
): Promise<SessionEvent[]> {
  const events = await record.eventStore.getEvents(record.app.sessionId as SessionId);
  return events.filter((event) => event.type === SessionEventType.RewindTriggered);
}

function isUserVisibleSessionMessage(message: MessageWithParts): boolean {
  if (message.info.role !== "user") {
    return true;
  }
  const policy = getConversationMessageProjectionPolicy(message);
  return policy === "realUserInput" || policy === "timelineOnly";
}

async function getPersistedSession(
  context: PixCodeProtocolAgentServerContext,
  sessionId: string,
): Promise<SessionInfo | null> {
  const sessionStore = context.deps.sessionStore;
  if (!sessionStore) return null;
  const session = await sessionStore.getSession(sessionId as SessionId);
  if (!session) return null;
  // Protocol cold recovery first uses session.path to create a runtime, and the old version of identity/cwd mixed data must be cleared before materialization.
  return await repairPersistedRemoteSessionPaths(sessionStore, session, {
    onPersistenceFailure: (error) => {
      context.logger?.warn("Session path repair persistence failed; using in-memory repair", {
        errorMessage: error instanceof Error ? error.message : String(error),
        event: "pixcode_protocol.session.path_repair.persist_failed",
        sessionId,
      });
    },
  });
}

/**
 * Pure configuration class mutation reason: only changes the session selection, not counting user activities.
 * Same ruling as isConfigOnlySessionEvent - record.updatedAt is sessions-index
 * Source of fact for lastActivityAt / snapshot.session.updatedAt (task index sort time),
 * Cutting the model/cutting the depth of thinking/cutting the mode cannot push the task to the top of the list.
 */
const CONFIG_ONLY_MUTATION_REASONS = new Set([
  "model_changed",
  "thought_level_changed",
  "mode_changed",
]);

export async function afterStateMutation(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
  reason: string,
) {
  record.stateRevision++;
  const configOnlyMutation = CONFIG_ONLY_MUTATION_REASONS.has(reason);
  if (!configOnlyMutation) {
    record.updatedAt = Date.now();
  }
  const stateSnapshot = await snapshot(context, record, undefined, {
    modelAvailability: "current",
  });
  emitStateUpdated(context, record, reason, stateSnapshot.settings);
  return stateSnapshot;
}

function afterPromptAccepted(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
  reason: string,
) {
  record.stateRevision++;
  record.updatedAt = Date.now();
  emitStateUpdated(context, record, reason, { status: "running" });
  return {
    accepted: true as const,
    sessionId: record.app.sessionId,
    stateRevision: record.stateRevision,
  };
}

function emitStateUpdated(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
  reason: string,
  patch: unknown,
): void {
  const notification: PixCodeStateUpdatedNotification = {
    patch,
    reason,
    revision: record.stateRevision,
    scope: "session",
    sessionId: record.app.sessionId,
    type: "state.updated",
    workspace: record.workspace,
  };
  context.notify({ method: "state.updated", params: notification });
}
