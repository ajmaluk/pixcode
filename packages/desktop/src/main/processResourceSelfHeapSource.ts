/**
 * The host and scheduler self-collect the sample source of the heap (the third line of the registry).
 *
 * The two utilityProcesses each read `process.memoryUsage()` and `process.cpuUsage()` every 60 seconds,
 * Send the sample to main via parentPort, and the message distribution point calls `ingestXxx` here to save the latest reading;
 * The next 10 seconds tick merges it into the full sample of the same character, becoming `heap_used_kb_mean` / `heap_used_kb_peak`.
 *
 * Only take heap: The only source of CPU and RSS is main's `getAppMetrics()` (role definition table),
 * Mixing 60-second self-collected readings into the 10-second sequence will contaminate `sample_count` and statistics.
 * Each reading only contributes one heap sample (emptied upon delivery), and no old values ​​are used as current facts.
 */

import { nodeSelfResourceSampleSchema, type ProcessResourceRole } from "@pixcode/shared";
import type { ProcessResourceSampleSource } from "./processResourceSampleSources.js";

/** Role → Heap reads not yet delivered (KB). */
const pendingHeapUsedKb = new Map<ProcessResourceRole, number>();

/**
 * Press `unknown` on the intake port to close: host. Go to host. Respond to schema and scheduler. There is no private protocol for unified verification in main.
 * The two transmission links form the same trust boundary here, and the verification is only at this point.
 * Illegal messages (missing fields, wrong types, and extra fields) are discarded directly without throwing errors.
 */
function ingest(role: ProcessResourceRole, raw: unknown): void {
  const parsed = nodeSelfResourceSampleSchema.safeParse(raw);
  if (!parsed.success) {
    return;
  }
  // Multi-window hosts will arrive at the same tick; later arriving small heaps cannot cover earlier arriving peaks.
  pendingHeapUsedKb.set(role, Math.max(pendingHeapUsedKb.get(role) ?? 0, parsed.data.heapUsedKb));
}

export function ingestHostSelfResourceSample(raw: unknown): void {
  ingest("host", raw);
}

export function ingestSchedulerSelfResourceSample(raw: unknown): void {
  ingest("scheduler", raw);
}

export const selfHeapProcessResourceSampleSource: ProcessResourceSampleSource = {
  id: "self_heap",
  sample(context) {
    // Take it away first and then deliver it: a delivery error will not leave the old reading to the next tick.
    const delivering = [...pendingHeapUsedKb];
    pendingHeapUsedKb.clear();
    for (const [role, heapUsedKb] of delivering) {
      context.addRoleHeapSample(role, heapUsedKb);
    }
  },
  reset() {
    pendingHeapUsedKb.clear();
  },
};
