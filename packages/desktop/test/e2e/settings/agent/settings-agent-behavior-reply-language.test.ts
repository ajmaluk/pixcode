import { Key } from "webdriverio";
import {
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_REPLY_LANGUAGE_INPUT,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom, readSettings } from "#e2e/helpers/desktop-app";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

// For the use case definition, see docs/ui/settings-sidebar-layout.md "Behavior and Tool Classification Acceptance" SAB04.
// The classification list and layout screenshot of this line are in the corrected settings/agent/settings-agent-behavior.test.ts (SAB01/SAB03).
const agentNav = testId(TID_SETTINGS_SECTION_NAV, "agentBehavior");
const page = () => $(`[data-testid="${TID_SETTINGS_PAGE}"]`);
const replyLanguageInput = () => $(`[data-testid="${TID_SETTINGS_REPLY_LANGUAGE_INPUT}"]`);

describe("Agent reply language setting", () => {
  before(async () => {
    await prepareV4ConversationE2E({ skipProvider: true });
    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
    await page().waitForDisplayed();
  });

  after(async () => {
    await clearAppData();
  });

  it("SAB04: Reply language Enter and save out of focus, Esc to restore, remove spaces, clear deleted fields, keep after reopening and refreshing", async () => {
    await clickTestIdByDom(agentNav);
    const input = replyLanguageInput();
    await input.scrollIntoView();
    expect(await input.getValue()).toBe("");
    const savedAs = (value: string | undefined) =>
      browser.waitUntil(async () => (await readSettings()).replyLanguage === value, {
        timeoutMsg: `setting.json replyLanguage is not ${JSON.stringify(value)}`,
      });

    // Press Enter to save and remove the leading and trailing spaces.
    await input.setValue("  Deutsch  ");
    await browser.keys("Enter");
    await savedAs("Deutsch");
    await browser.waitUntil(async () => (await input.getValue()) === "Deutsch");

    // Esc restores the saved values ​​without writing to disk or closing the settings page.
    // The saved value comes from the setting snapshot (main broadcast refresh after writing to disk); the renderer slow snapshot may arrive late, so wait for the final value.
    await input.setValue("Français");
    await browser.keys("Escape");
    await browser.waitUntil(async () => (await input.getValue()) === "Deutsch", {
      timeoutMsg: "The input did not revert to the saved value after Esc",
    });
    expect(await page().isDisplayed()).toBe(true);
    await browser.execute(() => (document.activeElement as HTMLElement | null)?.blur());
    expect((await readSettings()).replyLanguage).toBe("Deutsch");

    // Out of focus and save the original text.
    await input.setValue("Português (Brasil)");
    await browser.execute(() => (document.activeElement as HTMLElement | null)?.blur());
    await savedAs("Português (Brasil)");

    // Saved values ​​are still displayed after leaving, reopening and refreshing.
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
    await $(`[data-testid="${agentNav}"][aria-current="page"]`).waitForExist();
    expect(await replyLanguageInput().getValue()).toBe("Português (Brasil)");
    await browser.refresh();
    await $(`[data-testid="${TID_TASK_SETTINGS_BUTTON}"]`).waitForExist({ timeout: 30_000 });
    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
    await $(`[data-testid="${agentNav}"][aria-current="page"]`).waitForExist();
    await browser.waitUntil(
      async () => (await replyLanguageInput().getValue()) === "Português (Brasil)",
    );

    // Clear and save: delete this field in setting.json.
    // WebDriver clear directly changes the value attribute, React cannot receive the input event, and the draft remains unchanged; use real select all and backspace to clear.
    await replyLanguageInput().click();
    await browser.keys([process.platform === "darwin" ? Key.Command : Key.Control, "a"]);
    await browser.keys("Backspace");
    await browser.waitUntil(async () => (await replyLanguageInput().getValue()) === "");
    await browser.execute(() => (document.activeElement as HTMLElement | null)?.blur());
    await savedAs(undefined);
    expect(Object.hasOwn(await readSettings(), "replyLanguage")).toBe(false);
  });
});
