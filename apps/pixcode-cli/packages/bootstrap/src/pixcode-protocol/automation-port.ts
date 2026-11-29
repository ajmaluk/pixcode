import {
  AutomationCreateLimitError,
  hasRelativeDelayMinutes,
  isAutomationCreateLimitError,
  type AutomationPort,
  type CronAutomation,
} from "@pixcode/contracts";
import {
  parseModelPickerValue,
  pixcodeAutomationCheckTaskBindingResultSchema,
  pixcodeAutomationCreateResultSchema,
  pixcodeAutomationDeleteResultSchema,
  pixcodeAutomationListResultSchema,
  pixcodeAutomationPauseResultSchema,
  pixcodeAutomationUpdateResultSchema,
  pixcodeProtocolMethods,
  type PixCodeAutomationProtocol,
} from "@pixcode/shared";
import {
  ProtocolRequestError,
  type PixCodeProtocolAgentServerContext,
  type PixCodeProtocolSessionRecord,
} from "./server-types.js";

export const AUTOMATION_CREATE_FROM_AUTOMATION_RUN_ERROR =
  "Cannot create a scheduled task while running a scheduled task.";

export const AUTOMATION_CREATE_IN_BOUND_SESSION_ERROR =
  "Cannot create a scheduled task inside a session that already belongs to a scheduled task. " +
  "Ask the user to start a new chat to create another scheduled task.";

export const AUTOMATION_CREATE_BOUND_SESSION_CHECK_ERROR =
  "Cannot verify whether this session belongs to a scheduled task. Try again later.";

