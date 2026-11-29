import {
  TID_VIRTUAL_PROJECT_NEW_TASK,
  TID_CONVERSATION_SECTION,
  TID_TASK_ARCHIVE,
  TID_TASK_ITEM,
  TID_V4_SESSION_PANE,
  testId,
} from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { seedArchiveAutomations } from "#e2e/helpers/archive-automations";
import {
  E2E_REPLY_TOKEN,
  buildReadonlyToolPrompt,
  ensureReadonlyToolFixtureFile,
} from "#e2e/helpers/conversation-session";
import { sel } from "#e2e/helpers/selectors";
import {
  V4_MAIN_PANE_ID,
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

describe("Task list archive secondary confirmation E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("The task area archive confirmation of the project view will not disappear when pressed. The task will leave the task area after a complete click.", async function () {
    this.timeout(150000);

    await ensureReadonlyToolFixtureFile();
    await prepareV4ConversationE2E();
    await useProjectConversationTaskView();
    await browser.refresh();
    await startConversationTaskDraft();

    const marker = `E2E_FIRST_SEND_TASK_ARCHIVE_CONFIRM_${Date.now()}`;
    await sendV4Prompt(buildReadonlyToolPrompt(marker));
    await waitForV4TimelineContaining(marker);
    await waitForV4TimelineContaining(E2E_REPLY_TOKEN, 90000);
    const completed = await waitForV4Pane(
      (snapshot) =>
        !snapshot.canStop && Boolean(snapshot.sessionId) && snapshot.sessionId !== "draft",
      "The task-archive-confirmation E2E precondition did not finish",
      90000,
    );

    // Reason for repair: v4 taskId is the sessionId bound to pane; legacy ChatView root has exited the DOM.
    const taskId = completed.sessionId ?? (await getV4PaneSnapshot()).sessionId;
    expect(taskId).toBeTruthy();

    const automations = await seedArchiveAutomations({
      taskId: taskId as string,
    });

    await hoverConversationTaskRow(taskId as string);
    await waitForArchiveButtonState(taskId as string, (state) => state.visible);

    await $(sel(testId(TID_TASK_ARCHIVE, taskId as string))).click();
    await waitForArchiveButtonState(taskId as string, (state) => state.confirming && state.visible);

    await pointerDownArchiveConfirmButton(taskId as string);
    await waitForArchiveButtonState(taskId as string, (state) => state.confirming && state.visible);

    await movePointerAwayFromTaskRow();
    await waitForArchiveButtonState(taskId as string, (state) => state.confirming && state.visible);

    await clickBlankArea();
    await waitForArchiveButtonState(
      taskId as string,
      (state) => !state.confirming && !state.exists,
    );

    await hoverConversationTaskRow(taskId as string);
    await waitForArchiveButtonState(taskId as string, (state) => state.visible);
    await $(sel(testId(TID_TASK_ARCHIVE, taskId as string))).click();
    await waitForArchiveButtonState(taskId as string, (state) => state.confirming && state.visible);
    await $(sel(testId(TID_TASK_ARCHIVE, taskId as string))).click();
    await waitForConversationTaskRowAbsent(taskId as string);
    await automations.assertPaused();
  });
});

async function useProjectConversationTaskView() {
  await browser.execute(() => {
    localStorage.setItem(
      "pixcode-sidebar-task-preferences",
      JSON.stringify({
        organizeBy: "project",
        sortBy: "updated",
      }),
    );
    localStorage.setItem(
      "pixcode-sidebar-purpose-section-preferences",
      JSON.stringify({
        projectsExpanded: true,
        conversationsExpanded: true,
        sectionOrder: ["projects", "conversations"],
      }),
    );
  });
}

async function startConversationTaskDraft() {
  // Root cause of the bug: After refresh, the task section of the sidebar will be hydrated asynchronously, and the DOM was originally read synchronously.
  // Occasionally, I cannot get the "New Task" button that should appear according to product semantics, and subsequent archiving interactions have not been covered.
  await browser.waitUntil(
    async () =>
      browser.execute((testIdValue) => {
        const button = document.querySelector<HTMLButtonElement>(`[data-testid="${testIdValue}"]`);
        return Boolean(button && !button.disabled);
      }, TID_VIRTUAL_PROJECT_NEW_TASK),
    {
      timeout: 15000,
      timeoutMsg: "The usable New task button did not appear after the project task area hydrated",
    },
  );

  const clicked = await browser.execute((testIdValue) => {
    const button = document.querySelector<HTMLElement>(`[data-testid="${testIdValue}"]`);
    button?.click();
    return Boolean(button);
  }, TID_VIRTUAL_PROJECT_NEW_TASK);
  expect(clicked).toBe(true);
  await waitForV4Pane(
    (snapshot) => snapshot.sessionId === "draft",
    "Clicking the new-task button in the Tasks section did not enter a conversation draft",
  );
}

