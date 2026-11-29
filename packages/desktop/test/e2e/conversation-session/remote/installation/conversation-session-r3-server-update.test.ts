import { selectTaskOrganizeMode } from "#e2e/helpers/workspace-agent-warmup";
import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import { prepareSourceServerUpdateArchive } from "#e2e/helpers/source-server-update-fixture";
import {
  disconnectDuringNextSourceUpdate,
  readUpdateDisconnectEvidence,
  restoreUpdateDisconnectProbe,
  updateAndRemoveNonCurrentProfile,
} from "#e2e/helpers/source-server-update-disconnect";
import {
  disconnectRemoteSource,
  requestRemoteProjectConnection,
} from "#e2e/helpers/remote-project-actions";
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { parseRemoteWorkspaceIdentity } from "@pixcode/shared";
import {
  TID_TASK_SETTINGS_BUTTON,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_SECTION_NAV,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  readSettings,
  waitForDefaultWorkspaceReady,
} from "#e2e/helpers/desktop-app";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  prepareSSHLifecycle,
  readRemoteCoreIdentity,
  readTaskRowInProject,
  sendSSHFollowTurn,
  type SSHLifecycleProvider,
  type SSHLifecycleTask,
} from "#e2e/helpers/ssh-remote-lifecycle";
import {
  readHostProcesses,
  connectSSHWorkspace,
  readSSHRuntimeConfig,
  waitForRemoteTab,
  type SSHConnectionConfig,
} from "#e2e/helpers/ssh-remote-p0";
import {
  sendV4Prompt,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_R3_SERVER_UPDATE";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-server-update",
);
const run = promisify(execFile);
const updateScenario = process.env.R3_SERVER_UPDATE_CASE ?? "cancel";

/** Container sshd during upload/decompression will reject or slow down new handshakes under x64 emulation; read-only probes are redirected to docker exec instead of sshd. */
async function dockerSh(
  command: string,
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  const container = process.env.PIXCODE_E2E_SSH_CONTAINER?.trim();
  if (!container) throw new Error(`${CASE_MARKER}: Missing PIXCODE_E2E_SSH_CONTAINER`);
  try {
    const result = await run("docker", ["exec", "-u", "dev", container, "bash", "-lc", command], {
      maxBuffer: 1 << 22,
      timeout: 30_000,
    });
    return { code: 0, stdout: result.stdout, stderr: result.stderr };
  } catch (error) {
    const failure = error as { code?: number; stdout?: string; stderr?: string };
    return {
      code: failure.code ?? 1,
      stdout: failure.stdout ?? "",
      stderr: failure.stderr ?? String(error),
    };
  }
}

async function readRemoteCurrentSha(_config: SSHConnectionConfig): Promise<string> {
  const result = await dockerSh(
    'grep -o \'"archiveSha256": *"[0-9a-f]*"\' "$HOME/.pixcode/server/current.json" | grep -o "[0-9a-f]\\{64\\}"',
  );
  return result.stdout.trim();
}

async function readRemoteCoreIdentityViaDocker(): Promise<{
  pid: number;
  supervisorPid: number;
  state: string;
  generation: number;
  startTicks: number;
}> {
  const result = await dockerSh(
    'S="$HOME/.pixcode/server/run/status.json"; cat "$S"; echo; P=$(sed -nE \'s/.*"pid": *([0-9]+).*/\\1/p\' "$S" | head -n1); echo "__STAT__ $(awk \'{print $4" "$22}\' /proc/$P/stat)"',
  );
  const statusText = result.stdout.slice(0, result.stdout.indexOf("__STAT__"));
  const status = JSON.parse(statusText) as { pid: number; generation: number; state: string };
  const stat = /__STAT__ (\d+) (\d+)/u.exec(result.stdout);
  if (!stat)
    throw new Error(`${CASE_MARKER}: Failed to read the remote Core identity: ${result.stderr}`);
  return {
    pid: status.pid,
    supervisorPid: Number.parseInt(stat[1]!, 10),
    state: status.state,
    generation: status.generation,
    startTicks: Number.parseInt(stat[2]!, 10),
  };
}

/** The sshd handshake may timeout during remote decompression of 75MB (x64 emulation); probe failures in polling are treated as "not ready" rather than use case failures. */
async function readRemoteCurrentShaOrNull(config: SSHConnectionConfig): Promise<string | null> {
  try {
    return await readRemoteCurrentSha(config);
  } catch {
    return null;
  }
}

