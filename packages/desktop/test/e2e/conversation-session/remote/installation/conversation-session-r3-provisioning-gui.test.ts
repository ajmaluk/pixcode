import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import { selectTaskOrganizeMode } from "#e2e/helpers/workspace-agent-warmup";
import {
  openSSHSourceDirectory,
  waitForSSHDirectoryStep,
  selectSSHRemoteDirectory,
} from "#e2e/helpers/ssh-remote-p0";
import {
  disconnectRemoteSource,
  reconnectRemoteProject,
} from "#e2e/helpers/remote-project-actions";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  parseProvisioningSyncEvents,
  type ProvisioningSyncEvent,
} from "#e2e/helpers/provisioning-sync-evidence";
import { createHeldResponseProxy } from "#e2e/helpers/ssh-held-response-proxy";
import {
  parseRemoteWorkspaceIdentity,
  providerProvisioningResultSchema,
  type AppSettings,
} from "@pixcode/shared";
import {
  TID_CONFIRM_DIALOG_CONFIRM,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  getE2EAppDataPaths,
  clickTestIdByDom,
  clickTestIdByWebDriver,
  readSettings,
} from "#e2e/helpers/desktop-app";
import {
  getUpstreamRequestEvidence,
  getUpstreamRequestRecordCount,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import { createCustomOpenAIChatCompletionsProvider } from "#e2e/helpers/custom-openai-provider";
import {
  selectUpstreamProviderModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  prepareSSHLifecycle,
  readRemoteCoreIdentity,
  readTaskRowInProject,
  sendSSHFollowTurn,
  SSH_LIFECYCLE_MODEL_ID,
  SSH_LIFECYCLE_THOUGHT_LEVEL,
  type SSHLifecycleProvider,
  type SSHLifecycleTask,
} from "#e2e/helpers/ssh-remote-lifecycle";
import {
  getV4ModelConfig,
  selectV4TaskById,
  sendV4PromptAndWaitAccepted,
  waitForV4AssistantMessageContaining,
  waitForV4ComposerSelectionReady,
  waitForV4ConversationState,
} from "#e2e/helpers/v4-conversation";
import {
  readHostProcesses,
  readRemoteTabSnapshot,
  runSSHCommand,
  waitForRemoteTab,
  type SSHConnectionConfig,
} from "#e2e/helpers/ssh-remote-p0";
import { sel } from "#e2e/helpers/selectors";

const CASE_MARKER = "E2E_R3_PROVISIONING_GUI";
// The reply text of fixture r3-provisioning-gui-reconnect-main does not have the E2E_ prefix, which is consistent with the replyMarker convention of the lifecycle helper.
const CASE_REPLY = "R3_PROVISIONING_GUI_REPLY";
// The unknown custom model only inherits the disabled position of Built-in; the product requires explicit selection after mold cutting, and the send button is disabled when not selected.
const B05_THOUGHT_LEVEL = "disabled";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-provisioning-gui",
);
const REMOTE_SYNC_TIMEOUT_MS = 90_000;

async function readRemotePersonalConfig(config: SSHConnectionConfig): Promise<string> {
  const result = await runSSHCommand(config, 'cat "$HOME/.pixcode/v2/provider_config.json"');
  return result.code === 0 ? result.stdout : "";
}

async function waitForRemotePersonalConfig(
  config: SSHConnectionConfig,
  predicate: (text: string) => boolean,
  description: string,
  timeout = REMOTE_SYNC_TIMEOUT_MS,
): Promise<string> {
  let latest = "";
  await browser.waitUntil(
    async () => {
      latest = await readRemotePersonalConfig(config);
      return predicate(latest);
    },
    {
      timeout,
      interval: 1000,
      timeoutMsg: `${CASE_MARKER}: Remote Personal config is not satisfied: ${description}`,
    },
  );
  return latest;
}

async function openModelProviderSettings(): Promise<void> {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
    timeout: 15_000,
    timeoutMsg: "No settings entry",
  });
  await $(sel(TID_SETTINGS_PAGE)).waitForDisplayed({ timeout: 15_000 });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "modelProvider"), {
    timeout: 15_000,
    timeoutMsg: "Settings page has no model provider section",
  });
}

