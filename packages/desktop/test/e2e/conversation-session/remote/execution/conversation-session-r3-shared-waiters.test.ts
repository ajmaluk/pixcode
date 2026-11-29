import { DatabaseSync } from "node:sqlite";
import { selectTaskOrganizeMode } from "#e2e/helpers/workspace-agent-warmup";
import { createStallableTcpProxy as createStallableProxy } from "#e2e/helpers/ssh-stallable-proxy";
import {
  disconnectRemoteSource,
  requestRemoteProjectConnection,
} from "#e2e/helpers/remote-project-actions";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseRemoteWorkspaceIdentity } from "@pixcode/shared";
import { TID_SETTINGS_BACK_BUTTON } from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  getE2EAppDataPaths,
  readSettings,
} from "#e2e/helpers/desktop-app";
import { removeRemoteProjectEntry } from "#e2e/helpers/ssh-remote-lifecycle";
import {
  connectSSHWorkspace,
  openSSHRemoteDialog,
  fillSSHPasswordSettings,
  clickLastEnabledSSHDialogButton,
  openSSHSourceDirectory,
  readHostProcesses,
  readRemoteTabSnapshot,
  readSSHRuntimeConfig,
  runSSHCommand,
  selectSSHRemoteDirectory,
  waitForRemoteTab,
  waitForSSHDirectoryStep,
  type SSHConnectionConfig,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_R3_SHARED_WAITERS";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-shared-waiters",
);

async function readHostConnectRequests(): Promise<Set<string>> {
  const directory = process.env.PIXCODE_E2E_RUNTIME_LOG_DIR;
  if (!directory) throw new Error(`${CASE_MARKER}: Missing log directory for this worker`);
  const files = (await readdir(directory)).filter((name) => name.endsWith(".log"));
  const ids = new Set<string>();
  for (const content of await Promise.all(
    files.map((name) => readFile(join(directory, name), "utf8")),
  )) {
    for (const line of content.split("\n").slice(0, -1)) {
      const match = /connecting window-scoped remote source, requestId=([^,\s]+), target=.+$/u.exec(
        line,
      );
      if (match) ids.add(match[1]!);
    }
  }
  return ids;
}

