import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type PixCodeElicitationRequest,
  type PixCodePermissionOption,
  type PixCodeProvider,
} from "@pixcode/shared";
import { captureRecentOrder } from "@/lib/composerRecent.js";
import type { ComposerScope } from "@/v4/composer/composerDraftStore.js";
import {
  committedPermissionGrantMode,
  permissionGrantMode,
  type ConversationSnapshot,
} from "@pixcode/shared/pixcode-protocol-v4";
import { ElicitationDialog } from "@/ElicitationDialog.js";
import { PermissionDialog } from "@/PermissionDialog.js";
import { workflowSessionModelOf } from "@/components/workflow-timeline/workflowRunSettings.js";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { usePendingInteractionTaskNotifications } from "@/hooks/useTaskNotifications.js";
import { logger } from "@/logger.js";
import { usePixCodeStoreWithDefault } from "@/store/StoreProvider.js";
import { useWorkspaceHookReviewStore } from "@/store/workspaceHookReviewStore.js";
import {
  getTaskUiState,
  getWorkspaceState,
  usePixCodeSessionStore,
} from "@/store/pixcodeSessionStore.js";
import type { ElicitationFormDraft } from "@/store/pixcodeSessionStoreTypes.js";
import { createCommandEnvelope } from "@/v4/commandFactory.js";
import { pendingCommandRegistry } from "@/v4/pendingCommandRegistry.js";
import {
  createInteractionAutoResolutionIntentTracker,
  sendInteractionAutoResolutionSnooze,
} from "@/v4/interactionAutoResolutionCommand.js";
export {
  createInteractionAutoResolutionIntentTracker,
  type InteractionAutoResolutionIntentTracker,
} from "@/v4/interactionAutoResolutionCommand.js";
import {
  pendingPermissionToLegacyRequest,
  pendingUserInputToElicitationRequest,
  pendingUserInputToViewModel,
} from "@/v4/pendingInteractionAdapter.js";
import { V4UserInputDialog } from "@/v4/V4UserInputDialog.js";
import { reportAppTelemetryEvent } from "@/lib/appTelemetry.js";
import {
  buildPermissionPromptResultTelemetryEvent,
  createPermissionPromptShownClock,
  resolveConversationRewindTarget,
} from "@pixcode/shared/conversation-telemetry";

// The time when the authorization pop-up window first appears in this window (starting point of wait_ms). Exist module level by interactionId: switch session,
// SessionPane remounting cannot reset the timing; without using the CLI's createdAt, the clocks at both ends of the remote workspace may be inconsistent.
const permissionPromptShownClock = createPermissionPromptShownClock();
import { PluginInstallCard } from "@/v4/PluginInstallCard.js";
import { useV4Conversation } from "@/v4/V4ConversationContext.js";

export interface V4InteractionDialogsProps {
  sessionId: string;
  workspacePath: string;
  workspaceIdentity?: string;
  remoteSessionId?: string;
  isWebRemoteControl?: boolean;
  provider?: PixCodeProvider;
  snapshot: ConversationSnapshot | null;
  onCommandSettled?: (commandId: string) => void;
  resolveRecentScope: (sessionId: string) => Promise<ComposerScope>;
  onPlanInteractionAccepted?: (interactionId: string) => void;
}

export function getCurrentSessionInteractionSnapshot(
  sessionId: string,
  snapshot: ConversationSnapshot | null,
): ConversationSnapshot | null {
  return snapshot?.sessionId === sessionId ? snapshot : null;
}

export function resolveV4ElicitationRequest(
  projected: PixCodeElicitationRequest | null,
  botProgress: PixCodeElicitationRequest | null,
): PixCodeElicitationRequest | null {
  // Bugfix: V4 snapshot only retains the original blocking request, and the question-by-question progress after the Bot answers must cover the projection of the same request.
  if (projected && botProgress?.requestId === projected.requestId) {
    return botProgress;
  }
  return projected;
}

export function buildV4ElicitationProgressKey(request: PixCodeElicitationRequest): string {
  return `${request.requestId}:${request.currentQuestionIndex ?? 0}:${JSON.stringify(request.answerDrafts ?? {})}`;
}

