import { ensureProjectExpanded } from "#e2e/helpers/project-sidebar";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { TID_TASK_ITEM, testId } from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  getE2EAppDataPaths,
  seedSettings,
  waitForDefaultWorkspaceReady,
} from "#e2e/helpers/desktop-app";
import { restartIntoWorkspace } from "#e2e/helpers/model-provider-restart";
import {
  getV4PaneSnapshot,
  getV4QueueItems,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4ConversationState,
  waitForV4QueueCount,
  waitForV4TimelineContaining,
  waitForLatestV4CommandAck,
} from "#e2e/helpers/v4-conversation";
import {
  waitForUpstreamNetworkCapture,
  waitForUpstreamNetworkRequestStarted,
} from "#e2e/helpers/upstream-capture";

const CASE_TIMEOUT_MS = 180_000;
const SOURCE_MARKER = "E2E_TURN_ERROR_HISTORY_ACTIVITY_SOURCE";
const QUEUED_MARKER = "E2E_TURN_ERROR_HISTORY_ACTIVITY_QUEUED";
const HISTORICAL_AGE_MS = 2 * 24 * 60 * 60 * 1000;

describe("Opening historical tasks after turn error does not refresh the sidebar modification time", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("After cold recovery cleans up the persisted queue, the historical tasks will not become the same as just now.", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    await waitForDefaultWorkspaceReady(30_000);
    await prepareV4ConversationE2E();

    await sendV4Prompt(`${SOURCE_MARKER}: trigger a recoverable provider error.`);
    await waitForUpstreamNetworkRequestStarted(SOURCE_MARKER);
    await sendV4Prompt(`${QUEUED_MARKER}: this accepted queue must be discarded on resume.`);
    await waitForV4QueueCount(1);

    const failedRequest = await waitForUpstreamNetworkCapture(SOURCE_MARKER);
    expect(failedRequest.statusCode).toBe(500);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state !== "streaming" && snapshot.queueCount === 1,
      "Queue was not retained after the turn error",
      30_000,
    );
    expect((await getV4QueueItems())[0]?.text).toContain(QUEUED_MARKER);

    const sessionId = (await getV4PaneSnapshot()).sessionId;
    if (!sessionId || sessionId === "draft") {
      throw new Error(`Regression case is missing a formal sessionId: ${String(sessionId)}`);
    }
    await waitForTaskRow(sessionId);
    await waitForAdmittedQueueInput(sessionId);
    await startNewV4Draft();

    // Change the time after the process exits to avoid late writeback of the old Host/Agent from overwriting regression samples.
    await restartIntoWorkspace({
      afterElectronProcessExit: async () => {
        agePersistedTask(sessionId);
        await seedSettings({ pixcodeInteractionBehavior: "guide" });
      },
    });
    await ensureProjectExpanded(DEFAULT_WORKSPACE);
    await waitForTaskRow(sessionId);
    await movePointerAwayFromTask(sessionId);
    // The Chinese alternative below matches the zh-CN locale resource.
    expect(await readTaskRowText(sessionId)).toMatch(/\d+(天|d)/);
    // Only observe the configuration ACK after this click to avoid starting the synchronization of the draft and allowing the assertion to pass early.
    await browser.execute(() => {
      (window as Window & { __pixcodeV4CommandAcksE2E?: unknown[] }).__pixcodeV4CommandAcksE2E = [];
    });
    await selectV4TaskById(sessionId);
    await waitForV4TimelineContaining(SOURCE_MARKER, 60_000);
    await waitForV4ConversationState(
      (snapshot) => snapshot.sessionId === sessionId && snapshot.queueCount === 0,
      "Persisted queue was not cleared after cold restore",
      60_000,
    );
    // Reason for fix: The first setFollowupMode during runtime initialization after cold recovery will be rejected by guard.runtimeInitializing.
    // After it is ready, the followupMode synchronization effect of the UI is resent according to the new revision (SessionPane.tsx followupModeSyncKeyRef).
    // So you have to wait for the accepted one instead of asserting after reading the first ACK.
    await waitForLatestV4CommandAck("setFollowupMode", 30_000, "accepted");

    await movePointerAwayFromTask(sessionId);
    const rowText = await readTaskRowText(sessionId);
    // Neither recovery nor append mode configuration events can refresh the activity time; check again after ACK is configured to overwrite the automatic synchronization path.
    expect(rowText).not.toMatch(/刚刚|\bnow\b/);
    expect(rowText).toMatch(/\d+(天|d)/);
  });
});

