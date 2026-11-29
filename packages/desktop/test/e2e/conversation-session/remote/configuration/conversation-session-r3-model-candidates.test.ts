import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import { selectTaskOrganizeMode } from "#e2e/helpers/workspace-agent-warmup";
import {
  disconnectRemoteSource,
  reconnectRemoteProject,
} from "#e2e/helpers/remote-project-actions";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseRemoteWorkspaceIdentity } from "@pixcode/shared";
import {
  TID_CHAT_MODEL_SELECT_GROUP,
  TID_CHAT_MODEL_SELECT_ITEM,
  TID_CHAT_MODEL_SELECT_TRIGGER,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  TID_V4_COMPOSER_INPUT,
  testId,
} from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom, DEFAULT_WORKSPACE } from "#e2e/helpers/desktop-app";
import { refreshSeededOpenAIProvidersThroughSettings } from "#e2e/helpers/custom-openai-provider";
import { seedCustomOpenAIChatCompletionsProvider } from "#e2e/helpers/custom-openai-provider-store";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  prepareSSHLifecycle,
  type SSHLifecycleProvider,
} from "#e2e/helpers/ssh-remote-lifecycle";
import { readRemoteTabSnapshot, runSSHCommand } from "#e2e/helpers/ssh-remote-p0";
import { selectV4TaskById } from "#e2e/helpers/v4-conversation";
import { openWorkspaceDraftFromSidebar } from "#e2e/helpers/workspace-agent-warmup";

const CASE_MARKER = "E2E_R3_MODEL_CANDIDATES";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-model-candidates",
);
const LOCAL_ONLY_PROVIDER_ID = "e2e-r3-local-only";
const LOCAL_ONLY_LABEL = "R3 Local Only Provider";
const LOCAL_ONLY_MODEL_ID = "e2e-r3-local-only-model";

interface MenuSnapshot {
  items: string[];
  triggerDisabled: boolean;
  triggerText: string;
  bannerText: string;
}

/** Open the model menu to read candidates (provider group + expanded model item) and then close it; only record the status when the trigger is unavailable. */
async function readModelMenu(): Promise<MenuSnapshot> {
  const trigger = $(`[data-testid="${TID_CHAT_MODEL_SELECT_TRIGGER}"]`);
  await trigger.waitForExist({ timeout: 30_000 });
  const base = await browser.execute((triggerId) => {
    const element = document.querySelector<HTMLButtonElement>(`[data-testid="${triggerId}"]`);
    const banner = Array.from(
      document.querySelectorAll<HTMLElement>('[role="alert"], [role="status"]'),
    )
      .filter((node) => node.getClientRects().length)
      .map((node) => (node.innerText ?? node.textContent ?? "").trim())
      .filter(Boolean)
      .join(" | ")
      .slice(0, 300);
    return {
      triggerDisabled: element?.disabled ?? true,
      triggerText: (element?.innerText ?? element?.textContent ?? "").trim(),
      bannerText: banner,
    };
  }, TID_CHAT_MODEL_SELECT_TRIGGER);
  if (base.triggerDisabled) return { items: [], ...base };
  await trigger.click();
  // By default, the merge menu only projects the current supplier; first open the supplier list to observe the complete candidate ownership.
  const providers = $('[data-testid="composer-provider-trigger"]');
  if ((await providers.isExisting()) && (await providers.getAttribute("aria-expanded")) !== "true")
    await providers.click();
  let items: string[] = [];
  await browser.waitUntil(
    async () => {
      items = await browser.execute(
        (groupPrefix, itemPrefix) =>
          Array.from(
            document.querySelectorAll<HTMLElement>(
              `[data-testid^="${groupPrefix}"], [data-testid^="${itemPrefix}"]`,
            ),
          )
            .filter((item) => item.getClientRects().length > 0)
            .map((item) => item.dataset.testid ?? ""),
        TID_CHAT_MODEL_SELECT_GROUP,
        TID_CHAT_MODEL_SELECT_ITEM,
      );
      return items.length > 0;
    },
    { timeout: 15_000, interval: 200, timeoutMsg: "menu-empty" },
  );
  await browser.keys(["Escape"]);
  await browser.waitUntil(
    () =>
      browser.execute(
        (groupPrefix, itemPrefix) =>
          !document.querySelector(
            `[data-testid^="${groupPrefix}"], [data-testid^="${itemPrefix}"]`,
          ),
        TID_CHAT_MODEL_SELECT_GROUP,
        TID_CHAT_MODEL_SELECT_ITEM,
      ),
    { timeout: 10_000, timeoutMsg: "menu-close" },
  );
  return { items, ...base };
}

