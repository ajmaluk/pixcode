// ============================================================
// Activity duration of dwf run (Complete the "time" grid of the card)
// ============================================================
// For the caliber and argument, see the repository root docs/dynamic-workflow/transcript-and-notifications.md "How long it took":
// The duration of the completion card is the active duration of the entire lineage - each life of this run, plus each life traced back along `resumedFrom`
// In every life of the precursor, the gaps between lives are not counted.
//
// Cause of the defect (2026-09-21): The duration used to be "the own clock of the process that settled it" (the registry entry's
// `completedAt − startedAt`). Resume changes to a new entry, revision changes to a new runId, and both reset the clock to zero.
// The revised/restored life is mostly cache replay - second level. So a run that took four hours and was revised once reported "12 seconds".
// The tokens grid next to it is the total number of the entire lineage (that grid has been calculated as lineage since the run was built, see execution-engine.md
// "Usage across the lineage"). The two boxes answer the same question and must be counted in the same span.
//
// Durations do not need to be accumulated on the line like tokens: the event log already dates each lifetime (`run-started` → that lifetime
// The last event), so here is a **read-only sum**, zero writes, zero migrations, the same is true for the old run that existed before the upgrade.

import type { JournalStorePort } from "@pixcode/dynamic-workflow";
import { supportsRunLifeSpans } from "./dynamic-workflow-run-journal.js";

/**
 * The upper limit of the number of hops in lineage traceback. One revision per jump, the chain is actually single digits; the upper limit is only "`resumedFrom` in the line
 * "Written into a long chain by external forces" leaves a gate - the time it takes to read a run should not scan any number of lines.
 */
const LINEAGE_HOP_LIMIT = 64;

/**
 * The active duration (in milliseconds) of this run and its lineage, or `undefined` (no evidence of any lifetime).
 *
 * `undefined` and `0` are two different things: the former is "the journal is speechless" (the reader is not present, the run event is earlier than this account,
 * row has been cleaned), the caller then returns to the lifetime he observed; the latter is "there was a lifetime, but it lasted less than 1 millisecond."
 *
 * Loop prevention is not a device for defensive programming: `resumedFrom` is the metadata hard-coded at the moment when the run is built. In theory, it does not form a loop, but this
 * The termination condition of the loop relies on the data in the library rather than the logic of the process - a line written as self-referential by an external force will be
 * Reading the snapshot becomes an infinite loop, and the snapshot is read on the polling path of the background tracker.
 */
export function runLineageActiveMs(journal: JournalStorePort, runId: string): number | undefined {
  if (!supportsRunLifeSpans(journal)) return undefined;
  let total = 0;
  let sawLife = false;
  let cursor: string | undefined = runId;
  const visited = new Set<string>();
  for (let hop = 0; cursor !== undefined && hop < LINEAGE_HOP_LIMIT; hop += 1) {
    if (visited.has(cursor)) break;
    visited.add(cursor);
    for (const life of journal.listRunLifeSpans(cursor)) {
      sawLife = true;
      // Clamp to non-negative: Both moments originate from `dwf_event.time_created`, but that is a **wall clock** - a system time adjustment can
      // Let the "last item" be earlier than the "first item". Negative numbers subtract the true duration of other lifetimes from the total, which is worse than losing this lifetime.
      total += Math.max(0, life.lastActivityAt - life.startedAt);
    }
    // Only trace up lineage, not down supersededBy: The revision is "the next version of the same work", and the replaced activity of the predecessor
    // is the base for this version; the successor in the opposite direction has nothing to do with the duration of this run (it has its own card).
    cursor = journal.getRun(cursor)?.resumedFrom;
  }
  return sawLife ? total : undefined;
}
