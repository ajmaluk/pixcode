import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  testId,
  TID_AUTOMATION_CARD,
  TID_AUTOMATION_CREATE_MANUALLY,
  TID_AUTOMATION_CUSTOM_CONFIRM,
  TID_AUTOMATION_CUSTOM_INTERVAL_DECREMENT,
  TID_AUTOMATION_CUSTOM_INTERVAL_INCREMENT,
  TID_AUTOMATION_CUSTOM_INTERVAL_SELECT,
  TID_AUTOMATION_CUSTOM_REPEAT_EDIT,
  TID_AUTOMATION_CUSTOM_UNIT_OPTION,
  TID_AUTOMATION_CUSTOM_UNIT_SELECT,
  TID_AUTOMATION_FORM_PROMPT,
  TID_AUTOMATION_FORM_SUBMIT,
  TID_AUTOMATION_FORM_TITLE,
  TID_AUTOMATION_FREQUENCY_OPTION,
  TID_AUTOMATION_SCHEDULE_ADD,
  TID_AUTOMATIONS_LIST,
  TID_AUTOMATIONS_OPEN,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  clickTestIdByWebDriver,
  setInputValueByTestIdDom,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import { prepareConversationE2E } from "#e2e/helpers/conversation-session";

const TARGET_INTERVAL = "29";

describe("Scheduled tasks customize long monthly intervals E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Use legally compatible cron every 29 months and save and restore by scheduleRule", async function () {
    this.timeout(150000);

    await prepareConversationE2E({ skipProvider: true });
    await clickTestIdByDom(TID_AUTOMATIONS_OPEN, {
      timeoutMsg: "Scheduled tasks entry did not appear in the sidebar",
    });
    await clickTestIdByDom(TID_AUTOMATION_CREATE_MANUALLY, {
      timeoutMsg: "Create scheduled task primary button did not appear",
    });

    const title = `E2E_AUTOMATION_MONTHLY_${Date.now()}`;
    await setInputValueByTestIdDom(TID_AUTOMATION_FORM_TITLE, title);
    await setInputValueByTestIdDom(
      TID_AUTOMATION_FORM_PROMPT,
      "Generate a long-term project retrospective every 29 months",
    );
    // The new state does not have a schedule by default; you must enter Custom from "Add Schedule" and cannot rely on the frequency Select that exists in the edit state.
    await clickTestIdByWebDriver(TID_AUTOMATION_SCHEDULE_ADD, {
      timeoutMsg: "Scheduled task create page has no add-schedule entry",
    });
    await clickTestIdByDom(testId(TID_AUTOMATION_FREQUENCY_OPTION, "custom"), {
      timeoutMsg: "Add schedule menu did not show the Custom option",
    });

    // Regression protection: the up and down arrows must drive controlled input values ​​and be disabled at the 0–200 boundary, and cannot just render icons.
    await setInputValueByTestIdDom(TID_AUTOMATION_CUSTOM_INTERVAL_SELECT, "199", {
      timeoutMsg: "Custom recurrence dialog has no editable frequency control",
    });
    await clickTestIdByDom(TID_AUTOMATION_CUSTOM_INTERVAL_INCREMENT, {
      timeoutMsg: "Increase-frequency button in the custom recurrence dialog is not clickable",
    });
    await browser.waitUntil(
      async () =>
        (await readInputValueByTestId(TID_AUTOMATION_CUSTOM_INTERVAL_SELECT)) === "200" &&
        (await isTestIdDisabled(TID_AUTOMATION_CUSTOM_INTERVAL_INCREMENT)),
      {
        timeout: 10000,
        timeoutMsg: "Frequency did not update to 200 or the increase button was not disabled",
      },
    );
    await clickTestIdByDom(TID_AUTOMATION_CUSTOM_INTERVAL_DECREMENT, {
      timeoutMsg: "Decrease-frequency button in the custom recurrence dialog is not clickable",
    });
    await browser.waitUntil(
      async () => (await readInputValueByTestId(TID_AUTOMATION_CUSTOM_INTERVAL_SELECT)) === "199",
      {
        timeout: 10000,
        timeoutMsg: "Frequency did not update to 199 after decrementing",
      },
    );
    await setInputValueByTestIdDom(TID_AUTOMATION_CUSTOM_INTERVAL_SELECT, "0");
    await browser.waitUntil(() => isTestIdDisabled(TID_AUTOMATION_CUSTOM_INTERVAL_DECREMENT), {
      timeout: 10000,
      timeoutMsg: "Decrease button was not disabled at frequency 0",
    });

    await setInputValueByTestIdDom(TID_AUTOMATION_CUSTOM_INTERVAL_SELECT, TARGET_INTERVAL, {
      timeoutMsg: "Custom recurrence dialog has no editable frequency control",
    });
    await selectRadixOption(
      TID_AUTOMATION_CUSTOM_UNIT_SELECT,
      testId(TID_AUTOMATION_CUSTOM_UNIT_OPTION, "monthly"),
      "Custom recurrence dialog did not offer the month unit",
    );
    await clickTestIdByDom(TID_AUTOMATION_CUSTOM_CONFIRM, {
      timeoutMsg: "Custom recurrence dialog has no confirm button",
    });
    await clickTestIdByDom(TID_AUTOMATION_FORM_SUBMIT, {
      timeoutMsg: "Scheduled task with a 29-month interval could not be submitted",
    });
    await waitForTestIdByDom(TID_AUTOMATIONS_LIST, {
      timeoutMsg: "Did not return to the scheduled task list after creation",
    });

    const record = await waitForAutomationRecordByTitle(title);
    expect(record.cronExpr).toBe("0 9 1 * *");
    expect(record.scheduleRule).toMatchObject({
      unit: "monthly",
      interval: 29,
      monthDays: [1],
      monthlyMode: "date",
    });

    // Here, only the title is used to locate the same record, and the scheduling display of Card is not asserted; the display copy is covered by focused test.
    await clickAutomationCardByTitle(title);
    // Custom intervals only exist in the Custom pop-up window; verify the reset value of scheduleRule after opening it with the edit portal.
    await clickTestIdByDom(TID_AUTOMATION_CUSTOM_REPEAT_EDIT, {
      timeoutMsg: "No custom recurrence edit entry after reopening the editor",
    });
    await waitForTestIdByDom(TID_AUTOMATION_CUSTOM_INTERVAL_SELECT, {
      timeoutMsg: "Custom recurrence control was not restored after reopening the editor",
    });
    expect(await readInputValueByTestId(TID_AUTOMATION_CUSTOM_INTERVAL_SELECT)).toBe(
      TARGET_INTERVAL,
    );
  });
});

