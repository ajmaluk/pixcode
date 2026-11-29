import { spawn, execFile, type ChildProcess } from "node:child_process";
import { ipcMain, type WebContents } from "electron";
import {
  GITHUB_DEVICE_VERIFICATION_URL,
  PlatformChannels,
  type GitHubConnectionStatus,
} from "@pixcode/shared";
import { buildManagedCliEnv, ensureGhBinary, resolveGhBinary } from "./managedCliBinary.js";

/**
 * GitHub connection through the GitHub CLI (`gh`).
 *
 * Connect starts `gh auth login --web`, which opens GitHub's authorize page
 * in the user's browser (device flow with a one-time code). The token is
 * created and stored by `gh` in the operating-system keyring; PixCode never
 * reads, logs, or stores it. Only the connection state and login name are
 * returned to the renderer.
 */

const GH_HOSTNAME = "github.com";
const STATUS_TIMEOUT_MS = 15_000;
const CONNECT_TIMEOUT_MS = 5 * 60_000;
const MAX_CONNECT_OUTPUT_CHARS = 65_536;
const DEVICE_CODE_PATTERN = /\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/;
const GH_ENV = buildManagedCliEnv();

let connectInFlight: Promise<GitHubConnectionStatus> | null = null;
let connectChild: ChildProcess | null = null;
let connectAbortController: AbortController | null = null;
let connectCancelled = false;

function runGh(
  binary: string,
  args: string[],
  timeoutMs: number,
): Promise<{ ok: boolean; stdout: string }> {
  return new Promise((resolve) => {
    execFile(
      binary,
      args,
      { timeout: timeoutMs, windowsHide: true, env: GH_ENV },
      (error, stdout) => {
        resolve({ ok: !error, stdout: typeof stdout === "string" ? stdout : "" });
      },
    );
  });
}

async function readConnectedLogin(binary: string): Promise<string | null> {
  const result = await runGh(binary, ["api", "user", "--jq", ".login"], STATUS_TIMEOUT_MS);
  if (!result.ok) return null;
  const login = result.stdout.trim();
  return login.length > 0 ? login : null;
}

export async function getGitHubConnectionStatus(): Promise<GitHubConnectionStatus> {
  const binary = await resolveGhBinary();
  if (!binary) {
    // No CLI yet: Connect prepares PixCode's managed copy on demand.
    return { state: "not-connected" };
  }
  const login = await readConnectedLogin(binary);
  if (login) {
    return { state: "connected", login };
  }
  return { state: "not-connected" };
}

function broadcastStatus(sender: WebContents, status: GitHubConnectionStatus): void {
  if (!sender.isDestroyed()) {
    sender.send(PlatformChannels.GitHubConnectionStatusChanged, status);
  }
}

async function runConnect(sender: WebContents): Promise<GitHubConnectionStatus> {
  const abortController = new AbortController();
  connectAbortController = abortController;
  connectCancelled = false;
  let binary = await resolveGhBinary();
  if (connectCancelled) {
    connectAbortController = null;
    return { state: "not-connected" };
  }
  if (!binary) {
    broadcastStatus(sender, { state: "connecting", message: "Preparing GitHub connection" });
    try {
      binary = await ensureGhBinary(abortController.signal);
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
            : "PixCode could not prepare the GitHub CLI. Please try connecting again.",
      };
    }
  }
  if (connectCancelled) {
    connectAbortController = null;
    return { state: "not-connected" };
  }
  const existingLogin = await readConnectedLogin(binary);
  if (connectCancelled) {
    connectAbortController = null;
    return { state: "not-connected" };
  }
  if (existingLogin) {
    connectAbortController = null;
    return { state: "connected", login: existingLogin };
  }

  return new Promise<GitHubConnectionStatus>((resolve) => {
    const child = spawn(
      binary,
      [
        "auth",
        "login",
        "--hostname",
        GH_HOSTNAME,
        "--git-protocol",
        "https",
        "--web",
        "--skip-ssh-key",
      ],
      { windowsHide: true, env: GH_ENV },
    );
    connectChild = child;
    let output = "";
    let codeAnnounced = false;
    let enterSent = false;
    let gitAuthAnswered = false;
    let settled = false;

    const finish = (status: GitHubConnectionStatus, broadcast = true) => {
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
        message: "GitHub authorization timed out. Please try connecting again.",
      });
    }, CONNECT_TIMEOUT_MS);

    const onData = (chunk: Buffer) => {
      output += chunk.toString("utf8");
      if (output.length > MAX_CONNECT_OUTPUT_CHARS) {
        output = output.slice(-MAX_CONNECT_OUTPUT_CHARS);
      }
      if (!codeAnnounced) {
        const match = output.match(DEVICE_CODE_PATTERN);
        if (match) {
          codeAnnounced = true;
          broadcastStatus(sender, {
            state: "connecting",
            userCode: match[0],
            verificationUrl: GITHUB_DEVICE_VERIFICATION_URL,
          });
          // gh opens the browser itself after the Enter prompt below; opening
          // it here too would leave the user with duplicate tabs.
        }
      }
      if (!enterSent && output.includes("Press Enter")) {
        enterSent = true;
        child.stdin?.write("\n");
      }
      if (!gitAuthAnswered && output.includes("Authenticate Git")) {
        gitAuthAnswered = true;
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
        message: "Could not start GitHub authorization. Please try again.",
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
          const login = await readConnectedLogin(binary);
          if (login) {
            finish({ state: "connected", login });
            return;
          }
        }
        const denied = /denied|access_denied/i.test(output);
        finish({
          state: "error",
          message: denied
            ? "GitHub authorization was denied. Please try connecting again."
            : "GitHub authorization did not complete. Please try connecting again.",
        });
      })();
    });
  });
}

async function disconnectGitHub(): Promise<GitHubConnectionStatus> {
  const binary = await resolveGhBinary();
  if (!binary) return { state: "not-connected" };
  const login = await readConnectedLogin(binary);
  const args = ["auth", "logout", "--hostname", GH_HOSTNAME];
  if (login) {
    args.push("--user", login);
  }
  await runGh(binary, args, STATUS_TIMEOUT_MS);
  return getGitHubConnectionStatus();
}

export function registerGitHubConnectIpcHandlers(): void {
  ipcMain.handle(PlatformChannels.GetGitHubConnectionStatus, async () =>
    getGitHubConnectionStatus(),
  );
  ipcMain.handle(PlatformChannels.ConnectGitHub, async (event) => {
    if (!connectInFlight) {
      connectInFlight = runConnect(event.sender).finally(() => {
        connectInFlight = null;
      });
    }
    return connectInFlight;
  });
  ipcMain.handle(PlatformChannels.DisconnectGitHub, async (event) => {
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
    // When canceling the first authorization in progress and not yet connected, directly return to not-connected to avoid running logout in vain and slowing down the Cancel response.
    const status =
      wasConnecting && connectResult?.state !== "connected"
        ? ({ state: "not-connected" } as const)
        : await disconnectGitHub();
    broadcastStatus(event.sender, status);
    return status;
  });
}
