/**
 * remote-input-prediction module manifest (architecture-governance managed module).
 * Scope: v4 wire format for mobile remote control input prediction (this directory), Host-side switch, and CLI-side read-only query implementation.
 * Layer: app. Update architecture-policy.yaml when modifying requires (the checker verifies both match).
 */
export const remoteInputPredictionModule = {
  id: "remote-input-prediction",
  requires: ["shared", "pixcode-cli"],
  provides: ["remote-input-prediction"],
  publicEntrypoints: [
    "contract.ts",
    "../../../../services/src/pixcode-agent/inputPredictionSwitch.ts",
    "../../../../../apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/input-prediction-handler.ts",
    "../../../../../apps/pixcode-cli/packages/core/src/runtime/methods/input-prediction-sidecar.ts",
  ],
} as const;
