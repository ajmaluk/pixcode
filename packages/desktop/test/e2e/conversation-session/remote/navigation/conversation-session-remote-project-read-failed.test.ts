import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { clearAppData, DEFAULT_WORKSPACE } from "#e2e/helpers/desktop-app";
import { projectSectionSelector } from "#e2e/helpers/project-sidebar";
import {
  execInRemoteContainer,
  readRemoteDockerContainer,
} from "#e2e/helpers/remote-docker-target";
import {
  breakSessionDatabase,
  restoreSessionDatabase,
} from "#e2e/helpers/remote-session-database-fault";
import {
  connectSSHWorkspace,
  readRemoteTabSnapshot,
  readSSHRuntimeConfig,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";
import { selectTaskOrganizeMode } from "#e2e/helpers/workspace-agent-warmup";

const MARKER = "E2E_REMOTE_PROJECT_READ_FAILED";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/remote-project-read-failed",
);
const FAILED_LABELS = ["连接失败", "Connection failed"];

/** Close the project tab: This project will no longer be registered when reconnecting the device, leaving only the sidebar to read this registration path. */
async function closeWorkspaceTab(workspaceIdentity: string): Promise<void> {
  await browser.execute((identity) => {
    const store = (
      window as Window & {
        __pixcodeTabStoreE2E?: {
          getState(): {
            tabs: Array<{ id: string; workspaceIdentity?: string }>;
            closeTab(id: string, origin?: "user-close"): void;
          };
        };
      }
    ).__pixcodeTabStoreE2E;
    const tab = store?.getState().tabs.find((item) => item.workspaceIdentity === identity);
    if (!store || !tab) throw new Error(`Missing remote workspace tab: ${identity}`);
    store.getState().closeTab(tab.id, "user-close");
  }, workspaceIdentity);
  await browser.waitUntil(
    async () => (await readRemoteTabSnapshot(workspaceIdentity)).workspaceIdentity === null,
    { timeout: 30_000, timeoutMsg: `${MARKER}: Remote project tab did not close` },
  );
}

/** Sidebar reading is triggered by events; window focus is the existing re-reading entry of the product, and no new polling is added. */
async function refreshSidebarByFocus(): Promise<void> {
  await browser.execute(() => window.dispatchEvent(new Event("focus")));
}

