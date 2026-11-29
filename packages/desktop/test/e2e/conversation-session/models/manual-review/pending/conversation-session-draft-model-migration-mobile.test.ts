// DMM-10: New drafts of mobile phone remote control are migrated independently. For specifications, see docs/chat/draft-model-migration.md.
// The mobile phone reads ClientConfig (the channel released this time, which also covers CCF-12) through attachment, and migrates the marks and bubbles.
// The record is stored in the mobile browser's own localStorage, the scope is mobile:<device>, and has no influence on the desktop.
import { once } from "node:events";
import { createServer } from "node:http";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";
import {
  TID_CHAT_MODEL_GUIDE,
  TID_CHAT_MODEL_SELECT_TRIGGER,
  TID_V4_COMPOSER,
} from "@pixcode/shared/test-ids";
import { encodeCustomModelValue } from "@pixcode/shared";
import {
  clearAppData,
  DEFAULT_WORKSPACE,
  pinE2ELocale,
  seedSettings,
  waitForWorkspaceApp,
} from "#e2e/helpers/desktop-app";
import { e2eMobileBrowserLaunchOptions } from "#e2e/helpers/e2e-mobile-browser-executable";
import { openMobilePairingPage, seedMobileFixtureLogin } from "#e2e/helpers/mobile-pairing";
import { seedReplayProvider } from "#e2e/helpers/model-provider-restart";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";

const CASE_MARKER = "DMM-10";
// Same as the default ID when the user is created from an official template; attribution is determined by templateId.
const OFFICIAL_PROVIDER_ID = "account-provider-standard-api";
// Use a neutral name for the model: the test will be exported with the open source, and no real pending release or migration plan can appear.
const SOURCE_MODEL = "e2e-dmm-model-a";
const TARGET_MODEL = "e2e-dmm-model-b";
// Longer Chinese copy: Line breaks are required on 390-wide mobile phones to verify that the bubble does not exceed the input box and leave a gap from the edge of the screen.
const NOTICE_ZH_CN =
  // The CJK notice copy matches the zh-CN locale resource; keep it byte-identical.
  "E2E 手机文案：新建任务的默认模型已按服务端规则切换为 e2e-dmm-model-b，可在模型菜单中改回原来的模型。";
const NOTICE_KEY = "pixcode-draft-model-migration-notice:v1";
const PROJECT_SELECTOR = '[data-testid="project-section"]';

type MobileWindow = Window & {
  __pixcodeTabStoreE2E?: { getState(): { activeWorkspacePath: string | null } };
  __pixcodeSessionStoreE2E?: {
    getState(): {
      getWorkspaceState(path: string): { draftProjectId?: string | null };
    };
  };
  __dmm10RestoreClipboard?: () => void;
};

/** The relay of the mobile phone fixture is also the control surface; the rules are issued through its client/configs, and the endpoint cannot be changed to interrupt the pairing authentication. */
async function setRelayClientConfigs(configs: Record<string, unknown>) {
  const relayUrl = process.env.PIXCODE_E2E_REMOTE_AUTH_GATE_URL?.trim();
  if (!relayUrl)
    throw new Error("mobile relay fixture is not running; cannot deliver client/configs");
  const response = await fetch(new URL("/__e2e/client-configs", relayUrl), {
    body: JSON.stringify({ configs }),
    headers: { "content-type": "application/json" },
    method: "POST",
    signal: AbortSignal.timeout(2_000),
  });
  if (!response.ok) throw new Error(`failed to deliver client/configs: status=${response.status}`);
}