export function createProtocolAutomationPort(
  context: PixCodeProtocolAgentServerContext,
  // Attribution session parser: automation-port is constructed by session and is directly bound to the session it serves.
  // record". Avoid relying on context.sessions lookup - V4/desktop sessions may not be registered in this legacy map,
  // Previously, it would cause activeSession hit failure and loss of permissions/thinking levels (the model only survived if createContext was in place).
  resolveOwnSession?: () => PixCodeProtocolSessionRecord | undefined,
): AutomationPort {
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
      // Priority is given to the belonging session (the session in which this tool is run); when returning, press createContext.sessionId to check the legacy map.
      const activeSession =
        resolveOwnSession?.() ??
        (createContext?.sessionId ? context.sessions.get(createContext.sessionId) : undefined);
      if (activeSession?.activeAutomationId?.trim()) {
        // The current turn has been dispatched by automationId; continuing CronCreate will form a recursive scheduled task chain.
        // This judgment occurs within automation-port, and protocol automation/create will not be called when hit.
        throw new Error(AUTOMATION_CREATE_FROM_AUTOMATION_RUN_ERROR);
      }
      // Desktop interactive input is directly connected to the CLI (bypassing the toolDenylist injection of the host adapter). Ordinary users can
      // When input continues in a session that has been assigned to a scheduled task, CronCreate is still registered and there is no per-turn filtering, which will bypass
      // All previous guards create scheduled tasks again. Here, when creating the entrance, press targetTaskId to make a secret that has nothing to do with the entrance path:
      // As long as the current session is already a binding session of an automation (= scheduled task session), it will refuse to be created again; a normal session
      // It is not bound when it is first created and is released normally. The ownership judgment must use the dedicated EXISTS protocol, and the complete list cannot be read; otherwise
      // Corruption of the display field of any historical task will cause the current session to falsely report "unverifiable".
      const ownSessionId = createContext?.sessionId ?? activeSession?.app.sessionId;
      if (ownSessionId) {
        let bound: boolean;
        try {
          try {
            const result = await requestClient(
              pixcodeProtocolMethods.automationCheckTaskBinding,
              { targetTaskId: ownSessionId },
              pixcodeAutomationCheckTaskBindingResultSchema,
            );
            bound = result.bound;
          } catch (error) {
            if (!(error instanceof ProtocolRequestError && error.code === -32601)) {
              throw error;
            }
            // The protocol version is still 1 and the new CLI connects to the old Host that was still alive or remote before the upgrade, and the dedicated home
            // The method will return -32601. Only "the method does not exist" can prove to be a difference in capabilities. In this case, the old version of list filtering will be rolled back;
            // Database, transport and protocol errors are still handed over to the outer layer fail-closed, cannot be misjudged as unbound.
            const legacyResult = await requestClient(
              pixcodeProtocolMethods.automationList,
              {},
              pixcodeAutomationListResultSchema,
            );
            bound = legacyResult.automations.some(
              (automation) => automation.targetTaskId === ownSessionId,
            );
          }
        } catch (error) {
          context.logger?.warn("Failed to check bound automations before CronCreate", {
            errorMessage: error instanceof Error ? error.message : String(error),
            event: "automation.create.bound_session_check.failed",
            sessionId: ownSessionId,
          });
          // Session ownership queries are authorization boundaries that prevent recursive CronCreates; unknown cannot be equated with unbound,
          // Otherwise, a temporary host/database failure will reopen creation capabilities. Query failure must be fail-closed.
          throw new Error(AUTOMATION_CREATE_BOUND_SESSION_CHECK_ERROR);
        }
        if (bound) {
          throw new Error(AUTOMATION_CREATE_IN_BOUND_SESSION_ERROR);
        }
      }
      // CronCreate's tool context only carries part of the configuration, causing permissions or thinking levels to be lost when crossing layers.
      // The protocol boundary reads the active runtime by sessionId, ensuring that the configuration currently seen by the user triggering the tool is saved.
      // Scheduled tasks only inherit session stable Selection: accelerator card and other single-round execution modelExecution
      // (selectionScope=execution), never overrides Session Selection, so what is read here must not be
      // The turn-only model does not need to distinguish between persistent and temporary read paths.
      const runtimeModelSelection =
        activeSession?.app.runtime.getSessionModelSelection() ??
        (() => {
          try {
            return createContext?.model ? parseModelPickerValue(createContext.model) : undefined;
          } catch {
            return undefined;
          }
        })();
      const runtimeMode = activeSession?.app.getMode();
      const hasIntervalCarrier = input.intervalUnit !== undefined && input.interval !== undefined;
      let result;
      try {
        result = await requestClient(
          pixcodeProtocolMethods.automationCreate,
          {
            // Relative time is not converted to absolute time by the model; the compatibility protocol still requires cronExpr, and the service layer will overwrite the occupancy value with the real clock.
            // `!== null` determines that ordinary cron calls that omit delayMinutes will mistakenly take the relative branch.
            // Force recurring=false; the only caliber of relative tasks is hasRelativeDelayMinutes (an explicit number).
            cronExpr: input.cron ?? "* * * * *",
            ...(hasRelativeDelayMinutes(input) ? { relativeDelayMinutes: input.delayMinutes } : {}),
            prompt: input.prompt,
            title: input.title,
            recurring: hasRelativeDelayMinutes(input)
              ? false
              : hasIntervalCarrier
                ? true
                : (input.recurring ?? true),
            // The workspace is still injected by the protocol server from the current session.
            ...(runtimeModelSelection ? { modelSelection: runtimeModelSelection } : {}),
            ...(runtimeMode ? { mode: runtimeMode === "auto" ? "build" : runtimeMode } : {}),
            ...(createContext?.sessionId ? { targetTaskId: createContext.sessionId } : {}),
            ...(activeSession?.activeBotDeliveryTarget
              ? { botDeliveryTarget: activeSession.activeBotDeliveryTarget }
              : {}),
            ...(hasIntervalCarrier
              ? {
                  // The new carrier does not have a limited upper limit of transparent transmission; the create protocol does not have maxRuns=null clearing semantics.
                  intervalUnit: input.intervalUnit,
                  interval: input.interval,
                }
              : input.maxRuns !== undefined
                ? { maxRuns: input.maxRuns }
                : {}),
          },
          pixcodeAutomationCreateResultSchema,
        );
      } catch (error) {
        if (!isAutomationCreateLimitError(error)) throw error;
        // Protocol errors used to enter the tool loop as ordinary Errors, and the model would treat the deletion suggestions in the errors as
        // Recovery steps can be performed, followed by repeated CronList/CronDelete/CronCreate. Mapping into stable domain errors,
        // Allows core to close the tool recovery boundary of the current turn without relying on shared implementation.
        throw new AutomationCreateLimitError(
          error instanceof Error ? error.message : String(error),
          error,
        );
      }
      const automation = toCronAutomation(result.automation);
      const title = automation.title.trim();
      if (activeSession && title.length > 0) {
        try {
          // In-session CronCreate will create the automation in the first round of replies, but the first message triggers
          // The session_title sidecar may arrive late and generate the title based on helper interpretation, causing the title to become "I can't...".
          // After CronCreate is successful, the current session title is fixed to the automation title and prevents the generated title from being overwritten.
          await activeSession.app.setCustomSessionTitle({
            title,
            traceContext: activeSession.traceContext,
          });
        } catch (error) {
          context.logger?.warn("Failed to freeze session title after CronCreate", {
            errorMessage: error instanceof Error ? error.message : String(error),
            event: "automation.session_title_freeze.failed",
            sessionId: createContext?.sessionId,
          });
        }
      }
      return automation;
    },
    async update(input) {
      const hasIntervalCarrier = input.intervalUnit !== undefined && input.interval !== undefined;
      const result = await requestClient(
        pixcodeProtocolMethods.automationUpdate,
        {
          automationId: input.id,
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.cron !== undefined ? { cronExpr: input.cron } : {}),
          ...(input.prompt !== undefined ? { prompt: input.prompt } : {}),
          ...(hasIntervalCarrier
            ? {
                // Historical one-time tasks are only transparently transmitted to the carrier and will retain recurring=false after the first dispatch.
                // Marked completed by the repository. The carrier must atomically switch to an infinite loop at protocol boundaries.
                recurring: true,
                maxRuns: null,
                intervalUnit: input.intervalUnit,
                interval: input.interval,
              }
            : {
                ...(input.recurring !== undefined ? { recurring: input.recurring } : {}),
                ...(input.maxRuns !== undefined ? { maxRuns: input.maxRuns } : {}),
              }),
        },
        pixcodeAutomationUpdateResultSchema,
      );
      return toCronAutomation(result.automation);
    },
    async list() {
      const result = await requestClient(
        pixcodeProtocolMethods.automationList,
        {},
        pixcodeAutomationListResultSchema,
      );
      return result.automations.map(toCronAutomation);
    },
    async delete(input) {
      const result = await requestClient(
        pixcodeProtocolMethods.automationDelete,
        { automationId: input.id },
        pixcodeAutomationDeleteResultSchema,
      );
      return result.deleted;
    },
    async pause(input) {
      // The target id is injected from the loop automationId by the core executor, and is only transparently passed to the Host for conditional pause;
      // When the old host does not recognize automation/pause, it returns -32601, which directly bubbles up as a tool error without any explanation.
      const result = await requestClient(
        pixcodeProtocolMethods.automationPause,
        { automationId: input.id },
        pixcodeAutomationPauseResultSchema,
      );
      return result.paused;
    },
  };
}

