import {
  TID_CHAT_TOOL_CALL_BLOCK,
  TID_CHAT_LOADING,
  TID_V4_COMPOSER_SEND,
  TID_V4_TIMELINE_LOAD_OLDER,
} from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  getV4TimelineScrollState,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const PROMPT_MARKER = "E2E_UNREGISTERED_TOOL_COLD_SNAPSHOT";
const FINAL_MARKER = `${PROMPT_MARKER}_DONE`;
const SNAPSHOT_TAIL_ROW_COUNT = 60;

describe("O17/CHL09 Unregistered tool final state cold snapshot", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("HLP01/CHL09: The same turn is automatically completed after being cut off by the tail window and remains in the final state.", async function () {
    this.timeout(120000);

    await prepareV4ConversationE2E();
    await sendV4Prompt(
      `${PROMPT_MARKER} construct an unregistered Grep tool batch and finish after the continuation`,
    );
    await waitForV4TimelineContaining(FINAL_MARKER, 60000);

    const terminal = await waitForV4Pane(
      (snapshot) =>
        snapshot.sessionId !== null &&
        snapshot.sessionId !== "draft" &&
        !snapshot.canStop &&
        snapshot.timelineText.includes(FINAL_MARKER),
      "Session did not reach terminal after the unregistered tool batch completed",
      60000,
    );
    if (!terminal.sessionId || terminal.sessionId === "draft") {
      throw new Error("Terminal session is missing a session id");
    }
    const sessionId = terminal.sessionId;

    const liveRows = await getV4TimelineScrollState();
    expect(liveRows.totalRowCount).toBeGreaterThan(SNAPSHOT_TAIL_ROW_COUNT);
    expect(await readTerminalUiState()).toMatchObject({
      loadingCount: 0,
      sendButtonExists: true,
    });

    // The key to recurrence: renderer refresh creates a new subscription, and the cold snapshot only takes the last 60 rows;
    // The turnHeader of the same turn is already outside the window, and the remaining tool row cannot be re-deduce to running.
    await browser.refresh();
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId === sessionId && !snapshot.canStop,
      "Pane did not restore the completed session after refresh",
      60000,
    );
    // HLP01 return contract: wire snapshot still only has 60-row tail, but renderer recognizes the first
    // Turn If the header is missing, it must be filled in seamlessly. The old implementation would steadily stop at 60 rows and say "loaded earlier";
    // The user can only rely on additional reverse scrolling to realign the virtual list and see the real-user query.
    await browser.waitUntil(
      async () => {
        const rows = await getV4TimelineScrollState();
        return (
          rows.totalRowCount > SNAPSHOT_TAIL_ROW_COUNT && rows.windowRowCount === rows.totalRowCount
        );
      },
      {
        timeout: 15000,
        timeoutMsg:
          "After refresh, the 60-row cold tail of the same turn was not automatically filled, and manual or reverse scrolling is still required",
      },
    );
    expect(
      await browser.execute(
        (testId) => Boolean(document.querySelector(`[data-testid="${testId}"]`)),
        TID_V4_TIMELINE_LOAD_OLDER,
      ),
    ).toBe(false);
    await waitForV4TimelineContaining(PROMPT_MARKER, 15000);
    await waitForV4TimelineContaining(FINAL_MARKER, 30000);
    await browser.pause(500);

    const restored = await readTerminalUiState();
    expect(restored.sendButtonExists).toBe(true);
    expect(restored.activeToolCount).toBe(0);
    expect(restored.loadingCount).toBe(0);
  });
});

function readTerminalUiState(): Promise<{
  activeToolCount: number;
  loadingCount: number;
  sendButtonExists: boolean;
}> {
  return browser.execute(
    (chatLoadingTestId, sendButtonTestId, toolCallBlockTestId) => {
      const sendButton = document.querySelector<HTMLButtonElement>(
        `[data-testid="${sendButtonTestId}"]`,
      );
      const toolSelector = `[data-testid^="${toolCallBlockTestId}-"]`;
      return {
        activeToolCount: document.querySelectorAll(
          `${toolSelector}[data-status="pending"],${toolSelector}[data-status="in_progress"]`,
        ).length,
        loadingCount: document.querySelectorAll(`[data-testid="${chatLoadingTestId}"]`).length,
        sendButtonExists: Boolean(sendButton),
      };
    },
    TID_CHAT_LOADING,
    TID_V4_COMPOSER_SEND,
    TID_CHAT_TOOL_CALL_BLOCK,
  );
}
