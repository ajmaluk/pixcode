import { clearMcpServerOAuthCredentials } from "@pixcode/adapters/mcp";
import { createWorkspaceMcpTrust } from "../workspace-mcp-trust/index.js";
import {
  pixcodeMcpDisconnectParamsSchema,
  pixcodeMcpDisconnectResultSchema,
  pixcodeMcpListParamsSchema,
  pixcodeMcpListResultSchema,
  pixcodeWorkspaceMcpTrustParamsSchema,
  type PixCodeMcpDisconnectResult,
  type PixCodeMcpListResult,
  type PixCodeWorkspaceMcpTrustResult,
} from "@pixcode/shared";
import { createConfig, resolvePath } from "@pixcode/adapters/config";
import type { Logger, McpConnectionSnapshot, McpPort, McpServerStatus } from "@pixcode/contracts";
import {
  listMcpServerStatuses,
  omitMcpServers,
  resolveTrustedOfficialCuaServerNames,
} from "../mcp-config.js";
import { StartupTimer, startupNow } from "../startup-logging.js";
import { getCliStorageRoot } from "../app/paths.js";
import { resolveStartupPlugins } from "../app/startup-marks.js";
import { protocolMcpServersToRuntimeMcpConfig } from "./protocol-mcp-config.js";
import { parseParams, type PixCodeProtocolAgentServerContext } from "./server-types.js";

const noopLogger: Logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
  child: () => noopLogger,
};

const MCP_OAUTH_AUTHORIZATION_STATUS_WAIT_MS = 5_000;
const MCP_OAUTH_AUTHORIZATION_STATUS_POLL_MS = 100;
const MCP_OAUTH_CONNECTING_SETTLE_WAIT_MS = 2_500;