async function deleteProviderThroughSettings(providerName: string): Promise<void> {
  await openModelProviderSettings();
  // Select the provider's navigation item, then click "Delete" in the "More" menu at the head of the card to open the confirmation box and confirm.
  await browser.waitUntil(
    () =>
      browser.execute((name) => {
        const nav = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
          (element) =>
            (element.dataset.testid ?? "").startsWith("model-provider-nav-item") &&
            element.innerText.includes(name),
        );
        if (!nav) return false;
        nav.click();
        return true;
      }, providerName),
    {
      timeout: 15_000,
      timeoutMsg: `${CASE_MARKER}: Settings page has no provider ${providerName}`,
    },
  );
  // Bug root cause: Todo115 (8d16f98136) put the independent trash can button at the head of the card into the "More" drop-down menu.
  // Deleted items are rendered after the menu is expanded. role=menuiitem. The old way of writing is to locate the bottom of the visible trash can <button>.
  // After the revision, only the "Delete" button of the model row will be reached. That path will directly delete the Personal Model without popping up the confirmation. So
  // This use case cannot wait for the confirmation box and deletes the model of the newly created provider. Here with settings-ui-polish
  // Use the same entrance; the Radix menu trigger depends on pointerdown and must use real WebDriver clicks.
  await clickTestIdByWebDriver("model-provider-actions-button", {
    timeout: 15_000,
    timeoutMsg: `${CASE_MARKER}: provider ${providerName} has no More actions menu`,
  });
  const deleteItem = $('[role="menuitem"]:has(svg.lucide-trash-2)');
  await deleteItem.waitForDisplayed({
    timeout: 15_000,
    timeoutMsg: `${CASE_MARKER}: The More menu has no delete item`,
  });
  await deleteItem.click();
  await clickTestIdByDom(TID_CONFIRM_DIALOG_CONFIRM, {
    timeout: 20_000,
    timeoutMsg: `${CASE_MARKER}: No confirmation appeared when deleting the provider`,
  });
  await browser.waitUntil(
    // The prompt after deletion may still contain the Provider name; only the supplier navigation is checked, and remote deletion requires file reconciliation.
    () =>
      browser.execute(
        (name) =>
          !Array.from(
            document.querySelectorAll<HTMLElement>('[data-testid^="model-provider-nav-item"]'),
          ).some((element) => element.innerText.includes(name)),
        providerName,
      ),
    {
      timeout: 20_000,
      timeoutMsg: `${CASE_MARKER}: provider ${providerName} is still on the settings page after deletion`,
    },
  );
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
    timeout: 15_000,
    timeoutMsg: "Settings page did not provide a back action",
  });
}

async function readSyncEvents(directory: string): Promise<ProvisioningSyncEvent[]> {
  const files = (await readdir(directory)).filter((name) => name.endsWith(".log")).sort();
  const contents = await Promise.all(files.map((name) => readFile(join(directory, name), "utf8")));
  return contents.flatMap(parseProvisioningSyncEvents);
}

async function assertManagementAvailableBeforeHold(sourceId: string): Promise<void> {
  const source = (await readSettings()).sourceServers?.find(
    (item) => item.sourceServerId === sourceId,
  );
  if (!source) throw new Error(`${CASE_MARKER}: No saved Source before the fault`);
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 15_000 });
  await $(sel(TID_SETTINGS_PAGE)).waitForDisplayed({ timeout: 15_000 });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "remoteDevices"), { timeout: 15_000 });
  // RDUX-13: Disconnected in the "More" menu of the device row; press sourceServerId to open the menu and confirm that the entry is available.
  const trigger = $(
    `[data-source-server-card="${sourceId}"] [data-device-row-actions] button[aria-haspopup="menu"]`,
  );
  await browser.waitUntil(
    async () => {
      await trigger.click();
      const available = await browser.execute(() =>
        Array.from(document.querySelectorAll<HTMLElement>('[role="menu"] [role="menuitem"]')).some(
          (item) =>
            !item.hasAttribute("data-disabled") &&
            /^(断开|Disconnect)/u.test(item.textContent?.trim() ?? ""),
        ),
      );
      await browser.keys("Escape");
      return available;
    },
    {
      timeout: 30_000,
      interval: 500,
      timeoutMsg: `${CASE_MARKER}: Device management has no disconnect entry even on a healthy link`,
    },
  );
  await mkdir(artifactDir, { recursive: true });
  await browser.saveScreenshot(resolve(artifactDir, "management-before-hold.png"));
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 15_000 });
}

