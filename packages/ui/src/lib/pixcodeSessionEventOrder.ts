import type { PixCodeSessionEvent } from "@pixcode/shared";

const MAX_TRACKED_SESSION_EVENT_IDS = 10_000;

export interface PixCodeSessionEventGap {
  expectedSeq: number;
  receivedSeq: number;
}

export interface PixCodeSessionEventOrderResult {
  duplicate?: boolean;
  gap?: PixCodeSessionEventGap;
  readyEvents: PixCodeSessionEvent[];
}

export interface PixCodeSessionEventOrderGate {
  clearPendingAfterGap(): void;
  getGap(): PixCodeSessionEventGap | undefined;
  markSnapshotSeq(
    seq: number,
    options?: { preservePendingEvents?: boolean },
  ): PixCodeSessionEvent[];
  push(event: PixCodeSessionEvent): PixCodeSessionEventOrderResult;
  releasePendingAfterGap(options?: {
    preserve?: (event: PixCodeSessionEvent) => boolean;
  }): PixCodeSessionEvent[];
}

function rememberBoundedId(ids: Set<string>, order: string[], id: string): boolean {
  if (ids.has(id)) {
    return false;
  }
  ids.add(id);
  order.push(id);
  while (order.length > MAX_TRACKED_SESSION_EVENT_IDS) {
    const removed = order.shift();
    if (removed) {
      ids.delete(removed);
    }
  }
  return true;
}

export function createPixCodeSessionEventOrderGate(): PixCodeSessionEventOrderGate {
  const deliveredEventIds = new Set<string>();
  const deliveredEventIdOrder: string[] = [];
  const pendingEvents = new Map<number, PixCodeSessionEvent>();
  let nextSeq: number | null = null;

  const drainReadyEvents = (): PixCodeSessionEvent[] => {
    if (nextSeq === null) {
      return [];
    }
    const readyEvents: PixCodeSessionEvent[] = [];
    while (nextSeq !== null) {
      const event = pendingEvents.get(nextSeq);
      if (!event) {
        break;
      }
      pendingEvents.delete(nextSeq);
      readyEvents.push(event);
      nextSeq += 1;
    }
    return readyEvents;
  };

  const currentGap = (): PixCodeSessionEventGap | undefined => {
    if (nextSeq === null || pendingEvents.size === 0) {
      return undefined;
    }
    const receivedSeq = Math.min(...pendingEvents.keys());
    return receivedSeq > nextSeq
      ? {
          expectedSeq: nextSeq,
          receivedSeq,
        }
      : undefined;
  };

  return {
    clearPendingAfterGap() {
      pendingEvents.clear();
      nextSeq = null;
    },

    getGap() {
      return currentGap();
    },

    markSnapshotSeq(seq: number, options: { preservePendingEvents?: boolean } = {}) {
      if (seq < 0) {
        return [];
      }
      const nextSnapshotSeq = seq + 1;
      if (options.preservePendingEvents) {
        // Bugfix: The eventSeq of running snapshot can only indicate that the control status has been chased here, but it does not mean
        // The streaming text/thoughts have been written to the snapshot. Deltas that have arrived but have not yet been released need to be handed over to
        // UI consumption, otherwise the first text before the snapshot water level will be swallowed when switching sessions.
        const preservedEvents = Array.from(pendingEvents.values())
          .filter((event) => event.seq < nextSnapshotSeq)
          .sort((left, right) => left.seq - right.seq);
        for (const event of preservedEvents) {
          pendingEvents.delete(event.seq);
        }
        nextSeq = nextSeq === null ? nextSnapshotSeq : Math.max(nextSeq, nextSnapshotSeq);
        return [...preservedEvents, ...drainReadyEvents()];
      }
      nextSeq = nextSeq === null ? nextSnapshotSeq : Math.max(nextSeq, nextSnapshotSeq);
      for (const pendingSeq of pendingEvents.keys()) {
        if (pendingSeq < nextSeq) {
          pendingEvents.delete(pendingSeq);
        }
      }
      return drainReadyEvents();
    },

    push(event: PixCodeSessionEvent) {
      if (event.seq <= 0) {
        return { readyEvents: [event] };
      }
      if (!rememberBoundedId(deliveredEventIds, deliveredEventIdOrder, event.eventId)) {
        return { duplicate: true, readyEvents: [] };
      }
      if (nextSeq === null) {
        nextSeq = event.seq;
      }
      if (event.seq < nextSeq || pendingEvents.has(event.seq)) {
        return { duplicate: true, readyEvents: [] };
      }
      pendingEvents.set(event.seq, event);
      return {
        gap: currentGap(),
        readyEvents: drainReadyEvents(),
      };
    },

    releasePendingAfterGap(options = {}) {
      const pending = Array.from(pendingEvents.values()).sort(
        (left, right) => left.seq - right.seq,
      );
      pendingEvents.clear();
      nextSeq = null;
      return options.preserve ? pending.filter(options.preserve) : [];
    },
  };
}
