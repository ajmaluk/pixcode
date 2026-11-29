import { openWorkspaceDraftFromSidebar } from "#e2e/helpers/workspace-agent-warmup";
import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  testId,
  TID_AUTOMATION_CREATE_MANUALLY,
  TID_AUTOMATION_CREATE_MENU,
  TID_AUTOMATION_CUSTOM_CONFIRM,
  TID_AUTOMATION_CUSTOM_INTERVAL_SELECT,
  TID_AUTOMATION_CUSTOM_REPEAT_EDIT,
  TID_AUTOMATION_FORM_PROMPT,
  TID_AUTOMATION_FORM_SUBMIT,
  TID_AUTOMATION_FORM_TITLE,
  TID_AUTOMATION_FREQUENCY_OPTION,
  TID_AUTOMATION_SCHEDULE_ADD,
  TID_AUTOMATION_SCHEDULE_PREVIEW,
  TID_AUTOMATIONS_LIST,
  TID_AUTOMATIONS_OPEN,
  TID_CRON_CREATE_CARD,
  TID_CRON_CREATE_OPEN,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  DEFAULT_WORKSPACE,
  clickTestIdByDom,
  clickTestIdByWebDriver,
  setInputValueByTestIdDom,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import {
  expandAssistantHistoriesWithContent,
  getToolCallDiagnostics,
} from "#e2e/helpers/conversation-session-tool-diagnostics";
import { waitForToolCallBlockByToolName } from "#e2e/helpers/conversation-session-tool";
import {
  approveV4Permission,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

// Aligned with the upstream fixture of the same name: CronList returns the real automationId of the UI creation task,
// The replay server then injects the ID into CronUpdate, prohibiting the use of fixed or guessed IDs to bypass the query link.
const MARKER = "E2E_AUTOMATION_CRON_UPDATE";
const ORIGINAL_TITLE = "E2E_CRON_UPDATE_ORIGINAL";
const UPDATED_TITLE = "E2E_CRON_UPDATE_UPDATED";
const ORIGINAL_PROMPT = "E2E_CRON_UPDATE_ORIGINAL_PROMPT";
const UPDATED_PROMPT = "E2E_CRON_UPDATE_UPDATED_PROMPT";
const FINAL_TOKEN = "E2E_CRON_UPDATE_DONE";
const UPDATED_INTERVAL = 200;
const UPDATED_COMPATIBLE_CRON = "30 10 * * *";

describe("In-session CronUpdate updates existing scheduled tasks E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("UI creation → CronList → CronUpdate → Update card → Same task details", async function () {
    this.timeout(150000);

    await prepareV4ConversationE2E({ resetDraftBeforeProvider: true });

    // First create an existing task in the workspace through the real UI to ensure that the CronList is not querying fixture forged records.
    await clickTestIdByDom(TID_AUTOMATIONS_OPEN, {
      timeoutMsg: "Scheduled task entry did not appear in the sidebar",
    });
    await clickTestIdByWebDriver(TID_AUTOMATION_CREATE_MENU, {
      timeoutMsg: "Scheduled task create dropdown did not appear",
    });
    await clickTestIdByDom(TID_AUTOMATION_CREATE_MANUALLY, {
      timeoutMsg: "Create dropdown has no manual create entry",
    });
    await setInputValueByTestIdDom(TID_AUTOMATION_FORM_TITLE, ORIGINAL_TITLE);
    await setInputValueByTestIdDom(TID_AUTOMATION_FORM_PROMPT, ORIGINAL_PROMPT);
    // New configurations after MR 1622 do not have a schedule by default; explicitly select each day to avoid relying on the removed implicit default cron.
    await clickTestIdByWebDriver(TID_AUTOMATION_SCHEDULE_ADD, {
      timeoutMsg: "Scheduled task create page has no add-schedule entry",
    });
    await clickTestIdByDom(testId(TID_AUTOMATION_FREQUENCY_OPTION, "daily"), {
      timeoutMsg: "Add-schedule menu has no daily option",
    });
    await clickTestIdByDom(TID_AUTOMATION_FORM_SUBMIT, {
      timeoutMsg: "Scheduled task create button is not clickable",
    });
    await waitForTestIdByDom(TID_AUTOMATIONS_LIST, {
      timeout: 15000,
      timeoutMsg: "Did not return to the scheduled task list after creation",
    });
    const originalAutomation = await waitForAutomationRecordByTitle(ORIGINAL_TITLE);

    // A normal desktop-continuous session first queries the real ID and then performs a patch update on the same record.
    // CronList queries by workspace; the global draft does not belong to the project where Automation was just created.
    await openWorkspaceDraftFromSidebar(DEFAULT_WORKSPACE);
    await sendV4Prompt(`${MARKER} Query and update the existing scheduled task first`);
    await waitForV4TimelineContaining(MARKER);
    // Automatic compact will recycle early tool output; confirm only by pressing the DOM track before approval
    // CronList → CronUpdate. The real ID is obtained by the replay server from CronList tool_result
    // Dynamically injected, and finally reconciled with the automationId of the database before creation.
    await waitForToolCallBlockByToolName("CronUpdate", 60000);
    await expandAssistantHistoriesWithContent();
    const pendingDiagnostics = await getToolCallDiagnostics(null);
    const pendingToolNames = pendingDiagnostics.blocks.map((block) => block.toolName);
    expect(pendingToolNames).toContain("CronList");
    expect(pendingToolNames).toContain("CronUpdate");
    expect(pendingToolNames).not.toContain("CronCreate");
    expect(pendingToolNames).not.toContain("CronDelete");
    await approveV4Permission();
    await waitForV4TimelineContaining(FINAL_TOKEN, 90000);
    await waitForV4Pane(
      (snapshot) =>
        snapshot.sessionId !== null && snapshot.sessionId !== "draft" && !snapshot.canStop,
      "CronUpdate session did not complete",
      90000,
    );

    // The successfully updated card reuses the scheduled task card style, but must display the updated definition.
    await waitForTestIdByDom(TID_CRON_CREATE_CARD, {
      timeout: 15000,
      timeoutMsg: "After CronUpdate completed, the update-success card was not rendered",
    });
    const cardText = await readTestIdText(TID_CRON_CREATE_CARD);
    expect(cardText).toContain(UPDATED_TITLE);
    expect(cardText).toContain(String(UPDATED_INTERVAL));
    expect(cardText).toContain("10:30");

    const updatedAutomation = readAutomationRecordById(originalAutomation.automationId);
    expect(updatedAutomation).toMatchObject({
      automationId: originalAutomation.automationId,
      cronExpr: UPDATED_COMPATIBLE_CRON,
      prompt: UPDATED_PROMPT,
      title: UPDATED_TITLE,
      scheduleRule: {
        unit: "daily",
        interval: UPDATED_INTERVAL,
        hour: 10,
        minute: 30,
      },
    });
    expect(countAutomationRecords()).toBe(1);

    // Bug regression: Final confirmation that only normal text is rendered and replies should not be mistakenly projected into text pseudo-file code blocks.
    expect(await countTextCodeBlocksInCardTurn()).toBe(0);

    await clickTestIdByDom(TID_CRON_CREATE_OPEN, {
      timeoutMsg: "CronUpdate card has no clickable scheduled task detail button",
    });
    await waitForTestIdByDom(TID_AUTOMATION_FORM_TITLE, {
      timeout: 15000,
      timeoutMsg: "Did not navigate to the updated scheduled task detail",
    });
    expect(await readTestIdValue(TID_AUTOMATION_FORM_TITLE)).toBe(UPDATED_TITLE);
    expect(await readTestIdValue(TID_AUTOMATION_FORM_PROMPT)).toBe(UPDATED_PROMPT);
    const schedulePreview = await readTestIdText(TID_AUTOMATION_SCHEDULE_PREVIEW);
    expect(schedulePreview).toContain(String(UPDATED_INTERVAL));
    expect(schedulePreview).toContain("10:30");
    await clickTestIdByDom(TID_AUTOMATION_CUSTOM_REPEAT_EDIT, {
      timeoutMsg: "No custom recurrence edit entry after CronUpdate",
    });
    await waitForTestIdByDom(TID_AUTOMATION_CUSTOM_INTERVAL_SELECT, {
      timeout: 10000,
      timeoutMsg: "Custom 200-day interval was not restored after CronUpdate",
    });
    expect(await readTestIdValue(TID_AUTOMATION_CUSTOM_INTERVAL_SELECT)).toBe(
      String(UPDATED_INTERVAL),
    );
    await clickTestIdByDom(TID_AUTOMATION_CUSTOM_CONFIRM, {
      timeoutMsg: "Custom recurrence editing for CronUpdate could not be closed",
    });
  });
});

