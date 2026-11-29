import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  assertUpstreamRequestCapture,
  waitForUpstreamNetworkCapture,
} from "#e2e/helpers/upstream-capture";
import {
  UPSTREAM_MODEL,
  UPSTREAM_SECONDARY_MODEL,
  selectUpstreamModelById,
} from "#e2e/helpers/upstream-provider";
import {
  E2E_REPLY_TOKEN,
  clickV4Stop,
  clickV4QueueItemSendNow,
  waitForV4AssistantMessageContaining,
  prepareV4ConversationE2E,
  sendV4Prompt,
  setV4ComposerText,
  waitForV4PausedQueueSendDialog,
  waitForV4ConversationState,
  waitForV4ComposerText,
} from "#e2e/helpers/v4-conversation";
import {
  buildReadonlyToolPrompt,
  ensureReadonlyToolFixtureFile,
} from "#e2e/helpers/conversation-session-readonly-tool";
import {
  countUpstreamRequestsContaining,
  expectNoUpstreamRequestForTextWithin,
} from "#e2e/helpers/conversation-session-network";
import {
  getQueueItems,
  waitForQueueContaining,
  waitForQueueCount,
} from "#e2e/helpers/conversation-session-queue";
import { waitForCompactMarkerStatus } from "#e2e/helpers/conversation-session-compact";

const COMPACT_REQUEST_SENTINEL = "CRITICAL: Respond with TEXT ONLY";

describe("Session area manual Compact and Held Queue E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("When the held queue exists, manual compaction should retain the queue and not consume it automatically.", async function () {
    this.timeout(180000);

    await prepareV4ConversationE2E();
    // Reason: Old aggregate helper implicitly created read-only files; V4 use case explicitly preserves tool execution prepend.
    await ensureReadonlyToolFixtureFile();

    const runId = Date.now();
    const prepPromptOne = `E2E_COMPACT_PREP_ONE_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(prepPromptOne);
    await waitForUpstreamNetworkCapture(`E2E_COMPACT_PREP_ONE_${runId}`);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle",
      "The first compact seeded message did not complete",
      30000,
    );

    const prepPromptTwo = buildReadonlyToolPrompt(`E2E_COMPACT_PREP_TWO_${runId}`);
    await sendV4Prompt(prepPromptTwo);
    await waitForUpstreamNetworkCapture(`E2E_COMPACT_PREP_TWO_${runId}`);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle",
      "The second compact seeded message did not complete",
      30000,
    );
    // Constructs held queue via real stream, enqueue, and Stop; old renderer injection is no longer queue authoritative.
    await sendV4Prompt(`E2E_COMPACT_QUEUE_RUNNING_${runId}: keep streaming until stopped.`);
    await waitForV4AssistantMessageContaining("E2E_COMPACT_QUEUE_PARTIAL");
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "The controlled running window was not established",
    );
    const queuedPrompt = `E2E_COMPACT_QUEUE_HELD_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(queuedPrompt);
    await waitForQueueContaining(`E2E_COMPACT_QUEUE_HELD_${runId}`);
    const heldQueue = await waitForQueueCount(1);
    const heldQueueItemId = heldQueue[0]?.id;
    expect(heldQueueItemId).toBeTruthy();
    await clickV4Stop();
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 1,
      "The held queue was not retained after Stop",
    );

    const queuedRequestsBefore = await countUpstreamRequestsContaining(
      `E2E_COMPACT_QUEUE_HELD_${runId}`,
    );
    await selectUpstreamModelById(UPSTREAM_SECONDARY_MODEL);
    await sendV4Prompt("/compact");
    await waitForV4ComposerText("", "Input was not cleared after sending /compact");
    // Maintenance commands in the pause queue are also queued first; after explicitly promoting compact, verify that the old text is still held.
    const withCompact = await waitForQueueCount(2);
    expect(withCompact[0]?.id).toBe(heldQueueItemId);
    const compactItem = withCompact[1];
    expect(compactItem?.kind).toBe("compact");
    if (!compactItem?.id) throw new Error("Compact queue item is missing its identity");
    // Subsequent menu changes only affect future submissions; promotion of maintenance items must still use the secondary when enqueued.
    await selectUpstreamModelById(UPSTREAM_MODEL);
    await clickV4QueueItemSendNow(compactItem.id);
    const startedMarker = await waitForCompactMarkerStatus("started", "manual");
    expect(startedMarker.inputId).toBeTruthy();
    expect(await getQueueItems()).toHaveLength(1);
    expect((await getQueueItems())[0]?.id).toBe(heldQueueItemId);

    await releaseControlledReplay("upstream-compact-manual-queue-summary-success");
    const compactRecord = await waitForUpstreamNetworkCapture(COMPACT_REQUEST_SENTINEL);
    assertUpstreamRequestCapture(compactRecord, {
      expectedText: COMPACT_REQUEST_SENTINEL,
      model: UPSTREAM_SECONDARY_MODEL,
    });

    const completedMarker = await waitForCompactMarkerStatus(
      "completed",
      "manual",
      startedMarker.inputId,
    );
    expect(completedMarker.inputId).toBe(startedMarker.inputId);
    const finalQueue = await waitForQueueCount(1);
    expect(finalQueue[0]?.id).toBe(heldQueueItemId);
    expect(await countUpstreamRequestsContaining(`E2E_COMPACT_QUEUE_HELD_${runId}`)).toBe(
      queuedRequestsBefore,
    );

    const appendPrompt = `E2E_COMPACT_QUEUE_APPEND_AFTER_SUCCESS_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    const appendRequestsBefore = await countUpstreamRequestsContaining(
      `E2E_COMPACT_QUEUE_APPEND_AFTER_SUCCESS_${runId}`,
    );
    await sendV4Prompt(appendPrompt);
    // The currently suspended queue contract is confirmed first, and ordinary text is no longer appended silently.
    await waitForV4PausedQueueSendDialog();
    await browser.keys("Escape");
    await waitForV4ComposerText(appendPrompt, "Appended draft was not retained after cancellation");
    const appendedQueue = await waitForQueueCount(1);
    expect(appendedQueue[0]?.id).toBe(heldQueueItemId);
    await setV4ComposerText("");
    await expectNoUpstreamRequestForTextWithin(
      `E2E_COMPACT_QUEUE_APPEND_AFTER_SUCCESS_${runId}`,
      800,
    );
    expect(
      await countUpstreamRequestsContaining(`E2E_COMPACT_QUEUE_APPEND_AFTER_SUCCESS_${runId}`),
    ).toBe(appendRequestsBefore);
  });
});
