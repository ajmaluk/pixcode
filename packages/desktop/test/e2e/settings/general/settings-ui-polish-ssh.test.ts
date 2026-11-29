import { DEFAULT_WORKSPACE, clearAppData, waitForWorkspaceApp } from "#e2e/helpers/desktop-app";
import {
  assertNoRemoteModelProviderSyncAction,
  openModelProviderSettings,
} from "#e2e/helpers/settings-model-provider-boundary";
import { connectSSHWorkspace, readSSHRuntimeConfig } from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

// The Linux queue is assigned an isolated SSH target according to the spec; there is another entry for local use cases, and this target is not required for default regression.
describe("Setting page UI polish E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  beforeEach(async () => {
    await prepareV4ConversationE2E({ skipProvider: true });
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30_000);
  });

  it("MP-UI-05-remote: The configuration synchronization entry is not displayed in the remote workspace.", async function () {
    this.timeout(10 * 60_000);
    const config = readSSHRuntimeConfig("MP-UI-05-remote");
    await connectSSHWorkspace({
      caseMarker: "MP-UI-05-remote",
      config,
      workspacePath: config.workspacePaths[0],
    });
    await openModelProviderSettings();

    await assertNoRemoteModelProviderSyncAction();
  });
});
