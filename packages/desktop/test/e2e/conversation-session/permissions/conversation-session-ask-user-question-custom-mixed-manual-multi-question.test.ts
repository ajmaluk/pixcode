import { expandAssistantHistoriesWithContent } from "#e2e/helpers/conversation-session-tool";
import {
  TID_CHAT_ASSISTANT_HISTORY_TRIGGER,
  TID_CHAT_TOOL_CALL_BLOCK,
  TID_TOOL_SUMMARY_TRIGGER,
} from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  expectNoUpstreamRequestForTextWithin,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4ComposerText,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import { waitForToolCallBlockByToolName } from "#e2e/helpers/conversation-session-tool";

const PROMPT_MARKER = "E2E_ASK_USER_QUESTION_CUSTOM_MIXED_MANUAL_MULTI";
const TOOL_MARKER = "E2E_ASK_USER_QUESTION_MIXED_MANUAL_MULTI_TOOL";
const QUESTION_ONE_MARKER = "E2E_AQ_MIXED_MANUAL_MULTI_Q1_CUSTOM";
const QUESTION_TWO_MARKER = "E2E_AQ_MIXED_MANUAL_MULTI_Q2_CUSTOM";
const QUESTION_THREE_MARKER = "E2E_AQ_MIXED_MANUAL_MULTI_Q3_CUSTOM";
const ANSWER_ONE_MARKER = "E2E_AQ_MIXED_MANUAL_MULTI_A1";
const ANSWER_TWO_MARKER = "E2E_AQ_MIXED_MANUAL_MULTI_A2";
const ANSWER_THREE_MARKER = "E2E_AQ_MIXED_MANUAL_MULTI_A3";

describe("Conversation area AskUserQuestion multiple questions custom input verbatim input mixed submission E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Enter the custom answers to all three questions word by word and then use the mouse and Enter. The middle questions should not be lost.", async function () {
    this.timeout(180000);

    await prepareV4ConversationE2E();

    const runId = Date.now();
    const prompt = [
      `${PROMPT_MARKER}_${runId}: Trigger the AskUserQuestion tool exactly once.`,
      `${TOOL_MARKER}: ask exactly three questions in one AskUserQuestion call.`,
      `Question 1 text must include ${QUESTION_ONE_MARKER}.`,
      `Question 2 text must include ${QUESTION_TWO_MARKER}.`,
      `Question 3 text must include ${QUESTION_THREE_MARKER}.`,
      "Each question should provide exactly two non-Other options; the client will provide the custom answer input.",
      "The user will type custom answers with the keyboard, click Continue for the first question, press Enter for the second question, and click Submit for the third question.",
      "After the user answers all questions, continue with a brief acknowledgement.",
    ].join(" ");
    const firstAnswer = `${ANSWER_ONE_MARKER}_${runId}`;
    const secondAnswer = `${ANSWER_TWO_MARKER}_${runId}`;
    const thirdAnswer = `${ANSWER_THREE_MARKER}_${runId}`;

    await sendV4Prompt(prompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after the first mixed multi-question AskUserQuestion submission",
    );
    await waitForV4UserMessageContaining(`${PROMPT_MARKER}_${runId}`);
    await waitForToolCallBlockByToolName("AskUserQuestion", 60000);

    await waitForElicitationPage("1 / 3", QUESTION_ONE_MARKER);
    await typeCustomElicitationAnswer(firstAnswer);
    // The Chinese alternatives below match the zh-CN locale resource.
    await clickPrimaryElicitationAction(["Continue", "继续"]);

    await waitForElicitationPage("2 / 3", QUESTION_TWO_MARKER, 10000);
    await expectNoUpstreamRequestForTextWithin(firstAnswer, 900);
    await typeCustomAnswerAndPressEnter(secondAnswer);

    await waitForElicitationPage("3 / 3", QUESTION_THREE_MARKER, 10000);
    await expectNoUpstreamRequestForTextWithin(secondAnswer, 900);
    await typeCustomElicitationAnswer(thirdAnswer);
    await clickPrimaryElicitationAction(["Submit", "提交"]);

    await waitForUpstreamRequest(
      {
        includes: [firstAnswer, secondAnswer, thirdAnswer, TOOL_MARKER],
      },
      "AskUserQuestion mixed custom submission for three questions did not carry all answers into the next model request",
      60000,
    );

    await waitForExpandedAskUserQuestionBlockContaining(firstAnswer, 8000);
    await waitForExpandedAskUserQuestionBlockContaining(secondAnswer, 8000);
    await waitForExpandedAskUserQuestionBlockContaining(thirdAnswer, 8000);
    await expectNoFailedAskUserQuestionBlockForMarkers([
      QUESTION_ONE_MARKER,
      QUESTION_TWO_MARKER,
      QUESTION_THREE_MARKER,
    ]);
  });
});

