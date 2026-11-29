// Verify true title projection or permanent deletion after archiving via sidebar existing entry operations.
import { TID_TASK_ITEM } from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  clickV4DeleteSession,
  getV4PaneSnapshot,
  getV4SessionTitle,
  prepareV4ConversationE2E,
  renameV4Session,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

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

describe("v4 M5 ② Access control: sidebar list data source sessions-index (create → present → rename → update → delete → disappear)", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Create session → Sidebar appears → Rename → Sidebar updated → Delete → Sidebar disappears", async () => {
    await prepareV4ConversationE2E();
    await sendV4Prompt("E2E_V4_SIDEBAR_SEED establish a session");
    await waitForV4TimelineContaining("V4_SIDEBAR_SEED_OK", 45000);
    await waitForV4Pane(
      (s) => s.sessionId !== "draft" && s.sessionId !== null,
      "Session was not established",
      45000,
    );
    const sessionId = (await getV4PaneSnapshot()).sessionId as string;

    // 1) Create a session → The session appears in the sidebar task list (sessions-index snapshot/upsert).
    await browser.waitUntil(async () => (await sidebarTaskItemText(sessionId)) !== null, {
      timeout: 30000,
      timeoutMsg: "Sidebar task list did not show the new session",
    });

    // 2) Rename → sessions-index.title authority → sidebar title will be updated accordingly.
    const customTitle = "E2E_V4_SIDEBAR_RENAMED";
    await renameV4Session(customTitle);
    await browser.waitUntil(async () => (await getV4SessionTitle()) === customTitle, {
      timeout: 30000,
      timeoutMsg: "Session title did not update to the custom value",
    });
    await browser.waitUntil(
      async () => {
        const text = await sidebarTaskItemText(sessionId);
        return text !== null && text.includes(customTitle);
      },
      { timeout: 30000, timeoutMsg: "Sidebar task item did not update its title after rename" },
    );

    // 3) Delete → session.removed delta → The sidebar disappears.
    await clickV4DeleteSession();
    await browser.waitUntil(async () => (await sidebarTaskItemText(sessionId)) === null, {
      timeout: 30000,
      timeoutMsg: "Sidebar task item did not disappear after deletion",
    });
  });
});
