import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  assertUpstreamRequestCapture,
  assertUpstreamThoughtLevelCapture,
  waitForUpstreamNetworkCapture,
} from "#e2e/helpers/upstream-capture";
import {
  UPSTREAM_MODEL,
  UPSTREAM_SECONDARY_MODEL,
  UPSTREAM_SECONDARY_THOUGHT_LEVEL,
  UPSTREAM_THOUGHT_LEVEL,
  ensureUpstreamModelForE2E,
  selectUpstreamModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";
import {
  E2E_REPLY_TOKEN,
  clickV4Stop,
  getV4ConversationState,
  prepareV4ConversationE2E,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4ConversationState,
  waitForV4ComposerText,
} from "#e2e/helpers/v4-conversation";
import {
  clickFirstQueueSendNow,
  waitForQueueContaining,
  waitForQueueCount,
} from "#e2e/helpers/conversation-session-queue";
import {
  expectNoUpstreamRequestForTextWithin,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";

const MODEL_SWITCH_QUEUE_TIMEOUT_MS = 180000;

describe("Session area model switching Queue E2E", () => {
  before(async function () {
    this.timeout(MODEL_SWITCH_QUEUE_TIMEOUT_MS);

    await prepareV4ConversationE2E();
    await ensureUpstreamModelForE2E(UPSTREAM_SECONDARY_MODEL);
  });

  beforeEach(async function () {
    this.timeout(MODEL_SWITCH_QUEUE_TIMEOUT_MS);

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

  it("After the stop, the held queue is cut and the model is sent immediately, retaining the primary configuration during submission.", async function () {
    this.timeout(MODEL_SWITCH_QUEUE_TIMEOUT_MS);

    const runId = Date.now();
    const runningMarker = `E2E_MODEL_SWITCH_HELD_RUNNING_${runId}`;
    const heldMarker = `E2E_MODEL_SWITCH_HELD_SEND_NOW_${runId}`;
    const runningPrompt = `E2E_SLOW_STREAM ${runningMarker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(runningPrompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the held first model switch send",
    );
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "held first model switch turn did not enter streaming",
      30000,
    );
    // Reason for fix: Title generation will also briefly enter streaming; must wait for the real main request
    // Send the queued prompt after entering the provider, otherwise the queued marker will be merged into the first round of requests.
    await waitForUpstreamRequest(
      { excludes: [heldMarker], includes: [runningMarker] },
      "held first model switch main request did not reach upstream capture",
      30000,
    );

    const heldPrompt = `${heldMarker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(heldPrompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the held queued text was sent",
    );
    await waitForQueueContaining(heldMarker);
    const queuedItems = await waitForQueueCount(1);
    expect(queuedItems[0]?.kind).toBe("text");
    expect(queuedItems[0]?.content).toContain(heldMarker);

    await clickV4Stop();
    await waitForV4ConversationState(
      (snapshot) => snapshot.state !== "streaming" && snapshot.queueCount === 1,
      "did not exit streaming and retain the held queue after stop",
      30000,
    );
    await expectNoUpstreamRequestForTextWithin(heldMarker, 900);

    await selectUpstreamModelById(UPSTREAM_SECONDARY_MODEL);
    await selectUpstreamThoughtLevelValue(UPSTREAM_SECONDARY_THOUGHT_LEVEL);

    const sentNowItem = await clickFirstQueueSendNow();
    expect(sentNowItem.content).toContain(heldMarker);

    const sendNowRecord = await waitForUpstreamNetworkCapture(heldMarker);
    // User confirmation: Send immediately only promotes the original Submission and cannot re-read Composer's model selection.
    assertUpstreamRequestCapture(sendNowRecord, {
      expectedText: heldMarker,
      model: UPSTREAM_MODEL,
    });
    assertUpstreamThoughtLevelCapture(sendNowRecord, UPSTREAM_THOUGHT_LEVEL);
  });

  it("During running, queued text consumes the forward cutting model, and auto drain retains the primary configuration when submitting.", async function () {
    this.timeout(MODEL_SWITCH_QUEUE_TIMEOUT_MS);

    const runId = Date.now();
    const runningMarker = `E2E_MODEL_SWITCH_QUEUE_RUNNING_${runId}`;
    const queuedMarker = `E2E_MODEL_SWITCH_QUEUE_AUTO_DRAIN_${runId}`;
    const runningPrompt = `E2E_SLOW_STREAM ${runningMarker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(runningPrompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the queue first model switch send",
    );
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "queue first model switch turn did not enter streaming",
      30000,
    );
    await waitForUpstreamRequest(
      { excludes: [queuedMarker], includes: [runningMarker] },
      "queue first model switch main request did not reach upstream capture",
      30000,
    );

    const queuedPrompt = `${queuedMarker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(queuedPrompt);
    await waitForV4ComposerText(
      "",
      "composer input was not cleared after the queued text was sent",
    );
    await waitForQueueContaining(queuedMarker);
    const queue = await waitForQueueCount(1);
    expect(queue[0]?.kind).toBe("text");
    expect(queue[0]?.content).toContain(queuedMarker);

    await selectUpstreamModelById(UPSTREAM_SECONDARY_MODEL);
    await selectUpstreamThoughtLevelValue(UPSTREAM_SECONDARY_THOUGHT_LEVEL);

    // N02 no context guard; release the mainstream after the model selection is completed, and fix the real auto-drain boundary.
    await releaseControlledReplay("upstream-model-switch-queue-running-slow");
    await waitForV4ConversationState(
      (snapshot) => snapshot.queueCount === 0,
      "queued text did not start auto drain after switching to secondary",
      120000,
    );
    const queuedRecord = await waitForUpstreamNetworkCapture(queuedMarker);
    // N02: The consumer cannot read back the latest Composer selection and must keep the configuration frozen at the time of submission.
    assertUpstreamRequestCapture(queuedRecord, {
      expectedText: queuedMarker,
      model: UPSTREAM_MODEL,
    });
    assertUpstreamThoughtLevelCapture(queuedRecord, UPSTREAM_THOUGHT_LEVEL);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "queued text was not auto drained to completion after switching to secondary",
      90000,
    );
  });
});

async function stopIfBusy() {
  const snapshot = await getV4ConversationState().catch(() => null);
  if (snapshot?.state !== "streaming") {
    return;
  }
  await clickV4Stop().catch(() => undefined);
  await waitForV4ConversationState(
    (candidate) => candidate.state !== "streaming",
    "did not exit streaming after the afterEach stop",
    30000,
  ).catch(() => undefined);
}
