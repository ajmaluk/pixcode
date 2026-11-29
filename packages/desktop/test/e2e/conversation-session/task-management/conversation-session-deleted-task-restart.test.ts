import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  TID_CONFIRM_DIALOG_CONFIRM,
  TID_TASK_ARCHIVE,
  TID_TASK_ITEM,
  TID_V4_COMPOSER_INPUT,
  testId,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  setInputValueByTestIdDom,
} from "#e2e/helpers/desktop-app";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4MentionOptionPrefix,
  waitForV4AssistantMessageContaining,
} from "#e2e/helpers/v4-conversation";
import { ensureProjectExpanded, startDraftFromProject } from "#e2e/helpers/project-sidebar";

const CASE_TIMEOUT_MS = 180_000;
const PROMPT_MARKER = "E2E_DELETED_TASK_RESTART";
const REPLY_MARKER = "DELETED_TASK_RESTART_OK";

describe("TSL20: No resurrection after cold start after permanent deletion", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("True archiving/permanent deletion clears persistent data and restarts without entering any task list", async function () {
    this.timeout(CASE_TIMEOUT_MS);

    await prepareV4ConversationE2E();
    await sendV4Prompt(`${PROMPT_MARKER}: Reply with exactly "${REPLY_MARKER}" and no other text.`);
    // There are also answer markers in the prompt; the old barrier archives and closes the runtime before the real answer, causing the title bypass error.
    // This example requires completion state deletion. The assistant text must be observed first, and user input cannot be regarded as completion evidence.
    await waitForV4AssistantMessageContaining(REPLY_MARKER, 60_000);
    const completed = await waitForV4Pane(
      (snapshot) =>
        !snapshot.canStop && Boolean(snapshot.sessionId && snapshot.sessionId !== "draft"),
      "TSL20 precondition task did not complete",
      60_000,
    );
    const taskId = requireTaskId(completed.sessionId);
    await waitForProjectRow(taskId, true, "Project did not show the task to delete");

    await archiveProjectTask(taskId);
    await waitForProjectRow(taskId, false, "Task stayed in Project after archiving");
    const archivedState = readTaskIndexState(taskId);
    expect(archivedState).toMatchObject({ archived: 1, cli_deleted: 0 });

    await toggleArchivedView();
    await waitForArchivedRow(taskId, true, "Archived did not show the just-archived task");
    await deleteArchivedTask(taskId);
    await waitForArchivedRow(
      taskId,
      false,
      "Archived still shows the task after permanent deletion",
    );

    // The permanent deletion of archives has been changed to physical deletion; check the index and text at the same time to avoid passing the deletion of just the list row.
    expect(readTaskIndexState(taskId)).toBeNull();
    expect(readCliSessionState(taskId)).toEqual({ session: 0, message: 0, part: 0 });

    await $('[data-testid="settings-back-button"]').click();
    await startDraftFromProject(DEFAULT_WORKSPACE);
    await sendV4Prompt(`${PROMPT_MARKER}: active control; reply with ${REPLY_MARKER}.`);
    await waitForV4AssistantMessageContaining(REPLY_MARKER, 60000);
    const control = await waitForV4Pane(
      (snapshot) =>
        !snapshot.canStop && Boolean(snapshot.sessionId && snapshot.sessionId !== "draft"),
      "TSL20 control task did not complete",
    );
    const controlId = requireTaskId(control.sessionId);
    expect(controlId).not.toBe(taskId);
    await startDraftFromProject(DEFAULT_WORKSPACE);
    await restartIntoWorkspacePreservingProfile();
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId === "draft",
      "TSL20 cold start did not enter draft",
      60_000,
    );

    // Check persistent facts first, then expand the list for negative checks; deleted CLI sessions are no longer displayed as # candidates.
    expect(readCliSessionState(taskId)).toEqual({ session: 0, message: 0, part: 0 });

    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "#", {
      stabilizeLexicalCaretAtEnd: true,
    });
    await waitForV4MentionOptionPrefix(`session:${controlId}`, 30000);
    expect(await $(`[data-option-id="session:${taskId}"]`).isExisting()).toBe(false);
    await browser.keys("Escape");
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "");

    // A cold start may restore the workspace to a collapsed state; it must be expanded before a negative assertion.
    // Otherwise, all task rows are not rendered and will cause false positives of deletion and non-resurrection.
    await ensureProjectExpanded(DEFAULT_WORKSPACE);
    await waitForProjectRow(controlId, true, "TSL20 cold start did not restore the control task");
    await waitForProjectRow(
      taskId,
      false,
      "Deleted task reappeared in Project after the CLI summary was restored",
    );
    await toggleArchivedView();
    await waitForArchivedRow(
      taskId,
      false,
      "Deleted task reappeared in Archived after the CLI summary was restored",
    );
    expect(readTaskIndexState(taskId)).toBeNull();
    expect(readCliSessionState(taskId)).toEqual({ session: 0, message: 0, part: 0 });
  });
});

