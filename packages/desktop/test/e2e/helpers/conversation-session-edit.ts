import {
  TID_CHAT_ASSISTANT_MESSAGE,
  TID_CHAT_MESSAGE_EDIT_BUTTON,
  TID_CHAT_MESSAGE_EDIT_INPUT,
  TID_CHAT_MESSAGE_EDIT_SUBMIT,
  TID_CHAT_USER_MESSAGE,
  testId,
} from "@pixcode/shared/test-ids";
import { clickTestIdByDom } from "./desktop-app.js";

export interface EditButtonSnapshot {
  ariaDisabled: boolean;
  disabled: boolean;
  exists: boolean;
  messageId: string;
  testId: string;
  text: string;
}

type LexicalInputE2EBridge = {
  focus: () => void;
  getText: () => string;
  setText: (text: string) => void;
};

type LexicalInputE2EElement = HTMLElement & {
  __pixcodeLexicalInputE2E?: LexicalInputE2EBridge;
};

export async function waitForEditButtonForUserContaining(
  text: string,
  options: { enabled?: boolean } = {},
): Promise<EditButtonSnapshot> {
  const expectEnabled = options.enabled ?? true;
  let latest: EditButtonSnapshot | null = null;
  try {
    await browser.waitUntil(
      async () => {
        latest = await getEditButtonForUserContaining(text);
        if (!latest?.exists) {
          return false;
        }
        if (!expectEnabled) {
          return true;
        }
        return !latest.disabled && !latest.ariaDisabled;
      },
      {
        timeout: 30000,
        timeoutMsg: `User message has no usable edit button: ${text}`,
      },
    );
  } catch (error) {
    latest = await getEditButtonForUserContaining(text);
    throw new Error(
      `User message has no usable edit button: ${text}; latest=${JSON.stringify(latest)}`,
      { cause: error },
    );
  }
  if (!latest) {
    throw new Error(`user edit button still does not exist after waiting: ${text}`);
  }
  return latest;
}

async function waitForStableEditButtonForUserContaining(
  text: string,
  options: { enabled?: boolean } = {},
): Promise<EditButtonSnapshot> {
  const expectEnabled = options.enabled ?? true;
  const startedAt = Date.now();
  let latest: EditButtonSnapshot | null = null;
  while (Date.now() - startedAt < 30000) {
    const first = await getEditButtonForUserContaining(text);
    if (first?.exists && (!expectEnabled || (!first.disabled && !first.ariaDisabled))) {
      await browser.pause(250);
      const second = await getEditButtonForUserContaining(text);
      if (
        second?.exists &&
        second.messageId === first.messageId &&
        second.testId === first.testId &&
        (!expectEnabled || (!second.disabled && !second.ariaDisabled))
      ) {
        return second;
      }
      latest = second;
    } else {
      latest = first;
    }
    await browser.pause(100);
  }
  throw new Error(
    `user message edit button did not stabilize: ${text}; latest=${JSON.stringify(latest)}`,
  );
}

export async function clickEditButtonForUserContaining(text: string) {
  const button = await waitForStableEditButtonForUserContaining(text, {
    enabled: true,
  });
  await clickTestIdByDom(button.testId, {
    timeout: 15000,
    timeoutMsg: `user edit button is not clickable: ${text}`,
  });
  return button;
}