async function readRemoteRuntimeReleaseDirs(_config: SSHConnectionConfig): Promise<string[]> {
  const result = await dockerSh(
    'for d in /proc/[0-9]*; do c=$(tr "\\0" " " < "$d/cmdline" 2>/dev/null) || continue; case "$c" in *releases/*) echo "$c" | grep -oE "releases/[^/ ]+" | head -n1;; esac; done | sort | uniq -c',
  );
  return result.stdout.trim().split("\n").filter(Boolean);
}

describe(`${CASE_MARKER}: same-version different-SHA update is guarded during a running task and switches generation after explicit force`, () => {
  let provider: SSHLifecycleProvider | null = null;
  const facts: Record<string, unknown> = { scenario: updateScenario, timeline: [] as string[] };
  const mark = async (label: string) => {
    (facts.timeline as string[]).push(`${new Date().toISOString()} ${label}`);
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "server-update.json"), JSON.stringify(facts, null, 2));
  };

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    if (updateScenario === "remove-sibling") {
      facts.finalEvidence = await readUpdateDisconnectEvidence().catch(() => null);
      facts.finalUi = await browser.execute(() => document.body?.innerText ?? "");
      await browser.saveScreenshot(resolve(artifactDir, "source-update.png"));
    }
    await restoreUpdateDisconnectProbe();
    await writeFile(resolve(artifactDir, "server-update.json"), JSON.stringify(facts, null, 2));
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("R3A-UPG-03/04 Same version but different SHA refresh is guarded and remains available under the running task; after the task is closed, reconnect and atomically switch to the new release", async function () {
    this.timeout(35 * 60_000);
    if (!["cancel", "force", "disconnect", "remove-sibling"].includes(updateScenario))
      throw new Error("Unknown update scenario");
    if (updateScenario === "remove-sibling") await waitForDefaultWorkspaceReady(30_000);
    if (updateScenario === "remove-sibling") {
      const config = readSSHRuntimeConfig(CASE_MARKER);
      if (!["localhost", "127.0.0.1"].includes(config.host))
        throw new Error(
          `${CASE_MARKER}: The multi-route regression requires a locally isolated SSH container`,
        );
      const tabA = await connectSSHWorkspace({
        caseMarker: CASE_MARKER,
        config,
        workspacePath: config.workspacePaths[0],
      });
      const sourceId = parseRemoteWorkspaceIdentity(tabA.workspaceIdentity!)?.sourceServerId;
      const ownerProfileId = (await readSettings()).connectionProfiles?.find(
        (profile) => profile.sourceServerId === sourceId,
      )?.profileId;
      await connectSSHWorkspace({
        caseMarker: CASE_MARKER,
        config: { ...config, host: config.host === "localhost" ? "127.0.0.1" : "localhost" },
        workspacePath: config.workspacePaths[1],
      });
      const shaBefore = await readRemoteCurrentSha(config);
      facts.before = { tabA, sha: shaBefore };
      const repack = await prepareSourceServerUpdateArchive(shaBefore, CASE_MARKER);
      expect(repack.newSha).not.toBe(shaBefore);
      facts.repack = repack;
      const siblingId = (await readSettings()).connectionProfiles?.find(
        (profile) => profile.sourceServerId === sourceId && profile.profileId !== ownerProfileId,
      )?.profileId;
      if (!sourceId || !ownerProfileId || !siblingId)
        throw new Error(`${CASE_MARKER}: Did not establish two real routes for the same Source`);
      await updateAndRemoveNonCurrentProfile(sourceId, ownerProfileId, {
        profileId: siblingId,
        profileDisplayName: "Update route B",
        sshAuthMethod: "password",
        target: {
          kind: "ssh",
          host: config.host === "localhost" ? "127.0.0.1" : "localhost",
          port: config.port,
          username: config.username,
          password: config.password,
        },
      });
      await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
      await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "remoteDevices"));
      await browser.waitUntil(
        async () => {
          const evidence = await readUpdateDisconnectEvidence();
          if (evidence.savedProfile) expect(evidence.savedProfile.header[0]).toBe(201);
          if (evidence.update && !evidence.sent)
            throw new Error(
              `${CASE_MARKER}: Update finished before cancel: ${JSON.stringify(evidence.update)}`,
            );
          return Boolean(
            evidence.cancellation &&
            evidence.update &&
            evidence.states.some(
              (state) => state.profileId === ownerProfileId && state.state === "online",
            ),
          );
        },
        {
          timeout: 240_000,
          timeoutMsg: `${CASE_MARKER}: The original route was not restored after deleting the update route`,
        },
      );
      const evidence = await readUpdateDisconnectEvidence();
      facts.removeUpdatingSibling = { ownerProfileId, siblingId, ...evidence };
      expect(evidence.cancellation?.header[0]).toBe(201);
      expect(evidence.update?.header[0]).toBe(202);
      expect(evidence.update?.body.name).toBe("SourceServerProfileRemovedError");
      expect(
        evidence.states.some(
          (state) => state.profileId === ownerProfileId && state.state === "retrying",
        ),
      ).toBe(true);
      expect(
        (await readSettings()).connectionProfiles?.some(
          (profile) => profile.profileId === siblingId,
        ),
      ).toBe(false);
      await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
      const recovered = await waitForRemoteTab({
        caseMarker: CASE_MARKER,
        expectedIdentity: tabA.workspaceIdentity!,
        expectedPath: config.workspacePaths[0],
        requireActive: false,
      });
      expect(recovered.remoteSessionId).not.toBe(tabA.remoteSessionId);
      facts.recovered = recovered;
      await mark("R3-REMOTE-08F-original-owner-recovered-after-sibling-removal");
      return;
    }

    const prepared = await prepareSSHLifecycle(CASE_MARKER, {
      apiType: "anthropic-messages",
      tunnelUsername: "tunnel",
    });
    provider = prepared.provider;
    const [workspaceA] = prepared.config.workspacePaths;
    const taskA = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config: prepared.config,
      label: "A",
      provider,
      workspacePath: workspaceA,
    });
    const shaBefore = await readRemoteCurrentSha(prepared.config);
    const core0 = await readRemoteCoreIdentity(prepared.config, CASE_MARKER);
    facts.before = {
      sha: shaBefore,
      core: core0,
      runtimeReleases: await readRemoteRuntimeReleaseDirs(prepared.config),
    };

    const repack = await prepareSourceServerUpdateArchive(shaBefore, CASE_MARKER);
    expect(repack.newSha).not.toBe(shaBefore);
    facts.repack = repack;

    if (updateScenario === "disconnect") {
      const sourceId = parseRemoteWorkspaceIdentity(taskA.identity)?.sourceServerId;
      if (!sourceId) throw new Error(`${CASE_MARKER}: Missing the handshaked Source identity`);
      await disconnectRemoteSource(sourceId, CASE_MARKER);
      await disconnectDuringNextSourceUpdate(sourceId);
      await requestRemoteProjectConnection(taskA.identity, CASE_MARKER);
      await browser.waitUntil(
        async () => {
          if ((await readUpdateDisconnectEvidence()).sent) return true;
          await browser.execute(() => {
            const button = Array.from(
              document.querySelectorAll<HTMLButtonElement>('[data-testid="ssh-dialog"] button'),
            ).find(
              (item) =>
                /^(更新远端|Update server|立即更新|Update now)$/iu.test(item.innerText.trim()) &&
                !item.disabled,
            );
            button?.click();
          });
          return false;
        },
        {
          timeout: 180_000,
          timeoutMsg: `${CASE_MARKER}: Did not enter the real concurrent update/disconnect scenario`,
        },
      );
      await browser.waitUntil(
        async () => {
          const evidence = await readUpdateDisconnectEvidence();
          return Boolean(evidence.cancellation && evidence.update);
        },
        {
          timeout: 180_000,
          timeoutMsg: `${CASE_MARKER}: Disconnect or update operation did not settle`,
        },
      );
      const evidence = await readUpdateDisconnectEvidence();
      facts.disconnectDuringUpdate = evidence;
      expect(evidence.cancellation?.header[0]).toBe(201);
      expect(
        evidence.cancellation?.body.states.find(
          (state: { sourceServerId?: string }) => state.sourceServerId === sourceId,
        )?.state,
      ).toBe("offline");
      expect(evidence.update?.header[0]).toBe(202);
      expect(evidence.update?.body.code).toBe("remote-connection-canceled");
      expect(evidence.states.at(-1)?.state).toBe("offline");
      expect(evidence.states.some((state) => state.state === "online")).toBe(false);
      await mark("R3-REMOTE-08E-update-canceled-without-republish");
      return;
    }

    // Controlled replay keeps the task running and is only released after the guard is confirmed and the forced update is cancelled.
    await sendV4Prompt(`${CASE_MARKER}_SLOW answer slowly`);
    await waitForV4TimelineContaining("R3_UPDATE_STREAMING", 60_000);
    await waitForV4Pane(
      (s) => s.canStop && s.sessionId === taskA.taskId,
      "Model A did not enter running",
      45_000,
    );

    const sourceId = parseRemoteWorkspaceIdentity(taskA.identity)?.sourceServerId;

    // The same version but different SHA belongs to the development state content addressing determination: after it is determined that "needs to update" when connecting, follow the needs-upgrade → updateSource link that is the same as the production state.
    // Ordinary path: disconnect and reconnect while running → the wizard automatically initiates force:false update → running-task guard → the wizard pops up "force update" confirmation;
    // After the user cancels, the remote end maintains the original release, the task continues, and the wizard error panel retains the "Update Now" entry (before the R3A-B-06 correction, only ordinary connection failures were in this state).
    await selectTaskOrganizeMode(["项目", "Project"]);
    await disconnectRemoteSource(sourceId!, CASE_MARKER, { workspaceIdentities: [taskA.identity] });

    await requestRemoteProjectConnection(taskA.identity, CASE_MARKER);
    const FORCE_UPDATE_TITLE = /强制更新此设备|Force update this device/iu;
    // guard: After the automatic force:false update is rejected in the wizard, a shared "force update" confirmation pops up (the same entry as the needs-upgrade in the production state).
    let guardText = "";
    const forceConfirmVisible = () =>
      browser.execute(() =>
        Array.from(
          document.querySelectorAll<HTMLButtonElement>('[data-testid="ssh-dialog"] button'),
        ).some(
          (button) =>
            button.getClientRects().length &&
            /^(强制更新|Force update)$/iu.test(button.innerText.trim()),
        ),
      );
    // running-tasks is the Server root command; adding more servers will mistakenly open the old CLI and distort the guard evidence collection.
    facts.runningTasksBeforeUpdate = (
      await dockerSh('"$HOME/.pixcode/server/bin/pixcode" running-tasks --json')
    ).stdout;
    // Manual original project connection should automatically try a protected update; directly wait for the running-task guard, and cannot make up updates to cover up the missing handover.
    await browser
      .waitUntil(
        async () => {
          guardText = await browser.execute(() => document.body?.innerText ?? "");
          return FORCE_UPDATE_TITLE.test(guardText) && (await forceConfirmVisible());
        },
        {
          timeout: 180_000,
          interval: 1000,
          timeoutMsg: `${CASE_MARKER}: Reconnect did not trigger the force-update confirmation through the running-task guard`,
        },
      )
      .catch(async (error) => {
        facts.guardFailure = {
          body: await browser.execute(() => document.body.innerText.slice(-3500)),
          currentSha: await readRemoteCurrentShaOrNull(prepared.config),
          runningTasks: (await dockerSh('"$HOME/.pixcode/server/bin/pixcode" running-tasks --json'))
            .stdout,
          core: await readRemoteCoreIdentityViaDocker().catch(() => null),
        };
        throw error;
      });
    const remoteShaDuringGuard = await readRemoteCurrentSha(prepared.config);
    const coreAfterGuard = await readRemoteCoreIdentityViaDocker();
    expect(remoteShaDuringGuard).toBe(shaBefore);
    expect(coreAfterGuard.pid).toBe(core0.pid);
    await mark("guard-observed");
    expect(guardText).toContain(workspaceA);
    let updateActionConfirmed = false;
    if (updateScenario === "force") {
      // The guard has proven that the round is still running; only true confirmation here will allow a forced break and update.
      updateActionConfirmed = await browser.execute(() => {
        const button = Array.from(
          document.querySelectorAll<HTMLButtonElement>('[data-testid="ssh-dialog"] button'),
        ).find(
          (item) => /^(强制更新|Force update)$/iu.test(item.innerText.trim()) && !item.disabled,
        );
        button?.click();
        return Boolean(button);
      });
      expect(updateActionConfirmed).toBe(true);
      facts.guard = { forceConfirmedWhileRunning: true, listedWorkspace: workspaceA };
    } else {
      const cancelled = await browser.execute(() => {
        const dialog = document.querySelector<HTMLElement>('[data-testid="ssh-dialog"]');
        const button = Array.from(dialog?.querySelectorAll<HTMLButtonElement>("button") ?? []).find(
          (item) =>
            /^(取消连接|Cancel connection)$/iu.test(item.innerText.trim()) && !item.disabled,
        );
        button?.click();
        return Boolean(button);
      });
      expect(cancelled).toBe(true);
      // The current contract cancels the entire connection process and gives a "retry", the old case requires an obsolete "update now" error panel.
      await browser.waitUntil(
        async () => /已取消|Cancelled/iu.test(await $('[data-testid="ssh-dialog"]').getText()),
        { timeout: 30_000 },
      );
      expect(await readRemoteCurrentSha(prepared.config)).toBe(shaBefore);
      const runningAfterCancel = await dockerSh(
        '"$HOME/.pixcode/server/bin/pixcode" running-tasks --json',
      );
      expect(runningAfterCancel.code).toBe(0);
      expect(JSON.parse(runningAfterCancel.stdout).length).toBeGreaterThan(0);
      facts.guard = {
        forceConfirmCancelled: true,
        remoteShaUnchanged: true,
        coreUnchanged: true,
        listedWorkspace: workspaceA,
      };
      await releaseControlledReplay("r3-update-slow-turn");
      await browser.waitUntil(
        async () => {
          const result = await dockerSh('"$HOME/.pixcode/server/bin/pixcode" running-tasks --json');
          return result.code === 0 && JSON.parse(result.stdout).length === 0;
        },
        {
          timeout: 120_000,
          timeoutMsg: `${CASE_MARKER}: running task did not settle after the round was released`,
        },
      );
      await browser.waitUntil(
        () =>
          browser.execute(() => {
            const button = Array.from(
              document.querySelectorAll<HTMLButtonElement>('[data-testid="ssh-dialog"] button'),
            ).find((item) => /^(重试|Retry)$/iu.test(item.innerText.trim()) && !item.disabled);
            button?.click();
            return Boolean(button);
          }),
        { timeout: 15_000, timeoutMsg: `${CASE_MARKER}: No retry entry after cancel` },
      );
      // The current retry automatically initiates a protected update; you cannot wait for a button that does not appear again after the update has been successful.
      updateActionConfirmed = true;
    }
    await mark("guard-recorded");
    await browser.waitUntil(
      async () => (await readRemoteCurrentShaOrNull(prepared.config)) === repack.newSha,
      {
        timeout: 600_000,
        interval: 2000,
        timeoutMsg: `${CASE_MARKER}: current.json did not switch to the new SHA after confirming the update`,
      },
    );
    expect(updateActionConfirmed).toBe(true);
    facts.updatePath =
      updateScenario === "force" ? "confirmed-force-update" : "cancel-retry-auto-update";
    await mark("sha-switched");
    let core1: {
      pid: number;
      supervisorPid: number;
      state: string;
      generation: number;
      startTicks: number;
    } = core0;
    await browser.waitUntil(
      async () => {
        try {
          core1 = await readRemoteCoreIdentityViaDocker();
        } catch {
          return false;
        }
        return core1.state === "ready" && core1.pid !== core0.pid;
      },
      {
        timeout: 180_000,
        interval: 2000,
        timeoutMsg: `${CASE_MARKER}: The new release's Core was not ready`,
      },
    );
    const reconnected = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: taskA.identity,
      expectedPath: workspaceA,
      requireActive: false,
      timeoutMs: 180_000,
    });
    expect(reconnected.remoteSessionId).not.toBe(taskA.remoteSessionId);
    const releaseDirs = await readRemoteRuntimeReleaseDirs(prepared.config);
    const remoteMarker = await dockerSh(
      'ls "$HOME"/.pixcode/server/releases/*/runtime/E2E_R3_UPGRADE_MARKER.txt 2>/dev/null | wc -l; grep -o \'"releaseId": *"[^"]*"\' "$HOME/.pixcode/server/current.json"; ls "$HOME/.pixcode/server/releases"',
    );
    facts.after = {
      sha: repack.newSha,
      core: core1,
      runtimeReleases: releaseDirs,
      marker: remoteMarker.stdout.trim(),
    };
    expect(remoteMarker.stdout).toContain(repack.newSha.slice(0, 12));
    const distinctReleases = releaseDirs
      .map((line) => line.trim().split(/\s+/u)[1])
      .filter(
        (value): value is string =>
          typeof value === "string" && value.length > 0 && !value.endsWith("*)"),
      );
    expect(new Set(distinctReleases).size).toBe(1);
    expect(distinctReleases[0]).toContain(repack.newSha.slice(0, 12));
    expect(await readHostProcesses()).toEqual(prepared.initialHosts);

    const resumed: SSHLifecycleTask = { ...taskA, remoteSessionId: reconnected.remoteSessionId! };
    await readTaskRowInProject(resumed, CASE_MARKER);
    await sendSSHFollowTurn(resumed, CASE_MARKER);
  });
});
