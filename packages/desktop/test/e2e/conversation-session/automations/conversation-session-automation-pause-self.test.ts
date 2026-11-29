import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  TID_AUTOMATION_CARD,
  TID_AUTOMATION_CREATE_MANUALLY,
  TID_AUTOMATION_CREATE_MENU,
  TID_AUTOMATION_FORM_PROMPT,
  TID_AUTOMATION_FORM_SUBMIT,
  TID_AUTOMATION_FORM_TITLE,
  TID_AUTOMATION_FREQUENCY_OPTION,
  TID_AUTOMATION_RUN_NOW,
  TID_AUTOMATION_SCHEDULE_ADD,
  TID_AUTOMATIONS_OPEN,
  TID_TASK_ITEM,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  clickTestIdByWebDriver,
  pinE2ELocale,
  setInputValueByTestIdDom,
  waitForDefaultWorkspaceReady,
} from "#e2e/helpers/desktop-app";
import {
  getUpstreamRequestToolNames,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import { waitForToolCallBlockByToolName } from "#e2e/helpers/conversation-session-tool";
import {
  prepareV4ConversationE2E,
  selectV4TaskById,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";
import { UPSTREAM_MODEL, selectUpstreamModelById } from "#e2e/helpers/upstream-provider";

// Aligned with the upstream fixture of the same name: the first response fixed call of the execution round CronPauseSelf without parameters,
// The pause target can only come from the current round of automationId injected by Host admission, and the fixture is not allowed to pass any id.
const MARKER = "E2E_AUTOMATION_PAUSE_SELF";
const RUN_PROMPT = `${MARKER} Check the stop condition; when it is met, call CronPauseSelf to pause this task`;
const AUTOMATION_TITLE = "E2E_PAUSE_SELF_TASK";
const FINAL_TOKEN = "E2E_AUTOMATION_PAUSE_SELF_DONE";

describe("The automation execution wheel pauses itself E2E through CronPauseSelf", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("UI creation → run immediately → CronPauseSelf → task to paused → list card display is paused", async function () {
    this.timeout(150000);
    await waitForDefaultWorkspaceReady(90_000);

    await prepareV4ConversationE2E({ resetDraftBeforeProvider: true });
    // The first frame follows the host language, which is English on mac runner; seedSettings is invalid for the started renderer, and pinE2ELocale must be used.
    await pinE2ELocale("zh-CN");

    await clickTestIdByDom(TID_AUTOMATIONS_OPEN, {
      timeoutMsg: "Scheduled task entry did not appear in the sidebar",
    });
    await clickTestIdByWebDriver(TID_AUTOMATION_CREATE_MENU, {
      timeoutMsg: "Scheduled task create dropdown did not appear",
    });
    await clickTestIdByDom(TID_AUTOMATION_CREATE_MANUALLY, {
      timeoutMsg: "Create dropdown has no manual create entry",
    });
    await setInputValueByTestIdDom(TID_AUTOMATION_FORM_TITLE, AUTOMATION_TITLE);
    await setInputValueByTestIdDom(TID_AUTOMATION_FORM_PROMPT, RUN_PROMPT);
    // The account mock will provide a default model; the form explicitly selects the playback model of the case and does not rely on the workspace default value.
    await selectUpstreamModelById(UPSTREAM_MODEL, { afterModelItemClick: () => true });
    // The new state has no schedule by default; explicitly add each day to ensure that the task is in the active state with scheduling before suspension.
    await clickTestIdByWebDriver(TID_AUTOMATION_SCHEDULE_ADD, {
      timeoutMsg: "Scheduled task create page has no add-schedule entry",
    });
    await clickTestIdByDom(testId(TID_AUTOMATION_FREQUENCY_OPTION, "daily"), {
      timeoutMsg: "Add-schedule menu has no daily option",
    });
    await clickTestIdByDom(TID_AUTOMATION_FORM_SUBMIT, {
      timeoutMsg: "Scheduled task create button is not clickable",
    });

    // The Chinese copy below matches the zh-CN locale resource.
    const initialCardText = await waitForAutomationCardText(AUTOMATION_TITLE, "已运行 0 次");
    expect(initialCardText).toContain("下次运行");
    expect(initialCardText).not.toContain("已暂停");
    const createdRecord = readAutomationRecordByTitle(AUTOMATION_TITLE);
    expect(createdRecord).toMatchObject({ enabled: 1, lifecycleStatus: "active" });

    await clickAutomationCardByTitle(AUTOMATION_TITLE);
    await clickTestIdByDom(TID_AUTOMATION_RUN_NOW, {
      timeout: 15000,
      timeoutMsg: "Scheduled task edit page has no run-now button",
    });

    // Task lines will truncate long titles; position them with stable markers that will not be truncated, and cannot match visible text with the full prompt.
    const taskId = await waitForTaskItemContaining(MARKER);
    await selectV4TaskById(taskId);
    await waitForV4TimelineContaining(RUN_PROMPT);
    // CronPauseSelf is displayed as a normal tool line and does not generate any cards.
    await waitForToolCallBlockByToolName("CronPauseSelf", 60000);
    await waitForV4TimelineContaining(FINAL_TOKEN, 90000);
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId === taskId && !snapshot.canStop,
      "Scheduled task run session did not complete",
      90000,
    );

    // Execution wheel tool surface: read-only CronList + CronPauseSelf that only applies to this round; the three write tools must be hidden.
    const runRequest = { lastUserMessageIncludes: [RUN_PROMPT] };
    await waitForUpstreamRequest(
      runRequest,
      "No provider request was captured for the scheduled task run-now",
    );
    const runToolNames = await getUpstreamRequestToolNames(runRequest);
    expect(runToolNames).toContain("CronList");
    expect(runToolNames).toContain("CronPauseSelf");
    expect(runToolNames).not.toContain("CronCreate");
    expect(runToolNames).not.toContain("CronUpdate");
    expect(runToolNames).not.toContain("CronDelete");

    // Host conditional suspension only changes enabled / lifecycle_status; the cumulative number of manual runs is retained with the original schedule.
    const pausedRecord = readAutomationRecordByTitle(AUTOMATION_TITLE);
    expect(pausedRecord).toMatchObject({
      automationId: createdRecord!.automationId,
      enabled: 0,
      lifecycleStatus: "paused",
      runCount: 1,
    });
    expect(pausedRecord!.nextRunAt).toBe(createdRecord!.nextRunAt);

    // No push: The list reads the status when remounting, and the original Card displays "Paused" and no longer displays "Next Run".
    await clickTestIdByDom(TID_AUTOMATIONS_OPEN, {
      timeoutMsg: "Could not return to the scheduled task list after the run completed",
    });
    const pausedCardText = await waitForAutomationCardText(AUTOMATION_TITLE, "已暂停");
    expect(pausedCardText).toContain("已运行 1 次");
    expect(pausedCardText).not.toContain("下次运行");
  });
});

