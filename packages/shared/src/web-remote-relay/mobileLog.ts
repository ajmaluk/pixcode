import { z } from "zod";

/**
 * Mobile phone log channel (remote control app payload):
 * - `mobile-log`: Mobile phone → desktop pushes log fragments in real time, and the desktop stores them by device/session;
 * - `mobile-log-pull-request` / `mobile-log-pull-response`: The desktop actively pulls the local logs of the mobile phone,
 *   The cursor continues pulling in slices, and gzip compression is optional for slices; the desktop is exported to a file.
 * See docs/web-remote-control/mobile-log-channel.md for specifications and line format descriptions.
 * Schema without strict: When the new mobile version has multiple fields, the desktop will ignore them and maintain forward compatibility.
 */
export const WEB_REMOTE_CONTROL_MOBILE_LOG_LIMITS = {
  /** The upper limit of the number of push frames/uncompressed pull shards. */
  maxEventsPerFrame: 100,
  /** The upper limit of the number of decompressed gzip fragments. */
  maxEntriesPerCompressedShard: 2_000,
  /** gzip sharding base64 text cap (still below 1 MiB physical frame with relay shell). */
  maxCompressedShardBase64Chars: 700_000,
  /** The upper limit of bytes after decompression of gzip fragments. */
  maxDecompressedShardBytes: 8 * 1024 * 1024,
  maxNameLength: 200,
  maxTagLength: 100,
  maxMessageLength: 4_000,
  maxCursorLength: 256,
  maxKeywordLength: 200,
  maxPullEntries: 1_000_000,
} as const;

const limits = WEB_REMOTE_CONTROL_MOBILE_LOG_LIMITS;

export const webRemoteControlMobileLogLevelSchema = z.enum(["debug", "info", "warn", "error"]);
export type WebRemoteControlMobileLogLevel = z.infer<typeof webRemoteControlMobileLogLevelSchema>;

/** Single log: push frames and pull shards share the same schema. */
export const webRemoteControlMobileLogEntrySchema = z.object({
  /** Mobile phone side event time (epoch milliseconds). */
  ts: z.number().int().positive(),
  level: webRemoteControlMobileLogLevelSchema,
  /** Structured event name (optional). */
  name: z.string().max(limits.maxNameLength).optional(),
  /** Log tag / module name (optional). */
  tag: z.string().max(limits.maxTagLength).optional(),
  /** Log text; truncated to the upper limit on the mobile phone side, single line is not required. */
  message: z.string().max(limits.maxMessageLength).optional(),
});
export type WebRemoteControlMobileLogEntry = z.infer<typeof webRemoteControlMobileLogEntrySchema>;

/** The mobile phone self-reports its identity: the desktop uses it to divide directories/files; by default, the device information in mobile-view-state is returned. */
export const webRemoteControlMobileLogDeviceSchema = z.object({
  /** Stable device identifiers (such as installation IDs) are only used as directory names, and the desktop will do file name security. */
  id: z.string().min(1).max(128),
  name: z.string().max(128).optional(),
  platform: z.string().max(32).optional(),
  appVersion: z.string().max(64).optional(),
});
export type WebRemoteControlMobileLogDevice = z.infer<typeof webRemoteControlMobileLogDeviceSchema>;

export const webRemoteControlMobileLogPayloadSchema = z.object({
  pixcode_type: z.literal("mobile-log"),
  events: z.array(webRemoteControlMobileLogEntrySchema).min(1).max(limits.maxEventsPerFrame),
  device: webRemoteControlMobileLogDeviceSchema.optional(),
  /** Mobile process/startup session ID; logs of the same session fall into the same set of files. */
  sessionId: z.string().min(1).max(128).optional(),
});
export type WebRemoteControlMobileLogPayload = z.infer<
  typeof webRemoteControlMobileLogPayloadSchema
>;

export const WEB_REMOTE_CONTROL_MOBILE_LOG_PULL_ENCODINGS = ["gzip"] as const;
export type WebRemoteControlMobileLogPullEncoding =
  (typeof WEB_REMOTE_CONTROL_MOBILE_LOG_PULL_ENCODINGS)[number];

