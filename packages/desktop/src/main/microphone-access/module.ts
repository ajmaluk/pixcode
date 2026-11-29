/**
 * List of desktop-microphone-access modules (architecture-governance managed module).
 * Layers: adapters. Update architecture-policy.yaml synchronously when modifying requires (the checker will verify that the two are consistent).
 */
export const desktopMicrophoneAccessModule = {
  id: "desktop-microphone-access",
  requires: ["shared"],
  provides: ["desktop-microphone-access"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
