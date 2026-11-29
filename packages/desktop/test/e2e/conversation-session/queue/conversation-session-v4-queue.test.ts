import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright-core";
import { openMobilePairingPage, seedMobileFixtureLogin } from "#e2e/helpers/mobile-pairing";
import { obtainUnreadPairingUrl, showMobileTaskHome } from "#e2e/helpers/web-remote-unread";
import {
  expectQueueFreezeEditWithoutFlash,
  finishQueueEditVisualProbe,
  startQueueEditVisualProbe,
} from "#e2e/helpers/queue-edit-visual";
// M4 access control: queue single item management + B09 freeze editing (docs/ui/composer-edit-mode.md).
// Evidence layer L3: sendText is enqueued during running turn → QueuePanel → lockQueueItemEdit is frozen in place during editing →
// composer temporarily saves the original draft and loads text + AttachmentRef[] → send editQueueItem and replace it in place (the ID remains unchanged)
// or cancel the unlock; both paths restore the original draft. Deletions and rearrangements still fall back to the CLI authoritative projection.
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  clickV4ComposerEditCancel,
  getV4QueueItemEditLock,
  waitForV4ComposerEditClosed,
  waitForV4ComposerEditState,
  waitForV4QueueItemEditLock,
} from "#e2e/helpers/v4-composer-edit";
import {
  clickV4Stop,
  clickV4QueueItemDelete,
  dragV4QueueItemOnto,
  clickV4QueueItemEdit,
  getV4ComposerAttachments,
  getV4ComposerText,
  getV4PaneSnapshot,
  getV4QueueItems,
  isV4ComposerFocused,
  prepareV4ConversationE2E,
  pasteV4ComposerImageAttachment,
  sendV4Prompt,
  setV4ComposerText,
  waitForV4ComposerText,
  waitForV4Pane,
  waitForV4QueueCount,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

describe("v4 M4/B09 access control: queue single item management and frozen editing", () => {
  afterEach(async () => {
    const snapshot = await getV4PaneSnapshot();
    if (!snapshot.canStop) return;
    // Reason for repair: controlled stream will survive for 45 seconds across cases; failure to actively stop will cause the previous
    // The active runtime runs in parallel with the next draft and drains the remaining queue at the end, polluting the model/fixture.
    await clickV4Stop();
    await waitForV4Pane(
      (next) => !next.canStop,
      "queue operation case cleanup stop did not complete",
      30000,
    );
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Add one item to the queue while running → QueuePanel display → Delete → Clear the queue", async () => {
    await prepareV4ConversationE2E();

    // First round: controllable slow flow, keep running
    await sendV4Prompt("E2E_V4_QUEUE_SLOW slow response");
    await waitForV4TimelineContaining("V4_QUEUE_STREAMING", 45000);
    await waitForV4Pane(
      (s) => s.canStop && s.sessionId !== "draft" && s.sessionId !== null,
      "First turn did not enter running (canStop)",
      45000,
    );

    // running the second article in the post → join the team
    await sendV4Prompt("E2E_V4_QUEUE_ITEM queued question");
    await waitForV4QueueCount(1, 30000);
    const before = await getV4QueueItems();
    expect(before).toHaveLength(1);
    expect(before[0]!.text).toContain("E2E_V4_QUEUE_ITEM");

    // Delete the queue item → clear the queue
    const clicked = await clickV4QueueItemDelete(before[0]!.queueItemId);
    expect(clicked).toBe(true);
    await waitForV4QueueCount(0, 30000);
    expect(await getV4QueueItems()).toHaveLength(0);
  });

  it("B09/B09b/B09e: Bring pictures into the queue → Edit when there is a draft → Freeze in place → Send in place replacement after modification and restore the draft", async () => {
    await prepareV4ConversationE2E();

    await sendV4Prompt("E2E_V4_QUEUE_SLOW slow response");
    await waitForV4TimelineContaining("V4_QUEUE_STREAMING", 45000);
    await waitForV4Pane(
      (s) => s.canStop && s.sessionId !== "draft" && s.sessionId !== null,
      "First turn did not enter running (canStop)",
      45000,
    );

    await pasteV4ComposerImageAttachment("e2e-queue-edit.png");
    await sendV4Prompt("E2E_V4_QUEUE_ITEM queued original text");
    await waitForV4QueueCount(1, 30000);
    const before = await getV4QueueItems();
    expect(before[0]!.text).toContain("queued original text");
    const queueItemId = before[0]!.queueItemId;

    // B09: Composer can edit even if it already has a draft; the draft is temporarily saved in the editing state and conflicts will no longer be prompted.
    await setV4ComposerText("keep the existing draft");

    // The same event loop is connected twice to verify that the operation lock during the lock request takes effect before React re-renders.
    // Only enter the editing state once.
    // B09g: Start frame-by-frame sampling before a single click, and verify that the lock is in progress → Do not return to the normal line between local occupancy, and do not re-hang the queue.
    await browser.execute(startQueueEditVisualProbe, queueItemId);
    const clicked = await clickV4QueueItemEdit(queueItemId, 2);
    expect(clicked).toBe(true);
    await waitForV4ComposerEditState(
      (state) =>
        state?.kind === "queueItem" &&
        state.targetId === queueItemId &&
        state.state === "editing" &&
        state.hasCancel,
      "Queue item did not enter composer edit mode",
      30000,
    );
    // The queue item remains in place, displays "Editing Below", and hides this row of operations.
    const locked = await waitForV4QueueItemEditLock(
      queueItemId,
      (state) => state.locked && state.owner === "self",
      "Queue item was not frozen in place",
    );
    expect(locked.lockText.length).toBeGreaterThan(0);
    expect(locked.editAction).toBe(false);
    expect(locked.deleteAction).toBe(false);
    expect(locked.sendNowAction).toBe(false);
    expect(await getV4QueueItems()).toHaveLength(1);

    await browser.waitUntil(
      async () => {
        const text = await getV4ComposerText();
        const attachments = await getV4ComposerAttachments();
        return (
          text === "E2E_V4_QUEUE_ITEM queued original text" &&
          attachments.length === 1 &&
          // Bug reason: The media ref loaded from the queue does not reconstruct the local object URL, and the thumbnail may only be displayed
          // image fallback icon; using innerText to verify filename will misjudge attachments that are loaded and ready.
          attachments[0]?.uploadStatus === "ready"
        );
      },
      {
        timeout: 30000,
        timeoutMsg: "Edit mode did not fully load the queue item text and attachment",
      },
    );
    const visual = await browser.execute(finishQueueEditVisualProbe);
    await saveVisualEvidence("attachment", visual);
    expectQueueFreezeEditWithoutFlash(visual, {
      initialComposerText: "keep the existing draft",
      loadedText: "E2E_V4_QUEUE_ITEM queued original text",
    });
    expect(await isV4ComposerFocused()).toBe(true);

    await sendV4Prompt("E2E_V4_QUEUE_ITEM resubmit after editing");
    await waitForV4ComposerEditClosed(
      "Did not exit edit mode after editQueueItem succeeded",
      30000,
    );
    await browser.waitUntil(
      async () => {
        const items = await getV4QueueItems();
        return items.length === 1 && items[0]!.text.includes("resubmit after editing");
      },
      {
        timeout: 30000,
        timeoutMsg: "editQueueItem did not replace the queue item content in place",
      },
    );
    const after = await getV4QueueItems();
    // B09e: Replace in place, queueItemId and position remain unchanged.
    expect(after[0]?.queueItemId).toBe(queueItemId);
    expect((await getV4QueueItemEditLock(queueItemId)).locked).toBe(false);
    // After exiting the editing state, restore the original draft before entering.
    await waitForV4ComposerText(
      "keep the existing draft",
      "Original draft was not restored after editQueueItem succeeded",
      15000,
    );
    expect(await getV4ComposerAttachments()).toHaveLength(0);
  });

  for (const [label, text, theme, held] of [
    ["short", "E2E_V4_QUEUE_ITEM queued original text", "pixcode-light", false],
    [
      "multiline",
      "E2E_V4_QUEUE_ITEM line one\nline two\nline three\nline four\nline five",
      "pixcode-dark",
      true,
    ],
  ] as const) {
    it(`B09g: single queue-item frozen edit does not flicker: ${label} / ${theme} / ${held ? "held" : "running"}`, async () => {
      await prepareV4ConversationE2E();
      await browser.execute(setQueueTestTheme, theme);
      await sendV4Prompt("E2E_V4_QUEUE_SLOW slow response");
      await waitForV4TimelineContaining("V4_QUEUE_STREAMING", 45000);
      await sendV4Prompt(text);
      await waitForV4QueueCount(1, 30000);
      if (held) {
        await clickV4Stop();
        await waitForV4Pane((snapshot) => !snapshot.canStop, "held queue stop", 30000);
      }
      const [item] = await getV4QueueItems();
      await browser.execute(startQueueEditVisualProbe, item!.queueItemId);
      expect(await clickV4QueueItemEdit(item!.queueItemId)).toBe(true);
      await waitForV4QueueItemEditLock(
        item!.queueItemId,
        (state) => state.locked && state.owner === "self",
        "Single queue item was not frozen in place",
      );
      await waitForV4ComposerText(text, "Single queue edit mode did not load the original text");
      const visual = await browser.execute(finishQueueEditVisualProbe);
      await saveVisualEvidence(label, visual);
      expectQueueFreezeEditWithoutFlash(visual, { initialComposerText: "", loadedText: text });
      expect(await isV4ComposerFocused()).toBe(true);
      expect(await getV4QueueItems()).toHaveLength(1);
      // Unlock and restore the empty draft after cancellation before afterEach can stop the slow flow.
      await clickV4ComposerEditCancel();
      await waitForV4ComposerEditClosed(
        "Did not exit edit mode after cancelling the single queue edit",
      );
    });
  }

  it("B09g: Single queue freeze editing on mobile phone does not flash, dark and light themes and desktop drafts are isolated", async function () {
    this.timeout(180000);
    await prepareV4ConversationE2E();
    await sendV4Prompt("E2E_V4_QUEUE_SLOW slow response");
    await waitForV4TimelineContaining("V4_QUEUE_STREAMING", 45000);
    const taskId = (await getV4PaneSnapshot()).sessionId;
    await clickV4Stop();
    await waitForV4Pane(
      (snapshot) => !snapshot.canStop,
      "Stop the first turn before mobile pairing",
      30000,
    );
    const endpoint = process.env.PIXCODE_WEB_REMOTE_CONTROL_URL;
    if (!endpoint || !taskId) throw new Error("Missing mobile fixture / task");
    const pairingUrl = await obtainUnreadPairingUrl(new URL(endpoint).origin);
    const executablePath = process.env.PIXCODE_E2E_MOBILE_BROWSER_EXECUTABLE;
    const chrome = await chromium.launch({
      ...(executablePath ? { executablePath } : { channel: "chrome" }),
      headless: true,
    });
    try {
      const context = await chrome.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        locale: "zh-CN",
      });
      // WDIO automatically injects this build helper function, Playwright does not; making nested callbacks in shared sample functions serializable.
      await context.addInitScript({
        content:
          'globalThis.__name = (target, value) => Object.defineProperty(target, "name", { value, configurable: true });',
      });
      await seedMobileFixtureLogin(context);
      const page = await context.newPage();
      await openMobilePairingPage(page, pairingUrl, {
        artifactDir,
        caseMarker: "B09g",
        phase: "pairing",
        readySelector: '[data-testid="sidebar"], [data-mobile-page="chat"]',
      });
      await showMobileTaskHome(page);
      const toggles = page.getByTestId("virtual-project-toggle");
      for (let i = 0; i < (await toggles.count()); i++) {
        const toggle = toggles.nth(i);
        if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
      }
      await page.getByTestId(`task-item-${taskId}`).first().click();
      // Pairing time should not consume the controlled stream's run window.
      await sendV4Prompt("E2E_V4_QUEUE_SLOW slow response");
      await waitForV4Pane(
        (snapshot) => snapshot.canStop,
        "Start the slow stream before mobile editing",
        30000,
      );
      for (const theme of ["pixcode-light", "pixcode-dark"] as const) {
        await page.evaluate(setQueueTestTheme, theme);
        const text = `E2E_V4_QUEUE_ITEM ${theme}\nsecond line\nthird line`;
        await sendV4Prompt(text);
        await waitForV4QueueCount(1, 30000);
        const [item] = await getV4QueueItems();
        const edit = page.getByTestId(`v4-queue-item-edit-${item!.queueItemId}`);
        await edit.waitFor();
        // Freeze edits initiated by the mobile phone only enter the mobile composer; the original desktop draft must not be overwritten.
        await setV4ComposerText("desktop draft stays local");
        await page.evaluate(startQueueEditVisualProbe, item!.queueItemId);
        await edit.click();
        await page.waitForFunction((expected) => {
          const element = document.querySelector<HTMLElement>(
            '[data-testid="v4-composer-input"]',
          ) as (HTMLElement & { __pixcodeLexicalInputE2E?: { getText(): string } }) | null;
          return element?.__pixcodeLexicalInputE2E?.getText() === expected;
        }, text);
        await page
          .locator(`[data-queue-item-id="${item!.queueItemId}"][data-edit-locked="true"]`)
          .waitFor();
        const visual = await page.evaluate(finishQueueEditVisualProbe);
        await saveVisualEvidence(`mobile-${theme}`, visual);
        expectQueueFreezeEditWithoutFlash(visual, { initialComposerText: "", loadedText: text });
        // The desktop sees the lock held by the other device, and its own drafts remain unchanged.
        await waitForV4QueueItemEditLock(
          item!.queueItemId,
          (state) => state.locked && state.owner === "other",
          "Desktop did not show the edit lock held by mobile",
        );
        expect(await getV4ComposerText()).toBe("desktop draft stays local");
        // The phone cancels editing to release the lock, then deletes the current round of queue items, and the next topic restarts from a single queue.
        await page.getByTestId("v4-composer-edit-cancel").click();
        await waitForV4QueueItemEditLock(
          item!.queueItemId,
          (state) => state.exists && !state.locked,
          "The lock was not released after mobile cancelled",
        );
        expect(await clickV4QueueItemDelete(item!.queueItemId)).toBe(true);
        await waitForV4QueueCount(0, 30000);
        await setV4ComposerText("");
      }
    } finally {
      await chrome.close();
    }
  });

  it("B09n: Cancel during editing → Unlock and restore the original draft, the queue content and position remain unchanged", async () => {
    await prepareV4ConversationE2E();

    await sendV4Prompt("E2E_V4_QUEUE_SLOW slow response");
    await waitForV4TimelineContaining("V4_QUEUE_STREAMING", 45000);
    await waitForV4Pane(
      (s) => s.canStop && s.sessionId !== "draft" && s.sessionId !== null,
      "First turn did not enter running (canStop)",
      45000,
    );

    await sendV4Prompt("E2E_V4_QUEUE_ITEM first question");
    await waitForV4QueueCount(1, 30000);
    await sendV4Prompt("E2E_V4_QUEUE_ITEM question with edit cancelled");
    await waitForV4QueueCount(2, 30000);
    const before = await getV4QueueItems();
    const target = before[1]!;
    await setV4ComposerText("keep the existing draft");

    expect(await clickV4QueueItemEdit(target.queueItemId)).toBe(true);
    await waitForV4ComposerEditState(
      (state) => state?.kind === "queueItem" && state.targetId === target.queueItemId,
      "Queue item did not enter composer edit mode",
      30000,
    );
    await waitForV4ComposerText(
      "E2E_V4_QUEUE_ITEM question with edit cancelled",
      "Edit mode did not load the original queue item text",
      15000,
    );
    await setV4ComposerText("E2E_V4_QUEUE_ITEM changed but cancelled");

    await clickV4ComposerEditCancel();
    await waitForV4ComposerEditClosed("Did not exit edit mode after cancellation");
    await waitForV4ComposerText(
      "keep the existing draft",
      "Original draft was not restored after cancellation",
      15000,
    );
    await waitForV4QueueItemEditLock(
      target.queueItemId,
      (state) => !state.locked && state.editAction && state.deleteAction,
      "Queue item was not unlocked after cancellation",
    );
    const after = await getV4QueueItems();
    expect(after.map((item) => item.queueItemId)).toEqual(before.map((item) => item.queueItemId));
    expect(after[1]!.text).toContain("question with edit cancelled");
    expect(after[1]!.text).not.toContain("changed but cancelled");
  });

  it("Two items are added to the queue while running → drag the second item to the first item → order exchange (reorderQueueItem)", async () => {
    await prepareV4ConversationE2E();

    await sendV4Prompt("E2E_V4_QUEUE_SLOW slow response");
    await waitForV4TimelineContaining("V4_QUEUE_STREAMING", 45000);
    await waitForV4Pane(
      (s) => s.canStop && s.sessionId !== "draft" && s.sessionId !== null,
      "First turn did not enter running (canStop)",
      45000,
    );

    // Two queues are added in sequence during running.
    await sendV4Prompt("E2E_V4_QUEUE_ITEM first question");
    await waitForV4QueueCount(1, 30000);
    await sendV4Prompt("E2E_V4_QUEUE_ITEM second question");
    await waitForV4QueueCount(2, 30000);

    const before = await getV4QueueItems();
    expect(before).toHaveLength(2);
    expect(before[0]!.text).toContain("first question");
    expect(before[1]!.text).toContain("second question");
    const secondId = before[1]!.queueItemId;

    // Dragging only emits reorderQueueItem; sequential updates must come from the CLI projection reflow.
    await dragV4QueueItemOnto(secondId, before[0]!.queueItemId);
    await browser.waitUntil(
      async () => {
        const items = await getV4QueueItems();
        return items.length === 2 && items[0]!.queueItemId === secondId;
      },
      { timeout: 30000, timeoutMsg: "The second item was not dragged to the queue head" },
    );
    const after = await getV4QueueItems();
    expect(after).toHaveLength(2);
    expect(after[0]!.queueItemId).toBe(secondId);
    expect(after[0]!.text).toContain("second question");
    expect(after[1]!.text).toContain("first question");
  });
});

const artifactDir = resolve(process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/queue-edit");

async function saveVisualEvidence(label: string, samples: unknown) {
  await mkdir(artifactDir, { recursive: true });
  await writeFile(
    resolve(artifactDir, `queue-edit-${label}.json`),
    JSON.stringify(samples, null, 2),
  );
}

function setQueueTestTheme(theme: string) {
  const actions = (window as Window & { __testActions?: { setTheme(theme: string): void } })
    .__testActions;
  if (!actions) throw new Error("Missing theme test entry");
  actions.setTheme(theme);
}
