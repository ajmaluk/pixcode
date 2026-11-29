import { dirname } from "node:path";
import { TID_V4_COMPOSER_INPUT } from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  setInputValueByTestIdDom,
} from "#e2e/helpers/desktop-app";
import {
  assertUpstreamRequestCapture,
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
  waitForUpstreamModelSelected,
} from "#e2e/helpers/upstream-provider";
import {
  E2E_REPLY_TOKEN,
  clickV4Stop,
  getV4Messages,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4ConversationState,
  waitForV4ComposerText,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import {
  getQueueItems,
  waitForQueueContaining,
  waitForQueueCount,
} from "#e2e/helpers/conversation-session-queue";
import { waitForUpstreamRequest } from "#e2e/helpers/conversation-session-network";
import {
  clickV4ComposerEditCancel,
  openV4QueueItemEditInComposer,
  waitForV4ComposerEditClosed,
} from "#e2e/helpers/v4-composer-edit";
import { getPassiveAgentStartupWorkspacePaths } from "#e2e/helpers/passive-agent-startup-fixture";
import {
  openWorkspaceDraftFromSidebar,
  waitForActiveWorkspacePath,
  waitForRestoredProjects,
} from "#e2e/helpers/workspace-agent-warmup";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart";

/**
 * The catalog contains combinations that are not fully covered by existing formal use cases.
 *
 * Each test takes the real selector, composer, Queue and restart paths; the provider fixture is only responsible for
 * The in-transit window and deterministic replies are fixed. The dual main window scenario is still pending because the product does not have a user entrance.
 * Electron internal fenestration cannot be passed off as a real E2E.
 */
describe("Model Provider returns to catalog gap E2E", () => {
  afterEach(async () => {
    await stopIfBusy();
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("F-APP-002/F-APP-005/F-HISTORY-001: Model selection and history are inconsistent after switching workspace", async function () {
    this.timeout(240000);
    await prepareV4ConversationE2E();
    await ensureUpstreamModelForE2E(UPSTREAM_SECONDARY_MODEL);

    const workspacePaths = getPassiveAgentStartupWorkspacePaths(dirname(DEFAULT_WORKSPACE), 2);
    await waitForRestoredProjects(workspacePaths, 60000);
    const workspaceA = DEFAULT_WORKSPACE;
    const workspaceB = workspacePaths[0];
    if (!workspaceB) throw new Error("workspace fixture is incomplete");

    await openWorkspaceDraftFromSidebar(workspaceA);
    await waitForActiveWorkspacePath(workspaceA);
    await selectUpstreamModelById(UPSTREAM_MODEL);
    await selectUpstreamThoughtLevelValue(UPSTREAM_THOUGHT_LEVEL);
    const markerA = `E2E_CATALOG_WORKSPACE_A_${Date.now()}`;
    const promptA = `${markerA}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(promptA);
    await waitForV4UserMessageContaining(markerA);
    const taskA = await waitForV4ConversationState(
      (snapshot) => Boolean(snapshot.taskId),
      "workspace A first send did not bind a persisted task",
    );
    if (!taskA.taskId) throw new Error("workspace A taskId is empty after the first send");
    assertUpstreamRequestCapture(await waitForUpstreamNetworkCapture(markerA), {
      expectedText: promptA,
      model: UPSTREAM_MODEL,
    });

    await openWorkspaceDraftFromSidebar(workspaceB);
    await waitForActiveWorkspacePath(workspaceB);
    await selectUpstreamModelById(UPSTREAM_SECONDARY_MODEL);
    await selectUpstreamThoughtLevelValue(UPSTREAM_SECONDARY_THOUGHT_LEVEL);
    const markerB = `E2E_CATALOG_WORKSPACE_B_${Date.now()}`;
    const promptB = `${markerB}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(promptB);
    await waitForV4UserMessageContaining(markerB);
    assertUpstreamRequestCapture(await waitForUpstreamNetworkCapture(markerB), {
      expectedText: promptB,
      model: UPSTREAM_SECONDARY_MODEL,
    });

    await openWorkspaceDraftFromSidebar(workspaceA);
    await waitForActiveWorkspacePath(workspaceA);
    await selectV4TaskById(taskA.taskId, 30000);
    await waitForV4UserMessageContaining(markerA);
    const messagesA = await getV4Messages("user");
    expect(messagesA.map((message) => message.text).join("\n")).toContain(markerA);
    expect(messagesA.map((message) => message.text).join("\n")).not.toContain(markerB);
  });

  it("F-DRAFT-002/F-DRAFT-004: Draft selection during warm-up and page round-trip is based on the last selection", async function () {
    this.timeout(220000);
    await prepareV4ConversationE2E();
    await ensureUpstreamModelForE2E(UPSTREAM_SECONDARY_MODEL);
    await startNewV4Draft();

    await Promise.allSettled([
      selectUpstreamModelById(UPSTREAM_MODEL),
      selectUpstreamModelById(UPSTREAM_SECONDARY_MODEL),
    ]);
    await selectUpstreamModelById(UPSTREAM_SECONDARY_MODEL);
    await selectUpstreamThoughtLevelValue(UPSTREAM_SECONDARY_THOUGHT_LEVEL);
    await waitForUpstreamModelSelected(UPSTREAM_SECONDARY_MODEL);

    const settingsButton = await $(`[data-testid="task-settings-button"]`);
    if (await settingsButton.isExisting()) {
      await settingsButton.click();
      await browser.waitUntil(async () => await $(`[data-testid="settings-page"]`).isDisplayed(), {
        timeout: 15000,
        timeoutMsg: "model draft case did not open the settings page",
      });
      const back = await $(`[data-testid="settings-back-button"]`);
      if (await back.isExisting()) await back.click();
    }
    await waitForUpstreamModelSelected(UPSTREAM_SECONDARY_MODEL);

    const marker = `E2E_CATALOG_DRAFT_PREWARM_${Date.now()}`;
    const prompt = `${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(prompt);
    await waitForV4ComposerText("", "composer input was not cleared after the draft warm-up send");
    assertUpstreamRequestCapture(await waitForUpstreamNetworkCapture(marker), {
      expectedText: prompt,
      model: UPSTREAM_SECONDARY_MODEL,
    });
  });

  it("F-SESSION-004/F-SESSION-006: Quick switching and repeated selection converge to the last model", async function () {
    this.timeout(220000);
    // Continuous cases may leave the active session of the previous test in the current workspace; enter first
    // Empty the draft and then initialize the provider to ensure that this model switch affects the same new session.
    await prepareV4ConversationE2E({ resetDraftBeforeProvider: true });
    await ensureUpstreamModelForE2E(UPSTREAM_SECONDARY_MODEL);

    // Three consecutive real drop-down selections simulate the user quickly clicking A → B → A; waiting for the UI each time
    // Project the submitted selection back to avoid concurrent WebDriver clicks that themselves create non-user behavior
    // Menu competition.
    await selectUpstreamModelById(UPSTREAM_MODEL, { includePlainModelFallback: false });
    await selectUpstreamModelById(UPSTREAM_SECONDARY_MODEL, { includePlainModelFallback: false });
    await selectUpstreamModelById(UPSTREAM_MODEL, { includePlainModelFallback: false });
    await selectUpstreamModelById(UPSTREAM_SECONDARY_MODEL);
    await selectUpstreamModelById(UPSTREAM_SECONDARY_MODEL);
    // Depth of thinking and model selection are covered by F-SESSION-003 and other formal use cases respectively; this case
    // Only verify the final identity of the fast model selection to avoid merging two independent asynchronous states to cover up race conditions.

    const marker = `E2E_CATALOG_SELECTION_CONVERGENCE_${Date.now()}`;
    const prompt = `${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(prompt);
    const capture = await waitForUpstreamNetworkCapture(marker);
    assertUpstreamRequestCapture(capture, {
      expectedText: prompt,
      model: UPSTREAM_SECONDARY_MODEL,
    });
  });

  it("F-APP-004/F-SESSION-002/F-USAGE-001: Exiting during generation will not resend, and explicit sessions will be retained after recovery.", async function () {
    this.timeout(260000);
    await prepareV4ConversationE2E();
    await ensureUpstreamModelForE2E(UPSTREAM_SECONDARY_MODEL);
    await startNewV4Draft();
    await selectUpstreamModelById(UPSTREAM_MODEL);
    const marker = `E2E_CATALOG_EXIT_DURING_STREAM_${Date.now()}`;
    const prompt = `E2E_SLOW_STREAM ${marker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(prompt);
    await waitForUpstreamRequest(
      { includes: [marker] },
      "did not reach the provider request before exit",
    );
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "did not enter streaming before exit",
    );
    await waitForV4UserMessageContaining(marker);
    const beforeMessages = await getV4Messages("user");
    const beforeRestart = await waitForV4ConversationState(
      (snapshot) => Boolean(snapshot.taskId),
      "did not bind a recoverable session before exit",
    );
    if (!beforeRestart.taskId) throw new Error("taskId is empty before exit");
    await restartIntoWorkspacePreservingProfile();
    // The restart helper is waiting for the original workspace to be restored; the original task is restored here, and the empty draft cannot be reinitialized.
    await selectV4TaskById(beforeRestart.taskId, 60000);
    await waitForV4ConversationState(
      (snapshot) =>
        snapshot.taskId === beforeRestart.taskId &&
        snapshot.state !== "submitting" &&
        snapshot.state !== "streaming",
      "session did not recover to a stable state after restart",
      60000,
    );
    await waitForV4UserMessageContaining(marker);
    const afterRestart = await getV4Messages("user");
    expect(afterRestart.filter((message) => message.text.includes(marker))).toHaveLength(1);
    expect(afterRestart.length).toBeGreaterThanOrEqual(beforeMessages.length);
  });

  it("F-QUEUE-006: Multiple Queues maintain order, and the editing action only deletes the target item and retains the other one.", async function () {
    this.timeout(260000);
    await prepareV4ConversationE2E();
    await ensureUpstreamModelForE2E(UPSTREAM_SECONDARY_MODEL);
    await startNewV4Draft();
    await selectUpstreamModelById(UPSTREAM_MODEL);

    const runId = Date.now();
    const running = `E2E_QUEUE_CATALOG_RUNNING_${runId}`;
    await sendV4Prompt(
      `E2E_SLOW_STREAM ${running}: keep streaming before replying ${E2E_REPLY_TOKEN}`,
    );
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "Queue running turn did not start",
    );
    await waitForUpstreamRequest(
      { includes: [running] },
      "Queue running turn did not reach the provider",
    );

    const first = `E2E_QUEUE_CATALOG_FIRST_${runId}`;
    const second = `E2E_QUEUE_CATALOG_SECOND_${runId}`;
    const firstPrompt = `${first}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    const secondPrompt = `${second}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(firstPrompt);
    await sendV4Prompt(secondPrompt);
    await waitForQueueContaining(first);
    await waitForQueueContaining(second);
    expect(await waitForQueueCount(2)).toHaveLength(2);

    await clickV4Stop();
    await waitForV4ConversationState(
      (snapshot) => snapshot.state !== "streaming" && snapshot.queueCount === 2,
      "two pending messages were not retained after stopping the Queue running turn",
    );
    const queueBeforeEdit = await getQueueItems();
    const firstItem = queueBeforeEdit.find((item) => item.content.includes(first));
    if (!firstItem) throw new Error("no pending message found in Queue to edit");
    await openV4QueueItemEditInComposer(firstItem.id);
    const edited = `${first}_EDITED`;
    // The editing action of V4 freezes the queue item in place and composer edits it at the bottom (docs/ui/composer-edit-mode.md),
    // Not in the queue row inline input box. Post-commit in-place replacement and request assertions are covered by the official v4 queue spec,
    // This only proves that the queue remains unchanged during the freezing period and is unlocked after cancellation.
    await waitForV4ComposerText(firstPrompt, "Queue edit state did not load the original message");
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, edited);
    await waitForV4ComposerText(
      edited,
      "composer in Queue edit state did not receive the new text",
    );
    const queueAfterEdit = await getQueueItems();
    expect(queueAfterEdit.map((item) => item.id)).toEqual(queueBeforeEdit.map((item) => item.id));
    expect(queueAfterEdit.some((item) => item.content.includes(second))).toBe(true);
    await clickV4ComposerEditCancel();
    await waitForV4ComposerEditClosed("did not exit edit state after cancelling Queue editing");
  });
});

async function stopIfBusy() {
  const snapshot = await waitForV4ConversationState(
    () => true,
    "failed to read chat state",
    5000,
  ).catch(() => null);
  if (snapshot?.state === "streaming" || snapshot?.state === "submitting") {
    await clickV4Stop().catch(() => undefined);
    await waitForV4ConversationState(
      (candidate) => candidate.state !== "streaming" && candidate.state !== "submitting",
      "failed to clean up the running session",
      30000,
    ).catch(() => undefined);
  }
}
