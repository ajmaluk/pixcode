import { createStore, type StoreApi } from "zustand/vanilla";
import type { ExtensionGrantsSnapshot } from "@pixcode/shared/extension-host";
import type { IExtensionGrantsService } from "@pixcode/services";
import { logger } from "@/logger.js";

// The Renderer side only holds the latest copy of the authorization status (docs/plugins/extension-host.md §17.7). owner is of Window Host
// extensions-service (grants.json): Replace the first copy of each subscription in its entirety, and only accept rev larger ones thereafter.
// One store per IExtensionGrantsService; the first user subscribes and the last one unsubscribes when released.

export interface ExtensionGrantsState {
  snapshot: ExtensionGrantsSnapshot | null;
}

const EMPTY_STATE: ExtensionGrantsState = { snapshot: null };

export interface ExtensionGrantsStore {
  readonly store: StoreApi<ExtensionGrantsState>;
  /** Return the release function; unsubscribe when the reference count reaches zero. */
  retain(): () => void;
}

const stores = new WeakMap<IExtensionGrantsService, ExtensionGrantsStore>();

export function getExtensionGrantsStore(service: IExtensionGrantsService): ExtensionGrantsStore {
  const existing = stores.get(service);
  if (existing) return existing;
  const store = createStore<ExtensionGrantsState>(() => EMPTY_STATE);
  let refs = 0;
  let subscription: { dispose(): void } | null = null;
  const entry: ExtensionGrantsStore = {
    store,
    retain() {
      refs += 1;
      if (refs === 1) {
        let first = true;
        subscription = service.onDynamicGrants(undefined)((snapshot) => {
          const current = store.getState().snapshot;
          if (!first && current && snapshot.rev <= current.rev) return;
          first = false;
          // The authorization status is only updated when authorization, revocation, or plug-in list changes, and the frequency is low. Only the quantity is recorded, not the plug-in name.
          logger.lifecycle.info("[extension-slots] grants", {
            rev: snapshot.rev,
            plugins: snapshot.plugins.length,
            needsConsent: snapshot.plugins.filter((plugin) => plugin.status === "needs-consent")
              .length,
          });
          store.setState({ snapshot });
        });
      }
      let released = false;
      return () => {
        if (released) return;
        released = true;
        refs -= 1;
        if (refs > 0) return;
        subscription?.dispose();
        subscription = null;
        store.setState(EMPTY_STATE);
      };
    },
  };
  stores.set(service, entry);
  return entry;
}
