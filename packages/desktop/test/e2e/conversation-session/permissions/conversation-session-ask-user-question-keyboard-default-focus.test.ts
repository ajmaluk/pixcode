import { clearAppData } from "#e2e/helpers/desktop-app";
import { waitForUpstreamRequest } from "#e2e/helpers/conversation-session-network";
import { waitForToolCallBlockByToolName } from "#e2e/helpers/conversation-session-tool";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const MARKER_EMPTY_SUBMIT = "E2E_ADF_EMPTY_SUBMIT";
const MARKER_TAB_ENTER = "E2E_ADF_TAB_ENTER";
const MARKER_ENTER_SKIP = "E2E_ADF_ENTER_SKIP";
const MARKER_MULTISELECT = "E2E_ADF_MULTISELECT";
const MARKER_ESCAPE_DISMISS = "E2E_ADF_ESCAPE_DISMISS";

const Q1_SINGLE = "E2E_ADF_Q1_SINGLE_SELECT";
const Q2_MULTI = "E2E_ADF_Q2_MULTI_SELECT";

const Q1_OPT_A = "E2E_ADF_Q1_A";
const Q1_OPT_B = "E2E_ADF_Q1_B";
const Q2_OPT_A = "E2E_ADF_Q2_A";
const Q2_OPT_B = "E2E_ADF_Q2_B";
const Q2_OPT_C = "E2E_ADF_Q2_C";

