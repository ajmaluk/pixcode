import { parseRemoteWorkspaceIdentity } from "@pixcode/shared";
import { clearAppData, readSettings } from "#e2e/helpers/desktop-app";
import {
  connectRemoteSourceFromSettings,
  disconnectRemoteSource,
} from "#e2e/helpers/remote-project-actions";
import {
  connectSSHWorkspace,
  readSSHRuntimeConfig,
  readHostProcesses,
  openSSHSourceDirectory,
  selectSSHRemoteDirectory,
  waitForSSHDirectoryStep,
  waitForRemoteTab,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_R3_DEVICE_ROW";

describe(`${CASE_MARKER}: settings-page device state and project selection after connecting`, () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("R3A-UI-01 The project is retained after the setting page is disconnected; when reconnected, it remains in the device management, selecting B for the project entry does not overwrite A, and does not create a remote project-less chat", async function () {
    this.timeout(10 * 60_000);
    const config = readSSHRuntimeConfig(CASE_MARKER);
    await prepareV4ConversationE2E({ skipProvider: true });
    const hosts = await readHostProcesses();
    const [pathA, pathB] = config.workspacePaths;
    const a = await connectSSHWorkspace({ config, caseMarker: CASE_MARKER, workspacePath: pathA });
    const sourceId = parseRemoteWorkspaceIdentity(a.workspaceIdentity!)?.sourceServerId;
    if (!sourceId) throw new Error("First connection is missing the Source identity");
    await disconnectRemoteSource(sourceId, CASE_MARKER);
    const row = $(`[data-project-workspace-identity="${a.workspaceIdentity}"]`);
    await browser.waitUntil(
      async () => (await row.getAttribute("data-connection-state")) === "offline",
      { timeout: 30_000 },
    );
    expect(await row.isDisplayed()).toBe(true);
    await connectRemoteSourceFromSettings(sourceId, CASE_MARKER);
    // RDUX-27: Setting up a successful connection will stay in the device management and no longer enter the project selection directory.
    await $(
      `[data-source-server-card="${sourceId}"] [data-remote-connection-status="online"]`,
    ).waitForDisplayed({ timeout: 60000 });
    expect(await $('[data-testid="settings-page"]').isDisplayed()).toBe(true);
    expect(await $('[data-testid="virtual-project-name"]').isExisting()).toBe(false);
    // Update the online card first, and then close the wizard after the connection completion callback; wait until it is actually completed to avoid late navigation covering "return to the workspace".
    expect(await waitForSSHDirectoryStep(CASE_MARKER)).toBe("closed");
    await openSSHSourceDirectory(config, CASE_MARKER);
    expect(await waitForSSHDirectoryStep(CASE_MARKER)).toBe("directory");
    await selectSSHRemoteDirectory(pathB, CASE_MARKER);
    const b = await waitForRemoteTab({ caseMarker: CASE_MARKER, expectedPath: pathB });
    expect(parseRemoteWorkspaceIdentity(b.workspaceIdentity!)?.sourceServerId).toBe(sourceId);
    expect(b.workspaceIdentity).not.toBe(a.workspaceIdentity);
    const restoredA = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: a.workspaceIdentity!,
      expectedPath: pathA,
      requireActive: false,
    });
    expect(restoredA.remoteSessionId).not.toBe(a.remoteSessionId);
    const settings = await readSettings();
    expect(
      settings.lastWorkspaceSession?.filter(
        (entry) => entry.kind === "remote" && entry.workspacePurpose === "conversation",
      ),
    ).toEqual([]);
    expect(
      settings.sourceServers?.filter((source) => source.sourceServerId === sourceId),
    ).toHaveLength(1);
    expect(await readHostProcesses()).toEqual(hosts);
  });
});
