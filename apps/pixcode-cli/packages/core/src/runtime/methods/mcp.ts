import {
  getCapturedPixCodeCuaBrokerCredentials,
  PIXCODE_CUA_OFFICIAL_MCP_NAMESPACE_NAME,
  PIXCODE_CUA_OFFICIAL_PLUGIN_ID,
  PIXCODE_CUA_PLUGIN_AUTHORITY_ENV_KEY,
  PIXCODE_PLUGIN_ID_ENV_KEY,
} from "@pixcode/shared";
import { createToolRegistry, registerMcpTools, traceContextToLogContext } from "../deps.js";
import type {
  McpConnectionSnapshot,
  McpPort,
  McpServerConfig,
  Model,
  TraceContext,
} from "../deps.js";
import type { AgentRuntimeInternal, McpServerStatusFacts } from "../internal.js";
import type { AgentRuntimeConfig } from "../types.js";
import {
  classifyServer,
  mcpUnavailableReason,
  type McpServerClass,
  type McpSession,
  type McpSessionView,
} from "../../mcp/runtime/session.js";
import { selectMcpTools, PIXCODE_CUA_CANONICAL_MODEL_PREFIX } from "../../mcp/index.js";
import { isMcpToolName, MCP_TOOL_NAME_PREFIX, toModelVisibleMcpNamePart } from "../../mcp/name.js";
import type { McpServerWaitPort, ToolEntry } from "../../tool/types.js";
import { resolveToolSearchMode } from "../../tool/search/exposure.js";
import { collectToolSearchHistory } from "../../tool/search/history.js";
import { sanitizeMcpDiagnostic } from "../../tool/search/mcp-diagnostics.js";
import type { RegularTurnLoopState } from "./turn-loop-state.js";
import type { ToolSearchExecutionContext, WaitForMcpServersOutput } from "@pixcode/contracts";
import {
  WAIT_FOR_MCP_SERVERS_TOOL_NAME,
  resolveMcpToolVisibility,
  type McpToolDefinition,
  type McpServerToolSnapshot,
  type PluginReferenceCatalog,
} from "@pixcode/contracts";

/** WaitForMcpServers Wait for the upper limit of the target leaving the connected state. */
const MCP_SERVER_WAIT_MS = 5_000;
/** The budget for the first connection of the server to which the MCP tool belongs is not registered; the calls in the same assistant reply are shared. */
const MCP_PENDING_TOOL_WAIT_MS = 10_000;
/** The upper limit of the number of used budget records by reply; when exceeded, the oldest record will be deleted. */
const MCP_PENDING_TOOL_WAIT_RESPONSE_LIMIT = 50;