function requireTaskId(value: string | null): string {
  if (!value || value === "draft") {
    throw new Error(`TSL20 is missing taskId: ${String(value)}`);
  }
  return value;
}

async function archiveProjectTask(taskId: string) {
  const row = await $(`[data-testid="${testId(TID_TASK_ITEM, taskId)}"]`);
  await row.moveTo();
  await clickTestIdByDom(testId(TID_TASK_ARCHIVE, taskId), {
    timeout: 15_000,
    timeoutMsg: "TSL20 archive button did not appear",
  });
  await browser.waitUntil(
    () =>
      browser.execute(
        (id) => {
          const button = document.querySelector(`[data-testid="${id}"]`);
          return Boolean(button?.closest("[data-archive-confirming-task-id]"));
        },
        testId(TID_TASK_ARCHIVE, taskId),
      ),
    { timeout: 10_000, timeoutMsg: "TSL20 archive did not enter the confirmation state" },
  );
  await clickTestIdByDom(testId(TID_TASK_ARCHIVE, taskId), {
    timeout: 10_000,
    timeoutMsg: "TSL20 archive confirm button did not appear",
  });
}

async function toggleArchivedView() {
  await $('[data-testid="task-settings-button"]').click();
  await $('[data-testid="settings-section-nav-archives"]').click();
  await $('[data-testid="archive-management"]').waitForDisplayed();
  for (const toggle of await $$('[data-testid="archive-group-toggle"]')) {
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  }
}

async function deleteArchivedTask(taskId: string) {
  // The title can be refreshed independently in the CLI and Host. The stable taskId must be used to locate the deletion target, and the truncated title cannot be matched.
  await $(
    `[data-testid="archive-task"][data-task-id="${taskId}"] [data-testid="archive-delete"]`,
  ).click();
  await clickTestIdByDom(TID_CONFIRM_DIALOG_CONFIRM, {
    timeout: 10000,
    timeoutMsg: "TSL20 delete confirmation did not appear",
  });
}

async function waitForProjectRow(taskId: string, expected: boolean, timeoutMsg: string) {
  await browser.waitUntil(
    () =>
      browser.execute(
        (taskItemTestId, shouldExist) =>
          Boolean(document.querySelector(`[data-testid="${taskItemTestId}"]`)) === shouldExist,
        testId(TID_TASK_ITEM, taskId),
        expected,
      ),
    { timeout: 30_000, timeoutMsg },
  );
}

async function waitForArchivedRow(taskId: string, expected: boolean, timeoutMsg: string) {
  await browser.waitUntil(
    async () =>
      (await $(`[data-testid="archive-task"][data-task-id="${taskId}"]`).isExisting()) === expected,
    { timeout: 30000, timeoutMsg },
  );
}

function readTaskIndexState(taskId: string): {
  archived: number;
  cli_deleted: number;
  title: string;
} | null {
  // Node's current built-in SQLite only provides DatabaseSync; E2E only reads one row at a time and closes the handle immediately.
  const database = new DatabaseSync(join(homedir(), ".pixcode", "v2", "tasks-index.sqlite"), {
    readOnly: true,
  });
  try {
    return (database
      .prepare("select archived, cli_deleted, title from tasks where task_id = ?")
      .get(taskId) ?? null) as {
      archived: number;
      cli_deleted: number;
      title: string;
    } | null;
  } finally {
    database.close();
  }
}

function readCliSessionState(taskId: string) {
  const database = new DatabaseSync(join(homedir(), ".pixcode", "cli", "db", "db.sqlite"), {
    readOnly: true,
  });
  try {
    return {
      session: database.prepare("SELECT count(*) AS count FROM session WHERE id = ?").get(taskId)
        ?.count,
      message: database
        .prepare("SELECT count(*) AS count FROM message WHERE session_id = ?")
        .get(taskId)?.count,
      part: database.prepare("SELECT count(*) AS count FROM part WHERE session_id = ?").get(taskId)
        ?.count,
    };
  } finally {
    database.close();
  }
}
