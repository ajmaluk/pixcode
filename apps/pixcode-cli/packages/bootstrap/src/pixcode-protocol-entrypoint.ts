import { createNodePluginAdapter } from "@pixcode/adapters/plugins";
import { createOfficialPluginPreparation } from "./app/bundled-plugins.js";
import { resolvePixCodePlugins } from "./plugins.js";
import { createMcpTransportFetch } from "@pixcode/adapters";
import { createSharedPixCodeCredentialStore } from "@pixcode/adapters/auth";
import { createCredentialCipherBridge } from "@pixcode/shared/credential-security";
import { credentialCipherReplySchema, pixcodeProtocolMethods } from "@pixcode/shared";
import { createConfig, resolvePath } from "@pixcode/adapters/config";
import type { McpElicitationPort, McpNotificationPort } from "@pixcode/contracts";
import { createNodeModelSelectionFacade } from "@pixcode/provider-node";
import { createNodeLoggerFactory } from "@pixcode/adapters/logging";
import {
  createSkillCatalogSourceRegistry,
  type SkillCatalogSourceRegistry,
} from "@pixcode/adapters/skills/catalog";
import {
  createInMemoryMcpToolCatalog,
  createMcpAdapterConnectionPool,
  createMcpConfigSourceRegistry,
  createMcpTelemetryTracker,
  type McpConfigSourceRegistry,
  type McpConnectionPool,
  type McpTelemetryTracker,
} from "@pixcode/adapters/mcp";
import {
  pixcodeProtocolNotifications,
  type PixCodeMcpResourceSample,
  type PixCodeMcpTelemetryEvent,
} from "@pixcode/shared";
import { createNodeSessionDataFiles, type SqliteSessionStore } from "@pixcode/adapters/storage";
import { traceContextToLogContext, createRootTraceContext } from "@pixcode/contracts";
import type { McpPort, McpToolCatalogPort, ModelSelection } from "@pixcode/contracts";
import type { PresentationSurface } from "@pixcode/core";
import type { RunPixCodeProtocolAgentOptions, PixCodeAppOptions } from "./app/types.js";
import { createPixCodeApp } from "./app/create-app.js";
import {
  createNodeReplBrowserBroker,
  type NodeReplBrowserBroker,
} from "./app/node-repl-browser-broker.js";
import {
  openProtocolStartupStorage,
  prepareProtocolStartupStorage,
} from "./pixcode-protocol/storage-startup.js";
import { closeSessionStore, getSessionDbPath } from "./app/session-store.js";
import { resolveMcpNodeFallbackProvider } from "./app/mcp-node-fallback.js";
import { getCliStorageRoot, getPluginStorageRoot, getProjectMemoryRoot } from "./app/paths.js";
import { startProcessProviderRegistryRuntime } from "./app/process-provider-registry-runtime.js";
import { scheduleStartupLogRetentionCleanup } from "./log-retention.js";
import { resolveProcessProviderEndpointRoutingPort } from "./provider-endpoint-routing.js";
import { StartupTimer, startupNow } from "./startup-logging.js";
import { installPixCodeProtocolAiSdkWarningLogger } from "./pixcode-protocol/ai-sdk-warning-logger.js";
import {
  createOfficialCommandAuthHeadersPort,
  createOfficialMcpAuthHeadersPort,
  type OfficialMcpAuthRequestContext,
} from "./pixcode-protocol/official-mcp-auth-port.js";
import {
  createOfficialCommandEndpoint,
  type OfficialCommandEndpoint,
} from "./official-command-endpoint/index.js";
import {
  createOfficialMcpTrustedOriginRegistry,
  OFFICIAL_MCP_DEV_TRUSTED_ORIGINS_ENV,
  PIXCODE_WORKSPACE_IDENTITY_ENV,
  resolveRuntimePixCodeEndpointOrigin,
} from "@pixcode/shared";
import { PixCodeProtocolAgentServer } from "./pixcode-protocol/server.js";
import { PixCodeProtocolNdjsonConnection } from "./pixcode-protocol/transport.js";
import { cleanupProtocolRuntime } from "./pixcode-protocol/runtime-cleanup.js";
import { startProtocolResourceSampler } from "./pixcode-protocol/resource-sampler.js";
import { acquireProtocolStartupResource } from "./pixcode-protocol/startup-resource.js";
import { preparePixCodeTelemetryEnv, shutdownPixCodeTelemetry } from "./telemetry-bootstrap.js";
import type { PixCodeProcessResourceSampler } from "./process-resource-sampler.js";

