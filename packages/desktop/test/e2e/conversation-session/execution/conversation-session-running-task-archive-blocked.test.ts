import {
  TID_TASK_ARCHIVE,
  TID_TASK_ITEM,
  TID_WORKSPACE_MORE_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  clickV4Stop,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";

const CASE_TIMEOUT_MS = 180_000;
const PROMPT_MARKER = "E2E_RUNNING_TASK_ARCHIVE_BLOCKED";
// The Chinese alternatives below match the zh-CN locale resource.
const BLOCKED_HINTS = ["任务运行中，请先停止后再归档", "Stop the task before archiving it"];
const ARCHIVE_LABELS = ["归档任务", "Archive task"];

describe("Archiving of running tasks is prohibited", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("The sidebar archive entry is disabled and prompted during operation, and the Header menu does not provide archiving. It will be restored after stopping.", async function () {
    this.timeout(CASE_TIMEOUT_MS);

    await prepareV4ConversationE2E();
    await sendV4Prompt(`E2E_HOLD_STREAM ${PROMPT_MARKER}: keep running until stopped.`);
    const running = await waitForV4Pane(
      (snapshot) =>
        snapshot.canStop && Boolean(snapshot.sessionId && snapshot.sessionId !== "draft"),
      "Task did not enter the running state",
      60_000,
    );
    const taskId = running.sessionId!;

    await waitForArchiveButtonDisabled(
      taskId,
      true,
      "Archive button for the running task is not disabled",
    );
    expect(BLOCKED_HINTS).toContain(await readArchiveTooltip(taskId));

    const row = $(`[data-testid="${testId(TID_TASK_ITEM, taskId)}"]`);
    await row.click({ button: "right" });
    const contextArchive = await waitForMenuItem(
      ARCHIVE_LABELS,
      "Context menu has no archive item",
    );
    expect(await contextArchive.getAttribute("data-disabled")).not.toBeNull();
    expect(BLOCKED_HINTS).toContain(await contextArchive.getAttribute("title"));
    await browser.keys("Escape");

    await $(`[data-testid="${TID_WORKSPACE_MORE_BUTTON}"]`).click();
    await waitForMenuItem(["重命名任务", "Rename task"], "Header more menu did not open");
    expect(await readMenuItemLabels()).not.toEqual(expect.arrayContaining([ARCHIVE_LABELS[0]]));
    expect(await readMenuItemLabels()).not.toEqual(expect.arrayContaining([ARCHIVE_LABELS[1]]));
    await browser.keys("Escape");

    await clickV4Stop();
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId === taskId && !snapshot.canStop,
      "Task is still running after Stop",
      30_000,
    );
    await waitForArchiveButtonDisabled(
      taskId,
      false,
      "Archive button is still disabled after Stop",
    );
  });
});

async function readArchiveButtonDisabled(taskId: string): Promise<boolean | null> {
  const row = $(`[data-testid="${testId(TID_TASK_ITEM, taskId)}"]`);
  await row.moveTo();
  return browser.execute(
    (id) => {
      const button = document.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);
      return button ? button.disabled : null;
    },
    testId(TID_TASK_ARCHIVE, taskId),
  );
}

async function waitForArchiveButtonDisabled(
  taskId: string,
  expected: boolean,
  timeoutMsg: string,
): Promise<void> {
  await browser.waitUntil(async () => (await readArchiveButtonDisabled(taskId)) === expected, {
    timeout: 30_000,
    timeoutMsg,
  });
}

async function readArchiveTooltip(taskId: string): Promise<string> {
  const trigger = $(`[data-testid="${testId(TID_TASK_ARCHIVE, taskId)}"]`).parentElement();
  await trigger.moveTo();
  const tooltip = $('[data-slot="tooltip-content"]');
  await tooltip.waitForDisplayed({
    timeout: 10_000,
    timeoutMsg: "Archive button did not show a tooltip",
  });
  return (await tooltip.getText()).trim();
}

async function readMenuItemLabels(): Promise<string[]> {
  return browser.execute(() =>
    Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).map((item) =>
      (item.textContent ?? "").trim(),
    ),
  );
}

async function waitForMenuItem(labels: string[], timeoutMsg: string) {
  const selector = `//*[@role="menuitem" and (${labels
    .map((label) => `normalize-space(.)="${label}"`)
    .join(" or ")})]`;
  const item = $(selector);
  await item.waitForDisplayed({ timeout: 15_000, timeoutMsg });
  return item;
}
