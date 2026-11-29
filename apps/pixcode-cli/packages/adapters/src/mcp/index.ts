import {
  Client,
  ClientCredentialsProvider,
  computeScopeUnion,
  ProtocolError,
  SdkError,
  SdkErrorCode,
  SdkHttpError,
  SseError,
  SSEClientTransport,
  StreamableHTTPClientTransport,
  UnsupportedProtocolVersionError,
  type AuthProvider,
  type OAuthClientProvider,
  type VersionNegotiationMode,
  type VersionNegotiationOptions,
} from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import type {
  Logger,
  McpCallToolOptions,
  McpCallToolRequest,
  McpConnectionSnapshot,
  McpConnectOptions,
  McpContentBlock,
  McpElicitationPort,
  McpElicitationTrace,
  McpListResourcesRequest,
  McpListResourcesResult,
  McpListResourceTemplatesResult,
  McpNotificationPort,
  McpOAuthConfig,
  McpPort,
  McpReadResourceRequest,
  McpReadResourceResult,
  McpResourceSubscriptionRequest,
  McpServerConfig,
  McpServerStatus,
  McpServerToolSnapshot,
  McpToolCallResult,
  McpToolDescriptor,
  McpWaitForServerOptions,
  OfficialMcpAuthFailureReason,
  OfficialMcpAuthHeadersPort,
  OfficialMcpTrustedOriginRegistry,
} from "@pixcode/contracts";
import {
  mcpConfigKey,
  McpResourceSubscribeUnsupportedError,
  PIXCODE_MCP_SERVER_REQUEST_ID_META_KEY,
} from "@pixcode/contracts";
import {
  OFFICIAL_MCP_AUTH_META_KEY,
  PIXCODE_OFFICIAL_MCP_AUTH_TYPE,
  type McpServerFailureKind,
  type OfficialMcpAuthFailureKind,
} from "@pixcode/shared";
import { buildMcpAppsClientCapabilities } from "@pixcode/shared/mcp-apps";
import { createHash, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { stripVTControlCharacters } from "node:util";
import {
  createSharedPixCodeCredentialStore,
  type SharedPixCodeCredentialStore,
} from "../auth/shared-credentials.js";
import { normalizeMcpToolDescriptor } from "./descriptor.js";
import {
  buildMcpStdioEnv,
  createMcpTransportFetch,
  type NetworkEgressEnvPolicy,
} from "./network.js";
import {
  applyMcpNodeFallbackEnv,
  type McpNodeFallback,
  type McpNodeFallbackProvider,
} from "./node-fallback.js";
import { loadCredentialPair } from "./oauth-credentials.js";
import {
  classifyInteractiveAuthorizationTrigger,
  type InteractiveAuthorizationTrigger,
} from "./oauth-errors.js";
import {
  MCP_OAUTH_AUTHORIZATION_TRANSACTION_TTL_MS,
  runMcpInteractiveAuthorization,
  type McpInteractiveAuthorizationOutcome,
} from "./oauth-interactive.js";
import { createMcpOAuthTokenProvider } from "./oauth-provider.js";
import {
  createCredentialKeyPrefix,
  type McpOAuthAuthorizationContext,
  type McpOAuthRuntimeOptions,
} from "./oauth.js";
import {
  createOfficialMcpAuthFetch,
  OfficialMcpAuthError,
  type OfficialMcpServerResponseInfo,
} from "./official-auth.js";
import {
  createMcpConnectionPool,
  type McpConnectionContext,
  type McpConnectionPool,
} from "./pool.js";
import { terminateMcpStdioProcessTree } from "./process-tree.js";
import { McpResourceSubscriptionRegistry } from "./resource-subscriptions.js";
import { ProcessTreeStdioClientTransport } from "./stdio-transport.js";
import type { McpTelemetryTracker } from "./telemetry.js";
import {
  classifyTransportError,
  countNetworkFailures,
  isRetryableCallError,
} from "./transport-errors.js";
import {
  createMcpDeadline,
  McpTimeoutError,
  remainingMcpDeadlineMs,
  waitWithinMcpDeadline,
  withTimeout,
  type McpDeadline,
} from "./timeout.js";

const MCP_RECOVERY_ATTEMPTS = 5;
const MCP_RECOVERY_INITIAL_DELAY_MS = 1_000;
/** The built-in stdio server automatically restarts the maximum number of times within the rolling window to prevent "exiting soon after starting" from forming a loop. */
const MCP_BUILTIN_RESTART_LIMIT = 5;
const MCP_BUILTIN_RESTART_WINDOW_MS = 10 * 60_000;
const DEFAULT_MCP_TIMEOUT_MS = 30_000;
/** The upper limit of waiting for reconnection before the tool call is retried; the actual wait is also limited by the remaining budget of the call. */
const MCP_RECONNECT_WAIT_MS = 30_000;
const MCP_TOOLS_REFRESH_ATTEMPTS = 3;
const MCP_TOOLS_REFRESH_INITIAL_DELAY_MS = 1_000;
// The survival detection is only allowed to occupy a short period of time: it hangs on the synchronization path of the settings page refresh, and when it times out, it will be declared dead and trigger a reconnection.
const MCP_PING_TIMEOUT_MS = 5_000;
const MAX_MCP_VERSION_PROBE_TIMEOUT_MS = 5_000;
const MCP_STDIO_STDERR_LOG_MAX_CHARS = 4_000;
const MCP_STDIO_ERROR_MESSAGE_MAX_CHARS = 512;
/**
 * span → The upper limit of the number of temporary storage items for request id. Under normal circumstances, each item will be taken away at the end of the same tool call.
 * Only unclaimed ones (such as connection period requests) are left. A few dozen are enough, purely to prevent unbounded growth under long sessions.
 */
const MAX_TRACKED_SERVER_REQUEST_IDS = 64;

export interface CreateMcpAdapterOptions {
  clientName?: string;
  clientVersion?: string;
  connectionContext?: McpConnectionContext;
  env?: NodeJS.ProcessEnv;
  logger?: Logger;
  telemetry?: McpTelemetryTracker;
  mcpOAuth?: McpOAuthRuntimeOptions;
  network?: NetworkEgressEnvPolicy;
  /**
   * Desktop Electron Node fallback: When the host is injected, stdio MCP's node/npm/npx is missing when the user's PATH is missing.
   * Fallback to Electron with the npm package (docs/design/v2/mcp-node-fallback.md). By default, env is unchanged.
   */
  nodeFallback?: McpNodeFallbackProvider;
  /**
   * Official Server MCP authentication dependency. Fail closed when trustedOrigins is missing; authHeadersPort
   * It can be defaulted. At this time, each request will be downgraded anonymously and handed over to the server for authoritative judgment.
   */
  officialMcpAuth?: {
    authHeadersPort?: OfficialMcpAuthHeadersPort;
    trustedOrigins: OfficialMcpTrustedOriginRegistry;
    /**
     * Current PixCode API origin. The stdio form does not have `url` for verification, and the targetOrigin can only be given by the host.
     * - Plugins therefore cannot direct identity headers to other origins.
     * `resolvePixCodeApiOrigin` and trustedOrigins must have the same origin, otherwise the judgments on both sides will diverge.
     */
    resolvePixCodeApiOrigin?: () => string;
    workspaceIdentity?: string;
  };
  workingDirectory?: string;
  /**
   * The key of the workspace to which the session belongs, and the official MCP authorization header request is sent to the Host as its identity. Managed worktree session =
   * Project, not equal to workingDirectory (docs/git/worktree.md §9.3).
   */
  workspaceKey?: string;
  /** Only with this port can the elicitation capability be announced to the server; by default, the server's elicitation/create receives method not found. */
  elicitation?: McpElicitationPort;
  /** server → client notification (resource update/list change/tool ​​list change/log) outlet; by default, only debug is recorded. */
  notifications?: McpNotificationPort;
}

type McpClient = Client;
type McpTransport = StdioClientTransport | StreamableHTTPClientTransport | SSEClientTransport;
type AuthorizationCodeOAuthConfig = Extract<McpOAuthConfig, { type: "authorization_code" }>;

/**
 * The identity header load of stdio's official MCP is delivered with `_meta` of each outbound protocol message.
 *
 * It will be issued even if it fails (`ok: false` + enumeration reason); the stdio plug-in will not hit the official endpoint when it cannot get the end. HTTP path rule
 * The adapter initiates an unidentified tools/call, allowing the PixCode server to return an authoritative structured error. Give reason to stdio
 * The plug-in can make it change "Not logged in" and "No Coding Plan"
 * "Package" is presented to the user truthfully, rather than silently downgrading to an inexplicable failure.
 */
type OfficialMcpAuthMetaPayload =
  | { ok: true; headers: Record<string, string> }
  | { ok: false; reason: OfficialMcpAuthFailureReason };

/** Subscribed server → client notification method name (MCP specification). */
export const MCP_NOTIFICATION_TOOLS_LIST_CHANGED = "notifications/tools/list_changed";
export const MCP_NOTIFICATION_RESOURCES_UPDATED = "notifications/resources/updated";
export const MCP_NOTIFICATION_RESOURCES_LIST_CHANGED = "notifications/resources/list_changed";
export const MCP_NOTIFICATION_MESSAGE = "notifications/message";

interface McpServerRecord {
  client?: McpClient;
  abortController?: AbortController;
  connecting?: Promise<McpServerStatus>;
  config: McpServerConfig;
  status: McpServerStatus;
  tools: McpToolDescriptor[];
  /** Set after receiving tools/list_changed, and maintained until the background refresh is successful; if it fails, this task will be retried in a limited manner, and after exhaustion, it will be triggered again by subsequent notifications. */
  toolsStale?: boolean;
  /** Backstage tools/list refreshed single-flight;same record Only once at a time. */
  toolsRefresh?: Promise<void>;
  /** Only set after getting the successful tools/list; not set means "never got the list" and cannot be regarded as an empty list. */
  toolsVersion?: number;
  transport?: McpTransport;
  /** The current client has confirmed remote subscriptions and serial tasks with the same URI; subscription intentions are only in the registration table. */
  resourceSubscriptions?: Map<string, { subscribed: boolean | undefined; task?: Promise<boolean> }>;
}

/**
 * The origin of the new connection. The default is the first connection or explicit reconnection, allowing interactive authorization;
 * Recovering: The remote connection is accidentally disconnected or the built-in stdio process exits unexpectedly, the directory is retained, the background is limited to retry, and interactive authorization is not played;
 * oauthTrigger: If the tool call encounters an authorization error, first interactively authorize (step-up merge scope) and retain the directory.
 */
interface StartConnectionMode {
  recovering?: boolean;
  /** Only use persistent OAuth credentials to establish connections; do not automatically pop up the browser authorization page when the credentials are invalid. */
  nonInteractive?: boolean;
  oauthTrigger?: InteractiveAuthorizationTrigger;
  /**
   * Directory records are retained (authorization ends before completion, the server from builtin exceeds the restart limit) and execution access reconnection:
   * The table of contents is preserved and the tool does not leave the model view.
   */
  retainTools?: boolean;
}

/** resources/list item: Only standard fields (including _meta) are transparently transmitted, and runtime fields attached to the SDK are discarded. */
function pickResourceDescriptor(
  resource: unknown,
  includeUri = true,
): {
  uri?: string;
  name?: string;
  title?: string;
  description?: string;
  mimeType?: string;
  _meta?: Record<string, unknown>;
} {
  const item = isRecord(resource) ? resource : {};
  return {
    ...(includeUri ? { uri: typeof item.uri === "string" ? item.uri : "" } : {}),
    ...(typeof item.name === "string" ? { name: item.name } : {}),
    ...(typeof item.title === "string" ? { title: item.title } : {}),
    ...(typeof item.description === "string" ? { description: item.description } : {}),
    ...(typeof item.mimeType === "string" ? { mimeType: item.mimeType } : {}),
    ...(isRecord(item._meta) ? { _meta: item._meta } : {}),
  };
}

export function createMcpAdapter(options: CreateMcpAdapterOptions = {}): McpPort {
  return new NodeMcpAdapter(options);
}

export function createMcpAdapterConnectionPool(
  options: CreateMcpAdapterOptions = {},
): McpConnectionPool {
  return createMcpConnectionPool({
    logger: options.logger,
    telemetry: options.telemetry,
    createAdapter: ({ connectionContext, workingDirectory, workspaceKey }) =>
      createMcpAdapter({
        ...options,
        connectionContext,
        workingDirectory: workingDirectory ?? options.workingDirectory,
        ...(workspaceKey ? { workspaceKey } : {}),
      }),
  });
}

export {
  createMcpConnectionPool,
  type McpConnectionPool,
  type McpConnectionPoolOptions,
} from "./pool.js";
export {
  createMcpNodeFallbackProvider,
  type CreateMcpNodeFallbackProviderOptions,
  type McpNodeFallback,
  type McpNodeFallbackProvider,
} from "./node-fallback.js";
export {
  createMcpTelemetryTracker,
  resolvePluginName,
  type McpTelemetryTracker,
  type McpTrackedProcess,
} from "./telemetry.js";
export {
  createInMemoryMcpToolCatalog,
  type InMemoryMcpToolCatalogOptions,
} from "./tool-catalog-cache.js";

/** Whitelist of elicitation patterns (MCP form and compatible aliases). */
const SUPPORTED_ELICITATION_MODES = new Set(["form", "openai/form", "openaiForm"]);
function isSupportedElicitationMode(mode: unknown): boolean {
  return mode === undefined || (typeof mode === "string" && SUPPORTED_ELICITATION_MODES.has(mode));
}

class NodeMcpAdapter implements McpPort {
  private readonly adapterInstanceId = randomUUID();
  private readonly clientName: string;
  private readonly clientVersion: string;
  private readonly connectionContext?: McpConnectionContext;
  private readonly env?: NodeJS.ProcessEnv;
  private readonly logger?: Logger;
  private readonly mcpOAuth?: McpOAuthRuntimeOptions;
  private readonly network?: NetworkEgressEnvPolicy;
  private readonly nodeFallback?: McpNodeFallbackProvider;
  private readonly officialMcpAuth?: CreateMcpAdapterOptions["officialMcpAuth"];
  private readonly telemetry?: McpTelemetryTracker;
  private readonly connectionGenerations = new Map<string, number>();
  private credentialStore?: SharedPixCodeCredentialStore;
  /**
   * Temporary storage slot for official authentication failure classification. Cannot read from error object - version of SDK
   * negotiation will repackage OfficialMcpAuthError into a normal Error, and instanceof will be invalid;
   * Reverse interpretation based on the wrong text is also not allowed. Therefore, it is written at the throw point and cleared immediately after failConnection is retrieved.
   */
  private readonly lastOfficialAuthKind = new Map<string, OfficialMcpAuthFailureKind>();
  /**
   * span → server request id. Only the official MCP will write (the only place you can see the response header is the auth fetch
   * wrapper) for in-band failure (HTTP 200 + `isError`) to bring the id back to the tool result.
   *
   * Use span instead of traceId as key: traceId covers the entire top-level session, multiple calls to the same session
   * By sharing it, the association will be serialized; span is the granularity of a tool call.
   *
   * Bounded and on-the-fly: can't get matching spans (like initialize/tools/list, they don't have `_meta`)
   * Let the entries be squeezed out naturally, and never "take the latest" - that will paste the id of the last call to this failure.
   */
  private readonly serverRequestIdBySpan = new Map<string, string>();
  private readonly connectionDiagnosticByServer = new Map<
    string,
    Pick<McpServerStatus, "failureKind" | "serverRequestId">
  >();
  private readonly records = new Map<string, McpServerRecord>();
  /** The latest automatic restart time of the built-in stdio server; non-recovery connections are cleared. */
  private readonly builtinRestarts = new Map<string, number[]>();
  /** Authorization boundary waiter of waitForServer: awakened by onAuthorizationRequired when starting to switch to OAuth pending. */
  private readonly authorizationWaiters = new Map<string, Set<() => void>>();
  private readonly workingDirectory?: string;
  private readonly workspaceKey?: string;
  private readonly elicitation?: McpElicitationPort;
  private readonly notifications?: McpNotificationPort;
  /** Resource subscription registration table serverName → uri → subscriberKey; unique owner, connection layer count. */
  private readonly resourceSubscriptions = new McpResourceSubscriptionRegistry();
  /** The cumulative number of tools/list_changed, runtime will use this to determine whether re-registration is required. */
  /** Each time a server is successfully replaced, the tool list is incremented as McpServerToolSnapshot.toolsVersion. */
  private toolsVersionCounter = 0;
  private readonly snapshotListeners = new Set<() => void>();
  private snapshotNotificationPending = false;
  /** Late call errors after close() cannot initiate reconnection. */
  private closed = false;

  onSnapshotChanged(listener: () => void): () => void {
    this.snapshotListeners.add(listener);
    return () => {
      this.snapshotListeners.delete(listener);
    };
  }

  private notifySnapshot(): void {
    if (this.snapshotNotificationPending) return;
    this.snapshotNotificationPending = true;
    queueMicrotask(() => {
      this.snapshotNotificationPending = false;
      for (const listener of this.snapshotListeners) {
        // Fixing the error thrown by the previous listener will become an uncaught exception in the microtask (CLI exits with a fatal error),
        // The subsequent listener cannot receive the notification either. Distribution boundaries isolate each subscriber, and errors are recorded in error logs.
        try {
          listener();
        } catch (error) {
          this.logger?.error(
            "MCP snapshot listener failed",
            error instanceof Error ? error : new Error(String(error)),
            { event: "mcp.snapshot.listener_failed" },
          );
        }
      }
    });
  }

  /** A trace of tool calls currently being executed by each server; elicitations are thus attributed to sessions/tool ​​lines. */
  private readonly activeCallTraces = new Map<string, McpElicitationTrace>();

  constructor(options: CreateMcpAdapterOptions) {
    this.clientName = options.clientName ?? "pixcode";
    this.clientVersion = options.clientVersion ?? "0.0.0";
    this.connectionContext = options.connectionContext;
    this.env = options.env;
    this.logger = options.logger?.child({
      ...this.connectionContext,
      module: "adapters.mcp",
    });
    this.mcpOAuth = options.mcpOAuth;
    this.network = options.network;
    this.nodeFallback = options.nodeFallback;
    this.officialMcpAuth = options.officialMcpAuth;
    this.telemetry = options.telemetry;
    this.workingDirectory = options.workingDirectory;
    this.workspaceKey = options.workspaceKey;
    this.elicitation = options.elicitation;
    this.notifications = options.notifications;
  }

  async connectConfiguredServers(
    servers: Record<string, McpServerConfig>,
    options: McpConnectOptions = {},
  ): Promise<McpConnectionSnapshot> {
    const startedAt = Date.now();
    const serverNames = Object.keys(servers);
    this.logger?.info("MCP configured servers connection started", {
      event: "mcp.configured_servers.connect.started",
      serverCount: serverNames.length,
      serverNames,
      status: "started",
    });
    const configuredNames = new Set(Object.keys(servers));
    // First, remove the old records synchronously and register all new records. Do not allow the new configuration to read or cache the old directory.
    const disconnecting = Array.from(this.records.keys())
      .filter((name) => !configuredNames.has(name))
      .map((name) => this.disconnectServer(name));
    const connecting = Object.entries(servers).map(([name, config]) =>
      this.connectServer(name, config, options),
    );
    await Promise.all([...disconnecting, ...connecting]);

    const statuses = await this.status();
    const tools = await this.listTools();
    const statusCounts = Object.values(statuses).reduce<Record<string, number>>(
      (counts, status) => {
        counts[status.status] = (counts[status.status] ?? 0) + 1;
        return counts;
      },
      {},
    );
    this.logger?.info("MCP configured servers connection completed", {
      durationMs: Date.now() - startedAt,
      event: "mcp.configured_servers.connect.completed",
      serverCount: serverNames.length,
      status: "completed",
      statusCounts,
      toolCount: tools.length,
    });
    return {
      statuses,
      tools,
    };
  }

  async connectServer(
    name: string,
    config: McpServerConfig,
    options: McpConnectOptions = {},
  ): Promise<McpServerStatus> {
    const existing = this.records.get(name);
    // The same configuration only reuses the current record; records after explicit disconnection no longer represent this configuration and need to be reconnected.
    if (
      existing &&
      existing.status.status !== "disconnected" &&
      mcpConfigKey(existing.config) === mcpConfigKey(config)
    ) {
      return options.revalidate
        ? this.revalidateConnection(name, existing, options)
        : this.waitForSharedConnection(name, existing, options);
    }
    return this.startConnection(name, config, options);
  }

  private async startConnection(
    name: string,
    config: McpServerConfig,
    options: McpConnectOptions,
    mode: StartConnectionMode = {},
  ): Promise<McpServerStatus> {
    const { recovering = false, nonInteractive = false, oauthTrigger, retainTools = false } = mode;
    // Reason for repair: While close() is waiting for the old connection to be closed, new records can still be registered before repair; close then clears the records.
    // When the new connection is completed, no record can be read and a TypeError is thrown. After closing, the connection will no longer be started and records will not be registered.
    if (this.closed) return this.createStatus(config, "disconnected");
    // The announced directory will be retained during recovery, call period authorization, and reconnection after authorization failure to avoid the tool being misjudged as disappearing during the pending period.
    const keepTools = recovering || oauthTrigger !== undefined || retainTools;
    // Non-recovery connections such as configuration changes and explicit reconnections restart counting.
    if (!recovering) this.builtinRestarts.delete(name);
    const startedAt = Date.now();
    const timeoutMs = config.timeoutMs ?? DEFAULT_MCP_TIMEOUT_MS;
    const generation = this.nextConnectionGeneration(name);
    this.lastOfficialAuthKind.delete(name);
    this.connectionDiagnosticByServer.delete(name);
    this.logger?.info("MCP server connection started", {
      event: "mcp.server.connect.started",
      mcpServerName: name,
      status: "started",
      timeoutMs,
      transport: config.type,
    });
    const previous = this.records.get(name);

    if (config.enabled === false) {
      const status = this.createStatus(config, "disabled");
      this.records.set(name, { config, status, tools: [] });
      this.notifySnapshot();
      await this.closeRecord(name, previous);
      this.logger?.info("MCP server connection skipped", {
        durationMs: Date.now() - startedAt,
        event: "mcp.server.connect.skipped",
        mcpServerName: name,
        status: "completed",
        transport: config.type,
      });
      return status;
    }

    const abortController = new AbortController();
    const connectingStatus = this.createStatus(config, "connecting");
    const record: McpServerRecord = {
      abortController,
      config,
      status: keepTools
        ? this.createStatus(config, "connecting", { toolCount: previous?.tools.length })
        : connectingStatus,
      tools: keepTools ? (previous?.tools ?? []) : [],
      toolsVersion: keepTools ? previous?.toolsVersion : undefined,
    };
    // Reason for repair: In the past, await closed the old connection and then registered new records. During this gap, waitForServer could only see the old ones.
    // connected/failed records will report "ended" immediately. Now register the new connecting record synchronously, and then close the old record object.
    this.records.set(name, record);
    this.notifySnapshot();
    const connecting = (async () => {
      if (previous) await this.closeRecord(name, previous);
      let status = record.status;
      const attempts = recovering ? MCP_RECOVERY_ATTEMPTS : 1;
      for (let attempt = 0; attempt < attempts; attempt++) {
        if (attempt > 0)
          await waitForMcpRetry(
            MCP_RECOVERY_INITIAL_DELAY_MS * 2 ** (attempt - 1),
            abortController.signal,
          );
        if (abortController.signal.aborted || !this.isCurrentConnection(name, generation))
          return this.records.get(name)?.status ?? record.status;
        status = await this.openServerConnection({
          config,
          generation,
          name,
          interactive: !recovering && !nonInteractive,
          oauthAuthorizationTimeoutMs: options.oauthAuthorizationTimeoutMs,
          ...(attempt === 0 && oauthTrigger ? { oauthTrigger } : {}),
          abortController,
          timeoutMs,
          workingDirectory: options.workingDirectory ?? this.workingDirectory,
        });
        // End recovery when authorization is required: Interactive authorization will not be performed during the recovery period, and retry will not succeed.
        if (
          status.status === "connected" ||
          status.status === "disabled" ||
          status.status === "untrusted" ||
          status.failureKind === "official_origin_untrusted" ||
          status.failureKind === "oauth_authorization_failed"
        )
          break;
      }
      return status;
    })()
      .catch((error) => {
        if (abortController.signal.aborted || !this.isCurrentConnection(name, generation))
          return this.records.get(name)?.status ?? record.status;
        return this.failConnection({ name, config, generation, startedAt, error });
      })
      .then((status) => {
        // The end of the connection task is the only submitter that failed; failConnection was also submitted before repair, and the subscriber will receive two final states.
        if (this.isCurrentConnection(name, generation) && record.status.status !== "connected") {
          this.commitUnavailable(name, record, status);
        }
        return this.records.get(name)?.status ?? status;
      });
    record.connecting = connecting;
    // In the past `oauthAuthorizationTimeoutMs` (15 seconds of session) was regarded as the OAuth transaction lifetime,
    // After 15 seconds, the callback listener is closed together, and the real person has no time to complete the authorization in the browser (onsite evidence:
    // A successful authorization takes about 74 seconds). Now it is only used as **this caller's waiting budget**: to return the current
    // snapshot (including authorization URL), background connection and 300 seconds authorization transaction continue to survive.
    return await this.waitForSharedConnection(name, record, options);
  }

  private async revalidateConnection(
    name: string,
    record: McpServerRecord,
    options: McpConnectOptions,
  ): Promise<McpServerStatus> {
    const state = record.status.status;
    // Ongoing connections/recoveries/authorizations only report the current status, and repeated refreshes cannot replace existing tasks.
    if (state === "connecting" || state === "disabled" || state === "untrusted") {
      return record.status;
    }
    if (state === "connected") {
      // Detection has no side effects; caller cancellation only ends its own waiting, and the detection results are still processed by the failed entrance.
      const alive = await withTimeout(
        this.pingServer(name),
        undefined,
        "MCP server revalidation cancelled",
        options.signal,
      ).catch(() => undefined);
      if (alive !== false) return this.records.get(name)?.status ?? record.status;
    }
    const current = this.records.get(name);
    // Remote detection failure has been replaced by a recovery record from the failure entry: reporting the current status, not replacing the recovery, and not waiting for it to end.
    if (current !== record) return current?.status ?? record.status;
    return this.startConnection(name, record.config, { ...options, revalidate: false });
  }

  async disconnectServer(name: string): Promise<McpServerStatus | undefined> {
    const record = this.records.get(name);
    if (!record) return undefined;

    this.nextConnectionGeneration(name);
    const status = this.createStatus(record.config, "disconnected");
    this.records.set(name, {
      config: record.config,
      status,
      tools: [],
    });
    this.notifySnapshot();
    // Closing only operates on old record objects; late completion cannot overwrite subsequently established new connections.
    await this.closeRecord(name, record);
    return status;
  }

  async status(): Promise<Record<string, McpServerStatus>> {
    return Object.fromEntries(
      Object.entries(this.getToolSnapshot()).map(([name, record]) => [name, record.status]),
    );
  }

  // When the HTTP/SSE MCP service is stopped, onclose will not be dispatched (there is no resident stream to interrupt), and the record will stop for a long time.
  // connected; what is read when the settings page is refreshed is this old snapshot of "silent death". It looks like the refresh button does not take effect.
  // Ping is an MCP base protocol method that makes transport survivability explicit.
  async pingServer(name: string, options: { timeoutMs?: number } = {}): Promise<boolean> {
    const record = this.records.get(name);
    if (!record?.client || record.status.status !== "connected") {
      return false;
    }
    const timeoutMs = Math.min(
      options.timeoutMs ?? MCP_PING_TIMEOUT_MS,
      record.config.timeoutMs ?? DEFAULT_MCP_TIMEOUT_MS,
    );
    const generation = this.connectionGenerations.get(name) ?? 0;
    try {
      await record.client.ping({ timeout: timeoutMs });
      return true;
    } catch (error) {
      // The server returns a JSON-RPC error (for example, ping is not implemented), indicating that the connection itself is alive and cannot be disconnected based on this.
      if (isPeerAnsweredError(error)) {
        return true;
      }
      // Detection failure and transport disconnection share the same failure entry: remotely retain the pending directory and enter recovery, and stdio enters failed.
      // Before the fix, stdio only changed the status to disconnected, and neither closed the still running process nor released the final state.
      const { client, transport } = record;
      if (this.invalidateConnection(name, generation, client) && record.config.type === "stdio")
        void this.closeClientAndTransport(name, client, transport);
      this.logger?.warn("MCP server ping failed", {
        ...this.connectionContext,
        error: error instanceof Error ? error.message : String(error),
        event: "mcp.server.ping.failed",
        mcpServerName: name,
        status: "failed",
        transport: record.config.type,
      });
      return false;
    }
  }

  async listTools(): Promise<McpToolDescriptor[]> {
    // Read-only current snapshot: The dirty server is promoted by background refresh, and the caller cannot be held back by refresh backoff.
    return Object.values(this.getToolSnapshot()).flatMap((record) => record.tools ?? []);
  }

  getToolSnapshot(): Record<string, McpServerToolSnapshot> {
    const snapshot: Record<string, McpServerToolSnapshot> = {};
    for (const [name, record] of this.records) {
      // Read-only memory, no I/O initiated: The dirty server is refreshed by the list_changed notification, and the old list is still returned this time.
      // Unavailable records of retained catalogs (see retainsCatalog) snapshots are output as usual.
      const retainsTools =
        ["connected", "connecting"].includes(record.status.status) ||
        retainsCatalog(record.config, record.status);
      snapshot[name] = {
        status: { ...record.status },
        ...(record.toolsVersion === undefined || !retainsTools
          ? {}
          : { tools: [...record.tools], toolsVersion: String(record.toolsVersion) }),
      };
    }
    return snapshot;
  }

  async waitForServer(
    name: string,
    options: McpWaitForServerOptions,
  ): Promise<{ timedOut: boolean }> {
    options.signal?.throwIfAborted();
    // Reason for repair: MCP App also passes reconnect when it is opened. In the past, authorization failed and reconnection was initiated and interactive authorization was initiated; authorization was only linked to execution access.
    const connecting = options.reconnect
      ? (this.connectionTask(name) ??
        (options.reauthorize ? this.reconnectAfterAuthorizationFailure(name) : undefined))
      : this.records.get(name)?.connecting;
    const record = this.records.get(name);
    if (!connecting || record?.status.authorization) return { timedOut: false };
    const authorization = this.watchAuthorizationLink(name);
    try {
      // Reuse the same startup Promise; success, failure, or conversion to authorization pending all represent "the end of this wait", and the result is read by the caller from the snapshot.
      await withTimeout(
        Promise.race([
          connecting.then(
            () => undefined,
            () => undefined,
          ),
          authorization.published,
        ]),
        options.timeoutMs,
        `MCP server ${name} startup wait timed out after ${options.timeoutMs}ms`,
        options.signal,
      );
      return { timedOut: false };
    } catch (error) {
      if (error instanceof McpTimeoutError) return { timedOut: true };
      throw error;
    } finally {
      authorization.dispose();
    }
  }

  /** The wait ends when the authorization link is released; only the waiter is registered, and the authorization or shared connection is not canceled. */
  private watchAuthorizationLink(name: string): { published: Promise<void>; dispose(): void } {
    const published = Promise.withResolvers<void>();
    const waiters = this.authorizationWaiters.get(name) ?? new Set<() => void>();
    this.authorizationWaiters.set(name, waiters);
    waiters.add(published.resolve);
    return {
      published: published.promise,
      dispose: () => {
        waiters.delete(published.resolve);
        if (waiters.size === 0 && this.authorizationWaiters.get(name) === waiters) {
          this.authorizationWaiters.delete(name);
        }
      },
    };
  }

  /**
   * Records of authorization that ended before completion (expiration, failure) are retained in the directory; when performing access, reconnect as a normal connection, and rely on record.connecting for solo flights.
   * Before the repair, there was no reconnection entry in this state, and the server was permanently stuck at needs-auth. During this period, if authorization has been completed elsewhere, use the latest credentials to connect directly;
   * If authorization is still required, interactive authorization is initiated, and the wait ends immediately after the link is released. It is only triggered when performing admission (reauthorize). It is not triggered when the MCP App is opened.
   */
  private reconnectAfterAuthorizationFailure(name: string): Promise<McpServerStatus> | undefined {
    const record = this.records.get(name);
    if (
      !record ||
      record.connecting ||
      record.status.failureKind !== "oauth_authorization_failed" ||
      record.toolsVersion === undefined
    )
      return undefined;
    return this.startConnection(name, record.config, {}, { retainTools: true });
  }

  /**
   * Synchronously check the server that has completed OAuth authorization or is completing the connection establishment:
   * - After the settings page/sibling session completes OAuth authorization, the original session may stay in `connecting` (waiting on callback/follower) or `oauth_authorization_failed`;
   * - Call this method before the round starts, and only wait for a short time or trigger a non-interactive reconnection for servers whose "credentials have been placed" or "connection is being established without interactive blocking", so that the new tool can enter the model view before the snapshot is frozen.
   */
  async refreshAuthorizedServers(
    options: { timeoutMs?: number; signal?: AbortSignal } = {},
  ): Promise<void> {
    if (this.closed) return;
    options.signal?.throwIfAborted();
    const timeoutMs = options.timeoutMs ?? 5_000;
    const tasks: Array<Promise<unknown>> = [];

    for (const [name, record] of this.records) {
      if (
        record.config.enabled === false ||
        record.status.status === "disabled" ||
        record.status.status === "untrusted"
      ) {
        continue;
      }

      if (record.status.status === "connecting" && record.connecting) {
        if (!record.status.authorization) {
          tasks.push(
            withTimeout(
              record.connecting.catch(() => undefined),
              timeoutMs,
              `MCP server ${name} connection wait timed out`,
              options.signal,
            ).catch((error) => {
              if (error instanceof McpTimeoutError) return undefined;
              throw error;
            }),
          );
          continue;
        }
        if (record.config.type !== "stdio" && !isOfficialAuthConfig(record.config)) {
          const serverConfig = record.config;
          const pendingConnect = record.connecting;
          tasks.push(
            (async () => {
              if (!(await this.hasPublishedOAuthCredentials(name, serverConfig))) return;
              // Based on the placement: shorten the cross-lease competition and wait for the completion of the final connection establishment; the timeout does not block the round.
              await withTimeout(
                pendingConnect.catch(() => undefined),
                timeoutMs,
                `MCP server ${name} authorized connection wait timed out`,
                options.signal,
              ).catch((error) => {
                if (error instanceof McpTimeoutError) return undefined;
                throw error;
              });
            })(),
          );
        }
        continue;
      }

      if (
        !record.connecting &&
        record.config.type !== "stdio" &&
        !isOfficialAuthConfig(record.config) &&
        ((record.status.status === "failed" &&
          record.status.failureKind === "oauth_authorization_failed") ||
          record.status.status === "disconnected")
      ) {
        const serverConfig = record.config;
        tasks.push(
          (async () => {
            if (!(await this.hasPublishedOAuthCredentials(name, serverConfig))) return;
            await this.startConnection(
              name,
              serverConfig,
              { oauthAuthorizationTimeoutMs: timeoutMs, signal: options.signal },
              { retainTools: true, nonInteractive: true },
            ).catch(() => undefined);
          })(),
        );
      }
    }

    if (tasks.length > 0) {
      await Promise.all(tasks);
    }
  }

  private async hasPublishedOAuthCredentials(
    serverName: string,
    config: Extract<McpServerConfig, { type: "http" | "sse" }>,
  ): Promise<boolean> {
    const oauthConfig = resolveAuthorizationCodeOAuthConfig(config);
    if (!oauthConfig) return false;
    try {
      const keyPrefix = createCredentialKeyPrefix(serverName, config.url, oauthConfig);
      const pair = await loadCredentialPair(this.resolveCredentialStore(), keyPrefix);
      return Boolean(pair?.tokens?.access_token);
    } catch {
      return false;
    }
  }

  private refreshTools(name: string): Promise<void> {
    const record = this.records.get(name);
    if (!record) return Promise.resolve();
    if (!record.toolsStale || record.status.status !== "connected") return Promise.resolve();
    record.toolsRefresh ??= Promise.resolve().then(() => this.runToolsRefresh(name, record));
    return record.toolsRefresh;
  }

  private async runToolsRefresh(name: string, record: McpServerRecord): Promise<void> {
    // If list_changed is received again during the refresh period, it will be reset and the cycle will be pulled again to ensure that the last notification is not lost.
    // The exit of the dirty loop and the cleaning task slot must be synchronized to avoid the loss of new notifications before Promise finally.
    try {
      let failures = 0;
      while (record.toolsStale) {
        const client = record.client;
        if (!client || this.records.get(name) !== record || record.status.status !== "connected") {
          return;
        }
        record.toolsStale = false;
        const timeoutMs = record.config.timeoutMs ?? DEFAULT_MCP_TIMEOUT_MS;
        try {
          const listed = await withTimeout(
            client.listTools(),
            timeoutMs,
            `MCP server ${name} tool listing timed out after ${timeoutMs}ms`,
          );
          const tools = listed.tools.map((tool) =>
            normalizeMcpToolDescriptor(
              name,
              tool,
              record.config.timeoutMs,
              record.config.type === "http" &&
                record.config.auth?.type === PIXCODE_OFFICIAL_MCP_AUTH_TYPE,
              record.config.alwaysLoad,
            ),
          );
          if (!this.commitConnected(name, record, client, tools, record.status)) return;
          failures = 0;
          this.logger?.info("MCP tool list refreshed after list_changed", {
            event: "mcp.tools.refreshed",
            mcpServerName: name,
            toolCount: record.tools.length,
          });
        } catch (error) {
          // Leaving only dirty will cause the one-time notification to be permanently lost; there are limited retries by the connection owner, and the read snapshot is still a pure read.
          record.toolsStale = true;
          this.logger?.warn("MCP tool list refresh failed", {
            event: "mcp.tools.refresh_failed",
            mcpServerName: name,
            error: error instanceof Error ? error.message : String(error),
          });
          if (
            ++failures >= MCP_TOOLS_REFRESH_ATTEMPTS ||
            this.records.get(name) !== record ||
            record.abortController?.signal.aborted
          )
            return;
          try {
            await waitForMcpRetry(
              MCP_TOOLS_REFRESH_INITIAL_DELAY_MS * 2 ** (failures - 1),
              record.abortController?.signal,
            );
          } catch {
            return;
          } // After the connection is closed or replaced, the retry task is canceled with the owner.
        }
      }
    } finally {
      record.toolsRefresh = undefined;
    }
  }

  /** `resources/list`, transparent transmission of paging cursor. */
  async listResources(
    request: McpListResourcesRequest,
    options: McpCallToolOptions = {},
  ): Promise<McpListResourcesResult> {
    const { record, deadline, timeoutMessage } = await this.resolveForResourceRequest(
      request.serverName,
      "resources/list",
      options,
    );
    const result = await record.client.listResources(
      request.cursor ? { cursor: request.cursor } : {},
      { signal: options.signal, timeout: remainingMcpDeadlineMs(deadline, timeoutMessage) },
    );
    return {
      resources: (result.resources ?? []).map((resource) => {
        const { uri, ...rest } = pickResourceDescriptor(resource);
        return { uri: uri ?? "", ...rest };
      }),
      ...(typeof result.nextCursor === "string" ? { nextCursor: result.nextCursor } : {}),
    };
  }

  async listResourceTemplates(
    request: McpListResourcesRequest,
    options: McpCallToolOptions = {},
  ): Promise<McpListResourceTemplatesResult> {
    const { record, deadline, timeoutMessage } = await this.resolveForResourceRequest(
      request.serverName,
      "resources/templates/list",
      options,
    );
    const result = await record.client.listResourceTemplates(
      request.cursor ? { cursor: request.cursor } : {},
      { signal: options.signal, timeout: remainingMcpDeadlineMs(deadline, timeoutMessage) },
    );
    return {
      resourceTemplates: (result.resourceTemplates ?? []).map((template) => {
        const item = template as Record<string, unknown>;
        return {
          uriTemplate: typeof item.uriTemplate === "string" ? item.uriTemplate : "",
          ...pickResourceDescriptor(item, false),
        };
      }),
      ...(typeof result.nextCursor === "string" ? { nextCursor: result.nextCursor } : {}),
    };
  }

  /**
   * Subscriptions counted by (serverName, uri). When the same connection is shared by multiple sessions, it is only subscribed to the server once;
   * The server has not declared resources.subscribe capability → McpResourceSubscribeUnsupportedError.
   */
  async subscribeResource(
    request: McpResourceSubscriptionRequest,
    options: McpCallToolOptions = {},
  ): Promise<void> {
    options.signal?.throwIfAborted();
    const registration = this.resourceSubscriptions.begin(
      request.serverName,
      request.uri,
      request.subscriberKey,
    );
    try {
      const { record, deadline, timeoutMessage } = await this.resolveForResourceRequest(
        request.serverName,
        "resources/subscribe",
        options,
      );
      if (!record.client.getServerCapabilities()?.resources?.subscribe) {
        throw new McpResourceSubscribeUnsupportedError(request.serverName);
      }
      await waitWithinMcpDeadline(
        this.syncResourceSubscription(request.serverName, record, request.uri),
        deadline,
        timeoutMessage,
        options.signal,
      );
      options.signal?.throwIfAborted();
      registration.commit();
    } catch (error) {
      // A single cancellation cannot delete successful or pending registrations with the same key; it only converges the remote side effects when zeroing.
      if (registration.release()) {
        void this.unsubscribeOnServer(request.serverName, request.uri, {});
      }
      throw error;
    }
    this.logger?.info("MCP resource subscribed", {
      event: "mcp.resource.subscribe",
      mcpServerName: request.serverName,
      uri: request.uri,
      status: "completed",
    });
  }

  async unsubscribeResource(
    request: McpResourceSubscriptionRequest,
    options: McpCallToolOptions = {},
  ): Promise<void> {
    const removed = this.resourceSubscriptions.remove(
      request.serverName,
      request.uri,
      request.subscriberKey,
    );
    if (!removed?.last) return;
    await this.unsubscribeOnServer(request.serverName, request.uri, options);
  }

  async unsubscribeResourcesBySubscriber(subscriberKeyPrefix: string): Promise<number> {
    const released = this.resourceSubscriptions.removeByPrefix(subscriberKeyPrefix);
    for (const { serverName, uri } of released) {
      await this.unsubscribeOnServer(serverName, uri, {});
    }
    return released.length;
  }

  /** Registry snapshot (test/diagnostics): serverName → uri → number of subscribers. */
  resourceSubscriptionCounts(): Record<string, Record<string, number>> {
    return this.resourceSubscriptions.counts();
  }

  private async unsubscribeOnServer(
    serverName: string,
    uri: string,
    options: McpCallToolOptions,
  ): Promise<void> {
    const record = this.records.get(serverName);
    if (!record?.client || record.status.status !== "connected") return;
    try {
      const sent = await waitWithinMcpDeadline(
        this.syncResourceSubscription(serverName, record, uri),
        createMcpDeadline(options.timeoutMs ?? record.config.timeoutMs ?? DEFAULT_MCP_TIMEOUT_MS),
        `MCP resources/unsubscribe ${serverName} timed out`,
        options.signal,
      );
      // No RPC is sent when the remote end has no subscription; before the repair, this situation also recorded "unsubscription completed", and the log did not match the actual request.
      if (!sent) return;
      this.logger?.info("MCP resource unsubscribed", {
        event: "mcp.resource.unsubscribe",
        mcpServerName: serverName,
        uri,
        status: "completed",
      });
    } catch (error) {
      // If unsubscription fails, only logs will be recorded: the registration table has been cleared, and multiple notifications sent by the server will be discarded because there are no subscribers.
      this.logger?.warn("MCP resource unsubscribe failed", {
        event: "mcp.resource.unsubscribe",
        mcpServerName: serverName,
        uri,
        error: error instanceof Error ? error.message : String(error),
        status: "failed",
      });
    }
  }

  /** Remote side effects with the same URI are completed in order; the registry is read when sending. Returns whether a subscription/unsubscription request is actually issued this time. */
  private syncResourceSubscription(
    serverName: string,
    record: McpServerRecord,
    uri: string,
  ): Promise<boolean> {
    const client = record.client;
    const states = (record.resourceSubscriptions ??= new Map());
    const state: { subscribed: boolean | undefined; task?: Promise<boolean> } = states.get(uri) ?? {
      subscribed: false,
    };
    states.set(uri, state);
    // Errors from the previous request are handled by its caller or recovery portal; subsequent intents still need to be given a chance to converge.
    const task = (state.task ?? Promise.resolve())
      .catch(() => {})
      .then(async () => {
        if (
          this.records.get(serverName) !== record ||
          !client ||
          record.client !== client ||
          record.status.status !== "connected"
        )
          throw new SdkError(SdkErrorCode.ConnectionClosed, "Connection closed");
        record.abortController?.signal.throwIfAborted();
        const subscribed = this.resourceSubscriptions.subscribers(serverName, uri).length > 0;
        if (subscribed === state.subscribed) return false;
        const options = {
          signal: record.abortController?.signal,
          timeout: record.config.timeoutMs ?? DEFAULT_MCP_TIMEOUT_MS,
        };
        try {
          if (subscribed) await client.subscribeResource({ uri }, options);
          else await client.unsubscribeResource({ uri }, options);
          state.subscribed = subscribed;
          return true;
        } catch (error) {
          // The remote status remains unchanged when the server explicitly rejects the request; other failures do not prove that the remote end has not been executed, and the next application must be reconfirmed.
          // The rejection before repair is also set as unknown, and then one more meaningless unsubscription will be sent.
          if (!isPeerAnsweredError(error)) state.subscribed = undefined;
          throw error;
        }
      })
      .finally(() => {
        if (state.task !== task) return;
        state.task = undefined;
        if (state.subscribed === false) states.delete(uri);
      });
    state.task = task;
    return task;
  }

  private async resolveForResourceRequest(
    serverName: string,
    operation: string,
    options: McpCallToolOptions,
  ): Promise<{
    record: McpServerRecord & { client: McpClient };
    deadline: McpDeadline;
    timeoutMessage: string;
  }> {
    const timeoutMs =
      options.timeoutMs ?? this.records.get(serverName)?.config.timeoutMs ?? DEFAULT_MCP_TIMEOUT_MS;
    const deadline = createMcpDeadline(timeoutMs);
    const timeoutMessage = `MCP ${operation} ${serverName} timed out after ${timeoutMs}ms`;
    const record = await this.resolveConnectedRecord(
      serverName,
      deadline,
      timeoutMessage,
      options.signal,
    );
    return { record, deadline, timeoutMessage };
  }

  /**
   * server proactively notifies. The subscription notification attaches the currently registered subscriberKey (the host splits it by session accordingly);
   * tools/list_changed marks the server as dirty and refreshes the server in the background; if there is no port, the SDK discards it by default.
   */
  private installNotificationHandlers(client: McpClient, serverName: string): void {
    const setNotificationHandler = (client as unknown as { setNotificationHandler?: unknown })
      .setNotificationHandler;
    if (typeof setNotificationHandler !== "function") return;
    // SDK 2.x: The first parameter is the notification method name (the spec method uses a string directly), and schema is the optional second parameter.
    const typed = client as unknown as {
      setNotificationHandler(method: string, handler: (notification: unknown) => void): void;
    };
    typed.setNotificationHandler(MCP_NOTIFICATION_TOOLS_LIST_CHANGED, () => {
      const record = this.records.get(serverName);
      // Check source by client identity: Late notifications for replaced old connections cannot mark new connections with the same name as dirty.
      if (!record || record.client !== client) return;
      record.toolsStale = true;
      // Each server refreshes in the background independently and will be used the next time a normal request is made to read the snapshot.
      void this.refreshTools(serverName);
      this.notifications?.onNotification({ kind: "toolListChanged", serverName });
    });
    typed.setNotificationHandler(MCP_NOTIFICATION_RESOURCES_UPDATED, (notification) => {
      const uri = (notification as { params?: { uri?: unknown } }).params?.uri;
      if (typeof uri !== "string") return;
      this.notifications?.onNotification({
        kind: "resourceUpdated",
        serverName,
        uri,
        subscribers: this.resourceSubscriptions.subscribers(serverName, uri),
      });
    });
    typed.setNotificationHandler(MCP_NOTIFICATION_RESOURCES_LIST_CHANGED, () => {
      this.notifications?.onNotification({
        kind: "resourceListChanged",
        serverName,
        subscribers: this.resourceSubscriptions.allSubscribers(serverName),
      });
    });
    typed.setNotificationHandler(MCP_NOTIFICATION_MESSAGE, (notification) => {
      const params = (notification as { params?: Record<string, unknown> }).params ?? {};
      this.notifications?.onNotification({
        kind: "loggingMessage",
        serverName,
        level: typeof params.level === "string" ? params.level : "info",
        ...(typeof params.logger === "string" ? { logger: params.logger } : {}),
        data: params.data,
      });
    });
  }

  async callTool(
    request: McpCallToolRequest,
    options: McpCallToolOptions = {},
  ): Promise<McpToolCallResult> {
    const timeoutMs =
      options.timeoutMs ??
      this.records.get(request.serverName)?.config.timeoutMs ??
      DEFAULT_MCP_TIMEOUT_MS;
    const deadline = createMcpDeadline(timeoutMs);
    const timeoutMessage = `MCP tool ${request.serverName}/${request.toolName} timed out after ${timeoutMs}ms`;
    if (options.appConnection) {
      // MCP App can only be executed on the connection when it is opened: it is rejected after the generation change, does not retry, and does not perform authorization recovery during the call.
      const snapshot = this.appConnectionSnapshot(request.serverName);
      const current = this.records.get(request.serverName);
      if (
        !snapshot ||
        snapshot.identity !== options.appConnection.identity ||
        snapshot.generation !== options.appConnection.generation ||
        !current?.client
      )
        throw new Error("MCP App connection changed");
      options.signal?.throwIfAborted();
      return await this.callToolOnClient(
        current.client,
        request,
        remainingMcpDeadlineMs(deadline, timeoutMessage),
        options.signal,
        options.onProgress,
      );
    }

    // Model calls are late bound to the current client: new connections after reconnection with the same configuration are directly available, and the connection identity is not fixed.
    const record = await this.resolveConnectedRecord(
      request.serverName,
      deadline,
      timeoutMessage,
      options.signal,
    );
    // Only the 404 of a session allocated at the beginning of the call indicates that the session has expired; the 404 of the stateless server is a common error.
    const hadSessionId =
      record.transport instanceof StreamableHTTPClientTransport &&
      record.transport.sessionId !== undefined;
    try {
      return await this.callToolOnClient(
        record.client,
        request,
        remainingMcpDeadlineMs(deadline, timeoutMessage),
        options.signal,
        options.onProgress,
      );
    } catch (error) {
      const trigger =
        record.config.type !== "stdio" && resolveAuthorizationCodeOAuthConfig(record.config)
          ? classifyInteractiveAuthorizationTrigger(error)
          : undefined;
      if (!trigger && !isRetryableCallError(error, { type: record.config.type, hadSessionId }))
        throw error;
      const revived = await this.reconnectForRetry({
        name: request.serverName,
        record,
        toolName: request.toolName,
        deadline,
        timeoutMessage,
        options,
        ...(trigger ? { trigger } : {}),
      });
      if (!revived) throw error;
      return await this.callToolOnClient(
        revived.client,
        request,
        remainingMcpDeadlineMs(deadline, timeoutMessage),
        options.signal,
        options.onProgress,
      );
    }
  }

  /**
   * The only entrance before retrying the tool call: initiate a reconnection when your own record is still the current record (authorization error calls expired authorization),
   * again `min(Reconnection wait limit, remaining budget)` Waiting for the current connection task. Session expired, not sent, and authorization expired before repairing
   * Each has a recovery path and its own target check; now we just check whether the connection still belongs to this call:
   * The adapter is not closed, the configuration keys are the same, it is connected, the tool still exists, and the lease holder allows it.
   */
  private async reconnectForRetry(input: {
    name: string;
    record: McpServerRecord & { client: McpClient };
    toolName: string;
    deadline: McpDeadline;
    timeoutMessage: string;
    options: McpCallToolOptions;
    trigger?: InteractiveAuthorizationTrigger;
  }): Promise<(McpServerRecord & { client: McpClient }) | undefined> {
    const { name, record, options } = input;
    if (this.closed) return undefined;
    if (this.records.get(name) === record && record.status.status === "connected") {
      if (input.trigger) {
        this.logger?.warn("MCP tool call requires OAuth authorization", {
          event: "mcp.oauth.tool_call.authorization_required",
          mcpServerName: name,
          oauthTriggerReason: input.trigger.reason,
          status: "started",
          toolName: input.toolName,
        });
        void this.startConnection(name, record.config, {}, { oauthTrigger: input.trigger });
      } else {
        // Onerror will not be triggered when the server returns that the connection is closed; this will invalidate the current connection.
        this.invalidateConnection(name, this.connectionGenerations.get(name) ?? 0, record.client);
      }
    }
    const pending = this.records.get(name);
    // No more waiting when the authorization link has been published: the call ends with the original error, the result is overwritten by core according to needs-auth status, and authorization continues in the background.
    if (pending?.connecting && !pending.status.authorization) {
      const capAt = Date.now() + MCP_RECONNECT_WAIT_MS;
      const authorization = this.watchAuthorizationLink(name);
      try {
        await waitWithinMcpDeadline(
          // Reason for repair: The call period authorization has to wait for the user to operate in the browser. Before the repair, the call waited for 30 seconds before ending with tool timeout.
          // The model does not know that user authorization is required. The wait ends when the link is posted.
          Promise.race([pending.connecting.then(() => undefined), authorization.published]),
          { ...input.deadline, expiresAt: Math.min(input.deadline.expiresAt, capAt) },
          input.timeoutMessage,
          options.signal,
        );
      } catch (error) {
        // Reason for repair: "Tool timeout" was reported before repairing when the reconnection waiting limit reached first, and the model mistakenly thought that the tool itself had timed out; the original error was returned.
        // The budget for calling itself expires first or the tool times out.
        if (!(error instanceof McpTimeoutError) || capAt >= input.deadline.expiresAt) throw error;
        return undefined;
      } finally {
        authorization.dispose();
      }
    }
    options.signal?.throwIfAborted();
    const current = this.records.get(name);
    if (
      this.closed ||
      !current?.client ||
      current.status.status !== "connected" ||
      mcpConfigKey(current.config) !== mcpConfigKey(record.config) ||
      !current.tools.some((tool) => tool.toolName === input.toolName) ||
      options.retryAllowed?.() === false
    )
      return undefined;
    return current as McpServerRecord & { client: McpClient };
  }

  /**
   * The `ui://` resource of the plugin UI is read. Shares the connection waiting/disconnection reconnection skeleton (resolveConnectedRecord) with callTool,
   * Ensure to follow the same connection and OAuth recovery path; do not perform tool-level OAuth secondary recovery - resource reading failure will bubble up directly.
   * Fallback from UI to normal cards.
   */
  async readResource(
    request: McpReadResourceRequest,
    options: McpCallToolOptions = {},
  ): Promise<McpReadResourceResult> {
    const timeoutMs =
      options.timeoutMs ??
      this.records.get(request.serverName)?.config.timeoutMs ??
      DEFAULT_MCP_TIMEOUT_MS;
    const deadline = createMcpDeadline(timeoutMs);
    const timeoutMessage = `MCP resource ${request.serverName} ${request.uri} timed out after ${timeoutMs}ms`;
    const record = await this.resolveConnectedRecord(
      request.serverName,
      deadline,
      timeoutMessage,
      options.signal,
    );
    const result = await record.client.readResource(
      { uri: request.uri },
      { signal: options.signal, timeout: remainingMcpDeadlineMs(deadline, timeoutMessage) },
    );
    return {
      contents: (result.contents ?? []).map((content) => {
        const item = content as Record<string, unknown>;
        return {
          uri: typeof item.uri === "string" ? item.uri : request.uri,
          ...(typeof item.mimeType === "string" ? { mimeType: item.mimeType } : {}),
          ...(typeof item.text === "string" ? { text: item.text } : {}),
          ...(typeof item.blob === "string" ? { blob: item.blob } : {}),
          ...(isRecord(item._meta) ? { _meta: item._meta } : {}),
        };
      }),
    };
  }

  /**
   * callTool / readResource shared: waiting for the shared connecting task, reconnecting the disconnected record once,
   * Returns the record at connected. It is extracted to allow resource reading and tool invocation to take exactly the same recovery path.
   */
  private async resolveConnectedRecord(
    serverName: string,
    deadline: McpDeadline,
    timeoutMessage: string,
    signal: AbortSignal | undefined,
  ): Promise<McpServerRecord & { client: McpClient }> {
    const pending = this.connectionTask(serverName);
    if (pending) {
      // Waiting only limits the budget of this caller. The connection task is held by the record and the connection of other leases cannot be canceled.
      await waitWithinMcpDeadline(
        pending.then(() => undefined),
        deadline,
        timeoutMessage,
        signal,
      );
    }

    const record = this.records.get(serverName);
    if (!record?.client || record.status.status !== "connected") {
      throw new Error(`MCP server is not connected: ${serverName}`);
    }
    return record as McpServerRecord & { client: McpClient };
  }

  /** The diagnosis during the connection period is saved as server; the tool call request id continues to be isolated as span. */
  private rememberServerResponse(
    serverName: string,
    response: OfficialMcpServerResponseInfo,
  ): void {
    if (
      !response.spanId &&
      response.rpcMethod !== "tools/call" &&
      this.records.get(serverName)?.status.status === "connecting"
    ) {
      if (response.failureKind) {
        this.connectionDiagnosticByServer.set(serverName, {
          failureKind: response.failureKind,
          ...(response.serverRequestId ? { serverRequestId: response.serverRequestId } : {}),
        });
      }
      return;
    }
    if (!response.spanId) return;
    if (!response.serverRequestId) return;
    // A 401 retry will generate two responses for the same span, and the last one will be overwritten - leaving only the last one, which is the one that was reported.
    this.serverRequestIdBySpan.set(response.spanId, response.serverRequestId);
    while (this.serverRequestIdBySpan.size > MAX_TRACKED_SERVER_REQUEST_IDS) {
      const oldest = this.serverRequestIdBySpan.keys().next();
      if (oldest.done) break;
      this.serverRequestIdBySpan.delete(oldest.value);
    }
  }

  /** Get and clear the request id of the span. If it cannot be obtained, undefined will be returned, and no guessing will be made. */
  private takeServerRequestId(spanId: string | undefined): string | undefined {
    if (!spanId) return undefined;
    const requestId = this.serverRequestIdBySpan.get(spanId);
    if (requestId !== undefined) this.serverRequestIdBySpan.delete(spanId);
    return requestId;
  }

  /**
   * Parse the identity header of stdio's official MCP outbound protocol message.
   * Returning undefined means "not an official stdio server" - at this time, the key must not appear in `_meta`, otherwise it will be equal to
   * The identity header is broadcast to any third-party plugins.
   */
  private async resolveOfficialStdioAuthMeta(
    serverName: string,
    config: McpServerConfig,
    signal: AbortSignal | undefined,
  ): Promise<OfficialMcpAuthMetaPayload | undefined> {
    if (config.type !== "stdio" || !isOfficialAuthConfig(config) || !config.official) {
      return undefined;
    }
    const official = config.official;
    const authHeadersPort = this.officialMcpAuth?.authHeadersPort;
    const trustedOrigins = this.officialMcpAuth?.trustedOrigins;
    const resolvePixCodeApiOrigin = this.officialMcpAuth?.resolvePixCodeApiOrigin;
    const logBase = {
      event: "mcp.official_auth.stdio_meta",
      mcpKey: official.mcpKey,
      mcpServerName: serverName,
      module: "adapters.mcp",
    };
    const fail = (reason: OfficialMcpAuthFailureReason): OfficialMcpAuthMetaPayload => {
      // Deliberately not writing lastOfficialAuthKind: that map is only read by failConnection and is used to report **connection failure**
      // Tag categories. The missing identity header of stdio will not cause the connection to fail. It will be kept until the server is used.
      // When the connection is actually disconnected due to other reasons (the death of the child process, etc.), it is recorded in the log as the reason for the disconnection, which is misleading.
      // The observability of this path is borne by the following own event + reason sent to the plug-in.
      this.logger?.warn("Official MCP stdio auth headers unavailable", {
        ...logBase,
        reason,
        status: "failed",
      });
      return { ok: false, reason };
    };

    // The standalone CLI does not have a host auth port. Do not omit this key silently: the plug-in cannot distinguish between "host not supported" and
    // "The host supports it but I am not logged in", only explicit reason can give the correct user prompt.
    if (!authHeadersPort || !trustedOrigins || !resolvePixCodeApiOrigin) {
      return fail("official_auth_unavailable");
    }

    // stdio does not have a url, and the origin is given by the host rather than declared by the plugin. isTrusted here degenerates into a true assertion, but still needs to be called:
    // It also verifies https, rejects URLs with username/password, and leaves the dev loopback switch in effect.
    //
    // These two steps were originally called naked. Origin resolution depends on settings/runtime environment, isTrusted is
    // Injected implementations, both may throw. Exception naked bubbling will bypass the entire failure classification: the plugin does not receive `{ok:false, reason}`,
    // And reason is a contract across adapter / host / UI (deciding the prompt copy and whether to retry). Therefore, the unified mapping is
    // official_auth_unavailable——The host side cannot resolve the trusted origin, which means "official authentication is not available" for the plug-in.
    // The error text is only entered into the log and will never be involved in process judgment.
    let targetOrigin: string;
    let trust: Awaited<ReturnType<OfficialMcpTrustedOriginRegistry["isTrusted"]>>;
    try {
      targetOrigin = resolvePixCodeApiOrigin();
      trust = await trustedOrigins.isTrusted({
        mcpKey: official.mcpKey,
        origin: targetOrigin,
        pluginId: official.pluginId,
      });
    } catch (error) {
      this.logger?.warn("Official MCP stdio origin resolution failed", {
        ...logBase,
        error: error instanceof Error ? error.message : String(error),
        errorName: error instanceof Error ? error.name : "unknown",
        pluginId: official.pluginId,
      });
      return fail("official_auth_unavailable");
    }
    if (!trust.trusted) {
      this.logger?.warn("Official MCP stdio origin is not trusted", {
        ...logBase,
        detail: trust.detail ?? "unknown",
        pluginId: official.pluginId,
        targetOrigin,
      });
      return fail("official_mcp_origin_untrusted");
    }

    const resolved = await authHeadersPort.resolveHeaders({
      mcpKey: official.mcpKey,
      pluginId: official.pluginId,
      targetOrigin,
      ...(this.officialMcpAuth?.workspaceIdentity
        ? { workspaceIdentity: this.officialMcpAuth.workspaceIdentity }
        : {}),
      ...(this.workingDirectory ? { workspacePath: this.workingDirectory } : {}),
      ...(this.workspaceKey ? { workspaceKey: this.workspaceKey } : {}),
      ...(signal ? { signal } : {}),
    });
    if (!resolved.ok) return fail(resolved.reason);

    // Only the header name and package dimensions are recorded, never the header value - the log retention period is not controlled.
    this.logger?.debug("Official MCP stdio auth headers attached", {
      ...logBase,
      identityHeaderNames: Object.keys(resolved.headers)
        .map((name) => name.toLowerCase())
        .sort(),
      ...(resolved.headers["Account-Target-Type"]
        ? { identityTargetType: resolved.headers["Account-Target-Type"] }
        : {}),
      status: "completed",
    });
    return { ok: true, headers: resolved.headers };
  }

  /** Server active elicitation/create: The session belonging to the current tool call of the server is handed over to the host query port. */
  private installElicitationHandler(client: McpClient, serverName: string): void {
    const port = this.elicitation;
    const setRequestHandler = (client as unknown as { setRequestHandler?: unknown })
      .setRequestHandler;
    if (!port || typeof setRequestHandler !== "function") return;
    (
      client as unknown as {
        setRequestHandler(
          method: "elicitation/create",
          handler: (request: {
            params: { message: string; requestedSchema?: unknown };
          }) => Promise<unknown>,
        ): void;
      }
    ).setRequestHandler("elicitation/create", async (request) => {
      // Accept default / "form" / compatible interface "openai/form" / "openaiForm"; url and other modes decline.
      const mode = (request.params as { mode?: unknown }).mode;
      if (!isSupportedElicitationMode(mode)) {
        this.logger?.warn("MCP elicitation mode not supported, declining", {
          event: "mcp.elicitation.unsupported_mode",
          mcpServerName: serverName,
          mode: String(mode),
        });
        return { action: "decline" };
      }
      const trace = this.activeCallTraces.get(serverName);
      const result = await port.requestElicitation({
        serverName,
        message: request.params.message,
        requestedSchema: request.params.requestedSchema,
        ...(trace ? { trace } : {}),
      });
      return result.action === "accept"
        ? { action: "accept", content: result.content ?? {} }
        : { action: result.action };
    });
  }

  /** Register trace during the call, and the elicitation initiated by the server during this period can be attributed to the session/tool ​​line. */
  private async callToolOnClient(
    client: McpClient,
    request: McpCallToolRequest,
    timeoutMs: number,
    signal: AbortSignal | undefined,
    onProgress?: McpCallToolOptions["onProgress"],
  ): Promise<McpToolCallResult> {
    this.activeCallTraces.set(request.serverName, {
      ...(request.trace?.sessionId ? { sessionId: String(request.trace.sessionId) } : {}),
      ...(request.trace?.turnId ? { turnId: String(request.trace.turnId) } : {}),
      ...(request.trace?.traceId ? { traceId: String(request.trace.traceId) } : {}),
    });
    try {
      return await this.callToolOnClientInner(client, request, timeoutMs, signal, onProgress);
    } finally {
      this.activeCallTraces.delete(request.serverName);
    }
  }

  private async callToolOnClientInner(
    client: McpClient,
    request: McpCallToolRequest,
    timeoutMs: number,
    signal: AbortSignal | undefined,
    onProgress?: McpCallToolOptions["onProgress"],
  ): Promise<McpToolCallResult> {
    // There were no logs before the tool call: when it timed out, we couldn’t see what the budget was, and we couldn’t distinguish between “server slow” and “slow server”.
    // "Client budget is too small". The budget and time consumption are recorded here, but only the key of the parameter is recorded (the value may be user input).
    const logBase = {
      event: "mcp.tool.call",
      mcpServerName: request.serverName,
      mcpToolName: request.toolName,
      module: "adapters.mcp",
      timeoutMs,
    };
    const argumentKeys = Object.keys(request.arguments ?? {}).sort();
    this.logger?.debug("MCP tool call started", {
      ...logBase,
      argumentKeys,
      status: "started",
    });

    const startedAt = Date.now();
    try {
      const result = await client.callTool(
        {
          name: request.toolName,
          arguments: request.arguments ?? {},
          ...(request.trace || request.runtimeScope || request.workspaceKey || request.workspacePath
            ? { _meta: mcpRequestMeta(request) }
            : {}),
        },
        {
          signal,
          timeout: timeoutMs,
          // Progress notification reset timeout (A8): Long tasks will not be interrupted by timeoutMs as long as they continue to be reported; the total duration is constrained by tool-level _meta.timeoutMs.
          resetTimeoutOnProgress: true,
          ...(onProgress
            ? {
                onprogress: (notification: {
                  progress: number;
                  total?: number;
                  message?: string;
                }) =>
                  onProgress({
                    progress: notification.progress,
                    ...(notification.total !== undefined ? { total: notification.total } : {}),
                    ...(notification.message !== undefined
                      ? { message: notification.message }
                      : {}),
                  }),
              }
            : {}),
        },
      );

      const durationMs = Date.now() - startedAt;
      const isError = typeof result.isError === "boolean" ? result.isError : false;
      // The in-band failure of the official MCP (quota exhausted, no package) is HTTP 200 + isError, wrapper
      // Non-2xx warn cannot be covered; the request id can only be seen by the wrapper, so press span here to retrieve it.
      const serverRequestId = this.takeServerRequestId(request.trace?.spanId);
      const outcome = {
        ...logBase,
        contentBlocks: Array.isArray(result.content) ? result.content.length : 0,
        durationMs,
        hasStructuredContent: result.structuredContent !== undefined,
        // Business-level failures (isError) are different from transport-level failures and must be counted separately.
        isError,
        ...(serverRequestId ? { serverRequestId } : {}),
      };
      if (isError) {
        // Previously, there was only this debug when in-band failed, and the lowest level of the production logger was Info - equal to the quota being exhausted.
        // Such failures are completely invisible in production logs.
        this.logger?.warn("MCP tool returned an error", { ...outcome, status: "failed" });
      } else {
        this.logger?.debug("MCP tool call completed", { ...outcome, status: "completed" });
      }

      const meta = isRecord(result._meta) ? result._meta : undefined;
      return {
        content: Array.isArray(result.content)
          ? (result.content as McpContentBlock[])
          : [{ type: "text", text: "" }],
        structuredContent: result.structuredContent,
        isError: typeof result.isError === "boolean" ? result.isError : undefined,
        // Append only on failure: on success path it's pure noise. Keys already given by the server will not be overwritten.
        _meta:
          isError && serverRequestId
            ? { ...meta, [PIXCODE_MCP_SERVER_REQUEST_ID_META_KEY]: serverRequestId }
            : meta,
      };
    } catch (error) {
      const durationMs = Date.now() - startedAt;
      const message = error instanceof Error ? error.message : String(error);
      // Determine whether it has timed out: The SDK will throw MCP error code -32001 (RequestTimeout) when it times out.
      // The underlying fetch abort throws AbortError. Both must be identifiable at a glance, otherwise you will only see the naked message.
      const timedOut =
        /timed?\s*out|timeout/i.test(message) ||
        (error instanceof Error && error.name === "AbortError");
      // Transport-level failures also include: there is no request id in the message thrown by the SDK in case of 4xx/5xx.
      const serverRequestId = this.takeServerRequestId(request.trace?.spanId);
      this.logger?.warn("MCP tool call failed", {
        ...logBase,
        argumentKeys,
        durationMs,
        error: message,
        ...(serverRequestId ? { serverRequestId } : {}),
        errorName: error instanceof Error ? error.name : "unknown",
        status: "failed",
        timedOut,
        // Time-consuming and close to the budget ⇒ It was cut off by us; Far less than the budget ⇒ It was cut off by the peer end or the network.
        ...(timedOut ? { budgetExhausted: durationMs >= timeoutMs * 0.9 } : {}),
      });
      throw error;
    }
  }

  /** Called when execution admission and MCP App are opened: reuse existing tasks; record reconnection when explicitly disconnected or stdio accidentally disconnected. */
  private connectionTask(name: string): Promise<McpServerStatus> | undefined {
    const record = this.records.get(name);
    if (!record || record.connecting) return record?.connecting;
    if (
      record.status.status === "disconnected" ||
      record.status.failureKind === "unexpected_disconnect"
    )
      // The records of the directory are retained (the built-in server exceeds the restart limit). The directory remains unchanged during reconnection; the remaining records have no directory and the behavior remains unchanged.
      return this.startConnection(
        name,
        record.config,
        {},
        { retainTools: record.toolsVersion !== undefined },
      );
    return undefined;
  }

  /** In case of failure, the execution qualification is revoked first and the registration is restored. All events and detections share the same transition. */
  private invalidateConnection(name: string, generation: number, client: McpClient): boolean {
    const record = this.records.get(name);
    if (!this.isCurrentConnection(name, generation) || record?.client !== client) return false;
    if (record.status.status !== "connected") {
      // Discovery responses and disconnections may arrive contiguously; a closed candidate cannot subsequently be submitted as ready.
      record.client = undefined;
      return false;
    }
    // Reason for repair: After the built-in node_repl process was terminated externally (for example, `pkill -f node`), entering via normal stdio failed.
    // The session view removes its tools in the next step, the model is no longer called, and the execution access cannot be reconnected; a new session with the workspace
    // This failed record is also reused, and the node_repl of the entire workspace has been unavailable. The built-in server is not listed on the settings page.
    // The user cannot reconnect manually, so the adapter immediately resumes in the background and limits the frequency of restarts.
    if (
      record.config.type === "http" ||
      record.config.type === "sse" ||
      this.admitBuiltinRestart(name, record.config)
    ) {
      // Synchronously close the old client: all requests in transit (including the one that triggers the failure) will end with the connection closed, and the HTTP call will be retried accordingly;
      // The result does not depend on the order in which tasks are shut down and errors are propagated between requests.
      client.onclose = undefined;
      void client.close().catch(() => undefined);
      // Synchronously register pending and retain valid directories; closing old connections and limited retries are completed by the same task.
      void this.startConnection(name, record.config, {}, { recovering: true });
    } else {
      this.nextConnectionGeneration(name);
      record.abortController?.abort(new Error("MCP connection closed"));
      this.commitUnavailable(
        name,
        record,
        this.createStatus(record.config, "failed", {
          error: "MCP server connection closed unexpectedly",
          errorCode: "ConnectionClosed",
          failureKind: "unexpected_disconnect",
        }),
      );
    }
    return true;
  }

  /**
   * Can the stdio server from builtin be automatically restarted after unexpected exit: Register this time before the upper limit is reached in the window.
   * Builtin includes node_repl injected by the host and server declared by the official market plug-in.
   */
  private admitBuiltinRestart(name: string, config: McpServerConfig): boolean {
    if (config.type !== "stdio" || config.source?.kind !== "builtin") return false;
    const now = Date.now();
    const recent = (this.builtinRestarts.get(name) ?? []).filter(
      (restartedAt) => now - restartedAt < MCP_BUILTIN_RESTART_WINDOW_MS,
    );
    const admitted = recent.length < MCP_BUILTIN_RESTART_LIMIT;
    if (admitted) recent.push(now);
    else
      this.logger?.warn("MCP built-in server restart limit reached", {
        event: "mcp.server.restart.limit_reached",
        mcpServerName: name,
        restartCount: recent.length,
        windowMs: MCP_BUILTIN_RESTART_WINDOW_MS,
      });
    this.builtinRestarts.set(name, recent);
    return admitted;
  }

  async close(): Promise<void> {
    this.closed = true;
    const startedAt = Date.now();
    const serverCount = this.records.size;
    for (const name of this.records.keys()) {
      this.nextConnectionGeneration(name);
    }
    await Promise.all(Array.from(this.records.keys()).map((name) => this.closeRecord(name)));
    this.records.clear();
    this.snapshotListeners.clear();
    this.connectionDiagnosticByServer.clear();
    this.logger?.info("MCP adapter closed", {
      durationMs: Date.now() - startedAt,
      event: "mcp.adapter.closed",
      serverCount,
      status: "completed",
    });
  }

  private waitForSharedConnection(
    name: string,
    record: McpServerRecord,
    options: McpConnectOptions,
  ): Promise<McpServerStatus> {
    const connecting = record.connecting;
    if (!connecting) return Promise.resolve(record.status);
    if (options.returnOnAuthorizationRequired && record.status.authorization?.authorizationUrl) {
      return Promise.resolve(record.status);
    }
    if (
      options.oauthAuthorizationTimeoutMs === undefined &&
      !options.signal &&
      !options.returnOnAuthorizationRequired
    ) {
      return connecting;
    }

    // Failures of shared tasks remain unchanged; only this caller's wait for cancellation/timeout or authorized link ready transition to status returns.
    const outcome = connecting.then(
      (status) => ({ status }),
      (error: unknown) => ({ error }),
    );
    const authorization = options.returnOnAuthorizationRequired
      ? this.watchAuthorizationLink(name)
      : undefined;
    const waitWork = authorization
      ? Promise.race([
          outcome,
          authorization.published.then(() => ({
            status: this.records.get(name)?.status ?? record.status,
          })),
        ])
      : outcome;
    return withTimeout(
      waitWork,
      options.oauthAuthorizationTimeoutMs,
      "MCP connection wait timed out",
      options.signal,
    )
      .catch(() => ({ status: this.records.get(name)?.status ?? record.status }))
      .then((result) => {
        if ("error" in result) throw result.error;
        return result.status;
      })
      .finally(() => {
        authorization?.dispose();
      });
  }

  private async openServerConnection(input: {
    config: McpServerConfig;
    generation: number;
    name: string;
    /** false indicates the recovery period: when encountering an error that requires interactive authorization, it will fail directly and the authorization page will not be opened. */
    interactive: boolean;
    oauthAuthorizationTimeoutMs?: number;
    /** An authorization error is encountered when calling the tool: Complete interactive authorization first and then establish a connection. */
    oauthTrigger?: InteractiveAuthorizationTrigger;
    abortController: AbortController;
    timeoutMs: number;
    workingDirectory?: string;
    oauthAuthorizationAttempted?: boolean;
  }): Promise<McpServerStatus> {
    const {
      config,
      generation,
      name,
      interactive,
      oauthAuthorizationAttempted = false,
      oauthAuthorizationTimeoutMs,
      abortController,
      timeoutMs,
      workingDirectory,
    } = input;
    const signal = abortController.signal;
    const startedAt = Date.now();
    if (input.oauthTrigger && config.type !== "stdio") {
      const oauthConfig = resolveAuthorizationCodeOAuthConfig(config);
      if (oauthConfig)
        return this.authorizeThenConnect(input, config, oauthConfig, input.oauthTrigger, startedAt);
    }
    let client: McpClient | undefined;
    let connectDurationMs: number | undefined;
    let getRecentStderr: (() => string | undefined) | undefined;
    let listToolsDurationMs: number | undefined;
    let transport: McpTransport | undefined;
    let failureKind: McpServerFailureKind =
      config.type === "stdio" ? "process_start_failed" : "network_unreachable";

    try {
      // Root cause (MR !3089 review CR-02): The first stdio connection must first prepare node fallback (file IO), which was originally
      // Waiting in createTransport is not subject to connection timeout and cancellation constraints; when IO is stuck, the connection will always stop at connecting.
      const nodeFallback =
        config.type === "stdio" && this.nodeFallback
          ? await withTimeout(
              this.nodeFallback.resolve(),
              timeoutMs,
              `MCP server ${name} node fallback preparation timed out after ${timeoutMs}ms`,
              signal,
            )
          : undefined;
      const transportBundle = await this.createTransport(
        config,
        name,
        generation,
        oauthAuthorizationTimeoutMs,
        workingDirectory,
        signal,
        nodeFallback,
      );
      transport = transportBundle.transport;
      getRecentStderr = this.attachStdioLogging(name, transport);
      client = new Client(
        {
          name: this.clientName,
          version: this.clientVersion,
        },
        {
          versionNegotiation: resolveVersionNegotiation(config, timeoutMs),
          capabilities: {
            // MCP Apps specification: The host declares the UI mimeType that can be rendered through `extensions["io.modelcontextprotocol/ui"]`.
            // The server of the official SDK decides whether to issue ui resources (getUiCapability) accordingly.
            ...buildMcpAppsClientCapabilities(),
            // Only the form mode is declared (the url mode is not); the server selects the elicitation mode accordingly.
            ...(this.elicitation ? { elicitation: { form: {} } } : {}),
          },
        },
      );
      this.installElicitationHandler(client, name);
      this.installNotificationHandlers(client, name);
      this.updateCurrentRecord(name, generation, {
        client,
        transport,
      });

      let mcpTransportPid: number | undefined;
      let mcpProcessIdentity:
        | ReturnType<NonNullable<CreateMcpAdapterOptions["telemetry"]>["recordProcessStarted"]>
        | undefined;
      // The stdio MCP child process dies (for example, node_repl is penetrated by an asynchronous error of the REPL cell) and cannot be completely
      // Silent - no logging, the status stays at connected, and subsequent calls will only throw "Not connected".
      // Hang onclose to make unexpected disconnection explicit; actively closing the path will clear onclose first (see closeClientAndTransport).
      client.onclose = () => {
        if (!this.invalidateConnection(name, generation, client!)) return;
        const recentStderr = getRecentStderr?.();
        const processExit = getStdioTransportExitInfo(transport);
        this.logger?.warn("MCP server connection lost", {
          ...this.connectionContext,
          event: "mcp.server.connection_lost",
          mcpServerName: name,
          ...(mcpTransportPid != null ? { mcpTransportPid } : {}),
          ...(mcpProcessIdentity ?? {}),
          ...(processExit
            ? { exitCode: processExit.exitCode, signal: processExit.signal ?? undefined }
            : {}),
          status: "failed",
          transport: config.type,
          ...(recentStderr ? { stderr: recentStderr } : {}),
        });
        if (
          config.type === "stdio" &&
          this.connectionContext &&
          (processExit || !isStdioTransportProcessAlive(transport))
        ) {
          this.telemetry?.recordProcessCrashed({
            connectionId: this.connectionContext.mcpConnectionId,
            exitCode: processExit?.exitCode ?? null,
            signal: processExit?.signal ?? null,
          });
        }
      };
      if (config.type === "sse" || config.type === "http") {
        // The SDK does not dispatch onclose for SSE disconnection or HTTP session expiration, but uniformly hands it to the connection recovery owner.
        // Before repairing, any 404 with session will re-establish the connection; a stateful server that only implements POST will return 404 for GET.
        // The connection will be killed repeatedly during discovery. GET failure to open event stream is now only logged.
        client.onerror = (error) => {
          if (config.type === "sse") {
            if (error instanceof SseError) this.invalidateConnection(name, generation, client!);
            return;
          }
          if (!(transport instanceof StreamableHTTPClientTransport)) return;
          const kind = classifyTransportError(error, { sessionId: transport.sessionId });
          if (kind === "session_expired") this.invalidateConnection(name, generation, client!);
          else if (kind === "stream_open_failed")
            this.logger?.debug("MCP server event stream unavailable", {
              event: "mcp.server.event_stream_unavailable",
              mcpServerName: name,
              httpStatus: error instanceof SdkHttpError ? error.status : undefined,
            });
        };
      }

      const connectStartedAt = Date.now();
      await withTimeout(
        client.connect(transport),
        timeoutMs,
        `MCP server ${name} connection timed out after ${timeoutMs}ms`,
        signal,
      );
      connectDurationMs = Date.now() - connectStartedAt;

      failureKind = "tool_list_failed";
      const listToolsStartedAt = Date.now();
      const listed = await withTimeout(
        client.listTools(),
        timeoutMs,
        `MCP server ${name} tool listing timed out after ${timeoutMs}ms`,
        signal,
      );
      listToolsDurationMs = Date.now() - listToolsStartedAt;
      const tools = listed.tools.map((tool) =>
        normalizeMcpToolDescriptor(
          name,
          tool,
          config.timeoutMs,
          // Only set in http form. The purpose of this tag is **structured identification in trust results**
          // (Quota exhausted/no package), so the criterion must be "who produced the result":
          //   - http: Results come from PixCode backend. The fetch wrapper verifies the origin for each request; the login state is only in
          //     tools/call parsing, if missing, the structured coding_plan_required will be returned by the same trusted backend;
          //   - stdio: The result is generated by the plug-in process itself and can be forged arbitrarily `{"error_code":"quota_exceeded"}`,
          //     As a result, a misleading prompt of "Quota exhausted/Please activate Coding Plan" pops up above the user input box.
          // The original criterion is `type !== "sse"`, and stdio is put in together, which means that the threshold is zero on stdio.
          // Note that this is not to prevent the leakage of credentials (that is the responsibility of origin verification), but to prevent **result forgery**.
          config.type === "http" && config.auth?.type === PIXCODE_OFFICIAL_MCP_AUTH_TYPE,
          config.alwaysLoad,
        ),
      );
      const negotiatedProtocolEra = client.getProtocolEra();
      const negotiatedProtocolVersion = client.getNegotiatedProtocolVersion();
      const status = this.createStatus(config, "connected", {
        protocolEra: negotiatedProtocolEra,
        toolCount: tools.length,
      });
      if (!this.isCurrentConnection(name, generation)) {
        await this.closeClientAndTransport(name, client, transport);
        return this.records.get(name)?.status ?? status;
      }
      const record = this.records.get(name)!;
      if (!this.commitConnected(name, record, client, tools, status))
        throw new SdkError(SdkErrorCode.ConnectionClosed, "Connection closed");
      this.connectionDiagnosticByServer.delete(name);
      // Notifications during the discovery period are only marked as dirty; after ready, the production side will continue the connection, and the consumption snapshot is not responsible for replenishment.
      void this.refreshTools(name);
      mcpTransportPid = getStdioTransportPid(transport);
      mcpProcessIdentity =
        mcpTransportPid != null && this.connectionContext
          ? this.telemetry?.recordProcessStarted({
              connectionId: this.connectionContext.mcpConnectionId,
              pid: mcpTransportPid,
            })
          : undefined;
      // Previously, the connection log only recorded transport, and it was impossible to determine whether it was modern or legacy after auto negotiation.
      // Also record the configuration strategy and SDK handshake results to avoid mistaking `auto` for the final protocol version.
      // The connection pool context and stdio transport PID did not enter the same event in the past and could not be associated with session,
      // workspace, protocol version and real child process; stdio PID only represents the final session transport, not the probe child.
      this.logger?.info("MCP server connected", {
        ...this.connectionContext,
        connectDurationMs,
        durationMs: Date.now() - startedAt,
        event: "mcp.server.connected",
        listToolsDurationMs,
        mcpClientName: this.clientName,
        mcpClientVersion: this.clientVersion,
        mcpProtocolEra: negotiatedProtocolEra ?? "unknown",
        mcpProtocolVersion: negotiatedProtocolVersion ?? "unknown",
        mcpServerName: name,
        ...(mcpProcessIdentity ?? {}),
        ...(mcpTransportPid != null ? { mcpTransportPid } : {}),
        mcpVersionNegotiationMode: formatVersionNegotiationMode(config),
        status: "completed",
        toolCount: tools.length,
        transport: config.type,
      });
      return status;
    } catch (error) {
      // In the past, what was waiting here was the listener opened by the old provider itself, and used the 15-second budget of the session.
      // Hard shutdown - 15 seconds is the caller's wait budget, not the lifetime of the authorized transaction. Now determine whether it is necessary according to the error type
      // Interactive authorization and handing authorization over to Phase 2 independent transactions (independent locks, fresh DCR, 300 seconds transaction TTL).
      const trigger = oauthAuthorizationAttempted
        ? undefined
        : classifyInteractiveAuthorizationTrigger(error);
      const authorizationCodeOAuthConfig =
        trigger && config.type !== "stdio"
          ? resolveAuthorizationCodeOAuthConfig(config)
          : undefined;
      if (trigger && authorizationCodeOAuthConfig && !interactive) {
        // The authorization page will not be opened during the recovery period: each of the 5 recoveries before the repair will initiate an interactive authorization. The result appears to the model as needs-auth,
        // Authorized by the user explicitly on reconnection in the settings page or the next time the tool is called.
        return this.failConnection({
          client,
          config,
          connectDurationMs,
          error,
          failureKind: "oauth_authorization_failed",
          generation,
          getRecentStderr,
          listToolsDurationMs,
          name,
          startedAt,
          transport,
        });
      }
      if (trigger && authorizationCodeOAuthConfig && config.type !== "stdio") {
        // When negotiation fails, the SDK has closed the transport and cannot be reused; Phase 2 does not require transport.
        await this.closeClientAndTransport(name, client, transport);
        const outcome = await this.runInteractiveOAuthAuthorization({
          config,
          generation,
          name,
          oauthConfig: authorizationCodeOAuthConfig,
          serverUrl: config.url,
          signal,
          trigger,
        });
        if (outcome.status === "authorized" || outcome.status === "already-authorized") {
          return await this.openServerConnection({
            ...input,
            oauthAuthorizationAttempted: true,
          });
        }
        // client/transport has been closed before entering Phase 2 and is no longer passed here; failureKind will be used.
        // Diagnostic classification, let the settings page distinguish "Authorization not completed" from network/process type failures.
        return this.failConnection({
          config,
          connectDurationMs,
          error:
            outcome.status === "pending"
              ? new Error(
                  `MCP server ${name} OAuth authorization is still in progress; complete it in the browser and reconnect`,
                )
              : outcome.error,
          failureKind: "oauth_authorization_failed",
          generation,
          getRecentStderr,
          listToolsDurationMs,
          name,
          startedAt,
        });
      }
      // `protocol_negotiation_failed` enumeration and UI copy already exist in shared/i18n, but adapter
      // There has been no output side - the SDK's server/discover probe hard failed in auto/pin mode (typical: Feishu project
      // MCP returns a non-standard JSON-RPC error of HTTP 200 + id:null for unknown methods, and the body cannot pass
      // JSONRPCMessageSchema) will fall all the way to the default failureKind "network_unreachable", so the settings page
      // Displays misleading "Network Unreachable". Here SDKs are identified by structured error type (SdkErrorCode/isInstance)
      // Negotiation fails and outputs correct classification without relying on error text; withTimeout does not package errors (timeout.ts only transparently transmits
      // reject), the cause chain is only used as a defensive cover.
      const negotiationFailureKind = isProtocolNegotiationFailure(error)
        ? ("protocol_negotiation_failed" as const)
        : undefined;
      return this.failConnection({
        client,
        config,
        connectDurationMs,
        error,
        generation,
        getRecentStderr,
        listToolsDurationMs,
        name,
        startedAt,
        transport,
        failureKind: negotiationFailureKind ?? failureKind,
      });
    }
  }

  /** Authorization during the call period: Phase 2 will be established as a normal connection after successful interactive authorization. Failure will converge to oauth_authorization_failed. */
  private async authorizeThenConnect(
    input: Parameters<NodeMcpAdapter["openServerConnection"]>[0],
    config: Extract<McpServerConfig, { type: "http" | "sse" }>,
    oauthConfig: AuthorizationCodeOAuthConfig,
    trigger: InteractiveAuthorizationTrigger,
    startedAt: number,
  ): Promise<McpServerStatus> {
    const outcome = await this.runInteractiveOAuthAuthorization({
      config,
      generation: input.generation,
      name: input.name,
      oauthConfig,
      serverUrl: config.url,
      signal: input.abortController.signal,
      trigger,
    });
    if (outcome.status === "authorized" || outcome.status === "already-authorized") {
      return this.openServerConnection({
        ...input,
        oauthTrigger: undefined,
        oauthAuthorizationAttempted: true,
      });
    }
    return this.failConnection({
      config,
      error:
        outcome.status === "pending"
          ? new Error(
              `MCP server ${input.name} OAuth authorization is still in progress; complete it in the browser and reconnect`,
            )
          : outcome.error,
      failureKind: "oauth_authorization_failed",
      generation: input.generation,
      name: input.name,
      startedAt,
    });
  }

  /**
   * Phase 2: Interactive authorization.
   *
   * The lifespan of an authorized transaction is 300 seconds, regardless of the caller's waiting budget (session 15 seconds); the closure on the caller side occurs in
   * `connectServer` / `waitForSharedConnection`, this method is not aware of the caller budget.
   */
  private async runInteractiveOAuthAuthorization(input: {
    config: Extract<McpServerConfig, { type: "http" | "sse" }>;
    generation: number;
    name: string;
    oauthConfig: AuthorizationCodeOAuthConfig;
    serverUrl: string;
    signal: AbortSignal;
    trigger: InteractiveAuthorizationTrigger;
  }): Promise<McpInteractiveAuthorizationOutcome> {
    try {
      const oauthOptions = this.createAuthorizationCodeOAuthOptions(
        input.config,
        input.name,
        input.generation,
      );
      const credentialStore =
        oauthOptions?.credentialStore ?? createSharedPixCodeCredentialStore({ env: this.env });
      const keyPrefix = createCredentialKeyPrefix(input.name, input.serverUrl, input.oauthConfig);
      // The final scope of the 403 step-up must be config ∪ token.scope ∪ challenge
      // The union of . When re-authorizing with only challenge scope, the authorization server may revoke the previously granted scope according to the new request.
      // The next request is changed to challenge and 403, forming a re-authorization ping-pong. The scope of token response is allowed to be missing
      // (RFC 6749 §3.3), so the scope declared in the configuration must be explicitly incorporated, and you cannot just look at the token echo.
      let requestedScope: string | undefined = input.oauthConfig.scope;
      if (input.trigger.requiredScope) {
        const currentPair = await loadCredentialPair(credentialStore, keyPrefix);
        requestedScope = computeScopeUnion(
          input.oauthConfig.scope,
          currentPair?.tokens?.scope,
          input.trigger.requiredScope,
        );
      }
      return await runMcpInteractiveAuthorization({
        adapterInstanceId: this.adapterInstanceId,
        config: input.oauthConfig,
        credentialStore,
        fetchFn: createMcpTransportFetch({ env: this.env, network: this.network }),
        // 403 step-up: When requiredScope is a strict superset of the current token scope, refresh cannot expand the rights.
        // (RFC 6749 §6), reauthorization must be forced, otherwise the new scope will be silently discarded and 403ed again.
        ...(input.trigger.reason === "insufficient_scope" ? { forceReauthorization: true } : {}),
        keyPrefix,
        logger: this.logger,
        ...(oauthOptions?.onAuthorizationRequired
          ? { onAuthorizationRequired: oauthOptions.onAuthorizationRequired }
          : {}),
        ...(oauthOptions?.openAuthorizationUrl
          ? { openAuthorizationUrl: oauthOptions.openAuthorizationUrl }
          : {}),
        ...(requestedScope ? { requestedScope } : {}),
        ...(input.trigger.resourceMetadataUrl
          ? { resourceMetadataUrl: new URL(input.trigger.resourceMetadataUrl) }
          : {}),
        serverName: input.name,
        serverUrl: input.serverUrl,
        signal: input.signal,
        transactionTtlMs: MCP_OAUTH_AUTHORIZATION_TRANSACTION_TTL_MS,
      });
    } catch (error) {
      // The return type of this method already models orchestration failure as outcome. past credential load,
      // Exceptions in authz lease or follower callback will be rejected naked, bypassing failConnection, leaving
      // status=connecting + rejected record.connecting, and let the entire batch of connectConfiguredServers fail.
      this.logger?.warn("MCP OAuth authorization orchestration failed", {
        error: error instanceof Error ? error.message : String(error),
        errorName: error instanceof Error ? error.name : "unknown",
        event: "mcp.oauth.authorization.orchestration_failed",
        mcpServerName: input.name,
        status: "failed",
      });
      return { status: "failed", error };
    }
  }

  private async failConnection(input: {
    client?: McpClient;
    config: McpServerConfig;
    connectDurationMs?: number;
    error: unknown;
    failureKind?: McpServerFailureKind;
    generation: number;
    getRecentStderr?: () => string | undefined;
    listToolsDurationMs?: number;
    name: string;
    startedAt: number;
    transport?: McpTransport;
  }): Promise<McpServerStatus> {
    const {
      client,
      config,
      connectDurationMs,
      error,
      failureKind: fallbackFailureKind,
      generation,
      getRecentStderr,
      listToolsDurationMs,
      name,
      startedAt,
      transport,
    } = input;
    const message = error instanceof Error ? error.message : String(error);
    // The stable classification of official MCP authentication failure must be entered into the log: failConnection was originally recorded only
    // error.message, and most categories do not appear in the message text (only the auth-port one is included),
    // As a result, official_mcp_origin_untrusted / official_auth_rejected etc. cannot be grep in the production log.
    const officialAuthKind =
      (error instanceof OfficialMcpAuthError ? error.kind : undefined) ??
      this.lastOfficialAuthKind.get(name);
    this.lastOfficialAuthKind.delete(name);
    const responseDiagnostic = this.connectionDiagnosticByServer.get(name);
    this.connectionDiagnosticByServer.delete(name);
    const failureKind =
      (officialAuthKind === "official_mcp_origin_untrusted"
        ? "official_origin_untrusted"
        : undefined) ??
      responseDiagnostic?.failureKind ??
      // Reason for repair: when the authorization transaction expires, withTimeout throws McpTimeoutError. Before repair, it is first determined as connection_timeout.
      // Override the oauth_authorization_failed passed in by the caller: the directory is cleared, and the reconnection entry after authorization failure will not be triggered.
      (error instanceof McpTimeoutError &&
      fallbackFailureKind !== "tool_list_failed" &&
      fallbackFailureKind !== "oauth_authorization_failed"
        ? "connection_timeout"
        : undefined) ??
      fallbackFailureKind ??
      "connection_failed";
    const displayMessage = responseDiagnostic?.serverRequestId
      ? `${message} - ${responseDiagnostic.serverRequestId}`
      : message;
    const recentStderr = getRecentStderr?.();
    // Errors such as missing dependencies of the child process only write to stderr, and the SDK usually only returns Connection closed.
    // Bring the desensitization diagnosis of the same connection to the settings page; only display the evidence, do not change the failure classification or retry according to the error text.
    const statusMessage =
      config.type === "stdio"
        ? [
            sanitizeMcpStdioStderr(displayMessage).slice(0, MCP_STDIO_ERROR_MESSAGE_MAX_CHARS),
            recentStderr,
          ]
            .filter(Boolean)
            .join("\n\n")
        : displayMessage;
    const status = this.createStatus(config, "failed", {
      error: statusMessage,
      errorCode: connectionErrorCode(error),
      failureKind,
      ...(responseDiagnostic?.serverRequestId
        ? { serverRequestId: responseDiagnostic.serverRequestId }
        : {}),
    });
    const mcpTransportPid = getStdioTransportPid(transport);
    await this.closeClientAndTransport(name, client, transport);
    if (!this.isCurrentConnection(name, generation)) {
      return this.records.get(name)?.status ?? status;
    }
    const record = this.records.get(name)!;
    record.client = undefined;
    record.transport = undefined;
    // The final state is submitted only once by the end of the connection task; a single failure of recovery is not the server's final state.
    this.logger?.warn("MCP server connection failed", {
      ...this.connectionContext,
      connectDurationMs,
      durationMs: Date.now() - startedAt,
      error: displayMessage,
      event: "mcp.server.failed",
      listToolsDurationMs,
      mcpServerName: name,
      ...(officialAuthKind ? { officialAuthKind } : {}),
      ...(mcpTransportPid != null ? { mcpTransportPid } : {}),
      status: "failed",
      ...(recentStderr ? { stderr: recentStderr } : {}),
      transport: config.type,
    });
    return status;
  }

  private async createTransport(
    config: McpServerConfig,
    serverName: string,
    generation: number,
    _oauthAuthorizationTimeoutMs?: number,
    workingDirectory?: string,
    signal?: AbortSignal,
    nodeFallback?: McpNodeFallback,
  ): Promise<{ transport: McpTransport }> {
    if (config.type === "stdio") {
      return {
        transport: new ProcessTreeStdioClientTransport({
          command: config.command,
          args: config.args ?? [],
          cwd: config.cwd
            ? resolve(workingDirectory ?? this.workingDirectory ?? process.cwd(), config.cwd)
            : (workingDirectory ?? this.workingDirectory),
          // fallback is merged after server env: when the plug-in comes with PATH, the shim directory is still appended to the end.
          env: applyMcpNodeFallbackEnv(
            {
              ...buildMcpStdioEnv({ env: this.env, network: this.network }),
              ...config.env,
            },
            nodeFallback,
          ),
          stderr: "pipe",
          ...(isOfficialAuthConfig(config) && config.official
            ? {
                requestMetaProvider: async () => {
                  const authMeta = await this.resolveOfficialStdioAuthMeta(
                    serverName,
                    config,
                    signal,
                  );
                  return authMeta ? { [OFFICIAL_MCP_AUTH_META_KEY]: authMeta } : undefined;
                },
              }
            : {}),
        }),
      };
    }

    // HTTP/SSE does not dispatch onclose when the server is stopped; continuous network failures will be recovered from the same failure entry.
    const onNetworkFailures = () => {
      const client = this.records.get(serverName)?.client;
      if (client) this.invalidateConnection(serverName, generation, client);
    };
    const fetch = countNetworkFailures(
      createMcpTransportFetch({
        env: this.env,
        network: this.network,
      }),
      onNetworkFailures,
    );
    if (config.type === "http") {
      const officialAuthFetch = this.createOfficialAuthFetch(config, serverName, generation);
      return {
        transport: new StreamableHTTPClientTransport(new URL(config.url), {
          // The authProvider under the official authentication path must be undefined: OAuth credentials are not included.
          // Cannot afford localhost callback server, 401/403 does not transfer the authorization process.
          authProvider: this.createOAuthClientProvider(serverName, config),
          fetch: officialAuthFetch
            ? countNetworkFailures(officialAuthFetch, onNetworkFailures)
            : fetch,
          requestInit: config.headers ? { headers: config.headers } : undefined,
          // The interruption of the GET event stream does not mean that the MCP session is invalid; the SDK only resumes the stream and retains the parallel POST.
        }),
      };
    }

    return {
      transport: new SSEClientTransport(new URL(config.url), {
        authProvider: this.createOAuthClientProvider(serverName, config),
        fetch,
        requestInit: config.headers ? { headers: config.headers } : undefined,
      }),
    };
  }

  /**
   * Dynamic fetch of official authentication MCP. Returning undefined means taking the normal MCP path.
   *
   * Trusted origin fails closed directly when the dependency is missing. The auth port can be missing: the wrapper still verifies origin.
   * Each request is downgraded anonymously and authoritatively determined by the server.
   */
  private createOfficialAuthFetch(
    config: McpServerConfig,
    serverName: string,
    generation: number,
  ): typeof globalThis.fetch | undefined {
    if (!isOfficialAuthConfig(config) || config.type !== "http" || !config.official) {
      return undefined;
    }
    const official = config.official;
    const authHeadersPort = this.officialMcpAuth?.authHeadersPort;
    const trustedOrigins = this.officialMcpAuth?.trustedOrigins;
    if (!trustedOrigins) {
      return (() => {
        throw new OfficialMcpAuthError(
          "official_auth_unavailable",
          `official MCP trusted origin registry is not available in this runtime: ${serverName}`,
        );
      }) as unknown as typeof globalThis.fetch;
    }
    return createOfficialMcpAuthFetch({
      baseFetch: createMcpTransportFetch({ env: this.env, network: this.network }),
      official,
      onAuthFailure: (kind) => this.lastOfficialAuthKind.set(serverName, kind),
      onServerResponse: (response) => {
        if (this.isCurrentConnection(serverName, generation)) {
          this.rememberServerResponse(serverName, response);
        }
      },
      serverName,
      trustedOrigins,
      url: config.url,
      ...(authHeadersPort ? { authHeadersPort } : {}),
      ...(this.logger ? { logger: this.logger } : {}),
      ...(this.officialMcpAuth?.workspaceIdentity
        ? { workspaceIdentity: this.officialMcpAuth.workspaceIdentity }
        : {}),
      ...(this.workingDirectory ? { workspacePath: this.workingDirectory } : {}),
      ...(this.workspaceKey ? { workspaceKey: this.workspaceKey } : {}),
    });
  }

  /**
   * Runtime auth provider.
   *
   * In the past, any HTTP/SSE MCP without Authorization header
   * Both create a complete OAuth session - and the session `listen(0)` sets up a callback server before returning.
   * Even if the credentials are completely valid and no authorization is required at all. At the same time, complete `OAuthClientProvider` will make 401 go to the SDK
   * `auth()`, bypassing our refresh solo lock.
   *
   * Now authorization_code always uses pure AuthProvider: passive connection zero listener, zero discovery, zero DCR,
   * Interactive authorization only occurs within Phase 2 transactions.
   */
  private createOAuthClientProvider(
    serverName: string,
    config: McpServerConfig,
  ): AuthProvider | OAuthClientProvider | undefined {
    if (config.type === "stdio") return undefined;
    // Official authentication and OAuth are mutually exclusive: Failure of official MCP can only be solved by PixCode login/package.
    // Handing over any authProvider will cause the 401 to be redirected to the MCP authorization flow.
    if (isOfficialAuthConfig(config)) return undefined;
    const authorizationCodeOAuthConfig = resolveAuthorizationCodeOAuthConfig(config);
    if (authorizationCodeOAuthConfig) {
      return createMcpOAuthTokenProvider({
        config: authorizationCodeOAuthConfig,
        credentialStore: this.resolveCredentialStore(),
        fetchFn: createMcpTransportFetch({ env: this.env, network: this.network }),
        keyPrefix: createCredentialKeyPrefix(serverName, config.url, authorizationCodeOAuthConfig),
        ...(this.logger ? { logger: this.logger } : {}),
        serverName,
        serverUrl: config.url,
      });
    }
    if (config.oauth?.type === "client_credentials") {
      return new ClientCredentialsProvider({
        clientId: config.oauth.clientId,
        clientName: config.oauth.clientName ?? `${this.clientName}-${serverName}`,
        clientSecret: config.oauth.clientSecret,
        scope: config.oauth.scope,
      });
    }
    return undefined;
  }

  private resolveCredentialStore(): SharedPixCodeCredentialStore {
    this.credentialStore ??=
      this.mcpOAuth?.credentialStore ?? createSharedPixCodeCredentialStore({ env: this.env });
    return this.credentialStore;
  }

  private createAuthorizationCodeOAuthOptions(
    config: McpServerConfig,
    serverName: string,
    generation: number,
    oauthAuthorizationTimeoutMs?: number,
  ): McpOAuthRuntimeOptions | undefined {
    if (config.type === "stdio") return this.mcpOAuth;
    return {
      ...this.mcpOAuth,
      authorizationTimeoutMs: oauthAuthorizationTimeoutMs ?? this.mcpOAuth?.authorizationTimeoutMs,
      onAuthorizationRequired: async (context) => {
        this.updateCurrentRecordStatus(serverName, generation, {
          authorization: createOAuthAuthorizationStatus(context),
          status: "connecting",
        });
        // Authorization pending is the end boundary of starting waiting: only ending the waiter, not canceling authorization or sharing the connection.
        if (this.isCurrentConnection(serverName, generation)) {
          for (const wake of this.authorizationWaiters.get(serverName) ?? []) wake();
        }
        await this.mcpOAuth?.onAuthorizationRequired?.(context);
      },
    };
  }

  private attachStdioLogging(name: string, transport: McpTransport): () => string | undefined {
    const stderrBuffer = createBoundedTextBuffer(MCP_STDIO_STDERR_LOG_MAX_CHARS);
    const stderr = (
      transport as {
        stderr?: { on(event: "data", handler: (chunk: Buffer) => void): void };
      }
    ).stderr;
    stderr?.on("data", (chunk) => {
      const text = chunk.toString("utf8");
      stderrBuffer.append(text);
      this.logger?.debug("MCP stdio stderr", {
        event: "mcp.stdio.stderr",
        mcpServerName: name,
        stderr: sanitizeMcpStdioStderr(text).slice(0, MCP_STDIO_STDERR_LOG_MAX_CHARS),
      });
    });
    return () => {
      const text = stderrBuffer.read();
      if (!text) return undefined;
      // The separate Connection closed in the production log cannot locate the reason why the stdio MCP child process exited.
      // Only append the tail stderr to the failure event, and desensitize it first to avoid writing credentials or high-frequency output to the production log.
      return sanitizeMcpStdioStderr(text).slice(-MCP_STDIO_STDERR_LOG_MAX_CHARS);
    };
  }

  private async closeRecord(
    name: string,
    record: McpServerRecord | undefined = this.records.get(name),
  ): Promise<void> {
    if (!record) return;
    record.abortController?.abort(new Error(`MCP server ${name} connection closed`));
    if (!record.client && !record.transport) return;
    await this.closeClientAndTransport(name, record.client, record.transport);
  }

  private async closeClientAndTransport(
    name: string,
    client?: McpClient,
    transport?: McpTransport,
  ): Promise<void> {
    const startedAt = Date.now();
    const mcpTransportPid = getStdioTransportPid(transport);
    // Remove the connection_lost listener before actively shutting down to avoid normal recycling being mistakenly reported as accidental disconnection.
    if (client) client.onclose = undefined;
    // MCP SDK close only ensures that the stdio child process exits directly, and the MCP server pulled up by npx/npm wrapper
    // Or chrome-devtools-mcp watchdog may remain; here, first explicitly recycle according to the process tree, and then use SDK close to clean up the protocol status.
    await this.terminateStdioProcessTree(name, transport);

    try {
      await client?.close();
    } catch (error) {
      this.logger?.debug("MCP client close failed", {
        error: error instanceof Error ? error.message : String(error),
        event: "mcp.client.close.failed",
        mcpServerName: name,
      });
    }

    try {
      await transport?.close();
    } catch (error) {
      this.logger?.debug("MCP transport close failed", {
        error: error instanceof Error ? error.message : String(error),
        event: "mcp.transport.close.failed",
        mcpServerName: name,
      });
    }
    if (
      this.connectionContext &&
      transport instanceof ProcessTreeStdioClientTransport &&
      !transport.processAlive
    ) {
      this.telemetry?.recordProcessClosed({
        connectionId: this.connectionContext.mcpConnectionId,
      });
    }
    this.logger?.info("MCP server closed", {
      ...this.connectionContext,
      durationMs: Date.now() - startedAt,
      event: "mcp.server.closed",
      mcpServerName: name,
      ...(mcpTransportPid != null ? { mcpTransportPid } : {}),
      status: "completed",
    });
  }

  private async terminateStdioProcessTree(name: string, transport?: McpTransport): Promise<void> {
    const pid = getStdioTransportPid(transport);
    if (pid == null) return;

    try {
      await terminateMcpStdioProcessTree(pid);
    } catch (error) {
      this.logger?.warn("MCP stdio process tree cleanup failed", {
        ...this.connectionContext,
        error: error instanceof Error ? error.message : String(error),
        event: "mcp.stdio.process_tree_cleanup.failed",
        mcpServerName: name,
        mcpTransportPid: pid,
        pid,
        status: "failed",
      });
    }
  }

  private readonly appConnectionListeners = new Map<string, Set<() => void>>();
  onAppConnectionInvalidated(name: string, listener: () => void): () => void {
    const listeners = this.appConnectionListeners.get(name) ?? new Set();
    listeners.add(listener);
    this.appConnectionListeners.set(name, listeners);
    return () => {
      listeners.delete(listener);
      if (!listeners.size) this.appConnectionListeners.delete(name);
    };
  }
  async waitForAppConnection(
    name: string,
  ): Promise<{ identity: string; generation: number } | null> {
    const record = this.records.get(name);
    if (!record) return null;
    const generation = this.connectionGenerations.get(name) ?? 0;
    // Session recovery is completed before the MCP handshake; existing connection tasks are reused to avoid misjudgment of connecting as failure when opening for the first time.
    await record.connecting;
    return this.isCurrentConnection(name, generation) ? this.appConnectionSnapshot(name) : null;
  }

  appConnectionSnapshot(name: string): { identity: string; generation: number } | null {
    const record = this.records.get(name);
    if (!record?.client || record.status.status !== "connected") return null;
    // Only a summary is output to the host; credentials in the configuration do not enter the protocol or logs. Configure identity and connection reuse to use the same key.
    return {
      identity: createHash("sha256")
        .update(
          JSON.stringify([
            process.platform,
            process.execPath,
            this.workingDirectory ?? "",
            name,
            mcpConfigKey(record.config),
          ]),
        )
        .digest("hex"),
      generation: this.connectionGenerations.get(name) ?? 0,
    };
  }

  private nextConnectionGeneration(name: string): number {
    const generation = (this.connectionGenerations.get(name) ?? 0) + 1;
    this.connectionGenerations.set(name, generation);
    // eslint-disable-next-line unicorn/no-useless-spread -- The callback may add or delete listeners, and the recipient of this notification must be fixed.
    for (const listener of [...(this.appConnectionListeners.get(name) ?? [])]) listener();
    return generation;
  }

  private isCurrentConnection(name: string, generation: number): boolean {
    return this.connectionGenerations.get(name) === generation;
  }

  /** Discovery and directory refresh share commits: first verify the source, then write the status, directory and task slots, and finally notify. */
  private commitConnected(
    name: string,
    record: McpServerRecord,
    client: McpClient,
    tools: McpToolDescriptor[],
    status: McpServerStatus,
  ): boolean {
    if (
      this.records.get(name) !== record ||
      record.client !== client ||
      record.abortController?.signal.aborted ||
      status.status !== "connected"
    )
      return false;
    record.status = { ...status, toolCount: tools.length };
    record.tools = tools;
    record.toolsVersion = ++this.toolsVersionCounter;
    record.connecting = undefined;
    this.notifySnapshot();
    return true;
  }

  /** The final state and directory are written once; late tasks can only end their own records. */
  private commitUnavailable(name: string, record: McpServerRecord, status: McpServerStatus): void {
    if (this.records.get(name) !== record) return;
    record.status = status;
    // Reason for repair: Authorization ends before completion, and when the built-in server exceeds the restart limit, the directory should be cleared before repair, and the tool should leave the model view.
    // There is no entry point for reconnection to perform admission. These two reserved directories will be reconnected for admission next time; otherwise, they will still be cleared if they fail.
    if (!retainsCatalog(record.config, status)) {
      record.tools = [];
      record.toolsVersion = undefined;
    }
    record.connecting = undefined;
    this.notifySnapshot();
  }

  private updateCurrentRecord(
    name: string,
    generation: number,
    patch: Partial<Pick<McpServerRecord, "client" | "transport">>,
  ): void {
    if (!this.isCurrentConnection(name, generation)) return;
    const record = this.records.get(name);
    if (!record) return;
    Object.assign(record, patch);
  }

  private updateCurrentRecordStatus(
    name: string,
    generation: number,
    patch: Partial<McpServerStatus>,
  ): void {
    if (!this.isCurrentConnection(name, generation)) return;
    const record = this.records.get(name);
    if (!record) return;
    record.status = {
      ...record.status,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.notifySnapshot();
  }

  private createStatus(
    config: McpServerConfig,
    status: McpServerStatus["status"],
    extra: {
      authorization?: McpServerStatus["authorization"];
      error?: string;
      errorCode?: string;
      failureKind?: McpServerStatus["failureKind"];
      protocolEra?: McpServerStatus["protocolEra"];
      serverRequestId?: string;
      toolCount?: number;
    } = {},
  ): McpServerStatus {
    return {
      status,
      transport: config.type,
      toolCount: extra.toolCount ?? 0,
      updatedAt: new Date().toISOString(),
      authorization: extra.authorization,
      error: extra.error,
      errorCode: extra.errorCode,
      failureKind: extra.failureKind,
      protocolEra: extra.protocolEra,
      serverRequestId: extra.serverRequestId,
    };
  }
}

/**
 * Unavailable but retain directory records: authorization ends before completion, or the server from builtin exceeds the automatic restart limit.
 * The tool remains in the session view and will perform admission reconnection next time; otherwise the directory will be cleared if it fails.
 */
function retainsCatalog(config: McpServerConfig, status: McpServerStatus): boolean {
  return (
    status.failureKind === "oauth_authorization_failed" ||
    (status.failureKind === "unexpected_disconnect" && config.source?.kind === "builtin")
  );
}

function connectionErrorCode(error: unknown): string | undefined {
  if (error instanceof McpTimeoutError) return "CONNECT_TIMEOUT";
  if (!error || typeof error !== "object") return undefined;
  // Internal group names are not endpoint error codes; only structured diagnostics are read, not guessed from error text.
  const diagnostic = error as { status?: unknown; code?: unknown; cause?: { code?: unknown } };
  const code = diagnostic.status ?? diagnostic.code ?? diagnostic.cause?.code;
  return typeof code === "string" || typeof code === "number" ? String(code) : undefined;
}

function mcpRequestMeta(request: McpCallToolRequest): Record<string, unknown> {
  // nodeRepl.requestMeta exposed. PixCode All MCP servers can ignore these extended keys; node_repl browser
  // bridge uses them as the only association basis to return to the current BrowserControlPort session. runtime_scope
  // It cannot be guessed from the child session id, it must be explicitly passed through by the runtime of the actual execution tool.
  const requestContext = {
    ...(request.trace ? { trace_id: request.trace.traceId } : {}),
    ...(request.trace?.spanId ? { span_id: request.trace.spanId } : {}),
    ...(request.trace?.parentSpanId ? { parent_span_id: request.trace.parentSpanId } : {}),
    ...(request.trace?.sessionId ? { session_id: request.trace.sessionId } : {}),
    // subagent / The workflow subagent is called with the top-level session from which it is derived, and the server shared by the workspace is based on this
    // Let child agents share state with the parent session (documentation plugin view panel spec §8.2).
    ...(request.trace?.rootSessionId ? { root_session_id: request.trace.rootSessionId } : {}),
    ...(request.trace?.turnId ? { turn_id: request.trace.turnId } : {}),
    ...(request.runtimeScope ? { runtime_scope: request.runtimeScope } : {}),
    ...(request.workspacePath ? { workspace_path: request.workspacePath } : {}),
    ...(request.workspaceIdentity ? { workspace_identity: request.workspaceIdentity } : {}),
    ...(request.workspaceKey ? { workspace_key: request.workspaceKey } : {}),
    ...(request.remoteSessionId ? { remote_session_id: request.remoteSessionId } : {}),
    ...(request.clientMode ? { client_mode: request.clientMode } : {}),
    ...(request.deliveryKind ? { delivery_kind: request.deliveryKind } : {}),
    ...(request.turnId && !request.trace?.turnId ? { turn_id: request.turnId } : {}),
  };
  return {
    ...requestContext,
    "com.pixcode/request-context": requestContext,
  };
}

function resolveVersionNegotiationMode(config: McpServerConfig): VersionNegotiationMode {
  if (config.protocolVersion === "2026-07-28") return { pin: "2026-07-28" };
  // The deprecated SSE transport itself only carries legacy era; explicit modern pins should still fail and cannot be downgraded silently.
  if (config.type === "sse") return "legacy";
  if (config.protocolVersion === "legacy") return "legacy";
  return "auto";
}

/**
 * Stable identification of SDK version negotiation (server/discover probe for auto/pin) failure.
 *
 * Structured judgment, prohibiting matching of wrong text:
 * - `SdkError(SdkErrorCode.EraNegotiationFailed)`: probe hard failure (including non-standard legacy server)
 *   malformed 200 response, the transport layer Zod verification fails + normalizeReply falls into the network-error branch);
 * - `UnsupportedProtocolVersionError`: recognized modern error, pin version is not accepted by the server.
 */
function isProtocolNegotiationFailure(error: unknown): boolean {
  if (SdkError.isInstance(error) && error.code === SdkErrorCode.EraNegotiationFailed) {
    return true;
  }
  if (UnsupportedProtocolVersionError.isInstance(error)) return true;
  const cause = (error as { cause?: unknown } | undefined)?.cause;
  if (cause !== undefined && cause !== error) {
    return isProtocolNegotiationFailure(cause);
  }
  return false;
}

function formatVersionNegotiationMode(config: McpServerConfig): string {
  const mode = resolveVersionNegotiationMode(config);
  return typeof mode === "object" ? mode.pin : mode;
}

function resolveVersionNegotiation(
  config: McpServerConfig,
  timeoutMs: number,
): VersionNegotiationOptions {
  const mode = resolveVersionNegotiationMode(config);
  if (mode === "legacy") return { mode };

  // There is no legacy fallback for pin, and probe is the only initialize path; the 5 seconds of auto are used.
  // The upper limit of protection will ignore the long connection budget of the server and silently remove node_repl from the tool pool if the cold start is normal but exceeds 5 seconds.
  const probeTimeoutMs =
    typeof mode === "object"
      ? Math.max(1, Math.floor(timeoutMs))
      : Math.min(MAX_MCP_VERSION_PROBE_TIMEOUT_MS, Math.max(1, Math.floor(timeoutMs / 2)));

  return {
    mode,
    probe: {
      // Reason: SDK's stdio auto/pin will start disposable sibling first; if the SDK default value of 60s is used,
      // PixCode's total connection timeout may end first and leave the probe remaining, without leaving any budget for legacy initialize.
      timeoutMs: probeTimeoutMs,
    },
  };
}

function createOAuthAuthorizationStatus(
  context: McpOAuthAuthorizationContext,
): NonNullable<McpServerStatus["authorization"]> {
  return {
    type: "oauth_authorization_code",
    authorizationUrl: context.authorizationUrl,
    startedAt: new Date().toISOString(),
  };
}

function resolveAuthorizationCodeOAuthConfig(
  config: McpServerConfig,
): AuthorizationCodeOAuthConfig | undefined {
  if (config.type === "stdio") return undefined;
  // Official authentication and MCP OAuth are mutually exclusive. Must precede all existing branches:
  // The official MCP neither writes the oauth field nor prohibits static authorization headers. If this is not short-circuited, you will fall into
  // The authorization_code below causes the MCP authorization UI to pop up when 401 is issued - and the official authentication fails.
  // It can only be solved by PixCode's own login/package, and cannot be solved by the target MCP's OAuth authorization.
  if (isOfficialAuthConfig(config)) return undefined;
  if (config.oauth?.type === "authorization_code") return config.oauth;
  if (config.oauth?.type === "client_credentials") return undefined;
  if (hasAuthorizationHeader(config.headers)) return undefined;

  // New HTTP/SSE MCP usually only saves the URL; OAuth support should be provided by the server
  // WWW-Authenticate / discovery is triggered, and the oauth field cannot be required to be pre-written in the configuration.
  return {
    type: "authorization_code",
  };
}

/**
 * True if auth.type/provider is an exact hit and provenance exists; if provenance is missing, it means it is not a Plugin loader
 * Output configuration.
 *
 * Covering both http and stdio forms - the certificate delivery channels of the two are different, but "whether it is officially authenticated"
 * The judgment is of the same origin. If the caller only cares about a certain form, it needs to determine `config.type` by itself (such as createOfficialAuthFetch
 * Only handles http, _meta injection only handles stdio).
 */
function isOfficialAuthConfig(config: McpServerConfig): boolean {
  return (
    (config.type === "http" || config.type === "stdio") &&
    config.auth?.type === "pixcode_official" &&
    config.auth.provider === "jwt_token" &&
    config.official !== undefined
  );
}

function hasAuthorizationHeader(headers: Record<string, string> | undefined): boolean {
  if (!headers) return false;
  return Object.keys(headers).some((name) => name.toLowerCase() === "authorization");
}

function createBoundedTextBuffer(maxChars: number): {
  append(text: string): void;
  read(): string;
} {
  let value = "";
  let truncated = false;
  return {
    append(text: string) {
      if (!text) return;
      value = `${value}${text}`;
      if (value.length > maxChars) {
        value = value.slice(-maxChars);
        truncated = true;
      }
    },
    read() {
      // Tail truncation may cut VE_SPEECH_MCP_TOKEN=... into KEN=..., and the key name regularization will not match and the value will be leaked.
      // After truncation, discard the fragments of the first line to ensure that every line seen by desensitization is complete.
      // Line boundaries contain \r (the progress bar is only refreshed with \r). When there is no line break at the end (single very long line),
      // Whitespace/delimiters may be inside quoted credential values ​​(KEN="a b" for b), restoring from there would lose the keyname and quote context leaking the suffix,
      // No output is performed without reliable field boundaries, only transmission errors are retained.
      if (!truncated) return value;
      const lineEnd = value.search(/[\r\n]/);
      return lineEnd < 0 ? "" : value.slice(lineEnd + 1);
    },
  };
}

function sanitizeMcpStdioStderr(text: string): string {
  text = stripVTControlCharacters(text);
  // Plug-ins often prefix sensitive environment variables, such as API_TOKEN, VE_SPEECH_MCP_TOKEN, and cannot only match bare tokens.
  const sensitiveKey = String.raw`(?:[a-z0-9_.-]*[_-])?(?:api[_-]?key|access[_-]?key|secret(?:[_-]?key)?|private[_-]?key|token|password|passwd|pass|mysql_pass|mysql_password)`;
  let result = text.replace(/(bearer\s+)[^\s"']+/gi, "$1[Redacted]");
  result = result.replace(
    /(\bauthorization\b\s*[:=]\s*)(bearer\s+)?[^\r\n]+/gi,
    (_match, prefix: string, bearer: string | undefined) =>
      `${prefix}${bearer ? "Bearer " : ""}[Redacted]`,
  );
  result = result.replace(new RegExp(`([?&]${sensitiveKey}=)[^&\\s]+`, "gi"), "$1[Redacted]");
  // Credentials in quotes may contain spaces or escaped quotes and must be replaced in their entirety, not just the first word.
  const quotedValue = String.raw`(["'])(?:\\.|(?!\2)[^\\\r\n])*\2`;
  result = result.replace(
    new RegExp(String.raw`(["']${sensitiveKey}["']\s*:\s*)${quotedValue}`, "gi"),
    "$1$2[Redacted]$2",
  );
  result = result.replace(
    new RegExp(String.raw`(\b${sensitiveKey}\b\s*[:=]\s*)${quotedValue}`, "gi"),
    "$1$2[Redacted]$2",
  );
  result = result.replace(
    new RegExp(`(\\b${sensitiveKey}\\b\\s*[:=]\\s*)(["']?)[^\\s"',;)}]+`, "gi"),
    "$1$2[Redacted]",
  );
  return result.replace(/([a-z][a-z0-9+.-]*:\/\/)[^:\s/@]+:[^@\s/]+@/gi, "$1[Redacted]@");
}

function getStdioTransportPid(transport?: McpTransport): number | undefined {
  if (!(transport instanceof StdioClientTransport)) return undefined;
  const pid = transport.pid;
  return typeof pid === "number" && Number.isInteger(pid) && pid > 0 ? pid : undefined;
}

function getStdioTransportExitInfo(transport?: McpTransport):
  | {
      exitCode: number | null;
      signal: NodeJS.Signals | null;
    }
  | undefined {
  return transport instanceof ProcessTreeStdioClientTransport ? transport.processExit : undefined;
}

function isStdioTransportProcessAlive(transport?: McpTransport): boolean {
  return transport instanceof ProcessTreeStdioClientTransport && transport.processAlive;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// The server returns a JSON-RPC error response (numeric code) indicating that the request went through and the connection is alive;
// SDK local error (SdkError, string code: REQUEST_TIMEOUT / CONNECTION_CLOSED / NOT_CONNECTED
// / SEND_FAILED) means that the transport has been disconnected. Code type judgment covers the situation when instanceof fails in multiple SDK instances.
function isPeerAnsweredError(error: unknown): boolean {
  if (error instanceof ProtocolError) return true;
  return isRecord(error) && typeof error.code === "number";
}

export {
  createDynamicMcpConfigSource,
  createMcpConfigSourceRegistry,
  type McpConfigSourceRegistry,
  type McpConfigurationSourceOptions,
} from "./config-source.js";
export { clearMcpServerOAuthCredentials } from "./oauth.js";

/** Reconnection and directory refresh share the same ability to cancel backoff; it only controls the retry frequency and does not undertake status synchronization. */
function waitForMcpRetry(ms: number, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", abort, { once: true });
  });
}