const hasLocalOnly = (snapshot: MenuSnapshot) =>
  snapshot.items.some((item) => item.includes(LOCAL_ONLY_PROVIDER_ID));

describe(`${CASE_MARKER}: remote tab candidates read the target remote (no local fallback while offline, consistent after sync), rapid tab switches do not cross, and the settings page edits the local provider`, () => {
  let provider: SSHLifecycleProvider | null = null;
  const facts: Record<string, unknown> = {};

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "model-candidates.json"), JSON.stringify(facts, null, 2));
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("R3A-PRV-16 Source Added a new local provider when offline: local tabs are immediately visible, remote tabs do not fallback; remote tabs are visible after reconnection and synchronization; fast tab switching does not occur after 5 rounds; settings page editing is always local", async function () {
    this.timeout(30 * 60_000);
    const prepared = await prepareSSHLifecycle(CASE_MARKER, { tunnelUsername: "tunnel" });
    provider = prepared.provider;
    const [workspaceA] = prepared.config.workspacePaths;
    const taskA = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config: prepared.config,
      label: "A",
      provider,
      workspacePath: workspaceA,
    });
    const sourceId = parseRemoteWorkspaceIdentity(taskA.identity)?.sourceServerId ?? "";

    const disconnectSource = async () => {
      await selectTaskOrganizeMode(["项目", "Project"]);
      await disconnectRemoteSource(sourceId!, CASE_MARKER, {
        workspaceIdentities: [taskA.identity],
      });
    };
    const reconnectSource = async () => {
      await selectTaskOrganizeMode(["项目", "Project"]);
      await reconnectRemoteProject(taskA.identity, CASE_MARKER);
      await browser.waitUntil(
        async () =>
          Boolean((await readRemoteTabSnapshot(taskA.identity).catch(() => null))?.remoteSessionId),
        {
          timeout: 120_000,
          interval: 1000,
          timeoutMsg: `${CASE_MARKER}: Reconnect did not recover`,
        },
      );
    };
    const openRemoteDraft = async () => {
      const remote = await readRemoteTabSnapshot(taskA.identity);
      const online = Boolean(remote.remoteSessionId);
      if (online) {
        await selectV4TaskById(taskA.taskId, 30_000);
        await startDraftFromProject(workspaceA, { workspaceIdentity: taskA.identity });
      } else {
        // The unavailability of tasks/Composer when offline is a known prerequisite, and you cannot use fallback every time for 5s + 30s.
        // Activate the entry switch along the tab of the original case, but then read the real model menu. You cannot use an empty array to disguise unserialized reading.
        const activated = await browser.execute((identity) => {
          const store = (
            window as Window & {
              __pixcodeTabStoreE2E?: {
                getState(): {
                  tabs: Array<{ id: string; workspaceIdentity?: string }>;
                  activateTab(id: string): void;
                };
              };
            }
          ).__pixcodeTabStoreE2E;
          const state = store?.getState();
          const tab = state?.tabs.find((item) => item.workspaceIdentity === identity);
          if (!tab) return false;
          state!.activateTab(tab.id);
          return true;
        }, taskA.identity);
        if (!activated)
          throw new Error(`${CASE_MARKER}: Remote tab does not exist; cannot activate`);
        await browser.executeAsync((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done())),
        );
      }
      const active = await readRemoteTabSnapshot();
      if (active.activeWorkspaceIdentity !== taskA.identity) {
        throw new Error(
          `${CASE_MARKER}: Remote target attribution is wrong: ${active.activeWorkspaceIdentity}`,
        );
      }
      return online;
    };
    const readOfflineModelSurface = async (): Promise<MenuSnapshot> => {
      const active = await readRemoteTabSnapshot();
      expect(active.activeWorkspaceIdentity).toBe(taskA.identity);
      expect(active.remoteSessionId).toBeNull();
      if (await $(`[data-testid="${TID_CHAT_MODEL_SELECT_TRIGGER}"]`).isExisting()) {
        return readModelMenu();
      }
      // Offline projects without Composer are the current real UI; the target offline line and the actual DOM must be verified,
      // You can't fabricate empty candidates just because you don't have a draft, and you can't wait for controls that only appear in online Composer.
      const surface = await browser.execute(
        (identity, composerId, groupId, itemId) => {
          const row = Array.from(
            document.querySelectorAll<HTMLElement>("[data-project-workspace-identity]"),
          ).find((node) => node.dataset.projectWorkspaceIdentity === identity);
          const visible = (node: HTMLElement) => node.getClientRects().length > 0;
          return {
            offlineRowText: row && visible(row) ? row.innerText.replace(/\s+/gu, " ") : "",
            composerPresent: Array.from(
              document.querySelectorAll<HTMLElement>(`[data-testid="${composerId}"]`),
            ).some(visible),
            items: Array.from(
              document.querySelectorAll<HTMLElement>(
                `[data-testid^="${groupId}"], [data-testid^="${itemId}"]`,
              ),
            )
              .filter(visible)
              .map((node) => node.dataset.testid ?? ""),
          };
        },
        taskA.identity,
        TID_V4_COMPOSER_INPUT,
        TID_CHAT_MODEL_SELECT_GROUP,
        TID_CHAT_MODEL_SELECT_ITEM,
      );
      expect(surface.offlineRowText).toMatch(
        /离线|连接失败|未连接|Disconnected|Connection failed/iu,
      );
      expect(surface.composerPresent).toBe(false);
      facts.lastOfflineSurface = { ...surface, identity: taskA.identity, triggerPresent: false };
      return {
        items: surface.items,
        triggerDisabled: true,
        triggerText: "",
        bannerText: surface.offlineRowText,
      };
    };
    /** The entrance is disabled before the remote Registry is ready; wait for the actual available state and only open the menu once. */
    const readRemoteMenuSettled = async (): Promise<MenuSnapshot & { settleMs: number }> => {
      const startedAt = Date.now();
      await $(`[data-testid="${TID_CHAT_MODEL_SELECT_TRIGGER}"]`).waitForClickable({
        timeout: 60000,
      });
      const snapshot = await readModelMenu();
      return { ...snapshot, settleMs: Date.now() - startedAt };
    };
    const openLocalDraft = async () => {
      await openWorkspaceDraftFromSidebar(DEFAULT_WORKSPACE);
    };

    // Baseline: When online, neither remote tab nor local tab candidates contain local-only.
    await openRemoteDraft();
    const remoteBaseline = await readRemoteMenuSettled();
    await openLocalDraft();
    const localBaseline = await readModelMenu();
    facts.baseline = { remote: remoteBaseline, local: localBaseline.items };
    // If the remote tab model trigger of the new draft is "Manage Model" (disabled) for a long time, it means that the remote candidate is unavailable, logged and failed.
    expect(remoteBaseline.items.length).toBeGreaterThan(0);
    expect(hasLocalOnly(remoteBaseline)).toBe(false);
    expect(hasLocalOnly(localBaseline)).toBe(false);

    // Source offline → Add local provider (local Registry refresh). The remote end cannot synchronize at this time.
    await disconnectSource();
    await seedCustomOpenAIChatCompletionsProvider({
      modelId: LOCAL_ONLY_MODEL_ID,
      providerId: LOCAL_ONLY_PROVIDER_ID,
      providerName: LOCAL_ONLY_LABEL,
    });
    await refreshSeededOpenAIProvidersThroughSettings([LOCAL_ONLY_LABEL]);
    await openLocalDraft();
    const localOffline = await readModelMenu();
    facts.offlineLocal = localOffline;
    expect(hasLocalOnly(localOffline)).toBe(true);

    // Remote tab offline: must not fallback to the local candidate (local-only is not visible); if there is no composer, the offline placeholder text will be recorded.
    const offlineDraftReady = await openRemoteDraft();
    const remoteOffline: MenuSnapshot = offlineDraftReady
      ? await readRemoteMenuSettled()
      : await readOfflineModelSurface();
    facts.offlineRemote = { ...remoteOffline, draftPaneAvailable: offlineDraftReady };
    expect(hasLocalOnly(remoteOffline)).toBe(false);
    const remoteConfigOffline = await runSSHCommand(
      prepared.config,
      `grep -c "${LOCAL_ONLY_PROVIDER_ID}" "$HOME/.pixcode/v2/provider_config.json" || true`,
    );
    const remoteConfigHasLocalOnlyWhileOffline =
      Number.parseInt(remoteConfigOffline.stdout.trim() || "0", 10) > 0;
    facts.remoteConfigHasLocalOnlyWhileOffline = remoteConfigHasLocalOnlyWhileOffline;
    expect(remoteConfigHasLocalOnlyWhileOffline).toBe(false);

    // Quickly cut tabs for 5 rounds (offline period): local or remote, must be stable, and no cross-reading occurs.
    const offlineRounds: Array<{
      local: boolean;
      remote: boolean;
      remoteTriggerDisabled: boolean;
      remoteDraft: boolean;
    }> = [];
    const offlineSwitchStartedAt = Date.now();
    for (let round = 0; round < 5; round += 1) {
      await openLocalDraft();
      const l = await readModelMenu();
      const remoteDraft = await openRemoteDraft();
      const r: MenuSnapshot = remoteDraft
        ? await readRemoteMenuSettled()
        : await readOfflineModelSurface();
      offlineRounds.push({
        local: hasLocalOnly(l),
        remote: hasLocalOnly(r),
        remoteTriggerDisabled: r.triggerDisabled,
        remoteDraft,
      });
    }
    facts.offlineQuickSwitch = offlineRounds;
    facts.offlineSwitchDurationMs = Date.now() - offlineSwitchStartedAt;
    expect(offlineRounds.every((round) => round.local && !round.remote)).toBe(true);

    // Reconnect → provisioning synchronization → both remote configuration and remote tab candidates appear local-only (the latest fact that the candidate comes from the target remote).
    await reconnectSource();
    await browser.waitUntil(
      async () => {
        const result = await runSSHCommand(
          prepared.config,
          `grep -c "${LOCAL_ONLY_PROVIDER_ID}" "$HOME/.pixcode/v2/provider_config.json" || true`,
        );
        return Number.parseInt(result.stdout.trim() || "0", 10) > 0;
      },
      {
        timeout: 90_000,
        interval: 2000,
        timeoutMsg: `${CASE_MARKER}: Remote config was not synced to the local-only provider after reconnect`,
      },
    );
    let remoteAfterSync: MenuSnapshot = {
      items: [],
      triggerDisabled: true,
      triggerText: "",
      bannerText: "",
    };
    await openRemoteDraft();
    const remoteSeesSynced = await browser
      .waitUntil(
        async () => {
          remoteAfterSync = await readModelMenu();
          return hasLocalOnly(remoteAfterSync);
        },
        { timeout: 90_000, interval: 5_000, timeoutMsg: "remote-sync-visible" },
      )
      .then(() => true)
      .catch(() => false);
    facts.afterReconnect = {
      remote: remoteAfterSync.items,
      remoteSeesSyncedProvider: remoteSeesSynced,
    };
    expect(remoteSeesSynced).toBe(true);
    // Quickly cut tabs online for 5 rounds: both sides should contain local-only (consistent after synchronization).
    const onlineRounds: Array<{ local: boolean; remote: boolean }> = [];
    for (let round = 0; round < 5; round += 1) {
      await openLocalDraft();
      const l = await readModelMenu();
      await openRemoteDraft();
      const r = await readRemoteMenuSettled();
      onlineRounds.push({ local: hasLocalOnly(l), remote: hasLocalOnly(r) });
    }
    facts.onlineQuickSwitch = onlineRounds;
    expect(onlineRounds.every((round) => round.local)).toBe(true);
    expect(onlineRounds.every((round) => round.remote === remoteSeesSynced)).toBe(true);

    // The settings page is always edited locally: the settings are opened when the remote tab is activated, and the provider list is the local list (including local-only and lifecycle providers).
    await openRemoteDraft();
    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
      timeout: 15_000,
      timeoutMsg: `${CASE_MARKER}: No settings entry`,
    });
    await $(`[data-testid="${TID_SETTINGS_PAGE}"]`).waitForDisplayed({ timeout: 15_000 });
    await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "modelProvider"), {
      timeout: 15_000,
      timeoutMsg: `${CASE_MARKER}: Settings page has no model provider section`,
    });
    await browser.pause(1_500);
    const settingsText = await browser.execute(() => document.body?.innerText ?? "");
    facts.settings = {
      showsLocalOnly: settingsText.includes(LOCAL_ONLY_LABEL),
      showsLifecycle: settingsText.includes(provider.name),
    };
    expect(settingsText).toContain(LOCAL_ONLY_LABEL);
    expect(settingsText).toContain(provider.name);
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
      timeout: 15_000,
      timeoutMsg: `${CASE_MARKER}: Settings page back button did not appear`,
    });
    expect(remoteSeesSynced).toBe(true);
  });
});
