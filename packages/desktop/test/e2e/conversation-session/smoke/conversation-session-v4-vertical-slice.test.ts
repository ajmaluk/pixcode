// M3 vertical cut exit access control (docs/v4-refactor/08-phasing.md M3):
// Single pane "Subscribe → Render → Send → Refresh and restore in agent output → Stop" full link.
// Evidence layer: L3 (13-golden-test-mapping - Group A composer smoke + Group B stop button state + refresh to restore cross-process link).
// Complete coverage of stateful semantics is in the L1 reducer golden test, where only real UI interactions and cross-process recovery are asserted.
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  clickV4Stop,
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

describe("v4 vertical cut M3 access control: subscribe → render → send → refresh and restore → stop", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Single pane full link (including refresh recovery in agent output)", async () => {
    await prepareV4ConversationE2E();

    // ── Send (draft first createSession + sendText)──
    await sendV4Prompt("E2E_V4_SLICE_TURN1 please answer slowly");

    const bound = await waitForV4Pane(
      (snapshot) => snapshot.sessionId !== "draft" && snapshot.sessionId !== null,
      "Pane did not bind to the new session after the first send",
      45000,
    );
    const sessionId = bound.sessionId;

    // ── Rendering: user row + assistant flow row ──
    await waitForV4TimelineContaining("E2E_V4_SLICE_TURN1");
    await waitForV4TimelineContaining("V4_TURN1_STREAMING", 45000);
    await waitForV4Pane(
      (snapshot) => snapshot.canStop,
      "Stop button did not appear while streaming",
    );

    // ── Refresh in agent output (M3 access control core: renderer reloaded, CLI/host continues to run)──
    await browser.refresh();

    await waitForV4Pane(
      (snapshot) => snapshot.sessionId === sessionId,
      "Pane did not restore the original session after reload",
      60000,
    );
    // Restoration of judgment snapshot + continuation: history line + completion text must appear
    await waitForV4TimelineContaining("E2E_V4_SLICE_TURN1", 30000);
    await waitForV4TimelineContaining("V4_TURN1_DONE", 60000);
    await waitForV4Pane(
      (snapshot) => !snapshot.canStop,
      "Stop button was not retracted after turn1 finished streaming",
    );

    // ── stop: turn2 point in the long tail slow flow window stop ──
    await sendV4Prompt("E2E_V4_SLICE_TURN2 keep outputting");
    await waitForV4TimelineContaining("V4_TURN2_STREAMING", 45000);
    await waitForV4Pane(
      (snapshot) => snapshot.canStop,
      "Stop button did not appear while turn2 was streaming",
    );
    await clickV4Stop();
    await waitForV4Pane(
      (snapshot) => !snapshot.canStop,
      "canStop was not retracted after stop",
      30000,
    );

    // Part of the text that has been streamed out is retained (interruption does not clear the timeline)
    const finalSnapshot = await getV4PaneSnapshot();
    expect(finalSnapshot.timelineText).toContain("V4_TURN2_STREAMING");
    expect(finalSnapshot.sessionId).toBe(sessionId);
  });
});
