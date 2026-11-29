import {
  TID_COMPOSER_REMOTE_CONNECTION,
  TID_COMPOSER_WORKSPACE_TRIGGER,
  TID_SSH_DIALOG,
} from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByWebDriver } from "#e2e/helpers/desktop-app";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

describe("The remote connection pop-up window in the session area and the workspace menu are mutually exclusive E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("CWP12: Close parent menu when opening remote connection popup from composer workspace menu", async function () {
    this.timeout(90000);

    await prepareV4ConversationE2E({ skipProvider: true });
    await clickTestIdByWebDriver(TID_COMPOSER_WORKSPACE_TRIGGER, {
      timeout: 15000,
      timeoutMsg: "Empty draft did not show the workspace menu trigger",
    });
    await clickTestIdByWebDriver(TID_COMPOSER_REMOTE_CONNECTION, {
      timeout: 15000,
      timeoutMsg: "Workspace menu did not show the remote connection entry",
    });

    await browser.waitUntil(
      async () => {
        const snapshot = await readOverlaySnapshot();
        return (
          snapshot.remoteDialogVisible &&
          !snapshot.remoteMenuItemExists &&
          snapshot.workspaceMenuExpanded === "false"
        );
      },
      {
        timeout: 15000,
        timeoutMsg: "Parent workspace menu did not close after the remote connection dialog opened",
      },
    );

    expect(await readOverlaySnapshot()).toEqual({
      remoteDialogVisible: true,
      remoteMenuItemExists: false,
      workspaceMenuExpanded: "false",
    });
  });
});

function readOverlaySnapshot() {
  return browser.execute(
    (workspaceTriggerTestId, remoteMenuItemTestId, remoteDialogTestId) => {
      const workspaceTrigger = document.querySelector<HTMLElement>(
        `[data-testid="${workspaceTriggerTestId}"]`,
      );
      const remoteMenuItem = document.querySelector<HTMLElement>(
        `[data-testid="${remoteMenuItemTestId}"]`,
      );
      const remoteDialog = document.querySelector<HTMLElement>(
        `[data-testid="${remoteDialogTestId}"]`,
      );

      return {
        remoteDialogVisible:
          remoteDialog !== null &&
          remoteDialog.getClientRects().length > 0 &&
          getComputedStyle(remoteDialog).visibility !== "hidden",
        remoteMenuItemExists: remoteMenuItem !== null,
        workspaceMenuExpanded: workspaceTrigger?.getAttribute("aria-expanded") ?? null,
      };
    },
    TID_COMPOSER_WORKSPACE_TRIGGER,
    TID_COMPOSER_REMOTE_CONNECTION,
    TID_SSH_DIALOG,
  );
}
