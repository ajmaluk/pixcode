import { ASK_USER_QUESTION_E2E_CLOCK_SCALE_ENV } from "@pixcode/shared";
import {
  TID_SETTINGS_ASK_USER_QUESTION_AUTO_RESOLUTION_SWITCH,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom, readSettings } from "#e2e/helpers/desktop-app";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4ComposerText,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import { waitForToolCallBlockByToolName } from "#e2e/helpers/conversation-session-tool";

const FIRST_PROMPT = "E2E_ASK_AUTO_RESOLUTION_SETTING_FIRST";
const FIRST_ANSWER = "E2E_ASK_AUTO_RESOLUTION_SETTING_FIRST_ANSWER";
const FIRST_FINAL = "E2E_ASK_AUTO_RESOLUTION_SETTING_FIRST_DONE";
const SECOND_PROMPT = "E2E_ASK_AUTO_RESOLUTION_SETTING_SECOND";
const SECOND_FINAL = "E2E_ASK_AUTO_RESOLUTION_SETTING_SECOND_AUTO_DONE";

describe("AskUserQuestion automatically continues setting up GUI candidates", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("After being closed during the timing, it is still waiting across deadlines. It will not be traced back when it is reopened. New problem recovery will continue automatically.", async function () {
    this.timeout(180_000);
    const clockScale = requireInjectedClockScale();
    const acceleratedDeadlineMs = Math.ceil(300_000 / clockScale);

    await prepareV4ConversationE2E();
    await setAutoResolutionEnabled(true);

    await sendV4Prompt(
      `${FIRST_PROMPT}: call AskUserQuestion exactly once, then wait for my answer. ` +
        `After the answer, reply with ${FIRST_FINAL}.`,
    );
    await waitForV4ComposerText(
      "",
      "Input was not cleared after the first AskUserQuestion submission",
    );
    await waitForV4UserMessageContaining(FIRST_PROMPT);
    await waitForToolCallBlockByToolName("AskUserQuestion", 60_000);
    await waitForElicitationDialog(FIRST_PROMPT);

    await setAutoResolutionEnabled(false);
    await waitForElicitationDialog(FIRST_PROMPT);
    await browser.pause(acceleratedDeadlineMs + 1_000);
    await waitForElicitationDialog(FIRST_PROMPT);

    await setAutoResolutionEnabled(true);
    await browser.pause(acceleratedDeadlineMs + 1_000);
    await waitForElicitationDialog(FIRST_PROMPT);

    await submitCustomAnswer(FIRST_ANSWER);
    await waitForV4AssistantMessageContaining(FIRST_FINAL);

    await sendV4Prompt(
      `${SECOND_PROMPT}: call AskUserQuestion exactly once, then wait for my answer. ` +
        `After automatic continuation, reply with ${SECOND_FINAL}.`,
    );
    await waitForV4ComposerText(
      "",
      "Input was not cleared after the second AskUserQuestion submission",
    );
    await waitForToolCallBlockByToolName("AskUserQuestion", 60_000);
    await waitForElicitationDialog(SECOND_PROMPT);
    await waitForV4AssistantMessageContaining(SECOND_FINAL);
  });
});

function requireInjectedClockScale(): number {
  const rawScale = process.env[ASK_USER_QUESTION_E2E_CLOCK_SCALE_ENV]?.trim();
  const scale = Number(rawScale);
  if (!Number.isFinite(scale) || scale < 20 || scale > 30) {
    throw new Error(
      `This case requires ${ASK_USER_QUESTION_E2E_CLOCK_SCALE_ENV}=20 (20-30 allowed), ` +
        "so the injectable test runtime clock can cross the original five-minute deadline.",
    );
  }
  return scale;
}

async function setAutoResolutionEnabled(enabled: boolean): Promise<void> {
  await openAgentBehaviorSettings();
  if ((await readAutoResolutionSwitch()) !== enabled) {
    await clickTestIdByDom(TID_SETTINGS_ASK_USER_QUESTION_AUTO_RESOLUTION_SWITCH, {
      timeout: 15_000,
      timeoutMsg: "Question auto-continue toggle is not clickable",
    });
  }
  await browser.waitUntil(
    async () => {
      const checked = await readAutoResolutionSwitch();
      const persisted = (await readSettings()).askUserQuestionAutoResolutionEnabled;
      return checked === enabled && persisted === enabled;
    },
    {
      timeout: 15_000,
      timeoutMsg: `Question auto-continue setting was not persisted as ${String(enabled)}`,
    },
  );
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
    timeout: 15_000,
    timeoutMsg: "Settings page back button did not appear",
  });
}

async function openAgentBehaviorSettings(): Promise<void> {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
    timeout: 15_000,
    timeoutMsg: "Could not find the settings entry button",
  });
  await browser.waitUntil(
    async () =>
      browser.execute(
        (settingsPageTestId) =>
          Boolean(document.querySelector(`[data-testid="${settingsPageTestId}"]`)),
        TID_SETTINGS_PAGE,
      ),
    { timeout: 15_000, timeoutMsg: "Settings page did not open" },
  );
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "agentBehavior"), {
    timeout: 15_000,
    timeoutMsg: "Settings page has no behavior and tools section entry",
  });
  await browser.waitUntil(async () => (await readAutoResolutionSwitch()) !== null, {
    timeout: 15_000,
    timeoutMsg: "Behavior and tools settings has no question auto-continue toggle",
  });
}

function readAutoResolutionSwitch(): Promise<boolean | null> {
  return browser.execute((switchTestId) => {
    const control = document.querySelector<HTMLElement>(`[data-testid="${switchTestId}"]`);
    if (!control) return null;
    return (
      control.getAttribute("aria-checked") === "true" ||
      control.getAttribute("data-state") === "checked"
    );
  }, TID_SETTINGS_ASK_USER_QUESTION_AUTO_RESOLUTION_SWITCH);
}

async function waitForElicitationDialog(marker: string): Promise<void> {
  let latest = "";
  await browser.waitUntil(
    async () => {
      latest = await browser.execute(() => {
        const body = document.querySelector<HTMLElement>('[data-elicitation-dialog-body="true"]');
        return body?.innerText ?? "";
      });
      return latest.includes(marker);
    },
    {
      timeout: 15_000,
      timeoutMsg: `AskUserQuestion is still not waiting: marker=${marker}; latest=${latest}`,
    },
  );
}

async function submitCustomAnswer(answer: string): Promise<void> {
  const input = await $('[data-elicitation-dialog-body="true"] textarea');
  await input.waitForDisplayed({ timeout: 15_000 });
  await input.setValue(answer);
  const submitted = (await browser.execute(() => {
    const footer = document.querySelector<HTMLElement>('[data-elicitation-dialog-footer="true"]');
    const button = Array.from(footer?.querySelectorAll<HTMLButtonElement>("button") ?? []).find(
      (candidate) => {
        const text = (candidate.textContent ?? "").trim();
        // The Chinese alternative below matches the zh-CN locale resource.
        return text === "Submit" || text === "提交";
      },
    );
    button?.click();
    return Boolean(button);
  })) as boolean;
  expect(submitted).toBe(true);
}
