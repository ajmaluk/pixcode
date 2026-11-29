import { Buffer } from "node:buffer";
import {
  createSessionId,
  SessionEventType,
  selectActiveConversationBranch,
  type BackgroundTaskInfo,
  type MessageWithParts,
  type SessionEvent,
  type SessionInfo,
  type SessionProjection,
  type ToolPart,
  STREAM_RECOVERY_DISCARDED_ERROR_NAME,
} from "@pixcode/contracts";
import {
  hasStructuredSubagentFacts,
  readLegacySubagentRunMetadata,
  readSubagentRunMetadata,
  type SubagentRunMetadata,
} from "@pixcode/core";
import type { PixCodeSessionEndedSubagent, PixCodeSessionRunningSubagent } from "@pixcode/shared";

const SUBAGENT_TOOL_NAMES = new Set(["Agent", "Task", "subagent"]);
const CANCELLATION_PATTERN = /abort|cancel|interrupt|stop/i;
const BACKGROUND_LAUNCH_ACK_PREFIX = "Async agent launched successfully.";

interface SubagentCandidate {
  parentMessageIds?: string[];
  agentId?: string;
  childSessionId: string;
  /** The parent tool part records background startup (part.metadata.background; the old part is the launch ACK prefix): its completed only means "started", not the final state of the child. */
  launchAcknowledged: boolean;
  /** The parent tool part does not have this new structured fact (written before the upgrade), and the launch ACK text is read in the original way. */
  legacyReceipt: boolean;
  /** The output file set during background startup (part.metadata.outputFile; the old part takes the output_file of launch ACK; metadata.json is in the same directory). */
  outputFile?: string;
  output: Record<string, unknown> | null;
  part: ToolPart;
  subagentType: string;
  summary?: string;
  startedAt?: number;
  stoppedAt?: number;
  stoppedStatus?: "success" | "failed" | "cancelled";
  title: string;
}

interface SubagentEventRelation {
  agentId?: string;
  childSessionId?: string;
  description?: string;
  startedAt?: number;
  stoppedAt?: number;
  stoppedStatus?: "success" | "failed" | "cancelled";
  subagentType?: string;
  summary?: string;
}

export interface SessionSubagentProjection {
  revision: number;
  running: PixCodeSessionRunningSubagent[];
  ended: PixCodeSessionEndedSubagent[];
}

export interface ProjectSessionSubagentsInput {
  revision: number;
  parentSession: SessionInfo;
  messages: readonly MessageWithParts[];
  childSessionsById: ReadonlyMap<string, SessionInfo>;
  childMessagesById: ReadonlyMap<string, readonly MessageWithParts[]>;
  childProjectionsById: ReadonlyMap<string, SessionProjection>;
  parentProjection?: SessionProjection;
  parentEvents?: readonly SessionEvent[];
  /**
   * The startup time of the current runtime process (`performance.timeOrigin`). When given, starts earlier than this process, and this process
   * Agents without any live facts are judged as legacy of the previous generation runtime and are no longer considered running. By default, this judgment is not made.
   */
  runtimeStartedAt?: number;
  /**
   * previous generation runtime legacy candidate metadata.json(according to childSessionId), used by the asynchronous layer
   * `loadPreviousRuntimeRunMetadata` Read ahead. It is the only final state that is retained across processes: the new process cannot read the memory of the old process.
   * SubagentStopped. Agents that are stopped uniformly during normal shutdown can only be identified as stopped from here.
   */
  previousRuntimeRunMetadata?: ReadonlyMap<string, SubagentRunMetadata>;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function stringField(source: Record<string, unknown>, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = nonEmptyString(source[key]);
    if (value) return value;
  }
  return undefined;
}

function parseJsonObject(value: string | undefined): Record<string, unknown> | null {
  if (!value) return null;
  try {
    return asRecord(JSON.parse(value) as unknown);
  } catch {
    return null;
  }
}

