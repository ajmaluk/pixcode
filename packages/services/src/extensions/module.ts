/**
 * List of extensions-service modules (architecture-governance managed module).
 * App layer: Window Host facade IExtensionsService; the only adaptation layer (capability gateway) for plug-in access to App; extension process by generation connection.
 */
export const extensionsServiceModule = {
  id: "extensions-service",
  requires: [
    "services",
    "shared",
    "rpc",
    "extension-host-protocol",
    "mcp-apps-protocol",
    "plugin-ui-bridge",
    "plugin-host-queries",
    "app-control",
    "session-control",
    "project",
  ],
  provides: ["extensions-service"],
  publicEntrypoints: ["index.ts", "contract.ts", "node.ts"],
} as const;
