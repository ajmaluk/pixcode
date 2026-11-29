import {
  TID_COMPOSER_REMOTE_CONNECTION,
  TID_COMPOSER_WORKSPACE_TRIGGER,
  TID_DOCKER_CONTAINER_INPUT,
  TID_REMOTE_KIND_DOCKER,
  TID_REMOTE_KIND_SERVER,
  TID_REMOTE_KIND_SSH,
  TID_REMOTE_KIND_WSL,
  TID_SERVER_URL_INPUT,
  TID_SETTINGS_PAGE,
  TID_SSH_DIALOG,
  TID_SSH_HOST_INPUT,
  TID_SSH_SUCCESS,
  TID_WSL_USER_INPUT,
} from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByWebDriver } from "#e2e/helpers/desktop-app";
import { skipOccupationOnboardingIfPresent } from "#e2e/helpers/occupation-onboarding";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_REMOTE_KIND_DOUBLE_CLICK";
const dialogSelector = `[data-testid="${TID_SSH_DIALOG}"]`;
const kindCases = [
  { card: TID_REMOTE_KIND_SSH, field: TID_SSH_HOST_INPUT },
  { card: TID_REMOTE_KIND_SERVER, field: TID_SERVER_URL_INPUT },
  { card: TID_REMOTE_KIND_WSL, field: TID_WSL_USER_INPUT },
  { card: TID_REMOTE_KIND_DOCKER, field: TID_DOCKER_CONTAINER_INPUT },
];

describe(`${CASE_MARKER}: new remote connection entry`, () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("CWP20: The classification form switches between single-click and double-click without submitting, and can be reopened after canceling and returning to chat.", async function () {
    this.timeout(90_000);
    await skipOccupationOnboardingIfPresent();
    await prepareV4ConversationE2E({ skipProvider: true });
    await openFromChat();

    expect(await $(`[data-testid="${TID_REMOTE_KIND_SSH}"]`).isDisplayed()).toBe(true);
    expect(await $(`[data-testid="${TID_REMOTE_KIND_DOCKER}"]`).isDisplayed()).toBe(true);

    for (const { card, field } of kindCases) {
      if (!(await $(`[data-testid="${card}"]`).isExisting())) continue;

      await clickTestIdByWebDriver(card);
      await expectSettings(card, field);

      // Access another type first and then return to ensure that the new entry does not reuse the previous form type.
      const other = kindCases.find(
        (item) =>
          item.card ===
          (card === TID_REMOTE_KIND_SSH ? TID_REMOTE_KIND_DOCKER : TID_REMOTE_KIND_SSH),
      )!;
      await clickTestIdByWebDriver(other.card);
      await expectSettings(other.card, other.field);
      await $(`[data-testid="${card}"]`).doubleClick();
      await expectSettings(card, field);

      // Root cause: The chat portal has directly opened the device management classification form, the type segment will not disappear, and there is no "return to list".
      // Use true cancellation to return to the original chat, and then reopen the verification segment to still be able to switch by double-clicking without borrowing the anchor point of the old page.
      await dialogAction("取消", "Cancel").click();
      await $(dialogSelector).waitForExist({ reverse: true });
      await $(`[data-testid="${TID_SETTINGS_PAGE}"]`).waitForDisplayed({ reverse: true });
      await $(`[data-testid="${TID_COMPOSER_WORKSPACE_TRIGGER}"]`).waitForClickable();
      await openFromChat();
      await $(`[data-testid="${card}"]`).doubleClick();
      await expectSettings(card, field);
    }
    await dialogAction("取消", "Cancel").click();
    await $(dialogSelector).waitForExist({ reverse: true });
  });
});

function dialogAction(zh: string, en: string) {
  return $(dialogSelector).$(`.//button[normalize-space(.)="${zh}" or normalize-space(.)="${en}"]`);
}

async function expectSettings(card: string, field: string) {
  await $(`[data-testid="${field}"]`).waitForDisplayed({
    timeout: 10_000,
    timeoutMsg: `${CASE_MARKER}: Did not enter the configuration page for ${field}`,
  });
  expect(await $(`[data-testid="${TID_REMOTE_KIND_SSH}"]`).isDisplayed()).toBe(true);
  expect(await $(`[data-testid="${card}"]`).getAttribute("aria-pressed")).toBe("true");
  expect(await $(dialogSelector).$("nav").isExisting()).toBe(false);
  expect(await $(dialogSelector).$("form button[type='submit']").isEnabled()).toBe(true);
  expect(await $(dialogSelector).getAttribute("data-cwp20-submit-count")).toBe("0");
  expect(await $(dialogSelector).$('[data-testid="remote-connection-stages"]').isExisting()).toBe(
    false,
  );
  expect(await $(`[data-testid="${TID_SSH_SUCCESS}"]`).isExisting()).toBe(false);
}

async function openFromChat() {
  await clickTestIdByWebDriver(TID_COMPOSER_WORKSPACE_TRIGGER);
  await clickTestIdByWebDriver(TID_COMPOSER_REMOTE_CONNECTION);
  await $(dialogSelector).waitForDisplayed();
  await $(`[data-testid="${TID_SSH_HOST_INPUT}"]`).waitForDisplayed();
  // Record the real submission event; do not let the empty field verification cover up the double-click accidental submission as "not connected".
  await browser.execute((selector) => {
    const dialog = document.querySelector<HTMLElement>(selector);
    if (!dialog) throw new Error("Missing remote connection dialog");
    dialog.dataset.cwp20SubmitCount = "0";
    dialog.addEventListener("submit", () => {
      dialog.dataset.cwp20SubmitCount = String(Number(dialog.dataset.cwp20SubmitCount) + 1);
    });
  }, dialogSelector);
}
