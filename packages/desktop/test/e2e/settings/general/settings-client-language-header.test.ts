import { fileURLToPath } from "node:url";
import {
  TID_SETTINGS_BACK_BUTTON,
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
  readSettings,
  seedSettings,
  waitForDefaultWorkspaceReady,
  waitForWorkspaceApp,
} from "#e2e/helpers/desktop-app";
import { startHelpConfigFixture } from "#e2e/helpers/help-client-config-fixture";
import { openFaultInjectedHostWindow } from "#e2e/helpers/subagent-host-window";

type Locale = "zh-CN" | "en-US" | "ja-JP" | "ru-RU" | "ko-KR";
type HelpServer = Awaited<ReturnType<typeof startHelpConfigFixture>>;
type Request = HelpServer["requests"][number];

const HELP_MENU_TRIGGER = 'button[data-testid="workspace-help-menu-trigger"]';
// Different from Main startup default language (DEFAULT_LOCALE = zh-CN), preheating request with it indicates that you are getting a persistent language.
const PERSISTED: Locale = "en-US";
const SWITCHED: Locale = "zh-CN";
const HOST_PRELOAD = fileURLToPath(
  new URL("../../helpers/subagent-host-faults.cjs", import.meta.url),
);

// spec:docs/pixcode-endpoint-client-language-header.md.
// Host requests via NodeApiClient, with x-request-id; Main requests via Electron net, without. This distinguishes the two links.
const isHost = (request: Request) => Boolean(request.headers["x-request-id"]);
function expectLanguage(requests: Request[], locale: Locale) {
  expect(requests.length).toBeGreaterThan(0);
  expect(requests.map((request) => request.headers["x-client-language"])).toEqual(
    requests.map(() => locale),
  );
}

/**
 * setting.json placement format: old field locale/localePreference only writes Chinese and English values ​​recognized by older versions such as v3.17.x
 * (Otherwise, if the old version schema verification fails after downgrading, all settings will be reset). Write uiLocale/uiLocalePreference in real language.
 */
async function expectPersistedLocale(locale: Locale) {
  const legacy = locale === "zh-CN" ? "zh-CN" : "en-US";
  const expected = {
    locale: legacy,
    localePreference: legacy,
    uiLocale: locale,
    uiLocalePreference: locale,
  };
  let last: Record<string, unknown> = {};
  await browser
    .waitUntil(
      async () => {
        const raw: Record<string, unknown> = await readSettings();
        last = {
          locale: raw.locale,
          localePreference: raw.localePreference,
          uiLocale: raw.uiLocale,
          uiLocalePreference: raw.uiLocalePreference,
        };
        return JSON.stringify(last) === JSON.stringify(expected);
      },
      { timeout: 15000, interval: 300 },
    )
    .catch(() => undefined);
  expect(last).toEqual(expected);
}

