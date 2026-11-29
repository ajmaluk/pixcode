import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright-core";
import { openMobilePairingPage, seedMobileFixtureLogin } from "#e2e/helpers/mobile-pairing";
import { obtainUnreadPairingUrl, showMobileTaskHome } from "#e2e/helpers/web-remote-unread";
import { writeFile } from "node:fs/promises";
import { ServiceChannels } from "@pixcode/shared";
import type { VirtualProject } from "@pixcode/services";
import { callHandoffHost, installHandoffRpcProbe } from "#e2e/helpers/remote-project-handoff-probe";
import {
  TID_TASK_ITEM,
  TID_V4_COMPOSER_INPUT,
  TID_WORKSPACE_TITLE,
  testId,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  setInputValueByTestIdDom,
} from "#e2e/helpers/desktop-app";
import { restartIntoWorkspacePreservingProfile } from "#e2e/helpers/model-provider-restart";
import {
  clickFirstV4Fork,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4Fork,
  waitForV4MentionOptionPrefix,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const CASE_TIMEOUT_MS = 300_000;
const PARENT_MARKER = "E2E_FORK_COLD_START_PROJECT_ROW";
const PARENT_REPLY = "FORK_COLD_START_PROJECT_ROW_OK";
// Use case-local header responses; emptying/backfilling of renamed inputs introduces preemption race conditions unrelated to forking.
const PARENT_TITLE = "Fork Cold Start E2E";
const CHILD_TITLE = `${PARENT_TITLE}(2)`;

describe("TSL19/TSL28/TSL41: fork child Project row and cold start membership", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("After the fork, you can click the Project row to display it without restarting. After restarting, you can still find the child from the session directory.", async function () {
    this.timeout(CASE_TIMEOUT_MS);

    await prepareV4ConversationE2E();
    await sendV4Prompt(`${PARENT_MARKER}: Reply with exactly "${PARENT_REPLY}" and no other text.`);
    await waitForV4TimelineContaining(PARENT_REPLY, 60_000);
    const parent = await waitForV4Pane(
      (snapshot) =>
        !snapshot.canStop && Boolean(snapshot.sessionId && snapshot.sessionId !== "draft"),
      "TSL19 parent did not complete and bind a session",
      60_000,
    );
    const parentId = requireSessionId(parent.sessionId, "parent");
    await waitForPersistedProjectTask(parentId);
    await waitForTitle(parentId, PARENT_TITLE);
    await installHandoffRpcProbe();
    const parentProject = await callHandoffHost<VirtualProject>(
      ServiceChannels.Project,
      "saveProject",
      [{ name: "Fork parent A", roots: [DEFAULT_WORKSPACE], primaryRoot: DEFAULT_WORKSPACE }],
    );
    const parentProjectId = parentProject.id;
    await callHandoffHost(ServiceChannels.Project, "moveTask", [
      { task: { workspacePath: DEFAULT_WORKSPACE, taskId: parentId }, projectId: parentProjectId },
    ]);
    expect(readTaskOwnership(parentId)?.project_id).toBe(parentProjectId);
    const otherProject = await callHandoffHost<VirtualProject>(
      ServiceChannels.Project,
      "saveProject",
      [
        {
          name: "Fork shared root B",
          roots: [DEFAULT_WORKSPACE],
          primaryRoot: DEFAULT_WORKSPACE,
        },
      ],
    );
    expect(otherProject.id).not.toBe(parentProjectId);

    await waitForV4Fork();
    expect(await clickFirstV4Fork()).toBe(true);
    const child = await waitForV4Pane(
      (snapshot) =>
        Boolean(
          snapshot.sessionId && snapshot.sessionId !== "draft" && snapshot.sessionId !== parentId,
        ),
      "TSL19 did not switch to the child after fork",
      60_000,
    );
    const childId = requireSessionId(child.sessionId, "child");
    await waitForTitle(childId, CHILD_TITLE);
    expect(readCliSession(childId)).toEqual({
      parentId,
      taskType: "fork",
    });

    // Bug root cause: conversation hydration of fork child will restore pane, but the old gateway
    // The non-draft summary after hydration is not published to sessions-index. So the current pane is normal,
    // The task-index syncer never receives the child, and the Project can only make up the task row after restarting back to the source.
    // Here you must first prove that both the persistent row and the unique DOM row have appeared in a window that does not restart or renew.
    await waitForPersistedProjectTask(childId);
    // The original assertion only checks if there are rows in the workspace, and if it searches the DOM on the entire page, it will mistake the uncategorized project for the parent project.
    await assertProjectOwnership(childId, parentProjectId, otherProject.id, "after-fork");
    await waitForSingleProjectRow(
      childId,
      "TSL28 after fork child hydration the tasks index was persisted, but the project has no unique child row",
    );

    // E01 Title: Continuous forks only increment the last number of the parent title, and cannot superimpose prefixes or check the number of existing brothers.
    await waitForV4Fork();
    expect(await clickFirstV4Fork()).toBe(true);
    const grandchild = await waitForV4Pane(
      (snapshot) =>
        Boolean(
          snapshot.sessionId && snapshot.sessionId !== "draft" && snapshot.sessionId !== childId,
        ),
      "Consecutive forks did not switch to the new child",
      60_000,
    );
    await waitForTitle(requireSessionId(grandchild.sessionId, "grandchild"), `${PARENT_TITLE}(3)`);

    // Leave active child first, then come back from Project row to exclude active pane/optimistic overlay
    // Temporarily retain the false green caused by the same row.
    await selectV4TaskById(parentId);
    await assertProjectOwnership(childId, parentProjectId, otherProject.id, "after-leave");
    await waitForSingleProjectRow(
      childId,
      "TSL28 the project child row disappeared or duplicated after leaving the active child",
    );
    await selectV4TaskById(childId);
    await waitForV4TimelineContaining(PARENT_REPLY, 30_000);

    // Bug root cause: The old cold start query uses parent_id is null instead of task type membership.
    // First switch back to the unsent draft to avoid the app restarting and automatically resume the current child and then cover up the missing cold seeds.
    await startNewV4Draft();
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId === "draft",
      "TSL19 did not switch back to draft before restart",
      30_000,
    );
    await restartIntoWorkspacePreservingProfile();
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId === "draft",
      "TSL19 cold start incorrectly restored the fork child",
      60_000,
    );

    // Mention directory directly reads sessions-index; see the exact session id before clicking child.
    // Prove that parented fork comes from cold start membership, rather than replenishing memory after select and resume on demand.
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "#", {
      timeout: 15_000,
      timeoutMsg: "TSL19 composer is not editable after cold start",
    });
    expect(await waitForV4MentionOptionPrefix(`session:${childId}`, 30_000)).toBe(
      `session:${childId}`,
    );
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "");
    await assertProjectOwnership(childId, parentProjectId, otherProject.id, "after-restart");

    // After the first inheritance, the user has the final say on the move, and repeated restoration cannot bring back the parent project.
    await installHandoffRpcProbe();
    await callHandoffHost(ServiceChannels.Project, "moveTask", [
      {
        task: { workspacePath: DEFAULT_WORKSPACE, taskId: childId },
        projectId: otherProject.id,
      },
    ]);
    await selectV4TaskById(childId);
    await waitForV4TimelineContaining(PARENT_REPLY, 30_000);
    await assertProjectOwnership(childId, otherProject.id, parentProjectId, "after-move-resume");
    await waitForTitle(childId, CHILD_TITLE);
    await verifyMobileFork(parentId, parentProjectId, otherProject.id);
  });
});