// Only used for old parts without structured facts: reads exactly the same as before the part.metadata fact was introduced.
function agentIdFromLaunchAcknowledgement(value: string | undefined): string | undefined {
  if (!value) return undefined;
  return nonEmptyString(value.match(/(?:^|\n)agentId:\s*([^\s(]+)/)?.[1]);
}

function contentBlocksToText(value: unknown): string | undefined {
  if (!Array.isArray(value)) return undefined;
  const text = value
    .map((block) => nonEmptyString(asRecord(block).text))
    .filter((item): item is string => Boolean(item))
    .join("\n\n");
  return text || undefined;
}

function subagentEventRelations(
  events: readonly SessionEvent[] | undefined,
): ReadonlyMap<string, SubagentEventRelation> {
  const relations = new Map<string, SubagentEventRelation>();
  for (const event of events ?? []) {
    if (
      event.type !== SessionEventType.SubagentSpawned &&
      event.type !== SessionEventType.SubagentStopped
    ) {
      continue;
    }
    const payload = asRecord(event.payload);
    const parentToolCallId = stringField(payload, "parentToolCallId");
    if (!parentToolCallId) continue;
    const current = relations.get(parentToolCallId) ?? {};
    if (event.type === SessionEventType.SubagentSpawned) {
      relations.set(parentToolCallId, {
        ...current,
        agentId: stringField(payload, "agentId") ?? current.agentId,
        childSessionId: stringField(payload, "childSessionId") ?? current.childSessionId,
        description: stringField(payload, "description", "prompt") ?? current.description,
        startedAt: event.timestamp.getTime(),
        subagentType: stringField(payload, "agentType") ?? current.subagentType,
      });
      continue;
    }
    const status = stringField(payload, "status");
    relations.set(parentToolCallId, {
      ...current,
      agentId: stringField(payload, "agentId") ?? current.agentId,
      childSessionId: stringField(payload, "childSessionId") ?? current.childSessionId,
      stoppedAt: event.timestamp.getTime(),
      stoppedStatus:
        status === "cancelled" || status === "stopped"
          ? "cancelled"
          : status === "failed" || status === "error"
            ? "failed"
            : "success",
      summary:
        stringField(payload, "summaryText", "result", "error", "description") ?? current.summary,
    });
  }
  return relations;
}

function activeBranchMessages(
  session: SessionInfo,
  messages: readonly MessageWithParts[],
): MessageWithParts[] {
  return selectActiveConversationBranch(messages, {
    branchCutAfterMessageId: session.revert?.branchCutAfterMessageID,
    rewindCreatedMessageId: session.revert?.createdMessageID,
    rewindKeptMessageIds: session.revert?.keptMessageIDs,
    rewindTargetMessageId: session.revert?.targetMessageID,
  });
}

function candidateFromToolPart(
  part: ToolPart,
  relation?: SubagentEventRelation,
): SubagentCandidate | null {
  if (!SUBAGENT_TOOL_NAMES.has(part.tool)) return null;
  const completedOutput =
    part.state.status === "completed" ? nonEmptyString(part.state.output) : undefined;
  const output = parseJsonObject(completedOutput);
  const input = asRecord(part.state.input);
  const stateMetadata = "metadata" in part.state ? asRecord(part.state.metadata) : {};
  const metadata = { ...asRecord(part.metadata), ...stateMetadata };
  // Reason for repair (2026-11-10): Originally, the background startup was determined based on the startup receipt prefix, and the agentId and output_file were obtained from the receipt text using regular expressions;
  // The text format will change, and if it is too long, it will be truncated. If the parent agent does not have Read/Bash, the receipt will not have an output_file line. Now settle the identity with the backend
  // Start writing the facts into part.metadata (agentId / childSessionId / outputFile are written together, and background is added in the background), and read them first.
  // Reason for repair (2026-11-11, !3624 review CR-01): The old part written before the upgrade does not have these fields, and the read-only structured field is the old Agent
  // It is no longer listed in the sub-session directory; without these fields, the receipt text is read according to the original logic, exactly the same as before.
  const legacyReceipt = !hasStructuredSubagentFacts(part.metadata);
  const agentId = legacyReceipt
    ? (stringField(output ?? {}, "agentId") ??
      agentIdFromLaunchAcknowledgement(completedOutput) ??
      stringField(metadata, "agentId") ??
      relation?.agentId)
    : (stringField(metadata, "agentId") ??
      stringField(output ?? {}, "agentId") ??
      relation?.agentId);
  const childSessionId =
    stringField(output ?? {}, "childSessionId") ??
    stringField(metadata, "childSessionId") ??
    relation?.childSessionId ??
    (agentId ? createSessionId(`subagent_${agentId}`) : undefined);
  if (!childSessionId) return null;
  const title =
    stringField(output ?? {}, "description") ??
    stringField(input, "description") ??
    stringField(metadata, "description") ??
    relation?.description ??
    stringField(input, "prompt") ??
    "Subagent";
  const launchAcknowledged = legacyReceipt
    ? completedOutput?.startsWith(BACKGROUND_LAUNCH_ACK_PREFIX) === true
    : part.state.status === "completed" && metadata.background === true;
  const outputFile = !launchAcknowledged
    ? undefined
    : legacyReceipt
      ? // Get to the end of the line: Windows user directories may have spaces.
        nonEmptyString(completedOutput?.match(/(?:^|\n)output_file:[ \t]*([^\r\n]+)/)?.[1]?.trim())
      : stringField(metadata, "outputFile");
  return {
    childSessionId,
    launchAcknowledged,
    legacyReceipt,
    ...(outputFile ? { outputFile } : {}),
    part,
    output,
    agentId: agentId ?? part.callID,
    subagentType:
      stringField(output ?? {}, "agentType") ??
      stringField(metadata, "agentType") ??
      relation?.subagentType ??
      stringField(input, "subagent_type", "agent", "agentType") ??
      "subagent",
    title,
    summary:
      contentBlocksToText(output?.content) ??
      stringField(output ?? {}, "result", "summary") ??
      (part.state.status === "error" ? nonEmptyString(part.state.error) : undefined) ??
      relation?.summary,
    ...(relation?.startedAt !== undefined ? { startedAt: relation.startedAt } : {}),
    ...(relation?.stoppedAt !== undefined ? { stoppedAt: relation.stoppedAt } : {}),
    ...(relation?.stoppedStatus ? { stoppedStatus: relation.stoppedStatus } : {}),
  };
}

function collectCandidates(
  session: SessionInfo,
  messages: readonly MessageWithParts[],
  parentEvents?: readonly SessionEvent[],
): SubagentCandidate[] {
  const candidates = new Map<string, SubagentCandidate>();
  const relations = subagentEventRelations(parentEvents);
  for (const message of activeBranchMessages(session, messages)) {
    for (const part of message.parts) {
      if (part.type !== "tool") continue;
      const candidate = candidateFromToolPart(part, relations.get(part.callID));
      if (candidate) {
        const previous = candidates.get(candidate.childSessionId);
        candidates.set(candidate.childSessionId, {
          ...candidate,
          parentMessageIds: [
            ...new Set([...(previous?.parentMessageIds ?? []), String(message.info.id)]),
          ],
        });
      }
    }
  }
  return [...candidates.values()];
}

/** Shared parsing and active branch filtering with identity candidates, the presence or absence of a projected row cannot be used in place of persistent origin. */
export function collectSubagentParentMessageIds(
  session: SessionInfo,
  messages: readonly MessageWithParts[],
  parentEvents?: readonly SessionEvent[],
): Record<string, string[]> {
  return Object.fromEntries(
    collectCandidates(session, messages, parentEvents).map((candidate) => [
      candidate.childSessionId,
      candidate.parentMessageIds ?? [],
    ]),
  );
}

export function collectSubagentChildSessionIds(
  session: SessionInfo,
  messages: readonly MessageWithParts[],
  parentEvents?: readonly SessionEvent[],
): string[] {
  return collectCandidates(session, messages, parentEvents).map(
    (candidate) => candidate.childSessionId,
  );
}

function lastChildOutcome(messages: readonly MessageWithParts[] | undefined): {
  endedAt?: number;
  status?: "success" | "failed" | "cancelled";
  summary?: string;
} {
  if (!messages || messages.length === 0) return {};
  const assistantMessages = messages.filter((message) => message.info.role === "assistant");
  const last = assistantMessages.at(-1);
  if (!last || last.info.role !== "assistant") return {};
  // The invalid half of stream recovery assistant is dropped with error, but the sub-session will start from the anchor point immediately.
  // Resend; it is the last one that only shows that the recovery is still in progress or the process has exited, but it is not the final state of "sub-session failure".
  if (last.info.error && last.info.error.name === STREAM_RECOVERY_DISCARDED_ERROR_NAME) {
    return {};
  }
  const text = last.parts
    .flatMap((part) => (part.type === "text" && part.ignored !== true ? [part.text.trim()] : []))
    .filter(Boolean)
    .join("\n\n");
  const errorName = last.info.error?.name;
  const errorSummary = last.info.error
    ? (stringField(last.info.error.data ?? {}, "message", "error", "detail") ?? errorName)
    : undefined;
  const hasToolRound = last.parts.some((part) => part.type === "tool");
  return {
    ...(last.info.time.completed ? { endedAt: last.info.time.completed } : {}),
    ...(text || errorSummary ? { summary: text || errorSummary } : {}),
    ...(errorName
      ? { status: CANCELLATION_PATTERN.test(errorName) ? "cancelled" : "failed" }
      : // Bug root cause: After the assistant issues a tool call, the model step will also write completed/finish;
        // However, the child session is still executing tools such as Bash, and "end of this round" cannot be regarded as "child session final state".
        // Only the final assistant message without the tool part can provide a successful outcome.
        !hasToolRound && (last.info.time.completed || last.info.finish)
        ? { status: "success" }
        : {}),
  };
}

function findBackgroundTask(
  projection: SessionProjection | undefined,
  candidate: SubagentCandidate,
): BackgroundTaskInfo | undefined {
  return projection?.backgroundTasks.find(
    (task) =>
      task.taskKind === "subagent" &&
      (task.childSessionId === candidate.childSessionId ||
        task.toolCallId === candidate.part.callID ||
        task.taskId === candidate.agentId),
  );
}

/**
 * Agents whose previous generation runtime process was started and which are no longer active. The child only runs in the process that started it, and the process exits
 * It is impossible to still run after (crash, kill); the registry of the new process is empty, persistent launch ACK / running part
 * They will not be overwritten, so the old logic will permanently display them as running (the stop button cannot find the target).
 * The Agent restored by SendMessage in this process has the spawn event of this process, and startedAt is later than the process startup;
 * If the child session is still updated after this process is started (another process is running it), it will not be regarded as legacy.
 */
function candidateLaunchedAt(candidate: SubagentCandidate): number | undefined {
  return (
    candidate.startedAt ??
    ("time" in candidate.part.state ? candidate.part.state.time.start : undefined)
  );
}

function isFromPreviousRuntime(input: {
  candidate: SubagentCandidate;
  childSession: SessionInfo;
  runtimeStartedAt?: number;
}): boolean {
  if (input.runtimeStartedAt === undefined) return false;
  const launchedAt = candidateLaunchedAt(input.candidate);
  return (
    launchedAt !== undefined &&
    launchedAt < input.runtimeStartedAt &&
    input.childSession.time.updated < input.runtimeStartedAt
  );
}

function runningStatus(input: {
  background?: BackgroundTaskInfo;
  candidate: SubagentCandidate;
  childOutcome: ReturnType<typeof lastChildOutcome>;
  childProjection?: SessionProjection;
  fromPreviousRuntime: boolean;
  parentProjection?: SessionProjection;
}): PixCodeSessionRunningSubagent["status"] | undefined {
  if (input.background?.status === "running") {
    return input.background.blocked ? "blocked" : "running";
  }
  if (input.childProjection?.status === "waiting") return "waiting";
  if (input.childProjection?.status === "running") return "running";
  // The parent tool part of async Agent is marked as completed immediately after launch ACK.
  // The partial parent projection may temporarily not have a background task that is still running. At this time just press
  // The tool part will misjudge the child as ended and clear the V4 running line during cold seed.
  // When the child has no final output and the spawn relation has no stop, the background startup fact itself
  // is a resumable running fact; the true final state is still prioritized by background/child projection/outcome.
  // Reason for fix: run_in_background === true for reading original input here. Agent always runs in the background and there is nothing in the input
  // In this field, a running background subagent is considered terminated when cold starting the seed; now reads the structured background startup fact.
  // Known and accepted boundaries: launchAcknowledged is still false in the millisecond window before the launch receipt is returned. At this time, it is handed over to the following
  // Parent projection judgment; the old logic in this window will judge startup failure as running.
  if (
    input.candidate.launchAcknowledged &&
    input.background === undefined &&
    input.childProjection === undefined &&
    input.candidate.stoppedStatus === undefined &&
    input.childOutcome.status === undefined &&
    !input.fromPreviousRuntime
  ) {
    return "running";
  }
  if (
    input.parentProjection?.activeToolCalls.some(
      (tool) =>
        tool.toolCallId === input.candidate.part.callID &&
        (tool.status === "pending" || tool.status === "running"),
    )
  ) {
    return "running";
  }
  return input.parentProjection &&
    !input.fromPreviousRuntime &&
    (input.candidate.part.state.status === "pending" ||
      input.candidate.part.state.status === "running")
    ? "running"
    : undefined;
}

function terminalBackgroundStatus(
  task: BackgroundTaskInfo | undefined,
): PixCodeSessionEndedSubagent["status"] | undefined {
  switch (task?.status) {
    case "completed":
      return "success";
    case "cancelled":
      return "cancelled";
    case "failed":
    case "timed_out":
    case "spawn_error":
      return "failed";
    case "lost":
      return "lost";
    default:
      return undefined;
  }
}

/** The final state of metadata.json is mapped to the state of the subagent directory; running is not the final state (it stops here when the old process exits). */
function runMetadataEndedStatus(
  metadata: SubagentRunMetadata | undefined,
): PixCodeSessionEndedSubagent["status"] | undefined {
  switch (metadata?.status) {
    case "completed":
      return "success";
    case "failed":
      return "failed";
    case "stopped":
      return "cancelled";
    default:
      return undefined;
  }
}

function endedStatus(input: {
  background?: BackgroundTaskInfo;
  candidate: SubagentCandidate;
  childOutcome: ReturnType<typeof lastChildOutcome>;
  childProjection?: SessionProjection;
  fromPreviousRuntime: boolean;
  runMetadata?: SubagentRunMetadata;
}): PixCodeSessionEndedSubagent["status"] {
  const backgroundStatus = terminalBackgroundStatus(input.background);
  if (backgroundStatus) return backgroundStatus;
  if (input.childProjection?.status === "error") return "failed";
  if (input.childProjection?.status === "completed") return "success";
  if (input.candidate.part.state.status === "error") {
    return CANCELLATION_PATTERN.test(input.candidate.part.state.error) ? "cancelled" : "failed";
  }
  if (input.candidate.stoppedStatus) return input.candidate.stoppedStatus;
  // The final states written by the previous generation process (unified stop, failure, and completion during normal shutdown) are only retained across processes in metadata.json.
  // Same source of truth as reconciliation at recovery (!3562 Review Round 2 CR-01).
  const metadataStatus = input.fromPreviousRuntime
    ? runMetadataEndedStatus(input.runMetadata)
    : undefined;
  if (metadataStatus) return metadataStatus;
  // The previous generation process did not write down the final status when it exited: the background Agent's launch ACK was also completed, and success cannot be determined based on this.
  // After the known final state (child projection, tool error, SubagentStopped, metadata.json), only add "Nothing
  // final state", do not cover them (!3562 review SG-01).
  if (input.fromPreviousRuntime && input.childOutcome.status === undefined) return "lost";
  const outputStatus = stringField(input.candidate.output ?? {}, "status");
  if (outputStatus === "cancelled" || outputStatus === "stopped") return "cancelled";
  if (outputStatus === "failed" || outputStatus === "error") return "failed";
  // The background launch record (part.metadata.background; the old part is a plain text launch ACK) is synonymous with the structured async_launched: completed only means that it has been started, and the final state depends on the child.
  // Reason for repair: Previously, when the tool part's "completed" was pressed to determine success, the background Agent whose child had failed in the cold query was displayed as successful.
  if (outputStatus === "async_launched" || input.candidate.launchAcknowledged) {
    return input.childOutcome.status ?? "lost";
  }
  if (input.candidate.part.state.status === "completed") return "success";
  return input.childOutcome.status ?? "lost";
}

function startedAt(
  candidate: SubagentCandidate,
  background?: BackgroundTaskInfo,
): number | undefined {
  if (background?.startedAt) return background.startedAt.getTime();
  if (candidate.startedAt !== undefined) return candidate.startedAt;
  return "time" in candidate.part.state ? candidate.part.state.time.start : undefined;
}

/**
 * Pre-read metadata.json for the background Agent that may be left over from the previous generation runtime (the background starts earlier than this process starts),
 * `previousRuntimeRunMetadata` handed to `projectSessionSubagents`. The path is recorded on the part at startup.
 * outputFile: If the storage configuration is changed later, it will not be affected. Old parts without structured facts follow the original logic: use launch ACK first
 * output_file, press if not available runner directory layout `<outputRootDir>/<parent session>/<agentId>`;`outputRootDir`
 * Only parse when needed. Those that cannot be read are not included in the result, and the projection is processed according to the original criterion.
 */
export async function loadPreviousRuntimeRunMetadata(input: {
  parentSession: SessionInfo;
  messages: readonly MessageWithParts[];
  parentEvents?: readonly SessionEvent[];
  runtimeStartedAt: number;
  resolveOutputRootDir?: () => string | undefined;
}): Promise<Map<string, SubagentRunMetadata>> {
  const result = new Map<string, SubagentRunMetadata>();
  const launches = collectCandidates(
    input.parentSession,
    input.messages,
    input.parentEvents,
  ).filter((candidate) => {
    const launchedAt = candidateLaunchedAt(candidate);
    return (
      candidate.launchAcknowledged &&
      candidate.agentId !== undefined &&
      launchedAt !== undefined &&
      launchedAt < input.runtimeStartedAt
    );
  });
  let outputRootDir: string | undefined;
  let outputRootResolved = false;
  await Promise.all(
    launches.map(async (candidate) => {
      if (!candidate.legacyReceipt) {
        if (!candidate.outputFile) return;
        const metadata = await readSubagentRunMetadata({
          agentId: candidate.agentId!,
          outputFile: candidate.outputFile,
        });
        if (metadata) result.set(candidate.childSessionId, metadata);
        return;
      }
      if (!candidate.outputFile && !outputRootResolved) {
        outputRootResolved = true;
        outputRootDir = input.resolveOutputRootDir?.();
      }
      if (!candidate.outputFile && !outputRootDir) return;
      const metadata = await readLegacySubagentRunMetadata({
        agentId: candidate.agentId!,
        ...(candidate.outputFile ? { outputFile: candidate.outputFile } : {}),
        ...(outputRootDir ? { outputRootDir } : {}),
        parentSessionId: input.parentSession.id,
      });
      if (metadata) result.set(candidate.childSessionId, metadata);
    }),
  );
  return result;
}

export function projectSessionSubagents(
  input: ProjectSessionSubagentsInput,
): SessionSubagentProjection {
  const running: PixCodeSessionRunningSubagent[] = [];
  const ended: PixCodeSessionEndedSubagent[] = [];
  for (const candidate of collectCandidates(
    input.parentSession,
    input.messages,
    input.parentEvents,
  )) {
    const childSession = input.childSessionsById.get(candidate.childSessionId);
    if (!childSession || childSession.taskType !== "subagent_child") continue;
    const childProjection = input.childProjectionsById.get(candidate.childSessionId);
    const background = findBackgroundTask(input.parentProjection, candidate);
    const childOutcome = lastChildOutcome(input.childMessagesById.get(candidate.childSessionId));
    const fromPreviousRuntime = isFromPreviousRuntime({
      candidate,
      childSession,
      runtimeStartedAt: input.runtimeStartedAt,
    });
    const liveStatus = runningStatus({
      background,
      candidate,
      childOutcome,
      childProjection,
      fromPreviousRuntime,
      parentProjection: input.parentProjection,
    });
    const common = {
      childSessionId: candidate.childSessionId,
      ...(candidate.agentId ? { agentId: candidate.agentId } : {}),
      toolCallId: candidate.part.callID,
      subagentType: candidate.subagentType,
      title: candidate.title,
      ...(startedAt(candidate, background) !== undefined
        ? { startedAt: startedAt(candidate, background) }
        : {}),
    };
    if (liveStatus) {
      running.push({ ...common, status: liveStatus });
      continue;
    }
    const stateEndedAt =
      "time" in candidate.part.state && "end" in candidate.part.state.time
        ? candidate.part.state.time.end
        : undefined;
    const runMetadata = input.previousRuntimeRunMetadata?.get(candidate.childSessionId);
    const persistedStatus = endedStatus({
      background,
      candidate,
      childOutcome,
      childProjection,
      fromPreviousRuntime,
      runMetadata,
    });
    // The tool end of the first foreground Agent is earlier than the child final state after SendMessage is restored;
    // Cold queries must use a new round of persistent results, otherwise the cleanup time will mistakenly filter new results.
    const resumedOutcome =
      !candidate.launchAcknowledged &&
      fromPreviousRuntime &&
      childOutcome.status !== undefined &&
      (childOutcome.endedAt ?? 0) > (stateEndedAt ?? 0)
        ? childOutcome
        : undefined;
    const status = resumedOutcome?.status ?? persistedStatus;
    const summary = resumedOutcome?.summary ?? candidate.summary ?? childOutcome.summary;
    const metadataEndedAt =
      fromPreviousRuntime && runMetadataEndedStatus(runMetadata) === status
        ? runMetadata?.completedAt
        : undefined;
    ended.push({
      ...common,
      status,
      ...(summary ? { summary } : {}),
      endedAt:
        // The legacy Agent stops at the moment when the old process was last placed before exiting, and the launch ACK time is not its end time.
        (fromPreviousRuntime && status === "lost"
          ? (childOutcome.endedAt ?? childSession.time.updated)
          : undefined) ??
        metadataEndedAt ??
        resumedOutcome?.endedAt ??
        background?.completedAt?.getTime() ??
        candidate.stoppedAt ??
        stateEndedAt ??
        childOutcome.endedAt ??
        childSession.time.updated,
    });
  }
  running.sort(
    (left, right) =>
      (right.startedAt ?? 0) - (left.startedAt ?? 0) ||
      right.childSessionId.localeCompare(left.childSessionId),
  );
  ended.sort(
    (left, right) =>
      (right.endedAt ?? 0) - (left.endedAt ?? 0) ||
      right.childSessionId.localeCompare(left.childSessionId),
  );
  return { revision: input.revision, running, ended };
}

function encodeCursor(item: PixCodeSessionEndedSubagent): string {
  return Buffer.from(
    JSON.stringify({ childSessionId: item.childSessionId, endedAt: item.endedAt ?? 0 }),
  ).toString("base64url");
}

function decodeCursor(cursor: string | undefined): {
  childSessionId: string;
  endedAt: number;
} | null {
  if (!cursor) return null;
  try {
    const value = asRecord(
      JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as unknown,
    );
    const childSessionId = nonEmptyString(value.childSessionId);
    const endedAt = value.endedAt;
    return childSessionId && typeof endedAt === "number" ? { childSessionId, endedAt } : null;
  } catch {
    return null;
  }
}

export function paginateEndedSubagents(
  ended: readonly PixCodeSessionEndedSubagent[],
  options: { cursor?: string; limit: number },
): { items: PixCodeSessionEndedSubagent[]; nextCursor?: string } {
  const cursor = decodeCursor(options.cursor);
  const start = cursor
    ? ended.findIndex(
        (item) =>
          (item.endedAt ?? 0) < cursor.endedAt ||
          ((item.endedAt ?? 0) === cursor.endedAt &&
            item.childSessionId.localeCompare(cursor.childSessionId) < 0),
      )
    : 0;
  if (start < 0) return { items: [] };
  const items = ended.slice(start, start + options.limit);
  const last = items.at(-1);
  return {
    items,
    ...(last && start + items.length < ended.length ? { nextCursor: encodeCursor(last) } : {}),
  };
}
