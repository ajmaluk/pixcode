import { isHighspeedProviderId, resolveExecutionState } from "@pixcode/shared";
import type { ForkCommitBundle, ModelSelection } from "@pixcode/contracts";
import {
  RewindStrategy,
  SESSION_ENTRY_MODEL_SELECTION,
  SESSION_ENTRY_TARGET_COMPLETION_VERIFICATION,
  SessionEventType,
  createSessionId,
  traceContextToLogContext,
} from "../deps.js";
import type { MessageWithParts, SessionEntryInfo, SessionGoal, SessionId } from "../deps.js";
import {
  cloneMessageForFork,
  clonePartForFork,
  isHiddenReminderMessage,
} from "../helpers/index.js";
import { buildExecutionStateEntry, readRuntimeExecutionState } from "../execution-state.js";
import { buildForkedPromptSnapshotEntry } from "../helpers/prompt-snapshot.js";
import { cloneModelSelection } from "../model-selection.js";
import type { StableConversationForkGoalBoundary, WorkspaceForkResult } from "../types.js";
import type { AtomicConversationForkOptions, ForkCommitRuntime } from "./contract.js";
import {
  buildAtomicForkNotice,
  buildForkEnvironmentUpdate,
  buildForkedSessionInput,
  buildSelectionSideChatBoundary,
  cloneVerifierEntryForAtomicFork,
  createForkIdentityMap,
  remapGoalForFork,
  stableForkError,
  withoutSelectionSideChatGoalBoundary,
} from "./builders.js";

const MODEL_SELECTION_ENTRY_SUFFIX = ":runtime-model-selection";

function modelSelectionFromMessage(message: MessageWithParts): ModelSelection | undefined {
  // Hidden reminders (such as the interruption mark after stopping) only remember provider/model without options, which is not the selection fact at this point.
  if (isHiddenReminderMessage(message)) return undefined;
  const selection = persistedModelSelectionOfMessage(message);
  // Acceleration card Selection is a single-round execution fact of `selectionScope=execution` (highspeed-card-spec §5),
  // Only valid if paired with the same round of requestAuth. The child inherits it and will reside on the credential-free acceleration Provider:
  // The user sees "the original model was not brought over after the fork", and the sub-session will fail with ModelRequestAuthMissing in the first round.
  // Therefore, skip this message, continue forward to find the latest common selection, and finally fall back to the runtime resident Selection.
  return selection && isHighspeedProviderId(selection.providerId) ? undefined : selection;
}

function persistedModelSelectionOfMessage(message: MessageWithParts): ModelSelection | undefined {
  if (message.info.role === "user") {
    return message.info.modelSelection && cloneModelSelection(message.info.modelSelection);
  }
  if (!message.info.modelId || !message.info.providerId) return undefined;
  return {
    modelId: message.info.modelId,
    providerId: message.info.providerId,
    ...(message.info.reasoningLevel
      ? { options: { reasoningLevel: message.info.reasoningLevel } }
      : {}),
  };
}

function resolveForkModelSelection(
  runtime: ForkCommitRuntime,
  messages: readonly MessageWithParts[],
  explicit?: ModelSelection,
): ModelSelection | undefined {
  // Acceleration Provider cannot become the child's resident Selection (see modelSelectionFromMessage for the reason),
  // When the caller explicitly passes it in, it will also be skipped and fall back to the historical normal selection/runtime resident selection.
  if (explicit && !isHighspeedProviderId(explicit.providerId)) return cloneModelSelection(explicit);
  const historical = [...messages].reverse().map(modelSelectionFromMessage).find(Boolean);
  const runtimeSelection = runtime.getSessionModelSelection();
  const identity = historical ?? runtimeSelection;
  if (!identity) return undefined;
  const historicalOptions = historical?.options;
  const reasoningLevel =
    historicalOptions?.reasoningLevel ?? runtimeSelection?.options?.reasoningLevel;
  return {
    modelId: identity.modelId,
    providerId: identity.providerId,
    ...(reasoningLevel !== undefined
      ? {
          options: { reasoningLevel },
        }
      : {}),
  };
}

