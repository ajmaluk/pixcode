import {
  createRootTraceContext,
  createTraceId,
  type Logger,
  type PluginActivationPort,
  type LoggerFactory,
  type McpPort,
  type SessionEventStorePort,
  type SessionId,
  type SessionTaskType,
  type SessionStorePort,
  type TraceContext,
} from "@pixcode/contracts";
import type { McpTelemetryTracker } from "@pixcode/adapters";
import type { SessionDataFilesPort } from "@pixcode/adapters/storage";
import type { WorkspaceHookPolicyProvider } from "@pixcode/core";
import type { AccountProviderConfigSnapshot } from "@pixcode/provider";
import {
  pixcodeProtocolErrorCodes,
  type AppToolSearchMode,
  type PixCodeAutomationBotDeliveryTarget,
  type PixCodeDeliveryKind,
  type ModelSelection,
  type PixCodeModelContextBudgetStrategy,
  type PixCodeProtocolMessage,
  type PixCodeProtocolMethod,
  type PixCodeProtocolNotification,
  type PixCodeProtocolRequest,
  type PixCodeProtocolRequestId,
  type PixCodeProtocolTrace,
  type PixCodeSessionMode,
  type PixCodeSessionPersistence,
  type PixCodeWorkspaceRef,
} from "@pixcode/shared";
import type { PixCodeApp, PixCodeAppOptions } from "../app/types.js";
import type { V4InteractionRegistry } from "../pixcode-protocol-v4/interaction-registry.js";
import type { ConversationV4Gateway } from "../pixcode-protocol-v4/v4-gateway.js";
import type { SessionResidentPool, SessionResidentPoolOptions } from "./session-resident-pool.js";
import type { DynamicWorkflowMode } from "@pixcode/shared";

export interface ParamsSchema<T> {
  parse(input: unknown): T;
}

export interface PixCodeProtocolAgentDependencies {
  pluginActivationPort?: PluginActivationPort;
  pluginPreparation?: PixCodeAppOptions["pluginPreparation"];
  pluginDiscovery?: PixCodeAppOptions["pluginDiscovery"];
  createPixCodeApp(options?: Omit<PixCodeAppOptions, "providerRegistry">): PixCodeApp | Promise<PixCodeApp>;
  /**
   * In-memory event store factory for each session record.
   * The default turn window retention policy; the test can inject spy or unbounded for comparison.
   */
  createSessionEventStore?(sessionId: string): SessionEventStorePort;
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  loggerFactory?: LoggerFactory;
  mcpPort?: McpPort;
  /** Resource manager: `process/childProcesses` reads the MCP child process pid and plug-in ownership */
  mcpTelemetry?: Pick<McpTelemetryTracker, "listProcesses">;
  platform?: NodeJS.Platform | string;
  /** Mixed resident strategy for constructing a single CLI/app-server only; production defaults are defined by pool. */
  sessionResidentPoolOptions?: SessionResidentPoolOptions;
  /** Compatible with old test/embed calls; new code should set low-water via sessionResidentPoolOptions. */
  sessionResidentTargetCount?: number;
  sessionStore?: SessionStorePort;
  /** Sessions and directories are files under the CLI storage root; only used for measurement and deletion of "Delete Project Data". */
  sessionDataFiles?: SessionDataFilesPort;
  version?: string;
  /** Hook policy managed by trusted Host; workspace/project configuration must not be overridden. */
  workspaceHookPolicyProvider?: WorkspaceHookPolicyProvider;
  /** Synchronize the third-layer Config Overlay formed by the Host account status to the process Registry. */
  syncAccountProviderConfig?: (snapshot: AccountProviderConfigSnapshot) => Promise<boolean>;
  /** Actively reread the Config Source of the current process before connection testing and wait for the Registry to be released. */
  refreshProviderRegistry?: (reason: string) => Promise<void>;
}

export type PixCodeProtocolAgentResolvedDependencies = PixCodeProtocolAgentDependencies & {
  createSessionEventStore(sessionId: string): SessionEventStorePort;
  workspaceHookPolicyProvider: WorkspaceHookPolicyProvider;
};

export interface PixCodeProtocolEventSequenceState {
  lastSeq: number;
  seqBySourceEventKey: Map<string, number>;
}

export interface PixCodeProtocolToolInputTransmissionState {
  streamedToolCallIdsWithInput: Set<string>;
}

