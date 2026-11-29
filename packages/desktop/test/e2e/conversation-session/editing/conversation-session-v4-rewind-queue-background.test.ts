// PV4-20/PV4-23: During the compact period, the held queue is maintained after edit; the background Bash of the cut turn is canceled first and then bump generation.
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  countUpstreamRequests,
  countUpstreamRequestsContaining,
} from "#e2e/helpers/conversation-session-network";
import {
  clickV4Stop,
  clickV4QueueItemSendNow,
  describeV4BackgroundFailureState,
  editFirstV4UserQuery,
  getV4BackgroundWorks,
  getV4PaneSnapshot,
  getV4QueueItems,
  openV4RunningBackgroundWorks,
  prepareV4ConversationE2E,
  sendV4Prompt,
  switchV4Mode,
  waitForV4CompactMarker,
  waitForV4Edit,
  waitForV4Pane,
  waitForV4PausedQueueBanner,
  waitForV4QueueCount,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

describe("PV4-20/PV4-23 rewind queue and background fencing", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("PV4-20 edit retains the held queue, and then consumes it once according to the original ID/order.", async function () {
    this.timeout(150000);
    await prepareV4ConversationE2E();

    await sendV4Prompt("E2E_PV4_20_ORIGINAL latest query before compact");
    await waitForV4TimelineContaining("PV4_20_ORIGINAL_REPLY", 60000);

    // Bug root cause: autoDrain local button has been removed from the product UI, and the old case of clicking one on the draft no longer exists
    // The testid does not create a held queue. The current reachable path is to interrupt compaction once and put the two futures
    // intent is held together with the second compact, and then send-now the second compact covers the latest query.
    await sendV4Prompt("/compact");
    await waitForV4CompactMarker({ origin: "manual", status: "running" }, 60000);
    await sendV4Prompt("E2E_PV4_20_QUEUE_ONE first queue item");
    await waitForV4QueueCount(1, 30000);
    await sendV4Prompt("E2E_PV4_20_QUEUE_TWO second queue item");
    await waitForV4QueueCount(2, 30000);

    await clickV4Stop();
    await waitForV4Pane(
      (snapshot) => !snapshot.canStop,
      "PV4-20 did not return to idle after stopping the second compact",
      30000,
    );
    await waitForV4PausedQueueBanner(15000);
    // When compactActive, the second compact presses operation lock and will be rejected; after stop, it will be in the held state.
    // After submission, the end of the queue will be appended according to the current product rules, and then only this item will be taken out by send-now.
    await sendV4Prompt("/compact");
    await waitForV4QueueCount(3, 30000);
    const queued = await getV4QueueItems();
    expect(queued.slice(0, 2).map((item) => item.text)).toEqual([
      expect.stringContaining("E2E_PV4_20_QUEUE_ONE"),
      expect.stringContaining("E2E_PV4_20_QUEUE_TWO"),
    ]);
    expect(await clickV4QueueItemSendNow(queued[2]!.queueItemId)).toBe(true);
    await waitForV4CompactMarker({ origin: "manual", status: "success" }, 90000);
    await waitForV4QueueCount(2, 30000);
    const before = await getV4QueueItems();
    expect(before).toEqual(queued.slice(0, 2));
    await waitForV4Edit();
    await editFirstV4UserQuery("E2E_PV4_20_EDITED resend while retaining the held queue");
    await waitForV4TimelineContaining("PV4_20_EDITED_REPLY", 60000);

    const after = await getV4QueueItems();
    expect(after).toEqual(before);
    expect((await getV4PaneSnapshot()).timelineText).not.toContain("PV4_20_ORIGINAL_REPLY");
    expect(await countUpstreamRequestsContaining("E2E_PV4_20_EDITED")).toBe(1);

    expect(await clickV4QueueItemSendNow(before[0]!.queueItemId)).toBe(true);
    await waitForV4TimelineContaining("PV4_20_QUEUE_ONE_REPLY", 60000);
    await waitForV4QueueCount(1, 30000);
    expect((await getV4QueueItems())[0]?.queueItemId).toBe(before[1]!.queueItemId);
    expect(await clickV4QueueItemSendNow(before[1]!.queueItemId)).toBe(true);
    await waitForV4TimelineContaining("PV4_20_QUEUE_TWO_REPLY", 60000);
    await waitForV4QueueCount(0, 30000);
    expect(
      await countUpstreamRequests({
        lastUserMessageIncludes: ["E2E_PV4_20_QUEUE_ONE"],
      }),
    ).toBe(1);
    expect(
      await countUpstreamRequests({
        lastUserMessageIncludes: ["E2E_PV4_20_QUEUE_TWO"],
      }),
    ).toBe(1);
  });

  it("PV4-23 Cancel the background Bash of the cut turn before editing, and the new branch will only be started once", async function () {
    this.timeout(150000);
    await prepareV4ConversationE2E();
    await switchV4Mode("yolo");

    await sendV4Prompt("E2E_PV4_23_BACKGROUND_ORIGINAL start a background Bash task");
    try {
      await waitForV4TimelineContaining("PV4_23_BACKGROUND_ORIGINAL_REPLY", 90000);
    } catch (error) {
      throw new Error(
        `PV4-23 original turn did not show a follow-up reply from the background Bash task: ${await describeV4BackgroundFailureState()}`,
        { cause: error },
      );
    }
    await openV4RunningBackgroundWorks(60000);
    const running = (await getV4BackgroundWorks()).find((work) => work.status === "running");
    expect(running?.workId).toBeTruthy();

    await waitForV4Edit();
    await editFirstV4UserQuery(
      "E2E_PV4_23_BACKGROUND_EDITED resend after cancelling the old background task",
    );
    await waitForV4TimelineContaining("PV4_23_BACKGROUND_EDITED_REPLY", 90000);
    await waitForV4Pane(
      (snapshot) => !snapshot.canStop,
      "PV4-23 did not return to idle after edit",
      60000,
    );

    await browser.waitUntil(
      async () => !(await getV4BackgroundWorks()).some((work) => work.workId === running?.workId),
      {
        timeout: 60000,
        timeoutMsg: "The background Bash task of the truncated turn is still in the running list",
      },
    );
    const finalSnapshot = await getV4PaneSnapshot();
    expect(finalSnapshot.timelineText).not.toContain("PV4_23_BACKGROUND_ORIGINAL_REPLY");
    expect(await countUpstreamRequestsContaining("E2E_PV4_23_BACKGROUND_EDITED")).toBe(1);
  });
});
