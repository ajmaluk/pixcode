import { createStore, type StoreApi } from "zustand/vanilla";
import {
  applyContributionMessage,
  type ContributionSnapshot,
  type ExtensionStaticTable,
} from "@pixcode/shared/extension-host";
import type { ExtensionsContributionsMessage, IExtensionsService } from "@pixcode/services";
import { logger } from "@/logger.js";
import type { ExtensionSlotsSources } from "@/extension-slots/contract.js";

// The Renderer side only holds the latest of the three copies of data (docs/plugins/extension-host.md §3.4, §16.1):
// - Static table (owner: Window Host): press rev to replace the entire table.
// - Contribution table snapshot (owner: expansion process): Replace the entire copy according to gen/rev. The increment is only used to update this snapshot. Old generations and expired revs are discarded.
// - Extended process status (owner: Main): Replace the entire process.
// One store per IExtensionsService; the first user subscribes to service events, and the last user unsubscribes when released.

export type ExtensionSlotsState = ExtensionSlotsSources;

const EMPTY_STATE: ExtensionSlotsState = { table: null, snapshot: null, status: null };

export interface ExtensionSlotsStore {
  readonly store: StoreApi<ExtensionSlotsState>;
  /** Return the release function; unsubscribe when the reference count reaches zero. */
  retain(): () => void;
}

const stores = new WeakMap<IExtensionsService, ExtensionSlotsStore>();

export function reduceContributionsMessage(
  current: ContributionSnapshot | null,
  message: Exclude<ExtensionsContributionsMessage, { kind: "static" }>,
): ContributionSnapshot | null | undefined {
  if (message.kind === "detached") return null;
  // undefined means discard (keep the original state).
  return applyContributionMessage(current, message) ?? undefined;
}

/**
 * Merging rules for static tables: The first copy of each subscription is replaced in its entirety (it is the current value of Window Host); thereafter only rev larger ones are accepted.
 * undefined means discarded.
 */
export function reduceStaticTable(
  current: ExtensionStaticTable | null,
  next: ExtensionStaticTable,
  firstOfSubscription: boolean,
): ExtensionStaticTable | undefined {
  if (firstOfSubscription || !current || next.rev > current.rev) return next;
  return undefined;
}

export function getExtensionSlotsStore(service: IExtensionsService): ExtensionSlotsStore {
  const existing = stores.get(service);
  if (existing) return existing;
  const store = createStore<ExtensionSlotsState>(() => EMPTY_STATE);
  let refs = 0;
  let subscriptions: Array<{ dispose(): void }> = [];
  const entry: ExtensionSlotsStore = {
    store,
    retain() {
      refs += 1;
      if (refs === 1) {
        let firstTable = true;
        subscriptions = [
          service.onDynamicContributions(undefined)((message) => {
            if (message.kind === "static") {
              const table = reduceStaticTable(store.getState().table, message.table, firstTable);
              firstTable = false;
              if (!table) return;
              // The static table is only reread when the plug-in list changes and is reloaded, and the frequency is low.
              logger.lifecycle.info("[extension-slots] static table", {
                rev: table.rev,
                plugins: table.plugins.length,
                items: table.plugins.reduce((count, plugin) => count + plugin.slotItems.length, 0),
              });
              store.setState({ table });
              return;
            }
            const next = reduceContributionsMessage(store.getState().snapshot, message);
            if (next === undefined) return;
            if (message.kind !== "delta") {
              // Snapshots and disconnections only occur when status changes, with low frequency; increments (up to 2 times per second during streaming) are not logged.
              logger.lifecycle.info(
                "[extension-slots] contributions",
                next
                  ? { gen: next.gen, rev: next.rev, extensions: next.extensions.length }
                  : "detached",
              );
            }
            store.setState({ snapshot: next });
          }),
          service.onDynamicHostStatus(undefined)((status) => {
            logger.lifecycle.info("[extension-slots] host status", status);
            store.setState({ status });
          }),
        ];
      }
      let released = false;
      return () => {
        if (released) return;
        released = true;
        refs -= 1;
        if (refs > 0) return;
        for (const subscription of subscriptions) subscription.dispose();
        subscriptions = [];
        store.setState(EMPTY_STATE);
      };
    },
  };
  stores.set(service, entry);
  return entry;
}
