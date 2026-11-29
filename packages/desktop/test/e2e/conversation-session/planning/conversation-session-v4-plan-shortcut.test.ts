// Plan mode list operations: real Tab / Enter / click only modify Composer, send reuse standard Plan.
import { clearAppData, setInputValueByTestIdDom } from "#e2e/helpers/desktop-app";
import { TID_V4_COMPOSER_INPUT } from "@pixcode/shared/test-ids";
import {
  clickV4Send,
  getV4ComposerAttachments,
  getV4ConfigProjection,
  getV4Messages,
  pasteV4ComposerImageAttachment,
  prepareV4ConversationE2E,
  sendV4Prompt,
  switchV4Mode,
  waitForV4ComposerText,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";
import { selectUpstreamModel } from "#e2e/helpers/upstream-provider";
import {
  countUpstreamTitleRequestsContaining,
  getUpstreamRequestRecordCount,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";

const SEED_PROMPT = "E2E_V4_PLAN_SHORTCUT_SEED establish an existing session";
const TASK_ONE = "E2E_V4_PLAN_SHORTCUT_TASK_ONE list the implementation steps";
const TASK_TWO = "E2E_V4_PLAN_SHORTCUT_TASK_TWO plain text";
const PLAN_OPTION = '[data-option-id="app-slash:plan"]';
let shellReady = false;

async function prepareCase() {
  // After the first test, the default project has been switched and the provider is reused to avoid repeated waiting for the startup project.
  await prepareV4ConversationE2E({ skipShellReady: shellReady, skipProvider: shellReady });
  if (shellReady) await selectUpstreamModel();
  shellReady = true;
  if ((await getV4ConfigProjection()).planEnabled) {
    await $('[data-testid="v4-composer-plan-marker"] button').click();
  }
  await switchV4Mode("build");
}

async function enterSearch(text = "/plan") {
  await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, text, {
    timeout: 15000,
    timeoutMsg: "Plan search term was not written",
  });
  await $(PLAN_OPTION).waitForDisplayed({ timeout: 15000 });
  const optionText = await $(PLAN_OPTION).getText();
  // The Chinese alternative below matches the zh-CN locale resource.
  expect(optionText).toMatch(/计划模式|Plan mode/);
  // Panel options display localized names and descriptions; `/plan` is only a search term and is not displayed as a command name
  // (See docs/plan-slash-command.md, 8f13cd8415 has restored localized labels).
  expect(optionText).not.toContain("/plan");
}

async function assertSelected(expectedText: string) {
  await waitForV4ComposerText(expectedText, "Body did not match after selecting plan mode");
  await browser.waitUntil(async () => (await getV4ConfigProjection()).planEnabled, {
    timeout: 15000,
    timeoutMsg: "Standard Plan marker was not enabled",
  });
  expect(await $(PLAN_OPTION).isExisting()).toBe(false);
  expect(
    await browser.execute(
      (id) => document.activeElement?.getAttribute("data-testid") === id,
      TID_V4_COMPOSER_INPUT,
    ),
  ).toBe(true);
}

async function establishSession() {
  await prepareCase();
  const titleCount = await countUpstreamTitleRequestsContaining(SEED_PROMPT);
  await sendV4Prompt(SEED_PROMPT);
  await waitForV4TimelineContaining("V4_PLAN_SHORTCUT_SEED_OK", 45000);
  await waitForV4Pane(
    (snapshot) =>
      !snapshot.canStop && snapshot.sessionId !== "draft" && snapshot.sessionId !== null,
    "Seed session did not complete",
    45000,
  );
  await browser.waitUntil(
    async () => (await countUpstreamTitleRequestsContaining(SEED_PROMPT)) > titleCount,
    { timeout: 30000, timeoutMsg: "Seed session title request did not complete" },
  );
}

async function setViewport(width: number | null) {
  await browser.electron.execute(async (electron, viewportWidth) => {
    const target = electron.BrowserWindow.getAllWindows().find(
      (window) => !window.isDestroyed() && window.isVisible(),
    )!;
    if (!target.webContents.debugger.isAttached()) target.webContents.debugger.attach("1.3");
    await target.webContents.debugger.sendCommand(
      viewportWidth ? "Emulation.setDeviceMetricsOverride" : "Emulation.clearDeviceMetricsOverride",
      viewportWidth
        ? { width: viewportWidth, height: 860, deviceScaleFactor: 1, mobile: false }
        : {},
    );
  }, width);
}

describe("v4 Plan picker action", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("draft Tab opens, Enter repeatedly selects idempotent; Escape does not switch mode and does not generate a message", async function () {
    this.timeout(120000);
    await prepareCase();
    const before = await getUpstreamRequestRecordCount();
    const modeBefore = (await getV4ConfigProjection()).mode;
    await enterSearch();
    expect((await getV4ConfigProjection()).planEnabled).toBe(false);
    await browser.keys("Escape");
    expect((await getV4ConfigProjection()).planEnabled).toBe(false);
    await waitForV4ComposerText("/plan", "Escape should keep the input");
    // After changing the token and reopening it, canceled candidates cannot be automatically executed.
    await enterSearch("/pla");
    await browser.keys("Tab");
    await assertSelected("");
    await enterSearch("/PLAN");
    await browser.keys("Enter");
    await assertSelected("");
    expect((await getV4ConfigProjection()).mode).toBe(modeBefore);
    expect(await getV4Messages("user")).toHaveLength(0);
    expect(await getUpstreamRequestRecordCount()).toBe(before);
  });

  it("If there is already a conversation, click to open the plan, keep the text and attachments, and send the standard plan separately.", async function () {
    this.timeout(180000);
    await establishSession();
    await pasteV4ComposerImageAttachment("e2e-plan-picker.png");
    await browser.waitUntil(
      async () => (await getV4ComposerAttachments())[0]?.uploadStatus === "ready",
      { timeout: 30000, timeoutMsg: "Attachment did not become ready" },
    );
    const attachments = await getV4ComposerAttachments();
    const rows = await getV4Messages("user");
    const requests = await getUpstreamRequestRecordCount();
    await enterSearch(`${TASK_ONE} /plan`);
    await $(PLAN_OPTION).click();
    await assertSelected(`${TASK_ONE} `);
    expect(await getV4ComposerAttachments()).toEqual(attachments);
    expect(await getV4Messages("user")).toHaveLength(rows.length);
    expect(await getUpstreamRequestRecordCount()).toBe(requests);
    await clickV4Send();
    await waitForUpstreamRequest(
      {
        lastUserMessageIncludes: [TASK_ONE, "e2e-plan-picker.png"],
        lastUserMessageExcludes: ["/plan"],
        includes: ["Plan mode is active."],
      },
      "Standard Plan request did not keep the body and attachment",
      60000,
    );
    await waitForV4TimelineContaining("V4_PLAN_SHORTCUT_TASK_ONE_OK", 60000);
  });

  it("Narrowscreen Enter selection can be exited with the standard close button; original /plan text does not trigger a mode switch", async function () {
    this.timeout(180000);
    await establishSession();
    try {
      await setViewport(390);
      await browser.waitUntil(() => browser.execute(() => window.innerWidth === 390), {
        timeout: 5000,
        timeoutMsg: "Mobile-size viewport did not take effect",
      });
      await enterSearch();
      await browser.keys("Enter");
      await assertSelected("");
      await $('[data-testid="v4-composer-plan-marker"] button').click();
      expect((await getV4ConfigProjection()).planEnabled).toBe(false);
      const raw = `/plan ${TASK_TWO}`;
      await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, raw, {
        timeout: 15000,
        timeoutMsg: "Plain text was not written",
      });
      await browser.keys("Escape");
      await clickV4Send();
      await waitForUpstreamRequest(
        { lastUserMessageIncludes: [raw] },
        "Sending still wrongly stripped /plan",
        60000,
      );
      await waitForV4TimelineContaining("V4_PLAN_SHORTCUT_TASK_TWO_OK", 60000);
      expect((await getV4ConfigProjection()).planEnabled).toBe(false);
    } finally {
      await setViewport(null);
    }
  });
});
