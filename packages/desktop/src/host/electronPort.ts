import type { MessagePortMain } from "electron";
import type { MessagePortLike, MessagePortPayload } from "@pixcode/rpc";

/**
 * Adapt Electron MessagePortMain to the MessagePortLike interface of the RPC layer.
 *
 * Electron's MessagePortMain uses Node EventEmitter style (.on/.off),
 * And MessagePortLike uses web standard style (addEventListener/removeEventListener).
 * This adapter bridges the gap between the two, allowing MessagePortProtocol to be used directly in utilityProcess.
 */
export function wrapElectronPort(port: MessagePortMain): MessagePortLike {
  return {
    addEventListener(_type: "message", listener: (e: { data: MessagePortPayload }) => void) {
      // The message event of MessagePortMain is already a {data} structure and can be forwarded directly
      port.on("message", listener);
    },
    removeEventListener(_type: "message", listener: (e: { data: MessagePortPayload }) => void) {
      port.off("message", listener);
    },
    postMessage(data: MessagePortPayload) {
      port.postMessage(data);
    },
    start() {
      port.start();
    },
    close() {
      port.close();
    },
  };
}
