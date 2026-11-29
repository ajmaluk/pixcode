import { AsyncLocalStorage } from "node:async_hooks";
import { setGlobalProxyFromEnv } from "node:http";
import { sep } from "node:path";
import { format } from "node:util";
import { ExtensionError, type ExtensionHostToMainMessage } from "@pixcode/shared/extension-host";

// Runtime guardrails for extension processes (docs/plugins/extension-host.md §7.1):
// - Uncaught errors in the extension code are only logged and marked with the plug-in to which they belong, and the process is not allowed to exit.
// - Extension calling process.exit will throw an error; the host itself uses exitHost to exit.
// - The log is sent to Main via parentPort, and Main writes to the disk with the [extension-host] prefix.

interface Attribution {
  pluginId: string;
}

const attribution = new AsyncLocalStorage<Attribution>();
/** Plugin root directory → plugin id. When AsyncLocalStorage cannot get the context (such as some uncaught errors), it is attributed according to the stack path. */
const pluginRoots = new Map<string, string>();
const realExit = process.exit.bind(process) as (code?: number) => never;

export function postToMain(message: ExtensionHostToMainMessage): void {
  try {
    process.parentPort?.postMessage(message);
  } catch {
    // When parentPort is closed (Main is exiting) and there is no place to write, discard it.
  }
}

export function hostLog(
  level: "info" | "warn" | "error",
  message: string,
  pluginId?: string,
): void {
  postToMain({ type: "extension-host/log", level, message, ...(pluginId ? { pluginId } : {}) });
}

/**
 * Turn on environment proxy (docs/plugins/extension-host.md §12.1, §18.1 H3): The supervisor has changed the settings page proxy with No Proxy
 * Environment variables translated into this process. Node does not read these variables by default. Global fetch and http(s).request must go through
 * http.setGlobalProxyFromEnv() turns on (available in Node 24.21 for Electron 44). This is global state and is only called once by the host before loading any extensions.
 * This is not required for custom CAs: NODE_EXTRA_CA_CERTS is read by Node at process startup.
 * When the proxy address is illegal, only the error code is remembered (the address may contain an account password), the extension is loaded as usual, and a direct connection is requested.
 */
export function enableEnvironmentProxy(): void {
  const env = process.env;
  const configured = Boolean(
    env.https_proxy || env.HTTPS_PROXY || env.http_proxy || env.HTTP_PROXY,
  );
  if (!configured) {
    hostLog("info", "environment proxy: not configured");
    return;
  }
  try {
    setGlobalProxyFromEnv(env);
    hostLog(
      "info",
      `environment proxy: enabled noProxy=${env.no_proxy || env.NO_PROXY ? "set" : "unset"}`,
    );
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    hostLog(
      "warn",
      `environment proxy: not enabled (${typeof code === "string" ? code : "error"})`,
    );
  }
}

export function formatLogArgs(args: readonly unknown[]): string {
  return format(...args);
}

/** Run extension code (activation, command, listener, deactivation) in the plugin attribution context. */
export function runAsPlugin<T>(pluginId: string, fn: () => T): T {
  return attribution.run({ pluginId }, fn);
}

export function registerPluginRoot(rootPath: string, pluginId: string): void {
  pluginRoots.set(rootPath.endsWith(sep) ? rootPath : `${rootPath}${sep}`, pluginId);
}

export function unregisterPluginRoot(rootPath: string): void {
  pluginRoots.delete(rootPath.endsWith(sep) ? rootPath : `${rootPath}${sep}`);
}

function attributeError(error: unknown): string | undefined {
  const current = attribution.getStore()?.pluginId;
  if (current) return current;
  const stack = error instanceof Error ? (error.stack ?? "") : "";
  for (const [root, pluginId] of pluginRoots) {
    if (stack.includes(root)) return pluginId;
  }
  return undefined;
}

function describeError(error: unknown): string {
  return error instanceof Error ? (error.stack ?? error.message) : String(error);
}

export function exitHost(code: number): never {
  return realExit(code);
}

/** The process entry is called first. */
export function installRuntimeGuards(): void {
  process.exit = ((code?: number) => {
    throw new ExtensionError(
      "internal",
      `process.exit(${code ?? ""}) is not allowed in extensions`,
    );
  }) as typeof process.exit;
  attributeConsole();
  process.on("uncaughtException", (error) => {
    const pluginId = attributeError(error);
    hostLog("error", `uncaught exception: ${describeError(error)}`, pluginId);
  });
  process.on("unhandledRejection", (reason) => {
    const pluginId = attributeError(reason);
    hostLog("error", `unhandled rejection: ${describeError(reason)}`, pluginId);
  });
}

/**
 * console.* in extension code is attributed per plugin (docs/plugins/extension-host.md §16.8).
 * Reason for repair: Originally, only ctx.log had a plug-in id, and console.* directly wrote to stdout, which just had no ownership in the log console.
 * The [stdout] line cannot be seen when filtering by plug-in; the most commonly used one by plug-in authors is console.log.
 * Fix: Reuse the existing AsyncLocalStorage attribution context (activations, commands, listeners, and views are all run in runAsPlugin).
 * Calls in the plug-in context are converted to logs with the plug-in id; calls not in the plug-in context (the host itself, dependent libraries) are written to stdout as is.
 */
function attributeConsole(): void {
  const levels = {
    debug: "info",
    log: "info",
    info: "info",
    warn: "warn",
    error: "error",
  } as const;
  for (const [method, level] of Object.entries(levels) as Array<
    [keyof typeof levels, "info" | "warn" | "error"]
  >) {
    const original = console[method].bind(console);
    console[method] = (...args: unknown[]) => {
      const pluginId = attribution.getStore()?.pluginId;
      if (pluginId) hostLog(level, formatLogArgs(args), pluginId);
      else original(...args);
    };
  }
}
