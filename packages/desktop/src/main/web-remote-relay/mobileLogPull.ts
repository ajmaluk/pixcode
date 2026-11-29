// Session arrangement for desktop to actively pull mobile logs (mobile-log-pull-request/response):
// One pull = multiple shard requests with the same requestId; after each shard response arrives, it is first handed over to onShard for placement.
// The next piece is issued only after the disk download is completed (natural back pressure, the desktop does not store all logs in memory).
// When the phone does not support it: return app-error(requestId, unsupported-action) or success:false(reason=unsupported-action)
// Fails immediately; does not respond at all (the old version ignores unknown messages) and is caught by a single-chip timeout.
// This module does not rely on the internal structure of the manager: the sending function and owner are injected by the caller to facilitate single testing.

import { randomUUID } from "node:crypto";
import { gunzip } from "node:zlib";
import { promisify } from "node:util";
import {
  WEB_REMOTE_CONTROL_MOBILE_LOG_LIMITS,
  webRemoteControlMobileLogCompressedEntriesSchema,
  type WebRemoteControlAppErrorPayload,
  type WebRemoteControlMobileLogEntry,
  type WebRemoteControlMobileLogLevel,
  type WebRemoteControlMobileLogPullRequestPayload,
  type WebRemoteControlMobileLogPullResponsePayload,
} from "@pixcode/shared";

const gunzipAsync = promisify(gunzip);

/** Single-chip response timeout: the mobile phone reads local files + compresses, leaving enough margin. */
export const MOBILE_LOG_PULL_SHARD_TIMEOUT_MS = 30_000;
/** The maximum number of shards fetched in a single time (to prevent the infinite loop of the mobile cursor). */
export const MOBILE_LOG_PULL_MAX_SHARDS = 5_000;

export interface MobileLogPullQuery {
  sinceTs?: number;
  untilTs?: number;
  minLevel?: WebRemoteControlMobileLogLevel;
  keyword?: string;
  maxEntries?: number;
}

export interface MobileLogPullShard {
  entries: WebRemoteControlMobileLogEntry[];
  sources: string[];
  compressed: boolean;
}

export interface MobileLogPullSummary {
  requestId: string;
  entryCount: number;
  totalMatched: number;
  shardCount: number;
  compressedShardCount: number;
  truncated: boolean;
  sources: string[];
}

export type MobileLogPullErrorCode =
  | "not-paired"
  | "busy"
  | "unsupported"
  | "timeout"
  | "disconnected"
  | "mobile-error"
  | "invalid-shard";

export class MobileLogPullError extends Error {
  constructor(
    readonly code: MobileLogPullErrorCode,
    message: string,
    /** The number of items that have been placed before failure (the exporter decides whether to retain some files based on this). */
    readonly entryCount = 0,
  ) {
    super(message);
    this.name = "MobileLogPullError";
  }
}

/** Gzip fragment decoding: base64 → gunzip (limit decompression bytes) → JSON array → schema verification one by one. */
export async function decodeCompressedMobileLogShard(
  data: string,
  expectedCount: number,
): Promise<WebRemoteControlMobileLogEntry[]> {
  const raw = await gunzipAsync(Buffer.from(data, "base64"), {
    maxOutputLength: WEB_REMOTE_CONTROL_MOBILE_LOG_LIMITS.maxDecompressedShardBytes,
  });
  const parsed = webRemoteControlMobileLogCompressedEntriesSchema.safeParse(
    JSON.parse(raw.toString("utf8")),
  );
  if (!parsed.success) throw new Error("compressed shard entries failed schema validation");
  if (parsed.data.length !== expectedCount) {
    throw new Error(
      `compressed shard entryCount mismatch: declared ${expectedCount}, got ${parsed.data.length}`,
    );
  }
  return parsed.data;
}

interface PullSession {
  owner: object;
  requestId: string;
  baseRequest: Omit<WebRemoteControlMobileLogPullRequestPayload, "cursor">;
  send: (payload: WebRemoteControlMobileLogPullRequestPayload) => void;
  onShard: (shard: MobileLogPullShard) => Promise<void>;
  resolve: (summary: MobileLogPullSummary) => void;
  reject: (error: MobileLogPullError) => void;
  timer?: ReturnType<typeof setTimeout>;
  /** true = The previous piece is being processed (decompression/disk downloading), and responses with the same requestId that arrive during this period are considered to be discarded repeatedly. */
  processing: boolean;
  entryCount: number;
  shardCount: number;
  compressedShardCount: number;
  truncated: boolean;
  sources: string[];
}

export interface MobileLogPullCoordinatorOptions {
  shardTimeoutMs?: number;
  maxShards?: number;
  createRequestId?: () => string;
}

