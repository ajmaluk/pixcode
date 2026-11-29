import type { IFileService } from "@pixcode/services";
import {
  REMOTE_WORKSPACE_DIRECTORY_UNAVAILABLE_ERROR_CODE,
  REMOTE_WORKSPACE_DIRECTORY_UNRESPONSIVE_ERROR_CODE,
  REMOTE_WORKSPACE_PREPARATION_TIMEOUT_MS,
} from "@pixcode/shared";

interface RemoteWorkspaceIdentityInput {
  workspacePath: string;
  stableWorkspaceIdentity: string;
  legacyRouteHint?: string;
  signal?: AbortSignal;
}

// Bug reason (ZCT-2113660144497782784): Only the Desktop wait is ended, and the remote readdir still occupies one of the Core
// libuv thread. The user will send again every time he retries. After 4 times, the Core thread pool is full and all file operations on the same device will no longer return.
// Repair: Reuse the same connection and the same path when the last read has not returned, and no longer send new remote calls; delete it immediately after returning, and do not cache the results.
// The remote File Service is unique to the physical connection and distinguishes connections by its instance.
const inFlightDirectoryReads = new WeakMap<object, Map<string, Promise<unknown>>>();

function readWorkspaceDirectory(
  fileService: Pick<IFileService, "readdir">,
  workspacePath: string,
): Promise<unknown> {
  const byPath = inFlightDirectoryReads.get(fileService) ?? new Map<string, Promise<unknown>>();
  inFlightDirectoryReads.set(fileService, byPath);
  const pending = byPath.get(workspacePath);
  if (pending) return pending;
  const read = fileService.readdir({ path: `${workspacePath}/.` });
  byPath.set(workspacePath, read);
  const clear = () => {
    if (byPath.get(workspacePath) === read) byPath.delete(workspacePath);
  };
  read.then(clear, clear);
  return read;
}

// Bug reason (R8): The remote file system call to the project directory may never return (for example, macOS waits for folder access authorization,
// The network disk is unresponsive). This RPC wait has no deadline and the connection is stuck at "Start and check compatibility".
// After the expiration, it will only end the waiting and report which step it is stuck at; the remote call will not end because of this, and the Source connection remains online.
export async function prepareRemoteWorkspaceIdentity(
  fileService: Pick<IFileService, "readdir">,
  input: RemoteWorkspaceIdentityInput,
  bindWorkspaceIdentity?: (input: RemoteWorkspaceIdentityInput) => Promise<void>,
  options: { timeoutMs?: number } = {},
): Promise<void> {
  const timeoutMs = options.timeoutMs ?? REMOTE_WORKSPACE_PREPARATION_TIMEOUT_MS;
  // Reason for the bug: Only the waiting fails until the past, but this admission is not canceled. Host's bind path will not abort when it fails.
  // The caller signals that the remote read directory will return after expiration and will continue to register the identity. The deadline must be abort for this admission.
  const deadlineController = new AbortController();
  const signal = input.signal
    ? AbortSignal.any([input.signal, deadlineController.signal])
    : deadlineController.signal;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      const error = Object.assign(
        new Error(
          `Remote workspace directory did not respond within ${Math.round(timeoutMs / 1000)} seconds: ${input.workspacePath}`,
        ),
        { code: REMOTE_WORKSPACE_DIRECTORY_UNRESPONSIVE_ERROR_CODE, retryable: true },
      );
      deadlineController.abort(error);
      reject(error);
    }, timeoutMs);
  });
  try {
    await Promise.race([
      prepareWorkspace(fileService, { ...input, signal }, bindWorkspaceIdentity),
      deadline,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function prepareWorkspace(
  fileService: Pick<IFileService, "readdir">,
  input: RemoteWorkspaceIdentityInput,
  bindWorkspaceIdentity?: (input: RemoteWorkspaceIdentityInput) => Promise<void>,
): Promise<void> {
  input.signal?.throwIfAborted();
  const unavailable = () =>
    Object.assign(
      new Error(
        `Remote workspace directory is missing, is not a directory, or cannot be accessed: ${input.workspacePath}`,
      ),
      { code: REMOTE_WORKSPACE_DIRECTORY_UNAVAILABLE_ERROR_CODE, retryable: false },
    );
  // After the leaf directory revokes the permissions, stat will still succeed, and the identity mapping is also saved outside the directory and cannot be released based on this.
  // Reuse the remote readdir to verify read permissions; keep the trailing /. to let the remote end check the traversal permissions of the target directory at the same time.
  // No path.join is used to normalize out /., and no use of the console's platform path rules or the local file system is used.
  try {
    await readWorkspaceDirectory(fileService, input.workspacePath);
  } catch (error) {
    input.signal?.throwIfAborted();
    // Symbolic link loops also belong to unavailable directories; transparent ELOOP will skip the Host ready notification of Renderer.
    // As a result, other projects from the same Source cannot continue to be restored.
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      ["ENOENT", "ENOTDIR", "EACCES", "EPERM", "ELOOP"].includes(String(error.code))
    ) {
      throw unavailable();
    }
    // Network/protocol errors retain the original semantics and cannot be used to determine that the remote directory has been deleted.
    throw error;
  }
  input.signal?.throwIfAborted();
  await bindWorkspaceIdentity?.(input);
  input.signal?.throwIfAborted();
}
