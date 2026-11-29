import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { TID_WORKSPACE_PATH } from "@pixcode/shared/test-ids";
import { clearAppData, DEFAULT_WORKSPACE } from "#e2e/helpers/desktop-app";
import {
  getUpstreamRequestRecordCount,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  prepareSSHLifecycle,
  SSH_LIFECYCLE_MODEL_ID,
  type SSHLifecycleProvider,
} from "#e2e/helpers/ssh-remote-lifecycle";
import {
  prepareSSHConnectionPage,
  readRemoteTabSnapshot,
  runSSHCommand,
  type SSHConnectionConfig,
} from "#e2e/helpers/ssh-remote-p0";
import {
  selectUpstreamProviderModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";
import {
  selectV4TaskById,
  sendV4PromptAndWaitAccepted,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
} from "#e2e/helpers/v4-conversation";
import { openWorkspaceDraftFromSidebar } from "#e2e/helpers/workspace-agent-warmup";

const CASE_MARKER = "E2E_RPN_SAME_PATH_LOCAL_TASK";
const REPLY = "RPN_SAME_PATH_LOCAL_TASK_REPLY";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/rpn-same-path-local-task",
);

interface TabRow {
  id: string;
  workspacePath: string | null;
  workspaceIdentity: string | null;
  remoteSessionId: string | null;
}

function readTabs(): Promise<{
  activeWorkspacePath: string | null;
  activeWorkspaceIdentity: string | null;
  tabs: TabRow[];
}> {
  return browser.execute(() => {
    const state = (
      window as Window & {
        __pixcodeTabStoreE2E?: {
          getState(): {
            activeWorkspacePath: string | null;
            activeWorkspaceIdentity: string | null;
            tabs: Array<{
              id: string;
              kind: string;
              workspacePath?: string;
              workspaceIdentity?: string;
              remoteSessionId?: string;
            }>;
          };
        };
      }
    ).__pixcodeTabStoreE2E?.getState();
    if (!state) throw new Error("Navigation store is not ready");
    return {
      activeWorkspacePath: state.activeWorkspacePath,
      activeWorkspaceIdentity: state.activeWorkspaceIdentity,
      tabs: state.tabs
        .filter((tab) => tab.kind === "workspace")
        .map((tab) => ({
          id: tab.id,
          workspacePath: tab.workspacePath ?? null,
          workspaceIdentity: tab.workspaceIdentity ?? null,
          remoteSessionId: tab.remoteSessionId ?? null,
        })),
    };
  });
}

/** Header's workspace button: The device name is only rendered in the remote workspace, and only the folder icon is displayed locally. */
function readHeaderWorkspace(): Promise<{ path: string | null; device: string | null }> {
  return browser.execute((testId) => {
    const button = document.querySelector(`[data-testid="${testId}"]`);
    return {
      path: button?.getAttribute("data-workspace-abs-path") ?? null,
      device: button?.querySelector("[data-workspace-device-name]")?.textContent ?? null,
    };
  }, TID_WORKSPACE_PATH);
}

async function sendLocalTurn(marker: string): Promise<string> {
  const start = await getUpstreamRequestRecordCount();
  await sendV4PromptAndWaitAccepted(
    `${marker} reply only with ${REPLY}`,
    marker,
    `${CASE_MARKER}: ${marker} was not accepted`,
  );
  const running = await waitForV4ConversationState(
    (s) => Boolean(s.taskId && s.taskId !== "draft"),
    `${CASE_MARKER}: ${marker} did not create a task`,
    60_000,
  );
  await waitForUpstreamRequest(
    { lastUserMessageIncludes: [marker] },
    `${CASE_MARKER}: ${marker} did not reach replay`,
    90_000,
    { afterIndex: start - 1 },
  );
  await waitForV4AssistantMessageContaining(REPLY, 90_000);
  await waitForV4ConversationState(
    (s) => s.taskId === running.taskId && s.state === "idle",
    `${CASE_MARKER}: ${marker} did not finish`,
    90_000,
  );
  return running.taskId!;
}

/** Create the same absolute path as the local E2E project remotely; the non-root account will be returned to ownership after being created with password-free sudo. */
async function createRemoteSamePath(config: SSHConnectionConfig, path: string): Promise<boolean> {
  const quoted = `'${path.replaceAll("'", "'\\''")}'`;
  const existed = await runSSHCommand(config, `test -e ${quoted}`);
  if (existed.code === 0) return false;
  const created = await runSSHCommand(
    config,
    `mkdir -p -- ${quoted} 2>/dev/null || { sudo -n mkdir -p -- ${quoted} && sudo -n chown "$(id -u):$(id -g)" -- ${quoted}; }`,
  );
  expect(created.code).toBe(0);
  return true;
}