function buildModelSelectionEntry(
  childSessionId: SessionId,
  modelSelection: ModelSelection | undefined,
): SessionEntryInfo {
  const timestamp = Date.now();
  return {
    id: `${childSessionId}${MODEL_SELECTION_ENTRY_SUFFIX}`,
    sessionID: childSessionId,
    type: SESSION_ENTRY_MODEL_SELECTION,
    touchSession: false,
    time: { created: timestamp, updated: timestamp },
    data: modelSelection ? cloneModelSelection(modelSelection) : null,
  };
}

function collectForkGoalSnapshots(
  messages: readonly MessageWithParts[],
  boundary: StableConversationForkGoalBoundary,
): SessionGoal[] {
  const byId = new Map<string, SessionGoal>();
  for (const message of messages) {
    const goalBoundary = message.info.anchor?.goalBoundary;
    if (goalBoundary?.kind === "snapshot") {
      byId.set(goalBoundary.target.targetID, goalBoundary.target);
    }
  }
  if (boundary.kind === "snapshot") byId.set(boundary.target.targetID, boundary.target);
  return [...byId.values()];
}

function collectVerifierEntryIds(
  messages: readonly MessageWithParts[],
  boundary: StableConversationForkGoalBoundary,
): Set<string> {
  const ids = new Set<string>();
  for (const message of messages) {
    const goalBoundary = message.info.anchor?.goalBoundary;
    if (goalBoundary?.kind === "snapshot") {
      for (const id of goalBoundary.verificationEntryIds) ids.add(id);
    }
  }
  if (boundary.kind === "snapshot") {
    for (const id of boundary.verificationEntryIds) ids.add(id);
  }
  return ids;
}

