import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { encodeCustomModelValue, resolveWorkspaceKey } from "@pixcode/shared";
import {
  TID_AUTOMATION_CREATE_MANUALLY,
  TID_AUTOMATION_CREATE_MENU,
  TID_AUTOMATION_FORM_PROMPT,
  TID_AUTOMATION_FORM_SUBMIT,
  TID_AUTOMATION_FORM_TITLE,
  TID_AUTOMATION_FREQUENCY_OPTION,
  TID_AUTOMATION_SCHEDULE_ADD,
  TID_AUTOMATIONS_OPEN,
  TID_CONVERSATION_SECTION,
  TID_PROJECT_SECTION,
  TID_TASK_ITEM,
  testId,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_CONVERSATION_WORKSPACE,
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  clickTestIdByWebDriver,
  setInputValueByTestIdDom,
  waitForDefaultWorkspaceReady,
} from "#e2e/helpers/desktop-app";
import {
  prepareV4ConversationE2E,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";
import { reloadElectronSessionSafely } from "#e2e/helpers/e2e-electron-reload";
import { UPSTREAM_MODEL, UPSTREAM_PROVIDER_ID } from "#e2e/helpers/upstream-provider";
import { getUpstreamRequestEvidence } from "#e2e/helpers/conversation-session-network";

const CASE_TIMEOUT_MS = 150_000;
const AUTOMATION_TITLE = "AUTOMATION_UNREAD_CLEAR_TASK";
const RUN_PROMPT = "E2E_AUTOMATION_UNREAD_CLEAR please report scheduled task completion";
const FINAL_TOKEN = "automation-unread-clear-done";

interface TaskIndexState {
  automationId: string | null;
  taskId: string;
  unreadAt: number | null;
  workspacePath: string;
}

interface AutomationIndexState {
  automationId: string;
  workspacePath: string;
}

describe("TSL38: After the background execution of the scheduled task is completed, click Clear Unread", () => {
  afterEach(async function () {
    if (this.currentTest?.state !== "failed") return;
    const database = new DatabaseSync(join(homedir(), ".pixcode", "v2", "tasks-index.sqlite"));
    try {
      console.info("[Todo88 legacy automation]", {
        definitions: database
          .prepare(
            "select automation_id, model_selection, enabled, lifecycle_status, next_run_at, dispatch_status, last_error, retry_at from automations where title = ?",
          )
          .all(AUTOMATION_TITLE),
        tasks: database
          .prepare(
            "select task_id, cron_automation_id, unread_at, workspace_path, deleted, meta_json from tasks",
          )
          .all(),
        runs: database
          .prepare(
            "select run_id, session_id, model_selection, dispatch_status, error from automation_runs",
          )
          .all(),
      });
      console.info("[Todo88 automation UI]", await browser.execute(() => document.body.innerText));
    } finally {
      database.close();
    }
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("After the scheduler execution of the task space is completed, click the blue dot to clear the unread status of the UI and tasks-index", async function () {
    this.timeout(CASE_TIMEOUT_MS);

    await prepareV4ConversationE2E({ resetDraftBeforeProvider: true });
    const automationId = await createScheduledAutomationAndMakeDue();
    const taskId = await waitForScheduledBackgroundUnread(automationId);
    assertMigratedAutomationSelection(automationId);
    const requests = await getUpstreamRequestEvidence({ lastUserMessageIncludes: [RUN_PROMPT] });
    expect(
      requests.some(
        (request) => request.fixtureId === "upstream-conversation-automation-run-unread-clear-main",
      ),
    ).toBe(true);
    expect(requests.at(-1)?.requestJson).toMatchObject({
      model: UPSTREAM_MODEL,
      output_config: { effort: "high" },
    });

    // Reproduction goal: Stay on the Automations route, wait for the scheduler to be dispatched, and click the blue dot session directly.
    await openUnreadTaskAndWaitUntilRead(taskId, "scheduler");
    // Running records can locate the real session, but they cannot replace the automated attribution that should be retained for the task itself.
    expect(readTaskIndexState(taskId)?.automationId).toBe(automationId);
  });
});

async function waitForScheduledBackgroundUnread(automationId: string): Promise<string> {
  await browser.waitUntil(() => Boolean(readLatestUnreadTaskIndexState(automationId)), {
    timeout: 35_000,
    timeoutMsg:
      "After the scheduler scheduled task run completed, no run session with unread_at was created",
  });
  const state = readLatestUnreadTaskIndexState(automationId);
  if (!state) {
    throw new Error("Missing run session after the scheduler scheduled task run completed");
  }
  if (state.workspacePath !== DEFAULT_CONVERSATION_WORKSPACE) {
    throw new Error(
      `Scheduled task run session was placed in the wrong project space: expected=${DEFAULT_CONVERSATION_WORKSPACE}; actual=${state.workspacePath}`,
    );
  }
  await waitForTaskUnreadIndicator(
    state.taskId,
    true,
    "After the scheduler scheduled task run completed, the Tasks section did not show a blue dot",
  );
  await assertTaskOnlyInConversationSection(state.taskId);
  return state.taskId;
}

async function openUnreadTaskAndWaitUntilRead(taskId: string, runLabel: string): Promise<void> {
  const unreadIndicator = await browser.$(
    `[data-testid="${TID_CONVERSATION_SECTION}"] [data-testid="${testId(TID_TASK_ITEM, taskId)}"] [data-unread-indicator="true"]`,
  );
  await unreadIndicator.waitForClickable({
    timeout: 15_000,
    timeoutMsg: runLabel + " scheduled task run session blue dot is not clickable",
  });
  await unreadIndicator.click();
  await waitForV4TimelineContaining(FINAL_TOKEN, 30_000);
  await waitForTaskUnreadIndicator(
    taskId,
    false,
    runLabel + " blue dot did not disappear after clicking the scheduled task run session",
  );
  await waitForTaskIndexState(
    taskId,
    (state) => state?.unreadAt === null,
    runLabel + " tasks-index unread_at was still set after clicking the scheduled task run session",
  );
}

async function createScheduledAutomationAndMakeDue(): Promise<string> {
  await clickTestIdByDom(TID_AUTOMATIONS_OPEN, {
    timeoutMsg: "Automations entry did not appear in the sidebar",
  });
  await clickTestIdByWebDriver(TID_AUTOMATION_CREATE_MENU);
  await clickTestIdByDom(TID_AUTOMATION_CREATE_MANUALLY, {
    timeoutMsg: "Scheduled task has no manual create entry",
  });
  await setInputValueByTestIdDom(TID_AUTOMATION_FORM_TITLE, AUTOMATION_TITLE);
  await setInputValueByTestIdDom(TID_AUTOMATION_FORM_PROMPT, RUN_PROMPT);
  await clickTestIdByWebDriver(TID_AUTOMATION_SCHEDULE_ADD, {
    timeoutMsg: "Scheduled task create page has no add-schedule entry",
  });
  await clickTestIdByDom(testId(TID_AUTOMATION_FREQUENCY_OPTION, "daily"), {
    timeoutMsg: "Add-schedule menu has no daily option",
  });
  await clickTestIdByDom(TID_AUTOMATION_FORM_SUBMIT, {
    timeoutMsg: "Scheduled task create button is not clickable",
  });
  const automation = await waitForAutomationByTitle(AUTOMATION_TITLE);
  if (automation.workspacePath !== DEFAULT_WORKSPACE) {
    throw new Error(
      `Scheduled task template is not bound to the default project: expected=${DEFAULT_WORKSPACE}; actual=${automation.workspacePath}`,
    );
  }
  // The current creation form only accepts projects; non-project legacy tasks are seeded after complete exit, leaving unread and migrating the original scenes.
  // After restarting, no tasks will be edited or migration functions will be called, and the import will be dispatched by the background for the first time.
  await reloadElectronSessionSafely(browser, {
    afterElectronProcessExit: async () => seedLegacyAutomationSelection(automation.automationId),
  });
  await waitForDefaultWorkspaceReady(30_000);
  await clickTestIdByDom(TID_AUTOMATIONS_OPEN);
  // When starting, the scheduler is ready before the window Host; upon expiration, it will enter the normal no-local-host backoff.
  // This case ignores this backoff and only advances the scheduling time after the Host is ready, without changing the model selection or editing and saving.
  const database = new DatabaseSync(join(homedir(), ".pixcode", "v2", "tasks-index.sqlite"));
  try {
    database
      .prepare("update automations set next_run_at = ? where automation_id = ?")
      .run(Date.now(), automation.automationId);
  } finally {
    database.close();
  }
  return automation.automationId;
}

async function waitForTaskUnreadIndicator(
  taskId: string,
  expected: boolean,
  timeoutMsg: string,
): Promise<void> {
  await browser.waitUntil(
    () =>
      browser
        .execute(
          (conversationSectionTestId, taskItemTestId) =>
            Boolean(
              document
                .querySelector<HTMLElement>('[data-testid="' + conversationSectionTestId + '"]')
                ?.querySelector('[data-testid="' + taskItemTestId + '"]')
                ?.querySelector('[data-unread-indicator="true"]'),
            ),
          TID_CONVERSATION_SECTION,
          testId(TID_TASK_ITEM, taskId),
        )
        .then((visible) => visible === expected),
    { timeout: 15_000, timeoutMsg },
  );
}

async function assertTaskOnlyInConversationSection(taskId: string): Promise<void> {
  const taskItemTestId = testId(TID_TASK_ITEM, taskId);
  const placement = await browser.execute(
    (conversationSectionTestId, projectSectionTestId, itemTestId) => ({
      inConversation: Boolean(
        document
          .querySelector(`[data-testid="${conversationSectionTestId}"]`)
          ?.querySelector(`[data-testid="${itemTestId}"]`),
      ),
      inProject: Boolean(
        document
          .querySelector(`[data-testid="${projectSectionTestId}"]`)
          ?.querySelector(`[data-testid="${itemTestId}"]`),
      ),
    }),
    TID_CONVERSATION_SECTION,
    TID_PROJECT_SECTION,
    taskItemTestId,
  );
  if (!placement.inConversation || placement.inProject) {
    throw new Error(
      `Scheduled task run session did not appear only in the Tasks section: ${JSON.stringify(placement)}`,
    );
  }
}

async function waitForTaskIndexState(
  taskId: string,
  predicate: (state: TaskIndexState | null) => boolean,
  timeoutMsg: string,
): Promise<void> {
  await browser.waitUntil(() => predicate(readTaskIndexState(taskId)), {
    timeout: 15_000,
    timeoutMsg,
  });
}

function readTaskIndexState(taskId: string): TaskIndexState | null {
  const database = new DatabaseSync(join(homedir(), ".pixcode", "v2", "tasks-index.sqlite"));
  try {
    const row = database
      .prepare(
        `select task_id as taskId, cron_automation_id as automationId,
                unread_at as unreadAt, workspace_path as workspacePath
         from tasks where task_id = ?`,
      )
      .get(taskId) as TaskIndexState | undefined;
    return row ?? null;
  } finally {
    database.close();
  }
}

function readLatestUnreadTaskIndexState(automationId: string): TaskIndexState | null {
  const database = new DatabaseSync(join(homedir(), ".pixcode", "v2", "tasks-index.sqlite"));
  try {
    const row = database
      .prepare(
        `select t.task_id as taskId, t.cron_automation_id as automationId,
                t.unread_at as unreadAt, t.workspace_path as workspacePath
         from automation_runs r join tasks t on t.task_id = r.session_id
         where r.automation_id = ? and t.unread_at is not null and t.deleted = 0
         order by r.created_at desc, t.task_id desc
         limit 1`,
      )
      .get(automationId) as TaskIndexState | undefined;
    return row ?? null;
  } finally {
    database.close();
  }
}

async function waitForAutomationByTitle(title: string): Promise<AutomationIndexState> {
  await browser.waitUntil(() => Boolean(readAutomationByTitle(title)), {
    timeout: 15_000,
    timeoutMsg: "Scheduled task was not written to the automations table after saving: " + title,
  });
  const automation = readAutomationByTitle(title);
  if (!automation) {
    throw new Error("Missing automationId after saving the scheduled task");
  }
  return automation;
}

function readAutomationByTitle(title: string): AutomationIndexState | null {
  const database = new DatabaseSync(join(homedir(), ".pixcode", "v2", "tasks-index.sqlite"));
  try {
    const row = database
      .prepare(
        `select automation_id as automationId, workspace_path as workspacePath
         from automations where title = ?`,
      )
      .get(title) as AutomationIndexState | undefined;
    return row ?? null;
  } finally {
    database.close();
  }
}

function seedLegacyAutomationSelection(automationId: string): void {
  const database = new DatabaseSync(join(homedir(), ".pixcode", "v2", "tasks-index.sqlite"));
  try {
    database.exec("PRAGMA busy_timeout = 5000");
    const result = database
      .prepare(
        `update automations set next_run_at = NULL, retry_at = null, running = 0,
           provider = 'pixcode', model = ?, thought_level = 'high', model_selection = NULL,
           workspace_key = ?, workspace_path = ?, workspace_identity = NULL,
           project_id = NULL, additional_directories = NULL
         where automation_id = ?`,
      )
      .run(
        encodeCustomModelValue(UPSTREAM_PROVIDER_ID, UPSTREAM_MODEL),
        resolveWorkspaceKey({ workspacePath: DEFAULT_CONVERSATION_WORKSPACE }),
        DEFAULT_CONVERSATION_WORKSPACE,
        automationId,
      );
    if (result.changes !== 1) {
      throw new Error(
        "Could not advance the scheduled task into the scheduler due window: " + automationId,
      );
    }
    // Reason: The current library has been registered and the selected migration is completed. Only the old fields are written and will not be imported again.
    // The fixture will restore this migration to pending application after complete exit; the migration is still performed by the real startup process.
    database
      .prepare("delete from tasks_schema_migration where id = ?")
      .run("0002_provider_selection");
  } finally {
    database.close();
  }
}

function assertMigratedAutomationSelection(automationId: string): void {
  const database = new DatabaseSync(join(homedir(), ".pixcode", "v2", "tasks-index.sqlite"));
  try {
    const row = database
      .prepare(
        "select model, provider, thought_level, model_selection from automations where automation_id = ?",
      )
      .get(automationId)!;
    const expected = {
      providerId: UPSTREAM_PROVIDER_ID,
      modelId: UPSTREAM_MODEL,
      options: { reasoningLevel: "high" },
    };
    expect(JSON.parse(String(row.model_selection))).toEqual(expected);
    expect(row).toMatchObject({
      provider: "pixcode",
      model: encodeCustomModelValue(UPSTREAM_PROVIDER_ID, UPSTREAM_MODEL),
      thought_level: "high",
    });
    const run = database
      .prepare(
        "select model_selection from automation_runs where automation_id = ? order by created_at desc limit 1",
      )
      .get(automationId)!;
    expect(JSON.parse(String(run.model_selection))).toEqual(expected);
  } finally {
    database.close();
  }
}
