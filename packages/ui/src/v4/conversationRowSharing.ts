// Conversation row structural sharing (docs/performance/conversation-row-structural-sharing.md).
//
// Bug reason: When the store receives the entire snapshot / row.upserted, it replaces it with the newly deserialized row object. History
// There is zero sharing between snapshots; the SessionPane closure chain will retain hundreds of historical snapshots, the same 200KB
// The tool inputText therefore stores more than a hundred copies in the heap. Here, replace the "equal value depth" part in the UI store layer.
// The old reference only reuses the identity and does not change the semantics, so it does not enter @pixcode/shared's apply (client-side apply does not add semantic branches).
import type { ConversationRow } from "@pixcode/shared/pixcode-protocol-v4";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

/**
 * Return a value that is deeply equal to next, and try to reuse the equal parts of prev: if the whole is equal, return prev, and when the parts are equal
 * The new shell hangs back the subvalue of prev (including the old string reference with the same content). Never modify next - it may be the same as
 * Other snapshots produced by apply share structures. Only recursive JSON form (plain object / array).
 */
export function shareStructure<T>(prev: unknown, next: T): T {
  if (Object.is(prev, next)) return prev as T;
  if (Array.isArray(next)) {
    if (!Array.isArray(prev)) return next;
    let allPrev = prev.length === next.length;
    let changed = false;
    const out = next.map((item: unknown, index) => {
      const shared = index < prev.length ? shareStructure(prev[index], item) : item;
      if (shared !== item) changed = true;
      if (index >= prev.length || shared !== prev[index]) allPrev = false;
      return shared;
    });
    if (allPrev) return prev as T;
    return (changed ? out : next) as T;
  }
  if (isPlainObject(next)) {
    if (!isPlainObject(prev)) return next;
    const keys = Object.keys(next);
    let allPrev = keys.length === Object.keys(prev).length;
    let changed = false;
    const out: Record<string, unknown> = {};
    for (const key of keys) {
      const item = next[key];
      const hasPrev = Object.hasOwn(prev, key);
      const shared = hasPrev ? shareStructure(prev[key], item) : item;
      if (shared !== item) changed = true;
      if (!hasPrev || shared !== prev[key]) allPrev = false;
      out[key] = shared;
    }
    if (allPrev) return prev as T;
    return (changed ? out : next) as T;
  }
  // Original value: The string with the same content is replaced by the prev reference, making the copy of next available for GC.
  return (typeof next === "string" && prev === next ? prev : next) as T;
}

/**
 * Cross-store row pool: held by SessionDataLayer, the life cycle is longer than that of a single store (keep-warm expires cold open
 * A new store will be created, but old snapshots may still be retained, allowing new rows to reuse them). Only holds WeakRef, does not extend row life.
 */
export class ConversationRowPool {
  private readonly rows = new Map<string, WeakRef<ConversationRow>>();
  private readonly registry = new FinalizationRegistry<{
    key: string;
    ref: WeakRef<ConversationRow>;
  }>(({ key, ref }) => {
    // Only delete entries that still point to recycled rows to avoid accidentally deleting new rows registered later with the same key.
    if (this.rows.get(key) === ref) this.rows.delete(key);
  });

  private key(topic: string, rowId: number): string {
    return `${topic}\u0000${rowId}`;
  }

  /** Only register without comparison: the new string of streaming row.delta is inherently new, and frame-by-frame deep comparison is pure overhead. */
  remember(topic: string, row: ConversationRow): void {
    const key = this.key(topic, row.rowId);
    if (this.rows.get(key)?.deref() === row) return;
    const ref = new WeakRef(row);
    this.rows.set(key, ref);
    this.registry.register(row, { key, ref });
  }

  shareRow(topic: string, row: ConversationRow): ConversationRow {
    const prev = this.rows.get(this.key(topic, row.rowId))?.deref();
    const shared = prev ? shareStructure(prev, row) : row;
    this.remember(topic, shared);
    return shared;
  }

  /** Shared row by row; each row is the same as the same prevWindow row and reuses the prevWindow array. */
  shareWindow(
    topic: string,
    rows: ConversationRow[],
    prevWindow?: readonly ConversationRow[],
  ): ConversationRow[] {
    let allPrev = prevWindow !== undefined && prevWindow.length === rows.length;
    let changed = false;
    const out = rows.map((row, index) => {
      const shared = this.shareRow(topic, row);
      if (shared !== row) changed = true;
      if (allPrev && shared !== prevWindow![index]) allPrev = false;
      return shared;
    });
    if (allPrev) return prevWindow as ConversationRow[];
    return changed ? out : rows;
  }
}
