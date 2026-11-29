import { randomUUID } from "node:crypto";
import {
  createModelId,
  createModelProviderId,
  type CreateSessionInput,
  type ModelSelection,
  type PermissionRuleset,
} from "@pixcode/contracts";
import type { ExecutionState } from "@pixcode/shared";
import { systemReminderRuntimeMetadata } from "../../agent/message-history.js";
import {
  CoreErrorType,
  createCoreError,
  createMessageId,
  createPartId,
  createToolCallId,
  createTurnId,
} from "../deps.js";
import type {
  SessionEntryInfo,
  MessageId,
  MessageWithParts,
  PartId,
  SessionGoal,
  SessionId,
  SessionInfo,
  TargetCompletionVerificationPayload,
} from "../deps.js";
import {
  emptyTokenUsageInfo,
  formatConversationForkNoticeBody,
  slugify,
} from "../helpers/index.js";
import type { AgentRuntimeInternal } from "../internal.js";
import { readRuntimeExecutionState } from "../execution-state.js";
import { cloneModelSelection } from "../model-selection.js";
import { buildSyntheticUserNoticePartMetadata } from "../methods/synthetic-notice-metadata.js";
import type { StableConversationForkTargetCwd } from "../types.js";
import { activeSessionMessages } from "../../agent/session-history-hydrator.js";
import { parseEnvironmentAnnouncement } from "../../context/sections/env-info.js";
import { buildChildEnvironmentUpdate } from "../methods/context-refresh.js";
import { buildRuntimeReminderMessage } from "../methods/runtime-reminder-persistence.js";
import type { ForkIdentityInput, ForkIdentityMap } from "./contract.js";

/**
 * The Gen UI directory changes with the session id, and the copied history of the child session is the directory of the parent session.
 * Reason for repair: Originally, the notification was not announced until the next time the sub-session collects input attachments; if the first request of the sub-session is a new round of notification (not collected),
 * The model writes files in the directory of the parent session, and the files are not in the child session's own directory. Now when forking, an environment update is written directly.
 * Pass childCwd when forking to another cwd (managed worktree): update and write out the new working directory at the same time, the directory is calculated according to it;
 * When the parent session announces that there is no directory, childCwd must also be written. Otherwise, the first request of the child session will still see the working directory of the parent session.
 * (The working directory line is not generated when there is no change in cwd).
 */
export function buildForkEnvironmentUpdate(
  runtime: AgentRuntimeInternal,
  sourceMessages: readonly MessageWithParts[],
  childSessionId: SessionId,
  modelSelection: ModelSelection | undefined,
  childCwd?: string,
): MessageWithParts | undefined {
  // The baseline takes the model view after the sub-session is restored, which is the same as the comparison object of the next announcement of the sub-session;
  // If the announcement is only made before compression, the entire block will be sent in the next announcement of the sub-session.
  const announced = latestEnvironmentAnnouncement(activeSessionMessages([...sourceMessages]));
  if (!announced || (!announced.snapshot.visualizationDirectory && !childCwd)) return undefined;
  const entry = buildChildEnvironmentUpdate(
    runtime,
    announced.snapshot,
    childSessionId,
    announced.hasFullBlock,
    childCwd,
  );
  const record = entry && buildRuntimeReminderMessage(runtime, entry);
  if (!record) return undefined;
  return {
    info: {
      ...record.info,
      sessionID: childSessionId,
      ...(modelSelection ? { modelSelection: cloneModelSelection(modelSelection) } : {}),
    },
    parts: record.parts.map((part) => ({ ...part, sessionID: childSessionId })),
  };
}

/** A snapshot of the latest environmental announcement in the message; if the latest one does not have parsable metadata, it is regarded as none. */
function latestEnvironmentAnnouncement(messages: readonly MessageWithParts[]) {
  let latest: ReturnType<typeof parseEnvironmentAnnouncement> | null = null;
  let hasFullBlock = false;
  for (const message of messages) {
    for (const part of message.parts) {
      if (part.type !== "text") continue;
      const runtimeMessage = part.metadata?.runtimeMessage as Record<string, unknown> | undefined;
      if (runtimeMessage?.source !== "environment") continue;
      latest = parseEnvironmentAnnouncement(runtimeMessage.environment);
      if (latest?.full) hasFullBlock = true;
    }
  }
  return latest ? { snapshot: latest.snapshot, hasFullBlock } : undefined;
}

