/**
 * Memory version {@link JournalStorePort}: Phase 1 is used for fake-driver testing and replay/resume.
 * Pure memory, synchronization; deep copy in and out to prevent the reference held by the caller from being accidentally changed by subsequent writes (simulating storage boundaries).
 * The production implementation falls on node:sqlite (DatabaseSync, synchronization) of pixcode session store, sharing JournalStorePort;
 * Transactions are not on the port surface and are written by the driver combination journal+session.
 */

import type {
  ActorRecord,
  Caps,
  GetNodeOptions,
  JournalStorePort,
  ListActorsOptions,
  ListEventsOptions,
  ListNodesOptions,
  NodeKind,
  NodeRecord,
  RunEvent,
  RunRecord,
  RunSettlementRecord,
  RunStatus,
  StoredEvent,
} from "./types.js";

/** Structured deep copy: isolate references on both sides of storage boundaries. Values ​​are either JSON-compatible or pure data such as PersonaSpec. */
function clone<T>(value: T): T {
  return structuredClone(value);
}

/** Out-of-database copy of node rows; `withResult: false` does not have the same semantics as select `result_json` on the SQLite side (the key is absent). */
function nodeCopy(node: NodeRecord, withResult: boolean): NodeRecord {
  const copy = clone(node);
  if (!withResult) delete copy.result;
  return copy;
}

/** Composite key for actor/node. */
function key(siteId: string, ordinal: number): string {
  return `${siteId}@${ordinal}`;
}

export class InMemoryJournalStore implements JournalStorePort {
  // Buckets are divided by runId, which conforms to the storage semantics of "one store can host multiple runs".
  private readonly runs = new Map<string, RunRecord>();
  private readonly actors = new Map<string, Map<string, ActorRecord>>();
  private readonly nodes = new Map<string, Map<string, NodeRecord>>();
  private readonly events = new Map<string, StoredEvent[]>();

  createRun(record: RunRecord): void {
    if (this.runs.has(record.runId)) {
      throw new Error(`journal: run ${record.runId} already exists`);
    }
    this.runs.set(record.runId, clone(record));
    this.actors.set(record.runId, new Map());
    this.nodes.set(record.runId, new Map());
    this.events.set(record.runId, []);
  }

  getRun(runId: string): RunRecord | undefined {
    const r = this.runs.get(runId);
    return r === undefined ? undefined : clone(r);
  }

  updateRunStatus(runId: string, status: RunStatus, settlement?: RunSettlementRecord): void {
    const r = this.runs.get(runId);
    if (r === undefined) throw new Error(`journal: unknown run ${runId}`);
    r.status = status;
    if (status === "pending" || status === "running") {
      // Non-final state = no settlement: resume When turning run back to running, the residue from the previous life must be cleared, otherwise
      // The failure_json written by orphan convergence will coexist with running (journal snapshot reading will report "running" and
      // "has failed"). Contradictory settlement bags (non-final state but carrying failure/result) are also treated as cleared.
      delete r.failure;
      delete r.result;
      delete r.stopReason;
      delete r.supersededBy;
      return;
    }
    // Failure Trio (failure/stopReason/supersededBy) **Overall rewrite**: The settlement bag is the one that failed at this moment
    // The whole truth, absence is no failure. Under the old "absent = no touch" semantics, external writing failed + Interrupted
    // will survive subsequent completed settlements, and the line will say both "completed" and "interrupted"
    // (The SQLite side is the same coalesce, and the two implementations have the same semantics).
    if (settlement?.stopReason === undefined) delete r.stopReason;
    else r.stopReason = settlement.stopReason;
    if (settlement?.supersededBy === undefined) delete r.supersededBy;
    else r.supersededBy = settlement.supersededBy;
    if (settlement?.failure === undefined) delete r.failure;
    else r.failure = clone(settlement.failure);
    // Product is the opposite: an absent key means "no touch", and a repeated settlement without a product will not erase the settled product.
    // `result: null` is a legal product, only undefined is considered absent.
    if (settlement?.result !== undefined) r.result = clone(settlement.result);
  }

  updateRunUsage(runId: string, spentTokens: number): void {
    const r = this.runs.get(runId);
    if (r === undefined) throw new Error(`journal: unknown run ${runId}`);
    r.spentTokens = spentTokens;
  }

  updateRunCaps(runId: string, caps: Caps): void {
    const r = this.runs.get(runId);
    if (r === undefined) throw new Error(`journal: unknown run ${runId}`);
    // Deep copies work the same as other writes (no references are shared on either side of the storage boundary): the caller's copy of the caps is subsequently replaced,
    // You should not easily change the rows that have been dropped into the library.
    r.caps = clone(caps);
  }

  updateRunScript(runId: string, scriptText: string, scriptHash: string): void {
    const r = this.runs.get(runId);
    if (r === undefined) throw new Error(`journal: unknown run ${runId}`);
    // Write the same stroke in both columns (resume takes the hash to the text), and leaves everything else on the line untouched (same family as updateRunUsage).
    r.scriptText = scriptText;
    r.scriptHash = scriptHash;
  }

  putActor(record: ActorRecord): void {
    const bucket = this.requireActorBucket(record.runId);
    bucket.set(key(record.siteId, record.ordinal), clone(record));
  }

  getActor(runId: string, siteId: string, ordinal: number): ActorRecord | undefined {
    const a = this.actors.get(runId)?.get(key(siteId, ordinal));
    return a === undefined ? undefined : clone(a);
  }

  listActors(runId: string, opts: ListActorsOptions): ActorRecord[] {
    const bucket = this.actors.get(runId);
    if (bucket === undefined) return [];
    const matched = [...bucket.values()].filter(
      (actor) => opts.name === undefined || actor.name === opts.name,
    );
    return matched.map((actor) => {
      const copy = clone(actor);
      if (!opts.withPersona) delete copy.persona;
      return copy;
    });
  }

