import { PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE_ID } from "./plugin-marketplaces.js";

const RETIRED_STORE_PLUGIN_ID = `restore-legacy-sessions@${PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE_ID}`;
/** Store and Agent discovery share the retirement rule so hidden entrypoints are not re-exposed via conversation recommendations. */
export function isPluginStoreVisible(pluginId: string): boolean {
  return pluginId !== RETIRED_STORE_PLUGIN_ID;
}
const NODE_REPL_HOST_PLUGIN_ID = `node-repl-host@${PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE_ID}`;
/** node-repl-host is a runtime dependency shared by Browser Use and Computer Use, not a user-facing plugin. */
export function isUserFacingPlugin(pluginId: string): boolean {
  return pluginId !== NODE_REPL_HOST_PLUGIN_ID;
}
export function isDiscoverableOfficialPlugin(pluginId: string): boolean {
  return (
    /^[A-Za-z0-9][A-Za-z0-9._-]*@pixcode-plugins-official$/u.test(pluginId) &&
    isUserFacingPlugin(pluginId) &&
    isPluginStoreVisible(pluginId)
  );
}
