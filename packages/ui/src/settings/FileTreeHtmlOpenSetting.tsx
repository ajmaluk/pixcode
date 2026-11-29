import { useState } from "react";
import { Switch } from "@/components/ui/switch.js";
import { toast } from "@/components/ui/toast.js";
import { useSettings } from "@/hooks/useSettingService.js";
import { useBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";
import { SettingsRow } from "@/settings/SettingsPageParts.js";

/**
 * "Open HTML file in built-in browser when clicked". This is the interface preference of the local user. It is fixed to read and write the settings of the local base host.
 * When the settings page is rendered in the remote workspace, it is not written to the remote end. The file tree reads the same settings.
 */
export function FileTreeHtmlOpenSetting() {
  const { intl } = usePixCodeIntl();
  const { settings, update } = useSettings({ services: useBaseWorkspaceServices() });
  const [saving, setSaving] = useState(false);
  const label = intl.formatMessage({ id: "settings.browser.htmlClickOpensBrowser" });

  const handleChange = async (enabled: boolean) => {
    setSaving(true);
    try {
      await update({ fileTreeHtmlClickOpensBrowser: enabled });
    } catch (error) {
      logger.warn("[settings] Failed to update HTML file opening method", { error: String(error) });
      toast(intl.formatMessage({ id: "settings.browser.htmlClickOpensBrowserSaveError" }));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsRow
      searchId="settings.browser.htmlClickOpensBrowser"
      label={label}
      description={intl.formatMessage({
        id: "settings.browser.htmlClickOpensBrowserDescription",
      })}
      control={
        <Switch
          aria-label={label}
          checked={settings?.fileTreeHtmlClickOpensBrowser === true}
          disabled={saving || !settings}
          onCheckedChange={(checked) => void handleChange(checked)}
        />
      }
    />
  );
}
