/**
 * Replay's **settlement order gate** (docs/execution-engine.md "Replaying the settle order").
 *
 * The site sequence number is the counter when the call arrives, so every journal call made by a branch after await **,
 * The numbering is based on the order in which fanouts are completed, not the order in which scripts are initiated. That sequence is for wall clock, there is nothing in the node row
 * Can reproduce it: release cache settlement in admission order, replayed `Promise.all` will run continuations in array order, the first one after join
 * `report` then got the serial number given by the journal to "the branch that was run first", and run died in its own defensive verification.
 * (`InputHashMismatch`), which is pointed out as undefined but is a pure script. 2026-09-17 Real offer: five-way parallel survey,
 * Complete the sequence 1, 4, 2, 5, 3, resume on report#2@2.
 *
 * So resume replays **scheduling**, not just the answer: this gate holds the first-born settlement sequence, and the settlement that hits the cache is at the release point
 * Suspend until everything preceding it has been released. Instances outside the sequence are allowed directly - the gate only restricts those for which it has evidence.
 * Therefore, the old journal (events older than this rule) revert to the original behavior, and it is impossible to lock a run that it knows nothing about.
 */

import { isArtifactPresetOp } from "../facade/registry.js";
import { NODE_KINDS, type RunEventType } from "./journal-read-types.js";
import type { InstanceRef, JournalStorePort, NodeKind, NodeRecord, RunEvent } from "./types.js";
import { refToString } from "./types.js";

/**
 * A promise of node kind will be fulfilled during replay: except `report` (void) and `artifact` (depending on the member family,
 * See all but {@link claimsOnReplay}). Derived from {@link NODE_KINDS}: the new kind is counted by default.
 */
export const REPLAY_WORK_KINDS: readonly NodeKind[] = NODE_KINDS.filter(
  (kind) => kind !== "report" && kind !== "artifact",
);

/** The settlement sequence only looks at these three events ({@link settledInstanceKey}), and the other events do not need to be read out. */
const SETTLE_EVENT_TYPES: readonly RunEventType[] = [
  "node-settled",
  "artifact-published",
  "artifact-failed",
];

/**
 * The node rows required in the settlement sequence: the work row **without results** (only look at kind/status/coordinates), the product rows with results (member families are in
 * on `result.kind`, while the product rows are bounded: 32 ids × 16 versions per id). None of the report lines are read - they are never claimed
 * Gate, and a run can have 65,536 entries (docs/execution-engine.md "Reading the journal").
 */
export function readReplayRows(
  journal: JournalStorePort,
  runId: string,
): { workRows: NodeRecord[]; artifactRows: NodeRecord[] } {
  return {
    workRows: journal.listNodes(runId, { kinds: REPLAY_WORK_KINDS, withResult: false }),
    artifactRows: journal.listNodes(runId, { kinds: ["artifact"], withResult: true }),
  };
}

export class ReplaySettleOrder {
  /** Instance key → its position in the firstborn settlement order. */
  private readonly position: ReadonlyMap<string, number>;
  /** Which bit has been released (the cursor of the sequence table). */
  private cursor = 0;
  /** Have arrived and are waiting for the releasing action of their own One. */
  private readonly parked = new Map<string, () => void>();
  /** It is the release action (FIFO, see {@link enqueue}) that has been turned and queued in the microtask waiting for delivery. */
  private queue: Array<() => void> = [];
  private flushing = false;
  /** run The gate is permanently opened after settlement (see {@link open}). */
  private opened = false;

  constructor(private readonly order: readonly string[] = []) {
    const position = new Map<string, number>();
    order.forEach((key, index) => position.set(key, index));
    this.position = position;
  }

  static empty(): ReplaySettleOrder {
    return new ReplaySettleOrder([]);
  }

  /** First-born settlement order (for diagnostic and testing purposes). */
  recorded(): readonly string[] {
    return this.order;
  }

  /**
   * Release a replay hit in an orderly manner. There is no such instance in the table (new call, old journal), the gate is open,
   * Or execute it immediately when its position has been passed; otherwise, it hangs and waits for its turn.
   */
  hold(instance: InstanceRef, release: () => void): void {
    const key = refToString(instance);
    const at = this.position.get(key);
    if (this.opened || at === undefined || at < this.cursor) {
      release();
      return;
    }
    this.parked.set(key, release);
    this.pump();
  }

  /**
   * Delivery is always later than the call that generated this promise: the action is released from the advanced queue and executed one microtask later.
   *
   * Without this jump, the order is reversed: each branch in `Promise.all` initiates its own call in the same synchronization slice.
   * The release of the leader of the queue will occur synchronously in its own `ask()` - its `await` has not been hung up at that time, so
   * Its continuation is ranked behind the one that was "hanged earlier and just cashed in by this pump". The microtask jump makes all `await`
   * Hang it first, and the delivery order is therefore the release order. This is not a clock: the jump is a definite step, the queue is a FIFO.
   */
  private enqueue(release: () => void): void {
    this.queue.push(release);
    if (this.flushing) return;
    this.flushing = true;
    queueMicrotask(() => this.flush());
  }

  /** Execute the scheduled delivery according to FIFO (the queue will run empty, so repeated calls are safe). */
  private flush(): void {
    this.flushing = false;
    const batch = this.queue;
    this.queue = [];
    for (const release of batch) release();
  }

