import {
  TID_CHAT_QUEUE_DRAG_HANDLE,
  TID_CHAT_QUEUE_EDIT_BUTTON,
  TID_CHAT_QUEUE_EDIT_INPUT,
  TID_CHAT_QUEUE_EDIT_SAVE_BUTTON,
  TID_CHAT_QUEUE_ITEM,
  TID_CHAT_QUEUE_ITEM_CONTENT,
  TID_CHAT_QUEUE_PANEL,
  TID_CHAT_QUEUE_REMOVE_BUTTON,
  TID_CHAT_QUEUE_SEND_NOW_BUTTON,
  TID_V4_QUEUE,
  TID_V4_QUEUE_ITEM,
  TID_V4_QUEUE_ITEM_DELETE,
  TID_V4_QUEUE_ITEM_EDIT,
  TID_V4_QUEUE_ITEM_SEND_NOW,
} from "@pixcode/shared/test-ids";
import { clickTestIdByDom, setInputValueByTestIdDom } from "./desktop-app.js";

export interface QueueItemSnapshot {
  content: string;
  id: string;
  index: number;
  kind: string | null;
  status: string | null;
}

export async function clickFirstQueueSendNow() {
  const items = await getQueueItems();
  const first = items[0];
  if (!first) {
    throw new Error("Queue is empty; cannot click Send now");
  }
  await clickQueueSendNow(first.id);
  return first;
}

export async function clickQueueSendNow(promptId: string) {
  const items = await getQueueItems();
  const target = items.find((item) => item.id === promptId);
  if (!target) {
    throw new Error(
      `Queue has no item that can be sent now: ${promptId}; latest=${JSON.stringify(items)}`,
    );
  }
  const buttonTestId = await resolveQueueActionTestId(
    target.id,
    TID_CHAT_QUEUE_SEND_NOW_BUTTON,
    TID_V4_QUEUE_ITEM_SEND_NOW,
  );
  await clickTestIdByDom(buttonTestId, {
    timeout: 15000,
    timeoutMsg: `Send-now button for queue item ${target.id} did not appear`,
  });
  return target;
}

export async function clickQueueEdit(promptId: string) {
  const buttonTestId = await resolveQueueActionTestId(
    promptId,
    TID_CHAT_QUEUE_EDIT_BUTTON,
    TID_V4_QUEUE_ITEM_EDIT,
  );
  await clickTestIdByDom(buttonTestId, {
    timeout: 15000,
    timeoutMsg: `Edit button for queue item ${promptId} did not appear`,
  });
}

export async function setQueueEditInputText(promptId: string, content: string) {
  await setInputValueByTestIdDom(`${TID_CHAT_QUEUE_EDIT_INPUT}-${promptId}`, content, {
    timeout: 15000,
    timeoutMsg: `Edit input for queue item ${promptId} did not appear`,
  });
}

export async function clickQueueEditSave(promptId: string) {
  await clickTestIdByDom(`${TID_CHAT_QUEUE_EDIT_SAVE_BUTTON}-${promptId}`, {
    timeout: 15000,
    timeoutMsg: `Edit save button for queue item ${promptId} did not appear`,
  });
}

export async function clickQueueRemove(promptId: string) {
  const buttonTestId = await resolveQueueActionTestId(
    promptId,
    TID_CHAT_QUEUE_REMOVE_BUTTON,
    TID_V4_QUEUE_ITEM_DELETE,
  );
  await clickTestIdByDom(buttonTestId, {
    timeout: 15000,
    timeoutMsg: `Delete button for queue item ${promptId} did not appear`,
  });
}