describe("AskUserQuestion Default unfocused keyboard navigation E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  // Q15: The pop-up window opens without pre-selection → click Submit → submit an empty answer
  it("The pop-up window opens without pre-focus. Click Submit to submit an empty answer.", async function () {
    this.timeout(180000);

    // Bug root cause: This case still uses legacy conversation harness after being corrected.
    // Formal evidence does not ensure that the current V4 pane is being manipulated.
    await prepareV4ConversationE2E();

    const runId = Date.now();
    const prompt = [
      `${MARKER_EMPTY_SUBMIT}_${runId}: Trigger AskUserQuestion with one single-select question.`,
      `Question "${Q1_SINGLE}" with options "${Q1_OPT_A}" and "${Q1_OPT_B}".`,
      "Do not answer. After the user responds, briefly confirm what was received.",
    ].join(" ");

    await sendV4Prompt(prompt);
    await waitForV4TimelineContaining(`${MARKER_EMPTY_SUBMIT}_${runId}`);
    await waitForToolCallBlockByToolName("AskUserQuestion", 60000);

    // A confirmation pop-up window appears with no options highlighted.
    await waitForElicitationVisible(Q1_SINGLE);
    await expectNoOptionPreSelected();

    // Just click Submit
    await clickPrimaryAction();

    // Confirm that you submitted an empty answer
    await waitForUpstreamRequest(
      {
        includes: [`${MARKER_EMPTY_SUBMIT}_${runId}`, "toolu_e2e_adf_empty_submit"],
      },
      "Agent did not receive a reply after submitting an empty answer",
      60000,
    );
  });

  // Q18: The pop-up window opens without preselection → Tab → Focus on the first item → Enter → Select and advance
  it("When there is no pre-focus, press Tab to focus on the first item, and Enter to advance the selection.", async function () {
    this.timeout(180000);

    await prepareV4ConversationE2E();

    const runId = Date.now();
    const prompt = [
      `${MARKER_TAB_ENTER}_${runId}: Trigger AskUserQuestion with two questions.`,
      `Q1 single-select "${Q1_SINGLE}" with options "${Q1_OPT_A}" and "${Q1_OPT_B}".`,
      `Q2 single-select "${Q2_MULTI}" with options "${Q2_OPT_A}" and "${Q2_OPT_B}".`,
      "Do not answer. After the user responds, briefly confirm what was received.",
    ].join(" ");

    await sendV4Prompt(prompt);
    await waitForV4TimelineContaining(`${MARKER_TAB_ENTER}_${runId}`);
    await waitForToolCallBlockByToolName("AskUserQuestion", 60000);

    // Confirm no preselection
    await waitForElicitationVisible(Q1_SINGLE);
    await expectNoOptionPreSelected();

    // Tab → Focus on the first item
    await browser.keys("Tab");
    await expectActiveOption(Q1_OPT_A);

    // Enter → Select and advance to Q2
    await browser.keys("Enter");
    await waitForElicitationPage("2 / 2", Q2_MULTI);

    // Q2 also has no pre-selection (normal Q&A does not pre-focus after cutting to the topic).
    await expectNoOptionPreSelected();

    // The initial ArrowDown and Tab are also started from the card focus, focusing on the first item but not selecting it.
    await browser.keys("ArrowDown");
    await expectActiveOption(Q2_OPT_A);
    await expectOptionSelected(Q2_OPT_A, false);
    await browser.keys("Enter");

    await waitForUpstreamRequest(
      { includes: [`${MARKER_TAB_ENTER}_${runId}`, Q1_OPT_A, Q2_OPT_A] },
      "Tab+Enter selection result did not enter the next model request",
      60000,
    );
  });

  // Q19: When the pop-up window opens, there is no pre-selection → Enter directly → Skip the current question and advance
  it("When there is no pre-focus, just press Enter to skip the current question and advance.", async function () {
    this.timeout(180000);

    await prepareV4ConversationE2E();

    const runId = Date.now();
    const prompt = [
      `${MARKER_ENTER_SKIP}_${runId}: Trigger AskUserQuestion with two single-select questions.`,
      `Q1 "${Q1_SINGLE}" with options "${Q1_OPT_A}" and "${Q1_OPT_B}".`,
      `Q2 "${Q2_MULTI}" with options "${Q2_OPT_A}" and "${Q2_OPT_B}".`,
      "Do not answer. After the user responds, briefly confirm what was received.",
    ].join(" ");

    await sendV4Prompt(prompt);
    await waitForV4TimelineContaining(`${MARKER_ENTER_SKIP}_${runId}`);
    await waitForToolCallBlockByToolName("AskUserQuestion", 60000);

    await waitForElicitationVisible(Q1_SINGLE);
    await expectNoOptionPreSelected();

    // Enter directly → skip Q1
    await browser.keys("Enter");
    await waitForElicitationPage("2 / 2", Q2_MULTI);

    // Q22: When the subsequent question is still at the initial focus of the card, Escape returns to the previous question.
    await expectNoOptionPreSelected();
    await browser.keys("Escape");
    await waitForElicitationPage("1 / 2", Q1_SINGLE);
    await expectNoOptionPreSelected();

    // Direct Enter again skips Q1, proving that the return does not implicitly write the first item.
    await browser.keys("Enter");
    await waitForElicitationPage("2 / 2", Q2_MULTI);

    // Tab → Select the first item of Q2 → Enter to submit
    await browser.keys("Tab");
    await expectActiveOption(Q2_OPT_A);
    await browser.keys("Enter");

    await waitForUpstreamRequest(
      {
        includes: [`${MARKER_ENTER_SKIP}_${runId}`, "toolu_e2e_adf_enter_skip", Q2_OPT_A],
      },
      "After skipping Q1 and selecting Q2 with Enter, nothing entered the model request",
      60000,
    );
  });

  // Q20: Multiple choice question Space to check/cancel, Enter to confirm
  it("Multiple choice question Space to check and cancel, Enter to confirm and submit", async function () {
    this.timeout(180000);

    await prepareV4ConversationE2E();

    const runId = Date.now();
    const prompt = [
      `${MARKER_MULTISELECT}_${runId}: Trigger AskUserQuestion with one multi-select question.`,
      `Multi-select question "${Q2_MULTI}"`,
      `with options "${Q2_OPT_A}", "${Q2_OPT_B}", "${Q2_OPT_C}".`,
      "Do not answer. After the user responds, briefly confirm what was received.",
    ].join(" ");

    await sendV4Prompt(prompt);
    await waitForV4TimelineContaining(`${MARKER_MULTISELECT}_${runId}`);
    await waitForToolCallBlockByToolName("AskUserQuestion", 60000);

    await waitForElicitationVisible(Q2_MULTI);
    await expectNoOptionSelected();

    // Tab focuses on the first item
    await browser.keys("Tab");
    await expectActiveOption(Q2_OPT_A);

    // Space Check Q2_OPT_A
    await browser.keys(" ");
    await expectOptionChecked(Q2_OPT_A, true);

    // ArrowDown moved to Q2_OPT_B
    await browser.keys("ArrowDown");
    // Space Check Q2_OPT_B
    await browser.keys(" ");
    await expectOptionChecked(Q2_OPT_B, true);

    // ArrowDown moves to Q2_OPT_C, Space is checked
    await browser.keys("ArrowDown");
    await browser.keys(" ");
    await expectOptionChecked(Q2_OPT_C, true);

    // ArrowUp returns to Q2_OPT_B, Space is unchecked
    await browser.keys("ArrowUp");
    await browser.keys(" ");
    await expectOptionChecked(Q2_OPT_B, false);

    // Enter to confirm submission
    await browser.keys("Enter");

    await waitForUpstreamRequest(
      { includes: [`${MARKER_MULTISELECT}_${runId}`, Q2_OPT_A, Q2_OPT_C] },
      "Multi-select Space + Enter result did not enter the model request",
      60000,
    );
  });

  // Q22: The initial focus of the first question card → Escape → dismiss, and the declined result is returned to the Agent
  it("When the first question has no options in focus, press Escape to close the entire Q&A group.", async function () {
    this.timeout(180000);

    await prepareV4ConversationE2E();

    const runId = Date.now();
    const prompt = [
      `${MARKER_ESCAPE_DISMISS}_${runId}: Trigger AskUserQuestion with one single-select question.`,
      `Question "${Q1_SINGLE}" with options "${Q1_OPT_A}" and "${Q1_OPT_B}".`,
      "Do not answer. Stop if the user dismisses the question.",
    ].join(" ");

    await sendV4Prompt(prompt);
    await waitForV4TimelineContaining(`${MARKER_ESCAPE_DISMISS}_${runId}`);
    await waitForToolCallBlockByToolName("AskUserQuestion", 60000);
    await waitForElicitationVisible(Q1_SINGLE);
    await expectNoOptionPreSelected();

    await browser.keys("Escape");
    await waitForElicitationClosed();
    // Reason for repair: The negative 1200ms packet capture count depends on the artifact writing timing. A single run may be executed after the request has already been made.
    // The old file is still read and false green when issued. The current product contract is dismiss to close the UI and decline
    // tool_result is handed over to the model for closure; case-local final fixture is used to perform forward forensics on the request.
    await waitForUpstreamRequest(
      {
        includes: [
          `${MARKER_ESCAPE_DISMISS}_${runId}`,
          "toolu_e2e_adf_escape_dismiss",
          "AskUserQuestion was declined",
        ],
      },
      "After Escape dismiss, the declined tool_result did not enter the model completion request",
      60000,
    );
    await waitForV4TimelineContaining("E2E_ADF_ESCAPE_DISMISS_ACK", 60000);
  });
});

