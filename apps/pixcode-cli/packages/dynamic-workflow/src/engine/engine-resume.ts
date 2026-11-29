/**
 * The resume branch resumes the run-level state from the journal (docs/execution-engine.md "Resume by replay" and
 * "Reading the journal"): settlement sequence gate, number of recorded asks for each actor, report count, product status.
 *
 * Reason for removal: engine.ts reaches the upper limit of oxlint max-lines (400 lines).
 *
 * The node row is only read once, and only the required columns are read: the work row does not have results (sequence gate and ask count only look at kind/status/coordinates),
 * The product line contains results (member families and versions are recorded on `result` and are bounded), and the report line only counts the number of items and bytes, and is not readable - one
 * The run can have 65,536 1 GiB items, and restoring their count does not require reading any of them into memory.
 */

import { rememberArtifactRow } from "./engine-artifacts.js";
import type { EngineState, ReportTally } from "./engine-state.js";
import { readReplayRows, recoverSettleOrder, type ReplaySettleOrder } from "./replay-order.js";
import type { AskScheduler } from "./scheduler.js";

export function restoreFromJournal(
  state: EngineState,
  scheduler: AskScheduler,
): { replaySettleOrder: ReplaySettleOrder; reportTally: ReportTally } {
  const { workRows, artifactRows } = readReplayRows(state.journal, state.runId);
  // The settlement order is restored according to the own events of this run (this gate is part of the correctness of replay, not an observation surface: the site serial number is based on
  // The arrival sequence is called, and the fan-out arrival sequence can only be reproduced by the first-born settlement sequence).
  const replaySettleOrder = recoverSettleOrder(state.journal, state.runId, [
    ...workRows,
    ...artifactRows,
  ]);
  scheduler.seedRecordedAsks(workRows);
  // Product status and report count are restored at the same time: id ownership (type, preset spec) and number of successful versions are all derived from the journal row,
  // So version 3 after crash recovery is still version 3, rather than counting back from 1.
  for (const node of artifactRows) {
    if (node.status !== "completed") continue;
    rememberArtifactRow(state, node.artifactId, node.result);
  }
  // Report counts are resumed by rows of kind:"report": the upper limit is run-level and must be continuous across resumes. The number of items is count(*),
  // The number of bytes is the sum of bytes of result_json - SQLite reads the length from the line header and does not read a single item.
  return {
    replaySettleOrder,
    reportTally: {
      count: state.journal.countNodes(state.runId, "report"),
      bytes: state.journal.sumResultBytes(state.runId, "report"),
    },
  };
}
