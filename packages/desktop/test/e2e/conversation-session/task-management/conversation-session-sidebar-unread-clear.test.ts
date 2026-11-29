import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { TID_TASK_ITEM, testId } from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom } from "#e2e/helpers/desktop-app";
import {
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";
import { ensureUpstreamProviderForE2E } from "#e2e/helpers/upstream-provider";

const CASE_TIMEOUT_MS = 120_000;
const SEED_MARKER = "E2E_SIDEBAR_UNREAD_CLEAR_SEED";
const REPLY_MARKER = "SIDEBAR_UNREAD_CLEAR_OK";
// The Chinese alternative below matches the zh-CN locale resource.
const MARK_UNREAD_LABELS = ["Mark as unread", "标记为未读"];

describe("TSL04: Open the task after right-clicking on the sidebar and marking it as unread", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Click on the same task to immediately clear the blue dots and persist tasks-index as read", async function () {
    this.timeout(CASE_TIMEOUT_MS);

    await prepareV4ConversationE2E();
    // When the pending case is run independently, the app data is rebuilt each time; explicitly select the replay provider to avoid only configuring but
    // The current draft is still stuck on the unauthenticated builtin provider, causing the send button to remain disabled until the regression step.
    await ensureUpstreamProviderForE2E();
    await sendV4Prompt(`${SEED_MARKER}: Reply with exactly "${REPLY_MARKER}".`);
    await waitForV4TimelineContaining(REPLY_MARKER, 45_000);
    await waitForV4Pane(
      (snapshot) => Boolean(snapshot.sessionId && snapshot.sessionId !== "draft"),
      "Unread-clear case did not establish a formal session",
      45_000,
    );
    const taskId = (await getV4PaneSnapshot()).sessionId;
    if (!taskId || taskId === "draft") {
      throw new Error(`Unread-clear case is missing taskId: ${String(taskId)}`);
    }

    await waitForTaskRow(taskId);
    await waitForTaskIndexUnread(taskId, null, "New task initial state is not read");

    await markTaskUnreadFromContextMenu(taskId);
    await waitForTaskUnreadIndicator(
      taskId,
      true,
      "Blue dot did not appear after marking unread from the context menu",
    );
    await waitForTaskIndexUnread(
      taskId,
      "number",
      "Marking unread from the context menu was not written to tasks-index",
    );

    // Return goal: When the current task is already open, the complete read transaction must be executed if the same line is clicked again.
    await clickTestIdByDom(testId(TID_TASK_ITEM, taskId), {
      timeout: 15_000,
      timeoutMsg: "Task row is not clickable after marking unread",
    });
    await waitForTaskUnreadIndicator(
      taskId,
      false,
      "Blue dot did not disappear after opening the unread task",
    );
    await waitForTaskIndexUnread(
      taskId,
      null,
      "tasks-index is still unread after opening the unread task",
    );

    await startNewV4Draft();
    await selectV4TaskById(taskId);
    await waitForTaskUnreadIndicator(
      taskId,
      false,
      "Unread blue dot reappeared after switching away and back",
    );
    await waitForTaskIndexUnread(
      taskId,
      null,
      "tasks-index unread state bounced back after switching away and back",
    );
  });
});

async function waitForTaskRow(taskId: string) {
  await browser.waitUntil(
    () =>
      browser.execute(
        (taskItemTestId) => Boolean(document.querySelector(`[data-testid="${taskItemTestId}"]`)),
        testId(TID_TASK_ITEM, taskId),
      ),
    {
      timeout: 30_000,
      timeoutMsg: `Task row did not appear in the sidebar: ${taskId}`,
    },
  );
}

async function markTaskUnreadFromContextMenu(taskId: string) {
  const opened = await browser.execute(
    (taskItemTestId) => {
      const row = document.querySelector<HTMLElement>(`[data-testid="${taskItemTestId}"]`);
      if (!row) {
        return false;
      }
      const rect = row.getBoundingClientRect();
      row.dispatchEvent(
        new MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          button: 2,
          clientX: rect.left + rect.width / 2,
          clientY: rect.top + rect.height / 2,
        }),
      );
      return true;
    },
    testId(TID_TASK_ITEM, taskId),
  );
  expect(opened).toBe(true);

  await browser.waitUntil(
    () =>
      browser.execute(
        (labels) =>
          Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).some((item) =>
            labels.includes((item.textContent ?? "").trim()),
          ),
        MARK_UNREAD_LABELS,
      ),
    {
      timeout: 15_000,
      timeoutMsg: 'Task context menu did not show "Mark as unread"',
    },
  );

  const clicked = await browser.execute((labels) => {
    const item = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(
      (candidate) => labels.includes((candidate.textContent ?? "").trim()),
    );
    item?.click();
    return Boolean(item);
  }, MARK_UNREAD_LABELS);
  expect(clicked).toBe(true);
}

async function waitForTaskUnreadIndicator(taskId: string, expected: boolean, timeoutMsg: string) {
  await browser.waitUntil(
    () =>
      browser
        .execute(
          (taskItemTestId) =>
            Boolean(
              document
                .querySelector<HTMLElement>(`[data-testid="${taskItemTestId}"]`)
                ?.querySelector('[data-unread-indicator="true"]'),
            ),
          testId(TID_TASK_ITEM, taskId),
        )
        .then((visible) => visible === expected),
    { timeout: 15_000, timeoutMsg },
  );
}

async function waitForTaskIndexUnread(
  taskId: string,
  expected: "number" | null,
  timeoutMsg: string,
) {
  await browser.waitUntil(
    () => {
      const unreadAt = readTaskIndexUnread(taskId);
      return expected === "number" ? typeof unreadAt === "number" : unreadAt === null;
    },
    { timeout: 15_000, timeoutMsg },
  );
}

function readTaskIndexUnread(taskId: string): number | null | undefined {
  const db = new DatabaseSync(join(homedir(), ".pixcode", "v2", "tasks-index.sqlite"));
  try {
    const row = db.prepare("select unread_at from tasks where task_id = ?").get(taskId) as
      | { unread_at?: number | null }
      | undefined;
    return row?.unread_at;
  } finally {
    db.close();
  }
}
