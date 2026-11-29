import {
  TID_CHAT_ASSISTANT_HISTORY_TRIGGER,
  TID_CHAT_QUEUE_SEND_NOW_BUTTON,
  TID_V4_QUEUE_ITEM_SEND_NOW,
  TID_V4_TIMELINE,
} from "@pixcode/shared/test-ids";
import { clearAppData, readSettings, waitForDefaultWorkspaceReady } from "#e2e/helpers/desktop-app";
import {
  E2E_READONLY_TOOL_FILE_CONTENT,
  ensureReadonlyToolFixtureFile,
} from "#e2e/helpers/conversation-session-readonly-tool";
import {
  INCOMING_MESSAGE_MODES,
  prepareIncomingMessageCapability,
} from "#e2e/helpers/incoming-message-capability";
import {
  assertAppendOnly,
  assertPlainUserInput,
  wireText,
} from "#e2e/helpers/incoming-message-evidence";
import {
  UPSTREAM_MODEL,
  UPSTREAM_THOUGHT_LEVEL,
  selectUpstreamModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";
import {
  countUpstreamRequestsContaining,
  getUpstreamRequestEvidence,
  expectNoUpstreamRequestForTextWithin,
  waitForUpstreamRequest,
  waitForUpstreamRequestContaining,
} from "#e2e/helpers/conversation-session-network";
import {
  clickFirstQueueSendNow,
  clickQueueSendNow,
  getQueueItems,
  waitForQueueCount,
  waitForQueueOrderContaining,
} from "#e2e/helpers/conversation-session-queue";
import {
  E2E_REPLY_TOKEN,
  clickV4Stop,
  getV4ConversationState,
  getV4GoalProjection,
  getV4Messages,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4ComposerText,
  waitForV4ConversationState,
  waitForV4UserMessageContaining,
  waitForV4AssistantMessageContaining,
} from "#e2e/helpers/v4-conversation";

const RUNNING_SEND_NOW_TIMEOUT_MS = 180000;

describe("Session Area Running Queue Boot E2E immediately", () => {
  before(async function () {
    this.timeout(RUNNING_SEND_NOW_TIMEOUT_MS);

    await prepareV4ConversationE2E();
  });

  beforeEach(async function () {
    this.timeout(RUNNING_SEND_NOW_TIMEOUT_MS);

    await startNewV4Draft();
    await selectUpstreamModelById(UPSTREAM_MODEL);
    await selectUpstreamThoughtLevelValue(UPSTREAM_THOUGHT_LEVEL);
  });

  afterEach(async () => {
    await stopIfBusy();
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  for (const { label, mcs } of INCOMING_MESSAGE_MODES) {
    it(`M07a ${label}: clicking the queue head while running guides immediately, and the original text starts a new turn as a plain user message`, async function () {
      this.timeout(RUNNING_SEND_NOW_TIMEOUT_MS);

      await prepareIncomingMessageCapability(mcs, "queue");
      const runId = Date.now();
      await startSlowRunningTurn(`E2E_RUNNING_SEND_NOW_HEAD_BASE_${runId}`);
      // You must wait for the current round to produce a text-only assistant; text from earlier rounds cannot be used as the anchor point for this preemption.
      await waitForV4AssistantMessageContaining("send-now-head-partial");

      const queuedMarker = `E2E_RUNNING_SEND_NOW_HEAD_${runId}`;
      await enqueueTextPrompt(queuedMarker);
      const queuedBeforeSendNow = await waitForQueueOrderContaining(
        [queuedMarker],
        "running send-now no text queue was formed before clicking the queue head",
      );
      expect(queuedBeforeSendNow[0]?.kind).toBe("text");

      const requestsBefore = await countUpstreamRequestsContaining(queuedMarker);
      const sentNowItem = await clickFirstQueueSendNow();
      expect(sentNowItem.id).toBe(queuedBeforeSendNow[0]?.id);
      expect(sentNowItem.content).toContain(queuedMarker);

      await waitForUpstreamRequestContaining(queuedMarker, 60000);
      await waitForV4UserMessageContaining(queuedMarker);
      await waitForV4ConversationState(
        (snapshot) => snapshot.queueCount === 0,
        "running send-now queue-head message was not consumed from the queue",
        45000,
      );
      expect(await countUpstreamRequestsContaining(queuedMarker)).toBeGreaterThan(requestsBefore);
      const evidence = await getUpstreamRequestEvidence({
        includes: [queuedMarker],
        excludes: ["Generate a concise title"],
      });
      // Send immediately is the user's new command: all under the MCS switch are normal user texts without mid-stream prompts.
      const wire = await assertPlainUserInput(evidence.at(-1)!.requestJson, {
        body: buildQueuedPrompt(queuedMarker),
        evidenceLabel: `send-now-head-${label}`,
      });
      expect(wire.messages[wire.index - 1]?.role).toBe("assistant");
      expect(wireText(wire.messages[wire.index - 1]?.content)).toContain("send-now-head-partial");
      const userRows = (await getV4Messages("user")).filter((message) =>
        message.text.includes(queuedMarker),
      );
      expect(userRows).toHaveLength(1);
      expect(
        await $(`[data-row-id="${userRows[0]!.id}"] [data-v4-user-input-bubble]`).getText(),
      ).toBe(buildQueuedPrompt(queuedMarker));
    });
  }

  it("Click non-queue leader queued text in running to boot immediately. It should be promoted and only the clicked message should be consumed.", async function () {
    this.timeout(RUNNING_SEND_NOW_TIMEOUT_MS);

    const runId = Date.now();
    await startSlowRunningTurn(`E2E_RUNNING_SEND_NOW_PROMOTE_BASE_${runId}`);

    const firstMarker = `E2E_RUNNING_SEND_NOW_PROMOTE_FIRST_${runId}`;
    const secondMarker = `E2E_RUNNING_SEND_NOW_PROMOTE_SECOND_${runId}`;
    await enqueueTextPrompt(firstMarker);
    await enqueueTextPrompt(secondMarker, { slow: true });

    const queuedBeforeSendNow = await waitForQueueOrderContaining(
      [firstMarker, secondMarker],
      "running send-now did not present two text items in FIFO order before clicking the non-head item",
    );
    expect(queuedBeforeSendNow.map((item) => item.kind)).toEqual(["text", "text"]);
    const remainingQueueItem = queuedBeforeSendNow[0]!;
    const selectedQueueItem = queuedBeforeSendNow[1]!;

    const firstRequestsBefore = await countUpstreamRequestsContaining(firstMarker);
    const secondRequestsBefore = await countUpstreamRequestsContaining(secondMarker);
    const sentNowItem = await clickQueueSendNow(selectedQueueItem.id);
    expect(sentNowItem.id).toBe(selectedQueueItem.id);
    expect(sentNowItem.content).toContain(secondMarker);

    await waitForUpstreamRequestContaining(secondMarker, 60000);
    await waitForV4UserMessageContaining(secondMarker);
    await waitForV4ConversationState(
      (snapshot) => snapshot.queueCount === 1,
      "running send-now wrong number of queue items remained after consuming the clicked non-head item",
      45000,
    );
    const queuedAfterSendNow = await waitForQueueCount(
      1,
      "running send-now queue did not contain only unclicked items after consuming the clicked non-head item",
    );
    expect(queuedAfterSendNow[0]?.id).toBe(remainingQueueItem.id);
    expect(queuedAfterSendNow[0]?.content).toContain(firstMarker);
    expect(queuedAfterSendNow[0]?.content).not.toContain(secondMarker);

    const selectedUserMessage = (await getV4Messages("user")).find((message) =>
      message.text.includes(secondMarker),
    );
    expect(selectedUserMessage).toBeDefined();
    // V4 timeline message id and runtime command queue id belong to different identity domains;
    // Whether the clicked item is retained is proven by the unique marker, user row and remaining queue items.
    await expectNoUpstreamRequestForTextWithin(firstMarker, 900);
    expect(await countUpstreamRequestsContaining(firstMarker)).toBe(firstRequestsBefore);
    expect(await countUpstreamRequestsContaining(secondMarker)).toBeGreaterThan(
      secondRequestsBefore,
    );
  });

  it("Click queued /goal in running to boot immediately. The goal should be consumed and updated according to goal semantics.", async function () {
    this.timeout(RUNNING_SEND_NOW_TIMEOUT_MS);

    const runId = Date.now();
    await startSlowRunningTurn(`E2E_RUNNING_SEND_NOW_GOAL_BASE_${runId}`);

    const goalMarker = `E2E_RUNNING_SEND_NOW_GOAL_${runId}`;
    await sendV4Prompt(goalPrompt(goalMarker));
    await waitForV4ComposerText(
      "",
      "Input was not cleared after sending the running send-now goal",
    );
    const queue = await waitForQueueOrderContaining(
      [goalMarker],
      "running send-now no goal queue was formed before clicking",
    );
    expect(queue[0]?.kind).toBe("goal");

    const sentNowItem = await clickFirstQueueSendNow();
    expect(sentNowItem.kind).toBe("goal");
    expect(sentNowItem.content).toContain(goalMarker);

    await browser.waitUntil(
      async () => {
        const [snapshot, goal] = await Promise.all([
          getV4ConversationState(),
          getV4GoalProjection(),
        ]);
        return (
          snapshot.queueCount === 0 &&
          goal?.objective?.includes(goalMarker) === true &&
          ["active", "verifying"].includes(goal.status ?? "")
        );
      },
      {
        timeout: 45000,
        timeoutMsg: "running send-now goal was not consumed as a goal intent and set as the target",
      },
    );
  });

  it("When running, click twice in succession to immediately boot and consume the clicked item only once, and keep the queue item that has not been clicked.", async function () {
    this.timeout(RUNNING_SEND_NOW_TIMEOUT_MS);

    const runId = Date.now();
    await startSlowRunningTurn(`E2E_RUNNING_SEND_NOW_DOUBLE_BASE_${runId}`);

    const firstMarker = `E2E_RUNNING_SEND_NOW_DOUBLE_FIRST_${runId}`;
    const secondMarker = `E2E_RUNNING_SEND_NOW_DOUBLE_SECOND_${runId}`;
    await enqueueTextPrompt(firstMarker);
    await enqueueTextPrompt(secondMarker, { slow: true });

    const queuedBeforeSendNow = await waitForQueueOrderContaining(
      [firstMarker, secondMarker],
      "running send-now did not form two text queue items before the double click",
    );
    const remainingQueueItem = queuedBeforeSendNow[0]!;
    const selectedQueueItem = queuedBeforeSendNow[1]!;
    const firstRequestsBefore = await countUpstreamRequestsContaining(firstMarker);
    const secondRequestsBefore = await countUpstreamRequestsContaining(secondMarker);

    await doubleClickQueueSendNow(selectedQueueItem.id);
    await waitForUpstreamRequestContaining(secondMarker, 60000);
    await waitForV4UserMessageContaining(secondMarker);
    await waitForV4ConversationState(
      (snapshot) => snapshot.queueCount === 1,
      "running send-now did not consume only the clicked item after the double click",
      45000,
    );

    // Reason for repair: Continuous clicks will generate two commandIds, but the CLI’s reservation for the queue item is
    // Execution right boundary; the second command must be rejected, stop/drain cannot be repeated or unclicked items can not be consumed incidentally.
    await expectNoUpstreamRequestForTextWithin(firstMarker, 900);
    const queuedAfterDoubleClick = await waitForQueueCount(
      1,
      "running send-now unclicked queue item did not remain in the queue after the double click",
    );
    expect(queuedAfterDoubleClick[0]?.id).toBe(remainingQueueItem.id);
    expect(queuedAfterDoubleClick[0]?.content).toContain(firstMarker);
    expect(await countUpstreamRequestsContaining(firstMarker)).toBe(firstRequestsBefore);
    expect(await countUpstreamRequestsContaining(secondMarker)).toBe(secondRequestsBefore + 1);
    const selectedUserMessages = (await getV4Messages("user")).filter((message) =>
      message.text.includes(secondMarker),
    );
    expect(selectedUserMessages).toHaveLength(1);
    const remainingUserMessages = (await getV4Messages("user")).filter((message) =>
      message.text.includes(firstMarker),
    );
    expect(remainingUserMessages).toHaveLength(0);
  });

  // Put it last: cold recovery will restart the window and will not affect the previous case.
  it("M07m: Click the queue item after Read to send it immediately. The clicked message starts a new round, and the working segment is not merged into the original round.", async function () {
    this.timeout(RUNNING_SEND_NOW_TIMEOUT_MS);

    // The layout of the work section has nothing to do with the source prompt capability, and the default queue interaction is used without changing capabilities (changing capabilities will restart the window).
    // The newly created draft globally is in independent cwd; cold recovery finds the session according to the default project, so first return to the draft of the default project.
    await prepareV4ConversationE2E();
    expect((await readSettings()).pixcodeInteractionBehavior).toBe("queue");
    await ensureReadonlyToolFixtureFile();
    const runId = Date.now();
    const markers: SendNowTimelineMarkers = {
      baseMarker: `E2E_RUNNING_SEND_NOW_SEGMENT_BASE_${runId}`,
      queuedMarker: `E2E_RUNNING_SEND_NOW_SEGMENT_ITEM_${runId}`,
      replyMarker: "send-now-segment-reply-ok",
    };
    await sendV4Prompt(`${markers.baseMarker}: Read the readonly fixture and keep working.`);
    await waitForUpstreamRequest(
      { includes: [markers.baseMarker, E2E_READONLY_TOOL_FILE_CONTENT] },
      "M07m no complete Read result before Send now",
      30000,
    );
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "M07m did not stay running after Read",
      15000,
    );

    await enqueueTextPrompt(markers.queuedMarker);
    const queuedBeforeSendNow = await waitForQueueOrderContaining(
      [markers.queuedMarker],
      "M07m no text queue was formed before clicking Send now",
    );
    const sentNowItem = await clickFirstQueueSendNow();
    expect(sentNowItem.id).toBe(queuedBeforeSendNow[0]?.id);

    // The wait must be shorter than the 60 s delay of the hold response: If the implementation waits for the original request to end naturally before starting a new round, a timeout will occur.
    await waitForV4AssistantMessageContaining(markers.replyMarker, 30_000);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state !== "streaming" && snapshot.queueCount === 0,
      "M07m session did not complete after the clicked item received its reply",
      45000,
    );
    // The original request is stopped: its reply neither enters a new round of requests nor appears in the timeline (interrupted-reply in the layout).
    const selectedRequests = await getUpstreamRequestEvidence({
      includes: [markers.queuedMarker],
      excludes: ["Generate a concise title"],
    });
    expect(selectedRequests).toHaveLength(1);
    expect(JSON.stringify(selectedRequests[0]!.requestJson)).not.toContain(
      SEND_NOW_SEGMENT_INTERRUPTED_REPLY,
    );
    const [heldRequest] = await getUpstreamRequestEvidence({
      includes: [markers.baseMarker, E2E_READONLY_TOOL_FILE_CONTENT],
      excludes: [markers.queuedMarker, "Generate a concise title"],
    });
    expect(heldRequest).toBeDefined();
    // The clicked message is the independent user text after tool_result: the content of the stopped request is retained as it is.
    // New requests are only appended at the end, already written caches can still be read. The token budget reminder is turned off by default, and there is no reminder in the request that will be moved with the new round.
    assertAppendOnly(heldRequest!.requestJson, selectedRequests[0]!.requestJson);
    await assertPlainUserInput(selectedRequests[0]!.requestJson, {
      body: buildQueuedPrompt(markers.queuedMarker),
      evidenceLabel: "send-now-segment",
    });
    // Sending immediately is equivalent to stopping the original round and then starting a new round: the clicked message has its own round and work segment.
    // Unlike guide, which opens a new segment in the original round.
    const expectedTurns = [
      ["base-user", "work-segment"],
      ["queued-user", "work-segment", "reply"],
    ];
    expect(await waitForSendNowTurnLayout(markers, expectedTurns)).toEqual(expectedTurns);

    const sessionId = (await getV4ConversationState()).taskId!;
    await browser.reloadSession();
    await waitForDefaultWorkspaceReady(60_000);
    await selectV4TaskById(sessionId);
    await waitForV4ConversationState(
      (state) => state.taskId === sessionId,
      "M07m cold restore did not return to the original session",
      30_000,
    );
    expect(await waitForSendNowTurnLayout(markers, expectedTurns)).toEqual(expectedTurns);
  });
});

/** M07m hold reply to stopped request (fixture `upstream-running-send-now-segment-hold`). */
const SEND_NOW_SEGMENT_INTERRUPTED_REPLY = "send-now-segment-should-be-interrupted";

interface SendNowTimelineMarkers {
  baseMarker: string;
  queuedMarker: string;
  replyMarker: string;
}

async function waitForSendNowTurnLayout(
  markers: SendNowTimelineMarkers,
  expectedTurns: string[][],
): Promise<string[][]> {
  let latest: string[][] = [];
  try {
    await browser.waitUntil(
      async () => {
        latest = await getSendNowTurnLayout(markers);
        return JSON.stringify(latest) === JSON.stringify(expectedTurns);
      },
      { timeout: 30000, timeoutMsg: "M07m turns and work segments were not rendered as expected" },
    );
  } catch (error) {
    throw new Error(
      `M07m turn layout is wrong; expected=${JSON.stringify(expectedTurns)}; latest=${JSON.stringify(latest)}`,
      { cause: error },
    );
  }
  return latest;
}

// Grouped by top-level rounds, return the order of user rows, work segments, and replies in each round.
function getSendNowTurnLayout(markers: SendNowTimelineMarkers): Promise<string[][]> {
  return browser.execute(
    (timelineTestId, historyTriggerPrefix, expectedMarkers) => {
      const normalizeText = (value: string) => value.replace(/\u00a0/g, " ").trim();
      const timeline = document.querySelector<HTMLElement>(`[data-testid="${timelineTestId}"]`);
      const turns = Array.from(
        timeline?.querySelectorAll<HTMLElement>("[data-turn-id]") ?? [],
      ).filter((turn) => !turn.parentElement?.closest("[data-turn-id]"));
      return turns
        .map((turn) =>
          Array.from(
            turn.querySelectorAll<HTMLElement>(
              `[data-row-id],[data-testid^="${historyTriggerPrefix}-"]`,
            ),
          )
            .map((element) => {
              const testIdValue = element.getAttribute("data-testid") ?? "";
              if (testIdValue.startsWith(`${historyTriggerPrefix}-`)) return "work-segment";
              const text = normalizeText(element.innerText);
              if (text.includes(expectedMarkers.baseMarker)) return "base-user";
              if (text.includes(expectedMarkers.queuedMarker)) return "queued-user";
              if (text.includes(expectedMarkers.replyMarker)) return "reply";
              // The reply to a stopped request is identified individually: once it is rendered, the layout must not be equal. Other unknown rows are not included in the layout.
              if (text.includes(expectedMarkers.interruptedReply)) return "interrupted-reply";
              return null;
            })
            .filter((item) => item !== null),
        )
        .filter((sequence) => sequence.length > 0);
    },
    TID_V4_TIMELINE,
    TID_CHAT_ASSISTANT_HISTORY_TRIGGER,
    { ...markers, interruptedReply: SEND_NOW_SEGMENT_INTERRUPTED_REPLY },
  );
}

function buildRunningPrompt(marker: string) {
  return `E2E_HOLD_STREAM ${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
}

function buildQueuedPrompt(marker: string, options: { slow?: boolean } = {}) {
  const prefix = options.slow ? "E2E_SLOW_STREAM " : "";
  return `${prefix}${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
}

function goalPrompt(marker: string) {
  return `/goal ${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
}

async function startSlowRunningTurn(marker: string) {
  await sendV4Prompt(buildRunningPrompt(marker));
  await waitForV4ComposerText(
    "",
    "Input was not cleared after sending the running send-now base message",
  );
  await waitForV4UserMessageContaining(marker);
  await waitForV4ConversationState(
    (snapshot) => snapshot.state === "streaming",
    "running send-now base message did not enter streaming",
    30000,
  );
}

async function enqueueTextPrompt(marker: string, options: { slow?: boolean } = {}) {
  await sendV4Prompt(buildQueuedPrompt(marker, options));
  await waitForV4ComposerText("", `running send-now queued text was not cleared: ${marker}`);
}

async function doubleClickQueueSendNow(promptId: string) {
  const clicked = await browser.execute(
    (buttonTestIds) => {
      const button = buttonTestIds
        .map((buttonTestId) =>
          document.querySelector<HTMLButtonElement>(`[data-testid="${buttonTestId}"]`),
        )
        .find((candidate) => candidate !== null);
      if (!button || button.disabled) {
        return false;
      }
      // Reason for recurrence: This case needs to cover the user clicking "immediately" twice in quick succession. The two clicks must be in the same round.
      // Emitted before the React state is refreshed to cover the idempotent boundary of repeated stop/drain.
      button.click();
      button.click();
      return true;
    },
    [`${TID_V4_QUEUE_ITEM_SEND_NOW}-${promptId}`, `${TID_CHAT_QUEUE_SEND_NOW_BUTTON}-${promptId}`],
  );
  expect(clicked).toBe(true);
}

async function stopIfBusy() {
  const snapshot = await getV4ConversationState().catch(() => null);
  if (snapshot?.state !== "streaming") {
    return;
  }
  await clickV4Stop().catch(() => undefined);
  await waitForV4ConversationState(
    (candidate) => candidate.state !== "streaming",
    "running send-now did not exit streaming during cleanup",
    30000,
  ).catch(() => undefined);
  await getQueueItems().catch(() => []);
}