export async function listMcpServers(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
): Promise<PixCodeMcpListResult> {
  const params = parseParams(pixcodeMcpListParamsSchema, rawParams);
  const workingDirectory = params.workspace.workspacePath;
  const configResult = createConfig({
    env: context.deps.env,
    workingDirectory,
  });
  const cliStorageRoot = getCliStorageRoot(resolvePath(configResult.config.storage.dir));
  const startupTimer = new StartupTimer(
    context.logger ?? noopLogger,
    {
      module: "bootstrap.pixcode_protocol.mcp",
      workspaceKey: params.workspace.workspaceKey,
      workspacePath: params.workspace.workspacePath,
    },
    startupNow(),
  );
  const pluginOutcome = await resolveStartupPlugins({
    cliStorageRoot,
    configResult,
    env: context.deps.env,
    logger: context.logger,
    options: {
      pluginPreparation: context.deps?.pluginPreparation,
      pluginDiscovery: context.deps?.pluginDiscovery,
      runtimeConfig: {
        memory: { workspaceIdentity: params.workspace.workspaceIdentity },
        remoteSessionId: params.workspace.remoteSessionId,
      },
    },
    startupTimer,
    workingDirectory,
  });
  const explicitMcpServersProvided = params.mcpServers !== undefined;
  const explicitRuntimeMcp = protocolMcpServersToRuntimeMcpConfig(params.mcpServers);
  const configuredMcpServers = {
    ...pluginOutcome.mcpServers,
    // The local MCP list of the settings page is parsed by desktop main `.pixcode` / `.agents` fallback,
    // The session runtime also uses this batch of params.mcpServers. mcp/list can no longer rely solely on agent createConfig.
    // Otherwise the `.agents` fallback line will be missing the status snapshot and will be mistakenly highlighted in red by the UI.
    ...(explicitMcpServersProvided
      ? (explicitRuntimeMcp?.servers ?? {})
      : configResult.config.mcp.servers),
  };
  const trustedOfficialCuaServerNames = resolveTrustedOfficialCuaServerNames(
    configuredMcpServers,
    pluginOutcome.mcpServers,
  );
  const authority = createWorkspaceMcpTrust({
    workingDirectory,
    workspaceIdentity: params.workspace.workspaceIdentity,
    env: context.deps.env,
  });
  const reviews = await authority.inspect();
  const untrustedProjectMcpServers = new Set(
    Object.entries(reviews)
      .filter(([, review]) => !review.trusted)
      .map(([name]) => name),
  );
  for (const [name, config] of Object.entries(configuredMcpServers)) {
    if (!config.source && configResult.sources.mcp.serverSources[name] === "project") {
      configuredMcpServers[name] = { ...config, source: { kind: "workspace" } };
    } else if (!config.source && configResult.sources.mcp.serverSources[name] === "user") {
      configuredMcpServers[name] = { ...config, source: { kind: "user" } };
    }
  }
  const withReviews = async (statuses: Record<string, McpServerStatus>) => {
    for (const [name, review] of Object.entries(await authority.inspect())) {
      const config = configuredMcpServers[name];
      if (
        config?.source?.kind === "user" ||
        config?.source?.kind === "plugin" ||
        config?.source?.kind === "builtin"
      )
        continue;
      statuses[name] = {
        ...(statuses[name] ?? {
          status: "disconnected",
          transport: review.transport,
          toolCount: 0,
          updatedAt: new Date().toISOString(),
        }),
        ...(!review.configuredEnabled
          ? { status: "disabled" as const, toolCount: 0 }
          : !review.trusted
            ? { status: "untrusted" as const, toolCount: 0 }
            : {}),
        workspaceTrust: review,
      };
    }
    return statuses;
  };
  if (params.mode === "status") {
    // Read-only polling once took over the shared lease, canceling OAuth for other workspaces; only explicit connections allowed owner switching.
    const cached = context.deps.mcpPort && settingsPorts.get(context.deps.mcpPort);
    const current = cached?.workspaceKey === params.workspace.workspaceKey ? cached : undefined;
    await current?.ready;
    let statuses = await listMcpServerStatuses(
      current && !current.controller.signal.aborted ? current.port : undefined,
      configuredMcpServers,
      untrustedProjectMcpServers,
    );
    // When explicitly switched during a read, late snapshots of the shared lease are discarded to avoid stringing in the new owner's state.
    if (current?.controller.signal.aborted) {
      statuses = await listMcpServerStatuses(
        undefined,
        configuredMcpServers,
        untrustedProjectMcpServers,
      );
    }
    return projectMcpListResult(await withReviews(statuses));
  }

  const mcpPort = context.deps.mcpPort
    ? await settingsPort(context.deps.mcpPort, params.workspace.workspaceKey, authority)
    : undefined;
  if (mcpPort) {
    // OAuth polling has been isolated by mode=status; default/connect must continue with replace convergence,
    // Otherwise, when any server is waiting for authorization, configuration addition/deletion and stale MCP cleanup will be skipped.
    // The default /connect mode serves "re-detection" requests such as setting page refresh, while mcpPort is a process-level
    // `protocol-settings` lease; without revalidate, the connection pool will directly reuse the old entry and return the stale snapshot.
    // The stopped HTTP MCP will always show connected (uniformly verified and restored by the adapter).
    const connectPromise = mcpPort.connectConfiguredServers(
      omitMcpServers(
        configuredMcpServers,
        untrustedProjectMcpServers,
        trustedOfficialCuaServerNames,
      ),
      {
        // Once the OAuth interactive authorization generates authorizationUrl, the setting page connection task and trust change queue are released.
        // Avoid newly enabled plug-in MCP or newly added custom MCP from being queued and waiting for 300s for authorization to be completed before being connected.
        oauthAuthorizationTimeoutMs: MCP_OAUTH_AUTHORIZATION_STATUS_WAIT_MS,
        returnOnAuthorizationRequired: true,
        revalidate: true,
        workingDirectory,
        workspaceIdentity: params.workspace.workspaceIdentity,
      },
    );
    const pendingAuthorizationSnapshot = await waitForOAuthAuthorizationSnapshot(
      mcpPort,
      connectPromise,
    );
    if (pendingAuthorizationSnapshot) {
      void connectPromise.catch((error) => {
        context.logger?.warn("MCP background authorization connection failed", {
          error: error instanceof Error ? error.message : String(error),
          event: "mcp.authorization.background.failed",
          workspaceKey: params.workspace.workspaceKey,
          workspacePath: params.workspace.workspacePath,
        });
      });
      return projectMcpListResult(await withReviews(pendingAuthorizationSnapshot.statuses));
    }

    await connectPromise;
  }
  const statuses = await listMcpServerStatuses(
    mcpPort,
    configuredMcpServers,
    untrustedProjectMcpServers,
  );
  return projectMcpListResult(await withReviews(statuses));
}

