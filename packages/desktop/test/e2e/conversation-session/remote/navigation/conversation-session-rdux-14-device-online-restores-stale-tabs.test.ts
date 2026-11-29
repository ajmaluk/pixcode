import { openWorkspaceDraftFromSidebar } from "#e2e/helpers/workspace-agent-warmup";
import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";
import { disconnectRemoteSource } from "#e2e/helpers/remote-project-actions";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseRemoteWorkspaceIdentity } from "@pixcode/shared";
import { clearAppData, readSettings, seedSettings } from "#e2e/helpers/desktop-app";
import { waitForRendererAfterColdRestart } from "#e2e/helpers/ssh-remote-lifecycle";
import {
  connectSSHWorkspace,
  openSSHSourceDirectory,
  readHostProcesses,
  readSSHRuntimeConfig,
  selectSSHRemoteDirectory,
  waitForRemoteTab,
  waitForSSHDirectoryStep,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_RDUX_14_DEVICE_ONLINE_RESTORES_STALE_TABS";
const STALE_AGE_MS = 20 * 24 * 60 * 60_000;
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ??
    ".e2e-artifacts/rdux-14-device-online-restores-stale-tabs",
);

describe(`${CASE_MARKER}: reattaching after the device comes online no longer filters by workspace age`, () => {
  const facts: Record<string, unknown> = {};

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "rdux-14.json"), JSON.stringify(facts, null, 2));
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  // The new version only restores activity B; directly sets the age of the authoritative activity field, and cannot only modify the old compatible projection.
  it("RDUX-14 Active directory older than 7 days is still automatically restored and other items are opened on demand", async function () {
    this.timeout(25 * 60_000);
    const config = readSSHRuntimeConfig(CASE_MARKER);
    const [workspaceA, workspaceB] = config.workspacePaths;
    await prepareV4ConversationE2E({ skipProvider: true });

    const tabA = await connectSSHWorkspace({
      caseMarker: CASE_MARKER,
      config,
      workspacePath: workspaceA,
    });
    await openSSHSourceDirectory(config, CASE_MARKER);
    await waitForSSHDirectoryStep(CASE_MARKER);
    await selectSSHRemoteDirectory(workspaceB, CASE_MARKER);
    const tabB = await waitForRemoteTab({ caseMarker: CASE_MARKER, expectedPath: workspaceB });
    const sourceId = parseRemoteWorkspaceIdentity(tabA.workspaceIdentity!)?.sourceServerId ?? "";
    expect(sourceId).toBeTruthy();
    await disconnectRemoteSource(sourceId, CASE_MARKER, {
      workspaceIdentities: [tabA.workspaceIdentity!, tabB.workspaceIdentity!],
    });

    // Disconnect the real UI and place the order before exiting, and change the lastOpenedAt of B to 20 days ago.
    // Host/Renderer recovery should not leave B unconnected due to workspace age.
    // To restart the helper, first use CDP to read the profile and flush the disk, and then end the old process; you cannot quit in advance.
    // Otherwise, the test bridge is disconnected before constructing the expired workspace. Seeding within the exit barrier also prevents the Host from overwriting the test setup.
    await reloadElectronSessionPreservingBrowserProfile(browser, {
      afterElectronProcessExit: async () => {
        const before = await readSettings();
        const lastWorkspaceSession = (before.lastWorkspaceSession ?? []).map((entry) =>
          entry.kind === "remote" && entry.workspacePath === workspaceB
            ? { ...entry, lastOpenedAt: Date.now() - STALE_AGE_MS }
            : entry,
        );
        expect(
          lastWorkspaceSession.some(
            (entry) =>
              entry.kind === "remote" &&
              entry.workspacePath === workspaceB &&
              entry.lastOpenedAt < Date.now() - 7 * 24 * 60 * 60_000,
          ),
        ).toBe(true);
        const active = before.lastActiveWorkspace;
        if (active?.kind !== "remote" || active.workspacePath !== workspaceB)
          throw new Error("Missing active remote directory B");
        const lastActiveWorkspace = { ...active, lastOpenedAt: Date.now() - STALE_AGE_MS };
        await seedSettings({ lastWorkspaceSession, lastActiveWorkspace });
        facts.activeSeeded = lastActiveWorkspace;
        facts.seeded = lastWorkspaceSession;
      },
    });
    await waitForRendererAfterColdRestart(CASE_MARKER);

    const restoredB = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: tabB.workspaceIdentity!,
      expectedPath: workspaceB,
      requireActive: false,
    });
    // The automatic recovery of B has been completed, and the subsequent opening of A cannot pretend to be evidence of automatic recovery.
    await openWorkspaceDraftFromSidebar(workspaceA);
    const restoredA = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: tabA.workspaceIdentity!,
      expectedPath: workspaceA,
      requireActive: false,
    });
    facts.restored = { restoredA, restoredB };
    expect(restoredA.remoteSessionId).not.toBe(tabA.remoteSessionId);
    expect(restoredB.remoteSessionId).not.toBe(tabB.remoteSessionId);
    expect(await readHostProcesses()).toHaveLength(1);
  });
});
