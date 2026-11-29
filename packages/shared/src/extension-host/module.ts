/**
 * extension-host-protocol module manifest (architecture-governance managed module).
 * Domain layer: pure schemas, types, and pure functions shared across the extension process, Window Host, and Renderer, without depending on any process.
 */
export const extensionHostProtocolModule = {
  id: "extension-host-protocol",
  requires: ["context-composition", "plugin-host-queries", "session-control", "shared"],
  provides: ["extension-host-protocol"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
