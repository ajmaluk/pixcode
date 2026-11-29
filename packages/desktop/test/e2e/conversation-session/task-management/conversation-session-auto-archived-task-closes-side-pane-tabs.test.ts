import { createServer, type Server } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { TID_BROWSER_ADDRESS_INPUT, TID_TASK_ITEM, testId } from "@pixcode/shared/test-ids";
import { DEFAULT_WORKSPACE, clearAppData } from "#e2e/helpers/desktop-app";
import { seedArchiveAutomations } from "#e2e/helpers/archive-automations";
import { ensureProjectExpanded } from "#e2e/helpers/project-sidebar";
import { openFirstBrowserTab } from "#e2e/helpers/browser-side-pane";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";

const CASE_TIMEOUT_MS = 180_000;
const PROMPT_MARKER = "E2E_AUTO_ARCHIVED_TASK_BROWSER_TABS";
const REPLY_MARKER = "AUTO_ARCHIVED_TASK_BROWSER_TABS_OK";
const DAY = 86_400_000;
const home = process.env.PIXCODE_E2E_HOME_DIR!;

let fixtureServer: Server | null = null;
let fixtureUrl = "";

describe("Auto-archive task closes all its tabs", () => {
  before(async () => {
    fixtureServer = createFixtureServer();
    fixtureUrl = `${await listen(fixtureServer)}/archived-task-tab`;
  });

  after(async () => {
    await closeServer(fixtureServer);
    fixtureServer = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Automatic archiving closes all tabs of the task and will not restore it after canceling the archive.", async function () {
    this.timeout(CASE_TIMEOUT_MS);

    await prepareV4ConversationE2E();
    await sendV4Prompt(`${PROMPT_MARKER}: Reply with exactly "${REPLY_MARKER}" and no other text.`);
    await waitForV4AssistantMessageContaining(REPLY_MARKER, 60_000);
    const completed = await waitForV4Pane(
      (snapshot) =>
        !snapshot.canStop && Boolean(snapshot.sessionId && snapshot.sessionId !== "draft"),
      "Precondition task did not complete",
      60_000,
    );
    const taskId = requireTaskId(completed.sessionId);
    const automations = await seedArchiveAutomations({ workspacePath: DEFAULT_WORKSPACE, taskId });

    await openFirstBrowserTab();
    const addressInput = await $(`[data-testid="${TID_BROWSER_ADDRESS_INPUT}"]`);
    await addressInput.waitForDisplayed({ timeout: 15_000 });
    await addressInput.setValue(fixtureUrl);
    await addressInput.click();
    await browser.keys("Enter");
    await waitForFixtureGuest(true, "Browser tab inside the task did not create a guest");
    await openLauncherItem("terminal");
    const taskTabIds = await readSidePaneTabIds();
    expect(taskTabIds.some((id) => id.startsWith("browser:"))).toBe(true);
    expect(taskTabIds.length).toBeGreaterThanOrEqual(2);

    // Automatic archiving only looks at the last activity time of CLI; set it outside the retention period, and then enable the setting to trigger Host rescan.
    ageTask(taskId, 60 * DAY);
    await openArchivedView();
    const toggle = $('[data-testid="archive-auto-archive-switch"]');
    await toggle.waitForDisplayed();
    expect(await toggle.getAttribute("aria-checked")).toBe("false");
    await toggle.click();
    await browser.waitUntil(() => readArchived(taskId) === 1, {
      timeout: 30_000,
      timeoutMsg: "Task was not archived after enabling auto-archive",
    });
    await waitForFixtureGuest(false, "The Browser guest of the auto-archived task is still alive");
    await automations.assertPaused();
    await toggle.click();
    await expandArchivedGroups();
    await $(
      `[data-testid="archive-task"][data-task-id="${taskId}"] [data-testid="archive-unarchive"]`,
    ).click();
    await waitForArchivedRow(taskId, false, "Archived still shows the task after unarchiving");
    await automations.assertPaused();
    await $('[data-testid="settings-back-button"]').click();
    await ensureProjectExpanded(DEFAULT_WORKSPACE);
    await waitForProjectRow(taskId, true, "Task did not return to Project after unarchiving");
    await $(`[data-testid="${testId(TID_TASK_ITEM, taskId)}"]`).click();
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId === taskId,
      "Did not reopen the unarchived task",
    );
    await browser.pause(1_000);
    const restoredTabIds = await readSidePaneTabIds();
    expect(restoredTabIds.filter((id) => taskTabIds.includes(id))).toEqual([]);
    expect(await readFixtureGuestCount()).toBe(0);
  });
});

