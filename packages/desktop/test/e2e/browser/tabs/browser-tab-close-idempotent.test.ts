import { clearAppData } from "#e2e/helpers/desktop-app";
import { prepareConversationE2E } from "#e2e/helpers/conversation-session";
import {
  clickCloseButton,
  openFirstBrowserTab,
  readBrowserTabIds,
  waitForTabCount,
} from "#e2e/helpers/browser-side-pane";

interface CloseTabProbeResult {
  ok: boolean;
  message: string;
}

describe("Browser tab close idempotency E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("BTC01: After main has closed the logical tab, renderer still succeeds in requesting to close it again.", async function () {
    this.timeout(300000);
    await prepareConversationE2E({ skipProvider: true });

    await openFirstBrowserTab();
    const tabIds = await readBrowserTabIds();
    const tabId = tabIds[0];
    if (!tabId)
      throw new Error("No Browser tab was opened, so close idempotency cannot be verified");

    // Close the real UI path for the first time: renderer first applies for authorization from main, and then removes the label after obtaining authorization.
    await clickCloseButton(tabId);
    await waitForTabCount(0);

    // Bug regression: Agent's close command will remove the logical tab from the main side, and main→renderer's shutdown notification
    // It may have been discarded because the user has switched workspaces, leaving a shell on the UI side. When the user clicks ×, the renderer will
    // Apply for authorization from main. The old implementation directly throws "unavailable for renderer scope", and renderer cannot get authorization.
    // Just never remove the tab - the tab becomes a ghost that cannot be closed. When there is no such tab on the main side, it must be idempotent.
    // Why the notification itself is lost, and how to converge across workspaces after repairing it, are controlled by browser-tab-close-cross-workspace.
    const probe = await requestCloseTabViaIpc(tabId);
    expect(probe).toEqual({ ok: true, message: "" });
  });
});

async function requestCloseTabViaIpc(tabId: string): Promise<CloseTabProbeResult> {
  return browser.execute(async (targetTabId) => {
    const bridge = (
      window as unknown as {
        pixcode?: { browserViewCloseTab?: (payload: Record<string, unknown>) => Promise<void> };
      }
    ).pixcode;
    if (!bridge?.browserViewCloseTab) {
      return { ok: false, message: "preload does not expose browserViewCloseTab" };
    }
    try {
      // Fill in the scope field casually: there is no such logical tab on the main side, and the owner scope should not be verified for idempotent release.
      // The tabs that are still alive after being closed without authorization are guarded by the main single test (BTL11).
      await bridge.browserViewCloseTab({
        tabId: targetTabId,
        workspaceKey: "e2e-unknown-workspace",
        sessionId: "e2e-unknown-session",
      });
      return { ok: true, message: "" };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  }, tabId);
}