// --- helpers ---

interface ElicitationKeyboardSnapshot {
  activeText: string;
  bodyText: string;
  cardFocused: boolean;
  pageText: string | null;
  selectedTexts: string[];
  visible: boolean;
}

async function waitForElicitationVisible(questionContains: string) {
  let latest: ElicitationKeyboardSnapshot | null = null;
  try {
    await browser.waitUntil(
      async () => {
        latest = await getElicitationKeyboardSnapshot();
        return latest.visible && latest.bodyText.includes(questionContains);
      },
      {
        timeout: 60000,
        timeoutMsg: `AskUserQuestion dialog did not appear or did not contain "${questionContains}"`,
      },
    );
  } catch (error) {
    latest = await getElicitationKeyboardSnapshot();
    throw new Error(`AskUserQuestion dialog did not appear; snapshot=${JSON.stringify(latest)}`, {
      cause: error,
    });
  }
}

async function waitForElicitationPage(pageText: string, questionContains: string) {
  let latest: ElicitationKeyboardSnapshot | null = null;
  try {
    await browser.waitUntil(
      async () => {
        latest = await getElicitationKeyboardSnapshot();
        return (
          latest.visible &&
          latest.pageText === pageText &&
          latest.bodyText.includes(questionContains)
        );
      },
      {
        timeout: 60000,
        timeoutMsg: `AskUserQuestion did not advance to the target question ${pageText} ${questionContains}`,
      },
    );
  } catch (error) {
    latest = await getElicitationKeyboardSnapshot();
    throw new Error(
      `AskUserQuestion did not advance to the target question; expected=${pageText}/${questionContains}; snapshot=${JSON.stringify(latest)}`,
      { cause: error },
    );
  }
}

async function expectNoOptionPreSelected() {
  let latest: ElicitationKeyboardSnapshot | null = null;
  try {
    await browser.waitUntil(
      async () => {
        latest = await getElicitationKeyboardSnapshot();
        return latest.cardFocused && latest.activeText === "" && latest.selectedTexts.length === 0;
      },
      {
        timeout: 10000,
        timeoutMsg: "AskUserQuestion dialog should not have preselected options",
      },
    );
  } catch (error) {
    latest = await getElicitationKeyboardSnapshot();
    throw new Error(
      `AskUserQuestion dialog should not have preselected options; snapshot=${JSON.stringify(latest)}`,
      {
        cause: error,
      },
    );
  }
}