export interface PixCodeProtocolSessionRecord {
  app: PixCodeApp;
  appControlEnabled?: boolean;
  subagentRuntimeConfigEnabled?: boolean;
  memoryEnabled: boolean;
  nativeSearchEnhancementsEnabled: boolean;
  toolSearchMode: AppToolSearchMode;
  /** Read once from the Host during creation or cold recovery; fork and bypass sessions inherit the parent record. */
  totalTokensReminderEnabled: boolean;
  /** Whether the Agent always runs in the background; it reads from the Host once during creation or cold recovery, and the fork and bypass sessions inherit the parent record. */
  agentAlwaysBackgroundEnabled: boolean;
  modelContextBudgetStrategy: PixCodeModelContextBudgetStrategy;
  createdAt: number;
  deliveryKind?: PixCodeDeliveryKind;
  /**
   * The old session/subscribe does not have unsubscribe RPC; it is only set when actually subscribe and cannot be used.
   * Will be replaced by deliveryKind written by session/read. Ending the connection destroys the entire CLI process.
   */
  legacyStreamSubscribed?: boolean;
  eventStore: SessionEventStorePort;
  parentSessionId?: SessionId;
  persistence: PixCodeSessionPersistence;
  protocolEventSequences: Map<string, PixCodeProtocolEventSequenceState>;
  protocolToolInputTransmissions: Map<string, PixCodeProtocolToolInputTransmissionState>;
  stateRevision: number;
  taskType?: SessionTaskType;
  traceContext: TraceContext;
  unsubscribe?: () => void;
  updatedAt: number;
  lastOutcome?: "completed" | "interrupted" | "error";
  workspace: PixCodeWorkspaceRef;
  activeAbortController?: AbortController;
  /** Belongs to this instance only; removed when manually closed, deleted, or replaced. */
  pluginReload?: { check(): void; dispose(): void };
  /** After the background runner releases the ready lock, persist the unfinished reference count of /snapshot/broadcast. */
  residencyFinalizationCount?: number;
  /** The currently executing automation dispatches a turn; it only exists while the turn is running, and recursive CronCreate is prohibited. */
  activeAutomationId?: string;
  /** The idle-time dispatch turn currently being executed; only exists during the running of the turn, and recursive OffPeakCreate is prohibited. */
  activeOffPeakTaskId?: string;
  /** The stable pushback address of the current Bot inbound turn; only CronCreate is allowed to read in this round. */
  activeBotDeliveryTarget?: PixCodeAutomationBotDeliveryTarget;
  restoreWarning?: { message: string; type: string };
  /** Cold recovery candidates are used for re-verification of projection and input acceptance; new model selection events are cleared immediately and model availability verification cannot be skipped. */
  restoredModelSelection?: ModelSelection;
}

export interface PixCodeProtocolClientRequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  trace?: PixCodeProtocolTrace;
  reannounceIntervalMs?: number;
}

