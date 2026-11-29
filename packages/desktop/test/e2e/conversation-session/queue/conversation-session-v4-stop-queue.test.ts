// catalog B02/B04 (stopKeepsQueueAndDisablesAutoDrain) + B06 (stop queue sending confirmation)
// + B08 (sendQueuedPromptNow) + B14/B15 (pause queue to continue) acceptance.
// Evidence layer L3: join the queue while running → stop → queue, keep it as is and display the pause prompt; send button normally
// After opening modal, execute keep/clear; idle continues to press FIFO to empty; running continues to only arm and not preempt.
// Corpus source: stop-held-queue (B02-B04)/interrupted-actions semantic transplantation of manual-review/pending.
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  clickV4PausedQueueResume,
  clickV4QueueItemSendNow,
  clickV4Stop,
  getV4QueueItems,
  hasV4PausedQueueBanner,
  hasV4PausedQueueSendDialog,
  prepareV4ConversationE2E,
  sendV4PausedQueueClear,
  sendV4PausedQueueKeep,
  sendV4Prompt,
  waitForV4PausedQueueBanner,
  waitForV4Pane,
  waitForV4QueueCount,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

/** Create the held pre-state of "running slow flow + enqueue N items → stop". */
async function setupHeldQueue(queueTexts: string[]) {
  await prepareV4ConversationE2E();
  await sendV4Prompt("E2E_V4_HELD_SLOW answer this question slowly");
  await waitForV4TimelineContaining("V4_HELD_STREAMING", 45000);
  await waitForV4Pane(
    (s) => s.canStop && s.sessionId !== "draft" && s.sessionId !== null,
    "First turn did not enter running (canStop)",
    45000,
  );
  for (let i = 0; i < queueTexts.length; i++) {
    await sendV4Prompt(queueTexts[i]!);
    await waitForV4QueueCount(i + 1, 30000);
  }
  await clickV4Stop();
  await waitForV4Pane(
    (s) => !s.canStop,
    "Did not exit running after stop (canStop still set)",
    30000,
  );
}

