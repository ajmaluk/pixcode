// M4 access control: compact (v4 composer slash command `/compact`).
// Evidence layer L3: the first round of fixed reply formation history → composer input `/compact` → handleSendText identification slash →
// dispatchCommand("compact", baseRevision) → v4-bridge compactSession → CompactStarted/Completed
// event → reducer onCompactLifecycle → timelineMarker compact/manual/success.
// Prove the slash command entry + compact full link (the command plane is bridged, only the UI trigger is added).
import { TID_V4_COMPOSER_INPUT } from "@pixcode/shared/test-ids";
import { clearAppData, setInputValueByTestIdDom } from "#e2e/helpers/desktop-app";
import {
  clickV4Send,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4CompactMarker,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

describe("v4 M4 access control: compact (/compact slash)", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("First round completed → /compact → manual compact success marker appears on the timeline", async () => {
    await prepareV4ConversationE2E();

    // First round: forming a history that can be compressed
    await sendV4Prompt("E2E_V4_COMPACT_SEED reply with the seed");
    await waitForV4TimelineContaining("V4_COMPACT_SEED_OK", 45000);
    await waitForV4Pane(
      (s) => !s.canStop && s.sessionId !== "draft" && s.sessionId !== null,
      "First turn did not return to idle",
      45000,
    );

    // Composer enters the /compact slash command and sends it (do not use sendText, use compact command)
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "/compact", {
      timeout: 15000,
      timeoutMsg: "Composer input did not appear",
    });
    await clickV4Send();

    // v4 projection produces a structured marker; the copy will change with the locale and does not participate in positioning.
    await waitForV4CompactMarker({ origin: "manual", status: "success" }, 90000);
  });
});
