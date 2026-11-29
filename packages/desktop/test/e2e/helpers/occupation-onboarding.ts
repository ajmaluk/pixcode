import { TID_TASK_SETTINGS_BUTTON } from "@pixcode/shared/test-ids";
import { sel } from "./selectors.js";

// Career guidance for the new isolation profile covers the workspace; done through a real UI without falsifying business records.
// keepCloudDialog: The marketing-specific use case must assert that the pop-up window itself is delivered, and pass true to retain the pop-up window.
export async function skipOccupationOnboardingIfPresent(
  options: { keepCloudDialog?: boolean } = {},
) {
  await browser.waitUntil(
    async () =>
      (await $('[data-testid="onboarding-page"]').isExisting()) ||
      (await $(sel(TID_TASK_SETTINGS_BUTTON)).isExisting()),
    { timeout: 30000 },
  );
  // The new isolation profile may enter the career guidance, skip three steps according to the real UI, and do not change the global test fixture.
  for (
    let step = 0;
    step < 3 && (await $('[data-testid="onboarding-page"]').isExisting());
    step++
  ) {
    if (!options.keepCloudDialog) {
      await closeCloudContentDialogIfPresent();
    }
    // zh-CN locale copy: the button selector accepts the localized zh-CN label.
    const skip = $('//button[normalize-space(.)="Skip" or normalize-space(.)="跳过"]');
    await skip.waitForClickable({ timeout: 15000 });
    await skip.click();
  }
  await $('[data-testid="onboarding-page"]').waitForExist({ reverse: true, timeout: 15000 });
}

// The real marketing delivery of the test backend (such as the 2026-11 version introduction pop-up window) will cover the guide page, and "skip" will never be clickable.
// The entire use case failed at the beginning. The pop-up window is part of the real process: when it appears, it is closed according to the user's operation point. If it does not appear, there is no waiting.
async function closeCloudContentDialogIfPresent() {
  const dialog = $('[data-testid="cloud-content-dialog"]');
  if (!(await dialog.isDisplayed())) return;
  await dialog.$('[data-slot="dialog-close"]').click();
  await dialog.waitForExist({ reverse: true, timeout: 15000 });
}

// Exit booting with product-supported Escape (same closeOnboarding path as the "Exit Boot" button, and does not depend on the interface language):
// Only dismissed decisions are persisted, unlike "skip" which sets preferences such as memoryEnabled to conservative default values.
// For general workspace ready and waiting for use.
export async function dismissOccupationOnboarding() {
  await browser.keys("Escape");
}