function requireTaskId(value: string | null): string {
  if (!value || value === "draft") throw new Error(`Missing taskId: ${String(value)}`);
  return value;
}

async function readFixtureGuestCount(): Promise<number> {
  const urls = (await browser.electron.execute((electron) =>
    electron.webContents
      .getAllWebContents()
      .filter((contents) => !contents.isDestroyed() && contents.getType() === "webview")
      .map((contents) => contents.getURL()),
  )) as unknown as string[];
  return urls.filter((url) => url === fixtureUrl).length;
}

async function waitForFixtureGuest(expected: boolean, timeoutMsg: string): Promise<void> {
  await browser.waitUntil(async () => (await readFixtureGuestCount()) > 0 === expected, {
    timeout: 30_000,
    timeoutMsg,
  });
}

function ageTask(taskId: string, ageMs: number): void {
  const updatedAt = Date.now() - ageMs;
  const db = new DatabaseSync(join(home, ".pixcode/v2/tasks-index.sqlite"));
  const cli = new DatabaseSync(join(home, ".pixcode/cli/db/db.sqlite"));
  try {
    db.prepare("UPDATE tasks SET cli_updated_at=? WHERE task_id=?").run(updatedAt, taskId);
    cli.prepare("UPDATE session SET time_updated=? WHERE id=?").run(updatedAt, taskId);
  } finally {
    db.close();
    cli.close();
  }
}

function readArchived(taskId: string): number | undefined {
  const db = new DatabaseSync(join(home, ".pixcode/v2/tasks-index.sqlite"), { readOnly: true });
  try {
    return (
      db.prepare("SELECT archived FROM tasks WHERE task_id=?").get(taskId) as
        | { archived: number }
        | undefined
    )?.archived;
  } finally {
    db.close();
  }
}

async function openArchivedView(): Promise<void> {
  await $('[data-testid="task-settings-button"]').click();
  await $('[data-testid="settings-section-nav-archives"]').click();
  await $('[data-testid="archive-management"]').waitForDisplayed();
}

async function expandArchivedGroups(): Promise<void> {
  await browser.waitUntil(
    async () => (await $$('[data-testid="archive-group-toggle"]').length) > 0,
    {
      timeout: 15_000,
      timeoutMsg: "Archived did not show groups",
    },
  );
  for (const toggle of await $$('[data-testid="archive-group-toggle"]')) {
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  }
}

async function readSidePaneTabIds(): Promise<string[]> {
  return browser.execute(() =>
    Array.from(document.querySelectorAll<HTMLElement>("[data-side-pane-tab-id]")).map(
      (element) => element.dataset.sidePaneTabId ?? "",
    ),
  );
}

async function openLauncherItem(itemId: string): Promise<void> {
  const before = (await readSidePaneTabIds()).length;
  await browser.waitUntil(
    () =>
      browser.execute(() => {
        const trigger = document.querySelector<HTMLElement>("[data-side-pane-add-trigger]");
        if (!trigger) return false;
        trigger.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            cancelable: true,
            button: 0,
            pointerId: 1,
            pointerType: "mouse",
          }),
        );
        trigger.click();
        return true;
      }),
    { timeout: 10_000, timeoutMsg: "Could not find the new-tab entry" },
  );
  await browser.waitUntil(
    () =>
      browser.execute((id) => {
        const item = document.querySelector<HTMLElement>(
          `[data-state="active"] [data-side-pane-open-tab-item="${id}"]`,
        );
        if (!item) return false;
        item.click();
        return true;
      }, itemId),
    { timeout: 10_000, timeoutMsg: `New-tab menu does not contain ${itemId}` },
  );
  await browser.waitUntil(async () => (await readSidePaneTabIds()).length > before, {
    timeout: 15_000,
    timeoutMsg: `${itemId} tab did not open`,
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
    { timeout: 30_000, timeoutMsg },
  );
}

function createFixtureServer(): Server {
  return createServer((_request, response) => {
    response.setHeader("content-type", "text/html; charset=utf-8");
    response.end(
      "<!doctype html><html><head><title>Auto archived task tab</title></head><body>ready</body></html>",
    );
  });
}

async function listen(server: Server): Promise<string> {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  const address = server.address() as AddressInfo | null;
  if (!address) throw new Error("fixture server did not bind a port");
  return `http://127.0.0.1:${address.port}`;
}

async function closeServer(server: Server | null): Promise<void> {
  if (!server?.listening) return;
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}