export async function editUserMessageContaining(currentText: string, nextText: string) {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const button = await clickEditButtonForUserContaining(currentText);
    try {
      await setMessageEditInputText(button.messageId, nextText);
      await clickTestIdByDom(testId(TID_CHAT_MESSAGE_EDIT_SUBMIT, button.messageId), {
        timeout: 15000,
        timeoutMsg: `user edit submit button is not clickable: ${button.messageId}`,
      });
      return button;
    } catch (error) {
      lastError = error;
      // Reason for fix: The final round of completion state may have just switched from optimistic renderer id to snapshot id.
      // At this time, the edit input box will be uninstalled along with the old message node; reposition the same message that the user sees before editing.
      if (!(error instanceof Error) || !isRetryableEditInputError(error)) {
        throw error;
      }
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error(`user edit retry failed: ${currentText}`);
}

function isRetryableEditInputError(error: Error) {
  return (
    error.message.includes("input-missing") ||
    // Bugfix: After clicking the edit button under Windows Electron, the old optimistic message id corresponds to
    // The input box may be mounted but not displayed yet; repositioning the user-visible message and clicking again is more stable.
    error.message.includes("edit input did not appear")
  );
}

export function getEditButtonForUserContaining(text: string): Promise<EditButtonSnapshot | null> {
  return getEditButtonForMessageContaining(TID_CHAT_USER_MESSAGE, text);
}

export function getEditButtonForAssistantContaining(
  text: string,
): Promise<EditButtonSnapshot | null> {
  return getEditButtonForMessageContaining(TID_CHAT_ASSISTANT_MESSAGE, text);
}

export async function setMessageEditInputText(messageId: string, text: string) {
  const inputTestId = testId(TID_CHAT_MESSAGE_EDIT_INPUT, messageId);
  await setLexicalInputTextByTestId(inputTestId, text);
}

async function setLexicalInputTextByTestId(testIdValue: string, text: string) {
  await browser.waitUntil(
    async () =>
      browser.execute((inputTestId) => {
        return Boolean(document.querySelector(`[data-testid="${inputTestId}"]`));
      }, testIdValue),
    {
      timeout: 15000,
      timeoutMsg: `edit input did not appear: ${testIdValue}`,
    },
  );
  const inputElement = await $(`[data-testid="${testIdValue}"]`);
  await inputElement.waitForDisplayed({
    timeout: 15000,
    timeoutMsg: `edit input did not appear: ${testIdValue}`,
  });

  await waitForEditInputInitializers(testIdValue);

  let actual = "";
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const result = await replaceContentEditableTextByDom(testIdValue, text);
    actual = result.actual;
    if (result.ok) {
      return;
    }
    await waitForEditInputInitializers(testIdValue);
  }

  throw new Error(`edit input did not receive the full prompt: expected=${text}, actual=${actual}`);
}

function getEditInputDiagnostics(testIdValue: string) {
  return browser.execute((inputTestId) => {
    const input = document.querySelector<HTMLElement>(`[data-testid="${inputTestId}"]`);
    const nearby = Array.from(
      document.querySelectorAll<HTMLElement>(`[data-testid^="chat-message-edit-input-"]`),
    ).map((element) => ({
      bridgeAttr: element.getAttribute("data-e2e-lexical-bridge"),
      contentEditable: element.getAttribute("contenteditable"),
      testId: element.getAttribute("data-testid"),
      text: (element.innerText ?? element.textContent ?? "").slice(0, 80),
    }));
    return {
      bridgeAttr: input?.getAttribute("data-e2e-lexical-bridge") ?? null,
      bridgeProperty: Boolean((input as LexicalInputE2EElement | null)?.__pixcodeLexicalInputE2E),
      contentEditable: input?.getAttribute("contenteditable") ?? null,
      exists: Boolean(input),
      nearby,
      tagName: input?.tagName ?? null,
      text: (input?.innerText ?? input?.textContent ?? "").slice(0, 120),
    };
  }, testIdValue);
}

async function waitForEditInputInitializers(testIdValue: string) {
  await browser.executeAsync((inputTestId, done) => {
    const input = document.querySelector<LexicalInputE2EElement>(`[data-testid="${inputTestId}"]`);
    input?.__pixcodeLexicalInputE2E?.focus();
    // Reason for fix: Both UserMessage and ChatPromptEditor backfill initialValue in RAF.
    // Wait two frames before simulating user input to avoid the new text just written being overwritten by initial backfill.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        done(null);
      });
    });
  }, testIdValue);
}

