import { randomUUID } from "node:crypto";
import { Emitter, type Event } from "@pixcode/rpc";
import {
  ExtensionError,
  type ExtensionGrant,
  type ExtensionGrantState,
} from "@pixcode/shared/extension-host";
import type { ServiceLogger } from "#src/logger/serviceLogger.js";
import type {
  ExtensionGrantRequest,
  ExtensionGrantRequestAck,
} from "#src/extensions/grants/contract.js";

// Capability grants.request in Window Host section (docs/plugins/extension-host.md §18.1 H12, ③ please Renderer):
// Follow the request and receipt of workbench.startDraft. When authorization is required, please use the event of IExtensionGrantsService to pop up the authorization dialog box in Renderer.
// Wait for the receipt; the receipt does not arrive until after the user confirms or cancels the grant call, so the authorization status read at this time already contains the result.
// When there are already requests for the same plug-in in transit, they will be merged into one without overlapping dialog boxes. Directly host-unavailable when no window is listening; the last listener
// When unsubscribing, all in-flight requests fail without timeout. Grants still only go through IExtensionGrantsService.grant (user confirms in dialog box).

export interface GrantRequestRelay {
  readonly onRequests: Event<ExtensionGrantRequest>;
  request(pluginId: string): Promise<{ granted: ExtensionGrant[] }>;
  ack(ack: ExtensionGrantRequestAck): void;
  dispose(): void;
}

export function createGrantRequestRelay(deps: {
  /** Authorization status owner (grants.json ⊕ static table); undefined when the plug-in is neither declared nor recorded. */
  state(pluginId: string): ExtensionGrantState | undefined;
  logger: Pick<ServiceLogger, "info">;
}): GrantRequestRelay {
  /** Merge by plug-in: The same plug-in has only one dialog request in progress at the same time. */
  const pending = new Map<
    string,
    {
      requestId: string;
      promise: Promise<{ granted: ExtensionGrant[] }>;
      resolve(): void;
      reject(error: Error): void;
    }
  >();
  const current = (pluginId: string) => ({ granted: [...(deps.state(pluginId)?.granted ?? [])] });
  const failAll = (message: string) => {
    for (const entry of pending.values()) {
      entry.reject(new ExtensionError("host-unavailable", message));
    }
    pending.clear();
  };
  const requests = new Emitter<ExtensionGrantRequest>({
    onDidRemoveLastListener: () => failAll("no window is listening"),
  });
  let listeners = 0;
  const countedRequests: Event<ExtensionGrantRequest> = (listener) => {
    listeners += 1;
    const subscription = requests.event(listener);
    let disposed = false;
    return {
      dispose() {
        if (disposed) return;
        disposed = true;
        listeners -= 1;
        subscription.dispose();
      },
    };
  };

  return {
    onRequests: countedRequests,
    request(pluginId) {
      const state = deps.state(pluginId);
      // There is no declared gear, it has been granted, or the plug-in is not in the static table (inactive): there is nothing to ask, and the currently effective gear is returned directly.
      if (!state || state.declared.length === 0 || state.status !== "needs-consent") {
        deps.logger.info(
          undefined,
          `grants.request plugin=${pluginId} dialog=no status=${state?.status ?? "none"}`,
        );
        return Promise.resolve(current(pluginId));
      }
      const existing = pending.get(pluginId);
      if (existing) return existing.promise;
      if (listeners === 0) {
        return Promise.reject(new ExtensionError("host-unavailable", "no window is listening"));
      }
      const requestId = randomUUID();
      let resolve!: () => void;
      let reject!: (error: Error) => void;
      const promise = new Promise<void>((done, fail) => {
        resolve = done;
        reject = fail;
      }).then(() => current(pluginId));
      pending.set(pluginId, { requestId, promise, resolve, reject });
      deps.logger.info(undefined, `grants.request plugin=${pluginId} dialog=yes`);
      requests.fire({ requestId, pluginId });
      return promise;
    },
    ack(ack) {
      for (const [pluginId, entry] of pending) {
        if (entry.requestId !== ack.requestId) continue;
        pending.delete(pluginId);
        deps.logger.info(
          undefined,
          `grants.request acked plugin=${pluginId} ok=${ack.ok} granted=${current(pluginId).granted.join(",") || "none"}`,
        );
        // Receipt failure (the window fails to pop up the dialog box) is handled as the host is unavailable; user cancellation is not a failure.
        if (ack.ok) entry.resolve();
        else
          entry.reject(
            new ExtensionError("host-unavailable", ack.error ?? "the window could not ask"),
          );
        return;
      }
    },
    dispose() {
      failAll("extensions service disposed");
      requests.dispose();
    },
  };
}
