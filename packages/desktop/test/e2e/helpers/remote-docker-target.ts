import { spawn } from "node:child_process";
import { connect } from "node:net";

// Remote container operation helper: both the local Docker runner and the server runner are injected with PIXCODE_E2E_SSH_CONTAINER,
// Use cases use these helpers to read and write files in the container, inject permission failures, and simulate device offline/recovery, regardless of the running host.
// By default, it is executed as the dev user (the running user of the remote pixcode-server), so that permission failures will truly take effect on the product.

export interface RemoteContainerExecOptions {
  /** User in the container, default is dev; pass "0" when root is required. */
  user?: string;
  /** Content passed in via stdin. */
  input?: string;
}

export interface RemoteContainerExecResult {
  stdout: string;
  stderr: string;
}

/** Read the container name injected by the runner; if it is missing, it means that it needs to be run with the native Docker runner or server queue. */
export function readRemoteDockerContainer(caseMarker: string): string {
  const container = process.env.PIXCODE_E2E_SSH_CONTAINER?.trim();
  if (!container) {
    throw new Error(
      `${caseMarker}: PIXCODE_E2E_SSH_CONTAINER is missing; run through the local Docker remote runner or the server queue`,
    );
  }
  return container;
}

function runDocker(args: string[], input?: string): Promise<RemoteContainerExecResult> {
  return new Promise((resolve, reject) => {
    const child = spawn("docker", args, {
      stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout?.setEncoding("utf8").on("data", (chunk: string) => (stdout += chunk));
    child.stderr?.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
    if (input !== undefined) {
      child.stdin?.on("error", () => undefined);
      child.stdin?.end(input);
    }
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else
        reject(
          new Error(
            `docker ${args.join(" ").slice(0, 200)} exited with code ${code}: ${stderr.trim()}`,
          ),
        );
    });
  });
}

/** Execute the command within the container (argv form, without shell splicing). A non-zero exit code throws an error. */
export function execInRemoteContainer(
  container: string,
  command: string[],
  options: RemoteContainerExecOptions = {},
): Promise<RemoteContainerExecResult> {
  return runDocker(
    [
      "exec",
      ...(options.input === undefined ? [] : ["--interactive"]),
      "--user",
      options.user ?? "dev",
      container,
      ...command,
    ],
    options.input,
  );
}

export async function readRemoteContainerFile(container: string, path: string): Promise<string> {
  return (await execInRemoteContainer(container, ["cat", "--", path])).stdout;
}

/** Write files in the container (the parent directory is automatically created), which is used to preset existing content on the remote end. */
export async function writeRemoteContainerFile(
  container: string,
  path: string,
  content: string,
): Promise<void> {
  await execInRemoteContainer(
    container,
    ["sh", "-c", 'mkdir -p "$(dirname "$1")" && cat > "$1"', "sh", path],
    { input: content },
  );
}

/** The name of the entry in the directory (including hidden items, sorted); an error will be thrown if the directory does not exist. */
export async function listRemoteContainerDirectory(
  container: string,
  path: string,
): Promise<string[]> {
  const { stdout } = await execInRemoteContainer(container, ["ls", "-A1", "--", path]);
  return stdout.split("\n").filter(Boolean).sort();
}

export async function remoteContainerPathExists(container: string, path: string): Promise<boolean> {
  try {
    await execInRemoteContainer(container, ["test", "-e", path]);
    return true;
  } catch {
    return false;
  }
}

/** Modifying permissions, such as `chmodRemoteContainerPath(c, "a-w", dir)` will cause write failure; it needs to be restored after the use case is completed. */
export async function chmodRemoteContainerPath(
  container: string,
  mode: string,
  path: string,
  options: { recursive?: boolean } = {},
): Promise<void> {
  await execInRemoteContainer(container, [
    "chmod",
    ...(options.recursive ? ["-R"] : []),
    mode,
    "--",
    path,
  ]);
}

/** Take the device offline: Stop the container (sshd is stopped together with the remote pixcode-server, and the files in the container are retained). */
export async function takeRemoteDeviceOffline(container: string): Promise<void> {
  await runDocker(["stop", "--time", "2", container]);
}

/**
 * Let the device recover: start the container and wait for sshd to issue a handshake banner. runner writes the fixed port into -p,
 * container stop/start The host port remains unchanged and use cases can continue to use the original PIXCODE_E2E_SSH_PORT.
 */
export async function bringRemoteDeviceOnline(
  container: string,
  target: { host: string; port: number; timeoutMs?: number },
): Promise<void> {
  await runDocker(["start", container]);
  const deadline = Date.now() + (target.timeoutMs ?? 60_000);
  while (Date.now() < deadline) {
    if (await readSshBanner(target.host, target.port)) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(
    `sshd was not ready after remote container ${container} restarted: ${target.host}:${target.port}`,
  );
}

function readSshBanner(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host, port });
    const finish = (value: boolean) => {
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(2_000, () => finish(false));
    socket.once("data", (chunk) => finish(chunk.toString().startsWith("SSH-")));
    socket.once("error", () => finish(false));
    socket.once("close", () => finish(false));
  });
}
