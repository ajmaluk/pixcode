import { dirname } from "node:path";
import {
  mainToPreinstalledToolsSchema,
  type MainToPreinstalledToolsMessage,
  type PreinstalledToolsToMainMessage,
} from "@pixcode/shared/preinstalled-tools";
import {
  createSettingService,
  createHostApiNetworkTransport,
  createServiceLogger,
  setDataBaseDir,
} from "@pixcode/services/node";
import { PreinstalledToolsCoordinator } from "@desktop/preinstalled-tools/coordinator.js";

declare const __PIXCODE_PREINSTALL_TEST_BUILD__: boolean;

const parent = process.parentPort;
if (!parent)
  throw new Error("The preinstalled tool process requires the parent process communication port");
// E2E builds only: simulates pre-initialization exit due to package corruption (PT-30/31); entire section removed from production builds.
if (
  __PIXCODE_PREINSTALL_TEST_BUILD__ &&
  process.env.PIXCODE_E2E_PREINSTALLED_TOOLS_EXIT_BEFORE_INIT === "1"
)
  process.exit(1);
const post = (message: PreinstalledToolsToMainMessage) => parent.postMessage(message);
const log = createServiceLogger("preinstalled-tools", {
  sink: {
    log: (...args) =>
      post({
        type: "log",
        level: "info",
        message: args
          .map((arg) => (typeof arg === "object" ? JSON.stringify(arg) : String(arg)))
          .join(" "),
      }),
    warn: (...args) =>
      post({
        type: "log",
        level: "warn",
        message: args
          .map((arg) => (typeof arg === "object" ? JSON.stringify(arg) : String(arg)))
          .join(" "),
      }),
    error: (...args) =>
      post({
        type: "log",
        level: "error",
        message: args
          .map((arg) => (typeof arg === "object" ? JSON.stringify(arg) : String(arg)))
          .join(" "),
      }),
  },
});
let installation: PreinstalledToolsCoordinator | undefined;
let startup: Promise<void> | undefined;
let closing = false;

async function initialize(
  message: Extract<MainToPreinstalledToolsMessage, { type: "initialize" }>,
): Promise<void> {
  setDataBaseDir(dirname(message.dataRoot));
  const settings = createSettingService();
  installation = new PreinstalledToolsCoordinator({
    dataRoot: message.dataRoot,
    release: message.release,
    tools: message.tools,
    appStartup: message.autoPrepare,
    windowsEntryShim: message.windowsEntryShim,
    readAutoInstall: async () => (await settings.get()).preinstalledToolsAutoInstall ?? true,
    persistAutoInstall: (enabled) => settings.update({ preinstalledToolsAutoInstall: enabled }),
    readAgentDisabled: async () => (await settings.get()).preinstalledToolsAgentDisabled ?? [],
    persistAgentDisabled: (toolIds) => settings.update({ preinstalledToolsAgentDisabled: toolIds }),
    // The resident instance caches the proxy and CA; each time it is ready to be reassembled, it must be retried to read the user's just-saved settings.
    createNetwork: () =>
      createHostApiNetworkTransport(async () => {
        const current = await settings.get();
        return {
          httpProxy: current.httpProxy,
          noProxy: current.httpProxyNoProxy,
          caCertPath: current.httpProxyCaCertPath,
        };
      }),
    publish: (state) => post({ type: "state", state }),
    log,
  });
  const readyToPrepare = await installation.initialize();
  post({ type: "initialized" });
  log.info(undefined, "Initialization completed", {
    pid: process.pid,
    autoPrepare: message.autoPrepare,
    toolIds: message.tools?.map((tool) => tool.toolId) ?? null,
  });
  if (
    readyToPrepare &&
    !closing &&
    message.autoPrepare &&
    installation.snapshot().autoInstallEnabled
  )
    installation.prepareAll();
}

parent.on("message", (event: Electron.MessageEvent) => {
  const parsed = mainToPreinstalledToolsSchema.safeParse(event.data);
  if (!parsed.success) {
    log.warn(undefined, "Reject invalid preinstallation process messages");
    return;
  }
  const message = parsed.data;
  if (message.type === "initialize") {
    if (startup) return;
    startup = initialize(message);
    void startup.catch((error) => {
      log.error(undefined, "Initialization failed", String(error));
      process.exit(1);
    });
  } else if (message.type === "get-state") {
    void startup?.then(() => {
      if (installation)
        post({ type: "state", requestId: message.requestId, state: installation.snapshot() });
    });
  } else if (message.type === "command") {
    void (async () => {
      try {
        await startup;
        if (!installation || closing)
          throw new Error("The preinstalled tool process is unavailable");
        if (message.command.type === "set-auto-install")
          await installation.setAutoInstallEnabled(message.command.enabled);
        else if (message.command.type === "set-agent-enabled")
          await installation.setAgentEnabled(message.command.toolId, message.command.enabled);
        else if (message.command.type === "sync-entries")
          await installation.syncEntries(message.command.toolId);
        else if (message.command.type === "cancel")
          await installation.cancel(message.command.toolId);
        else if (message.command.type === "delete")
          await installation.delete(message.command.toolId);
        else
          void installation
            .prepare(message.command.toolId)
            .catch((error) =>
              log.error(undefined, "Preparation for closure failed", String(error)),
            );
        post({ type: "state", requestId: message.requestId, state: installation.snapshot() });
      } catch (error) {
        log.warn(undefined, "Preinstall tool command failed", {
          command: message.command.type,
          error: String(error),
        });
        post({ type: "command-error", requestId: message.requestId });
      }
    })();
  } else if (message.type === "dispose") {
    closing = true;
    void (async () => {
      try {
        await startup;
        await installation?.dispose();
      } finally {
        process.exit(0);
      }
    })();
  }
});