interface AutomationRecord {
  automationId: string;
  enabled: number;
  lifecycleStatus: string;
  nextRunAt: number | null;
  runCount: number;
}

function automationDatabasePath(): string {
  return join(homedir(), ".pixcode", "v2", "tasks-index.sqlite");
}

function readAutomationRecordByTitle(title: string): AutomationRecord | null {
  // Node's built-in SQLite currently only provides synchronization DatabaseSync; E2E only makes one read-only query at a time and closes it immediately.
  const database = new DatabaseSync(automationDatabasePath(), { readOnly: true });
  try {
    const row = database
      .prepare(
        `SELECT automation_id, enabled, lifecycle_status, next_run_at, run_count
         FROM automations
         WHERE title = ?`,
      )
      .get(title) as
      | {
          automation_id: string;
          enabled: number;
          lifecycle_status: string;
          next_run_at: number | null;
          run_count: number;
        }
      | undefined;
    return row
      ? {
          automationId: row.automation_id,
          enabled: row.enabled,
          lifecycleStatus: row.lifecycle_status,
          nextRunAt: row.next_run_at,
          runCount: row.run_count,
        }
      : null;
  } finally {
    database.close();
  }
}

async function clickAutomationCardByTitle(title: string): Promise<void> {
  let latestTitles: string[] = [];
  await browser.waitUntil(
    async () => {
      const result = await browser.execute(
        (cardTestId, expectedTitle) => {
          const cards = Array.from(
            document.querySelectorAll<HTMLElement>(`[data-testid="${cardTestId}"]`),
          );
          const target = cards.find((card) => card.innerText.includes(expectedTitle));
          target?.click();
          return { clicked: Boolean(target), titles: cards.map((card) => card.innerText) };
        },
        TID_AUTOMATION_CARD,
        title,
      );
      latestTitles = result.titles;
      return result.clicked;
    },
    {
      timeout: 15000,
      timeoutMsg: `Did not find the newly created scheduled task card: ${title}; latest=${latestTitles.join(" | ")}`,
    },
  );
}

async function waitForAutomationCardText(title: string, expectedText: string): Promise<string> {
  let latestText = "";
  await browser.waitUntil(
    async () => {
      latestText = await browser.execute(
        (cardTestId, expectedTitle) => {
          const cards = Array.from(
            document.querySelectorAll<HTMLElement>(`[data-testid="${cardTestId}"]`),
          );
          return cards.find((card) => card.innerText.includes(expectedTitle))?.innerText ?? "";
        },
        TID_AUTOMATION_CARD,
        title,
      );
      return latestText.includes(expectedText);
    },
    {
      timeout: 15000,
      timeoutMsg: `Scheduled task card did not show "${expectedText}": ${title}; latest=${latestText}`,
    },
  );
  return latestText;
}

async function waitForTaskItemContaining(title: string): Promise<string> {
  let taskId: string | null = null;
  let latestTitles: string[] = [];
  await browser.waitUntil(
    async () => {
      const result = await browser.execute(
        (baseTestId, expectedTitle) => {
          const prefix = `${baseTestId}-`;
          const items = Array.from(
            document.querySelectorAll<HTMLElement>(`[data-testid^="${prefix}"]`),
          );
          const target = items.find((item) => item.innerText.includes(expectedTitle));
          return {
            taskId: target?.dataset.testid?.slice(prefix.length) ?? null,
            titles: items.map((item) => item.innerText),
          };
        },
        TID_TASK_ITEM,
        title,
      );
      taskId = result.taskId;
      latestTitles = result.titles;
      return Boolean(taskId);
    },
    {
      // run_now is dispatched directly from the current host without waiting for the scheduler tick.
      timeout: 12000,
      timeoutMsg: `Run-now did not dispatch directly; no run session appeared in the sidebar within 12 seconds: ${title}; latest=${latestTitles.join(" | ")}`,
    },
  );
  if (!taskId) throw new Error("Missing run-session taskId after run-now");
  return taskId;
}
