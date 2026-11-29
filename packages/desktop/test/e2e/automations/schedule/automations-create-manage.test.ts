import {
  TID_AUTOMATION_ACTION_DELETE,
  TID_AUTOMATION_ACTION_TOGGLE,
  TID_AUTOMATION_CARD,
  TID_AUTOMATION_CARD_MENU,
  TID_AUTOMATION_CREATE_MANUALLY,
  TID_AUTOMATION_FORM_PROMPT,
  TID_AUTOMATION_FORM_SUBMIT,
  TID_AUTOMATION_FORM_TITLE,
  TID_AUTOMATION_FREQUENCY_OPTION,
  TID_AUTOMATION_SCHEDULE_ADD,
  TID_AUTOMATIONS_LIST,
  TID_AUTOMATIONS_OPEN,
  TID_CONFIRM_DIALOG_CONFIRM,
  TID_CHAT_MODEL_SELECT_TRIGGER,
  TID_CHAT_MODEL_SELECT_GROUP,
  TID_CHAT_MODEL_SELECT_ITEM,
  TID_CHAT_THOUGHT_LEVEL_SELECT_TRIGGER,
  TID_CHAT_THOUGHT_LEVEL_SELECT_ITEM,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  clickTestIdByWebDriver,
  hoverTestIdByWebDriver,
  setInputValueByTestIdDom,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import { prepareConversationE2E } from "#e2e/helpers/conversation-session";
import { UPSTREAM_PROVIDER_ID, UPSTREAM_MODEL } from "#e2e/helpers/upstream-provider";

/**
 * Scheduled tasks "Form creation → Edit → Pause/Resume → Delete" end-to-end.
 *
 * The whole process only touches the UI + local SQLite: no prompts are sent, no reliance on model playback, and no reliance on the 20s polling scheduler.
 * Therefore it is deterministic. For the CronCreate card echo path within the session, see the independent use case under conversation-session/.
 */
describe("Timed task form creation and management E2E", () => {
  afterEach(async function () {
    if (this.currentTest?.state === "failed") {
      console.info("[SR87 form diagnosis]", await browser.execute(() => document.body.innerText));
    }
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("After the form is created, it can be edited, paused, resumed and deleted.", async function () {
    this.timeout(150000);

    // Public fixtures only establish provider and session selection and do not commit to the global default model. The form makes its own explicit selection.
    await prepareConversationE2E();

    // 1) Open the scheduled task main view.
    await clickTestIdByDom(TID_AUTOMATIONS_OPEN, {
      timeoutMsg: "Scheduled tasks entry did not appear in the sidebar",
    });

    // 2) The default create button goes directly to the UI edit form; session creation only remains in the drop-down menu.
    await clickTestIdByDom(TID_AUTOMATION_CREATE_MANUALLY, {
      timeoutMsg: "Create scheduled task primary button did not appear",
    });

    // Forms have been changed to use dummy item Select; old session menu positioning would time out before entering the business assertion.
    await clickTestIdByWebDriver("automation-project-select", {
      timeoutMsg: "Scheduled task create page has no project selector",
    });
    const workspaceMenuItems = await readWorkspaceMenuItems();
    expect(workspaceMenuItems).toEqual(["PixCodeProject"]);
    await selectWorkspaceMenuItem("PixCodeProject");
    await clickTestIdByWebDriver(TID_CHAT_MODEL_SELECT_TRIGGER);
    await clickTestIdByWebDriver(
      testId(TID_CHAT_MODEL_SELECT_GROUP, `registry-provider:${UPSTREAM_PROVIDER_ID}`),
    );
    await clickTestIdByWebDriver(
      testId(TID_CHAT_MODEL_SELECT_ITEM, `custom:${UPSTREAM_PROVIDER_ID}:${UPSTREAM_MODEL}`),
    );
    await clickTestIdByWebDriver(TID_CHAT_THOUGHT_LEVEL_SELECT_TRIGGER);
    await clickTestIdByWebDriver(testId(TID_CHAT_THOUGHT_LEVEL_SELECT_ITEM, "high"));

    // 3) The current product does not preset scheduling for new tasks; you must explicitly select the project and add a schedule before it can be submitted.
    // Manually create tasks. Verify the true required path here to avoid using the old default value as a success criterion.
    await clickTestIdByWebDriver(TID_AUTOMATION_SCHEDULE_ADD, {
      timeoutMsg: "New scheduled task has no add-schedule entry",
    });
    await clickTestIdByWebDriver(testId(TID_AUTOMATION_FREQUENCY_OPTION, "daily"), {
      timeoutMsg: "Add schedule menu did not show the daily frequency",
    });
    const title = `E2E_AUTOMATION_${Date.now()}`;
    const editedTitle = `${title}_EDITED`;
    await setInputValueByTestIdDom(TID_AUTOMATION_FORM_TITLE, title, {
      timeoutMsg: "Scheduled task title input did not appear",
    });
    await setInputValueByTestIdDom(
      TID_AUTOMATION_FORM_PROMPT,
      "Summarize today's progress and produce a brief",
      {
        timeoutMsg: "Scheduled task prompt input did not appear",
      },
    );
    await clickTestIdByDom(TID_AUTOMATION_FORM_SUBMIT, {
      timeoutMsg: "Scheduled task submit button is not clickable",
    });

    // 4) Return to the list and assert that a card with that title appears.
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

    // 5) Click the card to enter editing, save the title and prompt and return to the list to prove that the update and persistence echo are closed loop.
    await clickTestIdByDom(TID_AUTOMATION_CARD, {
      timeoutMsg: "Could not click the new task card to open the editor",
    });
    await setInputValueByTestIdDom(TID_AUTOMATION_FORM_TITLE, editedTitle, {
      timeoutMsg: "Editor title input did not appear",
    });
    await setInputValueByTestIdDom(
      TID_AUTOMATION_FORM_PROMPT,
      "Summarize today's progress, risks, and next steps",
      {
        timeoutMsg: "Editor prompt input did not appear",
      },
    );
    await clickTestIdByDom(TID_AUTOMATION_FORM_SUBMIT, {
      timeoutMsg: "Editor save button is not clickable",
    });
    await browser.waitUntil(
      async () => (await automationCardTitles()).some((text) => text.includes(editedTitle)),
      {
        timeout: 15000,
        timeoutMsg: `List did not show the new title after editing: ${editedTitle}`,
      },
    );

    // 6) Pause: The flipping of the "Pause/Resume" text in the menu proves that the enabled state has been switched (regardless of language).
    // Bug root cause: The menu button under the desktop breakpoint is only visible when the card group-hover is in place, so just wait for the button
    // clickable will misjudge normal hover interactions as not clickable.
    await hoverTestIdByWebDriver(TID_AUTOMATION_CARD, {
      timeoutMsg: "The new scheduled task card cannot be hovered",
    });
    await clickTestIdByWebDriver(TID_AUTOMATION_CARD_MENU, {
      timeoutMsg: "Card actions menu did not appear",
    });
    const toggleLabelBefore = await readTestIdText(TID_AUTOMATION_ACTION_TOGGLE);
    await clickTestIdByDom(TID_AUTOMATION_ACTION_TOGGLE, {
      timeoutMsg: "Card actions menu has no Pause/Resume item",
    });
    await hoverTestIdByWebDriver(TID_AUTOMATION_CARD, {
      timeoutMsg: "The disabled scheduled task card cannot be hovered",
    });
    await clickTestIdByWebDriver(TID_AUTOMATION_CARD_MENU, {
      timeoutMsg: "Failed to reopen the card menu after disabling",
    });
    await browser.waitUntil(
      async () => {
        const now = await readTestIdText(TID_AUTOMATION_ACTION_TOGGLE);
        return now.length > 0 && now !== toggleLabelBefore;
      },
      {
        timeout: 10000,
        timeoutMsg:
          "Pause/Resume label did not flip and the enabled state did not change after disabling",
      },
    );

    // 7) Recovery: Execute toggle again and confirm that the menu copy returns to before the suspension to avoid the old case only covering one-way deactivation.
    await clickTestIdByDom(TID_AUTOMATION_ACTION_TOGGLE, {
      timeoutMsg: "Menu has no resume entry after disabling",
    });
    await hoverTestIdByWebDriver(TID_AUTOMATION_CARD, {
      timeoutMsg: "The resumed scheduled task card cannot be hovered",
    });
    await clickTestIdByWebDriver(TID_AUTOMATION_CARD_MENU, {
      timeoutMsg: "Failed to reopen the card menu after resuming",
    });
    await browser.waitUntil(
      async () => (await readTestIdText(TID_AUTOMATION_ACTION_TOGGLE)) === toggleLabelBefore,
      {
        timeout: 10000,
        timeoutMsg: "Pause/Resume label did not return to its initial state after resuming",
      },
    );

    // 8) Delete: The menu is still open, click Delete → Confirm twice → the card disappears.
    await clickTestIdByDom(TID_AUTOMATION_ACTION_DELETE, {
      timeoutMsg: "Card actions menu has no Delete item",
    });
    await clickTestIdByDom(TID_CONFIRM_DIALOG_CONFIRM, {
      timeoutMsg: "Delete confirmation dialog did not appear",
    });
    await browser.waitUntil(
      async () => !(await automationCardTitles()).some((t) => t.includes(editedTitle)),
      {
        timeout: 15000,
        timeoutMsg: `Card still exists after deletion: ${editedTitle}`,
      },
    );
  });
});

/** Read the visible text of a test id element (for language-independent state flip assertions). */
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

/** Read the optional rows of the item selection menu; menu actions and search boxes are not candidates. */
async function readWorkspaceMenuItems(): Promise<string[]> {
  return browser.execute(() =>
    Array.from(document.querySelectorAll<HTMLElement>('[role="option"]'))
      .map((item) => item.innerText.trim())
      .filter(Boolean),
  );
}

/** Select the current workspace from the Project menu to establish clear ownership of manually created tasks. */
async function selectWorkspaceMenuItem(label: string): Promise<void> {
  // Use the same visible text caliber as the menu enumeration to avoid WebDriver getText returning an empty string for nested tags.
  const selected = await browser.execute((text) => {
    const item = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(
      (candidate) => candidate.innerText.trim() === text,
    );
    item?.click();
    return Boolean(item);
  }, label);
  if (!selected) throw new Error(`Project menu has no selectable current workspace: ${label}`);
}