async function replaceContentEditableTextByDom(testIdValue: string, text: string) {
  const result = (await browser.executeAsync(
    (inputTestId, nextText, done) => {
      const input = document.querySelector<LexicalInputE2EElement>(
        `[data-testid="${inputTestId}"]`,
      );
      if (!input) {
        done({ actual: "", ok: false, reason: "input-missing" });
        return;
      }

      const readActualText = () => {
        const latestInput = document.querySelector<LexicalInputE2EElement>(
          `[data-testid="${inputTestId}"]`,
        );
        const latestBridge = latestInput?.__pixcodeLexicalInputE2E;
        return (latestBridge?.getText() ?? latestInput?.innerText ?? latestInput?.textContent ?? "")
          .replace(/\u00a0/g, " ")
          .trim();
      };

      const bridge = input.__pixcodeLexicalInputE2E;
      if (bridge) {
        bridge.focus();
        bridge.setText("");
        // Reason for repair: Lexical has strong control over selection/delete of contenteditable.
        // DOM execCommand can only insert new text before old content. The test bridge simulates
        // The editor itself updates the path. Clear it first and then write it to get the prompt for the actual submission by the user.
        requestAnimationFrame(() => {
          const latestInput = document.querySelector<LexicalInputE2EElement>(
            `[data-testid="${inputTestId}"]`,
          );
          const latestBridge = latestInput?.__pixcodeLexicalInputE2E;
          if (!latestBridge) {
            done({
              actual: "",
              ok: false,
              reason: "bridge-missing-after-clear",
            });
            return;
          }
          latestBridge.setText(nextText);
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              const actual = readActualText();
              done({
                actual,
                inserted: true,
                ok: actual === nextText.trim(),
                via: "bridge",
              });
            });
          });
        });
        return;
      }

      input.focus();
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(input);
      selection?.removeAllRanges();
      selection?.addRange(range);
      document.execCommand("delete");

      let inserted = true;
      const lines = nextText.split("\n");
      for (const [lineIndex, line] of lines.entries()) {
        inserted = document.execCommand("insertText", false, line) && inserted;
        if (lineIndex < lines.length - 1) {
          inserted = document.execCommand("insertLineBreak") && inserted;
        }
      }

      // Reason for fix: After the edit input box is opened, it will experience initialValue backfill and Lexical state synchronization.
      // This is driven by the real editing commands of contenteditable to avoid directly changing the React state and bypassing the UI behavior.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const actual = readActualText();
          done({ actual, inserted, ok: actual === nextText.trim(), via: "dom" });
        });
      });
    },
    testIdValue,
    text,
  )) as {
    actual: string;
    inserted?: boolean;
    ok: boolean;
    reason?: string;
    via?: "bridge" | "dom";
  };
  if (!result.ok && result.reason === "input-missing") {
    const diagnostics = await getEditInputDiagnostics(testIdValue);
    return {
      ...result,
      actual: `${result.actual}; reason=${result.reason}; diagnostics=${JSON.stringify(diagnostics)}`,
    };
  }
  return result;
}

function getEditButtonForMessageContaining(
  messagePrefix: string,
  text: string,
): Promise<EditButtonSnapshot | null> {
  return browser.execute(
    (targetMessagePrefix, editButtonPrefix, expectedText) => {
      const messages = Array.from(
        document.querySelectorAll<HTMLElement>(`[data-testid^="${targetMessagePrefix}-"]`),
      );
      const message = messages.find((element) =>
        element.innerText.replace(/\u00a0/g, " ").includes(expectedText),
      );
      const messageId = message?.getAttribute("data-message-id");
      if (!message || !messageId) {
        return null;
      }
      const button = Array.from(
        document.querySelectorAll<HTMLButtonElement>(`[data-testid^="${editButtonPrefix}-"]`),
      ).find((candidate) => candidate.getAttribute("data-message-id") === messageId);
      const resolvedTestId =
        button?.getAttribute("data-testid") ?? `${editButtonPrefix}-${messageId}`;
      return {
        ariaDisabled: button?.getAttribute("aria-disabled") === "true",
        disabled: button?.disabled ?? false,
        exists: Boolean(button),
        messageId,
        testId: resolvedTestId,
        text: button?.innerText.trim() ?? "",
      };
    },
    messagePrefix,
    TID_CHAT_MESSAGE_EDIT_BUTTON,
    text,
  );
}
