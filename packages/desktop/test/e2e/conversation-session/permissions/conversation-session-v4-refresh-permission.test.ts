// Refresh recovery × permission suspension (environmental failure catalog: refresh when the permission pop-up window is suspended; case catalog battle priority).
// Evidence layer L3: Bash exact permission pop-up window hangs → renderer refresh (CLI/host continues to run, broker deferred is still waiting) →
// Cold subscription recovery snapshot.pendingInteractions → pop-up window reappears → approve → resolveInteraction still works
// Route back to CLI broker → tool execution → final text. Demonstrate cross-refresh recovery link for pendingInteractions.
import { mkdir, rm } from "node:fs/promises";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { resolveE2ERuntimePath } from "#e2e/helpers/e2e-runtime-paths";
import {
  approveV4PermissionAlways,
  getV4PaneSnapshot,
  hasV4PermissionDialog,
  hasV4PermissionFeedbackInput,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4PermissionDialog,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const V4_REFRESH_PERM_DIR = resolveE2ERuntimePath("conversation-session-v4-refresh-permission");

describe("v4 refresh recovery: renderer refresh when permission pop-up window hangs", () => {
  before(async () => {
    await rm(V4_REFRESH_PERM_DIR, { recursive: true, force: true });
    await mkdir(V4_REFRESH_PERM_DIR, { recursive: true });
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
    await rm(V4_REFRESH_PERM_DIR, { recursive: true, force: true });
  });

  it("Permission pop-up window hangs → Refresh → Pop-up window recovery → Approve → Close tool execution", async () => {
    await prepareV4ConversationE2E();

    await sendV4Prompt("E2E_V4_REFRESH_PERM write a fixture file with Bash");

    // Permission pop-up window appears (pendingInteractions hangs)
    await waitForV4PermissionDialog();
    expect(await hasV4PermissionFeedbackInput()).toBe(true);
    const bound = await waitForV4Pane(
      (s) => s.sessionId !== "draft" && s.sessionId !== null,
      "No session was bound before the permission became pending",
      15000,
    );
    const sessionId = bound.sessionId;

    // Renderer refresh: CLI/host process continues to run, broker deferred is still waiting for response
    await browser.refresh();
    await waitForV4Pane(
      (s) => s.sessionId === sessionId,
      "Pane did not restore the original session after reload",
      60000,
    );

    // Cold subscription recovery snapshot.pendingInteractions → pop-up window must reappear
    await waitForV4PermissionDialog(30000);
    expect(await hasV4PermissionFeedbackInput()).toBe(true);

    // exact rule does not display the original command according to product semantics; through the stable semantic positioning of allowAlways option,
    // Repeating the exact same command without a pop-up window proves that the original permission update is restored and persisted after refreshing.
    const dismissed = await approveV4PermissionAlways();
    expect(dismissed).toBe(true);

    await waitForV4TimelineContaining("V4_REFRESH_PERM_DONE", 60000);

    let repeatedExactPrompted = false;
    await sendV4Prompt("E2E_V4_REFRESH_PERM_REPEAT repeat the exact same Bash command");
    await browser.waitUntil(
      async () => {
        repeatedExactPrompted ||= await hasV4PermissionDialog();
        return (await getV4PaneSnapshot()).timelineText.includes("V4_REFRESH_PERM_REPEAT_DONE");
      },
      { timeout: 60000, timeoutMsg: "The persisted exact rule did not auto-execute after reload" },
    );
    expect(repeatedExactPrompted).toBe(false);
  });
});
