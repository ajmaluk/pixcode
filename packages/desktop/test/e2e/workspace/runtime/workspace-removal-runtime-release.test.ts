import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { clearAppData, getE2EAppDataPaths, waitForWorkspaceApp } from "#e2e/helpers/desktop-app";
import { openProjectMenuAction, waitForProjectRowGone } from "#e2e/helpers/project-sidebar";
import { getPassiveAgentStartupWorkspacePaths } from "#e2e/helpers/passive-agent-startup-fixture";
import {
  openWorkspaceDraftFromSidebar,
  waitForRestoredProjects,
} from "#e2e/helpers/workspace-agent-warmup";
import { selectUpstreamModel, selectUpstreamThoughtLevel } from "#e2e/helpers/upstream-provider";
import {
  getV4PaneSnapshot,
  sendV4Prompt,
  waitForV4ComposerText,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
} from "#e2e/helpers/v4-conversation";
import {
  collectProcessTreeByRootPids,
  listSystemProcesses,
} from "#e2e/helpers/e2e-process-cleanup";

const MARKER = "E2E_WORKSPACE_REMOVAL_RUNTIME_RELEASE";
const REPLY = "WRL_HISTORY_PRESERVED";

describe("Project soft deletion and application exit E2E", () => {
  after(async () => {
    await clearAppData();
  });

  it("WRL01: Delete the project to retain the session, and release the process tree and directory occupation after exiting", async function () {
    this.timeout(150000);
    const { homeDir } = getE2EAppDataPaths();
    const workspacePaths = getPassiveAgentStartupWorkspacePaths(homeDir, 2);
    const removable = workspacePaths[0];
    const active = workspacePaths[1];
    if (!removable || !active) throw new Error("WRL01: missing workspace fixture");
    await writeFile(join(removable, "wrl-lock-probe.txt"), "runtime release probe", "utf8");
    await waitForWorkspaceApp(active, 30000);
    await waitForRestoredProjects(workspacePaths, 30000);
    await openWorkspaceDraftFromSidebar(removable);
    // This example uses two dedicated directories and cannot call the universal preparation entry that forces waiting for the default PixCodeProject.
    await selectUpstreamModel();
    await selectUpstreamThoughtLevel();
    await sendV4Prompt(`${MARKER}: reply exactly ${REPLY}`);
    await waitForV4ComposerText("", "WRL01 first input was not accepted");
    await waitForV4AssistantMessageContaining(REPLY);
    await waitForV4ConversationState(
      (state) => state.state === "idle",
      "WRL01 history did not finish",
    );
    const taskId = (await getV4PaneSnapshot()).sessionId;
    if (!taskId || taskId === "draft") throw new Error("WRL01: real session was not created");

    // Currently deletion only soft deletes the project container; the old use case required the Agent to be zeroed immediately, confusing container and session lifecycles.
    await openProjectMenuAction(removable, "delete", { timeout: 30000 });
    await waitForProjectRowGone(removable, { timeout: 30000 });
    // Confirmation is not required for deleting items after a completed task, and the contents of the currently open session should remain readable.
    await waitForV4AssistantMessageContaining(REPLY);
    expect((await getV4PaneSnapshot()).sessionId).toBe(taskId);

    const mainPid = await browser.electron.execute(() => process.pid);
    const treePids = collectProcessTreeByRootPids(await listSystemProcesses(), [mainPid]).map(
      (item) => item.pid,
    );
    expect(treePids).toContain(mainPid);
    await browser.electron.execute((electron) => electron.app.quit());
    // Runtime evidence: Main exited but left Z/<defunct> pending until the ChromeDriver DELETE session is recycled.
    // kill(pid, 0) will treat the zombie process as alive; it no longer has a directory handle and waits according to the real process status, and cannot be forcibly killed and turned green.
    await browser.waitUntil(
      async () => {
        const remaining = (await listSystemProcesses()).filter(
          (item) => treePids.includes(item.pid) && !item.command.endsWith("<defunct>"),
        );
        return remaining.length === 0;
      },
      {
        timeout: 15000,
        interval: 100,
        timeoutMsg: "WRL01: active processes remain after the app quit",
      },
    );
    if (process.platform !== "win32") {
      const state = await promisify(execFile)("ps", [
        "-p",
        treePids.join(","),
        "-o",
        "pid=,ppid=,stat=,command=",
      ]).then(
        (result) => result.stdout,
        () => "All tracked processes have been reclaimed",
      );
      await writeFile(join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "quit-process-state.txt"), state);
    }
    const renamed = `${removable}-renamed`;
    // The process only operates once after exiting the barrier, and renaming and retrying are prohibited to cover up unreleased resources.
    await rename(removable, renamed);
    await rm(renamed, { recursive: true });
  });
});
