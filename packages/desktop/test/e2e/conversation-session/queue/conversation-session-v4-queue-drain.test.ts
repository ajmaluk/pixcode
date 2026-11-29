// catalog C02 (queueAutoDrain) + queuedPromptMessagePreserved acceptance (case catalog campaign).
// Evidence layer L3: Join the queue during running → After the current flow ends, the runtime automatically drains the head of the queue (same as turn for the second time)
// roundtrip) → queued text must fall into timeline with visible user row (live projection fix regression,
// See fix(protocol-v4) heldQueueDisposition/drained user row submission), and the reply appears and the queue is emptied.
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  getV4QueueItems,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4QueueCount,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

describe("v4 catalog C02: queue automatic consumption and message retention", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Enqueue while running → automatically drain → queued text becomes visible user row + reply appears", async () => {
    await prepareV4ConversationE2E();

    // First round 8s slow flow, leaving a window to join the team
    await sendV4Prompt("E2E_V4_DRAIN_SLOW slow response");
    await waitForV4TimelineContaining("V4_DRAIN_STREAMING", 45000);
    await waitForV4Pane(
      (s) => s.canStop && s.sessionId !== "draft" && s.sessionId !== null,
      "First turn did not enter running (canStop)",
      45000,
    );

    // Add one entry to the queue while running (autoDrain defaults to true)
    await sendV4Prompt("E2E_V4_DRAIN_Q1 queued question awaiting an answer");
    await waitForV4QueueCount(1, 30000);

    // Automatically drain after slow flow ends: reply appears
    await waitForV4TimelineContaining("V4_DRAIN_Q1_REPLY", 60000);
    await waitForV4QueueCount(0, 15000);

    // queuedPromptMessagePreserved: The drained queued text must remain in the visible history (user row),
    // Cannot disappear from the queue and only the assistant will be left to reply.
    const snapshot = await waitForV4Pane(
      (s) => s.timelineText.includes("E2E_V4_DRAIN_Q1"),
      "Drained queued text did not land in the timeline as a visible user row",
      15000,
    );
    expect(snapshot.timelineText).toContain("V4_DRAIN_Q1_REPLY");
    expect(await getV4QueueItems()).toHaveLength(0);

    // Close the whole round
    await waitForV4Pane((s) => !s.canStop, "Did not return to idle after drain", 45000);
  });
});
