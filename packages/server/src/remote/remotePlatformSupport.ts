import type { PublicPixCodeErrorCode } from "@pixcode/shared";
import type { RemoteEnvironment } from "@pixcode/server/remote/backend.js";

export const WINDOWS_NATIVE_REMOTE_UNSUPPORTED_MESSAGE =
  "Remote mode currently supports POSIX shell environments only; native Windows remote hosts are not supported yet";

/**
 * Error thrown when the remote platform is unsupported, carrying a public code so the UI shows a specific reason
 * instead of a generic environment check or download failure.
 */
export function createUnsupportedRemotePlatformError(message: string): Error {
  return Object.assign(new Error(message), {
    code: "remote-platform-unsupported" satisfies PublicPixCodeErrorCode,
  });
}

export function assertSupportedRemoteEnvironment(env: RemoteEnvironment): void {
  if (env.platform !== "win32") {
    return;
  }

  // Centralize the capability boundary before deploy/connect instead of hardcoding Windows rejections separately;
  // current remote backends and launch commands still rely on POSIX shell until Windows shell strategy is wired.
  throw createUnsupportedRemotePlatformError(WINDOWS_NATIVE_REMOTE_UNSUPPORTED_MESSAGE);
}