function normalizeCronAutomationMode(
  mode: PixCodeAutomationProtocol["mode"],
): CronAutomation["mode"] {
  switch (mode) {
    case undefined:
      return undefined;
    case "plan":
    case "edit":
    case "guarded":
    case "yolo":
    case "build":
      return mode;
    case "dontAsk":
    case "bypassPermissions":
      return "yolo";
    case "default":
    case "auto":
    case "acceptEdits":
    case "autoEdit":
      return "build";
    default: {
      const exhaustiveMode: never = mode;
      return exhaustiveMode;
    }
  }
}

function toCronAutomation(input: PixCodeAutomationProtocol): CronAutomation {
  return {
    automationId: input.automationId,
    title: input.title,
    cronExpr: input.cronExpr,
    prompt: input.prompt,
    enabled: input.enabled,
    lifecycleStatus: input.lifecycleStatus,
    nextRunAt: input.nextRunAt,
    lastRunAt: input.lastRunAt,
    runCount: input.runCount,
    recurring: input.recurring,
    maxRuns: input.maxRuns,
    modelSelection: input.modelSelection,
    // Explicitly downgrade according to the existing session permission semantics. When a new mode is added to the protocol in the future, exhaustive checking will force synchronization.
    mode: normalizeCronAutomationMode(input.mode),
    // Transparently transmits the authoritative scheduleRule; the session card must read this field to display the real interval that cron cannot express
    // (such as every 50 hours, every 40 days), otherwise error displays such as "00th minute of every hour" can only be inferred from compatible cronExpr.
    scheduleRule: input.scheduleRule,
  };
}
