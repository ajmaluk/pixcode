import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";
import {
  disconnectRemoteSource,
  reconnectRemoteProject,
} from "#e2e/helpers/remote-project-actions";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseRemoteWorkspaceIdentity } from "@pixcode/shared";
import { clearAppData, readSettings, seedSettings } from "#e2e/helpers/desktop-app";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  prepareSSHLifecycle,
  waitForRendererAfterColdRestart,
  type SSHLifecycleProvider,
} from "#e2e/helpers/ssh-remote-lifecycle";
import {
  readHostProcesses,
  readRemoteTabSnapshot,
  waitForRemoteTab,
} from "#e2e/helpers/ssh-remote-p0";

const CASE_MARKER = "E2E_R3_RECOVERY_GUARDS";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-recovery-guards",
);
const EIGHT_DAYS_MS = 8 * 24 * 60 * 60_000;

async function disconnectDevice(sourceId: string, workspaceIdentity: string): Promise<void> {
  await disconnectRemoteSource(sourceId, CASE_MARKER, { workspaceIdentities: [workspaceIdentity] });
}

describe(`${CASE_MARKER}: explicit disconnect completion and old-Source cold-start recovery`, () => {
  let provider: SSHLifecycleProvider | null = null;
  const facts: Record<string, unknown> = {};

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "recovery-guards.json"), JSON.stringify(facts, null, 2));
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("R3A-REC-02/05 After the user explicitly disconnects, it does not restart and the history is retained; the Source still participates in cold start silent recovery after more than 7 days, and there is no unauthorized interaction", async function () {
    this.timeout(25 * 60_000);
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
    const sourceId = parseRemoteWorkspaceIdentity(taskA.identity)?.sourceServerId;
    if (!sourceId) throw new Error(`${CASE_MARKER}: Missing Source identity`);

    // REC-02: Explicitly disconnect → offline; wait 30 seconds to confirm that there is no automatic reopening (late snapshots will not be reopened); open history is retained.
    await disconnectDevice(sourceId, taskA.identity);
    await browser.pause(30_000);
    // Current project navigation retains offline project rows, but new attachments must not be automatically created.
    const disconnectedState = await browser.execute(
      (groupKey, projectName) => {
        const group = document.querySelector<HTMLElement>(
          `[data-project-workspace-identity="${groupKey}"]`,
        );
        return {
          group: Boolean(group),
          projectVisible: (document.body?.innerText ?? "").includes(projectName),
          sourceStatus: group?.dataset.connectionState ?? null,
        };
      },
      taskA.identity,
      "r3-workspace-a",
    );
    const openEntryKeptAfterDisconnect =
      (await readSettings()).lastWorkspaceSession?.some(
        (entry) => entry.kind === "remote" && entry.workspacePath === workspaceA,
      ) ?? false;
    const afterDisconnect = await readRemoteTabSnapshot(taskA.identity).catch(() => null);
    facts.explicitDisconnect = {
      ...disconnectedState,
      openEntryKeptInSettings: openEntryKeptAfterDisconnect,
      remoteSessionId: afterDisconnect?.remoteSessionId ?? null,
    };
    expect(disconnectedState.group).toBe(true);
    expect(disconnectedState.projectVisible).toBe(true);
    expect(disconnectedState.sourceStatus).toBe("offline");
    expect(openEntryKeptAfterDisconnect).toBe(true);
    expect(afterDisconnect?.remoteSessionId ?? null).toBeNull();
    expect(await readHostProcesses()).toEqual(prepared.initialHosts);

    // REC-05: Current contracts are only sorted by most recent online, no longer filtered by seven days. The seed must be written after the old process exits,
    // Avoid the last set writeback coverage test time for normal exit; subsequent recovery must be truly silent.
    const staleAt = Date.now() - EIGHT_DAYS_MS;
    await reloadElectronSessionPreservingBrowserProfile(browser, {
      afterElectronProcessExit: async () => {
        const settings = await readSettings();
        const servers = settings.sourceServers ?? [];
        expect(servers.some((server) => server.sourceServerId === sourceId)).toBe(true);
        await seedSettings({
          sourceServers: servers.map((server) =>
            server.sourceServerId === sourceId ? { ...server, lastOnlineAt: staleAt } : server,
          ),
        });
      },
    });
    await waitForRendererAfterColdRestart(CASE_MARKER);
    const afterCold = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: taskA.identity,
      expectedPath: workspaceA,
      requireActive: false,
      timeoutMs: 120_000,
    });
    const hasDialog = await browser.execute(() =>
      Boolean(document.querySelector('[role="dialog"], [role="alertdialog"]')),
    );
    // After cold start, the default organization mode of the sidebar may not be "project". First switch to the project view and then read open history.
    const coldSidebar = await browser.execute(() => document.body?.innerText ?? "");
    const coldSettings = await readSettings();
    const openEntryKept =
      coldSettings.lastWorkspaceSession?.some(
        (entry) => entry.kind === "remote" && entry.workspacePath === workspaceA,
      ) ?? false;
    facts.staleColdStart = {
      staleAt,
      remoteSessionIdAfterCold: afterCold?.remoteSessionId ?? null,
      workspaceStillListed: coldSidebar.includes("r3-workspace-a"),
      openEntryKeptInSettings: openEntryKept,
      dialogShown: hasDialog,
      hostCount: (await readHostProcesses()).length,
    };
    expect(afterCold.remoteSessionId).toBeTruthy();
    expect(hasDialog).toBe(false);
    expect(openEntryKept).toBe(true);
    // After the old source is silently restored, the project entry and original history should still be retained.
    facts.staleColdStartDeviceRowShown = coldSidebar.includes("r3-workspace-a");
    expect(facts.staleColdStartDeviceRowShown).toBe(true);
    expect((await readHostProcesses()).length).toBe(1);

    // The active disconnection of the same window is still the intention to terminate; the original directory will be restored after the user operates again.
    await disconnectDevice(sourceId, taskA.identity);
    await reconnectRemoteProject(taskA.identity, CASE_MARKER);
    await browser.waitUntil(
      async () =>
        Boolean((await readRemoteTabSnapshot(taskA.identity).catch(() => null))?.remoteSessionId),
      {
        timeout: 120_000,
        interval: 1000,
        timeoutMsg: `${CASE_MARKER}: Connection was not restored after the user clicked reconnect`,
      },
    );
    facts.manualRecoveryAfterGuard = true;
    const recoveredSidebar = await browser.execute(() => document.body?.innerText ?? "");
    facts.workspaceListedAfterManualRecovery = recoveredSidebar.includes("r3-workspace-a");
    facts.taskListedAfterManualRecovery = recoveredSidebar.includes(taskA.firstPrompt.slice(0, 30));
    expect(recoveredSidebar).toContain("r3-workspace-a");
  });
});
