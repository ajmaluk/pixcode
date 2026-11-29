import { readdir, readFile } from "node:fs/promises";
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
  DEFAULT_WORKSPACE,
  pinE2ELocale,
  setInputValueByTestIdDom,
  waitForDefaultWorkspaceReady,
} from "#e2e/helpers/desktop-app";
import { getToastMessages } from "#e2e/helpers/conversation-session-toast";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart-runtime";
import {
  prepareV4ConversationE2E,
  selectV4TaskById,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";
import { UPSTREAM_MODEL, selectUpstreamModelById } from "#e2e/helpers/upstream-provider";

// Aligned with the upstream fixture of the same name: the first immediate run requires only a deterministic text reply proving that the normal path is dispatchable.
const MARKER = "E2E_AUTOMATION_RUN_NOW_HOST_MISMATCH";
const RUN_PROMPT = `${MARKER} reply with a one-line confirmation`;
const AUTOMATION_TITLE = "E2E_RUN_NOW_HOST_MISMATCH_TASK";
const FINAL_TOKEN = "automation-run-now-host-mismatch-done";
// The session line ownership of the non-native Host; only write the tasks line, do not create the hosts/project line, and simulate the incorrect host_id status of the session line in the work order.
const FOREIGN_HOST_ID = "remote:server:e2e";
// zh-CN locale copy: toast texts are asserted against the pinned zh-CN locale.
const HOST_MISMATCH_TOAST = "任务所属设备不符，无法运行";
const GENERIC_FAILED_TOAST = "触发运行失败";

describe("Scheduled task runs immediately: session ownership inconsistency prompt E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("A normal Run now keeps the scheduled prompt; when the bound session host is not local it shows a device-mismatch notice and records the owner diagnostic.", async function () {
    this.timeout(240000);
    await waitForDefaultWorkspaceReady(90_000);
    await prepareV4ConversationE2E({ resetDraftBeforeProvider: true });
    // The first frame follows the host language; seedSettings is not valid for started renderer, pinE2ELocale must be used.
    await pinE2ELocale("zh-CN");

    // 1) UI creates a manual task with daily schedule.
    await clickTestIdByDom(TID_AUTOMATIONS_OPEN, {
      timeoutMsg: "Scheduled tasks entry did not appear in the sidebar",
    });
    await clickTestIdByWebDriver(TID_AUTOMATION_CREATE_MENU, {
      timeoutMsg: "Scheduled task create dropdown did not appear",
    });
    await clickTestIdByDom(TID_AUTOMATION_CREATE_MANUALLY, {
      timeoutMsg: "Create dropdown did not show the manual create entry",
    });
    await setInputValueByTestIdDom(TID_AUTOMATION_FORM_TITLE, AUTOMATION_TITLE);
    await setInputValueByTestIdDom(TID_AUTOMATION_FORM_PROMPT, RUN_PROMPT);
    await selectUpstreamModelById(UPSTREAM_MODEL, { afterModelItemClick: () => true });
    await clickTestIdByWebDriver(TID_AUTOMATION_SCHEDULE_ADD, {
      timeoutMsg: "Scheduled task create page has no add-schedule entry",
    });
    await clickTestIdByDom(testId(TID_AUTOMATION_FREQUENCY_OPTION, "daily"), {
      timeoutMsg: "Add schedule menu has no daily option",
    });
    await clickTestIdByDom(TID_AUTOMATION_FORM_SUBMIT, {
      timeoutMsg: "Scheduled task create button is not clickable",
    });
    await waitForAutomationCardText(AUTOMATION_TITLE, "已运行 0 次");

    // 2) Normal path: Run immediately and successfully distribute, the prompt is still "Running", and no failure prompt appears.
    await clickAutomationCardByTitle(AUTOMATION_TITLE);
    await clickTestIdByDom(TID_AUTOMATION_RUN_NOW, {
      timeout: 15000,
      timeoutMsg: "Scheduled task editor has no Run now button",
    });
    await waitForToast(
      `正在运行“${AUTOMATION_TITLE}”`,
      "Normal Run now did not show the running toast",
    );
    expect((await getToastMessages()).some((text) => text.includes(GENERIC_FAILED_TOAST))).toBe(
      false,
    );
    const taskId = await waitForTaskItemContaining(MARKER);
    // Wait until the execution round actually ends and the manual claim is released before restarting; otherwise, the second trigger will be judged as a duplicate.
    await selectV4TaskById(taskId);
    await waitForV4TimelineContaining(FINAL_TOKEN, 90000);
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId === taskId && !snapshot.canStop,
      "The execution session for the first Run now did not finish",
      90000,
    );

    // 3) Restart: CLI runtime exits with the process. The next time it is run immediately, the session must be cold restored to reach the end of the process.
    // Directory resolution for runtime-materialization. Change the library after the process exits to avoid late overwriting of the old Host.
    await restartIntoWorkspacePreservingProfile(DEFAULT_WORKSPACE, {
      afterElectronProcessExit: () => bindAutomationToForeignHostTask(AUTOMATION_TITLE, taskId),
    });
    await pinE2ELocale("zh-CN");
    expect(readTaskHostId(taskId)).toBe(FOREIGN_HOST_ID);

    // 4) The binding session ownership does not match: the immediate operation fails, and the specific reason is prompted instead of a general "triggered operation failure".
    await clickTestIdByDom(TID_AUTOMATIONS_OPEN, {
      timeoutMsg: "Scheduled tasks entry did not appear in the sidebar after restart",
    });
    await clickAutomationCardByTitle(AUTOMATION_TITLE);
    await clickTestIdByDom(TID_AUTOMATION_RUN_NOW, {
      timeout: 15000,
      timeoutMsg: "Scheduled task editor has no Run now button after restart",
    });
    await waitForToast(
      HOST_MISMATCH_TOAST,
      "Device-mismatch notice did not appear when the session ownership differs",
      60000,
    );
    expect((await getToastMessages()).some((text) => text.includes(GENERIC_FAILED_TOAST))).toBe(
      false,
    );

    // 5) Diagnosis: Project storage warns before throwing an error, branch=owner and has this taskId.
    await waitForHostMismatchDiagnostic(taskId);
  });
});

