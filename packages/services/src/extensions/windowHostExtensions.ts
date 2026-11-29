import { randomUUID } from "node:crypto";
import { join } from "node:path";
import {
  ChannelClient,
  ChannelServer,
  Emitter,
  MessagePortProtocol,
  ProxyChannel,
  type Event,
  type IDisposable,
  type MessagePortLike,
} from "@pixcode/rpc";
import {
  EXTENSION_HOST_CHANNEL,
  EXTENSION_WINDOW_CHANNEL,
  applyContributionMessage,
  contributionMessageSchema,
  executeCommandInputSchema,
  decideExtensionActivationInputSchema,
  describeExtensionEnableInputSchema,
  extensionEnvSchema,
  getExtensionRecentActionsInputSchema,
  grantExtensionInputSchema,
  revokeExtensionInputSchema,
  notificationsShowResultSchema,
  setExtensionNotificationsInputSchema,
  extensionViewInputSchema,
  getExtensionLogsInputSchema,
  grantsCover,
  provideMentionItemsInputSchema,
  resolvePluginManifest,
  resolvedScopeSchema,
  viewRequestInputSchema,
  workbenchReportSchema,
  type ContributionSnapshot,
  type ExtensionDeclaration,
  type ExtensionDeclarations,
  type ExtensionGrantsSnapshot,
  type ExtensionHostStatus,
  type ExtensionLogEntry,
  type ExtensionLogsSnapshot,
  type ExtensionStaticTable,
  type ExtensionWindowToMainMessage,
  type IExtensionHostChannel,
  type MainToExtensionWindowMessage,
  type StaticPlugin,
} from "@pixcode/shared/extension-host";
import type { PluginSandboxHandle, PluginSandboxRegisterInput } from "@pixcode/shared/mcp-apps";
import type { IPluginManagementService } from "#src/plugins/pluginManagement.js";
import type { IModelSelectionService } from "#src/model-provider/providerFacadeServices.js";
import type { PluginMutationSucceededEvent } from "#src/plugins/pluginManagementService.js";
import type { PluginUserOptionsReader } from "#src/pixcode-agent/pluginHostQueriesClient.js";
import type { IPixCodeAgentService } from "#src/pixcode-agent/pixcodeAgent.js";
import type { AppControlServiceHandle } from "#src/app-control/contract.js";
import { createServiceLogger } from "#src/logger/serviceLogger.js";
import {
  createCapabilityGateway,
  createCapabilityHandlers,
  type CapabilityGrantFacts,
} from "#src/extensions/capabilityGateway.js";
import { createContextPump } from "#src/extensions/contextPump.js";
import { createExtensionDraftRelay } from "#src/extensions/draftRelay.js";
import { createEnvState } from "#src/extensions/envState.js";
import { createGenerationPump } from "#src/extensions/generationPump.js";
import { createModelsBackend } from "#src/extensions/modelsBackend.js";
import { readPluginManifest } from "#src/extensions/manifestReader.js";
import { createMentionItemsRouter } from "#src/extensions/mentionItems.js";
import { createAuditLog } from "#src/extensions/auditLog.js";
import { createGrantsStore } from "#src/extensions/grantsStore.js";
import { createGrantRequestRelay } from "#src/extensions/grantRequestRelay.js";
import { createNotificationRelay } from "#src/extensions/notificationRelay.js";
import { createPluginProjects } from "#src/extensions/pluginProjects.js";
import { createSessionsBackend } from "#src/extensions/sessionsBackend.js";
import { createSessionReads } from "#src/extensions/sessionReads.js";
import { createSessionControls } from "#src/extensions/sessionControls.js";
import type { ExtensionTaskRowsSource } from "#src/extensions/sessionListPump.js";
import { createSettingsBackend } from "#src/extensions/settingsBackend.js";
import { createExtensionViewRelay } from "#src/extensions/viewRelay.js";
import { createWorkbenchState } from "#src/extensions/workbenchState.js";
import type {
  ExtensionsContributionsMessage,
  IExtensionsService,
} from "#src/extensions/contract.js";
import type { IExtensionViewsService } from "#src/extensions/views/contract.js";
import type { IExtensionGrantsService } from "#src/extensions/grants/contract.js";
import type { IProjectService } from "#src/project/contract.js";

