import type { JSONRPCMessage, Transport } from "@modelcontextprotocol/client";
import type { PluginSandboxTransportPort } from "@pixcode/shared/mcp-apps";

/**
 * MCP `Transport` on the host renderer side: run original JSON-RPC on a MessagePort (port2 of the channel built by main),
 * The other end is the official `App` in the relay shell → plug-in iframe (or handwritten JSON-RPC). It does not parse the business, but only performs the minimum shape check of the JSON-RPC frame.
 */
export function createPluginUiMessagePortTransport(port: PluginSandboxTransportPort): Transport {
  let closed = false;
  const transport: Transport = {
    async start() {
      port.onmessage = (event) => {
        if (closed) return;
        const data = event.data;
        if (
          typeof data !== "object" ||
          data === null ||
          (data as { jsonrpc?: unknown }).jsonrpc !== "2.0"
        ) {
          transport.onerror?.(new Error("plugin-ui: non JSON-RPC frame on sandbox port"));
          return;
        }
        transport.onmessage?.(data as JSONRPCMessage);
      };
      port.start?.();
    },
    async send(message) {
      if (closed) throw new Error("plugin-ui: sandbox transport closed");
      port.postMessage(message);
    },
    async close() {
      if (closed) return;
      closed = true;
      port.onmessage = null;
      port.close();
      transport.onclose?.();
    },
  };
  return transport;
}
