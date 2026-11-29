// The direct start arrangement of the central "operation".
// No longer synthesize dialogue copy: create an empty session in the target project → issue the startSavedWorkflow command to it →
// Accepted will navigate to the new session (the startup card is already at the top); rejected / throw an error and delete the empty session and return the error to the caller.
// (argument window inline / toast), the user remains in the hub. "Failure before session exists" (invariant 2): createSession
// If start is rejected, no start will be sent and no session will be retained; if start is rejected, deleteSession will be immediately restored to take back the newly created empty session.
import { useCallback, useRef, useState } from "react";
import {
  SAVED_WORKFLOW_START_REJECTED_FAULT_PREFIX,
  savedWorkflowStartRejectionReasonSchema,
  type CommandAck,
  type SavedWorkflowStartRejectionReason,
} from "@pixcode/shared/pixcode-protocol-v4";
import { createCommandEnvelope } from "@/v4/commandFactory.js";
import {
  acquireWorkspaceConnection,
  type WorkspaceConnectionAgentService,
} from "@/v4/workspaceConnectionRegistry.js";
import { logger } from "@/logger.js";

/** Target project coordinates (the project to which the workflow belongs, never the active project; invariant 7); remoteSessionId determines the connection endpoint. */
export interface SavedWorkflowLaunchTarget {
  projectId?: string | null;
  hostId?: string;
  workspacePath: string;
  workspaceIdentity?: string;
  remoteSessionId?: string;
}

/** Start request: name is guaranteed by the parsing result (invariant 6), scope directed search, args has been collected by the actual parameter window. */
interface SavedWorkflowLaunchRequest {
  name: string;
  scope: "project" | "global";
  args: Record<string, unknown>;
}

/** Error reason = Rejection of vocabulary ∪ Absence of ability ∪ Cover-up; direct mapping of i18n key `workflows.hub.launch.error.<reason>`. */
export type SavedWorkflowLaunchErrorReason =
  | SavedWorkflowStartRejectionReason
  | "unsupported"
  | "generic";

export interface SavedWorkflowLaunchError {
  reason: SavedWorkflowLaunchErrorReason;
  /** Original fault code / ACK status; only used for logging and troubleshooting, not directly displayed. */
  code: string;
  /** The reasons are human-readable on the server side (the compiler diagnostics are merged and have been bounded and truncated); some are displayed in inline mono blocks. */
  message?: string;
}

type SavedWorkflowLaunchResult =
  | { ok: true; sessionId: string; runId: string; toolCallId: string }
  | { ok: false; error: SavedWorkflowLaunchError };

interface UseSavedWorkflowLauncherResult {
  launch: (
    target: SavedWorkflowLaunchTarget,
    request: SavedWorkflowLaunchRequest,
  ) => Promise<SavedWorkflowLaunchResult>;
  /** Starting up: The main button of the actual parameter window loading + is disabled to prevent repeated clicks. */
  pending: boolean;
  /** Latest startup failed (successful/cleared before new startup). */
  error: SavedWorkflowLaunchError | null;
  clearError: () => void;
}

// The fault code (interaction-background.ts) returned by the v4 handler when the capability is absent (no dwf port).
const CAPABILITY_UNSUPPORTED_FAULT = "fault.command.capabilityUnsupported";

/** The workspaceId of createSession is consistent with the conversation connection caliber: identity takes precedence, otherwise the path. */
export function launchWorkspaceId(target: SavedWorkflowLaunchTarget): string {
  return target.workspaceIdentity?.trim() || target.workspacePath;
}

/**
 * Obtain the connection lease according to the target project (remoteSessionId determines the endpoint). Direct Launcher and "Promote to Global"
 * (useSavedWorkflowPromote) Shared: Both create sessions in the target project, but the first command is different.
 */
export function acquireLaunchLease(
  target: SavedWorkflowLaunchTarget,
  agentService: WorkspaceConnectionAgentService,
) {
  return acquireWorkspaceConnection(
    {
      workspacePath: target.workspacePath,
      ...(target.workspaceIdentity ? { workspaceIdentity: target.workspaceIdentity } : {}),
      ...(target.remoteSessionId ? { remoteSessionId: target.remoteSessionId } : {}),
    },
    agentService,
  );
}

/** Map rejected ACKs into structured errors: absent capability → unsupported; rejection vocabulary → corresponding reason; remaining → generic. */
function mapLaunchError(ack: CommandAck): SavedWorkflowLaunchError {
  const code = ack.reasonCode ?? ack.status;
  const message = ack.message;
  if (ack.reasonCode === CAPABILITY_UNSUPPORTED_FAULT) {
    return { reason: "unsupported", code, ...(message ? { message } : {}) };
  }
  if (ack.reasonCode?.startsWith(SAVED_WORKFLOW_START_REJECTED_FAULT_PREFIX)) {
    const suffix = ack.reasonCode.slice(SAVED_WORKFLOW_START_REJECTED_FAULT_PREFIX.length);
    const parsed = savedWorkflowStartRejectionReasonSchema.safeParse(suffix);
    if (parsed.success) return { reason: parsed.data, code, ...(message ? { message } : {}) };
  }
  // Unknown fault / non-rejection vocabulary (including new codes encountered by old clients) are displayed as common errors.
  return { reason: "generic", code, ...(message ? { message } : {}) };
}

