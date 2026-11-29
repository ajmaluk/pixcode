import { z } from "zod";

// Extension log console (docs/plugins/extension-host.md §16.8). Sole owner of the buffer is Main's supervisor:
// Main pushes appended entries per event loop turn in batches to Window Host, which only forwards them to Renderer;
// snapshots are requested by Window Host from Main (control messages in `control.ts`).

/** Max entries kept in Main's buffer and Renderer's view. */
export const EXTENSION_LOG_BUFFER_LIMIT = 2000;
/** Max UTF-8 bytes per `message` (including truncation marker). Log files still write the full content. */
export const EXTENSION_LOG_MESSAGE_MAX_BYTES = 4096;
export const EXTENSION_LOG_TRUNCATED_MARKER = "…[truncated]";

export const EXTENSION_LOG_LEVELS = ["info", "warn", "error"] as const;
export type ExtensionLogLevel = (typeof EXTENSION_LOG_LEVELS)[number];

export const extensionLogEntrySchema = z.strictObject({
  /** Monotonically increasing from 1 within Main's lifetime. */
  seq: z.number().int().positive(),
  /** Timestamp received by Main (ms). */
  ts: z.number().int().nonnegative(),
  level: z.enum(EXTENSION_LOG_LEVELS),
  /** Extension process generation this line belongs to; supervisor lines use the generation they describe. */
  gen: z.number().int().nonnegative(),
  /** Present only for extension `ctx.log` and uncaught errors attributed to a plugin; omitted on extension-process and supervisor lines. */
  pluginId: z.string().min(1).optional(),
  /** Excludes the `[extension-host] gen=N [pluginId]` prefix from log files. */
  message: z.string(),
});
export type ExtensionLogEntry = z.infer<typeof extensionLogEntrySchema>;

export const getExtensionLogsInputSchema = z.strictObject({
  /** Return only entries after this `seq`; omitted requests the whole buffer. */
  sinceSeq: z.number().int().nonnegative().optional(),
});
export type GetExtensionLogsInput = z.infer<typeof getExtensionLogsInputSchema>;

export const extensionLogsSnapshotSchema = z.strictObject({
  entries: z.array(extensionLogEntrySchema),
  /** Main's latest `seq` (0 when buffer is empty). Receivers treat this as authoritative; evicted entries are not backfilled. */
  lastSeq: z.number().int().nonnegative(),
});
export type ExtensionLogsSnapshot = z.infer<typeof extensionLogsSnapshotSchema>;

function utf8Bytes(codePoint: number): number {
  if (codePoint < 0x80) return 1;
  if (codePoint < 0x800) return 2;
  // Lone surrogates count as U+FFFD (3 bytes).
  if (codePoint < 0x10000) return 3;
  return 4;
}

/** UTF-8 byte length of the truncation marker itself ("…" is 3 bytes). */
const TRUNCATED_MARKER_BYTES = 3 + "[truncated]".length;

/**
 * Truncates by UTF-8 bytes when exceeding `maxBytes` (without splitting characters) and appends the truncation marker; output never exceeds `maxBytes`.
 * Pure function, safe in Renderer: does not use Node's `Buffer`.
 */
export function truncateExtensionLogMessage(
  message: string,
  maxBytes: number = EXTENSION_LOG_MESSAGE_MAX_BYTES,
): string {
  // Each UTF-16 code unit takes at most 3 bytes: skip per-character counting for short messages.
  if (message.length * 3 <= maxBytes) return message;
  const budget = maxBytes - TRUNCATED_MARKER_BYTES;
  let bytes = 0;
  let cut = -1;
  for (let index = 0; index < message.length; ) {
    const codePoint = message.codePointAt(index) ?? 0;
    bytes += utf8Bytes(codePoint);
    // Remember the last index where the marker still fits; truncate here only if the total actually exceeds `maxBytes`.
    if (cut < 0 && bytes > budget) cut = index;
    if (bytes > maxBytes) return `${message.slice(0, cut)}${EXTENSION_LOG_TRUNCATED_MARKER}`;
    index += codePoint > 0xffff ? 2 : 1;
  }
  return message;
}
