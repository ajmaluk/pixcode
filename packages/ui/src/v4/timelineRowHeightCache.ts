// Virtual scrolling core: v4 timeline row-height cache (pure data structure, no DOM/React dependencies).
//
// Why it is needed: @tanstack/react-virtual's own measurementsCache caches by itemKey,
// Rows are unloaded/remounted within the window without losing measurements; however, when the streaming row height continues to grow, the virtualizer resets
// (rows array reconstruction, component StrictMode rehang, error state ↔ timeline switching) will clear the cache
// The fixed value of estimateSize causes the scroll bar to jump and the bottom anchor to jitter. Here is the stability of render unit
// key (turnId) creates a layer of persistent cache within the component instance for the key to ensure "line unloading and re-mounting to ensure high caching".
//

/** Estimated bottom height of unmeasured rows (consistent with old ConversationTimeline's ROW_ESTIMATE_PX). */
export const DEFAULT_ROW_HEIGHT_ESTIMATE_PX = 72;

/** Cache upper limit: prevent memory expansion for very long sessions; eliminate rows that have not been written for the longest time (write order ≈ row order, old rows are eliminated first). */
export const MAX_ROW_HEIGHT_CACHE_ENTRIES = 4000;

export type TimelineRowHeightCacheKey = string | number;

export class TimelineRowHeightCache {
  private readonly sizes = new Map<TimelineRowHeightCacheKey, number>();

  constructor(private readonly maxEntries: number = MAX_ROW_HEIGHT_CACHE_ENTRIES) {}

  get size(): number {
    return this.sizes.size;
  }

  /** Record a true measurement. Repeated writes refresh the elimination order (active rows are not eliminated). */
  set(key: TimelineRowHeightCacheKey, heightPx: number): void {
    if (!Number.isFinite(heightPx) || heightPx <= 0) {
      return;
    }
    // Map iteration order = insertion order; delete first and then insert to move the row to the "latest" end.
    this.sizes.delete(key);
    this.sizes.set(key, heightPx);
    while (this.sizes.size > this.maxEntries) {
      const oldest = this.sizes.keys().next();
      if (oldest.done) break;
      this.sizes.delete(oldest.value);
    }
  }

  get(key: TimelineRowHeightCacheKey): number | undefined {
    return this.sizes.get(key);
  }

  /** estimateSize entry: Use measurement if there is measurement, fall back to estimate value if there is no measurement. */
  estimate(
    key: TimelineRowHeightCacheKey | undefined,
    fallbackPx: number = DEFAULT_ROW_HEIGHT_ESTIMATE_PX,
  ): number {
    if (key === undefined) return fallbackPx;
    return this.sizes.get(key) ?? fallbackPx;
  }

  /** Overall reset when session switching (turnId cannot be assumed to be globally unique between different sessions). */
  clear(): void {
    this.sizes.clear();
  }
}
