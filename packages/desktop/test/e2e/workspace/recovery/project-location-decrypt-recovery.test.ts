import { readFile, writeFile } from "node:fs/promises";
import { TID_LOGIN_TRIGGER, TID_TASK_SETTINGS_BUTTON } from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom, getE2EAppDataPaths } from "#e2e/helpers/desktop-app";
import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";
import { skipOccupationOnboardingIfPresent } from "#e2e/helpers/occupation-onboarding";

interface Status {
  locationRequests: number;
  tokenRequests: number;
  loginCompletions: number;
  tokenAttempts: number;
  keyCreateRequests: number;
  tokenPaths: string[];
}
const readCredentials = async () =>
  JSON.parse(await readFile(getE2EAppDataPaths().credentialsFile, "utf8")) as Record<
    string,
    string
  >;

async function assertLoggedIn(before: Record<string, string>) {
  await skipOccupationOnboardingIfPresent();
  await browser.waitUntil(
    async () => {
      const label = await browser
        .$(`[data-testid="${TID_LOGIN_TRIGGER}"]`)
        .getAttribute("aria-label");
      return label?.includes("Fixture User") === true;
    },
    { timeout: 30000, timeoutMsg: "The valid signed-in avatar was not preserved" },
  );
  const after = await readCredentials();
  for (const [key, value] of Object.entries(before)) {
    if (key.startsWith("oauth:") || key === "pixcodejwttoken" || key === "bot:e2e:credential")
      expect(after[key]).toBe(value);
  }
  const expired = await browser.execute(() =>
    // zh-CN locale copy: the session-expired and refresh matchers accept the localized zh-CN text.
    /登录已过期|Your session has expired/u.test(
      document.querySelector('[data-slot="alert-dialog-title"]')?.textContent ?? "",
    ),
  );
  expect(expired).toBe(false);
}

describe("Project location cache partial restoration", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Automatically rebuild bad locations; 503 keeps login; refresh successfully through settings after service recovery", async function () {
    this.timeout(180_000);
    const baseUrl = process.env.PIXCODE_E2E_ACCESS_TOKEN_401_URL;
    if (!baseUrl) throw new Error("Missing project location recovery fixture");
    const status = async () => (await (await fetch(`${baseUrl}/__e2e/status`)).json()) as Status;
    const before = await readCredentials();
    await browser.waitUntil(async () => (await status()).tokenRequests > 0, {
      timeout: 30000,
      timeoutMsg: "The bad cache was not rebuilt automatically and a token was not issued",
    });
    await assertLoggedIn(before);
    const healthy = await readCredentials();
    const locationKey = Object.keys(healthy).find((key) =>
      key.startsWith("project-key-location:v1:"),
    );
    expect(locationKey).toBeDefined();
    expect(healthy[locationKey!]).toMatch(/^enc:v2:/);
    expect(healthy[locationKey!]).not.toBe("enc:v1:broken-project-location");
    expect((await status()).loginCompletions).toBe(0);

    // The faulty fixture is only rewritten after the old process has completely exited, to avoid a race condition with product persistence that causes the test itself to be tested.
    const previousRequests = (await status()).locationRequests;
    await fetch(`${baseUrl}/__e2e/location-unavailable`);
    await reloadElectronSessionPreservingBrowserProfile(browser, {
      afterElectronProcessExit: async () => {
        const raw = await readCredentials();
        raw[locationKey!] = "enc:v1:broken-project-location";
        await writeFile(getE2EAppDataPaths().credentialsFile, JSON.stringify(raw));
      },
    });
    await browser.waitUntil(async () => (await status()).locationRequests > previousRequests, {
      timeout: 30000,
      timeoutMsg: "The location reconstruction 503 path was not covered",
    });
    await assertLoggedIn(healthy);
    const relaunch = await browser.electron.mock("app", "relaunch");
    await relaunch.mockResolvedValue(undefined);
    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
    await clickTestIdByDom("settings-section-nav-modelProvider");
    const previousTokens = (await status()).tokenRequests;
    await fetch(`${baseUrl}/__e2e/location-available`);
    await browser.waitUntil(
      async () =>
        browser.execute(() => {
          const button = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(
            (el) => !el.disabled && /刷新|refresh/iu.test(el.getAttribute("aria-label") ?? ""),
          );
          if (!button) return false;
          button.click();
          return true;
        }),
      { timeout: 30000, timeoutMsg: "Model provider settings have no usable refresh button" },
    );
    await browser.waitUntil(async () => (await status()).tokenRequests > previousTokens, {
      timeout: 30000,
      timeoutMsg: "A normal refresh after service recovery did not renew credentials",
    });
    await assertLoggedIn(healthy);
    expect((await status()).loginCompletions).toBe(0);
    await relaunch.update();
    expect(relaunch.mock.calls).toHaveLength(0);
    await browser.waitUntil(
      async () =>
        browser.execute(() =>
          Boolean(document.querySelector('[data-testid="settings-section-nav-modelProvider"]')),
        ),
      { timeout: 30000, timeoutMsg: "Model provider settings are unavailable after recovery" },
    );
    console.info("PROJECT_LOCATION_RECOVERY", {
      ...(await status()),
      oauthPreserved: true,
      networkFailurePreservedLogin: true,
    });
    await browser.saveScreenshot(
      `${process.env.PIXCODE_E2E_ARTIFACT_DIR}/project-location-recovered.png`,
    );
  });

  it("The cold cache of the saved Key ID is automatically restored after issuing 503 without re-logging in.", async function () {
    this.timeout(90000);
    const baseUrl = process.env.PIXCODE_E2E_ACCESS_TOKEN_401_URL!;
    const status = async () => (await (await fetch(`${baseUrl}/__e2e/status`)).json()) as Status;
    const before = await readCredentials();
    const initial = await status();
    await fetch(`${baseUrl}/__e2e/token-retry-once`);
    await reloadElectronSessionPreservingBrowserProfile(browser);
    await browser.waitUntil(async () => (await status()).tokenAttempts >= 2, {
      timeout: 30000,
      timeoutMsg: "After the first 503 with a cold cache, no automatic reissue occurred",
    });
    await assertLoggedIn(before);
    const result = await status();
    expect(result.tokenAttempts).toBe(2);
    expect(new Set(result.tokenPaths).size).toBe(1);
    expect(result.keyCreateRequests).toBe(initial.keyCreateRequests);
    expect(result.loginCompletions).toBe(0);
    const settingsVisible = await browser.execute(() =>
      Boolean(document.querySelector('[data-testid="settings-section-nav-modelProvider"]')),
    );
    if (!settingsVisible) await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
    await clickTestIdByDom("settings-section-nav-modelProvider");
    await browser.waitUntil(
      async () =>
        browser.execute(() =>
          Boolean(document.querySelector('[data-testid="settings-section-nav-modelProvider"]')),
        ),
      {
        timeout: 30000,
        timeoutMsg: "Model provider settings are unavailable after automatic recovery",
      },
    );
    await writeFile(
      `${process.env.PIXCODE_E2E_ARTIFACT_DIR}/pat-cold-retry.json`,
      JSON.stringify(result, null, 2),
    );
    await browser.saveScreenshot(`${process.env.PIXCODE_E2E_ARTIFACT_DIR}/pat-cold-retry.png`);
  });
});
