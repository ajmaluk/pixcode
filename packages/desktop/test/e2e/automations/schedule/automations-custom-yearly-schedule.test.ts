import {
  TID_AUTOMATION_CARD,
  TID_AUTOMATION_CREATE_MANUALLY,
  TID_AUTOMATION_CUSTOM_CONFIRM,
  TID_AUTOMATION_CUSTOM_UNIT_OPTION,
  TID_AUTOMATION_CUSTOM_UNIT_SELECT,
  TID_AUTOMATION_FORM_PROMPT,
  TID_AUTOMATION_FORM_SUBMIT,
  TID_AUTOMATION_FORM_TITLE,
  TID_AUTOMATION_FREQUENCY_OPTION,
  TID_AUTOMATION_SCHEDULE_ADD,
  TID_AUTOMATION_SCHEDULE_PREVIEW,
  TID_AUTOMATION_YEAR_DAY_OPTION,
  TID_AUTOMATION_YEAR_MONTH_OPTION,
  TID_AUTOMATION_YEAR_MONTHDAY,
  TID_AUTOMATIONS_LIST,
  TID_AUTOMATIONS_OPEN,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  clickTestIdByWebDriver,
  setInputValueByTestIdDom,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import { prepareConversationE2E } from "#e2e/helpers/conversation-session";
import { sel } from "#e2e/helpers/selectors";

/**
 * Scheduled task "Custom → Year" inline month/day selector end-to-end.
 *
 * Covering new capabilities: Under Custom + annual frequency, the monthly/day pill appears in the scheduling line; after changing the month/day, the scheduling summary will be updated;
 * After saving, return to the list and re-enter editing. Pill will be restored from the saved scheduleRule.months/monthDays.
 * The whole process only touches the UI + local sqlite (no prompts are sent, and does not rely on scheduler polling), so it is deterministic.
 *
 * The target value is deliberately selected on March 20th: it has nothing to do with "today" to avoid assertion distortion caused by the default value being exactly equal to the target value.
 */
describe("Scheduled task custom year month/day selector E2E", () => {
  const TARGET_MONTH = "3";
  const TARGET_DAY = "20";

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Month/day selector appears in Custom+ year, value update summary can be saved and restored", async function () {
    this.timeout(150000);

    await prepareConversationE2E({ skipProvider: true });

    // 1) Enter the main view of scheduled tasks → Create default UI and enter the editing form.
    await clickTestIdByDom(TID_AUTOMATIONS_OPEN, {
      timeoutMsg: "Scheduled tasks entry did not appear in the sidebar",
    });
    await clickTestIdByDom(TID_AUTOMATION_CREATE_MANUALLY, {
      timeoutMsg: "Create scheduled task primary button did not appear",
    });

    // 2) Fill in the title + prompt.
    const title = `E2E_AUTOMATION_YEARLY_${Date.now()}`;
    await setInputValueByTestIdDom(TID_AUTOMATION_FORM_TITLE, title, {
      timeoutMsg: "Scheduled task title input did not appear",
    });
    await setInputValueByTestIdDom(
      TID_AUTOMATION_FORM_PROMPT,
      "Generate an annual summary once a year",
      {
        timeoutMsg: "Scheduled task prompt input did not appear",
      },
    );

    // 3) First add the scheduling line explicitly. New tasks do not have a schedule by default, and the frequency selector only belongs to the added row.
    await clickTestIdByWebDriver(TID_AUTOMATION_SCHEDULE_ADD, {
      timeoutMsg: "New scheduled task has no add-schedule entry",
    });
    // 4) The "Add Schedule" menu itself is a frequency selector. Open the current UI directly after selecting Custom.
    // The custom repeated pop-up window will not render the normal frequency Select first; the old case mistakenly regarded the deleted intermediate state as a contract.
    await clickTestIdByWebDriver(testId(TID_AUTOMATION_FREQUENCY_OPTION, "custom"), {
      timeoutMsg: "Add schedule menu did not show the Custom option",
    });

    // 5) In the pop-up window, switch the unit to "Year" and confirm.
    await selectRadixOption(
      TID_AUTOMATION_CUSTOM_UNIT_SELECT,
      testId(TID_AUTOMATION_CUSTOM_UNIT_OPTION, "yearly"),
      "Custom recurrence dialog did not show the Year unit option",
    );
    await clickTestIdByDom(TID_AUTOMATION_CUSTOM_CONFIRM, {
      timeoutMsg: "Custom recurrence dialog has no confirm button",
    });

    // 6) Annual unique: Month/day pill appears in inline row (the core of this change).
    await waitForTestIdByDom(TID_AUTOMATION_YEAR_MONTHDAY, {
      timeoutMsg: "Custom yearly schedule did not show the month/day selector",
    });

    // 7) Open the pill (Radix Popover click to open), select month=3, day=20.
    await clickTestIdByDom(TID_AUTOMATION_YEAR_MONTHDAY, {
      timeoutMsg: "Could not open the month/day selector",
    });
    await clickTestIdByDom(testId(TID_AUTOMATION_YEAR_MONTH_OPTION, TARGET_MONTH), {
      timeoutMsg: "The target month did not appear in the month column",
    });
    await clickTestIdByDom(testId(TID_AUTOMATION_YEAR_DAY_OPTION, TARGET_DAY), {
      timeoutMsg: "The target day did not appear in the day column",
    });

    // 8) The schedule summary is updated with the selected month/day (describeCronBuilder → customYearly copy, language-independently includes 20).
    await browser.waitUntil(
      async () => {
        const preview = await readTestIdText(TID_AUTOMATION_SCHEDULE_PREVIEW);
        return preview.includes(TARGET_DAY) && preview.includes(TARGET_MONTH);
      },
      {
        timeout: 10000,
        timeoutMsg:
          "The schedule summary did not reflect the selected March 20 after changing the month/day",
      },
    );
    // The pill copy itself should also echo the selected value.
    const pillText = await readTestIdText(TID_AUTOMATION_YEAR_MONTHDAY);
    expect(pillText).toContain(TARGET_DAY);
    expect(pillText).toContain(TARGET_MONTH);

    // 8) Save → Return to the list, and the task card will appear.
    await clickTestIdByDom(TID_AUTOMATION_FORM_SUBMIT, {
      timeoutMsg: "Scheduled task submit button is not clickable",
    });
    await waitForTestIdByDom(TID_AUTOMATIONS_LIST, {
      timeoutMsg: "Did not return to the scheduled task list after creation",
    });
    await browser.waitUntil(
      async () => (await automationCardTitles()).some((t) => t.includes(title)),
      {
        timeout: 15000,
        timeoutMsg: `Scheduled task list did not show the new card: ${title}`,
      },
    );

    // 9) Re-enter editing: pill is restored from the dropped scheduleRule (months=[3], monthDays=[20]).
    await clickTestIdByDom(TID_AUTOMATION_CARD, {
      timeoutMsg: "Could not click the card to reopen the editor",
    });
    await waitForTestIdByDom(TID_AUTOMATION_YEAR_MONTHDAY, {
      timeoutMsg: "Reopening the editor did not restore the yearly month/day selector",
    });
    const restoredPill = await readTestIdText(TID_AUTOMATION_YEAR_MONTHDAY);
    expect(restoredPill).toContain(TARGET_DAY);
    expect(restoredPill).toContain(TARGET_MONTH);
  });
});

