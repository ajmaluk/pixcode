import type { IPixCodeSessionService, IPixCodeTaskService } from "@pixcode/services";
import type {
  PixCodeConfigOption,
  ModelSelection,
  PixCodeSessionStateSnapshot,
  PixCodeTaskSnapshot,
} from "@pixcode/shared";
import {
  pixcodeSessionSettingsToConfigOptions,
  pixcodeSessionSnapshotToPixCodeTaskSnapshot,
} from "@/lib/pixcodeSessionProjection.js";
import { normalizePixCodeUiError, type PixCodeUiError } from "@/lib/pixcodeUiError.js";
import { logger } from "@/logger.js";

export type PixCodeSessionRestoreService = Pick<
  IPixCodeSessionService,
  "readSession" | "resumeSession"
>;
export type PixCodeLegacyTaskSnapshotRestoreService = Pick<IPixCodeTaskService, "getTaskSnapshot">;

export interface DesktopContinuousSessionRestoreSnapshot {
  snapshot: PixCodeTaskSnapshot;
  restoreWarning?: PixCodeUiError;
  resumedSessionSnapshot?: PixCodeSessionStateSnapshot;
  usedLegacySnapshot?: boolean;
}

function isSessionMissingError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /\bSession (not found|is not active):/i.test(message);
}

function isRuntimeModelUnavailableError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "PIXCODE_RUNTIME_MODEL_UNAVAILABLE"
  );
}

function getRuntimeModelUnavailableDiagnostics(error: unknown): Record<string, unknown> {
  if (typeof error !== "object" || error === null || !("data" in error)) {
    return {};
  }
  const data = (error as { data?: unknown }).data;
  if (typeof data !== "object" || data === null) {
    return {};
  }
  const model = "model" in data ? (data as { model?: unknown }).model : undefined;
  return {
    errorData: data,
    errorModel:
      typeof model === "object" && model !== null
        ? {
            modelId: "modelId" in model ? (model as { modelId?: unknown }).modelId : null,
            providerId:
              "providerId" in model ? (model as { providerId?: unknown }).providerId : null,
          }
        : null,
  };
}

function getSessionSnapshotDiagnostics(snapshot: PixCodeSessionStateSnapshot) {
  return {
    activeTurnId: snapshot.runtime.activeTurnId ?? null,
    eventSeq: snapshot.runtime.eventSeq,
    messageCount: snapshot.messages.length,
    pendingRequestCount: snapshot.runtime.pendingRequestIds.length,
    sessionStatus: snapshot.session.status,
    stateRevision: snapshot.runtime.stateRevision,
  };
}

export async function readDesktopContinuousSessionRestoreSnapshot(params: {
  pixcodeSessionService: PixCodeSessionRestoreService;
  pixcodeTaskService?: PixCodeLegacyTaskSnapshotRestoreService;
  workspacePath: string;
  workspaceIdentity?: string;
  sessionId: string;
  messageLimit?: number;
  model?: ModelSelection;
  thoughtLevel?: string;
}): Promise<DesktopContinuousSessionRestoreSnapshot> {
  // Bugfix: session/read can only read active sessions in the runtime.
  // When a historical task is opened for the first time, you must first activate it with resume, and then press desktop continuous to read the current-limited snapshot.
  const startedAt = Date.now();
  let resumedSessionSnapshot: PixCodeSessionStateSnapshot;
  try {
    const resumeStartedAt = Date.now();
    resumedSessionSnapshot = await params.pixcodeSessionService.resumeSession({
      workspacePath: params.workspacePath,
      workspaceIdentity: params.workspaceIdentity,
      sessionId: params.sessionId,
      // Bugfix: The model in the task meta must be brought with the historical task when it is opened for the first time.
      // At the same time, task-local thoughtLevel is provided to prevent the default thinking intensity of draft/workspace from contaminating the active task of the same model.
      ...(params.model ? { model: params.model } : {}),
      ...(params.thoughtLevel ? { thoughtLevel: params.thoughtLevel } : {}),
    });
    logger.info("[pixcodeSessionRestore] desktop resumeSession completed", {
      durationMs: Date.now() - resumeStartedAt,
      messageLimit: params.messageLimit ?? null,
      sessionId: params.sessionId,
      snapshot: getSessionSnapshotDiagnostics(resumedSessionSnapshot),
      totalDurationMs: Date.now() - startedAt,
      workspaceIdentity: params.workspaceIdentity ?? null,
      workspacePath: params.workspacePath,
    });
  } catch (error) {
    if (
      !params.pixcodeTaskService ||
      (!isSessionMissingError(error) && !isRuntimeModelUnavailableError(error))
    ) {
      throw error;
    }

    const runtimeModelUnavailable = isRuntimeModelUnavailableError(error);
    if (runtimeModelUnavailable) {
      logger.info(
        "[pixcodeSessionRestore][diag:model-unavailable] desktop resumeSession model is unavailable",
        {
          messageLimit: params.messageLimit ?? null,
          requestedModelId: params.model?.modelId ?? null,
          requestedProviderId: params.model?.providerId ?? null,
          sessionId: params.sessionId,
          workspaceIdentity: params.workspaceIdentity ?? null,
          workspacePath: params.workspacePath,
          ...getRuntimeModelUnavailableDiagnostics(error),
        },
      );
    }
    // Bugfix: When the old ACP task lacks protocol session, or the model of the historical task has been deleted from the current registry,
    // Neither can continue to fake active sessions. Here, we return to the snapshot reading of the task facade and only restore the historical display;
    // The actual continuation of the chat must wait until the user explicitly selects the currently available model.
    const legacyStartedAt = Date.now();
    const legacySnapshot = await params.pixcodeTaskService.getTaskSnapshot({
      taskId: params.sessionId,
      workspacePath: params.workspacePath,
      workspaceIdentity: params.workspaceIdentity,
      ...(typeof params.messageLimit === "number" ? { messageLimit: params.messageLimit } : {}),
      clientMode: "desktop-continuous",
    });
    if (!legacySnapshot) {
      throw error;
    }
    logger.info("[pixcodeSessionRestore] desktop legacy snapshot reading completed", {
      durationMs: Date.now() - legacyStartedAt,
      messageCount: legacySnapshot.messages.length,
      messageLimit: params.messageLimit ?? null,
      sessionId: params.sessionId,
      totalDurationMs: Date.now() - startedAt,
      workspaceIdentity: params.workspaceIdentity ?? null,
      workspacePath: params.workspacePath,
    });
    return {
      snapshot: legacySnapshot,
      ...(runtimeModelUnavailable
        ? {
            restoreWarning: normalizePixCodeUiError(error, {
              fallbackCode: "PIXCODE_RUNTIME_MODEL_UNAVAILABLE",
              taskId: params.sessionId,
            }),
          }
        : {}),
      usedLegacySnapshot: true,
    };
  }
  const readStartedAt = Date.now();
  const readSessionSnapshot = await params.pixcodeSessionService.readSession({
    workspacePath: params.workspacePath,
    workspaceIdentity: params.workspaceIdentity,
    sessionId: params.sessionId,
    deliveryKind: "desktop-continuous",
    ...(typeof params.messageLimit === "number" ? { messageLimit: params.messageLimit } : {}),
  });
  const readDurationMs = Date.now() - readStartedAt;
  const projectionStartedAt = Date.now();
  const snapshot = pixcodeSessionSnapshotToPixCodeTaskSnapshot(readSessionSnapshot);
  logger.info("[pixcodeSessionRestore] desktop readSession snapshot conversion completed", {
    durationMs: Date.now() - startedAt,
    messageLimit: params.messageLimit ?? null,
    projectionDurationMs: Date.now() - projectionStartedAt,
    readDurationMs,
    sessionId: params.sessionId,
    snapshot: {
      history: snapshot.history ?? null,
      messageCount: snapshot.messages.length,
      status: snapshot.meta.status,
    },
    workspaceIdentity: params.workspaceIdentity ?? null,
    workspacePath: params.workspacePath,
  });
  return {
    resumedSessionSnapshot,
    snapshot,
  };
}