interface AutomationRecord {
  automationId: string;
  cronExpr: string;
  prompt: string;
  scheduleRule?: Record<string, unknown>;
  title: string;
}

function automationDatabasePath(): string {
  return join(homedir(), ".pixcode", "v2", "tasks-index.sqlite");
}

function readAutomationRecordById(automationId: string): AutomationRecord | null {
  // Node's built-in SQLite currently only provides synchronization DatabaseSync; E2E only makes one read-only query at a time and closes it immediately.
  const database = new DatabaseSync(automationDatabasePath(), {
    readOnly: true,
  });
  try {
    const row = database
      .prepare(
        `SELECT automation_id, title, cron_expr, prompt, schedule_rule
         FROM automations
         WHERE automation_id = ?`,
      )
      .get(automationId) as
      | {
          automation_id: string;
          cron_expr: string;
          prompt: string;
          schedule_rule: string | null;
          title: string;
        }
      | undefined;
    return row
      ? {
          automationId: row.automation_id,
          cronExpr: row.cron_expr,
          prompt: row.prompt,
          ...(row.schedule_rule
            ? {
                scheduleRule: JSON.parse(row.schedule_rule) as Record<string, unknown>,
              }
            : {}),
          title: row.title,
        }
      : null;
  } finally {
    database.close();
  }
}

