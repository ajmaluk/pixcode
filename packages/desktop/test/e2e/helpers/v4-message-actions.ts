import {
  TID_V4_COMPOSER_INPUT,
  TID_V4_COMPOSER_SEND,
  TID_V4_SESSION_PANE,
  testId,
} from "@pixcode/shared/test-ids";
import { clickTestIdByDom, setInputValueByTestIdDom } from "#e2e/helpers/desktop-app";
import { openV4UserQueryEditInComposer } from "#e2e/helpers/v4-composer-edit";

type MessageAction = "edit" | "fork";
type MessageRole = "user" | "assistant";

// Reason: old message helper reads chat-message-id; V4 action uses canonical rowId,
// The two are not interchangeable. Positioning also limits the main pane, message role, and text to avoid clicking on replies with the same name in other split screens.
export function getV4MessageAction(role: MessageRole, action: MessageAction, text: string) {
  return browser.execute(
    (paneId, expectedRole, actionName, expectedText) => {
      const pane = document.querySelector(`[data-testid="${paneId}"]`);
      const message = Array.from(pane?.querySelectorAll<HTMLElement>("[data-row-id]") ?? []).find(
        (row) =>
          row.classList.contains(`group/${expectedRole}-row`) &&
          row.innerText.replace(/\u00a0/g, " ").includes(expectedText),
      );
      const messageId = message?.getAttribute("data-row-id");
      if (!messageId) return null;
      const actionTestId = `v4-${actionName}-${messageId}`;
      const button = pane?.querySelector<HTMLButtonElement>(`[data-testid="${actionTestId}"]`);
      return {
        messageId,
        testId: actionTestId,
        exists: Boolean(button),
        disabled: button?.disabled ?? false,
        ariaDisabled: button?.getAttribute("aria-disabled") === "true",
      };
    },
    testId(TID_V4_SESSION_PANE, "workspace-main"),
    role,
    action,
    text,
  );
}

export async function waitForV4MessageAction(
  role: MessageRole,
  action: MessageAction,
  text: string,
) {
  const result: { latest: Awaited<ReturnType<typeof getV4MessageAction>> } = { latest: null };
  await browser.waitUntil(
    async () => {
      const latest = await getV4MessageAction(role, action, text);
      result.latest = latest;
      return Boolean(latest?.exists && !latest.disabled && !latest.ariaDisabled);
    },
    { timeout: 30000, timeoutMsg: `V4 ${role} message has no usable ${action} action: ${text}` },
  );
  if (!result.latest) throw new Error(`V4 message does not exist: ${text}`);
  return result.latest;
}

/** Submit the specified user message through the composer editing state: the send button in the editing state is routed to editUserQuery. */
export async function editV4UserMessageContaining(currentText: string, nextText: string) {
  const action = await waitForV4MessageAction("user", "edit", currentText);
  await openV4UserQueryEditInComposer(action.messageId);
  await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, nextText);
  await clickTestIdByDom(TID_V4_COMPOSER_SEND);
  return action;
}

export async function forkV4AssistantContaining(text: string) {
  const action = await waitForV4MessageAction("assistant", "fork", text);
  const button = await $(`[data-testid="${action.testId}"]`);
  await button.scrollIntoView();
  await button.moveTo();
  await button.click();
  return action;
}
