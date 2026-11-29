// Dependencies are synchronized with architecture-policy.yaml; new files must fall within this managed boundary.
export const mobileUiModule = {
  id: "mobile-ui",
  requires: ["ui"],
  provides: ["mobile-ui"],
  publicEntrypoints: [
    "index.ts",
    "contract.ts",
    "DevicePlatformIcon.tsx",
    "PixCodeAppLogo.tsx",
    "bottom-sheet.tsx",
  ],
} as const;
