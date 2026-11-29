// Verify true title projection or permanent deletion after archiving via sidebar existing entry operations.
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  getV4SessionTitle,
  prepareV4ConversationE2E,
  renameV4Session,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

describe("v4 M4 access control: renameSession", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Create session → Rename → Update title projection to custom value", async () => {
    await prepareV4ConversationE2E();

    await sendV4Prompt("E2E_V4_RENAME_SEED establish a session");
    await waitForV4TimelineContaining("V4_RENAME_SEED_OK", 45000);
    await waitForV4Pane(
      (s) => s.sessionId !== "draft" && s.sessionId !== null,
      "Session was not established",
      45000,
    );

    // Right click on the sidebar and rename it to a custom title
    const customTitle = "E2E_V4_My custom session";
    await renameV4Session(customTitle);

    // meta.title projection updated to custom value (custom sticky, automatic title no longer overrides)
    await browser.waitUntil(async () => (await getV4SessionTitle()) === customTitle, {
      timeout: 30000,
      timeoutMsg: "Session title did not update to the custom value",
    });
    expect(await getV4SessionTitle()).toBe(customTitle);
  });
});