describe(`${CASE_MARKER}: multiple waiters for the same target and removal of a connecting-project entry`, () => {
  let proxy: Awaited<ReturnType<typeof createStallableProxy>> | null = null;
  const facts: Record<string, unknown> = {};

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "shared-waiters.json"), JSON.stringify(facts, null, 2));
    await proxy?.close().catch(() => undefined);
    proxy = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("R3A-CON-04 Canceling the wizard waiter will not cancel the original project connection; the B entrance will not be resurrected after being removed during the connection, and A will go online normally.", async function () {
    this.timeout(30 * 60_000);
    const direct = readSSHRuntimeConfig(CASE_MARKER);
    proxy = await createStallableProxy(direct);
    const proxied: SSHConnectionConfig = {
      host: direct.host,
      password: direct.password,
      port: proxy.port,
      username: direct.username,
    };
    const [workspaceA, workspaceB] = direct.workspacePaths;
    await prepareV4ConversationE2E({ skipProvider: true });
    const initialHosts = await readHostProcesses();

    // Online: Project a and project b share a Source connection (the same target).
    const tabA = await connectSSHWorkspace({
      caseMarker: CASE_MARKER,
      config: proxied,
      workspacePath: workspaceA,
    });
    const sourceId = parseRemoteWorkspaceIdentity(tabA.workspaceIdentity!)?.sourceServerId ?? "";
    await openSSHSourceDirectory(proxied, CASE_MARKER);
    await waitForSSHDirectoryStep(CASE_MARKER);
    await selectSSHRemoteDirectory(workspaceB, CASE_MARKER);
    const tabB = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedPath: workspaceB,
      timeoutMs: 120_000,
    });
    expect(parseRemoteWorkspaceIdentity(tabB.workspaceIdentity!)?.sourceServerId).toBe(sourceId);
    const projectAId = await $(
      `[data-project-workspace-identity="${tabA.workspaceIdentity}"]`,
    ).getAttribute("data-project-id");
    const projectBId = await $(
      `[data-project-workspace-identity="${tabB.workspaceIdentity}"]`,
    ).getAttribute("data-project-id");
    if (!projectAId || !projectBId) throw new Error(`${CASE_MARKER}: Missing project identity`);
    const entryPresent = (projectId: string) => {
      // node:sqlite only has synchronous connections; it only reads the membership after submission, and does not regard the navigation cache as the authority of the project entry.
      const db = new DatabaseSync(join(getE2EAppDataPaths().appDataDir, "tasks-index.sqlite"), {
        readOnly: true,
      });
      try {
        return Boolean(
          db
            .prepare("SELECT 1 FROM remote_project_entries WHERE host_id=? AND remote_project_id=?")
            .get(`remote:server:${sourceId}`, projectId),
        );
      } finally {
        db.close();
      }
    };
    expect(entryPresent(projectBId)).toBe(true);
    facts.online = {
      a: tabA.remoteSessionId,
      b: tabB.remoteSessionId,
      sharedSession: tabA.remoteSessionId === tabB.remoteSessionId,
      accepted: proxy.acceptedCount(),
    };

    // Explicit disconnect → new connection is suspended → click to reconnect: two workspaces a/b become waiters for the same target.
    await selectTaskOrganizeMode(["项目", "Project"]);

    await disconnectRemoteSource(sourceId!, CASE_MARKER, {
      workspaceIdentities: [tabA.workspaceIdentity!, tabB.workspaceIdentity!],
    });

    proxy.setStall(true);
    const acceptedBeforeReconnect = proxy.acceptedCount();
    await requestRemoteProjectConnection(tabA.workspaceIdentity!, CASE_MARKER);
    await browser.waitUntil(() => Promise.resolve(proxy!.pendingCount() > 0), {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Reconnect did not produce a stalled TCP connection`,
    });
    await browser.waitUntil(
      async () =>
        (await $(`[data-project-workspace-identity="${tabA.workspaceIdentity}"]`).getAttribute(
          "data-connection-state",
        )) === "connecting",
      { timeout: 15_000 },
    );
    facts.waiting = {
      status: "connecting",
      pendingConnections: proxy.pendingCount(),
      acceptedSinceReconnect: proxy.acceptedCount() - acceptedBeforeReconnect,
    };

    // The new project's connect action belongs to the Source; the independent setup wizard provides a cancelable second real waiter.
    const requestsBeforeWizard = await readHostConnectRequests();
    // The helper is entered from the project form by default; in this example, the waiter needs to be set independently, otherwise there will be no return button set after cancellation.
    await openSSHRemoteDialog(CASE_MARKER, { entry: "settings" });
    await $('[data-testid="settings-page"]').waitForDisplayed();
    await fillSSHPasswordSettings(proxied);
    await clickLastEnabledSSHDialogButton(CASE_MARKER);
    // The Host log then registers the logical waiter synchronously; canceling the IPC can only be processed after the handler gives up this time.
    // Wait for the request to arrive at the Host to avoid only canceling the front-end form that has not yet been submitted and mistakenly claiming that the shared waiter is overwritten.
    await browser.waitUntil(
      async () => {
        const requests = await readHostConnectRequests();
        return [...requests].some((id) => !requestsBeforeWizard.has(id));
      },
      { timeout: 15_000, timeoutMsg: `${CASE_MARKER}: Second waiter did not reach the Host` },
    );
    await browser.waitUntil(
      () =>
        browser.execute(() => {
          const button = [
            ...document.querySelectorAll<HTMLButtonElement>('[data-testid="ssh-dialog"] button'),
          ].find(
            (item) =>
              ["取消连接", "Cancel connection"].includes(item.innerText.trim()) && !item.disabled,
          );
          button?.click();
          return Boolean(button);
        }),
      { timeout: 15_000, timeoutMsg: `${CASE_MARKER}: Second wizard waiter has no cancel entry` },
    );
    await browser.waitUntil(
      () =>
        browser.execute(() => {
          const dialog = document.querySelector('[data-testid="ssh-dialog"]');
          return !dialog || /已取消|Cancelled/u.test(dialog.textContent ?? "");
        }),
      { timeout: 15_000, timeoutMsg: `${CASE_MARKER}: Wizard cancel did not complete` },
    );
    if (await $('[data-testid="ssh-dialog"]').isExisting()) {
      await $('[data-testid="ssh-dialog"]')
        .$('.//button[normalize-space(.)="关闭" or normalize-space(.)="Close"]')
        .click();
      await $('[data-testid="ssh-dialog"]').waitForExist({ reverse: true });
    }
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
    expect(proxy.pendingCount()).toBe(1);
    facts.cancelledWizardDidNotCancelProject = true;

    // The current contract only removes native membership. You can no longer use the tab-store user-close fallback to secretly close the running state.
    await removeRemoteProjectEntry(workspaceB, CASE_MARKER);
    const bEntryGone = !(await $(
      `[data-project-workspace-identity="${tabB.workspaceIdentity}"]`,
    ).isExisting());
    facts.closedBVia = "sidebar-entry-removal";
    const afterClose = await browser.execute((key) => {
      const row = document.querySelector<HTMLElement>(`[data-project-workspace-identity="${key}"]`);
      return row?.dataset.connectionState ?? null;
    }, tabA.workspaceIdentity!);
    const entriesAfterClose = (await readSettings()).lastWorkspaceSession ?? [];
    const bTabGone = !(await readRemoteTabSnapshot(tabB.workspaceIdentity!)).workspaceIdentity;
    facts.afterCloseB = {
      sourceStatus: afterClose,
      pendingConnections: proxy.pendingCount(),
      aEntryPresent: entryPresent(projectAId),
      bEntryPresent: entryPresent(projectBId),
      bRemovedFromSettings: !entriesAfterClose.some(
        (entry) => entry.kind === "remote" && entry.workspacePath === workspaceB,
      ),
      bEntryGone,
      bTabGone,
    };
    expect(facts.afterCloseB).toMatchObject({
      aEntryPresent: true,
      bEntryPresent: false,
      bEntryGone: true,
    });
    expect(proxy.pendingCount()).toBeGreaterThan(0);

    // The agent must retain the SSH banner; it should be restored upon releasing the original waiter and cannot rely on a manual retry to mask a cancellation or handshake failure.
    const released = proxy.release();
    proxy.setStall(false);
    facts.released = released;
    expect(released).toBeGreaterThan(0);
    const restored = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: tabA.workspaceIdentity!,
      expectedPath: workspaceA,
      requireActive: false,
      timeoutMs: 60_000,
    });
    const sessionA = restored.remoteSessionId;
    facts.cameOnlineAfterRelease = true;
    expect(sessionA).not.toBe(tabA.remoteSessionId);
    await browser.pause(5_000);
    const finalEntries = (await readSettings()).lastWorkspaceSession ?? [];
    const finalB = await readRemoteTabSnapshot(tabB.workspaceIdentity!);
    facts.final = {
      sessionA,
      regenerated: sessionA !== tabA.remoteSessionId,
      bTabPresent: Boolean(finalB?.workspaceIdentity),
      bEntryPresent: entryPresent(projectBId),
      bNavigationEntryPresent: finalEntries.some(
        (entry) => entry.kind === "remote" && entry.workspacePath === workspaceB,
      ),
      accepted: proxy.acceptedCount(),
    };
    expect(
      await $(`[data-project-workspace-identity="${tabB.workspaceIdentity}"]`).isExisting(),
    ).toBe(false);
    expect(proxy.acceptedCount() - acceptedBeforeReconnect).toBe(1);
    expect(entryPresent(projectAId)).toBe(true);
    expect(entryPresent(projectBId)).toBe(false);
    expect(await readHostProcesses()).toEqual(initialHosts);
    // agent spawnArgs is always "app-server --stdio" (3.12+ release gives priority to glm native binary,
    // The old dev state is node pixcode.cjs); matching by args has nothing to do with the implementation state.
    const remoteAgents = await runSSHCommand(
      direct,
      `for d in /proc/[0-9]*; do c=$(tr "\\0" " " < "$d/cmdline" 2>/dev/null) || continue; case "$c" in *"app-server --stdi"[o]*) echo "$(readlink $d/cwd)";; esac; done`,
    );
    facts.remoteAgentCwds = remoteAgents.stdout.trim().split("\n").filter(Boolean);
  });
});