// Window Host’s extension facade implementation (docs/plugins/extension-host.md §3.4, §3.5, §13, §16.1):
// - The only owner of the static table: the owner of the plug-in list is the CLI. After reading the plug-ins enabled at the user level, read plugin.json one by one for verification.
//   Push the entire copy to the Renderer; only push legal and compatible extension declarations to the extension process. Startup, plug-in management successful, reread on reload.
// - Extend the process (the L1 port of the Main connection) by intergenerational connection, only hold the latest snapshot of the contribution table (running status and dynamic values) and transfer it to the Renderer.
// - The owner of the extended process state is Main: it is transferred to Renderer after being received by parentPort.
// - The owner of the log buffer is also Main (§16.8): appended batches and snapshot return packets are only forwarded without leaving copies.
// - Capability gateway: the only server of the extension-window channel; the backend is Renderer reporting, two data pumps and view relay.

export interface WindowHostExtensionsDeps {
  /** Read the plug-in list (static table, settings.*); settings.update writes the user layer via configurePlugin (§18.1 H1). */
  pluginManagement: Pick<IPluginManagementService, "listPlugins" | "configurePlugin">;
  /**
   * The source of the data pump: context composition and generation rate are generated by the CLI (§3.4); the session read connection uses it as a base to build the connection scope (§17.5).
   * Only passed within this process.
   */
  agent: IPixCodeAgentService;
  /** Window Host controller's task projection (session list pump, §17.5): only passed within this process. By default, list subscriptions are unavailable. */
  taskRows?: ExtensionTaskRowsSource;
  /** Sandbox registration of extended view (Host → Main). Extended views are not available by default. */
  registerSandbox?: (input: PluginSandboxRegisterInput) => Promise<PluginSandboxHandle>;
  /** The local directory used to read the user-level plug-in list (same origin as the Agent's fallback cwd). */
  inventoryWorkspacePath: string;
  /**
   * Reader for the capability settings.get (§16.7): within the Window Host process, contains sensitive values, not on any RPC channel.
   * Undefined is treated as old CLI (only non-sensitive values).
   */
  userOptionsReader: PluginUserOptionsReader | undefined;
  /**
   * Session capability backend (§17.2): createLocalServices facade handed over by onAppControlServiceCreated.
   * Passed only within this process, not on any RPC channel. When undefined, the session capability reports unavailable.
   */
  appControl: AppControlServiceHandle | undefined;
  /** Plug-in project (§17.4, P3c-2): The project service of the local Host, the same saveProject path as the "New Project" in the sidebar. */
  projects: Pick<IProjectService, "readProjects" | "saveProject">;
  /** Source of capability models.list (§18.1 H9): input box model selector same view. The default time is unavailable. */
  modelSelection?: Pick<IModelSelectionService, "getView">;
  /** The data directory of this service (`~/.pixcode/v2/extensions`): authorization record grants.json and audit directory audit/ (§17.7, §17.8). */
  dataDir: string;
  postToMain(message: ExtensionWindowToMainMessage): void;
}

export interface WindowHostExtensions {
  readonly service: IExtensionsService;
  /** Extended view facade: the same state as service (same view transfer), another channel. */
  readonly viewsService: IExtensionViewsService;
  /** Authorization facade (§17.7): Same status as service, another channel; only registered on the desktop local Host. */
  readonly grantsService: IExtensionGrantsService;
  /** Window Host service is ready: read the static table and ask Main to pull the string. */
  announceReady(): void;
  /** L0 message for Main: pair with a wrapped port. */
  receiveControl(
    message: MainToExtensionWindowMessage,
    port?: { port: MessagePortLike; onClose(listener: () => void): void },
  ): void;
  /**
   * Plug-in management operations are successful (installation, uninstallation, start-stop, configuration): re-read the static table and re-push the extension declaration; configuration or reset of the user layer
   * Also notify the plugin's settings.onDidChange (§16.7).
   */
  refreshInventory(change?: PluginMutationSucceededEvent): void;
  dispose(): void;
}

interface Connection {
  gen: number;
  protocol: MessagePortProtocol;
  server: ChannelServer;
  client: ChannelClient;
  host: IExtensionHostChannel;
  subscription: IDisposable;
}

