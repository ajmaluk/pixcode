import { TID_TASK_ITEM, TID_WORKSPACE_TITLE, testId } from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4ComposerText,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";

const PROMPT_MARKER = "E2E_TITLE_SIDECAR_TIMEOUT";
const SKILL_LINK =
  "[$e2e-case-lifecycle](/Users/dev/workspace/z-code/.agents/skills/e2e-case-lifecycle/SKILL.md)";
const FINAL_TOKEN = "e2e-title-timeout-ok";
const GENERATED_TITLE = "e2e-case-lifecycle skill notes";

describe("conversation session title generation timeout", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("The task title should still be written back when the message starts with a skill link and the title sidecar is slower than 15s but less than 60s", async function () {
    this.timeout(120000);

    await prepareV4ConversationE2E();

    const runId = Date.now();
    const prompt = `${SKILL_LINK} ${PROMPT_MARKER}_${runId}: answer in one sentence, and the final answer must contain only ${FINAL_TOKEN}`;
    await sendV4Prompt(prompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after the title-timeout case first send",
    );
    await waitForV4UserMessageContaining(PROMPT_MARKER);

    const runningSnapshot = await waitForV4ConversationState(
      (snapshot) => Boolean(snapshot.sessionId || snapshot.taskId),
      "Title-timeout case did not create a task after the first send",
      30000,
    );
    const taskId = runningSnapshot.sessionId || runningSnapshot.taskId;
    if (!taskId) {
      throw new Error("Title-timeout case is missing taskId; cannot assert the title write-back");
    }

    await waitForV4AssistantMessageContaining(FINAL_TOKEN);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      "Title-timeout case did not return to idle after the main reply completed",
      90000,
    );

    // The running video shows that the title has been updated; the old taskListCache no longer holds the task in V4, check the real Header and sidebar instead.
    await waitForHeaderTitle(GENERATED_TITLE);
    await waitForTaskItemTitle(taskId, GENERATED_TITLE);
  });
});

async function waitForHeaderTitle(expectedTitle: string) {
  await browser.waitUntil(
    async () =>
      browser.execute(
        (titleTestId, title) => {
          const header = document.querySelector<HTMLElement>(`[data-testid="${titleTestId}"]`);
          return header?.innerText.includes(title) || header?.getAttribute("title") === title;
        },
        TID_WORKSPACE_TITLE,
        expectedTitle,
      ),
    {
      timeout: 70000,
      timeoutMsg: `WorkspaceHeader did not show the generated title: ${expectedTitle}`,
    },
  );
}

async function waitForTaskItemTitle(taskId: string, expectedTitle: string) {
  const taskItemTestId = testId(TID_TASK_ITEM, taskId);
  await browser.waitUntil(
    async () =>
      browser.execute(
        (itemTestId, title) => {
          const item = document.querySelector<HTMLElement>(`[data-testid="${itemTestId}"]`);
          return item?.innerText.includes(title) ?? false;
        },
        taskItemTestId,
        expectedTitle,
      ),
    {
      timeout: 10000,
      timeoutMsg: `Task list did not show the generated title: ${expectedTitle}`,
    },
  );
}
