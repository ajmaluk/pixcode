// The real-life adaptation and deactivation execution surface of the Session resident pool.

import type { SessionId } from "@pixcode/contracts";
import { pixcodeProtocolMethods } from "@pixcode/shared";
import { waitForSessionResidencyFinalization } from "../session-execution/index.js";
import type {
  SessionDeactivationDecision,
  SessionResidentPoolHost,
} from "./session-resident-pool.js";
import type {
  PixCodeProtocolAgentServerContext,
  PixCodeProtocolSessionRecord,
} from "./server-types.js";
import { SessionLifecycleController } from "../session-lifecycle/index.js";
import { activateSessionRuntime, validateSessionActivationWorkspace } from "./server-operations.js";
import { abortMcpUiToolCallsForSession, clearMcpUiAppToolsForSession } from "./mcp-ui/index.js";

export function getSessionLifecycle(
  context: PixCodeProtocolAgentServerContext,
): SessionLifecycleController {
  return (context.sessionLifecycle ??= new SessionLifecycleController({
    exists: async (sessionId) => {
      const persisted = await context.deps.sessionStore?.getSession(sessionId as SessionId);
      if (persisted?.time.deleted !== undefined) return false;
      return Boolean(persisted || context.sessions.has(sessionId));
    },
    hasRuntime: (sessionId) => context.sessions.has(sessionId),
    validateActivation: (sessionId, workspace) =>
      validateSessionActivationWorkspace(context, sessionId, workspace),
    activate: async (sessionId, workspace) => {
      const persistedMessages = await context.v4Gateway?.prepareSessionHistory(
        sessionId,
        workspace,
      );
      await activateSessionRuntime(
        context,
        { sessionId, workspace },
        {
          reusePersistedMessages: true,
          persistedMessages,
        },
      );
    },
    assertCanStop: (sessionId) => {
      // Active stopping does not inherit TTL/LRU busy protection; recycling is still preflighted by the resident pool alone.
      void sessionId;
    },
    release: (sessionId, initializationFailed) =>
      releaseSessionRecord(context, sessionId, initializationFailed ? "discard" : "close"),
    onOperationSettled: (id) => context.sessions.get(id)?.pluginReload?.check(),
    onChange: (snapshot) => {
      context.logger?.info("Session runtime lifecycle changed", {
        event: "pixcode_protocol.session.lifecycle_changed",
        ...snapshot,
      });
      try {
        context.notify({ method: pixcodeProtocolMethods.sessionLifecycleChanged, params: snapshot });
      } catch (error) {
        // Notification of connection failure does not change the completed life cycle fact, and the client will reconcile through query after reconnecting.
        context.logger?.warn("Session lifecycle notification failed", {
          sessionId: snapshot.sessionId,
          error,
        });
      }
    },
  }));
}

/** Conditional shutdown and deletion of reused resources are released; the caller retains its own product preflight and soft deletion order. */
export function closeSessionRuntime(
  context: PixCodeProtocolAgentServerContext,
  sessionId: string,
  deleted = false,
): Promise<void> {
  return getSessionLifecycle(context).dispose(sessionId, () =>
    releaseSessionRecord(context, sessionId, deleted ? "delete" : "close"),
  );
}

export function discardSessionRuntime(
  context: PixCodeProtocolAgentServerContext,
  sessionId: string,
): Promise<void> {
  return getSessionLifecycle(context).dispose(sessionId, () =>
    releaseSessionRecord(context, sessionId, "discard"),
  );
}

/** Exiting as a whole retains the original projection closing sequence; apps that have not yet been initialized are still collected by the process resource owner. */
export function shutdownSessionRuntime(
  context: PixCodeProtocolAgentServerContext,
  sessionId: string,
): Promise<void> {
  return getSessionLifecycle(context).dispose(sessionId, () =>
    releaseSessionRecord(context, sessionId, "shutdown"),
  );
}

export {
  acquireSessionResidencyFinalization,
  runWithSessionResidencyFinalization,
  type SessionResidencyFinalizationOwner,
} from "../session-execution/index.js";

/**
 * Only the resident runtime is released, no persistent session/task facts are deleted.
 *
 * Synchronous removal and asynchronous shutdown are combined into one transaction by the session lifecycle owner; the pool only decides when to recycle.
 * The absence of the registry does not mean it has been released. The new instance can only be restored after the owner confirms that the shutdown is successful.
 */
export async function deactivateSessionRecord(
  context: PixCodeProtocolAgentServerContext,
  sessionId: string,
): Promise<void> {
  const record = context.sessions.get(sessionId);
  if (!record) return;
  // The rejection of the CommandInbox pin had occurred after unsubscribe, and the exception would have remained in the registry
  // But the half-clear record of the runtime event cannot be received. All preflightable rejections must precede the first side effect.
  context.v4Gateway?.assertSessionRuntimeDeactivatable(sessionId);
  await getSessionLifecycle(context).dispose(sessionId, () =>
    releaseSessionRecord(context, sessionId, "deactivate"),
  );
}

