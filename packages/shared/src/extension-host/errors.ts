// Extension error codes (docs/plugins/extension-host.md §7.1). Always branch on `code`, never on error message text.

export const EXTENSION_ERROR_CODES = [
  "not-declared",
  "invalid-input",
  "disposed",
  "host-unavailable",
  "internal",
  // P3 (§17.3): capabilities and session facade requiring authorization.
  /** Manifest declares the tier, but the user has not granted it yet (or permissions expanded on plugin update and await re-confirmation). */
  "not-granted",
  /** Manifest-declared protocol version mismatches the host (§17.6). */
  "incompatible",
  /** Target is outside the authorized scope (session-control forbidden). */
  "forbidden",
  /** Target or host capability is temporarily unavailable (session-control unavailable). */
  "unavailable",
  /** Conflicts with the owner's current state (session-control conflict). */
  "conflict",
  /** Call was cancelled (aborted on generation change, disconnect, or authorization revocation). */
  "cancelled",
  /** Limit exceeded (e.g. concurrent in-flight waits). */
  "limit-exceeded",
] as const;
export type ExtensionErrorCode = (typeof EXTENSION_ERROR_CODES)[number];

export class ExtensionError extends Error {
  readonly code: ExtensionErrorCode;

  constructor(code: ExtensionErrorCode, message: string) {
    super(message);
    this.name = "ExtensionError";
    this.code = code;
  }
}

/** Class instance is lost across RPC, leaving only `name` and `code` (@pixcode/rpc forwards `code`). Check by fields. */
export function isExtensionError(
  error: unknown,
): error is { code: ExtensionErrorCode; message: string } {
  if (!error || typeof error !== "object") return false;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" && (EXTENSION_ERROR_CODES as readonly string[]).includes(code);
}
