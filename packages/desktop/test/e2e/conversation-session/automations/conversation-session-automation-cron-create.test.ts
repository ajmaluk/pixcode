import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  testId,
  TID_AUTOMATION_CARD,
  TID_AUTOMATION_CUSTOM_CONFIRM,
  TID_AUTOMATION_CUSTOM_INTERVAL_SELECT,
  TID_AUTOMATION_CUSTOM_REPEAT_EDIT,
  TID_AUTOMATION_FORM_SUBMIT,
  TID_AUTOMATION_FORM_TITLE,
  TID_AUTOMATION_FREQUENCY_OPTION,
  TID_AUTOMATION_FREQUENCY_SELECT,
  TID_AUTOMATION_SCHEDULE_ADD,
  TID_AUTOMATION_SCHEDULE_DELETE,
  TID_AUTOMATION_SCHEDULE_PREVIEW,
  TID_AUTOMATIONS_LIST,
  TID_CHAT_MODE_SELECT_TRIGGER,
  TID_CONFIRM_DIALOG_CONFIRM,
  TID_CRON_CREATE_CARD,
  TID_CRON_CREATE_OPEN,
  TID_V4_FEEDBACK_DISLIKE,
  TID_V4_FORK,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  getE2EAppDataPaths,
  clickTestIdByWebDriver,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import {
  expandAssistantHistoriesWithContent,
  getToolCallDiagnostics,
} from "#e2e/helpers/conversation-session-tool-diagnostics";
import {
  getUpstreamRequestToolContract,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import {
  approveV4Permission,
  clickFirstV4Fork,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Fork,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

// Align with fixtures/upstream/conversation-session/conversation-session-automation-cron-create.json:
// The marker in prompt triggers the CronCreate tool call for playback; title is the fixed scheduled task title in the tool input parameter.
const MARKER = "E2E_AUTOMATION_CRON_CREATE";
const AUTOMATION_TITLE = "E2E_CRON_STANDUP";
const INTERVAL = 31;
const INTERVAL_MINUTE = 49;
const COMPATIBLE_CRON = "49 * * * *";

/**
 * In-session CronCreate → Chat Card → Derive Round Order → Manage Page Details End-to-end.
 *
 * The model response goes through upstream playback (the fixture with the same name is automatically loaded), and the CronCreate tool is actually executed and dropped into the library;
 * Does not rely on the 20s round-robin scheduler and is therefore deterministic.
 */
describe("In-session CronCreate scheduled task card and derived wheel end E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Create a scheduled task → After derivation, the card and operation bar precede the dividing line → Go directly to the task details", async function () {
    this.timeout(150000);

    await prepareV4ConversationE2E({ resetDraftBeforeProvider: true });

    // CronCreate tool call that triggers playback (prompt content is not important, rely on marker to hit fixture).
    await sendV4Prompt(`${MARKER} remind me every 31 hours at minute 49`);
    await waitForV4TimelineContaining(MARKER);
    // Return boundary: the contract must actually enter the provider request; only asserting the local ToolEntry will be missed
    // adapter When serializing description/input schema Lost link problem.
    const cronCreateRequest = {
      lastUserMessageIncludes: [MARKER],
    };
    await waitForUpstreamRequest(
      cronCreateRequest,
      "No provider request for in-session CronCreate was captured",
    );
    const cronCreateContract = await getUpstreamRequestToolContract(
      cronCreateRequest,
      "CronCreate",
    );
    expect(cronCreateContract).not.toBeNull();
    const serializedCronCreateContract = JSON.stringify(cronCreateContract);
    expect(serializedCronCreateContract).toContain("must never ask the run to create");
    expect(serializedCronCreateContract).toContain(
      "do not ask it to create or schedule another automation",
    );
    // Reason for fix: V4 will park CronCreate's side-effect permission request in the composer dock;
    // If the old case directly waits for idle, it will block forever, and the tool must be explicitly approved before it is actually executed and dropped into the library.
    await approveV4Permission();
    const parent = await waitForV4Pane(
      (snapshot) =>
        snapshot.sessionId !== null && snapshot.sessionId !== "draft" && !snapshot.canStop,
      "In-session CronCreate did not complete",
      90000,
    );
    const parentSessionId = parent.sessionId;

    // 1) The CronCreate card appears in the chat, and the scheduled task title is displayed (instead of falling back to the normal tool block).
    // Bug root cause: Completion state V4 will fold tool calls into the collapsed assistant history; old case
    // Directly query the unmounted portal content and falsely report that the CronCreate card is missing.
    await expandAssistantHistoriesWithContent();
    try {
      await waitForTestIdByDom(TID_CRON_CREATE_CARD, {
        timeout: 15000,
        timeoutMsg: "In-session CronCreate scheduled task card was not rendered",
      });
    } catch (error) {
      // Reason for repair: When the dedicated card is missing, if only the selector times out, it is impossible to distinguish whether the fixture is triggered or not.
      // tool projection lost and renderer fallback. Bring the tool block/store evidence of the same moment into the error.
      const diagnostics = await getToolCallDiagnostics({
        type: "toolName",
        value: "CronCreate",
      });
      throw new Error(
        `In-session CronCreate scheduled task card was not rendered; diagnostics=${JSON.stringify(diagnostics)}`,
        { cause: error },
      );
    }
    await browser.waitUntil(
      async () => {
        const cardText = await readTestIdText(TID_CRON_CREATE_CARD);
        return (
          cardText.includes(AUTOMATION_TITLE) &&
          cardText.includes(String(INTERVAL)) &&
          cardText.includes(String(INTERVAL_MINUTE))
        );
      },
      {
        timeout: 10000,
        timeoutMsg: "CronCreate card did not show the real every-31-hours-at-minute-49 frequency",
      },
    );
    const createdAutomation = await waitForAutomationRecordByTitle(AUTOMATION_TITLE);
    expect(createdAutomation.cronExpr).toBe(COMPATIBLE_CRON);
    expect(createdAutomation.scheduleRule).toMatchObject({
      unit: "hourly",
      interval: INTERVAL,
      minute: INTERVAL_MINUTE,
    });

    // 2) Derive from the completion state assistant and switch to child. fork does not generate a new provider request,
    // So using the same deterministic fixture can override the rendering order after the real session is restored.
    await waitForV4Fork();
    expect(await clickFirstV4Fork()).toBe(true);
    await waitForV4Pane(
      (snapshot) =>
        snapshot.sessionId !== null &&
        snapshot.sessionId !== "draft" &&
        snapshot.sessionId !== parentSessionId,
      "After CronCreate forked the session, the child session was not selected",
      60000,
    );
    await waitForV4TimelineContaining(MARKER, 30000);
    await expandAssistantHistoriesWithContent();
    await waitForTestIdByDom(TID_CRON_CREATE_CARD, {
      timeout: 15000,
      timeoutMsg: "Forked session did not restore the CronCreate scheduled task card",
    });

    // Bug root cause: turnTailBoundary Although it was removed from the work history, it was used in the turn-local card,
    // The summary is rendered before the action bar. This locks the live DOM order to ensure that "derived from conversation" is always
    // Located after the CronCreate card and the Like/Dislike/Fork action bar.
    await waitForForkTailOrder();

    // 3) At the derived session point "Go to scheduled tasks" → bring the automationId to enter the management page details.
    await clickTestIdByDom(TID_CRON_CREATE_OPEN, {
      timeoutMsg: 'CronCreate card has no clickable "Go to scheduled task" button',
    });

    // Reason for repair: The product has been changed to a list. After the RPC is completed, the target details are opened directly; the old case is still waiting only in the list.
    // The DOM that exists in the view will falsely report the correct jump as a failure. This changes to locking the persistent value of the details title input.
    await waitForTestIdByDom(TID_AUTOMATION_FORM_TITLE, {
      timeout: 15000,
      timeoutMsg: "Did not navigate to the scheduled task detail created by the session",
    });
    await browser.waitUntil(
      async () => (await readTestIdValue(TID_AUTOMATION_FORM_TITLE)) === AUTOMATION_TITLE,
      {
        timeout: 15000,
        timeoutMsg: `Task detail did not echo the session-created title: ${AUTOMATION_TITLE}`,
      },
    );

    // 3.5) Regression: When the details page of the session creation task has not been modified in any way, the return must be directly to the list and must not be
    // The system callback issued by Radix Select registration competition misjudged it as a user modification and the "Not Saved" confirmation box popped up.
    // Wait for the permission mode selector to be mounted first and ensure that the assertion covers the contention window after the toolbar control is initialized.
    await waitForTestIdByDom(TID_CHAT_MODE_SELECT_TRIGGER, {
      timeout: 10000,
      timeoutMsg: "Task detail did not render the permission mode selector",
    });
    // The details page fallback has been moved to the Settings header breadcrumb; it is mounted outside the edit page and the sidebar test id
    // It does not exist in the current breadcrumb, you must click on the real breadcrumb to return to the list.
    await clickAutomationsBreadcrumbBack();
    expect(await hasVisibleTestId(TID_CONFIRM_DIALOG_CONFIRM)).toBe(false);
    await waitForTestIdByDom(TID_AUTOMATIONS_LIST, {
      timeout: 15000,
      timeoutMsg:
        "Returning without changes did not go straight back to the task list (an unsaved-changes dialog may have appeared)",
    });

    // Re-enter the details and continue to verify the read-only schedule summary and schedule reset closed loop.
    await clickTestIdByDom(TID_AUTOMATION_CARD, {
      timeoutMsg: "Could not re-enter task detail after returning to the list",
    });
    await browser.waitUntil(
      async () => (await readTestIdValue(TID_AUTOMATION_FORM_TITLE)) === AUTOMATION_TITLE,
      {
        timeout: 15000,
        timeoutMsg: `Re-entering detail did not echo the title: ${AUTOMATION_TITLE}`,
      },
    );

    // 4) Although the interval carrier's compatible cron is only an hourly candidate, the details must be echoed authoritatively first.
    // scheduleRule, cannot be reduced to "the 49th minute of every hour".
    await waitForTestIdByDom(TID_AUTOMATION_SCHEDULE_PREVIEW, {
      timeout: 10000,
      timeoutMsg: "Session-created task did not show the schedule summary",
    });
    const initialSchedule = await readTestIdText(TID_AUTOMATION_SCHEDULE_PREVIEW);
    expect(initialSchedule).toContain(String(INTERVAL));
    expect(initialSchedule).toContain(String(INTERVAL_MINUTE));
    // The Chinese copy below matches the zh-CN locale resource.
    expect(initialSchedule).not.toContain("下次运行");
    await clickTestIdByDom(TID_AUTOMATION_CUSTOM_REPEAT_EDIT, {
      timeoutMsg: "Session-created interval schedule has no custom recurrence edit entry",
    });
    await waitForTestIdByDom(TID_AUTOMATION_CUSTOM_INTERVAL_SELECT, {
      timeout: 10000,
      timeoutMsg:
        "Session-created interval schedule did not restore the custom recurrence interval",
    });
    expect(await readTestIdValue(TID_AUTOMATION_CUSTOM_INTERVAL_SELECT)).toBe(String(INTERVAL));
    await clickTestIdByDom(TID_AUTOMATION_CUSTOM_CONFIRM, {
      timeoutMsg: "Session-created interval schedule could not close custom recurrence editing",
    });

    // 5) After deleting the old session schedule, enter the standard UI addition process, select every day and save.
    await clickTestIdByDom(TID_AUTOMATION_SCHEDULE_DELETE, {
      timeoutMsg: "Session-created task's custom schedule has no delete button",
    });
    await clickTestIdByWebDriver(TID_AUTOMATION_SCHEDULE_ADD, {
      timeoutMsg: "After deleting the session schedule, the add-schedule flow did not open",
    });
    await clickTestIdByDom(testId(TID_AUTOMATION_FREQUENCY_OPTION, "daily"), {
      timeoutMsg: "Add-schedule menu has no daily option",
    });
    await clickTestIdByDom(TID_AUTOMATION_FORM_SUBMIT, {
      timeoutMsg: "Could not save after resetting the UI schedule",
    });

    // 6) Standard UI scheduling controls should be restored after entering details again, proving that the new cron replaced the old session cron.
    await waitForTestIdByDom(TID_AUTOMATIONS_LIST, {
      timeout: 15000,
      timeoutMsg: "After saving the UI schedule, did not return to the task list",
    });
    await clickTestIdByDom(TID_AUTOMATION_CARD, {
      timeoutMsg: "Could not re-enter the session-created task detail",
    });
    await waitForTestIdByDom(TID_AUTOMATION_FREQUENCY_SELECT, {
      timeout: 15000,
      timeoutMsg: "Standard UI schedule controls were not restored after resetting",
    });
    const updatedSchedule = await readTestIdText(TID_AUTOMATION_SCHEDULE_PREVIEW);
    expect(updatedSchedule).not.toBe("自定义");
  });
});

