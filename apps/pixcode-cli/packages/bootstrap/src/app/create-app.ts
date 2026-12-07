import { createWorkspaceMcpTrust } from "../workspace-mcp-trust/index.js";
import { createAppMcpConfigurationSource } from "./dynamic-mcp-config.js";
import { createAppSkillPort } from "./dynamic-skill-catalog.js";
import { subagentProfilesFromSnapshot } from "../runtime-subagents/index.js";
import { CliDefaultSelection } from "./cli-default-selection.js";
import {
  createCliSessionControlRuntime,
  type CliSessionControlRuntime,
} from "../cli-session-control/index.js";
import type { SessionControlBinding } from "@pixcode/core/session-control";
import { isAbsolute, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import {
  createInMemorySessionEventStore,
  createNodeToolArtifactStore,
} from "@pixcode/adapters/storage";
import { createNodeLoggerFactory } from "@pixcode/adapters/logging";
import {
  createConfigWithPluginMigrations,
  resolvePath,
  resolveWorkspaceHookTrustIdentityForWorkspace,
} from "@pixcode/adapters/config";
import {
  createNodeExecutionAdapter,
  resolveEffectiveBashShellSelection,
} from "@pixcode/adapters/exec";
import { createNodeFileSystemAdapter } from "@pixcode/adapters/fs";
import { createNodeWebFetchHttpClientAdapter } from "@pixcode/adapters/http";
import { createJimpImageProcessorAdapter } from "@pixcode/adapters/image";
import { createPopplerPdfDocumentAdapter } from "@pixcode/adapters/pdf";
import { createNodeSessionMailboxAdapter } from "@pixcode/adapters/mailbox";
import { createNodeContextSourceAdapter } from "@pixcode/adapters/context";
import { createMcpAdapter } from "@pixcode/adapters/mcp";
import {
  AgentRuntime,
  buildPluginReferenceCatalog,
  buildSkillTurnPrompt,
  isNativeInteractiveIntent,
  isVisualExplanationIntent,
  normalizeAgentProfiles,
  PermissionService,
  writeWorkflowDraft,
  type AmendWorkflowRunSettingsInput,
  type ResumeSessionResult,
} from "@pixcode/core";
import { createModelTelemetry } from "@pixcode/telemetry";
import {
  createRootTraceContext,
  ModelRequestSessionFeature,
  traceContextToLogContext,
  type TraceContext,
  type SessionId,
  createSessionId,
  createSessionEvent,
  SessionEventType,
  type ExecutionShellSelection,
  type MessageId,
} from "@pixcode/contracts";
import { isRemoteWorkspaceIdentity, resolvePixCodeRuntimeEnv } from "@pixcode/shared";
import {
  PIXCODE_ATTACHMENT_FAULT_CODES,
  PixCodeAttachmentFaultError,
} from "@pixcode/shared/pixcode-protocol-v4";

import { createModelAdapter } from "../model-factory.js";
import { StartupTimer, startupNow } from "../startup-logging.js";
import { scheduleStartupLogRetentionCleanup } from "../log-retention.js";
import type {
  PrepareUserExecutionBoundary,
  ResumeOptions,
  PixCodeApp,
  PixCodeAppOptions,
} from "./types.js";
import {
  createConfigCliOverrides,
  isMessageEnabled,
  resolveEffectiveLocale,
  resolveEffectiveConfigResult,
} from "./app-config-options.js";
import {
  getCliStorageRoot,
  getModelIoDir,
  getSubagentOutputRootDir,
  projectIdFromDirectory,
} from "./paths.js";
import {
  asInputHistoryStore,
  asLocalSettingStore,
  openStartupSessionStore,
  readProjectPermissionMode,
  readSessionModelSelection,
} from "./session-store.js";
import { createWorkflowFacade } from "./workflow-facade.js";
import { createInputFacade } from "./input-facade.js";
import { createPluginFacadeForApp } from "./plugin-facade.js";
import { resolvePluginRuntimeFeatures } from "./plugin-runtime-features.js";
import { OFFICIAL_VISUALIZE_PLUGIN_ID } from "./official-plugin-definitions.js";
import { createSessionFacade } from "./session-facade.js";
import { resolveAppRuntimeConfig, runtimeConfigLogContext } from "./runtime-config.js";
import { resolveBundledSkillRoots } from "./bundled-skills.js";
import { resolveMcpNodeFallbackProvider } from "./mcp-node-fallback.js";
import { createWorkspaceHookRuntimeSecurity } from "./workspace-hook-trust.js";
import { createScriptWorkflowBridge } from "./script-workflow-methods.js";
import {
  createDynamicWorkflowRunService,
  isDynamicWorkflowTaskLinkStore,
  resolveDynamicWorkflowJournalStore,
} from "./dynamic-workflow-run-service.js";
import { getWorkflowConcurrencyGovernor } from "./workflow-concurrency-governor.js";
import { createDynamicWorkflowSnippetService } from "./dynamic-workflow-snippet-service.js";
import { createModelCatalogPort } from "./model-catalog-port.js";
import { createDynamicWorkflowRunProgressSink } from "./dynamic-workflow-run-progress-sink.js";
import { createScriptWorkflowAgentRuntime } from "./script-workflow-child-runtime.js";
import { workflowActorModelPolicy } from "./workflow-actor-model.js";
import {
  workflowActorInteractionDescription,
  workflowActorPermissionPolicy,
} from "./workflow-actor-permission.js";
import { startWorkflowQuotaAutoResume } from "./dynamic-workflow-quota-resume.js";
import { workflowActorToolPolicy } from "./workflow-actor-tools.js";
import {
  createNodeReplBrowserBroker,
  type NodeReplBrowserBroker,
} from "./node-repl-browser-broker.js";
import { resolveBuiltInNodeReplMcpServers } from "./built-in-node-repl.js";
import { resolvePixCodeCustomCommandPrompt } from "../custom-command-prompt.js";
import { resolvePixCodeBuiltinPromptCommandInvocation } from "../builtin-prompt-command.js";
import { BUILTIN_WORKFLOW_COMMAND_NAME } from "../builtin-workflow-command.js";
import {
  loadPluginAgentTemplates,
  resolvePluginAgentProfiles,
  loadPixCodeAgentProfiles,
} from "../subagents.js";
import { createRuntimeAiSdkModelExecutionConfig } from "../model-config.js";
import { withOfficialCommandEnv } from "../official-command-endpoint/index.js";
import { ApiProviderModelRuntime } from "./provider-registry-model-runtime.js";
import {
  completeAppStartup,
  debugRuntimeConfigResolved,
  markConfigurationLoaded,
  markMcpAdapterInitialized,
  markRuntimeConstructed,
  markStorageAdaptersInitialized,
  resolveStartupPlugins,
  startAppStartup,
} from "./startup-marks.js";

function decodePromptAttachmentDataUrl(
  content: string,
  fallbackMime: string,
  maxBytes: number,
): { bytes: Uint8Array; mediaType: string } {
  const commaIndex = content.indexOf(",");
  const headerParts =
    content.slice(0, "data:".length).toLowerCase() === "data:" && commaIndex >= 0
      ? content.slice("data:".length, commaIndex).split(";")
      : [];
  const mediaType = (headerParts.shift()?.trim() || fallbackMime).split(";", 1)[0]!.toLowerCase();
  const payload = commaIndex >= 0 ? content.slice(commaIndex + 1) : "";
  if (
    headerParts.at(-1)?.trim().toLowerCase() !== "base64" ||
    !/^[A-Za-z0-9+/]*={0,2}$/u.test(payload) ||
    payload.length % 4 !== 0
  ) {
    throw new Error("fault.attachment.previewArtifactInvalid");
  }
  if (
    !mediaType.startsWith("image/") &&
    !mediaType.startsWith("video/") &&
    mediaType !== "application/pdf" &&
    // Root cause: Text materials are reused to upload artifacts, but the original data URL decoder only accepts media, and the legal preview is rejected for the second time.
    !(
      mediaType === "text/plain" &&
      fallbackMime.split(";", 1)[0]?.trim().toLowerCase() === "text/plain"
    )
  ) {
    throw new Error("fault.attachment.previewNotMedia");
  }
  const bytes = Buffer.from(payload, "base64");
  if (bytes.byteLength > maxBytes) {
    throw new Error("fault.attachment.previewTooLarge");
  }
  return { bytes, mediaType };
}

export async function createPixCodeApp(options: PixCodeAppOptions): Promise<PixCodeApp> {
  if (!options?.providerRegistry) {
    throw new Error("createPixCodeApp requires a Provider Registry");
  }
  const startupStartedAt = startupNow();
  const appVersion = options.version ?? "0.0.0";
  const sessionId = options.sessionId ?? createSessionId();
  const traceContext = options.traceContext ?? createRootTraceContext({ sessionId });
  const workingDirectory = resolve(options.runtimeConfig?.workingDirectory ?? process.cwd());
  // Hook Trust identity (D23): The managed worktree is normalized to the source warehouse path, and snapshot and Trust record share this key.
  // createConfig is a synchronous function, and the resolver needs to read the .git link asynchronously, so it is calculated here first and then passed in.
  const workspaceHookTrustIdentity = await resolveWorkspaceHookTrustIdentityForWorkspace({
    workspacePath: workingDirectory,
    ...(options.runtimeConfig?.memory?.workspaceIdentity?.trim()
      ? { workspaceIdentity: options.runtimeConfig.memory.workspaceIdentity.trim() }
      : {}),
    ...(options.env ? { env: options.env } : {}),
  });
  const configResult = resolveEffectiveConfigResult(
    await createConfigWithPluginMigrations({
      env: options.env,
      projectConfigPath: options.projectConfigPath,
      workingDirectory,
      workspaceIdentity: options.runtimeConfig?.memory?.workspaceIdentity,
      workspaceHookTrustIdentity,
      skipUserConfig: options.skipUserConfig,
      userConfigPath: options.userConfigPath,
      cliOverrides: createConfigCliOverrides(options),
    }),
    options,
  );
  const loggerFactory = options.loggerFactory ?? createNodeLoggerFactory({ env: options.env });
  const logger = loggerFactory.createLogger("pixcode").child({
    ...traceContextToLogContext(traceContext),
    module: "bootstrap",
  });
  const startupTimer = new StartupTimer(
    logger,
    {
      ...traceContextToLogContext(traceContext),
      module: "bootstrap",
      startupKind: "pixcode_app",
    },
    startupStartedAt,
  );
  startAppStartup({
    hasInjectedModelAdapter: options.modelAdapter !== undefined,
    resume: options.resume === true,
    startupTimer,
  });
  markConfigurationLoaded({
    configResult,
    startupTimer,
  });
  const modelLogger = loggerFactory.createLogger("pixcode").child({
    ...traceContextToLogContext(traceContext),
    module: "adapters.model",
  });
  const modelTelemetry = createModelTelemetry({
    owner: options.telemetryOwner,
    sessionId,
  });
  let nodeReplBrowserBroker: NodeReplBrowserBroker | undefined;
  let ownedNodeReplBrowserBroker: NodeReplBrowserBroker | undefined;
  let providerModelRuntime: ApiProviderModelRuntime | undefined;
  let standaloneSessionControl: CliSessionControlRuntime | undefined;
  let mcpConfigurationSource:
    | Awaited<ReturnType<typeof createAppMcpConfigurationSource>>
    | undefined;
  let skillCatalogPending: ReturnType<typeof createAppSkillPort> | undefined;
  try {
    const storageRoot = resolvePath(configResult.config.storage.dir);
    const cliStorageRoot = getCliStorageRoot(storageRoot);
    const modelIoDir = getModelIoDir(
      cliStorageRoot,
      resolvePixCodeRuntimeEnv(options.env ?? process.env) === "development",
    );
    // The initialization and parent round must use the same Host source to prevent another definition of CLI storage.dir from disappearing in the first round.
    const hostSubagentSnapshot = await options.readSubagentRuntimeConfig?.({
      signal: new AbortController().signal,
      traceContext,
    });
    const pixcodeSubagentProfileOutcome = hostSubagentSnapshot
      ? subagentProfilesFromSnapshot(hostSubagentSnapshot)
      : await loadPixCodeAgentProfiles({
          logger,
          storageRoot,
          workingDirectory,
          additionalDirectories: options.additionalDirectories,
        });
    const pixcodeSubagentProfiles = pixcodeSubagentProfileOutcome.profiles;
    const pluginOutcome = await resolveStartupPlugins({
      cliStorageRoot,
      configResult,
      env: options.env,
      logger,
      options,
      startupTimer,
      workingDirectory,
    });
    // Skill packages built into the CLI (dynamic-workflows, etc.): do not belong to any plug-ins and cannot be deactivated or uninstalled by users.
    const bundledSkillRoots = resolveBundledSkillRoots({ cliStorageRoot, logger });
    const pluginTemplates = loadPluginAgentTemplates({ logger, plugins: pluginOutcome.plugins });
    const pluginSubagentProfiles =
      hostSubagentSnapshot?.kind === "built-in-fallback"
        ? []
        : resolvePluginAgentProfiles(
            {
              logger,
              plugins: pluginOutcome.plugins,
              reservedProfileNames: pixcodeSubagentProfiles.map((profile) => profile.name),
              modelSelectionOverrides:
                pixcodeSubagentProfileOutcome.pluginAgentModelSelectionOverrides,
            },
            pluginTemplates,
          ).profiles;
    const pluginRuntimeFeatures = resolvePluginRuntimeFeatures(pluginOutcome);
    const builtInMcpServers = resolveBuiltInNodeReplMcpServers({
      pluginOutcome,
      workingDirectory,
    });
    // The user directory has been migrated in place before the loader; memory compatibility bypass cannot be added to the old identity of the project/plug-in.
    const subagentProfiles = [...pixcodeSubagentProfiles, ...pluginSubagentProfiles];
    const ownsSessionStore = options.sessionStore === undefined;
    const sessionStore =
      options.sessionStore ?? (await openStartupSessionStore(configResult, startupTimer));
    // The independent CLI/TUI also registers the ownership relationship, and other App processes cannot misjudge unloading as global idle.
    if (ownsSessionStore) await sessionStore.registerSessionRuntime?.(sessionId);
    let sessionControl = options.sessionControl;
    let standaloneRootProvenance: "new-independent-root" | "unverified-history" =
      "unverified-history";
    if (options.standaloneSessionControl) {
      if (
        sessionControl ||
        options.runtimeConfig?.parentSessionId ||
        options.runtimeConfig?.workspaceIdentity
      ) {
        throw new Error("Standalone session control requires an independent local CLI root");
      }
      // borrowed only describes the responsibility of app.close; the new root has a unique startup owner and should retain the rename/send capability.
      // Resume or reuse of history IDs does not prove independent origin, and history cannot be upgraded to a writable target just because the current process gets the runtime.
      if (options.resume !== true && !(await sessionStore.getSession(sessionId))) {
        standaloneRootProvenance = "new-independent-root";
      }
      const workspace = { kind: "cli" as const, workspacePath: workingDirectory };
      const bindRoot = (rootId: SessionId): SessionControlBinding => ({
        kind: "cli",
        control: standaloneSessionControl!.control,
        context: () => ({
          callerId: rootId,
          rootSession: { ...workspace, sessionId: rootId },
          allowedScopes: [workspace],
          // Standalone CLI reads do not require owner:list/read to have access to the native CLI session library, writes still only look at allowedScopes.
          readAnyLocalSession: true,
        }),
      });
      standaloneSessionControl = createCliSessionControlRuntime({
        workspace,
        sessionStore,
        createRootApp: async (request) => {
          // The new root only borrows the infrastructure and standalone CLI configuration and does not expand the actor's runtimeConfig, yolo, or approval results.
          const target = await createPixCodeApp({
            sessionId: request.sessionId,
            resume: request.resume,
            traceContext: request.traceContext,
            sessionStore,
            sessionControl: bindRoot(request.sessionId),
            // Root cause of the bug: The background root did not originally pass the interaction port, Core returned the rejected broker, and tools that required approval were directly rejected.
            // The user cannot see the query. Change to share the same query channel of the initiator (TUI approval queue / headless rejection);
            // Only the channel is shared, the approval results are not shared, and the permission mode is still fixed in the build.
            permissionBroker: options.permissionBroker,
            providerRegistry: options.providerRegistry,
            configuredDefaultModelSelection: options.configuredDefaultModelSelection,
            providerEndpointRoutingPort: options.providerEndpointRoutingPort,
            providerRuntimeHeadersPort: options.providerRuntimeHeadersPort,
            readReplyLanguage: options.readReplyLanguage,
            modelAdapter: options.modelAdapter,
            env: options.env,
            skipUserConfig: options.skipUserConfig,
            userConfigPath: options.userConfigPath,
            version: options.version,
            runtimeConfig: {
              workingDirectory: request.cwd,
              taskType: request.resume ? "fork" : "interactive",
              mode: "build",
            },
          });
          if (request.model) {
            try {
              await target.setModel(request.model);
            } catch (error) {
              await target.close?.();
              throw error;
            }
          }
          return target;
        },
      });
      sessionControl = bindRoot(sessionId);
    }
    const localSettingStore = asLocalSettingStore(sessionStore);
    // The managed worktree session's project identity (permissions project_id, project memory) is mapped back to the source repository path, with the Hook Trust
    // Inherit the same resolver (docs/git/worktree.md §6.6.3). The Trust identity of the remote workspace is
    // Opaque identities, rather than directories, remain derived from the working directory; the resolver has fallen back to the working directory when mapping fails.
    const projectDirectory =
      !options.runtimeConfig?.memory?.workspaceIdentity?.trim() &&
      workspaceHookTrustIdentity !== workingDirectory
        ? workspaceHookTrustIdentity
        : undefined;
    const projectID = projectIdFromDirectory(projectDirectory ?? workingDirectory);
    const persistedMode = options.runtimeConfig?.mode
      ? undefined
      : readProjectPermissionMode(localSettingStore, projectID);
    const browserControlPort = options.browserControlPort;
    // Concurrent acquisition with the MCP configuration source: both read the disk independently without waiting for each other. No live directory is created when injecting skillPort (test).
    skillCatalogPending =
      configResult.config.features.skill && configResult.config.skills.enabled && !options.skillPort
        ? createAppSkillPort({
            options,
            configResult,
            pluginOutcome,
            bundledSkillRoots,
            cliStorageRoot,
            workingDirectory,
            logger,
          })
        : undefined;
    // Hang up processing first. When MCP acquisition fails, the rejection of the skill directory will not become an unhandled rejection.
    skillCatalogPending?.catch(() => undefined);
    mcpConfigurationSource = await createAppMcpConfigurationSource({
      options,
      configResult,
      runtimeFeatures: pluginRuntimeFeatures,
      pluginOutcome,
      builtInMcpServers,
      cliStorageRoot,
      workingDirectory,
      logger,
      getNodeReplBrowserBroker: () => {
        if (!browserControlPort || pluginRuntimeFeatures.browserUse !== true) return undefined;
        return (nodeReplBrowserBroker ??=
          options.nodeReplBrowserBroker ??
          (ownedNodeReplBrowserBroker = createNodeReplBrowserBroker({
            browserControlPort,
            logger,
            platform: options.platform,
          })));
      },
    });
    const catalogSkillPort = await skillCatalogPending;
    const configuredMcpServers =
      mcpConfigurationSource?.getSnapshot().servers ?? options.runtimeConfig?.mcp?.servers ?? {};
    const { runtimeConfig, untrustedProjectMcpServers } = resolveAppRuntimeConfig({
      cliStorageRoot,
      configResult,
      options,
      persistedMode,
      pluginHooks: pluginOutcome.hooks,
      mcpConfiguration: mcpConfigurationSource?.getSnapshot() ??
        options.runtimeConfig?.mcp ?? { enabled: false, servers: {} },
      pluginRuntimeFeatures,
      builtInSubagentModelSelectionOverrides:
        pixcodeSubagentProfileOutcome.builtInModelSelectionOverrides,
      subagentOutputRootDir: getSubagentOutputRootDir(cliStorageRoot),
      subagentProfiles,
      storageRoot,
      workingDirectory,
      workspaceIdentity: options.runtimeConfig?.memory?.workspaceIdentity,
    });
    // In the past, only the host directory was used to inject the Gen UI context, and the model request was still polluted after the plug-in was closed; the parsed plug-in enabled state was reused.
    if (
      !pluginOutcome.plugins.some(
        (plugin) => plugin.id === OFFICIAL_VISUALIZE_PLUGIN_ID && plugin.enabled,
      )
    ) {
      runtimeConfig.genUiOutputRoot = undefined;
    }
    if (projectDirectory) runtimeConfig.projectDirectory = projectDirectory;
    // The protocol entry gives the key of the workspace to which the session belongs (managed worktree session = project); the MCP tool call is the same as the official MCP
    // The authorization header uses it as the identity and is not recalculated according to the working directory (docs/git/worktree.md §9.3).
    if (options.workspaceKey) runtimeConfig.workspaceKey = options.workspaceKey;
    startupTimer.mark("PixCode runtime configuration resolved", {
      context: runtimeConfigLogContext(runtimeConfig, workingDirectory),
      event: "bootstrap.app.startup.runtime_config.completed",
      stage: "resolve_runtime_config",
    });
    // Plugin conversation reference: Identity catalog in App (Session runtime)
    // Freeze once upon creation. Cold recovery will rebuild the App and naturally obtain the new catalog; existing Sessions will not hot-load new Plugins.
    const pluginReferenceCatalog = buildPluginReferenceCatalog(pluginOutcome.plugins);
    runtimeConfig.pluginReferenceCatalog = pluginReferenceCatalog;
    let runtime: AgentRuntime | undefined;
    const cliDefaultSelection =
      options.modelSelectionMode === "cli-default"
        ? new CliDefaultSelection(runtimeConfig.modelSelection)
        : undefined;
    const workspaceHookRuntimeSecurity = createWorkspaceHookRuntimeSecurity({
      appVersion,
      logger,
      projectConfigPath: options.projectConfigPath,
      policy: options.workspaceHookPolicy,
      policyProvider: options.workspaceHookPolicyProvider,
      reviewHost: options.workspaceHookReviewHost,
      ...(options.env ? { env: options.env } : {}),
      // External workspaceKey: the key of the workspace to which the protocol entry incoming session belongs (managed worktree session = project);
      // The default rules for independent CLI are the same as the old rules: remote identity takes precedence, otherwise the working directory.
      workspaceKey:
        options.workspaceKey ??
        (options.runtimeConfig?.memory?.workspaceIdentity?.trim() || workingDirectory),
      workspaceHookTrustEnabled: options.workspaceHookTrustEnabled,
      runtimeRoot: configResult.sources.project.workspaceHookRuntimeRoot ?? {
        // Fallback only takes effect when config-factory is not exported (theoretically it will not happen).
        // Here, runtimeRoot was originally rebuilt unconditionally according to single-layer runtimeConfig.hooks, and
        // The derivation of config-factory traversing all layers of default/user/project/env/cli is inconsistent.
        // causing the review snapshot to be different from the bundleDigest reconstructed by toggle,
        // "Under review toggle" was misreported as workspace_hooks_snapshot_mismatch.
        enabled: runtimeConfig.hooks?.enabled === true,
        timeoutMs: runtimeConfig.hooks?.timeoutMs ?? 60_000,
        maxOutputBytes: runtimeConfig.hooks?.maxOutputBytes ?? 32_768,
      },
      sessionId,
      snapshot: configResult.sources.project.workspaceHookSnapshot,
      userConfigPath: configResult.sources.user.path,
      workingDirectory,
      ...(options.workspaceHookReviewHost
        ? {
            emitReviewEvent: async (event) => {
              if (!runtime) throw new Error("PixCode runtime is not initialized yet.");
              await runtime.appendEvent(
                createSessionEvent(event.type, sessionId, event.payload, {
                  traceId: traceContext.traceId,
                }),
                traceContext,
              );
            },
            emitAdmissionEvent: async (event) => {
              if (!runtime) throw new Error("PixCode runtime is not initialized yet.");
              await runtime.appendEvent(
                createSessionEvent(event.type, sessionId, event.payload, {
                  traceId: traceContext.traceId,
                }),
                traceContext,
              );
            },
          }
        : {}),
    });
    const permissionService = new PermissionService({
      allowedTools: new Set(configResult.config.permission.allowedTools),
      autoApproveHighRisk: configResult.config.permission.autoApproveHighRisk,
      disallowedTools: new Set(configResult.config.permission.disallowedTools),
      allowMediumRiskInAutoMode: configResult.config.permission.allowMediumRiskInAuto,
    });
    const inputHistoryStore = options.inputHistoryStore ?? asInputHistoryStore(sessionStore);
    const artifactStore =
      options.artifactStore ??
      createNodeToolArtifactStore({
        imageCacheRootDir: join(storageRoot, "cli", "image-cache"),
        pdfCacheRootDir: join(storageRoot, "cli", "pdf-cache"),
        rootDir: join(storageRoot, "cli", "artifacts"),
        videoCacheRootDir: join(storageRoot, "cli", "video-cache"),
      });
    const imageProcessorPort = options.imageProcessorPort ?? createJimpImageProcessorAdapter();
    const messageEnabled = isMessageEnabled(options.env ?? process.env);
    const sessionMailboxPort =
      options.sessionMailboxPort ??
      (messageEnabled
        ? createNodeSessionMailboxAdapter({
            rootDir: resolvePath(
              (options.env ?? process.env).PIXCODE_MAILBOX_ROOT ?? "~/.pixcode/mailbox",
            ),
          })
        : undefined);
    markStorageAdaptersInitialized({
      cliStorageRoot,
      hasInjectedArtifactStore: options.artifactStore !== undefined,
      hasInjectedSessionStore: options.sessionStore !== undefined,
      startupTimer,
      storageRoot,
    });
    const rawMcpPort =
      options.mcpPort ??
      // The MCP switch can be turned on by configuration hot update, so ports are always created and not omitted by the switch at startup.
      options.mcpPortFactory?.({ workingDirectory }) ??
      createMcpAdapter({
        clientVersion: appVersion,
        env: options.env,
        logger,
        network: {
          httpProxy: configResult.config.network.httpProxy,
          noProxy: configResult.config.network.noProxy,
          caCertFile: configResult.config.network.caCertFile,
        },
        nodeFallback: resolveMcpNodeFallbackProvider({ cliStorageRoot, logger }),
        workingDirectory,
      });
    const mcpPort = createWorkspaceMcpTrust({
      workingDirectory,
      workspaceIdentity: options.runtimeConfig?.memory?.workspaceIdentity,
      userConfigPath: options.userConfigPath,
      projectConfigPath: options.projectConfigPath,
      skipUserConfig: options.skipUserConfig,
      env: options.env,
      onAdmissionChanged: async (payload) => {
        if (!runtime) return;
        await runtime.appendEvent(
          createSessionEvent(SessionEventType.WorkspaceMcpAdmissionUpdated, sessionId, payload, {
            traceId: traceContext.traceId,
          }),
          traceContext,
        );
      },
    }).guard(rawMcpPort);
    const ownsMcpPort = options.mcpPort === undefined && mcpPort !== undefined;
    const baseExecutionPort =
      options.executionPort ??
      createNodeExecutionAdapter({
        onToolExecResource: options.onToolExecResource,
        network: {
          httpProxy: configResult.config.network.httpProxy,
          noProxy: configResult.config.network.noProxy,
          caCertFile: configResult.config.network.caCertFile,
        },
        outputRootDir: join(storageRoot, "cli", "exec"),
        bashOutputTempDir: tmpdir(),
        processEnv: options.env ?? process.env,
      });
    // This app only serves one session: its child processes uniformly carry the official command endpoint env of this session.
    const officialCommandEnv = options.officialCommandEnv;
    const officialCommandIdentity = options.runtimeConfig?.memory?.workspaceIdentity;
    const officialCommandWorkspace = {
      workspacePath: workingDirectory,
      ...(officialCommandIdentity ? { workspaceIdentity: officialCommandIdentity } : {}),
    };
    const executionPort = officialCommandEnv
      ? withOfficialCommandEnv(
          baseExecutionPort,
          () =>
            officialCommandEnv(sessionId, officialCommandWorkspace, {
              onSiteDeploymentRequested: () => {
                runtime?.recordSessionFeature({ feature: ModelRequestSessionFeature.SiteDeploy });
              },
            }),
          logger,
        )
      : baseExecutionPort;
    const ownsExecutionPort = options.executionPort === undefined;
    const pdfDocumentPort =
      options.pdfDocumentPort ?? createPopplerPdfDocumentAdapter({ executionPort });
    // browser-use control port: only available when injected by the host (desktop), no local fallback (pure CLI without browser dock).
    const fileSystemPort = options.fileSystemPort ?? createNodeFileSystemAdapter();
    const httpClientPort =
      options.httpClientPort ??
      createNodeWebFetchHttpClientAdapter({
        env: options.env ?? process.env,
        timeoutMs: configResult.config.network.timeout,
        proxyUrl: configResult.config.network.httpProxy,
        noProxy: configResult.config.network.noProxy,
        caCertFile: configResult.config.network.caCertFile,
      });
    const providerEndpointRoutingPort = options.providerEndpointRoutingPort;
    markMcpAdapterInitialized({
      configuredMcpServers,
      hasInjectedMcpPort: options.mcpPort !== undefined,
      mcpEnabled: runtimeConfig.mcp?.enabled !== false,
      startupTimer,
      trustedMcpServerCount: Object.keys(runtimeConfig.mcp?.servers ?? {}).length,
    });
    debugRuntimeConfigResolved({
      configResult,
      logger,
      runtimeConfig,
    });
    const getRuntime = (): AgentRuntime => {
      if (!runtime) throw new Error("PixCode runtime is not initialized yet.");
      return runtime;
    };
    let resumePrepared = false;
    const resolveDefaultShellSelection = async (): Promise<ExecutionShellSelection> =>
      (
        await resolveEffectiveBashShellSelection({
          env: options.env ?? process.env,
          platform: options.platform ?? process.platform,
        })
      ).selection;
    let initialShellSelectionPromise: Promise<ExecutionShellSelection> | undefined;
    const resolveInitialShellSelection = (): Promise<ExecutionShellSelection> => {
      initialShellSelectionPromise ??= (async () =>
        (await options.resolveInitialBashShellSelection?.()) ??
        (await resolveDefaultShellSelection()))();
      return initialShellSelectionPromise;
    };
    const initializeSessionShellEnvironment = async (): Promise<void> => {
      getRuntime().initializeSessionShellEnvironmentIfNeeded(await resolveInitialShellSelection());
    };

    const restorePersistedModelSelection = async (): Promise<
      ResumeSessionResult["modelSelection"]
    > => {
      const registry = options.providerRegistry;
      let selection: ResumeSessionResult["modelSelection"];
      try {
        // The versioned migration has been completed after database startup; read-only new fields are restored and migration is not repeated by session.
        selection = await readSessionModelSelection(sessionStore, sessionId);
      } catch (error) {
        // Read/parse failures of selected entries cannot bring down independent history recovery; leaving true storage errors,
        // Don't read old messages or default models to mask failures.
        logger.warn("Session model selection restore failed", {
          error: error instanceof Error ? error.message : String(error),
          event: "session.model_selection.restore_failed",
          sessionId,
        });
      }
      const validation = selection && registry.validateSelection(selection);
      if (selection && validation && !validation.ok) {
        // Observation: Verification failure only affects the running binding and does not affect the saving intention; but once it is not bound, if only the execution scope is sent in the future
        // The acceleration wheel will not have a chance to rebind. It was silently blanked in the 600ms window when the Registry was just ready and the account rights were not resolved.
        // It wasn't until the accelerator card expired and downgraded that the return target could not be found. This step was not visible in the log.
        logger.warn("Session model selection restored but not bound to the runtime", {
          event: "session.model_selection.restore_unbound",
          modelId: selection.modelId,
          providerId: selection.providerId,
          sessionId,
          validationCode: validation.code,
        });
      }
      // Only checking whether the model exists will rebind the missing gear/deleted selection into the Runtime.
      // Offsets unbound initialization. Historical recovery does not require an executable model, only the full selection can be bound.
      getRuntime().setSessionModelSelection(validation?.ok ? selection : undefined);
      cliDefaultSelection?.set(validation?.ok ? selection : undefined);
      // Restoring the result saves the intent, not performs the binding. In the past, I left blank/delete the file here, Host's
      // The Selection View will no longer be able to retrieve the original intent, and it cannot be re-parsed after account switching and configuration restoration.
      return selection;
    };

    const resumeFromStore = async (resumeOptions?: ResumeOptions): Promise<ResumeSessionResult> => {
      const runtime = getRuntime();
      const unsubscribe = resumeOptions?.onEvent
        ? runtime.subscribeEvents({ onSessionEvent: resumeOptions.onEvent })
        : undefined;

      try {
        const resumeTraceContext = resumeOptions?.traceContext ?? traceContext;
        const modelSelection = await restorePersistedModelSelection();
        await initializeSessionShellEnvironment();
        const result = await runtime.resumeFromStore({
          ...(resumeOptions?.abortSignal ? { abortSignal: resumeOptions.abortSignal } : {}),
          // Only the caller's original mode is passed; project/global default values ​​cannot be disguised as invocation override.
          // Otherwise, interactive resume will not be able to restore the truly persistent session mode.
          modeOverride: options.runtimeConfig?.mode,
          persistedMessages: resumeOptions?.persistedMessages,
          traceContext: resumeTraceContext,
        });
        await runtime.activatePausedTargetAfterResume(resumeTraceContext);
        // SessionResumed Cleaned old projections; reissues current admission even if claims are unchanged.
        try {
          await mcpPort?.refreshWorkspaceTrustAdmission?.(true);
        } catch (error) {
          logger.warn("MCP trust admission publication failed after resume", {
            event: "mcp.trust.admission.failed",
            sessionId,
            error: error instanceof Error ? error.message : String(error),
          });
        }
        resumePrepared = true;
        return { ...result, modelSelection };
      } finally {
        unsubscribe?.();
      }
    };

    const prepareResume = async (
      submitTraceContext?: TraceContext,
      abortSignal?: AbortSignal,
    ): Promise<void> => {
      if (!options.resume || resumePrepared) return;
      await resumeFromStore({
        ...(abortSignal ? { abortSignal } : {}),
        traceContext: submitTraceContext ?? traceContext,
      });
      resumePrepared = true;
    };

    const prepareUserExecutionBoundary: PrepareUserExecutionBoundary = async (boundaryOptions) => {
      // Bash shell falls under the "first real user execution" boundary, not chat
      // input unique state. Ordinary prompt, expert workflow, script workflow are all possible
      // As the first model/sub-agent entry of a new session, it must be unified in resume/context
      // Set it once before initialization to avoid shell bifurcation between the shell and Bash execution seen by the model.
      await initializeSessionShellEnvironment();
      await prepareResume(boundaryOptions?.traceContext, boundaryOptions?.abortSignal);
    };

    const modelExecutionConfig = createRuntimeAiSdkModelExecutionConfig(options.env, {
      appVersion,
      endpointRoutingPort: providerEndpointRoutingPort,
      network: configResult.config.network,
      sourceTitle: options.sourceTitle,
    });
    const modelAdapter =
      options.modelAdapter ??
      createModelAdapter({
        env: options.env,
        logger: modelLogger,
        modelIoDir,
        modelIoFullRetentionEnabled: options.modelIoFullRetentionEnabled,
        executionConfig: modelExecutionConfig,
        statusSink: modelTelemetry.statusSink,
        streamIdleTimeoutMs: configResult.config.modelStream.idleTimeoutMs,
      });
    if (options.modelAdapter && modelTelemetry.statusSink) {
      modelAdapter.addStatusSink(modelTelemetry.statusSink);
    }
    // Process-level concurrency manager: run service uses its narrow port to
    // driver (each actor runtime has a request-level admission port); the main runtime hangs its observer (deps below)——
    // No queues, no cooldowns, but counts as flying and feeding signals. Process-level singleton - the quota is based on the account and is not divided by sessions.
    // Signals are no longer fed via adapter-level addStatusSink: the same event can only be fed once along the ticket.
    const workflowConcurrencyGovernor = getWorkflowConcurrencyGovernor();
    modelAdapter.setModelIoFullRetentionEnabled(options.modelIoFullRetentionEnabled ?? false);
    providerModelRuntime = new ApiProviderModelRuntime({
      registry: options.providerRegistry,
      modelAdapter,
    });
    providerModelRuntime.start();
    // The model factory is constructed in advance of three workflow child assembly lines: script bridge, dwf actor workflow
    // Both the runtime and the expert workflow facade share the factory of the parent session - after the Registry view is updated
    // Only the newly created Model can be seen, and children do not have their own copies frozen.
    const modelFactory = providerModelRuntime.modelFactory;
    const scriptWorkflowFacade = createScriptWorkflowBridge({
      agentTelemetry: modelTelemetry.agentExecution,
      appOptions: options,
      appVersion,
      artifactStore,
      configResult,
      fileSystemPort,
      httpClientPort,
      imageProcessorPort,
      pdfDocumentPort,
      logger,
      modelFactory,
      permissionService,
      pluginSkillRoots: pluginOutcome.skillRoots,
      prepareUserExecutionBoundary,
      getRuntime,
      runtimeConfig,
      sessionId,
      sessionStore,
      storageRoot,
      traceContext,
      workingDirectory,
    });

    // workflow run service: The side of the CreateWorkflow confirmation window that actually starts the engine after Allow.
    // When journal narrowing fails (the store does not have a dwf_* table), the service is not constructed - the port remains undefined,
    // CreateWorkflow therefore returns to the placeholder diagnostic path. This is a logged visible downgrade, not a
    // The persistent run path will be silently lost (see the file header of dynamic-workflow-run-service.ts for details).
    const dynamicWorkflowJournal = resolveDynamicWorkflowJournalStore(sessionStore, logger);
    const dynamicWorkflowRunPort =
      dynamicWorkflowJournal === undefined
        ? undefined
        : createDynamicWorkflowRunService({
            concurrency: workflowConcurrencyGovernor,
            createActorRuntime: ({
              actor,
              persona,
              pinnedModel,
              runSubagentModel,
              actorModel,
              subagentPermissionMode,
              sessionId: actorSessionId,
              submitPort,
              submitProfile,
              escalatePort,
              webSearchBudgetPort,
              modelRequestAdmission,
            }) =>
              createScriptWorkflowAgentRuntime({
                childSessionId: actorSessionId,
                configOverrides: {
                  // persona's identity (valid name + system) → context builder's workflow subagent path.
                  // When anonymous/no system is used, the field is absent, so the builder omits the named clause and persona section.
                  workflowActor: {
                    ...(persona.name === undefined ? {} : { name: persona.name }),
                    ...(persona.system === undefined ? {} : { persona: persona.system }),
                  },
                  // The tool surface of actor is subtraction (full set minus plan and override meta-tools), which can only be passed through configOverrides
                  // expression (request.opts.tools only allowlist).
                  ...workflowActorToolPolicy(),
                  // Permission plane: The permission mode of the sub-agent to initiate a session (except plan), if not recorded, it is YOLO
                  // (docs/dynamic-workflow/launch.md "Permissions inside a run").
                  ...workflowActorPermissionPolicy(subagentPermissionMode),
                  // Model surface: `runSubagentModel` is the run’s own choice (`subagent_model`). When present, the entire
                  // Override, ranks above the pin - the main agent is not affected by it. Without it and without pin, it will not be covered - child runtime
                  // The baseline is the current model of the parent session (factory baseline, see script-workflow-child-runtime.ts).
                  // The pin brought by resume pins the last actually run model (persona freezes the persistence half of the invariant, see
                  // priority table of workflow-actor-model.ts); parentSelection takes the **current** selection of the parent session,
                  // With the same origin as the factory baseline, the pin comparison will not drift.
                  ...workflowActorModelPolicy(
                    {
                      parentSelection: getRuntime().getSessionModelSelection(),
                      ...(runSubagentModel === undefined ? {} : { runSelection: runSubagentModel }),
                      // The model named by persona (`agent(…, { model })` in the script) is ranked above the run selection.
                      ...(actorModel === undefined ? {} : { actorSelection: actorModel }),
                    },
                    pinnedModel,
                  ).configOverrides,
                },
                deps: {
                  agentTelemetry: modelTelemetry.agentExecution,
                  appOptions: options,
                  appVersion,
                  artifactStore,
                  configResult,
                  fileSystemPort,
                  httpClientPort,
                  imageProcessorPort,
                  logger,
                  // The model factory of the parent session: the actor and the main turn build the Model from the same Registry view.
                  // Do not freeze one portion each.
                  modelFactory,
                  permissionService,
                  pluginSkillRoots: pluginOutcome.skillRoots,
                  runtime: getRuntime(),
                  runtimeConfig,
                  sessionId,
                  sessionStore,
                  storageRoot,
                  workingDirectory,
                },
                // persona no longer replaces the system prompt of the subagent through request.opts.systemPrompt in its entirety, but instead
                // The workflowActor is superimposed on top of the base.
                // request here is just a placeholder for the factory signature: opts is empty, which means "nothing is overwritten".
                request: { opts: {} } as never,
                // The source logo in the permissions window names this subagent:`<persona name> (<siteId>@<ordinal>)`.
                interactionDescription: workflowActorInteractionDescription({ actor, persona }),
                // Browser Use of the child agent: The port of the parent session, the child port is derived by the factory via forChildSession (tab ownership is
                // actor's own sessionId). actor runtime closeBrowserSession when run dispose,
                // In that step, close the tab and unregister it (dynamic-workflow/docs/execution-engine.md "Subagent sessions").
                ...(browserControlPort === undefined ? {} : { browserControlPort }),
                traceContext,
                // submit profile → submit_result form:
                // `untyped` does not inject ports (core's registration gate is that the port is present, so there is no such tool - a fully untyped sub-agent
                // There is nowhere to submit); `mono` injects ports + typed declarations; `generic` only injects ports (generic declarations).
                ...(submitProfile.kind === "untyped" ? {} : { workflowSubmitPort: submitPort }),
                // Expansion: JsonSchema of dwf is an interface without index signature, and contracts is Record;
                // Literal expansion gets the implicit index signature without having to create a conversion function between the two packages.
                ...(submitProfile.kind === "mono"
                  ? { workflowSubmitSchema: { ...submitProfile.schema } }
                  : {}),
                // The upgrade port and the submit port come in and out at the same time: both are control channels of the actor session, and the port is present
                // It is the registration door on the core side. Constant transmission (the port is always constructed in run service), no opt-in——
                // The actor most likely to hit an unforeseen wall is the one unmarked by the author.
                workflowEscalatePort: escalatePort,
                // WebSearch budget for each ask (execution-engine.md "Search budget"): It is also the control plane of the actor session, constant transmission.
                webSearchBudget: webSearchBudgetPort,
                // Request-level admission port: The driver is given when the manager is present, and the runner attempts to pass through the gate first.
                ...(modelRequestAdmission === undefined ? {} : { modelRequestAdmission }),
              }),
            // Both boundary accounting and transcription truncation read and write actor session messages, and they must go through the same store.
            actorTranscriptStore: sessionStore,
            // The byte placement point of the user plane product: with the main session and workflow sub
            // Agents share the same tool-artifact store, so products fall into the same directory tree as other large results.
            artifactStore,
            executionPort,
            fileSystemPort,
            journal: dynamicWorkflowJournal,
            logger,
            // Progress projection seams: an engine event → a session event of the parent session → v4's workflowRuns state key.
            // It is necessary to take the append link of the runtime (instead of pushing the eventSink directly): only it does persistence at the same time,
            // Complement sequenceNumber and fanout, cold recovery and replayable reconnection are therefore free.
            //
            // The three degradation paths of identity gate, runtime not ready and append failure are all in this sink (along with their single tests).
            // See the header of dynamic-workflow-run-progress-sink.ts.
            onRunEvent: createDynamicWorkflowRunProgressSink({
              // Lazy: the run service is built before the runtime is constructed (it is one of the dependencies of AgentRuntime).
              getRuntime,
              logger,
              sessionId,
            }),
            // The scope of orphan convergence: the session of this app. Leave **this session** in a non-final state in the journal during construction
            // run (the relic of a dead process) converges to failed; the brother session's run is on the fly so it will never be accidentally injured.
            parentSessionId: sessionId,
            // The draft after a completion falls on a run without a draft (docs/dynamic-workflow/launch.md
            // fill"): The inline rule only has one implementation in the tool layer, which is injected here instead of letting run service copy it.
            writeWorkflowDraft,
            // The permission mode of the session at the moment the run is created (recorded as run-launched, and the subagent follows).
            // Lazy same as onRunEvent: startup only comes from tool calls or v4 commands, by which time the runtime must be ready.
            permissionMode: () => getRuntime().getMode(),
            // The flying engine pinned this session as permanent. Bug on 2026-09-15: The engine does not enter the runtime task registry.
            // The resident pool shuts down the running App by pressing idle (10 minutes), and resumes the second engine.
            // Lazy selection of runtime is the same as onRunEvent: run service is a dependency of AgentRuntime and is constructed earlier;
            // And startup only comes from tool calls or v4 commands, at which time the runtime must be ready.
            registerResidencyBlockingWork: (work) => {
              void getRuntime().trackResidencyBlockingWork(work);
            },
            // Initiate anchor point: CreateWorkflow is executed in the activity wheel of the parent session,
            // The inputId of that round is the message to be hung by the sub-agent agent_step. trace.turnId does not match the active turn
            // (Theoretically it should not happen) Just hand over the submit side pocket bottom cast value, and never record the ids of other rounds as anchor points.
            resolveLaunchInputId: (trace) => {
              const active = getRuntime().getActiveTurnInfo();
              return active !== undefined && active.turnId === trace.turnId
                ? active.inputId
                : undefined;
            },
            ...(isDynamicWorkflowTaskLinkStore(sessionStore)
              ? { taskLinkStore: sessionStore }
              : {}),
          });
    // dwf snippet service: the execution surface of EvalWorkflowSnippet. Deliberately **not** dependent on dwf journal——
    // snippet is completely transient (memory journal) and should not be affected by the durability conditions of run service;
    // So even if the run port is not constructed due to the absence of journal, the experimental channel is still available.
    const dynamicWorkflowSnippetPort = createDynamicWorkflowSnippetService({
      executionPort,
      fileSystemPort,
      logger,
    });
    // Model catalog: The tool layer parses the model name mentioned by the user into the sub-agent selection for workflow run (model-catalog-port.ts).
    const modelCatalogPort = createModelCatalogPort({
      registry: options.providerRegistry,
      currentSelection: () => getRuntime().getSessionModelSelection(),
    });
    runtime = new AgentRuntime(sessionId, runtimeConfig, {
      mcpConfigurationSource,
      ...(options.readSubagentRuntimeConfig
        ? {
            loadAgentDefinitions: async (input) => {
              const snapshot = await options.readSubagentRuntimeConfig!(input);
              const parsed = subagentProfilesFromSnapshot(snapshot);
              const pluginProfiles =
                snapshot.kind === "built-in-fallback"
                  ? []
                  : resolvePluginAgentProfiles(
                      {
                        logger,
                        plugins: pluginOutcome.plugins,
                        reservedProfileNames: parsed.profiles.map((profile) => profile.name),
                        modelSelectionOverrides: parsed.pluginAgentModelSelectionOverrides,
                      },
                      pluginTemplates,
                    ).profiles;
              return {
                activeAgents: normalizeAgentProfiles(
                  [
                    ...(options.runtimeConfig?.subagents?.profiles ?? []),
                    ...parsed.profiles,
                    ...pluginProfiles,
                  ],
                  {
                    builtInModelSelectionOverrides: {
                      ...parsed.builtInModelSelectionOverrides,
                      ...options.runtimeConfig?.subagents?.builtInModelSelectionOverrides,
                    },
                  },
                ),
              };
            },
          }
        : {}),
      agentTelemetry: modelTelemetry.agentExecution,
      // The master agent's model has requested the manager's observer: release immediately, but let the manager see its 429/success.
      modelRequestAdmission: workflowConcurrencyGovernor.observer(),
      // The subagent of the main agent is not an observer: it is queued and cooled down the same as workflow run, and the same parent session shares a queue.
      subagentModelRequestAdmission: (parentSessionId) =>
        workflowConcurrencyGovernor.sessionSubagents(parentSessionId),
      eventStore: options.eventStore ?? createInMemorySessionEventStore(),
      sessionStore,
      sessionMailboxPort,
      logger,
      executionPort,
      workspaceHookAdmission: workspaceHookRuntimeSecurity?.admission,
      workspaceHookSnapshot: workspaceHookRuntimeSecurity?.snapshot,
      browserControlPort,
      fileSystemPort,
      httpClientPort,
      imageProcessorPort,
      pdfDocumentPort,
      artifactStore,
      contextSourcePort:
        options.contextSourcePort ?? createNodeContextSourceAdapter({ env: options.env }),
      // The skill port of the session reads the process-level real-time directory: plug-in startup and shutdown, new creation and deletion of skills will take effect on the next ordinary request.
      skillPort:
        configResult.config.features.skill && configResult.config.skills.enabled
          ? (options.skillPort ?? catalogSkillPort)
          : undefined,
      mcpPort,
      mcpToolCatalogPort: options.mcpToolCatalogPort,
      mcpStartupPolicy: options.mcpStartupPolicy,
      eventSink: options.eventSink,
      onOffPeakLifecycleEvent: options.onOffPeakLifecycleEvent
        ? (event) => options.onOffPeakLifecycleEvent!({ ...event, sessionId })
        : undefined,
      modelFactory,
      modelIoDir,
      providerRuntimeHeadersPort: options.providerRuntimeHeadersPort,
      readReplyLanguage: options.readReplyLanguage,
      resolveEffectiveModelSelection: options.resolveEffectiveModelSelection,
      isRemoteWorkspace: () =>
        isRemoteWorkspaceIdentity(runtimeConfig.memory?.workspaceIdentity ?? ""),
      permissionBroker: options.permissionBroker,
      permissionService,
      workflowPort: scriptWorkflowFacade.workflowPort,
      dynamicWorkflowRunPort,
      dynamicWorkflowSnippetPort,
      modelCatalogPort,
      sessionControl,
      automationPort: options.automationPort,
      offPeakPort: options.offPeakPort,
      topicResourcePort: options.topicResourcePort,
      pluginDiscoveryPort: options.pluginDiscoveryPort,
      appVersion,
      traceContext,
    });
    markRuntimeConstructed({
      hasInjectedModelAdapter: options.modelAdapter !== undefined,
      sessionId,
      startupTimer,
    });
    completeAppStartup({
      sessionId,
      startupTimer,
      workingDirectory,
    });
    scheduleStartupLogRetentionCleanup(loggerFactory, logger);
    const inputFacade = createInputFacade({
      cliDefaultSelection,
      artifactStore,
      customCommandPromptResolver: async (text, resolverOptions) => {
        const builtin = resolvePixCodeBuiltinPromptCommandInvocation(text, {
          // The built-in `/workflow` must not be expanded when dynamic workflow grayscale is turned off (DWG-03). The directory side has moved it from the `/` panel
          // Eliminated, but the user can still enter the command name by hand, and the two paths must give the same conclusion. Standalone CLI for TUI and headless
          // Press --workflow-mode to explicitly obtain the value; if absent (embedded in the process), there is no access control, see the runtimeConfig field comment.
          dynamicWorkflowEnabled: runtimeConfig.dynamicWorkflowEnabled,
          workingDirectory,
        });
        if (builtin !== undefined) {
          if (builtin.name === BUILTIN_WORKFLOW_COMMAND_NAME) {
            // The expansion of `/workflow` is the activation point of the onDemand session (launch.md "On demand: activation"):
            // It precedes executeTurn, and the first model request of this round comes with ten tools. alwaysOn / no-op in activated sessions.
            // The question is about runtime rather than runtimeConfig in the closure - config is copied during construction, and the closure cannot see the flip.
            await runtime?.activateDynamicWorkflowTools({
              source: "command",
              traceContext: resolverOptions?.traceContext ?? traceContext,
            });
            // Expand the same and click the session capabilities label (docs/design/v2/model/session-features-header.md);
            // When grayscale is turned off, the command does not expand and does not enter this branch, so it is not executed.
            runtime?.recordSessionFeature({
              feature: ModelRequestSessionFeature.WorkflowCmd,
              traceContext: resolverOptions?.traceContext ?? traceContext,
            });
          }
          return builtin.prompt;
        }
        return await resolvePixCodeCustomCommandPrompt(text, {
          additionalDirectories: options.additionalDirectories,
          env: options.env,
          logger,
          projectConfigPath: options.projectConfigPath,
          skipUserConfig: options.skipUserConfig,
          userConfigPath: options.userConfigPath,
          workingDirectory,
        });
      },
      resolveNativeInteractivePrompt: async (text) => {
        const nativeInteractive = isNativeInteractiveIntent(text);
        const visualExplanation = !nativeInteractive && isVisualExplanationIntent(text);
        if (!nativeInteractive && !visualExplanation) return undefined;
        // `--prompt` and /skill callers already wrap the turn themselves; nesting a second
        // "use the skill" instruction changes the task text the model receives.
        if (text.trimStart().startsWith("Use the skill named `")) return undefined;
        const catalog = await getRuntime().getSkillCatalog(traceContext);
        const hasVisualize = catalog.skills.some(
          (skill) => skill.name === "visualize" || skill.qualifiedName === "visualize:visualize",
        );
        return hasVisualize
          ? buildSkillTurnPrompt("visualize", text, {
              requireVisualizationReference: visualExplanation,
            })
          : undefined;
      },
      inputHistoryStore,
      logger,
      prepareUserExecutionBoundary,
      runtime,
      sessionId,
      traceContext,
    });
    const workflowFacade = createWorkflowFacade({
      agentTelemetry: modelTelemetry.agentExecution,
      appOptions: options,
      appVersion,
      artifactStore,
      cliStorageRoot,
      configResult,
      eventSink: options.eventSink,
      imageProcessorPort,
      pdfDocumentPort,
      logger,
      modelFactory,
      permissionService,
      prepareUserExecutionBoundary,
      runtime,
      runtimeConfig,
      sessionId,
      sessionStore,
      storageRoot,
      traceContext,
      workingDirectory,
    });
    // A run that has stopped running will automatically resume when the quota is reached (dynamic-workflow-quota-resume.ts). The continuation is the same as the "resume" of the UI.
    // (port.resume → Heavy arm tracking: final state notification, background task entry, resident guardrail), plus unified execution boundary: cold start rework
    // The session may not have been restored from storage.
    const quotaAutoResume =
      dynamicWorkflowRunPort === undefined ||
      dynamicWorkflowJournal === undefined ||
      typeof dynamicWorkflowRunPort.resume !== "function"
        ? undefined
        : startWorkflowQuotaAutoResume({
            journal: dynamicWorkflowJournal,
            logger,
            parentSessionId: sessionId,
            resume: async (runId) => {
              await prepareUserExecutionBoundary({ traceContext });
              const result = await dynamicWorkflowRunPort.resume!(runId);
              if (result.ok) {
                await getRuntime().trackResumedDynamicWorkflowRun({
                  runId: result.runId,
                  ...(result.toolCallId === undefined ? {} : { toolCallId: result.toolCallId }),
                  traceContext,
                });
              }
              return result;
            },
            subscribeRunSettled: (listener) => dynamicWorkflowRunPort.subscribeRunSettled(listener),
          });
    const sessionFacade = createSessionFacade({
      closeScriptWorkflowRuns: () => scriptWorkflowFacade.closeScriptWorkflowRuns(),
      cliDefaultSelection,
      // Stop the dwf run owned by this session when the app is closed:
      // The engine lives in the closure of this App. If you close the App without stopping it, the journal line will stop running and wait for the next orphan convergence.
      ...(dynamicWorkflowRunPort === undefined
        ? {}
        : {
            closeDynamicWorkflowRuns: () => {
              // Automatically resume after stopping first: The shut down service refuses to resume, and the timer at the end should not hit it again.
              quotaAutoResume?.dispose();
              return dynamicWorkflowRunPort.close();
            },
          }),
      configResult,
      getConfiguredMcpServers: () =>
        mcpConfigurationSource?.getSnapshot().servers ?? configuredMcpServers,
      ...(options.configuredDefaultModelSelection
        ? {
            configuredDefaultModelSelection: options.configuredDefaultModelSelection,
          }
        : {}),
      executionPort,
      localSettingStore,
      logger,
      loggerFactory,
      mcpPort,
      ownsExecutionPort,
      ownsMcpPort,
      closeNodeReplBrowserBroker: async () => {
        await ownedNodeReplBrowserBroker?.close();
      },
      closeSkillCatalog: () => catalogSkillPort?.close(),
      ownsSessionStore,
      prepareUserExecutionBoundary,
      prepareResume,
      projectID,
      providerRegistry: options.providerRegistry,
      resolveUiLocale: (locale) => resolveEffectiveLocale(locale, options),
      runtime,
      sessionId,
      sessionStore,
      traceContext,
      untrustedProjectMcpServers,
      workingDirectory,
    });

    const closeSession = sessionFacade.close;
    const resolvePromptAttachment = async (input: {
      ref: string;
      mime: string;
      messageId?: string;
      attachmentIndex?: number;
    }): Promise<{ ref: string; mediaType: string; artifactUri?: string }> => {
      let ref = input.ref;
      let mediaType = input.mime;
      let artifactUri: string | undefined;
      if (input.messageId && input.attachmentIndex !== undefined) {
        // Previewing a single attachment has decoded the entire session via messages(); long sessions will be scanned synchronously
        // All parts, regardless of bad lines, will also cause the target preview to fail. Just click session/message to read at a fixed point.
        const persistedMessage = await sessionStore.messageWithParts({
          sessionID: sessionId,
          messageID: input.messageId as MessageId,
        });
        const persistedAttachment = persistedMessage?.parts.filter((part) => part.type === "file")[
          input.attachmentIndex
        ];
        if (persistedAttachment?.type === "file") {
          mediaType = persistedAttachment.mime;
          // The ref of live row is still the original path; if read directly, the source file will be deleted or overwritten.
          // The hot preview will be inconsistent with the cold recovery artifact. Immutable copies of the same message/index must be taken first.
          artifactUri =
            persistedAttachment.metadata?.artifactUri ??
            (persistedAttachment.url.startsWith("pixcode-artifact://")
              ? persistedAttachment.url
              : undefined);
          ref =
            artifactUri ??
            (!persistedAttachment.url.startsWith("data:") ? persistedAttachment.url : input.ref);
        }
        // The message row will be dropped into the library one by one before subsequent FileParts; when the target part is not yet visible, it should still be
        // Using an input.ref already authorized by the current projection cannot create a brief preview failure window.
      }
      return { ref, mediaType, ...(artifactUri ? { artifactUri } : {}) };
    };
    const app: PixCodeApp = {
      sessionId,
      traceId: traceContext.traceId,
      runtime,
      respondWorkspaceHookReview: (input) =>
        workspaceHookRuntimeSecurity?.respond(
          {
            sessionId: input.sessionId,
            taskId: input.taskId,
            runId: input.runId,
            ...(input.remoteSessionId ? { remoteSessionId: input.remoteSessionId } : {}),
            workspaceIdentity: input.workspaceIdentity,
            bundleDigest: input.bundleDigest,
            reviewFlowId: input.reviewFlowId,
            generation: input.generation,
            interactionId: input.interactionId,
          },
          input.decision,
        ) ??
        Promise.resolve({
          accepted: false as const,
          reasonCode: "workspace_hooks_require_trust_capable_host" as const,
        }),
      toggleWorkspaceHookReviewItem: (input) =>
        workspaceHookRuntimeSecurity?.toggle(
          {
            sessionId: input.sessionId,
            taskId: input.taskId,
            runId: input.runId,
            ...(input.remoteSessionId ? { remoteSessionId: input.remoteSessionId } : {}),
            workspaceIdentity: input.workspaceIdentity,
            bundleDigest: input.bundleDigest,
            reviewFlowId: input.reviewFlowId,
            generation: input.generation,
            interactionId: input.interactionId,
          },
          input.reviewItemId,
          input.enabled,
        ) ??
        Promise.resolve({
          accepted: false as const,
          reasonCode: "workspace_hooks_require_trust_capable_host" as const,
        }),
      revokeWorkspaceHookTrust: (input) =>
        ("hookDeclarationDigests" in input
          ? workspaceHookRuntimeSecurity?.revokeCurrent(input)
          : workspaceHookRuntimeSecurity?.revoke(
              {
                sessionId: input.sessionId,
                taskId: input.taskId,
                runId: input.runId,
                ...(input.remoteSessionId ? { remoteSessionId: input.remoteSessionId } : {}),
                workspaceIdentity: input.workspaceIdentity,
                bundleDigest: input.bundleDigest,
                reviewFlowId: input.reviewFlowId,
                generation: input.generation,
                interactionId: input.interactionId,
              },
              input.reviewItemIds,
            )) ??
        Promise.resolve({
          accepted: false as const,
          reasonCode: "workspace_hooks_require_trust_capable_host" as const,
        }),
      requestWorkspaceHookReview: (input) =>
        workspaceHookRuntimeSecurity?.requestReview({
          workspaceIdentity: input.workspaceIdentity,
          bundleDigest: input.bundleDigest,
        }) ??
        Promise.resolve({
          accepted: false as const,
          reasonCode: "workspace_hooks_require_trust_capable_host" as const,
        }),
      // Settings pretrust is called by the server according to the workspace after writing to the disk: reload the Trust store to this
      // The coordinator of the session and resends the admission status (see types.ts comments for details).
      reloadWorkspaceHookTrust: () =>
        workspaceHookRuntimeSecurity?.reloadTrust() ?? Promise.resolve(),
      reloadWorkspaceMcpTrust: () =>
        mcpPort?.refreshWorkspaceTrustAdmission?.() ?? Promise.resolve(),
      setModelIoFullRetentionEnabled: (enabled) =>
        modelAdapter.setModelIoFullRetentionEnabled(enabled),
      readToolResultArtifact: (uri) =>
        artifactStore.readToolResultArtifact({ uri, trace: traceContext }),
      // The whole process of wire/staging is decoded chunk; only after complete checksum commit
      // Restore the existing data-URL artifact form within the CLI process, keeping the provider read chain compatible.
      writePromptAttachment: async (input) => {
        const artifact = await artifactStore.writeToolResultArtifact({
          content: `data:${input.mime};base64,${Buffer.from(input.bytes).toString("base64")}`,
          contentType: "text/plain",
          retention: "session",
          sessionId,
          toolCallId: `prompt-attachment-upload-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
          toolName: "prompt-attachment:upload",
          trace: traceContext,
        });
        if (
          input.mime.startsWith("image/") ||
          input.mime.startsWith("video/") ||
          input.mime.split(";", 1)[0]?.trim().toLowerCase() === "application/pdf"
        ) {
          // Derived media is just a rebuildable cache; real IO failures don't break durable data URLs, and final request projections are ensured again.
          void artifactStore
            .primeMediaAttachmentPath?.({
              bytes: input.bytes,
              mediaType: input.mime,
              uri: artifact.uri,
            })
            .catch(() => undefined);
        }
        return { ref: artifact.uri };
      },
      readPromptAttachment: async (input) => {
        const { ref, mediaType } = await resolvePromptAttachment(input);
        // Reading must stay within the session runtime: artifacts go to the session store, and paths go to the current
        // FileSystemPort, SSH/WSL/Docker will hit the correct remote file system.
        if (ref.startsWith("pixcode-artifact://")) {
          const artifact = await artifactStore.readToolResultArtifact({
            uri: ref,
            trace: traceContext,
          });
          return decodePromptAttachmentDataUrl(artifact.content, mediaType, input.maxBytes);
        }
        const read = await fileSystemPort.readBinaryFile({
          path: ref,
          maxBytes: input.maxBytes,
          trace: traceContext,
        });
        return { bytes: read.content, mediaType };
      },
      statPromptAttachment: async (input) => {
        const { ref, mediaType, artifactUri } = await resolvePromptAttachment(input);
        if (artifactUri) {
          if (!artifactStore.statToolResultArtifact) {
            throw new PixCodeAttachmentFaultError(PIXCODE_ATTACHMENT_FAULT_CODES.statUnsupported);
          }
          const result = await artifactStore.statToolResultArtifact({
            uri: artifactUri,
            trace: traceContext,
          });
          // Root cause: Previously, the artifact file size (data URL text length, about 4/3 of the original image) and the file itself were directly returned.
          // contentType(text/plain). Share preflight compares it with the original number of bytes recorded in the line. All artifacts
          // Saved attachments are misjudged as "changed before sharing" and skipped, and attachments that are close to the upper limit are also misjudged as exceeding the limit.
          // Upload attachments will always be placed according to the data URL; if it is not a data URL, it will be treated as an invalid artifact just like the read path.
          if (result.dataUrlPayloadBytes === undefined) {
            throw new Error("fault.attachment.previewArtifactInvalid");
          }
          return {
            totalBytes: result.dataUrlPayloadBytes,
            mediaType,
            ...(result.mtimeMs === undefined ? {} : { mtimeMs: result.mtimeMs }),
          };
        }
        const result = await fileSystemPort.stat({ path: ref, trace: traceContext });
        if (result.kind !== "file") {
          // Directory/symbolic link/disappeared means "this attachment is no longer a shareable file", use the stable code to throw it up,
          // Let the share preflight handle classifications with certainty, rather than guessing based on erroneous text.
          throw new PixCodeAttachmentFaultError(PIXCODE_ATTACHMENT_FAULT_CODES.statNotFile);
        }
        return {
          totalBytes: result.sizeBytes,
          mediaType,
          ...(result.mtimeMs === undefined ? {} : { mtimeMs: result.mtimeMs }),
        };
      },
      resolvePromptAttachmentPreviewSource: async (input) => {
        const resolved = await resolvePromptAttachment(input);
        if (!resolved.mediaType.startsWith("video/")) return { kind: "chunked" };
        if (resolved.artifactUri) {
          if (!artifactStore.ensureMediaAttachmentPath) return { kind: "chunked" };
          try {
            const materialized = await artifactStore.ensureMediaAttachmentPath({
              uri: resolved.artifactUri,
              mediaType: resolved.mediaType,
            });
            if (materialized.status === "ready" && materialized.path.trim()) {
              return {
                kind: "local_path",
                path: materialized.path,
                mediaType: resolved.mediaType,
              };
            }
          } catch {
            // The artifact remains an immutable fact; failure to fork the file only allows the gateway to fall back on the artifact chunk.
          }
          return { kind: "chunked" };
        }
        if (isAbsolute(resolved.ref)) {
          return {
            kind: "local_path",
            path: resolved.ref,
            mediaType: resolved.mediaType,
          };
        }
        return { kind: "chunked" };
      },
      ...sessionFacade,
      close: async () => {
        try {
          // First turn off manager access and wait for the background root to disconnect the disk, and then let the initiating session close the shared storage it owns.
          try {
            await standaloneSessionControl?.close();
          } finally {
            await closeSession?.();
          }
        } finally {
          try {
            providerModelRuntime?.dispose();
          } finally {
            try {
              await modelTelemetry.shutdown();
            } catch (error) {
              // Telemetry failure does not mean that the session still occupies running resources, nor does it cover the real shutdown error.
              logger.warn("Session telemetry shutdown failed", {
                event: "session.telemetry_shutdown.failed",
                error: error instanceof Error ? error.message : String(error),
              });
            }
          }
        }
      },
      ...workflowFacade,
      ...scriptWorkflowFacade,
      // dwf event log reading side. **Optional capability**: When the journal is unavailable, the run service will not be constructed at all.
      // This method is subsequently absent, and the v4 gateway's ability to structure responses accordingly does not support errors - "No event" and
      // "This session does not have this capability" must be distinguishable by the renderer.
      ...(dynamicWorkflowRunPort === undefined
        ? {}
        : {
            listDynamicWorkflowRunEvents: async (input: {
              runId: string;
              afterSequence?: number;
              limit?: number;
              maxBytes?: number;
            }) =>
              dynamicWorkflowRunPort.listEvents(input.runId, {
                ...(input.afterSequence === undefined
                  ? {}
                  : { afterSequence: input.afterSequence }),
                ...(input.limit === undefined ? {} : { limit: input.limit }),
                ...(input.maxBytes === undefined ? {} : { maxBytes: input.maxBytes }),
              }),
          }),
      // Read the user interface product of workflow run. Register all three together,
      // Absent together: they are three slices of the same journal reading surface. Partial presence will only cause the UI to get a card.
      // But the side panel cannot be opened. The three port members are all optional (the stub port does not accompany the operation), so they are detected one by one.
      // ⚠ Terminology: artifact = the output that a script publishes to the user, not the `output` (the top-level return value) on the port.
      ...(dynamicWorkflowRunPort === undefined ||
      typeof dynamicWorkflowRunPort.listArtifacts !== "function" ||
      typeof dynamicWorkflowRunPort.listArtifactItems !== "function" ||
      typeof dynamicWorkflowRunPort.readArtifact !== "function"
        ? {}
        : {
            listDynamicWorkflowRunArtifacts: async (input: { runId: string }) =>
              dynamicWorkflowRunPort.listArtifacts!(input.runId),
            listDynamicWorkflowRunArtifactItems: async (input: {
              runId: string;
              artifactId: string;
              afterSequence?: number;
              limit: number;
              maxBytes: number;
              fields?: readonly string[];
            }) =>
              dynamicWorkflowRunPort.listArtifactItems!(input.runId, input.artifactId, {
                ...(input.afterSequence === undefined
                  ? {}
                  : { afterSequence: input.afterSequence }),
                limit: input.limit,
                maxBytes: input.maxBytes,
                ...(input.fields === undefined ? {} : { fields: input.fields }),
              }),
            readDynamicWorkflowRunArtifact: async (input: {
              runId: string;
              artifactId: string;
              version: number;
            }) =>
              dynamicWorkflowRunPort.readArtifact!(input.runId, input.artifactId, input.version),
          }),
      // Workspace transcript of workflow run: two together
      // The reasons for registration and absence at the same time are the same as those for the product.
      ...(dynamicWorkflowRunPort === undefined ||
      typeof dynamicWorkflowRunPort.listWorkspaceNodes !== "function" ||
      typeof dynamicWorkflowRunPort.readWorkspaceNodeResult !== "function"
        ? {}
        : {
            listDynamicWorkflowRunWorkspaceNodes: async (input: { runId: string }) =>
              dynamicWorkflowRunPort.listWorkspaceNodes!(input.runId),
            readDynamicWorkflowRunNodeResult: async (input: {
              runId: string;
              siteId: string;
              ordinal: number;
              maxBytes: number;
            }) =>
              dynamicWorkflowRunPort.readWorkspaceNodeResult!(
                input.runId,
                input.siteId,
                input.ordinal,
                { maxBytes: input.maxBytes },
              ),
          }),
      // Session-level lifecycle reading of dwf run (on-the-fly counting + billing subscription). The consumer is the host's provider registry
      // Security boundary: subagents share the live adapter of this session, and replace registry will dispose during the flight run.
      // The requested resources they are bound to. The conditions for absence are the same as above.
      ...(dynamicWorkflowRunPort === undefined ? {} : {}),
      // Enumeration side of dwf run (discovery query after restart). The ability absence condition is the same as above; the port's listRunsForSession
      // It is an optional member, and this capability will not be registered when the method is absent.
      ...(dynamicWorkflowRunPort === undefined ||
      typeof dynamicWorkflowRunPort.listRunsForSession !== "function"
        ? {}
        : {
            listDynamicWorkflowRuns: async (input: { limit?: number }) =>
              dynamicWorkflowRunPort.listRunsForSession!(input.limit),
          }),
      ...(dynamicWorkflowRunPort?.getActivityHistory
        ? { getWorkflowActivityHistory: () => dynamicWorkflowRunPort.getActivityHistory!() }
        : {}),
      // Cold replay of workflow run. The conditions for ability absence are the same as above.
      ...(dynamicWorkflowRunPort === undefined ||
      typeof dynamicWorkflowRunPort.replayProgressForSession !== "function"
        ? {}
        : {
            replayDynamicWorkflowRuns: async (input: { excludeRunIds: ReadonlySet<string> }) =>
              dynamicWorkflowRunPort.replayProgressForSession!(input),
          }),
      // Recovery from dwf run. The conditions for absent ability are the same as above; in addition
      // The resume of the port is an optional member (the stub port does not accompany the run), and this capability will not be registered when the method is absent——
      // For renderer, "port absence" and "method absence" are the same business fact.
      ...(dynamicWorkflowRunPort === undefined ||
      typeof dynamicWorkflowRunPort.resume !== "function"
        ? {}
        : {
            resumeWorkflowRun: async (input: { workId: string; name?: string }) => {
              const result = await dynamicWorkflowRunPort.resume!(input.workId);
              if (result.ok) {
                // The tracking arm must follow a successful resume: registry registration (recovery guardrail), backgroundWorks
                // Entry (cancellable), final state notification. port.resume has replaced the registry entry first,
                // The waiter therefore hangs on the new settlement promise (run service header invariant 5).
                await getRuntime().trackResumedDynamicWorkflowRun({
                  runId: result.runId,
                  ...(result.toolCallId === undefined ? {} : { toolCallId: result.toolCallId }),
                  ...(input.name === undefined ? {} : { name: input.name }),
                  traceContext,
                });
              }
              return result;
            },
          }),
      // The hub directly launches a saved workflow. Ability absence condition and
      // The resumeWorkflowRun family is consistent: the dwf port is not registered when the entire dwf port is absent (stub/single test host) - the GUI gets it accordingly
      // Capability not supported errors are displayed as they are, instead of mistaking "direct startup not supported" as a failed startup.
      // Isomorphic to the /goal control wheel: first go to the unified user execution boundary (read shell settings and complete resume preparation),
      // Then the runtime parses + verifies + compiles + launches the wheel + submit.
      ...(dynamicWorkflowRunPort === undefined
        ? {}
        : {
            startSavedWorkflow: async (input: {
              name: string;
              scope?: "project" | "global";
              args?: Record<string, unknown>;
            }) => {
              await prepareUserExecutionBoundary({ traceContext });
              return await getRuntime().startSavedWorkflowRun({ ...input, traceContext });
            },
          }),
      // GUI "Configuration". it
      // The precursor script is used, so the port must be able to both amend and read back the script; if one is missing, it will not be registered, and the GUI retrieval capability is not supported.
      // The same user execution boundary as startSavedWorkflow: the cold-restored session first restores the Session boundary and then enters the setting wheel.
      ...(dynamicWorkflowRunPort === undefined ||
      typeof dynamicWorkflowRunPort.amend !== "function" ||
      typeof dynamicWorkflowRunPort.getScript !== "function"
        ? {}
        : {
            amendWorkflowRunSettings: async (
              input: Omit<AmendWorkflowRunSettingsInput, "traceContext">,
            ) => {
              await prepareUserExecutionBoundary({ traceContext });
              return await getRuntime().amendWorkflowRunSettings({ ...input, traceContext });
            },
          }),
      ...createPluginFacadeForApp({ configResult, options, workingDirectory }),
      getPluginReferenceCatalog: () => pluginReferenceCatalog,
      getSkillCatalog: async () => {
        // The Skill directory belongs to the context initialization result. Cold recovery must first restore the Session boundary before reading
        // The snapshot of the new runtime cannot be scanned independently using the old working directory after bypassing resume.
        await prepareUserExecutionBoundary({ traceContext });
        return await getRuntime().getSkillCatalog(traceContext);
      },
      resume: resumeFromStore,
      ...inputFacade,
    };
    standaloneSessionControl?.attachRoot(app, standaloneRootProvenance);
    return app;
  } catch (error) {
    await standaloneSessionControl?.close();
    mcpConfigurationSource?.close();
    // The runtime will not close the port when startup fails; it will release the directory reference after the acquisition is completed.
    void skillCatalogPending?.then(
      (port) => port.close(),
      () => undefined,
    );
    providerModelRuntime?.dispose();
    void modelTelemetry.shutdown().catch(() => undefined);
    void ownedNodeReplBrowserBroker?.close();
    startupTimer.fail("PixCode app startup failed", error, {
      context: { sessionId, workingDirectory },
      event: "bootstrap.app.startup.failed",
      stage: "total",
    });
    throw error;
  }
}
