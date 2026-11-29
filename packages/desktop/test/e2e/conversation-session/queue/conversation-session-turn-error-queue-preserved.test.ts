// N05 / NQ: When an ordinary main turn reports an error, the accepted future queue must not be cleared.
// Evidence layer: upstream replay 500 + delay, V4 queue DOM projection, task runtimeStatus, resume request.
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  waitForUpstreamNetworkCapture,
  waitForUpstreamNetworkRequestStarted,
} from "#e2e/helpers/upstream-capture";
import {
  clickV4PausedQueueResume,
  getV4ConversationState,
  getV4QueueAutoDrain,
  getV4QueueItems,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4PausedQueueBanner,
  waitForV4QueueCount,
} from "#e2e/helpers/v4-conversation";

const SOURCE_MARKER = "E2E_TURN_ERROR_QUEUE_SOURCE";
const QUEUED_MARKER = "E2E_TURN_ERROR_QUEUE_FOLLOWUP";
const RECOVERED_REPLY = "TURN_ERROR_QUEUE_RECOVERED";

describe("NQ: turn error retain future queue", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("After the main round 500 fails, the queue is retained, automatic consumption is suspended and FIFO can be continued.", async function () {
    this.timeout(120000);
    await prepareV4ConversationE2E();

    await sendV4Prompt(`${SOURCE_MARKER}: trigger a recoverable provider error.`);
    await waitForUpstreamNetworkRequestStarted(SOURCE_MARKER);

    // The replay fixture delays before response headers, giving the renderer a running admission window.
    await sendV4Prompt(`${QUEUED_MARKER}: resume from the queue head after the error.`);
    await waitForV4QueueCount(1);

    // The runtimeStatus will close the terminal error to idle on the renderer side; the 500 packet capture is an error fact.
    // queueCount + paused banner is the UI recovery contract of this case.
    const failedRequest = await waitForUpstreamNetworkCapture(SOURCE_MARKER);
    expect(failedRequest.statusCode).toBe(500);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state !== "streaming" && snapshot.queueCount === 1,
      "Did not finish after the turn error, or the queue was cleared",
      30000,
    );
    expect((await getV4QueueItems())[0]?.text).toContain(QUEUED_MARKER);
    expect(await getV4QueueAutoDrain()).toBe(false);
    await waitForV4PausedQueueBanner();

    // Error final states are not sent automatically; only explicit continuation is allowed to consume the leader of the queue.
    await clickV4PausedQueueResume();
    await waitForV4AssistantMessageContaining(RECOVERED_REPLY, 60000);
    await waitForV4QueueCount(0, 30000);
    await waitForV4ConversationState(
      (snapshot) => snapshot.queueCount === 0 && snapshot.runtimeStatus !== "streaming",
      "Queue was not consumed to empty in FIFO order after continuing",
      30000,
    );
    expect(await getV4ConversationState()).not.toMatchObject({ queueCount: 1 });
  });
});