async function expectNoOptionSelected() {
  let latest: ElicitationKeyboardSnapshot | null = null;
  try {
    await browser.waitUntil(
      async () => {
        latest = await getElicitationKeyboardSnapshot();
        return latest.selectedTexts.length === 0;
      },
      {
        timeout: 10000,
        timeoutMsg: "AskUserQuestion dialog should not have selected options",
      },
    );
  } catch (error) {
    latest = await getElicitationKeyboardSnapshot();
    throw new Error(
      `AskUserQuestion dialog should not have selected options; snapshot=${JSON.stringify(latest)}`,
      {
        cause: error,
      },
    );
  }
}

async function expectActiveOption(optionText: string) {
  let latest: ElicitationKeyboardSnapshot | null = null;
  try {
    await browser.waitUntil(
      async () => {
        latest = await getElicitationKeyboardSnapshot();
        return latest.activeText.includes(optionText);
      },
      {
        timeout: 10000,
        timeoutMsg: `AskUserQuestion focused option is not "${optionText}"`,
      },
    );
  } catch (error) {
    latest = await getElicitationKeyboardSnapshot();
    throw new Error(
      `AskUserQuestion focused option is not "${optionText}"; snapshot=${JSON.stringify(latest)}`,
      { cause: error },
    );
  }
}

async function expectOptionChecked(optionText: string, checked: boolean) {
  let latest: ElicitationKeyboardSnapshot | null = null;
  try {
    await browser.waitUntil(
      async () => {
        latest = await getElicitationKeyboardSnapshot();
        const isSelected = latest.selectedTexts.some((t) => t.includes(optionText));
        return isSelected === checked;
      },
      {
        timeout: 10000,
        timeoutMsg: `AskUserQuestion checked state did not match; option=${optionText} expectedChecked=${checked}`,
      },
    );
  } catch (error) {
    latest = await getElicitationKeyboardSnapshot();
    throw new Error(
      `AskUserQuestion checked state did not match; option=${optionText} expectedChecked=${checked}; snapshot=${JSON.stringify(latest)}`,
      { cause: error },
    );
  }
}

async function expectOptionSelected(optionText: string, selected: boolean) {
  let latest: ElicitationKeyboardSnapshot | null = null;
  try {
    await browser.waitUntil(
      async () => {
        latest = await getElicitationKeyboardSnapshot();
        const isSelected = latest.selectedTexts.some((text) => text.includes(optionText));
        return isSelected === selected;
      },
      {
        timeout: 10000,
        timeoutMsg: `AskUserQuestion single-select state did not match; option=${optionText} expectedSelected=${selected}`,
      },
    );
  } catch (error) {
    latest = await getElicitationKeyboardSnapshot();
    throw new Error(
      `AskUserQuestion single-select state did not match; option=${optionText} expectedSelected=${selected}; snapshot=${JSON.stringify(latest)}`,
      { cause: error },
    );
  }
}

async function clickPrimaryAction() {
  const button = await $('[data-elicitation-dialog-footer="true"] button:last-child');
  await button.waitForDisplayed({ timeout: 10000 });
  await button.click();
}

async function waitForElicitationClosed() {
  await browser.waitUntil(
    async () =>
      !(await browser.execute(() =>
        Boolean(document.querySelector('[data-elicitation-dialog-card="true"]')),
      )),
    {
      timeout: 10000,
      timeoutMsg: "AskUserQuestion dialog did not close after Escape",
    },
  );
}

function getElicitationKeyboardSnapshot(): Promise<ElicitationKeyboardSnapshot> {
  return browser.execute(() => {
    const normalizeText = (value: string | null | undefined) =>
      (value ?? "").replace(/\u00a0/g, " ").trim();
    const body = document.querySelector<HTMLElement>('[data-elicitation-dialog-body="true"]');
    const focused = document.activeElement as HTMLElement | null;
    const card = document.querySelector<HTMLElement>('[data-elicitation-dialog-card="true"]');
    // Reason for fix: roving tabindex will still give the first item tabindex=0 when the card is focused; only
    // document.activeElement can prove that the option has obtained real keyboard focus.
    const activeOption = focused?.closest<HTMLElement>('button[role="option"],[role="checkbox"]');
    const pageText =
      normalizeText(body?.innerText)
        .match(/\b\d+\s*\/\s*\d+\b/)?.[0]
        ?.replace(/\s+/g, " ") ?? null;
    const selectedTexts = Array.from(
      body?.querySelectorAll<HTMLElement>(
        'button[role="option"][aria-selected="true"],[role="checkbox"][aria-checked="true"]',
      ) ?? [],
    ).map((element) => normalizeText(element.innerText));

    return {
      activeText: normalizeText(activeOption?.innerText),
      bodyText: normalizeText(body?.innerText),
      cardFocused: focused === card,
      pageText,
      selectedTexts,
      visible: Boolean(body),
    };
  });
}
