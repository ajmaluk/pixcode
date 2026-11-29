import type { SettingsSectionId } from "@/lib/settingsNavigation.js";
import type { SettingsSearchId } from "@/settings-search/settingsSearchIndex.js";

/** Only navigate to category or fixed settings rows; the caller may not modify the setting value therefrom. */
export interface SettingsSearchResult {
  section: SettingsSectionId;
  setting?: SettingsSearchId;
}

export type { SettingsSearchId } from "@/settings-search/settingsSearchIndex.js";
export { useSettingsSearchTarget } from "@/settings-search/SettingsSearchTarget.js";
