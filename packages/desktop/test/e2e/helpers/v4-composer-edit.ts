// Composer edit mode E2E primitives (docs/ui/composer-edit-mode.md).
// Editing the last message and editing queued messages both reuse the bottom composer: status reads data-* of TID_V4_COMPOSER_EDIT_BAR,
// The original position holder reads TID_V4_EDIT_IN_COMPOSER_HINT / TID_V4_QUEUE_ITEM_EDIT_LOCK.
// This file only depends on desktop-app and test-ids for reuse by v4-conversation.ts without forming a circular dependency.
import {
  TID_CONFIRM_DIALOG_CONFIRM,
  TID_V4_COMPOSER,
  TID_V4_COMPOSER_EDIT_APPLY_QUEUE_DIALOG,
  TID_V4_COMPOSER_EDIT_BAR,
  TID_V4_COMPOSER_EDIT_CANCEL,
  TID_V4_COMPOSER_EDIT_SWITCH_DIALOG,
  TID_V4_EDIT,
  TID_V4_EDIT_IN_COMPOSER_HINT,
  TID_V4_QUEUE_ITEM_EDIT,
  TID_V4_QUEUE_ITEM_EDIT_LOCK,
  TID_V4_QUEUE_ITEM_RELEASE_EDIT,
  testId,
} from "@pixcode/shared/test-ids";
import { clickTestIdByDom } from "./desktop-app.js";

export type V4ComposerEditTargetKind = "userQuery" | "queueItem";

export interface V4ComposerEditState {
  kind: V4ComposerEditTargetKind | null;
  targetId: string | null;
  state: "editing" | "invalid" | null;
  invalidReason: string | null;
  text: string;
  hasCancel: boolean;
}

/** Read the composer editing state status bar; return null when not in editing state. */
export function getV4ComposerEditState(): Promise<V4ComposerEditState | null> {
  return browser.execute(
    (barTestId, cancelTestId) => {
      const bar = document.querySelector<HTMLElement>(`[data-testid="${barTestId}"]`);
      if (!bar) return null;
      const kind = bar.getAttribute("data-edit-target-kind");
      const state = bar.getAttribute("data-edit-state");
      return {
        kind: kind === "userQuery" || kind === "queueItem" ? kind : null,
        targetId: bar.getAttribute("data-edit-target-id"),
        state: state === "editing" || state === "invalid" ? state : null,
        invalidReason: bar.getAttribute("data-edit-invalid-reason"),
        text: (bar.innerText || "").replace(/\u00a0/g, " ").trim(),
        hasCancel: Boolean(bar.querySelector(`[data-testid="${cancelTestId}"]`)),
      };
    },
    TID_V4_COMPOSER_EDIT_BAR,
    TID_V4_COMPOSER_EDIT_CANCEL,
  );
}

export async function waitForV4ComposerEditState(
  predicate: (state: V4ComposerEditState | null) => boolean,
  timeoutMsg: string,
  timeout = 15000,
): Promise<V4ComposerEditState | null> {
  let latest: V4ComposerEditState | null = null;
  try {
    await browser.waitUntil(
      async () => {
        latest = await getV4ComposerEditState();
        return predicate(latest);
      },
      { timeout, timeoutMsg },
    );
  } catch (error) {
    throw new Error(`${timeoutMsg}: ${JSON.stringify(latest)}`, { cause: error });
  }
  return latest;
}

/** Wait for composer to exit the editing state (the status bar disappears). */
export async function waitForV4ComposerEditClosed(timeoutMsg: string, timeout = 15000) {
  await waitForV4ComposerEditState((state) => state === null, timeoutMsg, timeout);
}

/** Click "Cancel" on the status bar. The editing mode does not support Esc to cancel. Only buttons are used here. */
export async function clickV4ComposerEditCancel() {
  await clickTestIdByDom(TID_V4_COMPOSER_EDIT_CANCEL, {
    timeout: 15000,
    timeoutMsg: "Composer edit mode has no clickable cancel button",
  });
}

/** When switching the target during editing and there are changes, confirm the discard and switch. */
export async function confirmV4ComposerEditSwitch() {
  await clickTestIdByDom(TID_CONFIRM_DIALOG_CONFIRM, {
    timeout: 15000,
    timeoutMsg: "The composer edit-mode switch confirmation dialog has no confirm button",
  });
}