describe(`${CASE_MARKER}: click a local task when the local and remote projects share a path`, () => {
  let provider: SSHLifecycleProvider | null = null;
  let remoteCleanup: (() => Promise<unknown>) | null = null;
  const facts: Record<string, unknown> = {};

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    facts.final = await readTabs().catch((error: unknown) => String(error));
    await writeFile(
      resolve(artifactDir, "same-path-local-task.json"),
      JSON.stringify(facts, null, 2),
    );
    await browser.saveScreenshot(resolve(artifactDir, "same-path-local-task.png"));
    await remoteCleanup?.().catch(() => undefined);
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("RPN-25 When the remote same path tab is in front, click the local task to open the local task, and the remote task will not be affected.", async function () {
    this.timeout(20 * 60_000);
    await prepareSSHConnectionPage(CASE_MARKER);
    // Local tasks also need to go through the same replay provider; the mirror port allows the local machine to directly hit the baseURL.
    const prepared = await prepareSSHLifecycle(CASE_MARKER, {
      tunnelUsername: "tunnel",
      mirrorLocalPort: true,
    });
    provider = prepared.provider;

    // ① The local project first generates a task.
    await openWorkspaceDraftFromSidebar(DEFAULT_WORKSPACE);
    await selectUpstreamProviderModelById(SSH_LIFECYCLE_MODEL_ID, {
      includePlainModelFallback: false,
      providerId: provider.id,
      providerName: provider.name,
    });
    await selectUpstreamThoughtLevelValue("disabled");
    const localTaskId = await sendLocalTurn(`${CASE_MARKER}_LOCAL`);
    expect((await readTabs()).activeWorkspaceIdentity).toBeNull();

    // ② Open the project with the same absolute path remotely and generate a task; the new tab is ranked in front of the local tab.
    if (await createRemoteSamePath(prepared.config, DEFAULT_WORKSPACE)) {
      const quoted = `'${DEFAULT_WORKSPACE.replaceAll("'", "'\\''")}'`;
      remoteCleanup = () =>
        runSSHCommand(
          prepared.config,
          `rm -rf -- ${quoted} 2>/dev/null || sudo -n rm -rf -- ${quoted}`,
        );
    }
    const remoteTask = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config: prepared.config,
      label: "A",
      provider,
      workspacePath: DEFAULT_WORKSPACE,
    });
    const before = await readTabs();
    facts.before = { localTaskId, remoteTask, tabs: before };
    const localIndex = before.tabs.findIndex(
      (tab) => tab.workspacePath === DEFAULT_WORKSPACE && !tab.workspaceIdentity,
    );
    const remoteIndex = before.tabs.findIndex(
      (tab) => tab.workspaceIdentity === remoteTask.identity,
    );
    // Precondition: remote tabs with the same path are ranked before local tabs. If matching only by path, the remote tab will be hit first.
    expect(localIndex).toBeGreaterThanOrEqual(0);
    expect(remoteIndex).toBeGreaterThanOrEqual(0);
    expect(remoteIndex).toBeLessThan(localIndex);
    expect(before.activeWorkspaceIdentity).toBe(remoteTask.identity);

    // ③ Click on the local task: the local tab must be activated and the local task must be opened.
    await selectV4TaskById(localTaskId, 30_000);
    const afterLocal = await readTabs();
    const headerLocal = await readHeaderWorkspace();
    facts.afterLocal = { ...afterLocal, header: headerLocal };
    expect(afterLocal.activeWorkspacePath).toBe(DEFAULT_WORKSPACE);
    expect(afterLocal.activeWorkspaceIdentity).toBeNull();
    // The header must also be displayed according to the local tab, and the device tag of the remote tab with the same path cannot be used.
    expect(headerLocal).toEqual({ path: DEFAULT_WORKSPACE, device: null });
    const remoteAfterLocal = await readRemoteTabSnapshot(remoteTask.identity, DEFAULT_WORKSPACE);
    expect(remoteAfterLocal.remoteSessionId).toBe(remoteTask.remoteSessionId);

    // ④ Switch back and forth: the remote task still opens the remote tab, and it is still correct when returning to the local task.
    await selectV4TaskById(remoteTask.taskId, 30_000);
    const afterRemote = await readTabs();
    const headerRemote = await readHeaderWorkspace();
    facts.afterRemote = { ...afterRemote, header: headerRemote };
    expect(afterRemote.activeWorkspaceIdentity).toBe(remoteTask.identity);
    expect(headerRemote.path).toBe(DEFAULT_WORKSPACE);
    expect(headerRemote.device).toBeTruthy();
    await selectV4TaskById(localTaskId, 30_000);
    const afterLocalAgain = await readTabs();
    const headerLocalAgain = await readHeaderWorkspace();
    facts.afterLocalAgain = { ...afterLocalAgain, header: headerLocalAgain };
    expect(afterLocalAgain.activeWorkspacePath).toBe(DEFAULT_WORKSPACE);
    expect(afterLocalAgain.activeWorkspaceIdentity).toBeNull();
    expect(headerLocalAgain).toEqual({ path: DEFAULT_WORKSPACE, device: null });
  });
});
