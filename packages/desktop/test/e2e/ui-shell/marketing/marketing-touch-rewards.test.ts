import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { marketingDeliverySchema } from "@pixcode/shared";
import {
  TID_LOGIN_TRIGGER,
  TID_LOGOUT_BUTTON,
  TID_CONFIRM_DIALOG_CONFIRM,
  TID_LOGIN_USE_API_KEY_BUTTON,
  TID_LOGIN_API_KEY_SKIP_BUTTON,
} from "@pixcode/shared/test-ids";
import {
  waitForDefaultWorkspaceReady,
  seedCredentials,
  clearAppData,
  getE2EAppDataPaths,
} from "#e2e/helpers/desktop-app";
import { assertOverlayWindowControls } from "#e2e/helpers/overlay-window-controls";

// Formal App contract testing: Web pages and App APIs are reused and isolated from HTTP fixtures, and no invitations or rewards are issued.
async function guestValue(script: string) {
  // The main-process return value of execute will serialize the guest Promise into {}; use an explicit asynchronous callback to get the real result.
  const raw = await browser.executeAsync((source, done: (result: string) => void) => {
    const view = document.querySelector('[data-testid="rewards-webview"]') as unknown as {
      executeJavaScript: (source: string) => Promise<unknown>;
    } | null;
    if (!view) {
      done(
        JSON.stringify({
          error: `Rewards guest missing: ${location.href}; ${document.title}; ${document.querySelectorAll("webview").length}`,
        }),
      );
      return;
    }
    view.executeJavaScript(source).then(
      (value) => done(JSON.stringify({ value })),
      (error) => done(JSON.stringify({ error: String(error) })),
    );
  }, script);
  const result = JSON.parse(raw);
  if (result.error) throw new Error(result.error);
  return result.value;
}

async function assertAppReportHeaders(authenticated: boolean) {
  const marker = authenticated ? "E2E_REPORT_HEADERS_LOGIN" : "E2E_REPORT_HEADERS_ANONYMOUS";
  await browser.execute(async (elementName) => {
    const api = (
      window as typeof window & {
        pixcode: {
          reportTelemetryEvent: (payload: {
            context: { clientLanguage: string; clientTimezone: string; screenResolution: string };
            elementName: string;
            eventType: string;
            eventRegion: string;
            eventExtraDetail: Record<string, string>;
          }) => Promise<void>;
        };
      }
    ).pixcode;
    await api.reportTelemetryEvent({
      context: {
        clientLanguage: "zh-CN",
        clientTimezone: "Asia/Shanghai",
        screenResolution: "1280x800",
      },
      elementName,
      eventType: "view",
      eventRegion: "app",
      eventExtraDetail: {},
    });
  }, marker);
  const origin = process.env.PIXCODE_CODING_PLAN_UPGRADE_MOCK_BASE_URL;
  const reports = (await (await fetch(`${origin}/__e2e/marketing/telemetry`)).json()) as Array<
    Record<string, unknown>
  >;
  expect(reports.find((report) => report.element === marker)).toMatchObject({
    authenticated,
    bearer: authenticated,
    languageMatches: true,
    timezoneMatches: true,
    deviceMatches: true,
    versionMatches: true,
    osMatches: true,
    userAgentMatches: true,
    title: "PixCode@electron",
    platform: true,
    channel: true,
    refererMatches: true,
  });
}

