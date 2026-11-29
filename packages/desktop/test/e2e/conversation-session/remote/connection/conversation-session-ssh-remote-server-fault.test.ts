import { reconnectRemoteProject } from "#e2e/helpers/remote-project-actions";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  listRemotePixCodeServerPids,
  prepareSSHLifecycle,
  readTaskRowInProject,
  sendSSHFollowTurn,
  stopOwnedSSHServer,
  waitForRemoteWorkspaceFaultSettled,
  type SSHLifecycleProvider,
  type SSHLifecycleTask,
} from "#e2e/helpers/ssh-remote-lifecycle";
import {
  readHostProcesses,
  readRemoteTabSnapshot,
  runSSHCommand,
  waitForRemoteTab,
} from "#e2e/helpers/ssh-remote-p0";

const CASE_MARKER = "E2E_SSH_P0_SERVER_FAULT";

describe(`${CASE_MARKER}: SSH pixcode-server fault and grouped reconnect`, () => {
  let provider: SSHLifecycleProvider | null = null;

  after(async () => {
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("SSH-P0-LIFE-02 only terminates the newly created pixcode-server in this case, and then reconnects A to restore A/B.", async function () {
    this.timeout(35 * 60_000);
    const prepared = await prepareSSHLifecycle(CASE_MARKER);
    provider = prepared.provider;
    const [workspaceA, workspaceB] = prepared.config.workspacePaths;
    const serverPidsBefore = await listRemotePixCodeServerPids(prepared.config);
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
    const hostBeforeFault = await readHostProcesses();
    expect(await listRemotePixCodeServerPids(prepared.config)).toEqual(
      expect.arrayContaining(serverPidsBefore),
    );

    // Before fault injection, write down the sessionIds of the two tabs: they can only be distinguished by comparing them with the values ​​at timeout.
    // "The product did not detect that the remote server was down" and "The product has self-healed and reconnected (new session)".
    const sessionsBeforeFault = {
      A: (await readRemoteTabSnapshot(taskA.identity).catch(() => null))?.remoteSessionId ?? null,
      B: (await readRemoteTabSnapshot(taskB.identity).catch(() => null))?.remoteSessionId ?? null,
    };
    await stopOwnedSSHServer(prepared.config, serverPidsBefore, CASE_MARKER);
    const faultContext = async () => ({
      sessionsBeforeFault,
      remoteServerPids: await listRemotePixCodeServerPids(prepared.config).catch(
        () => "probe-failed",
      ),
      remoteServerStatus:
        (
          await runSSHCommand(
            prepared.config,
            'cat "$HOME/.pixcode/server/run/status.json" 2>/dev/null | tr -d "\\n " | cut -c1-200',
          ).catch(() => null)
        )?.stdout.trim() ?? null,
    });
    const settledA = await waitForRemoteWorkspaceFaultSettled(
      taskA.identity,
      CASE_MARKER,
      sessionsBeforeFault.A,
      faultContext,
    );
    const settledB = await waitForRemoteWorkspaceFaultSettled(
      taskB.identity,
      CASE_MARKER,
      sessionsBeforeFault.B,
      faultContext,
    );

    // The workspace under the self-healing path has come back online, and there is no "reconnect" entry in the sidebar; manual reconnection is only applicable to the reserved state.
    // Both paths must fall into the same set of assertions: the session must be renewed, the number of host processes remains unchanged, and the task can be continued.
    const manuallyReconnected =
      settledA === "retained-disconnected" || settledB === "retained-disconnected";
    if (manuallyReconnected) {
      await reconnectRemoteProject(taskA.identity, CASE_MARKER);
    }
    const reconnectedA = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: taskA.identity,
      expectedPath: workspaceA,
      // "A is the active tab" is just a side effect of manual reconnection; the active tab under the self-healing path is still the last opened B
      // (Field activeWorkspaceIdentity points to workspace-b). The acceptance point of this case is two tabs
      // All are restored and the session is renewed, no matter who is in the foreground.
      requireActive: manuallyReconnected,
    });
    const reconnectedB = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: taskB.identity,
      expectedPath: workspaceB,
      requireActive: false,
    });
    expect(reconnectedA.remoteSessionId).not.toBe(taskA.remoteSessionId);
    expect(reconnectedB.remoteSessionId).not.toBe(taskB.remoteSessionId);
    expect(await readHostProcesses()).toEqual(hostBeforeFault);
    // The remote project still stays after recovery; press task identity below to verify A/B, and cannot wait for the local project that has never been switched.

    const resumedA: SSHLifecycleTask = {
      ...taskA,
      remoteSessionId: reconnectedA.remoteSessionId!,
    };
    const resumedB: SSHLifecycleTask = {
      ...taskB,
      remoteSessionId: reconnectedB.remoteSessionId!,
    };
    await readTaskRowInProject(resumedA, CASE_MARKER);
    await readTaskRowInProject(resumedB, CASE_MARKER);
    await sendSSHFollowTurn(resumedB, CASE_MARKER, taskA.firstPrompt);
    await sendSSHFollowTurn(resumedA, CASE_MARKER, taskB.firstPrompt);
    await readTaskRowInProject(resumedA, CASE_MARKER);
    await readTaskRowInProject(resumedB, CASE_MARKER);
  });
});
