import type { QueueItem, QueueState } from "@pixcode/shared/pixcode-protocol-v4";

export interface PendingGuideQueueProjection {
  pendingGuides: readonly QueueItem[];
  visibleQueue: QueueState;
}

/**
 * CLI uses the same queue fact to reliably host guide and future queue; the old UI renders directly
 * queue.items, causing the guide waiting for model-step injection to be mistakenly drawn as the next round of messages. Here we only rely on authority
 * admitted delivery is displayed in a diversion, and the accepted input status is not copied or rewritten.
 */
export function projectPendingGuideQueue(queue: QueueState): PendingGuideQueueProjection {
  const pendingGuides: QueueItem[] = [];
  const visibleItems: QueueItem[] = [];
  for (const item of queue.items) {
    if (item.delivery.admitted === "guide") {
      pendingGuides.push(item);
    } else {
      visibleItems.push(item);
    }
  }
  return {
    pendingGuides,
    visibleQueue:
      visibleItems.length === queue.items.length ? queue : { ...queue, items: visibleItems },
  };
}
