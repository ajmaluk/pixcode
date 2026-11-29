/**
 * External sample entry for device-level application volume.
 *
 * The total application volume of `perf_system_window` is defined as "the exact total of Chromium system every 10 seconds,
 * Plus the last known external sample." External processes (CLI 60-second self-sampling, MCP 5-minute sampling) are not present
 * In `app.getAppMetrics()`, it is impossible to give readings according to the 10-second beat of main, so only the
 * The latest sample from each source is determined to be expired according to the source's own sampling period:
 * If there are no new samples for more than two sampling periods, it means that the process has exited or the sampling link is broken. It is better to undercount than to use the old value as the current fact.
 *
 * The CLI role and MCP role call `recordExternalAppResourceSample` at their respective ingestion points.
 * Pure memory, bounded, throw away on failure: no queuing, no persistence, no retries.
 */

import type { ProcessResourceRuntimeSurface } from "@pixcode/shared";
import {
  addAppResourceTotals,
  createEmptyAppResourceTotals,
  type AppResourceTotals,
} from "./processResourceAppTotals.js";

/** The default period when the sampling period is not self-reported (CLI self-sampling beat). */
export const EXTERNAL_APP_RESOURCE_SAMPLE_DEFAULT_INTERVAL_MS = 60_000;

/**
 * Source entry upper limit (memory bounded).
 * After the CLI is changed to save up to 64 instances, the budget is increased by these 64 items, retaining the original MCP source space.
 * Only the upper memory limit is increased, no queues or timers are added; new sources are discarded directly after exceeding the limit.
 */
export const PROCESS_RESOURCE_MAX_EXTERNAL_SAMPLE_SOURCES = 128;

export interface ExternalAppResourceSample extends AppResourceTotals {
  /**
   * Stable key of the source (such as CLI instance, MCP source group): only used to overwrite old samples and determine expiration.
   * No ARMS properties are entered, so no pid, path or workspace id must be put.
   */
  sourceKey: string;
  /** Device-level totals only count local processes; remote CLI/MCP samples are directly discarded here. */
  runtimeSurface: ProcessResourceRuntimeSurface;
  /** The sampling period of this source; the expiration criterion is 2 times the period and has not been updated. The default is 60 seconds. */
  intervalMs?: number;
  /** The moment when the main side receives the sample. */
  receivedAt: number;
}

interface StoredExternalSample extends AppResourceTotals {
  receivedAt: number;
  expiresAfterMs: number;
}

const latestSamplesBySource = new Map<string, StoredExternalSample>();

function isNonNegativeFinite(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

/** Record the latest sample from an external source; illegal samples are discarded directly without affecting the existing total. */
export function recordExternalAppResourceSample(sample: ExternalAppResourceSample): void {
  if (sample.runtimeSurface !== "local" || !sample.sourceKey) {
    return;
  }
  if (
    !isNonNegativeFinite(sample.cpuPercent) ||
    !isNonNegativeFinite(sample.rssKbTotal) ||
    !isNonNegativeFinite(sample.processCount) ||
    !Number.isFinite(sample.receivedAt)
  ) {
    return;
  }
  if (
    !latestSamplesBySource.has(sample.sourceKey) &&
    latestSamplesBySource.size >= PROCESS_RESOURCE_MAX_EXTERNAL_SAMPLE_SOURCES
  ) {
    return;
  }

  const intervalMs =
    typeof sample.intervalMs === "number" &&
    Number.isFinite(sample.intervalMs) &&
    sample.intervalMs > 0
      ? sample.intervalMs
      : EXTERNAL_APP_RESOURCE_SAMPLE_DEFAULT_INTERVAL_MS;

  latestSamplesBySource.set(sample.sourceKey, {
    cpuPercent: sample.cpuPercent,
    rssKbTotal: sample.rssKbTotal,
    processCount: sample.processCount,
    receivedAt: sample.receivedAt,
    expiresAfterMs: intervalMs * 2,
  });
}

/** Summarize unexpired external sources; clear expired entries smoothly to prevent zombie sources from persisting in long sessions. */
export function collectExternalAppResourceTotals(now: number): AppResourceTotals {
  let totals = createEmptyAppResourceTotals();
  for (const [sourceKey, sample] of latestSamplesBySource) {
    if (now - sample.receivedAt > sample.expiresAfterMs) {
      latestSamplesBySource.delete(sourceKey);
      continue;
    }
    totals = addAppResourceTotals(totals, sample);
  }
  return totals;
}

/** Clear all sources when sampling starts and stops to avoid cross-sampling session string data. */
export function resetExternalAppResourceSamples(): void {
  latestSamplesBySource.clear();
}
