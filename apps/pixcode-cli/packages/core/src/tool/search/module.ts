/** Search control entry, directory and request projection share the existing tool execution identity. */
export const toolDiscoveryModule = {
  id: "tool-discovery",
  requires: ["pixcode-cli"],
  provides: ["tool-discovery"],
  publicEntrypoints: [
    "contract.ts",
    "exposure.ts",
    "history.ts",
    "search.ts",
    "description.ts",
    "local-projection.ts",
    "../handlers/tool-search.ts",
    "../handlers/deferred-tool-call.ts",
    "../../../../contracts/src/tools/tool-search.ts",
  ],
} as const;