export function stableForkError(message: string, context: Record<string, unknown> = {}): Error {
  return createCoreError(CoreErrorType.InvalidStateTransition, message, {
    context,
    recoverable: true,
  });
}

export function buildForkedSessionInput(
  runtime: AgentRuntimeInternal,
  parentSession: SessionInfo,
  forkedSessionId: SessionId,
  kind: "fork" | "selection_side_chat" = "fork",
  targetCwd?: StableConversationForkTargetCwd,
): CreateSessionInput {
  const now = Date.now();
  // Fork to the managed worktree under the same workspace: only change cwd, workspaceID inherits the parent session (locally empty),
  // Sessions still belong to the project by workspace key. projectID is derived by bootstrap according to the mapped source warehouse path,
  // Consistent with the new worktree session; the session-level allow rule is bound to the parent cwd and will not be brought into the new directory.
  const placement = targetCwd
    ? {
        projectID: targetCwd.projectID,
        directory: targetCwd.directory,
        path: targetCwd.directory,
        permission: migrateForkPermissionToWorkspace(parentSession.permission),
      }
    : {
        projectID: parentSession.projectID,
        directory: parentSession.directory,
        path: parentSession.path,
        permission: parentSession.permission,
      };
  return {
    id: forkedSessionId,
    projectID: placement.projectID,
    workspaceID: parentSession.workspaceID,
    parentID: runtime.sessionId,
    traceID: runtime.rootTraceContext.traceId,
    taskType: kind,
    slug: `${slugify(parentSession.slug)}-${kind}-${now.toString(36)}`.slice(0, 120),
    directory: placement.directory,
    path: placement.path,
    // Only increment the end number of the parent title to avoid stacking prefixes of consecutive forks; forks with the same parent are allowed to have the same name, and the library count is not checked.
    title:
      kind === "selection_side_chat"
        ? "Selection side chat"
        : parentSession.title.replace(
            /(?:\((\d+)\))?$/,
            (_suffix, number: string | undefined) => `(${BigInt(number ?? 1) + 1n})`,
          ),
    titleSource: "generated",
    version: parentSession.version,
    permission: placement.permission,
    time: {
      created: now,
      updated: now,
    },
  };
}

/**
 * Session permission migration rules when forking to another cwd (managed worktree).
 * Session-level ruleset only exists for tasks with `scope: "session"`; where the allow rule comes from the precipitation of the user's "always allow",
 * ruleContent is taken from tool input (absolute path of file_path/path, command relative to parent cwd) and is bound to the parent directory.
 * - allow: Do not inherit across directories, sub-sessions are reconfirmed in the new directory;
 * - deny/ask: will only tighten the permissions and keep them as they are to avoid relaxing them after forking and changing directories;
 * - Non-regular fields such as mode/scope/version have nothing to do with the path and are retained as they are.
 */
export function migrateForkPermissionToWorkspace(
  permission: PermissionRuleset | undefined,
): PermissionRuleset | undefined {
  if (!permission || !("allow" in permission)) return permission;
  const { allow: _pathBoundAllowRules, ...rest } = permission;
  return rest;
}

