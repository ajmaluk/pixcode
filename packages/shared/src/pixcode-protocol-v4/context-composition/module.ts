/**
 * context-composition module manifest (architecture-governance managed module).
 * Scope: v4 wire format for context composition (this directory), CLI-side classification/dry-run/revision/protocol handling, App-side queries and notifications.
 * Spec: apps/pixcode-cli/docs/design/v2/model/context-composition.md.
 * Layer: app. Keep architecture-policy.yaml in sync when modifying requires (checked by the linter).
 */
export const contextCompositionModule = {
  id: "context-composition",
  requires: ["rpc", "services", "shared", "tool-discovery", "pixcode-cli"],
  provides: ["context-composition"],
  publicEntrypoints: [
    "contract.ts",
    "../../../../../apps/pixcode-cli/packages/core/src/runtime/context-composition/index.ts",
    "../../../../../apps/pixcode-cli/packages/core/src/runtime/context-composition/state.ts",
    "../../../../../apps/pixcode-cli/packages/core/src/runtime/context-composition/query.ts",
    "../../../../../apps/pixcode-cli/packages/core/src/runtime/context-composition/classifier.ts",
    "../../../../../apps/pixcode-cli/packages/core/src/runtime/context-composition/items.ts",
    "../../../../../apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/context-composition/index.ts",
    "../../../../../apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/context-composition/tracker.ts",
    "../../../../services/src/pixcode-agent/contextCompositionClient.ts",
  ],
} as const;
