import { mkdirSync, appendFileSync } from "node:fs";
import { mkdir, appendFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createLocalTtftLogQueue, formatTimestamp } from "@pixcode/shared";
import { cleanupExpiredLogFiles, LOG_RETENTION_DAYS } from "./logRetention.js";
import { getAppConfigDir, maybeThrowInjectedFsFault } from "@pixcode/services/node";

function getLogDir() {
  const e2eLogDir =
    process.env.PIXCODE_ENV === "test"
      ? process.env.PIXCODE_E2E_RUNTIME_LOG_DIR?.trim()
      : undefined;
  if (e2eLogDir) {
    return e2eLogDir;
  }
  return join(getAppConfigDir(), "logs");
}

// Make sure the log directory exists on startup
const LOG_DIR = getLogDir();
mkdirSync(LOG_DIR, { recursive: true });

const logRetentionResult = cleanupExpiredLogFiles(LOG_DIR);
if (logRetentionResult.failedFiles.length > 0) {
  safeConsoleWrite(
    "warn",
    `[log-retention] failed to delete expired logs from ${LOG_DIR}:`,
    logRetentionResult.failedFiles,
    `retentionDays=${LOG_RETENTION_DAYS}`,
  );
}

type LogLevel = "debug" | "info" | "warn" | "error";

let reportedTtftDrops = 0;
const localTtftLogs = createLocalTtftLogQueue(async (entries, dropped) => {
  const files = new Map<string, string>();
  for (const entry of entries) files.set(entry.path, (files.get(entry.path) ?? "") + entry.line);
  for (const [path, contents] of files) {
    await mkdir(dirname(path), { recursive: true });
    maybeThrowInjectedFsFault({ operation: "appendFile", path });
    const loss =
      dropped > reportedTtftDrops
        ? `[ttft] ${JSON.stringify({ event: "ttft.log.dropped", count: dropped })}\n`
        : "";
    await appendFile(path, loss + contents, "utf8");
    reportedTtftDrops = dropped;
  }
});
export async function flushLocalTtftLogs(): Promise<void> {
  await localTtftLogs.flush();
}

function isBrokenPipeError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "EPIPE"
  );
}

function ignoreBrokenPipeStreamError(error: Error): void {
  // After WDIO/dev runner ends, the stdout/stderr pipe may be closed first, and then the main process log is still being refreshed.
  // Stream error is an asynchronous event, and the try/catch package console.log may not be able to handle it; EPIPE will be swallowed here.
  if (!isBrokenPipeError(error)) {
    throw error;
  }
}

process.stdout.on("error", ignoreBrokenPipeStreamError);
process.stderr.on("error", ignoreBrokenPipeStreamError);

function safeConsoleWrite(level: LogLevel, ...args: unknown[]): void {
  const consoleFn =
    level === "error" ? console.error : level === "warn" ? console.warn : console.log;
  try {
    consoleFn(...args);
  } catch (error) {
    // Electron main's stdout/stderr pipes may have been closed after the dev script or the parent terminal exited.
    // At this time, console.* will throw EPIPE, and the log output cannot be used to kill the main process; the file log will still continue to be written.
    if (!isBrokenPipeError(error)) {
      throw error;
    }
  }
}

function formatDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function write(level: LogLevel, source: string, ...args: unknown[]) {
  const now = new Date();
  const ts = formatTimestamp(now);
  const pid = process.pid;
  const message = args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" ");
  const line = `[${ts}] [${level}] [pid:${pid}] [${source}] ${message}\n`;
  const logDir = getLogDir();
  const filePath = join(logDir, `${formatDate(now)}.log`);
  // TTFT will pass through the renderer IPC and host relay; only the dedicated tags will be diverted to avoid observing synchronous disk writing and slowing down the tested link.
  if (message.includes("[ttft] ")) {
    localTtftLogs.enqueue({ path: filePath, line });
    return;
  }
  mkdirSync(logDir, { recursive: true });

  // At the same time, the console output is retained to facilitate development and debugging; the console also adds timestamp and PID to align with the file format.
  safeConsoleWrite(level, `[${ts}] [pid:${pid}] [${source}]`, ...args);

  try {
    maybeThrowInjectedFsFault({ operation: "appendFile", path: filePath });
    appendFileSync(filePath, line);
  } catch {
    // Log writing failure should not affect application operation
  }
}

function writeDedicated(filePrefix: string, level: LogLevel, source: string, ...args: unknown[]) {
  const now = new Date();
  const ts = formatTimestamp(now);
  const pid = process.pid;
  const message = args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" ");
  const line = `[${ts}] [${level}] [pid:${pid}] [${source}] ${message}\n`;
  const logDir = getLogDir();
  mkdirSync(logDir, { recursive: true });
  // Bugfix: When the remote control relay trace is mixed with the main log, the number of files in the directory will increase rapidly, making manual troubleshooting unintuitive.
  // Here, high-frequency traces are shunted to the logs subdirectory to avoid affecting the main log browsing and export positioning.
  const dedicatedDir = join(logDir, "web-remote-control");
  mkdirSync(dedicatedDir, { recursive: true });
  const filePath = join(dedicatedDir, `${filePrefix}-${formatDate(now)}.log`);

  try {
    maybeThrowInjectedFsFault({ operation: "appendFile", path: filePath });
    appendFileSync(filePath, line);
  } catch {
    // Log writing failure should not affect application operation
  }
}

/**
 * main Process log, written by default ~/.pixcode/v2/logs/YYYY-MM-DD.log;E2E Test use worker Exclusive directory.
 * At the same time, the console output is retained to facilitate development and debugging.
 */
export const logger = {
  // High-frequency browser/CDP and other protocol details are only recorded locally to prevent the production log volume from being of the same order of magnitude as the command flow.
  debug: (...args: unknown[]) => {
    if (process.env.NODE_ENV !== "production") {
      write("debug", "main", ...args);
    }
  },
  info: (...args: unknown[]) => write("info", "main", ...args),
  warn: (...args: unknown[]) => write("warn", "main", ...args),
  error: (...args: unknown[]) => write("error", "main", ...args),

  /** Call this method to write the renderer log to the same file after it is passed in through IPC */
  fromRenderer: (level: LogLevel, args: unknown[]) => write(level, "renderer", ...args),
};

/**
 * Web remote control relay message trace dedicated log.
 * It is only used for high-frequency link troubleshooting, and is installed independently to avoid flooding the main log file.
 */
export const webRemoteControlRelayLogger = {
  info: (...args: unknown[]) =>
    writeDedicated("web-remote-control-relay", "info", "web-remote-control-relay", ...args),
  warn: (...args: unknown[]) =>
    writeDedicated("web-remote-control-relay", "warn", "web-remote-control-relay", ...args),
  error: (...args: unknown[]) =>
    writeDedicated("web-remote-control-relay", "error", "web-remote-control-relay", ...args),
};
