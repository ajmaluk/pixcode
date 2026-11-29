import type { McpPort } from "./contract.js";
/** The consumer reads the memory synchronously; the connection and tool list refresh are promoted by the production side. */
export function readCurrentTools(port: McpPort) {
  return Object.values(port.getToolSnapshot()).flatMap((server) => server.tools ?? []);
}
