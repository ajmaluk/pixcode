import type { OffPeakPort, OffPeakTaskSummary } from "@pixcode/contracts";
import {
  pixcodeOffPeakCreateResultSchema,
  pixcodeOffPeakListResultSchema,
  pixcodeProtocolMethods,
  type PixCodeOffPeakTaskProtocolSnapshot,
} from "@pixcode/shared";
import type {
  PixCodeProtocolAgentServerContext,
  PixCodeProtocolSessionRecord,
} from "./server-types.js";

export const OFF_PEAK_CREATE_FROM_OFF_PEAK_RUN_ERROR =
  "Cannot create an idle-time task while running an idle-time task.";
export const OFF_PEAK_CREATE_IN_BOUND_SESSION_ERROR =
  "This session already has a pending idle-time task. Wait for it to finish (or cancel it in Automations) before creating another one here.";
export const OFF_PEAK_CREATE_BOUND_SESSION_CHECK_ERROR =
  "Cannot verify whether this session already has a pending idle-time task; try again later.";

const OFF_PEAK_TERMINAL_STATUSES = new Set(["completed", "failed", "cancelled"]);

/**
 * Off-Peak protocol port. Trade-offs with automation-port:
 * - Only prevent "free time wheel recursive creation" (activeOffPeakTaskId); do not check activeAutomationId - cron automatic wheel
 *   Release OffPeakCreate (scheduled idle time task).
 * - In-session creation binds the current session (aligned with CronCreate targetTaskId), and resumes execution of this session when dispatched.
 *   The bound guard only rejects "This session already has an unterminated idle task" (two unattended prompts grab the same session); the task can be re-established after it is terminated.
 *   Unlike cron's per-session, per-task permanent rejection. Determine reuse offPeak/list minimum snapshot (including sessionId/status),
 *   Query failed fail-closed. The authority for amplification protection is still the server-side account quota (POST /ticket 3103).
 * - Do not inject runtimeModel/mode/thoughtLevel: resolve on host side by default
 *   (yolo / allowed_models last position / highest inference file), the session running state has nothing to do with the idle whitelist.
 * - Do not freeze the session title: it is bound to the user's work session, and the title should not be rewritten by the task.
 */
export function createProtocolOffPeakPort(
  context: PixCodeProtocolAgentServerContext,
  resolveOwnSession?: () => PixCodeProtocolSessionRecord | undefined,
): OffPeakPort {
  // Shared connections cannot borrow the first workspace; this includes list requests with only automationId or empty parameters.
  const requestClient: typeof context.requestClient = (...args) => {
    if (!context.sessionWorkspaceRoutingEnabled) return context.requestClient(...args);
    const workspace = resolveOwnSession?.()?.workspace;
    if (!workspace) throw new Error("Session workspace is unavailable");
    const [method, params, schema, ...options] = args;
    return context.requestClient(method, { ...(params as object), workspace }, schema, ...options);
  };
  return {
    async create(input, createContext) {
      const activeSession =
        resolveOwnSession?.() ??
        (createContext?.sessionId ? context.sessions.get(createContext.sessionId) : undefined);
      if (activeSession?.activeOffPeakTaskId?.trim()) {
        // This turn has been dispatched by the idle time task; creating another idle time task within the idle time round = recursive self-derivation, directly rejected.
        // This judgment is the third level of depth besides turn denylist and handler offPeakTurn.
        throw new Error(OFF_PEAK_CREATE_FROM_OFF_PEAK_RUN_ERROR);
      }
      const boundSessionId = createContext?.sessionId ?? activeSession?.app.sessionId;
      if (boundSessionId) {
        let bound: boolean;
        try {
          const listed = await requestClient(
            pixcodeProtocolMethods.offPeakList,
            {},
            pixcodeOffPeakListResultSchema,
          );
          bound = listed.tasks.some(
            (task) =>
              task.sessionId === boundSessionId && !OFF_PEAK_TERMINAL_STATUSES.has(task.status),
          );
        } catch (error) {
          context.logger?.warn("Failed to check bound idle-time tasks before OffPeakCreate", {
            errorMessage: error instanceof Error ? error.message : String(error),
            event: "offpeak.create.bound_session_check.failed",
            sessionId: boundSessionId,
          });
          // Unknown cannot be equated to unbound: a temporary host/database failure cannot reopen "dual tasks in the same session".
          throw new Error(OFF_PEAK_CREATE_BOUND_SESSION_CHECK_ERROR);
        }
        if (bound) throw new Error(OFF_PEAK_CREATE_IN_BOUND_SESSION_ERROR);
      }
      const result = await requestClient(
        pixcodeProtocolMethods.offPeakCreate,
        {
          title: input.title,
          prompt: input.prompt,
          ...(input.permissionMode ? { permissionMode: input.permissionMode } : {}),
          ...(input.model ? { model: input.model } : {}),
          ...(input.thoughtLevel ? { thoughtLevel: input.thoughtLevel } : {}),
          // Bind the current session; the workspace is still injected from the current session by the host (symmetric automation/create).
          ...(boundSessionId ? { boundSessionId } : {}),
        },
        pixcodeOffPeakCreateResultSchema,
      );
      if (!result.ok) {
        // The failure classification is transparently transmitted to the handler for translation as it is, and is prohibited from being downgraded to a message string at the port layer.
        return {
          ok: false,
          failureStage: result.failureStage,
          errorCategory: result.errorCategory,
          errorCode: result.errorCode,
        };
      }
      return { ok: true, task: toOffPeakTaskSummary(result.task) };
    },
    async list() {
      const result = await requestClient(
        pixcodeProtocolMethods.offPeakList,
        {},
        pixcodeOffPeakListResultSchema,
      );
      return result.tasks.map(toOffPeakTaskSummary);
    },
  };
}

function toOffPeakTaskSummary(input: PixCodeOffPeakTaskProtocolSnapshot): OffPeakTaskSummary {
  return {
    offPeakTaskId: input.offPeakTaskId,
    title: input.title,
    status: input.status,
    queuePosition: input.queuePosition,
    sessionId: input.sessionId,
    createdAt: input.createdAt,
  };
}
