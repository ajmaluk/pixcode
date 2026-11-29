import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { resolveE2EStorageRoot } from "#e2e/helpers/e2e-runtime-paths";

const CONNECT_REMOTE_ERROR_PREFIX = "[connect-remote] caught error: ";

export interface ConnectRemoteFailure {
  requestId?: string;
  message: string;
  code?: string;
}

/** Read the structured errors of connect-remote failure in the Desktop main log in chronological order. */
export async function readConnectRemoteFailures(): Promise<ConnectRemoteFailure[]> {
  // E2E reporter redirects desktop logs to the worker-specific directory; it falls into the isolation HOME when the reporter is not connected.
  const logDir =
    process.env.PIXCODE_E2E_RUNTIME_LOG_DIR?.trim() || join(resolveE2EStorageRoot(), "v2", "logs");
  const failures: ConnectRemoteFailure[] = [];
  const names = await readdir(logDir).catch(() => []);
  for (const name of names.filter((entry) => entry.endsWith(".log")).sort()) {
    for (const line of (await readFile(join(logDir, name), "utf8")).split("\n")) {
      const index = line.indexOf(CONNECT_REMOTE_ERROR_PREFIX);
      if (index < 0) continue;
      try {
        const payload = JSON.parse(line.slice(index + CONNECT_REMOTE_ERROR_PREFIX.length)) as {
          requestId?: unknown;
          message?: unknown;
          code?: unknown;
        };
        if (typeof payload.message !== "string") continue;
        failures.push({
          message: payload.message,
          ...(typeof payload.requestId === "string" ? { requestId: payload.requestId } : {}),
          ...(typeof payload.code === "string" ? { code: payload.code } : {}),
        });
      } catch {
        // Skip log lines when they are truncated and only recognize complete structured errors.
      }
    }
  }
  return failures;
}

/** Read the original error of the latest connect-remote failure in the Desktop main log. */
export async function readLastConnectRemoteError(): Promise<string | null> {
  return (await readConnectRemoteFailures()).at(-1)?.message ?? null;
}

const REMOTE_WORKSPACE_UNRESPONSIVE_MESSAGE = "Remote workspace directory did not respond within";

/**
 * Count the number of failed admission failures in the remote project directory. To create a new connection, use connect-remote, and to retry an existing connection, use connect-remote.
 * Host's bind path ("failed to prepare bound remote workspace"), both are taken into account.
 */
export async function countRemoteWorkspaceUnresponsiveFailures(): Promise<number> {
  const logDir =
    process.env.PIXCODE_E2E_RUNTIME_LOG_DIR?.trim() || join(resolveE2EStorageRoot(), "v2", "logs");
  let count = 0;
  const names = await readdir(logDir).catch(() => []);
  for (const name of names.filter((entry) => entry.endsWith(".log")).sort()) {
    for (const line of (await readFile(join(logDir, name), "utf8")).split("\n")) {
      if (!line.includes(REMOTE_WORKSPACE_UNRESPONSIVE_MESSAGE)) continue;
      if (
        line.includes(CONNECT_REMOTE_ERROR_PREFIX) ||
        line.includes("failed to prepare bound remote workspace")
      )
        count += 1;
    }
  }
  return count;
}
