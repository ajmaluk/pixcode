import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright-core";
import {
  TID_TASK_ITEM,
  TID_V4_HOOK_DETAILS_CONTENT,
  TID_V4_HOOK_DETAILS_TRIGGER,
  testId,
} from "@pixcode/shared/test-ids";
import { clearAppData, DEFAULT_WORKSPACE, seedSettings } from "#e2e/helpers/desktop-app";
import { countUpstreamRequestsContaining } from "#e2e/helpers/conversation-session-network";
import {
  HOOKS_CASE_MARKERS,
  hasHookRecord,
  installHooksLifecycleFixture,
  restoreHooksLifecycleFixture,
  waitForHookScenarioTrace,
} from "#e2e/helpers/hooks-lifecycle-fixture";
import { openMobilePairingPage, seedMobileFixtureLogin } from "#e2e/helpers/mobile-pairing";
import { skipOccupationOnboardingIfPresent } from "#e2e/helpers/occupation-onboarding";
import { selectUpstreamModel, selectUpstreamThoughtLevel } from "#e2e/helpers/upstream-provider";
import {
  getV4ConversationState,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4ConversationState,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";
import { obtainUnreadPairingUrl, showMobileTaskHome } from "#e2e/helpers/web-remote-unread";
import { openWorkspaceDraftFromSidebar } from "#e2e/helpers/workspace-agent-warmup";

// ZCT-2118215639243444224: Chrome 109 remotely opens a session containing Hook records, and the Hook details component is called
// executions.toSorted throws TypeError, and the area error boundary displays "There is something wrong with this interface."
// This use case opens a similar session on the mobile web and expands Hook details; by default, the new version of Chrome is used for regression.
// Set PIXCODE_E2E_MOBILE_BROWSER_EXECUTABLE to switch to lower version browser verification polyfill.
const CASE_MARKER = "HK-MOB-01";
const artifactDir = resolve(process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/hooks-mobile");
// The Chinese alternative below matches the zh-CN locale resource.
const REGION_ERROR_TEXT = /这块界面出了点问题|This section ran into a problem/u;

describe("Hook details mobile web remote control", () => {
  before(async function () {
    this.timeout(120000);
    await installHooksLifecycleFixture();
    await seedSettings({ locale: "zh-CN", localePreference: "zh-CN" });
    await skipOccupationOnboardingIfPresent();
    await prepareV4ConversationE2E();
  });

  after(async () => {
    await restoreHooksLifecycleFixture();
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it(`${CASE_MARKER}: on mobile, open a session with Hook records; Hook details expand without triggering a region error`, async function () {
    this.timeout(240000);
    await openWorkspaceDraftFromSidebar(DEFAULT_WORKSPACE);
    await selectUpstreamModel();
    await selectUpstreamThoughtLevel();
    // UserPromptSubmit Hook is intercepted in front of the model and only generates Hook records without upstream playback.
    const marker = HOOKS_CASE_MARKERS.promptBlock;
    await sendV4Prompt(`${marker}: this prompt must be blocked before the model.`);
    await waitForV4TimelineContaining(marker);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && Boolean(snapshot.taskId),
      "Session did not return to idle after the Hook interception",
      60000,
    );
    await waitForHookScenarioTrace(
      marker,
      (records) =>
        hasHookRecord(records, {
          executor: "process",
          hook_event_name: "UserPromptSubmit",
          phase: "completed",
        }),
      "UserPromptSubmit Hook did not finish executing",
    );
    expect(await countUpstreamRequestsContaining(marker)).toBe(0);
    const taskId = (await getV4ConversationState()).taskId;
    if (!taskId) throw new Error("Hook session is missing taskId");
    const triggerTestId = await browser.waitUntil(
      () =>
        browser.execute(
          (text: string, prefix: string) =>
            Array.from(document.querySelectorAll<HTMLElement>("[data-turn-id]"))
              .find((turn) => turn.textContent?.includes(text))
              ?.querySelector<HTMLElement>(`[data-testid^="${prefix}-"]`)
              ?.getAttribute("data-testid") ?? false,
          marker,
          TID_V4_HOOK_DETAILS_TRIGGER,
        ),
      { timeout: 15000, timeoutMsg: "Hook details entry did not appear on desktop" },
    );
    const turnId = triggerTestId.slice(TID_V4_HOOK_DETAILS_TRIGGER.length + 1);

    const endpoint = process.env.PIXCODE_WEB_REMOTE_CONTROL_URL;
    if (!endpoint) throw new Error("mobile fixture missing");
    const pairingUrl = await obtainUnreadPairingUrl(new URL(endpoint).origin);
    const executablePath = process.env.PIXCODE_E2E_MOBILE_BROWSER_EXECUTABLE;
    const chrome = await chromium.launch({
      ...(executablePath ? { executablePath } : { channel: "chrome" }),
      headless: true,
    });
    const pageErrors: string[] = [];
    try {
      const context = await chrome.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        locale: "zh-CN",
      });
      await seedMobileFixtureLogin(context);
      const page = await context.newPage();
      page.on("pageerror", (error) => pageErrors.push(error.message));
      await openMobilePairingPage(page, pairingUrl, {
        artifactDir,
        caseMarker: CASE_MARKER,
        phase: "pairing",
        readySelector: '[data-testid="sidebar"], [data-mobile-page="chat"]',
      });
      const browserVersion = chrome.version();
      await showMobileTaskHome(page);
      const toggles = page.getByTestId("virtual-project-toggle");
      for (let index = 0; index < (await toggles.count()); index++) {
        const toggle = toggles.nth(index);
        if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
      }
      await mkdir(artifactDir, { recursive: true });
      const content = page.getByTestId(testId(TID_V4_HOOK_DETAILS_CONTENT, turnId));
      try {
        await page.getByTestId(testId(TID_TASK_ITEM, taskId)).first().click();
        const session = page.locator(`[data-session-id="${taskId}"]`);
        await session.getByText(marker, { exact: false }).first().waitFor({ timeout: 30000 });
        const trigger = session.getByTestId(testId(TID_V4_HOOK_DETAILS_TRIGGER, turnId));
        await trigger.waitFor({ timeout: 30000 });
        await trigger.click();
        await content.waitFor({ timeout: 15000 });
      } catch (error) {
        // The area error boundary will replace the entire round of content. When waiting for timeout, live text and screenshots are required to distinguish the reason.
        await page.screenshot({ path: resolve(artifactDir, `${CASE_MARKER}-failure.png`) });
        await writeFile(
          resolve(artifactDir, `${CASE_MARKER}-failure.json`),
          JSON.stringify(
            { browserVersion, bodyText: await page.locator("body").innerText(), pageErrors },
            null,
            2,
          ),
        );
        throw error;
      }
      const contentText = (await content.textContent()) ?? "";
      const bodyText = await page.locator("body").innerText();
      await page.screenshot({ path: resolve(artifactDir, `${CASE_MARKER}-mobile.png`) });
      await writeFile(
        resolve(artifactDir, `${CASE_MARKER}.json`),
        JSON.stringify({ browserVersion, taskId, turnId, contentText, pageErrors }, null, 2),
      );
      expect(contentText).toContain("UserPromptSubmit");
      expect(REGION_ERROR_TEXT.test(bodyText)).toBe(false);
      expect(pageErrors).toEqual([]);
    } finally {
      await chrome.close();
    }
  });
});
