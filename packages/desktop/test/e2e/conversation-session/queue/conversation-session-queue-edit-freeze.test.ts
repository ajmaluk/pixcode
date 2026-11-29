// B09h/B09i/B09k/B09o/B09p queued messages to freeze editing (docs/ui/composer-edit-mode.md).
// Evidence layer L3:
// 1) During editing, the item is frozen in the CLI (queueItem.editLock enters the projection); automatic continuation to the frozen item is paused, and subsequent items are waiting;
// 2) Frozen items cannot be deleted or sent immediately, and other items will not be affected;
// 3) The toolbar loads the queue item configuration. After modification, it is written back in place with editQueueItem. When consuming, it is executed according to the new configuration; after submission, the toolbar retains the new model;
//    When other queuing items are configured differently, you will be prompted whether to apply them together. After selecting the application, they will also be consumed according to the new configuration;
// 4) After the initiator refreshes, it finds its own lock but no local editing state, and releases it immediately without using a timeout.
import { DEFAULT_WORKSPACE, clearAppData, waitForWorkspaceApp } from "#e2e/helpers/desktop-app";
import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import {
  expectNoUpstreamRequestForTextWithin,
  getUpstreamRequestEvidence,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import {
  ensureUpstreamModelForE2E,
  selectUpstreamModelById,
  UPSTREAM_PROVIDER_ID,
  UPSTREAM_SECONDARY_MODEL,
} from "#e2e/helpers/upstream-provider";
import {
  confirmV4ComposerEditApplyQueue,
  getV4ComposerEditState,
  getV4QueueItemEditLock,
  openV4QueueItemEditInComposer,
  waitForV4ComposerEditApplyQueueDialog,
  waitForV4ComposerEditClosed,
  waitForV4QueueItemEditLock,
} from "#e2e/helpers/v4-composer-edit";
import {
  clickV4QueueItemDelete,
  clickV4QueueItemSendNow,
  clickV4Send,
  clickV4Stop,
  getV4ComposerText,
  getV4ModelConfig,
  getV4PaneSnapshot,
  getV4QueueItems,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  setV4ComposerText,
  startNewV4Draft,
  waitForV4ComposerText,
  waitForV4Pane,
  waitForV4QueueCount,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const DRAFT_TEXT = "E2E_QEF_DRAFT original draft retained";

describe("B09 Queued message freeze editing", () => {
  afterEach(async () => {
    const pane = await getV4PaneSnapshot();
    if (!pane.canStop) return;
    await clickV4Stop();
    await waitForV4Pane(
      (next) => !next.canStop,
      "Frozen-edit case cleanup stop did not complete",
      30000,
    );
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("B09h/B09i/B09o/B09p: The continuation is paused before the frozen item → the frozen item operation is disabled → after the configuration change is submitted, the new configuration is consumed in place → applied to subsequent queued items", async () => {
    await prepareV4ConversationE2E();
    await ensureUpstreamModelForE2E(UPSTREAM_SECONDARY_MODEL);
    await startNewV4Draft();

    await sendV4Prompt("E2E_QEF_SLOW_G slow response");
    await waitForV4TimelineContaining("QEF_G_STREAMING", 45000);
    await waitForV4Pane((s) => s.canStop, "B09h first turn did not enter running", 45000);
    await sendV4Prompt("E2E_QEF_A first item");
    await waitForV4QueueCount(1, 30000);
    await sendV4Prompt("E2E_QEF_C frozen item");
    await waitForV4QueueCount(2, 30000);
    await sendV4Prompt("E2E_QEF_D item after the frozen one");
    await waitForV4QueueCount(3, 30000);
    const [itemA, itemC, itemD] = await getV4QueueItems();
    if (!itemA || !itemC || !itemD) throw new Error("B09h queue items are incomplete");
    // The model of the new draft is initialized only after it is first released; what is recorded when joining the team is the default model of the toolbar at that moment.
    const configBefore = await getV4ModelConfig();
    expect(configBefore.model).not.toBe(UPSTREAM_SECONDARY_MODEL);

    await setV4ComposerText(DRAFT_TEXT);
    await openV4QueueItemEditInComposer(itemC.queueItemId);
    await waitForV4ComposerText(
      "E2E_QEF_C frozen item",
      "Edit mode did not load the original frozen item text",
    );
    // B09o: The toolbar loads the configuration of the queue item record (the default model when joining the queue).
    expect((await getV4ModelConfig()).model).toBe(configBefore.model);

    // B09i: Editing, deletion, and immediate sending of frozen items are not available; other items are not affected.
    const locked = await waitForV4QueueItemEditLock(
      itemC.queueItemId,
      (state) => state.locked && state.owner === "self",
      "Frozen item did not show the local edit lock",
    );
    expect(locked).toMatchObject({ editAction: false, deleteAction: false, sendNowAction: false });
    // Even if the portal still renders disabled, clicking will not remove or promote the frozen item.
    await clickV4QueueItemDelete(itemC.queueItemId);
    await clickV4QueueItemSendNow(itemC.queueItemId);
    expect((await getV4QueueItems()).map((item) => item.queueItemId)).toEqual([
      itemA.queueItemId,
      itemC.queueItemId,
      itemD.queueItemId,
    ]);
    const other = await getV4QueueItemEditLock(itemD.queueItemId);
    expect(other).toMatchObject({ locked: false, deleteAction: true, sendNowAction: true });

    // B09h: A consumes normally; pauses when frozen item C is reached, and D keeps waiting.
    await releaseControlledReplay("qef-slow-g");
    await waitForV4TimelineContaining("QEF_A_REPLY", 45000);
    await waitForV4Pane(
      (s) => !s.canStop,
      "Did not stop before the frozen item after A was consumed",
      45000,
    );
    await expectNoUpstreamRequestForTextWithin("E2E_QEF_D", 1500);
    expect((await getV4QueueItems()).map((item) => item.queueItemId)).toEqual([
      itemC.queueItemId,
      itemD.queueItemId,
    ]);
    expect(await getV4ComposerEditState()).toMatchObject({ kind: "queueItem", state: "editing" });

    // B09o: Submit after modifying the model and text. EditQueueItem is written back in place. After unlocking, C consumes according to the new configuration, and then D.
    await selectUpstreamModelById(UPSTREAM_SECONDARY_MODEL, {
      includePlainModelFallback: false,
      providerId: UPSTREAM_PROVIDER_ID,
    });
    await setV4ComposerText("E2E_QEF_C_EDITED edited frozen item");
    await clickV4Send();
    await waitForV4ComposerEditClosed(
      "Did not exit edit mode after editQueueItem succeeded",
      30000,
    );
    await waitForV4ComposerText(
      DRAFT_TEXT,
      "Original draft was not restored after editQueueItem succeeded",
      15000,
    );
    // B09o: The text is restored to the original draft, the toolbar retains the submitted new model, and the next message does not quietly return to the old model.
    expect((await getV4ModelConfig()).model).toBe(UPSTREAM_SECONDARY_MODEL);

    // B09p: D is still queued according to the old model → the originator prompts whether to apply it together; the copywriter writes the new model, not the number.
    const applyDialogText = await waitForV4ComposerEditApplyQueueDialog();
    expect(applyDialogText).toContain(UPSTREAM_SECONDARY_MODEL);
    // The Chinese unit below matches the zh-CN locale resource.
    expect(applyDialogText).not.toMatch(/\d+\s*条/u);
    await confirmV4ComposerEditApplyQueue();

    await waitForUpstreamRequest(
      { lastUserMessageIncludes: ["E2E_QEF_C_EDITED"] },
      "Frozen item was not consumed with the new content after unlocking",
      45000,
    );
    const [consumedC] = await getUpstreamRequestEvidence({
      lastUserMessageIncludes: ["E2E_QEF_C_EDITED"],
    });
    expect(consumedC?.requestJson).toMatchObject({ model: UPSTREAM_SECONDARY_MODEL });
    // C is a slow flow: D is still queued when the application is confirmed; after release, D is consumed according to the new model of the application.
    await releaseControlledReplay("qef-c");
    await waitForV4TimelineContaining("QEF_C_REPLY", 45000);
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: ["E2E_QEF_D"] },
      "D was not consumed after applying to the queued message",
      45000,
    );
    const [consumedD] = await getUpstreamRequestEvidence({
      lastUserMessageIncludes: ["E2E_QEF_D"],
    });
    expect(consumedD?.requestJson).toMatchObject({ model: UPSTREAM_SECONDARY_MODEL });
    await waitForV4TimelineContaining("QEF_D_REPLY", 45000);
    const finalSnapshot = await waitForV4Pane(
      (s) => !s.canStop && s.timelineText.includes("QEF_D_REPLY"),
      "Queue was not fully consumed in order after unlocking",
      45000,
    );
    expect(finalSnapshot.timelineText).not.toContain("E2E_QEF_C frozen item");
    expect(finalSnapshot.timelineText.indexOf("QEF_C_REPLY")).toBeLessThan(
      finalSnapshot.timelineText.indexOf("QEF_D_REPLY"),
    );
    expect(await getV4QueueItems()).toHaveLength(0);
  });

  it("B09k: The initiator automatically releases its lock after refreshing, composer only restores the original draft, and the queue continues to consume.", async () => {
    await prepareV4ConversationE2E();
    await startNewV4Draft();
    await sendV4Prompt("E2E_QEF_SLOW_J slow response");
    await waitForV4TimelineContaining("QEF_J_STREAMING", 45000);
    const running = await waitForV4Pane(
      (s) => s.canStop && s.sessionId !== null && s.sessionId !== "draft",
      "B09k first turn did not enter running",
      45000,
    );
    const sessionId = running.sessionId!;
    await sendV4Prompt("E2E_QEF_J item frozen during reload");
    await waitForV4QueueCount(1, 30000);
    const [itemJ] = await getV4QueueItems();
    if (!itemJ) throw new Error("B09k queue item does not exist");

    await setV4ComposerText(DRAFT_TEXT);
    await openV4QueueItemEditInComposer(itemJ.queueItemId);
    await setV4ComposerText("E2E_QEF_J content being edited");

    await browser.execute(() => window.location.reload());
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
    await selectV4TaskById(sessionId);
    await waitForV4Pane(
      (s) => s.sessionId === sessionId,
      "Session was not restored after reload",
      30000,
    );
    await waitForV4QueueItemEditLock(
      itemJ.queueItemId,
      (state) => state.exists && !state.locked,
      "The initiating side did not release its lock after reload",
    );
    expect(await getV4ComposerEditState()).toBeNull();
    await browser.waitUntil(async () => (await getV4ComposerText()) === DRAFT_TEXT, {
      timeout: 15000,
      timeoutMsg: "Original draft from before edit mode was not restored after reload",
    });
    expect((await getV4QueueItems())[0]?.text).toContain("item frozen during reload");

    await releaseControlledReplay("qef-slow-j");
    await waitForV4TimelineContaining("QEF_J_REPLY", 45000);
    await waitForV4QueueCount(0, 30000);
  });
});
