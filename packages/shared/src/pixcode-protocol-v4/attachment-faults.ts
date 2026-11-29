// Structured error codes for attachment reading/detection (classification basis for share preflight and release).
//
// Share preflight used `error.message` to distinguish "attachment does not exist/is not authorized/other".
// Once the RPC layer wraps, localizes or replaces the message (for example, a ZodError is thrown if the schema validation fails), the classification becomes invalid immediately.
// And downgrade the deterministic problem to a deferred. Warehouse discipline (AGENTS.md "Do not rely on error text to make process judgments")
// Stable error codes are required, and this module is the single source of the contract.
//
// Transmission path: Error thrown by CLI side has `code` field, `toProtocolError` will convert string code
// Transparently transmitted to JSON-RPC `error.data.code`; the client uses readPixCodeAttachmentFaultCode when reading back.

export const PIXCODE_ATTACHMENT_FAULT_CODES = {
  /** The host does not implement stat capability. */
  statUnsupported: "fault.attachment.statUnsupported",
  /** host does not implement read capabilities. */
  readUnsupported: "fault.attachment.readUnsupported",
  /** The path pointed to by ref exists but is not an ordinary file. */
  statNotFile: "fault.attachment.statNotFile",
  /** The target row/ref of share stat is not in the current session projection, and authorization is denied. */
  shareStatNotAuthorized: "fault.attachment.shareStatNotAuthorized",
  /** The target line/ref of share read is not in the current session projection, and authorization is denied. */
  shareReadNotAuthorized: "fault.attachment.shareReadNotAuthorized",
  /** The connection where share stat is located is not trusted. */
  shareStatConnectionUntrusted: "fault.attachment.shareStatConnectionUntrusted",
  /** The connection where share read is located is not trusted. */
  shareReadConnectionUntrusted: "fault.attachment.shareReadConnectionUntrusted",
  /** The attachment has disappeared from disk (deterministic missing such as ENOENT). */
  shareStatNotFound: "fault.attachment.shareStatNotFound",
  /** The actual size of the attachment exceeds the upper limit that the stat protocol can express. */
  shareStatTooLarge: "fault.attachment.shareStatTooLarge",
  /** The number of bytes in the attachment exceeds the upper limit of the preview/read channel and cannot be moved. */
  previewTooLarge: "fault.attachment.previewTooLarge",
  /** The read result is not a previewable media type. */
  previewNotMedia: "fault.attachment.previewNotMedia",
} as const;

export type PixCodeAttachmentFaultCode =
  (typeof PIXCODE_ATTACHMENT_FAULT_CODES)[keyof typeof PIXCODE_ATTACHMENT_FAULT_CODES];

const KNOWN_FAULT_CODES = new Set<string>(Object.values(PIXCODE_ATTACHMENT_FAULT_CODES));

export function isPixCodeAttachmentFaultCode(value: unknown): value is PixCodeAttachmentFaultCode {
  return typeof value === "string" && KNOWN_FAULT_CODES.has(value);
}

/**
 * Attachment error with stable error code. `code` is a string, `toProtocolError` will put it in
 * JSON-RPC `error.data.code`, so the same process and cross-process can be classified by code.
 */
export class PixCodeAttachmentFaultError extends Error {
  readonly code: PixCodeAttachmentFaultCode;

  constructor(code: PixCodeAttachmentFaultCode, options?: { cause?: unknown; message?: string }) {
    // By default, message is the fault code itself, and text matching on older versions of clients can still hit.
    super(
      options?.message ?? code,
      options?.cause === undefined ? undefined : { cause: options.cause },
    );
    this.name = "PixCodeAttachmentFaultError";
    this.code = code;
  }
}

/**
 * Read the attachment fault code from any error:
 * - PixCodeAttachmentFaultError / Error with code thrown by the same process;
 * - `error.data.code` returned across JSON-RPC;
 * - Compatibility fallback when older versions of the CLI had only message text (see note below).
 */
export function readPixCodeAttachmentFaultCode(
  error: unknown,
): PixCodeAttachmentFaultCode | undefined {
  if (!error || typeof error !== "object") return undefined;
  const candidate = error as { code?: unknown; data?: unknown };
  if (isPixCodeAttachmentFaultCode(candidate.code)) return candidate.code;
  if (candidate.data && typeof candidate.data === "object") {
    const data = candidate.data as { code?: unknown };
    if (isPixCodeAttachmentFaultCode(data.code)) return data.code;
  }
  // Back-end compatibility: The desktop may connect to the old pixcode-cli that does not yet have structured code. Only in the message "whole equals"
  // When a certain fault code is hit, no fuzzy matching is performed to avoid misjudgment of any packaged text as a definite classification.
  if (error instanceof Error && isPixCodeAttachmentFaultCode(error.message)) return error.message;
  return undefined;
}