async function releaseSessionRecord(
  context: PixCodeProtocolAgentServerContext,
  sessionId: string,
  mode: "close" | "deactivate" | "discard" | "delete" | "shutdown",
): Promise<void> {
  const record = context.sessions.get(sessionId);
  if (!record) {
    if (mode === "close") {
      await context.v4Gateway?.releaseSessionProjection(sessionId);
      await context.v4Gateway?.finishSessionRelease(sessionId);
    } else if (mode !== "discard" && mode !== "shutdown")
      context.v4Gateway?.disposeSession(sessionId);
    return;
  }
  record.pluginReload?.dispose();
  const errors: Error[] = [];
  const failed = (stage: string, cause: unknown) => {
    const error = new Error(`${stage}: ${cause instanceof Error ? cause.message : String(cause)}`, {
      cause,
    });
    errors.push(error);
    context.logger?.warn("Session release stage failed", {
      event: "pixcode_protocol.session.release_stage_failed",
      sessionId,
      mode,
      stage,
      error: error.message,
      code: cause && typeof cause === "object" && "code" in cause ? cause.code : undefined,
    });
  };
  let projectionReleased: Promise<void> | undefined;
  if (mode === "close") {
    // First freeze the background wakeup and queue, then pause the target and cancel execution; restart cannot automatically continue after cancellation.
    try {
      record.app.runtime.beginShutdown();
    } catch (error) {
      failed("close_admission", error);
    }
    try {
      const target = await record.app.readTarget?.();
      if (target?.status === "active") await record.app.updateTargetStatus?.("paused");
    } catch (error) {
      failed("goal_pause", error);
    }
    try {
      record.app.runtime.stopActiveForegroundExecution?.({ reason: "session runtime restarting" });
      record.activeAbortController?.abort(new Error("Session runtime restarting"));
    } catch (error) {
      failed("cancel_execution", error);
    }
  }
  try {
    record.unsubscribe?.();
  } catch (error) {
    failed("unsubscribe", error);
  }
  // Remove the old instance first to avoid the close await window from sending commands to the half-closed runtime.
  // The gateway's deletion notification requires the workspace identity in the registry, so it must be sent before removal.
  try {
    if (mode === "close")
      projectionReleased = context.v4Gateway
        ?.releaseSessionProjection(sessionId)
        .catch((error: unknown) => {
          failed("projection_release", error);
        });
    else if (mode === "deactivate") context.v4Gateway?.deactivateSession(sessionId);
    else if (mode !== "discard" && mode !== "shutdown")
      context.v4Gateway?.disposeSession(sessionId, { deleted: mode === "delete" });
  } catch (error) {
    failed("projection_release", error);
  }
  context.sessions.delete(sessionId);
  if (mode === "close" || mode === "delete") {
    try {
      abortMcpUiToolCallsForSession(sessionId);
      clearMcpUiAppToolsForSession(context, sessionId);
      await record.app.unsubscribeMcpResourcesForUi?.(`${sessionId}|`);
    } catch (error) {
      failed("mcp_ui_release", error);
    }
  }
  // A failed cleanup step cannot skip app.close; the final error is still isolated by the lifecycle owner.
  let runtimeClosed = false;
  try {
    await record.app.close?.();
    runtimeClosed = true;
  } catch (error) {
    failed("runtime_close", error);
  }
  // A projected reject must always be consumed; its execution queue cannot be cleared until the real runtime close completes.
  await projectionReleased;
  if (runtimeClosed) {
    try {
      await waitForSessionResidencyFinalization(record);
      if (mode === "close") await context.v4Gateway?.finishSessionRelease(sessionId);
    } catch (error) {
      failed("execution_finalization", error);
    }
  }
  try {
    if (mode !== "shutdown") await record.eventStore.deleteSession(sessionId as SessionId);
  } catch (error) {
    // Independent memory projections do not own running resources; failure does not block replacement instances, just retain diagnostics.
    context.logger?.warn("Session event cache cleanup failed", {
      event: "pixcode_protocol.session.event_cache_cleanup_failed",
      sessionId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
  if (errors.length)
    throw new AggregateError(
      errors,
      `Session runtime release failed: ${errors.map((error) => error.message).join("; ")}`,
    );
  await context.deps?.sessionStore?.unregisterSessionRuntime?.(sessionId as SessionId);
}

/**
 * Whether the session is busy: resident blocking work, pending interactions, or queued commands; returns null if not loaded.
 * Completely deleting session data shares the same decision as `session/releaseUnderDirectory`.
 */
export function readSessionBusyState(
  context: PixCodeProtocolAgentServerContext,
  sessionId: string,
): "busy" | "idle" | null {
  const facts = createSessionResidentPoolHost(context).readResidencyFacts(sessionId);
  if (!facts) return null;
  return facts.hasResidencyBlockingWork || facts.hasPendingInteractions || facts.hasQueuedCommands
    ? "busy"
    : "idle";
}

export function createSessionResidentPoolHost(
  context: PixCodeProtocolAgentServerContext,
): SessionResidentPoolHost {
  return {
    deactivate: (sessionId) => deactivateSessionRecord(context, sessionId),
    onOperationsReleased: (id) => context.sessions.get(id)?.pluginReload?.check(),
    listSessionIds: () => [...context.sessions.keys()],
    readResidencyFacts: (sessionId) => {
      const record = context.sessions.get(sessionId);
      if (!record) return null;
      return {
        hasPendingInteractions: context.v4Interactions.hasPendingForSession(sessionId),
        hasQueuedCommands: context.v4Gateway?.hasResidencyBlockingCommands(sessionId) ?? false,
        hasLegacySubscriber: record.legacyStreamSubscribed === true,
        // active/queue and registry background task cannot cover title, MCP, memory
        // Wait for detached work; unified query is maintained by runtime, and protocol finalization only supplements protocol ownership.
        hasResidencyBlockingWork:
          (context.sessionLifecycle !== undefined &&
            !context.sessionLifecycle.isReady(sessionId)) ||
          record.activeAbortController !== undefined ||
          (record.residencyFinalizationCount ?? 0) > 0 ||
          record.app.runtime.hasResidencyBlockingWork(),
        hasSubscribers: context.v4Gateway?.hasConversationSubscribers(sessionId) ?? false,
        lastActivityAt: record.updatedAt,
        persisted: record.persistence === "immediate",
      };
    },
    onDeactivated: (sessionId, decision) => {
      context.logger?.info("Session resident runtime deactivated", {
        ...deactivationLogContext(decision),
        event: "pixcode_protocol.session.resident_deactivated",
        sessionId,
      });
    },
    onError: (sessionId, error, decision) => {
      context.logger?.warn("Session resident deactivation failed", {
        ...deactivationLogContext(decision),
        error: error instanceof Error ? error.message : String(error),
        event: "pixcode_protocol.session.resident_deactivation_failed",
        sessionId,
      });
    },
  };
}

function deactivationLogContext(
  decision: SessionDeactivationDecision,
): Record<string, number | string> {
  return {
    highWaterCount: decision.highWaterCount,
    idleMs: decision.idleMs,
    idleTimeoutMs: decision.idleTimeoutMs,
    reason: decision.reason,
    residentCountBefore: decision.residentCountBefore,
    targetCount: decision.targetCount,
  };
}

/** Only register the intention of this instance and never await the end of your own round inside the installation tool. */
export function requestPluginSessionReload(
  context: PixCodeProtocolAgentServerContext,
  record: PixCodeProtocolSessionRecord,
): void {
  const id = record.app.sessionId;
  if (context.sessions.get(id) !== record || record.pluginReload) return;
  const lifecycle = getSessionLifecycle(context);
  const host = createSessionResidentPoolHost(context);
  let disposed = false;
  let checking = false;
  let revision = 0;
  let waitingForFinalization = false;
  const removeWorkListener = record.app.runtime.onResidencyWorkChanged(check);
  function dispose() {
    if (disposed) return;
    disposed = true;
    delete record.pluginReload;
    removeWorkListener();
  }
  function idle() {
    const facts = host.readResidencyFacts(id);
    return (
      !disposed &&
      context.sessions.get(id) === record &&
      facts?.persisted &&
      !facts.hasResidencyBlockingWork &&
      !facts.hasPendingInteractions &&
      !facts.hasQueuedCommands &&
      !context.sessionResidentPool?.operationCount(id)
    );
  }
  function check() {
    revision++;
    if (checking || disposed) return;
    checking = true;
    queueMicrotask(() => {
      void evaluate()
        .catch((error) => {
          // Do not risk interrupting the task when reading safety facts fails; subsequent explicit restarts are still handled by the same life cycle.
          dispose();
          context.logger?.warn("Plugin session reload failed", { sessionId: id, error });
        })
        .finally(() => {
          checking = false;
          if (!disposed && evaluated !== revision) check();
        });
    });
  }
  let evaluated = 0;
  async function evaluate() {
    evaluated = revision;
    if (disposed) return;
    if (record.residencyFinalizationCount && !waitingForFinalization) {
      waitingForFinalization = true;
      void waitForSessionResidencyFinalization(record).then(() => {
        waitingForFinalization = false;
        check();
      });
    }
    if (!idle()) return;
    const [goal, admitted] = await Promise.all([
      record.app.readTarget(),
      context.deps.sessionStore?.listSessionInputs?.({
        sessionID: id as SessionId,
        status: "admitted",
      }),
    ]);
    // New input is possible during DB reading. Discard expired read results, check the lease, and obtain restart flight in the same sync slice.
    if (evaluated !== revision || goal?.status === "active" || admitted?.length || !idle()) return;
    const flight = lifecycle.restartIdle(id);
    if (flight) {
      dispose();
      await flight;
    }
  }
  record.pluginReload = { check, dispose };
  check();
}
