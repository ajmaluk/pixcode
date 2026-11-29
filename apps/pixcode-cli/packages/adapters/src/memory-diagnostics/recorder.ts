import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { normalize } from "node:path";
import {
  CLI_MEMORY_MAX_ALLOCATIONS,
  CLI_MEMORY_MAX_SAMPLES,
  CLI_MEMORY_MAX_STACK_DEPTH,
  sanitizeCliMemoryDiagnostic,
  type CliMemoryAllocation,
  type CliMemoryDiagnostic,
  type CliMemoryReading,
} from "@pixcode/shared";
import type { AllocationNode, MemoryDiagnosticOptions, MemoryDiagnosticRecorder } from "./types.js";

export const MEMORY_SAMPLE_INTERVAL_BYTES = 1024 * 1024;
export const MEMORY_DIAGNOSTIC_INTERVAL_MS = 15_000;
export const MEMORY_PROFILE_WINDOW_MS = 60_000;
const MAX_PROFILE_NODES = 4096;
const MAX_PROFILE_WORK_MS = 25;
const MAX_HEAP_USAGE_RATIO = 0.8;

function projectAllocations(
  head: AllocationNode,
  bundlePath: string,
): CliMemoryAllocation[] | null {
  const comparablePath = (path: string) =>
    process.platform === "win32" ? normalize(path).toLowerCase() : normalize(path);
  const expectedPath = comparablePath(bundlePath);
  const work: Array<{ node: AllocationNode; stack: CliMemoryAllocation["stack"] }> = [
    { node: head, stack: [] },
  ];
  const top: CliMemoryAllocation[] = [];
  let visited = 0;
  while (work.length) {
    if (++visited > MAX_PROFILE_NODES) return null;
    const { node, stack: previous } = work.pop()!;
    const frame = node.callFrame;
    let path = frame.url;
    if (path.startsWith("file:")) {
      try {
        path = fileURLToPath(path);
      } catch {
        path = "";
      }
    }
    // Only the locations of known release bundles are kept, the names/paths of evals, plugins and userscripts cannot be entered into the log.
    const stack =
      comparablePath(path) === expectedPath
        ? [
            ...previous,
            { name: frame.functionName, line: frame.lineNumber, column: frame.columnNumber },
          ].slice(-CLI_MEMORY_MAX_STACK_DEPTH)
        : previous;
    if (node.selfSize > 0 && stack.length) {
      top.push({ bytes: node.selfSize, stack });
      top.sort((a, b) => b.bytes - a.bytes);
      if (top.length > CLI_MEMORY_MAX_ALLOCATIONS) top.pop();
    }
    // You cannot copy all the huge children to the traversal stack first, otherwise the "bounded projection" itself will also apply for a large amount of memory.
    if (visited + work.length + node.children.length > MAX_PROFILE_NODES) return null;
    for (const child of node.children) work.push({ node: child, stack });
  }
  return top;
}