export function createMobileLogPullCoordinator(options: MobileLogPullCoordinatorOptions = {}) {
  const shardTimeoutMs = options.shardTimeoutMs ?? MOBILE_LOG_PULL_SHARD_TIMEOUT_MS;
  const maxShards = options.maxShards ?? MOBILE_LOG_PULL_MAX_SHARDS;
  const createRequestId = options.createRequestId ?? (() => `mobile-log-pull-${randomUUID()}`);
  const sessions = new Map<string, PullSession>();

  function finish(
    session: PullSession,
    outcome: { error: MobileLogPullError } | { totalMatched: number },
  ): void {
    if (sessions.get(session.requestId) !== session) return;
    clearTimeout(session.timer);
    sessions.delete(session.requestId);
    if ("error" in outcome) {
      session.reject(
        new MobileLogPullError(outcome.error.code, outcome.error.message, session.entryCount),
      );
      return;
    }
    session.resolve({
      requestId: session.requestId,
      entryCount: session.entryCount,
      totalMatched: outcome.totalMatched,
      shardCount: session.shardCount,
      compressedShardCount: session.compressedShardCount,
      truncated: session.truncated,
      sources: session.sources,
    });
  }

  function fail(session: PullSession, code: MobileLogPullErrorCode, message: string): void {
    finish(session, { error: new MobileLogPullError(code, message) });
  }

  function sendShardRequest(session: PullSession, cursor?: string): void {
    clearTimeout(session.timer);
    session.timer = setTimeout(() => {
      fail(
        session,
        "timeout",
        `mobile did not answer within ${Math.round(shardTimeoutMs / 1000)}s`,
      );
    }, shardTimeoutMs);
    session.send(
      cursor === undefined ? { ...session.baseRequest } : { ...session.baseRequest, cursor },
    );
  }

  async function processShard(
    session: PullSession,
    payload: Extract<WebRemoteControlMobileLogPullResponsePayload, { success: true }>,
  ): Promise<void> {
    let entries: WebRemoteControlMobileLogEntry[];
    const compressed = "encoding" in payload;
    try {
      entries = compressed
        ? await decodeCompressedMobileLogShard(payload.data, payload.entryCount)
        : payload.entries;
    } catch (error) {
      fail(session, "invalid-shard", error instanceof Error ? error.message : String(error));
      return;
    }
    if (sessions.get(session.requestId) !== session) return;
    session.shardCount += 1;
    if (compressed) session.compressedShardCount += 1;
    session.sources = payload.sources;
    if (payload.truncated) session.truncated = true;
    try {
      await session.onShard({ entries, sources: payload.sources, compressed });
    } catch (error) {
      fail(
        session,
        "invalid-shard",
        `write shard failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return;
    }
    session.entryCount += entries.length;
    if (sessions.get(session.requestId) !== session) return;
    session.processing = false;
    if (payload.hasMore && payload.cursor !== undefined) {
      if (session.shardCount >= maxShards) {
        // Defense: The mobile cursor stops here when it does not converge, and the result is truncated instead of being continued indefinitely.
        session.truncated = true;
        finish(session, { totalMatched: payload.totalMatched });
        return;
      }
      sendShardRequest(session, payload.cursor);
      return;
    }
    finish(session, { totalMatched: payload.totalMatched });
  }

  return {
    /** Initiate a pull; only one pull session is allowed for the same owner at the same time. */
    start(input: {
      owner: object;
      query: MobileLogPullQuery;
      send: (payload: WebRemoteControlMobileLogPullRequestPayload) => void;
      onShard: (shard: MobileLogPullShard) => Promise<void>;
    }): Promise<MobileLogPullSummary> {
      for (const session of sessions.values()) {
        if (session.owner === input.owner) {
          return Promise.reject(
            new MobileLogPullError("busy", "a mobile log pull is already running"),
          );
        }
      }
      const requestId = createRequestId();
      const { query } = input;
      return new Promise<MobileLogPullSummary>((resolve, reject) => {
        const session: PullSession = {
          owner: input.owner,
          requestId,
          baseRequest: {
            pixcode_type: "mobile-log-pull-request",
            requestId,
            ...(query.sinceTs !== undefined ? { sinceTs: query.sinceTs } : {}),
            ...(query.untilTs !== undefined ? { untilTs: query.untilTs } : {}),
            ...(query.minLevel !== undefined ? { minLevel: query.minLevel } : {}),
            ...(query.keyword !== undefined ? { keyword: query.keyword } : {}),
            ...(query.maxEntries !== undefined ? { maxEntries: query.maxEntries } : {}),
            acceptEncodings: ["gzip"],
          },
          send: input.send,
          onShard: input.onShard,
          resolve,
          reject,
          processing: false,
          entryCount: 0,
          shardCount: 0,
          compressedShardCount: 0,
          truncated: false,
          sources: [],
        };
        sessions.set(requestId, session);
        sendShardRequest(session);
      });
    },

    /** Handle mobile phone response; return whether it is a pull in transit. */
    handleResponse(payload: WebRemoteControlMobileLogPullResponsePayload): boolean {
      const session = sessions.get(payload.requestId);
      if (!session) return false; // Late shards after timeout/cancellation: discarded.
      if (session.processing) return true; // Duplicate response: discard without disturbing the fragmentation order.
      clearTimeout(session.timer);
      if (!payload.success) {
        fail(
          session,
          payload.reason === "unsupported-action" ? "unsupported" : "mobile-error",
          payload.error,
        );
        return true;
      }
      session.processing = true;
      void processShard(session, payload);
      return true;
    },

    /** The mobile phone returns app-error for the pull request (if it does not recognize the unsupported-action of the message); returns whether to consume. */
    handleAppError(payload: WebRemoteControlAppErrorPayload): boolean {
      const session = payload.requestId ? sessions.get(payload.requestId) : undefined;
      if (!session) return false;
      fail(
        session,
        payload.reason === "unsupported-action" ? "unsupported" : "mobile-error",
        payload.error,
      );
      return true;
    },

    /** Terminate in-fetch for this owner when connection stops/fails. */
    cancelOwner(owner: object, message: string): void {
      for (const session of sessions.values()) {
        if (session.owner === owner) {
          fail(session, "disconnected", message);
        }
      }
    },
  };
}

export type MobileLogPullCoordinator = ReturnType<typeof createMobileLogPullCoordinator>;