function tasksDatabasePath(): string {
  return join(homedir(), ".pixcode", "v2", "tasks-index.sqlite");
}

function bindAutomationToForeignHostTask(title: string, taskId: string): void {
  // Node's built-in SQLite only provides synchronous DatabaseSync; here it is written once and closed within a barrier after the Electron process exits.
  const database = new DatabaseSync(tasksDatabasePath());
  try {
    const bound = database
      .prepare("UPDATE automations SET target_task_id = ? WHERE title = ?")
      .run(taskId, title);
    if (bound.changes !== 1)
      throw new Error(`Did not find the scheduled task whose session should be bound: ${title}`);
    const moved = database
      .prepare("UPDATE tasks SET host_id = ? WHERE task_id = ?")
      .run(FOREIGN_HOST_ID, taskId);
    if (moved.changes < 1) throw new Error(`tasks-index has no execution session row: ${taskId}`);
  } finally {
    database.close();
  }
}

function readTaskHostId(taskId: string): string | null {
  const database = new DatabaseSync(tasksDatabasePath(), { readOnly: true });
  try {
    const row = database.prepare("SELECT host_id FROM tasks WHERE task_id = ?").get(taskId) as
      | { host_id: string | null }
      | undefined;
    return row?.host_id ?? null;
  } finally {
    database.close();
  }
}

async function waitForHostMismatchDiagnostic(taskId: string): Promise<void> {
  const logDir = await browser.electron.execute(() => process.env.PIXCODE_E2E_RUNTIME_LOG_DIR);
  expect(logDir).toBeTruthy();
  let matched: string[] = [];
  await browser.waitUntil(
    async () => {
      const files = (await readdir(logDir!)).filter((name) => name.endsWith(".log"));
      const lines = (await Promise.all(files.map((name) => readFile(join(logDir!, name), "utf8"))))
        .join("\n")
        .split("\n");
      matched = lines.filter(
        (line) => line.includes("project_storage.host_mismatch") && line.includes(taskId),
      );
      return matched.length > 0;
    },
    { timeout: 15000, timeoutMsg: `Run log has no host-mismatch diagnostic: ${taskId}` },
  );
  const diagnostic = matched.join("\n");
  // Accurate assertion of branches: Each diagnosis carries the ownerHostId field name. Only searching for "owner" cannot distinguish the project / fork-parent branches.
  expect(diagnostic).toContain('"branch":"owner"');
  expect(diagnostic).toContain('"code":"project.host-mismatch.owner"');
  expect(diagnostic).toContain(`"rowHostId":"${FOREIGN_HOST_ID}"`);
}

async function waitForToast(expected: string, timeoutMsg: string, timeout = 20000) {
  let latest: string[] = [];
  await browser.waitUntil(
    async () => {
      latest = await getToastMessages();
      return latest.some((message) => message.includes(expected));
    },
    { timeout, timeoutMsg: `${timeoutMsg}; latest=${JSON.stringify(latest)}` },
  );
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
      timeoutMsg: `Did not find the scheduled task card: ${title}; latest=${latestTitles.join(" | ")}`,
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
      timeout: 15000,
      timeoutMsg: `No execution session appeared in the sidebar after Run now: ${title}; latest=${latestTitles.join(" | ")}`,
    },
  );
  if (!taskId) throw new Error("Missing execution session taskId after Run now");
  return taskId;
}