/**
 * Hub launcher hook. The vector `agentService` is resolved by the calling group (project group = target project's resolved service;
 * Global group = local base service, target = "Run on" selected local project). `onNavigate` in accepted
 * Then switch to a new session (`handleSelectTaskInChat` mirror, including `showChatMainView`).
 */
export function useSavedWorkflowLauncher(params: {
  agentService: WorkspaceConnectionAgentService;
  onNavigate?: (target: SavedWorkflowLaunchTarget, sessionId: string) => void;
}): UseSavedWorkflowLauncherResult {
  const { agentService, onNavigate } = params;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<SavedWorkflowLaunchError | null>(null);
  // The synchronization fact source of pending: prevents repeated triggering in the same frame (setPending is asynchronous and cannot be stopped by state alone).
  const pendingRef = useRef(false);

  const clearError = useCallback(() => setError(null), []);

  const launch = useCallback(
    async (
      target: SavedWorkflowLaunchTarget,
      request: SavedWorkflowLaunchRequest,
    ): Promise<SavedWorkflowLaunchResult> => {
      if (pendingRef.current) {
        return { ok: false, error: { reason: "generic", code: "launch_in_flight" } };
      }
      pendingRef.current = true;
      setPending(true);
      setError(null);

      const workspaceId = launchWorkspaceId(target);
      const lease = acquireLaunchLease(target, agentService);

      const deleteCreatedSession = (sessionId: string) => {
        void lease.transport
          .sendCommand(createCommandEnvelope({ type: "deleteSession", payload: {}, sessionId }))
          .then((ack) => {
            if (ack.status !== "accepted" && ack.status !== "noop") {
              logger.warn("[saved-workflow-launch] Recycling of empty session was rejected", {
                sessionId,
                status: ack.status,
                reasonCode: ack.reasonCode ?? null,
              });
            }
          })
          .catch(() => {
            // Failure to recycle is harmless: the memory session disappears when the CLI exits, and it does not appear in the transcript (no lines).
          });
      };

      let createdSessionId: string | null = null;
      try {
        // ① Empty session: no firstInput, no config, use the runtime default model/mode (do not reuse composer draft configuration).
        const createAck = await lease.transport.sendCommand(
          createCommandEnvelope({
            type: "createSession",
            payload: { workspaceId },
            sessionId: null,
          }),
          { projectId: target.projectId },
        );
        if (createAck.status !== "accepted" || createAck.result?.type !== "createSession") {
          // The session is not completed: start is not sent, session is not saved, general error.
          logger.warn("[saved-workflow-launch] createSession rejected", {
            workspaceId,
            status: createAck.status,
            reasonCode: createAck.reasonCode ?? null,
          });
          const err: SavedWorkflowLaunchError = {
            reason: "generic",
            code: createAck.reasonCode ?? createAck.status,
            ...(createAck.message ? { message: createAck.message } : {}),
          };
          setError(err);
          return { ok: false, error: err };
        }
        createdSessionId = createAck.result.sessionId;

        // ② startSavedWorkflow: name / scope directed search + actual parameters; no actual parameters without args key.
        const startAck = await lease.transport.sendCommand(
          createCommandEnvelope({
            type: "startSavedWorkflow",
            payload: {
              name: request.name,
              scope: request.scope,
              ...(Object.keys(request.args).length > 0 ? { args: request.args } : {}),
            },
            sessionId: createdSessionId,
          }),
        );
        if (startAck.status === "accepted" && startAck.result?.type === "startSavedWorkflow") {
          // accepted: The startup card is already at the top of the new session, switch to it to make it come alive (it starts silently when there is no navigation carrier, and does not switch pages).
          onNavigate?.(target, createdSessionId);
          return {
            ok: true,
            sessionId: createdSessionId,
            runId: startAck.result.runId,
            toolCallId: startAck.result.toolCallId,
          };
        }
        // Startup rejected/failed: Take back the newly created empty session (invariant 2) and return the reason to the actual parameter window/toast.
        deleteCreatedSession(createdSessionId);
        const err = mapLaunchError(startAck);
        setError(err);
        return { ok: false, error: err };
      } catch (thrown) {
        if (createdSessionId) deleteCreatedSession(createdSessionId);
        const err: SavedWorkflowLaunchError = {
          reason: "generic",
          code: "exception",
          message: thrown instanceof Error ? thrown.message : String(thrown),
        };
        setError(err);
        return { ok: false, error: err };
      } finally {
        lease.release();
        pendingRef.current = false;
        setPending(false);
      }
    },
    [agentService, onNavigate],
  );

  return { launch, pending, error, clearError };
}