  /**
   * run settlement: the gate is permanently opened, and the pending ones are released in the order of recording.
   *
   * The consequence of not letting go is that the promise on the script side will never be fulfilled - the sandbox will be closed immediately in the harness, but in the same process
   * There was a hang in the script-running assembly (engine test, `EvalWorkflowSnippet`). It is safe to release after settlement:
   * The engine is markSettled and each host path starts with `isRunSettled()`.
   */
  open(): void {
    if (this.opened) return;
    this.opened = true;
    // The queued ones will be released in order first: the settlement path will call this method before `run-settled` ****, and the batch will be released simultaneously.
    // The hit event therefore does not fall behind the final state event. At this moment, the await of each pending item has already been stabilized, and there is no need to jump again.
    this.flush();
    for (let i = this.cursor; i < this.order.length; i++) {
      const key = this.order[i];
      if (key === undefined) continue;
      const release = this.parked.get(key);
      if (release === undefined) continue;
      this.parked.delete(key);
      release();
    }
    this.cursor = this.order.length;
    // Keys outside the sequence table are never parked, and this round is theoretically empty; all are cleared, and no unfulfilled promises are left.
    const leftovers = [...this.parked.values()];
    this.parked.clear();
    for (const release of leftovers) release();
  }

  /** The cursor can go as far forward as it can: Release it when the head of the team is reached, and then look at the next one. */
  private pump(): void {
    while (this.cursor < this.order.length) {
      const key = this.order[this.cursor];
      if (key === undefined) break;
      const release = this.parked.get(key);
      if (release === undefined) break;
      this.parked.delete(key);
      this.cursor++;
      this.enqueue(release);
    }
  }
}

/**
 * Restore firstborn settlement order from run's own event log.
 *
 * The source of fact is events rather than new columns: the settlement sequence is **already** itemized in `dwf_event`, which is the same as the journal row
 * Write to the library; no migration is required to read it back, and the journal that was run before this rule can be resumed immediately (258 runs in the local library
 * There are 54 stuck on this shape). The same path `recoverImportClosure` has already been traveled (zero schema changes from event
 * The order is restored and the door is closed).
 *
 * Only the one settled for the first time of each instance is collected: the replayed life will send cached events again in the order of release of this gate, and the first time will be taken.
 * Therefore, it is stable across lives, and the same table will be restored in the third life.
 *
 * Only the "final state line that will fulfill a promise during replay" is left in the table: `report` is void, and the preset product declaration is synchronous. The two
 * It will never be claimed, and if it is left in the table, the cursor will be blocked; if the row of `running` is still processed by live execution again, it will not be claimed.
 */
export function recoverSettleOrder(
  journal: JournalStorePort,
  runId: string,
  /** The node lines that have been read (the resume branch of the engine originally has to read them once, so passing them in will save the second reading). */
  nodes: readonly NodeRecord[] = Object.values(readReplayRows(journal, runId)).flat(),
): ReplaySettleOrder {
  const claimable = new Set<string>();
  for (const node of nodes) {
    if (node.status !== "completed" && node.status !== "failed") continue;
    if (!claimsOnReplay(node)) continue;
    claimable.add(refToString(node));
  }
  if (claimable.size === 0) return ReplaySettleOrder.empty();

  const order: string[] = [];
  const seen = new Set<string>();
  for (const { event } of journal.listEvents(runId, {
    types: SETTLE_EVENT_TYPES,
    reportItems: { limit: 0 },
  })) {
    const key = settledInstanceKey(event);
    if (key === undefined || seen.has(key) || !claimable.has(key)) continue;
    seen.add(key);
    order.push(key);
  }
  return new ReplaySettleOrder(order);
}

/** Settlement event → the instance key it settles; undefined if it is not a settlement event. */
function settledInstanceKey(event: RunEvent): string | undefined {
  if (
    event.type === "node-settled" ||
    event.type === "artifact-published" ||
    event.type === "artifact-failed"
  ) {
    return refToString(event.instance);
  }
  return undefined;
}

/**
 * Will this line, when replayed, fulfill a promise that the script can wait for.
 * The ask / world node will; `report` will not (void); the product row depends on the member family - the content member is the effect (async),
 * Preset claims are synchronous, and only the former will claim the gate. Failed product lines may only come from content members (declared without reject channels).
 */
function claimsOnReplay(node: NodeRecord): boolean {
  if (node.kind === "report") return false;
  if (node.kind !== "artifact") return true;
  if (node.status === "failed") return true;
  const kind = (node.result as { kind?: unknown } | undefined)?.kind;
  return typeof kind === "string" && !isArtifactPresetOp(kind);
}

/**
 * Cashing a replay hit subject to the order gate: executing `settle` on its turn and cashing/rejecting as a result.
 * What is given is the promise path (world node and content product); the release of ask is a callback, directly use {@link ReplaySettleOrder.hold}.
 */
export function heldResolution<T>(
  hold: (instance: InstanceRef, release: () => void) => void,
  instance: InstanceRef,
  settle: () => T,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    hold(instance, () => {
      try {
        resolve(settle());
      } catch (cause) {
        reject(cause);
      }
    });
  });
}
