import { formatLogPrefix } from "@pixcode/shared";

export type LogLevel = "debug" | "info" | "warn" | "error";

type DesktopLogLevel = Exclude<LogLevel, "debug">;

type DesktopLogBridgeWindow = Window & {
  pixcode?: {
    log?: (level: DesktopLogLevel, args: unknown[]) => void;
  };
};

function isRendererProductionBuild(): boolean {
  const viteProduction =
    ((import.meta as ImportMeta & { env?: { readonly PROD?: boolean } }).env ?? {}).PROD === true;
  // Vitest's import.meta.env.PROD is solidified in the transform stage, and NODE_ENV fallback allows the production branch
  // Can be verified by single test; the actual renderer build is still subject to Vite's PROD mark.
  return (
    viteProduction || (typeof process !== "undefined" && process.env.NODE_ENV === "production")
  );
}

function isRendererLoggingDisabled(): boolean {
  return (
    (
      globalThis as typeof globalThis & {
        __PIXCODE_RENDERER_DISABLE_LOGGING__?: boolean;
      }
    ).__PIXCODE_RENDERER_DISABLE_LOGGING__ === true
  );
}

const consoleFns: Record<LogLevel, (...args: unknown[]) => void> = {
  debug: console.debug,
  info: console.log,
  warn: console.warn,
  error: console.error,
};

export function isLoggerLevelEnabled(_level: LogLevel): boolean {
  // All logging levels of the renderer are disabled in production builds; exposing the guard allows the caller to exit before re-constructing the payload.
  return !isRendererProductionBuild() && !isRendererLoggingDisabled();
}

function log(level: LogLevel, ...args: unknown[]) {
  // Under production builds, renderer logs are directly no-op to avoid console formatting, IPC forwarding and disk downloading from slowing down the main rendering thread.
  if (!isLoggerLevelEnabled(level)) {
    return;
  }
  consoleFns[level](formatLogPrefix("ui"), ...args);
  // When the ui package is typechecked separately, the window.pixcode statement injected by the desktop renderer cannot be obtained.
  // Moreover, Electron bridge only receives info/warn/error; transparent transmission of debug as it is will make the type and host protocol inconsistent.
  // This explicitly narrows the bridge shape and forwards only the levels that the main process actually supports.
  if (level !== "debug" && typeof window !== "undefined") {
    // Pure front-end status modules such as tabStore will now also generate info logs in the Node environment of Vitest.
    // If the window is accessed unconditionally here, ReferenceError will be thrown directly as soon as the test triggers the log.
    // The result becomes "new test noise is introduced in order to troubleshoot the problem." First confirm that it is running in the browser environment, and then use the desktop bridge.
    (window as DesktopLogBridgeWindow).pixcode?.log?.(level, args);
  }
}

function lifecycleLog(level: DesktopLogLevel, ...args: unknown[]) {
  // By default, the production package retains only filtered lifecycle diagnostics to avoid reopening the message flow log.
  // Testing and fault injection can still turn off all renderer logging via an explicit global switch.
  if (isRendererLoggingDisabled()) {
    return;
  }
  if (isRendererProductionBuild()) {
    if (typeof window !== "undefined") {
      (window as DesktopLogBridgeWindow).pixcode?.log?.(level, args);
    }
    return;
  }
  log(level, ...args);
}

export const logger = {
  debug: (...args: unknown[]) => log("debug", ...args),
  info: (...args: unknown[]) => log("info", ...args),
  warn: (...args: unknown[]) => log("warn", ...args),
  error: (...args: unknown[]) => log("error", ...args),
  lifecycle: {
    info: (...args: unknown[]) => lifecycleLog("info", ...args),
    warn: (...args: unknown[]) => lifecycleLog("warn", ...args),
    error: (...args: unknown[]) => lifecycleLog("error", ...args),
  },
  /** Logs with traceId prefix, used for full-link tracing */
  trace: (traceId: string, level: LogLevel, ...args: unknown[]) => {
    log(level, `[trace:${traceId}]`, ...args);
  },
};

/**
 * The only renderer outlet for process memory local diagnostic logging.
 * It is the "formal monitoring link" exception in the renderer production log policy: production builds are still dropped via the desktop bridge (maximum one line every 60s,
 * Write only when there are changes), no-op when there is no bridge on the Web side. Business modules may not borrow this to bypass production gating.
 */
export function logMemoryDiagnostics(line: string): void {
  if (isRendererLoggingDisabled()) {
    return;
  }
  if (typeof window !== "undefined") {
    const bridge = (window as DesktopLogBridgeWindow).pixcode?.log;
    if (bridge) {
      bridge("info", [line]);
      return;
    }
  }
  if (!isRendererProductionBuild()) {
    consoleFns.info(formatLogPrefix("ui"), line);
  }
}
