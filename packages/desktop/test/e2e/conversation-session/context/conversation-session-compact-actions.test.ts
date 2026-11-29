import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  E2E_REPLY_TOKEN,
  assertVisibleV4UserMessagesNotContaining,
  clickV4Send,
  getV4Messages,
  prepareV4ConversationE2E,
  sendV4Prompt,
  setV4ComposerText,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4ComposerText,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import {
  buildReadonlyToolPrompt,
  ensureReadonlyToolFixtureFile,
} from "#e2e/helpers/conversation-session-readonly-tool";
import {
  countUpstreamRequestsContaining,
  expectNoUpstreamRequestForTextWithin,
  waitForUpstreamRequestContaining,
} from "#e2e/helpers/conversation-session-network";
import { waitForCompactMarkerStatus } from "#e2e/helpers/conversation-session-compact";
import { waitForToastContaining } from "#e2e/helpers/conversation-session-toast";
import { waitForQueueContaining, waitForQueueCount } from "#e2e/helpers/conversation-session-queue";

const COMPACT_REQUEST_SENTINEL = "CRITICAL: Respond with TEXT ONLY";
const COMPACT_DUPLICATE_BLOCKED_TOAST_TEXTS = [
  "A compaction is already running or queued.",
  // The Chinese copy below matches the zh-CN locale resource.
  "已有压缩任务正在运行或排队。",
];

describe("Conversation Area Compacting Actions E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("In manual compacting, normal input and /goal are only added to the queue, and repeated /compact is not preempted; after compact is completed, queue consumption continues.", async function () {
    this.timeout(240000);

    await prepareV4ConversationE2E();
    // Reason: Old aggregate helper implicitly created read-only files; V4 use case explicitly preserves tool execution prepend.
    await ensureReadonlyToolFixtureFile();

    // First prepare two rounds of completed sessions with readonly tool_result, so that subsequent manual /compact
    // Stable entry into the real compression window; short plain text history will be judged by the agent as not requiring compression, causing this case to only detect no-op.
    const runId = Date.now();
    const prepPromptOne = buildReadonlyToolPrompt(`E2E_COMPACTING_ACTIONS_PREP_ONE_${runId}`);
    await sendV4Prompt(prepPromptOne);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after the first compacting-actions send",
    );
    await waitForUpstreamRequestContaining(`E2E_COMPACTING_ACTIONS_PREP_ONE_${runId}`);
    await browser.waitUntil(
      async () =>
        (await getV4Messages("assistant")).filter((message) =>
          message.text.includes(E2E_REPLY_TOKEN),
        ).length >= 1,
      { timeout: 60_000, timeoutMsg: "The completion reply to the first real Read did not appear" },
    );
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "The first compacting-actions seeded message did not complete",
      90000,
    );

    const prepPromptTwo = buildReadonlyToolPrompt(`E2E_COMPACTING_ACTIONS_PREP_TWO_${runId}`);
    await sendV4Prompt(prepPromptTwo);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after the second compacting-actions send",
    );
    await waitForUpstreamRequestContaining(`E2E_COMPACTING_ACTIONS_PREP_TWO_${runId}`);
    await browser.waitUntil(
      async () =>
        (await getV4Messages("assistant")).filter((message) =>
          message.text.includes(E2E_REPLY_TOKEN),
        ).length >= 2,
      {
        timeout: 60_000,
        timeoutMsg: "The completion reply to the second real Read did not appear",
      },
    );
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "The second compacting-actions seeded message did not complete",
      90000,
    );

    const compactRequestsBefore = await countUpstreamRequestsContaining(COMPACT_REQUEST_SENTINEL);
    await sendV4Prompt("/compact");
    await waitForV4ComposerText("", "Input was not cleared after sending /compact");

    // Reason: Fixed delay cannot guarantee that all actions fall within compacting; playback waits for explicit release in the summary stream.
    const startedMarker = await waitForCompactMarkerStatus("started", "manual");
    expect(startedMarker.inputId).toBeTruthy();
    await browser.waitUntil(
      async () =>
        (await countUpstreamRequestsContaining(COMPACT_REQUEST_SENTINEL)) ===
        compactRequestsBefore + 1,
      {
        timeout: 10000,
        timeoutMsg: "No manual compact request was captured for the compacting actions",
      },
    );

    // During compacting the history is not yet stable, and assistant forks must be disabled to avoid forking from half-complete history.
    expect(
      await browser.execute(() =>
        Array.from(document.querySelectorAll<HTMLButtonElement>('[data-testid^="v4-fork-"]')).some(
          (button) => !button.disabled && button.getAttribute("aria-disabled") !== "true",
        ),
      ),
    ).toBe(false);

    // Continuing to send normal text during compacting should not interrupt compaction; it should be queued as future input.
    const queuedTextPrompt = `E2E_COMPACTING_ACTIONS_TEXT_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(queuedTextPrompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after sending plain text during compacting",
    );
    await waitForQueueContaining(`E2E_COMPACTING_ACTIONS_TEXT_${runId}`);
    let queue = await waitForQueueCount(1);
    expect(queue[0]?.kind).toBe("text");

    // /goal, like ordinary text, is only queued after the current compact and does not preempt ongoing compression.
    const queuedGoalMarker = `E2E_COMPACTING_ACTIONS_GOAL_${runId}`;
    const queuedGoalPrompt = `/goal ${queuedGoalMarker}`;
    await sendV4Prompt(queuedGoalPrompt);
    await waitForV4ComposerText("", "Input was not cleared after sending /goal during compacting");
    await waitForQueueContaining(`E2E_COMPACTING_ACTIONS_GOAL_${runId}`);
    queue = await waitForQueueCount(2);
    expect(queue.map((item) => item.kind)).toEqual(["text", "goal"]);

    // Sending /compact again when it is already compacting is an invalid action: no new compact request will be added, and it will not be displayed as a user message.
    const duplicateCompactRequestsBefore =
      await countUpstreamRequestsContaining(COMPACT_REQUEST_SENTINEL);
    await setV4ComposerText("/compact");
    await clickV4Send();
    await waitForToastContaining(
      COMPACT_DUPLICATE_BLOCKED_TOAST_TEXTS,
      "Repeated /compact during compacting did not show the duplicate-blocked toast",
    );
    await expectNoUpstreamRequestForTextWithin(COMPACT_REQUEST_SENTINEL, 800);
    expect(await countUpstreamRequestsContaining(COMPACT_REQUEST_SENTINEL)).toBe(
      duplicateCompactRequestsBefore,
    );
    await waitForQueueCount(2);
    await assertVisibleV4UserMessagesNotContaining("/compact");

    await releaseControlledReplay("upstream-compact-actions-slow");
    const completedMarker = await waitForCompactMarkerStatus(
      "completed",
      "manual",
      startedMarker.inputId,
    );
    expect(completedMarker.inputId).toBe(startedMarker.inputId);
    await waitForUpstreamRequestContaining(`E2E_COMPACTING_ACTIONS_TEXT_${runId}`);
    await waitForV4UserMessageContaining(queuedTextPrompt);
    await waitForV4ConversationState(
      (snapshot) =>
        snapshot.state === "idle" &&
        snapshot.queueCount === 0 &&
        (snapshot.targetObjective ?? "").includes(queuedGoalMarker),
      "After manual compact completed, the text/goal queue added during compacting was not consumed",
      120000,
    );
  });
});
