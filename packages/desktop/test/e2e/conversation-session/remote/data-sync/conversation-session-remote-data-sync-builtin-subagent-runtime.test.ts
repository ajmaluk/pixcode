import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import { seedCustomOpenAIChatCompletionsProvider } from "#e2e/helpers/custom-openai-provider-store";
import { refreshSeededOpenAIProvidersThroughSettings } from "#e2e/helpers/custom-openai-provider";
import {
  clearAppData,
  clickTestIdByDom,
  getE2EAppDataPaths,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import {
  execInRemoteContainer,
  readRemoteContainerFile,
  readRemoteDockerContainer,
} from "#e2e/helpers/remote-docker-target";
import {
  getUpstreamRequestEvidence,
  getUpstreamRequestRecordCount,
} from "#e2e/helpers/conversation-session-network";
import { hasAssistantReplyForUserTurn } from "#e2e/helpers/conversation-turn-evidence";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  prepareSSHLifecycle,
  SSH_LIFECYCLE_MODEL_ID,
  SSH_LIFECYCLE_TURN_TIMEOUT_MS,
  type SSHLifecycleProvider,
} from "#e2e/helpers/ssh-remote-lifecycle";
import { prepareSSHConnectionPage } from "#e2e/helpers/ssh-remote-p0";
import {
  approveV4Permission,
  getV4Messages,
  hasV4PermissionDialog,
  sendV4PromptAndWaitAccepted,
  waitForV4ConversationState,
} from "#e2e/helpers/v4-conversation";

// DSYNC-09-05: After pushing the built-in Explore model to overwrite it, the next round of Explore sub-requests for existing tasks at the remote end will use the pushed model.
// (docs/remote/data-sync.md "Sub-agent", ticket 20). Model requests are returned to the local machine for playback via SSH reverse tunnel.
// The model field of the subrequest is the model actually selected by the remote Agent.
const CASE_MARKER = "E2E_DSYNC_09_BUILTIN_RUNTIME";
const ALT_MODEL_ID = "e2e-dsync-09-alt-model";
const REMOTE_STATE_FILE = "/home/dev/.pixcode/v2/agents-state.json";
const EXPLORE_KEY = "built-in:built-in:explore";
// The remote Core's sub-agent listens for 1000ms after the file is stable, reads it, and then merges it for 300ms before releasing the snapshot (docs/subagent-runtime-refresh.md).
const SUBAGENT_PUBLISH_WINDOW_MS = 3_000;

async function readRowStatus(key: string): Promise<string | null> {
  return await browser.execute(
    (rowTestId) =>
      document.querySelector<HTMLElement>(`[data-testid="${rowTestId}"]`)?.dataset.syncStatus ??
      null,
    `remote-sync-row-${key}`,
  );
}

async function waitForRowStatus(key: string, status: string, timeoutMsg: string): Promise<void> {
  await browser.waitUntil(async () => (await readRowStatus(key)) === status, {
    timeout: 60_000,
    timeoutMsg: `${CASE_MARKER}: ${timeoutMsg}`,
  });
}

/** Settings → Data synchronization → Only online device → Open the synchronization pop-up window. */
async function openDataSyncDialog(): Promise<void> {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 30_000 });
  await waitForTestIdByDom(TID_SETTINGS_PAGE, { timeout: 30_000 });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "dataSync"), {
    timeout: 30_000,
    timeoutMsg: `${CASE_MARKER}: Settings page has no data sync section`,
  });
  await waitForTestIdByDom("remote-sync-device-list", {
    timeout: 60_000,
    timeoutMsg: `${CASE_MARKER}: Data sync page has no online devices`,
  });
  await clickTestIdByDom("remote-sync-device-action");
  await waitForTestIdByDom("remote-sync-dialog", { timeout: 30_000 });
}

/** Close the synchronization pop-up window and settings page, and return to the task before opening the settings. */
async function closeDataSyncDialogAndSettings(): Promise<void> {
  // The close button is only in the bottom bar of the overview page.
  await clickTestIdByDom("remote-sync-tab-overview", { timeout: 30_000 });
  await clickTestIdByDom("remote-sync-close", { timeout: 30_000 });
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 30_000 });
  await browser.waitUntil(
    async () => !(await $(`[data-testid="${TID_SETTINGS_PAGE}"]`).isDisplayed()),
    { timeout: 30_000, timeoutMsg: `${CASE_MARKER}: Settings page did not close` },
  );
}

