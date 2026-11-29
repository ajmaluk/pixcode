import { TID_V4_COMPOSER_INPUT, TID_V4_SESSION_PANE, testId } from "@pixcode/shared/test-ids";
import { clearAppData, waitForDefaultWorkspaceReady } from "#e2e/helpers/desktop-app";
import { V4_MAIN_PANE_ID } from "#e2e/helpers/v4-conversation";
import { sel } from "#e2e/helpers/selectors";

describe("Desktop E2E smoke", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("After startup by default, you should enter the interactive workspace main interface.", async () => {
    await waitForDefaultWorkspaceReady();

    // Reason for repair: legacy chat-view/chat-input has exited the product DOM after v4 hard cut;
    // smoke should verify single pane with v4 composer, not the removed compatible shells.
    await expect($(sel(testId(TID_V4_SESSION_PANE, V4_MAIN_PANE_ID)))).toBeDisplayed();
    await expect($(sel(TID_V4_COMPOSER_INPUT))).toBeDisplayed();
  });
});