export async function refreshWorkspaceTrustAdmission(
  runtime: AgentRuntimeInternal,
  traceContext: TraceContext,
): Promise<void> {
  try {
    await runtime.mcpPort?.refreshWorkspaceTrustAdmission?.();
  } catch (error) {
    // Prompt publishing failure cannot block ordinary chats; execution permissions are still independently checked by the MCP gate.
    runtime.logger?.warn("MCP trust admission publication failed", {
      ...traceContextToLogContext(traceContext),
      event: "mcp.trust.admission.failed",
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Only servers that carry both the official plugin id injected by the resolver and the private authority of this process can be shared.
 * Computer Use Project License. The server name, tool name and manifest env can all be forged by third parties and cannot be used alone as a basis for trust.
 */
export function computeOfficialCuaServerNames(
  servers: Record<string, McpServerConfig>,
  trustedServerNames: ReadonlySet<string>,
): Set<string> {
  const expectedAuthority = getCapturedPixCodeCuaBrokerCredentials().pluginAuthority;
  const names = new Set<string>();
  if (!expectedAuthority) return names;

  for (const [name, config] of Object.entries(servers)) {
    if (!trustedServerNames.has(name)) continue;
    if (config.type !== "stdio") continue;
    if (
      config.env?.[PIXCODE_PLUGIN_ID_ENV_KEY]?.trim().toLowerCase() !==
        PIXCODE_CUA_OFFICIAL_PLUGIN_ID ||
      config.env?.[PIXCODE_CUA_PLUGIN_AUTHORITY_ENV_KEY]?.trim() !== expectedAuthority
    ) {
      continue;
    }
    names.add(name);
  }
  return names;
}

export function startMcpStartup(
  this: AgentRuntimeInternal,
  _traceContext: TraceContext,
): Promise<McpConnectionSnapshot> | undefined {
  return this.mcpSession?.start();
}

export async function initializeMcp(
  this: AgentRuntimeInternal,
  traceContext: TraceContext,
  options: { background?: boolean } = {},
): Promise<McpSessionView | undefined> {
  const session = this.mcpSession;
  const port = this.mcpPort;
  if (!session || !port) return;
  // The admission reading of the first input is completed with the first initialization; before the repair, this reading was missed after changing to prepare the view for each step.
  // The pending review prompt in the workspace will not appear until the second input. Subsequent reads are triggered by real new input from turn / steering.
  if (!this.mcpTrustAdmissionRead) {
    this.mcpTrustAdmissionRead = true;
    await refreshWorkspaceTrustAdmission(this, traceContext);
  }
  await session.prepare(options.background === true);
  if (this.shuttingDown) return;
  const view = session.read();
  this.mcpServerStatusFacts = computeMcpServerStatusFacts(view.configuration, view.servers);
  const officialCuaServerNames = computeOfficialCuaServerNames(
    view.configuration.servers ?? {},
    new Set(view.configuration.trustedOfficialCuaServerNames ?? []),
  );
  const admitted = new Set(
    [
      ...selectMcpTools(view.tools, {
        allowedTools: this.config.toolAllowlist,
        disallowedTools: this.config.toolDisallowlist,
        officialCuaServerNames,
      }),
    ].map((tool) => tool.name),
  );
  const deniedTools = [...selectMcpTools(view.tools, { officialCuaServerNames })]
    .map((tool) => tool.name)
    .filter((name) => !admitted.has(name));
  if (deniedTools.length) this.mcpServerStatusFacts.deniedTools = deniedTools;
  const signature = mcpToolsSignature(view.tools);
  if (signature === this.mcpToolsSignature) return view;
  for (const name of this.registeredMcpToolNames ?? []) this.registry.unregister(name);
  this.registeredMcpToolNames = registerMcpTools(
    this.registry,
    port,
    view.tools,
    mcpToolRegistration(this, session, officialCuaServerNames),
  );
  for (const name of this.registeredMcpToolNames) {
    const serverName = this.registry.get(name)?.metadata.mcpPresentation?.serverName;
    if (serverName) this.offeredMcpTools.set(name, serverName);
  }
  this.mcpToolsSignature = signature;
  this.invalidateToolCache();
  this.logger?.info("MCP tool snapshot applied", {
    ...traceContextToLogContext(traceContext),
    event: "mcp.tools.snapshot_applied",
    module: "core.runtime",
    registeredToolCount: this.registeredMcpToolNames.length,
    serverCount: Object.keys(view.servers).length,
    status: "completed",
  });
  return view;
}

/**
 * Classify each server in configuration order. The pool registers connecting records synchronously at the beginning of startup.
 * So no record indicating that the lease has been released or has not been initiated is not reported to the model.
 */
function computeMcpServerStatusFacts(
  mcp: AgentRuntimeConfig["mcp"],
  snapshot: Record<string, McpServerToolSnapshot>,
): McpServerStatusFacts {
  const facts: McpServerStatusFacts = { pending: [], needsAuth: [], failed: [], sources: {} };
  for (const name of new Set([...Object.keys(mcp?.servers ?? {}), ...Object.keys(snapshot)])) {
    const status = snapshot[name]?.status;
    const serverClass = classifyServer(mcp ?? {}, name, status);
    facts.sources[name] = serverClass;
    // Background recovery is still pending; a failed promise that "the next user message will be retried" cannot be generated.
    if (serverClass === "pending") facts.pending.push(name);
    else if (serverClass === "needs_auth") facts.needsAuth.push(name);
    else if (serverClass === "failed" && status)
      // Use the same diagnostic fact for comparison and display to avoid control character differences triggering duplicate announcements with the same content.
      facts.failed.push({
        name: sanitizeMcpDiagnostic(name),
        ...(status.errorCode === undefined
          ? {}
          : { errorCode: sanitizeMcpDiagnostic(status.errorCode) }),
        ...(status.error === undefined ? {} : { error: sanitizeMcpDiagnostic(status.error) }),
      });
  }
  return facts;
}

/** step registration and execution-time late resolution share the same set of permissions: name, allow/deny, official CUA determination and execution-time real-time resolution. */
function mcpToolRegistration(
  runtime: AgentRuntimeInternal,
  session: McpSession,
  officialCuaServerNames: ReadonlySet<string>,
) {
  return {
    allowedTools: runtime.config.toolAllowlist,
    disallowedTools: runtime.config.toolDisallowlist,
    officialCuaServerNames,
    pluginIdByServerName: buildPluginIdByServerName(runtime.config.pluginReferenceCatalog),
    resolveLiveDescriptor: (descriptor: McpToolDefinition, signal?: AbortSignal) =>
      session.resolve(descriptor, signal),
  };
}

/**
 * The reason suffix for the error reported by the unregistered tool. When the main agent provides WaitForMcpServers in this request and the server to which it belongs is still connected,
 * Prompt to wait first; otherwise, only the current status of the server to which the MCP tool provided in this session will be described, and the other names will keep the original error report.
 * Before the repair, the model only saw "No such tool available", and it was impossible to distinguish between server disconnection and tool offline.
 */
export function describeUnavailableMcpTool(
  runtime: AgentRuntimeInternal,
  toolName: string,
  model?: Model,
): string {
  const view = runtime.mcpSession?.read();
  if (!view) return "";
  const connecting =
    runtime.config.taskType !== "subagent_child" && isMcpServerWaitOffered(runtime, model)
      ? findServersOfTool(view, toolName).find(
          (name) =>
            classifyServer(view.configuration, name, view.servers[name]?.status) === "pending",
        )
      : undefined;
  if (connecting)
    return `. The MCP server '${connecting}' is still connecting. Call ${WAIT_FOR_MCP_SERVERS_TOOL_NAME} to wait for it, then try again.`;
  const serverName = runtime.offeredMcpTools.get(toolName);
  if (!serverName) return "";
  return `. ${mcpUnavailableReason(
    classifyServer(view.configuration, serverName, view.servers[serverName]?.status),
    serverName,
  )}`;
}

/**
 * WaitForMcpServers Whether to enter the tool list. When ToolSearch is available, the server in the connection is announced by the announcement, and it is not provided;
 * Otherwise this step status fact is pending, or provided when the master agent request has already been sent to it (latched).
 * Status facts are only refreshed during normal step preparation, so retries and continuations will see the same list.
 */
export function isMcpServerWaitOffered(runtime: AgentRuntimeInternal, model?: Model): boolean {
  // The tool list (allowlist) may not register it; if it is not registered, the error suffix will not allow the model to call it.
  if (!runtime.registry.has(WAIT_FOR_MCP_SERVERS_TOOL_NAME)) return false;
  if (model && resolveToolSearchMode(model, runtime.config.toolSearch?.mode) !== "off")
    return false;
  return runtime.mcpServerWaitDeclared || (runtime.mcpServerStatusFacts?.pending.length ?? 0) > 0;
}

/**
 * The main agent's ordinary request is latched after sending WaitForMcpServers: the tool list remains unchanged after the server is connected, and the cache prefix remains unchanged.
 * The sub-agent does not latch and only determines based on its own pending status.
 */
export function latchMcpServerWait(
  runtime: AgentRuntimeInternal,
  tools: readonly { name: string }[],
): void {
  if (runtime.config.taskType === "subagent_child") return;
  if (tools.some((tool) => tool.name === WAIT_FOR_MCP_SERVERS_TOOL_NAME))
    runtime.mcpServerWaitDeclared = true;
}

function mcpServerNames(view: McpSessionView): string[] {
  return [
    ...new Set([...Object.keys(view.configuration.servers ?? {}), ...Object.keys(view.servers)]),
  ];
}

/** The server segment in the canonical name prefix of the official CUA tool; the connection record name has the plug-in namespace. */
const OFFICIAL_CUA_MODEL_SERVER_PART = PIXCODE_CUA_CANONICAL_MODEL_PREFIX.slice(
  MCP_TOOL_NAME_PREFIX.length,
  -"__".length,
);

/** Match by configuration name or model visible name; official CUA also recognizes the server segment in the canonical name. */
function matchesMcpServerName(serverName: string, requested: string): boolean {
  const part = toModelVisibleMcpNamePart(requested);
  return (
    serverName === requested ||
    toModelVisibleMcpNamePart(serverName) === part ||
    (serverName === PIXCODE_CUA_OFFICIAL_MCP_NAMESPACE_NAME &&
      part === OFFICIAL_CUA_MODEL_SERVER_PART)
  );
}

/** The connection record name corresponding to the server segment in the tool name (the visible name of the model does not contain "__"). */
function findServersOfTool(view: McpSessionView, toolName: string): string[] {
  if (!isMcpToolName(toolName)) return [];
  const part = toolName.slice(MCP_TOOL_NAME_PREFIX.length).split("__")[0];
  if (!part) return [];
  return Object.keys(view.servers).filter((name) => matchesMcpServerName(name, part));
}

/**
 * The port for WaitForMcpServers. Goal: Match by name when the name is passed in; otherwise, get all pending, and if there is no pending, get all failed ones.
 * server. Just wait for the target that is still connected (≤5 s), without initiating connection or authorization; then group according to the current classification.
 */
export function createMcpServerWaitPort(runtime: AgentRuntimeInternal): McpServerWaitPort {
  return {
    async waitForServers(servers, signal): Promise<WaitForMcpServersOutput> {
      const initial = runtime.mcpSession?.read();
      const classOf = (view: McpSessionView | undefined, name: string) =>
        view ? classifyServer(view.configuration, name, view.servers[name]?.status) : "absent";
      const names = initial ? mcpServerNames(initial) : [];
      const requested = servers?.length ? servers : undefined;
      const pending = names.filter((name) => classOf(initial, name) === "pending");
      const targets = requested
        ? names.filter((name) => requested.some((value) => matchesMcpServerName(name, value)))
        : pending.length
          ? pending
          : names.filter((name) => classOf(initial, name) === "failed");
      const startedAt = Date.now();
      await Promise.all(
        targets
          .filter((name) => pending.includes(name))
          .map((name) =>
            runtime.mcpPort?.waitForServer?.(name, { timeoutMs: MCP_SERVER_WAIT_MS, signal }),
          ),
      );
      const view = runtime.mcpSession?.read();
      const result: Omit<WaitForMcpServersOutput, "ready" | "isError"> = {
        connected: [],
        failed: [],
        stillPending: [],
        needsAuth: [],
        disabled: [],
        unknown: [],
      };
      const groupOf = {
        connected: result.connected,
        pending: result.stillPending,
        needs_auth: result.needsAuth,
        disabled: result.disabled,
        not_configured: result.unknown,
        // Configured servers with no connection records fall into failure.
        absent: result.failed,
        failed: result.failed,
      } satisfies Record<McpServerClass, string[]>;
      for (const name of targets) groupOf[classOf(view, name)].push(name);
      for (const value of requested ?? [])
        if (!targets.some((name) => matchesMcpServerName(name, value))) result.unknown.push(value);
      const ready =
        result.stillPending.length +
          result.failed.length +
          result.needsAuth.length +
          result.disabled.length +
          result.unknown.length ===
        0;
      runtime.logger?.debug("WaitForMcpServers finished", {
        event: "mcp.server_wait.completed",
        module: "core.runtime",
        waitedMs: Date.now() - startedAt,
        ready,
        targetCount: targets.length,
        pendingCount: result.stillPending.length,
        failedCount: result.failed.length,
      });
      return { ready, ...result, isError: !ready };
    },
  };
}

/**
 * MCP tool not available in this step registry: Return directly when the latest view is provided (the server is connected after the step). The server it belongs to is still there
 * Waiting for it when first connected (no directory yet): calls within the same reply share a 10 second budget; one time the full budget is used up and there are still no tools, this time
 * The connection is marked as exhausted and no further waits are made for it. The recovering server retains the directory and does not wait.
 */
export async function resolveUnregisteredMcpTool(
  runtime: AgentRuntimeInternal,
  toolName: string,
  options: { signal?: AbortSignal; responseId?: string },
): Promise<ToolEntry | undefined> {
  const session = runtime.mcpSession;
  const port = runtime.mcpPort;
  if (!session || !port || !isMcpToolName(toolName)) return undefined;
  const found = createLiveMcpToolEntry(runtime, session, port, toolName);
  if (found || !port.waitForServer) return found;
  const waiting = firstConnectionServers(runtime, session.read(), toolName);
  const { responseId } = options;
  const used = responseId ? (runtime.mcpPendingToolWaitByResponse.get(responseId) ?? 0) : 0;
  const budget = MCP_PENDING_TOOL_WAIT_MS - used;
  if (!waiting.length || budget <= 0) return undefined;
  const startedAt = Date.now();
  try {
    const results = await Promise.all(
      waiting.map(([name]) =>
        port.waitForServer!(name, { timeoutMs: budget, signal: options.signal }),
      ),
    );
    const entry = createLiveMcpToolEntry(runtime, session, port, toolName);
    // Determine whether the wait is full based on the wait result: the timer is truncated in milliseconds, and the wall clock may be 1 ms less.
    if (!entry && budget === MCP_PENDING_TOOL_WAIT_MS) {
      const servers = session.read().servers;
      waiting.forEach(([name, episode], index) => {
        if (results[index]?.timedOut && servers[name]?.status.updatedAt === episode)
          runtime.mcpPendingToolWaitExhausted.set(name, episode);
      });
    }
    return entry;
  } finally {
    if (responseId) recordPendingToolWait(runtime, responseId, used + Date.now() - startedAt);
  }
}

function createLiveMcpToolEntry(
  runtime: AgentRuntimeInternal,
  session: McpSession,
  port: McpPort,
  toolName: string,
): ToolEntry | undefined {
  // The temporary registry is only used for this search and does not replace the step registry or change the records of the provided tools.
  const view = session.read();
  const registry = createToolRegistry();
  registerMcpTools(
    registry,
    port,
    view.tools,
    mcpToolRegistration(
      runtime,
      session,
      computeOfficialCuaServerNames(
        view.configuration.servers ?? {},
        new Set(view.configuration.trustedOfficialCuaServerNames ?? []),
      ),
    ),
  );
  return registry.get(toolName);
}

/**
 * The server that is still connecting for the first time and has not exhausted its waiting time is accompanied by the identification of this connection (updatedAt of the connection status: newly created each time the connection is started,
 * The connection is only updated when the authorization link is published, which is then classified as needs_auth). First connection without directory: Recovering connections retain the directory.
 */
function firstConnectionServers(
  runtime: AgentRuntimeInternal,
  view: McpSessionView,
  toolName: string,
): Array<[name: string, episode: string]> {
  return findServersOfTool(view, toolName).flatMap((name): Array<[string, string]> => {
    const row = view.servers[name];
    return row &&
      row.tools === undefined &&
      classifyServer(view.configuration, name, row.status) === "pending" &&
      runtime.mcpPendingToolWaitExhausted.get(name) !== row.status.updatedAt
      ? [[name, row.status.updatedAt]]
      : [];
  });
}

function recordPendingToolWait(
  runtime: AgentRuntimeInternal,
  responseId: string,
  usedMs: number,
): void {
  const waits = runtime.mcpPendingToolWaitByResponse;
  // Map iterates in insertion order: re-insertion makes this reply the latest, and when the upper limit is exceeded, the oldest reply is deleted.
  waits.delete(responseId);
  waits.set(responseId, usedMs);
  for (const oldest of waits.keys()) {
    if (waits.size <= MCP_PENDING_TOOL_WAIT_RESPONSE_LIMIT) break;
    waits.delete(oldest);
  }
}

/** Live search only creates temporary projections and does not replace the executing batch registry. */
export function createLiveToolSearchContext(
  runtime: AgentRuntimeInternal,
  state: RegularTurnLoopState,
  context: ToolSearchExecutionContext,
): Pick<ToolSearchExecutionContext, "readLatest" | "waitForPending"> {
  const managed = new Set(runtime.registeredMcpToolNames);
  const resident = context.catalog.filter((tool) => !managed.has(tool.name));
  const { preCompactDiscoveredTools } = collectToolSearchHistory(state.turnRequestState.entries);
  return {
    readLatest: () => {
      const view = runtime.mcpSession?.read();
      const selected = selectMcpTools(view?.tools ?? [], {
        allowedTools: runtime.config.toolAllowlist,
        disallowedTools: [
          ...(runtime.config.toolDisallowlist ?? []),
          ...(state.toolDisallowlist ?? []),
        ],
        officialCuaServerNames: computeOfficialCuaServerNames(
          view?.configuration.servers ?? {},
          new Set(view?.configuration.trustedOfficialCuaServerNames ?? []),
        ),
      });
      const catalog = [...selected]
        .filter(({ descriptor }) => resolveMcpToolVisibility(descriptor).includes("model"))
        .map(({ name, aliases, descriptor }) => ({
          name,
          aliases,
          description: descriptor.description,
          searchHint: descriptor.searchHint,
          mcp: { serverName: descriptor.serverName, toolName: descriptor.toolName },
          deferred:
            descriptor.alwaysLoad !== true &&
            !(context.mode === "local" && preCompactDiscoveredTools.has(name)),
        }))
        .sort((left, right) => left.name.localeCompare(right.name));
      const facts = computeMcpServerStatusFacts(view?.configuration, view?.servers ?? {});
      return {
        catalog: state.automationCreateLimitReached ? [] : [...resident, ...catalog],
        pending: facts.pending,
        failed: facts.failed,
      };
    },
    waitForPending: async (servers, timeoutMs, signal) => {
      await Promise.all(
        servers.map((name) => runtime.mcpPort?.waitForServer?.(name, { timeoutMs, signal })),
      );
    },
  };
}

/**
 * server name → plugin stable id. The mcpServerNames of the disabled plug-in in the catalog is empty and naturally does not participate;
 * The server names of conflicting plug-ins with the same name are different from each other (with plug-in name prefix), and no additional deduplication is required.
 */
function buildPluginIdByServerName(
  catalog: PluginReferenceCatalog | undefined,
): ReadonlyMap<string, string> {
  const map = new Map<string, string>();
  for (const plugin of catalog?.plugins ?? []) {
    for (const serverName of plugin.mcpServerNames) map.set(serverName, plugin.pluginId);
  }
  return map;
}

function mcpToolsSignature(descriptors: readonly McpToolDefinition[]): string {
  return (
    descriptors
      // Schemas, permission annotations, and exposure policy changes with unchanged names must also replace definitions.
      .map((tool) => JSON.stringify(tool))
      .sort()
      .join("\n")
  );
}