async function selectRadixOption(
  triggerTestId: string,
  itemTestId: string,
  timeoutMsg: string,
): Promise<void> {
  const trigger = $(`[data-testid="${triggerTestId}"]`);
  await trigger.waitForClickable({ timeout: 30000 });
  await trigger.click();
  const item = $(`[data-testid="${itemTestId}"]`);
  try {
    await item.waitForClickable({ timeout: 15000 });
  } catch (error) {
    throw new Error(timeoutMsg, { cause: error });
  }
  await browser.execute((currentTestId) => {
    const element = document.querySelector<HTMLElement>(`[data-testid="${currentTestId}"]`);
    if (!element) return;
    element.focus();
    element.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      }),
    );
  }, itemTestId);
}

async function clickAutomationCardByTitle(title: string): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute(
        (cardTestId, expectedTitle) => {
          const target = Array.from(
            document.querySelectorAll<HTMLElement>(`[data-testid="${cardTestId}"]`),
          ).find((card) => card.innerText.includes(expectedTitle));
          target?.click();
          return Boolean(target);
        },
        TID_AUTOMATION_CARD,
        title,
      ),
    {
      timeout: 15000,
      timeoutMsg: `Did not find the just-created scheduled task: ${title}`,
    },
  );
}

interface AutomationRecord {
  cronExpr: string;
  scheduleRule: Record<string, unknown>;
}

async function waitForAutomationRecordByTitle(title: string): Promise<AutomationRecord> {
  let record: AutomationRecord | null = null;
  await browser.waitUntil(
    async () => {
      record = readAutomationRecordByTitle(title);
      return record !== null;
    },
    {
      timeout: 10000,
      timeoutMsg: `Scheduled task not found in the automation database: ${title}`,
    },
  );
  if (!record) throw new Error(`Automation database record is empty: ${title}`);
  return record;
}

function readAutomationRecordByTitle(title: string): AutomationRecord | null {
  // Node's built-in SQLite currently only provides synchronization DatabaseSync; E2E only reads one row at a time and closes immediately.
  const database = new DatabaseSync(join(homedir(), ".pixcode", "v2", "tasks-index.sqlite"), {
    readOnly: true,
  });
  try {
    const row = database
      .prepare(
        `SELECT cron_expr, schedule_rule
         FROM automations
         WHERE title = ?`,
      )
      .get(title) as { cron_expr: string; schedule_rule: string | null } | undefined;
    if (!row?.schedule_rule) return null;
    return {
      cronExpr: row.cron_expr,
      scheduleRule: JSON.parse(row.schedule_rule) as Record<string, unknown>,
    };
  } finally {
    database.close();
  }
}

async function readInputValueByTestId(currentTestId: string): Promise<string> {
  return browser.execute((testIdValue) => {
    const element = document.querySelector(`[data-testid="${testIdValue}"]`);
    return element instanceof HTMLInputElement ? element.value : "";
  }, currentTestId);
}

async function isTestIdDisabled(currentTestId: string): Promise<boolean> {
  return browser.execute((testIdValue) => {
    const element = document.querySelector(`[data-testid="${testIdValue}"]`);
    return element instanceof HTMLButtonElement && element.disabled;
  }, currentTestId);
}