export function createMemoryDiagnosticRecorder(
  options: MemoryDiagnosticOptions,
): MemoryDiagnosticRecorder {
  const now = options.now ?? Date.now;
  const measure = options.measure ?? (() => performance.now());
  let stopped = false;
  let busy = false;
  let started = false;
  let disposed = false;
  let state: CliMemoryDiagnostic["sampler"]["state"] = "unsupported";
  let windowStartedAt = 0;
  let profileCapturedAt = 0;
  let profileWindowStartedAt = 0;
  let lastAllocations: CliMemoryAllocation[] = [];
  let degradation: CliMemoryDiagnostic["sampler"]["degradation"];
  const samples: CliMemoryReading[] = [];
  const disposeProfiler = () => {
    if (disposed) return;
    disposed = true;
    try {
      options.profiler.dispose();
    } catch {
      /* Diagnostic cleanup cannot affect runtime exit. */
    }
  };
  const degrade = (
    nextState: CliMemoryDiagnostic["sampler"]["state"],
    reason: NonNullable<typeof degradation>["reason"],
    durationMs = 0,
  ) => {
    state = nextState;
    // The time consumption of pure indicator rounds cannot cover the sites that actually trigger degradation, especially the failure before the first sampling.
    degradation ??= { reason, at: now(), durationMs };
    disposeProfiler();
  };
  return {
    async start() {
      if (started || stopped) return;
      started = true;
      busy = true;
      try {
        const durationMs = await options.profiler.start();
        if (stopped) {
          disposeProfiler();
          return;
        }
        state = "active";
        windowStartedAt = now();
        if (durationMs > MAX_PROFILE_WORK_MS)
          degrade("budget-exceeded", "start-budget", durationMs);
      } catch {
        degrade("unsupported", "start-failed");
      } finally {
        busy = false;
      }
    },
    async sample() {
      // If the disk is slow, the inspector is busy, or is exiting, the current cycle will be lost directly and the promise queue will never be superimposed.
      if (stopped || !started) return;
      if (busy) {
        // Slow disks cannot extend the 60-second sampling window indefinitely; there is no queuing when busy, and the profiler is released directly when the window expires.
        if (state === "active" && now() - windowStartedAt >= MEMORY_PROFILE_WINDOW_MS) {
          degrade("budget-exceeded", "write-backpressure");
        }
        return;
      }
      busy = true;
      try {
        const began = measure();
        const memory = options.readMemory();
        samples.push({ at: now(), ...memory, counters: options.readCounters() });
        if (samples.length > CLI_MEMORY_MAX_SAMPLES) samples.shift();
        let durationMs = measure() - began;
        if (
          state === "active" &&
          memory.heapLimit > 0 &&
          memory.heapUsed >= memory.heapLimit * MAX_HEAP_USAGE_RATIO
        ) {
          // When the heap limit is approached, the profile will no longer be materialized, and previous hot spots will be retained to avoid the last large allocation triggered by the forensics itself.
          degrade("budget-exceeded", "heap-pressure", durationMs);
        }
        if (state === "active") {
          try {
            const profile = await options.profiler.read();
            if (stopped) return;
            const projectionBegan = measure();
            const projected = projectAllocations(profile.head, options.bundlePath);
            durationMs += profile.durationMs + measure() - projectionBegan;
            if (projected) {
              // The acquisition cost has been paid for the effective projection; even if the current round exceeds the budget, this evidence should be retained and then fusing, and cannot be discarded after being harvested in vain.
              lastAllocations = projected;
              profileCapturedAt = now();
              profileWindowStartedAt = windowStartedAt;
            }
            if (!projected || durationMs > MAX_PROFILE_WORK_MS) {
              degrade(
                "budget-exceeded",
                projected ? "profile-budget" : "profile-node-limit",
                durationMs,
              );
            } else {
              if (now() - windowStartedAt >= MEMORY_PROFILE_WINDOW_MS) {
                durationMs += await options.profiler.reset();
                if (stopped) return;
                windowStartedAt = now();
              }
            }
          } catch {
            degrade("error", "profile-error", durationMs);
          }
        }
        if (stopped) return;
        if (state === "active" && durationMs > MAX_PROFILE_WORK_MS) {
          degrade("budget-exceeded", "profile-budget", durationMs);
        }
        const record = sanitizeCliMemoryDiagnostic({
          format: "pixcode-cli-memory-v1",
          timestamp: now(),
          ...options.metadata(),
          sampler: {
            state,
            intervalBytes: MEMORY_SAMPLE_INTERVAL_BYTES,
            windowStartedAt: profileWindowStartedAt,
            profileCapturedAt,
            durationMs,
            ...(degradation ? { degradation } : {}),
          },
          samples,
          allocations: lastAllocations,
        });
        if (record) await options.write(record);
      } catch {
        /* Only throw away the current sample and do not add error logs or retries at the OOM site. */
      } finally {
        busy = false;
      }
    },
    stop() {
      stopped = true;
      disposeProfiler();
    },
  };
}
