// v4 input control strip closing: autoDrain / followupMode is no longer exposed as a composer local button.
// followupMode is synchronized to CLI by pixcodeInteractionBehavior of app settings page; autoDrain is retained as
// After stop, autoDrain=false is still an internal projection fact, and the user resumes consumption by "Continue" from the pause prompt.
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  getV4InputControlState,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

describe("v4 input control bar: hide queue behavior local button", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Do not render autoDrain/followupMode local buttons after establishing a session", async () => {
    await prepareV4ConversationE2E();

    await sendV4Prompt("E2E_V4_INPUT_CONTROL_SEED establish a session");
    await waitForV4TimelineContaining("V4_INPUT_CONTROL_SEED_OK", 45000);
    await waitForV4Pane(
      (s) => !s.canStop && s.sessionId !== "draft" && s.sessionId !== null,
      "First turn did not return to idle",
      45000,
    );

    const state = await getV4InputControlState();
    expect(state.autoDrain).toBeNull();
    expect(state.followupMode).toBeNull();
  });
});