/** The Automations breadcrumb of the Settings header is the real entrance to the task details return list. */
async function clickAutomationsBreadcrumbBack(): Promise<void> {
  const buttons = await browser.$$("nav[aria-label] button");
  for (const button of buttons) {
    if (/Automations|自动化/u.test(await button.getText())) {
      await button.click();
      return;
    }
  }
  throw new Error("Task detail has no breadcrumb entry back to the Automations list");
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
      timeoutMsg: `Did not find ${title} in the automation database`,
    },
  );
  if (!record) throw new Error(`Automation database record is empty: ${title}`);
  return record;
}

function readAutomationRecordByTitle(title: string): AutomationRecord | null {
  // Node's built-in SQLite currently only provides synchronization DatabaseSync; E2E only makes one row of read-only queries at a time and closes immediately.
  const database = new DatabaseSync(
    join(getE2EAppDataPaths().storageRoot, "v2", "tasks-index.sqlite"),
    { readOnly: true },
  );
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

/** Read the visible text of a test id element. */
async function readTestIdText(currentTestId: string): Promise<string> {
  return browser.execute((tid) => {
    const el = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
      (item) => item.dataset.testid === tid,
    );
    return el?.textContent?.trim() ?? "";
  }, currentTestId);
}

/** Whether a certain test id element is currently mounted (used to assert that the confirmation pop-up window does not appear). */
async function hasVisibleTestId(currentTestId: string): Promise<boolean> {
  return browser.execute(
    (tid) => Boolean(document.querySelector(`[data-testid="${tid}"]`)),
    currentTestId,
  );
}

