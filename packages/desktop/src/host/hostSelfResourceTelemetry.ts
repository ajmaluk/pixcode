/**
 * Resource telemetry of the Host process itself.
 *
 * Reuse the existing 60-second timer for the memory diagnostic log: one `process.memoryUsage()` reads both outlets -
 * Local `[memory] role=utility_host` log lines are written out according to the existing gate control, and the same reading is converted into
 * `HostResourceSample` is sent to main via parentPort and becomes the heap source of host role events.
 * Therefore, there is still only one telemetry timer in the process; if any step fails, only the current sample will be lost, and the Host service will not be affected.
 */

import { HostResponseTypes } from "@pixcode/shared";
import {
  createNodeSelfResourceSampler,
  type NodeSelfResourceSamplerOptions,
} from "@pixcode/shared/node";
import {
  startHostMemoryDiagnosticsLog,
  type StartHostMemoryDiagnosticsLogOptions,
} from "./hostMemoryDiagnosticsLog.js";

export interface StartHostSelfResourceTelemetryOptions
  extends
    Omit<StartHostMemoryDiagnosticsLogOptions, "onMemoryUsage">,
    NodeSelfResourceSamplerOptions {
  /**
   * The sending port of parentPort. Host has no parentPort in non-utilityProcess environments (local debugging),
   * At this time, only local logs are written and no samples are sent.
   */
  postMessage?: ((message: unknown) => void) | undefined;
}

export interface HostSelfResourceTelemetry {
  /** Immediately sample once (for testing and manual triggering), and return whether the local log is written to disk. */
  sampleNow(): boolean;
  stop(): void;
}

export function startHostSelfResourceTelemetry(
  options: StartHostSelfResourceTelemetryOptions,
): HostSelfResourceTelemetry {
  const sampler = createNodeSelfResourceSampler(options);
  const postMessage = options.postMessage;

  // Pass item by item instead of whole spread: Sampler-specific options (readCpuUsage, etc.) should not leak into the diagnostic logging module.
  return startHostMemoryDiagnosticsLog({
    logger: options.logger,
    collectCounters: options.collectCounters,
    readMemoryUsage: options.readMemoryUsage,
    now: options.now,
    intervalMs: options.intervalMs,
    timer: options.timer,
    onMemoryUsage: (memoryUsage) => {
      if (!postMessage) {
        return;
      }
      const sample = sampler.sample(memoryUsage);
      if (!sample) {
        return;
      }
      try {
        postMessage({ type: HostResponseTypes.HostResourceSample, sample });
      } catch {
        // Only the current sample is lost when main has exited or IPC is unavailable.
      }
    },
  });
}
