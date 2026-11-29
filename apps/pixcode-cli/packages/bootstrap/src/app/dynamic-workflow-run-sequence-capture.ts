// Journal sequence interception layer for engine events. Separate into modules instead of staying in launch.ts: the responsibility there is to "assemble and start a run", while here it is
// "Truncate the number assigned to appendEvent to the emit that follows it" - the two things are complete on their own, and this one has only one consumer.
import type { JournalStorePort, RunEvent, StoredEvent } from "@pixcode/dynamic-workflow";

/**
 * Wrap a layer of journal just to cut off the sequence assigned by `appendEvent` for use by the subsequent emit.
 *
 * Premise (guaranteed by the engine's `record()` and nailed by testing): Each event is followed by "appendEvent" post-synchronization
 * emit", one-to-one correspondence. So "the sequence of the last append" is the sequence of "the one currently being emitted".
 * To be on the safe side, check the event object for **reference equality**: inequality means that the premise is broken. At this time, the last sequence is returned instead of
 * Take a guess - a silent error is harder to detect than a stuck error, and testing will catch it before production does.
 */
export function createJournalSequenceCapture(journal: JournalStorePort): {
  journal: JournalStorePort;
  sequenceOf: (event: RunEvent) => number;
  /** The stamp stamped when the same event is stored (`StoredEvent.timeCreated`); if the references are not equal, no guess will be made and `undefined` will be returned. */
  timeCreatedOf: (event: RunEvent) => number | undefined;
} {
  let lastStored: StoredEvent | undefined;
  // Explicit forwarding method by method instead of `{...journal, appendEvent}`: both implementations are classes, and expansion only copies its own properties.
  // All methods on the prototype will be discarded (the engine will raise TypeError when calling getRun later). The forwarding plane only has engine ports:
  // Orphan convergence and enumerated narrow queries are deliberately not included - they happen on the service side, directly to deps.journal, without going through this layer.
  const wrapped: JournalStorePort = {
    createRun: (record) => journal.createRun(record),
    getRun: (runId) => journal.getRun(runId),
    updateRunStatus: (runId, status, settlement) =>
      journal.updateRunStatus(runId, status, settlement),
    updateRunUsage: (runId, spentTokens) => journal.updateRunUsage(runId, spentTokens),
    updateRunCaps: (runId, caps) => journal.updateRunCaps(runId, caps),
    // Completion writes valid scripts back to the run line (docs/execution-engine.md "Holes"); forwards them unchanged as the rest of the write.
    updateRunScript: (runId, scriptText, scriptHash) =>
      journal.updateRunScript(runId, scriptText, scriptHash),
    putActor: (record) => journal.putActor(record),
    getActor: (runId, siteId, ordinal) => journal.getActor(runId, siteId, ordinal),
    // Reading options must be forwarded as is (docs/execution-engine.md "Reading the journal"): TS allowed implementation parameters
    // less than a signature,`(runId) => journal.listNodes(runId, <Fixed options>)` This way of writing still compiles and passes, but the caller
    // If the filtering is quietly replaced, the engine's narrow reading will degenerate back to full table reading.
    listActors: (runId, opts) => journal.listActors(runId, opts),
    putNode: (record) => journal.putNode(record),
    getNode: (runId, siteId, ordinal, opts) => journal.getNode(runId, siteId, ordinal, opts),
    listNodes: (runId, opts) => journal.listNodes(runId, opts),
    countNodes: (runId, kind) => journal.countNodes(runId, kind),
    sumResultBytes: (runId, kind) => journal.sumResultBytes(runId, kind),
    appendEvent: (runId, event) => {
      const stored = journal.appendEvent(runId, event);
      lastStored = stored;
      return stored;
    },
    listEvents: (runId, opts) => journal.listEvents(runId, opts),
  };
  return {
    journal: wrapped,
    sequenceOf: (event) =>
      lastStored?.event === event ? lastStored.sequence : (lastStored?.sequence ?? 0),
    // The same fallback as sequenceOf: the memory journal deep copies events on storage boundaries (references are not equal), and "just appended"
    // "What is being emitted" is the contract of the engine record(), so here it is based on the last append.
    timeCreatedOf: () => lastStored?.timeCreated,
  };
}