/** Pure synchronous planning: the database can reuse complete boundary and ID rewrite rules with lightweight snapshots within the same transaction. */
export function buildAtomicConversationForkBundle(
  runtime: ForkCommitRuntime,
  options: AtomicConversationForkOptions,
  allEntries: readonly SessionEntryInfo[] = [],
): ForkCommitBundle {
  const childSessionId = options.forkedSessionId ?? createSessionId();
  const kind = options.kind ?? "fork";
  const currentExecutionState = readRuntimeExecutionState(runtime);
  const historicalInfo = [...options.messages]
    .reverse()
    .find((message) => message.info.role === "assistant")?.info;
  // Keep the historical permission selection of the original stable fork, and do not allow new entries to overwrite it with the current permissions of the parent task.
  const executionState =
    kind === "selection_side_chat" || historicalInfo?.role !== "assistant"
      ? currentExecutionState
      : resolveExecutionState(historicalInfo);
  // The auxiliary dialog explicitly does not copy Goal target/verifier entries and cannot still
  // The goalBoundary of the parent message is handed over to strict fork clone, otherwise any Goal state will require that it does not exist.
  // child-local identity. Only remove the boundary for goal recovery, leaving the parent conversation body as model context.
  const sourceMessages =
    kind === "selection_side_chat"
      ? options.messages.map(withoutSelectionSideChatGoalBoundary)
      : options.messages;
  const modelSelection = resolveForkModelSelection(runtime, sourceMessages, options.modelSelection);
  const referencedEntryIds =
    kind === "selection_side_chat"
      ? new Set<string>()
      : collectVerifierEntryIds(sourceMessages, options.goalBoundary);
  const entryById = new Map((allEntries ?? []).map((entry) => [entry.id, entry]));
  const entries = [...referencedEntryIds].map((id) => {
    const entry = entryById.get(id);
    if (!entry) {
      throw stableForkError("Stable fork verifier boundary references missing entries", {
        verificationEntryId: id,
      });
    }
    return entry;
  });
  const goalSnapshots =
    kind === "selection_side_chat"
      ? []
      : collectForkGoalSnapshots(sourceMessages, options.goalBoundary);
  const identities = createForkIdentityMap({
    childSessionId,
    entries,
    goalSnapshots,
    messages: sourceMessages,
    parentSessionId: runtime.sessionId,
  });
  const copiedMessages = sourceMessages.map((message) => {
    const nextMessageId = identities.messageIds.get(message.info.id)!;
    const cloned = {
      info: cloneMessageForFork(message.info, {
        forkedSessionId: childSessionId,
        messageIdMap: identities.messageIds,
        nextMessageId,
        turnIdMap: identities.turnIds,
        productTurnIdMap: identities.productTurnIds,
        targetIdMap: identities.targetIds,
        verificationEntryIdMap: identities.verifierEntryIds,
        strictLocalReferences: true,
      }),
      parts: message.parts.map((part) =>
        clonePartForFork(part, {
          forkedSessionId: childSessionId,
          nextMessageId,
          nextPartId: identities.partIds.get(part.id),
          partIdMap: identities.partIds,
          messageIdMap: identities.messageIds,
          turnIdMap: identities.turnIds,
          targetIdMap: identities.targetIds,
          verificationIdMap: identities.verificationIds,
          toolCallIdMap: identities.toolCallIds,
          strictLocalReferences: true,
        }),
      ),
    };
    if (kind !== "selection_side_chat") return cloned;
    // The inheritance history of the secondary screen is for model reference only; the UI starts with a blank secondary screen to avoid mistaking it for a normal fork.
    return {
      ...cloned,
      info: {
        ...cloned.info,
        visibility: "model-only" as const,
        semantics: {
          origin: cloned.info.semantics?.origin ?? "migration",
          kind: cloned.info.semantics?.kind ?? "system_reminder",
          ...(cloned.info.semantics?.source ? { source: cloned.info.semantics.source } : {}),
          uiVisibility: "hidden" as const,
          providerVisibility: "visible" as const,
          transcriptVisibility: "hidden" as const,
        },
      },
    };
  });
  const clonedEntries = entries.map((entry) => cloneVerifierEntryForAtomicFork(entry, identities));
  const modelSelectionEntry = buildModelSelectionEntry(childSessionId, modelSelection);
  const forkedPromptSnapshotEntry = buildForkedPromptSnapshotEntry(runtime, childSessionId);
  const environmentUpdate = buildForkEnvironmentUpdate(
    runtime,
    sourceMessages,
    childSessionId,
    modelSelection,
    options.targetCwd?.directory,
  );
  if (environmentUpdate) copiedMessages.push(environmentUpdate);
  if (kind === "selection_side_chat") {
    copiedMessages.push(buildSelectionSideChatBoundary(runtime, childSessionId, modelSelection));
  } else {
    copiedMessages.push(
      ...buildAtomicForkNotice(runtime, {
        identities,
        modelSelection,
        executionState,
        sourceCommandId: options.sourceCommandId,
        targetMessageId: options.targetMessageId,
        ...(options.targetCwd ? { targetCwd: options.targetCwd } : {}),
      }),
    );
  }
  const commandFact = options.commandFact ?? {
    parentSessionId: String(runtime.sessionId),
    sourceCommandId: options.sourceCommandId,
    ack: {
      commandId: options.sourceCommandId,
      status: "accepted" as const,
      revisionAtDecision: options.revisionAtDecision ?? 0,
      result: {
        type: kind === "selection_side_chat" ? "createSelectionSideSession" : "forkAssistant",
        sessionId: String(childSessionId),
      },
    },
    metadata: {
      forkOrigin: {
        parentSessionId: String(runtime.sessionId),
        targetMessageId: String(options.targetMessageId),
      },
      ...(options.target ? { forkTarget: options.target } : {}),
    },
  };
  const goal =
    kind !== "selection_side_chat" && options.goalBoundary.kind === "snapshot"
      ? {
          source: remapGoalForFork(options.goalBoundary.target, identities),
          status: options.goalBoundary.target.status,
        }
      : undefined;
  const child = buildForkedSessionInput(
    runtime,
    options.parentSession,
    childSessionId,
    kind,
    options.targetCwd,
  );
  // App control tools cannot inherit historical approvals. Host read-only setting does not contain complete permission and must be unique
  // owner checks for the same bundle about to be committed; no await after the check, no copy permissions from another query.
  // The prefix only triggers additional denials and never provides identity/permissions. Normal UI fork continues the original historical configuration contract.
  if (
    options.sourceCommandId.startsWith("app-control-") &&
    (Object.keys(child.permission ?? {}).some((key) => key !== "mode") ||
      (child.permission?.mode !== undefined && child.permission.mode !== "build") ||
      executionState.mode !== "build" ||
      executionState.planEnabled)
  ) {
    throw Object.assign(stableForkError("guard.appControlForkPermissionUnsafe"), {
      reasonCode: "guard.appControlForkPermissionUnsafe",
    });
  }
  return {
    child,
    messages: copiedMessages,
    copySources: {
      messages: Object.fromEntries(
        [...identities.messageIds].map(([source, target]) => [target, source]),
      ),
      parts: Object.fromEntries(
        [...identities.partIds].map(([source, target]) => [target, source]),
      ),
    },
    // The selection entry and child/message/verifier are submitted in the same transaction; otherwise, the child can be read when it is registered for the first time.
    // In running state, cold recovery will return to the workspace default thought. The disk packaging of the entry is handled by the adapter.
    // The Plan must go into the atomic child bundle along with the permissions, it cannot just copy the old permissions from creation.
    entries: [
      ...clonedEntries.map((item) => item.entry),
      modelSelectionEntry,
      buildExecutionStateEntry(childSessionId, executionState),
      // The child inherits the current system snapshot of the parent session. When the fork point is after the last compression of the parent session, the prefix of the child is the same as that of the parent session.
      // Consistent, the first request can reuse the prefix cache of the parent session; when the fork point is earlier than that compression, the snapshot belongs to the window after compression.
      // The history of the child belongs to before compression, and only two windows with the same system can be reused.
      // system does not contain per-session values; environment updates are written to the child's Gen UI directory when forked.
      ...(forkedPromptSnapshotEntry ? [forkedPromptSnapshotEntry] : []),
    ],
    ...(goal ? { goal } : {}),
    ...(options.initialInput ? { initialInput: options.initialInput } : {}),
    commandFact,
  };
}