export const webRemoteControlMobileLogPullRequestPayloadSchema = z.object({
  pixcode_type: z.literal("mobile-log-pull-request"),
  requestId: z.string().min(1).max(128),
  /** Event time window (epoch milliseconds, closed interval), no limit by default. */
  sinceTs: z.number().int().positive().optional(),
  untilTs: z.number().int().positive().optional(),
  /** Lower level limit: debug < info < warn < error, default is all. */
  minLevel: webRemoteControlMobileLogLevelSchema.optional(),
  /** Case-insensitive substring filtering for name/tag/message. */
  keyword: z.string().max(limits.maxKeywordLength).optional(),
  /** The number of safety valves; when it exceeds the limit, the new one is discarded and the old one is marked truncated in the response. */
  maxEntries: z.number().int().min(1).max(limits.maxPullEntries).optional(),
  /** The continued cursor (opaque) is not included in the first film. */
  cursor: z.string().min(1).max(limits.maxCursorLength).optional(),
  /** A fragmented compression format that can be decoded by the desktop; mobile phones can ignore it and return uncompressed fragments. */
  acceptEncodings: z.array(z.enum(WEB_REMOTE_CONTROL_MOBILE_LOG_PULL_ENCODINGS)).max(4).optional(),
});
export type WebRemoteControlMobileLogPullRequestPayload = z.infer<
  typeof webRemoteControlMobileLogPullRequestPayloadSchema
>;

const pullShardMetaShape = {
  pixcode_type: z.literal("mobile-log-pull-response"),
  requestId: z.string().min(1).max(128),
  success: z.literal(true),
  /** The total number of matches after filtering and before truncation. */
  totalMatched: z.number().int().nonnegative(),
  /** The cumulative number of returned items including this film. */
  returnedCount: z.number().int().nonnegative(),
  hasMore: z.boolean(),
  /** Required when hasMore=true, the desktop will be brought back as it is. */
  cursor: z.string().min(1).max(limits.maxCursorLength).optional(),
  truncated: z.boolean().optional(),
  /** The log source covered this time (free string, such as "memory-ring", "log-files"). */
  sources: z.array(z.string().min(1).max(64)).max(8),
} as const;

/** Successful shard A: plaintext entries (≤100). */
export const webRemoteControlMobileLogPullPlainShardSchema = z.object({
  ...pullShardMetaShape,
  entries: z.array(webRemoteControlMobileLogEntrySchema).max(limits.maxEventsPerFrame),
});

/** Successful fragmentation B: gzip(UTF-8 JSON array<entry>) followed by base64; only allowed if the request declares acceptEncodings containing gzip. */
export const webRemoteControlMobileLogPullCompressedShardSchema = z.object({
  ...pullShardMetaShape,
  encoding: z.literal("gzip"),
  data: z.string().min(1).max(limits.maxCompressedShardBase64Chars),
  /** The number of files after decompression of this film (used for verification on the desktop). */
  entryCount: z.number().int().nonnegative().max(limits.maxEntriesPerCompressedShard),
});

/** JSON array decompressed by gzip fragments (for verification after desktop decoding). */
export const webRemoteControlMobileLogCompressedEntriesSchema = z
  .array(webRemoteControlMobileLogEntrySchema)
  .max(limits.maxEntriesPerCompressedShard);

export const webRemoteControlMobileLogPullFailureSchema = z.object({
  pixcode_type: z.literal("mobile-log-pull-response"),
  requestId: z.string().min(1).max(128),
  success: z.literal(false),
  /** Machine-readable reasons: unsupported-action (not supported) / busy / unexpected-error, etc. */
  reason: z.string().max(64).optional(),
  error: z.string().max(2_000),
});

export type WebRemoteControlMobileLogPullPlainShard = z.infer<
  typeof webRemoteControlMobileLogPullPlainShardSchema
>;
export type WebRemoteControlMobileLogPullCompressedShard = z.infer<
  typeof webRemoteControlMobileLogPullCompressedShardSchema
>;
export type WebRemoteControlMobileLogPullResponsePayload =
  | WebRemoteControlMobileLogPullPlainShard
  | WebRemoteControlMobileLogPullCompressedShard
  | z.infer<typeof webRemoteControlMobileLogPullFailureSchema>;

/** Enter the schema of the app payload total union (sequence: compressed fragments before plain text to avoid being swallowed by loose objects). */
export const webRemoteControlMobileLogAppPayloadSchemas = [
  webRemoteControlMobileLogPayloadSchema,
  webRemoteControlMobileLogPullRequestPayloadSchema,
  webRemoteControlMobileLogPullCompressedShardSchema,
  webRemoteControlMobileLogPullPlainShardSchema,
  webRemoteControlMobileLogPullFailureSchema,
] as const;

export type WebRemoteControlMobileLogAppPayload =
  | WebRemoteControlMobileLogPayload
  | WebRemoteControlMobileLogPullRequestPayload
  | WebRemoteControlMobileLogPullResponsePayload;
