import { clearAppData } from "#e2e/helpers/desktop-app";
import { waitForUpstreamNetworkCapture } from "#e2e/helpers/upstream-capture";
import {
  E2E_REPLY_TOKEN,
  clickV4Stop,
  getV4QueueAutoDrain,
  getV4QueueItems,
  prepareV4ConversationE2E,
  sendV4Prompt,
  setV4ComposerText,
  waitForV4PausedQueueSendDialog,
  waitForV4ConversationState,
  waitForV4AssistantMessageContaining,
  waitForV4ComposerText,
} from "#e2e/helpers/v4-conversation";
import {
  clickFirstQueueSendNow,
  waitForQueueContaining,
  waitForQueueCount,
} from "#e2e/helpers/conversation-session-queue";
import {
  countUpstreamRequestsContaining,
  expectNoUpstreamRequestForTextWithin,
} from "#e2e/helpers/conversation-session-network";

describe("Session area Stop and Held Queue E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("The queue should be retained after stop and is not automatically consumed by default. The next round will be triggered by sending it immediately.", async function () {
    this.timeout(150000);

    await prepareV4ConversationE2E();

    const runId = Date.now();
    const firstPrompt = `E2E_SLOW_STREAM E2E_STOP_HELD_RUNNING_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(firstPrompt);
    await waitForV4ComposerText("", "Input was not cleared after the first send");
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "Chat view did not enter streaming after the first send",
      30000,
    );

    // The running projection is earlier than the first model delta; wait for the real answer first to avoid treating initial cancellation as a flow interruption.
    await waitForV4AssistantMessageContaining("deep");

    const queuedPrompt = `E2E_STOP_HELD_QUEUE_FIRST_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(queuedPrompt);
    await waitForQueueContaining(`E2E_STOP_HELD_QUEUE_FIRST_${runId}`);
    await waitForQueueCount(1);

    const secondQueuedPrompt = `E2E_STOP_HELD_QUEUE_SECOND_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(secondQueuedPrompt);
    await waitForQueueContaining(`E2E_STOP_HELD_QUEUE_SECOND_${runId}`);
    await waitForQueueCount(2);

    const thirdQueuedPrompt = `E2E_STOP_HELD_QUEUE_THIRD_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(thirdQueuedPrompt);
    await waitForQueueContaining(`E2E_STOP_HELD_QUEUE_THIRD_${runId}`);
    await waitForQueueCount(3);

    // V4's Stop control and queue/target projections are the current status sources; the old runtimeStatus is no longer written to.
    await clickV4Stop();
    await waitForV4ConversationState(
      (snapshot) => snapshot.state !== "streaming" && snapshot.queueCount === 3,
      // Reason for fix: When stop ACK is cast earlier than task terminal, subsequent queue assertions will hit
      // The runtime that is still finishing is misjudged as held queue and is automatically consumed or lost.
      "Did not exit streaming and retain the 3 queue items after stop",
      30000,
    );
    await expectNoUpstreamRequestForTextWithin(`E2E_STOP_HELD_QUEUE_FIRST_${runId}`, 900);

    const appendedPrompt = `E2E_STOP_HELD_QUEUE_APPEND_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    const appendedRequestsBefore = await countUpstreamRequestsContaining(
      `E2E_STOP_HELD_QUEUE_APPEND_${runId}`,
    );
    await sendV4Prompt(appendedPrompt);
    // B06: Normal sending in the pause queue must be confirmed first; cancellation must keep the draft and original queue.
    await waitForV4PausedQueueSendDialog();
    await browser.keys("Escape");
    await waitForV4ComposerText(appendedPrompt, "Draft was lost after cancelling the confirmation");
    await waitForQueueCount(3);
    await expectNoUpstreamRequestForTextWithin(`E2E_STOP_HELD_QUEUE_APPEND_${runId}`, 900);
    expect(await countUpstreamRequestsContaining(`E2E_STOP_HELD_QUEUE_APPEND_${runId}`)).toBe(
      appendedRequestsBefore,
    );

    await setV4ComposerText("");
    const sentNowItem = await clickFirstQueueSendNow();
    expect(sentNowItem.content).toContain(`E2E_STOP_HELD_QUEUE_FIRST_${runId}`);
    // Reason for fix: Only observing request occurrence and dequeue will treat missing fixture 500 as success;
    // B08 must prove that the explicit send is successfully closed and that automatic consumption of the remaining suspended items is not resumed.
    const sentRequest = await waitForUpstreamNetworkCapture(`E2E_STOP_HELD_QUEUE_FIRST_${runId}`);
    expect(sentRequest.statusCode).toBe(200);
    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 2,
      "Send now did not complete, or unexpectedly consumed other paused items",
    );
    expect(await getV4QueueAutoDrain()).toBe(false);
    const remainingItems = await getV4QueueItems();
    expect(remainingItems.map((item) => item.text)).toEqual([
      expect.stringContaining(`E2E_STOP_HELD_QUEUE_SECOND_${runId}`),
      expect.stringContaining(`E2E_STOP_HELD_QUEUE_THIRD_${runId}`),
    ]);
    expect(await countUpstreamRequestsContaining(`E2E_STOP_HELD_QUEUE_SECOND_${runId}`)).toBe(0);
    expect(await countUpstreamRequestsContaining(`E2E_STOP_HELD_QUEUE_THIRD_${runId}`)).toBe(0);
  });
});