export function applyProtocolPresentationSurface(
  options: Omit<PixCodeAppOptions, "providerRegistry">,
  presentationSurface: PresentationSurface,
): Omit<PixCodeAppOptions, "providerRegistry"> {
  return {
    ...options,
    runtimeConfig: {
      ...options.runtimeConfig,
      presentationSurface,
    },
  };
}

/**
 * Once the process-level Registry is in place, it is the model source of truth for the current Environment.
 *
 * The old workspace snapshot no longer participates in Provider and Model execution.
 */
export function applyProtocolProviderRegistry(
  options: Omit<PixCodeAppOptions, "providerRegistry">,
  providerRegistry: PixCodeAppOptions["providerRegistry"],
  configuredDefaultModelSelection?: ModelSelection,
): PixCodeAppOptions {
  return {
    ...options,
    providerRegistry,
    ...(configuredDefaultModelSelection ? { configuredDefaultModelSelection } : {}),
  };
}

export async function runPixCodeProtocolAgent(
  options: RunPixCodeProtocolAgentOptions = {},
): Promise<void> {
  if (options.prepareStorageOnly) {
    const config = createConfig({ env: options.env });
    await prepareProtocolStartupStorage({
      dbPath: getSessionDbPath(config, options.cwd),
      input: options.input ?? process.stdin,
      output: options.output ?? process.stdout,
    });
    return;
  }
  const startupStartedAt = startupNow();
  const presentationSurface = options.presentationSurface ?? "terminal";
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;
  const loggerFactory = createNodeLoggerFactory({ env: options.env });
  const traceContext = createRootTraceContext({
    attributes: {
      entrypoint: "pixcode_protocol",
    },
  });
  const logger = loggerFactory.createLogger("pixcode").child({
    ...traceContextToLogContext(traceContext),
    module: "bootstrap.pixcode_protocol",
  });
  installPixCodeProtocolAiSdkWarningLogger(logger);
  const startupTimer = new StartupTimer(
    logger,
    {
      ...traceContextToLogContext(traceContext),
      module: "bootstrap.pixcode_protocol",
      startupKind: "pixcode_protocol_agent",
    },
    startupStartedAt,
  );
  startupTimer.start("PixCode Protocol agent startup started", {
    context: { version: options.version },
    event: "pixcode_protocol.startup.started",
    stage: "start",
  });

  // Reason for repair: Originally, a total budget of 3 seconds was given to seed+discovery. After the timeout, the entire process did not load the plug-in until it was restarted.
  // The actual measured cold start of the seed official plug-in in Windows is about 3.0~3.1 seconds. The first startup after the plug-in version is upgraded will inevitably time out.
  // First disable the startup budget: seed and other locks are still held by the 15-second shared lock budget, and the single plug-in will be downgraded and rolled back to the old cache after timeout.
  const pluginPreparation = createOfficialPluginPreparation();
  let pluginDiscovery: ReturnType<typeof createNodePluginAdapter> | undefined;
  let pluginPrewarm: Promise<void> | undefined;
  let sessionStore: SqliteSessionStore | undefined;
  let serverForCleanup: PixCodeProtocolAgentServer | undefined;
  let nodeReplBrowserBroker: NodeReplBrowserBroker | undefined;
  let officialCommandEndpoint: OfficialCommandEndpoint | undefined;
  let mcpConnectionPool: McpConnectionPool | undefined;
  let credentialCipherBridge: ReturnType<typeof createProtocolCredentialCipher> | undefined;
  let mcpPort: McpPort | undefined;
  let mcpToolCatalogPort: McpToolCatalogPort | undefined;
  let mcpConfigSourceRegistry: McpConfigSourceRegistry | undefined;
  let skillCatalogSourceRegistry: SkillCatalogSourceRegistry | undefined;
  let mcpTelemetryTracker: McpTelemetryTracker | undefined;
  let mcpResourceSink: ((samples: PixCodeMcpResourceSample[]) => void) | undefined;
  let mcpTelemetrySink: ((event: PixCodeMcpTelemetryEvent) => void) | undefined;
  let processResourceSampler: PixCodeProcessResourceSampler | undefined;
  let providerRegistryRuntime:
    | Awaited<ReturnType<typeof startProcessProviderRegistryRuntime>>
    | undefined;
  try {
    // Database preparation precedes accounts, registries, and telemetry, so remote material waits are not mixed into migration gates.
    const configResult = createConfig({ env: options.env });
    sessionStore = await acquireProtocolStartupResource({
      signal: options.lifecycle?.signal,
      logger,
      disposeLate: (store) => closeSessionStore(store),
      create: () =>
        openProtocolStartupStorage({
          dbPath: getSessionDbPath(configResult),
          output,
          onProgress: (progress) =>
            logger.info("SQLite startup state", {
              event: "pixcode_protocol.startup.storage_state",
              ...progress,
            }),
        }),
    });
    pluginDiscovery = createNodePluginAdapter({
      storageRoot: getPluginStorageRoot(
        getCliStorageRoot(resolvePath(configResult.config.storage.dir)),
      ),
    });
    pluginPrewarm = resolvePixCodePlugins({
      pluginDiscovery,
      workspaceIdentity: (options.env ?? process.env)[PIXCODE_WORKSPACE_IDENTITY_ENV]?.trim(),
      env: options.env,
      logger,
      workingDirectory: options.cwd,
      pluginPreparation,
    }).then(
      () => undefined,
      (error: unknown) => {
        if (!pluginPreparation.signal.aborted)
          logger.warn("Plugin startup preparation failed", {
            event: "pixcode_protocol.plugins.prewarm.failed",
            errorType: error instanceof Error ? error.name : typeof error,
          });
      },
    );
    const runtimeEnv = options.env ?? process.env;
    options.lifecycle?.signal.throwIfAborted();
    providerRegistryRuntime = await acquireProtocolStartupResource({
      signal: options.lifecycle?.signal,
      logger,
      create: () => startProcessProviderRegistryRuntime(runtimeEnv),
      disposeLate: (runtime) => runtime.dispose(),
    });
    options.lifecycle?.signal.throwIfAborted();
    logger.info("Worker Provider Registry is ready", {
      accountRevision: providerRegistryRuntime.snapshot.sourceRevisions.account,
      configRevision: providerRegistryRuntime.snapshot.sourceRevisions.config,
      event: "pixcode_protocol.provider_registry.ready",
      module: "bootstrap.pixcode_protocol",
      providerCount: providerRegistryRuntime.snapshot.registry.providers.length,
    });
    const runtimeSurface = resolveProtocolRuntimeSurface(runtimeEnv);
    const telemetryEnv = await acquireProtocolStartupResource({
      signal: options.lifecycle?.signal,
      logger,
      disposeLate: () => shutdownPixCodeTelemetry(),
      create: () =>
        preparePixCodeTelemetryEnv(runtimeEnv, {
          cliVersion: options.version,
          productVersion: options.env?.PIXCODE_APP_VERSION,
          runtimeSurface,
        }),
    });
    const telemetryDeviceMid = telemetryEnv.PIXCODE_TELEMETRY_DEVICE_MID;
    mcpTelemetryTracker =
      configResult.config.features.mcp === false
        ? undefined
        : createMcpTelemetryTracker({
            idSalt: telemetryDeviceMid ?? traceContext.traceId,
            onEvent: (event) => mcpTelemetrySink?.(event),
            onResourceSamples: (samples) => mcpResourceSink?.(samples),
          });
    // Official MCP identity header port (spec §7.1/§7.2): The connection pool is constructed earlier than the server, so it is backfilled with lazy holders.
    // The port returns official_auth_unavailable before the server is ready; HTTP tools/call will be anonymously handed over to the server
    // A structured permission error is returned, and stdio sends the reason to the plug-in. Connections and tool discovery are not affected.
    let officialMcpAuthContext: OfficialMcpAuthRequestContext | undefined;
    credentialCipherBridge = createProtocolCredentialCipher(() => officialMcpAuthContext);
    const mcpCredentialStore = createSharedPixCodeCredentialStore({
      env: options.env,
      cipher: credentialCipherBridge.cipher,
    });
    const providerEndpointRoutingPort =
      options.providerEndpointRoutingPort ??
      resolveProcessProviderEndpointRoutingPort({
        credentialStore: mcpCredentialStore,
        appVersion: options.version,
        env: options.env,
        logger,
        network: configResult.config.network,
        sourceTitle: "electron",
      });
    // The official MCP of stdio does not have a url for verification, and the targetOrigin can only be given by the host.
    // The resolvePixCodeApiOrigin of trustedOrigins below must be the same expression, otherwise the judgment on both sides will be forked.
    const resolvePixCodeApiOrigin = (): string =>
      resolveRuntimePixCodeEndpointOrigin(options.env ?? process.env);
    const workspaceIdentity = (options.env ?? process.env)[PIXCODE_WORKSPACE_IDENTITY_ENV]?.trim();
    const officialMcpAuth = {
      authHeadersPort: createOfficialMcpAuthHeadersPort({
        resolveContext: () => officialMcpAuthContext,
        // workspaceKey must comply with the warehouse convention `workspaceIdentity?.trim() || workspacePath`,
        // Otherwise, remote workspaces with the same path and different identities cannot be distinguished in the audit context.
        // Note: The agent process currently does not have an identity source, so the actual value is mostly undefined, and the key degenerates into path;
        // See the "remaining gaps" description of official-mcp-auth-port.ts for details.
        // Reason for repair: The local session once recalculated the key according to the MCP working directory, and the managed worktree session got the worktree path.
        // The host cannot find the project when routing by key, and the official MCP authorization header request is rejected (docs/git/worktree.md §9.3).
        // Use it directly when the session has the key given by the protocol entry.
        resolveWorkspace: ({ workspaceIdentity, workspacePath, workspaceKey }) => {
          const path = workspacePath ?? options.cwd;
          if (!path) return undefined;
          const identity = workspaceIdentity?.trim();
          return {
            ...(identity ? { workspaceIdentity: identity } : {}),
            workspaceKey: workspaceKey || identity || path,
            workspacePath: path,
          };
        },
      }),
      resolvePixCodeApiOrigin,
      ...(workspaceIdentity ? { workspaceIdentity } : {}),
      // The trust judgment only looks at one thing: the target origin is equal to the current PixCode API origin (https). pluginId is not involved.
      // Origin is resolved at runtime (following production/test and self-built environments), without hard-coding domain names.
      trustedOrigins: createOfficialMcpTrustedOriginRegistry({
        devTrustedOriginsRaw: (options.env ?? process.env)[OFFICIAL_MCP_DEV_TRUSTED_ORIGINS_ENV],
        resolvePixCodeApiOrigin,
      }),
    };
    // Proxy endpoint of the official plug-in command process (technical solution 5.8): CLI does not hold credentials, and the endpoint fetches the host for each request
    // The identity header is then forwarded to pixcode-server. Use the same origin expression and network configuration as the official MCP.
    const endpointEnv = options.env ?? process.env;
    officialCommandEndpoint = createOfficialCommandEndpoint({
      resolveHeaders: createOfficialCommandAuthHeadersPort({
        resolveContext: () => officialMcpAuthContext,
        logger,
      }).resolveHeaders,
      resolvePixCodeApiOrigin,
      appVersion: endpointEnv.PIXCODE_APP_VERSION?.trim() || options.version,
      fetch: createMcpTransportFetch({ env: endpointEnv, network: configResult.config.network }),
      logger,
    });
    const activeOfficialCommandEndpoint = officialCommandEndpoint;
    // MCP elicitation is a session attributed to the protocol server; the pool is created before the server, and the port is delayed in binding.
    let elicitationServer: {
      requestMcpElicitation: McpElicitationPort["requestElicitation"];
      handleMcpNotification: McpNotificationPort["onNotification"];
    } | null = null;
    mcpConnectionPool =
      configResult.config.features.mcp === false
        ? undefined
        : createMcpAdapterConnectionPool({
            mcpOAuth: { credentialStore: mcpCredentialStore },
            elicitation: {
              requestElicitation: (request, elicitationOptions) =>
                elicitationServer
                  ? elicitationServer.requestMcpElicitation(request, elicitationOptions)
                  : Promise.resolve({ action: "decline" as const }),
            },
            // Server notifications are also lazily bound to the protocol server.
            notifications: {
              onNotification: (notification) =>
                elicitationServer?.handleMcpNotification(notification),
            },
            clientVersion: options.version ?? "0.0.0",
            env: options.env,
            logger,
            network: {
              httpProxy: configResult.config.network.httpProxy,
              noProxy: configResult.config.network.noProxy,
              caCertFile: configResult.config.network.caCertFile,
            },
            nodeFallback: resolveMcpNodeFallbackProvider({
              cliStorageRoot: getCliStorageRoot(resolvePath(configResult.config.storage.dir)),
              logger,
            }),
            officialMcpAuth,
            telemetry: mcpTelemetryTracker,
            workingDirectory: options.cwd,
          });
    mcpPort = mcpConnectionPool?.acquireLease({ leaseId: "protocol-settings" });
    mcpToolCatalogPort = mcpConnectionPool
      ? createInMemoryMcpToolCatalog({ platform: process.platform })
      : undefined;
    // Sessions in the same CLI process share the MCP configuration watcher and disk reading results; one copy was created for each session before the repair.
    mcpConfigSourceRegistry = createMcpConfigSourceRegistry({ logger });
    // Sessions in the same workspace in the same CLI process share the skill directory watcher and disk reading results, and the rules are the same as the MCP configuration source.
    skillCatalogSourceRegistry = createSkillCatalogSourceRegistry({ logger });
    const activeProviderRegistryRuntime = providerRegistryRuntime;
    const protocolCliStorageRoot = getCliStorageRoot(resolvePath(configResult.config.storage.dir));
    const modelSelectionFacade = createNodeModelSelectionFacade(
      activeProviderRegistryRuntime.runtime.registryService,
    );
    options.lifecycle?.signal.throwIfAborted();
    const server = (serverForCleanup = new PixCodeProtocolAgentServer({
      createPixCodeApp: (appOptions = {}) =>
        createPixCodeApp({
          ...applyProtocolProviderRegistry(
            applyProtocolPresentationSurface(appOptions, presentationSurface),
            activeProviderRegistryRuntime.runtime.registryService,
            activeProviderRegistryRuntime.configuredDefaultModelSelection,
          ),
          // Read-only snapshots have been applied to the same process; no additional Host RPCs are issued for subtasks, and models are not secretly changed in the ModelFactory.
          resolveEffectiveModelSelection: (selection) => {
            const view = modelSelectionFacade.getView(undefined, undefined, { selection });
            return {
              effectiveSelection: view.effectiveSelection ?? null,
              selectionIssue: view.selectionIssue,
            };
          },
          env: {
            ...telemetryEnv,
            ...appOptions.env,
            ...(telemetryDeviceMid ? { PIXCODE_TELEMETRY_DEVICE_MID: telemetryDeviceMid } : {}),
          },
          ...(nodeReplBrowserBroker ? { nodeReplBrowserBroker } : {}),
          ...(mcpConnectionPool
            ? {
                mcpPortFactory: () =>
                  mcpConnectionPool!.acquireLease({
                    leaseId: appOptions.sessionId,
                    sessionId: appOptions.sessionId,
                  }),
              }
            : {}),
          mcpToolCatalogPort,
          mcpConfigSourceRegistry,
          skillCatalogSourceRegistry,
          // Desktop interaction entrance: The first request does not wait for all MCP servers, and the automatic task round is still changed from runtime to waiting.
          mcpStartupPolicy: "background",
          providerEndpointRoutingPort,
          officialCommandEnv: (sessionId, workspace, observer) =>
            activeOfficialCommandEndpoint.envForSession(sessionId, workspace, observer),
          sourceTitle: "electron",
          onToolExecResource: (params) =>
            connection.send({ method: pixcodeProtocolNotifications.toolExecResource, params }),
        }),
      pluginPreparation,
      pluginDiscovery,
      cwd: options.cwd,
      env: options.env,
      loggerFactory,
      mcpPort,
      mcpTelemetry: mcpTelemetryTracker,
      sessionStore,
      sessionDataFiles: createNodeSessionDataFiles({
        cliStorageRoot: protocolCliStorageRoot,
        // The same function as memory parsing when the session is running deletes the directory read and written by the CLI.
        memoryRoot: ({ workspacePath, workspaceIdentity }) =>
          getProjectMemoryRoot(protocolCliStorageRoot, workspacePath, workspaceIdentity),
      }),
      syncAccountProviderConfig: activeProviderRegistryRuntime.syncAccountProviderConfig,
      refreshProviderRegistry: async (reason) => {
        await activeProviderRegistryRuntime.runtime.registryService.refresh(reason);
      },
      version: options.version,
    }));
    officialMcpAuthContext = server.officialMcpAuthRequestContext;
    elicitationServer = server;
    if (configResult.config.features.mcp !== false) {
      nodeReplBrowserBroker = createNodeReplBrowserBroker({
        browserControlPort: server.browserControlPort,
        logger,
        platform: process.platform,
      });
      const broker = nodeReplBrowserBroker;
      await acquireProtocolStartupResource({
        signal: options.lifecycle?.signal,
        logger,
        create: () => broker.ready,
      });
    }
    const connection = new PixCodeProtocolNdjsonConnection({
      signal: options.lifecycle?.signal,
      clearPostResponseMessages: () => server.clearPostResponseMessages(),
      handleMessage: (message) => server.handleMessage(message),
      input,
      logger,
      onTransportClosed: (error) => server.disconnectClient(error),
      output,
      takePostResponseBatch: (requestId) => server.takePostResponseBatch(requestId),
    });
    server.setNotificationSink((notification) => connection.send(notification));
    mcpResourceSink = (samples) =>
      connection.send({
        method: pixcodeProtocolNotifications.mcpResourceSamples,
        params: samples,
      });
    mcpTelemetrySink = (event) => {
      // The five-minute resource notification replaces the old memory notification; the orphan fact inside the tracker still retains the original criterion.
      if (event.kind === "memory") return;
      connection.send({
        method: pixcodeProtocolNotifications.mcpTelemetry,
        params: event,
      });
    };
    connection.start();
    mcpTelemetryTracker?.start();
    processResourceSampler = startProtocolResourceSampler(
      server,
      (message) => connection.send(message),
      logger,
    );
    startupTimer.complete("PixCode Protocol agent startup completed", {
      event: "pixcode_protocol.startup.completed",
      stage: "total",
    });
    scheduleStartupLogRetentionCleanup(loggerFactory, logger);
    await connection.waitForClose();
  } catch (error) {
    options.lifecycle?.requestShutdown(
      error instanceof Error ? error : new Error("Protocol runtime failed", { cause: error }),
    );
    startupTimer.fail("PixCode Protocol agent startup failed", error, {
      event: "pixcode_protocol.startup.failed",
      stage: "total",
    });
    throw error;
  } finally {
    credentialCipherBridge?.dispose();
    options.lifecycle?.requestShutdown();
    await officialCommandEndpoint?.close().catch((error: unknown) => {
      logger.warn("Official command endpoint close failed", {
        error: error instanceof Error ? error.message : String(error),
        event: "pixcode_protocol.official_command_endpoint.close_failed",
      });
    });
    await cleanupProtocolRuntime({
      logger,
      deadlineAt: options.lifecycle?.deadlineAt,
      server: serverForCleanup,
      pluginPreparation: {
        dispose: async () => {
          pluginDiscovery?.dispose();
          await pluginPreparation.dispose();
          await pluginPrewarm;
        },
      },
      processResourceSampler,
      mcpTelemetryTracker,
      nodeReplBrowserBroker,
      mcpPort,
      mcpConnectionPool,
      sessionStore,
      providerRegistryRuntime,
    });
    // The session closing step has a time limit, and the configuration view will not be released if the session is not closed; it is forced to close after cleaning, and the watcher handle does not prevent the process from exiting.
    mcpConfigSourceRegistry?.close();
    skillCatalogSourceRegistry?.close();
    logger.info("PixCode Protocol agent shutdown completed", {
      ...traceContextToLogContext(traceContext),
      event: "pixcode_protocol.shutdown.completed",
      module: "bootstrap.pixcode_protocol",
      status: "completed",
    });
  }
}

