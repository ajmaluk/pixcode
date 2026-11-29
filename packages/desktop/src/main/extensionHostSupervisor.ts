// Main-side extension process supervisor (docs/plugins/extension-host.md §3.2, §12.1).
// Process management, log forwarding, and exit closing are copied from desktopCronScheduler.ts; new crash recovery is added:
// gen generation, crash budget, survival detection, environment variable whitelist, scheduled restart and reload, match a Window Host.
// Log console (§16.8): The supervisor is the sole owner of the log ring buffer, and the same line written to the log file is buffered at the same time.
import { MessageChannelMain, utilityProcess as electronUtilityProcess } from "electron";
import type { UtilityProcess as ElectronUtilityProcess } from "electron";
import {
  EXTENSION_LOG_BUFFER_LIMIT,
  extensionHostToMainMessageSchema,
  extensionWindowToMainMessageSchema,
  truncateExtensionLogMessage,
  type ExtensionHostStatus,
  type ExtensionLogEntry,
  type ExtensionLogLevel,
  type MainToExtensionHostMessage,
  type MainToExtensionWindowMessage,
} from "@pixcode/shared/extension-host";
import type {
  ExtensionHostNetworkSettings,
  ExtensionHostSupervisor,
  ExtensionHostSupervisorDeps,
} from "#src/extension-host/contract.js";
import { extensionHostModulePath } from "#src/main/desktopRuntimeEnv.js";

/**
 * Automatically restart up to 3 times within 5 minutes, retreating for 1s, 2s, 4s; stopping on the 4th crash.
 * Fix: Initially, pressing "Stop after crashing 3 times" was implemented, but it stopped after the 3rd crash. The 4s backoff was never used, which was inconsistent with the backoff table.
 * The upper limit is derived from the backoff table length, both of which have only one source.
 */
const CRASH_WINDOW_MS = 5 * 60_000;
const RESTART_BACKOFF_MS = [1_000, 2_000, 4_000] as const;
const MAX_AUTO_RESTARTS = RESTART_BACKOFF_MS.length;
/** Detection occurs every 5 seconds; no response for 3 consecutive times is considered stuck. All builds behave the same. */
const PROBE_INTERVAL_MS = 5_000;
const PROBE_MAX_MISSES = 3;
const DISPOSE_FORCE_KILL_MS = 1_500;

/**
 * Environment variable whitelist: The extension process runs third-party code and does not inherit the Window Host environment
 * (Contains telemetry credentials and OAuth configuration, desktopRuntimeEnv.ts). Whitelists are only defined here.
 */
export const EXTENSION_HOST_ENV_ALLOWLIST = [
  "PATH",
  "HOME",
  "USERPROFILE",
  "TMPDIR",
  "TEMP",
  "TMP",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
  "SystemRoot",
  "windir",
  "APPDATA",
  "LOCALAPPDATA",
  "NODE_ENV",
] as const;

const PROXY_ENV_KEYS = ["HTTP_PROXY", "HTTPS_PROXY", "http_proxy", "https_proxy"] as const;
const NO_PROXY_ENV_KEYS = ["NO_PROXY", "no_proxy"] as const;
const CA_ENV_KEYS = ["NODE_EXTRA_CA_CERTS"] as const;

/** Proxy address translation and CLI same(agentProxyEnv.ts,CLI of subprocess-env.ts):bare host:port repair http://. */
function normalizeProxy(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
}

/** No Proxy is specified as comma-separated and empty items are removed, the same as CLI. */
function normalizeNoProxy(value: string | undefined): string | undefined {
  const tokens = value
    ?.split(",")
    .map((token) => token.trim())
    .filter(Boolean);
  return tokens && tokens.length > 0 ? tokens.join(",") : undefined;
}

/**
 * Write the value of the settings page in both upper and lower case: Node's environment proxy lower case takes precedence (http_proxy precedes HTTP_PROXY).
 * Variable names in Windows are not case-sensitive, only write one copy.
 */
