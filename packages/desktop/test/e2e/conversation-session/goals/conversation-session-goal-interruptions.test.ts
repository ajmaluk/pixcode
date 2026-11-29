import { clearAppData } from "#e2e/helpers/desktop-app";
import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import {
  E2E_REPLY_TOKEN,
  clickV4Stop,
  prepareV4ConversationE2E,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4ComposerText,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import {
  getUpstreamRequestRecordCount,
  waitForUpstreamRequest,
  waitForUpstreamRequestContaining,
} from "#e2e/helpers/conversation-session-network";
import { waitForCompactMarkerStatus } from "#e2e/helpers/conversation-session-compact";

const COMPACT_REQUEST_SENTINEL = "CRITICAL: Respond with TEXT ONLY";
const GOAL_INTERRUPTIONS_TIMEOUT_MS = 180000;

describe("Conversation Area Goal Interruptions E2E", () => {
  afterEach(async () => {
    await stopIfBusy();
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("After goal verifier is running stop, normal text should start the next round immediately", async function () {
    this.timeout(GOAL_INTERRUPTIONS_TIMEOUT_MS);

    await prepareV4ConversationE2E();
    await startNewV4Draft();

    const runId = Date.now();
    const goalMarker = `E2E_GOAL_VERIFIER_STOP_${runId}`;
    const nextMarker = `E2E_GOAL_VERIFIER_STOP_NEXT_${runId}`;
    const requestCountBefore = await getUpstreamRequestRecordCount();

    await sendV4Prompt(
      `/goal ${goalMarker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`,
    );
    await waitForV4ComposerText(
      "",
      "Input was not cleared after sending /goal in the goal verifier stop case",
    );
    await waitForV4UserMessageContaining(goalMarker);
    await waitForUpstreamRequest(
      {
        includes: [goalMarker, "Verify whether the active session goal"],
        excludes: [nextMarker],
      },
      "goal verifier stop did not enter the verifier request",
      90000,
      { afterIndex: requestCountBefore },
    );

    // V4's Stop control and queue/target projections are the current status sources; the old runtimeStatus is no longer written to.
    await clickV4Stop();
    await waitForV4ConversationState(
      (snapshot) =>
        snapshot.state !== "streaming" &&
        snapshot.queueCount === 0 &&
        snapshot.targetStatus === "paused",
      "goal verifier stop did not finish in completed/paused",
      30000,
    );

    await sendV4Prompt(`${nextMarker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`);
    await waitForV4ComposerText(
      "",
      "The next send after goal verifier stop did not clear the input",
    );
    await waitForUpstreamRequestContaining(nextMarker, 30000);
    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "The next turn after goal verifier stop did not complete and keep queue=0",
      90000,
    );
  });

  it("After goal verifier is stopped during operation, you can compact and continue to send normal text.", async function () {
    this.timeout(GOAL_INTERRUPTIONS_TIMEOUT_MS);

    await prepareV4ConversationE2E();
    await startNewV4Draft();

    const runId = Date.now();
    const goalMarker = `E2E_GOAL_VERIFIER_COMPACT_${runId}`;
    const nextMarker = `E2E_GOAL_VERIFIER_COMPACT_NEXT_${runId}`;
    const compactSummaryMarker = "E2E_GOAL_VERIFIER_COMPACT_SUMMARY_MARKER";
    const requestCountBefore = await getUpstreamRequestRecordCount();

    await sendV4Prompt(
      `/goal ${goalMarker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`,
    );
    await waitForV4ComposerText(
      "",
      "Input was not cleared after sending /goal in the goal verifier compact case",
    );
    await waitForUpstreamRequest(
      {
        includes: [goalMarker, "Verify whether the active session goal"],
        excludes: [nextMarker],
      },
      "goal verifier compact did not enter the verifier request",
      90000,
      { afterIndex: requestCountBefore },
    );

    await clickV4Stop();
    await waitForV4ConversationState(
      (snapshot) =>
        snapshot.state !== "streaming" &&
        snapshot.queueCount === 0 &&
        snapshot.targetStatus === "paused",
      "goal verifier compact stop did not finish in completed/paused",
      30000,
    );

    await sendV4Prompt("/compact");
    await waitForV4ComposerText("", "/compact after goal verifier compact did not clear the input");
    const startedMarker = await waitForCompactMarkerStatus("started", "manual");
    expect(startedMarker.inputId).toBeTruthy();
    await waitForUpstreamRequest(
      {
        includes: [COMPACT_REQUEST_SENTINEL, goalMarker],
      },
      "goal verifier compact did not issue a manual compact request",
      30000,
      { afterIndex: requestCountBefore },
    );
    // The fast summary was completed within 38ms, and the polling was too late to observe started; the controlled response was released after confirming the start.
    await releaseControlledReplay("upstream-goal-verifier-compact-summary");
    await waitForCompactMarkerStatus("completed", "manual", startedMarker.inputId);

    await sendV4Prompt(`${nextMarker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`);
    await waitForV4ComposerText(
      "",
      "The next send after goal verifier compact did not clear the input",
    );
    await waitForUpstreamRequest(
      {
        includes: [nextMarker, compactSummaryMarker],
        lastUserMessageIncludes: [nextMarker],
      },
      "The next request after goal verifier compact did not continue from the post-compact summary",
      30000,
      { afterIndex: requestCountBefore },
    );
    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "The next turn after goal verifier compact did not complete and keep queue=0",
      90000,
    );
  });
});

async function stopIfBusy() {
  const snapshot = await waitForV4ConversationState(
    () => true,
    "goal interruptions afterEach failed to read chat state",
    1000,
  ).catch(() => null);
  if (snapshot?.state !== "streaming") {
    return;
  }
  await clickV4Stop().catch(() => undefined);
  await waitForV4ConversationState(
    (candidate) => candidate.state !== "streaming",
    "goal interruptions did not exit streaming during cleanup",
    30000,
  ).catch(() => undefined);
}
