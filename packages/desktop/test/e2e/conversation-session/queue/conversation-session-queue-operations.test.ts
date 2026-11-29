import { setRendererViewport, clearRendererViewport } from "#e2e/helpers/renderer-viewport";
import { join } from "node:path";
import { releaseControlledReplay, waitForControlledReplay } from "#e2e/helpers/controlled-replay";
import {
  approveV4Permission,
  waitForV4PermissionDialogInComposerDock,
  waitForV4AssistantMessageContaining,
} from "#e2e/helpers/v4-conversation";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  E2E_REPLY_TOKEN,
  clickV4Stop,
  getV4ComposerText,
  setV4ComposerText,
  dragV4QueueItemOnto,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4ConversationState,
  waitForV4ComposerText,
} from "#e2e/helpers/v4-conversation";
import {
  clickQueueRemove,
  getQueueItems,
  waitForQueueCount,
  waitForQueueOrderContaining,
} from "#e2e/helpers/conversation-session-queue";
import { countUpstreamRequestsContaining } from "#e2e/helpers/conversation-session-network";
import {
  getV4QueueItemEditLock,
  openV4QueueItemEditInComposer,
  waitForV4ComposerEditClosed,
  waitForV4QueueItemEditLock,
} from "#e2e/helpers/v4-composer-edit";