export async function commitAtomicConversationFork(
  runtime: ForkCommitRuntime,
  options: AtomicConversationForkOptions,
): Promise<WorkspaceForkResult> {
  const store = runtime.sessionStore;
  if (!store?.commitForkBundle) {
    throw stableForkError("Stable fork requires commitForkBundle");
  }
  const kind = options.kind ?? "fork";
  const referencedEntryIds =
    kind === "selection_side_chat"
      ? new Set<string>()
      : collectVerifierEntryIds(options.messages, options.goalBoundary);
  const entries = referencedEntryIds.size
    ? await store.sessionEntries?.({
        sessionID: runtime.sessionId,
        type: SESSION_ENTRY_TARGET_COMPLETION_VERIFICATION,
      })
    : [];
  if (referencedEntryIds.size && !entries) {
    throw stableForkError("Stable fork verifier boundary cannot be loaded");
  }
  const committedChild = await store.commitForkBundle(
    buildAtomicConversationForkBundle(runtime, options, entries),
  );
  const forkedSessionId = committedChild.id;
  if (kind !== "selection_side_chat") {
    const forkedEvent = runtime.createEvent(
      SessionEventType.SessionForked,
      {
        originalSessionId: runtime.sessionId,
        forkedSessionId,
        forkPoint: options.messages.length,
        targetMessageId: options.targetMessageId,
        restoredFileCount: 0,
        strategy: RewindStrategy.ForkRequired,
      },
      options.traceContext,
    );
    try {
      await runtime.appendEvent(forkedEvent, options.traceContext);
    } catch (error) {
      runtime.logger?.warn("Parent fork event append failed after durable fork commit", {
        ...traceContextToLogContext(options.traceContext),
        error: error instanceof Error ? error.message : String(error),
        event: "session.fork.parent_event.failed_after_commit",
        forkedSessionId,
        module: "core.runtime",
        parentSessionId: runtime.sessionId,
      });
    }
  }
  return {
    copiedMessageCount: options.messages.length,
    forkedSessionId,
    parentSessionId: runtime.sessionId,
    targetMessageId: options.targetMessageId,
    restoredFiles: [],
    response:
      kind === "selection_side_chat"
        ? `Created selection side chat ${forkedSessionId}.`
        : `Forked session ${forkedSessionId} from message ${options.targetMessageId}: copied ${options.messages.length} messages.`,
  };
}
