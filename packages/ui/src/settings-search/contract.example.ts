import type { SettingsSearchResult } from "@/settings-search/contract.js";

/** The search results are handed over to the original navigation of SettingsPage; after the settings row is mounted, it is positioned by id. */
export const fontSizeSearchResult = {
  section: "appearance",
  setting: "settings.uiFontSize",
} satisfies SettingsSearchResult;
