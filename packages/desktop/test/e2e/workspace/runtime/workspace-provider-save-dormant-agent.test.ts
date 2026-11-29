import { dirname } from "node:path";
import {
  TID_MODEL_PROVIDER_API_KEY_INPUT,
  TID_MODEL_PROVIDER_NAV_ITEM,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  readModelProviders,
  setInputValueByTestIdDom,
  waitForWorkspaceApp,
} from "#e2e/helpers/desktop-app";
import { UPSTREAM_PROVIDER_ID, UPSTREAM_PROVIDER_NAV_KEY } from "#e2e/helpers/upstream-provider";
import {
  PASSIVE_AGENT_STARTUP_SCENARIO,
  getPassiveAgentStartupWorkspacePaths,
} from "#e2e/helpers/passive-agent-startup-fixture";
import {
  isMainRendererUrl,
  isResourceManagerUrl,
  openResourceManager,
  switchToElectronRendererTarget,
  waitForResourceManagerReady,
} from "#e2e/helpers/resource-manager";
import { sel } from "#e2e/helpers/selectors";
import {
  assertStableAgentSelection,
  pickWorkspacePaths,
  waitForActiveWorkspacePath,
  waitForRestoredProjects,
} from "#e2e/helpers/workspace-agent-warmup";

describe("Provider saves and does not start dormant workspace Agent", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("TSL36: 9 restored workspaces only retain the original 1 Agent PID after saving the provider once", async function () {
    this.timeout(150_000);
    const workspacePaths = getPassiveAgentStartupWorkspacePaths(
      dirname(DEFAULT_WORKSPACE),
      PASSIVE_AGENT_STARTUP_SCENARIO.workspaceCount,
    );
    const activeWorkspacePath = workspacePaths[PASSIVE_AGENT_STARTUP_SCENARIO.activeWorkspaceIndex];
    if (!activeWorkspacePath) throw new Error("The startup fixture is missing an active workspace");
    const expectedWarmupWorkspacePaths = pickWorkspacePaths(
      workspacePaths,
      PASSIVE_AGENT_STARTUP_SCENARIO.expectedWarmupWorkspaceIndexes,
    );

    await waitForWorkspaceApp(activeWorkspacePath, 30_000);
    await waitForActiveWorkspacePath(activeWorkspacePath);
    await waitForRestoredProjects(workspacePaths);

    await openResourceManager();
    await switchToElectronRendererTarget(isResourceManagerUrl);
    await waitForResourceManagerReady();
    const beforeSave = await assertStableAgentSelection(
      workspacePaths,
      expectedWarmupWorkspacePaths,
    );

    await switchToElectronRendererTarget(isMainRendererUrl);
    await saveUpstreamApiKeyThroughSettings(`e2e-provider-save-${Date.now()}`);

    await switchToElectronRendererTarget(isResourceManagerUrl);
    // Bug regression: old provider synchronization will start 6 dormant workspaces in series; the observation window must be covered
    // The measured 10 seconds to start the storm cannot only read the number of instantaneous processes after the save button is clicked.
    await browser.pause(10_000);
    const afterSave = await assertStableAgentSelection(
      workspacePaths,
      expectedWarmupWorkspacePaths,
    );
    expect(afterSave).toEqual(beforeSave);
  });
});

async function saveUpstreamApiKeyThroughSettings(nextApiKey: string): Promise<void> {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
    timeout: 15_000,
    timeoutMsg: "Settings entry button was not found",
  });
  await $(sel(TID_SETTINGS_PAGE)).waitForDisplayed({ timeout: 15_000 });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "modelProvider"), {
    timeout: 15_000,
    timeoutMsg: "Settings page did not show the model providers section entry",
  });
  await clickTestIdByDom(testId(TID_MODEL_PROVIDER_NAV_ITEM, UPSTREAM_PROVIDER_NAV_KEY), {
    timeout: 30_000,
    timeoutMsg: "Settings page did not show the upstream E2E provider",
  });

  await setInputValueByTestIdDom(TID_MODEL_PROVIDER_API_KEY_INPUT, nextApiKey, {
    timeout: 15_000,
    timeoutMsg: "Upstream E2E provider API key input did not appear",
  });
  await browser.waitUntil(
    async () =>
      (await readModelProviders()).some(
        (provider) => provider.id === UPSTREAM_PROVIDER_ID && provider.apiKey === nextApiKey,
      ),
    {
      timeout: 30_000,
      timeoutMsg: "provider API key save was not persisted",
    },
  );
}
