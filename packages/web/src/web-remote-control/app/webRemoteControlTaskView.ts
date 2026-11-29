import type {
  WebRemoteControlExternalWorkspaceBridge,
  WebRemoteControlMobileTaskView,
  WebRemoteControlMobileTaskViewUpdatePayload,
} from "@pixcode/shared";
import type { WebRemoteControlTerminalTransportState } from "#src/web-remote-control/contract.js";

/** Retains only the Reporter's current projection for re-asserting after transport recovery; task read state is still committed by desktop as sole writer. */
export function createWebRemoteControlTaskViewPublisher(
  send: (payload: WebRemoteControlMobileTaskViewUpdatePayload) => boolean,
) {
  let bridge: WebRemoteControlExternalWorkspaceBridge | undefined;
  let view: WebRemoteControlMobileTaskView | null = null;
  let epoch: string | undefined;
  let seq = 0;
  let dirty = false;
  const matches = (target: WebRemoteControlExternalWorkspaceBridge) =>
    bridge?.bridgeSessionId === target.bridgeSessionId &&
    bridge?.bridgeGeneration === target.bridgeGeneration;
  const flush = () => {
    if (!bridge || !epoch || !dirty) return;
    dirty = !send({
      pixcode_type: "mobile-task-view-update",
      epoch,
      seq: ++seq,
      bridgeSessionId: bridge.bridgeSessionId,
      ...(bridge.bridgeGeneration !== undefined
        ? { bridgeGeneration: bridge.bridgeGeneration }
        : {}),
      view,
    });
  };
  const request = (nextEpoch: string) => {
    if (epoch !== nextEpoch) seq = 0;
    epoch = nextEpoch;
    dirty = true;
    flush();
  };
  const disconnected = () => {
    epoch = undefined;
    dirty = true;
  };
  return {
    request,
    seed(nextEpoch: string | undefined) {
      // A pairing request may precede the bootstrap response; late bootstrap must not overwrite a newer epoch.
      if (!epoch && nextEpoch) request(nextEpoch);
    },
    disconnected,
    suspend() {
      // The lifecycle listener runs before the React Reporter; revoke before transport stops sending without waiting for later-mounted listeners.
      view = null;
      dirty = true;
      flush();
    },
    transportStateChanged(
      next: WebRemoteControlTerminalTransportState,
      previous: WebRemoteControlTerminalTransportState,
    ) {
      if (next === "paired") {
        flush();
      } else if (next !== "suspended" && !(next === "reconnecting" && previous === "suspended")) {
        // Suspend and original-socket probe do not change Main's epoch, so do not reset seq; actual auth/connect still requires a new declaration.
        disconnected();
      }
    },
    setBridge(next: WebRemoteControlExternalWorkspaceBridge) {
      if (matches(next)) return;
      bridge = next;
      // A new bridge's initial task is only a navigation intent; wait for the new Root's actual visible Reporter.
      view = null;
      dirty = true;
      flush();
    },
    update(
      source: WebRemoteControlExternalWorkspaceBridge,
      next: WebRemoteControlMobileTaskView | null,
    ) {
      // Unmount callbacks from an old Root may arrive after a new Root mounts; do not clear the new bridge's visibility fact.
      if (!matches(source)) return;
      view = next;
      dirty = true;
      flush();
    },
    flush,
  };
}
