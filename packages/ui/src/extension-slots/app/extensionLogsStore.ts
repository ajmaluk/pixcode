import { createStore, type StoreApi } from "zustand/vanilla";
import type { ExtensionLogEntry, ExtensionLogsSnapshot } from "@pixcode/shared/extension-host";
import type { IExtensionsService } from "@pixcode/services";
import { logger } from "@/logger.js";
import { appendExtensionLogs } from "@/extension-slots/domain/logSelectors.js";

// Renderer's extension log store (docs/plugins/extension-host.md §16.8). The only owner of the buffer is Main's supervisor,
// Here only its nearest projection is held:
// 1. First subscribe to onDynamicLogs, and then use getLogs({}) to get the entire snapshot; queue up the batches that arrived during the snapshot, and press seq to merge them after returning the package.
// 2. If the first item in the batch is exactly lastSeq + 1, add it; if it is larger, it means there is something missing in the middle (such as Window Host reconnection).
//    Discard this batch and fill it up with getLogs({ sinceSeq: lastSeq }) (this batch is included in the return packet). The return packet shall prevail: entries squeezed out by the buffer will not be replenished.
// 3. If the snapshot fails, discard the queued batch and take it again when the next batch arrives. No need to retry regularly.
// One store per IExtensionsService: the first log label is subscribed when it is mounted, and the last one is unsubscribed when it is unmounted.

export interface ExtensionLogsState {
  /** In ascending order by seq, up to EXTENSION_LOG_BUFFER_LIMIT items, excluding cleared parts. */
  entries: ExtensionLogEntry[];
  /** The first snapshot has arrived. */
  loaded: boolean;
}

export interface ExtensionLogsStore {
  readonly store: StoreApi<ExtensionLogsState>;
  /** Return the release function; unsubscribe and discard the entry when the reference count reaches zero. */
  retain(): () => void;
  /** Clear view only: record the last seq, and only keep updated entries thereafter. Retained across retains until the Renderer is reloaded. */
  clear(): void;
}

const EMPTY_STATE: ExtensionLogsState = { entries: [], loaded: false };

const stores = new WeakMap<IExtensionsService, ExtensionLogsStore>();

export function getExtensionLogsStore(service: IExtensionsService): ExtensionLogsStore {
  const existing = stores.get(service);
  if (existing) return existing;
  const store = createStore<ExtensionLogsState>(() => EMPTY_STATE);
  let refs = 0;
  let subscription: { dispose(): void } | null = null;
  /** The last seq merged; null means there is no snapshot yet. */
  let lastSeq: number | null = null;
  /** seq when "clearing". seq increases monotonically during the lifetime of Main, so it remains valid across retains. */
  let clearedThroughSeq = 0;
  let fillInFlight = false;
  let queued: ExtensionLogEntry[][] = [];
  /** Each subscription generation: Return packets arriving after release are discarded. */
  let epoch = 0;

  const keepVisible = (entries: readonly ExtensionLogEntry[]) =>
    entries.filter((entry) => entry.seq > clearedThroughSeq);

  const receive = (batch: ExtensionLogEntry[]) => {
    if (fillInFlight || lastSeq === null) {
      queued.push(batch);
      if (!fillInFlight) fill();
      return;
    }
    const since = lastSeq;
    const fresh = batch.filter((entry) => entry.seq > since);
    if (fresh.length === 0) return;
    if (fresh[0]!.seq !== since + 1) {
      // Discontinuous: The intermediate entries are not received (Main does not push during Window Host reconnection). This batch is included in the replenishment package.
      logger.lifecycle.info("[extension-slots] logs gap; filling", {
        lastSeq: since,
        nextSeq: fresh[0]!.seq,
      });
      fill();
      return;
    }
    lastSeq = fresh[fresh.length - 1]!.seq;
    const visible = keepVisible(fresh);
    if (visible.length > 0) {
      store.setState((state) => ({ entries: appendExtensionLogs(state.entries, visible) }));
    }
  };

  const applySnapshot = (since: number | null, snapshot: ExtensionLogsSnapshot) => {
    if (since === null) {
      store.setState({
        entries: appendExtensionLogs([], keepVisible(snapshot.entries)),
        loaded: true,
      });
      // Snapshots are only taken when opening tags and completion, and the frequency is low.
      logger.lifecycle.info("[extension-slots] logs snapshot", {
        entries: snapshot.entries.length,
        lastSeq: snapshot.lastSeq,
      });
    } else {
      const visible = keepVisible(snapshot.entries.filter((entry) => entry.seq > since));
      if (visible.length > 0) {
        store.setState((state) => ({ entries: appendExtensionLogs(state.entries, visible) }));
      }
      logger.lifecycle.info("[extension-slots] logs filled", {
        sinceSeq: since,
        entries: snapshot.entries.length,
        lastSeq: snapshot.lastSeq,
      });
    }
    lastSeq = Math.max(since ?? 0, snapshot.lastSeq);
  };

  function fill() {
    if (fillInFlight) return;
    fillInFlight = true;
    const since = lastSeq;
    const myEpoch = epoch;
    service.getLogs(since === null ? {} : { sinceSeq: since }).then(
      (snapshot) => {
        if (myEpoch !== epoch) return;
        fillInFlight = false;
        applySnapshot(since, snapshot);
        const pending = queued;
        queued = [];
        for (const batch of pending) receive(batch);
      },
      (error: unknown) => {
        if (myEpoch !== epoch) return;
        fillInFlight = false;
        // The return package will bring all the items, and the queued batches are useless; they will be picked up when the next batch arrives.
        queued = [];
        logger.lifecycle.warn("[extension-slots] logs snapshot failed", {
          sinceSeq: since,
          message: error instanceof Error ? error.message : String(error),
        });
      },
    );
  }

  const entry: ExtensionLogsStore = {
    store,
    retain() {
      refs += 1;
      if (refs === 1) {
        epoch += 1;
        // Subscribe first and then take the snapshot: the batches during the snapshot are queued and will not be missed.
        subscription = service.onDynamicLogs(undefined)(receive);
        fill();
      }
      let released = false;
      return () => {
        if (released) return;
        released = true;
        refs -= 1;
        if (refs > 0) return;
        subscription?.dispose();
        subscription = null;
        epoch += 1;
        lastSeq = null;
        fillInFlight = false;
        queued = [];
        store.setState(EMPTY_STATE);
      };
    },
    clear() {
      const entries = store.getState().entries;
      clearedThroughSeq = Math.max(
        clearedThroughSeq,
        lastSeq ?? 0,
        entries[entries.length - 1]?.seq ?? 0,
      );
      store.setState({ entries: [] });
    },
  };
  stores.set(service, entry);
  return entry;
}
