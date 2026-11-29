import {
  bindPrelaunchedElectronSession,
  restartPrelaunchedElectronAfterExit,
} from "#e2e/helpers/e2e-prelaunched-electron";
import { execFileSync } from "node:child_process";

import { buildWindowsTaskkillArgs, listE2EProcessTreePids } from "./e2e-process-cleanup.js";
import { reloadE2EElectronServiceBridge } from "./e2e-electron-service-lifecycle.js";

export interface E2EElectronProcessExitOptions {
  afterElectronProcessExit?: () => Promise<void> | void;
  cleanupTimedOutProcessTreePids?: (pids: number[]) => Promise<void> | void;
  collectProcessTreePids?: (rootPids?: number[]) => number[];
  delay?: (ms: number) => Promise<void>;
  forceKillGraceMs?: number;
  isProcessAlive?: (pid: number) => boolean;
  now?: () => number;
  pollIntervalMs?: number;
  reloadElectronServiceBridge?: (browser: WebdriverIO.Browser) => Promise<void>;
  timeoutMs?: number;
}

const DEFAULT_ELECTRON_EXIT_TIMEOUT_MS = 15_000;
const DEFAULT_ELECTRON_EXIT_POLL_INTERVAL_MS = 100;
const DEFAULT_ELECTRON_FORCE_KILL_GRACE_MS = 3_000;

interface PendingElectronExitBarrier {
  consumed: boolean;
  error: unknown;
  wait: () => Promise<void>;
}

const browsersWithDeleteBarrier = new WeakSet<WebdriverIO.Browser>();
const pendingExitBarrierByBrowser = new WeakMap<WebdriverIO.Browser, PendingElectronExitBarrier>();

export async function reloadElectronSessionSafely(
  browser: WebdriverIO.Browser,
  options: E2EElectronProcessExitOptions = {},
) {
  const oldElectronPid = await browser.electron.execute(async (electron) => {
    // Bug reason: WebDriver will close the window first and then end the old Electron; if the DOM Storage has not been flushed,
    // The same userData restart also gets empty localStorage. Explicitly refresh first to enable "Keep Profile"
    // Cold recovery use cases observed persistence results consistent with true normal exits.
    await electron.session.defaultSession.flushStorageData();
    const appPid = process.pid;
    let quitRequested = false;
    const requestQuit = () => {
      if (quitRequested) return;
      quitRequested = true;
      electron.app.quit();
    };
    const appWindows = electron.BrowserWindow.getAllWindows();
    for (const appWindow of appWindows) {
      appWindow.once("closed", requestQuit);
    }
    if (appWindows.length === 0) {
      setTimeout(requestQuit, 0);
    }
    return appPid;
  });
  const collectProcessTreePids = options.collectProcessTreePids ?? collectCurrentE2EProcessTreePids;
  const oldElectronProcessTreePids = normalizeProcessPids(collectProcessTreePids([oldElectronPid]));
  if (!oldElectronProcessTreePids.includes(oldElectronPid)) {
    throw new Error(
      `Electron reload old process tree did not include main pid: pid=${oldElectronPid}, tree=${oldElectronProcessTreePids.join(",") || "empty"}`,
    );
  }

  // Bug root cause: only waiting for main PID will miss renderer/GPU/utility and derived host/agent; it must be
  // Capture the complete process tree by pressing runId/HOME before deleteSession, and confirm that the same identity is zeroed before creating a new session.
  // deleteSession will be closed together with ChromeDriver by default; only explicit shutdownDriver=false can be retained.
  // driver, and let the barrier failure directly prevent subsequent reloadSession, instead of creating a new session after being swallowed by WDIO.
  ensureDeleteSessionExitBarrier(browser);
  const pendingBarrier: PendingElectronExitBarrier = {
    consumed: false,
    error: null,
    wait: () =>
      waitForElectronProcessExit(oldElectronProcessTreePids, {
        ...options,
        collectProcessTreePids,
      }),
  };
  pendingExitBarrierByBrowser.set(browser, pendingBarrier);

  try {
    try {
      await browser.deleteSession({ shutdownDriver: false });
    } catch (error) {
      if (pendingBarrier.error) {
        throw createExitBarrierError(pendingBarrier.error);
      }
      throw error;
    }
    if (!pendingBarrier.consumed) {
      throw new Error("Electron reload did not pass the old-process exit barrier");
    }
    if (pendingBarrier.error) {
      throw createExitBarrierError(pendingBarrier.error);
    }

    // Bug root cause: The running Host will asynchronously refresh and write back the provider/config data; if the test is in the old process
    // While alive with direct seed, the same quarantine HOME will still be overwritten by old snapshots. Only after the exit barrier is completed,
    // There is no deterministic window for concurrent writers until a new process is started.
    await options.afterElectronProcessExit?.();
    // Apps in independent startup mode are restarted by the runner using the same debugging address; the common candidate here is no-op.
    await restartPrelaunchedElectronAfterExit(browser);

    // reloadSession will delete the closed old protocol session again and swallow the invalid-session error;
    // The ChromeDriver is still alive, so only new protocol sessions are subsequently created without crossing the process tree barrier above.
    const newSessionId = await browser.reloadSession();
    // Bug root cause: Electron service.before will not automatically rerun after a new WebDriver session is established;
    // The helper must wait for the CDP bridge of the new main process to be rebuilt and pass the probe before it can return to the caller.
    await (options.reloadElectronServiceBridge ?? reloadE2EElectronServiceBridge)(browser);
    await bindPrelaunchedElectronSession(browser);
    return newSessionId;
  } finally {
    pendingExitBarrierByBrowser.delete(browser);
  }
}

