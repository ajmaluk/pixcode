import { hostname } from "node:os";
import {
  createLegacyServerCredentialCipher,
  resolveServerCredentialFile,
  PIXCODE_CREDENTIALS_FILE_ENV,
} from "@pixcode/shared/credential-security";
import {
  createServerHostServices,
  disposeServiceResourcesAndWait,
  materializePixCodeBuiltinProviderConfig,
  getAppConfigDir,
  getCredentialsFilePath,
  PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV,
  createTopicResourcePeers,
} from "@pixcode/services/node";
import { IPixCodeAgentService } from "@pixcode/services";
import { PIXCODE_APP_VERSION_ENV, PIXCODE_VERSION } from "@pixcode/shared";
import { createCoreHttpServer } from "./http.js";
import { createIngressToken } from "./ingressToken.js";
import { installParentDisconnectHandler } from "./parentDisconnect.js";
import { resolveCoreServerId } from "./serverIdentity.js";
import { createTaskActivityTracker } from "./taskActivityTracker.js";
import {
  CORE_HEARTBEAT_INTERVAL_MS,
  SERVER_CREDENTIAL_FORMAT,
  SERVER_CREDENTIAL_FORMAT_ENV,
} from "../contracts.js";
import { resolveServerLayout } from "../runtime/paths.js";

declare const __PIXCODE_BUILTIN_PROVIDER_CONFIG_JSON__: string | undefined;

