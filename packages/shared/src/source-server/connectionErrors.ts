import { sanitizeRemoteConnectionLog } from "./connectionLog.js";
import { isPublicPixCodeErrorCode, type PublicPixCodeErrorCode } from "./errorCodes.js";

export interface RemoteConnectionFailure {
  code: PublicPixCodeErrorCode;
  message: string;
  retryable?: boolean;
}

const systemCodes: Record<string, PublicPixCodeErrorCode> = {
  ECONNREFUSED: "remote-host-unreachable",
  EHOSTUNREACH: "remote-host-unreachable",
  ENETUNREACH: "remote-host-unreachable",
  // Bug cause: automatic recovery after online disconnect throws ECONNRESET via lazy connection probe;
  // when missing from the code table, it was rewritten by the probe's phase fallback to remote-preflight-failed,
  // causing UI to falsely report "device environment does not meet installation requirements".
  ECONNRESET: "remote-host-unreachable",
  ETIMEDOUT: "remote-connection-timeout",
  ENOTFOUND: "remote-host-not-found",
  EAI_AGAIN: "remote-host-not-found",
  ENOSPC: "remote-space-insufficient",
  EACCES: "remote-permission-denied",
  EPERM: "remote-permission-denied",
  ABORT_ERR: "remote-connection-canceled",
  ERR_SSH_HOST_KEY_MISMATCH: "remote-host-key-changed",
};
const phaseCodes: Record<string, PublicPixCodeErrorCode> = {
  download: "remote-download-failed",
  upload: "remote-upload-failed",
  preflight: "remote-preflight-failed",
  extract: "remote-install-failed",
  "verify-archive": "remote-install-failed",
  verify: "remote-install-failed",
  restart: "remote-install-failed",
  install: "remote-install-failed",
};

/** Empty AggregateError previously generated an empty response, causing the UI to wait forever after being dropped by the Main schema. */
export function normalizeRemoteConnectionError(
  error: unknown,
  phase?: string,
): RemoteConnectionFailure {
  const seen = new Set<unknown>();
  function visit(value: unknown, applyPhaseFallback = false): RemoteConnectionFailure {
    if (seen.has(value))
      return { code: "remote-connection-unknown", message: "Remote connection failed" };
    seen.add(value);
    const record = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
    const message =
      typeof record.message === "string"
        ? record.message.trim()
        : typeof value === "string"
          ? value.trim()
          : "";
    const rawCode = typeof record.code === "string" ? record.code : "";
    const explicitCode = isPublicPixCodeErrorCode(rawCode) ? rawCode : undefined;
    // Domain reasons confirmed by the adapter take precedence over text guessing on cause; stage wrapping still looks for more specific inner reasons.
    if (
      explicitCode &&
      explicitCode !== "remote-connection-unknown" &&
      !Object.values(phaseCodes).includes(explicitCode)
    ) {
      return {
        code: explicitCode,
        message: sanitizeRemoteConnectionLog(message) || "Remote connection failed",
        ...(typeof record.retryable === "boolean" ? { retryable: record.retryable } : {}),
      };
    }
    for (const child of [
      ...(Array.isArray(record.errors) ? record.errors : []),
      record.cause,
      record.error,
    ]) {
      if (child === undefined) continue;
      const nested = visit(child);
      if (nested.code !== "remote-connection-unknown")
        return { ...nested, message: sanitizeRemoteConnectionLog(message) || nested.message };
    }
    let code = explicitCode ?? systemCodes[rawCode];
    if (!code && record.name === "AbortError") code = "remote-connection-canceled";
    // The zh-CN alternative matches localized SSH failure messages returned by some servers.
    if (
      !code &&
      /all configured authentication methods failed|authentication failed|SSH\s*认证失败/iu.test(
        message,
      )
    )
      code = "remote-authentication-failed";
    if (
      !code &&
      /\b(?:ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|ECONNRESET)\b|connection refused|no route to host/i.test(
        message,
      )
    )
      code = "remote-host-unreachable";
    if (!code && /\bETIMEDOUT\b|timed? out|timeout/i.test(message))
      code = "remote-connection-timeout";
    if (!code && /\b(?:ENOTFOUND|EAI_AGAIN)\b|could not resolve hostname/i.test(message))
      code = "remote-host-not-found";
    if (!code && /no space left on device|\bENOSPC\b/i.test(message))
      code = "remote-space-insufficient";
    if (!code && /permission denied|read-only file system/i.test(message))
      code = "remote-permission-denied";
    // Only accept explicit SSH host key verification failures; do not guess identity changes from generic handshake/authentication failures.
    // ssh2's hostVerifier rejection is reported as "Host denied (verification failed)"; the SSH backend normally
    // attaches a richer error with an explicit code, so this is only a fail-closed fallback.
    if (
      !code &&
      /REMOTE HOST IDENTIFICATION HAS CHANGED|host key verification failed|host denied \(verification failed\)/i.test(
        message,
      )
    )
      code = "remote-host-key-changed";
    return {
      code:
        code ??
        (message && applyPhaseFallback && phase ? phaseCodes[phase] : undefined) ??
        "remote-connection-unknown",
      message: sanitizeRemoteConnectionLog(message) || "Remote connection failed",
      ...(typeof record.retryable === "boolean" ? { retryable: record.retryable } : {}),
    };
  }
  // Unrecognized inner cause is not a stage-failure fact and must not prematurely override outer confirmed domain codes such as auth.
  return visit(error, true);
}