describe(`${MARKER}: device online but project read failed`, () => {
  let container: string | undefined;
  const facts: Record<string, unknown> = {};
  after(async () => {
    if (container) await restoreSessionDatabase(container);
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "read-failed.json"), JSON.stringify(facts, null, 2));
    await clearAppData();
  });

  it("RDUX-SIDEBAR-READ-FAILED / VPR07 Reading failure displays the connection failure and the reason. Deleted items are not reappeared in the cache. After recovery, they are back online.", async function () {
    this.timeout(15 * 60_000);
    const config = readSSHRuntimeConfig(MARKER);
    container = readRemoteDockerContainer(MARKER);
    await prepareV4ConversationE2E({ skipProvider: true });
    const kept = await connectSSHWorkspace({
      caseMarker: MARKER,
      config,
      workspacePath: config.workspacePaths[0],
    });
    const removed = await connectSSHWorkspace({
      caseMarker: MARKER,
      config,
      workspacePath: config.workspacePaths[1],
    });
    await selectTaskOrganizeMode(["项目", "Project"]);
    const localRow = $(`${projectSectionSelector(DEFAULT_WORKSPACE)}[data-project-host="local"]`);
    await localRow.waitForDisplayed({ timeout: 30_000 });
    const localProjectId = await localRow.getAttribute("data-project-id");
    facts.localProjectId = localProjectId;
    const keptRow = $(`[data-project-workspace-identity="${kept.workspaceIdentity}"]`);
    await keptRow.waitForDisplayed({ timeout: 30_000 });
    const removedRow = $(`[data-project-workspace-identity="${removed.workspaceIdentity}"]`);
    await removedRow.waitForDisplayed({ timeout: 30_000 });

    // VPR07: Online deletion only soft-delete the remote project and retain the local entry. Refresh writes the deleted status into the entry cache.
    await removedRow.$('[data-testid="virtual-project-row"]').click({ button: "right" });
    await $('[data-testid="virtual-project-delete"]').click();
    await removedRow.waitForExist({ reverse: true, timeout: 30_000 });

    // Remote identity registration is cached by physical connection (a13711c127), and rereading on the same connection will not open the session library again.
    // First close the project tab (the open project will no longer be registered when the connection is restored), then disconnect the dev SSH session on the remote end,
    // Change the physical connection by automatic recovery; then the damaged library is actually opened when the sidebar is read and re-registered, and the device itself is still online.
    // Manual "connection" will register the device directory once and fail directly. It cannot be used to create "device online, project reading failed".
    await closeWorkspaceTab(kept.workspaceIdentity!);
    await keptRow.waitForDisplayed({ timeout: 30_000 });
    await breakSessionDatabase(container);
    await execInRemoteContainer(container, ["pkill", "-f", "sshd: dev"], { user: "0" });
    const status = keptRow.$('[data-testid="project-status-label"]');
    // Before the repair, the read failure was discarded, the device was online but the project was not resolved, and "Connecting" was always displayed in the line.
    await browser.waitUntil(
      async () => {
        await refreshSidebarByFocus();
        return (await status.isExisting()) && FAILED_LABELS.includes(await status.getText());
      },
      {
        timeout: 120_000,
        interval: 2_000,
        timeoutMsg: `${MARKER}: Connection failure was not shown after the project read failed`,
      },
    );
    facts.statusLabel = await status.getText();
    // The device connection itself is OK; the failure only comes from project reads, not writing back device status.
    expect(await keptRow.getAttribute("data-connection-state")).toBe("online");
    expect(await localRow.isDisplayed()).toBe(true);
    expect(await localRow.getAttribute("data-project-id")).toBe(localProjectId);
    facts.localProjectVisibleDuringFailure = true;
    // Before the repair, the rollback cache hard-coded deleted items as undeleted, and it would reappear as a failed row when the read failed.
    expect(await removedRow.isExisting()).toBe(false);

    await keptRow.$('[data-testid="virtual-project-toggle"]').moveTo();
    const failure = $(
      '[data-testid="remote-identity-details"] [data-testid="remote-connection-failure"]',
    );
    await failure.waitForDisplayed({ timeout: 10_000 });
    facts.failureDetails = await failure.getText();
    expect(await failure.$('[data-testid="remote-connection-copy-error"]').isDisplayed()).toBe(
      true,
    );
    // The original text of the specification requirements has been copied and cannot be misjudged because the details only show wrong classification.
    // Replace the old value of the clipboard first to avoid false passing caused by copying the same error in the last test; read the real system clipboard.
    const previousClipboard = await browser.electron.execute((electron) =>
      electron.clipboard.readText(),
    );
    try {
      await browser.electron.execute(
        (electron, text) => electron.clipboard.writeText(text),
        MARKER,
      );
      await failure.$('[data-testid="remote-connection-copy-error"]').click();
      await browser.waitUntil(
        async () =>
          (await browser.electron.execute((electron) => electron.clipboard.readText())).includes(
            "file is not a database",
          ),
        {
          timeout: 10_000,
          timeoutMsg: `${MARKER}: System clipboard does not contain this database read error`,
        },
      );
      facts.copiedError = await browser.electron.execute((electron) =>
        electron.clipboard.readText(),
      );
      expect(facts.copiedError).toContain("file is not a database");
    } finally {
      await browser.electron.execute(
        (electron, text) => electron.clipboard.writeText(text),
        previousClipboard,
      );
    }
    await mkdir(artifactDir, { recursive: true });
    await browser.saveScreenshot(resolve(artifactDir, "read-failed-details.png"));
    const outside = await browser.execute(() => ({ x: innerWidth - 24, y: 24 }));
    await browser.action("pointer").move(outside).perform();
    await $('[data-testid="remote-identity-details"]').waitForDisplayed({ reverse: true });

    await restoreSessionDatabase(container);
    await refreshSidebarByFocus();
    await status.waitForExist({
      reverse: true,
      timeout: 60_000,
      timeoutMsg: `${MARKER}: Project row did not return online after recovery`,
    });
    expect(await localRow.isDisplayed()).toBe(true);
    expect(await localRow.getAttribute("data-project-id")).toBe(localProjectId);
    facts.localProjectVisibleAfterRecovery = true;
    expect(await removedRow.isExisting()).toBe(false);
    await browser.saveScreenshot(resolve(artifactDir, "read-failed-recovered.png"));
  });
});
