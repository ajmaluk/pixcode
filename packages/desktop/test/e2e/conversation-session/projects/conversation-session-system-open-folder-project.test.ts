import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { ServiceChannels } from "@pixcode/shared";
import type { VirtualProject } from "@pixcode/services";
import {
  getE2EAppDataPaths,
  waitForDefaultWorkspaceReady,
  waitForWorkspaceApp,
} from "#e2e/helpers/desktop-app";
import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";
import {
  installHandoffRpcProbe,
  callHandoffHost,
  restoreHandoffProbes,
} from "#e2e/helpers/remote-project-handoff-probe";

async function openFolder(path: string) {
  // Use Explorer's argv entry to keep the real Main → preload → Root → Host project saving link.
  await browser.electron.execute((electron, folder) => {
    electron.app.emit("second-instance", {}, ["PixCode.exe", "--open-workspace", folder], "", {});
  }, path);
}
async function draft() {
  return browser.execute(() => {
    const target = window as Window & {
      __pixcodeTabStoreE2E?: { getState(): { activeWorkspacePath: string | null } };
      __pixcodeSessionStoreE2E?: {
        getState(): {
          getWorkspaceState(path: string): {
            activeTaskId: string | null;
            draftProjectId?: string | null;
          };
        };
      };
    };
    const path = target.__pixcodeTabStoreE2E?.getState().activeWorkspacePath;
    const state = path
      ? target.__pixcodeSessionStoreE2E?.getState().getWorkspaceState(path)
      : undefined;
    return { path, projectId: state?.draftProjectId, taskId: state?.activeTaskId };
  });
}
const readProjects = () =>
  callHandoffHost<VirtualProject[]>(ServiceChannels.Project, "readProjects");
async function expectProjectDraft(path: string, id?: string) {
  await waitForWorkspaceApp(path, 30_000);
  await browser.waitUntil(
    async () => {
      const state = await draft();
      return (
        state.path === path &&
        Boolean(state.projectId) &&
        (!id || state.projectId === id) &&
        !state.taskId
      );
    },
    { timeout: 30_000, timeoutMsg: "System directory was not bound to the project draft" },
  );
  const project = (await readProjects()).find(
    (item) => item.id === id || item.roots.some((root) => root.rootPath === path),
  );
  expect(project).toBeDefined();
  expect((await draft()).projectId).toBe(project!.id);
  await $('[data-testid="composer-workspace-trigger"]').waitForDisplayed();
  await browser.waitUntil(
    async () =>
      (await $('[data-testid="composer-workspace-trigger"]').getText()).includes(project!.name),
    { timeout: 10_000, timeoutMsg: "Project name did not show in the draft selector" },
  );
  return project!;
}

describe("Open project in system directory", () => {
  const root = join(getE2EAppDataPaths().homeDir, "system-open-folder");
  // The non-ASCII folder name is functional path fixture data.
  const warm = join(root, "Folder 中文 & space");
  const extra = join(root, "extra");
  const cold = join(root, "Cold project");
  before(async () => {
    await Promise.all([warm, extra, cold].map((path) => mkdir(path, { recursive: true })));
    await waitForDefaultWorkspaceReady(30_000);
    await installHandoffRpcProbe();
  });
  after(async () => {
    await restoreHandoffProbes();
    // The directory belongs to the isolated HOME; it will be cleaned up by the runner after Main/Host exits to avoid competition with running writes.
  });
  it("OFP02/OFP03: Create and reuse on the fly, retain existing project names and roots", async () => {
    await openFolder(warm);
    const created = await expectProjectDraft(warm);
    await callHandoffHost(ServiceChannels.Project, "saveProject", [
      { id: created.id, name: "Existing project", roots: [warm, extra], primaryRoot: warm },
    ]);
    await openFolder(extra);
    await expectProjectDraft(extra, created.id);
    await openFolder(warm);
    await openFolder(warm);
    const reused = await expectProjectDraft(warm, created.id);
    expect(reused.name).toBe("Existing project");
    expect(reused.roots.map((entry) => entry.rootPath)).toEqual([warm, extra]);
    expect(
      (await readProjects()).filter((item) => item.roots.some((entry) => entry.rootPath === warm)),
    ).toHaveLength(1);
    await browser.saveScreenshot(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "OFP02-project-reused.png"),
    );
  });
  it("OFP01: argv cold start creates the project first and then initializes the draft", async function () {
    this.timeout(180_000);
    const capabilities = browser.requestedCapabilities as WebdriverIO.Capabilities & {
      "goog:chromeOptions"?: { args?: string[] };
    };
    const options = capabilities["goog:chromeOptions"] ?? {};
    capabilities["goog:chromeOptions"] = {
      ...options,
      args: [...(options.args ?? []), `--open-workspace=${cold}`],
    };
    await restoreHandoffProbes();
    await reloadElectronSessionPreservingBrowserProfile(browser);
    await waitForWorkspaceApp(cold, 30_000);
    await installHandoffRpcProbe();
    expect(new URL(await browser.getUrl()).searchParams.get("initialWorkspacePath")).toBe(cold);
    await expectProjectDraft(cold);
    expect(
      (await readProjects()).filter((item) => item.roots.some((entry) => entry.rootPath === cold)),
    ).toHaveLength(1);
    await browser.saveScreenshot(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "OFP01-cold-project.png"),
    );
  });
});
