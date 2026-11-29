/**
 * voice-input module list (architecture-governance managed module).
 * Layers: contract < domain (failure classification pure function) < adapters (microphone PCM acquisition) < ui (hooks and components).
 * Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const voiceInputModule = {
  id: "voice-input",
  requires: ["services", "shared", "ui", "shortcuts"],
  provides: ["voice-input"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