describe("v4 catalog B group: pause the queue after stop, send confirmation and continue consumption", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("B02/B04: After stop, the queue is left as is, autoDrain=false, and a pause prompt is displayed.", async () => {
    await setupHeldQueue(["E2E_V4_HELD_Q1 first queued item", "E2E_V4_HELD_Q2 second queued item"]);

    // queue=2 is retained as is (not discarded by stop)
    const items = await getV4QueueItems();
    expect(items).toHaveLength(2);
    expect(items[0]!.text).toContain("E2E_V4_HELD_Q1");
    expect(items[1]!.text).toContain("E2E_V4_HELD_Q2");

    // No automatic consumption: after waiting 3 seconds, the queue is still 2, and the Q1 reply does not appear.
    await browser.pause(3000);
    const after = await getV4QueueItems();
    expect(after).toHaveLength(2);
    const snapshot = await waitForV4Pane(() => true, "Failed to read the snapshot", 5000);
    expect(snapshot.timelineText).not.toContain("V4_HELD_Q1_REPLY");

    await waitForV4PausedQueueBanner(15000);
    expect(await hasV4PausedQueueSendDialog()).toBe(false);
  });

  it("B06: Normal send button opens modal; keep keeps the queue for sending, clear clears the queue for sending.", async () => {
    await setupHeldQueue(["E2E_V4_HELD_Q1 first queued item"]);
    await waitForV4PausedQueueBanner(15000);

    // keep: The normal send button opens modal first; after confirmation, the new text is sent immediately, and the queue is retained as is.
    await sendV4PausedQueueKeep("E2E_V4_HELD_KEEP ask directly while keeping the queue");
    await waitForV4TimelineContaining("V4_HELD_KEEP_REPLY", 45000);
    await waitForV4Pane((s) => !s.canStop, "Did not return to idle after the keep send", 30000);
    expect(await getV4QueueItems()).toHaveLength(1);

    // After returning to idle, the queue is still suspended and the prompt bar continues to exist.
    await waitForV4PausedQueueBanner(15000);

    // clear: Enter modal again from the normal send button, clear the old queue and send new text.
    await sendV4PausedQueueClear("E2E_V4_HELD_CLEAR clear the queue then ask");
    await waitForV4TimelineContaining("V4_HELD_CLEAR_REPLY", 45000);
    await waitForV4QueueCount(0, 15000);
    await waitForV4Pane((s) => !s.canStop, "Did not return to idle after the clear send", 30000);

    // After the queue is cleared, both the pause prompt and the confirmation modal exit.
    await browser.waitUntil(
      async () => !(await hasV4PausedQueueBanner()) && !(await hasV4PausedQueueSendDialog()),
      {
        timeout: 15000,
        timeoutMsg:
          "The paused hint or confirmation modal still exists after the queue was cleared",
      },
    );
    // The cleared Q1 should not be consumed
    const snapshot = await waitForV4Pane(() => true, "Failed to read the snapshot", 5000);
    expect(snapshot.timelineText).not.toContain("V4_HELD_Q1_REPLY");
  });

  it("B14: After idle pauses the queue point and continues, press Q1/Q2 FIFO to automatically consume until it is empty.", async () => {
    await setupHeldQueue(["E2E_V4_HELD_Q1 first queued item", "E2E_V4_HELD_Q2 second queued item"]);
    await waitForV4PausedQueueBanner(15000);

    await clickV4PausedQueueResume();
    await waitForV4TimelineContaining("V4_HELD_Q1_REPLY", 45000);
    await waitForV4TimelineContaining("V4_HELD_Q2_REPLY", 45000);
    await waitForV4QueueCount(0, 15000);
    await waitForV4Pane(
      (s) => !s.canStop,
      "Did not return to idle after resuming consumption",
      30000,
    );

    const snapshot = await waitForV4Pane(() => true, "Failed to read the FIFO final state", 5000);
    expect(snapshot.timelineText.indexOf("V4_HELD_Q1_REPLY")).toBeGreaterThanOrEqual(0);
    expect(snapshot.timelineText.indexOf("V4_HELD_Q2_REPLY")).toBeGreaterThan(
      snapshot.timelineText.indexOf("V4_HELD_Q1_REPLY"),
    );
    expect(await hasV4PausedQueueBanner()).toBe(false);
  });

  it("B15: The running midpoint continues to be armed only, and consumption is suspended after the current flow is closed.", async () => {
    await setupHeldQueue(["E2E_V4_HELD_Q1 first queued item"]);

    await sendV4PausedQueueKeep("E2E_V4_HELD_KEEP keep the queue and stay on the slow stream");
    await waitForV4TimelineContaining("V4_HELD_KEEP_STREAMING", 30000);
    await waitForV4Pane((s) => s.canStop, "keep-and-send did not enter running", 15000);

    await clickV4PausedQueueResume();
    await browser.waitUntil(async () => !(await hasV4PausedQueueBanner()), {
      timeout: 15000,
      timeoutMsg: "The paused hint did not dismiss after clicking Continue",
    });
    await browser.pause(500);
    expect(await getV4QueueItems()).toHaveLength(1);
    const armedSnapshot = await waitForV4Pane(
      (s) => s.canStop,
      "The current running turn was unexpectedly preempted after clicking Continue",
      5000,
    );
    expect(armedSnapshot.timelineText).not.toContain("V4_HELD_Q1_REPLY");

    await waitForV4TimelineContaining("V4_HELD_KEEP_REPLY", 45000);
    await waitForV4TimelineContaining("V4_HELD_Q1_REPLY", 45000);
    await waitForV4QueueCount(0, 15000);
    await waitForV4Pane((s) => !s.canStop, "Did not return to idle after the armed drain", 30000);

    const finalSnapshot = await waitForV4Pane(
      () => true,
      "Failed to read the armed drain final state",
      5000,
    );
    expect(finalSnapshot.timelineText.indexOf("V4_HELD_Q1_REPLY")).toBeGreaterThan(
      finalSnapshot.timelineText.indexOf("V4_HELD_KEEP_REPLY"),
    );
  });

  it('B08: held queue item "send immediately" → the item is dequeued and consumed with a new turn', async () => {
    await setupHeldQueue(["E2E_V4_HELD_Q1 first queued item"]);

    const items = await getV4QueueItems();
    expect(items).toHaveLength(1);
    const clicked = await clickV4QueueItemSendNow(items[0]!.queueItemId);
    expect(clicked).toBe(true);

    // The item is consumed: queue is cleared + reply appears (no residue, no duplication)
    await waitForV4TimelineContaining("V4_HELD_Q1_REPLY", 45000);
    await waitForV4QueueCount(0, 15000);
    await waitForV4Pane((s) => !s.canStop, "Did not return to idle after send-now", 30000);
    expect(await getV4QueueItems()).toHaveLength(0);
  });
});
