/**
 * voice-input-service module list (architecture-governance managed module).
 * Layer: adapters (HTTP + WebSocket IO). Synchronously update architecture-policy.yaml when modifying requires.
 */
export const voiceInputServiceModule = {
  id: "voice-input-service",
  requires: ["services", "shared", "rpc"],
  provides: ["voice-input-service"],
  publicEntrypoints: ["index.ts", "contract.ts", "node.ts"],
} as const;
