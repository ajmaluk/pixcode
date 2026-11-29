// TSL42: Double-click the task row to open the same rename pop-up window; cover two sets of row components by project and by group.
import { TID_TASK_ITEM } from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  getV4PaneSnapshot,
  getV4SessionTitle,
  prepareV4ConversationE2E,
  renameV4SessionByDoubleClick,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const SEED_MARKER = "E2E_TSL42_DBLCLICK_SEED";

async function sidebarTaskItemText(sessionId: string): Promise<string | null> {
  return browser.execute(
    (itemTestId, id) => {
      const el = document.querySelector(`[data-testid="${itemTestId}-${id}"]`);
      return el ? (el.textContent ?? "") : null;
    },
    TID_TASK_ITEM,
    sessionId,
  );
}

async function switchSidebarView(view: "projects" | "grouped") {
  await $('[data-testid="sidebar-view-menu"]').click();
  const item = $(`[data-testid="sidebar-view-${view}"]`);
  await item.waitForDisplayed({ timeout: 15_000 });
  await item.click();
  await item.waitForExist({ reverse: true, timeout: 15_000 });
}

async function waitForSidebarTitle(sessionId: string, title: string) {
  await browser.waitUntil(
    async () => {
      const text = await sidebarTaskItemText(sessionId);
      return text !== null && text.includes(title);
    },
    { timeout: 30_000, timeoutMsg: `Sidebar task row did not update to ${title}` },
  );
}

describe("TSL42: Double-click task row to rename", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Clicking only opens the session; double-clicking by item row or group row can open the pop-up window and change the name.", async function () {
    this.timeout(120_000);
    await prepareV4ConversationE2E();
    await sendV4Prompt(`${SEED_MARKER} establish a session`);
    await waitForV4TimelineContaining("TSL42_DBLCLICK_SEED_OK", 45_000);
    await waitForV4Pane(
      (s) => s.sessionId !== "draft" && s.sessionId !== null,
      "Session was not established",
      45_000,
    );
    const sessionId = (await getV4PaneSnapshot()).sessionId as string;
    const rowSelector = `[data-testid="${TID_TASK_ITEM}-${sessionId}"]`;

    // Clicking still only opens the session, and no rename pop-up window appears.
    const row = $(rowSelector);
    await row.waitForDisplayed({ timeout: 15_000 });
    await row.click();
    await browser.pause(300);
    expect(await $('[role="dialog"]').isExisting()).toBe(false);

    // By item row: Double-click to open the same pop-up window. After renaming, the header is synchronized with the sidebar row.
    const projectTitle = "TSL42_PROJECT_RENAMED";
    await renameV4SessionByDoubleClick(projectTitle, { view: "projects" });
    await browser.waitUntil(async () => (await getV4SessionTitle()) === projectTitle, {
      timeout: 30_000,
      timeoutMsg: "Header title did not update to the custom value in project view",
    });
    await waitForSidebarTitle(sessionId, projectTitle);

    // By grouping row: switch to grouping view, double-click the grouping row to continue renaming.
    await switchSidebarView("grouped");
    await $('[data-testid="task-grouped-view"]').waitForDisplayed({ timeout: 15_000 });
    const groupedTitle = "TSL42_GROUPED_RENAMED";
    await renameV4SessionByDoubleClick(groupedTitle, { view: "grouped" });
    await browser.waitUntil(async () => (await getV4SessionTitle()) === groupedTitle, {
      timeout: 30_000,
      timeoutMsg: "Header title did not update to the custom value in group view",
    });
    await waitForSidebarTitle(sessionId, groupedTitle);
  });
});