function resolveProtocolRuntimeSurface(
  env: NodeJS.ProcessEnv,
): "desktop_local_host" | "remote_workspace_host" {
  // Root cause of the bug: The entry once unconditionally overridden the Host injection value, and the remote SSH/WSL/container Trace was classified into the local Desktop.
  return env.PIXCODE_TELEMETRY_RUNTIME_SURFACE?.trim() === "remote_workspace_host"
    ? "remote_workspace_host"
    : "desktop_local_host";
}

/** The built-in CLI's credential encryption and decryption is only entrusted to the connected Host. After the prohibition fails, it is changed to the local system library to read. */
function createProtocolCredentialCipher(
  resolveContext: () => OfficialMcpAuthRequestContext | undefined,
) {
  const bridge = createCredentialCipherBridge((request) => {
    const context = resolveContext();
    if (!context) throw new Error("Credential cipher host is unavailable");
    void context
      .requestClient(
        pixcodeProtocolMethods.interactionRequestCredentialCipher,
        request,
        credentialCipherReplySchema,
        {},
      )
      .then(
        (reply) => bridge.receive(reply),
        () =>
          bridge.receive({
            requestId: request.requestId,
            result: {
              ok: false,
              error: {
                code: "CREDENTIAL_SECURE_STORAGE_UNAVAILABLE",
                message: "Credential cipher host is unavailable",
              },
            },
          }),
      );
  });
  return bridge;
}
