import { ensureTelemetryDeviceMid } from "@pixcode/services/node";

export interface EnsureRemoteServerDeviceMidOptions {
  /** Test-only injection; production always uses ensureTelemetryDeviceMid from services. */
  ensureDeviceMid?: () => Promise<string>;
  log: (...args: unknown[]) => void;
}

/**
 * Ensures the host running the remote server has its own deviceMid on startup.
 *
 * Remote workspaces (SSH/WSL/Docker) have no Desktop main process, so nothing previously wrote
 * the device identity file on the remote host, while buildPixCodeSourceHeaders() only reads without generating it.
 * Since 3.12.0 Start Plan entitlements are queried by the remote itself; billing/balance requests were rejected
 * as parameter errors due to missing X-Device-Mid, hiding Start Plan models in remote workspaces.
 * Desktop main handles this locally via ensureDesktopDeviceMidSync; the remote stdio entry takes the same
 * responsibility here, reusing the same file, field, and lock, and sharing the device identity with pixcode-cli on the same host.
 *
 * Failure does not block startup: a missing device ID only omits one header on PixCode endpoint requests
 * (matching pre-fix behavior), and other remote server capabilities do not depend on it; log a warning with the reason without fabricating a device ID.
 */
export async function ensureRemoteServerDeviceMid(
  options: EnsureRemoteServerDeviceMidOptions,
): Promise<string | undefined> {
  const ensureDeviceMid = options.ensureDeviceMid ?? ensureTelemetryDeviceMid;
  try {
    return await ensureDeviceMid();
  } catch (error) {
    options.log(
      "Failed to initialize telemetry deviceMid; PixCode endpoint requests will omit X-Device-Mid:",
      error instanceof Error ? error.message : String(error),
    );
    return undefined;
  }
}
