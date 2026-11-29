/** Shared sandbox transport/presentation and existing session admission binding. */
export { createPluginUiMessagePortTransport } from "./adapters/messagePortTransport.js";
export { createPluginUiPagePlane } from "./adapters/pluginUiPagePlane.js";
export { readPluginUiStyleVariables } from "./adapters/readPluginUiStyleVariables.js";
export {
  sandboxPages,
  onSandboxPageRemoved,
  type SandboxPageOwner,
} from "./adapters/sandboxPageOwners.js";
export {
  getPluginUiSessionActions,
  registerPluginUiSessionActions,
} from "./adapters/pluginUiSessionActions.js";
/** Pure construction and finishing of the page layer: extension views (extension-slots) and MCP App share the same hostContext, capability declaration and uninstallation sequence. */
export { buildPluginUiHostContext } from "./domain/buildPluginUiHostContext.js";
export { buildPluginUiHostCapabilities } from "./domain/buildPluginUiHostCapabilities.js";
export { runPluginUiHostTeardown } from "./app/pluginUiHostTeardown.js";
