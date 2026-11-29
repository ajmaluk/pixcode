/**
 * The value of "the total resources of a batch of processes at a certain moment".
 *
 * The total number of applications of device-level `perf_system_window` is the sum of two parts: the total number of Chromium systems that main can accurately enumerate,
 * Total of the last known samples from external sources such as CLI/MCP. Both sides have the same value semantics, so there is only this type and addition logic.
 */

import { roundMetric } from "./resourceMetricsStats.js";

export interface AppResourceTotals {
  /** The sum of the CPUs of this batch of processes (normalized percentage of the entire machine). */
  cpuPercent: number;
  rssKbTotal: number;
  processCount: number;
}

export function createEmptyAppResourceTotals(): AppResourceTotals {
  return { cpuPercent: 0, rssKbTotal: 0, processCount: 0 };
}

/** Add the total of two batches; the CPU only rounds after the addition is completed, and successive rounds will cause the error to accumulate with the number of processes. */
export function addAppResourceTotals(
  base: AppResourceTotals,
  extra: AppResourceTotals,
): AppResourceTotals {
  return {
    cpuPercent: roundMetric(base.cpuPercent + extra.cpuPercent),
    rssKbTotal: base.rssKbTotal + extra.rssKbTotal,
    processCount: base.processCount + extra.processCount,
  };
}
