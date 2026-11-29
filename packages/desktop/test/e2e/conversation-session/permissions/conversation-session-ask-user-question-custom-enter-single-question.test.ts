import { expandAssistantHistoriesWithContent } from "#e2e/helpers/conversation-session-tool";
import {
  TID_CHAT_ASSISTANT_HISTORY_TRIGGER,
  TID_CHAT_TOOL_CALL_BLOCK,
  TID_TOOL_SUMMARY_TRIGGER,
} from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4ComposerText,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import { waitForUpstreamRequest } from "#e2e/helpers/conversation-session-network";
import { waitForToolCallBlockByToolName } from "#e2e/helpers/conversation-session-tool";

const PROMPT_MARKER = "E2E_ASK_USER_QUESTION_CUSTOM_ENTER_SINGLE";
const TOOL_MARKER = "E2E_ASK_USER_QUESTION_ENTER_SINGLE_TOOL";
const QUESTION_MARKER = "E2E_ASK_USER_QUESTION_ENTER_SINGLE_QUESTION";
const ANSWER_MARKER = "E2E_ASK_USER_QUESTION_ENTER_SINGLE_ANSWER";

describe("Conversation area AskUserQuestion single question custom input Enter E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("When there is only one question, custom input and press Enter should submit the answer directly.", async function () {
    this.timeout(150000);

    await prepareV4ConversationE2E();

    const runId = Date.now();
    const prompt = [
      `${PROMPT_MARKER}_${runId}: Trigger the AskUserQuestion tool exactly once.`,
      `${TOOL_MARKER}: ask one question before continuing.`,
      `${QUESTION_MARKER}: include this marker in the question text.`,
      "The custom answer will be submitted by pressing Enter in the custom input.",
      "After the user answers, continue with a brief acknowledgement.",
    ].join(" ");
    const answer = `${ANSWER_MARKER}_${runId}`;

    await sendV4Prompt(prompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after the first single-question AskUserQuestion send",
    );
    await waitForV4UserMessageContaining(`${PROMPT_MARKER}_${runId}`);
    await waitForToolCallBlockByToolName("AskUserQuestion", 60000);

    await waitForElicitationDialogContaining(QUESTION_MARKER);
    // Compare the multi-question case: the Enter of the single-question custom input should be equivalent to the final submission.
    await pressEnterInCustomElicitationInput(answer);

    await waitForUpstreamRequest(
      {
        includes: [answer, TOOL_MARKER],
      },
      "Single-question AskUserQuestion custom answer did not enter the next model request after Enter",
      60000,
    );

    await waitForExpandedAskUserQuestionBlockContaining(answer, 8000);
  });
});

async function pressEnterInCustomElicitationInput(answer: string) {
  const input = await $('[data-elicitation-dialog-body="true"] textarea');
  await input.waitForDisplayed({
    timeout: 30000,
    timeoutMsg: "AskUserQuestion custom answer input did not appear",
  });
  await input.click();
  await input.setValue(answer);
  await browser.waitUntil(async () => (await input.getValue()) === answer, {
    timeout: 10000,
    timeoutMsg: "AskUserQuestion custom answer was not written to the input",
  });
  await browser.keys("Enter");
}

async function waitForElicitationDialogContaining(text: string, timeout = 60000) {
  let latest = "";
  try {
    await browser.waitUntil(
      async () => {
        latest = await getElicitationDialogText();
        return latest.includes(text);
      },
      {
        timeout,
        timeoutMsg: `AskUserQuestion card did not show the expected content: ${text}`,
      },
    );
  } catch (error) {
    latest = await getElicitationDialogText();
    throw new Error(
      `AskUserQuestion card did not show the expected content: ${text}; latest=${latest}`,
      {
        cause: error,
      },
    );
  }
}

function getElicitationDialogText() {
  return browser.execute(() => {
    const normalizeText = (value: string | null | undefined) =>
      (value ?? "").replace(/\u00a0/g, " ").trim();
    return normalizeText(
      document.querySelector<HTMLElement>('[data-elicitation-dialog-body="true"]')?.innerText,
    );
  });
}

async function waitForExpandedAskUserQuestionBlockContaining(text: string, timeout: number) {
  let latest: AskUserQuestionBlockDiagnostics | null = null;
  try {
    await browser.waitUntil(
      async () => {
        // V4 history no longer provides data-history-has-content; expand by actual content node.
        await expandAssistantHistoriesWithContent();
        latest = await getExpandedAskUserQuestionBlockDiagnostics(text);
        return latest.matched;
      },
      {
        timeout,
        timeoutMsg: "AskUserQuestion custom answer did not show in the asked-message details",
      },
    );
  } catch (error) {
    latest = await getExpandedAskUserQuestionBlockDiagnostics(text);
    throw new Error(
      `AskUserQuestion custom answer did not show in the asked-message details; diagnostics=${JSON.stringify(latest)}`,
      { cause: error },
    );
  }
}

interface AskUserQuestionBlockDiagnostics {
  blocks: Array<{
    expanded: boolean;
    text: string;
    toolCallId: string | null;
  }>;
  matched: boolean;
}

function getExpandedAskUserQuestionBlockDiagnostics(
  text: string,
): Promise<AskUserQuestionBlockDiagnostics> {
  return browser.execute(
    (historyTriggerPrefix, toolBlockPrefix, summaryTriggerPrefix, expectedText) => {
      const normalizeText = (value: string | null | undefined) =>
        (value ?? "").replace(/\u00a0/g, " ").trim();
      const historyTriggers = Array.from(
        document.querySelectorAll<HTMLElement>(`[data-testid^="${historyTriggerPrefix}-"]`),
      );
      for (const trigger of historyTriggers) {
        if (
          trigger.getAttribute("data-history-has-content") === "true" &&
          trigger.getAttribute("aria-expanded") !== "true"
        ) {
          trigger.click();
        }
      }

      const blocks = Array.from(
        document.querySelectorAll<HTMLElement>(
          `[data-testid^="${toolBlockPrefix}-"][data-tool-name="AskUserQuestion"]`,
        ),
      );

      for (const block of blocks) {
        const trigger = block.querySelector<HTMLElement>(
          `[data-testid^="${summaryTriggerPrefix}-"]`,
        );
        if (trigger && trigger.getAttribute("aria-expanded") !== "true") {
          trigger.click();
        }
      }

      const snapshots = blocks.map((block) => {
        const trigger = block.querySelector<HTMLElement>(
          `[data-testid^="${summaryTriggerPrefix}-"]`,
        );
        return {
          expanded: trigger?.getAttribute("aria-expanded") === "true",
          text: normalizeText(block.innerText),
          toolCallId: block.getAttribute("data-tool-call-id"),
        };
      });

      return {
        blocks: snapshots,
        matched: snapshots.some((block) => block.text.includes(expectedText)),
      };
    },
    TID_CHAT_ASSISTANT_HISTORY_TRIGGER,
    TID_CHAT_TOOL_CALL_BLOCK,
    TID_TOOL_SUMMARY_TRIGGER,
    text,
  );
}
