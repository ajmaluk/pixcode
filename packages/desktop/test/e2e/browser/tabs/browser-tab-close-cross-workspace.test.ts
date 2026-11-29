import { dirname } from "node:path";
import { PlatformChannels } from "@pixcode/shared";
import type { BrowserViewCloseTabNotification } from "@pixcode/shared";
import { DEFAULT_WORKSPACE, clearAppData, waitForWorkspaceApp } from "#e2e/helpers/desktop-app";
import {
  SMALL_AGENT_WARMUP_SCENARIO,
  getPassiveAgentStartupWorkspacePaths,
} from "#e2e/helpers/passive-agent-startup-fixture";
import {
  openWorkspaceDraftFromSidebar,
  waitForActiveWorkspacePath,
  waitForRestoredProjects,
} from "#e2e/helpers/workspace-agent-warmup";
import {
  openFirstBrowserTab,
  readBrowserTabIds,
  waitForTabCount,
} from "#e2e/helpers/browser-side-pane";

/**
 * This spec adheres to the end-to-end scenario corresponding to the repair promise: when the main closes the logical tab, the user has switched to another workspace.
 * The notification must carry the scope of the original workspace so that the renderer can write it into the persistent memory of that workspace.
 * The user cannot see the ghost tab when switching back.
 *
 * Coverage boundaries (drawn intentionally to avoid overreaching claims):
 * - Covers notification routing on the renderer side, real workspace switching timing, side pane memory persistence, and IPC delivery;
 * - Does not cover the step where the main side assembles the payload from tab.owner - the notification is injected directly by the test here.
 *   The original field assembly and tab.owner single tests have been retired; these two independent assertions are still coverage gaps and cannot be included in this E2E.
 */
describe("Browser tab cross workspace close notification E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("BTC02: The user receives a shutdown notification when switching to another workspace, and no ghost tab remains after switching back.", async function () {
    this.timeout(300_000);

    const workspacePaths = getPassiveAgentStartupWorkspacePaths(
      dirname(DEFAULT_WORKSPACE),
      SMALL_AGENT_WARMUP_SCENARIO.workspaceCount,
    );
    // The active one at startup is used as workspace A, eliminating a switch; the remaining one is used as workspace B.
    const workspaceA = workspacePaths[SMALL_AGENT_WARMUP_SCENARIO.activeWorkspaceIndex];
    const workspaceB = workspacePaths.find((path) => path !== workspaceA);
    if (!workspaceA || !workspaceB)
      throw new Error("The cross-workspace case requires two workspace fixtures");

    await waitForWorkspaceApp(workspaceA, 30_000);
    await waitForActiveWorkspacePath(workspaceA);
    await waitForRestoredProjects(workspacePaths);

    await openFirstBrowserTab();
    const [tabIdA] = await readBrowserTabIds();
    if (!tabIdA) throw new Error("Workspace A did not open a Browser tab");

    // First do a dry run of "switch away and then switch back": confirm that A's tab will be restored with the memory.
    // Without this step, the "Number of tabs is 0 after switching back to A" at the end may just be because the panel of A has not been restored at all, and the assertion will be false green.
    await openWorkspaceDraftFromSidebar(workspaceB);
    await waitForTabCount(0);
    await openWorkspaceDraftFromSidebar(workspaceA);
    await waitForTabCount(1);
    expect(await readBrowserTabIds()).toEqual([tabIdA]);

    // Go back to B and open a tab in B to verify that A's notifications will not affect B.
    await openWorkspaceDraftFromSidebar(workspaceB);
    await waitForTabCount(0);
    await openFirstBrowserTab();
    const [tabIdB] = await readBrowserTabIds();
    if (!tabIdB) throw new Error("Workspace B did not open a Browser tab");
    expect(tabIdB).not.toEqual(tabIdA);

    // Routes must be split based on workspaceKey instead of deleting tabId globally: notifications with scope pointing to A should only go to A
    // memory, even if the tabId it carries happens to be the one currently displayed by B, B's tab cannot disappear.
    await sendCloseTabNotification({ tabId: tabIdB, workspaceKey: workspaceA });
    await expectTabIdsStable([tabIdB]);

    // Real fault path: Agent closes A's tab at this moment. The notifications of the old implementation do not have scope, and the renderer can only be active currently
    // Search in the workspace (B at the moment), and if it is not found, it is silently discarded. The tab in A's memory becomes a ghost that cannot be closed.
    // Here workspaceKey directly uses the workspace absolute path - the local workspace does not have workspaceIdentity.
    // main just echoes the key reported when renderer attach, so it is equal to the memory key of renderer.
    // This assertion incidentally locks the contract of "the workspaceKey shape of the local workspace".
    await sendCloseTabNotification({ tabId: tabIdA, workspaceKey: workspaceA });
    await expectTabIdsStable([tabIdB]);

    await openWorkspaceDraftFromSidebar(workspaceA);
    await waitForTabCount(0);
  });
});

async function sendCloseTabNotification(
  notification: BrowserViewCloseTabNotification,
): Promise<void> {
  const deliveredCount = (await browser.electron.execute(
    (electron, channel, payload) => {
      const windows = electron.BrowserWindow.getAllWindows().filter((win) => !win.isDestroyed());
      for (const win of windows) win.webContents.send(channel as string, payload);
      return windows.length;
    },
    PlatformChannels.BrowserViewCloseTab,
    notification,
  )) as unknown as number;
  if (!deliveredCount)
    throw new Error("Main process had no window to deliver the close notification to");
}

/** The notification is a one-way IPC, and there is no response to wait; give sufficient processing time before confirming that the tab list has not been touched. */
async function expectTabIdsStable(expectedTabIds: string[]): Promise<void> {
  await browser.pause(1000);
  expect(await readBrowserTabIds()).toEqual(expectedTabIds);
}
