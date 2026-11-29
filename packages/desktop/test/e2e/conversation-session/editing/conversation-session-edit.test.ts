import { clearAppData } from "#e2e/helpers/desktop-app";
import { waitForUpstreamNetworkCapture } from "#e2e/helpers/upstream-capture";
import {
  E2E_REPLY_TOKEN,
  assertVisibleV4UserMessagesNotContaining,
  clickV4Stop,
  clickV4QueueItemSendNow,
  prepareV4ConversationE2E,
  sendV4Prompt,
  startNewV4Draft,
  setV4ComposerText,
  clickV4Send,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4ComposerText,
  waitForV4UserMessageContaining,
  waitForLatestV4CommandAck,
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
import { editV4UserMessageContaining as editUserMessageContaining } from "#e2e/helpers/v4-message-actions";
import { getV4MessageAction, waitForV4MessageAction } from "#e2e/helpers/v4-message-actions";
import {
  getQueueItems,
  waitForQueueContaining,
  waitForQueueCount,
} from "#e2e/helpers/conversation-session-queue";
import { waitForCompactMarkerStatus } from "#e2e/helpers/conversation-session-compact";
import { waitForToastContaining } from "#e2e/helpers/conversation-session-toast";

const COMPACT_REQUEST_SENTINEL = "CRITICAL: Respond with TEXT ONLY";
const COMPACT_DUPLICATE_BLOCKED_TOAST_TEXTS = [
  "A compaction is already running or queued.",
  // The Chinese copy below matches the zh-CN locale resource.
  "已有压缩任务正在运行或排队。",
];
const EDIT_INTERRUPTED_SOURCE_REPLY_PREFIX = "deep";
const EDIT_INTERRUPTED_RERUN_REPLY_TOKEN = "upstream-e2e-edit-rerun-ok";

describe("Session area Edit User Query E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("user query edit should be re-run immediately; the queue will be retained when the held queue exists, and running latest edit can be preempted", async function () {
    this.timeout(220000);

    await prepareV4ConversationE2E();
    // Reason: Old aggregate helper implicitly created read-only files; V4 use case explicitly preserves tool execution prepend.
    await ensureReadonlyToolFixtureFile();

    const runId = Date.now();
    const originalPrompt = `E2E_EDIT_ORIGINAL_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(originalPrompt);
    await waitForUpstreamNetworkCapture(`E2E_EDIT_ORIGINAL_${runId}`);
    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "Pre-edit first turn did not complete",
      90000,
    );

    expect((await getV4MessageAction("assistant", "edit", E2E_REPLY_TOKEN))?.exists).not.toBe(true);

    const editedPrompt = buildReadonlyToolPrompt(`E2E_EDIT_RERUN_${runId}`);
    await editUserMessageContaining(`E2E_EDIT_ORIGINAL_${runId}`, editedPrompt);
    // It has been reproduced that there is no model request after resync after a single click; ACK is recorded, and command rejection cannot be attributed to lack of model response.
    const editAck = await waitForLatestV4CommandAck("editUserQuery");
    if (editAck.status !== "accepted") {
      throw new Error(`First edit submission was not accepted: ${JSON.stringify(editAck)}`);
    }
    await waitForV4ComposerText("", "Input was not cleared after the edit submission");
    await waitForUpstreamNetworkCapture(`E2E_EDIT_RERUN_${runId}`);
    await waitForV4UserMessageContaining(`E2E_EDIT_RERUN_${runId}`);
    await assertVisibleV4UserMessagesNotContaining(`E2E_EDIT_ORIGINAL_${runId}`);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "Session did not return to idle after the edit rerun completed",
      90000,
    );

    await startNewV4Draft();

    const slowPrompt = `E2E_SLOW_STREAM E2E_EDIT_HELD_RUNNING_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(slowPrompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after the first send in the held-queue scenario",
    );
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "First turn of the held-queue scenario did not enter streaming",
      30000,
    );

    const heldPrompt = `E2E_EDIT_HELD_QUEUE_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(heldPrompt);
    await waitForQueueContaining(`E2E_EDIT_HELD_QUEUE_${runId}`);
    const heldQueue = await waitForQueueCount(1);
    const heldQueueItemId = heldQueue[0]?.id;
    expect(heldQueueItemId).toBeTruthy();

    await clickV4Stop();
    await waitForV4ConversationState(
      (snapshot) => snapshot.state !== "streaming" && snapshot.queueCount === 1,
      "Held queue was not retained after stop",
      30000,
    );
    await expectNoUpstreamRequestForTextWithin(`E2E_EDIT_HELD_QUEUE_${runId}`, 900);

    // Reason for repair: edit rerun must accurately hit the case-local controlled stream;
    // Otherwise, it will fall back to the legacy 90.2s slow stream and wait for the boundary to be falsely reported as a product bug in 90s.
    const heldEditPrompt = `E2E_SLOW_STREAM E2E_EDIT_HELD_RERUN_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await editUserMessageContaining(`E2E_EDIT_HELD_RUNNING_${runId}`, heldEditPrompt);
    await waitForUpstreamRequestContaining(`E2E_EDIT_HELD_RERUN_${runId}`);
    await waitForV4UserMessageContaining(`E2E_EDIT_HELD_RERUN_${runId}`);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming" && snapshot.queueCount === 1,
      "With a held queue present, edit did not rerun immediately while keeping the queue",
      30000,
    );
    expect((await getQueueItems())[0]?.id).toBe(heldQueueItemId);

    await waitForV4MessageAction("user", "edit", `E2E_EDIT_HELD_RERUN_${runId}`);

    const followupPrompt = `E2E_EDIT_RUNNING_FOLLOWUP_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(followupPrompt);
    await waitForQueueContaining(`E2E_EDIT_RUNNING_FOLLOWUP_${runId}`);
    await waitForQueueCount(2);

    const goalPrompt = `/goal E2E_EDIT_RUNNING_GOAL_${runId}`;
    await sendV4Prompt(goalPrompt);
    await waitForQueueContaining(`E2E_EDIT_RUNNING_GOAL_${runId}`);
    let queue = await waitForQueueCount(3);
    expect(queue.map((item) => item.kind)).toEqual(["text", "text", "goal"]);
    await expectNoUpstreamRequestForTextWithin(`E2E_EDIT_RUNNING_GOAL_${runId}`, 800);

    await waitForV4ConversationState(
      (snapshot) => snapshot.state !== "streaming" && snapshot.queueCount === 3,
      "The 3 queue items were not stably retained after the edit rerun completed",
      90000,
    );

    const compactRequestsBefore = await countUpstreamRequestsContaining(COMPACT_REQUEST_SENTINEL);
    await sendV4Prompt("/compact");
    await waitForV4ComposerText(
      "",
      "Input was not cleared after sending manual compact under the held queue",
    );
    // Pausing the queue does not automatically perform maintenance commands; items from the compact queue are explicitly sent immediately, retaining the original three items.
    const compactQueue = await waitForQueueCount(4);
    expect(compactQueue[3]?.kind).toBe("compact");
    await clickV4QueueItemSendNow(compactQueue[3]!.id);
    const startedMarker = await waitForCompactMarkerStatus("started", "manual");
    expect(startedMarker.inputId).toBeTruthy();
    await browser.waitUntil(
      async () =>
        (await countUpstreamRequestsContaining(COMPACT_REQUEST_SENTINEL)) ===
        compactRequestsBefore + 1,
      {
        timeout: 10000,
        timeoutMsg: "No manual compact request was captured under the held queue",
      },
    );
    queue = await waitForQueueCount(3);
    expect(queue.map((item) => item.kind)).toEqual(["text", "text", "goal"]);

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
    queue = await waitForQueueCount(3);
    expect(queue.map((item) => item.kind)).toEqual(["text", "text", "goal"]);
    await assertVisibleV4UserMessagesNotContaining("/compact");

    const completedMarker = await waitForCompactMarkerStatus(
      "completed",
      "manual",
      startedMarker.inputId,
    );
    expect(completedMarker.inputId).toBe(startedMarker.inputId);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state !== "streaming" && snapshot.queueCount === 3,
      "After manual compact completed under the held queue, the queue was not retained",
      90000,
    );
  });

  it("Interrupting model answer after edit has sent user query and resubmit should not trigger turnIndex parsing error", async function () {
    this.timeout(160000);

    await prepareV4ConversationE2E();
    await ensureReadonlyToolFixtureFile();

    const runId = Date.now();
    const sourceMarker = `E2E_EDIT_INTERRUPTED_RESUBMIT_SOURCE_${runId}`;
    const rerunMarker = `E2E_EDIT_INTERRUPTED_RESUBMIT_RERUN_${runId}`;
    const rerunReplyToken = EDIT_INTERRUPTED_RERUN_REPLY_TOKEN;
    const sourcePrompt = `E2E_SLOW_STREAM ${sourceMarker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(sourcePrompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after sending the interrupted resubmit source prompt",
    );
    const runningSnapshot = await waitForV4ConversationState(
      (snapshot) =>
        snapshot.state === "streaming" && Boolean(snapshot.sessionId || snapshot.taskId),
      "Interrupted resubmit source prompt did not enter streaming",
      30000,
    );
    const taskId = runningSnapshot.sessionId || runningSnapshot.taskId;
    if (!taskId) {
      throw new Error("Interrupted resubmit source prompt is missing taskId/sessionId");
    }

    // Reason for fix: The default replay will trigger the stream when it stops before the first assistant delta.
    // recovery; the real capture may miss the stop button after waiting for complete recovery, so wait for the first delta and interrupt immediately.
    await waitForV4AssistantMessageContaining(EDIT_INTERRUPTED_SOURCE_REPLY_PREFIX);
    await clickV4Stop();
    await waitForV4UserMessageContaining(sourceMarker);
    await waitForV4ConversationState(
      (snapshot) =>
        (snapshot.sessionId || snapshot.taskId) === taskId &&
        snapshot.state !== "streaming" &&
        snapshot.queueCount === 0,
      "After the interrupted resubmit stop, the session did not enter the editable completed(interrupted) state",
      30000,
    );

    // Reason for repair: In the interrupted edit scenario, different replies need to be used to distinguish the old assistant from the rerun results after edit.
    // Otherwise, when you see the same token on the UI, you cannot determine whether the new query was actually executed.
    const editedPrompt = `${rerunMarker}: Reply with exactly "${rerunReplyToken}" and no other text.`;
    await editUserMessageContaining(sourceMarker, editedPrompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after the interrupted resubmit edit submission",
    );
    await waitForUpstreamRequestContaining(rerunMarker);
    await waitForV4UserMessageContaining(rerunMarker);
    await assertVisibleV4UserMessagesNotContaining(sourceMarker);
    await waitForV4AssistantMessageContaining(rerunReplyToken);
    await waitForV4ConversationState(
      (snapshot) =>
        (snapshot.sessionId || snapshot.taskId) === taskId &&
        snapshot.state === "idle" &&
        snapshot.queueCount === 0,
      "Did not return to idle after the interrupted resubmit edit rerun",
      90000,
    );
  });
});
