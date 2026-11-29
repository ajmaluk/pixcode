import { spawn, execFile, type ChildProcess } from "node:child_process";
import { ipcMain, type WebContents } from "electron";
import { PlatformChannels, type GitLabConnectionStatus } from "@pixcode/shared";
import { buildManagedCliEnv, ensureGlabBinary, resolveGlabBinary } from "./managedCliBinary.js";

/**
 * GitLab connection through the GitLab CLI (`glab`).
 *
 * Connect starts `glab auth login --hostname gitlab.com --web`, which opens
 * GitLab's authorize page in the user's browser (OAuth web flow). The token
 * is created and stored by `glab`; PixCode never reads, logs, or stores it.
 * Only the connection state and username are returned to the renderer.
 */

const GLAB_HOSTNAME = "gitlab.com";
const STATUS_TIMEOUT_MS = 15_000;
const CONNECT_TIMEOUT_MS = 5 * 60_000;
const MAX_CONNECT_OUTPUT_CHARS = 65_536;
const GLAB_ENV = buildManagedCliEnv();

let connectInFlight: Promise<GitLabConnectionStatus> | null = null;
let connectChild: ChildProcess | null = null;
let connectAbortController: AbortController | null = null;
let connectCancelled = false;

function runGlab(
  binary: string,
  args: string[],
  timeoutMs: number,
): Promise<{ ok: boolean; stdout: string }> {
  return new Promise((resolve) => {
    execFile(
      binary,
      args,
      { timeout: timeoutMs, windowsHide: true, env: GLAB_ENV },
      (error, stdout) => {
        resolve({ ok: !error, stdout: typeof stdout === "string" ? stdout : "" });
      },
    );
  });
}

async function readConnectedUsername(binary: string): Promise<string | null> {
  const result = await runGlab(
    binary,
    ["api", "user", "--hostname", GLAB_HOSTNAME],
    STATUS_TIMEOUT_MS,
  );
  if (!result.ok) return null;
  try {
    const parsed: unknown = JSON.parse(result.stdout);
    if (parsed && typeof parsed === "object" && "username" in parsed) {
      const username = (parsed as { username?: unknown }).username;
      if (typeof username === "string" && username.length > 0) return username;
    }
  } catch {
    // Non-JSON output means the connection is not usable; report not-connected.
  }
  return null;
}

export async function getGitLabConnectionStatus(): Promise<GitLabConnectionStatus> {
  const binary = await resolveGlabBinary();
  if (!binary) {
    // No CLI yet: Connect prepares PixCode's managed copy on demand.
    return { state: "not-connected" };
  }
  const username = await readConnectedUsername(binary);
  if (username) {
    return { state: "connected", username };
  }
  return { state: "not-connected" };
}

function broadcastStatus(sender: WebContents, status: GitLabConnectionStatus): void {
  if (!sender.isDestroyed()) {
    sender.send(PlatformChannels.GitLabConnectionStatusChanged, status);
  }
}

