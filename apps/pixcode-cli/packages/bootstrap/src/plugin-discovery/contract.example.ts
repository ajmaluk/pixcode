import type { PluginDiscoveryContext, PluginDiscoveryPort } from "./contract.js";
/** The search only reads official directories; even if there is a hit, another user-confirmed action is required to install. */
export function findPluginForTask(port: PluginDiscoveryPort, context: PluginDiscoveryContext) {
  return port.search({ query: "mail" }, context);
}
