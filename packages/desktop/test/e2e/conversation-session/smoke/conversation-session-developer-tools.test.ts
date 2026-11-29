import { TID_SIDE_PANE_TOGGLE, TID_V4_COMPOSER_INPUT } from "@pixcode/shared/test-ids";
import { clearAppData, switchToNewestWindow } from "#e2e/helpers/desktop-app";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
} from "#e2e/helpers/v4-conversation";

describe("DBG01 Developer Tools Request Diagnosis", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });
  it("After completing the request, open the panel and restore the token, network, and TPS after the first token.", async function () {
    this.timeout(120_000);
    // When the isolated user directory is started for the first time, it will enter the boot page. Exit first and then enter the actual task.
    await browser.waitUntil(
      async () => {
        await switchToNewestWindow();
        return (
          (await $('[data-testid="onboarding-page"]').isDisplayed()) ||
          (await $(`[data-testid="${TID_V4_COMPOSER_INPUT}"]`).isDisplayed())
        );
      },
      { timeout: 30_000, timeoutMsg: "First-run guide or Composer did not appear" },
    );
    if (await $('[data-testid="onboarding-page"]').isDisplayed()) await browser.keys("Escape");
    await prepareV4ConversationE2E();
    await sendV4Prompt("E2E_DEVELOPER_TOOLS: Reply with exactly upstream-e2e-ok.");
    await waitForV4AssistantMessageContaining("upstream-e2e-ok");
    await waitForV4ConversationState(
      (state) => state.state === "idle",
      "Main request has not finished",
    );
    await browser.execute(() => {
      localStorage.setItem("pixcode:developer-tools:enabled", "1");
      window.dispatchEvent(new Event("focus"));
    });
    const launcher = await $('[data-side-pane-open-tab-item="developer-tools"]');
    const add = await $("[data-side-pane-add-tab-trigger]");
    if (!(await launcher.isDisplayed()) && !(await add.isDisplayed())) {
      await $(`[data-testid="${TID_SIDE_PANE_TOGGLE}"]`).click();
    }
    await browser.waitUntil(
      async () => (await launcher.isDisplayed()) || (await add.isDisplayed()),
      { timeout: 15_000, timeoutMsg: "Right panel entry did not appear" },
    );
    if (await launcher.isDisplayed()) {
      await launcher.click();
    } else {
      await add.waitForClickable({ timeout: 15_000 });
      await add.click();
      const item = await $(
        '[data-state="active"] [data-side-pane-open-tab-item="developer-tools"]',
      );
      await item.waitForClickable({ timeout: 10_000 });
      await item.click();
    }
    await browser.waitUntil(
      async () => {
        const cell = await $('[data-testid="token-debug-tps"]');
        return (await cell.isExisting()) && Number(await cell.getText()) > 0;
      },
      { timeout: 30_000, timeoutMsg: "Request diagnostics did not reach the panel" },
    );
    const tps = Number(await $('[data-testid="token-debug-tps"]').getText());
    // The first output of replay is 2s, and the end is 5s, output=120; leaving a small time error for SDK/scheduling.
    expect(tps).toBeGreaterThan(35);
    expect(tps).toBeLessThan(45);
    const panel = await $('[data-testid="developer-tools-pane"]');
    expect(await panel.getText()).toContain("120");
    expect(await panel.$$("summary")).not.toHaveLength(0);
    expect(await panel.$('[role="alert"]').isExisting()).toBe(false);
  });
});
