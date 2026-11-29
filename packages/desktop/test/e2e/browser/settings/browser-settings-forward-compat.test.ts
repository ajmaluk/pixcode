import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  getE2EAppDataPaths,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import { prepareConversationE2E } from "#e2e/helpers/conversation-session";
import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";

// BU-E2E-025 (docs/browser-use/2026-11-03-browser-element-screenshot-and-live-reload-spec.md): Set rollback compatibility.
// The new version is written to fileTreeHtmlClickOpensBrowser in setting.json and must be ignored when rolling back to an older version without this key.
// You cannot allow the entire setting to fail verification and be reset to the default value (settingService will return to the default value if it fails verification).
// The old version reads "unrecognized keys" and the current version reads "keys only available in newer versions" using the same schema behavior (zod defaults to strip).
// Therefore, a key that is only available in the "future version" is written here to represent the perspective of the old version, and at the same time, it is confirmed that the known keys (including this key) take effect as they are.

const FUTURE_ONLY_KEY = "pixcodeE2EFutureOnlySettingFromNewerBuild";
// zh-CN locale copy: the switch selectors accept the localized zh-CN aria-labels.
const certificateSelector =
  '[role="switch"][aria-label="忽略证书校验"], [role="switch"][aria-label="Ignore certificate errors"]';
const htmlClickSelector =
  '[role="switch"][aria-label="单击 HTML 文件时在内置浏览器中打开"], [role="switch"][aria-label="Open HTML files in the built-in browser on click"]';

describe("BU-E2E-025: If there is a key that is not recognized by this version in the settings, the key will be read as usual and ignored.", () => {
  after(async () => {
    await clearAppData();
  });

  it("setting.json with unknown new keys: known settings are not reset, fileTreeHtmlClickOpensBrowser takes effect as usual", async function () {
    this.timeout(180_000);
    await prepareConversationE2E({ skipProvider: true });

    const settingsFile = join(getE2EAppDataPaths().appDataDir, "setting.json");
    const current = JSON.parse(await readFile(settingsFile, "utf8")) as Record<string, unknown>;
    // Two non-default values ​​are used as probes: once the entire verification fails due to an unknown key, the setting will return to the default false.
    await writeFile(
      settingsFile,
      JSON.stringify({
        ...current,
        embeddedBrowserAllowInsecureCertificates: true,
        fileTreeHtmlClickOpensBrowser: true,
        [FUTURE_ONLY_KEY]: { enabled: true, level: 3 },
      }),
    );
    await reloadElectronSessionPreservingBrowserProfile(browser);
    await prepareConversationE2E({ skipProvider: true });

    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 15_000 });
    await waitForTestIdByDom(TID_SETTINGS_PAGE, { timeout: 15_000 });
    await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "browser"), { timeout: 15_000 });
    for (const [selector, name] of [
      [certificateSelector, "Ignore certificate errors"],
      [htmlClickSelector, "Open HTML files in the built-in browser on click"],
    ] as const) {
      const control = $(selector);
      await control.waitForExist({
        timeout: 15_000,
        timeoutMsg: `Settings page has no "${name}" switch`,
      });
      await browser.waitUntil(async () => (await control.getAttribute("aria-checked")) === "true", {
        timeout: 15_000,
        timeoutMsg: `"${name}" was reset to the default off: an unknown key in setting.json made the whole settings validation fail`,
      });
    }
  });
});
