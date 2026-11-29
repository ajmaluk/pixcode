/** Offline trajectory comparison only derives views, separate from runtime search state. */
export const toolSearchComparisonModule = {
  id: "tool-search-comparison",
  requires: ["pixcode-cli"],
  provides: ["tool-search-comparison"],
  publicEntrypoints: ["contract.ts", "../tool-search-comparison.ts"],
} as const;