function projectMcpListResult(statuses: Record<string, McpServerStatus>): PixCodeMcpListResult {
  // The runtime diagnostic code does not belong to the App state protocol; even if the value is undefined, direct transparent transmission will trigger strict schema rejection.
  // The three return paths share the same projection, only this internal field is removed, and the remaining public fields are still strictly verified.
  return pixcodeMcpListResultSchema.parse({
    statuses: Object.fromEntries(
      Object.entries(statuses).map(([name, { errorCode: _errorCode, ...status }]) => [
        name,
        status,
      ]),
    ),
  });
}

async function waitForOAuthAuthorizationSnapshot(
  mcpPort: McpPort,
  connectPromise: Promise<McpConnectionSnapshot>,
): Promise<McpConnectionSnapshot | undefined> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < MCP_OAUTH_AUTHORIZATION_STATUS_WAIT_MS) {
    const race = await Promise.race([
      connectPromise.then(
        (snapshot) => ({ kind: "completed" as const, snapshot }),
        (error: unknown) => ({ kind: "failed" as const, error }),
      ),
      delay(MCP_OAUTH_AUTHORIZATION_STATUS_POLL_MS).then(() => ({ kind: "poll" as const })),
    ]);

    if (race.kind === "completed") {
      return undefined;
    }
    if (race.kind === "failed") {
      throw race.error;
    }

    const statuses = await mcpPort.status();
    if (hasPendingOAuthAuthorization(statuses)) {
      const elapsedMs = Date.now() - startedAt;
      // When an OAuth server quickly generates an authorization link, the same batch of local stdio plug-in MCP (such as android-emulator/ios-simulator)
      // may still be <1s to build the tail section of the connection; wait within the short window for non- OAuth server Convergence first to avoid instant retrieval of the settings page connecting/disconnected.
      if (
        !hasOtherConnectingServers(statuses) ||
        elapsedMs >= MCP_OAUTH_CONNECTING_SETTLE_WAIT_MS
      ) {
        return {
          statuses,
          tools: await mcpPort.listTools(),
        };
      }
    }
  }

  const finalStatuses = await mcpPort.status();
  if (hasPendingOAuthAuthorization(finalStatuses)) {
    return {
      statuses: finalStatuses,
      tools: await mcpPort.listTools(),
    };
  }

  return undefined;
}

function hasPendingOAuthAuthorization(statuses: Record<string, McpServerStatus>): boolean {
  return Object.values(statuses).some((status) => Boolean(status.authorization?.authorizationUrl));
}