async function waitForTitle(taskId: string, title: string) {
  let observed: unknown;
  try {
    await browser.waitUntil(
      async () => {
        const actual = await browser.execute(
          (headerId, rowId) => {
            const header = document.querySelector<HTMLElement>(`[data-testid="${headerId}"]`);
            const row = document.querySelector<HTMLElement>(`[data-testid="${rowId}"]`);
            return { headerTitle: header?.getAttribute("title"), rowText: row?.innerText };
          },
          TID_WORKSPACE_TITLE,
          testId(TID_TASK_ITEM, taskId),
        );
        observed = actual;
        return actual.headerTitle === title && Boolean(actual.rowText?.includes(title));
      },
      { timeout: 30_000, timeoutMsg: `Fork title was not synced to the header/sidebar: ${title}` },
    );
  } finally {
    await writeFile(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, `fork-title-${taskId}.json`),
      JSON.stringify({ taskId, expected: title, observed }, null, 2),
    );
    await browser.saveScreenshot(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, `fork-title-${taskId}.png`),
    );
  }
}

function readTaskOwnership(taskId: string) {
  const database = new DatabaseSync(join(homedir(), ".pixcode", "v2", "tasks-index.sqlite"), {
    readOnly: true,
  });
  try {
    return database
      .prepare(
        "SELECT project_id,host_id,workspace_key,forked_from_task_id FROM tasks WHERE workspace_key=? AND task_id=?",
      )
      .get(DEFAULT_WORKSPACE, taskId) as
      | {
          project_id: string | null;
          host_id: string;
          workspace_key: string;
          forked_from_task_id: string | null;
        }
      | undefined;
  } finally {
    database.close();
  }
}

