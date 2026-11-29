import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import {
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_TASK_ITEM,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom, waitForWorkspaceApp } from "#e2e/helpers/desktop-app";
import {
  getUpstreamRequestRecordCount,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import { sel } from "#e2e/helpers/selectors";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  prepareSSHLifecycle,
  SSH_LIFECYCLE_TURN_TIMEOUT_MS,
  type SSHLifecycleProvider,
  type SSHLifecycleTask,
} from "#e2e/helpers/ssh-remote-lifecycle";
import { waitForRemoteTab } from "#e2e/helpers/ssh-remote-p0";
import {
  selectV4TaskById,
  sendV4PromptAndWaitAccepted,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
} from "#e2e/helpers/v4-conversation";
import { projectSectionSelector } from "#e2e/helpers/project-sidebar";

const CASE_MARKER = "E2E_SSH_P0_SETTINGS_OVERLAY_SIDEBAR";

interface SidebarRowIndicator {
  exists: boolean;
  inWorkspace: boolean;
  running: boolean;
  error: boolean;
}

/** Read the leading indicator of the task row in the "Project" view of the sidebar: running = spinning (sessions-index phase running/prewarming). */
function readSidebarRowIndicator(task: SSHLifecycleTask): Promise<SidebarRowIndicator> {
  return browser.execute(
    (taskTestId, workspaceTestId) => {
      const taskRow = document.querySelector<HTMLElement>(taskTestId);
      const workspaceRow = document.querySelector<HTMLElement>(workspaceTestId);
      return {
        exists: Boolean(taskRow),
        inWorkspace: Boolean(taskRow && workspaceRow?.contains(taskRow)),
        running: Boolean(taskRow?.querySelector(".animate-spin")),
        error: Boolean(taskRow?.querySelector('[data-error-indicator="true"]')),
      };
    },
    // querySelector receives a CSS selector; the bare test id will be treated as the tag name and the task will never be found.
    sel(testId(TID_TASK_ITEM, task.taskId)),
    projectSectionSelector(task.workspacePath),
  );
}

async function waitForSidebarRowRunning(task: SSHLifecycleTask, running: boolean): Promise<void> {
  let latest: SidebarRowIndicator | null = null;
  try {
    await browser.waitUntil(
      async () => {
        latest = await readSidebarRowIndicator(task);
        return latest.exists && latest.inWorkspace && !latest.error && latest.running === running;
      },
      {
        timeout: 30_000,
        interval: 100,
        timeoutMsg: `${CASE_MARKER}: Sidebar task row running expected ${String(running)}`,
      },
    );
  } catch (cause) {
    throw new Error(
      `${CASE_MARKER}: Sidebar task row running expected ${String(running)}, actual ${JSON.stringify(latest)}`,
      { cause },
    );
  }
}

async function openAndCloseSettingsPage(task: SSHLifecycleTask): Promise<void> {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
    timeout: 15_000,
    timeoutMsg: `${CASE_MARKER}: Could not find the settings page entry`,
  });
  await $(sel(TID_SETTINGS_PAGE)).waitForDisplayed({ timeout: 15_000 });
  await waitForSidebarRowRunning(task, true);
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
    timeout: 15_000,
    timeoutMsg: `${CASE_MARKER}: Settings page has no back entry`,
  });
  await waitForWorkspaceApp(task.workspacePath, 30_000);
}

describe(`${CASE_MARKER}: opening Settings must not detach the remote sidebar sessions-index`, () => {
  let provider: SSHLifecycleProvider | null = null;

  after(async () => {
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  // Bug root cause (2026-09-04 user feedback): Root loses the remoteSessionId when the Settings tab overwrites the remote workspace.
  // Complete the notification hook and use the __base__ key to create another sessions-index subscription. The CLI is the same as connection/topic and only retains the latest subscription.
  // Sidebar subscriptions were silently pushed out → Running tasks kept spinning in circles, time stopped at the moment when the settings page was opened, but the chat area was completed.
  it("SSH-P0-TASK-03 After switching the settings page during operation, the sidebar task rows still converge with the completion of the task.", async function () {
    this.timeout(30 * 60_000);
    const prepared = await prepareSSHLifecycle(CASE_MARKER);
    provider = prepared.provider;
    const [workspaceA] = prepared.config.workspacePaths;

    const task = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config: prepared.config,
      label: "A",
      provider,
      workspacePath: workspaceA,
    });
    await waitForSidebarRowRunning(task, false);

    // The continued execution is kept running by the controlled fixture, and is released only after completing the switch setting page and running state assertion.
    await selectV4TaskById(task.taskId, 30_000);
    await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: task.identity,
      expectedPath: task.workspacePath,
      expectedRemoteSessionId: task.remoteSessionId,
    });
    const requestStart = await getUpstreamRequestRecordCount();
    await sendV4PromptAndWaitAccepted(
      `${task.followPrompt}: reply with only ${task.followReply}`,
      task.followPrompt,
      `${CASE_MARKER}: Follow-up was not accepted`,
    );
    await waitForV4ConversationState(
      (snapshot) => snapshot.taskId === task.taskId && snapshot.state === "streaming",
      `${CASE_MARKER}: Follow-up did not enter streaming`,
      SSH_LIFECYCLE_TURN_TIMEOUT_MS,
    );
    // The sidebar must first prove that it is tracking the real-time phase (running circles), otherwise the subsequent convergence assertion is meaningless.
    await waitForSidebarRowRunning(task, true);

    await openAndCloseSettingsPage(task);
    await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: task.identity,
      expectedPath: task.workspacePath,
      expectedRemoteSessionId: task.remoteSessionId,
    });

    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [task.followPrompt] },
      `${CASE_MARKER}: Follow-up did not reach the provider`,
      SSH_LIFECYCLE_TURN_TIMEOUT_MS,
      { afterIndex: requestStart - 1 },
    );
    await waitForV4ConversationState(
      (snapshot) => snapshot.taskId === task.taskId && snapshot.state === "streaming",
      `${CASE_MARKER}: Task finished before the settings page closed, so subscription recovery during the run was not covered`,
      15_000,
    );
    await waitForSidebarRowRunning(task, true);
    await releaseControlledReplay("ssh-settings-overlay-a-follow");
    await waitForV4AssistantMessageContaining(task.followReply, SSH_LIFECYCLE_TURN_TIMEOUT_MS);
    await waitForV4ConversationState(
      (snapshot) =>
        snapshot.taskId === task.taskId && snapshot.state === "idle" && snapshot.queueCount === 0,
      `${CASE_MARKER}: Follow-up did not return to idle`,
      SSH_LIFECYCLE_TURN_TIMEOUT_MS,
    );

    // Before the repair: The sidebar subscription has been removed from the top of the settings page, and you will see the circle here until it times out; after the repair, it is synchronized with the chat area.
    await waitForSidebarRowRunning(task, false);
  });
});