async function readAppliedSyncCount(config: SSHConnectionConfig): Promise<number> {
  const result = await runSSHCommand(
    config,
    'cat "$HOME/.pixcode/v2/runtime/provider/provisioning.json"',
  );
  expect(result.code).toBe(0);
  const journal = JSON.parse(result.stdout) as {
    records?: Array<{ syncId: string; result: unknown }>;
  };
  if (!Array.isArray(journal.records))
    throw new Error(`${CASE_MARKER}: Missing the real Provisioning journal`);
  return journal.records.filter((record) => {
    const value = providerProvisioningResultSchema.parse(record.result);
    expect(value.syncId).toBe(record.syncId);
    return value.status === "applied";
  }).length;
}

async function assertConnectedSyncFailureRecovery(options: {
  config: SSHConnectionConfig;
  desktopTarget: SSHConnectionConfig;
  task: SSHLifecycleTask;
  sibling: { identity: string; workspacePath: string; remoteSessionId: string };
  provider: SSHLifecycleProvider;
  facts: Record<string, unknown>;
}): Promise<void> {
  const { config, desktopTarget, task, sibling, provider, facts } = options;
  const directory = await browser.electron.execute(() => process.env.PIXCODE_E2E_RUNTIME_LOG_DIR);
  if (!directory) throw new Error(`${CASE_MARKER}: Missing the Main log directory for this run`);
  const beforeEvents = await readSyncEvents(directory);
  const keys = [...new Set(beforeEvents.map((event) => event.environmentKey))];
  expect(keys).toHaveLength(1);
  expect(beforeEvents.some((event) => event.kind === "completed")).toBe(true);
  const environmentKey = keys[0]!;
  const readNewEvents = async () =>
    (await readSyncEvents(directory))
      .slice(beforeEvents.length)
      .filter((event) => event.environmentKey === environmentKey);
  const beforeConfig = await readRemotePersonalConfig(config);
  expect(beforeConfig).toContain(provider.name);
  const core = await readRemoteCoreIdentity(config, CASE_MARKER);
  const owner = await runSSHCommand(
    config,
    `test "$(id -u)" -ne 0 && test "$(id -u)" = "$(stat -c %u /proc/${core.pid})"`,
  );
  expect(owner.code).toBe(0);
  const mode = await runSSHCommand(config, 'stat -c %a "$HOME/.pixcode/v2"');
  expect(mode.code).toBe(0);
  const originalMode = mode.stdout.trim();
  expect(originalMode).toMatch(/^[0-7]{3,4}$/u);
  facts.connectedSyncFaultSetup = { originalMode, corePid: core.pid, environmentKey };
  const failedName = `R3 Failed Sync ${Date.now()}`;
  let warningCount = 0;
  try {
    // Only causes real write failures in the Source configuration directory of this case; subdirectories and configuration reads are still available.
    // Modifying the mode of the file itself is not enough to prevent atomic rename of the same directory, so the write permission of the parent directory is controlled.
    const denied = await runSSHCommand(
      config,
      'set -eu; d="$HOME/.pixcode/v2"; test ! -e "$d/.r3-write-denial-probe"; chmod 0555 "$d"; if touch "$d/.r3-write-denial-probe" 2>/dev/null; then rm "$d/.r3-write-denial-probe"; exit 74; fi; printf WRITE_DENIED',
    );
    expect(denied.code).toBe(0);
    expect(denied.stdout.trim()).toBe("WRITE_DENIED");
    facts.connectedSyncWriteDenied = true;
    await browser.execute((name) => {
      const view = window as Window & {
        __r3ProvisioningFeedback?: { observer: MutationObserver; states: string[] };
      };
      const states: string[] = [];
      const capture = () => {
        for (const element of document.querySelectorAll<HTMLElement>(
          "[data-provider-detail-feedback-state]",
        )) {
          if (!element.textContent?.includes(name)) continue;
          const state = element.dataset.providerDetailFeedbackState;
          if (state && !states.includes(state)) states.push(state);
        }
      };
      const observer = new MutationObserver(capture);
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["data-provider-detail-feedback-state"],
        characterData: true,
      });
      view.__r3ProvisioningFeedback = { observer, states };
      capture();
    }, failedName);
    const failedProvider = await createCustomOpenAIChatCompletionsProvider({
      baseURL: provider.tunnel.baseURL,
      modelId: "r3-failed-sync-model",
      providerName: failedName,
    });
    expect(await readFile(getE2EAppDataPaths().configFile, "utf8")).toContain(failedName);
    facts.connectedSyncLocalSaveCompleted = true;
    await browser.waitUntil(
      async () =>
        (await readNewEvents()).some(
          (event) =>
            event.kind === "warning" &&
            event.trigger === "personal-config" &&
            event.status === "failed",
        ),
      {
        timeout: 30_000,
        timeoutMsg: `${CASE_MARKER}: No structured sync warning after the real write failed`,
      },
    );
    await browser.waitUntil(
      () =>
        browser.execute(
          () =>
            (
              window as Window & { __r3ProvisioningFeedback?: { states: string[] } }
            ).__r3ProvisioningFeedback?.states.includes("success") ?? false,
        ),
      {
        timeout: 15_000,
        timeoutMsg: `${CASE_MARKER}: When remote sync failed, the local machine did not report a real save success`,
      },
    );
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
      timeout: 15_000,
      timeoutMsg: "Local save did not return to the settings page after sync failed",
    });
    expect(await readRemotePersonalConfig(config)).toBe(beforeConfig);
    expect((await readRemoteTabSnapshot(task.identity)).remoteSessionId).toBe(task.remoteSessionId);
    expect((await readRemoteTabSnapshot(sibling.identity)).remoteSessionId).toBe(
      sibling.remoteSessionId,
    );
    const saved: Partial<AppSettings> = JSON.parse(
      await readFile(join(getE2EAppDataPaths().appDataDir, "setting.json"), "utf8"),
    );
    const savedConnections = saved.lastWorkspaceSession ?? [];
    facts.connectionPersistenceDuringFailure = savedConnections.flatMap((entry) =>
      entry.kind === "remote"
        ? [
            {
              workspacePath: entry.workspacePath,
              diskIdentity: entry.workspaceIdentity,
              lastConnectionStatus: entry.lastConnectionStatus,
            },
          ]
        : [],
    );
    // In order to be compatible with the old desktop, the disk will be rewritten to legacy identity; the canonical history will first prove its ownership, and then the disk entry will be found according to the line and path.
    for (const expected of [
      { identity: task.identity, workspacePath: task.workspacePath },
      sibling,
    ]) {
      const sourceId = parseRemoteWorkspaceIdentity(expected.identity)?.sourceServerId;
      const history = saved.sourceServerWorkspaceHistory?.find(
        (item) =>
          item.workspaceIdentity === expected.identity &&
          item.workspacePath === expected.workspacePath,
      );
      expect(sourceId).toBeTruthy();
      expect(history?.sourceServerId).toBe(sourceId);
      const entry = savedConnections.find(
        (item) =>
          item.kind === "remote" &&
          item.workspacePath === expected.workspacePath &&
          item.target.kind === "ssh" &&
          item.target.host === desktopTarget.host &&
          item.target.port === desktopTarget.port &&
          item.target.username === desktopTarget.username,
      );
      if (entry?.kind !== "remote")
        throw new Error(`${CASE_MARKER}: Remote entry was lost after sync failed`);
      expect(entry.lastConnectionStatus).toBe("connected");
    }
    // The GUI's new provider and model will result in multiple legal saves; wait for this set of events to be closed before checking and retrying without timing.
    let previousCount = -1;
    let lastChangeAt = Date.now();
    await browser.waitUntil(
      async () => {
        const events = await readNewEvents();
        if (events.length !== previousCount) {
          previousCount = events.length;
          lastChangeAt = Date.now();
        }
        return events.length > 0 && Date.now() - lastChangeAt >= 3_000;
      },
      {
        timeout: 30_000,
        interval: 250,
        timeoutMsg: `${CASE_MARKER}: The sync-failure event did not settle after saving completed`,
      },
    );
    const settled = await readNewEvents();
    facts.connectedSyncWarningsObserved = settled;
    expect(settled.every((event) => event.kind === "warning" && event.status === "failed")).toBe(
      true,
    );
    warningCount = settled.length;
    await browser.pause(10_000);
    expect(await readNewEvents()).toEqual(settled);
    const feedbackStates = await browser.execute(
      () =>
        (window as Window & { __r3ProvisioningFeedback?: { states: string[] } })
          .__r3ProvisioningFeedback?.states ?? [],
    );
    expect(feedbackStates).toContain("success");
    expect(feedbackStates).not.toContain("failure");
    facts.connectedSyncFailure = {
      localProviderSaved: failedProvider.id,
      warningCount,
      warnings: settled,
      remoteConfigUnchanged: true,
      originalSessionsRetained: true,
      localFeedbackStates: feedbackStates,
      noRetryObservationMs: 10_000,
    };
  } finally {
    await browser
      .execute(() => {
        const view = window as Window & {
          __r3ProvisioningFeedback?: { observer: MutationObserver };
        };
        view.__r3ProvisioningFeedback?.observer.disconnect();
        delete view.__r3ProvisioningFeedback;
      })
      .catch(() => undefined);
    const restored = await runSSHCommand(config, `chmod ${originalMode} "$HOME/.pixcode/v2"`);
    expect(restored.code).toBe(0);
  }

  // After restoring the disk writing ability, first verify that the tasks on the old configuration can be continued without triggering a new Provider save.
  // Do not misinterpret other persistence constraints during configuration directory write failures as connection lifecycle regressions.
  expect(await readRemotePersonalConfig(config)).toBe(beforeConfig);
  await sendSSHFollowTurn(task, CASE_MARKER);
  expect(await readRemotePersonalConfig(config)).toBe(beforeConfig);
  facts.existingTaskWorksBeforeResave = true;
  const beforeRecoverySave = (await readSyncEvents(directory)).length;
  const repairedName = `R3 Recovered Sync ${Date.now()}`;
  await createCustomOpenAIChatCompletionsProvider({
    baseURL: provider.tunnel.baseURL,
    modelId: "r3-recovered-sync-model",
    providerName: repairedName,
  });
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
    timeout: 15_000,
    timeoutMsg: "Save after the fix did not return to the settings page",
  });
  await waitForRemotePersonalConfig(
    config,
    (text) => text.includes(failedName) && text.includes(repairedName),
    "After write permission was repaired, the new save provisions the latest complete snapshot including the previously failed edit",
  );
  await browser.waitUntil(
    async () =>
      (await readSyncEvents(directory))
        .slice(beforeRecoverySave)
        .some(
          (event) =>
            event.environmentKey === environmentKey &&
            event.kind === "completed" &&
            event.trigger === "personal-config" &&
            event.status === "applied",
        ),
    {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Saving again after the fix produced no real sync-completion record`,
    },
  );
  expect((await readRemoteTabSnapshot(task.identity)).remoteSessionId).toBe(task.remoteSessionId);
  expect((await readRemoteTabSnapshot(sibling.identity)).remoteSessionId).toBe(
    sibling.remoteSessionId,
  );
  expect((await readNewEvents()).filter((event) => event.kind === "warning")).toHaveLength(
    warningCount,
  );
  await sendSSHFollowTurn(task, CASE_MARKER);
  const afterCore = await readRemoteCoreIdentity(config, CASE_MARKER);
  expect(afterCore.pid).toBe(core.pid);
  expect(afterCore.startTicks).toBe(core.startTicks);
  facts.connectedSyncRecovery = {
    bothEditsApplied: true,
    sameSessions: true,
    sameCore: true,
    nextTurnCompleted: true,
  };
}

describe(`${CASE_MARKER}: local Provider save/delete/offline-period edits reach the SSH target through Provisioning`, () => {
  let provider: SSHLifecycleProvider | null = null;
  let proxy: Awaited<ReturnType<typeof createHeldResponseProxy>> | null = null;
  const facts: Record<string, unknown> = {};

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "provisioning-gui.json"), JSON.stringify(facts, null, 2));
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await proxy?.close().catch(() => undefined);
    proxy = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("R3A-PRV-04/05/12/13 Save and delete real synchronization, disconnect when old RPC does not return, only alarm if failed, and can be saved and restored again", async function () {
    this.timeout(30 * 60_000);
    const prepared = await prepareSSHLifecycle(CASE_MARKER);
    provider = prepared.provider;
    // The model playback tunnel is still directly connected to the control probe; only the old synchronous RPC return packets on the Desktop product link are blocked.
    proxy = await createHeldResponseProxy(prepared.config);
    const desktopConfig = { ...prepared.config, host: "127.0.0.1", port: proxy.port };
    const [workspaceA] = prepared.config.workspacePaths;
    const taskA = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config: desktopConfig,
      label: "A",
      provider,
      workspacePath: workspaceA,
    });
    const workspaceB = prepared.config.workspacePaths[1];
    await openSSHSourceDirectory(desktopConfig, CASE_MARKER);
    await waitForSSHDirectoryStep(CASE_MARKER);
    await selectSSHRemoteDirectory(workspaceB, CASE_MARKER);
    const initialB = await waitForRemoteTab({ caseMarker: CASE_MARKER, expectedPath: workspaceB });
    const initial = await waitForRemotePersonalConfig(
      prepared.config,
      (text) => text.includes(provider!.name),
      "lifecycle provider present after first connection",
    );
    facts.initialContainsSeeded = initial.includes(provider.name);

    // PRV-04: Really save a new provider through the settings page when online. Successful saving will trigger synchronization.
    const onlineName = `R3 Online Save ${Date.now()}`;
    const online = await createCustomOpenAIChatCompletionsProvider({
      baseURL: provider.tunnel.baseURL,
      modelId: "r3-online-model",
      providerName: onlineName,
    });
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
      timeout: 15_000,
      timeoutMsg: "Settings page did not provide a back action",
    });
    const syncedOnline = await waitForRemotePersonalConfig(
      prepared.config,
      (text) => text.includes(onlineName),
      "provider saved online reached the remote",
    );
    facts.onlineSave = {
      providerId: online.id,
      remoteContainsLabel: syncedOnline.includes(onlineName),
    };
    expect(syncedOnline).toContain(provider.name);

    // B-05 regression: Provider synchronization occurs while the existing Agent is alive; the next new Provider request must
    // Let the existing Worker refresh its own Registry first, and do not lose input silently during the background turn phase.
    // Test defect: If you first cut the template in A's Composer and then create a new draft, A's renewal selection will be changed to one that is subsequently deleted.
    // Provider, subsequent transactions will be correctly disabled after successful reconnection. Create a new draft of B-05 first, retaining the original selection of A.
    await startDraftFromProject(workspaceB, { workspaceIdentity: initialB.workspaceIdentity! });
    await selectUpstreamProviderModelById("r3-online-model", {
      includePlainModelFallback: false,
      providerId: online.id,
      providerName: onlineName,
    });
    // Reason for repair: switching models will clear thought (useDraftConfigControl) when reasoningLevel is missing
    // submissionReady=false, the send key remains disabled, and sendV4Prompt will timeout while waiting for the send key.
    await selectUpstreamThoughtLevelValue(B05_THOUGHT_LEVEL);
    const b05Marker = `${CASE_MARKER}_STALE_WORKER`;
    const b05Query = {
      lastUserMessageIncludes: [b05Marker],
      excludes: ["CRITICAL: Respond with TEXT ONLY"],
    };
    const b05RequestStart = await getUpstreamRequestRecordCount();
    await sendV4PromptAndWaitAccepted(
      `${b05Marker}: reply with only ${CASE_REPLY}`,
      b05Marker,
      `${CASE_MARKER}: First send was not accepted after the existing Agent refreshed the Registry`,
    );
    await waitForUpstreamRequest(
      b05Query,
      `${CASE_MARKER}: New Provider request did not reach the replay service`,
      120_000,
      { afterIndex: b05RequestStart - 1 },
    );
    await waitForV4AssistantMessageContaining(CASE_REPLY, 120_000);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
      `${CASE_MARKER}: B-05 regression turn did not return to idle`,
      120_000,
    );
    await browser.waitUntil(
      async () => {
        const requests = await getUpstreamRequestEvidence(b05Query, {
          afterIndex: b05RequestStart - 1,
        });
        return (
          requests.length === 1 &&
          requests[0]!.status === "complete" &&
          requests[0]!.statusCode === 200
        );
      },
      {
        timeout: 15_000,
        timeoutMsg: `${CASE_MARKER}: New Provider first send was not one complete successful model request`,
      },
    );
    const b05Requests = await getUpstreamRequestEvidence(b05Query, {
      afterIndex: b05RequestStart - 1,
    });
    expect(b05Requests).toHaveLength(1);
    expect(b05Requests[0]!.requestJson).toMatchObject({ model: "r3-online-model" });
    facts.b05ExistingAgentRefresh = {
      accepted: true,
      marker: b05Marker,
      actualRequestModel: "r3-online-model",
    };

    // PRV-12 is independent of the subsequent transport hold; first verify the alarm and truth after the write failure, then save and restore.
    // It has been found that device management cold loading waits for remote statistics, retaining subsequent PRV-13 failures without bypassing its UI.
    await readTaskRowInProject(taskA, CASE_MARKER);
    await selectV4TaskById(taskA.taskId, 30_000);
    await waitForV4ComposerSelectionReady();
    expect(await getV4ModelConfig()).toMatchObject({
      provider: provider.id,
      model: SSH_LIFECYCLE_MODEL_ID,
    });
    await assertConnectedSyncFailureRecovery({
      config: prepared.config,
      desktopTarget: desktopConfig,
      task: taskA,
      sibling: {
        identity: initialB.workspaceIdentity!,
        workspacePath: workspaceB,
        remoteSessionId: initialB.remoteSessionId!,
      },
      provider,
      facts,
    });
    const sourceId = parseRemoteWorkspaceIdentity(taskA.identity)?.sourceServerId;
    if (!sourceId) throw new Error(`${CASE_MARKER}: Missing stable Source identity`);
    await assertManagementAvailableBeforeHold(sourceId);
    facts.managementAvailableBeforeHold = true;

    // First reconcile all previously submitted synchronization entries to avoid mistakenly returning the old success log as the RPC that was withheld this time.
    const logDirectory = await browser.electron.execute(
      () => process.env.PIXCODE_E2E_RUNTIME_LOG_DIR,
    );
    if (!logDirectory)
      throw new Error(`${CASE_MARKER}: Missing the Main log directory for this run`);
    await browser.waitUntil(
      async () => {
        const applied = await readAppliedSyncCount(prepared.config);
        return (
          applied > 0 &&
          (await readSyncEvents(logDirectory)).filter((event) => event.status === "applied")
            .length === applied
        );
      },
      {
        timeout: 30_000,
        timeoutMsg: `${CASE_MARKER}: Existing Provisioning RPCs did not all settle`,
      },
    );
    const beforeHeldSync = (await readSyncEvents(logDirectory)).length;
    expect(proxy.holdCurrent()).toBeGreaterThan(0);
    const holdStartedAt = Date.now();
    // PRV-05/13: Remove real commits on Source, but withhold RPC replies before explicitly disconnecting.
    await deleteProviderThroughSettings(onlineName);
    const afterDelete = await waitForRemotePersonalConfig(
      prepared.config,
      (text) => !text.includes(onlineName) && text.includes(provider!.name),
      "the provider is gone from the remote after deletion while others remain",
    );
    facts.deletePropagated = !afterDelete.includes(onlineName);
    await browser.waitUntil(() => proxy!.stats().heldBytes + proxy!.stats().retiredBytes > 0, {
      timeout: 10_000,
      timeoutMsg: `${CASE_MARKER}: Config was submitted but the proxy did not hold the real response`,
    });
    const afterHeldSync = (await readSyncEvents(logDirectory)).length;
    facts.oldSyncHoldObservation = {
      beforeMainResults: beforeHeldSync,
      afterMainResults: afterHeldSync,
      proxy: proxy.stats(),
    };
    expect(afterHeldSync).toBe(beforeHeldSync);
    expect((await readRemoteTabSnapshot(taskA.identity)).remoteSessionId).toBe(
      taskA.remoteSessionId,
    );
    facts.oldSyncHeldAfterRemoteCommit = proxy.stats();

    // PRV-13: The fact that the remote file has changed does not mean that the synchronization RPC has returned; the old request must still be cleaned up when disconnecting at this time.
    // Waiting cannot be added to bypass the old lane suspension. After reconnection, the project and device conversations will be restored and the latest content will be synchronized.
    await selectTaskOrganizeMode(["项目", "Project"]);

    try {
      await disconnectRemoteSource(sourceId, CASE_MARKER, {
        workspaceIdentities: [taskA.identity],
      });
    } catch (error) {
      // Save the actual page before cleaning, and you cannot infer that the device list is lost based on the screen cleared by the after hook.
      facts.manualDisconnectBlocked = {
        holdElapsedMs: Date.now() - holdStartedAt,
        savedSourceStillPresent:
          (await readSettings()).sourceServers?.some((item) => item.sourceServerId === sourceId) ??
          false,
        page: await browser.execute(() => {
          const page = document.querySelector<HTMLElement>('[data-testid="settings-page"]');
          return {
            text: page?.innerText.slice(0, 5000) ?? null,
            buttons: Array.from(page?.querySelectorAll<HTMLButtonElement>("button") ?? []).map(
              (button) => ({ text: button.innerText.trim(), disabled: button.disabled }),
            ),
          };
        }),
      };
      await mkdir(artifactDir, { recursive: true });
      await browser.saveScreenshot(resolve(artifactDir, "management-pending-rpc-failure.png"));
      throw error;
    }

    const releasedOldSync = await proxy.release();
    expect(releasedOldSync.forwardedBytes + releasedOldSync.discardedBytes).toBeGreaterThan(0);
    facts.oldSyncReleasedAfterDisconnect = releasedOldSync;
    const remoteWhileOffline = await readRemotePersonalConfig(prepared.config);
    const offlineName1 = `R3 Offline Edit One ${Date.now()}`;
    await createCustomOpenAIChatCompletionsProvider({
      baseURL: provider.tunnel.baseURL,
      modelId: "r3-offline-one",
      providerName: offlineName1,
    });
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
      timeout: 15_000,
      timeoutMsg: "Settings page did not provide a back action",
    });
    const offlineName2 = `R3 Offline Edit Two ${Date.now()}`;
    await createCustomOpenAIChatCompletionsProvider({
      baseURL: provider.tunnel.baseURL,
      modelId: "r3-offline-two",
      providerName: offlineName2,
    });
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
      timeout: 15_000,
      timeoutMsg: "Settings page did not provide a back action",
    });
    await browser.pause(5000);
    const remoteStillOffline = await readRemotePersonalConfig(prepared.config);
    expect(remoteStillOffline).toBe(remoteWhileOffline);
    expect(remoteStillOffline).not.toContain(offlineName1);
    facts.offlineEditsNotSyncedWhileOffline = true;

    await reconnectRemoteProject(taskA.identity, CASE_MARKER);
    let reconnected: Awaited<ReturnType<typeof waitForRemoteTab>>;
    try {
      reconnected = await waitForRemoteTab({
        caseMarker: CASE_MARKER,
        expectedIdentity: taskA.identity,
        expectedPath: workspaceA,
        requireActive: false,
      });
    } catch (error) {
      // After reconnection, when remoteSessionId is not restored, dump the full tab status: distinguish "conversation tab"
      // The hangback was successful, the project tab was missed" and "the entire recovery chain was not executed" (§19 Qualitative key evidence).
      facts.reconnectDiagnostic = await browser.execute(() => {
        type RemoteTab = {
          id?: string;
          remoteSessionId?: string;
          workspaceIdentity?: string;
          workspacePath?: string;
          workspacePurpose?: string;
        };
        const store = (
          window as Window & {
            __pixcodeTabStoreE2E?: {
              getState?: () => {
                activeWorkspaceIdentity?: string | null;
                activeWorkspacePath?: string | null;
                tabs?: RemoteTab[];
              };
            };
          }
        ).__pixcodeTabStoreE2E?.getState?.();
        return {
          tabs: (store?.tabs ?? []).map((tab) => ({
            identity: tab.workspaceIdentity ?? null,
            path: tab.workspacePath ?? null,
            purpose: tab.workspacePurpose ?? null,
            sessionId: tab.remoteSessionId ?? null,
          })),
          active: {
            identity: store?.activeWorkspaceIdentity ?? null,
            path: store?.activeWorkspacePath ?? null,
          },
        };
      });
      throw error;
    }
    expect(reconnected.remoteSessionId).not.toBe(taskA.remoteSessionId);
    const restoredB = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: initialB.workspaceIdentity!,
      expectedPath: workspaceB,
      requireActive: false,
    });
    expect(parseRemoteWorkspaceIdentity(restoredB.workspaceIdentity!)?.sourceServerId).toBe(
      sourceId,
    );
    expect(restoredB.remoteSessionId).not.toBe(initialB.remoteSessionId);
    expect(restoredB.remoteSessionId).not.toBe(reconnected.remoteSessionId);
    facts.reconnectedWorkspaceScopes = { projectA: true, projectB: true, distinctSessions: true };
    const afterReconnect = await waitForRemotePersonalConfig(
      prepared.config,
      (text) => text.includes(offlineName1) && text.includes(offlineName2),
      "the remote has the latest content from both offline edits after reconnect",
    );
    facts.afterReconnectHasBothOfflineEdits = true;
    expect(afterReconnect).not.toContain(onlineName);
    expect(await readHostProcesses()).toEqual(prepared.initialHosts);

    const resumed: SSHLifecycleTask = { ...taskA, remoteSessionId: reconnected.remoteSessionId! };
    await readTaskRowInProject(resumed, CASE_MARKER);
    await selectV4TaskById(resumed.taskId, 30_000);
    await waitForV4ComposerSelectionReady();
    const resumedModelConfig = await getV4ModelConfig();
    facts.resumedModelConfig = resumedModelConfig;
    expect(resumedModelConfig).toMatchObject({
      provider: provider.id,
      model: SSH_LIFECYCLE_MODEL_ID,
      thought: SSH_LIFECYCLE_THOUGHT_LEVEL,
    });
    await sendSSHFollowTurn(resumed, CASE_MARKER);
    expect(await readHostProcesses()).toEqual(prepared.initialHosts);
  });
});