async function assertProjectOwnership(
  taskId: string,
  expectedProjectId: string,
  otherProjectId: string,
  stage: string,
) {
  const ownership = readTaskOwnership(taskId);
  await writeFile(
    join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, `fork-ownership-${stage}.json`),
    JSON.stringify({ taskId, expectedProjectId, otherProjectId, ownership }, null, 2),
  );
  expect(ownership?.project_id).toBe(expectedProjectId);
  for (const projectId of [expectedProjectId, otherProjectId]) {
    const toggle = $(`[data-project-id="${projectId}"] [data-testid="virtual-project-toggle"]`);
    await toggle.waitForExist({ timeout: 30_000 });
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  }
  await browser.waitUntil(
    () =>
      browser.execute(
        (taskTestId, expected, other) => {
          const selector = `[data-testid="${taskTestId}"]`;
          return (
            document.querySelectorAll(`[data-project-id="${expected}"] ${selector}`).length === 1 &&
            document.querySelectorAll(`[data-project-id="${other}"] ${selector}`).length === 0 &&
            document.querySelectorAll(`[data-testid="conversation-section"] ${selector}`).length ===
              0
          );
        },
        testId(TID_TASK_ITEM, taskId),
        expectedProjectId,
        otherProjectId,
      ),
    {
      timeout: 30_000,
      timeoutMsg: `TSL41 ${stage}: fork row is not in the expected project or appears duplicated in another area`,
    },
  );
  await browser.saveScreenshot(
    join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, `fork-ownership-${stage}.png`),
  );
}

async function waitForPersistedProjectTask(taskId: string): Promise<void> {
  await browser.waitUntil(
    () => readWorkspaceTaskIds().filter((candidate) => candidate === taskId).length === 1,
    {
      timeout: 30_000,
      timeoutMsg: `TSL28 fork child did not write a unique tasks-index row: ${taskId}`,
    },
  );
}

async function waitForSingleProjectRow(taskId: string, timeoutMsg: string): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute(
        (taskItemTestId) =>
          document.querySelectorAll(`[data-testid="${taskItemTestId}"]`).length === 1,
        testId(TID_TASK_ITEM, taskId),
      ),
    {
      timeout: 30_000,
      timeoutMsg,
    },
  );
}

function readWorkspaceTaskIds(): string[] {
  // Node's current built-in SQLite only provides DatabaseSync; E2E polling immediately closes the read-only handle every time.
  const database = new DatabaseSync(join(homedir(), ".pixcode", "v2", "tasks-index.sqlite"), {
    readOnly: true,
  });
  try {
    const rows = database
      .prepare("select task_id from tasks where workspace_key = ? and deleted = 0 order by task_id")
      .all(DEFAULT_WORKSPACE) as Array<{ task_id: string }>;
    return rows.map((row) => row.task_id);
  } finally {
    database.close();
  }
}