describe("Rewards website embedded integration", () => {
  it("REF-11: Banner and independent pop-up windows navigate rewards open the invitation page and report each", async () => {
    const origin = process.env.PIXCODE_CODING_PLAN_UPGRADE_MOCK_BASE_URL;
    if (!origin) throw new Error("Missing isolated App fixture");
    const assets = (await (await fetch(`${origin}/__e2e/marketing/assets`)).json()) as Record<
      string,
      { src: string; sha256: string }
    >;
    for (const position of ["banner", "popup"] as const) {
      const text = (content: string) => ({ format: "plaintext", content });
      const buttons = [
        { text: text("Open rewards"), action: { type: "navigate", args: { page: "rewards" } } },
      ];
      const delivery =
        position === "banner"
          ? { banner: { background: { type: "image", image: { default: assets.image } }, buttons } }
          : {
              popup: {
                layout: "v1",
                title: text("Rewards navigation"),
                description: text("Open rewards"),
                hero: null,
                buttons,
              },
            };
      await fetch(`${origin}/__e2e/marketing/reset`, {
        method: "POST",
        body: JSON.stringify({
          deliveries: [
            marketingDeliverySchema.parse({
              campaign_id: `rewards-${position}`,
              resource_position: position,
              priority: 90,
              ...delivery,
            }),
          ],
        }),
      });
      await browser.reloadSession();
      await waitForDefaultWorkspaceReady();
      await $(
        position === "banner"
          ? '[data-testid="marketing-banner"]'
          : '[data-testid="cloud-content-dialog"]',
      ).waitForDisplayed({ timeout: 30000 });
      const entry =
        position === "banner"
          ? $('[data-testid="marketing-banner"]').$('button[aria-label="Open rewards"]')
          : $('[data-testid="cloud-content-dialog"]').$("button=Open rewards");
      await entry.waitForDisplayed({ timeout: 30000 });
      await entry.click();
      await $('[data-testid="rewards-webview"]').waitForDisplayed();
      await browser.waitUntil(async () => {
        const state = (await (await fetch(`${origin}/__e2e/marketing/state`)).json()) as {
          events: unknown[];
        };
        return state.events.length === 1;
      });
      const state = (await (await fetch(`${origin}/__e2e/marketing/state`)).json()) as {
        events: unknown[];
      };
      expect(state.events).toEqual([
        { campaign_id: `rewards-${position}`, action_type: "confirm" },
      ]);
      await $('[data-testid="rewards-surface"]')
        // zh-CN locale copy: banner button and rewards-label matchers accept the localized zh-CN text.
        .$('button[aria-label="Close"],button[aria-label="关闭"]')
        .click();
    }
  });
  it("REF-02/03/04: The menu opens the isolated web page, the theme is not reloaded, and the language routing is switched and closed.", async () => {
    const origin = process.env.PIXCODE_CODING_PLAN_UPGRADE_MOCK_BASE_URL;
    if (!origin) throw new Error("Missing isolated App fixture");
    await fetch(`${origin}/__e2e/marketing/reset`, {
      method: "POST",
      body: JSON.stringify({ popup: false, banner: false }),
    });
    await browser.reloadSession();
    await waitForDefaultWorkspaceReady();
    // Only record whether the header is correct, and do not write the token to WebDriver results or logs; observe the real network sending phase.
    await assertAppReportHeaders(true);
    // WDIO serialization will delete the first formal parameter, the global electron must be referenced, and the session cannot be deconstructed.
    await browser.electron.execute((electron) => {
      const target = globalThis as typeof globalThis & { rewardsHeaderProbe?: unknown[] };
      target.rewardsHeaderProbe = [];
      electron.session
        .fromPartition("persist:pixcode-rewards")
        .webRequest.onSendHeaders((details) => {
          if (details.resourceType !== "mainFrame") return;
          const headers = Object.fromEntries(
            Object.entries(details.requestHeaders).map(([key, value]) => [
              key.toLowerCase(),
              value,
            ]),
          );
          target.rewardsHeaderProbe!.push({
            path: new URL(details.url).pathname,
            authenticated: Boolean(headers.authorization),
            device: Boolean(headers["x-device-mid"]),
            version: Boolean(headers["x-pixcode-app-version"]),
            platform: Boolean(headers["x-platform"]),
            timezone: Boolean(headers["x-client-timezone"]),
            language: Boolean(headers["x-client-language"]),
          });
        });
    });
    await $(`[data-testid="${TID_LOGIN_TRIGGER}"]`).click();
    const entry = $('[data-testid="rewards-menu-item"]');
    await entry.waitForDisplayed();
    expect(await entry.$("svg.lucide-gift").isExisting()).toBe(true);
    // The entry is the informational Rewards page, not a live referral action.
    expect(await entry.getText()).toMatch(/^Rewards\s*Soon$/);
    expect(await entry.$('[data-testid="rewards-reward-badge"]').isExisting()).toBe(true);
    // Screenshots are only written to the product directory provided by the runner to prevent the system's temporary directory from damaging cross-platform isolation.
    if (process.env.PIXCODE_E2E_ARTIFACT_DIR)
      await browser.saveScreenshot(
        join(process.env.PIXCODE_E2E_ARTIFACT_DIR, "rewards-reward-menu.png"),
      );
    const order = await browser.execute(() => {
      const entry = document.querySelector('[data-testid="rewards-menu-item"]');
      return entry?.previousElementSibling?.getAttribute("data-testid");
    });
    // Upgrade is hidden until a real coding-plan provider exists, so Rewards follows Usage stats.
    expect(order).toBe("sidebar-coding-plan-usage-button");
    await entry.click();
    await $('[data-testid="rewards-webview"]').waitForDisplayed();
    await assertOverlayWindowControls('[data-testid="rewards-surface"]');
    await browser.waitUntil(
      async () =>
        guestValue(
          `Boolean(window.pixcodeBridge?.getTheme() && document.querySelector('[data-app-auth]'))`,
        ) as Promise<boolean>,
      { timeout: 60000 },
    );
    expect(await guestValue(`typeof window.pixcodeBridge.notifyPurchaseComplete`)).toBe(
      "undefined",
    );
    expect(await guestValue(`window.pixcodeBridge.getAuthState().status`)).toBe("ready");
    const firstHeaders = await browser.electron.execute(
      () =>
        (globalThis as typeof globalThis & { rewardsHeaderProbe: unknown[] }).rewardsHeaderProbe[0],
    );
    expect(firstHeaders).toMatchObject({
      authenticated: false,
      device: false,
      version: false,
      platform: false,
      timezone: false,
      language: false,
    });
    expect(await $('[data-testid="rewards-webview"]').getAttribute("partition")).toBe(
      "persist:pixcode-rewards",
    );
    expect(await guestValue(`location.pathname`)).toMatch(/^\/(cn|en)\/rewards$/);
    expect(
      await guestValue(
        `(() => { const before = JSON.stringify(window.pixcodeBridge.getAuthState()); window.dispatchEvent(new CustomEvent('pixcode-referrals-context', { detail: { theme: 'pixcode-dark', locale: 'en-US', auth: {status:'anonymous',provider:null,revision:99999} } })); return JSON.stringify(window.pixcodeBridge.getAuthState()) === before; })()`,
      ),
    ).toBe(true);
    expect(
      await guestValue(
        `(() => { const provider = window.pixcodeBridge.getAuthState().provider; return { oauth: Boolean(localStorage.getItem('oauth:' + provider + ':access_token')), jwt: Boolean(localStorage.getItem('pixcodejwttoken')), other: localStorage.getItem('oauth:' + (provider === 'zai' ? 'account-provider' : 'zai') + ':access_token') === null }; })()`,
      ),
    ).toEqual({ oauth: true, jwt: true, other: true });
    await guestValue(`window.__rewardsNoReload = "same-document"`);
    for (const theme of ["pixcode-light", "pixcode-dark"]) {
      await browser.execute(
        (value) =>
          (
            window as typeof window & { __testActions: { setTheme: (value: string) => void } }
          ).__testActions.setTheme(value),
        theme,
      );
      await browser.waitUntil(
        async () =>
          (await guestValue(`document.querySelector('[data-embedded]').dataset.theme`)) ===
          (theme === "pixcode-light" ? "light" : "dark"),
      );
      expect(await guestValue(`window.__rewardsNoReload`)).toBe("same-document");
      // REF-10: You cannot limit the width of the web page viewport and content, otherwise the scroll bar will fall in the middle of the window.
      const before = await browser.execute(() => {
        const view = document
          .querySelector('[data-testid="rewards-webview"]')!
          .getBoundingClientRect();
        const header = document
          .querySelector('[data-testid="rewards-surface"] header')!
          .getBoundingClientRect();
        return { left: view.left, right: view.right, width: innerWidth, headerTop: header.top };
      });
      expect(Math.abs(before.left)).toBeLessThanOrEqual(1);
      expect(Math.abs(before.right - before.width)).toBeLessThanOrEqual(1);
      await guestValue(`window.scrollTo(0, 400)`);
      await browser.waitUntil(async () => (await guestValue(`window.scrollY`)) > 0);
      expect(
        await browser.execute(
          () =>
            document
              .querySelector('[data-testid="rewards-surface"] header')!
              .getBoundingClientRect().top,
        ),
      ).toBe(before.headerTop);
      if (process.env.PIXCODE_E2E_ARTIFACT_DIR)
        await browser.saveScreenshot(
          join(process.env.PIXCODE_E2E_ARTIFACT_DIR, `rewards-scroll-${theme}.png`),
        );
      await guestValue(`window.scrollTo(0, 0)`);
      if (theme === "pixcode-light" && process.env.PIXCODE_E2E_ARTIFACT_DIR)
        await browser.saveScreenshot(
          join(process.env.PIXCODE_E2E_ARTIFACT_DIR, "rewards-embedded-light.png"),
        );
    }
    for (const locale of ["zh-CN", "en-US"]) {
      await browser.execute(
        (value) =>
          (
            window as typeof window & { __testActions: { setLocale: (value: string) => void } }
          ).__testActions.setLocale(value),
        locale,
      );
      await browser.waitUntil(
        async () =>
          (await guestValue(`location.pathname`)) ===
          `/${locale === "zh-CN" ? "cn" : "en"}/rewards`,
        { timeout: 30000 },
      );
    }
    const directory = process.env.PIXCODE_E2E_ARTIFACT_DIR;
    if (!directory) throw new Error("Missing artifact directory");
    await browser.saveScreenshot(join(directory, "rewards-embedded-dark.png"));
    await $('[data-testid="rewards-surface"]')
      .$('button[aria-label="Refresh"],button[aria-label="刷新"]')
      .click();
    await browser.waitUntil(
      async () => (await guestValue(`window.pixcodeBridge?.getAuthState()?.status`)) === "ready",
    );
    expect(await guestValue(`document.querySelector('[data-embedded]').dataset.theme`)).toBe(
      "dark",
    );
    const sentHeaders = await browser.electron.execute(
      () =>
        (globalThis as typeof globalThis & { rewardsHeaderProbe: unknown[] }).rewardsHeaderProbe,
    );
    expect(sentHeaders.length).toBeGreaterThanOrEqual(2);
    for (const header of sentHeaders)
      expect(header).toMatchObject({
        authenticated: false,
        device: false,
        version: false,
        platform: false,
        timezone: false,
        language: false,
      });
    await browser.electron.execute((electron) => {
      electron.session.fromPartition("persist:pixcode-rewards").webRequest.onSendHeaders(null);
      delete (globalThis as typeof globalThis & { rewardsHeaderProbe?: unknown[] })
        .rewardsHeaderProbe;
    });
    await $('[data-testid="rewards-surface"]')
      .$('button[aria-label="Close"],button[aria-label="关闭"]')
      .click();
    await $('[data-testid="rewards-surface"]').waitForExist({ reverse: true });
    await $(`[data-testid="${TID_LOGIN_TRIGGER}"]`).click();
    await $('[data-testid="rewards-menu-item"]').click();
    await browser.waitUntil(
      async () => (await guestValue(`window.pixcodeBridge?.getAuthState()?.status`)) === "ready",
    );
    await $('[data-testid="rewards-surface"]')
      .$('button[aria-label="Close"],button[aria-label="关闭"]')
      .click();
    await $('[data-testid="rewards-surface"]').waitForExist({ reverse: true });
  });
  it("REF-12: Anonymous marketing navigation opens login, does not open the invitation page after cancellation and retains confirm for reporting", async () => {
    const origin = process.env.PIXCODE_CODING_PLAN_UPGRADE_MOCK_BASE_URL;
    if (!origin) throw new Error("Missing isolated App fixture");
    const byId = (id: string) => $(`[data-testid="${id}"]`);
    // Reuse the real exit process of the anonymous marketing use case, only preventing the test process from exiting and not forging the login status.
    const relaunch = await browser.electron.mock("app", "relaunch");
    const quit = await browser.electron.mock("app", "quit");
    await relaunch.mockResolvedValue(undefined);
    await quit.mockResolvedValue(undefined);
    try {
      await byId(TID_LOGIN_TRIGGER).click();
      await byId(TID_LOGOUT_BUTTON).click();
      await byId(TID_CONFIRM_DIALOG_CONFIRM).waitForDisplayed();
      await byId(TID_CONFIRM_DIALOG_CONFIRM).click();
      await browser.waitUntil(
        async () => {
          await relaunch.update();
          await quit.update();
          return relaunch.mock.calls.length === 1 && quit.mock.calls.length === 1;
        },
        { timeout: 30000 },
      );
    } finally {
      await browser.electron.restoreAllMocks();
    }
    await browser.reloadSession();
    await browser.waitUntil(
      async () =>
        (await byId(TID_LOGIN_TRIGGER).isExisting()) ||
        (await byId(TID_LOGIN_USE_API_KEY_BUTTON).isExisting()),
      { timeout: 30000 },
    );
    if (await byId(TID_LOGIN_USE_API_KEY_BUTTON).isExisting()) {
      await byId(TID_LOGIN_USE_API_KEY_BUTTON).click();
      await byId(TID_LOGIN_API_KEY_SKIP_BUTTON).click();
    }
    await waitForDefaultWorkspaceReady();
    await assertAppReportHeaders(false);
    const assets = (await (await fetch(`${origin}/__e2e/marketing/assets`)).json()) as Record<
      string,
      { src: string; sha256: string }
    >;
    await fetch(`${origin}/__e2e/marketing/reset`, {
      method: "POST",
      body: JSON.stringify({
        deliveries: [
          marketingDeliverySchema.parse({
            campaign_id: "rewards-anonymous",
            resource_position: "banner",
            priority: 90,
            banner: {
              background: { type: "image", image: { default: assets.image } },
              buttons: [
                {
                  text: { format: "plaintext", content: "Open rewards" },
                  action: { type: "navigate", args: { page: "rewards" } },
                },
              ],
            },
          }),
        ],
      }),
    });
    await browser.execute(() => window.dispatchEvent(new Event("online")));
    await byId("marketing-banner").waitForDisplayed({ timeout: 30000 });
    await byId("marketing-banner").$('button[aria-label="Open rewards"]').click();
    await byId(TID_LOGIN_USE_API_KEY_BUTTON).waitForDisplayed();
    await assertOverlayWindowControls("main");
    expect(await byId("rewards-webview").isExisting()).toBe(false);
    await browser.waitUntil(async () => {
      const state = (await (await fetch(`${origin}/__e2e/marketing/state`)).json()) as {
        events: unknown[];
      };
      return state.events.length === 1;
    });
    const state = (await (await fetch(`${origin}/__e2e/marketing/state`)).json()) as {
      events: unknown[];
      requestDetails: Array<{ path: string; headers: { authenticated: boolean } }>;
    };
    expect(state.events).toEqual([{ campaign_id: "rewards-anonymous", action_type: "confirm" }]);
    expect(
      state.requestDetails
        .filter((request) => request.path.endsWith("/touch/action"))
        .every((request) => !request.headers.authenticated),
    ).toBe(true);
    await byId(TID_LOGIN_USE_API_KEY_BUTTON).click();
    await byId(TID_LOGIN_API_KEY_SKIP_BUTTON).click();
    await waitForDefaultWorkspaceReady();
    expect(await byId("rewards-webview").isExisting()).toBe(false);
  });
  it("REF-CN: Domestic main login reward page only accepts main JWT", async function () {
    this.timeout(120000);
    await clearAppData();
    await seedCredentials("zai-webview-oauth-token");
    const { credentialsFile } = getE2EAppDataPaths();
    const saved = JSON.parse(await readFile(credentialsFile, "utf8"));
    for (const key of Object.keys(saved)) if (key.startsWith("oauth:")) delete saved[key];
    Object.assign(saved, {
      "oauth:active_provider": "zai_cn",
      "oauth:session_revision": "e2e-rewards-cn",
      "oauth:zai_cn:access_token": "e2e-cn-upstream-oauth",
      "oauth:zai_cn:user_info": JSON.stringify({ user_id: "e2e-cn-user", name: "CN" }),
      "oauth:linked_account-provider": JSON.stringify({
        userId: "e2e-cn-user",
        customerId: "e2e-user",
        accessToken: "e2e-linked-account-provider-jwt",
      }),
      pixcodejwttoken: "e2e-cn-pixcode-jwt",
    });
    await writeFile(credentialsFile, JSON.stringify(saved), "utf8");
    const origin = process.env.PIXCODE_CODING_PLAN_UPGRADE_MOCK_BASE_URL;
    await fetch(`${origin}/__e2e/marketing/reset`, {
      method: "POST",
      body: JSON.stringify({ popup: false, banner: false }),
    });
    await browser.reloadSession();
    await waitForDefaultWorkspaceReady();
    await $(`[data-testid="${TID_LOGIN_TRIGGER}"]`).click();
    await $('[data-testid="rewards-menu-item"]').click();
    await $('[data-testid="rewards-webview"]').waitForDisplayed();
    await browser.waitUntil(
      async () => (await guestValue(`window.pixcodeBridge?.getAuthState()?.provider`)) === "zai_cn",
      { timeout: 15000 },
    );
    expect(
      await guestValue(
        `({ status: window.pixcodeBridge.getAuthState().status, jwt: localStorage.getItem("pixcodejwttoken") === "e2e-cn-pixcode-jwt", noUpstream: !localStorage.getItem("oauth:zai_cn:access_token"), noLinked: !localStorage.getItem("oauth:account-provider:access_token") })`,
      ),
    ).toEqual({ status: "ready", jwt: true, noUpstream: true, noLinked: true });
    await $('[data-testid="rewards-surface"]')
      .$('button[aria-label="Close"],button[aria-label="关闭"]')
      .click();
  });
});