/** After the edit is submitted, the "Does it also apply to all queued messages" pop-up window appears and its visible text is returned. */
export async function waitForV4ComposerEditApplyQueueDialog(timeout = 15000): Promise<string> {
  let text = "";
  await browser.waitUntil(
    async () => {
      text = await browser.execute((dialogTestId) => {
        const dialog = document.querySelector<HTMLElement>(`[data-testid="${dialogTestId}"]`);
        return dialog ? (dialog.innerText || "").trim() : "";
      }, TID_V4_COMPOSER_EDIT_APPLY_QUEUE_DIALOG);
      return text.length > 0;
    },
    {
      timeout,
      timeoutMsg:
        "The 'Apply to all queued messages' dialog did not appear after submitting the edit",
    },
  );
  return text;
}

/** Select "Apply to queued messages" (pop-up confirmation button). */
export async function confirmV4ComposerEditApplyQueue() {
  await clickTestIdByDom(TID_CONFIRM_DIALOG_CONFIRM, {
    timeout: 15000,
    timeoutMsg: "The 'Apply to all queued messages' dialog has no confirm button",
  });
}

export function hasV4ComposerEditSwitchDialog(): Promise<boolean> {
  return browser.execute(
    (dialogTestId) => Boolean(document.querySelector(`[data-testid="${dialogTestId}"]`)),
    TID_V4_COMPOSER_EDIT_SWITCH_DIALOG,
  );
}

/** The placeholder and edit entry status of the edited user line. */
export function getV4UserRowEditHint(
  rowId: string,
): Promise<{ hint: boolean; hintText: string; editAction: boolean }> {
  return browser.execute(
    (hintTestId, editTestId) => {
      const hint = document.querySelector<HTMLElement>(`[data-testid="${hintTestId}"]`);
      return {
        hint: Boolean(hint),
        hintText: (hint?.innerText || "").trim(),
        editAction: Boolean(document.querySelector(`[data-testid="${editTestId}"]`)),
      };
    },
    testId(TID_V4_EDIT_IN_COMPOSER_HINT, rowId),
    testId(TID_V4_EDIT, rowId),
  );
}

export async function clickV4UserRowEditHint(rowId: string) {
  await clickTestIdByDom(testId(TID_V4_EDIT_IN_COMPOSER_HINT, rowId), {
    timeout: 15000,
    timeoutMsg: `User row has no 'Editing below' placeholder: rowId=${rowId}`,
  });
}

export interface V4QueueItemEditLockState {
  exists: boolean;
  locked: boolean;
  owner: "self" | "other" | null;
  lockText: string;
  releasable: boolean;
  editAction: boolean;
  deleteAction: boolean;
  sendNowAction: boolean;
}

/** Read the edit lock projection and operation entry of the queue item. */
export function getV4QueueItemEditLock(queueItemId: string): Promise<V4QueueItemEditLockState> {
  return browser.execute(
    (id, lockTestId, releaseTestId) => {
      const item = document.querySelector<HTMLElement>(`li[data-queue-item-id="${id}"]`);
      const lock = document.querySelector<HTMLElement>(`[data-testid="${lockTestId}"]`);
      const owner = lock?.getAttribute("data-edit-lock-owner");
      const enabled = (testIdValue: string) => {
        const button = document.querySelector<HTMLButtonElement>(`[data-testid="${testIdValue}"]`);
        return Boolean(
          button && !button.disabled && button.getAttribute("aria-disabled") !== "true",
        );
      };
      return {
        exists: Boolean(item),
        locked: item?.getAttribute("data-edit-locked") === "true",
        owner: owner === "self" || owner === "other" ? owner : null,
        lockText: (lock?.innerText || "").trim(),
        releasable: enabled(releaseTestId),
        editAction: enabled(`v4-queue-item-edit-${id}`),
        deleteAction: enabled(`v4-queue-item-delete-${id}`),
        sendNowAction: enabled(`v4-queue-item-send-now-${id}`),
      };
    },
    queueItemId,
    testId(TID_V4_QUEUE_ITEM_EDIT_LOCK, queueItemId),
    testId(TID_V4_QUEUE_ITEM_RELEASE_EDIT, queueItemId),
  );
}

export async function waitForV4QueueItemEditLock(
  queueItemId: string,
  predicate: (state: V4QueueItemEditLockState) => boolean,
  timeoutMsg: string,
  timeout = 30000,
): Promise<V4QueueItemEditLockState> {
  let latest: V4QueueItemEditLockState | null = null;
  try {
    await browser.waitUntil(
      async () => {
        latest = await getV4QueueItemEditLock(queueItemId);
        return predicate(latest);
      },
      { timeout, timeoutMsg },
    );
  } catch (error) {
    throw new Error(`${timeoutMsg}: ${JSON.stringify(latest)}`, { cause: error });
  }
  if (!latest) throw new Error(`${timeoutMsg}: queue item edit lock state is empty`);
  return latest;
}

