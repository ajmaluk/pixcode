/** Resource manager's existing Host sampling and UI display boundaries; no new runtime owner is created. */
export const resourceManagerModule = {
  id: "resource-manager",
  requires: ["shared", "ui"],
  provides: ["resource-manager"],
  publicEntrypoints: ["ResourceManagerApp.tsx", "contract.ts", "resourceUsageView.ts"],
} as const;
