import { clearAppData } from "#e2e/helpers/desktop-app";
import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import { waitForUpstreamNetworkCapture } from "#e2e/helpers/upstream-capture";
import {
  E2E_REPLY_TOKEN,
  getV4Messages,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4ConversationState,
  waitForV4ComposerText,
  waitForV4AssistantMessageContaining,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import {
  getQueueItems,
  waitForQueueContaining,
  waitForQueueCount,
} from "#e2e/helpers/conversation-session-queue";

describe("Session Area Auto Drain E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("After running is completed normally, the first queued prompt should be automatically consumed.", async function () {
    this.timeout(90000);

    await prepareV4ConversationE2E();

    const runId = Date.now();
    const runningPrompt = `E2E_AUTO_DRAIN_RUNNING_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(runningPrompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after sending the first auto-drain prompt",
    );
    await waitForV4UserMessageContaining(runningPrompt);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "First auto-drain prompt did not enter streaming",
      30000,
    );
    // First confirm that the main request has output the main text to avoid the short running of the title generation being mistaken for the first round that can be added to the queue.
    await waitForV4AssistantMessageContaining("upstream-");

    const queuedPrompt = `E2E_AUTO_DRAIN_QUEUED_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(queuedPrompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after sending the queued prompt while running",
    );
    await waitForQueueContaining(`E2E_AUTO_DRAIN_QUEUED_${runId}`);
    const queuedItems = await waitForQueueCount(1);
    expect(queuedItems[0]?.kind).toBe("text");
    expect(queuedItems[0]?.content).toContain(`E2E_AUTO_DRAIN_QUEUED_${runId}`);

    await releaseControlledReplay("upstream-auto-drain-running-controlled-stream");
    await waitForUpstreamNetworkCapture(`E2E_AUTO_DRAIN_QUEUED_${runId}`);
    await waitForV4UserMessageContaining(queuedPrompt);
    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "Did not auto-consume the queued prompt and clear the queue after the first turn completed",
      90000,
    );

    expect(await getQueueItems()).toHaveLength(0);
    const assistantMessages = await getV4Messages("assistant");
    expect(
      assistantMessages.filter((message) => message.text.includes(E2E_REPLY_TOKEN)),
    ).toHaveLength(2);
  });
});
