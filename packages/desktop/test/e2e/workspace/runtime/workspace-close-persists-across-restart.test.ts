import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  getE2EAppDataPaths,
  seedSettings,
  waitForDefaultWorkspaceReady,
} from "#e2e/helpers/desktop-app";
import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";
import {
  selectNativeProjectDirectories,
  openProjectMenuAction,
  projectSectionSelector,
  waitForProjectRow,
  waitForProjectRowGone,
} from "#e2e/helpers/project-sidebar";

describe("project removal persists across restart E2E", () => {
  const { homeDir } = getE2EAppDataPaths();
  const closedWorkspacePath = join(homeDir, "PixCodeProjectClosed");

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
    await rm(closedWorkspacePath, { recursive: true, force: true });
  });

  it("WCP01: After deleting a project, full restart is not resurrected by old workspace settings", async function () {
    this.timeout(240_000);
    await waitForDefaultWorkspaceReady(30_000);
    await mkdir(closedWorkspacePath, { recursive: true });
    await $('[data-testid="project-section"]').moveTo();
    await $('[data-testid="virtual-project-add"]').click();
    await $('[data-testid="virtual-project-name"]').setValue("PixCodeProjectClosed");
    await selectNativeProjectDirectories([closedWorkspacePath]);
    await $('[data-testid="virtual-project-save"]').click();
    await $('[data-testid="project-folder-trust-confirm"]').waitForDisplayed();
    await $('[data-testid="project-folder-trust-confirm"]').click();
    await waitForProjectRow(closedWorkspacePath);
    const projectId = await $(projectSectionSelector(closedWorkspacePath)).getAttribute(
      "data-project-id",
    );
    await openProjectMenuAction(closedWorkspacePath, "delete");
    await waitForProjectRowGone(closedWorkspacePath);

    const readDeletedProject = () => {
      const db = new DatabaseSync(join(homeDir, ".pixcode/v2/tasks-index.sqlite"), {
        readOnly: true,
      });
      try {
        return db
          .prepare("SELECT project_id, deleted_at FROM projects WHERE project_id=?")
          .get(projectId);
      } finally {
        db.close();
      }
    };
    expect(Number(readDeletedProject()?.deleted_at)).toBeGreaterThan(0);
    // Reason: The project ownership is migrated by the Host once; the directory snapshot of the old settings cannot regenerate the deleted entry during restart.
    await reloadElectronSessionPreservingBrowserProfile(browser, {
      afterElectronProcessExit: async () => {
        await seedSettings({
          lastWorkspaceSession: [
            { kind: "local", workspacePath: DEFAULT_WORKSPACE },
            { kind: "local", workspacePath: closedWorkspacePath },
          ],
          lastActiveTabIndex: 0,
        });
      },
    });
    // A cold start allows entry into drafts of unselected projects; the project list is the acceptance boundary for "no resurrection".
    await waitForProjectRow(DEFAULT_WORKSPACE);
    await waitForProjectRowGone(closedWorkspacePath);
    expect(Number(readDeletedProject()?.deleted_at)).toBeGreaterThan(0);
    // Refresh and then trigger renderer recovery to prove that it is not just the first frame that is not displayed.
    await browser.refresh();
    await waitForProjectRow(DEFAULT_WORKSPACE);
    await waitForProjectRowGone(closedWorkspacePath);
  });
});
