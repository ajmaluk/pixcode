import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { TID_TASK_ITEM, testId } from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  waitForDefaultWorkspaceReady,
} from "#e2e/helpers/desktop-app";
import {
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4AssistantMessageContaining,
} from "#e2e/helpers/v4-conversation";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";

const CASE_TIMEOUT_MS = 150_000;
const PROMPT_MARKER = "E2E_TASK_CREATED_PROJECT_ROW";
const REPLY_MARKER = "TASK_CREATED_PROJECT_ROW_OK";

describe("TSL26: task_created replaces Project task-row snapshot", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("After the draft is first launched, the optimistic row converges to the only persistent row and does not disappear after refreshing", async function () {
    this.timeout(CASE_TIMEOUT_MS);

    await prepareV4ConversationE2E();
    expect((await getV4PaneSnapshot()).sessionId).toBe("draft");
    expect(readWorkspaceTaskCount()).toBe(0);

    await sendV4Prompt(`${PROMPT_MARKER}: Reply with exactly "${REPLY_MARKER}" and no other text.`);
    const bound = await waitForV4Pane(
      (snapshot) => Boolean(snapshot.sessionId && snapshot.sessionId !== "draft"),
      "Pane did not bind a formal task after the draft first send",
      45_000,
    );
    const taskId = bound.sessionId;
    if (!taskId || taskId === "draft") {
      throw new Error(`TSL26 first send is missing a formal taskId: ${String(taskId)}`);
    }

    await waitForPersistedTask(taskId);
    await waitForSingleProjectRow(
      taskId,
      "Project did not immediately show a unique row after the task row was persisted",
    );
    await waitForV4AssistantMessageContaining(REPLY_MARKER, 60_000);
    await waitForV4Pane(
      (snapshot) => !snapshot.canStop,
      "TSL26 first turn did not complete",
      60_000,
    );

    // Bug root cause: Relying only on active optimistic overlay will cover up the old task-row cache.
    // After switching back to the new draft, the old task is no longer active. It is still visible to prove that task_created has read the persistent row into the query result.
    await startDraftFromProject(DEFAULT_WORKSPACE);
    await waitForSingleProjectRow(
      taskId,
      "Persisted Project row disappeared or duplicated after leaving the active task",
    );

    await browser.refresh();
    await waitForDefaultWorkspaceReady(45_000);
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId === "draft",
      "Unsent draft was not restored after renderer reload",
      45_000,
    );
    await waitForSingleProjectRow(
      taskId,
      "Persisted Project row disappeared or duplicated after renderer reload",
    );
    expect(readWorkspaceTaskCount()).toBe(1);
  });
});

async function waitForPersistedTask(taskId: string) {
  await browser.waitUntil(() => readWorkspaceTaskIds().includes(taskId), {
    timeout: 30_000,
    timeoutMsg: `tasks-index did not commit the first-send task: ${taskId}`,
  });
}

async function waitForSingleProjectRow(taskId: string, timeoutMsg: string) {
  await browser.waitUntil(
    () =>
      browser.execute(
        (taskItemTestId) =>
          document.querySelectorAll(`[data-testid="${taskItemTestId}"]`).length === 1,
        testId(TID_TASK_ITEM, taskId),
      ),
    { timeout: 30_000, timeoutMsg },
  );
}

function readWorkspaceTaskCount(): number {
  return readWorkspaceTaskIds().length;
}

function readWorkspaceTaskIds(): string[] {
  // Node's current built-in SQLite only provides DatabaseSync; E2E polling immediately closes the read-only handle every time.
  const database = new DatabaseSync(join(homedir(), ".pixcode", "v2", "tasks-index.sqlite"), {
    readOnly: true,
  });
  try {
    const rows = database
      // The task index can first register the Host metadata placeholder row; only rows with complete facts created by the CLI belong to the product task list.
      .prepare(
        "select task_id from tasks where workspace_key = ? and deleted = 0 and coalesce(cli_deleted, 0) = 0 and cli_created_at is not null order by task_id",
      )
      .all(DEFAULT_WORKSPACE) as Array<{ task_id: string }>;
    return rows.map((row) => row.task_id);
  } finally {
    database.close();
  }
}
