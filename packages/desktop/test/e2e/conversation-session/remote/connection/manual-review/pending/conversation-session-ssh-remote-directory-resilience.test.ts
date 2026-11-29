import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseRemoteWorkspaceIdentity } from "@pixcode/shared";
import { TID_TASK_ITEM, testId } from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  disconnectRemoteSource,
  reconnectRemoteProject,
} from "#e2e/helpers/remote-project-actions";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  prepareSSHLifecycle,
  sendSSHFollowTurn,
  type SSHLifecycleProvider,
} from "#e2e/helpers/ssh-remote-lifecycle";
import {
  connectSSHWorkspace,
  readRemoteTabSnapshot,
  runSSHCommand,
  waitForRemoteTab,
} from "#e2e/helpers/ssh-remote-p0";
import {
  selectV4TaskById,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";

const MARKER = "E2E_SSH_DIRECTORY_RESILIENCE";
const failure = process.env.R3_DIRECTORY_FAILURE_CASE ?? "missing";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/ssh-directory-resilience",
);

describe(`${MARKER}: one failed directory does not affect the device or other projects`, () => {
  let provider: SSHLifecycleProvider | null = null;
  const facts: Record<string, unknown> = { failure };
  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(
      resolve(artifactDir, "directory-resilience.json"),
      JSON.stringify(facts, null, 2),
    );
    await provider?.tunnel.close();
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it(`SSH-GUIDE-DIR ${failure}: the failed project is retained, the other two recover, and the original history can continue after the directory is repaired`, async function () {
    this.timeout(15 * 60_000);
    if (!["missing", "file", "denied"].includes(failure))
      throw new Error("Unknown directory failure type");
    const prepared = await prepareSSHLifecycle(MARKER, { tunnelUsername: "tunnel" });
    provider = prepared.provider;
    const { config } = prepared;
    const [rootA, pathB] = config.workspacePaths;
    // Directory availability is derived from Host stat. Revoking the traversal permission of the exclusive parent directory can actually trigger EACCES.
    // Only the chmod target directory itself can still be stat'ed; public home permissions cannot be revoked to cause damage B/C.
    const pathA = failure === "denied" ? `${rootA}/primary` : rootA;
    if (failure === "denied")
      expect((await runSSHCommand(config, `mkdir -p '${pathA}'`)).code).toBe(0);
    const pathC = `${pathB}-guide-c`;
    const saved = `${pathA}-guide-saved`;
    const taskA = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: MARKER,
      config,
      provider,
      label: "A",
      workspacePath: pathA,
    });
    const taskB = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: MARKER,
      config,
      provider,
      label: "B",
      workspacePath: pathB,
    });
    const sourceId = parseRemoteWorkspaceIdentity(taskA.identity)?.sourceServerId;
    if (!sourceId) throw new Error("Missing device identity");
    expect(
      (
        await runSSHCommand(
          config,
          `mkdir -p '${pathC}'; printf GUIDE_REMOTE_DATA > '${pathA}/guide-sentinel.txt'`,
        )
      ).code,
    ).toBe(0);
    const tabC = await connectSSHWorkspace({ config, caseMarker: MARKER, workspacePath: pathC });
    // The recovery contract retains the original activation project; a case that only verifies directory isolation cannot steal the focus of C by additionally requiring a connection to B.
    await selectV4TaskById(taskB.taskId);
    await disconnectRemoteSource(sourceId, MARKER, {
      workspaceIdentities: [taskA.identity, taskB.identity, tabC.workspaceIdentity!],
    });

    try {
      const mutation =
        failure === "denied"
          ? `chmod 000 '${rootA}'`
          : `mv '${pathA}' '${saved}'${failure === "file" ? `; printf GUIDE_FILE > '${pathA}'` : ""}`;
      expect((await runSSHCommand(config, mutation)).code).toBe(0);
      facts.directoryAccessAfterMutation = (
        await runSSHCommand(
          config,
          `id -u; test -r '${pathA}' && test -x '${pathA}' && printf ACCESSIBLE || printf INACCESSIBLE; printf '\\n'; ls '${pathA}' >/dev/null 2>&1 && printf READ_OK || printf READ_DENIED; printf '\\n'; p=$(sed -nE 's/.*"pid": *([0-9]+).*/\\1/p' "$HOME/.pixcode/server/run/status.json" | head -1); test -z "$p" || awk '/^Uid:/ {print "core " $0}' /proc/$p/status`,
        )
      ).stdout;
      if (failure === "denied") {
        // Permission failures must be actually observed by non-privileged accounts to avoid false regressions caused by successful chmod but still access.
        expect(facts.directoryAccessAfterMutation).toMatch(
          /^[1-9]\d*\nINACCESSIBLE\nREAD_DENIED\n/,
        );
        expect(facts.directoryAccessAfterMutation).toMatch(/core Uid:\s+[1-9]\d*\s+[1-9]\d*/);
      }
      await reconnectRemoteProject(taskB.identity, MARKER);
      const restoredB = await waitForRemoteTab({
        caseMarker: MARKER,
        expectedIdentity: taskB.identity,
        expectedPath: pathB,
      });
      const restoredC = await waitForRemoteTab({
        caseMarker: MARKER,
        expectedIdentity: tabC.workspaceIdentity!,
        expectedPath: pathC,
        requireActive: false,
      });
      expect(restoredB.remoteSessionId).not.toBe(taskB.remoteSessionId);
      expect(restoredC.remoteSessionId).toBeTruthy();
      expect(restoredC.remoteSessionId).not.toBe(tabC.remoteSessionId);
      facts.failedProjectSnapshot = await readRemoteTabSnapshot(taskA.identity);
      await mkdir(artifactDir, { recursive: true });
      await writeFile(
        resolve(artifactDir, "directory-resilience.json"),
        JSON.stringify(facts, null, 2),
      );
      expect((await readRemoteTabSnapshot(taskA.identity)).remoteSessionId).toBeNull();
      expect(facts.failedProjectSnapshot).toMatchObject({
        workspacePath: pathA,
        workspaceIdentity: taskA.identity,
      });
      const failedProject = $(`[data-project-workspace-identity="${taskA.identity}"]`);
      await failedProject.waitForDisplayed();
      taskB.remoteSessionId = restoredB.remoteSessionId!;
      await sendSSHFollowTurn(taskB, MARKER, taskA.firstPrompt);

      // The source is online, and the invalid directory no longer provides Host connection actions; verification is disabled and history reading is based on the home directory specifications.
      await browser.execute(() => window.dispatchEvent(new Event("focus")));
      await browser.waitUntil(
        async () =>
          ["missing", "unavailable"].includes(
            (await failedProject.getAttribute("data-primary-root-status")) ?? "",
          ),
        {
          timeout: 30_000,
          timeoutMsg: `${MARKER}: Failed main directory did not update the project state`,
        },
      );
      const create = failedProject.$('[data-testid="virtual-project-create-task"]');
      expect(await create.isEnabled()).toBe(false);
      expect(await failedProject.$('[data-testid="virtual-project-files"]').isEnabled()).toBe(
        false,
      );
      await create.parentElement().moveTo();
      await browser.waitUntil(
        async () =>
          /主文件夹.*删除或移动|无法访问|main folder.*deleted|cannot be accessed/iu.test(
            await browser.execute(() => document.body.innerText),
          ),
        {
          timeout: 10_000,
          timeoutMsg: `${MARKER}: Failed project did not report why the directory is unavailable`,
        },
      );
      await browser.saveScreenshot(resolve(artifactDir, `${failure}-reason.png`));
      const toggle = failedProject.$('[data-testid="virtual-project-toggle"]');
      if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
      const historyRow = failedProject.$(
        `[data-testid=${JSON.stringify(testId(TID_TASK_ITEM, taskA.taskId))}]`,
      );
      await historyRow.waitForDisplayed();
      // The history of the expired directory must be readable via visible task lines; real pointers exclude DOM click interference from hidden lines.
      await historyRow.click();
      try {
        await waitForV4Pane(
          (pane) => pane.sessionId === taskA.taskId,
          `${MARKER}: Original task in the failed directory did not open`,
        );
      } finally {
        facts.historyNavigation = {
          expectedTaskId: taskA.taskId,
          tab: await readRemoteTabSnapshot(taskA.identity),
          panes: await browser.execute(() =>
            [...document.querySelectorAll<HTMLElement>('[data-testid^="v4-session-pane-"]')]
              .filter((pane) => pane.getClientRects().length > 0)
              .map((pane) => ({ id: pane.dataset.testid, sessionId: pane.dataset.sessionId })),
          ),
        };
      }
      await waitForV4AssistantMessageContaining(taskA.firstReply);
      facts.failedProjectRetained = await readRemoteTabSnapshot(taskA.identity);
      facts.siblings = [restoredB, restoredC];
      const untouched = await runSSHCommand(
        config,
        failure === "denied"
          ? `sudo test -d '${pathA}' && sudo cat '${pathA}/guide-sentinel.txt'`
          : `test ${failure === "file" ? "-f" : "! -e"} '${pathA}' && cat '${saved}/guide-sentinel.txt'`,
      );
      expect(untouched.stdout).toBe("GUIDE_REMOTE_DATA");
    } finally {
      const restore =
        failure === "denied"
          ? `chmod 755 '${rootA}'`
          : `${failure === "file" ? `rm -f '${pathA}'; ` : ""}test ! -d '${saved}' || mv '${saved}' '${pathA}'`;
      expect((await runSSHCommand(config, restore)).code).toBe(0);
    }

    // Directory repair is reviewed by the owning Host when the window is focused; does not rely on retired directory connection error pages.
    await browser.execute(() => window.dispatchEvent(new Event("focus")));
    await browser.waitUntil(
      async () =>
        (await $(`[data-project-workspace-identity="${taskA.identity}"]`).getAttribute(
          "data-primary-root-status",
        )) === "available",
      {
        timeout: 30_000,
        timeoutMsg: `${MARKER}: Project did not become usable again after the directory was repaired`,
      },
    );
    await selectV4TaskById(taskA.taskId);
    const restoredA = await waitForRemoteTab({
      caseMarker: MARKER,
      expectedIdentity: taskA.identity,
      expectedPath: pathA,
      requireActive: false,
    });
    taskA.remoteSessionId = restoredA.remoteSessionId!;
    await sendSSHFollowTurn(taskA, MARKER, taskB.firstPrompt);
    expect((await runSSHCommand(config, `cat '${pathA}/guide-sentinel.txt'`)).stdout).toBe(
      "GUIDE_REMOTE_DATA",
    );
    facts.originalHistoryContinued = {
      taskId: taskA.taskId,
      identity: restoredA.workspaceIdentity,
    };
  });
});