describe("Session Area Held Queue Operation E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("held queue freezes editing in place, rearranges and deletes other items, retains the edited content, and submits in-place replacement without triggering a model request", async function () {
    this.timeout(180000);

    await prepareV4ConversationE2E();

    const runId = Date.now();
    const runningPrompt = `E2E_SLOW_STREAM E2E_QUEUE_OPS_RUNNING_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(runningPrompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after the first held-queue operation send",
    );
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "First held-queue operation turn did not enter streaming",
      30000,
    );

    const firstQueuedPrompt = `E2E_QUEUE_OPS_FIRST_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    const secondQueuedPrompt = `E2E_QUEUE_OPS_SECOND_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    const thirdQueuedPrompt = `E2E_QUEUE_OPS_THIRD_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;

    await sendV4Prompt(firstQueuedPrompt);
    await waitForQueueCount(1);
    await sendV4Prompt(secondQueuedPrompt);
    await waitForQueueCount(2);
    await sendV4Prompt(thirdQueuedPrompt);
    let queue = await waitForQueueCount(3);
    expect(queue.map((item) => item.content)).toEqual([
      firstQueuedPrompt,
      secondQueuedPrompt,
      thirdQueuedPrompt,
    ]);

    await clickV4Stop();
    await waitForV4ConversationState(
      (snapshot) => snapshot.state !== "streaming" && snapshot.queueCount === 3,
      "Did not retain the 3 queue items after the held-queue operation stop",
      30000,
    );

    queue = await getQueueItems();
    const firstId = queue[0]?.id;
    const secondId = queue[1]?.id;
    const thirdId = queue[2]?.id;
    if (!firstId || !secondId || !thirdId) {
      throw new Error(`Queue item id is missing: ${JSON.stringify(queue)}`);
    }

    const editedSecondPrompt = `E2E_QUEUE_OPS_SECOND_EDITED_${runId}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    const editedRequestsBefore = await countUpstreamRequestsContaining(
      `E2E_QUEUE_OPS_SECOND_EDITED_${runId}`,
    );
    // Queue items are frozen in place during editing (docs/ui/composer-edit-mode.md), and composer loads the original text.
    await openV4QueueItemEditInComposer(secondId);
    await waitForV4ComposerText(secondQueuedPrompt, "Edit mode did not load the original text");
    queue = await waitForQueueCount(3);
    expect(queue.map((item) => item.id)).toEqual([firstId, secondId, thirdId]);
    // The editing state is entered after lock ACK; editLock then arrives via projection and needs to wait instead of reading once.
    await waitForV4QueueItemEditLock(
      secondId,
      (state) => state.locked,
      "Edited item did not show the edit lock",
    );
    await setV4ComposerText(editedSecondPrompt);
    expect(await countUpstreamRequestsContaining(`E2E_QUEUE_OPS_SECOND_EDITED_${runId}`)).toBe(
      editedRequestsBefore,
    );

    // Items other than frozen items can still be reordered; editing content is not affected.
    await dragV4QueueItemOnto(thirdId, firstId);
    queue = await waitForQueueOrderContaining(
      [`E2E_QUEUE_OPS_THIRD_${runId}`, `E2E_QUEUE_OPS_FIRST_${runId}`],
      "Reordering queue items changed more than the queue order",
    );
    expect(queue.map((item) => item.id)).toEqual([thirdId, firstId, secondId]);
    expect(await getV4ComposerText()).toBe(editedSecondPrompt);

    const removedRequestsBefore = await countUpstreamRequestsContaining(
      `E2E_QUEUE_OPS_FIRST_${runId}`,
    );
    await clickQueueRemove(firstId);
    queue = await waitForQueueCount(2);
    expect(queue.map((item) => item.id)).toEqual([thirdId, secondId]);
    expect(queue.map((item) => item.content).join("\n")).not.toContain(
      `E2E_QUEUE_OPS_FIRST_${runId}`,
    );
    expect(await getV4ComposerText()).toBe(editedSecondPrompt);
    expect(await countUpstreamRequestsContaining(`E2E_QUEUE_OPS_FIRST_${runId}`)).toBe(
      removedRequestsBefore,
    );

    // Submit for editing: replace second in place, the ID and position remain unchanged; consumption is not triggered under held queue.
    await sendV4Prompt(editedSecondPrompt);
    await waitForV4ComposerEditClosed(
      "Did not exit edit mode after submitting the held-queue edit",
      30000,
    );
    queue = await waitForQueueOrderContaining(
      [`E2E_QUEUE_OPS_THIRD_${runId}`, `E2E_QUEUE_OPS_SECOND_EDITED_${runId}`],
      "Queue item was not replaced in place after the edit submission",
    );
    expect(queue.map((item) => item.id)).toEqual([thirdId, secondId]);
    expect((await getV4QueueItemEditLock(secondId)).locked).toBe(false);
    await waitForV4ComposerText(
      "",
      "Original draft (empty) was not restored after the edit submission",
    );
    expect(await countUpstreamRequestsContaining(`E2E_QUEUE_OPS_SECOND_EDITED_${runId}`)).toBe(
      editedRequestsBefore,
    );
  });
  for (const kind of ["permission", "question"] as const) {
    it(`An existing queue can still be deleted in the ${kind} blocked state and stays visible in wide and narrow viewports`, async function () {
      this.timeout(180000);
      await prepareV4ConversationE2E();
      const marker = `E2E_QUEUE_OPS_BLOCK_${kind.toUpperCase()}`;
      const fixtureId = `queue-block-${kind}`;
      await sendV4Prompt(marker);
      await waitForControlledReplay(fixtureId);
      await sendV4Prompt(`E2E_QUEUE_OPS_KEEP_${kind}`);
      await waitForQueueCount(1);
      await sendV4Prompt(`E2E_QUEUE_OPS_DELETE_${kind}`);
      const queue = await waitForQueueCount(2);
      await releaseControlledReplay(fixtureId);
      if (kind === "permission") {
        expect((await waitForV4PermissionDialogInComposerDock()).composerHidden).toBe(true);
      } else {
        await $('[data-elicitation-dialog-body="true"]').waitForDisplayed({ timeout: 30000 });
      }
      const queueElement = $('[data-testid="v4-queue"]');
      await queueElement.waitForDisplayed({ timeout: 10000 });
      try {
        await setRendererViewport(900, 900);
        await queueElement.waitForDisplayed();
        await browser.saveScreenshot(
          join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, `${fixtureId}-narrow.png`),
        );
        const remove = $(`[data-testid="v4-queue-item-delete-${queue[1]!.id}"]`);
        await remove.waitForDisplayed();
        expect(await remove.isClickable()).toBe(true);
        expect(
          await browser.execute((id) => {
            const rect = document
              .querySelector(`[data-testid="v4-queue-item-delete-${id}"]`)
              ?.getBoundingClientRect();
            return Boolean(
              rect &&
              rect.left >= 0 &&
              rect.right <= innerWidth &&
              rect.top >= 0 &&
              rect.bottom <= innerHeight,
            );
          }, queue[1]!.id),
        ).toBe(true);
        await remove.click();
        expect((await waitForQueueCount(1))[0]!.id).toBe(queue[0]!.id);
      } finally {
        await clearRendererViewport();
      }
      // The React queue node is still true even if null is rendered; record the real parent node, check and exit with the blank after deleting the last item.
      await browser.execute(() => {
        document
          .querySelector('[data-testid="v4-queue"]')
          ?.parentElement?.setAttribute("data-e2e-queue-wrapper", "true");
      });
      await $(`[data-testid="v4-queue-item-delete-${queue[0]!.id}"]`).click();
      await waitForQueueCount(0);
      expect(await $('[data-e2e-queue-wrapper="true"]').isExisting()).toBe(false);
      if (kind === "permission") {
        expect(await approveV4Permission()).toBe(true);
      } else {
        await $('[data-elicitation-dialog-body="true"] textarea').setValue("Continue verification");
        const buttons = await $$('[data-elicitation-dialog-footer="true"] button');
        let submitted = false;
        for (const button of buttons) {
          // The Chinese alternative below matches the zh-CN locale resource.
          if (/^(Submit|提交)$/.test((await button.getText()).trim())) {
            await button.click();
            submitted = true;
            break;
          }
        }
        expect(submitted).toBe(true);
      }
      await waitForQueueCount(0);
      await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN, 60000);
      expect(await countUpstreamRequestsContaining(`E2E_QUEUE_OPS_DELETE_${kind}`)).toBe(0);
    });
  }
});
