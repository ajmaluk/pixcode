import { readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Read the name of the plug-in root directory .pixcode-plugin/plugin.json.
 *
 * Reason: The plug-in name determines the MCP service identity and ui://<name>/ resource address. The directory name of the built-in plug-in package has the suffix -plugin
 * (such as pdf-plugin), it can no longer be deduced from the directory name, otherwise the panel resource address is inconsistent with the resourceUri declared in the manifest.
 */
export async function readPluginName(pluginRoot) {
  const manifestPath = join(pluginRoot, ".pixcode-plugin", "plugin.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  if (typeof manifest.name !== "string" || manifest.name.length === 0)
    throw new Error(`${manifestPath}: Missing plugin name`);
  return manifest.name;
}
