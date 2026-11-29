import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  assertUpstreamThoughtLevelCapture,
  waitForUpstreamNetworkRequestStarted,
} from "#e2e/helpers/upstream-capture";
import {
  UPSTREAM_MODEL,
  UPSTREAM_SECONDARY_MODEL,
  UPSTREAM_SECONDARY_THOUGHT_LEVEL,
  UPSTREAM_THOUGHT_LEVEL,
  ensureUpstreamModelForE2E,
  getUpstreamThoughtLevelLabels,
  getSelectedUpstreamModelLabel,
  getSelectedUpstreamThoughtLevelLabel,
  selectUpstreamModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";
import {
  E2E_REPLY_TOKEN,
  clickV4Stop,
  getV4ConversationState,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import {
  buildReadonlyToolPrompt,
  ensureReadonlyToolFixtureFile,
} from "#e2e/helpers/conversation-session-readonly-tool";
import { waitForV4MessageAction } from "#e2e/helpers/v4-message-actions";
import { waitForUpstreamRequestContaining } from "#e2e/helpers/conversation-session-network";
import { waitForQueueContaining, waitForQueueCount } from "#e2e/helpers/conversation-session-queue";

describe("Session area Goal Session/Model E2E", () => {
  afterEach(async () => {
    await stopIfStreaming();
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("queued goal retains the model and depth of thinking when queuing when consuming", async function () {
    this.timeout(190000);

    await prepareV4ConversationE2E();
    // Reason: Old aggregate helper implicitly created read-only files; V4 use case explicitly preserves tool execution prepend.
    await ensureReadonlyToolFixtureFile();
    await ensureUpstreamModelForE2E(UPSTREAM_SECONDARY_MODEL);
    await startNewV4Draft();

    const runId = Date.now();
    await selectUpstreamModelById(UPSTREAM_MODEL);
    await selectUpstreamThoughtLevelValue(UPSTREAM_THOUGHT_LEVEL);
    await expectToolbarConfig(UPSTREAM_MODEL, UPSTREAM_THOUGHT_LEVEL);

    const runningMarker = `E2E_MODEL_CONFIG_AUTO_DRAIN_RUNNING_GOAL_${runId}`;
    // Reason for fix: queued goal must be queued when it is still running in the first round; short reply will cause the automatic consumption trigger to get stuck at the terminal boundary.
    const runningPrompt = [
      `${runningMarker}: Respond directly in chat.`,
      "Do not use tools or run commands.",
      `Write 40 short numbered lines to keep this E2E turn running, then finish with "${E2E_REPLY_TOKEN}".`,
    ].join(" ");
    await sendV4Prompt(runningPrompt);
    await waitForV4UserMessageContaining(runningMarker);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "queued goal model base message did not enter streaming",
      30000,
    );

    const queuedGoalMarker = `E2E_GOAL_MODEL_QUEUE_LATEST_${runId}`;
    await sendV4Prompt(goalPrompt(queuedGoalMarker));
    await waitForQueueContaining(queuedGoalMarker);
    await waitForQueueCount(1);

    await selectUpstreamModelById(UPSTREAM_SECONDARY_MODEL);
    await selectUpstreamThoughtLevelValue(UPSTREAM_SECONDARY_THOUGHT_LEVEL);
    await expectToolbarConfig(UPSTREAM_SECONDARY_MODEL, UPSTREAM_SECONDARY_THOUGHT_LEVEL);

    // The first round is completed only after the queue and model selection are ready to avoid the speed of the model changing the order of use case actions.
    await releaseControlledReplay("goal-session-running");
    await waitForV4ConversationState(
      (snapshot) => snapshot.targetObjective?.includes(queuedGoalMarker) === true,
      "queued goal did not enter the running state",
      30000,
    );
    await waitForV4AssistantMessageContaining("E2E_GOAL_MODEL_QUEUED_RUNNING");
    const goalRecord = await waitForUpstreamNetworkRequestStarted(queuedGoalMarker);
    // The controlled flow has displayed the text but has not yet ended, and the final statusCode of the capture is still empty at this time.
    // The Queue's full Submission is fixed on enqueuing, and Composer chooses not to overwrite it afterwards.
    expect(goalRecord.method).toBe("POST");
    expect(goalRecord.replay?.fixtureId).toBe("goal-session-queued");
    expect(goalRecord.requestJson).toMatchObject({ model: UPSTREAM_MODEL });
    assertUpstreamThoughtLevelCapture(goalRecord, UPSTREAM_THOUGHT_LEVEL);
    await waitForV4ConversationState(
      (snapshot) => snapshot.targetObjective?.includes(queuedGoalMarker) === true,
      "Queued goal did not set a target after being consumed",
      30000,
    );
  });

  it("Goal running and queued goal do not change status when switching sessions.", async function () {
    this.timeout(190000);

    await prepareV4ConversationE2E({ resetDraftBeforeProvider: true });
    await ensureReadonlyToolFixtureFile();

    const runId = Date.now();
    await selectUpstreamModelById(UPSTREAM_MODEL);
    await selectUpstreamThoughtLevelValue(UPSTREAM_THOUGHT_LEVEL);
    await expectToolbarConfig(UPSTREAM_MODEL, UPSTREAM_THOUGHT_LEVEL);

    const seedPrompt = buildReadonlyToolPrompt(`E2E_GOAL_SESSION_SEED_${runId}`);
    await sendV4Prompt(seedPrompt);
    await waitForUpstreamRequestContaining(`E2E_GOAL_SESSION_SEED_${runId}`);
    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    const sessionAIdle = await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && Boolean(snapshot.taskId),
      "goal session seed did not complete",
      90000,
    );
    const sessionA = sessionAIdle.taskId;
    if (!sessionA) {
      throw new Error("goal session seed is missing taskId");
    }

    const activeGoalMarker = `E2E_GOAL_SESSION_ACTIVE_${runId}`;
    await sendV4Prompt(goalPrompt(activeGoalMarker));
    await waitForUpstreamRequestContaining(activeGoalMarker);
    await waitForV4ConversationState(
      (snapshot) =>
        snapshot.taskId === sessionA &&
        snapshot.state === "streaming" &&
        snapshot.targetObjective?.includes(activeGoalMarker) === true,
      "Session A goal did not enter running",
      30000,
    );
    // E06 allows forking from earlier stable assistants without disabling historical operations for the current Goal run.
    const forkButton = await waitForV4MessageAction("assistant", "fork", E2E_REPLY_TOKEN);
    expect(forkButton.exists).toBe(true);
    expect(forkButton.ariaDisabled || forkButton.disabled).toBe(false);

    const queuedGoalMarker = `E2E_GOAL_SESSION_QUEUED_${runId}`;
    await sendV4Prompt(goalPrompt(queuedGoalMarker));
    let queue = await waitForQueueCount(1);
    expect(queue[0]?.kind).toBe("goal");
    expect(queue[0]?.content).toContain(queuedGoalMarker);

    await startNewV4Draft();
    await waitForV4ConversationState(
      (snapshot) =>
        snapshot.taskId !== sessionA &&
        snapshot.queueCount === 0 &&
        snapshot.targetObjective === null &&
        snapshot.targetStatus === null,
      "A new session must not inherit session A goal or queue",
      30000,
    );
    // Reason for repair: This case only verifies that goal/queue does not leak across sessions.
    // Which set of models/thinking depth the new draft inherits is covered by I03 of model-config and cannot be bound to the configuration of the previous running session A.
    const draftSnapshot = await getV4ConversationState();
    expect(draftSnapshot.targetObjective).toBeNull();
    expect(draftSnapshot.queueCount).toBe(0);

    await selectV4TaskById(sessionA);
    await waitForV4ConversationState(
      (snapshot) =>
        snapshot.taskId === sessionA &&
        snapshot.targetObjective?.includes(activeGoalMarker) === true &&
        snapshot.queueCount === 1,
      "Session A goal and queued goal were not restored after switching back",
      30000,
    );
    queue = await waitForQueueCount(1);
    expect(queue[0]?.kind).toBe("goal");
    expect(queue[0]?.content).toContain(queuedGoalMarker);
  });
});

function goalPrompt(marker: string) {
  return `/goal ${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
}

async function expectToolbarConfig(model: string, thoughtLevel: string) {
  const modelLabel = await getSelectedUpstreamModelLabel();
  const acceptedModelValues = [`e2e-upstream/${model}`, `custom:e2e-upstream:${model}`, model];
  if (modelLabel.currentValue) {
    expect(acceptedModelValues).toContain(modelLabel.currentValue);
  } else {
    expect(Object.values(modelLabel).join("\n")).toContain(model);
  }

  const thoughtLabel = await getSelectedUpstreamThoughtLevelLabel();
  const labelCandidates = Object.values(thoughtLabel)
    .map((value) => value.replace(/\s+/g, " ").trim().toLowerCase())
    .filter(Boolean);
  const expectedLabels = [thoughtLevel, ...getUpstreamThoughtLevelLabels(thoughtLevel)].map(
    (label) => label.replace(/\s+/g, " ").trim().toLowerCase(),
  );
  const matchedThoughtLevel = labelCandidates.some((label) => expectedLabels.includes(label));
  if (!matchedThoughtLevel) {
    throw new Error(
      `Thinking depth did not match exactly ${thoughtLevel}: ${JSON.stringify({
        expectedLabels,
        thoughtLabel,
      })}`,
    );
  }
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