export function createForkIdentityMap(options: ForkIdentityInput): ForkIdentityMap {
  const messageIds = new Map<MessageId, MessageId>();
  const partIds = new Map<PartId, PartId>();
  const turnIds = new Map<string, string>();
  const productTurnIds = new Map<string, string>();
  const targetIds = new Map<string, string>();
  const verifierEntryIds = new Map<string, string>();
  const verificationIds = new Map<string, string>();
  const toolCallIds = new Map<string, string>();
  const noticeHiddenMessageId = createMessageId();
  const notice = {
    hiddenMessageId: noticeHiddenMessageId,
    hiddenPartId: createPartId(),
    messageId: createMessageId(),
    partId: createPartId(),
    turnId: createTurnId(),
    productTurnId: String(noticeHiddenMessageId),
  };
  const addTurn = (id: unknown) => {
    if (typeof id === "string" && id && !turnIds.has(id)) {
      turnIds.set(id, String(createTurnId()));
    }
  };
  const addProductTurn = (id: unknown) => {
    if (typeof id !== "string" || !id || productTurnIds.has(id)) return;
    const messageId = messageIds.get(id as MessageId);
    productTurnIds.set(id, String(messageId ?? createTurnId()));
  };

  for (const message of options.messages) {
    messageIds.set(message.info.id, createMessageId());
    for (const part of message.parts) {
      partIds.set(part.id, createPartId());
      if (part.type === "tool") {
        toolCallIds.set(part.callID, String(createToolCallId()));
        if (part.state.status === "completed") {
          for (const attachment of part.state.attachments ?? []) {
            partIds.set(attachment.id, createPartId());
          }
        }
      }
    }
  }
  for (const message of options.messages) {
    addTurn(message.info.anchor?.turnId);
    addProductTurn(message.info.anchor?.productTurnId);
    for (const part of message.parts) {
      if (part.type === "timeline") {
        addTurn(part.anchorTurnId);
        if (part.timelineType === "goal_verification") {
          if (!targetIds.has(part.targetId)) {
            targetIds.set(part.targetId, `fork_target_${randomUUID()}`);
          }
          if (!verificationIds.has(part.verificationId)) {
            verificationIds.set(part.verificationId, `fork_verify_${randomUUID()}`);
          }
        }
      }
      if (part.type === "compaction") addTurn(part.compactBoundary?.turnId);
    }
  }
  for (const goal of options.goalSnapshots) {
    if (!targetIds.has(goal.targetID)) {
      targetIds.set(goal.targetID, `fork_target_${randomUUID()}`);
    }
  }
  for (const entry of options.entries) {
    verifierEntryIds.set(entry.id, `fork_goal_verify_${randomUUID()}`);
    const payload = asRecord(asRecord(entry.data).payload);
    if (
      typeof payload.verificationId === "string" &&
      !verificationIds.has(payload.verificationId)
    ) {
      verificationIds.set(payload.verificationId, `fork_verify_${randomUUID()}`);
    }
    addTurn(payload.anchorTurnId);
  }
  return {
    parentSessionId: options.parentSessionId,
    childSessionId: options.childSessionId,
    messageIds,
    partIds,
    turnIds,
    productTurnIds,
    targetIds,
    verifierEntryIds,
    verificationIds,
    toolCallIds,
    notice,
  };
}

function mapForkIdentity(map: ReadonlyMap<string, string>, id: string, field: string): string {
  const mapped = map.get(id);
  if (!mapped) throw stableForkError(`Stable fork cannot remap ${field}`, { id });
  return mapped;
}

export function remapGoalForFork(goal: SessionGoal, identities: ForkIdentityMap): SessionGoal {
  return {
    ...goal,
    sessionID: identities.childSessionId,
    targetID: mapForkIdentity(identities.targetIds, goal.targetID, "goal target"),
    activeInputId: null,
    activeRunStartedAtMs: null,
    activeRunLastSeenAtMs: null,
  };
}