interface ForkTailOrderSnapshot {
  cardTestId: string | null;
  dislikeTestId: string | null;
  forkActionTestId: string | null;
  boundaryRowId: string | null;
  ordered: boolean;
}

/** Wait for the cards, operation bars and fork dividing lines in the same turn to be mounted in visual order in the completed state. */
async function waitForForkTailOrder(): Promise<void> {
  let latest: ForkTailOrderSnapshot | null = null;
  try {
    await browser.waitUntil(
      async () => {
        latest = await readForkTailOrder();
        return latest.ordered;
      },
      {
        timeout: 15000,
        timeoutMsg:
          "Fork divider did not appear after the CronCreate card and assistant action bar",
      },
    );
  } catch (error) {
    latest = await readForkTailOrder();
    throw new Error(`Forked turn tail DOM order is wrong; latest=${JSON.stringify(latest)}`, {
      cause: error,
    });
  }
}

/** Read the key node sequence of the turn where CronCreate is in the derived child. */
async function readForkTailOrder(): Promise<ForkTailOrderSnapshot> {
  return browser.execute(
    (cardTid, dislikePrefix, forkPrefix) => {
      const card = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
        (item) => item.dataset.testid === cardTid,
      );
      const turn = card?.closest<HTMLElement>("[data-turn-id]");
      const dislike = turn?.querySelector<HTMLElement>(`[data-testid^="${dislikePrefix}-"]`);
      const forkAction = turn?.querySelector<HTMLElement>(`[data-testid^="${forkPrefix}-"]`);
      const boundary = turn?.querySelector<HTMLElement>(
        '[data-row-kind="timelineMarker"][data-marker-type="forkNotice"]',
      );
      const isBefore = (first?: HTMLElement | null, second?: HTMLElement | null) =>
        Boolean(
          first &&
          second &&
          first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING,
        );
      return {
        cardTestId: card?.dataset.testid ?? null,
        dislikeTestId: dislike?.dataset.testid ?? null,
        forkActionTestId: forkAction?.dataset.testid ?? null,
        boundaryRowId: boundary?.dataset.rowId ?? null,
        ordered:
          isBefore(card, dislike) &&
          isBefore(dislike, forkAction) &&
          isBefore(forkAction, boundary),
      };
    },
    TID_CRON_CREATE_CARD,
    TID_V4_FEEDBACK_DISLIKE,
    TID_V4_FORK,
  );
}

/** Read the current value of input/textarea to avoid using textContent to misjudge the controlled form. */
async function readTestIdValue(currentTestId: string): Promise<string> {
  return browser.execute((tid) => {
    const element = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      `[data-testid="${tid}"]`,
    );
    return element?.value ?? "";
  }, currentTestId);
}