export async function readWebRemoteReplayableSessionConfigOptions(params: {
  pixcodeSessionService: PixCodeSessionRestoreService;
  workspacePath: string;
  workspaceIdentity?: string;
  sessionId: string;
  model?: ModelSelection;
  thoughtLevel?: string;
}): Promise<PixCodeConfigOption[] | null> {
  const startedAt = Date.now();
  try {
    if (params.model) {
      const resumeStartedAt = Date.now();
      // Bugfix: The mobile replayable configuration will be read earlier than the subsequent resumeTask.
      // First activate the session with the historical model to prevent readSession from reading the settings/context window contaminated by the default model.
      const resumed = await params.pixcodeSessionService.resumeSession({
        workspacePath: params.workspacePath,
        workspaceIdentity: params.workspaceIdentity,
        sessionId: params.sessionId,
        model: params.model,
        ...(params.thoughtLevel ? { thoughtLevel: params.thoughtLevel } : {}),
      });
      logger.info(
        "[pixcodeSessionRestore] replayable task resumeSession is completed before configuration reading",
        {
          durationMs: Date.now() - resumeStartedAt,
          requestedModelId: params.model.modelId,
          requestedProviderId: params.model.providerId,
          sessionId: params.sessionId,
          snapshot: getSessionSnapshotDiagnostics(resumed),
          totalDurationMs: Date.now() - startedAt,
          workspaceIdentity: params.workspaceIdentity ?? null,
          workspacePath: params.workspacePath,
        },
      );
    }
    const snapshot = await params.pixcodeSessionService.readSession({
      workspacePath: params.workspacePath,
      workspaceIdentity: params.workspaceIdentity,
      sessionId: params.sessionId,
      deliveryKind: "web-remote-replayable",
      messageLimit: 1,
    });
    const options = pixcodeSessionSettingsToConfigOptions(snapshot.settings);
    logger.info("[pixcodeSessionRestore] replayable task configuration reading completed", {
      configOptionCount: options.length,
      durationMs: Date.now() - startedAt,
      sessionId: params.sessionId,
      snapshot: getSessionSnapshotDiagnostics(snapshot),
      workspaceIdentity: params.workspaceIdentity ?? null,
      workspacePath: params.workspacePath,
    });
    return options;
  } catch (error) {
    if (isSessionMissingError(error)) {
      logger.info(
        "[pixcodeSessionRestore] replayable task configuration read skip, session is inactive",
        {
          durationMs: Date.now() - startedAt,
          sessionId: params.sessionId,
          workspaceIdentity: params.workspaceIdentity ?? null,
          workspacePath: params.workspacePath,
        },
      );
      return null;
    }
    throw error;
  }
}