async function waitForAutomationRecordByTitle(title: string): Promise<AutomationRecord> {
  let record: AutomationRecord | null = null;
  await browser.waitUntil(
    async () => {
      const database = new DatabaseSync(automationDatabasePath(), {
        readOnly: true,
      });
      try {
        const row = database
          .prepare(
            `SELECT automation_id, title, cron_expr, prompt
             FROM automations
             WHERE title = ?`,
          )
          .get(title) as
          | {
              automation_id: string;
              cron_expr: string;
              prompt: string;
              title: string;
            }
          | undefined;
        record = row
          ? {
              automationId: row.automation_id,
              cronExpr: row.cron_expr,
              prompt: row.prompt,
              title: row.title,
            }
          : null;
        return record !== null;
      } finally {
        database.close();
      }
    },
    {
      timeout: 10000,
      timeoutMsg: `Did not find ${title} in the automation database`,
    },
  );
  if (!record) throw new Error(`Automation database record is empty: ${title}`);
  return record;
}

function countAutomationRecords(): number {
  const database = new DatabaseSync(automationDatabasePath(), {
    readOnly: true,
  });
  try {
    const row = database.prepare("SELECT COUNT(*) AS count FROM automations").get() as {
      count: number;
    };
    return row.count;
  } finally {
    database.close();
  }
}

async function readTestIdText(currentTestId: string): Promise<string> {
  return browser.execute((testId) => {
    const element = document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
    return element?.innerText.trim() ?? "";
  }, currentTestId);
}

async function readTestIdValue(currentTestId: string): Promise<string> {
  return browser.execute((testId) => {
    const element = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      `[data-testid="${testId}"]`,
    );
    return element?.value ?? "";
  }, currentTestId);
}

async function countTextCodeBlocksInCardTurn(): Promise<number> {
  return browser.execute((cardTestId) => {
    const card = document.querySelector<HTMLElement>(`[data-testid="${cardTestId}"]`);
    const turn = card?.closest<HTMLElement>("[data-turn-id]");
    return turn?.querySelectorAll('[data-language="text"]').length ?? -1;
  }, TID_CRON_CREATE_CARD);
}