export interface PixCodeProtocolAgentServerContext {
  /** This stdio Host has been confirmed to be able to receive the directory source field; it will become invalid when the process is closed, and the directory cache will not be saved. */
  sessionDirectorySourceEnabled?: boolean;
  sessionWorkspaceRoutingEnabled?: boolean;
  /** During process exit, late asynchronous materialization cannot re-register the session. */
  assertServing?: () => void;
  deps: PixCodeProtocolAgentResolvedDependencies;
  logger?: Logger;
  appRuntimePreferences: {
    askUserQuestionAutoResolutionEnabled: boolean;
    modelIoFullRetentionEnabled: boolean;
    /** Host synchronized Off-Peak tool surface access control; default false (fail-closed), for v4 cold recovery and other paths without host parameters to read. */
    offPeakToolEnabled: boolean;
    /**
     * Host synchronized dynamic workflow grayscale gate.
     * Default false (fail-closed): In the old Host that does not know this method or the startup window that has not yet had time to synchronize,
     * The workflow tool panel, `/workflow` and dynamic-workflows skills are not exposed.
     */
    dynamicWorkflowEnabled: boolean;
    /**
     * Grayscale mode arrived with dynamicWorkflowEnabled (launch.md "On demand: activation").
     * Absent (old Host only publishes) = alwaysOn; `onDemand` makes createRecord write runtimeConfig.dynamicWorkflowToolsOnDemand.
     */
    dynamicWorkflowMode?: DynamicWorkflowMode;
  };
  // Vertical cut: v4 conversation channels (subscriptions/frames/commands), coexisting with the old session/* methods.
  // The construction order issue (the gateway closure holds the context) is closed with optional fields, and the server is assigned immediately after it is constructed.
  v4Gateway?: ConversationV4Gateway;
  // The meeting point of v4 forward command resolveInteraction and reverse request (permission/AskUserQuestion).
  // The broker registers deferred and v4 command plane delivers the response (the same instance is injected into V4CommandCoreHost through binder).
  v4Interactions: V4InteractionRegistry;
  // Single CLI resident session pool. The cold recovery entry waits for the old app.close to finish via waitForDeactivation.
  // The protocol request holds an operation lease, prohibiting asynchronous handlers from interleaving with capacity reclamation.
  sessionResidentPool?: SessionResidentPool;
  sessionLifecycle?: import("../session-lifecycle/index.js").SessionLifecycleController;
  sessionRequestCounts?: Map<string, number>;
  /** context is the unique owner of the composition revision number (context-composition/tracker.ts), created when used for the first time. */
  contextCompositionTracker?: import("./context-composition/tracker.js").ContextCompositionRevisionTracker;
  sessions: Map<string, PixCodeProtocolSessionRecord>;
  /** Only covers the asynchronous creation window and releases it when finished; input commands are still queued by CommandInbox. */
  sessionCreationIds?: Set<string>;
  notify(notification: PixCodeProtocolNotification): void;
  requestClient<T>(
    method: PixCodeProtocolMethod,
    params: unknown,
    resultSchema: ParamsSchema<T>,
    options?: PixCodeProtocolClientRequestOptions,
  ): Promise<T>;
}

/** server → client protocol error code for failed request; thrown by server.ts, the adaptation layer translates it according to the code, and does not scatter literals in the business logic. */
export const PROTOCOL_CLIENT_REQUEST_ERROR_CODES = {
  /** Without PixCode Protocol client mounting, the request cannot be delivered. */
  noClientAttached: -32020,
  /** The request was canceled before a response was received. */
  cancelled: -32021,
  /** The request times out while waiting for a response. */
  timedOut: -32022,
} as const;

export class ProtocolRequestError extends Error {
  constructor(
    readonly code: number,
    message: string,
    readonly data?: unknown,
  ) {
    super(message);
    this.name = "ProtocolRequestError";
  }
}

export function isRequest(message: PixCodeProtocolMessage): message is PixCodeProtocolRequest {
  return "method" in message && "id" in message;
}

export function isNotification(
  message: PixCodeProtocolMessage,
): message is PixCodeProtocolNotification {
  return "method" in message && !("id" in message);
}

export function isResponse(
  message: PixCodeProtocolMessage,
): message is { id: PixCodeProtocolRequestId; result: unknown } {
  return "id" in message && "result" in message;
}

export function isErrorResponse(message: PixCodeProtocolMessage): message is {
  id: PixCodeProtocolRequestId;
  error: { code: number; message: string; data?: unknown };
} {
  return "id" in message && "error" in message;
}

/**
 * Extract a human-readable field-level summary from a zod (or zod-like) validation error and attach it to the "Invalid params" message.
 * It turns out that it only returns "Invalid params" without telling which field is wrong. Models (such as browser evaluate function,
 * The coordinates are NaN, etc.) cannot self-correct and will try repeatedly. Here we use duck typing to read ZodError.issues (without citing the zod dependency),
 * Actionable tips like `expression: Expected string, received function` are spelled out.
 */
function summarizeParamsError(error: unknown): string | undefined {
  const issues = (error as { issues?: Array<{ path?: unknown[]; message?: string }> })?.issues;
  if (!Array.isArray(issues) || issues.length === 0) {
    return undefined;
  }
  const parts = issues.slice(0, 5).map((issue) => {
    const path =
      Array.isArray(issue.path) && issue.path.length > 0 ? issue.path.join(".") : "(root)";
    return `${path}: ${issue.message ?? "invalid"}`;
  });
  const more = issues.length > 5 ? ` (+${issues.length - 5} more)` : "";
  return parts.join("; ") + more;
}