export function cloneVerifierEntryForAtomicFork(
  entry: SessionEntryInfo,
  identities: ForkIdentityMap,
): { entry: SessionEntryInfo; payload: TargetCompletionVerificationPayload } {
  const data = asRecord(entry.data);
  const payload = asRecord(data.payload);
  if (typeof payload.targetId !== "string" || typeof payload.verificationId !== "string") {
    throw stableForkError("Stable fork verifier entry has invalid identity", { entryId: entry.id });
  }
  const clonedPayload: Record<string, unknown> = {
    ...payload,
    targetId: mapForkIdentity(identities.targetIds, payload.targetId, "verifier target"),
    verificationId: mapForkIdentity(
      identities.verificationIds,
      payload.verificationId,
      "verification id",
    ),
  };
  if (typeof payload.anchorAssistantMessageId === "string") {
    clonedPayload.anchorAssistantMessageId = mapForkIdentity(
      identities.messageIds,
      payload.anchorAssistantMessageId,
      "verifier assistant anchor",
    );
  }
  if (typeof payload.anchorTurnId === "string") {
    clonedPayload.anchorTurnId = mapForkIdentity(
      identities.turnIds,
      payload.anchorTurnId,
      "verifier turn anchor",
    );
  }
  const nextEntryId = mapForkIdentity(identities.verifierEntryIds, entry.id, "verifier entry");
  const nextPayload = clonedPayload as unknown as TargetCompletionVerificationPayload;
  return {
    entry: {
      ...entry,
      id: nextEntryId,
      sessionID: identities.childSessionId,
      data: {
        ...data,
        eventId: randomUUID(),
        payload: nextPayload,
        forkOrigin: {
          entryId: entry.id,
          eventId: data.eventId,
          verificationId: payload.verificationId,
        },
      },
    },
    payload: nextPayload,
  };
}

export function buildAtomicForkNotice(
  runtime: AgentRuntimeInternal,
  options: {
    identities: ForkIdentityMap;
    modelSelection?: ModelSelection;
    executionState?: ExecutionState;
    sourceCommandId: string;
    targetMessageId: MessageId;
    /** When forking into a managed worktree, append "worktree created" (§8.2) after the fork delimiter tag. */
    targetCwd?: StableConversationForkTargetCwd;
  },
): MessageWithParts[] {
  const created = Date.now();
  const {
    hiddenMessageId: hiddenId,
    hiddenPartId,
    messageId: noticeId,
    partId: noticePartId,
    turnId: noticeTurnId,
    productTurnId,
  } = options.identities.notice;
  const anchorMessageId = options.identities.messageIds.get(options.targetMessageId) ?? hiddenId;
  const anchor = {
    turnId: noticeTurnId,
    productTurnId,
    orderedMessageIds: [hiddenId, noticeId],
    boundaryMessageId: noticeId,
  };
  const forkOrigin = {
    parentSessionId: runtime.sessionId,
    targetMessageId: options.targetMessageId,
  };
  const runtimeSelection = runtime.getSessionModelSelection();
  const modelSelection = options.modelSelection ?? runtimeSelection;
  return [
    {
      info: {
        id: hiddenId,
        sessionID: options.identities.childSessionId,
        role: "user",
        time: { created },
        agent: runtime.config.agentName ?? "pixcode-agent",
        modelSelection: modelSelection && cloneModelSelection(modelSelection),
        synthetic: true,
        source: "fork",
        visibility: "model-only",
        semantics: {
          origin: "system",
          kind: "fork_notice",
          uiVisibility: "hidden",
          providerVisibility: "visible",
          transcriptVisibility: "hidden",
        },
        anchor,
        metadata: { forkOrigin },
      },
      parts: [
        {
          id: hiddenPartId,
          sessionID: options.identities.childSessionId,
          messageID: hiddenId,
          type: "text",
          text: formatConversationForkNoticeBody(forkOrigin),
          synthetic: true,
          time: { start: created, end: created },
          // hydrate read-only part metadata; independent source preserves fork boundaries and does not change the MCS behavior of checkpoints.
          metadata: buildSyntheticUserNoticePartMetadata("fork", "model-only", {
            forkOrigin,
            runtimeMessage: systemReminderRuntimeMetadata("conversation_fork"),
          }),
        },
      ],
    },
    {
      info: {
        id: noticeId,
        sessionID: options.identities.childSessionId,
        role: "assistant",
        time: { created, completed: created },
        parentID: hiddenId,
        modelId: modelSelection && createModelId(modelSelection.modelId),
        providerId: modelSelection && createModelProviderId(modelSelection.providerId),
        ...(modelSelection?.options?.reasoningLevel
          ? { reasoningLevel: modelSelection.options.reasoningLevel }
          : {}),
        // The branch tip itself also belongs to the new branch history and must be consistent with the persistent state of the branch.
        ...(options.executionState ?? readRuntimeExecutionState(runtime)),
        agent: runtime.config.agentName ?? "pixcode-agent",
        path: { cwd: runtime.workingDirectory, root: runtime.workspaceRoot },
        cost: 0,
        tokens: emptyTokenUsageInfo(),
        finish: "completed",
        semantics: {
          origin: "system",
          kind: "timeline_event",
          uiVisibility: "visible",
          providerVisibility: "hidden",
          transcriptVisibility: "visible",
        },
        anchor,
        metadata: { forkOrigin },
      },
      parts: [
        {
          id: noticePartId,
          sessionID: options.identities.childSessionId,
          messageID: noticeId,
          type: "timeline",
          timelineType: "session_fork",
          display: "separator",
          status: "completed",
          anchorMessageId,
          anchorTurnId: noticeTurnId,
          sourceCommandId: options.sourceCommandId,
          parentSessionId: runtime.sessionId,
          targetMessageId: options.targetMessageId,
          restoredFileCount: 0,
          time: { start: created, end: created },
        },
        ...(options.targetCwd
          ? [
              {
                id: createPartId(`${String(noticePartId)}_worktree`),
                sessionID: options.identities.childSessionId,
                messageID: noticeId,
                type: "timeline" as const,
                timelineType: "worktree_creation" as const,
                display: "worklog" as const,
                status: "completed" as const,
                anchorMessageId,
                anchorTurnId: noticeTurnId,
                worktreeCreation: { ...options.targetCwd.worktreeCreation },
                time: { start: created, end: created },
              },
            ]
          : []),
      ],
    },
  ];
}

