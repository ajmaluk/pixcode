import recommendedPluginsConfig from "@/settings/recommendedPlugins.json" with { type: "json" };

// The client's featured "recommended" area has been offline (product decision: personal segments will no longer be at the top of the curated list);
// Only the default market id is retained here - it is the default personal market outside the official market, and multiple views are based on this to make attribution judgments.
// If the curated list needs to be restored, there is a complete implementation of selectRecommendedPlugins in the git history.

/** Default market id: The UI displays this market by default and matches recommended plug-ins accordingly. */
export const DEFAULT_MARKETPLACE_ID = (recommendedPluginsConfig as { marketplace: string })
  .marketplace;
