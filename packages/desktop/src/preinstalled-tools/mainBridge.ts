import { ipcMain, utilityProcess, type BrowserWindow, type UtilityProcess } from "electron";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { PlatformChannels } from "@pixcode/shared";
import {
  preinstalledToolsToMainSchema,
  preinstalledToolsCommandSchema,
  type PreinstalledToolsCommand,
  type MainToPreinstalledToolsMessage,
  type PreinstalledToolsState,
} from "@pixcode/shared/preinstalled-tools";
import { buildHostProcessEnv } from "@desktop/main/desktopRuntimeEnv.js";
import { isMainApplicationWindowWebContents } from "@desktop/main/resourceManagerWindow.js";
import type { PreinstalledToolsProcessHandle } from "@desktop/preinstalled-tools/contract.js";

export function spawnPreinstalledToolsProcess(options: {
  hostProcessLocalEnv: Record<string, string>;
  configuration: Promise<
    Omit<Extract<MainToPreinstalledToolsMessage, { type: "initialize" }>, "type" | "autoPrepare">
  >;
  windows: () => BrowserWindow[];
  logger: {
    info(...args: unknown[]): void;
    warn(...args: unknown[]): void;
    error(...args: unknown[]): void;
  };
}): PreinstalledToolsProcessHandle {
  let child: UtilityProcess | undefined;
  let disposing = false;
  let childInitialized = false;
  let disposal: Promise<void> | undefined;
  let resolveInitialized!: () => void;
  const initialized = new Promise<void>((resolve) => {
    resolveInitialized = resolve;
  });
  const requests = new Map<
    string,
    {
      resolve: (state: PreinstalledToolsState) => void;
      reject: (error: Error) => void;
      message: Extract<MainToPreinstalledToolsMessage, { requestId: string }>;
    }
  >();
  const post = (message: MainToPreinstalledToolsMessage) => {
    if (!child) throw new Error("The preinstallation tool process has not started yet");
    child.postMessage(message);
  };
  const fork = (autoPrepare: boolean, configuration: Awaited<typeof options.configuration>) => {
    const current = utilityProcess.fork(
      join(import.meta.dirname, "../preinstalled-tools/process.js"),
      [],
      {
        serviceName: "pixcode-preinstalled-tools",
        execArgv: ["--no-warnings"],
        env: {
          ...buildHostProcessEnv(options.hostProcessLocalEnv),
          PIXCODE_PROCESS_LABEL: "preinstalled-tools",
        },
      },
    );
    child = current;
    childInitialized = false;
    current.once("spawn", () => {
      options.logger.info(`[preinstalled-tools] forked pid=${current.pid}`);
      current.postMessage({
        type: "initialize",
        ...configuration,
        autoPrepare,
      } satisfies MainToPreinstalledToolsMessage);
    });
    current.on("message", (raw: unknown) => {
      if (child !== current || disposing) return;
      const parsed = preinstalledToolsToMainSchema.safeParse(raw);
      if (!parsed.success) {
        options.logger.warn("[preinstalled-tools] invalid child message");
        return;
      }
      const message = parsed.data;
      if (message.type === "initialized") {
        childInitialized = true;
        resolveInitialized();
        for (const request of requests.values()) current.postMessage(request.message);
      } else if (message.type === "log") options.logger[message.level](message.message);
      else if (message.type === "command-error") {
        requests.get(message.requestId)?.reject(new Error("Preinstallation tool operation failed"));
        requests.delete(message.requestId);
      } else if (message.requestId) {
        requests.get(message.requestId)?.resolve(message.state);
        requests.delete(message.requestId);
      } else {
        for (const win of options.windows()) {
          if (!win.isDestroyed())
            win.webContents.send(PlatformChannels.PreinstalledToolsState, message.state);
        }
      }
    });
    current.once("exit", (code) => {
      options.logger.info(`[preinstalled-tools] exited pid=${current.pid} code=${code}`);
      if (child !== current) return;
      for (const request of requests.values())
        request.reject(new Error("The preinstallation tool process has exited"));
      requests.clear();
      if (disposing) return;
      // Reason for fix: The child process exits before reporting initialized, indicating that the startup itself failed (such as module loading failure). Previously unconditional
      // Immediately re-pull, forming an unlimited fork loop, and the query hangs waiting for initialized. Directory and settings failures are already in process
      // It behaves as a retryable failure and will not reach this point; so the retrieval is stopped, the waiting query is released, and the request ends with an error.
      if (!childInitialized) {
        child = undefined;
        options.logger.error("[preinstalled-tools] exited before initialization; restart stopped");
        resolveInitialized();
        return;
      }
      // The new process restores the disk fact, but automatically prepares it only for real App launch, avoiding failure loops of repeated downloads.
      fork(false, configuration);
    });
  };
  const request = async (command?: PreinstalledToolsCommand) => {
    await initialized;
    if (disposing) throw new Error("App is exiting");
    if (!child) throw new Error("The preinstalled tool process is unavailable");
    return new Promise<PreinstalledToolsState>((resolve, reject) => {
      const requestId = randomUUID();
      const message: Extract<MainToPreinstalledToolsMessage, { requestId: string }> = command
        ? { type: "command", requestId, command }
        : { type: "get-state", requestId };
      requests.set(requestId, { resolve, reject, message });
      try {
        if (childInitialized) post(message);
      } catch (error) {
        requests.delete(requestId);
        reject(error);
      }
    });
  };
  const getState = () => request();
  ipcMain.handle(
    PlatformChannels.ExecutePreinstalledToolsCommand,
    async (event, value: unknown) => {
      if (!isMainApplicationWindowWebContents(event.sender.id))
        throw new Error("Only the main window can operate pre-installed tools");
      await request(preinstalledToolsCommandSchema.parse(value));
    },
  );
  ipcMain.handle(PlatformChannels.GetPreinstalledToolsState, (event) => {
    if (!isMainApplicationWindowWebContents(event.sender.id))
      throw new Error("Pre-installed tools are accessible from the main window only");
    return getState();
  });
  void options.configuration
    .then((configuration) => {
      if (!disposing) fork(true, configuration);
    })
    .catch((error) => {
      options.logger.error("[preinstalled-tools] process start failed", error);
      // The same reason: no child process will issue initialized, and the waiting query will be released.
      resolveInitialized();
    });
  return {
    getState,
    dispose() {
      if (disposal) return disposal;
      disposing = true;
      // While the list reading or subprocess initialization has not yet ended, the pending query must also end with the exit.
      resolveInitialized();
      ipcMain.removeHandler(PlatformChannels.GetPreinstalledToolsState);
      ipcMain.removeHandler(PlatformChannels.ExecutePreinstalledToolsCommand);
      disposal = new Promise<void>((resolve) => {
        const current = child;
        if (!current) {
          resolve();
          return;
        }
        const timer = setTimeout(() => {
          current.kill();
          resolve();
        }, 1500);
        current.once("exit", () => {
          clearTimeout(timer);
          resolve();
        });
        try {
          current.postMessage({ type: "dispose" } satisfies MainToPreinstalledToolsMessage);
        } catch {
          current.kill();
        }
      });
      return disposal;
    },
  };
}
