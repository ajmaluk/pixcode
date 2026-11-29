import { TID_V4_COMPOSER_INPUT } from "@pixcode/shared/test-ids";
import { clearAppData, readSettings } from "#e2e/helpers/desktop-app";
import { waitForUpstreamNetworkRequestStarted } from "#e2e/helpers/upstream-capture";
import {
  clickV4Stop,
  clickV4Send,
  getV4ConversationState,
  getV4ComposerText,
  prepareV4ConversationE2E,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4ComposerText,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import {
  findFirstUpstreamRequestIndex,
  getUpstreamRequestRecordCount,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import { getQueueItems } from "#e2e/helpers/conversation-session-queue";
import { waitForToolCallBlockByToolCallId } from "#e2e/helpers/conversation-session-tool";
import { respondToToolCrossProductBlockers } from "#e2e/helpers/conversation-session-tool-cross-product";

const BACKGROUND_GUIDE_STEER_TIMEOUT_MS = 180000;

describe("Conversation Area Background Guide Steer E2E", () => {
  afterEach(async () => {
    await stopIfBusy();
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("The guide message is sent during the background Agent creation process and should be merged with the launch tool result into the next model request.", async function () {
    this.timeout(BACKGROUND_GUIDE_STEER_TIMEOUT_MS);

    await prepareV4ConversationE2E();
    expect((await readSettings()).pixcodeInteractionBehavior).toBe("guide");
    await startNewV4Draft();

    const runId = Date.now();
    const launchMarker = `E2E_BACKGROUND_GUIDE_STEER_LAUNCH_${runId}`;
    const guideMarker = `E2E_BACKGROUND_GUIDE_STEER_MESSAGE_${runId}`;
    const requestCountBefore = await getUpstreamRequestRecordCount();

    await sendV4Prompt(
      `${launchMarker}: Start a background agent and keep this main turn active while I guide it.`,
    );
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the background guide steer launch prompt was sent",
    );
    await waitForV4UserMessageContaining(launchMarker);
    await waitForUpstreamNetworkRequestStarted(launchMarker);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "background guide steer did not stay streaming after the first-turn request started",
      30000,
    );

    await sendPromptWithoutInputClick(
      `${guideMarker}: This guidance should be coalesced with the background launch tool result.`,
    );
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the background guide steer guidance message was sent",
    );
    await waitForGuideProjection(guideMarker);
    await waitForToolCallBlockByToolCallId("toolu_e2e_background_guide_steer_agent", 60000);
    await respondToToolCrossProductBlockers();

    const coalescedIndex = await waitForFirstRequestIndex(
      {
        includes: [launchMarker, guideMarker, "Async agent launched successfully"],
        lastUserMessageExcludes: ["<task-notification>"],
      },
      requestCountBefore,
      "background guide steer did not merge with the Agent launch tool result into the next model request",
    );
    await waitForV4AssistantMessageContaining("background-guide-steer-launch-consumed-ok");
    await waitForV4ConversationState(
      (snapshot) => snapshot.queueCount === 0,
      "an ordinary queue was still left after the background guide steer launch merged",
      30000,
    );

    const notificationIndex = await waitForFirstRequestIndex(
      {
        includes: ["<task-notification>", "E2E_BACKGROUND_GUIDE_STEER_CHILD_DONE"],
        lastUserMessageIncludes: ["<task-notification>"],
      },
      coalescedIndex,
      "background guide steer Agent completion notification did not enter the parent model request",
    );
    expect(notificationIndex).toBeGreaterThan(coalescedIndex);
    await waitForV4AssistantMessageContaining("background-guide-steer-notification-consumed-ok");
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "session did not return to idle after the background guide steer notification",
      90000,
    );
  });
});

async function waitForFirstRequestIndex(
  query: Parameters<typeof waitForUpstreamRequest>[0],
  afterIndex: number,
  timeoutMsg: string,
) {
  await waitForUpstreamRequest(query, timeoutMsg, 45000, { afterIndex });
  const index = await findFirstUpstreamRequestIndex(query, { afterIndex });
  if (index === null) {
    throw new Error(`${timeoutMsg}; request disappeared after wait`);
  }
  return index;
}

async function waitForGuideProjection(marker: string) {
  await browser.waitUntil(
    async () => {
      const queue = await getQueueItems();
      if (queue.some((item) => item.content.includes(marker) && item.kind === "turn-steer")) {
        return true;
      }
      const snapshot = await getV4ConversationState();
      return snapshot.queueCount === 0;
    },
    {
      timeout: 30000,
      timeoutMsg: `background guide steer did not observe the guide projection or merge: ${marker}`,
    },
  );
}

async function sendPromptWithoutInputClick(prompt: string) {
  const focused = await browser.execute((inputTestId) => {
    const input = document.querySelector<HTMLElement>(`[data-testid="${inputTestId}"]`);
    input?.focus();
    return document.activeElement === input;
    // V4 has removed the old chat-input; still uses keyboard input and maintains the boot scene without clicking on the input box.
  }, TID_V4_COMPOSER_INPUT);
  expect(focused).toBe(true);
  await browser.keys(prompt);
  await browser.waitUntil(async () => (await getV4ComposerText()) === prompt, {
    timeout: 10000,
    timeoutMsg: `background guide steer did not write the prompt via the keyboard: ${prompt}`,
  });
  await clickV4Send();
}

async function stopIfBusy() {
  const snapshot = await getV4ConversationState().catch(() => null);
  if (snapshot?.state !== "streaming") {
    return;
  }
  await clickV4Stop().catch(() => undefined);
  await waitForV4ConversationState(
    (candidate) => candidate.state !== "streaming",
    "background guide steer did not exit streaming during cleanup",
    30000,
  ).catch(() => undefined);
}