describe("PixCode endpoint X-Client-Language follows the interface language", () => {
  let external: Awaited<ReturnType<typeof browser.electron.mock>>;
  const servers: HelpServer[] = [];

  async function mockExternal() {
    external = await browser.electron.mock("shell", "openExternal");
    await external.mockResolvedValue(undefined);
  }
  afterEach(async () => {
    await browser.keys("Escape");
    await browser.electron.restoreAllMocks();
  });
  after(async () => {
    for (const server of servers) await server.close();
    await clearAppData();
  });

  async function startServer() {
    const server = await startHelpConfigFixture({
      community_urls: {
        "zh-CN": "https://example.com/E2E_CLIENT_LANGUAGE_ZH",
        "en-US": "https://example.com/E2E_CLIENT_LANGUAGE_EN",
      },
    });
    servers.push(server);
    return server;
  }

  /** Open the help menu in the current window and return to the window Host's newly issued client/configs request. */
  async function openHelpMenuForHostRequests(server: HelpServer) {
    const before = server.requests.filter(isHost).length;
    await $(HELP_MENU_TRIGGER).click();
    await browser.waitUntil(async () => server.requests.filter(isHost).length > before, {
      timeout: 15000,
      timeoutMsg: "Host did not request client/configs after opening the Help menu",
    });
    await browser.keys("Escape");
    return server.requests.filter(isHost).slice(before);
  }

  async function openCommunityForMainRequests(server: HelpServer) {
    const before = server.requests.filter((request) => !isHost(request)).length;
    await browser.execute(async () => {
      await (
        window as unknown as { pixcode: { executeDesktopCommand(command: string): Promise<void> } }
      ).pixcode.executeDesktopCommand("openCommunity");
    });
    await browser.waitUntil(
      async () => server.requests.filter((request) => !isHost(request)).length > before,
      { timeout: 15000, timeoutMsg: "Main did not request the help config after openCommunity" },
    );
    return server.requests.filter((request) => !isHost(request)).slice(before);
  }

  async function selectLocaleInSettings(locale: Locale) {
    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
      timeout: 15000,
      timeoutMsg: "Settings entry button was not found",
    });
    await $(`[data-testid="${TID_SETTINGS_PAGE}"]`).waitForDisplayed({ timeout: 15000 });
    await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "general"), {
      timeout: 15000,
      timeoutMsg: "Settings page did not show the General section entry",
    });
    await clickTestIdByWebDriver(TID_SETTINGS_LOCALE_SELECT_TRIGGER, {
      timeout: 15000,
      timeoutMsg: "UI language dropdown trigger did not appear",
    });
    await clickTestIdByDom(testId(TID_SETTINGS_LOCALE_SELECT_ITEM, locale), {
      timeout: 15000,
      timeoutMsg: `UI language dropdown item did not appear: ${locale}`,
    });
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
      timeout: 15000,
      timeoutMsg: "Settings page has no back button",
    });
  }

  it("CLH-01: After restarting, the preheating, Host and Main requests all use the persistence interface language", async function () {
    this.timeout(120000);
    await waitForDefaultWorkspaceReady(30000);
    const server = await startServer();
    await quitElectronAppGracefully();
    await seedSettings({
      locale: PERSISTED,
      localePreference: PERSISTED,
      pixcodeEndpointOrigin: server.origin,
      lastWorkspaceSession: [
        { kind: "local", workspacePath: DEFAULT_WORKSPACE, workspacePurpose: "project" },
      ],
      lastActiveTabIndex: 0,
    });
    await browser.reloadSession();
    await waitForDefaultWorkspaceReady(30000);
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
    await mockExternal();

    // The Main request arriving before user operation only has client/configs grayscale preheating (there may be multiple grayscale items);
    // The result is cached for 1 hour, and Main's help configuration also reuses it later, so the Main link in this example only looks at warm-up.
    // Note: Move the preheating back before reading the persistence language, and this example still passes (tested) - there are two awaits before preheating and reading the language.
    // In normal timing, reading starts first and is completed first. This order can only be guaranteed by code, and E2E cannot stably reproduce this race condition.
    await browser.waitUntil(async () => server.requests.some((request) => !isHost(request)), {
      timeout: 15000,
      timeoutMsg: "Main did not emit the client/configs gray prewarm after startup",
    });
    expectLanguage(
      server.requests.filter((request) => !isHost(request)),
      PERSISTED,
    );

    // When the rendering process is mounted, the language will be synchronized to Main, and Main will be pushed to Host, so InitLocal cannot be proven separately here;
    // InitLocal delivery is covered by desktopWindowLifecycle single test (this example still passes without InitLocal and has been tested).
    expectLanguage(await openHelpMenuForHostRequests(server), PERSISTED);
  });

  it("CLH-02: When language writing fails, switching still reaches Main and Host of each window in real time", async function () {
    this.timeout(150000);
    await mockExternal();
    const firstHandle = await browser.getWindowHandle();
    // Only the Host of the second window fails to write setting.json; the language is switched by the settings page of the window, and persistence must fail.
    const second = await openFaultInjectedHostWindow(HOST_PRELOAD, {
      PIXCODE_E2E_FS_FAULTS: JSON.stringify([
        {
          id: "client-language-settings-write",
          code: "EACCES",
          operations: ["writeFile"],
          pathEndsWith: "setting.json",
          // By default, there is only one failure, which will be consumed by startup writing; this example requires that the Host cannot be persisted throughout the process.
          maxMatches: 0,
        },
      ]),
    });
    try {
      await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
      await selectLocaleInSettings(SWITCHED);
      // The interface language will not be rolled back if writing fails; use the help button copy to confirm that the UI has been switched to Chinese.
      // zh-CN locale copy: the Help button aria-label is asserted after switching the UI to Chinese.
      await expect($(HELP_MENU_TRIGGER)).toHaveAttribute("aria-label", "帮助");

      // Public configurations are cached by endpoint for 1 hour; new requests will be issued only when the endpoint is replaced.
      const server = await startServer();
      await seedSettings({ pixcodeEndpointOrigin: server.origin });

      expectLanguage(await openHelpMenuForHostRequests(server), SWITCHED);
      await browser.switchToWindow(firstHandle);
      expectLanguage(await openHelpMenuForHostRequests(server), SWITCHED);
      expectLanguage(await openCommunityForMainRequests(server), SWITCHED);
      // The disk is still the old language: the above request is only possible from the live language in memory.
      expect((await readSettings()).locale).toBe(PERSISTED);
    } finally {
      await browser.electron.execute(
        (electron, id) => electron.BrowserWindow.fromId(id)?.destroy(),
        second.windowId,
      );
      await browser.switchToWindow(firstHandle);
    }
  });

  it("CLH-03: After switching to Japanese/Russian/Korean, new requests for Host and Main will immediately have the corresponding BCP-47 language", async function () {
    this.timeout(180000);
    await mockExternal();
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
    for (const locale of ["ja-JP", "ru-RU", "ko-KR"] as const) {
      await selectLocaleInSettings(locale);
      // Downgrade compatibility (docs/i18n/ui-locales.md): The old fields only exist in Chinese and English, and the actual selection is in the new field of uiLocale.
      await expectPersistedLocale(locale);
      // The public configuration is cached by endpoint for 1 hour; a new endpoint is used for each language to ensure that the request is actually issued.
      const server = await startServer();
      await seedSettings({ pixcodeEndpointOrigin: server.origin });
      expectLanguage(await openHelpMenuForHostRequests(server), locale);
      expectLanguage(await openCommunityForMainRequests(server), locale);
      // Social channels are only available in Chinese and English; non-Chinese interface languages ​​open English channels.
      await browser.waitUntil(
        async () => {
          await external.update();
          return external.mock.calls.length > 0;
        },
        { timeout: 15000, timeoutMsg: `${locale}: openCommunity did not open an external link` },
      );
      expect(external.mock.calls.at(-1)?.[0]).toBe("https://example.com/E2E_CLIENT_LANGUAGE_EN");
    }
  });
  async function restartWithSeed(seed: Record<string, unknown>) {
    await waitForDefaultWorkspaceReady(30000);
    const server = await startServer();
    // The localStorage preference of the rendering process takes precedence over setting.json and is retained across restarts; clear the previous use case (CLH-03 and finally switch to
    // ko-KR), this example only verifies the reading of setting.json.
    await browser.execute(() => localStorage.removeItem("pixcode-locale-preference"));
    await quitElectronAppGracefully();
    await seedSettings({
      ...seed,
      pixcodeEndpointOrigin: server.origin,
      lastWorkspaceSession: [
        { kind: "local", workspacePath: DEFAULT_WORKSPACE, workspacePurpose: "project" },
      ],
      lastActiveTabIndex: 0,
    } as Parameters<typeof seedSettings>[0]);
    await browser.reloadSession();
    await waitForDefaultWorkspaceReady(30000);
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
    await mockExternal();
    await browser.waitUntil(async () => server.requests.some((request) => !isHost(request)), {
      timeout: 15000,
      timeoutMsg: "Main did not emit the client/configs gray prewarm after startup",
    });
    return server;
  }

  it("CLH-04: New format (old field downgraded to en-US, uiLocale=ja-JP) request still carries ja-JP after cold start", async function () {
    this.timeout(120000);
    // Main cold start synchronous reading of setting.json must take new fields first; reading old fields will degrade the first request to en-US.
    const server = await restartWithSeed({
      locale: "en-US",
      localePreference: "en-US",
      uiLocale: "ja-JP",
      uiLocalePreference: "ja-JP",
    });
    expectLanguage(
      server.requests.filter((request) => !isHost(request)),
      "ja-JP",
    );
    expectLanguage(await openHelpMenuForHostRequests(server), "ja-JP");
    await expectPersistedLocale("ja-JP");
  });

  it("CLH-05: The old fields stored directly in ja-JP (written in the internal version during the development period) are still recognized and migrated to the downgraded format.", async function () {
    this.timeout(120000);
    const server = await restartWithSeed({ locale: "ja-JP", localePreference: "ja-JP" });
    expectLanguage(
      server.requests.filter((request) => !isHost(request)),
      "ja-JP",
    );
    expectLanguage(await openHelpMenuForHostRequests(server), "ja-JP");
    // When old field values ​​that are not recognized by the old version are read, they will be immediately migrated to the disk to prevent the old version from resetting the entire settings when downgrading later.
    await expectPersistedLocale("ja-JP");
  });
});