const SELECTION_SIDE_CHAT_BOUNDARY = [
  "The preceding conversation was inherited from the parent task for reference only.",
  "Do not continue the parent's active work automatically; answer only new questions sent in this side chat.",
  "Modify the workspace only when the user explicitly asks you to do so in this side chat.",
].join(" ");

export function buildSelectionSideChatBoundary(
  runtime: AgentRuntimeInternal,
  childSessionId: SessionId,
  modelSelection: ModelSelection | undefined,
): MessageWithParts {
  const created = Date.now();
  const messageId = createMessageId();
  const turnId = createTurnId();
  return {
    info: {
      id: messageId,
      sessionID: childSessionId,
      role: "user",
      time: { created },
      agent: runtime.config.agentName ?? "pixcode-agent",
      modelSelection: modelSelection && cloneModelSelection(modelSelection),
      synthetic: true,
      source: "selection_side_chat",
      visibility: "model-only",
      semantics: {
        origin: "system",
        kind: "system_reminder",
        source: "selection_side_chat",
        uiVisibility: "hidden",
        providerVisibility: "visible",
        transcriptVisibility: "hidden",
      },
      anchor: {
        turnId,
        productTurnId: String(messageId),
        orderedMessageIds: [messageId],
        boundaryMessageId: messageId,
        origin: "synthetic",
      },
    },
    parts: [
      {
        id: createPartId(),
        sessionID: childSessionId,
        messageID: messageId,
        type: "text",
        text: SELECTION_SIDE_CHAT_BOUNDARY,
        synthetic: true,
        time: { start: created, end: created },
        // hydrate reads part metadata; writing just info.source will degrade to plain user text.
        metadata: buildSyntheticUserNoticePartMetadata(
          "selection_side_chat",
          "model-only",
          undefined,
        ),
      },
    ],
  };
}

export function withoutSelectionSideChatGoalBoundary(message: MessageWithParts): MessageWithParts {
  const anchor = message.info.anchor;
  if (!anchor?.goalBoundary) return message;
  const anchorWithoutGoalBoundary = { ...anchor };
  delete anchorWithoutGoalBoundary.goalBoundary;
  return {
    ...message,
    info: {
      ...message.info,
      anchor: anchorWithoutGoalBoundary,
    },
  };
}

export function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
