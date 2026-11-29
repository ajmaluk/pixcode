import { gzipSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import type { WebRemoteControlMobileLogPullRequestPayload } from "@pixcode/shared";
import {
  createMobileLogPullCoordinator,
  decodeCompressedMobileLogShard,
  type MobileLogPullShard,
} from "#src/main/web-remote-relay/index.js";

function gzipEntries(entries: unknown[]): string {
  return gzipSync(Buffer.from(JSON.stringify(entries), "utf8")).toString("base64");
}

function setup(options?: Parameters<typeof createMobileLogPullCoordinator>[0]) {
  let counter = 0;
  const coordinator = createMobileLogPullCoordinator({
    createRequestId: () => `req-${++counter}`,
    ...options,
  });
  const sent: WebRemoteControlMobileLogPullRequestPayload[] = [];
  const shards: MobileLogPullShard[] = [];
  const owner = {};
  const start = (query = {}) =>
    coordinator.start({
      owner,
      query,
      send: (payload) => sent.push(payload),
      onShard: async (shard) => {
        shards.push(shard);
      },
    });
  return { coordinator, sent, shards, owner, start };
}

const meta = {
  pixcode_type: "mobile-log-pull-response" as const,
  success: true as const,
  sources: ["log-files"],
};

describe("mobile log pull coordinator", () => {
  it("Mix plaintext and gzip fragmentation, continue pulling and summarizing by cursor", async () => {
    const { coordinator, sent, shards, start } = setup();
    const pull = start({ keyword: "rc" });
    expect(sent[0]).toEqual({
      pixcode_type: "mobile-log-pull-request",
      requestId: "req-1",
      keyword: "rc",
      acceptEncodings: ["gzip"],
    });
    coordinator.handleResponse({
      ...meta,
      requestId: "req-1",
      totalMatched: 3,
      returnedCount: 2,
      hasMore: true,
      cursor: "c1",
      encoding: "gzip",
      entryCount: 2,
      data: gzipEntries([
        { ts: 1, level: "info" },
        { ts: 2, level: "warn" },
      ]),
    });
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).toMatchObject({ requestId: "req-1", cursor: "c1" });
    coordinator.handleResponse({
      ...meta,
      requestId: "req-1",
      totalMatched: 3,
      returnedCount: 3,
      hasMore: false,
      truncated: true,
      entries: [{ ts: 3, level: "error" }],
    });
    await expect(pull).resolves.toEqual({
      requestId: "req-1",
      entryCount: 3,
      totalMatched: 3,
      shardCount: 2,
      compressedShardCount: 1,
      truncated: true,
      sources: ["log-files"],
    });
    expect(shards.map((shard) => shard.compressed)).toEqual([true, false]);
  });

  it("success:false + reason=unsupported-action is mapped to unsupported, other reasons are mobile-error", async () => {
    const first = setup();
    const unsupported = first.start();
    first.coordinator.handleResponse({
      pixcode_type: "mobile-log-pull-response",
      requestId: "req-1",
      success: false,
      reason: "unsupported-action",
      error: "no",
    });
    await expect(unsupported).rejects.toMatchObject({ code: "unsupported" });

    const second = setup();
    const busy = second.start();
    second.coordinator.handleResponse({
      pixcode_type: "mobile-log-pull-response",
      requestId: "req-1",
      success: false,
      reason: "busy",
      error: "busy",
    });
    await expect(busy).rejects.toMatchObject({ code: "mobile-error" });
  });

  it("app-error is claimed by requestId; irrelevant app-error is not consumed.", async () => {
    const { coordinator, start } = setup();
    const pull = start();
    expect(
      coordinator.handleAppError({ pixcode_type: "app-error", reason: "unknown", error: "x" }),
    ).toBe(false);
    expect(
      coordinator.handleAppError({
        pixcode_type: "app-error",
        requestId: "req-1",
        reason: "unsupported-action",
        error: "unknown",
      }),
    ).toBe(true);
    await expect(pull).rejects.toMatchObject({ code: "unsupported", entryCount: 0 });
  });

  it("A single slice fails due to timeout, and late fragments are discarded.", async () => {
    vi.useFakeTimers();
    try {
      const { coordinator, start } = setup({ shardTimeoutMs: 1_000 });
      const pull = start();
      const assertion = expect(pull).rejects.toMatchObject({ code: "timeout" });
      await vi.advanceTimersByTimeAsync(1_001);
      await assertion;
      expect(
        coordinator.handleResponse({
          ...meta,
          requestId: "req-1",
          totalMatched: 0,
          returnedCount: 0,
          hasMore: false,
          entries: [],
        }),
      ).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("Concurrent pulls by the same owner return busy; cancelOwner sets pull failure in transit to disconnected", async () => {
    const { coordinator, owner, start } = setup();
    const pull = start();
    await expect(start()).rejects.toMatchObject({ code: "busy" });
    coordinator.cancelOwner(owner, "stopped");
    await expect(pull).rejects.toMatchObject({ code: "disconnected" });
  });

  it("Duplicate fragments received during processing are discarded and will not be placed repeatedly.", async () => {
    const { coordinator, shards, start } = setup();
    const pull = start();
    const response = {
      ...meta,
      requestId: "req-1",
      totalMatched: 1,
      returnedCount: 1,
      hasMore: false,
      entries: [{ ts: 1, level: "info" as const }],
    };
    coordinator.handleResponse(response);
    coordinator.handleResponse(response);
    await expect(pull).resolves.toMatchObject({ entryCount: 1, shardCount: 1 });
    expect(shards).toHaveLength(1);
  });

  it("When the gzip shard entryCount does not match or the content is illegal, the failure is invalid-shard.", async () => {
    const { coordinator, start } = setup();
    const pull = start();
    coordinator.handleResponse({
      ...meta,
      requestId: "req-1",
      totalMatched: 1,
      returnedCount: 1,
      hasMore: false,
      encoding: "gzip",
      entryCount: 5,
      data: gzipEntries([{ ts: 1, level: "info" }]),
    });
    await expect(pull).rejects.toMatchObject({ code: "invalid-shard" });
    await expect(decodeCompressedMobileLogShard(gzipEntries([{ ts: 1 }]), 1)).rejects.toThrow(
      "schema",
    );
    await expect(decodeCompressedMobileLogShard("bm90LWd6aXA=", 0)).rejects.toThrow();
  });

  it("When the maximum number of shards is exceeded, stop pulling and mark truncation", async () => {
    const { coordinator, sent, start } = setup({ maxShards: 1 });
    const pull = start();
    coordinator.handleResponse({
      ...meta,
      requestId: "req-1",
      totalMatched: 10,
      returnedCount: 1,
      hasMore: true,
      cursor: "c1",
      entries: [{ ts: 1, level: "info" }],
    });
    await expect(pull).resolves.toMatchObject({ truncated: true, shardCount: 1 });
    expect(sent).toHaveLength(1);
  });
});