describe("Draft model migration: mobile phone remote control", () => {
  after(async () => {
    await setRelayClientConfigs({}).catch(() => {});
    await clearAppData();
  });

  it("DMM-10: The mobile phone scope migrates independently and pops the bubble once, and reads the rules through attachment", async () => {
    // Host caches client/configs on a refresh interval; rules must be in place before the application reads them for the first time.
    await setRelayClientConfigs({
      draftModelMigration: {
        revision: 1,
        targetModelId: TARGET_MODEL,
        sourceModelIds: [SOURCE_MODEL],
        notice: { "zh-CN": NOTICE_ZH_CN },
      },
    });
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 45_000);
    // Restarting the profile will also retain the renderer's language preference, which must be synchronized to Chinese first to prevent it from writing back to the system language.
    await pinE2ELocale("zh-CN");
    await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE, {
      afterElectronProcessExit: async () => {
        // The mobile application reads the desktop language first; the browser locale=zh-CN cannot override the English desktop setting.
        // Drop the disk before cold start to avoid asynchronous persistence of language switching during operation and competition with mobile phone reading settings.
        await seedSettings({ locale: "zh-CN", localePreference: "zh-CN" });
        await seedReplayProvider({
          id: OFFICIAL_PROVIDER_ID,
          templateId: OFFICIAL_PROVIDER_ID,
          name: "account provider API",
          baseURL: "http://127.0.0.1:9/v1",
          models: [TARGET_MODEL, SOURCE_MODEL],
        });
      },
    });

    // Paired materials are only passed through memory and loopback, and WebDriver logs are not written.
    let receivePair!: (url: string) => void;
    const pairing = new Promise<string>((resolve) => {
      receivePair = resolve;
    });
    const receiver = createServer(async (request, response) => {
      response.setHeader("Access-Control-Allow-Origin", "*");
      if (request.method !== "OPTIONS") {
        let value = "";
        for await (const chunk of request) value += String(chunk);
        receivePair(value);
      }
      response.end();
    });
    receiver.listen(0, "127.0.0.1");
    await once(receiver, "listening");
    const address = receiver.address();
    if (!address || typeof address === "string") throw new Error("Missing pairing receiver");
    let mobile: Browser | undefined;
    let page: Page | undefined;
    const artifactDir = process.env.PIXCODE_E2E_ARTIFACT_DIR!;
    try {
      await browser.execute((port) => {
        const original = navigator.clipboard.writeText.bind(navigator.clipboard);
        (window as MobileWindow).__dmm10RestoreClipboard = () => {
          navigator.clipboard.writeText = original;
        };
        navigator.clipboard.writeText = async (text) => {
          await fetch(`http://127.0.0.1:${port}`, { method: "POST", body: text });
        };
      }, address.port);
      await $(
        'button[aria-label="移动端远程控制"], button[aria-label="Mobile remote control"]',
      ).click();
      await browser.waitUntil(
        () =>
          browser.execute(() => {
            const button = Array.from(
              document.querySelectorAll<HTMLButtonElement>(
                '[data-testid="web-remote-control-dialog-scroll"] button',
              ),
            ).find(
              (node) => /^(复制链接|Copy link)$/.test(node.innerText.trim()) && !node.disabled,
            );
            button?.click();
            return Boolean(button);
          }),
        { timeout: 60_000, timeoutMsg: "DMM-10 pairing link is unavailable" },
      );
      const pairUrl = await pairing;
      if (new URL(pairUrl).hostname !== "127.0.0.1") throw new Error("Local Web fixture required");
      mobile = await chromium.launch({
        ...e2eMobileBrowserLaunchOptions(),
        headless: true,
        args: process.env.PIXCODE_E2E_BROWSER_NO_PROXY === "1" ? ["--no-proxy-server"] : [],
      });
      const context = await mobile.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        locale: "zh-CN",
      });
      await seedMobileFixtureLogin(context);
      page = await context.newPage();
      await openMobilePairingPage(page, pairUrl, {
        artifactDir,
        caseMarker: CASE_MARKER,
        phase: "pair",
        readySelector: PROJECT_SELECTOR,
      });

      // Enter the new draft of the project, read the scope from the mobile store, and construct the mobile version of "official template + source model" Recent.
      const openProjectDraft = async () => {
        await page!
          .locator(PROJECT_SELECTOR)
          .getByTestId("virtual-project-create-task")
          .first()
          .tap();
        await page!.locator('[data-mobile-page="chat"]').waitFor();
      };
      await openProjectDraft();
      // When the application completes language hydration and then sources the model, "no matching copy" cannot cover up bubble assertions.
      await page.waitForFunction(() => document.documentElement.lang === "zh-CN");
      const recentKey = await page.evaluate(() => {
        const target = window as MobileWindow;
        const path = target.__pixcodeTabStoreE2E!.getState().activeWorkspacePath!;
        const projectId = target
          .__pixcodeSessionStoreE2E!.getState()
          .getWorkspaceState(path).draftProjectId;
        // The phone namespace comes from the pairing parameters; it is taken from the existing keys to avoid recalculation of the device identity on the test side.
        const existing = Object.keys(localStorage).find((key) =>
          key.startsWith("pixcode-composer-workspace-scope:v1:"),
        );
        const scope = existing
          ? (JSON.parse(localStorage.getItem(existing)!) as {
              clientNamespace: string;
              hostId: string;
            })
          : null;
        if (!scope?.clientNamespace.startsWith("mobile:")) {
          throw new Error(`mobile draft scope is not ready: ${existing ?? "none"}`);
        }
        return `pixcode-composer-recent:v2:${JSON.stringify([scope.clientNamespace, scope.hostId, projectId ?? null])}`;
      });
      await page.evaluate(
        ({ key, providerId, modelId }) =>
          localStorage.setItem(
            key,
            JSON.stringify({
              modelSelection: { providerId, modelId, options: { reasoningLevel: "disabled" } },
              mode: "build",
              order: 1,
            }),
          ),
        { key: recentKey, providerId: OFFICIAL_PROVIDER_ID, modelId: SOURCE_MODEL },
      );
      // Go back to the home page and create a new one, and let the Recent initialization written from above open this time.
      await page.getByRole("button", { name: /返回任务首页|Back to task home/ }).tap();
      await openProjectDraft();

      const expectedValue = encodeCustomModelValue(OFFICIAL_PROVIDER_ID, TARGET_MODEL);
      const trigger = page.getByTestId(TID_CHAT_MODEL_SELECT_TRIGGER).first();
      await page.waitForFunction(
        ({ selector, value }) =>
          document.querySelector<HTMLElement>(selector)?.dataset.modelCurrentValue === value,
        { selector: `[data-testid="${TID_CHAT_MODEL_SELECT_TRIGGER}"]`, value: expectedValue },
        { timeout: 30_000 },
      );
      expect(await trigger.getAttribute("data-model-current-value")).toBe(expectedValue);
      // Radix Tooltip renders another copy of VisuallyHidden (role=tooltip, 1px cropped) for use by aria-describedby,
      // Playwright still treats them as visible; only the portion of the bubble that is actually visible is taken according to the overlay structure.
      const guide = page.locator(
        `[data-slot="tooltip-content"] [data-testid="${TID_CHAT_MODEL_GUIDE}"]:not([role="tooltip"] *)`,
      );
      await guide.waitFor({ timeout: 15_000 });
      expect((await guide.innerText()).trim()).toBe(NOTICE_ZH_CN);
      await page.screenshot({ path: join(artifactDir, "dmm-10-mobile-guide.png") });
      // Layout: Do not exceed the input box, be at least 8px from the edge of the screen, and wrap long copy.
      const layout = await page.evaluate(
        ({ guideTestId, triggerTestId, composerTestId }) => {
          const guideElement = Array.from(
            document.querySelectorAll<HTMLElement>(`[data-testid="${guideTestId}"]`),
          ).find((element) => !element.closest('[role="tooltip"]'));
          const bubble = guideElement?.closest<HTMLElement>('[data-slot="tooltip-content"]');
          const trigger = Array.from(
            document.querySelectorAll<HTMLElement>(`[data-testid="${triggerTestId}"]`),
          ).find((element) => element.getClientRects().length > 0);
          const composer = trigger?.closest<HTMLElement>(`[data-testid="${composerTestId}"]`);
          const text = guideElement?.firstElementChild as HTMLElement | null | undefined;
          if (!bubble || !trigger || !composer || !text) return null;
          return {
            bubble: bubble.getBoundingClientRect().toJSON() as DOMRect,
            trigger: trigger.getBoundingClientRect().toJSON() as DOMRect,
            composer: composer.getBoundingClientRect().toJSON() as DOMRect,
            textHeight: text.getBoundingClientRect().height,
            // When line-height is normal, the height of a single line is estimated to be 1.2 times the font size.
            lineHeight:
              Number.parseFloat(getComputedStyle(text).lineHeight) ||
              Number.parseFloat(getComputedStyle(text).fontSize) * 1.2,
            viewport: window.innerWidth,
          };
        },
        {
          guideTestId: TID_CHAT_MODEL_GUIDE,
          triggerTestId: TID_CHAT_MODEL_SELECT_TRIGGER,
          composerTestId: TID_V4_COMPOSER,
        },
      );
      if (!layout) throw new Error("bubble, model button, or input not found");
      console.log(`[DMM-10] bubble layout ${JSON.stringify(layout)}`);
      // The entire row of bubbles cannot be placed on the left side of the button on the mobile phone, and the collision processing will translate to the right; the requirement is that it does not exceed the input box and does not stick to the edge of the screen.
      expect(layout.bubble.right).toBeLessThanOrEqual(layout.composer.right + 0.5);
      expect(layout.bubble.left).toBeGreaterThanOrEqual(layout.composer.left - 0.5);
      expect(layout.bubble.left).toBeGreaterThanOrEqual(8 - 0.5);
      expect(layout.bubble.right).toBeLessThanOrEqual(layout.viewport - 8 + 0.5);
      if (layout.textHeight < layout.lineHeight * 2 - 1)
        throw new Error(`mobile long copy did not wrap: ${JSON.stringify(layout)}`);
      expect(
        JSON.parse((await page.evaluate((key) => localStorage.getItem(key), NOTICE_KEY))!),
      ).toEqual({ revision: 1 });
      const migratedRecent = JSON.parse(
        (await page.evaluate((key) => localStorage.getItem(key), recentKey))!,
      ) as { modelSelection: { modelId: string }; mode: string };
      expect(migratedRecent.modelSelection.modelId).toBe(TARGET_MODEL);
      expect(migratedRecent.mode).toBe("build");

      // Mobile migration does not write to the desktop: There are no migration marks and bubble records of the mobile scope in the desktop browser storage.
      const desktopNotice = await browser.execute(
        (key) => window.localStorage.getItem(key),
        NOTICE_KEY,
      );
      expect(desktopNotice).toBeNull();
    } finally {
      await browser
        .execute(() => (window as MobileWindow).__dmm10RestoreClipboard?.())
        .catch(() => {});
      await page?.close().catch(() => {});
      await mobile?.close().catch(() => {});
      receiver.closeAllConnections();
      await new Promise<void>((resolve) => receiver.close(() => resolve()));
    }
  });
});