function requireSessionId(value: string | null, label: string): string {
  if (!value || value === "draft") {
    throw new Error(`TSL19 is missing the ${label} sessionId: ${String(value)}`);
  }
  return value;
}

function readCliSession(sessionId: string): {
  parentId: string | null;
  taskType: string | null;
} | null {
  // Node's current built-in SQLite only provides DatabaseSync; E2E only reads once and closes the handle immediately.
  const database = new DatabaseSync(join(homedir(), ".pixcode", "cli", "db", "db.sqlite"), {
    readOnly: true,
  });
  try {
    const row = database
      .prepare("select parent_id, task_type from session where id = ?")
      .get(sessionId) as { parent_id: string | null; task_type: string | null } | undefined;
    return row ? { parentId: row.parent_id, taskType: row.task_type } : null;
  } finally {
    database.close();
  }
}

async function verifyMobileFork(parentId: string, projectId: string, otherProjectId: string) {
  const pairingUrl = await obtainUnreadPairingUrl(
    new URL(process.env.PIXCODE_WEB_REMOTE_CONTROL_URL!).origin,
  );
  const webBrowser = await chromium.launch({
    executablePath: process.env.PIXCODE_E2E_MOBILE_BROWSER_EXECUTABLE,
    headless: true,
    args: ["--no-sandbox"],
  });
  try {
    const context = await webBrowser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: "zh-CN",
    });
    await seedMobileFixtureLogin(context);
    const page = await context.newPage();
    const projectSelector = `[data-project-id="${projectId}"]`;
    await openMobilePairingPage(page, pairingUrl, {
      artifactDir: process.env.PIXCODE_E2E_ARTIFACT_DIR!,
      caseMarker: "TSL41",
      phase: "fork",
      readySelector: projectSelector,
    });
    const toggle = page.locator(projectSelector).getByTestId("virtual-project-toggle");
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.tap();
    await page.locator(projectSelector).getByTestId(testId(TID_TASK_ITEM, parentId)).tap();
    await page.locator(`[data-session-id="${parentId}"]`).waitFor();
    await page.locator('[data-testid^="v4-fork-"]').first().tap();
    await page.waitForFunction((parentId) => {
      const id = document.querySelector("[data-session-id]")?.getAttribute("data-session-id");
      return id && id !== "draft" && id !== parentId;
    }, parentId);
    const childId = (await page.locator("[data-session-id]").getAttribute("data-session-id"))!;
    expect(readCliSession(childId)?.parentId).toBe(parentId);
    // E01 Title: If the mobile phone forks the same parent task again, it is still (2), and the existing desktop fork does not participate in the count.
    await page.waitForFunction(
      ({ headerId, title }) =>
        document.querySelector(`[data-testid="${headerId}"]`)?.getAttribute("title") === title,
      { headerId: TID_WORKSPACE_TITLE, title: CHILD_TITLE },
    );
    await waitForPersistedProjectTask(childId);
    expect(readTaskOwnership(childId)?.project_id).toBe(projectId);
    await showMobileTaskHome(page);
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.tap();
    await page.locator(projectSelector).getByTestId(testId(TID_TASK_ITEM, childId)).waitFor();
    await page.waitForFunction(
      ({ rowId, title }) =>
        document.querySelector<HTMLElement>(`[data-testid="${rowId}"]`)?.innerText.includes(title),
      { rowId: testId(TID_TASK_ITEM, childId), title: CHILD_TITLE },
    );
    expect(
      await page
        .locator(`[data-project-id="${otherProjectId}"]`)
        .getByTestId(testId(TID_TASK_ITEM, childId))
        .count(),
    ).toBe(0);
    expect(
      await page
        .locator('[data-testid="conversation-section"]')
        .getByTestId(testId(TID_TASK_ITEM, childId))
        .count(),
    ).toBe(0);
    await page.screenshot({
      path: join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "fork-ownership-mobile.png"),
      fullPage: true,
    });
    await writeFile(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "fork-ownership-mobile.json"),
      JSON.stringify(
        { parentId, childId, projectId, ownership: readTaskOwnership(childId) },
        null,
        2,
      ),
    );
  } finally {
    await webBrowser.close();
  }
}
