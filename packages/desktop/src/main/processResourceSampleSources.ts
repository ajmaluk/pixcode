/**
 * The type and schedule of the resource sample source registry.
 *
 * Each source is an independent file, and only one line is added to the registry; the sources do not know each other,
 * If a single source fails to sample, only its own sample will be discarded (it will be discarded if it fails, and the service will not be blocked).
 */

import type { ProcessResourceRole } from "@pixcode/shared";
import type { AppResourceTotals } from "./processResourceAppTotals.js";
import type { DeviceResourceSample } from "./processResourceSystemWindowAggregator.js";
import type { ProcessRoleSample } from "./processResourceWindowAggregator.js";

export interface ProcessResourceSampleContext {
  /** The source of the wall clock time of this tick shares the same reading to avoid time drift within the same tick. */
  now: number;
  addRoleSample: (sample: ProcessRoleSample) => void;
  /**
   * Use this hook for sources that only contribute heap readings and do not constitute a complete role sample.
   * (host/scheduler self-collection, renderer). The heap will incorporate the complete samples of the character in the same tick;
   * If the character does not have a complete sample for this tick, the reading is discarded - the heap is just an additional dimension of the character event and is not enough to open the window independently.
   */
  addRoleHeapSample: (role: ProcessResourceRole, heapUsedKb: number) => void;
  /**
   * The total number of application processes that can be accurately enumerated by main in this tick (currently only Chromium system).
   * Device-level sources read it in the second stage to calculate the application total, so the total here cannot be double-counted with the external sample entry.
   */
  addAppProcessTotals: (totals: AppResourceTotals) => void;
  onError?: (sourceId: string, error: unknown) => void;
}

/**
 * The context of device-level sampling (second phase): relies on the fact that the first phase has already been sampled within the same tick.
 * The two stages are run separately, and there is no need to rely on calling sequences or module-level variables to transfer values ​​between sources.
 */
export interface ProcessResourceDeviceSampleContext {
  now: number;
  /** The exact total of the first stage; null if no source contributes to this tick, device samples are not generated. */
  appProcessTotals: AppResourceTotals | null;
  addDeviceSample: (sample: DeviceResourceSample) => void;
  onError?: (sourceId: string, error: unknown) => void;
}

export interface ProcessResourceSampleSource {
  /** Source identifier, only used for log and registry uniqueness verification, does not enter event attributes. */
  readonly id: string;
  /**
   * main is called every 10 seconds tick to write the current instantaneous facts of this source into the current window.
   *
   * Push sources (host/scheduler heap, renderer heap, CLI, MCP) also use this hook:
   * Each exports an `ingestXxx(sample)` for the message distribution point to call, and stores the latest sample in the source module.
   * Then passed to the aggregator in `sample()`. In this way, the splitting right of the window is always only on the flush clock of main.
   * Sources do not need to know each other, and only one line is added to the registry.
   */
  sample?: (context: ProcessResourceSampleContext) => void;
  /**
   * Use this hook (`perf_system_window`) for sources that require "facts that other sources have picked up in the same tick".
   * Within the same tick, first run all `sample`, and then run all `sampleDevice`.
   */
  sampleDevice?: (context: ProcessResourceDeviceSampleContext) => void;
  /**
   * Called when exiting normally to empty the residual window: replenish the readings "that have been received but have not caught up with your own delivery time" to the window.
   * (Same for CLI, MCP). **Only move existing facts, no new sampling** - No further reading is allowed in the exit path
   * `getAppMetrics()` or any probe.
   */
  flushPending?: (context: ProcessResourceSampleContext) => void;
  /** Clear the source's own cached transient status when sampling is stopped or restarted to avoid cross-session string data. */
  reset?: () => void;
}

export function runProcessResourceSampleSources(
  sources: readonly ProcessResourceSampleSource[],
  context: ProcessResourceSampleContext,
): void {
  for (const source of sources) {
    try {
      source.sample?.(context);
    } catch (error) {
      context.onError?.(source.id, error);
    }
  }
}

export function runProcessResourceDeviceSampleSources(
  sources: readonly ProcessResourceSampleSource[],
  context: ProcessResourceDeviceSampleContext,
): void {
  for (const source of sources) {
    try {
      source.sampleDevice?.(context);
    } catch (error) {
      context.onError?.(source.id, error);
    }
  }
}

export function flushPendingProcessResourceSampleSources(
  sources: readonly ProcessResourceSampleSource[],
  context: ProcessResourceSampleContext,
): void {
  for (const source of sources) {
    try {
      source.flushPending?.(context);
    } catch (error) {
      context.onError?.(source.id, error);
    }
  }
}

export function resetProcessResourceSampleSources(
  sources: readonly ProcessResourceSampleSource[],
): void {
  for (const source of sources) {
    try {
      source.reset?.();
    } catch {
      // reset is only responsible for discarding the transient state, and failure will not affect other sources and subsequent sampling.
    }
  }
}