/** Let the model call Explore in the current task and return the model used by this round of Explore sub-requests. */
async function runExplore(key: string): Promise<Array<string | null>> {
  const prompt = `${CASE_MARKER}_RUN_${key}`;
  const done = `DSYNC_09_RUN_${key}_DONE`;
  const start = await getUpstreamRequestRecordCount();
  await sendV4PromptAndWaitAccepted(
    `${prompt}: run Explore with the Agent tool, then reply with only ${done}`,
    prompt,
    `${CASE_MARKER}: ${key} was not accepted`,
  );
  await browser.waitUntil(
    async () => {
      if (await hasV4PermissionDialog()) await approveV4Permission();
      return hasAssistantReplyForUserTurn(await getV4Messages(), prompt, done);
    },
    {
      timeout: SSH_LIFECYCLE_TURN_TIMEOUT_MS,
      timeoutMsg: `${CASE_MARKER}: ${key} produced no final reply`,
    },
  );
  await waitForV4ConversationState(
    (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
    `${CASE_MARKER}: ${key} did not return to idle`,
    SSH_LIFECYCLE_TURN_TIMEOUT_MS,
  );
  const childRequests = await getUpstreamRequestEvidence(
    { lastUserMessageIncludes: [`E2E_EXPLORE_PROBE_${key}`] },
    { afterIndex: start - 1 },
  );
  return childRequests.map(
    (request) => (request.requestJson as { model?: string } | null)?.model ?? null,
  );
}

describe(`${CASE_MARKER}: pushed built-in subagent model overrides take effect remotely`, () => {
  let provider: SSHLifecycleProvider | null = null;

  after(async () => {
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("DSYNC-09-05 After pushing the Explore model to overwrite it, the next round of Explore that already has a task on the remote end uses the pushed model.", async function () {
    this.timeout(30 * 60_000);
    await prepareSSHConnectionPage(CASE_MARKER);
    const prepared = await prepareSSHLifecycle(CASE_MARKER);
    provider = prepared.provider;
    const container = readRemoteDockerContainer(CASE_MARKER);

    // The second local Personal Provider: is delivered to the remote end with Provisioning when connecting, and serves as the target of Explore coverage.
    const alt = await seedCustomOpenAIChatCompletionsProvider({
      baseURL: provider.tunnel.baseURL,
      modelId: ALT_MODEL_ID,
      providerId: `e2e-dsync-09-alt-${Date.now()}`,
      providerName: `DSYNC 09 alt ${Date.now()}`,
    });
    await refreshSeededOpenAIProvidersThroughSettings([alt.name]);

    await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config: prepared.config,
      label: "A",
      provider,
      workspacePath: prepared.config.workspacePaths[0],
    });

    // Before push: There is no coverage on the remote end, and Explore inherits the parent session model.
    await execInRemoteContainer(container, ["rm", "-f", REMOTE_STATE_FILE]);
    await browser.pause(SUBAGENT_PUBLISH_WINDOW_MS);
    expect(await runExplore("BEFORE")).toEqual([SSH_LIFECYCLE_MODEL_ID]);

    // This machine selects the alt model for Explore (the e2e model only has one disabled inference gear) and pushes it through the data synchronization pop-up window.
    const exploreOverride = {
      providerId: alt.id,
      modelId: ALT_MODEL_ID,
      options: { reasoningLevel: "disabled" },
    };
    const localStateDir = join(getE2EAppDataPaths().homeDir, ".pixcode", "v2");
    await mkdir(localStateDir, { recursive: true });
    await writeFile(
      join(localStateDir, "agents-state.json"),
      `${JSON.stringify(
        {
          disabledAgentIds: [],
          builtInModelSelectionOverrides: { Explore: exploreOverride },
          pluginAgentModelSelectionOverrides: {},
        },
        null,
        2,
      )}\n`,
    );
    await openDataSyncDialog();
    await clickTestIdByDom("remote-sync-tab-subagents", { timeout: 60_000 });
    await waitForRowStatus(EXPLORE_KEY, "push", "Explore override did not show as 'Push'");
    await clickTestIdByDom("remote-sync-push", {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Push subagent button is unavailable`,
    });
    await waitForRowStatus(
      EXPLORE_KEY,
      "synced",
      "Explore override did not become 'Synced' after push",
    );
    const pushedAt = Date.now();
    const remoteState = JSON.parse(await readRemoteContainerFile(container, REMOTE_STATE_FILE)) as {
      builtInModelSelectionOverrides?: unknown;
    };
    expect(remoteState.builtInModelSelectionOverrides).toEqual({ Explore: exploreOverride });

    // Return to task A that existed before the push, without reopening the project or restarting the remote agent: the next round of Explore will use the pushed model.
    await closeDataSyncDialogAndSettings();
    await browser.pause(Math.max(0, SUBAGENT_PUBLISH_WINDOW_MS - (Date.now() - pushedAt)));
    expect(await runExplore("AFTER")).toEqual([ALT_MODEL_ID]);
  });
});
