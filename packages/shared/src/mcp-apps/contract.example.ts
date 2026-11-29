import type { McpToolUiDescriptor, PluginSandboxHandle } from "./contract.js";
import {
  MCP_APPS_CSP_RELAXATION_META_KEY,
  MCP_APPS_SET_WIDGET_STATE_METHOD,
  PLUGIN_SANDBOX_PORT_NAME,
  buildMcpAppsClientCapabilities,
  buildMcpAppsCspExperimentalCapability,
} from "./contract.js";

/** Normalized descriptor for a tool `_meta` with UI resources. */
export const exampleToolUiDescriptor: McpToolUiDescriptor = {
  resourceUri: "ui://example-plugin/widget.html",
  visibility: ["model", "app"],
  preferredDisplayMode: "inline",
  csp: { connectDomains: ["https://api.example.com"], resourceDomains: [] },
  prefersBorder: true,
};

/** Handle returned to renderer after main registration succeeds; partition is derived by server identity and shared across pages of the same server. */
export const exampleSandboxHandle: PluginSandboxHandle = {
  instance: {
    runtimeId: "test-agent",
    generation: 1,
    token: "test-token",
    appIdentity: "a".repeat(64),
  },
  sandboxId: "sb-01",
  initId: 1,
  shellUrl: "pixcode-sandbox://shell-sb-01/",
  partition: "persist:plugin-sandbox-v1-0123456789abcdef",
  // Include all resource-level fields the handle can carry: contract.test uses it to pass host's strict response schema, so out-of-sync fields will fail here.
  resourceMeta: {
    prefersBorder: true,
    heightHint: 320,
    minFrameHeight: 120,
    showInline: false,
    backgroundRetention: true,
    permissions: ["clipboardWrite"],
  },
};

/** UI extension capabilities declared by the agent during MCP server `initialize`. */
export const exampleClientCapabilities = buildMcpAppsClientCapabilities();
/** CSP relaxation key declared by the host in hostCapabilities.experimental. */
export const exampleCspExperimental = buildMcpAppsCspExperimentalCapability();
/** How relaxation is declared in resource-level `_meta`. */
export const exampleResourceMetaWithRelaxations = {
  ui: { csp: { connectDomains: ["https://api.example.com"] } },
  [MCP_APPS_CSP_RELAXATION_META_KEY]: { unsafeEval: true },
};
export const exampleSetWidgetStateMethod = MCP_APPS_SET_WIDGET_STATE_METHOD;
export const examplePortName = PLUGIN_SANDBOX_PORT_NAME;