export async function dragQueueItemOnto(sourcePromptId: string, targetPromptId: string) {
  const positions = (await browser.execute(
    (dragHandleTestId, targetItemTestId) => {
      const dragHandle = document.querySelector<HTMLElement>(`[data-testid="${dragHandleTestId}"]`);
      const targetItem = document.querySelector<HTMLElement>(`[data-testid="${targetItemTestId}"]`);
      if (!dragHandle || !targetItem) {
        return {
          ok: false,
          reason: "missing-element",
          hasDragHandle: Boolean(dragHandle),
          hasTargetItem: Boolean(targetItem),
        };
      }
      const dragRect = dragHandle.getBoundingClientRect();
      const targetRect = targetItem.getBoundingClientRect();
      return {
        ok: true,
        startX: Math.round(dragRect.left + dragRect.width / 2),
        startY: Math.round(dragRect.top + dragRect.height / 2),
        endX: Math.round(targetRect.left + targetRect.width / 2),
        endY: Math.round(targetRect.top + targetRect.height / 2),
      };
    },
    `${TID_CHAT_QUEUE_DRAG_HANDLE}-${sourcePromptId}`,
    `${TID_CHAT_QUEUE_ITEM}-${targetPromptId}`,
  )) as
    | { ok: true; startX: number; startY: number; endX: number; endY: number }
    | {
        ok: false;
        reason: string;
        hasDragHandle: boolean;
        hasTargetItem: boolean;
      };

  if (!positions.ok) {
    throw new Error(`Queue item drag element does not exist: ${JSON.stringify(positions)}`);
  }

  await browser.performActions([
    {
      id: "queue-drag-pointer",
      type: "pointer",
      parameters: { pointerType: "mouse" },
      actions: [
        {
          type: "pointerMove",
          duration: 0,
          x: positions.startX,
          y: positions.startY,
        },
        { type: "pointerDown", button: 0 },
        { type: "pause", duration: 80 },
        {
          type: "pointerMove",
          duration: 120,
          x: positions.startX,
          y: positions.startY - 10,
        },
        {
          type: "pointerMove",
          duration: 260,
          x: positions.endX,
          y: positions.endY,
        },
        { type: "pointerUp", button: 0 },
      ],
    },
  ]);
  await browser.releaseActions();
  // Reason for repair: dnd-kit will block the click that follows after the drag is completed to avoid pointerup
  // Was misjudged as a normal click. WebDriver pointer actions will not resend browser synthetic clicks stably here.
  // Therefore, in the test, a blank click is used to consume the shield, and subsequent button clicks are equivalent to real users clicking after dragging.
  await browser.execute(() => {
    document.body.dispatchEvent(
      new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        view: window,
      }),
    );
  });
  await browser.pause(50);
}

export async function waitForQueueOrderContaining(
  expectedTokens: readonly string[],
  timeoutMsg?: string,
) {
  let latest: QueueItemSnapshot[] = [];
  try {
    await browser.waitUntil(
      async () => {
        latest = await getQueueItems();
        if (latest.length < expectedTokens.length) {
          return false;
        }
        return expectedTokens.every((token, index) => latest[index]?.content.includes(token));
      },
      {
        timeout: 30000,
        timeoutMsg:
          timeoutMsg ?? `Queue order does not match expectations ${JSON.stringify(expectedTokens)}`,
      },
    );
  } catch (error) {
    // Reason for fix: WebdriverIO's timeoutMsg is a fixed string when waiting for the start.
    // When the queue enumeration fails, the final UI queue must be re-acquired to determine whether the product status is wrong or the test action failed.
    latest = await getQueueItems();
    throw new Error(
      `${timeoutMsg ?? `Queue order does not match expectations ${JSON.stringify(expectedTokens)}`}; latest=${JSON.stringify(latest)}`,
      {
        cause: error,
      },
    );
  }
  return latest;
}