/** Manually "unlock" locks held by other windows or devices. */
export async function clickV4QueueItemReleaseEdit(queueItemId: string) {
  await clickTestIdByDom(testId(TID_V4_QUEUE_ITEM_RELEASE_EDIT, queueItemId), {
    timeout: 15000,
    timeoutMsg: `Queue item has no clickable release button: ${queueItemId}`,
  });
}

/**
 * Click the editing entry of latest user query, wait for composer to enter userQuery editing state, and return rowId.
 * Reason for repair (the root cause of the inline editing period is inherited): compact success will first project the success marker and then clear the active
 * work; the old edit action between two frames may be briefly visible and then removed by canEdit. Only here if the entrance still exists
 * Try clicking again. The success criterion is that the status bar enters editing, not "the button is clicked".
 */
export async function openLatestV4UserQueryEditInComposer(timeout = 15000): Promise<string> {
  let lastClickedRowId: string | null = null;
  let lastClickedAt = 0;
  let rowId: string | null = null;
  await browser.waitUntil(
    async () => {
      const state = await getV4ComposerEditState();
      if (state?.kind === "userQuery" && state.state === "editing" && state.targetId) {
        rowId = state.targetId;
        return true;
      }
      const actionRowId = await browser.execute((editPrefix) => {
        const pattern = new RegExp(`^${editPrefix}-(\\d+)$`);
        const action = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]"))
          .filter((candidate) => pattern.test(candidate.dataset.testid ?? ""))
          .at(-1);
        return pattern.exec(action?.dataset.testid ?? "")?.[1] ?? null;
      }, TID_V4_EDIT);
      if (!actionRowId) return false;
      const now = Date.now();
      if (lastClickedRowId !== actionRowId || now - lastClickedAt >= 500) {
        lastClickedRowId = actionRowId;
        lastClickedAt = now;
        await clickTestIdByDom(testId(TID_V4_EDIT, actionRowId), {
          timeout: 2000,
          timeoutMsg: `v4 edit button disappeared when the projection settled: rowId=${actionRowId}`,
        }).catch(() => undefined);
      }
      return false;
    },
    { timeout, interval: 100, timeoutMsg: "latest user query did not enter composer edit mode" },
  );
  if (!rowId) throw new Error("latest user query edit mode is missing rowId");
  return rowId;
}

/** Click the user row editing entry (press rowId) and wait for composer to enter the editing state of the row. */
export async function openV4UserQueryEditInComposer(rowId: string, timeout = 15000) {
  await clickTestIdByDom(testId(TID_V4_EDIT, rowId), {
    timeout,
    timeoutMsg: `User row has no clickable edit button: rowId=${rowId}`,
  });
  await waitForV4ComposerEditState(
    (state) => state?.kind === "userQuery" && state.targetId === rowId && state.state === "editing",
    `User row did not enter composer edit mode: rowId=${rowId}`,
    timeout,
  );
}

/** Click the queue item editing entry and wait for lock accepted before composer enters the queueItem editing state. */
export async function openV4QueueItemEditInComposer(queueItemId: string, timeout = 30000) {
  await clickTestIdByDom(testId(TID_V4_QUEUE_ITEM_EDIT, queueItemId), {
    timeout: 15000,
    timeoutMsg: `Queue item has no clickable edit button: ${queueItemId}`,
  });
  await waitForV4ComposerEditState(
    (state) =>
      state?.kind === "queueItem" && state.targetId === queueItemId && state.state === "editing",
    `Queue item did not enter composer edit mode: ${queueItemId}`,
    timeout,
  );
}

/** Delete the index attachment in composer (editing mode and normal draft share the same attachment list). */
export async function removeV4ComposerAttachmentAt(index: number) {
  const removed = await browser.execute(
    (composerTestId, targetIndex) => {
      const composer = document.querySelector<HTMLElement>(`[data-testid="${composerTestId}"]`);
      const buttons = Array.from(
        composer?.querySelectorAll<HTMLButtonElement>("[data-composer-attachment-remove]") ?? [],
      );
      const button = buttons[targetIndex];
      button?.click();
      return Boolean(button);
    },
    TID_V4_COMPOSER,
    index,
  );
  if (!removed) throw new Error(`Composer has no delete button for attachment ${index}`);
}