function createExitBarrierError(cause: unknown) {
  // Bug reason: WDIO report only serializes the top message/stack, and setting cause separately will lose the residual PID.
  const detail = cause instanceof Error ? cause.message : String(cause);
  return new Error(`Electron reload old-process exit barrier failed: ${detail}`, { cause });
}

/** Completely restart Electron while explicitly reusing the same userData to avoid empty profiles covering recovery behavior. */
export async function reloadElectronSessionPreservingBrowserProfile(
  browser: WebdriverIO.Browser,
  options: E2EElectronProcessExitOptions = {},
): Promise<string> {
  const userDataDir = (await browser.electron.execute((electron) =>
    electron.app.getPath("userData"),
  )) as string;
  const requestedCapabilities = browser.requestedCapabilities as WebdriverIO.Capabilities & {
    "goog:chromeOptions"?: { args?: string[] };
  };
  const chromeOptions = requestedCapabilities["goog:chromeOptions"] ?? {};
  requestedCapabilities["goog:chromeOptions"] = {
    ...chromeOptions,
    args: [
      ...(chromeOptions.args ?? []).filter((arg) => !arg.startsWith("--user-data-dir=")),
      `--user-data-dir=${userDataDir}`,
    ],
  };
  await reloadElectronSessionSafely(browser, options);
  return (await browser.electron.execute((electron) => electron.app.getPath("userData"))) as string;
}

function ensureDeleteSessionExitBarrier(browser: WebdriverIO.Browser) {
  if (browsersWithDeleteBarrier.has(browser)) return;

  const overwriteDeleteSession = async function (
    this: WebdriverIO.Browser,
    originalDeleteSession: (...deleteArgs: unknown[]) => Promise<unknown>,
    ...args: unknown[]
  ) {
    const pendingBarrier = pendingExitBarrierByBrowser.get(this);
    let deleteFailed = false;
    let deleteError: unknown = null;
    let deleteResult: unknown = null;
    try {
      deleteResult = await originalDeleteSession(...args);
    } catch (error) {
      deleteFailed = true;
      deleteError = error;
    }
    if (pendingBarrier) {
      pendingExitBarrierByBrowser.delete(this);
      pendingBarrier.consumed = true;
      try {
        await pendingBarrier.wait();
      } catch (error) {
        pendingBarrier.error = error;
        throw error;
      }
    }
    if (deleteFailed) throw deleteError;
    return deleteResult;
  };
  // WebdriverIO's public runtime allows overriding the protocol command, but the 9.x type only lists the browser command;
  // This narrows the cast to the verified deleteSession wrapper and does not spread to other commands.
  browser.overwriteCommand("deleteSession" as never, overwriteDeleteSession as never);
  browsersWithDeleteBarrier.add(browser);
}

export async function waitForElectronProcessExit(
  pidOrPids: number | number[],
  options: E2EElectronProcessExitOptions = {},
) {
  const trackedPids = normalizeProcessPids(Array.isArray(pidOrPids) ? pidOrPids : [pidOrPids]);
  const cleanupTimedOutProcessTreePids =
    options.cleanupTimedOutProcessTreePids ??
    ((pids: number[]) => cleanupTimedOutElectronProcessTreePids(pids, options));
  const collectProcessTreePids = options.collectProcessTreePids ?? (() => []);
  const delay = options.delay ?? defaultDelay;
  const isProcessAlive = options.isProcessAlive ?? defaultIsProcessAlive;
  const now = options.now ?? Date.now;
  const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_ELECTRON_EXIT_POLL_INTERVAL_MS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_ELECTRON_EXIT_TIMEOUT_MS;
  const forceKillGraceMs = options.forceKillGraceMs ?? DEFAULT_ELECTRON_FORCE_KILL_GRACE_MS;
  const waitOptions = {
    collectProcessTreePids,
    delay,
    isProcessAlive,
    now,
    pollIntervalMs,
  };
  let remainingPids = await waitForProcessTreeExit(trackedPids, timeoutMs, waitOptions);
  if (remainingPids.length === 0) return;

  // Reason for repair: After natural exit timeout, reloadSession cannot continue to create a new session with old resources; reuse
  // Run Windows taskkill /T /F and POSIX TERM -> KILL caliber, and then scan again strictly according to the identity.
  await cleanupTimedOutProcessTreePids(remainingPids);
  remainingPids = await waitForProcessTreeExit(trackedPids, forceKillGraceMs, waitOptions);
  if (remainingPids.length === 0) return;

  throw new Error(
    `Electron reload old process tree exit timed out: pids=${remainingPids.join(",")}, timeoutMs=${timeoutMs}`,
  );
}

