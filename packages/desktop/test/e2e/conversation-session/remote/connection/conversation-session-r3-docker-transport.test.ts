import { selectTaskOrganizeMode } from "#e2e/helpers/workspace-agent-warmup";
import {
  openRemoteProjectSelection,
  waitForRemoteTab,
  waitForSSHDirectoryStep,
  selectSSHRemoteDirectory,
} from "#e2e/helpers/ssh-remote-p0";
import {
  disconnectRemoteSource,
  reconnectRemoteProject,
} from "#e2e/helpers/remote-project-actions";
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { parseRemoteWorkspaceIdentity } from "@pixcode/shared";
import { TID_DOCKER_CONTAINER_INPUT, TID_REMOTE_KIND_DOCKER } from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom } from "#e2e/helpers/desktop-app";
import {
  selectUpstreamProviderModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";
import {
  getUpstreamRequestRecordCount,
  countUpstreamRequests,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import {
  createSSHLifecycleProvider,
  SSH_LIFECYCLE_MODEL_ID,
  SSH_LIFECYCLE_THOUGHT_LEVEL,
  type SSHLifecycleProvider,
} from "#e2e/helpers/ssh-remote-lifecycle";
import {
  clickLastEnabledSSHDialogButton,
  readHostProcesses,
  readSSHRuntimeConfig,
  readRemoteTabSnapshot,
} from "#e2e/helpers/ssh-remote-p0";
import {
  getV4Messages,
  prepareV4ConversationE2E,
  sendV4PromptAndWaitAccepted,
  waitForV4ConversationState,
} from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_R3_DOCKER_TRANSPORT";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-docker-transport",
);
const run = promisify(execFile);

async function dockerSh(container: string, command: string): Promise<string> {
  try {
    return (await run("docker", ["exec", container, "sh", "-lc", command], { maxBuffer: 1 << 22 }))
      .stdout;
  } catch (error) {
    return `ERR:${(error as { stderr?: string }).stderr ?? String(error)}`;
  }
}

async function connectDockerTargetUntilReady(
  container: string,
  workspacePath = process.env.PIXCODE_E2E_SSH_WORKSPACE_PATH,
): Promise<{ identity: string; remoteSessionId: string; kind: string | null }> {
  // The old remote portal for Composer has been deprecated; enter transport selection from project creation like SSH.
  await openRemoteProjectSelection();
  await clickTestIdByDom(TID_REMOTE_KIND_DOCKER, {
    timeout: 30_000,
    timeoutMsg: `${CASE_MARKER}: Could not select Docker transport`,
  });
  const input = $(`[data-testid="${TID_DOCKER_CONTAINER_INPUT}"]`);
  await input.waitForDisplayed({ timeout: 30_000 });
  await input.setValue(container);
  await clickLastEnabledSSHDialogButton(CASE_MARKER);
  await waitForSSHDirectoryStep(CASE_MARKER);
  if (!workspacePath) throw new Error(`${CASE_MARKER}: Missing Docker project directory`);
  await selectSSHRemoteDirectory(workspacePath, CASE_MARKER);
  const tab = await waitForRemoteTab({ caseMarker: CASE_MARKER, expectedPath: workspacePath });
  return {
    identity: tab.workspaceIdentity!,
    remoteSessionId: tab.remoteSessionId!,
    kind: tab.remoteKind,
  };
}

describe(`${CASE_MARKER}: Desktop Docker transport first install, first send, and reconnect after close`, () => {
  const facts: Record<string, unknown> = {};
  let provider: SSHLifecycleProvider | undefined;

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "docker-transport.json"), JSON.stringify(facts, null, 2));
    await provider?.tunnel.close();
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("R3A-TRN-01-UID Numeric UID No passwd entry Can still first install and open the Docker project", async function () {
    this.timeout(15 * 60_000);
    const container = `pixcode-e2e-numeric-uid-${process.pid}`;
    const fixtureHome = "/tmp/pixcode-uid-home";
    const workspacePath = `${fixtureHome}/project`;
    try {
      await run("docker", [
        "run",
        "--detach",
        "--name",
        container,
        "--user",
        "10001:10001",
        "--env",
        `HOME=${fixtureHome}`,
        "--workdir",
        "/tmp",
        "node:22.16.0-bookworm-slim",
        "sh",
        "-c",
        `mkdir -p ${workspacePath} && exec sleep infinity`,
      ]);
      const readIdentity = async () =>
        JSON.parse(
          (
            await run("docker", [
              "exec",
              container,
              "node",
              "-e",
              `const { readFile } = require("node:fs/promises");
              readFile("/etc/passwd", "utf8").then(passwd => console.log(JSON.stringify({
                uid: process.geteuid(),
                hasPasswd: passwd.split("\\n").some(line => line.split(":")[2] === String(process.geteuid()))
              }))).catch(error => { console.error(error); process.exitCode = 1; });`,
            ])
          ).stdout,
        ) as { uid: number; hasPasswd: boolean };
      expect(await readIdentity()).toEqual({ uid: 10001, hasPasswd: false });
      await prepareV4ConversationE2E({ skipProvider: true });
      const ready = await connectDockerTargetUntilReady(container, workspacePath);
      expect(ready.kind).toBe("docker");
      const identity = parseRemoteWorkspaceIdentity(ready.identity);
      expect(identity?.kind).toBe("server");
      const result = await run("docker", [
        "exec",
        container,
        "node",
        "-e",
        `const { readFile } = require("node:fs/promises");
        async function main() {
          const root = process.env.HOME + "/.pixcode/server/run/";
          const status = JSON.parse(await readFile(root + "status.json", "utf8"));
          const token = (await readFile(root + "ingress-token", "utf8")).trim();
          const response = await fetch("http://127.0.0.1:" + status.port + "/api/server-info", {
            headers: { authorization: "Bearer " + token }
          });
          const info = await response.json();
          console.log(JSON.stringify({ state: status.state, serverId: info.serverId, identity: info.identity }));
        }
        main().catch(error => { console.error(error); process.exitCode = 1; });`,
      ]);
      const serverInfo = JSON.parse(result.stdout) as {
        state: string;
        serverId: string;
        identity: { osUser: string };
      };
      expect(serverInfo.state).toBe("ready");
      expect(serverInfo.identity.osUser).toBe("uid:10001");
      expect(serverInfo.serverId).toBe(identity?.sourceServerId);
      expect(await readIdentity()).toEqual({ uid: 10001, hasPasswd: false });
      facts.numericUid = { ready, serverInfo };
      await mkdir(artifactDir, { recursive: true });
      await browser.saveScreenshot(resolve(artifactDir, "numeric-uid-project.png"));
    } finally {
      try {
        await clearAppData();
      } finally {
        await run("docker", ["rm", "--force", container]).catch(() => undefined);
      }
    }
  });

  it("R3A-TRN-01 independent Docker container: Docker portal installation, Provisioning, real launch, reconnection after disconnection", async function () {
    this.timeout(30 * 60_000);
    // Native runner has written the same SSH/Docker target to PIXCODE_E2E_SSH_CONTAINER; old use case read-only server queue
    // alias, the variable is reported as missing before the product operation is executed. Preserve explicit targets first, otherwise reuse the isolation container created by the runner.
    const container =
      process.env.R3_DOCKER_TARGET?.trim() || process.env.PIXCODE_E2E_SSH_CONTAINER?.trim();
    if (!container) throw new Error(`${CASE_MARKER}: R3_DOCKER_TARGET must be set`);
    facts.container = container;
    facts.containerUser = (
      await dockerSh(
        container,
        "id -un; test -e ~/.pixcode/server/current.json && echo installed || echo fresh",
      )
    ).trim();
    await prepareV4ConversationE2E({ skipProvider: true });
    const initialHosts = await readHostProcesses();
    // The old use case mistakenly regarded the container unreachable host replay as requiring the use of a personal account; the dedicated tunnel only forwarded the model HTTP, and the product control plane still used Docker.
    provider = await createSSHLifecycleProvider(readSSHRuntimeConfig(CASE_MARKER), CASE_MARKER, {
      tunnelUsername: "tunnel",
    });

    const ready = await connectDockerTargetUntilReady(container);
    facts.ready = ready;
    expect(ready.kind).toBe("docker");
    const parsed = parseRemoteWorkspaceIdentity(ready.identity);
    expect(parsed?.kind).toBe("server");
    // 0911 Fixed: remote provider_config.json has been migrated with new schema (providerRules[].providerName),
    // old field "label" does not exist → grep has no match exit 1 and stderr is empty → dockerSh returns bare "ERR:",
    // Masks the real output of the first two paragraphs (archiveSha256/state:ready). Change to grep providerName,
    // And each grep section contains || true to ensure that stdout will not be discarded when the command exit 0.
    const installState = await dockerSh(
      container,
      'grep -o \'"archiveSha256": *"[0-9a-f]*"\' ~/.pixcode/server/current.json || true; cat ~/.pixcode/server/run/status.json | tr -d "\\n "; echo; grep -o "\\"providerName\\": *\\"[^\\"]*\\"" ~/.pixcode/v2/provider_config.json || true',
    );
    facts.remoteAfterConnect = installState.split("\n").filter(Boolean).slice(0, 8);
    expect(installState).toContain("archiveSha256");
    expect(installState).toContain('"state":"ready"');
    expect(installState).toContain(provider.name);
    expect(await readHostProcesses()).toEqual(initialHosts);

    // The real Agent in the container is launched through the Provider HTTP tunnel, and the response is provided by the fixture in this example.
    await selectUpstreamProviderModelById(SSH_LIFECYCLE_MODEL_ID, {
      includePlainModelFallback: false,
      providerId: provider.id,
      providerName: provider.name,
    });
    await selectUpstreamThoughtLevelValue(SSH_LIFECYCLE_THOUGHT_LEVEL);
    // Reuse Docker project drafts and retain current machine and model ownership.
    const replayBefore = await getUpstreamRequestRecordCount();
    await sendV4PromptAndWaitAccepted(
      `${CASE_MARKER}_FIRST reply with only DOCKER1`,
      `${CASE_MARKER}_FIRST`,
      `${CASE_MARKER}: First send was not accepted`,
    );
    const running = await waitForV4ConversationState(
      (s) => Boolean(s.taskId && s.taskId !== "draft"),
      `${CASE_MARKER}: First send did not create a task`,
      60_000,
    );
    await waitForV4ConversationState(
      (s) => s.taskId === running.taskId && s.state === "idle" && s.queueCount === 0,
      `${CASE_MARKER}: Real first send did not complete`,
      180_000,
    );
    // The user prompt itself contains DOCKER1, and the entire page text cannot be used as evidence of a real reply.
    await browser.waitUntil(
      async () =>
        (await getV4Messages("assistant")).some((message) =>
          /DOCKER\s*1/u.test(message.text ?? ""),
        ),
      { timeout: 30_000, timeoutMsg: `${CASE_MARKER}: Assistant did not return DOCKER1` },
    );
    const text = (await getV4Messages("assistant")).map((message) => message.text ?? "").join("\n");
    expect(text).toMatch(/DOCKER\s*1/u);
    const requestMatch = {
      lastUserMessageIncludes: [`${CASE_MARKER}_FIRST`],
      excludes: ["Generate a concise title"],
    };
    await waitForUpstreamRequest(
      requestMatch,
      `${CASE_MARKER}: Container first send did not reach the replay service`,
      30_000,
      {
        afterIndex: replayBefore - 1,
      },
    );
    expect(await countUpstreamRequests(requestMatch, { afterIndex: replayBefore - 1 })).toBe(1);
    const remoteRequests = await dockerSh(
      container,
      'F=$(ls -t ~/.pixcode/cli/log/*.jsonl | head -n1); grep -c "model.network.completed" "$F" || true; grep -o "\\"baseURL\\":\\"[^\\"]*\\"" "$F" | sort | uniq -c',
    );
    facts.remoteModelNetwork = remoteRequests.trim().split("\n");
    expect(remoteRequests).toContain(provider.tunnel.baseURL);

    // Close reconnection: the device is disconnected → reconnected → new remoteSessionId, Host remains unchanged, and the daemon in the container is still there.
    const sourceId = parsed?.sourceServerId;
    await selectTaskOrganizeMode(["项目", "Project"]);

    await disconnectRemoteSource(sourceId!, CASE_MARKER, { workspaceIdentities: [ready.identity] });

    const daemonAfterDisconnect = await dockerSh(
      container,
      'cat ~/.pixcode/server/run/status.json | tr -d "\\n " | cut -c1-120',
    );
    expect(daemonAfterDisconnect).toContain('"state":"ready"');
    await reconnectRemoteProject(ready.identity, CASE_MARKER);
    let reconnected: string | null = null;
    await browser.waitUntil(
      async () => {
        const snapshot = await readRemoteTabSnapshot(ready.identity).catch(() => null);
        if (snapshot?.remoteSessionId && snapshot.remoteSessionId !== ready.remoteSessionId) {
          reconnected = snapshot.remoteSessionId;
          return true;
        }
        return false;
      },
      {
        timeout: 180_000,
        interval: 1000,
        timeoutMsg: `${CASE_MARKER}: Docker target reconnect did not switch generation`,
      },
    );
    facts.reconnected = { before: ready.remoteSessionId, after: reconnected };
    expect(await readHostProcesses()).toEqual(initialHosts);
  });
});