interface ArchiveButtonState {
  ariaLabel: string | null;
  confirming: boolean;
  display: string | null;
  exists: boolean;
  text: string;
  visible: boolean;
}

async function hoverConversationTaskRow(taskId: string) {
  const row = await $(`${sel(TID_CONVERSATION_SECTION)} ${sel(testId(TID_TASK_ITEM, taskId))}`);
  await row.waitForDisplayed({
    timeout: 15000,
    timeoutMsg: `The Tasks section in the project view did not show the target conversation task: ${taskId}`,
  });
  await row.moveTo();
}

async function waitForConversationTaskRowAbsent(taskId: string) {
  const row = await $(`${sel(TID_CONVERSATION_SECTION)} ${sel(testId(TID_TASK_ITEM, taskId))}`);
  await row.waitForExist({
    reverse: true,
    timeout: 15000,
    timeoutMsg: `After confirming archive, the task is still in the Tasks section of the project view: ${taskId}`,
  });
}

async function movePointerAwayFromTaskRow() {
  const sessionPane = await $(sel(testId(TID_V4_SESSION_PANE, V4_MAIN_PANE_ID)));
  await sessionPane.waitForDisplayed({
    timeout: 15000,
    timeoutMsg:
      "The v4 conversation main area did not render, so the mouse cannot leave the task row",
  });
  await sessionPane.moveTo({ xOffset: 20, yOffset: 20 });
}

async function pointerDownArchiveConfirmButton(taskId: string) {
  const dispatched = await browser.execute(
    (archiveTestId) => {
      const button = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
        (element) =>
          element.dataset.testid === archiveTestId &&
          element.closest("[data-archive-confirming-task-id]"),
      );
      if (!button) {
        return false;
      }

      // Return to the real timing of holding down the confirm button in Windows: the button must continue to exist when pointerdown occurs,
      // The archive cannot be submitted until a subsequent click, and the confirmation status cannot be cleared by external click exit logic.
      button.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          composed: true,
          pointerId: 1,
          pointerType: "mouse",
        }),
      );
      return true;
    },
    testId(TID_TASK_ARCHIVE, taskId),
  );
  expect(dispatched).toBe(true);
}

async function clickBlankArea() {
  await browser.execute(() => {
    // Reason for fix: The archive confirmation state is exited by window capture pointerdown.
    // Here, a real PointerEvent is dispatched to the body, and the target is clearly outside the task line to prevent coordinate clicks from accidentally falling into the input box or other controls.
    document.body.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        pointerId: 1,
        pointerType: "mouse",
      }),
    );
    document.body.click();
  });
}

async function waitForArchiveButtonState(
  taskId: string,
  predicate: (state: ArchiveButtonState) => boolean,
) {
  await browser.waitUntil(async () => predicate(await getArchiveButtonState(taskId)), {
    timeout: 10000,
    timeoutMsg: `Archive button state did not reach the expectation: ${JSON.stringify(await getArchiveButtonState(taskId))}`,
  });
}

async function getArchiveButtonState(taskId: string): Promise<ArchiveButtonState> {
  return browser.execute(
    (archiveTestId) => {
      const button = document.querySelector<HTMLElement>(`[data-testid="${archiveTestId}"]`);
      if (!button) {
        return {
          ariaLabel: null,
          confirming: Boolean(document.querySelector("[data-archive-confirming-task-id]")),
          display: null,
          exists: false,
          text: "",
          visible: false,
        };
      }

      const style = window.getComputedStyle(button);
      const rect = button.getBoundingClientRect();
      return {
        ariaLabel: button.getAttribute("aria-label"),
        confirming: Boolean(button.closest("[data-archive-confirming-task-id]")),
        display: style.display,
        exists: true,
        text: button.textContent?.trim() ?? "",
        visible:
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          rect.width > 0 &&
          rect.height > 0,
      };
    },
    testId(TID_TASK_ARCHIVE, taskId),
  );
}