  putNode(record: NodeRecord): void {
    const bucket = this.requireNodeBucket(record.runId);
    bucket.set(key(record.siteId, record.ordinal), clone(record));
  }

  getNode(
    runId: string,
    siteId: string,
    ordinal: number,
    opts?: GetNodeOptions,
  ): NodeRecord | undefined {
    const n = this.nodes.get(runId)?.get(key(siteId, ordinal));
    return n === undefined ? undefined : nodeCopy(n, opts?.withResult ?? true);
  }

  listNodes(runId: string, opts: ListNodesOptions): NodeRecord[] {
    const bucket = this.nodes.get(runId);
    if (bucket === undefined) return [];
    // The iteration order of Map = first insertion order, which has the same semantics as `order by id` on the SQLite side (upsert does not change the id or
    // location in the Map).
    const kinds = opts.kinds;
    const matched = [...bucket.values()].filter(
      (node) => kinds === "all" || kinds.includes(node.kind),
    );
    const limited = opts.limit === undefined ? matched : matched.slice(0, Math.max(0, opts.limit));
    const budgeted =
      opts.maxResultBytes === undefined ? limited : withinBytes(limited, opts.maxResultBytes);
    return budgeted.map((node) => nodeCopy(node, opts.withResult));
  }

  countNodes(runId: string, kind: NodeKind): number {
    const bucket = this.nodes.get(runId);
    if (bucket === undefined) return 0;
    let count = 0;
    for (const node of bucket.values()) if (node.kind === kind) count += 1;
    return count;
  }

  sumResultBytes(runId: string, kind: NodeKind): number {
    const bucket = this.nodes.get(runId);
    if (bucket === undefined) return 0;
    let bytes = 0;
    for (const node of bucket.values()) if (node.kind === kind) bytes += resultBytes(node);
    return bytes;
  }

  appendEvent(runId: string, event: RunEvent): StoredEvent {
    // Orphan events (run has not yet createdRun) are contract violations like putActor/putNode: silent bucket creation
    // A batch of events that can never be attributed to any run will be written; there is FK on the SQLite side, and this sentence on the memory side.
    const list = this.events.get(runId);
    if (list === undefined) throw new Error(`journal: unknown run ${runId}`);
    // The appended time has the same semantics as `dwf_event.time_created` on the SQLite side (the two implementations share a contract test): in the event log
    // All "how long ago" can only be calculated from it. Let the reader retrieve Date.now() now and the entire history of cold replay will be marked as "just now".
    const stored: StoredEvent = {
      sequence: list.length,
      event: clone(event),
      timeCreated: Date.now(),
    };
    list.push(stored);
    return clone(stored);
  }

  listEvents(runId: string, opts: ListEventsOptions): StoredEvent[] {
    const list = this.events.get(runId);
    if (list === undefined) return [];
    // The ranking of report is based on **full run** (regardless of types / cursor / limit), so the unfiltered sequence is first
    // Rank each report event and then filter it - row_number() on the SQLite side is also opened before filtering.
    const reportLimit = opts.reportItems === "all" ? undefined : opts.reportItems.limit;
    const stripped = new Set<number>();
    if (reportLimit !== undefined) {
      let rank = 0;
      for (const stored of list) {
        if (stored.event.type !== "report") continue;
        rank += 1;
        if (rank > reportLimit) stripped.add(stored.sequence);
      }
    }
    // sequence and array subscript are identical in the memory implementation (appendEvent is allocated using list.length), but here it is still
    // sequence comparison instead of offset by subscript: cursor's semantics are "strictly greater than the sequence", and so is the SQLite side
    // `where sequence > ?`. Both sides share the same contract test, and the semantics must be the same word-for-word.
    const types = opts.types;
    const after = opts.afterSequence;
    const filtered = list.filter(
      (e) =>
        (types === "all" || types.includes(e.event.type)) &&
        (after === undefined || e.sequence > after),
    );
    const limited =
      opts.limit === undefined ? filtered : filtered.slice(0, Math.max(0, opts.limit));
    return limited.map((stored) => {
      const copy = clone(stored);
      if (stripped.has(stored.sequence)) delete (copy.event as { item?: unknown }).item;
      return copy;
    });
  }

  private requireActorBucket(runId: string): Map<string, ActorRecord> {
    const bucket = this.actors.get(runId);
    if (bucket === undefined) throw new Error(`journal: unknown run ${runId}`);
    return bucket;
  }

  private requireNodeBucket(runId: string): Map<string, NodeRecord> {
    const bucket = this.nodes.get(runId);
    if (bucket === undefined) throw new Error(`journal: unknown run ${runId}`);
    return bucket;
  }
}

/**
 * The number of UTF-8 serialized bytes in a row of `result`, the same as `octet_length(result_json)` on the SQLite side
 * (`result_json` is `JSON.stringify(result)`). Rows with no results are counted as 0.
 */
function resultBytes(node: NodeRecord): number {
  if (node.result === undefined) return 0;
  const text = JSON.stringify(node.result);
  return text === undefined ? 0 : new TextEncoder().encode(text).length;
}

/** Prefix rules for `maxResultBytes`: Adding one more row will end when it exceeds the limit, and the first row will always be included (same as the SQLite side). */
function withinBytes(nodes: readonly NodeRecord[], maxResultBytes: number): NodeRecord[] {
  const kept: NodeRecord[] = [];
  let total = 0;
  for (const node of nodes) {
    const bytes = resultBytes(node);
    if (kept.length > 0 && total + bytes > maxResultBytes) break;
    kept.push(node);
    total += bytes;
  }
  return kept;
}
