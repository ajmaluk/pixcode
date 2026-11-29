/**
 * Reason for repair: journal-contract.ts reaches the upper limit of oxlint max-lines (400 lines) and is shared by all theme modules.
 * The fixtures (CAPS/baseRun/logs) are split into this file; the public side is still exported from journal-contract.ts.
 */

import type { RunRecord, StoredEvent } from "../engine/index.js";

const CAPS = { maxConcurrency: 4 };

export function baseRun(runId: string): RunRecord {
  return { runId, caps: CAPS, spentTokens: 0, status: "running" };
}

/** Take out the text of a page of log events for page-by-page comparison (use it to read paging assertions that have nothing to do with event types). */
export function logs(events: StoredEvent[]): string[] {
  return events.map((e) => (e.event.type === "log" ? e.event.message : `<${e.event.type}>`));
}
