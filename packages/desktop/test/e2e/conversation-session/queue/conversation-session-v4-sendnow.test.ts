// M4 access control: sendQueuedNow (catalog group B).
// Evidence layer L3: Enqueue an item during running turn → Click "Send Now" → sendQueuedNow command →
// v4-bridge: read original text → remove from queue → stop current turn → resend with original text (stop barrier) →
// The item is consumed with a new turn and the reply appears. Prove that stop-barrier + consumes the entire link immediately.
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  clickV4QueueItemSendNow,
  getV4QueueItems,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4QueueCount,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

import {
  beginConversationTelemetryCapture,
  waitForConversationReportInventory,
} from "#e2e/helpers/conversation-telemetry-parity-capture";

describe("v4 M4 access control: sendQueuedNow", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Queued while running → Send immediately → stop current + the item is consumed with a new turn", async () => {
    await prepareV4ConversationE2E();
    const capture = await beginConversationTelemetryCapture();

    await sendV4Prompt("E2E_V4_SENDNOW_SLOW slow response");
    await waitForV4TimelineContaining("V4_SENDNOW_STREAMING", 45000);
    await waitForV4Pane(
      (s) => s.canStop && s.sessionId !== "draft" && s.sessionId !== null,
      "First turn did not enter running (canStop)",
      45000,
    );

    await sendV4Prompt("E2E_V4_SENDNOW_ITEM send me now");
    await waitForV4QueueCount(1, 30000);
    const before = await getV4QueueItems();
    const queueItemId = before[0]!.queueItemId;

    // Send the queue item immediately → stop currently + consume the item
    const clicked = await clickV4QueueItemSendNow(queueItemId);
    expect(clicked).toBe(true);

    // The queue is cleared (the item is consumed) + the reply to the item appears
    await waitForV4QueueCount(0, 30000);
    await waitForV4TimelineContaining("V4_SENDNOW_ITEM_REPLY", 60000);
    expect(await getV4QueueItems()).toHaveLength(0);
    await waitForV4Pane((state) => !state.canStop, "Queued message did not finish", 45000);
    const reports = await waitForConversationReportInventory(capture, { message_completion: 2 });
    const completions = reports.filter((report) => report.element_name === "message_completion");
    expect(completions).toHaveLength(2);
    expect(completions.map((report) => report.event_extra_detail)).toEqual([
      expect.objectContaining({
        is_first_message: "1",
        send_mode: "direct",
        ttft_input_tokens: "",
        ttft_cached_input_tokens: "",
        ttft_output_kind: "text",
      }),
      expect.objectContaining({
        is_first_message: "0",
        send_mode: "queued",
        ttft_output_kind: "text",
      }),
    ]);
    expect(completions[0]!.talk_id).toBe(completions[1]!.talk_id);
    expect(completions[0]!.message_id).not.toBe(completions[1]!.message_id);
  });
});
