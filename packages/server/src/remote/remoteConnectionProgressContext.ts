import { sanitizeRemoteConnectionLog } from "@pixcode/shared";
import { AsyncLocalStorage } from "node:async_hooks";

export type RemoteConnectionProgressLevel = "info" | "warn" | "error";

export interface RemoteConnectionProgressEvent {
  requestId: string;
  level: RemoteConnectionProgressLevel;
  args: unknown[];
}

interface RemoteConnectionProgressStore {
  requestId: string;
  active: boolean;
}

/**
 * Binds remote connection logs produced concurrently inside the shared Host to each requestId.
 *
 * After merging remote connections into the window-scoped Host, process labels no longer identify a single remote connection,
 * and Main cannot tell which connection a log on shared stdout belongs to. AsyncLocalStorage preserves async call-chain context
 * while closing reporting after the connection Promise settles, preventing late logs from long-lived streams from polluting the connection panel.
 */
export function createRemoteConnectionProgressContext(options: {
  emit: (event: RemoteConnectionProgressEvent) => void;
}) {
  const storage = new AsyncLocalStorage<RemoteConnectionProgressStore>();

  return {
    async run<T>(requestId: string, task: () => Promise<T>): Promise<T> {
      const store: RemoteConnectionProgressStore = { requestId, active: true };
      return storage.run(store, async () => {
        try {
          return await task();
        } finally {
          store.active = false;
        }
      });
    },

    report(level: RemoteConnectionProgressLevel, args: unknown[]): void {
      const store = storage.getStore();
      if (!store?.active) {
        return;
      }
      // Do not serialize config objects; only human-readable strings actively reported by the pipeline may cross the user log boundary.
      const message = args
        .filter((arg): arg is string => typeof arg === "string")
        .map((arg) => sanitizeRemoteConnectionLog(arg))
        .filter(Boolean)
        .join(" ");
      if (message) options.emit({ requestId: store.requestId, level, args: [message] });
    },
  };
}
