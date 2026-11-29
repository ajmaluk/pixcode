import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { countRendererReloadAcks } from "#e2e/helpers/remote-renderer-ready-evidence";
import { waitForV4Pane } from "#e2e/helpers/v4-conversation";
import { TID_TASK_ITEM, testId } from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  prepareSSHLifecycle,
  readTaskRowInProject,
  readRemoteCoreIdentity,
  sendSSHFollowTurn,
  waitForRendererAfterColdRestart,
  type SSHLifecycleProvider,
  type SSHLifecycleTask,
} from "#e2e/helpers/ssh-remote-lifecycle";
import {
  readHostProcesses,
  readRemoteTabSnapshot,
  waitForRemoteTab,
} from "#e2e/helpers/ssh-remote-p0";

const CASE_MARKER = "E2E_R3_RENDERER_RELOAD";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-renderer-reload",
);

async function readReadyCounts() {
  const directory = process.env.PIXCODE_E2E_RUNTIME_LOG_DIR;
  if (!directory) throw new Error("Missing Desktop log directory for this worker");
  const files = (await readdir(directory)).filter((name) => name.endsWith(".log"));
  const counts = new Map<string, number>();
  // Parse the logs separately, and you cannot use splicing and newlines to turn the unfinished last line of a file into a complete ACK.
  for (const content of await Promise.all(
    files.map((name) => readFile(join(directory, name), "utf8")),
  )) {
    for (const [id, count] of countRendererReloadAcks(content)) {
      counts.set(id, (counts.get(id) ?? 0) + count);
    }
  }
  return counts;
}

async function selectReloadedTask(task: SSHLifecycleTask, facts: Record<string, unknown>) {
  facts[`beforeSelecting${task.label}`] = await readRemoteTabSnapshot(task.identity);
  const row = $(`[data-project-workspace-identity=${JSON.stringify(task.identity)}]`).$(
    `[data-testid=${JSON.stringify(testId(TID_TASK_ITEM, task.taskId))}]`,
  );
  await row.waitForDisplayed({ timeout: 30_000 });
  // Using real pointers and qualifying items, double-check that the global DOM click hits old or hidden rows without switching.
  await row.click();
  try {
    await waitForV4Pane(
      (pane) => pane.sessionId === task.taskId,
      `${CASE_MARKER}: Real click on ${task.label} did not switch tasks`,
    );
  } finally {
    facts[`afterSelecting${task.label}`] = {
      tab: await readRemoteTabSnapshot(task.identity),
      panes: await browser.execute(() =>
        [...document.querySelectorAll<HTMLElement>('[data-testid^="v4-session-pane-"]')].map(
          (pane) => ({
            id: pane.dataset.testid,
            sessionId: pane.dataset.sessionId,
            visible: pane.getClientRects().length > 0,
          }),
        ),
      ),
    };
  }
}

describe(`${CASE_MARKER}: reuse the Host and physical connection on renderer reload only`, () => {
  let provider: SSHLifecycleProvider | null = null;
  const facts: Record<string, unknown> = {};

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "renderer-reload.json"), JSON.stringify(facts, null, 2));
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("R3A-REC-06 renderer reload under two opened workspaces: Host/remote session does not change, subscription and projection are restored, and the conversation can continue", async function () {
    this.timeout(20 * 60_000);
    const prepared = await prepareSSHLifecycle(CASE_MARKER, { tunnelUsername: "tunnel" });
    provider = prepared.provider;
    const [workspaceA, workspaceB] = prepared.config.workspacePaths;
    const taskA = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config: prepared.config,
      label: "A",
      provider,
      workspacePath: workspaceA,
    });
    const taskB = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config: prepared.config,
      label: "B",
      provider,
      workspacePath: workspaceB,
    });
    const hostsBefore = await readHostProcesses();
    const coreBefore = await readRemoteCoreIdentity(prepared.config, CASE_MARKER);
    expect(taskA.remoteSessionId).not.toBe(taskB.remoteSessionId);
    const readyBefore = await readReadyCounts();

    // Only refresh the renderer (not Electron cold restart).
    const reloadStartedAt = Date.now();
    await browser.refresh();
    // Here we only wait for the Renderer to be operable; when starting the contract, the local item will be selected, and we cannot wait for the remote active and then swallow the timeout.
    await waitForRendererAfterColdRestart(CASE_MARKER);
    facts.rendererReadyMs = Date.now() - reloadStartedAt;
    // The tab store of the new project model is the current navigation cache and cannot be used. The missing inactive tab false positive port is not restored.
    // First verify that both old sessions have received valid ready ACKs from Main, and then verify the same session and history along the actual task entry.
    let readyAfter = new Map<string, number>();
    await browser.waitUntil(
      async () => {
        readyAfter = await readReadyCounts();
        return [taskA, taskB].every(
          (task) =>
            (readyAfter.get(task.remoteSessionId) ?? 0) >
            (readyBefore.get(task.remoteSessionId) ?? 0),
        );
      },
      {
        timeout: 60_000,
        interval: 250,
        timeoutMsg: `${CASE_MARKER}: Not all workspaces received the renderer reload ready ACK`,
      },
    );
    facts.reloadReadyAcks = Object.fromEntries(readyAfter);
    await readTaskRowInProject(taskA, CASE_MARKER);
    await selectReloadedTask(taskA, facts);
    const tabA = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: taskA.identity,
      expectedPath: workspaceA,
      requireActive: false,
      timeoutMs: 60_000,
    });
    await readTaskRowInProject(taskB, CASE_MARKER);
    await selectReloadedTask(taskB, facts);
    const tabB = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: taskB.identity,
      expectedPath: workspaceB,
      requireActive: false,
      timeoutMs: 60_000,
    });
    facts.sessions = {
      A: { before: taskA.remoteSessionId, after: tabA.remoteSessionId },
      B: { before: taskB.remoteSessionId, after: tabB.remoteSessionId },
    };
    // Host and physical connection are reused: remoteSessionId does not change, the Host process remains unchanged, and the remote Core remains unchanged.
    expect(tabA.remoteSessionId).toBe(taskA.remoteSessionId);
    expect(tabB.remoteSessionId).toBe(taskB.remoteSessionId);
    expect(await readHostProcesses()).toEqual(hostsBefore);
    const coreAfter = await readRemoteCoreIdentity(prepared.config, CASE_MARKER);
    expect(coreAfter.pid).toBe(coreBefore.pid);
    expect(coreAfter.startTicks).toBe(coreBefore.startTicks);
    expect(coreAfter.generation).toBe(coreBefore.generation);
    expect((await readRemoteTabSnapshot(taskA.identity)).secretPersistedInTab).toBe(false);

    // Subscription/Projection recovery: The task row is still in the correct workspace, and the renewal history is correct and not skewed.
    await readTaskRowInProject(taskA, CASE_MARKER);
    await readTaskRowInProject(taskB, CASE_MARKER);
    await sendSSHFollowTurn(taskA, CASE_MARKER, taskB.firstPrompt);
    await sendSSHFollowTurn(taskB, CASE_MARKER, taskA.firstPrompt);
    facts.followTurnsAfterReload = true;
  });
});
