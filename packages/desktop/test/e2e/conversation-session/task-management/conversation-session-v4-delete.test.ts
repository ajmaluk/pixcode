// Verify true title projection or permanent deletion after archiving via sidebar existing entry operations.
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  clickV4DeleteSession,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

describe("v4 M4 access control: deleteSession", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Create session → delete → pane return to draft", async () => {
    await prepareV4ConversationE2E();

    await sendV4Prompt("E2E_V4_DELETE_SEED establish a session");
    await waitForV4TimelineContaining("V4_DELETE_SEED_OK", 45000);
    await waitForV4Pane(
      (s) => s.sessionId !== "draft" && s.sessionId !== null,
      "Session was not established",
      45000,
    );

    // delete session → pane back to draft
    await clickV4DeleteSession();
    await waitForV4Pane(
      (s) => s.sessionId === "draft",
      "Pane did not return to draft after deletion",
      30000,
    );
  });
});