function setEnv(
  env: Record<string, string>,
  keys: readonly string[],
  value: string,
  platform: NodeJS.Platform,
): void {
  const seen = new Set<string>();
  for (const key of keys) {
    const identity = platform === "win32" ? key.toUpperCase() : key;
    if (seen.has(identity)) continue;
    seen.add(identity);
    env[key] = value;
  }
}

/**
 * Whitelist ⊕ Network exit from settings page (§12.1, §18.1 H3). Proxy, No Proxy and Custom CA are only available from the Settings page.
 * Same as CLI: leave the settings page blank to connect directly, without reading variables with the same name in the shell environment.
 * Reason for repair (user decision, 2026-11-05): When the initial settings page is left blank, the proxy variables of the Main environment are used, but the CLI is directly connected at this time.
 * The exit rules of the two processes are inconsistent, and the description of "Do not read system environment variables" on the settings page does not hold true for the extension. So these variables are not whitelisted.
 */
export function buildExtensionHostEnv(
  source: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  network: ExtensionHostNetworkSettings = {},
): Record<string, string> {
  const env: Record<string, string> = {};
  const seen = new Set<string>();
  for (const key of EXTENSION_HOST_ENV_ALLOWLIST) {
    // Windows environment variable names are not case-sensitive: HTTP_PROXY and http_proxy are the same variable and are only passed once.
    const identity = platform === "win32" ? key.toUpperCase() : key;
    if (seen.has(identity)) continue;
    const value = source[key];
    if (value === undefined) continue;
    seen.add(identity);
    env[key] = value;
  }
  const proxy = normalizeProxy(network.httpProxy);
  if (proxy) setEnv(env, PROXY_ENV_KEYS, proxy, platform);
  const noProxy = normalizeNoProxy(network.noProxy);
  if (noProxy) setEnv(env, NO_PROXY_ENV_KEYS, noProxy, platform);
  const caCertPath = network.caCertPath?.trim();
  if (caCertPath) setEnv(env, CA_ENV_KEYS, caCertPath, platform);
  env.PIXCODE_PROCESS_LABEL = "extension-host";
  return env;
}

/** The log only records whether each item is configured by the settings page, not the address and path: the proxy address may contain the account password. */
function describeNetworkSources(network: ExtensionHostNetworkSettings): string {
  const source = (configured: string | undefined) => (configured?.trim() ? "settings" : "none");
  return `proxy=${source(network.httpProxy)} noProxy=${source(network.noProxy)} ca=${source(network.caCertPath)}`;
}

interface WindowHostEntry {
  ready: boolean;
}

type ExitIntent = "planned" | "dispose" | "unresponsive";

