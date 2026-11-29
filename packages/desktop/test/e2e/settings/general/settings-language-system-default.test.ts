import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  TID_SETTINGS_LOCALE_SELECT_ITEM,
  TID_SETTINGS_LOCALE_SELECT_TRIGGER,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  clickTestIdByWebDriver,
  quitElectronAppGracefully,
  waitForDefaultWorkspaceReady,
  waitForWorkspaceApp,
} from "#e2e/helpers/desktop-app";
import { skipOccupationOnboardingIfPresent } from "#e2e/helpers/occupation-onboarding";
import { sel } from "#e2e/helpers/selectors";

const SETTINGS_FILE = join(homedir(), ".pixcode", "v2", "setting.json");

describe("Set language System default E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("SL-01: When the system prefers Chinese and the app locale is English, System default should be resolved to Chinese", async function () {
    this.timeout(90000);

    await prepareEnglishPreference();
    const getPreferredSystemLanguagesMock = await browser.electron.mock(
      "app",
      "getPreferredSystemLanguages",
    );
    const getLocaleMock = await browser.electron.mock("app", "getLocale");
    await getPreferredSystemLanguagesMock.mockReturnValue(["zh-Hans-CN", "en-CN"]);
    await getLocaleMock.mockReturnValue("en-US");

    await skipOccupationOnboardingIfPresent();
    await waitForDefaultWorkspaceReady(30000);
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
    await openGeneralSettings();
    await assertBodyTextIncludes(["Language"]);

    await selectLocalePreference("system");

    // zh-CN locale copy: the settings copy switches to zh-CN when following the Chinese system language.
    await assertBodyTextIncludes(["界面语言", "系统默认"]);
    await browser.waitUntil(
      async () => {
        const settings = await readSettings();
        return settings.localePreference === "system" && settings.locale === "zh-CN";
      },
      {
        timeout: 15000,
        timeoutMsg:
          "System default did not write back zh-CN from the Electron preferred system language",
      },
    );
  });
});

async function prepareEnglishPreference() {
  await quitElectronAppGracefully();
  await writeSettings({
    locale: "en-US",
    localePreference: "en-US",
    lastWorkspaceSession: [
      { kind: "local", workspacePath: DEFAULT_WORKSPACE, workspacePurpose: "project" },
    ],
    lastActiveTabIndex: 0,
  });
  await browser.reloadSession();
}

async function openGeneralSettings() {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
    timeout: 15000,
    timeoutMsg: "Settings entry button was not found",
  });
  await $(sel(TID_SETTINGS_PAGE)).waitForDisplayed({ timeout: 15000 });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "general"), {
    timeout: 15000,
    timeoutMsg: "Settings page did not show the General section entry",
  });
}

async function selectLocalePreference(preference: "system" | "zh-CN" | "en-US") {
  await clickTestIdByWebDriver(TID_SETTINGS_LOCALE_SELECT_TRIGGER, {
    timeout: 15000,
    timeoutMsg: "UI language dropdown trigger did not appear",
  });
  await clickTestIdByDom(testId(TID_SETTINGS_LOCALE_SELECT_ITEM, preference), {
    timeout: 15000,
    timeoutMsg: `UI language dropdown item did not appear: ${preference}`,
  });
}

async function assertBodyTextIncludes(expectedTexts: string[]) {
  await browser.waitUntil(
    async () => {
      const bodyText = await browser.execute(() => document.body.innerText);
      return expectedTexts.every((text) => bodyText.includes(text));
    },
    {
      timeout: 15000,
      timeoutMsg: `Page did not show the expected text: ${expectedTexts.join(" / ")}`,
    },
  );
}

async function writeSettings(patch: Record<string, unknown>) {
  await mkdir(join(homedir(), ".pixcode", "v2"), { recursive: true });
  const current = await readSettings();
  await writeFile(SETTINGS_FILE, JSON.stringify({ ...current, ...patch }, null, 2), "utf-8");
}

async function readSettings(): Promise<Record<string, unknown>> {
  try {
    return JSON.parse(await readFile(SETTINGS_FILE, "utf-8")) as Record<string, unknown>;
  } catch {
    return {};
  }
}