interface ProcessTreeWaitOptions {
  collectProcessTreePids: () => number[];
  delay: (ms: number) => Promise<void>;
  isProcessAlive: (pid: number) => boolean;
  now: () => number;
  pollIntervalMs: number;
}

async function waitForProcessTreeExit(
  trackedPids: number[],
  timeoutMs: number,
  options: ProcessTreeWaitOptions,
) {
  const startedAt = options.now();
  while (true) {
    const remainingPids = getRemainingProcessTreePids(trackedPids, options);
    if (remainingPids.length === 0 || options.now() - startedAt >= timeoutMs) {
      return remainingPids;
    }
    await options.delay(options.pollIntervalMs);
  }
}

function getRemainingProcessTreePids(
  trackedPids: number[],
  options: Pick<ProcessTreeWaitOptions, "collectProcessTreePids" | "isProcessAlive">,
) {
  return normalizeProcessPids([...trackedPids, ...options.collectProcessTreePids()]).filter(
    options.isProcessAlive,
  );
}

async function cleanupTimedOutElectronProcessTreePids(
  pids: number[],
  options: E2EElectronProcessExitOptions,
) {
  if (process.platform === "win32") {
    try {
      execFileSync("taskkill", buildWindowsTaskkillArgs(pids), {
        stdio: "ignore",
        windowsHide: true,
      });
    } catch {
      // taskkill may return non-zero because some PIDs have naturally exited; the final identity rescan is responsible for reporting the true residue.
    }
    return;
  }

  signalPosixProcesses(pids, "SIGTERM");
  const forceKillGraceMs = options.forceKillGraceMs ?? DEFAULT_ELECTRON_FORCE_KILL_GRACE_MS;
  const remainingAfterTerm = await waitForProcessTreeExit(pids, forceKillGraceMs, {
    collectProcessTreePids: () => [],
    delay: options.delay ?? defaultDelay,
    isProcessAlive: options.isProcessAlive ?? defaultIsProcessAlive,
    now: options.now ?? Date.now,
    pollIntervalMs: options.pollIntervalMs ?? DEFAULT_ELECTRON_EXIT_POLL_INTERVAL_MS,
  });
  signalPosixProcesses(remainingAfterTerm, "SIGKILL");
}

function signalPosixProcesses(pids: number[], signal: NodeJS.Signals) {
  for (const pid of pids) {
    try {
      process.kill(pid, signal);
    } catch {
      // The process may naturally exit before the signal is sent; a final identity rescan determines whether the barrier is successful.
    }
  }
}

function collectCurrentE2EProcessTreePids(rootPids: number[] = []) {
  const homeDir = process.env.PIXCODE_E2E_HOME_DIR?.trim();
  const runId = process.env.PIXCODE_E2E_RUN_ID?.trim();
  if (!homeDir || !runId) {
    throw new Error("Electron reload is missing PIXCODE_E2E_HOME_DIR or PIXCODE_E2E_RUN_ID");
  }
  return listE2EProcessTreePids({
    currentPid: process.pid,
    homeDir,
    // reloadSession reuses the still-lived ChromeDriver; incorporating it into the old Electron's exit barrier makes
    // deleteSession({ shutdownDriver: false }) conflicts with barrier semantics and can only end up ECONNREFUSED.
    includeChromeDriverAncestors: false,
    rootPids,
    runId,
  });
}

function normalizeProcessPids(pids: number[]) {
  return [...new Set(pids)].filter((pid) => Number.isInteger(pid) && pid > 0);
}

function defaultDelay(ms: number) {
  return new Promise<void>((resolveDelay) => {
    setTimeout(resolveDelay, Math.max(ms, 0));
  });
}

function defaultIsProcessAlive(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return Boolean(
      error &&
      typeof error === "object" &&
      "code" in error &&
      (error as { code?: unknown }).code !== "ESRCH",
    );
  }
}