/**
 * Radix Select universal driver: Customize the unit selection of repeated pop-up windows using real WebDriver clicks,
 * Make sure the trigger enters the interactive viewport first even if it's inside a scroll container.
 */
async function selectRadixOption(
  triggerTestId: string,
  itemTestId: string,
  timeoutMsg: string,
): Promise<void> {
  const trigger = $(sel(triggerTestId));
  await trigger.scrollIntoView();
  await trigger.waitForClickable({ timeout: 30000 });
  await trigger.click();
  const item = $(sel(itemTestId));
  try {
    await item.scrollIntoView();
    await item.waitForClickable({ timeout: 15000 });
  } catch (error) {
    throw new Error(timeoutMsg, { cause: error });
  }
  await item.click();
}

/** Read the visible text of a test id element. */
async function readTestIdText(currentTestId: string): Promise<string> {
  return browser.execute((tid) => {
    const el = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
      (item) => item.dataset.testid === tid,
    );
    return el?.textContent?.trim() ?? "";
  }, currentTestId);
}

/** The text (including title) of all scheduled task cards in the current list. */
async function automationCardTitles(): Promise<string[]> {
  return browser.execute((cardTid) => {
    return Array.from(document.querySelectorAll<HTMLElement>("[data-testid]"))
      .filter((item) => item.dataset.testid === cardTid)
      .map((item) => item.textContent?.trim() ?? "");
  }, TID_AUTOMATION_CARD);
}
