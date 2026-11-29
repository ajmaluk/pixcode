import { addPixCodePluginMarketplace } from "../src/plugins.js";

// Popover calling convention: source is free text; pluginStorageRoot is deduced by config during actual runtime.
// Here, explicitly overwriting the temporary directory for isolation is equivalent to "changing to a clean workspace for importing".
export function addViaFacade(source: string, storageRoot: string, workingDirectory: string) {
  return addPixCodePluginMarketplace({
    source,
    pluginStorageRoot: storageRoot,
    workingDirectory,
    skipUserConfig: true,
  });
}