function hasOtherConnectingServers(statuses: Record<string, McpServerStatus>): boolean {
  return Object.values(statuses).some(
    (status) => status.status === "connecting" && !status.authorization?.authorizationUrl,
  );
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const settingsPorts = new WeakMap<
  McpPort,
  { workspaceKey: string; port: McpPort; controller: AbortController; ready: Promise<void> }
>();
async function settingsPort(
  raw: McpPort,
  workspaceKey: string,
  authority: ReturnType<typeof createWorkspaceMcpTrust>,
): Promise<McpPort> {
  const previous = settingsPorts.get(raw);
  if (previous?.workspaceKey === workspaceKey) {
    await previous.ready;
    return previous.port;
  }
  // The old OAuth can be completed after the switch; first invalidate the old gate, disabling it from continuing to write connections to the shared lease.
  previous?.controller.abort();
  const controller = new AbortController();
  const port = authority.guard(raw, controller.signal);
  // Cleanup only waits for the previous cleanup serially, not for OAuth; concurrent switching cannot be late in disconnecting the new workspace.
  const ready = (previous?.ready ?? Promise.resolve())
    .catch(() => undefined)
    .then(async () => {
      for (const name of Object.keys(await raw.status())) {
        if (controller.signal.aborted) return;
        await raw.disconnectServer(name);
      }
    });
  settingsPorts.set(raw, { workspaceKey, port, controller, ready });
  try {
    await ready;
  } catch (error) {
    // If the cleanup fails, the permanently rejected gate will not be cached; it will only revoke itself and cannot delete the new target that has been taken over.
    controller.abort();
    if (settingsPorts.get(raw)?.port === port) settingsPorts.delete(raw);
    throw error;
  }
  return port;
}

export async function setWorkspaceMcpTrust(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
): Promise<PixCodeWorkspaceMcpTrustResult> {
  const params = parseParams(pixcodeWorkspaceMcpTrustParamsSchema, rawParams);
  try {
    await createWorkspaceMcpTrust({
      workingDirectory: params.workspace.workspacePath,
      workspaceIdentity: params.workspace.workspaceIdentity,
      env: context.deps.env,
    }).decide(params.serverName, params.declarationDigest, params.trusted);
    // Like Hooks, active sessions are notified according to the workspace; the placed decision cannot be mistakenly reported as an authorization failure.
    const refreshes = await Promise.allSettled(
      [...context.sessions.values()]
        .filter((record) => record.workspace.workspaceKey === params.workspace.workspaceKey)
        .map((record) => record.app.reloadWorkspaceMcpTrust?.()),
    );
    if (refreshes.some((result) => result.status === "rejected")) {
      context.logger?.warn("MCP trust admission refresh failed", {
        event: "mcp.trust.admission.refresh.failed",
        workspaceKey: params.workspace.workspaceKey,
      });
    }
    return { accepted: true };
  } catch (error) {
  return {
    accepted: false,
    reasonCode:
      error instanceof Error && error.message === "workspace_mcp_declaration_changed"
        ? "workspace_mcp_declaration_changed"
        : "workspace_mcp_trust_unavailable",
  };
  }
}

export async function disconnectMcpServer(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
): Promise<PixCodeMcpDisconnectResult> {
  const params = parseParams(pixcodeMcpDisconnectParamsSchema, rawParams);
  const workingDirectory = params.workspace.workspacePath;
  const cached = context.deps.mcpPort ? settingsPorts.get(context.deps.mcpPort) : undefined;
  const port =
    cached && cached.workspaceKey === params.workspace.workspaceKey && !cached.controller.signal.aborted
      ? cached.port
      : context.deps.mcpPort;
  const status = port ? await port.disconnectServer(params.serverName) : undefined;

  if (params.clearOAuthCredentials) {
    const configResult = createConfig({
      env: context.deps.env,
      workingDirectory,
    });
    const cliStorageRoot = getCliStorageRoot(resolvePath(configResult.config.storage.dir));
    const pluginOutcome = await resolveStartupPlugins({
      cliStorageRoot,
      configResult,
      env: context.deps.env,
      logger: context.logger,
      options: {
        pluginPreparation: context.deps?.pluginPreparation,
        pluginDiscovery: context.deps?.pluginDiscovery,
        runtimeConfig: {
          memory: { workspaceIdentity: params.workspace.workspaceIdentity },
          remoteSessionId: params.workspace.remoteSessionId,
        },
      },
      startupTimer: new StartupTimer(
        context.logger ?? noopLogger,
        {
          module: "bootstrap.pixcode_protocol.mcp",
          workspaceKey: params.workspace.workspaceKey,
          workspacePath: params.workspace.workspacePath,
        },
        startupNow(),
      ),
      workingDirectory,
    });
    const serverConfig =
      configResult.config.mcp.servers[params.serverName] ??
      pluginOutcome.mcpServers[params.serverName];
    if (serverConfig && (serverConfig.type === "http" || serverConfig.type === "sse")) {
      await clearMcpServerOAuthCredentials({
        env: context.deps.env,
        oauth:
          serverConfig.oauth?.type === "authorization_code" ? serverConfig.oauth : undefined,
        serverName: params.serverName,
        serverUrl: serverConfig.url,
      });
    }
  }

  if (!status) {
    return pixcodeMcpDisconnectResultSchema.parse({ disconnected: true });
  }
  const { errorCode: _errorCode, ...snapshot } = status;
  return pixcodeMcpDisconnectResultSchema.parse({
    disconnected: true,
    status: snapshot,
  });
}
