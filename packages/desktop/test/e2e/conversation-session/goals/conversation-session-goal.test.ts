import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  E2E_REPLY_TOKEN,
  assertVisibleV4UserMessagesNotContaining,
  clickV4Stop,
  getV4ConversationState,
  prepareV4ConversationE2E,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4ConversationState,
  waitForV4ComposerText,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import {
  countUpstreamRequestsContaining,
  expectNoUpstreamRequestForTextWithin,
} from "#e2e/helpers/conversation-session-network";
import { waitForQueueContaining, waitForQueueCount } from "#e2e/helpers/conversation-session-queue";

describe("Conversation area Goal E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Completed /goal settings and updates; running to join the queue, held to keep the queue for sending after explicit selection", async function () {
    this.timeout(180000);

    await prepareV4ConversationE2E();

    const runId = Date.now();
    const firstGoalObjective = `E2E_GOAL_SET_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    const firstGoal = `/goal ${firstGoalObjective}`;
    await sendV4Prompt(firstGoal);
    await waitForV4ComposerText("", "Input was not cleared after sending the first /goal");
    await waitForV4UserMessageContaining(firstGoalObjective);
    await waitForV4ConversationState(
      (snapshot) =>
        snapshot.queueCount === 0 &&
        snapshot.targetStatus === "active" &&
        snapshot.targetObjective?.includes(`E2E_GOAL_SET_${runId}`) === true,
      "First /goal did not set an active target",
      90000,
    );
    const firstGoalStreaming = await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "After setting the first /goal, the session did not enter goal verification/continuation",
      30000,
    );
    expect(firstGoalStreaming.targetStatus).toBe("active");
    expect(firstGoalStreaming.targetStatus).not.toBe("validating");
    await expectNoGoalValidatingLockForWindow(firstGoalStreaming);
    await assertVisibleV4UserMessagesNotContaining("goal-continuation");
    await assertVisibleV4UserMessagesNotContaining("Current session goal state");
    const firstGoalCompletedSnapshot = await waitForV4ConversationState(
      (snapshot) =>
        snapshot.state !== "streaming" &&
        snapshot.activeInputId === null &&
        !snapshot.stopRequested &&
        snapshot.queueCount === 0 &&
        snapshot.targetObjective?.includes(`E2E_GOAL_SET_${runId}`) === true &&
        isCompletedTargetStatus(snapshot.targetStatus),
      // Reason for repair: GL/H02 verify that there is a goal under completed and then update it; the old case passes stop
      // Create an idle state, but the runtime activeInputId will be retained temporarily after stop, and the next /goal can easily be regarded as a queue.
      "First /goal did not reach the completed state naturally through the verifier",
      60000,
    );
    if (!firstGoalCompletedSnapshot.taskId) {
      throw new Error("No usable taskId after the first /goal completed");
    }
    // V4's target and execution state come from the conversation projection; the legacy task meta no longer synchronizes these fields.
    // The above activeInputId/queue/verified joint condition is the completion barrier for the next submission.

    const updatedGoalObjective = `E2E_GOAL_UPDATE_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    const updatedGoal = `/goal ${updatedGoalObjective}`;
    await sendV4Prompt(updatedGoal);
    await waitForV4ComposerText("", "Input was not cleared after sending the updated /goal");
    await waitForV4UserMessageContaining(updatedGoalObjective);
    await waitForV4ConversationState(
      (snapshot) =>
        snapshot.queueCount === 0 &&
        snapshot.targetStatus === "active" &&
        snapshot.targetObjective?.includes(`E2E_GOAL_UPDATE_${runId}`) === true,
      "Updated /goal did not replace the active target",
      90000,
    );
    const updatedGoalStreaming = await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "After the updated /goal, the session did not enter goal verification/continuation",
      30000,
    );
    expect(updatedGoalStreaming.targetStatus).toBe("active");
    expect(updatedGoalStreaming.targetStatus).not.toBe("validating");
    await expectNoGoalValidatingLockForWindow(updatedGoalStreaming);
    await waitForV4ConversationState(
      (snapshot) =>
        snapshot.state !== "streaming" &&
        !snapshot.stopRequested &&
        snapshot.queueCount === 0 &&
        snapshot.targetObjective?.includes(`E2E_GOAL_UPDATE_${runId}`) === true &&
        isCompletedTargetStatus(snapshot.targetStatus),
      "Updated /goal did not reach the completed state naturally through the verifier",
      60000,
    );

    await startNewV4Draft();
    await waitForV4ConversationState(
      (snapshot) => snapshot.taskId === null && snapshot.queueCount === 0,
      "Did not enter an empty-session draft after creating a new task",
      15000,
    );

    const slowPrompt = `E2E_SLOW_STREAM E2E_GOAL_RUNNING_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(slowPrompt);
    await waitForV4ComposerText(
      "",
      "Sending a plain message with a goal set did not clear the input",
    );
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "Plain message did not enter streaming after a goal was set",
      30000,
    );

    const runningGoal = `/goal E2E_GOAL_RUNNING_QUEUE_${runId}`;
    await sendV4Prompt(runningGoal);
    await waitForQueueContaining(`E2E_GOAL_RUNNING_QUEUE_${runId}`);
    let queue = await waitForQueueCount(1);
    expect(queue[0]?.kind).toBe("goal");
    await expectNoUpstreamRequestForTextWithin(`E2E_GOAL_RUNNING_QUEUE_${runId}`, 900);

    await clickV4Stop();
    await waitForV4ConversationState(
      (snapshot) => snapshot.state !== "streaming" && snapshot.queueCount === 1,
      "The /goal queue added during running was not retained after stop",
      30000,
    );

    const heldGoal = `/goal E2E_GOAL_HELD_QUEUE_${runId}`;
    const heldRequestsBefore = await countUpstreamRequestsContaining(
      `E2E_GOAL_HELD_QUEUE_${runId}`,
    );
    await sendV4Prompt(heldGoal);
    // The held input has been changed to an explicit selection by protocol; the old use case ignored the confirmation box and mistook the correct access for not being enqueued.
    const keepQueueSend = await $('[data-testid="v4-composer-keep-queue-send"]');
    await keepQueueSend.waitForClickable();
    queue = await waitForQueueCount(1);
    expect(queue[0]?.content).toContain(`E2E_GOAL_RUNNING_QUEUE_${runId}`);
    await expectNoUpstreamRequestForTextWithin(`E2E_GOAL_HELD_QUEUE_${runId}`, 900);
    expect(await countUpstreamRequestsContaining(`E2E_GOAL_HELD_QUEUE_${runId}`)).toBe(
      heldRequestsBefore,
    );
    await keepQueueSend.click();
    await waitForV4ComposerText(
      "",
      "Input was not cleared after sending a goal while keeping the queue",
    );
    await waitForV4ConversationState(
      (snapshot) =>
        snapshot.targetObjective?.includes(`E2E_GOAL_HELD_QUEUE_${runId}`) === true &&
        snapshot.targetStatus === "verified" &&
        snapshot.activeInputId === null &&
        snapshot.queueCount === 1,
      "The new goal sent while keeping the queue did not complete, or the original queue changed",
      60000,
    );
    expect((await waitForQueueCount(1))[0]?.content).toContain(`E2E_GOAL_RUNNING_QUEUE_${runId}`);
  });
});

function isCompletedTargetStatus(status: string | null) {
  return status === "verified";
}

async function expectNoGoalValidatingLockForWindow(
  initialSnapshot: Awaited<ReturnType<typeof getV4ConversationState>>,
  durationMs = 800,
) {
  const deadline = Date.now() + durationMs;
  let sawStreaming = initialSnapshot.state === "streaming";
  let sawActiveTarget = initialSnapshot.targetStatus === "active";
  const statuses: Array<{ state: string | null; targetStatus: string | null }> = [
    {
      state: initialSnapshot.state,
      targetStatus: initialSnapshot.targetStatus,
    },
  ];

  while (Date.now() < deadline) {
    const snapshot = await getV4ConversationState();
    statuses.push({
      state: snapshot.state,
      targetStatus: snapshot.targetStatus,
    });
    sawStreaming ||= snapshot.state === "streaming";
    sawActiveTarget ||= snapshot.targetStatus === "active";
    expect(snapshot.targetStatus).not.toBe("validating");
    await browser.pause(100);
  }

  expect({ sawActiveTarget, sawStreaming, statuses }).toEqual(
    expect.objectContaining({
      sawActiveTarget: true,
      sawStreaming: true,
    }),
  );
}
