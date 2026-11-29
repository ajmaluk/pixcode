import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  assertUpstreamRequestCapture,
  waitForUpstreamNetworkCapture,
} from "#e2e/helpers/upstream-capture";
import { UPSTREAM_MODEL } from "#e2e/helpers/upstream-provider";
import {
  E2E_REPLY_TOKEN,
  clickV4Stop,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4ConversationState,
  waitForV4ComposerText,
} from "#e2e/helpers/v4-conversation";
import {
  buildReadonlyToolPrompt,
  ensureReadonlyToolFixtureFile,
} from "#e2e/helpers/conversation-session-readonly-tool";
import { getQueueItems } from "#e2e/helpers/conversation-session-queue";
import { waitForCompactMarkerStatus } from "#e2e/helpers/conversation-session-compact";

const COMPACT_REQUEST_SENTINEL = "CRITICAL: Respond with TEXT ONLY";

describe("Manual Compact E2E after session area Interrupted", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Manual compact should be allowed when completed interrupted and queue=0", async function () {
    this.timeout(180000);

    await prepareV4ConversationE2E();
    // Reason: Old aggregate helper implicitly created read-only files; V4 use case explicitly preserves tool execution prepend.
    await ensureReadonlyToolFixtureFile();

    const runId = Date.now();
    const prepPromptOne = `E2E_COMPACT_INTERRUPTED_PREP_ONE_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(prepPromptOne);
    await waitForUpstreamNetworkCapture(`E2E_COMPACT_INTERRUPTED_PREP_ONE_${runId}`);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "The first interrupted compact seeded message did not complete",
      30000,
    );

    const prepPromptTwo = buildReadonlyToolPrompt(`E2E_COMPACT_INTERRUPTED_PREP_TWO_${runId}`);
    await sendV4Prompt(prepPromptTwo);
    await waitForUpstreamNetworkCapture(`E2E_COMPACT_INTERRUPTED_PREP_TWO_${runId}`);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "The second interrupted compact seeded message did not complete",
      30000,
    );

    const interruptedPrompt = `E2E_SLOW_STREAM E2E_COMPACT_INTERRUPTED_RUNNING_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(interruptedPrompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after sending the interrupted compact running turn",
    );
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "The interrupted compact running turn did not enter streaming",
      30000,
    );

    await clickV4Stop();
    await waitForV4ConversationState(
      (snapshot) => snapshot.state !== "streaming" && snapshot.queueCount === 0,
      "After stop, the session did not enter completed interrupted with queue=0",
      30000,
    );

    await sendV4Prompt("/compact");
    await waitForV4ComposerText(
      "",
      "Input was not cleared after sending /compact following the interruption",
    );
    const startedMarker = await waitForCompactMarkerStatus("started", "manual");
    expect(startedMarker.inputId).toBeTruthy();
    expect(await getQueueItems()).toHaveLength(0);

    const compactRecord = await waitForUpstreamNetworkCapture(COMPACT_REQUEST_SENTINEL);
    assertUpstreamRequestCapture(compactRecord, {
      expectedText: COMPACT_REQUEST_SENTINEL,
      model: UPSTREAM_MODEL,
    });

    const completedMarker = await waitForCompactMarkerStatus(
      "completed",
      "manual",
      startedMarker.inputId,
    );
    // Reason: V4 compact associates start and end tags with sourceCommandId and no longer exposes the old operationId.
    expect(completedMarker.inputId).toBe(startedMarker.inputId);
    expect(await getQueueItems()).toHaveLength(0);
  });
});