async function typeCustomAnswerAndPressEnter(answer: string) {
  await typeCustomElicitationAnswer(answer);
  await browser.keys("Enter");
}

async function typeCustomElicitationAnswer(answer: string) {
  const input = await getCustomElicitationInput();
  await input.click();
  await browser.keys(answer);
  await browser.waitUntil(async () => (await input.getValue()) === answer, {
    timeout: 10000,
    timeoutMsg: "AskUserQuestion custom answer was not typed character by character into the input",
  });
}

async function getCustomElicitationInput() {
  const input = await $('[data-elicitation-dialog-body="true"] textarea');
  await input.waitForDisplayed({
    timeout: 30000,
    timeoutMsg: "AskUserQuestion custom answer input did not appear",
  });
  return input;
}

async function clickPrimaryElicitationAction(actionLabels: string[]) {
  const footer = await $('[data-elicitation-dialog-footer="true"]');
  await footer.waitForDisplayed({
    timeout: 10000,
    timeoutMsg: "AskUserQuestion action button area did not appear",
  });

  const buttons = await footer.$$("button");
  const actualLabels: string[] = [];
  for (const button of buttons) {
    const label = normalizeText(await button.getText());
    actualLabels.push(label);
    if (actionLabels.includes(label)) {
      await button.click();
      return;
    }
  }

  throw new Error(
    `AskUserQuestion mouse action buttons did not appear: expected=${actionLabels.join("|")}; actual=${actualLabels.join("|")}`,
  );
}

function normalizeText(value: string | null | undefined) {
  return (value ?? "").replace(/\u00a0/g, " ").trim();
}

async function waitForElicitationPage(pageText: string, questionText: string, timeout = 60000) {
  let latest = "";
  try {
    await browser.waitUntil(
      async () => {
        latest = await getElicitationDialogText();
        return latest.includes(pageText) && latest.includes(questionText);
      },
      {
        timeout,
        timeoutMsg: `AskUserQuestion card did not advance to the target question: ${pageText} ${questionText}`,
      },
    );
  } catch (error) {
    latest = await getElicitationDialogText();
    throw new Error(
      `AskUserQuestion card did not advance to the target question: ${pageText} ${questionText}; latest=${latest}`,
      { cause: error },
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

async function expectNoFailedAskUserQuestionBlockForMarkers(markers: string[]) {
  const diagnostics = await getAskUserQuestionBlockDiagnostics();
  // The Chinese alternatives below match the zh-CN locale resource.
  const failureTexts = ["Failed", "失败", "No answer provided", "未提供回答", "未回答"];
  const failedBlocks = diagnostics.blocks.filter(
    (block) =>
      markers.every((marker) => block.text.includes(marker)) &&
      failureTexts.some((failureText) => block.text.includes(failureText)),
  );

  if (failedBlocks.length > 0) {
    throw new Error(
      `AskUserQuestion mixed submission produced an extra unanswered or failed question block in the same group; diagnostics=${JSON.stringify(
        diagnostics,
      )}`,
    );
  }
}

interface AskUserQuestionBlocksDiagnostics {
  blocks: AskUserQuestionBlockSnapshot[];
}

interface AskUserQuestionBlockDiagnostics extends AskUserQuestionBlocksDiagnostics {
  matched: boolean;
}

interface AskUserQuestionBlockSnapshot {
  expanded: boolean;
  text: string;
  toolCallId: string | null;
}

async function getExpandedAskUserQuestionBlockDiagnostics(
  text: string,
): Promise<AskUserQuestionBlockDiagnostics> {
  const diagnostics = await getAskUserQuestionBlockDiagnostics();
  return {
    ...diagnostics,
    matched: diagnostics.blocks.some((block) => block.text.includes(text)),
  };
}

function getAskUserQuestionBlockDiagnostics(): Promise<AskUserQuestionBlocksDiagnostics> {
  return browser.execute(
    (historyTriggerPrefix, toolBlockPrefix, summaryTriggerPrefix) => {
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
      };
    },
    TID_CHAT_ASSISTANT_HISTORY_TRIGGER,
    TID_CHAT_TOOL_CALL_BLOCK,
    TID_TOOL_SUMMARY_TRIGGER,
  );
}
