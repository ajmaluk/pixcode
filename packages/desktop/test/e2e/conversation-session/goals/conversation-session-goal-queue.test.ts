import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  E2E_REPLY_TOKEN,
  assertVisibleV4UserMessagesNotContaining,
  clickV4Stop,
  clickV4Send,
  setV4ComposerText,
  dragV4QueueItemOnto,
  prepareV4ConversationE2E,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4ConversationState,
  waitForV4ComposerText,
} from "#e2e/helpers/v4-conversation";
import {
  clickQueueRemove,
  getQueueItems,
  waitForQueueCount,
  waitForQueueOrderContaining,
} from "#e2e/helpers/conversation-session-queue";
import {
  countUpstreamRequestsContaining,
  expectNoUpstreamRequestForTextWithin,
} from "#e2e/helpers/conversation-session-network";
import {
  openV4QueueItemEditInComposer,
  waitForV4ComposerEditClosed,
} from "#e2e/helpers/v4-composer-edit";

const COMPACT_REQUEST_SENTINEL = "CRITICAL: Respond with TEXT ONLY";

describe("Conversation Area Goal Queue E2E", () => {
  afterEach(async () => {
    await stopIfStreaming();
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Goal queue items are edited in situ to maintain identity and kind, and retain compact FIFO; they can be rearranged and deleted after stopping.", async function () {
    this.timeout(170000);

    await prepareV4ConversationE2E();
    await startNewV4Draft();

    const runId = Date.now();
    await sendV4Prompt(
      `E2E_SLOW_STREAM E2E_GOAL_QUEUE_BASE_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`,
    );
    await waitForV4ComposerText(
      "",
      "Input was not cleared after sending the goal queue base message",
    );
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "goal queue base message did not enter streaming",
      30000,
    );

    const firstGoal = goalPrompt(`E2E_GOAL_QUEUE_FIRST_${runId}`);
    const queuedText = `E2E_GOAL_QUEUE_TEXT_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    const secondGoal = goalPrompt(`E2E_GOAL_QUEUE_SECOND_${runId}`);
    await sendV4Prompt(firstGoal);
    await sendV4Prompt(queuedText);
    await sendV4Prompt(secondGoal);
    await waitForQueueOrderContaining([
      `E2E_GOAL_QUEUE_FIRST_${runId}`,
      `E2E_GOAL_QUEUE_TEXT_${runId}`,
      `E2E_GOAL_QUEUE_SECOND_${runId}`,
    ]);
    let queue = await waitForQueueCount(3);
    expect(queue.map((item) => item.kind)).toEqual(["goal", "text", "goal"]);

    const compactRequestsBefore = await countUpstreamRequestsContaining(COMPACT_REQUEST_SENTINEL);
    await sendV4Prompt("/compact");
    queue = await waitForQueueCount(4);
    expect(queue.map((item) => item.kind)).toEqual(["goal", "text", "goal", "compact"]);
    const compactId = queue[3]!.id;
    await assertVisibleV4UserMessagesNotContaining("/compact");
    expect(await countUpstreamRequestsContaining(COMPACT_REQUEST_SENTINEL)).toBe(
      compactRequestsBefore,
    );

    queue = await getQueueItems();
    const firstId = queue[0]?.id;
    const textId = queue[1]?.id;
    const secondId = queue[2]?.id;
    if (!firstId || !textId || !secondId) {
      throw new Error(`goal queue item id is missing: ${JSON.stringify(queue)}`);
    }

    const editedGoalMarker = `E2E_GOAL_QUEUE_SECOND_EDITED_${runId}`;
    const editedGoalRequestsBefore = await countUpstreamRequestsContaining(editedGoalMarker);
    // B09a/B09e:goal Items are frozen in place and displayed in editing mode. `/goal ...`; Submit in-place replacement,ID, location and kind constant.
    await openV4QueueItemEditInComposer(secondId);
    await waitForV4ComposerText(secondGoal, "goal edit mode did not load the original slash input");
    expect((await waitForQueueCount(4)).map((item) => item.id)).toContain(secondId);
    await setV4ComposerText(goalPrompt(editedGoalMarker));
    await clickV4Send();
    await waitForV4ComposerEditClosed(
      "Did not exit edit mode after submitting the goal queue item edit",
      30000,
    );
    queue = await waitForQueueOrderContaining([
      `E2E_GOAL_QUEUE_FIRST_${runId}`,
      `E2E_GOAL_QUEUE_TEXT_${runId}`,
      editedGoalMarker,
      "/compact",
    ]);
    expect(queue.map((item) => item.id)).toEqual([firstId, textId, secondId, compactId]);
    expect(queue.map((item) => item.kind)).toEqual(["goal", "text", "goal", "compact"]);
    expect(await countUpstreamRequestsContaining(editedGoalMarker)).toBe(editedGoalRequestsBefore);

    await clickV4Stop();
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 4,
      "Four queue items were not retained after Stop",
    );
    await dragV4QueueItemOnto(secondId, firstId);
    queue = await waitForQueueOrderContaining([
      editedGoalMarker,
      `E2E_GOAL_QUEUE_FIRST_${runId}`,
      `E2E_GOAL_QUEUE_TEXT_${runId}`,
    ]);
    expect(queue.map((item) => item.id)).toEqual([secondId, firstId, textId, compactId]);
    expect(queue.map((item) => item.kind)).toEqual(["goal", "goal", "text", "compact"]);

    await clickQueueRemove(firstId);
    queue = await waitForQueueOrderContaining([editedGoalMarker, `E2E_GOAL_QUEUE_TEXT_${runId}`]);
    expect(queue.map((item) => item.id)).toEqual([secondId, textId, compactId]);
    expect(queue.map((item) => item.kind)).toEqual(["goal", "text", "compact"]);
    expect(queue.map((item) => item.content).join("\n")).not.toContain(
      `E2E_GOAL_QUEUE_FIRST_${runId}`,
    );
    await expectNoUpstreamRequestForTextWithin(editedGoalMarker, 800);
  });

  it("Multiple queued goals maintain FIFO while running and will not be automatically consumed after stopping.", async function () {
    this.timeout(190000);

    await prepareV4ConversationE2E();
    await startNewV4Draft();

    const runId = Date.now();
    await sendV4Prompt(
      `E2E_SLOW_STREAM E2E_GOAL_QUEUE_ORDER_BASE_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`,
    );
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "goal queue order base message did not enter streaming",
      30000,
    );

    const firstMarker = `E2E_GOAL_QUEUE_ORDER_FIRST_${runId}`;
    const secondMarker = `E2E_GOAL_QUEUE_ORDER_SECOND_${runId}`;
    await sendV4Prompt(goalPrompt(firstMarker));
    await sendV4Prompt(goalPrompt(secondMarker));
    let queue = await waitForQueueOrderContaining([firstMarker, secondMarker]);
    expect(queue.map((item) => item.kind)).toEqual(["goal", "goal"]);
    await expectNoUpstreamRequestForTextWithin(firstMarker, 800);
    await expectNoUpstreamRequestForTextWithin(secondMarker, 800);

    await clickV4Stop();
    await waitForV4ConversationState(
      (snapshot) => snapshot.state !== "streaming" && snapshot.queueCount === 2,
      // Reason for repair: The send-now of consecutive queued goals covers the active target and belongs to the running-send-now special boundary;
      // This official GQ case only locks multiple /goals and adds them to the queue during running. The held queue will not be automatically consumed after FIFO and stop.
      "Did not retain both goal items after the goal queue order stop",
      30000,
    );
    queue = await waitForQueueOrderContaining([firstMarker, secondMarker]);
    expect(queue.map((item) => item.kind)).toEqual(["goal", "goal"]);
    await expectNoUpstreamRequestForTextWithin(firstMarker, 800);
    await expectNoUpstreamRequestForTextWithin(secondMarker, 800);
  });
});

function goalPrompt(marker: string) {
  return `/goal ${goalObjective(marker)}`;
}

function goalObjective(marker: string) {
  return `${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
}

async function stopIfStreaming() {
  const snapshot = await waitForV4ConversationState(() => true, "Failed to read chat state", 5000);
  if (snapshot.state !== "streaming") {
    return;
  }
  await clickV4Stop().catch(() => undefined);
  await waitForV4ConversationState(
    (candidate) => candidate.state !== "streaming",
    "Did not exit streaming after the afterEach stop",
    30000,
  ).catch(() => undefined);
}