export async function waitForQueueCount(count: number, timeoutMsg?: string) {
  let latest: QueueItemSnapshot[] = [];
  try {
    await browser.waitUntil(
      async () => {
        latest = await getQueueItems();
        return latest.length === count;
      },
      {
        timeout: 30000,
        timeoutMsg: timeoutMsg ?? `Queue count did not change to ${count}`,
      },
    );
  } catch (error) {
    // The reason for the fix is ​​the same as waitForQueueOrderContaining: the failure evidence must come from the last frame queue DOM.
    latest = await getQueueItems();
    throw new Error(
      `${timeoutMsg ?? `Queue count did not change to ${count}`}; latest=${JSON.stringify(latest)}`,
      {
        cause: error,
      },
    );
  }
  return latest;
}

export function getQueueItems(): Promise<QueueItemSnapshot[]> {
  return browser.execute(
    (
      queueItemPrefix,
      queueContentPrefix,
      queuePanelTestId,
      v4QueueItemPrefix,
      v4QueuePanelTestId,
    ) => {
      const panel =
        document.querySelector<HTMLElement>(`[data-testid="${v4QueuePanelTestId}"]`) ??
        document.querySelector<HTMLElement>(`[data-testid="${queuePanelTestId}"]`);
      if (!panel) {
        return [];
      }
      const activeItemPrefix =
        panel.getAttribute("data-testid") === v4QueuePanelTestId
          ? v4QueueItemPrefix
          : queueItemPrefix;
      return Array.from(
        panel.querySelectorAll<HTMLElement>(
          `li[data-testid^="${activeItemPrefix}-"][data-queue-item-id]`,
        ),
      ).map((element, index) => {
        const id = element.getAttribute("data-queue-item-id") ?? "";
        const legacyContent = element.querySelector<HTMLElement>(
          `[data-testid="${queueContentPrefix}-${id}"]`,
        );
        const v4Content = element.querySelector<HTMLElement>("span[title]");
        const rawKind = element.getAttribute("data-kind");
        return {
          // Reason for repair: chat-queue-item-content is no longer rendered after V4 queue migration, and the text is saved in
          // title span; the old helper reads the real queue as empty, causing guide/verifier and send-now
          // E2E falsely reported missing messages. This is unified into the text/goal/compact terminology of the history helper.
          content: (
            legacyContent?.innerText ??
            v4Content?.getAttribute("title") ??
            v4Content?.innerText ??
            ""
          )
            .replace(/\u00a0/g, " ")
            .trim(),
          id,
          index,
          kind: rawKind === "sendText" ? "text" : rawKind === "sendGoalCommand" ? "goal" : rawKind,
          status:
            element.getAttribute("data-status") ?? element.getAttribute("data-dispatch-state"),
        };
      });
    },
    TID_CHAT_QUEUE_ITEM,
    TID_CHAT_QUEUE_ITEM_CONTENT,
    TID_CHAT_QUEUE_PANEL,
    TID_V4_QUEUE_ITEM,
    TID_V4_QUEUE,
  );
}

async function resolveQueueActionTestId(promptId: string, legacyPrefix: string, v4Prefix: string) {
  const testIdValue = await browser.execute(
    (itemId, legacyActionPrefix, v4ActionPrefix) => {
      const v4TestId = `${v4ActionPrefix}-${itemId}`;
      if (document.querySelector(`[data-testid="${v4TestId}"]`)) {
        return v4TestId;
      }
      const legacyTestId = `${legacyActionPrefix}-${itemId}`;
      if (document.querySelector(`[data-testid="${legacyTestId}"]`)) {
        return legacyTestId;
      }
      return v4TestId;
    },
    promptId,
    legacyPrefix,
    v4Prefix,
  );
  return testIdValue;
}

export async function waitForQueueContaining(text: string) {
  let latest: QueueItemSnapshot[] = [];
  try {
    await browser.waitUntil(
      async () => {
        latest = await getQueueItems();
        return latest.some((item) => item.content.includes(text));
      },
      {
        timeout: 30000,
        timeoutMsg: `Queue did not show ${text}`,
      },
    );
  } catch (error) {
    latest = await getQueueItems();
    throw new Error(`Queue did not show ${text}; latest=${JSON.stringify(latest)}`, {
      cause: error,
    });
  }
}
