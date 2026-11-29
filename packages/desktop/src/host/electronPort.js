/**
 * Adapt Electron MessagePortMain to the MessagePortLike interface of the RPC layer.
 *
 * Electron's MessagePortMain uses Node EventEmitter style (.on/.off),
 * And MessagePortLike uses web standard style (addEventListener/removeEventListener).
 * This adapter bridges the gap between the two, allowing MessagePortProtocol to be used directly in utilityProcess.
 */
export function wrapElectronPort(port) {
  return {
    addEventListener(_type, listener) {
      // The message event of MessagePortMain is already a {data} structure and can be forwarded directly
      port.on("message", listener);
    },
    removeEventListener(_type, listener) {
      port.off("message", listener);
    },
    postMessage(data) {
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
//# sourceMappingURL=electronPort.js.map
