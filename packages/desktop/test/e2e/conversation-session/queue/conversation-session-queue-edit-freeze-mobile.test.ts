// B09j/B09l/B09m Queuing messages freezes multi-end boundaries for editing (docs/ui/composer-edit-mode.md).
// Evidence layer L3: real Desktop + real mobile web pairing, same CLI queue projection.
// 1) Editing on the mobile phone: Composer on the mobile phone enters the editing state, and the same item on the desktop displays "Editing in other windows or devices" and "Cancel";
// 2) When the head of the queue is frozen and idle, new inputs from the desktop are directly added to the end of the queue without popping up the queue for confirmation (B09m);
// 3) After the desktop is released, the online mobile terminal enters the invalid state (editLockLost), and the continued run continues from the frozen item (B09j online);
// 4) Pause the queue "clear the queue and send" to delete the frozen items, and the mobile phone enters the invalid state (queueItemRemoved) (B09l);
// 5) The lock is retained after the mobile phone is disconnected, and the desktop is manually released without relying on timeout (B09j is offline).
// 6) Refresh the mobile page before disconnecting: use the same editorId and automatically release the legacy lock; copy the mobile tab: copy the page via Web Lock
//    Replace the editorId without releasing the lock on the original page (B09k).
import { join } from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import {
  TID_TASK_ITEM,
  TID_V4_COMPOSER_EDIT_BAR,
  TID_V4_COMPOSER_EDIT_CANCEL,
  TID_V4_QUEUE_ITEM_EDIT,
  TID_V4_QUEUE_ITEM_EDIT_LOCK,
  testId,
} from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import { openMobilePairingPage, seedMobileFixtureLogin } from "#e2e/helpers/mobile-pairing";
import { obtainUnreadPairingUrl } from "#e2e/helpers/web-remote-unread";
import { expectNoUpstreamRequestForTextWithin } from "#e2e/helpers/conversation-session-network";
import {
  clickV4QueueItemReleaseEdit,
  waitForV4QueueItemEditLock,
} from "#e2e/helpers/v4-composer-edit";
import {
  clickV4PausedQueueResume,
  clickV4Stop,
  getV4PaneSnapshot,
  getV4QueueItems,
  hasV4PausedQueueSendDialog,
  prepareV4ConversationE2E,
  sendV4PausedQueueClear,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4Pane,
  waitForV4PausedQueueBanner,
  waitForV4QueueCount,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "B09-MOBILE";

interface MobileEditBar {
  kind: string | null;
  targetId: string | null;
  state: string | null;
  invalidReason: string | null;
}

describe("B09 Queued message freeze editing: desktop and mobile phone", () => {
  let webBrowser: Browser | undefined;
  let mobileContext: BrowserContext | undefined;
  let mobile: Page | undefined;

  after(async () => {
    if (mobile && process.env.PIXCODE_E2E_ARTIFACT_DIR)
      await mobile
        .screenshot({ path: join(process.env.PIXCODE_E2E_ARTIFACT_DIR, "B09-mobile.png") })
        .catch(() => undefined);
    await webBrowser?.close();
    const pane = await getV4PaneSnapshot().catch(() => null);
    if (pane?.canStop) await clickV4Stop().catch(() => undefined);
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Mobile phone editing is frozen → Desktop is added to the end of the queue → Desktop is released → Clear and delete frozen items → Manually release after the mobile phone is disconnected", async function () {
    this.timeout(360_000);
    await prepareV4ConversationE2E();
    await startNewV4Draft();

    await sendV4Prompt("E2E_QEFM_SLOW_1 slow response");
    await waitForV4TimelineContaining("QEFM_1_STREAMING", 45_000);
    const running = await waitForV4Pane(
      (s) => s.canStop && s.sessionId !== null && s.sessionId !== "draft",
      "First turn did not enter running",
      45_000,
    );
    const taskId = running.sessionId!;
    await sendV4Prompt("E2E_QEFM_C item edited on mobile");
    await waitForV4QueueCount(1, 30_000);
    await sendV4Prompt("E2E_QEFM_D later item");
    await waitForV4QueueCount(2, 30_000);
    const [itemC, itemD] = await getV4QueueItems();
    if (!itemC || !itemD) throw new Error("Queue items are incomplete");

    mobile = await openMobileTask(taskId);

    // Editing on the mobile phone: The mobile phone enters the editing state, and the lock and "unlock" held by other devices are displayed on the desktop.
    await mobileClick(mobile, testId(TID_V4_QUEUE_ITEM_EDIT, itemC.queueItemId));
    await waitForMobileEditBar(
      mobile,
      (bar) =>
        bar?.kind === "queueItem" && bar.targetId === itemC.queueItemId && bar.state === "editing",
      "Mobile did not enter queued-message edit mode",
    );
    const remoteLock = await waitForV4QueueItemEditLock(
      itemC.queueItemId,
      (state) => state.locked && state.owner === "other",
      "Desktop did not show the edit lock held by another device",
    );
    expect(remoteLock).toMatchObject({ releasable: true, editAction: false, deleteAction: false });

    // B09m: After the current round ends, the head of the queue is frozen and idle; new inputs from the desktop are directly added to the tail of the queue without popping up the queue for confirmation.
    await releaseControlledReplay("qefm-slow-1");
    await waitForV4Pane(
      (s) => !s.canStop,
      "Did not stop before the frozen queue head after the first turn ended",
      45_000,
    );
    await expectNoUpstreamRequestForTextWithin("E2E_QEFM_C", 1_500);
    await sendV4Prompt("E2E_QEFM_E new input while frozen");
    await waitForV4QueueCount(3, 30_000);
    expect(await hasV4PausedQueueSendDialog()).toBe(false);
    expect((await getV4QueueItems()).map((item) => item.queueItemId).slice(0, 2)).toEqual([
      itemC.queueItemId,
      itemD.queueItemId,
    ]);

    // B09j Online: After the desktop is released, the phone enters an invalid state and continues running from C, then D, E.
    await clickV4QueueItemReleaseEdit(itemC.queueItemId);
    // After being released, the team leader C is immediately automatically promoted and leaves the queue. The mobile phone only derives the failure reason based on the current projection:
    // When the unlock projection is received first, it is editLockLost. When the unlock and promotion merge arrive, it is directly queueItemRemoved.
    // Both are correct final states (edit failed, sent as new message), and no intermediate states are asserted.
    await waitForMobileEditBar(
      mobile,
      (bar) =>
        bar?.state === "invalid" &&
        (bar.invalidReason === "editLockLost" || bar.invalidReason === "queueItemRemoved"),
      "Mobile did not become stale after desktop released the lock",
    );
    await waitForV4TimelineContaining("QEFM_C_REPLY", 45_000);
    await waitForV4TimelineContaining("QEFM_D_REPLY", 45_000);
    await waitForV4TimelineContaining("QEFM_E_REPLY", 45_000);
    await waitForV4QueueCount(0, 30_000);
    await mobileClick(mobile, TID_V4_COMPOSER_EDIT_CANCEL);
    await waitForMobileEditBar(
      mobile,
      (bar) => bar === null,
      "Mobile did not exit edit mode after cancellation",
    );

    // B09l: Stop forms a pause queue; edit F on the mobile phone, delete F by "Clear the queue and send" on the desktop, and the mobile phone enters an invalid state.
    await sendV4Prompt("E2E_QEFM_SLOW_2 slow response");
    await waitForV4TimelineContaining("QEFM_2_STREAMING", 45_000);
    await waitForV4Pane((s) => s.canStop, "Second turn did not enter running", 45_000);
    await sendV4Prompt("E2E_QEFM_F item to be cleared");
    await waitForV4QueueCount(1, 30_000);
    const [itemF] = await getV4QueueItems();
    if (!itemF) throw new Error("F queue item does not exist");
    await clickV4Stop();
    await waitForV4Pane((s) => !s.canStop, "Did not finish after Stop", 30_000);
    await mobileClick(mobile, testId(TID_V4_QUEUE_ITEM_EDIT, itemF.queueItemId));
    await waitForMobileEditBar(
      mobile,
      (bar) => bar?.targetId === itemF.queueItemId && bar.state === "editing",
      "Mobile did not enter edit mode for F",
    );
    await waitForV4QueueItemEditLock(
      itemF.queueItemId,
      (state) => state.locked && state.owner === "other",
      "Desktop did not show the remote edit lock for F",
    );
    await sendV4PausedQueueClear("E2E_QEFM_H send after clearing");
    await waitForV4TimelineContaining("QEFM_H_REPLY", 45_000);
    await waitForV4QueueCount(0, 30_000);
    await waitForMobileEditBar(
      mobile,
      (bar) => bar?.state === "invalid" && bar.invalidReason === "queueItemRemoved",
      "Mobile did not become stale after the frozen item was cleared",
    );
    await mobileClick(mobile, TID_V4_COMPOSER_EDIT_CANCEL);
    await waitForMobileEditBar(
      mobile,
      (bar) => bar === null,
      "Mobile did not exit edit mode after cancellation",
    );

    // B09j offline: disconnect after editing J on the mobile phone and keep the lock; manually release it on the desktop and continue running.
    await sendV4Prompt("E2E_QEFM_SLOW_3 slow response");
    await waitForV4TimelineContaining("QEFM_3_STREAMING", 45_000);
    await waitForV4Pane((s) => s.canStop, "Third turn did not enter running", 45_000);
    await sendV4Prompt("E2E_QEFM_J item frozen on disconnect");
    await waitForV4QueueCount(1, 30_000);
    const [itemJ] = await getV4QueueItems();
    if (!itemJ) throw new Error("J queue item does not exist");
    await mobileClick(mobile, testId(TID_V4_QUEUE_ITEM_EDIT, itemJ.queueItemId));
    await waitForV4QueueItemEditLock(
      itemJ.queueItemId,
      (state) => state.locked && state.owner === "other",
      "Desktop did not show the remote edit lock for J",
    );
    // B09k (refresh): The same editorId will be used after the mobile page is refreshed (Web Lock is released when the old document is uninstalled, and the new document can be reacquired),
    // Discover your own legacy lock and automatically release it; then re-enter editing for the following copy tab and disconnect steps.
    const editorIdKey = "pixcode-v4-editor-id:v1";
    const editorIdBeforeReload = await mobile!.evaluate(
      (key) => sessionStorage.getItem(key),
      editorIdKey,
    );
    await mobile!.reload();
    // Refresh may directly restore to the original task, or may return to the task homepage; when returning to the homepage, click on the same task.
    const reloadedSession = mobile!.locator(`[data-session-id="${taskId}"]`);
    const reloadedTaskItem = mobile!.getByTestId(testId(TID_TASK_ITEM, taskId)).first();
    await reloadedSession.or(reloadedTaskItem).first().waitFor({ timeout: 45_000 });
    if (!(await reloadedSession.isVisible())) {
      await reloadedTaskItem.tap();
      await reloadedSession.waitFor();
    }
    await waitForV4QueueItemEditLock(
      itemJ.queueItemId,
      (state) => state.exists && !state.locked,
      "Mobile did not auto-release its leftover lock after reload",
    );
    expect(await mobile!.evaluate((key) => sessionStorage.getItem(key), editorIdKey)).toBe(
      editorIdBeforeReload,
    );
    await mobileClick(mobile!, testId(TID_V4_QUEUE_ITEM_EDIT, itemJ.queueItemId));
    await waitForV4QueueItemEditLock(
      itemJ.queueItemId,
      (state) => state.locked && state.owner === "other",
      "Re-editing J after mobile reload did not acquire the lock",
    );
    // B09k (Copy tab): The browser will copy the editorId along with sessionStorage when copying a tab. Copying a page cannot replace the original page
    // The lock being edited is released as its own legacy lock; it is updated with a new ID after being checked by Web Lock, and the lock is displayed as a releasable other end lock.
    // Remote control of the same device only retains one online control end, and the copied page will take over the connection; the original page will then be disconnected in this step and will no longer be asserted against it.
    const sharedEditorId = await mobile!.evaluate(
      (key) => sessionStorage.getItem(key),
      editorIdKey,
    );
    expect(sharedEditorId).toBeTruthy();
    const duplicate = await mobileContext!.newPage();
    await duplicate.addInitScript(
      ([key, value]) => {
        if (!sessionStorage.getItem(key)) sessionStorage.setItem(key, value);
      },
      [editorIdKey, sharedEditorId!] as const,
    );
    // The mobile URL does not contain task routing (the task is opened by clicking on the page). The copied page is the same as the original page by clicking on the same task from the task homepage.
    await duplicate.goto(mobile!.url());
    await duplicate.getByTestId(testId(TID_TASK_ITEM, taskId)).first().tap();
    const duplicateLock = duplicate.getByTestId(
      testId(TID_V4_QUEUE_ITEM_EDIT_LOCK, itemJ.queueItemId),
    );
    await duplicateLock.waitFor({ timeout: 45_000 });
    expect(await duplicateLock.getAttribute("data-edit-lock-owner")).toBe("other");
    await duplicate.waitForFunction(
      ([key, shared]) => {
        const current = sessionStorage.getItem(key);
        return current !== null && current !== shared;
      },
      [editorIdKey, sharedEditorId!] as const,
    );
    await mobileContext?.close();
    mobileContext = undefined;
    mobile = undefined;

    // B09l's Stop sets autoDrain=false, "clear the queue and send" does not change it; the queue is paused after the third round.
    await releaseControlledReplay("qefm-slow-3");
    await waitForV4Pane((s) => !s.canStop, "Third turn did not finish", 45_000);
    await waitForV4PausedQueueBanner(30_000);
    await expectNoUpstreamRequestForTextWithin("E2E_QEFM_J", 1_500);
    // No timeout release is used: the lock remains after the phone is disconnected and must be manually released by the user.
    const stillLocked = await waitForV4QueueItemEditLock(
      itemJ.queueItemId,
      (state) => state.locked && state.owner === "other" && state.releasable,
      "The lock was not retained after mobile disconnected",
    );
    expect(stillLocked.lockText.length).toBeGreaterThan(0);
    await clickV4QueueItemReleaseEdit(itemJ.queueItemId);
    await waitForV4QueueItemEditLock(
      itemJ.queueItemId,
      (state) => state.exists && !state.locked && state.editAction,
      "The lock did not disappear after desktop released it manually",
    );
    await clickV4PausedQueueResume();
    await waitForV4TimelineContaining("QEFM_J_REPLY", 45_000);
    await waitForV4QueueCount(0, 30_000);
  });

  async function openMobileTask(taskId: string): Promise<Page> {
    const pairingUrl = await obtainUnreadPairingUrl(
      new URL(process.env.PIXCODE_WEB_REMOTE_CONTROL_URL!).origin,
    );
    webBrowser = await chromium.launch({
      ...(process.env.PIXCODE_E2E_MOBILE_BROWSER_EXECUTABLE
        ? { executablePath: process.env.PIXCODE_E2E_MOBILE_BROWSER_EXECUTABLE }
        : { channel: "chrome" }),
      headless: true,
      args: process.env.PIXCODE_E2E_BROWSER_NO_PROXY === "1" ? ["--no-proxy-server"] : [],
    });
    mobileContext = await webBrowser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: "zh-CN",
    });
    await seedMobileFixtureLogin(mobileContext);
    const page = await mobileContext.newPage();
    await openMobilePairingPage(page, pairingUrl, {
      artifactDir: process.env.PIXCODE_E2E_ARTIFACT_DIR!,
      caseMarker: CASE_MARKER,
      phase: "pair",
      readySelector: `[data-testid="${testId(TID_TASK_ITEM, taskId)}"]`,
    });
    await page.getByTestId(testId(TID_TASK_ITEM, taskId)).first().tap();
    await page.locator(`[data-session-id="${taskId}"]`).waitFor();
    return page;
  }
});

