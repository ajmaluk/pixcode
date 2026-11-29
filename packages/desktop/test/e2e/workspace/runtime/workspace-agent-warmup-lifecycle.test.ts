import { dirname } from "node:path";
import { DEFAULT_WORKSPACE, clearAppData, waitForWorkspaceApp } from "#e2e/helpers/desktop-app";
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
import {
  assertStableAgentSelection,
  openWorkspaceDraftFromSidebar,
  pickWorkspacePaths,
  waitForActiveWorkspacePath,
  waitForRestoredProjects,
} from "#e2e/helpers/workspace-agent-warmup";

describe("workspace Agent warm-up life cycle", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("TSL31: renderer reload reuses the original Agent PID, and only adds 1 after explicitly opening other workspaces", async function () {
    this.timeout(120_000);
    const workspacePaths = getPassiveAgentStartupWorkspacePaths(
      dirname(DEFAULT_WORKSPACE),
      PASSIVE_AGENT_STARTUP_SCENARIO.workspaceCount,
    );
    const activeWorkspacePath = workspacePaths[PASSIVE_AGENT_STARTUP_SCENARIO.activeWorkspaceIndex];
    const explicitWorkspacePath =
      workspacePaths[PASSIVE_AGENT_STARTUP_SCENARIO.explicitWorkspaceIndex];
    if (!activeWorkspacePath || !explicitWorkspacePath) {
      throw new Error("The startup fixture is missing an active or explicitly opened workspace");
    }
    const startupWarmupWorkspacePaths = pickWorkspacePaths(
      workspacePaths,
      PASSIVE_AGENT_STARTUP_SCENARIO.expectedWarmupWorkspaceIndexes,
    );

    await waitForWorkspaceApp(activeWorkspacePath, 30_000);
    await waitForActiveWorkspacePath(activeWorkspacePath);
    await waitForRestoredProjects(workspacePaths);

    await openResourceManager();
    await switchToElectronRendererTarget(isResourceManagerUrl);
    await waitForResourceManagerReady();
    const beforeReload = await assertStableAgentSelection(
      workspacePaths,
      startupWarmupWorkspacePaths,
    );

    await switchToElectronRendererTarget(isMainRendererUrl);
    // Renderer reload should only re-hook the MessagePort for the surviving Host, and cannot re-run InitLocal or copy the Agent.
    await browser.execute(() => window.location.reload());
    await waitForActiveWorkspacePath(activeWorkspacePath);
    await waitForRestoredProjects(workspacePaths);

    await switchToElectronRendererTarget(isResourceManagerUrl);
    await waitForResourceManagerReady();
    const afterReload = await assertStableAgentSelection(
      workspacePaths,
      startupWarmupWorkspacePaths,
    );
    expect(afterReload).toEqual(beforeReload);

    await switchToElectronRendererTarget(isMainRendererUrl);
    await openWorkspaceDraftFromSidebar(explicitWorkspacePath);

    const expectedAfterExplicitOpen = [...startupWarmupWorkspacePaths, explicitWorkspacePath];
    await switchToElectronRendererTarget(isResourceManagerUrl);
    await assertStableAgentSelection(workspacePaths, expectedAfterExplicitOpen);
  });
});