export function createWindowHostExtensions(deps: WindowHostExtensionsDeps): WindowHostExtensions {
  // Only created in Window Host (Node): createServiceLogger cannot be called on the top level of the module reachable by Renderer.
  const logger = createServiceLogger("extensions");
  const contributions = new Emitter<ExtensionsContributionsMessage>();
  const hostStatus = new Emitter<ExtensionHostStatus>();
  const logs = new Emitter<ExtensionLogEntry[]>();
  /** Log snapshot request in transit: Main will respond as soon as it is received, and pair according to requestId; it will fail when the service is destroyed, and there is no timeout. */
  const logRequests = new Map<
    string,
    { resolve(snapshot: ExtensionLogsSnapshot): void; reject(error: Error): void }
  >();
  let status: ExtensionHostStatus = { state: "starting", gen: 0 };
  let snapshot: ContributionSnapshot | null = null;
  let table: ExtensionStaticTable = { rev: 0, plugins: [] };
  /** Generated by the same read; it is null when the list has not been read, and no empty statement is pushed to the expansion process. */
  let declarations: ExtensionDeclarations | null = null;
  let connection: Connection | null = null;
  /** Reread and push serialization: Pushes during matchmaking are ranked after rereads in transit, and the expansion process always receives the latest statement. */
  let staticChain: Promise<void> = Promise.resolve();
  let disposed = false;
  const workbench = createWorkbenchState();
  const env = createEnvState();
  const contextPump = createContextPump({ agent: deps.agent, workbench, logger });
  const generationPump = createGenerationPump({ agent: deps.agent, workbench, logger });
  const views = createExtensionViewRelay({
    connection: () => (connection ? { gen: connection.gen, host: connection.host } : null),
    staticTable: () => table,
    workbench,
    ...(deps.registerSandbox ? { registerSandbox: deps.registerSandbox } : {}),
    logger,
  });
  const settings = createSettingsBackend({
    reader: deps.userOptionsReader,
    pluginManagement: deps.pluginManagement,
    inventoryWorkspacePath: deps.inventoryWorkspacePath,
    logger,
  });
  const drafts = createExtensionDraftRelay({ logger });
  const provideMentionItems = createMentionItemsRouter({
    staticTable: () => table,
    connection: () => (connection ? { gen: connection.gen, host: connection.host } : null),
    agent: deps.agent,
    logger,
  });
  // The unique owner of user authorization (grants.json) and audit log (§17.7, §17.8).
  const grants = createGrantsStore({ filePath: join(deps.dataDir, "grants.json"), logger });
  const audit = createAuditLog({ dir: join(deps.dataDir, "audit"), logger });
  const sessions = createSessionsBackend({
    appControl: deps.appControl,
    currentGen: () => connection?.gen ?? null,
    covers: (pluginId, grant) => grants.covers(pluginId, grant),
    audit,
    logger,
  });
  // Session read connections (§17.5): list pumps, per-session shared mirrors, and readRows; connection scopes and extended process generations.
  const reads = createSessionReads({
    agent: deps.agent,
    sessions,
    taskRows: deps.taskRows,
    localSourceServerId: () => deps.appControl?.sourceServerId,
    currentGen: () => connection?.gen ?? null,
    // Scope checking for interactive subscriptions (§17.12): Sessions in plugin projects. The controls are created below and are ready when called.
    controlScope: (pluginId, session) => controls.assertScope(pluginId, session),
    logger,
  });
  /** The gateway reviews open signals that require authorization subscription: authorization status changes, static table retransmission. */
  const grantFactsChanged = new Emitter<void>();
  const grantsSubscription = grants.onDidChange(() => grantFactsChanged.fire());
  const models = createModelsBackend({ modelSelection: deps.modelSelection, logger });
  const grantState = (pluginId: string) =>
    grants.snapshot().plugins.find((plugin) => plugin.pluginId === pluginId);
  const grantRequests = createGrantRequestRelay({ state: grantState, logger });
  const notifications = createNotificationRelay({
    staticTable: () => table,
    grantState,
    logger,
  });
  // Plug-in projects are only read and written by the existing project service (§17.4): the name is taken from the static table, and the data directory is taken from the extended declaration (H6), which are the same list read by this service.
  const pluginProjects = createPluginProjects({
    projects: deps.projects,
    plugin(pluginId) {
      const entry = table.plugins.find((plugin) => plugin.pluginId === pluginId);
      if (!entry) return null;
      const dataPath = declarations?.plugins.find(
        (plugin) => plugin.pluginId === pluginId,
      )?.dataPath;
      return { name: entry.name, ...(dataPath ? { dataPath } : {}) };
    },
    sourceServerId: () => deps.appControl?.sourceServerId,
    logger,
  });
  // Answering Approvals, Questions, and Switching Permission Modes (§17.12): Full Access = The manifest declares sessions.fullAccess and the user granted it.
  const controls = createSessionControls({
    agent: deps.agent,
    reads,
    sessions,
    pluginProjects,
    fullAccess(pluginId) {
      const declared = grantFacts.declared(pluginId);
      if (!declared || !grantsCover(declared.grants, "sessions.fullAccess")) return "not-declared";
      return grants.covers(pluginId, "sessions.fullAccess") ? "granted" : "not-granted";
    },
    logger,
  });
  const handlers = createCapabilityHandlers({
    workbench,
    env,
    context: contextPump,
    generation: generationPump,
    models,
    views,
    settings,
    sessions,
    pluginProjects,
    reads,
    controls,
    drafts,
    grantRequests,
    notifications,
  });
  // The gateway checks two facts for authorization: the manifest statement comes from the static table (this service is the owner), and the user authorization comes from the authorization record.
  const grantFacts: CapabilityGrantFacts = {
    declared(pluginId) {
      const extension = table.plugins.find((plugin) => plugin.pluginId === pluginId)?.extension;
      return extension?.state === "ok"
        ? { grants: extension.grants, protocols: extension.protocols }
        : null;
    },
    granted: (pluginId, grant) => grants.covers(pluginId, grant),
    onDidChange: grantFactsChanged.event,
  };

  const detach = (reason: string) => {
    const current = connection;
    if (!current) return;
    connection = null;
    // View instances belonging to this generation of extension processes are discarded and the tabs are rebuilt according to the new generation.
    views.detach();
    // Session calls from the old generation (wait up to 300 seconds) are also aborted: as a result, there are no receivers.
    sessions.abortAll();
    // The read connection scope and mirror belong to this generation: they are released together (scope.dispose() unsubscribes all).
    reads.detach();
    current.subscription.dispose();
    current.server.dispose();
    current.client.dispose();
    current.protocol.disconnect();
    logger.info(undefined, `extension host detached gen=${current.gen} (${reason})`);
    if (snapshot) {
      snapshot = null;
      contributions.fire({ kind: "detached" });
    }
  };

  /** Queue into the serial chain; return the result of this step (if it fails, a warn will be recorded as usual, and the chain will not be interrupted). */
  const enqueueStatic = (label: string, task: () => Promise<void>): Promise<void> => {
    const run = staticChain.then(task);
    staticChain = run.catch((error: unknown) => {
      logger.warn(undefined, `${label} failed`, {
        message: error instanceof Error ? error.message : String(error),
      });
    });
    return run;
  };

  /** Last read manifest: Plugin manifests can be republished without re-reading after activation confirmation decisions have changed (§17.7). */
  let resolvedPlugins: Array<{ entry: StaticPlugin; declaration: ExtensionDeclaration | null }> =
    [];

  /**
   * Publish static tables and extension declarations based on the last read list. Plug-ins waiting for activation confirmation (pending) and choosing not to activate (declined)
   * Without the extended declaration, this item in the static table has activation (§17.7, P3b).
   */
  const publishStatic = (reason: string) => {
    table = {
      rev: table.rev + 1,
      plugins: resolvedPlugins.map(({ entry }) => {
        const activation = grants.activationHold(entry.pluginId);
        return activation ? { ...entry, activation } : entry;
      }),
    };
    declarations = {
      plugins: resolvedPlugins.flatMap(({ entry, declaration }) =>
        declaration && !grants.activationHold(entry.pluginId) ? [declaration] : [],
      ),
    };
    logger.info(
      undefined,
      `static table rev=${table.rev} plugins=${table.plugins.length} extensions=${declarations.plugins.length} held=${table.plugins.filter((plugin) => plugin.activation).length} items=${table.plugins.reduce((count, plugin) => count + plugin.slotItems.length, 0)} (${reason})`,
    );
    contributions.fire({ kind: "static", table });
    grantFactsChanged.fire();
  };

  /**
   * Confirmation after installation from the plug-in store and before activation (§17.7, P3b): The successful installation signal does not have a plug-in id, so it is judged according to the static table.
   * New plug-ins that have legal extensions and have main will not be activated when other plug-ins already hold valid session permissions, and will be recorded as pending.
   */
  const holdNewlyInstalled = async (
    resolved: typeof resolvedPlugins,
    previousIds: ReadonlySet<string>,
  ) => {
    for (const { entry } of resolved) {
      const extension = entry.extension;
      if (previousIds.has(entry.pluginId) || extension?.state !== "ok" || !extension.main) continue;
      if (grants.activationHold(entry.pluginId)) continue;
      const holders = grants.holders(entry.pluginId);
      if (holders.length === 0) continue;
      try {
        await grants.holdActivation(entry.pluginId, entry.version);
        logger.info(
          undefined,
          `extension activation held plugin=${entry.pluginId} holders=${holders.length} (installed while other extensions hold session grants)`,
        );
      } catch (error) {
        logger.warn(undefined, `hold extension activation failed plugin=${entry.pluginId}`, {
          code: (error as { code?: unknown } | null)?.code,
        });
      }
    }
  };

  /** Read the plugin list and plugin.json of each plugin, replacing the static table and extension declaration in their entirety (§16.1). */
  const readStaticTable = async (reason: string, options: { installed?: boolean } = {}) => {
    // After reading the authorization record, calculate the static table: the extension statement pushed later allows the extension to be activated, and the session call during activation must see the existing authorization.
    await grants.ready;
    const result = await deps.pluginManagement.listPlugins({
      workspacePath: deps.inventoryWorkspacePath,
      configScope: "user",
    });
    // Extensions only allow user-level enablement (§13): workspace-level enablement does not activate the extension code; unmaterialized plug-in packages do not have a readable manifest.
    const plugins = result.plugins.filter(
      (plugin) =>
        plugin.enabled &&
        plugin.enabledSource !== "workspace" &&
        plugin.packageStatus !== "missing",
    );
    const resolved = await Promise.all(
      plugins.map(async (plugin) =>
        resolvePluginManifest(
          {
            pluginId: plugin.id,
            name: plugin.name,
            ...(plugin.version ? { version: plugin.version } : {}),
            rootPath: plugin.rootPath,
            ...(plugin.dataPath ? { dataPath: plugin.dataPath } : {}),
          },
          await readPluginManifest(plugin.rootPath),
        ),
      ),
    );
    if (disposed) return;
    const previousIds = new Set(table.plugins.map((plugin) => plugin.pluginId));
    // Authorization is recalculated according to the new list (plug-in update: no more questions, more pending authorization, less narrow); plug-ins with fewer effective levels will be called in mid-stream.
    for (const pluginId of grants.reconcile({
      rev: table.rev,
      plugins: resolved.map(({ entry }) => entry),
    }))
      sessions.abortPlugin(pluginId);
    if (options.installed) await holdNewlyInstalled(resolved, previousIds);
    if (disposed) return;
    resolvedPlugins = resolved;
    // Manifest issues are recorded once per plug-in (rereading only occurs when the plug-in manifest changes and is reloaded, and the frequency is low).
    for (const { entry } of resolved) {
      const extension = entry.extension;
      if (extension && extension.state !== "ok") {
        logger.warn(
          undefined,
          `extension ${extension.state} ${entry.pluginId}: ${extension.reason}${extension.state === "invalid" ? ` (${extension.path})` : ""}`,
        );
      }
      for (const problem of entry.problems) {
        logger.warn(
          undefined,
          `manifest item unusable ${entry.pluginId} ${problem.path}: ${problem.reason}`,
        );
      }
      for (const ignored of entry.ignored) {
        logger.info(
          undefined,
          `manifest ignored ${entry.pluginId} ${ignored.path}: ${ignored.reason}`,
        );
      }
    }
    publishStatic(reason);
  };

  const pushDeclarations = async () => {
    const target = connection;
    const current = declarations;
    if (!target || !current) return;
    await target.host.setDeclarations(current);
    logger.info(
      undefined,
      `declarations pushed gen=${target.gen} extensions=${current.plugins.length}`,
    );
  };

  const refreshStatic = (reason: string, options: { installed?: boolean } = {}) =>
    enqueueStatic("refresh extension static table", async () => {
      await readStaticTable(reason, options);
      await pushDeclarations();
    });

  const attach = (gen: number, port: MessagePortLike, onClose: (listener: () => void) => void) => {
    detach(`replaced by gen=${gen}`);
    const protocol = new MessagePortProtocol(port);
    const server = new ChannelServer(protocol, "extension-window");
    server.registerChannel(
      EXTENSION_WINDOW_CHANNEL,
      ProxyChannel.fromService(createCapabilityGateway(handlers, grantFacts, logger, gen)),
    );
    const client = new ChannelClient(protocol);
    const host = ProxyChannel.toService<IExtensionHostChannel>(
      client.getChannel(EXTENSION_HOST_CHANNEL),
    );
    const subscription = host.onDynamicContributions(undefined)((raw) => {
      if (connection?.gen !== gen) return;
      const parsed = contributionMessageSchema.safeParse(raw);
      if (!parsed.success) {
        logger.warn(undefined, `dropped an invalid contribution message gen=${gen}`);
        return;
      }
      const next = applyContributionMessage(snapshot, parsed.data);
      if (!next) {
        logger.debug(undefined, `dropped a stale contribution message gen=${gen}`);
        return;
      }
      snapshot = next;
      if (parsed.data.kind === "snapshot") {
        logger.info(
          undefined,
          `contributions snapshot gen=${next.gen} rev=${next.rev} extensions=${next.extensions.length}`,
        );
      }
      contributions.fire(parsed.data);
    });
    connection = { gen, protocol, server, client, host, subscription };
    views.attach(gen, host);
    onClose(() => {
      if (connection?.protocol === protocol) detach(`port closed gen=${gen}`);
    });
    logger.info(undefined, `extension host paired gen=${gen}`);
    // The new generation received a statement: after the re-reading in progress, the latest one will always be pushed; if the list has not been finished, it will be pushed after the re-reading is completed.
    void enqueueStatic("push extension declarations", pushDeclarations);
  };

  const service: IExtensionsService = {
    onDynamicContributions: () =>
      ((listener: (message: ExtensionsContributionsMessage) => void) => {
        listener({ kind: "static", table });
        listener(snapshot ?? { kind: "detached" });
        return contributions.event(listener);
      }) satisfies Event<ExtensionsContributionsMessage>,
    onDynamicHostStatus: () =>
      ((listener: (next: ExtensionHostStatus) => void) => {
        listener(status);
        return hostStatus.event(listener);
      }) satisfies Event<ExtensionHostStatus>,
    async executeCommand(input) {
      const parsed = executeCommandInputSchema.parse(input);
      const target = connection;
      if (!target) throw new Error("extension host is not connected");
      await target.host.executeCommand(parsed);
    },
    provideMentionItems: (input) =>
      provideMentionItems(provideMentionItemsInputSchema.parse(input)),
    async reload() {
      logger.info(undefined, "reload extensions requested");
      // Please restart Main first: it will take effect immediately even if the expansion process is stuck or stopped without waiting for the list to be read. The ranking of push notifications when matching new generations
      // After re-reading this time, what I got was the re-read statement.
      deps.postToMain({ type: "extension-host/reload" });
      refreshStatic("reload");
    },
    async reportWorkbench(report) {
      const parsed = workbenchReportSchema.parse(report);
      workbench.report(parsed);
      // Pane and focus changes are reported only infrequently.
      logger.info(
        undefined,
        `workbench report sessions=${parsed.sessions.length} drafts=${parsed.sessions.filter((session) => session.isDraft).length}`,
      );
    },
    async reportEnv(next) {
      const parsed = extensionEnvSchema.parse(next);
      // Only reported on language changes, infrequently.
      logger.info(undefined, `env report locale=${parsed.locale}`);
      env.report(parsed);
    },
    getLogs(input) {
      const parsed = getExtensionLogsInputSchema.parse(input ?? {});
      if (disposed) return Promise.reject(new Error("extensions service disposed"));
      const requestId = randomUUID();
      return new Promise<ExtensionLogsSnapshot>((resolve, reject) => {
        logRequests.set(requestId, { resolve, reject });
        try {
          deps.postToMain({ type: "extension-host/logs-request", requestId, ...parsed });
        } catch (error) {
          logRequests.delete(requestId);
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      });
    },
    onDynamicLogs: () => logs.event,
  };

  /** Authorization and revocation are recorded as one audit line each (§17.8). */
  const auditGrantChange = (
    pluginId: string,
    capability: "grants.grant" | "grants.revoke",
    tiers: readonly string[],
  ) =>
    audit.append({
      gen: connection?.gen ?? null,
      pluginId,
      capability,
      ...(tiers.includes("sessions.fullAccess")
        ? { grant: "sessions.fullAccess" as const }
        : tiers.includes("sessions.write")
          ? { grant: "sessions.write" as const }
          : tiers.includes("sessions.read")
            ? { grant: "sessions.read" as const }
            : tiers.includes("notifications")
              ? { grant: "notifications" as const }
              : {}),
      outcome: "ok",
    });

  const revokeGrants = async (pluginId: string, reason: string) => {
    const revoked = await grants.revoke(pluginId, (tiers) =>
      auditGrantChange(pluginId, "grants.revoke", tiers),
    );
    sessions.abortPlugin(pluginId);
    if (revoked.length === 0) return;
    logger.info(
      undefined,
      `extension grants revoked plugin=${pluginId} tiers=${revoked.join(",")} (${reason})`,
    );
  };

  const grantsService: IExtensionGrantsService = {
    onDynamicGrants: () =>
      ((listener: (snapshot: ExtensionGrantsSnapshot) => void) => {
        listener(grants.snapshot());
        return grants.onDidChange(listener);
      }) satisfies Event<ExtensionGrantsSnapshot>,
    async grant(input) {
      const parsed = grantExtensionInputSchema.parse(input);
      const granted = await grants.grant(parsed.pluginId, parsed.grants, (tiers) =>
        auditGrantChange(parsed.pluginId, "grants.grant", tiers),
      );
      logger.info(
        undefined,
        `extension grants granted plugin=${parsed.pluginId} tiers=${granted.join(",")}`,
      );
    },
    async revoke(input) {
      await revokeGrants(revokeExtensionInputSchema.parse(input).pluginId, "user");
    },
    async describeEnable(input) {
      const { pluginId } = describeExtensionEnableInputSchema.parse(input);
      const holders = grants.holders(pluginId);
      if (holders.length === 0) return { confirm: false, holders: [] };
      // Only plug-ins with extension code (legal, compatible, and main) need to be confirmed: no code will run in the extension process after other plug-ins are enabled.
      const result = await deps.pluginManagement.listPlugins({
        workspacePath: deps.inventoryWorkspacePath,
        configScope: "user",
      });
      const plugin = result.plugins.find((candidate) => candidate.id === pluginId);
      if (!plugin || plugin.packageStatus === "missing") return { confirm: false, holders };
      const { entry } = resolvePluginManifest(
        { pluginId, name: plugin.name, rootPath: plugin.rootPath },
        await readPluginManifest(plugin.rootPath),
      );
      const hasCode = entry.extension?.state === "ok" && Boolean(entry.extension.main);
      return { confirm: hasCode, holders };
    },
    async getRecentActions(input) {
      const parsed = getExtensionRecentActionsInputSchema.parse(input);
      return { entries: await audit.recent(parsed.pluginId, parsed.limit) };
    },
    async decideActivation(input) {
      const { pluginId, allow } = decideExtensionActivationInputSchema.parse(input);
      // Reread the same serial chain as the static table: decide to write grants.json and reissue the static table and declaration according to the latest list.
      await enqueueStatic("decide extension activation", async () => {
        if (!(await grants.decideActivation(pluginId, allow)))
          throw new Error("the extension is not waiting for activation");
        logger.info(
          undefined,
          `extension activation ${allow ? "allowed" : "declined"} plugin=${pluginId}`,
        );
        publishStatic(allow ? "activation allowed" : "activation declined");
        await pushDeclarations();
      });
    },
    async setNotificationsEnabled(input) {
      const { pluginId, enabled } = setExtensionNotificationsInputSchema.parse(input);
      const changed = await grants.setNotificationsEnabled(pluginId, enabled, async () => {
        await audit.append({
          gen: connection?.gen ?? null,
          pluginId,
          capability: enabled ? "grants.notifications.on" : "grants.notifications.off",
          grant: "notifications",
          outcome: "ok",
        });
      });
      if (changed) {
        logger.info(
          undefined,
          `extension notifications ${enabled ? "on" : "off"} plugin=${pluginId}`,
        );
      }
    },
    onDynamicGrantRequests: () => grantRequests.onRequests,
    async ackGrantRequest(ack) {
      grantRequests.ack(ack);
    },
  };

  const viewsService: IExtensionViewsService = {
    prepareView: (input) =>
      views.prepareView({
        ...input,
        scope: resolvedScopeSchema.parse(input.scope),
        ...(input.input ? { input: extensionViewInputSchema.parse(input.input) } : {}),
      }),
    viewRequest: (input) => views.viewRequest(viewRequestInputSchema.parse(input)),
    closeView: (input) => views.closeView(input.instanceId),
    onDynamicViewNotifications: (input) => views.onViewNotifications(input.instanceId),
    onDynamicViewOpenRequests: () => views.onOpenRequests,
    async ackViewOpen(ack) {
      views.ackOpen(ack);
    },
    onDynamicDraftRequests: () => drafts.onRequests,
    async ackDraftRequest(ack) {
      drafts.ack(ack);
    },
    onDynamicNotificationRequests: () => notifications.onRequests,
    async ackNotificationRequest(ack) {
      notifications.ack({
        requestId: ack.requestId,
        result: notificationsShowResultSchema.parse(ack.result),
      });
    },
  };

  return {
    service,
    viewsService,
    grantsService,
    announceReady() {
      refreshStatic("startup");
      deps.postToMain({ type: "extension-host/window-ready" });
    },
    receiveControl(message, port) {
      if (disposed) return;
      if (message.type === "extension-host/logs") {
        logs.fire(message.entries);
        return;
      }
      if (message.type === "extension-host/logs-snapshot") {
        const request = logRequests.get(message.requestId);
        if (!request) return;
        logRequests.delete(message.requestId);
        request.resolve({ entries: message.entries, lastSeq: message.lastSeq });
        return;
      }
      if (message.type === "extension-host/status") {
        status = message.status;
        // The extension process is no longer running: old generation connections and snapshots are invalid.
        if (message.status.state !== "running") detach(`status ${message.status.state}`);
        hostStatus.fire(status);
        return;
      }
      if (!port) {
        logger.warn(undefined, `extension host pair message without a port gen=${message.gen}`);
        return;
      }
      attach(message.gen, port.port, port.onClose);
    },
    refreshInventory(change) {
      // Uninstalling deletes the authorization record (§17.7); disabling does not delete it. Delete the record first and then reread the static table.
      if (change?.action === "uninstall" && change.pluginId) {
        void revokeGrants(change.pluginId, "uninstall").catch((error: unknown) => {
          logger.warn(undefined, "remove extension grants on uninstall failed", {
            code: (error as { code?: unknown } | null)?.code,
          });
        });
      }
      // Activation confirmation record (§17.7, P3b): deleted when uninstalled; also deleted when the user layer is re-enabled (confirmed before enabling on the settings page).
      // Before rereading (same serial chain), the plug-in is included in the statement after rereading.
      const clearHold =
        change?.pluginId &&
        (change.action === "uninstall" ||
          (change.action === "enable" && change.scope !== "workspace"))
          ? change.pluginId
          : null;
      if (clearHold) {
        void enqueueStatic("clear extension activation hold", async () => {
          if (await grants.clearActivation(clearHold))
            logger.info(undefined, `extension activation hold cleared plugin=${clearHold}`);
        });
      }
      refreshStatic("plugins changed", { installed: change?.action === "install" });
      // The extension only recognizes the user layer (§13): the configuration of the workspace scope does not change the value of settings.get.
      if (
        change?.pluginId &&
        (change.action === "configure" || change.action === "reset_config") &&
        change.scope !== "workspace"
      ) {
        settings.notifyChanged(change.pluginId);
      }
    },
    dispose() {
      disposed = true;
      detach("window host disposed");
      views.dispose();
      contextPump.dispose();
      generationPump.dispose();
      workbench.dispose();
      env.dispose();
      settings.dispose();
      reads.dispose();
      grantsSubscription.dispose();
      grantFactsChanged.dispose();
      grants.dispose();
      drafts.dispose();
      grantRequests.dispose();
      notifications.dispose();
      contributions.dispose();
      hostStatus.dispose();
      for (const request of logRequests.values()) {
        request.reject(new Error("extensions service disposed"));
      }
      logRequests.clear();
      logs.dispose();
    },
  };
}