/** Queue row operations are always displayed on touch screens; DOM click uses React onClick the same as desktop clickTestIdByDom. */
async function mobileClick(page: Page, testIdValue: string) {
  await page.waitForFunction(
    (value) => {
      const button = document.querySelector<HTMLButtonElement>(`[data-testid="${value}"]`);
      if (!button || button.disabled) return false;
      button.click();
      return true;
    },
    testIdValue,
    { timeout: 30_000 },
  );
}

function readMobileEditBar(page: Page): Promise<MobileEditBar | null> {
  return page.evaluate((barTestId) => {
    const bar = document.querySelector<HTMLElement>(`[data-testid="${barTestId}"]`);
    if (!bar) return null;
    return {
      kind: bar.getAttribute("data-edit-target-kind"),
      targetId: bar.getAttribute("data-edit-target-id"),
      state: bar.getAttribute("data-edit-state"),
      invalidReason: bar.getAttribute("data-edit-invalid-reason"),
    };
  }, TID_V4_COMPOSER_EDIT_BAR);
}

async function waitForMobileEditBar(
  page: Page,
  predicate: (bar: MobileEditBar | null) => boolean,
  timeoutMsg: string,
) {
  let latest: MobileEditBar | null = null;
  try {
    await browser.waitUntil(
      async () => {
        latest = await readMobileEditBar(page);
        return predicate(latest);
      },
      { timeout: 30_000, timeoutMsg },
    );
  } catch (error) {
    throw new Error(`${timeoutMsg}: ${JSON.stringify(latest)}`, { cause: error });
  }
}