async function waitForTaskRow(sessionId: string) {
  await browser.waitUntil(
    () =>
      browser.execute(
        (taskTestId) => Boolean(document.querySelector(`[data-testid="${taskTestId}"]`)),
        testId(TID_TASK_ITEM, sessionId),
      ),
    { timeout: 30_000, timeoutMsg: `Task row did not appear in the sidebar: ${sessionId}` },
  );
}

async function readTaskRowText(sessionId: string): Promise<string> {
  return browser.execute(
    (taskTestId) =>
      document.querySelector<HTMLElement>(`[data-testid="${taskTestId}"]`)?.innerText ?? "",
    testId(TID_TASK_ITEM, sessionId),
  );
}

async function movePointerAwayFromTask(sessionId: string) {
  await browser.execute(
    (taskTestId) => {
      const row = document.querySelector<HTMLElement>(`[data-testid="${taskTestId}"]`);
      row?.dispatchEvent(new MouseEvent("mouseleave", { bubbles: false }));
      row?.blur();
    },
    testId(TID_TASK_ITEM, sessionId),
  );
}

async function waitForAdmittedQueueInput(sessionId: string) {
  await browser.waitUntil(() => readQueueInputStatus(sessionId) === "admitted", {
    timeout: 30_000,
    timeoutMsg: "Queued input after the error was not persisted as admitted",
  });
}

function readQueueInputStatus(sessionId: string): string | null {
  const { storageRoot } = getE2EAppDataPaths();
  const database = new DatabaseSync(join(storageRoot, "cli", "db", "db.sqlite"), {
    readOnly: true,
  });
  try {
    const row = database
      .prepare(
        `select status
           from session_input
          where session_id = ? and payload like ?
          order by admitted_sequence desc
          limit 1`,
      )
      .get(sessionId, `%${QUEUED_MARKER}%`) as { status?: string } | undefined;
    return row?.status ?? null;
  } finally {
    database.close();
  }
}

function agePersistedTask(sessionId: string) {
  const historicalAt = Date.now() - HISTORICAL_AGE_MS;
  const { storageRoot } = getE2EAppDataPaths();
  const sessionDatabase = new DatabaseSync(join(storageRoot, "cli", "db", "db.sqlite"));
  try {
    sessionDatabase
      .prepare("update session set time_updated = ? where id = ?")
      .run(historicalAt, sessionId);
  } finally {
    sessionDatabase.close();
  }

  const taskDatabase = new DatabaseSync(join(storageRoot, "v2", "tasks-index.sqlite"));
  try {
    const row = taskDatabase
      .prepare("select meta_json from tasks where task_id = ?")
      .get(sessionId) as { meta_json?: string } | undefined;
    if (!row?.meta_json) {
      throw new Error(`Missing task index meta_json: ${sessionId}`);
    }
    const meta = JSON.parse(row.meta_json) as Record<string, unknown>;
    taskDatabase
      .prepare(
        "update tasks set cli_updated_at = ?, updated_at = ?, meta_json = ? where task_id = ?",
      )
      .run(
        historicalAt,
        historicalAt,
        JSON.stringify({ ...meta, updatedAt: historicalAt }),
        sessionId,
      );
  } finally {
    taskDatabase.close();
  }
}