export function parseParams<T>(schema: ParamsSchema<T>, params: unknown): T {
  try {
    return schema.parse(params);
  } catch (error) {
    const detail = summarizeParamsError(error);
    throw new ProtocolRequestError(
      -32602,
      detail ? `Invalid params — ${detail}` : "Invalid params",
      error,
    );
  }
}

export function assertExpectedRevision(
  record: PixCodeProtocolSessionRecord,
  expectedRevision: number | undefined,
): void {
  if (expectedRevision !== undefined && expectedRevision !== record.stateRevision) {
    throw new ProtocolRequestError(-32009, "Session state revision mismatch", {
      actualRevision: record.stateRevision,
      expectedRevision,
    });
  }
}

export function toProtocolError(error: unknown): {
  code: number;
  data?: unknown;
  message: string;
} {
  if (error instanceof ProtocolRequestError) {
    return { code: error.code, data: error.data, message: error.message };
  }
  if (error instanceof Error) {
    const businessCode = "code" in error && typeof error.code === "string" ? error.code : undefined;
    return {
      code: -32603,
      // Code for business errors such as ModelProtocolError needs to be retained for the UI across JSON-RPC.
      // The outer layer is still JSON-RPC internal error, and the stable business code is placed in data.code for banner localization.
      // No transparent transmission error.context: The upstream context does not guarantee JSON-safe, and the error response cannot fail twice due to diagnostic information.
      data: {
        name: error.name,
        stack: error.stack,
        ...(businessCode ? { code: businessCode } : {}),
      },
      message: error.message,
    };
  }
  return {
    code: -32603,
    message: String(error),
  };
}

export function createProtocolTraceId(_sessionId: SessionId): TraceContext["traceId"] {
  // Bugfix: traceId is the observation link on the session and should not be spelled out by sessionId.
  // The UUID algorithm of agent/contracts is reused here to ensure that the trace formats on both ends of the app and agent are consistent.
  return createTraceId();
}

export function createProtocolRootTraceContext(
  sessionId: SessionId,
  trace?: PixCodeProtocolTrace,
): TraceContext {
  const context = createRootTraceContext({
    sessionId,
    traceId: (trace?.traceId ?? createProtocolTraceId(sessionId)) as TraceContext["traceId"],
  });
  if (trace?.spanId) {
    context.spanId = trace.spanId;
  }
  if (trace?.parentId) {
    context.parentId = trace.parentId;
    context.parentSpanId = trace.parentId;
  }
  return context;
}

export function protocolTraceFromTraceContext(context: TraceContext): PixCodeProtocolTrace {
  return {
    traceId: context.traceId,
    ...(context.spanId ? { spanId: context.spanId } : {}),
    ...((context.parentId ?? context.parentSpanId)
      ? { parentId: context.parentId ?? context.parentSpanId }
      : {}),
  };
}

export function requireSession(
  context: PixCodeProtocolAgentServerContext,
  sessionId: string,
  options: { deliveryKind?: PixCodeDeliveryKind; operation?: string } = {},
): PixCodeProtocolSessionRecord {
  if (context.sessionLifecycle && !context.sessionLifecycle.isReady(sessionId)) {
    throw new ProtocolRequestError(
      pixcodeProtocolErrorCodes.sessionUnavailable,
      "Session runtime is not ready",
      { code: "runtimeNotReady" },
    );
  }
  const record = context.sessions.get(sessionId);
  if (!record) {
    // Diagnosis: readSession only reads the active runtime; when records are missing, distinguish between "cold session has not been restored" and "ID has expired".
    // You can't just leave the same error text, otherwise you can't tell whether the UI read early or the task index brought dirty references.
    context.logger?.warn("PixCode Protocol session runtime missing", {
      activeSessionCount: context.sessions.size,
      event: "pixcode_protocol.session.require_missing",
      hasSessionStore: Boolean(context.deps.sessionStore),
      module: "bootstrap.pixcode_protocol",
      operation: options.operation ?? "unknown",
      ...(options.deliveryKind ? { deliveryKind: options.deliveryKind } : {}),
      sessionId,
    });
    throw new ProtocolRequestError(
      pixcodeProtocolErrorCodes.sessionUnavailable,
      `Session is not active: ${sessionId}`,
    );
  }
  return record;
}

export function createProtocolLogger(deps: PixCodeProtocolAgentDependencies): Logger | undefined {
  return deps.loggerFactory?.createLogger("pixcode").child({
    module: "bootstrap.pixcode_protocol",
  });
}
