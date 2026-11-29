// PA158: Real approval, risk check, mixed plan queue and queue item freeze editing.
import { mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import { clearAppData, DEFAULT_WORKSPACE } from "#e2e/helpers/desktop-app";
import { resolveE2ERuntimePath } from "#e2e/helpers/e2e-runtime-paths";
import {
  clickV4ComposerEditCancel,
  openV4QueueItemEditInComposer,
  waitForV4ComposerEditClosed,
  waitForV4QueueItemEditLock,
} from "#e2e/helpers/v4-composer-edit";
import {
  getV4ConfigProjection,
  getV4ModelConfig,
  getV4QueueItems,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4ComposerText,
  waitForV4ComposerSelectionReady,
  switchV4Mode,
  waitForV4PermissionDialog,
  waitForV4QueueCount,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const CASE = "conversation-session-permission-full-access";
const DIRECTORY = resolveE2ERuntimePath(CASE);

describe("PA158 Approval Full Access", () => {
  before(async () => {
    await mkdir(DIRECTORY, { recursive: true });
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
    await rm(DIRECTORY, { recursive: true, force: true });
  });
  for (const target of ["guarded", "yolo"] as const)
    it(`Approval switches to ${target}; queue edits and new sessions inherit the selected permission`, async () => {
      await rm(join(DIRECTORY, "output.txt"), { force: true });
      // The new isolation HOME will first enter the career guidance and complete the preparation according to the real UI. Business snapshots cannot be forged.
      await browser.waitUntil(
        async () =>
          browser.execute(() =>
            Boolean(
              document.querySelector(
                '[data-testid="onboarding-page"],[data-testid="login-use-api-key-button"],[data-testid^="v4-session-pane-"]',
              ),
            ),
          ),
        { timeout: 30000 },
      );
      const onboarding = await $('[data-testid="onboarding-page"]');
      if (await onboarding.isExisting()) {
        for (let step = 0; step < 3; step += 1) {
          await $(
            // The Chinese alternative below matches the zh-CN locale resource.
            '//main[@data-testid="onboarding-page"]//button[normalize-space()="Skip" or normalize-space()="跳过"]',
          ).click();
        }
        await onboarding.waitForExist({ reverse: true });
      }
      await prepareV4ConversationE2E({ skipProvider: true });
      // There can also be uncategorized tasks in the same directory; create them from the project entrance to ensure that the two sessions before and after them indeed belong to the same project.
      await startDraftFromProject(DEFAULT_WORKSPACE);
      await prepareV4ConversationE2E();
      await switchV4Mode("build");
      await sendV4Prompt("E2E_PA158_MAIN run a write-file operation that requires confirmation");
      await waitForV4TimelineContaining("E2E_PA158_RUNNING");
      await switchV4Mode("plan");
      await sendV4Prompt("E2E_PA158_QUEUE_PLAN");
      await waitForV4QueueCount(1);
      await $('[data-testid="v4-composer-plan-marker"] button').click();
      // Edit menu has been hidden, old steps will time out before authorization; use optional guarded to preserve mixed permissions and Plan scenarios.
      await switchV4Mode("guarded");
      expect(await getV4ConfigProjection()).toMatchObject({ mode: "guarded", planEnabled: false });
      await sendV4Prompt("E2E_PA158_QUEUE_GUARDED");
      await waitForV4QueueCount(2);
      const queue = await getV4QueueItems();
      await switchV4Mode("plan");
      await waitForV4PermissionDialog();
      const submitMode = await $('[data-testid="permission-allow-switch"]');
      await submitMode.waitForDisplayed();
      const picker = await $('[data-testid="permission-target-picker"]');
      expect(await picker.getAttribute("data-mode")).toBe("guarded");
      const beforeConfirmation = await getV4ModelConfig();
      const assertApprovalStillPending = async () => {
        expect(await submitMode.isDisplayed()).toBe(true);
        expect(await getV4ModelConfig()).toEqual(beforeConfirmation);
        expect(await getV4ConfigProjection()).toMatchObject({
          mode: "guarded",
          planEnabled: true,
        });
        expect(await getV4QueueItems()).toEqual(queue);
        await expect(readFile(join(DIRECTORY, "output.txt"), "utf8")).rejects.toMatchObject({
          code: "ENOENT",
        });
      };
      if (process.env.PIXCODE_E2E_ARTIFACT_DIR) {
        await browser.saveScreenshot(
          join(process.env.PIXCODE_E2E_ARTIFACT_DIR, "permission-full-access.png"),
        );
      }
      if (target === "yolo") {
        await picker.click();
        await $('[data-testid="permission-target-yolo"]').click();
        await assertApprovalStillPending();
        await submitMode.click();
        await $('[data-testid="yolo-confirmation-dialog"]').waitForDisplayed();
        expect(await $('[data-testid="yolo-confirmation-confirm"]').isEnabled()).toBe(false);
        await $('[data-testid="yolo-confirmation-risk"]').click();
        await assertApprovalStillPending();
        await $('[data-testid="yolo-confirmation-cancel"]').click();
        await $('[data-testid="yolo-confirmation-dialog"]').waitForDisplayed({ reverse: true });
        await assertApprovalStillPending();
        await submitMode.click();
        await $('[data-testid="yolo-confirmation-dialog"]').waitForDisplayed();
        expect(await $('[data-testid="yolo-confirmation-confirm"]').isEnabled()).toBe(false);
        await $('[data-testid="yolo-confirmation-risk"]').click();
        await assertApprovalStillPending();
        await $('[data-testid="yolo-confirmation-confirm"]').click();
      } else await submitMode.click();
      await waitForV4TimelineContaining("E2E_PA158_DONE");
      expect(await readFile(resolveE2ERuntimePath(CASE, "output.txt"), "utf8")).toBe(
        "E2E_PA158_TOOL_RESULT\n",
      );
      expect(await getV4QueueItems()).toEqual(queue);
      expect(await getV4ConfigProjection()).toMatchObject({ mode: target, planEnabled: true });
      // PA158-05: When editing a queue item, it freezes in place, and the toolbar loads the updated permissions and respective plans of the item record;
      // After cancellation, the queue remains unchanged and the toolbar returns to the draft configuration before entering the editing state.
      const draftConfig = await getV4ConfigProjection();
      await openV4QueueItemEditInComposer(queue[0]!.queueItemId);
      await waitForV4ComposerText(
        "E2E_PA158_QUEUE_PLAN",
        "First item edit mode did not load the original text",
      );
      expect(await getV4ConfigProjection()).toMatchObject({ mode: target, planEnabled: true });
      expect(await getV4QueueItems()).toHaveLength(2);
      await clickV4ComposerEditCancel();
      await waitForV4ComposerEditClosed(
        "Did not exit edit mode after cancelling the first item edit",
      );
      await openV4QueueItemEditInComposer(queue[1]!.queueItemId);
      await waitForV4ComposerText(
        "E2E_PA158_QUEUE_GUARDED",
        "Second item edit mode did not load the original text",
      );
      expect(await getV4ConfigProjection()).toMatchObject({ mode: target, planEnabled: false });
      await clickV4ComposerEditCancel();
      await waitForV4ComposerEditClosed(
        "Did not exit edit mode after cancelling the second item edit",
      );
      // After cancellation, releaseQueueItemEdit asynchronously returns to the projection; the line still displays "Editing Below" before the lock disappears.
      await waitForV4QueueItemEditLock(
        queue[1]!.queueItemId,
        (state) => state.exists && !state.locked,
        "The lock was not released after cancelling the second item edit",
      );
      expect(await getV4ConfigProjection()).toMatchObject({
        mode: draftConfig.mode,
        planEnabled: draftConfig.planEnabled,
      });
      expect(await getV4QueueItems()).toEqual(queue);
      await startDraftFromProject(DEFAULT_WORKSPACE);
      await waitForV4ComposerSelectionReady();
      expect(await getV4ConfigProjection()).toMatchObject({ mode: target, planEnabled: false });
      expect((await getV4ModelConfig()).model).toBe(beforeConfirmation.model);
    });
});