async function runConnect(sender: WebContents): Promise<GitLabConnectionStatus> {
  const abortController = new AbortController();
  connectAbortController = abortController;
  connectCancelled = false;
  let binary = await resolveGlabBinary();
  if (connectCancelled) {
    connectAbortController = null;
    return { state: "not-connected" };
  }
  if (!binary) {
    broadcastStatus(sender, { state: "connecting", message: "Preparing GitLab connection" });
    try {
      binary = await ensureGlabBinary(abortController.signal);
    } catch (error) {
      connectAbortController = null;
      if (connectCancelled) {
        return { state: "not-connected" };
      }
      return {
        state: "error",
        message:
          error instanceof Error
            ? error.message
            : "PixCode could not prepare the GitLab CLI. Please try connecting again.",
      };
    }
  }
  if (connectCancelled) {
    connectAbortController = null;
    return { state: "not-connected" };
  }
  const existingUsername = await readConnectedUsername(binary);
  if (connectCancelled) {
    connectAbortController = null;
    return { state: "not-connected" };
  }
  if (existingUsername) {
    connectAbortController = null;
    return { state: "connected", username: existingUsername };
  }

  return new Promise<GitLabConnectionStatus>((resolve) => {
    const child = spawn(binary, ["auth", "login", "--hostname", GLAB_HOSTNAME, "--web"], {
      windowsHide: true,
      env: GLAB_ENV,
    });
    connectChild = child;
    let output = "";
    let connectingAnnounced = false;
    let enterSent = false;
    let credentialHelperAnswered = false;
    let settled = false;

    const finish = (status: GitLabConnectionStatus, broadcast = true) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      connectChild = null;
      connectAbortController = null;
      if (broadcast) broadcastStatus(sender, status);
      resolve(status);
    };

    const timer = setTimeout(() => {
      child.kill();
      finish({
        state: "error",
        message: "GitLab authorization timed out. Please try connecting again.",
      });
    }, CONNECT_TIMEOUT_MS);

    const onData = (chunk: Buffer) => {
      output += chunk.toString("utf8");
      if (output.length > MAX_CONNECT_OUTPUT_CHARS) {
        output = output.slice(-MAX_CONNECT_OUTPUT_CHARS);
      }
      if (!connectingAnnounced) {
        connectingAnnounced = true;
        broadcastStatus(sender, { state: "connecting" });
      }
      // glab --web opens the browser itself; only answer prompts that would
      // otherwise block completion. A bare Enter prompt just needs Enter.
      if (!enterSent && /press enter/i.test(output)) {
        enterSent = true;
        child.stdin?.write("\n");
      }
      // Accept git credential-helper setup so plain git operations work with
      // the new login, matching the GitHub flow's "Authenticate Git" answer.
      if (!credentialHelperAnswered && /credential helper/i.test(output)) {
        credentialHelperAnswered = true;
        child.stdin?.write("y\n");
      }
    };

    child.stdout?.on("data", onData);
    child.stderr?.on("data", onData);
    child.on("error", () => {
      if (connectCancelled) {
        finish({ state: "not-connected" }, false);
        return;
      }
      finish({
        state: "error",
        message: "Could not start GitLab authorization. Please try again.",
      });
    });
    child.on("close", (code) => {
      void (async () => {
        // When the user clicks Cancel to trigger kill, the misleading "authorization did not complete" error is not broadcast.
        if (connectCancelled) {
          finish({ state: "not-connected" }, false);
          return;
        }
        if (code === 0) {
          const username = await readConnectedUsername(binary);
          if (username) {
            finish({ state: "connected", username });
            return;
          }
        }
        const denied = /denied|access_denied/i.test(output);
        finish({
          state: "error",
          message: denied
            ? "GitLab authorization was denied. Please try connecting again."
            : "GitLab authorization did not complete. Please try connecting again.",
        });
      })();
    });
  });
}

async function disconnectGitLab(): Promise<GitLabConnectionStatus> {
  const binary = await resolveGlabBinary();
  if (!binary) return { state: "not-connected" };
  if (!(await readConnectedUsername(binary))) return { state: "not-connected" };
  await runGlab(binary, ["auth", "logout", "--hostname", GLAB_HOSTNAME], STATUS_TIMEOUT_MS);
  return getGitLabConnectionStatus();
}

export function registerGitLabConnectIpcHandlers(): void {
  ipcMain.handle(PlatformChannels.GetGitLabConnectionStatus, async () =>
    getGitLabConnectionStatus(),
  );
  ipcMain.handle(PlatformChannels.ConnectGitLab, async (event) => {
    if (!connectInFlight) {
      connectInFlight = runConnect(event.sender).finally(() => {
        connectInFlight = null;
      });
    }
    return connectInFlight;
  });
  ipcMain.handle(PlatformChannels.DisconnectGitLab, async (event) => {
    // Cancel the download and login sub-process: set connectCancelled at the same time to prevent auth login from being started just after the download is completed.
    const wasConnecting = Boolean(connectInFlight);
    connectCancelled = true;
    connectAbortController?.abort();
    connectAbortController = null;
    const childToKill = connectChild;
    if (childToKill) {
      childToKill.kill();
      setTimeout(() => {
        if (childToKill.exitCode === null && childToKill.signalCode === null) {
          childToKill.kill("SIGKILL");
        }
      }, 500);
      connectChild = null;
    }
    // Let a cancelled connect settle first so its late status cannot
    // overwrite the disconnect result broadcast below.
    const connectResult = await connectInFlight?.catch(() => undefined);
    // When canceling the first authorization in progress and not yet connected, directly return to not-connected to avoid Cancel getting stuck due to glab auth logout blocking.
    const status =
      wasConnecting && connectResult?.state !== "connected"
        ? ({ state: "not-connected" } as const)
        : await disconnectGitLab();
    broadcastStatus(event.sender, status);
    return status;
  });
}
