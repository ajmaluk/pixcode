import { randomUUID } from "node:crypto";
import { Emitter, type Event } from "@pixcode/rpc";
import { ExtensionError, type WorkbenchStartDraftInput } from "@pixcode/shared/extension-host";
import type { ServiceLogger } from "#src/logger/serviceLogger.js";
import type { ExtensionDraftAck, ExtensionDraftRequest } from "#src/extensions/views/contract.js";

// Capability workbench.startDraft in Window Host section (docs/plugins/extension-host.md §18.1 H2, ③ please Renderer):
// According to views.open request and receipt. Through the event of IExtensionViewsService, ask the Renderer to open a new draft with pre-filled text and wait for the receipt.
// The receipt only indicates that the window has been taken over (the same new task path as "Trial" in the plug-in market), and does not wait for the draft to be prepared; if the preparation fails, the Renderer will prompt the user.
// When there is no window listening, it is directly host-unavailable; when the last listener unsubscribes (window is closed or reloaded), all requests in transit fail without timeout.
// The log does not record text, only the plug-in id, length and whether the workspace is specified.

export interface ExtensionDraftRelay {
  readonly onRequests: Event<ExtensionDraftRequest>;
  requestStart(pluginId: string, input: WorkbenchStartDraftInput): Promise<undefined>;
  ack(ack: ExtensionDraftAck): void;
  dispose(): void;
}

export function createExtensionDraftRelay(deps: {
  logger: Pick<ServiceLogger, "info">;
}): ExtensionDraftRelay {
  const pending = new Map<
    string,
    { resolve(): void; reject(error: Error): void; pluginId: string }
  >();
  const requests = new Emitter<ExtensionDraftRequest>({
    onDidRemoveLastListener: () => {
      for (const entry of pending.values()) {
        entry.reject(new ExtensionError("host-unavailable", "no window is listening"));
      }
      pending.clear();
    },
  });
  let listeners = 0;
  const countedRequests: Event<ExtensionDraftRequest> = (listener) => {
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
    requestStart(pluginId, input) {
      if (listeners === 0) {
        return Promise.reject(new ExtensionError("host-unavailable", "no window is listening"));
      }
      const requestId = randomUUID();
      deps.logger.info(
        undefined,
        `workbench.startDraft requested plugin=${pluginId} chars=${input.text.length} workspace=${input.workspace ? "explicit" : "current"}`,
      );
      return new Promise<undefined>((resolve, reject) => {
        pending.set(requestId, { resolve: () => resolve(undefined), reject, pluginId });
        requests.fire({
          requestId,
          pluginId,
          text: input.text,
          ...(input.workspace ? { workspace: input.workspace } : {}),
        });
      });
    },
    ack(ack) {
      const entry = pending.get(ack.requestId);
      if (!entry) return;
      pending.delete(ack.requestId);
      deps.logger.info(
        undefined,
        `workbench.startDraft acked plugin=${entry.pluginId} ok=${ack.ok}`,
      );
      if (ack.ok) entry.resolve();
      else
        entry.reject(
          new ExtensionError("internal", ack.error ?? "the window could not start a draft"),
        );
    },
    dispose() {
      for (const entry of pending.values()) {
        entry.reject(new ExtensionError("host-unavailable", "extensions service disposed"));
      }
      pending.clear();
      requests.dispose();
    },
  };
}