/**
 * Vertical cut: Connect projection.pendingInteractions to the PermissionDialog / userInput pop-up window.
 * Without this component after ChatView is deleted, sessions with tool permissions will be permanently blocked.
 */
export function V4InteractionDialogs({
  sessionId,
  workspacePath,
  workspaceIdentity,
  remoteSessionId,
  isWebRemoteControl = false,
  provider,
  snapshot,
  onCommandSettled,
  onPlanInteractionAccepted,
  resolveRecentScope,
}: V4InteractionDialogsProps) {
  const { sendCommand } = useV4Conversation();
  const connectWorkspaceHookCommands = useWorkspaceHookReviewStore((state) => state.connect);
  const disconnectWorkspaceHookCommands = useWorkspaceHookReviewStore((state) => state.disconnect);
  const upsertWorkspaceHookReview = useWorkspaceHookReviewStore((state) => state.upsert);
  const clearWorkspaceHookReview = useWorkspaceHookReviewStore((state) => state.clear);
  const platform = useOptionalPlatform();
  const { intl } = usePixCodeIntl();
  // When the task switches, the sessionId will be updated first, and the old task snapshot may be retained for one more frame.
  // If you use the old snapshot directly, the renderer-local Q&A draft of the current task will be mistakenly judged as expired and cleaned up.
  const currentSnapshot = getCurrentSessionInteractionSnapshot(sessionId, snapshot);
  // The name of the "Session Model" item in the workflow confirmation window (same source as the "Configuration" pop-up layer of the run card).
  const workflowSessionModel = useMemo(
    () => workflowSessionModelOf(currentSnapshot?.config),
    [currentSnapshot?.config],
  );
  // Bug root cause: workspaceHookReview is a special interaction handled by Settings/Hooks and cannot be rendered by a general Dialog;
  // But it can coexist with permission/userInput, and fixed reading [0] will block subsequent interactions that really require pop-up windows.
  // Here only the first interaction that can be rendered by this component is selected, while retaining the queue order of permission/userInput.
  const pending =
    currentSnapshot?.pendingInteractions.find(
      (interaction) =>
        interaction.payload.kind === "permission" ||
        interaction.payload.kind === "userInput" ||
        interaction.payload.kind === "pluginInstall",
    ) ?? null;
  const workspaceHookReview = currentSnapshot?.pendingInteractions.find(
    (interaction) => interaction.payload.kind === "workspaceHookReview",
  );
  const notificationEnabled = usePixCodeStoreWithDefault(
    (state) => state.notificationEnabled,
    true,
  );
  const botElicitationProgress = usePixCodeSessionStore(
    (state) =>
      getTaskUiState(getWorkspaceState(state, workspacePath, workspaceIdentity), sessionId)
        .elicitationRequest,
  );
  const localElicitationDraft = usePixCodeSessionStore((state) => {
    if (!pending || pending.payload.kind !== "userInput") return undefined;
    return getTaskUiState(getWorkspaceState(state, workspacePath, workspaceIdentity), sessionId)
      .elicitationFormDraftsByRequestId[pending.interactionId];
  });
  usePendingInteractionTaskNotifications({
    snapshot: currentSnapshot,
    enabled: notificationEnabled,
    platform,
    formatMessage: intl.formatMessage,
  });
  useEffect(() => {
    connectWorkspaceHookCommands(sessionId, {
      sessionId,
      workspacePath,
      workspaceIdentity,
      remoteSessionId,
      sendCommand,
      onCommandSettled,
    });
    return () => disconnectWorkspaceHookCommands(sessionId, sendCommand);
  }, [
    connectWorkspaceHookCommands,
    disconnectWorkspaceHookCommands,
    onCommandSettled,
    sendCommand,
    sessionId,
    workspaceIdentity,
    remoteSessionId,
    workspacePath,
  ]);
  useEffect(() => {
    if (!workspaceHookReview || workspaceHookReview.payload.kind !== "workspaceHookReview") {
      clearWorkspaceHookReview(sessionId);
      return;
    }
    upsertWorkspaceHookReview(sessionId, {
      request: workspaceHookReview.payload,
      workspacePath,
      sendCommand,
      onCommandSettled,
    });
    // Soft access control: No longer forced to jump to Settings/Hooks.
    // The user actively opens Hooks settings through the [Go to Review] button of WorkspaceHookPendingIndicator.
  }, [
    clearWorkspaceHookReview,
    onCommandSettled,
    sendCommand,
    sessionId,
    upsertWorkspaceHookReview,
    workspaceHookReview,
    workspacePath,
  ]);
  const autoResolutionIntentRef = useRef(createInteractionAutoResolutionIntentTracker());
  const loggedSnoozeSourceIdsRef = useRef(new Set<string>());
  const [permissionResponse, setPermissionResponse] = useState<{
    interactionId: string;
    pending: boolean;
    failed: boolean;
    committedMode?: "guarded" | "yolo";
  } | null>(null);
  const permissionResponseFlight = useRef<string | null>(null);

  const resolveInteraction = useCallback(
    async (
      interactionId: string,
      answer: {
        optionId?: string;
        freeText?: string;
        action?: "accept" | "decline" | "cancel";
        content?: Record<string, unknown>;
      },
    ) => {
      const envelope = createCommandEnvelope({
        type: "resolveInteraction",
        sessionId,
        payload: { interactionId, answer },
      });
      // The permissions/freeText/content are not saved; the registry only holds the summary, which is used for query reconciliation after ACK is lost.
      try {
        const mode = permissionGrantMode(answer.optionId);
        if (mode) {
          const order = captureRecentOrder();
          pendingCommandRegistry.record(
            envelope,
            { workspace: { workspacePath, workspaceIdentity } },
            async () => ({
              order,
              mode,
              scope: await resolveRecentScope(sessionId),
            }),
          );
        } else pendingCommandRegistry.record(envelope);
        const ack = await sendCommand(envelope);
        pendingCommandRegistry.applyAck(envelope, ack);
        const accepted =
          ack.status === "accepted" || ack.status === "duplicate" || ack.status === "noop";
        if (!accepted) {
          logger.warn("[v4-interaction] resolveInteraction rejected", {
            interactionId,
            status: ack.status,
            reasonCode: ack.reasonCode,
          });
        }
        return {
          accepted,
          ackStatus: ack.status,
          committedMode:
            mode && ack.status === "failed"
              ? committedPermissionGrantMode(ack.reasonCode)
              : undefined,
        };
      } catch (error) {
        logger.error("[v4-interaction] resolveInteraction failed", { interactionId, error });
        return { accepted: false, ackStatus: "failed", committedMode: undefined };
      } finally {
        onCommandSettled?.(envelope.commandId);
      }
    },
    [
      onCommandSettled,
      sendCommand,
      sessionId,
      resolveRecentScope,
      workspaceIdentity,
      workspacePath,
    ],
  );

  const snoozeAutoResolution = useCallback(
    async (interactionId: string) => {
      return sendInteractionAutoResolutionSnooze({
        sessionId,
        interactionId,
        sendCommand,
        source: "dialog",
        onCommandSettled,
      });
    },
    [onCommandSettled, sendCommand, sessionId],
  );

  const persistElicitationDraft = useCallback(
    (requestId: string, draft: ElicitationFormDraft) => {
      usePixCodeSessionStore
        .getState()
        .setTaskElicitationFormDraft(workspacePath, sessionId, requestId, draft, workspaceIdentity);
    },
    [sessionId, workspaceIdentity, workspacePath],
  );

  const removeElicitationDraft = useCallback(
    (requestId: string) => {
      usePixCodeSessionStore
        .getState()
        .removeTaskElicitationFormDraft(workspacePath, sessionId, requestId, workspaceIdentity);
    },
    [sessionId, workspaceIdentity, workspacePath],
  );

  useEffect(() => {
    if (!currentSnapshot) return;
    const activeRequestIds = new Set(
      currentSnapshot.pendingInteractions
        .filter((interaction) => interaction.payload.kind === "userInput")
        .map((interaction) => interaction.interactionId),
    );
    const taskUiState = getTaskUiState(
      getWorkspaceState(usePixCodeSessionStore.getState(), workspacePath, workspaceIdentity),
      sessionId,
    );
    for (const requestId of Object.keys(taskUiState.elicitationFormDraftsByRequestId)) {
      if (!activeRequestIds.has(requestId)) {
        // The request may be answered by the other end or ended automatically while the task is invisible; after returning to the task
        // The pendingInteractions of snapshot cleans up expired renderer drafts for the authority.
        removeElicitationDraft(requestId);
      }
    }
  }, [currentSnapshot, removeElicitationDraft, sessionId, workspaceIdentity, workspacePath]);

  const sendSnoozeOnce = useCallback(
    async (interactionId: string, autoResolutionReady: boolean) => {
      // The first userInput and autoResolution durable events may arrive two adjacent frames. Reserved when not ready
      // tracker intent, but returns false to the pop-up window so that subsequent actual operations can still be retried; the effect will be reissued after it is ready.
      if (!autoResolutionReady) return false;
      if (!autoResolutionIntentRef.current.consumeSnooze(interactionId, autoResolutionReady)) {
        return true;
      }
      try {
        const accepted = await snoozeAutoResolution(interactionId);
        if (!accepted) autoResolutionIntentRef.current.releaseSnooze(interactionId);
        return accepted;
      } catch {
        autoResolutionIntentRef.current.releaseSnooze(interactionId);
        return false;
      }
    },
    [snoozeAutoResolution],
  );

  useEffect(() => {
    // PermissionRequested may emit userInput first, followed by the autoResolution durable event.
    // If the user completes the first sub-question operation between these two frames, the local intention will be recorded first, and a reissue will be issued immediately after the registry is ready.
    if (pending) {
      void sendSnoozeOnce(pending.interactionId, Boolean(pending.autoResolution));
    }
  }, [pending?.autoResolution, pending?.interactionId, sendSnoozeOnce]);

  if (!pending) {
    return null;
  }

  // workspaceHookReview can only be handled by the Settings/Hooks inline Trust; never downgraded to a generic Dialog.
  if (pending.payload.kind === "workspaceHookReview") {
    return null;
  }
  if (pending.payload.kind === "pluginInstall") {
    return (
      <PluginInstallCard
        key={pending.interactionId}
        request={pending.payload}
        onRespond={(optionId) =>
          resolveInteraction(pending.interactionId, { optionId }).then(({ accepted }) => accepted)
        }
      />
    );
  }

  if (pending.payload.kind === "permission") {
    permissionPromptShownClock.markShown(pending.interactionId, Date.now());
    const permissionPayload = pending.payload;
    const response =
      permissionResponse?.interactionId === pending.interactionId ? permissionResponse : null;
    const request = pendingPermissionToLegacyRequest(sessionId, {
      ...pending,
      payload: pending.payload,
    });
    return (
      // Continuous permission will reuse the input box focus state and rebuild according to interaction.
      <PermissionDialog
        key={pending.interactionId}
        request={request}
        permissionMode={currentSnapshot?.config?.mode}
        modeSwitch={pending.payload.modeSwitch}
        workspacePath={workspacePath}
        {...(workspaceIdentity === undefined ? {} : { workspaceIdentity })}
        {...(remoteSessionId === undefined ? {} : { remoteSessionId })}
        {...(workflowSessionModel === undefined ? {} : { workflowSessionModel })}
        isWebRemoteControl={isWebRemoteControl}
        provider={provider}
        responding={response?.pending}
        committedMode={response?.committedMode}
        responseError={
          response?.failed
            ? response.committedMode
              ? intl.formatMessage(
                  { id: "chat.permission.retryCommittedMode" },
                  { mode: intl.formatMessage({ id: `mode.label.glm.${response.committedMode}` }) },
                )
              : intl.formatMessage({ id: "chat.permission.responseFailed" })
            : undefined
        }
        onRespond={(_requestId, option: PixCodePermissionOption, feedback, content) => {
          if (permissionResponseFlight.current === pending.interactionId) return;
          const interactionId = pending.interactionId;
          permissionResponseFlight.current = interactionId;
          setPermissionResponse({
            interactionId,
            pending: true,
            failed: false,
            committedMode: response?.committedMode,
          });
          // content: The changed settings in the workflow confirmation window, only in the release response (docs/dynamic-workflow/launch.md
          // "Adjusting the settings in the window").
          void resolveInteraction(interactionId, {
            optionId: option.optionId,
            ...(feedback ? { freeText: feedback } : {}),
            ...(content === undefined ? {} : { content }),
          }).then(({ accepted, ackStatus, committedMode }) => {
            // Interactions that have been closed will no longer be reported (double-click/connect dots); see createPermissionPromptShownClock for rules.
            const claim = permissionPromptShownClock.claimReport(interactionId, ackStatus);
            if (platform && claim.report) {
              void reportAppTelemetryEvent(
                platform,
                buildPermissionPromptResultTelemetryEvent({
                  sessionId,
                  // The sourceCommandId of the round where anchorRowId is located is consistent with the message_id of agent_step of this round.
                  messageId:
                    pending.anchorRowId === null || !currentSnapshot
                      ? undefined
                      : resolveConversationRewindTarget(
                          currentSnapshot.rows.window,
                          pending.anchorRowId,
                        ).targetMessageId,
                  toolName: permissionPayload.toolName,
                  toolCallId: permissionPayload.toolCallId,
                  option,
                  feedback,
                  fromSubagent: permissionPayload.origin?.kind === "subagent",
                  askMode: currentSnapshot?.config?.mode,
                  modeSwitch: permissionPayload.modeSwitch,
                  shownAt: claim.shownAt,
                  respondedAt: Date.now(),
                  ackStatus,
                }),
                "V4InteractionDialogs",
              );
            }
            if (permissionResponseFlight.current !== interactionId) return;
            permissionResponseFlight.current = null;
            setPermissionResponse({
              interactionId,
              pending: false,
              failed: !accepted,
              committedMode: committedMode ?? response?.committedMode,
            });
          });
        }}
      />
    );
  }

  const projectedElicitationRequest = pendingUserInputToElicitationRequest(sessionId, {
    ...pending,
    payload: pending.payload,
  });
  const elicitationRequest = resolveV4ElicitationRequest(
    projectedElicitationRequest,
    botElicitationProgress,
  );
  if (elicitationRequest) {
    const isExitPlanMode = pending.payload.toolName?.trim().toLowerCase() === "exitplanmode";
    const isAskUserQuestion =
      pending.payload.toolName?.trim().toLowerCase() === "askuserquestion" ||
      pending.autoResolution !== undefined;
    return (
      <ElicitationDialog
        key={buildV4ElicitationProgressKey(elicitationRequest)}
        request={elicitationRequest}
        initialFormDraft={
          botElicitationProgress?.requestId === elicitationRequest.requestId
            ? undefined
            : localElicitationDraft
        }
        onFormDraftChange={persistElicitationDraft}
        autoResolution={isAskUserQuestion ? pending.autoResolution : undefined}
        onFirstInteraction={
          isAskUserQuestion
            ? (source) => {
                if (!loggedSnoozeSourceIdsRef.current.has(pending.interactionId)) {
                  loggedSnoozeSourceIdsRef.current.add(pending.interactionId);
                  logger.debug(
                    "[v4-interaction] AskUserQuestion request suspension ends automatically",
                    {
                      interactionId: pending.interactionId,
                      source,
                    },
                  );
                }
                autoResolutionIntentRef.current.markInteracted(pending.interactionId);
                return sendSnoozeOnce(pending.interactionId, Boolean(pending.autoResolution));
              }
            : undefined
        }
        onRespond={(_requestId, action, content) => {
          void resolveInteraction(pending.interactionId, {
            action,
            ...(content ? { content } : {}),
          }).then(({ accepted }) => {
            if (!accepted) return;
            removeElicitationDraft(pending.interactionId);
            if (isExitPlanMode) {
              // Plan receipt ACK and replayable pending clearing are two asynchronous paths.
              // Only accepted Plan interactions are reported here, and the recovery is triggered by the mobile pane when the old authoritative state is still read.
              onPlanInteractionAccepted?.(pending.interactionId);
            }
          });
        }}
      />
    );
  }

  const model = pendingUserInputToViewModel({
    ...pending,
    payload: pending.payload,
  });
  return (
    <V4UserInputDialog
      model={model}
      onSubmit={(answer) => {
        void resolveInteraction(pending.interactionId, answer);
      }}
    />
  );
}