export async function runServerCore(generation: number): Promise<void> {
  // Bug reason: Agent model request headers read the App version from PIXCODE_APP_VERSION, falling back to the CLI package version (0.17.0) when missing.
  // Locally it is injected by Desktop main; remote Core is launched by SSH/WSL/Docker exec -> Supervisor fork,
  // where nothing in the chain sets this env, so remote requests reported 0.17.0 (rejected by gateways filtering on client version).
  // During upgrades an old Supervisor launches the new release's Core, so Core itself must set its compile-time version for Agent spawns to inherit.
  process.env[PIXCODE_APP_VERSION_ENV] = PIXCODE_VERSION;
  let shutdown: ((reason: string) => Promise<void>) | undefined;
  let parentDisconnected = false;
  let disposeParentDisconnectHandler = (): void => undefined;
  disposeParentDisconnectHandler = installParentDisconnectHandler(() => {
    if (shutdown) void shutdown("parent-disconnected");
    else parentDisconnected = true;
  });
  const layout = resolveServerLayout(process.env.PIXCODE_SERVER_ROOT?.trim());
  // Bug reason (ZCT-2120452663971209216): once the shared store is pinned to the system keyring by Desktop on the same machine, Core cannot read its key.
  // The prepare command has already created Server's own store; Core only reads that fact and sets or clears the process env before any credential reader/writer
  // is created, so credential services, legacy cipher, and spawned Agents inside Core all point to the same file.
  const credentialsFile = await resolveServerCredentialFile({
    sharedFilePath: layout.sharedCredentialsFile,
    serverFilePath: layout.serverCredentialsFile,
  });
  if (credentialsFile === layout.serverCredentialsFile) {
    process.env[PIXCODE_CREDENTIALS_FILE_ENV] = credentialsFile;
  } else {
    delete process.env[PIXCODE_CREDENTIALS_FILE_ENV];
  }
  const topicResourcePeers = createTopicResourcePeers();
  const explicitPixCodeBuiltinProviderConfigFilePath =
    process.env[PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV]?.trim();
  // Materialize Built-in Config to the owning Environment config root (~/.pixcode/v2) rather than the release's own runtime directory:
  // the release directory is immutable, and reinstalling the same releaseId calls assertExistingReleaseMatches which hashes the entire tree,
  // so extra materialized files would cause validation to fail.
  const pixcodeBuiltinProviderConfigFilePath = explicitPixCodeBuiltinProviderConfigFilePath
    ? explicitPixCodeBuiltinProviderConfigFilePath
    : typeof __PIXCODE_BUILTIN_PROVIDER_CONFIG_JSON__ === "string"
      ? await materializePixCodeBuiltinProviderConfig({
          environmentConfigRoot: getAppConfigDir(),
          content: __PIXCODE_BUILTIN_PROVIDER_CONFIG_JSON__,
        })
      : undefined;
  if (!pixcodeBuiltinProviderConfigFilePath) {
    throw new Error(
      `PixCode Built-in Provider Config is not embedded in this build and ${PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV} is not set`,
    );
  }
  const sourceServerId = (await resolveCoreServerId()) ?? hostname() ?? "pixcode-server";
  // Old Supervisors roll back on their own; candidate Core must keep legacy format readable before owner handoff.
  const legacyUpdateOwner =
    process.env[SERVER_CREDENTIAL_FORMAT_ENV] !== String(SERVER_CREDENTIAL_FORMAT);
  const credentialCipherProvider = legacyUpdateOwner
    ? await createLegacyServerCredentialCipher({ filePath: getCredentialsFilePath() })
    : undefined;
  const { services, workspaceIdentityMapper, migrationFailedPathCount } =
    await createServerHostServices({
      sourceServerId,
      pixcodeBuiltinProviderConfigFilePath,
      providerProvisioningTargetEnabled: true,
      credentialCipherProvider,
      topicResourceRelayChannel: (request) => topicResourcePeers.getChannel(request),
    });
  const taskActivityTracker = createTaskActivityTracker(services.getOptional(IPixCodeAgentService));
  const ingressToken = await createIngressToken(layout);
  const http = await createCoreHttpServer(services, {
    serverId: sourceServerId,
    ingressToken,
    migrationFailedPathCount,
    workspaceIdentityMapper,
    topicResourcePeers,
  });
  const send = (message: unknown): Promise<void> => {
    if (typeof process.send !== "function" || process.connected === false) return Promise.resolve();
    return new Promise((resolve) => {
      try {
        process.send?.(message, () => resolve());
      } catch {
        // The final lifecycle message after the parent disconnects should not block resource release.
        resolve();
      }
    });
  };
  // ready.version is the Core version; do not accidentally send the Node runtime version constant (22.16.0),
  // or consumers will read the wrong value.
  await send({
    type: "ready",
    host: http.host,
    port: http.port,
    version: PIXCODE_VERSION,
    ...(process.env.PIXCODE_SERVER_RELEASE_ID?.trim()
      ? { releaseId: process.env.PIXCODE_SERVER_RELEASE_ID.trim() }
      : {}),
    generation,
  });
  let shutdownStarted = false;
  let lastRunningTaskCount = taskActivityTracker.readRunningTaskCount();
  const activitySubscription = taskActivityTracker.onDidChangeRunningTaskCount(
    (runningTaskCount) => {
      lastRunningTaskCount = runningTaskCount;
      void send({
        type: "task-activity",
        runningTasks: taskActivityTracker.readRunningTasks(),
        runningTaskCount,
      });
    },
  );
  let heartbeatInFlight: Promise<void> | undefined;
  const heartbeat = setInterval(() => {
    if (heartbeatInFlight) return;
    heartbeatInFlight = Promise.resolve(taskActivityTracker.readRunningTaskCount())
      .then((runningTaskCount) => {
        if (runningTaskCount !== lastRunningTaskCount) {
          lastRunningTaskCount = runningTaskCount;
          void send({
            type: "task-activity",
            runningTasks: taskActivityTracker.readRunningTasks(),
            runningTaskCount,
          });
        }
        void send({
          type: "heartbeat",
          runningTasks: taskActivityTracker.readRunningTasks(),
          at: Date.now(),
          runningTaskCount,
        });
      })
      .catch(() => {
        void send({
          type: "heartbeat",
          runningTasks: taskActivityTracker.readRunningTasks(),
          at: Date.now(),
          runningTaskCount: lastRunningTaskCount,
        });
      })
      .finally(() => {
        heartbeatInFlight = undefined;
      });
  }, CORE_HEARTBEAT_INTERVAL_MS);
  shutdown = async (reason: string): Promise<void> => {
    if (shutdownStarted) return;
    shutdownStarted = true;
    disposeParentDisconnectHandler();
    clearInterval(heartbeat);
    activitySubscription.dispose();
    taskActivityTracker.dispose();
    await http.close().catch(() => undefined);
    await disposeServiceResourcesAndWait(services).catch(() => undefined);
    await send({ type: "shutdown-ack" });
    await send({ type: "exit", reason });
    try {
      process.disconnect?.();
    } catch {
      // When the parent is already disconnected, disconnect may report IPC_CHANNEL_CLOSED; does not affect exiting after resources are released.
    }
    // Setting exitCode alone will not close event loop handles held by Agent/SQLite, causing Supervisor's bounded stop
    // to wait until timeout. Exit explicitly after releasing resources so stop/restart/uninstall close out cleanly.
    process.exit(0);
  };
  if (parentDisconnected) void shutdown("parent-disconnected");
  process.on("message", (message: unknown) => {
    if (
      typeof message === "object" &&
      message !== null &&
      "command" in message &&
      message.command === "shutdown"
    ) {
      void shutdown("requested");
    }
  });
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
  process.once("SIGINT", () => void shutdown("SIGINT"));
}
