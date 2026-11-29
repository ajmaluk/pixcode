import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  E2E_REPLY_TOKEN,
  waitForV4CompactMarker,
  waitForV4AssistantMessageContaining,
  assertVisibleV4UserMessagesNotContaining,
  clickV4Send,
  prepareV4ConversationE2E,
  sendV4Prompt,
  setV4ComposerText,
  waitForV4ConversationState,
  waitForV4ComposerText,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import {
  countUpstreamRequestsContainingAll,
  expectNoUpstreamRequestForTextWithin,
  waitForUpstreamRequest,
  waitForUpstreamRequestContaining,
} from "#e2e/helpers/conversation-session-network";
import { getQueueItems, type QueueItemSnapshot } from "#e2e/helpers/conversation-session-queue";

const ACTION_MARKER = "E2E_AUTO_ACTIONS";
const COMPACT_REQUEST_SENTINEL = "CRITICAL: Respond with TEXT ONLY";

describe("Session Area Auto Compact Actions E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("In auto compacting, ordinary text and /goal are enqueued, and repeated /compact is rejected; continue consuming the queue after compacting is completed.", async function () {
    this.timeout(240000);

    await prepareV4ConversationE2E();

    const runId = Date.now();
    // The current planner retains the most recent round; only one round history has no compressible partitions and two rounds must be completed first.
    for (const phase of ["WARMUP", "READY"]) {
      const seedPrompt = `${ACTION_MARKER}_CONTEXT_SEED_${phase}_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
      await sendV4Prompt(seedPrompt);
      await waitForV4ComposerText("", "Input was not cleared after sending the auto compact seed");
      await waitForUpstreamRequestContaining(`${ACTION_MARKER}_CONTEXT_SEED_${phase}_${runId}`);
      await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
      await waitForV4ConversationState(
        (state) => state.state === "idle" && state.queueCount === 0,
        "auto compact seed did not complete",
        90000,
      );
    }

    const compactRequestsBefore = await countUpstreamRequestsContainingAll([
      COMPACT_REQUEST_SENTINEL,
      ACTION_MARKER,
    ]);
    const pendingPrompt = `${ACTION_MARKER}_PENDING_TEXT_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(pendingPrompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after sending the auto compact actions pending text",
    );
    await waitForV4UserMessageContaining(pendingPrompt);
    // Establish a compacting window with a real summary request, and the flow remains suspended; it cannot return early due to skipped and miss the action.

    await browser.waitUntil(
      async () =>
        (await countUpstreamRequestsContainingAll([COMPACT_REQUEST_SENTINEL, ACTION_MARKER])) ===
        compactRequestsBefore + 1,
      {
        timeout: 30000,
        timeoutMsg: "auto compact actions did not capture an automatic compact request",
      },
    );

    await setV4ComposerText("/compact");
    await clickV4Send();
    await waitForV4ComposerText(
      "",
      "Input was not cleared after repeated /compact during auto compacting",
    );
    await expectNoUpstreamRequestForTextWithin(COMPACT_REQUEST_SENTINEL, 800);
    expect(
      await countUpstreamRequestsContainingAll([COMPACT_REQUEST_SENTINEL, ACTION_MARKER]),
    ).toBe(compactRequestsBefore + 1);
    await assertVisibleV4UserMessagesNotContaining("/compact");

    const queuedTextPrompt = `${ACTION_MARKER}_QUEUED_TEXT_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(queuedTextPrompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after sending plain text during auto compacting",
    );
    const queuedText = await waitForQueueItemContaining(`${ACTION_MARKER}_QUEUED_TEXT_${runId}`);
    expect(queuedText.kind).toBe("text");

    const queuedGoalMarker = `${ACTION_MARKER}_QUEUED_GOAL_${runId}`;
    const queuedGoalPrompt = `/goal ${queuedGoalMarker}`;
    await sendV4Prompt(queuedGoalPrompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after sending /goal during auto compacting",
    );
    const queuedGoal = await waitForQueueItemContaining(`${ACTION_MARKER}_QUEUED_GOAL_${runId}`);
    expect(queuedGoal.kind).toBe("goal");
    expect(
      await countUpstreamRequestsContainingAll([COMPACT_REQUEST_SENTINEL, ACTION_MARKER]),
    ).toBe(compactRequestsBefore + 1);

    // After auto compact is successful, you should first continue the original pendingAction, and then continue to consume the future queue added during compacting;
    // The recording track cannot stop in the intermediate state where the queue is still suspended, otherwise the manual review will not see the normal ending.
    await releaseControlledReplay("upstream-auto-actions-compact-slow");
    await waitForV4CompactMarker({ origin: "auto", status: "success" });
    await waitForMainModelRequest(`${ACTION_MARKER}_PENDING_TEXT_${runId}`);
    await waitForMainModelRequest(`${ACTION_MARKER}_QUEUED_TEXT_${runId}`);
    await waitForV4UserMessageContaining(queuedTextPrompt);
    await waitForV4ConversationState(
      (snapshot) =>
        snapshot.state === "idle" &&
        snapshot.queueCount === 0 &&
        (snapshot.targetObjective ?? "").includes(queuedGoalMarker),
      "After auto compact completed, pendingAction and the text/goal queue added during compacting were not consumed",
      120000,
    );
  });
});

async function waitForMainModelRequest(marker: string) {
  await waitForUpstreamRequest(
    {
      excludes: [COMPACT_REQUEST_SENTINEL],
      includes: [marker],
    },
    `After auto compact, the main-model request was not issued: ${marker}`,
    90000,
  );
}

async function waitForQueueItemContaining(text: string): Promise<QueueItemSnapshot> {
  let latest: QueueItemSnapshot[] = [];
  await browser.waitUntil(
    async () => {
      latest = await getQueueItems();
      return latest.some((item) => item.content.includes(text));
    },
    {
      timeout: 30000,
      timeoutMsg: `Queue did not contain ${text}; latest=${JSON.stringify(latest)}`,
    },
  );
  const item = latest.find((candidate) => candidate.content.includes(text));
  if (!item) {
    throw new Error(`Queue item ${text} still does not exist after waiting`);
  }
  return item;
}
