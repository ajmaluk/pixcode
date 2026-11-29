import { pixcodeProcessResourceSampleSchema } from "@pixcode/shared";
import { describe, expect, it, vi } from "vitest";
import {
  PIXCODE_PROCESS_RESOURCE_SAMPLE_INTERVAL_MS,
  createPixCodeProcessResourceSampler,
  type ProcessMemoryUsageSnapshot,
} from "../src/process-resource-sampler.js";

const memoryUsage: ProcessMemoryUsageSnapshot = {
  rss: 64 * 1024 * 1024,
  heapTotal: 32 * 1024 * 1024,
  heapUsed: 20 * 1024 * 1024,
  external: 4 * 1024 * 1024,
  arrayBuffers: 1024 * 1024,
};

describe("createPixCodeProcessResourceSampler", () => {
  it("Calculate the number of CPU cores, total machine percentage and RSS by difference every 60 seconds, and pass the complete memory snapshot to onSample as the second parameter", () => {
    const onSample = vi.fn();
    const unref = vi.fn();
    let scheduled: (() => void) | undefined;
    const cpuSnapshots = [
      { user: 0, system: 0 },
      { user: 2_000_000, system: 500_000 },
    ];
    const monotonicSnapshots = [0n, 1_000_000_000n];
    const sampler = createPixCodeProcessResourceSampler({
      arch: "arm64",
      logicalCpuCount: 8,
      onSample,
      platform: "darwin",
      readCpuUsage: () => cpuSnapshots.shift()!,
      readMonotonicTimeNs: () => monotonicSnapshots.shift()!,
      readMemoryUsage: () => memoryUsage,
      readTotalMemoryBytes: () => 16 * 1024 ** 3,
      readUptimeSeconds: () => 12 * 60 + 20,
      instanceToken: "test-instance-token",
      timer: {
        clearInterval: vi.fn(),
        setInterval(callback, intervalMs) {
          expect(intervalMs).toBe(PIXCODE_PROCESS_RESOURCE_SAMPLE_INTERVAL_MS);
          scheduled = callback;
          return { unref };
        },
      },
    });

    sampler.start();
    expect(unref).toHaveBeenCalledOnce();
    scheduled?.();

    // 05: In addition to rss, the same reading also gives the heap, running time and running machine memory for use by main's cli role events;
    // The heap breakdown is still entered into the local diagnostic log via the second parameter.
    expect(onSample).toHaveBeenCalledOnce();
    expect(onSample.mock.calls[0]?.[0]).toEqual({
      arch: "arm64",
      cpuCores: 2.5,
      cpuPercent: 31.25,
      heapUsedKb: 20_480,
      instanceToken: "test-instance-token",
      intervalMs: 1_000,
      logicalCpuCount: 8,
      platform: "darwin",
      rssKb: 65_536,
      totalMemoryGb: 16,
      uptimeMinutes: 12,
    });
    expect(onSample.mock.calls[0]?.[1]).toBe(memoryUsage);
    // CLI is the producer of protocol samples: the samples must pass directly through the protocol schema, otherwise the services side will discard them entirely.
    expect(() => pixcodeProcessResourceSampleSchema.parse(onSample.mock.calls[0]?.[0])).not.toThrow();
  });

  it("Random instanceToken remains unchanged during sampling and contains only URL-safe characters", () => {
    const onSample = vi.fn();
    let scheduled: (() => void) | undefined;
    const cpuSnapshots = [
      { user: 0, system: 0 },
      { user: 1_000_000, system: 0 },
      { user: 2_000_000, system: 0 },
    ];
    const monotonicSnapshots = [0n, 1_000_000_000n, 2_000_000_000n];
    const sampler = createPixCodeProcessResourceSampler({
      arch: "x64",
      logicalCpuCount: 4,
      onSample,
      platform: "linux",
      readCpuUsage: () => cpuSnapshots.shift()!,
      readMonotonicTimeNs: () => monotonicSnapshots.shift()!,
      readMemoryUsage: () => memoryUsage,
      timer: {
        clearInterval: vi.fn(),
        setInterval(callback) {
          scheduled = callback;
          return { unref: vi.fn() };
        },
      },
    });

    sampler.start();
    scheduled?.();
    scheduled?.();

    const tokens = onSample.mock.calls.map(
      (call) => (call[0] as { instanceToken?: string }).instanceToken,
    );
    expect(tokens).toHaveLength(2);
    expect(tokens[0]).toBe(tokens[1]);
    // Protocol character set for verifying random tokens.
    expect(tokens[0]).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
  });

  it("When collecting or reporting exceptions, only the current sample will be discarded, and subsequent cycles can still continue.", () => {
    const onSample = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new Error("transport closed");
      })
      .mockImplementation(() => undefined);
    let scheduled: (() => void) | undefined;
    const cpuSnapshots = [
      { user: 0, system: 0 },
      { user: 1_000_000, system: 0 },
      new Error("cpu unavailable"),
      { user: 3_000_000, system: 0 },
    ];
    const monotonicSnapshots = [0n, 1_000_000_000n, 3_000_000_000n];
    const sampler = createPixCodeProcessResourceSampler({
      arch: "x64",
      logicalCpuCount: 4,
      onSample,
      platform: "linux",
      readCpuUsage: () => {
        const next = cpuSnapshots.shift()!;
        if (next instanceof Error) throw next;
        return next;
      },
      readMonotonicTimeNs: () => monotonicSnapshots.shift()!,
      readMemoryUsage: () => ({ ...memoryUsage, rss: 1024 }),
      timer: {
        clearInterval: vi.fn(),
        setInterval(callback) {
          scheduled = callback;
          return { unref: vi.fn() };
        },
      },
    });

    sampler.start();
    expect(() => scheduled?.()).not.toThrow();
    expect(() => scheduled?.()).not.toThrow();
    expect(() => scheduled?.()).not.toThrow();
    expect(onSample).toHaveBeenCalledTimes(2);
    expect(onSample.mock.calls[1]?.[0]).toMatchObject({
      cpuCores: 1,
      cpuPercent: 25,
      intervalMs: 2_000,
    });
  });

  it("When readMemoryUsage throws an error, it skips the current cycle and does not throw it.", () => {
    const onSample = vi.fn();
    let scheduled: (() => void) | undefined;
    const monotonicSnapshots = [0n, 1_000_000_000n];
    const sampler = createPixCodeProcessResourceSampler({
      arch: "x64",
      logicalCpuCount: 4,
      onSample,
      platform: "linux",
      readCpuUsage: () => ({ user: 0, system: 0 }),
      readMonotonicTimeNs: () => monotonicSnapshots.shift()!,
      readMemoryUsage: () => {
        throw new Error("memoryUsage unavailable");
      },
      timer: {
        clearInterval: vi.fn(),
        setInterval(callback) {
          scheduled = callback;
          return { unref: vi.fn() };
        },
      },
    });

    sampler.start();
    expect(() => scheduled?.()).not.toThrow();
    expect(onSample).not.toHaveBeenCalled();
  });

  it("Only create an unref timer, stop can be released idempotently and does not extend the CLI life cycle", () => {
    const clearInterval = vi.fn();
    const handle = { unref: vi.fn() };
    const setInterval = vi.fn(() => handle);
    const sampler = createPixCodeProcessResourceSampler({
      arch: "x64",
      logicalCpuCount: 1,
      onSample: vi.fn(),
      platform: "win32",
      readCpuUsage: () => ({ user: 0, system: 0 }),
      readMonotonicTimeNs: () => 0n,
      readMemoryUsage: () => memoryUsage,
      timer: { clearInterval, setInterval },
    });

    sampler.start();
    sampler.start();
    sampler.stop();
    sampler.stop();

    expect(setInterval).toHaveBeenCalledOnce();
    expect(handle.unref).toHaveBeenCalledOnce();
    expect(clearInterval).toHaveBeenCalledOnce();
    expect(clearInterval).toHaveBeenCalledWith(handle);
  });

  it("unref still retains the timer owner when it is abnormal, and stop can be recycled", () => {
    const handle = {
      unref() {
        throw new Error("unref unavailable");
      },
    };
    const clearInterval = vi.fn();
    const sampler = createPixCodeProcessResourceSampler({
      arch: "x64",
      logicalCpuCount: 1,
      onSample: vi.fn(),
      platform: "linux",
      readCpuUsage: () => ({ user: 0, system: 0 }),
      readMonotonicTimeNs: () => 0n,
      readMemoryUsage: () => memoryUsage,
      timer: {
        clearInterval,
        setInterval: () => handle,
      },
    });

    expect(() => sampler.start()).not.toThrow();
    sampler.stop();
    expect(clearInterval).toHaveBeenCalledWith(handle);
  });
});