export function createExtensionHostSupervisor(
  deps: ExtensionHostSupervisorDeps,
): ExtensionHostSupervisor {
  const { logger } = deps;
  const windowHosts = new Map<ElectronUtilityProcess, WindowHostEntry>();
  let paired: ElectronUtilityProcess | null = null;
  let child: ElectronUtilityProcess | null = null;
  let childReady = false;
  let gen = 0;
  let status: ExtensionHostStatus = { state: "starting", gen: 0 };
  let crashTimes: number[] = [];
  let restartTimer: ReturnType<typeof setTimeout> | null = null;
  let probeTimer: ReturnType<typeof setInterval> | null = null;
  let probeSeq = 0;
  let awaitingProbe = false;
  let probeMisses = 0;
  let exitIntent: ExitIntent | null = null;
  let forceKillTimer: ReturnType<typeof setTimeout> | null = null;
  let disposing = false;
  let disposePromise: Promise<void> | null = null;
  /** Log ring buffer: recent EXTENSION_LOG_BUFFER_LIMIT entries, seq continues to increase. The extension process crashes and remains as usual after restarting. */
  const logEntries: ExtensionLogEntry[] = [];
  let logSeq = 0;
  /** This round of event loop adds entries that have not yet been pushed to the Window Host. */
  let pendingLogs: ExtensionLogEntry[] = [];
  let logFlushScheduled = false;

  const prefix = (target = gen) => `[extension-host] gen=${target}`;

  const postToWindowHost = (
    host: ElectronUtilityProcess,
    message: MainToExtensionWindowMessage,
    transfer?: Electron.MessagePortMain[],
  ) => {
    try {
      host.postMessage(message, transfer);
    } catch (error) {
      logger.warn(`${prefix()} post to window host failed:`, error);
    }
  };

  /** Entries added in the same round of event loop are combined into a batch and pushed to each ready Window Host (same as status push). No timer required. */
  const flushLogs = () => {
    logFlushScheduled = false;
    const entries = pendingLogs;
    pendingLogs = [];
    for (const [host, entry] of windowHosts) {
      if (entry.ready) postToWindowHost(host, { type: "extension-host/logs", entries });
    }
  };

  /**
   * Write log file (format unchanged: `[extension-host] gen=N [pluginId] message`), same line buffer.
   * The message in the buffer does not contain prefixes and will be truncated if it exceeds 4KB; the log file will still write the complete content.
   * Note: If postToWindowHost fails to send, only the log file will be written and not passed here. Otherwise, the push will loop when the sending fails.
   */
  const log = (
    level: ExtensionLogLevel,
    message: string,
    options: { gen?: number; pluginId?: string } = {},
  ) => {
    const target = options.gen ?? gen;
    logger[level](
      `${prefix(target)}${options.pluginId ? ` [${options.pluginId}]` : ""} ${message}`,
    );
    logSeq += 1;
    const entry: ExtensionLogEntry = {
      seq: logSeq,
      ts: Date.now(),
      level,
      gen: target,
      ...(options.pluginId ? { pluginId: options.pluginId } : {}),
      message: truncateExtensionLogMessage(message),
    };
    logEntries.push(entry);
    if (logEntries.length > EXTENSION_LOG_BUFFER_LIMIT) logEntries.shift();
    pendingLogs.push(entry);
    if (!logFlushScheduled) {
      logFlushScheduled = true;
      setImmediate(flushLogs);
    }
  };

  const postToChild = (
    message: MainToExtensionHostMessage,
    transfer?: Electron.MessagePortMain[],
  ) => {
    try {
      child?.postMessage(message, transfer);
    } catch (error) {
      logger.warn(`${prefix()} post to extension host failed:`, error);
    }
  };

  const setStatus = (next: ExtensionHostStatus) => {
    status = next;
    log("info", `status=${next.state}${next.reason ? ` reason=${next.reason}` : ""}`, {
      gen: next.gen,
    });
    for (const [host, entry] of windowHosts) {
      if (entry.ready) postToWindowHost(host, { type: "extension-host/status", status });
    }
  };

  /** Only one Window Host will be matched at the same time; if there is none currently, the next ready Window Host will be matched. */
  const pair = () => {
    if (!child || !childReady || disposing) return;
    const target =
      paired && windowHosts.get(paired)?.ready
        ? paired
        : ([...windowHosts].find(([, entry]) => entry.ready)?.[0] ?? null);
    if (!target) return;
    const { port1, port2 } = new MessageChannelMain();
    postToWindowHost(target, { type: "extension-host/pair", gen }, [port1]);
    postToChild({ type: "extension-host/attach-window", gen }, [port2]);
    paired = target;
    log("info", `paired window host pid=${target.pid ?? "unknown"}`);
  };

  const stopProbe = () => {
    if (probeTimer) clearInterval(probeTimer);
    probeTimer = null;
    awaitingProbe = false;
    probeMisses = 0;
  };

  const startProbe = (target: ElectronUtilityProcess) => {
    stopProbe();
    probeTimer = setInterval(() => {
      if (child !== target) return;
      if (awaitingProbe) {
        probeMisses += 1;
        if (probeMisses >= PROBE_MAX_MISSES) {
          // The probe is responded to by the event loop of the extension process; continuous failure to respond indicates that an extension is stuck in the event loop.
          log(
            "error",
            `unresponsive: ${probeMisses} probes missed in ${(probeMisses * PROBE_INTERVAL_MS) / 1000}s, killing pid=${target.pid ?? "unknown"}`,
          );
          stopProbe();
          exitIntent = "unresponsive";
          target.kill();
          return;
        }
      }
      probeSeq += 1;
      awaitingProbe = true;
      postToChild({ type: "extension-host/probe", seq: probeSeq });
    }, PROBE_INTERVAL_MS);
  };

  const relayStream = (
    stream: NodeJS.ReadableStream | null | undefined,
    level: "info" | "warn",
  ) => {
    stream?.on("data", (data: Buffer) => {
      for (const line of data.toString().split(/\r?\n/)) {
        if (line.trim()) log(level, `[${level === "info" ? "stdout" : "stderr"}] ${line}`);
      }
    });
  };

  /** Network exit of the settings page (§18.1 H3): read once before each startup, so "reload extension" will take effect after changing the settings. Only the Main environment is used when reading fails. */
  const readNetworkSettings = async (): Promise<ExtensionHostNetworkSettings> => {
    if (!deps.readNetworkSettings) return {};
    try {
      return await deps.readNetworkSettings();
    } catch (error) {
      log(
        "warn",
        `network settings unavailable; using the main process environment (${error instanceof Error ? error.name : "unknown"})`,
      );
      return {};
    }
  };

  const spawn = () => {
    if (disposing) return;
    restartTimer = null;
    gen += 1;
    const myGen = gen;
    childReady = false;
    setStatus({ state: "starting", gen: myGen });
    void readNetworkSettings().then((network) => {
      // During the process of reading the settings, it restarts (gen has changed) or starts to exit: this generation is invalid and will no longer be forked.
      if (disposing || gen !== myGen) return;
      fork(myGen, network);
    });
  };

  const fork = (myGen: number, network: ExtensionHostNetworkSettings) => {
    const env = buildExtensionHostEnv(process.env, process.platform, network);
    log("info", `network ${describeNetworkSources(network)}`, { gen: myGen });
    const next = electronUtilityProcess.fork(extensionHostModulePath, [], {
      serviceName: "pixcode-extension-host",
      execArgv: ["--no-warnings"],
      env,
      stdio: "pipe",
    });
    child = next;
    // The pid is only available after the spawn event.
    next.once("spawn", () => {
      log("info", `forked extension host pid=${next.pid ?? "unknown"}`, { gen: myGen });
    });
    relayStream(next.stdout, "info");
    relayStream(next.stderr, "warn");
    next.on("message", (raw: unknown) => {
      if (child !== next) return;
      const parsed = extensionHostToMainMessageSchema.safeParse(raw);
      if (!parsed.success) return;
      const message = parsed.data;
      if (message.type === "extension-host/probe-ack") {
        awaitingProbe = false;
        probeMisses = 0;
        return;
      }
      if (message.type === "extension-host/log") {
        log(message.level, message.message, {
          gen: myGen,
          ...(message.pluginId ? { pluginId: message.pluginId } : {}),
        });
        return;
      }
      if (message.type === "extension-host/ready") {
        childReady = true;
        setStatus({ state: "running", gen: myGen });
        pair();
        return;
      }
      if (message.type === "extension-host/request-restart") {
        log("info", `planned restart requested: ${message.reason}`, { gen: myGen });
        restart("planned");
      }
    });
    next.once("exit", (code) => onExit(next, myGen, code));
    postToChild({ type: "extension-host/init", gen: myGen });
    startProbe(next);
  };

  const onExit = (exited: ElectronUtilityProcess, exitedGen: number, code: number) => {
    if (forceKillTimer) clearTimeout(forceKillTimer);
    forceKillTimer = null;
    if (child !== exited) return;
    stopProbe();
    child = null;
    childReady = false;
    const intent = exitIntent;
    exitIntent = null;
    log("info", `extension host exited code=${code} intent=${intent ?? "crash"}`, {
      gen: exitedGen,
    });
    if (disposing || intent === "dispose") return;
    if (intent === "planned") {
      // Scheduled restarts and reloads do not count toward the crash budget.
      spawn();
      return;
    }
    const now = Date.now();
    crashTimes = [...crashTimes.filter((time) => now - time < CRASH_WINDOW_MS), now];
    const reason = intent === "unresponsive" ? "unresponsive" : `crashed (code=${code})`;
    if (crashTimes.length > MAX_AUTO_RESTARTS) {
      log(
        "error",
        `crash budget exhausted (${crashTimes.length} in ${CRASH_WINDOW_MS / 60_000} min); not restarting`,
        { gen: exitedGen },
      );
      setStatus({ state: "stopped", gen: exitedGen, reason });
      return;
    }
    const delay = RESTART_BACKOFF_MS[crashTimes.length - 1]!;
    setStatus({ state: "restarting", gen: exitedGen, reason });
    log("warn", `restarting in ${delay}ms (restart ${crashTimes.length}/${MAX_AUTO_RESTARTS})`, {
      gen: exitedGen,
    });
    restartTimer = setTimeout(spawn, delay);
  };

  /** Let the current process exit gracefully (deactivate takes 1 second), and kill it after 1.5 seconds. After exiting, press intent to decide whether to restart. */
  const stopChild = (intent: ExitIntent) => {
    const target = child;
    if (!target) return;
    stopProbe();
    exitIntent = intent;
    postToChild({ type: "extension-host/dispose" });
    if (forceKillTimer) clearTimeout(forceKillTimer);
    forceKillTimer = setTimeout(() => {
      if (child === target) {
        log("warn", `dispose timed out; force killing pid=${target.pid ?? "unknown"}`);
        target.kill();
      }
    }, DISPOSE_FORCE_KILL_MS);
  };

  const restart = (intent: "planned") => {
    if (disposing) return;
    if (restartTimer) clearTimeout(restartTimer);
    restartTimer = null;
    if (child) stopChild(intent);
    else spawn();
  };

  return {
    trackWindowHost(host) {
      if (windowHosts.has(host)) return;
      const entry: WindowHostEntry = { ready: false };
      windowHosts.set(host, entry);
      host.on("message", (raw: unknown) => {
        const parsed = extensionWindowToMainMessageSchema.safeParse(raw);
        if (!parsed.success) return;
        if (parsed.data.type === "extension-host/window-ready") {
          entry.ready = true;
          postToWindowHost(host, { type: "extension-host/status", status });
          // The extension process is only needed if there is a Window Host that can give it a list of plugins: it is started when the first Window Host is ready.
          if (gen === 0) spawn();
          else if (!paired || paired === host) pair();
          return;
        }
        if (parsed.data.type === "extension-host/reload") {
          log("info", "reload requested; crash budget reset");
          crashTimes = [];
          restart("planned");
          return;
        }
        if (parsed.data.type === "extension-host/logs-request") {
          // Back to the buffer on the spot (§16.8): seq is continuous in the buffer, and the part after sinceSeq is directly sliced.
          // The pendingLogs that have not yet been released are also in the buffer, and the batch arriving later will be deduplicated by Renderer according to seq.
          const { requestId, sinceSeq } = parsed.data;
          const firstSeq = logEntries[0]?.seq ?? logSeq + 1;
          const entries =
            sinceSeq === undefined
              ? [...logEntries]
              : logEntries.slice(Math.max(0, sinceSeq - firstSeq + 1));
          postToWindowHost(host, {
            type: "extension-host/logs-snapshot",
            requestId,
            entries,
            lastSeq: logSeq,
          });
        }
      });
      host.once("exit", () => {
        windowHosts.delete(host);
        if (paired !== host) return;
        paired = null;
        pair();
      });
    },
    dispose() {
      if (disposePromise) return disposePromise;
      disposing = true;
      if (restartTimer) clearTimeout(restartTimer);
      restartTimer = null;
      const target = child;
      if (!target) {
        disposePromise = Promise.resolve();
        return disposePromise;
      }
      disposePromise = new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          try {
            target.kill();
          } catch {
            // neglect.
          }
          resolve();
        }, DISPOSE_FORCE_KILL_MS);
        target.once("exit", () => {
          clearTimeout(timer);
          resolve();
        });
        stopProbe();
        exitIntent = "dispose";
        postToChild({ type: "extension-host/dispose" });
      });
      return disposePromise;
    },
  };
}
